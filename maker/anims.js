/* Maker animations: 90 element animations + 90 page animations, written for Maker (Yathin Looops).
   Element anim spec: dx,dy start offset (fraction of page W/H), s0 start scale, sx0/sy0 start scale per axis,
   r0 start angle, op0 start opacity (default 0), ez easing, anc scale anchor (l r t b), kx0 start skew,
   fx ongoing effect, amp, f (cycles), m (length multiplier), keep (effect keeps going after entry), path(p) custom offset. */
(function () {
  var PI = Math.PI;
  var EZ = {
    out: function (t) { return 1 - Math.pow(1 - t, 3) },
    lin: function (t) { return t },
    inout: function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2 },
    back: function (t) { var c = 1.9, c3 = c + 1; return 1 + c3 * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2) },
    elastic: function (t) { return t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - .75) * (2 * PI / 3)) + 1 },
    bounce: function (t) { var n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + .75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + .9375; return n * (t -= 2.625 / d) * t + .984375 },
    expo: function (t) { return t === 1 ? 1 : 1 - Math.pow(2, -10 * t) },
    snap: function (t) { return t < .6 ? EZ.out(t / .6) * 1.04 : 1.04 - (t - .6) / .4 * .04 }
  };
  // [key, name, spec]
  var EL = [
    ["glide-l", "Glide from left", { dx: -.12 }], ["glide-r", "Glide from right", { dx: .12 }], ["glide-u", "Glide up", { dy: .1 }], ["glide-d", "Glide down", { dy: -.1 }],
    ["swoosh-l", "Swoosh left", { dx: -.6, ez: "expo" }], ["swoosh-r", "Swoosh right", { dx: .6, ez: "expo" }], ["swoosh-u", "Swoosh up", { dy: .6, ez: "expo" }], ["swoosh-d", "Swoosh down", { dy: -.6, ez: "expo" }],
    ["corner-tl", "From top left", { dx: -.3, dy: -.3 }], ["corner-tr", "From top right", { dx: .3, dy: -.3 }], ["corner-bl", "From bottom left", { dx: -.3, dy: .3 }], ["corner-br", "From bottom right", { dx: .3, dy: .3 }],
    ["zoom-in", "Zoom in", { s0: .3 }], ["zoom-out", "Zoom down", { s0: 1.7 }], ["grow", "Grow from nothing", { s0: 0, ez: "back" }], ["breathe-in", "Soft zoom", { s0: .85, m: 1.4 }],
    ["flip-x", "Flip sideways", { sx0: 0, r0: 0, ez: "back" }], ["flip-y", "Flip up", { sy0: 0, ez: "back" }], ["unfold", "Unfold down", { sy0: 0, anc: "t" }], ["curtain", "Curtain open", { sx0: 0 }],
    ["wipe-r", "Wipe right", { sx0: 0, anc: "l", op0: 1 }], ["wipe-l", "Wipe left", { sx0: 0, anc: "r", op0: 1 }], ["wipe-u", "Wipe up", { sy0: 0, anc: "b", op0: 1 }], ["wipe-d", "Wipe down", { sy0: 0, anc: "t", op0: 1 }],
    ["spin-90", "Quarter turn", { r0: -90 }], ["spin-360", "Full spin", { r0: -360, m: 1.3 }], ["spin-ccw", "Spin back", { r0: 360, m: 1.3 }], ["spin-zoom", "Spin and zoom", { r0: -270, s0: .2, m: 1.3 }],
    ["roll-l", "Roll in left", { dx: -.5, r0: -360, m: 1.3 }], ["roll-r", "Roll in right", { dx: .5, r0: 360, m: 1.3 }],
    ["spring-u", "Spring up", { dy: .15, ez: "elastic", m: 1.6 }], ["spring-l", "Spring left", { dx: -.2, ez: "elastic", m: 1.6 }], ["spring-zoom", "Spring zoom", { s0: .4, ez: "elastic", m: 1.6 }], ["snap", "Snap in", { s0: .7, ez: "snap", m: .7 }],
    ["swing", "Swing in", { r0: -35, op0: .2, ez: "elastic", m: 1.6 }], ["pendulum", "Pendulum", { op0: 1, fx: "sway", amp: 14, f: 3 }], ["tilt", "Tilt in", { r0: 12, dy: .05 }], ["seesaw", "Seesaw", { op0: 1, fx: "sway", amp: 8, f: 5 }],
    ["bounce-in", "Bounce in", { dy: -.3, ez: "bounce", m: 1.4 }], ["ball-drop", "Ball drop", { dy: -.9, ez: "bounce", m: 1.7 }], ["jelly-drop", "Jelly drop", { dy: -.4, ez: "bounce", fx: "jello", amp: .12, f: 3, m: 1.6 }],
    ["squash", "Squash and stretch", { op0: 1, fx: "squash", amp: .25, f: 2, m: 1.3 }], ["rubber", "Rubber band", { op0: 1, fx: "rubber", amp: .25, f: 2.5, m: 1.2 }], ["jello", "Jello", { op0: 1, fx: "jello", amp: .2, f: 3, m: 1.3 }],
    ["tada", "Ta-da!", { op0: 1, fx: "tada", amp: 1, f: 3, m: 1.3 }], ["heartbeat", "Heartbeat", { op0: 1, fx: "heart", amp: .12, f: 2, m: 1.6, keep: 1 }], ["shake", "Shake", { op0: 1, fx: "shake", amp: .02, f: 6 }],
    ["nod", "Nod yes", { op0: 1, fx: "nod", amp: .02, f: 3 }], ["wobble", "Wobble", { op0: 1, fx: "wobble", amp: 1, f: 3, m: 1.3 }],
    ["flicker", "Flicker on", { op0: 0, fx: "flicker", amp: 1, f: 7 }], ["neon", "Neon buzz", { op0: 0, fx: "neon", amp: 1, f: 5, m: 1.4 }], ["glitch", "Glitch", { op0: 1, fx: "glitch", amp: .02, f: 10 }],
    ["jitter", "Jitter", { op0: 1, fx: "jitter", amp: .006, f: 20, keep: 1 }], ["blink", "Blink", { op0: 1, fx: "blink", amp: 1, f: 3 }], ["float", "Float", { op0: .3, fx: "float", amp: .025, f: 1.5, m: 2, keep: 1 }],
    ["hover", "Hover", { op0: 1, fx: "float", amp: .012, f: 2, m: 2, keep: 1 }], ["breathe", "Breathe", { op0: 1, fx: "pulse", amp: .06, f: 1.5, m: 2, keep: 1 }], ["sway", "Sway", { op0: 1, fx: "sway", amp: 6, f: 2, m: 2, keep: 1 }],
    ["orbit", "Orbit", { op0: 1, path: function (p) { var a = p * PI * 2; return [Math.cos(a) * .06 - .06, Math.sin(a) * .06] }, m: 1.8 }],
    ["figure8", "Figure eight", { op0: 1, path: function (p) { var a = p * PI * 2; return [Math.sin(a) * .08, Math.sin(a * 2) * .04] }, m: 2 }],
    ["zigzag", "Zigzag in", { op0: 0, path: function (p) { return [(1 - p) * -.4, Math.sin(p * PI * 5) * .05 * (1 - p)] }, m: 1.3 }],
    ["spiral", "Spiral in", { op0: 0, s0: .3, path: function (p) { var r = (1 - p) * .25, a = p * PI * 4; return [Math.cos(a) * r, Math.sin(a) * r] }, m: 1.5 }],
    ["wave", "Wave", { op0: 1, path: function (p) { return [0, Math.sin(p * PI * 4) * .03 * (1 - p)] }, m: 1.4 }],
    ["typewriter", "Typewriter", { sx0: 0, anc: "l", op0: 1, ez: "lin", m: 1.4 }], ["peek", "Peekaboo", { dy: .08, sy0: 0, anc: "b", ez: "back" }],
    ["boomerang", "Boomerang", { op0: 1, path: function (p) { return [Math.sin(p * PI) * .25, 0] }, m: 1.2 }], ["slam", "Slam", { s0: 3, ez: "expo", fx: "shake", amp: .012, f: 4, m: 1.2 }],
    ["stamp", "Stamp", { s0: 1.6, r0: -12, ez: "back", m: .8 }], ["pop-twice", "Double pop", { op0: 1, fx: "pulse", amp: .15, f: 2, m: 1.1 }], ["ghost", "Ghost in", { op0: 0, fx: "flicker", amp: .6, f: 4, s0: 1.08, m: 1.5 }],
    ["sparkle", "Sparkle pop", { s0: 0, r0: 45, ez: "elastic", m: 1.4 }], ["skew-l", "Skew in left", { dx: -.25, kx0: 40 }], ["skew-r", "Skew in right", { dx: .25, kx0: -40 }],
    ["rocket", "Rocket up", { dy: 1, kx0: 0, sy0: 1.4, ez: "expo", m: .9 }], ["parachute", "Parachute", { dy: -.5, ez: "out", fx: "sway", amp: 10, f: 2, m: 2 }], ["leaf", "Falling leaf", { op0: 0, path: function (p) { return [Math.sin(p * PI * 3) * .08 * (1 - p), (p - 1) * .4] }, fx: "sway", amp: 15, f: 3, m: 2.2 }],
    ["quake", "Earthquake", { op0: 1, fx: "quake", amp: .015, f: 14, m: 1.2 }], ["magnet", "Magnet pull", { dx: .4, ez: "elastic", m: 1.6 }], ["yoyo", "Yo-yo", { op0: 1, path: function (p) { return [0, -Math.abs(Math.sin(p * PI * 2)) * .12 * (1 - p)] }, m: 1.4 }],
    ["drift", "Slow drift", { dx: -.05, dy: .03, ez: "inout", m: 2.4 }], ["rise-slow", "Gentle rise", { dy: .05, ez: "inout", m: 2 }], ["blur-in", "Dream in", { s0: 1.25, ez: "inout", m: 1.8 }],
    ["heli", "Helicopter", { s0: .2, r0: -720, ez: "out", m: 1.8 }], ["coin", "Coin flip", { op0: 1, fx: "coin", amp: 1, f: 2, m: 1.3 }], ["pinball", "Pinball", { op0: 0, path: function (p) { var q = 1 - p; return [Math.sin(p * PI * 6) * .1 * q, -Math.abs(Math.cos(p * PI * 3)) * .15 * q] }, m: 1.6 }],
    ["confetti", "Confetti burst", { s0: 0, r0: -180, ez: "back", fx: "jitter", amp: .004, f: 12, m: 1.3 }], ["shy", "Shy peek", { op0: 1, path: function (p) { return [0, p < .5 ? p * .12 : (1 - p) * .12] }, m: 1.6 }],
    ["superhero", "Superhero", { dx: -.8, dy: .2, r0: -15, ez: "expo", m: 1 }], ["dance", "Dance", { op0: 1, fx: "dance", amp: 1, f: 4, m: 1.8 }], ["glow-in", "Glow up", { op0: 0, s0: .95, ez: "inout", fx: "pulse", amp: .03, f: 2, m: 1.8 }]
  ];
  var EMAP = {}; EL.forEach(function (x, i) { x[3] = i >= 15; EMAP[x[0]] = x });
  function frame(o, b, spec, p, W, H) {
    var m = spec.m || 1, q = Math.min(1, Math.max(0, p / m)), ez = EZ[spec.ez || "out"], e = ez(q), off = 1 - e;
    var op0 = spec.op0 == null ? 0 : spec.op0, op = op0 + (1 - op0) * Math.min(1, q * 2.5);
    var sx = (spec.sx0 != null ? spec.sx0 : (spec.s0 != null ? spec.s0 : 1)), sy = (spec.sy0 != null ? spec.sy0 : (spec.s0 != null ? spec.s0 : 1));
    if (spec.sx0 != null && spec.s0 == null && spec.sy0 == null) sy = 1; if (spec.sy0 != null && spec.s0 == null && spec.sx0 == null) sx = 1;
    var kx = sx + (1 - sx) * e, ky = sy + (1 - sy) * e, ang = (spec.r0 || 0) * off, dx = (spec.dx || 0) * off * W, dy = (spec.dy || 0) * off * H, skew = (spec.kx0 || 0) * off;
    if (spec.path) { var pp = spec.path(q); dx += pp[0] * W; dy += pp[1] * H }
    var fx = spec.fx, A = spec.amp || 0, f = spec.f || 1, live = spec.keep ? 1 : (1 - q), ph = q * PI * 2 * f;
    if (q >= 1 && !spec.keep) fx = null; if (q >= 1 && spec.keep) { ph = (p / m) * PI * 2 * f }
    if (fx === "sway") ang += Math.sin(ph) * A * live;
    if (fx === "shake") dx += Math.sin(ph) * A * W * live;
    if (fx === "nod") dy += Math.sin(ph) * A * H * live;
    if (fx === "quake") { dx += Math.sin(ph * 1.3) * A * W * live; dy += Math.cos(ph) * A * H * live; ang += Math.sin(ph * .7) * 3 * live }
    if (fx === "float") dy += Math.sin(ph) * A * H;
    if (fx === "pulse" || fx === "heart") { var s = 1 + Math.abs(Math.sin(ph)) * A * (fx === "heart" ? 1 : live); kx *= s; ky *= s }
    if (fx === "squash") { var s1 = Math.sin(ph) * A * live; kx *= 1 + s1; ky *= 1 - s1 }
    if (fx === "rubber") { var s2 = Math.sin(ph) * A * live; kx *= 1 + s2; ky *= 1 - s2 * .6 }
    if (fx === "jello") { skew += Math.sin(ph) * A * 60 * live }
    if (fx === "tada") { var s3 = 1 + .1 * live * (q < .2 ? -1 : 1); kx *= s3; ky *= s3; ang += Math.sin(ph * 2) * 6 * live }
    if (fx === "wobble") { dx += Math.sin(ph) * .04 * W * live; ang += Math.sin(ph) * 8 * live }
    if (fx === "flicker" || fx === "neon") { op = (Math.sin(ph * 3.7) > (fx === "neon" ? -.2 : 0) || q > .8) ? Math.min(1, q * 1.6 + .2) : .1 }
    if (fx === "glitch") { if (Math.sin(ph * 7.3) > .3 && q < .9) { dx += (Math.sin(ph * 13) > 0 ? 1 : -1) * A * W; skew += 8 } }
    if (fx === "jitter") { dx += Math.sin(ph * 2.1) * A * W * live; dy += Math.cos(ph * 1.7) * A * H * live }
    if (fx === "blink") { if (q < .9 && Math.sin(ph) < -.7) op = 0 }
    if (fx === "coin") { kx *= Math.cos(ph) || .01 }
    if (fx === "dance") { ang += Math.sin(ph) * 10 * live; dy -= Math.abs(Math.sin(ph)) * .03 * H * live }
    o.opacity = b.op * Math.max(0, Math.min(1, op)); o.angle = b.a + ang; o.skewX = (b.kx || 0) + skew;
    var w = b.w * kx, h = b.h * ky, cx = b.l + b.w / 2, cy = b.t + b.h / 2, L = cx - w / 2, T = cy - h / 2;
    if (spec.anc === "l") L = b.l; if (spec.anc === "r") L = b.l + b.w - w; if (spec.anc === "t") T = b.t; if (spec.anc === "b") T = b.t + b.h - h;
    o.scaleX = b.sx * (Math.abs(kx) < .001 ? .001 : kx); o.scaleY = b.sy * (Math.abs(ky) < .001 ? .001 : ky); o.left = L + dx; o.top = T + dy;
  }
  // Page animations: [name, text anim, other anim, order, stagger ms]
  var PG = [
    ["Cascade", "glide-u", "glide-u", "top", 160], ["Soft open", "rise-slow", "breathe-in", "top", 200], ["Quick pop", "snap", "grow", "top", 110], ["Side by side", "glide-l", "glide-r", "left", 150], ["Together", "glide-u", "zoom-in", "all", 0],
    ["Typewriter page", "typewriter", "glide-u", "top", 260], ["Unveil", "wipe-r", "curtain", "top", 180], ["Gentle", "rise-slow", "drift", "top", 240], ["Spotlight", "zoom-in", "zoom-in", "big", 200], ["From the edges", "edge", "edge", "center", 120],
    ["Rain down", "glide-d", "glide-d", "top", 130], ["Lift off", "glide-u", "glide-u", "bottom", 130], ["Left to right", "glide-l", "glide-l", "left", 140], ["Right to left", "glide-r", "glide-r", "right", 140], ["Peek page", "peek", "peek", "top", 160],
    ["Blockbuster", "slam", "zoom-out", "big", 260], ["Party time", "tada", "confetti", "random", 120], ["Bounce house", "bounce-in", "ball-drop", "random", 140], ["Springy", "spring-u", "spring-zoom", "top", 150], ["Elastic", "spring-l", "magnet", "left", 150],
    ["Swirl", "spin-zoom", "spiral", "center", 140], ["Tornado", "heli", "heli", "center", 110], ["Rollercoaster", "roll-l", "roll-r", "left", 160], ["Flip book", "flip-x", "flip-x", "left", 140], ["Card flip", "flip-y", "coin", "top", 160],
    ["Unfold page", "unfold", "unfold", "top", 170], ["Curtain call", "curtain", "curtain", "center", 150], ["Wipe across", "wipe-r", "wipe-r", "left", 120], ["Rising wipe", "wipe-u", "wipe-u", "bottom", 120], ["Sliding doors", "wipe-l", "wipe-r", "center", 120],
    ["Neon night", "neon", "flicker", "random", 160], ["Glitch city", "glitch", "glitch", "random", 90], ["Retro TV", "flicker", "jitter", "top", 120], ["Haunted", "ghost", "ghost", "random", 220], ["Dreamy", "blur-in", "blur-in", "top", 240],
    ["Floaty", "float", "float", "random", 140], ["Hover board", "hover", "hover", "top", 120], ["Breathing", "breathe", "breathe", "all", 0], ["Heartbeat page", "heartbeat", "heartbeat", "big", 150], ["Calm sway", "sway", "sway", "left", 120],
    ["Orbit party", "orbit", "orbit", "center", 120], ["Figure eights", "figure8", "figure8", "random", 140], ["Zigzag", "zigzag", "zigzag", "top", 140], ["Spiral galaxy", "spiral", "spiral", "center", 150], ["Ocean wave", "wave", "wave", "left", 90],
    ["Stamp it", "stamp", "stamp", "top", 220], ["Rubber page", "rubber", "squash", "random", 130], ["Jelly", "jello", "jelly-drop", "top", 130], ["Wobbly", "wobble", "wobble", "random", 130], ["Earthquake page", "quake", "quake", "all", 0],
    ["Rocket launch", "rocket", "rocket", "bottom", 120], ["Parachutes", "parachute", "parachute", "random", 180], ["Autumn", "leaf", "leaf", "random", 200], ["Pinball", "pinball", "pinball", "random", 150], ["Yo-yo page", "yoyo", "yoyo", "left", 130],
    ["Superhero entry", "superhero", "superhero", "top", 170], ["Dance floor", "dance", "dance", "random", 100], ["Glow up", "glow-in", "glow-in", "top", 180], ["Sparkles", "sparkle", "sparkle", "random", 110], ["Confetti page", "confetti", "confetti", "random", 90],
    ["Swoosh", "swoosh-l", "swoosh-r", "top", 130], ["Express", "swoosh-u", "swoosh-u", "bottom", 90], ["Free fall", "swoosh-d", "ball-drop", "top", 120], ["Corners", "corner", "corner", "center", 120], ["Diagonal", "corner-tl", "corner-tl", "left", 140],
    ["Shy page", "shy", "peek", "top", 170], ["Skater", "skew-l", "skew-r", "left", 130], ["Boomerang page", "boomerang", "boomerang", "left", 130], ["Tilted", "tilt", "tilt", "top", 150], ["Pendulums", "pendulum", "swing", "left", 140],
    ["Quarter turns", "spin-90", "spin-90", "top", 140], ["Spin class", "spin-360", "spin-ccw", "random", 130], ["Double pop", "pop-twice", "pop-twice", "big", 130], ["Nodding", "nod", "nod", "top", 120], ["Seesaw page", "seesaw", "seesaw", "left", 120],
    ["Magnetic", "magnet", "magnet", "right", 140], ["Slow motion", "rise-slow", "drift", "top", 420], ["Headline first", "slam", "glide-u", "text", 200], ["Pictures first", "glide-u", "zoom-in", "pics", 180], ["Big to small", "zoom-out", "zoom-out", "big", 150],
    ["Small to big", "grow", "grow", "small", 150], ["Blink in", "blink", "blink", "random", 110], ["Jittery", "jitter", "jitter", "random", 80], ["Grand reveal", "blur-in", "spin-zoom", "big", 300], ["Showtime", "tada", "spring-zoom", "text", 180],
    ["Snap grid", "snap", "snap", "left", 70], ["Tumble", "roll-r", "roll-l", "right", 150], ["Ripple", "wave", "breathe-in", "center", 110], ["Starfall", "ball-drop", "sparkle", "random", 120], ["Finale", "superhero", "confetti", "text", 200]
  ];
  PG.forEach(function (x, i) { x[5] = i >= 15 });
  window.MKA = { EL: EL, EMAP: EMAP, PG: PG, frame: frame };
})();
