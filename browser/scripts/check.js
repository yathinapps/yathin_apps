// Quick lint: syntax-check every JS file and inline <script> in the pages, and validate JSON.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
let bad = 0, n = 0;
function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) { if (!['node_modules', 'dist', 'shots', 'icons', 'data'].includes(f.name)) walk(p); continue; }
    try {
      if (f.name.endsWith('.js')) { n++; new vm.Script(fs.readFileSync(p, 'utf8'), { filename: p }); }
      else if (f.name.endsWith('.json') && !p.includes('package-lock')) { n++; JSON.parse(fs.readFileSync(p, 'utf8')); }
      else if (f.name.endsWith('.html')) {
        const html = fs.readFileSync(p, 'utf8');
        const re = /<script>([\s\S]*?)<\/script>/g; let m, i = 0;
        while ((m = re.exec(html))) { n++; new vm.Script(m[1], { filename: `${p}#script${i++}` }); }
      }
    } catch (e) { bad++; console.error('✗', p, e.message); }
  }
}
walk(root);
// Scam Guard must not flag the web apps Yathin OS opens (Microsoft's *.cloud.microsoft, live.com, clipchamp.com)
// and must still catch typosquats.
try {
  const prot = require(path.join(root, 'src', 'protection.js'));
  for (const h of ['word.cloud.microsoft', 'excel.cloud.microsoft', 'powerpoint.cloud.microsoft', 'onenote.cloud.microsoft',
                   'outlook.live.com', 'to-do.live.com', 'app.clipchamp.com', 'teams.live.com', 'drive.google.com']) {
    const r = prot.lookalike(h);
    if (r) { bad++; console.error('✗ Scam Guard false positive:', h, r); }
  }
  for (const h of ['paypa1.com', 'icl0ud.com', 'paypal.com.evil.net', 'microsoft-login-verify.xyz']) {
    if (!prot.lookalike(h)) { bad++; console.error('✗ Scam Guard missed:', h); }
  }
} catch (e) { bad++; console.error('✗ protection checks', e.message); }
console.log(bad ? `${bad} problem(s) in ${n} files` : `ok: ${n} files checked`);
process.exit(bad ? 1 : 0);
