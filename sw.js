/*
 * Service worker of the OPTCG Collection Manager (built into dist/sw.js by vite.config.ts,
 * which fills in VERSION and APP_FILES). It makes the app open without a connection:
 *  - the app itself (page, scripts, styles, fonts, icons) is stored when this version
 *    installs, and served from the device;
 *  - catalog data (cards, prices, history, scanner fingerprints) comes from the network when
 *    there is one, so updates arrive, and from the device when there is none;
 *  - card pictures are stored the first time they are seen (or all at once from Settings)
 *    and served from the device after that: they never change once published.
 */
const VERSION = 'e88674f0e5bc';
/** Where the app is served (`/` or `/optcg-collection/`) and where the large pictures live. */
const BASE = '/optcg-collection/';
const IMAGES_URL = 'https://sgini.github.io/optcg-images';
/** Where the catalog lives: this site's catalog/ folder, or the published site (Android app). */
const CATALOG_URL = '' || new URL(`${BASE}catalog/`, self.location.origin).href;
const APP_FILES = ["/optcg-collection/assets/index-BHgj_gtV.css","/optcg-collection/assets/index-Cqs8gDeq.js","/optcg-collection/assets/scan.worker-0tNGARA_.js","/optcg-collection/fonts/baloo-2-latin-ext.woff2","/optcg-collection/fonts/baloo-2-latin.woff2","/optcg-collection/fonts/bangers-400-latin-ext.woff2","/optcg-collection/fonts/bangers-400-latin.woff2","/optcg-collection/fonts/bungee-400-latin-ext.woff2","/optcg-collection/fonts/bungee-400-latin.woff2","/optcg-collection/fonts/chewy-400-latin.woff2","/optcg-collection/fonts/cinzel-latin-ext.woff2","/optcg-collection/fonts/cinzel-latin.woff2","/optcg-collection/fonts/cormorant-garamond-latin-ext.woff2","/optcg-collection/fonts/cormorant-garamond-latin.woff2","/optcg-collection/fonts/pirata-one-400-latin-ext.woff2","/optcg-collection/fonts/pirata-one-400-latin.woff2","/optcg-collection/fonts/playfair-display-700-latin-ext.woff2","/optcg-collection/fonts/playfair-display-700-latin.woff2","/optcg-collection/fonts/russo-one-400-latin-ext.woff2","/optcg-collection/fonts/russo-one-400-latin.woff2","/optcg-collection/fonts/rye-400-latin-ext.woff2","/optcg-collection/fonts/rye-400-latin.woff2","/optcg-collection/fonts/shojumaru-400-latin-ext.woff2","/optcg-collection/fonts/shojumaru-400-latin.woff2","/optcg-collection/fonts/spectral-600-latin-ext.woff2","/optcg-collection/fonts/spectral-600-latin.woff2","/optcg-collection/fonts/spectral-700-latin-ext.woff2","/optcg-collection/fonts/spectral-700-latin.woff2","/optcg-collection/fonts/zen-old-mincho-700-latin-ext.woff2","/optcg-collection/fonts/zen-old-mincho-700-latin.woff2","/optcg-collection/icons/apple-touch-icon.png","/optcg-collection/icons/icon-192.png","/optcg-collection/icons/icon-512.png","/optcg-collection/icons/maskable-512.png","/optcg-collection/index.html","/optcg-collection/logo.svg","/optcg-collection/manifest.webmanifest"];
const APP_CACHE = `app-${VERSION}`;
const DATA_CACHE = 'catalog-data';
const IMAGE_CACHE = 'catalog-images';

self.addEventListener('install', (event) => {
  // From the server, not the browser's HTTP cache: that may still hold the previous version.
  event.waitUntil(caches.open(APP_CACHE).then((cache) => cache.addAll(APP_FILES.map((url) => new Request(url, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('app-') && k !== APP_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Network first, the stored copy when offline or slow (4 s). */
async function networkFirst(request) {
  const cache = await caches.open(DATA_CACHE);
  try {
    const response = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000)),
    ]);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const stored = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
    if (stored) return stored;
    throw error;
  }
}

/**
 * A picture: the stored copy, else the network, stored for next time. Pictures from another
 * site are fetched with CORS (the sites allow it) so the stored copy is a real one, not an
 * opaque response the browser counts as several MB.
 */
async function picture(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const stored = await cache.match(request.url, { ignoreSearch: true, ignoreVary: true });
  if (stored) return stored;
  const remote = new URL(request.url).origin !== self.location.origin;
  const response = await (remote ? fetch(request.url, { mode: 'cors', credentials: 'omit' }) : fetch(request));
  if (response.ok) await cache.put(request.url, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (IMAGES_URL && request.url.startsWith(IMAGES_URL)) {
    event.respondWith(picture(request));
    return;
  }
  if (request.url.startsWith(CATALOG_URL)) {
    if (/\/(images|thumbs)\//.test(request.url)) event.respondWith(picture(request));
    else event.respondWith(networkFirst(request));
    return;
  }
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Files to download (the Windows installer) are not part of the app: straight to the network.
  if (url.pathname.startsWith(`${BASE}download/`)) return;
  // Any page of the app is the app: the stored index.html.
  if (request.mode === 'navigate') {
    event.respondWith(caches.match(`${BASE}index.html`, { ignoreVary: true }).then((page) => page ?? fetch(request)));
    return;
  }
  event.respondWith(caches.match(request, { ignoreVary: true }).then((stored) => stored ?? fetch(request)));
});
