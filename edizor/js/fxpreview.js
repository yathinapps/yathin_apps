/* Animated hover previews for the effect, transition and text libraries. One small shared WebGL renderer runs
   the very same passes as the editor over two real sample photos (samples/, credits in samples/CREDITS.txt):
   effects play on photo A, transitions go from photo A to photo B, text animations play "EDIZOR" over photo A.
   Only the hovered card animates, and it stops as soon as it scrolls off screen or the tab is hidden. */
import { Renderer } from './render.js?v=4';
import { getFx, drawText, rampInt } from './effects.js?v=4';

const W = 192, H = 108;
let R = null, glc = null, A = null, B = null, txt = null, comp = null, raf = 0, cur = null, io = null, loading = null;

// a drawn stand-in while the photos load (or if they can't)
function scene() {
  const c = document.createElement('canvas'); c.width = 384; c.height = 216; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 216); g.addColorStop(0, '#2a3f9e'); g.addColorStop(.55, '#ff7a59'); g.addColorStop(.56, '#2b2140'); g.addColorStop(1, '#120d1f'); x.fillStyle = g; x.fillRect(0, 0, 384, 216);
  x.fillStyle = '#ffd86b'; x.beginPath(); x.arc(270, 112, 34, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#1b1530'; for (let i = 0; i < 9; i++) { const bx = i * 46 - 10, bh = 40 + (i * 37 % 60); x.fillRect(bx, 216 - bh - 30, 38, bh + 30) }
  return c;
}
function photos() {
  if (!loading) loading = Promise.all(['samples/eiffel.webp', 'samples/goldengate.webp'].map(u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.blob() }).then(b => createImageBitmap(b))))
    .then(([a, b]) => { A = a; B = b; if (R) for (const k of ['A', 'B']) { const r = R.tex.get(k); if (r) r.ver = null } }).catch(e => console.warn('preview photos', e));
  return loading;
}
function init() {
  if (R) return true;
  try { glc = document.createElement('canvas'); R = new Renderer(glc); R.size(W, H) } catch (e) { R = null; return false }
  A = scene(); B = scene(); txt = document.createElement('canvas'); txt.width = W; txt.height = H; comp = document.createElement('canvas'); comp.width = W; comp.height = H;
  photos(); return true;
}
// passes of effect d at preview time lt (loops)
export function previewPasses(d, lt) {
  const dur = d.d || (d.whole ? 2.4 : 1.2), loop = dur + .4, t = lt % loop, p = Math.min(1, t / dur);
  if (d.fx) return d.fx(p, 1, { lt: d.whole ? lt : t, seed: 3, clipT: t });
  if (d.in) return p < .5 ? d.out(p * 2, 1, { lt: t }) : d.in(p * 2 - 1, 1, { lt: t });
  return [];
}
function bg(x) { const s = Math.max(W / A.width, H / A.height), w = A.width * s, h = A.height * s; x.drawImage(A, (W - w) / 2, (H - h) / 2, w, h) }
const SAMPLE = { content: 'EDIZOR', font: 'Bold', size: .3, color: '#ffffff', strokeColor: '#000000', stroke: .08, x: .5, y: .5, animOut: false };
function textFrame(style, lt) {
  const x = comp.getContext('2d'); bg(x); x.fillStyle = 'rgba(0,0,0,.3)'; x.fillRect(0, 0, W, H);
  const id = style.anim || 'pop', d = getFx('text:' + id) || { d: .6 }, cap = id === 'captions';
  const dur = cap ? 3 : (d.d || .6) + 1.1, t = lt % dur;
  const tx = Object.assign({}, SAMPLE, style, cap ? { content: 'made with EDIZOR', hi: style.hi || '#22d3ee', caps: true, size: .2 } : {});
  if (cap) tx.words = tx.content.split(' ').map((w, i) => ({ w, t: i * .45, hi: w === 'EDIZOR' ? 1 : 0 }));
  if (style.size) tx.size = Math.min(.34, Math.max(.16, style.size * 2.6)); // library cards are tiny: keep the sample readable
  drawText(txt.getContext('2d'), W, H, tx, t, cap ? 2.6 : 99); x.drawImage(txt, 0, 0);
  return { key: 'comp', src: comp, ver: null, passes: [] };
}
function frame(d, lt) {
  if (d.cat === 'text') return textFrame({ anim: d.id }, lt);
  if (d.cat === 'speed') {
    // a ball crossing the frame at the speed the curve gives
    const x = comp.getContext('2d'); bg(x); const cyc = 2.2, u = (lt % (cyc + .3)) / cyc, q = Math.min(1, u), pos = rampInt(d.ramp, q) / rampInt(d.ramp, 1);
    x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, H - 22, W, 22); x.fillStyle = '#facc15'; x.beginPath(); x.arc(12 + pos * (W - 24), H - 11, 8, 0, Math.PI * 2); x.fill();
    return { key: 'comp', src: comp, ver: null, passes: [] };
  }
  if (d.cat === 'transition') { // photo A plays out, photo B comes in
    const dur = d.d || .8, loop = dur + 1.2, t = lt % loop, hold = .5, p = Math.max(0, Math.min(1, (t - hold) / dur));
    if (t < hold) return { key: 'A', src: A, ver: 1, passes: [] };
    if (t > hold + dur) return { key: 'B', src: B, ver: 1, passes: [] };
    return p < .5 ? { key: 'A', src: A, ver: 1, passes: d.out ? d.out(p * 2, 1, { lt: t - hold }) : [] } : { key: 'B', src: B, ver: 1, passes: d.in ? d.in(p * 2 - 1, 1, { lt: t - hold }) : [] };
  }
  return { key: 'A', src: A, ver: 1, passes: previewPasses(d, lt) };
}
function draw(f, lt) { R.render([{ key: f.key, src: f.src, ver: f.ver, sw: f.src.width, sh: f.src.height, fit: 'cover', passes: f.passes }], lt) }
function run(card, make) {
  if (cur && cur.card === card) return; stop(); if (!init()) return;
  let cv = card.querySelector('canvas.fxprev'); if (!cv) { cv = document.createElement('canvas'); cv.className = 'fxprev'; cv.width = W; cv.height = H; card.prepend(cv) }
  card.classList.add('prev'); const t0 = performance.now(); cur = { card, cv };
  if (!io && window.IntersectionObserver) io = new IntersectionObserver(es => { for (const e of es) if (!e.isIntersecting && cur && e.target === cur.card) stop() });
  io && io.observe(card);
  const loop = now => {
    if (!cur || cur.cv !== cv) return;
    if (!cv.isConnected || document.hidden) { stop(); return }
    const lt = (now - t0) / 1000;
    try { draw(make(lt), lt); cv.getContext('2d').drawImage(glc, 0, 0, W, H) } catch (e) { console.warn(e) }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}
export function start(card, fid) { const d = getFx(fid); if (!d) return; run(card, lt => frame(d, lt)) }
// a text style card (Text tab): its own font/colors/animation on the sample word
export function startText(card, style) { run(card, lt => textFrame(style, lt)) }
export function stop() { cancelAnimationFrame(raf); if (cur) { io && io.unobserve(cur.card); cur.card.classList.remove('prev'); const cv = cur.card.querySelector('canvas.fxprev'); if (cv) cv.remove() } cur = null }
export const active = () => cur && cur.card;
document.addEventListener('visibilitychange', () => { if (document.hidden) stop() });
// one still frame at time lt, as a data URL (used by tests)
export function still(fid, lt = .3) { const d = getFx(fid); if (!d || !init()) return null; draw(frame(d, lt), lt); return glc.toDataURL('image/png') }
export function stillText(style, lt = .3) { if (!init()) return null; draw(textFrame(style, lt), lt); return glc.toDataURL('image/png') }
export function base() { if (!init()) return null; draw({ key: 'A', src: A, ver: 1, passes: [] }, 0); return glc.toDataURL('image/png') }
export const ready = () => (init(), photos());
