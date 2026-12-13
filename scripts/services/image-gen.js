if (process.env.CI) {
    require('dotenv').config({ path: '.env' });
} else {
    require('dotenv').config({ path: '.env.local', override: true });
}

const axios = require('axios');
const FormData = require('form-data');
const { HfInference } = require('@huggingface/inference');

// Track rate-limited ImgBB keys per process so backup keys take over immediately
const imgbbCooldowns = new Map();

function getImgBBKeys() {
    return [
        { label: 'ImgBB Key 1 (Primary)', key: process.env.IMGBB },
        { label: 'ImgBB Key 2 (Backup)', key: process.env.IMGBB_BACKUP },
        { label: 'ImgBB Key 3 (Reserve)', key: process.env.IMGBB_BACKUP2 }
    ].filter(entry => Boolean(entry.key && entry.key.trim()));
}

// 🛡️ Startup validation
if (getImgBBKeys().length === 0) {
    console.warn('⚠️ [ImgBB] WARNING: No IMGBB env keys configured! Card uploads will use stock fallbacks.');
}

/**
 * 🎨 Generates an image using HuggingFace Flux and uploads to ImgBB.
 * @param {string} prompt - The image generation prompt.
 * @returns {Promise<string|null>} - The URL of the uploaded image or null on failure.
 */
async function generateImage(prompt) {
    console.log(`
  🎨 [Image Gen] Starting Process...`);
    console.log(`     Prompt: "${prompt.substring(0, 50)}"...`);

    const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    async function tryGenerate(token, label) {
        if (!token) {
            console.log(`     ⚠️ [Image Gen] ${label} is missing/undefined. Skipping.`);
            return null;
        }
        try {
            console.log(`     🔑 [Image Gen] Attempting generation with ${label}...`);
            const hfClient = new HfInference(token);
            const result = await hfClient.textToImage({
                model: "black-forest-labs/FLUX.1-schnell",
                inputs: prompt,
                parameters: { guidance_scale: 0.0, num_inference_steps: 4, wait_for_model: true }
            });
            const buffer = Buffer.from(await result.arrayBuffer());
            if (buffer.length > 0) {
                console.log(`     ✅ [Image Gen] Success! Image generated with ${label}. Size: ${buffer.length} bytes.`);
                return buffer;
            }
        } catch (err) {
            console.log(`     ❌ [Image Gen] ${label} Failed: ${err.message}`);
        }
        return null;
    }

    let buffer = await tryGenerate(process.env.HUGGINGTOCK, "Token 1 (Primary)");

    if (!buffer && process.env.HUGGINGTOCK_BACKUP) {
        console.log(`     🔄 [Image Gen] Switching to Backup Token 1...`);
        await wait(2000);
        buffer = await tryGenerate(process.env.HUGGINGTOCK_BACKUP, "Token 2 (Backup)");
    }

    if (!buffer && process.env.HUGGINGTOCK_BACKUP2) {
        console.log(`     🔄 [Image Gen] Switching to Backup Token 2...`);
        await wait(2000);
        buffer = await tryGenerate(process.env.HUGGINGTOCK_BACKUP2, "Token 3 (Reserve)");
    }

    if (!buffer) {
        console.error("  ❌ [Image Gen] CRITICAL: All image tokens exhausted. Generation failed.");
        return null;
    }

    return await uploadToImgBB(buffer);
}

/**
 * 📤 Uploads an image buffer to ImgBB.
 * Uses primary `IMGBB` normally; key rotation activates only when backup keys (`IMGBB_BACKUP`, `IMGBB_BACKUP2`) are configured.
 * @param {Buffer} buffer - The image buffer.
 * @returns {Promise<string|null>} - The URL of the uploaded image or null on failure (triggers normal stock fallback).
 */
async function uploadToImgBB(buffer) {
    if (!buffer) return null;

    const keys = getImgBBKeys();
    if (keys.length === 0) {
        console.error("     ❌ [ImgBB] Upload skipped: No IMGBB API key configured!");
        return null;
    }

    const hasBackupKeys = keys.length > 1;
    const encodedImage = buffer.toString('base64');
    const now = Date.now();

    for (let i = 0; i < keys.length; i++) {
        const { label, key } = keys[i];

        if (hasBackupKeys) {
            const blockedUntil = imgbbCooldowns.get(key) || 0;
            if (now < blockedUntil) {
                console.log(`     ⏭️ [ImgBB] Skipping ${label} (rate-limit cooldown active).`);
                continue;
            }
        }

        try {
            console.log(`     📤 [ImgBB] Uploading${hasBackupKeys ? ` with ${label}` : ''}...`);
            const params = new URLSearchParams();
            params.append('key', key.trim());
            params.append('image', encodedImage);

            const res = await axios.post('https://api.imgbb.com/1/upload', params.toString(), {
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                maxBodyLength: Infinity,
                maxContentLength: Infinity,
                timeout: 20000
            });

            if (res.data?.success && res.data?.data?.url) {
                console.log(`     ✅ [ImgBB] Upload Complete${hasBackupKeys ? ` (${label})` : ''}: ${res.data.data.url}`);
                return res.data.data.url;
            }
            console.error(`     ❌ [ImgBB] Upload Failed: ${JSON.stringify(res.data)}`);
        } catch (e) {
            const errCode = e.response?.data?.error?.code;
            const detail = e.response?.data ? JSON.stringify(e.response.data) : e.message;
            console.error(`     ❌ [ImgBB] Error: ${detail}`);

            if (hasBackupKeys && (errCode === 100 || /rate limit/i.test(detail))) {
                imgbbCooldowns.set(key, Date.now() + 30 * 60 * 1000);
                if (i < keys.length - 1) {
                    console.warn(`     🔄 [ImgBB] ${label} hit rate limit — trying backup key...`);
                }
            }
        }
    }

    return null;
}

/**
 * 🔄 Smart Image Fallback System
 * Priority: AI Generated → Stock Image → Card Generation
 * 
 * @param {string} category - Article category (Hindi)
 * @param {string} headline - Article headline (for card generation)
 * @param {string|null} imagePrompt - AI image generation prompt
 * @param {Object} settings - Bot settings { enableImageGen, enableAI }
 * @returns {Promise<{url: string, type: string}>} - Image URL and type
 */
async function getImageWithFallback(category, headline, imagePrompt, settings = {}) {
    console.log(`\n  🔄 [Image Fallback] Starting for category: ${category}`);

    const stockLib = require('../../lib/stockImages');

    // Priority 1: AI Generated Image (only if AI images are enabled)
    const aiImagesEnabled = settings.enableAIImages !== false; // Default true
    if (settings.enableImageGen && aiImagesEnabled && settings.enableAI && imagePrompt) {
        console.log(`     🎨 [P1] Trying AI Image Generation (AI images enabled: ${aiImagesEnabled})...`);
        const aiImage = await generateImage(imagePrompt);
        if (aiImage) {
            console.log(`     ✅ [P1] AI Image Generated!`);
            return { url: aiImage, type: 'ai_generated' };
        }
        console.log(`     ⚠️ [P1] AI Generation failed, trying next...`);
    } else {
        const skipReason = !settings.enableImageGen ? 'imageGen disabled' :
                          !aiImagesEnabled ? 'AI images disabled' :
                          !settings.enableAI ? 'AI disabled' : 'no prompt';
        console.log(`     ⏭️ [P1] Skipped (${skipReason})`);
    }

    // Priority 2: Stock Image (if category has real images) - ALWAYS AVAILABLE
    if (stockLib.hasStockImages(category)) {
        console.log(`     📷 [P2] Using Stock Image for: ${category}`);
        const stockUrl = stockLib.getCategoryFallback(category, headline);
        return { url: stockUrl, type: 'stock' };
    }
    console.log(`     ⚠️ [P2] No stock images for: ${category}`);

    // Priority 3: Generate Card (for WhatsApp essentials) - ALWAYS AVAILABLE
    if (stockLib.isWhatsAppEssential(category)) {
        console.log(`     🎴 [P3] Generating Card for WhatsApp (${category})...`);
        try {
            const newsCardGen = require('./news-card-gen');
            const today = new Date().toISOString().split('T')[0];

            let cardBuffer = null;

            // Choose card type based on category
            if (category.includes('मंडी भाव')) {
                // Mandi card needs rate data - use a placeholder message
                console.log(`     ⚠️ [P3] Mandi card requires rate data, using News Card fallback`);
                cardBuffer = await newsCardGen.generateEduCard(headline, today);
            } else if (category.includes('शिक्षा विभाग')) {
                cardBuffer = await newsCardGen.generateEduCard(headline, today);
            } else {
                // Default to Edu card style for other WhatsApp essentials
                cardBuffer = await newsCardGen.generateEduCard(headline, today);
            }

            if (cardBuffer) {
                const cardUrl = await uploadToImgBB(cardBuffer);
                if (cardUrl) {
                    console.log(`     ✅ [P3] Card Generated & Uploaded!`);
                    return { url: cardUrl, type: 'card' };
                }
            }
        } catch (e) {
            console.error(`     ❌ [P3] Card Generation failed: ${e.message}`);
        }
    }

    // Final Fallback: Default stock image - ALWAYS AVAILABLE
    console.log(`     📷 [Fallback] Using default stock image`);
    return { url: stockLib.getCategoryFallback('default', headline), type: 'fallback' };
}

module.exports = { generateImage, uploadToImgBB, getImageWithFallback };