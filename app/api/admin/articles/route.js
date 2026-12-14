import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase';
import { getOrSetCache, deleteCacheKeys, deleteCacheByPrefix } from '@/lib/serverCache';
import bloggerService from '@/scripts/services/blogger-service';
import dbService from '@/scripts/services/db-service';

function invalidateArticleCaches(id = null) {
  const keys = ['home:articles', 'page:mandi-bhav', 'sitemap:articles', 'analytics:global-metrics'];
  if (id) keys.push(`article:${id}`);
  deleteCacheKeys(keys);
  ['latest-news:', 'api-articles:', 'category:', 'admin-articles:', 'related:', 'sitemap:news:'].forEach(deleteCacheByPrefix);
}

// GET: List articles (filtered by status)
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status'); // 'draft' or 'published'

  try {
    const articles = await getOrSetCache(`admin-articles:${status || 'all'}`, 30 * 1000, async () => {
      let query = db.collection('articles').orderBy('createdAt', 'desc').limit(50);

      if (status) {
        query = query.where('status', '==', status);
      }

      const snapshot = await query.get();
      return snapshot.docs.map(doc => {
        const data = doc.data();
        return {
          id: doc.id,
          ...data,
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString(),
          updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate().toISOString() : null,
          publishedAt: data.publishedAt?.toDate ? data.publishedAt.toDate().toISOString() : null,
          audioGeneratedAt: data.audioGeneratedAt?.toDate ? data.audioGeneratedAt.toDate().toISOString() : null,
        };
      });
    });

    return NextResponse.json({ articles });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// POST: Create a new article
export async function POST(request) {
  try {
    const body = await request.json();
    const { headline, content, imageUrl, category, status } = body;

    if (!headline || !content) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const newArticle = {
      headline,
      content,
      imageUrl: imageUrl || 'https://placehold.co/600x400/000000/FFFFFF/png?text=DailyDhandora',
      category: category || 'Other',
      status: status || 'published',
      createdAt: new Date(),
      updatedAt: new Date(),
      publishedAt: status === 'published' ? new Date() : null,
      author: 'Admin (Manual)', // Mark as manually created
      views: 0,
      sourceUrl: 'https://dailydhandora.in' // Internal source
    };

    const docRef = await db.collection('articles').add(newArticle);
    invalidateArticleCaches(docRef.id);

    // 🚀 BLOGGER AUTO-POST + INSTANT WHATSAPP WEBHOOK: Publish if manually created as published
    if (newArticle.status === 'published') {
      let bloggerInfo = null;
      try {
        bloggerInfo = await bloggerService.publishToBlogger(newArticle, docRef.id, db);
      } catch (bloggerErr) {
        console.error('⚠️ [Blogger Admin Post Error]:', bloggerErr.message);
      }
      const botSettings = await dbService.getBotSettings();
      void dbService.notifyWhatsAppWebhook(newArticle, docRef.id, bloggerInfo?.bloggerPostUrl, botSettings.sendTrafficToWebsite);
    }

    return NextResponse.json({ success: true, id: docRef.id });

  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// PUT: Update or Publish an article
export async function PUT(request) {
  try {
    const body = await request.json();
    const { id, action } = body;

    if (action === 'publish') {
      await db.collection('articles').doc(id).update({
        status: 'published',
        publishedAt: new Date()
      });
      invalidateArticleCaches(id);

      // 🚀 BLOGGER AUTO-POST + INSTANT WHATSAPP WEBHOOK: Publish article
      try {
        const doc = await db.collection('articles').doc(id).get();
        if (doc.exists) {
          const articleData = doc.data();
          const bloggerInfo = await bloggerService.publishToBlogger({ ...articleData, status: 'published' }, id, db);
          const botSettings = await dbService.getBotSettings();
          void dbService.notifyWhatsAppWebhook(articleData, id, bloggerInfo?.bloggerPostUrl || articleData.bloggerPostUrl, botSettings.sendTrafficToWebsite);
        }
      } catch (bloggerErr) {
        console.error('⚠️ [Blogger Admin Publish Error]:', bloggerErr.message);
      }

      return NextResponse.json({ success: true });
    }

    if (action === 'update') {
      const { headline, content, imageUrl, category } = body;
      await db.collection('articles').doc(id).update({
        headline,
        content,
        imageUrl,
        category,
        updatedAt: new Date()
      });
      invalidateArticleCaches(id);

      // 🚀 BLOGGER AUTO-POST: Sync changes if published
      try {
        const doc = await db.collection('articles').doc(id).get();
        if (doc.exists) {
          const articleData = doc.data();
          if (articleData.status === 'published') {
            await bloggerService.publishToBlogger(articleData, id, db);
          }
        }
      } catch (bloggerErr) {
        console.error('⚠️ [Blogger Admin Sync Error]:', bloggerErr.message);
      }

      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// DELETE: Delete an article
export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) return NextResponse.json({ error: 'ID required' }, { status: 400 });

    await db.collection('articles').doc(id).delete();
    invalidateArticleCaches(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
