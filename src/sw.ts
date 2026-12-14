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

// Serve the precached SPA shell immediately for app routes (e.g. /channels/general)
// when offline or when precache contains index.html, while keeping /api/* and /ws on network.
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
          // Offline or transient network error — serve stored PWA shell immediately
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

// Never cache live auth session / login endpoints in the Service Worker
registerRoute(
  ({url}) => url.pathname.startsWith('/api/auth/'),
  new NetworkOnly(),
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

// Stream video/audio and byte-range upload requests directly so HTTP 206 partial chunks never stall in SW cache
registerRoute(
  ({url, request}) =>
    url.pathname.startsWith('/api/uploads/') &&
    (request.headers.has('range') ||
      request.destination === 'video' ||
      request.destination === 'audio'),
  new NetworkOnly(),
);

// Cache non-range signed media uploads (images/documents) for low-bandwidth / offline viewing
registerRoute(
  ({url, request}) =>
    url.pathname.startsWith('/api/uploads/') &&
    !request.headers.has('range') &&
    request.destination !== 'video' &&
    request.destination !== 'audio',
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

// Instant stale-while-revalidate for avatars, centre emblems, and department logos
registerRoute(
  ({url, request}) =>
    request.method === 'GET' &&
    (url.pathname.startsWith('/api/avatars/') || url.pathname.startsWith('/api/logos/')),
  new StaleWhileRevalidate({
    cacheName: 'huduma-identity-images',
    plugins: [
      new CacheableResponsePlugin({statuses: [0, 200]}),
      new ExpirationPlugin({
        maxEntries: 120,
        maxAgeSeconds: 60 * 60 * 24 * 14,
      }),
    ],
  }),
);

// Network-first fallback for channels, events, and public bootstrap metadata
registerRoute(
  ({url, request}) =>
    request.method === 'GET' &&
    (url.pathname.startsWith('/api/channels') ||
      url.pathname.startsWith('/api/events') ||
      url.pathname === '/api/bootstrap-status'),
  new NetworkFirst({
    cacheName: 'huduma-api-channels',
    networkTimeoutSeconds: 4,
    plugins: [
      new CacheableResponsePlugin({statuses: [200]}),
      new ExpirationPlugin({
        maxEntries: 60,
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
  const rawUrl =
    (event.notification.data as {url?: string} | undefined)?.url || '/channels/general';
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(async (windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          const focused = await client.focus();
          if (focused && 'navigate' in focused) {
            return (focused as WindowClient).navigate(targetUrl);
          }
          return focused || client;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  const pushEvent = event as ExtendableEvent & {
    oldSubscription?: PushSubscription | null;
    newSubscription?: PushSubscription | null;
  };
  pushEvent.waitUntil(
    (async () => {
      try {
        let nextSub = pushEvent.newSubscription || null;
        if (!nextSub) {
          let applicationServerKey = pushEvent.oldSubscription?.options?.applicationServerKey;
          if (!applicationServerKey) {
            const res = await fetch('/api/push/vapid-public-key');
            if (res.ok) {
              const {publicKey} = (await res.json()) as {publicKey?: string};
              if (publicKey) {
                const padding = '='.repeat((4 - (publicKey.length % 4)) % 4);
                const base64 = (publicKey + padding).replace(/-/g, '+').replace(/_/g, '/');
                const rawData = atob(base64);
                const bytes = new Uint8Array(rawData.length);
                for (let i = 0; i < rawData.length; ++i) {
                  bytes[i] = rawData.charCodeAt(i);
                }
                applicationServerKey = bytes.buffer;
              }
            }
          }
          if (applicationServerKey) {
            nextSub = await self.registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey,
            });
          }
        }
        if (nextSub) {
          const windowClients = await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true,
          });
          for (const client of windowClients) {
            client.postMessage({
              type: 'HUDUMA_PUSH_SUBSCRIPTION_CHANGED',
              subscription: nextSub.toJSON(),
            });
          }
        }
      } catch {
        // Ignore background re-subscription failure; active window sync will retry
      }
    })(),
  );
});
