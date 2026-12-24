/* Yathin Looops: "Sign in with Yathin AI" for every app that uses Yathin AI.
   Same Google account + session as /yathinai/ (localStorage yai-user + yai2-sess on this site), so signing in once signs you in everywhere.
   Shows the account and its Yathin AI+ status as the server reports it ({mode:"plus", op:"status"}). AI+ is decided by the server only:
   the local copies here (ya-acct-plus, yai-plusfor, yai-plus) are a display cache, re-checked on every load.
   Signed out = the free tier, as before. Load: <script src="/ya-account.js" defer></script>  (yai-brain.js loads it by itself).
   Options: window.YA_ACCOUNT = { noUI: true } to only keep the AI+ cache in sync (the Yathin AI page draws its own);
   { css: "top:auto;bottom:12px;..." } to move the floating control (default top-right) where an app has its own buttons. */
(function () {
  if (window.YAAccount) return;
  var BRAIN = "https://yathin-ai.yathinlooops.workers.dev", L = (function () { try { var s = window.localStorage; s.getItem("x"); return s } catch (e) { var m = {}; return { getItem: function (k) { return k in m ? m[k] : null }, setItem: function (k, v) { m[k] = String(v) }, removeItem: function (k) { delete m[k] } } } })(), CK = "ya-acct-plus", subs = [];
  var me = document.currentScript, base = me && me.src ? me.src.replace(/[^\/]*$/, "") : "/";
  var opt = window.YA_ACCOUNT || {};
  function g(k) { try { return L.getItem(k) } catch (e) { return null } }
  function js(k, d) { try { return JSON.parse(g(k) || "null") || d } catch (e) { return d } }
  function sess() { var s = js("yai2-sess", null); return s && s.u === g("yai-user") && s.x > Date.now() ? s.t : undefined }
  function user() { var u = g("yai-user"); return u && u !== "guest" && sess() ? u : "" }
  function cached() { var c = js(CK, null); return c && c.u === user() && user() ? c.p : null }
  function plus() { var p = cached(); return !!(p && p.active && (!p.until || p.until > Date.now())) }
  function off() { var u = user(); return !!(u && js("yai-plusoff", {})[u]) }   // the user switched themselves to Free in Yathin AI
  function apply(p) {   // store the server's answer (the only thing that turns AI+ on in the apps' display)
    var u = user(); if (!u || !p || typeof p.active !== "boolean") return;
    try {
      L.setItem(CK, JSON.stringify({ u: u, at: Date.now(), p: { active: p.active, source: p.source || "", until: p.until || 0 } }));
      var m = js("yai-plusfor", {}); if (p.active) m[u] = 1; else delete m[u]; L.setItem("yai-plusfor", JSON.stringify(m));
      if (p.active && !off()) L.setItem("yai-plus", "1"); else L.removeItem("yai-plus");
    } catch (e) { }
    emit();
  }
  function clear() {   // no verified session: no AI+ (an old device-only AI+ mark is dropped too)
    try { L.removeItem(CK); L.removeItem("yai-plus"); var u = g("yai-user"), m = js("yai-plusfor", {}); if (u && m[u]) { delete m[u]; L.setItem("yai-plusfor", JSON.stringify(m)) } } catch (e) { } emit()
  }
  var busy = null;
  function refresh() {
    if (!sess()) { var u0 = g("yai-user"); if (g("yai-plus") === "1" || g(CK) || (u0 && js("yai-plusfor", {})[u0])) clear(); else emit(); return Promise.resolve(null) }
    if (busy) return busy;
    busy = fetch(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ v: 2, mode: "plus", op: "status", auth: sess() }) })
      .then(function (r) { return r.json().then(function (j) { if (r.ok && j.plus) apply(j.plus); else if (r.status === 401) { try { L.removeItem("yai2-sess") } catch (e) { } clear() } return j.plus || null }) })
      .catch(function () { return null }).then(function (x) { busy = null; return x });
    return busy;
  }
  function emit() { subs.forEach(function (f) { try { f() } catch (e) { } }); draw() }
  function signIn(el) {   // Google's own button (via /yathinai/yai-signin.js)
    function go() { window.YAI.onChange(function () { refresh(); closeBox() }); window.YAI.button(el) }
    if (window.YAI && window.YAI.button) return go();
    var s = document.createElement("script"); s.src = base + "yathinai/yai-signin.js"; s.onload = go; document.head.appendChild(s);
  }
  function signOut() { try { L.removeItem("yai2-sess"); L.setItem("yai-user", "guest"); L.removeItem("yai-kid") } catch (e) { } clear() }
  var fmt = function (t) { return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) };
  function planLine() {
    var p = cached(); if (!user()) return "Not signed in: free tier.";
    if (!plus()) return "Free plan.";
    var src = { trial: "free trial", "os-trial": "Yathin OS trial", invite: "invite reward", admin: "gift", purchase: "plan" }[p.source] || "plan";
    return "Yathin AI+ (" + src + ")" + (p.until ? (p.source === "purchase" ? ", renews or ends " : " until ") + fmt(p.until) : "") + "." + (off() ? " Switched to Free in Yathin AI." : "");
  }
  // ---- the small control ----
  var css = ".yaacc{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;background:rgba(255,255,255,.94);border:1px solid rgba(0,0,0,.14);box-shadow:0 4px 18px rgba(0,0,0,.12);font:600 12px/1 Geist,Inter,system-ui,sans-serif;color:#111;white-space:nowrap}" +
    ".yaacc.fl{position:fixed;right:12px;top:12px;z-index:9991}.yaacc .yp{color:#7a5a00;background:#fff3c4;border-radius:999px;padding:2px 6px}.yab .yaacc{box-shadow:none;border:0;background:transparent;padding:6px 8px}.yab.fl{max-width:calc(100vw - 24px);overflow-x:auto;scrollbar-width:none}@media (max-width:480px){.yab>b,.yab .yaacc .lb{display:none}.yab button{padding:6px 7px!important}}" +
    "#yaaccBox{position:fixed;right:12px;top:52px;z-index:99998;width:min(320px,calc(100% - 24px));background:#fff;color:#111;border-radius:18px;padding:16px;box-shadow:0 18px 50px rgba(0,0,0,.28);font:14px/1.45 Geist,Inter,system-ui,sans-serif}" +
    "#yaaccBox b{font-size:15px}#yaaccBox p{margin:6px 0 10px;color:#444}#yaaccBox .r{display:flex;gap:8px;flex-wrap:wrap}#yaaccBox button{all:unset;cursor:pointer;padding:7px 12px;border-radius:999px;border:1px solid #ddd;font-weight:600;font-size:13px}#yaaccBox button.k{background:#111;color:#fff;border-color:#111}#yaaccBox button.au{background:#f5c518;border-color:#f5c518}" +
    "@media (prefers-color-scheme:dark){.yaacc{background:rgba(24,24,27,.94);color:#eee;border-color:rgba(255,255,255,.15)}#yaaccBox{background:#1c1c1f;color:#eee}#yaaccBox p{color:#bbb}#yaaccBox button{border-color:#444}}" +
    "html.is-app .yaacc.fl{top:calc(12px + env(safe-area-inset-top))}";
  var btn;
  function draw() {
    if (!btn) return; var u = user();
    btn.innerHTML = ""; var inBar = !btn.classList.contains("fl"), ic = document.createElement("span"), t = document.createElement("span");
    ic.textContent = "👤"; btn.appendChild(ic); t.className = "lb";
    t.textContent = u ? (g("yai-name") || u.split("@")[0]).slice(0, inBar ? 12 : 18) : (inBar ? "Sign in" : "Sign in with Yathin AI"); btn.appendChild(t);
    if (u) { var s = document.createElement("span"); s.className = plus() && !off() ? "yp" : ""; s.textContent = plus() && !off() ? "AI+ ✓" : "Free"; btn.appendChild(s) }
    btn.setAttribute("aria-label", u ? "Yathin AI account" : "Sign in with Yathin AI"); btn.title = u ? u + " · " + planLine() : "Sign in to use your Yathin AI+ here. Without signing in you get the free tier.";
  }
  function closeBox() { var b = document.getElementById("yaaccBox"); if (b) b.remove() }
  function openBox() {
    if (document.getElementById("yaaccBox")) return closeBox();
    var b = document.createElement("div"); b.id = "yaaccBox"; if (btn && (!btn.classList.contains("fl") || opt.css)) { var rc = btn.getBoundingClientRect(); b.style.right = "auto"; b.style.left = Math.max(12, Math.min(rc.left, innerWidth - 332)) + "px"; if (rc.top < innerHeight / 2) { b.style.top = (rc.bottom + 8) + "px" } else { b.style.top = "auto"; b.style.bottom = (innerHeight - rc.top + 8) + "px" } } b.setAttribute("role", "dialog"); b.setAttribute("aria-label", "Yathin AI account");
    var u = user();
    if (!u) {
      b.innerHTML = "<b>Sign in with Yathin AI</b><p>Use the same Google account as Yathin AI. Your Yathin AI+ works here only when you're signed in. Without signing in you get the free tier.</p><div class=g></div><div class=r style=margin-top:10px><button type=button class=x>Not now</button></div>";
      document.body.appendChild(b); signIn(b.querySelector(".g"));
    } else {
      b.innerHTML = "<b></b><p></p><div class=r>" + (plus() ? "" : "<button type=button class=au>✨ Get AI+</button>") + "<button type=button class=rf>Refresh</button><button type=button class=so>Sign out</button><button type=button class=x>Close</button></div>";
      b.querySelector("b").textContent = u; b.querySelector("p").textContent = planLine();
      document.body.appendChild(b);
      var au = b.querySelector(".au"); if (au) au.onclick = function () { location.href = base + "yathinai/?plus=1" };
      b.querySelector(".rf").onclick = function () { refresh().then(function () { var p = b.querySelector("p"); if (p) p.textContent = planLine() }) };
      b.querySelector(".so").onclick = function () { signOut(); closeBox() };
    }
    b.querySelector(".x").onclick = closeBox;
  }
  function mount(host) {   // host = an element to put the control in (yai-brain's AI switch); otherwise it floats top-right
    if (opt.noUI || !document.body) return;
    if (!btn) { var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st); btn = document.createElement("button"); btn.type = "button"; btn.className = "yaacc"; btn.onclick = openBox }
    if (host) { btn.classList.remove("fl"); host.appendChild(btn) } else if (!btn.parentNode) { btn.classList.add("fl"); if (opt.css) btn.style.cssText = opt.css; document.body.appendChild(btn) }
    draw();
  }
  window.YAAccount = { sess: sess, user: user, plus: plus, off: off, refresh: refresh, apply: apply, signOut: signOut, mount: mount, open: openBox, planLine: planLine, onChange: function (f) { subs.push(f) } };
  // every Yathin AI answer that carries the server's AI+ answer keeps the cache honest
  var of = window.fetch.bind(window);
  window.fetch = function (u, o) {
    var p = of(u, o);
    try { if (String(typeof u === "string" ? u : (u && u.url) || "").indexOf(BRAIN) === 0 && o && typeof o.body === "string" && /"auth":"/.test(o.body) && !/"mode":"(plus|billing|auth)"/.test(o.body))
      p.then(function (r) { r.clone().text().then(function (t) { var j = null; try { j = t.indexOf("data:") === 0 ? JSON.parse(t.split("\n")[0].slice(5)) : JSON.parse(t) } catch (e) { } if (j && j.plus && typeof j.plus === "object") apply(j.plus) }).catch(function () { }) }).catch(function () { }) } catch (e) { }
    return p;
  };
  addEventListener("storage", function (e) { if (e.key === "yai2-sess" || e.key === "yai-user") refresh(); else if (e.key === CK) emit() });
  function boot() { if (!opt.noUI && !document.querySelector(".yab")) setTimeout(function () { if (!btn) mount() }, 400); refresh() }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
