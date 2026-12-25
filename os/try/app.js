/* Try Yathin OS in your browser — a simulated Yathin OS desktop, all client-side.
   Part of Yathin Looops · Created by Yathin Pedamallu */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (k === "class") el.className = v;
      else if (k === "html") el.innerHTML = v;
      else if (k === "text") el.textContent = v;
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) el.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return el;
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  var VERSION = "0.2.1";
  var SITE = "https://yathinlooops.pages.dev";
  var SITE_HOSTS = ["yathinlooops.pages.dev", "www.yathinlooops.pages.dev", location.host];
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem("yos-try-" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem("yos-try-" + k, JSON.stringify(v)); } catch (e) {} }
  };
  var S = {
    dark: store.get("dark", false), wall: store.get("wall2", "yathin"), accent: store.get("accent", "#6750a4"),
    animate: store.get("animate", true), kids: false, volume: 60, brightness: 100,
    wifi: { on: true, connected: null, connecting: null, known: {} },
    shield: { firewall: true, updates: true, safe: true, block: true, copy: true, remote: true }
  };
  if (typeof S.wall !== "string" || !Object.prototype.hasOwnProperty.call(YWall.DESIGNS, S.wall)) S.wall = "yathin";
  if (typeof S.accent !== "string" || !/^#[0-9a-f]{6}$/i.test(S.accent)) S.accent = "#6750a4";
  S.dark = S.dark === true; S.animate = S.animate !== false;
  var small = function () { return window.innerWidth < 760 || window.innerHeight < 520; };
  document.body.classList.toggle("small", small() || matchMedia("(pointer: coarse)").matches);

  /* ---------------- Icons ---------------- */
  var A = "assets/";
  var SVG = {
    grid: '<svg viewBox="0 0 24 24"><path d="M4 4h4v4H4zm6 0h4v4h-4zm6 0h4v4h-4zM4 10h4v4H4zm6 0h4v4h-4zm6 0h4v4h-4zM4 16h4v4H4zm6 0h4v4h-4zm6 0h4v4h-4z"/></svg>',
    min: '<svg viewBox="0 0 10 10"><path d="M1.5 7.5h7"/></svg>',
    max: '<svg viewBox="0 0 10 10"><rect x="1.5" y="1.5" width="7" height="7" rx="1"/></svg>',
    close: '<svg viewBox="0 0 10 10"><path d="M2 2l6 6M8 2l-6 6"/></svg>',
    back: '<svg viewBox="0 0 24 24"><path d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z"/></svg>',
    fwd: '<svg viewBox="0 0 24 24"><path d="M4 11h12.2l-5.6-5.6L12 4l8 8-8 8-1.4-1.4 5.6-5.6H4z"/></svg>',
    reload: '<svg viewBox="0 0 24 24"><path d="M17.7 6.3A8 8 0 1 0 20 12h-2a6 6 0 1 1-1.8-4.2L13 11h7V4z"/></svg>',
    home: '<svg viewBox="0 0 24 24"><path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"/></svg>',
    search: '<svg viewBox="0 0 24 24"><path d="M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><path d="M18 8h-1V6A5 5 0 0 0 7 6v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2zM9 6a3 3 0 0 1 6 0v2H9z"/></svg>',
    spark: '<svg viewBox="0 0 24 24"><path d="M12 2c.8 4.8 2.8 6.8 7.6 7.6v.8C14.8 11.2 12.8 13.2 12 18h-.8C10.4 13.2 8.4 11.2 3.6 10.4v-.8C8.4 8.8 10.4 6.8 11.2 2z"/></svg>',
    apps: '<svg viewBox="0 0 24 24"><path d="M4 8h4V4H4zm6 12h4v-4h-4zm-6 0h4v-4H4zm0-6h4v-4H4zm6 0h4v-4h-4zm6-10v4h4V4zm-6 4h4V4h-4zm6 6h4v-4h-4zm0 6h4v-4h-4z"/></svg>',
    personalize: '<svg viewBox="0 0 24 24"><path d="M21 3H3a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5v2h8v-2h5a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 14H3V5h18z"/></svg>',
    wifi: '<svg viewBox="0 0 24 24"><path d="M12 20l3.5-4.4a5.6 5.6 0 0 0-7 0zM4.2 10.3l1.8 2.3a9.6 9.6 0 0 1 12 0l1.8-2.3a12.6 12.6 0 0 0-15.6 0zM1 6.3l1.9 2.3a14.6 14.6 0 0 1 18.2 0L23 6.3a17.6 17.6 0 0 0-22 0z"/></svg>',
    shield: '<svg viewBox="0 0 24 24"><path d="M12 1L3 5v6c0 5.5 3.8 10.7 9 12 5.2-1.3 9-6.5 9-12V5zm-2 16l-4-4 1.4-1.4L10 14.2l6.6-6.6L18 9z"/></svg>',
    kids: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-3.5 7a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zm7 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM12 18a5.5 5.5 0 0 1-5.1-3.5h10.2A5.5 5.5 0 0 1 12 18z"/></svg>',
    info: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2zm0-8h-2V7h2z"/></svg>',
    vol: '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>',
    sun: '<svg viewBox="0 0 24 24"><path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v3h-2zm0 19h2v3h-2zM1 11h3v2H1zm19 0h3v2h-3zM4.2 5.6l1.4-1.4 2.1 2.1-1.4 1.4zm12.1 12.1l1.4-1.4 2.1 2.1-1.4 1.4zM18.4 4.2l1.4 1.4-2.1 2.1-1.4-1.4zM6.3 16.3l1.4 1.4-2.1 2.1-1.4-1.4z"/></svg>',
    folder: '<svg viewBox="0 0 48 48"><path d="M4 12a4 4 0 0 1 4-4h11l4 4h17a4 4 0 0 1 4 4v20a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#8b74c9"/><path d="M4 18h40v18a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z" fill="#a993e0"/></svg>',
    file: '<svg viewBox="0 0 48 48"><path d="M12 4h17l9 9v29a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" fill="#e7e0ec"/><path d="M29 4v9h9" fill="#cac4d0"/><path d="M16 22h16M16 28h16M16 34h10" stroke="#79747e" stroke-width="2.5" stroke-linecap="round"/></svg>',
    image: '<svg viewBox="0 0 48 48"><rect x="6" y="8" width="36" height="32" rx="5" fill="#d0e4ff"/><circle cx="17" cy="18" r="4" fill="#ffd27a"/><path d="M6 34l11-11 8 8 6-5 11 9v1a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" fill="#4c97ff"/></svg>',
    video: '<svg viewBox="0 0 48 48"><rect x="6" y="10" width="36" height="28" rx="5" fill="#ffd8e4"/><path d="M20 18l10 6-10 6z" fill="#b3261e"/></svg>',
    music: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="18" fill="#c4eed0"/><path d="M28 13v14.5a4.5 4.5 0 1 1-3-4.2V15l9-2v4z" fill="#0b6b3a"/></svg>',
    disc: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="18" fill="#e8def8"/><circle cx="24" cy="24" r="5" fill="#6750a4"/><circle cx="24" cy="24" r="12" fill="none" stroke="#b7a6e3" stroke-width="2"/></svg>'
  };

  /* ---------------- Fake file system ---------------- */
  var README = "Welcome to Yathin OS " + VERSION + "!\n\nThis is a demo running in your web browser. The real Yathin OS is a free,\nAndroid-style Linux for laptops built on Debian 12.\n\nDownload it: " + SITE + "/os/\n\nPart of Yathin Looops · Created by Yathin Pedamallu\n";
  var FS = { type: "dir", kids: {
    Desktop: { type: "dir", kids: { "Try me.txt": { type: "txt", body: "Double-click files to open them. Wallpapers in Pictures can be set as your background." } } },
    Documents: { type: "dir", kids: {
      "Science project.txt": { type: "txt", body: "Volcano project\n- baking soda\n- vinegar\n- red food colouring\n- a LOT of paper towels" },
      "Ideas.txt": { type: "txt", body: "1. Make a game in Yathin Blocks\n2. Ask Yathin AI how rainbows work\n3. Find the nearest library in Destin Time" },
      "Homework": { type: "dir", kids: { "Maths.txt": { type: "txt", body: "12 x 12 = 144\nAsk Terminal: python -c \"print(12*12)\"" } } }
    } },
    Downloads: { type: "dir", kids: (function () { var k = {}; k["yathinos-" + VERSION + "-amd64.iso"] = { type: "iso" }; return k; })() },
    Pictures: { type: "dir", kids: {
      "Wallpapers": { type: "dir", kids: { "Yathin.png": { type: "wall", id: "yathin" }, "Lilac.png": { type: "wall", id: "lilac" }, "Ocean.png": { type: "wall", id: "ocean" }, "Aurora.png": { type: "wall", id: "aurora" }, "Ribbons.png": { type: "wall", id: "ribbons" } } },
      "Screenshot.png": { type: "img" }
    } },
    Music: { type: "dir", kids: { "Looops theme.ogg": { type: "music" } } },
    Videos: { type: "dir", kids: { "Yathin OS tour.webm": { type: "video" } } },
    "README.txt": { type: "txt", body: README }
  } };
  function fsGet(path) {
    var node = FS;
    for (var i = 0; i < path.length; i++) { if (!node.kids || !Object.prototype.hasOwnProperty.call(node.kids, path[i])) return null; node = node.kids[path[i]]; }
    return node;
  }
  function fsResolve(cwd, arg) {
    var parts = arg.startsWith("/") || arg.startsWith("~") ? [] : cwd.slice();
    arg.replace(/^~\/?/, "").replace(/^\/home\/guest\/?/, "").split("/").forEach(function (p) {
      if (!p || p === ".") return; if (p === "..") parts.pop(); else parts.push(p);
    });
    return parts;
  }

  /* ---------------- Apps ---------------- */
  var APPS = {
    ai: { name: "Yathin AI", icon: A + "yathin-ai.svg", w: 460, h: 640, open: function (b) { frame(b, "/yathinai/", "Yathin AI"); } },
    prism: { name: "Prism", icon: A + "prism.webp", w: 1060, h: 680, head: "flat", open: function (b, w, arg) { Prism(b, w, arg); } },
    files: { name: "Files", icon: A + "files.svg", w: 760, h: 480, open: function (b, w) { Files(b, w); } },
    terminal: { name: "Terminal", alias: "command prompt console shell", icon: A + "terminal.svg", w: 700, h: 440, open: function (b, w) { Terminal(b, w); } },
    destin: { name: "Destin Time", alias: "maps", icon: A + "destin.webp", w: 1000, h: 640, open: function (b) { frame(b, "/destin/", "Destin Time"); } },
    games: { name: "Game Center", icon: A + "yathin-game-center.svg", w: 1000, h: 640, open: function (b) { frame(b, "/games/", "Game Center"); } },
    blocks: { name: "Yathin Blocks", alias: "code coding", icon: A + "blocks.svg", w: 900, h: 520, open: function (b, w) { Blocks(b, w); } },
    settings: { name: "Yathin Settings", alias: "wifi wallpaper personalize kids about", icon: A + "yathin-settings.svg", w: 900, h: 640, open: function (b, w, arg) { Settings(b, w, arg || "personalize"); } },
    shield: { name: "Yathin Shield", alias: "security scam", icon: A + "yathin-shield.svg", w: 900, h: 640, open: function (b, w) { Settings(b, w, "shield"); } },
    welcome: { name: "Welcome to Yathin OS", alias: "tour", icon: A + "yathin-welcome.svg", w: 760, h: 560, open: function (b, w) { Tour(b, w); } },
    docs: { name: "Docs Online", alias: "documents write", web: "https://www.office.com/launch/word", icon: A + "docs.svg", w: 560, h: 440, open: function (b, w) { WebApp(b, w, "docs"); } },
    mail: { name: "Mail", alias: "email inbox", web: "https://outlook.live.com/mail/", icon: A + "mail.svg", w: 560, h: 440, open: function (b, w) { WebApp(b, w, "mail"); } },
    video: { name: "Video Editor", alias: "movie clips", web: "https://app.clipchamp.com/", icon: A + "video.svg", w: 560, h: 440, open: function (b, w) { WebApp(b, w, "video"); } }
  };
  var DOCK = ["ai", "prism", "files", "terminal", "destin", "games", "blocks", "settings", "shield", "welcome"];
  var GRID = ["ai", "prism", "files", "terminal", "destin", "games", "blocks", "settings", "shield", "welcome", "docs", "mail", "video"];

  function frame(body, path, title) {
    var f = h("iframe", { src: path, title: title, loading: "eager", referrerpolicy: "same-origin" });
    body.appendChild(f);
  }

  /* ---------------- Window manager ---------------- */
  var WM = { z: 100, wins: {}, n: 0, focused: null };
  var area = function () { return $("#windows").getBoundingClientRect(); };
  /* Space the dock takes at the bottom (like the strut Dash to Dock reserves on the real OS), measured so
     maximized and new windows reach exactly down to the dock with no strip of wallpaper in between. */
  var dockH = function () {
    var d = $("#dock"), a = area();
    if (!d || d.offsetParent === null) return 0;
    return Math.max(0, Math.round(a.bottom - d.getBoundingClientRect().top));
  };

  function openApp(id, arg) {
    var app = APPS[id]; if (!app) return;
    if (id === "terminal" && S.kids) { toast("Terminal is hidden in Kids Mode"); return; }
    closeOverlays();
    var w = WM.wins[id];
    if (w) {
      w.el.classList.remove("min"); focus(w);
      if (w.onArg && arg) w.onArg(arg);
      return w;
    }
    w = makeWin(id, app, arg);
    return w;
  }

  function makeWin(id, app, arg) {
    var a = area(), sm = small(), avail = a.height - dockH();
    var W = Math.min(app.w, a.width - 24);
    var off = (WM.n++ % 6) * 28;
    var x = Math.max(8, (a.width - W) / 2 - 60 + off);
    if (x + W > a.width) x = Math.max(0, a.width - W - 8);
    // like GNOME placing a tall window: from just under the top bar all the way down to the dock
    var y = Math.max(0, Math.min(8 + off, avail - 300)), H = Math.max(180, avail - y);
    var ttl = h("div", { class: "ttl", text: app.name });
    var bmin = h("button", { "aria-label": "Minimize", html: SVG.min, title: "Minimize" });
    var bmax = h("button", { "aria-label": "Maximize", html: SVG.max, title: "Maximize" });
    var bcls = h("button", { "aria-label": "Close", html: SVG.close, title: "Close" });
    var head = h("div", { class: "win-head" + (app.head === "flat" ? " flat" : "") }, [ttl, h("div", { class: "wbtns" }, [bmin, bmax, bcls])]);
    var body = h("div", { class: "win-body" });
    var el = h("div", { class: "win", role: "dialog", "aria-label": app.name, "data-app": id }, [head, body]);
    ["e", "s", "w", "se", "sw"].forEach(function (d) { el.appendChild(h("div", { class: "rz " + d, "data-d": d })); });
    var win = { id: id, el: el, head: head, body: body, ttl: ttl, app: app, max: false, prev: null };
    WM.wins[id] = win;
    setRect(win, x, y, W, H);
    $("#windows").appendChild(el);
    el.addEventListener("pointerdown", function () { focus(win); }, true);
    bmin.onclick = function (e) { e.stopPropagation(); minimize(win); };
    bmax.onclick = function (e) { e.stopPropagation(); toggleMax(win); };
    bcls.onclick = function (e) { e.stopPropagation(); closeWin(win); };
    head.addEventListener("dblclick", function (e) { if (!e.target.closest("button")) toggleMax(win); });
    dragMove(win); $$(".rz", el).forEach(function (r) { dragResize(win, r); });
    win.setTitle = function (t) { ttl.textContent = t; if (WM.focused === win) $("#tbApp").textContent = app.name; };
    focus(win);
    try { app.open(body, win, arg); } catch (err) { body.textContent = "Oops: " + err.message; }
    if (sm) toggleMax(win, true);
    renderDock();
    return win;
  }
  function setRect(w, x, y, W, H) { var s = w.el.style; s.left = x + "px"; s.top = y + "px"; s.width = W + "px"; s.height = H + "px"; }
  function focus(w) {
    if (WM.focused === w && +w.el.style.zIndex === WM.z) return;
    w.el.style.zIndex = ++WM.z; WM.focused = w;
    $("#tbApp").textContent = w.app.name;
  }
  function minimize(w) {
    w.el.classList.add("min");
    var top = topWin(); WM.focused = top; $("#tbApp").textContent = top ? top.app.name : "";
  }
  function topWin() {
    var best = null; Object.keys(WM.wins).forEach(function (k) { var w = WM.wins[k]; if (!w.el.classList.contains("min") && (!best || +w.el.style.zIndex > +best.el.style.zIndex)) best = w; });
    return best;
  }
  function toggleMax(w, force) {
    var a = area();
    if (w.max && !force) { w.max = false; w.el.classList.remove("max"); var p = w.prev; setRect(w, p.x, p.y, p.w, p.h); return; }
    if (!w.max) w.prev = { x: w.el.offsetLeft, y: w.el.offsetTop, w: w.el.offsetWidth, h: w.el.offsetHeight };
    w.max = true; w.el.classList.add("max"); setRect(w, 0, 0, a.width, a.height - dockH());
  }
  function closeWin(w) {
    if (w.onClose) try { w.onClose(); } catch (e) {}
    w.el.classList.add("closing");
    delete WM.wins[w.id];
    setTimeout(function () { w.el.remove(); }, 140);
    var top = topWin(); WM.focused = top; $("#tbApp").textContent = top ? top.app.name : "";
    renderDock();
  }
  function keepOnScreen(w) {
    var a = area(); if (!a.width) return;
    var W = Math.min(w.el.offsetWidth, a.width), H = Math.min(w.el.offsetHeight, Math.max(180, a.height - dockH()));
    if (W !== w.el.offsetWidth) w.el.style.width = W + "px";
    if (H !== w.el.offsetHeight) w.el.style.height = H + "px";
    var x = Math.min(Math.max(w.el.offsetLeft, -W + 80), a.width - 80), y = Math.min(Math.max(w.el.offsetTop, 0), a.height - 50);
    w.el.style.left = x + "px"; w.el.style.top = y + "px";
  }
  window.addEventListener("resize", function () {
    Object.keys(WM.wins).forEach(function (k) { var w = WM.wins[k]; if (w.max) toggleMax(w, true); else keepOnScreen(w); });
  });
  function startDrag(e, move) {
    document.body.classList.add("dragging");
    var tgt = e.currentTarget; try { tgt.setPointerCapture(e.pointerId); } catch (x) {}
    function mv(ev) { move(ev); }
    function up() { document.body.classList.remove("dragging"); tgt.removeEventListener("pointermove", mv); tgt.removeEventListener("pointerup", up); tgt.removeEventListener("pointercancel", up); }
    tgt.addEventListener("pointermove", mv); tgt.addEventListener("pointerup", up); tgt.addEventListener("pointercancel", up);
  }
  function dragMove(w) {
    w.head.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || e.target.closest("button, input, .p-tab")) return;
      var sx = e.clientX, sy = e.clientY, ox = w.el.offsetLeft, oy = w.el.offsetTop, unmaxed = false;
      e.preventDefault();
      startDrag(e, function (ev) {
        var dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (w.max && !unmaxed && Math.abs(dx) + Math.abs(dy) > 8) {     // drag a maximized window out, like GNOME
          unmaxed = true; var p = w.prev || { w: 700, h: 480 }; w.max = false; w.el.classList.remove("max");
          ox = ev.clientX - p.w / 2; oy = 0; w.el.style.width = p.w + "px"; w.el.style.height = p.h + "px"; sx = ev.clientX; sy = ev.clientY; dx = dy = 0;
        }
        if (w.max) return;
        var a = area();
        var nx = Math.min(Math.max(ox + dx, -w.el.offsetWidth + 80), a.width - 80);
        var ny = Math.min(Math.max(oy + dy, 0), a.height - 50);
        w.el.style.left = nx + "px"; w.el.style.top = ny + "px";
      });
    });
  }
  function dragResize(w, r) {
    r.addEventListener("pointerdown", function (e) {
      e.preventDefault(); e.stopPropagation();
      var d = r.dataset.d, sx = e.clientX, sy = e.clientY, ox = w.el.offsetLeft, ow = w.el.offsetWidth, oh = w.el.offsetHeight;
      startDrag(e, function (ev) {
        var dx = ev.clientX - sx, dy = ev.clientY - sy, a = area(), oy = w.el.offsetTop;
        if (d.indexOf("e") >= 0) w.el.style.width = Math.max(280, Math.min(ow + dx, a.width - ox)) + "px";
        if (d.indexOf("s") >= 0) w.el.style.height = Math.max(180, Math.min(oh + dy, a.height - dockH() - oy)) + "px";
        if (d.indexOf("w") >= 0) { var nw = Math.max(280, Math.min(ow - dx, ox + ow)); w.el.style.width = nw + "px"; w.el.style.left = (ox + ow - nw) + "px"; }
      });
    });
  }

  /* ---------------- Dock, grid, quick settings ---------------- */
  function renderDock() {
    var d = $("#dock"); d.innerHTML = "";
    var g = h("button", { class: "dk grid-btn", "aria-label": "Show apps", html: SVG.grid + '<span class="tip">Show Apps</span>', onclick: function () { toggleGrid(); } });
    d.appendChild(g);
    var ids = DOCK.filter(function (id) { return !(S.kids && id === "terminal"); });
    Object.keys(WM.wins).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    ids.forEach(function (id, i) {
      if (i === DOCK.length - (S.kids ? 1 : 0)) d.appendChild(h("span", { class: "dk-sep" }));
      var app = APPS[id];
      var b = h("button", { class: "dk" + (WM.wins[id] ? " run" : ""), "aria-label": app.name, "data-app": id },
        [h("img", { src: app.icon, alt: "" }), h("span", { class: "tip", text: app.name })]);
      b.onclick = function () {
        var w = WM.wins[id];
        if (w && !w.el.classList.contains("min") && WM.focused === w) minimize(w);
        else openApp(id);
      };
      d.appendChild(b);
    });
  }
  function toggleGrid(force) {
    var g = $("#grid"), show = force !== undefined ? force : g.classList.contains("hidden");
    $("#qs").classList.add("hidden"); $("#tbStatus").classList.remove("on");
    g.classList.toggle("hidden", !show); $("#actBtn").classList.toggle("on", show);
    if (show) { $("#gridSearch").value = ""; renderGrid(""); if (!small()) setTimeout(function () { $("#gridSearch").focus(); }, 30); }
  }
  function renderGrid(q) {
    var box = $("#gridApps"); box.innerHTML = ""; q = q.toLowerCase().trim();
    GRID.forEach(function (id) {
      var app = APPS[id];
      if (S.kids && id === "terminal") return;
      if (q && (app.name + " " + (app.alias || "")).toLowerCase().indexOf(q) < 0) return;
      box.appendChild(h("button", { class: "ga", "data-app": id, onclick: function () { openApp(id); } }, [h("img", { src: app.icon, alt: "" }), app.name]));
    });
    if (!box.children.length) box.appendChild(h("div", { style: "color:#fff;opacity:.8;grid-column:1/-1;text-align:center;overflow-wrap:anywhere", text: "No apps match “" + (q.length > 40 ? q.slice(0, 40) + "…" : q) + "”" }));
  }
  function closeOverlays() {
    $("#grid").classList.add("hidden"); $("#actBtn").classList.remove("on");
    $("#qs").classList.add("hidden"); $("#tbStatus").classList.remove("on");
  }
  function renderQS() {
    var q = $("#qs"); q.innerHTML = "";
    var net = S.wifi.connected;
    function tile(on, title, sub, fn, id) { return h("button", { class: "qs-tile" + (on ? " on" : ""), id: id, onclick: fn }, [h("b", { text: title }), sub]); }
    q.appendChild(h("div", { class: "qs-row" }, [h("span", { html: SVG.vol }), h("input", { type: "range", min: 0, max: 100, value: S.volume, "aria-label": "Volume", oninput: function (e) { S.volume = +e.target.value; } })]));
    q.appendChild(h("div", { class: "qs-row" }, [h("span", { html: SVG.sun }), h("input", { type: "range", min: 40, max: 100, value: S.brightness, "aria-label": "Brightness", oninput: function (e) { S.brightness = +e.target.value; $("#screen").style.filter = S.brightness < 100 ? "brightness(" + S.brightness / 100 + ")" : ""; } })]));
    q.appendChild(h("div", { class: "qs-grid", style: "margin-top:12px" }, [
      tile(S.wifi.on && !!net, "Wi-Fi", !S.wifi.on ? "Off" : net || "Not connected", function () { openApp("settings", "wifi"); }, "qsWifi"),
      tile(S.dark, "Dark Style", S.dark ? "On" : "Off", function () { setDark(!S.dark); renderQS(); }),
      tile(S.kids, "Kids Mode", S.kids ? "On" : "Off", function () { setKids(!S.kids); renderQS(); }),
      tile(S.shield.copy, "Scam Guard", S.shield.copy ? "Watching" : "Off", function () { S.shield.copy = !S.shield.copy; renderQS(); refreshSettings(); })
    ]));
    q.appendChild(h("div", { class: "qs-foot" }, [h("span", { text: "Yathin OS " + VERSION + " · demo" }),
      h("span", null, [h("button", { text: "Lock", onclick: function () { lockScreen(); } }), " ", h("button", { text: "Restart", onclick: function () { restart(); } })])]));
  }

  /* ---------------- Toast ---------------- */
  function toast(msg) {
    var t = h("div", { class: "toast", text: msg }); $("#toasts").appendChild(t);
    setTimeout(function () { t.style.transition = "opacity .3s"; t.style.opacity = 0; setTimeout(function () { t.remove(); }, 320); }, 2600);
  }

  /* ---------------- Theme ---------------- */
  var wall, lockWall;
  function setDark(d) {
    S.dark = d; store.set("dark", d);
    document.documentElement.dataset.theme = d ? "dark" : "light";
    if (wall) wall.set(null, d);
    refreshSettings();
  }
  function setWall(id) { S.wall = id; store.set("wall2", id); if (wall) wall.set(id); if (lockWall) lockWall.set(id); refreshSettings(); }
  function setAccent(c) { S.accent = c; store.set("accent", c); document.documentElement.style.setProperty("--accent", c); refreshSettings(); }
  function setKids(on) {
    S.kids = on; $("#tbKids").classList.toggle("hidden", !on);
    if (on && WM.wins.terminal) closeWin(WM.wins.terminal);
    renderDock(); refreshSettings();
    toast(on ? "Kids Mode is on" : "Kids Mode is off");
  }
  var settingsRefreshers = [];
  function refreshSettings() { settingsRefreshers.forEach(function (f) { try { f(); } catch (e) {} }); updateWifiIcon(); }
  function updateWifiIcon() { $("#wifiIcon").classList.toggle("off", !(S.wifi.on && S.wifi.connected)); }

  /* ---------------- Clock ---------------- */
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function tick() {
    var d = new Date(), hm = pad(d.getHours()) + ":" + pad(d.getMinutes());
    $("#tbClock").textContent = DAYS[d.getDay()] + " " + MON[d.getMonth()] + " " + d.getDate() + "  " + hm;
    $("#lockTime").textContent = hm;
    $("#lockDate").textContent = d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  }

  /* ================= PRISM ================= */
  function Prism(body, win, startUrl) {
    var tabs = [], cur = null, tid = 0;
    var tabBar = h("div", { class: "p-tabs" });
    var newBtn = h("button", { class: "p-new", "aria-label": "New tab", text: "+", onclick: function () { addTab(); } });
    var bBack = h("button", { "aria-label": "Back", html: SVG.back }), bFwd = h("button", { "aria-label": "Forward", html: SVG.fwd });
    var bRel = h("button", { "aria-label": "Reload", html: SVG.reload }), bHome = h("button", { "aria-label": "Home", html: SVG.home });
    var urlIn = h("input", { type: "text", placeholder: "Search or type a URL", "aria-label": "Address bar", spellcheck: "false", autocomplete: "off" });
    var bar = h("div", { class: "p-bar" }, [bBack, bFwd, bRel, bHome, h("label", { class: "p-url" }, [h("span", { html: SVG.search }), urlIn]),
      h("button", { "aria-label": "Yathin AI", html: SVG.spark, title: "Yathin AI sidebar", onclick: function () { openApp("ai"); } }),
      h("button", { "aria-label": "Apps", html: SVG.apps, title: "Apps", onclick: function () { toggleGrid(true); } })]);
    var marks = h("div", { class: "p-marks" });
    [["Y", "Yathin Looops", "/"], ["Y", "Yathin AI", "/yathinai/"], ["G", "Game Center", "/games/"], ["D", "Destin Time", "/destin/"], ["S", "Store", "/#apps"]].forEach(function (m) {
      marks.appendChild(h("button", { onclick: function () { go(cur, m[2]); } }, [h("i", { text: m[0] }), m[1]]));
    });
    var view = h("div", { class: "p-view" });
    var root = h("div", { class: "prism" }, [tabBar, bar, marks, view]);
    body.appendChild(root);
    // tabs live in the window header, like Chrome
    win.head.insertBefore(tabBar, win.head.firstChild); win.ttl.style.display = "none"; win.head.style.paddingLeft = "0";
    win.head.style.background = "transparent"; win.head.classList.add("prism-head");
    tabBar.style.background = "transparent"; tabBar.style.flex = "1"; tabBar.style.height = "46px"; tabBar.style.minWidth = "0";
    win.head.style.background = S.dark ? "#141218" : "#e5e1ec";
    settingsRefreshers.push(function () { win.head.style.background = S.dark ? "#141218" : "#e5e1ec"; });
    tabBar.appendChild(newBtn);

    function parse(input) {
      var s = String(input || "").trim();
      if (!s) return { kind: "ntp" };
      if (s === "prism://newtab" || s === "about:blank") return { kind: "ntp" };
      if (s.charAt(0) === "/" || s.charAt(0) === "\\") return pageOf(s);
      var hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(s);
      if (!hasScheme && (/\s/.test(s) || s.indexOf(".") < 0) && !/^localhost(:\d+)?(\/|$)/.test(s)) return { kind: "search", q: s };
      var u; try { u = new URL(hasScheme ? s : "https://" + s); } catch (e) { return { kind: "search", q: s }; }
      if (u.protocol !== "http:" && u.protocol !== "https:") return { kind: "ext", url: s };
      if (SITE_HOSTS.indexOf(u.host) >= 0 && !u.username && !u.password) return pageOf(u.pathname.replace(/^[\/\\]+/, "/") + u.search + u.hash);
      return { kind: "ext", url: u.href };
    }
    // A path is only framed when it resolves to this site: "//evil.com", "/\\evil.com" or "https://yathinlooops.pages.dev//evil.com" must never put another site
    // inside Prism under a yathinlooops.pages.dev address. The demo itself is not opened inside itself either.
    function pageOf(s) {
      var u; try { u = new URL(s, location.origin); } catch (e) { return { kind: "search", q: s }; }
      if (u.origin !== location.origin) return { kind: "ext", url: u.href };
      if (/^\/os\/try(\/|$)/i.test(u.pathname)) return { kind: "self" };
      return { kind: "page", path: u.pathname + u.search + u.hash };
    }
    function display(e) {
      if (!e || e.kind === "ntp") return "";
      if (e.kind === "page") return SITE + e.path;
      if (e.kind === "search") return e.q;
      if (e.kind === "self") return SITE + "/os/try/";
      return e.url;
    }
    function titleOf(e) {
      if (e.kind === "ntp") return "New Tab";
      if (e.kind === "page") return e.title || (SITE.replace("https://", "") + e.path);
      if (e.kind === "search") return e.q + " - Search";
      if (e.kind === "self") return "Yathin OS demo";
      try { return new URL(e.url).host; } catch (x) { return e.url; }
    }
    function addTab(input, bg) {
      var t = { id: ++tid, hist: [], idx: -1, frame: null, pane: null };
      t.tabEl = h("div", { class: "p-tab", role: "tab" }, [h("img", { src: A + "prism.webp", alt: "" }), h("span", { text: "New Tab" }),
        h("button", { class: "x", "aria-label": "Close tab", text: "×", onclick: function (ev) { ev.stopPropagation(); closeTab(t); } })]);
      t.tabEl.addEventListener("pointerdown", function (ev) { if (!ev.target.closest(".x")) select(t); });
      t.tabEl.addEventListener("auxclick", function (ev) { if (ev.button === 1) closeTab(t); });
      tabBar.insertBefore(t.tabEl, newBtn);
      tabs.push(t);
      if (!bg) select(t);
      push(t, parse(input));
      if (!input && !bg) setTimeout(function () { var i = view.querySelector(".ntp-search input"); if (i && !small()) i.focus(); }, 40);
      return t;
    }
    function closeTab(t) {
      var i = tabs.indexOf(t); tabs.splice(i, 1); t.tabEl.remove(); if (t.pane) t.pane.remove();
      if (!tabs.length) { closeWin(win); return; }
      if (cur === t) select(tabs[Math.max(0, i - 1)]);
    }
    function select(t) {
      cur = t; tabs.forEach(function (x) { x.tabEl.classList.toggle("on", x === t); if (x.pane) x.pane.style.display = x === t ? "" : "none"; });
      sync();
    }
    function go(t, input) { push(t, parse(input)); }
    function push(t, e) { t.hist = t.hist.slice(0, t.idx + 1); t.hist.push(e); t.idx++; render(t); }
    function sync() {
      if (!cur) return; var e = cur.hist[cur.idx];
      if (document.activeElement !== urlIn) urlIn.value = display(e);
      bBack.disabled = cur.idx <= 0; bFwd.disabled = cur.idx >= cur.hist.length - 1;
      cur.tabEl.querySelector("span").textContent = titleOf(e || { kind: "ntp" });
      win.setTitle(titleOf(e || { kind: "ntp" }) + " — Prism");
    }
    function render(t) {
      var e = t.hist[t.idx];
      if (t.pane) t.pane.remove(); t.frame = null; tabLoading(t, false);
      var pane;
      if (e.kind === "ntp") pane = ntp(t);
      else if (e.kind === "self") pane = selfCard();
      else if (e.kind === "page") {
        pane = h("div"); var f = h("iframe", { src: e.path, title: "Prism page" });
        // Prism's loader: the tab icon becomes the rings with the travelling ball, and a slow first load (> 0.45 s)
        // gets the big centred loader over the page. Reduced motion: the still icon pulses gently instead.
        var ld = h("div", { class: "p-loader", role: "progressbar", "aria-label": "Loading page", html: '<picture><source media="(prefers-reduced-motion: reduce)" srcset="' + A + 'prism.webp"><img src="' + A + 'prism-loader.svg" alt=""></picture>' });
        var ldT = setTimeout(function () { ld.classList.add("on"); }, 450);
        tabLoading(t, true);
        f.addEventListener("load", function () { clearTimeout(ldT); ld.remove(); tabLoading(t, false); onFrameLoad(t, f); });
        pane.appendChild(f); pane.appendChild(ld); t.frame = f;
      } else pane = extCard(e);
      t.pane = pane; pane.style.display = t === cur ? "" : "none"; view.appendChild(pane);
      t.tabEl.querySelector("span").textContent = titleOf(e);
      if (t === cur) sync();
    }
    function tabLoading(t, on) {
      var img = t.tabEl.querySelector("img"); if (!img) return;
      var still = !on || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
      img.src = A + (still ? "prism.webp" : "prism-loader-small.svg");
      img.classList.toggle("pulse", on && still);
    }
    function onFrameLoad(t, f) {
      var e = t.hist[t.idx];
      try {
        var w = f.contentWindow, doc = f.contentDocument, loc = w.location;
        var path = loc.pathname + loc.search + loc.hash;
        if (loc.href !== "about:blank" && loc.origin !== location.origin) throw 0;
        if (/^\/os\/try(\/|$)/i.test(loc.pathname)) { t.hist[t.idx] = { kind: "self" }; render(t); return; }
        if (path !== e.path && loc.href !== "about:blank") {
          if (!f.__loaded) e.path = path;      // redirect on the first load (e.g. /games -> /games/): same entry, Forward stays
          else { t.hist = t.hist.slice(0, t.idx + 1); e = { kind: "page", path: path }; t.hist.push(e); t.idx++; }   // navigated inside the page
        }
        f.__loaded = true;
        e.title = doc.title || null;
        // links to the rest of the web open in Prism tabs (and get the "download" card)
        doc.addEventListener("click", function (ev) {
          var a = ev.target.closest && ev.target.closest("a[href]"); if (!a) return;
          var href = a.href; var p = parse(href);
          if (p.kind === "ext" || a.target === "_blank") { ev.preventDefault(); addTab(href); }
        }, true);
        w.open = function (u) { addTab(u ? new URL(u, loc.href).href : ""); return null; };
      } catch (err) { /* cross-origin (only when testing elsewhere): fine */ }
      if (t === cur) sync(); else t.tabEl.querySelector("span").textContent = titleOf(e);
    }
    function ntp(t) {
      var inp = h("input", { type: "text", placeholder: "Search the web or type a URL", "aria-label": "Search", spellcheck: "false" });
      inp.addEventListener("keydown", function (ev) { if (ev.key === "Enter") go(t, inp.value); });
      var tiles = h("div", { class: "ntp-tiles" });
      [["Yathin Looops", "/", "/looops_logo.png"], ["Yathin AI", "/yathinai/", A + "yathin-ai.svg"], ["Game Center", "/games/", A + "yathin-game-center.svg"], ["Destin Time", "/destin/", A + "destin.webp"], ["Store", "/#apps", null]].forEach(function (s) {
        var ic = s[2] ? h("img", { src: s[2], alt: "" }) : h("span", { style: "font-size:24px;color:#fff", text: "▣" });
        tiles.appendChild(h("button", { onclick: function () { go(t, s[1]); } }, [h("span", { class: "ic", style: s[2] ? "" : "background:#ff5722" }, [ic]), s[0]]));
      });
      return h("div", { class: "p-ntp" }, [
        h("div", { class: "ntp-brand" }, [h("img", { src: A + "prism.webp", alt: "" }), h("div", null, [h("h1", { text: "Prism" }), h("small", { text: "Cue Prism · by Yathin Looops" })])]),
        h("label", { class: "ntp-search" }, [h("span", { html: SVG.search }), inp]),
        tiles,
        S.kids ? h("p", { class: "chip", style: "margin-top:20px", text: "Kids Mode is on: only kid-friendly Yathin Looops pages" }) : null,
        h("div", { class: "ntp-foot", html: "Made by Yathin Pedamallu · Part of Yathin Looops<br>In this demo Prism opens Yathin Looops pages. The real one browses the whole web." })
      ]);
    }
    function selfCard() {
      return h("div", { class: "p-card" }, [h("div", { class: "card" }, [
        h("img", { src: A + "yathin-os.svg", alt: "" }),
        h("h2", { text: "You're already in the Yathin OS demo" }),
        h("p", { text: "Opening the demo inside its own browser would just make a tiny desktop inside this one. Try a Yathin Looops page instead, or get Yathin OS for your laptop." }),
        h("div", { class: "acts" }, [h("a", { class: "btn primary", href: "../", target: "_top", text: "Download Yathin OS" }),
          h("button", { class: "btn", text: "Open Yathin Looops", onclick: function () { go(cur, "/"); } })])
      ])]);
    }
    function extCard(e) {
      var what = e.kind === "search" ? "Searching for “" + esc(e.q) + "”" : "<code>" + esc(e.url) + "</code>";
      return h("div", { class: "p-card" }, [h("div", { class: "card" }, [
        h("img", { src: A + "yathin-os.svg", alt: "" }),
        h("h2", { text: "Download Yathin OS to browse the whole web" }),
        h("p", { html: what + " needs the real Prism. This browser demo can only open Yathin Looops pages — try one below, or get Yathin OS for your laptop." }),
        h("div", { class: "acts" }, [h("a", { class: "btn primary", href: "../", target: "_top", text: "Download Yathin OS" }),
          h("button", { class: "btn", text: "Open Yathin Looops", onclick: function () { go(cur, "/"); } })])
      ])]);
    }
    urlIn.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { go(cur, urlIn.value); urlIn.blur(); } if (ev.key === "Escape") { urlIn.blur(); sync(); } });
    urlIn.addEventListener("focus", function () { urlIn.select(); });
    bBack.onclick = function () { if (cur.idx > 0) { cur.idx--; render(cur); } };
    bFwd.onclick = function () { if (cur.idx < cur.hist.length - 1) { cur.idx++; render(cur); } };
    bRel.onclick = function () { if (cur.frame) try { cur.frame.contentWindow.location.reload(); } catch (e) { render(cur); } else render(cur); };
    bHome.onclick = function () { push(cur, { kind: "ntp" }); };
    win.onArg = function (u) { addTab(u); };
    win.prism = { addTab: addTab, go: function (u) { go(cur, u); } };
    addTab(startUrl);
  }

  /* ================= SETTINGS ================= */
  var NETS = [
    { ssid: "Yathin Home 5G", sec: true, s: 4 }, { ssid: "Looops Lab", sec: true, s: 3 },
    { ssid: "Library Free Wi-Fi", sec: false, s: 3 }, { ssid: "Coffee Corner", sec: true, s: 2 }, { ssid: "NETGEAR-42", sec: true, s: 1 }
  ];
  function bars(n) {
    var o = n >= 1 ? 1 : .25, p = ['<svg class="net-bars" viewBox="0 0 24 24">'];
    var paths = ["M12 20l3.5-4.4a5.6 5.6 0 0 0-7 0z", "M4.2 10.3l1.8 2.3a9.6 9.6 0 0 1 12 0l1.8-2.3a12.6 12.6 0 0 0-15.6 0z", "M1 6.3l1.9 2.3a14.6 14.6 0 0 1 18.2 0L23 6.3a17.6 17.6 0 0 0-22 0z"];
    paths.forEach(function (d, i) { p.push('<path d="' + d + '" opacity="' + (n >= i + 2 || i === 0 ? 1 : .25) + '"/>'); });
    return p.join("") + "</svg>";
  }
  function Settings(body, win, page) {
    var PAGES = [["personalize", "Personalize", SVG.personalize], ["wifi", "Wi-Fi", SVG.wifi], ["shield", "Yathin Shield", SVG.shield], ["kids", "Kids Mode", SVG.kids], ["about", "About", SVG.info]];
    var side = h("div", { class: "set-side", role: "tablist" }), main = h("div", { class: "set-main" });
    body.appendChild(h("div", { class: "set" }, [side, main]));
    PAGES.forEach(function (p) {
      side.appendChild(h("button", { "data-page": p[0], role: "tab", onclick: function () { show(p[0]); } }, [h("i", { html: p[2], style: "display:contents" }), h("span", { text: p[1] })]));
    });
    function show(p) {
      page = p; $$("button", side).forEach(function (b) { b.classList.toggle("on", b.dataset.page === p); });
      var name = PAGES.filter(function (x) { return x[0] === p; })[0][1];
      win.setTitle(name); win.app = { name: p === "shield" ? "Yathin Shield" : "Yathin Settings", icon: APPS.settings.icon };
      $("#tbApp").textContent = win.app.name;
      draw();
    }
    function draw() {
      var keepScroll = main.scrollTop;
      main.innerHTML = ""; var c = h("div"); main.appendChild(c);
      ({ personalize: personalize, wifi: wifi, shield: shield, kids: kids, about: about })[page](c);
      main.scrollTop = keepScroll;
    }
    function sw(on, fn, label) { return h("button", { class: "tgl" + (on ? " on" : ""), role: "switch", "aria-checked": on ? "true" : "false", "aria-label": label, onclick: fn }); }
    function row(title, sub, right, cls, fn) { return h("div", { class: "row" + (cls ? " " + cls : ""), onclick: fn }, [h("div", { class: "rt" }, [h("b", { text: title }), sub ? h("small", { text: sub }) : null]), right]); }

    function personalize(c) {
      c.appendChild(h("div", { class: "hero" }, [h("img", { src: A + "yathin-settings.svg", alt: "" }), h("div", null, [h("h2", { text: "Personalize" }), h("p", { text: "Wallpaper, light or dark style and accent color." })])]));
      c.appendChild(h("div", { class: "grp", text: "Wallpaper" }));
      c.appendChild(h("div", { class: "grpd", text: "Animated Material You wallpapers. Each design has a light and a dark version that follows the style." }));
      var seg = h("div", { class: "seg" }, [h("button", { class: S.dark ? "" : "on", text: "Light", onclick: function () { setDark(false); } }), h("button", { class: S.dark ? "on" : "", text: "Dark", onclick: function () { setDark(true); } })]);
      c.appendChild(seg);
      var walls = h("div", { class: "walls" });
      Object.keys(YWall.DESIGNS).forEach(function (id) {
        var cv = h("canvas"); YWall.thumb(cv, id, S.dark);
        walls.appendChild(h("button", { class: "wt" + (S.wall === id ? " on" : ""), "data-wall": id, "aria-label": YWall.DESIGNS[id].name + " wallpaper", onclick: function () { setWall(id); toast("Wallpaper: " + YWall.DESIGNS[id].name); } }, [cv, YWall.DESIGNS[id].name]));
      });
      c.appendChild(walls);
      var list = h("div", { class: "list" });
      list.appendChild(row("Animated background", "Moves gently; off shows the still picture", sw(S.animate, function () { S.animate = !S.animate; store.set("animate", S.animate); wall.animate = S.animate; draw(); }, "Animated background")));
      var acc = h("div", { class: "accents" });
      ["#6750a4", "#0061a4", "#006a60", "#386a20", "#7d5260", "#984061", "#9c4146", "#8b5000", "#5b5f71"].forEach(function (col) {
        acc.appendChild(h("button", { class: S.accent === col ? "on" : "", style: "background:" + col, "aria-label": "Accent " + col, onclick: function () { setAccent(col); } }));
      });
      list.appendChild(h("div", { class: "row", style: "flex-wrap:wrap" }, [h("div", { class: "rt" }, [h("b", { text: "Accent color" }), h("small", { text: "Buttons, switches and highlights" })]), acc]));
      c.appendChild(list);
    }
    function wifi(c) {
      var W = S.wifi;
      c.appendChild(h("div", { class: "hero" }, [h("div", { html: bars(W.connected ? 4 : 1).replace("net-bars", "net-bars\" style=\"width:56px;height:56px") }), h("div", null, [h("h2", { text: "Wi-Fi" }), h("p", { text: !W.on ? "Wi-Fi is off" : W.connected ? "Connected to " + W.connected : "Not connected — pick a network" })])]));
      var l1 = h("div", { class: "list" });
      l1.appendChild(row("Wi-Fi", W.on ? "On" : "Off", sw(W.on, function () { W.on = !W.on; if (!W.on) W.connected = null; refreshSettings(); }, "Wi-Fi")));
      c.appendChild(l1);
      if (!W.on) return;
      c.appendChild(h("div", { class: "grp", text: "Visible networks" }));
      var l = h("div", { class: "list", id: "netList" });
      NETS.forEach(function (n) {
        var right;
        if (W.connecting === n.ssid) right = h("span", { style: "display:flex;gap:8px;align-items:center" }, [h("span", { class: "spin" }), h("small", { text: "Connecting…" })]);
        else if (W.connected === n.ssid) right = h("span", { class: "chip ok", text: "Connected" });
        else right = n.sec ? h("span", { html: SVG.lock.replace("<svg", '<svg class="net-lock"') }) : h("small", { style: "color:var(--muted)", text: "Open" });
        var r = h("div", { class: "row click", "data-ssid": n.ssid, tabindex: 0, role: "button" }, [h("span", { html: bars(n.s) }), h("div", { class: "rt" }, [h("b", { text: n.ssid }), h("small", { text: n.sec ? "Secured (WPA2)" : "Open network" })]), right]);
        r.onclick = function () { pick(n); };
        r.onkeydown = function (e) { if (e.key === "Enter") pick(n); };
        l.appendChild(r);
      });
      c.appendChild(l);
      c.appendChild(h("p", { class: "grpd", text: "These networks are pretend — any password of 8 or more characters works. On the real Yathin OS this is in Quick Settings." }));
    }
    function pick(n) {
      var W = S.wifi;
      if (W.connecting) return;
      if (W.connected === n.ssid) { dialog("Disconnect from " + n.ssid + "?", "You can join it again at any time.", null, "Disconnect", function () { W.connected = null; refreshSettings(); toast("Disconnected"); return true; }); return; }
      if (!n.sec || W.known[n.ssid]) { connect(n); return; }
      dialog("Connect to " + n.ssid, "Enter the Wi-Fi password.", { type: "password", placeholder: "Password" }, "Connect", function (val, err) {
        if ((val || "").length < 8) { err("The password needs at least 8 characters"); return false; }
        W.known[n.ssid] = true; connect(n); return true;
      });
    }
    function connect(n) {
      var W = S.wifi; W.connecting = n.ssid; refreshSettings();
      setTimeout(function () { W.connecting = null; W.connected = n.ssid; refreshSettings(); toast("Connected to " + n.ssid); }, 1300);
    }
    function dialog(title, text, input, okText, onOk) {
      var inp = input ? h("input", { type: input.type, placeholder: input.placeholder, "aria-label": input.placeholder, autocomplete: "off" }) : null;
      var err = h("div", { class: "err" });
      var wrap;
      function ok() { if (onOk(inp ? inp.value : null, function (m) { err.textContent = m; }) !== false) wrap.remove(); }
      var showPw = inp ? h("label", { class: "show" }, [h("input", { type: "checkbox", style: "width:auto", onchange: function (e) { inp.type = e.target.checked ? "text" : "password"; } }), "Show password"]) : null;
      var d = h("div", { class: "dlg", role: "dialog", "aria-label": title }, [h("h3", { text: title }), h("p", { text: text }), inp, showPw, inp ? err : null,
        h("div", { class: "acts" }, [h("button", { class: "btn", text: "Cancel", onclick: function () { wrap.remove(); } }), h("button", { class: "btn primary", text: okText, onclick: ok })])]);
      wrap = h("div", { class: "dlg-wrap", onclick: function (e) { if (e.target === wrap) wrap.remove(); } }, [d]);
      if (inp) inp.addEventListener("keydown", function (e) { if (e.key === "Enter") ok(); if (e.key === "Escape") wrap.remove(); });
      if (inp) inp.addEventListener("input", function () { err.textContent = ""; });
      body.appendChild(wrap); if (inp) setTimeout(function () { inp.focus(); }, 30);
    }
    function shield(c) {
      var sh = S.shield, off = [];
      if (!sh.firewall) off.push("Firewall"); if (!sh.updates) off.push("Security updates"); if (!sh.safe) off.push("Safe Browsing");
      c.appendChild(h("div", { class: "hero " + (off.length ? "warn" : "ok") }, [h("img", { src: A + "yathin-shield.svg", alt: "" }), h("div", null, [h("h2", { text: off.length ? "Needs attention" : "You're protected" }), h("p", { text: off.length ? "Turned off: " + off.join(", ") + "." : "Firewall, security updates and Safe Browsing are on." })])]));
      function t(k, label) { return sw(sh[k], function () { sh[k] = !sh[k]; draw(); }, label); }
      c.appendChild(h("div", { class: "grp", text: "System protection" }));
      c.appendChild(h("div", { class: "grpd", text: "Free and built in. Changes ask for your password on the real OS" }));
      var l = h("div", { class: "list" });
      l.appendChild(row("Firewall", "Blocks incoming connections; apps can still go online", t("firewall", "Firewall")));
      l.appendChild(row("Automatic security updates", "Installs Debian security fixes in the background", t("updates", "Automatic security updates")));
      l.appendChild(row("Safe Browsing in Prism and Chrome", "Warns about dangerous sites and downloads", t("safe", "Safe Browsing")));
      l.appendChild(row("Block known malware and phishing sites", "Offline blocklist", t("block", "Blocklist")));
      c.appendChild(l);
      c.appendChild(h("div", { class: "grp", text: "Scam Guard" }));
      c.appendChild(h("div", { class: "grpd", text: "Runs quietly in the background and works offline" }));
      var l2 = h("div", { class: "list" });
      l2.appendChild(row("Check what I copy", "Links, phone numbers, crypto wallets and pushy messages", t("copy", "Check what I copy")));
      l2.appendChild(row("Warn about remote-access apps", "AnyDesk, TeamViewer, RustDesk, UltraViewer and others", t("remote", "Warn about remote-access apps")));
      c.appendChild(l2);
      c.appendChild(h("div", { class: "grp", text: "Is this a scam?" }));
      c.appendChild(h("div", { class: "grpd", text: "Paste a message or link. Checked right here, nothing is sent anywhere." }));
      var ta = h("textarea", { rows: 3, style: "width:100%;border-radius:14px;padding:12px;border:2px solid var(--line);background:var(--card);color:var(--text);font:inherit;resize:vertical", placeholder: "e.g. URGENT: your account is locked, buy a $500 gift card and call 1-800-…" });
      var out = h("div", { style: "margin-top:10px" });
      c.appendChild(ta);
      c.appendChild(h("div", { style: "margin-top:10px" }, [h("button", { class: "btn primary", text: "Check", onclick: function () { out.innerHTML = ""; out.appendChild(scamCheck(ta.value)); } })]));
      c.appendChild(out);
    }
    function kids(c) {
      c.appendChild(h("div", { class: "hero" }, [h("div", { html: SVG.kids.replace("<svg", '<svg style="width:56px;height:56px;fill:var(--accent)"') }), h("div", null, [h("h2", { text: "Kids Mode" }), h("p", { text: "A calmer, safer Yathin OS for younger kids." })])]));
      var l = h("div", { class: "list" });
      l.appendChild(row("Kids Mode", S.kids ? "On — Terminal is hidden and Prism sticks to kid-friendly pages" : "Off", sw(S.kids, function () { setKids(!S.kids); }, "Kids Mode")));
      c.appendChild(l);
      c.appendChild(h("p", { class: "grpd", text: "In this demo Kids Mode hides Terminal, adds a badge to the top bar and keeps Prism on Yathin Looops pages." }));
    }
    function about(c) {
      c.appendChild(h("div", { class: "about" }, [h("img", { src: A + "yathin-os.svg", alt: "" }), h("h2", { text: "Yathin OS" }),
        h("div", { class: "ver", html: "Version " + VERSION + " · browser demo<br>Created by Yathin Pedamallu · Part of Yathin Looops" })]));
      var l = h("div", { class: "list" });
      [["Version", "Yathin OS " + VERSION], ["Based on", "Debian 12 (bookworm)"], ["Desktop", "GNOME 43, Android-style"], ["This copy", "Simulated in your web browser"]].forEach(function (r) {
        l.appendChild(row(r[0], null, h("span", { style: "color:var(--muted)", text: r[1] })));
      });
      c.appendChild(l);
      c.appendChild(h("div", { style: "display:flex;gap:8px;flex-wrap:wrap;justify-content:center" }, [h("a", { class: "btn primary", href: "../", target: "_top", text: "Download Yathin OS" }), h("a", { class: "btn", href: "../virtualbox/", target: "_top", text: "Run in VirtualBox" })]));
    }
    var refresher = function () { if (WM.wins[win.id] === win) draw(); };
    settingsRefreshers.push(refresher);
    win.onClose = function () { settingsRefreshers = settingsRefreshers.filter(function (f) { return f !== refresher; }); };
    win.onArg = function (p) { show(p); };
    show(page);
  }

  /* A small offline scam check, in the spirit of Scam Guard's rules. */
  function scamCheck(text) {
    var t = (text || "").toLowerCase(), hits = [];
    if (!t.trim()) return h("p", { class: "grpd", text: "Paste something first." });
    [[/gift ?card|itunes card|steam card/, "Asks for gift cards — real companies never do"],
     [/bitcoin|crypto|usdt|wallet address|seed phrase/, "Mentions crypto payments or wallets"],
     [/anydesk|teamviewer|rustdesk|ultraviewer|remote access/, "Asks you to install a remote-access app"],
     [/urgent|immediately|within 24 hours|act now|suspended|locked/, "Pushes you to hurry"],
     [/password|verify your account|login details|otp|one.time code/, "Asks for passwords or codes"],
     [/\b1[-\s]?8(00|88|77|66)\b|call (us|now)|tech support/, "Gives a support phone number to call"],
     [/bit\.ly|tinyurl|t\.co\/|\.xyz\b|\.top\b|\.zip\b/, "Uses a short or unusual link"],
     [/you (have )?won|prize|lottery|free iphone/, "Promises a prize you didn't enter for"]
    ].forEach(function (r) { if (r[0].test(t)) hits.push(r[1]); });
    var bad = hits.length >= 2, maybe = hits.length === 1;
    var box = h("div", { class: "hero " + (bad ? "warn" : maybe ? "" : "ok"), style: "align-items:flex-start;margin:0" }, [h("div", null, [
      h("h2", { style: "font-size:19px", text: bad ? "Looks like a scam" : maybe ? "Be careful" : "Nothing scammy spotted" }),
      hits.length ? h("ul", { style: "margin:6px 0 0;padding-left:18px;color:var(--muted)" }, hits.map(function (x) { return h("li", { text: x }); })) : h("p", { text: "Still unsure? Ask a grown-up or someone you trust before you click or pay." })])]);
    return box;
  }

  /* ================= TERMINAL ================= */
  function Terminal(body, win) {
    var cwd = [], hist = [], hi = 0;
    var term = h("div", { class: "term", role: "log", "aria-label": "Terminal" });
    body.appendChild(term);
    win.setTitle("guest@yathinos: ~");
    var input = h("input", { type: "text", "aria-label": "Terminal input", spellcheck: "false", autocomplete: "off", autocapitalize: "off" });
    var promptEl = h("span");
    var line = h("div", { class: "line" }, [promptEl, input]);
    function pathStr() { return "~" + (cwd.length ? "/" + cwd.join("/") : ""); }
    function setPrompt() { promptEl.innerHTML = '<span class="pr">guest@yathinos</span>:<span class="pa">' + esc(pathStr()) + "</span>$&nbsp;"; }
    function out(html, cls) { var d = h("div", { class: cls || "" }); d.innerHTML = html; term.insertBefore(d, line); }
    function outT(text, cls) { out(esc(text), cls); }
    term.addEventListener("click", function () { if (!getSelection().toString()) input.focus(); });
    term.appendChild(line); setPrompt();
    outT("Yathin OS " + VERSION + " (browser demo) — type 'help' to see what works.", "dim");
    setTimeout(function () { if (!small()) input.focus(); }, 50);
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        var cmd = input.value; input.value = "";
        out(promptEl.innerHTML + esc(cmd));
        if (cmd.trim()) { hist.push(cmd); } hi = hist.length;
        run(cmd.trim()); term.scrollTop = term.scrollHeight;
      } else if (e.key === "ArrowUp") { if (hi > 0) { hi--; input.value = hist[hi]; } e.preventDefault(); }
      else if (e.key === "ArrowDown") { if (hi < hist.length) { hi++; input.value = hist[hi] || ""; } e.preventDefault(); }
      else if (e.key === "l" && e.ctrlKey) { e.preventDefault(); run("clear"); }
      else if (e.key === "Tab") { e.preventDefault(); complete(); }
    });
    function complete() {
      var v = input.value, parts = v.split(" "), last = parts[parts.length - 1];
      if (parts.length === 1) { var c = CMDS.filter(function (x) { return x.indexOf(last) === 0; }); if (c.length === 1) input.value = c[0] + " "; return; }
      var node = fsGet(cwd); if (!node) return;
      var m = Object.keys(node.kids).filter(function (k) { return k.indexOf(last) === 0; });
      if (m.length === 1) { parts[parts.length - 1] = m[0].indexOf(" ") >= 0 ? '"' + m[0] + '"' : m[0]; input.value = parts.join(" "); }
    }
    function args(s) { var a = [], re = /"([^"]*)"|'([^']*)'|(\S+)/g, m; while ((m = re.exec(s))) a.push(m[1] != null ? m[1] : m[2] != null ? m[2] : m[3]); return a; }
    var CMDS = ["help", "ls", "cd", "pwd", "cat", "echo", "clear", "yathinfetch", "neofetch", "python", "python3", "whoami", "date", "uname", "open", "exit", "sudo", "history"];
    function run(cmd) {
      if (!cmd) return;
      var a = args(cmd), c = a[0];
      switch (c) {
        case "help":
          out('<span class="ac">Commands that work in this demo</span>\n' +
            "  help              this list\n  ls [folder]       list files\n  cd &lt;folder&gt;       change folder\n  pwd               where am I?\n  cat &lt;file&gt;        show a text file\n" +
            '  echo &lt;text&gt;       print text\n  yathinfetch       system info (neofetch style)\n  python -c "print(...)"   run a print\n' +
            "  open &lt;app&gt;        open prism, files, settings, destin…\n  whoami, date, uname, history\n  clear             clear the screen (Ctrl+L)\n  exit              close Terminal\n" +
            '<span class="dim">The real Yathin OS has a full Linux terminal with Python 3.</span>');
          break;
        case "ls": {
          var p = a[1] ? fsResolve(cwd, a[1]) : cwd, n = fsGet(p);
          if (!n) { outT("ls: cannot access '" + a[1] + "': No such file or directory", "er"); break; }
          if (n.type !== "dir") { outT(a[1]); break; }
          out(Object.keys(n.kids).map(function (k) { var d = n.kids[k].type === "dir"; return d ? '<span class="pa">' + esc(k) + "/</span>" : esc(k); }).join("   ") || '<span class="dim">(empty)</span>');
          break; }
        case "cd": {
          if (!a[1] || a[1] === "~") { cwd = []; setPrompt(); win.setTitle("guest@yathinos: ~"); break; }
          var np = fsResolve(cwd, a[1]), nn = fsGet(np);
          if (!nn) outT("cd: " + a[1] + ": No such file or directory", "er");
          else if (nn.type !== "dir") outT("cd: " + a[1] + ": Not a directory", "er");
          else { cwd = np; setPrompt(); win.setTitle("guest@yathinos: " + pathStr()); }
          break; }
        case "pwd": outT("/home/guest" + (cwd.length ? "/" + cwd.join("/") : "")); break;
        case "cat": {
          if (!a[1]) { outT("cat: missing file name", "er"); break; }
          var f = fsGet(fsResolve(cwd, a[1]));
          if (!f) outT("cat: " + a[1] + ": No such file or directory", "er");
          else if (f.type === "dir") outT("cat: " + a[1] + ": Is a directory", "er");
          else if (f.type === "txt") outT(f.body);
          else outT("cat: " + a[1] + ": binary file (open it in Files)", "dim");
          break; }
        case "echo": outT(cmd.replace(/^echo\s?/, "").replace(/^(["'])(.*)\1$/, "$2")); break;
        case "clear": $$("div", term).forEach(function (d) { if (d !== line) d.remove(); }); break;
        case "yathinfetch": case "neofetch": fetchInfo(); break;
        case "python": case "python3": python(cmd, a); break;
        case "whoami": outT("guest"); break;
        case "date": outT(new Date().toString()); break;
        case "uname": outT(a[1] === "-a" ? "Linux yathinos 6.1.0-yathin #1 SMP PREEMPT_DYNAMIC Debian 6.1 x86_64 GNU/Linux (demo)" : "Linux"); break;
        case "history": outT(hist.map(function (x, i) { return "  " + (i + 1) + "  " + x; }).join("\n")); break;
        case "open": {
          var map = { prism: "prism", browser: "prism", files: "files", settings: "settings", destin: "destin", maps: "destin", shield: "shield", blocks: "blocks", ai: "ai", games: "games", docs: "docs", mail: "mail", video: "video" };
          var key = (a[1] || "").toLowerCase(), id = Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
          if (id) { openApp(id); outT("Opening " + APPS[id].name + "…", "dim"); } else outT("open: try one of " + Object.keys(map).join(", "), "er");
          break; }
        case "exit": closeWin(win); break;
        case "sudo": outT("[sudo] password for guest: \nNice try! The demo has no admin powers. Download Yathin OS for the real thing.", "dim"); break;
        case "apt": case "apt-get": outT("E: Can't install packages in a browser demo. On Yathin OS: sudo apt install <package>", "er"); break;
        default: outT(c + ": command not found. Type 'help'.", "er");
      }
    }
    function fetchInfo() {
      var up = Math.max(1, Math.round((Date.now() - BOOTED) / 60000));
      var logo = "   __   __\n   \\ \\ / /\n    \\ V / \n     | |  \n     |_|  ";
      var info = '<span class="ac">guest</span>@<span class="ac">yathinos</span>\n-----------------\n' +
        '<span class="ac">OS</span>: Yathin OS ' + VERSION + " (browser demo)\n" + '<span class="ac">Base</span>: Debian 12 (bookworm)\n' +
        '<span class="ac">Desktop</span>: GNOME 43 · Android style\n<span class="ac">Shell</span>: ysh 0.2\n' +
        '<span class="ac">Uptime</span>: ' + up + " min\n" + '<span class="ac">Resolution</span>: ' + innerWidth + "x" + innerHeight + "\n" +
        '<span class="ac">Wallpaper</span>: ' + YWall.DESIGNS[S.wall].name + (S.dark ? " (dark)" : " (light)") + "\n" +
        '<span class="ac">Wi-Fi</span>: ' + esc(S.wifi.connected || "not connected") + "\n" +
        '<span class="ac">Made by</span>: Yathin Pedamallu · Yathin Looops\n' +
        ["#6750a4", "#d0bcff", "#7d5260", "#386a20", "#0061a4", "#f2a60c"].map(function (c) { return '<span style="background:' + c + '">&nbsp;&nbsp;&nbsp;</span>'; }).join("");
      out('<div class="fetch"><pre>' + esc(logo) + "</pre><div>" + info + "</div></div>");
    }
    function python(cmd, a) {
      if (a[1] === "--version" || a[1] === "-V") { outT("Python 3.11.2"); return; }
      if (a[1] !== "-c") { outT("This demo runs one-liners only: python -c \"print('Hello')\"", "dim"); return; }
      var m = cmd.match(/-c\s+(["'])([\s\S]*)\1\s*$/);
      var code = m ? m[2] : a.slice(2).join(" ");
      try { outT(pyRun(code)); } catch (err) { outT(err.message, "er"); }
    }
  }

  /* A tiny Python print() simulator: strings, numbers, + - * / // % **, (), len/str/int/abs/round/upper/lower. */
  function pyRun(code) {
    var stmts = code.split(/;|\n/).map(function (s) { return s.trim(); }).filter(Boolean), outp = [];
    if (!stmts.length) return "";
    stmts.forEach(function (s) {
      var m = s.match(/^print\s*\(([\s\S]*)\)$/);
      if (!m) throw new Error("This demo only simulates print(). Download Yathin OS for full Python 3.");
      var P = pyParser(m[1]); var vals = P.args(); outp.push(vals.map(pyStr).join(" ")); if (outp.join("\n").length > 200000) throw new Error("MemoryError: that output is too big for this demo");
    });
    return outp.join("\n");
  }
  function pyStr(v) {
    if (v === true) return "True"; if (v === false) return "False"; if (v === null) return "None";
    if (v instanceof Number) { var x = v.valueOf(); return v.__f && Number.isInteger(x) ? x.toFixed(1) : String(x); }
    if (typeof v === "number") { if (v === Infinity) return "inf"; return String(v); }
    return String(v);
  }
  function pyParser(src) {
    var toks = [], i = 0, re = /\s*(?:(\d+\.\d*|\.\d+|\d+)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\*\*|\/\/|==|!=|<=|>=|[-+*/%(),.<>])|([A-Za-z_]\w*))/y, m;
    while (i < src.length) {
      re.lastIndex = i; m = re.exec(src);
      if (!m || m[0].length === 0) { if (/^\s*$/.test(src.slice(i))) break; throw new Error("SyntaxError: invalid syntax"); }
      i = re.lastIndex;
      if (m[1]) toks.push({ t: "n", v: parseFloat(m[1]), f: m[1].indexOf(".") >= 0 });
      else if (m[2]) toks.push({ t: "s", v: m[2].slice(1, -1).replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\(.)/g, "$1") });
      else if (m[3]) toks.push({ t: "o", v: m[3] });
      else if (m[4]) toks.push({ t: "id", v: m[4] });
    }
    var p = 0;
    function peek(v) { return toks[p] && toks[p].t === "o" && toks[p].v === v; }
    function eat(v) { if (!peek(v)) throw new Error("SyntaxError: invalid syntax"); p++; }
    function num(x, isF) { if (isF && Number.isInteger(x)) { var o = new Number(x); o.__f = true; return o; } return x; }
    function isF(x) { return (x instanceof Number && !!x.__f) || (typeof x === "number" && !Number.isInteger(x)); }
    function N(x) { return x instanceof Number ? x.valueOf() : x; }
    function cmp() {
      var a = add();
      while (peek("==") || peek("!=") || peek("<") || peek(">") || peek("<=") || peek(">=")) {
        var op = toks[p++].v, b = add(), x = N(a), y = N(b);
        a = op === "==" ? x === y : op === "!=" ? x !== y : op === "<" ? x < y : op === ">" ? x > y : op === "<=" ? x <= y : x >= y;
      }
      return a;
    }
    function add() {
      var a = mul();
      while (peek("+") || peek("-")) {
        var op = toks[p++].v, b = mul();
        if (typeof N(a) === "string" || typeof N(b) === "string") {
          if (op === "-" || typeof N(a) !== typeof N(b)) throw new Error("TypeError: can only concatenate str (not \"" + (typeof N(b) === "string" ? "str" : "int") + "\") to str");
          a = N(a) + N(b);
        } else { var f = isF(a) || isF(b); a = num(op === "+" ? N(a) + N(b) : N(a) - N(b), f); }
      }
      return a;
    }
    function mul() {
      var a = un();
      while (peek("*") || peek("/") || peek("//") || peek("%")) {
        var op = toks[p++].v, b = un(), x = N(a), y = N(b);
        if (op === "*" && (typeof x === "string" || typeof y === "string")) { var s = typeof x === "string" ? x : y, k = typeof x === "string" ? y : x; if (s.length * Math.max(0, k | 0) > 100000) throw new Error("MemoryError: that string is too big for this demo"); a = new Array(Math.max(0, k | 0) + 1).join(s); continue; }
        if (typeof x === "string" || typeof y === "string") throw new Error("TypeError: unsupported operand type(s) for " + op);
        if ((op === "/" || op === "//" || op === "%") && y === 0) throw new Error("ZeroDivisionError: division by zero");
        var f = isF(a) || isF(b);
        a = op === "*" ? num(x * y, f) : op === "/" ? num(x / y, true) : op === "//" ? num(Math.floor(x / y), f) : num(((x % y) + y) % y, f);
      }
      return a;
    }
    function un() { if (peek("-")) { p++; var v = un(); return num(-N(v), isF(v)); } if (peek("+")) { p++; return un(); } return pow(); }
    function pow() { var a = post(); if (peek("**")) { p++; var b = un(); var r = Math.pow(N(a), N(b)); return num(r, isF(a) || isF(b) || N(b) < 0); } return a; }
    function post() {
      var a = atom();
      while (peek(".")) {
        p++; var t = toks[p++]; if (!t || t.t !== "id") throw new Error("SyntaxError: invalid syntax");
        eat("("); eat(")");
        var s = N(a); if (typeof s !== "string") throw new Error("AttributeError: object has no attribute '" + t.v + "'");
        var fns = { upper: function () { return s.toUpperCase(); }, lower: function () { return s.toLowerCase(); }, title: function () { return s.replace(/\b\w/g, function (c) { return c.toUpperCase(); }); }, strip: function () { return s.trim(); } };
        if (!fns[t.v]) throw new Error("AttributeError: 'str' object has no attribute '" + t.v + "' (in this demo)");
        a = fns[t.v]();
      }
      return a;
    }
    function atom() {
      var t = toks[p];
      if (!t) throw new Error("SyntaxError: unexpected end");
      if (t.t === "n") { p++; return num(t.v, t.f); }
      if (t.t === "s") { p++; var s = t.v; while (toks[p] && toks[p].t === "s") s += toks[p++].v; return s; }
      if (peek("(")) { p++; var v = cmp(); eat(")"); return v; }
      if (t.t === "id") {
        p++;
        if (t.v === "True") return true; if (t.v === "False") return false; if (t.v === "None") return null;
        var F = { len: function (x) { return String(N(x)).length; }, str: function (x) { return pyStr(x); }, int: function (x) { var r = parseInt(N(x), 10); if (isNaN(r)) throw new Error("ValueError: invalid literal for int()"); return r; },
          float: function (x) { return num(parseFloat(N(x)), true); }, abs: function (x) { return num(Math.abs(N(x)), isF(x)); }, round: function (x, n) { var k = Math.pow(10, N(n) || 0); return num(Math.round(N(x) * k) / k, n !== undefined && N(n) > 0); },
          max: function () { return Math.max.apply(null, [].map.call(arguments, N)); }, min: function () { return Math.min.apply(null, [].map.call(arguments, N)); } };
        if (!F[t.v]) throw new Error("NameError: name '" + t.v + "' is not defined");
        eat("("); var as = []; if (!peek(")")) { as.push(cmp()); while (peek(",")) { p++; as.push(cmp()); } } eat(")");
        return F[t.v].apply(null, as);
      }
      throw new Error("SyntaxError: invalid syntax");
    }
    return { args: function () {
      var as = []; if (!toks.length) return as;
      as.push(cmp()); while (peek(",")) { p++; if (toks[p] && toks[p].t === "id" && (toks[p].v === "sep" || toks[p].v === "end")) throw new Error("This demo doesn't support sep= or end="); as.push(cmp()); }
      if (p < toks.length) throw new Error("SyntaxError: invalid syntax");
      return as;
    } };
  }
  window.__pyRun = pyRun;   // handy for testing

  /* ================= FILES ================= */
  function Files(body, win) {
    var cwd = [], sel = null;
    var PLACES = [["Home", []], ["Desktop", ["Desktop"]], ["Documents", ["Documents"]], ["Downloads", ["Downloads"]], ["Pictures", ["Pictures"]], ["Music", ["Music"]], ["Videos", ["Videos"]]];
    var side = h("div", { class: "set-side" });
    var path = h("div", { class: "f-path" }), grid = h("div", { class: "f-grid", role: "list" }), status = h("div", { class: "f-status" });
    body.appendChild(h("div", { class: "files" }, [side, h("div", { class: "f-main" }, [path, grid, status])]));
    PLACES.forEach(function (pl) {
      side.appendChild(h("button", { "data-place": pl[0], onclick: function () { nav(pl[1]); } }, [h("i", { html: SVG.folder.replace("<svg", '<svg style="width:18px;height:18px"'), style: "display:contents" }), h("span", { text: pl[0] })]));
    });
    function icon(n) { return { dir: SVG.folder, txt: SVG.file, wall: SVG.image, img: SVG.image, video: SVG.video, music: SVG.music, iso: SVG.disc }[n.type] || SVG.file; }
    function nav(p) { cwd = p.slice(); sel = null; draw(); }
    function draw() {
      var node = fsGet(cwd);
      path.innerHTML = "";
      path.appendChild(h("button", { text: "Home", onclick: function () { nav([]); } }));
      cwd.forEach(function (seg, i) { path.appendChild(document.createTextNode("›")); path.appendChild(h("button", { text: seg, onclick: function () { nav(cwd.slice(0, i + 1)); } })); });
      $$("button", side).forEach(function (b) { var pl = PLACES.filter(function (x) { return x[0] === b.dataset.place; })[0]; b.classList.toggle("on", pl[1].join("/") === cwd.join("/")); });
      grid.innerHTML = "";
      var keys = Object.keys(node.kids).sort(function (a, b) { var da = node.kids[a].type === "dir", db = node.kids[b].type === "dir"; return da === db ? a.localeCompare(b) : da ? -1 : 1; });
      keys.forEach(function (k) {
        var n = node.kids[k];
        var b = h("button", { class: "fi", role: "listitem", title: k, html: icon(n) }); b.appendChild(document.createTextNode(k));
        b.onclick = function () { sel = k; $$(".fi", grid).forEach(function (x) { x.classList.toggle("sel", x === b); }); status.textContent = "“" + k + "” selected · double-click to open"; };
        b.ondblclick = function () { openItem(k, n); };
        b.onkeydown = function (e) { if (e.key === "Enter") openItem(k, n); };
        grid.appendChild(b);
      });
      if (!keys.length) grid.appendChild(h("div", { style: "color:var(--muted);grid-column:1/-1;padding:30px;text-align:center", text: "This folder is empty" }));
      status.textContent = keys.length + " items · /home/guest" + (cwd.length ? "/" + cwd.join("/") : "");
      win.setTitle(cwd.length ? cwd[cwd.length - 1] : "Home");
    }
    function openItem(k, n) {
      if (n.type === "dir") { nav(cwd.concat([k])); return; }
      if (n.type === "wall") { setWall(n.id); toast("Wallpaper set to " + YWall.DESIGNS[n.id].name); return; }
      if (n.type === "iso") { toast("That's the real thing — get it from the Yathin OS site"); return; }
      if (n.type === "txt") {
        var wrap = h("div", { class: "dlg-wrap", onclick: function (e) { if (e.target === wrap) wrap.remove(); } }, [h("div", { class: "dlg", style: "width:480px" }, [h("h3", { text: k }),
          h("pre", { style: "white-space:pre-wrap;font:14px/1.5 var(--mono);background:var(--win);padding:12px;border-radius:12px;max-height:260px;overflow:auto", text: n.body }),
          h("div", { class: "acts" }, [h("button", { class: "btn primary", text: "Close", onclick: function () { wrap.remove(); } })])])]);
        body.appendChild(wrap); return;
      }
      toast("Previews of " + k + " work on the real Yathin OS");
    }
    nav([]);
  }

  /* ================= YATHIN BLOCKS ================= */
  function Blocks(body, win) {
    var PAL = [
      { k: "move", n: 40, label: "move 40 steps" }, { k: "move", n: 20, label: "move 20 steps" },
      { k: "turn", n: 90, label: "turn ↻ 90°" }, { k: "turn", n: -90, label: "turn ↺ 90°" }, { k: "turn", n: 45, label: "turn ↻ 45°" },
      { k: "pen", label: "change pen color" }, { k: "say", label: "say “Hello!”" }
    ];
    var script = [PAL[0], PAL[2]], reps = 4, running = false;
    var pal = h("div", { class: "blk-col" }, [h("h4", { text: "Blocks" })]);
    var drop = h("div", { class: "blk-drop", "aria-label": "Your script" });
    var scr = h("div", { class: "blk-col" }, [h("h4", { text: "Your script" }), drop]);
    var cv = h("canvas", { width: 400, height: 300, "aria-label": "Stage" });
    var repSel = h("select", { "aria-label": "Repeat", style: "border-radius:8px;padding:4px 6px;background:var(--input);color:var(--text);border:0" });
    [1, 2, 3, 4, 5, 6, 8, 12].forEach(function (n) { repSel.appendChild(h("option", { value: n, text: "× " + n, selected: n === reps })); });
    repSel.onchange = function () { reps = +repSel.value; };
    var stage = h("div", { class: "blk-stage" }, [h("h4", { style: "margin:0;font-size:13px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em", text: "Stage" }), cv,
      h("div", { class: "acts" }, [h("button", { class: "btn primary", text: "▶ Run", onclick: function () { run(); } }), h("button", { class: "btn", text: "Reset", onclick: function () { reset(); } }),
        h("span", { class: "b rep", style: "width:auto;margin:0;cursor:default;display:flex;gap:6px;align-items:center" }, ["repeat", repSel])]),
      h("small", { html: "Drag blocks into your script (or tap them). Try <b>move 40</b> + <b>turn 90</b> × 4 to draw a square. This is a tiny taste — <a href=\"../\" target=\"_top\">get Yathin OS</a> for the real thing." })]);
    body.appendChild(h("div", { class: "blk" }, [pal, scr, stage]));
    PAL.forEach(function (b, i) {
      var el = h("button", { class: "b " + b.k, draggable: "true", text: b.label, "data-i": i });
      el.addEventListener("dragstart", function (e) { e.dataTransfer.setData("text/plain", String(i)); e.dataTransfer.effectAllowed = "copy"; });
      el.addEventListener("click", function () { script.push(b); drawScript(); });
      pal.appendChild(el);
    });
    drop.addEventListener("dragover", function (e) { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", function () { drop.classList.remove("over"); });
    drop.addEventListener("drop", function (e) { e.preventDefault(); drop.classList.remove("over"); var i = +e.dataTransfer.getData("text/plain"); if (PAL[i]) { script.push(PAL[i]); drawScript(); } });
    function drawScript() {
      drop.innerHTML = "";
      if (!script.length) drop.appendChild(h("div", { class: "empty", text: "Drop blocks here" }));
      script.forEach(function (b, i) {
        drop.appendChild(h("div", { class: "b " + b.k, style: "cursor:default" }, [b.label, h("button", { class: "del", "aria-label": "Remove block", text: "✕", onclick: function () { script.splice(i, 1); drawScript(); } })]));
      });
    }
    var ctx = cv.getContext("2d"), st, COLORS = ["#6750a4", "#e2557a", "#0fbd8c", "#4c97ff", "#ffab19"];
    function reset() { st = { x: 200, y: 150, a: -90, c: 0, say: "" }; ctx.clearRect(0, 0, 400, 300); grid(); sprite(); }
    function grid() { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, 400, 300); ctx.strokeStyle = "#f0ecf6"; ctx.lineWidth = 1; for (var x = 0; x <= 400; x += 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 300); ctx.stroke(); } for (var y = 0; y <= 300; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(400, y); ctx.stroke(); } }
    var trail = [];
    function sprite() {
      grid();
      trail.forEach(function (s) { ctx.strokeStyle = s.c; ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke(); });
      ctx.save(); ctx.translate(st.x, st.y); ctx.rotate((st.a + 90) * Math.PI / 180);
      ctx.fillStyle = "#6750a4"; ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(11, 10); ctx.lineTo(-11, 10); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center"; ctx.fillText("Y", 0, 6); ctx.restore();
      if (st.say) { ctx.font = "14px sans-serif"; var w = ctx.measureText(st.say).width + 18; ctx.fillStyle = "#fff"; ctx.strokeStyle = "#6750a4"; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(st.x + 14, st.y - 44, w, 28, 12) : ctx.rect(st.x + 14, st.y - 44, w, 28); ctx.fill(); ctx.stroke(); ctx.fillStyle = "#1d1b20"; ctx.textAlign = "left"; ctx.fillText(st.say, st.x + 23, st.y - 25); }
    }
    function run() {
      if (running) return; if (!script.length) { toast("Add some blocks first"); return; }
      running = true; trail = []; reset();
      var steps = []; for (var r = 0; r < reps; r++) steps = steps.concat(script);
      var i = 0;
      (function next() {
        if (i >= steps.length || WM.wins[win.id] !== win) { running = false; return; }
        var b = steps[i++]; st.say = "";
        if (b.k === "move") { var rad = st.a * Math.PI / 180, nx = st.x + Math.cos(rad) * b.n * 1.5, ny = st.y + Math.sin(rad) * b.n * 1.5; nx = Math.max(10, Math.min(390, nx)); ny = Math.max(10, Math.min(290, ny)); trail.push({ x1: st.x, y1: st.y, x2: nx, y2: ny, c: COLORS[st.c % COLORS.length] }); st.x = nx; st.y = ny; }
        else if (b.k === "turn") st.a += b.n;
        else if (b.k === "pen") st.c++;
        else if (b.k === "say") st.say = "Hello!";
        sprite(); setTimeout(next, 260);
      })();
    }
    drawScript(); trail = []; reset();
  }

  /* ================= ONLINE APPS (web apps that open in Prism) ================= */
  function WebApp(body, win, id) {
    var app = APPS[id];
    body.appendChild(h("div", { class: "info" }, [h("div", null, [
      h("img", { class: "big", src: app.icon, alt: "" }),
      h("h2", { text: app.name + " opens in Prism" }),
      h("span", { class: "pill", text: "Online Apps on Yathin OS" }),
      h("p", { text: "On the real Yathin OS, " + app.name + " opens in Prism, the built-in browser — sign in with your account and it works like an app in the dock. This browser demo can't open that site." }),
      h("div", { class: "acts" }, [h("button", { class: "btn primary", text: "Try it in Prism", onclick: function () { closeWin(win); var p = openApp("prism", app.web); } }),
        h("a", { class: "btn", href: "../", target: "_top", text: "Download Yathin OS" })])
    ])]));
  }

  /* ================= WELCOME TOUR ================= */
  function Tour(body, win) {
    var SL = [
      { icon: "yathin-os.svg", t: "Welcome to Yathin OS", pill: "Browser demo", p: "An Android-style Linux for laptops. Click around: everything here is pretend but interactive.", b: ["Open Prism", "prism"] },
      { icon: "prism.webp", t: "Prism", pill: "In the dock", p: "The built-in browser. In this demo it opens Yathin Looops pages; on the real OS it browses the whole web.", b: ["Open Prism", "prism"] },
      { icon: "yathin-settings.svg", t: "Make it yours", pill: "Yathin Settings", p: "Switch the animated wallpaper, try dark style, join a Wi-Fi network or turn on Kids Mode.", b: ["Open Settings", "settings"] },
      { icon: "yathin-shield.svg", t: "Yathin Shield", pill: "Free and built in", p: "Firewall, security updates, Safe Browsing and Scam Guard, which warns about scam links and pushy messages.", b: ["Open Shield", "shield"] },
      { icon: "terminal.svg", t: "Terminal", pill: "For the curious", p: "Type help, yathinfetch, or python -c \"print('hi')\".", b: ["Open Terminal", "terminal"] }
    ];
    var i = 0, holder = h("div", { class: "info" }), dots = h("div", { class: "dots" });
    var back = h("button", { class: "btn", text: "Back", onclick: function () { if (i > 0) { i--; draw(); } } });
    var next = h("button", { class: "btn primary", text: "Next", onclick: function () { if (i < SL.length - 1) { i++; draw(); } else closeWin(win); } });
    body.appendChild(h("div", { class: "tour" }, [holder, h("div", { class: "tour-nav" }, [back, dots, next])]));
    function draw() {
      var s = SL[i]; holder.innerHTML = "";
      holder.appendChild(h("div", null, [h("img", { class: "big", src: A + s.icon, alt: "" }), h("h2", { text: s.t }), h("span", { class: "pill", text: s.pill }), h("p", { text: s.p }),
        h("div", { class: "acts" }, [h("button", { class: "btn primary", text: s.b[0], onclick: function () { openApp(s.b[1]); } })])]));
      dots.innerHTML = ""; SL.forEach(function (_, k) { dots.appendChild(h("i", { class: k === i ? "on" : "" })); });
      back.disabled = i === 0; back.style.opacity = i === 0 ? .4 : 1; next.textContent = i === SL.length - 1 ? "Done" : "Next";
    }
    draw();
  }

  /* ================= BOOT / LOCK / SESSION ================= */
  var BOOTED = Date.now(), bootTimer;
  function boot() {
    var b = $("#boot"); b.classList.remove("hidden", "fade");
    $("#lock").classList.add("hidden"); $("#desktop").classList.add("hidden");
    var msgs = ["Starting Yathin OS…", "Loading the desktop…", "Almost there…"], k = 0;
    $("#bootMsg").textContent = msgs[0];
    var iv = setInterval(function () { k++; if (msgs[k]) $("#bootMsg").textContent = msgs[k]; }, 750);
    function done() { clearInterval(iv); clearTimeout(bootTimer); b.classList.add("fade"); setTimeout(function () { b.classList.add("hidden"); }, 500); showLock(); }
    bootTimer = setTimeout(done, 2400);
    $("#bootSkip").onclick = done;
  }
  function showLock() {
    var l = $("#lock"); l.classList.remove("hidden", "leave");
    if (!lockWall) { lockWall = new YWall.Live($("#lockWall"), { id: S.wall, dark: true }); }
    lockWall.size(); lockWall.set(S.wall, true); lockWall.start();
    if (document.body.classList.contains("small") && !store.get("mnClosed", false)) $("#mobileNote").classList.add("show");
    setTimeout(function () { $("#loginBtn").focus(); }, 100);
  }
  var firstLogin = true;
  function login() {
    var l = $("#lock"); l.classList.add("leave");
    var d = $("#desktop"); d.classList.remove("hidden");
    setTimeout(function () { l.classList.add("hidden"); if (lockWall) lockWall.stop(); }, 450);
    if (!wall) { wall = new YWall.Live($("#wall"), { id: S.wall, dark: S.dark }); wall.animate = S.animate; }
    wall.size(); wall.set(S.wall, S.dark); wall.start();
    renderDock(); tick();
    if (firstLogin) {
      firstLogin = false;
      setTimeout(function () { if (!new URLSearchParams(location.search).has("notour")) openApp("welcome"); }, 350);
      if (document.body.classList.contains("small")) setTimeout(function () { toast("Best on a computer — but go ahead and tap around"); }, 900);
    }
  }
  function lockScreen() { closeOverlays(); if (wall) wall.stop(); $("#desktop").classList.add("hidden"); showLock(); }
  function restart() {
    closeOverlays(); Object.keys(WM.wins).forEach(function (k) { var w = WM.wins[k]; if (w.onClose) try { w.onClose(); } catch (e) {} w.el.remove(); delete WM.wins[k]; });
    if (wall) wall.stop(); BOOTED = Date.now(); boot();
  }

  /* ---------------- Wiring ---------------- */
  document.documentElement.dataset.theme = S.dark ? "dark" : "light";
  document.documentElement.style.setProperty("--accent", S.accent);
  $("#loginBtn").onclick = login;
  $("#mnClose").onclick = function () { $("#mobileNote").classList.remove("show"); store.set("mnClosed", true); };
  $("#actBtn").onclick = function () { toggleGrid(); };
  $("#tbClock").onclick = function () { toast(new Date().toLocaleString()); };
  $("#tbStatus").onclick = function () {
    var q = $("#qs"), show = q.classList.contains("hidden");
    $("#grid").classList.add("hidden"); $("#actBtn").classList.remove("on");
    if (show) renderQS(); q.classList.toggle("hidden", !show); $("#tbStatus").classList.toggle("on", show);
  };
  $("#gridSearch").addEventListener("input", function (e) { renderGrid(e.target.value); });
  $("#gridSearch").addEventListener("keydown", function (e) { if (e.key === "Enter") { var f = $("#gridApps .ga"); if (f) f.click(); } });
  $("#grid").addEventListener("click", function (e) { if (e.target.id === "grid" || e.target.id === "gridApps") toggleGrid(false); });
  $("#windows").addEventListener("pointerdown", function (e) { if (e.target.id === "windows") closeOverlays(); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeOverlays();
    if (!$("#lock").classList.contains("hidden") && !$("#lock").classList.contains("leave") && (e.key === "Enter" || e.key === " ") && document.activeElement === document.body) login();
    if (e.ctrlKey && e.altKey && (e.key === "t" || e.key === "T")) { e.preventDefault(); openApp("terminal"); }
  });
  updateWifiIcon(); tick(); setInterval(tick, 1000 * 10);
  // expose a tiny API for tests and curious people
  window.YOS = { openApp: openApp, setWall: setWall, setDark: setDark, state: S, wm: WM, login: login };
  boot();
})();
