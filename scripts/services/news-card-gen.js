const satori = require('satori').default;
const { Resvg } = require('@resvg/resvg-js');
const sharp = require('sharp');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

// 🔤 FONT CONFIGURATION
// Using Hind font - specifically designed for Hindi with proper matra rendering
// Hind is optimized for UI and has excellent Devanagari support
// Source: Official Google Fonts repository
const DEVANAGARI_FONT_URL = "https://github.com/nicholaswmin/font-files/raw/master/fonts/NotoSansDevanagari/NotoSansDevanagari-Regular.ttf";
const DEVANAGARI_FONT_FILENAME = 'NotoSansDevanagari-Regular.ttf';
const LATIN_FONT_FILENAME = 'NotoSans-Bold.ttf';
const LOGO_FILENAME = 'logo.png';

// 🔍 Multiple paths to check (Render standalone build changes cwd)
const POSSIBLE_PATHS = [
    __dirname,                                              // Same folder as this file (MOST RELIABLE)
    path.join(process.cwd(), 'public'),                    // Local dev
    path.join(__dirname, '../../public'),                   // Relative to this file
    path.join(process.cwd(), '.next/standalone/public'),   // Standalone build
    '/app/public',                                          // Render absolute path
    '/app/.next/standalone/public',                         // Render standalone
    '/app/scripts/services'                                 // Render scripts folder
];

// 🗺️ Path resolution cache
const PATH_RESOLUTION_CACHE = new Map();

// Find the correct paths with caching
function findPath(filename) {
    // Check cache first
    if (PATH_RESOLUTION_CACHE.has(filename)) {
        const cachedPath = PATH_RESOLUTION_CACHE.get(filename);
        if (fs.existsSync(cachedPath)) {
            return cachedPath;
        } else {
            // Cached path no longer exists, remove from cache
            PATH_RESOLUTION_CACHE.delete(filename);
        }
    }

    for (const basePath of POSSIBLE_PATHS) {
        const fullPath = path.join(basePath, filename);
        if (fs.existsSync(fullPath)) {
            console.log(`  ✅ [Card Gen] Found ${filename} at: ${fullPath}`);
            // Cache the successful resolution
            PATH_RESOLUTION_CACHE.set(filename, fullPath);
            return fullPath;
        }
    }
    // Default fallback to cwd
    const fallbackPath = path.join(process.cwd(), 'public', filename);
    PATH_RESOLUTION_CACHE.set(filename, fallbackPath);
    return fallbackPath;
}

// 🏗️ Font caching with timestamp for freshness
let DEVANAGARI_FONT_PATH = null;
let LATIN_FONT_PATH = null;
let LOGO_PATH = null;
let DEVANAGARI_FONT_BUFFER = null;
let LATIN_FONT_BUFFER = null;
let FONT_CACHE_LOADED_AT = null;
const FONT_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours cache
const FONT_PATHS_RESOLVED = false;

/**
 * 📥 Ensures both Hindi and Latin fonts exist locally and loads them into memory.
 * Uses caching to avoid redundant file system operations.
 */
async function ensureFont() {
    const now = Date.now();
    
    // Check if fonts are already cached and still valid
    if (DEVANAGARI_FONT_BUFFER && LATIN_FONT_BUFFER && FONT_CACHE_LOADED_AT) {
        const cacheAge = now - FONT_CACHE_LOADED_AT;
        if (cacheAge < FONT_CACHE_TTL_MS) {
            console.log(`  ✅ [Card Gen] Using cached fonts (loaded ${Math.round(cacheAge / 1000)}s ago)`);
            return;
        } else {
            console.log(`  🔄 [Card Gen] Font cache expired (${Math.round(cacheAge / 1000)}s old), reloading...`);
        }
    }

    // Find font paths if not already resolved
    if (!DEVANAGARI_FONT_PATH) {
        DEVANAGARI_FONT_PATH = findPath(DEVANAGARI_FONT_FILENAME);
    }
    if (!LATIN_FONT_PATH) {
        LATIN_FONT_PATH = findPath(LATIN_FONT_FILENAME);
    }
    if (!LOGO_PATH) {
        LOGO_PATH = findPath(LOGO_FILENAME);
    }

    // Load Devanagari font with caching
    if (fs.existsSync(DEVANAGARI_FONT_PATH)) {
        console.log(`  ✅ [Card Gen] Devanagari font exists at: ${DEVANAGARI_FONT_PATH}`);
        if (!DEVANAGARI_FONT_BUFFER) {
            DEVANAGARI_FONT_BUFFER = fs.readFileSync(DEVANAGARI_FONT_PATH);
            console.log(`  ✅ [Card Gen] Devanagari font loaded (${DEVANAGARI_FONT_BUFFER.length} bytes)`);
        }
    } else {
        console.log("  📥 [Card Gen] Devanagari font not found, downloading...");
        try {
            const fontDir = path.dirname(DEVANAGARI_FONT_PATH);
            if (!fs.existsSync(fontDir)) {
                fs.mkdirSync(fontDir, { recursive: true });
            }
            const response = await axios({ url: DEVANAGARI_FONT_URL, responseType: 'arraybuffer' });
            fs.writeFileSync(DEVANAGARI_FONT_PATH, Buffer.from(response.data));
            DEVANAGARI_FONT_BUFFER = fs.readFileSync(DEVANAGARI_FONT_PATH);
            console.log("  ✅ [Card Gen] Devanagari font downloaded!");
        } catch (e) {
            console.error("  ❌ [Card Gen] Failed to download Devanagari font:", e.message);
        }
    }

    // Load Latin font with caching
    if (fs.existsSync(LATIN_FONT_PATH)) {
        console.log(`  ✅ [Card Gen] Latin font exists at: ${LATIN_FONT_PATH}`);
        if (!LATIN_FONT_BUFFER) {
            LATIN_FONT_BUFFER = fs.readFileSync(LATIN_FONT_PATH);
            console.log(`  ✅ [Card Gen] Latin font loaded (${LATIN_FONT_BUFFER.length} bytes)`);
        }
    } else {
        console.warn("  ⚠️ [Card Gen] Latin font not found, English text may show boxes!");
    }

    // Update cache timestamp
    if (DEVANAGARI_FONT_BUFFER || LATIN_FONT_BUFFER) {
        FONT_CACHE_LOADED_AT = now;
        console.log(`  ✅ [Card Gen] Font cache updated at ${new Date(now).toISOString()}`);
    }
}

/**
 * 🔄 Get Satori fonts configuration (both Devanagari and Latin)
 * IMPORTANT: Devanagari MUST be FIRST for proper Hindi rendering
 */
function getSatoriFonts() {
    const fonts = [];

    // 🔤 Add Devanagari font FIRST (PRIMARY for Hindi - fixes matra issues)
    if (DEVANAGARI_FONT_BUFFER) {
        fonts.push({
            name: 'Noto Sans Devanagari',
            data: DEVANAGARI_FONT_BUFFER,
            weight: 700,
            style: 'normal'
        });
        console.log('  ✅ [Fonts] Devanagari font loaded as PRIMARY');
    }

    // Add Latin font SECOND (fallback for English characters)
    if (LATIN_FONT_BUFFER) {
        fonts.push({
            name: 'Noto Sans',
            data: LATIN_FONT_BUFFER,
            weight: 700,
            style: 'normal'
        });
    }

    if (fonts.length === 0) {
        console.warn("  ⚠️ [Card Gen] No font buffers loaded!");
    }

    return fonts;
}

/**
 * ✂️ Wraps text into lines (Basic implementation)
 */
function wrapText(text, maxCharsPerLine = 35) {
    if (!text) return ["Update"];
    const words = text.split(' ');
    let lines = [];
    let currentLine = words[0];

    for (let i = 1; i < words.length; i++) {
        if ((currentLine + " " + words[i]).length < maxCharsPerLine) {
            currentLine += " " + words[i];
        } else {
            lines.push(currentLine);
            currentLine = words[i];
        }
    }
    lines.push(currentLine);
    return lines;
}

/**
 * 🖼️ Convert SVG string to PNG buffer using resvg-js
 */
function svgToPng(svgString, width = 1200) {
    const resvg = new Resvg(svgString, {
        fitTo: {
            mode: 'width',
            value: width
        }
    });
    return resvg.render().asPng();
}

const CARD_JPEG_OPTIONS = { quality: 80, mozjpeg: true };

/**
 * Loads and resizes the DailyDhandora logo if LOGO_PATH exists.
 */
async function loadResizedLogo(targetWidth) {
    if (!LOGO_PATH || !fs.existsSync(LOGO_PATH)) return null;
    return await sharp(LOGO_PATH).resize(targetWidth).toBuffer();
}

/**
 * Compresses any card raster buffer to quality-80 JPEG to minimize outbound upload bandwidth.
 */
async function encodeCardJpeg(inputBuffer, { resize = null, compositeOps = [] } = {}) {
    let pipeline = sharp(inputBuffer);
    if (resize) {
        pipeline = pipeline.resize(resize.width, resize.height);
    }
    if (compositeOps.length > 0) {
        pipeline = pipeline.composite(compositeOps);
    }
    return await pipeline.jpeg(CARD_JPEG_OPTIONS).toBuffer();
}

/**
 * Composites an optional logo onto a Satori SVG and outputs a compressed JPEG buffer.
 */
async function renderSatoriCardJpeg(svgString, width, { logoWidth = 120, logoTop = 10, logoLeft = 20 } = {}) {
    const pngBuffer = svgToPng(svgString, width);
    const logoBuffer = await loadResizedLogo(logoWidth);
    const compositeOps = logoBuffer ? [{ input: logoBuffer, top: logoTop, left: logoLeft }] : [];
    return await encodeCardJpeg(pngBuffer, { compositeOps });
}

/**
 * 🎴 Generates a "Breaking News" card.
 * @param {string} imageUrl - The background image URL.
 * @param {string} headline - The Hindi headline.
 * @returns {Promise<Buffer>} - The generated JPEG image buffer.
 */
async function generateNewsCard(imageUrl, headline) {
    try {
        await ensureFont();
        const fonts = getSatoriFonts();

        // 1. Download Background Image
        const inputImageBuffer = (await axios({ url: imageUrl, responseType: 'arraybuffer', timeout: 15000 })).data;

        // 2. Prepare Dimensions
        const width = 1200;
        const height = 675;

        // 3. Wrap headline into lines
        const lines = wrapText(headline, 40);

        // 4. Create overlay SVG using Satori
        const overlaySvg = await satori(
            {
                type: 'div',
                props: {
                    style: {
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'flex-end',
                        padding: '40px',
                        background: 'linear-gradient(to bottom, transparent 0%, transparent 40%, rgba(0,0,0,0.6) 60%, rgba(0,0,0,0.95) 100%)'
                    },
                    children: [
                        // Branding Tag
                        {
                            type: 'div',
                            props: {
                                style: {
                                    backgroundColor: '#DC2626',
                                    color: 'white',
                                    padding: '8px 20px',
                                    borderRadius: '5px',
                                    fontSize: '20px',
                                    fontWeight: 'bold',
                                    marginBottom: '20px',
                                    alignSelf: 'flex-start'
                                },
                                children: 'DAILY DHANDORA'
                            }
                        },
                        // Headline Lines
                        ...lines.map(line => ({
                            type: 'div',
                            props: {
                                style: {
                                    color: 'white',
                                    fontSize: '48px',
                                    fontWeight: 'bold',
                                    fontFamily: 'Noto Sans Devanagari',
                                    textShadow: '2px 2px 4px rgba(0,0,0,0.9)',
                                    lineHeight: 1.3
                                },
                                children: line
                            }
                        }))
                    ]
                }
            },
            { width, height, fonts }
        );

        // 5. Convert SVG overlay to PNG
        const overlayPngBuffer = svgToPng(overlaySvg, width);

        // 6. Load Logo (if exists)
        const logoBuffer = await loadResizedLogo(150);

        // 7. Composite everything using Sharp & export compressed JPEG
        const compositeOps = [
            { input: Buffer.from(overlayPngBuffer), top: 0, left: 0 }
        ];

        if (logoBuffer) {
            compositeOps.push({ input: logoBuffer, top: 20, left: width - 170 });
        }

        return await encodeCardJpeg(inputImageBuffer, {
            resize: { width, height },
            compositeOps
        });

    } catch (e) {
        console.error("❌ [Card Gen] Error:", e);
        return null;
    }
}

const PRIORITY_CROP_KEYWORDS = [
    'जीरा', 'jeera', 'cumin',
    'इसबगोल', 'isabgol', 'psyllium',
    'मूंग', 'moong',
    'ग्वार', 'guar', 'gwar',
    'सौंफ', 'saunf', 'soanf', 'fennel',
    'सरसों', 'रायड़ा', 'mustard', 'raida',
    'चना', 'chana', 'gram',
    'मैथी', 'मेथी', 'methi',
    'तिल', 'til', 'sesamum',
    'तारामीरा', 'taramira',
    'कपास', 'cotton',
    'मूंगफली', 'groundnut',
    'मोठ', 'moth',
    'ज्वार', 'jowar',
    'बाजरा', 'bajra',
    'गेहूं', 'wheat',
    'जौ', 'barley'
];

function getCropPriority(cropName = '') {
    const lower = String(cropName).toLowerCase();
    for (let i = 0; i < PRIORITY_CROP_KEYWORDS.length; i++) {
        if (lower.includes(PRIORITY_CROP_KEYWORDS[i])) return i;
    }
    return 999;
}

function formatPriceText(val) {
    if (val === null || val === undefined || val === '' || String(val).toLowerCase() === 'n/a') return '—';
    const num = Number(String(val).replace(/,/g, '').trim());
    if (!Number.isNaN(num) && num > 0) {
        return `₹${num.toLocaleString('en-IN')}`;
    }
    return `₹${String(val).trim()}`;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, w, h, r);
    } else {
        ctx.rect(x, y, w, h);
    }
}

/**
 * 🌾 Generates a "Mandi Bhav" card with a rate table using Canvas (proper Devanagari matra shaping).
 * Falls back to Satori only if Canvas fails.
 * @param {Array<{crop: string, min: string|number, max: string|number, modal?: string|number}>} rates - List of crops.
 * @param {string} date - Date of the rates.
 * @param {string|{title?: string, subtitle?: string}} [optionsOrTitle] - Optional market title or options.
 * @returns {Promise<Buffer>} - The generated JPEG image buffer.
 */
async function generateMandiCard(rates, date, optionsOrTitle = null) {
    const headerBase = typeof optionsOrTitle === 'string'
        ? optionsOrTitle
        : (optionsOrTitle?.title || 'मंडी भाव अपडेट');
    const subtitleText = typeof optionsOrTitle === 'object' && optionsOrTitle?.subtitle
        ? optionsOrTitle.subtitle
        : 'DailyDhandora.in • लाइव मंडी भाव (₹/क्विंटल)';

    const width = 1200;
    const height = 675;
    const sortedRates = [...(rates || [])].sort((a, b) => getCropPriority(a.crop) - getCropPriority(b.crop));
    const topRates = sortedRates.slice(0, 6);
    const hasModal = topRates.some(r => r.modal !== undefined && r.modal !== null && String(r.modal).trim() !== '' && String(r.modal) !== '0');

    try {
        const { createCanvas, registerFont, loadImage } = require('canvas');
        await ensureFont();

        const devaPath = findPath(DEVANAGARI_FONT_FILENAME);
        if (fs.existsSync(devaPath)) {
            registerFont(devaPath, { family: 'NotoDevanagari' });
        }
        const latinPath = findPath(LATIN_FONT_FILENAME);
        if (fs.existsSync(latinPath)) {
            registerFont(latinPath, { family: 'NotoSansBold' });
        }

        const fontFamily = '"NotoDevanagari", "NotoSansBold", Arial, sans-serif';
        const canvas = createCanvas(width, height);
        const ctx = canvas.getContext('2d');

        // Background gradient (Rich Deep Mandi Green)
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, '#14532d');
        gradient.addColorStop(1, '#0f3d21');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        // Top Yellow Header Bar
        const headerHeight = 82;
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, 0, width, headerHeight);

        // Title centered (with left padding offset for logo balance)
        ctx.fillStyle = '#09090b';
        ctx.font = `bold 38px ${fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${headerBase} • ${date}`, width / 2 + 30, headerHeight / 2 + 2);

        // Table Geometry (compact so header + 6 rows + footer all fit cleanly inside 675px)
        const marginX = 56;
        const tableW = width - marginX * 2;
        const colHeaderY = 98;
        const colHeaderH = 54;

        ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
        drawRoundedRect(ctx, marginX, colHeaderY, tableW, colHeaderH, 10);
        ctx.fill();

        const cropX = marginX + 28;
        const maxX = width - marginX - 28;
        const modalX = hasModal ? maxX - 210 : null;
        const minX = hasModal ? modalX - 210 : maxX - 230;

        ctx.font = `bold 27px ${fontFamily}`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.fillText('फसल (जिंस)', cropX, colHeaderY + colHeaderH / 2 + 1);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#fde68a';
        ctx.fillText('न्यूनतम', minX, colHeaderY + colHeaderH / 2 + 1);

        if (hasModal) {
            ctx.fillStyle = '#bae6fd';
            ctx.fillText('मॉडल', modalX, colHeaderY + colHeaderH / 2 + 1);
        }

        ctx.fillStyle = '#bbf7d0';
        ctx.fillText('अधिकतम', maxX, colHeaderY + colHeaderH / 2 + 1);

        // Rows
        const rowStartY = 162;
        const rowH = 66;
        const rowGap = 9;

        topRates.forEach((item, i) => {
            const y = rowStartY + i * (rowH + rowGap);
            ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.11)' : 'rgba(255, 255, 255, 0.05)';
            drawRoundedRect(ctx, marginX, y, tableW, rowH, 8);
            ctx.fill();

            const centerY = y + rowH / 2 + 1;
            ctx.font = `bold 30px ${fontFamily}`;
            ctx.textAlign = 'left';
            ctx.fillStyle = '#ffffff';
            ctx.fillText(String(item.crop || '').slice(0, 22), cropX, centerY);

            ctx.textAlign = 'right';
            ctx.fillStyle = '#fbbf24';
            ctx.fillText(formatPriceText(item.min), minX, centerY);

            if (hasModal) {
                ctx.fillStyle = '#e2e8f0';
                ctx.fillText(formatPriceText(item.modal), modalX, centerY);
            }

            ctx.fillStyle = '#4ade80';
            ctx.fillText(formatPriceText(item.max), maxX, centerY);
        });

        // Footer cleanly centered at bottom
        ctx.fillStyle = '#cbd5e1';
        ctx.font = `bold 22px ${fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(subtitleText, width / 2, height - 28);

        // Logo top-left
        if (LOGO_PATH && fs.existsSync(LOGO_PATH)) {
            try {
                const logo = await loadImage(LOGO_PATH);
                ctx.drawImage(logo, 16, 4, 92, 92);
            } catch (logoErr) {
                console.warn('  ⚠️ [Mandi Card] Logo load failed:', logoErr.message);
            }
        }

        return await encodeCardJpeg(canvas.toBuffer('image/png'));
    } catch (canvasErr) {
        console.warn(`⚠️ [Mandi Card Canvas] Falling back to Satori: ${canvasErr.message}`);
    }

    try {
        await ensureFont();
        const fonts = getSatoriFonts();

        const svg = await satori(
            {
                type: 'div',
                props: {
                    style: {
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        background: 'linear-gradient(to bottom, #14532d, #166534)',
                        fontFamily: 'Noto Sans Devanagari'
                    },
                    children: [
                        {
                            type: 'div',
                            props: {
                                style: {
                                    backgroundColor: '#facc15',
                                    padding: '16px 60px 16px 140px',
                                    display: 'flex',
                                    justifyContent: 'center',
                                    alignItems: 'center'
                                },
                                children: {
                                    type: 'span',
                                    props: {
                                        style: {
                                            fontSize: '40px',
                                            fontWeight: 'bold',
                                            color: '#000'
                                        },
                                        children: `${headerBase} - ${date}`
                                    }
                                }
                            }
                        },
                        {
                            type: 'div',
                            props: {
                                style: {
                                    display: 'flex',
                                    padding: '12px 50px',
                                    marginTop: '14px',
                                    backgroundColor: 'rgba(255,255,255,0.2)',
                                    marginLeft: '60px',
                                    marginRight: '60px',
                                    borderRadius: '10px'
                                },
                                children: [
                                    { type: 'span', props: { style: { flex: 1, fontSize: '28px', fontWeight: 'bold', color: 'white' }, children: 'फसल' } },
                                    { type: 'span', props: { style: { width: '185px', fontSize: '28px', fontWeight: 'bold', color: 'white', textAlign: 'right' }, children: 'न्यूनतम' } },
                                    ...(hasModal ? [{ type: 'span', props: { style: { width: '185px', fontSize: '28px', fontWeight: 'bold', color: '#fde047', textAlign: 'right' }, children: 'मॉडल' } }] : []),
                                    { type: 'span', props: { style: { width: '185px', fontSize: '28px', fontWeight: 'bold', color: 'white', textAlign: 'right' }, children: 'अधिकतम' } }
                                ]
                            }
                        },
                        ...topRates.map((item, i) => ({
                            type: 'div',
                            props: {
                                style: {
                                    display: 'flex',
                                    padding: '10px 50px',
                                    marginLeft: '60px',
                                    marginRight: '60px',
                                    marginTop: '8px',
                                    backgroundColor: i % 2 === 0 ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.05)',
                                    borderRadius: '6px'
                                },
                                children: [
                                    { type: 'span', props: { style: { flex: 1, fontSize: '29px', fontWeight: 'bold', color: 'white' }, children: String(item.crop || '').slice(0, 22) } },
                                    { type: 'span', props: { style: { width: '185px', fontSize: '29px', fontWeight: 'bold', color: '#fbbf24', textAlign: 'right' }, children: formatPriceText(item.min) } },
                                    ...(hasModal ? [{ type: 'span', props: { style: { width: '185px', fontSize: '29px', fontWeight: 'bold', color: '#e2e8f0', textAlign: 'right' }, children: formatPriceText(item.modal) } }] : []),
                                    { type: 'span', props: { style: { width: '185px', fontSize: '29px', fontWeight: 'bold', color: '#4ade80', textAlign: 'right' }, children: formatPriceText(item.max) } }
                                ]
                            }
                        })),
                        {
                            type: 'div',
                            props: {
                                style: {
                                    marginTop: 'auto',
                                    padding: '14px',
                                    display: 'flex',
                                    justifyContent: 'center'
                                },
                                children: {
                                    type: 'span',
                                    props: {
                                        style: { fontSize: '22px', color: '#cbd5e1' },
                                        children: subtitleText
                                    }
                                }
                            }
                        }
                    ]
                }
            },
            { width, height, fonts }
        );

        return await renderSatoriCardJpeg(svg, width, { logoWidth: 105, logoTop: 8, logoLeft: 18 });
    } catch (e) {
        console.error("❌ [Mandi Card] Error:", e);
        return null;
    }
}

/**
 * 🎓 Generates an "Education Update" card (Blue/Yellow Theme).
 * Uses Canvas API for proper Hindi/Devanagari text rendering.
 * @param {string} headline - The Hindi headline.
 * @param {string} date - Date string.
 * @returns {Promise<Buffer>} - The generated image buffer.
 */
async function generateEduCard(headline, date) {
    try {
        const { createCanvas, registerFont, loadImage } = require('canvas');

        // Ensure paths are set (including LOGO_PATH)
        await ensureFont();

        // Register Hindi font
        const fontPath = findPath(DEVANAGARI_FONT_FILENAME);
        if (fs.existsSync(fontPath)) {
            registerFont(fontPath, { family: 'NotoDevanagari' });
            console.log('  ✅ [Canvas] Hindi font registered');
        }

        const width = 1200;
        const height = 675;

        // Create canvas
        const canvas = createCanvas(width, height);
        const ctx = canvas.getContext('2d');

        // Background gradient (Blue)
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, '#1e3a8a');
        gradient.addColorStop(1, '#172554');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        // Header bar (Yellow)
        ctx.fillStyle = '#facc15';
        ctx.fillRect(0, 0, width, 70);

        // Header text
        ctx.fillStyle = '#000000';
        ctx.font = 'bold 36px NotoDevanagari, Arial';
        ctx.textAlign = 'center';
        ctx.fillText('राजस्थान शिक्षा विभाग अपडेट', width / 2, 48);

        // Date badge (right side)
        ctx.fillStyle = 'rgba(255,255,255,0.2)';
        const dateWidth = 150;
        const dateHeight = 35;
        const dateX = width - dateWidth - 30;
        const dateY = 90;
        ctx.beginPath();
        ctx.roundRect(dateX, dateY, dateWidth, dateHeight, 15);
        ctx.fill();

        ctx.fillStyle = 'white';
        ctx.font = 'bold 18px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(date, dateX + dateWidth / 2, dateY + 24);

        // Content box
        const boxMargin = 80;
        const boxY = 160;
        const boxHeight = 360;
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.strokeStyle = 'rgba(255,255,255,0.3)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(boxMargin, boxY, width - 2 * boxMargin, boxHeight, 15);
        ctx.fill();
        ctx.stroke();

        // Headline text (CENTER - properly wrapped)
        ctx.fillStyle = 'white';
        ctx.font = 'bold 44px NotoDevanagari, Arial';
        ctx.textAlign = 'center';

        const lines = wrapText(headline, 30);
        const lineHeight = 70;
        const totalTextHeight = lines.length * lineHeight;
        const startY = boxY + (boxHeight - totalTextHeight) / 2 + 45;

        lines.forEach((line, i) => {
            ctx.fillText(line, width / 2, startY + i * lineHeight);
        });

        // Footer
        ctx.fillStyle = '#cbd5e1';
        ctx.font = '20px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('DailyDhandora.in - Education Portal', width / 2, height - 30);

        // 🖼️ Add logo if exists (TOP LEFT on yellow header)
        console.log(`  🖼️ [Canvas] Looking for logo at: ${LOGO_PATH}`);
        if (LOGO_PATH && fs.existsSync(LOGO_PATH)) {
            try {
                const logo = await loadImage(LOGO_PATH);
                // 🖼️ DIVINE LEVEL: Logo BIGGER, NO CUTTING from top
                // y=0 ensures no top cut, size 90x90 for zoom
                ctx.drawImage(logo, 5, 0, 90, 90);
                console.log('  ✅ [Canvas] Logo added successfully!');
            } catch (logoErr) {
                console.warn('  ⚠️ [Canvas] Logo load failed:', logoErr.message);
            }
        } else {
            console.warn('  ⚠️ [Canvas] Logo file not found');
        }

        // Compress Canvas output to quality-80 JPEG via Sharp
        return await encodeCardJpeg(canvas.toBuffer('image/png'));

    } catch (e) {
        console.error("❌ [Edu Card Canvas] Error:", e);

        // Fallback to Satori if Canvas fails
        console.log("  🔄 Falling back to Satori...");
        return await generateEduCardSatori(headline, date);
    }
}

/**
 * 🎓 FALLBACK: Satori-based Education card (if Canvas fails)
 */
async function generateEduCardSatori(headline, date) {
    try {
        await ensureFont();
        const fonts = getSatoriFonts();

        const width = 1200;
        const height = 675;
        const lines = wrapText(headline, 35);

        // Create Education Card using Satori
        const svg = await satori(
            {
                type: 'div',
                props: {
                    style: {
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        background: 'linear-gradient(to bottom, #1e3a8a, #172554)',
                        fontFamily: 'Noto Sans Devanagari'
                    },
                    children: [
                        // Header
                        {
                            type: 'div',
                            props: {
                                style: {
                                    backgroundColor: '#facc15',
                                    padding: '20px',
                                    display: 'flex',
                                    justifyContent: 'center',
                                    alignItems: 'center'
                                },
                                children: {
                                    type: 'span',
                                    props: {
                                        style: {
                                            fontSize: '48px',
                                            fontWeight: 'bold',
                                            color: '#000'
                                        },
                                        children: 'राजस्थान शिक्षा विभाग अपडेट'
                                    }
                                }
                            }
                        },
                        // Date Badge
                        {
                            type: 'div',
                            props: {
                                style: {
                                    display: 'flex',
                                    justifyContent: 'flex-end',
                                    padding: '20px 50px 0 0'
                                },
                                children: {
                                    type: 'div',
                                    props: {
                                        style: {
                                            backgroundColor: 'rgba(255,255,255,0.2)',
                                            padding: '10px 30px',
                                            borderRadius: '20px',
                                            fontSize: '20px',
                                            fontWeight: 'bold',
                                            color: 'white'
                                        },
                                        children: date
                                    }
                                }
                            }
                        },
                        // Central Content Box
                        {
                            type: 'div',
                            props: {
                                style: {
                                    flex: 1,
                                    display: 'flex',
                                    flexDirection: 'column',
                                    justifyContent: 'center',
                                    alignItems: 'center',
                                    padding: '30px 100px'
                                },
                                children: {
                                    type: 'div',
                                    props: {
                                        style: {
                                            backgroundColor: 'rgba(255,255,255,0.1)',
                                            border: '2px solid rgba(255,255,255,0.3)',
                                            borderRadius: '15px',
                                            padding: '40px 50px',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            width: '100%'
                                        },
                                        children: lines.map(line => ({
                                            type: 'div',
                                            props: {
                                                style: {
                                                    fontSize: '52px',
                                                    fontWeight: 'bold',
                                                    color: 'white',
                                                    textAlign: 'center',
                                                    lineHeight: 1.4
                                                },
                                                children: line
                                            }
                                        }))
                                    }
                                }
                            }
                        },
                        // Footer
                        {
                            type: 'div',
                            props: {
                                style: {
                                    padding: '20px',
                                    display: 'flex',
                                    justifyContent: 'center'
                                },
                                children: {
                                    type: 'span',
                                    props: {
                                        style: { fontSize: '24px', color: '#cbd5e1' },
                                        children: 'DailyDhandora.in - Education Portal'
                                    }
                                }
                            }
                        }
                    ]
                }
            },
            { width, height, fonts }
        );

        // Render SVG to compressed JPEG with optional Logo
        return await renderSatoriCardJpeg(svg, width, { logoWidth: 120, logoTop: 10, logoLeft: 20 });

    } catch (e) {
        console.error("❌ [Edu Card Satori] Error:", e);
        return null;
    }
}

module.exports = { generateNewsCard, generateMandiCard, generateEduCard };