import { NextResponse } from 'next/server';
import { db } from '@/lib/firebase';
import { getOrSetCache } from '@/lib/serverCache';

/**
 * 🌐 PUBLIC SETTINGS API
 * Returns frontend settings (safe to expose publicly)
 * Used by client components to conditionally render features
 */
export async function GET() {
    try {
        const data = await getOrSetCache('settings:public', 2 * 60 * 1000, async () => {
            const doc = await db.collection('settings').doc('global').get();
            const docData = doc.exists ? doc.data() : {};

            // Only expose safe, non-sensitive settings
            return {
                showViewCounts: docData.showViewCounts !== false,
                googleAdsEnabled: docData.googleAdsEnabled || false,
                googleAdsId: docData.googleAdsId || '',
                useLocalAudioOnly: docData.useLocalAudioOnly || false,
            };
        });

        // Cache in browser & CDN for 2 minutes to minimize DB reads and Render bandwidth
        return NextResponse.json(data, {
            headers: {
                'Cache-Control': 'public, max-age=120, s-maxage=120, stale-while-revalidate=120'
            }
        });
    } catch (error) {
        console.error('[Public Settings] Error:', error.message);
        return NextResponse.json({ showViewCounts: true, googleAdsEnabled: false, googleAdsId: '', useLocalAudioOnly: false });
    }
}
