import { db } from '@/lib/firebase';
import { getOrSetCache } from '@/lib/serverCache';
import { NextResponse } from 'next/server';
import crypto from 'crypto';

export const dynamic = 'force-dynamic'; // Reads live in-memory cache (15m TTL, auto-invalidated on publish)

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes (synced with WhatsApp Bot refresh cycle)

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, If-None-Match',
  'Access-Control-Expose-Headers': 'ETag',
  'Cache-Control': 'public, max-age=60, s-maxage=60, stale-while-revalidate=30',
};

// Category Mapping (English -> Hindi DB Fields)
// Order: Mandi, News, Education, Schemes, Jobs
const CATEGORY_MAP = {
  'mandi': 'मंडी भाव',
  'news': 'नागौर न्यूज़',
  'education': 'शिक्षा विभाग',
  'schemes': 'सरकारी योजना',
  'jobs': 'भर्ती व रिजल्ट'
};

// Reverse mapping (Hindi -> English key)
const REVERSE_MAP = Object.fromEntries(
  Object.entries(CATEGORY_MAP).map(([k, v]) => [v, k])
);

function computeETag(payload) {
  const hash = crypto.createHash('sha1').update(JSON.stringify(payload)).digest('hex').slice(0, 16);
  return `"${hash}"`;
}

function isETagMatch(ifNoneMatchHeader, currentETag) {
  if (!ifNoneMatchHeader) return false;
  const normalizedTarget = currentETag.replace(/^W\//i, '').replace(/"/g, '').trim();
  return ifNoneMatchHeader
    .split(',')
    .map(part => part.replace(/^W\//i, '').replace(/"/g, '').trim())
    .some(candidate => candidate === '*' || candidate === normalizedTarget);
}

export async function OPTIONS() {
  return NextResponse.json({}, { headers: HEADERS });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const categoryParam = searchParams.get('category');
    const parsedPerCategory = parseInt(searchParams.get('perCategory') || '2', 10);
    const perCategoryLimit = Number.isFinite(parsedPerCategory)
      ? Math.min(Math.max(parsedPerCategory, 1), 10)
      : 2;

    // WhatsApp bot & default callers consume 1-3 per category; avoid 50-doc bursts per cold miss
    const fetchLimit = perCategoryLimit <= 3 ? 3 : perCategoryLimit;

    // 1. Get Host and Protocol dynamically for URL formatting (NOT part of cache key)
    const host = request.headers.get('host') || 'dailydhandora.in';
    const protocol = request.headers.get('x-forwarded-proto') || 'https';
    const baseUrl = `${protocol}://${host}`;

    // Fetch traffic target setting from settings/global (cached 15m; invalidated on settings save)
    const sendTrafficToWebsite = await getOrSetCache('settings:trafficTarget', CACHE_TTL_MS, async () => {
      const settingsDoc = await db.collection('settings').doc('global').get();
      const settings = settingsDoc.exists ? settingsDoc.data() : {};
      return settings.sendTrafficToWebsite || false;
    });

    // Helper to store lightweight raw docs shared globally across domains (propagates DB errors -> 500 instead of 200 [])
    const fetchRawCategory = async (hindiCategory, categoryKey) => {
      return await getOrSetCache(`latest-news:raw:${categoryKey}:lim${fetchLimit}`, CACHE_TTL_MS, async () => {
        const snapshot = await db.collection('articles')
          .where('category', '==', hindiCategory)
          .where('status', '==', 'published')
          .orderBy('createdAt', 'desc')
          .limit(fetchLimit)
          .select('headline', 'content', 'imageUrl', 'shareCardUrl', 'category', 'bloggerPostUrl', 'createdAt')
          .get();

        if (snapshot.empty) return [];

        return snapshot.docs.map(doc => {
          const data = doc.data();
          const cleanText = data.content
            ? data.content.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim()
            : '';
          const summary = cleanText.split(' ').slice(0, 25).join(' ') + (cleanText ? '...' : '');

          return {
            id: doc.id,
            headline: data.headline || 'No Title',
            imageUrl: data.imageUrl || '',
            shareCardUrl: data.shareCardUrl || data.imageUrl || '',
            summary,
            bloggerPostUrl: data.bloggerPostUrl || null,
            category: data.category,
            categoryKey: REVERSE_MAP[data.category] || 'other',
            publishedAt: data.createdAt?.toDate?.()?.toISOString() || new Date().toISOString(),
          };
        });
      });
    };

    const formatForResponse = (rawDocs) => rawDocs.map(item => ({
      headline: item.headline,
      imageUrl: item.imageUrl,
      shareCardUrl: item.shareCardUrl,
      summary: item.summary,
      url: (!sendTrafficToWebsite && item.bloggerPostUrl) ? item.bloggerPostUrl : `${baseUrl}/article/${item.id}`,
      category: item.category,
      categoryKey: item.categoryKey,
      publishedAt: item.publishedAt,
    }));

    const ifNoneMatch = request.headers.get('if-none-match');

    // 2. If specific category requested, fetch only that
    if (categoryParam && CATEGORY_MAP[categoryParam]) {
      const rawArticles = await fetchRawCategory(CATEGORY_MAP[categoryParam], categoryParam);
      const payload = formatForResponse(rawArticles.slice(0, perCategoryLimit));
      const etag = computeETag(payload);

      if (isETagMatch(ifNoneMatch, etag)) {
        return new NextResponse(null, { status: 304, headers: { ...HEADERS, ETag: etag } });
      }

      return NextResponse.json(payload, { headers: { ...HEADERS, ETag: etag } });
    }

    // 3. Fetch from ALL categories in PARALLEL (5 cached queries)
    const categoryKeys = Object.keys(CATEGORY_MAP);
    const results = await Promise.all(
      categoryKeys.map(async (key) => {
        const hindiCategory = CATEGORY_MAP[key];
        const rawDocs = await fetchRawCategory(hindiCategory, key);
        const articles = formatForResponse(rawDocs);
        return { key, hindiCategory, articles, count: articles.length };
      })
    );

    const allNews = [];
    const categoryStats = [];

    for (const result of results) {
      const selected = result.articles.slice(0, perCategoryLimit);
      allNews.push(...selected);
      categoryStats.push({
        key: result.key,
        category: result.hindiCategory,
        fetched: result.count,
        returned: selected.length
      });
    }

    // Debug mode
    if (searchParams.get('debug') === 'true') {
      return NextResponse.json({
        debug: true,
        perCategoryLimit,
        fetchLimit,
        cacheTtlMinutes: CACHE_TTL_MS / 60000,
        categories: categoryStats,
        totalReturned: allNews.length,
        news: allNews
      }, { headers: HEADERS });
    }

    const etag = computeETag(allNews);
    if (isETagMatch(ifNoneMatch, etag)) {
      return new NextResponse(null, { status: 304, headers: { ...HEADERS, ETag: etag } });
    }

    return NextResponse.json(allNews, { headers: { ...HEADERS, ETag: etag } });

  } catch (error) {
    console.error('API Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', details: error.message },
      { status: 500, headers: HEADERS }
    );
  }
}
