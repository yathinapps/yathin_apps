/* Yathin AI Voice service worker: works offline for the app shell (alarms, timers and on-device skills),
   always tries the network first so updates show up, and never caches Yathin AI answers. */
const CACHE = "yathin-voice-v1";
const SHELL = ["./", "index.html", "voice.js?v=1", "manifest.webmanifest", "icon-192.png", "icon-512.png", "../yai-signin.js?v=1", "../yathinai_icon.png?v=3"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => { })); self.skipWaiting() });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("yathin-voice-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())) });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;   // Yathin AI, Google sign-in, weather: straight to the network
  e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(k => k.put(r, c)) } return res })
    .catch(() => caches.match(r, { ignoreSearch: r.mode === "navigate" }).then(m => m || (r.mode === "navigate" ? caches.match("index.html") : Response.error()))));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => { const c = cs.find(x => x.url.includes("/yathinai/voice/")); return c ? c.focus() : self.clients.openWindow("/yathinai/voice/") }));
});
