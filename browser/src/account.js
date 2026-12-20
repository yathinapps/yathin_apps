// Yathin AI account for Cue Prism: "Sign in with Google", the same account system as
// https://yathinlooops.pages.dev/yathinai/ (Google ID token -> 30-day Yathin AI session, worker mode "auth").
// Sign-in runs in a small popup window on the yathinlooops.pages.dev origin (the origin the Google client id
// allows), so Google's own button works. The popup only hands the Google credential back; the session
// exchange happens here in the main process and the session token never reaches a web page.
// Without an account Prism runs in guest mode.
const { BrowserWindow, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

const BRAIN = 'https://yathin-ai.yathinlooops.workers.dev';
const GCID = '148201480683-9894qd6i7mjoqmrujbvq50k0pekqtafs.apps.googleusercontent.com';
const HOST_PAGE = 'https://yathinlooops.pages.dev/yathinai/privacy';
const PARTITION = 'persist:yathin-ai-signin';

let file = null;
let acct = null;           // { email, name, pic, token, exp, kid }
let onChange = () => {};
let ua = null;
let popup = null;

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

// The sign-in page: drawn into a real page of yathinlooops.pages.dev so Google accepts the origin.
const PAGE_JS = `(() => {
  if (window.__prismSigninPage) return; window.__prismSigninPage = 1;
  document.title = 'Sign in to Prism';
  document.head.innerHTML = '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in to Prism</title>';
  const css = document.createElement('style');
  css.textContent = 'html,body{margin:0;height:100%;font:15px/1.5 system-ui,Segoe UI,Roboto,sans-serif;background:#fdfbff;color:#1c1b22}@media(prefers-color-scheme:dark){html,body{background:#131318;color:#e6e1f0}.card{background:#1f1f27!important}}body{display:grid;place-items:center}.card{background:#fff;border-radius:28px;padding:34px 30px;width:min(380px,88vw);text-align:center;box-shadow:0 6px 30px rgba(60,40,140,.14)}.bar{height:5px;width:120px;margin:0 auto 18px;border-radius:3px;background:linear-gradient(90deg,#ff3b30,#ff9500,#ffd60a,#34c759,#0ab4ff,#5856d6,#af52de)}h1{font-size:22px;margin:0 0 6px}p{margin:0 0 22px;color:#6b6780;font-size:14px}#gbtn{display:flex;justify-content:center;min-height:44px}#msg{margin-top:16px;font-size:13px;color:#b3261e;min-height:18px}small{display:block;margin-top:18px;color:#8b869c;font-size:12px}';
  document.head.appendChild(css);
  document.body.innerHTML = '<div class="card"><div class="bar"></div><h1>Sign in to Prism</h1><p>Use your Google account for Yathin AI. Your wallpaper and settings are saved to it.</p><div id="gbtn">Loading Google…</div><div id="msg"></div><small>Same account as Yathin AI on yathinlooops.pages.dev</small></div>';
  const s = document.createElement('script');
  s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
  s.onerror = () => { document.getElementById('msg').textContent = "Couldn't reach Google. Check your connection."; };
  s.onload = () => {
    const el = document.getElementById('gbtn'); el.textContent = '';
    google.accounts.id.initialize({ client_id: ${JSON.stringify(GCID)}, ux_mode: 'popup', use_fedcm_for_button: false,
      callback: r => { if (r && r.credential) { window.__prismCred = r.credential; document.getElementById('msg').style.color = '#188038'; document.getElementById('msg').textContent = 'Signing you in…'; } } });
    google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', width: 280 });
  };
  document.head.appendChild(s);
})()`;

// Opens the sign-in popup. Resolves with info() once signed in, or { signedIn:false, cancelled:true }.
function signIn(parent) {
  if (popup && !popup.isDestroyed()) { popup.focus(); return popup.__done; }
  const win = new BrowserWindow({
    width: 460, height: 620, parent: parent || undefined, title: 'Sign in to Prism', autoHideMenuBar: true, show: false,
    webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, nodeIntegration: false }
  });
  popup = win;
  win.setMenuBarVisibility(false);
  if (ua) win.webContents.session.setUserAgent(ua);
  // Google's account chooser opens as a child popup of the page.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/accounts\.google\.com\//.test(url)) return { action: 'allow', overrideBrowserWindowOptions: { parent: win, width: 500, height: 640, autoHideMenuBar: true, webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true } } };
    return { action: 'deny' };
  });
  const inject = () => { if (!win.isDestroyed() && /^https:\/\/yathinlooops\.pages\.dev\//.test(win.webContents.getURL())) win.webContents.executeJavaScript(PAGE_JS).catch(() => {}); };
  win.webContents.on('dom-ready', inject);
  win.once('ready-to-show', () => win.show());
  win.loadURL(HOST_PAGE).catch(() => {});
  win.__done = new Promise(resolve => {
    let busy = false;
    const timer = setInterval(async () => {
      if (win.isDestroyed() || busy) return;
      let cred = null;
      try { cred = await win.webContents.executeJavaScript('window.__prismCred || null'); } catch (e) {}
      if (!cred) return;
      busy = true;
      try {
        const r = await finish(cred);
        clearInterval(timer);
        if (!win.isDestroyed()) win.close();
        resolve(r);
      } catch (e) {
        busy = false;
        win.webContents.executeJavaScript(`window.__prismCred = null; document.getElementById('msg').style.color = '#b3261e'; document.getElementById('msg').textContent = ${JSON.stringify(e.message)};`).catch(() => {});
      }
    }, 500);
    win.on('closed', () => { clearInterval(timer); popup = null; resolve(Object.assign(info(), { cancelled: !signedIn() })); });
  });
  return win.__done;
}

function signOut() {
  acct = null;
  save();
  onChange(info());
  return info();
}

// Headless smoke tests only: pretend a signed-in grown-up account (never saved to disk).
function smokeAccount(a) { acct = a ? Object.assign({ token: 'smoke', exp: Date.now() + 36e5 }, a) : null; onChange(info()); }

module.exports = { init, info, signedIn, token, kidSafe, signIn, signOut, smokeAccount, post, BRAIN };
