"""Cue Store: catalog/Kids Mode filters, Steam Proton preset, submission checks, Community feed parsing."""
import base64
import io
import json
import os
import struct
import sys
import tempfile
import urllib.error
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.path.join(HERE, "..", "config", "includes.chroot", "usr", "lib", "yathinos", "cuestore")
sys.path.insert(0, LIB)
import backend  # noqa: E402
import catalog  # noqa: E402
import submit  # noqa: E402

T = tempfile.mkdtemp()

# ---- catalog
ids = [a["id"] for a in catalog.ESSENTIALS]
for want in ("com.discordapp.Discord", "com.spotify.Client", "com.visualstudio.code", "org.chromium.Chromium",
             "us.zoom.Zoom", "com.obsproject.Studio", "org.videolan.VLC", "org.gimp.GIMP",
             "org.libreoffice.LibreOffice", "org.prismlauncher.PrismLauncher", "org.telegram.desktop",
             "com.valvesoftware.Steam", "net.lutris.Lutris", "com.usebottles.bottles",
             "com.heroicgameslauncher.hgl", "waydroid"):
    assert want in ids, want
assert catalog.get("waydroid")["source"] == "apt"
assert [c["name"] for c in catalog.categories()] == ["Games", "Productivity", "Social", "Music & Video", "Developer", "Kids"]
assert [c["key"] for c in catalog.categories(kids_mode=True)] == ["kids"]
kid_ess = catalog.essentials(kids_mode=True)
assert kid_ess and all(a["kid_safe"] for a in kid_ess)
assert "com.discordapp.Discord" not in [a["id"] for a in kid_ess]
assert all(catalog.is_kid_safe(f["id"]) for f in catalog.featured(kids_mode=True))
hits = [{"app_id": "com.discordapp.Discord"}, {"app_id": "org.kde.gcompris"}, {"app_id": "com.random.Thing"}]
assert [h["app_id"] for h in catalog.filter_results(hits, True)] == ["org.kde.gcompris"]
assert len(catalog.filter_results(hits, False)) == 3
assert catalog.search_local("android")[0]["app_id"] == "waydroid"
assert catalog.GAMING == ["com.valvesoftware.Steam", "net.lutris.Lutris"]
assert "Enable Steam Play for all titles" in catalog.STEAM_NOTE

# ---- Steam: Proton on by default, only when Steam has no config yet
home = os.path.join(T, "home")
assert backend.preset_steam_proton(home) is True
assert backend.steam_proton_on(home)
assert backend.steam_config_path(home).endswith(".var/app/com.valvesoftware.Steam/.local/share/Steam/config/config.vdf")
with open(backend.steam_config_path(home), "w") as f:
    f.write('"InstallConfigStore" { "mine" "1" }')
assert backend.preset_steam_proton(home) is False                       # never overwrites
assert open(backend.steam_config_path(home)).read() == '"InstallConfigStore" { "mine" "1" }'
assert backend.helper_argv("install", ["com.spotify.Client"]) == [
    "pkexec", backend.HELPER, "install", "com.spotify.Client"]
assert backend.helper_argv("install", ["waydroid"], "apt") == ["pkexec", backend.HELPER, "apt-install", "waydroid"]


# ---- submissions
def png(path, w=64, h=64, pad=0):
    raw = b"".join(b"\x00" + b"\x80\x50\xa4" * w for _ in range(h))
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + \
        chunk(b"IDAT", zlib.compress(raw)) + (chunk(b"tEXt", b"pad\x00" + b"x" * pad) if pad else b"") + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(data)
    return path


icon = png(os.path.join(T, "icon.png"))
shot = png(os.path.join(T, "shot.png"), 320, 180)
big_icon = png(os.path.join(T, "big.png"), pad=600 * 1024)
big_shot = png(os.path.join(T, "bigshot.png"), pad=1100 * 1024)
jpg = os.path.join(T, "s.jpg")
open(jpg, "wb").write(b"\xff\xd8\xff\xe0" + b"0" * 100)
fake = os.path.join(T, "fake.png")
open(fake, "wb").write(b"GIF89a" + b"0" * 50)
good = {"name": "Star Notes", "short": "Quick notes with stars", "full": "Star Notes keeps your notes tidy. " * 3,
        "category": "Productivity", "age": "Everyone", "source": "flathub", "target": "io.github.example.StarNotes",
        "icon": icon, "shots": [shot, jpg], "dev": "Example Dev", "email": "dev@example.com",
        "website": "https://example.com", "owns": True}
assert submit.validate(good) == [], submit.validate(good)


def bad(**kw):
    f = dict(good)
    f.update(kw)
    return {k for k, _ in submit.validate(f)}


assert bad(name="X") == {"name"}
assert bad(short="short") == {"short"}
assert bad(full="too short") == {"full"}
assert bad(category="Gambling") == {"category"}
assert bad(age="12+") == {"age"}
assert bad(source="snap") == {"source"}
assert bad(target="not an id") == {"target"}
assert bad(source="deb", target="http://example.com/a.deb") == {"target"}        # https only
assert bad(source="deb", target="https://example.com/a.zip") == {"target"}
assert bad(source="deb", target="https://example.com/a.deb") == set()
assert bad(source="appimage", target="https://example.com/StarNotes-1.0.AppImage") == set()
assert bad(source="web", target="https://notes.example.com/") == set()
assert bad(source="web", target="javascript:alert(1)") == {"target"}
assert bad(icon=None) == {"icon"}
assert bad(icon=big_icon) == {"icon"}                 # > 512 KB
assert bad(icon=jpg) == {"icon"}                      # icon must be PNG
assert bad(icon=fake) == {"icon"}
assert bad(shots=[big_shot]) == {"shots"}             # > 1 MB
assert bad(shots=[fake]) == {"shots"}
assert bad(shots=[shot, shot, shot, shot]) == {"shots"}
assert bad(dev="") == {"dev"}
assert bad(email="nope") == {"email"}
assert bad(website="http://example.com") == {"website"}
assert bad(owns=False) == {"owns"}

p = submit.payload(good, "abcdef0123456789")
assert p["mode"] == "osfb" and p["kind"] == "app-submit" and p["owns"] is True and p["dev"] == "abcdef0123456789"
assert base64.b64decode(p["icon"]).startswith(b"\x89PNG") and len(p["shots"]) == 2
assert set(p["app"]) == {"name", "short", "full", "category", "age", "source", "target", "dev", "email", "website"}
try:
    submit.payload(dict(good, owns=False))
    raise AssertionError("payload must refuse")
except submit.SubmitError as e:
    assert e.field == "owns"


class Resp(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


sent = {}


def ok_opener(req, timeout=0):
    sent["body"] = json.loads(req.data)
    return Resp(b'{"ok":true,"id":"abc123"}')


assert submit.send(good, "abcdef0123456789", opener=ok_opener) == "abc123"
assert sent["body"]["kind"] == "app-submit"


def limited(req, timeout=0):
    raise urllib.error.HTTPError(req.full_url, 429, "limit", {}, io.BytesIO(b'{"error":"limit"}'))


try:
    submit.send(good, opener=limited)
    raise AssertionError("429 must raise")
except submit.SubmitError as e:
    assert "3 apps today" in str(e)

dev = submit.device_id(os.path.join(T, "cfg"))
assert dev == submit.device_id(os.path.join(T, "cfg")) and len(dev) == 32

# ---- Community feed: only well-formed approved entries
feed = {"apps": [
    {"id": "star", "name": "Star Notes", "short": "Notes", "category": "Productivity", "age": "Everyone",
     "source": "flathub", "target": "io.github.example.StarNotes", "dev": "Ex", "website": "https://example.com",
     "icon": "https://yathinlooops.pages.dev/yathinos/cuestore/icons/star.png", "kid_safe": True},
    {"id": "web1", "name": "Web Thing", "short": "A web app", "age": "Teen", "source": "web",
     "target": "https://web.example.com", "kid_safe": True},
    {"id": "bad1", "name": "Bad", "age": "Everyone", "source": "deb", "target": "http://insecure.example.com/x.deb"},
    {"id": "bad2", "name": "Bad", "age": "PG", "source": "web", "target": "https://x.example.com"},
    {"id": "bad3", "source": "web"}, "junk"]}
c = submit.parse_community(feed)
assert [a["id"] for a in c] == ["star", "web1"], c
assert c[0]["source"] == "flatpak" and c[0]["kid_safe"] is True
assert c[1]["source"] == "community" and c[1]["kid_safe"] is False      # Teen is never kid-safe
assert submit.parse_community({"apps": "x"}) == [] and submit.parse_community(None) == []
repo_feed = json.load(open(os.path.join(HERE, "..", "cuestore", "community.json")))
assert isinstance(repo_feed["apps"], list)
assert submit.community(lambda u: (_ for _ in ()).throw(OSError())) == []
# Flathub's newer appstream gives screenshot sizes as a list of {width, height, src}; details() must not crash on it
import flathub as _fh
_orig = _fh.appstream
_fh.appstream = lambda app_id: {"name": "Discord", "releases": [{"version": "1.0"}], "screenshots": [{"sizes": [
    {"width": "2374", "height": "1822", "src": "https://dl.flathub.org/a_orig.png"},
    {"width": "752", "height": "577", "src": "https://dl.flathub.org/a_752.png"}, {"width": "bad"}]}, {"sizes": []}]}
_d = _fh.details("com.discordapp.Discord")
assert _d["found"] and _d["version"] == "1.0" and _d["screenshots"] == ["https://dl.flathub.org/a_752.png"], _d
_fh.appstream = _orig
print("cuestore tests passed")
