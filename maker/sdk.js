/* Maker 2.0 website helpers, free for every site hosted on Maker:
   await Maker.ai("question")            -> text answer from Yathin AI
   await Maker.ai([{role:"user",content:"hi"}, ...]) -> chat with history
   await Maker.search("walmart")         -> [{title, url, snippet}] real web results
   Maker.open(url)                       -> opens a link in a new tab
   Links to other sites and search forms open in a new tab automatically. */
(function () {
  if (window.Maker && window.Maker.ai) return;
  var BRAIN = "https://yathin-ai.yathinlooops.workers.dev";
  function txt(s) { return String(s == null ? "" : s) }
  async function ai(q, opt) {
    opt = opt || {};
    var msgs = Array.isArray(q) ? q : [{ role: "user", content: txt(q) }];
    var contents = msgs.filter(function (m) { return m && m.role !== "system" }).map(function (m) { return { role: m.role === "assistant" || m.role === "model" ? "model" : "user", parts: [{ text: txt(m.content) }] } });
    var sys = msgs.filter(function (m) { return m && m.role === "system" }).map(function (m) { return txt(m.content) }).join("\n") + (opt.system ? "\n" + opt.system : "");
    var req = { contents: contents, generationConfig: { maxOutputTokens: opt.max || 1500 } };
    if (sys.trim()) req.systemInstruction = { parts: [{ text: sys.trim() + "\nKeep answers kid-friendly." }] }; else req.systemInstruction = { parts: [{ text: "You are a friendly helper on a website made with Maker 2.0. Keep answers short and kid-friendly." }] };
    var r = await fetch(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ v: 2, mode: "gem", model: "gemini-flash-latest", req: req }) });
    var j = await r.json().catch(function () { return {} }); var c = ((j.candidates || [])[0] || {}).content;
    var t = c && c.parts ? c.parts.map(function (p) { return p.text || "" }).join("") : "";
    if (!t) throw new Error((j.error && j.error.message) || "The AI is busy. Try again in a minute.");
    return t.trim();
  }
  async function search(q, n) {
    q = txt(q).trim(); n = n || 8; if (!q) return [];
    var out = [], seen = {};
    function add(t, u, s) { if (!u || seen[u]) return; seen[u] = 1; out.push({ title: txt(t), url: u, snippet: txt(s) }) }
    try { var r = await fetch(BRAIN, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ v: 2, mode: "search", q: q }) }); var j = await r.json(); (j.results || []).forEach(function (x) { add(x.title, x.url, x.snippet) }) } catch (e) { }
    add("See all results for \"" + q + "\"", "https://duckduckgo.com/?q=" + encodeURIComponent(q), "Search the whole web");
    return out.slice(0, n);
  }
  function open(u) { try { window.open(u, "_blank", "noopener") } catch (e) { } }
  window.Maker = { ai: ai, chat: ai, search: search, open: open, version: 1 };
  /* sites live inside Maker's frame, so other websites must open in a new tab */
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest && e.target.closest("a[href]"); if (!a) return; var h = a.getAttribute("href") || "";
    if (/^(https?:)?\/\//i.test(h) && !e.defaultPrevented) { e.preventDefault(); open(a.href) }
  }, true);
  document.addEventListener("submit", function (e) {
    var f = e.target; if (!f || !f.getAttribute) return; var act = f.getAttribute("action") || "";
    if (/^(https?:)?\/\//i.test(act) && (f.method || "get").toLowerCase() === "get") { e.preventDefault(); var p = new URLSearchParams(new FormData(f)).toString(); open(f.action + (f.action.indexOf("?") < 0 ? "?" : "&") + p) }
  }, true);
})();
