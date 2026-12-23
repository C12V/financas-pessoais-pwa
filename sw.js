/* Service Worker — Finanças Pessoais PWA (offline-first) */
const CACHE_VERSION = "v1.0.0";
const CACHE_NAME = `financas-pessoais-pwa-${CACHE_VERSION}`;

const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/styles.css",
  "./js/store.js",
  "./js/analytics.js",
  "./js/charts.js",
  "./js/app.js",
  "./icons/favicon.svg",
  "./icons/icon-192.svg",
  "./icons/icon-512.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("financas-pessoais-pwa-") && key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function shouldCacheResponse(response) {
  return Boolean(response && response.status === 200 && response.type === "basic");
}

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // Navegação HTML: cache-first com atualização em segundo plano e fallback para index.html
  if (request.mode === "navigate") {
    event.respondWith(
      caches.match("./index.html").then((cachedPage) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (shouldCacheResponse(response)) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put("./index.html", copy));
            }
            return response;
          })
          .catch(() => cachedPage);

        return cachedPage || networkFetch;
      })
    );
    return;
  }

  // Assets estáticos: cache-first com atualização em segundo plano (stale-while-revalidate)
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const fetchAndUpdate = fetch(request)
        .then((networkResponse) => {
          if (shouldCacheResponse(networkResponse)) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseClone));
          }
          return networkResponse;
        })
        .catch(() => {
          if (cachedResponse) {
            return cachedResponse;
          }
          return new Response("Recurso indisponível offline.", {
            status: 503,
            statusText: "Service Unavailable",
            headers: { "Content-Type": "text/plain; charset=utf-8" }
          });
        });

      return cachedResponse || fetchAndUpdate;
    })
  );
});
