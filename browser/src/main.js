// Prism (Cue Prism) main process.
// Prism by Cue · Cue Prism · by Yathin Looops · Created by Yathin Pedamallu
const { app, BrowserWindow, WebContentsView, ipcMain, session, protocol, Menu, nativeTheme, shell, clipboard, nativeImage, webContents } = require('electron');
const path = require('path');
const fs = require('fs');
const { JsonStore } = require('./store');
const { BookmarkTree } = require('./bookmarks');
const protection = require('./protection');
const ai = require('./ai');
const { APPS, BASE } = require('./apps');
const updater = require('./updater');
const account = require('./account');
const wallpaper = require('./wallpaper');

const SHORT = 'Prism';
const FULL = 'Cue Prism';
const ROOT = path.join(__dirname, '..');
const IS_MAC = process.platform === 'darwin';
const NEWTAB = 'cueprism://newtab/';
const SCHEME = 'cueprism';

const smokeArg = process.argv.find(a => a.startsWith('--smoke'));
const SMOKE = smokeArg ? path.resolve(smokeArg.includes('=') ? smokeArg.split('=')[1] : 'shots') : null;
if (SMOKE) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('force-device-scale-factor', '1');
}

// Plain Chrome user agent: no Electron/x or CuePrism/x tokens, so sites treat Prism like Chrome.
function chromeUA() {
  const major = String(process.versions.chrome || '130').split('.')[0];
  const plat = process.platform === 'win32' ? 'Windows NT 10.0; Win64; x64'
    : process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : 'X11; Linux x86_64';
  return `Mozilla/5.0 (${plat}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}
const CHROME_UA = chromeUA();
app.userAgentFallback = CHROME_UA;

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
]);

// ---------- persistent data (per-user app data folder) ----------
let settings, bookmarks, history, downloadsStore;
const SEARCH = {
  google: { name: 'Google', url: 'https://www.google.com/search?q=' },
  duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  bing: { name: 'Bing', url: 'https://www.bing.com/search?q=' },
  brave: { name: 'Brave', url: 'https://search.brave.com/search?q=' }
};
const DEFAULT_ENGINE = 'google';
function engine() { return SEARCH[settings && settings.data.searchEngine] || SEARCH[DEFAULT_ENGINE]; }
// Bumped when a one-time settings migration is needed. v2: Google becomes the default (was DuckDuckGo).
const SETTINGS_VERSION = 2;
// Search-engine result pages never count as "top sites".
function isSearchPage(url) {
  let u;
  try { u = new URL(url); } catch (e) { return false; }
  const h = u.hostname.toLowerCase().replace(/^www\./, '');
  if (h === 'duckduckgo.com' || h.endsWith('.duckduckgo.com')) return true;
  if (h === 'search.brave.com') return true;
  if ((h === 'bing.com' || h.endsWith('.bing.com')) && u.pathname.startsWith('/search')) return true;
  if (/^(.+\.)?google\.[a-z.]+$/.test(h) && (u.pathname.startsWith('/search') || u.pathname === '/url' || u.searchParams.has('q'))) return true;
  return false;
}
const DEFAULT_SETTINGS = {
  searchEngine: DEFAULT_ENGINE,
  homePage: NEWTAB,
  theme: 'system',
  adBlock: true,
  scamGuard: true,
  httpsUpgrade: true,
  showBookmarksBar: true,
  guestNoteHidden: false
};

function initStores() {
  const dir = app.getPath('userData');
  settings = new JsonStore(dir, 'settings', DEFAULT_SETTINGS);
  bookmarks = new BookmarkTree(dir); // migrates the old flat bookmarks.json into the bar root once
  history = new JsonStore(dir, 'history', []);
  downloadsStore = new JsonStore(dir, 'downloads', []);
  migrateSettings();
  account.init(dir, { userAgent: CHROME_UA, onChange: accountChanged });
  wallpaper.init(dir, settings, { onChange: wp => broadcastPages('wallpaper', wp) });
  if (SMOKE) { // smoke runs start from a clean, predictable state
    settings.data = Object.assign({}, DEFAULT_SETTINGS);
    bookmarks.reset();
    bookmarks.add({ url: BASE, title: 'Yathin Looops' });
    bookmarks.add({ url: BASE + 'yathinai/', title: 'Yathin AI' });
    bookmarks.add({ url: BASE + 'games/', title: 'Game Center' });
  }
}

function migrateSettings() {
  const d = settings.data;
  if ((d.settingsVersion | 0) >= SETTINGS_VERSION) return;
  // One time only: users still on the old DuckDuckGo default move to Google. A later choice in Settings sticks.
  if (!d.searchEngine || d.searchEngine === 'duckduckgo' || !SEARCH[d.searchEngine]) d.searchEngine = DEFAULT_ENGINE;
  // Purge search-result pages that crept into top sites.
  const before = history.data.length;
  history.data = history.data.filter(h => !isSearchPage(h.url));
  if (history.data.length !== before) history.save();
  d.settingsVersion = SETTINGS_VERSION;
  settings.save();
}

// ---------- helpers ----------
function looksLikeUrl(t) {
  if (/^(https?|file|cueprism|about|view-source|data):/i.test(t)) return true;
  if (/\s/.test(t)) return false;
  if (/^localhost(:\d+)?(\/|$)/i.test(t)) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(t)) return true;
  if (/^\[[0-9a-f:]+\](:\d+)?/i.test(t)) return true;
  return /^[^\s/]+\.[a-z]{2,}(:\d+)?(\/.*)?$/i.test(t) || /^[^\s/]+\.xn--[a-z0-9-]+(\/.*)?$/i.test(t);
}
function resolveInput(text) {
  const t = String(text || '').trim();
  if (!t) return null;
  if (looksLikeUrl(t)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^localhost:/i.test(t) && !/^[^\s/]+\.[a-z]{2,}:\d+/i.test(t)) return t;
    return (/^(localhost|\d{1,3}(\.\d{1,3}){3}|\[)/i.test(t) ? 'http://' : 'https://') + t;
  }
  const eng = engine();
  return eng.url + encodeURIComponent(t);
}
function displayUrl(u) {
  if (!u || u.startsWith(NEWTAB) || u === 'about:blank') return '';
  if (u.startsWith('cueprism://warning')) {
    try { return new URL(u).searchParams.get('u') || u; } catch (e) { return u; }
  }
  return u;
}
function isInternal(u) { return typeof u === 'string' && u.startsWith(SCHEME + '://'); }
function senderIsInternal(e) {
  try { return isInternal(e.sender.getURL()); } catch (x) { return false; }
}
function themeColors(incognito) {
  const dark = nativeTheme.shouldUseDarkColors;
  if (incognito) return { strip: '#221f33', text: '#e8e4ff', bg: '#1c1a26' };
  return dark ? { strip: '#16161d', text: '#e6e1f0', bg: '#1b1b22' } : { strip: '#e4e1ef', text: '#1c1b22', bg: '#fdfbff' };
}
const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];

// ---------- internal pages: cueprism:// ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const PAGES = new Set(['newtab', 'settings', 'history', 'downloads', 'bookmarks', 'warning', 'apps', 'about', 'bmedit', 'profile']);
function serveInternal(req) {
  const u = new URL(req.url);
  let file;
  if (u.pathname.startsWith('/wp/')) { // cached wallpapers (photos and Yathin AI pictures) from the user data folder
    const name = path.basename(decodeURIComponent(u.pathname));
    if (!/^[\w.-]+\.(jpe?g|png|webp)$/i.test(name)) return new Response('Not found', { status: 404 });
    file = path.join(app.getPath('userData'), 'wallpapers', name);
  } else if (u.pathname.startsWith('/fonts/')) {
    const name = path.basename(u.pathname);
    try { file = require.resolve('@fontsource/roboto/files/' + name); } catch (e) { file = null; }
  } else if (u.pathname === '/' || u.pathname === '') {
    const page = PAGES.has(u.hostname) ? u.hostname : 'newtab';
    file = path.join(ROOT, 'pages', (page === 'about' ? 'settings' : page) + '.html');
  } else {
    const rel = path.normalize(decodeURIComponent(u.pathname)).replace(/^([/\\])+/, '');
    if (rel.includes('..')) return new Response('Not found', { status: 404 });
    file = path.join(ROOT, 'pages', rel);
  }
  try {
    const buf = fs.readFileSync(file);
    return new Response(buf, { headers: { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' } });
  } catch (e) {
    return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
  }
}

// ---------- sessions: protection, downloads ----------
const allowOnce = new Set();      // hosts the user chose "Continue anyway" for
const httpFallback = new Set();   // hosts where the HTTPS upgrade failed
const upgraded = new Set();       // hosts we upgraded this run
const topHost = new Map();        // webContentsId -> registrable domain of the page
const blockedCount = new Map();   // webContentsId -> ads/trackers blocked
const configured = new WeakSet();
let listStats = { ads: 0, security: 0 };

function warningUrl(url, verdict) {
  const q = new URLSearchParams({ u: url, k: verdict.kind, r: verdict.reason });
  return `cueprism://warning/?${q}`;
}

function setupSession(ses, incognito) {
  if (configured.has(ses)) return;
  configured.add(ses);
  ses.setUserAgent(CHROME_UA);
  ses.protocol.handle(SCHEME, serveInternal);
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (d, cb) => {
    let u;
    try { u = new URL(d.url); } catch (e) { return cb({}); }
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (d.resourceType === 'mainFrame') {
      if (!allowOnce.has(host)) {
        const verdict = protection.checkNavigation(u, settings.data);
        if (verdict) {
          cb({ cancel: true });
          const wc = webContents.fromId(d.webContentsId);
          if (wc && !wc.isDestroyed()) setImmediate(() => wc.loadURL(warningUrl(d.url, verdict)));
          return;
        }
      }
      if (settings.data.httpsUpgrade && u.protocol === 'http:' && protection.canUpgrade(host) && !httpFallback.has(host)) {
        upgraded.add(host);
        return cb({ redirectURL: 'https:' + d.url.slice(5) });
      }
      return cb({});
    }
    if (protection.isSecurityBlocked(host) && !allowOnce.has(host)) return cb({ cancel: true });
    if (settings.data.adBlock && protection.isAd(host)) {
      const top = topHost.get(d.webContentsId);
      if (!top || protection.registrable(host) !== top) {
        blockedCount.set(d.webContentsId, (blockedCount.get(d.webContentsId) || 0) + 1);
        const w = winForWc(d.webContentsId);
        if (w) w.queueState();
        return cb({ cancel: true });
      }
    }
    cb({});
  });
  ses.on('will-download', (e, item, wc) => trackDownload(item, incognito));
  ses.setPermissionRequestHandler((wc, perm, cb) => {
    // Sensible defaults: allow benign permissions, ask nothing for clipboard writes, deny the rest.
    cb(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'notifications', 'media', 'geolocation'].includes(perm));
  });
}

// ---------- downloads ----------
const liveDownloads = new Map(); // id -> DownloadItem
let dlSeq = Date.now();
function uniquePath(dir, name) {
  name = (name || 'download').replace(/[\\/:*?"<>|]/g, '_');
  let p = path.join(dir, name), i = 1;
  const ext = path.extname(name), base = path.basename(name, ext);
  while (fs.existsSync(p)) p = path.join(dir, `${base} (${i++})${ext}`);
  return p;
}
function trackDownload(item, incognito) {
  const id = String(++dlSeq);
  const savePath = uniquePath(app.getPath('downloads'), item.getFilename());
  item.setSavePath(savePath);
  const rec = { id, url: item.getURL(), filename: path.basename(savePath), path: savePath, state: 'progressing', received: 0, total: item.getTotalBytes(), started: Date.now(), incognito: !!incognito };
  liveDownloads.set(id, item);
  downloadsStore.data.unshift(rec);
  downloadsStore.data = downloadsStore.data.slice(0, 300);
  const push = () => { if (!incognito) downloadsStore.save(); broadcastDownloads(); };
  item.on('updated', (e, state) => {
    rec.state = state === 'interrupted' ? 'interrupted' : (item.isPaused() ? 'paused' : 'progressing');
    rec.received = item.getReceivedBytes();
    rec.total = item.getTotalBytes();
    push();
  });
  item.once('done', (e, state) => {
    rec.state = state; // completed | cancelled | interrupted
    rec.received = item.getReceivedBytes();
    liveDownloads.delete(id);
    push();
  });
  push();
  for (const w of windows) w.flashDownloads();
}
function downloadsList() {
  return downloadsStore.data.map(d => Object.assign({}, d, { exists: d.state === 'completed' ? fs.existsSync(d.path) : undefined }));
}
function broadcastDownloads() {
  const list = downloadsList();
  const active = list.filter(d => d.state === 'progressing').length;
  for (const wc of webContents.getAllWebContents()) {
    if (wc.isDestroyed()) continue;
    const u = wc.getURL();
    if (u.startsWith('cueprism://downloads')) wc.send('cue:event', 'downloads', list);
  }
  for (const w of windows) w.ui('downloads', { active, recent: list.slice(0, 5) });
}

// ---------- history & top sites ----------
function addHistory(url, title) {
  if (!/^https?:/i.test(url)) return;
  const h = history.data;
  if (h.length && h[0].url === url && Date.now() - h[0].ts < 30000) { if (title) h[0].title = title; history.save(); return; }
  h.unshift({ url, title: title || url, ts: Date.now() });
  if (h.length > 10000) h.length = 10000;
  history.save();
}
function updateHistoryTitle(url, title) {
  const e = history.data.find(x => x.url === url);
  if (e && title) { e.title = title; history.save(); }
}
function topSites(n = 8) {
  const skip = new Set(['yathinlooops.pages.dev']);
  const byHost = new Map();
  for (const e of history.data) {
    let host;
    try { host = new URL(e.url).hostname.replace(/^www\./, ''); } catch (x) { continue; }
    if (skip.has(host) || isSearchPage(e.url)) continue;
    const s = byHost.get(host) || { host, count: 0, url: e.url, title: e.title };
    s.count++;
    byHost.set(host, s);
  }
  return [...byHost.values()].sort((a, b) => b.count - a.count).slice(0, n).map(s => ({ url: s.url.startsWith('https://' + s.host) || s.url.startsWith('https://www.' + s.host) ? s.url.split('/').slice(0, 3).join('/') + '/' : s.url, title: (s.title || s.host).slice(0, 40), host: s.host }));
}

// ---------- windows & tabs ----------
const windows = new Set();
let tabSeq = 0, incogSeq = 0;
function winForWc(id) {
  for (const w of windows) if (w.tabs.some(t => t.wc.id === id) || (w.overlay && w.overlay.webContents.id === id)) return w;
  return null;
}
function winForSender(sender) {
  for (const w of windows) {
    if (w.win.webContents === sender) return w;
    if (w.tabs.some(t => t.wc === sender)) return w;
    if (w.overlay && w.overlay.webContents === sender) return w;
  }
  return null;
}
function focusedWin() {
  const f = BrowserWindow.getFocusedWindow();
  for (const w of windows) if (w.win === f) return w;
  return [...windows].pop() || null;
}

class PrismWindow {
  constructor({ incognito = false, urls = [NEWTAB] } = {}) {
    this.incognito = incognito;
    this.ses = incognito ? session.fromPartition('incognito-' + (++incogSeq)) : session.defaultSession;
    setupSession(this.ses, incognito);
    this.tabs = [];
    this.active = null;
    this.closed = [];
    this.layout = { top: 118, right: 0 };
    this.overlay = null;
    const c = themeColors(incognito);
    const opts = {
      width: 1280, height: 840, minWidth: 520, minHeight: 420,
      title: incognito ? `${SHORT} (Incognito)` : SHORT,
      backgroundColor: c.strip,
      icon: path.join(ROOT, 'pages', 'icon.png'),
      show: false,
      titleBarStyle: 'hidden',
      webPreferences: { preload: path.join(__dirname, 'preload-ui.js'), contextIsolation: true, sandbox: true, spellcheck: false }
    };
    if (IS_MAC) opts.trafficLightPosition = { x: 14, y: 13 };
    else opts.titleBarOverlay = { color: c.strip, symbolColor: c.text, height: 40 };
    if (SMOKE) { opts.width = 1366; opts.height = 860; }
    this.win = new BrowserWindow(opts);
    this.win.loadFile(path.join(ROOT, 'ui', 'index.html'), { query: { incognito: incognito ? '1' : '0', platform: process.platform } });
    this.win.once('ready-to-show', () => { if (!SMOKE || true) this.win.show(); });
    this.win.on('resize', () => this.relayout());
    this.win.on('enter-full-screen', () => this.ui('fullscreen', true));
    this.win.on('leave-full-screen', () => this.ui('fullscreen', false));
    this.win.on('focus', () => { if (this.active) this.active.wc.focus(); });
    this.win.on('closed', () => {
      windows.delete(this);
      for (const t of this.tabs) { try { t.wc.close(); } catch (e) {} }
      if (this.overlay) { try { this.overlay.webContents.close(); } catch (e) {} }
      if (this.loader) { try { this.loader.webContents.close(); } catch (e) {} }
      if (incognito) this.ses.clearStorageData().catch(() => {});
    });
    this.win.webContents.on('before-input-event', (e, input) => handleShortcut(this, e, input));
    windows.add(this);
    this.uiReady = new Promise(res => this.win.webContents.once('did-finish-load', res));
    for (const u of urls) this.newTab(u, { active: true });
  }

  ui(channel, payload) {
    if (!this.win.isDestroyed()) this.win.webContents.send('ui:event', channel, payload);
  }

  newTab(url = NEWTAB, { active = true, index } = {}) {
    const view = new WebContentsView({
      webPreferences: { session: this.ses, preload: path.join(__dirname, 'preload-page.js'), contextIsolation: true, sandbox: true, spellcheck: true, scrollBounce: true }
    });
    view.setBackgroundColor(themeColors(this.incognito).bg);
    const tab = { id: ++tabSeq, view, wc: view.webContents, title: 'New Tab', url: '', favicon: null, loading: false, audible: false, painted: false, bigLoad: false };
    this.wireTab(tab);
    if (typeof index === 'number') this.tabs.splice(index, 0, tab); else this.tabs.push(tab);
    tab.wc.loadURL(url).catch(() => {});
    if (active || !this.active) this.activate(tab.id);
    else this.queueState();
    return tab;
  }

  wireTab(tab) {
    const wc = tab.wc;
    wc.setWindowOpenHandler(({ url, disposition }) => {
      if (disposition === 'new-window' && !url.startsWith('http')) return { action: 'deny' };
      const idx = this.tabs.indexOf(tab) + 1;
      this.newTab(url, { active: disposition !== 'background-tab', index: idx });
      return { action: 'deny' };
    });
    wc.on('page-title-updated', (e, title) => {
      tab.title = title;
      if (!this.incognito) updateHistoryTitle(wc.getURL(), title);
      this.queueState();
    });
    wc.on('page-favicon-updated', (e, favs) => { tab.favicon = favs && favs[0]; this.queueState(); });
    wc.on('did-start-loading', () => { tab.loading = true; this.queueState(); });
    wc.on('did-stop-loading', () => { tab.loading = false; this.endBigLoad(tab); this.queueState(); });
    wc.on('did-start-navigation', (e) => {
      if (e.isMainFrame && !e.isSameDocument) {
        blockedCount.set(wc.id, 0); tab.favicon = null;
        // Big centred loader only for a slow first load: a tab that has shown nothing yet, or one leaving the new tab page
        const cur = wc.getURL();
        if (/^https?:/i.test(e.url) && (!tab.painted || !cur || cur.startsWith(NEWTAB))) this.startBigLoad(tab);
      }
    });
    wc.on('dom-ready', () => { if (/^https?:/i.test(wc.getURL())) { tab.painted = true; this.endBigLoad(tab); } else if (wc.getURL()) tab.painted = true; });
    wc.on('did-fail-load', (e, code, desc, url, isMain) => { if (isMain && code !== -3) this.endBigLoad(tab); });
    wc.on('did-navigate', (e, url) => {
      tab.url = url;
      try { topHost.set(wc.id, protection.registrable(new URL(url).hostname)); } catch (x) {}
      if (!this.incognito) addHistory(url, wc.getTitle());
      this.queueState();
    });
    wc.on('did-navigate-in-page', (e, url, isMain) => { if (isMain) { tab.url = url; if (!this.incognito) addHistory(url, wc.getTitle()); this.queueState(); } });
    wc.on('did-fail-load', (e, code, desc, url, isMain) => {
      if (!isMain || code === -3 || code === -20) return; // aborted / blocked by us
      try {
        const u = new URL(url);
        if (u.protocol === 'https:' && upgraded.has(u.hostname) && !httpFallback.has(u.hostname) && (code <= -100 && code >= -220)) {
          httpFallback.add(u.hostname);
          wc.loadURL('http:' + url.slice(6));
        }
      } catch (x) {}
    });
    wc.on('did-finish-load', () => this.loginFormCheck(tab));
    wc.on('found-in-page', (e, r) => this.ui('find', { matches: r.matches, active: r.activeMatchOrdinal, final: r.finalUpdate }));
    wc.on('zoom-changed', (e, dir) => this.zoom(dir === 'in' ? 1 : -1, tab));
    wc.on('audio-state-changed', (e) => { tab.audible = e.audible; this.queueState(); });
    wc.on('context-menu', (e, p) => this.contextMenu(tab, p));
    wc.on('before-input-event', (e, input) => handleShortcut(this, e, input));
    wc.on('render-process-gone', () => { tab.title = 'This page crashed'; this.queueState(); });
    wc.on('enter-html-full-screen', () => { this.htmlFull = true; this.relayout(); });
    wc.on('leave-html-full-screen', () => { this.htmlFull = false; this.relayout(); });
  }

  async loginFormCheck(tab) {
    if (!settings.data.scamGuard) return;
    let u;
    try { u = new URL(tab.wc.getURL()); } catch (e) { return; }
    if (!/^https?:$/.test(u.protocol)) return;
    const host = u.hostname.toLowerCase();
    if (allowOnce.has(host) || !protection.suspiciousTld(host)) return;
    const check = async () => {
      if (tab.wc.isDestroyed() || tab.wc.getURL() !== u.href) return false;
      try {
        const has = await tab.wc.executeJavaScript('!!document.querySelector("input[type=password]")', true);
        if (has) {
          const tld = host.split('.').pop();
          tab.wc.loadURL(warningUrl(u.href, { kind: 'scam', reason: `This site uses an unusual domain ending (.${tld}) and asks for a password. Scammers often use cheap domains like this for fake login pages.` }));
          return true;
        }
      } catch (e) {}
      return false;
    };
    if (!(await check())) setTimeout(check, 2000);
  }

  activate(id) {
    const tab = this.tabs.find(t => t.id === id);
    if (!tab) return;
    if (this.active && this.active !== tab) {
      try { this.win.contentView.removeChildView(this.active.view); } catch (e) {}
      this.active.wc.stopFindInPage('clearSelection');
    }
    this.active = tab;
    this.win.contentView.addChildView(tab.view);
    this.syncLoader();
    if (this.overlay) this.win.contentView.addChildView(this.overlay); // keep on top
    this.relayout();
    if (!this.win.isDestroyed() && this.win.isFocused()) tab.wc.focus();
    this.queueState();
  }

  closeTab(id) {
    const i = this.tabs.findIndex(t => t.id === id);
    if (i < 0) return;
    const tab = this.tabs[i];
    const url = tab.wc.getURL();
    if (url && !this.incognito) this.closed.push(url);
    this.tabs.splice(i, 1);
    if (this.active === tab) {
      try { this.win.contentView.removeChildView(tab.view); } catch (e) {}
      this.active = null;
      const next = this.tabs[i] || this.tabs[i - 1];
      if (next) this.activate(next.id);
    }
    this.endBigLoad(tab);
    try { tab.wc.close(); } catch (e) {}
    blockedCount.delete(tab.wc.id); topHost.delete(tab.wc.id);
    if (!this.tabs.length) { this.win.close(); return; }
    this.queueState();
  }

  moveTab(id, to) {
    const i = this.tabs.findIndex(t => t.id === id);
    if (i < 0) return;
    const [t] = this.tabs.splice(i, 1);
    this.tabs.splice(Math.max(0, Math.min(to, this.tabs.length)), 0, t);
    this.queueState();
  }

  // ---- big loading state: the Prism rings with the ball hopping ring to ring, over a tab's blank first load ----
  startBigLoad(tab) {
    clearTimeout(tab.bigTimer);
    tab.bigLoad = false;
    tab.bigTimer = setTimeout(() => { tab.bigLoad = true; this.syncLoader(); }, SMOKE ? 50 : 450); // only when it is slow
  }

  endBigLoad(tab) {
    clearTimeout(tab.bigTimer);
    if (!tab.bigLoad) return;
    tab.bigLoad = false;
    this.syncLoader();
  }

  syncLoader() {
    if (this.win.isDestroyed()) return;
    const want = !!(this.active && this.active.bigLoad && !this.htmlFull);
    if (want) {
      if (!this.loader) {
        this.loader = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, javascript: false } });
        this.loader.setBackgroundColor(themeColors(this.incognito).bg);
        this.loader.webContents.loadFile(path.join(ROOT, 'pages', 'loading.html'));
      }
      this.loader.setBackgroundColor(themeColors(this.incognito).bg);
      this.win.contentView.addChildView(this.loader); // above the tab
      if (this.overlay) this.win.contentView.addChildView(this.overlay);
      this.loader.setBounds(this.active.view.getBounds());
      this.loaderShown = true;
    } else if (this.loaderShown) {
      try { this.win.contentView.removeChildView(this.loader); } catch (e) {}
      this.loaderShown = false;
    }
  }

  relayout() {
    if (this.win.isDestroyed()) return;
    const [w, h] = this.win.getContentSize();
    if (this.active) {
      if (this.htmlFull) this.active.view.setBounds({ x: 0, y: 0, width: w, height: h });
      else this.active.view.setBounds({ x: 0, y: this.layout.top, width: Math.max(100, w - this.layout.right), height: Math.max(50, h - this.layout.top) });
      if (this.loaderShown && this.loader) this.loader.setBounds(this.active.view.getBounds());
    }
    if (this.overlay) this.positionOverlay();
  }

  queueState() {
    if (this.stateQueued) return;
    this.stateQueued = true;
    setImmediate(() => { this.stateQueued = false; this.sendState(); });
  }

  sendState() {
    if (this.win.isDestroyed()) return;
    const a = this.active;
    const url = a ? a.wc.getURL() : '';
    const tabs = this.tabs.map(t => {
      const u = t.wc.getURL();
      let title = t.title;
      if (u.startsWith(NEWTAB) || !u) title = 'New Tab';
      else if (u.startsWith('cueprism://warning')) title = 'Warning: dangerous site';
      return { id: t.id, title: title || displayUrl(u) || 'New Tab', url: u, favicon: isInternal(u) ? null : t.favicon, internal: isInternal(u), loading: t.loading, audible: t.audible };
    });
    let secure = 'none';
    if (url.startsWith('https:')) secure = 'https';
    else if (url.startsWith('http:')) secure = 'http';
    else if (url.startsWith('cueprism://warning')) secure = 'danger';
    else if (isInternal(url)) secure = 'internal';
    const nav = a ? {
      url, display: displayUrl(url),
      canBack: a.wc.navigationHistory ? a.wc.navigationHistory.canGoBack() : a.wc.canGoBack(),
      canForward: a.wc.navigationHistory ? a.wc.navigationHistory.canGoForward() : a.wc.canGoForward(),
      loading: a.loading, zoom: a.wc.getZoomFactor(), secure,
      bookmarked: !!bookmarks.findByUrl(url),
      blocked: blockedCount.get(a.wc.id) || 0,
      isNewTab: url.startsWith(NEWTAB) || !url
    } : null;
    this.win.setTitle(a ? `${tabs.find(t => t.id === a.id).title} - ${SHORT}${this.incognito ? ' (Incognito)' : ''}` : SHORT);
    this.ui('state', { tabs, activeId: a && a.id, nav, incognito: this.incognito, bookmarks: bookmarks.barView(), settings: settings.data });
  }

  navigate(text, tab = this.active) {
    const url = resolveInput(text);
    if (!url || !tab) return;
    tab.wc.loadURL(url).catch(() => {});
    tab.wc.focus();
  }

  zoom(dir, tab = this.active) {
    if (!tab) return;
    const z = tab.wc.getZoomFactor();
    let nz = 1;
    if (dir > 0) nz = ZOOMS.find(v => v > z + 0.001) || 5;
    else if (dir < 0) nz = [...ZOOMS].reverse().find(v => v < z - 0.001) || 0.25;
    tab.wc.setZoomFactor(nz);
    this.queueState();
  }

  flashDownloads() { this.ui('downloadStarted', true); }

  toggleOverlay(kind, anchorX, opts) {
    if (this.overlay && this.overlayKind === kind) return this.closeOverlay();
    this.openOverlay(kind, anchorX, opts);
  }
  // opts: { query, width, height, y } — apps popover uses the defaults; the bookmark popup passes its own.
  openOverlay(kind, anchorX, opts = {}) {
    this.closeOverlay();
    const v = new WebContentsView({ webPreferences: { session: this.ses, preload: path.join(__dirname, 'preload-page.js'), contextIsolation: true, sandbox: true } });
    v.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#1f1f27' : '#ffffff');
    if (typeof v.setBorderRadius === 'function') v.setBorderRadius(24);
    this.overlay = v;
    this.overlayKind = kind;
    this.overlayAnchor = anchorX;
    this.overlayOpts = opts;
    this.win.contentView.addChildView(v);
    this.positionOverlay();
    v.webContents.loadURL(`cueprism://${kind}/` + (opts.query ? '?' + new URLSearchParams(opts.query) : ''));
    v.webContents.on('blur', () => setTimeout(() => { if (this.overlay === v && !v.webContents.isDestroyed() && !v.webContents.isFocused()) this.closeOverlay(); }, 120));
    v.webContents.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && input.key === 'Escape') this.closeOverlay(); });
    v.webContents.once('did-finish-load', () => v.webContents.focus());
    this.ui('overlay', kind);
  }
  positionOverlay() {
    const [w] = this.win.getContentSize();
    const o = this.overlayOpts || {};
    const width = o.width || 372, height = o.height || 500;
    const x = Math.max(8, Math.min(w - width - 8, Math.round((this.overlayAnchor || w) - width + 24)));
    this.overlay.setBounds({ x, y: o.y || 84, width, height });
  }
  closeOverlay() {
    if (!this.overlay) return;
    const v = this.overlay;
    this.overlay = null;
    this.overlayKind = null;
    this.overlayOpts = null;
    try { this.win.contentView.removeChildView(v); v.webContents.close(); } catch (e) {}
    this.ui('overlay', null);
  }

  contextMenu(tab, p) {
    const wc = tab.wc;
    const items = [];
    const eng = engine();
    if (p.linkURL) {
      items.push(
        { label: 'Open link in new tab', click: () => this.newTab(p.linkURL, { active: false, index: this.tabs.indexOf(tab) + 1 }) },
        { label: 'Open link in new window', click: () => new PrismWindow({ urls: [p.linkURL] }) },
        { label: 'Open link in incognito window', click: () => new PrismWindow({ incognito: true, urls: [p.linkURL] }) },
        { label: 'Copy link address', click: () => clipboard.writeText(p.linkURL) },
        { type: 'separator' });
    }
    if (p.mediaType === 'image' && p.srcURL) {
      items.push(
        { label: 'Open image in new tab', click: () => this.newTab(p.srcURL, { active: false }) },
        { label: 'Save image', click: () => wc.downloadURL(p.srcURL) },
        { label: 'Copy image', click: () => wc.copyImageAt(p.x, p.y) },
        { label: 'Copy image address', click: () => clipboard.writeText(p.srcURL) },
        { type: 'separator' });
    }
    if (p.isEditable) {
      items.push({ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { type: 'separator' });
    } else if (p.selectionText) {
      const s = p.selectionText.trim();
      items.push({ role: 'copy' },
        { label: `Search ${eng.name} for "${s.length > 24 ? s.slice(0, 24) + '…' : s}"`, click: () => this.newTab(eng.url + encodeURIComponent(s), { index: this.tabs.indexOf(tab) + 1 }) },
        { label: 'Ask Yathin AI about this', click: () => this.ui('aiPrompt', { text: `Explain this: "${s.slice(0, 1500)}"` }) },
        { type: 'separator' });
    }
    if (!p.linkURL && !p.selectionText && !p.isEditable && p.mediaType === 'none') {
      items.push(
        { label: 'Back', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
        { label: 'Forward', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
        { label: 'Reload', click: () => wc.reload() },
        { type: 'separator' },
        { label: 'Ask Yathin AI about this page', click: () => this.ui('aiOpen', { page: true }) },
        { label: 'Print…', click: () => wc.print() },
        { label: 'View page source', enabled: /^https?:/.test(wc.getURL()), click: () => this.newTab('view-source:' + wc.getURL(), { index: this.tabs.indexOf(tab) + 1 }) },
        { type: 'separator' });
    }
    items.push({ label: 'Inspect', click: () => wc.inspectElement(p.x, p.y) });
    Menu.buildFromTemplate(items).popup({ window: this.win });
  }

  appMenu(x, y) {
    const tab = this.active;
    const z = tab ? Math.round(tab.wc.getZoomFactor() * 100) : 100;
    const mod = IS_MAC ? 'Cmd' : 'Ctrl';
    const tpl = [
      { label: 'New tab', accelerator: `${mod}+T`, click: () => this.newTab() },
      { label: 'New window', accelerator: `${mod}+N`, click: () => new PrismWindow() },
      { label: 'New incognito window', accelerator: `${mod}+Shift+N`, click: () => new PrismWindow({ incognito: true }) },
      { type: 'separator' },
      { label: 'History', accelerator: `${mod}+H`, click: () => this.openInternal('history') },
      { label: 'Downloads', accelerator: `${mod}+J`, click: () => this.openInternal('downloads') },
      { label: 'Bookmarks', accelerator: `${mod}+Shift+O`, click: () => this.openInternal('bookmarks') },
      { label: settings.data.showBookmarksBar ? 'Hide bookmarks bar' : 'Show bookmarks bar', accelerator: `${mod}+Shift+B`, click: () => setSetting('showBookmarksBar', !settings.data.showBookmarksBar) },
      { type: 'separator' },
      { label: `Zoom: ${z}%`, enabled: false },
      { label: 'Zoom in', accelerator: `${mod}+Plus`, click: () => this.zoom(1) },
      { label: 'Zoom out', accelerator: `${mod}+-`, click: () => this.zoom(-1) },
      { label: 'Reset zoom', accelerator: `${mod}+0`, click: () => this.zoom(0) },
      { label: 'Full screen', accelerator: IS_MAC ? 'Ctrl+Cmd+F' : 'F11', click: () => this.win.setFullScreen(!this.win.isFullScreen()) },
      { type: 'separator' },
      { label: 'Find…', accelerator: `${mod}+F`, click: () => this.ui('findOpen', true) },
      { label: 'Print…', accelerator: `${mod}+P`, click: () => tab && tab.wc.print() },
      { label: 'Yathin AI sidebar', accelerator: `${mod}+Shift+Y`, click: () => this.ui('aiToggle', true) },
      { label: 'Yathin Looops apps', click: () => this.toggleOverlay('apps') },
      { label: 'Developer tools', accelerator: 'F12', click: () => tab && tab.wc.toggleDevTools() },
      { type: 'separator' },
      { label: `${SHORT} settings`, accelerator: `${mod}+,`, click: () => this.openInternal('settings') },
      { label: `About ${SHORT}`, click: () => this.openInternal('settings', '#about') },
      { type: 'separator' },
      { label: IS_MAC ? `Quit ${SHORT}` : 'Exit', click: () => app.quit() }
    ];
    Menu.buildFromTemplate(tpl).popup({ window: this.win, x: Math.round(x), y: Math.round(y) });
  }

  // Small bookmark popup. mode: added | star (from the star), edit (bar right-click: name + URL), folder | newfolder.
  openBookmarkEditor(id, mode, anchorX) {
    const fromBar = mode === 'edit' || mode === 'folder' || mode === 'newfolder';
    const top = (this.layout && this.layout.top) || 120;
    this.openOverlay('bmedit', anchorX || this.starX || this.win.getContentSize()[0] - 150, { query: { id, mode }, width: 344, height: 300, y: fromBar ? Math.max(84, top - 6) : 78 });
  }

  openInternal(page, hash = '') {
    const url = `cueprism://${page}/${hash}`;
    const existing = this.tabs.find(t => t.wc.getURL().startsWith(`cueprism://${page}/`));
    if (existing) { this.activate(existing.id); if (hash) existing.wc.loadURL(url); return; }
    if (this.active && (this.active.wc.getURL().startsWith(NEWTAB) || !this.active.wc.getURL())) this.active.wc.loadURL(url);
    else this.newTab(url);
  }
}

// ---------- keyboard shortcuts ----------
function handleShortcut(w, e, input) {
  if (input.type !== 'keyDown') return;
  const mod = IS_MAC ? input.meta : input.control;
  const k = (input.key || '').toLowerCase();
  const tab = w.active;
  const act = fn => { e.preventDefault(); fn(); };
  if (mod && !input.alt) {
    if (k === 't' && input.shift) return act(() => { const u = w.closed.pop(); if (u) w.newTab(u); });
    if (k === 't') return act(() => w.newTab());
    if (k === 'n' && input.shift) return act(() => new PrismWindow({ incognito: true }));
    if (k === 'n') return act(() => new PrismWindow());
    if (k === 'w') return act(() => tab && w.closeTab(tab.id));
    if (k === 'l') return act(() => w.ui('focusOmnibox', true));
    if (k === 'r' && input.shift) return act(() => tab && tab.wc.reloadIgnoringCache());
    if (k === 'r') return act(() => tab && tab.wc.reload());
    if (k === 'f') return act(() => w.ui('findOpen', true));
    if (k === 'g') return act(() => w.ui('findNext', !input.shift));
    if (k === 'p') return act(() => tab && tab.wc.print());
    if (k === 'd') return act(() => starBookmark(w));
    if (k === 'h' && !IS_MAC) return act(() => w.openInternal('history'));
    if (k === 'y' && IS_MAC) return act(() => w.openInternal('history'));
    if (k === 'j') return act(() => w.openInternal('downloads'));
    if (k === 'o' && input.shift) return act(() => w.openInternal('bookmarks'));
    if (k === 'b' && input.shift) return act(() => setSetting('showBookmarksBar', !settings.data.showBookmarksBar));
    if (k === 'y' && input.shift) return act(() => w.ui('aiToggle', true));
    if (k === 'i' && input.shift) return act(() => tab && tab.wc.toggleDevTools());
    if (k === ',') return act(() => w.openInternal('settings'));
    if (k === '=' || k === '+') return act(() => w.zoom(1));
    if (k === '-' || k === '_') return act(() => w.zoom(-1));
    if (k === '0') return act(() => w.zoom(0));
    if (k === 'tab') return act(() => cycleTab(w, input.shift ? -1 : 1));
    if (k === '[' && IS_MAC) return act(() => tab && tab.wc.navigationHistory.goBack());
    if (k === ']' && IS_MAC) return act(() => tab && tab.wc.navigationHistory.goForward());
    if (/^[1-9]$/.test(k)) return act(() => { const i = k === '9' ? w.tabs.length - 1 : +k - 1; if (w.tabs[i]) w.activate(w.tabs[i].id); });
    if (k === 'q' && IS_MAC) return act(() => app.quit());
  }
  if (input.alt && !mod) {
    if (k === 'arrowleft') return act(() => tab && tab.wc.navigationHistory.goBack());
    if (k === 'arrowright') return act(() => tab && tab.wc.navigationHistory.goForward());
    if (k === 'd') return act(() => w.ui('focusOmnibox', true));
    if (k === 'home') return act(() => tab && tab.wc.loadURL(settings.data.homePage || NEWTAB));
  }
  if (k === 'f5') return act(() => tab && (input.shift || mod ? tab.wc.reloadIgnoringCache() : tab.wc.reload()));
  if (k === 'f6') return act(() => w.ui('focusOmnibox', true));
  if (k === 'f11' && !IS_MAC) return act(() => w.win.setFullScreen(!w.win.isFullScreen()));
  if (k === 'f12') return act(() => tab && tab.wc.toggleDevTools());
  if (k === 'escape' && tab && tab.loading) { tab.wc.stop(); }
}
function cycleTab(w, d) {
  if (!w.tabs.length) return;
  const i = w.tabs.indexOf(w.active);
  w.activate(w.tabs[(i + d + w.tabs.length) % w.tabs.length].id);
}
// Star / Ctrl+D: bookmark the page into the bar (if it isn't yet) and open the edit popup under the star.
function starBookmark(w, x) {
  const t = w.active;
  if (!t) return;
  const url = t.wc.getURL();
  if (!/^https?:/.test(url)) return;
  let hit = bookmarks.findByUrl(url), added = false;
  if (!hit) { bookmarks.add({ url, title: t.wc.getTitle() || url, parent: 'bar' }); hit = bookmarks.findByUrl(url); added = true; bookmarksChanged(); }
  if (x) w.starX = x;
  w.openBookmarkEditor(hit.node.id, added ? 'added' : 'star', w.starX);
}
function bookmarksChanged() {
  for (const x of windows) x.queueState();
  broadcastPages('bookmarks', bookmarks.tree());
}
// Popup menu for a bookmarks-bar folder: its bookmarks, sub-folders as sub-menus.
function folderMenuItems(w, folder) {
  const items = folder.children.map(n => n.folder
    ? { label: n.title || 'Folder', submenu: folderMenuItems(w, n) }
    : { label: (n.title || n.url).slice(0, 60), click: () => { if (w.active) w.active.wc.loadURL(n.url); else w.newTab(n.url); } });
  if (!items.length) items.push({ label: '(empty)', enabled: false });
  const urls = folder.children.filter(n => !n.folder).map(n => n.url);
  if (urls.length > 1) items.push({ type: 'separator' }, { label: `Open all (${urls.length}) in new tabs`, click: () => urls.forEach(u => w.newTab(u, { active: false })) });
  return items;
}
function bookmarkContextMenu(w, id, x, y) {
  const hit = id ? bookmarks.find(id) : null;
  const addFolder = () => {
    const idx = hit ? hit.arr.indexOf(hit.node) + 1 : undefined;
    const f = bookmarks.addFolder({ title: 'New folder', parent: hit ? hit.parent : 'bar', index: idx });
    bookmarksChanged();
    w.openBookmarkEditor(f.id, 'newfolder', x + 300);
  };
  let tpl;
  if (hit && !hit.node.folder) {
    const n = hit.node;
    tpl = [
      { label: 'Open in new tab', click: () => w.newTab(n.url, { active: false }) },
      { label: 'Open in new window', click: () => new PrismWindow({ urls: [n.url] }) },
      { label: 'Open in incognito window', click: () => new PrismWindow({ incognito: true, urls: [n.url] }) },
      { type: 'separator' },
      { label: 'Edit…', click: () => w.openBookmarkEditor(n.id, 'edit', x + 300) },
      { label: 'Copy link address', click: () => clipboard.writeText(n.url) },
      { label: 'Delete', click: () => { bookmarks.remove(n.id); bookmarksChanged(); } },
      { type: 'separator' },
      { label: 'Add folder…', click: addFolder },
      { label: 'Bookmark manager', click: () => w.openInternal('bookmarks') }
    ];
  } else if (hit) {
    const n = hit.node;
    const urls = n.children.filter(c => !c.folder).map(c => c.url);
    tpl = [
      { label: `Open all (${urls.length}) in new tabs`, enabled: urls.length > 0, click: () => urls.forEach(u => w.newTab(u, { active: false })) },
      { type: 'separator' },
      { label: 'Rename…', click: () => w.openBookmarkEditor(n.id, 'folder', x + 300) },
      { label: 'Delete', click: () => { bookmarks.remove(n.id); bookmarksChanged(); } },
      { type: 'separator' },
      { label: 'Add folder…', click: addFolder },
      { label: 'Bookmark manager', click: () => w.openInternal('bookmarks') }
    ];
  } else {
    tpl = [
      { label: 'Add folder…', click: addFolder },
      { label: 'Bookmark this page', enabled: !!(w.active && /^https?:/.test(w.active.wc.getURL()) && !bookmarks.findByUrl(w.active.wc.getURL())), click: () => starBookmark(w) },
      { type: 'separator' },
      { label: 'Bookmark manager', click: () => w.openInternal('bookmarks') },
      { label: 'Hide bookmarks bar', click: () => setSetting('showBookmarksBar', false) }
    ];
  }
  Menu.buildFromTemplate(tpl).popup({ window: w.win, x: Math.round(x), y: Math.round(y) });
}
function setSetting(key, value) {
  if (!(key in DEFAULT_SETTINGS)) return;
  if (key === 'searchEngine' && !SEARCH[value]) return;
  if (key === 'theme' && !['system', 'light', 'dark'].includes(value)) return;
  if (typeof DEFAULT_SETTINGS[key] === 'boolean') value = !!value;
  if (key === 'homePage') { value = String(value || '').trim(); value = value ? (resolveInput(value) || NEWTAB) : NEWTAB; }
  settings.data[key] = value;
  settings.save();
  if (key === 'theme') nativeTheme.themeSource = value;
  for (const w of windows) w.queueState();
  broadcastPages('settings', settings.data);
}
function accountChanged(info) {
  if (!info.signedIn && settings && settings.data.guestNoteHidden) { settings.data.guestNoteHidden = false; settings.save(); }
  for (const w of windows) w.ui('account', info);
  broadcastPages('account', info);
  broadcastPages('wallpaper', wallpaper.current());
}
async function startSignIn(w) {
  const r = await account.signIn(w && w.win);
  return r;
}
function broadcastPages(channel, data) {
  for (const wc of webContents.getAllWebContents()) {
    if (!wc.isDestroyed() && isInternal(wc.getURL())) wc.send('cue:event', channel, data);
  }
}

// ---------- IPC: browser chrome (ui) ----------
ipcMain.on('ui:action', (e, a) => {
  const w = winForSender(e.sender);
  if (!w || e.sender !== w.win.webContents || !a) return;
  const tab = w.active;
  switch (a.type) {
    case 'newTab': w.newTab(a.url || NEWTAB); break;
    case 'closeTab': w.closeTab(a.id); break;
    case 'activate': w.activate(a.id); break;
    case 'moveTab': w.moveTab(a.id, a.to); break;
    case 'navigate': w.navigate(a.text); break;
    case 'openUrl': if (a.newTab) w.newTab(a.url); else if (tab) tab.wc.loadURL(a.url); break;
    case 'back': tab && tab.wc.navigationHistory.goBack(); break;
    case 'forward': tab && tab.wc.navigationHistory.goForward(); break;
    case 'reload': tab && (a.hard ? tab.wc.reloadIgnoringCache() : tab.wc.reload()); break;
    case 'stop': tab && tab.wc.stop(); break;
    case 'home': tab && tab.wc.loadURL(settings.data.homePage || NEWTAB); break;
    case 'bookmark': starBookmark(w, a.x); break;
    case 'bmContext': bookmarkContextMenu(w, a.id, a.x | 0, a.y | 0); break;
    case 'bmFolder': { const f = bookmarks.find(a.id); if (f && f.node.folder) Menu.buildFromTemplate(folderMenuItems(w, f.node)).popup({ window: w.win, x: Math.round(a.x), y: Math.round(a.y) }); break; }
    case 'bmMove': if (bookmarks.move(a.id, a.parent || 'bar', a.index == null ? undefined : a.index | 0)) bookmarksChanged(); break;
    case 'menu': w.appMenu(a.x, a.y); break;
    case 'apps': w.toggleOverlay('apps', a.x); break;
    case 'profile': w.toggleOverlay('profile', a.x, { width: 340, height: 330 }); break;
    case 'closeOverlay': w.closeOverlay(); break;
    case 'zoom': w.zoom(a.dir); break;
    case 'find':
      if (!tab) break;
      if (a.text) tab.wc.findInPage(a.text, { forward: a.forward !== false, findNext: !!a.next });
      else { tab.wc.stopFindInPage('clearSelection'); w.ui('find', { matches: 0, active: 0 }); }
      break;
    case 'findStop': tab && tab.wc.stopFindInPage(a.keep ? 'keepSelection' : 'clearSelection'); break;
    case 'layout': w.layout = { top: a.top | 0, right: a.right | 0 }; w.relayout(); break;
    case 'print': tab && tab.wc.print(); break;
    case 'downloads': w.openInternal('downloads'); break;
    case 'internal': w.openInternal(a.page); break;
    case 'focusPage': tab && tab.wc.focus(); break;
    case 'newWindow': new PrismWindow({ incognito: !!a.incognito }); break;
    case 'updateRestart': updater.restart(); break;
    case 'updateOpen': { const st = updater.status(); if (st.url) w.newTab(st.url); break; }
  }
});
ipcMain.handle('ui:invoke', async (e, what, arg) => {
  const w = winForSender(e.sender);
  if (!w || e.sender !== w.win.webContents) return null;
  if (what === 'updateStatus') return updater.status();
  if (what === 'searchName') return (engine()).name;
  if (what === 'account') return account.info();
  if (what === 'suggest') {
    const q = String(arg || '').toLowerCase();
    if (!q) return [];
    const seen = new Set(), out = [];
    for (const src of [bookmarks.flat(), history.data]) for (const h of src) {
      if (out.length >= 6) break;
      if (seen.has(h.url)) continue;
      if (h.url.toLowerCase().includes(q) || (h.title || '').toLowerCase().includes(q)) { seen.add(h.url); out.push({ url: h.url, title: h.title }); }
    }
    return out;
  }
  return null;
});

// ---------- IPC: Yathin AI ----------
const aiControllers = new Map();
ipcMain.on('ai:send', async (e, req) => {
  const w = winForSender(e.sender);
  if (!w || e.sender !== w.win.webContents || !req) return;
  const id = req.id;
  const send = (ch, p) => { if (!e.sender.isDestroyed()) e.sender.send('ui:event', ch, Object.assign({ id }, p)); };
  const ctrl = new AbortController();
  aiControllers.set(id, ctrl);
  try {
    const history = (req.messages || []).filter(m => m && typeof m.content === 'string').slice(-12).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content.slice(0, 8000) }));
    const question = String(req.question || '').trim();
    const tab = w.active;
    let body;
    if (req.kind === 'page') {
      if (!tab) throw new Error('No page is open.');
      let text = '', title = tab.wc.getTitle(), url = displayUrl(tab.wc.getURL());
      try { text = await tab.wc.executeJavaScript('(document.body ? document.body.innerText : "")', true); } catch (x) {}
      text = String(text || '').replace(/\n{3,}/g, '\n\n').slice(0, 6000);
      send('ai:context', { label: `Read “${(title || url).slice(0, 60)}”` });
      body = { mode: 'chat', messages: [...history, { role: 'user', content: `I'm looking at this web page.\nTitle: ${title}\nURL: ${url}\n\nPage text (may be cut off):\n"""\n${text}\n"""\n\n${question || 'Summarize this page in a few bullet points.'}` }] };
    } else if (req.kind === 'vision') {
      if (!tab) throw new Error('No page is open.');
      let img = await tab.wc.capturePage();
      const sz = img.getSize();
      if (sz.width > 1280) img = img.resize({ width: 1280, quality: 'good' });
      const dataUrl = 'data:image/png;base64,' + img.toPNG().toString('base64');
      send('ai:context', { label: 'Captured a screenshot of this tab', image: img.resize({ width: 320 }).toDataURL() });
      body = { mode: 'vision', image: dataUrl, messages: [...history, { role: 'user', content: question || 'Explain what is on this screen.' }] };
    } else {
      if (!question) throw new Error('Type a question first.');
      body = { mode: 'chat', messages: [...history, { role: 'user', content: question }] };
    }
    await ai.ask(body, t => send('ai:delta', { text: t }), ctrl.signal);
    send('ai:done', {});
  } catch (err) {
    if (err.name === 'AbortError') send('ai:done', { stopped: true });
    else send('ai:error', { message: err.message || String(err), code: err.code || 0 });
  } finally {
    aiControllers.delete(id);
  }
});
ipcMain.on('ai:stop', (e, id) => { const c = aiControllers.get(id); if (c) c.abort(); });

// ---------- IPC: internal pages (cueprism://) ----------
ipcMain.handle('cue:invoke', async (e, what, arg = {}) => {
  if (!senderIsInternal(e)) throw new Error('not allowed');
  const w = winForSender(e.sender);
  const tab = w && w.tabs.find(t => t.wc === e.sender);
  switch (what) {
    case 'settings:get': return { settings: settings.data, engines: Object.fromEntries(Object.entries(SEARCH).map(([k, v]) => [k, v.name])) };
    case 'settings:set': setSetting(arg.key, arg.value); return settings.data;
    case 'about': return {
      short: SHORT, full: FULL, version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node,
      platform: `${process.platform} ${process.arch}`, userData: app.getPath('userData'), lists: listStats,
      isDefault: app.isDefaultProtocolClient('https')
    };
    case 'history:list': {
      const q = String(arg.q || '').toLowerCase();
      const list = q ? history.data.filter(h => h.url.toLowerCase().includes(q) || (h.title || '').toLowerCase().includes(q)) : history.data;
      return list.slice(0, arg.limit || 500);
    }
    case 'history:delete': history.data = history.data.filter(h => !(h.url === arg.url && h.ts === arg.ts)); history.save(); return true;
    case 'history:clear': history.data = []; history.save(); return true;
    case 'bookmarks:list': return bookmarks.flat();
    case 'bookmarks:tree': return bookmarks.tree();
    case 'bookmarks:get': {
      const f = bookmarks.find(arg.id);
      return f ? { node: f.node, parent: f.parent, path: bookmarks.pathOf(f.parent), folders: bookmarks.folders() } : null;
    }
    case 'bookmarks:remove': {
      if (arg.id) bookmarks.remove(arg.id); else if (arg.url) bookmarks.removeUrl(arg.url);
      bookmarksChanged();
      return bookmarks.tree();
    }
    case 'bookmarks:add': {
      const url = resolveInput(arg.url);
      if (url && !bookmarks.findByUrl(url)) { bookmarks.add({ url, title: arg.title || url, parent: arg.parent || 'bar' }); bookmarksChanged(); }
      return bookmarks.tree();
    }
    case 'bookmarks:update': {
      const ch = {};
      if (arg.title !== undefined) ch.title = arg.title;
      if (arg.url !== undefined) { const u = resolveInput(arg.url); if (u) ch.url = u; }
      const n = bookmarks.update(arg.id, ch);
      if (n) bookmarksChanged();
      return n;
    }
    case 'bookmarks:addFolder': {
      const f = bookmarks.addFolder({ title: arg.title, parent: arg.parent || 'bar' });
      if (f) bookmarksChanged();
      return f;
    }
    case 'bookmarks:move': {
      const ok = bookmarks.move(arg.id, arg.parent || 'bar', arg.index == null ? undefined : arg.index | 0);
      if (ok) bookmarksChanged();
      return ok;
    }
    case 'overlay:size': {
      if (w && w.overlay && e.sender === w.overlay.webContents && w.overlayOpts) {
        w.overlayOpts.height = Math.max(120, Math.min(560, arg.height | 0));
        w.positionOverlay();
      }
      return true;
    }
    case 'downloads:list': return downloadsList();
    case 'downloads:action': {
      const rec = downloadsStore.data.find(d => d.id === arg.id);
      const item = liveDownloads.get(arg.id);
      if (arg.action === 'clear') { downloadsStore.data = downloadsStore.data.filter(d => d.state === 'progressing'); }
      else if (!rec) return false;
      else if (arg.action === 'open') shell.openPath(rec.path);
      else if (arg.action === 'show') shell.showItemInFolder(rec.path);
      else if (arg.action === 'cancel' && item) item.cancel();
      else if (arg.action === 'pause' && item) item.pause();
      else if (arg.action === 'resume' && item && item.canResume()) item.resume();
      else if (arg.action === 'retry' && w) w.active.wc.downloadURL(rec.url);
      else if (arg.action === 'remove') downloadsStore.data = downloadsStore.data.filter(d => d.id !== arg.id);
      downloadsStore.save();
      broadcastDownloads();
      return true;
    }
    case 'topsites': return topSites(arg.n || 8);
    case 'update:check': return updater.checkNow();
    case 'update:status': return updater.status();
    case 'update:restart': updater.restart(); return true;
    case 'apps:list': {
      let icons = {};
      try { icons = JSON.parse(fs.readFileSync(path.join(ROOT, 'pages', 'apps', 'icons', 'index.json'), 'utf8')); } catch (x) {}
      return { apps: APPS.map(a => Object.assign({}, a, { url: BASE + a.path, icon: icons[a.id] ? `cueprism://apps/apps/icons/${icons[a.id]}` : null })), base: BASE };
    }
    case 'nav': {
      const url = resolveInput(arg.text);
      if (!url) return false;
      if (arg.newTab && w) w.newTab(url); else e.sender.loadURL(url);
      return true;
    }
    case 'open-url': {
      if (!w) return false;
      const url = resolveInput(arg.url);
      if (!url) return false;
      if (e.sender === (w.overlay && w.overlay.webContents)) { w.closeOverlay(); w.newTab(url); return true; }
      if (arg.newTab) w.newTab(url); else e.sender.loadURL(url);
      return true;
    }
    case 'overlay:close': if (w) w.closeOverlay(); return true;
    // ---- account (Yathin AI, Sign in with Google) and guest mode ----
    case 'account:get': return Object.assign(account.info(), { guestNoteHidden: !!settings.data.guestNoteHidden, incognito: !!(w && w.incognito) });
    case 'account:signin': { if (w && w.overlay && e.sender === w.overlay.webContents) w.closeOverlay(); return startSignIn(w); }
    case 'account:signout': { if (w && w.overlay && e.sender === w.overlay.webContents) w.closeOverlay(); return account.signOut(); }
    case 'guestnote:hide': settings.data.guestNoteHidden = true; settings.save(); return true;
    case 'customize': { // open the wallpaper picker on a new tab page
      if (!w) return false;
      if (w.overlay && e.sender === w.overlay.webContents) w.closeOverlay();
      const t = w.active;
      if (t && t.wc.getURL().startsWith(NEWTAB)) t.wc.send('cue:event', 'customize', true);
      else w.newTab(NEWTAB + '#customize');
      return true;
    }
    // ---- new tab wallpapers (signed-in users only) ----
    case 'wallpaper:get': return { current: wallpaper.current(), palette: wallpaper.palette(), screen: wallpaper.screenSize() };
    case 'wallpaper:photos': return wallpaper.loadPhotos();
    case 'wallpaper:color': return wallpaper.setColor(arg.color);
    case 'wallpaper:photo': return wallpaper.setPhoto(arg.id);
    case 'wallpaper:ai': return wallpaper.makeAi(arg.prompt, arg.style);
    case 'wallpaper:clear': return wallpaper.clear();
    case 'scam:continue': {
      try {
        const u = new URL(arg.url);
        allowOnce.add(u.hostname.toLowerCase());
        e.sender.loadURL(u.href);
      } catch (x) { return false; }
      return true;
    }
    case 'scam:back': {
      const nh = e.sender.navigationHistory;
      // Skip back past the warning and the blocked attempt.
      if (nh.canGoBack()) nh.goBack(); else e.sender.loadURL(NEWTAB);
      return true;
    }
    case 'clear-data': {
      const ses = w ? w.ses : session.defaultSession;
      if (arg.history) { history.data = []; history.save(); }
      if (arg.downloads) { downloadsStore.data = downloadsStore.data.filter(d => d.state === 'progressing'); downloadsStore.save(); broadcastDownloads(); }
      if (arg.cookies) await ses.clearStorageData({ storages: ['cookies', 'localstorage', 'indexdb', 'websql', 'serviceworkers', 'cachestorage', 'filesystem', 'shadercache'] });
      if (arg.cache) { await ses.clearCache(); await ses.clearHostResolverCache(); }
      allowOnce.clear();
      return true;
    }
    case 'default-browser': {
      let ok;
      if (process.defaultApp && process.argv.length >= 2) {
        ok = app.setAsDefaultProtocolClient('http', process.execPath, [path.resolve(process.argv[1])]) && app.setAsDefaultProtocolClient('https', process.execPath, [path.resolve(process.argv[1])]);
      } else {
        ok = app.setAsDefaultProtocolClient('http') && app.setAsDefaultProtocolClient('https');
      }
      if (process.platform === 'win32') shell.openExternal('ms-settings:defaultapps');
      return { ok, isDefault: app.isDefaultProtocolClient('https'), platform: process.platform };
    }
    case 'tab:info': return tab ? { id: tab.id } : null;
  }
  return null;
});

// ---------- launching with URLs ----------
function urlsFromArgv(argv) {
  return argv.slice(1).filter(a => !a.startsWith('-') && (/^https?:\/\//i.test(a) || /\.(html?|svg|pdf)$/i.test(a))).map(a => /^https?:/i.test(a) ? a : 'file://' + path.resolve(a));
}
const pendingUrls = [];
app.on('open-url', (e, url) => {
  e.preventDefault();
  if (app.isReady()) { const w = focusedWin(); if (w) w.newTab(url); else new PrismWindow({ urls: [url] }); }
  else pendingUrls.push(url);
});

if (!SMOKE && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (e, argv) => {
    const urls = urlsFromArgv(argv);
    const w = focusedWin();
    if (!w) return new PrismWindow({ urls: urls.length ? urls : [NEWTAB] });
    if (w.win.isMinimized()) w.win.restore();
    w.win.focus();
    for (const u of urls) w.newTab(u);
    if (!urls.length) new PrismWindow();
  });

  app.whenReady().then(async () => {
    if (process.platform === 'win32') app.setAppUserModelId('org.yathinlooops.cueprism');
    initStores();
    listStats = protection.load();
    nativeTheme.themeSource = settings.data.theme || 'system';
    nativeTheme.on('updated', () => {
      for (const w of windows) {
        const c = themeColors(w.incognito);
        if (!IS_MAC) { try { w.win.setTitleBarOverlay({ color: c.strip, symbolColor: c.text }); } catch (e) {} }
        w.win.setBackgroundColor(c.strip);
        for (const t of w.tabs) t.view.setBackgroundColor(c.bg);
      }
    });
    if (IS_MAC) {
      Menu.setApplicationMenu(Menu.buildFromTemplate([
        { label: SHORT, submenu: [{ role: 'about', label: `About ${SHORT}` }, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide', label: `Hide ${SHORT}` }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit', label: `Quit ${SHORT}` }] },
        { role: 'editMenu' },
        { role: 'windowMenu' }
      ]));
      app.setAboutPanelOptions({ applicationName: SHORT, applicationVersion: `${FULL} ${app.getVersion()}`, credits: 'Prism by Cue · by Yathin Looops · Created by Yathin Pedamallu' });
    } else {
      Menu.setApplicationMenu(null);
    }
    const urls = [...urlsFromArgv(process.argv), ...pendingUrls];
    const w = new PrismWindow({ urls: urls.length ? urls : [settings.data.homePage || NEWTAB] });
    if (!SMOKE) updater.init({ onState: st => { for (const x of windows) x.ui('update', st); }, openUrl: u => { const fw = focusedWin(); if (fw) fw.newTab(u); else shell.openExternal(u); } });
    if (SMOKE) runSmoke(w).catch(err => { console.error('SMOKE FAILED', err); app.exit(1); });
  });

  app.on('activate', () => { if (!windows.size) new PrismWindow(); });
  app.on('window-all-closed', () => { if (!IS_MAC || SMOKE) app.quit(); });
  app.on('before-quit', () => { for (const s of [settings, bookmarks, history, downloadsStore]) if (s) s.flush(); });
  app.on('web-contents-created', (e, wc) => {
    wc.on('will-attach-webview', ev => ev.preventDefault()); // no <webview> tags
  });
}

// ---------- headless smoke test (--smoke=<dir>) ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, ms = 15000, step = 200) {
  const end = Date.now() + ms;
  while (Date.now() < end) { try { if (await fn()) return true; } catch (e) {} await sleep(step); }
  return false;
}
async function composite(w) {
  const [W, H] = w.win.getContentSize();
  const out = Buffer.alloc(W * H * 4);
  const layers = [{ wc: w.win.webContents, x: 0, y: 0 }];
  if (w.active && !w.active.wc.isDestroyed()) { const b = w.active.view.getBounds(); layers.push({ wc: w.active.wc, x: b.x, y: b.y }); }
  if (w.overlay) { const b = w.overlay.getBounds(); layers.push({ wc: w.overlay.webContents, x: b.x, y: b.y, r: 24 }); }
  for (const L of layers) {
    const img = await L.wc.capturePage();
    const { width, height } = img.getSize();
    if (!width || !height) continue;
    const bmp = img.toBitmap(); // BGRA, premultiplied on most platforms
    for (let yy = 0; yy < height; yy++) {
      const ty = L.y + yy;
      if (ty < 0 || ty >= H) continue;
      for (let xx = 0; xx < width; xx++) {
        const tx = L.x + xx;
        if (tx < 0 || tx >= W) continue;
        if (L.r) { // mimic the view's rounded corners
          const cx = xx < L.r ? L.r - xx : xx >= width - L.r ? xx - (width - L.r - 1) : 0;
          const cy = yy < L.r ? L.r - yy : yy >= height - L.r ? yy - (height - L.r - 1) : 0;
          if (cx && cy && cx * cx + cy * cy > L.r * L.r) continue;
        }
        const si = (yy * width + xx) * 4, di = (ty * W + tx) * 4;
        const a = bmp[si + 3] / 255;
        if (a >= 0.999) { out[di] = bmp[si]; out[di + 1] = bmp[si + 1]; out[di + 2] = bmp[si + 2]; out[di + 3] = 255; }
        else if (a > 0) {
          for (let c = 0; c < 3; c++) out[di + c] = Math.min(255, Math.round(bmp[si + c] + out[di + c] * (1 - a)));
          out[di + 3] = 255;
        }
      }
    }
  }
  return nativeImage.createFromBitmap(out, { width: W, height: H }).toPNG();
}
async function runSmoke(w) {
  fs.mkdirSync(SMOKE, { recursive: true });
  const report = { app: FULL, short: SHORT, version: app.getVersion(), electron: process.versions.electron, lists: listStats, checks: {}, shots: [] };
  const killer = setTimeout(() => { report.timeout = true; fs.writeFileSync(path.join(SMOKE, 'smoke-report.json'), JSON.stringify(report, null, 2)); app.exit(2); }, 420000);
  const shot = async (name) => {
    await sleep(600);
    const png = await composite(w);
    fs.writeFileSync(path.join(SMOKE, name), png);
    report.shots.push(name);
    console.log('screenshot', name, png.length);
  };
  await w.uiReady;
  const tab = () => w.active.wc;
  report.checks.newtabLoaded = await waitFor(() => tab().getURL().startsWith(NEWTAB) && !tab().isLoading(), 20000);
  await waitFor(() => tab().executeJavaScript('document.querySelectorAll(".tile").length > 3'), 8000);
  await sleep(1200);
  report.checks.windowTitle = w.win.getTitle();
  await shot('01-newtab.png');

  // AI sidebar, with a real question to Yathin AI
  let aiResult = null;
  const aiListener = (e, ch, p) => {};
  w.ui('smoke', { action: 'aiAsk', text: 'Say hello to people trying the Prism browser, in one short friendly sentence.' });
  const okAi = await waitFor(async () => {
    aiResult = await w.win.webContents.executeJavaScript('window.__smokeAi || null');
    return aiResult && aiResult.done;
  }, 45000, 500);
  report.checks.aiSidebar = { finished: okAi, result: aiResult };
  await shot('02-ai-sidebar.png');
  w.ui('smoke', { action: 'aiClose' });
  await sleep(500);

  // Scam Guard interstitial (blocked before any network request)
  tab().loadURL('http://paypal-login-secure.xyz/signin').catch(() => {});
  report.checks.scamWarning = await waitFor(() => tab().getURL().startsWith('cueprism://warning') && !tab().isLoading(), 15000);
  await sleep(800);
  await shot('03-scam-warning.png');

  // Malware blocklist interstitial
  tab().loadURL('http://malware.testing.cueprism.invalid/').catch(() => {});
  report.checks.malwareBlock = await waitFor(() => tab().getURL().includes('k=malware') && !tab().isLoading(), 15000);
  await shot('04-malware-block.png');

  // Nine-dots apps popover
  w.newTab(NEWTAB);
  await waitFor(() => !tab().isLoading(), 10000);
  await sleep(800);
  w.toggleOverlay('apps', w.win.getContentSize()[0] - 60);
  report.checks.appsPopover = await waitFor(() => w.overlay && !w.overlay.webContents.isLoading() && w.overlay.webContents.executeJavaScript('document.querySelectorAll(".app").length'), 10000);
  await sleep(800);
  await shot('05-apps-popover.png');
  w.closeOverlay();

  // Settings page
  w.openInternal('settings');
  await waitFor(() => tab().getURL().startsWith('cueprism://settings') && !tab().isLoading(), 10000);
  await sleep(1000);
  await shot('06-settings.png');

  // Bookmarks: create a folder (through the bookmarks page IPC), rename a bookmark and delete it (through the edit popup)
  try {
    const bm = { };
    w.openInternal('bookmarks');
    await waitFor(() => tab().getURL().startsWith('cueprism://bookmarks') && !tab().isLoading(), 10000);
    const folder = await tab().executeJavaScript("cue.invoke('bookmarks:addFolder', { title: 'Smoke folder', parent: 'bar' })");
    bm.folderCreated = !!(folder && bookmarks.find(folder.id) && bookmarks.find(folder.id).node.folder);
    const game = bookmarks.findByUrl(BASE + 'games/');
    if (game && folder) bm.movedIntoFolder = bookmarks.move(game.node.id, folder.id) && bookmarks.find(folder.id).node.children.length === 1;
    bookmarksChanged();
    bm.folderOnBar = await waitFor(() => w.win.webContents.executeJavaScript('!!document.querySelector("#bookmarks-bar .bm.folder")'), 5000);
    await sleep(800);
    await shot('08-bookmarks-page.png');
    const target = bookmarks.findByUrl(BASE + 'yathinai/').node;
    w.openBookmarkEditor(target.id, 'added', w.win.getContentSize()[0] - 150);
    const ov = () => w.overlay && w.overlay.webContents;
    await waitFor(() => ov() && !ov().isLoading() && ov().executeJavaScript('!!window.__bmReady && document.querySelector("#name").value.length > 0'), 10000);
    await ov().executeJavaScript(`(() => { const n = document.querySelector('#name'); n.value = 'Yathin AI (renamed)'; n.dispatchEvent(new Event('input')); document.querySelector('#pick').click(); })()`);
    bm.renamed = await waitFor(() => (bookmarks.find(target.id) || {}).node && bookmarks.find(target.id).node.title === 'Yathin AI (renamed)', 5000);
    await sleep(700);
    await shot('bookmark-edit.png');
    await ov().executeJavaScript("document.querySelector('#remove').click()");
    bm.deleted = await waitFor(() => !bookmarks.find(target.id) && !w.overlay, 5000);
    bm.ok = !!(bm.folderCreated && bm.folderOnBar && bm.renamed && bm.deleted);
    report.checks.bookmarks = bm;
  } catch (err) { report.checks.bookmarks = { ok: false, error: String(err && err.message || err) }; }
  w.closeOverlay();

  // 1.0.3: guest mode, profile menu and new-tab wallpapers
  try {
    const wpc = {};
    report.checks.wallpaper = wpc;
    const ntp = js => tab().executeJavaScript(js);
    const ntpState = () => ntp('window.__ntp ? JSON.stringify(window.__ntp.state()) : null').then(x => x && JSON.parse(x));
    const openNtp = async () => { w.newTab(NEWTAB); await waitFor(() => tab().getURL().startsWith(NEWTAB) && !tab().isLoading() && ntp('!!window.__ntpReady'), 15000); await sleep(800); };
    account.smokeAccount(null);
    await openNtp();
    wpc.guestNote = await ntp('!document.getElementById("guest").hidden && document.getElementById("guest").textContent.includes("guest mode")');
    await shot('09-guest-note.png');
    w.toggleOverlay('profile', w.win.getContentSize()[0] - 56, { width: 340, height: 330 });
    wpc.profileGuest = await waitFor(() => w.overlay && !w.overlay.webContents.isLoading() && w.overlay.webContents.executeJavaScript('!!document.getElementById("guest-note") && !!document.getElementById("in")'), 10000);
    await sleep(600);
    await shot('10-profile-menu-guest.png');
    w.closeOverlay();
    await ntp('__ntp.openPicker("photos")');
    await sleep(1500);
    wpc.pickerLockedForGuest = await ntp('!!document.getElementById("lock") && document.getElementById("lock").textContent.includes("Sign in to change wallpaper")');
    await shot('11-picker-locked-guest.png');
    try { wallpaper.setColor('#123456'); wpc.guestCanSet = true; } catch (e) { wpc.guestCanSet = false; }
    // pretend a signed-in grown-up account (never written to disk)
    account.smokeAccount({ email: 'smoke.test@example.com', name: 'Smoke Test', kid: 0 });
    await waitFor(() => ntp('!document.getElementById("lock") && document.getElementById("guest").hidden'), 8000);
    await ntp('__ntp.openPicker("colors")');
    await sleep(800);
    wpc.swatches = await ntp('document.querySelectorAll(".sw").length');
    await shot('12-picker-colors.png');
    await ntp('document.querySelectorAll(".sw")[5 * 12 + 4].click()');
    wpc.colorApplied = await waitFor(async () => { const st = await ntpState(); return st && st.wp && st.wp.type === 'color'; }, 8000);
    await ntp('__ntp.openPicker("photos")');
    wpc.photosListed = await waitFor(() => ntp('document.querySelectorAll(".ph").length'), 8000) && await ntp('document.querySelectorAll(".ph").length');
    await waitFor(() => ntp('[...document.querySelectorAll(".ph img")].slice(0, 6).every(i => i.complete && i.naturalWidth > 0)'), 20000);
    await sleep(800);
    await shot('13-picker-photos.png');
    await ntp('document.querySelector(".ph[data-id=\\"1015\\"]") ? document.querySelector(".ph[data-id=\\"1015\\"]").click() : document.querySelectorAll(".ph")[3].click()');
    wpc.photoApplied = await waitFor(async () => { const st = await ntpState(); return st && st.wp && st.wp.type === 'photo'; }, 60000, 500);
    const cur = wallpaper.current();
    wpc.photo = cur && { id: cur.id, author: cur.author, size: cur.size, bytes: cur.file ? fs.statSync(path.join(app.getPath('userData'), 'wallpapers', cur.file)).size : 0 };
    await ntp('__ntp.closePicker()');
    await waitFor(() => ntp('(() => { const u = getComputedStyle(document.getElementById("wp")).backgroundImage.match(/url\\("(.+)"\\)/); if (!u) return false; const i = new Image(); i.src = u[1]; return i.decode().then(() => true, () => false); })()'), 10000);
    await sleep(900);
    wpc.creditShown = await ntp('!document.getElementById("credit").hidden && document.getElementById("credit").textContent');
    await shot('14-photo-applied.png');
    await ntp('__ntp.openPicker("ai")');
    await sleep(500);
    await ntp(`(() => { const q = document.getElementById('ai-q'); q.value = 'A calm turquoise lagoon at sunrise with soft pink clouds'; q.dispatchEvent(new Event('input')); })()`);
    await sleep(400);
    await shot('15-picker-ai.png');
    await ntp('document.getElementById("ai-go").click()');
    wpc.aiResult = await waitFor(async () => { const st = await ntpState(); return st && st.wp && st.wp.type === 'ai'; }, 130000, 1000) ? 'generated' : await ntp('document.getElementById("ai-status") && document.getElementById("ai-status").textContent');
    if (wpc.aiResult === 'generated') { const c = wallpaper.current(); wpc.aiVia = c && c.via; }
    await sleep(800);
    await shot('16-ai-generating-or-done.png');
    if (wpc.aiResult === 'generated') {
      await ntp('__ntp.closePicker()');
      await sleep(1500);
      await shot('17-ai-applied.png');
    }
    // kid-safe filter for under-18 (and unknown-age) accounts
    account.smokeAccount({ email: 'smoke.kid@example.com', name: 'Smoke Kid', kid: 1 });
    try { await wallpaper.makeAi('a scary zombie holding a gun', 'photo'); wpc.kidFilter = false; } catch (e) { wpc.kidFilter = e.code === 'kid'; wpc.kidMessage = e.message; }
    wpc.kidAllowsSafe = wallpaper.kidCheck('a rainbow over sunflower fields') === null;
    account.smokeAccount(null);
    await sleep(500);
    wpc.guestAgainDefault = await ntp('!document.body.classList.contains("has-wp")');
    wpc.ok = !!(wpc.guestNote && wpc.profileGuest && wpc.pickerLockedForGuest && wpc.guestCanSet === false && wpc.swatches === 300 && wpc.colorApplied && wpc.photosListed === 900 && wpc.photoApplied && wpc.kidFilter && wpc.guestAgainDefault);
  } catch (err) { report.checks.wallpaper = Object.assign(report.checks.wallpaper || {}, { ok: false, error: String(err && err.message || err) }); }

  // 1.0.5: Sign in with Google runs in the system browser through a 127.0.0.1 loopback listener.
  try {
    const si = {};
    report.checks.signin = si;
    account.smokeAccount(null);
    let opened = null, opens = 0;
    const p = account.signIn(w.win, { open: u => { opened = u; opens++; } });
    si.waitWindow = await waitFor(() => { const pd = account.pendingSignIn(); return pd && pd.win && !pd.win.isDestroyed() && pd.win.isVisible(); }, 10000);
    const pd = account.pendingSignIn();
    si.openedUrl = /^https:\/\/yathinlooops\.pages\.dev\/yathinai\/prism-signin\?port=\d+&state=[a-f0-9]{48}$/.test(opened || '');
    await sleep(600);
    si.waitText = await pd.win.webContents.executeJavaScript('document.body.innerText').then(t => t.includes('Finish signing in in your browser') && t.includes('Cancel') && t.includes('Open the page again'));
    try { fs.writeFileSync(path.join(SMOKE, '20-signin-wait.png'), (await pd.win.webContents.capturePage()).toPNG()); } catch (e) {}
    const bad = await fetch(`http://127.0.0.1:${pd.port}/cb?state=${'0'.repeat(48)}&cred=a.b.c`).then(r => r.status).catch(e => String(e));
    si.badStateRejected = bad === 403;
    await pd.win.webContents.executeJavaScript("document.querySelectorAll('button')[0].click()");
    await sleep(500);
    si.reopened = opens === 2 && account.pendingSignIn() !== null;
    await pd.win.webContents.executeJavaScript("document.querySelectorAll('button')[1].click()");
    const r = await Promise.race([p, sleep(5000).then(() => null)]);
    si.cancelled = !!(r && r.cancelled && !r.signedIn);
    si.closed = !account.pendingSignIn() && pd.win.isDestroyed();
    si.ok = !!(si.waitWindow && si.openedUrl && si.waitText && si.badStateRejected && si.reopened && si.cancelled && si.closed);
  } catch (err) { report.checks.signin = Object.assign(report.checks.signin || {}, { ok: false, error: String(err && err.message || err) }); }
  w.closeOverlay();

  // Dark theme new tab
  setSetting('theme', 'dark');
  w.openInternal('history');
  await waitFor(() => !tab().isLoading(), 8000);
  w.newTab(NEWTAB);
  await waitFor(() => !tab().isLoading(), 8000);
  await sleep(1200);
  await shot('07-newtab-dark.png');

  report.checks.omniboxResolve = { search: resolveInput('hello world'), url: resolveInput('example.com'), local: resolveInput('localhost:3000') };
  report.checks.googleDefault = resolveInput('hello world') === 'https://www.google.com/search?q=hello%20world';
  report.checks.userAgent = w.active ? w.active.wc.getUserAgent() : app.userAgentFallback;
  report.checks.plainChromeUA = !/Electron|CuePrism|Cue Prism/i.test(report.checks.userAgent);
  fs.writeFileSync(path.join(SMOKE, 'smoke-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  clearTimeout(killer);
  app.exit(report.checks.newtabLoaded ? 0 : 1);
}
