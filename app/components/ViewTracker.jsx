'use client';

import { useEffect, useRef } from 'react';

const VIEW_DEDUP_WINDOW_MS = 15 * 60 * 1000; // 15 minutes per tab session

function wasRecentlyViewedInTab(articleId) {
  try {
    const raw = sessionStorage.getItem(`dd_view_${articleId}`);
    if (!raw) return false;
    const lastViewedAt = parseInt(raw, 10);
    return !Number.isNaN(lastViewedAt) && (Date.now() - lastViewedAt) < VIEW_DEDUP_WINDOW_MS;
  } catch {
    return false;
  }
}

function markViewedInTab(articleId) {
  try {
    sessionStorage.setItem(`dd_view_${articleId}`, Date.now().toString());
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

function clearViewedInTab(articleId) {
  try {
    sessionStorage.removeItem(`dd_view_${articleId}`);
  } catch {
    // Ignore storage errors
  }
}

export default function ViewTracker({ id }) {
  const lastTrackedIdRef = useRef(null);

  useEffect(() => {
    if (!id || lastTrackedIdRef.current === id) return;
    if (wasRecentlyViewedInTab(id)) {
      lastTrackedIdRef.current = id;
      return;
    }

    lastTrackedIdRef.current = id;
    markViewedInTab(id);

    const incrementView = async () => {
      try {
        const res = await fetch('/api/articles/view', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id }),
          keepalive: true
        });

        if (!res.ok) {
          clearViewedInTab(id);
          console.error('❌ View Count Failed', await res.json().catch(() => ({})));
        }
      } catch (err) {
        clearViewedInTab(id);
        console.error('Failed to track view', err);
      }
    };

    incrementView();
  }, [id]);

  return null;
}
