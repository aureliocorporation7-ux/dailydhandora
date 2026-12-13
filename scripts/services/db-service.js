if (process.env.CI) {
    require('dotenv').config({ path: '.env' });
} else {
    require('dotenv').config({ path: '.env.local', override: true });
}

const { db, admin } = require('../../lib/firebase');
const bloggerService = require('./blogger-service');
const { deleteCacheKeys } = require('../../lib/serverCache');

// Process-level bounded cache of confirmed duplicate field values to avoid redundant queries
const MAX_SEEN_CACHE = 500;
const seenFieldCache = new Map();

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
 * Checks if a document exists in a collection based on a field value.
 * @param {string} collectionName - 'articles', 'schemes', etc.
 * @param {string} field - The field to check (e.g., 'slug', 'sourceUrl', 'headline').
 * @param {string} value - The value to search for.
 * @returns {Promise<boolean>} - True if duplicate exists.
 */
async function checkDuplicate(collectionName, field, value) {
    if (!value) return false;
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
        console.log(`✅ [DB] Updated ${collectionName}/${docId}`);
        return true;
    } catch (error) {
        console.error(`❌ [DB] Update failed for ${collectionName}/${docId}:`, error.message);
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
                console.log(`✅ [DB] Document saved to ${collectionName}/${docId} (attempt ${attempt}/${maxRetries})`);
                
                // 🚀 BLOGGER AUTO-POST: Trigger if it's a published article AND Blogger sync is enabled
                if (collectionName === 'articles' && finalData.status === 'published') {
                    try {
                        // 🛡️ Check admin toggle before posting
                        const settingsDoc = await db.collection('settings').doc('global').get();
                        const bloggerEnabled = settingsDoc.exists ? settingsDoc.data().enableBloggerSync !== false : true;
                        if (bloggerEnabled) {
                            await bloggerService.publishToBlogger(finalData, docId || docRef.id, db);
                        } else {
                            console.log('⏭️ [Blogger] Skipped: Blogger Sync disabled by Admin.');
                        }
                    } catch (err) {
                        console.error('⚠️ [Blogger Hook Error]:', err.message);
                    }
                }
                
                return docId;
            } else {
                const docRef = await db.collection(collectionName).add(finalData);
                if (finalData.sourceUrl) markSeen(collectionName, 'sourceUrl', finalData.sourceUrl);
                if (finalData.headline) markSeen(collectionName, 'headline', finalData.headline);
                console.log(`✅ [DB] Document saved to ${collectionName}/${docRef.id} (attempt ${attempt}/${maxRetries})`);
                
                // 🚀 BLOGGER AUTO-POST: Trigger if it's a published article AND Blogger sync is enabled
                if (collectionName === 'articles' && finalData.status === 'published') {
                    try {
                        const settingsDoc = await db.collection('settings').doc('global').get();
                        const bloggerEnabled = settingsDoc.exists ? settingsDoc.data().enableBloggerSync !== false : true;
                        if (bloggerEnabled) {
                            await bloggerService.publishToBlogger(finalData, docRef.id, db);
                        } else {
                            console.log('⏭️ [Blogger] Skipped: Blogger Sync disabled by Admin.');
                        }
                    } catch (err) {
                        console.error('⚠️ [Blogger Hook Error]:', err.message);
                    }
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
        // console.log("  ⚙️ [DB Service] Fetching Admin Settings...\"); // Too noisy for every loop? Maybe okay.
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
                articleStatus: botMode === 'manual' ? 'draft' : 'published',
                enableAI: true // Assumed true as no UI toggle exists yet
            };
        }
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
        articleStatus: 'published',
        enableAI: true
    };
}

/**
 * 🧠 GOD-LEVEL: Fetches recent headlines for AI duplicate detection.
 * Used to pass headline context to AI so it can semantically detect duplicates.
 * @param {number} hours - Time window in hours (default 6)
 * @param {number} limit - Max headlines to fetch (default 20)
 * @returns {Promise<string[]>} - Array of recent headline strings
 */
async function getRecentHeadlines(hours = 6, limit = 20) {
    try {
        const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000);
        const snapshot = await db.collection('articles')
            .where('createdAt', '>', cutoff)
            .orderBy('createdAt', 'desc')
            .limit(limit)
            .get();

        const headlines = snapshot.docs
            .map(doc => doc.data().headline)
            .filter(h => h); // Filter out any null/undefined

        console.log(`     📋 [DB] Fetched ${headlines.length} recent headlines for duplicate check`);
        return headlines;
    } catch (error) {
        console.error(`     ⚠️ [DB] Failed to fetch recent headlines: ${error.message}`);
        return []; // Return empty array on error - AI will just write without duplicate context
    }
}

module.exports = {
    db,
    admin,
    checkDuplicate,
    findDocumentByField,
    saveDocument,
    updateDocument,
    saveDocumentsBatch,
    getBotSettings,
    getRecentHeadlines,
    invalidateMandiCaches
};

