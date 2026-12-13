if (process.env.CI) {
    require('dotenv').config({ path: '.env' });
} else {
    require('dotenv').config({ path: '.env.local', override: true });
}

const aiWriter = require('../services/ai-writer');
const imageGen = require('../services/image-gen');
const newsCardGen = require('../services/news-card-gen');
const dbService = require('../services/db-service');
const topicCache = require('../services/topic-cache');
const mandiApi = require('../services/mandi-api');
const { getCategoryFallback } = require('../../lib/stockImages');
const { getReadableDate, getISTDateKey } = require('../../lib/dateUtils');
const { getPrompt, fillTemplate } = require('../services/prompt-service');

// Process-level cache of mandi_rates/latest (avoids extra Firestore reads on 30-min checks)
let cachedLiveDoc = null;

function formatINR(val) {
    const num = Number(String(val ?? '').replace(/,/g, '').trim());
    if (!Number.isNaN(num) && num > 0) {
        return `₹${num.toLocaleString('en-IN')}`;
    }
    const str = String(val ?? '').trim();
    return str && str.toLowerCase() !== 'n/a' ? `₹${str}` : '—';
}

function detectMarketHeaderFromText(text = '') {
    const lower = String(text).toLowerCase();
    if (lower.includes('मेड़ता') || lower.includes('merta')) return 'मेड़ता सिटी मंडी भाव';
    if (lower.includes('कुचामन') || lower.includes('kuchaman')) return 'कुचामन सिटी मंडी भाव';
    if (lower.includes('डेगाना') || lower.includes('degana')) return 'डेगाना मंडी भाव';
    if (lower.includes('डीडवाना') || lower.includes('didwana') || lower.includes('deedwana')) return 'डीडवाना मंडी भाव';
    if (lower.includes('जायल') || lower.includes('jayal')) return 'जायल मंडी भाव';
    return 'नागौर मंडी भाव';
}

function buildRatesHtmlTable(rates = []) {
    if (!rates || rates.length === 0) return '';
    const hasModal = rates.some(r => r.modal !== undefined && r.modal !== null && Number(r.modal) > 0);
    const rowsHtml = rates.map(r => `
        <tr>
            <td><strong>${r.crop}</strong></td>
            <td>${formatINR(r.min)}</td>
            ${hasModal ? `<td>${formatINR(r.modal)}</td>` : ''}
            <td><strong>${formatINR(r.max)}</strong></td>
        </tr>`).join('');

    return `
        <table>
            <thead>
                <tr>
                    <th>फसल (जिंस)</th>
                    <th>न्यूनतम भाव</th>
                    ${hasModal ? '<th>मॉडल भाव</th>' : ''}
                    <th>अधिकतम भाव</th>
                </tr>
            </thead>
            <tbody>${rowsHtml}
            </tbody>
        </table>`;
}

function buildRatesBulletList(rates = []) {
    if (!rates || rates.length === 0) return '';
    const items = rates.map(r => {
        const parts = [];
        if (r.min) parts.push(`न्यूनतम ${formatINR(r.min)}`);
        if (r.modal) parts.push(`मॉडल ${formatINR(r.modal)}`);
        if (r.max) parts.push(`अधिकतम ${formatINR(r.max)}`);
        return `<li><strong>${r.crop}:</strong> ${parts.join(', ')} प्रति क्विंटल</li>`;
    }).join('');
    return `<ul>${items}</ul>`;
}

async function getCachedLiveMandiDoc() {
    if (cachedLiveDoc) return cachedLiveDoc;
    try {
        if (!dbService.db) return { markets: {} };
        const doc = await dbService.db.collection('mandi_rates').doc('latest').get();
        if (doc.exists) {
            cachedLiveDoc = doc.data() || { markets: {} };
            if (!cachedLiveDoc.markets) cachedLiveDoc.markets = {};
            return cachedLiveDoc;
        }
    } catch (err) {
        console.warn(`     ⚠️ [Mandi Bot] Could not hydrate mandi_rates/latest: ${err.message}`);
    }
    cachedLiveDoc = { markets: {} };
    return cachedLiveDoc;
}

async function generateOfficialMarketNarrative(market, previousMarket, settings) {
    const topCrops = market.summaryRates.slice(0, 3).map(r => r.crop).join(', ');
    const fallbackHeadline = `${market.hindiName} भाव (${market.cardDate}): ${topCrops} समेत प्रमुख फसलों के ताज़ा दाम देखें`;
    const fallbackLead = `<p><strong>हमारे ${market.tehsil} संवाददाता के अनुसार:</strong> ${market.hindiDate} को ${market.hindiName} (${market.districtHi}) में कृषि उपज मंडी नीलामी के ताज़ा आधिकारिक भाव जारी कर दिए गए हैं। आज कुल ${market.summaryRates.length} प्रमुख जिंसों के न्यूनतम, मॉडल और अधिकतम भाव नीचे दी गई तालिका में देखें।</p>`;
    const fallbackSalah = `<p><strong>किसान सलाह:</strong> मंडी में अपनी फसल बेचने से पहले नमी और गुणवत्ता (ग्रेड) का विशेष ध्यान रखें। साफ व सूखे माल पर व्यापारियों से हमेशा प्रीमियम भाव मिलता है — भाव में उतार-चढ़ाव को देखते हुए किस्तों में बिक्री करना फायदेमंद रह सकता है।</p>`;

    if (!settings.enableAI) {
        return { headline: fallbackHeadline, leadParagraph: fallbackLead, kisanSalah: fallbackSalah };
    }

    const prevMap = new Map();
    if (previousMarket && Array.isArray(previousMarket.summaryRates)) {
        previousMarket.summaryRates.forEach(r => prevMap.set(r.crop, r));
    }

    const comparisonLines = market.summaryRates.slice(0, 12).map(r => {
        const prev = prevMap.get(r.crop);
        let diffText = '';
        if (prev && prev.max && r.max && previousMarket.ymd !== market.ymd) {
            const diff = r.max - prev.max;
            if (diff > 0) diffText = ` (पिछले मंडी भाव से +₹${diff} तेज)`;
            else if (diff < 0) diffText = ` (पिछले मंडी भाव से -₹${Math.abs(diff)} नरम)`;
        }
        return `- ${r.crop}: न्यूनतम ₹${r.min}, मॉडल ₹${r.modal}, अधिकतम ₹${r.max} प्रति क्विंटल${diffText}`;
    }).join('\n');

    const prompt = `
ROLE: You are the Agricultural Market Desk Editor for DailyDhandora (Nagaur & Deedwana-Kuchaman's trusted portal).

TASK: Write a concise, accurate Hindi Mandi Bhav news intro & farmer advisory strictly from the official prices below.

MARKET: ${market.hindiName} (District: ${market.districtHi})
DATE: ${market.hindiDate}
RATES DATA:
${comparisonLines}

RULES:
1. NEVER invent any price, crop, or mandi name not listed above.
2. NEVER mention any external website/newspaper name.
3. Headline must mention "${market.shortName} मंडी भाव" + highlight 1-2 top crops (${topCrops}) in Hindi (<16 words).
4. Start leadParagraph with "हमारे **${market.tehsil}** संवाददाता के अनुसार...".
5. Keep tone crisp, helpful for Rajasthan farmers.

OUTPUT JSON ONLY:
{
  "headline": "...",
  "leadParagraph": "<p>...</p>",
  "kisanSalah": "<p><strong>किसान सलाह:</strong> ...</p>"
}`;

    try {
        const aiData = await aiWriter.writeArticle(prompt);
        if (aiData && aiData.headline) {
            return {
                headline: String(aiData.headline).trim(),
                leadParagraph: aiData.leadParagraph || fallbackLead,
                kisanSalah: aiData.kisanSalah || fallbackSalah
            };
        }
    } catch (err) {
        console.warn(`     ⚠️ [Mandi Bot] AI narrative fallback for ${market.slug}: ${err.message}`);
    }

    return { headline: fallbackHeadline, leadParagraph: fallbackLead, kisanSalah: fallbackSalah };
}

async function updateMandiBotStatus(status, articlesGenerated = 0, error = null) {
    try {
        if (!dbService.db) return;
        await dbService.db.collection('system_config').doc('bot_status').set({
            mandi: {
                lastRun: new Date(),
                status,
                articlesGenerated,
                error
            }
        }, { merge: true });
    } catch (e) {
        console.warn(`     ⚠️ [Mandi Bot] Failed updating bot_status: ${e.message}`);
    }
}

/**
 * 🌾 ACTIVE MODE: Official Multi-Mandi Updater (data.gov.in / Agmarknet)
 * Fetches Nagaur + Deedwana-Kuchaman APMCs (Merta City, Nagaur, Kuchaman, Degana, Deedwana, Jayal).
 */
async function run() {
    console.log("\n🌾 [Mandi Bot] Starting Multi-Mandi Official Sync...");

    const settings = await dbService.getBotSettings();
    if (!settings.isBotActive) {
        console.log("  🛑 [Mandi Bot] Disabled by Admin. Exiting.");
        return 0;
    }

    const fetchResult = await mandiApi.fetchNagaurKuchamanRates();
    if (!fetchResult.ok) {
        await updateMandiBotStatus('error', 0, fetchResult.reason);
        return 0;
    }

    const markets = fetchResult.markets || [];
    if (markets.length === 0) {
        console.log(`     😴 [Mandi Bot] No Nagaur/Kuchaman APMC records reported yet today (${fetchResult.reason}).`);
        return 0;
    }

    const liveDoc = await getCachedLiveMandiDoc();
    const existingMarkets = liveDoc.markets || {};

    // Identify markets whose digest or date advanced
    const changedMarkets = markets.filter(m => {
        const prev = existingMarkets[m.slug];
        if (!prev) return true;
        if (m.ymd < (prev.ymd || '')) return false; // Never regress to older arrival_date
        return prev.digest !== m.digest || prev.ymd !== m.ymd;
    });

    if (changedMarkets.length === 0) {
        console.log(`     😴 [Mandi Bot] Rates unchanged across ${markets.length} Nagaur/Kuchaman APMC(s). 0 writes.`);
        return 0;
    }

    console.log(`     ✨ [Mandi Bot] Detected fresh updates for ${changedMarkets.map(m => `${m.hindiName} (${m.summaryRates.length} crops)`).join(', ')}`);

    // 1. Save consolidated live rates snapshot in single Firestore doc mandi_rates/latest (1 read on frontend!)
    const mergedMarkets = { ...existingMarkets };
    for (const m of changedMarkets) {
        mergedMarkets[m.slug] = {
            slug: m.slug,
            rawMarket: m.rawMarket,
            hindiName: m.hindiName,
            shortName: m.shortName,
            tehsil: m.tehsil,
            districtHi: m.districtHi,
            priority: m.priority,
            arrivalDate: m.arrivalDate,
            ymd: m.ymd,
            hindiDate: m.hindiDate,
            cardDate: m.cardDate,
            digest: m.digest,
            updatedAtIso: new Date().toISOString(),
            rows: m.rows,
            summaryRates: m.summaryRates
        };
    }

    // Determine newest ymd overall across stored markets
    const sortedStored = Object.values(mergedMarkets).sort((a, b) => (b.ymd || '').localeCompare(a.ymd || ''));
    const latestOverview = sortedStored[0] || {};

    const nextLiveDoc = {
        markets: mergedMarkets,
        latestYmd: latestOverview.ymd || getISTDateKey(0),
        latestHindiDate: latestOverview.hindiDate || getReadableDate(),
        source: 'Agmarknet / data.gov.in',
        updatedAtIso: new Date().toISOString(),
        updatedAt: dbService.admin.firestore.FieldValue.serverTimestamp()
    };

    if (dbService.db) {
        await dbService.db.collection('mandi_rates').doc('latest').set(nextLiveDoc, { merge: true });
        cachedLiveDoc = nextLiveDoc;
        console.log(`     💾 [Mandi Bot] Updated mandi_rates/latest (${Object.keys(mergedMarkets).length} markets stored).`);
    }

    // 2. Publish or update formatted Hindi bulletin articles for fresh markets (Today or Yesterday only)
    const todayYMD = getISTDateKey(0);
    const yesterdayYMD = getISTDateKey(1);
    let publishedCount = 0;

    for (const market of changedMarkets) {
        if (market.ymd !== todayYMD && market.ymd !== yesterdayYMD) {
            console.log(`     ⏭️ [Mandi Bot] Skipping article publish for older date ${market.ymd} (${market.hindiName}) — live table still updated.`);
            continue;
        }

        const sourceUrl = `data-gov://9ef84268/${market.slug}/${market.ymd}`;
        const existingArticle = await dbService.findDocumentByField('articles', 'sourceUrl', sourceUrl);

        if (existingArticle && existingArticle.data?.ratesDigest === market.digest) {
            console.log(`     ⏭️ [Mandi Bot] Article already synced for ${market.hindiName} (${market.ymd}).`);
            continue;
        }

        // Skip publishing update if existing article already had equal or more crops unless prices changed
        const previousMarketSnapshot = existingMarkets[market.slug];
        const narrative = await generateOfficialMarketNarrative(market, previousMarketSnapshot, settings);

        // Generate Rate Card Image (ImgBB -> Cloudinary fallback)
        let cardUrl = null;
        try {
            console.log(`     🎨 [Mandi Bot] Generating Rate Card for ${market.hindiName} (${market.summaryRates.length} crops)...`);
            const cardBuffer = await newsCardGen.generateMandiCard(
                market.summaryRates,
                market.cardDate,
                `${market.hindiName} भाव`
            );
            if (cardBuffer) {
                cardUrl = await imageGen.uploadToImgBB(cardBuffer);
            }
        } catch (cardErr) {
            console.error(`     ⚠️ [Mandi Bot] Card Gen Failed (${market.hindiName}): ${cardErr.message}`);
        }

        const finalImageUrl = cardUrl || getCategoryFallback('Mandi Bhav', narrative.headline);
        const imageType = cardUrl ? 'card' : 'stock';

        const htmlContent = [
            narrative.leadParagraph,
            `<h3>${market.hindiName} के ताज़ा भाव (${market.hindiDate})</h3>`,
            buildRatesHtmlTable(market.rows),
            narrative.kisanSalah,
            `<h3>प्रमुख जिंस भाव सारांश (प्रति क्विंटल)</h3>`,
            buildRatesBulletList(market.summaryRates.slice(0, 12)),
            `<p><strong>नोट:</strong> ये भाव कृषि उपज मंडी समिति (${market.rawMarket}) में फसल की गुणवत्ता, नमी और बोली के अनुसार दर्ज आधिकारिक न्यूनतम, मॉडल और अधिकतम दरें हैं। रोज़ाना सबसे पहले लाइव मंडी रेट देखने के लिए <a href="/mandi-bhav">DailyDhandora लाइव मंडी भाव पेज</a> बुकमार्क करें।</p>`
        ].join('\n');

        const cropTags = market.summaryRates.slice(0, 5).map(r => `${r.crop} भाव`);
        const articlePayload = {
            headline: narrative.headline,
            content: htmlContent,
            tags: ['Mandi Bhav', 'मंडी भाव', market.shortName, market.hindiName, market.districtHi, ...cropTags, `Rates: ${market.ymd}`],
            category: 'मंडी भाव',
            sourceUrl,
            imageUrl: finalImageUrl,
            shareCardUrl: finalImageUrl,
            imageType,
            rates: market.summaryRates,
            ratesDigest: market.digest,
            marketSlug: market.slug,
            marketName: market.hindiName,
            arrivalDate: market.ymd,
            status: settings.articleStatus,
            author: 'MandiBot (Official Agmarknet)'
        };

        if (existingArticle) {
            const updated = await dbService.updateDocument('articles', existingArticle.id, articlePayload);
            if (updated) publishedCount++;
        } else {
            const savedId = await dbService.saveDocument('articles', articlePayload);
            if (savedId) {
                publishedCount++;
                await topicCache.logTopic(narrative.headline, 'mandi-bot');
            }
        }
    }

    await updateMandiBotStatus('success', publishedCount, null);
    await dbService.invalidateMandiCaches();
    console.log(`     ✅ [Mandi Bot] Multi-Mandi Sync Complete (${changedMarkets.length} markets updated, ${publishedCount} bulletins saved).`);
    return publishedCount;
}

/**
 * 🔄 SHARED: Process unstructured Mandi text (fed by News Bot from Dainik Bhaskar)
 * Extracts rates, generates card, uploads reliably (ImgBB -> Cloudinary), and saves cleanly.
 */
async function processRawMandiData(rawHeadline, rawBody, sourceUrl, settings, enforcedDate = null) {
    console.log(`\n  🌾 [Mandi Bot] Processing data from: ${sourceUrl}`);

    // Prevent duplicate re-processing of same Bhaskar sourceUrl
    if (sourceUrl) {
        const alreadySaved = await dbService.checkDuplicate('articles', 'sourceUrl', sourceUrl);
        if (alreadySaved) {
            console.log(`     ⏭️ [Mandi Bot] sourceUrl already exists in DB. Skipping duplicate.`);
            return false;
        }
    }

    // Context Configuration
    const now = new Date();
    const todayIST = getReadableDate();
    const todayYMD = getISTDateKey(0);

    const yest = new Date(now.getTime() - 86400000);
    const yesterdayIST = yest.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', year: 'numeric', month: 'long', day: 'numeric' });

    console.log(`     📅 Smart Date Window: ${yesterdayIST} to ${todayIST}`);

    // 1. AI WRITER & EXTRACTION
    const DEFAULT_MANDI_PROMPT = `
    ROLE: Mandi Analyst.
    CONTEXT: Today: {{today}}, Yesterday: {{yesterday}}.
    SOURCE: {{headline}} / {{content}}
    TASK: Extract Rates.
    VALIDITY: Only Today/Yesterday.
    OUTPUT: JSON { "rates": [], "date": "..." }
    `;

    const rawPrompt = await getPrompt('PROMPT_USER_MANDI', DEFAULT_MANDI_PROMPT);
    const prompt = fillTemplate(rawPrompt, {
        today: todayIST,
        yesterday: yesterdayIST,
        headline: rawHeadline,
        content: rawBody.substring(0, 3000),
        todayYMD: todayYMD
    });

    const aiData = await aiWriter.writeArticle(prompt);
    if (!aiData || !aiData.headline) {
        console.log("     ❌ [Mandi Bot] AI Rejected (Data too old or invalid).");
        return { rejected: true, reason: 'AI_FAILED' };
    }

    // 2. RATE VALIDATION LAYER v2.0
    if (!aiData.rates || !Array.isArray(aiData.rates) || aiData.rates.length === 0) {
        console.log("     🚫 [Mandi Bot] REJECTED: No actual crop rates found in AI response.");
        console.log("     ↩️ This content should be processed as general news instead.");
        return { rejected: true, reason: 'NO_RATES' };
    }

    const validRates = aiData.rates.filter(r => {
        const min = String(r.min || '').toLowerCase();
        const max = String(r.max || '').toLowerCase();
        return (min !== 'n/a' && min !== '' && min !== '0') ||
            (max !== 'n/a' && max !== '' && max !== '0');
    });

    if (validRates.length === 0) {
        console.log("     🚫 [Mandi Bot] REJECTED: All rates are N/A or invalid.");
        console.log(`     📊 Received ${aiData.rates.length} rates, but all were N/A.`);
        return { rejected: true, reason: 'ALL_NA' };
    }

    console.log(`     ✅ [Mandi Bot] Rate Validation PASSED: ${validRates.length}/${aiData.rates.length} valid rates.`);

    const detectedDate = aiData.date || todayYMD;
    const marketHeader = detectMarketHeaderFromText(`${rawHeadline} ${aiData.headline}`);

    // 3. GENERATE CARD (ImgBB upload with Stock Fallback)
    let shareCardUrl = null;
    let imageUrl = null;
    let cardUploadAttempted = false;

    if (validRates.length > 0) {
        console.log(`     🎨 [Mandi Bot] Generating Rate Card (${marketHeader}) for ${validRates.length} crops...`);
        try {
            const cardBuffer = await newsCardGen.generateMandiCard(validRates, detectedDate, marketHeader);
            if (cardBuffer) {
                cardUploadAttempted = true;
                shareCardUrl = await imageGen.uploadToImgBB(cardBuffer);
                imageUrl = shareCardUrl;
            }
        } catch (e) {
            console.error(`     ⚠️ [Mandi Bot] Rate Card Gen Failed: ${e.message}`);
        }
    }

    // Only attempt AI image generation if cardBuffer wasn't built; if ImgBB upload itself failed, go straight to stock fallback
    if (!imageUrl && !cardUploadAttempted && settings.enableImageGen && settings.enableAI) {
        imageUrl = await imageGen.generateImage(`Busy indian grain market, sacks of crops, farmers trading, realistic, 4k`);
    }
    if (!imageUrl) {
        imageUrl = getCategoryFallback('Mandi Bhav', aiData?.headline);
    }

    const imageType = shareCardUrl ? 'card' : 'stock';
    let finalContent = aiData.content || '';
    if (!finalContent.includes('<table')) {
        finalContent = `${finalContent}\n<h3>प्रमुख जिंस भाव तालिका (${detectedDate})</h3>\n${buildRatesHtmlTable(validRates)}`;
    }

    // 4. SAVE
    const articleData = {
        headline: aiData.headline,
        content: finalContent,
        tags: [...(aiData.tags || []), 'Mandi Bhav', `Rates: ${detectedDate}`],
        category: 'मंडी भाव',
        sourceUrl: sourceUrl,
        imageUrl: imageUrl,
        shareCardUrl: shareCardUrl || imageUrl,
        imageType: imageType,
        rates: validRates,
        status: settings.articleStatus,
        author: 'MandiBot (via News)'
    };

    const isDuplicate = await dbService.checkDuplicate('articles', 'headline', aiData.headline);
    if (isDuplicate) {
        console.log("     ⚠️ [Mandi Bot] Duplicate headline. Skipping save.");
        return false;
    }

    const savedId = await dbService.saveDocument('articles', articleData);
    if (!savedId) return false;

    await topicCache.logTopic(aiData.headline, 'mandi-bot');
    await dbService.invalidateMandiCaches();

    console.log(`     ✅ [Mandi Bot] Saved Mandi Update: ${aiData.headline} (${imageType})`);
    return true;
}

module.exports = { run, processRawMandiData, buildRatesHtmlTable };

if (require.main === module) {
    run().then(count => {
        console.log(`🌾 [Mandi Bot] Standalone execution finished (updated ${count} bulletins).`);
        process.exit(0);
    }).catch(err => {
        console.error('❌ [Mandi Bot] Standalone error:', err);
        process.exit(1);
    });
}
