/* Media: import, probe, thumbnails, waveforms, proxies. Files are read in small slices
   (mediabunny BlobSource), so a 2-hour video never has to fit in memory. */
import { Input, BlobSource, ALL_FORMATS, CanvasSink, AudioSampleSink, Output, Mp4OutputFormat, StreamTarget, Conversion } from 'mediabunny';
import * as store from './store.js?v=4';

export const MEDIA = new Map();
const VID = /\.(mp4|m4v|mov|webm|mkv|ogv|avi|3gp)$/i, AUD = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|weba)$/i, IMG = /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i;
export function kindOf(f) {
  const t = f.type || '';
  if (t.startsWith('image/') || IMG.test(f.name)) return 'image';
  if (t.startsWith('audio/') || AUD.test(f.name)) return 'audio';
  if (t.startsWith('video/') || VID.test(f.name)) return 'video';
  return null;
}
let n = 0; export const uid = p => (p || 'm') + Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 5);
const listeners = new Set(); export const onMedia = f => listeners.add(f); const emit = m => listeners.forEach(f => { try { f(m) } catch (e) { console.error(e) } });

export async function addFile(file, opt = {}) {
  const kind = kindOf(file); if (!kind) throw new Error(file.name + ' is not a video, sound or picture file.');
  const m = { id: opt.id || uid('m'), name: file.name, kind, size: file.size, type: file.type, lastModified: file.lastModified, file, handle: opt.handle || null, opfs: opt.opfs || null, status: 'probing', dur: 0, w: 0, h: 0, rot: 0, hasVideo: false, hasAudio: false };
  MEDIA.set(m.id, m); emit(m);
  // a file that can't be read never stays behind as a half-loaded entry (its clips then count as offline, with a reconnect)
  try { await probe(m) } catch (e) { m.status = 'error'; m.error = e.message || String(e); if (MEDIA.get(m.id) === m) MEDIA.delete(m.id); emit(m); throw e }
  m.status = 'ready'; emit(m);
  return m;
}
export function url(m) { if (!m.url && m.file) m.url = URL.createObjectURL(m.file); return m.proxyUrl || m.url }
export function fullUrl(m) { if (!m.url && m.file) m.url = URL.createObjectURL(m.file); return m.url }

async function probe(m) {
  if (m.kind === 'image') {
    const bmp = await createImageBitmap(m.file).catch(() => null);
    if (!bmp) throw new Error("Couldn't read the picture " + m.name);
    let b = bmp; if (Math.max(bmp.width, bmp.height) > 4096) { const s = 4096 / Math.max(bmp.width, bmp.height); b = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * s), resizeHeight: Math.round(bmp.height * s) }); bmp.close() }
    m.bitmap = b; m.w = b.width; m.h = b.height; m.dur = 0; m.hasVideo = true; m.thumb = await thumbFromBitmap(b); return;
  }
  try {
    const input = new Input({ source: new BlobSource(m.file), formats: ALL_FORMATS });
    m.input = input;
    const [vt, at] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]);
    m.vtrack = vt && await vt.canDecode() ? vt : null; m.atrack = at && await at.canDecode() ? at : null;
    if (vt && !m.vtrack) m.warn = "This browser can't decode the picture in this file (" + (vt.codec || '?') + ').';
    m.hasVideo = !!m.vtrack; m.hasAudio = !!m.atrack;
    if (m.vtrack) { m.w = m.vtrack.displayWidth; m.h = m.vtrack.displayHeight; m.rot = m.vtrack.rotation || 0; m.codec = m.vtrack.codec }
    if (m.atrack) { m.sr = m.atrack.sampleRate; m.ch = m.atrack.numberOfChannels; m.acodec = m.atrack.codec }
    m.dur = await input.computeDuration();
    if (m.kind === 'video' && !m.hasVideo && m.hasAudio && !vt) m.kind = 'audio';
    if (!m.hasVideo && !m.hasAudio) throw new Error('no tracks');
  } catch (e) {
    // fallback: let the browser's own player read it (preview works; export needs a supported file)
    const info = await elementInfo(m); if (!info) throw new Error("Couldn't open " + m.name + '. Try MP4 (H.264/AAC), WebM, MP3 or WAV.');
    m.dur = info.dur; m.w = info.w; m.h = info.h; m.hasVideo = info.w > 0; m.hasAudio = true; m.noDecode = true;
    m.warn = 'Preview only: Edizor can play this file but can’t export it. Convert it to MP4 first (Media → ⋯ → Convert).';
  }
  if (m.hasVideo) m.thumb = await thumbDataURL(m, Math.min(1, (m.dur || 0) / 3)).catch(() => null);
}
function elementInfo(m) {
  return new Promise(ok => {
    const el = document.createElement(m.kind === 'audio' ? 'audio' : 'video'); el.preload = 'metadata'; el.muted = true; let done = false;
    const fin = r => { if (done) return; done = true; el.removeAttribute('src'); el.load(); ok(r) };
    el.onloadedmetadata = () => fin(isFinite(el.duration) && el.duration > 0 ? { dur: el.duration, w: el.videoWidth || 0, h: el.videoHeight || 0 } : null);
    el.onerror = () => fin(null); setTimeout(() => fin(null), 15000); el.src = fullUrl(m);
  });
}
async function thumbFromBitmap(b) { const c = document.createElement('canvas'), s = 160 / Math.max(b.width, b.height); c.width = Math.max(1, Math.round(b.width * s)); c.height = Math.max(1, Math.round(b.height * s)); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', .75) }
async function thumbDataURL(m, t) {
  if (m.noDecode || !m.vtrack) return null;
  const sink = new CanvasSink(m.vtrack, { width: 160, height: 90, fit: 'contain', poolSize: 0 });
  const r = await sink.getCanvas(Math.max(0, t)); if (!r) return null;
  const c = document.createElement('canvas'); c.width = 160; c.height = 90; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 160, 90); x.drawImage(r.canvas, 0, 0); return c.toDataURL('image/jpeg', .7);
}

// ── lazy timeline thumbnails (one decoder per file, newest requests first, small LRU cache) ──
const TH = new Map(), MAXTH = 500; const queue = []; let busyTh = false;
export function thumb(m, t, step, redraw) {
  if (m.kind === 'image') return m.bitmap; if (!m.vtrack) return null;
  const q = Math.max(0, Math.round(t / step) * step), key = m.id + '@' + q.toFixed(2);
  const hit = TH.get(key); if (hit) { TH.delete(key); TH.set(key, hit); return hit === 1 ? null : hit }
  TH.set(key, 1); queue.push({ m, t: Math.min(q, Math.max(0, m.dur - .05)), key, redraw }); if (queue.length > 80) { const x = queue.shift(); TH.delete(x.key) }
  pump(); return nearest(m, q, step);
}
function nearest(m, q, step) { for (let k = 1; k < 6; k++) for (const s of [-1, 1]) { const h = TH.get(m.id + '@' + Math.max(0, q + s * k * step).toFixed(2)); if (h && h !== 1) return h } return null }
async function pump() {
  if (busyTh) return; busyTh = true;
  try {
    while (queue.length) {
      const j = queue.pop();
      try {
        if (!j.m.thSink) j.m.thSink = new CanvasSink(j.m.vtrack, { width: 96, height: 54, fit: 'cover', poolSize: 0 });
        const r = await j.m.thSink.getCanvas(j.t);
        if (r) { const b = await createImageBitmap(r.canvas); TH.set(j.key, b); while (TH.size > MAXTH) { const k = TH.keys().next().value, v = TH.get(k); if (v && v.close) v.close(); TH.delete(k) } j.redraw && j.redraw() }
        else TH.delete(j.key);
      } catch (e) { TH.delete(j.key) }
    }
  } finally { busyTh = false }
}

// ── waveforms: peaks per 0.05 s, computed in 20 s chunks only where the timeline looks ──
const BK = .05, CH = 20, PK = Math.round(CH / BK); const pq = []; let busyPk = false;
export function peaksAt(m, t0, t1, redraw) {
  if (!m.atrack) return null; m.peaks = m.peaks || new Map();
  const a = Math.max(0, Math.floor(t0 / CH)), b = Math.floor(Math.min(t1, m.dur) / CH);
  for (let c = a; c <= b && c - a < 40; c++) if (!m.peaks.has(c)) { m.peaks.set(c, null); pq.push({ m, c, redraw }) }
  pumpPk(); return { get: t => { const c = Math.floor(t / CH), arr = m.peaks.get(c); if (!arr) return -1; return arr[Math.min(PK - 1, Math.floor((t - c * CH) / BK))] } };
}
async function pumpPk() {
  if (busyPk) return; busyPk = true;
  try {
    while (pq.length) {
      const j = pq.pop(), m = j.m, arr = new Float32Array(PK);
      try {
        if (!m.pkSink) m.pkSink = new AudioSampleSink(m.atrack);
        const t0 = j.c * CH, t1 = Math.min(m.dur, t0 + CH);
        for await (const s of m.pkSink.samples(t0, t1)) {
          const nfr = s.numberOfFrames, buf = new Float32Array(nfr); s.copyTo(buf, { planeIndex: 0, format: 'f32-planar' });
          const st = s.timestamp, dt = 1 / s.sampleRate;
          for (let i = 0; i < nfr; i += 4) { const tt = st + i * dt - t0; if (tt < 0 || tt >= CH) continue; const k = Math.floor(tt / BK), v = Math.abs(buf[i]); if (v > arr[k]) arr[k] = v }
          s.close();
        }
        m.peaks.set(j.c, arr); j.redraw && j.redraw();
      } catch (e) { m.peaks.set(j.c, arr) }
      await new Promise(r => setTimeout(r, 0));
    }
  } finally { busyPk = false }
}

// ── decode a mono low-rate copy of some audio (for beat detection / captions) ──
export async function decodeMono(m, t0, t1, rate, onp) {
  if (!m.atrack) throw new Error('That clip has no sound.');
  const sink = new AudioSampleSink(m.atrack), len = Math.ceil((t1 - t0) * rate), out = new Float32Array(len), cnt = new Uint16Array(len);
  for await (const s of sink.samples(t0, t1)) {
    const nfr = s.numberOfFrames, ch = s.numberOfChannels, sr = s.sampleRate, bufs = [];
    for (let c = 0; c < Math.min(ch, 2); c++) { const b = new Float32Array(nfr); s.copyTo(b, { planeIndex: c, format: 'f32-planar' }); bufs.push(b) }
    const st = s.timestamp; s.close();
    for (let i = 0; i < nfr; i++) { const k = Math.floor((st + i / sr - t0) * rate); if (k < 0 || k >= len) continue; let v = 0; for (const b of bufs) v += b[i]; out[k] += v / bufs.length; cnt[k]++ }
    onp && onp(Math.min(1, (st - t0) / (t1 - t0)));
  }
  for (let i = 0; i < len; i++) if (cnt[i]) out[i] /= cnt[i];
  return out;
}

// ── preview proxy (small H.264 copy in OPFS) for very big / 4K files: export still uses the original ──
export async function makeProxy(m, onp, signal) {
  if (!m.vtrack || !store.hasOPFS) throw new Error('A preview copy needs a video this browser can decode.');
  const name = m.id + '-proxy.mp4', h = await store.opfsHandle('edizor-proxy', name), w = await h.createWritable();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target: new StreamTarget(w, { chunked: true }) });
  const conv = await Conversion.init({ input: m.input, output, video: { width: Math.min(960, m.w), bitrate: 1.2e6 }, audio: { discard: true } });
  if (!conv.isValid) throw new Error('This video can’t be converted here.');
  conv.onProgress = p => onp && onp(p); if (signal) signal.addEventListener('abort', () => conv.cancel());
  await conv.execute();
  const f = await h.getFile(); m.proxyUrl = URL.createObjectURL(f); m.proxy = name; return m;
}
export async function loadProxy(m) { if (!m.proxy) return; const f = await store.opfsFile('edizor-proxy', m.proxy); if (f) m.proxyUrl = URL.createObjectURL(f); else m.proxy = null }

export function forget(m) { if (m.url) URL.revokeObjectURL(m.url); if (m.proxyUrl) URL.revokeObjectURL(m.proxyUrl); try { m.input && m.input.dispose && m.input.dispose() } catch (e) { } MEDIA.delete(m.id); emit(m) }
export function meta(m) { return { id: m.id, name: m.name, kind: m.kind, size: m.size, type: m.type, lastModified: m.lastModified, dur: m.dur, w: m.w, h: m.h, handle: m.handle || null, opfs: m.opfs || null, proxy: m.proxy || null, hasAudio: m.hasAudio, hasVideo: m.hasVideo } }
