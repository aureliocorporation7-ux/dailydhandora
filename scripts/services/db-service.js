if (process.env.CI) {
    require('dotenv').config({ path: '.env' });
} else {
    require('dotenv').config({ path: '.env.local', override: true });
}

const { db, admin } = require('../../lib/firebase');
const bloggerService = require('./blogger-service');
const { getOrSetCache, deleteCacheKeys, deleteCacheByPrefix } = require('../../lib/serverCache');

// Process-level bounded cache of confirmed duplicate field values to avoid redundant queries
const MAX_SEEN_CACHE = 2000;
const seenFieldCache = new Map();
let duplicateCacheWarmed = false;
let duplicateWarmPromise = null;

function getSeenCacheKey(collectionName, field, value) {
    return `${collectionName}:${field}:${value}`;
}

function markSeen(collectionName, field, value) {
    if (!value) return;
    const key = getSeenCacheKey(collectionName, field, value);
    if (seenFieldCache.size >= MAX_SEEN_CACHE) {
        const firstKey = seenFieldCache.keys().next().value;
        if (firstKey !== undefined) seenFieldCache.delete(firstKey);
    }
    seenFieldCache.set(key, Date.now());
}

/**
 * Warms duplicate cache once per boot from the newest 150 articles (sourceUrl + headline)
 * so recurring NewsBot/EduBot/APIBot/SchemeBot runs make near-zero checkDuplicate queries.
 */
async function warmDuplicateCache() {
    if (duplicateCacheWarmed) return;
    if (duplicateWarmPromise) return duplicateWarmPromise;
    if (!db || typeof db.collection !== 'function') return;

    duplicateWarmPromise = (async () => {
        try {
            const snap = await db.collection('articles')
                .orderBy('createdAt', 'desc')
                .limit(150)
                .select('sourceUrl', 'headline')
                .get();

            snap.docs.forEach(doc => {
                const data = doc.data();
                if (data.sourceUrl) markSeen('articles', 'sourceUrl', data.sourceUrl);
                if (data.headline) markSeen('articles', 'headline', data.headline);
            });
            duplicateCacheWarmed = true;
            console.log(`     🧠 [DB] Pre-warmed dedup cache with ${snap.size} recent articles.`);
        } catch (err) {
            console.warn(`     ⚠️ [DB] Dedup pre-warm skipped: ${err.message}`);
        } finally {
            duplicateWarmPromise = null;
        }
    })();

    return duplicateWarmPromise;
}

function invalidateArticleFeedCaches(docId = null) {
    const keys = [
        'home:articles',
        'page:mandi-bhav',
        'mandi:live-rates',
        'sitemap:articles',
        'analytics:global-metrics',
        'recent:headlines'
    ];
    if (docId) keys.push(`article:${docId}`);
    deleteCacheKeys(keys);
    ['latest-news:', 'api-articles:', 'category:', 'admin-articles:', 'related:', 'sitemap:news:'].forEach(deleteCacheByPrefix);
}

/**
 * Checks if a document exists in a collection based on a field value.
 * @param {string} collectionName - 'articles', 'schemes', etc.
 * @param {string} field - The field to check (e.g., 'slug', 'sourceUrl', 'headline').
 * @param {string} value - The value to search for.
 * @returns {Promise<boolean>} - True if duplicate exists.
 */
async function checkDuplicate(collectionName, field, value) {
    if (!value) return false;

    if (collectionName === 'articles' && !duplicateCacheWarmed) {
        await warmDuplicateCache();
    }

    const cacheKey = getSeenCacheKey(collectionName, field, value);
    if (seenFieldCache.has(cacheKey)) {
        return true;
    }

    try {
        const snapshot = await db.collection(collectionName)
            .where(field, '==', value)
            .limit(1)
            .select()
            .get();
        if (!snapshot.empty) {
            markSeen(collectionName, field, value);
            return true;
        }
        return false;
    } catch (error) {
        console.error(`❌ Error checking duplicate in ${collectionName}:`, error.message);
        // Fail closed on Firestore quota exhaustion to stop duplicate article storms
        if (error.code === 8 || /quota|RESOURCE_EXHAUSTED/i.test(error.message || '')) {
            console.warn(`🛡️ [DB] Quota error during duplicate check — failing closed for ${field}.`);
            return true;
        }
        return false;
    }
}

/**
 * Finds the first matching document by exact field equality.
 * @param {string} collectionName
 * @param {string} field
 * @param {string} value
 * @returns {Promise<{id: string, data: Object}|null>}
 */
async function findDocumentByField(collectionName, field, value) {
    if (!value || !db) return null;
    try {
        const snapshot = await db.collection(collectionName)
            .where(field, '==', value)
            .limit(1)
            .get();
        if (snapshot.empty) return null;
        const doc = snapshot.docs[0];
        markSeen(collectionName, field, value);
        return { id: doc.id, data: doc.data() };
    } catch (error) {
        console.error(`❌ Error finding document in ${collectionName}:`, error.message);
        return null;
    }
}

/**
 * Updates an existing document without re-triggering Blogger sync or overwriting createdAt.
 */
async function updateDocument(collectionName, docId, partialData) {
    if (!docId || !db) return false;
    try {
        await db.collection(collectionName).doc(docId).set({
            ...partialData,
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        if (partialData.sourceUrl) markSeen(collectionName, 'sourceUrl', partialData.sourceUrl);
        if (partialData.headline) markSeen(collectionName, 'headline', partialData.headline);
        if (collectionName === 'articles') invalidateArticleFeedCaches(docId);
        console.log(`✅ [DB] Updated ${collectionName}/${docId}`);
        return true;
    } catch (error) {
        console.error(`❌ [DB] Update failed for ${collectionName}/${docId}:`, error.message);
        return false;
    }
}

function stripHtmlSummary(html = '') {
    const cleanText = String(html).replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
    return cleanText ? `${cleanText.split(' ').slice(0, 25).join(' ')}...` : '';
}

const CATEGORY_KEY_MAP = {
    'मंडी भाव': 'mandi',
    'नागौर न्यूज़': 'news',
    'शिक्षा विभाग': 'education',
    'सरकारी योजना': 'schemes',
    'भर्ती व रिजल्ट': 'jobs'
};

/**
 * Fires a lightweight non-blocking push webhook to whatsapp-bot-2 when a published article is saved.
 * Uses the exact same URL resolution rule (Blogger vs Website) as /api/latest-news so bot dedup matches 100%.
 */
async function notifyWhatsAppWebhook(articleData, articleId, bloggerPostUrl = null, sendTrafficToWebsite = false) {
    const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL;
    if (!webhookUrl || !articleData || !articleId) return false;

    const axios = require('axios');
    const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || 'https://dailydhandora.in').replace(/\/$/, '');
    const resolvedUrl = (!sendTrafficToWebsite && bloggerPostUrl)
        ? bloggerPostUrl
        : `${baseUrl}/article/${articleId}`;

    const payload = {
        id: articleId,
        headline: articleData.headline || 'No Title',
        url: resolvedUrl,
        category: articleData.category || 'नागौर न्यूज़',
        categoryKey: CATEGORY_KEY_MAP[articleData.category] || 'other',
        summary: stripHtmlSummary(articleData.content || ''),
        imageUrl: articleData.imageUrl || '',
        shareCardUrl: articleData.shareCardUrl || articleData.imageUrl || '',
        publishedAt: new Date().toISOString()
    };

    const headers = { 'Content-Type': 'application/json' };
    if (process.env.WHATSAPP_WEBHOOK_SECRET) {
        headers['x-webhook-secret'] = process.env.WHATSAPP_WEBHOOK_SECRET;
        headers['x-admin-key'] = process.env.WHATSAPP_WEBHOOK_SECRET;
    }

    try {
        // Allow up to 55s so a sleeping Render Free bot instance has time to wake up and accept the webhook
        await axios.post(webhookUrl, payload, { headers, timeout: 55000 });
        console.log(`     📲 [Webhook] Pushed new article (${articleId}) to WhatsApp bot.`);
        return true;
    } catch (err) {
        const status = err.response?.status ? `HTTP ${err.response.status}` : err.message;
        console.warn(`     ⚠️ [Webhook] Push to WhatsApp bot skipped/failed (${status}) — bot fallback polling will pick it up.`);
        return false;
    }
}

/**
 * Clears in-process server cache keys and loops back to local Next.js /api/revalidate.
 * Zero external Render bandwidth because loopback hits 127.0.0.1.
 */
async function invalidateMandiCaches() {
    deleteCacheKeys(['home:articles', 'page:mandi-bhav', 'category:mandi-bhav', 'mandi:live-rates']);
    try {
        const axios = require('axios');
        const port = process.env.PORT || 3000;
        const paths = ['/mandi-bhav', '/category/mandi-bhav', '/'];
        await Promise.allSettled(
            paths.map(p => axios.get(`http://127.0.0.1:${port}/api/revalidate?path=${encodeURIComponent(p)}`, { timeout: 3000 }))
        );
    } catch (_) {
        // Ignore when running bots standalone without Next server listening
    }
}

/**
 * Saves a document to a collection with retry logic.
 * @param {string} collectionName - Collection to save to.
 * @param {Object} data - The data object.
 * @param {string} [docId] - Optional custom document ID.
 * @param {Object} [options] - Additional options.
 * @param {number} [options.maxRetries=3] - Maximum number of retry attempts.
 * @param {number} [options.initialDelay=1000] - Initial delay between retries in ms.
 * @returns {Promise<string|null>} - The document ID or null on failure.
 */
async function saveDocument(collectionName, data, docId = null, options = {}) {
    const maxRetries = options.maxRetries || 3;
    const initialDelay = options.initialDelay || 1000;
    
    // Add timestamps
    const finalData = {
        ...data,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            if (docId) {
                await db.collection(collectionName).doc(docId).set(finalData, { merge: true });
                if (finalData.sourceUrl) markSeen(collectionName, 'sourceUrl', finalData.sourceUrl);
                if (finalData.headline) markSeen(collectionName, 'headline', finalData.headline);
                if (collectionName === 'articles') invalidateArticleFeedCaches(docId);
                console.log(`✅ [DB] Document saved to ${collectionName}/${docId} (attempt ${attempt}/${maxRetries})`);
                
                // 🚀 BLOGGER AUTO-POST + INSTANT WHATSAPP WEBHOOK (Published articles only)
                if (collectionName === 'articles' && finalData.status === 'published') {
                    const botSettings = await getBotSettings();
                    let bloggerInfo = null;
                    try {
                        if (botSettings.enableBloggerSync !== false) {
                            bloggerInfo = await bloggerService.publishToBlogger(finalData, docId, db);
                        } else {
                            console.log('⏭️ [Blogger] Skipped: Blogger Sync disabled by Admin.');
                        }
                    } catch (err) {
                        console.error('⚠️ [Blogger Hook Error]:', err.message);
                    }
                    void notifyWhatsAppWebhook(finalData, docId, bloggerInfo?.bloggerPostUrl, botSettings.sendTrafficToWebsite);
                }
                
                return docId;
            } else {
                const docRef = await db.collection(collectionName).add(finalData);
                if (finalData.sourceUrl) markSeen(collectionName, 'sourceUrl', finalData.sourceUrl);
                if (finalData.headline) markSeen(collectionName, 'headline', finalData.headline);
                if (collectionName === 'articles') invalidateArticleFeedCaches(docRef.id);
                console.log(`✅ [DB] Document saved to ${collectionName}/${docRef.id} (attempt ${attempt}/${maxRetries})`);
                
                // 🚀 BLOGGER AUTO-POST + INSTANT WHATSAPP WEBHOOK (Published articles only)
                if (collectionName === 'articles' && finalData.status === 'published') {
                    const botSettings = await getBotSettings();
                    let bloggerInfo = null;
                    try {
                        if (botSettings.enableBloggerSync !== false) {
                            bloggerInfo = await bloggerService.publishToBlogger(finalData, docRef.id, db);
                        } else {
                            console.log('⏭️ [Blogger] Skipped: Blogger Sync disabled by Admin.');
                        }
                    } catch (err) {
                        console.error('⚠️ [Blogger Hook Error]:', err.message);
                    }
                    void notifyWhatsAppWebhook(finalData, docRef.id, bloggerInfo?.bloggerPostUrl, botSettings.sendTrafficToWebsite);
                }
                
                return docRef.id;
            }
        } catch (error) {
            console.error(`❌ [DB] Error saving document to ${collectionName} (attempt ${attempt}/${maxRetries}):`, error.message);
            
            // Don't retry on certain errors
            if (error.code === 6 || error.code === 'ALREADY_EXISTS') {
                console.log(`⚠️ [DB] Non-retryable error, stopping retries`);
                return null;
            }
            
            // Exponential backoff before retry
            if (attempt < maxRetries) {
                const delay = initialDelay * Math.pow(2, attempt - 1);
                console.log(`⏳ [DB] Retrying in ${delay}ms...`);
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }
    }
    
    console.error(`❌ [DB] Failed to save document after ${maxRetries} attempts`);
    return null;
}

/**
 * Batch save multiple documents efficiently.
 * @param {string} collectionName - Collection to save to.
 * @param {Array<Object>} documents - Array of data objects.
 * @param {number} [batchSize=500] - Firestore batch limit (max 500 operations per batch).
 * @returns {Promise<Array<string|null>>} - Array of document IDs or null for failed documents.
 */
async function saveDocumentsBatch(collectionName, documents, batchSize = 500) {
    if (!documents || documents.length === 0) {
        console.log('⚠️ [DB] No documents to batch save');
        return [];
    }

    const results = [];
    const batches = [];
    
    // Create batches
    for (let i = 0; i < documents.length; i += batchSize) {
        const batch = db.batch();
        const batchDocs = documents.slice(i, i + batchSize);
        const batchDocRefs = [];
        
        batchDocs.forEach(doc => {
            const docRef = db.collection(collectionName).doc();
            batchDocRefs.push({ ref: docRef, data: doc });
            batch.set(docRef, {
                ...doc,
                createdAt: admin.firestore.FieldValue.serverTimestamp(),
                updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
        });
        
        batches.push({ batch, batchDocRefs });
    }

    console.log(`📦 [DB] Processing ${documents.length} documents in ${batches.length} batch(es)`);

    // Execute batches
    for (let i = 0; i < batches.length; i++) {
        const { batch, batchDocRefs } = batches[i];
        try {
            await batch.commit();
            console.log(`✅ [DB] Batch ${i + 1}/${batches.length} committed successfully`);
            
            // Add document IDs to results
            batchDocRefs.forEach(({ ref }) => {
                results.push(ref.id);
            });
        } catch (error) {
            console.error(`❌ [DB] Batch ${i + 1}/${batches.length} failed:`, error.message);
            // Add null for each failed document in this batch
            batchDocRefs.forEach(() => results.push(null));
        }
    }

    return results;
}

/**
 * Fetches global bot settings from Firestore.
 * @returns {Promise<Object>} - The settings object.
 */
async function getBotSettings() {
    try {
        return await getOrSetCache('bot:settings:global', 60 * 1000, async () => {
            const doc = await db.collection('settings').doc('global').get();
            if (doc.exists) {
                const data = doc.data();
                const botMode = data.botMode || 'auto';
                return {
                    botMode: botMode,
                    isBotActive: botMode !== 'off',
                    enableImageGen: data.imageGenEnabled !== false,
                    enableShareCards: data.enableShareCards === true, // Opt-in separate WhatsApp/Edu card uploads to save outbound bandwidth
                    enableAudioGen: data.enableAudioGen !== false, // Default true if undefined
                    enablePaidAudio: data.enablePaidAudio !== false, // Respect Paid Audio toggle
                    useLocalAudioOnly: data.useLocalAudioOnly || false,
                    enableBloggerSync: data.enableBloggerSync !== false, // 🆕 Admin toggle for Blogger
                    sendTrafficToWebsite: Boolean(data.sendTrafficToWebsite),
                    articleStatus: botMode === 'manual' ? 'draft' : 'published',
                    enableAI: true // Assumed true as no UI toggle exists yet
                };
            }
            return null;
        }) || {
            botMode: 'auto',
            isBotActive: true,
            enableImageGen: true,
            enableShareCards: false,
            enableAudioGen: true,
            enablePaidAudio: true,
            useLocalAudioOnly: false,
            enableBloggerSync: true,
            articleStatus: 'published',
            enableAI: true
        };
    } catch (error) {
        console.error("❌ Error fetching settings:", error.message);
    }
    // Default fallback
    return {
        botMode: 'auto',
        isBotActive: true,
        enableImageGen: true,
        enableShareCards: false,
        enableAudioGen: true,
        enablePaidAudio: true,
        useLocalAudioOnly: false,
        enableBloggerSync: true, // 🆕 Default: Blogger ON
        sendTrafficToWebsite: false,
        articleStatus: 'published',
        enableAI: true
    };
}

/**
 * 🧠 GOD-LEVEL: Fetches recent headlines for AI duplicate detection (cached 5m, invalidated on save).
 * @param {number} hours - Time window in hours (default 6)
 * @param {number} limit - Max headlines to fetch (default 20)
 * @returns {Promise<string[]>} - Array of recent headline strings
 */
async function getRecentHeadlines(hours = 6, limit = 20) {
    try {
        return await getOrSetCache('recent:headlines', 5 * 60 * 1000, async () => {
            const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000);
            const snapshot = await db.collection('articles')
                .where('createdAt', '>', cutoff)
                .orderBy('createdAt', 'desc')
                .limit(limit)
                .select('headline')
                .get();

            const headlines = snapshot.docs
                .map(doc => doc.data().headline)
                .filter(h => h);

            console.log(`     📋 [DB] Fetched ${headlines.length} recent headlines for duplicate check`);
            return headlines;
        });
    } catch (error) {
        console.error(`     ⚠️ [DB] Failed to fetch recent headlines: ${error.message}`);
        return []; // Return empty array on error - AI will just write without duplicate context
    }
}

module.exports = {
    db,
    admin,
    checkDuplicate,
    warmDuplicateCache,
    findDocumentByField,
    saveDocument,
    updateDocument,
    saveDocumentsBatch,
    getBotSettings,
    getRecentHeadlines,
    invalidateMandiCaches,
    invalidateArticleFeedCaches,
    notifyWhatsAppWebhook
};

