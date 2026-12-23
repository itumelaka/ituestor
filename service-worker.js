const CACHE_NAME = "ituestor-shell-v16";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./privacy.html",
  "./terms.html",
  "./manifest.webmanifest",
  "./assets/css/style.css",
  "./assets/css/legal.css",
  "./assets/js/app.js",
  "./assets/js/pages.js",
  "./assets/images/itu_estor_inventory_icon.png",
  "./assets/images/ituestor-header.png",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-maskable-512.png",
  "./assets/icons/apple-touch-icon.png",
  "./assets/icons/favicon-32.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  const isLocalAsset = url.origin === self.location.origin;
  const hasAuthorization = request.headers.has("Authorization");
  const isApiRequest = url.pathname.includes("/api/");

  if (!isLocalAsset || hasAuthorization || isApiRequest) {
    event.respondWith(fetch(request, { cache: "no-store" }));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .catch(() => caches.match(request)
          .then((cached) => cached || caches.match("./index.html")))
    );
    return;
  }

  event.respondWith(
    caches.match(request)
      .then((cached) => cached || fetch(request))
  );
});
