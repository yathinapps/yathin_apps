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
console.log(bad ? `${bad} problem(s) in ${n} files` : `ok: ${n} files checked`);
process.exit(bad ? 1 : 0);
