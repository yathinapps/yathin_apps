/* Yathin AI sign-in for the extra pages (API, Voice, Robot Studio). Same Google account + session as /yathinai/
   (localStorage yai-user + yai2-sess), so signing in on one page signs you in on all of them. */
(function () {
  var BRAIN = "https://yathin-ai.yathinlooops.workers.dev";
  var GCID = "148201480683-9894qd6i7mjoqmrujbvq50k0pekqtafs.apps.googleusercontent.com";
  var L = localStorage, subs = [];
  function sess() { try { var s = JSON.parse(L.getItem("yai2-sess") || "null"); return s && s.u === L.getItem("yai-user") && s.x > Date.now() ? s.t : undefined } catch (e) { } }
  function user() { var u = L.getItem("yai-user"); return u && u !== "guest" && sess() ? u : "" }
  function kid() { return L.getItem("yai-kid") === "1" }
  function emit() { subs.forEach(function (f) { try { f(user()) } catch (e) { } }) }
  function post(body) { return fetch(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(body) }).then(function (r) { return r.json().then(function (j) { j._status = r.status; return j }) }) }
  function setKid(k) { L.setItem("yai-kid", k ? "1" : "0"); var u = L.getItem("yai-user"); if (u && u !== "guest") { var m = {}; try { m = JSON.parse(L.getItem("yai-agefor") || "{}") } catch (e) { } m[u] = k ? 1 : 0; L.setItem("yai-agefor", JSON.stringify(m)) } }
  async function syncAge() {   // the account's Kids / grown-up choice lives on the server too
    var t = sess(); if (!t) return null;
    try { var j = await post({ mode: "age", auth: t }); if (j.kid === 0 || j.kid === 1) setKid(j.kid === 1); return j.kid } catch (e) { return null }
  }
  async function answerAge(isKid) { var t = sess(); if (!t) return; await post({ mode: "age", auth: t, set: isKid ? 1 : 0 }).catch(function () { }); setKid(isKid); emit() }
  async function done(r) {
    try {
      var b = r.credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"), j = JSON.parse(decodeURIComponent(escape(atob(b)))), e = String(j.email || "").toLowerCase();
      if (!e) throw 0;
      var a = await post({ v: 2, mode: "auth", credential: r.credential });
      if (!a.ok || !a.session) throw 0;
      L.setItem("yai-user", e); L.setItem("yai2-sess", JSON.stringify({ u: a.email || e, t: a.session, x: Date.now() + (a.days || 30) * 864e5 - 36e5 }));
      if (!L.getItem("yai-name")) L.setItem("yai-name", j.given_name || j.name || e.split("@")[0]);
      if (j.picture) L.setItem("yai-pic", j.picture);
      var m = {}; try { m = JSON.parse(L.getItem("yai-agefor") || "{}") } catch (x) { } if (e in m) setKid(m[e] === 1); else L.removeItem("yai-kid");
      await syncAge(); emit();
    } catch (x) { alert("Google sign-in didn't work. Please try again.") }
  }
  function button(el) {   // draws Google's own button into el (loads Google's script the first time)
    function draw() { google.accounts.id.initialize({ client_id: GCID, callback: done, ux_mode: "popup" }); google.accounts.id.renderButton(el, { theme: "outline", size: "large", shape: "pill", text: "signin_with" }) }
    if (window.google && google.accounts) return draw();
    var s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.async = true; s.onload = draw; document.head.append(s);
  }
  function signOut() { L.removeItem("yai2-sess"); L.setItem("yai-user", "guest"); L.removeItem("yai-kid"); emit() }
  // ask Yathin AI (the same chat the web app uses; the session decides the limits, no API key needed)
  async function ask(messages, opts) {
    opts = opts || {};
    var r = await fetch(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ mode: "chat", messages: messages, kid: kid() || !!opts.kid, plus: L.getItem("yai-plus") === "1", auth: sess(), web: opts.web }) });
    if (r.status === 429) throw new Error("limit");
    if (!r.ok) throw new Error("busy");
    var x = await r.text(), out = ""; x.split("\n").forEach(function (l) { if (l.indexOf("data:") === 0) { var d = l.slice(5).trim(); if (d && d !== "[DONE]") { try { out += JSON.parse(d).choices[0].delta.content || "" } catch (e) { } } } });
    return out.trim();
  }
  window.YAI = { BRAIN: BRAIN, sess: sess, user: user, kid: kid, button: button, signOut: signOut, onChange: function (f) { subs.push(f) }, post: post, ask: ask, syncAge: syncAge, answerAge: answerAge };
})();
