/**
 * Service Worker for R Lab ESE Preparation PWA
 * Version: 2.0.0
 * Provides bulletproof offline caching for all 30 questions and assets.
 */

const CACHE_NAME = 'r-lab-ese-v2';

const STATIC_ASSETS = [
  '/',
  '/manifest.json',
  '/favicon.ico',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/icons/icon.svg',
  '/icons/favicon-64.png'
];

// Install: Cache critical static assets and root HTML immediately
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // 1. Fetch and store root HTML under both '/' and '/index.html'
      try {
        const rootResponse = await fetch('/', { cache: 'no-cache' });
        if (rootResponse && rootResponse.ok) {
          await cache.put('/', rootResponse.clone());
          await cache.put('/index.html', rootResponse.clone());
        }
      } catch (err) {
        console.warn('[SW] Failed to fetch root HTML during install:', err);
      }

      // 2. Fetch and store each static asset individually
      for (const asset of STATIC_ASSETS.slice(1)) {
        try {
          const res = await fetch(asset, { cache: 'no-cache' });
          if (res && res.ok) {
            await cache.put(asset, res);
          }
        } catch (err) {
          console.warn('[SW] Failed to precache asset:', asset, err);
        }
      }
    }).then(() => {
      return self.skipWaiting();
    })
  );
});

// Activate: Clean up outdated caches and claim clients immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME && name.startsWith('r-lab-ese-')) {
            console.log('[SW] Deleting old cache:', name);
            return caches.delete(name);
          }
        })
      );
    }).then(() => {
      return self.clients.claim();
    })
  );
});

// Fetch: Smart offline caching strategy
self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // Ignore cross-origin requests
  if (url.origin !== self.location.origin) return;

  // 1. Navigation requests (HTML pages) -> Network-first with instant offline cache fallback
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put('/', responseClone.clone());
              cache.put(event.request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(async () => {
          // OFFLINE FALLBACK: Return cached root HTML
          const cache = await caches.open(CACHE_NAME);
          const matched = await cache.match(event.request, { ignoreSearch: true });
          if (matched) return matched;

          const rootMatched = await cache.match('/', { ignoreSearch: true });
          if (rootMatched) return rootMatched;

          const indexMatched = await cache.match('/index.html', { ignoreSearch: true });
          if (indexMatched) return indexMatched;

          return new Response('Offline: Website was not cached yet. Connect to the internet once to save.', {
            headers: { 'Content-Type': 'text/plain' }
          });
        })
    );
    return;
  }

  // 2. Static Assets (CSS, JS, Icons, Images, Manifest) -> Cache-first with background revalidation
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
      if (cachedResponse) {
        // Fetch in background to update cache when online
        fetch(event.request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(event.request, networkResponse);
              });
            }
          })
          .catch(() => {
            // Offline - ignore background fetch error
          });
        return cachedResponse;
      }

      // If not in cache, fetch from network and cache it
      return fetch(event.request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseClone);
          });
        }
        return networkResponse;
      }).catch((err) => {
        console.warn('[SW] Fetch failed for:', event.request.url, err);
        return null;
      });
    })
  );
});

// Listen for message events (e.g. SKIP_WAITING from update UI)
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
