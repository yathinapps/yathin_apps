// Auto-update for Cue Prism.
// Finds the newest GitHub release tagged cue-prism-v* in yathinapps/yathin_apps and uses that
// release's download folder as a "generic" electron-updater feed (latest.yml, latest-linux.yml, ...).
// NSIS installer and AppImage: download quietly, then show "Update ready — Restart".
// Portable, deb and mac: show "Update available" with a link to the release.
const { app, net } = require('electron');

const OWNER = 'yathinapps', REPO = 'yathin_apps', PREFIX = 'cue-prism-v';
const FIRST_CHECK_MS = 8000;
const INTERVAL_MS = 6 * 60 * 60 * 1000;

let state = { kind: 'idle', message: '', version: null, url: null };
let hooks = { onState: () => {}, openUrl: () => {} };
let autoUpdater = null;
let started = false;
let busy = null;

function installKind() {
  if (process.platform === 'win32') return process.env.PORTABLE_EXECUTABLE_DIR ? 'link' : 'auto'; // portable vs NSIS
  if (process.platform === 'linux') return process.env.APPIMAGE ? 'auto' : 'link';                  // AppImage vs deb
  return 'link';                                                                                     // mac (unsigned dmg)
}

function cmp(a, b) {
  const pa = String(a).split(/[.-]/).map(x => parseInt(x, 10) || 0);
  const pb = String(b).split(/[.-]/).map(x => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

function setState(s) {
  state = Object.assign({}, state, s);
  try { hooks.onState(state); } catch (e) {}
}

async function newestRelease() {
  const res = await net.fetch(`https://api.github.com/repos/${OWNER}/${REPO}/releases?per_page=50`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'cue-prism-updater' }
  });
  if (!res.ok) throw new Error('GitHub answered ' + res.status);
  const list = await res.json();
  const rel = list
    .filter(r => r && !r.draft && !r.prerelease && typeof r.tag_name === 'string' && r.tag_name.startsWith(PREFIX))
    .map(r => ({ tag: r.tag_name, version: r.tag_name.slice(PREFIX.length), url: r.html_url }))
    .sort((a, b) => cmp(b.version, a.version))[0];
  if (!rel) return null;
  rel.feed = `https://github.com/${OWNER}/${REPO}/releases/download/${rel.tag}/`;
  return rel;
}

function getAutoUpdater() {
  if (autoUpdater) return autoUpdater;
  autoUpdater = require('electron-updater').autoUpdater;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;
  autoUpdater.on('update-downloaded', info => setState({ kind: 'ready', version: info && info.version, message: `Prism ${info && info.version} is ready — restart to update` }));
  autoUpdater.on('download-progress', p => setState({ kind: 'downloading', message: `Downloading update… ${Math.round(p.percent || 0)}%` }));
  autoUpdater.on('error', err => { if (state.kind !== 'ready') setState({ kind: 'error', message: 'Update check failed: ' + (err && err.message ? err.message.split('\n')[0] : err) }); });
  return autoUpdater;
}

async function check() {
  if (state.kind === 'ready') return state;
  const current = app.getVersion();
  setState({ kind: 'checking', message: 'Checking for updates…' });
  const rel = await newestRelease();
  if (!rel || cmp(rel.version, current) <= 0) {
    setState({ kind: 'none', message: `Prism is up to date (${current})`, version: current, url: rel ? rel.url : null });
    return state;
  }
  if (installKind() === 'auto' && app.isPackaged) {
    const au = getAutoUpdater();
    au.setFeedURL({ provider: 'generic', url: rel.feed });
    setState({ kind: 'downloading', message: `Downloading Prism ${rel.version}…`, version: rel.version, url: rel.url });
    await au.checkForUpdates();
    return state;
  }
  setState({ kind: 'available', message: `Update available: Prism ${rel.version}`, version: rel.version, url: rel.url });
  return state;
}

function checkNow() {
  if (!busy) busy = check().catch(e => { setState({ kind: 'error', message: 'Update check failed: ' + (e && e.message || e) }); return state; }).finally(() => { busy = null; });
  return busy;
}

function init(h) {
  hooks = Object.assign(hooks, h || {});
  if (started) return;
  started = true;
  setTimeout(checkNow, FIRST_CHECK_MS);
  setInterval(checkNow, INTERVAL_MS);
}

function status() { return Object.assign({ current: app.getVersion(), mode: installKind() }, state); }

function restart() {
  if (state.kind === 'ready' && autoUpdater) {
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
    return true;
  }
  if (state.url) hooks.openUrl(state.url);
  return false;
}

module.exports = { init, checkNow, status, restart };
