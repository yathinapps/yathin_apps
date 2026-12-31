// Robot Studio desktop app: tells the page it runs in the Windows app, and draws the app's own robot picker
// (USB port / Bluetooth / USB device) when the page asks to connect. Made by Yathin Pedamallu.
"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("yaiApp", { kind: "robot-studio-windows", store: true });

const TEXT = {
  serial: { title: "🔌 Pick your robot's USB port", empty: "No USB ports yet. Plug your robot in with a data USB cable (some cables only charge). It shows up here by itself." },
  bluetooth: { title: "🔵 Pick your Bluetooth robot", empty: "Looking for Bluetooth robots… Turn your robot on and keep it close to the computer." },
  usb: { title: "🧩 Pick your USB device", empty: "No USB devices yet. Plug your robot in. It shows up here by itself." },
  hid: { title: "🧩 Pick your USB device", empty: "No USB devices yet. Plug your robot in. It shows up here by itself." }
};
const CSS = `
:host{all:initial}
.bg{border:0;padding:0;background:transparent;max-width:none;max-height:none;overflow:visible;font:400 15px/22px "Roboto","Segoe UI",system-ui,sans-serif;color:#1d1b20}
.bg::backdrop{background:rgba(29,27,32,.45)}
.card{background:#fef7ff;border-radius:28px;width:min(480px,92vw);max-height:80vh;display:flex;flex-direction:column;padding:24px;box-shadow:0 8px 32px rgba(0,0,0,.28);box-sizing:border-box}
h2{margin:0 0 6px;font:500 22px/28px inherit;font-family:inherit}
.hint{margin:0 0 14px;color:#49454f;font-size:14px}
ul{list-style:none;margin:0;padding:0;overflow:auto;flex:1;min-height:72px;border-radius:16px;background:#f3edf7}
li{padding:12px 16px;cursor:pointer;border-bottom:1px solid #e7e0ec;display:flex;flex-direction:column}
li:last-child{border-bottom:0}
li:hover{background:#ece6f0}
li.on{background:#e8def8}
li b{font-weight:500}
li small{color:#49454f;font-size:12px}
.empty{padding:18px 16px;color:#49454f;font-size:14px}
.spin{display:inline-block;width:14px;height:14px;border:2px solid #6750a4;border-right-color:transparent;border-radius:50%;animation:s 1s linear infinite;vertical-align:-2px;margin-right:8px}
@keyframes s{to{transform:rotate(360deg)}}
.row{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}
button{font:500 14px/20px inherit;font-family:inherit;border:0;border-radius:20px;padding:10px 24px;cursor:pointer;background:none;color:#6750a4}
button.pri{background:#6750a4;color:#fff}
button:disabled{opacity:.38;cursor:default}
`;
let host = null, cur = null;
function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e }
function draw() {
  if (!cur) return;
  const root = host.shadowRoot, ul = root.querySelector("ul"), ok = root.querySelector(".pri");
  ul.textContent = "";
  if (!cur.items.length) { const d = el("li", "empty"); d.style.cursor = "default"; if (cur.kind === "bluetooth") d.append(el("span", "spin")); d.append(document.createTextNode(TEXT[cur.kind].empty)); ul.append(d) }
  for (const it of cur.items) {
    const li = el("li", it.id === cur.sel ? "on" : ""); li.append(el("b", "", it.label)); if (it.sub) li.append(el("small", "", it.sub));
    li.onclick = () => { cur.sel = it.id; draw() };
    li.ondblclick = () => { cur.sel = it.id; choose() };
    ul.append(li);
  }
  ok.disabled = !cur.items.some(i => i.id === cur.sel);
}
function choose(cancel) { if (!cur) return; ipcRenderer.send("rs-picked", { id: cur.id, choice: cancel ? null : cur.sel }); hide() }
function hide() { if (host) host.remove(); host = null; cur = null; removeEventListener("keydown", key, true) }
function key(e) { if (!cur) return; if (e.key === "Escape") { e.preventDefault(); choose(true) } else if (e.key === "Enter" && cur.sel) { e.preventDefault(); choose() } }
function show(m) {
  hide();
  cur = { id: m.id, kind: m.kind, items: m.items || [], sel: (m.items && m.items.length === 1) ? m.items[0].id : null };
  host = document.createElement("rs-robot-picker");
  const root = host.attachShadow({ mode: "open" }), st = el("style"); st.textContent = CSS;
  const bg = el("dialog", "bg"), card = el("div", "card");   // a modal <dialog> sits above the page's own open dialogs
  card.setAttribute("role", "dialog"); card.setAttribute("aria-label", TEXT[m.kind].title);
  card.append(el("h2", "", TEXT[m.kind].title), el("p", "hint", "Choose it below, then press Connect. Robot Studio remembers it for next time."), el("ul"));
  const row = el("div", "row"), no = el("button", "", "Cancel"), yes = el("button", "pri", "Connect");
  no.onclick = () => choose(true); yes.onclick = () => choose();
  row.append(no, yes); card.append(row); bg.append(card); root.append(st, bg);
  bg.addEventListener("click", e => { if (e.target === bg) choose(true) });
  bg.addEventListener("cancel", e => { e.preventDefault(); choose(true) });
  (document.body || document.documentElement).append(host);
  try { bg.showModal() } catch (e) { bg.setAttribute("open", "") }
  addEventListener("keydown", key, true);
  draw();
}
ipcRenderer.on("rs-pick", (e, m) => show(m));
ipcRenderer.on("rs-pick-update", (e, m) => { if (cur && cur.id === m.id) { cur.items = m.items || []; if (!cur.sel && cur.items.length === 1) cur.sel = cur.items[0].id; draw() } });
ipcRenderer.on("rs-pick-close", (e, m) => { if (cur && cur.id === m.id) hide() });
