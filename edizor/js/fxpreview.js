/* Animated hover previews for the effects library. A small second WebGL renderer runs the very same
   effect passes over a built-in sample picture, so every card can show its effect even before a clip is added. */
import { Renderer } from './render.js?v=2';
import { getFx, drawText, rampInt } from './effects.js?v=2';

const W = 192, H = 108;
let R = null, glc = null, sample = null, txt = null, comp = null, raf = 0, cur = null;

function scene() {
  const c = document.createElement('canvas'); c.width = 384; c.height = 216; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 216); g.addColorStop(0, '#2a3f9e'); g.addColorStop(.55, '#ff7a59'); g.addColorStop(.56, '#2b2140'); g.addColorStop(1, '#120d1f'); x.fillStyle = g; x.fillRect(0, 0, 384, 216);
  x.fillStyle = '#ffd86b'; x.beginPath(); x.arc(270, 112, 34, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#1b1530'; for (let i = 0; i < 9; i++) { const bx = i * 46 - 10, bh = 40 + (i * 37 % 60); x.fillRect(bx, 216 - bh - 30, 38, bh + 30) }
  x.fillStyle = '#ffe9a8'; for (let i = 0; i < 40; i++) { const bx = (i * 53) % 380, by = 150 + (i * 29) % 50; x.fillRect(bx, by, 4, 5) }
  // a little figure in front (gives edges and a subject for outline / color effects)
  x.fillStyle = '#e63950'; x.beginPath(); x.arc(110, 120, 16, 0, Math.PI * 2); x.fill(); x.fillRect(96, 136, 28, 46); x.fillStyle = '#26c6da'; x.fillRect(96, 160, 28, 22);
  x.strokeStyle = '#ffffff'; x.lineWidth = 3; x.beginPath(); x.moveTo(20, 200); x.lineTo(364, 200); x.stroke();
  return c;
}
function init() {
  if (R) return true;
  try { glc = document.createElement('canvas'); R = new Renderer(glc); R.size(W, H) } catch (e) { R = null; return false }
  sample = scene(); txt = document.createElement('canvas'); txt.width = W; txt.height = H; comp = document.createElement('canvas'); comp.width = W; comp.height = H;
  return true;
}
// passes of effect d at preview time lt (loops)
export function previewPasses(d, lt) {
  const dur = d.d || (d.whole ? 2.4 : 1.2), loop = dur + .4, t = lt % loop, p = Math.min(1, t / dur);
  if (d.fx) return d.fx(p, 1, { lt: d.whole ? lt : t, seed: 3, clipT: t });
  if (d.in) return p < .5 ? d.out(p * 2, 1, { lt: t }) : d.in(p * 2 - 1, 1, { lt: t });
  return [];
}
function frame(d, lt) {
  if (d.cat === 'text') {
    const x = comp.getContext('2d'); x.drawImage(sample, 0, 0, W, H); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 0, W, H);
    const dur = d.id === 'captions' ? 2.6 : d.d + (d.loop ? 1.2 : .9), t = lt % dur;
    drawText(txt.getContext('2d'), W, H, { content: d.id === 'captions' ? 'you were built to protect' : 'Hello!', keys: 'protect', font: 'Bold', size: .26, color: '#ffffff', strokeColor: '#000000', stroke: .08, x: .5, y: .5, anim: d.id, animOut: false }, t, d.id === 'captions' ? 2.2 : 99);
    x.drawImage(txt, 0, 0); return { src: comp, passes: [] };
  }
  if (d.cat === 'speed') {
    // a ball crossing the frame at the speed the curve gives
    const x = comp.getContext('2d'); x.drawImage(sample, 0, 0, W, H); const cyc = 2.2, u = (lt % (cyc + .3)) / cyc, q = Math.min(1, u), pos = rampInt(d.ramp, q) / rampInt(d.ramp, 1);
    x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, H - 22, W, 22); x.fillStyle = '#facc15'; x.beginPath(); x.arc(12 + pos * (W - 24), H - 11, 8, 0, Math.PI * 2); x.fill();
    return { src: comp, passes: [] };
  }
  return { src: sample, passes: previewPasses(d, lt) };
}
export function start(card, fid) {
  if (cur && cur.card === card) return; stop(); const d = getFx(fid); if (!d || !init()) return;
  let cv = card.querySelector('canvas.fxprev'); if (!cv) { cv = document.createElement('canvas'); cv.className = 'fxprev'; cv.width = W; cv.height = H; card.prepend(cv) }
  card.classList.add('prev'); const t0 = performance.now(); cur = { card, cv };
  const loop = now => {
    if (!cur || cur.cv !== cv) return;
    const lt = (now - t0) / 1000, f = frame(d, lt);
    try { R.render([{ key: f.src === sample ? 'sample' : 'comp', src: f.src, ver: f.src === sample ? 1 : null, sw: f.src.width, sh: f.src.height, fit: 'cover', passes: f.passes }], lt) } catch (e) { console.warn(e) }
    cv.getContext('2d').drawImage(glc, 0, 0, W, H); raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
}
export function stop() { cancelAnimationFrame(raf); if (cur) { cur.card.classList.remove('prev'); const cv = cur.card.querySelector('canvas.fxprev'); if (cv) cv.remove() } cur = null }
// one still frame of effect fid at time lt, as a data URL (used by tests)
export function still(fid, lt = .3) { const d = getFx(fid); if (!d || !init()) return null; const f = frame(d, lt); R.render([{ key: f.src === sample ? 'sample' : 'comp', src: f.src, ver: f.src === sample ? 1 : null, sw: f.src.width, sh: f.src.height, fit: 'cover', passes: f.passes }], lt); return glc.toDataURL('image/png') }
export function base() { if (!init()) return null; R.render([{ key: 'sample', src: sample, ver: 1, sw: sample.width, sh: sample.height, fit: 'cover', passes: [] }], 0); return glc.toDataURL('image/png') }
