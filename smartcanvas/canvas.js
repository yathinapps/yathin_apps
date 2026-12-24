/* Smart Canvas · Visual Brainstorming · Part of Yathin Looops · Created by Yathin Pedamallu
   An infinite whiteboard: drop or paste messy notes, links and pictures, then Yathin AI (free, no key)
   organizes them into a mind map, an outline or a project timeline. Everything is saved on this device.
   Reuses from Maker 2.0 (../maker/): its poster templates (templates-more.js -> MK_MORE), its sticker, icon,
   arrow and emoji lists, its Iconify icon search, its Openverse + Wikimedia picture search, and the
   Yathin AI picture request ({v:2, mode:"image"}). The AI request shape and the sign-in/AI+ checks are the
   same as ../yai-brain.js ({v:2, mode:"gem"} -> Gemini-shaped reply). */
(function () {
  "use strict";
  var BRAIN = "https://yathin-ai.yathinlooops.workers.dev", ICO = "https://api.iconify.design/", L = localStorage;
  var $ = function (id) { return document.getElementById(id) };
  var root = $("sc"); if (!root) return;
  var vp = $("sc-vp"), world = $("sc-world"), wires = $("sc-wires");
  function uid() { return Math.random().toString(36).slice(2, 9) }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] }) }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)) }
  function num(v, d) { v = +v; return isFinite(v) ? v : d }

  /* ---------------- colors ---------------- */
  var PASTEL = { yellow: "#fef08a", pink: "#fbcfe8", green: "#bbf7d0", blue: "#bae6fd", purple: "#ddd6fe", orange: "#fed7aa", red: "#fecaca", teal: "#99f6e4", gray: "#e5e7eb", white: "#ffffff" };
  var STRONG = { yellow: "#eab308", pink: "#ec4899", green: "#22c55e", blue: "#3b82f6", purple: "#8b5cf6", orange: "#f97316", red: "#ef4444", teal: "#14b8a6", gray: "#6b7280", white: "#ffffff", black: "#111827" };
  var SWATCH = ["#fef08a", "#fbcfe8", "#bbf7d0", "#bae6fd", "#ddd6fe", "#fed7aa", "#fecaca", "#ffffff", "#8b5cf6", "#ef4444", "#3b82f6", "#22c55e", "#111827"];
  var BR = ["#8b5cf6", "#3b82f6", "#14b8a6", "#f97316", "#ec4899", "#22c55e", "#eab308", "#ef4444"];
  var BRP = ["#ddd6fe", "#bfdbfe", "#99f6e4", "#fed7aa", "#fbcfe8", "#bbf7d0", "#fef08a", "#fecaca"];
  function colorOf(c, strong) {
    if (!c) return null; c = String(c).trim().toLowerCase();
    if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/.test(c)) return c;
    var w = c.replace(/^(light|pale|dark|bright)\s*/, "");
    if (w === "violet") w = "purple"; if (w === "grey") w = "gray"; if (w === "cyan") w = "teal";
    return (strong ? STRONG[w] : PASTEL[w] || STRONG[w]) || null;
  }
  function lum(h) { h = String(h || "#fff").replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&"); var n = parseInt(h, 16); if (!isFinite(n)) return 1; return ((n >> 16) * .3 + ((n >> 8) & 255) * .59 + (n & 255) * .11) / 255 }
  function inkOn(bg) { return lum(bg) > .6 ? "#1f2937" : "#ffffff" }
  function soften(hex) { // a pastel of a strong color
    var i = BR.indexOf(hex); if (i >= 0) return BRP[i];
    for (var k in STRONG) if (STRONG[k] === hex) return PASTEL[k] || "#ffffff";
    return lum(hex) > .6 ? hex : "#ffffff";
  }

  /* ---------------- boards + storage ---------------- */
  var IDX = "sc-boards", B = null, sel = new Set(), selLink = null;
  function list() { try { var a = JSON.parse(L.getItem(IDX) || "[]"); return Array.isArray(a) ? a.filter(function (x) { return x && typeof x === "object" && x.id != null }) : [] } catch (e) { return [] } }
  function setList(a) { try { L.setItem(IDX, JSON.stringify(a)) } catch (e) { } }
  function newBoard(name) { return { id: uid(), name: name || "My board", items: [], links: [], view: { x: 0, y: 0, z: 1 }, updated: Date.now(), v: 1 } }
  function cleanItems(a) { return (Array.isArray(a) ? a : []).filter(function (o) { return o && typeof o === "object" && typeof o.type === "string" && o.id != null && isFinite(o.x) && isFinite(o.y) }) }
  function cleanLinks(a) { return (Array.isArray(a) ? a : []).filter(function (l) { return l && typeof l === "object" && l.from != null && l.to != null }).map(function (l) { l.id = String(l.id || uid()); if (l.w != null) l.w = num(l.w, 2.5); return l }) }
  function loadBoard(id) { try { var b = JSON.parse(L.getItem("sc-board-" + id) || "null"); if (b && typeof b === "object" && Array.isArray(b.items)) { b.items = cleanItems(b.items); b.links = cleanLinks(b.links); b.view = b.view && typeof b.view === "object" && isFinite(b.view.x) && isFinite(b.view.y) && +b.view.z > 0 ? b.view : { x: 0, y: 0, z: 1 }; b.name = String(b.name || "My board"); return b } } catch (e) { } return null }
  var saveT = 0, quotaWarned = false;
  function save(now) { clearTimeout(saveT); if (now) return doSave(); saveT = setTimeout(doSave, 350) }
  function doSave() {
    if (!B) return; B.updated = Date.now();
    var clean = JSON.stringify(B, function (k, v) { return k.charAt(0) === "_" ? undefined : v });
    try {
      L.setItem("sc-board-" + B.id, clean);
      var a = list().filter(function (x) { return x.id !== B.id }); a.unshift({ id: B.id, name: B.name, updated: B.updated, n: B.items.length }); setList(a);
      L.setItem("sc-last", B.id); quotaWarned = false;
    } catch (e) { if (!quotaWarned) { quotaWarned = true; toast("This device's storage is full. Remove some big pictures or old boards, or export to JSON.", 5000) } }
    if (tab === "boards") paneBoards();
  }

  /* ---------------- history (undo / redo) ---------------- */
  var HIST = [], HI = -1;
  function snapshot() { return { items: B.items.map(function (o) { var c = Object.assign({}, o); delete c._from; return c }), links: B.links.map(function (o) { return Object.assign({}, o) }) } }
  function commit() { HIST = HIST.slice(0, HI + 1); HIST.push(snapshot()); if (HIST.length > 100) HIST.shift(); HI = HIST.length - 1; updUndo(); save() }
  function resetHist() { HIST = [snapshot()]; HI = 0; updUndo() }
  function restore(s) { B.items = s.items.map(function (o) { return Object.assign({}, o) }); B.links = s.links.map(function (o) { return Object.assign({}, o) }); sel.clear(); selLink = null; renderAll(); save() }
  function undo() { if (HI > 0) { HI--; restore(HIST[HI]); updUndo() } }
  function redo() { if (HI < HIST.length - 1) { HI++; restore(HIST[HI]); updUndo() } }
  function updUndo() { $("sc-undo").disabled = HI <= 0; $("sc-redo").disabled = HI >= HIST.length - 1 }

  /* ---------------- view (pan / zoom) ---------------- */
  function V() { return B.view }
  function applyView() {
    var v = V(); world.style.transform = "translate(" + v.x + "px," + v.y + "px) scale(" + v.z + ")";
    var g = 24 * v.z; while (g < 12) g *= 4;
    vp.style.backgroundSize = g + "px " + g + "px"; vp.style.backgroundPosition = v.x + "px " + v.y + "px";
    $("sc-zoom").textContent = Math.round(v.z * 100) + "%"; placeSelbar();
  }
  function toWorld(cx, cy) { var r = vp.getBoundingClientRect(), v = V(); return { x: (cx - r.left - v.x) / v.z, y: (cy - r.top - v.y) / v.z } }
  function zoomAt(sx, sy, f) { var v = V(), nz = clamp(v.z * f, .08, 4); f = nz / v.z; v.x = sx - (sx - v.x) * f; v.y = sy - (sy - v.y) * f; v.z = nz; applyView(); save() }
  function zoomBy(f) { var r = vp.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, f) }
  function glide() { world.classList.add("glide"); clearTimeout(glide.t); glide.t = setTimeout(function () { world.classList.remove("glide") }, 500) }
  function bbox(items) {
    if (!items.length) return null; var a = { x: 1e9, y: 1e9, X: -1e9, Y: -1e9 };
    items.forEach(function (o) { a.x = Math.min(a.x, o.x); a.y = Math.min(a.y, o.y); a.X = Math.max(a.X, o.x + o.w); a.Y = Math.max(a.Y, o.y + o.h) });
    a.w = a.X - a.x; a.h = a.Y - a.y; return a;
  }
  function fitTo(bb, anim) {
    var r = vp.getBoundingClientRect(); if (!bb || !r.width) { B.view = { x: r.width / 2, y: r.height / 2, z: 1 }; applyView(); return }
    var pad = 60, z = clamp(Math.min((r.width - pad * 2) / Math.max(bb.w, 1), (r.height - pad * 2) / Math.max(bb.h, 1)), .08, 1.5);
    if (anim) glide();
    B.view = { z: z, x: r.width / 2 - (bb.x + bb.w / 2) * z, y: r.height / 2 - (bb.y + bb.h / 2) * z }; applyView(); save();
  }
  function fit(anim) { fitTo(bbox(B.items), anim) }
  function viewCenter() { var r = vp.getBoundingClientRect(); return toWorld(r.left + r.width / 2, r.top + r.height / 2) }

  /* ---------------- items ---------------- */
  var EL = {}; // id -> element
  function get(id) { for (var i = 0; i < B.items.length; i++) if (B.items[i].id === id) return B.items[i]; return null }
  function add(o, opts) {
    o.id = o.id && !get(o.id) ? o.id : uid(); o.x = num(o.x, 0); o.y = num(o.y, 0); o.w = Math.max(20, num(o.w, 200)); o.h = Math.max(20, num(o.h, 120));
    if (o.type === "frame") { var fi = 0; while (fi < B.items.length && B.items[fi].type === "frame") fi++; B.items.splice(fi, 0, o) } else B.items.push(o);
    if (!opts || !opts.quiet) renderItem(o);
    return o;
  }
  function note(text, x, y, color, extra) { var h = noteH(text, 200); return Object.assign({ type: "note", text: text || "", x: x, y: y, w: 200, h: h, color: color || "#fef08a" }, extra || {}) }
  function noteH(text, w) { var lines = 0; String(text || "").split("\n").forEach(function (ln) { lines += Math.max(1, Math.ceil(ln.length * 8.6 / Math.max(60, w - 28))) }); return Math.max(90, 32 + lines * 22) }
  function removeIds(ids) {
    var set = new Set(ids); B.items = B.items.filter(function (o) { return !set.has(o.id) });
    B.links = B.links.filter(function (l) { return !set.has(l.from) && !set.has(l.to) });
    ids.forEach(function (id) { sel.delete(id); if (EL[id]) { EL[id].remove(); delete EL[id] } });
  }

  function creditText(o) { var c = o.credit || {}; return [o.text, c.by && c.by !== c.source ? "by " + c.by : "", c.lic, c.source].filter(Boolean).join(" · ") + (c.url ? "\nSource: " + c.url : "") }
  /* numbers that go into style="" must really be numbers (board files can be shared and edited): num() is defined at the top */
  function itemHTML(o) {
    var t = o.type, h = "";
    if (t === "note") h = '<div class="card" style="background:' + esc(o.color || "#fef08a") + (o.tilt ? ";transform:rotate(" + num(o.tilt, 0) + "deg)" : "") + '"><div class="tx">' + esc(o.text) + "</div></div>";
    else if (t === "text") h = '<div class="card"><div class="tx" style="font-size:' + num(o.fs, 28) + "px" + (o.color ? ";color:" + esc(o.color) : "") + '">' + esc(o.text) + "</div></div>";
    else if (t === "shape") { var f = o.color || "#8b5cf6"; h = '<div class="card k-' + esc(o.kind || "round") + '" style="background:' + esc(f) + ";color:" + inkOn(f) + (o.fs ? ";font-size:" + num(o.fs, 16) + "px" : "") + '"><div class="tx">' + esc(o.text) + "</div></div>" }
    else if (t === "frame") h = '<div class="card" style="--fc:' + esc(o.color || "#8b5cf6") + '"></div><div class="ft tx" style="--fc:' + esc(o.color || "#8b5cf6") + '">' + esc(o.text || "Frame") + "</div>";
    else if (t === "link") {
      var d = domain(o.url);
      h = '<div class="card"><div class="lk-top"><img alt="" src="https://www.google.com/s2/favicons?sz=64&domain=' + encodeURIComponent(d) + '"><span>' + esc(d) + '</span><a href="' + esc(safeUrl(o.url)) + '" target="_blank" rel="noopener" title="Open link">Open ↗</a></div><div class="tx">' + esc(o.text || o.url) + "</div>" + (o.desc ? '<div class="lk-d">' + esc(o.desc) + "</div>" : "") + "</div>";
    }
    else if (t === "image") h = '<div class="card"' + (o.credit ? ' title="' + esc(creditText(o)) + '"' : "") + '><img alt="" draggable="false" src="' + esc(o.src) + '"><div class="tx">' + esc(o.text || "") + "</div></div>";
    else if (t === "sticker") h = '<div class="card">' + (o.src ? '<img alt="" draggable="false" src="' + esc(o.src) + '">' : '<span style="font-size:' + Math.round(Math.min(o.w, o.h) * .82) + 'px">' + esc(o.emoji || "⭐") + "</span>") + "</div>";
    else if (t === "poster") h = '<div class="card">' + posterHTML(o.tpl, o.w, o.h) + "</div>";
    return h + '<div class="rz" title="Resize"></div><div class="ch" title="Drag to connect">➜</div>';
  }
  function renderItem(o) {
    var e = EL[o.id];
    if (!e) { e = document.createElement("div"); e.dataset.id = o.id; EL[o.id] = e; world.appendChild(e) }
    e.className = "it t-" + o.type + (sel.has(o.id) ? " sel" : "") + (sel.size === 1 && sel.has(o.id) ? " solo" : "");
    if (!e._editing) e.innerHTML = itemHTML(o);
    place(o);
    return e;
  }
  function place(o) { var e = EL[o.id]; if (!e) return; e.style.transform = "translate(" + o.x + "px," + o.y + "px)"; e.style.width = o.w + "px"; e.style.height = o.h + "px" }
  function renderAll() {
    Object.keys(EL).forEach(function (id) { if (!get(id)) { EL[id].remove(); delete EL[id] } });
    B.items.forEach(function (o) { renderItem(o); world.appendChild(EL[o.id]) }); // keeps DOM order = z order
    renderWires(); markSel();
  }
  function markSel() {
    B.items.forEach(function (o) { var e = EL[o.id]; if (!e) return; e.classList.toggle("sel", sel.has(o.id)); e.classList.toggle("solo", sel.size === 1 && sel.has(o.id)) });
    renderWires(); placeSelbar();
  }

  /* ---------------- connectors ---------------- */
  function edgePoint(o, tx, ty) { // where the line from the box center toward (tx,ty) leaves the box
    var cx = o.x + o.w / 2, cy = o.y + o.h / 2, dx = tx - cx, dy = ty - cy;
    if (!dx && !dy) return { x: cx, y: cy };
    var sx = (o.w / 2 + 4) / Math.abs(dx || 1e-9), sy = (o.h / 2 + 4) / Math.abs(dy || 1e-9), s = Math.min(sx, sy);
    return { x: cx + dx * s, y: cy + dy * s };
  }
  function geom(l) {
    var a = get(l.from), b = get(l.to); if (!a || !b) return null;
    var ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    var p1 = edgePoint(a, bc.x, bc.y), p2 = edgePoint(b, ac.x, ac.y), dx = p2.x - p1.x, dy = p2.y - p1.y, c1, c2;
    if (Math.abs(dx) >= Math.abs(dy)) { c1 = { x: p1.x + dx * .45, y: p1.y }; c2 = { x: p2.x - dx * .45, y: p2.y } } else { c1 = { x: p1.x, y: p1.y + dy * .45 }; c2 = { x: p2.x, y: p2.y - dy * .45 } }
    var ang = Math.atan2(p2.y - c2.y, p2.x - c2.x), w = l.w || 2.5, s = 7 + w * 2;
    var head = [p2, { x: p2.x - s * Math.cos(ang - .45), y: p2.y - s * Math.sin(ang - .45) }, { x: p2.x - s * Math.cos(ang + .45), y: p2.y - s * Math.sin(ang + .45) }];
    var m = { x: .125 * p1.x + .375 * c1.x + .375 * c2.x + .125 * p2.x, y: .125 * p1.y + .375 * c1.y + .375 * c2.y + .125 * p2.y };
    return { p1: p1, c1: c1, c2: c2, p2: p2, head: head, mid: m, d: "M" + p1.x + " " + p1.y + " C" + c1.x + " " + c1.y + " " + c2.x + " " + c2.y + " " + p2.x + " " + p2.y };
  }
  function renderWires() {
    var gs = [], mn = { x: 1e9, y: 1e9 }, mx = { x: -1e9, y: -1e9 };
    B.links.forEach(function (l) {
      var g = geom(l); if (!g) return; [g.p1, g.p2, g.c1, g.c2].forEach(function (p) { mn.x = Math.min(mn.x, p.x); mn.y = Math.min(mn.y, p.y); mx.x = Math.max(mx.x, p.x); mx.y = Math.max(mx.y, p.y) });
      var c = l.color || "#64748b", w = num(l.w, 0) || 2.5;
      gs.push('<g data-l="' + esc(l.id) + '"' + (selLink === l.id ? ' class="sel"' : "") + '><path class="hit" stroke-width="16" d="' + g.d + '"/><path class="wire" stroke="' + esc(c) + '" stroke-width="' + w + '"' + (l.dash ? ' stroke-dasharray="7 6"' : "") + ' d="' + g.d + '"/>' +
        (l.arrow === false ? "" : '<path fill="' + esc(c) + '" d="M' + g.head.map(function (p) { return p.x + " " + p.y }).join(" L") + 'Z"/>') +
        (l.label ? '<text x="' + g.mid.x + '" y="' + (g.mid.y - 6) + '" text-anchor="middle" fill="' + esc(c) + '">' + esc(l.label) + "</text>" : "") + "</g>");
    });
    if (!gs.length) { wires.innerHTML = ""; wires.setAttribute("width", 0); return }
    var p = 60; mn.x -= p; mn.y -= p; mx.x += p; mx.y += p;
    wires.style.left = mn.x + "px"; wires.style.top = mn.y + "px"; wires.setAttribute("width", mx.x - mn.x); wires.setAttribute("height", mx.y - mn.y);
    wires.innerHTML = '<g transform="translate(' + (-mn.x) + " " + (-mn.y) + ')">' + gs.join("") + "</g>";
  }
  function link(from, to, extra) {
    if (!from || !to || from === to) return null;
    if (B.links.some(function (l) { return l.from === from && l.to === to })) return null;
    var l = Object.assign({ id: uid(), from: from, to: to }, extra || {}); B.links.push(l); return l;
  }

  /* ---------------- text editing ---------------- */
  var editing = null;
  function edit(id, caretEnd, initial) {
    var o = get(id), e = EL[id]; if (!o || !e) return; var tx = e.querySelector(".tx"); if (!tx) return;
    if (editing) stopEdit();
    editing = { id: id, before: o.text || "" }; e._editing = true;
    if (initial != null) tx.textContent = initial;
    tx.setAttribute("contenteditable", "true"); tx.spellcheck = true; tx.focus();
    var r = document.createRange(); r.selectNodeContents(tx); if (caretEnd || initial != null) r.collapse(false);
    var s = getSelection(); s.removeAllRanges(); s.addRange(r);
    tx.onblur = stopEdit;
    tx.onkeydown = function (ev) { if (ev.key === "Escape" || (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey))) { ev.preventDefault(); tx.blur() } ev.stopPropagation() };
    tx.oninput = function () { if (o.type === "note" || o.type === "shape" || o.type === "link") { var need = tx.scrollHeight + (o.type === "note" ? 26 : 24); if (need > o.h && o.type === "note") { o.h = need; place(o); renderWires() } } };
    hideSelbar();
  }
  function stopEdit() {
    if (!editing) return; var ed = editing; editing = null;
    var o = get(ed.id), e = EL[ed.id]; if (!o || !e) return; var tx = e.querySelector(".tx");
    tx.removeAttribute("contenteditable"); tx.onblur = tx.onkeydown = tx.oninput = null; e._editing = false;
    var t = tx.innerText.replace(/\u00a0/g, " ").replace(/\n+$/, "");
    if (o.type === "note" && !t.trim() && !ed.before) { removeIds([o.id]); renderWires(); commit(); return }
    o.text = t;
    if (o.type === "note") { var need = tx.scrollHeight + 26; if (need > o.h) o.h = need }
    if (o.type === "text") { o.w = Math.max(o.w, Math.min(900, tx.scrollWidth + 8)); o.h = Math.max(tx.scrollHeight + 4, 30) }
    renderItem(o); renderWires(); placeSelbar();
    if (t !== ed.before) commit();
  }

  /* ---------------- selection toolbar ---------------- */
  var selbar = $("sc-selbar");
  function hideSelbar() { selbar.classList.remove("on") }
  function placeSelbar() {
    if (editing || drag) return hideSelbar();
    var items = B.items.filter(function (o) { return sel.has(o.id) });
    if (!items.length && !selLink) return hideSelbar();
    var html = "", v = V(), pos;
    if (selLink) {
      var l = B.links.filter(function (x) { return x.id === selLink })[0], g = l && geom(l); if (!g) return hideSelbar();
      pos = { x: g.mid.x * v.z + v.x, y: g.mid.y * v.z + v.y - 14 };
      html = ["#64748b", "#8b5cf6", "#3b82f6", "#22c55e", "#f97316", "#ef4444", "#111827"].map(function (c) { return '<button class="sw" data-lc="' + c + '" style="background:' + c + '" title="Color"></button>' }).join("") +
        '<button data-a="label" title="Label">🏷️ Label</button><button data-a="arrow" title="Arrow on/off">' + (l.arrow === false ? "➜ Arrow" : "— Line") + '</button><button data-a="dash" title="Dashed">┄</button><button data-a="del" title="Delete">🗑️</button>';
    } else {
      var bb = bbox(items); pos = { x: (bb.x + bb.w / 2) * v.z + v.x, y: bb.y * v.z + v.y - 14 };
      var one = items.length === 1 ? items[0] : null, colorable = items.some(function (o) { return /note|shape|frame|text/.test(o.type) });
      if (colorable) html += SWATCH.map(function (c) { return '<button class="sw" data-c="' + c + '" style="background:' + c + '" title="Color"></button>' }).join("");
      if (one && /note|text|shape|frame|link|image/.test(one.type)) html += '<button data-a="edit" title="Edit text">✏️</button>';
      if (one && one.type === "text") html += '<button data-a="big" title="Bigger">A+</button><button data-a="small" title="Smaller">A−</button>';
      if (one && one.type === "poster") html += '<a class="sc-tb" style="min-height:30px;font-size:13px" href="../maker/" target="_blank" rel="noopener">Open Maker 2.0 ↗</a>';
      if (items.length > 1) html += '<button data-a="frame" title="Put in a frame">▢ Frame</button><button data-a="tidy" title="Line up in a grid">▦ Tidy</button>';
      html += '<button data-a="dup" title="Duplicate (Ctrl+D)">⧉</button><button data-a="front" title="Bring to front">⬆︎</button><button data-a="del" title="Delete">🗑️</button>';
    }
    selbar.innerHTML = html;
    var r = vp.getBoundingClientRect(); selbar.classList.add("on");
    var w = selbar.offsetWidth; selbar.style.left = clamp(pos.x, w / 2 + 6, r.width - w / 2 - 6) + "px"; selbar.style.top = Math.max(pos.y, 48) + "px";
  }
  selbar.addEventListener("pointerdown", function (e) { e.stopPropagation() });
  selbar.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return; var a = b.dataset.a, items = B.items.filter(function (o) { return sel.has(o.id) });
    if (b.dataset.lc || selLink) {
      var l = B.links.filter(function (x) { return x.id === selLink })[0]; if (!l) return;
      if (b.dataset.lc) l.color = b.dataset.lc;
      if (a === "arrow") l.arrow = l.arrow === false ? true : false;
      if (a === "dash") l.dash = !l.dash;
      if (a === "label") { var t = prompt("Label for this arrow:", l.label || ""); if (t === null) return; l.label = t.trim().slice(0, 60) }
      if (a === "del") { B.links = B.links.filter(function (x) { return x !== l }); selLink = null }
      renderWires(); placeSelbar(); commit(); return;
    }
    if (b.dataset.c) { items.forEach(function (o) { if (/note|shape|frame|text/.test(o.type)) { o.color = o.type === "text" && lum(b.dataset.c) > .8 ? o.color : b.dataset.c; renderItem(o) } }); commit(); return }
    if (a === "edit") return edit(items[0].id, true);
    if (a === "big" || a === "small") { var o = items[0]; o.fs = clamp((o.fs || 28) + (a === "big" ? 6 : -4), 12, 160); o.h = Math.round(o.fs * 1.35 * Math.max(1, String(o.text).split("\n").length)) + 6; renderItem(o); renderWires(); commit(); placeSelbar(); return }
    if (a === "dup") return duplicate();
    if (a === "front") { items.forEach(function (o) { if (o.type === "frame") return; B.items.splice(B.items.indexOf(o), 1); B.items.push(o) }); renderAll(); commit(); return }
    if (a === "del") return delSel();
    if (a === "frame") return frameAround(items, "Group");
    if (a === "tidy") { tidy(items); return }
  });
  function frameAround(items, title, color, quiet) {
    items = items.filter(function (o) { return o.type !== "frame" }); if (!items.length) return null;
    var bb = bbox(items), f = add({ type: "frame", text: title || "Group", color: color || "#8b5cf6", x: bb.x - 30, y: bb.y - 60, w: bb.w + 60, h: bb.h + 90 });
    renderAll(); if (!quiet) commit(); return f;
  }
  function tidy(items) {
    items = items.filter(function (o) { return o.type !== "frame" }); var bb = bbox(items), cols = Math.ceil(Math.sqrt(items.length)), cw = 0, rh = [];
    items.forEach(function (o) { cw = Math.max(cw, o.w) });
    items.sort(function (a, b) { return (a.y - b.y) || (a.x - b.x) });
    var y = bb.y, i = 0; while (i < items.length) { var row = items.slice(i, i + cols), h = 0; row.forEach(function (o, k) { o._from = { x: o.x, y: o.y }; o.x = bb.x + k * (cw + 24); o.y = y; h = Math.max(h, o.h) }); y += h + 24; i += cols }
    flyIn(items); commit();
  }

  function duplicate() {
    var items = B.items.filter(function (o) { return sel.has(o.id) }); if (!items.length) return; var map = {}; sel.clear();
    items.forEach(function (o) { var c = Object.assign({}, o, { id: uid(), x: o.x + 30, y: o.y + 30 }); map[o.id] = c.id; add(c); sel.add(c.id) });
    B.links.slice().forEach(function (l) { if (map[l.from] && map[l.to]) link(map[l.from], map[l.to], { color: l.color, label: l.label, w: l.w, arrow: l.arrow, dash: l.dash }) });
    renderAll(); commit();
  }
  function delSel() {
    if (selLink) { B.links = B.links.filter(function (x) { return x.id !== selLink }); selLink = null; renderWires(); hideSelbar(); commit(); return }
    if (!sel.size) return; removeIds(Array.from(sel)); renderWires(); hideSelbar(); commit();
  }

  /* ---------------- pointer: pan, zoom, select, move, resize, connect ---------------- */
  var ptrs = new Map(), drag = null, space = false, tool = "pan", boardActive = false, lastPt = null, connectFrom = null;
  function setTool(t) {
    tool = t; connectFrom = null;
    ["pan", "select", "connect"].forEach(function (k) { var b = $("sc-t-" + k); if (b) b.classList.toggle("on", k === t) });
    vp.classList.toggle("pan", t === "pan"); vp.classList.toggle("connect", t === "connect");
    if (t === "connect") toast("Tap one item, then another, to connect them.");
  }
  document.addEventListener("pointerdown", function (e) { boardActive = root.contains(e.target) && !e.target.closest(".sc-ai,.sc-side,.sc-top") ? true : root.contains(e.target) ? boardActive : false }, true);
  vp.addEventListener("pointerdown", function (e) {
    if (e.target.closest(".sc-selbar,.sc-mini,.sc-welcome")) return;
    if (e.target.isContentEditable) return;
    if (e.target.closest("a")) return;
    vp.focus({ preventScroll: true });
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) { // pinch
      if (drag && drag.moved) finishDrag(); var p = Array.from(ptrs.values());
      drag = { mode: "pinch", d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), c: { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 } }; return;
    }
    if (ptrs.size > 2) return;
    if (editing) stopEdit();
    try { vp.setPointerCapture(e.pointerId) } catch (er) { }
    var w = toWorld(e.clientX, e.clientY), itEl = e.target.closest(".it"), o = itEl && get(itEl.dataset.id), wire = e.target.closest("[data-l]");
    lastPt = w;
    if (e.button === 1 || space) { drag = { mode: "pan", sx: e.clientX, sy: e.clientY, vx: V().x, vy: V().y }; vp.classList.add("panning"); return }
    if (o && e.target.classList.contains("rz")) { drag = { mode: "resize", o: o, sx: w.x, sy: w.y, w: o.w, h: o.h, ar: o.h / o.w }; return }
    if (o && e.target.classList.contains("ch")) { drag = { mode: "wire", o: o, temp: true }; return }
    if (wire && !o) { sel.clear(); selLink = wire.dataset.l; markSel(); return }
    if (o) {
      if (tool === "connect") {
        if (!connectFrom) { connectFrom = o.id; sel.clear(); sel.add(o.id); selLink = null; markSel(); toast("Now tap the item to connect to.") }
        else { if (link(connectFrom, o.id, { color: "#64748b" })) { renderWires(); commit() } connectFrom = null; sel.clear(); markSel() }
        return;
      }
      selLink = null;
      if (e.shiftKey || e.metaKey || e.ctrlKey) { if (sel.has(o.id)) sel.delete(o.id); else sel.add(o.id); markSel(); return }
      if (!sel.has(o.id)) { sel.clear(); sel.add(o.id); markSel() }
      var moving = B.items.filter(function (x) { return sel.has(x.id) }), set = new Set(moving.map(function (x) { return x.id }));
      moving.filter(function (x) { return x.type === "frame" }).forEach(function (f) { // a frame carries what is inside it
        B.items.forEach(function (x) { if (!set.has(x.id) && x.type !== "frame" && (x.gen === f.id || (x.x >= f.x && x.y >= f.y && x.x + x.w <= f.x + f.w && x.y + x.h <= f.y + f.h))) { set.add(x.id); moving.push(x) } });
      });
      drag = { mode: "move", sx: w.x, sy: w.y, start: moving.map(function (x) { return { o: x, x: x.x, y: x.y } }), downOn: o.id, shift: false };
      hideSelbar(); return;
    }
    // empty board
    selLink = null;
    if (tool === "select" || e.shiftKey) { drag = { mode: "marq", sx: e.clientX, sy: e.clientY, add: e.shiftKey, base: new Set(sel) }; return }
    drag = { mode: "pan", sx: e.clientX, sy: e.clientY, vx: V().x, vy: V().y, clear: true }; vp.classList.add("panning");
  });
  vp.addEventListener("pointermove", function (e) {
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    lastPt = toWorld(e.clientX, e.clientY);
    if (!drag) return;
    if (drag.mode === "pinch") {
      var p = Array.from(ptrs.values()); if (p.length < 2) return;
      var d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), c = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 }, r = vp.getBoundingClientRect();
      V().x += c.x - drag.c.x; V().y += c.y - drag.c.y; zoomAt(c.x - r.left, c.y - r.top, d / (drag.d || d)); drag.d = d; drag.c = c; return;
    }
    if (drag.mode === "pan") { if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 3) drag.moved = true; V().x = drag.vx + e.clientX - drag.sx; V().y = drag.vy + e.clientY - drag.sy; applyView(); return }
    var w = toWorld(e.clientX, e.clientY);
    if (drag.mode === "move") {
      var dx = w.x - drag.sx, dy = w.y - drag.sy; if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3 / V().z) return; drag.moved = true;
      drag.start.forEach(function (s) { s.o.x = Math.round(s.x + dx); s.o.y = Math.round(s.y + dy); place(s.o) }); renderWires(); return;
    }
    if (drag.mode === "resize") {
      var o = drag.o, nw = Math.max(40, drag.w + w.x - drag.sx), nh = Math.max(30, drag.h + w.y - drag.sy); drag.moved = true;
      if (/image|sticker|poster/.test(o.type) && !e.shiftKey) nh = nw * drag.ar;
      o.w = Math.round(nw); o.h = Math.round(nh); if (o.type === "sticker" || o.type === "poster") renderItem(o); else place(o); renderWires(); return;
    }
    if (drag.mode === "wire") {
      drag.moved = true; var a = drag.o, from = { x: a.x + a.w, y: a.y + a.h / 2 };
      var tgt = document.elementFromPoint(e.clientX, e.clientY), te = tgt && tgt.closest && tgt.closest(".it");
      document.querySelectorAll(".hover-target").forEach(function (x) { x.classList.remove("hover-target") });
      if (te && te.dataset.id !== a.id) te.classList.add("hover-target");
      var tmp = document.getElementById("sc-tmpwire"); if (!tmp) { tmp = document.createElementNS("http://www.w3.org/2000/svg", "svg"); tmp.id = "sc-tmpwire"; tmp.setAttribute("style", "position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none;z-index:3"); world.appendChild(tmp) }
      tmp.innerHTML = '<path d="M' + from.x + " " + from.y + " L" + w.x + " " + w.y + '" stroke="#6366f1" stroke-width="' + 2.5 / Math.max(V().z, .3) + '" stroke-dasharray="6 5" fill="none"/>'; return;
    }
    if (drag.mode === "marq") {
      var r2 = vp.getBoundingClientRect(), x1 = Math.min(drag.sx, e.clientX), y1 = Math.min(drag.sy, e.clientY), x2 = Math.max(drag.sx, e.clientX), y2 = Math.max(drag.sy, e.clientY);
      var m = $("sc-marq"); m.hidden = false; m.style.left = x1 - r2.left + "px"; m.style.top = y1 - r2.top + "px"; m.style.width = x2 - x1 + "px"; m.style.height = y2 - y1 + "px";
      var a1 = toWorld(x1, y1), a2 = toWorld(x2, y2); sel = new Set(drag.add ? drag.base : []);
      B.items.forEach(function (o) { var inside = o.x >= a1.x && o.y >= a1.y && o.x + o.w <= a2.x && o.y + o.h <= a2.y, touch = o.type !== "frame" && o.x < a2.x && o.x + o.w > a1.x && o.y < a2.y && o.y + o.h > a1.y; if (inside || touch) sel.add(o.id) });
      markSel(); hideSelbar();
    }
  });
  function finishDrag(e) {
    var d = drag; drag = null; vp.classList.remove("panning"); if (!d) return;
    if (d.mode === "pan" && d.clear && !d.moved) { sel.clear(); selLink = null; markSel() }
    if (d.mode === "pan" && d.moved) save();
    if (d.mode === "move" && d.moved) commit();
    if (d.mode === "resize" && d.moved) { renderItem(d.o); commit() }
    if (d.mode === "marq") $("sc-marq").hidden = true;
    if (d.mode === "wire") {
      var tmp = document.getElementById("sc-tmpwire"); if (tmp) tmp.remove();
      var hv = document.querySelector(".hover-target"); document.querySelectorAll(".hover-target").forEach(function (x) { x.classList.remove("hover-target") });
      if (hv && hv.dataset.id !== d.o.id) { if (link(d.o.id, hv.dataset.id, { color: "#64748b" })) { renderWires(); commit() } }
      else if (e && d.moved) { // dropped on empty space: make a new note there and connect it
        var w = toWorld(e.clientX, e.clientY), n = add(note("", w.x - 10, w.y - 45, d.o.type === "note" ? d.o.color : "#fef08a")); link(d.o.id, n.id, { color: "#64748b" }); sel.clear(); sel.add(n.id); renderWires(); markSel(); commit(); edit(n.id, true);
      }
    }
    placeSelbar();
  }
  function up(e) { ptrs.delete(e.pointerId); if (drag && drag.mode === "pinch") { if (ptrs.size < 2) { drag = null; save() } return } finishDrag(e) }
  vp.addEventListener("pointerup", up); vp.addEventListener("pointercancel", up);
  vp.addEventListener("dblclick", function (e) {
    if (e.target.closest(".sc-selbar,.sc-mini,.sc-welcome") || e.target.isContentEditable) return;
    var itEl = e.target.closest(".it"), o = itEl && get(itEl.dataset.id);
    if (o) { if (/note|text|shape|frame|link|image/.test(o.type)) edit(o.id, true); return }
    var w = toWorld(e.clientX, e.clientY), n = add(note("", w.x - 100, w.y - 45)); sel.clear(); sel.add(n.id); markSel(); edit(n.id, true);
  });
  vp.addEventListener("wheel", function (e) {
    if (e.target.closest(".sc-welcome")) return;
    e.preventDefault(); var r = vp.getBoundingClientRect();
    var mouse = e.deltaMode !== 0 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
    if (e.ctrlKey || e.metaKey || mouse) zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0015)));
    else { V().x -= e.deltaX; V().y -= e.deltaY; applyView(); save() }
  }, { passive: false });

  /* ---------------- keyboard ---------------- */
  function typing(t) { return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) }
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && root.classList.contains("sc-full") && !editing) { full(false); return }
    if (!boardActive || typing(e.target)) return;
    var k = e.key, mod = e.ctrlKey || e.metaKey;
    if (k === " " && !space) { space = true; vp.classList.add("space"); e.preventDefault(); return }
    if (mod && k.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return }
    if (mod && k.toLowerCase() === "y") { e.preventDefault(); redo(); return }
    if (mod && k.toLowerCase() === "a") { e.preventDefault(); sel = new Set(B.items.map(function (o) { return o.id })); markSel(); return }
    if (mod && k.toLowerCase() === "d") { e.preventDefault(); duplicate(); return }
    if (mod && (k === "=" || k === "+")) { e.preventDefault(); zoomBy(1.2); return }
    if (mod && k === "-") { e.preventDefault(); zoomBy(1 / 1.2); return }
    if (mod && k === "0") { e.preventDefault(); fit(true); return }
    if (k === "Delete" || k === "Backspace") { if (sel.size || selLink) { e.preventDefault(); delSel() } return }
    if (k === "Escape") { sel.clear(); selLink = null; setTool("pan"); markSel(); return }
    if (k === "Enter" && sel.size === 1) { e.preventDefault(); edit(Array.from(sel)[0], true); return }
    if (/^Arrow/.test(k) && sel.size) { e.preventDefault(); var st = e.shiftKey ? 20 : 4; B.items.forEach(function (o) { if (!sel.has(o.id)) return; if (k === "ArrowLeft") o.x -= st; if (k === "ArrowRight") o.x += st; if (k === "ArrowUp") o.y -= st; if (k === "ArrowDown") o.y += st; place(o) }); renderWires(); placeSelbar(); commit(); return }
    if (!mod && !e.altKey && k.length === 1 && k !== " ") { // type anywhere: a new sticky note appears where the pointer is
      e.preventDefault(); var p = lastPt || viewCenter(), n = add(note("", p.x - 100, p.y - 45)); sel.clear(); sel.add(n.id); markSel(); edit(n.id, true, k);
    }
  });
  document.addEventListener("keyup", function (e) { if (e.key === " ") { space = false; vp.classList.remove("space") } });

  /* ---------------- paste, drop, files ---------------- */
  var URLRE = /^(https?:\/\/|www\.)[^\s]+$/i;
  function domain(u) { try { return new URL(/^https?:/i.test(u) ? u : "https://" + u).hostname.replace(/^www\./, "") } catch (e) { return String(u || "").slice(0, 40) } }
  function safeUrl(u) { u = String(u || ""); if (/^www\./i.test(u)) u = "https://" + u; return /^https?:\/\//i.test(u) ? u : "#" }
  function slugTitle(u) { try { var p = new URL(safeUrl(u)), s = decodeURIComponent(p.pathname.split("/").filter(Boolean).pop() || "").replace(/\.[a-z0-9]+$/i, "").replace(/[-_+]+/g, " ").trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : p.hostname.replace(/^www\./, "") } catch (e) { return u } }
  function addLink(url, x, y) {
    url = safeUrl(url.trim()); var o = add({ type: "link", url: url, text: slugTitle(url), x: x, y: y, w: 260, h: 110 }); fetchTitle(o); return o;
  }
  function fetchTitle(o) { // free, no-key previews: microlink (50/day per visitor), then noembed for video sites
    var ctl = new AbortController(); setTimeout(function () { ctl.abort() }, 7000);
    fetch("https://api.microlink.io/?url=" + encodeURIComponent(o.url), { signal: ctl.signal }).then(function (r) { return r.json() }).then(function (j) {
      var d = j && j.status === "success" && j.data; if (!d || !d.title) throw 0; upd(d.title, d.description);
    }).catch(function () {
      fetch("https://noembed.com/embed?url=" + encodeURIComponent(o.url)).then(function (r) { return r.json() }).then(function (j) { if (j && j.title) upd(j.title, j.author_name ? "by " + j.author_name : "") }).catch(function () { });
    });
    function upd(t, d) { var cur = get(o.id); if (!cur) return; cur.text = String(t).slice(0, 140); if (d) cur.desc = String(d).slice(0, 160); cur.h = cur.desc ? 140 : 110; renderItem(cur); renderWires(); save() }
  }
  function shrink(src, max) {
    return new Promise(function (res) {
      var im = new Image(); im.onload = function () {
        var s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * s)), h = Math.max(1, Math.round(im.naturalHeight * s));
        var c = document.createElement("canvas"); c.width = w; c.height = h; var x = c.getContext("2d"); x.drawImage(im, 0, 0, w, h);
        var png = /^data:image\/(png|gif|webp)/.test(src) ? c.toDataURL("image/png") : "", jpg = c.toDataURL("image/jpeg", .84);
        if (png && png.length < jpg.length * 1.6) jpg = png;
        res({ src: jpg, w: w, h: h });
      }; im.onerror = function () { res(null) }; im.src = src;
    });
  }
  function readFile(f) { return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(fr.result) }; fr.onerror = function () { res("") }; fr.readAsDataURL(f) }) }
  async function addImageFile(f, x, y) {
    if (!f || !/^image\//.test(f.type)) return null; var raw = await readFile(f); if (!raw) return null;
    var s = await shrink(raw, 1000); if (!s) { toast("Couldn't read that picture."); return null }
    return addImageSrc(s.src, s.w, s.h, x, y, f.name ? f.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").slice(0, 60) : "");
  }
  function addImageSrc(src, w, h, x, y, caption) {
    var dw = Math.min(320, w || 320), dh = Math.round(dw * ((h || 240) / (w || 320))) + 30;
    var o = add({ type: "image", src: src, text: /^(image|img|screenshot|photo|pasted)/i.test(caption || "") ? "" : caption || "", x: x - dw / 2, y: y - dh / 2, w: dw, h: dh }); return o;
  }
  function addText(text, x, y) {
    text = String(text || "").replace(/\r/g, "").trim(); if (!text) return [];
    if (URLRE.test(text)) return [addLink(text, x - 130, y - 55)];
    var parts = text.split(/\n\s*\n/).length > 1 ? text.split(/\n\s*\n/) : text.split("\n"); parts = parts.map(function (s) { return s.replace(/^\s*([-*•·]|\d+[.)])\s+/, "").trim() }).filter(Boolean).slice(0, 80);
    var out = [], cols = Math.ceil(Math.sqrt(parts.length));
    parts.forEach(function (p, i) {
      var cx = x + (i % cols - (cols - 1) / 2) * 230 + (Math.random() * 30 - 15), cy = y + (Math.floor(i / cols) - (Math.ceil(parts.length / cols) - 1) / 2) * 170 + (Math.random() * 30 - 15);
      if (URLRE.test(p)) out.push(addLink(p, cx - 130, cy - 55)); else out.push(add(note(p.slice(0, 1200), cx - 100, cy - 45, SWATCH[i % 6], { tilt: +(Math.random() * 4 - 2).toFixed(1) })));
    });
    return out;
  }
  function copySel(e) {
    var items = B.items.filter(function (o) { return sel.has(o.id) }), links = B.links.filter(function (l) { return sel.has(l.from) && sel.has(l.to) });
    e.clipboardData.setData("text/plain", items.map(function (o) { return o.text || o.url || "" }).filter(Boolean).join("\n"));
    e.clipboardData.setData("application/x-smartcanvas", JSON.stringify({ items: items, links: links })); e.preventDefault();
  }
  document.addEventListener("copy", function (e) { if (!boardActive || typing(e.target) || !sel.size) return; copySel(e) });
  document.addEventListener("cut", function (e) { if (!boardActive || typing(e.target) || !sel.size) return; copySel(e); delSel() });
  document.addEventListener("paste", async function (e) {
    if (!boardActive || typing(e.target)) return; var cd = e.clipboardData; if (!cd) return; e.preventDefault(); closeWelcome();
    var p = lastPt || viewCenter(), mine = cd.getData("application/x-smartcanvas");
    if (mine) { try { var j = JSON.parse(mine), map = {}; sel.clear(); cleanItems(j.items).forEach(function (o) { var c = Object.assign({}, o, { id: uid(), x: +o.x + 40, y: +o.y + 40 }); delete c.gen; map[o.id] = c.id; add(c); sel.add(c.id) }); (j.links || []).forEach(function (l) { link(map[l.from], map[l.to], { color: l.color, label: l.label, w: l.w, arrow: l.arrow }) }); renderAll(); commit(); return } catch (er) { } }
    var files = Array.from(cd.files || []).filter(function (f) { return /^image\//.test(f.type) });
    if (files.length) { for (var i = 0; i < files.length; i++) await addImageFile(files[i], p.x + i * 40, p.y + i * 40); renderWires(); commit(); return }
    var t = cd.getData("text/plain"); if (t) { var made = addText(t, p.x, p.y); sel = new Set(made.map(function (o) { return o.id })); markSel(); commit() }
  });
  var dropEl = $("sc-drop"), dragDepth = 0;
  vp.addEventListener("dragenter", function (e) { e.preventDefault(); dragDepth++; dropEl.classList.add("on") });
  vp.addEventListener("dragleave", function () { if (--dragDepth <= 0) { dragDepth = 0; dropEl.classList.remove("on") } });
  vp.addEventListener("dragover", function (e) { e.preventDefault() });
  vp.addEventListener("drop", async function (e) {
    e.preventDefault(); dragDepth = 0; dropEl.classList.remove("on"); closeWelcome(); var p = toWorld(e.clientX, e.clientY), dt = e.dataTransfer;
    var files = Array.from(dt.files || []).filter(function (f) { return /^image\//.test(f.type) });
    if (files.length) { for (var i = 0; i < files.length; i++) await addImageFile(files[i], p.x + (i % 4) * 340, p.y + Math.floor(i / 4) * 300); renderWires(); commit(); return }
    var u = (dt.getData("text/uri-list") || "").split("\n").filter(function (s) { return s && s[0] !== "#" })[0], t = dt.getData("text/plain");
    if (u && /^https?:/.test(u) && /\.(png|jpe?g|gif|webp)(\?|$)/i.test(u)) { addRemoteImage(u, p.x, p.y, ""); return }
    if (u && /^https?:/.test(u)) { addLink(u, p.x - 130, p.y - 55); commit(); return }
    if (t) { addText(t, p.x, p.y); commit() }
  });
  async function addRemoteImage(url, x, y, caption, credit, noCommit) { // keep a small same-origin copy on the board (so PNG export never gets tainted) when the site allows it
    var src = url, w = 320, h = 240, copied = false; if (!noCommit) toast("Adding picture…", 1500);
    try { var r = await fetch(url, { mode: "cors" }); if (r.ok) { var b = await r.blob(); var d = await readFile(b); var s = await shrink(d, 900); if (s) { src = s.src; w = s.w; h = s.h; copied = true } } } catch (e) { }
    if (!copied) await new Promise(function (res) { var im = new Image(); im.crossOrigin = "anonymous"; im.onload = function () { w = im.naturalWidth; h = im.naturalHeight; res() }; im.onerror = res; im.src = url });
    var o = addImageSrc(src, w, h, x, y, caption); if (credit) { o.credit = credit; renderItem(o) }
    if (!noCommit) { sel.clear(); sel.add(o.id); markSel(); commit() } return o;
  }

  /* ---------------- toast / busy ---------------- */
  function toast(t, ms) { var e = $("sc-toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove("on") }, ms || 2600) }
  function busy(t) { var e = $("sc-busy"); if (!t) { e.classList.remove("on"); return } e.querySelector("span").textContent = t; e.classList.add("on") }

  /* ---------------- Yathin AI (free, no key) ---------------- */
  function sess() { try { var s = JSON.parse(L.getItem("yai2-sess") || "null"); return s && s.u === L.getItem("yai-user") && s.x > Date.now() ? s.t : undefined } catch (e) { } }
  function plus() { try { if (L.getItem("yai-plus") === "1") return true; var c = JSON.parse(L.getItem("yai-plus-st") || "null"); return !!(c && c.u === L.getItem("yai-user") && c.s && c.s.plus) } catch (e) { return false } }
  function AIError(msg, html) { var e = new Error(msg); e.html = html; return e }
  function cdFmt(ms) { var s = Math.max(0, Math.ceil(ms / 1e3)), d = Math.floor(s / 86400); s -= d * 86400; var h = Math.floor(s / 3600); s -= h * 3600; var m = Math.floor(s / 60); s -= m * 60; return (d ? d + "d " : "") + (d || h ? h + "h " : "") + (d || h || m ? m + "m " : "") + s + "s" }
  var cdSkew = 0; setInterval(function () { var a = document.querySelectorAll(".sc-cd[data-until]"); for (var i = 0; i < a.length; i++) { var l = +a[i].getAttribute("data-until") - Date.now() - cdSkew; a[i].textContent = cdFmt(l); if (l <= 0) a[i].removeAttribute("data-until") } }, 1000);
  function limitMsg(j) {
    if (j && j.looops && j.resetAt) {   // Looops cap: fixed wait from when it was hit, shown as a live countdown with seconds
      cdSkew = j.now ? j.now - Date.now() : 0; var left = cdFmt(+j.resetAt - Date.now() - cdSkew), wm = j.which === "month" ? " (week and month both start at zero)" : "";
      return AIError("Yathin AI limit reached. It resets in " + left + wm + ".", "<b>Yathin AI limit reached.</b> It resets in <b class=\"sc-cd\" data-until=\"" + (+j.resetAt) + "\" style=\"font-variant-numeric:tabular-nums\">" + left + "</b>" + wm + '. Your board still works: you can keep organizing by hand. <a href="../yathinai/?plus=1" target="_blank" rel="noopener">Get Yathin AI+</a> for bigger limits and shorter waits.');
    }
    var t = j && j.resetAt ? new Date(j.resetAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : "";
    return AIError("Yathin AI limit reached." + (t ? " It resets " + t + "." : " Try again a bit later."), "<b>Yathin AI limit reached.</b> " + (t ? "It resets " + esc(t) + ". " : "Try again a bit later. ") + 'Your board still works: you can keep organizing by hand. <a href="../yathinai/?plus=1" target="_blank" rel="noopener">See AI+ options</a>');
  }
  function repairJSON(t) { // the model sometimes closes brackets in the wrong order, adds extra ones or stops early: rebuild the nesting
    var out = "", st = [], inStr = false, bs = false, i, ch, pair = { "}": "{", "]": "[" }, close = { "{": "}", "[": "]" };
    for (i = 0; i < t.length; i++) {
      ch = t[i];
      if (inStr) { out += ch; if (bs) bs = false; else if (ch === "\\") bs = true; else if (ch === '"') inStr = false; continue }
      if (ch === '"') { inStr = true; out += ch; continue }
      if (ch === "{" || ch === "[") { st.push(ch); out += ch; continue }
      if (ch === "}" || ch === "]") {
        if (!st.length) continue;                                              // extra closer after the end
        out = out.replace(/,\s*$/, "");
        if (st[st.length - 1] === pair[ch]) { out += ch; st.pop(); continue }
        var next = (t.slice(i + 1).match(/^\s*(.)/) || [])[1];
        if (st.length > 1 && st[st.length - 2] === pair[ch] && next !== ",") { out += close[st.pop()] + ch; st.pop(); continue } // a closer was missing
        continue;                                                              // a stray closer
      }
      out += ch;
    }
    if (inStr) out += '"';
    for (var k = 0; k < 4; k++) out = out.replace(/\s+$/, "").replace(/,$/, "").replace(/([{,])\s*"[^"]*"\s*:?\s*$/, "$1").replace(/,$/, "").replace(/:\s*$/, ": null");
    while (st.length) out += close[st.pop()];
    return out;
  }
  function parseJSON(t) {
    t = String(t || "").replace(/^\s*```(?:json)?/i, "").replace(/```\s*$/, "").trim();
    try { return JSON.parse(t) } catch (e) { }
    var a = t.indexOf("{"); if (a < 0) return null; t = t.slice(a);
    try { return JSON.parse(repairJSON(t)) } catch (e) { }
    var b = t.lastIndexOf("}"); if (b > 0) { try { return JSON.parse(repairJSON(t.slice(0, b + 1))) } catch (e) { } }
    return null;
  }
  async function askAI(system, user, history, kind) {
    var contents = (history || []).concat([{ role: "user", parts: [{ text: user }] }]);
    var body = { v: 2, mode: "gem", model: "gemini-flash-latest", app: "smartcanvas", kind: kind || "organize", auth: sess(), plus: plus(),
      req: { systemInstruction: { parts: [{ text: system }] }, contents: contents, generationConfig: { maxOutputTokens: 6000, temperature: .4, responseMimeType: "application/json" } } };
    for (var attempt = 0; attempt < 2; attempt++) {
      var ctl = new AbortController(), to = setTimeout(function () { ctl.abort() }, 70000), r;
      try { r = await fetch(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body), signal: ctl.signal }) }
      catch (e) { clearTimeout(to); throw AIError(navigator.onLine === false ? "You're offline. Yathin AI needs the internet, but your board works offline." : "Couldn't reach Yathin AI. Check your internet and try again.") }
      clearTimeout(to);
      var j = await r.json().catch(function () { return {} });
      if (r.status === 429 || j.error === "limit" || j.limit) throw limitMsg(j);
      if (r.status === 403 || r.status === 401) {
        if (j.error === "login_required") throw AIError("Sign in to Yathin AI first.", 'Yathin AI wants you to sign in first. <a href="../yathinai/" target="_blank" rel="noopener">Open Yathin AI to sign in</a>, then come back and try again.');
        throw AIError("Yathin AI can't do that one" + (j.message ? ": " + j.message : ".") + " Try different words.");
      }
      if (!r.ok) { if (attempt === 0 && r.status >= 500) continue; throw AIError("Yathin AI is busy (" + r.status + "). Try again in a minute.") }
      var c = ((j.candidates || [])[0] || {}).content, t = c && c.parts ? c.parts.map(function (p) { return p.text || "" }).join("") : "";
      var out = parseJSON(t); if (out) return out;
      if (attempt === 0) { body.req.contents = contents.concat([{ role: "model", parts: [{ text: t.slice(0, 2000) }] }, { role: "user", parts: [{ text: "That was not valid JSON. Reply again with ONLY the JSON object." }] }]); continue }
      throw AIError("Yathin AI sent something I couldn't read. Try again.");
    }
  }
  window.SmartCanvasAI = { ask: askAI, BRAIN: BRAIN };

  /* what the AI sees: every idea on the board as one short line */
  function describe(o) {
    if (o.type === "note" || o.type === "shape" || o.type === "text") return o.text;
    if (o.type === "link") return (o.text || "") + " (" + o.url + ")";
    if (o.type === "image") return o.text ? "picture: " + o.text : "";
    if (o.type === "sticker") return o.emoji ? "sticker " + o.emoji : "";
    if (o.type === "poster") return o.tpl && o.tpl.el ? "poster: " + o.tpl.el.filter(function (e) { return e.t === "text" }).map(function (e) { return e.text }).join(" / ") : "";
    return "";
  }
  function sources() {
    var pool = sel.size ? B.items.filter(function (o) { return sel.has(o.id) }) : B.items;
    var genFrames = new Set(B.items.filter(function (o) { return o.type === "frame" && o.org }).map(function (o) { return o.id }));
    return pool.filter(function (o) { return o.type !== "frame" && !o.gen && !genFrames.has(o.gen) && String(describe(o) || "").trim() });
  }
  var SYS = "You are Yathin AI inside Smart Canvas, a kid-friendly visual brainstorming whiteboard made by Yathin Pedamallu (a 10-year-old). " +
    "You turn messy notes into clear structure. Reply with ONLY one valid JSON object that matches the schema. No markdown, no comments. " +
    "Use short labels (2 to 8 words), fix spelling, merge duplicates, keep every real idea from the notes, and you may add a few group labels. " +
    "Where a node comes from board items, list their ids in \"src\".";
  var SCHEMA = {
    mindmap: '{"title":"central topic","branches":[{"label":"branch","color":"purple|blue|teal|orange|pink|green|yellow|red","src":["id"],"children":[{"label":"idea","src":["id"],"children":[{"label":"detail","src":["id"]}]}]}]}. Make 3 to 7 branches, each with 1 to 6 children; grandchildren only when useful.',
    outline: '{"title":"document title","sections":[{"heading":"section","src":["id"],"points":[{"text":"point","src":["id"],"sub":[{"text":"sub point","src":["id"]}]}]}]}. Make 2 to 6 sections in a sensible order.',
    timeline: '{"title":"project name","unit":"day|week|month","phases":[{"name":"phase","start":"YYYY-MM-DD","end":"YYYY-MM-DD"}],"lanes":[{"name":"workstream","tasks":[{"text":"task","start":"YYYY-MM-DD","end":"YYYY-MM-DD","src":["id"]}]}],"milestones":[{"text":"milestone","date":"YYYY-MM-DD","src":["id"]}]}. Use 2 to 5 lanes and 2 to 4 phases. Use dates written in the notes; otherwise plan a realistic schedule starting today. Put risks or worries in a lane named "Risks".'
  };
  function today() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") }
  async function organize(mode) {
    var src = sources(); if (!src.length) { toast("Add a few notes first, or try the sample board."); return }
    var btns = document.querySelectorAll("[data-org]"); btns.forEach(function (b) { b.disabled = true });
    busy("Yathin AI is making your " + ({ mindmap: "mind map", outline: "outline", timeline: "timeline" })[mode] + "…");
    try {
      var lines = src.slice(0, 160).map(function (o) { return o.id + " (" + o.type + "): " + String(describe(o)).replace(/\s+/g, " ").slice(0, 300) }).join("\n");
      var data = await askAI(SYS, "Make a " + ({ mindmap: "MIND MAP", outline: "OUTLINE", timeline: "PROJECT TIMELINE" })[mode] + " from these board items. Today is " + today() + ".\nJSON schema: " + SCHEMA[mode] + "\nBoard \"" + B.name + "\" items:\n" + lines, null, mode);
      var f = buildOrganized(mode, data, src); addChat("ai", "Made " + ({ mindmap: "a mind map", outline: "an outline", timeline: "a timeline" })[mode] + ": “" + f.text + "”. Your original notes are still on the board (Undo removes it).");
    } catch (e) { addChat("err", e.message, e.html); toast(e.message, 4000) }
    finally { busy(""); btns.forEach(function (b) { b.disabled = false }) }
  }

  /* ---------------- layouts: mind map, outline, timeline ---------------- */
  function asArr(a) { return Array.isArray(a) ? a : [] }
  function label(x) { return String(x && typeof x === "object" ? x.label || x.text || x.name || x.heading || "" : x || "").trim().slice(0, 160) }
  function srcIds(x) { return x && typeof x === "object" ? asArr(x.src).map(String) : [] }
  function layoutMindmap(d) {
    var items = [], links = [], br = asArr(d.branches).slice(0, 10), n = Math.max(br.length, 1), sector = Math.PI * 2 / n;
    var center = { k: "c", type: "shape", kind: "pill", text: label(d.title) || "Main idea", color: "#111827", w: 260, h: 96, fs: 22, cx: 0, cy: 0 }; items.push(center);
    var R1 = Math.max(300, n * 62);
    br.forEach(function (b, i) {
      var a = -Math.PI / 2 + i * sector, col = colorOf(b.color, true) || BR[i % BR.length], pal = soften(col);
      var bn = { type: "shape", kind: "round", text: label(b), color: col, w: 210, h: 74, cx: Math.cos(a) * R1, cy: Math.sin(a) * R1 * .8, src: srcIds(b) }; items.push(bn);
      links.push({ a: center, b: bn, color: col, w: 4, arrow: false });
      var kids = asArr(b.children).slice(0, 12), step = 0, R2 = R1 + 290;
      if (kids.length > 1) { var need = (kids.length - 1) * (Math.abs(Math.sin(a)) * 215 + Math.abs(Math.cos(a)) * 110); R2 = Math.max(R2, need / (sector * .85)); step = need / R2 / (kids.length - 1) }
      kids.forEach(function (c, k) {
        var ak = a + (k - (kids.length - 1) / 2) * step, t = label(c), cn = { type: "note", text: t, color: pal, w: 200, h: noteH(t, 200), cx: Math.cos(ak) * R2, cy: Math.sin(ak) * R2 * .8, src: srcIds(c) };
        items.push(cn); links.push({ a: bn, b: cn, color: col, w: 2.5, arrow: false });
        asArr(c.children).slice(0, 6).forEach(function (g, gi, ga) {
          var R3 = R2 + 250, ag = ak + (gi - (ga.length - 1) / 2) * (110 / R3), tg = label(g), gn = { type: "note", text: tg, color: "#ffffff", w: 180, h: noteH(tg, 180), cx: Math.cos(ag) * R3, cy: Math.sin(ag) * R3 * .8, src: srcIds(g) };
          items.push(gn); links.push({ a: cn, b: gn, color: col, w: 1.8, arrow: false });
        });
      });
    });
    items.forEach(function (o) { o.x = o.cx - o.w / 2; o.y = o.cy - o.h / 2 });
    // push apart anything that still overlaps, outward from the center, so no card hides another
    for (var it = 0; it < 120; it++) {
      var any = false;
      for (var i = 0; i < items.length; i++) for (var j = i + 1; j < items.length; j++) {
        var A = items[i], Bo = items[j], ox = Math.min(A.x + A.w, Bo.x + Bo.w) - Math.max(A.x, Bo.x) + 22, oy = Math.min(A.y + A.h, Bo.y + Bo.h) - Math.max(A.y, Bo.y) + 22;
        if (ox <= 0 || oy <= 0) continue; any = true;
        var m = i === 0 ? Bo : Math.hypot(A.cx, A.cy) > Math.hypot(Bo.cx, Bo.cy) ? A : Bo, len = Math.hypot(m.cx, m.cy) || 1, st = Math.min(ox, oy) / 2 + 4;
        m.cx += m.cx / len * st; m.cy += m.cy / len * st; m.x = m.cx - m.w / 2; m.y = m.cy - m.h / 2;
      }
      if (!any) break;
    }
    return { items: items, links: links };
  }
  function layoutOutline(d) {
    var items = [], secs = asArr(d.sections).slice(0, 12), colW = 320, gap = 40, perRow = secs.length > 4 ? 3 : Math.max(1, secs.length), rowTop = 0, rowH = 0;
    items.push({ type: "text", text: label(d.title) || "Outline", fs: 34, w: Math.max(400, perRow * (colW + gap) - gap), h: 50, x: 0, y: 0 });
    rowTop = 80;
    secs.forEach(function (s, i) {
      var col = i % perRow; if (col === 0 && i) { rowTop += rowH + 50; rowH = 0 }
      var x = col * (colW + gap), y = rowTop, c = BR[i % BR.length], p = BRP[i % BRP.length];
      items.push({ type: "shape", kind: "round", text: (i + 1) + ". " + (label({ heading: s.heading || s.title || s.label }) || "Section"), color: c, w: colW, h: 60, x: x, y: y, src: srcIds(s) }); y += 74;
      asArr(s.points || s.items).slice(0, 20).forEach(function (pt) {
        var t = label(pt); if (t) { var h = noteH(t, colW - 24); items.push({ type: "note", text: t, color: p, w: colW - 24, h: h, x: x + 24, y: y, src: srcIds(pt) }); y += h + 12 }
        asArr(pt && pt.sub).slice(0, 10).forEach(function (sp) { var ts = label(sp); if (!ts) return; var hs = noteH(ts, colW - 64); items.push({ type: "note", text: ts, color: "#ffffff", w: colW - 64, h: hs, x: x + 64, y: y, src: srcIds(sp) }); y += hs + 10 });
      });
      rowH = Math.max(rowH, y - rowTop);
    });
    return { items: items, links: [] };
  }
  var DAY = 864e5;
  function pd(s) { var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(s || "")); if (!m) return null; var d = new Date(+m[1], +m[2] - 1, +m[3]); return isNaN(d) ? null : d }
  function fmt(d, y) { return d.toLocaleDateString([], y ? { month: "short", day: "numeric", year: "numeric" } : { month: "short", day: "numeric" }) }
  function layoutTimeline(d) {
    var items = [], links = [], lanes = asArr(d.lanes).slice(0, 8), phases = asArr(d.phases).slice(0, 8), ms = asArr(d.milestones).slice(0, 12), dates = [], seq = 0;
    function rng(o) { var s = pd(o.start || o.date), e = pd(o.end || o.date) || s; if (s && e && e < s) { var t = s; s = e; e = t } return s ? [s, e] : null }
    lanes.forEach(function (l) { asArr(l.tasks).forEach(function (t) { var r = rng(t); if (r) dates.push(r[0], r[1]) }) }); phases.forEach(function (p) { var r = rng(p); if (r) dates.push(r[0], r[1]) }); ms.forEach(function (m) { var r = rng(m); if (r) dates.push(r[0]) });
    var noDates = !dates.length, t0 = noDates ? new Date(new Date().setHours(0, 0, 0, 0)) : new Date(Math.min.apply(null, dates)), t1 = noDates ? null : new Date(Math.max.apply(null, dates));
    if (noDates) { // no dates at all: lay tasks out one after another, a week each
      lanes.forEach(function (l) { asArr(l.tasks).forEach(function (t) { t.start = new Date(t0.getTime() + seq * 7 * DAY); t.end = new Date(t0.getTime() + (seq * 7 + 6) * DAY); seq++ }) });
      t1 = new Date(t0.getTime() + Math.max(seq, 4) * 7 * DAY);
    }
    var span = Math.max(1, Math.round((t1 - t0) / DAY) + 1), ppd = clamp(1700 / span, 4, 90), LEFT = 190, W = span * ppd;
    function X(dt) { return LEFT + ((dt - t0) / DAY) * ppd }
    items.push({ type: "text", text: label(d.title) || "Project timeline", fs: 34, w: Math.max(480, W), h: 50, x: 0, y: 0 });
    items.push({ type: "text", text: fmt(t0, 1) + " → " + fmt(t1, 1), fs: 16, color: "#6b7280", w: 420, h: 26, x: 0, y: 54 });
    var y = 100;
    if (phases.length) {
      phases.forEach(function (p, i) { var r = rng(p); if (!r) return; var x1 = X(r[0]), x2 = X(r[1]) + ppd; items.push({ type: "shape", kind: "rect", text: label(p), color: BRP[i % BRP.length], w: Math.max(90, x2 - x1 - 4), h: 40, x: x1, y: y, fs: 14 }) });
      items.push({ type: "text", text: "Phases", fs: 15, color: "#6b7280", w: 160, h: 24, x: 0, y: y + 8 }); y += 56;
    }
    // date ticks
    var unit = span > 120 ? "month" : span > 21 ? "week" : "day", tick = new Date(t0), first = true;
    if (unit === "month") tick = new Date(t0.getFullYear(), t0.getMonth(), 1); if (unit === "week") tick = new Date(t0.getTime() - ((t0.getDay() + 6) % 7) * DAY);
    items.push({ type: "shape", kind: "rect", text: "", color: "#cbd5e1", w: W + 10, h: 3, x: LEFT, y: y + 30 });
    var guard = 0; while (tick <= t1 && guard++ < 200) {
      if (tick >= t0 || first) items.push({ type: "text", text: unit === "day" ? fmt(tick) : unit === "week" ? "Wk " + fmt(tick) : tick.toLocaleDateString([], { month: "short", year: "2-digit" }), fs: 13, color: "#6b7280", w: 90, h: 22, x: Math.max(LEFT, X(tick)), y: y });
      first = false; tick = unit === "month" ? new Date(tick.getFullYear(), tick.getMonth() + 1, 1) : new Date(tick.getTime() + (unit === "week" ? 7 : Math.max(1, Math.ceil(span / 14))) * DAY);
    }
    y += 46;
    if (ms.length) { // milestones: diamonds with labels, stacked so they don't overlap
      var rows = [];
      ms.forEach(function (m) { var r = rng(m); if (!r) return; var x = X(r[0]) - 13, t = "◆ " + label(m) + " · " + fmt(r[0]), w = Math.min(260, 40 + t.length * 7.2), row = 0; while (rows[row] != null && rows[row] > x - 8) row++; rows[row] = x + w; items.push({ type: "shape", kind: "pill", text: t, color: "#111827", w: w, h: 34, fs: 13, x: x, y: y + row * 42, src: srcIds(m) }) });
      items.push({ type: "text", text: "Milestones", fs: 15, color: "#6b7280", w: 160, h: 24, x: 0, y: y + 6 }); y += Math.max(1, rows.length) * 42 + 16;
    }
    lanes.forEach(function (l, i) {
      var col = /risk/i.test(label(l)) ? "#ef4444" : BR[i % BR.length], pal = /risk/i.test(label(l)) ? "#fecaca" : BRP[i % BRP.length], ends = [], laneTop = y, tasks = [];
      asArr(l.tasks).slice(0, 30).forEach(function (t) {
        var r = t.start instanceof Date ? [t.start, t.end] : rng(t); if (!r) { r = [t0, new Date(t0.getTime() + 6 * DAY)] }
        var x = X(r[0]), w = Math.max(170, (r[1] - r[0]) / DAY * ppd + ppd), row = 0; while (ends[row] != null && ends[row] > x - 6) row++; ends[row] = x + w;
        var txt = label(t) + "\n" + fmt(r[0]) + (r[1] - r[0] > DAY / 2 ? " – " + fmt(r[1]) : "");
        tasks.push({ type: "note", text: txt, color: pal, w: w, h: 78, x: x, y: laneTop + 14 + row * 90, src: srcIds(t) });
      });
      var lh = Math.max(1, ends.length) * 90 + 18;
      items.push({ type: "shape", kind: "round", text: "", color: soften(col) === "#ffffff" ? "#f1f5f9" : soften(col), w: LEFT + W + 30, h: lh, x: -10, y: laneTop, bg: true });
      items[items.length - 1].color = "#f8fafc";
      items.push({ type: "shape", kind: "round", text: label(l) || "Lane " + (i + 1), color: col, w: 160, h: 56, x: 6, y: laneTop + 14, fs: 15 });
      items.push.apply(items, tasks); y += lh + 14;
    });
    return { items: items, links: links, data: d };
  }
  var LAYOUT = { mindmap: layoutMindmap, outline: layoutOutline, timeline: layoutTimeline };
  var TITLES = { mindmap: "🧠 Mind map", outline: "📝 Outline", timeline: "🗓️ Timeline" };
  function cloneData(d) { try { return JSON.parse(JSON.stringify(d)) } catch (e) { return {} } }
  /* puts a layout on the board inside a new frame (or an existing one), flying items in from the notes they came from */
  function placeLayout(mode, data, opts) {
    opts = opts || {}; var lay = LAYOUT[mode](cloneData(data)), bb = bbox(lay.items) || { x: 0, y: 0, w: 400, h: 300 }, pad = 50, top = 70;
    var f = opts.frame, fx, fy;
    if (f) { fx = f.x; fy = f.y }
    else {
      var all = bbox(B.items.filter(function (o) { return !o.gen })), fw = bb.w + pad * 2, fh = bb.h + pad + top;
      if (opts.at) { fx = opts.at.x - fw / 2; fy = opts.at.y - fh / 2 }
      if (!opts.at || hits({ x: fx, y: fy, w: fw, h: fh })) { all = bbox(B.items); fx = all ? all.X + 220 : 0; fy = all ? all.y : 0 }
    }
    if (!f) f = add({ type: "frame", text: (opts.title || TITLES[mode]) + (label(data.title) ? ": " + label(data.title) : ""), color: mode === "timeline" ? "#f97316" : mode === "outline" ? "#3b82f6" : "#8b5cf6", x: fx, y: fy, w: 10, h: 10 }, { quiet: true });
    f.org = { mode: mode, data: cloneData(data) }; f.w = Math.round(bb.w + pad * 2); f.h = Math.round(bb.h + pad + top);
    var srcMap = {}; (opts.sources || []).forEach(function (o) { srcMap[o.id] = o });
    var made = [], from = opts.fromCenter || null;
    lay.items.forEach(function (o, i) {
      var it = Object.assign({}, o); delete it.cx; delete it.cy; delete it.k; delete it.bg;
      var s = (o.src || []).map(function (id) { return srcMap[id] }).filter(Boolean)[0]; delete it.src;
      it.x = Math.round(fx + pad + o.x - bb.x); it.y = Math.round(fy + top + o.y - bb.y); it.gen = f.id;
      it._from = s ? { x: s.x, y: s.y } : from ? { x: from.x - it.w / 2, y: from.y - it.h / 2 } : null;
      o._ref = add(it, { quiet: true }); made.push(o._ref);
    });
    lay.links.forEach(function (l) { if (l.a._ref && l.b._ref) link(l.a._ref.id, l.b._ref.id, { color: l.color, w: l.w, arrow: l.arrow, gen: f.id }) });
    renderItem(f); flyIn(made); sel.clear(); markSel(); if (opts.commit !== false) commit();
    if (opts.fit !== false) setTimeout(function () { fitTo(bbox([f]), true) }, 60);
    return f;
  }
  function hits(r, skip) { return B.items.some(function (o) { return !(skip && skip.has(o.id)) && o.x < r.x + r.w && o.x + o.w > r.x && o.y < r.y + r.h && o.y + o.h > r.y }) }
  function makeRoom(newItems) { // move a just-added group next to the board's content when it landed on top of something
    var ids = new Set(newItems.map(function (o) { return o.id })), nb = bbox(newItems); if (!nb || !hits(nb, ids)) return;
    var rest = bbox(B.items.filter(function (o) { return !ids.has(o.id) })), dx = rest.X + 220 - nb.x, dy = rest.y - nb.y;
    newItems.forEach(function (o) { o.x = Math.round(o.x + dx); o.y = Math.round(o.y + dy) });
  }
  function flyIn(items) {
    var animated = items.filter(function (o) { return o._from });
    items.forEach(function (o) { if (!o._from) renderItem(o) });
    animated.forEach(function (o) { var e = renderItem(o); e.classList.add("ghost"); e.style.transform = "translate(" + o._from.x + "px," + o._from.y + "px)" });
    wires.classList.add("new"); renderWires();
    world.offsetWidth; // let the browser draw the start positions
    requestAnimationFrame(function () {
      animated.forEach(function (o, i) { var e = EL[o.id]; if (!e) return; e.classList.add("fly"); e.style.transitionDelay = Math.min(i * 22, 600) + "ms"; e.classList.remove("ghost"); place(o); delete o._from });
      setTimeout(function () { wires.classList.remove("new"); animated.forEach(function (o) { var e = EL[o.id]; if (e) { e.classList.remove("fly"); e.style.transitionDelay = "" } }); renderWires(); placeSelbar() }, 900 + Math.min(animated.length * 22, 600));
    });
  }
  function buildOrganized(mode, data, src) {
    if (!data || typeof data !== "object") throw AIError("Yathin AI's answer was empty. Try again.");
    if (mode === "mindmap" && !asArr(data.branches).length) throw AIError("Yathin AI didn't find branches. Add a few more notes and try again.");
    if (mode === "outline" && !asArr(data.sections).length) throw AIError("Yathin AI didn't find sections. Try again.");
    if (mode === "timeline" && !asArr(data.lanes).length) throw AIError("Yathin AI didn't find tasks. Try again.");
    var sb = bbox(src); return placeLayout(mode, data, { sources: src, fromCenter: sb && { x: sb.x + sb.w / 2, y: sb.y + sb.h / 2 } });
  }
  function relayout(f, data) { // replace a frame's generated content with a new structure
    var old = B.items.filter(function (o) { return o.gen === f.id }).map(function (o) { return o.id }); removeIds(old);
    B.links = B.links.filter(function (l) { return l.gen !== f.id });
    var ctr = { x: f.x + f.w / 2, y: f.y + f.h / 2 }; return placeLayout(f.org.mode, data, { frame: f, fromCenter: ctr, fit: false, commit: false });
  }

  /* ---------------- Tell Yathin AI: plain words -> edit operations ---------------- */
  var chatHist = [];
  var OPS = 'Reply as {"reply":"one short friendly sentence","ops":[...]} using these ops (ids are the board ids shown; new items may get your own "id" like "new1" that later ops can use):\n' +
    '{"op":"add","id":"new1","type":"note|text|shape|frame","text":"..","color":"yellow|pink|green|blue|purple|orange|red|teal|gray|#hex","x":0,"y":0,"w":200,"h":100,"near":"id","connectFrom":"id"}\n' +
    '{"op":"update","id":"..","text":"..","color":"..","w":0,"h":0}\n{"op":"delete","ids":[".."]}\n{"op":"move","ids":[".."],"dx":0,"dy":0} or {"op":"move","id":"..","x":0,"y":0}\n' +
    '{"op":"recolor","ids":[".."],"color":".."}\n{"op":"connect","from":"..","to":"..","label":"optional"}\n{"op":"disconnect","from":"..","to":".."}\n' +
    '{"op":"regroup","ids":[".."],"title":"frame title","color":".."}  (puts those items in a new frame, lined up)\n' +
    '{"op":"restructure","frame":"frame id","data":{...}}  (for frames made by organize: send the WHOLE new structure in the same schema as that frame\'s "data"; use this to add a branch, change a timeline length, rename sections, etc.)\n' +
    'Coordinates are board pixels (x right, y down). Prefer "near" over raw x/y for new items. Use restructure for big changes to mind maps, outlines and timelines. To change a mind map, outline or timeline frame, use ONE restructure op for it and do not also add loose notes for the same idea. Keep ops minimal. If the request is unclear, return no ops and ask a short question in reply.';
  function boardForAI() {
    var frames = B.items.filter(function (o) { return o.type === "frame" }), lines = [];
    B.items.slice(0, 220).forEach(function (o) {
      var row = { id: o.id, type: o.type, text: String(o.type === "frame" ? o.text : describe(o) || "").slice(0, 140), x: Math.round(o.x), y: Math.round(o.y), w: Math.round(o.w), h: Math.round(o.h) };
      if (o.color) row.color = o.color; if (o.gen) row.inFrame = o.gen;
      if (o.org) { row.made = o.org.mode; row.data = o.org.data }
      lines.push(JSON.stringify(row));
    });
    var links = B.links.filter(function (l) { return !l.gen }).slice(0, 150).map(function (l) { return l.from + "->" + l.to + (l.label ? " (" + l.label + ")" : "") });
    var v = viewCenter();
    return "Board \"" + B.name + "\". Today is " + today() + ". The user is looking at x=" + Math.round(v.x) + ", y=" + Math.round(v.y) + ".\nItems:\n" + lines.join("\n").slice(0, 24000) + "\nArrows (not counting ones inside organized frames): " + (links.join(", ") || "none") + (sel.size ? "\nSelected ids: " + Array.from(sel).join(", ") : "");
  }
  async function tell(text) {
    text = String(text || "").trim(); if (!text) return; addChat("me", text); $("sc-ask").value = ""; busy("Yathin AI is changing your board…"); $("sc-send").disabled = true;
    try {
      var res = await askAI(SYS + " Now you edit the board for the user. " + OPS, boardForAI() + "\n\nUser asks: " + text, chatHist.slice(-6), "edit");
      var n = applyOps(asArr(res.ops)); var reply = String(res.reply || (n ? "Done!" : "I couldn't find anything to change.")).slice(0, 400);
      addChat("ai", reply + (n ? " (" + n + " change" + (n === 1 ? "" : "s") + ", Undo to go back)" : ""));
      chatHist.push({ role: "user", parts: [{ text: "User asked: " + text }] }, { role: "model", parts: [{ text: JSON.stringify({ reply: reply }) }] });
    } catch (e) { addChat("err", e.message, e.html) }
    finally { busy(""); $("sc-send").disabled = false }
  }
  function applyOps(ops) {
    var alias = {}, n = 0, moved = [], fitList = [];
    function R(id) { id = String(id || ""); return alias[id] || (get(id) ? id : null) }
    function ids(op) { return asArr(op.ids).concat(op.id ? [op.id] : []).map(R).filter(Boolean) }
    var vc = viewCenter();
    ops.slice(0, 80).forEach(function (op) {
      try {
        var k = String(op.op || op.type || "").toLowerCase();
        if (k === "add") {
          var t = ["note", "text", "shape", "frame"].indexOf(op.type) >= 0 ? op.type : "note", near = get(R(op.near || op.connectFrom)), x = num(op.x, NaN), y = num(op.y, NaN), w = num(op.w, t === "frame" ? 500 : t === "text" ? 320 : 200), h = num(op.h, t === "frame" ? 360 : t === "text" ? 44 : noteH(op.text, w));
          if (!isFinite(x) || !isFinite(y)) { if (near) { var sib = B.items.filter(function (o) { return o.x >= near.x + near.w + 40 && Math.abs(o.y - near.y) < 400 }).length; x = near.x + near.w + 80; y = near.y + sib * (h + 20) } else { x = vc.x - w / 2 + (n % 4) * 30; y = vc.y - h / 2 + (n % 4) * 30 } }
          var o = { type: t, text: String(op.text || op.title || "").slice(0, 1200), x: x, y: y, w: w, h: h };
          var c = colorOf(op.color, t !== "note"); if (c) o.color = c; else if (t === "shape") o.color = "#8b5cf6"; else if (t === "note") o.color = "#fef08a";
          if (t === "text") o.fs = 28; if (t === "shape") o.kind = ["round", "pill", "circle", "rect", "diamond"].indexOf(op.kind) >= 0 ? op.kind : "round";
          var made = add(o); if (op.id) alias[String(op.id)] = made.id; var cf = R(op.connectFrom); if (cf) link(cf, made.id, { color: "#64748b" }); made._from = { x: vc.x, y: vc.y }; moved.push(made); n++;
        } else if (k === "update" || k === "edit") {
          ids(op).forEach(function (id) { var o = get(id); if (op.text != null) o.text = String(op.text).slice(0, 1200); var c = colorOf(op.color, o.type !== "note"); if (c) o.color = c; if (op.w) o.w = Math.max(30, num(op.w, o.w)); if (op.h) o.h = Math.max(24, num(op.h, o.h)); if (o.type === "note" && op.text != null) o.h = Math.max(o.h, noteH(o.text, o.w)); renderItem(o); n++ });
        } else if (k === "delete" || k === "remove") { var d = ids(op); if (d.length) { removeIds(d); n += d.length } }
        else if (k === "move") {
          ids(op).forEach(function (id) { var o = get(id); o._from = { x: o.x, y: o.y }; if (isFinite(+op.x) && isFinite(+op.y) && op.dx == null) { o.x = +op.x; o.y = +op.y } else { o.x += num(op.dx, 0); o.y += num(op.dy, 0) } moved.push(o); n++ });
        } else if (k === "recolor" || k === "color") { var c2 = op.color; ids(op).forEach(function (id) { var o = get(id), cc = colorOf(c2, o.type !== "note"); if (cc) { o.color = cc; renderItem(o); n++ } }) }
        else if (k === "connect") { if (link(R(op.from), R(op.to), { color: colorOf(op.color, true) || "#64748b", label: op.label ? String(op.label).slice(0, 60) : undefined })) n++ }
        else if (k === "disconnect") { var a = R(op.from), b = R(op.to), before = B.links.length; B.links = B.links.filter(function (l) { return !((l.from === a && l.to === b) || (l.from === b && l.to === a)) }); n += before - B.links.length }
        else if (k === "regroup" || k === "group") {
          var its = ids(op).map(get).filter(function (o) { return o && o.type !== "frame" }); if (!its.length) return; var bb = bbox(its), cols = Math.ceil(Math.sqrt(its.length)), cw = Math.max.apply(null, its.map(function (o) { return o.w }));
          var ry = bb.y + 70, rh = 0; its.forEach(function (o, i) { if (i && i % cols === 0) { ry += rh + 24; rh = 0 } o._from = { x: o.x, y: o.y }; o.x = bb.x + 30 + (i % cols) * (cw + 24); o.y = ry; rh = Math.max(rh, o.h); moved.push(o) });
          var fb = bbox(its); add({ type: "frame", text: String(op.title || "Group").slice(0, 80), color: colorOf(op.color, true) || "#8b5cf6", x: fb.x - 30, y: fb.y - 70, w: fb.w + 60, h: fb.h + 100 }); n++;
        } else if (k === "restructure" || k === "relayout") {
          var f = get(R(op.frame || op.id)); if (!f || !f.org || !op.data || typeof op.data !== "object") return; relayout(f, op.data); fitList.push(f); n++;
        }
      } catch (e) { }
    });
    if (n) { renderAll(); if (moved.length) flyIn(moved); commit(); if (fitList.length) setTimeout(function () { fitTo(bbox(fitList), true) }, 80) }
    return n;
  }
  window.SmartCanvas = { organize: organize, applyOps: applyOps, tell: tell, board: function () { return B }, fit: fit, loadSample: function () { loadSample() }, template: function (k) { addTemplate(k) } };

  function addChat(who, text, html) {
    var log = $("sc-log"), m = document.createElement("div"); m.className = "sc-msg " + (who === "me" ? "me" : who === "err" ? "ai err" : "ai");
    if (html) m.innerHTML = html; else m.textContent = text; log.appendChild(m); log.scrollTop = log.scrollHeight;
  }

  /* ---------------- templates ---------------- */
  function addD(days) { var d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + days); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0") }
  var TEMPLATES = [
    ["brainstorm", "💡", "Brainstorm", "Big question in the middle, ideas all around"],
    ["mindmap", "🧠", "Mind map", "Topic, branches and ideas"],
    ["project", "🗓️", "Project plan", "Lanes, phases and milestones"],
    ["kanban", "📋", "Kanban", "To do, doing, done"],
    ["swot", "🧭", "SWOT", "Strengths, weaknesses, chances, threats"],
    ["week", "📅", "Weekly planner", "Monday to Sunday"],
    ["story", "📖", "Story map", "Characters, setting, beginning to end"],
    ["proscons", "⚖️", "Pros & cons", "Help make a choice"],
    ["retro", "🔁", "Retro", "What went well, what to fix"],
    ["outline", "📝", "Outline", "Sections and points for a report"]
  ];
  function columns(names, colors, starters, opt) {
    opt = opt || {}; var c = viewCenter(), cw = opt.w || 260, gap = 30, total = names.length * cw + (names.length - 1) * gap, x0 = c.x - total / 2, y0 = c.y - (opt.h || 520) / 2, made = [];
    names.forEach(function (nm, i) {
      var f = add({ type: "frame", text: nm, color: colors[i % colors.length], x: x0 + i * (cw + gap), y: y0, w: cw, h: opt.h || 520 });
      (starters[i] || []).forEach(function (t, k) { made.push(add(note(t, f.x + 30, f.y + 70 + k * 120, soften(colors[i % colors.length])))) });
    });
    return made;
  }
  function addTemplate(key) {
    closeWelcome(); var c = viewCenter(), had = new Set(B.items.map(function (o) { return o.id }));
    if (key === "brainstorm") {
      var ctr = add({ type: "shape", kind: "pill", text: "Our big question?", color: "#111827", x: c.x - 140, y: c.y - 48, w: 280, h: 96, fs: 22 });
      ["Wild idea", "What if…?", "Who is it for?", "Easiest first step", "What could go wrong?", "Favorite idea so far"].forEach(function (t, i) { var a = i / 6 * Math.PI * 2 - Math.PI / 2, n = add(note(t, c.x + Math.cos(a) * 380 - 100, c.y + Math.sin(a) * 260 - 45, SWATCH[i % 6])); link(ctr.id, n.id, { color: "#94a3b8", arrow: false, dash: true }) });
      frameAround(B.items.filter(function (o) { return !had.has(o.id) }), "💡 Brainstorm", "#eab308", true);
    }
    else if (key === "mindmap") placeLayout("mindmap", { title: "Main topic", branches: [{ label: "Idea 1", children: [{ label: "Detail" }, { label: "Detail" }] }, { label: "Idea 2", children: [{ label: "Detail" }, { label: "Detail" }] }, { label: "Idea 3", children: [{ label: "Detail" }] }, { label: "Idea 4", children: [{ label: "Detail" }, { label: "Detail" }] }] }, { at: c });
    else if (key === "outline") placeLayout("outline", { title: "My report", sections: [{ heading: "Introduction", points: [{ text: "Hook: a fun fact" }, { text: "What this is about" }] }, { heading: "Main ideas", points: [{ text: "Idea one", sub: [{ text: "Example" }] }, { text: "Idea two" }] }, { heading: "Conclusion", points: [{ text: "What I learned" }] }] }, { at: c });
    else if (key === "project") placeLayout("timeline", { title: "My project", phases: [{ name: "Plan", start: addD(0), end: addD(13) }, { name: "Build", start: addD(14), end: addD(41) }, { name: "Share", start: addD(42), end: addD(55) }], lanes: [{ name: "Planning", tasks: [{ text: "Pick the idea", start: addD(0), end: addD(4) }, { text: "Make a list of supplies", start: addD(5), end: addD(10) }] }, { name: "Building", tasks: [{ text: "First version", start: addD(14), end: addD(27) }, { text: "Test and fix", start: addD(28), end: addD(41) }] }, { name: "Sharing", tasks: [{ text: "Make a poster", start: addD(42), end: addD(49) }, { text: "Show everyone", start: addD(52), end: addD(55) }] }], milestones: [{ text: "Plan ready", date: addD(13) }, { text: "It works!", date: addD(41) }, { text: "Show day", date: addD(55) }] }, { at: c, title: "🗓️ Project plan" });
    else if (key === "kanban") columns(["📥 To do", "🏃 Doing", "✅ Done"], ["#3b82f6", "#f97316", "#22c55e"], [["First task", "Another task"], ["Working on this"], ["Finished!"]], { h: 560 });
    else if (key === "swot") {
      var nm = ["💪 Strengths", "🧱 Weaknesses", "🌱 Opportunities", "⚠️ Threats"], cl = ["#22c55e", "#f97316", "#3b82f6", "#ef4444"];
      nm.forEach(function (t, i) { var f = add({ type: "frame", text: t, color: cl[i], x: c.x - 520 + (i % 2) * 540, y: c.y - 400 + Math.floor(i / 2) * 420, w: 500, h: 380 }); add(note("Add an idea", f.x + 30, f.y + 70, soften(cl[i]))) });
    }
    else if (key === "week") { var days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]; columns(days, BR, days.map(function (d, i) { return i < 5 ? ["Homework", "Practice"] : ["Fun plan"] }), { w: 240, h: 600 }) }
    else if (key === "story") {
      var top = ["🧒 Characters", "🏰 Setting", "🧩 Problem"], tc = ["#ec4899", "#14b8a6", "#ef4444"];
      top.forEach(function (t, i) { var f = add({ type: "frame", text: t, color: tc[i], x: c.x - 450 + i * 310, y: c.y - 430, w: 280, h: 300 }); add(note(i === 0 ? "Hero" : i === 1 ? "Where and when?" : "What goes wrong?", f.x + 30, f.y + 70, soften(tc[i]))) });
      var bot = ["1. Beginning", "2. Middle", "3. End"], prev = null;
      bot.forEach(function (t, i) { var n = add({ type: "shape", kind: "round", text: t, color: BR[i], x: c.x - 450 + i * 310, y: c.y - 70, w: 280, h: 70 }); add(note("What happens?", n.x + 40, n.y + 100, BRP[i])); if (prev) link(prev.id, n.id, { color: "#64748b", w: 3 }); prev = n });
    }
    else if (key === "proscons") columns(["👍 Pros", "👎 Cons", "🤔 Decision"], ["#22c55e", "#ef4444", "#8b5cf6"], [["A good thing"], ["A not-so-good thing"], ["We choose…"]], { w: 300, h: 460 });
    else if (key === "retro") columns(["😀 Went well", "🛠️ To improve", "🎯 Actions"], ["#22c55e", "#f97316", "#3b82f6"], [["Something great"], ["Something to fix"], ["Next time we will…"]], { w: 300, h: 460 });
    if (key !== "mindmap" && key !== "outline" && key !== "project") { var fresh = B.items.filter(function (o) { return !had.has(o.id) }); makeRoom(fresh); renderAll(); commit(); setTimeout(function () { fitTo(bbox(fresh), true) }, 30) }
    toast("Template added. Double-click any card to type.");
  }

  /* ---------------- Maker 2.0 graphics (lists copied from ../maker/maker.js) ---------------- */
  var EMO = "😀 😂 😍 😎 🤩 😱 🥳 😴 👍 👏 🙌 💪 🔥 ✨ ⭐ 🌟 💯 ❤️ 💜 💙 💚 🎉 🎈 🎁 🎂 🍕 🍔 🍩 🍓 🍋 🍉 ☕ 🌈 ☀️ 🌙 ⛅ 🌸 🌻 🌴 🍀 🐶 🐱 🦄 🐼 🦋 🐠 ⚽ 🏀 🎮 🎨 🎵 📚 ✏️ 🚀 🪐 🌍 🏆 💡 📸 💰 🛍️ ✅ ❌ ⚠️ 📍 ➡️ ⬆️ 💬".split(" ");
  var STK = "rocket star sparkles fire rainbow sun-with-face crescent-moon cloud-with-lightning-and-rain snowflake balloon party-popper confetti-ball wrapped-gift birthday-cake crown trophy gem-stone light-bulb books graduation-cap artist-palette musical-notes video-game camera-with-flash laptop robot unicorn dog-face cat-face panda butterfly tropical-fish t-rex sunflower cherry-blossom four-leaf-clover evergreen-tree cactus potted-plant herb fallen-leaf mushroom pizza hamburger doughnut strawberry hot-beverage soccer-ball basketball red-heart sparkling-heart thumbs-up clapping-hands megaphone bell alarm-clock calendar money-bag shopping-bags house globe-showing-americas airplane automobile ringed-planet microscope test-tube dna magic-wand ghost jack-o-lantern christmas-tree check-mark-button cross-mark warning collision dizzy hundred-points speech-balloon thought-balloon".split(" ").filter(function (n, i) { return i % 3 !== 2 }); // Maker 3.0 stickers (every third) stay in Maker 3.0
  var ICONS = "heart star check-circle x-circle map-pin phone envelope-simple globe calendar-blank clock shopping-cart tag gift lightning sun moon cloud leaf flower music-note camera play-circle microphone graduation-cap book-open lightbulb rocket trophy crown smiley thumbs-up chat-circle bell house car airplane coffee pizza paw-print game-controller code paint-brush medal fire sparkle quotes".split(" ");
  var ARROWS = "arrow-right arrow-left arrow-up arrow-down arrow-bend-up-right arrow-u-up-left arrows-left-right arrow-arc-right arrow-circle-right caret-double-right arrow-fat-right arrow-elbow-right".split(" ");
  var SHAPES = [["round", "▢", "Box"], ["rect", "▭", "Square box"], ["circle", "●", "Circle"], ["pill", "⬭", "Pill"], ["diamond", "◆", "Diamond"], ["triangle", "▲", "Triangle"], ["star", "★", "Star"], ["hex", "⬢", "Hexagon"]];
  function addSticker(o) { var c = lastDropPoint(), s = add(Object.assign({ type: "sticker", x: c.x - 60, y: c.y - 60, w: 120, h: 120 }, o)); sel.clear(); sel.add(s.id); markSel(); commit(); closeWelcome() }
  function lastDropPoint() { var c = viewCenter(); return { x: c.x + (Math.random() * 160 - 80), y: c.y + (Math.random() * 120 - 60) } }
  function addShape(kind) { var c = lastDropPoint(), sq = /circle|diamond|triangle|star|hex/.test(kind), o = add({ type: "shape", kind: kind, text: "", color: BR[Math.floor(Math.random() * BR.length)], x: c.x - 90, y: c.y - 60, w: sq ? 150 : 200, h: sq ? 150 : 100 }); sel.clear(); sel.add(o.id); markSel(); commit(); closeWelcome() }

  /* Maker 2.0 poster templates: ../maker/templates-more.js builds them; Smart Canvas draws them the same way Maker does */
  var MK_SIZES = [["Instagram post", 1080, 1080], ["Instagram story", 1080, 1920], ["YouTube thumbnail", 1280, 720], ["Poster", 1800, 2400], ["Presentation", 1920, 1080], ["Flyer", 1275, 1650], ["Invitation", 1500, 2100], ["Facebook cover", 1640, 624], ["Phone wallpaper", 1170, 2532], ["Logo", 1000, 1000]];
  var posters = null, fontsLoaded = false;
  function loadPosters() {
    if (posters) return Promise.resolve(posters);
    return new Promise(function (res) {
      function done() { try { posters = window.MK_MORE(MK_SIZES).filter(function (t) { return !t.plus && [0, 2, 4, 5, 3].indexOf(t.s) >= 0 }).map(function (t) { t.W = MK_SIZES[t.s][1]; t.H = MK_SIZES[t.s][2]; return t }) } catch (e) { posters = [] } res(posters) }
      if (window.MK_MORE) return done(); var s = document.createElement("script"); s.src = "../maker/templates-more.js"; s.onload = done; s.onerror = function () { posters = []; res(posters) }; document.head.appendChild(s);
    });
  }
  function loadFonts() { if (fontsLoaded) return; fontsLoaded = true; var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=Anton&family=Bebas+Neue&family=Fredoka:wght@400;700&family=Montserrat:wght@400;800&family=Pacifico&family=Playfair+Display:wght@800&family=Poppins:wght@400;700&display=swap"; document.head.appendChild(l) }
  function posterHTML(t, w, h) {
    if (!t || !t.W) return ""; loadFonts(); var W = num(t.W, 0), H = num(t.H, 0); if (!W || !H) return ""; var M = Math.min(W, H), s = Math.min(w / W, h / H), bg0 = Array.isArray(t.bg) ? t.bg : ["#fff", "#fff", 180], bg = [esc(bg0[0] || "#fff"), esc(bg0[1] || bg0[0] || "#fff"), num(bg0[2], 180)];
    var out = '<div class="pst" style="width:' + W + "px;height:" + H + "px;transform:scale(" + s + ");background:" + (bg[0] === bg[1] ? bg[0] : "linear-gradient(" + bg[2] + "deg," + bg[0] + "," + bg[1] + ")") + '">';
    (Array.isArray(t.el) ? t.el : []).forEach(function (e) {
      if (!e || typeof e !== "object") return;
      var op = e.op == null ? "" : ";opacity:" + num(e.op, 1);
      if (e.t === "text") { var sh = e.fx === "lift" || e.fx === "shadow" ? ";text-shadow:0 " + (e.s * H * .08) + "px " + (e.s * H * .25) + "px rgba(0,0,0,.35)" : e.fx === "neon" ? ";color:#fff;text-shadow:0 0 " + (e.s * H * .3) + "px " + esc(e.color || "#ec4899") : e.fx === "outline" ? ";-webkit-text-stroke:" + Math.max(2, e.s * H * .035) + "px #111;paint-order:stroke fill" : ""; out += '<div class="pt" style="left:' + e.x * W + "px;top:" + e.y * H + "px;width:" + (e.w || .8) * W + "px;font-size:" + (e.s || .06) * H + "px;font-family:'" + esc(e.font || "Poppins") + "',sans-serif;font-weight:" + num(e.weight, 400) + ";color:" + esc(e.color || "#111") + ";text-align:" + (e.align === "center" ? "center" : e.align === "right" ? "right" : "left") + sh + '">' + esc(e.text) + "</div>" }
      else if (e.t === "rect") out += '<div style="left:' + e.x * W + "px;top:" + e.y * H + "px;width:" + e.w * W + "px;height:" + e.h * H + "px;background:" + esc(e.fill) + ";border-radius:" + (e.r || 0) * M + "px" + op + '"></div>';
      else if (e.t === "circle") out += '<div style="left:' + e.x * W + "px;top:" + e.y * H + "px;width:" + 2 * (e.r || .1) * M + "px;height:" + 2 * (e.r || .1) * M + "px;background:" + esc(e.fill) + ";border-radius:50%" + op + '"></div>';
      else if (e.t === "emoji") out += '<div style="left:' + e.x * W + "px;top:" + e.y * H + "px;font-size:" + (e.s || .12) * M + 'px;line-height:1.1">' + esc(e.text) + "</div>";
      else if (e.t === "photo") out += '<img alt="" style="left:' + e.x * W + "px;top:" + e.y * H + "px;width:" + e.w * W + "px;height:" + e.h * H + "px;border-radius:" + (e.r || 0) * M + 'px" src="' + esc(e.src) + '">';
    });
    return out + "</div>";
  }
  function addPoster(t) { var c = viewCenter(), w = t.W >= t.H ? 420 : Math.round(420 * t.W / t.H), h = Math.round(w * t.H / t.W), o = add({ type: "poster", tpl: t, x: c.x - w / 2, y: c.y - h / 2, w: w, h: h }); sel.clear(); sel.add(o.id); markSel(); commit(); closeWelcome(); toast("Maker 2.0 template added. Resize it from the corner.") }

  /* ---------------- side panel ---------------- */
  var tab = "tpl";
  function showTab(t) {
    tab = t; document.querySelectorAll("[data-tab]").forEach(function (b) { b.classList.toggle("on", b.dataset.tab === t) });
    var p = $("sc-pane");
    if (t === "tpl") {
      p.innerHTML = '<h4>Board templates</h4><div class="sc-tpl">' + TEMPLATES.map(function (x) { return '<button type="button" data-tpl="' + x[0] + '"><span>' + x[1] + "</span><b>" + x[2] + "</b><small>" + x[3] + "</small></button>" }).join("") + "</div>" +
        '<h4>Maker 2.0 poster templates</h4><p class="sc-note" style="margin-top:0">Ready-made designs from <a href="../maker/" target="_blank" rel="noopener">Maker 2.0</a>. Drop one on your board for a project, then open Maker to edit every part.</p><div class="sc-posters" id="sc-posters"><p class="sc-note">Loading…</p></div>';
      loadPosters().then(function (ps) {
        var g = $("sc-posters"); if (!g) return; if (!ps.length) { g.innerHTML = '<p class="sc-note">Couldn\'t load Maker templates right now.</p>'; return }
        var pick = ps.filter(function (t, i) { return i % 3 === 0 }).slice(0, 40);
        g.innerHTML = pick.map(function (t, i) { var w = 116, h = Math.round(w * t.H / t.W); return '<button type="button" data-pst="' + ps.indexOf(t) + '" title="' + esc(t.n) + '" style="height:' + Math.min(h, 160) + 'px">' + posterHTML(t, w, Math.min(h, 160)) + "</button>" }).join("");
      });
    } else if (t === "gfx") {
      p.innerHTML = '<div class="sc-row"><input class="sc-in" id="sc-icoq" placeholder="Search the web: bill of rights, volcano…"><button class="sc-btn alt" id="sc-icog" type="button">Go</button></div><div id="sc-icor"></div>' +
        '<h4>Shapes</h4><div class="sc-grid sc-shapes">' + SHAPES.map(function (s) { return '<button type="button" data-shape="' + s[0] + '" title="' + s[2] + '">' + s[1] + "</button>" }).join("") + "</div>" +
        '<h4>Stickers</h4><div class="sc-grid">' + STK.map(function (n) { return '<button type="button" data-svg="fluent-emoji-flat:' + n + '" title="' + n.replace(/-/g, " ") + '"><img loading="lazy" alt="" src="' + ICO + "fluent-emoji-flat/" + n + '.svg"></button>' }).join("") + "</div>" +
        '<h4>Arrows</h4><div class="sc-grid">' + ARROWS.map(function (n) { return '<button type="button" data-svg="ph:' + n + '-bold" title="arrow"><img loading="lazy" alt="" src="' + ICO + "ph/" + n + '-bold.svg"></button>' }).join("") + "</div>" +
        '<h4>Icons</h4><div class="sc-grid">' + ICONS.map(function (n) { return '<button type="button" data-svg="ph:' + n + '-fill" title="' + n.replace(/-/g, " ") + '"><img loading="lazy" alt="" src="' + ICO + "ph/" + n + '-fill.svg"></button>' }).join("") + "</div>" +
        '<h4>Emojis</h4><div class="sc-grid">' + EMO.map(function (e) { return '<button type="button" data-em="' + e + '">' + e + "</button>" }).join("") + "</div>" +
        '<p class="sc-note">Search looks on your board kit and on the web: Wikipedia, Wikimedia Commons, Openverse and Iconify. Hover a picture to see who made it and its license.</p>';
      $("sc-icoq").onkeydown = function (e) { if (e.key === "Enter") { clearTimeout(icoSearch.t); icoSearch() } }; $("sc-icog").onclick = icoSearch;
      $("sc-icoq").oninput = function () { clearTimeout(icoSearch.t); if ($("sc-icoq").value.trim().length > 2) icoSearch.t = setTimeout(icoSearch, 650) };
    } else if (t === "pics") {
      p.innerHTML = '<button class="sc-btn alt" type="button" id="sc-upl" style="width:100%">⬆️ Upload pictures</button><p class="sc-note">Or drag pictures onto the board, or paste them with Ctrl+V.</p>' +
        '<h4>✨ Make a picture with Yathin AI</h4><div class="sc-row"><input class="sc-in" id="sc-aiq" placeholder="A robot reading a book"><button class="sc-btn grad" id="sc-aig" type="button">Make</button></div><p class="sc-note" id="sc-aist">Free with a Yathin AI sign-in. About 10 to 20 seconds.</p>' +
        '<h4>Find photos</h4><div class="sc-row"><input class="sc-in" id="sc-phq" placeholder="volcano, solar system…"><button class="sc-btn alt" id="sc-phg" type="button">Search</button></div><div id="sc-phr" style="margin-top:8px"></div><p class="sc-note">Free pictures from Wikipedia, Wikimedia Commons and Openverse. The credit and license stay with each picture (hover it on the board).</p>';
      $("sc-upl").onclick = function () { $("sc-file").click() };
      $("sc-phq").onkeydown = function (e) { if (e.key === "Enter") photoSearch() }; $("sc-phg").onclick = photoSearch;
      $("sc-aiq").onkeydown = function (e) { if (e.key === "Enter") aiPicture() }; $("sc-aig").onclick = aiPicture;
    } else if (t === "boards") paneBoards();
  }
  function paneBoards() {
    if (tab !== "boards") return; var p = $("sc-pane"), a = list();
    p.innerHTML = '<div class="sc-row" style="margin-bottom:10px"><button class="sc-btn" type="button" data-bd="new" style="flex:1">＋ New board</button><button class="sc-btn alt" type="button" data-bd="sample">Sample</button></div><div class="sc-boards">' +
      a.map(function (b) { return '<div class="sc-board' + (B && b.id === B.id ? " on" : "") + '"><div data-open="' + esc(b.id) + '"><b>' + esc(b.name) + "</b><small>" + num(b.n, 0) + " items · " + new Date(b.updated).toLocaleDateString([], { month: "short", day: "numeric" }) + '</small></div><button type="button" data-ren="' + esc(b.id) + '" title="Rename">✏️</button><button type="button" data-copy="' + esc(b.id) + '" title="Duplicate">⧉</button><button type="button" data-del="' + esc(b.id) + '" title="Delete">🗑️</button></div>' }).join("") +
      '</div><p class="sc-note">Boards are saved in this browser only. Use Export → JSON to back one up or move it to another device.</p>';
  }
  $("sc-pane").addEventListener("click", function (e) {
    var b = e.target.closest("button,[data-open]"); if (!b) return; var d = b.dataset;
    if (d.tpl) { addTemplate(d.tpl); mobileClose() }
    else if (d.pst) { addPoster(posters[+d.pst]); mobileClose() }
    else if (d.shape) { addShape(d.shape); mobileClose() }
    else if (d.svg) { addSticker({ src: ICO + d.svg.replace(":", "/") + ".svg" + (/^ph:/.test(d.svg) ? "?color=%23111827" : ""), name: d.svg.split(":")[1].replace(/-(fill|bold)$/, "").replace(/-/g, " ") }); mobileClose() }
    else if (d.em) { addSticker({ emoji: d.em }); mobileClose() }
    else if (d.wr) { addWebResult(d.wr); mobileClose() }
    else if (d.open) { open(d.open); mobileClose() }
    else if (d.ren) { var bb = loadBoard(d.ren); if (!bb) return; var n = prompt("Board name:", bb.name); if (!n) return; if (B.id === bb.id) { B.name = n.slice(0, 60); $("sc-name").value = B.name; save(true) } else { bb.name = n.slice(0, 60); try { L.setItem("sc-board-" + bb.id, JSON.stringify(bb)); setList(list().map(function (x) { return x.id === bb.id ? Object.assign(x, { name: bb.name }) : x })) } catch (er) { } } paneBoards() }
    else if (d.copy) { save(true); var src = loadBoard(d.copy); if (!src) return; src.id = uid(); src.name = src.name + " (copy)"; try { L.setItem("sc-board-" + src.id, JSON.stringify(src)) } catch (er) { toast("Storage is full."); return } open(src.id) }
    else if (d.del) { if (!confirm("Delete this board? This can't be undone.")) return; L.removeItem("sc-board-" + d.del); setList(list().filter(function (x) { return x.id !== d.del })); if (B.id === d.del) { var rest = list(); rest.length ? open(rest[0].id) : open(null) } paneBoards() }
    else if (d.bd === "new") { open(null); mobileClose() }
    else if (d.bd === "sample") { loadSample(); mobileClose() }
  });
  /* ---------------- web search: local kit + Wikipedia + Wikimedia Commons + Openverse + Iconify (../maker/websearch.js) ---------------- */
  var WR = {}, WEBSRC = { wiki: "Wikipedia", commons: "Wikimedia Commons", openverse: "Openverse", icons: "Icons & clipart · Iconify" };
  function loadWebPics() { return window.WebPics ? Promise.resolve(window.WebPics) : new Promise(function (res) { var s = document.createElement("script"); s.src = "../maker/websearch.js?v=1"; s.onload = function () { res(window.WebPics || null) }; s.onerror = function () { res(null) }; document.head.appendChild(s) }) }
  function localKit(q) {
    var w = q.toLowerCase().split(/\s+/).filter(function (x) { return x.length > 2 }); if (!w.length) w = [q.toLowerCase()];
    var hit = function (name) { name = name.replace(/-/g, " ").toLowerCase(); return w.some(function (x) { return name.indexOf(x) >= 0 }) }, h = "";
    SHAPES.forEach(function (s) { if (hit(s[2] || s[0])) h += '<button type="button" data-shape="' + s[0] + '" title="' + esc(s[2]) + '">' + s[1] + "</button>" });
    STK.forEach(function (n) { if (hit(n)) h += '<button type="button" data-svg="fluent-emoji-flat:' + n + '" title="' + n.replace(/-/g, " ") + '"><img loading="lazy" alt="" src="' + ICO + "fluent-emoji-flat/" + n + '.svg"></button>' });
    ICONS.forEach(function (n) { if (hit(n)) h += '<button type="button" data-svg="ph:' + n + '-fill" title="' + n.replace(/-/g, " ") + '"><img loading="lazy" alt="" src="' + ICO + "ph/" + n + '-fill.svg"></button>' });
    return h;
  }
  function webSection(name, items, err, box) {
    var el = box.querySelector('[data-sec="' + name + '"]'); if (!el) return; var body = el.querySelector(".sc-wb");
    if (err) { body.innerHTML = '<p class="sc-note">' + esc(WebPics.errText(name, err)) + "</p>"; return }
    if (name === "icons") { body.innerHTML = items.length ? '<div class="sc-grid">' + items.map(function (n) { return '<button type="button" data-svg="' + esc(n) + '" title="' + esc(n.split(":")[1].replace(/-/g, " ") + " · Iconify (" + n.split(":")[0] + ")") + '"><img loading="lazy" alt="" src="' + ICO + n.replace(":", "/") + '.svg"></button>' }).join("") + "</div>" : '<p class="sc-note">No web results.</p>'; return }
    WR[name] = items;
    if (!items.length) { body.innerHTML = '<p class="sc-note">No web results.</p>'; return }
    if (name === "wiki") { body.innerHTML = '<div class="sc-wiki">' + items.map(function (x, i) { return '<button type="button" data-wr="wiki:' + i + '" title="' + esc(WebPics.credit(x) + " · click to add") + '">' + (x.th ? '<img loading="lazy" alt="" src="' + esc(x.th) + '">' : '<span class="sc-wnoimg">📖</span>') + "<span><b>" + esc(x.title) + "</b><small>" + esc(x.text || "") + "</small></span></button>" }).join("") + "</div>"; return }
    body.innerHTML = '<div class="sc-pics">' + items.map(function (x, i) { return '<button type="button" data-wr="' + name + ":" + i + '" title="' + esc(WebPics.credit(x)) + '"><img loading="lazy" alt="" src="' + esc(x.th) + '" onerror="this.parentNode.style.display=\'none\'"></button>' }).join("") + "</div>";
  }
  async function webSearch(q, box, names, local) {
    var tok = webSearch.t = Math.random(), lk = local ? localKit(q) : "";
    box.innerHTML = (lk ? '<h4>On your kit</h4><div class="sc-grid">' + lk + "</div>" : "") + names.map(function (n) { return '<div data-sec="' + n + '"><h4>' + WEBSRC[n] + '</h4><div class="sc-wb"><p class="sc-note">Searching…</p></div></div>' }).join("");
    var W = await loadWebPics(); if (tok !== webSearch.t) return;
    if (!W) { names.forEach(function (n) { var b = box.querySelector('[data-sec="' + n + '"] .sc-wb'); if (b) b.innerHTML = '<p class="sc-note">Web search needs the internet.</p>' }); return }
    W.search(q, names, function (n, items, err) { if (tok === webSearch.t) webSection(n, items, err, box) });
  }
  function icoSearch() { var q = $("sc-icoq").value.trim(); if (!q) return; webSearch(q, $("sc-icor"), ["icons", "wiki", "commons", "openverse"], true) }
  function photoSearch() { var q = $("sc-phq").value.trim(); if (!q) return; webSearch(q, $("sc-phr"), ["wiki", "commons", "openverse"], false) }
  async function addWebResult(key) {
    var k = key.split(":"), x = (WR[k[0]] || [])[+k[1]]; if (!x) return; var c = lastDropPoint(), meta = { source: x.source, by: x.by || "", lic: x.lic || "", url: x.url || "", licUrl: x.licUrl || "" };
    closeWelcome();
    if (k[0] === "wiki") {
      var made = [];
      if (x.src) { var im = await addRemoteImage(x.src, c.x - 150, c.y, x.title, meta, true); if (im) made.push(im) }
      var lk = add({ type: "link", url: x.url, text: x.title, desc: (x.text || "Wikipedia article").slice(0, 300), credit: meta, x: c.x + (x.src ? 40 : -140), y: c.y - 80, w: 280, h: x.text ? 170 : 110 });
      made.push(lk); sel.clear(); made.forEach(function (o) { sel.add(o.id) }); markSel(); renderWires(); commit(); toast("Added from Wikipedia: " + x.title);
      return;
    }
    await addRemoteImage(x.src, c.x, c.y, x.title.slice(0, 80), meta);
    if (x.lic && !/public domain|cc0|^pd/i.test(x.lic)) toast("Free to use with credit: " + (x.by || x.source) + " · " + x.lic, 4000);
  }
  async function aiPicture() {
    var q = $("sc-aiq").value.trim(), st = $("sc-aist"); if (!q) { st.textContent = "Describe the picture first."; return }
    st.textContent = "Painting your picture… 🎨 (about 10 to 20 seconds)"; $("sc-aig").disabled = true;
    try {
      var r = await fetch(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ v: 2, mode: "image", app: "smartcanvas", messages: [{ role: "user", content: "Make this image (no follow-up questions): " + q }], auth: sess(), signedIn: !!sess() || !!(L.getItem("yai-user") && L.getItem("yai-user") !== "guest"), plus: plus() }) });
      var tx = await r.text(), je = {}; try { je = JSON.parse(tx) } catch (e) { }
      if (!r.ok) {
        if (je.error === "login_required") { st.innerHTML = 'Pictures need a free Yathin AI sign-in. <a href="../yathinai/" target="_blank" rel="noopener">Sign in on Yathin AI</a>, then come back and press Make again.'; return }
        if (je.error === "img_limit" || r.status === 429) { st.innerHTML = limitMsg(je).html; return }
        st.textContent = "Couldn't make it: " + (je.message || je.error || "error " + r.status); return;
      }
      var m = /"image":"(data:image[^"]+)"/.exec(tx); if (!m) { st.textContent = "No picture came back. Try different words."; return }
      var s = await shrink(m[1], 1000), c = viewCenter(); var o = addImageSrc(s ? s.src : m[1], s ? s.w : 512, s ? s.h : 512, c.x, c.y, q.slice(0, 80)); sel.clear(); sel.add(o.id); markSel(); commit(); closeWelcome(); st.textContent = "Added to your board! ✨";
    } catch (e) { st.textContent = "Couldn't reach Yathin AI. Check your internet." }
    finally { $("sc-aig").disabled = false }
  }

  /* ---------------- export / import ---------------- */
  function download(name, href) { var a = document.createElement("a"); a.href = href; a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { a.remove() }, 200) }
  function fileName(ext) { return (B.name || "board").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase().slice(0, 40) + "." + ext }
  function exportJSON() { var blob = new Blob([JSON.stringify({ app: "smartcanvas", v: 1, board: JSON.parse(JSON.stringify(B, function (k, v) { return k.charAt(0) === "_" ? undefined : v })) }, null, 1)], { type: "application/json" }); var u = URL.createObjectURL(blob); download(fileName("json"), u); setTimeout(function () { URL.revokeObjectURL(u) }, 2000) }
  function importJSON(f) {
    var fr = new FileReader(); fr.onload = function () {
      try {
        var j = JSON.parse(fr.result), b = j.board || j; if (!b || !Array.isArray(b.items)) throw 0;
        var nb = newBoard((b.name || "Imported board") + ""); nb.items = cleanItems(b.items.map(function (o) { if (o && typeof o === "object" && o.id == null) o.id = uid(); return o })); nb.links = cleanLinks(b.links);
        try { L.setItem("sc-board-" + nb.id, JSON.stringify(nb)) } catch (e) { toast("Storage is full."); return } open(nb.id); setTimeout(function () { fit(true) }, 50); toast("Imported “" + nb.name + "”.");
      } catch (e) { toast("That file isn't a Smart Canvas board.") }
    }; fr.readAsText(f);
  }
  function loadImg(src) { return new Promise(function (res) { var im = new Image(); if (!/^data:/.test(src)) im.crossOrigin = "anonymous"; im.onload = function () { res(im) }; im.onerror = function () { res(null) }; im.src = src }) }
  function rr(x, c, X, Y, W, H, r) { r = Math.min(r, W / 2, H / 2); x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath() }
  function wrap(x, text, X, Y, W, lh, maxY, align) {
    var lines = []; String(text || "").split("\n").forEach(function (par) { var words = par.split(/\s+/), cur = ""; words.forEach(function (w) { var t = cur ? cur + " " + w : w; if (x.measureText(t).width > W && cur) { lines.push(cur); cur = w } else cur = t }); lines.push(cur) });
    lines.forEach(function (ln, i) { var y = Y + i * lh; if (maxY && y > maxY) return; x.fillText(ln, align === "center" ? X + W / 2 : X, y) }); return lines.length * lh;
  }
  var SHAPE_PTS = { diamond: [[.5, 0], [1, .5], [.5, 1], [0, .5]], triangle: [[.5, 0], [1, 1], [0, 1]], hex: [[.25, 0], [.75, 0], [1, .5], [.75, 1], [.25, 1], [0, .5]], star: [[.5, 0], [.61, .35], [.98, .35], [.68, .57], [.79, .91], [.5, .7], [.21, .91], [.32, .57], [.02, .35], [.39, .35]] };
  async function exportPNG() {
    var items = sel.size ? B.items.filter(function (o) { return sel.has(o.id) }) : B.items; if (!items.length) { toast("The board is empty."); return }
    busy("Making your picture…");
    try {
      var bb = bbox(items), pad = 40, sc = Math.min(2, 8000 / Math.max(bb.w + pad * 2, bb.h + pad * 2)), c = document.createElement("canvas"); c.width = Math.ceil((bb.w + pad * 2) * sc); c.height = Math.ceil((bb.h + pad * 2) * sc);
      var x = c.getContext("2d"), dark = matchMedia("(prefers-color-scheme: dark)").matches && document.documentElement.dataset.theme !== "light";
      x.scale(sc, sc); x.translate(pad - bb.x, pad - bb.y); x.fillStyle = "#fbfbfd"; x.fillRect(bb.x - pad, bb.y - pad, bb.w + pad * 2, bb.h + pad * 2);
      var ids = new Set(items.map(function (o) { return o.id })), font = "Geist, Inter, system-ui, sans-serif";
      var ordered = items.filter(function (o) { return o.type === "frame" }).concat(items.filter(function (o) { return o.type !== "frame" }));
      for (var pass = 0; pass < 2; pass++) for (var i = 0; i < ordered.length; i++) {
        var o = ordered[i]; if ((pass === 0) !== (o.type === "frame")) continue;
        if (pass === 1 && i === ordered.findIndex(function (q) { return q.type !== "frame" })) drawLinks();
        x.save(); x.textBaseline = "top";
        if (o.type === "frame") { var fc = o.color || "#8b5cf6"; rr(x, 0, o.x, o.y, o.w, o.h, 22); x.fillStyle = fc + "12"; x.fill(); x.setLineDash([8, 6]); x.lineWidth = 2; x.strokeStyle = fc + "8c"; x.stroke(); x.setLineDash([]); x.fillStyle = fc; x.font = "700 20px " + font; x.fillText(o.text || "", o.x + 14, o.y + 12, o.w - 28) }
        else if (o.type === "note") { x.shadowColor = "rgba(0,0,0,.12)"; x.shadowBlur = 14; x.shadowOffsetY = 6; rr(x, 0, o.x, o.y, o.w, o.h, 6); x.fillStyle = o.color || "#fef08a"; x.fill(); x.shadowColor = "transparent"; x.fillStyle = "#1f2937"; x.font = "16px " + font; wrap(x, o.text, o.x + 14, o.y + 14, o.w - 28, 21.6, o.y + o.h - 20) }
        else if (o.type === "text") { x.fillStyle = o.color || "#1d1d1f"; x.font = "700 " + (o.fs || 28) + "px " + font; wrap(x, o.text, o.x, o.y, Math.max(o.w, 40), (o.fs || 28) * 1.15) }
        else if (o.type === "shape") {
          var k = o.kind || "round", f2 = o.color || "#8b5cf6";
          if (SHAPE_PTS[k]) { x.beginPath(); SHAPE_PTS[k].forEach(function (p, j) { x[j ? "lineTo" : "moveTo"](o.x + p[0] * o.w, o.y + p[1] * o.h) }); x.closePath() }
          else if (k === "circle") { x.beginPath(); x.ellipse(o.x + o.w / 2, o.y + o.h / 2, o.w / 2, o.h / 2, 0, 0, Math.PI * 2) }
          else rr(x, 0, o.x, o.y, o.w, o.h, k === "pill" ? o.h / 2 : k === "rect" ? 2 : 18);
          x.fillStyle = f2; x.fill();
          if (o.text) { var fs = o.fs || 17; x.fillStyle = inkOn(f2); x.font = "600 " + fs + "px " + font; x.textAlign = "center"; var tw = o.w * (SHAPE_PTS[k] || k === "circle" ? .6 : .88), lines = 1; x.save(); x.globalAlpha = 0; var th = wrap(x, o.text, o.x + (o.w - tw) / 2, 0, tw, fs * 1.25); x.restore(); wrap(x, o.text, o.x + (o.w - tw) / 2, o.y + (o.h - th) / 2 + (k === "triangle" ? o.h * .15 : 0), tw, fs * 1.25, 0, "center") }
        }
        else if (o.type === "link") { x.shadowColor = "rgba(0,0,0,.1)"; x.shadowBlur = 12; x.shadowOffsetY = 4; rr(x, 0, o.x, o.y, o.w, o.h, 14); x.fillStyle = "#fff"; x.fill(); x.shadowColor = "transparent"; x.strokeStyle = "#e3e3e8"; x.stroke(); x.fillStyle = "#6e6e73"; x.font = "12px " + font; x.fillText("🔗 " + domain(o.url), o.x + 14, o.y + 12, o.w - 28); x.fillStyle = "#1d1d1f"; x.font = "600 15px " + font; var hh = wrap(x, o.text || o.url, o.x + 14, o.y + 34, o.w - 28, 19.5, o.y + o.h - 30); if (o.desc) { x.fillStyle = "#6e6e73"; x.font = "12px " + font; wrap(x, o.desc, o.x + 14, o.y + 38 + hh, o.w - 28, 16, o.y + o.h - 18) } }
        else if (o.type === "image") { var im = await loadImg(o.src); x.shadowColor = "rgba(0,0,0,.12)"; x.shadowBlur = 12; x.shadowOffsetY = 4; rr(x, 0, o.x, o.y, o.w, o.h, 12); x.fillStyle = "#fff"; x.fill(); x.shadowColor = "transparent"; x.clip(); var capH = o.text ? 30 : 0; if (im) { var ih = o.h - capH, s2 = Math.max(o.w / im.width, ih / im.height), sw = o.w / s2, sh = ih / s2; x.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, o.x, o.y, o.w, ih) } if (o.text) { x.fillStyle = "#1d1d1f"; x.font = "13px " + font; x.fillText(o.text, o.x + 10, o.y + o.h - 22, o.w - 20) } }
        else if (o.type === "sticker") { if (o.src) { var si = await loadImg(o.src); if (si) { var ss = Math.min(o.w / si.width, o.h / si.height); x.drawImage(si, o.x + (o.w - si.width * ss) / 2, o.y + (o.h - si.height * ss) / 2, si.width * ss, si.height * ss) } } else { x.font = Math.round(Math.min(o.w, o.h) * .82) + "px sans-serif"; x.textAlign = "center"; x.fillText(o.emoji || "⭐", o.x + o.w / 2, o.y + o.h * .08) } }
        else if (o.type === "poster") await drawPoster(x, o);
        x.restore();
      }
      if (!ordered.some(function (q) { return q.type !== "frame" })) drawLinks();
      function drawLinks() {
        B.links.forEach(function (l) {
          if (!ids.has(l.from) || !ids.has(l.to)) return; var g = geom(l); if (!g) return; x.save(); x.strokeStyle = x.fillStyle = l.color || "#64748b"; x.lineWidth = l.w || 2.5; x.lineCap = "round"; if (l.dash) x.setLineDash([7, 6]);
          x.beginPath(); x.moveTo(g.p1.x, g.p1.y); x.bezierCurveTo(g.c1.x, g.c1.y, g.c2.x, g.c2.y, g.p2.x, g.p2.y); x.stroke(); x.setLineDash([]);
          if (l.arrow !== false) { x.beginPath(); g.head.forEach(function (p, j) { x[j ? "lineTo" : "moveTo"](p.x, p.y) }); x.closePath(); x.fill() }
          if (l.label) { x.font = "600 13px Geist, system-ui, sans-serif"; x.textAlign = "center"; x.fillText(l.label, g.mid.x, g.mid.y - 18) } x.restore();
        });
      }
      x.setTransform(1, 0, 0, 1, 0, 0); var wm = "Made with Smart Canvas · Yathin Looops", wf = Math.round(12 * sc); x.font = "600 " + wf + "px Geist, system-ui, sans-serif"; while (wf > 6 && x.measureText(wm).width > c.width - 20) { wf--; x.font = "600 " + wf + "px Geist, system-ui, sans-serif" } x.fillStyle = "rgba(0,0,0,.35)"; x.textAlign = "right"; x.textBaseline = "bottom"; x.fillText(wm, c.width - 10 * sc, c.height - 8 * sc);
      download(fileName("png"), c.toDataURL("image/png")); toast(sel.size ? "Exported the selected items." : "Exported your board.");
    } catch (e) { toast("Couldn't export the picture: " + e.message) }
    finally { busy("") }
  }
  async function drawPoster(x, o) {
    var t = o.tpl; if (!t || !t.W) return; var W = t.W, H = t.H, M = Math.min(W, H), s = Math.min(o.w / W, o.h / H);
    x.save(); x.translate(o.x, o.y); x.scale(s, s); x.beginPath(); x.rect(0, 0, W, H); x.clip();
    var bg = t.bg || ["#fff", "#fff", 180], a = (bg[2] - 90) * Math.PI / 180, gr = x.createLinearGradient(W / 2 - Math.cos(a) * W / 2, H / 2 - Math.sin(a) * H / 2, W / 2 + Math.cos(a) * W / 2, H / 2 + Math.sin(a) * H / 2); gr.addColorStop(0, bg[0]); gr.addColorStop(1, bg[1]); x.fillStyle = gr; x.fillRect(0, 0, W, H);
    for (var i = 0; i < (t.el || []).length; i++) {
      var e = t.el[i]; x.save(); x.globalAlpha = e.op == null ? 1 : e.op; x.textBaseline = "top";
      if (e.t === "rect") { rr(x, 0, e.x * W, e.y * H, e.w * W, e.h * H, (e.r || 0) * M); x.fillStyle = e.fill; x.fill() }
      else if (e.t === "circle") { var r = (e.r || .1) * M; x.beginPath(); x.arc(e.x * W + r, e.y * H + r, r, 0, Math.PI * 2); x.fillStyle = e.fill; x.fill() }
      else if (e.t === "emoji") { x.font = (e.s || .12) * M + "px sans-serif"; x.fillText(e.text, e.x * W, e.y * H) }
      else if (e.t === "text") { var fs = (e.s || .06) * H; x.font = (e.weight || 400) + " " + fs + "px '" + (e.font || "Poppins") + "', sans-serif"; x.fillStyle = e.fx === "neon" ? "#fff" : e.color || "#111"; x.textAlign = e.align === "center" ? "center" : "left"; wrap(x, e.text, e.x * W, e.y * H, (e.w || .8) * W, fs * 1.12, 0, e.align) }
      else if (e.t === "photo") { var im = await loadImg(e.src); if (im) { var bw = e.w * W, bh = e.h * H, k = Math.max(bw / im.width, bh / im.height), sw = bw / k, sh = bh / k; x.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, e.x * W, e.y * H, bw, bh) } }
      x.restore();
    }
    x.restore();
  }

  /* ---------------- sample board ---------------- */
  function loadSample() {
    var b = newBoard("Science fair: solar oven (sample)"); L.setItem("sc-board-" + b.id, JSON.stringify(b)); open(b.id);
    var notes = ["science fair is March 14!!", "build a solar oven from a pizza box", "buy foil + black paper + plastic wrap", "ask mom to help cut the flap", "test on a sunny day", "measure temp every 10 min with thermometer", "hypothesis: black paper makes it hotter", "risk: cloudy weather 😬", "risk: foil tears", "poster board due Mar 10", "make a slideshow too", "budget $15", "idea: add a mirror flap for more sun", "take photos of each step", "melt s'mores as the final test 🍫", "write the results + chart"];
    var cols = ["#fef08a", "#fbcfe8", "#bbf7d0", "#bae6fd", "#ddd6fe", "#fed7aa"];
    notes.forEach(function (t, i) { var o = note(t, (i % 5) * 235 + Math.random() * 60 - 30, Math.floor(i / 5) * 175 + Math.random() * 50 - 25, cols[(i * 7) % cols.length], { tilt: +(Math.random() * 6 - 3).toFixed(1) }); add(o, { quiet: true }) });
    add({ type: "link", url: "https://en.wikipedia.org/wiki/Solar_cooker", text: "Solar cooker - Wikipedia", desc: "A solar cooker uses the energy of direct sunlight to heat, cook or pasteurize food.", x: 1210, y: 20, w: 260, h: 140 }, { quiet: true });
    add({ type: "link", url: "https://climatekids.nasa.gov/", text: "NASA Climate Kids", desc: "Fun science about the Sun, energy and our planet.", x: 1210, y: 200, w: 260, h: 140 }, { quiet: true });
    add({ type: "sticker", emoji: "☀️", x: 1260, y: 380, w: 130, h: 130 }, { quiet: true });
    renderAll(); resetHist(); save(true); setTimeout(function () { fit(true) }, 30);
    addChat("ai", "Here's a messy board about a science fair project. Press 🧠 Mind map, 📝 Outline or 🗓️ Timeline and I'll organize it. Or tell me a change, like “add a branch for decorations”.");
  }

  /* ---------------- open boards ---------------- */
  function open(id) {
    if (B) save(true); if (editing) stopEdit();
    var b = id ? loadBoard(id) : null; if (!b) { b = newBoard(id === null ? "Board " + (list().length + 1) : "My board"); try { L.setItem("sc-board-" + b.id, JSON.stringify(b)) } catch (e) { } }
    B = b; sel.clear(); selLink = null; Object.keys(EL).forEach(function (k) { EL[k].remove(); delete EL[k] }); chatHist = [];
    $("sc-name").value = B.name; renderAll(); resetHist();
    if (!B.items.length) { var r = vp.getBoundingClientRect(); B.view = { x: r.width / 2, y: r.height / 2, z: 1 } }
    applyView(); save(true); paneBoards();
  }
  $("sc-name").addEventListener("change", function () { B.name = this.value.trim().slice(0, 60) || "My board"; this.value = B.name; save(true) });
  $("sc-name").addEventListener("keydown", function (e) { if (e.key === "Enter") this.blur() });

  /* ---------------- toolbar wiring ---------------- */
  function menu(btn, items) {
    var m = $("sc-menu"); if (!m.hidden && m._for === btn) { m.hidden = true; return } m._for = btn;
    m.innerHTML = items.map(function (it, i) { return '<button type="button" data-i="' + i + '">' + it[0] + "</button>" }).join(""); m.hidden = false;
    var r = btn.getBoundingClientRect(), rr2 = root.getBoundingClientRect(); m.style.left = Math.min(r.left - rr2.left, rr2.width - 200) + "px"; m.style.top = r.bottom - rr2.top + 6 + "px";
    m.onclick = function (e) { var b = e.target.closest("button"); if (!b) return; m.hidden = true; items[+b.dataset.i][1]() };
  }
  document.addEventListener("pointerdown", function (e) { var m = $("sc-menu"); if (!m.hidden && !m.contains(e.target) && e.target !== m._for && !(m._for && m._for.contains(e.target))) m.hidden = true });
  function newAtCenter(o) { closeWelcome(); var c = viewCenter(); o.x = c.x - o.w / 2 + Math.random() * 40 - 20; o.y = c.y - o.h / 2 + Math.random() * 40 - 20; var n = add(o); sel.clear(); sel.add(n.id); markSel(); commit(); return n }
  root.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]"); if (!b) return; var a = b.dataset.act;
    if (a === "note") { var n = newAtCenter(note("", 0, 0, SWATCH[Math.floor(Math.random() * 6)])); edit(n.id, true) }
    else if (a === "text") { var t = newAtCenter({ type: "text", text: "Heading", fs: 32, w: 260, h: 44 }); edit(t.id) }
    else if (a === "shape") menu(b, SHAPES.map(function (s) { return [s[1] + " " + s[2], function () { addShape(s[0]) }] }));
    else if (a === "link") { var u = prompt("Paste a link (https://…):"); if (u && u.trim()) { closeWelcome(); var c = viewCenter(), l = addLink(u, c.x - 130, c.y - 55); sel.clear(); sel.add(l.id); markSel(); commit() } }
    else if (a === "image") $("sc-file").click();
    else if (a === "pan" || a === "select" || a === "connect") setTool(tool === a && a !== "pan" ? "pan" : a);
    else if (a === "undo") undo(); else if (a === "redo") redo();
    else if (a === "zin") zoomBy(1.25); else if (a === "zout") zoomBy(1 / 1.25); else if (a === "fit") fit(true);
    else if (a === "export") menu(b, [["🖼️ PNG picture" + (sel.size ? " (selected)" : ""), exportPNG], ["💾 JSON file (backup)", exportJSON], ["📂 Import JSON…", function () { $("sc-imp").click() }]]);
    else if (a === "full") full(!root.classList.contains("sc-full"));
    else if (a === "side") { root.classList.toggle("no-side"); if (innerWidth < 1000) root.classList.add("no-ai"); setTimeout(applyView, 300) }
    else if (a === "ai") { root.classList.toggle("no-ai"); if (innerWidth < 1000) root.classList.add("no-side"); setTimeout(applyView, 300) }
    else if (a === "sample") { loadSample(); closeWelcome() }
    else if (a === "empty") closeWelcome();
    else if (a === "clear") { if (!B.items.length) return; if (!confirm("Clear everything on this board? (Undo can bring it back.)")) return; removeIds(B.items.map(function (o) { return o.id })); B.links = []; renderAll(); commit() }
  });
  document.querySelectorAll("[data-tab]").forEach(function (b) { b.onclick = function () { showTab(b.dataset.tab) } });
  document.querySelectorAll("[data-org]").forEach(function (b) { b.onclick = function () { organize(b.dataset.org); if (innerWidth < 1000) root.classList.add("no-ai") } });
  $("sc-chips").addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) tell(b.textContent) });
  $("sc-send").onclick = function () { tell($("sc-ask").value) };
  $("sc-ask").addEventListener("keydown", function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); tell(this.value) } });
  $("sc-file").onchange = async function () { closeWelcome(); var fs = Array.from(this.files || []), c = viewCenter(); for (var i = 0; i < fs.length; i++) { var o = await addImageFile(fs[i], c.x + (i % 3) * 340 - 340 * Math.min(fs.length - 1, 2) / 2, c.y + Math.floor(i / 3) * 300) } this.value = ""; renderWires(); commit() };
  $("sc-imp").onchange = function () { if (this.files[0]) importJSON(this.files[0]); this.value = "" };
  function mobileClose() { if (innerWidth < 1000) root.classList.add("no-side", "no-ai") }
  function full(on) { root.classList.toggle("sc-full", on); document.documentElement.classList.toggle("sc-lock", on); $("sc-full-b").textContent = on ? "⤡" : "⤢"; setTimeout(function () { applyView(); placeSelbar() }, 30) }
  function closeWelcome() { var w = $("sc-welcome"); if (!w.hidden) { w.hidden = true; try { L.setItem("sc-welcomed", "1") } catch (e) { } } }
  addEventListener("resize", function () { placeSelbar() });

  /* landing buttons outside the app */
  document.querySelectorAll("[data-go]").forEach(function (b) { b.addEventListener("click", function (e) { e.preventDefault(); $("canvas").scrollIntoView({ behavior: "smooth" }); if (b.dataset.go === "sample") { loadSample(); closeWelcome() } }) });

  /* ---------------- start ---------------- */
  if (innerWidth < 1000) root.classList.add("no-side", "no-ai");
  var last = null; try { last = L.getItem("sc-last") } catch (e) { }
  open(last && loadBoard(last) ? last : (list()[0] || {}).id || undefined);
  if (B.items.length) setTimeout(function () { applyView() }, 0);
  if (!B.items.length && !L.getItem("sc-welcomed")) $("sc-welcome").hidden = false;
  showTab("tpl"); setTool("pan");
  addChat("ai", "Hi! I'm Yathin AI. Drop messy ideas on the board, then press a button above to organize them, or type a change below. Free, no key needed.");
})();
