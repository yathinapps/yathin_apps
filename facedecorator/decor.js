/* Face Decorator: the decoration plan (anchors, shapes, built-in ideas, AI reply checks) and the drawing code.
   Pure functions so they can be tested outside the browser (node: require("./decor.js")). */
(function (root) {
  "use strict";

  // ---------- face points ----------
  // Every anchor is a point on the face. "left"/"right" mean the person's own left/right; the preview is a mirror,
  // so their left side shows on the left of the screen, just like a real mirror.
  const ANCHORS = ["top_of_head", "forehead", "left_eye", "right_eye", "eyes", "nose", "upper_lip", "mouth", "chin",
    "left_cheek", "right_cheek", "left_ear", "right_ear", "head_left", "head_right", "face"];
  // pair anchors become two placements; the second is a mirror image of the first (dx means "outward")
  const PAIRS = { cheeks: ["left_cheek", "right_cheek"], ears: ["left_ear", "right_ear"], head_sides: ["head_left", "head_right"], both_eyes: ["left_eye", "right_eye"] };
  const ALIAS = {
    head: "top_of_head", top: "top_of_head", top_of_the_head: "top_of_head", hair: "top_of_head", above_head: "top_of_head", crown: "top_of_head",
    brow: "forehead", eyebrows: "forehead", between_eyes: "eyes", eye: "eyes", glasses: "eyes",
    nose_tip: "nose", lip: "upper_lip", above_lip: "upper_lip", mustache: "upper_lip", moustache: "upper_lip", lips: "mouth",
    jaw: "chin", beard: "chin", left_side: "left_ear", right_side: "right_ear", whole_face: "face", center: "face",
    cheek: "cheeks", both_cheeks: "cheeks", both_ears: "ears", ear: "ears", sides_of_head: "head_sides", head_side: "head_sides"
  };
  function anchorName(a) {
    const k = String(a || "").toLowerCase().trim().replace(/[\s\-]+/g, "_").replace(/^the_/, "");
    if (ANCHORS.includes(k) || PAIRS[k]) return k;
    if (ALIAS[k]) return ALIAS[k];
    return "";
  }

  // landmark numbers on the 468-point face mesh
  const LM = { top: 10, forehead: 151, chin: 152, nose: 1, underNose: 2, lipTop: 0, lipIn1: 13, lipIn2: 14,
    reO: 33, reI: 133, leO: 263, leI: 362, rSide: 234, lSide: 454, rCheek: 205, lCheek: 425 };

  // landmarks (normalized 0..1) -> a pose in canvas pixels: anchor points, face width and tilt. mirror = selfie preview
  function poseFromLandmarks(lm, W, H, mirror) {
    if (!lm || lm.length < 455) return null;
    const P = (i) => ({ x: (mirror ? 1 - lm[i].x : lm[i].x) * W, y: lm[i].y * H });
    const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const le = mid(P(LM.leO), P(LM.leI)), re = mid(P(LM.reO), P(LM.reI));
    const ls = P(LM.lSide), rs = P(LM.rSide);
    const fw = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    if (!(fw > 4)) return null;
    // tilt from the eye line, oriented so the person's left eye is the "left" end in the picture
    let ang = mirror ? Math.atan2(re.y - le.y, re.x - le.x) : Math.atan2(le.y - re.y, le.x - re.x);
    return poseFromPoints({ le, re, ls, rs, top: P(LM.top), forehead: P(LM.forehead), chin: P(LM.chin), nose: P(LM.nose),
      lip: mid(P(LM.lipTop), P(LM.underNose)), mouth: mid(P(LM.lipIn1), P(LM.lipIn2)), lc: P(LM.lCheek), rc: P(LM.rCheek) }, fw, ang);
  }
  function poseFromPoints(p, fw, ang) {
    const ux = { x: Math.cos(ang), y: Math.sin(ang) }, uy = { x: -Math.sin(ang), y: Math.cos(ang) };
    const add = (a, v, k) => ({ x: a.x + v.x * k, y: a.y + v.y * k });
    const head = add(p.top, uy, -0.3 * fw);
    const pts = {
      top_of_head: head, forehead: p.forehead, left_eye: p.le, right_eye: p.re,
      eyes: { x: (p.le.x + p.re.x) / 2, y: (p.le.y + p.re.y) / 2 }, nose: p.nose, upper_lip: p.lip, mouth: p.mouth, chin: p.chin,
      left_cheek: p.lc, right_cheek: p.rc, left_ear: p.ls, right_ear: p.rs,
      head_left: add(add(p.top, uy, -0.12 * fw), ux, -0.34 * fw), head_right: add(add(p.top, uy, -0.12 * fw), ux, 0.34 * fw),
      face: { x: (p.forehead.x + p.chin.x) / 2, y: (p.forehead.y + p.chin.y) / 2 }
    };
    // which way is "outward" for each side, in picture terms (+1 = toward picture-right along the eye line)
    return { pts, fw, ang, ux, uy };
  }
  // a stand-in face in the middle of the picture, for when face tracking couldn't load
  function centerPose(W, H) {
    const fw = Math.min(W, H) * 0.42, cx = W / 2, cy = H * 0.52;
    const P = (dx, dy) => ({ x: cx + dx * fw, y: cy + dy * fw });
    return poseFromPoints({ le: P(-0.2, -0.12), re: P(0.2, -0.12), ls: P(-0.5, -0.05), rs: P(0.5, -0.05), top: P(0, -0.72), forehead: P(0, -0.45),
      chin: P(0, 0.62), nose: P(0, 0.08), lip: P(0, 0.25), mouth: P(0, 0.33), lc: P(-0.3, 0.18), rc: P(0.3, 0.18) }, fw, 0);
  }
  // smooth jitter between frames
  function blendPose(prev, next, a) {
    if (!prev) return next;
    const L = (x, y) => x + (y - x) * a, pts = {};
    for (const k in next.pts) pts[k] = { x: L(prev.pts[k].x, next.pts[k].x), y: L(prev.pts[k].y, next.pts[k].y) };
    let d = next.ang - prev.ang; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    const ang = prev.ang + d * a;
    return { pts, fw: L(prev.fw, next.fw), ang, ux: { x: Math.cos(ang), y: Math.sin(ang) }, uy: { x: -Math.sin(ang), y: Math.cos(ang) } };
  }

  // ---------- items ----------
  const SHAPES = ["circle", "ellipse", "rect", "triangle", "star", "heart", "ring", "stripes", "patch", "mustache", "beard", "whiskers",
    "glasses", "sunglasses", "mask", "cat_ear", "bunny_ear", "dog_ear", "horn", "crown", "top_hat", "party_hat", "halo", "nose_ball",
    "flower", "rainbow", "blush", "teeth", "tongue"];
  const DEF_SCALE = { circle: 0.2, ellipse: 0.25, rect: 0.25, triangle: 0.2, star: 0.18, heart: 0.16, ring: 0.3, stripes: 0.28, patch: 0.3,
    mustache: 0.42, beard: 0.8, whiskers: 0.35, glasses: 0.82, sunglasses: 0.86, mask: 0.95, cat_ear: 0.34, bunny_ear: 0.3, dog_ear: 0.32,
    horn: 0.2, crown: 0.62, top_hat: 0.7, party_hat: 0.42, halo: 0.7, nose_ball: 0.17, flower: 0.15, rainbow: 0.55, blush: 0.24, teeth: 0.18, tongue: 0.16, emoji: 0.3 };
  const NAMED = { red: "#ef4444", orange: "#f97316", yellow: "#facc15", gold: "#f5b301", green: "#22c55e", lime: "#84cc16", teal: "#14b8a6",
    cyan: "#22d3ee", blue: "#3b82f6", navy: "#1e3a8a", purple: "#a855f7", violet: "#8b5cf6", pink: "#ec4899", magenta: "#d946ef",
    brown: "#8b5a2b", black: "#111111", white: "#ffffff", gray: "#9ca3af", grey: "#9ca3af", silver: "#cbd5e1" };
  const RAINBOW = ["#ef4444", "#f97316", "#facc15", "#22c55e", "#3b82f6", "#a855f7"];
  function color(c, dflt) {
    const s = String(c || "").trim().toLowerCase();
    if (s === "rainbow") return "rainbow";
    if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(s)) return s;
    if (NAMED[s]) return NAMED[s];
    return dflt;
  }
  // emoji that don't belong in a kids' app
  const BAD_EMOJI = /[\u{1F52B}\u{1F52A}\u{1F5E1}\u{2694}\u{1F4A3}\u{1F9E8}\u{1F489}\u{1FA78}\u{1F48A}\u{1F37A}\u{1F37B}\u{1F377}\u{1F378}\u{1F379}\u{1F943}\u{1F376}\u{1F37E}\u{1F6AC}\u{1F346}\u{1F351}\u{1F595}\u{1F4A9}\u{2620}\u{1F480}\u{26B0}\u{1FA93}\u{1F3F4}]/u;
  function cleanEmoji(e) {
    const s = String(e || "").trim();
    if (!s || s.length > 16 || /[A-Za-z0-9<>&"'`\\\/]/.test(s)) return "";
    if (!/\p{Extended_Pictographic}/u.test(s) || BAD_EMOJI.test(s)) return "";
    return s;
  }
  const num = (v, lo, hi, d) => { const n = typeof v === "number" ? v : parseFloat(v); return isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

  // one item from the AI (or the built-in list) -> a safe, drawable item, or null
  function normItem(o) {
    if (!o || typeof o !== "object") return null;
    const anchor = anchorName(o.anchor || o.position || o.where || o.place);
    if (!anchor) return null;
    let shape = String(o.shape || o.type || "").toLowerCase().trim().replace(/[\s\-]+/g, "_");
    if (shape === "emoji") shape = "";
    const emoji = cleanEmoji(o.emoji || (shape && !SHAPES.includes(shape) ? o.shape : ""));
    if (!SHAPES.includes(shape)) shape = "";
    if (!shape && !emoji) return null;
    const kind = shape ? shape : "emoji";
    const it = {
      anchor, kind, emoji: shape ? "" : emoji,
      scale: num(o.scale ?? o.size, 0.04, 2.5, DEF_SCALE[kind] || 0.3),
      dx: num(o.dx ?? o.x, -2, 2, 0), dy: num(o.dy ?? o.y, -2, 2, 0),
      rotation: num(o.rotation ?? o.rotate ?? o.angle, -180, 180, 0),
      color: color(o.color || o.colour, "#f5b301"), color2: color(o.color2 || o.accent, ""),
      opacity: num(o.opacity, 0.15, 1, kind === "blush" ? 0.55 : 1), aspect: num(o.aspect, 0.15, 6, 0)
    };
    return it;
  }
  function normPlan(raw) {
    let o = raw;
    if (Array.isArray(o)) o = { items: o };
    if (!o || typeof o !== "object") return { items: [], title: "", message: "" };
    const list = Array.isArray(o.items) ? o.items : Array.isArray(o.decorations) ? o.decorations : [];
    const items = list.map(normItem).filter(Boolean).slice(0, 16);
    const t = (v, n) => (typeof v === "string" ? v.replace(/[<>]/g, "").trim().slice(0, n) : "");
    return { items, title: t(o.title, 60), message: t(o.message, 160) };
  }
  // the AI's text reply -> a plan (handles ```json fences and extra words around the JSON)
  function parseAIText(text) {
    let s = String(text || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    let o;
    try { o = JSON.parse(s); } catch (e) {
      const a = s.indexOf("{"), b = s.lastIndexOf("}");
      if (a < 0 || b <= a) return null;
      try { o = JSON.parse(s.slice(a, b + 1)); } catch (e2) { return null; }
    }
    return normPlan(o);
  }

  // ---------- built-in ideas (works with no AI at all) ----------
  const I = (anchor, kind, extra) => Object.assign({ anchor, shape: kind === "emoji" ? "" : kind }, extra || {});
  const RULES = [
    [/flower_crown|flowers?\s*(on|in)\s*(my\s*)?hair|\bdaisy|\bflowers?\b/, () => [-0.42, -0.21, 0, 0.21, 0.42].map((dx, i) => I("top_of_head", "flower", { dx, dy: 0.22 + Math.abs(dx) * 0.35, color: ["#ec4899", "#facc15", "#a855f7", "#f97316", "#ec4899"][i], scale: 0.17 })), "flowercrown"],
    [/\b(crown|king|queen|tiara|royal|princess|prince)\b/, () => [I("top_of_head", "crown", { color: "gold" })], "crown", "crown"],
    [/\b(party|birthday|new\s*year|celebrat)/, () => [I("top_of_head", "party_hat", { color: "#a855f7", color2: "#facc15", rotation: -12, dx: 0.12 }), I("forehead", "emoji", { emoji: "🎉", dx: -0.42, dy: -0.25, scale: 0.2 }), I("cheeks", "emoji", { emoji: "✨", dx: 0.05, scale: 0.14 })], "tophat"],
    [/\b(santa|christmas|elf)\b/, () => [I("top_of_head", "party_hat", { color: "#ef4444", color2: "#ffffff", rotation: -18, dx: 0.1 }), I("chin", "beard", { color: "#ffffff" })], "tophat"],
    [/\b(wizard|witch|magic)/, () => [I("top_of_head", "party_hat", { color: "#6d28d9", color2: "#facc15", scale: 0.6, dy: -0.12 }), I("forehead", "star", { color: "#facc15", scale: 0.12, dx: 0.3, dy: -0.05 })], "tophat"],
    [/\b(top\s*hat|fancy\s*hat|gentleman|magician)\b/, () => [I("top_of_head", "top_hat", { color: "#111111", color2: "#ef4444" })], "tophat"],
    [/\b(cap|baseball)\b/, () => [I("top_of_head", "emoji", { emoji: "🧢", scale: 0.7, dy: 0.06 })], "tophat"],
    [/\bhat\b/, () => [I("top_of_head", "top_hat", { color: "#111111", color2: "#a855f7" })], "", "tophat"],
    [/\b(sun\s*glasses|shades|cool)\b/, () => [I("eyes", "sunglasses", { color: "#111111" })], "shades"],
    [/\b(glasses|spectacles|specs|nerd|smart)\b/, () => [I("eyes", "glasses", { color: "#111111" })], "", "shades"],
    [/\bpirate/, () => [I("left_eye", "patch", { color: "#111111" }), I("upper_lip", "mustache", { color: "#3b2414" })], "patch"],
    [/\b(eye\s*patch|patch)\b/, () => [I("left_eye", "patch", { color: "#111111" })], "patch", "patch"],
    [/\b(mustache|moustache|tache)\b/, () => [I("upper_lip", "mustache", { color: "#3b2414" })], "stache"],
    [/\bbeard\b/, () => [I("chin", "beard", { color: "#3b2414" })]],
    [/\b(cat|kitty|kitten|meow)\b/, () => [I("head_sides", "cat_ear", { color: "#111111", color2: "#f9a8d4", rotation: -14 }), I("cheeks", "whiskers", { color: "#111111", dx: 0.06 }), I("nose", "triangle", { color: "#f472b6", rotation: 180, scale: 0.1, dy: 0.03 })], "whisk"],
    [/\b(tiger|leopard|cheetah)\b/, () => [I("head_sides", "cat_ear", { color: "#f97316", color2: "#111111", rotation: -14 }), I("cheeks", "stripes", { color: "#111111", dx: 0.04 }), I("cheeks", "whiskers", { color: "#111111", dx: 0.06 })], "whisk"],
    [/\b(lion)\b/, () => [I("face", "ring", { color: "#d97706", scale: 1.35, aspect: 1.15 }), I("nose", "triangle", { color: "#3b2414", rotation: 180, scale: 0.1 }), I("cheeks", "whiskers", { color: "#3b2414" })], "whisk"],
    [/\b(dog|puppy|doggy|woof)\b/, () => [I("ears", "dog_ear", { color: "#8b5a2b", dy: -0.2, dx: -0.02, rotation: 12 }), I("nose", "nose_ball", { color: "#111111", scale: 0.16 }), I("mouth", "tongue", { color: "#f472b6", dy: 0.07 })]],
    [/\b(bunny|rabbit|bunnies)\b/, () => [I("head_sides", "bunny_ear", { color: "#ffffff", color2: "#f9a8d4", rotation: -8, dy: -0.15, dx: -0.12 }), I("nose", "nose_ball", { color: "#f472b6", scale: 0.09 }), I("upper_lip", "teeth", { color: "#ffffff", dy: 0.12 }), I("cheeks", "whiskers", { color: "#555555" })], "whisk"],
    [/\b(bear|teddy|panda)\b/, () => [I("head_sides", "circle", { color: "#8b5a2b", scale: 0.26, dy: 0.05, dx: 0.02 }), I("nose", "nose_ball", { color: "#3b2414", scale: 0.13 })]],
    [/\bwhiskers?\b/, () => [I("cheeks", "whiskers", { color: "#111111", dx: 0.06 })], "", "whisk"],
    [/\bclown/, () => [I("nose", "nose_ball", { color: "#ef4444" }), I("cheeks", "blush", { color: "#ef4444" }), I("top_of_head", "party_hat", { color: "#22c55e", color2: "#facc15", rotation: 10, dx: -0.1 })], "nose"],
    [/\b(red\s*nose|round\s*nose|reindeer|rudolph)\b/, () => [I("nose", "nose_ball", { color: "#ef4444" })], "", "nose"],
    [/\b(face\s*paint|paint|stripes?|war\s*paint)\b/, (c) => [I("cheeks", "stripes", { color: c || "rainbow", dx: 0.04 })], "paint"],
    [/\brainbows?\b/, () => [I("forehead", "rainbow", { dy: -0.08 })], "", "paint"],
    [/\b(hearts?|love)\b/, (c) => [I("cheeks", "heart", { color: c || "#ef4444", dx: 0.04 }), I("forehead", "heart", { color: c || "#ec4899", scale: 0.12, dy: -0.1 })]],
    [/\b(stars?|sparkl|glitter|shiny|twinkl)/, (c) => [I("cheeks", "star", { color: c || "#facc15", dx: 0.05, rotation: 12 }), I("forehead", "star", { color: c || "#facc15", scale: 0.1, dx: 0.28, dy: -0.12 }), I("forehead", "star", { color: c || "#facc15", scale: 0.08, dx: -0.32, dy: -0.05 })]],
    [/\b(mask|superhero|super\s*hero|ninja|hero)\b/, (c) => [I("eyes", "mask", { color: c || "#111111" })]],
    [/\b(halo|angel)\b/, () => [I("top_of_head", "halo", { color: "#facc15", dy: -0.08 })]],
    [/\b(unicorn)\b/, () => [I("forehead", "horn", { color: "#f5f5f5", color2: "rainbow", scale: 0.22, dy: -0.38 }), I("cheeks", "star", { color: "#f9a8d4", scale: 0.12 })]],
    [/\b(horns?|devil|dragon|monster|goat)\b/, (c) => [I("head_sides", "horn", { color: c || "#ef4444", rotation: -18, dx: -0.08 })]],
    [/\b(blush|rosy|cute|shy)\b/, () => [I("cheeks", "blush", { color: "#f472b6" })]],
    [/\bbutterfl/, () => [I("cheeks", "emoji", { emoji: "🦋", scale: 0.2 })]],
    [/\b(alien|space|astronaut)\b/, () => [I("head_sides", "emoji", { emoji: "🛸", scale: 0.2, dy: -0.2 }), I("forehead", "star", { color: "#a3e635", scale: 0.1 })]],
    [/\b(snow|winter|frozen|ice)\b/, () => [I("cheeks", "emoji", { emoji: "❄️", scale: 0.14 }), I("forehead", "emoji", { emoji: "❄️", scale: 0.12, dx: -0.3 })]],
    [/\b(frog)\b/, () => [I("top_of_head", "emoji", { emoji: "🐸", scale: 0.5, dy: 0.12 })]],
    [/\b(robot)\b/, () => [I("eyes", "sunglasses", { color: "#94a3b8" }), I("top_of_head", "circle", { color: "#ef4444", scale: 0.1, dy: 0.05 })]],
    [/\b(lips|lipstick|kiss)\b/, () => [I("mouth", "heart", { color: "#ef4444", scale: 0.2, opacity: 0.85 })]],
  ];
  const COLOR_WORDS = Object.keys(NAMED).concat(["rainbow"]);
  function builtinPlan(text) {
    let s = " " + String(text || "").toLowerCase().replace(/flower\s*crown/g, "flower_crown") + " ";
    const pick = (s.match(new RegExp("\\b(" + COLOR_WORDS.join("|") + ")\\b")) || [])[1];
    const c = pick ? color(pick, "") : "";
    const out = [], used = new Set();
    for (const [re, make, tag, skipIf] of RULES) {
      if (skipIf && used.has(skipIf)) continue;
      if (!re.test(s)) continue;
      if (tag === "flowercrown" && s.includes("flower_crown")) used.add("crown");
      if (tag) used.add(tag);
      out.push(...make(c));
    }
    // emoji typed straight into the box go on the forehead and cheeks
    const emo = (String(text || "").match(/\p{Extended_Pictographic}(\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*/gu) || []).map(cleanEmoji).filter(Boolean).slice(0, 3);
    emo.forEach((e, i) => out.push(I(i === 0 ? "forehead" : "cheeks", "emoji", { emoji: e, scale: i === 0 ? 0.24 : 0.16, dy: i === 0 ? -0.08 : 0 })));
    // the same thing in the same spot twice (e.g. "pirate with a mustache") is drawn once
    const seen = new Set(), uniq = out.filter((it) => { if (["flower", "star", "heart", ""].includes(it.shape)) return true; const k = it.anchor + "|" + it.shape; if (seen.has(k)) return false; seen.add(k); return true; });
    return normPlan({ items: uniq });
  }

  // ---------- kid-safety for the typed request ----------
  const BAD_WORDS = /\b(blood\w*|gor(e|y)|guts|wounds?|scars?|cuts?|knife|knives|swords?|guns?|rifles?|pistols?|weapons?|bombs?|grenades?|bullets?|kill\w*|dead|corpse|skulls?|cigars?|cigarettes?|vap(e|es|ing)|smok\w*|beers?|wine|vodka|drunk|drugs?|weed|nazi\w*|swastika|kkk|naked|nude|sexy|sex|boobs?|butt|middle\s*finger)\b/i;
  function unsafe(text) { return BAD_WORDS.test(String(text || "")); }

  // ---------- AI prompt ----------
  function aiPrompt(req) {
    return `You design fun, friendly face decorations for a kids' camera app. The camera tracks the face live and draws your plan on top.
The user wants: "${String(req).replace(/["\\]/g, "'").slice(0, 160)}"
Return ONLY JSON: {"title":"2 to 5 word name for the look","items":[ ... up to 12 items ... ],"message":""}
Each item: {"anchor":one of ${JSON.stringify(ANCHORS.concat(Object.keys(PAIRS)))},
 "shape": one of ${JSON.stringify(SHAPES)} OR leave shape empty and give "emoji": one emoji character,
 "scale": size as a fraction of face width (crown 0.6, glasses 0.85, mask 0.95, nose 0.15, cheek heart 0.15, cat ear 0.34),
 "dx","dy": small nudges in face widths (-1..1; dy negative = up), "rotation": degrees, "color": "#rrggbb" or "rainbow", "color2": optional accent color}
Anchors: left/right are the person's own sides. cheeks, ears, head_sides and both_eyes place a mirrored pair (dx = outward). head_sides is the top corners of the head, for animal ears and horns. eyes is the middle between both eyes, for glasses and masks. top_of_head is just above the hairline, for hats, crowns and halos. face is the face center.
Prefer the built-in shapes (they look best); use emoji for things the shapes can't make. Never use letters, words or text. Keep it cute and kid-friendly: no blood, wounds, weapons, smoking, drinks or anything scary or rude. If the request isn't kid-friendly, return {"items":[],"message":"a short kind sentence suggesting a fun idea instead"}.`;
  }

  // ---------- drawing ----------
  function fillFor(ctx, c, s) {
    if (c !== "rainbow") return c;
    const g = ctx.createLinearGradient(-s / 2, 0, s / 2, 0);
    RAINBOW.forEach((col, i) => g.addColorStop(i / (RAINBOW.length - 1), col));
    return g;
  }
  function starPath(ctx, r, n, inner) { ctx.beginPath(); for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + (i * Math.PI) / n, rr = i % 2 ? r * inner : r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } ctx.closePath(); }
  function heartPath(ctx, s) {
    const h = s; ctx.beginPath(); ctx.moveTo(0, h * 0.35);
    ctx.bezierCurveTo(-h * 0.6, -h * 0.05, -h * 0.35, -h * 0.55, 0, -h * 0.2);
    ctx.bezierCurveTo(h * 0.35, -h * 0.55, h * 0.6, -h * 0.05, 0, h * 0.35); ctx.closePath();
  }
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
  function ellipse(ctx, x, y, rx, ry, rot) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), rot || 0, 0, Math.PI * 2); }

  // draws one shape centered at 0,0 with size s (pixels)
  function drawShape(ctx, it, s) {
    const c = fillFor(ctx, it.color, s), c2 = it.color2 ? fillFor(ctx, it.color2, s) : null, asp = it.aspect || 0;
    ctx.fillStyle = c; ctx.strokeStyle = c; ctx.lineCap = "round"; ctx.lineJoin = "round";
    const shade = () => { ctx.shadowColor = "rgba(0,0,0,.25)"; ctx.shadowBlur = s * 0.06; ctx.shadowOffsetY = s * 0.02; };
    switch (it.kind) {
      case "circle": ellipse(ctx, 0, 0, s / 2, (s / 2) * (asp || 1)); ctx.fill(); break;
      case "ellipse": ellipse(ctx, 0, 0, s / 2, (s / 2) * (asp || 0.6)); ctx.fill(); break;
      case "rect": rr(ctx, -s / 2, -(s * (asp || 0.6)) / 2, s, s * (asp || 0.6), s * 0.08); ctx.fill(); break;
      case "triangle": ctx.beginPath(); ctx.moveTo(0, -s / 2); ctx.lineTo(s / 2, s * 0.4); ctx.lineTo(-s / 2, s * 0.4); ctx.closePath(); ctx.fill(); break;
      case "star": shade(); starPath(ctx, s / 2, 5, 0.45); ctx.fill(); break;
      case "heart": shade(); heartPath(ctx, s); ctx.fill(); break;
      case "ring": ctx.lineWidth = s * 0.12; ellipse(ctx, 0, 0, s / 2, (s / 2) * (asp || 1)); ctx.stroke(); break;
      case "stripes": for (let i = 0; i < 3; i++) { ctx.fillStyle = it.color === "rainbow" ? RAINBOW[(i * 2) % 6] : c; rr(ctx, -s / 2 + i * s * 0.08, -s * 0.32 + i * s * 0.3, s * (0.95 - i * 0.12), s * 0.12, s * 0.06); ctx.fill(); } break;
      case "patch":
        ctx.lineWidth = Math.max(2, s * 0.06); ctx.strokeStyle = c;
        ctx.beginPath(); ctx.moveTo(-s * 1.1, -s * 0.9); ctx.lineTo(s * 1.6, s * 0.35); ctx.stroke();
        shade(); ellipse(ctx, 0, 0, s * 0.5, s * 0.42); ctx.fill(); break;
      case "mustache":
        shade();
        for (const d of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, -s * 0.05); ctx.bezierCurveTo(d * s * 0.15, -s * 0.22, d * s * 0.38, -s * 0.12, d * s * 0.5, -s * 0.2); ctx.bezierCurveTo(d * s * 0.42, s * 0.1, d * s * 0.15, s * 0.12, 0, s * 0.05); ctx.closePath(); ctx.fill(); }
        break;
      case "beard":
        shade(); ctx.beginPath(); ctx.moveTo(-s * 0.5, -s * 0.45); ctx.quadraticCurveTo(-s * 0.48, s * 0.25, 0, s * 0.32); ctx.quadraticCurveTo(s * 0.48, s * 0.25, s * 0.5, -s * 0.45);
        ctx.quadraticCurveTo(s * 0.32, -s * 0.05, s * 0.15, -s * 0.12); ctx.quadraticCurveTo(0, -s * 0.02, -s * 0.15, -s * 0.12); ctx.quadraticCurveTo(-s * 0.32, -s * 0.05, -s * 0.5, -s * 0.45); ctx.closePath(); ctx.fill(); break;
      case "whiskers":
        // drawn for the left cheek, pointing outward (left); the mirrored copy covers the right cheek
        ctx.lineWidth = Math.max(1.5, s * 0.03);
        for (const a of [-0.25, 0, 0.25]) { ctx.beginPath(); ctx.moveTo(s * 0.25, a * s * 0.25); ctx.lineTo(-s * 0.6, a * s * 0.9); ctx.stroke(); }
        break;
      case "glasses":
      case "sunglasses": {
        const r = s * 0.22, gap = s * 0.27, sun = it.kind === "sunglasses";
        ctx.lineWidth = Math.max(2, s * 0.035);
        for (const d of [-1, 1]) {
          if (sun) { rr(ctx, d * gap - r * 1.05, -r * 0.8, r * 2.1, r * 1.6, r * 0.55); ctx.globalAlpha *= 0.92; ctx.fill(); ctx.globalAlpha /= 0.92; ctx.stroke(); }
          else { ellipse(ctx, d * gap, 0, r, r * 0.88); ctx.fillStyle = "rgba(200,230,255,.18)"; ctx.fill(); ctx.fillStyle = c; ctx.stroke(); }
        }
        ctx.beginPath(); ctx.moveTo(-gap + r, -r * 0.2); ctx.quadraticCurveTo(0, -r * 0.55, gap - r, -r * 0.2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-gap - r * 1.05, -r * 0.3); ctx.lineTo(-s * 0.56, -r * 0.45); ctx.moveTo(gap + r * 1.05, -r * 0.3); ctx.lineTo(s * 0.56, -r * 0.45); ctx.stroke();
        if (sun) { ctx.fillStyle = "rgba(255,255,255,.35)"; for (const d of [-1, 1]) { ellipse(ctx, d * gap - r * 0.4, -r * 0.3, r * 0.25, r * 0.12, -0.5); ctx.fill(); } }
        break;
      }
      case "mask": {
        shade(); ctx.beginPath();
        ctx.moveTo(-s * 0.5, -s * 0.1); ctx.quadraticCurveTo(-s * 0.45, -s * 0.24, -s * 0.2, -s * 0.2); ctx.quadraticCurveTo(0, -s * 0.16, s * 0.2, -s * 0.2);
        ctx.quadraticCurveTo(s * 0.45, -s * 0.24, s * 0.5, -s * 0.1); ctx.quadraticCurveTo(s * 0.45, s * 0.16, s * 0.2, s * 0.13); ctx.quadraticCurveTo(0, s * 0.05, -s * 0.2, s * 0.13);
        ctx.quadraticCurveTo(-s * 0.45, s * 0.16, -s * 0.5, -s * 0.1); ctx.closePath();
        for (const d of [-1, 1]) { ctx.moveTo(d * s * 0.2 + s * 0.11, -s * 0.03); ctx.ellipse(d * s * 0.2, -s * 0.03, s * 0.11, s * 0.075, 0, 0, Math.PI * 2); }
        ctx.fill("evenodd"); break;
      }
      case "cat_ear":
        shade(); ctx.beginPath(); ctx.moveTo(-s * 0.45, s * 0.4); ctx.quadraticCurveTo(-s * 0.3, -s * 0.2, 0, -s * 0.55); ctx.quadraticCurveTo(s * 0.3, -s * 0.2, s * 0.45, s * 0.4); ctx.closePath(); ctx.fill();
        ctx.shadowColor = "transparent"; ctx.fillStyle = c2 || "#f9a8d4"; ctx.beginPath(); ctx.moveTo(-s * 0.25, s * 0.32); ctx.quadraticCurveTo(-s * 0.15, -s * 0.05, 0, -s * 0.3); ctx.quadraticCurveTo(s * 0.15, -s * 0.05, s * 0.25, s * 0.32); ctx.closePath(); ctx.fill(); break;
      case "bunny_ear":
        shade(); ellipse(ctx, 0, -s * 0.5, s * 0.28, s * 0.9); ctx.fill(); ctx.shadowColor = "transparent";
        ctx.fillStyle = c2 || "#f9a8d4"; ellipse(ctx, 0, -s * 0.45, s * 0.14, s * 0.7); ctx.fill(); break;
      case "dog_ear":
        shade(); ellipse(ctx, 0, s * 0.25, s * 0.28, s * 0.62, 0.15); ctx.fill(); break;
      case "horn": {
        shade(); ctx.beginPath(); ctx.moveTo(-s * 0.3, s * 0.5); ctx.quadraticCurveTo(-s * 0.2, -s * 0.2, s * 0.15, -s * 0.75); ctx.quadraticCurveTo(s * 0.05, -s * 0.1, s * 0.3, s * 0.5); ctx.closePath(); ctx.fill();
        if (c2) { ctx.shadowColor = "transparent"; ctx.strokeStyle = c2; ctx.lineWidth = s * 0.06; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-s * 0.22 + i * s * 0.08, s * (0.25 - i * 0.28)); ctx.lineTo(s * 0.2 - i * s * 0.03, s * (0.15 - i * 0.28)); ctx.stroke(); } }
        break;
      }
      case "crown": {
        shade(); const w = s, h = s * 0.55; ctx.beginPath(); ctx.moveTo(-w / 2, h / 2); ctx.lineTo(-w / 2, -h * 0.1); ctx.lineTo(-w * 0.3, h * 0.12); ctx.lineTo(-w * 0.15, -h / 2); ctx.lineTo(0, h * 0.05); ctx.lineTo(w * 0.15, -h / 2); ctx.lineTo(w * 0.3, h * 0.12); ctx.lineTo(w / 2, -h * 0.1); ctx.lineTo(w / 2, h / 2); ctx.closePath(); ctx.fill();
        ctx.shadowColor = "transparent"; ctx.fillStyle = "rgba(0,0,0,.12)"; ctx.fillRect(-w / 2, h * 0.3, w, h * 0.2);
        [["#ef4444", -0.3], ["#3b82f6", 0], ["#22c55e", 0.3]].forEach(([g, x]) => { ctx.fillStyle = g; ellipse(ctx, w * x, h * 0.32, h * 0.1, h * 0.1); ctx.fill(); });
        for (const x of [-0.5, -0.15, 0.15, 0.5]) { ctx.fillStyle = "#fff7d6"; ellipse(ctx, w * x, x === -0.5 || x === 0.5 ? -h * 0.12 : -h / 2, h * 0.07, h * 0.07); ctx.fill(); }
        break;
      }
      case "top_hat": {
        shade(); const w = s; rr(ctx, -w / 2, s * 0.22, w, s * 0.12, s * 0.06); ctx.fill(); rr(ctx, -w * 0.32, -s * 0.5, w * 0.64, s * 0.76, s * 0.04); ctx.fill();
        ctx.shadowColor = "transparent"; ctx.fillStyle = c2 || "#ef4444"; ctx.fillRect(-w * 0.32, s * 0.08, w * 0.64, s * 0.1); break;
      }
      case "party_hat": {
        shade(); ctx.beginPath(); ctx.moveTo(0, -s * 0.6); ctx.lineTo(s * 0.4, s * 0.5); ctx.quadraticCurveTo(0, s * 0.62, -s * 0.4, s * 0.5); ctx.closePath(); ctx.fill();
        ctx.save(); ctx.clip(); ctx.shadowColor = "transparent"; ctx.fillStyle = c2 || "#facc15"; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(-s * 0.6, s * (-0.25 + i * 0.25)); ctx.lineTo(s * 0.6, s * (-0.45 + i * 0.25)); ctx.lineTo(s * 0.6, s * (-0.37 + i * 0.25)); ctx.lineTo(-s * 0.6, s * (-0.17 + i * 0.25)); ctx.fill(); } ctx.restore();
        ctx.fillStyle = c2 || "#facc15"; ellipse(ctx, 0, -s * 0.6, s * 0.09, s * 0.09); ctx.fill(); break;
      }
      case "halo":
        ctx.shadowColor = typeof c === "string" ? c : "#facc15"; ctx.shadowBlur = s * 0.15; ctx.lineWidth = s * 0.07; ellipse(ctx, 0, 0, s / 2, s * 0.13); ctx.stroke(); break;
      case "nose_ball": {
        shade(); ellipse(ctx, 0, 0, s / 2, s / 2); ctx.fill(); ctx.shadowColor = "transparent";
        ctx.fillStyle = "rgba(255,255,255,.55)"; ellipse(ctx, -s * 0.15, -s * 0.17, s * 0.13, s * 0.09, -0.6); ctx.fill(); break;
      }
      case "flower":
        shade(); for (let i = 0; i < 5; i++) { const a = (i * 2 * Math.PI) / 5; ellipse(ctx, Math.cos(a) * s * 0.26, Math.sin(a) * s * 0.26, s * 0.24, s * 0.24); ctx.fill(); }
        ctx.shadowColor = "transparent"; ctx.fillStyle = c2 || "#fff7a8"; ellipse(ctx, 0, 0, s * 0.2, s * 0.2); ctx.fill(); break;
      case "rainbow":
        ctx.lineWidth = s * 0.07; RAINBOW.forEach((col, i) => { ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(0, s * 0.3, s * (0.5 - i * 0.07), Math.PI, 2 * Math.PI); ctx.stroke(); }); break;
      case "blush": {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s / 2); const base = typeof it.color === "string" && it.color[0] === "#" ? it.color : "#f472b6";
        g.addColorStop(0, base); g.addColorStop(1, base + "00"); ctx.fillStyle = base.length === 7 ? g : base; ellipse(ctx, 0, 0, s / 2, s * 0.32); ctx.fill(); break;
      }
      case "teeth":
        ctx.strokeStyle = "rgba(0,0,0,.35)"; ctx.lineWidth = Math.max(1, s * 0.04); for (const d of [-1, 1]) { rr(ctx, d > 0 ? 0 : -s * 0.42, -s * 0.25, s * 0.42, s * 0.6, s * 0.08); ctx.fill(); ctx.stroke(); } break;
      case "tongue":
        shade(); ctx.beginPath(); ctx.moveTo(-s * 0.4, -s * 0.4); ctx.lineTo(s * 0.4, -s * 0.4); ctx.lineTo(s * 0.4, s * 0.15); ctx.quadraticCurveTo(s * 0.4, s * 0.55, 0, s * 0.55); ctx.quadraticCurveTo(-s * 0.4, s * 0.55, -s * 0.4, s * 0.15); ctx.closePath(); ctx.fill();
        ctx.shadowColor = "transparent"; ctx.strokeStyle = "rgba(0,0,0,.2)"; ctx.lineWidth = s * 0.05; ctx.beginPath(); ctx.moveTo(0, -s * 0.3); ctx.lineTo(0, s * 0.25); ctx.stroke(); break;
    }
  }
  const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji","Twemoji Mozilla",sans-serif';
  // draws a whole plan on one face pose
  function drawPlan(ctx, plan, pose) {
    if (!plan || !pose) return;
    for (const it of plan.items) {
      const spots = PAIRS[it.anchor] ? [[PAIRS[it.anchor][0], 1], [PAIRS[it.anchor][1], -1]] : [[it.anchor, 0]];
      for (const [a, side] of spots) {
        const p = pose.pts[a]; if (!p) continue;
        const fw = pose.fw, s = it.scale * fw;
        // pair items: dx is outward (left side = toward picture-left); single items: dx is toward picture-right
        const dxp = side ? (side > 0 ? -1 : 1) * it.dx : it.dx;
        const x = p.x + pose.ux.x * dxp * fw + pose.uy.x * it.dy * fw, y = p.y + pose.ux.y * dxp * fw + pose.uy.y * it.dy * fw;
        ctx.save();
        ctx.translate(x, y); ctx.rotate(pose.ang); if (side < 0) ctx.scale(-1, 1); ctx.rotate((it.rotation * Math.PI) / 180);
        ctx.globalAlpha = it.opacity;
        if (it.kind === "emoji") { ctx.font = Math.round(s) + "px " + EMOJI_FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(it.emoji, 0, s * 0.05); }
        else drawShape(ctx, it, s);
        ctx.restore();
      }
    }
  }

  const FD = { ANCHORS, PAIRS, SHAPES, anchorName, poseFromLandmarks, poseFromPoints, centerPose, blendPose, normItem, normPlan, parseAIText, builtinPlan, unsafe, aiPrompt, drawPlan, cleanEmoji, color };
  if (typeof module !== "undefined" && module.exports) module.exports = FD; else root.FD = FD;
})(typeof window !== "undefined" ? window : globalThis);
