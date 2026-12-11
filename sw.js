const CACHE_NAME = "event-tracker-v15";

const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./model.js",
  "./phone-defaults.js",
  "./phone.js",
  "./app.js",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => (key === "event-tracker" || key.startsWith("event-tracker-")) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

let cacheFallbackUntil = 0;

async function fromCache(cache, url) {
  return cache.match(url, { ignoreSearch: true });
}

async function networkFirst(url) {
  const cache = await caches.open(CACHE_NAME);
  if (Date.now() < cacheFallbackUntil) {
    const cached = await fromCache(cache, url);
    if (cached) return cached;
  }
  const slowScript = /\/sw\.js(?:\?|$)/.test(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), slowScript ? 8000 : 3000);
  try {
    const response = await fetch(url, { cache: "no-cache", signal: controller.signal });
    clearTimeout(timer);
    if (response.ok) await cache.put(url, response.clone());
    return response;
  } catch (error) {
    clearTimeout(timer);
    const cached = await fromCache(cache, url);
    if (cached) {
      cacheFallbackUntil = Date.now() + 15000;
      return cached;
    }
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;

  const url = request.mode === "navigate" ? new URL("./", self.location).href : request.url;
  event.respondWith(networkFirst(url));
});
