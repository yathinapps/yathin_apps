/* WebPics: free picture, clipart and fact search across the open web. No API keys, CORS-friendly sources only.
   Shared by Maker 2.0 (maker.js) and Smart Canvas (../smartcanvas/canvas.js).
   Sources: Wikipedia (articles with their main picture and a short summary), Wikimedia Commons (free media files),
   Openverse (openly licensed photos, anonymous limit is small so it may say "busy"), Iconify (vector icons and clipart).
   Every item: {source, title, th, src, url, by, lic, licUrl, text?}. Results are cached per search. */
(function () {
  var ICO = "https://api.iconify.design/", WP = "https://en.wikipedia.org/w/api.php", WC = "https://commons.wikimedia.org/w/api.php";
  var CACHE = {}, STOP = /^(a|an|the|of|and|or|for|to|in|on|with|my|is|at|by|from|how|what)$/i;
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms) }) }
  function strip(h) { var s = String(h || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, " ").trim(); return s }
  function getJSON(url, ms) {
    var ctl = window.AbortController ? new AbortController() : null, t = ctl && setTimeout(function () { ctl.abort() }, ms || 12000);
    return fetch(url, ctl ? { signal: ctl.signal } : {}).then(function (r) {
      clearTimeout(t); if (!r.ok) { var e = new Error(r.status === 429 ? "busy" : "http " + r.status); e.status = r.status; throw e } return r.json();
    }, function (e) { clearTimeout(t); throw e });
  }
  async function mw(url) { // MediaWiki API: Commons search often answers "too busy", so wait and try again
    for (var i = 0; i < 3; i++) {
      var d = await getJSON(url);
      if (d && d.error) { if (/busy|ratelimit|maxlag|toomany/i.test(d.error.code || "") && i < 2) { await sleep(600 * (i + 1)); continue } var e = new Error(/busy/i.test(d.error.code) ? "busy" : d.error.code || "error"); throw e }
      return d;
    }
    throw new Error("busy");
  }
  function cached(key, fn) { if (CACHE[key]) return CACHE[key]; var p = CACHE[key] = fn(); p.catch(function () { delete CACHE[key] }); return p }
  function norm(q) { return String(q || "").trim().replace(/\s+/g, " ").toLowerCase() }
  function sorted(pages) { return Object.values(pages || {}).sort(function (a, b) { return (a.index || 0) - (b.index || 0) }) }

  /* Wikipedia: articles + their free lead picture + a 2-sentence summary */
  function parseWiki(d) {
    return sorted((d.query || {}).pages).map(function (p) {
      var th = (p.thumbnail || {}).source || "";
      return { source: "Wikipedia", title: p.title, text: strip(p.extract || ""), th: th, src: th, url: p.fullurl || "https://en.wikipedia.org/wiki/" + encodeURIComponent(String(p.title).replace(/ /g, "_")), by: "Wikipedia", lic: th ? "Free picture via Wikipedia" : "", licUrl: "" };
    });
  }
  function wiki(q, n) {
    q = norm(q); if (!q) return Promise.resolve([]);
    return cached("wp|" + q + "|" + (n || 8), function () {
      return mw(WP + "?action=query&format=json&origin=*&generator=search&gsrlimit=" + (n || 8) + "&gsrsearch=" + encodeURIComponent(q) +
        "&prop=pageimages%7Cextracts%7Cinfo&inprop=url&piprop=thumbnail&pithumbsize=600&pilimit=max&exintro=1&explaintext=1&exsentences=2&exlimit=max").then(parseWiki);
    });
  }

  /* Wikimedia Commons: free media files with author + license */
  function parseCommons(d) {
    return sorted((d.query || {}).pages).map(function (p) {
      var i = (p.imageinfo || [])[0] || {}, m = i.extmetadata || {};
      return { source: "Wikimedia Commons", title: String(p.title || "").replace(/^File:/, "").replace(/\.\w+$/, "").replace(/_/g, " "), th: i.thumburl || "", src: i.thumburl || i.url || "", url: i.descriptionurl || "", by: strip((m.Artist || {}).value).slice(0, 80), lic: strip((m.LicenseShortName || {}).value), licUrl: strip((m.LicenseUrl || {}).value) };
    }).filter(function (x) { return x.src && !/\.(tiff?|pdf|djvu|webm|ogv|ogg|mp3|wav)(\?|$)/i.test(x.src.split("?")[0]) });
  }
  var II = "&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=500&iiextmetadatafilter=LicenseShortName%7CArtist%7CLicenseUrl";
  function commons(q, n) {
    q = norm(q); if (!q) return Promise.resolve([]);
    return cached("wc|" + q + "|" + (n || 16), function () {
      var sq = q + " filetype:bitmap|drawing";
      return mw(WC + "?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=" + (n || 16) + "&gsrsearch=" + encodeURIComponent(sq) + II).then(parseCommons).catch(async function () {
        // second road in: the REST search endpoint, then file details by title (no search queue)
        var r = await getJSON("https://commons.wikimedia.org/w/rest.php/v1/search/page?limit=" + (n || 16) + "&q=" + encodeURIComponent(sq));
        var titles = (r.pages || []).map(function (p) { return p.title }).filter(function (t) { return /^File:/.test(t) });
        if (!titles.length) return [];
        var d = await mw(WC + "?action=query&format=json&origin=*&titles=" + encodeURIComponent(titles.join("|")) + II), list = parseCommons(d), ord = {};
        titles.forEach(function (t, i) { ord[t.replace(/^File:/, "").replace(/\.\w+$/, "").replace(/_/g, " ")] = i });
        return list.sort(function (a, b) { return (ord[a.title] || 0) - (ord[b.title] || 0) });
      });
    });
  }

  /* Openverse: openly licensed photos (anonymous visitors get a small daily search allowance) */
  function licName(x) { var l = String(x.license || "").toLowerCase(); if (l === "cc0") return "CC0"; if (l === "pdm") return "Public domain"; return l ? "CC " + l.toUpperCase() + (x.license_version ? " " + x.license_version : "") : "" }
  function parseOpenverse(j) {
    return (j.results || []).map(function (x) { return { source: "Openverse", title: x.title || "", th: x.thumbnail || x.url, src: x.thumbnail || x.url, url: x.foreign_landing_url || "", by: x.creator || "", lic: licName(x), licUrl: x.license_url || "" } }).filter(function (x) { return x.src });
  }
  function openverse(q, n) {
    q = norm(q); if (!q) return Promise.resolve([]);
    return cached("ov|" + q + "|" + (n || 16), function () { return getJSON("https://api.openverse.org/v1/images/?mature=false&page_size=" + (n || 16) + "&q=" + encodeURIComponent(q)).then(parseOpenverse) });
  }

  /* Iconify: vector icons and clipart (SVG). If a phrase has no icons, try its main words. */
  var PREF = "fluent-emoji-flat,ph,noto,twemoji,openmoji,streamline-emojis,game-icons,material-symbols,mdi,tabler,lucide,fluent-emoji";
  function icoOne(q, n, all) { return getJSON(ICO + "search?limit=" + (n || 64) + (all ? "" : "&prefixes=" + PREF) + "&query=" + encodeURIComponent(q)).then(function (j) { return (j.icons || []).filter(function (x) { return !/^ph:/.test(x) || /-fill$/.test(x) }) }) }
  function icons(q, n) {
    q = norm(q); if (!q) return Promise.resolve([]);
    return cached("ic|" + q + "|" + (n || 64), async function () {
      var out = await icoOne(q, n), seen = {};
      if (out.length < 12) out = out.concat(await icoOne(q, 48, true).catch(function () { return [] }));
      var words = q.split(" ").filter(function (w) { return w.length > 2 && !STOP.test(w) });
      if (out.length < 12 && words.length > 1) (await Promise.all(words.map(function (w) { return icoOne(w, 24).catch(function () { return [] }) }))).forEach(function (m) { out = out.concat(m) });
      return out.filter(function (x) { return seen[x] ? false : (seen[x] = 1) }).slice(0, n || 64);
    });
  }

  /* Run several sources at once; onEach(name, items, error) fires as each one answers */
  function search(q, names, onEach) {
    var F = { wiki: wiki, commons: commons, openverse: openverse, icons: icons };
    return Promise.all(names.map(function (nm) {
      return F[nm](q).then(function (items) { onEach && onEach(nm, items, null); return items }, function (e) { onEach && onEach(nm, [], e || new Error("error")); return [] });
    }));
  }
  function credit(x) { if (!x) return ""; return [x.title, x.by && x.by !== x.source ? "by " + x.by : "", x.lic, x.source].filter(Boolean).join(" · ") }
  function errText(name, e) { var busy = e && (e.status === 429 || /busy/.test(e.message)); var N = { wiki: "Wikipedia", commons: "Wikimedia Commons", openverse: "Openverse", icons: "Icon search" }[name] || name; return busy ? N + " is busy right now. Try again in a bit." : navigator.onLine === false ? N + " needs the internet." : "Couldn't reach " + N + " right now." }

  /* Make a small same-origin copy (data URL) so a canvas export never gets "tainted" */
  function toDataURL(url, max) {
    max = max || 1000;
    return fetch(url, { mode: "cors" }).then(function (r) { if (!r.ok) throw 0; return r.blob() }).then(function (b) {
      return new Promise(function (res) {
        var u = URL.createObjectURL(b), im = new Image(); im.onload = function () {
          var s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * s)), h = Math.max(1, Math.round(im.naturalHeight * s));
          var c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(im, 0, 0, w, h); URL.revokeObjectURL(u);
          var png = /png|gif|webp|svg/.test(b.type) ? c.toDataURL("image/png") : "", jpg = c.toDataURL("image/jpeg", .85);
          res({ src: png && png.length < jpg.length * 1.6 ? png : jpg, w: w, h: h });
        }; im.onerror = function () { URL.revokeObjectURL(u); res(null) }; im.src = u;
      });
    }).catch(function () { return null });
  }
  window.WebPics = { wiki: wiki, commons: commons, openverse: openverse, icons: icons, search: search, credit: credit, errText: errText, toDataURL: toDataURL,
    _parse: { wiki: parseWiki, commons: parseCommons, openverse: parseOpenverse }, version: 1 };
})();
