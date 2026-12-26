/* Project model: tracks, clips, edits (split, trim, delete, ripple, move), undo/redo, and the layer list
   that both the preview and the export draw. */
import { rampInt, rampAt, subRamp, clipPasses, getFx } from './effects.js?v=4';
import { MEDIA, uid } from './media.js?v=4';

export const ASPECTS = { '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5] };
export function blank() {
  return { v: 1, id: uid('p'), name: 'My video', aspect: '16:9', fps: 30, beats: [], media: [],
    tracks: [{ id: 't1', kind: 'text', name: 'Text 1' }, { id: 'v1', kind: 'video', name: 'Video 1' }, { id: 'a1', kind: 'audio', name: 'Audio 1' }], clips: [] };
}
export const S = { p: blank(), sel: new Set(), hist: [], hi: -1, ripple: false, snap: true };
const subs = new Set(); export const onChange = f => subs.add(f);
export function changed(what) { subs.forEach(f => { try { f(what) } catch (e) { console.error(e) } }) }
export function commit(label) {
  const j = JSON.stringify(S.p); if (S.hist[S.hi] === j) { changed('edit'); return }
  S.hist = S.hist.slice(0, S.hi + 1); S.hist.push(j); if (S.hist.length > 120) S.hist.shift(); S.hi = S.hist.length - 1; changed('edit');
}
export function resetHistory() { S.hist = [JSON.stringify(S.p)]; S.hi = 0 }
export function undo() { if (S.hi <= 0) return false; S.hi--; S.p = JSON.parse(S.hist[S.hi]); cleanSel(); changed('undo'); return true }
export function redo() { if (S.hi >= S.hist.length - 1) return false; S.hi++; S.p = JSON.parse(S.hist[S.hi]); cleanSel(); changed('undo'); return true }
function cleanSel() { for (const id of [...S.sel]) if (!clip(id)) S.sel.delete(id) }
export const canUndo = () => S.hi > 0, canRedo = () => S.hi < S.hist.length - 1;

export const track = id => S.p.tracks.find(t => t.id === id);
export const clip = id => S.p.clips.find(c => c.id === id);
export const trackClips = tid => S.p.clips.filter(c => c.track === tid).sort((a, b) => a.start - b.start);
export const end = c => c.start + c.dur;
export function duration() { let d = 0; for (const c of S.p.clips) d = Math.max(d, end(c)); return d }
export function clipAt(tid, t) { let best = null; for (const c of S.p.clips) if (c.track === tid && t >= c.start - 1e-6 && t < end(c) - 1e-6) { if (!best || c.start > best.start) best = c } return best }
export function nextAdj(c) { let n = null; for (const o of S.p.clips) if (o !== c && o.track === c.track && Math.abs(o.start - end(c)) < 1 / 50) n = o; return n }
export function prevAdj(c) { let n = null; for (const o of S.p.clips) if (o !== c && o.track === c.track && Math.abs(end(o) - c.start) < 1 / 50) n = o; return n }

// time mapping (speed + velocity ramps)
export const srcOffset = (c, lt) => (c.speed || 1) * (c.ramp ? c.dur * rampInt(c.ramp, Math.max(0, Math.min(1, lt / c.dur))) + (lt > c.dur ? (lt - c.dur) * rampAt(c.ramp, 1) : 0) : lt);
export const srcTime = (c, lt) => (c.in || 0) + srcOffset(c, lt);
export const speedAt = (c, lt) => (c.speed || 1) * (c.ramp ? rampAt(c.ramp, Math.max(0, Math.min(1, lt / c.dur))) : 1);
export function maxDur(c) { const m = MEDIA.get(c.media) || (S.p.media.find(x => x.id === c.media)); if (!m || m.kind === 'image' || !m.dur) return 1e6; const left = m.dur - (c.in || 0); const avg = c.ramp ? rampInt(c.ramp, 1) : 1; return Math.max(.05, left / ((c.speed || 1) * avg)) }
export function fadeGain(c, lt) { let g = 1; if (c.fadeIn > 0 && lt < c.fadeIn) g *= lt / c.fadeIn; if (c.fadeOut > 0 && lt > c.dur - c.fadeOut) g *= Math.max(0, (c.dur - lt) / c.fadeOut); return g }

export function addTrack(kind) { const n = S.p.tracks.filter(t => t.kind === kind).length + 1, t = { id: uid('t'), kind, name: (kind === 'video' ? 'Video ' : kind === 'audio' ? 'Audio ' : 'Text ') + n };
  // video/text tracks go above the first video track, audio at the bottom
  if (kind === 'audio') S.p.tracks.push(t); else { const i = S.p.tracks.findIndex(x => x.kind !== 'text'); S.p.tracks.splice(kind === 'text' ? 0 : Math.max(0, i), 0, t) } return t }
// the main video track is the bottom one (the base layer); extra video tracks added later sit above it
export function mainVideo() { const v = S.p.tracks.filter(t => t.kind === 'video'); return v[v.length - 1] || null }
export function firstTrack(kind) { return (kind === 'video' ? mainVideo() : S.p.tracks.find(t => t.kind === kind)) || addTrack(kind) }
// empty space on a track (including before its first clip)
export function gapsOf(tid) { const out = []; let e = 0; for (const c of trackClips(tid)) { if (c.start > e + 1 / 50) out.push({ track: tid, t0: e, t1: c.start }); e = Math.max(e, end(c)) } return out }
export function gapAt(tid, t) { return gapsOf(tid).find(g => t >= g.t0 - 1e-6 && t <= g.t1 + 1e-6) || null }
// delete a gap: every clip after it on that track moves left by the gap's length
export function closeGap(tid, t0, t1) { const d = t1 - t0; if (!(d > 0)) return 0; for (const c of S.p.clips) if (c.track === tid && c.start >= t1 - 1e-6) c.start = Math.max(0, +(c.start - d).toFixed(6)); return d }
export function closeAllGaps(tid) { let n = 0; for (const g of gapsOf(tid).reverse()) { closeGap(tid, g.t0, g.t1); n++ } return n }
function free(tid, start, dur, except) { for (const c of S.p.clips) if (c.track === tid && c !== except && c.start < start + dur - 1e-6 && end(c) > start + 1e-6) return false; return true }
export function trackFor(kind, start, dur) { for (const t of S.p.tracks) if (t.kind === kind && free(t.id, start, dur)) return t; return addTrack(kind) }

export function newClip(m, tid, start, opt = {}) {
  const isImg = m.kind === 'image', d = opt.dur || (isImg ? 4 : m.dur);
  return Object.assign({ id: uid('c'), track: tid, media: m.id, name: m.name, start, in: 0, dur: Math.max(.1, d), speed: 1, ramp: null, vol: 1, fadeIn: 0, fadeOut: 0, xf: { x: 0, y: 0, s: 1, r: 0, op: 1, fit: 'contain' }, fx: [], tr: null, seed: Math.floor(Math.random() * 1000) }, opt.extra || {});
}
export function newText(content, start, dur, extra) {
  const tid = trackFor('text', start, dur).id;
  return Object.assign({ id: uid('c'), track: tid, media: null, name: content.slice(0, 30), start, in: 0, dur, speed: 1, vol: 1, fx: [], tr: null, seed: Math.floor(Math.random() * 1000),
    text: { content, font: 'Bold', size: .09, color: '#ffffff', strokeColor: '#000000', stroke: .08, x: .5, y: .5, anim: 'pop', animOut: true } }, extra || {});
}
// add media at the end of its track (videos/pictures → first video track, sound → first audio track)
export function appendMedia(m, at) {
  const kind = m.kind === 'audio' ? 'audio' : 'video', t = firstTrack(kind);
  const st = at != null ? at : trackClips(t.id).reduce((a, c) => Math.max(a, end(c)), 0);
  const c = newClip(m, t.id, st); if (!free(t.id, c.start, c.dur)) c.track = trackFor(kind, c.start, c.dur).id;
  S.p.clips.push(c); return c;
}

export function splitClip(c, t) {
  const lt = t - c.start; if (lt <= 1 / 30 || lt >= c.dur - 1 / 30) return null;
  const x = lt / c.dur, r = JSON.parse(JSON.stringify(c)); r.id = uid('c');
  r.start = t; r.in = srcTime(c, lt); r.dur = c.dur - lt; r.tr = null; r.fadeIn = 0;
  if (c.ramp) { r.ramp = subRamp(c.ramp, x, 1); c.ramp = subRamp(c.ramp, 0, x) }
  if (c.text && c.text.anim) r.text.anim = 'fade';
  const lf = [], rf = [];
  for (const e of c.fx || []) { const d = getFx(e.type); const a = e.at || 0, dd = e.d || (d && d.d) || c.dur;
    if (d && d.whole) { lf.push(Object.assign({}, e, { at: 0, d: lt })); rf.push(Object.assign({}, e, { id: uid('e'), at: 0, d: c.dur - lt })); continue }
    if (a + dd <= lt) lf.push(e); else if (a >= lt) rf.push(Object.assign({}, e, { at: a - lt })); else { lf.push(Object.assign({}, e, { d: lt - a })); rf.push(Object.assign({}, e, { id: uid('e'), at: 0, d: a + dd - lt })) } }
  c.fx = lf; r.fx = rf; c.dur = lt; c.fadeOut = 0;
  S.p.clips.push(r); return r;
}
export function splitAt(t, ids) {
  const targets = ids && ids.size ? S.p.clips.filter(c => ids.has(c.id)) : S.p.clips.filter(c => t > c.start && t < end(c));
  const made = []; for (const c of targets) { if (track(c.track) && track(c.track).lock) continue; const r = splitClip(c, t); if (r) made.push(r) } return made;
}
export function deleteClips(ids, ripple) {
  const del = S.p.clips.filter(c => ids.has(c.id));
  for (const c of del) {
    S.p.clips = S.p.clips.filter(x => x !== c);
    if (ripple) for (const o of S.p.clips) if (o.track === c.track && o.start >= end(c) - 1e-6) o.start = Math.max(0, o.start - c.dur);
  }
  ids.clear();
}
// trim one edge; side 'l' or 'r'; dt in seconds (positive = right)
export function trim(c, side, dt, ripple) {
  const m = MEDIA.get(c.media);
  if (side === 'l') {
    const minIn = c.media && m && m.kind !== 'image' ? -(c.in || 0) / (c.speed || 1) : -c.start;
    dt = Math.max(dt, minIn, -c.start); dt = Math.min(dt, c.dur - .1);
    c.in = (c.in || 0) + dt * (c.speed || 1); c.start += dt; c.dur -= dt;
    for (const e of c.fx || []) { const d = getFx(e.type); if (d && d.whole) { e.d = c.dur } else e.at = Math.max(0, (e.at || 0) - dt) }
  } else {
    const old = c.dur; c.dur = Math.max(.1, Math.min(c.dur + dt, c.media ? maxDur(c) : 1e6));
    for (const e of c.fx || []) { const d = getFx(e.type); if (d && d.whole) e.d = c.dur }
    if (ripple) { const dd = c.dur - old; for (const o of S.p.clips) if (o !== c && o.track === c.track && o.start >= c.start + old - 1e-6) o.start += dd }
  }
}
// place c at start on track tid; if it overlaps, push later clips on that track to the right
export function place(c, tid, start) {
  c.track = tid; c.start = Math.max(0, start);
  for (const o of trackClips(tid)) if (o !== c && c.start > o.start + 1e-6 && c.start < end(o) - 1e-6) c.start = (c.start - o.start < o.dur / 2) ? o.start : end(o);
  let edge = end(c);
  for (const o of trackClips(tid)) { if (o === c || o.start < c.start - 1e-6) continue; if (o.start < edge - 1e-6) o.start = edge; edge = Math.max(edge, end(o)) }
}
export function duplicate(c) { const r = JSON.parse(JSON.stringify(c)); r.id = uid('c'); r.seed = Math.floor(Math.random() * 1000); r.tr = null; place(r, c.track, end(c)); S.p.clips.push(r); return r }

// effects
export function addEffect(c, type, at, opt = {}) {
  const d = getFx(type); if (!d) return null;
  if (d.cat === 'speed') { c.ramp = d.ramp.map(p => p.slice()); c.rampId = type; const md = maxDur(c); if (c.dur > md) c.dur = md; return { ramp: 1 } }
  if (d.cat === 'transition') { const p = prevAdj(c); c.tr = { type, d: opt.d || d.d }; return { tr: 1, hasPrev: !!p } }
  if (d.cat === 'text') { if (c.text) c.text.anim = d.id; return { text: 1 } }
  let e;
  if (d.whole) e = { id: uid('e'), type, at: 0, d: c.dur, i: opt.i == null ? 1 : opt.i };
  else if (d.end) e = { id: uid('e'), type, at: Math.max(0, c.dur - d.d), d: Math.min(d.d, c.dur), i: 1 };
  else { const a = Math.max(0, Math.min(c.dur - .05, at == null ? 0 : at)); e = { id: uid('e'), type, at: a, d: Math.min(opt.d || d.d, c.dur - a), i: opt.i == null ? 1 : opt.i, s: Math.floor(Math.random() * 100) } }
  if (d.whole) c.fx = (c.fx || []).filter(x => x.type !== type);
  (c.fx = c.fx || []).push(e); return e;
}

// what to draw at time t: getSrc(clip, lt, media) -> {key, src, ver, sw, sh, rot} | null
export function layersAt(t, getSrc, preview) {
  const L = [];
  for (let i = S.p.tracks.length - 1; i >= 0; i--) {
    const tr = S.p.tracks[i]; if (tr.kind === 'audio' || tr.hide) continue;
    const c = clipAt(tr.id, t); if (!c) continue; const lt = t - c.start, m = c.media ? MEDIA.get(c.media) : null;
    if (c.media && (!m || (!m.hasVideo && m.kind !== 'image'))) continue;
    const s = getSrc(c, lt, m); if (!s) continue; const nx = nextAdj(c);
    const fit = c.text ? 'fill' : (c.xf && c.xf.fit) || 'contain';
    // "Fit + blurred background": the bottom picture also fills the frame behind itself, blurred and a little darker
    if (!L.length && S.p.bg === 'blur' && !c.text && fit === 'contain' && !(c.xf && c.xf.cell)) L.push({ key: s.key, src: s.src, ver: s.ver, sw: s.sw, sh: s.sh, rot: s.rot || 0, fit: 'cover', xf: { x: 0, y: 0, s: 1.08 }, passes: [{ k: 4, a: [30, 0, 0, 0] }, { k: 4, a: [14, 0, 0, 0] }, { k: 2, a: [-.06, .95, .85, 0] }] });
    L.push({ key: s.key, src: s.src, ver: s.ver, sw: s.sw, sh: s.sh, rot: s.rot || 0, fit, xf: c.text ? null : c.xf, passes: clipPasses(c, lt, nx && nx.tr, preview && preview.clip === c.id ? preview : null) });
  }
  return L;
}
export function outSize(aspect, res) { const [a, b] = ASPECTS[aspect] || ASPECTS['16:9']; const short = res; let w, h; if (a >= b) { h = short; w = Math.round(short * a / b / 2) * 2 } else { w = short; h = Math.round(short * b / a / 2) * 2 } return [w, h] }
export const fmt = (s, ms) => { s = Math.max(0, s || 0); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; const ss = ms ? x.toFixed(2).padStart(5, '0') : String(Math.floor(x)).padStart(2, '0'); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + ss };
