/* Yathin Robot Studio service worker: the Studio (blocks, simulator, Python) works offline once opened.
   Network first so updates show up; Yathin AI, Google sign-in and robots on your network are never cached. */
const CACHE = "yathin-robot-studio-v1";
const SHELL = ["./", "index.html", "studio.js?v=1", "manifest.webmanifest", "icon-192.png", "icon-512.png",
  "blockly/blockly_compressed.js", "blockly/blocks_compressed.js", "blockly/javascript_compressed.js", "blockly/python_compressed.js", "blockly/en.js",
  "blockly/media/sprites.png", "blockly/media/sprites.svg", "blockly/media/click.mp3", "blockly/media/delete.mp3", "blockly/media/disconnect.mp3",
  "blockly/media/dropdown-arrow.svg", "blockly/media/delete-icon.svg", "blockly/media/foldout-icon.svg", "blockly/media/resize-handle.svg", "blockly/media/1x1.gif",
  "blockly/media/handopen.cur", "blockly/media/handclosed.cur", "blockly/media/handdelete.cur",
  "../../yai-signin.js?v=1"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => { }))))); self.skipWaiting() });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("yathin-robot-studio-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())) });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(k => k.put(r, c)) } return res })
    .catch(() => caches.match(r, { ignoreSearch: r.mode === "navigate" }).then(m => m || (r.mode === "navigate" ? caches.match("index.html") : Response.error()))));
});
