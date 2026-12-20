/* Yathin Robot Studio: Blockly blocks -> (1) JavaScript that drives the simulator / a real robot, (2) Python for yathin_robot.py.
   Robots: Simulator (2D canvas), USB (Web Serial, robot_firmware.ino), Wi-Fi (HTTP /cmd on robot_firmware.ino USE_WIFI or yathin_robot.py --serve).
   Command language (same as the firmware): M F 1000 | M B 1000 | T L 90 | T R 90 | S | LED 1 | LED 0 | BEEP 200 | D? | PING
   yathin_robot.py --serve also takes SAY text | ASK text | ALARM 07:30 text.
   Yathin AI · Part of Yathin Looops · Created by Yathin Pedamallu */
(function () {
  "use strict";
  const $ = s => document.querySelector(s), L = localStorage;
  const TURN_DEG_PER_SEC = 150;          // 90° in 0.6 s: matches MS_PER_90 = 600 in the firmware and TURN_SECONDS_PER_90 = 0.6 in yathin_robot.py
  const SIM_CM_PER_SEC = 25;
  const COLORS = { red: "#ef4444", orange: "#f97316", yellow: "#facc15", green: "#22c55e", blue: "#3b82f6", purple: "#a855f7", pink: "#ec4899", white: "#ffffff", off: null };
  const AUTOSAVE = "yrs-autosave", PROJECTS = "yrs-projects";
  const toast = (t, ms) => { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove("on"), ms || 2600) };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sleepRaw = ms => new Promise(r => setTimeout(r, ms));

  /* ================= log ================= */
  function log(text, cls) {
    const el = $("#log"), d = document.createElement("div"); if (cls) d.className = cls; d.textContent = text; el.append(d);
    while (el.childNodes.length > 300) el.firstChild.remove();
    el.scrollTop = el.scrollHeight;
  }

  /* ================= blocks ================= */
  const C_MOVE = "#7c3aed", C_LOOK = "#db2777", C_AI = "#9333ea", C_SENSE = "#0891b2", C_TIME = "#d97706";
  Blockly.common.defineBlocksWithJsonArray([
    { type: "robot_move", message0: "move %1 for %2 seconds", args0: [{ type: "field_dropdown", name: "DIR", options: [["forward ⬆️", "forward"], ["back ⬇️", "back"]] }, { type: "input_value", name: "SECS", check: "Number" }], inputsInline: true, previousStatement: null, nextStatement: null, colour: C_MOVE, tooltip: "Drive forward or backward, then stop." },
    { type: "robot_turn", message0: "turn %1 for %2 seconds", args0: [{ type: "field_dropdown", name: "DIR", options: [["left ↩️", "left"], ["right ↪️", "right"]] }, { type: "input_value", name: "SECS", check: "Number" }], inputsInline: true, previousStatement: null, nextStatement: null, colour: C_MOVE, tooltip: "Spin in place. 0.6 seconds is about a quarter turn (90°) on a robot tuned like the kit." },
    { type: "robot_stop", message0: "stop motors ✋", previousStatement: null, nextStatement: null, colour: C_MOVE, tooltip: "Stop both motors." },
    { type: "robot_led", message0: "set LED to %1", args0: [{ type: "field_dropdown", name: "COLOR", options: [["🔴 red", "red"], ["🟠 orange", "orange"], ["🟡 yellow", "yellow"], ["🟢 green", "green"], ["🔵 blue", "blue"], ["🟣 purple", "purple"], ["🩷 pink", "pink"], ["⚪ white", "white"], ["⚫ off", "off"]] }], previousStatement: null, nextStatement: null, colour: C_LOOK, tooltip: "Light the LED. A one-color LED on a real robot just turns on (any color) or off." },
    { type: "robot_beep", message0: "beep 🔔", previousStatement: null, nextStatement: null, colour: C_LOOK, tooltip: "Make a short beep." },
    { type: "robot_say", message0: "say %1", args0: [{ type: "input_value", name: "TEXT" }], previousStatement: null, nextStatement: null, colour: C_LOOK, tooltip: "Say something out loud." },
    { type: "robot_ask", message0: "ask Yathin AI %1 and say the answer", args0: [{ type: "input_value", name: "TEXT" }], previousStatement: null, nextStatement: null, colour: C_AI, tooltip: "Ask Yathin AI a question. The robot says the answer, and does any moves Yathin AI asks for." },
    { type: "robot_answer", message0: "Yathin AI's answer", output: "String", colour: C_AI, tooltip: "The last answer from Yathin AI." },
    { type: "robot_distance", message0: "distance to obstacle (cm)", output: "Number", colour: C_SENSE, tooltip: "How far away the nearest thing in front is, in centimeters (needs an HC-SR04 sensor on a real robot; 999 = nothing)." },
    { type: "robot_wait", message0: "wait %1 seconds", args0: [{ type: "input_value", name: "SECS", check: "Number" }], inputsInline: true, previousStatement: null, nextStatement: null, colour: C_TIME, tooltip: "Pause." },
    { type: "robot_alarm", message0: "set alarm at %1 %2", args0: [{ type: "field_input", name: "TIME", text: "07:30" }, { type: "field_input", name: "TEXT", text: "time to wake up!" }], previousStatement: null, nextStatement: null, colour: C_TIME, tooltip: "Set an alarm (24-hour time, like 07:30 or 18:00). In the browser it rings in Yathin AI Voice; on a Raspberry Pi, yathin_robot.py rings it." }
  ]);
  // keep the alarm time valid
  const timeOk = v => { const m = String(v).trim().match(/^(\d{1,2}):(\d{2})$/); return m && +m[1] < 24 && +m[2] < 60 ? m[1].padStart(2, "0") + ":" + m[2] : null };
  const origInitAlarm = Blockly.Blocks.robot_alarm.init;
  Blockly.Blocks.robot_alarm.init = function () { origInitAlarm.call(this); this.getField("TIME").setValidator(v => timeOk(v)) };

  /* ---------- JavaScript (runs here) ---------- */
  const J = javascript.javascriptGenerator, JO = javascript.Order;
  J.addReservedWords("robot");
  const jNum = (b, n, d) => J.valueToCode(b, n, JO.NONE) || String(d);
  J.forBlock.robot_move = b => `await robot.move(${JSON.stringify(b.getFieldValue("DIR"))}, ${jNum(b, "SECS", 1)});\n`;
  J.forBlock.robot_turn = b => `await robot.turn(${JSON.stringify(b.getFieldValue("DIR"))}, ${jNum(b, "SECS", 0.6)});\n`;
  J.forBlock.robot_stop = () => "await robot.stop();\n";
  J.forBlock.robot_led = b => `await robot.led(${JSON.stringify(b.getFieldValue("COLOR"))});\n`;
  J.forBlock.robot_beep = () => "await robot.beep();\n";
  J.forBlock.robot_say = b => `await robot.say(${J.valueToCode(b, "TEXT", JO.NONE) || '""'});\n`;
  J.forBlock.robot_ask = b => `await robot.ask(${J.valueToCode(b, "TEXT", JO.NONE) || '""'});\n`;
  J.forBlock.robot_answer = () => ["robot.answer", JO.MEMBER];
  J.forBlock.robot_distance = () => ["(await robot.distance())", JO.ATOMIC];
  J.forBlock.robot_wait = b => `await robot.wait(${jNum(b, "SECS", 1)});\n`;
  J.forBlock.robot_alarm = b => `await robot.alarm(${JSON.stringify(b.getFieldValue("TIME"))}, ${JSON.stringify(b.getFieldValue("TEXT"))});\n`;

  /* ---------- Python (for yathin_robot.py) ---------- */
  const P = python.pythonGenerator, PO = python.Order;
  P.INDENT = "    ";
  P.addReservedWords("answer,move,turn,stop,led,beep,wait,say,ask,alarm,distance_cm,robot_start,keep_running,TURN_SECONDS_PER_90");
  const pNum = (b, n, d) => P.valueToCode(b, n, PO.NONE) || String(d);
  const pStr = (b, n) => { const c = P.valueToCode(b, n, PO.NONE) || "''"; return /^(['"]).*\1$/.test(c) ? c : `str(${c})` };
  P.forBlock.robot_move = b => `move("${b.getFieldValue("DIR")}", ${pNum(b, "SECS", 1)})\n`;
  P.forBlock.robot_turn = b => { const s = pNum(b, "SECS", 0.6); return `turn("${b.getFieldValue("DIR")}", ${/^[\d.]+$/.test(s) ? s : "(" + s + ")"} * 90 / TURN_SECONDS_PER_90)\n` };
  P.forBlock.robot_stop = () => "stop()\n";
  P.forBlock.robot_led = b => { const c = b.getFieldValue("COLOR"); return c === "off" ? "led(False)\n" : `led(True)  # ${c}\n` };
  P.forBlock.robot_beep = () => "beep()\n";
  P.forBlock.robot_say = b => `say(${pStr(b, "TEXT")})\n`;
  P.forBlock.robot_ask = b => `answer = ask(${pStr(b, "TEXT")})\n`;
  P.forBlock.robot_answer = () => ["answer", PO.ATOMIC];
  P.forBlock.robot_distance = () => ["distance_cm()", PO.FUNCTION_CALL];
  P.forBlock.robot_wait = b => `wait(${pNum(b, "SECS", 1)})\n`;
  P.forBlock.robot_alarm = b => `alarm(${JSON.stringify(b.getFieldValue("TIME"))}, ${JSON.stringify(b.getFieldValue("TEXT"))})\n`;

  /* ---------- toolbox ---------- */
  const num = n => ({ shadow: { type: "math_number", fields: { NUM: n } } });
  const txt = t => ({ shadow: { type: "text", fields: { TEXT: t } } });
  const toolbox = {
    kind: "categoryToolbox", contents: [
      { kind: "category", name: "Move", colour: C_MOVE, contents: [
        { kind: "block", type: "robot_move", inputs: { SECS: num(1) } },
        { kind: "block", type: "robot_move", fields: { DIR: "back" }, inputs: { SECS: num(1) } },
        { kind: "block", type: "robot_turn", inputs: { SECS: num(0.6) } },
        { kind: "block", type: "robot_turn", fields: { DIR: "right" }, inputs: { SECS: num(0.6) } },
        { kind: "block", type: "robot_stop" }] },
      { kind: "category", name: "Lights & sound", colour: C_LOOK, contents: [
        { kind: "block", type: "robot_led", fields: { COLOR: "green" } },
        { kind: "block", type: "robot_led", fields: { COLOR: "off" } },
        { kind: "block", type: "robot_beep" },
        { kind: "block", type: "robot_say", inputs: { TEXT: txt("Hello! I'm Yathin Robot.") } }] },
      { kind: "category", name: "Yathin AI", colour: C_AI, contents: [
        { kind: "block", type: "robot_ask", inputs: { TEXT: txt("Tell me a fun fact about space") } },
        { kind: "block", type: "robot_ask", inputs: { TEXT: txt("Drive forward and turn on your light") } },
        { kind: "block", type: "robot_answer" },
        { kind: "block", type: "robot_say", inputs: { TEXT: { block: { type: "robot_answer" } } } }] },
      { kind: "category", name: "Sensors", colour: C_SENSE, contents: [
        { kind: "block", type: "robot_distance" },
        { kind: "block", type: "controls_if", inputs: { IF0: { block: { type: "logic_compare", fields: { OP: "LT" }, inputs: { A: { block: { type: "robot_distance" } }, B: num(20) } } } } }] },
      { kind: "category", name: "Time", colour: C_TIME, contents: [
        { kind: "block", type: "robot_wait", inputs: { SECS: num(1) } },
        { kind: "block", type: "robot_alarm" }] },
      { kind: "sep" },
      { kind: "category", name: "Loops", categorystyle: "loop_category", contents: [
        { kind: "block", type: "controls_repeat_ext", inputs: { TIMES: num(4) } },
        { kind: "block", type: "controls_whileUntil", inputs: { BOOL: { shadow: { type: "logic_boolean", fields: { BOOL: "TRUE" } } } } },
        { kind: "block", type: "controls_for", inputs: { FROM: num(1), TO: num(10), BY: num(1) } },
        { kind: "block", type: "controls_flow_statements" }] },
      { kind: "category", name: "Logic", categorystyle: "logic_category", contents: [
        { kind: "block", type: "controls_if" },
        { kind: "block", type: "controls_if", extraState: { hasElse: true } },
        { kind: "block", type: "logic_compare" },
        { kind: "block", type: "logic_operation" },
        { kind: "block", type: "logic_negate" },
        { kind: "block", type: "logic_boolean" }] },
      { kind: "category", name: "Math", categorystyle: "math_category", contents: [
        { kind: "block", type: "math_number", fields: { NUM: 1 } },
        { kind: "block", type: "math_arithmetic", inputs: { A: num(1), B: num(1) } },
        { kind: "block", type: "math_random_int", inputs: { FROM: num(1), TO: num(6) } },
        { kind: "block", type: "math_round", inputs: { NUM: num(3.1) } }] },
      { kind: "category", name: "Text", categorystyle: "text_category", contents: [
        { kind: "block", type: "text" },
        { kind: "block", type: "text_join" }] },
      { kind: "category", name: "Variables", categorystyle: "variable_category", custom: "VARIABLE" }
    ]
  };

  /* ---------- workspace ---------- */
  const ws = Blockly.inject("blocklyDiv", {
    toolbox, media: "blockly/media/", renderer: "zelos", trashcan: true, sounds: true,
    grid: { spacing: 24, length: 2, colour: "#e8def7", snap: true },
    zoom: { controls: true, wheel: true, startScale: innerWidth < 600 ? 0.62 : 0.85, maxScale: 2, minScale: 0.35, scaleSpeed: 1.15 },
    move: { scrollbars: true, drag: true, wheel: false }
  });
  window.yrsWorkspace = ws;
  // starter program: a square, built as a chain so it's easy to read
  const n = v => ({ shadow: { type: "math_number", fields: { NUM: v } } }), tx = v => ({ shadow: { type: "text", fields: { TEXT: v } } });
  const chain = list => { for (let i = list.length - 2; i >= 0; i--) list[i].next = { block: list[i + 1] }; return list[0] };
  const STARTER = { blocks: { languageVersion: 0, blocks: [Object.assign(chain([
    { type: "robot_led", fields: { COLOR: "green" } },
    { type: "robot_say", inputs: { TEXT: tx("Watch me draw a square!") } },
    { type: "controls_repeat_ext", inputs: { TIMES: n(4), DO: { block: chain([{ type: "robot_move", fields: { DIR: "forward" }, inputs: { SECS: n(2) } }, { type: "robot_turn", fields: { DIR: "right" }, inputs: { SECS: n(0.6) } }]) } } },
    { type: "robot_beep" },
    { type: "robot_led", fields: { COLOR: "purple" } },
    { type: "robot_say", inputs: { TEXT: tx("Ta-da!") } }
  ]), { x: 40, y: 40 })] } };
  function loadState(st) { ws.clear(); try { Blockly.serialization.workspaces.load(st, ws) } catch (e) { toast("That program couldn't be opened."); Blockly.serialization.workspaces.load(STARTER, ws) } }
  let cur = null; try { cur = JSON.parse(L.getItem(AUTOSAVE) || "null") } catch (e) { }
  loadState(cur && cur.workspace ? cur.workspace : STARTER);
  let curName = (cur && cur.name) || "My robot";
  addEventListener("resize", () => Blockly.svgResize(ws));

  function pyCode() {
    let body = P.workspaceToCode(ws).trim();
    const hasAlarm = ws.getAllBlocks(false).some(b => b.type === "robot_alarm");
    const hasAnswer = ws.getAllBlocks(false).some(b => b.type === "robot_answer");
    return `# ${curName.replace(/\n/g, " ")}: made with Yathin Robot Studio (https://yathinlooops.pages.dev/yathinai/robot/studio/)
# Put this file next to yathin_robot.py (in the robot kit) and run:
#   python ${fileBase()}.py            no hardware: the robot just prints what it does
#   python ${fileBase()}.py --gpio     Raspberry Pi pins drive the motors and LED
#   python ${fileBase()}.py --serial /dev/ttyUSB0    an Arduino/ESP32 running robot_firmware.ino (COM3 on Windows)
# "ask" needs a free key: export YATHIN_API_KEY=yai_...  (https://yathinlooops.pages.dev/yathinai/api/)
from yathin_robot import *

robot_start()
${hasAnswer ? 'answer = ""\n' : ""}
${body || "pass"}
${hasAlarm ? "\nkeep_running()   # stay on so the alarm can ring (Ctrl+C to quit)\n" : ""}`.replace(/\n{3,}/g, "\n\n");
  }
  const fileBase = () => (curName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "my_robot");
  function refreshPy() { $("#py").textContent = pyCode() }
  let saveT = null;
  ws.addChangeListener(e => {
    if (e.isUiEvent) return;
    clearTimeout(saveT); saveT = setTimeout(() => { L.setItem(AUTOSAVE, JSON.stringify({ name: curName, workspace: Blockly.serialization.workspaces.save(ws) })); refreshPy() }, 250);
  });
  refreshPy();

  /* ================= simulator ================= */
  const cv = $("#sim"), g = cv.getContext("2d");
  const ROOM = { w: 300, h: 210 };   // cm
  const R = 9;                        // robot radius, cm
  const sim = { x: 150, y: 150, a: -90, led: null, trail: [], bubble: "", bubbleUntil: 0, bump: 0, box: { x: 225, y: 35, w: 40, h: 32 } };
  function simReset() { Object.assign(sim, { x: 150, y: 150, a: -90, led: null, trail: [[150, 150]], bubble: "", bump: 0 }) }
  simReset();
  const rad = d => d * Math.PI / 180;
  function blocked(x, y) {
    if (x < R || y < R || x > ROOM.w - R || y > ROOM.h - R) return true;
    const b = sim.box, cx = Math.max(b.x, Math.min(x, b.x + b.w)), cy = Math.max(b.y, Math.min(y, b.y + b.h));
    return (x - cx) ** 2 + (y - cy) ** 2 < R * R;
  }
  function simDistance() {   // from the robot's front, like an HC-SR04
    const dx = Math.cos(rad(sim.a)), dy = Math.sin(rad(sim.a));
    for (let d = 0; d < 500; d += 0.5) {
      const x = sim.x + dx * (R + d), y = sim.y + dy * (R + d), b = sim.box;
      if (x < 0 || y < 0 || x > ROOM.w || y > ROOM.h || (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h)) return Math.round(d);
    }
    return 999;
  }
  function draw() {
    const W = cv.width, H = cv.height, s = Math.min(W / ROOM.w, H / ROOM.h), ox = (W - ROOM.w * s) / 2, oy = (H - ROOM.h * s) / 2;
    g.clearRect(0, 0, W, H);
    g.save(); g.translate(ox, oy); g.scale(s, s);
    g.fillStyle = "#fbf9ff"; g.fillRect(0, 0, ROOM.w, ROOM.h);
    g.strokeStyle = "#efe7fb"; g.lineWidth = 0.6;
    for (let x = 0; x <= ROOM.w; x += 20) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, ROOM.h); g.stroke() }
    for (let y = 0; y <= ROOM.h; y += 20) { g.beginPath(); g.moveTo(0, y); g.lineTo(ROOM.w, y); g.stroke() }
    g.strokeStyle = "#c4b5fd"; g.lineWidth = 3; g.strokeRect(0, 0, ROOM.w, ROOM.h);
    const b = sim.box; g.fillStyle = "#fde68a"; g.strokeStyle = "#d97706"; g.lineWidth = 1.5; g.fillRect(b.x, b.y, b.w, b.h); g.strokeRect(b.x, b.y, b.w, b.h);
    g.fillStyle = "#92400e"; g.font = "9px system-ui"; g.textAlign = "center"; g.fillText("📦 box", b.x + b.w / 2, b.y + b.h / 2 + 3);
    if (sim.trail.length > 1) { g.strokeStyle = "rgba(124,58,237,.55)"; g.lineWidth = 1.6; g.lineJoin = "round"; g.beginPath(); sim.trail.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke() }
    g.save(); g.translate(sim.x, sim.y); g.rotate(rad(sim.a));
    if (sim.led) { g.fillStyle = sim.led; g.globalAlpha = .28; g.beginPath(); g.arc(0, 0, R * 2.1, 0, 7); g.fill(); g.globalAlpha = 1 }
    g.fillStyle = "#1f2937"; g.fillRect(-R * .7, -R - 2.5, R * 1.4, 3.5); g.fillRect(-R * .7, R - 1, R * 1.4, 3.5);   // wheels
    g.fillStyle = sim.bump > performance.now() ? "#fecaca" : "#ede9fe"; g.strokeStyle = "#7c3aed"; g.lineWidth = 1.8; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill(); g.stroke();
    g.fillStyle = "#7c3aed"; g.beginPath(); g.moveTo(R + 4, 0); g.lineTo(R - 2, -4); g.lineTo(R - 2, 4); g.closePath(); g.fill();   // nose
    g.fillStyle = sim.led || "#d4d4d8"; g.strokeStyle = "#555"; g.lineWidth = .6; g.beginPath(); g.arc(-2, 0, 3, 0, 7); g.fill(); g.stroke();   // LED
    g.restore();
    if (sim.bubble && performance.now() < sim.bubbleUntil) {
      const t = sim.bubble.length > 70 ? sim.bubble.slice(0, 68) + "…" : sim.bubble;
      g.font = "8.5px system-ui"; const w = Math.min(190, g.measureText(t).width + 12), lines = wrap(t, w - 10), h = lines.length * 10 + 8;
      let bx = Math.min(Math.max(sim.x - w / 2, 2), ROOM.w - w - 2), by = sim.y - R - h - 8; if (by < 2) by = sim.y + R + 8;
      g.fillStyle = "#fff"; g.strokeStyle = "#a78bfa"; g.lineWidth = 1; roundRect(bx, by, w, h, 6); g.fill(); g.stroke();
      g.fillStyle = "#1d1d1f"; g.textAlign = "left"; lines.forEach((l, i) => g.fillText(l, bx + 6, by + 12 + i * 10));
    }
    g.restore();
    $("#simInfo").textContent = `x ${Math.round(sim.x)} cm · y ${Math.round(sim.y)} cm · facing ${((Math.round(sim.a) % 360) + 450) % 360}° · distance ${simDistance()} cm`;
  }
  function wrap(t, w) { const words = t.split(" "), out = []; let line = ""; for (const x of words) { const n = line ? line + " " + x : x; if (g.measureText(n).width > w && line) { out.push(line); line = x } else line = n } if (line) out.push(line); return out.slice(0, 4) }
  function roundRect(x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath() }
  (function frame() { draw(); requestAnimationFrame(frame) })();
  setInterval(() => { if (document.hidden) draw() }, 500);
  $("#simReset").onclick = () => { if (running) return toast("Stop the program first."); simReset(); log("Robot back at the start.") };
  $("#simClear").onclick = () => { sim.trail = [[sim.x, sim.y]] };
  $("#simBox").onclick = () => { const b = sim.box; for (let i = 0; i < 40; i++) { b.x = 20 + Math.random() * (ROOM.w - 90); b.y = 20 + Math.random() * (ROOM.h - 80); if (Math.hypot(sim.x - (b.x + b.w / 2), sim.y - (b.y + b.h / 2)) > 60) break } };

  // simulator motions (time-based, stop-aware)
  async function simMove(dir, secs) {
    const sign = dir === "forward" ? 1 : -1, end = performance.now() + secs * 1000; let last = performance.now();
    while (performance.now() < end) {
      await sleepRaw(16); if (stopped) return;
      const now = Math.min(performance.now(), end), dt = (now - last) / 1000; last = now;
      const nx = sim.x + Math.cos(rad(sim.a)) * SIM_CM_PER_SEC * dt * sign, ny = sim.y + Math.sin(rad(sim.a)) * SIM_CM_PER_SEC * dt * sign;
      if (blocked(nx, ny)) { if (sim.bump < performance.now()) log("💥 Bump! The robot hit something and stopped.", "e"); sim.bump = performance.now() + 600; return "bump" }
      sim.x = nx; sim.y = ny; sim.trail.push([nx, ny]); if (sim.trail.length > 4000) sim.trail.splice(0, 1000);
    }
  }
  async function simTurn(dir, secs) {
    const sign = dir === "right" ? 1 : -1, end = performance.now() + secs * 1000; let last = performance.now();
    while (performance.now() < end) { await sleepRaw(16); if (stopped) return; const now = Math.min(performance.now(), end); sim.a += sign * TURN_DEG_PER_SEC * (now - last) / 1000; last = now }
  }

  /* ================= sound + speech in the browser ================= */
  let ac = null;
  function tone(f, dur) { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); const o = ac.createOscillator(), gn = ac.createGain(); o.frequency.value = f; o.type = "square"; gn.gain.setValueAtTime(.12, ac.currentTime); gn.gain.exponentialRampToValueAtTime(.001, ac.currentTime + dur); o.connect(gn); gn.connect(ac.destination); o.start(); o.stop(ac.currentTime + dur + .02) } catch (e) { } }
  function speak(text) {
    return new Promise(res => {
      if (!window.speechSynthesis || !text) return res();
      speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 1.02; u.pitch = 1.15;
      let done = false; const end = () => { if (!done) { done = true; clearInterval(chk); res() } };
      u.onend = end; u.onerror = end; speechSynthesis.speak(u);
      const t0 = Date.now(), chk = setInterval(() => { if (stopped || (Date.now() - t0 > 600 && !speechSynthesis.speaking) || Date.now() - t0 > 4000 + text.length * 110) { end() } }, 150);
    });
  }

  /* ================= robots: serial + Wi-Fi ================= */
  let mode = "sim", hw = null;   // hw = { send(line, timeoutMs) -> reply, close(), kind: "serial"|"esp"|"pi", label }
  async function serialConnect() {
    if (!("serial" in navigator)) { toast("USB needs Chrome or Edge on a computer."); return null }
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate: 115200 });
    const enc = new TextEncoder(), writer = port.writable.getWriter(), waiting = [];
    let buf = "", reader = null, closed = false;
    (async () => {
      try {
        reader = port.readable.getReader(); const dec = new TextDecoder();
        while (!closed) {
          const { value, done } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream: true }); let i;
          while ((i = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, i).replace(/\r$/, "").trim(); buf = buf.slice(i + 1); if (!line) continue;
            if (/^(OK|D |ERR)/.test(line) && waiting.length) waiting.shift()(line); else log("robot: " + line);
          }
        }
      } catch (e) { if (!closed) { log("USB disconnected: " + e.message, "e"); setConn(false, "USB disconnected") } }
    })();
    const send = (line, timeout) => new Promise((res, rej) => {
      let t; const fn = r => { clearTimeout(t); res(r) }; waiting.push(fn);
      t = setTimeout(() => { const i = waiting.indexOf(fn); if (i >= 0) waiting.splice(i, 1); rej(new Error("the robot didn't answer")) }, timeout || 4000);
      writer.write(enc.encode(line + "\n")).catch(e => { clearTimeout(t); rej(e) });
    });
    await sleepRaw(1800);   // most Arduinos restart when the port opens
    let hello = ""; try { hello = await send("PING", 3000) } catch (e) { }
    return { kind: "serial", label: hello ? "USB robot connected" : "USB connected (no reply to PING yet)", send, close: async () => { closed = true; try { await reader.cancel() } catch (e) { } try { writer.releaseLock() } catch (e) { } try { await port.close() } catch (e) { } } };
  }
  async function wifiConnect(host) {
    host = host.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!host) { toast("Type the robot's address first."); return null }
    L.setItem("yrs-host", host);
    const base = "http://" + host;
    const get = async (path, timeout) => { const c = new AbortController(), t = setTimeout(() => c.abort(), timeout || 5000); try { const r = await fetch(base + path, { signal: c.signal }); return await r.text() } finally { clearTimeout(t) } };
    let st;
    try { st = JSON.parse(await get("/status", 5000)) }
    catch (e) {
      if (location.protocol === "https:") log("Couldn't reach http://" + host + ". Browsers block secure pages from talking to robots on your network: open the Studio from the robot at http://" + host + "/ (Raspberry Pi), or allow “Insecure content” for this site in Chrome's Site settings, then try again.", "e");
      else log("Couldn't reach http://" + host + ". Check the address and that the robot is on the same Wi-Fi.", "e");
      return null;
    }
    const kind = "alarms" in st ? "pi" : "esp";
    return { kind, label: (kind === "pi" ? "Raspberry Pi robot" : "Wi-Fi robot") + " at " + host, send: async (line, timeout) => (await get("/cmd?c=" + encodeURIComponent(line), timeout || 5000)).trim().split("\n").pop(), close: async () => { } };
  }
  function setConn(on, text) { $("#dot").className = on ? "on" : ""; $("#conn").textContent = text; $("#conn").title = text }
  async function disconnect() { if (hw) { const h = hw; hw = null; await h.close() } }
  function modeUI() {
    mode = $("#mode").value; L.setItem("yrs-mode", mode);
    $("#host").style.display = mode === "wifi" ? "" : "none";
    $("#connect").style.display = mode === "sim" ? "none" : "";
    $("#connect").textContent = "Connect";
    if (mode === "sim") setConn(true, "Simulator"); else setConn(false, mode === "serial" ? "Not connected" : "Not connected");
  }
  $("#mode").onchange = async () => { if (running) stopProgram(); await disconnect(); modeUI() };
  $("#connect").onclick = async () => {
    if (hw) { await disconnect(); modeUI(); log("Disconnected."); return }
    $("#dot").className = "busy"; $("#conn").textContent = "Connecting…";
    try {
      hw = mode === "serial" ? await serialConnect() : await wifiConnect($("#host").value);
      if (hw) { setConn(true, hw.label); $("#connect").textContent = "Disconnect"; log("✅ " + hw.label + ". The simulator copies what the robot does.", "s") }
      else setConn(false, "Not connected");
    } catch (e) { hw = null; setConn(false, "Not connected"); if (e.name !== "NotFoundError") log("Couldn't connect: " + e.message, "e") }
  };
  if (!("serial" in navigator)) { const o = $("#mode").querySelector('[value="serial"]'); o.textContent = "🔌 USB cable (Chrome/Edge)" }
  $("#host").value = L.getItem("yrs-host") || "";
  $("#mode").value = L.getItem("yrs-mode") || "sim";
  if (location.protocol === "http:" && location.port === "8765") { $("#mode").value = "wifi"; $("#host").value = location.host }   // opened from yathin_robot.py --serve
  if ($("#mode").value === "serial" && !("serial" in navigator)) $("#mode").value = "sim";
  modeUI();
  $("#host").onkeydown = e => { if (e.key === "Enter") $("#connect").click() };

  async function hwSend(line, timeout) {
    if (!hw) return null;
    try { const r = await hw.send(line, timeout); if (r && r.startsWith("ERR")) log("robot: " + r, "e"); return r }
    catch (e) { log("Robot didn't answer “" + line + "”: " + e.message, "e"); return null }
  }

  /* ================= Yathin AI ================= */
  const TAG = /\[(move|turn|stop|led)(?::\s*([a-z]+)(?:\s+([0-9.]+)\s*(?:s|sec|seconds|deg|°)?)?)?\]/gi;
  async function askAI(q) {
    const sys = { role: "system", content: "You are the brain of Yathin Robot, a small toy robot on wheels with an LED, made with Yathin Robot Studio. Your reply is spoken out loud: answer in 1 to 3 short, friendly sentences (under 50 words), plain text, no markdown or emoji. If the person asks the robot to move or use its light, add action tags at the end: [move:forward 1s] [move:back 1s] [turn:left 90] [turn:right 90] [stop] [led:on] [led:off]. Never use tags otherwise." };
    if (!window.YAI) throw new Error("Yathin AI isn't loaded (are you online?)");
    return await window.YAI.ask([sys, { role: "user", content: q }], { kid: window.YAI.kid() });
  }

  /* ================= the robot API used by generated code ================= */
  const STOP = new Error("stopped");
  let running = false, stopped = false, runId = 0;
  const check = () => { if (stopped) throw STOP };
  async function wait(secs) { const end = Date.now() + secs * 1000; while (Date.now() < end) { check(); await sleepRaw(Math.min(50, end - Date.now())) } check() }
  const clampS = s => { s = Number(s); return isFinite(s) ? Math.max(0, Math.min(s, 60)) : 0 };
  const robot = {
    answer: "",
    async move(dir, secs) {
      check(); secs = clampS(secs); log(`➡️ move ${dir} ${secs} s`);
      const hwPart = (async () => { let left = secs; while (hw && left > 0 && !stopped) { const s = Math.min(left, 10); await hwSend(`M ${dir === "forward" ? "F" : "B"} ${Math.round(s * 1000)}`, s * 1000 + 5000); left -= s } })();
      await Promise.all([simMove(dir, secs), hwPart]); check();
    },
    async turn(dir, secs) {
      check(); secs = clampS(secs); const deg = Math.round(secs * TURN_DEG_PER_SEC); log(`🔄 turn ${dir} ${secs} s (about ${deg}°)`);
      const hwPart = (async () => { let left = deg; while (hw && left > 0 && !stopped) { const d = Math.min(left, 360); await hwSend(`T ${dir === "left" ? "L" : "R"} ${d}`, d / TURN_DEG_PER_SEC * 1000 + 5000); left -= d } })();
      await Promise.all([simTurn(dir, secs), hwPart]); check();
    },
    async stop() { check(); log("✋ stop"); await hwSend("S") },
    async led(color) { check(); sim.led = COLORS[color] || null; log(color === "off" ? "💡 LED off" : "💡 LED " + color); await hwSend(color === "off" ? "LED 0" : "LED 1") },
    async beep() { check(); log("🔔 beep"); tone(880, .18); await Promise.all([hw ? hwSend("BEEP 200") : null, wait(.25)]) },
    async say(text) {
      check(); text = String(text ?? ""); log("🗣️ " + text, "a");
      sim.bubble = text; sim.bubbleUntil = performance.now() + 2500 + text.length * 70;
      if (hw && hw.kind === "pi") { await hwSend("SAY " + text, 60000); check(); return }
      await speak(text); check();
    },
    async ask(q) {
      check(); q = String(q ?? ""); log("❓ ask Yathin AI: " + q);
      let raw = "";
      if (hw && hw.kind === "pi") {   // the Pi asks with its own API key, speaks and moves by itself
        const r = await hwSend("ASK " + q, 90000); raw = (r || "").replace(/^R\s*/, ""); robot.answer = raw.replace(TAG, "").trim(); log("🤖 " + robot.answer, "a"); sim.bubble = robot.answer; sim.bubbleUntil = performance.now() + 4000 + robot.answer.length * 60; return;
      }
      sim.bubble = "🤔 …"; sim.bubbleUntil = performance.now() + 60000;
      try { raw = await askAI(q) }
      catch (e) { raw = e.message === "limit" ? "I've used up my Yathin AI questions for now. Sign in with Google for more." : "I can't reach Yathin AI right now."; log(e.message === "limit" ? "Yathin AI limit reached. Sign in with Google (top right) for more." : "Yathin AI: " + e.message, "e") }
      check();
      const acts = [...raw.matchAll(TAG)];
      robot.answer = raw.replace(TAG, "").replace(/\s+/g, " ").trim() || "Okay!";
      await robot.say(robot.answer);
      for (const m of acts) {
        const a = m[1].toLowerCase(), d = (m[2] || "").toLowerCase(), n = parseFloat(m[3]);
        if (a === "move") await robot.move(d === "back" || d === "backward" ? "back" : "forward", isFinite(n) ? Math.min(n, 5) : 1);
        else if (a === "turn") await robot.turn(d === "right" ? "right" : "left", (isFinite(n) ? Math.min(n, 360) : 90) / TURN_DEG_PER_SEC);
        else if (a === "stop") await robot.stop();
        else if (a === "led") await robot.led(d === "off" ? "off" : (sim.led ? Object.keys(COLORS).find(k => COLORS[k] === sim.led) : "white"));
      }
    },
    async distance() { check(); let d = simDistance(); if (hw) { const r = await hwSend("D?"); const m = r && r.match(/^D\s+(-?\d+)/); if (m) d = +m[1] } log("📏 distance " + d + " cm"); return d },
    wait: async secs => { check(); secs = clampS(secs); log(`⏳ wait ${secs} s`); await wait(secs) },
    async alarm(hhmm, text) {
      check(); const t = timeOk(hhmm); if (!t) { log("⏰ “" + hhmm + "” isn't a time like 07:30", "e"); return }
      if (hw && hw.kind === "pi") { await hwSend(("ALARM " + t + " " + (text || "")).trim()); log("⏰ alarm set on the robot for " + t); return }
      const [h, m] = t.split(":").map(Number), d = new Date(); d.setHours(h, m, 0, 0); if (d <= new Date()) d.setDate(d.getDate() + 1);
      let a = []; try { a = JSON.parse(L.getItem("yv-alarms") || "[]") } catch (e) { }
      a.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: +d, text: text || "", kind: text ? "reminder" : "alarm" });
      L.setItem("yv-alarms", JSON.stringify(a));
      log(`⏰ alarm set for ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${d.getDate() !== new Date().getDate() ? " tomorrow" : ""}. It rings in Yathin AI Voice (keep it open).`, "s");
    },
    async tick() { check(); if (++robot._ticks % 50 === 0) await sleepRaw(0) },
    _ticks: 0,
    hl(id) { if (running) try { ws.highlightBlock(id) } catch (e) { } }
  };

  /* ================= run / stop ================= */
  function jsCode() {
    J.STATEMENT_PREFIX = "robot.hl(%1);\n";
    J.INFINITE_LOOP_TRAP = "await robot.tick();\n";
    try { return J.workspaceToCode(ws) } finally { J.STATEMENT_PREFIX = null; J.INFINITE_LOOP_TRAP = null }
  }
  async function runProgram() {
    if (running) return;
    const code = jsCode();
    if (!code.trim()) { toast("Add some blocks first!"); return }
    if (mode !== "sim" && !hw) { toast("Not connected, so this runs in the simulator only.") }
    const AsyncFunction = Object.getPrototypeOf(async function () { }).constructor;
    let fn; try { fn = new AsyncFunction("robot", code) } catch (e) { log("This program has a problem: " + e.message, "e"); return }
    running = true; stopped = false; const my = ++runId; robot.answer = ""; robot._ticks = 0;
    $("#run").disabled = true; tone(660, .08);
    log("▶ Running " + curName + (hw ? " on " + hw.label : " in the simulator"), "s");
    try { await fn(robot); if (my === runId) log("✅ Done!", "s") }
    catch (e) { if (e === STOP) log("■ Stopped.", "e"); else { log("Program error: " + e.message, "e"); console.error(e) } }
    finally { if (my === runId) { running = false; $("#run").disabled = false; ws.highlightBlock(null); if (hw && !stopped) await hwSend("S") } }
  }
  function stopProgram() {
    stopped = true; try { speechSynthesis.cancel() } catch (e) { }
    if (hw) hw.send("S", 3000).catch(() => { });
    if (!running) log("■ Stop sent.");
    running = false; $("#run").disabled = false; ws.highlightBlock(null);
  }
  $("#run").onclick = runProgram; $("#stop").onclick = stopProgram;
  addEventListener("keydown", e => {
    if (e.key === "Escape") stopProgram();
    else if (e.key === "F5" && !e.ctrlKey) { e.preventDefault(); runProgram() }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); openSave() }
  });
  window.yrsRun = runProgram; window.yrsStop = stopProgram; window.yrsSim = sim; window.yrsRunning = () => running;

  /* ================= save / open / new / download ================= */
  const projects = () => { try { return JSON.parse(L.getItem(PROJECTS) || "{}") } catch (e) { return {} } };
  function download(name, text, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1000) }
  function openSave() { $("#saveName").value = curName; $("#saveDlg").showModal(); $("#saveName").select() }
  $("#saveBtn").onclick = openSave;
  $("#saveCancel").onclick = () => $("#saveDlg").close();
  $("#saveOk").onclick = () => {
    curName = $("#saveName").value.trim() || "My robot";
    const data = { app: "yathin-robot-studio", v: 1, name: curName, saved: Date.now(), workspace: Blockly.serialization.workspaces.save(ws) };
    const p = projects(); p[curName] = data; L.setItem(PROJECTS, JSON.stringify(p)); L.setItem(AUTOSAVE, JSON.stringify({ name: curName, workspace: data.workspace }));
    if ($("#saveFile").checked) download(fileBase() + ".yrobot", JSON.stringify(data, null, 1), "application/json");
    $("#saveDlg").close(); refreshPy(); toast("Saved “" + curName + "”");
  };
  $("#saveName").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); $("#saveOk").click() } };
  function drawList() {
    const p = projects(), names = Object.keys(p).sort((a, b) => p[b].saved - p[a].saved);
    $("#plist").innerHTML = names.length ? names.map(n => `<div class="p"><span><b>${esc(n)}</b><br><small>${new Date(p[n].saved).toLocaleString()}</small></span><button class="db pri" data-o="${esc(n)}">Open</button><button class="db" data-d="${esc(n)}" aria-label="Delete">✕</button></div>`).join("") : '<p style="color:#777">No saved programs in this browser yet.</p>';
    $("#plist").querySelectorAll("[data-o]").forEach(b => b.onclick = () => { const d = projects()[b.dataset.o]; if (d) { stopProgram(); curName = d.name; loadState(d.workspace); refreshPy(); $("#openDlg").close(); toast("Opened “" + d.name + "”") } });
    $("#plist").querySelectorAll("[data-d]").forEach(b => b.onclick = () => { if (!confirm("Delete “" + b.dataset.d + "” from this browser?")) return; const q = projects(); delete q[b.dataset.d]; L.setItem(PROJECTS, JSON.stringify(q)); drawList() });
  }
  $("#openBtn").onclick = () => { drawList(); $("#openDlg").showModal() };
  $("#openClose").onclick = () => $("#openDlg").close();
  $("#fileBtn").onclick = () => $("#fileIn").click();
  $("#fileIn").onchange = async e => {
    const f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try { const d = JSON.parse(await f.text()); if (!d.workspace) throw 0; stopProgram(); curName = d.name || f.name.replace(/\.(yrobot|json)$/i, ""); loadState(d.workspace); refreshPy(); $("#openDlg").close(); toast("Opened “" + curName + "”") }
    catch (x) { toast("That isn't a Yathin Robot Studio file.") }
  };
  $("#newBtn").onclick = () => { if (ws.getAllBlocks(false).length > 1 && !confirm("Start a new program? Save first if you want to keep this one.")) return; stopProgram(); curName = "My robot"; ws.clear(); simReset(); refreshPy(); toast("New program") };
  $("#pyBtn").onclick = () => { download(fileBase() + ".py", pyCode(), "text/x-python"); toast("Saved " + fileBase() + ".py. Run it next to yathin_robot.py.", 4000) };
  $("#pyCopy").onclick = async () => { try { await navigator.clipboard.writeText(pyCode()); toast("Copied") } catch (e) { toast("Select the code and copy it") } };

  /* ================= tabs, account, install ================= */
  document.querySelectorAll(".tabs button").forEach(b => b.onclick = () => {
    document.querySelectorAll(".tabs button").forEach(x => x.classList.toggle("on", x === b));
    document.querySelectorAll(".pane").forEach(p => p.classList.toggle("on", p.id === b.dataset.p));
    if (b.dataset.p === "pyP") refreshPy();
  });
  function acct() { const el = $("#acct"); if (!window.YAI) { el.textContent = ""; return } const u = YAI.user(); if (u) { el.textContent = u; el.title = "Signed in to Yathin AI"; return } el.innerHTML = '<div id="gb"></div>'; YAI.button($("#gb")) }
  function withYAI() { if (window.YAI) { YAI.onChange(acct); acct(); return } const s = document.createElement("script"); s.src = "https://yathinlooops.pages.dev/yathinai/yai-signin.js?v=1"; s.onload = () => { YAI.onChange(acct); acct() }; document.head.append(s) }   // opened from a Pi: load sign-in from the site
  withYAI();
  let deferred = null; addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; $("#installBtn").style.display = "" });
  $("#installBtn").onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $("#installBtn").style.display = "none" };
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) navigator.serviceWorker.register("sw.js").catch(() => { });
  log("👋 Hi! Press ▶ Run to try the program in the simulator.");
})();
