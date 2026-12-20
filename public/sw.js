const CACHE_VERSION = 'lunaris-solis-v0.6.0';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;
const MAX_RUNTIME_ENTRIES = 80;

const PRECACHE_ASSETS = [
  '/',
  '/writer',
  '/boot-init.js',
  '/manifest.webmanifest',
  '/writer-manifest.webmanifest',
  '/icons/lunaris-icon.svg',
  '/icons/solis-icon.svg',
  '/vendor/input-switch-polyfill/index.js',
  '/vendor/input-switch-polyfill/index.css'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.allSettled(PRECACHE_ASSETS.map((asset) => cache.add(asset)))
    )
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawTarget =
    (event.notification.data && typeof event.notification.data.url === 'string' && event.notification.data.url) || '/';

  let targetUrl = '/';
  let targetIsWriter = false;
  try {
    const parsed = new URL(rawTarget, self.location.origin);
    targetUrl = parsed.origin === self.location.origin ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.href;
    targetIsWriter = parsed.pathname.startsWith('/writer');
  } catch {
    targetUrl = '/';
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Prefer an already-open tab matching the target app (/writer vs /) and route via postMessage
      // so unsaved Solis drafts or active reading sessions are never reloaded or clobbered.
      const matching = clientList.find((client) => {
        try {
          const clientPath = new URL(client.url).pathname;
          return targetIsWriter ? clientPath.startsWith('/writer') : !clientPath.startsWith('/writer');
        } catch {
          return false;
        }
      });

      if (matching && 'focus' in matching) {
        return matching.focus().then((focused) => {
          const targetClient = focused || matching;
          try {
            targetClient.postMessage({ type: 'LUNARIS_NOTIFICATION_NAVIGATE', url: targetUrl });
          } catch {
            // ignore
          }
          return targetClient;
        });
      }

      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== STATIC_CACHE && key !== RUNTIME_CACHE) {
            return caches.delete(key);
          }
        })
      )
    ).then(() => self.clients.claim())
  );
});

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length > maxEntries) {
    await Promise.all(keys.slice(0, keys.length - maxEntries).map((req) => cache.delete(req)));
  }
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // 1. HTML Documents / Navigations: NetworkFirst so deployments update immediately, falling back to cache offline
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(event.request, copy));
          }
          return networkResponse;
        })
        .catch(() =>
          caches.match(event.request).then((res) => {
            if (res) return res;
            if (url.pathname.startsWith('/writer')) {
              return caches.match('/writer').then((w) => w || caches.match('/'));
            }
            return caches.match('/');
          })
        )
    );
    return;
  }

  // 2. Hashed immutable Next.js static bundles, PDF.js worker, vendor polyfills & icons: CacheFirst
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/vendor/') ||
    url.pathname === '/boot-init.js' ||
    url.pathname === '/pdf.worker.min.mjs'
  ) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(event.request, copy));
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // 3. Other same-origin assets: StaleWhileRevalidate with bounded cache size
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const networkFetch = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const copy = networkResponse.clone();
            caches.open(RUNTIME_CACHE).then((cache) => {
              cache.put(event.request, copy).then(() => trimCache(RUNTIME_CACHE, MAX_RUNTIME_ENTRIES));
            });
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || networkFetch;
    })
  );
});
