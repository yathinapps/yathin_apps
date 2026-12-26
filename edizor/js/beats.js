/* Auto beat sync: onset detection (spectral flux) + tempo (autocorrelation) + beat grid snapped to onsets.
   Runs on a mono low-rate copy of the sound, entirely in the browser. */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]];[im[i], im[j]] = [im[j], im[i]] } }
  for (let len = 2; len <= n; len <<= 1) {
    const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr; re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr } }
  }
}
export function onsetEnvelope(x, rate) {
  const N = 1024, hop = 256, bins = Math.min(N / 2, Math.round(6000 / rate * N)), win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / (N - 1));
  const frames = Math.max(0, Math.floor((x.length - N) / hop)), env = new Float32Array(frames), prev = new Float32Array(bins), re = new Float32Array(N), im = new Float32Array(N);
  for (let f = 0; f < frames; f++) {
    const o = f * hop; for (let i = 0; i < N; i++) { re[i] = x[o + i] * win[i]; im[i] = 0 }
    fft(re, im); let s = 0;
    for (let b = 1; b < bins; b++) { const mag = Math.log1p(10 * Math.hypot(re[b], im[b])), d = mag - prev[b]; if (d > 0) s += d; prev[b] = mag }
    env[f] = s;
  }
  return { env, fps: rate / hop, off: N / 2 / rate };
}
export function detectBeats(x, rate, opt = {}) {
  const { env, fps, off } = onsetEnvelope(x, rate); const n = env.length; if (n < 8) return { beats: [], onsets: [], bpm: 0 };
  // normalize
  let mx = 0; for (const v of env) mx = Math.max(mx, v); if (mx > 0) for (let i = 0; i < n; i++) env[i] /= mx;
  // onsets: local max above an adaptive threshold
  const w = Math.round(fps * .5), minGap = Math.round(fps * (opt.minGap || .2)), onsets = [];
  let last = -1e9;
  for (let i = 2; i < n - 2; i++) {
    const v = env[i]; if (v < env[i - 1] || v < env[i + 1] || v < env[i - 2] || v < env[i + 2]) continue;
    let s = 0, c = 0; for (let k = Math.max(0, i - w); k < Math.min(n, i + w); k++) { s += env[k]; c++ } const thr = s / c * 1.35 + .06 * (opt.sensitivity ? 2 - opt.sensitivity : 1);
    if (v > thr && i - last >= minGap) { onsets.push({ t: i / fps + off, s: v }); last = i }
  }
  // tempo by autocorrelation (60-190 BPM), slight preference for 90-150
  let best = 0, bestLag = 0; const lo = Math.round(fps * 60 / 190), hi = Math.round(fps * 60 / 60), ac = new Float32Array(hi + 2);
  for (let L = lo - 1; L <= hi + 1; L++) { let s = 0; for (let i = 0; i + L < n; i++) s += env[i] * env[i + L]; ac[L] = s }
  for (let L = lo; L <= hi; L++) { const bpm = 60 * fps / L, s = ac[L] * Math.exp(-Math.pow(Math.log2(bpm / 120), 2) * .5); if (s > best) { best = s; bestLag = L } }
  let lag = bestLag; if (bestLag > lo && bestLag < hi) { const a = ac[bestLag - 1], b = ac[bestLag], c = ac[bestLag + 1], d = a - 2 * b + c; if (d < 0) lag = bestLag + .5 * (a - c) / d }
  // refine with onset spacing: median of gaps near the period
  const gaps = []; for (let i = 1; i < onsets.length; i++) { const g = onsets[i].t - onsets[i - 1].t, r = g / (lag / fps), k = Math.round(r); if (k >= 1 && k <= 4 && Math.abs(r - k) < .15) gaps.push(g / k) }
  gaps.sort((a, b) => a - b); const gm = gaps.slice(Math.floor(gaps.length * .2), Math.ceil(gaps.length * .8)), period = gm.length > 3 ? gm.reduce((a, b) => a + b, 0) / gm.length : lag / fps, bpm = lag ? 60 / period : 0;
  // phase: grid offset that lands on the most onset energy
  let bp = 0, bs = -1; const steps = 40;
  for (let k = 0; k < steps; k++) { const ph = period * k / steps; let s = 0; for (let t = ph; t < n / fps; t += period) { const i = Math.round((t - off) * fps); if (i < n) s += env[i] } if (s > bs) { bs = s; bp = ph } }
  // grid beats, each snapped to a close onset if there is one
  const beats = [];
  if (period > 0) for (let t = bp + off; t < n / fps; t += period) { let near = null; for (const o of onsets) if (Math.abs(o.t - t) < .09 && (!near || Math.abs(o.t - t) < Math.abs(near.t - t))) near = o; beats.push(+((near ? near.t : t)).toFixed(3)) }
  return { beats, onsets: onsets.map(o => +o.t.toFixed(3)), bpm: Math.round(bpm) };
}
