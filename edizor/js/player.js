/* Preview engine. Video/sound plays from the original files through the browser's own player
   (streamed from disk, never loaded whole); every frame is drawn through the WebGL compositor,
   and each clip's sound goes through a Web Audio gain (0–300%). */
import { Renderer } from './render.js?v=4';
import { drawText } from './effects.js?v=4';
import { S, layersAt, clipAt, srcTime, speedAt, fadeGain, track, end, duration, outSize } from './model.js?v=4';
import { MEDIA, url } from './media.js?v=4';

export class Player {
  constructor(canvas) {
    this.canvas = canvas; this.r = new Renderer(canvas); this.t = 0; this.playing = false; this.dirty = true; this.pool = new Map(); this.texts = new Map(); this.preview = null;
    this.box = document.createElement('div'); this.box.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;left:-9px;top:-9px'; document.body.appendChild(this.box);
    this.onTime = () => { }; this.fpsT = 0; this.frames = 0; this.fps = 0;
    const loop = now => { try { this.tick(now) } catch (e) { console.error(e) } requestAnimationFrame(loop) }; requestAnimationFrame(loop);
  }
  ac() {
    if (!this.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; this.ctx = new AC({ latencyHint: 'interactive' }); this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
      for (const arr of this.pool.values()) for (const e of arr) this.hook(e) }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => { }); return this.ctx;
  }
  hook(e) { if (!this.ctx || e.node) return; try { e.node = this.ctx.createMediaElementSource(e.el); e.gain = this.ctx.createGain(); e.gain.gain.value = 0; e.node.connect(e.gain); e.gain.connect(this.master) } catch (err) { console.warn(err) } }
  resize() {
    const wrap = this.canvas.parentElement; if (!wrap) return; const W = wrap.clientWidth, H = wrap.clientHeight; if (!W || !H) return;
    const [ow, oh] = outSize(S.p.aspect, 720), k = Math.min(W / ow, H / oh), cw = Math.floor(ow * k), ch = Math.floor(oh * k);
    this.canvas.style.width = cw + 'px'; this.canvas.style.height = ch + 'px';
    const dpr = Math.min(2, window.devicePixelRatio || 1), s = Math.min(1, Math.max(ow, oh) / Math.max(cw * dpr, ch * dpr)) * dpr;
    let rw = Math.round(cw * s), rh = Math.round(ch * s); const cap = 1280 / Math.max(rw, rh); if (cap < 1) { rw = Math.round(rw * cap); rh = Math.round(rh * cap) }
    this.r.size(rw, rh); this.dirty = true;
  }
  seek(t) { this.t = Math.max(0, Math.min(t, Math.max(duration(), 0))); if (this.playing) { this.t0 = this.t; this.p0 = performance.now() } this.dirty = true; this.sync(true); this.onTime(this.t) }
  play() { if (this.playing) return; this.ac(); if (this.t >= duration() - .02) this.t = 0; this.playing = true; this.t0 = this.t; this.p0 = performance.now(); this.sync(true) }
  pause() { if (!this.playing) return; this.playing = false; for (const arr of this.pool.values()) for (const e of arr) { try { e.el.pause() } catch (x) { } if (e.gain) e.gain.gain.value = 0 } this.dirty = true; this.onTime(this.t) }
  toggle() { this.playing ? this.pause() : this.play() }
  // element pool: up to 3 players per file, handed to the clips that need them now (or next)
  els(m) {
    let arr = this.pool.get(m.id); if (!arr) { arr = []; this.pool.set(m.id, arr) }
    return arr;
  }
  newEl(m) {
    const el = document.createElement(m.kind === 'audio' ? 'audio' : 'video'); el.preload = 'auto'; el.playsInline = true; el.muted = false; el.src = url(m); el.crossOrigin = 'anonymous';
    el.addEventListener('seeked', () => { this.dirty = true }); el.addEventListener('loadeddata', () => { this.dirty = true });
    this.box.appendChild(el); const e = { el, clip: null, m }; this.hook(e); return e;
  }
  reloadMedia(m) { const arr = this.pool.get(m.id); if (!arr) return; for (const e of arr) { const ct = e.el.currentTime; e.el.src = url(m); try { e.el.currentTime = ct } catch (x) { } } }
  dropMedia(id) { const arr = this.pool.get(id); if (!arr) return; for (const e of arr) { try { e.el.pause(); e.el.removeAttribute('src'); e.el.load(); e.el.remove(); e.node && e.node.disconnect() } catch (x) { } } this.pool.delete(id) }
  sync(force) {
    const t = this.t, want = new Map(); // clip -> role
    for (const c of S.p.clips) { if (!c.media) continue; const m = MEDIA.get(c.media); if (!m || m.kind === 'image' || m.status !== 'ready') continue;
      if (t >= c.start - 1e-6 && t < end(c)) want.set(c, 'now'); else if (this.playing && c.start > t && c.start - t < 1.5) want.set(c, 'next'); else if (!this.playing && c.start > t && c.start - t < .5) want.set(c, 'next') }
    const byMedia = new Map(); for (const [c, role] of want) { const k = c.media; if (!byMedia.has(k)) byMedia.set(k, []); byMedia.get(k).push([c, role]) }
    // release elements whose clip is gone
    for (const [mid, arr] of this.pool) for (const e of arr) if (e.clip && !(want.has(e.clip) && S.p.clips.includes(e.clip))) { e.clip = null; try { e.el.pause() } catch (x) { } if (e.gain) e.gain.gain.value = 0 }
    for (const [mid, list] of byMedia) {
      const m = MEDIA.get(mid), arr = this.els(m); list.sort((a, b) => (a[1] === 'now' ? 0 : 1) - (b[1] === 'now' ? 0 : 1) || a[0].start - b[0].start);
      for (const [c, role] of list) {
        let e = arr.find(x => x.clip === c);
        if (!e) { e = arr.find(x => !x.clip); if (!e && arr.length < 3) { e = this.newEl(m); arr.push(e) } if (!e) continue; e.clip = c }
        const tr = track(c.track), lt = role === 'now' ? t - c.start : 0, target = Math.min(srcTime(c, lt), Math.max(0, (m.dur || 1e9) - .04)), el = e.el;
        if (role === 'next') { if (Math.abs(el.currentTime - target) > .05 && !el.seeking) el.currentTime = target; if (!el.paused) el.pause(); if (e.gain) e.gain.gain.value = 0; continue }
        const g = (tr && tr.mute) || c.mute ? 0 : (c.vol == null ? 1 : c.vol) * fadeGain(c, lt);
        if (e.gain) e.gain.gain.value = this.playing ? g : 0; else el.volume = Math.min(1, g);
        if (this.playing) {
          const rate = Math.max(.0625, Math.min(16, speedAt(c, lt))); if (Math.abs(el.playbackRate - rate) > .01) el.playbackRate = rate;
          const drift = Math.abs(el.currentTime - target); if ((drift > .3 && !el.seeking) || force) { if (drift > .04) el.currentTime = target }
          if (el.paused) { const p = el.play(); if (p && p.catch) p.catch(() => { }) }
        } else {
          if (!el.paused) el.pause();
          if (Math.abs(el.currentTime - target) > 1 / 120 && !el.seeking) el.currentTime = target;
        }
      }
    }
    // free players of files no longer used anywhere
    for (const id of [...this.pool.keys()]) if (!S.p.clips.some(c => c.media === id)) this.dropMedia(id);
    // many files on the timeline: keep only a few idle players around (each one holds decoder memory, and browsers cap how many can exist)
    if (this.pool.size > 6) { this.idle = this.idle || new Map(); const now = performance.now(), idle = [];
      for (const [id, arr] of this.pool) { if (byMedia.has(id) || arr.some(e => e.clip)) { this.idle.set(id, now); continue } idle.push([this.idle.get(id) || 0, id]) }
      idle.sort((a, b) => a[0] - b[0]); while (this.pool.size > 6 && idle.length) { const id = idle.shift()[1]; this.dropMedia(id); this.idle.delete(id) } }
  }
  src(c, lt, m) {
    if (c.text) {
      let tc = this.texts.get(c.id); const W = this.r.w, H = this.r.h;
      if (!tc) { tc = document.createElement('canvas'); this.texts.set(c.id, tc) } if (tc.width !== W || tc.height !== H) { tc.width = W; tc.height = H }
      drawText(tc.getContext('2d'), W, H, c.text, lt, c.dur); return { key: 'tx:' + c.id, src: tc, ver: null, sw: W, sh: H };
    }
    if (m.kind === 'image') return { key: 'im:' + m.id, src: m.bitmap, ver: 1, sw: m.w, sh: m.h };
    const arr = this.pool.get(m.id), e = arr && arr.find(x => x.clip === c), key = 'v:' + c.id;
    if (e && e.el.readyState >= 2 && e.el.videoWidth) return { key, src: e.el, ver: null, sw: e.el.videoWidth, sh: e.el.videoHeight };
    if (this.r.has(key)) return { key, src: null, ver: 'keep', sw: m.w, sh: m.h };
    return null;
  }
  tick(now) {
    if (this.playing) {
      this.t = this.t0 + (now - this.p0) / 1000; const D = duration();
      if (this.t >= D) { this.t = D; this.pause() }
      this.sync(false); this.dirty = true; this.onTime(this.t);
    }
    if (this.preview) { const pv = this.preview, el = (now - pv.t0) / 1000, d = pv.d || .5; pv.lt = pv.fixed != null ? pv.fixed : el % (d + .35); pv.p = Math.min(1, pv.lt / d); this.dirty = true }
    if (!this.dirty) return; this.dirty = false;
    const L = layersAt(this.t, (c, lt, m) => this.src(c, lt, m), this.preview);
    this.r.render(L, this.t);
    // forget textures of clips not on screen
    if (++this.frames % 120 === 0) { const keep = new Set(L.map(l => l.key)); for (const c of S.p.clips) keep.add('v:' + c.id); for (const m of MEDIA.values()) keep.add('im:' + m.id); this.r.dropExcept(keep); for (const id of [...this.texts.keys()]) if (!S.p.clips.some(c => c.id === id)) this.texts.delete(id) }
  }
}
