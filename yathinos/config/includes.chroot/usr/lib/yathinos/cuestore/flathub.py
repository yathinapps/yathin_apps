"""Flathub API v2 client for Cue Store: search, app details, categories, icons. Responses are cached
in ~/.cache/yathinos/cuestore for a day so the store opens fast and works offline with what it saw.

YATHINOS_CUESTORE_MOCK=DIR serves the same calls from JSON files (tests and screenshots):
  DIR/search.json            {"hits": [...]}      (or search-<query>.json)
  DIR/appstream/<id>.json    one app
  DIR/category/<Main>.json   {"hits": [...]}
"""
import hashlib
import json
import os
import time
import urllib.parse
import urllib.request

API = os.environ.get("YATHINOS_FLATHUB_API", "https://flathub.org/api/v2")
MOCK = os.environ.get("YATHINOS_CUESTORE_MOCK")
CACHE = os.path.join(os.environ.get("XDG_CACHE_HOME") or os.path.expanduser("~/.cache"), "yathinos", "cuestore")
UA = "CueStore/1.0 (Yathin OS)"
MAX_AGE = 24 * 3600


def _offline():
    return os.environ.get("YATHINOS_NO_NETWORK") == "1"


def _mock(rel):
    p = os.path.join(MOCK, rel)
    if os.path.exists(p):
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    return None


def _cached(key, fetch, max_age=MAX_AGE):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, hashlib.sha1(key.encode()).hexdigest() + ".json")
    fresh = os.path.exists(path) and time.time() - os.path.getmtime(path) < max_age
    if not fresh and not _offline():
        try:
            data = fetch()
            tmp = path + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                json.dump(data, f)
            os.replace(tmp, path)
            return data
        except Exception:
            pass
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def _get(url, body=None, timeout=15):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def _hits(data):
    if isinstance(data, dict):
        data = data.get("hits", [])
    out = []
    for h in data or []:
        app_id = h.get("app_id") or h.get("id")
        if not app_id:
            continue
        out.append({"app_id": app_id, "name": h.get("name") or app_id, "summary": h.get("summary") or "",
                    "icon": h.get("icon"), "source": "flatpak"})
    return out


def search(query):
    query = (query or "").strip()
    if not query:
        return []
    if MOCK:
        return _hits(_mock("search-%s.json" % query.lower()) or _mock("search.json"))
    return _hits(_cached("search:" + query.lower(), lambda: _get(API + "/search", {"query": query}), 3600))


def appstream(app_id):
    if MOCK:
        return _mock("appstream/%s.json" % app_id)
    return _cached("app:" + app_id, lambda: _get(API + "/appstream/" + urllib.parse.quote(app_id)))


def category(main, sub=None, per_page=30):
    if MOCK:
        return _hits(_mock("category/%s.json" % main))
    if sub:
        url = "%s/collection/category/%s/subcategories?subcategory=%s&page=1&per_page=%d" % (
            API, urllib.parse.quote(main), urllib.parse.quote(sub), per_page)
    else:
        url = "%s/collection/category/%s?page=1&per_page=%d" % (API, urllib.parse.quote(main), per_page)
    return _hits(_cached("cat:" + url, lambda: _get(url)))


def icon_file(url):
    """A local file for an icon URL (downloaded once), or None. file:// and plain paths are used as is."""
    if not url:
        return None
    if url.startswith("file://"):
        url = url[7:]
    if url.startswith("/"):
        return url if os.path.exists(url) else None
    if MOCK and not url.startswith("http"):
        p = os.path.join(MOCK, url)
        return p if os.path.exists(p) else None
    d = os.path.join(CACHE, "icons")
    os.makedirs(d, exist_ok=True)
    ext = os.path.splitext(urllib.parse.urlparse(url).path)[1] or ".png"
    path = os.path.join(d, hashlib.sha1(url.encode()).hexdigest() + ext)
    if os.path.exists(path):
        return path
    if _offline() or not url.startswith("https://"):
        return None
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=15) as r:
            data = r.read(4 * 1024 * 1024)
        with open(path + ".tmp", "wb") as f:
            f.write(data)
        os.replace(path + ".tmp", path)
        return path
    except Exception:
        return None


def details(app_id):
    """Flathub appstream reduced to what the details page shows."""
    a = appstream(app_id) or {}
    shots = []
    for s in a.get("screenshots") or []:
        sizes = s.get("sizes") or {}
        if isinstance(sizes, list):
            # newer Flathub API: [{"width": "752", "height": "577", "src": ...}, ...]; pick the one nearest 752 px wide
            def _w(e):
                try:
                    return abs(int(e.get("width") or 0) - 752)
                except (TypeError, ValueError):
                    return 10 ** 6
            entries = [e for e in sizes if isinstance(e, dict) and e.get("src")]
            sizes = {"best": min(entries, key=_w)["src"]} if entries else {}
        best = None
        for k in ("752x423", "1248x702", "624x351", "1504x846", "best"):
            if k in sizes:
                best = sizes[k]
                break
        best = best or next(iter(sizes.values()), None) or s.get("src")
        if best:
            shots.append(best)
    rel = (a.get("releases") or [{}])[0]
    return {
        "app_id": app_id, "name": a.get("name") or app_id, "summary": a.get("summary") or "",
        "developer": a.get("developer_name") or "", "icon": a.get("icon"),
        "description": strip_html(a.get("description") or ""), "license": a.get("project_license") or "",
        "version": rel.get("version") or "", "homepage": (a.get("urls") or {}).get("homepage") or "",
        "screenshots": shots[:3], "categories": a.get("categories") or [], "found": bool(a),
    }


def strip_html(s):
    import html
    import re
    s = re.sub(r"<li>\s*", "\u2022 ", s)
    s = re.sub(r"</(p|li|ul|ol)>", "\n", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    lines = [ln.strip() for ln in s.splitlines()]
    out, blank = [], False
    for ln in lines:
        if not ln:
            if out and not blank:
                out.append("")
            blank = True
            continue
        out.append(ln)
        blank = False
    return "\n".join(out).strip()
