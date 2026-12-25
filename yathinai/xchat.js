/* Yathin AI: "Let Yathin AI look at my other chats" (cross-chat memory).
   Everything here runs on this device. It reads only the chats of the account that is signed in right now
   (the page keeps other accounts' chats put away under yai-data:<email>; this file never reads those),
   picks the few snippets that match the new message (BM25 over titles + messages, plus the last few chat titles),
   and builds a short "From your other chats:" block that index.html adds to the Yathin AI brain request only
   (never to the Pollinations fallback). Kids mode: only chats that were made in Kids mode. */
(function () {
  "use strict";
  var L = localStorage, MAX = 2000, KEY = "yai-xcoff";
  var STOP = new Set("a an the and or but if then so to of in on at by for with about from into over after before is are was were be been being am do does did have has had i me my mine you your yours we our us it its this that these those there here what which who whom whose when where why how can could should would will shall may might must not no yes just also very really too more most some any all each every than as like get got make made tell know think want need please thanks thank hi hello hey ok okay yeah sure one two lot lots thing things stuff yathin ai chat chats talk talked talking said say other earlier before previous past last time ago yesterday today remember".split(" "));

  function user() { var u = L.getItem("yai-user"); return u || "" }
  /* the chats in memory belong to the signed-in account only when the page's owner mark says so */
  function ownerOk() { var u = user(); if (!u) return false; var o = L.getItem("yai-owner"); return u === "guest" ? (!o || o === "guest") : o === u }
  function offMap() { try { var m = JSON.parse(L.getItem(KEY) || "{}"); return m && typeof m === "object" && !Array.isArray(m) ? m : {} } catch (e) { return {} } }
  function enabled() { var u = user(); return !!u && !offMap()[u] }   // default ON (grown-ups and Kids mode)
  function setEnabled(on) { var u = user(); if (!u) return; var m = offMap(); if (on) delete m[u]; else m[u] = 1; try { L.setItem(KEY, JSON.stringify(m)) } catch (e) { } }

  function clean(t) {
    return String(t || "").replace(/```[\s\S]*?(```|$)/g, " [code] ").replace(/<[^>]{0,400}>/g, " ").replace(/\[Attached PDF:[\s\S]*$/, " [PDF] ")
      .replace(/[*#|`_>]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function stem(w) { if (w.length > 5 && /ing$/.test(w)) return w.slice(0, -3); if (w.length > 4 && /ed$/.test(w)) return w.slice(0, -2); if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + "y"; if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1); return w }
  function toks(t) { var m = String(t || "").toLowerCase().match(/[\p{L}\p{N}]+/gu) || [], o = []; for (var i = 0; i < m.length && o.length < 4000; i++) { var w = m[i]; if (w.length < 2 || STOP.has(w)) continue; o.push(stem(w)) } return o }
  function ago(ts) {
    var d = Math.floor((Date.now() - ts) / 864e5);
    if (!(ts > 0) || d < 0) return ""; if (d === 0) return "today"; if (d === 1) return "yesterday"; if (d < 7) return d + " days ago"; if (d < 14) return "last week";
    if (d < 60) return Math.round(d / 7) + " weeks ago"; return Math.round(d / 30) + " months ago";
  }
  var RECAP = /\b(other|earlier|previous|past|old|older|recent|last|my)\s+(chats?|conversations?|talks?)\b|\bwhat (did|have) (we|i) (talk|chat|discuss)(ed)? about\b|\b(we|you and i) (talked|chatted|discussed|spoke)\b|\blast time\b|\bremember (when|what|our|the)\b|\byesterday\b/i;

  /* chats -> usable list (damaged entries are skipped, never thrown on) */
  function usable(P, curId, kid) {
    var out = [];
    if (!Array.isArray(P)) return out;
    for (var i = 0; i < P.length && i < 60; i++) {
      var p = P[i];
      try {
        if (!p || typeof p !== "object" || !Array.isArray(p.msgs) || p.id === curId) continue;
        if (kid && p.kid !== 1) continue;                     // Kids mode: only that kid's own (Kids mode) chats
        var msgs = p.msgs.filter(function (m) { return m && typeof m.content === "string" && (m.role === "user" || m.role === "assistant") && !m.gen }).slice(-200);
        if (!msgs.some(function (m) { return m.role === "user" })) continue;
        var title = typeof p.title === "string" ? p.title.slice(0, 80) : "Chat";
        out.push({ p: p, id: p.id, title: title, ts: +(p.at || p.id) || 0, msgs: msgs });
      } catch (e) { }
    }
    return out;
  }

  /* BM25 over each chat (title counted 3 times) */
  function rank(list, q) {
    var qt = Array.from(new Set(toks(q))); if (!qt.length) return [];
    var docs = list.map(function (c) {
      var t = toks(c.title), all = t.concat(t, t);
      c.msgs.forEach(function (m) { all = all.concat(toks(m.content.slice(0, 4000))) });
      var tf = new Map(); all.forEach(function (w) { tf.set(w, (tf.get(w) || 0) + 1) });
      return { c: c, tf: tf, len: all.length || 1 };
    });
    var N = docs.length, avg = docs.reduce(function (s, d) { return s + d.len }, 0) / (N || 1), k1 = 1.2, b = 0.75;
    var df = {}; qt.forEach(function (w) { df[w] = docs.filter(function (d) { return d.tf.has(w) }).length });
    return docs.map(function (d) {
      var s = 0, hit = 0;
      qt.forEach(function (w) { var f = d.tf.get(w) || 0; if (!f) return; hit++; var idf = Math.log(1 + (N - df[w] + 0.5) / (df[w] + 0.5)); s += idf * f * (k1 + 1) / (f + k1 * (1 - b + b * d.len / avg)) });
      var age = (Date.now() - d.c.ts) / 864e5; if (s > 0 && age >= 0 && age < 30) s *= 1 + 0.15 * (1 - age / 30);   // small nudge for recent chats
      return { c: d.c, s: s, hit: hit };
    }).filter(function (r) { return r.s > 0 }).sort(function (a, b) { return b.s - a.s });
  }

  /* the best few lines of one chat for this question */
  function snippet(c, q, room, bad) {
    var qt = new Set(toks(q)), pairs = [];
    for (var i = 0; i < c.msgs.length; i++) {
      var m = c.msgs[i]; if (m.role !== "user") continue;
      var a = c.msgs[i + 1] && c.msgs[i + 1].role === "assistant" ? c.msgs[i + 1].content : "";
      var sc = 0; toks(m.content.slice(0, 4000) + " " + a.slice(0, 4000)).forEach(function (w) { if (qt.has(w)) sc++ });
      pairs.push({ i: i, u: clean(m.content), a: clean(a), sc: sc });
    }
    if (!pairs.length) return "";
    var best = pairs.slice().sort(function (x, y) { return y.sc - x.sc || x.i - y.i })[0];
    if (!best.sc) best = pairs[0];                              // title matched: the first question says what the chat was about
    var u = best.u.slice(0, 260), a = best.a.slice(0, 320);
    if (bad && (bad(u) || bad(a))) return "";
    var s = "You: " + u + (best.u.length > 260 ? "…" : "") + (a ? "\nYathin AI: " + a + (best.a.length > 320 ? "…" : "") : "");
    return s.slice(0, Math.max(0, room));
  }

  /* opts: {P, curId, q, kid, max, bad}. Returns null or {block, used:[{id,t}]} */
  function build(opts) {
    try {
      if (!opts || !enabled() || !ownerOk()) return null;
      var max = Math.min(MAX, Math.floor(opts.max || MAX)); if (max < 300) return null;
      var q = String(opts.q || "").slice(0, 8000), list = usable(opts.P, opts.curId, !!opts.kid), recap = RECAP.test(q);
      var head = "From your other chats (saved on this device for this account; earlier conversations with the same user). Use them only when they help: refer back naturally (like \"like we talked about yesterday…\"), and never claim to remember anything that is not written here.";
      if (!list.length) return recap ? { block: (head + "\nThe user has no other saved chats" + (opts.kid ? " in Kids mode" : "") + " on this device yet.").slice(0, max), used: [] } : null;
      var byNew = list.slice().sort(function (a, b) { return b.ts - a.ts });
      var titles = "Recent chat titles: " + byNew.slice(0, 5).map(function (c) { var w = ago(c.ts); return "\"" + clean(c.title).slice(0, 50) + "\"" + (w ? " (" + w + ")" : "") }).join(", ");
      var picks = rank(list, q), top = picks.length ? picks[0].s : 0;
      picks = picks.filter(function (r) { return r.s >= top * 0.35 && (r.hit >= 2 || r.s >= 1.2) }).slice(0, 3).map(function (r) { return r.c });
      if (recap && picks.length < 3) byNew.forEach(function (c) { if (picks.length < 3 && picks.indexOf(c) < 0) picks.push(c) });
      if (!picks.length && !recap) return null;                 // nothing related: send nothing (titles alone only for a recap question)
      var out = head + "\n" + titles, used = [];
      for (var i = 0; i < picks.length; i++) {
        var c = picks[i], w = ago(c.ts), h = "\n\n[Chat \"" + clean(c.title).slice(0, 60) + "\"" + (w ? ", " + w : "") + "]\n", room = max - out.length - h.length;
        if (room < 80) break;
        var s = snippet(c, q, room, opts.bad); if (!s) continue;
        out += h + s; used.push({ id: c.id, t: c.title });
      }
      if (out.length > max) out = out.slice(0, max);
      if (!used.length && !recap) return null;
      return { block: out, used: used };
    } catch (e) { return null }
  }

  /* "Used 2 of your other chats" under a reply; titles go in as text (never HTML) */
  function tag(box, used, open) {
    try {
      if (!box || !Array.isArray(used) || !used.length || !box.parentNode) return;
      var old = box.nextElementSibling; if (old && old.classList.contains("xcUsed")) old.remove();
      var d = document.createElement("div"); d.className = "xcUsed";
      d.append(document.createTextNode("🧠 Used " + used.length + " of your other chats: "));
      used.slice(0, 3).forEach(function (u, i) {
        var b = document.createElement("button"); b.type = "button"; b.textContent = String(u && u.t || "Chat").slice(0, 60);
        b.title = "Open this chat"; b.onclick = function () { if (open) open(u.id) };
        if (i) d.append(document.createTextNode(", "));
        d.append(b);
      });
      box.insertAdjacentElement("afterend", d);
    } catch (e) { }
  }

  /* settings checkbox in the profile (per account on this device) */
  function drawToggle() { var c = document.getElementById("xcIn"); if (c) c.checked = enabled() }
  function wire() {
    var c = document.getElementById("xcIn"); if (!c) return;
    drawToggle(); c.onchange = function () { setEnabled(c.checked) };
    var me = document.getElementById("meBtn"); if (me) me.addEventListener("click", function () { setTimeout(drawToggle, 0) });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire); else wire();

  window.YXC = { build: build, tag: tag, enabled: enabled, setEnabled: setEnabled, drawToggle: drawToggle, _rank: rank, _toks: toks };
})();
