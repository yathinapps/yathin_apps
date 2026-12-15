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
  function plus() { try { var c = JSON.parse(L.getItem("yai-plus-st") || "null"); return !!(c && c.u === L.getItem("yai-user") && c.s && c.s.plus) } catch (e) { return false } }

  var of = window.fetch.bind(window);
  window.fetch = function (u, o) {
    var url = typeof u === "string" ? u : (u && u.url) || "", m = /generativelanguage\.googleapis\.com\/v1beta\/models\/([^:?\/]+):generateContent/.exec(url);
    if (!m || eng() !== "yathin" || !o || typeof o.body !== "string") return of(u, o);
    var req; try { req = JSON.parse(o.body) } catch (e) { return of(u, o) }
    return of(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, signal: o.signal, body: JSON.stringify({ v: 2, mode: "gem", model: m[1], req: req, auth: sess(), plus: plus() }) });
  };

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
