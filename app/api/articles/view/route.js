import { NextResponse } from 'next/server';
import { db, admin } from '@/lib/firebase';
import { getISTDateKey, getISTHour } from '@/lib/dateUtils';

const BOT_UA_PATTERN = /googlebot|bingbot|yandexbot|baiduspider|duckduckbot|slurp|semrushbot|ahrefsbot|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|anthropic-ai|applebot|facebookexternalhit|twitterbot|linkedinbot|headlesschrome|phantomjs|puppeteer|playwright|lighthouse|pingdom|uptimerobot|curl\/|wget\/|python-requests/i;

export async function POST(request) {
  try {
    if (!db || !admin) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 500 });
    }

    const body = await request.json();
    const articleId = typeof body?.id === 'string' ? body.id.trim() : '';

    if (!articleId || articleId.includes('/')) {
      return NextResponse.json({ error: 'Valid Article ID is required' }, { status: 400 });
    }

    // Filter out known crawlers/automated monitors so daily metrics reflect real readers
    const userAgent = request.headers.get('user-agent') || '';
    if (BOT_UA_PATTERN.test(userAgent)) {
      return NextResponse.json({ success: true, ignored: 'bot' });
    }

    const increment = admin.firestore.FieldValue.increment(1);

    // 1. Increment cumulative views on the article first (also verifies the article exists)
    const docRef = db.collection('articles').doc(articleId);
    try {
      await docRef.update({ views: increment });
    } catch (err) {
      if (err?.code === 5 || err?.message?.includes('NOT_FOUND')) {
        return NextResponse.json({ error: 'Article not found' }, { status: 404 });
      }
      throw err;
    }

    // 2. Atomically increment today's IST daily + hourly counters (zero transaction contention)
    const todayKey = getISTDateKey(0);
    const hourKey = getISTHour();

    await db.collection('article_daily_stats').doc(todayKey).set({
      date: todayKey,
      totalViews: increment,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      articles: {
        [articleId]: increment,
      },
      hourly: {
        [hourKey]: increment,
      },
    }, { merge: true });

    return NextResponse.json({ success: true, date: todayKey });
  } catch (error) {
    console.error('Error incrementing view:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
