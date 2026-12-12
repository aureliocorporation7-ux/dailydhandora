/**
 * 🔔 Firebase Cloud Messaging (FCM) Client Utilities
 *
 * Handles:
 * - Requesting notification permission
 * - Getting FCM token
 * - Storing token in Firestore
 * - Handling foreground messages
 */

import { getMessaging, getToken, onMessage } from 'firebase/messaging';
import { app } from './firebase-app';

const VAPID_KEY = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
const FCM_SW_SCOPE = '/firebase-cloud-messaging-push-scope';

let messagingInstance = null;

/**
 * Get Firebase Messaging instance (lazy initialization)
 */
const getMessagingInstance = () => {
    if (typeof window === 'undefined') return null;

    if (!messagingInstance) {
        try {
            messagingInstance = getMessaging(app);
        } catch (error) {
            console.error('❌ FCM: Failed to initialize messaging:', error);
            return null;
        }
    }
    return messagingInstance;
};

/**
 * Check if notifications are supported
 */
export const isNotificationSupported = () => {
    return typeof window !== 'undefined' &&
        'Notification' in window &&
        'serviceWorker' in navigator &&
        'PushManager' in window;
};

/**
 * Get current notification permission status
 */
export const getNotificationPermission = () => {
    if (!isNotificationSupported()) return 'unsupported';
    return Notification.permission;
};

/**
 * Request notification permission from user
 */
export const requestNotificationPermission = async () => {
    if (!isNotificationSupported()) {
        console.warn('🔔 FCM: Notifications not supported in this browser');
        return 'unsupported';
    }

    try {
        // First check if we already have permission
        if (Notification.permission === 'granted') return 'granted';
        if (Notification.permission === 'denied') return 'denied';

        const permission = await Notification.requestPermission();
        console.log('🔔 FCM: Permission result:', permission);
        return permission;
    } catch (error) {
        console.error('❌ FCM: Permission request failed:', error);
        return 'denied';
    }
};

/**
 * Register the FCM service worker on an isolated scope so it never
 * collides with the root PWA service worker (/sw.js on '/').
 */
const registerFCMServiceWorker = async () => {
    try {
        const allRegs = await navigator.serviceWorker.getRegistrations();
        let dedicatedReg = null;

        for (const reg of allRegs) {
            const scriptUrl = reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
            const scopePath = new URL(reg.scope).pathname;

            if (scriptUrl.includes('firebase-messaging-sw.js')) {
                if (scopePath.startsWith(FCM_SW_SCOPE)) {
                    dedicatedReg = reg;
                } else {
                    // Clean up legacy root-scoped FCM registration that conflicted with /sw.js
                    await reg.unregister().catch(() => {});
                }
            }
        }

        if (dedicatedReg && dedicatedReg.active) {
            return dedicatedReg;
        }

        const registration = dedicatedReg || await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
            scope: FCM_SW_SCOPE,
        });

        // Wait specifically for THIS registration to become active (not navigator.serviceWorker.ready, which tracks '/')
        if (!registration.active) {
            const pendingSw = registration.installing || registration.waiting;
            if (pendingSw) {
                await new Promise((resolve) => {
                    if (pendingSw.state === 'activated') {
                        resolve();
                        return;
                    }
                    const handler = () => {
                        if (pendingSw.state === 'activated' || pendingSw.state === 'redundant') {
                            pendingSw.removeEventListener('statechange', handler);
                            resolve();
                        }
                    };
                    pendingSw.addEventListener('statechange', handler);
                    setTimeout(resolve, 5000);
                });
            }
        }

        return registration;
    } catch (error) {
        console.error('❌ FCM: Service Worker registration failed:', error);
        throw error;
    }
};

/**
 * Get FCM token for this device
 */
export const getFCMToken = async () => {
    const messaging = getMessagingInstance();
    if (!messaging) return null;

    try {
        // Make sure VAPID key is set
        if (!VAPID_KEY) {
            console.error('❌ FCM: VAPID_KEY is not set! NEXT_PUBLIC_FIREBASE_VAPID_KEY env var is missing.');
            return null;
        }

        const swRegistration = await registerFCMServiceWorker();

        const token = await getToken(messaging, {
            vapidKey: VAPID_KEY,
            serviceWorkerRegistration: swRegistration
        });

        if (token) {
            console.log('🔔 FCM: Token obtained successfully:', token.substring(0, 20) + '...');
            return token;
        } else {
            console.log('🔔 FCM: No token available');
            return null;
        }
    } catch (error) {
        console.error('❌ FCM: Error getting token:', error);
        return null;
    }
};

/**
 * Save FCM token to Firestore via API
 */
export const saveTokenToFirestore = async (token, categories = [], guestId = null) => {
    if (!token) return false;

    try {
        const response = await fetch('/api/notifications/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                token,
                platform: typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches ? 'pwa' : 'web',
                userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
                categories,
                guestId
            })
        });

        const data = await response.json();
        console.log('🔔 FCM: Token saved via API:', data.success);
        return true;
    } catch (error) {
        console.error('❌ FCM: Failed to save token:', error);
        return false;
    }
};

/**
 * Full subscription flow: Permission -> Token -> Save
 */
export const subscribeToNotifications = async (categories = [], guestId = null) => {
    if (!isNotificationSupported()) {
        return { success: false, error: 'Notifications not supported' };
    }

    const permission = await requestNotificationPermission();
    if (permission !== 'granted') {
        return { success: false, error: 'Permission denied' };
    }

    const token = await getFCMToken();
    if (!token) {
        return { success: false, error: 'Failed to get token' };
    }

    await saveTokenToFirestore(token, categories, guestId);

    return { success: true, token };
};

/**
 * Setup foreground message handler (when app is open)
 */
export const setupForegroundMessageHandler = (callback) => {
    const messaging = getMessagingInstance();
    if (!messaging) return () => { };

    const unsubscribe = onMessage(messaging, (payload) => {
        console.log('🔔 FCM: Foreground message received:', payload);

        const notification = {
            title: payload.notification?.title || payload.data?.title || 'DailyDhandora',
            body: payload.notification?.body || payload.data?.body || 'नई खबर आई है!',
            image: payload.notification?.image || payload.data?.image,
            url: payload.data?.url || '/',
            articleId: payload.data?.articleId
        };

        // Show browser notification (even in foreground)
        if (Notification.permission === 'granted') {
            try {
                new Notification(notification.title, {
                    body: notification.body,
                    icon: '/icon-192x192.png',
                    image: notification.image,
                    tag: notification.articleId || 'foreground',
                    vibrate: [200, 100, 200],
                    requireInteraction: true,
                    data: { url: notification.url }
                });
            } catch (e) {
                console.log('🔔 FCM: Foreground notification error:', e);
            }
        }

        if (callback) callback(notification);
    });

    return unsubscribe;
};