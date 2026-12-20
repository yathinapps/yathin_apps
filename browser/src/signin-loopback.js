// One-shot loopback receiver for "Sign in with Google" in the user's real browser (RFC 8252, section 7.3).
// Google refuses sign-in inside embedded Electron windows ("This browser or app may not be secure"), so Prism
// opens https://yathinlooops.pages.dev/yathinai/prism-signin?port=PORT&state=STATE in the system browser.
// That page renders Google's button and, on success, navigates (top-level GET, no fetch) to
// http://127.0.0.1:PORT/cb?state=STATE&cred=GOOGLE_ID_TOKEN. This server checks state, hands the credential
// to onCredential (the account module's finish()), answers with a small branded page and then closes.
// Plain Node only (no Electron), so scripts/test-signin.js can test it headless.
const http = require('http');
const crypto = require('crypto');

const TIMEOUT_MS = 5 * 60 * 1000;

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function page(ok, text) {
  const title = ok ? "You're signed in to Prism" : "Sign-in didn't finish";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>${esc(title)}</title><style>
html,body{margin:0;height:100%;font:15px/1.5 system-ui,"Segoe UI",Roboto,sans-serif;background:#fdfbff;color:#1c1b22}
@media(prefers-color-scheme:dark){html,body{background:#131318;color:#e6e1f0}.card{background:#1f1f27!important}}
body{display:grid;place-items:center}.card{background:#fff;border-radius:28px;padding:34px 30px;width:min(400px,88vw);text-align:center;box-shadow:0 6px 30px rgba(60,40,140,.14)}
.bar{height:5px;width:120px;margin:0 auto 18px;border-radius:3px;background:linear-gradient(90deg,#ff3b30,#ff9500,#ffd60a,#34c759,#0ab4ff,#5856d6,#af52de)}
h1{font-size:22px;margin:0 0 8px}p{margin:0;color:${ok ? '#6b6780' : '#b3261e'};font-size:14px}
</style></head><body><div class="card"><div class="bar"></div><h1>${esc(title)}</h1><p>${esc(text)}</p></div>
<script>history.replaceState(null,'','/done')</script></body></html>`;
}

// start({ onCredential(cred) -> Promise, timeoutMs, onDone(result) }) -> Promise<{ port, state, result, cancel }>
// result: Promise resolving to { ok:true, value } | { ok:false, reason:'timeout'|'cancelled'|'error', error }
function start(opts = {}) {
  const onCredential = opts.onCredential;
  const timeoutMs = opts.timeoutMs || TIMEOUT_MS;
  const state = crypto.randomBytes(24).toString('hex');
  let settled = false, busy = false, resolveResult, timer;
  const result = new Promise(r => { resolveResult = r; });
  const server = http.createServer(async (req, res) => {
    const send = (code, html) => {
      res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', Connection: 'close' });
      res.end(html);
    };
    let u;
    try { u = new URL(req.url, 'http://127.0.0.1'); } catch (e) { return send(400, page(false, 'Bad request.')); }
    if (req.method !== 'GET' || u.pathname !== '/cb') return send(404, page(false, 'Not found.'));
    const st = u.searchParams.get('state') || '';
    const cred = u.searchParams.get('cred') || '';
    const err = u.searchParams.get('error') || '';
    const a = Buffer.from(st), b = Buffer.from(state);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return send(403, page(false, 'This sign-in link is out of date. Go back to Prism and click Sign in again.'));
    if (settled) return send(410, page(false, 'This sign-in already finished. You can close this tab.'));
    if (err) { finish({ ok: false, reason: 'error', error: err.slice(0, 200) }); return send(400, page(false, 'Sign-in was cancelled in the browser. Go back to Prism to try again.')); }
    if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(cred) || cred.length > 8192) return send(400, page(false, "Google didn't send a valid sign-in. Go back to Prism and try again."));
    if (busy) return send(409, page(false, 'Already signing you in. Check Prism.'));
    busy = true;
    try {
      const value = onCredential ? await onCredential(cred) : cred;
      send(200, page(true, 'You can close this tab.'));
      finish({ ok: true, value });
    } catch (e) {
      busy = false; // the page may retry with a fresh credential until the timeout
      send(400, page(false, (e && e.message) || "Sign-in didn't work. Please try again."));
    }
  });
  function finish(r) {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    // let the answer reach the browser, then stop listening
    setTimeout(() => { server.close(); if (server.closeAllConnections) server.closeAllConnections(); }, 50);
    resolveResult(r);
    if (opts.onDone) try { opts.onDone(r); } catch (e) {}
  }
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      timer = setTimeout(() => finish({ ok: false, reason: 'timeout' }), timeoutMs);
      resolve({ port: server.address().port, state, result, cancel: () => finish({ ok: false, reason: 'cancelled' }), server });
    });
  });
}

module.exports = { start, TIMEOUT_MS };
