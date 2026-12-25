/* Smart Cutout AI — Offline-First Service Worker (App Shell Caching Only)
 * Strictly never transmits or logs any user media payloads.
 */
const CACHE_NAME = "smart-cutout-ai-shell-v1";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/icons/icon.svg",
  "./models/model-registry.json",
  "./css/themes.css",
  "./css/main.css",
  "./css/dashboard.css",
  "./css/editor.css",
  "./css/image-editor.css",
  "./css/video-editor.css",
  "./css/responsive.css",
  "./js/app.js",
  "./js/router.js",
  "./js/state.js",
  "./js/privacy.js",
  "./js/hardware-detection.js",
  "./js/model-registry.js",
  "./js/model-manager.js",
  "./js/ai/model-router.js",
  "./js/ai/human-segmentation.js",
  "./js/ai/object-segmentation.js",
  "./js/ai/animal-segmentation.js",
  "./js/ai/logo-extraction.js",
  "./js/ai/image-matting.js",
  "./js/ai/mask-refinement.js",
  "./js/image/image-engine.js",
  "./js/image/image-editor.js",
  "./js/image/alpha-compositor.js",
  "./js/image/image-export.js",
  "./js/video/video-engine.js",
  "./js/video/video-decoder.js",
  "./js/video/frame-processor.js",
  "./js/video/subject-tracker.js",
  "./js/video/temporal-smoothing.js",
  "./js/video/video-encoder.js",
  "./js/video/audio-preservation.js",
  "./js/editor/brush.js",
  "./js/editor/eraser.js",
  "./js/editor/selection.js",
  "./js/editor/history.js",
  "./js/editor/background-editor.js",
  "./js/storage/database.js",
  "./js/storage/projects.js",
  "./js/storage/model-cache.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  // Never intercept non-GET (prevents any unexpected body handling)
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match("./index.html"));
    })
  );
});
