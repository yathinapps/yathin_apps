/* Export: decodes every clip with WebCodecs (mediabunny), draws each frame with the same WebGL compositor
   as the preview, mixes the sound (volume 0–300%, fades, speed), and encodes H.264 + AAC into an MP4
   that streams straight to a file on disk (File System Access) or to OPFS, then downloads. */
import { Output, Mp4OutputFormat, StreamTarget, BufferTarget, CanvasSource, AudioSampleSource, AudioSample, VideoSampleSink, AudioSampleSink, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import { Renderer } from './render.js?v=4';
import { drawText } from './effects.js?v=4';
import { S, layersAt, srcTime, fadeGain, track, end, duration, outSize } from './model.js?v=4';
import { MEDIA } from './media.js?v=4';
import * as store from './store.js?v=4';

const SR = 48000;
let aacReady = null;
async function ensureAAC() {
  if (await canEncodeAudio('aac', { sampleRate: SR, numberOfChannels: 2, bitrate: 192e3 })) return 'native';
  if (!aacReady) aacReady = import('../lib/mediabunny-aac-encoder.min.mjs').then(m => { m.registerAacEncoder(); return 'wasm' });
  return aacReady;
}

class ClipVideo {
  constructor(c, m) { this.c = c; this.m = m; this.cur = null; this.next = null; this.it = null; this.done = false }
  async at(st) {
    if (!this.it) { const sink = new VideoSampleSink(this.m.vtrack); this.it = sink.samples(Math.max(0, st - .001)) }
    while (!this.done) {
      if (!this.next) { const r = await this.it.next(); if (r.done) { this.done = true; break } this.next = r.value }
      if (this.next.timestamp <= st + 1e-4 || !this.cur) { if (this.cur) this.cur.close(); this.cur = this.next; this.next = null; this.ver = (this.ver || 0) + 1; continue }
      break;
    }
    return this.cur;
  }
  close() { try { this.cur && this.cur.close(); this.next && this.next.close(); this.it && this.it.return && this.it.return() } catch (e) { } }
}
class ClipAudio {
  // decodes the clip's sound once, in order, and resamples it to 48 kHz following the clip's speed curve
  constructor(c, m) { this.c = c; this.m = m; this.chunks = []; this.done = false; this.it = null; this.lastT = 0 }
  async ensure(st) {
    if (!this.it) { const sink = new AudioSampleSink(this.m.atrack); this.it = sink.samples(Math.max(0, srcTime(this.c, 0) - .05)) }
    while (!this.done && (!this.chunks.length || this.chunks[this.chunks.length - 1].t1 < st)) {
      const r = await this.it.next(); if (r.done) { this.done = true; break }
      const s = r.value, n = s.numberOfFrames, ch = s.numberOfChannels, L = new Float32Array(n); s.copyTo(L, { planeIndex: 0, format: 'f32-planar' });
      let R = L; if (ch > 1) { R = new Float32Array(n); s.copyTo(R, { planeIndex: 1, format: 'f32-planar' }) }
      this.chunks.push({ t0: s.timestamp, t1: s.timestamp + n / s.sampleRate, sr: s.sampleRate, L, R, n }); s.close();
    }
  }
  sample(st) { // linear interpolation at source time st
    const ch = this.chunks; let i = this.ci || 0; while (i < ch.length - 1 && ch[i].t1 <= st) i++; while (i > 0 && ch[i].t0 > st) i--; this.ci = i;
    const k = ch[i]; if (!k || st < k.t0 || st >= k.t1) return null; const x = (st - k.t0) * k.sr, j = Math.floor(x), f = x - j, j2 = Math.min(k.n - 1, j + 1);
    return [k.L[j] + (k.L[j2] - k.L[j]) * f, k.R[j] + (k.R[j2] - k.R[j]) * f];
  }
  async mix(outL, outR, t0, n) {
    const c = this.c, tr = track(c.track); if ((tr && tr.mute) || c.mute) return;
    const vol = c.vol == null ? 1 : c.vol; if (vol <= 0) return;
    const lt1 = t0 + n / SR - c.start; await this.ensure(srcTime(c, Math.min(c.dur, lt1)) + .05);
    for (let j = 0; j < n; j++) {
      const lt = t0 + j / SR - c.start; if (lt < 0 || lt >= c.dur) continue;
      const v = this.sample(srcTime(c, lt)); if (!v) continue; const g = vol * fadeGain(c, lt); outL[j] += v[0] * g; outR[j] += v[1] * g;
    }
    // drop decoded sound we've passed
    const keepFrom = srcTime(c, Math.max(0, t0 - c.start)) - .1; while (this.chunks.length > 2 && this.chunks[0].t1 < keepFrom) { this.chunks.shift(); this.ci = Math.max(0, (this.ci || 0) - 1) }
  }
  close() { try { this.it && this.it.return && this.it.return() } catch (e) { } this.chunks = [] }
}

export function check() {
  const probs = [];
  for (const c of S.p.clips) { if (!c.media) continue; const m = MEDIA.get(c.media); if (!m) probs.push('Some clips’ videos aren’t connected: press “Reconnect your videos” first.'); else if (m.noDecode) probs.push(m.name + ' can’t be exported (convert it to MP4 first).') }
  if (!S.p.clips.length) probs.push('Add a clip first.');
  return [...new Set(probs)];
}

/* opt: {res: 720|1080, fps, bitrate, to: 'file'|'download', fileHandle, onProgress(p, info), signal} → {file, name, where} */
export async function exportMp4(opt) {
  const [W, H] = outSize(S.p.aspect, opt.res || 720), fps = opt.fps || S.p.fps || 30, D = opt.dur || duration();
  if (!(D > 0)) throw new Error('The timeline is empty.');
  if (!await canEncodeVideo('avc', { width: W, height: H, bitrate: 4e6 })) throw new Error('This browser can’t make H.264 video. Use Chrome or Edge on a computer.');
  const aMode = await ensureAAC();
  const name = (S.p.name || 'edizor').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60) + '-' + (opt.res || 720) + 'p.mp4';
  let writable, where, opfsName = null, fileHandle = opt.fileHandle || null;
  if (fileHandle) { writable = await fileHandle.createWritable(); where = 'file' }
  else if (store.hasOPFS) { opfsName = 'export-' + Date.now() + '.mp4'; for (const n of await store.opfsList('edizor-export')) await store.opfsRemove('edizor-export', n); const h = await store.opfsHandle('edizor-export', opfsName); writable = await h.createWritable(); fileHandle = h; where = 'opfs' }
  const target = writable ? new StreamTarget(writable, { chunked: true, chunkSize: 4 * 1024 * 1024 }) : new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: writable ? false : 'in-memory' }), target });
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const R = new Renderer(canvas); R.size(W, H);
  const vsrc = new CanvasSource(canvas, { codec: 'avc', bitrate: opt.bitrate || (opt.res >= 1080 ? 8e6 : 4.5e6), keyFrameInterval: 2, latencyMode: 'quality' });
  output.addVideoTrack(vsrc, { frameRate: fps });
  const hasSound = S.p.clips.some(c => { const m = c.media && MEDIA.get(c.media); return m && m.atrack });
  let asrc = null; if (hasSound || true) { asrc = new AudioSampleSource({ codec: 'aac', bitrate: 192e3 }); output.addAudioTrack(asrc) }
  const vids = new Map(), auds = new Map(), texts = new Map();
  const cancelled = () => opt.signal && opt.signal.aborted;
  let ok = false;
  try {
    await output.start();
    const N = Math.max(1, Math.round(D * fps)), CH = Math.round(SR / 2); let aT = 0; const t0w = performance.now();
    for (let i = 0; i < N; i++) {
      if (cancelled()) throw new DOMException('Cancelled', 'AbortError');
      const t = i / fps;
      // gather frames for the visible clips
      const need = new Map();
      for (let k = S.p.tracks.length - 1; k >= 0; k--) { const tr = S.p.tracks[k]; if (tr.kind === 'audio' || tr.hide) continue; for (const c of S.p.clips) if (c.track === tr.id && t >= c.start - 1e-6 && t < end(c) - 1e-6 && c.media) { const m = MEDIA.get(c.media); if (m && m.vtrack) need.set(c, m) } }
      const frames = new Map();
      for (const [c, m] of need) { let v = vids.get(c.id); if (!v) { v = new ClipVideo(c, m); vids.set(c.id, v) } const st = Math.min(srcTime(c, t - c.start), m.dur - .001); const s = await v.at(st); if (s) frames.set(c.id, { s, ver: v.ver }) }
      for (const [id, v] of vids) { const c = S.p.clips.find(x => x.id === id); if (!c || t >= end(c) + .001) { v.close(); vids.delete(id) } }
      const L = layersAt(t, (c, lt, m) => {
        if (c.text) { let tc = texts.get(c.id); if (!tc) { tc = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H }); texts.set(c.id, tc) } drawText(tc.getContext('2d'), W, H, c.text, lt, c.dur); return { key: 'tx:' + c.id, src: tc, ver: null, sw: W, sh: H } }
        if (m.kind === 'image') return { key: 'im:' + m.id, src: m.bitmap, ver: 1, sw: m.w, sh: m.h };
        const f = frames.get(c.id); if (!f) return null; const key = 'v:' + c.id;
        if (R.has(key) && (R.tex.get(key).ver === f.ver)) return { key, src: null, ver: f.ver, sw: f.s.codedWidth, sh: f.s.codedHeight, rot: f.s.rotation };
        const vf = f.s.toVideoFrame(); const out = { key, src: vf, ver: f.ver, sw: vf.displayWidth, sh: vf.displayHeight, rot: f.s.rotation, close: vf }; return out;
      });
      R.render(L, t);
      for (const l of L) if (l.src && l.src.close && l.src instanceof VideoFrame) l.src.close();
      await vsrc.add(t, 1 / fps);
      // sound, half a second at a time, kept just ahead of the picture
      while (asrc && aT < Math.min(D, t + 1 / fps + .5)) {
        const n = Math.min(CH, Math.max(1, Math.round((D - aT) * SR))); const Lb = new Float32Array(n), Rb = new Float32Array(n);
        for (const c of S.p.clips) { if (!c.media || c.start >= aT + n / SR || end(c) <= aT) continue; const m = MEDIA.get(c.media); if (!m || !m.atrack) continue; let a = auds.get(c.id); if (!a) { a = new ClipAudio(c, m); auds.set(c.id, a) } await a.mix(Lb, Rb, aT, n) }
        for (const [id, a] of auds) { const c = S.p.clips.find(x => x.id === id); if (!c || end(c) < aT) { a.close(); auds.delete(id) } }
        for (let j = 0; j < n; j++) { Lb[j] = Math.max(-1, Math.min(1, Lb[j])); Rb[j] = Math.max(-1, Math.min(1, Rb[j])) }
        const data = new Float32Array(n * 2); data.set(Lb, 0); data.set(Rb, n);
        const smp = new AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate: SR, timestamp: aT }); await asrc.add(smp); smp.close();
        aT += n / SR;
      }
      if (i % 5 === 0 || i === N - 1) { const el = (performance.now() - t0w) / 1000, p = (i + 1) / N; opt.onProgress && opt.onProgress(p, { frame: i + 1, frames: N, eta: p > .01 ? el / p - el : null, audio: aMode }) }
      if (i % 30 === 0) await new Promise(r => setTimeout(r, 0));
    }
    await output.finalize(); ok = true;
  } catch (e) {
    try { await output.cancel() } catch (x) { }
    if (opfsName) await store.opfsRemove('edizor-export', opfsName);
    throw e;
  } finally {
    for (const v of vids.values()) v.close(); for (const a of auds.values()) a.close();
    try { R.gl.getExtension('WEBGL_lose_context') && R.gl.getExtension('WEBGL_lose_context').loseContext() } catch (e) { }
  }
  let file;
  if (writable) file = await fileHandle.getFile(); else file = new File([target.buffer], name, { type: 'video/mp4' });
  return { file, name, where, aMode, w: W, h: H, dur: D };
}
