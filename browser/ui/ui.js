// Prism browser chrome: tabs, toolbar, omnibox, bookmarks bar, find bar, Yathin AI sidebar.
'use strict';
const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const INCOG = params.get('incognito') === '1';
const PLATFORM = params.get('platform') || 'linux';
document.body.classList.toggle('incognito', INCOG);
document.body.classList.toggle('mac', PLATFORM === 'darwin');

const P = {
  back: 'M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z',
  forward: 'M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z',
  reload: 'M17.65 6.35A7.958 7.958 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z',
  close: 'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  star: 'M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z',
  starOn: 'M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z',
  more: 'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z',
  download: 'M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z',
  lock: 'M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z',
  info: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z',
  search: 'M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z',
  warn: 'M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z',
  shield: 'M12 1 3 5v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V5l-9-4zm-2 16-4-4 1.41-1.41L10 14.17l6.59-6.59L18 9l-8 8z',
  add: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
  spark: 'M19 9l1.25-2.75L23 5l-2.75-1.25L19 1l-1.25 2.75L15 5l2.75 1.25L19 9zm-7.5.5L9 4 6.5 9.5 1 12l5.5 2.5L9 20l2.5-5.5L17 12l-5.5-2.5zM19 15l-1.25 2.75L15 19l2.75 1.25L19 23l1.25-2.75L23 19l-2.75-1.25L19 15z',
  send: 'M2.01 21 23 12 2.01 3 2 10l15 2-15 2z',
  stop: 'M6 6h12v12H6z',
  page: 'M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z',
  camera: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM9 2 7.17 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-3.17L15 2H9zm3 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z',
  globe: 'M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z',
  up: 'M7.41 15.41 12 10.83l4.59 4.58L18 14l-6-6-6 6z',
  folder: 'M10 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z',
  down: 'M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z',
  newchat: 'M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z',
  volume: 'M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02z',
  incog: 'M17.06 13c-1.86 0-3.42 1.33-3.82 3.1-.95-.41-1.82-.3-2.48-.01C10.35 14.31 8.79 13 6.94 13 4.77 13 3 14.79 3 17s1.77 4 3.94 4c2.06 0 3.74-1.62 3.9-3.68.34-.24 1.23-.69 2.32.02.18 2.05 1.84 3.66 3.9 3.66 2.17 0 3.94-1.79 3.94-4s-1.77-4-3.94-4zM6.94 19.86c-1.56 0-2.81-1.28-2.81-2.86s1.26-2.86 2.81-2.86c1.56 0 2.81 1.28 2.81 2.86s-1.25 2.86-2.81 2.86zm10.12 0c-1.56 0-2.81-1.28-2.81-2.86s1.25-2.86 2.81-2.86 2.82 1.28 2.82 2.86-1.27 2.86-2.82 2.86zM22 10.5H2V12h20v-1.5zm-6.47-7.87c-.22-.49-.78-.75-1.31-.58L12 2.79l-2.23-.74-.05-.01c-.53-.15-1.09.13-1.29.64L6 9h12l-2.44-6.32-.03-.05z'
};
const svg = (d, cls = '') => `<svg viewBox="0 0 24 24" class="${cls}"><path d="${d}"/></svg>`;
// Loading indicator: the Prism rings with the ball travelling ring to ring. With reduced motion the still icon pulses gently instead.
const LOADER = '<picture class="ldr"><source media="(prefers-reduced-motion: reduce)" srcset="icon.png"><img src="prism-loader-small.svg" alt=""></picture>';
const DOTS = '<svg viewBox="0 0 24 24">' + [5, 12, 19].map(y => [5, 12, 19].map(x => `<circle cx="${x}" cy="${y}" r="2.2"/>`).join('')).join('') + '</svg>';
document.body.insertAdjacentHTML('afterbegin', '<svg width="0" height="0" style="position:absolute"><defs><linearGradient id="prismgrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7c4dff"/><stop offset=".5" stop-color="#448aff"/><stop offset="1" stop-color="#00bcd4"/></linearGradient></defs></svg>');

const act = (t, d) => window.prism.action(t, d);
let state = { tabs: [], nav: null, bookmarks: [], settings: {} };

// ---------- icons ----------
$('#back').innerHTML = svg(P.back);
$('#forward').innerHTML = svg(P.forward);
$('#reload').innerHTML = svg(P.reload);
$('#home').innerHTML = svg(P.home);
$('#newtab-btn').innerHTML = svg(P.add);
$('#star').innerHTML = svg(P.star);
$('#ai-btn').innerHTML = svg(P.spark);
$('#dl-btn').innerHTML = svg(P.download);
$('#apps-btn').innerHTML = DOTS;
$('#menu-btn').innerHTML = svg(P.more);
$('#find-prev').innerHTML = svg(P.up);
$('#find-next').innerHTML = svg(P.down);
$('#find-close').innerHTML = svg(P.close);
$('#sb-close').innerHTML = svg(P.close);
$('#sb-new').innerHTML = svg(P.newchat);
$('#sb-send').innerHTML = svg(P.send);
$('#sb-page i').innerHTML = svg(P.page);
$('#sb-shot i').innerHTML = svg(P.camera);
document.querySelector('.sb-logo').innerHTML = svg(P.spark);
document.querySelector('.sb-hero').innerHTML = svg(P.spark);
$('#incog-badge').innerHTML = svg(P.incog) + 'Incognito';
if (PLATFORM === 'darwin') {
  for (const [id, t] of [['#newtab-btn', 'New tab (⌘T)'], ['#reload', 'Reload (⌘R)'], ['#star', 'Bookmark this tab (⌘D)'], ['#dl-btn', 'Downloads (⌘J)'], ['#ai-btn', 'Yathin AI (⌘⇧Y)']]) $(id).title = t;
}

// ---------- layout reporting ----------
let lastLayout = '';
function reportLayout() {
  const top = Math.round($('#chrome').getBoundingClientRect().height);
  const sbOpen = !$('#sidebar').hidden;
  $('#sidebar').style.top = top + 'px';
  const right = sbOpen ? 380 : 0;
  const key = top + ':' + right;
  if (key !== lastLayout) { lastLayout = key; act('layout', { top, right }); }
}
new ResizeObserver(reportLayout).observe($('#chrome'));

// ---------- tabs ----------
let dragId = null;
function renderTabs() {
  const box = $('#tabs');
  const ids = state.tabs.map(t => t.id);
  // reuse nodes
  const existing = new Map([...box.children].map(n => [+n.dataset.id, n]));
  for (const [id, n] of existing) if (!ids.includes(id)) n.remove();
  const avail = box.parentElement.clientWidth - (PLATFORM === 'darwin' ? 140 : 220);
  const w = Math.max(40, Math.min(240, avail / Math.max(1, state.tabs.length)));
  state.tabs.forEach((t, i) => {
    let n = existing.get(t.id);
    if (!n) {
      n = document.createElement('div');
      n.className = 'tab';
      n.dataset.id = t.id;
      n.draggable = true;
      n.setAttribute('role', 'tab');
      n.innerHTML = '<span class="fav"></span><span class="title"></span><span class="audio"></span><span class="x" title="Close tab"></span>';
      n.querySelector('.x').innerHTML = svg(P.close);
      n.addEventListener('mousedown', e => { if (e.button === 0 && !e.target.closest('.x')) act('activate', { id: t.id }); });
      n.addEventListener('auxclick', e => { if (e.button === 1) act('closeTab', { id: t.id }); });
      n.querySelector('.x').addEventListener('click', e => { e.stopPropagation(); act('closeTab', { id: t.id }); });
      n.addEventListener('dragstart', e => { dragId = t.id; n.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
      n.addEventListener('dragend', () => { dragId = null; n.classList.remove('dragging'); });
      n.addEventListener('dragover', e => { if (dragId != null) e.preventDefault(); });
      n.addEventListener('drop', e => {
        e.preventDefault();
        if (dragId == null || dragId === t.id) return;
        const to = state.tabs.findIndex(x => x.id === t.id);
        act('moveTab', { id: dragId, to });
      });
    }
    if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null);
    n.style.flexBasis = w + 'px';
    n.classList.toggle('active', t.id === state.activeId);
    n.classList.toggle('narrow', w < 72);
    n.title = t.title + (t.url && !t.internal ? '\n' + t.url : '');
    n.querySelector('.title').textContent = t.title;
    const fav = n.querySelector('.fav');
    const favKey = t.loading ? 'loading' : (t.favicon || (t.internal ? 'internal' : 'globe'));
    if (fav.dataset.key !== favKey) {
      fav.dataset.key = favKey;
      if (t.loading) fav.innerHTML = LOADER;
      else if (t.favicon) {
        fav.innerHTML = '';
        const img = new Image();
        img.src = t.favicon;
        img.onerror = () => { fav.innerHTML = svg(P.globe); };
        fav.appendChild(img);
      } else if (t.internal) fav.innerHTML = '<img src="icon.png" alt="">';
      else fav.innerHTML = svg(P.globe);
    }
    n.querySelector('.audio').innerHTML = t.audible ? svg(P.volume) : '';
  });
}
window.addEventListener('resize', renderTabs);
$('#newtab-btn').onclick = () => act('newTab');
$('#strip').addEventListener('dblclick', e => { if (e.target.classList.contains('drag-fill') && PLATFORM !== 'darwin') act('newTab'); });

// ---------- toolbar ----------
$('#back').onclick = () => act('back');
$('#forward').onclick = () => act('forward');
$('#reload').onclick = e => act(state.nav && state.nav.loading ? 'stop' : 'reload', { hard: e.shiftKey });
$('#home').onclick = () => act('home');
$('#star').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); act('bookmark', { x: r.right }); };
$('#zoom-badge').onclick = () => act('zoom', { dir: 0 });
$('#shield').onclick = () => act('internal', { page: 'settings' });
$('#dl-btn').onclick = () => act('downloads');
$('#menu-btn').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); act('menu', { x: r.right - 260, y: r.bottom + 4 }); };
$('#apps-btn').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); act('apps', { x: r.right }); };
$('#ai-btn').onclick = () => toggleSidebar();

function renderNav() {
  const n = state.nav;
  if (!n) return;
  $('#back').disabled = !n.canBack;
  $('#forward').disabled = !n.canForward;
  $('#reload').innerHTML = svg(n.loading ? P.close : P.reload);
  $('#reload').title = n.loading ? 'Stop loading' : 'Reload (Ctrl+R)';
  if (document.activeElement !== $('#url')) $('#url').value = n.display;
  const sec = $('#sec');
  const secLoading = n.loading && !n.isNewTab && n.secure !== 'danger';
  sec.className = 'sec ' + (secLoading ? 'loading' : n.secure);
  // the Prism loader sits in the security icon's spot while the page loads (kept, not re-created, so it keeps moving)
  if (secLoading) {
    if (sec.dataset.key !== 'loading') { sec.dataset.key = 'loading'; sec.innerHTML = LOADER; }
    sec.title = 'Loading…';
  } else {
    sec.dataset.key = '';
    if (n.isNewTab) { sec.innerHTML = svg(P.search); sec.title = 'Search or type a URL'; }
    else if (n.secure === 'https') { sec.innerHTML = svg(P.lock); sec.title = 'Connection is secure (HTTPS)'; }
    else if (n.secure === 'http') { sec.innerHTML = svg(P.info); sec.title = 'Your connection to this site is not secure'; }
    else if (n.secure === 'danger') { sec.innerHTML = svg(P.warn); sec.title = 'Prism blocked a dangerous site'; }
    else if (n.secure === 'internal') { sec.innerHTML = '<img src="icon.png" alt="">'; sec.title = 'Prism page'; }
    else { sec.innerHTML = svg(P.info); sec.title = ''; }
  }
  const z = Math.round(n.zoom * 100);
  $('#zoom-badge').hidden = z === 100;
  $('#zoom-badge').textContent = z + '%';
  $('#star').hidden = !/^https?:/.test(n.url);
  $('#star').classList.toggle('on', n.bookmarked);
  $('#star').innerHTML = svg(n.bookmarked ? P.starOn : P.star);
  const blocked = state.settings.adBlock && n.blocked > 0;
  $('#shield').hidden = !blocked;
  if (blocked) { $('#shield').innerHTML = svg(P.shield) + n.blocked; $('#shield').title = `${n.blocked} ads and trackers blocked on this page`; }
}

// ---------- omnibox ----------
const url = $('#url');
let lastTyped = '', composing = false;
url.addEventListener('focus', () => { $('#omnibox').classList.add('focus'); setTimeout(() => url.select(), 0); });
url.addEventListener('blur', () => { $('#omnibox').classList.remove('focus'); if (state.nav) url.value = state.nav.display; });
url.addEventListener('compositionstart', () => composing = true);
url.addEventListener('compositionend', () => composing = false);
url.addEventListener('input', async e => {
  const typed = url.value;
  const deleting = e.inputType && e.inputType.startsWith('delete');
  lastTyped = typed;
  if (deleting || composing || !typed || url.selectionStart !== typed.length) return;
  const list = await window.prism.invoke('suggest', typed);
  if (url.value !== typed) return;
  const t = typed.toLowerCase();
  for (const s of list) {
    const bare = s.url.replace(/^https?:\/\/(www\.)?/i, '');
    if (bare.toLowerCase().startsWith(t)) {
      const completion = bare.replace(/\/$/, '');
      if (completion.length > typed.length) { url.value = typed + completion.slice(typed.length); url.setSelectionRange(typed.length, url.value.length); }
      break;
    }
  }
});
url.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    const v = url.value.trim();
    if (!v) return;
    if (e.altKey) act('openUrl', { url: v, newTab: true });
    act('navigate', { text: v });
    url.blur();
  } else if (e.key === 'Escape') {
    url.value = state.nav ? state.nav.display : '';
    url.select();
    if (!url.value) act('focusPage');
  }
});
window.prism.on('focusOmnibox', () => { url.focus(); url.select(); });

// ---------- bookmarks bar ----------
// Click a bookmark to open it, a folder to open its dropdown. Right-click for Edit / Delete / Open in new tab,
// right-click the empty bar for Add folder. Drag to reorder, or drop onto a folder to move it inside.
let dragBm = null;
function bmMenu(e, id) { e.preventDefault(); e.stopPropagation(); act('bmContext', { id, x: e.clientX, y: e.clientY }); }
function clearDrop() { for (const n of document.querySelectorAll('.bm.drop-before, .bm.drop-after, .bm.drop-into')) n.classList.remove('drop-before', 'drop-after', 'drop-into'); }
function dropZone(e, el, b) {
  const r = el.getBoundingClientRect();
  const f = (e.clientX - r.left) / r.width;
  if (b.folder && f > 0.25 && f < 0.75) return 'into';
  return f < 0.5 ? 'before' : 'after';
}
function renderBookmarks() {
  const bar = $('#bookmarks-bar');
  const show = state.settings.showBookmarksBar !== false;
  bar.classList.toggle('hidden', !show);
  if (!show) return;
  const key = JSON.stringify(state.bookmarks);
  if (bar.dataset.key === key) return;
  bar.dataset.key = key;
  bar.innerHTML = '';
  if (!state.bookmarks.length) {
    bar.innerHTML = '<span class="bm-empty">Bookmark pages with the star (Ctrl+D) and they show up here.</span>';
    return;
  }
  state.bookmarks.forEach((b, i) => {
    const el = document.createElement('button');
    el.className = 'bm' + (b.folder ? ' folder' : '');
    el.dataset.id = b.id;
    el.draggable = true;
    let host = '';
    if (b.folder) {
      el.title = `${b.title} (${b.n} item${b.n === 1 ? '' : 's'})`;
      el.insertAdjacentHTML('beforeend', svg(P.folder, 'ficon'));
    } else {
      el.title = `${b.title}\n${b.url}`;
      try { host = new URL(b.url).hostname; } catch (e) {}
      const letter = document.createElement('span');
      letter.className = 'letter';
      letter.textContent = ((b.title || host || '?').trim()[0] || '?').toUpperCase();
      el.appendChild(letter);
    }
    const sp = document.createElement('span');
    sp.textContent = b.title || host;
    el.appendChild(sp);
    if (b.folder) {
      el.onclick = () => { const r = el.getBoundingClientRect(); act('bmFolder', { id: b.id, x: r.left, y: r.bottom + 2 }); };
    } else {
      el.onclick = e => act('openUrl', { url: b.url, newTab: e.ctrlKey || e.metaKey });
      el.onauxclick = e => { if (e.button === 1) act('openUrl', { url: b.url, newTab: true }); };
    }
    el.addEventListener('contextmenu', e => bmMenu(e, b.id));
    el.addEventListener('dragstart', e => { dragBm = b.id; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.url || b.title); });
    el.addEventListener('dragend', () => { dragBm = null; el.classList.remove('dragging'); clearDrop(); });
    el.addEventListener('dragover', e => {
      if (!dragBm || dragBm === b.id) return;
      e.preventDefault(); e.stopPropagation();
      clearDrop(); el.classList.add('drop-' + dropZone(e, el, b));
    });
    el.addEventListener('dragleave', () => el.classList.remove('drop-before', 'drop-after', 'drop-into'));
    el.addEventListener('drop', e => {
      e.preventDefault(); e.stopPropagation();
      const id = dragBm, z = dropZone(e, el, b);
      clearDrop();
      if (!id || id === b.id) return;
      if (z === 'into') act('bmMove', { id, parent: b.id });
      else act('bmMove', { id, parent: 'bar', index: z === 'before' ? i : i + 1 });
    });
    bar.appendChild(el);
  });
}
$('#bookmarks-bar').addEventListener('contextmenu', e => { if (!e.target.closest('.bm')) bmMenu(e, null); });
$('#bookmarks-bar').addEventListener('dragover', e => { if (dragBm) e.preventDefault(); });
$('#bookmarks-bar').addEventListener('drop', e => { if (!dragBm || e.target.closest('.bm')) return; e.preventDefault(); act('bmMove', { id: dragBm, parent: 'bar' }); });

// ---------- find in page ----------
const findbar = $('#findbar'), findInput = $('#find-input');
function openFind() { findbar.hidden = false; findInput.focus(); findInput.select(); reportLayout(); if (findInput.value) doFind(true, false); }
function closeFind() { findbar.hidden = true; act('find', { text: '' }); reportLayout(); act('focusPage'); }
function doFind(forward = true, next = false) { act('find', { text: findInput.value, forward, next }); }
findInput.addEventListener('input', () => doFind(true, false));
findInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') doFind(!e.shiftKey, true);
  if (e.key === 'Escape') closeFind();
});
$('#find-next').onclick = () => doFind(true, true);
$('#find-prev').onclick = () => doFind(false, true);
$('#find-close').onclick = closeFind;
window.prism.on('findOpen', openFind);
window.prism.on('findNext', fwd => { if (findbar.hidden) openFind(); else doFind(fwd, true); });
window.prism.on('find', r => {
  const c = $('#find-count');
  if (!findInput.value) { c.textContent = ''; return; }
  c.textContent = r.matches ? `${r.active}/${r.matches}` : '0/0';
  c.classList.toggle('none', !r.matches);
});

// ---------- downloads button ----------
window.prism.on('downloads', d => {
  const b = $('#dl-btn');
  b.hidden = !d.recent.length;
  b.classList.toggle('active', d.active > 0);
  b.title = d.active ? `${d.active} download${d.active > 1 ? 's' : ''} in progress` : 'Downloads (Ctrl+J)';
});
window.prism.on('downloadStarted', () => { const b = $('#dl-btn'); b.hidden = false; b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); });

window.prism.on('overlay', kind => { $('#apps-btn').classList.toggle('on', kind === 'apps'); $('#profile-btn').classList.toggle('on', kind === 'profile'); });
// Profile button: avatar when signed in to Yathin AI, a person icon in guest mode.
const PERSON = 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z';
function showAccount(a) {
  const b = $('#profile-btn');
  b.classList.toggle('guest', !(a && a.signedIn));
  if (a && a.signedIn) {
    const letter = String(a.name || a.email || '?').trim()[0].toUpperCase();
    b.innerHTML = '';
    const av = document.createElement('span'); av.className = 'avatar'; av.textContent = letter;
    if (a.pic) { const img = document.createElement('img'); img.src = a.pic; img.alt = ''; img.referrerPolicy = 'no-referrer'; img.onerror = () => img.remove(); av.appendChild(img); }
    b.appendChild(av);
    b.title = `${a.name || ''} (${a.email}) · Yathin AI account`;
  } else {
    b.innerHTML = svg(PERSON);
    b.title = "Guest mode · Sign in to save wallpapers and settings";
  }
}
$('#profile-btn').onclick = e => { const r = e.currentTarget.getBoundingClientRect(); act('profile', { x: r.right }); };
window.prism.on('account', showAccount);
window.prism.invoke('account').then(showAccount).catch(() => showAccount(null));
window.prism.on('fullscreen', fs => document.body.classList.toggle('fullscreen', fs));

// ---------- state ----------
window.prism.on('state', s => {
  const bmChanged = JSON.stringify(s.bookmarks) !== JSON.stringify(state.bookmarks) || (s.settings.showBookmarksBar !== state.settings.showBookmarksBar);
  state = s;
  renderTabs();
  renderNav();
  if (bmChanged) renderBookmarks();
  reportLayout();
});

// ---------- Yathin AI sidebar ----------
const msgs = $('#sb-msgs'), q = $('#sb-q');
let convo = [], busy = null, reqSeq = 0;
function toggleSidebar(force) {
  const sb = $('#sidebar');
  const open = force !== undefined ? force : sb.hidden;
  sb.hidden = !open;
  $('#ai-btn').classList.toggle('on', open);
  reportLayout();
  if (open) setTimeout(() => q.focus(), 50);
}
$('#sb-close').onclick = () => toggleSidebar(false);
window.prism.on('aiToggle', () => toggleSidebar());
window.prism.on('aiOpen', o => { toggleSidebar(true); if (o && o.page) send('page'); });
window.prism.on('aiPrompt', o => { toggleSidebar(true); q.value = o.text; autosize(); q.focus(); });
$('#sb-new').onclick = () => {
  if (busy) window.prism.aiStop(busy.id);
  convo = [];
  msgs.innerHTML = '';
  msgs.insertAdjacentHTML('beforeend', '<div class="sb-welcome"><div class="sb-hero">' + svg(P.spark) + '</div><h3>New chat</h3><p>What would you like to know?</p></div>');
};

function esc(s) { return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function md(text) {
  const blocks = esc(text).split(/```/);
  return blocks.map((b, i) => {
    if (i % 2) return '<pre><code>' + b.replace(/^[a-z]*\n/, '') + '</code></pre>';
    const lines = b.split('\n');
    let html = '', list = false;
    for (let line of lines) {
      line = line.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/^#{1,6}\s*(.*)$/, '<b>$1</b>');
      const m = line.match(/^\s*([-*•]|\d+[.)])\s+(.*)/);
      if (m) { if (!list) { html += '<ul>'; list = true; } html += '<li>' + m[2] + '</li>'; continue; }
      if (list) { html += '</ul>'; list = false; }
      if (line.trim()) html += '<p>' + line + '</p>';
    }
    if (list) html += '</ul>';
    return html;
  }).join('');
}
function bubble(cls, html) {
  const w = msgs.querySelector('.sb-welcome');
  if (w) w.remove();
  const d = document.createElement('div');
  d.className = 'msg ' + cls;
  if (html !== undefined) d.innerHTML = html;
  msgs.appendChild(d);
  msgs.scrollTop = msgs.scrollHeight;
  return d;
}
function setBusy(b) {
  busy = b;
  const s = $('#sb-send');
  s.classList.toggle('stop', !!b);
  s.innerHTML = svg(b ? P.stop : P.send);
  s.title = b ? 'Stop' : 'Send';
  $('#sb-page').disabled = $('#sb-shot').disabled = !!b;
}
function send(kind = 'chat') {
  if (busy) return;
  const question = q.value.trim();
  if (kind === 'chat' && !question) return;
  const label = kind === 'page' ? (question || 'Summarize this page') : kind === 'vision' ? (question || 'Explain this screenshot') : question;
  const u = bubble('user');
  u.textContent = label;
  q.value = ''; autosize();
  const id = 'r' + (++reqSeq) + '-' + Date.now();
  const ai = bubble('ai', '<span class="typing"><i></i><i></i><i></i></span>');
  const rec = { id, kind, label, ai, text: '' };
  setBusy(rec);
  window.__smokeAi = { started: true };
  window.prism.aiSend({ id, kind, question, messages: convo.slice(-10) });
  convo.push({ role: 'user', content: label });
}
window.prism.on('ai:context', p => {
  if (!busy || p.id !== busy.id) return;
  const c = document.createElement('div');
  c.className = 'msg ctx';
  c.textContent = p.label;
  if (p.image) { const img = new Image(); img.src = p.image; c.prepend(img); }
  msgs.insertBefore(c, busy.ai);
});
window.prism.on('ai:delta', p => {
  if (!busy || p.id !== busy.id) return;
  busy.text += p.text;
  busy.ai.innerHTML = md(busy.text);
  msgs.scrollTop = msgs.scrollHeight;
});
window.prism.on('ai:done', p => {
  if (!busy || p.id !== busy.id) return;
  if (!busy.text) busy.ai.innerHTML = p.stopped ? '<p><i>Stopped.</i></p>' : '';
  if (busy.text) convo.push({ role: 'assistant', content: busy.text });
  window.__smokeAi = { done: true, ok: true, text: busy.text.slice(0, 300) };
  setBusy(null);
});
window.prism.on('ai:error', p => {
  if (!busy || p.id !== busy.id) return;
  busy.ai.remove();
  const e = bubble('err');
  e.textContent = p.code === 429 ? "You've reached today's free Yathin AI limit. It resets tomorrow, so come back then!" : p.message;
  convo.pop();
  window.__smokeAi = { done: true, ok: false, error: p.message, code: p.code };
  setBusy(null);
});
$('#sb-send').onclick = () => busy ? window.prism.aiStop(busy.id) : send('chat');
$('#sb-page').onclick = () => send('page');
$('#sb-shot').onclick = () => send('vision');
function autosize() { q.style.height = 'auto'; q.style.height = Math.min(140, q.scrollHeight) + 'px'; }
q.addEventListener('input', autosize);
q.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send('chat'); } });

// ---------- smoke test hooks ----------
window.prism.on('smoke', s => {
  if (s.action === 'aiAsk') { toggleSidebar(true); q.value = s.text; send('chat'); }
  if (s.action === 'aiClose') toggleSidebar(false);
});

reportLayout();

// ---------- update bar ----------
(() => {
  const bar = $('#updatebar');
  let dismissed = '';
  const show = st => {
    if (!st) return;
    const key = st.kind + ':' + st.version;
    if (st.kind === 'ready') {
      $('#upd-msg').textContent = `Update ready — Prism ${st.version || ''} is downloaded`;
      $('#upd-go').textContent = 'Restart';
      $('#upd-go').onclick = () => act('updateRestart');
    } else if (st.kind === 'available') {
      $('#upd-msg').textContent = `Update available — Prism ${st.version || ''}`;
      $('#upd-go').textContent = 'Download';
      $('#upd-go').onclick = () => act('updateOpen');
    } else { bar.hidden = true; return; }
    bar.hidden = dismissed === key;
    $('#upd-x').onclick = () => { dismissed = key; bar.hidden = true; };
  };
  window.prism.on('update', show);
  window.prism.invoke('updateStatus').then(show).catch(() => {});
})();
