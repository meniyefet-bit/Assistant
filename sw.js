var CACHE = 'assistant-v1';
var SHARE_CACHE = 'share-v1';
var FILES = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); })
    .then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== SHARE_CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// שיתוף מאפליקציה אחרת (Share): תמונות נשמרות זמנית ב-cache, והדף נפתח עם הפרטים
function handleShare(req) {
  var home = new URL('./index.html', self.registration.scope);
  return req.formData().then(function (fd) {
    var files = fd.getAll('media').filter(function (f) { return f && f.type && f.type.indexOf('image/') === 0; });
    return caches.open(SHARE_CACHE).then(function (cache) {
      return cache.keys().then(function (old) {
        return Promise.all(old.map(function (k) { return cache.delete(k); }));
      }).then(function () {
        return Promise.all(files.map(function (f, i) {
          return cache.put(new Request(new URL('./shared-' + i, self.registration.scope).href),
            new Response(f, { headers: { 'Content-Type': f.type } }));
        }));
      });
    }).then(function () {
      if (files.length) home.searchParams.set('sharedfiles', String(files.length));
      ['title', 'text', 'url'].forEach(function (k) {
        var v = fd.get(k);
        if (typeof v === 'string' && v) home.searchParams.set(k, v.substring(0, 2000));
      });
      return Response.redirect(home.href, 303);
    });
  }).catch(function () {
    return Response.redirect(home.href, 303);
  });
}

// Cache first (so the app opens even without network), refresh in background.
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method === 'POST' && u.origin === self.location.origin && /\/share-target$/.test(u.pathname)) {
    e.respondWith(handleShare(e.request));
    return;
  }
  if (e.request.method !== 'GET') return;
  if (u.origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
    var net = fetch(e.request).then(function (r) {
      if (r && r.ok) {
        var copy = r.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      }
      return r;
    }).catch(function () { return hit; });
    return hit || net;
  }));
});
