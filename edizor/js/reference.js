/* "Make it like this video": read a reference clip on the device (never uploaded) and describe its edit:
   shape, cut rhythm (scene changes), white flashes, colour tint per shot, brightness and glow.
   Frames are decoded small (64 px wide) with mediabunny, so even a long reference is quick. */
import { Input, BlobSource, ALL_FORMATS, CanvasSink } from 'mediabunny';

const ASP = [['1:1', 1], ['9:16', 9 / 16], ['16:9', 16 / 9], ['4:5', .8]];
export function nearestAspect(r) { let b = ASP[0], bd = 9; for (const a of ASP) { const d = Math.abs(Math.log(r / a[1])); if (d < bd) { bd = d; b = a } } return b[0] }

export async function analyzeRef(file, onP, signal) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const vt = await input.getPrimaryVideoTrack(); if (!vt || !await vt.canDecode()) throw new Error('Edizor can’t read the picture in this video.');
  const dur = await input.computeDuration(), w = vt.displayWidth, h = vt.displayHeight;
  const SW = 64, SH = Math.max(8, Math.round(64 * h / w));
  const sink = new CanvasSink(vt, { width: SW, height: SH, fit: 'fill', poolSize: 0 });
  const fr = []; let prev = null;
  for await (const r of sink.canvases(0, dur)) {
    if (signal && signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    const d = r.canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, SW, SH).data;
    let R = 0, G = 0, B = 0, diff = 0, white = 0; const hist = new Float32Array(48);
    for (let i = 0; i < d.length; i += 4) { const r0 = d[i], g0 = d[i + 1], b0 = d[i + 2]; R += r0; G += g0; B += b0; hist[(r0 >> 6) * 16 + (g0 >> 6) * 4 + (b0 >> 6)]++; if (r0 > 225 && g0 > 225 && b0 > 225) white++;
      if (prev) diff += Math.abs(r0 - prev[i]) + Math.abs(g0 - prev[i + 1]) + Math.abs(b0 - prev[i + 2]) }
    const n = d.length / 4; let hd = 0; if (fr.length) { const ph = fr[fr.length - 1].hist; for (let k = 0; k < 48; k++) hd += Math.abs(hist[k] - ph[k]) / n }
    fr.push({ t: r.timestamp, r: R / n / 255, g: G / n / 255, b: B / n / 255, diff: prev ? diff / n / 765 : 0, hd: hd / 2, white: white / n, hist });
    prev = d; if (fr.length % 20 === 0) onP && onP(Math.min(.99, r.timestamp / dur));
  }
  if (fr.length < 3) throw new Error('The reference video is too short.');
  // scene changes: frame difference well above its usual level (and a real colour-histogram change)
  const diffs = fr.map(f => f.diff).slice().sort((a, b) => a - b), med = diffs[diffs.length >> 1] || 0;
  const cuts = []; for (let i = 1; i < fr.length; i++) { const f = fr[i]; if ((f.diff > Math.max(.09, med * 4) && f.hd > .18) || f.hd > .45) { if (!cuts.length || f.t - cuts[cuts.length - 1] > .25) cuts.push(+f.t.toFixed(3)) } }
  // white flashes: frames much brighter / whiter than the ones around them
  const flashes = []; for (let i = 1; i < fr.length - 1; i++) { const f = fr[i], l = (f.r + f.g + f.b) / 3, lp = (fr[i - 1].r + fr[i - 1].g + fr[i - 1].b) / 3; if ((f.white > .35 && fr[i - 1].white < .2) || l - lp > .25) { if (!flashes.length || f.t - flashes[flashes.length - 1] > .3) flashes.push(+f.t.toFixed(3)) } }
  // per-shot colour: average colour, normalised to a tint (what's left after removing grey) and brightness
  const bounds = [0, ...cuts, dur], shots = [];
  for (let k = 0; k < bounds.length - 1; k++) { const a = bounds[k], b = bounds[k + 1]; const fs = fr.filter(f => f.t >= a && f.t < b); if (!fs.length) continue;
    const m = fs.reduce((o, f) => (o.r += f.r, o.g += f.g, o.b += f.b, o), { r: 0, g: 0, b: 0 }); m.r /= fs.length; m.g /= fs.length; m.b /= fs.length;
    shots.push({ t0: +a.toFixed(3), t1: +b.toFixed(3), ...tint(m) }) }
  const all = fr.reduce((o, f) => (o.r += f.r, o.g += f.g, o.b += f.b, o), { r: 0, g: 0, b: 0 }); all.r /= fr.length; all.g /= fr.length; all.b /= fr.length;
  const lens = bounds.slice(1).map((b, i) => b - bounds[i]).sort((a, b) => a - b), medShot = lens[lens.length >> 1];
  // fast-cut section: the first run of 3+ short shots in a row
  let rapidFrom = null; for (let i = 0; i + 2 < shots.length; i++) if ([0, 1, 2].every(j => shots[i + j].t1 - shots[i + j].t0 < 1.2)) { rapidFrom = shots[i].t0; break }
  const out = { name: file.name, w, h, dur: +dur.toFixed(3), aspect: nearestAspect(w / h), cuts, flashes, shots, medShot: +medShot.toFixed(3), rapidFrom, ...tint(all), frames: fr.length };
  out.mood = moodName(out);
  return out;
}
function tint(m) {
  const l = (m.r + m.g + m.b) / 3 || .001, c = [m.r / l, m.g / l, m.b / l], mx = Math.max(...c), dev = Math.max(...c.map(x => Math.abs(x - 1)));
  return { col: c.map(x => +Math.min(1, x / mx).toFixed(3)), str: +Math.min(1, dev * 1.6).toFixed(3), bright: +l.toFixed(3) };
}
export function moodName(a) { const [r, g, b] = a.col; if (a.str < .12) return 'neutral'; if (r >= g && r >= b) return b >= g * .98 && g < .92 ? 'pink / red' : g > b * 1.08 ? 'warm' : 'red'; if (b >= r && g > r * 1.1) return 'cyan / teal'; if (b >= r && b >= g) return 'blue'; return 'green' }
