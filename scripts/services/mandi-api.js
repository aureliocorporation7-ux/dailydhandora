if (process.env.CI) {
    require('dotenv').config({ path: '.env' });
} else {
    require('dotenv').config({ path: '.env.local', override: true });
}

const axios = require('axios');
const crypto = require('crypto');

const DATA_GOV_RESOURCE_ID = '9ef84268-d588-465a-a308-a864a43d0070';
const DATA_GOV_ENDPOINT = `https://api.data.gov.in/resource/${DATA_GOV_RESOURCE_ID}`;
const TARGET_DISTRICTS = ['Nagaur', 'Deedwana Kuchaman'];

const HINDI_MONTHS = [
    'जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून',
    'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'
];

const SHORT_EN_MONTHS = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

// Market metadata & priority order (lower priority number = shown first)
const MARKET_META = {
    'merta city': { slug: 'merta-city', hindiName: 'मेड़ता सिटी मंडी', shortName: 'मेड़ता सिटी', tehsil: 'मेड़ता', districtHi: 'नागौर', priority: 1 },
    'nagaur': { slug: 'nagaur', hindiName: 'नागौर मंडी', shortName: 'नागौर', tehsil: 'नागौर', districtHi: 'नागौर', priority: 2 },
    'kuchaman city': { slug: 'kuchaman-city', hindiName: 'कुचामन सिटी मंडी', shortName: 'कुचामन सिटी', tehsil: 'कुचामन', districtHi: 'डीडवाना-कुचामन', priority: 3 },
    'degana': { slug: 'degana', hindiName: 'डेगाना मंडी', shortName: 'डेगाना', tehsil: 'डेगाना', districtHi: 'नागौर', priority: 4 },
    'deedwana': { slug: 'deedwana', hindiName: 'डीडवाना मंडी', shortName: 'डीडवाना', tehsil: 'डीडवाना', districtHi: 'डीडवाना-कुचामन', priority: 5 },
    'didwana': { slug: 'deedwana', hindiName: 'डीडवाना मंडी', shortName: 'डीडवाना', tehsil: 'डीडवाना', districtHi: 'डीडवाना-कुचामन', priority: 5 },
    'jayal': { slug: 'jayal', hindiName: 'जायल मंडी', shortName: 'जायल', tehsil: 'जायल', districtHi: 'नागौर', priority: 6 },
    'nawa': { slug: 'nawa', hindiName: 'नावां मंडी', shortName: 'नावां', tehsil: 'नावां', districtHi: 'डीडवाना-कुचामन', priority: 7 },
    'makrana': { slug: 'makrana', hindiName: 'मकराना मंडी', shortName: 'मकराना', tehsil: 'मकराना', districtHi: 'डीडवाना-कुचामन', priority: 8 },
    'parbatsar': { slug: 'parbatsar', hindiName: 'परबतसर मंडी', shortName: 'परबतसर', tehsil: 'परबतसर', districtHi: 'डीडवाना-कुचामन', priority: 9 },
    'ladnun': { slug: 'ladnun', hindiName: 'लाडनूं मंडी', shortName: 'लाडनूं', tehsil: 'लाडनूं', districtHi: 'डीडवाना-कुचामन', priority: 10 },
};

// Exact Agmarknet / data.gov.in commodity names -> Hindi names + priority rank
const COMMODITY_RULES = [
    { rank: 1, match: ['cummin seed', 'cumin', 'jeera'], hindi: 'जीरा' },
    { rank: 2, match: ['isabgul', 'isabgol', 'psyllium'], hindi: 'इसबगोल' },
    { rank: 3, match: ['green gram dal'], hindi: 'मूंग दाल' },
    { rank: 4, match: ['green gram', 'moong'], hindi: 'मूंग' },
    { rank: 5, match: ['guar seed', 'cluster beans seed', 'guar'], hindi: 'ग्वार' },
    { rank: 6, match: ['soanf', 'saunf', 'fennel'], hindi: 'सौंफ' },
    { rank: 7, match: ['mustard oil'], hindi: 'सरसों तेल' },
    { rank: 8, match: ['mustard', 'raida'], hindi: 'सरसों (रायड़ा)' },
    { rank: 9, match: ['bengal gram dal'], hindi: 'चना दाल' },
    { rank: 10, match: ['bengal gram', 'chana'], hindi: 'चना' },
    { rank: 11, match: ['methi seeds'], hindi: 'दाणा मैथी' },
    { rank: 12, match: ['methi(leaves)', 'methi'], hindi: 'मैथी' },
    { rank: 13, match: ['sesamum', 'sesame', 'gingelly', 'til'], hindi: 'तिल' },
    { rank: 14, match: ['taramira'], hindi: 'तारामीरा' },
    { rank: 15, match: ['suva', 'dill seed'], hindi: 'सुवा' },
    { rank: 16, match: ['cotton seed'], hindi: 'कपास बीज (बिनौला)' },
    { rank: 17, match: ['cotton'], hindi: 'कपास' },
    { rank: 18, match: ['groundnut'], hindi: 'मूंगफली' },
    { rank: 19, match: ['moth'], hindi: 'मोठ' },
    { rank: 20, match: ['castor seed'], hindi: 'अरंडी' },
    { rank: 21, match: ['bajra', 'pearl millet'], hindi: 'बाजरा' },
    { rank: 22, match: ['jowar', 'sorghum'], hindi: 'ज्वार' },
    { rank: 23, match: ['barley', 'jau'], hindi: 'जौ' },
    { rank: 24, match: ['wheat'], hindi: 'गेहूं' },
    { rank: 25, match: ['black gram', 'urd'], hindi: 'उड़द' },
    { rank: 26, match: ['coriander'], hindi: 'धनिया' },
    { rank: 27, match: ['garlic'], hindi: 'लहसुन' },
    { rank: 28, match: ['onion green'], hindi: 'हरा प्याज' },
    { rank: 29, match: ['onion'], hindi: 'प्याज' },
    { rank: 30, match: ['potato'], hindi: 'आलू' },
    { rank: 31, match: ['tomato'], hindi: 'टमाटर' },
    { rank: 32, match: ['lemon'], hindi: 'नींबू' },
    { rank: 33, match: ['green chilli'], hindi: 'हरी मिर्च' },
    { rank: 34, match: ['chili red', 'chilli'], hindi: 'लाल मिर्च' },
    { rank: 35, match: ['brinjal'], hindi: 'बैंगन' },
    { rank: 36, match: ['carrot'], hindi: 'गाजर' },
    { rank: 37, match: ['cauliflower'], hindi: 'फूलगोभी' },
    { rank: 38, match: ['cabbage'], hindi: 'पत्तागोभी' },
    { rank: 39, match: ['cluster beans'], hindi: 'ग्वार फली' },
    { rank: 40, match: ['maize'], hindi: 'मक्का' },
    { rank: 41, match: ['soyabean', 'soybean'], hindi: 'सोयाबीन' },
    { rank: 42, match: ['ajwain'], hindi: 'अजवाइन' },
];

function normalizeMarket(rawMarket = '', rawDistrict = '') {
    const clean = String(rawMarket)
        .replace(/\s*\(APMC\)\s*/gi, '')
        .replace(/\s+APMC$/i, '')
        .replace(/\s+Mandi$/i, '')
        .trim();
    const key = clean.toLowerCase();

    if (MARKET_META[key]) {
        return { rawMarket, ...MARKET_META[key] };
    }

    const slug = key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'other';
    return {
        rawMarket,
        slug,
        hindiName: `${clean} मंडी`,
        shortName: clean,
        tehsil: clean,
        districtHi: rawDistrict.toLowerCase().includes('deedwana') ? 'डीडवाना-कुचामन' : 'नागौर',
        priority: 50
    };
}

function translateCommodity(rawCommodity = '') {
    const lower = String(rawCommodity).toLowerCase().trim();
    for (const rule of COMMODITY_RULES) {
        if (rule.match.some(m => lower.includes(m))) {
            return { hindi: rule.hindi, english: rawCommodity.trim(), rank: rule.rank };
        }
    }
    const cleanEng = String(rawCommodity).replace(/\(.*?\)/g, '').trim() || rawCommodity;
    return { hindi: cleanEng, english: rawCommodity.trim(), rank: 999 };
}

/**
 * Parses data.gov.in arrival_date ("DD/MM/YYYY") safely.
 */
function parseArrivalDate(dateStr = '') {
    const parts = String(dateStr).trim().split(/[\/\-]/);
    if (parts.length !== 3) return null;

    let day, month, year;
    if (parts[0].length === 4) {
        [year, month, day] = parts.map(Number);
    } else {
        [day, month, year] = parts.map(Number);
    }

    if (!day || !month || !year || month < 1 || month > 12 || day < 1 || day > 31) {
        return null;
    }

    const pad = (n) => String(n).padStart(2, '0');
    return {
        raw: `${pad(day)}/${pad(month)}/${year}`,
        ymd: `${year}-${pad(month)}-${pad(day)}`,
        hindiDate: `${day} ${HINDI_MONTHS[month - 1]} ${year}`,
        cardDate: `${day} ${SHORT_EN_MONTHS[month - 1]} ${year}`,
        numericDate: `${pad(day)}-${pad(month)}-${year}`
    };
}

function toNumericPrice(val) {
    const num = Number(val);
    return Number.isFinite(num) && num > 0 ? Math.round(num) : 0;
}

/**
 * Computes a stable SHA-1 digest of market prices to skip redundant Firestore/AI work.
 */
function computeMarketDigest(rows = [], arrivalYmd = '') {
    const canonical = rows
        .map(r => `${r.crop}|${r.variety || ''}|${r.grade || ''}|${r.min}|${r.modal}|${r.max}`)
        .sort()
        .join(';');
    return crypto.createHash('sha1').update(`${arrivalYmd}::${canonical}`).digest('hex').slice(0, 16);
}

/**
 * Queries official Agmarknet data via data.gov.in for one district.
 */
async function fetchDistrictRecords(district, apiKey, limit = 100) {
    const allRecords = [];
    let offset = 0;

    while (true) {
        const { data } = await axios.get(DATA_GOV_ENDPOINT, {
            params: {
                'api-key': apiKey,
                format: 'json',
                limit,
                offset,
                'filters[state.keyword]': 'Rajasthan',
                'filters[district]': district
            },
            timeout: 15000
        });

        const records = Array.isArray(data?.records) ? data.records : [];
        allRecords.push(...records);

        const total = Number(data?.total || records.length);
        offset += records.length;
        if (records.length === 0 || offset >= total || offset >= 300) {
            break;
        }
    }

    return allRecords;
}

/**
 * Fetches and groups latest Nagaur + Deedwana Kuchaman APMC rates from data.gov.in.
 * Returns normalized markets sorted by priority (Merta City -> Nagaur -> Kuchaman -> Degana -> Deedwana -> Jayal).
 */
async function fetchNagaurKuchamanRates() {
    const apiKey = process.env.DATA_GOV_API_KEY;
    if (!apiKey) {
        console.warn('⚠️ [Mandi API] DATA_GOV_API_KEY is missing in environment variables.');
        return { ok: false, reason: 'MISSING_API_KEY', markets: [] };
    }

    const rawRecords = [];
    for (const district of TARGET_DISTRICTS) {
        try {
            const recs = await fetchDistrictRecords(district, apiKey, 100);
            rawRecords.push(...recs);
            console.log(`     📡 [Mandi API] ${district}: ${recs.length} raw records`);
        } catch (err) {
            console.error(`     ❌ [Mandi API] Failed fetching ${district}: ${err.message}`);
        }
    }

    if (rawRecords.length === 0) {
        return { ok: true, reason: 'NO_RECORDS', markets: [] };
    }

    // Group by marketSlug + ymd (if multiple dates appear, keep latest arrival_date per market)
    const byMarket = new Map();

    for (const rec of rawRecords) {
        const parsedDate = parseArrivalDate(rec.arrival_date);
        if (!parsedDate) continue;

        const min = toNumericPrice(rec.min_price);
        const max = toNumericPrice(rec.max_price);
        const modal = toNumericPrice(rec.modal_price) || Math.round((min + max) / 2);
        if (min <= 0 && max <= 0) continue;

        const marketInfo = normalizeMarket(rec.market, rec.district);
        const comm = translateCommodity(rec.commodity);

        const existing = byMarket.get(marketInfo.slug);
        if (!existing || parsedDate.ymd > existing.ymd) {
            byMarket.set(marketInfo.slug, {
                ...marketInfo,
                districtRaw: rec.district || '',
                arrivalDate: parsedDate.raw,
                ymd: parsedDate.ymd,
                hindiDate: parsedDate.hindiDate,
                cardDate: parsedDate.cardDate,
                numericDate: parsedDate.numericDate,
                rows: []
            });
        }

        const bucket = byMarket.get(marketInfo.slug);
        if (parsedDate.ymd !== bucket.ymd) continue; // Keep only most recent date per market

        bucket.rows.push({
            crop: comm.hindi,
            cropEnglish: comm.english,
            rank: comm.rank,
            variety: rec.variety && rec.variety !== 'Other' ? String(rec.variety).trim() : 'सामान्य',
            grade: rec.grade ? String(rec.grade).trim() : 'FAQ',
            min: min || modal || max,
            max: max || modal || min,
            modal: modal || Math.round(((min || max) + (max || min)) / 2)
        });
    }

    const markets = [];
    for (const bucket of byMarket.values()) {
        // Deduplicate & sort detailed table rows
        const seenRows = new Set();
        const detailedRows = [];
        for (const r of bucket.rows) {
            const key = `${r.crop}|${r.variety}|${r.grade}`;
            if (seenRows.has(key)) continue;
            seenRows.add(key);
            detailedRows.push(r);
        }
        detailedRows.sort((a, b) => a.rank - b.rank || b.max - a.max);

        // Aggregate crop-level min/max/modal for card image & summary bullets
        const cropAgg = new Map();
        for (const r of detailedRows) {
            const prev = cropAgg.get(r.crop);
            if (!prev) {
                cropAgg.set(r.crop, {
                    crop: r.crop,
                    cropEnglish: r.cropEnglish,
                    rank: r.rank,
                    min: r.min,
                    max: r.max,
                    modal: r.modal
                });
            } else {
                prev.min = Math.min(prev.min, r.min);
                prev.max = Math.max(prev.max, r.max);
                prev.modal = Math.max(prev.modal, r.modal);
            }
        }
        const summaryRates = [...cropAgg.values()].sort((a, b) => a.rank - b.rank || b.max - a.max);

        if (summaryRates.length === 0) continue;

        markets.push({
            ...bucket,
            rows: detailedRows,
            summaryRates,
            digest: computeMarketDigest(detailedRows, bucket.ymd)
        });
    }

    markets.sort((a, b) => a.priority - b.priority || a.slug.localeCompare(b.slug));
    return { ok: true, reason: 'SUCCESS', markets };
}

module.exports = {
    DATA_GOV_ENDPOINT,
    TARGET_DISTRICTS,
    normalizeMarket,
    translateCommodity,
    parseArrivalDate,
    computeMarketDigest,
    fetchNagaurKuchamanRates
};
