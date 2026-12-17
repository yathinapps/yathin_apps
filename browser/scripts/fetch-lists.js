// Fetch the protection lists at build time and bundle them into data/.
// data/ads.txt      : ad + tracker domains (StevenBlack unified hosts)
// data/security.txt : malware + phishing domains (URLhaus, malware-filter phishing, StevenBlack-style hosts)
// Each output is one lowercase domain per line. If a source fails, the build continues with what it got
// plus the small seed lists already in data/.
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const SOURCES = {
  ads: [
    'https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts'
  ],
  security: [
    'https://phishing.army/download/phishing_army_blocklist.txt',
    'https://malware-filter.gitlab.io/malware-filter/phishing-filter-hosts.txt',
    'https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-hosts.txt'
  ]
};

function parseHosts(text) {
  const out = new Set();
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/#.*/, '').trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    let host = parts.length > 1 && /^(0\.0\.0\.0|127\.0\.0\.1|::1?)$/.test(parts[0]) ? parts[1] : parts[0];
    host = (host || '').toLowerCase().replace(/^\|\||\^$/g, '');
    if (!host || host === 'localhost' || host === '0.0.0.0' || host.endsWith('.localdomain') || host === 'broadcasthost') continue;
    if (!/^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(host)) continue;
    out.add(host);
  }
  return out;
}

async function get(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 60000);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'CuePrism-build' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally { clearTimeout(t); }
}

(async () => {
  fs.mkdirSync(DATA, { recursive: true });
  const meta = { built: new Date().toISOString(), sources: {} };
  for (const [name, urls] of Object.entries(SOURCES)) {
    const set = new Set();
    const seed = path.join(DATA, `seed-${name}.txt`);
    if (fs.existsSync(seed)) for (const d of parseHosts(fs.readFileSync(seed, 'utf8'))) set.add(d);
    for (const u of urls) {
      try {
        const s = parseHosts(await get(u));
        for (const d of s) set.add(d);
        meta.sources[u] = s.size;
        console.log(`${name}: ${u} -> ${s.size}`);
      } catch (e) {
        meta.sources[u] = 'failed: ' + e.message;
        console.warn(`${name}: ${u} failed: ${e.message}`);
      }
    }
    fs.writeFileSync(path.join(DATA, `${name}.txt`), [...set].sort().join('\n') + '\n');
    meta[name] = set.size;
    console.log(`${name}: ${set.size} domains total`);
  }
  fs.writeFileSync(path.join(DATA, 'lists.json'), JSON.stringify(meta, null, 2));
})();
