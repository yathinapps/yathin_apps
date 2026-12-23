/* Smart Canvas: works offline after the first visit (AI and web searches still need the internet) */
const C="smartcanvas-v2";const F=['./','index.html','canvas.js?v=3','canvas.css?v=3','hark.js','hark.css','hark-hero.css','smartcanvas_icon.png','icon-192.png','smartcanvas_hero.jpg','../maker/templates-more.js','../maker/websearch.js?v=1'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(F)).catch(()=>{}));});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('smartcanvas-')&&n!==C).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
e.respondWith(fetch(e.request).then(r=>{if(r.ok){const x=r.clone();caches.open(C).then(c=>c.put(e.request,x));}return r;}).catch(()=>caches.match(e.request).then(m=>m||caches.match(e.request,{ignoreSearch:true}))));});
