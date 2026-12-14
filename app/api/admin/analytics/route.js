import { NextResponse } from 'next/server';
import { AggregateField } from 'firebase-admin/firestore';
import { db } from '@/lib/firebase';
import { getISTDateKey, getISTHour } from '@/lib/dateUtils';
import { getOrSetCache } from '@/lib/serverCache';

export const dynamic = 'force-dynamic'; // Always fetch fresh data

const VALID_RANGES = new Set(['today', 'yesterday', '7d', '30d', 'all']);
const MAX_TOP_ARTICLES = 30;

function serializeTimestamp(value) {
  if (!value) return null;
  if (typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function formatHourLabel(hourNum) {
  if (hourNum === 0) return '12 AM';
  if (hourNum < 12) return `${hourNum} AM`;
  if (hourNum === 12) return '12 PM';
  return `${hourNum - 12} PM`;
}

function formatShortDate(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return utcDate.toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
  });
}

async function getGlobalArticleMetrics(fallbackViews = 0) {
  return await getOrSetCache('analytics:global-metrics', 10 * 60 * 1000, async () => {
    const countPromise = db.collection('articles').count().get();
    const sumPromise = db.collection('articles')
      .aggregate({ totalViews: AggregateField.sum('views') })
      .get()
      .catch((err) => {
        console.warn('[Analytics] Aggregate sum fallback:', err.message);
        return null;
      });

    const [countSnapshot, sumSnapshot] = await Promise.all([countPromise, sumPromise]);
    const totalArticles = countSnapshot.data().count || 0;
    const allTimeTotalViews = sumSnapshot ? (sumSnapshot.data().totalViews || 0) : fallbackViews;

    return { totalArticles, allTimeTotalViews };
  });
}

export async function GET(request) {
  try {
    if (!db) {
      return NextResponse.json({ error: 'Database unavailable' }, { status: 500 });
    }

    const { searchParams } = new URL(request.url);
    const requestedRange = searchParams.get('range') || 'today';
    const range = VALID_RANGES.has(requestedRange) ? requestedRange : 'today';

    const todayKey = getISTDateKey(0);
    const yesterdayKey = getISTDateKey(1);
    const currentHourNum = parseInt(getISTHour(), 10);

    const dailyWindow = (range === '30d' || range === 'all') ? 30 : 7;
    const windowDateKeys = [];
    for (let i = 0; i < dailyWindow; i++) {
      windowDateKeys.push(getISTDateKey(i));
    }

    // Batch-fetch daily stat docs in a single RPC
    const dailyRefs = windowDateKeys.map((key) => db.collection('article_daily_stats').doc(key));
    const dailySnaps = dailyRefs.length > 0 ? await db.getAll(...dailyRefs) : [];

    const dailyMap = {};
    dailySnaps.forEach((snap) => {
      if (snap.exists) {
        dailyMap[snap.id] = snap.data();
      }
    });

    const todayDoc = dailyMap[todayKey] || {};
    const yesterdayDoc = dailyMap[yesterdayKey] || {};
    const todayArticlesMap = todayDoc.articles || {};
    const yesterdayArticlesMap = yesterdayDoc.articles || {};

    const todayTotalViews = todayDoc.totalViews || 0;
    const yesterdayTotalViews = yesterdayDoc.totalViews || 0;
    const todayActiveArticles = Object.values(todayArticlesMap).filter((v) => v > 0).length;
    const yesterdayActiveArticles = Object.values(yesterdayArticlesMap).filter((v) => v > 0).length;

    const todayDeltaPercent = yesterdayTotalViews > 0
      ? Math.round(((todayTotalViews - yesterdayTotalViews) / yesterdayTotalViews) * 100)
      : null;

    // Hourly chart for Today or Yesterday
    const hourlySourceDoc = range === 'yesterday' ? yesterdayDoc : todayDoc;
    const hourlyMap = hourlySourceDoc.hourly || {};
    const hourlyChart = Array.from({ length: 24 }, (_, h) => {
      const hourKey = String(h).padStart(2, '0');
      return {
        hour: hourKey,
        label: formatHourLabel(h),
        views: hourlyMap[hourKey] || 0,
        isCurrentHour: range !== 'yesterday' && h === currentHourNum,
      };
    });

    // Chronological daily trend chart (oldest -> today)
    const dailyChart = [...windowDateKeys].reverse().map((dateKey) => {
      const doc = dailyMap[dateKey];
      const activeArticles = doc?.articles
        ? Object.values(doc.articles).filter((v) => v > 0).length
        : 0;
      return {
        date: dateKey,
        label: formatShortDate(dateKey),
        views: doc?.totalViews || 0,
        activeArticles,
      };
    });

    let topArticles = [];
    let rangeTotalViews = 0;
    let rangeActiveArticles = 0;

    if (range === 'all') {
      const topSnapshot = await db.collection('articles')
        .orderBy('views', 'desc')
        .limit(MAX_TOP_ARTICLES)
        .get();

      topArticles = topSnapshot.docs.map((doc) => {
        const data = doc.data();
        const allTimeViews = data.views || 0;
        return {
          id: doc.id,
          headline: data.headline || 'Untitled',
          category: data.category || 'Other',
          author: data.author || null,
          views: allTimeViews,
          rangeViews: allTimeViews,
          todayViews: todayArticlesMap[doc.id] || 0,
          yesterdayViews: yesterdayArticlesMap[doc.id] || 0,
          publishedAt: serializeTimestamp(data.publishedAt || data.createdAt),
          createdAt: serializeTimestamp(data.createdAt),
        };
      });
    } else {
      let targetKeys = [todayKey];
      if (range === 'yesterday') targetKeys = [yesterdayKey];
      else if (range === '7d') targetKeys = windowDateKeys.slice(0, 7);
      else if (range === '30d') targetKeys = windowDateKeys.slice(0, 30);

      const rangeCounts = {};
      targetKeys.forEach((key) => {
        const doc = dailyMap[key];
        if (!doc) return;
        rangeTotalViews += doc.totalViews || 0;
        if (doc.articles) {
          Object.entries(doc.articles).forEach(([articleId, count]) => {
            if (count > 0) {
              rangeCounts[articleId] = (rangeCounts[articleId] || 0) + count;
            }
          });
        }
      });

      const sortedEntries = Object.entries(rangeCounts)
        .filter(([, count]) => count > 0)
        .sort((a, b) => {
          if (b[1] !== a[1]) return b[1] - a[1];
          return (todayArticlesMap[b[0]] || 0) - (todayArticlesMap[a[0]] || 0);
        });

      rangeActiveArticles = sortedEntries.length;

      const topEntries = sortedEntries.slice(0, MAX_TOP_ARTICLES);
      if (topEntries.length > 0) {
        const articleRefs = topEntries.map(([id]) => db.collection('articles').doc(id));
        const articleSnaps = await db.getAll(...articleRefs);
        const articleById = new Map();
        articleSnaps.forEach((snap) => {
          if (snap.exists) {
            articleById.set(snap.id, snap.data());
          }
        });

        topArticles = topEntries
          .filter(([id]) => articleById.has(id))
          .map(([id, count]) => {
            const data = articleById.get(id);
            return {
              id,
              headline: data.headline || 'Untitled',
              category: data.category || 'Other',
              author: data.author || null,
              views: data.views || 0,
              rangeViews: count,
              todayViews: todayArticlesMap[id] || 0,
              yesterdayViews: yesterdayArticlesMap[id] || 0,
              publishedAt: serializeTimestamp(data.publishedAt || data.createdAt),
              createdAt: serializeTimestamp(data.createdAt),
            };
          });
      }
    }

    const fallbackSum = topArticles.reduce((acc, item) => acc + item.views, 0);
    const { totalArticles, allTimeTotalViews } = await getGlobalArticleMetrics(fallbackSum);

    if (range === 'all') {
      rangeTotalViews = allTimeTotalViews;
      rangeActiveArticles = totalArticles;
    }

    // Category distribution across ranked articles in selected range
    const categoryTotals = {};
    topArticles.forEach((article) => {
      const cat = article.category || 'Other';
      if (!categoryTotals[cat]) {
        categoryTotals[cat] = { category: cat, views: 0, articles: 0 };
      }
      categoryTotals[cat].views += article.rangeViews;
      categoryTotals[cat].articles += 1;
    });
    const categoryBreakdown = Object.values(categoryTotals)
      .sort((a, b) => b.views - a.views);

    return NextResponse.json({
      range,
      todayKey,
      yesterdayKey,
      totalArticles,
      totalViews: allTimeTotalViews,
      summary: {
        todayViews: todayTotalViews,
        yesterdayViews: yesterdayTotalViews,
        todayDeltaPercent,
        todayActiveArticles,
        yesterdayActiveArticles,
        rangeViews: rangeTotalViews,
        rangeActiveArticles,
        allTimeTotalViews,
        totalArticles,
      },
      topArticles,
      hourlyChart,
      dailyChart,
      categoryBreakdown,
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('Analytics Error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
