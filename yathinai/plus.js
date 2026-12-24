/* Yathin AI+ : free 7-day trial (server, no card, once per Google account), Stripe checkout, manage-plan portal, and the server-checked AI+ flag.
   The server decides AI+ (Stripe + its own trial / Yathin OS trial / admin records, and old invite-5 rewards); this page only shows it.
   Invite friends (2026-12-23): each account has ONE link (/yathinai/friend/#token); up to 3 different friends get 25% off their first AI+ payment.
   The server checks everything and adds the discount itself at checkout; this page only shows the link and the note (../ya-account.js keeps the display copy).
   Card details never touch this page: Stripe's own pages take them, and the brain asks Stripe who has paid. */
(function () {
  const BRAIN = "https://yathin-ai.yathinlooops.workers.dev";
  const PK = "pk_test_51Ue9J90p9AJnAeB3wNXiCsYHnWXdn04ekDVHrGnOcfhOQiKpwKew4yeuF6AuPUMwDb30uangOQKCWmdqiixQGSG100Ege29QiI";   // Stripe publishable key (pk_..., public by design). Empty = open Stripe's own page instead.
  const sess = () => { try { const s = JSON.parse(localStorage.getItem("yai2-sess") || "null"); return s && s.u === localStorage.getItem("yai-user") && s.x > Date.now() ? s.t : undefined } catch (e) { } };
  const call = body => fetch(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ v: 2, mode: "billing", auth: sess(), ...body }) }).then(async r => ({ ok: r.ok, j: await r.json().catch(() => ({ error: "http_" + r.status })) }), () => ({ ok: false, j: { error: "network" } }));
  // a clear reason for every way checkout can fail, instead of nothing happening
  const why = j => { j = j || {}; const e = j.error;
    if (e === "login_required") return "Your sign-in has expired. Sign in with Google again, then try once more.";
    if (e === "billing_off") return "Payments aren't switched on yet. Please try again later.";
    if (e === "under_18") return "You need to be 18 or older to buy Yathin AI+.";
    if (e === "no_price") return "This plan isn't available to buy right now. Please try again later.";
    if (e === "stripe_load") return "Couldn't load Stripe's secure checkout. If you use an ad or script blocker, allow js.stripe.com and try again.";
    if (e === "network") return "Couldn't reach Yathin AI. Check your internet connection and try again.";
    return "Couldn't open checkout" + (j.message ? ": " + j.message : e ? " (" + e + ")" : "") + ". Please try again in a minute." };
  const relogin = msg => { try { localStorage.removeItem("yai2-sess") } catch (e) { } if (window.YAI2 && window.YAI2.openLogin) window.YAI2.openLogin(msg || "Sign in with Google to continue."); else alert(msg || why({ error: "login_required" })) };
  let ST = null, OFF = false;   // ST = last status from the brain; OFF = billing not switched on yet
  try { const c = JSON.parse(localStorage.getItem("yai-plus-st") || "null"); if (c && c.u === localStorage.getItem("yai-user") && Date.now() - c.at < 6 * 3600e3) ST = c.s } catch (e) { }
  async function refresh(fresh) {
    if (!sess()) { ST = null; render(); return }
    const { ok, j } = await call({ op: "status", fresh: !!fresh }).catch(() => ({ ok: false, j: {} }));
    if (j.error === "billing_off") OFF = true;
    else if (ok) { ST = j; localStorage.setItem("yai-plus-st", JSON.stringify({ u: localStorage.getItem("yai-user"), at: Date.now(), s: j })); if (window.YAAccount && j.ent) window.YAAccount.apply(j.ent) }
    else if (j.error === "login_required" && window.YAAccount) window.YAAccount.refresh();
    render();
  }
  window.YAIPlus = { isPlus: () => !!(ST && ST.plus), refresh };

  // the brain decides AI+ itself (it ignores the page's plus flag); "Switch to Free plan" is sent as plusOff, which can only lower
  const of = window.fetch.bind(window);
  window.fetch = function (u, o) {
    try { if (u === BRAIN && o && typeof o.body === "string" && window.YAAccount && window.YAAccount.off()) { const b = JSON.parse(o.body); if (!["billing", "plus", "auth"].includes(b.mode) && !b.plusOff) { b.plusOff = true; o = { ...o, body: JSON.stringify(b) } } } } catch (e) { }
    return of(u, o);
  };
  // the display copy changed (server said AI+ on/off): redraw the page once so every AI+ touch matches
  const flip = () => { try { const on = localStorage.getItem("yai-plus") === "1", k = on ? "1" : "0", g = JSON.parse(sessionStorage.getItem("yai-plusrl") || "{}"); if (document.body && document.body.classList.contains("plus") !== on && !(g.k === k && Date.now() - g.t < 15000)) { sessionStorage.setItem("yai-plusrl", JSON.stringify({ k, t: Date.now() })); location.reload() } } catch (e) { } };
  if (window.YAAccount) window.YAAccount.onChange(flip);
  async function startTrial(btn) {   // free 7-day trial: the server starts it (once per Google account, no card)
    if (!sess()) { if (window.YAI2) window.YAI2.openLogin("Sign in with Google to start your AI+ free trial."); return }
    if (!(await adultOk())) return;
    const t = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = "Starting…" }
    const r = await of(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ v: 2, mode: "plus", op: "trial", auth: sess() }) }).then(async x => ({ ok: x.ok, j: await x.json().catch(() => ({})) }), () => ({ ok: false, j: { error: "network" } }));
    if (btn) { btn.disabled = false; btn.textContent = t }
    if (r.j.plus && window.YAAccount) window.YAAccount.apply(r.j.plus);
    if (r.ok) { await refresh(true); alert("Welcome to Yathin AI+! Your 7-day free trial has started."); flip(); return }
    if (r.j.error === "trial_used") { alert("This Google account has already used its free trial. You can still buy AI+."); refresh(true); return }
    if (r.j.error === "already_plus") { refresh(true); return }
    if (r.j.error === "under_18") { no18(); return }
    if (r.j.error === "login_required") { relogin("Sign in with Google again to start your free trial."); return }
    alert(why(r.j));
  }
  const trialOk = () => ST ? (ST.trialAvailable !== undefined ? !!ST.trialAvailable : !ST.hadTrial) : true;
  const paid = () => !!(ST && ST.plus && (!ST.src || ST.src === "purchase"));
  const TRIALN = "Free trial: 7 days of AI+, no card needed (once per Google account). ";
  const INTRY = (() => { try { return window.top !== window && /^\/os\/try/.test(window.top.location.pathname) } catch (e) { return false } })();
  const OSN = INTRY ? "" : "💻 Have Yathin OS? Say yes to its usage question there to claim an extra 3-day AI+ trial (separate from the 7-day one). ";
  const FRN = () => ST && ST.friend && ST.friend.available ? "🎁 Your friend's invite: 25% off your first payment, added at checkout. " : "";

  async function go(op, plan, btn, trial) {
    trial = trial !== false;
    if (!sess()) { if (window.YAI2) window.YAI2.openLogin("Sign in with Google to start your AI+ free trial."); return }
    if (op === "checkout" && trial) return startTrial(btn);
    if (op === "checkout" && !(await adultOk())) return;
    if (op === "checkout" && PK) { embed(plan, trial); return }
    const t = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = "Opening Stripe…" }
    const { j } = await call({ op, plan, trial, ret: location.pathname });
    if (j.url) { location.href = j.url; return }
    if (btn) { btn.disabled = false; btn.textContent = t }
    if (j.error === "already_plus") { refresh(true); return }
    if (j.error === "login_required") { relogin("Sign in with Google again to continue."); return }
    alert(op === "portal" && j.error === "no_customer" ? "There's no AI+ plan on this Google account yet." : why(j));
  }
  const box18 = html => { const m = document.createElement("div"); m.id = "yai18"; m.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px"; m.innerHTML = '<div style="background:#fff;border-radius:20px;width:min(380px,100%);padding:22px;font:15px Geist,system-ui,sans-serif;color:#111;box-shadow:0 20px 60px rgba(0,0,0,.3)">' + html + '</div>'; document.body.appendChild(m); return m };
  const no18 = () => { const m = box18('<b style="font-size:18px">AI+ is for adults</b><p style="margin:10px 0 16px;line-height:1.45">You need to be 18 or older to buy Yathin AI+. Ask a parent or guardian to get it for you.</p><button type="button" style="width:100%;padding:10px;border-radius:999px;border:0;background:#111;color:#fff;font:600 14px Geist,system-ui,sans-serif;cursor:pointer">OK</button>'); m.querySelector("button").onclick = () => m.remove() };
  async function adultOk() {   // the brain checks the birthday; the first one an account gives is kept
    const { j } = await call({ op: "age18" });
    if (j.ok) return true;
    if (j.error === "under_18") { no18(); return false }
    if (j.error === "need_bday") return true;   // no extra question: the account's age answer or Stripe's 18+ note covers it
    if (j.error === "login_required") { relogin("Sign in with Google again to continue."); return false }
    if (j.error !== "need_bday") { alert(why(j)); return false }
    return new Promise(done => {
      const mx = new Date().toISOString().slice(0, 10);
      const m = box18('<b style="font-size:18px">What\'s your birthday?</b><p style="margin:8px 0 12px;line-height:1.45;color:#555">Yathin AI+ is for people 18 and older. You can only enter this once.</p><input type="date" max="' + mx + '" min="1900-01-01" style="width:100%;box-sizing:border-box;padding:10px;border:1px solid #ddd;border-radius:12px;font:15px inherit"><div class="e" style="color:#c0392b;font-size:13px;min-height:18px;margin-top:6px"></div><div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="c" style="flex:1;padding:10px;border-radius:999px;border:1px solid #ddd;background:#fff;font:600 14px Geist,system-ui,sans-serif;cursor:pointer">Cancel</button><button type="button" class="k" style="flex:1;padding:10px;border-radius:999px;border:0;background:#111;color:#fff;font:600 14px Geist,system-ui,sans-serif;cursor:pointer">Continue</button></div>');
      const inp = m.querySelector("input"), er = m.querySelector(".e");
      m.querySelector(".c").onclick = () => { m.remove(); done(false) };
      m.querySelector(".k").onclick = async () => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(inp.value)) { er.textContent = "Pick your birthday."; return }
        const { j } = await call({ op: "age18", bday: inp.value }); m.remove();
        if (j.ok) done(true); else { if (j.error === "under_18") no18(); else alert(why(j)); done(false) }
      };
    });
  }
  let SJ, EC;
  const loadStripe = () => SJ || (SJ = new Promise((ok, no) => { if (window.Stripe) return ok(window.Stripe(PK)); const sc = document.createElement("script"); sc.src = "https://js.stripe.com/v3/"; sc.onload = () => window.Stripe ? ok(window.Stripe(PK)) : no(new Error("stripe_load")); sc.onerror = () => { SJ = null; no(new Error("stripe_load")) }; document.head.appendChild(sc) }));
  function closeEmbed() { try { EC && EC.destroy() } catch (e) { } EC = null; const m = document.getElementById("yaiPay"); if (m) m.remove() }
  async function embed(plan, trial) {   // Stripe's checkout inside a Yathin AI popup; card details stay inside Stripe's own frame
    closeEmbed();
    const m = document.createElement("div"); m.id = "yaiPay";
    m.style.cssText = "position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px";
    m.innerHTML = '<div style="position:relative;background:#fff;border-radius:20px;width:min(1000px,100%);max-height:92vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.3)"><div style="display:flex;align-items:center;justify-content:space-between;padding:14px 18px;border-bottom:1px solid #eee;font:700 16px Geist,system-ui,sans-serif;color:#111">Yathin AI+<button type="button" aria-label="Close" style="border:0;background:#f2f2f2;border-radius:999px;width:32px;height:32px;cursor:pointer;font-size:18px">×</button></div><div id="yaiPayBox" style="min-height:420px;padding:8px"><p style="text-align:center;margin-top:160px;font:500 14px system-ui;color:#666">Loading secure checkout…</p></div></div>';
    m.querySelector("button").onclick = closeEmbed; m.onclick = e => { if (e.target === m) closeEmbed() };
    document.body.appendChild(m);
    try {
      const stripe = await loadStripe();
      // ask the brain first, so its exact error (not a Stripe.js one) reaches the user
      const { j } = await call({ op: "checkout", plan, trial, ret: location.pathname, embed: true });
      if (j.url) { location.href = j.url; return }
      if (!j.clientSecret) { const er = new Error(j.error || "no_secret"); er.j = j; throw er }
      const fetchClientSecret = async () => j.clientSecret;
      const init = stripe.initEmbeddedCheckout || stripe.createEmbeddedCheckoutPage;
      EC = await init.call(stripe, { fetchClientSecret });
      const box = document.getElementById("yaiPayBox"); if (!box) { closeEmbed(); return } box.innerHTML = ""; EC.mount(box);
    } catch (e) {
      closeEmbed();
      if (String(e.message) === "already_plus") { refresh(true); return }
      if (String(e.message) === "under_18") { no18(); return }
      if (String(e.message) === "login_required") { relogin("Sign in with Google again to continue."); return }
      try { console.warn("[Yathin AI+] checkout failed:", e.j || e) } catch (x) { }
      alert(why(e.j || { error: e.message === "stripe_load" ? "stripe_load" : "", message: e.j ? "" : e.message }));
    }
  }
  let PLAN = "month";
  const PR = { month: "$15.99/month", year: "$55.99/year" };
  function picker(box, rerender) {   // Monthly / Yearly switch
    const w = document.createElement("div"); w.style.cssText = "display:flex;gap:6px;margin-top:10px;background:rgba(0,0,0,.06);border-radius:999px;padding:4px";
    [["month", "Monthly · $15.99"], ["year", "Yearly · $55.99"]].forEach(([k, t]) => { const x = document.createElement("button"); x.type = "button"; x.textContent = t; const on = PLAN === k;
      x.style.cssText = "flex:1;border:0;border-radius:999px;padding:7px 6px;cursor:pointer;font:600 12.5px Geist,system-ui,sans-serif;" + (on ? "background:#fff;color:#111;box-shadow:0 1px 4px rgba(0,0,0,.12)" : "background:transparent;color:#555");
      x.onclick = e => { e.stopPropagation(); if (PLAN !== k) { PLAN = k; rerender() } }; w.appendChild(x) });
    box.appendChild(w);
  }
  const fmt = ms => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  function renderProf() {        // the old page's profile menu box
    const card = document.querySelector("#prof .plus"); if (!card || OFF) return;
    const key = (ST && ST.plus ? "on:" + ST.status + ST.periodEnd + ST.src : "off:" + (trialOk() ? 0 : 1) + (sess() ? 1 : 0)) + (ST && ST.unlimited ? "u" : "") + (FRN() ? "f" : "") + PLAN;
    if (card.dataset.k === key) return; card.dataset.k = key;
    const tag = card.querySelector("span"); let box = card.querySelector(".yai-plus-cta");
    if (!box) { box = document.createElement("div"); box.className = "yai-plus-cta"; card.appendChild(box) }
    box.innerHTML = "";
    const b = (txt, fn, gold) => { const x = document.createElement("button"); x.type = "button"; x.textContent = txt; x.style.cssText = "display:block;width:100%;box-sizing:border-box;margin-top:8px;padding:8px;border-radius:999px;cursor:pointer;font:600 12.5px Geist,sans-serif;" + (gold ? "border:0;background:linear-gradient(135deg,#f5b301,#e08a00);color:#fff" : "border:1px solid #ddd;background:#fff;color:#111"); x.onclick = e => { e.stopPropagation(); go(fn[0], fn[1], x, fn[2]) }; box.appendChild(x) };
    if (ST && ST.plus) {
      if (tag) tag.textContent = ST.status === "trialing" ? "FREE TRIAL" : "YOUR PLAN";
      const pt = document.getElementById("planTxt"); if (pt) pt.textContent = "Yathin AI+ ✨";
      const p = document.createElement("div"); p.style.cssText = "margin-top:8px;font-weight:600";
      p.textContent = ST.status === "trialing" && ST.trialEnd ? "Free trial until " + fmt(ST.trialEnd) + "." : ST.status === "past_due" ? "Last payment didn't go through. Update your card." : ST.periodEnd ? (ST.renews ? "Renews " : "Ends ") + fmt(ST.periodEnd) + "." : "";
      if (!paid()) p.textContent = ST.status === "trialing" && ST.trialEnd ? "Free trial until " + fmt(ST.trialEnd) + "." : ST.periodEnd ? "AI+ until " + fmt(ST.periodEnd) + "." : "AI+ on this account.";
      box.appendChild(p); if (paid()) b("Manage plan", ["portal", ""]); else { picker(box, () => { card.dataset.k = ""; renderProf() }); b("Buy now · " + PR[PLAN], ["checkout", PLAN, false]) }
    } else {
      const trial = trialOk();
      if (tag) tag.textContent = trial ? "7-DAY FREE TRIAL" : "AVAILABLE NOW";
      picker(box, () => { card.dataset.k = ""; renderProf() });
      if (trial) b("Start 7-day free trial", ["checkout", PLAN, true], true);
      b("Buy now · " + PR[PLAN], ["checkout", PLAN, false], !trial);
      const n = document.createElement("div"); n.style.cssText = "margin-top:6px;font-size:11.5px;opacity:.7"; n.textContent = FRN() + (trial ? TRIALN : "") + OSN + "Cancel anytime. Payments by Stripe."; box.appendChild(n);
    }
    unlBox(box); invBox(box);
  }
  function invBox(box) {          // Invite friends: one link per account, up to 3 friends get 25% off AI+ (the server decides everything)
    const card = box.closest(".plus") || box, host = card.parentNode; document.querySelectorAll("#prof .yai-inv").forEach(x => x.remove());
    if (!sess()) return;
    const w = document.createElement("div"); w.className = "yai-inv"; w.style.cssText = "margin-top:12px;padding:12px 14px;border-radius:16px;border:1px solid rgba(245,179,1,.45);background:rgba(245,179,1,.08);font-size:13px";
    w.innerHTML = '<div style="font-weight:700">🎁 Invite friends</div><div style="font-size:11.5px;opacity:.75;margin-top:2px">Up to 3 friends get 25% off their first Yathin AI+ payment. Your link doesn\'t work for you.</div>';
    const x = document.createElement("button"); x.type = "button"; x.textContent = "Get my invite link"; x.style.cssText = "display:block;width:100%;box-sizing:border-box;margin-top:8px;padding:8px;border-radius:999px;cursor:pointer;font:600 12.5px Geist,sans-serif;border:1px solid #ddd;background:#fff;color:#111";
    x.onclick = async e => {
      e.stopPropagation(); x.disabled = true; x.textContent = "Getting your link…";
      const r = await of(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ v: 2, mode: "plus", op: "invite", auth: sess() }) }).then(async q => ({ ok: q.ok, j: await q.json().catch(() => ({})) }), () => ({ ok: false, j: { error: "network" } }));
      x.disabled = false;
      if (!r.ok || !r.j.url) { x.textContent = "Get my invite link"; if (r.j.error === "login_required") relogin("Sign in with Google again to get your invite link."); else alert(why(r.j)); return }
      const inp = document.createElement("input"); inp.readOnly = true; inp.value = r.j.url; inp.style.cssText = "width:100%;box-sizing:border-box;margin-top:8px;padding:7px 10px;border:1px solid #ddd;border-radius:10px;font:12px ui-monospace,monospace";
      inp.onclick = e2 => { e2.stopPropagation(); inp.select() };
      const st = document.createElement("div"); st.style.cssText = "margin-top:6px;font-size:11.5px;opacity:.75"; st.textContent = r.j.left ? r.j.used + " of " + r.j.max + " friends have used it. Only share it with people you know." : "All " + r.j.max + " friends have used your link. Thank you!";
      x.textContent = "Copy link"; x.onclick = async e3 => { e3.stopPropagation(); try { await navigator.clipboard.writeText(r.j.url); x.textContent = "Copied ✓" } catch (er) { inp.select(); x.textContent = "Select and copy the link" } };
      w.insertBefore(inp, x); w.appendChild(st);
    };
    w.appendChild(x); host.insertBefore(w, (document.querySelector("#prof .yai-unl") || card).nextSibling);
  }
  function unlBox(box) {          // one-time "No limits" unlock for every Yathin Looops app
    const card = box.closest(".plus") || box, host = card.parentNode; document.querySelectorAll("#prof .yai-unl").forEach(x => x.remove());
    const w = document.createElement("div"); w.className = "yai-unl"; w.style.cssText = "margin-top:12px;padding:12px 14px;border-radius:16px;border:1px solid rgba(168,85,247,.35);background:linear-gradient(135deg,rgba(168,85,247,.08),rgba(236,72,153,.08));font-size:13px";
    const isPlus = !!(ST && ST.plus) || !!(window.YAAccount && window.YAAccount.plus());
    if (ST && ST.unlimited) { w.innerHTML = '<div style="font-weight:700">♾️ No limits ✓</div><div style="font-size:11.5px;opacity:.7;margin-top:2px">No Yathin AI limits in every Yathin Looops app.</div>'; host.insertBefore(w, card.nextSibling); return }
    const pr = isPlus ? "$5.99" : "$15.99";
    w.innerHTML = '<div style="font-weight:700">♾️ No limits</div><div style="font-size:11.5px;opacity:.7;margin:2px 0 0">Pay once, use Yathin AI with no limits in every Yathin Looops app.' + (isPlus ? " Your AI+ price." : " $5.99 if you have AI+.") + '</div>';
    const x = document.createElement("button"); x.type = "button"; x.textContent = "Remove limits · " + pr + " once"; x.style.cssText = "display:block;width:100%;box-sizing:border-box;margin-top:8px;padding:8px;border-radius:999px;cursor:pointer;font:600 12.5px Geist,sans-serif;border:0;background:linear-gradient(90deg,#a855f7,#ec4899);color:#fff";
    x.onclick = async () => {
      if (!sess()) { if (window.YAI2) window.YAI2.openLogin("Sign in with Google to remove limits."); return }
      if (!(await adultOk())) return;
      x.disabled = true; x.textContent = "Opening Stripe…";
      const { j } = await call({ op: "unlimited", ret: location.pathname, aiPlus: isPlus });
      if (j.url) { location.href = j.url; return }
      x.disabled = false; x.textContent = "Remove limits · " + pr + " once";
      if (j.error === "already_unlimited") { refresh(true); return }
      if (j.error === "login_required") { relogin("Sign in with Google again to remove limits."); return }
      alert(why(j));
    };
    w.appendChild(x); host.insertBefore(w, card.nextSibling);
  }
  function render() {
    renderProf();
    document.querySelectorAll(".plan.plus").forEach(card => {
      if (OFF) return;   // keep "Coming Soon" until Stripe is switched on
      let box = card.querySelector(".yai-plus-cta");
      const old = card.querySelector("button.btn[disabled]:not(.yai-plus-btn)"); if (old && !box) { box = document.createElement("div"); box.className = "yai-plus-cta"; old.replaceWith(box) }
      if (!box) return;
      const tag = card.querySelector(".tag"); const key = (ST && ST.plus ? "on:" + ST.status + ST.periodEnd + ST.src : "off:" + (trialOk() ? 0 : 1)) + (FRN() ? "f" : "") + PLAN;
      if (box.dataset.k === key) return; box.dataset.k = key;
      box.innerHTML = "";
      const b = (txt, fn, ghost) => { const x = document.createElement("button"); x.className = "btn yai-plus-btn" + (ghost ? " ghost" : ""); x.style.cssText = "width:100%;margin-top:10px"; x.textContent = txt; x.onclick = () => fn(x); box.appendChild(x); return x };
      if (ST && ST.plus) {
        if (tag) tag.textContent = ST.status === "trialing" ? "Free trial" : "Your plan";
        const p = document.createElement("p"); p.style.cssText = "margin:10px 0 0;font-weight:600";
        p.textContent = ST.status === "trialing" && ST.trialEnd ? "You're on AI+. Free trial until " + fmt(ST.trialEnd) + "." : ST.status === "past_due" ? "You're on AI+, but your last payment didn't go through. Update your card." : "You're on AI+." + (ST.periodEnd ? (ST.renews ? " Renews " : " Ends ") + fmt(ST.periodEnd) + "." : "");
        if (!paid()) p.textContent = ST.status === "trialing" && ST.trialEnd ? "You're on AI+. Free trial until " + fmt(ST.trialEnd) + "." : "You're on AI+" + (ST.periodEnd ? " until " + fmt(ST.periodEnd) : "") + ".";
        box.appendChild(p); if (paid()) b("Manage plan", x => go("portal", "", x), true); else { picker(box, () => { box.dataset.k = ""; render() }); b("Buy now · " + PR[PLAN], x => go("checkout", PLAN, x, false)) }
      } else {
        const trial = trialOk();
        if (tag) tag.textContent = trial ? "7-day free trial" : "Available now";
        picker(box, () => { box.dataset.k = ""; render() });
        if (trial) b("Start 7-day free trial", x => go("checkout", PLAN, x, true));
        b("Buy now · " + PR[PLAN], x => go("checkout", PLAN, x, false), trial);
        const n = document.createElement("p"); n.style.cssText = "margin:8px 0 0;font-size:13px;opacity:.75"; n.textContent = FRN() + (trial ? TRIALN : "") + OSN + "Cancel anytime in Manage plan. Payments by Stripe."; box.appendChild(n);
      }
    });
  }
  new MutationObserver(() => { if (document.querySelector(".plan.plus,#prof .plus")) render() }).observe(document.body, { childList: true, subtree: true });
  const q = new URLSearchParams(location.search).get("plus");
  if (q) { history.replaceState(null, "", location.pathname + location.hash); }
  const uq = new URLSearchParams(location.search).get("unlimited"); if (uq) history.replaceState(null, "", location.pathname + location.hash);
  if (uq === "done") refresh(true).then(() => { if (ST && ST.unlimited) alert("No limits unlocked! Yathin AI has no limits for you now, in every Yathin Looops app.") });
  else if (q === "done") { refresh(true).then(() => { if (ST && ST.plus) alert(ST.status === "trialing" ? "Welcome to Yathin AI+! Your 7-day free trial has started." : "Welcome to Yathin AI+!"); }) } else if (uq !== "done") refresh(false);
  window.addEventListener("storage", e => { if (e.key === "yai2-sess" || e.key === "yai-user") refresh(false) });
})();
