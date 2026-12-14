import { db } from '@/lib/firebase';
import { getOrSetCache } from '@/lib/serverCache';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'public, max-age=120, s-maxage=180, stale-while-revalidate=60',
};

// Category Mapping (English -> Hindi DB Fields)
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

export async function OPTIONS() {
  return NextResponse.json({}, { headers: HEADERS });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const categoryKey = searchParams.get('category'); // e.g., 'news', 'mandi'
    const parsedLimit = parseInt(searchParams.get('limit') || '10', 10);
    const limitParams = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 25) : 10;
    const lastCreatedAt = searchParams.get('lastCreatedAt'); // ISO string for pagination logic

    // 1. Validate Category
    const hindiCategory = CATEGORY_MAP[categoryKey];
    if (!hindiCategory) {
      return NextResponse.json(
        { error: 'Invalid or missing category' },
        { status: 400, headers: HEADERS }
      );
    }

    const host = request.headers.get('host') || 'dailydhandora.in';
    const protocol = request.headers.get('x-forwarded-proto') || 'https';
    const baseUrl = `${protocol}://${host}`;

    const cursorKey = lastCreatedAt || 'start';
    const rawResult = await getOrSetCache(`api-articles:${categoryKey}:lim${limitParams}:${cursorKey}`, 3 * 60 * 1000, async () => {
      let query = db.collection('articles')
        .where('category', '==', hindiCategory)
        .where('status', '==', 'published')
        .orderBy('createdAt', 'desc')
        .limit(limitParams)
        .select('headline', 'content', 'imageUrl', 'shareCardUrl', 'category', 'createdAt');

      if (lastCreatedAt) {
        const dateCursor = new Date(lastCreatedAt);
        if (!isNaN(dateCursor.getTime())) {
          query = query.startAfter(dateCursor);
        }
      }

      const snapshot = await query.get();
      const items = snapshot.docs.map(doc => {
        const data = doc.data();
        const cleanText = data.content
          ? data.content.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim()
          : '';
        const summary = cleanText.split(' ').slice(0, 25).join(' ') + (cleanText ? '...' : '');
        const createdAtIso = data.createdAt?.toDate?.()?.toISOString() || new Date().toISOString();

        return {
          id: doc.id,
          headline: data.headline || 'No Title',
          imageUrl: data.imageUrl || '',
          shareCardUrl: data.shareCardUrl || data.imageUrl || '',
          summary,
          category: data.category,
          categoryKey: REVERSE_MAP[data.category] || 'other',
          publishedAt: createdAtIso,
          createdAt: createdAtIso,
        };
      });

      return {
        items,
        hasMore: items.length === limitParams,
        nextCursor: items.length > 0 ? items[items.length - 1].createdAt : null,
      };
    });

    const articles = rawResult.items.map(item => ({
      ...item,
      url: `${baseUrl}/article/${item.id}`,
    }));

    return NextResponse.json({
      articles,
      hasMore: rawResult.hasMore,
      nextCursor: rawResult.nextCursor
    }, { headers: HEADERS });

  } catch (error) {
    console.error('[API/Articles] Error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', details: error.message },
      { status: 500, headers: HEADERS }
    );
  }
}
