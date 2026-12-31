// Robot Studio desktop app (Windows). Made by Yathin Pedamallu, a 10-year-old developer, as part of Yathin Looops.
// A real app: Robot Studio's files are bundled inside it (site/), shown in its own Chromium engine (Electron), so
// USB (Web Serial, WebUSB, WebHID) and Bluetooth (Web Bluetooth) robots work through the app's own device picker.
// Only things that need the internet use it: Yathin AI (the AI helper), Google sign-in, fonts, picture search.
// No self-update, no copying itself anywhere, no shortcuts of its own (the Microsoft Store install adds the Start entry).
"use strict";
const { app, BrowserWindow, session, net, shell, ipcMain, Menu } = require("electron");
const path = require("path"), fs = require("fs");

const HOST = "yathinlooops.com";
const START = "https://" + HOST + "/yathinai/robot/studio/?app=win";
const SITE = path.join(__dirname, "site");
const argv = process.argv.slice(1);
const argVal = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null };
const SMOKE = argVal("--smoke");          // CI: folder for screenshots + results.json, then quit
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp",
  ".ico": "image/x-icon", ".cur": "image/x-icon", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
  ".ino": "text/plain; charset=utf-8", ".py": "text/plain; charset=utf-8", ".zip": "application/zip" };

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on("second-instance", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus() } });

const ours = u => { try { const x = new URL(u); return x.protocol === "https:" && (x.hostname === HOST || x.hostname === "www." + HOST) } catch (e) { return false } };
const google = u => { try { const x = new URL(u); return x.protocol === "https:" && x.hostname === "accounts.google.com" } catch (e) { return false } };

// ---- bundled files: https://yathinlooops.com/<path> is answered from site/<path> when the app carries it ----
function bundled(req) {
  if (req.method !== "GET" || !ours(req.url)) return null;
  let p = decodeURIComponent(new URL(req.url).pathname);
  if (p === "/yathinai/robot/studio/sw.js") return new Response("", { status: 404 });   // the app is already offline; no web service worker
  if (p.endsWith("/")) p += "index.html";
  const f = path.normalize(path.join(SITE, p));
  if (!f.startsWith(SITE + path.sep)) return null;
  try { if (!fs.statSync(f).isFile()) return null } catch (e) { return null }
  return new Response(fs.readFileSync(f), { headers: { "content-type": MIME[path.extname(f).toLowerCase()] || "application/octet-stream", "cache-control": "no-store" } });
}

// ---- remembered devices (so a robot you picked once reconnects next time without the picker) ----
let devFile, devs = [];
const devKey = d => [d.deviceType, d.vendorId || d.usbVendorId || "", d.productId || d.usbProductId || "", d.serialNumber || "", d.deviceId && d.deviceType === "bluetooth" ? d.deviceId : ""].join("|");
function remember(type, d) { const k = devKey(Object.assign({ deviceType: type }, d)); if (!devs.includes(k)) { devs.push(k); try { fs.writeFileSync(devFile, JSON.stringify(devs)) } catch (e) { } } }

// ---- the in-app device picker (drawn by preload.js inside the window) ----
let pick = null, pickSeq = 0;
const smokeLog = { pickers: [] };
function openPick(wc, kind, items, done) {
  if (pick) { try { pick.done(null) } catch (e) { } }
  pick = { id: ++pickSeq, wc, kind, items, done };
  smokeLog.pickers.push({ kind, count: items.length, at: Date.now() });
  wc.send("rs-pick", { id: pick.id, kind, items: items.map(view) });
  if (SMOKE && smokeHold !== true) setTimeout(() => { if (pick && pick.id === pickSeq) closePick(null) }, smokeHold || 1500);
}
function updatePick(kind, items) { if (!pick || pick.kind !== kind) return; pick.items = items; pick.wc.send("rs-pick-update", { id: pick.id, items: items.map(view) }) }
function closePick(choice) { if (!pick) return; const p = pick; pick = null; try { p.wc.send("rs-pick-close", { id: p.id }) } catch (e) { } p.done(choice) }
ipcMain.on("rs-picked", (e, m) => { if (pick && m && m.id === pick.id) closePick(m.choice || null) });
const hex = n => n == null ? "" : ("0000" + Number(n).toString(16)).slice(-4);
function view(it) { return { id: it.id, label: it.label, sub: it.sub || "" } }
const serialItems = list => list.map(p => ({ id: p.portId, label: p.displayName || p.portName || "Serial port", sub: [p.portName, p.vendorId ? "USB " + hex(p.vendorId) + ":" + hex(p.productId) : ""].filter(Boolean).join("  ·  "), raw: p }));
const hidItems = list => list.map(d => ({ id: d.deviceId, label: d.name || "USB device", sub: "USB " + hex(d.vendorId) + ":" + hex(d.productId), raw: d }));
const usbItems = list => list.map(d => ({ id: d.deviceId, label: d.productName || d.manufacturerName || "USB device", sub: [d.manufacturerName, "USB " + hex(d.vendorId) + ":" + hex(d.productId)].filter(Boolean).join("  ·  "), raw: d }));
const btItems = list => list.map(d => ({ id: d.deviceId, label: d.deviceName || "Unnamed Bluetooth device", sub: d.deviceName ? "" : d.deviceId, raw: d }));

function setupSession(ses) {
  ses.setUserAgent(ses.getUserAgent().split(" ").filter(t => !/^(Electron|RobotStudio|robot-studio|Robot)\//i.test(t)).join(" "));
  ses.protocol.handle("https", req => bundled(req) || net.fetch(req, { bypassCustomProtocolHandlers: true }));

  const DEVICE_PERMS = ["serial", "hid", "usb", "bluetooth"];
  ses.setPermissionCheckHandler((wc, perm, origin) => (ours(origin) && (DEVICE_PERMS.includes(perm) || ["clipboard-read", "clipboard-sanitized-write", "media", "fullscreen"].includes(perm))) || (google(origin) && perm !== "media"));
  ses.setPermissionRequestHandler((wc, perm, cb, d) => {
    const url = (d && (d.requestingUrl || d.securityOrigin)) || "";
    if (perm === "media") return cb(ours(url) && !!d.mediaTypes && d.mediaTypes.every(t => t === "audio"));   // recording a sound on the Stage: microphone only
    cb(ours(url) && ["clipboard-read", "clipboard-sanitized-write", "fullscreen"].concat(DEVICE_PERMS).includes(perm));
  });
  ses.setDevicePermissionHandler(d => ours(d.origin) && devs.includes(devKey(Object.assign({ deviceType: d.deviceType }, d.device))));

  // USB cable robots (Web Serial): micro:bit, Arduino, ESP32, Pico...
  let serialList = [];
  ses.on("select-serial-port", (e, list, wc, cb) => {
    e.preventDefault(); serialList = serialItems(list);
    openPick(wc, "serial", serialList, id => { const it = serialList.find(x => x.id === id); if (it) remember("serial", it.raw); cb(it ? it.id : "") });
  });
  ses.on("serial-port-added", (e, port) => { serialList = serialList.filter(x => x.id !== port.portId).concat(serialItems([port])); updatePick("serial", serialList) });
  ses.on("serial-port-removed", (e, port) => { serialList = serialList.filter(x => x.id !== port.portId); updatePick("serial", serialList) });
  // WebHID / WebUSB (some robot kits use them)
  let hidList = [], usbList = [];
  ses.on("select-hid-device", (e, d, cb) => {
    e.preventDefault(); hidList = hidItems(d.deviceList || []);
    openPick(BrowserWindow.getAllWindows()[0].webContents, "hid", hidList, id => { const it = hidList.find(x => x.id === id); if (it) remember("hid", it.raw); cb(it ? it.id : null) });
  });
  ses.on("hid-device-added", (e, d) => { hidList = hidList.filter(x => x.id !== d.device.deviceId).concat(hidItems([d.device])); updatePick("hid", hidList) });
  ses.on("hid-device-removed", (e, d) => { hidList = hidList.filter(x => x.id !== d.device.deviceId); updatePick("hid", hidList) });
  ses.on("select-usb-device", (e, d, cb) => {
    e.preventDefault(); usbList = usbItems(d.deviceList || []);
    openPick(BrowserWindow.getAllWindows()[0].webContents, "usb", usbList, id => { const it = usbList.find(x => x.id === id); if (it) remember("usb", it.raw); cb(it ? it.id : undefined) });
  });
  ses.on("usb-device-added", (e, dev) => { usbList = usbList.filter(x => x.id !== dev.deviceId).concat(usbItems([dev])); updatePick("usb", usbList) });
  ses.on("usb-device-removed", (e, dev) => { usbList = usbList.filter(x => x.id !== dev.deviceId); updatePick("usb", usbList) });
  // Bluetooth pairing prompts (Windows): "just works" / confirm pairings are accepted, a PIN pairing is not supported here
  ses.setBluetoothPairingHandler((d, cb) => cb(d.pairingKind === "confirm" ? { confirmed: true } : { confirmed: false }));
}

function bluetoothFor(wc) {
  // Web Bluetooth: Chromium keeps calling this while it scans; the picker list grows as robots are found
  let btCb = null, btList = [];
  wc.on("select-bluetooth-device", (e, list, cb) => {
    e.preventDefault(); btCb = cb; btList = btItems(list);
    if (pick && pick.kind === "bluetooth") return updatePick("bluetooth", btList);
    openPick(wc, "bluetooth", btList, id => { const it = btList.find(x => x.id === id); const f = btCb; btCb = null; if (it) remember("bluetooth", it.raw); if (f) f(it ? it.id : "") });
  });
}

function createWindow() {
  const win = new BrowserWindow(Object.assign({
    width: 1400, height: 900, minWidth: 900, minHeight: 600, show: false, title: "Robot Studio", backgroundColor: "#fef7ff",
    icon: path.join(__dirname, "robotstudio.ico"), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  }, SMOKE ? { x: 0, y: 0, width: 1920, height: 1080, frame: false, resizable: false } : {}));   // CI: Store screenshots at 1920x1080
  const wc = win.webContents;
  bluetoothFor(wc);
  wc.setWindowOpenHandler(({ url }) => {
    if (google(url)) return { action: "allow", overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true, title: "Sign in with Google" } };
    if (/^https?:\/\//.test(url) || /^mailto:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (e, url) => { if (ours(url) && new URL(url).pathname.startsWith("/yathinai/robot/studio/")) return; e.preventDefault(); if (/^https?:\/\//.test(url)) shell.openExternal(url) });
  wc.on("render-process-gone", (e, d) => { if (!SMOKE && d.reason !== "clean-exit") wc.reload() });
  win.once("ready-to-show", () => win.show());
  win.loadURL(START);
  return win;
}

// ---- CI smoke test: load, check the device APIs and pickers, take Store screenshots, write results.json ----
let smokeHold = 1500;
async function smoke(win) {
  const out = path.resolve(SMOKE); fs.mkdirSync(out, { recursive: true });
  const wc = win.webContents, R = { version: app.getVersion(), electron: process.versions.electron, chrome: process.versions.chrome, arch: process.arch, steps: {} };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const js = (code, gesture) => wc.executeJavaScript(code, !!gesture);
  const shot = async n => { const img = await wc.capturePage(); fs.writeFileSync(path.join(out, n + ".png"), img.toPNG()); R.steps["shot_" + n] = img.getSize() };
  const finish = code => { fs.writeFileSync(path.join(out, "results.json"), JSON.stringify(R, null, 2)); console.log(JSON.stringify(R, null, 2)); app.exit(code) };
  setTimeout(() => { R.error = "timeout"; finish(3) }, 150000);
  try {
    await new Promise(r => wc.isLoading() ? wc.once("did-finish-load", r) : r());
    for (let i = 0; i < 40 && !(await js("!!(window.Blockly && document.querySelector('.blocklySvg'))")); i++) await sleep(500);
    await sleep(2500);
    await js("(document.getElementById('rClose') || {click(){}}).click()", true); await sleep(600);   // first-visit "Which robot?" dialog: keep the Simulator
    R.page = await js(`({ url: location.href, title: document.title, blockly: !!window.Blockly, blocks: document.querySelectorAll('.blocklyDraggable').length,
      serial: !!navigator.serial, bluetooth: !!navigator.bluetooth, usb: !!navigator.usb, hid: !!navigator.hid, app: !!window.yaiApp,
      getApp: (document.getElementById('getAppBtn')||{style:{}}).style.display, bundled: performance.getEntriesByType('resource').filter(e => e.name.includes('/robot/studio/')).length })`);
    await shot("1-blocks");
    // run the program in the simulator
    await js("document.getElementById('run').click()", true); await sleep(3500); await shot("2-running"); await js("document.getElementById('stop').click()", true);
    // USB robot picker (Web Serial -> select-serial-port -> in-app picker)
    smokeHold = true;
    await js("(function(){ const m = document.getElementById('mode'); m.value = 'serial'; m.dispatchEvent(new Event('change', { bubbles: true })) })()", true); await sleep(500);
    const serialP = js("navigator.serial.requestPort().then(p => 'picked', e => 'rejected: ' + e.name + ': ' + e.message)", true);
    await sleep(2000); R.steps.serialPickerShown = !!(pick && pick.kind === "serial"); R.steps.serialPorts = pick ? pick.items.map(view) : null;
    R.steps.pickerOnTop = await js("(() => { const h = document.querySelector('rs-robot-picker'); const d = h && h.shadowRoot.querySelector('dialog'); return !!(d && d.open && d.matches(':modal')) })()");
    await shot("3-usb-picker"); closePick(null); R.steps.serial = await serialP;
    await js("(function(){ const m = document.getElementById('mode'); m.value = 'sim'; m.dispatchEvent(new Event('change', { bubbles: true })) })()", true); await sleep(500);
    smokeHold = 1500;
    // Bluetooth (the runner has no radio: Chromium answers "adapter not available"; with a radio the picker opens)
    R.steps.bluetooth = await Promise.race([js("navigator.bluetooth.requestDevice({ acceptAllDevices: true }).then(d => 'picked', e => 'rejected: ' + e.name + ': ' + e.message)", true), sleep(20000).then(() => "no answer in 20 s")]);
    R.steps.bluetoothAvailability = await js("navigator.bluetooth.getAvailability ? navigator.bluetooth.getAvailability() : 'n/a'");
    R.steps.usb = await Promise.race([js("navigator.usb.requestDevice({ filters: [] }).then(d => 'picked', e => 'rejected: ' + e.name + ': ' + e.message)", true), sleep(10000).then(() => "no answer")]);
    R.steps.hid = await Promise.race([js("navigator.hid.requestDevice({ filters: [] }).then(d => 'picked: ' + d.length, e => 'rejected: ' + e.name + ': ' + e.message)", true), sleep(10000).then(() => "no answer")]);
    // Code tab, Stage tab, AI helper
    await js("document.querySelector('[data-p=pyP]').click()", true); await sleep(1200); await shot("4-code");
    await js("document.querySelector('[data-p=stageP]').click()", true); await sleep(2000); await shot("5-stage");
    await js("document.querySelector('[data-p=simP]').click()", true);
    await js("document.getElementById('aiBtn').click()", true); await sleep(1500);
    // the AI helper still asks Yathin AI online (guest): explain the program
    await js("[...document.querySelectorAll('.aih-chip')].find(b => /Explain/.test(b.textContent)).click()", true);
    for (let i = 0; i < 40; i++) { await sleep(1000); R.steps.ai = await js("(document.querySelector('.aih-log') || {}).innerText || ''"); if (R.steps.ai.length > 60 && !/is thinking/i.test(R.steps.ai)) break }
    R.steps.ai = R.steps.ai.slice(0, 600);
    await shot("6-ai-helper");
    R.pickers = smokeLog.pickers;
    R.ok = !!(R.page.blockly && R.page.serial && R.page.bluetooth && R.steps.serialPickerShown && R.steps.pickerOnTop && /^rejected: NotFoundError/.test(R.steps.serial));
    finish(R.ok ? 0 : 1);
  } catch (e) { R.error = String(e && e.stack || e); finish(2) }
}

Menu.setApplicationMenu(null);
app.whenReady().then(() => {
  devFile = path.join(app.getPath("userData"), "devices.json");
  try { devs = JSON.parse(fs.readFileSync(devFile, "utf8")) } catch (e) { devs = [] }
  setupSession(session.defaultSession);
  const win = createWindow();
  if (SMOKE) smoke(win);
});
app.on("window-all-closed", () => app.quit());
