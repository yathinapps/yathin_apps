/* Edizor app: panels, inspector, keyboard, autosave, beat sync, Yathin AI and export wiring. */
import { EFFECTS, CATS, PRESETS, presetFromWords, getFx, FONTS, COUNTS } from './effects.js';
import { S, blank, commit, resetHistory, undo, redo, canUndo, canRedo, onChange, changed, clip, track, trackClips, end, duration, clipAt, appendMedia, newText, splitAt, deleteClips, duplicate, addEffect, addTrack, firstTrack, place, prevAdj, maxDur, srcTime, srcOffset, fmt, ASPECTS, trackFor, newClip } from './model.js';
import { MEDIA, addFile, onMedia, kindOf, url, makeProxy, loadProxy, decodeMono, forget, meta, uid } from './media.js';
import { Player } from './player.js';
import { Timeline } from './timeline.js';
import { detectBeats } from './beats.js';
import * as store from './store.js';
import * as AI from './ai.js';
import * as YT from './youtube.js';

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
  select(c, add, fx) { if (!c) { S.sel.clear(); ui.selFx = null } else { if (!add) S.sel.clear(); if (add && S.sel.has(c.id)) S.sel.delete(c.id); else S.sel.add(c.id); ui.selFx = fx ? fx.id : null } tl.redraw(); inspect(); if (fx && isPhone()) openTab('edit') },
  inspect: () => inspect(), onZoom: v => { $('#zoom').value = Math.log(v) }, editText: c => { ui.select(c); openTab('edit'); setTimeout(() => { const ta = $('#insp textarea'); ta && ta.focus() }, 50) },
  dropFx(id, c, t) { applyFx(id, c, t) }, dropMedia(id, t, tr) { const m = MEDIA.get(id); if (m) addMediaToTimeline(m, t, tr) }, importFiles(dt, t) { importFromDrop(dt, t) },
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
async function pickFiles() {
  if (window.showOpenFilePicker && !navigator.webdriver) {
    try { const hs = await showOpenFilePicker({ multiple: true, id: 'edizor-media', types: [{ description: 'Videos, sound and pictures', accept: { 'video/*': ['.mp4', '.m4v', '.mov', '.webm', '.mkv'], 'audio/*': ['.mp3', '.m4a', '.aac', '.wav', '.ogg', '.opus', '.flac'], 'image/*': ['.png', '.jpg', '.jpeg', '.gif', '.webp'] } }] });
      for (const h of hs) await importOne(await h.getFile(), h); return } catch (e) { if (e.name === 'AbortError') return }
  }
  $('#fileInput').click();
}
$('#fileInput').onchange = async e => { const fs = [...e.target.files]; e.target.value = ''; for (const f of fs) await importOne(f) };
async function importOne(file, handle, at) {
  if (!kindOf(file)) { toast(file.name + ' isn’t a video, sound or picture.', 3500, 'err'); return null }
  if (relinkWaiting(file, handle)) return null;
  try {
    const m = await addFile(file, { handle });
    if (m.warn) toast(m.warn, 6000, 'warn');
    if (!S.p.clips.length || at != null || $('#autoAdd').checked) { addMediaToTimeline(m, at); }
    keepCopy(m); saveMedia(); return m;
  } catch (e) { toast(e.message, 5000, 'err'); return null }
}
async function importFromDrop(dt, at) {
  const items = [...(dt.items || [])].filter(i => i.kind === 'file');
  if (items.length && items[0].getAsFileSystemHandle) { const hs = await Promise.all(items.map(i => i.getAsFileSystemHandle().catch(() => null))); for (let k = 0; k < items.length; k++) { const h = hs[k]; const f = h && h.kind === 'file' ? await h.getFile() : items[k].getAsFile(); if (f) await importOne(f, h && h.kind === 'file' ? h : null, at) } return }
  for (const f of dt.files) await importOne(f, null, at);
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
async function keepCopy(m) { // a private copy in OPFS so the project reopens after a reload (only when there's no file handle)
  if (m.handle || m.opfs || !store.hasOPFS || m.size > 2 * 1024 ** 3) return;
  if (await store.room() < m.size * 1.3) return;
  m.copying = 0; renderMedia();
  try { await store.opfsWrite('edizor-media', m.id, m.file, p => { m.copying = p; if (Math.random() < .1) renderMedia() }); m.opfs = m.id; delete m.copying; saveMedia() } catch (e) { delete m.copying }
  renderMedia();
}
['dragenter', 'dragover'].forEach(t => $('#view').addEventListener(t, e => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); $('#view').classList.add('drop') } }));
['dragleave', 'drop'].forEach(t => $('#view').addEventListener(t, () => $('#view').classList.remove('drop')));
$('#view').addEventListener('drop', e => { if (e.dataTransfer.files.length) { e.preventDefault(); importFromDrop(e.dataTransfer) } });
$('#panel').addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault() });
$('#panel').addEventListener('drop', e => { if (e.dataTransfer.files.length) { e.preventDefault(); importFromDrop(e.dataTransfer, null) } });

function renderMedia() {
  const box = $('#mediaList'); const list = [...MEDIA.values()];
  const missing = (window.__missing || []);
  box.innerHTML = (list.length || missing.length ? '' : '<p class="muted">No media yet. Import an MP4, MP3 or picture, or drop files anywhere. Long videos (2 hours+) are fine: they stay on your disk.</p>') +
    list.map(m => `<div class="mcard" draggable="true" data-id="${m.id}"><div class="mth">${m.thumb ? `<img src="${m.thumb}" alt="">` : `<span>${m.kind === 'audio' ? '🎵' : m.kind === 'image' ? '🖼️' : '🎬'}</span>`}${m.dur ? `<em>${fmt(m.dur)}</em>` : ''}</div>
      <div class="mi"><b title="${esc(m.name)}">${esc(m.name)}</b><small>${m.status === 'probing' ? 'Reading…' : m.status === 'error' ? '⚠ ' + esc(m.error) : (m.w ? m.w + '×' + m.h + ' · ' : '') + size(m.size) + (m.copying != null ? ' · saving copy ' + Math.round(m.copying * 100) + '%' : m.proxyUrl ? ' · preview copy ✓' : '')}</small>${m.warn ? `<small class="warn">${esc(m.warn)}</small>` : ''}</div>
      <div class="mact"><button data-a="add" title="Add to timeline at the playhead">+</button><button data-a="more" title="More">⋯</button></div></div>`).join('') +
    missing.map(x => `<div class="mcard miss"><div class="mth"><span>⚠️</span></div><div class="mi"><b>${esc(x.name)}</b><small>Needs reconnecting</small></div></div>`).join('');
  $('#relink').hidden = !missing.length; $('#relink').textContent = '🔗 Reconnect ' + missing.length + ' file' + (missing.length > 1 ? 's' : '');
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
function fxCard(e) { return `<button class="fx" draggable="true" data-fx="${e.cat === 'text' ? 'text:' + e.id : e.id}" title="${esc(e.name)}"><span>${e.ic}</span><b>${esc(e.name)}</b></button>` }
function renderFx() {
  const q = ($('#fxSearch').value || '').toLowerCase().trim(), cat = $('#fxCats .on') ? $('#fxCats .on').dataset.cat : 'all';
  const list = EFFECTS.filter(e => e.cat !== 'transition' && (cat === 'all' || e.cat === cat) && (!q || e.name.toLowerCase().includes(q) || e.id.includes(q) || e.cat.includes(q)));
  $('#fxGrid').innerHTML = CATS.filter(([c]) => c !== 'transition').map(([c, label]) => { const l = list.filter(e => e.cat === c); return l.length ? `<h4>${label} <small>${l.length}</small></h4><div class="grid">${l.map(fxCard).join('')}</div>` : '' }).join('') || '<p class="muted">No effects match.</p>';
  $('#trGrid').innerHTML = '<div class="grid">' + EFFECTS.filter(e => e.cat === 'transition').map(fxCard).join('') + '</div>';
}
$('#fxCats').innerHTML = '<button class="on" data-cat="all">All</button>' + CATS.filter(([c]) => c !== 'transition').map(([c, l]) => `<button data-cat="${c}">${l}</button>`).join('');
$('#fxCats').onclick = e => { const b = e.target.closest('button'); if (!b) return; $$('#fxCats button').forEach(x => x.classList.toggle('on', x === b)); renderFx() };
$('#fxSearch').oninput = renderFx; renderFx();
$('#fxCount').textContent = COUNTS().total;
for (const g of ['#fxGrid', '#trGrid']) {
  const el = $(g);
  el.addEventListener('click', e => { const b = e.target.closest('.fx'); if (b) applyFx(b.dataset.fx) });
  el.addEventListener('dragstart', e => { const b = e.target.closest('.fx'); if (b) { e.dataTransfer.setData('text/edz-fx', b.dataset.fx); e.dataTransfer.effectAllowed = 'copy' } });
  el.addEventListener('pointerover', e => { const b = e.target.closest('.fx'); if (b && e.pointerType === 'mouse') startPreview(b.dataset.fx) });
  el.addEventListener('pointerleave', () => stopPreview());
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
  let h = `<h3>${c.text ? 'Text' : isA ? 'Sound' : m && m.kind === 'image' ? 'Picture' : 'Video'} clip ${sel.length > 1 ? `<small>(+${sel.length - 1} more selected)</small>` : ''}</h3>`;
  h += row('Start', `<input type="number" data-k="start" step="0.01" min="0" value="${c.start.toFixed(2)}">`) + row('Length', `<input type="number" data-k="dur" step="0.01" min="0.1" value="${c.dur.toFixed(2)}">`);
  if (c.text) {
    const t = c.text;
    h += `<textarea data-k="text.content" rows="2" maxlength="300">${esc(t.content)}</textarea>`;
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
  }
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
  else if (k === 'text.content') { c.text.content = v; c.name = v.slice(0, 30) }
  else { setK(c, k, v); if (out) out.textContent = /size|stroke/.test(k) ? Math.round(v * 100) : /text\.[xy]|xf\.s|op/.test(k) ? Math.round(v * 100) + '%' : /xf\.r/.test(k) ? v + '°' : /fade/.test(k) ? v.toFixed(1) + 's' : Math.round(v * 100) }
  player.dirty = true; player.sync(false); tl.redraw();
});
$('#insp').addEventListener('change', e => { if (!e.target.dataset.k) return; inspect.editing = false; commit(); });
$('#insp').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const c = clip([...S.sel][0]); if (!c) return;
  if (b.dataset.vol != null) { for (const id of S.sel) { const x = clip(id); if (x) x.vol = +b.dataset.vol / 100 } commit(); return }
  const a = b.dataset.act;
  if (a === 'delfx') { const id = b.closest('.fxrow').dataset.e; c.fx = c.fx.filter(f => f.id !== id); commit() }
  if (a === 'notr') { c.tr = null; commit() }
  if (a === 'noramp') { const src = srcOffset(c, c.dur); c.ramp = null; c.rampId = null; c.dur = Math.min(src / (c.speed || 1), maxDur(c)); commit() }
  if (a === 'split') doSplit(); if (a === 'dup') { const r = duplicate(c); ui.select(r); commit() } if (a === 'del') doDelete();
});

// ───────── edit actions ─────────
function doSplit() { const made = splitAt(player.t, S.sel.size ? S.sel : null); if (!made.length) { toast('Put the playhead inside a clip to split it.', 2500, 'warn'); return } commit(); toast('Split ✂') }
function doDelete() { if (!S.sel.size) return; deleteClips(S.sel, S.ripple); commit() }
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
$('#import').onclick = pickFiles; $('#import2').onclick = pickFiles; $('#emptyImport').onclick = pickFiles;
$('#newp').onclick = async () => { if (S.p.clips.length && !confirm('Start a new project? This one is replaced (your files stay on your disk).')) return; player.pause(); S.p = blank(); S.sel.clear(); resetHistory(); changed('new'); toast('New project') };

document.addEventListener('keydown', e => {
  const tg = e.target, typing = /INPUT|TEXTAREA|SELECT/.test(tg.tagName) && !(tg.type === 'range' || tg.type === 'checkbox');
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return }
  if (mod && k === 'y' && !typing) { e.preventDefault(); redo(); return }
  if (typing) return;
  if (k === ' ' || e.code === 'Space') { e.preventDefault(); player.toggle(); return }
  if (mod && k === 'd') { e.preventDefault(); $('#dup').click(); return }
  if (mod) return;
  if (k === 's') { e.preventDefault(); doSplit() }
  else if (k === 'delete' || k === 'backspace') { e.preventDefault(); doDelete() }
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
  const fx = $('#beatFx').value; applyBeats({ every: +$('#beatEvery').value, cut: $('#beatCut').checked, jump: $('#beatJump').checked, fx: fx === 'mix' ? PRESETS.hype.beat : fx === 'none' ? [] : [fx] });
};
$('#beatAuto').onclick = async () => { if (!(S.p.beats || []).length && !await detect()) return; applyPreset('hype') };
function videoTrackClips() { const t = S.p.tracks.find(t => t.kind === 'video' && trackClips(t.id).length); return t ? trackClips(t.id) : [] }
function applyBeats(o) {
  const beats = (S.p.beats || []).filter((b, i) => i % Math.max(1, o.every) === 0); if (!beats.length) return 0;
  let cuts = 0, fxn = 0;
  if (o.cut) {
    const vt = S.p.tracks.find(t => t.kind === 'video' && trackClips(t.id).length);
    if (vt) for (const c of trackClips(vt.id)) {
      const inner = beats.filter(b => b > c.start + .15 && b < end(c) - .15); if (!inner.length) continue;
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
  commit(); toast((cuts ? cuts + ' beat cuts' : '') + (cuts && fxn ? ' + ' : '') + (fxn ? fxn + ' beat effects' : '') || 'Nothing to change');
  return cuts + fxn;
}
function splitClip2(c, t) { const r = splitAt(t, new Set([c.id])); return r[0] || null }

// presets (one tap or from Yathin AI)
function applyPreset(key, extra = {}) {
  const P = Object.assign({}, PRESETS[key] || PRESETS.hype, extra), vids = () => videoTrackClips();
  if (!vids().length) { toast('Add a video or pictures first.', 3000, 'warn'); return }
  if ((S.p.beats || []).length && (P.beat && P.beat.length || P.cut)) applyBeats({ every: P.every || 1, cut: !!P.cut, jump: P.jump !== false && !!P.cut, fx: P.beat || [] });
  for (const c of vids()) {
    if (P.style && getFx(P.style)) addEffect(c, P.style, 0);
    if (P.motion && getFx(P.motion) && c.dur > 1.5) addEffect(c, P.motion, 0);
    if (P.tr && getFx(P.tr) && prevAdj(c)) c.tr = { type: P.tr, d: getFx(P.tr).d };
  }
  if (P.title) addText(P.title, { size: .11, anim: 'pop', y: .45 }, 0, Math.min(3, duration() || 3));
  commit(); toast('✨ ' + (P.name || key) + ' look applied');
}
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
$('#aiCaps').onclick = () => aiBusy($('#aiCaps'), async () => {
  const c = beatSources().find(x => S.sel.has(x.id)) || beatSources().find(x => MEDIA.get(x.media).kind === 'video') || beatSources()[0];
  if (!c) { aiOut('Add a video with talking in it first.', 'err'); return }
  const m = MEDIA.get(c.media), s0 = srcTime(c, 0), span = Math.min(srcOffset(c, c.dur), 600);
  const job = busy('Getting the sound ready…');
  try {
    const pcm = await decodeMono(m, s0, s0 + span, 16000, p => job.set(p * .3));
    const chunks = await AI.captions(pcm, s => job.text(s));
    const sp = c.speed || 1; let n = 0;
    const tr = S.p.tracks.find(t => t.kind === 'text' && t.name === 'Captions') || (() => { const t = addTrack('text'); t.name = 'Captions'; return t })();
    for (const ch of chunks) { const st = c.start + ch.t0 / sp, du = Math.max(.6, (ch.t1 - ch.t0) / sp); if (st >= end(c)) break; const x = newText(ch.text, st, Math.min(du, end(c) - st)); x.track = tr.id; x.cap = 1; Object.assign(x.text, { size: .055, font: 'Clean', anim: 'fade', y: .86, box: 'rgba(0,0,0,.55)', stroke: 0, animOut: false }); S.p.clips.push(x); n++ }
    commit(); aiOut(n ? `Added ${n} captions${span < srcOffset(c, c.dur) ? ' (first 10 minutes)' : ''}. Click one to fix any words.` : 'I didn’t hear any words.');
  } catch (e) { aiOut('Auto captions didn’t work here: ' + esc(e.message) + '. They need a fast computer and about 40 MB the first time.', 'err') } finally { job.done() }
});

// ───────── export ─────────
let exportCtl = null, lastExport = null;
$('#exportBtn').onclick = () => { const probs = (window.__exportCheck || (() => []))(); $('#expDlg').showModal(); $('#expMsg').textContent = ''; $('#expDone').hidden = true; $('#expProg').hidden = true; $('#expGo').disabled = false; $('#expSave').hidden = !window.showSaveFilePicker; $('#expLen').textContent = fmt(duration(), true) };
$('#expClose').onclick = () => { if (exportCtl) exportCtl.abort(); $('#expDlg').close() };
$('#expGo').onclick = async () => {
  const { check, exportMp4 } = await import('./export.js'); const probs = check(); if (probs.length) { $('#expMsg').textContent = probs.join(' '); return }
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
async function save() { try { await store.set('project', JSON.parse(JSON.stringify(S.p))); $('#saved').textContent = 'Saved'; $('#saved').title = 'Saved on this device ' + new Date().toLocaleTimeString() } catch (e) { $('#saved').textContent = 'Not saved' } }
async function saveMedia() { try { const list = [...MEDIA.values()].filter(m => m.status === 'ready').map(meta).concat(window.__missing || []); await store.set('media', list) } catch (e) { console.warn('media save', e) } }
function relinkWaiting(file, handle) {
  const miss = window.__missing || []; const i = miss.findIndex(x => x.name === file.name && (!x.size || x.size === file.size)); if (i < 0) return false;
  const x = miss.splice(i, 1)[0]; addFile(file, { id: x.id, handle: handle || x.handle, opfs: x.opfs }).then(m => { if (x.proxy) { m.proxy = x.proxy; loadProxy(m).then(() => player.reloadMedia(m)) } keepCopy(m); saveMedia(); renderMedia(); player.sync(true); player.dirty = true; tl.redraw(); toast('Reconnected ' + file.name) }).catch(e => toast(e.message, 4000, 'err'));
  renderMedia(); return true;
}
$('#relink').onclick = async () => {
  const miss = (window.__missing || []).slice();
  for (const x of miss) if (x.handle) { try { if (await x.handle.requestPermission({ mode: 'read' }) === 'granted') relinkWaiting(await x.handle.getFile(), x.handle) } catch (e) { } }
  if ((window.__missing || []).length) { toast('Pick the missing files: ' + window.__missing.map(x => x.name).join(', '), 5000); pickFiles() }
};
async function restore() {
  let p = null, metas = [];
  try { p = await store.get('project'); metas = (await store.get('media')) || [] } catch (e) { }
  if (p && p.tracks) { S.p = Object.assign(blank(), p) }
  resetHistory(); window.__missing = [];
  for (const x of metas) {
    let f = null;
    if (x.opfs) f = await store.opfsFile('edizor-media', x.opfs);
    if (!f && x.handle) { try { if (await x.handle.queryPermission({ mode: 'read' }) === 'granted') f = await x.handle.getFile() } catch (e) { } }
    if (f) { try { const m = await addFile(f, { id: x.id, handle: x.handle, opfs: x.opfs }); if (x.proxy) { m.proxy = x.proxy; await loadProxy(m) } } catch (e) { window.__missing.push(x) } }
    else if (S.p.clips.some(c => c.media === x.id)) window.__missing.push(x);
  }
  changed('load'); renderMedia(); setTimeout(() => tl.fit(), 50);
  if (window.__missing.length) toast(window.__missing.length + ' file(s) need reconnecting (Media → Reconnect).', 5000, 'warn');
}
store.persist();

// ───────── start ─────────
openTab(isPhone() ? '' : 'media'); if (isPhone()) document.body.dataset.tab = '';
restore().then(() => { $('#boot').remove() });
setTimeout(() => { try { window.YAAccount && YAAccount.mount($('#ya-slot')) } catch (e) { } }, 600);
// test hook (used by the automated checks; harmless for people)
window.EDZ = { S, MEDIA, player, tl, applyFx, applyBeats, applyPreset, detect, importOne, addText, doSplit, commit, undo, redo, COUNTS, getFx, store };
