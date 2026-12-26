/* Yathin Looops: Feedback + Report a problem button, on every app page.
   One tag per page: <script src="/looops-feedback.js" async></script>
   Optional: data-app="Name" (else taken from the page title), data-pos="br" (start bottom-right instead of bottom-left).
   Sends to the Yathin AI worker inbox (mode "osfb", src "web"); the worker stores it and emails the owner. No keys here. */
(function () {
  "use strict";
  if (window.__looopsFb) return; window.__looopsFb = 1;
  var W = "https://yathin-ai.yathinlooops.workers.dev", ERR = [], me = document.currentScript;
  function pushErr(s) { try { s = String(s).replace(/\s+/g, " ").slice(0, 300); if (s) { ERR.push(s); if (ERR.length > 20) ERR.shift() } } catch (x) { } }
  addEventListener("error", function (e) {
    if (e && e.message) pushErr(e.message + " @ " + String(e.filename || "").split("/").slice(-2).join("/") + ":" + (e.lineno || 0));
    else if (e && e.target && e.target !== window) pushErr("failed to load: " + String(e.target.src || e.target.href || e.target.tagName).slice(0, 200));
  }, true);
  addEventListener("unhandledrejection", function (e) { var r = e && e.reason; pushErr("unhandled promise: " + (r && (r.message || r.stack) || r)) });
  try { var ce = console.error; console.error = function () { try { pushErr("console.error: " + [].map.call(arguments, function (a) { return a && a.message ? a.message : typeof a === "object" ? JSON.stringify(a) : String(a) }).join(" ")) } catch (x) { } return ce.apply(console, arguments) } } catch (x) { }
  if (window.top !== window) return;   // inside a same-site frame (hub preview, OS demo): the outer page has its own button

  var LS = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch (x) { return null } };
  function kid() { return LS("yai-kid") === "1" || (document.body && (document.body.classList.contains("kid") || document.body.classList.contains("kids"))) }
  function appName() {
    var a = me && me.getAttribute("data-app"); if (a) return a;
    var p = location.pathname.replace(/\/index\.html$/, "/");
    if (p === "/" || p === "") return "Yathin Looops hub";
    var M = { "/os/try/": "Yathin OS demo", "/os/virtualbox/": "Yathin OS VirtualBox", "/os/": "Yathin OS", "/yathinai/": "Yathin AI", "/yathinai-next/": "Yathin AI", "/maker/site/": "Maker website", "/games/": "Game Center" };
    if (M[p]) return M[p];
    var t = (document.title || "").split(/\s+[–—|·-]\s+/)[0].trim();
    return (t || p.split("/").filter(Boolean)[0] || "Yathin Looops").slice(0, 60);
  }
  function pageUrl() {
    try { var u = new URL(location.href); u.hash = ""; var drop = []; u.searchParams.forEach(function (v, k) { if (/^(k|key|token|code|auth|sess|session|sig|pw|pass|password|t)$/i.test(k)) drop.push(k) }); drop.forEach(function (k) { u.searchParams.delete(k) }); return u.toString() } catch (x) { return location.origin + location.pathname }
  }
  function dark() {
    function lum(el) { if (!el) return null; var c = getComputedStyle(el).backgroundColor, m = c && c.match(/[\d.]+/g); if (!m || (m.length > 3 && +m[3] < 0.5)) return null; return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255 }
    var l = lum(document.body); if (l === null) l = lum(document.documentElement);
    if (l === null) return !!(window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches);
    return l < 0.45;
  }
  // client-side limits: 1 send per 20 s, 5 per 10 minutes, 10 per hour (the server also allows 10 an hour per network)
  function okToSend() {
    var now = Date.now(), a = []; try { a = JSON.parse(LS("looops-fb-sent") || "[]").filter(function (t) { return now - t < 36e5 }) } catch (x) { }
    if (a.length && now - a[a.length - 1] < 20e3) return "Please wait a few seconds before sending again.";
    if (a.filter(function (t) { return now - t < 6e5 }).length >= 5 || a.length >= 10) return "You've sent a lot already. Please try again later. Thank you!";
    return "";
  }
  function noteSent() { var now = Date.now(), a = []; try { a = JSON.parse(LS("looops-fb-sent") || "[]").filter(function (t) { return now - t < 36e5 }) } catch (x) { } a.push(now); LS("looops-fb-sent", JSON.stringify(a)) }

  var CSS = ":host{all:initial;position:fixed;z-index:2147483000;left:12px;bottom:12px;font:500 13px/1.3 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color-scheme:light dark}" +
    "@media print{:host{display:none!important}}" +
    "*{box-sizing:border-box;font:inherit}" +
    ".pill{display:flex;align-items:stretch;border-radius:999px;overflow:hidden;box-shadow:0 2px 10px rgba(0,0,0,.18);border:1px solid var(--bd);background:var(--bg);opacity:.9;transition:opacity .15s}" +
    ".pill:hover,.pill:focus-within{opacity:1}" +
    ".pill button{all:unset;cursor:pointer;padding:7px 11px;color:var(--fg);font-weight:600;font-size:12.5px;white-space:nowrap;display:flex;align-items:center;gap:5px}" +
    ".pill button:hover{background:var(--hv)}.pill button:focus-visible{outline:2px solid #4f7cff;outline-offset:-2px}" +
    ".pill .sep{width:1px;background:var(--bd)}" +
    ".pill .ico{display:none}" +
    ":host(.phone) .pill .fb,:host(.phone) .pill .sep,:host(.phone) .pill .rp{display:none}:host(.phone) .pill .ico{display:flex}" +
    ":host(.phone) .pill button{padding:0;width:40px;height:40px;justify-content:center;font-size:18px}" +
    ".panel{position:fixed;left:12px;bottom:60px;width:340px;max-width:calc(100vw - 24px);max-height:calc(100vh - 80px);overflow:auto;background:var(--bg);color:var(--fg);border:1px solid var(--bd);border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.28);padding:14px}" +
    ":host(.phone) .panel{left:0;right:0;bottom:0;width:auto;max-width:none;border-radius:18px 18px 0 0;max-height:85vh;padding:16px 16px calc(16px + env(safe-area-inset-bottom))}" +
    ":host(.right) .panel{left:auto;right:12px}" +
    ".hd{display:flex;align-items:center;gap:6px;margin-bottom:10px}.tabs{display:flex;gap:4px;flex:1;background:var(--hv);padding:3px;border-radius:999px}" +
    ".tabs button{all:unset;cursor:pointer;flex:1;text-align:center;padding:6px 8px;border-radius:999px;font-weight:600;font-size:13px;color:var(--mut)}.tabs button[aria-selected=true]{background:var(--bg);color:var(--fg);box-shadow:0 1px 3px rgba(0,0,0,.15)}" +
    ".x{all:unset;cursor:pointer;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:18px;color:var(--mut)}.x:hover{background:var(--hv)}" +
    "label{display:block;font-weight:600;font-size:12.5px;margin:10px 0 4px}.opt{font-weight:400;color:var(--mut)}" +
    "textarea,input[type=email]{width:100%;border:1px solid var(--bd);background:var(--in);color:var(--fg);border-radius:10px;padding:9px 10px;font-size:14px;outline:none}textarea{min-height:96px;resize:vertical}" +
    "textarea:focus,input:focus{border-color:#4f7cff;box-shadow:0 0 0 3px rgba(79,124,255,.2)}" +
    ".stars{display:flex;gap:2px}.stars button{all:unset;cursor:pointer;font-size:24px;line-height:1;padding:2px;color:var(--bd)}.stars button.on{color:#f5b301}.stars button:focus-visible{outline:2px solid #4f7cff;border-radius:4px}" +
    ".cats{display:grid;grid-template-columns:1fr 1fr;gap:6px}.cats button{all:unset;cursor:pointer;border:1px solid var(--bd);border-radius:10px;padding:8px;font-size:12.5px;color:var(--fg);text-align:left}.cats button[aria-pressed=true]{border-color:#4f7cff;background:rgba(79,124,255,.12);font-weight:600}" +
    ".note{font-size:11.5px;color:var(--mut);margin-top:8px}" +
    ".go{all:unset;cursor:pointer;display:block;text-align:center;margin-top:12px;background:#4f7cff;color:#fff;font-weight:700;border-radius:10px;padding:10px}.go[disabled]{opacity:.5;cursor:default}.go.red{background:#e5484d}" +
    ".msg{margin-top:8px;font-size:12.5px;min-height:1em}.msg.err{color:#e5484d}.done{text-align:center;padding:18px 4px}.done b{display:block;font-size:16px;margin:6px 0}" +
    ".hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}";

  function init() {
    if (document.getElementById("looops-fb")) return;
    var host = document.createElement("div"); host.id = "looops-fb"; host.setAttribute("data-nosnippet", "");
    var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    var st = document.createElement("style"); st.textContent = CSS; root.appendChild(st);
    var wrap = document.createElement("div"); root.appendChild(wrap);
    wrap.innerHTML = '<div class="pill" part="pill"><button class="fb" type="button" aria-label="Send feedback"><span aria-hidden="true">💬</span><span class="txt">Feedback</span></button><span class="sep"></span><button class="rp" type="button" aria-label="Report a problem"><span aria-hidden="true">🚩</span><span class="txt">Report</span></button><button class="ico" type="button" aria-label="Feedback or report a problem">💬</button></div>';
    document.body.appendChild(host);
    var $ = function (s) { return root.querySelector(s) }, panel = null, mode = "feedback", stars = 0, cat = "", sending = false;
    function theme() {
      var d = dark(), v = d ? { bg: "#1d1f24", fg: "#f2f3f5", mut: "#a3a8b3", bd: "#3a3e47", hv: "#2a2d34", in: "#15171b" } : { bg: "#ffffff", fg: "#1b1d22", mut: "#646a75", bd: "#d9dce2", hv: "#f1f2f5", in: "#fafbfc" };
      for (var k in v) host.style.setProperty("--" + k, v[k]);
    }
    function phone() { host.classList.toggle("phone", innerWidth < 600 || (innerWidth < 900 && matchMedia && matchMedia("(pointer:coarse)").matches)) }
    // stay off the page's own buttons: try a few spots, keep the first one with nothing clickable under it
    var SPOTS = [[12, 12], [12, 64], [12, 116], [12, 168], [12, 220]], start = me && me.getAttribute("data-pos") === "br";
    function interactive(el) {
      if (!el || el === host || el === document.body || el === document.documentElement) return false;
      var c = el.closest && el.closest("button,a[href],input,select,textarea,label,summary,[role=button],[role=tab],[role=slider],canvas,[onclick],[contenteditable=true],[tabindex]:not([tabindex='-1'])");
      if (!c) return false; var r = c.getBoundingClientRect(); if (r.width * r.height > innerWidth * innerHeight * 0.4) return false;
      if (document.documentElement.scrollHeight > innerHeight + 40) {   // a scrolling page: only fixed/sticky controls count (content scrolls past)
        for (var e = c; e && e !== document.body; e = e.parentElement) { var p = getComputedStyle(e).position; if (p === "fixed" || p === "sticky") return true }
        return false;
      }
      return true;
    }
    function blocked() {
      var r = host.getBoundingClientRect(), pts = [[r.left + 4, r.top + 4], [r.right - 4, r.top + 4], [r.left + 4, r.bottom - 4], [r.right - 4, r.bottom - 4], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]];
      host.style.visibility = "hidden"; var hit = false;
      for (var i = 0; i < pts.length && !hit; i++) hit = interactive(document.elementFromPoint(pts[i][0], pts[i][1]));
      host.style.visibility = ""; return hit;
    }
    function setSpot(s, right) { host.style.left = right ? "auto" : s[0] + "px"; host.style.right = right ? s[0] + "px" : "auto"; host.style.bottom = s[1] + "px"; host.classList.toggle("right", !!right) }
    var cur = -1;
    function place() {
      if (panel) return;
      var order = []; SPOTS.forEach(function (s) { order.push([s, start]) }); SPOTS.forEach(function (s) { order.push([s, !start]) });
      if (cur >= 0) { setSpot(order[cur][0], order[cur][1]); if (!blocked()) return }
      for (var i = 0; i < order.length; i++) { setSpot(order[i][0], order[i][1]); if (!blocked()) { cur = i; host.setAttribute("data-spot", i); return } }
      cur = 0; setSpot(order[0][0], order[0][1]); host.setAttribute("data-spot", "0!");
    }
    function close() { if (panel) { panel.remove(); panel = null; $(".pill").style.display = ""; place() } }
    function open(m) {
      mode = m; stars = 0; cat = ""; if (panel) panel.remove(); theme();
      var k = kid(); panel = document.createElement("div"); panel.className = "panel"; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "false"); panel.setAttribute("aria-label", "Feedback or report a problem");
      var C = k ? [["bug", "😕 Something is broken"], ["content", "😟 Something bad or scary"], ["scam", "🎭 Someone is tricking me"], ["other", "❓ Something else"]]
        : [["bug", "🐞 Bug"], ["content", "⚠️ Bad or unsafe content"], ["scam", "🎣 Scam"], ["other", "❓ Other"]];
      panel.innerHTML = '<div class="hd"><div class="tabs" role="tablist"><button type="button" role="tab" data-m="feedback">💬 Feedback</button><button type="button" role="tab" data-m="report">🚩 Report</button></div><button class="x" type="button" aria-label="Close">×</button></div><div class="body"></div>';
      var body = panel.querySelector(".body");
      function draw() {
        panel.querySelectorAll(".tabs button").forEach(function (b) { b.setAttribute("aria-selected", b.getAttribute("data-m") === mode) });
        if (mode === "feedback") body.innerHTML = '<label>How do you like ' + esc(appName()) + '? <span class="opt">(optional)</span></label><div class="stars" role="radiogroup" aria-label="Rating">' + [1, 2, 3, 4, 5].map(function (i) { return '<button type="button" role="radio" aria-checked="false" aria-label="' + i + ' star' + (i > 1 ? "s" : "") + '" data-s="' + i + '">★</button>' }).join("") + '</div>' +
          '<label for="t">' + (k ? "What do you want to tell us?" : "Your feedback") + '</label><textarea id="t" maxlength="4000" placeholder="' + (k ? "I like… / I wish…" : "What do you like? What should we add or change?") + '"></textarea>' +
          (k ? "" : '<label for="e">Email <span class="opt">(optional, only if you want a reply)</span></label><input id="e" type="email" maxlength="120" autocomplete="email" placeholder="you@example.com">') +
          '<input class="hp" tabindex="-1" aria-hidden="true" autocomplete="off" name="website"><button class="go" type="button">Send feedback</button><div class="msg" role="status"></div>';
        else body.innerHTML = '<label>' + (k ? "What's wrong?" : "What kind of problem?") + '</label><div class="cats">' + C.map(function (c) { return '<button type="button" aria-pressed="false" data-c="' + c[0] + '">' + c[1] + '</button>' }).join("") + '</div>' +
          '<label for="t">' + (k ? "Tell us what happened" : "What happened?") + '</label><textarea id="t" maxlength="4000" placeholder="' + (k ? "What did you see?" : "What did you do, what did you expect, what happened instead?") + '"></textarea>' +
          '<div class="note">' + (k ? "We also send the page name and your browser type so we can fix it. Ask a grown-up if something scared you." : "Also sent so we can fix it: this page's address, the app name, your browser, screen size and the last error messages from this page. No personal info.") + '</div>' +
          '<input class="hp" tabindex="-1" aria-hidden="true" autocomplete="off" name="website"><button class="go red" type="button">Send report</button><div class="msg" role="status"></div>';
        body.querySelectorAll(".stars button").forEach(function (b) { b.onclick = function () { stars = +b.getAttribute("data-s") === stars ? 0 : +b.getAttribute("data-s"); body.querySelectorAll(".stars button").forEach(function (x) { var on = +x.getAttribute("data-s") <= stars; x.classList.toggle("on", on); x.setAttribute("aria-checked", +x.getAttribute("data-s") === stars) }) } });
        body.querySelectorAll(".cats button").forEach(function (b) { b.onclick = function () { cat = b.getAttribute("data-c"); body.querySelectorAll(".cats button").forEach(function (x) { x.setAttribute("aria-pressed", x === b) }) } });
        body.querySelector(".go").onclick = send;
        setTimeout(function () { var t = body.querySelector("textarea"); if (t && innerWidth >= 600) t.focus() }, 30);
      }
      function send() {
        if (sending) return; var msg = body.querySelector(".msg"), t = body.querySelector("textarea").value.trim(), e = body.querySelector("#e"), hp = body.querySelector(".hp").value;
        function err(s) { msg.className = "msg err"; msg.textContent = s }
        if (mode === "report" && !cat) return err(k ? "Pick what's wrong first." : "Pick a kind of problem first.");
        if (t.length < 3) return err(mode === "report" ? "Please tell us what happened." : "Please write a few words.");
        var em = e ? e.value.trim() : ""; if (em && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/.test(em)) return err("That email doesn't look right (or leave it empty).");
        var lim = okToSend(); if (lim) return err(lim);
        sending = true; var go = body.querySelector(".go"); go.disabled = true; go.textContent = "Sending…"; msg.className = "msg"; msg.textContent = "";
        var d = { mode: "osfb", src: "web", kind: mode, text: t, stars: mode === "feedback" ? stars : 0, category: mode === "report" ? cat : "", email: mode === "feedback" ? em : "", kid: k, hp: hp,
          app: appName(), title: (document.title || "").slice(0, 120), url: pageUrl(), ua: navigator.userAgent, lang: navigator.language || "",
          screen: innerWidth + "x" + innerHeight + " @" + (window.devicePixelRatio || 1) + "x (screen " + screen.width + "x" + screen.height + ")", theme: dark() ? "dark" : "light",
          errors: mode === "report" ? ERR.slice(-20) : ERR.slice(-5) };
        fetch(W, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) }).then(function (r) { return r.json().catch(function () { return {} }).then(function (j) { return { s: r.status, j: j } }) }).then(function (x) {
          sending = false;
          if (x.s === 200 && x.j && x.j.ok) { noteSent(); window.__looopsFbLast = x.j; body.innerHTML = '<div class="done"><div style="font-size:30px">' + (mode === "report" ? "🚩" : "💛") + '</div><b>' + (mode === "report" ? "Thanks for reporting!" : "Thanks for the feedback!") + '</b>' + (mode === "report" ? (k ? "A grown-up at Yathin Looops will look at it." : "We'll look into it soon.") : (k ? "Yathin reads every message." : "Yathin reads every message.")) + '</div><button class="go" type="button">Close</button>'; body.querySelector(".go").onclick = close; return }
          go.disabled = false; go.textContent = mode === "report" ? "Send report" : "Send feedback";
          err(x.s === 429 ? "You've sent a lot already. Please try again later. Thank you!" : x.s === 413 ? "That's too long. Please make it shorter." : "Couldn't send right now. Please try again in a minute.");
        }).catch(function () { sending = false; go.disabled = false; go.textContent = mode === "report" ? "Send report" : "Send feedback"; err("Couldn't send. Check your internet and try again.") });
      }
      panel.querySelectorAll(".tabs button").forEach(function (b) { b.onclick = function () { mode = b.getAttribute("data-m"); stars = 0; cat = ""; draw() } });
      panel.querySelector(".x").onclick = close;
      panel.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); close() } e.stopPropagation() });
      panel.addEventListener("keyup", function (e) { e.stopPropagation() }); panel.addEventListener("keypress", function (e) { e.stopPropagation() });
      wrap.appendChild(panel); if (host.classList.contains("phone")) $(".pill").style.display = "none"; draw();
    }
    function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] }) }
    $(".fb").onclick = function () { open("feedback") }; $(".rp").onclick = function () { open("report") }; $(".ico").onclick = function () { open("feedback") };
    document.addEventListener("pointerdown", function (e) { if (panel && e.composedPath().indexOf(host) < 0 && !host.classList.contains("phone")) { var t = panel.querySelector("textarea"); if (t && !t.value.trim()) close() } }, true);
    theme(); phone(); place();
    var rt; addEventListener("resize", function () { clearTimeout(rt); rt = setTimeout(function () { phone(); place() }, 150) });
    [800, 2500, 6000, 12000].forEach(function (ms) { setTimeout(function () { theme(); place() }, ms) });
    setInterval(function () { if (!document.hidden) { theme(); place() } }, 5000);
    if (window.matchMedia) try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", theme) } catch (x) { }
    window.LooopsFeedback = { open: open, close: close };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
