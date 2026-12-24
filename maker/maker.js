/* Maker 2.0 · free design app (Yathin Looops). Fabric.js canvas editor: templates, text + effects, elements,
   photos, uploads, backgrounds, layers, animations (video export), AI Magic Design / AI images / Magic Write. */
(function () {
  var $ = function (i) { return document.getElementById(i) };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] }) }
  function toast(t, ms) { var e = $("toast"); e.textContent = t; e.style.display = "block"; clearTimeout(e._t); e._t = setTimeout(function () { e.style.display = "none" }, ms || 2200) }
  var L = localStorage;

  /* ---------------- sizes ---------------- */
  var SIZES = [["Instagram post", 1080, 1080], ["Instagram story", 1080, 1920], ["YouTube thumbnail", 1280, 720], ["Poster", 1800, 2400], ["Presentation", 1920, 1080], ["Flyer", 1275, 1650], ["Invitation", 1500, 2100], ["Facebook cover", 1640, 624], ["Phone wallpaper", 1170, 2532], ["Logo", 1000, 1000]];
  $("sizes").innerHTML = SIZES.map(function (s, i) { var r = s[1] / s[2], w = r >= 1 ? 64 : Math.round(64 * r), h = r >= 1 ? Math.round(64 / r) : 64; return '<button class="size" data-i="' + i + '" type="button"><i style="width:' + w + 'px;height:' + h + 'px"></i><b>' + s[0] + '</b><small>' + s[1] + " × " + s[2] + '</small></button>' }).join("");
  $("msz").innerHTML = SIZES.map(function (s, i) { return '<option value="' + i + '">' + s[0] + '</option>' }).join("");
  document.querySelectorAll(".size").forEach(function (b) { b.onclick = function () { var s = SIZES[+b.dataset.i]; newDesign(s[0], s[1], s[2]) } });
  $("cgo").onclick = function () { var w = Math.max(100, Math.min(5000, +$("cw").value || 1200)), h = Math.max(100, Math.min(5000, +$("ch").value || 800)); newDesign("Custom design", w, h) };

  var FONTS = ["Poppins", "Montserrat", "Playfair Display", "Bebas Neue", "Anton", "Oswald", "Roboto", "Fredoka", "Pacifico", "Lobster", "Dancing Script", "Permanent Marker", "Caveat", "Geist"];
  var PALETTE = ["#000000", "#ffffff", "#ef4444", "#f97316", "#facc15", "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#78350f", "#1e293b", "#fde68a", "#bbf7d0", "#bfdbfe", "#fbcfe8"];
  var GRADS = [["#06b6d4", "#8b5cf6"], ["#f97316", "#ec4899"], ["#facc15", "#ef4444"], ["#22c55e", "#06b6d4"], ["#0f172a", "#6d28d9"], ["#fde68a", "#fb7185"], ["#a7f3d0", "#3b82f6"], ["#111827", "#374151"], ["#fef3c7", "#fde68a"], ["#ffe4e6", "#e0e7ff"]];

  /* ---------------- templates (fractions of the page) ---------------- */
  var TPL = [
    { n: "Birthday party", s: 0, bg: ["#fde68a", "#fb7185", 135], el: [
      { t: "emoji", x: .08, y: .06, s: .14, text: "🎈" }, { t: "emoji", x: .78, y: .08, s: .12, text: "🎉" }, { t: "emoji", x: .8, y: .78, s: .12, text: "🎂" },
      { t: "text", x: .08, y: .28, w: .84, s: .07, text: "YOU'RE INVITED", font: "Montserrat", weight: 800, color: "#7c2d12", align: "center" },
      { t: "text", x: .06, y: .38, w: .88, s: .15, text: "Maya turns 10!", font: "Pacifico", color: "#ffffff", align: "center", fx: "lift" },
      { t: "rect", x: .2, y: .66, w: .6, h: .1, fill: "#ffffff", r: .05 },
      { t: "text", x: .2, y: .685, w: .6, s: .045, text: "Sat, Jan 10 · 2 PM · Our house", font: "Poppins", weight: 700, color: "#be185d", align: "center" }] },
    { n: "Big sale", s: 0, bg: ["#111827", "#7c3aed", 160], el: [
      { t: "circle", x: .55, y: -.15, r: .45, fill: "#ec4899", op: .55 }, { t: "circle", x: -.2, y: .65, r: .35, fill: "#06b6d4", op: .5 },
      { t: "text", x: .08, y: .2, w: .84, s: .06, text: "WEEKEND ONLY", font: "Montserrat", weight: 800, color: "#facc15" },
      { t: "text", x: .08, y: .3, w: .84, s: .24, text: "50% OFF", font: "Anton", color: "#ffffff", fx: "neon" },
      { t: "text", x: .08, y: .6, w: .84, s: .05, text: "Everything in the shop. Don't miss it.", font: "Poppins", color: "#e9d5ff" },
      { t: "rect", x: .08, y: .76, w: .4, h: .09, fill: "#facc15", r: .045 }, { t: "text", x: .08, y: .78, w: .4, s: .045, text: "SHOP NOW", font: "Poppins", weight: 700, color: "#111827", align: "center" }] },
    { n: "YouTube thumbnail", s: 2, bg: ["#facc15", "#ef4444", 120], el: [
      { t: "photo", x: .55, y: .08, w: .4, h: .84, src: "https://picsum.photos/id/1025/800/900", r: .04 },
      { t: "text", x: .05, y: .12, w: .55, s: .2, text: "I TRIED IT", font: "Anton", color: "#ffffff", fx: "outline" },
      { t: "text", x: .05, y: .56, w: .55, s: .16, text: "FOR 7 DAYS", font: "Anton", color: "#111827", fx: "splice" },
      { t: "emoji", x: .42, y: .62, s: .22, text: "😱" }] },
    { n: "Quote", s: 0, bg: ["#0f172a", "#1e293b", 180], el: [
      { t: "text", x: .1, y: .14, w: .8, s: .22, text: "“", font: "Playfair Display", weight: 800, color: "#8b5cf6" },
      { t: "text", x: .1, y: .36, w: .8, s: .07, text: "Small steps every day add up to big things.", font: "Playfair Display", color: "#ffffff" },
      { t: "rect", x: .1, y: .72, w: .12, h: .008, fill: "#8b5cf6" }, { t: "text", x: .1, y: .75, w: .8, s: .04, text: "YATHIN LOOOPS", font: "Montserrat", weight: 800, color: "#94a3b8" }] },
    { n: "Event flyer", s: 5, bg: ["#22c55e", "#06b6d4", 160], el: [
      { t: "photo", x: 0, y: 0, w: 1, h: .45, src: "https://picsum.photos/id/1067/1200/700" },
      { t: "text", x: .07, y: .5, w: .86, s: .045, text: "COMMUNITY", font: "Montserrat", weight: 800, color: "#ecfeff" },
      { t: "text", x: .07, y: .55, w: .86, s: .1, text: "Science Fair 2027", font: "Bebas Neue", color: "#ffffff", fx: "shadow" },
      { t: "text", x: .07, y: .68, w: .86, s: .035, text: "Projects, robots, slime and snacks. Free for families.", font: "Poppins", color: "#f0fdfa" },
      { t: "rect", x: .07, y: .8, w: .86, h: .1, fill: "#ffffff", r: .02 }, { t: "text", x: .07, y: .825, w: .86, s: .04, text: "Feb 6 · 5-8 PM · Main Library", font: "Poppins", weight: 700, color: "#0e7490", align: "center" }] },
    { n: "Story: new post", s: 1, bg: ["#a7f3d0", "#3b82f6", 170], el: [
      { t: "rect", x: .08, y: .2, w: .84, h: .5, fill: "#ffffff", r: .04 },
      { t: "photo", x: .11, y: .22, w: .78, h: .36, src: "https://picsum.photos/id/1080/900/900", r: .03 },
      { t: "text", x: .11, y: .6, w: .78, s: .035, text: "New recipe is up! 🍓", font: "Poppins", weight: 700, color: "#1e293b" },
      { t: "text", x: .08, y: .08, w: .84, s: .07, text: "NEW POST", font: "Bebas Neue", color: "#ffffff", align: "center", fx: "lift" },
      { t: "text", x: .08, y: .82, w: .84, s: .035, text: "Tap the link in bio 👆", font: "Fredoka", color: "#ffffff", align: "center" }] },
    { n: "Presentation title", s: 4, bg: ["#fef3c7", "#fde68a", 180], el: [
      { t: "circle", x: .7, y: .1, r: .35, fill: "#fb7185", op: .9 }, { t: "circle", x: .82, y: .55, r: .18, fill: "#8b5cf6", op: .9 },
      { t: "text", x: .07, y: .3, w: .6, s: .13, text: "Our Solar System", font: "Montserrat", weight: 800, color: "#1e293b" },
      { t: "text", x: .07, y: .6, w: .6, s: .045, text: "Science project by Yathin · Grade 6", font: "Poppins", color: "#475569" },
      { t: "emoji", x: .78, y: .28, s: .2, text: "🪐" }] },
    { n: "Menu", s: 3, bg: ["#fff7ed", "#ffedd5", 180], el: [
      { t: "text", x: .1, y: .07, w: .8, s: .08, text: "Lemonade Stand", font: "Pacifico", color: "#ea580c", align: "center" },
      { t: "text", x: .1, y: .2, w: .8, s: .03, text: "FRESH · COLD · HOMEMADE", font: "Montserrat", weight: 800, color: "#9a3412", align: "center" },
      { t: "text", x: .15, y: .32, w: .7, s: .04, text: "Classic lemonade ........ $1\nPink lemonade ........... $1.50\nMango lemonade ......... $2\nCookie .................... $1", font: "Poppins", color: "#431407" },
      { t: "emoji", x: .4, y: .7, s: .2, text: "🍋" }] }
  ];
  TPL.forEach(function (t) { t.orig = 1 });
  if (window.MK_MORE) try { TPL = TPL.concat(window.MK_MORE(SIZES)) } catch (e) { }

  /* ---------------- canvas ---------------- */
  var cv = new fabric.Canvas("c", { preserveObjectStacking: true, backgroundColor: "#ffffff", selectionColor: "rgba(139,92,246,.12)", selectionBorderColor: "#8b5cf6" });
  /* AI+ watermark: drawn after everything else, so nothing can cover it (gone for AI+ members) */
  function wmPlus() { try { return !!(window.mk3 && window.mk3.on()) } catch (e) { return false } }
  function watermark(e) {
    var c = this, ctx = e.ctx; if (!ctx || wmPlus()) return; var objs = c.getObjects().filter(function (o) { return (o.prem || o.premA) && o.visible !== false }); if (!objs.length) return;
    var v = c.viewportTransform; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); var rs = ctx.getTransform ? null : null; ctx.restore();
    objs.forEach(function (o) {
      var r = o.isBg ? { left: 0, top: 0, width: o.width * (o.scaleX || 1), height: o.height * (o.scaleY || 1) } : o.getBoundingRect(true, true);
      ctx.save(); ctx.transform(v[0], v[1], v[2], v[3], v[4], v[5]); ctx.beginPath(); ctx.rect(r.left, r.top, r.width, r.height); ctx.clip();
      var m = Math.max(24, Math.min(r.width, r.height) * (o.isBg ? .06 : .16)), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = Math.hypot(r.width, r.height) / 2 + m;
      ctx.translate(cx, cy); ctx.rotate(-Math.PI / 7); ctx.font = "800 " + m + "px Montserrat, Poppins, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.lineWidth = Math.max(1.5, m * .08); ctx.strokeStyle = "rgba(0,0,0,.28)"; ctx.fillStyle = "rgba(255,255,255,.55)";
      var t = "Maker 3.0 ✨", gx = ctx.measureText(t).width + m * 1.4, gy = m * 2.6;
      for (var y = -R; y <= R; y += gy) for (var x = -R + ((y / gy) % 2 ? gx / 2 : 0); x <= R; x += gx) { ctx.strokeText(t, x, y); ctx.fillText(t, x, y) }
      ctx.restore();
    });
  }
  cv.on("after:render", watermark);
  fabric.Object.prototype.set({ transparentCorners: false, cornerColor: "#ffffff", cornerStrokeColor: "#8b5cf6", borderColor: "#8b5cf6", cornerStyle: "circle", cornerSize: 11, padding: 4 });
  var PROPS = ["isBg", "fx", "anim", "nm", "selectable", "evented", "lockMovementX", "lockMovementY", "lockScalingX", "lockScalingY", "lockRotation", "hasControls", "locked", "mpath", "prem", "premA", "adl", "credit"];
  var D = null, Z = 1, HIST = [], HI = -1, MUTE = 0;

  function bgObj() { return cv.getObjects().find(function (o) { return o.isBg }) }
  function okc(c, d) { return typeof c === "string" && c.length < 64 && (window.CSS && CSS.supports ? CSS.supports("color", c) : /^#[0-9a-f]{3,8}$/i.test(c)) ? c : d } /* AI or file colors that canvas can't parse used to throw on every draw */
  function grad(c1, c2, ang, w, h) {
    c1 = okc(c1, "#ffffff"); c2 = okc(c2, c1); ang = +ang;
    var a = (isFinite(ang) && ang ? ang : 135) * Math.PI / 180, cx = w / 2, cy = h / 2, r = Math.max(w, h) / 2;
    return new fabric.Gradient({ type: "linear", gradientUnits: "pixels", coords: { x1: cx - Math.cos(a) * r, y1: cy - Math.sin(a) * r, x2: cx + Math.cos(a) * r, y2: cy + Math.sin(a) * r }, colorStops: [{ offset: 0, color: c1 }, { offset: 1, color: c2 }] });
  }
  function setBg(fill) {
    var b = bgObj(); if (!b) { b = new fabric.Rect({ left: 0, top: 0, width: D.w, height: D.h, isBg: true, selectable: false, evented: false, nm: "Background" }); cv.insertAt(b, 0) }
    b.set({ width: D.w, height: D.h, fill: fill }); if (b.fill && b.fill.type) { } cv.requestRenderAll(); changed();
  }
  function setBgGrad(c1, c2, ang) { setBg(grad(c1, c2, ang, D.w, D.h)) }
  function setBgImage(url) {
    fabric.Image.fromURL(url, function (img) {
      if (!img || !img.width) return toast("Couldn't load that picture.");
      var s = Math.max(D.w / img.width, D.h / img.height); img.set({ scaleX: s, scaleY: s, left: (D.w - img.width * s) / 2, top: (D.h - img.height * s) / 2, isBg: true, selectable: false, evented: false, nm: "Background" });
      var old = bgObj(); if (old) cv.remove(old); cv.insertAt(img, 0); cv.requestRenderAll(); changed();
    }, { crossOrigin: "anonymous" });
  }

  /* add objects from a spec (fractions of the page) */
  function addSpec(sp, W, H, target) {
    target = target || cv; var M = Math.min(W, H);
    return new Promise(function (done) {
      var o = null;
      if (sp.t === "text") { o = new fabric.Textbox(String(sp.text || "Text"), { left: sp.x * W, top: sp.y * H, width: Math.max(40, (sp.w || .8) * W), fontSize: Math.max(8, (sp.s || .06) * H), fontFamily: sp.font || "Poppins", fill: sp.color || "#111111", fontWeight: sp.weight || 400, textAlign: sp.align || "left", lineHeight: 1.12, splitByGrapheme: false, nm: "Text" }); if (sp.fx) applyFx(o, sp.fx) }
      else if (sp.t === "rect") o = new fabric.Rect({ left: sp.x * W, top: sp.y * H, width: sp.w * W, height: sp.h * H, fill: sp.fill || "#8b5cf6", rx: (sp.r || 0) * M, ry: (sp.r || 0) * M, opacity: sp.op == null ? 1 : sp.op, nm: "Box" });
      else if (sp.t === "circle") o = new fabric.Circle({ left: sp.x * W, top: sp.y * H, radius: (sp.r || .1) * M, fill: sp.fill || "#06b6d4", opacity: sp.op == null ? 1 : sp.op, nm: "Circle" });
      else if (sp.t === "emoji") o = new fabric.Text(String(sp.text || "⭐"), { left: sp.x * W, top: sp.y * H, fontSize: (sp.s || .12) * M, nm: "Sticker" });
      else if (sp.t === "photo") {
        var url = sp.src || ("https://picsum.photos/seed/" + encodeURIComponent(sp.q || "photo") + "/900/900");
        fabric.Image.fromURL(url, function (img) {
          if (!img || !img.width) return done(null);
          var bw = (sp.w || .5) * W, bh = (sp.h || .5) * H, s = Math.max(bw / img.width, bh / img.height);
          img.set({ left: sp.x * W, top: sp.y * H, scaleX: s, scaleY: s, nm: "Photo", cropX: Math.max(0, (img.width - bw / s) / 2), cropY: Math.max(0, (img.height - bh / s) / 2), width: Math.min(img.width, bw / s), height: Math.min(img.height, bh / s) });
          if (sp.r) img.clipPath = new fabric.Rect({ width: img.width, height: img.height, rx: sp.r * M / s, ry: sp.r * M / s, originX: "center", originY: "center" });
          if (sp.anim) img.anim = sp.anim;
          target.add(img); done(img);
        }, { crossOrigin: "anonymous" }); return;
      }
      if (o) { if (sp.anim) o.anim = sp.anim; target.add(o) } done(o);
    });
  }
  async function buildSpec(spec, W, H, target) {
    target = target || cv; var bg = spec.bg || ["#ffffff", "#ffffff", 180];
    var r = new fabric.Rect({ left: 0, top: 0, width: W, height: H, isBg: true, selectable: false, evented: false, nm: "Background", fill: bg[0] === bg[1] ? bg[0] : grad(bg[0], bg[1], bg[2], W, H) }); if (spec.plus) r.prem = true; target.add(r);
    for (var i = 0; i < (spec.el || []).length; i++) { try { await addSpec(spec.el[i], W, H, target) } catch (e) { } }
  }

  /* text effects */
  var FX = [["none", "None"], ["shadow", "Shadow"], ["lift", "Lift"], ["hollow", "Hollow"], ["outline", "Outline"], ["splice", "Splice"], ["neon", "Neon"], ["glitch", "Glitch"], ["gradient", "Gradient"], ["highlight", "Highlight"]];
  function applyFx(o, fx) {
    var base = o._base || (typeof o.fill === "string" ? o.fill : "#111111"); o._base = base;
    o.set({ shadow: null, stroke: null, strokeWidth: 0, fill: base, textBackgroundColor: "", paintFirst: "fill" });
    var fs = o.fontSize || 40;
    if (fx === "shadow") o.set({ shadow: new fabric.Shadow({ color: "rgba(0,0,0,.45)", blur: fs * .12, offsetX: fs * .06, offsetY: fs * .06 }) });
    if (fx === "lift") o.set({ shadow: new fabric.Shadow({ color: "rgba(0,0,0,.35)", blur: fs * .35, offsetX: 0, offsetY: fs * .1 }) });
    if (fx === "hollow") o.set({ fill: "rgba(0,0,0,0)", stroke: base, strokeWidth: Math.max(1.5, fs * .035) });
    if (fx === "outline") o.set({ stroke: "#111111", strokeWidth: Math.max(2, fs * .07), paintFirst: "stroke" });
    if (fx === "splice") o.set({ fill: "rgba(0,0,0,0)", stroke: base, strokeWidth: Math.max(1.5, fs * .035), shadow: new fabric.Shadow({ color: "#facc15", blur: 0, offsetX: fs * .06, offsetY: fs * .06 }) });
    if (fx === "neon") o.set({ fill: "#ffffff", shadow: new fabric.Shadow({ color: base === "#ffffff" ? "#ec4899" : base, blur: fs * .5, offsetX: 0, offsetY: 0 }) });
    if (fx === "glitch") o.set({ shadow: new fabric.Shadow({ color: "#06b6d4", blur: 0, offsetX: -fs * .05, offsetY: 0 }), stroke: "#ec4899", strokeWidth: Math.max(1, fs * .02) });
    if (fx === "gradient") o.set({ fill: new fabric.Gradient({ type: "linear", gradientUnits: "percentage", coords: { x1: 0, y1: 0, x2: 1, y2: 0 }, colorStops: [{ offset: 0, color: "#06b6d4" }, { offset: .5, color: "#8b5cf6" }, { offset: 1, color: "#ec4899" }] }) });
    if (fx === "highlight") o.set({ textBackgroundColor: "#facc15" });
    o.fx = fx === "none" ? "" : fx; o.dirty = true;
  }

  /* ---------------- history + autosave ---------------- */
  function snap() { return JSON.stringify(cv.toJSON(PROPS)) }
  var svT;
  function changed() {
    if (MUTE) return; var s = snap(); if (HIST[HI] === s) return;
    HIST = HIST.slice(0, HI + 1); HIST.push(s); if (HIST.length > 60) HIST.shift(); HI = HIST.length - 1; upd();
    clearTimeout(svT); svT = setTimeout(save, 700); layersRender();
  }
  function upd() { $("undo").disabled = HI <= 0; $("redo").disabled = HI >= HIST.length - 1 }
  function restore(s) { MUTE++; cv.loadFromJSON(s, function () { cv.getObjects().forEach(fixObj); cv.requestRenderAll(); MUTE--; ctxRender(); layersRender(); clearTimeout(svT); svT = setTimeout(save, 700) }) }
  function fixObj(o) { if (o.isBg) o.set({ selectable: false, evented: false }) }
  $("undo").onclick = function () { if (HI > 0) { HI--; restore(HIST[HI]); upd() } };
  $("redo").onclick = function () { if (HI < HIST.length - 1) { HI++; restore(HIST[HI]); upd() } };
  cv.on("object:modified", changed); cv.on("object:added", function () { if (!MUTE) changed() }); cv.on("object:removed", function () { if (!MUTE) changed() });
  cv.on("text:changed", function () { clearTimeout(svT); svT = setTimeout(changed, 500) });

  /* saved list can be damaged (old versions, edits): keep only real entries so My designs still opens */
  function list() { try { var l = JSON.parse(L.getItem("mk-list") || "[]"); return Array.isArray(l) ? l.filter(function (x) { return x && typeof x === "object" && x.id != null }).map(function (x) { return { id: String(x.id), name: String(x.name || "Untitled design"), w: +x.w || 1080, h: +x.h || 1080, at: +x.at || 0, th: typeof x.th === "string" && /^data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+$/.test(x.th) ? x.th : "" } }) : [] } catch (e) { return [] } }
  function save() {
    if (!D) return; D.name = $("dname").value || "Untitled design";
    D.pages[D.pi] = snap(); try { L.setItem("mk-d-" + D.id, JSON.stringify({ w: D.w, h: D.h, name: D.name, pages: D.pages, json: D.pages[0] })) } catch (e) { toast("Your device storage is full. Download your design to keep it.", 4000); return }
    var th = D.th0 || ""; if (D.pi === 0) try { th = D.th0 = cv.toDataURL({ format: "jpeg", quality: .6, multiplier: Math.min(1, 240 / Math.max(D.w, D.h)) / Z }) } catch (e) { }
    pagesRender();
    var ls = list().filter(function (x) { return x.id !== D.id }); ls.unshift({ id: D.id, name: D.name, w: D.w, h: D.h, at: Date.now(), th: th });
    try { L.setItem("mk-list", JSON.stringify(ls.slice(0, 40))) } catch (e) { try { ls.forEach(function (x, i) { if (i > 8) x.th = "" }); L.setItem("mk-list", JSON.stringify(ls.slice(0, 40))) } catch (e2) { } }
  }
  function mineRender() {
    var ls = list(); $("mnone").style.display = ls.length ? "none" : "block";
    $("mgrid").innerHTML = ls.map(function (d) { return '<div class="dz"><button class="tcard" data-id="' + esc(d.id) + '" type="button"><img src="' + (d.th || "maker_icon.png") + '" alt=""><b>' + esc(d.name) + '</b><small>' + d.w + " × " + d.h + '</small></button><button class="x" data-del="' + esc(d.id) + '" title="Delete" type="button">✕</button></div>' }).join("");
    $("mgrid").querySelectorAll("[data-id]").forEach(function (b) { b.onclick = function () { openDesign(b.dataset.id) } });
    $("mgrid").querySelectorAll("[data-del]").forEach(function (b) { b.onclick = function () { if (!confirm("Delete this design?")) return; L.removeItem("mk-d-" + b.dataset.del); L.setItem("mk-list", JSON.stringify(list().filter(function (x) { return x.id !== b.dataset.del }))); mineRender() } });
  }

  /* ---------------- open / new ---------------- */
  function enter() { document.body.classList.add("editing"); $("dsize").textContent = D.w + " × " + D.h; setTimeout(fit, 30); panel(curP) }
  function reset(w, h, name) {
    D = { id: "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), w: w, h: h, name: name, pages: [""], pi: 0 }; $("dname").value = name;
    MUTE++; cv.clear(); cv.setBackgroundColor("#ffffff"); MUTE--; HIST = []; HI = -1;
  }
  async function newDesign(name, w, h, spec) {
    reset(w, h, name); enter(); MUTE++;
    if (spec) await buildSpec(spec, w, h); else await buildSpec({ bg: ["#ffffff", "#ffffff"] }, w, h);
    MUTE--; cv.requestRenderAll(); changed(); fontsFix();
  }
  function openDesign(id) {
    var d; try { d = JSON.parse(L.getItem("mk-d-" + id) || "null") } catch (e) { } if (!d || typeof d !== "object") return toast("That design is gone.");
    D = { id: id, w: d.w, h: d.h, name: d.name, pages: Array.isArray(d.pages) && d.pages.length ? d.pages : [d.json || ""], pi: 0 }; $("dname").value = d.name; HIST = []; HI = -1; enter();
    MUTE++; cv.loadFromJSON(D.pages[0], function () { cv.getObjects().forEach(fixObj); MUTE--; cv.requestRenderAll(); changed(); fontsFix() });
  }

  /* ---------------- log in to make ---------------- */
  function loggedIn() { try { var u = L.getItem("yai-user"); return !!(u && u !== "guest") } catch (e) { return false } }
  function gate(fn) {
    return function () { var a = arguments, me = this; if (loggedIn()) return fn.apply(me, a);
      var m = document.getElementById("mkLogin"); if (m) m.remove(); m = document.createElement("div"); m.id = "mkLogin";
      m.style.cssText = "position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px";
      m.innerHTML = '<div style="background:#fff;color:#111;border-radius:24px;max-width:380px;width:100%;padding:26px;text-align:center;font-family:Geist,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.3)"><img src="../yathinai/yathinai_icon.png" alt="" style="width:64px;height:64px;border-radius:16px"><h3 style="margin:12px 0 6px;font-size:21px">Log in to start making</h3><p style="margin:0 0 16px;color:#555;line-height:1.5">Look around as much as you like. To make a design, log in with your free Yathin AI account. It opens in a new tab, then come back here.</p><button id="mkLg" class="btn" type="button" style="width:100%">Log in with Yathin AI</button><button id="mkLx" type="button" style="margin-top:10px;border:0;background:none;color:#666;cursor:pointer;font:600 14px Geist,sans-serif">Not now</button></div>';
      document.body.appendChild(m); m.onclick = function (e) { if (e.target === m) m.remove() }; $("mkLx").onclick = function () { m.remove() };
      $("mkLg").onclick = function () { if (window.mk3 && mk3.gSignIn) { var bx = document.createElement("div"); $("mkLg").replaceWith(bx); bx.style.cssText = "display:flex;flex-direction:column;align-items:center"; mk3.gSignIn(bx, function () { }) } else window.open("../yathinai/", "_blank") };
      var t = setInterval(function () { if (!document.getElementById("mkLogin")) return clearTimeout(t); if (loggedIn()) { clearInterval(t); m.remove(); toast("You're logged in. Let's make something!"); fn.apply(me, a) } }, 1000);
    };
  }
  newDesign = gate(newDesign);

  /* ---------------- pages ---------------- */
  function goPage(i, cb) {
    if (!D || i < 0 || i >= D.pages.length) return; D.pages[D.pi] = snap(); D.pi = i; HIST = []; HI = -1;
    MUTE++; var done = function () { cv.getObjects().forEach(fixObj); MUTE--; cv.requestRenderAll(); changed(); fontsFix(); pagesRender(); ctxRender(); if (cb) cb() };
    if (D.pages[i]) cv.loadFromJSON(D.pages[i], done); else { cv.clear(); buildSpec({ bg: ["#ffffff", "#ffffff"] }, D.w, D.h).then(done) }
  }
  var PTH = {};
  function pagesRender() {
    var st = $("pgs"); if (!st || !D) return;
    try { PTH[D.pi] = cv.toDataURL({ format: "jpeg", quality: .5, multiplier: Math.min(1, 120 / Math.max(D.w, D.h)) / Z }) } catch (e) { }
    st.innerHTML = D.pages.map(function (p, i) { return '<button type="button" data-pg="' + i + '" class="' + (i === D.pi ? "on" : "") + '" title="Page ' + (i + 1) + '">' + (PTH[i] ? '<img src="' + PTH[i] + '" alt="">' : '<span>' + (i + 1) + '</span>') + '<em>' + (i + 1) + '</em></button>' }).join("") + '<button type="button" id="pgAdd" title="Add page">＋</button><button type="button" id="pgDup" title="Duplicate page">⧉</button>' + (D.pages.length > 1 ? '<button type="button" id="pgDel" title="Delete page">🗑</button>' : '');
    st.querySelectorAll("[data-pg]").forEach(function (b) { b.onclick = function () { goPage(+b.dataset.pg) } });
    $("pgAdd").onclick = function () { D.pages[D.pi] = snap(); D.pages.splice(D.pi + 1, 0, ""); goPage(D.pi + 1) };
    $("pgDup").onclick = function () { D.pages[D.pi] = snap(); D.pages.splice(D.pi + 1, 0, D.pages[D.pi]); PTH = {}; goPage(D.pi + 1) };
    if ($("pgDel")) $("pgDel").onclick = function () { if (!confirm("Delete this page?")) return; D.pages.splice(D.pi, 1); PTH = {}; var n = Math.min(D.pi, D.pages.length - 1); D.pi = n; HIST = []; HI = -1; MUTE++; cv.loadFromJSON(D.pages[n], function () { cv.getObjects().forEach(fixObj); MUTE--; cv.requestRenderAll(); changed() }) };
  }

  /* ---------------- present (full screen) ---------------- */
  var PRES = 0;
  function present() {
    if (!D) return; D.pages[D.pi] = snap(); var w = $("wrap");
    var go = function () { PRES = 1; document.body.classList.add("presenting"); cv.discardActiveObject(); cv.selection = false; cv.getObjects().forEach(function (o) { o._sel = o.selectable; o.selectable = false; o.hoverCursor = "default" }); setTimeout(function () { fitP(); play(null, null, null, true) }, 250); toast("Click or → for next page, ← back, Esc to exit", 2600) };
    if (w.requestFullscreen) w.requestFullscreen().then(go).catch(go); else go();
  }
  function fitP() { var W = innerWidth, H = innerHeight; setZ(Math.min(W / D.w, H / D.h)) }
  function endPresent() { if (!PRES) return; PRES = 0; document.body.classList.remove("presenting"); cv.selection = true; cv.getObjects().forEach(function (o) { if (!o.isBg) o.selectable = o._sel !== false; o.hoverCursor = null }); if (document.fullscreenElement) document.exitFullscreen().catch(function () { }); setTimeout(fit, 200) }
  function presStep(d) { if (PLAYING) return; var n = D.pi + d; if (n >= D.pages.length) return endPresent(); if (n < 0) return; goPage(n, function () { cv.getObjects().forEach(function (o) { o.selectable = false }); fitP(); play(null, null, null, true) }) }
  document.addEventListener("fullscreenchange", function () { if (!document.fullscreenElement && PRES) endPresent(); else if (PRES) fitP() });
  addEventListener("keydown", function (e) { if (!PRES) return; if (e.key === "Escape") endPresent(); if (e.key === "ArrowRight" || e.key === " " || e.key === "PageDown") { e.preventDefault(); presStep(1) } if (e.key === "ArrowLeft" || e.key === "PageUp") presStep(-1) }, true);
  cv.on("mouse:down", function () { if (PRES) presStep(1) });

  /* ---------------- Shift + drag = motion path ---------------- */
  var MP = null;
  cv.selectionKey = "ctrlKey";
  cv.on("mouse:down", function (e) { if (PRES) return; var o = e.target; if (e.e && e.e.shiftKey && o && !o.isBg && !o.locked) MP = { o: o, l: o.left, t: o.top, pts: [[o.left, o.top]] }; else MP = null });
  cv.on("object:moving", function (e) { if (MP && e.target === MP.o) MP.pts.push([MP.o.left, MP.o.top]) });
  cv.on("mouse:up", function () {
    if (!MP) return; var m = MP; MP = null; if (m.pts.length < 6) return;
    var o = m.o, ex = o.left, ey = o.top, n = m.pts.length, out = [];
    for (var i = 0; i < 40; i++) { var p = m.pts[Math.round(i / 39 * (n - 1))]; out.push([Math.round(p[0] - ex), Math.round(p[1] - ey)]) }
    o.mpath = out; o.anim = "path"; changed(); ctxRender(); play([o]); toast("Motion path saved! It plays along the path you dragged.", 3000);
  });
  $("home").onclick = function () { endPresent(); save(); document.body.classList.remove("editing"); cv.discardActiveObject(); mineRender(); scrollTo(0, $("mine").offsetTop - 80) };
  $("dname").addEventListener("change", save);

  /* templates gallery (thumbnails drawn offscreen) */
  function tplThumb(t) {
    return new Promise(function (ok) {
      var s = SIZES[t.s], W = s[1], H = s[2], k = 300 / Math.max(W, H), el = document.createElement("canvas");
      var sc = new fabric.StaticCanvas(el, { width: W * k, height: H * k, enableRetinaScaling: false }); sc.setZoom(k); sc.on("after:render", watermark);
      buildSpec(t, W, H, sc).then(function () { sc.renderAll(); var u = ""; try { u = sc.toDataURL({ format: "jpeg", quality: .8 }) } catch (e) { } sc.dispose(); ok(u) });
    });
  }
  function isPlus() { try { return !!(window.mk3 && window.mk3.on()) } catch (e) { return false } }
  function plusOK(t) { if (t && t.plus && !isPlus()) { toast("✨ Maker 3.0 template: it has a watermark until you get Maker 3.0.", 3500) }; return true }
  var TH = [], TQ = [], TB = false, TF = -1;
  function thumbQ(i) { if (TH[i] || TQ.indexOf(i) >= 0) return; TQ.push(i); if (!TB) thumbRun() }
  async function thumbRun() { TB = true; try { await document.fonts.ready } catch (e) { } while (TQ.length) { var i = TQ.shift(); if (!TH[i]) TH[i] = await tplThumb(TPL[i]); document.querySelectorAll('img[data-ti="' + i + '"]').forEach(function (im) { im.src = TH[i] }) } TB = false }
  var tIO = "IntersectionObserver" in window ? new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { tIO.unobserve(e.target); thumbQ(+e.target.dataset.ti) } }) }, { rootMargin: "300px" }) : null;
  function lazy(root) { root.querySelectorAll("img[data-ti]").forEach(function (im) { var i = +im.dataset.ti; if (TH[i]) im.src = TH[i]; else if (tIO) tIO.observe(im); else thumbQ(i) }) }
  function tplRender() {
    if (!$("tchips")) { var ch = document.createElement("div"); ch.id = "tchips"; ch.className = "tchips"; $("tgrid").parentNode.insertBefore(ch, $("tgrid")) }
    var cnt = SIZES.map(function (s, k) { return TPL.filter(function (t) { return t.s === k }).length });
    $("tchips").innerHTML = '<button type="button" data-f="-1" class="' + (TF < 0 ? "on" : "") + '">All (' + TPL.length + ')</button>' + SIZES.map(function (s, k) { return cnt[k] ? '<button type="button" data-f="' + k + '" class="' + (TF === k ? "on" : "") + '">' + esc(s[0]) + ' (' + cnt[k] + ')</button>' : "" }).join("");
    $("tchips").querySelectorAll("[data-f]").forEach(function (b) { b.onclick = function () { TF = +b.dataset.f; tplRender() } });
    $("tgrid").innerHTML = TPL.map(function (t, i) { return TF >= 0 && t.s !== TF ? "" : '<button class="tcard' + (t.plus ? ' tplus' : '') + '" data-t="' + i + '" type="button"><img data-ti="' + i + '" alt="" loading="lazy"><b>' + esc(t.n) + (t.plus ? ' <i class="pbadge">✨ 3.0</i>' : '') + '</b><small>' + SIZES[t.s][0] + '</small></button>' }).join("");
    $("tgrid").querySelectorAll("[data-t]").forEach(function (b) { b.onclick = function () { var t = TPL[+b.dataset.t], s = SIZES[t.s]; if (!plusOK(t)) return; newDesign(t.n, s[1], s[2], t) } });
    lazy($("tgrid"));
  }

  /* ---------------- zoom ---------------- */
  function setZ(z) { Z = Math.max(.05, Math.min(4, z)); cv.setDimensions({ width: Math.round(D.w * Z), height: Math.round(D.h * Z) }); cv.setZoom(Z); $("cbox").style.width = Math.round(D.w * Z) + "px"; $("cbox").style.height = Math.round(D.h * Z) + "px"; $("zl").textContent = Math.round(Z * 100) + "%"; cv.requestRenderAll() }
  function fit() { var w = $("wrap").clientWidth - 60, h = $("wrap").clientHeight - 60; setZ(Math.min(w / D.w, h / D.h)) }
  $("zi").onclick = function () { setZ(Z * 1.2) }; $("zo").onclick = function () { setZ(Z / 1.2) }; $("zf").onclick = fit;
  addEventListener("resize", function () { if (document.body.classList.contains("editing")) fit() });
  function center(o) { o.set({ left: (D.w - o.getScaledWidth()) / 2, top: (D.h - o.getScaledHeight()) / 2 }); o.setCoords() }
  function put(o, noCenter) { if (!noCenter) center(o); cv.add(o); cv.setActiveObject(o); cv.requestRenderAll() }
  function fontsFix() { (document.fonts ? document.fonts.ready : Promise.resolve()).then(function () { cv.getObjects().forEach(function (o) { if (o.initDimensions) { o.initDimensions(); o.setCoords() } }); cv.requestRenderAll() }) }
  if (document.fonts) document.fonts.addEventListener("loadingdone", function () { if (D) fontsFix() });

  /* ---------------- side panels ---------------- */
  var curP = "tpl";
  document.querySelectorAll("#rail button").forEach(function (b) { b.onclick = function () { var same = curP === b.dataset.p && $("panel").classList.contains("open"); panel(b.dataset.p); if (innerWidth <= 900 && same) $("panel").classList.remove("open") } });
  var M = function () { return Math.min(D.w, D.h) };
  var SHAPES = [["▭", function () { return new fabric.Rect({ width: M() * .4, height: M() * .28, fill: "#8b5cf6", nm: "Box" }) }], ["▢", function () { return new fabric.Rect({ width: M() * .4, height: M() * .28, rx: M() * .04, ry: M() * .04, fill: "#06b6d4", nm: "Rounded box" }) }],
    ["●", function () { return new fabric.Circle({ radius: M() * .16, fill: "#ec4899", nm: "Circle" }) }], ["▲", function () { return new fabric.Triangle({ width: M() * .32, height: M() * .28, fill: "#f97316", nm: "Triangle" }) }],
    ["★", function () { return star(5, M() * .17, M() * .075, "#facc15") }], ["✦", function () { return star(4, M() * .17, M() * .05, "#a78bfa") }],
    ["⬢", function () { return poly(6, M() * .16, "#22c55e") }], ["⬟", function () { return poly(5, M() * .16, "#3b82f6") }],
    ["❤", function () { return new fabric.Path("M 272.70141,238.71731 C 206.46141,238.71731 152.70146,292.4773 152.70146,358.71731 C 152.70146,493.47282 288.63461,528.80461 381.26391,662.02535 C 468.83815,529.62199 609.82641,489.17075 609.82641,358.71731 C 609.82641,292.47731 556.06651,238.7173 489.82641,238.71731 C 441.77851,238.71731 400.42481,267.08774 381.26391,307.90481 C 362.10311,267.08773 320.74941,238.7173 272.70141,238.71731 z", { fill: "#ef4444", scaleX: M() * .0006, scaleY: M() * .0006, nm: "Heart" }) }],
    ["─", function () { return new fabric.Rect({ width: M() * .5, height: Math.max(3, M() * .008), fill: "#111111", nm: "Line" }) }],
    ["➜", function () { return new fabric.Path("M0 40 L120 40 L120 10 L180 60 L120 110 L120 80 L0 80 Z", { fill: "#111827", scaleX: M() * .0018, scaleY: M() * .0018, nm: "Arrow" }) }],
    ["◐", function () { return new fabric.Circle({ radius: M() * .18, nm: "Gradient blob", fill: new fabric.Gradient({ type: "linear", gradientUnits: "percentage", coords: { x1: 0, y1: 0, x2: 1, y2: 1 }, colorStops: [{ offset: 0, color: "#06b6d4" }, { offset: 1, color: "#ec4899" }] }) }) }]];
  function PT(path, fill, nm) { var o = new fabric.Path(path, { fill: fill, nm: nm }); var k = M() * .32 / Math.max(o.width, o.height); o.set({ scaleX: k, scaleY: k }); return o }
  [["◯", function () { return new fabric.Circle({ radius: M() * .16, fill: "rgba(0,0,0,0)", stroke: "#111827", strokeWidth: M() * .012, nm: "Ring" }) }, "Ring"],
   ["▯", function () { return new fabric.Rect({ width: M() * .4, height: M() * .28, fill: "rgba(0,0,0,0)", stroke: "#111827", strokeWidth: M() * .01, rx: M() * .02, ry: M() * .02, nm: "Outline box" }) }, "Outline box"],
   ["⬭", function () { return new fabric.Rect({ width: M() * .44, height: M() * .14, rx: M() * .07, ry: M() * .07, fill: "#facc15", nm: "Pill" }) }, "Pill"],
   ["◆", function () { return poly(4, M() * .16, "#ef4444") }, "Diamond"], ["⯃", function () { return poly(8, M() * .16, "#dc2626") }, "Octagon"],
   ["◗", function () { return PT("M0 50 A50 50 0 0 1 100 50 Z", "#f59e0b", "Half circle") }, "Half circle"],
   ["◣", function () { return PT("M0 0 L100 100 L0 100 Z", "#10b981", "Right triangle") }, "Right triangle"],
   ["▰", function () { return PT("M25 0 L100 0 L75 100 L0 100 Z", "#6366f1", "Parallelogram") }, "Parallelogram"],
   ["💬", function () { return PT("M10 0 H90 Q100 0 100 10 V60 Q100 70 90 70 H40 L20 92 L25 70 H10 Q0 70 0 60 V10 Q0 0 10 0 Z", "#ffffff", "Speech bubble").set({ stroke: "#111827", strokeWidth: 3 }) }, "Speech bubble"],
   ["☁", function () { return PT("M25 80 Q0 80 0 60 Q0 40 22 40 Q25 15 50 15 Q72 15 78 38 Q100 38 100 60 Q100 80 78 80 Z", "#93c5fd", "Cloud") }, "Cloud"],
   ["✹", function () { return star(12, M() * .17, M() * .13, "#fb923c") }, "Burst"],
   ["✚", function () { return PT("M35 0 H65 V35 H100 V65 H65 V100 H35 V65 H0 V35 H35 Z", "#ef4444", "Cross") }, "Cross"],
   ["〰", function () { return PT("M0 50 Q25 20 50 50 T100 50 V100 H0 Z", "#38bdf8", "Wave") }, "Wave"],
   ["⌓", function () { return PT("M0 100 V50 A50 50 0 0 1 100 50 V100 Z", "#a78bfa", "Arch") }, "Arch"],
   ["🫧", function () { return PT("M60 4 C84 8 100 30 94 56 C88 84 62 100 36 92 C10 84 -2 58 6 34 C14 10 36 0 60 4 Z", "#f472b6", "Blob") }, "Blob"],
   ["🏷", function () { return PT("M0 0 H75 L100 50 L75 100 H0 Z", "#22c55e", "Tag") }, "Tag"],
   ["🎗", function () { return PT("M0 0 H100 L85 50 L100 100 H0 L15 50 Z", "#e11d48", "Ribbon") }, "Ribbon"],
   ["⬡", function () { return poly(6, M() * .16, "#0ea5e9").set({ fill: "rgba(0,0,0,0)", stroke: "#0ea5e9", strokeWidth: M() * .012 }) }, "Hexagon outline"]
  ].forEach(function (x) { SHAPES.push(x) });
  var LINES = [["━", function () { return new fabric.Line([0, 0, M() * .5, 0], { stroke: "#111827", strokeWidth: Math.max(4, M() * .01), nm: "Line" }) }],
    ["╍", function () { return new fabric.Line([0, 0, M() * .5, 0], { stroke: "#111827", strokeWidth: Math.max(4, M() * .01), strokeDashArray: [M() * .03, M() * .02], nm: "Dashed line" }) }],
    ["┈", function () { return new fabric.Line([0, 0, M() * .5, 0], { stroke: "#111827", strokeWidth: Math.max(6, M() * .014), strokeLineCap: "round", strokeDashArray: [1, M() * .03], nm: "Dotted line" }) }],
    ["▬", function () { return new fabric.Rect({ width: M() * .5, height: M() * .03, rx: M() * .015, ry: M() * .015, fill: "#8b5cf6", nm: "Thick line" }) }]];
  var ICO = "https://api.iconify.design/";
  var ARROWS = "arrow-right arrow-left arrow-up arrow-down arrow-bend-up-right arrow-u-up-left arrows-left-right arrow-arc-right arrow-circle-right caret-double-right arrow-fat-right arrow-elbow-right".split(" ");
  var STK = "rocket star sparkles fire rainbow sun-with-face crescent-moon cloud-with-lightning-and-rain snowflake balloon party-popper confetti-ball wrapped-gift birthday-cake crown trophy gem-stone light-bulb books graduation-cap artist-palette musical-notes video-game camera-with-flash laptop robot unicorn dog-face cat-face panda butterfly tropical-fish t-rex sunflower cherry-blossom four-leaf-clover evergreen-tree cactus potted-plant herb fallen-leaf mushroom pizza hamburger doughnut strawberry hot-beverage soccer-ball basketball red-heart sparkling-heart thumbs-up clapping-hands megaphone bell alarm-clock calendar money-bag shopping-bags house globe-showing-americas airplane automobile ringed-planet microscope test-tube dna magic-wand ghost jack-o-lantern christmas-tree check-mark-button cross-mark warning collision dizzy hundred-points speech-balloon thought-balloon".split(" ");
  var ICONS = "heart star check-circle x-circle map-pin phone envelope-simple instagram-logo youtube-logo tiktok-logo facebook-logo globe calendar-blank clock shopping-cart tag gift lightning sun moon cloud leaf flower music-note camera play-circle microphone graduation-cap book-open lightbulb rocket trophy crown smiley thumbs-up chat-circle bell house car airplane coffee pizza paw-print game-controller code paint-brush medal fire sparkle quotes".split(" ");
  function addSvg(id, prem) {
    var u = ICO + id.replace(":", "/") + ".svg" + (/^ph:/.test(id) ? "?color=%23111827" : "");
    fabric.loadSVGFromURL(u, function (objs, opts) {
      if (!objs || !objs.length) return toast("Couldn't load that one. Try another.", 2500);
      var g = fabric.util.groupSVGElements(objs, opts), k = M() * .26 / Math.max(g.width || 1, g.height || 1);
      g.set({ scaleX: k, scaleY: k, nm: id.split(":")[1].replace(/-(fill|bold)$/, "").replace(/-/g, " ") }); if (prem) { g.prem = true; if (!wmPlus()) toast("✨ Maker 3.0 sticker: it has a watermark until you get Maker 3.0.", 3000) } put(g); changed();
    }, null, { crossOrigin: "anonymous" });
  }
  var STOPW = /^(a|an|the|of|and|or|for|to|in|on|with|my|is|at|by)$/i;
  function icoBtn(n) { var p = /^fluent-emoji:/.test(n); return '<button data-svg="' + esc(n) + '"' + (p ? ' data-prem="1" class="tplus"' : '') + ' title="' + esc(n.split(":")[1]) + '">' + (p ? '<i class="pbadge pb2">✨</i>' : '') + '<img loading="lazy" src="' + ICO + n.replace(":", "/") + '.svg" alt=""></button>' }
  function icoFind(q, all) { return fetch(ICO + "search?limit=" + (all ? 48 : 64) + (all ? "" : "&prefixes=fluent-emoji-flat,ph,fluent-emoji,noto,material-symbols,game-icons,twemoji,streamline-emojis,openmoji,mdi,tabler,lucide") + "&query=" + encodeURIComponent(q)).then(function (r) { return r.json() }).then(function (j) { return (j.icons || []).filter(function (n) { return !/^ph:/.test(n) || /-fill$/.test(n) }) }).catch(function () { return [] }) }
  function picFind(q) { return window.WebPics ? WebPics.commons(q, 18).catch(function () { return [] }) : Promise.resolve([]) }   // free files from Wikimedia Commons (websearch.js)
  function webErr(name, e) { return window.WebPics ? WebPics.errText(name, e) : "Web search needs the internet." }
  function credOf(x) { return x ? { source: x.source, by: x.by || "", lic: x.lic || "", url: x.url || "", title: x.title || "" } : null }
  function lev(a, b) { if (a === b) return 0; var m = a.length, n = b.length; if (!m || !n) return m || n; var r = []; for (var j = 0; j <= n; j++) r[j] = j; for (var i = 1; i <= m; i++) { var p = r[0]; r[0] = i; for (j = 1; j <= n; j++) { var t = r[j]; r[j] = Math.min(r[j] + 1, r[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t } } return r[n] }
  var FIXC = {};
  async function fuzzyFix(q) {   // closest real words for a misspelled search (Datamuse, free, no key)
    q = (q || "").trim().toLowerCase(); if (!q) return ""; if (FIXC[q] != null) return FIXC[q];
    var go = function (w) { return fetch("https://api.datamuse.com/words?max=1&sp=" + encodeURIComponent(w)).then(function (r) { return r.json() }).then(function (j) { return j && j[0] && j[0].word || "" }).catch(function () { return "" }) };
    var all = await go(q); if (!all || all === q) { var ws = q.split(/\s+/); if (ws.length > 1) all = (await Promise.all(ws.map(function (w) { return w.length < 3 ? w : go(w).then(function (x) { return x || w }) }))).join(" ") }
    return (FIXC[q] = all && all !== q ? all : "");
  }
  window.mkFuzzy = fuzzyFix;
  var BRAND = [["Yathin AI", "../yathinai/yathinai_icon.png", "yathin ai yathinai yai"], ["Yathin AI+", "../yathinai/yathinai_icon_gold.png", "yathin ai plus ai+ yathinai+ yai+ gold"], ["Maker 2.0", "logos/maker2_logo.png", "maker maker2 maker 2 maker2.0"], ["Maker 3.0", "logos/maker3_logo.png?v=2", "maker maker3 maker 3 maker3.0 maker 2/3"], ["Maker", "maker_icon.png", "maker yathin maker"], ["Yathin Looops", "../looops_logo.png", "yathin looops loops yathin looops logo yathin apps"], ["Fridge Chef", "../fridgechef_icon.png", "fridge chef fridgechef"], ["Plant Doc", "../plantdoc_icon.png", "plant doc plantdoc"], ["ClassView", "../classview_icon.png", "classview class view"], ["Magic Cursor", "../magiccursor_logo.png", "magic cursor magiccursor"], ["Finko", "../finko/finko_icon.png", "finko"], ["Quiz Looop", "../quizlooop_icon.png", "quiz looop quizlooop"], ["Study Buddy", "../studybuddy/studybuddy_icon.png", "study buddy studybuddy"], ["TripReady", "../tripready/tripready_icon.png", "trip ready tripready"], ["What to Wear", "../whattowear/whattowear_icon_sq.png", "what to wear whattowear"], ["Shop n Code", "../shopncode/shopncode_icon.png", "shop n code shopncode"], ["SnapKit", "../snapkit/snapkit_icon.png", "snapkit snap kit"], ["TextLift", "../textlift/textlift_icon.png", "textlift text lift"], ["ScreenRead", "../screenread/screenread_icon_sq.png", "screenread screen read"]];
  function nrm(t) { return (t || "").toLowerCase().replace(/[^a-z0-9+]/g, "") }
  function brandFind(q) { var n = nrm(q), ws = q.toLowerCase().split(/[\s\/]+/).map(nrm).filter(function (w) { return w.length > 2 }); if (/^logos?$/.test(n) || n === "yathinlooopslogos") return BRAND; return BRAND.filter(function (b) { var k = b[2].split(" ").map(nrm).concat(nrm(b[0])), all = nrm(b[2] + b[0]); return k.some(function (x) { return x && (x === n || (n.length > 2 && x.indexOf(n) === 0)) }) || all.indexOf(n) >= 0 || ws.length && ws.every(function (w) { return all.indexOf(w) >= 0 }) || n.length > 3 && k.some(function (x) { return x.length > 3 && lev(x, n) <= (n.length > 6 ? 2 : 1) }) }) }
  async function elSearch() {
    var q = ($("elq").value || "").trim(), R = $("elr"); if (!q) { R.innerHTML = ""; return }
    var tok = elSearch.t = Math.random(); R.innerHTML = '<p class="muted" style="grid-column:1/-1;margin:0">Searching…</p>';
    var words = q.split(/\s+/).filter(function (w) { return w.length > 1 && !STOPW.test(w) });
    var W = window.WebPics, wrap = function (p) { return p.then(function (a) { return { a: a } }, function (e) { return { a: [], e: e } }) };
    var picsP = picFind(q), wikiP = W ? wrap(W.wiki(q, 6)) : Promise.resolve({ a: [] }), ovP = W ? wrap(W.openverse(q, 12)) : Promise.resolve({ a: [] }), ic = await icoFind(q), seen = {};
    if (ic.length < 12) { var more = await Promise.all([icoFind(q, true)].concat(words.length > 1 ? words.map(function (w) { return icoFind(w) }) : [])); more.forEach(function (m) { ic = ic.concat(m) }) }
    ic = ic.filter(function (n) { return seen[n] ? false : (seen[n] = 1) }).slice(0, 72);
    var pics = await picsP, wk = await wikiP, ov = await ovP, fixed = ""; if (tok !== elSearch.t) return;
    var wiki = wk.a, ovs = ov.a;
    if (ic.length < 8 && pics.length < 4) { var fx2 = await fuzzyFix(q); if (tok !== elSearch.t) return; if (fx2) { var r2 = await Promise.all([icoFind(fx2), icoFind(fx2, true), picFind(fx2)]); var more2 = r2[0].concat(r2[1]).filter(function (n) { return seen[n] ? false : (seen[n] = 1) }); if (more2.length || r2[2].length) { fixed = fx2; ic = more2.concat(ic).slice(0, 72); pics = r2[2].length ? r2[2] : pics } } }
    var br = brandFind(q.replace(/\blogos?\b/ig, '').trim() || 'logo');
    var H = (fixed ? '<p class="muted" style="grid-column:1/-1;margin:0 0 4px">Showing results for <b>' + esc(fixed) + '</b></p>' : '') + (br.length ? '<p class="muted" style="grid-column:1/-1;margin:0 0 2px;font-weight:700">Yathin Looops logos</p>' + br.map(function (x, i) { return '<button data-br="' + i + '" title="' + esc(x[0]) + '"><img loading="lazy" src="' + esc(x[1]) + '" alt=""></button>' }).join('') : '') + '<p class="muted" style="grid-column:1/-1;margin:0 0 2px;font-weight:700">Stickers & icons</p>' + (ic.length ? ic.map(icoBtn).join("") : '<p class="muted" style="grid-column:1/-1;margin:0">No icons for that. Try a shorter word.</p>');
    var sec = function (t, sub) { return '<p class="muted" style="grid-column:1/-1;margin:10px 0 2px;font-weight:700">' + t + ' <span style="font-weight:400">· ' + sub + '</span></p>' }, cred = function (x) { return window.WebPics ? WebPics.credit(x) : x.title }, none = '<p class="muted" style="grid-column:1/-1;margin:0;font-size:12px">No web results.</p>';
    var picBtn = function (k, x, i) { return '<button data-' + k + '="' + i + '" title="' + esc(cred(x)) + '"><img loading="lazy" src="' + esc(x.th || x.src) + '" alt="" style="object-fit:cover;width:100%;height:100%" onerror="this.parentNode.style.display=\'none\'"></button>' };
    H += sec("Wikipedia", "facts & pictures") + (wiki.length ? wiki.map(function (x, i) { return '<button data-wp="' + i + '" title="' + esc(cred(x) + " · tap to add") + '" style="grid-column:1/-1;aspect-ratio:auto;display:flex;gap:8px;align-items:flex-start;text-align:left;padding:6px;font-size:12px;place-items:initial">' + (x.th ? '<img loading="lazy" src="' + esc(x.th) + '" alt="" style="width:56px;height:56px;flex:none;border-radius:8px;object-fit:cover">' : '<span style="width:56px;height:56px;flex:none;display:grid;place-items:center;font-size:24px">📖</span>') + '<span style="min-width:0"><b style="display:block;font-size:13px">' + esc(x.title) + '</b><span class="muted" style="display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;line-height:1.3">' + esc(x.text || "") + '</span></span></button>' }).join("") : (wk.e ? '<p class="muted" style="grid-column:1/-1;margin:0;font-size:12px">' + esc(webErr("wiki", wk.e)) + '</p>' : none));
    H += sec("Pictures", "free from Wikimedia Commons") + (pics.length ? pics.map(function (x, i) { return picBtn("pic", x, i) }).join("") : none);
    H += sec("Photos", "openly licensed via Openverse") + (ovs.length ? ovs.map(function (x, i) { return picBtn("ov", x, i) }).join("") : (ov.e ? '<p class="muted" style="grid-column:1/-1;margin:0;font-size:12px">' + esc(webErr("openverse", ov.e)) + '</p>' : none));
    R.innerHTML = H;
    R.querySelectorAll("[data-svg]").forEach(function (b) { b.onclick = function () { addSvg(b.dataset.svg, !!b.dataset.prem) } });
    R.querySelectorAll("[data-br]").forEach(function (b) { b.onclick = function () { var x = br[+b.dataset.br]; addImg(x[1], x[0] + " logo") } });
    var addWeb = function (x) { if (!x) return; if (!x.src) { addText(x.text || x.title, { s: .035, font: "Poppins" }); return } addImg(x.src, x.title.slice(0, 40), credOf(x)); setTimeout(function () { if (x.lic && !/public domain|cc0|^pd/i.test(x.lic)) toast("Free to use with credit: " + (x.by || x.source) + " · " + x.lic, 4000); else if (x.source === "Wikipedia") toast("Picture from Wikipedia: " + x.title, 2500) }, 1300) };
    R.querySelectorAll("[data-pic]").forEach(function (b) { b.onclick = function () { addWeb(pics[+b.dataset.pic]) } });
    R.querySelectorAll("[data-ov]").forEach(function (b) { b.onclick = function () { addWeb(ovs[+b.dataset.ov]) } });
    R.querySelectorAll("[data-wp]").forEach(function (b) { b.onclick = function () { addWeb(wiki[+b.dataset.wp]) } });
  }
  function star(n, R, r, fill) { var p = []; for (var i = 0; i < n * 2; i++) { var a = Math.PI / n * i - Math.PI / 2, d = i % 2 ? r : R; p.push({ x: R + Math.cos(a) * d, y: R + Math.sin(a) * d }) } return new fabric.Polygon(p, { fill: fill, nm: "Star" }) }
  function poly(n, R, fill) { var p = []; for (var i = 0; i < n; i++) { var a = Math.PI * 2 / n * i - Math.PI / 2; p.push({ x: R + Math.cos(a) * R, y: R + Math.sin(a) * R }) } return new fabric.Polygon(p, { fill: fill, nm: "Shape" }) }
  var EMO = "😀 😂 😍 😎 🤩 😱 🥳 😴 👍 👏 🙌 💪 🔥 ✨ ⭐ 🌟 💯 ❤️ 💜 💙 💚 🎉 🎈 🎁 🎂 🍕 🍔 🍩 🍓 🍋 🍉 ☕ 🌈 ☀️ 🌙 ⛅ 🌸 🌻 🌴 🍀 🐶 🐱 🦄 🐼 🦋 🐠 ⚽ 🏀 🎮 🎨 🎵 📚 ✏️ 🚀 🪐 🌍 🏆 💡 📸 💰 🛍️ ✅ ❌ ⚠️ 📍 ➡️ ⬆️ 💬".split(" ");
  var TXS = [["Add a heading", { s: .09, weight: 800, font: "Montserrat" }], ["Add a subheading", { s: .055, weight: 700, font: "Poppins" }], ["Add a little body text", { s: .035, font: "Poppins" }]];
  var COMBOS = [["SALE", { font: "Anton", s: .16, color: "#ef4444", fx: "outline" }], ["Hello!", { font: "Pacifico", s: .12, color: "#8b5cf6", fx: "lift" }], ["NEON", { font: "Bebas Neue", s: .16, color: "#ec4899", fx: "neon" }], ["Glitch", { font: "Anton", s: .14, color: "#111111", fx: "glitch" }], ["Gradient", { font: "Montserrat", weight: 800, s: .11, fx: "gradient" }], ["Retro", { font: "Bebas Neue", s: .15, color: "#ef4444", fx: "splice" }], ["Thank you", { font: "Dancing Script", s: .11, color: "#be185d" }], ["Marker", { font: "Permanent Marker", s: .1, color: "#111827", fx: "highlight" }]];
  function addText(t, o) { var x = new fabric.Textbox(t, { width: Math.min(D.w * .8, Math.max(200, t.length * (o.s || .06) * D.h * .62)), fontSize: (o.s || .06) * Math.min(D.h, D.w * 1.2), fontFamily: o.font || "Poppins", fontWeight: o.weight || 400, fill: o.color || "#111111", textAlign: "center", nm: "Text" }); if (o.fx) applyFx(x, o.fx); put(x); fontsFix() }
  var UPS = []; try { UPS = JSON.parse(L.getItem("mk-ups") || "[]") } catch (e) { } if (!Array.isArray(UPS)) UPS = []; UPS = UPS.filter(function (u) { return typeof u === "string" && /^(data:image\/|https:\/\/)/.test(u) && !/["'<>\s]/.test(u) });
  var PH = { q: "", items: [] };
  function panel(p) {
    curP = p; document.querySelectorAll("#rail button").forEach(function (b) { b.classList.toggle("on", b.dataset.p === p) }); var P = $("panel"); P.classList.add("open"); var h = "";
    if (p === "tpl") { var rk = D ? D.w / D.h : 1, ord = TPL.map(function (t, i) { var z = SIZES[t.s]; return [Math.abs(Math.log(z[1] / z[2] / rk)), i] }).sort(function (x, y) { return x[0] - y[0] || x[1] - y[1] }); h = '<h4>Templates</h4><p class="muted" style="margin:0 0 10px">Best fits for this page size first.</p><div class="pg2">' + ord.map(function (o) { var i = o[1], t = TPL[i]; return '<button data-tp="' + i + '" title="' + esc(t.n) + (t.plus ? ' (Maker 3.0)' : '') + '"' + (t.plus ? ' class="tplus"' : '') + '>' + (t.plus ? '<i class="pbadge pb2">✨</i>' : '') + '<img data-ti="' + i + '" alt="" style="object-fit:contain;background:#f0f0f3"></button>' }).join("") + '</div>' }
    if (p === "el") h = '<h4>Elements</h4><div style="display:flex;gap:6px"><input class="inp" id="elq" placeholder="Search icons, stickers, pictures and logos" style="flex:1;min-width:0"><button class="btn" id="elgo" type="button" style="padding:8px 12px">🔍</button></div><div id="elr" class="pg ico" style="margin-top:8px"></div>' +
      '<h4>Shapes</h4><div class="pg">' + SHAPES.map(function (s, i) { return '<button data-sh="' + i + '" title="' + esc(s[2] || "Shape") + '">' + s[0] + '</button>' }).join("") + '</div>' +
      '<h4>Lines & arrows</h4><div class="pg ico">' + LINES.map(function (s, i) { return '<button data-ln="' + i + '" title="Line">' + s[0] + '</button>' }).join("") + ARROWS.map(function (n) { return '<button data-svg="ph:' + n + '-bold" title="Arrow"><img src="' + ICO + 'ph/' + n + '-bold.svg" alt=""></button>' }).join("") + '</div>' +
      '<h4>Stickers <span class="muted" style="text-transform:none;font-weight:500">✨ = Maker 3.0 (watermark until you get it)</span></h4><div class="pg ico">' + STK.map(function (n, i) { var pr = i % 3 === 2; return '<button data-svg="fluent-emoji-flat:' + n + '"' + (pr ? ' data-prem="1" class="tplus"' : '') + ' title="' + n.replace(/-/g, " ") + (pr ? " (Maker 3.0)" : "") + '">' + (pr ? '<i class="pbadge pb2">✨</i>' : '') + '<img loading="lazy" src="' + ICO + 'fluent-emoji-flat/' + n + '.svg" alt=""></button>' }).join("") + '</div>' +
      '<h4>Icons</h4><div class="pg ico">' + ICONS.map(function (n) { return '<button data-svg="ph:' + n + '-fill" title="' + n.replace(/-/g, " ") + '"><img loading="lazy" src="' + ICO + 'ph/' + n + '-fill.svg" alt=""></button>' }).join("") + '</div>' +
      '<h4>Emojis</h4><div class="pg" style="grid-template-columns:repeat(5,1fr)">' + EMO.map(function (e) { return '<button data-em="' + e + '" style="font-size:24px">' + e + '</button>' }).join("") + '</div>';
    if (p === "tx") h = '<h4>Text</h4>' + TXS.map(function (t, i) { return '<button class="tbtn" data-tx="' + i + '" style="font:' + (t[1].weight || 400) + ' ' + Math.round(t[1].s * 260) + 'px ' + t[1].font + '">' + t[0] + '</button>' }).join("") + '<h4>Text styles</h4><div class="pg2">' + COMBOS.map(function (c, i) { return '<button data-cb="' + i + '" style="font-size:20px;font-family:\'' + c[1].font + '\';color:' + (c[1].color || "#8b5cf6") + ';aspect-ratio:auto;padding:14px 4px;' + (c[1].fx === "neon" ? "background:#111;text-shadow:0 0 10px " + c[1].color : c[1].fx === "highlight" ? "background:#fef9c3" : "") + '">' + c[0] + '</button>' }).join("") + '</div><p class="muted" style="margin-top:12px">Pick a text box, then use Effects in the top bar for shadow, outline, neon and more.</p>';
    if (p === "ph") h = '<h4>Free photos</h4><div style="display:flex;gap:6px"><input class="inp" id="phq" placeholder="Search photos" value="' + esc(PH.q) + '"><button class="btn" id="phgo" type="button" style="padding:8px 12px">Go</button></div><p class="muted" style="margin:6px 0 10px;font-size:12px">Searches Openverse, Wikimedia Commons and Wikipedia. Hover a photo for its credit and license, and check it before selling things with it.</p><div class="pg2" id="phg"></div>';
    if (p === "up") h = '<h4>Uploads</h4><button class="btn" id="upb" type="button" style="width:100%">⬆️ Upload a picture</button><p class="muted" style="font-size:12px">Pictures stay on this device.</p><div class="pg2" id="upg">' + UPS.map(function (u, i) { return '<button data-up="' + i + '"><img src="' + u + '" alt=""></button>' }).join("") + '</div>';
    if (p === "bg") h = '<h4>Color</h4><div class="sw">' + PALETTE.map(function (c) { return '<button data-bc="' + c + '" style="background:' + c + '"></button>' }).join("") + '<input type="color" id="bcc" value="#ffffff" style="width:30px;height:30px;border:0;padding:0"></div><button class="btn" id="bce" type="button" style="width:100%;margin-top:8px">🎯 Pick from your screen ✨</button><h4>Gradients</h4><div class="pg" style="grid-template-columns:repeat(5,1fr)">' + GRADS.map(function (g, i) { return '<button data-bg="' + i + '" style="background:linear-gradient(135deg,' + g[0] + ',' + g[1] + ')"></button>' }).join("") + '</div><h4>Photo background</h4><p class="muted" style="margin:0 0 8px">Pick a photo in Photos or Uploads, then press "Set as background" in the top bar.</p>';
    if (p === "ai") h = '<h4>🪄 Magic Design</h4><textarea class="inp" id="aiq" placeholder="Describe your design, e.g. a poster for a robotics club meeting on Friday"></textarea><button class="btn" id="aid" type="button" style="width:100%;margin-top:8px">Design it for this page</button>' +
      '<h4>🖼️ AI image</h4><textarea class="inp" id="aiiq" placeholder="e.g. a cute cartoon rocket, sticker style"></textarea><div style="display:flex;gap:6px;margin-top:8px"><select class="inp" id="aist" style="flex:1"><option value="">Any style</option><option>flat sticker, white background</option><option>3D render</option><option>watercolor painting</option><option>photo, realistic</option><option>pixel art</option><option>anime</option><option>line art icon</option></select></div><button class="btn" id="aii" type="button" style="width:100%;margin-top:8px">Make image</button>' +
      '<h4>✍️ Magic Write</h4><input class="inp" id="aiwq" placeholder="e.g. a catchy headline for a bake sale"><button class="btn" id="aiw" type="button" style="width:100%;margin-top:8px">Write it</button>' +
      '<p class="muted" id="ais" style="margin-top:10px"></p><p class="muted" style="font-size:12px">Uses Yathin AI, AI+ or your Gemini key (switch at the top). Yathin AI images need a Yathin AI sign-in.</p>';
    if (p === "pa") h = '<h4>🎬 Page animations</h4><input class="inp" id="paq" placeholder="Search ' + MK.PG.length + ' page animations"><p class="muted" style="margin:6px 0 8px;font-size:12px">Tap one to try it on this page. ✨ = Maker 3.0 (watermark until you get it).</p><div class="pg2" id="pag">' + MK.PG.map(function (x, i) { return '<button data-pa="' + i + '" class="pab' + (x[5] ? ' tplus' : '') + '" style="aspect-ratio:auto;padding:12px 6px;font-weight:700;font-size:13px;position:relative">' + (x[5] ? '<i class="pbadge pb2">✨</i>' : '') + '<span class="paic">🎬</span><br>' + esc(x[0]) + '</button>' }).join("") + '</div>';
    if (p === "ly") h = '<h4>Layers</h4><p class="muted" style="margin:0 0 8px">Top of the list is in front. Drag to reorder.</p><div id="lyl"></div>';
    P.innerHTML = h; wire(p); if (p === "tpl") lazy(P);
  }
  function wire(p) {
    var P = $("panel"), q = function (s) { return P.querySelectorAll(s) };
    q("[data-tp]").forEach(function (b) { b.onclick = async function () { if (!plusOK(TPL[+b.dataset.tp])) return; if (cv.getObjects().length > 1 && !confirm("Replace this page with the template?")) return; MUTE++; cv.clear(); await buildSpec(TPL[+b.dataset.tp], D.w, D.h); MUTE--; cv.requestRenderAll(); changed(); fontsFix() } });
    q("[data-sh]").forEach(function (b) { b.onclick = function () { put(SHAPES[+b.dataset.sh][1]()) } });
    q("[data-ln]").forEach(function (b) { b.onclick = function () { put(LINES[+b.dataset.ln][1]()) } });
    q("[data-svg]").forEach(function (b) { b.onclick = function () { addSvg(b.dataset.svg, !!b.dataset.prem) } });
    if ($("elgo")) { $("elgo").onclick = elSearch; $("elq").onkeydown = function (ev) { if (ev.key === "Enter") elSearch() } }
    q("[data-em]").forEach(function (b) { b.onclick = function () { put(new fabric.Text(b.dataset.em, { fontSize: M() * .16, nm: "Sticker" })) } });
    q("[data-tx]").forEach(function (b) { b.onclick = function () { var t = TXS[+b.dataset.tx]; addText(t[0], t[1]) } });
    q("[data-cb]").forEach(function (b) { b.onclick = function () { var c = COMBOS[+b.dataset.cb]; addText(c[0], c[1]) } });
    q("[data-bc]").forEach(function (b) { b.onclick = function () { setBg(b.dataset.bc) } });
    q("[data-bg]").forEach(function (b) { b.onclick = function () { var g = GRADS[+b.dataset.bg]; setBgGrad(g[0], g[1], 135) } });
    if ($("bcc")) $("bcc").oninput = function () { setBg($("bcc").value) };
    if ($("bce")) $("bce").onclick = function () { if (!wmPlus()) { if (window.mk3) mk3.open("Pick any color on your screen for your background with Maker 3.0."); return } if (!window.EyeDropper) return toast("Color picking from the screen works in Chrome or Edge on a computer.", 3500); new EyeDropper().open().then(function (r) { setBg(r.sRGBHex); toast("Background set to " + r.sRGBHex, 2000) }).catch(function () { }) };
    if (p === "pa") { var paf = function () { var v = ($("paq").value || "").trim().toLowerCase(); q("[data-pa]").forEach(function (b) { var nm = MK.PG[+b.dataset.pa][0].toLowerCase(); b.style.display = !v || nm.indexOf(v) >= 0 || nm.split(" ").some(function (w) { return w.length > 2 && lev(w, v) <= (v.length > 5 ? 2 : 1) }) ? "" : "none" }) }; $("paq").oninput = paf; q("[data-pa]").forEach(function (b) { b.onclick = function () { applyPage(+b.dataset.pa) } }) }
    if (p === "ph") { $("phgo").onclick = function () { photos($("phq").value) }; $("phq").onkeydown = function (e) { if (e.key === "Enter") photos($("phq").value) }; photosRender(); if (!PH.items.length) photos("") }
    if (p === "up") { $("upb").onclick = function () { $("file").click() }; q("[data-up]").forEach(function (b) { b.onclick = function () { addImg(UPS[+b.dataset.up]) } }) }
    if (p === "ai") { $("aid").onclick = magicDesign; $("aii").onclick = aiImage; $("aiw").onclick = magicWrite }
    if (p === "ly") layersRender();
  }
  async function photos(qs) {
    PH.q = qs = (qs || "").trim(); var g = $("phg"); if (g) g.innerHTML = '<p class="muted">Loading…</p>';
    var items = [], tok = photos.t = Math.random(); PH.msg = "";
    var find = async function (q) {
      if (!window.WebPics) return [];
      var r = await Promise.all([WebPics.openverse(q, 20).catch(function (e) { PH.err = e; return [] }), WebPics.commons(q, 20).catch(function () { return [] }), WebPics.wiki(q, 8).then(function (a) { return a.filter(function (x) { return x.src }) }).catch(function () { return [] })]), out = [];
      for (var i = 0; i < 20; i++) [r[2], r[1], r[0]].forEach(function (a) { if (a[i]) out.push(a[i]) });   // mix the sources
      return out.map(function (x) { return { th: x.th || x.src, src: x.src, by: x.by || "", c: x } });
    };
    if (qs) { PH.err = null; items = await find(qs); if (tok !== photos.t) return; if (items.length < 3) { var fq = await fuzzyFix(qs); if (fq) { var it3 = await find(fq); if (it3.length > items.length) { items = it3; toast("Showing photos for \"" + fq + "\"", 2200) } } } if (!items.length) PH.msg = "No web results for \"" + qs + "\". Try another word." + (PH.err ? " (" + webErr("openverse", PH.err) + ")" : "") }
    else { var seed = "m" + Math.floor(Math.random() * 1e4); for (var i = 0; i < 16; i++) items.push({ th: "https://picsum.photos/seed/" + encodeURIComponent(seed + i) + "/300/300", src: "https://picsum.photos/seed/" + encodeURIComponent(seed + i) + "/1200/1200", by: "Picsum (Unsplash)" }) }
    if (tok !== photos.t) return; PH.items = items; photosRender();
  }
  function photosRender() { var g = $("phg"); if (!g) return; if (!PH.items.length && PH.msg) { g.innerHTML = '<p class="muted" style="grid-column:1/-1">' + esc(PH.msg) + '</p>'; return } g.innerHTML = PH.items.map(function (x, i) { return '<button data-ph="' + i + '" title="' + esc(x.c && window.WebPics ? WebPics.credit(x.c) : x.by ? "Photo by " + x.by : "Photo") + '"><img src="' + esc(x.th) + '" alt="" loading="lazy" crossorigin="anonymous" onerror="this.parentNode.style.display=\'none\'"></button>' }).join(""); g.querySelectorAll("[data-ph]").forEach(function (b) { b.onclick = function () { var x = PH.items[+b.dataset.ph]; addImg(x.src, x.c ? x.c.title.slice(0, 40) : "", credOf(x.c)) } }) }
  function addImg(url, nm, credit) {
    toast("Adding picture…", 1200);
    fabric.Image.fromURL(url, function (img) { if (!img || !img.width) return toast("Couldn't load that picture."); var s = Math.min(D.w * .6 / img.width, D.h * .6 / img.height); img.set({ scaleX: s, scaleY: s, nm: nm || "Photo" }); if (credit) img.credit = credit; put(img) }, { crossOrigin: "anonymous" });
  }
  $("file").onchange = function () {
    [].slice.call($("file").files).forEach(function (f) {
      var rd = new FileReader(); rd.onload = function () { var im = new Image(); im.onload = function () { var k = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = im.width * k; c.height = im.height * k; c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); var u = c.toDataURL(f.type === "image/png" ? "image/png" : "image/jpeg", .85); UPS.unshift(u); UPS = UPS.slice(0, 12); try { L.setItem("mk-ups", JSON.stringify(UPS)) } catch (e) { UPS = UPS.slice(0, 4); try { L.setItem("mk-ups", JSON.stringify(UPS)) } catch (e2) { } } addImg(u, "Upload"); if (curP === "up") panel("up") }; im.src = rd.result }; rd.readAsDataURL(f);
    }); $("file").value = "";
  };

  /* layers */
  var dragI = -1;
  function oname(o) { return o.isBg ? "Background" : o.type === "textbox" || o.type === "i-text" ? "“" + String(o.text || "").slice(0, 18) + "”" : o.type === "text" ? "Sticker " + o.text : o.nm || o.type }
  function layersRender() {
    var box = $("lyl"); if (!box || curP !== "ly") return; var objs = cv.getObjects(), act = cv.getActiveObjects();
    box.innerHTML = objs.map(function (o, i) { return { o: o, i: i } }).reverse().map(function (x) { var o = x.o; return '<div class="tbtn" draggable="' + (!o.isBg) + '" data-li="' + x.i + '" style="display:flex;align-items:center;gap:8px;padding:8px 10px;' + (act.indexOf(o) >= 0 ? "border-color:#8b5cf6;background:#f5f3ff" : "") + (o.visible === false ? ";opacity:.45" : "") + '"><span style="flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:13px">' + (o.isBg ? "🖼️ " : "⠿ ") + esc(oname(o)) + '</span>' + (o.isBg ? "" : '<button data-a="up" title="Forward" style="border:0;background:none;cursor:pointer">▲</button><button data-a="dn" title="Backward" style="border:0;background:none;cursor:pointer">▼</button><button data-a="vis" title="Show/hide" style="border:0;background:none;cursor:pointer">' + (o.visible === false ? "🙈" : "👁️") + '</button><button data-a="lock" title="Lock" style="border:0;background:none;cursor:pointer">' + (o.locked ? "🔒" : "🔓") + '</button>') + '</div>' }).join("");
    box.querySelectorAll("[data-li]").forEach(function (row) {
      var o = objs[+row.dataset.li];
      row.onclick = function (e) { var a = e.target.dataset && e.target.dataset.a; if (o.isBg) return; if (a === "up") { if (cv.getObjects().indexOf(o) < cv.getObjects().length - 1) o.bringForward() } else if (a === "dn") { if (cv.getObjects().indexOf(o) > 1) o.sendBackwards() } else if (a === "vis") { o.visible = o.visible === false; if (!o.visible) cv.discardActiveObject() } else if (a === "lock") lock(o, !o.locked); else { if (o.visible !== false) cv.setActiveObject(o) } cv.requestRenderAll(); changed(); layersRender(); ctxRender() };
      row.ondragstart = function () { dragI = +row.dataset.li }; row.ondragover = function (e) { e.preventDefault() };
      row.ondrop = function (e) { e.preventDefault(); var to = +row.dataset.li; if (dragI < 1 || to < 1 || dragI === to) return; var mo = cv.getObjects()[dragI]; cv.moveTo(mo, to); cv.requestRenderAll(); changed(); layersRender() };
    });
  }
  function lock(o, on) { o.locked = on; o.set({ lockMovementX: on, lockMovementY: on, lockScalingX: on, lockScalingY: on, lockRotation: on, hasControls: !on }) }

  /* ---------------- context toolbar ---------------- */
  var ANIMS = [["", "No animation"], ["fade", "Fade in"], ["rise", "Rise"], ["pop", "Pop"], ["slide", "Slide in"], ["drop", "Drop"], ["spin", "Spin"], ["bounce", "Bounce"], ["pulse", "Pulse"], ["wiggle", "Wiggle"], ["path", "Motion path (Shift + drag)"]];
  var MK = window.MKA || { EL: [], EMAP: {}, PG: [] };
  function sel() { return cv.getActiveObject() }
  function isText(o) { return o && (o.type === "textbox" || o.type === "i-text") }
  function hex(c) { return typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c : typeof c === "string" && /^#[0-9a-f]{3}$/i.test(c) ? "#" + c[1] + c[1] + c[2] + c[2] + c[3] + c[3] : "#111111" }
  function ctxRender() {
    var o = sel(), c = $("ctx");
    if (!o) { c.innerHTML = '<span class="lab">Page</span><button id="cbg" type="button">🌈 Background</button><button id="anp" type="button">🎬 Animate page</button><button id="play" type="button">▶ Play</button><span class="gap"></span><span class="lab">Tip: Ctrl+Z undo, Ctrl+D duplicate, Delete removes.</span>'; $("cbg").onclick = function () { panel("bg") }; $("anp").onclick = animPage; $("play").onclick = function () { play() }; return }
    var h = "";
    if (isText(o)) {
      h += '<select id="ff">' + FONTS.map(function (f) { return '<option' + (o.fontFamily === f ? " selected" : "") + ' style="font-family:\'' + f + '\'">' + f + '</option>' }).join("") + '</select>';
      h += '<input type="number" id="fz" min="6" max="1000" value="' + Math.round(o.fontSize * (o.scaleY || 1)) + '" style="width:70px" title="Size">';
      h += '<input type="color" id="fc" value="' + hex(o._base || o.fill) + '" title="Text color">';
      h += '<button id="fb" class="' + (o.fontWeight >= 700 || o.fontWeight === "bold" ? "on" : "") + '" title="Bold"><b>B</b></button><button id="fi" class="' + (o.fontStyle === "italic" ? "on" : "") + '" title="Italic"><i>I</i></button><button id="fu" class="' + (o.underline ? "on" : "") + '" title="Underline"><u>U</u></button>';
      h += '<button id="fa" title="Align">' + ({ left: "⬅", center: "↔", right: "➡", justify: "☰" }[o.textAlign] || "⬅") + '</button><button id="fcase" title="Upper case">Aa</button>';
      h += '<select id="fx" title="Effects">' + FX.map(function (f) { return '<option value="' + f[0] + '"' + ((o.fx || "none") === f[0] ? " selected" : "") + '>✨ ' + f[1] + '</option>' }).join("") + '</select>';
      h += '<span class="lab">Spacing</span><input type="number" id="fs" value="' + (o.charSpacing || 0) + '" step="20" style="width:64px">';
    } else if (o.type !== "image" && o.type !== "activeSelection" && o.type !== "group" && o.type !== "text") {
      h += '<span class="lab">Color</span><input type="color" id="sc" value="' + hex(o.fill) + '">';
      h += '<span class="lab">Border</span><input type="color" id="sbc" value="' + hex(o.stroke || "#111111") + '"><input type="number" id="sbw" min="0" max="200" value="' + (o.strokeWidth || 0) + '" style="width:56px">';
      if (o.type === "rect") h += '<span class="lab">Corners</span><input type="number" id="srx" min="0" max="2000" value="' + Math.round(o.rx || 0) + '" style="width:64px">';
    }
    if (o.type === "image") h += '<button id="rbg" title="Remove background (Maker 3.0)">✂️ Remove BG ✨</button>';
    if (o.type === "image") h += '<select id="ifl" title="Filter"><option value="">🎨 Filter: none</option><option value="gray">Black & white</option><option value="sepia">Sepia</option><option value="vintage">Vintage</option><option value="bright">Brighter</option><option value="contrast">More contrast</option><option value="blur">Blur</option><option value="invert">Invert</option></select><button id="ibg" type="button">Set as background</button><button id="ird" type="button">Round corners</button>';
    if (o.type !== "activeSelection") h += '<span class="lab">Shadow</span><button id="osh" class="' + (o.shadow && !o.fx ? "on" : "") + '" title="Drop shadow">◩</button>';
    h += '<span class="lab">Opacity</span><input type="range" id="op" min="5" max="100" value="' + Math.round((o.opacity == null ? 1 : o.opacity) * 100) + '" style="width:80px">';
    var opt = function (a, pr) { return '<option value="' + a[0] + '"' + ((o.anim || "") === a[0] ? " selected" : "") + '>' + (pr ? "✨ " : "🎬 ") + a[1] + '</option>' };
    h += '<select id="an" title="Animation">' + ANIMS.map(function (a) { return opt(a) }).join("") + '<optgroup label="More animations (free)">' + MK.EL.filter(function (a) { return !a[3] }).map(function (a) { return opt(a) }).join("") + '</optgroup><optgroup label="✨ Maker 3.0 animations">' + MK.EL.filter(function (a) { return a[3] }).map(function (a) { return opt(a, 1) }).join("") + '</optgroup></select>';
    h += '<button id="fw" title="Bring forward">⬆</button><button id="bw" title="Send backward">⬇</button><button id="fl" title="Flip">⇋</button><button id="al" title="Center on page">⊕</button><button id="dp" title="Duplicate">⧉</button><button id="lk" title="Lock">' + (o.locked ? "🔒" : "🔓") + '</button><button id="dl" title="Delete">🗑</button>';
    c.innerHTML = h;
    var on = function (id, ev, fn) { var e = $(id); if (e) e[ev] = fn };
    var all = function (fn) { (o.type === "activeSelection" ? o.getObjects() : [o]).forEach(fn); cv.requestRenderAll(); changed() };
    on("ff", "onchange", function () { var f = $("ff").value; (document.fonts ? document.fonts.load("40px '" + f + "'") : Promise.resolve()).then(function () { o.set("fontFamily", f); o.initDimensions(); cv.requestRenderAll(); changed() }) });
    on("fz", "onchange", function () { o.set({ fontSize: Math.max(6, +$("fz").value || 40) / (o.scaleY || 1) }); if (o.fx) applyFx(o, o.fx); cv.requestRenderAll(); changed() });
    on("fc", "oninput", function () { o._base = $("fc").value; if (o.fx) applyFx(o, o.fx); else o.set("fill", $("fc").value); cv.requestRenderAll() }); on("fc", "onchange", changed);
    on("fb", "onclick", function () { o.set("fontWeight", o.fontWeight >= 700 || o.fontWeight === "bold" ? 400 : 800); cv.requestRenderAll(); changed(); ctxRender() });
    on("fi", "onclick", function () { o.set("fontStyle", o.fontStyle === "italic" ? "normal" : "italic"); cv.requestRenderAll(); changed(); ctxRender() });
    on("fu", "onclick", function () { o.set("underline", !o.underline); cv.requestRenderAll(); changed(); ctxRender() });
    on("fa", "onclick", function () { var a = ["left", "center", "right", "justify"]; o.set("textAlign", a[(a.indexOf(o.textAlign) + 1) % 4]); cv.requestRenderAll(); changed(); ctxRender() });
    on("fcase", "onclick", function () { var t = o.text; o.set("text", t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[.!?]\s+|\n)([a-z])/g, function (m) { return m.toUpperCase() }) : t.toUpperCase()); cv.requestRenderAll(); changed() });
    on("fx", "onchange", function () { applyFx(o, $("fx").value); cv.requestRenderAll(); changed(); ctxRender() });
    on("fs", "onchange", function () { o.set("charSpacing", +$("fs").value || 0); cv.requestRenderAll(); changed() });
    on("sc", "oninput", function () { o.set("fill", $("sc").value); cv.requestRenderAll() }); on("sc", "onchange", changed);
    on("sbc", "oninput", function () { o.set({ stroke: $("sbc").value, strokeWidth: o.strokeWidth || 4 }); $("sbw").value = o.strokeWidth; cv.requestRenderAll() }); on("sbc", "onchange", changed);
    on("sbw", "onchange", function () { o.set({ strokeWidth: +$("sbw").value || 0, stroke: o.stroke || $("sbc").value }); cv.requestRenderAll(); changed() });
    on("srx", "onchange", function () { o.set({ rx: +$("srx").value || 0, ry: +$("srx").value || 0 }); cv.requestRenderAll(); changed() });
    on("rbg", "onclick", function () { removeBg(o) });
    on("ifl", "onchange", function () { var F = fabric.Image.filters, v = $("ifl").value, m = { gray: new F.Grayscale(), sepia: new F.Sepia(), vintage: new F.Vintage ? new F.Vintage() : new F.Sepia(), bright: new F.Brightness({ brightness: .15 }), contrast: new F.Contrast({ contrast: .25 }), blur: new F.Blur({ blur: .2 }), invert: new F.Invert() }; o.filters = v ? [m[v]] : []; try { o.applyFilters() } catch (e) { toast("This picture can't take filters.") } cv.requestRenderAll(); changed() });
    on("ibg", "onclick", function () { var src = o.getSrc ? o.getSrc() : o._element && o._element.src; cv.remove(o); setBgImage(src) });
    on("ird", "onclick", function () { var r = Math.min(o.width, o.height) * .08; o.clipPath = o.clipPath ? null : new fabric.Rect({ width: o.width, height: o.height, rx: r, ry: r, originX: "center", originY: "center" }); o.dirty = true; cv.requestRenderAll(); changed() });
    on("osh", "onclick", function () { all(function (x) { x.set("shadow", x.shadow ? null : new fabric.Shadow({ color: "rgba(0,0,0,.35)", blur: 30, offsetX: 0, offsetY: 14 })) }); ctxRender() });
    on("op", "oninput", function () { all(function (x) { x.set("opacity", +$("op").value / 100) }) });
    on("an", "onchange", function () { var v = $("an").value, pr = !!(MK.EMAP[v] && MK.EMAP[v][3]); all(function (x) { x.anim = v; x.premA = pr; delete x.adl }); changed(); if (pr && !wmPlus()) toast("✨ Maker 3.0 animation: it has a watermark until you get Maker 3.0.", 3000); if (v) play([o]) });
    on("fw", "onclick", function () { o.bringForward(); cv.requestRenderAll(); changed() });
    on("bw", "onclick", function () { if (cv.getObjects().indexOf(o) > 1) o.sendBackwards(); cv.requestRenderAll(); changed() });
    on("fl", "onclick", function () { o.set("flipX", !o.flipX); cv.requestRenderAll(); changed() });
    on("al", "onclick", function () { center(o); cv.requestRenderAll(); changed() });
    on("dp", "onclick", dup); on("lk", "onclick", function () { all(function (x) { lock(x, !x.locked) }); ctxRender() }); on("dl", "onclick", del);
  }
  cv.on("selection:created", function () { ctxRender(); layersRender() }); cv.on("selection:updated", function () { ctxRender(); layersRender() }); cv.on("selection:cleared", function () { ctxRender(); layersRender() });
  function dup() { var o = sel(); if (!o) return; o.clone(function (c) { cv.discardActiveObject(); c.set({ left: c.left + 30, top: c.top + 30, evented: true }); if (c.type === "activeSelection") { c.canvas = cv; c.forEachObject(function (x) { cv.add(x) }); c.setCoords() } else { c.fx = o.fx; c.anim = o.anim; c.nm = o.nm; c._base = o._base; cv.add(c) } cv.setActiveObject(c); cv.requestRenderAll(); changed() }, PROPS) }
  function del() { var a = cv.getActiveObjects(); if (!a.length) return; if (a.some(function (x) { return x.isEditing })) return; a.forEach(function (x) { if (!x.isBg) cv.remove(x) }); cv.discardActiveObject(); cv.requestRenderAll() }
  var CLIP = null;
  addEventListener("keydown", function (e) {
    if (!document.body.classList.contains("editing")) return; var t = e.target; if (/INPUT|TEXTAREA|SELECT/.test(t.tagName)) return; var o = sel(); if (o && o.isEditing) return;
    var k = e.key.toLowerCase(), m = e.ctrlKey || e.metaKey;
    if (m && k === "z") { e.preventDefault(); e.shiftKey ? $("redo").click() : $("undo").click() } else if (m && k === "y") { e.preventDefault(); $("redo").click() }
    else if (m && k === "d") { e.preventDefault(); dup() } else if (m && k === "c" && o) { o.clone(function (c) { CLIP = c }, PROPS) } else if (m && k === "v" && CLIP) { e.preventDefault(); CLIP.clone(function (c) { c.set({ left: c.left + 30, top: c.top + 30 }); if (c.type === "activeSelection") { c.canvas = cv; c.forEachObject(function (x) { cv.add(x) }) } else cv.add(c); cv.setActiveObject(c); cv.requestRenderAll(); changed() }, PROPS) }
    else if (m && k === "a") { e.preventDefault(); var all = cv.getObjects().filter(function (x) { return !x.isBg && x.visible !== false }); if (all.length) { cv.setActiveObject(new fabric.ActiveSelection(all, { canvas: cv })); cv.requestRenderAll() } }
    else if ((k === "delete" || k === "backspace") && o) { e.preventDefault(); del() }
    else if (o && /^arrow/.test(k)) { e.preventDefault(); var st = e.shiftKey ? 20 : 2; if (k === "arrowleft") o.left -= st; if (k === "arrowright") o.left += st; if (k === "arrowup") o.top -= st; if (k === "arrowdown") o.top += st; o.setCoords(); cv.requestRenderAll(); clearTimeout(svT); svT = setTimeout(changed, 400) }
  });

  var RBG = null;
  async function removeBg(o) {
    if (!wmPlus()) { if (window.mk3) mk3.open("Remove the background from any picture with Maker 3.0."); return }
    if (!o || o.type !== "image") return; var el = o.getElement(); toast("✂️ Removing the background… the first time takes a minute to load.", 60000);
    try {
      if (!RBG) RBG = import("https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.7.0/+esm");
      var lib = await RBG, c = document.createElement("canvas"), k = Math.min(1, 1600 / Math.max(el.naturalWidth || el.width, el.naturalHeight || el.height)); c.width = Math.round((el.naturalWidth || el.width) * k); c.height = Math.round((el.naturalHeight || el.height) * k); c.getContext("2d").drawImage(el, 0, 0, c.width, c.height);
      var blob = await new Promise(function (ok) { c.toBlob(ok, "image/png") }), out = await (lib.removeBackground || lib.default)(blob, { output: { format: "image/png" } });
      var url = await new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { ok(fr.result) }; fr.readAsDataURL(out) });
      var w = o.getScaledWidth(); o.setSrc(url, function () { o.scaleToWidth(w); o.setCoords(); cv.requestRenderAll(); changed(); toast("Background removed ✨", 2200) });
    } catch (e) { toast(/taint|insecure|security/i.test(String(e)) ? "This picture's site doesn't allow editing. Upload it instead and try again." : "Couldn't remove the background. Try another picture.", 4000) }
  }

  /* ---------------- animation ---------------- */
  var PLAYING = 0;
  function animPageOld() { var objs = cv.getObjects().filter(function (o) { return !o.isBg }); var pick = ANIMS[1 + Math.floor(Math.random() * 5)][0]; objs.forEach(function (o, i) { o.anim = o.anim || (isText(o) ? "rise" : pick) }); changed(); play(); toast("Every element got an animation. Change one in the top bar.") }
  function animPage() { panel("pa") }
  function pickEdge(o, corner) { var c = o.getCenterPoint(), x = c.x / D.w - .5, y = c.y / D.h - .5; if (corner) return (y < 0 ? "corner-t" : "corner-b") + (x < 0 ? "l" : "r"); return Math.abs(x) > Math.abs(y) ? (x < 0 ? "glide-l" : "glide-r") : (y < 0 ? "glide-d" : "glide-u") }
  function applyPage(i) {
    var P = MK.PG[i]; if (!P) return; var objs = cv.getObjects().filter(function (o) { return !o.isBg }); if (!objs.length) return toast("Add something to the page first.");
    var info = objs.map(function (o) { var c = o.getCenterPoint(); return { o: o, x: c.x, y: c.y, a: o.getScaledWidth() * o.getScaledHeight(), t: isText(o) ? 0 : 1, d: Math.hypot(c.x - D.w / 2, c.y - D.h / 2) } }), ord = P[3];
    var key = { top: function (q) { return q.y }, bottom: function (q) { return -q.y }, left: function (q) { return q.x }, right: function (q) { return -q.x }, center: function (q) { return q.d }, big: function (q) { return -q.a }, small: function (q) { return q.a }, text: function (q) { return q.t * 1e9 + q.y }, pics: function (q) { return (1 - q.t) * 1e9 + q.y }, random: function () { return Math.random() }, all: function () { return 0 } }[ord] || function (q) { return q.y };
    info.sort(function (p, q) { return key(p) - key(q) });
    info.forEach(function (q, k) { var o = q.o, a = isText(o) ? P[1] : P[2]; if (a === "edge") a = pickEdge(o); if (a === "corner") a = pickEdge(o, 1); o.anim = a; o.adl = ord === "all" ? 0 : k * P[4]; o.premA = !!P[5] });
    changed(); play(); if (P[5] && !wmPlus()) toast("✨ Maker 3.0 page animation: it has a watermark until you get Maker 3.0.", 3200); else toast("🎬 " + P[0] + " on this page. Change one element in the top bar.", 2600);
  }
  function ease(t) { return 1 - Math.pow(1 - t, 3) }
  function frame(o, b, a, p) {   // p = 0..1 progress for this object
    var e = ease(Math.min(1, Math.max(0, p))), H = D.h;
    o.set({ opacity: b.op, left: b.l, top: b.t, scaleX: b.sx, scaleY: b.sy, angle: b.a, skewX: b.kx || 0 }); if (a && MK.EMAP[a]) return MK.frame(o, b, MK.EMAP[a][2], p, D.w, D.h);
    if (a === "fade") o.opacity = b.op * e;
    if (a === "rise") { o.opacity = b.op * e; o.top = b.t + (1 - e) * H * .08 }
    if (a === "drop") { o.opacity = b.op * Math.min(1, p * 3); o.top = b.t - (1 - e) * H * .15 }
    if (a === "slide") { o.opacity = b.op * e; o.left = b.l - (1 - e) * D.w * .25 }
    if (a === "pop") { var s = p < 1 ? (e < .7 ? e / .7 * 1.12 : 1.12 - (e - .7) / .3 * .12) : 1; o.opacity = b.op * Math.min(1, p * 3); var cx = b.l + b.w / 2, cy = b.t + b.h / 2; o.scaleX = b.sx * s; o.scaleY = b.sy * s; o.left = cx - b.w * s / 2; o.top = cy - b.h * s / 2 }
    if (a === "spin") { o.opacity = b.op * e; o.angle = b.a - (1 - e) * 180 }
    if (a === "bounce") { o.opacity = b.op * Math.min(1, p * 4); var bb = p < 1 ? Math.abs(Math.cos(p * Math.PI * 2.5)) * (1 - p) : 0; o.top = b.t - bb * H * .12 }
    if (a === "pulse") { var s2 = 1 + Math.sin(p * Math.PI * 4) * .05 * (p < 1 ? 1 : 0); o.scaleX = b.sx * s2; o.scaleY = b.sy * s2 }
    if (a === "path" && o.mpath && o.mpath.length) { var mp = o.mpath, k = e * (mp.length - 1), i0 = Math.floor(k), i1 = Math.min(mp.length - 1, i0 + 1), f = k - i0; o.left = b.l + mp[i0][0] + (mp[i1][0] - mp[i0][0]) * f; o.top = b.t + mp[i0][1] + (mp[i1][1] - mp[i0][1]) * f; o.opacity = b.op }
    if (a === "wiggle") { o.angle = b.a + Math.sin(p * Math.PI * 6) * 8 * (1 - Math.min(1, p)) }
  }
  function play(only, dur, onDone, quiet) {
    if (PLAYING) return; var objs = cv.getObjects().filter(function (o) { return !o.isBg && o.anim && (!only || only.indexOf(o) >= 0) });
    if (!objs.length) { if (!quiet) toast("Pick an element and choose an animation first."); if (onDone) onDone(); return }
    PLAYING = 1; cv.discardActiveObject(); var base = objs.map(function (o) { return { op: o.opacity == null ? 1 : o.opacity, l: o.left, t: o.top, sx: o.scaleX, sy: o.scaleY, a: o.angle || 0, w: o.getScaledWidth(), h: o.getScaledHeight(), kx: o.skewX || 0 } });
    var dl = objs.map(function (o, i) { return o.adl != null ? o.adl : i * 250 }), longest = objs.reduce(function (m, o, i) { var sp = MK.EMAP[o.anim]; return Math.max(m, dl[i] + 900 * (sp ? (sp[2].m || 1) * (sp[2].keep ? 2.2 : 1) : 1) + 200) }, 0);
    var T = dur || Math.max(2200, 900 + objs.length * 300, longest), each = 900, t0 = performance.now();
    (function step(now) { var t = now - t0; objs.forEach(function (o, i) { frame(o, base[i], o.anim, (t - dl[i]) / each) }); cv.renderAll();
      if (t < T) requestAnimationFrame(step); else { objs.forEach(function (o, i) { frame(o, base[i], "", 1); o.setCoords() }); cv.renderAll(); PLAYING = 0; if (onDone) onDone() } })(t0);
  }
  async function video() {
    var objs = cv.getObjects().filter(function (o) { return !o.isBg && o.anim }); if (!objs.length) { toast("Add an animation first (pick an element, then 🎬 in the top bar, or Animate page).", 3500); return }
    if (!window.MediaRecorder || !cv.lowerCanvasEl.captureStream) return toast("This browser can't record video. Try Chrome or Edge.", 3500);
    var z0 = Z, k = Math.min(1, 1920 / Math.max(D.w, D.h)); setZ(k);
    var types = ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"], mt = types.find(function (t) { return MediaRecorder.isTypeSupported(t) }) || "video/webm";
    var st = cv.lowerCanvasEl.captureStream(30), rec = new MediaRecorder(st, { mimeType: mt, videoBitsPerSecond: 8e6 }), parts = [];
    rec.ondataavailable = function (e) { if (e.data && e.data.size) parts.push(e.data) };
    rec.onstop = function () { var ext = /mp4/.test(mt) ? "mp4" : "webm", b = new Blob(parts, { type: mt.split(";")[0] }); dl(URL.createObjectURL(b), ext); setZ(z0); toast("Video saved (" + ext.toUpperCase() + ").") };
    toast("Recording your animation…", 6000); rec.start(); var T = Math.max(2200, 900 + objs.length * 300, objs.reduce(function (m, o, i) { var sp = MK.EMAP[o.anim]; return Math.max(m, (o.adl != null ? o.adl : i * 250) + 900 * (sp ? (sp[2].m || 1) * (sp[2].keep ? 2.2 : 1) : 1)) }, 0)) + 1200;
    setTimeout(function () { play(null, T - 1000, function () { setTimeout(function () { rec.stop() }, 900) }) }, 150);
  }

  /* ---------------- download ---------------- */
  function fname() { return ($("dname").value || "design").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").toLowerCase() || "design" }
  function dl(url, ext) { var a = document.createElement("a"); a.href = url; a.download = fname() + "." + ext; document.body.appendChild(a); a.click(); a.remove() }
  function exportURL(fmt, mult) { cv.discardActiveObject(); cv.renderAll(); return cv.toDataURL({ format: fmt, quality: .92, multiplier: (mult || 1) / Z }) }
  $("dlb").onclick = function (e) { e.stopPropagation(); var m = $("dlm"); m.style.display = m.style.display === "block" ? "none" : "block"; if (!m.querySelector("[data-f=video]")) { var b = document.createElement("button"); b.dataset.f = "video"; b.textContent = "🎬 Video (animations)"; m.appendChild(b); b.onclick = mItem } };
  document.addEventListener("click", function () { $("dlm").style.display = "none" });
  function mItem(e) {
    var f = e.currentTarget.dataset.f; $("dlm").style.display = "none";
    try {
      if (f === "png") dl(exportURL("png"), "png"); if (f === "png2") dl(exportURL("png", 2), "png"); if (f === "jpg") dl(exportURL("jpeg"), "jpg");
      if (f === "print") { var u = exportURL("png"), w = window.open(""); if (!w) return toast("Allow pop-ups to print."); w.document.write('<title>' + esc($("dname").value) + '</title><style>@page{margin:0}body{margin:0;display:flex;align-items:center;justify-content:center;min-height:100vh}img{max-width:100%;max-height:100vh}</style><img src="' + u + '" onload="setTimeout(function(){print()},300)">'); w.document.close() }
      if (f === "video") video();
    } catch (err) { toast("One picture blocks saving (its site doesn't allow it). Remove it and try again.", 4000) }
    save();
  }
  $("dlm").querySelectorAll("button").forEach(function (b) { b.onclick = mItem });
  $("pres").onclick = present;
  $("resize").onclick = function () {
    var s = prompt("New size as width x height, e.g. 1080x1920 (elements stretch to fit):", D.w + "x" + D.h); var m = /(\d+)\s*[x×*,]\s*(\d+)/.exec(s || ""); if (!m) return;
    var w = Math.max(100, Math.min(5000, +m[1])), h = Math.max(100, Math.min(5000, +m[2])), kx = w / D.w, ky = h / D.h, k = Math.min(kx, ky);
    cv.getObjects().forEach(function (o) { if (o.isBg) { if (o.type === "rect") o.set({ width: w, height: h }); else { var s2 = Math.max(w / o.width, h / o.height); o.set({ scaleX: s2, scaleY: s2, left: (w - o.width * s2) / 2, top: (h - o.height * s2) / 2 }) } if (o.fill && o.fill.type === "linear") o.set("fill", grad(o.fill.colorStops[0].color, o.fill.colorStops[1].color, 135, w, h)); return }
      o.set({ left: o.left * kx + (o.getScaledWidth() * (kx - k)) / 2, top: o.top * ky + (o.getScaledHeight() * (ky - k)) / 2, scaleX: o.scaleX * k, scaleY: o.scaleY * k }); o.setCoords() });
    D.w = w; D.h = h; $("dsize").textContent = w + " × " + h; fit(); changed();
  };

  /* ---------------- AI ---------------- */
  function getKey() { try { return (window.yaKey && yaKey.get()) || L.getItem("ya-gemini-key") || "" } catch (e) { return "" } }
  function needKey() { if (getKey().length >= 20) return false; if (window.yaiBrain) { if (confirm("No Gemini key yet. Use Yathin AI instead? It's free and needs no key.\n\nPress Cancel to paste a Gemini key.")) { yaiBrain.set("yathin", true); try { if (!L.getItem("ya-gemini-key")) L.setItem("ya-gemini-key", "yathin-ai-brain-no-key-needed") } catch (e) { } return false } } var b = $("ya-key-btn"); if (b) b.click(); return getKey().length < 20 }
  function yathin() { return window.yaiBrain && yaiBrain.engine() === "yathin" }
  window.mkMaker = {
    redraw: function () { try { cv.requestRenderAll() } catch (e) { } },
    gem: function (p, j, m) { return gem(p, j, m) }, toast: function (t, ms) { toast(t, ms) }, gate: function (fn) { return gate(fn) }, design: function () { return D ? { name: $("dname").value || D.name, w: D.w, h: D.h, n: D.pages.length } : null },
    pages: async function () {
      save(); var out = [];
      for (var i = 0; i < D.pages.length; i++) {
        var k = Math.min(1, 1600 / D.w), el = document.createElement("canvas"), sc = new fabric.StaticCanvas(el, { width: Math.round(D.w * k), height: Math.round(D.h * k), enableRetinaScaling: false }); sc.setZoom(k); sc.on("after:render", watermark);
        await new Promise(function (ok) { sc.loadFromJSON(D.pages[i] || "{}", ok) }); sc.renderAll(); var u = ""; try { u = sc.toDataURL({ format: "jpeg", quality: .82 }) } catch (e) { } sc.dispose(); if (u) out.push(u);
      }
      return out;
    }
  };
  async function gem(prompt, json, max) {
    var body = { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: max || 3000, thinkingConfig: { thinkingLevel: "minimal" } } }; if (json) body.generationConfig.responseMimeType = "application/json";
    var last = "";
    for (var m of ["gemini-flash-latest", "gemini-flash-lite-latest"]) {
      var r; try { r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + m + ":generateContent?key=" + encodeURIComponent(getKey()), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) } catch (e) { throw new Error(navigator.onLine === false ? "you're offline. Connect to the internet and try again." : "couldn't reach the AI. Check your internet and try again.") }
      var j = await r.json().catch(function () { return {} }); if (r.ok) { var c = ((j.candidates || [])[0] || {}).content; var t = c && c.parts ? c.parts.map(function (p) { return p.text || "" }).join("") : ""; if (t) return t }
      last = (j.error && j.error.message) || ("Error " + r.status); if (r.status === 429 || r.status === 403) break;
    } throw new Error(last || "The AI is busy. Try again.");
  }
  function pj(t) { t = String(t || "").replace(/```(json)?/g, ""); var a = t.indexOf("{"), b = t.lastIndexOf("}"); try { return JSON.parse(t.slice(a, b + 1)) } catch (e) { return null } }
  function aiStat(t) { var e = document.body.classList.contains("editing") ? $("ais") : $("mst"); if (e) e.textContent = t }
  var DESIGN_PROMPT = function (q, W, H) { return "You are a top graphic designer. Design a " + W + "x" + H + " px graphic for: " + q + ". Reply ONLY with JSON: {\"bg\":[\"#hex\",\"#hex\",angle],\"el\":[...]} . Elements (drawn in order, later = in front), coordinates are FRACTIONS 0-1 of the page (x,y = top-left): " +
    "text {\"t\":\"text\",\"x\":,\"y\":,\"w\":width fraction,\"s\":font size as fraction of page HEIGHT (headline .08-.18, body .03-.05),\"text\":\"\",\"font\":one of " + FONTS.slice(0, 13).join("|") + ",\"weight\":400|700|800,\"color\":\"#hex\",\"align\":\"left|center\",\"fx\":\"|shadow|lift|outline|neon|splice|gradient|highlight\",\"anim\":\"|fade|rise|pop|slide|drop\"}; " +
    "rect {\"t\":\"rect\",\"x\":,\"y\":,\"w\":,\"h\":,\"fill\":\"#hex\",\"r\":corner fraction,\"op\":opacity}; circle {\"t\":\"circle\",\"x\":,\"y\":,\"r\":radius fraction,\"fill\":,\"op\":}; emoji sticker {\"t\":\"emoji\",\"x\":,\"y\":,\"s\":size fraction,\"text\":\"one emoji\"}; photo {\"t\":\"photo\",\"x\":,\"y\":,\"w\":,\"h\":,\"q\":\"2-3 word photo topic\",\"r\":corner fraction}. " +
    "Use 5-10 elements, strong contrast, a clear headline, real specific text (no lorem ipsum), keep everything inside the page, don't overlap text with text. Kid-safe." };
  async function magicDesign(qs, sizeIdx) {
    var q = typeof qs === "string" ? qs : ($("aiq") && $("aiq").value.trim()); q = String(q || "").slice(0, 1000); if (!q) return aiStat("Describe your design first."); if (needKey()) return;
    aiStat("Designing… 🪄"); var b = $("aid"); if (b) b.disabled = true;
    try {
      var W = D ? D.w : SIZES[sizeIdx][1], H = D ? D.h : SIZES[sizeIdx][2];
      var sp = pj(await gem(DESIGN_PROMPT(q, W, H), true, 3000)); if (!sp || !sp.el) sp = pj(await gem(DESIGN_PROMPT(q, W, H), true, 3000)); if (!sp || !sp.el) throw new Error("The AI's design wasn't readable. Try again.");
      if (!document.body.classList.contains("editing")) { var s = SIZES[sizeIdx]; await newDesign(q.slice(0, 40), s[1], s[2], sp) }
      else { MUTE++; cv.clear(); await buildSpec(sp, D.w, D.h); MUTE--; cv.requestRenderAll(); changed(); fontsFix() }
      aiStat("Done! Click anything to change it."); return true;
    } catch (e) { aiStat("Couldn't design: " + e.message); return false } finally { if (b) b.disabled = false }
  }
  $("mgo").onclick = async function () { var q = $("mq").value.trim().slice(0, 1000); if (!q) { $("mst").textContent = "Describe your design first."; return } if (!loggedIn()) { gate(function () { })(); return } if (needKey()) return; $("mgo").disabled = true; $("mst").textContent = "Designing… 🪄"; D = null; var ok = await magicDesign(q, +$("msz").value); $("mgo").disabled = false; if (ok) $("mst").textContent = "" };
  function sessTok() { try { var s = JSON.parse(L.getItem("yai2-sess") || "null"); return s && s.u === L.getItem("yai-user") && s.x > Date.now() ? s.t : undefined } catch (e) { } }
  async function aiImage() {
    var q = ($("aiiq").value || "").trim(); if (!q) return aiStat("Describe the image first."); if (needKey()) return;
    var st = $("aist").value, full = q + (st ? ", " + st : ""); aiStat("Making your image… 🎨 (about 10-20 seconds)"); $("aii").disabled = true;
    try {
      var url = "";
      if (yathin()) {
        var pl = false; try { var c = JSON.parse(L.getItem("yai-plus-st") || "null"); pl = !!(c && c.s && c.s.plus) } catch (e) { }
        var r = await fetch("https://yathin-ai.yathinlooops.workers.dev", { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ v: 2, mode: "image", messages: [{ role: "user", content: "Make this image (no follow-up questions): " + full }], auth: sessTok(), signedIn: !!sessTok() || !!(L.getItem("yai-user") && L.getItem("yai-user") !== "guest"), plus: pl }) });
        var tx = await r.text(); if (!r.ok) { var je = {}; try { je = JSON.parse(tx) } catch (e) { } if (je.error === "login_required") { if (window.mk3) mk3.signIn(); throw new Error("Sign in with Google first, or switch to your Gemini key.") }; if (je.error === "img_limit") throw new Error("You've reached today's picture limit."); throw new Error(je.message || je.error || ("Error " + r.status)) }
        var mm = /"image":"(data:image[^"]+)"/.exec(tx); if (!mm) { var a = /"content":"([^"]*)"/.exec(tx); throw new Error(a ? a[1] : "No picture came back. Try different words.") } url = mm[1];
      } else {
        var r2 = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent?key=" + encodeURIComponent(getKey()), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Create an image: " + full }] }], generationConfig: { responseModalities: ["IMAGE", "TEXT"] } }) });
        var j2 = await r2.json().catch(function () { return {} }); if (!r2.ok) throw new Error((j2.error && j2.error.message) || ("Error " + r2.status));
        var parts = (((j2.candidates || [])[0] || {}).content || {}).parts || [], ip = parts.find(function (p) { return p.inlineData || p.inline_data }); if (!ip) throw new Error("No picture came back. Try different words."); var d = ip.inlineData || ip.inline_data; url = "data:" + (d.mimeType || d.mime_type || "image/png") + ";base64," + d.data;
      }
      UPS.unshift(url); UPS = UPS.slice(0, 12); try { L.setItem("mk-ups", JSON.stringify(UPS)) } catch (e) { UPS = UPS.slice(0, 3); try { L.setItem("mk-ups", JSON.stringify(UPS)) } catch (e2) { } }
      addImg(url, "AI image"); aiStat("Added! It's also saved in Uploads.");
    } catch (e) { aiStat("Couldn't make it: " + e.message) } finally { $("aii").disabled = false }
  }
  async function magicWrite() {
    var q = ($("aiwq").value || "").trim(); if (!q) return aiStat("Say what to write first."); if (needKey()) return; aiStat("Writing… ✍️"); $("aiw").disabled = true;
    try { var t = (await gem("Write this for a graphic design, short and punchy, plain text only, no quotes, no markdown, max 25 words: " + q, false, 300)).replace(/^["“]|["”]$/g, "").replace(/\*\*/g, "").trim(); var o = sel();
      if (isText(o)) { o.set("text", t); cv.requestRenderAll(); changed() } else addText(t, { s: .06, font: "Poppins", weight: 700 }); aiStat("Done!") }
    catch (e) { aiStat("Couldn't write: " + e.message) } finally { $("aiw").disabled = false }
  }

  window.__mk = { gem: gem, pj: pj, DP: DESIGN_PROMPT, cv: cv };
  /* go */
  ctxRender(); mineRender(); tplRender();
  if (/^#(create|templates|mine|magic)$/.test(location.hash)) setTimeout(function () { var e = document.querySelector(location.hash); if (e) scrollTo(0, e.offsetTop - 80) }, 50);
})();
