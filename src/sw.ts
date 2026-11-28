/// <reference lib="webworker" />
import {CacheableResponsePlugin} from 'workbox-cacheable-response';
import {ExpirationPlugin} from 'workbox-expiration';
import {cleanupOutdatedCaches, precacheAndRoute} from 'workbox-precaching';
import {registerRoute} from 'workbox-routing';
import {CacheFirst, NetworkFirst, StaleWhileRevalidate} from 'workbox-strategies';

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{url: string; revision: string | null}>;
};

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST || []);

self.addEventListener('install', () => {
  void self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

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

// Cache signed media uploads for low-bandwidth / offline viewing
registerRoute(
  ({url}) => url.pathname.startsWith('/api/uploads/'),
  new CacheFirst({
    cacheName: 'huduma-media-cache',
    plugins: [
      new CacheableResponsePlugin({statuses: [0, 200]}),
      new ExpirationPlugin({
        maxEntries: 80,
        maxAgeSeconds: 60 * 60 * 24 * 14,
      }),
    ],
  }),
);

// Network-first for channel metadata
registerRoute(
  ({url, request}) =>
    request.method === 'GET' && url.pathname.startsWith('/api/channels'),
  new NetworkFirst({
    cacheName: 'huduma-api-channels',
    networkTimeoutSeconds: 4,
    plugins: [
      new CacheableResponsePlugin({statuses: [200]}),
      new ExpirationPlugin({
        maxEntries: 40,
        maxAgeSeconds: 60 * 60 * 24 * 7,
      }),
    ],
  }),
);

// Stale-while-revalidate for local static images
registerRoute(
  ({request}) => request.destination === 'image',
  new StaleWhileRevalidate({
    cacheName: 'huduma-images-cache',
    plugins: [
      new CacheableResponsePlugin({statuses: [0, 200]}),
      new ExpirationPlugin({maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 30}),
    ],
  }),
);

// Web Push Listener
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let data: {title?: string; body?: string; url?: string; channelSlug?: string} = {};
  try {
    data = event.data.json() as {
      title?: string;
      body?: string;
      url?: string;
      channelSlug?: string;
    };
  } catch {
    data = {title: 'Huduma Hub', body: event.data.text()};
  }

  const title = data.title || 'Huduma Hub';
  const body = data.body || 'New message in your Huduma Centre channel.';
  const options: NotificationOptions & {vibrate?: number[]; renotify?: boolean} = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    silent: false,
    tag: data.channelSlug ? `huduma-${data.channelSlug}` : 'huduma-notification',
    renotify: true,
    vibrate: [140, 60, 140],
    data: {url: data.url || '/channels/general'},
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      self.clients.matchAll({type: 'window', includeUncontrolled: true}).then((windowClients) => {
        for (const client of windowClients) {
          client.postMessage({
            type: 'HUDUMA_PUSH_RECEIVED',
            payload: {title, body, url: data.url || '/channels/general'},
          });
        }
      }),
    ]),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data as {url?: string} | undefined)?.url || '/channels/general';

  event.waitUntil(
    self.clients.matchAll({type: 'window', includeUncontrolled: true}).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          void client.focus();
          if ('navigate' in client) {
            return (client as WindowClient).navigate(targetUrl);
          }
          return client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
