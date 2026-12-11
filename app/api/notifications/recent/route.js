import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase';
import { getOrSetCache } from '@/lib/serverCache';

export async function GET() {
  try {
    if (!db) {
      return NextResponse.json({ articles: [] });
    }

    const articles = await getOrSetCache('notifications:recent', 2 * 60 * 1000, async () => {
      const snapshot = await db.collection('articles')
        .where('status', '==', 'published')
        .orderBy('createdAt', 'desc')
        .limit(15)
        .select('headline', 'imageUrl', 'category', 'createdAt')
        .get();

      return snapshot.docs.map((doc) => {
        const data = doc.data();
        return {
          id: doc.id,
          headline: data.headline || '',
          imageUrl: data.imageUrl || '',
          category: data.category || '',
          createdAt: data.createdAt?.toDate?.()?.toISOString() || new Date().toISOString(),
        };
      });
    });

    return NextResponse.json(
      { articles },
      {
        headers: {
          'Cache-Control': 'public, max-age=120, s-maxage=120, stale-while-revalidate=60',
        },
      }
    );
  } catch (error) {
    console.error('[Notifications Recent] Error:', error.message);
    return NextResponse.json({ articles: [] }, { status: 200 });
  }
}
