import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase';
import { deleteCacheKeys } from '@/lib/serverCache';

// GET: Fetch current bot settings
export async function GET() {
  try {
    const doc = await db.collection('settings').doc('global').get();
    let data = {
      botMode: 'auto',
      imageGenEnabled: true,
      enableAIImages: true, // Default: AI images enabled
      enableShareCards: false, // Default: Separate share card uploads disabled to save bandwidth
      enableAudioGen: true,
      enablePaidAudio: true, // Default: Paid audio (ElevenLabs) enabled
      useLocalAudioOnly: false, // Default: Cloud/Server TTS enabled
      enableBloggerSync: true, // 🆕 Default: Blogger auto-post enabled
      googleAdsId: '',
      googleAdsEnabled: false,
      showViewCounts: true,
      sendTrafficToWebsite: false
    };

    if (doc.exists) {
      const docData = doc.data();
      data = {
        botMode: docData.botMode || 'auto',
        imageGenEnabled: docData.imageGenEnabled !== false,
        enableAIImages: docData.enableAIImages !== false, // Default true
        enableShareCards: docData.enableShareCards === true, // Opt-in: separate share card uploads
        enableAudioGen: docData.enableAudioGen !== false,
        enablePaidAudio: docData.enablePaidAudio !== false, // Default true
        useLocalAudioOnly: docData.useLocalAudioOnly || false,
        enableBloggerSync: docData.enableBloggerSync !== false, // 🆕 Default true
        googleAdsId: docData.googleAdsId || '', // Google AdSense Publisher ID
        googleAdsEnabled: docData.googleAdsEnabled || false,
        showViewCounts: docData.showViewCounts !== false, // Default true - show views on trending
        sendTrafficToWebsite: docData.sendTrafficToWebsite || false
      };
    }
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// POST: Update bot settings
export async function POST(request) {
  try {
    const body = await request.json();
    const updateData = {};

    if (body.mode) {
      if (!['auto', 'manual', 'off'].includes(body.mode)) {
        return NextResponse.json({ error: 'Invalid mode' }, { status: 400 });
      }
      updateData.botMode = body.mode;
    }

    if (typeof body.imageGenEnabled !== 'undefined') {
      updateData.imageGenEnabled = body.imageGenEnabled;
    }

    if (typeof body.enableAIImages !== 'undefined') {
      updateData.enableAIImages = body.enableAIImages;
    }

    if (typeof body.enableShareCards !== 'undefined') {
      updateData.enableShareCards = Boolean(body.enableShareCards);
    }

    if (typeof body.enableAudioGen !== 'undefined') {
      updateData.enableAudioGen = body.enableAudioGen;
    }

    if (typeof body.enablePaidAudio !== 'undefined') {
      updateData.enablePaidAudio = body.enablePaidAudio;
    }

    if (typeof body.useLocalAudioOnly !== 'undefined') {
      updateData.useLocalAudioOnly = Boolean(body.useLocalAudioOnly);
    }

    // 🆕 Blogger Sync toggle
    if (typeof body.enableBloggerSync !== 'undefined') {
      updateData.enableBloggerSync = body.enableBloggerSync;
    }

    // Google Ads settings
    if (typeof body.googleAdsId !== 'undefined') {
      updateData.googleAdsId = body.googleAdsId;
    }
    if (typeof body.googleAdsEnabled !== 'undefined') {
      updateData.googleAdsEnabled = body.googleAdsEnabled;
    }

    // Show View Counts toggle
    if (typeof body.showViewCounts !== 'undefined') {
      updateData.showViewCounts = body.showViewCounts;
    }

    // Traffic Target Toggle
    if (typeof body.sendTrafficToWebsite !== 'undefined') {
      updateData.sendTrafficToWebsite = body.sendTrafficToWebsite;
    }

    await db.collection('settings').doc('global').set(updateData, { merge: true });
    deleteCacheKeys(['settings:public', 'settings:showViewCounts', 'settings:trafficTarget', 'tts:settings', 'bot:settings:global']);
    return NextResponse.json({ success: true, ...updateData });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
