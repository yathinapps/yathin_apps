/* Canvas timeline: ruler, tracks, clips with thumbnails / waveforms, playhead, beat markers.
   Drag to move (snaps to clips, playhead and beats), drag edges to trim, click the ruler to seek. */
import { S, track, end, srcTime, commit, place, trim, clipAt, changed, maxDur, gapAt } from './model.js?v=4';
import { MEDIA, thumb, peaksAt } from './media.js?v=4';
import { getFx } from './effects.js?v=4';

const HW = 132, RH = 26, ROWH = { video: 62, audio: 48, text: 34 }, CATC = { beat: '#facc15', style: '#a78bfa', motion: '#38bdf8', transition: '#f472b6', speed: '#fb923c', text: '#34d399' };
const STEPS = [.1, .25, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
export class Timeline {
  constructor(canvas, player, ui) {
    this.c = canvas; this.x = canvas.getContext('2d'); this.p = player; this.ui = ui; this.pps = 60; this.sx = 0; this.sy = 0; this.drag = null; this.need = true; this.hover = null; this.compact = false;
    const loop = () => { if (this.need) { this.need = false; try { this.draw(); this.ui.afterDraw && this.ui.afterDraw() } catch (e) { console.error(e) } } requestAnimationFrame(loop) }; requestAnimationFrame(loop);
    canvas.addEventListener('pointerdown', e => this.down(e)); window.addEventListener('pointermove', e => this.move(e)); window.addEventListener('pointerup', e => this.up(e)); window.addEventListener('pointercancel', e => this.up(e));
    canvas.addEventListener('wheel', e => this.wheel(e), { passive: false }); canvas.addEventListener('dblclick', e => this.dbl(e));
    canvas.addEventListener('dragover', e => { e.preventDefault(); this.dropHint = this.hit(e); this.redraw() }); canvas.addEventListener('dragleave', () => { this.dropHint = null; this.redraw() });
    canvas.addEventListener('drop', e => this.drop(e));
    canvas.addEventListener('pointermove', e => { if (!this.drag) { const h = this.hit(e); canvas.style.cursor = h.gapBtn ? 'pointer' : h.edge ? 'ew-resize' : h.clip ? 'grab' : h.ruler ? 'text' : 'default';
      const g = h.gapBtn || h.gap || null; if (!sameGap(g, this.hoverGap)) { this.hoverGap = g; this.redraw() } } });
    canvas.addEventListener('pointerleave', () => { if (this.hoverGap) { this.hoverGap = null; this.redraw() } });
    // right-click: a menu for the gap or clip under the pointer
    canvas.addEventListener('contextmenu', e => { const h = this.hit(e); if (h.gap || h.gapBtn || h.clip) { e.preventDefault(); if (h.clip && !S.sel.has(h.clip.id)) this.ui.select(h.clip); this.ui.context && this.ui.context(h, e) } });
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement); this.resize();
  }
  get hw() { return this.compact ? 64 : HW }
  redraw() { this.need = true }
  resize() { const r = this.c.parentElement.getBoundingClientRect(), d = window.devicePixelRatio || 1; this.W = r.width; this.H = r.height; this.c.width = Math.round(r.width * d); this.c.height = Math.round(r.height * d); this.c.style.width = r.width + 'px'; this.c.style.height = r.height + 'px'; this.dpr = d; this.compact = r.width < 600; this.redraw() }
  rows() { let y = RH - this.sy; return S.p.tracks.map(t => { const h = ROWH[t.kind] * (this.compact ? .8 : 1), r = { t, y, h }; y += h + 2; return r }) }
  tx(t) { return this.hw + (t - this.sx) * this.pps }
  xt(x) { return (x - this.hw) / this.pps + this.sx }
  zoom(f, at) { const t = at == null ? this.p.t : at, x = this.tx(t); this.pps = Math.max(.02, Math.min(400, this.pps * f)); this.sx = Math.max(0, t - (x - this.hw) / this.pps); this.redraw(); this.ui.onZoom && this.ui.onZoom(this.pps) }
  setPps(v) { const t = this.p.t, x = this.tx(t); this.pps = v; this.sx = Math.max(0, t - (x - this.hw) / this.pps); this.redraw() }
  fit() { const d = Math.max(5, ...S.p.clips.map(end)); this.pps = Math.max(.02, (this.W - this.hw - 30) / d); this.sx = 0; this.redraw(); this.ui.onZoom && this.ui.onZoom(this.pps) }
  follow() { const x = this.tx(this.p.t); if (x > this.W - 40 || x < this.hw) { this.sx = Math.max(0, this.p.t - (this.W - this.hw) * .15 / this.pps); this.redraw() } }
  hit(e) {
    const r = this.c.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, t = this.xt(x), out = { x, y, t };
    if (y < RH) { out.ruler = true; return out }
    for (const gb of this.gapBtns || []) if (x >= gb.x && x <= gb.x + gb.w && y >= gb.y && y <= gb.y + gb.h) { out.gapBtn = gb.gap; return out }
    if (x < this.hw) { out.head = true }
    for (const row of this.rows()) if (y >= row.y && y < row.y + row.h) { out.row = row; break }
    if (out.row && !out.head) {
      const cs = S.p.clips.filter(c => c.track === out.row.t.id);
      for (const c of cs.sort((a, b) => a.start - b.start)) { const x0 = this.tx(c.start), x1 = this.tx(end(c)); if (x >= x0 - 4 && x <= x1 + 4) { const ew = Math.min(8, (x1 - x0) / 4); if (x <= x0 + ew && x >= x0 - 4) { out.clip = c; out.edge = 'l' } else if (x >= x1 - ew && x <= x1 + 4) { out.clip = c; out.edge = 'r' } else if (x > x0 && x < x1) { out.clip = c; out.edge = null } if (out.clip && out.edge == null && y > out.row.y + out.row.h - 12) { const fe = this.fxHit(c, x); if (fe) out.fx = fe } if (out.clip) break } }
      if (!out.clip && !out.row.t.lock) out.gap = gapAt(out.row.t.id, t);
    }
    return out;
  }
  fxHit(c, x) { for (const e of c.fx || []) { const a = this.tx(c.start + (e.at || 0)), b = this.tx(c.start + (e.at || 0) + (e.d || .3)); if (x >= a - 3 && x <= Math.max(a + 6, b)) return e } return null }
  snaps(skip) {
    const pts = [0, this.p.t]; for (const c of S.p.clips) if (!skip || !skip.has(c.id)) pts.push(c.start, end(c)); for (const b of S.p.beats || []) pts.push(b); return pts;
  }
  snapT(t, skip, extra) { if (!S.snap) return t; const lim = 8 / this.pps; let best = t, bd = lim; for (const p of this.snaps(skip)) { for (const off of extra || [0]) { const d = Math.abs(t + off - p); if (d < bd) { bd = d; best = p - off } } } this.snapLine = best !== t ? best : null; return best }
  down(e) {
    if (e.button === 2) return; const h = this.hit(e);
    if (h.gapBtn) { e.preventDefault(); this.ui.deleteGap && this.ui.deleteGap(h.gapBtn); return }
    this.c.setPointerCapture && this.c.setPointerCapture(e.pointerId); this.selGap = null;
    if (h.ruler || (!h.row && !h.head)) { this.drag = { kind: 'scrub' }; this.p.seek(Math.max(0, h.t)); this.redraw(); return }
    if (h.head && h.row) { this.headClick(h); return }
    if (h.clip) {
      if (h.fx) { this.ui.select(h.clip, false, h.fx); this.redraw(); return }
      const add = e.shiftKey || e.ctrlKey || e.metaKey; if (!S.sel.has(h.clip.id) || add) this.ui.select(h.clip, add);
      if (h.edge) this.drag = { kind: 'trim', c: h.clip, side: h.edge, x0: h.x, orig: JSON.stringify(h.clip), origStart: h.clip.start };
      else this.drag = { kind: 'move', c: h.clip, x0: h.x, y0: h.y, t0: h.t, moved: false, orig: [...S.sel].map(id => S.p.clips.find(c => c.id === id)).filter(Boolean).map(c => ({ c, start: c.start, track: c.track })) };
      this.redraw(); return;
    }
    this.ui.select(null); if (h.gap) this.selGap = h.gap; this.drag = { kind: 'scrub' }; this.p.seek(Math.max(0, h.t)); this.redraw();
  }
  headClick(h) {
    const t = h.row.t, lx = h.x, iy = h.y - h.row.y; const icons = this.headIcons(h.row);
    for (const ic of icons) if (lx >= ic.x && lx <= ic.x + 22 && iy >= ic.y - 2 && iy <= ic.y + 20) { t[ic.k] = !t[ic.k]; commit(); this.p.dirty = true; this.p.sync(true); this.redraw(); return }
  }
  headIcons(row) { const k = row.t.kind, y = this.compact ? 4 : row.h / 2 - 2; const base = this.compact ? 4 : 64; const out = []; if (k !== 'audio') out.push({ k: 'hide', x: base, y, on: row.t.hide, ic: row.t.hide ? '🙈' : '👁' }); if (k !== 'text') out.push({ k: 'mute', x: base + 24, y, on: row.t.mute, ic: row.t.mute ? '🔇' : '🔊' }); out.push({ k: 'lock', x: base + (this.compact ? 0 : 48), y: this.compact ? y + 22 : y, on: row.t.lock, ic: row.t.lock ? '🔒' : '🔓' }); return out }
  move(e) {
    const d = this.drag; if (!d) return; const h = this.hit(e);
    if (d.kind === 'scrub') { this.p.seek(Math.max(0, this.snapT(h.t))); this.redraw(); return }
    if (track(d.c.track) && track(d.c.track).lock) return;
    if (d.kind === 'trim') {
      Object.assign(d.c, JSON.parse(d.orig)); let dt = (h.x - d.x0) / this.pps;
      const edgeT = d.side === 'l' ? d.c.start + dt : end(d.c) + dt, st = this.snapT(edgeT, new Set([d.c.id])); dt += st - edgeT;
      trim(d.c, d.side, dt, false); this.ui.inspect && this.ui.inspect(); this.p.dirty = true; this.p.sync(true); this.redraw(); return;
    }
    if (d.kind === 'move') {
      if (!d.moved && Math.abs(h.x - d.x0) < 4 && Math.abs(h.y - d.y0) < 4) return; d.moved = true;
      let dt = (h.x - d.x0) / this.pps; const skip = new Set(d.orig.map(o => o.c.id));
      const o0 = d.orig.find(o => o.c === d.c) || d.orig[0]; if (!o0) return; const st = this.snapT(o0.start + dt, skip, [0, o0.c.dur]); dt = st - o0.start;
      const minStart = Math.min(...d.orig.map(o => o.start)); if (minStart + dt < 0) dt = -minStart;
      for (const o of d.orig) o.c.start = o.start + dt;
      // move between tracks of the same kind (single clip)
      if (d.orig.length === 1 && h.row && h.row.t.kind === track(d.orig[0].track).kind && !h.row.t.lock) d.c.track = h.row.t.id;
      this.p.dirty = true; this.redraw();
    }
  }
  up(e) {
    const d = this.drag; if (!d) return; this.drag = null; this.snapLine = null;
    if (d.kind === 'trim') { commit(); this.ui.inspect && this.ui.inspect() }
    if (d.kind === 'move' && d.moved) { const list = d.orig.map(o => o.c).sort((a, b) => a.start - b.start); for (const c of list) place(c, c.track, c.start); commit() }
    this.p.sync(true); this.p.dirty = true; this.redraw();
  }
  wheel(e) {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) { const h = this.hit(e); this.zoom(Math.exp(-e.deltaY * .0025), h.t); return }
    if (e.shiftKey && !e.deltaX) { this.sy = Math.max(0, this.sy + e.deltaY); this.clampY(); this.redraw(); return }
    const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; this.sx = Math.max(0, this.sx + dx / this.pps); this.redraw();
  }
  clampY() { const total = this.rows().reduce((a, r) => a + r.h + 2, 0); this.sy = Math.max(0, Math.min(this.sy, Math.max(0, total + RH - this.H + 10))) }
  dbl(e) { const h = this.hit(e); if (h.clip && h.clip.text) this.ui.editText && this.ui.editText(h.clip) }
  drop(e) {
    e.preventDefault(); this.dropHint = null; const h = this.hit(e), dt = e.dataTransfer; const t = Math.max(0, this.snapT(h.t));
    const fx = dt.getData('text/edz-fx'), mid = dt.getData('text/edz-media');
    if (fx) { const c = h.clip || (h.row && clipAt(h.row.t.id, h.t)) || null; this.ui.dropFx(fx, c, h.t); return }
    if (mid) { this.ui.dropMedia(mid, t, h.row && h.row.t); return }
    if (dt.files && dt.files.length) this.ui.importFiles(dt, t, h.row && h.row.t);
  }
  // ───── drawing ─────
  draw() {
    const x = this.x, W = this.W, H = this.H, d = this.dpr, css = getComputedStyle(this.c), col = n => css.getPropertyValue(n).trim();
    const C = { bg: col('--tl-bg') || '#16161d', row: col('--tl-row') || '#1e1e27', line: col('--tl-line') || '#2c2c38', txt: col('--tl-txt') || '#d6d6e0', dim: col('--tl-dim') || '#8a8aa0', head: col('--tl-head') || '#191921', acc: '#ff3d71' };
    x.setTransform(d, 0, 0, d, 0, 0); x.fillStyle = C.bg; x.fillRect(0, 0, W, H);
    const rows = this.rows(), t0 = this.sx, t1 = this.xt(W);
    // rows
    for (const r of rows) { x.fillStyle = C.row; x.fillRect(this.hw, r.y, W - this.hw, r.h) }
    // beats
    x.strokeStyle = 'rgba(250,204,21,.18)'; x.lineWidth = 1; x.beginPath();
    for (const b of S.p.beats || []) if (b >= t0 && b <= t1) { const bx = Math.round(this.tx(b)) + .5; x.moveTo(bx, RH); x.lineTo(bx, H) } x.stroke();
    // clips
    x.save(); x.beginPath(); x.rect(this.hw, RH, W - this.hw, H - RH); x.clip();
    for (const r of rows) for (const c of S.p.clips) if (c.track === r.t.id && end(c) >= t0 && c.start <= t1) this.drawClip(c, r, C);
    this.gapBtns = [];
    for (const g of [this.selGap, this.hoverGap]) { if (!g || this.drag) continue; const r = rows.find(r => r.t.id === g.track); if (!r || !gapAt(g.track, (g.t0 + g.t1) / 2)) continue;
      const a = Math.max(this.hw, this.tx(g.t0)), b = Math.min(W, this.tx(g.t1)); if (b < a - 1) continue; const on = sameGap(g, this.selGap);
      x.fillStyle = on ? 'rgba(255,61,113,.22)' : 'rgba(255,61,113,.1)'; x.fillRect(a, r.y + 1, Math.max(2, b - a), r.h - 2);
      x.strokeStyle = 'rgba(255,61,113,.8)'; x.setLineDash([4, 3]); x.lineWidth = 1; x.strokeRect(a + .5, r.y + 1.5, Math.max(2, b - a) - 1, r.h - 3); x.setLineDash([]);
      // the button: a pill with a label when there's room, a small round ✕ otherwise
      const big = b - a >= 104, bw = big ? 96 : 22, bh = 22, bx = (a + b) / 2 - bw / 2, by = r.y + r.h / 2 - bh / 2;
      rr(x, bx, by, bw, bh, 11); x.fillStyle = '#ff3d71'; x.fill(); x.fillStyle = '#fff'; x.font = '600 11.5px system-ui, sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'center';
      x.fillText(big ? '🗑 Delete gap' : '✕', bx + bw / 2, by + bh / 2 + .5); x.textAlign = 'start';
      this.gapBtns.unshift({ x: bx, y: by, w: bw, h: bh, gap: g }); if (sameGap(this.selGap, this.hoverGap)) break;
    }
    if (this.snapLine != null) { const sx = Math.round(this.tx(this.snapLine)) + .5; x.strokeStyle = '#facc15'; x.setLineDash([4, 3]); x.beginPath(); x.moveTo(sx, RH); x.lineTo(sx, H); x.stroke(); x.setLineDash([]) }
    if (this.dropHint && this.dropHint.row) { const r = this.dropHint.row; x.strokeStyle = '#8b5cf6'; x.lineWidth = 2; x.strokeRect(this.hw + 1, r.y + 1, W - this.hw - 2, r.h - 2); const dx = this.tx(this.dropHint.t); x.beginPath(); x.moveTo(dx, r.y); x.lineTo(dx, r.y + r.h); x.stroke() }
    x.restore();
    // ruler
    x.fillStyle = C.head; x.fillRect(0, 0, W, RH); x.fillStyle = C.dim; x.font = '11px system-ui, sans-serif'; x.textBaseline = 'middle';
    let step = STEPS.find(s => s * this.pps >= 70) || 3600; const sub = step / 5;
    x.strokeStyle = C.line; x.beginPath();
    for (let t = Math.floor(t0 / sub) * sub; t <= t1; t += sub) { const px = Math.round(this.tx(t)) + .5; if (px < this.hw) continue; const major = Math.abs(t / step - Math.round(t / step)) < 1e-6; x.moveTo(px, major ? 8 : 17); x.lineTo(px, RH); if (major) x.fillText(lab(t, step), px + 3, 9) } x.stroke();
    for (const b of S.p.beats || []) if (b >= t0 && b <= t1) { const bx = this.tx(b); x.fillStyle = '#facc15'; x.beginPath(); x.moveTo(bx - 3, RH - 6); x.lineTo(bx + 3, RH - 6); x.lineTo(bx, RH - 1); x.fill() }
    // headers
    x.fillStyle = C.head; x.fillRect(0, RH, this.hw, H - RH);
    for (const r of rows) {
      if (r.y + r.h < RH || r.y > H) continue; x.save(); x.beginPath(); x.rect(0, Math.max(RH, r.y), this.hw, r.h); x.clip();
      x.fillStyle = C.row; x.fillRect(0, r.y, this.hw - 2, r.h); x.fillStyle = r.t.kind === 'video' ? '#6366f1' : r.t.kind === 'audio' ? '#14b8a6' : '#f59e0b'; x.fillRect(0, r.y, 3, r.h);
      x.fillStyle = C.txt; x.font = '600 12px system-ui, sans-serif'; if (!this.compact) x.fillText(r.t.name, 10, r.y + 14);
      x.font = '14px system-ui, "Segoe UI Emoji", sans-serif'; for (const ic of this.headIcons(r)) { x.globalAlpha = ic.on ? 1 : .55; x.fillText(ic.ic, ic.x, r.y + ic.y + 9) } x.globalAlpha = 1; x.restore();
    }
    x.fillStyle = C.head; x.fillRect(0, 0, this.hw, RH); x.fillStyle = C.dim; x.font = '600 11px system-ui, sans-serif'; x.fillText(fmt(this.p.t), 8, RH / 2);
    // playhead
    const px = this.tx(this.p.t); if (px >= this.hw - 1) { x.strokeStyle = C.acc; x.lineWidth = 2; x.beginPath(); x.moveTo(px, 0); x.lineTo(px, H); x.stroke(); x.fillStyle = C.acc; x.beginPath(); x.moveTo(px - 6, 0); x.lineTo(px + 6, 0); x.lineTo(px + 6, 8); x.lineTo(px, 14); x.lineTo(px - 6, 8); x.fill() }
  }
  drawClip(c, r, C) {
    const x = this.x, m = c.media ? MEDIA.get(c.media) : null, x0 = this.tx(c.start), x1 = this.tx(end(c)), y = r.y + 1, h = r.h - 2, w = Math.max(2, x1 - x0), sel = S.sel.has(c.id);
    const base = c.text ? '#b45309' : !m ? '#4b4b5a' : m.kind === 'audio' ? '#0f766e' : m.kind === 'image' ? '#6d28d9' : '#3730a3';
    x.save(); rr(x, x0, y, w, h, 6); x.fillStyle = base; x.fill(); x.clip();
    const vx0 = Math.max(x0, this.hw), vx1 = Math.min(x1, this.W);
    if (m && (m.kind === 'video' || m.kind === 'image') && m.hasVideo && h > 30) {
      const tw = Math.round((h - 12) * 16 / 9), th = h - 12, step = Math.max(.25, niceStep(tw / this.pps * (c.speed || 1)));
      for (let tx = x0 + Math.floor((vx0 - x0) / tw) * tw; tx < vx1; tx += tw) { const lt = (tx - x0 + tw / 2) / this.pps, st = srcTime(c, Math.min(lt, c.dur)); const b = thumb(m, st, step, () => this.redraw()); if (b) { try { x.drawImage(b, tx, y + 12, tw, th) } catch (e) { } } }
    }
    if (m && m.hasAudio && (m.kind === 'audio' || h > 30)) {
      const pk = peaksAt(m, srcTime(c, Math.max(0, (vx0 - x0) / this.pps)), srcTime(c, Math.min(c.dur, (vx1 - x0) / this.pps)) + .1, () => this.redraw());
      if (pk) { const mid = m.kind === 'audio' ? y + 12 + (h - 12) / 2 : y + h - 10, amp = m.kind === 'audio' ? (h - 16) / 2 : 9, vol = Math.min(3, c.vol == null ? 1 : c.vol);
        x.fillStyle = m.kind === 'audio' ? 'rgba(153,246,228,.85)' : 'rgba(153,246,228,.55)'; x.beginPath();
        for (let px = Math.floor(vx0); px < vx1; px += 2) { const v = pk.get(srcTime(c, (px - x0) / this.pps)); if (v < 0) continue; const a = Math.min(1, v * vol) * amp; x.rect(px, mid - a, 1.4, Math.max(1, a * 2)) } x.fill() }
    }
    if (c.text) { x.fillStyle = '#fff7ed'; x.font = '600 12px system-ui, sans-serif'; x.textBaseline = 'middle'; x.fillText('T  ' + c.text.content.replace(/\n/g, ' '), Math.max(x0, this.hw) + 6, y + h / 2) }
    else { x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(x0, y, w, 13); x.fillStyle = '#fff'; x.font = '600 10.5px system-ui, sans-serif'; x.textBaseline = 'middle';
      let label = c.name || (m && m.name) || 'clip'; if (c.vol != null && Math.abs(c.vol - 1) > .001) label += '  🔊' + Math.round(c.vol * 100) + '%'; if (c.ramp) label += '  🏎'; if ((c.speed || 1) !== 1) label += '  ' + c.speed + '×'; if (c.media && !m) label = 'offline · ' + label;
      x.fillText(label, Math.max(x0, this.hw) + 5, y + 7) }
    // effects strip
    for (const e of c.fx || []) { const d = getFx(e.type); if (!d) continue; const a = this.tx(c.start + (e.at || 0)), b = this.tx(c.start + (e.at || 0) + (e.d || .3)); x.fillStyle = CATC[d.cat] || '#fff'; x.globalAlpha = this.ui.selFx === e.id ? 1 : .85; x.fillRect(a, y + h - 6, Math.max(3, b - a), 5); x.globalAlpha = 1 }
    if (c.tr) { x.fillStyle = CATC.transition; x.beginPath(); x.moveTo(x0, y + h / 2 - 7); x.lineTo(x0 + 8, y + h / 2); x.lineTo(x0, y + h / 2 + 7); x.fill() }
    if (c.fadeIn > 0) { x.strokeStyle = 'rgba(255,255,255,.7)'; x.beginPath(); x.moveTo(x0, y + h); x.lineTo(x0 + c.fadeIn * this.pps, y + 13); x.stroke() }
    if (c.fadeOut > 0) { x.strokeStyle = 'rgba(255,255,255,.7)'; x.beginPath(); x.moveTo(x1, y + h); x.lineTo(x1 - c.fadeOut * this.pps, y + 13); x.stroke() }
    x.restore();
    rr(x, x0 + .5, y + .5, w - 1, h - 1, 6); x.lineWidth = sel ? 2 : 1; x.strokeStyle = sel ? '#ffffff' : 'rgba(255,255,255,.18)'; x.stroke();
    if (sel && w > 16) { x.fillStyle = '#fff'; rr(x, x0 + 1, y + h / 2 - 9, 4, 18, 2); x.fill(); rr(x, x1 - 5, y + h / 2 - 9, 4, 18, 2); x.fill() }
  }
}
function rr(x, a, b, w, h, r) { r = Math.min(r, w / 2, h / 2); x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath() }
function niceStep(s) { for (const v of [.25, .5, 1, 2, 5, 10, 20, 30, 60, 120, 300, 600]) if (v >= s) return v; return 1200 }
function lab(t, step) { const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; const ss = step < 1 ? s.toFixed(step < .5 ? 2 : 1) : String(Math.round(s)); return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + (s < 10 ? '0' : '') + ss }
function fmt(t) { const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + s.toFixed(2).padStart(5, '0') }

function sameGap(a, b) { return a === b || (!!a && !!b && a.track === b.track && Math.abs(a.t0 - b.t0) < 1e-6 && Math.abs(a.t1 - b.t1) < 1e-6) }
