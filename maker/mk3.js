/* Maker 3.0: the paid tier inside Maker 2.0 ($5.99/month or $30.99/year). Same Yathin AI accounts.
   No watermarks on Maker 3.0 templates and elements, no limits on AI and website coding.
   Only admins can buy it for now; everyone else sees "Coming soon". The server decides who has it. */
(function () {
  var BRAIN = "https://yathin-ai.yathinlooops.workers.dev", L = localStorage, KEY = "mk3-st", st = null;
  function sess() { try { var s = JSON.parse(L.getItem("yai2-sess") || "null"); return s && s.u === L.getItem("yai-user") && s.x > Date.now() ? s.t : undefined } catch (e) { } }
  function bill(b) { return fetch(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(Object.assign({ v: 2, mode: "billing", auth: sess() }, b)) }).then(function (r) { return r.json().catch(function () { return { error: "http_" + r.status } }) }) }
  function failText(j) {   // a clear reason for every way checkout can fail
    var e = j && j.error;
    if (e === "login_required") return "Your sign-in has expired. Sign in with Google again, then try once more.";
    if (e === "maker3_soon") return "Maker 3.0 is coming soon. Only admins can buy it right now.";
    if (e === "billing_off") return "Payments aren't switched on yet. Please try again later.";
    if (e === "network") return "Couldn't reach Maker. Check your internet connection and try again.";
    return "Couldn't open checkout" + (j && j.message ? ": " + j.message : e ? " (" + e + ")" : "") + ". Please try again in a minute.";
  }
  try { var c = JSON.parse(L.getItem(KEY) || "null"); if (c && c.u === L.getItem("yai-user") && Date.now() - c.at < 6 * 36e5) st = c.s } catch (e) { }
  function on() { return !!(st && st.maker3 && sess()) }
  function refresh(fresh) {
    if (!sess()) { st = null; return Promise.resolve(null) }
    return bill({ op: "status", fresh: !!fresh }).then(function (s) { if (s && !s.error) { st = s; try { L.setItem(KEY, JSON.stringify({ u: L.getItem("yai-user"), at: Date.now(), s: s })) } catch (e) { } draw() } return st }).catch(function () { return st });
  }
  var css = document.createElement("style");
  css.textContent = ".mk3b{border:0;border-radius:999px;padding:8px 13px;font:700 13px/1 inherit;cursor:pointer;color:#111;background:linear-gradient(90deg,#fde68a,#f59e0b)}" +
    "#mk3d{position:fixed;inset:0;z-index:170;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px;font-family:Geist,Inter,system-ui,sans-serif}" +
    ".mk3c{background:#fff;color:#111;border-radius:24px;max-width:460px;width:100%;overflow:hidden}.mk3h{padding:22px 22px 16px;background:linear-gradient(135deg,#111 0%,#3b0764 60%,#b45309 100%);color:#fff}.mk3h h3{margin:0;font-size:26px}.mk3h p{margin:6px 0 0;opacity:.85}" +
    ".mk3c ul{margin:14px 22px;padding:0;list-style:none}.mk3c li{padding:6px 0;font-size:15px}.mk3p{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:0 22px}.mk3p button{border:2px solid #eee;background:#fff;border-radius:16px;padding:12px;text-align:left;cursor:pointer;font:inherit;color:#111}.mk3p button.sel{border-color:#f59e0b;background:#fffbeb}.mk3p b{display:block;font-size:20px}.mk3p small{color:#666}" +
    ".mk3f{display:flex;gap:8px;align-items:center;justify-content:flex-end;padding:16px 22px 20px;flex-wrap:wrap}.mk3f button{border:0;border-radius:999px;padding:11px 18px;font:700 15px/1 inherit;cursor:pointer}.mk3go{background:#111;color:#fff}.mk3go:disabled{opacity:.5;cursor:default}.mk3x{background:#eee;color:#111}.mk3n{font-size:12px;color:#666;margin:10px 22px 0}";
  document.head.appendChild(css);
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] }) }
  function open(why) {
    var o = document.getElementById("mk3d"); if (o) o.remove(); o = document.createElement("div"); o.id = "mk3d"; var plan = "year";
    var admin = !!(st && st.admin), paid = !!(st && st.mk3Plan), has = on() && !(admin && !paid);   // admins without a paid plan still see checkout
    o.innerHTML = '<div class="mk3c" role="dialog" aria-modal="true" aria-label="Maker 3.0"><div class="mk3h"><h3 style="display:flex;align-items:center;gap:10px"><img src="logos/maker3_logo.png?v=2" alt="" style="width:46px;height:46px">Maker 3.0</h3><p>' + esc(why || "Everything in Maker 2.0, with no watermarks and no limits.") + '</p></div>' +
      '<ul><li>🎨 Every Maker 3.0 template and element, no watermark</li><li>🎬 150 Maker 3.0 animations for elements and pages</li><li>✂️ Background remover and 🎯 screen color picker</li><li>🤖 No limits on Maker AI (free: 25, then you wait)</li><li>🌐 No limits on AI website coding (free: 5, then you wait)</li><li>👤 Uses your Yathin AI account</li></ul>' +
      (has ? '<p class="mk3n" style="font-size:15px;color:#111">✅ You have Maker 3.0' + (st && st.admin && !st.mk3Plan ? " (admin)" : "") + '.</p>' :
        '<div class="mk3p"><button type="button" data-p="month"><small>Monthly</small><b>$5.99</b><small>per month</small></button><button type="button" data-p="year" class="sel"><small>Yearly · save 57%</small><b>$30.99</b><small>per year</small></button></div>' +
        '<p class="mk3n">' + (admin ? "Admin: you already have Maker 3.0 as an admin. Checkout is in Stripe TEST mode, no real money." : !sess() ? "Sign in with Google to get Maker 3.0." : "Maker 3.0 is coming soon.") + ' Renews until you cancel. 18+ to buy.</p>') +
      '<div class="mk3f"><button type="button" class="mk3x">' + (has ? "Close" : "Not now") + '</button>' + (has ? "" : '<button type="button" class="mk3go"' + (admin || !sess() ? "" : " disabled") + '>' + (admin ? "Get Maker 3.0" : !sess() ? "Sign in" : "Coming soon") + '</button>') + '</div></div>';
    document.body.appendChild(o);
    o.onclick = function (e) { if (e.target === o || e.target.classList.contains("mk3x")) o.remove() };
    o.querySelectorAll("[data-p]").forEach(function (b) { b.onclick = function () { plan = b.dataset.p; o.querySelectorAll("[data-p]").forEach(function (x) { x.classList.toggle("sel", x === b) }) } });
    var go = o.querySelector(".mk3go"); if (go) go.onclick = function () {
      if (!sess()) { var f = o.querySelector(".mk3f"); go.remove(); var box = document.createElement("div"); box.style.cssText = "padding:0 22px 18px"; f.parentNode.insertBefore(box, f); signIn(box, function () { open(why) }); return }
      go.disabled = true; go.textContent = "Opening checkout…";
      var err = o.querySelector(".mk3err"); if (!err) { err = document.createElement("p"); err.className = "mk3n mk3err"; err.setAttribute("role", "alert"); err.style.cssText = "color:#b91c1c;font-weight:600"; o.querySelector(".mk3f").before(err) } err.textContent = "";
      var fail = function (j) { try { console.warn("[Maker 3.0] checkout failed:", j) } catch (x) { }
        if (j && j.error === "login_required") { try { L.removeItem("yai2-sess") } catch (x) { } }
        err.textContent = failText(j); go.textContent = j && j.error === "maker3_soon" ? "Coming soon" : j && j.error === "login_required" ? "Sign in" : "Try again"; go.disabled = !!(j && j.error === "maker3_soon") };
      bill({ op: "maker3", plan: plan }).then(function (j) { if (j && j.url) location.href = j.url; else fail(j) }).catch(function () { fail({ error: "network" }) });
    };
  }
  // ---- Google sign-in right here (same Yathin AI account), no trip to Yathin AI ----
  var GCID = "148201480683-9894qd6i7mjoqmrujbvq50k0pekqtafs.apps.googleusercontent.com", gisP = null;
  function gis() { if (window.google && google.accounts && google.accounts.id) return Promise.resolve(); if (!gisP) gisP = new Promise(function (ok, no) { var sc = document.createElement("script"); sc.src = "https://accounts.google.com/gsi/client"; sc.async = true; sc.onload = ok; sc.onerror = function () { gisP = null; no() }; document.head.appendChild(sc) }); return gisP }
  function gDone(r, then) {
    try {
      var b = r.credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"), j = JSON.parse(decodeURIComponent(escape(atob(b)))), em = (j.email || "").toLowerCase(); if (!em) throw 0;
      return fetch(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ v: 2, mode: "auth", credential: r.credential }) }).then(function (x) { return x.json() }).then(function (k) {
        if (!k.ok || !k.session) throw 0;
        L.setItem("yai-user", em); L.setItem("yai2-sess", JSON.stringify({ u: k.email || em, t: k.session, x: Date.now() + (k.days || 30) * 864e5 - 36e5 }));
        L.setItem("yai-name", j.given_name || j.name || em.split("@")[0]); if (j.picture) L.setItem("yai-pic", j.picture);
        return refresh(true).then(function () { draw(); if (then) then() });
      });
    } catch (e) { return Promise.reject(e) }
  }
  function signIn(box, then) {
    box.innerHTML = '<p class="mk3n" style="margin:0 0 8px">Sign in with your Google account. It\'s the same account as Yathin AI.</p><div class="mk3g" style="min-height:44px">Loading Google sign-in…</div><p class="mk3n mk3e" style="color:#b91c1c;margin:6px 0 0"></p>';
    var g = box.querySelector(".mk3g"), er = box.querySelector(".mk3e");
    gis().then(function () {
      google.accounts.id.initialize({ client_id: GCID, ux_mode: "popup", callback: function (r) { g.textContent = "Signing you in…"; gDone(r, then).catch(function () { er.textContent = "Google sign-in didn't work. Try again."; signIn(box, then) }) } });
      g.textContent = ""; google.accounts.id.renderButton(g, { type: "standard", theme: "filled_black", size: "large", shape: "pill", text: "signin_with", width: 280 });
    }).catch(function () { g.textContent = ""; er.textContent = "Couldn't load Google sign-in. Check your internet and try again." });
  }
  function limit(j) {
    if (document.getElementById("mk3d")) return;
    open(((j && j.error && j.error.message) || "You've used your free Maker uses for now.").replace(/, or get Maker 3\.0 for no limits\./, ". Or go unlimited with Maker 3.0."));
  }
  function draw() {
    document.querySelectorAll(".mk3b").forEach(function (b) { b.innerHTML = '<img src="logos/maker3_logo.png?v=2" alt="" style="width:18px;height:18px;vertical-align:-4px;margin-right:5px">' + (on() ? "Maker 3.0 ✓" : "Maker 3.0") });
    document.documentElement.classList.toggle("mk3", on());
    try { if (window.mkMaker && window.mkMaker.redraw) window.mkMaker.redraw() } catch (e) { }
  }
  function mount() {
    var spots = [document.querySelector("nav.nav"), document.getElementById("wpub") && document.getElementById("wpub").parentNode];
    spots.forEach(function (p, i) { if (!p || p.querySelector(".mk3b")) return; var b = document.createElement("button"); b.type = "button"; b.className = "mk3b"; b.onclick = function () { open() }; if (i === 1) p.insertBefore(b, document.getElementById("wpub")); else p.appendChild(b) });
    draw();
    var q = /[?&]maker3=(done|cancel)/.exec(location.search);
    if (q) { try { history.replaceState(null, "", location.pathname + location.hash) } catch (e) { } if (q[1] === "done") refresh(true).then(function () { if (on()) open("Welcome to Maker 3.0! Watermarks are gone and your limits are off.") }) }
    else refresh(false);
    addEventListener("storage", function (e) { if (e.key === "yai2-sess") refresh(true) });
  }
  window.mk3 = { gSignIn: signIn, signIn: function (then) { open("Sign in to use Maker 3.0."); var g = document.querySelector('#mk3d .mk3go'); if (g && !sess()) g.click() }, on: on, open: open, limit: limit, refresh: refresh };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(mount, 0) }); else setTimeout(mount, 0);
})();
