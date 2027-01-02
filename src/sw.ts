/// <reference lib="webworker" />
import {CacheableResponsePlugin} from 'workbox-cacheable-response';
import {ExpirationPlugin} from 'workbox-expiration';
import {cleanupOutdatedCaches, matchPrecache, precacheAndRoute} from 'workbox-precaching';
import {NavigationRoute, registerRoute} from 'workbox-routing';
import {
  CacheFirst,
  NetworkFirst,
  NetworkOnly,
  StaleWhileRevalidate,
} from 'workbox-strategies';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<string | {url: string; revision: string | null}>;
};

cleanupOutdatedCaches();
const precacheManifest = self.__WB_MANIFEST || [];
precacheAndRoute(precacheManifest);

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  if (event.data && (event.data as {type?: string}).type === 'SKIP_WAITING') {
    void self.skipWaiting();
  }
});

// Serve the precached SPA shell immediately for directory routes when offline,
// while keeping /api/* and /ws on the network.
const hasPrecachedAppShell = precacheManifest.some((entry) => {
  const entryUrl = typeof entry === 'string' ? entry : entry.url;
  return entryUrl === 'index.html' || entryUrl === '/index.html';
});

if (hasPrecachedAppShell) {
  registerRoute(
    new NavigationRoute(
      async ({request}) => {
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok) {
            return networkResponse;
          }
        } catch {
          // Offline or transient network error — serve cached shell immediately
        }
        const cachedShell =
          (await matchPrecache('/index.html')) || (await matchPrecache('index.html'));
        return cachedShell || Response.error();
      },
      {
        denylist: [/^\/api\//, /^\/ws(?:\b|\/|\?)/],
      },
    ),
  );
}

// Never cache authenticated CM / admin endpoints
registerRoute(
  ({url}) =>
    url.pathname.startsWith('/api/directory/cm/') || url.pathname.startsWith('/api/auth/'),
  new NetworkOnly(),
);

// Offline-friendly public directory sync (advisories, counter numbers, centre profile)
registerRoute(
  ({url, request}) => request.method === 'GET' && url.pathname === '/api/directory/public',
  new NetworkFirst({
    cacheName: 'huduma-directory-public-v1',
    networkTimeoutSeconds: 3,
    plugins: [
      new CacheableResponsePlugin({statuses: [200]}),
      new ExpirationPlugin({
        maxEntries: 5,
        maxAgeSeconds: 60 * 60 * 24 * 7,
      }),
    ],
  }),
);

// Cache Google Fonts
registerRoute(
  ({url}) =>
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'huduma-fonts-cache',
    plugins: [
      new CacheableResponsePlugin({statuses: [0, 200]}),
      new ExpirationPlugin({
        maxEntries: 20,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
    ],
  }),
);

// Stale-while-revalidate for local static images & icons
registerRoute(
  ({request}) => request.destination === 'image',
  new StaleWhileRevalidate({
    cacheName: 'huduma-images-cache',
    plugins: [
      new CacheableResponsePlugin({statuses: [0, 200]}),
      new ExpirationPlugin({maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 30}),
    ],
  }),
);

// Keep Web Push notification click handling lean and pointing to /
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = (event.notification.data as {url?: string} | undefined)?.url || '/';
  const parsedTarget = new URL(rawUrl, self.location.origin);
  const targetUrl =
    parsedTarget.origin === self.location.origin ? parsedTarget.href : self.location.origin;
  event.waitUntil(
    self.clients.matchAll({type: 'window', includeUncontrolled: true}).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          return (client as WindowClient).focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
