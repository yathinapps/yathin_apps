/* Yathin AI thinking animations: one small themed CSS/SVG animation per mode + a rotating status line.
   YTH.el(kind, steps?) -> element (role=status). YTH.html(kind, text) -> HTML string. YTH.set(el, text) locks the line.
   YTH.kind({mode, q, pic, kid}) picks the animation. Light + dark (night theme), prefers-reduced-motion = still picture. */
(function () {
  "use strict";
  if (window.YTH) return;
  var CSS = "" +
    ".thk{--ink:#475569;--soft:rgba(71,85,105,.28);--a1:#7c3aed;--a2:#ec4899;--a3:#06b6d4;--a4:#f59e0b;align-self:flex-start;flex:none;display:inline-flex;align-items:center;gap:12px;box-sizing:border-box;height:60px;min-width:212px;max-width:92%;padding:8px 20px 8px 10px;border-radius:999px;background:rgba(255,255,255,.82);border:1px solid rgba(90,110,140,.18);box-shadow:0 2px 12px rgba(30,50,80,.07);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);color:var(--ink);font:500 15.5px/1.25 Geist,system-ui,sans-serif;animation:thkIn .18s ease-out;overflow:hidden}" +
    "body[data-theme=night] .thk,.thk.dark{--ink:#e2e8f0;--soft:rgba(226,232,240,.3);--a1:#a78bfa;--a2:#f472b6;--a3:#22d3ee;--a4:#fbbf24;background:rgba(15,23,42,.78);border-color:rgba(255,255,255,.14);box-shadow:0 2px 14px rgba(0,0,0,.35)}" +
    ".thk-ic{flex:none;width:44px;height:44px;display:grid;place-items:center;border-radius:50%;background:rgba(124,58,237,.07)}body[data-theme=night] .thk-ic,.thk.dark .thk-ic{background:rgba(167,139,250,.12)}" +
    ".thk-ic svg{width:40px;height:40px;overflow:visible}.thk-ic svg *{transform-box:fill-box;transform-origin:center}.thk-ic svg [transform]{transform-box:view-box;transform-origin:0 0}" +
    ".thk-tx{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}.thk-tx.sw{animation:thkTx .35s ease-out}" +
    "@keyframes thkIn{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}@keyframes thkTx{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}" +
    /* chat: orb breathing + dots */
    ".k-orb{animation:thkBreath 2.2s ease-in-out infinite}.k-dot{animation:thkDot 1.2s ease-in-out infinite}.k-dot:nth-of-type(2){animation-delay:.2s}.k-dot:nth-of-type(3){animation-delay:.4s}" +
    "@keyframes thkBreath{0%,100%{transform:scale(.86);opacity:.85}50%{transform:scale(1.06);opacity:1}}@keyframes thkDot{0%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-2.5px)}}" +
    /* search: magnifier sweeping over lines */
    ".k-mag{animation:thkSweep 2.4s ease-in-out infinite}.k-ln{animation:thkLn 2.4s ease-in-out infinite}.k-ln:nth-of-type(2){animation-delay:.3s}.k-ln:nth-of-type(3){animation-delay:.6s}" +
    "@keyframes thkSweep{0%,100%{transform:translate(-9px,-3px)}50%{transform:translate(9px,5px)}}@keyframes thkLn{0%,100%{opacity:.35}50%{opacity:.9}}" +
    /* shop: cart rolling */
    ".k-cart{animation:thkRoll 1.6s ease-in-out infinite}.k-wh{animation:thkSpin .8s linear infinite}.k-road{stroke-dasharray:4 5;animation:thkRoad .6s linear infinite}" +
    "@keyframes thkRoll{0%,100%{transform:translateX(-3px)}50%{transform:translateX(3px) rotate(-3deg)}}@keyframes thkSpin{to{transform:rotate(360deg)}}@keyframes thkRoad{to{stroke-dashoffset:-9}}" +
    /* code: brackets + typing lines + blinking cursor */
    ".k-ty{animation:thkType 2.4s steps(6) infinite}.k-ty2{animation-delay:.6s}.k-cur{animation:thkBlink .9s steps(1) infinite}" +
    "@keyframes thkType{0%{transform:scaleX(0)}60%,100%{transform:scaleX(1)}}@keyframes thkBlink{50%{opacity:0}}" +
    ".k-ty,.k-ty2{transform-origin:left center!important}" +
    /* 3D: rotating wire cube (CSS 3D) */
    ".k-cube{width:20px;height:20px;position:relative;transform-style:preserve-3d;animation:thkCube 3.2s linear infinite}.k-cube i{position:absolute;inset:0;border:1.8px solid var(--a1);border-radius:2px;background:rgba(124,58,237,.06)}" +
    ".k-cube i:nth-child(1){transform:translateZ(10px)}.k-cube i:nth-child(2){transform:rotateY(180deg) translateZ(10px)}.k-cube i:nth-child(3){transform:rotateY(90deg) translateZ(10px);border-color:var(--a2)}.k-cube i:nth-child(4){transform:rotateY(-90deg) translateZ(10px);border-color:var(--a2)}.k-cube i:nth-child(5){transform:rotateX(90deg) translateZ(10px);border-color:var(--a3)}.k-cube i:nth-child(6){transform:rotateX(-90deg) translateZ(10px);border-color:var(--a3)}" +
    ".thk-ic.c3d{perspective:120px}@keyframes thkCube{from{transform:rotateX(-24deg) rotateY(0)}to{transform:rotateX(-24deg) rotateY(360deg)}}" +
    /* image: paint strokes filling a frame */
    ".k-st{stroke-dasharray:40;stroke-dashoffset:40;animation:thkPaint 3s ease-in-out infinite}.k-st:nth-of-type(2){animation-delay:.5s}.k-st:nth-of-type(3){animation-delay:1s}" +
    "@keyframes thkPaint{0%{stroke-dashoffset:40}45%,80%{stroke-dashoffset:0}100%{stroke-dashoffset:0;opacity:0}}" +
    /* stories: book page flipping */
    ".k-pg{transform-origin:left center!important;animation:thkFlip 1.8s ease-in-out infinite}.k-pg2{animation-delay:.9s}" +
    "@keyframes thkFlip{0%{transform:scaleX(1)}50%{transform:scaleX(0)}100%{transform:scaleX(-1)}}" +
    /* quiz: question mark bouncing */
    ".k-q{animation:thkBounce 1s cubic-bezier(.3,0,.6,1) infinite alternate}.k-sh{animation:thkShadow 1s cubic-bezier(.3,0,.6,1) infinite alternate}" +
    "@keyframes thkBounce{from{transform:translateY(3px) scale(1.05,.95)}to{transform:translateY(-6px)}}@keyframes thkShadow{from{transform:scaleX(1);opacity:.35}to{transform:scaleX(.6);opacity:.15}}" +
    /* learn: lightbulb glowing */
    ".k-glow{animation:thkGlow 1.8s ease-in-out infinite}.k-ray{animation:thkRay 1.8s ease-in-out infinite}" +
    "@keyframes thkGlow{0%,100%{opacity:.25;transform:scale(.8)}50%{opacity:.85;transform:scale(1.15)}}@keyframes thkRay{0%,30%,100%{opacity:0}55%{opacity:1}}" +
    /* physics: orbiting atom */
    ".k-orbit{animation:thkSpin 2.6s linear infinite}.k-orbit2{animation-duration:3.4s;animation-direction:reverse}.k-orbit3{animation-duration:4.2s}.k-nuc{animation:thkBreath 1.6s ease-in-out infinite}" +
    /* each orbit group holds an invisible r=22 circle so its box (and spin centre) is the atom centre */
    /* vision: eye scanning */
    ".k-iris{animation:thkLook 2.4s ease-in-out infinite}.k-scan{animation:thkScan 1.8s ease-in-out infinite}.k-lid{animation:thkLid 4.8s ease-in-out infinite}" +
    "@keyframes thkLook{0%,100%{transform:translateX(-5px)}50%{transform:translateX(5px)}}@keyframes thkScan{0%,100%{transform:translateY(-9px);opacity:.2}50%{transform:translateY(9px);opacity:.9}}@keyframes thkLid{0%,46%,54%,100%{transform:scaleY(1)}50%{transform:scaleY(.1)}}" +
    /* kids: friendly bouncing star */
    ".k-star{animation:thkStar .9s cubic-bezier(.3,0,.6,1) infinite alternate}.k-spk{animation:thkRay 1.8s ease-in-out infinite}.k-spk2{animation-delay:.9s}" +
    "@keyframes thkStar{from{transform:translateY(3px) scale(1.08,.92)}to{transform:translateY(-5px) rotate(8deg)}}" +
    /* games: controller with buttons lighting up */
    ".k-pad{animation:thkWig 1.2s ease-in-out infinite}.k-btn{animation:thkLn 1s steps(2) infinite}.k-btn2{animation-delay:.5s}@keyframes thkWig{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(6deg)}}" +
    /* music: notes floating */
    ".k-note{animation:thkNote 2s ease-in-out infinite}.k-note2{animation-delay:1s}@keyframes thkNote{0%{transform:translateY(6px);opacity:0}30%{opacity:1}100%{transform:translateY(-8px);opacity:0}}" +
    "@media (prefers-reduced-motion:reduce){.thk,.thk *{animation:none!important;transition:none!important}.k-st{stroke-dashoffset:0}.k-ty,.k-ty2{transform:none}}" +
    "@media (max-width:420px){.thk{height:56px;font-size:14.5px;gap:10px;padding-right:16px;min-width:0}.thk-ic{width:40px;height:40px}.thk-ic svg{width:36px;height:36px}}";

  var S = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" fill="none" stroke-linecap="round" stroke-linejoin="round"';
  var ART = {
    chat: '<svg ' + S + '><defs><radialGradient id="thkG" cx="35%" cy="30%"><stop offset="0" stop-color="#f9a8d4"/><stop offset=".55" stop-color="var(--a1)"/><stop offset="1" stop-color="var(--a3)"/></radialGradient></defs><circle class="k-orb" cx="24" cy="22" r="13" fill="url(#thkG)"/><g fill="#fff"><circle class="k-dot" cx="18.5" cy="22" r="2"/><circle class="k-dot" cx="24" cy="22" r="2"/><circle class="k-dot" cx="29.5" cy="22" r="2"/></g><ellipse cx="24" cy="41" rx="9" ry="2" fill="var(--soft)"/></svg>',
    search: '<svg ' + S + ' stroke="var(--ink)"><g stroke-width="2.6"><line class="k-ln" x1="8" y1="14" x2="40" y2="14"/><line class="k-ln" x1="8" y1="24" x2="34" y2="24"/><line class="k-ln" x1="8" y1="34" x2="38" y2="34"/></g><g class="k-mag"><circle cx="22" cy="21" r="8.5" stroke="var(--a1)" stroke-width="3" fill="rgba(255,255,255,.55)"/><line x1="28.5" y1="27.5" x2="35" y2="34" stroke="var(--a1)" stroke-width="4"/></g></svg>',
    shop: '<svg ' + S + '><line class="k-road" x1="4" y1="42" x2="44" y2="42" stroke="var(--soft)" stroke-width="2"/><g class="k-cart"><path d="M6 10h5l4 19h19l4-13H13" stroke="var(--a1)" stroke-width="3"/><rect x="16" y="18" width="7" height="7" rx="1.5" fill="var(--a2)"/><rect x="25" y="16" width="6" height="9" rx="1.5" fill="var(--a4)"/><g class="k-wh"><circle cx="18" cy="36" r="3.2" stroke="var(--ink)" stroke-width="2.4"/><line x1="18" y1="33" x2="18" y2="39" stroke="var(--ink)" stroke-width="1.4"/></g><g class="k-wh"><circle cx="31" cy="36" r="3.2" stroke="var(--ink)" stroke-width="2.4"/><line x1="31" y1="33" x2="31" y2="39" stroke="var(--ink)" stroke-width="1.4"/></g></g></svg>',
    code: '<svg ' + S + ' stroke-width="3.2"><path d="M14 13L5 24l9 11" stroke="var(--a1)"/><path d="M34 13l9 11-9 11" stroke="var(--a2)"/><line class="k-ty" x1="17" y1="19" x2="31" y2="19" stroke="var(--ink)" stroke-width="2.6"/><line class="k-ty k-ty2" x1="17" y1="26" x2="27" y2="26" stroke="var(--ink)" stroke-width="2.6"/><rect class="k-cur" x="29" y="23" width="2.6" height="7" rx="1" fill="var(--a3)" stroke="none"/></svg>',
    model: '<div class="k-cube"><i></i><i></i><i></i><i></i><i></i><i></i></div>',
    image: '<svg ' + S + '><rect x="6" y="8" width="36" height="30" rx="4" stroke="var(--ink)" stroke-width="2.6"/><path class="k-st" d="M10 30c6-8 10-8 14-2s8 4 14-6" stroke="var(--a1)" stroke-width="4"/><path class="k-st" d="M10 20c5-5 9-6 14-3s9 2 14-3" stroke="var(--a2)" stroke-width="4"/><path class="k-st" d="M11 34c8-3 16-3 26-1" stroke="var(--a3)" stroke-width="3.4"/><circle cx="34" cy="15" r="2.6" fill="var(--a4)"/></svg>',
    stories: '<svg ' + S + ' stroke-width="2.4"><path d="M24 12c-5-3-11-3-17-1v26c6-2 12-2 17 1" stroke="var(--ink)" fill="rgba(255,255,255,.6)"/><path d="M24 12c5-3 11-3 17-1v26c-6-2-12-2-17 1" stroke="var(--ink)" fill="rgba(255,255,255,.6)"/><path class="k-pg" d="M24 13c4-2 9-2.5 14-1.5v23c-5-1-10-.5-14 1.5z" fill="rgba(124,58,237,.18)" stroke="var(--a1)"/><path class="k-pg k-pg2" d="M24 13c4-2 9-2.5 14-1.5v23c-5-1-10-.5-14 1.5z" fill="rgba(236,72,153,.16)" stroke="var(--a2)"/><line x1="24" y1="12" x2="24" y2="38" stroke="var(--ink)"/></svg>',
    quiz: '<svg ' + S + '><ellipse class="k-sh" cx="24" cy="42" rx="9" ry="2.2" fill="var(--soft)"/><g class="k-q"><path d="M17 15a7 7 0 1 1 10 6.3c-2 1-3 2.3-3 4.7v1.5" stroke="var(--a1)" stroke-width="4.4"/><circle cx="24" cy="34" r="2.7" fill="var(--a2)"/></g></svg>',
    learn: '<svg ' + S + '><circle class="k-glow" cx="24" cy="19" r="15" fill="var(--a4)" opacity=".4"/><g class="k-ray" stroke="var(--a4)" stroke-width="2.4"><line x1="24" y1="2" x2="24" y2="5"/><line x1="9" y1="8" x2="11" y2="10"/><line x1="39" y1="8" x2="37" y2="10"/><line x1="4" y1="20" x2="7" y2="20"/><line x1="44" y1="20" x2="41" y2="20"/></g><path d="M18 30c-3-2.5-5-6-5-10a11 11 0 0 1 22 0c0 4-2 7.5-5 10v3H18z" fill="#fde68a" stroke="var(--ink)" stroke-width="2.4"/><path d="M19 37h10M20.5 41h7" stroke="var(--ink)" stroke-width="2.4"/><path d="M21 24l3 3 3-3" stroke="var(--a4)" stroke-width="2"/></svg>',
    physics: '<svg ' + S + ' stroke-width="1.8"><g class="k-orbit"><circle cx="24" cy="24" r="22" stroke="none" fill="none"/><ellipse cx="24" cy="24" rx="19" ry="7" stroke="var(--a1)"/><circle cx="43" cy="24" r="2.6" fill="var(--a1)" stroke="none"/></g><g class="k-orbit k-orbit2"><circle cx="24" cy="24" r="22" stroke="none" fill="none"/><ellipse cx="24" cy="24" rx="19" ry="7" stroke="var(--a2)" transform="rotate(60 24 24)"/><circle cx="14.5" cy="7.5" r="2.6" fill="var(--a2)" stroke="none"/></g><g class="k-orbit k-orbit3"><circle cx="24" cy="24" r="22" stroke="none" fill="none"/><ellipse cx="24" cy="24" rx="19" ry="7" stroke="var(--a3)" transform="rotate(-60 24 24)"/><circle cx="14.5" cy="40.5" r="2.6" fill="var(--a3)" stroke="none"/></g><circle class="k-nuc" cx="24" cy="24" r="4.4" fill="var(--a4)" stroke="none"/></svg>',
    vision: '<svg ' + S + '><g class="k-lid"><path d="M4 24c5-9 12-13 20-13s15 4 20 13c-5 9-12 13-20 13S9 33 4 24z" stroke="var(--ink)" stroke-width="2.6" fill="rgba(255,255,255,.7)"/><g class="k-iris"><circle cx="24" cy="24" r="7" fill="var(--a1)"/><circle cx="24" cy="24" r="3" fill="#1e1b4b"/><circle cx="26" cy="22" r="1.3" fill="#fff"/></g></g><line class="k-scan" x1="6" y1="24" x2="42" y2="24" stroke="var(--a3)" stroke-width="2"/></svg>',
    kids: '<svg ' + S + '><ellipse cx="24" cy="43" rx="9" ry="2" fill="var(--soft)"/><g class="k-star"><path d="M24 5l5.6 11.4 12.4 1.8-9 8.8 2.1 12.4L24 33.6 12.9 39.4 15 27l-9-8.8 12.4-1.8z" fill="#fcd34d" stroke="#f59e0b" stroke-width="2.2"/><circle cx="20" cy="22" r="1.7" fill="#78350f"/><circle cx="28" cy="22" r="1.7" fill="#78350f"/><path d="M20.5 27c2 2 5 2 7 0" stroke="#78350f" stroke-width="1.8"/></g><path class="k-spk" d="M41 8v5M38.5 10.5h5" stroke="var(--a2)" stroke-width="2"/><path class="k-spk k-spk2" d="M7 30v4M5 32h4" stroke="var(--a3)" stroke-width="2"/></svg>',
    games: '<svg ' + S + '><g class="k-pad"><path d="M14 16h20c5 0 8 4 8.5 10l.5 6c.3 4-4 6-6.5 2.5L33 30H15l-3.5 4.5C9 38 4.7 36 5 32l.5-6C6 20 9 16 14 16z" fill="rgba(124,58,237,.14)" stroke="var(--a1)" stroke-width="2.6"/><path d="M15 21v6M12 24h6" stroke="var(--ink)" stroke-width="2.4"/><circle class="k-btn" cx="32" cy="22" r="2.2" fill="var(--a2)"/><circle class="k-btn k-btn2" cx="36" cy="26" r="2.2" fill="var(--a3)"/></g></svg>',
    music: '<svg ' + S + '><g class="k-note"><path d="M16 34V14l14-3v18" stroke="var(--a1)" stroke-width="2.6"/><ellipse cx="13" cy="34" rx="4" ry="3" fill="var(--a1)"/><ellipse cx="27" cy="30" rx="4" ry="3" fill="var(--a1)"/></g><g class="k-note k-note2"><path d="M37 26V12" stroke="var(--a2)" stroke-width="2.6"/><ellipse cx="34" cy="27" rx="3.6" ry="2.7" fill="var(--a2)"/></g></svg>'
  };
  ART.web = ART.search; ART["3d"] = ART.model; ART.photo = ART.vision;
  var STEPS = {
    chat: ["Thinking…", "Working on it…", "Writing the answer…"],
    search: ["Searching the web…", "Reading sources…", "Writing the answer…"],
    shop: ["Checking current prices…", "Comparing options…", "Picking the best ones…"],
    code: ["Planning it…", "Writing code…", "Reviewing the code…"],
    model: ["Shaping parts…", "Building your model…", "Checking it fits…"],
    image: ["Thinking about your picture…", "Painting it…", "Adding the details…"],
    stories: ["Thinking of a story…", "Turning the pages…", "Writing it down…"],
    quiz: ["Making questions…", "Checking the answers…", "Almost ready…"],
    learn: ["Getting your lesson ready…", "Finding a simple way…", "Almost ready…"],
    physics: ["Thinking it through…", "Solving step by step…", "Checking units…"],
    vision: ["Looking at your picture…", "Spotting the details…", "Writing what I see…"],
    kids: ["Thinking… ✨", "Finding something fun…", "Almost there…"],
    games: ["Building your game…", "Adding the fun parts…", "Testing it…"],
    music: ["Finding a song…", "Picking the words…", "Almost ready…"]
  };
  STEPS.web = STEPS.search; STEPS["3d"] = STEPS.model;
  function css() { if (document.getElementById("thkCss")) return; var s = document.createElement("style"); s.id = "thkCss"; s.textContent = CSS; (document.head || document.documentElement).append(s) }
  function norm(k) { return ART[k] ? k : "chat" }
  var LIVE = /\b(today|tonight|yesterday|tomorrow|this (week|month|year|season)|latest|newest|current(ly)?|right now|news|recent(ly)?|20[2-3]\d|who (is|are|won|leads|runs|owns|holds)|price of|stock|weather|score|scores|election|president|prime minister|champions?|winner|released?|launch(ed)?|happen(ed|ing)|net worth|how much (is|does|are)|search|look up|google)\b/i;
  function kind(o) {
    o = o || {}; var m = o.mode || "chat", q = String(o.q || "");
    if (o.pic) return "vision";
    if (m === "image") return "image"; if (m === "model" || m === "3d") return "model"; if (m === "code") return "code";
    if (m === "physics") return "physics"; if (m === "shop") return "shop"; if (m === "learn") return "learn"; if (m === "games") return "games";
    if (/\b(story|stories|fairy ?tale|bedtime|once upon)\b/i.test(q)) return "stories";
    if (/\b(quiz|test me|trivia|flash ?cards?)\b/i.test(q)) return "quiz";
    if (o.kid) return "kids";
    if (o.web || LIVE.test(q)) return "search";
    return "chat";
  }
  function el(k, steps) {
    css(); k = norm(k);
    var d = document.createElement("div"); d.className = "thk thk-" + k; d.setAttribute("role", "status"); d.setAttribute("aria-live", "polite");
    var ic = document.createElement("span"); ic.className = "thk-ic" + (k === "model" ? " c3d" : ""); ic.setAttribute("aria-hidden", "true"); ic.innerHTML = ART[k];
    var tx = document.createElement("span"); tx.className = "thk-tx";
    var s = (steps && steps.length ? steps : STEPS[k]) || STEPS.chat; tx.textContent = s[0];
    d.append(ic, tx);
    var i = 0; d._t = setInterval(function () { if (!d.isConnected) { clearInterval(d._t); return } if (d.dataset.lock || i >= s.length - 1) return; i++; swap(tx, s[i]) }, 2400);
    return d;
  }
  function swap(tx, t) { tx.textContent = t; tx.classList.remove("sw"); void tx.offsetWidth; tx.classList.add("sw") }
  function set(d, t) { if (!d) return; var tx = d.querySelector(".thk-tx"); d.dataset.lock = t ? "1" : ""; if (t && tx && tx.textContent !== t) swap(tx, t) }
  function stop(d) { if (d) { clearInterval(d._t); d.remove() } }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] }) }
  function html(k, text) { css(); k = norm(k); return '<div class="thk thk-' + k + '" role="status" aria-live="polite"><span class="thk-ic' + (k === "model" ? " c3d" : "") + '" aria-hidden="true">' + ART[k] + '</span><span class="thk-tx">' + esc(text || STEPS[k][0]) + '</span></div>' }
  window.YTH = { el: el, html: html, set: set, stop: stop, kind: kind, kinds: Object.keys(STEPS).filter(function (k) { return k !== "web" && k !== "3d" }), steps: STEPS };
  if (document.head) css(); else document.addEventListener("DOMContentLoaded", css);
})();
