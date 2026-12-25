/* Yathin AI service worker (makes /yathinai/ installable as an app; made by Yathin Pedamallu, Yathin Looops).
   Network first, always: the newest page loads whenever there is internet, and the last copy only opens offline.
   It touches only this site's own GET requests under /yathinai/. API calls never go through it: the Yathin AI
   brain, sign-in and model downloads are on other addresses or use POST, so the browser handles them directly. */
var C = "yai-pwa-v1";
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf("yai-pwa-") === 0 && k !== C; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var r = e.request;
  if (r.method !== "GET") return;
  var u = new URL(r.url);
  if (u.origin !== location.origin || u.pathname.indexOf("/yathinai/") !== 0) return;
  if (/^\/yathinai\/(api|app-signin|prism-signin)/.test(u.pathname)) return;
  var nav = r.mode === "navigate";
  if (!nav && (u.search || !/\.(png|webp|jpg|ttf|js|webmanifest)$/.test(u.pathname))) return;
  var key = nav ? u.pathname : r.url;
  e.respondWith(fetch(r).then(function (res) {
    if (res.ok && res.type === "basic") { var cp = res.clone(); caches.open(C).then(function (c) { c.put(key, cp); }); }
    return res;
  }).catch(function () {
    return caches.match(key).then(function (m) {
      if (m) return m;
      if (!nav) return Response.error();
      return caches.match("/yathinai/").then(function (h) { return h || Response.error(); });
    });
  }));
});
