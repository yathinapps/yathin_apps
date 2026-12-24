/* Yathin Looops: pick the AI brain for apps that use a Gemini key.
   "Gemini key" = the user's own key (as before). "Yathin AI" = no key needed: the same Gemini request goes to
   Yathin AI's brain instead, and the reply comes back in Gemini's shape, so the app itself doesn't change.
   Also adds an "AI+" button that opens Yathin AI (login first if needed) on the AI+ part of the profile. */
(function () {
  if (window.__yaiBrain) return; window.__yaiBrain = 1;
  var BRAIN = "https://yathin-ai.yathinlooops.workers.dev", EK = "ya-engine", PH = "yathin-ai-brain-no-key-needed",
    KEYS = ["ya-gemini-key", "plantdoc-key", "fridgechef-key"], L = (function () { try { return window.localStorage } catch (e) { return { getItem: function () { return null }, setItem: function () { }, removeItem: function () { } } } })();
  var me = document.currentScript, base = me && me.src ? me.src.replace(/[^\/]*$/, "") : "../";
  function eng() { try { return L.getItem(EK) === "yathin" ? "yathin" : "gemini" } catch (e) { return "gemini" } }
  function realKey() { try { var k = L.getItem("ya-gemini-key") || L.getItem("plantdoc-key") || L.getItem("fridgechef-key") || ""; return k === PH ? "" : k } catch (e) { return "" } }
  // apps check that a key exists before they ask; with Yathin AI there's nothing to paste, so a stand-in fills the slot
  function fill() { try { if (eng() === "yathin") { if (!realKey()) KEYS.forEach(function (k) { L.setItem(k, PH) }) } else KEYS.forEach(function (k) { if (L.getItem(k) === PH) L.removeItem(k) }) } catch (e) { } }
  fill();
  function user() { try { var u = L.getItem("yai-user"); return u && u !== "guest" ? u : "" } catch (e) { return "" } }
  function sess() { try { var s = JSON.parse(L.getItem("yai2-sess") || "null"); return s && s.u === L.getItem("yai-user") && s.x > Date.now() ? s.t : undefined } catch (e) { } }
  // AI+ is decided by the server for the signed-in account; ya-account.js keeps the display copy (signed out = free tier)
  function plus() { try { return !!(window.YAAccount && window.YAAccount.plus() && !window.YAAccount.off()) } catch (e) { return false } }
  function plusOff() { try { return !!(window.YAAccount && window.YAAccount.off()) } catch (e) { return false } }
  (function () { if (window.YAAccount || document.querySelector('script[src*="ya-account.js"]')) return; var s = document.createElement("script"); s.src = base + "ya-account.js"; s.onload = function () { if (w && window.YAAccount) { window.YAAccount.mount(w); window.YAAccount.onChange(draw) } }; (document.head || document.documentElement).appendChild(s) })();

  var of = window.fetch.bind(window);
  window.fetch = function (u, o) {
    var url = typeof u === "string" ? u : (u && u.url) || "", m = /generativelanguage\.googleapis\.com\/v1beta\/models\/([^:?\/]+):generateContent/.exec(url);
    if (!m || eng() !== "yathin" || !o || typeof o.body !== "string") return of(u, o);
    var req; try { req = JSON.parse(o.body) } catch (e) { return of(u, o) }
    return of(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, signal: o.signal, body: JSON.stringify({ v: 2, mode: "gem", model: m[1], req: req, auth: sess(), plus: plus(), plusOff: plusOff() || undefined, app: window.YAI_APP, kind: window.YAI_KIND, cont: window.YAI_CONT || undefined }) }).then(function (r) { if (r.status === 429) r.clone().json().then(limitNote).catch(function () { }); return r });
  };

  // the Worker enforces Yathin AI's usage limits in every app; say so plainly when one is reached
  function limitNote(j) {
    if (j && j.maker && window.mk3 && window.mk3.limit) return window.mk3.limit(j);
    if (!j || !(j.limit || /limit/.test(typeof j.error === "string" ? j.error : "")) || document.getElementById("yai-lim")) return;
    var t = j.resetAt ? new Date(j.resetAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : "";
    var img = j.error === "img_limit", d = document.createElement("div"); d.id = "yai-lim";
    // Looops caps: a fixed wait from when the cap was hit; show a live countdown with seconds (server clock via j.now)
    var cdUntil = !img && j.looops && j.resetAt ? +j.resetAt : 0, skew = j.now ? j.now - Date.now() : 0;
    function cdFmt(ms) { var s = Math.max(0, Math.ceil(ms / 1e3)), dd = Math.floor(s / 86400); s -= dd * 86400; var h = Math.floor(s / 3600); s -= h * 3600; var m = Math.floor(s / 60); s -= m * 60; return (dd ? dd + "d " : "") + (dd || h ? h + "h " : "") + (dd || h || m ? m + "m " : "") + s + "s" }
    if (cdUntil) t = "";
    d.style.cssText = "position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:99999;max-width:min(460px,calc(100% - 24px));background:#111;color:#fff;border-radius:18px;padding:14px 16px;font:14px/1.5 Geist,Inter,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.3)";
    d.innerHTML = "<b>" + (img ? "Picture limit reached" : "Yathin AI limit reached") + "</b><br>" + (cdUntil ? 'Resets in <b class="yai-cd" style="font-variant-numeric:tabular-nums">' + cdFmt(cdUntil - Date.now() - skew) + "</b>" + (j.which === "month" ? " (week and month both start at zero)" : "") + ". " : "") + (t ? "It resets " + t + ". " : "") + "Remove limits with a one-time " + (plus() ? "$5.99" : "$15.99") + " unlock, " + (plus() ? "" : "get AI+, ") + "or switch to your own Gemini key." +
      '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">' + '<button data-a="u" style="all:unset;cursor:pointer;background:linear-gradient(90deg,#a855f7,#ec4899);color:#fff;font-weight:700;padding:7px 12px;border-radius:999px">♾️ No limits · ' + (plus() ? "$5.99" : "$15.99") + '</button>' + (plus() ? "" : '<button data-a="p" style="all:unset;cursor:pointer;background:#f5c518;color:#111;font-weight:700;padding:7px 12px;border-radius:999px">✨ AI+</button>') +
      '<button data-a="g" style="all:unset;cursor:pointer;background:#fff;color:#111;font-weight:600;padding:7px 12px;border-radius:999px">Use my Gemini key</button><button data-a="x" style="all:unset;cursor:pointer;padding:7px 10px;opacity:.7">Close</button></div>';
    d.onclick = function (e) { var a = e.target.getAttribute && e.target.getAttribute("data-a"); if (!a) return; d.remove(); if (a === "p") goPlus(); if (a === "u") unlimited(); if (a === "g") window.yaiBrain.set("gemini") };
    document.body.appendChild(d);
    if (cdUntil) { var ce = d.querySelector(".yai-cd"), ti = setInterval(function () { if (!d.isConnected) { clearInterval(ti); return } var l = cdUntil - Date.now() - skew; ce.textContent = cdFmt(l); if (l <= 0) { clearInterval(ti); d.remove() } }, 1000) }
  }

  function bill(body) { return of(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(Object.assign({ v: 2, mode: "billing", auth: sess() }, body)) }).then(function (r) { return r.json() }) }
  function unlimited() {   // one-time "No limits" unlock (Stripe's own page); needs a Google sign-in on Yathin AI
    if (!sess()) { goPlus(); return }
    bill({ op: "unlimited", ret: location.pathname.replace(/[^\/]*$/, ""), aiPlus: plus() || L.getItem("yai-plus") === "1" }).then(function (j) { if (j.url) location.href = j.url; else if (j.error === "already_unlimited") alert("You already have No limits."); else if (j.error === "under_18") alert("You need to be 18 or older. Ask a parent or guardian."); else goPlus() }).catch(goPlus);
  }
  (function () {   // back from Stripe: re-check with the server and say so
    var q = /[?&]unlimited=(done|cancel)/.exec(location.search); if (!q) return;
    try { history.replaceState(null, "", location.pathname + location.hash) } catch (e) { }
    if (q[1] !== "done" || !sess()) return;
    bill({ op: "status", fresh: true }).then(function (s) { try { L.setItem("yai-plus-st", JSON.stringify({ u: L.getItem("yai-user"), at: Date.now(), s: s })) } catch (e) { } if (s.unlimited) setTimeout(function () { alert("No limits unlocked! Yathin AI has no limits for you now, in every Yathin Looops app.") }, 300) }).catch(function () { });
  })();

  function goPlus() { var live = /(^|\.)yathinlooops\.pages\.dev$/.test(location.hostname), u = (live ? base : "https://yathinlooops.pages.dev/") + "yathinai/?plus=1"; if (live) location.href = u; else window.open(u, "_blank") }
  window.yaiBrain = { engine: eng, set: function (v, quiet) { var was = eng(); L.setItem(EK, v === "yathin" ? "yathin" : "gemini"); fill(); draw(); if (!quiet && was !== eng() && !realKey()) location.reload() }, goPlus: goPlus, plus: plus };

  var css = document.createElement("style");
  css.textContent = ".yab{display:inline-flex;align-items:center;gap:4px;padding:3px;border-radius:999px;background:rgba(255,255,255,.92);border:1px solid rgba(0,0,0,.12);box-shadow:0 4px 18px rgba(0,0,0,.12);font:600 12px/1 Geist,Inter,system-ui,sans-serif;color:#111;vertical-align:middle}" +
    ".yab.fl{position:fixed;left:12px;bottom:12px;z-index:9990}.yab b{font-weight:600;padding:0 6px 0 8px;color:#555}" +
    ".yab button{all:unset;cursor:pointer;padding:6px 10px;border-radius:999px;white-space:nowrap}.yab button:focus-visible{outline:2px solid #6366f1}" +
    ".yab .on{background:#111;color:#fff}.yab .on.ya{background:linear-gradient(90deg,#a855f7,#ec4899,#38bdf8)}" +
    ".yab .pl{background:#fff8e1;color:#7a5a00;border:1px solid #f5c518;margin-left:2px}.yab .pl:hover{background:#fdeeb0}" +
    "@media (prefers-color-scheme:dark){.yab{background:rgba(24,24,27,.92);color:#eee;border-color:rgba(255,255,255,.15)}.yab b{color:#aaa}.yab .on{background:#eee;color:#111}}" +
    "html.is-app .yab.fl{bottom:calc(12px + env(safe-area-inset-bottom))}" +
    "@media (max-width:640px){.yab:not(.fl){position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:9990;margin-left:0!important;max-width:calc(100vw - 24px);overflow-x:auto}}";
  var w;
  function draw() {
    if (!w) return; var e = eng();
    w.querySelector(".g").className = "g" + (e === "gemini" ? " on" : ""); w.querySelector(".y").className = "y ya" + (e === "yathin" ? " on" : "");
    w.querySelector(".pl").textContent = plus() ? "AI+ ✓" : "✨ AI+"; w.querySelector(".pl").style.display = plus() && window.YAAccount ? "none" : "";   // the account control shows AI+ ✓
    w.title = e === "yathin" ? "Using Yathin AI: no API key needed" : "Using your own Gemini API key";
  }
  function mount() {
    if (w || !document.body) return; document.head.appendChild(css);
    w = document.createElement("div"); w.className = "yab"; w.setAttribute("role", "group"); w.setAttribute("aria-label", "AI brain");
    w.innerHTML = '<b>AI</b><button type="button" class="g">Gemini key</button><button type="button" class="y">Yathin AI</button><button type="button" class="pl">✨ AI+</button>';
    w.querySelector(".g").onclick = function () { if (!realKey()) choose(true); else window.yaiBrain.set("gemini") };
    w.querySelector(".y").onclick = function () { window.yaiBrain.set("yathin") };
    w.querySelector(".pl").onclick = goPlus;
    var ch = document.createElement("button"); ch.type = "button"; ch.className = "ch"; ch.textContent = "Change"; ch.title = "Pick Yathin AI or Gemini"; ch.onclick = function () { choose(false) }; w.appendChild(ch);
    var kb = document.getElementById("ya-key-btn");
    if (kb && kb.parentNode) { w.style.marginLeft = "8px"; kb.parentNode.insertBefore(w, kb.nextSibling) } else { w.className += " fl"; document.body.appendChild(w) }
    if (window.YAAccount) { window.YAAccount.mount(w); window.YAAccount.onChange(draw) }   // Sign in with Yathin AI + AI+ status
    draw();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
  addEventListener("storage", function (e) { if (e.key === EK || e.key === "yai-plus-st") draw() });

  /* first visit: ask which AI to use (Yathin AI or Gemini with your own key). Change anytime with "Change". */
  var AK = "ya-engine-asked";
  function choose(keyStep) {
    if (document.getElementById("yac")) return; document.head.appendChild(css);
    var m = document.createElement("div"); m.id = "yac";
    m.innerHTML = '<div class="yac-b" role="dialog" aria-modal="true" aria-label="Pick your AI"><h3>Which AI should this app use?</h3><p class="yac-s">You can change it whenever you want with the <b>AI</b> switch on the page.</p>' +
      '<button type="button" class="yac-o yac-y"><span>✨</span><b>Yathin AI</b><small>Free, no API key needed. Just start.</small></button>' +
      '<button type="button" class="yac-o yac-g"><span>🔑</span><b>Gemini</b><small>Needs your own Gemini API key (free from Google).</small></button>' +
      '<div class="yac-k" hidden><label for="yac-in">Paste your Gemini API key</label><input id="yac-in" type="password" autocomplete="off" placeholder="AIza... or AQ..."><div class="yac-r"><a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener">Get a free key</a><button type="button" class="yac-save">Use Gemini</button></div><p class="yac-e" hidden>That key looks too short.</p></div></div>';
    document.body.appendChild(m);
    function done() { try { L.setItem(AK, "1") } catch (e) { } m.remove() }
    function showKey() { m.querySelector(".yac-k").hidden = false; m.querySelector(".yac-g").classList.add("on"); setTimeout(function () { m.querySelector("#yac-in").focus() }, 30) }
    m.querySelector(".yac-y").onclick = function () { done(); window.yaiBrain.set("yathin") };
    m.querySelector(".yac-g").onclick = function () { if (realKey()) { done(); window.yaiBrain.set("gemini") } else showKey() };
    m.querySelector(".yac-save").onclick = function () {
      var k = m.querySelector("#yac-in").value.trim(); if (k.length < 20) { m.querySelector(".yac-e").hidden = false; return }
      try { KEYS.forEach(function (x) { L.setItem(x, k) }) } catch (e) { } done(); var was = eng(); window.yaiBrain.set("gemini", true); location.reload();
    };
    m.querySelector("#yac-in").onkeydown = function (e) { if (e.key === "Enter") m.querySelector(".yac-save").click() };
    m.onclick = function (e) { if (e.target === m && L.getItem(AK)) m.remove() };
    if (keyStep) showKey();
  }
  window.yaiBrain.choose = choose;
  css.textContent += "#yac{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;font:15px/1.4 Geist,Inter,system-ui,sans-serif}" +
    ".yac-b{background:#fff;color:#111;border-radius:22px;padding:22px;max-width:420px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,.3)}.yac-b h3{margin:0 0 4px;font-size:21px}.yac-s{margin:0 0 14px;color:#555;font-size:14px}" +
    ".yac-o{all:unset;box-sizing:border-box;cursor:pointer;display:grid;grid-template-columns:40px 1fr;grid-template-rows:auto auto;column-gap:10px;width:100%;padding:14px;border:2px solid #e5e5ea;border-radius:16px;margin-bottom:10px}" +
    ".yac-o:hover,.yac-o.on{border-color:#111}.yac-o span{grid-row:1/3;font-size:28px;align-self:center}.yac-o b{font-size:16px}.yac-o small{color:#666;font-size:13px}" +
    ".yac-y b{background:linear-gradient(90deg,#a855f7,#ec4899,#38bdf8);-webkit-background-clip:text;background-clip:text;color:transparent}" +
    ".yac-k label{display:block;font-weight:600;font-size:13px;margin:4px 0 6px}.yac-k input{box-sizing:border-box;width:100%;padding:11px 12px;border:1px solid #d4d4d8;border-radius:12px;font:inherit}" +
    ".yac-r{display:flex;justify-content:space-between;align-items:center;margin-top:10px}.yac-r a{color:#2563eb;font-size:13px}.yac-save{all:unset;cursor:pointer;background:#111;color:#fff;font-weight:600;padding:9px 16px;border-radius:999px}.yac-e{color:#dc2626;font-size:13px;margin:8px 0 0}" +
    ".yab .ch{color:#555;text-decoration:underline;padding:6px 8px}" +
    "@media (prefers-color-scheme:dark){.yac-b{background:#18181b;color:#eee}.yac-s,.yac-o small{color:#aaa}.yac-o{border-color:#3f3f46}.yac-o:hover,.yac-o.on{border-color:#eee}.yac-k input{background:#27272a;color:#eee;border-color:#3f3f46}.yac-save{background:#eee;color:#111}.yab .ch{color:#aaa}}";
  function ask() { try { if (L.getItem(AK) || window.top !== window.self) return } catch (e) { return } choose(false) }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ask); else ask();
})();
