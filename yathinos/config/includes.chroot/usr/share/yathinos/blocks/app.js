/* Yathin Blocks: drag blocks, press Run, watch the sprite. Works fully offline.
 * Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
 *
 * Saving: inside the Yathin Blocks window (WebKitGTK) files go to ~/Code/Blocks through the
 * "yathin" message handler. Opened in a plain browser, it falls back to browser storage + download.
 */
'use strict';

const JS = javascript.javascriptGenerator;
const PY = python.pythonGenerator;
const JSO = javascript.Order;
const PYO = python.Order;

// ------------------------------------------------------------------ blocks
const COLOURS = [['purple', '#6750a4'], ['blue', '#3584e4'], ['green', '#2e9e4f'], ['orange', '#ff8c1a'],
                 ['red', '#d93025'], ['pink', '#e05297'], ['yellow', '#f2c200'], ['teal', '#1f8a9e']];
const MOTION = '#4c97ff', LOOKS = '#9966ff', EVENTS = '#ffbf00', SENSE = '#5cb1d6';

Blockly.defineBlocksWithJsonArray([
  { type: 'sprite_start', message0: 'when ▶ Run is pressed', nextStatement: null, colour: EVENTS,
    hat: 'cap', tooltip: 'Your program starts here' },
  { type: 'sprite_move', message0: 'move %1 steps', args0: [{ type: 'input_value', name: 'STEPS', check: 'Number' }],
    previousStatement: null, nextStatement: null, colour: MOTION, inputsInline: true, tooltip: 'Walk forward' },
  { type: 'sprite_turn', message0: 'turn %1 %2 degrees',
    args0: [{ type: 'field_dropdown', name: 'DIR', options: [['↻ right', 'RIGHT'], ['↺ left', 'LEFT']] },
            { type: 'input_value', name: 'DEG', check: 'Number' }],
    previousStatement: null, nextStatement: null, colour: MOTION, inputsInline: true },
  { type: 'sprite_goto', message0: 'go to x %1 y %2',
    args0: [{ type: 'input_value', name: 'X', check: 'Number' }, { type: 'input_value', name: 'Y', check: 'Number' }],
    previousStatement: null, nextStatement: null, colour: MOTION, inputsInline: true },
  { type: 'sprite_bounce', message0: 'if on edge, bounce', previousStatement: null, nextStatement: null, colour: MOTION },
  { type: 'sprite_x', message0: 'x position', output: 'Number', colour: MOTION },
  { type: 'sprite_y', message0: 'y position', output: 'Number', colour: MOTION },
  { type: 'sprite_say', message0: 'say %1 for %2 seconds',
    args0: [{ type: 'input_value', name: 'TEXT' }, { type: 'input_value', name: 'SECS', check: 'Number' }],
    previousStatement: null, nextStatement: null, colour: LOOKS, inputsInline: true },
  { type: 'sprite_color', message0: 'change color to %1',
    args0: [{ type: 'field_dropdown', name: 'COLOR', options: COLOURS.map(c => [c[0], c[0]]) }],
    previousStatement: null, nextStatement: null, colour: LOOKS },
  { type: 'sprite_next_color', message0: 'next color', previousStatement: null, nextStatement: null, colour: LOOKS },
  { type: 'sprite_pen', message0: 'pen %1', args0: [{ type: 'field_dropdown', name: 'PEN', options: [['down ✏️', 'DOWN'], ['up', 'UP']] }],
    previousStatement: null, nextStatement: null, colour: LOOKS },
  { type: 'sprite_wait', message0: 'wait %1 seconds', args0: [{ type: 'input_value', name: 'SECS', check: 'Number' }],
    previousStatement: null, nextStatement: null, colour: EVENTS, inputsInline: true },
  { type: 'sprite_touching_edge', message0: 'touching edge?', output: 'Boolean', colour: SENSE },
]);

// JavaScript (what actually runs). Every sprite call is awaited so it animates and can be stopped.
const num = (b, g, n, d) => g.valueToCode(b, n, JSO.NONE) || d;
JS.forBlock.sprite_start = () => '';
JS.forBlock.sprite_move = (b, g) => `await api.move(${num(b, g, 'STEPS', '10')});\n`;
JS.forBlock.sprite_turn = (b, g) => `await api.turn(${b.getFieldValue('DIR') === 'LEFT' ? '-' : ''}(${num(b, g, 'DEG', '15')}));\n`;
JS.forBlock.sprite_goto = (b, g) => `await api.goto(${num(b, g, 'X', '0')}, ${num(b, g, 'Y', '0')});\n`;
JS.forBlock.sprite_bounce = () => 'await api.bounce();\n';
JS.forBlock.sprite_x = () => ['api.x()', JSO.FUNCTION_CALL];
JS.forBlock.sprite_y = () => ['api.y()', JSO.FUNCTION_CALL];
JS.forBlock.sprite_say = (b, g) => `await api.say(${g.valueToCode(b, 'TEXT', JSO.NONE) || "''"}, ${num(b, g, 'SECS', '2')});\n`;
JS.forBlock.sprite_color = b => `await api.color(${JSON.stringify(b.getFieldValue('COLOR'))});\n`;
JS.forBlock.sprite_next_color = () => 'await api.nextColor();\n';
JS.forBlock.sprite_pen = b => `api.pen(${b.getFieldValue('PEN') === 'DOWN'});\n`;
JS.forBlock.sprite_wait = (b, g) => `await api.wait(${num(b, g, 'SECS', '1')});\n`;
JS.forBlock.sprite_touching_edge = () => ['api.touchingEdge()', JSO.FUNCTION_CALL];
JS.INFINITE_LOOP_TRAP = 'await api.tick();\n';     // forever/while loops still animate and stop

// Python (to read and learn from; "Show Python")
const pnum = (b, g, n, d) => g.valueToCode(b, n, PYO.NONE) || d;
PY.forBlock.sprite_start = () => '';
PY.forBlock.sprite_move = (b, g) => `sprite.move(${pnum(b, g, 'STEPS', '10')})\n`;
PY.forBlock.sprite_turn = (b, g) => `sprite.turn_${b.getFieldValue('DIR') === 'LEFT' ? 'left' : 'right'}(${pnum(b, g, 'DEG', '15')})\n`;
PY.forBlock.sprite_goto = (b, g) => `sprite.go_to(${pnum(b, g, 'X', '0')}, ${pnum(b, g, 'Y', '0')})\n`;
PY.forBlock.sprite_bounce = () => 'sprite.bounce_on_edge()\n';
PY.forBlock.sprite_x = () => ['sprite.x', PYO.MEMBER];
PY.forBlock.sprite_y = () => ['sprite.y', PYO.MEMBER];
PY.forBlock.sprite_say = (b, g) => `sprite.say(${g.valueToCode(b, 'TEXT', PYO.NONE) || "''"}, ${pnum(b, g, 'SECS', '2')})\n`;
PY.forBlock.sprite_color = b => `sprite.color = ${JSON.stringify(b.getFieldValue('COLOR')).replace(/"/g, "'")}\n`;
PY.forBlock.sprite_next_color = () => 'sprite.next_color()\n';
PY.forBlock.sprite_pen = b => `sprite.pen_${b.getFieldValue('PEN') === 'DOWN' ? 'down' : 'up'}()\n`;
PY.forBlock.sprite_wait = (b, g) => `time.sleep(${pnum(b, g, 'SECS', '1')})\n`;
PY.forBlock.sprite_touching_edge = () => ['sprite.touching_edge()', PYO.FUNCTION_CALL];

const N = v => ({ shadow: { type: 'math_number', fields: { NUM: v } } });
const T = v => ({ shadow: { type: 'text', fields: { TEXT: v } } });
const TOOLBOX = {
  kind: 'categoryToolbox',
  contents: [
    { kind: 'category', name: 'Events', colour: EVENTS, contents: [
      { kind: 'block', type: 'sprite_start' },
      { kind: 'block', type: 'sprite_wait', inputs: { SECS: N(1) } }] },
    { kind: 'category', name: 'Motion', colour: MOTION, contents: [
      { kind: 'block', type: 'sprite_move', inputs: { STEPS: N(20) } },
      { kind: 'block', type: 'sprite_turn', inputs: { DEG: N(90) } },
      { kind: 'block', type: 'sprite_turn', fields: { DIR: 'LEFT' }, inputs: { DEG: N(90) } },
      { kind: 'block', type: 'sprite_goto', inputs: { X: N(0), Y: N(0) } },
      { kind: 'block', type: 'sprite_bounce' },
      { kind: 'block', type: 'sprite_x' }, { kind: 'block', type: 'sprite_y' }] },
    { kind: 'category', name: 'Looks', colour: LOOKS, contents: [
      { kind: 'block', type: 'sprite_say', inputs: { TEXT: T('Hello!'), SECS: N(2) } },
      { kind: 'block', type: 'sprite_color' },
      { kind: 'block', type: 'sprite_next_color' },
      { kind: 'block', type: 'sprite_pen' }] },
    { kind: 'category', name: 'Loops', colour: '#ffab19', contents: [
      { kind: 'block', type: 'controls_repeat_ext', inputs: { TIMES: N(10) } },
      { kind: 'block', type: 'controls_whileUntil' }] },
    { kind: 'category', name: 'If / else', colour: '#ff8c1a', contents: [
      { kind: 'block', type: 'controls_if' },
      { kind: 'block', type: 'controls_if', extraState: { hasElse: true } },
      { kind: 'block', type: 'sprite_touching_edge' },
      { kind: 'block', type: 'logic_compare' }, { kind: 'block', type: 'logic_operation' },
      { kind: 'block', type: 'logic_negate' }, { kind: 'block', type: 'logic_boolean' }] },
    { kind: 'category', name: 'Numbers', colour: '#59c059', contents: [
      { kind: 'block', type: 'math_number' }, { kind: 'block', type: 'math_arithmetic' },
      { kind: 'block', type: 'math_random_int', inputs: { FROM: N(1), TO: N(10) } },
      { kind: 'block', type: 'text' }, { kind: 'block', type: 'text_join' }] },
    { kind: 'category', name: 'Variables', colour: '#ff8c1a', custom: 'VARIABLE' },
  ],
};

// starter program: say hi, draw a coloured square, then if/else
const chain = (...bs) => { for (let i = bs.length - 2; i >= 0; i--) bs[i].next = { block: bs[i + 1] }; return bs[0]; };
const STARTER = {
  blocks: { languageVersion: 0, blocks: [Object.assign(chain(
    { type: 'sprite_start' },
    { type: 'sprite_say', inputs: { TEXT: T('Hi! I am Yathi.'), SECS: N(1.5) } },
    { type: 'sprite_pen', fields: { PEN: 'DOWN' } },
    { type: 'controls_repeat_ext', inputs: { TIMES: N(4), DO: { block: chain(
      { type: 'sprite_move', inputs: { STEPS: N(100) } },
      { type: 'sprite_turn', inputs: { DEG: N(90) } },
      { type: 'sprite_next_color' }) } } },
    { type: 'controls_if', extraState: { hasElse: true }, inputs: {
      IF0: { block: { type: 'sprite_touching_edge' } },
      DO0: { block: { type: 'sprite_say', inputs: { TEXT: T('Ouch, the edge!'), SECS: N(1) } } },
      ELSE: { block: { type: 'sprite_say', inputs: { TEXT: T('I drew a square!'), SECS: N(3) } } } } }),
    { x: 40, y: 40 })] },
};

// ------------------------------------------------------------------ workspace
const ws = Blockly.inject('blockly', {
  toolbox: TOOLBOX, trashcan: true, renderer: 'zelos', theme: Blockly.Themes.Zelos || undefined,
  media: 'blockly/media/', sounds: false,
  zoom: { controls: true, wheel: true, startScale: 0.9, maxScale: 2, minScale: 0.4 },
  grid: { spacing: 24, length: 2, colour: '#e7e0ec', snap: true },
  move: { scrollbars: true, drag: true, wheel: false },
});

const $ = id => document.getElementById(id);
let currentName = '';

function loadState(state) {
  ws.clear();
  Blockly.serialization.workspaces.load(state, ws);
  ws.scrollCenter();
}

function pythonText() {
  const body = PY.workspaceToCode(ws).trim();
  return '# Yathin Blocks program as Python\nfrom yathin_blocks import sprite\nimport time\n\n' + (body || '# (no blocks yet)') + '\n';
}

function refreshPython() {
  if ($('showpy').checked) $('python').textContent = pythonText();
}

ws.addChangeListener(e => {
  if (!e.isUiEvent) {
    refreshPython();
    try { localStorage.setItem('yathin-blocks-autosave', JSON.stringify(Blockly.serialization.workspaces.save(ws))); } catch (_) {}
  }
});

// ------------------------------------------------------------------ stage
const cv = $('stage'), ctx = cv.getContext('2d');
const W = cv.width, H = cv.height;
const trail = document.createElement('canvas'); trail.width = W; trail.height = H;
const tctx = trail.getContext('2d');
const sprite = {};
function resetSprite() {
  Object.assign(sprite, { x: 0, y: 0, dir: 90, colour: 0, bubble: '', pen: false });
  tctx.clearRect(0, 0, W, H);
}
resetSprite();
const R = 26;
function colourHex() { return COLOURS[sprite.colour][1]; }

function draw() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#f1ecf6'; ctx.lineWidth = 1;
  for (let gx = 0; gx <= W; gx += 40) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
  for (let gy = 0; gy <= H; gy += 40) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
  ctx.drawImage(trail, 0, 0);
  const cx = W / 2 + sprite.x, cy = H / 2 - sprite.y;
  const a = (sprite.dir - 90) * Math.PI / 180;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
  // body
  ctx.fillStyle = colourHex();
  ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
  // nose (shows which way it faces)
  ctx.beginPath(); ctx.moveTo(R + 12, 0); ctx.lineTo(R - 4, -10); ctx.lineTo(R - 4, 10); ctx.closePath(); ctx.fill();
  // eyes
  for (const ey of [-9, 9]) {
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(8, ey, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1d1b20'; ctx.beginPath(); ctx.arc(11, ey, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  if (sprite.bubble) {
    ctx.font = 'bold 16px Roboto, sans-serif';
    const tw = Math.min(260, ctx.measureText(sprite.bubble).width) + 24;
    let bx = cx + 18, by = cy - R - 52;
    bx = Math.max(4, Math.min(W - tw - 4, bx)); by = Math.max(4, by);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#cac4d0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, tw, 36, 14) : ctx.rect(bx, by, tw, 36);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#1d1b20'; ctx.textBaseline = 'middle';
    ctx.fillText(sprite.bubble, bx + 12, by + 18, 260);
  }
  $('info').textContent = `x: ${Math.round(sprite.x)} · y: ${Math.round(sprite.y)} · direction: ${Math.round(sprite.dir)}`;
}

// ------------------------------------------------------------------ runtime
class Stopped extends Error {}
let runId = 0, running = false;
const sleep = ms => new Promise(r => setTimeout(r, ms));
function makeApi(id) {
  const alive = () => { if (id !== runId) throw new Stopped(); };
  const frame = async () => { draw(); await sleep(16); alive(); };
  const n = v => (typeof v === 'number' && isFinite(v)) ? v : (parseFloat(v) || 0);
  const lineTo = (x0, y0, x1, y1) => {
    if (!sprite.pen) return;
    tctx.strokeStyle = colourHex(); tctx.lineWidth = 4; tctx.lineCap = 'round';
    tctx.beginPath(); tctx.moveTo(W / 2 + x0, H / 2 - y0); tctx.lineTo(W / 2 + x1, H / 2 - y1); tctx.stroke();
  };
  const glideTo = async (tx, ty) => {
    tx = Math.max(-W / 2, Math.min(W / 2, tx)); ty = Math.max(-H / 2, Math.min(H / 2, ty));
    const sx = sprite.x, sy = sprite.y, steps = Math.max(1, Math.min(30, Math.round(Math.hypot(tx - sx, ty - sy) / 6)));
    for (let i = 1; i <= steps; i++) {
      const px = sprite.x, py = sprite.y;
      sprite.x = sx + (tx - sx) * i / steps; sprite.y = sy + (ty - sy) * i / steps;
      lineTo(px, py, sprite.x, sprite.y);
      await frame();
    }
  };
  return {
    async move(s) { alive(); const a = (sprite.dir - 90) * Math.PI / 180; s = n(s);
      await glideTo(sprite.x + Math.cos(a) * s, sprite.y - Math.sin(a) * s); },
    async turn(d) { alive(); d = n(d); const steps = Math.max(1, Math.min(12, Math.round(Math.abs(d) / 15)));
      for (let i = 0; i < steps; i++) { sprite.dir = (sprite.dir + d / steps + 360) % 360; await frame(); } },
    async goto(x, y) { alive(); await glideTo(n(x), n(y)); },
    async bounce() { alive();
      if (Math.abs(sprite.x) >= W / 2 - R) sprite.dir = (360 - sprite.dir) % 360;
      if (Math.abs(sprite.y) >= H / 2 - R) sprite.dir = (540 - sprite.dir) % 360;
      sprite.x = Math.max(-W / 2 + R, Math.min(W / 2 - R, sprite.x));
      sprite.y = Math.max(-H / 2 + R, Math.min(H / 2 - R, sprite.y));
      await frame(); },
    x: () => Math.round(sprite.x), y: () => Math.round(sprite.y),
    touchingEdge: () => Math.abs(sprite.x) >= W / 2 - R || Math.abs(sprite.y) >= H / 2 - R,
    async say(t, secs) { alive(); sprite.bubble = String(t); draw();
      await this.wait(secs); sprite.bubble = ''; draw(); },
    async color(name) { alive(); const i = COLOURS.findIndex(c => c[0] === name); if (i >= 0) sprite.colour = i; await frame(); },
    async nextColor() { alive(); sprite.colour = (sprite.colour + 1) % COLOURS.length; await frame(); },
    pen(down) { sprite.pen = !!down; },
    async wait(secs) { const end = Date.now() + Math.max(0, n(secs)) * 1000;
      while (Date.now() < end) { await sleep(Math.min(50, end - Date.now())); alive(); } },
    async tick() { await frame(); },
  };
}

function status(text, err) {
  $('status').textContent = text;
  $('status').classList.toggle('err', !!err);
}

async function run() {
  stop(true);
  const id = ++runId;
  resetSprite(); draw();
  const starts = ws.getTopBlocks(true).filter(b => b.type === 'sprite_start');
  JS.init(ws);
  let code;
  if (starts.length) {
    code = starts.map(b => JS.blockToCode(b)).map(c => Array.isArray(c) ? c[0] : c).join('\n');
  } else {
    code = ws.getTopBlocks(true).filter(b => !b.outputConnection)
      .map(b => JS.blockToCode(b)).map(c => Array.isArray(c) ? c[0] : c).join('\n');
  }
  code = JS.finish(code);
  if (!code.trim()) { status('Add some blocks first. Start with “when ▶ Run is pressed”.'); return; }
  running = true;
  status('Running… press ■ Stop to stop.');
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  try {
    await new AsyncFunction('api', code)(makeApi(id));
    if (id === runId) status('Done! Change the blocks and press ▶ Run again.');
  } catch (e) {
    if (e instanceof Stopped) return;
    status('Oops: ' + e.message, true);
  } finally {
    if (id === runId) { running = false; draw(); }
  }
}

function stop(quiet) {
  runId++;
  running = false;
  sprite.bubble = ''; draw();
  if (!quiet) status('Stopped.');
}

// ------------------------------------------------------------------ files
const bridge = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.yathin;
const pending = {};
let seq = 0;
window.yathinReply = (id, result) => { const p = pending[id]; delete pending[id]; if (p) p(result); };
function call(cmd, args) {
  return new Promise(resolve => {
    const id = ++seq; pending[id] = resolve;
    bridge.postMessage(JSON.stringify(Object.assign({ id, cmd }, args || {})));
  });
}
const LS = 'yathin-blocks-files';
const lsFiles = () => { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch (_) { return {}; } };

async function saveAs(name) {
  const data = JSON.stringify({ app: 'Yathin Blocks', version: 1, workspace: Blockly.serialization.workspaces.save(ws) }, null, 1);
  if (bridge) {
    const r = await call('save', { name, data });
    if (r && r.ok) { currentName = r.name; status('Saved to ' + r.path); } else status('Could not save: ' + ((r && r.error) || 'unknown'), true);
  } else {
    const f = lsFiles(); f[name] = data; localStorage.setItem(LS, JSON.stringify(f));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    a.download = name + '.json'; a.click();
    currentName = name; status('Saved “' + name + '”.');
  }
}

async function listFiles() {
  if (bridge) { const r = await call('list'); return (r && r.files) || []; }
  return Object.keys(lsFiles()).sort();
}

async function openFile(name) {
  let data;
  if (bridge) {
    const r = await call('open', { name });
    if (!r || !r.ok) { status('Could not open: ' + ((r && r.error) || 'unknown'), true); return; }
    data = r.data;
  } else data = lsFiles()[name];
  openData(data, name);
}

function openData(data, name) {
  try {
    const j = JSON.parse(data);
    stop(true); loadState(j.workspace || j); resetSprite(); draw();
    currentName = name; status('Opened “' + name + '”.');
  } catch (e) { status('That file is not a Yathin Blocks project.', true); }
}

// ------------------------------------------------------------------ dialogs
function dialog(title, body, onOk, okLabel) {
  $('dlg-title').textContent = title;
  const b = $('dlg-body'); b.innerHTML = ''; b.appendChild(body);
  $('dlg-ok').textContent = okLabel || 'OK';
  $('dlg-ok').hidden = !onOk;
  $('dialog').hidden = false;
  $('dlg-ok').onclick = () => { if (onOk() !== false) $('dialog').hidden = true; };
  $('dlg-cancel').onclick = () => { $('dialog').hidden = true; };
  const inp = b.querySelector('input'); if (inp) setTimeout(() => inp.focus(), 30);
}

$('save').onclick = () => {
  const inp = document.createElement('input'); inp.type = 'text'; inp.value = currentName || 'my-program';
  inp.onkeydown = e => { if (e.key === 'Enter') $('dlg-ok').click(); };
  const box = document.createElement('div'); box.appendChild(inp);
  const hint = document.createElement('p'); hint.textContent = bridge ? 'Saved in your Code/Blocks folder.' : 'Saved in this browser and downloaded.';
  box.appendChild(hint);
  dialog('Save your program', box, () => {
    const name = inp.value.trim().replace(/[^\w\- ]+/g, '').slice(0, 60);
    if (!name) return false;
    saveAs(name);
  }, 'Save');
};

$('open').onclick = async () => {
  const files = await listFiles();
  const box = document.createElement('div'); box.className = 'files';
  if (!files.length) box.textContent = 'No saved programs yet.';
  for (const f of files) {
    const b = document.createElement('button'); b.textContent = '▦ ' + f;
    b.onclick = () => { $('dialog').hidden = true; openFile(f); };
    box.appendChild(b);
  }
  if (!bridge) {
    const b = document.createElement('button'); b.textContent = '📂 Open a file from this computer…';
    b.onclick = () => { $('dialog').hidden = true; $('file').click(); };
    box.appendChild(b);
  }
  dialog('Open a program', box, null);
};
$('file').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  f.text().then(t => openData(t, f.name.replace(/\.json$/, '')));
  e.target.value = '';
};

$('new').onclick = () => { stop(true); loadState(STARTER); resetSprite(); draw(); currentName = ''; status('New program. Press ▶ Run to try it.'); };
$('run').onclick = run;
$('stop').onclick = () => stop(false);
$('showpy').onchange = () => { $('python').hidden = !$('showpy').checked; refreshPython(); };
document.addEventListener('keydown', e => {
  if (e.key === 'F5') { e.preventDefault(); run(); }
  if (e.key === 'Escape') { if (!$('dialog').hidden) $('dialog').hidden = true; else stop(false); }
  if (e.ctrlKey && e.key === 's') { e.preventDefault(); $('save').click(); }
  if (e.ctrlKey && e.key === 'o') { e.preventDefault(); $('open').click(); }
});

// ------------------------------------------------------------------ start
(function start() {
  let state = null;
  try { state = JSON.parse(localStorage.getItem('yathin-blocks-autosave') || 'null'); } catch (_) {}
  try { loadState(state && state.blocks ? state : STARTER); } catch (_) { loadState(STARTER); }
  draw();
  const q = new URLSearchParams(location.search);
  if (q.has('python')) { $('showpy').checked = true; $('showpy').onchange(); }
  if (q.has('demo')) { loadState(STARTER); setTimeout(run, 400); }
  if (q.has('selftest') && bridge) {          // tests: save + list through the window's file bridge
    saveAs('selftest').then(listFiles).then(f => status('selftest files: ' + f.join(', ')));
  }
  window.yathinBlocks = { run, stop, pythonText };   // used by tests
})();
