/* Edizor app: panels, inspector, keyboard, autosave, beat sync, Yathin AI and export wiring. */
import { EFFECTS, CATS, PRESETS, POPULAR, presetFromWords, getFx, FONTS, COUNTS, autoKeys } from './effects.js?v=4';
import * as FXP from './fxpreview.js?v=4';
import { analyzeRef } from './reference.js?v=4';
import { check as exportCheck, exportMp4 } from './export.js?v=4';
import { S, blank, commit, resetHistory, undo, redo, canUndo, canRedo, onChange, changed, clip, track, trackClips, end, duration, clipAt, appendMedia, newText, splitAt, deleteClips, duplicate, addEffect, addTrack, firstTrack, mainVideo, gapsOf, gapAt, closeGap, closeAllGaps, place, prevAdj, maxDur, srcTime, srcOffset, fmt, ASPECTS, trackFor, newClip } from './model.js?v=4';
import { MEDIA, addFile, onMedia, kindOf, url, makeProxy, loadProxy, decodeMono, forget, meta, uid } from './media.js?v=4';
import { Player } from './player.js?v=4';
import { Timeline } from './timeline.js?v=4';
import { detectBeats } from './beats.js?v=4';
import * as store from './store.js?v=4';
import * as AI from './ai.js?v=4';
import * as YT from './youtube.js?v=4';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const isPhone = () => matchMedia('(max-width: 760px)').matches;
function toast(msg, ms = 2600, kind) { const t = $('#toast'); t.textContent = msg; t.className = 'show' + (kind ? ' ' + kind : ''); clearTimeout(toast.h); toast.h = setTimeout(() => t.className = '', ms) }
window.EDZ_ERR = []; window.addEventListener('error', e => window.EDZ_ERR.push(String(e.message))); window.addEventListener('unhandledrejection', e => window.EDZ_ERR.push(String(e.reason && e.reason.message || e.reason)));

// ───────── theme ─────────
const theme = localStorage.getItem('edz-theme') || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
document.documentElement.dataset.theme = theme;
$('#theme').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('edz-theme', t); $('#theme').textContent = t === 'dark' ? '☀️' : '🌙'; tl.redraw() };
$('#theme').textContent = theme === 'dark' ? '☀️' : '🌙';

// ───────── core objects ─────────
let player;
try { player = new Player($('#screen')) } catch (e) { document.body.innerHTML = '<div class="fatal"><h1>Edizor needs WebGL 2</h1><p>' + esc(e.message) + '</p><p>Try Chrome or Edge on a computer.</p></div>'; throw e }
const ui = {
  selFx: null,
  select(c, add, fx) { if (c && c.media && !MEDIA.get(c.media) && missHidden) { missHidden = false; renderMiss() } if (c) tl.selGap = null; if (!c) { S.sel.clear(); ui.selFx = null } else { if (!add) S.sel.clear(); if (add && S.sel.has(c.id)) S.sel.delete(c.id); else S.sel.add(c.id); ui.selFx = fx ? fx.id : null } tl.redraw(); inspect(); if (fx && isPhone()) openTab('edit') },
  inspect: () => inspect(), onZoom: v => { $('#zoom').value = Math.log(v) }, editText: c => { ui.select(c); openTab('edit'); setTimeout(() => { const ta = $('#insp textarea'); ta && ta.focus() }, 50) },
  dropFx(id, c, t) { applyFx(id, c, t) }, dropMedia(id, t, tr) { const m = MEDIA.get(id); if (m) addMediaToTimeline(m, t, tr) }, importFiles(dt, t, tr) { importFromDrop(dt, t, tr) }, afterDraw() { placeAddEnd() },
  deleteGap(g) { deleteGap(g) }, context(h, e) { tlMenu(h, e) },
};
const tl = new Timeline($('#tl'), player, ui);
player.onTime = t => { $('#tcur').textContent = fmt(t, true); tl.redraw(); if (player.playing) tl.follow(); $('#play').textContent = player.playing ? '⏸' : '▶'; $('#play').setAttribute('aria-label', player.playing ? 'Pause' : 'Play') };
new ResizeObserver(() => player.resize()).observe($('#view')); player.resize();

onChange(what => {
  tl.redraw(); player.dirty = true; player.sync(true);
  $('#tdur').textContent = fmt(duration(), true); $('#undo').disabled = !canUndo(); $('#redo').disabled = !canRedo();
  $('#pname').value = S.p.name; $('#aspect').value = S.p.aspect; player.resize();
  if (!inspect.editing) inspect(); refreshBeatsUI(); saveSoon();
  $('#empty').hidden = S.p.clips.length > 0;
});

// ───────── media import ─────────
const ACCEPT = 'video/*,audio/*,image/*,.mp4,.m4v,.mov,.webm,.mkv,.mp3,.m4a,.aac,.wav,.ogg,.opus,.flac,.png,.jpg,.jpeg,.gif,.webp';
$('#fileInput').accept = ACCEPT;
async function pickFiles(opt = {}) {
  if (window.showOpenFilePicker && !navigator.webdriver) {
    try { const hs = await showOpenFilePicker({ multiple: true, id: 'edizor-media', types: [{ description: 'Videos, sound and pictures', accept: { 'video/*': ['.mp4', '.m4v', '.mov', '.webm', '.mkv'], 'audio/*': ['.mp3', '.m4a', '.aac', '.wav', '.ogg', '.opus', '.flac'], 'image/*': ['.png', '.jpg', '.jpeg', '.gif', '.webp'] } }] });
      const items = []; for (const h of hs) items.push({ file: await h.getFile(), handle: h }); if (opt.mode === 'relink') await relinkFiles(items); else await importMany(items, null, null, opt.mode); return } catch (e) { if (e.name === 'AbortError') return }
  }
  pickFiles.mode = opt.mode || null; $('#fileInput').click();
}
$('#fileInput').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; const mode = pickFiles.mode; pickFiles.mode = null; if (mode === 'relink') await relinkFiles(fs.map(f => ({ file: f }))); else await importMany(fs.map(f => ({ file: f })), null, null, mode) };
// cancelling the file dialog leaves no stale mode behind
$('#fileInput').addEventListener('cancel', () => { pickFiles.mode = null });
// read one file into the media list (and, unless noPlace, onto the timeline)
async function importOne(file, handle, at, noPlace) {
  if (!kindOf(file)) { toast(file.name + ' isn’t a video, sound or picture.', 3500, 'err'); return null }
  const waiting = missFor(file); if (waiting) { await relink(waiting, file, handle); return null }
  try {
    const m = await addFile(file, { handle });
    if (m.warn) toast(m.warn, 6000, 'warn');
    if (!noPlace && (!S.p.clips.length || at != null || $('#autoAdd').checked)) { addMediaToTimeline(m, at); }
    keepCopy(m); saveMedia(); return m;
  } catch (e) { toast(e.message, 5000, 'err'); return null }
}
// many files at once (picker, drop, + Add videos): read them all, then place them together in the chosen layout
async function importMany(items, at, tr, mode) {
  items = items.filter(x => x && x.file); if (!items.length) return [];
  if ($('#sortByName').checked) items.sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true }));
  const job = items.length > 1 ? busy('Adding ' + items.length + ' files…') : null, ms = [];
  try { for (let i = 0; i < items.length; i++) { if (job) { job.set(i / items.length); job.text('Adding ' + (i + 1) + ' of ' + items.length + ': ' + items[i].file.name) } const m = await importOne(items[i].file, items[i].handle || null, null, true); if (m) ms.push(m) } }
  finally { job && job.done() }
  if (ms.length && (!S.p.clips.length || at != null || $('#autoAdd').checked)) placeMany(ms, mode || $('#addMode').value, at, tr);
  else if (ms.length) toast(ms.length + ' file' + (ms.length > 1 ? 's' : '') + ' added to Media');
  return ms;
}
async function importFromDrop(dt, at, tr) {
  const items = [...(dt.items || [])].filter(i => i.kind === 'file'), list = [];
  if (items.length && items[0].getAsFileSystemHandle) { const hs = await Promise.all(items.map(i => i.getAsFileSystemHandle().catch(() => null))); for (let k = 0; k < items.length; k++) { const h = hs[k]; const f = h && h.kind === 'file' ? await h.getFile() : items[k].getAsFile(); if (f) list.push({ file: f, handle: h && h.kind === 'file' ? h : null }) } }
  else for (const f of dt.files) list.push({ file: f });
  return importMany(list, at, tr);
}
function addMediaToTimeline(m, at, tr) {
  if (m.status !== 'ready') return;
  let c;
  if (tr && ((tr.kind === 'audio') === (m.kind === 'audio')) && tr.kind !== 'text') { c = newClip(m, tr.id, at || 0); S.p.clips.push(c); place(c, tr.id, at || 0) }
  else { c = appendMedia(m, at); if (at != null) place(c, c.track, at) }
  if (!S.p.clips.some(x => x !== c) && m.w && m.h) { const r = m.w / m.h; S.p.aspect = r < .7 ? '9:16' : r < .9 ? '4:5' : r < 1.2 ? '1:1' : '16:9' }
  if (!S.p.clips.some(x => x !== c)) setTimeout(() => tl.fit(), 30);
  ui.select(c); commit(); return c;
}
function trackEnd(tid) { return trackClips(tid).reduce((a, c) => Math.max(a, end(c)), 0) }
function freeOn(tid, st, d, except) { return !S.p.clips.some(o => o.track === tid && !(except && except.has(o)) && o.start < st + d - 1e-6 && end(o) > st + 1e-6) }
// a video track not in `used` that is free from st for d seconds (a new one above the others if none is)
function freeVideoTrack(st, d, used, except) { for (const t of S.p.tracks) if (t.kind === 'video' && !used.has(t.id) && freeOn(t.id, st, d, except)) return t; return addTrack('video') }
function autoTransitions(list) { const id = $('#autoTr').value; if (!id || !getFx(id)) return 0; let n = 0; for (const c of list) if (prevAdj(c)) { c.tr = { type: id, d: getFx(id).d }; n++ } return n }
function placeMany(ms, mode, at, tr) {
  const vis = ms.filter(m => m.status === 'ready' && m.kind !== 'audio'), aud = ms.filter(m => m.status === 'ready' && m.kind === 'audio');
  const first = !S.p.clips.length, made = [];
  if (first && vis[0] && vis[0].w && vis[0].h) { const r = vis[0].w / vis[0].h; S.p.aspect = r < .7 ? '9:16' : r < .9 ? '4:5' : r < 1.2 ? '1:1' : '16:9' }
  if (!/^(tracks|pip|split[234])$/.test(mode) || vis.length < 2 && !(mode === 'pip' && !first)) mode = 'append';
  if (mode === 'append') {
    const T = tr && tr.kind === 'video' ? tr : firstTrack('video'); let st = at != null ? at : trackEnd(T.id);
    for (const m of vis) { const c = newClip(m, T.id, st); S.p.clips.push(c); place(c, T.id, st); st = end(c); made.push(c) }
    const n = autoTransitions(made.slice(first ? 1 : 0).concat(first ? [] : []));
    if (n) toast(made.length + ' clips added with ' + getFx($('#autoTr').value).name + ' transitions');
  } else {
    const t0 = at != null ? at : (first ? 0 : player.t), used = new Set(); const main = firstTrack('video');
    let list = vis;
    if (mode === 'pip' && !first && clipAt(main.id, t0)) { used.add(main.id); const base = clipAt(main.id, t0); list = [base]; }
    else list = [];
    for (const m of vis) {
      const d = m.kind === 'image' ? 4 : m.dur, T = !used.has(main.id) && freeOn(main.id, t0, d) ? main : freeVideoTrack(t0, d, used);
      const c = newClip(m, T.id, t0); S.p.clips.push(c); used.add(T.id); made.push(c); list.push(c);
    }
    if (mode !== 'tracks') applyLayout(mode, list, true, true);
  }
  if (aud.length) { const T = firstTrack('audio'); let st = at != null && !vis.length ? at : trackEnd(T.id); for (const m of aud) { const c = newClip(m, T.id, st); S.p.clips.push(c); place(c, T.id, st); st = end(c); made.push(c) } }
  if (first) setTimeout(() => tl.fit(), 30);
  if (made.length) ui.select(made[made.length - 1]);
  commit(); if (made.length > 1 && mode !== 'append') toast(made.length + ' clips added: ' + ({ tracks: 'stacked on tracks', pip: 'picture-in-picture', split2: 'split screen', split3: 'split screen', split4: 'split screen' }[mode] || ''));
  else if (made.length > 1 && !$('#autoTr').value) toast(made.length + ' clips added one after another');
  return made;
}
// split screen / picture-in-picture / full frame for clips that play at the same time
function cellsFor(n) {
  const [a, b] = ASPECTS[S.p.aspect] || [16, 9], wide = a >= b;
  if (n === 2) return wide ? [[0, 0, .5, 1], [.5, 0, .5, 1]] : [[0, 0, 1, .5], [0, .5, 1, .5]];
  if (n === 3) return wide ? [[0, 0, 1 / 3, 1], [1 / 3, 0, 1 / 3, 1], [2 / 3, 0, 1 / 3, 1]] : [[0, 0, 1, 1 / 3], [0, 1 / 3, 1, 1 / 3], [0, 2 / 3, 1, 1 / 3]];
  return [[0, 0, .5, .5], [.5, 0, .5, .5], [0, .5, .5, .5], [.5, .5, .5, .5]];
}
function layoutTargets() {
  const sel = [...S.sel].map(clip).filter(c => c && !c.text && !(MEDIA.get(c.media) && MEDIA.get(c.media).kind === 'audio'));
  if (sel.length >= 2) return sel.sort((a, b) => a.start - b.start || S.p.tracks.findIndex(t => t.id === b.track) - S.p.tracks.findIndex(t => t.id === a.track));
  const out = []; for (let i = S.p.tracks.length - 1; i >= 0; i--) { const t = S.p.tracks[i]; if (t.kind !== 'video') continue; const c = clipAt(t.id, player.t); if (c) out.push(c) }
  if (out.length < 2 && sel.length === 1 && !out.includes(sel[0])) out.push(sel[0]);
  return out.length ? out : sel;
}
const PIPS = [[.3, -.3], [.3, .3], [-.3, -.3], [-.3, .3]];
function applyLayout(kind, list, quiet, keepTimes) {
  list = (list || layoutTargets()).filter(Boolean);
  if (!list.length) { toast('Select video clips first.', 2500, 'warn'); return false }
  if (kind === 'full') { for (const c of list) c.xf = Object.assign({}, c.xf, { x: 0, y: 0, s: 1, r: 0, cell: null, fit: 'contain' }); if (!quiet) { commit(); toast('Full frame') } return true }
  if (list.length < 2 && kind !== 'pip') { toast('Pick 2–4 clips: Shift+click them on the timeline, or add several videos with this layout.', 4000, 'warn'); return false }
  const n = kind === 'pip' ? list.length : Math.max(2, Math.min(4, +kind.slice(5) || list.length)); list = list.slice(0, kind === 'pip' ? 5 : n);
  // play together: the first clip anchors the time; the others move onto their own tracks above it
  const a = list[0], s0 = a.start, used = new Set([a.track]), moving = new Set(list.slice(1));
  if (!keepTimes) for (const c of list.slice(1)) { const T = c.track !== a.track && !used.has(c.track) && freeOn(c.track, s0, c.dur, moving) ? track(c.track) : freeVideoTrack(s0, c.dur, used, moving); c.track = T.id; c.start = s0; used.add(T.id) }
  if (kind === 'pip') list.forEach((c, i) => { c.xf = Object.assign({}, c.xf, i === 0 ? { x: 0, y: 0, s: 1, cell: null, fit: c.xf && c.xf.fit === 'cover' ? 'cover' : 'contain' } : { x: PIPS[(i - 1) % 4][0], y: PIPS[(i - 1) % 4][1], s: .34, r: 0, cell: null, fit: 'contain' }) });
  else { const cells = cellsFor(n); list.forEach((c, i) => { c.xf = Object.assign({}, c.xf, { x: 0, y: 0, s: 1, r: 0, cell: cells[i], fit: 'cover' }) }) }
  if (!quiet) { ui.select(list[list.length - 1]); commit(); toast(kind === 'pip' ? 'Picture-in-picture: drag the small video on the preview to move it, drag its corner to resize' : 'Split screen ' + n) }
  return true;
}
// swap a clip with its neighbour on the same track (keeps the gap between them)
function reorder(c, dir) {
  const cs = trackClips(c.track), i = cs.indexOf(c), j = i + dir; if (j < 0 || j >= cs.length) { toast(dir < 0 ? 'Already first' : 'Already last', 1500); return }
  const [a, b] = dir < 0 ? [cs[j], c] : [c, cs[j]], gap = b.start - end(a);
  b.start = a.start; a.start = end(b) + Math.max(0, gap); const ta = a.tr; a.tr = b.tr; b.tr = ta; if (!prevAdj(b)) b.tr = null;
  ui.select(c); commit();
}
// a private copy of every imported file in OPFS (the browser's own disk), so the project reopens after a reload
// even when the browser forgets its permission to the original file. One copy at a time, streamed (never in memory).
const copyQ = []; let copyBusy = false;
function keepCopy(m) { if (!m || m.opfs || !store.hasOPFS || copyQ.includes(m)) return; copyQ.push(m); pumpCopy() }
async function pumpCopy() {
  if (copyBusy) return; copyBusy = true;
  try {
    while (copyQ.length) {
      const m = copyQ.shift(); if (MEDIA.get(m.id) !== m || m.opfs || !m.file) continue;
      if (await store.room() < m.size * 1.15 + 64e6) { m.noCopy = true; renderMedia(); continue }
      m.copying = 0; renderMedia();
      try { await store.opfsWrite('edizor-media', m.id, m.file, p => { const q = Math.floor(p * 20); if (q !== m.cq) { m.cq = q; m.copying = p; renderMedia() } }); m.opfs = m.id }
      catch (e) { console.warn('copy', m.name, e); await store.opfsRemove('edizor-media', m.id) }
      delete m.copying; delete m.cq; saveMedia(); renderMedia();
    }
  } finally { copyBusy = false }
}
['dragenter', 'dragover'].forEach(t => $('#view').addEventListener(t, e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); $('#view').classList.add('drop') } }));
['dragleave', 'drop'].forEach(t => $('#view').addEventListener(t, () => $('#view').classList.remove('drop')));
$('#view').addEventListener('drop', e => { if (e.dataTransfer.files.length) { e.preventDefault(); importFromDrop(e.dataTransfer, null) } });
$('#panel').addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault() });
$('#panel').addEventListener('drop', e => { if (e.dataTransfer.files.length) { e.preventDefault(); importFromDrop(e.dataTransfer, null) } });

function renderMedia() {
  const box = $('#mediaList'); const list = [...MEDIA.values()];
  const missing = (window.__missing || []);
  box.innerHTML = (list.length || missing.length ? '' : '<p class="muted">No media yet. Import an MP4, MP3 or picture, or drop files anywhere. Long videos (2 hours+) are fine: they stay on your disk.</p>') +
    list.map(m => `<div class="mcard" draggable="true" data-id="${m.id}"><div class="mth">${m.thumb ? `<img src="${m.thumb}" alt="">` : `<span>${m.kind === 'audio' ? '🎵' : m.kind === 'image' ? '🖼️' : '🎬'}</span>`}${m.dur ? `<em>${fmt(m.dur)}</em>` : ''}</div>
      <div class="mi"><b title="${esc(m.name)}">${esc(m.name)}</b><small>${m.status === 'probing' ? 'Reading…' : m.status === 'error' ? '⚠ ' + esc(m.error) : (m.w ? m.w + '×' + m.h + ' · ' : '') + size(m.size) + (m.copying != null ? ' · saving a copy ' + Math.round(m.copying * 100) + '%' : m.opfs ? ' · saved on this device ✓' : m.noCopy ? ' · not enough space to keep a copy' : '') + (m.proxyUrl ? ' · preview copy ✓' : '')}</small>${m.warn ? `<small class="warn">${esc(m.warn)}</small>` : ''}</div>
      <div class="mact"><button data-a="add" title="Add to timeline at the playhead">+</button><button data-a="more" title="More">⋯</button></div></div>`).join('') +
    missing.map(x => `<div class="mcard miss"><div class="mth"><span>🔗</span></div><div class="mi"><b>${esc(x.name)}</b><small>Not connected · ${x.size ? size(x.size) : 'size unknown'}</small></div></div>`).join('');
  $('#relink').hidden = !missing.length; $('#relink').textContent = '🔗 Reconnect your videos (' + missing.length + ')'; renderMiss();
}
const size = b => b > 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.round(b / 1e3) + ' KB';
onMedia(() => { renderMedia(); tl.redraw(); player.dirty = true });
$('#mediaList').addEventListener('click', async e => {
  const card = e.target.closest('.mcard'); if (!card || !card.dataset.id) return; const m = MEDIA.get(card.dataset.id), a = e.target.dataset.a;
  if (a === 'add') { addMediaToTimeline(m, player.t); return }
  if (a === 'more') { mediaMenu(m, e.target); return }
});
$('#mediaList').addEventListener('dblclick', e => { const card = e.target.closest('.mcard'); if (card && card.dataset.id) addMediaToTimeline(MEDIA.get(card.dataset.id), player.t) });
$('#mediaList').addEventListener('dragstart', e => { const card = e.target.closest('.mcard'); if (card) { e.dataTransfer.setData('text/edz-media', card.dataset.id); e.dataTransfer.effectAllowed = 'copy' } });
function mediaMenu(m, at) {
  const items = [['Add at playhead', () => addMediaToTimeline(m, player.t)]];
  if (m.vtrack && !m.proxyUrl) items.push(['Make a light preview copy' + (m.w > 1920 ? ' (recommended)' : ''), () => proxy(m)]);
  if (m.proxyUrl) items.push(['Use the original for preview', () => { m.proxyUrl = null; m.proxy = null; player.reloadMedia(m); renderMedia(); saveMedia() }]);
  if (m.noDecode || m.size < 400e6) items.push(['Convert to MP4 (ffmpeg, files under 400 MB)', () => ffConvert(m)]);
  items.push(['Remove from project', () => { if (S.p.clips.some(c => c.media === m.id) && !confirm('Clips use this file. Remove them too?')) return; S.p.clips = S.p.clips.filter(c => c.media !== m.id); player.dropMedia(m.id); if (m.opfs) store.opfsRemove('edizor-media', m.opfs); forget(m); commit(); saveMedia() }]);
  menu(items, at);
}
function menu(items, at) {
  const old = $('.menu'); old && old.remove(); const d = document.createElement('div'); d.className = 'menu'; d.innerHTML = items.map((x, i) => `<button data-i="${i}">${esc(x[0])}</button>`).join('');
  document.body.appendChild(d); const r = at.getBoundingClientRect(); d.style.left = Math.min(innerWidth - d.offsetWidth - 8, r.left) + 'px'; d.style.top = Math.min(innerHeight - d.offsetHeight - 8, r.bottom + 4) + 'px';
  d.onclick = e => { const b = e.target.closest('button'); if (b) { d.remove(); items[+b.dataset.i][1]() } };
  setTimeout(() => document.addEventListener('pointerdown', function h(e) { if (!d.contains(e.target)) { d.remove(); document.removeEventListener('pointerdown', h) } }), 0);
}
async function proxy(m) {
  const job = busy('Making a light preview copy of ' + m.name + '…');
  try { await makeProxy(m, p => job.set(p), job.signal); player.reloadMedia(m); renderMedia(); saveMedia(); toast('Preview copy ready. Export still uses the full-quality original.') }
  catch (e) { if (e.name !== 'AbortError') toast(e.message, 4000, 'err') } finally { job.done() }
}
// ffmpeg.wasm fallback for small files the browser can't decode (lazy, ~30 MB, first time only)
async function ffConvert(m) {
  if (m.size > 400e6) { toast('That file is too big to convert in the browser. Convert it to MP4 on your computer first.', 5000, 'err'); return }
  const job = busy('Loading the converter (about 30 MB, first time only)…');
  try {
    const FF = 'https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.15/dist/umd/', CO = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/';
    const blob = async (u, t) => URL.createObjectURL(new Blob([await (await fetch(u)).arrayBuffer()], { type: t }));
    const wU = await blob(FF + '814.ffmpeg.js', 'text/javascript'), cU = await blob(CO + 'ffmpeg-core.js', 'text/javascript'), waU = await blob(CO + 'ffmpeg-core.wasm', 'application/wasm');
    const w = new Worker(wU), pend = {}; let n = 0; w.onmessage = ({ data: { id, type, data } }) => { if (type === 'LOG') { const mm = /time=(\d+):(\d+):([\d.]+)/.exec(data.message || ''); if (mm && m.dur) job.set(((+mm[1]) * 3600 + (+mm[2]) * 60 + (+mm[3])) / m.dur); return } if (type === 'PROGRESS') return; const p = pend[id]; if (!p) return; delete pend[id]; type === 'ERROR' ? p.no(new Error(data)) : p.ok(data) };
    const send = (type, data, tr) => new Promise((ok, no) => { const id = ++n; pend[id] = { ok, no }; w.postMessage({ id, type, data }, tr || []) });
    job.signal.addEventListener('abort', () => w.terminate());
    await send('LOAD', { coreURL: cU, wasmURL: waU }); job.text('Converting ' + m.name + ' to MP4…');
    const buf = new Uint8Array(await m.file.arrayBuffer()); await send('WRITE_FILE', { path: 'in', data: buf }, [buf.buffer]);
    await send('EXEC', { args: ['-i', 'in', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', 'out.mp4'], timeout: -1 });
    const out = await send('READ_FILE', { path: 'out.mp4', encoding: 'binary' }); w.terminate();
    const f = new File([out], m.name.replace(/\.[^.]+$/, '') + '-converted.mp4', { type: 'video/mp4' });
    const nm = await addFile(f); keepCopy(nm);
    for (const c of S.p.clips) if (c.media === m.id) { c.media = nm.id; c.name = nm.name } commit(); toast('Converted. Your clips now use the MP4.');
  } catch (e) { if (e.name !== 'AbortError') toast('Convert failed: ' + e.message, 5000, 'err') } finally { job.done() }
}
function busy(text) {
  const b = $('#busy'), ctl = new AbortController(); b.hidden = false; $('#busyText').textContent = text; $('#busyBar').style.width = '0%';
  $('#busyStop').onclick = () => ctl.abort();
  return { signal: ctl.signal, set: p => $('#busyBar').style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%', text: t => $('#busyText').textContent = t, done: () => b.hidden = true };
}

// ───────── tabs / panels ─────────
function openTab(name) {
  $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
  $$('.pane').forEach(p => p.hidden = p.dataset.pane !== name);
  document.body.dataset.tab = name;
  if (name === 'edit') inspect();
}
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (isPhone() && b.classList.contains('on')) { document.body.dataset.tab = ''; b.classList.remove('on'); return } openTab(b.dataset.tab) };
$$('.sheet-close').forEach(b => b.onclick = () => { document.body.dataset.tab = ''; $$('#tabs button').forEach(x => x.classList.remove('on')) });

// effects library
function fxCard(e) { return `<button class="fx${e.nw ? ' nw' : ''}" draggable="true" data-fx="${e.cat === 'text' ? 'text:' + e.id : e.id}" title="${esc(e.name)}"><span>${e.ic}</span><b>${esc(e.name)}</b>${e.nw ? '<i>new</i>' : ''}</button>` }
function renderFx() {
  const q = ($('#fxSearch').value || '').toLowerCase().trim(), cat = $('#fxCats .on') ? $('#fxCats .on').dataset.cat : 'all';
  const list = EFFECTS.filter(e => !e.hide && e.cat !== 'transition' && (cat === 'all' || e.cat === cat) && (!q || e.name.toLowerCase().includes(q) || e.id.includes(q) || e.cat.includes(q) || (q === 'new' && e.nw) || (CATS.find(x => x[0] === e.cat) || ['', ''])[1].toLowerCase().includes(q)));
  $('#fxGrid').innerHTML = CATS.filter(([c]) => c !== 'transition').map(([c, label]) => { const l = list.filter(e => e.cat === c); return l.length ? `<h4>${label} <small>${l.length}</small></h4><div class="grid">${l.map(fxCard).join('')}</div>` : '' }).join('') || '<p class="muted">No effects match.</p>';
  $('#trGrid').innerHTML = '<div class="grid">' + EFFECTS.filter(e => e.cat === 'transition').map(fxCard).join('') + '</div>';
}
$('#fxCats').innerHTML = '<button class="on" data-cat="all">All</button>' + CATS.filter(([c]) => c !== 'transition').map(([c, l]) => `<button data-cat="${c}">${l}</button>`).join('');
$('#fxCats').onclick = e => { const b = e.target.closest('button'); if (!b) return; $$('#fxCats button').forEach(x => x.classList.toggle('on', x === b)); renderFx() };
$('#fxSearch').oninput = renderFx; renderFx();
$('#fxCount').textContent = COUNTS().total + ' · ' + EFFECTS.filter(e => e.nw && !e.hide).length + ' new';
for (const g of ['#fxGrid', '#trGrid']) {
  const el = $(g);
  el.addEventListener('click', e => { const b = e.target.closest('.fx'); if (b) applyFx(b.dataset.fx) });
  el.addEventListener('dragstart', e => { const b = e.target.closest('.fx'); if (b) { e.dataTransfer.setData('text/edz-fx', b.dataset.fx); e.dataTransfer.effectAllowed = 'copy' } });
  el.addEventListener('pointerover', e => { const b = e.target.closest('.fx'); if (b && e.pointerType === 'mouse') { startPreview(b.dataset.fx); FXP.start(b, b.dataset.fx) } });
  el.addEventListener('pointerout', e => { const b = e.target.closest('.fx'); if (b && !b.contains(e.relatedTarget)) { FXP.stop(); stopPreview() } });
  el.addEventListener('pointerleave', () => { stopPreview(); FXP.stop() });
}
function targetClip(kind) {
  const sel = [...S.sel].map(clip).filter(Boolean); if (sel.length) return sel[0];
  for (const tr of S.p.tracks) { if (kind === 'text' ? tr.kind !== 'text' : tr.kind === 'audio') continue; const c = clipAt(tr.id, player.t); if (c) return c }
  return null;
}
function startPreview(fid) {
  const isText = fid.startsWith('text:'); if (isText) return; const d = getFx(fid); if (!d || d.cat === 'speed') return;
  const c = targetClip(); if (!c) return; player.preview = { clip: c.id, type: fid, t0: performance.now(), d: d.d || 1.2 };
}
function stopPreview() { if (player.preview) { player.preview = null; player.dirty = true } }
function stopAllPreviews() { stopPreview(); FXP.stop() }
function applyFx(fid, c, t) {
  stopPreview();
  if (fid.startsWith('text:')) { const id = fid.slice(5); c = c && c.text ? c : targetClip('text'); if (!c || !c.text) { c = newText('Your text', player.t, 3); S.p.clips.push(c) } c.text.anim = id; ui.select(c); commit(); toast('Text animation: ' + getFx(fid).name); replayAt(c.start); return }
  const d = getFx(fid); if (!d) return;
  c = c || targetClip(); if (!c) { toast('Add a clip first, then pick an effect.', 3000, 'warn'); return }
  if (c.text && d.cat === 'speed') { toast('Speed ramps work on video clips.', 2500, 'warn'); return }
  if (!c.text && MEDIA.get(c.media) && MEDIA.get(c.media).kind === 'audio' && d.cat !== 'speed') { toast('Pick a video, picture or text clip for picture effects.', 3000, 'warn'); return }
  if (d.cat === 'transition') {
    // a transition goes on the cut nearest the playhead on that clip's track
    const cs = trackClips(c.track); let best = null, bd = 1e9; for (const x of cs) { if (!prevAdj(x)) continue; const dd = Math.abs(x.start - (t == null ? player.t : t)); if (dd < bd) { bd = dd; best = x } }
    if (!best) { toast('Transitions go between two clips. Split a clip (S) or add another one first.', 4000, 'warn'); return }
    best.tr = { type: fid, d: d.d }; ui.select(best); commit(); toast('Transition: ' + d.name); replayAt(best.start - d.d / 2 - .4); return;
  }
  const at = (t == null ? player.t : t) - c.start; const r = addEffect(c, fid, at >= 0 && at < c.dur ? at : 0);
  ui.select(c, false, r && r.id ? r : null); commit(); toast((d.cat === 'speed' ? 'Speed: ' : 'Effect: ') + d.name);
  if (!d.whole && d.cat !== 'speed' && r && r.at != null) replayAt(c.start + r.at - .3);
}
function replayAt(t) { if (player.playing) return; player.seek(Math.max(0, t)); player.play(); setTimeout(() => { if (player.playing) player.pause() }, 1600) }

// text presets
const TEXTS = [['Title', { size: .12, font: 'Bold', anim: 'pop', y: .45 }], ['Subtitle', { size: .06, font: 'Clean', anim: 'fade', y: .62 }], ['Caption', { size: .055, font: 'Clean', anim: 'fade', y: .86, box: 'rgba(0,0,0,.55)', stroke: 0 }],
  ['BIG HYPE', { size: .16, font: 'Impact', anim: 'letters', color: '#ffe600' }], ['Neon', { size: .1, font: 'Clean', anim: 'neon', color: '#ff4fd8', strokeColor: 'none' }], ['Typewriter', { size: .07, font: 'Mono', anim: 'typewriter', stroke: .04 }],
  ['Bouncy', { size: .1, font: 'Fun', anim: 'bounce', color: '#7dd3fc' }], ['Lower third', { size: .05, font: 'Clean', anim: 'slide_in', x: .3, y: .82, box: 'rgba(124,58,237,.85)', stroke: 0 }], ['Glitch', { size: .11, font: 'Bold', anim: 'glitch' }], ['Karaoke', { size: .07, font: 'Bold', anim: 'karaoke' }]];
$('#textGrid').innerHTML = TEXTS.map(([n, o], i) => `<button class="tcard" data-i="${i}" style="--c:${o.color || '#fff'}"><span style="font-family:${o.font === 'Impact' ? 'Impact,sans-serif' : o.font === 'Mono' ? 'monospace' : o.font === 'Fun' ? '"Comic Sans MS",cursive' : 'system-ui'}">${esc(n)}</span></button>`).join('');
// hover a text style: it plays its animation live on the sample word, like the effect cards
$('#textGrid').addEventListener('pointerover', e => { const b = e.target.closest('.tcard'); if (b && e.pointerType !== 'touch') { const o = TEXTS[+b.dataset.i][1]; FXP.startText(b, Object.assign({ anim: 'pop' }, o, { x: .5, y: .5 })) } });
$('#textGrid').addEventListener('pointerout', e => { const b = e.target.closest('.tcard'); if (b && !b.contains(e.relatedTarget)) FXP.stop() });
$('#textGrid').addEventListener('pointerleave', () => FXP.stop());
$('#textGrid').onclick = e => { const b = e.target.closest('.tcard'); if (!b) return; const [n, o] = TEXTS[+b.dataset.i]; addText(n === 'BIG HYPE' ? 'LET’S GO!' : n === 'Caption' ? 'Your caption here' : n, o) };
function addText(content, o, at, dur) { const c = newText(content, at == null ? player.t : at, dur || 3); Object.assign(c.text, o || {}); S.p.clips.push(c); ui.select(c); commit(); if (!isPhone()) openTab('edit'); return c }

// ───────── inspector ─────────
function row(label, html) { return `<label class="row"><span>${label}</span>${html}</label>` }
function rng(k, min, max, step, val, fmtv) { return `<input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${val}"><output>${fmtv}</output>` }
function inspect() {
  const box = $('#insp'), sel = [...S.sel].map(clip).filter(Boolean);
  if (!sel.length) {
    const d = duration();
    box.innerHTML = `<h3>Project</h3>${row('Length', `<b>${fmt(d, true)}</b>`)}${row('Clips', `<b>${S.p.clips.length}</b>`)}${row('Beats', `<b>${(S.p.beats || []).length}</b>`)}
      <h3>Shortcuts</h3><ul class="keys"><li><kbd>Space</kbd> play / pause</li><li><kbd>S</kbd> split at the playhead</li><li><kbd>Del</kbd> delete</li><li><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> undo / redo</li><li><kbd>Ctrl</kbd>+<kbd>D</kbd> duplicate</li><li><kbd>←</kbd> <kbd>→</kbd> one frame (<kbd>Shift</kbd> 1 s)</li><li><kbd>+</kbd> <kbd>−</kbd> zoom, <kbd>Ctrl</kbd>+wheel zoom</li></ul>
      <p class="muted">Click a clip to change its volume, speed, effects and more.</p>`;
    return;
  }
  const c = sel[0], m = c.media ? MEDIA.get(c.media) : null, isA = m && m.kind === 'audio', hasSound = m && m.hasAudio;
  if (c.media && !m) { box.innerHTML = `<h3>Offline clip</h3><p>This clip’s file (<b>${esc(c.name)}</b>) isn’t connected right now, so it can’t play or export.</p><button class="primary wide" data-act="reconnect">🔗 Reconnect your videos</button><div class="btns"><button data-act="del" class="danger">🗑 Delete clip</button></div>`; return }
  let h = `<h3>${c.text ? 'Text' : isA ? 'Sound' : m && m.kind === 'image' ? 'Picture' : 'Video'} clip ${sel.length > 1 ? `<small>(+${sel.length - 1} more selected)</small>` : ''}</h3>`;
  h += row('Start', `<input type="number" data-k="start" step="0.01" min="0" value="${c.start.toFixed(2)}">`) + row('Length', `<input type="number" data-k="dur" step="0.01" min="0.1" value="${c.dur.toFixed(2)}">`);
  if (c.text) {
    const t = c.text;
    h += `<textarea data-k="text.content" rows="2" maxlength="300">${esc(t.content)}</textarea>`;
    if (t.words || t.anim === 'captions') { const ws = t.words || t.content.split(/\s+/).filter(Boolean).map(w => ({ w }));
      h += `<p class="tiny">Tap words to color them as keywords:</p><div class="capw">${ws.map((x, i) => `<button data-cw="${i}" class="${x.hi ? 'on' : ''}" style="${x.hi ? 'background:' + (t.hi || '#22d3ee') : ''}">${esc(x.w)}</button>`).join('')}</div>`;
      h += row('Keyword color', `<input type="color" data-k="text.hi" value="${t.hi || '#22d3ee'}">`) + row('Glow', rng('text.glow', 0, 1.2, .05, t.glow == null ? .45 : t.glow, Math.round((t.glow == null ? .45 : t.glow) * 100))) + row('Small caps', `<input type="checkbox" data-k="text.caps" ${t.caps !== false ? 'checked' : ''}>`); }
    h += row('Font', `<select data-k="text.font">${FONTS.map(f => `<option ${f[0] === t.font ? 'selected' : ''}>${f[0]}</option>`).join('')}</select>`);
    h += row('Size', rng('text.size', .03, .25, .005, t.size, Math.round(t.size * 100)));
    h += row('Color', `<input type="color" data-k="text.color" value="${t.color || '#ffffff'}"> <input type="color" data-k="text.strokeColor" value="${t.strokeColor && t.strokeColor !== 'none' ? t.strokeColor : '#000000'}" title="Outline color">`);
    h += row('Outline', rng('text.stroke', 0, .2, .01, t.stroke == null ? .08 : t.stroke, Math.round((t.stroke == null ? .08 : t.stroke) * 100)));
    h += row('Across', rng('text.x', 0, 1, .01, t.x, Math.round(t.x * 100) + '%')) + row('Down', rng('text.y', 0, 1, .01, t.y, Math.round(t.y * 100) + '%'));
    h += row('Animation', `<select data-k="text.anim">${EFFECTS.filter(e => e.cat === 'text').map(e => `<option value="${e.id}" ${e.id === t.anim ? 'selected' : ''}>${e.ic} ${e.name}</option>`).join('')}</select>`);
    h += row('Out animation', `<input type="checkbox" data-k="text.animOut" ${t.animOut ? 'checked' : ''}>`) + row('Background box', `<input type="checkbox" data-k="text.boxOn" ${t.box ? 'checked' : ''}>`);
  }
  if (m && (hasSound || isA)) {
    const v = Math.round((c.vol == null ? 1 : c.vol) * 100);
    h += `<h4>Sound</h4>` + row('Volume', `<input type="range" id="vol" data-k="vol" min="0" max="300" step="1" value="${v}" aria-label="Volume percent"><output id="volOut">${v}%</output>`);
    h += `<div class="chips"><button data-vol="0">Mute</button><button data-vol="50">50%</button><button data-vol="100">100%</button><button data-vol="200">200%</button><button data-vol="300">300%</button></div>`;
    h += row('Fade in', rng('fadeIn', 0, Math.min(5, c.dur / 2), .1, c.fadeIn || 0, (c.fadeIn || 0).toFixed(1) + 's')) + row('Fade out', rng('fadeOut', 0, Math.min(5, c.dur / 2), .1, c.fadeOut || 0, (c.fadeOut || 0).toFixed(1) + 's'));
  }
  if (m && m.kind !== 'image') {
    h += `<h4>Speed</h4>` + row('Speed', rng('speed', .25, 4, .05, c.speed || 1, (c.speed || 1).toFixed(2) + '×'));
    if (c.ramp) h += `<div class="pill">🏎 ${esc((getFx(c.rampId) || {}).name || 'Speed ramp')} <button data-act="noramp">Remove</button></div>`;
  }
  if (!isA && !c.text) {
    const x = c.xf || {};
    h += `<h4>Position</h4>` + row('Fit', `<select data-k="xf.fit"><option value="contain" ${x.fit !== 'cover' && x.fit !== 'fill' ? 'selected' : ''}>Fit</option><option value="cover" ${x.fit === 'cover' ? 'selected' : ''}>Fill (crop)</option><option value="fill" ${x.fit === 'fill' ? 'selected' : ''}>Stretch</option></select>`);
    h += row('Zoom', rng('xf.s', .1, 3, .01, x.s == null ? 1 : x.s, Math.round((x.s == null ? 1 : x.s) * 100) + '%')) + row('Move ↔', rng('xf.x', -1, 1, .01, x.x || 0, Math.round((x.x || 0) * 100))) + row('Move ↕', rng('xf.y', -1, 1, .01, x.y || 0, Math.round((x.y || 0) * 100)));
    h += row('Rotate', rng('xf.r', -180, 180, 1, x.r || 0, (x.r || 0) + '°')) + row('Opacity', rng('xf.op', 0, 1, .01, x.op == null ? 1 : x.op, Math.round((x.op == null ? 1 : x.op) * 100) + '%'));
    h += `<h4>Layout <small>${x.cell ? 'split-screen cell' : (x.s || 1) < .9 ? 'picture-in-picture' : ''}</small></h4><div class="chips lay"><button data-lay="full">⬜ Full</button><button data-lay="pip">🔳 PiP</button><button data-lay="split2">◫ Split 2</button><button data-lay="split3">▥ Split 3</button><button data-lay="split4">⊞ Split 4</button></div>`;
    h += `<p class="tiny">Split and PiP use the clips under the playhead on different video tracks (or the clips you Shift+click). Drag a small video on the preview to move it; drag its corner to resize.</p>`;
  }
  if (!c.text) h += `<div class="btns"><button data-act="earlier" title="Swap with the clip before it">◀ Move earlier</button><button data-act="later" title="Swap with the clip after it">Move later ▶</button></div>`;
  if (!isA) {
    h += `<h4>Effects</h4>`;
    if (c.tr) { const d = getFx(c.tr.type); h += `<div class="fxrow"><span>${d ? d.ic : ''} ${esc(d ? d.name : c.tr.type)} <small>transition in</small></span>${rng('tr.d', .2, 2, .05, c.tr.d, c.tr.d.toFixed(2) + 's')}<button data-act="notr" title="Remove">✕</button></div>` }
    h += (c.fx || []).map(e => { const d = getFx(e.type) || { name: e.type, ic: '?' }; return `<div class="fxrow ${ui.selFx === e.id ? 'on' : ''}" data-e="${e.id}"><span>${d.ic} ${esc(d.name)} <small>${d.whole ? 'whole clip' : 'at ' + (e.at || 0).toFixed(2) + 's'}</small></span>${rng('fx.i', 0, 1.5, .05, e.i == null ? 1 : e.i, Math.round((e.i == null ? 1 : e.i) * 100) + '%')}<button data-act="delfx" title="Remove">✕</button></div>` }).join('') || (c.tr ? '' : '<p class="muted">No effects yet. Pick one in Effects (it lands at the playhead).</p>');
  }
  h += `<div class="btns"><button data-act="split">✂ Split</button><button data-act="dup">📑 Duplicate</button><button data-act="del" class="danger">🗑 Delete</button></div>`;
  box.innerHTML = h;
}
const setK = (o, k, v) => { const p = k.split('.'); let x = o; for (let i = 0; i < p.length - 1; i++) { x[p[i]] = x[p[i]] || {}; x = x[p[i]] } x[p[p.length - 1]] = v };
$('#insp').addEventListener('input', e => {
  const k = e.target.dataset.k; if (!k) return; const c = clip([...S.sel][0]); if (!c) return; inspect.editing = true;
  let v = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'range' || e.target.type === 'number' ? +e.target.value : e.target.value;
  const out = e.target.nextElementSibling && e.target.nextElementSibling.tagName === 'OUTPUT' ? e.target.nextElementSibling : null;
  if (k === 'vol') { v = Math.max(0, Math.min(300, v)) / 100; for (const id of S.sel) { const x = clip(id); if (x) x.vol = v } if (out) out.textContent = Math.round(v * 100) + '%' }
  else if (k === 'start') { c.start = Math.max(0, v) } else if (k === 'dur') { c.dur = Math.max(.1, Math.min(v, c.media ? maxDur(c) : 1e6)); for (const f of c.fx || []) { const d = getFx(f.type); if (d && d.whole) f.d = c.dur } }
  else if (k === 'speed') { const old = c.speed || 1, src = srcOffset(c, c.dur); c.speed = v; c.dur = Math.max(.1, Math.min(src / v, maxDur(c))); if (out) out.textContent = v.toFixed(2) + '×'; for (const f of c.fx || []) { const d = getFx(f.type); if (d && d.whole) f.d = c.dur } }
  else if (k === 'fx.i') { const e2 = (c.fx || []).find(f => f.id === e.target.closest('.fxrow').dataset.e); if (e2) e2.i = v; if (out) out.textContent = Math.round(v * 100) + '%' }
  else if (k === 'tr.d') { c.tr.d = v; if (out) out.textContent = v.toFixed(2) + 's' }
  else if (k === 'text.boxOn') { c.text.box = v ? 'rgba(0,0,0,.55)' : null }
  else if (k === 'text.content') { c.text.content = v; c.name = v.slice(0, 30); if (c.text.words) { const ws = v.split(/\s+/).filter(Boolean), old = c.text.words; let last = 0; c.text.words = ws.map((w, i) => { const t = old[i] ? old[i].t : last + .3; last = t; return { w, t, hi: old[i] && old[i].w === w ? old[i].hi : 0 } }) } }
  else { setK(c, k, v); if (out) out.textContent = /size|stroke/.test(k) ? Math.round(v * 100) : /text\.[xy]|xf\.s|op/.test(k) ? Math.round(v * 100) + '%' : /xf\.r/.test(k) ? v + '°' : /fade/.test(k) ? v.toFixed(1) + 's' : Math.round(v * 100) }
  player.dirty = true; player.sync(false); tl.redraw();
});
$('#insp').addEventListener('change', e => { if (!e.target.dataset.k) return; inspect.editing = false; commit(); });
$('#insp').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const c = clip([...S.sel][0]); if (!c) return;
  if (b.dataset.cw != null && c.text) { if (!c.text.words) c.text.words = c.text.content.split(/\s+/).filter(Boolean).map((w, i, a) => ({ w, t: i * Math.max(.3, c.dur * .8) / a.length })); const x = c.text.words[+b.dataset.cw]; if (x) x.hi = x.hi ? 0 : 1; commit(); return }
  if (b.dataset.vol != null) { for (const id of S.sel) { const x = clip(id); if (x) x.vol = +b.dataset.vol / 100 } commit(); return }
  const a = b.dataset.act;
  if (a === 'delfx') { const id = b.closest('.fxrow').dataset.e; c.fx = c.fx.filter(f => f.id !== id); commit() }
  if (a === 'notr') { c.tr = null; commit() }
  if (a === 'noramp') { const src = srcOffset(c, c.dur); c.ramp = null; c.rampId = null; c.dur = Math.min(src / (c.speed || 1), maxDur(c)); commit() }
  if (a === 'reconnect') { missHidden = false; reconnectAll(); return }
  if (a === 'earlier') reorder(c, -1); if (a === 'later') reorder(c, 1);
  if (b.dataset.lay) { applyLayout(b.dataset.lay, b.dataset.lay === 'full' ? [...S.sel].map(clip).filter(Boolean) : null); return }
  if (a === 'split') doSplit(); if (a === 'dup') { const r = duplicate(c); ui.select(r); commit() } if (a === 'del') doDelete();
});

// ───────── "+ Add videos" at the end of the main track ─────────
function placeAddEnd() {
  const b = $('#addEnd'); if (!b || !tl.W) return; const T = mainVideo(); const row = T && tl.rows().find(r => r.t === T);
  let x = tl.tx(T ? trackEnd(T.id) : 0) + 10; const clamped = x > tl.W - 140; b.classList.toggle('mini', clamped);
  const bw = b.offsetWidth || 120, bh = b.offsetHeight || 34; x = Math.max(tl.hw + 6, Math.min(tl.W - bw - 8, x));
  // past the visible end it waits in the ruler corner, so it never covers a clip
  let y = clamped ? 2 : row ? row.y + (row.h - bh) / 2 : 30; if (!clamped) y = Math.max(28, Math.min(tl.H - bh - 4, y)); b.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
}
// ───────── move / resize the selected video on the preview (picture-in-picture, split cells) ─────────
function xfRect(c) {
  const cv = $('#screen'), vw = $('#view'), cr = cv.getBoundingClientRect(), vr = vw.getBoundingClientRect(), m = MEDIA.get(c.media); if (!m || !cr.width) return null;
  const x = c.xf || {}, cw = cr.width, ch = cr.height, cell = x.cell; const rot = ((Math.round((m.rot || 0) / 90) % 4) + 4) % 4;
  const sw = (rot % 2 ? m.h : m.w) || cw, sh = (rot % 2 ? m.w : m.h) || ch;
  const ox = cell ? cell[0] * cw : 0, oy = cell ? cell[1] * ch : 0, RW = cell ? cell[2] * cw : cw, RH = cell ? cell[3] * ch : ch, s = x.s == null ? 1 : x.s;
  let w, h; if (x.fit === 'fill') { w = RW * s; h = RH * s } else { const k = x.fit === 'cover' ? Math.max(RW / sw, RH / sh) : Math.min(RW / sw, RH / sh); w = sw * k * s; h = sh * k * s }
  const cx = ox + RW / 2 + (x.x || 0) * RW, cy = oy + RH / 2 + (x.y || 0) * RH;
  let l = cx - w / 2, t = cy - h / 2, r = cx + w / 2, b = cy + h / 2; if (cell) { l = Math.max(l, ox); t = Math.max(t, oy); r = Math.min(r, ox + RW); b = Math.min(b, oy + RH) }
  return { l: cr.left - vr.left + l, t: cr.top - vr.top + t, w: r - l, h: b - t, RW, RH, cx: cr.left + cx, cy: cr.top + cy };
}
function updateXfBox() {
  const box = $('#xfBox'), sel = [...S.sel].map(clip).filter(Boolean), c = sel.length === 1 ? sel[0] : null;
  const ok = c && !c.text && c.media && MEDIA.get(c.media) && MEDIA.get(c.media).kind !== 'audio' && player.t >= c.start && player.t < end(c) && !player.playing && !xfDrag.on;
  if (!ok) { if (!xfDrag.on) box.hidden = true; return }
  const r = xfRect(c); if (!r) { box.hidden = true; return }
  box.hidden = false; Object.assign(box.style, { left: r.l + 'px', top: r.t + 'px', width: Math.max(8, r.w) + 'px', height: Math.max(8, r.h) + 'px' });
}
const xfDrag = { on: false };
$('#xfBox').addEventListener('pointerdown', e => {
  const c = clip([...S.sel][0]); if (!c) return; e.preventDefault(); e.stopPropagation(); const r = xfRect(c); if (!r) return;
  $('#xfBox').setPointerCapture(e.pointerId); c.xf = c.xf || { x: 0, y: 0, s: 1, r: 0, op: 1, fit: 'contain' };
  Object.assign(xfDrag, { on: true, c, x0: e.clientX, y0: e.clientY, sx: c.xf.x || 0, sy: c.xf.y || 0, s0: c.xf.s == null ? 1 : c.xf.s, rw: r.RW, rh: r.RH, resize: e.target.classList.contains('h'), d0: Math.hypot(e.clientX - r.cx, e.clientY - r.cy) || 1, cx: r.cx, cy: r.cy });
});
$('#xfBox').addEventListener('pointermove', e => {
  if (!xfDrag.on) return; const d = xfDrag, c = d.c;
  if (d.resize) c.xf.s = Math.max(.05, Math.min(4, d.s0 * Math.hypot(e.clientX - d.cx, e.clientY - d.cy) / d.d0));
  else { c.xf.x = Math.max(-1.5, Math.min(1.5, d.sx + (e.clientX - d.x0) / d.rw)); c.xf.y = Math.max(-1.5, Math.min(1.5, d.sy + (e.clientY - d.y0) / d.rh)) }
  player.dirty = true; const r = xfRect(c); if (r) Object.assign($('#xfBox').style, { left: r.l + 'px', top: r.t + 'px', width: Math.max(8, r.w) + 'px', height: Math.max(8, r.h) + 'px' });
});
const xfEnd = () => { if (!xfDrag.on) return; xfDrag.on = false; commit(); };
$('#xfBox').addEventListener('pointerup', xfEnd); $('#xfBox').addEventListener('pointercancel', xfEnd);
$('#xfBox').addEventListener('wheel', e => { const c = clip([...S.sel][0]); if (!c || !c.xf) return; e.preventDefault(); c.xf.s = Math.max(.05, Math.min(4, (c.xf.s || 1) * Math.exp(-e.deltaY * .0015))); player.dirty = true; updateXfBox(); clearTimeout(xfEnd.h); xfEnd.h = setTimeout(() => commit(), 300) }, { passive: false });
onChange(() => { updateXfBox(); placeAddEnd(); renderMiss() });
setInterval(updateXfBox, 250); window.addEventListener('resize', () => { updateXfBox(); placeAddEnd() });
$('#autoTr').innerHTML += EFFECTS.filter(e => e.cat === 'transition').map(e => `<option value="${e.id}">${e.ic} ${esc(e.name)}</option>`).join('');

// ───────── word-by-word captions ─────────
const capTrack = () => S.p.tracks.find(t => t.kind === 'text' && t.name === 'Captions') || (() => { const t = addTrack('text'); t.name = 'Captions'; return t })();
// list: [{w, t (timeline seconds)}] → caption blocks of up to 2 lines (new block after 6 words or a pause)
function makeCaptions(list, o = {}) {
  list = list.filter(x => x && x.w).sort((a, b) => a.t - b.t); if (!list.length) return [];
  const hi = o.hi || $('#capHi').value || '#22d3ee', auto = o.auto != null ? o.auto : $('#capAutoKey').checked, per = o.per || 6, groups = [];
  let g = []; list.forEach((x, i) => { if (g.length && (g.length >= per || x.t - list[i - 1].t > 1.2)) { groups.push(g); g = [] } g.push(x) }); if (g.length) groups.push(g);
  const tr = capTrack(), made = [];
  groups.forEach((g, k) => {
    const st = Math.max(0, g[0].t - .05), nx = groups[k + 1] ? groups[k + 1][0].t - .05 : Math.min(o.until || 1e9, g[g.length - 1].t + 1.4);
    const words = g.map(x => ({ w: x.w, t: +(x.t - st).toFixed(3) })); if (auto) { const i = autoKeys(words); if (i >= 0) words[i].hi = 1 }
    const c = newText(g.map(x => x.w).join(' '), st, Math.max(.4, nx - st)); c.track = tr.id; c.cap = 1;
    Object.assign(c.text, { words, anim: 'captions', size: .062, font: 'Bold', color: '#ffffff', stroke: 0, hi, caps: true, y: .55, glow: .45, animOut: false });
    S.p.clips.push(c); made.push(c);
  });
  return made;
}
function capWordsFromBox() { return $('#capText').value.split(/\s+/).filter(Boolean) }
$('#capEven').onclick = () => {
  const ws = capWordsFromBox(); if (!ws.length) { toast('Type the words first.', 2500, 'warn'); return }
  const t0 = player.t, sel = [...S.sel].map(clip).find(c => c && !c.text), span = Math.max(1, sel ? end(sel) - Math.max(t0, sel.start) : ws.length * .4);
  const made = makeCaptions(ws.map((w, i) => ({ w, t: t0 + i * Math.min(.45, span / ws.length) }))); if (made.length) { ui.select(made[0]); commit(); toast(made.length + ' caption block' + (made.length > 1 ? 's' : '') + ' added') }
};
const tap = { on: false };
function tapLabel() { $('#capTap').textContent = tap.on ? `👆 Tap: “${tap.ws[tap.times.length] || ''}” (${tap.times.length + 1}/${tap.ws.length})` : '👆 Tap to time'; $('#capDone').hidden = !tap.on }
$('#capTap').onclick = () => {
  if (tap.on) { tapNow(); return }
  const ws = capWordsFromBox(); if (!ws.length) { toast('Type the words first, then tap along.', 2500, 'warn'); return }
  Object.assign(tap, { on: true, ws, times: [] }); player.play(); tapLabel(); toast('Tap the button (or press T) on each word', 2500);
};
function tapNow() { if (!tap.on) return; tap.times.push(player.t); if (tap.times.length >= tap.ws.length) finishTap(); else tapLabel() }
function finishTap() { if (!tap.on) return; tap.on = false; player.pause(); const n = tap.times.length; tapLabel(); if (!n) return; const made = makeCaptions(tap.ws.slice(0, n).map((w, i) => ({ w, t: tap.times[i] }))); if (made.length) { ui.select(made[0]); commit(); toast(n + ' words timed') } }
$('#capDone').onclick = finishTap;
$('#capSw').onclick = e => { const b = e.target.closest('button'); if (!b) return; $('#capHi').value = b.dataset.c; for (const c of [...S.sel].map(clip)) if (c && c.text && c.text.words) c.text.hi = b.dataset.c; commit() };

// ───────── frame: fit / fill / fit + blurred background (all video clips) ─────────
function frameMode() { return S.p.bg === 'blur' ? 'blur' : S.p.clips.some(c => !c.text && c.xf && c.xf.fit === 'cover' && !c.xf.cell) ? 'fill' : 'fit' }
$('#frame2').onchange = e => { $('#frame').value = e.target.value; $('#frame').onchange({ target: $('#frame') }) };
$('#frame').onchange = e => { const v = e.target.value; S.p.bg = v === 'blur' ? 'blur' : null; for (const c of S.p.clips) { if (c.text || !c.media || (MEDIA.get(c.media) || {}).kind === 'audio' || (c.xf && c.xf.cell)) continue; c.xf = Object.assign({}, c.xf, { fit: v === 'fill' ? 'cover' : 'contain' }) } commit() };
onChange(() => { $('#frame').value = $('#frame2').value = frameMode() });

// ───────── Auto beat: every cut on a beat, and no beat left empty ─────────
const FR = 1 / 30;
// move each clip boundary on a track onto the nearest beat it can reach (later clips shift with it)
function snapCuts(tid, beats) {
  if (!beats.length) return { snapped: 0, skipped: 0 }; const iv = beats.length > 1 ? Math.max(.25, (beats[beats.length - 1] - beats[0]) / (beats.length - 1)) : 1; let snapped = 0, skipped = 0;
  for (let i = 1; ; i++) {
    const list = trackClips(tid); if (i >= list.length) break; const a = list[i - 1], b = list[i], bound = b.start, adj = Math.abs(end(a) - b.start) < 1 / 50;
    if (beats.some(x => Math.abs(x - bound) < 1e-4)) continue;
    const cands = beats.filter(x => x >= a.start + Math.min(beatMin(), a.dur) - 1e-6 && Math.abs(x - bound) <= iv * 1.01 && (adj || x >= a.start)).sort((x, y) => (x < bound) - (y < bound) || Math.abs(x - bound) - Math.abs(y - bound)); // prefer moving the cut later (extends the shot, loses nothing)
    const sp = a.speed || 1, canIn = x => !a.ramp && (a.in || 0) >= (x - bound) * sp - 1e-6;
    const t = cands.find(x => x <= bound || !adj || a.dur + (x - bound) <= maxDur(a) + 1e-6 || canIn(x)); if (t == null) { skipped++; continue }
    const d = t - bound; if (adj) { if (d > 0 && a.dur + d > maxDur(a) + 1e-6) a.in = Math.max(0, (a.in || 0) - d * sp); a.dur += d; for (const f of a.fx || []) { const fd = getFx(f.type); if (fd && fd.whole) f.d = a.dur } }
    for (const c of list.slice(i)) c.start += d; snapped++;
  }
  return { snapped, skipped };
}
const BEAT_ROT = ['flash', 'zoom_punch', 'shake', 'glitch_hit', 'rgb_split', 'leak_hit'];
function beatCovered(T, b) { return trackClips(T.id).some(c => Math.abs(c.start - b) < FR && c.start > FR / 2) || trackClips(T.id).some(c => (c.fx || []).some(f => Math.abs(c.start + (f.at || 0) - b) < FR && (getFx(f.type) || {}).cat === 'beat')) }
// every = cut every N beats (the intensity); every other beat gets a hit: strong on downbeats, light on the rest
function autoBeat(every) {
  const beats = S.p.beats || []; const vids = videoTrackClips(); if (!beats.length || !vids.length) return null;
  const T = track(vids[0].track);
  // running it again (e.g. at another intensity) starts from the clips as they were before the last Auto beat
  if (S.p.abBase && S.p.abBase.ids === trackClips(T.id).map(c => c.id).join()) S.p.clips = S.p.clips.filter(c => c.track !== T.id).concat(JSON.parse(S.p.abBase.clips));
  const base = JSON.stringify(trackClips(T.id));
  for (const c of trackClips(T.id)) c.fx = (c.fx || []).filter(f => (getFx(f.type) || {}).cat !== 'beat');   // redo cleanly
  applyBeats({ every, cut: true, jump: $('#beatJump').checked, fx: [], quiet: 1 });
  const sn = snapCuts(T.id, beats); barTransitions(every >= 2 ? 'tr_flash' : null);
  let k = 0, hits = 0; const vEnd = trackEnd(T.id);
  beats.forEach((b, i) => {
    if (b >= vEnd - .05) return; const down = i % 4 === 0; if (!down && beatCovered(T, b)) return; const c = clipAt(T.id, b + .001); if (!c) return;
    // downbeats always get a full-strength hit (even on a cut); other empty beats a lighter one
    const type = BEAT_ROT[k++ % BEAT_ROT.length]; if (addEffect(c, type, b - c.start, { i: down ? 1 : .45 })) hits++;
  });
  S.p.abBase = { clips: base, ids: trackClips(T.id).map(c => c.id).join() };
  commit(); return { cuts: trackClips(T.id).length - 1, snapped: sn.snapped, skipped: sn.skipped, hits };
}
function beatAudit() { // for tests and the info line: beats with nothing on them, cuts off the beat
  const vids = videoTrackClips(); if (!vids.length) return null; const T = track(vids[0].track), beats = S.p.beats || [], vEnd = trackEnd(T.id);
  const empty = beats.filter(b => b < vEnd - .05 && !beatCovered(T, b));
  const off = trackClips(T.id).slice(1).filter(c => !beats.some(b => Math.abs(b - c.start) <= FR + 1e-6)).map(c => +c.start.toFixed(3));
  return { beats: beats.filter(b => b < vEnd - .05).length, empty, off };
}
const INT = [4, 2, 1], INTL = ['every 4 beats (calm)', 'every 2 beats', 'every beat (max)'];
$('#beatInt').oninput = e => $('#beatIntOut').textContent = INTL[+e.target.value];
$('#beatAuto').onclick = async () => {
  if (!(S.p.beats || []).length && !await detect()) return;
  const r = autoBeat(INT[+$('#beatInt').value]); if (!r) { toast('Add videos first.', 2500, 'warn'); return }
  const a = beatAudit(); toast(`🥁 Auto beat: ${r.cuts} cuts on beats, ${r.hits} beat hits${a && a.empty.length ? ', ' + a.empty.length + ' beats left (no video there)' : ' · every beat covered'}`, 4000);
};

// ───────── shot sequences (beat slideshow, reference template) ─────────
function visualPool() {
  const seen = new Set(), pool = []; for (const c of videoTrackClips()) { const m = MEDIA.get(c.media); if (m && m.status === 'ready' && m.kind !== 'audio' && !seen.has(m.id)) { seen.add(m.id); pool.push({ m, in0: c.in || 0 }) } }
  for (const m of MEDIA.values()) if (m.status === 'ready' && m.kind !== 'audio' && !seen.has(m.id) && S.p.clips.some(c => c.media === m.id)) { seen.add(m.id); pool.push({ m, in0: 0 }) }
  return pool;
}
// replaces the main video track with one shot per [times[i], times[i+1]), cycling through the pool and walking forward in each video
function buildSequence(times, pool, o = {}) {
  const T = firstTrack('video'); S.p.clips = S.p.clips.filter(c => c.track !== T.id); const cur = new Map(), made = [];
  for (let i = 0; i < times.length - 1; i++) {
    const a = times[i], d = times[i + 1] - a; if (d < .05) continue; const P = pool[i % pool.length], m = P.m;
    const c = newClip(m, T.id, a, { dur: d }); c.dur = d;
    if (m.kind === 'video') { let at = cur.has(m.id) ? cur.get(m.id) : P.in0; if (at + d > m.dur - .05) at = 0; if (d > m.dur) c.dur = m.dur; c.in = at; cur.set(m.id, at + d + (o.skip || 0)) }
    if (o.fit) c.xf.fit = o.fit;
    S.p.clips.push(c); made.push(c); o.each && o.each(c, i, a);
  }
  return made;
}
function beatSlideshow(every, flash) {
  const beats = (S.p.beats || []).filter((b, i) => i % Math.max(1, every) === 0); if (beats.length < 2) { toast('Find the beats first (add music, then 🎧 Find beats).', 3500, 'warn'); return 0 }
  const pool = visualPool(); if (!pool.length) { toast('Add videos or pictures first.', 3000, 'warn'); return 0 }
  const src = beatSources()[0], endT = src ? end(src) : beats[beats.length - 1] + (beats[1] - beats[0]);
  const times = [0, ...beats.filter(b => b > .1 && b < endT - .1), endT];
  const made = buildSequence(times, pool, { each: (c, i) => { if (flash && i > 0) addEffect(c, 'flash', 0, { d: .2 }) } });
  commit(); toast('🎞️ Beat slideshow: ' + made.length + ' shots, a cut every ' + every + ' beat' + (every > 1 ? 's' : '')); return made.length;
}
$('#beatShow').onclick = async () => { if (!(S.p.beats || []).length && !await detect()) return; beatSlideshow(+$('#beatEvery').value, $('#beatFlash').checked) };

// ───────── "Make it like this video" ─────────
let REF = null;
$('#refPick').onclick = () => $('#refInput').click();
$('#refInput').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await loadRef(f) };
['dragover', 'drop'].forEach(t => $('#refDrop').addEventListener(t, e => { e.preventDefault(); e.stopPropagation(); if (t === 'drop' && e.dataTransfer.files[0]) loadRef(e.dataTransfer.files[0]) }));
async function loadRef(file) {
  const job = busy('Studying ' + file.name + '…');
  try { REF = await analyzeRef(file, p => job.set(p), job.signal); renderRef() } catch (e) { toast('Couldn’t read that video: ' + e.message, 5000, 'err'); REF = null } finally { job.done() }
  return REF;
}
function renderRef() {
  const r = REF; if (!r) { $('#refOut').innerHTML = ''; return }
  const sw = c => `<i class="sw" style="background:rgb(${c.map(x => Math.round(x * 255)).join(',')})"></i>`;
  $('#refOut').innerHTML = `<div class="refcard"><b>${esc(r.name)}</b><ul>
    <li>Shape: <b>${r.aspect}</b> (${r.w}×${r.h}), ${r.dur.toFixed(1)} s</li>
    <li>Cuts: <b>${r.cuts.length}</b> (usual shot ${r.medShot.toFixed(2)} s${r.rapidFrom != null ? `, fast cuts from ${r.rapidFrom.toFixed(1)} s` : ''})</li>
    <li>White flashes: <b>${r.flashes.length}</b></li>
    <li>Color: ${sw(r.col)} <b>${r.mood}</b> · shots: ${r.shots.slice(0, 14).map(s => sw(s.col)).join('')}</li>
    <li>Captions: word-by-word pop with keyword color (type your words in Text → Word captions first to include them)</li></ul>
    <button id="refApply" class="primary wide">✨ Apply this style to my footage</button></div>`;
  $('#refApply').onclick = () => applyRef(REF);
}
function applyRef(r) {
  r = r || REF; if (!r) return false; const pool = visualPool(); if (!pool.length) { toast('Add your own videos or pictures first.', 3000, 'warn'); return false }
  S.p.aspect = r.aspect; S.p.bg = null;
  const have = pool.reduce((a, P) => a + (P.m.kind === 'video' ? Math.max(.5, P.m.dur - P.in0) : 3), 0), T = Math.min(r.dur, Math.max(3, have)), k = T / r.dur;
  const beats = S.p.beats || [], snap = t => { let b = t, bd = .2; for (const x of beats) { const d = Math.abs(x - t); if (d < bd) { bd = d; b = x } } return b };
  const cutT = [...new Set(r.cuts.map(t => +snap(t * k).toFixed(3)))].filter(t => t > .1 && t < T - .1).sort((a, b) => a - b), times = [0, ...cutT, T];
  const shotAt = t => r.shots.find(s => t / k >= s.t0 && t / k < s.t1) || r.shots[r.shots.length - 1];
  const made = buildSequence(times, pool, { fit: 'cover', skip: .5, each: (c, i, a) => {
    const s = shotAt(a + c.dur / 2); if (s && s.str > .08) { const e = addEffect(c, 'match_tint', 0, { i: Math.min(1, .35 + s.str) }); e.col = s.col; e.glow = s.bright > .5 ? .6 : .25; e.bright = s.bright > .55 ? .04 : 0 }
    const fl = r.flashes.some(f => Math.abs(f * k - a) < .2) || (r.rapidFrom != null && a / k >= r.rapidFrom && i > 0); if (fl && i > 0) addEffect(c, 'flash', 0, { d: .2 });
  } });
  for (const c of S.p.clips) if (c.track !== firstTrack('video').id && !c.text && c.xf && !c.xf.cell) c.xf.fit = 'cover';
  const ws = capWordsFromBox(); let caps = 0;
  if (ws.length) { const until = r.rapidFrom != null ? r.rapidFrom * k : T * .6, step = Math.min(.5, Math.max(.25, (until - .3) / ws.length)); caps = makeCaptions(ws.map((w, i) => ({ w, t: .3 + i * step })), { until }).length }
  commit(); setTimeout(() => tl.fit(), 30);
  toast(`🎯 Matched: ${r.aspect}, ${made.length} shots, ${r.mood} tint${caps ? ', ' + caps + ' caption blocks' : ''}`, 4500);
  return { shots: made.length, caps };
}

// ───────── edit actions ─────────
function doSplit() { const made = splitAt(player.t, S.sel.size ? S.sel : null); if (!made.length) { toast('Put the playhead inside a clip to split it.', 2500, 'warn'); return } commit(); toast('Split ✂') }
function doDelete() { if (!S.sel.size) { if (tl.selGap) deleteGap(tl.selGap); return } deleteClips(S.sel, S.ripple); commit() }
// ───────── gaps: delete one (later clips on that track move left), or close them all on the main video track ─────────
function deleteGap(g) {
  const cur = g && gapAt(g.track, (g.t0 + g.t1) / 2); tl.selGap = null; tl.hoverGap = null;
  if (!cur) { tl.redraw(); return false } const t = track(cur.track); if (t && t.lock) { toast('That track is locked 🔒', 2000, 'warn'); return false }
  const d = closeGap(cur.track, cur.t0, cur.t1); commit(); toast('Gap deleted (' + d.toFixed(2) + ' s)'); return true;
}
function closeGapsAll() {
  const T = mainWithClips() || mainVideo(); if (!T) return 0; if (T.lock) { toast('The main video track is locked 🔒', 2000, 'warn'); return 0 }
  const n = closeAllGaps(T.id); tl.selGap = null; if (n) { commit(); toast('Closed ' + n + ' gap' + (n > 1 ? 's' : '') + ' on the main video track') } else toast('No gaps on the main video track'); return n;
}
$('#closeGaps').onclick = closeGapsAll;
function tlMenu(h, e) {
  const at = { getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY }) }, g = h.gapBtn || h.gap;
  if (g) { menu([['🗑 Delete gap', () => deleteGap(g)], ['⇤ Close all gaps (main video track)', closeGapsAll]], at); return }
  const c = h.clip; if (!c) return;
  menu([['✂ Split at playhead', doSplit], ['📑 Duplicate', () => { ui.select(duplicate(c)); commit() }], ['🗑 Delete', () => { deleteClips(new Set(S.sel.size ? S.sel : [c.id]), S.ripple); commit() }], ['↤ Delete and close the gap', () => { deleteClips(new Set(S.sel.size ? S.sel : [c.id]), true); commit() }]], at);
}
$('#split').onclick = doSplit; $('#split2').onclick = doSplit; $('#del').onclick = doDelete;
$('#dup').onclick = () => { const c = clip([...S.sel][0]); if (c) { ui.select(duplicate(c)); commit() } };
$('#ripple').onclick = () => { S.ripple = !S.ripple; $('#ripple').classList.toggle('on', S.ripple); toast(S.ripple ? 'Ripple on: deleting closes the gap' : 'Ripple off') };
$('#snap').onclick = () => { S.snap = !S.snap; $('#snap').classList.toggle('on', S.snap) }; $('#snap').classList.toggle('on', S.snap);
$('#addV').onclick = () => { addTrack('video'); commit() }; $('#addA').onclick = () => { addTrack('audio'); commit() }; $('#addT').onclick = () => { addText('Your text') };
$('#undo').onclick = () => { undo() }; $('#redo').onclick = () => { redo() };
$('#zoom').oninput = e => tl.setPps(Math.exp(+e.target.value)); $('#zin').onclick = () => tl.zoom(1.5); $('#zout').onclick = () => tl.zoom(1 / 1.5); $('#zfit').onclick = () => tl.fit();
$('#play').onclick = () => player.toggle(); $('#home').onclick = () => player.seek(0); $('#endb').onclick = () => player.seek(duration());
$('#fb').onclick = () => player.seek(player.t - 1 / 30); $('#ff').onclick = () => player.seek(player.t + 1 / 30);
$('#full').onclick = () => { const v = $('#view'); document.fullscreenElement ? document.exitFullscreen() : v.requestFullscreen && v.requestFullscreen() };
$('#pname').onchange = e => { S.p.name = e.target.value.trim().slice(0, 80) || 'My video'; commit() };
$('#aspect').onchange = e => { S.p.aspect = e.target.value; commit(); player.resize() };
$('#import').onclick = () => pickFiles(); $('#import2').onclick = () => pickFiles(); $('#emptyImport').onclick = () => pickFiles(); $('#addEnd').onclick = () => pickFiles({ mode: 'append' });
$('#newp').onclick = () => newProject();

document.addEventListener('keydown', e => {
  const tg = e.target, typing = /INPUT|TEXTAREA|SELECT/.test(tg.tagName) && !(tg.type === 'range' || tg.type === 'checkbox');
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return }
  if (mod && k === 'y' && !typing) { e.preventDefault(); redo(); return }
  if (typing) return;
  if (tap.on && (k === 't' || k === 'enter')) { e.preventDefault(); tapNow(); return }
  if (k === ' ' || e.code === 'Space') { e.preventDefault(); player.toggle(); return }
  if (mod && k === 'd') { e.preventDefault(); $('#dup').click(); return }
  if (mod) return;
  if (k === 's') { e.preventDefault(); doSplit() }
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); doDelete() }
  else if (k === 'escape' && tl.selGap) { tl.selGap = null; tl.redraw() }
  else if (k === 'arrowleft') { e.preventDefault(); player.seek(player.t - (e.shiftKey ? 1 : 1 / 30)) }
  else if (k === 'arrowright') { e.preventDefault(); player.seek(player.t + (e.shiftKey ? 1 : 1 / 30)) }
  else if (k === 'home') player.seek(0); else if (k === 'end') player.seek(duration());
  else if (k === '+' || k === '=') tl.zoom(1.4); else if (k === '-' || k === '_') tl.zoom(1 / 1.4);
  else if (k === 'escape') ui.select(null);
});

// ───────── beat sync ─────────
function beatSources() { return S.p.clips.filter(c => { const m = c.media && MEDIA.get(c.media); return m && m.atrack }).sort((a, b) => (MEDIA.get(a.media).kind === 'audio' ? 0 : 1) - (MEDIA.get(b.media).kind === 'audio' ? 0 : 1) || a.start - b.start) }
function refreshBeatsUI() {
  const src = beatSources(), sel = $('#beatSrc'), cur = sel.value;
  sel.innerHTML = src.length ? src.map(c => `<option value="${c.id}">${MEDIA.get(c.media).kind === 'audio' ? '🎵' : '🎬'} ${esc(c.name)} (${fmt(c.start)})</option>`).join('') : '<option value="">Add music or a video with sound first</option>';
  if (cur && src.some(c => c.id === cur)) sel.value = cur;
  $('#beatInfo').textContent = (S.p.beats || []).length ? (S.p.beats.length + ' beats' + (S.p.bpm ? ' · about ' + S.p.bpm + ' BPM' : '')) : 'No beats yet.';
}
$('#beatFx').innerHTML = '<option value="mix">🎲 Hype mix (zoom, flash, shake, RGB, glitch)</option>' + EFFECTS.filter(e => e.cat === 'beat').map(e => `<option value="${e.id}">${e.ic} ${e.name}</option>`).join('') + '<option value="none">No effect (cuts only)</option>';
async function detect(c) {
  c = c || clip($('#beatSrc').value); if (!c) { toast('Add music (MP3) or a video with sound first.', 3500, 'warn'); return false }
  const m = MEDIA.get(c.media), span = Math.min(srcOffset(c, c.dur), 600), s0 = srcTime(c, 0);
  const job = busy('Listening for beats in ' + c.name + '…');
  try {
    const pcm = await decodeMono(m, s0, s0 + span, 11025, p => job.set(p * .9));
    const sens = +$('#beatSens').value; const r = detectBeats(pcm, 11025, { sensitivity: sens });
    // source time → timeline time (constant speed; ramps approximate)
    const sp = c.speed || 1; S.p.beats = r.beats.map(b => +(c.start + b / sp).toFixed(3)).filter(b => b < end(c)); S.p.bpm = r.bpm;
    commit(); toast('Found ' + S.p.beats.length + ' beats (' + r.bpm + ' BPM)'); return true;
  } catch (e) { toast('Beat detection failed: ' + e.message, 4000, 'err'); return false } finally { job.done() }
}
$('#beatDetect').onclick = () => detect();
$('#beatClear').onclick = () => { S.p.beats = []; S.p.bpm = 0; commit() };
$('#beatApply').onclick = async () => {
  if (!(S.p.beats || []).length && !await detect()) return;
  const fx = $('#beatFx').value; applyBeats({ every: +$('#beatEvery').value, cut: $('#beatCut').checked, jump: $('#beatJump').checked, fx: fx === 'mix' ? PRESETS.hype.beat : fx === 'none' ? [] : [fx], quiet: 1 });
  if ($('#beatCut').checked && videoTrackClips().length) snapCuts(videoTrackClips()[0].track, S.p.beats);
  barTransitions($('#beatCut').checked ? 'tr_flash' : null); commit(); toast('🥁 Done: ' + (videoTrackClips().length - 1) + ' cuts on the beats');
};
// the main (bottom) video track when it has clips, else the lowest video track that has some
function mainWithClips() { const v = S.p.tracks.filter(t => t.kind === 'video' && trackClips(t.id).length); return v[v.length - 1] || null }
function videoTrackClips() { const t = mainWithClips(); return t ? trackClips(t.id) : [] }
function applyBeats(o) {
  const beats = (S.p.beats || []).filter((b, i) => i % Math.max(1, o.every) === 0); if (!beats.length) return 0;
  let cuts = 0, fxn = 0; const minLen = beatMin();
  if (o.cut) {
    const vt = mainWithClips();
    if (vt) for (const c of trackClips(vt.id)) {
      // never make a shot shorter than about one beat
      const inner = []; let last = c.start; for (const b of beats) if (b >= last + minLen && b <= end(c) - minLen) { inner.push(b); last = b } if (!inner.length) continue;
      const m = MEDIA.get(c.media), origIn = c.in, srcSpan = srcOffset(c, c.dur), segs = [c];
      let cur = c; for (const b of inner) { const r = splitClip2(cur, b); if (r) { segs.push(r); cur = r; cuts++ } }
      if (o.jump && m && m.kind === 'video' && m.dur) { // jump through the whole source so every beat shows a new moment
        const total = Math.max(srcSpan, m.dur - origIn), n = segs.length;
        segs.forEach((s, i) => { const need = srcOffset(s, s.dur); s.in = Math.max(0, Math.min(m.dur - need - .05, origIn + (total - need) * (n > 1 ? i / (n - 1) : 0))) });
      }
    }
  }
  if (o.fx && o.fx.length) beats.forEach((b, i) => {
    let c = null; for (const tr of S.p.tracks) { if (tr.kind !== 'video') continue; c = clipAt(tr.id, b + .001); if (c) break } if (!c) return;
    const e = addEffect(c, o.fx[i % o.fx.length], b - c.start); if (e) fxn++;
  });
  if (!o.quiet) commit(); if (!o.quiet) toast((cuts ? cuts + ' beat cuts' : '') + (cuts && fxn ? ' + ' : '') + (fxn ? fxn + ' beat effects' : '') || 'Nothing to change');
  return cuts + fxn;
}
function beatGap() { const b = S.p.beats || []; if (b.length < 2) return .5; const g = []; for (let i = 1; i < b.length; i++) g.push(b[i] - b[i - 1]); g.sort((x, y) => x - y); return g[g.length >> 1] }
function beatMin() { return Math.max(.3, beatGap() * .9) }
// a style's transition only on cuts that sit on a bar line (every 4th beat), never on every cut; off when the user turns it off
function barTransitions(type) {
  const vids = videoTrackClips(); if (!vids.length) return 0; let n = 0; const beats = S.p.beats || [];
  for (const c of vids) { if (!prevAdj(c)) continue; if (c.tr && c.tr.auto) c.tr = null; if (!type || !$('#beatTr').checked || !getFx(type) || c.tr) continue;
    const i = beats.findIndex(b => Math.abs(b - c.start) < 1 / 30); if (i >= 0 && i % 4 === 0) { c.tr = { type, d: Math.min(getFx(type).d, beatGap() * .9), auto: 1 }; n++ } }
  return n;
}
function splitClip2(c, t) { const r = splitAt(t, new Set([c.id])); return r[0] || null }

// presets (one tap or from Yathin AI)
function applyPreset(key, extra = {}) {
  const P = Object.assign({}, PRESETS[key] || PRESETS.hype, extra), vids = () => videoTrackClips();
  if (!vids().length) { toast('Add a video or pictures first.', 3000, 'warn'); return }
  if ((S.p.beats || []).length && (P.beat && P.beat.length || P.cut)) applyBeats({ every: P.every || 1, cut: !!P.cut, jump: !!P.cut && $('#beatJump').checked, fx: P.beat || [], quiet: 1 });
  if ((S.p.beats || []).length && videoTrackClips().length) snapCuts(videoTrackClips()[0].track, S.p.beats);
  for (const c of vids()) {
    if (P.style && getFx(P.style)) addEffect(c, P.style, 0);
    if (P.motion && getFx(P.motion) && c.dur > 1.5) addEffect(c, P.motion, 0);
  }
  barTransitions(P.tr);
  if (P.title) addText(P.title, { size: .11, anim: 'pop', y: .45 }, 0, Math.min(3, duration() || 3));
  commit(); toast('✨ ' + (P.name || key) + ' look applied');
}
// ───────── popular edits (one tap: beat cuts + speed curve per shot + beat hits, all on the detected beats) ─────────
function fitRamp(c, m, id) {
  const d = getFx(id); if (!d || !d.ramp || !m || m.kind !== 'video') return;
  c.ramp = d.ramp.map(p => p.slice()); c.rampId = id;
  const need = srcOffset(c, c.dur); if ((c.in || 0) + need > m.dur - .05) c.in = Math.max(0, m.dur - need - .05);
  const md = maxDur(c); if (c.dur > md) c.dur = md;
}
async function applyPopular(key) {
  const P = POPULAR[key]; if (!P) return false;
  if (!videoTrackClips().length) { toast('Add videos or pictures first.', 3000, 'warn'); return false }
  if (!(S.p.beats || []).length && beatSources().length) await detect();
  const hasBeats = (S.p.beats || []).length > 0;
  if (hasBeats) applyBeats({ every: P.cutEvery || 2, cut: true, jump: $('#beatJump').checked, fx: [], quiet: 1 });
  if (P.ramp && P.ramp.length) videoTrackClips().forEach((c, i) => fitRamp(c, MEDIA.get(c.media), P.ramp[i % P.ramp.length]));
  if (P.ramp && P.ramp.length && !$('#beatJump').checked) { // keep the story in order: each shot continues where the last one stopped
    const vs = videoTrackClips(); for (let i = 1; i < vs.length; i++) { const a = vs[i - 1], b = vs[i]; if (a.media !== b.media) continue; const m = MEDIA.get(b.media); if (!m || m.kind !== 'video') continue;
      b.in = (a.in || 0) + srcOffset(a, a.dur);
      // out of video: play this shot at normal speed, and if it still doesn't fit, reuse the end (never shorten a shot = no holes)
      if (b.in + srcOffset(b, b.dur) > m.dur - .05) { b.ramp = null; b.rampId = null } if (b.in + srcOffset(b, b.dur) > m.dur - .05) b.in = Math.max(0, m.dur - srcOffset(b, b.dur) - .05) } }
  if (hasBeats && videoTrackClips().length) snapCuts(videoTrackClips()[0].track, S.p.beats);
  if (hasBeats && P.beat && P.beat.length) applyBeats({ every: P.fxEvery || 1, cut: false, fx: P.beat, quiet: 1 });
  else if (P.beat && P.beat.length) videoTrackClips().forEach((c, i) => addEffect(c, P.beat[i % P.beat.length], 0));
  for (const c of videoTrackClips()) { if (P.style && getFx(P.style)) addEffect(c, P.style, 0) }
  barTransitions(P.tr || (hasBeats ? 'tr_flash' : null));
  commit(); toast('⚡ ' + P.name + (hasBeats ? ' synced to ' + S.p.beats.length + ' beats' : ' applied (add music to sync it to beats)'), 3500);
  return true;
}
const popHtml = Object.entries(POPULAR).map(([k, v]) => `<button data-pop="${k}" title="${esc(v.tip || '')}">${v.ic} ${esc(v.name)}</button>`).join('');
for (const id of ['#popChips', '#popChips2']) { const el = $(id); if (!el) continue; el.innerHTML = popHtml; el.onclick = e => { const b = e.target.closest('button'); if (b) applyPopular(b.dataset.pop) } }
$('#presetChips').innerHTML = Object.entries(PRESETS).map(([k, v]) => `<button data-p="${k}">${v.name}</button>`).join('');
$('#presetChips').onclick = async e => { const b = e.target.closest('button'); if (!b) return; if (!(S.p.beats || []).length && beatSources().length) await detect(); applyPreset(b.dataset.p) };

// ───────── Yathin AI ─────────
function aiOut(html, kind) { $('#aiOut').innerHTML = `<div class="aimsg ${kind || ''}">${html}</div>` + $('#aiOut').innerHTML }
function summary() {
  const lines = S.p.clips.slice().sort((a, b) => a.start - b.start).slice(0, 60).map(c => { const m = c.media && MEDIA.get(c.media); return `- ${c.text ? 'text "' + c.text.content.slice(0, 60) + '"' : (m ? m.kind : 'clip') + ' "' + c.name + '"'} at ${c.start.toFixed(1)}s for ${c.dur.toFixed(1)}s${(c.fx || []).length ? ' effects: ' + c.fx.map(f => f.type).slice(0, 6).join(',') : ''}` });
  const caps = S.p.clips.filter(c => c.text && c.cap).map(c => c.text.content).join(' ').slice(0, 1500);
  return `Video "${S.p.name}", ${fmt(duration())} long, ${S.p.aspect}, ${(S.p.beats || []).length} beats detected.\nClips:\n${lines.join('\n') || '(empty)'}${caps ? '\nTranscript: ' + caps : ''}`;
}
const IDS = cat => EFFECTS.filter(e => e.cat === cat).map(e => e.id).join(',');
async function aiBusy(btn, fn) { const t = btn.textContent; btn.disabled = true; btn.textContent = '✨ Thinking…'; try { await fn() } catch (e) { aiOut(e.html || esc(e.message), 'err') } finally { btn.disabled = false; btn.textContent = t } }
$('#aiMake').onclick = () => aiBusy($('#aiMake'), async () => {
  const words = $('#aiVibe').value.trim() || 'make it hype'; if (!S.p.clips.length) { aiOut('Add a video first, then tell me the vibe.', 'err'); return }
  let plan = null;
  try {
    plan = await AI.ask(`The user wants: "${words}".\n${summary()}\nPick effects ONLY from these ids. beat hits: ${IDS('beat')}. looks: ${IDS('style')}. motion: ${IDS('motion')}. transitions: ${IDS('transition')}. Keep it tasteful: 2-5 beat hits.`, 'vibe',
      '{"say":"one short fun sentence about the edit","style":"look id or null","motion":"motion id or null","transition":"transition id or null","beat":{"effects":["beat id"],"every":1,"cut":true},"title":"short on-screen title or null"}');
  } catch (e) { aiOut((e.html || esc(e.message)) + '<br>Using the built-in look for “' + esc(words) + '” instead.', 'err') }
  if (!(S.p.beats || []).length && beatSources().length) await detect();
  if (plan && typeof plan === 'object') {
    const ok = (id, cat) => id && getFx(id) && getFx(id).cat === cat ? id : null, b = plan.beat || {};
    const beat = (Array.isArray(b.effects) ? b.effects : []).filter(id => ok(id, 'beat')).slice(0, 6);
    applyPreset('hype', { name: 'Yathin AI', style: ok(plan.style, 'style'), motion: ok(plan.motion, 'motion'), tr: ok(plan.transition, 'transition'), beat, every: [1, 2, 4].includes(+b.every) ? +b.every : 2, cut: b.cut !== false, title: plan.title && String(plan.title).slice(0, 40) || null });
    aiOut('✨ ' + esc(plan.say || 'Done!') + '<br><small>' + [plan.style, plan.motion, plan.transition, ...beat].filter(Boolean).map(id => esc(getFx(id) ? getFx(id).name : id)).join(' · ') + '</small>');
  } else { const k = presetFromWords(words); applyPreset(k); aiOut('Applied the ' + esc(PRESETS[k].name) + ' look.') }
});
$('#aiSuggest').onclick = () => aiBusy($('#aiSuggest'), async () => {
  if (!S.p.clips.length) { aiOut('Add some clips first and I’ll suggest edits.', 'err'); return }
  const r = await AI.ask(`Suggest 4 to 6 edits that would make this video better.\n${summary()}\nAllowed actions: "style" (id from ${IDS('style')}), "beat" (id from ${IDS('beat')}, placed on the beats), "transition" (id from ${IDS('transition')}), "motion" (id from ${IDS('motion')}), "title" (text), "speed" (id from ${IDS('speed')}), "none".`, 'suggest',
    '{"tips":[{"text":"what to do and why, one sentence","do":"style|beat|transition|motion|title|speed|none","id":"effect id or empty","title":"title text if do=title"}]}');
  const tips = (r && Array.isArray(r.tips) ? r.tips : []).slice(0, 8); window.__tips = tips;
  aiOut('<b>Ideas for your video</b>' + tips.map((t, i) => `<div class="tip"><span>${esc(t.text)}</span>${t.do && t.do !== 'none' ? `<button data-tip="${i}">Apply</button>` : ''}</div>`).join(''));
});
$('#aiOut').addEventListener('click', e => {
  const b = e.target.closest('[data-tip],[data-title],[data-copy]'); if (!b) return;
  if (b.dataset.copy != null) { navigator.clipboard && navigator.clipboard.writeText(b.dataset.copy); toast('Copied'); return }
  if (b.dataset.title != null) { addText(b.dataset.title, { size: .1, anim: 'pop' }); return }
  const t = window.__tips[+b.dataset.tip]; if (!t) return; const d = getFx(t.id), vids = videoTrackClips();
  if (t.do === 'title') addText(String(t.title || t.text).slice(0, 60), { size: .1, anim: 'pop' }, 0);
  else if (t.do === 'beat' && d && d.cat === 'beat') { (async () => { if (!(S.p.beats || []).length && !await detect()) return; applyBeats({ every: 2, cut: false, fx: [t.id] }) })() }
  else if (t.do === 'transition' && d) { let n = 0; for (const c of vids) if (prevAdj(c)) { c.tr = { type: t.id, d: d.d }; n++ } if (!n) toast('Split the video first so there are cuts for transitions.', 3500, 'warn'); commit() }
  else if (d && ['style', 'motion', 'speed'].includes(d.cat)) { const c = clip([...S.sel][0]) || vids[0]; if (c) { addEffect(c, t.id, 0); commit() } }
  else { toast('I couldn’t apply that one automatically.', 2500, 'warn'); return }
  b.textContent = '✓'; b.disabled = true;
});
$('#aiTitles').onclick = () => aiBusy($('#aiTitles'), async () => {
  const topic = $('#aiVibe').value.trim();
  const r = await AI.ask(`Write catchy titles and captions for this video${topic ? ' about: ' + topic : ''}.\n${summary()}`, 'titles', '{"titles":["5 short video titles"],"captions":["4 short on-screen captions"],"description":"2 sentence video description","hashtags":["5 hashtags without #"]}');
  const T = (r.titles || []).slice(0, 6), C = (r.captions || []).slice(0, 6), H = (r.hashtags || []).slice(0, 8);
  aiOut('<b>Titles</b>' + T.map(t => `<div class="tip"><span>${esc(t)}</span><button data-title="${esc(t)}">Add</button><button data-copy="${esc(t)}">Copy</button></div>`).join('') +
    '<b>Captions</b>' + C.map(t => `<div class="tip"><span>${esc(t)}</span><button data-title="${esc(t)}">Add</button></div>`).join('') +
    (r.description ? `<b>Description</b><div class="tip"><span>${esc(r.description)}</span><button data-copy="${esc(r.description + '\n' + H.map(h => '#' + h).join(' '))}">Copy</button></div>` : '') + (H.length ? '<small>' + H.map(h => '#' + esc(h)).join(' ') + '</small>' : ''));
  if (T[0]) $('#ytTitle').value = T[0];
});
async function autoCaptions(wordMode, out) {
  const say = out || aiOut;
  const c = beatSources().find(x => S.sel.has(x.id)) || beatSources().find(x => MEDIA.get(x.media).kind === 'video') || beatSources()[0];
  if (!c) { say('Add a video with talking in it first.', 'err'); return }
  const m = MEDIA.get(c.media), s0 = srcTime(c, 0), span = Math.min(srcOffset(c, c.dur), 600);
  const job = busy('Getting the sound ready…');
  try {
    const pcm = await decodeMono(m, s0, s0 + span, 16000, p => job.set(p * .3));
    const chunks = await AI.captions(pcm, s => job.text(s), wordMode);
    const sp = c.speed || 1; let n = 0;
    if (wordMode) {
      // word timings straight from the model, or spread evenly inside each phrase when it only gives phrases
      const list = []; for (const ch of chunks) { const ws = ch.text.split(/\s+/).filter(Boolean); ws.forEach((w, i) => list.push({ w, t: c.start + (ch.t0 + (ch.t1 - ch.t0) * i / ws.length) / sp })) }
      n = makeCaptions(list.filter(x => x.t < end(c)), { until: end(c) }).length; commit();
      say(n ? `Added ${n} word-by-word caption blocks. Click one to color keywords.` : 'I didn’t hear any words.'); return;
    }
    const tr = S.p.tracks.find(t => t.kind === 'text' && t.name === 'Captions') || (() => { const t = addTrack('text'); t.name = 'Captions'; return t })();
    for (const ch of chunks) { const st = c.start + ch.t0 / sp, du = Math.max(.6, (ch.t1 - ch.t0) / sp); if (st >= end(c)) break; const x = newText(ch.text, st, Math.min(du, end(c) - st)); x.track = tr.id; x.cap = 1; Object.assign(x.text, { size: .055, font: 'Clean', anim: 'fade', y: .86, box: 'rgba(0,0,0,.55)', stroke: 0, animOut: false }); S.p.clips.push(x); n++ }
    commit(); say(n ? `Added ${n} captions${span < srcOffset(c, c.dur) ? ' (first 10 minutes)' : ''}. Click one to fix any words.` : 'I didn’t hear any words.');
  } catch (e) { say('Auto captions didn’t work here: ' + esc(e.message) + '. They need a fast computer and about 40 MB the first time.', 'err') } finally { job.done() }
}
$('#aiCaps').onclick = () => aiBusy($('#aiCaps'), () => autoCaptions(false));
$('#capAuto').onclick = () => aiBusy($('#capAuto'), () => autoCaptions(true, (h, k) => { $('#capMsg').innerHTML = h; $('#capMsg').className = 'tiny ' + (k || '') }));


// ───────── export ─────────
let exportCtl = null, lastExport = null;
$('#exportBtn').onclick = () => { const probs = exportCheck(); $('#expDlg').showModal(); $('#expMsg').textContent = probs.join(' '); $('#expDone').hidden = true; $('#expProg').hidden = true; $('#expGo').disabled = false; $('#expSave').hidden = !window.showSaveFilePicker; $('#expLen').textContent = fmt(duration(), true) };
$('#expClose').onclick = () => { if (exportCtl) exportCtl.abort(); $('#expDlg').close() };
$('#expGo').onclick = async () => {
  const probs = exportCheck(); if (probs.length) { $('#expMsg').textContent = probs.join(' '); return }
  const res = +document.querySelector('input[name=res]:checked').value, toFile = $('#expToFile') && $('#expToFile').checked && window.showSaveFilePicker && !navigator.webdriver;
  let fileHandle = null;
  if (toFile) { try { fileHandle = await showSaveFilePicker({ suggestedName: (S.p.name || 'edizor').replace(/[\\/:*?"<>|]+/g, '_') + '-' + res + 'p.mp4', types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }] }) } catch (e) { if (e.name === 'AbortError') return } }
  exportCtl = new AbortController(); $('#expGo').disabled = true; $('#expProg').hidden = false; $('#expDone').hidden = true; $('#expMsg').textContent = ''; player.pause();
  const t0 = performance.now();
  try {
    const r = await exportMp4({ res, fileHandle, signal: exportCtl.signal, onProgress: (p, i) => { $('#expBar').style.width = (p * 100).toFixed(1) + '%'; $('#expPct').textContent = Math.round(p * 100) + '% · frame ' + i.frame + '/' + i.frames + (i.eta != null ? ' · about ' + fmt(i.eta) + ' left' : '') } });
    lastExport = r; window.__lastExport = { size: r.file.size, name: r.name, where: r.where, aMode: r.aMode, secs: (performance.now() - t0) / 1000 };
    $('#expDone').hidden = false; $('#expInfo').textContent = `${r.name} · ${size(r.file.size)} · ${r.w}×${r.h}` + (r.where === 'file' ? ' · saved where you chose' : '');
    if (r.where !== 'file') downloadFile(r.file, r.name);
  } catch (e) { $('#expMsg').textContent = e.name === 'AbortError' ? 'Export cancelled.' : 'Export failed: ' + e.message; console.error(e) }
  finally { exportCtl = null; $('#expGo').disabled = false; $('#expProg').hidden = true }
};
$('#expCancel').onclick = () => exportCtl && exportCtl.abort();
function downloadFile(file, name) { const u = URL.createObjectURL(file); const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000) }
$('#expAgain').onclick = () => lastExport && downloadFile(lastExport.file, lastExport.name);
// YouTube: real upload code, but off until the owner switches the API on for the Looops Google client
if (!YT.enabled()) { $('#ytBtn').disabled = true; $('#ytBtn').textContent = '▶ Upload to YouTube · coming soon' }
$('#ytBtn').onclick = async () => {
  if (!lastExport) return; const b = $('#ytBtn'); b.disabled = true;
  try { const j = await YT.upload(lastExport.file, { title: $('#ytTitle').value || S.p.name, privacy: 'private' }, p => b.textContent = 'Uploading ' + Math.round(p * 100) + '%'); b.textContent = '✓ Uploaded (private)'; if (j && j.id) $('#expInfo').innerHTML += ` · <a href="https://youtu.be/${esc(j.id)}" target="_blank" rel="noopener">open on YouTube</a>` }
  catch (e) { b.textContent = '▶ Upload to YouTube'; b.disabled = false; $('#expMsg').textContent = e.message }
};

// ───────── autosave / restore ─────────
let saveT = null;
function saveSoon() { clearTimeout(saveT); saveT = setTimeout(save, 700) }
// an edit made just before closing or reloading the tab is never lost
const flushSave = () => { if (saveT) { clearTimeout(saveT); saveT = null; save() } };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSave() }); window.addEventListener('pagehide', flushSave);
async function save() { saveT = null; try { await store.set('project', JSON.parse(JSON.stringify(S.p))); $('#saved').textContent = 'Saved'; $('#saved').title = 'Saved on this device ' + new Date().toLocaleTimeString() } catch (e) { $('#saved').textContent = 'Not saved' } }
async function saveMedia() { try { const list = [...MEDIA.values()].filter(m => m.status === 'ready').map(meta).concat(window.__missing || []); await store.set('media', list) } catch (e) { console.warn('media save', e) } }
// ───────── files that can't be opened right now: one banner, one button, all clips at once ─────────
const MISS = () => window.__missing || (window.__missing = []);
const low = s => String(s || '').toLowerCase(), stem = s => low(s).replace(/\.[^.]+$/, '').replace(/\s*\(\d+\)$|[\s_\-]*copy$/g, '').replace(/[^a-z0-9]+/g, '');
function missFor(file) { return MISS().find(x => low(x.name) === low(file.name) && (!x.size || x.size === file.size)) || null }
let missHidden = false;
function renderMiss() {
  // a missing file no clip uses any more is simply dropped
  const used = new Set(S.p.clips.map(c => c.media)); window.__missing = MISS().filter(x => used.has(x.id));
  const miss = MISS(), n = miss.length, bar = $('#missBar'); if (!bar) return;
  bar.hidden = !n || missHidden; if (!n) return;
  const ids = new Set(miss.map(x => x.id)), nc = S.p.clips.filter(c => ids.has(c.media)).length;
  $('#missText').textContent = `${nc} clip${nc > 1 ? 's' : ''} use${nc > 1 ? '' : 's'} ${n} file${n > 1 ? 's' : ''} this browser can’t open right now: ${miss.slice(0, 4).map(x => x.name).join(', ')}${n > 4 ? ' and ' + (n - 4) + ' more' : ''}. Pick ${n > 1 ? 'them' : 'it'} once and every clip comes back.`;
  $('#missDir').hidden = !window.showDirectoryPicker;
}
// connect one missing file to a real file: its clips (same id) come back, and a private copy is kept for next time
async function relink(x, file, handle) {
  if (!MISS().includes(x)) return false;
  try {
    const m = await addFile(file, { id: x.id, handle: handle || x.handle || null });
    window.__missing = MISS().filter(y => y !== x);
    if (x.proxy) { m.proxy = x.proxy; await loadProxy(m).catch(() => { }) }
    player.reloadMedia(m); keepCopy(m); saveMedia(); renderMedia(); player.sync(true); player.dirty = true; tl.redraw(); inspect();
    return true;
  } catch (e) { toast(file.name + ': ' + e.message, 4000, 'err'); return false }
}
function quickDur(file) { return new Promise(ok => { const k = kindOf(file); if (!k || k === 'image') return ok(0); const el = document.createElement(k === 'audio' ? 'audio' : 'video'), u = URL.createObjectURL(file); el.preload = 'metadata'; el.muted = true;
  const fin = d => { URL.revokeObjectURL(u); el.removeAttribute('src'); ok(d) }; el.onloadedmetadata = () => fin(isFinite(el.duration) ? el.duration : 0); el.onerror = () => fin(0); setTimeout(() => fin(0), 8000); el.src = u }) }
// match picked files to every missing file: name + size, then name, then size, then similar name, then length
async function relinkFiles(items) {
  const before = MISS().length; let left = items.filter(i => i && i.file);
  const take = async (x, it) => { left = left.filter(i => i !== it); return relink(x, it.file, it.handle) };
  const rules = [(x, f) => low(x.name) === low(f.name) && x.size === f.size, (x, f) => low(x.name) === low(f.name), (x, f) => x.size && x.size === f.size, (x, f) => stem(x.name) && stem(x.name) === stem(f.name)];
  for (const rule of rules) for (const x of MISS().slice()) { const it = left.find(i => rule(x, i.file)); if (it) await take(x, it) }
  if (MISS().length && left.length) for (const it of left.slice()) { const k = kindOf(it.file); if (!k) continue; const d = await quickDur(it.file); const x = MISS().find(x => (x.kind === 'audio') === (k === 'audio') && x.dur && Math.abs(x.dur - d) < .3); if (x) await take(x, it) }
  if (MISS().length === 1 && left.length === 1 && kindOf(left[0].file)) await take(MISS()[0], left[0]);
  const got = before - MISS().length;
  for (const it of left) await importOne(it.file, it.handle || null, null, true);
  if (MISS().length) { missHidden = false; renderMiss(); toast(`Reconnected ${got} of ${before}. Still missing: ${MISS().map(x => x.name).slice(0, 3).join(', ')}${MISS().length > 3 ? '…' : ''}`, 6000, 'warn') }
  else if (got) toast('✓ All videos reconnected');
  return got;
}
async function permissionPass() { // files Edizor still has a link to: ask the browser once, no file picking needed
  let n = 0; for (const x of MISS().filter(x => x.handle)) { try { let st = await x.handle.queryPermission({ mode: 'read' }); if (st !== 'granted') st = await x.handle.requestPermission({ mode: 'read' }); if (st === 'granted' && await relink(x, await x.handle.getFile(), x.handle)) n++ } catch (e) { } } return n;
}
async function reconnectAll() {
  const before = MISS().length; if (!before) return;
  const n = await permissionPass();
  if (!MISS().length) { toast('✓ ' + (n > 1 ? 'All ' + n + ' videos' : 'Video') + ' reconnected'); return }
  toast('Pick the missing file' + (MISS().length > 1 ? 's (select them all at once)' : '') + ': ' + MISS().slice(0, 3).map(x => x.name).join(', ') + (MISS().length > 3 ? '…' : ''), 6000);
  pickFiles({ mode: 'relink' });
}
async function reconnectFolder() {
  let dir; try { dir = await showDirectoryPicker({ id: 'edizor-media', mode: 'read' }) } catch (e) { return }
  const job = busy('Looking for your videos in ' + dir.name + '…'), items = [], want = new Set(MISS().map(x => low(x.name))), sizes = new Set(MISS().map(x => x.size).filter(Boolean)); let seen = 0;
  async function walk(d, depth) { for await (const h of d.values()) { if (job.signal.aborted || seen > 20000) return; seen++; if (h.kind === 'directory') { if (depth < 3) await walk(h, depth + 1); continue }
    const f = kindOf({ name: h.name, type: '' }) ? await h.getFile().catch(() => null) : null; if (f && (want.has(low(f.name)) || sizes.has(f.size))) items.push({ file: f, handle: h }) } }
  try { await walk(dir, 0) } finally { job.done() }
  if (!items.length) { toast('None of the missing files are in that folder.', 4000, 'warn'); return }
  await relinkFiles(items);
}
// the first click anywhere asks the browser to let Edizor read the files it already knows (one permission prompt)
function armFirstClick() {
  if (!MISS().some(x => x.handle)) return;
  const h = async e => { if (e.target.closest && e.target.closest('#missBar,#newp,#relink')) return; document.removeEventListener('pointerdown', h, true); const n = await permissionPass(); if (n) toast('✓ Reconnected ' + n + ' file' + (n > 1 ? 's' : '') + (MISS().length ? ', ' + MISS().length + ' still missing' : '')) };
  document.addEventListener('pointerdown', h, true);
}
$('#relink').onclick = reconnectAll; $('#missGo').onclick = reconnectAll; $('#missDir').onclick = reconnectFolder;
$('#missX').onclick = () => { missHidden = true; renderMiss() };
$('#missNew').onclick = () => newProject();
function newProject(force) {
  if (!force && S.p.clips.length && !confirm('Start a new, empty project? The current one is replaced (your files stay on your disk).')) return false;
  player.pause(); S.p = blank(); S.sel.clear(); tl.selGap = null; window.__missing = []; missHidden = false; resetHistory(); changed('new'); renderMedia(); saveMedia(); toast('New project'); return true;
}
async function restore() {
  let p = null, metas = [];
  try { p = await store.get('project'); metas = (await store.get('media')) || [] } catch (e) { }
  if (p && p.tracks) { S.p = Object.assign(blank(), p) }
  resetHistory(); window.__missing = [];
  // older projects: a clip whose file was never listed still gets a reconnect entry (named after the clip)
  const known = new Set(metas.map(x => x.id));
  for (const c of S.p.clips) if (c.media && !known.has(c.media)) { known.add(c.media); const t = track(c.track); metas.push({ id: c.media, name: c.name || 'video', kind: t && t.kind === 'audio' ? 'audio' : 'video', size: 0, dur: 0 }) }
  const late = [];
  for (const x of metas) {
    const used = S.p.clips.some(c => c.media === x.id); let f = null, fromCopy = false;
    // the private copy (also found by id for projects saved before the copy was recorded)
    f = await store.opfsFile('edizor-media', x.opfs || x.id); if (f && x.size && f.size !== x.size) f = null; fromCopy = !!f;
    if (!f && x.handle) { try { if (await x.handle.queryPermission({ mode: 'read' }) === 'granted') f = await x.handle.getFile() } catch (e) { } }
    // the private copy is stored under its id (no extension), so give it back its real name and type
    if (f && f.name !== x.name) f = new File([f], x.name, { type: x.type || f.type, lastModified: x.lastModified || Date.now() });
    if (f) { try { const m = await addFile(f, { id: x.id, handle: x.handle, opfs: fromCopy ? (x.opfs || x.id) : null }); if (x.proxy) { m.proxy = x.proxy; await loadProxy(m).catch(() => { }) } if (!m.opfs) late.push(m) } catch (e) { if (used) MISS().push(x) } }
    else if (used) MISS().push(x);
  }
  changed('load'); renderMedia(); saveMedia(); setTimeout(() => tl.fit(), 50);
  late.forEach(keepCopy); armFirstClick();
  // tidy the private disk: copies of files no project uses any more
  if (store.hasOPFS) { const keep = new Set([...MEDIA.keys(), ...MISS().map(x => x.opfs || x.id)]); for (const n of await store.opfsList('edizor-media')) if (!keep.has(n) && !copyQ.some(m => m.id === n)) store.opfsRemove('edizor-media', n) }
}
store.persist();

// ───────── start ─────────
openTab(isPhone() ? '' : 'media'); if (isPhone()) document.body.dataset.tab = '';
restore().then(() => { $('#boot').remove() });
setTimeout(() => { try { window.YAAccount && YAAccount.mount($('#ya-slot')) } catch (e) { } }, 600);
// test hook (used by the automated checks; harmless for people)
window.EDZ = { relinkFiles, reconnectAll, newProject, deleteGap, closeGapsAll, renderMiss, missing: () => MISS(), copyQ, saveMedia, exportCheck, autoBeat, beatAudit, snapCuts, makeCaptions, beatSlideshow, loadRef, applyRef, getRef: () => REF, autoCaptions, tapNow, finishTap, tap, S, MEDIA, player, tl, applyFx, applyBeats, applyPreset, applyPopular, applyLayout, reorder, importMany, placeMany, detect, importOne, addText, doSplit, commit, undo, redo, COUNTS, getFx, store, EFFECTS, FXP, ui };
