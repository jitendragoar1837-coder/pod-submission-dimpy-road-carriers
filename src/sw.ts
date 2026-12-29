/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

// Activate updated SW immediately so installed Android/iPhone PWAs get new assets cleanly.
self.skipWaiting();
clientsClaim();

// Precache app shell assets injected by vite-plugin-pwa (injectManifest).
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST || []);

// Offline-safe SPA navigation fallback (only outside /api and Firebase reserved paths).
try {
  const navHandler = createHandlerBoundToURL('/index.html');
  const navRoute = new NavigationRoute(navHandler, {
    denylist: [/^\/api\//, /^\/__\//],
  });
  registerRoute(navRoute);
} catch {
  // In Vite dev mode, /index.html is not in the precache manifest — ignore safely.
}

// Runtime caching for Google Fonts.
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

// ============================================================
// Unified Background Push Notifications (FCM + Standards Web Push)
// Single Service Worker handles both offline PWA caching and push.
// ============================================================

interface PushPayloadShape {
  notification?: {
    title?: string;
    body?: string;
    icon?: string;
    badge?: string;
    tag?: string;
  };
  data?: {
    title?: string;
    body?: string;
    url?: string;
    targetNav?: string;
    tripId?: string;
    notificationId?: string;
    severity?: string;
    tag?: string;
  };
}

function buildDeepLinkUrl(data?: PushPayloadShape['data']): string {
  if (!data) return '/';
  if (typeof data.url === 'string' && data.url.startsWith('/')) return data.url;
  const params = new URLSearchParams();
  if (data.targetNav) params.set('nav', data.targetNav);
  if (data.tripId) params.set('tripId', data.tripId);
  if (data.notificationId) params.set('nid', data.notificationId);
  const qs = params.toString();
  return qs ? `/?${qs}` : '/';
}

self.addEventListener('push', (event: PushEvent) => {
  let payload: PushPayloadShape = {};
  if (event.data) {
    try {
      payload = event.data.json() as PushPayloadShape;
    } catch {
      payload = {
        notification: {
          title: 'DMP POD',
          body: event.data.text(),
        },
      };
    }
  }

  const title = payload.notification?.title || payload.data?.title || 'DMP POD Alert';
  const body =
    payload.notification?.body ||
    payload.data?.body ||
    'Open DMP POD to view your latest update.';
  const tag =
    payload.notification?.tag ||
    payload.data?.tag ||
    payload.data?.notificationId ||
    'dmp-pod-alert';
  const targetUrl = buildDeepLinkUrl(payload.data);
  const isUrgent = payload.data?.severity === 'alert';

  const options: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body,
    icon: payload.notification?.icon || '/pwa-192x192.png',
    badge: payload.notification?.badge || '/pwa-192x192.png',
    tag,
    renotify: isUrgent,
    requireInteraction: isUrgent,
    vibrate: isUrgent ? [250, 100, 250, 100, 250] : [150, 80, 150],
    data: {
      url: targetUrl,
      notificationId: payload.data?.notificationId || '',
      tripId: payload.data?.tripId || '',
      targetNav: payload.data?.targetNav || '',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close();
  const notifData = (event.notification.data || {}) as { url?: string };
  const targetUrl =
    typeof notifData.url === 'string' && notifData.url.startsWith('/')
      ? notifData.url
      : '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if ('focus' in client && client.url.startsWith(self.location.origin)) {
            if ('navigate' in client) {
              void client.navigate(targetUrl);
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
