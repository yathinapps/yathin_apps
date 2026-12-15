/* Yathin Looops: pick the AI brain for apps that use a Gemini key.
   "Gemini key" = the user's own key (as before). "Yathin AI" = no key needed: the same Gemini request goes to
   Yathin AI's brain instead, and the reply comes back in Gemini's shape, so the app itself doesn't change.
   Also adds an "AI+" button that opens Yathin AI (login first if needed) on the AI+ part of the profile. */
(function () {
  if (window.__yaiBrain) return; window.__yaiBrain = 1;
  var BRAIN = "https://yathin-ai.yathinlooops.workers.dev", EK = "ya-engine", PH = "yathin-ai-brain-no-key-needed",
    KEYS = ["ya-gemini-key", "plantdoc-key", "fridgechef-key"], L = localStorage;
  var me = document.currentScript, base = me && me.src ? me.src.replace(/[^\/]*$/, "") : "../";
  function eng() { try { return L.getItem(EK) === "yathin" ? "yathin" : "gemini" } catch (e) { return "gemini" } }
  function realKey() { try { var k = L.getItem("ya-gemini-key") || L.getItem("plantdoc-key") || L.getItem("fridgechef-key") || ""; return k === PH ? "" : k } catch (e) { return "" } }
  // apps check that a key exists before they ask; with Yathin AI there's nothing to paste, so a stand-in fills the slot
  function fill() { try { if (eng() === "yathin") { if (!realKey()) KEYS.forEach(function (k) { L.setItem(k, PH) }) } else KEYS.forEach(function (k) { if (L.getItem(k) === PH) L.removeItem(k) }) } catch (e) { } }
  fill();
  function user() { try { var u = L.getItem("yai-user"); return u && u !== "guest" ? u : "" } catch (e) { return "" } }
  function sess() { try { var s = JSON.parse(L.getItem("yai2-sess") || "null"); return s && s.u === L.getItem("yai-user") && s.x > Date.now() ? s.t : undefined } catch (e) { } }
  function plus() { try { if (L.getItem("yai-plus") === "1") return true; var c = JSON.parse(L.getItem("yai-plus-st") || "null"); return !!(c && c.u === L.getItem("yai-user") && c.s && c.s.plus) } catch (e) { return false } }

  var of = window.fetch.bind(window);
  window.fetch = function (u, o) {
    var url = typeof u === "string" ? u : (u && u.url) || "", m = /generativelanguage\.googleapis\.com\/v1beta\/models\/([^:?\/]+):generateContent/.exec(url);
    if (!m || eng() !== "yathin" || !o || typeof o.body !== "string") return of(u, o);
    var req; try { req = JSON.parse(o.body) } catch (e) { return of(u, o) }
    return of(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, signal: o.signal, body: JSON.stringify({ v: 2, mode: "gem", model: m[1], req: req, auth: sess(), plus: plus() }) }).then(function (r) { if (r.status === 429) r.clone().json().then(limitNote).catch(function () { }); return r });
  };

  // the Worker enforces Yathin AI's usage limits in every app; say so plainly when one is reached
  function limitNote(j) {
    if (!j || !(j.limit || /limit/.test(typeof j.error === "string" ? j.error : "")) || document.getElementById("yai-lim")) return;
    var t = j.resetAt ? new Date(j.resetAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : "";
    var img = j.error === "img_limit", d = document.createElement("div"); d.id = "yai-lim";
    d.style.cssText = "position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:99999;max-width:min(460px,calc(100% - 24px));background:#111;color:#fff;border-radius:18px;padding:14px 16px;font:14px/1.5 Geist,Inter,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.3)";
    d.innerHTML = "<b>" + (img ? "Picture limit reached" : "Yathin AI limit reached") + "</b><br>" + (t ? "It resets " + t + ". " : "") + "Remove limits with a one-time " + (plus() ? "$5.99" : "$15.99") + " unlock, " + (plus() ? "" : "get AI+, ") + "or switch to your own Gemini key." +
      '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">' + '<button data-a="u" style="all:unset;cursor:pointer;background:linear-gradient(90deg,#a855f7,#ec4899);color:#fff;font-weight:700;padding:7px 12px;border-radius:999px">♾️ No limits · ' + (plus() ? "$5.99" : "$15.99") + '</button>' + (plus() ? "" : '<button data-a="p" style="all:unset;cursor:pointer;background:#f5c518;color:#111;font-weight:700;padding:7px 12px;border-radius:999px">✨ AI+</button>') +
      '<button data-a="g" style="all:unset;cursor:pointer;background:#fff;color:#111;font-weight:600;padding:7px 12px;border-radius:999px">Use my Gemini key</button><button data-a="x" style="all:unset;cursor:pointer;padding:7px 10px;opacity:.7">Close</button></div>';
    d.onclick = function (e) { var a = e.target.getAttribute && e.target.getAttribute("data-a"); if (!a) return; d.remove(); if (a === "p") goPlus(); if (a === "u") unlimited(); if (a === "g") window.yaiBrain.set("gemini") };
    document.body.appendChild(d);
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
  window.yaiBrain = { engine: eng, set: function (v, quiet) { var was = eng(); L.setItem(EK, v === "yathin" ? "yathin" : "gemini"); fill(); draw(); if (!quiet && was !== eng() && !realKey()) location.reload() }, goPlus: goPlus };

  var css = document.createElement("style");
  css.textContent = ".yab{display:inline-flex;align-items:center;gap:4px;padding:3px;border-radius:999px;background:rgba(255,255,255,.92);border:1px solid rgba(0,0,0,.12);box-shadow:0 4px 18px rgba(0,0,0,.12);font:600 12px/1 Geist,Inter,system-ui,sans-serif;color:#111;vertical-align:middle}" +
    ".yab.fl{position:fixed;left:12px;bottom:12px;z-index:9990}.yab b{font-weight:600;padding:0 6px 0 8px;color:#555}" +
    ".yab button{all:unset;cursor:pointer;padding:6px 10px;border-radius:999px;white-space:nowrap}.yab button:focus-visible{outline:2px solid #6366f1}" +
    ".yab .on{background:#111;color:#fff}.yab .on.ya{background:linear-gradient(90deg,#a855f7,#ec4899,#38bdf8)}" +
    ".yab .pl{background:#fff8e1;color:#7a5a00;border:1px solid #f5c518;margin-left:2px}.yab .pl:hover{background:#fdeeb0}" +
    "@media (prefers-color-scheme:dark){.yab{background:rgba(24,24,27,.92);color:#eee;border-color:rgba(255,255,255,.15)}.yab b{color:#aaa}.yab .on{background:#eee;color:#111}}" +
    "html.is-app .yab.fl{bottom:calc(12px + env(safe-area-inset-bottom))}";
  var w;
  function draw() {
    if (!w) return; var e = eng();
    w.querySelector(".g").className = "g" + (e === "gemini" ? " on" : ""); w.querySelector(".y").className = "y ya" + (e === "yathin" ? " on" : "");
    w.querySelector(".pl").textContent = plus() ? "AI+ ✓" : "✨ AI+";
    w.title = e === "yathin" ? "Using Yathin AI: no API key needed" : "Using your own Gemini API key";
  }
  function mount() {
    if (w || !document.body) return; document.head.appendChild(css);
    w = document.createElement("div"); w.className = "yab"; w.setAttribute("role", "group"); w.setAttribute("aria-label", "AI brain");
    w.innerHTML = '<b>AI</b><button type="button" class="g">Gemini key</button><button type="button" class="y">Yathin AI</button><button type="button" class="pl">✨ AI+</button>';
    w.querySelector(".g").onclick = function () { window.yaiBrain.set("gemini") };
    w.querySelector(".y").onclick = function () { window.yaiBrain.set("yathin") };
    w.querySelector(".pl").onclick = goPlus;
    var kb = document.getElementById("ya-key-btn");
    if (kb && kb.parentNode) { w.style.marginLeft = "8px"; kb.parentNode.insertBefore(w, kb.nextSibling) } else { w.className += " fl"; document.body.appendChild(w) }
    draw();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
  addEventListener("storage", function (e) { if (e.key === EK || e.key === "yai-plus-st") draw() });
})();
