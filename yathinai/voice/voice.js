/* Yathin AI Voice: "Hey Yathin" wake word (Web Speech API), quick skills on the device, everything else from Yathin AI.
   Alarms/reminders live in localStorage "yv-alarms" (Robot Studio's "set alarm" block adds to the same list). */
(function () {
  const $ = s => document.querySelector(s), L = localStorage;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const isSafari = /^((?!chrome|chromium|android|crios|edg|fxios).)*safari/i.test(navigator.userAgent);
  const WAKE = /\b(hey|hi|okay|ok|a|hay)[ ,]+(yathin|yatin|yathan|yeah thin|ya thin|nathan|within|yatheen|ya then)\b/i;
  const KIDBAD = /\b(sex|porn|nude|naked|kill|suicide|drug|weed|vape|alcohol|beer|gun|bomb|gambl|casino|dating|boyfriend|girlfriend)/i;
  const S = Object.assign({ wake: !!SR && !isSafari, kid: false, voice: "", rate: 1 }, JSON.parse(L.getItem("yv-settings") || "{}"));
  const saveS = () => L.setItem("yv-settings", JSON.stringify(S));
  let rec = null, mode = "off", awakeUntil = 0, speaking = false, history = [], ringing = null, sw = null;
  const orb = $("#orbWrap");
  const setOrb = c => { orb.className = c || (mode === "wake" ? "armed" : "") };
  const status = t => { $("#status").textContent = t };

  /* ---------------- sound ---------------- */
  let ac = null;
  function audio() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)() } catch (e) { } } if (ac && ac.state === "suspended") ac.resume(); return ac }
  function tone(f, at, dur, vol, type) { const a = audio(); if (!a) return; const o = a.createOscillator(), g = a.createGain(); o.type = type || "sine"; o.frequency.value = f; g.gain.setValueAtTime(0, a.currentTime + at); g.gain.linearRampToValueAtTime(vol || .25, a.currentTime + at + .02); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + at + dur); o.connect(g); g.connect(a.destination); o.start(a.currentTime + at); o.stop(a.currentTime + at + dur + .05) }
  const chime = () => { tone(880, 0, .25); tone(1320, .12, .35) };
  const melody = () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * .16, .3, .22, "triangle"));
  const alarmBeep = () => { [0, .25, .5].forEach(t => tone(988, t, .18, .3, "square")) };

  /* ---------------- speaking ---------------- */
  let voices = [];
  function loadVoices() {
    voices = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
    const sel = $("#sVoice"); sel.innerHTML = '<option value="">Default voice</option>' + voices.filter(v => /^en/i.test(v.lang)).map(v => `<option value="${v.name.replace(/"/g, "&quot;")}">${v.name} (${v.lang})</option>`).join("");
    sel.value = S.voice;
  }
  function say(text) {
    return new Promise(res => {
      text = String(text || "").replace(/[*#_`]+/g, "").replace(/\[(move|turn|stop|led)[^\]]*\]/gi, "").trim();
      if (!text || !window.speechSynthesis) return res();
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = voices.find(x => x.name === S.voice); if (v) u.voice = v;
      u.rate = S.rate || 1; speaking = true; setOrb("speaking"); pauseRec();
      const end = () => { speaking = false; setOrb(); resumeRec(); res() };
      u.onend = end; u.onerror = end;
      speechSynthesis.speak(u);
      setTimeout(() => { if (speaking && !speechSynthesis.speaking) end() }, 400 + text.length * 120);   // some browsers never fire onend
    });
  }
  window.yvSay = say;

  /* ---------------- alarms & reminders ---------------- */
  const loadA = () => { try { return JSON.parse(L.getItem("yv-alarms") || "[]") } catch (e) { return [] } };
  const saveA = a => { L.setItem("yv-alarms", JSON.stringify(a)); drawA() };
  const fmt = t => { const d = new Date(t), n = new Date(), tm = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); if (d.toDateString() === n.toDateString()) return tm; const tmr = new Date(n.getTime() + 864e5); if (d.toDateString() === tmr.toDateString()) return tm + " tomorrow"; return tm + " " + d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) };
  function addAlarm(at, text, kind) { const a = loadA(); const it = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), at: +at, text: text || "", kind: kind || "alarm" }; a.push(it); saveA(a); return it }
  window.yvAddAlarm = addAlarm;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const localISO = t => { const d = new Date(t - new Date(t).getTimezoneOffset() * 6e4); return d.toISOString().slice(0, 16) };
  let editing = null;
  function drawA() {
    const a = loadA().filter(x => x.kind !== "timer").sort((x, y) => x.at - y.at);
    $("#alarmList").innerHTML = a.length ? a.map(x => `<div class="it" data-id="${x.id}"><span class="k">${x.kind === "alarm" ? "⏰" : "📝"}</span><span class="tx">${fmt(x.at)}<small>${esc(x.text || (x.kind === "alarm" ? "Alarm" : "Reminder"))}</small></span><button data-e>Edit</button><button data-d aria-label="Delete">✕</button></div>`).join("") : '<div class="note">No alarms yet. Say “Hey Yathin, set an alarm for 7 AM”.</div>';
    $("#alarmList").querySelectorAll("[data-d]").forEach(b => b.onclick = () => { const id = b.closest(".it").dataset.id; saveA(loadA().filter(x => x.id !== id)) });
    $("#alarmList").querySelectorAll("[data-e]").forEach(b => b.onclick = () => { const x = loadA().find(y => y.id === b.closest(".it").dataset.id); if (!x) return; editing = x.id; $("#aKind").value = x.kind; $("#aAt").value = localISO(x.at); $("#aText").value = x.text; $("#aSave").textContent = "Save changes" });
    const tms = loadA().filter(x => x.kind === "timer").sort((x, y) => x.at - y.at);
    $("#timerList").innerHTML = tms.map(x => `<div class="it" data-id="${x.id}"><span class="k">⏲️</span><span class="tx">Timer <b id="tmr" data-at="${x.at}"></b><small>${esc(x.text || "")}</small></span><button data-d>Cancel</button></div>`).join("");
    $("#timerList").querySelectorAll("[data-d]").forEach(b => b.onclick = () => { const id = b.closest(".it").dataset.id; saveA(loadA().filter(x => x.id !== id)) });
    tick();
  }
  $("#addForm").onsubmit = e => {
    e.preventDefault(); const t = new Date($("#aAt").value).getTime(); if (!t) return;
    if (editing) { const a = loadA(); const x = a.find(y => y.id === editing); if (x) { x.at = t; x.kind = $("#aKind").value; x.text = $("#aText").value.trim() } saveA(a); editing = null; $("#aSave").textContent = "Add" }
    else addAlarm(t, $("#aText").value.trim(), $("#aKind").value);
    $("#aText").value = "";
  };
  function tick() {
    const now = Date.now();
    document.querySelectorAll("#tmr").forEach(el => { const s = Math.max(0, Math.round((+el.dataset.at - now) / 1000)); el.textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") });
    if (sw) { const s = (now - sw) / 1000; $("#swTime").textContent = Math.floor(s / 60) + ":" + (s % 60).toFixed(1).padStart(4, "0") }
    const a = loadA(), due = a.filter(x => x.at <= now);
    if (due.length && !ringing) { saveA(a.filter(x => x.at > now)); ring(due[0]) }
  }
  setInterval(tick, 250);
  window.addEventListener("storage", e => { if (e.key === "yv-alarms") drawA() });
  let ringT = null;
  function ring(x) {
    ringing = x; setOrb("ringing");
    const title = x.kind === "timer" ? "Time's up!" : x.kind === "reminder" ? "Reminder" : "Alarm";
    $("#ringTitle").textContent = title; $("#ringText").textContent = x.text || fmt(x.at); $("#ringBox").classList.add("on");
    const words = x.kind === "timer" ? "Your timer is done!" : x.kind === "reminder" ? "Reminder: " + (x.text || "it's time") : "It's " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + ". " + (x.text || "Time to wake up!");
    try { if (window.Notification && Notification.permission === "granted") navigator.serviceWorker && navigator.serviceWorker.ready.then(r => r.showNotification("Yathin AI · " + title, { body: x.text || words, icon: "icon-192.png", tag: x.id, requireInteraction: true })).catch(() => new Notification(title, { body: words })) } catch (e) { }
    let n = 0; const loop = () => { if (!ringing) return; alarmBeep(); if (n % 4 === 1) say(words); if (++n < 40) ringT = setTimeout(loop, 1500); else stopRing() }; loop();
  }
  function stopRing(snooze) {
    if (!ringing) return; clearTimeout(ringT); const x = ringing; ringing = null; $("#ringBox").classList.remove("on"); speechSynthesis && speechSynthesis.cancel(); setOrb();
    if (snooze) addAlarm(Date.now() + 5 * 6e4, x.text, x.kind === "timer" ? "reminder" : x.kind);
  }
  $("#ringStop").onclick = () => stopRing(); $("#ringSnooze").onclick = () => stopRing(true);
  function notifBtn() { const b = $("#notifBtn"); if (!window.Notification) { b.style.display = "none"; return } b.textContent = Notification.permission === "granted" ? "🔔 Notifications are on" : Notification.permission === "denied" ? "🔕 Notifications are blocked in browser settings" : "🔔 Turn on notifications"; b.disabled = Notification.permission !== "default" }
  $("#notifBtn").onclick = () => Notification.requestPermission().then(notifBtn);

  /* ---------------- time parsing ---------------- */
  const NUMW = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, half: .5 };
  const num = w => w in NUMW ? NUMW[w] : parseFloat(w);
  function parseWhen(s) {
    s = s.toLowerCase().replace(/\./g, ""); const now = new Date();
    let m = s.match(/\bin\s+(an?|half an?|\d+(?:\.\d+)?|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty|sixty)\s*(second|sec|minute|min|hour|hr)s?\b/);
    if (m) { const n = /half/.test(m[1]) ? .5 : num(m[1]); return new Date(now.getTime() + n * { s: 1e3, m: 6e4, h: 36e5 }[m[2][0]]) }
    let h, mi = 0;
    if (/\bnoon\b/.test(s)) h = 12; else if (/\bmidnight\b/.test(s)) h = 0;
    else {
      m = s.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a m|p m)\b/) || s.match(/\b(?:at|for)\s+(\d{1,2}):(\d{2})\b()/) || s.match(/\b(?:at|for)\s+(\d{1,2})\b(?!\s*(?:second|sec|minute|min|hour|hr))()/);
      if (!m) return null; h = +m[1]; mi = +(m[2] || 0); const ap = (m[3] || "").replace(" ", "");
      if (ap === "pm" && h < 12) h += 12; if (ap === "am" && h === 12) h = 0;
      if (!ap && h < 7 && !/:/.test(m[0])) h += 12;   // "remind me at 5" -> 5 PM
      if (h > 23 || mi > 59) return null;
    }
    const t = new Date(now); t.setHours(h, mi, 0, 0);
    if (/\btomorrow\b/.test(s) || t <= now) t.setDate(t.getDate() + 1);
    return t;
  }

  /* ---------------- math + units ---------------- */
  function calc(expr) {   // tiny safe calculator: numbers, + - * / % ^ ( ) and sqrt
    const tk = expr.match(/\d+(?:\.\d+)?|sqrt|[-+*/%^()]/g); if (!tk || tk.join("") !== expr.replace(/\s+/g, "")) return null; let i = 0;
    const peek = () => tk[i], eat = () => tk[i++];
    function prim() { const t = eat(); if (t === "(") { const v = add(); if (eat() !== ")") throw 0; return v } if (t === "-") return -prim(); if (t === "sqrt") { const v = prim(); return Math.sqrt(v) } if (/^\d/.test(t)) return parseFloat(t); throw 0 }
    function pow() { let v = prim(); if (peek() === "^") { eat(); v = Math.pow(v, pow()) } return v }
    function mul() { let v = pow(); while (["*", "/", "%"].includes(peek())) { const o = eat(), r = pow(); v = o === "*" ? v * r : o === "/" ? v / r : v % r } return v }
    function add() { let v = mul(); while (["+", "-"].includes(peek())) { const o = eat(), r = mul(); v = o === "+" ? v + r : v - r } return v }
    try { const v = add(); return i === tk.length && isFinite(v) ? v : null } catch (e) { return null }
  }
  const nice = v => { v = Math.round(v * 1000) / 1000; return Math.abs(v) >= 1e4 ? v.toLocaleString() : String(v) };
  function mathSkill(s) {
    let m = s.toLowerCase().replace(/what's/g, "what is").replace(/,/g, "").match(/(?:what is|calculate|how much is|what are)\s+(.+?)\??$/); if (!m) return null;
    let e = m[1].replace(/^(the|a)\s+/, "").replace(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+(\d+(?:\.\d+)?)/g, "($1/100*$2)").replace(/square root of\s*(\d+(?:\.\d+)?)/g, "sqrt($1)")
      .replace(/\bplus\b/g, "+").replace(/\bminus\b/g, "-").replace(/\b(times|multiplied by|x)\b/g, "*").replace(/\b(divided by|over)\b/g, "/").replace(/\bto the power of\b/g, "^").replace(/\bsquared\b/g, "^2").replace(/\bcubed\b/g, "^3").replace(/\bmod\b/g, "%").replace(/×/g, "*").replace(/÷/g, "/");
    if (!/\d/.test(e) || !/[-+*/%^]|sqrt/.test(e)) return null; const v = calc(e.replace(/\s+/g, "")); return v === null ? null : "That's " + nice(v) + ".";
  }
  const U = { length: { mm: .001, millimeter: .001, cm: .01, centimeter: .01, m: 1, meter: 1, metre: 1, km: 1e3, kilometer: 1e3, in: .0254, inch: .0254, ft: .3048, foot: .3048, feet: .3048, yard: .9144, yd: .9144, mile: 1609.344, mi: 1609.344 }, mass: { g: 1, gram: 1, kg: 1e3, kilogram: 1e3, kilo: 1e3, oz: 28.3495, ounce: 28.3495, lb: 453.592, pound: 453.592, ton: 907185, stone: 6350.29 }, volume: { ml: .001, milliliter: .001, l: 1, liter: 1, litre: 1, cup: .236588, pint: .473176, quart: .946353, gallon: 3.78541, tablespoon: .0147868, tbsp: .0147868, teaspoon: .00492892, tsp: .00492892 }, speed: { mph: .44704, kph: 1 / 3.6, "km/h": 1 / 3.6, "m/s": 1 }, time: { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, year: 31536000 } };
  function unit(u) {
    u = u.toLowerCase().trim().replace(/^degrees?\s+/, "");
    if (/^(c|celsius|centigrade)$/.test(u)) return ["temp", "c"]; if (/^(f|fahrenheit)$/.test(u)) return ["temp", "f"]; if (/^(k|kelvins?)$/.test(u)) return ["temp", "k"];
    for (const c of [u, u.replace(/es$/, ""), u.replace(/s$/, ""), u === "inches" ? "inch" : u, u === "feet" ? "foot" : u]) for (const d in U) if (c in U[d]) return [d, U[d][c]];
    return [null];
  }
  function convertSkill(s) {
    let l = s.toLowerCase().trim().replace(/\?$/, ""); const r = l.match(/how many\s+([a-z/ ]+?)\s+(?:are\s+)?in\s+(-?[\d.]+)\s*([a-z/ ]+)$/); if (r) l = `${r[2]} ${r[3]} to ${r[1]}`;
    const m = l.match(/(?:convert\s+)?(-?[\d.]+)\s*([a-z/ ]+?)\s+(?:to|in|into)\s+([a-z/ ]+?)$/); if (!m) return null;
    const n = +m[1], [da, fa] = unit(m[2]), [db, fb] = unit(m[3]); if (!da || da !== db) return null; let v;
    if (da === "temp") { const c = { c: n, f: (n - 32) * 5 / 9, k: n - 273.15 }[fa]; v = { c, f: c * 9 / 5 + 32, k: c + 273.15 }[fb] } else v = n * fa / fb;
    return `${m[1]} ${m[2].trim()} is about ${nice(v)} ${m[3].trim()}.`;
  }

  /* ---------------- weather (Open-Meteo, free, no key) ---------------- */
  const WMO = { 0: "clear", 1: "mostly clear", 2: "partly cloudy", 3: "cloudy", 45: "foggy", 48: "foggy", 51: "drizzly", 53: "drizzly", 55: "drizzly", 61: "rainy", 63: "rainy", 65: "very rainy", 66: "icy rain", 67: "icy rain", 71: "snowy", 73: "snowy", 75: "very snowy", 77: "snowy", 80: "showery", 81: "showery", 82: "stormy with showers", 85: "snow showers", 86: "snow showers", 95: "stormy", 96: "stormy with hail", 99: "stormy with hail" };
  const where = () => new Promise(res => { const c = JSON.parse(sessionStorage.getItem("yv-loc") || "null"); if (c) return res(c); if (!navigator.geolocation) return res(null); navigator.geolocation.getCurrentPosition(p => { const v = { lat: p.coords.latitude, lon: p.coords.longitude }; sessionStorage.setItem("yv-loc", JSON.stringify(v)); res(v) }, () => res(null), { timeout: 10000, maximumAge: 36e5 }) });
  async function weatherSkill(s) {
    const tomorrow = /tomorrow/.test(s), loc = await where();
    if (!loc) return "I need your location for the weather. Allow location for this page, then ask again.";
    const f = /^en-US/.test(navigator.language) ? "fahrenheit" : "celsius";
    try {
      const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=${f}&timezone=auto&forecast_days=2`)).json();
      const d = w.daily, u = "degrees";
      if (tomorrow) return `Tomorrow looks ${WMO[d.weather_code[1]] || "mixed"}, with a high of ${Math.round(d.temperature_2m_max[1])} and a low of ${Math.round(d.temperature_2m_min[1])} ${u}, and a ${d.precipitation_probability_max[1]} percent chance of rain.`;
      return `It's ${Math.round(w.current.temperature_2m)} ${u} and ${WMO[w.current.weather_code] || "mixed"} right now. Today's high is ${Math.round(d.temperature_2m_max[0])}, with a ${d.precipitation_probability_max[0]} percent chance of rain.`;
    } catch (e) { return "I couldn't get the weather right now." }
  }

  /* ---------------- skills ---------------- */
  const JOKES = ["Why did the robot go on vacation? It needed to recharge its batteries.", "What do you call a robot that takes the long way around? R2 detour.", "Why was the math book sad? It had too many problems.", "What do you call a sleeping dinosaur? A dino-snore.", "Why did the scarecrow win an award? He was outstanding in his field.", "What do you call a fake noodle? An impasta.", "Why can't you trust atoms? They make up everything.", "How do you organize a space party? You planet."];
  async function local(text) {
    const l = text.toLowerCase().replace(/[.!]+$/, "");
    if (/^(stop|cancel|never ?mind|be quiet|shut up|quiet)$/.test(l)) { stopRing(); speechSynthesis && speechSynthesis.cancel(); return "" }
    if (/\b(what time is it|what's the time|what is the time|current time|tell me the time)\b/.test(l)) return "It's " + new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + ".";
    if (/\b(what's the date|what is the date|what day is it|today's date|what's today)\b/.test(l)) return "Today is " + new Date().toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" }) + ".";
    if (/\b(weather|temperature outside|going to rain|is it cold|is it hot)\b/.test(l)) return weatherSkill(l);
    if (/\bopen\b.*\bdestin( time)?\b/.test(l)) { setTimeout(() => window.open("/destin/", "_blank"), 600); return "Opening Destin Time." }
    if (/\b(tell me a joke|joke)\b/.test(l)) return JOKES[Math.floor(Math.random() * JOKES.length)];
    if (/\b(play a sound|play a song|make a sound|beep|play some music)\b/.test(l)) { melody(); return "Here you go!" }
    if (/\b(what are my|list my|show my|do i have any|read my)\s+(alarms?|reminders?|timers?)\b/.test(l)) {
      const a = loadA().sort((x, y) => x.at - y.at); if (!a.length) return "You don't have any alarms, reminders or timers.";
      return "You have " + a.slice(0, 6).map(x => (x.kind === "alarm" ? "an alarm" : "a " + x.kind) + (x.kind === "timer" ? " ending at " : " at ") + fmt(x.at) + (x.text ? " to " + x.text : "")).join("; ") + ".";
    }
    if (/\b(cancel|delete|remove|turn off|clear|stop)\b.*\b(alarm|reminder|timer)s?\b/.test(l)) {
      const a = loadA(); if (/\ball\b/.test(l)) { saveA([]); return a.length ? `Done, I cleared ${a.length}.` : "There's nothing to cancel." }
      const t = parseWhen(l), kind = /timer/.test(l) ? "timer" : /alarm/.test(l) ? "alarm" : "reminder";
      const hit = a.find(x => t && new Date(x.at).getHours() === t.getHours() && new Date(x.at).getMinutes() === t.getMinutes()) || a.find(x => x.text && l.includes(x.text.toLowerCase())) || (!t ? a.filter(x => x.kind === kind).sort((x, y) => x.at - y.at)[0] : null);
      if (!hit) return "I couldn't find that one."; saveA(a.filter(x => x !== hit)); return `Okay, I cancelled the ${hit.kind} ${hit.kind === "timer" ? "ending at" : "at"} ${fmt(hit.at)}.`;
    }
    let m = l.match(/\b(?:set|start|make)\s+(?:a|an)?\s*(\d+(?:\.\d+)?|a|an|one|two|three|four|five|ten|fifteen|twenty|thirty|half an?)\s*(second|minute|hour)s?\s+timer\b/) || l.match(/\b(?:set|start)\s+(?:a|an)?\s*timer\s+(?:for\s+)?(\d+(?:\.\d+)?|a|an|one|two|three|four|five|ten|fifteen|twenty|thirty|half an?)\s*(second|sec|minute|min|hour)s?\b/);
    if (m) { const n = /half/.test(m[1]) ? .5 : num(m[1]), u = { s: "second", m: "minute", h: "hour" }[m[2][0]]; addAlarm(Date.now() + n * { second: 1e3, minute: 6e4, hour: 36e5 }[u], "", "timer"); return `Timer set for ${nice(n)} ${u}${n === 1 ? "" : "s"}.` }
    if (/\bstopwatch\b/.test(l)) {
      if (/\b(stop|pause|end)\b/.test(l)) { if (!sw) return "The stopwatch isn't running."; const s = (Date.now() - sw) / 1000; sw = null; $("#swRow").style.display = "none"; return s >= 60 ? `Stopwatch stopped at ${Math.floor(s / 60)} minutes and ${(s % 60).toFixed(1)} seconds.` : `Stopwatch stopped at ${s.toFixed(1)} seconds.` }
      sw = Date.now(); $("#swRow").style.display = ""; return "Stopwatch started.";
    }
    if (/\b(set|make|create)\b.*\balarm\b|\bwake me( up)?\b/.test(l)) { const t = parseWhen(l); if (!t) return "What time should I set the alarm for?"; addAlarm(t, "", "alarm"); return "Alarm set for " + fmt(t) + "." }
    if (/\bremind me\b/.test(l)) {
      const t = parseWhen(l); if (!t) return "When should I remind you? Try: remind me to stretch in 20 minutes.";
      let what = l.replace(/\bin\s+(an?|half an?|\d+(\.\d+)?|one|two|three|four|five|ten|fifteen|twenty|thirty|forty|fifty|sixty)\s*(second|sec|minute|min|hour|hr)s?\b|\btomorrow\b|\b(at|for)\s+\d{1,2}(:\d{2})?\s*(am|pm|a\.m\.|p\.m\.)?|\b\d{1,2}(:\d{2})?\s*(am|pm|a\.m\.|p\.m\.)|\bnoon\b|\bmidnight\b/g, "");
      what = what.replace(/^.*?remind me\s*(to|that|about)?\s*/, "").replace(/[\s.,?!]+$/, "").trim();
      addAlarm(t, what, "reminder"); return `Okay, I'll remind you${what ? " to " + what : ""} at ${fmt(t)}.`;
    }
    return convertSkill(text) || mathSkill(text);
  }
  async function ai(text) {
    if (S.kid && KIDBAD.test(text)) return "That's not a kids topic, so let's pick something else! How about animals, space, dinosaurs or a fun science fact?";
    const sys = { role: "system", content: "You are Yathin AI Voice, a friendly voice assistant made by Yathin Pedamallu. Your answer is read out loud: reply in 1 to 3 short, natural spoken sentences (under 60 words), plain text only, no markdown, lists, emoji, links or code. Today is " + new Date().toDateString() + ", local time " + new Date().toLocaleTimeString() + "." + (S.kid ? " The listener is a child: keep it kid-friendly, gentle and simple." : "") };
    history.push({ role: "user", content: text }); history = history.slice(-20);
    try { const t = await YAI.ask([sys, ...history], { kid: S.kid }); history.push({ role: "assistant", content: t }); return t || "Hmm, I didn't get an answer. Try again." }
    catch (e) { history.pop(); return e.message === "limit" ? "You've used up Yathin AI for now. Sign in with Google on Yathin AI to get more." : "I can't reach Yathin AI right now. Check your internet and try again." }
  }
  async function command(text) {
    text = String(text || "").trim(); if (!text) return;
    $("#heard").textContent = "“" + text + "”"; $("#reply").textContent = ""; setOrb("thinking"); status("Thinking…");
    let r = await local(text); if (r === null || r === undefined) r = await ai(text);
    $("#reply").textContent = r; status(mode === "wake" ? "Say “Hey Yathin”" : "Tap the orb to talk");
    setOrb(); if (r) await say(r);
    return r;
  }
  window.yvCommand = command;

  /* ---------------- listening ---------------- */
  function pauseRec() { if (rec && mode !== "off") { try { rec._paused = true; rec.abort() } catch (e) { } } }
  function resumeRec() { if (mode === "wake" && rec) setTimeout(() => { if (!speaking && mode === "wake") startWake() }, 300) }
  function startWake() {
    if (!SR) return; try { rec && rec.abort() } catch (e) { }
    rec = new SR(); rec.lang = navigator.language || "en-US"; rec.continuous = true; rec.interimResults = true; mode = "wake"; setOrb(); status("Say “Hey Yathin”");
    rec.onresult = e => {
      if (speaking) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i], t = r[0].transcript.trim(), m = t.match(WAKE);
        if (m && Date.now() > awakeUntil) { chime(); awakeUntil = Date.now() + 8000; setOrb("awake"); status("Listening…") }
        if (!r.isFinal) { if (Date.now() < awakeUntil) $("#heard").textContent = t; continue }
        const rest = m ? t.slice(m.index + m[0].length).replace(/^[\s,.]+/, "") : t;
        if (Date.now() < awakeUntil && rest) { awakeUntil = 0; command(rest) }
        else if (m) { awakeUntil = Date.now() + 8000 }
      }
    };
    rec.onerror = e => { if (e.error === "not-allowed" || e.error === "service-not-allowed") { mode = "off"; S.wake = false; saveS(); $("#sWake").checked = false; status("Microphone blocked. Allow it, or tap to talk.") } };
    rec.onend = () => { if (mode === "wake" && !speaking) setTimeout(() => { if (mode === "wake" && !speaking) try { rec.start() } catch (x) { } }, 250) };
    try { rec.start() } catch (e) { }
  }
  function stopWake() { mode = "off"; try { rec && rec.abort() } catch (e) { } setOrb(); status("Tap the orb to talk") }
  function tapToTalk() {
    audio(); if (ringing) { stopRing(); return } if (speaking) { speechSynthesis.cancel(); return }
    if (!SR) { $("#typeIn").focus(); status("Voice input isn't available in this browser. Type instead."); return }
    const wasWake = mode === "wake"; mode = "tap"; try { rec && rec.abort() } catch (e) { }
    const r = new SR(); rec = r; r.lang = navigator.language || "en-US"; r.continuous = false; r.interimResults = true;
    chime(); setOrb("awake"); status("Listening…"); let finalT = "";
    r.onresult = e => { let t = ""; for (let i = 0; i < e.results.length; i++) { t += e.results[i][0].transcript; if (e.results[i].isFinal) finalT = t } $("#heard").textContent = t };
    r.onerror = e => { if (e.error === "not-allowed") status("Microphone blocked. Allow it in the browser, or type below.") };
    r.onend = async () => { mode = wasWake ? "wake" : "off"; setOrb(); const t = finalT.replace(WAKE, "").replace(/^[\s,.]+/, "").trim(); if (t) await command(t); else status("I didn't catch that. Tap to try again."); if (wasWake && !speaking) startWake() };
    try { r.start() } catch (e) { }
  }
  orb.onclick = tapToTalk; orb.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tapToTalk() } };
  $("#talk").onclick = tapToTalk;
  $("#stopBtn").onclick = () => { stopRing(); speechSynthesis && speechSynthesis.cancel(); speaking = false; setOrb() };
  $("#typeRow").onsubmit = e => { e.preventDefault(); audio(); const v = $("#typeIn").value; $("#typeIn").value = ""; command(v) };

  /* ---------------- settings, account, install ---------------- */
  $("#sWake").checked = S.wake; $("#sKid").checked = S.kid; $("#sRate").value = S.rate;
  $("#sWake").onchange = e => { S.wake = e.target.checked; saveS(); S.wake ? startWake() : stopWake() };
  $("#sKid").onchange = e => { if (!e.target.checked && YAI.kid()) { e.target.checked = true; return } S.kid = e.target.checked; saveS() };
  $("#sVoice").onchange = e => { S.voice = e.target.value; saveS(); say("Hi! This is my voice.") };
  $("#sRate").onchange = e => { S.rate = +e.target.value; saveS() };
  $("#wakeNote").textContent = !SR ? "This browser can't listen for a wake word. Use Chrome or Edge, or type your question." : isSafari ? "Safari can't keep listening for “Hey Yathin”, so tap the orb to talk." : "The wake word works in Chrome and Edge while this page is open. Your browser's speech service turns your voice into text.";
  if (!SR || isSafari) { $("#sWake").disabled = true; S.wake = false }
  function acct() { const u = YAI.user(), el = $("#acct"); if (YAI.kid()) { S.kid = true; $("#sKid").checked = true } if (u) { el.innerHTML = '<span style="font-size:13px;color:#cfc3ea">' + esc(u) + "</span>"; return } el.innerHTML = '<div id="gb"></div>'; YAI.button($("#gb")) }
  YAI.onChange(acct); acct();
  let deferred = null; window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferred = e; $("#installBtn").style.display = "" });
  $("#installBtn").onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $("#installBtn").style.display = "none" };
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => { });
  if (window.speechSynthesis) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices }
  $("#hint").textContent = SR && !isSafari ? "Tip: say “Hey Yathin, set an alarm for 7 AM” or “Hey Yathin, what's the weather tomorrow?”" : "Tip: tap the orb and say “remind me to feed the dog at 5 PM”.";
  drawA(); notifBtn();
  if (S.wake) { status("Click anywhere to start listening for “Hey Yathin”"); const go = () => { removeEventListener("pointerdown", go, true); audio(); if (S.wake && mode !== "wake") startWake() }; addEventListener("pointerdown", go, true); try { startWake() } catch (e) { } }
  else status(SR ? "Tap the orb to talk" : "Type below to talk to Yathin AI");
})();
