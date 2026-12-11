// Offline support. Network first (so updates show up straight away when
// online), falling back to the cached copy when offline or slow.
// Bump VERSION on each release so old caches are cleared.
const VERSION = '0.3.2';
const CACHE = `scorekeeper-${VERSION}`;
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/state.js',
  './js/sync.js',
  './js/qr.js',
  './js/wakelock.js',
  './vendor/qrcode.mjs',
  './vendor/jsQR.min.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-64.png',
];

// How long a page load waits for the network before using the cached copy.
const PAGE_TIMEOUT = 3000;

// Where each open page came from: 'network' or 'cache'. The page load decides,
// and all of that page's files then come from the same place. If each file
// raced the network separately, a slow connection just after a release could
// mix files from two versions, and mismatched ES modules stop the app loading.
const pageSource = new Map();
function remember(clientId, source) {
  if (!clientId) return;
  pageSource.delete(clientId);
  pageSource.set(clientId, source);
  while (pageSource.size > 50) pageSource.delete(pageSource.keys().next().value);
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      // 'reload' skips the browser's HTTP cache, so a release never stores stale copies.
      .then(c => c.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('scorekeeper-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(req.mode === 'navigate' ? loadPage(event) : loadFile(event));
});

async function fromNetwork(req, cache) {
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone()).catch(() => {});
  return res;
}

// The page itself: the network if it answers in time, otherwise the cache.
async function loadPage(event) {
  const req = event.request;
  const cache = await caches.open(CACHE);
  const network = fromNetwork(req, cache);
  network.catch(() => {});
  const timeout = new Promise(resolve => setTimeout(resolve, PAGE_TIMEOUT, null));
  let res = null;
  try { res = await Promise.race([network, timeout]); } catch { /* offline */ }
  if (res) { remember(event.resultingClientId, 'network'); return res; }
  const cached = await cache.match(req, { ignoreSearch: true }) || await cache.match('./index.html');
  if (cached) { remember(event.resultingClientId, 'cache'); return cached; }
  remember(event.resultingClientId, 'network');
  return network;
}

// A file the page asks for: from the same place the page came from. A page
// loaded from the network waits for the network (it was answering a moment
// ago) and only uses the cache if the request fails outright.
async function loadFile(event) {
  const req = event.request;
  const cache = await caches.open(CACHE);
  if (pageSource.get(event.clientId) === 'cache') {
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
  }
  try {
    return await fromNetwork(req, cache);
  } catch (err) {
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    throw err;
  }
}
