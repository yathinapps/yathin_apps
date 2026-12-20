// Yathin AI account for Cue Prism: "Sign in with Google", the same account system as
// https://yathinlooops.pages.dev/yathinai/ (Google ID token -> 30-day Yathin AI session, worker mode "auth").
// Google refuses sign-in inside embedded Electron windows ("This browser or app may not be secure"), so sign-in
// happens in the user's real default browser (RFC 8252 loopback pattern): Prism starts a one-shot server on
// 127.0.0.1 (src/signin-loopback.js), opens yathinai/prism-signin on yathinlooops.pages.dev (the origin the
// Google client id allows) with the port and a random state, and that page hands the Google credential back
// to the loopback server only. The session exchange happens here in the main process and the session token
// never reaches a web page. Without an account Prism runs in guest mode.
const { BrowserWindow, shell, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const loopback = require('./signin-loopback');

const BRAIN = 'https://yathin-ai.yathinlooops.workers.dev';
const GCID = '148201480683-9894qd6i7mjoqmrujbvq50k0pekqtafs.apps.googleusercontent.com';
const SIGNIN_PAGE = 'https://yathinlooops.pages.dev/yathinai/prism-signin';

let file = null;
let acct = null;           // { email, name, pic, token, exp, kid }
let onChange = () => {};
let ua = null;
let pending = null;        // { win, done, cancel, url } while waiting for the browser

function init(dir, opts = {}) {
  file = path.join(dir, 'account.json');
  onChange = opts.onChange || onChange;
  ua = opts.userAgent || null;
  try {
    const raw = fs.readFileSync(file);
    let txt;
    const j = JSON.parse(raw.toString('utf8'));
    if (j.enc && safeStorage.isEncryptionAvailable()) txt = safeStorage.decryptString(Buffer.from(j.enc, 'base64'));
    else txt = j.plain ? JSON.stringify(j.plain) : null;
    acct = txt ? JSON.parse(txt) : null;
    if (acct && !(acct.exp > Date.now() && acct.token && acct.email)) acct = null;
  } catch (e) { acct = null; }
}

function save() {
  if (!file) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (!acct) { fs.rmSync(file, { force: true }); return; }
    const txt = JSON.stringify(acct);
    const out = safeStorage.isEncryptionAvailable() ? { enc: safeStorage.encryptString(txt).toString('base64') } : { plain: acct };
    fs.writeFileSync(file + '.tmp', JSON.stringify(out));
    fs.renameSync(file + '.tmp', file);
  } catch (e) { console.error('account save failed', e.message); }
}

// What pages may see: never the token.
function info() {
  if (!acct || !(acct.exp > Date.now())) return { signedIn: false };
  return { signedIn: true, email: acct.email, name: acct.name || acct.email.split('@')[0], pic: acct.pic || null, kid: acct.kid === 1 ? true : acct.kid === 0 ? false : null };
}
function signedIn() { return info().signedIn; }
function token() { return signedIn() ? acct.token : null; }
// Kid-safe unless the account told Yathin AI it's a grown-up (an unanswered age question counts as kid-safe).
function kidSafe() { return !signedIn() || acct.kid !== 0; }

async function post(body) {
  const r = await fetch(BRAIN, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(body) });
  let j = {};
  try { j = await r.json(); } catch (e) {}
  j._status = r.status;
  return j;
}

function decodeJwt(cred) {
  try { return JSON.parse(Buffer.from(cred.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')); } catch (e) { return {}; }
}

async function finish(credential) {
  const g = decodeJwt(credential);
  const a = await post({ v: 2, mode: 'auth', credential });
  if (!a.ok || !a.session) throw new Error(a.error === 'auth_off' ? 'Yathin AI sign-in is turned off right now.' : "Google sign-in didn't work. Please try again.");
  const email = String(a.email || g.email || '').toLowerCase();
  acct = { email, name: g.given_name || g.name || email.split('@')[0], pic: g.picture || null, token: a.session, exp: Date.now() + (a.days || 30) * 864e5 - 36e5, kid: null };
  try { const age = await post({ mode: 'age', auth: a.session }); if (age.kid === 0 || age.kid === 1) acct.kid = age.kid; } catch (e) {}
  save();
  onChange(info());
  return info();
}

// The small "Finish signing in in your browser" window shown while Prism waits. A local data: page with no
// preload; its two buttons only change document.title, which the main process watches.
const WAIT_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Sign in to Prism</title><style>
html,body{margin:0;height:100%;font:14px/1.5 system-ui,"Segoe UI",Roboto,sans-serif;background:#fdfbff;color:#1c1b22;user-select:none}
@media(prefers-color-scheme:dark){html,body{background:#131318;color:#e6e1f0}button.l{color:#a8c7fa!important}}
body{display:grid;place-items:center;text-align:center}main{padding:22px 26px}
.bar{height:5px;width:110px;margin:0 auto 16px;border-radius:3px;background:linear-gradient(90deg,#ff3b30,#ff9500,#ffd60a,#34c759,#0ab4ff,#5856d6,#af52de)}
h1{font-size:18px;margin:0 0 6px}p{margin:0 0 18px;color:#6b6780;font-size:13px}
.spin{width:22px;height:22px;margin:0 auto 14px;border:3px solid #d9d4ee;border-top-color:#5856d6;border-radius:50%;animation:s 1s linear infinite}@keyframes s{to{transform:rotate(1turn)}}
button{font:inherit;border:0;border-radius:999px;padding:8px 18px;cursor:pointer;margin:0 4px}
button.c{background:#e8e3f7;color:#1c1b22}button.l{background:none;color:#0b57d0}
</style></head><body><main><div class="bar"></div><div class="spin"></div><h1>Finish signing in in your browser</h1>
<p>We opened a Google sign-in page in your web browser. Come back here when it says you're signed in.</p>
<button class="l" onclick="document.title='prism:reopen:'+Date.now()">Open the page again</button>
<button class="c" onclick="document.title='prism:cancel:'+Date.now()">Cancel</button></main></body></html>`;

function focusWin(w) {
  if (!w || w.isDestroyed()) return;
  if (w.isMinimized()) w.restore();
  w.show(); w.focus();
}

// Signs in through the system browser. Resolves with info() once signed in, or { signedIn:false, cancelled:true }.
let starting = null;
function signIn(parent, opts = {}) {
  if (pending) { focusWin(pending.win); return pending.done; }
  if (!starting) starting = startSignIn(parent, opts).finally(() => { starting = null; });
  return starting.then(() => pending ? pending.done : Object.assign(info(), { cancelled: !signedIn() }));
}
async function startSignIn(parent, opts) {
  const open = u => { try { return (opts.open || (x => shell.openExternal(x)))(u); } catch (e) { return null; } };  // smoke tests pass a stub
  const lb = await loopback.start({ onCredential: finish });
  const url = SIGNIN_PAGE + '?port=' + lb.port + '&state=' + lb.state;
  const win = new BrowserWindow({
    width: 420, height: 300, parent: parent || undefined, title: 'Sign in to Prism', autoHideMenuBar: true,
    resizable: false, minimizable: false, maximizable: false, show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, javascript: true }
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  // The buttons signal by setting document.title (hash changes on a data: page don't reach the main process).
  win.on('page-title-updated', (e, t) => {
    e.preventDefault();
    if (/^prism:reopen:/.test(t)) Promise.resolve(open(url)).catch(() => {});
    else if (/^prism:cancel:/.test(t)) lb.cancel();
  });
  win.once('ready-to-show', () => win.show());
  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(WAIT_HTML)).catch(() => {});
  win.on('closed', () => lb.cancel());
  const done = lb.result.then(r => {
    pending = null;
    if (!win.isDestroyed()) win.destroy();
    focusWin(parent);
    if (r.ok) return r.value;
    return Object.assign(info(), { cancelled: !signedIn(), reason: r.reason });
  });
  pending = { win, done, url, cancel: lb.cancel, port: lb.port };
  Promise.resolve(open(url)).catch(() => {});
}

// Smoke tests only: the waiting window and loopback port while a sign-in is pending.
function pendingSignIn() { return pending ? { win: pending.win, port: pending.port, url: pending.url } : null; }

function signOut() {
  acct = null;
  save();
  onChange(info());
  return info();
}

// Headless smoke tests only: pretend a signed-in grown-up account (never saved to disk).
function smokeAccount(a) { acct = a ? Object.assign({ token: 'smoke', exp: Date.now() + 36e5 }, a) : null; onChange(info()); }

module.exports = { init, info, signedIn, token, kidSafe, signIn, signOut, smokeAccount, pendingSignIn, post, BRAIN };
