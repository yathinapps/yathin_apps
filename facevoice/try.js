// FaceVoice Cursor - "Try it in your browser" demo.
// Loaded only when the visitor presses the button. The camera is read in this browser tab;
// no video or picture leaves the device. The cursor here is a virtual one inside the play area:
// a web page cannot move the real mouse. Face tracking: MediaPipe Face Landmarker (free, Apache-2.0).
// The blink logic is a line-by-line port of BlinkDetector in the Windows app (facevoice_cursor.pyw).

const MP_VERSION = "1.5.0";
const MP_BASE = globalThis.FV_MP_BASE || `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const MODEL_URL = globalThis.FV_MODEL_URL ||
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const RIGHT_EYE = [33, 160, 158, 133, 153, 144];
const LEFT_EYE = [362, 385, 387, 263, 373, 380];
const REDUCED = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// ------------------------------------------------------------ same logic as the app
export class BlinkDetector {
  constructor({ hold = 0.5, sensitivity = 0.5, lostGrace = 0.4, cooldown = 0.6, absEar = 0.19, wink = true } = {}) {
    Object.assign(this, { hold, sensitivity, lostGrace, cooldown, absEar, wink });
    this.baseline = null; this.calUntil = null; this.calStart = null; this.calSamples = []; this.calSeconds = 2; this.calSeen = false;
    this.reset(); this.lastFire = -99; this.lastUpdate = null;
  }
  reset() {
    this.state = "open"; this.since = null; this.fired = false;
    this.openFrames = 0; this.openSince = null; this.lastFace = null; this.reopenedAt = -99;
  }
  startCalibration(t, seconds = 2) { this.calUntil = t + seconds; this.calStart = t; this.calSamples = []; this.calSeconds = seconds; this.calSeen = false; }
  get calibrating() { return this.calUntil !== null; }
  thresholds() {
    const s = Math.min(Math.max(+this.sensitivity, 0), 1);
    const ratio = 0.5 + 0.25 * s, bsThr = 0.65 - 0.3 * s;
    return [this.baseline ? this.baseline * ratio : this.absEar, bsThr];
  }
  _calibrate(t, ear, bmax) {
    if (!this.calSeen) {          // 1.2.1: count the 2 s from the first frame that shows the face
      this.calSeen = true;
      if (t - this.calStart > 0.25) { this.calStart = t; this.calUntil = t + this.calSeconds; }
    }
    if (bmax < 0.35 && ear > 0.08) this.calSamples.push(ear);
    if (t < this.calUntil || (this.calSamples.length < 5 && t - this.calStart < 8)) return;
    this.calUntil = null;
    if (this.calSamples.length >= 5) {
      const v = [...this.calSamples].sort((a, b) => a - b)[Math.floor(this.calSamples.length / 2)];
      if (v >= 0.12 && v <= 0.6) this.baseline = v;
    }
  }
  update(t, face, earL = 0, earR = 0, blL = 0, blR = 0) {
    const out = { click: null, eyes: this.state, progress: 0, freeze: false, started: false };
    let reading;
    if (this.lastUpdate !== null && t - this.lastUpdate > Math.max(this.lostGrace, 1) && this.state !== "open") this.reset();
    this.lastUpdate = t;
    if (!face) {
      if (this.state !== "open" && this.lastFace !== null && t - this.lastFace <= this.lostGrace) reading = this.state;
      else { if (this.state !== "open") this.reset(); out.eyes = "no face"; return out; }
    } else {
      this.lastFace = t;
      const ear = (earL + earR) / 2;
      if (this.calUntil !== null) this._calibrate(t, ear, Math.max(blL, blR));
      const [thr, bst] = this.thresholds();
      const [thrC, bstC] = this.state === "closed" ? [thr * 1.15, bst - 0.1] : [thr, bst];
      // 1.2.1: a wink is checked first (one eye shut hard pulls the average under the line)
      const lc = earL < thr || blL > bst, rc = earR < thr || blR > bst;
      const lo = earL > thr * 1.25 && blL < bst - 0.15, ro = earR > thr * 1.25 && blR < bst - 0.15;
      const winking = (lc && ro) || (rc && lo);
      const both = !winking && (ear < thrC || Math.min(blL, blR) > bstC ||
        ((earL < thrC || blL > bstC) && (earR < thrC || blR > bstC)));
      reading = both ? "closed" : "open";
      if (winking && this.wink) reading = "wink";
    }
    if (reading === "open") {
      if (this.state !== "open") {
        this.openFrames += 1;
        if (this.openSince === null) this.openSince = t;
        if (this.openFrames >= 2 || t - this.openSince >= 0.1) {
          this.state = "open"; this.since = null; this.fired = false; this.reopenedAt = t;
        }
      }
      if (this.state === "open") this.openFrames = 0;
    } else {
      this.openFrames = 0; this.openSince = null;
      if (this.state === "open") { this.state = reading; this.since = t; this.fired = false; out.started = true; }
      else if (this.state === "wink" && reading === "closed") this.state = "closed";
    }
    out.eyes = this.state;
    if (this.state !== "open" && this.since !== null) {
      const el = t - this.since;
      out.progress = this.hold > 0 ? Math.min(1, el / this.hold) : 1;
      if (!this.fired && el >= this.hold && t - this.lastFire >= this.cooldown && face && !this.calibrating) {
        this.fired = true; this.lastFire = t;
        out.click = this.state === "closed" ? "click" : "right_click";
      }
    }
    out.freeze = this.state !== "open" || t - this.reopenedAt < 0.15;
    return out;
  }
}

class OneEuro {
  constructor(minCutoff = 1.2, beta = 0.02, dCutoff = 1.0) { Object.assign(this, { minCutoff, beta, dCutoff }); this.reset(); }
  reset() { this.x = this.dx = this.t = null; }
  static a(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(x, t) {
    if (this.t === null) { this.x = x; this.dx = 0; this.t = t; return x; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    const dx = (x - this.x) / dt, ad = OneEuro.a(this.dCutoff, dt);
    this.dx = ad * dx + (1 - ad) * this.dx;
    const a = OneEuro.a(this.minCutoff + this.beta * Math.abs(this.dx), dt);
    this.x = a * x + (1 - a) * this.x; return this.x;
  }
}

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function eyeRatio(p, idx) {
  const [o, t1, t2, i, b2, b1] = idx.map((k) => p[k]);
  const w = dist(o, i);
  return w ? (dist(t1, b1) + dist(t2, b2)) / (2 * w) : 0.3;
}

// ------------------------------------------------------------ UI
const CSS = `
.fvt { display: grid; gap: 14px; }
.fvt-grid { display: grid; grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr); gap: 14px; align-items: start; }
@media (max-width: 860px) { .fvt-grid { grid-template-columns: minmax(0, 1fr); } }
.fvt-cam { position: relative; border-radius: var(--r-m, 16px); overflow: hidden; background: #000; aspect-ratio: 4 / 3; }
.fvt-cam canvas { width: 100%; height: 100%; display: block; }
.fvt-eyes { position: absolute; right: 10px; top: 10px; display: flex; align-items: center; gap: 8px; padding: 6px 10px 6px 6px; border-radius: 999px; background: rgb(0 0 0 / 0.55); color: #fff; font: 600 13px/1 system-ui, sans-serif; }
.fvt-ring { width: 34px; height: 34px; }
.fvt-ring circle { fill: none; stroke-width: 4; }
.fvt-badge { position: absolute; left: 10px; top: 10px; padding: 4px 10px; border-radius: 999px; background: rgb(0 0 0 / 0.55); color: #fff; font: 12px/1.4 system-ui, sans-serif; }
.fvt-controls { display: grid; gap: 10px; }
.fvt-row { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; font: var(--type-small, 14px/1.4 system-ui); }
.fvt-row label { display: flex; align-items: center; gap: 8px; }
.fvt-row input[type=range] { width: 130px; accent-color: #14b8a6; }
.fvt-row select { min-height: 36px; border-radius: 10px; padding: 0 8px; border: 1px solid var(--stroke-primary, #ccc); background: var(--fill-primary-on, #fff); color: var(--text-primary, #111); }
.fvt-play { position: relative; border-radius: var(--r-m, 16px); overflow: hidden; aspect-ratio: 16 / 10; background: radial-gradient(120% 120% at 0% 0%, #123a44 0%, #161a3a 55%, #0d0f22 100%); touch-action: none; user-select: none; }
.fvt-score { position: absolute; left: 12px; top: 10px; color: #fff; font: 600 14px/1.3 system-ui, sans-serif; text-shadow: 0 1px 2px #000; }
.fvt-hint { position: absolute; left: 12px; bottom: 10px; right: 12px; color: rgb(255 255 255 / 0.75); font: 12px/1.4 system-ui, sans-serif; }
.fvt-balloon { position: absolute; width: 64px; height: 78px; margin: -39px 0 0 -32px; border-radius: 50% 50% 48% 48%; display: grid; place-items: center; color: #fff; font: 700 13px/1 system-ui, sans-serif; box-shadow: inset -8px -10px 0 rgb(0 0 0 / 0.15); }
.fvt-balloon::after { content: ""; position: absolute; left: 50%; bottom: -16px; width: 1px; height: 16px; background: rgb(255 255 255 / 0.6); }
.fvt-balloon.hot { outline: 3px solid #fff; outline-offset: 2px; }
.fvt-anim .fvt-balloon { animation: fvt-bob 3s ease-in-out infinite alternate; }
@keyframes fvt-bob { from { transform: translateY(-4px); } to { transform: translateY(4px); } }
.fvt-pop { position: absolute; width: 20px; height: 20px; margin: -10px 0 0 -10px; border-radius: 50%; border: 3px solid #5eead4; pointer-events: none; }
.fvt-anim .fvt-pop { animation: fvt-pop 0.5s ease-out forwards; }
@keyframes fvt-pop { to { transform: scale(4); opacity: 0; } }
.fvt-cursor { position: absolute; left: 0; top: 0; width: 26px; height: 26px; pointer-events: none; filter: drop-shadow(0 1px 2px #000); }
.fvt-log { font: 12px/1.5 "Geist Mono", ui-monospace, monospace; color: var(--text-secondary, #666); max-height: 4.5em; overflow: auto; }
.fvt-status { font: var(--type-small, 14px/1.4 system-ui); color: var(--text-secondary, #666); }
`;

const COLORS = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899"];

export async function start(root) {
  if (root._fvt) return root._fvt;
  if (root._fvtLoading) return null;
  root._fvtLoading = true;
  try { return await startInner(root); } finally { root._fvtLoading = false; }
}

async function startInner(root) {
  if (!document.getElementById("fvt-css")) {
    const st = document.createElement("style"); st.id = "fvt-css"; st.textContent = CSS; document.head.appendChild(st);
  }
  root.innerHTML = `
    <div class="fvt ${REDUCED ? "" : "fvt-anim"}">
      <p class="fvt-status" role="status" aria-live="polite">Loading face tracking…</p>
      <div class="fvt-grid">
        <div class="fvt-controls">
          <div class="fvt-cam"><canvas width="480" height="360" aria-label="Your camera, with a dot on your nose"></canvas>
            <div class="fvt-eyes" aria-live="off"><svg class="fvt-ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="14" stroke="rgb(255 255 255 / 0.25)"/><circle class="fvt-prog" cx="18" cy="18" r="14" stroke="#5eead4" stroke-dasharray="0 88" transform="rotate(-90 18 18)"/><circle class="fvt-dot" cx="18" cy="18" r="5" fill="#86efac" stroke="none"/></svg><span class="fvt-eyes-t">Eyes: –</span></div>
            <div class="fvt-badge" hidden></div>
          </div>
          <div class="fvt-row">
            <label>Speed <input type="range" min="0.2" max="3" step="0.1" value="1" data-k="sens"></label>
            <label>Blink sensitivity <input type="range" min="0" max="1" step="0.05" value="0.5" data-k="bsens"></label>
          </div>
          <div class="fvt-row">
            <label>Click with <select data-k="mode"><option>long blink</option><option>open mouth</option><option>dwell</option></select></label>
            <label><input type="checkbox" data-k="wink" checked> Wink = right click</label>
          </div>
          <div class="fvt-row">
            <button class="x-btn" type="button" data-a="recenter">Recenter</button>
            <button class="x-btn" type="button" data-a="calibrate">Calibrate blink</button>
            <button class="x-btn" type="button" data-a="voice">Voice demo</button>
            <button class="x-btn" type="button" data-a="stop">Stop camera</button>
          </div>
          <div class="fvt-log" aria-live="polite"></div>
        </div>
        <div class="fvt-play" aria-label="Play area: steer the round cursor with your nose and pop the balloons">
          <div class="fvt-score">Popped: 0</div>
          <svg class="fvt-cursor" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 2l7 19 2.6-7.4L20 11z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>
          <div class="fvt-hint">Look at the middle and press Recenter. Tilt your head to steer, close both eyes for half a second to pop a balloon.</div>
        </div>
      </div>
    </div>`;
  const $ = (s) => root.querySelector(s);
  const status = $(".fvt-status"), logEl = $(".fvt-log"), play = $(".fvt-play"), cur = $(".fvt-cursor");
  const canvas = $(".fvt-cam canvas"), g = canvas.getContext("2d"), badge = $(".fvt-badge");
  const prog = $(".fvt-prog"), dot = $(".fvt-dot"), eyesT = $(".fvt-eyes-t"), score = $(".fvt-score");
  const S = { sens: 1, bsens: 0.5, mode: "long blink", wink: true };
  const T = { clicks: [], eyes: [], frames: 0, faces: 0, started: performance.now(), baseline: null, last: null };
  const log = (m) => { const d = document.createElement("div"); d.textContent = m; logEl.prepend(d); while (logEl.children.length > 30) logEl.lastChild.remove(); };
  root.querySelectorAll("[data-k]").forEach((el) => el.addEventListener("input", () => {
    S[el.dataset.k] = el.type === "checkbox" ? el.checked : el.tagName === "SELECT" ? el.value : +el.value;
  }));

  // balloons
  let popped = 0, rightPops = 0;
  const balloons = [];
  let cx = 0.5, cy = 0.5;      // virtual cursor, 0..1 of the play area
  function spawn() {
    const b = document.createElement("div"); b.className = "fvt-balloon";
    b.style.background = COLORS[Math.floor(Math.random() * COLORS.length)];
    let x = 50, y = 50;
    for (let i = 0; i < 20; i++) {          // keep balloons apart and away from the cursor
      x = 12 + Math.random() * 76; y = 24 + Math.random() * 58;
      const far = balloons.every((o) => Math.hypot(parseFloat(o.style.left) - x, (parseFloat(o.style.top) - y) * 0.62) > 16);
      if (far && Math.hypot(x - cx * 100, (y - cy * 100) * 0.62) > 12) break;
    }
    b.style.left = x + "%"; b.style.top = y + "%";
    b.textContent = "Pop"; play.appendChild(b); balloons.push(b);
  }
  for (let i = 0; i < 3; i++) spawn();
  let frozenAt = null; const hist = [];
  function placeCursor() {
    const r = play.getBoundingClientRect();
    cur.style.transform = `translate(${cx * r.width - 3}px, ${cy * r.height - 2}px)`;
    balloons.forEach((b) => b.classList.toggle("hot", hit(b)));
  }
  function hit(b) {
    const r = play.getBoundingClientRect(), br = b.getBoundingClientRect();
    const x = r.left + cx * r.width, y = r.top + cy * r.height;
    return x >= br.left - 6 && x <= br.right + 6 && y >= br.top - 6 && y <= br.bottom + 6;
  }
  function click(kind) {
    const r = play.getBoundingClientRect();
    const p = document.createElement("div"); p.className = "fvt-pop";
    p.style.left = cx * r.width + "px"; p.style.top = cy * r.height + "px";
    if (kind === "right_click") p.style.borderColor = "#f0abfc";
    play.appendChild(p); setTimeout(() => p.remove(), 600);
    const b = balloons.find(hit);
    T.clicks.push({ t: +(performance.now() / 1000).toFixed(2), kind, hit: !!b });
    if (b) {
      balloons.splice(balloons.indexOf(b), 1); b.remove(); popped++; if (kind === "right_click") rightPops++; spawn();
      score.textContent = `Popped: ${popped}` + (rightPops ? ` (${rightPops} with a wink)` : "");
    }
    log(`${kind === "click" ? "click" : "right click"}${b ? " — pop!" : ""}`);
  }
  placeCursor();

  // camera + model
  let stream, landmarker, running = true, raf = 0, rec = null, stopped = false, errors = 0;
  const video = document.createElement("video"); video.playsInline = true; video.muted = true;
  const release = () => {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    try { landmarker && landmarker.close(); } catch (e) { /* ignore */ }
    landmarker = null;
  };
  const stop = (msg) => {
    if (stopped) return;            // the button and the voice "stop" can both call it
    stopped = true; running = false; cancelAnimationFrame(raf);
    release();
    if (rec) try { rec.stop(); } catch (e) { /* ignore */ }
    rec = null;
    status.textContent = (typeof msg === "string" ? msg + " " : "") + "Camera off. Press the button above to start again.";
    if (window.FVTry && window.FVTry.stop === stop) window.FVTry = null;
    root._fvt = null; root.dispatchEvent(new CustomEvent("fvt-stop", { detail: { msg: typeof msg === "string" ? msg : "" } }));
  };
  // 1.2 wired Stop camera only after the camera and the 15 MB model had loaded: pressing it while
  // "Loading…" did nothing and left the camera light on. Now it works from the first moment.
  root.querySelector('[data-a="stop"]').onclick = () => stop();
  const fail = (msg) => { running = false; release(); status.textContent = msg; return null; };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false });
  } catch (e) {
    return fail("The camera could not start (" + (e.name || e) + "). Allow the camera for this site and try again.");
  }
  if (stopped) { release(); return { stopped: true }; }
  stream.getVideoTracks().forEach((t) => t.addEventListener("ended", () => stop("The camera was disconnected or taken by another app.")));
  video.srcObject = stream;
  try { await video.play(); } catch (e) { return fail("The camera picture could not play (" + (e.name || e) + "). Try again."); }
  if (stopped) { release(); return { stopped: true }; }
  try {
    const { FilesetResolver, FaceLandmarker } = await import(`${MP_BASE}/vision_bundle.mjs`);
    const fs = await FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
    const opts = (delegate) => ({ baseOptions: { modelAssetPath: MODEL_URL, delegate }, runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true });
    try { landmarker = await FaceLandmarker.createFromOptions(fs, opts("GPU")); }
    catch (e) { landmarker = await FaceLandmarker.createFromOptions(fs, opts("CPU")); }
  } catch (e) {
    return fail("Face tracking could not load: " + e);
  }
  if (stopped) { release(); return { stopped: true }; }
  const blink = new BlinkDetector();
  const fx = new OneEuro(), fy = new OneEuro();
  let center = null, recenter = true, lastTs = -1, mouthSince = null, mouthStage = 0, lastClick = 0;
  let dwellAnchor = null, dwellSince = 0, dwellDone = false;
  blink.startCalibration(performance.now() / 1000, 2);
  status.textContent = "Keep your eyes open for 2 seconds (blink calibration), then look at the middle and press Recenter.";

  root.querySelector('[data-a="recenter"]').onclick = () => { recenter = true; cx = cy = 0.5; log("recentered"); };
  root.querySelector('[data-a="calibrate"]').onclick = () => { blink.startCalibration(performance.now() / 1000, 2); log("calibrating: keep your eyes open"); };
  root.querySelector('[data-a="voice"]').onclick = (ev) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { log("This browser has no speech recognition. The Windows app has its own offline voice."); return; }
    if (rec) { rec.stop(); rec = null; ev.target.textContent = "Voice demo"; return; }
    rec = new SR(); rec.continuous = true; rec.lang = "en-US"; rec.interimResults = false;
    rec.onresult = (e) => {
      const said = e.results[e.results.length - 1][0].transcript.trim().toLowerCase();
      let did = "no match";
      if (/\b(right click)\b/.test(said)) { click("right_click"); did = "right click"; }
      else if (/\b(click|pop)\b/.test(said)) { click("click"); did = "click"; }
      else if (/\b(recenter|re-center|center)\b/.test(said)) { recenter = true; cx = cy = 0.5; did = "recenter"; }
      else if (/\bcalibrate\b/.test(said)) { blink.startCalibration(performance.now() / 1000, 2); did = "calibrate"; }
      else if (/\bstop\b/.test(said)) { stop(); did = "stop"; }
      log(`browser speech heard “${said}” → ${did}`);
    };
    rec.onend = () => { if (rec && running) try { rec.start(); } catch (e) { /* ignore */ } };
    rec.start(); ev.target.textContent = "Stop voice demo";
    log("Voice demo on (browser speech). Say “click”, “right click”, “recenter” or “stop”.");
  };

  function setEyes(b) {
    const col = { open: "#86efac", closed: "#fcd34d", wink: "#f0abfc" }[b.eyes] || "#a3a3a3";
    dot.setAttribute("fill", col); prog.setAttribute("stroke", col);
    prog.setAttribute("stroke-dasharray", `${(b.progress * 88).toFixed(1)} 88`);
    eyesT.textContent = blink.calibrating ? "Calibrating…" : "Eyes: " + b.eyes;
  }

  function frame() {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (video.readyState < 2) return;
    const nowMs = performance.now(), now = nowMs / 1000;
    const ts = Math.max(lastTs + 1, Math.round(nowMs)); lastTs = ts;
    let res;
    try { res = landmarker.detectForVideo(video, ts); errors = 0; }
    catch (e) {
      if (++errors === 60) status.textContent = "Face tracking keeps failing in this browser (" + (e.message || e) + "). Try Chrome or Edge, or press Stop camera.";
      return;
    }
    T.frames++;
    blink.hold = 0.5; blink.sensitivity = S.bsens; blink.wink = S.wink;
    const W = canvas.width, H = canvas.height;
    g.save(); g.scale(-1, 1); g.drawImage(video, -W, 0, W, H); g.restore();
    let b, face = res.faceLandmarks && res.faceLandmarks.length;
    let mar = 0, jaw = 0, sx = 0, sy = 0;
    if (face) {
      T.faces++;
      const lm = res.faceLandmarks[0];
      const pts = lm.map((p) => [(1 - p.x) * video.videoWidth, p.y * video.videoHeight]);   // mirrored, like the app
      const nx = 1 - lm[1].x, ny = lm[1].y;
      sx = fx.filter(nx, now); sy = fy.filter(ny, now);
      if (recenter || !center) { center = [sx, sy]; recenter = false; }
      const bs = {}; (res.faceBlendshapes[0]?.categories || []).forEach((c) => (bs[c.categoryName] = c.score));
      const earR = eyeRatio(pts, RIGHT_EYE), earL = eyeRatio(pts, LEFT_EYE);
      mar = dist(pts[13], pts[14]) / (dist(pts[78], pts[308]) || 1); jaw = bs.jawOpen || 0;
      b = blink.update(now, true, earL, earR, bs.eyeBlinkLeft || 0, bs.eyeBlinkRight || 0);
      T.last = { earL, earR, bl: bs.eyeBlinkLeft, br: bs.eyeBlinkRight };
      g.fillStyle = "#14b8a6"; g.beginPath(); g.arc(nx * W, ny * H, 7, 0, 7); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 1.5; g.beginPath(); g.arc(nx * W, ny * H, 9, 0, 7); g.stroke();
      g.strokeStyle = "#ffc83c"; g.beginPath(); g.moveTo(center[0] * W - 7, center[1] * H); g.lineTo(center[0] * W + 7, center[1] * H);
      g.moveTo(center[0] * W, center[1] * H - 7); g.lineTo(center[0] * W, center[1] * H + 7); g.stroke();
    } else {
      b = blink.update(now, false);
      g.fillStyle = "#fff"; g.font = "16px system-ui"; g.fillText("Looking for your face…", 150, 340);
    }
    T.baseline = blink.baseline;
    if (!T.eyes.length || T.eyes[T.eyes.length - 1].e !== b.eyes) T.eyes.push({ t: +now.toFixed(2), e: b.eyes });
    setEyes(b);
    if (blink.calibrating === false && T.calDone !== true) { T.calDone = true; status.textContent = blink.baseline ? `Ready. Your open-eye level is ${blink.baseline.toFixed(2)}; a blink counts below ${blink.thresholds()[0].toFixed(2)}.` : "Ready (no calibration: face not seen clearly; using the standard level)."; }

    // move (joystick, same curve as the app; the play area stands in for a 1920 px wide screen)
    const r = play.getBoundingClientRect(), k = r.width / 1920;
    const freeze = b.freeze && (S.mode === "long blink" || b.eyes === "wink");
    if (b.started) {
      const old = hist.filter((h) => h[0] <= now - 0.15);
      frozenAt = old.length ? [old[old.length - 1][1], old[old.length - 1][2]] : [cx, cy];
      if (S.mode === "long blink" || b.eyes === "wink") [cx, cy] = frozenAt;
    }
    if (freeze && frozenAt) [cx, cy] = frozenAt;
    else if (face && center) {
      frozenAt = null;
      const dz = 0.012, speed = (d) => { const a = Math.abs(d) - dz; return a <= 0 ? 0 : Math.sign(d) * Math.pow(a * 60, 1.6) * 9 * S.sens; };
      cx = Math.min(1, Math.max(0, cx + speed(sx - center[0]) * k / r.width));
      cy = Math.min(1, Math.max(0, cy + speed((sy - center[1]) * 1.3) * k / r.height));
    }
    hist.push([now, cx, cy]); while (hist.length && hist[0][0] < now - 0.6) hist.shift();
    placeCursor();
    const canClick = now - lastClick >= 0.9;
    if (b.click && (b.click === "right_click" || S.mode === "long blink") && canClick) { lastClick = now; click(b.click); }
    if (face && S.mode === "open mouth") {
      if (mar > 0.45 || jaw > 0.55) {
        if (mouthSince === null) { mouthSince = now; mouthStage = 0; }
        const el = now - mouthSince;
        if (mouthStage === 0 && el >= 0.35 && canClick) { lastClick = now; click("click"); mouthStage = 1; }
        else if (mouthStage === 1 && el >= 1.9) { lastClick = now; click("right_click"); mouthStage = 2; }
      } else mouthSince = null;
    }
    if (face && S.mode === "dwell") {       // 1.2 also "dwelled" while no face was seen
      const p = [cx * 1920, cy * 1200];
      if (!dwellAnchor || dist(p, dwellAnchor) > 14) { dwellAnchor = p; dwellSince = now; dwellDone = false; }
      else if (!dwellDone && now - dwellSince >= 1 && canClick) { lastClick = now; click("click"); dwellDone = true; }
    }
    badge.hidden = !blink.calibrating; badge.textContent = "Calibrating: eyes open";
  }
  raf = requestAnimationFrame(frame);
  const api = { stop, stats: T, blink };
  root._fvt = api; window.FVTry = api;
  return api;
}
