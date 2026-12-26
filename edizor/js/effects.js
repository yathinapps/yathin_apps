/* Edizor effects library. Every visual effect is a list of shader passes (see render.js kinds K),
   so the preview and the exported MP4 run the exact same code.
   cat: beat (short hits for beat edits) · style (looks) · motion · speed (velocity ramps) · transition · text (text animations) */

// shader kinds (must match render.js)
export const K = { COPY: 0, XF: 1, COLOR: 2, FLASH: 3, BLUR: 4, RGB: 5, GLITCH: 6, VHS: 7, BURN: 8, BOX: 9, VIG: 10, PIX: 11, MIRROR: 12, KALEI: 13, WAVE: 14, GRAIN: 15,
  BULGE: 16, SWIRL: 17, DUO: 18, EDGE: 19, POSTER: 20, ALPHA: 21, WIPE: 22, CRT: 23, POP: 24, ZBLUR: 25, TILES: 26, LEAK: 27, SHARP: 28, GLOW: 29, MAP: 30, STATIC: 31 };

const PI = Math.PI;
const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
// envelopes, p = 0..1 through the effect
export const env = {
  hit: p => p < .08 ? p / .08 : Math.exp(-(p - .08) * 6),
  dec: p => (1 - p) * (1 - p),
  bell: p => Math.sin(PI * cl(p)),
  up: p => cl(p),
  down: p => 1 - cl(p),
  ease: p => p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2,
  out: p => 1 - Math.pow(1 - cl(p), 3),
  back: p => { const c1 = 1.70158, c3 = c1 + 1; p = cl(p); return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2) },
};
// smooth pseudo-random noise for shakes
function n1(x, s) { const i = Math.floor(x), f = x - i, h = k => { const v = Math.sin((k + s * 13.37) * 127.1) * 43758.5453; return v - Math.floor(v) }; const u = f * f * (3 - 2 * f); return (h(i) * (1 - u) + h(i + 1) * u) * 2 - 1 }

// pass builders
const xf = (s = 1, x = 0, y = 0, r = 0, mirror = 0) => ({ k: K.XF, a: [s, x, y, r], b: [mirror, 0, 0, 0] });
const color = (br = 0, ct = 1, sat = 1, hue = 0, tint = 0, inv = 0, sep = 0, tc = [1, 1, 1]) => ({ k: K.COLOR, a: [br, ct, sat, hue], b: [tint, inv, sep, 0], c: tc });
const flash = (amt, c = [1, 1, 1], add = 0) => ({ k: K.FLASH, a: [amt, 0, 0, 0], b: [add, 0, 0, 0], c });
const blur = (px, dx = 0, dy = 0) => ({ k: K.BLUR, a: [px, dx, dy, 0] });
const rgb = (amt, ang = 0) => ({ k: K.RGB, a: [amt, ang, 0, 0] });
const P = (k, a = [0, 0, 0, 0], extra = {}) => Object.assign({ k, a }, extra);
const shakeXf = (amp, t, seed, rot = 0) => xf(1 + amp * 1.2, n1(t * 28, seed) * amp, n1(t * 31, seed + 5) * amp, rot ? n1(t * 22, seed + 9) * rot : 0);

export const EFFECTS = [
  // ───────── BEAT (hard-cut hits) ─────────
  { id: 'flash', name: 'Flash', cat: 'beat', ic: '⚡', d: .3, fx: (p, I) => [flash(I * env.dec(p))] },
  { id: 'flash_black', name: 'Black flash', cat: 'beat', ic: '⬛', d: .3, fx: (p, I) => [flash(I * env.dec(p), [0, 0, 0])] },
  { id: 'flash_pink', name: 'Color flash', cat: 'beat', ic: '🌸', d: .35, fx: (p, I) => [flash(I * .8 * env.dec(p), [1, .25, .7], 1)] },
  { id: 'double_flash', name: 'Double flash', cat: 'beat', ic: '💥', d: .45, fx: (p, I) => [flash(I * (p < .5 ? env.dec(p * 2) : env.dec((p - .5) * 2) * .8))] },
  { id: 'strobe', name: 'Strobe', cat: 'beat', ic: '🔦', d: .6, fx: (p, I, c) => [flash(I * (Math.floor(c.lt * 24) % 2 ? .9 : 0))] },
  { id: 'shake', name: 'Shake', cat: 'beat', ic: '📳', d: .4, fx: (p, I, c) => [shakeXf(.025 * I * env.dec(p), c.lt, c.seed)] },
  { id: 'shake_hard', name: 'Hard shake', cat: 'beat', ic: '🫨', d: .5, fx: (p, I, c) => [shakeXf(.06 * I * env.dec(p), c.lt, c.seed, .08 * I * env.dec(p))] },
  { id: 'zoom_punch', name: 'Zoom punch', cat: 'beat', ic: '🔍', d: .35, fx: (p, I) => [xf(1 + .22 * I * env.hit(p))] },
  { id: 'zoom_punch_out', name: 'Zoom out punch', cat: 'beat', ic: '🔭', d: .35, fx: (p, I) => [xf(1 + .3 * I * env.dec(p), 0, 0, 0, 1)] },
  { id: 'zoom_pulse', name: 'Zoom pulse', cat: 'beat', ic: '💓', d: .4, fx: (p, I) => [xf(1 + .12 * I * env.bell(p))] },
  { id: 'glitch_hit', name: 'Glitch', cat: 'beat', ic: '👾', d: .35, fx: (p, I, c) => [P(K.GLITCH, [I * env.dec(p), 24, 0, 0], { seed: Math.floor(c.lt * 30) + c.seed })] },
  { id: 'rgb_split', name: 'RGB split', cat: 'beat', ic: '🌈', d: .35, fx: (p, I) => [rgb(.035 * I * env.dec(p))] },
  { id: 'color_pop_hit', name: 'Color pop', cat: 'beat', ic: '🎨', d: .4, fx: (p, I) => [color(.06 * I * env.dec(p), 1 + .35 * I * env.dec(p), 1 + 1.2 * I * env.dec(p))] },
  { id: 'blur_hit', name: 'Blur hit', cat: 'beat', ic: '🌫️', d: .35, fx: (p, I) => [blur(14 * I * env.dec(p))] },
  { id: 'spin_hit', name: 'Spin', cat: 'beat', ic: '🌀', d: .45, fx: (p, I) => [xf(1 + .25 * env.bell(p), 0, 0, 2 * PI * env.ease(p) * I, 1)] },
  { id: 'camera_kick', name: 'Camera kick', cat: 'beat', ic: '🎥', d: .35, fx: (p, I) => [xf(1.08, .05 * I * env.dec(p), -.03 * I * env.dec(p), .03 * I * env.dec(p))] },
  { id: 'tilt_hit', name: 'Tilt', cat: 'beat', ic: '📐', d: .4, fx: (p, I) => [xf(1.15, 0, 0, .12 * I * env.dec(p))] },
  { id: 'invert_flash', name: 'Invert flash', cat: 'beat', ic: '🔄', d: .25, fx: (p, I) => [color(0, 1, 1, 0, 0, p < .5 ? I : 0)] },
  { id: 'exposure_punch', name: 'Exposure punch', cat: 'beat', ic: '☀️', d: .35, fx: (p, I) => [color(.35 * I * env.dec(p), 1 + .5 * I * env.dec(p), 1)] },
  { id: 'pixel_hit', name: 'Pixel hit', cat: 'beat', ic: '🟩', d: .35, fx: (p, I) => p > .7 ? [] : [P(K.PIX, [Math.max(12, 120 - 100 * I * env.dec(p)), 0, 0, 0])] },
  { id: 'wave_hit', name: 'Wave hit', cat: 'beat', ic: '🌊', d: .45, fx: (p, I, c) => [P(K.WAVE, [.03 * I * env.dec(p), 18, 12, 1])] },
  { id: 'kaleido_hit', name: 'Kaleido hit', cat: 'beat', ic: '🔯', d: .3, fx: (p, I) => p > .6 ? [] : [P(K.KALEI, [6, p * 2, 0, 0])] },
  { id: 'mirror_hit', name: 'Mirror hit', cat: 'beat', ic: '🪞', d: .3, fx: (p, I) => p > .6 ? [] : [P(K.MIRROR, [2, 0, 0, 0])] },
  { id: 'split_hit', name: 'Split screen hit', cat: 'beat', ic: '🔲', d: .35, fx: (p, I) => p > .65 ? [] : [P(K.TILES, [p < .3 ? 2 : 3, 0, 0, 0])] },
  { id: 'chroma_zoom', name: 'Chroma zoom', cat: 'beat', ic: '🎯', d: .4, fx: (p, I) => [xf(1 + .18 * I * env.hit(p)), rgb(.03 * I * env.dec(p), .5)] },
  { id: 'hue_hit', name: 'Hue shift', cat: 'beat', ic: '🦄', d: .4, fx: (p, I) => [color(0, 1, 1.2, PI * I * env.dec(p))] },
  { id: 'zoomblur_hit', name: 'Zoom blur', cat: 'beat', ic: '💨', d: .4, fx: (p, I) => [P(K.ZBLUR, [.25 * I * env.dec(p), 0, 0, 0])] },
  { id: 'bulge_hit', name: 'Bulge', cat: 'beat', ic: '🫧', d: .4, fx: (p, I) => [P(K.BULGE, [.7 * I * env.bell(p), .6, 0, 0])] },
  { id: 'static_hit', name: 'TV static', cat: 'beat', ic: '📺', d: .3, fx: (p, I, c) => [P(K.STATIC, [.8 * I * env.dec(p), 0, 0, 0], { seed: c.lt * 60 })] },
  { id: 'shake_flash', name: 'Shake + flash', cat: 'beat', ic: '🥁', d: .45, fx: (p, I, c) => [shakeXf(.035 * I * env.dec(p), c.lt, c.seed), flash(.8 * I * env.dec(p * 1.6))] },
  { id: 'vhs_hit', name: 'VHS hit', cat: 'beat', ic: '📼', d: .45, fx: (p, I, c) => [P(K.VHS, [I * env.dec(p), 0, 0, 0], { seed: c.lt })] },
  { id: 'letterbox_hit', name: 'Letterbox snap', cat: 'beat', ic: '🎞️', d: .5, fx: (p, I) => [P(K.BOX, [.16 * I * env.bell(p), 0, 0, 0])] },
  { id: 'bw_hit', name: 'B&W hit', cat: 'beat', ic: '⚪', d: .35, fx: (p, I) => [color(0, 1.3, 1 - I * (p < .7 ? 1 : 0))] },
  { id: 'glow_hit', name: 'Glow hit', cat: 'beat', ic: '✨', d: .4, fx: (p, I) => [P(K.GLOW, [1.2 * I * env.dec(p), 10, 0, 0])] },

  // ───────── STYLE (looks, usually the whole clip) ─────────
  { id: 'vhs', name: 'VHS', cat: 'style', ic: '📼', whole: 1, fx: (p, I, c) => [P(K.VHS, [.55 * I, 0, 0, 0], { seed: c.lt })] },
  { id: 'film_burn', name: 'Film burn', cat: 'style', ic: '🔥', whole: 1, fx: (p, I, c) => [P(K.BURN, [I, c.lt * .35, 0, 0])] },
  { id: 'grain', name: 'Film grain', cat: 'style', ic: '🌾', whole: 1, fx: (p, I, c) => [P(K.GRAIN, [.18 * I, 0, 0, 0], { seed: Math.floor(c.lt * 24) })] },
  { id: 'bw', name: 'Black & white', cat: 'style', ic: '🖤', whole: 1, fx: (p, I) => [color(0, 1.05, 1 - I)] },
  { id: 'sepia', name: 'Sepia', cat: 'style', ic: '🟤', whole: 1, fx: (p, I) => [color(0, 1, 1, 0, 0, 0, I)] },
  { id: 'vintage', name: 'Vintage', cat: 'style', ic: '📷', whole: 1, fx: (p, I, c) => [color(.03, .9, .7, 0, 0, 0, .45 * I), P(K.VIG, [.7 * I, .5, 0, 0]), P(K.GRAIN, [.12 * I, 0, 0, 0], { seed: Math.floor(c.lt * 24) })] },
  { id: 'cool', name: 'Cool tone', cat: 'style', ic: '🧊', whole: 1, fx: (p, I) => [color(0, 1.05, 1, 0, .25 * I, 0, 0, [.35, .6, 1])] },
  { id: 'warm', name: 'Warm tone', cat: 'style', ic: '🌅', whole: 1, fx: (p, I) => [color(.02, 1.05, 1.1, 0, .22 * I, 0, 0, [1, .62, .3])] },
  { id: 'contrast', name: 'High contrast', cat: 'style', ic: '◐', whole: 1, fx: (p, I) => [color(0, 1 + .5 * I, 1 + .2 * I)] },
  { id: 'faded', name: 'Faded', cat: 'style', ic: '🌁', whole: 1, fx: (p, I) => [color(.08 * I, 1 - .3 * I, 1 - .35 * I)] },
  { id: 'neon', name: 'Neon', cat: 'style', ic: '💜', whole: 1, fx: (p, I) => [color(0, 1.2, 1 + .9 * I), P(K.GLOW, [.6 * I, 8, 0, 0])] },
  { id: 'duo_purple', name: 'Duotone purple', cat: 'style', ic: '🟣', whole: 1, fx: (p, I) => [P(K.DUO, [I, 0, 0, 0], { c: [.12, .02, .3], c2: [1, .55, .95] })] },
  { id: 'duo_sunset', name: 'Duotone sunset', cat: 'style', ic: '🟠', whole: 1, fx: (p, I) => [P(K.DUO, [I, 0, 0, 0], { c: [.25, .02, .2], c2: [1, .8, .3] })] },
  { id: 'comic', name: 'Comic', cat: 'style', ic: '💬', whole: 1, fx: (p, I) => [P(K.POSTER, [5, 0, 0, 0]), P(K.EDGE, [I, 2, 0, 0])] },
  { id: 'sketch', name: 'Sketch', cat: 'style', ic: '✏️', whole: 1, fx: (p, I) => [P(K.EDGE, [I, 0, 0, 0])] },
  { id: 'posterize', name: 'Posterize', cat: 'style', ic: '🖼️', whole: 1, fx: (p, I) => [P(K.POSTER, [Math.round(8 - 5 * I), 0, 0, 0])] },
  { id: 'pixelate', name: 'Pixel art', cat: 'style', ic: '👾', whole: 1, fx: (p, I) => [P(K.PIX, [Math.round(140 - 90 * I), 0, 0, 0])] },
  { id: 'crt', name: 'CRT TV', cat: 'style', ic: '📺', whole: 1, fx: (p, I) => [P(K.CRT, [I, .12, 0, 0])] },
  { id: 'vignette', name: 'Vignette', cat: 'style', ic: '⭕', whole: 1, fx: (p, I) => [P(K.VIG, [I, .45, 0, 0])] },
  { id: 'cinematic', name: 'Cinematic', cat: 'style', ic: '🎬', whole: 1, fx: (p, I) => [color(0, 1.1, .9, 0, .12 * I, 0, 0, [.2, .7, .8]), P(K.BOX, [.12 * I, 0, 0, 0])] },
  { id: 'mirror', name: 'Mirror', cat: 'style', ic: '🪞', whole: 1, fx: () => [P(K.MIRROR, [2, 0, 0, 0])] },
  { id: 'kaleido', name: 'Kaleidoscope', cat: 'style', ic: '🔯', whole: 1, fx: (p, I, c) => [P(K.KALEI, [4 + Math.round(4 * I), c.lt * .2, 0, 0])] },
  { id: 'fisheye', name: 'Fisheye', cat: 'style', ic: '🐟', whole: 1, fx: (p, I) => [P(K.BULGE, [.6 * I, .9, 0, 0])] },
  { id: 'swirl', name: 'Swirl', cat: 'style', ic: '🍥', whole: 1, fx: (p, I, c) => [P(K.SWIRL, [2.5 * I * Math.sin(c.lt * 1.3), .6, 0, 0])] },
  { id: 'heat', name: 'Heat wave', cat: 'style', ic: '🥵', whole: 1, fx: (p, I, c) => [P(K.WAVE, [.006 * I, 30, 6, 0])] },
  { id: 'dreamy', name: 'Dreamy glow', cat: 'style', ic: '☁️', whole: 1, fx: (p, I) => [P(K.GLOW, [.9 * I, 16, 0, 0]), color(.03, .95, .9)] },
  { id: 'light_leak', name: 'Light leak', cat: 'style', ic: '🌇', whole: 1, fx: (p, I, c) => [P(K.LEAK, [.8 * I, c.lt * .25, 0, 0], { c: [1, .45, .15] })] },
  { id: 'negative', name: 'Negative', cat: 'style', ic: '🔄', whole: 1, fx: (p, I) => [color(0, 1, 1, 0, 0, I)] },
  { id: 'pop_red', name: 'Color pop red', cat: 'style', ic: '🔴', whole: 1, fx: (p, I) => [P(K.POP, [.09, I, 0, 0], { c: [1, 0, 0] })] },
  { id: 'pop_blue', name: 'Color pop blue', cat: 'style', ic: '🔵', whole: 1, fx: (p, I) => [P(K.POP, [.1, I, 0, 0], { c: [0, .35, 1] })] },
  { id: 'sharpen', name: 'Sharpen', cat: 'style', ic: '🔪', whole: 1, fx: (p, I) => [P(K.SHARP, [1.2 * I, 0, 0, 0])] },
  { id: 'glitchy', name: 'Glitchy', cat: 'style', ic: '🤖', whole: 1, fx: (p, I, c) => { const on = n1(c.lt * 7, c.seed) > .35; return [P(K.GLITCH, [on ? .7 * I : .08 * I, 20, 0, 0], { seed: Math.floor(c.lt * 20) + c.seed })] } },
  { id: 'rgb_drift', name: 'RGB drift', cat: 'style', ic: '🌈', whole: 1, fx: (p, I, c) => [rgb(.012 * I * (1 + Math.sin(c.lt * 3)), c.lt)] },
  { id: 'night_vision', name: 'Night vision', cat: 'style', ic: '🟢', whole: 1, fx: (p, I, c) => [P(K.MAP, [I, 1, 0, 0]), P(K.GRAIN, [.15, 0, 0, 0], { seed: Math.floor(c.lt * 24) }), P(K.VIG, [.8, .4, 0, 0])] },
  { id: 'thermal', name: 'Thermal', cat: 'style', ic: '🌡️', whole: 1, fx: (p, I) => [P(K.MAP, [I, 0, 0, 0])] },
  { id: 'neon_edges', name: 'Neon edges', cat: 'style', ic: '⚡', whole: 1, fx: (p, I) => [P(K.EDGE, [I, 1, 0, 0])] },
  { id: 'split4', name: '4-way split', cat: 'style', ic: '🔳', whole: 1, fx: () => [P(K.TILES, [2, 0, 0, 0])] },
  { id: 'noir', name: 'Noir', cat: 'style', ic: '🕵️', whole: 1, fx: (p, I) => [color(-.02, 1.45, 1 - I), P(K.VIG, [.9 * I, .4, 0, 0])] },

  // ───────── MOTION ─────────
  { id: 'ken_in', name: 'Ken Burns in', cat: 'motion', ic: '➕', whole: 1, fx: (p, I) => [xf(1 + .18 * I * p)] },
  { id: 'ken_out', name: 'Ken Burns out', cat: 'motion', ic: '➖', whole: 1, fx: (p, I) => [xf(1 + .18 * I * (1 - p))] },
  { id: 'pan_left', name: 'Pan left', cat: 'motion', ic: '⬅️', whole: 1, fx: (p, I) => [xf(1.2, .08 * I * (1 - 2 * p), 0)] },
  { id: 'pan_right', name: 'Pan right', cat: 'motion', ic: '➡️', whole: 1, fx: (p, I) => [xf(1.2, -.08 * I * (1 - 2 * p), 0)] },
  { id: 'slow_spin', name: 'Slow spin', cat: 'motion', ic: '🔃', whole: 1, fx: (p, I) => [xf(1.45, 0, 0, .35 * I * (p - .5))] },
  { id: 'drift', name: 'Floaty drift', cat: 'motion', ic: '🎈', whole: 1, fx: (p, I, c) => [xf(1.08, .02 * I * Math.sin(c.lt * .9), .02 * I * Math.cos(c.lt * .7), .01 * I * Math.sin(c.lt * .5))] },
  { id: 'blur_in', name: 'Blur in', cat: 'motion', ic: '🌫️', d: .8, fx: (p, I) => [blur(18 * I * env.dec(p))] },
  { id: 'blur_out', name: 'Blur out', cat: 'motion', ic: '🌁', d: .8, end: 1, fx: (p, I) => [blur(18 * I * p * p)] },
  { id: 'fade_in', name: 'Fade in', cat: 'motion', ic: '🌅', d: .8, fx: (p, I) => [P(K.ALPHA, [1 - I * (1 - p), 0, 0, 0])] },
  { id: 'fade_out', name: 'Fade out', cat: 'motion', ic: '🌇', d: .8, end: 1, fx: (p, I) => [P(K.ALPHA, [1 - I * p, 0, 0, 0])] },
  { id: 'breathe', name: 'Breathing zoom', cat: 'motion', ic: '🫁', whole: 1, fx: (p, I, c) => [xf(1.06 + .05 * I * Math.sin(c.lt * 2.2))] },
  { id: 'handheld', name: 'Handheld', cat: 'motion', ic: '🤳', whole: 1, fx: (p, I, c) => [xf(1.06, n1(c.lt * 1.6, 3) * .012 * I, n1(c.lt * 1.4, 7) * .012 * I, n1(c.lt, 11) * .01 * I)] },
  { id: 'dolly', name: 'Dolly zoom', cat: 'motion', ic: '🎢', whole: 1, fx: (p, I) => [xf(1 + .25 * I * p), P(K.BULGE, [-.35 * I * p, 1, 0, 0])] },
  { id: 'bounce_in', name: 'Bounce in', cat: 'motion', ic: '🏀', d: .6, fx: (p, I) => [xf(Math.max(.01, 1 - I + I * env.back(p)), 0, 0, 0)] },

  // ───────── SPEED (velocity ramps: [x, speed] points over the clip) ─────────
  { id: 'velocity', name: 'Velocity', cat: 'speed', ic: '🏎️', ramp: [[0, 2.2], [.35, 2.2], [.45, .35], [.6, .35], [.7, 2.2], [1, 2.2]] },
  { id: 'hero', name: 'Hero slow-mo', cat: 'speed', ic: '🦸', ramp: [[0, 1], [.3, 1], [.4, .3], [.75, .3], [.85, 1], [1, 1]] },
  { id: 'bullet', name: 'Bullet time', cat: 'speed', ic: '🔫', ramp: [[0, 3], [.3, 3], [.4, .2], [1, .2]] },
  { id: 'jump_ramp', name: 'Speed up', cat: 'speed', ic: '🚀', ramp: [[0, .5], [.5, .5], [.65, 3], [1, 3]] },
  { id: 'flash_ramp', name: 'Flash ramp', cat: 'speed', ic: '⚡', ramp: [[0, .6], [.4, .6], [.5, 4], [.6, .6], [1, .6]] },
  { id: 'slowmo', name: 'Slow-mo 0.5×', cat: 'speed', ic: '🐢', ramp: [[0, .5], [1, .5]] },
  { id: 'fast2', name: 'Fast 2×', cat: 'speed', ic: '🐇', ramp: [[0, 2], [1, 2]] },

  // ───────── TRANSITIONS (out: end of the first clip, in: start of the next) ─────────
  { id: 'tr_flash', name: 'Flash', cat: 'transition', ic: '⚡', d: .5, out: p => [flash(p * p)], in: p => [flash((1 - p) * (1 - p))] },
  { id: 'tr_black', name: 'Dip to black', cat: 'transition', ic: '⬛', d: .8, out: p => [flash(p, [0, 0, 0])], in: p => [flash(1 - p, [0, 0, 0])] },
  { id: 'tr_white', name: 'Dip to white', cat: 'transition', ic: '⬜', d: .8, out: p => [flash(p)], in: p => [flash(1 - p)] },
  { id: 'tr_whip_left', name: 'Whip left', cat: 'transition', ic: '⏪', d: .4, out: p => [xf(1, -env.ease(p) * .6, 0, 0, 1), blur(40 * p, 1, 0)], in: p => [xf(1, (1 - env.out(p)) * .6, 0, 0, 1), blur(40 * (1 - p), 1, 0)] },
  { id: 'tr_whip_right', name: 'Whip right', cat: 'transition', ic: '⏩', d: .4, out: p => [xf(1, env.ease(p) * .6, 0, 0, 1), blur(40 * p, 1, 0)], in: p => [xf(1, -(1 - env.out(p)) * .6, 0, 0, 1), blur(40 * (1 - p), 1, 0)] },
  { id: 'tr_whip_up', name: 'Whip up', cat: 'transition', ic: '⏫', d: .4, out: p => [xf(1, 0, env.ease(p) * .6, 0, 1), blur(40 * p, 0, 1)], in: p => [xf(1, 0, -(1 - env.out(p)) * .6, 0, 1), blur(40 * (1 - p), 0, 1)] },
  { id: 'tr_whip_down', name: 'Whip down', cat: 'transition', ic: '⏬', d: .4, out: p => [xf(1, 0, -env.ease(p) * .6, 0, 1), blur(40 * p, 0, 1)], in: p => [xf(1, 0, (1 - env.out(p)) * .6, 0, 1), blur(40 * (1 - p), 0, 1)] },
  { id: 'tr_slide_left', name: 'Slide left', cat: 'transition', ic: '⬅️', d: .6, out: p => [xf(1, -env.ease(p), 0)], in: p => [xf(1, 1 - env.out(p), 0)] },
  { id: 'tr_slide_right', name: 'Slide right', cat: 'transition', ic: '➡️', d: .6, out: p => [xf(1, env.ease(p), 0)], in: p => [xf(1, -(1 - env.out(p)), 0)] },
  { id: 'tr_zoom_in', name: 'Zoom in', cat: 'transition', ic: '🔍', d: .5, out: p => [xf(1 + 2 * p * p, 0, 0, 0, 1), P(K.ZBLUR, [.3 * p, 0, 0, 0])], in: p => [xf(1 + 2 * (1 - p) * (1 - p) * .5 + 0, 0, 0, 0, 1), P(K.ZBLUR, [.3 * (1 - p), 0, 0, 0])] },
  { id: 'tr_zoom_out', name: 'Zoom out', cat: 'transition', ic: '🔭', d: .5, out: p => [xf(1 - .6 * env.ease(p), 0, 0, 0, 1)], in: p => [xf(.4 + .6 * env.out(p), 0, 0, 0, 1)] },
  { id: 'tr_spin', name: 'Spin', cat: 'transition', ic: '🌀', d: .5, out: p => [xf(1 + p, 0, 0, PI * env.ease(p), 1), P(K.ZBLUR, [.2 * p, 0, 0, 0])], in: p => [xf(2 - p, 0, 0, -PI * (1 - env.out(p)), 1), P(K.ZBLUR, [.2 * (1 - p), 0, 0, 0])] },
  { id: 'tr_glitch', name: 'Glitch', cat: 'transition', ic: '👾', d: .4, out: (p, I, c) => [P(K.GLITCH, [p, 20, 0, 0], { seed: Math.floor(c.lt * 30) }), rgb(.04 * p)], in: (p, I, c) => [P(K.GLITCH, [1 - p, 20, 0, 0], { seed: Math.floor(c.lt * 30) + 7 }), rgb(.04 * (1 - p))] },
  { id: 'tr_blur', name: 'Blur', cat: 'transition', ic: '🌫️', d: .6, out: p => [blur(30 * p)], in: p => [blur(30 * (1 - p))] },
  { id: 'tr_rgb', name: 'RGB split', cat: 'transition', ic: '🌈', d: .4, out: p => [rgb(.08 * p), xf(1 + .1 * p)], in: p => [rgb(.08 * (1 - p)), xf(1 + .1 * (1 - p))] },
  { id: 'tr_iris', name: 'Circle', cat: 'transition', ic: '⭕', d: .7, out: p => [P(K.WIPE, [1 - p, 4, .02, 0])], in: p => [P(K.WIPE, [p, 4, .02, 0])] },
  { id: 'tr_wipe', name: 'Wipe', cat: 'transition', ic: '🧽', d: .6, out: p => [P(K.WIPE, [1 - p, 1, .03, 0])], in: p => [P(K.WIPE, [p, 0, .03, 0])] },
  { id: 'tr_wipe_down', name: 'Wipe down', cat: 'transition', ic: '🪟', d: .6, out: p => [P(K.WIPE, [1 - p, 3, .03, 0])], in: p => [P(K.WIPE, [p, 2, .03, 0])] },
  { id: 'tr_pixel', name: 'Pixelate', cat: 'transition', ic: '🟩', d: .6, out: p => [P(K.PIX, [Math.max(6, 200 * (1 - p)), 0, 0, 0])], in: p => [P(K.PIX, [Math.max(6, 200 * p), 0, 0, 0])] },
  { id: 'tr_burn', name: 'Film burn', cat: 'transition', ic: '🔥', d: .8, out: (p, I, c) => [P(K.BURN, [p * 1.6, c.lt, 0, 0]), flash(p * p * .9, [1, .7, .4], 1)], in: (p, I, c) => [P(K.BURN, [(1 - p) * 1.6, c.lt, 0, 0]), flash((1 - p) * (1 - p) * .9, [1, .7, .4], 1)] },
  { id: 'tr_shake', name: 'Shake', cat: 'transition', ic: '📳', d: .5, out: (p, I, c) => [shakeXf(.05 * p, c.lt, 3)], in: (p, I, c) => [shakeXf(.05 * (1 - p), c.lt, 4)] },
  { id: 'tr_leak', name: 'Light leak', cat: 'transition', ic: '🌇', d: .8, out: (p, I, c) => [P(K.LEAK, [p * 1.5, p, 0, 0], { c: [1, .5, .2] })], in: (p, I, c) => [P(K.LEAK, [(1 - p) * 1.5, 1 + p, 0, 0], { c: [1, .5, .2] })] },
  { id: 'tr_swirl', name: 'Swirl', cat: 'transition', ic: '🍥', d: .6, out: p => [P(K.SWIRL, [6 * p * p, .8, 0, 0])], in: p => [P(K.SWIRL, [-6 * (1 - p) * (1 - p), .8, 0, 0])] },
  { id: 'tr_static', name: 'Static', cat: 'transition', ic: '📺', d: .4, out: (p, I, c) => [P(K.STATIC, [p, 0, 0, 0], { seed: c.lt * 60 })], in: (p, I, c) => [P(K.STATIC, [1 - p, 0, 0, 0], { seed: c.lt * 60 + 3 })] },

  // ───────── TEXT ANIMATIONS (in-animation of a text clip; loops keep going) ─────────
  { id: 'pop', name: 'Pop', cat: 'text', ic: '🎈', d: .45 },
  { id: 'typewriter', name: 'Typewriter', cat: 'text', ic: '⌨️', d: 1.2 },
  { id: 'bounce', name: 'Bounce', cat: 'text', ic: '🏀', d: .8 },
  { id: 'fade', name: 'Fade', cat: 'text', ic: '🌫️', d: .6 },
  { id: 'slide_up', name: 'Slide up', cat: 'text', ic: '⬆️', d: .5 },
  { id: 'slide_in', name: 'Slide in', cat: 'text', ic: '➡️', d: .5 },
  { id: 'zoom', name: 'Zoom in', cat: 'text', ic: '🔍', d: .5 },
  { id: 'wave', name: 'Wave', cat: 'text', ic: '🌊', d: .6, loop: 1 },
  { id: 'glitch', name: 'Glitch text', cat: 'text', ic: '👾', d: .6 },
  { id: 'flicker', name: 'Flicker', cat: 'text', ic: '💡', d: .8 },
  { id: 'rotate', name: 'Rotate in', cat: 'text', ic: '🔄', d: .6 },
  { id: 'stretch', name: 'Stretch', cat: 'text', ic: '↔️', d: .5 },
  { id: 'drop', name: 'Drop', cat: 'text', ic: '⬇️', d: .7 },
  { id: 'blur', name: 'Blur in', cat: 'text', ic: '🌫️', d: .6 },
  { id: 'letters', name: 'Letters pop', cat: 'text', ic: '🔤', d: .9 },
  { id: 'neon', name: 'Neon pulse', cat: 'text', ic: '💜', d: .6, loop: 1 },
  { id: 'shake', name: 'Shake', cat: 'text', ic: '📳', d: .5, loop: 1 },
  { id: 'pulse', name: 'Pulse', cat: 'text', ic: '💓', d: .5, loop: 1 },
  { id: 'rise', name: 'Word rise', cat: 'text', ic: '🌱', d: 1 },
  { id: 'karaoke', name: 'Highlight sweep', cat: 'text', ic: '🎤', d: 1.5 },
];
export const BY_ID = Object.fromEntries(EFFECTS.map(e => [e.cat === 'text' ? 'text:' + e.id : e.id, e]));
export const getFx = id => BY_ID[id];
export const textAnim = id => BY_ID['text:' + id];
export const CATS = [['beat', 'Beat hits'], ['style', 'Looks'], ['motion', 'Motion'], ['speed', 'Speed ramps'], ['transition', 'Transitions'], ['text', 'Text animations']];

// one-tap presets (also what "make it hype" maps to)
export const PRESETS = {
  hype: { name: 'Hype', beat: ['zoom_punch', 'flash', 'shake', 'rgb_split', 'glitch_hit', 'chroma_zoom'], every: 1, cut: true, style: 'contrast', tr: 'tr_whip_left' },
  chill: { name: 'Chill', beat: ['zoom_pulse', 'glow_hit'], every: 4, cut: false, style: 'dreamy', tr: 'tr_blur', motion: 'drift' },
  retro: { name: 'Retro', beat: ['vhs_hit', 'static_hit'], every: 2, cut: true, style: 'vhs', tr: 'tr_static' },
  cinematic: { name: 'Cinematic', beat: ['letterbox_hit', 'zoom_pulse'], every: 4, cut: true, style: 'cinematic', tr: 'tr_black', motion: 'ken_in' },
  glitchy: { name: 'Glitchy', beat: ['glitch_hit', 'rgb_split', 'pixel_hit', 'static_hit'], every: 1, cut: true, style: 'rgb_drift', tr: 'tr_glitch' },
  dreamy: { name: 'Dreamy', beat: ['glow_hit', 'blur_hit'], every: 2, cut: false, style: 'light_leak', tr: 'tr_white' },
  action: { name: 'Action', beat: ['shake_hard', 'zoom_punch', 'shake_flash', 'camera_kick'], every: 1, cut: true, style: 'contrast', tr: 'tr_zoom_in' },
  party: { name: 'Party', beat: ['flash_pink', 'hue_hit', 'strobe', 'zoom_punch', 'kaleido_hit'], every: 1, cut: true, style: 'neon', tr: 'tr_spin' },
  spooky: { name: 'Spooky', beat: ['invert_flash', 'flash_black', 'shake'], every: 2, cut: true, style: 'noir', tr: 'tr_black' },
};
export function presetFromWords(s) {
  s = String(s || '').toLowerCase();
  const map = [[/hype|energy|epic|fire|lit|intense|crazy/, 'hype'], [/chill|calm|relax|soft|lofi|lo-fi/, 'chill'], [/retro|vhs|old|80s|90s|vintage/, 'retro'], [/cinema|movie|film|dramatic/, 'cinematic'],
    [/glitch|tech|cyber|robot|hack/, 'glitchy'], [/dream|wedding|love|pretty|aesthetic/, 'dreamy'], [/action|sport|fight|fast|game/, 'action'], [/party|dance|club|birthday|fun/, 'party'], [/spook|scary|horror|halloween/, 'spooky']];
  for (const [re, k] of map) if (re.test(s)) return k;
  return 'hype';
}

// speed curve helpers ([x, v] points, x 0..1 over the clip)
export function rampAt(ramp, x) {
  if (!ramp || !ramp.length) return 1; if (x <= ramp[0][0]) return ramp[0][1];
  for (let i = 1; i < ramp.length; i++) if (x <= ramp[i][0]) { const [x0, v0] = ramp[i - 1], [x1, v1] = ramp[i]; return x1 === x0 ? v1 : v0 + (v1 - v0) * (x - x0) / (x1 - x0) }
  return ramp[ramp.length - 1][1];
}
// ∫0^x r(u) du (x in 0..1, normalized)
export function rampInt(ramp, x) {
  if (!ramp || !ramp.length) return x; let s = 0;
  for (let i = 1; i < ramp.length; i++) {
    const [x0, v0] = ramp[i - 1], [x1, v1] = ramp[i]; if (x <= x0) break; const xe = Math.min(x, x1);
    const ve = x1 === x0 ? v1 : v0 + (v1 - v0) * (xe - x0) / (x1 - x0); s += (v0 + ve) / 2 * (xe - x0);
  }
  return s;
}
export function subRamp(ramp, a, b) { if (!ramp) return null; const out = []; for (let i = 0; i <= 8; i++) { const x = a + (b - a) * i / 8; out.push([i / 8, rampAt(ramp, x)]) } return out }

// ───────── text drawing (shared by preview and export) ─────────
export const FONTS = [['Bold', '800 {s}px "Arial Black", "Segoe UI Black", system-ui, sans-serif'], ['Impact', '{s}px Impact, "Anton", "Arial Narrow Bold", sans-serif'], ['Clean', '600 {s}px "Segoe UI", system-ui, -apple-system, sans-serif'],
  ['Serif', '700 {s}px Georgia, "Times New Roman", serif'], ['Fun', '700 {s}px "Comic Sans MS", "Chalkboard SE", "Comic Neue", cursive'], ['Mono', '700 {s}px "Cascadia Code", Consolas, "Courier New", monospace']];
export function drawText(ctx, W, H, tx, lt, dur) {
  ctx.clearRect(0, 0, W, H);
  const str = String(tx.content || ''); if (!str.trim()) return;
  const size = Math.max(8, (tx.size || .09) * H), font = (FONTS.find(f => f[0] === tx.font) || FONTS[0])[1].replace('{s}', Math.round(size));
  ctx.font = font; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const lines = str.split('\n').slice(0, 6), lh = size * 1.18;
  const an = textAnim(tx.anim || 'pop'), ad = an ? an.d : .5, p = Math.min(1, lt / ad), outD = tx.animOut ? .4 : 0, po = outD && lt > dur - outD ? (lt - (dur - outD)) / outD : 0;
  const cx = (tx.x == null ? .5 : tx.x) * W, cy = (tx.y == null ? .5 : tx.y) * H;
  const total = lines.reduce((n, l) => n + l.length, 0) || 1; let ci = 0;
  const id = an ? an.id : 'none';
  ctx.save();
  // whole-block transforms
  let gA = 1, gS = 1, gX = 0, gY = 0, gR = 0, gSX = 1;
  if (id === 'fade') gA = p; if (id === 'zoom') { gS = .3 + .7 * env.out(p); gA = p } if (id === 'slide_up') { gY = (1 - env.out(p)) * H * .12; gA = p } if (id === 'slide_in') { gX = -(1 - env.out(p)) * W * .3; gA = p }
  if (id === 'rotate') { gR = (1 - env.out(p)) * -1.2; gS = .5 + .5 * env.out(p); gA = p } if (id === 'stretch') { gSX = .2 + .8 * env.back(p); gA = Math.min(1, p * 2) } if (id === 'drop') { gY = -(1 - env.back(p)) * H * .4 }
  if (id === 'pop') { gS = env.back(p); gA = Math.min(1, p * 3) } if (id === 'pulse') gS = 1 + .06 * Math.sin(lt * 8); if (id === 'flicker' && p < 1) gA = (Math.sin(lt * 70) > -.2 ? 1 : .15) * Math.min(1, .3 + p);
  if (id === 'shake') { gX = Math.sin(lt * 53) * size * .06; gY = Math.cos(lt * 47) * size * .05 }
  if (po) { gA *= 1 - po; gS *= 1 - .3 * po }
  ctx.globalAlpha = Math.max(0, Math.min(1, gA));
  ctx.translate(cx + gX, cy + gY); ctx.rotate(gR); ctx.scale(gS * gSX, gS);
  if (id === 'blur' && p < 1) ctx.filter = 'blur(' + ((1 - p) * size * .25).toFixed(1) + 'px)';
  const sw = Math.max(1, size * (tx.stroke == null ? .08 : tx.stroke));
  const y0 = -(lines.length - 1) * lh / 2;
  // optional background box
  if (tx.box) { let mw = 0; lines.forEach(l => mw = Math.max(mw, ctx.measureText(l).width)); ctx.fillStyle = tx.box; const pad = size * .3; roundRect(ctx, -mw / 2 - pad, y0 - lh / 2 - pad * .4, mw + pad * 2, lh * lines.length + pad * .8, size * .25); ctx.fill() }
  let wordIdx = 0; const words = str.split(/\s+/).length;
  lines.forEach((line, li) => {
    const w = ctx.measureText(line).width; let x = -w / 2; const y = y0 + li * lh;
    for (const ch of line) {
      const cw = ctx.measureText(ch).width, k = ci / total; let a = 1, dy = 0, dx = 0, s = 1, show = true, col = tx.color || '#ffffff';
      if (id === 'typewriter') show = k < p * 1.02;
      if (id === 'letters') { const q = Math.max(0, Math.min(1, (p * 1.6 - k * .6) / .4)); s = env.back(q); a = Math.min(1, q * 2); }
      if (id === 'bounce') { const q = Math.max(0, Math.min(1, (p * 1.5 - k * .5))); dy = -Math.abs(Math.sin(q * PI * 2)) * (1 - q) * size * .6; a = q > 0 ? 1 : 0 }
      if (id === 'wave') dy = Math.sin(lt * 6 - ci * .5) * size * .12;
      if (id === 'glitch' && p < 1) { dx = (Math.sin(ci * 12.9 + lt * 90) > .6 ? 1 : 0) * size * .15 * (1 - p); col = Math.sin(ci * 3 + lt * 40) > .7 ? '#00ffff' : col }
      if (id === 'rise') { if (ch === ' ') wordIdx++; const q = Math.max(0, Math.min(1, p * 1.5 - wordIdx / words * .5)); dy = (1 - env.out(q)) * size * .8; a = q }
      if (id === 'karaoke') col = k < p ? (tx.hi || '#ffd400') : col;
      if (!show) { x += cw; ci++; continue }
      ctx.save(); ctx.globalAlpha *= a; ctx.translate(x + cw / 2 + dx, y + dy); ctx.scale(s, s);
      if (id === 'neon') { ctx.shadowColor = col; ctx.shadowBlur = size * (.25 + .15 * Math.sin(lt * 7)) }
      else if (tx.shadow !== false) { ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = size * .12; ctx.shadowOffsetY = size * .04 }
      if (sw > 1 && tx.strokeColor !== 'none') { ctx.lineJoin = 'round'; ctx.lineWidth = sw; ctx.strokeStyle = tx.strokeColor || '#000000'; ctx.strokeText(ch, -cw / 2, 0) }
      ctx.shadowColor = 'transparent'; if (id === 'neon') { ctx.shadowColor = col; ctx.shadowBlur = size * .2 }
      ctx.fillStyle = col; ctx.fillText(ch, -cw / 2, 0); ctx.restore();
      x += cw; ci++;
    }
  });
  ctx.restore(); ctx.filter = 'none';
}
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath() }

// passes for one clip at local time lt (seconds from clip start). nextTr: transition object of the next adjacent clip on the same track.
export function clipPasses(clip, lt, nextTr, preview) {
  const out = [], seed = (clip.seed || 1);
  for (const e of clip.fx || []) {
    const d = getFx(e.type); if (!d || !d.fx) continue;
    const at = e.at || 0, dd = e.d || d.d || clip.dur; if (lt < at || lt > at + dd) continue;
    const p = dd > 0 ? (lt - at) / dd : 0; out.push(...d.fx(Math.min(1, p), e.i == null ? 1 : e.i, { lt: lt - at, seed: seed + (e.s || 0), clipT: lt }));
  }
  if (clip.tr) { const d = getFx(clip.tr.type), h = (clip.tr.d || (d && d.d) || .5) / 2; if (d && d.in && lt < h) out.push(...d.in(lt / h, 1, { lt })) }
  if (nextTr) { const d = getFx(nextTr.type), h = (nextTr.d || (d && d.d) || .5) / 2; if (d && d.out && lt > clip.dur - h) out.push(...d.out((lt - (clip.dur - h)) / h, 1, { lt })) }
  if (preview) { const d = getFx(preview.type); if (d && d.fx) out.push(...d.fx(preview.p, 1, { lt: preview.lt, seed: 3, clipT: lt })); else if (d && d.in) out.push(...(preview.p < .5 ? d.out(preview.p * 2, 1, { lt: preview.lt }) : d.in(preview.p * 2 - 1, 1, { lt: preview.lt }))) }
  return out;
}
export const COUNTS = () => { const c = {}; EFFECTS.forEach(e => c[e.cat] = (c[e.cat] || 0) + 1); c.total = EFFECTS.length; return c };
