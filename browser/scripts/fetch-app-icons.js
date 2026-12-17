// Build-time: fetch each Yathin Looops app's own icon (apple-touch-icon, then <link rel=icon>)
// into pages/apps/icons/. Apps without one fall back to a coloured letter tile at runtime.
const fs = require('fs');
const path = require('path');
const { BASE, APPS } = require('../src/apps');

const OUT = path.join(__dirname, '..', 'pages', 'apps', 'icons');
const EXT = { 'image/png': 'png', 'image/svg+xml': 'svg', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico', 'image/gif': 'gif' };

async function get(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': 'CuePrism-build' } });
    return r;
  } finally { clearTimeout(t); }
}

function findIcons(html, pageUrl) {
  const links = [];
  const re = /<link\b[^>]*>/gi;
  let m;
  while ((m = re.exec(html))) {
    const tag = m[0];
    const rel = (tag.match(/\brel\s*=\s*["']?([^"'>]+)/i) || [])[1] || '';
    const href = (tag.match(/\bhref\s*=\s*["']([^"']+)["']/i) || tag.match(/\bhref\s*=\s*([^\s>]+)/i) || [])[1];
    if (!href || !/icon/i.test(rel)) continue;
    const sizes = (tag.match(/\bsizes\s*=\s*["']?(\d+)/i) || [])[1];
    let score = /apple-touch-icon/i.test(rel) ? 1000 : 100;
    score += sizes ? Math.min(+sizes, 512) : 0;
    if (/\.svg/i.test(href)) score += 300;
    if (/^data:/i.test(href)) continue;
    try { links.push({ url: new URL(href, pageUrl).href, score }); } catch (e) {}
  }
  return links.sort((a, b) => b.score - a.score);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const index = {};
  for (const app of APPS) {
    if (app.glyph) continue; // e.g. Destin uses the map-pin glyph
    const page = BASE + app.path;
    try {
      const r = await get(page);
      if (!r.ok) throw new Error('page HTTP ' + r.status);
      const html = await r.text();
      const cands = findIcons(html, r.url || page);
      for (const c of cands) {
        try {
          const ir = await get(c.url);
          const type = (ir.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          const ext = EXT[type] || (c.url.match(/\.(png|svg|jpe?g|webp|ico|gif)(\?|$)/i) || [])[1];
          if (!ir.ok || !ext) continue;
          const buf = Buffer.from(await ir.arrayBuffer());
          if (buf.length < 100 || buf.length > 1500000) continue;
          const file = `${app.id}.${ext.replace('jpeg', 'jpg')}`;
          fs.writeFileSync(path.join(OUT, file), buf);
          index[app.id] = file;
          console.log(`${app.name}: ${c.url} -> ${file}`);
          break;
        } catch (e) {}
      }
      if (!index[app.id]) console.log(`${app.name}: no icon link, using letter tile`);
    } catch (e) {
      console.log(`${app.name}: ${e.message}, using letter tile`);
    }
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 2));
  console.log(`icons: ${Object.keys(index).length}/${APPS.length}`);
})();
