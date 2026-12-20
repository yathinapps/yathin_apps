"""Cue Store "Submit an app": checks a developer's submission and sends it to the Yathin OS inbox
(kind "app-submit"). Nothing is published by sending: the owner reviews it, and approved apps are added
to the Community feed (community.json in the repo), which Cue Store reads. No GTK here.
"""
import base64
import json
import os
import re
import secrets
import urllib.error
import urllib.parse
import urllib.request

WORKER_URL = os.environ.get("YATHINOS_WORKER_URL", "https://yathin-ai.yathinlooops.workers.dev")
COMMUNITY_URLS = [u for u in os.environ.get("YATHINOS_COMMUNITY_URL", "").split() if u] or [
    "https://yathinlooops.pages.dev/yathinos/cuestore/community.json",
    "https://raw.githubusercontent.com/yathinapps/yathin_apps/main/yathinos/cuestore/community.json"]
CATEGORIES = ["Games", "Productivity", "Social", "Music & Video", "Developer", "Kids", "Education", "Utilities"]
AGES = ["Everyone", "Teen", "18+"]
SOURCES = [("flathub", "Flathub app ID"), ("deb", ".deb download URL"), ("appimage", "AppImage download URL"),
           ("web", "Web app URL")]
ICON_MAX = 512 * 1024
SHOT_MAX = 1024 * 1024
MAX_SHOTS = 3
APP_ID_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z0-9_][A-Za-z0-9_-]*){2,}$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
PNG = b"\x89PNG\r\n\x1a\n"
JPG = b"\xff\xd8\xff"


class SubmitError(Exception):
    def __init__(self, msg, field=None):
        super().__init__(msg)
        self.field = field


def https_url(u):
    try:
        p = urllib.parse.urlparse(u)
    except ValueError:
        return False
    return p.scheme == "https" and "." in (p.hostname or "") and " " not in u


def check_target(source, target):
    target = (target or "").strip()
    if source == "flathub":
        return bool(APP_ID_RE.match(target)) and len(target) <= 255
    if source in ("deb", "appimage"):
        ext = ".deb" if source == "deb" else ".appimage"
        return https_url(target) and urllib.parse.urlparse(target).path.lower().endswith(ext)
    if source == "web":
        return https_url(target)
    return False


def read_image(path, limit, allow_jpeg):
    try:
        size = os.path.getsize(path)
    except OSError:
        raise SubmitError("Can't read %s" % os.path.basename(path or "?"))
    if size > limit:
        raise SubmitError("%s is %d KB; the limit is %d KB" % (os.path.basename(path), size // 1024, limit // 1024))
    with open(path, "rb") as f:
        data = f.read()
    if not (data.startswith(PNG) or (allow_jpeg and data.startswith(JPG))):
        raise SubmitError("%s must be a %s" % (os.path.basename(path), "PNG or JPEG" if allow_jpeg else "PNG"))
    return data


def validate(form):
    """form: dict(name, short, full, category, age, source, target, icon (path), shots ([paths]), dev, email,
    website, owns (bool)). Returns a list of (field, message); empty means OK."""
    errs = []
    g = lambda k: (form.get(k) or "").strip() if isinstance(form.get(k), str) else form.get(k)  # noqa: E731
    if not 2 <= len(g("name") or "") <= 60:
        errs.append(("name", "App name: 2 to 60 characters"))
    if not 10 <= len(g("short") or "") <= 120:
        errs.append(("short", "Short description: 10 to 120 characters"))
    if not 30 <= len(g("full") or "") <= 4000:
        errs.append(("full", "Full description: 30 to 4000 characters"))
    if g("category") not in CATEGORIES:
        errs.append(("category", "Pick a category"))
    if g("age") not in AGES:
        errs.append(("age", "Pick an age rating"))
    if g("source") not in [s for s, _ in SOURCES]:
        errs.append(("source", "Pick where it installs from"))
    elif not check_target(g("source"), g("target")):
        errs.append(("target", {"flathub": "Flathub app ID like com.example.App",
                                "deb": "An https:// link ending in .deb",
                                "appimage": "An https:// link ending in .AppImage",
                                "web": "An https:// web address"}[g("source")]))
    icon = form.get("icon")
    if not icon:
        errs.append(("icon", "Add a PNG icon (512 KB max)"))
    else:
        try:
            read_image(icon, ICON_MAX, False)
        except SubmitError as e:
            errs.append(("icon", str(e)))
    shots = [s for s in (form.get("shots") or []) if s]
    if len(shots) > MAX_SHOTS:
        errs.append(("shots", "Up to 3 screenshots"))
    for s in shots[:MAX_SHOTS]:
        try:
            read_image(s, SHOT_MAX, True)
        except SubmitError as e:
            errs.append(("shots", str(e)))
    if not 2 <= len(g("dev") or "") <= 80:
        errs.append(("dev", "Developer name"))
    if not EMAIL_RE.match(g("email") or "") or len(g("email")) > 120:
        errs.append(("email", "A valid email"))
    if not https_url(g("website") or ""):
        errs.append(("website", "Website: an https:// address"))
    if form.get("owns") is not True:
        errs.append(("owns", "Tick \"I own this app or have the right to publish it\""))
    return errs


def device_id(config_dir):
    p = os.path.join(config_dir, "cuestore-device")
    try:
        with open(p) as f:
            v = f.read().strip()
            if re.match(r"^[a-z0-9]{16,64}$", v):
                return v
    except OSError:
        pass
    v = secrets.token_hex(16)
    os.makedirs(config_dir, exist_ok=True)
    with open(p, "w") as f:
        f.write(v)
    return v


def payload(form, dev=""):
    errs = validate(form)
    if errs:
        raise SubmitError(errs[0][1], errs[0][0])
    s = lambda k: form[k].strip()  # noqa: E731
    app = {k: s(k) for k in ("name", "short", "full", "category", "age", "source", "target", "dev", "email", "website")}
    return {"mode": "osfb", "kind": "app-submit", "app": app, "owns": True, "dev": dev,
            "icon": base64.b64encode(read_image(form["icon"], ICON_MAX, False)).decode(),
            "shots": [base64.b64encode(read_image(p, SHOT_MAX, True)).decode() for p in (form.get("shots") or []) if p],
            "sys": "Cue Store 1.0"}


def send(form, dev="", timeout=60, opener=None):
    """Sends the submission. Returns its id. Raises SubmitError with a friendly message."""
    body = payload(form, dev)
    if os.environ.get("YATHINOS_NO_NETWORK") and opener is None:
        raise SubmitError("Sending is turned off here (test mode).")
    req = urllib.request.Request(WORKER_URL, data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "User-Agent": "YathinOS CueStore/1.0"})
    try:
        with (opener or urllib.request.urlopen)(req, timeout=timeout) as r:
            j = json.loads(r.read().decode("utf-8", "replace") or "{}")
    except urllib.error.HTTPError as e:
        if e.code == 429:
            raise SubmitError("You've sent 3 apps today. Please try again tomorrow.")
        if e.code == 400:
            try:
                f = json.loads(e.read().decode()).get("field")
            except Exception:
                f = None
            raise SubmitError("The store didn't accept this: check %s." % (f or "the form"), f)
        raise SubmitError("The store is busy (%s). Try again later." % e.code)
    except SubmitError:
        raise
    except Exception as e:
        raise SubmitError("Can't reach Cue Store. Check your internet connection. (%s)" % e)
    if not j.get("ok") or not j.get("id"):
        raise SubmitError("The store didn't confirm it. Try again later.")
    return str(j["id"])


# ---- Community feed (approved submissions) ----
def parse_community(data):
    """Keeps only well-formed approved entries."""
    out = []
    for a in (data or {}).get("apps", []) if isinstance(data, dict) else []:
        try:
            if a.get("source") not in ("flathub", "deb", "appimage", "web") or not check_target(a["source"], a["target"]):
                continue
            if a.get("age") not in AGES or not a.get("name"):
                continue
            out.append({"id": a.get("id") or a["target"], "name": str(a["name"])[:60], "summary": str(a.get("short", ""))[:120],
                        "description": str(a.get("full", ""))[:4000], "category": a.get("category", ""), "age": a["age"],
                        "community_source": a["source"], "target": a["target"], "developer": str(a.get("dev", ""))[:80],
                        "website": a.get("website", "") if https_url(a.get("website", "")) else "",
                        "icon": a.get("icon") if https_url(a.get("icon") or "") else None,
                        "source": "flatpak" if a["source"] == "flathub" else "community",
                        "kid_safe": a["age"] == "Everyone" and bool(a.get("kid_safe"))})
        except (KeyError, TypeError, AttributeError):
            continue
    return out


def community(fetch_json):
    """fetch_json(url) -> dict or None. Returns the approved apps."""
    for url in COMMUNITY_URLS:
        try:
            data = fetch_json(url)
        except Exception:
            data = None
        if isinstance(data, dict) and "apps" in data:
            return parse_community(data)
    return []
