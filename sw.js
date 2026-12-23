/* PowerStock launcher service worker
   - Opens instantly: the launcher files are served from the phone's cache.
   - Updates quietly: each open also fetches the files in the background; when
     something changed, the launcher offers "Update ready" and the next open uses it.
   The PowerStock app itself (Google Apps Script) is never cached here, so it is
   always the latest deployed version. */
var CACHE = 'powerstock-launcher-v1';
var FLAG_URL = new URL('__update-flag', self.registration.scope).href;
var PRECACHE = [
  './', 'index.html', 'config.js', 'manifest.webmanifest', 'html5-qrcode.min.js',
  'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE)
      .then(function (c) { return c.addAll(PRECACHE.map(function (u) { return new Request(u, { cache: 'reload' }); })); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) { return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); })
      .then(function () { return self.clients.claim(); })
  );
});

function tellPages(msg) {
  return self.clients.matchAll({ type: 'window' }).then(function (list) {
    list.forEach(function (c) { c.postMessage(msg); });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;

  e.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(req, { ignoreSearch: true }).then(function (cached) {
      var update = fetch(new Request(req.url, { cache: 'no-cache' })).then(function (res) {
        if (res && res.ok) {
          var changed = cached && (res.headers.get('etag') || res.headers.get('last-modified')) &&
            ((res.headers.get('etag') || res.headers.get('last-modified')) !==
             (cached.headers.get('etag') || cached.headers.get('last-modified')));
          return cache.put(req, res.clone()).then(function () {
            if (!changed) return;
            // Remember it too: the page that triggered this check may not be listening yet.
            return cache.put(FLAG_URL, new Response(String(Date.now())))
              .then(function () { return tellPages({ type: 'POWERSTOCK_UPDATE_READY' }); });
          }).then(function () { return res; });
        }
        return res;
      }).catch(function () { return null; });

      if (cached) { e.waitUntil(update); return cached; }
      return update.then(function (res) { return res || Response.error(); });
    });
  }));
});
