/* Maker 2.0 Websites: code a website (or turn a design into one) and host it on Maker, public or private. */
(function () {
  var BRAIN = "https://yathin-ai.yathinlooops.workers.dev", L = localStorage, $ = function (i) { return document.getElementById(i) }, MK = function () { return window.mkMaker || {} };
  var SDK = new URL("sdk.js?v=2", location.href).href;
  function withSdk(h) { h = String(h || ""); var tag = '<script src="' + SDK + '"><\/script>'; var m = /<head[^>]*>/i.exec(h); return m ? h.slice(0, m.index + m[0].length) + tag + h.slice(m.index + m[0].length) : tag + h }
  var SITE = location.href.replace(/[#?].*$/, "").replace(/[^\/]*$/, "") + "site/?id=";
  function sess() { try { var s = JSON.parse(L.getItem("yai2-sess") || "null"); return s && s.u === L.getItem("yai-user") && s.x > Date.now() ? s.t : undefined } catch (e) { } }
  function link(id, vis, key) { return SITE + id + (vis === "private" && key ? "&k=" + key : "") }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] }) }
  function toast(t, ms) { if (MK().toast) MK().toast(t, ms); else alert(t) }
  function dev() { var d = L.getItem("mk-dev"); if (!/^[a-z0-9]{32}$/.test(d || "")) { d = Array.from(crypto.getRandomValues(new Uint8Array(32)), function (x) { return "abcdefghijklmnopqrstuvwxyz0123456789"[x % 36] }).join(""); L.setItem("mk-dev", d) } return d }
  function api(body) { return fetch(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify(Object.assign({ v: 2, mode: "site", dev: dev() }, body)) }).then(function (r) { return r.json() }) }
  var STARTER = "", EMPTY = '<!doctype html><html><body style="margin:0;height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;color:#888;background:#fafafa;text-align:center"><div><div style="font-size:44px">🌐</div><h2 style="margin:8px 0 4px;color:#333">No site to view</h2><p style="margin:0">Describe a website above and press Write it, or type your code.</p></div></body></html>';

  var css = document.createElement("style");
  css.textContent = "#mkw{position:fixed;inset:0;z-index:150;background:#f5f5f7;display:none;flex-direction:column;font-family:Geist,Inter,system-ui,sans-serif;color:#111}#mkw.on{display:flex}" +
    ".mkw-t{display:flex;gap:8px;align-items:center;padding:10px 14px;background:linear-gradient(90deg,#0ea5e9,#7c3aed,#db2777);color:#fff;flex-wrap:wrap}.mkw-t input{background:rgba(255,255,255,.18);border:0;color:#fff;font:600 16px/1 inherit;padding:8px 10px;border-radius:10px;min-width:120px;flex:1;max-width:280px}" +
    ".mkw-t button,.mkw-b{border:0;border-radius:999px;padding:9px 14px;font:600 14px/1 inherit;cursor:pointer;background:rgba(255,255,255,.2);color:#fff}.mkw-t .pub{background:#fff;color:#4c1d95}" +
    ".mkw-vis{display:inline-flex;background:rgba(0,0,0,.2);border-radius:999px;padding:3px}.mkw-vis button{background:none;padding:7px 11px}.mkw-vis button.on{background:#fff;color:#111}" +
    ".mkw-m{flex:1;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:minmax(0,1fr);min-height:0}.mkw-l{display:flex;flex-direction:column;min-height:0;border-right:1px solid #ddd;background:#1e1e2e}" +
    ".mkw-ai{display:flex;gap:6px;padding:8px;background:#151521}.mkw-ai input{flex:1;min-width:0;border:0;border-radius:10px;padding:9px 10px;font:14px inherit;background:#2a2a3d;color:#fff}.mkw-ai button{border:0;border-radius:10px;padding:0 12px;font:600 14px inherit;cursor:pointer;background:linear-gradient(90deg,#a855f7,#ec4899);color:#fff;white-space:nowrap}" +
    "#mkwc{flex:1;border:0;resize:none;padding:14px;font:13px/1.55 ui-monospace,Consolas,Menlo,monospace;background:#1e1e2e;color:#e5e7eb;outline:none;tab-size:2;white-space:pre}#mkws{color:#a1a1aa;font-size:12px;padding:6px 10px;background:#151521;min-height:16px}" +
    ".mkw-r{position:relative;background:#fff;min-height:0;overflow:hidden}.mkw-r iframe{border:0;width:100%;height:100%;display:block}.mkw-tab{display:none}" +
    "@media(max-width:800px){.mkw-m{grid-template-columns:1fr}.mkw-m.pv .mkw-l{display:none}.mkw-m:not(.pv) .mkw-r{display:none}.mkw-tab{display:inline-block}}" +
    "#mkwd{position:fixed;inset:0;z-index:160;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px}.mkwd{background:#fff;color:#111;border-radius:22px;padding:22px;max-width:420px;width:100%;font-family:Geist,Inter,system-ui,sans-serif}.mkwd h3{margin:0 0 8px}.mkwd p{color:#555;margin:0 0 12px;font-size:14px}" +
    ".mkwd .lnk{display:flex;gap:6px}.mkwd .lnk input{flex:1;min-width:0;border:1px solid #ddd;border-radius:10px;padding:9px}.mkwd button,.mkwd a.b{border:0;border-radius:999px;padding:9px 14px;font:600 14px/1 inherit;cursor:pointer;background:#111;color:#fff;text-decoration:none;display:inline-block}" +
    ".wlist{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;margin-top:14px}.wcard{border:1px solid rgba(0,0,0,.1);border-radius:16px;padding:14px}.wcard b{display:block;font-size:15px}.wcard small{color:var(--mut,#666)}.wcard .ac{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.wcard .ac button,.wcard .ac a{border:1px solid rgba(0,0,0,.15);background:none;color:inherit;border-radius:999px;padding:6px 10px;font:600 12px/1 inherit;cursor:pointer;text-decoration:none}";
  document.head.appendChild(css);

  var W = { id: "", name: "My website", vis: "public", kind: "code" }, pvT;
  function draftSave() { try { L.setItem("mk-web-draft", JSON.stringify({ id: W.id, name: $("mkwn").value, vis: W.vis, code: $("mkwc").value })) } catch (e) { } }
  function mount() {
    if ($("mkw")) return; var d = document.createElement("div"); d.id = "mkw";
    d.innerHTML = '<div class="mkw-t"><button type="button" id="mkwx">← Back</button><input id="mkwn" aria-label="Website name" value="My website"><button type="button" class="mkw-tab" id="mkwtab">👁 Preview</button><span style="flex:1"></span>' +
      '<span class="mkw-vis" role="group" aria-label="Who can see it"><button type="button" data-v="public">🌍 Public</button><button type="button" data-v="private">🔒 Private</button></span><button type="button" id="mkwdel" title="Delete this website" style="display:none">🗑 Delete</button><button type="button" class="pub" id="mkwp">🚀 Publish</button></div>' +
      '<div class="mkw-m" id="mkwm"><div class="mkw-l"><div class="mkw-ai"><input id="mkwq" placeholder="✨ Describe a website and AI codes it, e.g. a page for my lemonade stand"><button type="button" id="mkwg">Write it</button></div>' +
      '<textarea id="mkwc" spellcheck="false" placeholder="Your website code (HTML, CSS, JavaScript) shows up here." aria-label="HTML, CSS and JavaScript code"></textarea><div id="mkws">HTML, CSS and JavaScript. The preview updates as you type.</div></div>' +
      '<div class="mkw-r"><iframe id="mkwf" title="Preview" sandbox="allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox"></iframe></div></div>';
    document.body.appendChild(d);
    $("mkwx").onclick = function () { draftSave(); d.classList.remove("on"); document.documentElement.style.overflow = ""; list() };
    $("mkwtab").onclick = function () { var m = $("mkwm"); m.classList.toggle("pv"); this.textContent = m.classList.contains("pv") ? "‹/› Code" : "👁 Preview" };
    $("mkwc").oninput = function () { clearTimeout(pvT); pvT = setTimeout(function () { preview(); draftSave() }, 400) };
    $("mkwc").onkeydown = function (e) { if (e.key === "Tab") { e.preventDefault(); var t = this, a = t.selectionStart; t.setRangeText("  ", a, t.selectionEnd, "end"); t.oninput() } };
    $("mkwn").oninput = draftSave;
    d.querySelectorAll(".mkw-vis button").forEach(function (b) { b.onclick = function () { W.vis = b.dataset.v; visDraw(); draftSave() } });
    $("mkwp").onclick = function () { if (!$("mkwc").value.trim()) return toast("There's no website yet. Write it or type some code first."); publish($("mkwc").value, $("mkwn").value, "code") };
    $("mkwdel").onclick = async function () { if (!W.id || !confirm("Delete this website? Its link will stop working for everyone.")) return; var r = await api({ op: "delete", id: W.id }); if (r.ok) { W.id = ""; draftSave(); delDraw(); toast("Website deleted. Your code is still here if you want to publish again.") } else toast("Couldn't delete it.") };
    $("mkwg").onclick = aiWrite; $("mkwq").onkeydown = function (e) { if (e.key === "Enter") aiWrite() };
  }
  function delDraw() { var b = $("mkwdel"); if (b) b.style.display = W.id ? "" : "none" }
  function visDraw() { delDraw(); document.querySelectorAll("#mkw .mkw-vis button").forEach(function (b) { b.classList.toggle("on", b.dataset.v === W.vis) }) }
  function preview() { var c = $("mkwc").value; $("mkwf").srcdoc = c.trim() ? withSdk(c) : EMPTY }
  function openCode(o) {
    mount(); o = o || {}; var dr = null; try { dr = JSON.parse(L.getItem("mk-web-draft") || "null") } catch (e) { }
    if (o.fresh) dr = null; if (o.code != null) dr = { id: o.id || "", name: o.name, vis: o.vis, code: o.code };
    W.id = dr && dr.id || ""; W.vis = dr && dr.vis || "public"; $("mkwn").value = dr && dr.name || "My website"; $("mkwc").value = dr && dr.code && !/Hello, world!<\/h1>\s*\n\s*<p>This is my first website, made with Maker 2\.0/.test(dr.code) ? dr.code : STARTER;
    visDraw(); preview(); $("mkw").classList.add("on"); document.documentElement.style.overflow = "hidden"; draftSave();
  }
  function cleanCode(t) { t = String(t || "").replace(/^\s*```(?:html)?\s*/i, "").replace(/```[\s\S]*$/, "").trim(); var i = t.search(/<!doctype|<html/i); return i > 0 ? t.slice(i) : t }
  async function aiWrite() {
    var q = $("mkwq").value.trim(); if (!q) return $("mkwq").focus(); if (!MK().gem) return toast("AI isn't ready yet. Try again.");
    var cur = $("mkwc").value, edit = cur && cur !== STARTER && /edit|change|add|make it|remove|fix|more|finish|complete/i.test(q);
    $("mkwg").disabled = true; $("mkws").textContent = "✨ Writing your website…";
    try {
      var p = (edit ? "Here is a website's code:\n\n" + cur.slice(0, 30000) + "\n\nChange it like this: " + q + "\nReturn the FULL updated file." : "Write a complete, beautiful, modern, responsive single-file website for: " + q + ".") +
        " Use one HTML file with inline <style> and <script>. Everything must REALLY work, nothing fake or pretend. The page already has a free helper object called Maker (do not define it, do not add any API keys): for AI chat or answers use `const reply = await Maker.ai(text)` (or `await Maker.ai([{role:\"user\",content:\"...\"},{role:\"assistant\",content:\"...\"}])` for a chat with history); for web search use `const results = await Maker.search(query)` which returns [{title,url,snippet}], and show each result as a link (links open in a new tab by themselves); `Maker.open(url)` opens a site. Show a loading message while waiting and catch errors. DESIGN it the way a top studio would: (1) Decide the look first: one concept that fits the subject; CSS variables for a background, text, muted text and ONE accent colour (an optional second colour only for soft tints); a real Google Fonts pairing loaded with <link> (a characterful heading face plus a calm body face, e.g. Fraunces + Inter, Space Grotesk + Inter, Fredoka + Nunito, DM Serif Display + DM Sans); one spacing scale (8/16/24/40/64/112px) and one corner radius used everywhere. (2) Structure: a sticky header with the logo, links to sections that exist and one main button; a hero whose headline says plainly what this is, one sentence on who it is for, and ONE primary button; then 3 to 6 sections the subject really needs (features, how it works, gallery, menu or pricing, FAQ, contact; a school project needs its method and results, not pricing or reviews) and a small footer. Write specific copy from the user's own names, places, times and facts; never lorem ipsum, 'Your text here' or made-up phone numbers. (3) Quality: semantic HTML (header, nav, main, section, footer); mobile-first with no sideways scrolling at 390px and tap targets of 44px; text contrast of at least 4.5:1; alt text on images; visible :focus-visible outlines; inputs with labels; a dark/light toggle; and @media (prefers-reduced-motion: reduce) that turns motion off. (4) Motion: only a subtle fade/slide-in (give those elements the class reveal and add the class visible when they scroll in) and a gentle hover lift; no marquees, endless bouncing or autoplay sound. (5) Images: only image links the user gave you; otherwise CSS gradients, shapes, emoji or inline SVG, never invented image URLs. (6) Safety: no password fields, payment forms or forms that send data to other sites; a contact form just shows a thank-you message. Before answering, check: nothing overflows at 390px, every link has a target, every button does something, all text is readable in both themes. Kid-friendly content only. Reply with ONLY the HTML code, no explanation.";
      p += " Keep it compact (under 300 lines) so it fits in one reply, and always finish with </html>.";
      window.YAI_KIND = "code"; window.YAI_CONT = false;
      var t0 = Date.now(), tick = setInterval(function () { $("mkws").textContent = "✨ Writing your website… " + Math.round((Date.now() - t0) / 1000) + "s (big websites can take up to a minute)" }, 1000), t;
      function late(ms) { return new Promise(function (_, no) { setTimeout(function () { no(new Error("timeout")) }, ms) }) }
      try { t = await Promise.race([MK().gem(p, false, 12000), late(100000)]) }
      catch (e1) {   /* own Gemini key failed or hung: try Yathin AI's free servers once */
        $("mkws").textContent = "✨ Trying Yathin AI's servers…";
        var r = await Promise.race([fetch(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ v: 2, mode: "gem", app: "maker", kind: "code", model: "gemini-flash-latest", auth: sess(), req: { contents: [{ role: "user", parts: [{ text: p }] }], generationConfig: { maxOutputTokens: 12000 } } }) }), late(100000)]).catch(function () { return null });
        var j = r ? await r.json().catch(function () { return {} }) : {}, c = ((j.candidates || [])[0] || {}).content;
        t = c && c.parts ? c.parts.map(function (x) { return x.text || "" }).join("") : "";
        if (!t) { clearInterval(tick); throw new Error((j.error && j.error.message) || (e1.message === "timeout" ? "The AI took too long. Try a shorter description." : "The AI is busy. Try again in a minute.")) }
      }
      clearInterval(tick);
      t = cleanCode(t);
      for (var k = 0; k < 3 && t && !/<\/html>\s*$/i.test(t); k++) {   /* the AI ran out of room: ask it to keep going */
        $("mkws").textContent = "✨ Still writing… part " + (k + 2);
        window.YAI_CONT = true; var more = ""; try { more = await Promise.race([MK().gem("You were writing a single-file website and got cut off. Here is the END of what you wrote so far:\n\n" + t.slice(-2500) + "\n\nContinue EXACTLY from the very next character (do not repeat anything, no explanation, no code fences) and finish the whole file, ending with </html>.", false, 8000), late(100000)]) } catch (e) { break }
        more = String(more || "").replace(/^\s*```(?:html)?\s*/i, "").replace(/```\s*$/, ""); if (!more.trim()) break;
        var tail = t.slice(-300), ov = 0; for (var n = Math.min(300, more.length); n > 20; n--) if (tail.endsWith(more.slice(0, n))) { ov = n; break }
        t += more.slice(ov);
      } t = String(t || "").replace(/^[\s\S]*?```(?:html)?\s*/i, function (m) { return /```/.test(m) ? "" : m }).replace(/```[\s\S]*$/, "").trim();
      var i = t.search(/<!doctype|<html/i); if (i > 0) t = t.slice(i); if (!/<\w/.test(t)) throw new Error("The AI didn't send code. Try again.");
      $("mkwc").value = t; preview(); draftSave(); $("mkws").textContent = (/<\/html>\s*$/i.test(t) ? "Done! " : "Done, but it may be cut off at the end. Ask \"finish the website\" to complete it. ") + "Edit the code or ask for changes (e.g. \"make it dark blue\")."; $("mkwq").value = "";
    } catch (e) { $("mkws").textContent = "⚠️ " + (e.message || "The AI is busy. Try again.") }
    window.YAI_KIND = undefined; window.YAI_CONT = false; $("mkwg").disabled = false;
  }
  function needSignin() {
    dialog('<h3>Sign in with Google to publish</h3><p>Websites are hosted on Maker 2.0 under your Google account, so only you can edit them (and see private ones).</p><div id="wgs" style="display:flex;flex-direction:column;align-items:center;margin:6px 0 10px"></div><button type="button" data-x style="background:#eee;color:#111">Close</button>'); if (window.mk3 && mk3.gSignIn) mk3.gSignIn(document.getElementById("wgs"), function () { var d = document.getElementById("wgs"); if (d) d.innerHTML = "<p>✅ Signed in. Press Publish again.</p>" });
  }
  function dialog(h) { var o = $("mkwd"); if (o) o.remove(); o = document.createElement("div"); o.id = "mkwd"; o.innerHTML = '<div class="mkwd" role="dialog" aria-modal="true">' + h + '</div>'; document.body.appendChild(o); o.onclick = function (e) { if (e.target === o || e.target.hasAttribute("data-x")) o.remove() }; return o }
  async function publish(html, name, kind, vis) {
    vis = vis || W.vis; name = (name || "My website").trim() || "My website";
    var o = dialog('<h3>Publishing…</h3><p>Putting "' + esc(name) + '" on Maker 2.0.</p>');
    try {
      var j = await api({ op: "publish", id: kind === "code" ? W.id : (W.did || ""), html: html, name: name, vis: vis, kind: kind });
      if (!j.ok) throw new Error(j.error === "too_big" ? "This website is too big (2.5 MB max). Use fewer or smaller pictures." : j.error === "limit" ? "You have 25 websites already. Delete one first." : j.error === "limit_day" ? "That's a lot of new websites today. Try again tomorrow." : "Couldn't publish. Try again.");
      if (kind === "code") { W.id = j.id; draftSave(); delDraw() } else W.did = j.id;
      var url = link(j.id, j.vis, j.key);
      o.querySelector(".mkwd").innerHTML = '<h3>🎉 Your website is live!</h3><p>' + (j.vis === "private" ? "🔒 Private: only you and friends you send this link to can see it. Search engines and strangers can't." : "🌍 Public: anyone with the link can see it.") + '</p><div class="lnk"><input readonly value="' + esc(url) + '"><button type="button" id="mkwcp">Copy</button></div><p style="margin-top:12px"><a class="b" href="' + esc(url) + '" target="_blank" rel="noopener">Open website</a> <button type="button" data-x style="background:#eee;color:#111">Done</button></p>';
      $("mkwcp").onclick = function () { var i = o.querySelector("input"); i.select(); try { navigator.clipboard.writeText(i.value) } catch (e) { document.execCommand("copy") } this.textContent = "Copied!" };
      list();
    } catch (e) { o.querySelector(".mkwd").innerHTML = '<h3>Couldn\'t publish</h3><p>' + esc(e.message) + '</p><button type="button" data-x>OK</button>' }
  }
  /* turn the open design into a website: each page becomes a full-width section */
  async function designSite() {
    var d = MK().design && MK().design(); if (!d) return;
    var o = dialog('<h3>🌐 Publish as a website</h3><p>Each page of "' + esc(d.name) + '" becomes a section of one scrolling website, hosted on Maker 2.0.</p><p><label><input type="radio" name="mkv" value="public" checked> 🌍 Public, anyone with the link</label><br><label><input type="radio" name="mkv" value="private"> 🔒 Private, only me</label></p><button type="button" id="mkwgo">🚀 Publish</button> <button type="button" data-x style="background:#eee;color:#111">Cancel</button>');
    $("mkwgo").onclick = async function () {
      var vis = o.querySelector("input[name=mkv]:checked").value; this.disabled = true; this.textContent = "Making it…";
      var imgs = await MK().pages(); if (!imgs.length) return toast("Couldn't draw your pages.");
      var html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(d.name) + '</title><style>body{margin:0;background:#111}main{max-width:' + Math.min(1600, d.w) + 'px;margin:0 auto}img{display:block;width:100%;height:auto}</style></head><body><main>' +
        imgs.map(function (u, i) { return '<img src="' + u + '" alt="' + esc(d.name) + ' page ' + (i + 1) + '">' }).join("") + '</main></body></html>';
      o.remove(); publish(html, d.name, "design", vis);
    };
  }
  /* My websites list on the home page */
  async function list() {
    var box = $("wlist"); if (!box) return;
    var j; try { j = await api({ op: "list" }) } catch (e) { j = {} }
    var s = j.sites || []; if (!s.length) { box.innerHTML = '<p class="muted" style="grid-column:1/-1">No websites yet. Code one or publish a design.</p>'; return }
    box.innerHTML = s.map(function (x) { return '<div class="wcard"><b>' + esc(x.name) + '</b><small>' + (x.vis === "private" ? "🔒 Private" : "🌍 Public") + " · " + (x.kind === "design" ? "From a design" : "Code") + " · " + new Date(x.at).toLocaleDateString() + '</small><div class="ac"><a href="' + esc(link(x.id, x.vis, x.key)) + '" target="_blank" rel="noopener">Open</a>' + (x.kind !== "design" ? '<button type="button" data-e="' + x.id + '">Edit</button>' : '') + '<button type="button" data-v="' + x.id + '" data-to="' + (x.vis === "private" ? "public" : "private") + '">' + (x.vis === "private" ? "Make public" : "Make private") + '</button><button type="button" data-c="' + esc(link(x.id, x.vis, x.key)) + '">' + (x.vis === "private" ? "Copy friends link" : "Copy link") + '</button><button type="button" data-d="' + x.id + '">Delete</button></div></div>' }).join("");
    box.querySelectorAll("[data-e]").forEach(function (b) { b.onclick = async function () { b.textContent = "Opening…"; var r = await api({ op: "view", id: b.dataset.e }); if (r.ok) openCode({ id: b.dataset.e, name: r.name, vis: r.vis, code: r.html }); else toast("Couldn't open it.") } });
    box.querySelectorAll("[data-v]").forEach(function (b) { b.onclick = async function () { await api({ op: "vis", id: b.dataset.v, vis: b.dataset.to }); list() } });
    box.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () { try { navigator.clipboard.writeText(b.dataset.c) } catch (e) { } b.textContent = "Copied!" } });
    box.querySelectorAll("[data-d]").forEach(function (b) { b.onclick = async function () { if (!confirm("Delete this website? Its link will stop working.")) return; await api({ op: "delete", id: b.dataset.d }); list() } });
  }
  function init() {
    var mine = $("mine"); if (mine && !$("websites")) {
      var s = document.createElement("section"); s.className = "card"; s.id = "websites";
      s.innerHTML = '<h2>🌐 Websites</h2><p class="muted" style="margin:-6px 0 12px">Code a website (or let AI code it) and host it on Maker 2.0. You choose public or private.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" type="button" id="wnew">‹/› Code a website</button><button class="btn ghost" type="button" id="wdes">🎨 Turn a design into a website</button></div><div class="wlist" id="wlist"></div>';
      mine.parentNode.insertBefore(s, mine);
      var g = MK().gate ? MK().gate : function (f) { return f };
      $("wnew").onclick = g(function () { var dr = null; try { dr = JSON.parse(L.getItem("mk-web-draft") || "null") } catch (e) { } if (dr && dr.code && dr.code.trim() && !/Hello, world!<\/h1>/.test(dr.code) && confirm("Keep working on your last website?\n\nOK = keep going, Cancel = start a new one")) openCode(); else openCode({ fresh: true }) });
      $("wdes").onclick = function () { toast("Open or make a design, then press 🌐 Website at the top of the editor.", 4000); scrollTo(0, $("create").offsetTop - 80) };
      var nav = document.querySelector("nav.nav a[href='#mine']"); if (nav) { var a = document.createElement("a"); a.href = "#websites"; a.textContent = "Websites"; nav.parentNode.insertBefore(a, nav.nextSibling) }
    }
    var pres = $("pres"); if (pres && !$("wpub")) { var b = document.createElement("button"); b.type = "button"; b.id = "wpub"; b.className = pres.className; b.textContent = "🌐 Website"; b.title = "Publish this design as a website"; b.onclick = designSite; pres.parentNode.insertBefore(b, pres) }
    list(); if (location.hash === "#websites") setTimeout(function () { var w = $("websites"); if (w) scrollTo(0, w.offsetTop - 80) }, 300);
    addEventListener("storage", function (e) { if (e.key === "yai2-sess") list() });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
  window.mkWeb = { open: openCode, publish: publish };
})();
