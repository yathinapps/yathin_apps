/* Yathin OS live wallpapers, ported from yathinos/.../wallanim.py (cairo) to Canvas 2D.
   Same designs, palettes and motion; rendered small and scaled up, like the real one.
   Part of Yathin Looops · Created by Yathin Pedamallu */
(function () {
  "use strict";
  var TAU = Math.PI * 2;
  var DESIGNS = {
    lilac: { name: "Lilac", style: "blobs",
      light: ["#f8f5fd", "#f3eefc", ["#c4aaff", "#ffc4d6", "#a0d4ff", "#ffd6a0", "#b6e8ca"]],
      dark: ["#14121e", "#1b1730", ["#4f378b", "#7d5260", "#265482", "#6e5028", "#28644f"]] },
    ocean: { name: "Ocean", style: "waves",
      light: ["#eef6ff", "#d9ecff", ["#9cc9ff", "#7fd3e6", "#b9b4ff", "#5fa8f0", "#c8e6ff"]],
      dark: ["#07111f", "#0b1c33", ["#1d4f8f", "#0f6f80", "#3c3a8c", "#12589a", "#1b3b66"]] },
    aurora: { name: "Aurora", style: "aurora",
      light: ["#f2f7ff", "#e8f4f2", ["#8fe3c8", "#a5b8ff", "#f5b8e6", "#7fd6f0"]],
      dark: ["#050b16", "#0c1426", ["#2fd6a0", "#5b7cff", "#c45bd6", "#20b8d6"]] },
    ribbons: { name: "Ribbons", style: "ribbons",
      light: ["#f3f6fb", "#eef0f8", ["#8aa8ff", "#ff9ec7", "#9be3d0", "#ffcf8a", "#b9a0ff"]],
      dark: ["#0d0f18", "#141626", ["#3e5fd6", "#c2457f", "#2d9c86", "#c98a2e", "#6d4fd6"]] }
  };

  function hex(h) { h = h.replace("#", ""); return [0, 2, 4].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  function rgba(c, a) { return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + Math.max(0, Math.min(1, a)).toFixed(3) + ")"; }
  function mulberry(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  function Scene(id, dark) {
    var d = DESIGNS[id] || DESIGNS.lilac, pal = dark ? d.dark : d.light;
    this.id = id; this.style = d.style; this.dark = dark;
    this.top = pal[0]; this.bottom = pal[1]; this.cols = pal[2].map(hex);
    var s = 0; for (var i = 0; i < id.length; i++) s += id.charCodeAt(i);
    var rnd = mulberry(s * 7 + 3);
    this.p = []; for (var k = 0; k < 48; k++) { var row = []; for (var j = 0; j < 8; j++) row.push(rnd()); this.p.push(row); }
  }
  Scene.prototype.col = function (i) { return this.cols[i % this.cols.length]; };
  Scene.prototype.soft = function (c, x, y, r, col, a) {
    if (r <= 0) return;
    var g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(col, a)); g.addColorStop(0.55, rgba(col, a * 0.55)); g.addColorStop(1, rgba(col, 0));
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  };
  Scene.prototype.render = function (c, w, h, t) {
    var g = c.createLinearGradient(0, 0, w * 0.3, h);
    g.addColorStop(0, this.top); g.addColorStop(1, this.bottom);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    this["_" + this.style](c, w, h, t);
  };
  Scene.prototype._blobs = function (c, w, h, t) {
    var m = Math.max(w, h);
    for (var i = 0; i < 6; i++) {
      var p = this.p[i];
      var x = (0.1 + 0.8 * p[0] + 0.12 * Math.sin(t * (0.05 + 0.04 * p[2]) + p[3] * TAU)) * w;
      var y = (0.1 + 0.8 * p[1] + 0.12 * Math.cos(t * (0.04 + 0.04 * p[4]) + p[5] * TAU)) * h;
      var r = (0.32 + 0.22 * p[6]) * m * (1 + 0.06 * Math.sin(t * 0.11 + p[7] * TAU));
      this.soft(c, x, y, r, this.col(i), this.dark ? 0.75 : 0.85);
    }
  };
  Scene.prototype._waves = function (c, w, h, t) {
    for (var i = 0; i < 5; i++) {
      var p = this.p[i], base = h * (0.38 + 0.13 * i), amp = h * (0.05 + 0.04 * p[0]);
      var k = TAU * (0.7 + 0.8 * p[1]) / w, s = 0.18 + 0.12 * p[2];
      c.beginPath(); c.moveTo(0, h);
      for (var j = 0; j <= 40; j++) {
        var x = w * j / 40;
        c.lineTo(x, base + amp * Math.sin(x * k + t * s + p[3] * TAU) + amp * 0.45 * Math.sin(x * k * 2.3 - t * s * 1.3));
      }
      c.lineTo(w, h); c.closePath();
      var col = this.col(i), g = c.createLinearGradient(0, base - amp, 0, h);
      g.addColorStop(0, rgba(col, 0.55)); g.addColorStop(1, rgba(col, 0.85));
      c.fillStyle = g; c.fill();
    }
  };
  Scene.prototype._aurora = function (c, w, h, t) {
    for (var i = 0; i < 4; i++) {
      var p = this.p[i], col = this.col(i), y0 = h * (0.2 + 0.15 * i), thick = h * (0.18 + 0.1 * p[0]);
      var top = [], bot = [];
      for (var j = 0; j <= 36; j++) {
        var x = w * j / 36, ph = x / w * TAU * (1 + p[1]) + t * (0.12 + 0.1 * p[2]) + p[3] * TAU;
        var y = y0 + h * 0.08 * Math.sin(ph) + h * 0.03 * Math.sin(ph * 2.7 - t * 0.3);
        var th = thick * (0.6 + 0.4 * Math.sin(ph * 0.7 + t * 0.2));
        top.push([x, y - th]); bot.push([x, y + th * 0.3]);
      }
      c.beginPath(); c.moveTo(top[0][0], top[0][1]);
      top.forEach(function (q) { c.lineTo(q[0], q[1]); });
      bot.reverse().forEach(function (q) { c.lineTo(q[0], q[1]); });
      c.closePath();
      var a = this.dark ? 0.75 : 0.6, g = c.createLinearGradient(0, y0 - thick, 0, y0 + thick * 0.3);
      g.addColorStop(0, rgba(col, 0)); g.addColorStop(0.7, rgba(col, a)); g.addColorStop(1, rgba(col, 0));
      c.fillStyle = g; c.fill();
    }
    this.soft(c, w * 0.8, h * 1.05, Math.max(w, h) * 0.5, this.col(1), 0.35);
  };
  Scene.prototype._ribbons = function (c, w, h, t) {
    for (var i = 0; i < 5; i++) {
      var p = this.p[i], col = this.col(i), ph = t * (0.05 + 0.04 * p[0]) + p[1] * TAU;
      var y0 = h * (-0.1 + 0.3 * i), amp = h * 0.18, thick = h * (0.14 + 0.1 * p[2]), pts = [];
      for (var j = 0; j < 4; j++) { var x = w * (-0.1 + 0.4 * j); pts.push([x, y0 + x * 0.35 + amp * Math.sin(ph + j * 1.4)]); }
      c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
      c.bezierCurveTo(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1]);
      c.lineTo(pts[3][0], pts[3][1] + thick);
      c.bezierCurveTo(pts[2][0], pts[2][1] + thick * 1.6, pts[1][0], pts[1][1] + thick * 0.6, pts[0][0], pts[0][1] + thick);
      c.closePath();
      var g = c.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, rgba(col, 0.15)); g.addColorStop(0.5, rgba(col, 0.8)); g.addColorStop(1, rgba(col, 0.2));
      c.fillStyle = g; c.fill();
    }
  };

  /* A live wallpaper bound to a canvas: small internal size, scaled up by CSS. */
  function Live(canvas, opts) {
    this.canvas = canvas; this.ctx = canvas.getContext("2d");
    this.id = (opts && opts.id) || "lilac"; this.dark = !!(opts && opts.dark);
    this.speed = 1; this.animate = true; this.t0 = performance.now(); this.last = 0; this.running = false;
    this.scene = new Scene(this.id, this.dark); this.size();
    var self = this; window.addEventListener("resize", function () { self.size(); self.draw(self.time()); });
  }
  Live.prototype.size = function () {
    var r = this.canvas.getBoundingClientRect(), W = 300;
    var aspect = (r.height || 9) / (r.width || 16);
    this.canvas.width = W; this.canvas.height = Math.max(120, Math.round(W * aspect));
  };
  Live.prototype.time = function () { return 4 + (performance.now() - this.t0) / 1000 * this.speed * 1.6; };
  Live.prototype.set = function (id, dark) {
    if (id) this.id = id; if (dark !== undefined) this.dark = dark;
    this.scene = new Scene(this.id, this.dark); this.draw(this.time());
  };
  Live.prototype.draw = function (t) { this.scene.render(this.ctx, this.canvas.width, this.canvas.height, t); };
  Live.prototype.start = function () {
    if (this.running) return; this.running = true; var self = this;
    (function loop(now) {
      if (!self.running) return;
      if (self.animate && !document.hidden && now - self.last > 50) { self.last = now; self.draw(self.time()); }
      requestAnimationFrame(loop);
    })(performance.now());
    this.draw(this.time());
  };
  Live.prototype.stop = function () { this.running = false; };

  function thumb(canvas, id, dark) {
    canvas.width = 160; canvas.height = 90;
    new Scene(id, dark).render(canvas.getContext("2d"), 160, 90, 4);
  }

  window.YWall = { DESIGNS: DESIGNS, Scene: Scene, Live: Live, thumb: thumb };
})();
