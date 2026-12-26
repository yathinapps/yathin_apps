"""Shared helpers for the Yathin OS apps (settings, AI client, shortcuts).

Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import base64
import json
import os
import platform
import shutil
import subprocess
import sys
import time
import traceback
import urllib.error
import urllib.request

VERSION = "0.2.8"
HOME_URL = "https://yathinlooops.pages.dev/"
YATHIN_AI_URL = "https://yathinlooops.pages.dev/yathinai/"
GAMES_URL = "https://yathinlooops.pages.dev/games/"
DESTIN_URL = "https://yathinlooops.pages.dev/destin/"
WORKER_URL = "https://yathin-ai.yathinlooops.workers.dev"

CONFIG_DIR = os.path.join(os.environ.get("XDG_CONFIG_HOME", os.path.expanduser("~/.config")), "yathinos")
SETTINGS_FILE = os.path.join(CONFIG_DIR, "settings.json")
RUNTIME_DIR = os.environ.get("XDG_RUNTIME_DIR") or os.path.join("/tmp", "yathinos-%d" % os.getuid())

DEFAULTS = {
    # Magic Cursor
    "magic_enabled": True,
    "magic_hotkey": "<Super><Shift>m",
    "magic_theme": "auto",          # auto | light | dark
    "magic_ring": "rainbow",        # rainbow | material | classic
    "pointer_theme": "Adwaita",     # Adwaita | Yathin-White | Yathin-Black | Yathin-Inverted | Yathin-<color>
    # Face Cursor
    "face_enabled": False,
    "face_autostart": False,
    "face_speed": 5.0,              # 1..10
    "face_smoothing": 0.6,          # 0 (raw) .. 0.95 (very smooth)
    "face_click": "mouth",          # mouth | blink | both | none
    "face_mouth_threshold": 0.35,
    "face_blink_seconds": 0.4,
    "face_camera": 0,
    "face_motion": "absolute",      # absolute | relative
    "face_stop_hotkey": "<Super>Escape",
    # Yathin AI app
    "ai_share_button": True,        # show the Share screen button
    "ai_share_auto": False,         # start with Share screen on
    "ai_tool_apps": True,           # tool: open apps
    "ai_tool_web": True,            # tool: open websites
    "ai_tool_cursor": True,         # tool: Magic Cursor / Face Cursor on/off
    "ai_tool_games": True,          # tool: open Game Center
    "ai_tool_scam": True,           # tool: offline Scam Guard check
    # Personalize
    "style": "light",               # auto | light | dark  (auto = dark from 19:00 to 07:00)
    "accent": "purple",
    "wallpaper": "yathin",          # a live design id (wallanim.DESIGNS) or "custom"
    "live_enabled": True,           # animated wallpaper
    "live_pause_battery": True,
    "live_speed": "normal",         # normal | slow
    # Yathin Shield
    "shield_clipboard": True,       # Scam Guard: check copied links, numbers and messages
    "shield_remote": True,          # Scam Guard: warn about remote-access apps
    "sent_reports": [],             # [{"id", "kind", "when", "text"}]
}

MC_KEY_PATH = "/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/yathin-magic/"
FACE_KEY_PATH = "/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/yathin-face-stop/"


def load_settings():
    s = dict(DEFAULTS)
    try:
        with open(SETTINGS_FILE, encoding="utf-8") as f:
            s.update(json.load(f))
    except Exception:
        pass
    return s


def save_settings(s):
    os.makedirs(CONFIG_DIR, exist_ok=True)
    tmp = SETTINGS_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(s, f, indent=2)
    os.replace(tmp, SETTINGS_FILE)


def update_setting(key, value):
    s = load_settings()
    s[key] = value
    save_settings(s)
    return s


# ----------------------------------------------------------------- shortcuts
def _custom_kb(path):
    """Gio.Settings for one GNOME custom keyboard shortcut, or None (no GNOME)."""
    try:
        from gi.repository import Gio
        src = Gio.SettingsSchemaSource.get_default()
        if not src or not src.lookup("org.gnome.settings-daemon.plugins.media-keys.custom-keybinding", True):
            return None
        return Gio.Settings.new_with_path("org.gnome.settings-daemon.plugins.media-keys.custom-keybinding", path)
    except Exception:
        return None


def _ensure_listed(path):
    try:
        from gi.repository import Gio
        src = Gio.SettingsSchemaSource.get_default()
        if not src or not src.lookup("org.gnome.settings-daemon.plugins.media-keys", True):
            return
        mk = Gio.Settings.new("org.gnome.settings-daemon.plugins.media-keys")
        cur = list(mk.get_strv("custom-keybindings"))
        if path not in cur:
            mk.set_strv("custom-keybindings", cur + [path])
    except Exception:
        pass


def apply_shortcuts(s=None):
    """Write Magic Cursor / Face Cursor shortcuts into GNOME. Returns True if GNOME took them."""
    s = s or load_settings()
    ok = False
    for path, name, cmd, binding in (
            (MC_KEY_PATH, "Magic Cursor", "yathin-magic-cursor",
             s["magic_hotkey"] if s["magic_enabled"] else ""),
            (FACE_KEY_PATH, "Stop Face Cursor", "yathin-face-cursor --stop", s["face_stop_hotkey"])):
        kb = _custom_kb(path)
        if kb is None:
            continue
        _ensure_listed(path)
        kb.set_string("name", name)
        kb.set_string("command", cmd)
        kb.set_string("binding", binding)
        ok = True
    return ok


# Pointer & Easy Access (0.2.8): sizes on the slider, and the pointer colors. The Yathin-* themes are made at
# build time by make-cursors.py (hook 0975-cursors) from DMZ; a theme that isn't on this system is left out.
POINTER_SIZES = [(24, "Small"), (32, "Medium"), (48, "Large"), (64, "Larger"), (96, "Extra large")]
POINTER_SCHEMA = "org.yathinos.pointer"
POINTER_THEMES = [  # cursor theme, label, swatch colour
    ("Adwaita", "Default", "#202020"),
    ("Yathin-White", "White", "#ffffff"),
    ("Yathin-Black", "Black", "#111111"),
    ("Yathin-Inverted", "Inverted", "linear-gradient(135deg, #111 50%, #fff 50%)"),
    ("Yathin-Purple", "Purple", "#8e6cff"),
    ("Yathin-Cyan", "Cyan", "#00c8e6"),
    ("Yathin-Green", "Green", "#2ed06e"),
    ("Yathin-Pink", "Pink", "#ff4fa3"),
    ("Yathin-Yellow", "Yellow", "#ffcc00"),
]


def pointer_themes(icons_dirs=("/usr/share/icons", os.path.expanduser("~/.icons"), os.path.expanduser("~/.local/share/icons"))):
    """The POINTER_THEMES that are installed (Adwaita always)."""
    out = []
    for theme, label, col in POINTER_THEMES:
        if theme == "Adwaita" or any(os.path.isdir(os.path.join(d, theme, "cursors")) for d in icons_dirs):
            out.append((theme, label, col))
    return out


def apply_pointer_theme(name):
    try:
        from gi.repository import Gio
        Gio.Settings.new("org.gnome.desktop.interface").set_string("cursor-theme", name)
        return True
    except Exception:
        return False


def set_face_autostart(on):
    d = os.path.join(os.environ.get("XDG_CONFIG_HOME", os.path.expanduser("~/.config")), "autostart")
    p = os.path.join(d, "yathin-face-cursor.desktop")
    if on:
        os.makedirs(d, exist_ok=True)
        with open(p, "w") as f:
            f.write("[Desktop Entry]\nType=Application\nName=Face Cursor\nExec=yathin-face-cursor --start\n"
                    "Icon=yathin-face-cursor\nX-GNOME-Autostart-enabled=true\nNoDisplay=true\n")
    elif os.path.exists(p):
        os.remove(p)


# ---------------------------------------------------------------- browsers
def chrome_installed():
    return bool(shutil.which("google-chrome-stable") or shutil.which("google-chrome"))


BROWSER_CONF = "/etc/yathinos/browser.conf"


def builtin_browser():
    """Cue Prism when the ISO bundled it: {"desktop", "bin", "name"}, else None."""
    d = {}
    for ln in _read(BROWSER_CONF).splitlines():
        if "=" in ln:
            k, v = ln.split("=", 1)
            d[k.strip().lower()] = v.strip()
    if d.get("desktop") and os.path.exists(os.path.join("/usr/share/applications", d["desktop"])):
        return d
    return None


def open_browser(url=None):
    """Opens the default browser (Cue Prism when installed, else Chrome/Chromium)."""
    bb = builtin_browser()
    if bb and bb.get("bin") and os.path.exists(bb["bin"]):
        return spawn([bb["bin"]] + ([url] if url else []))
    b = browser_cmd()
    if b:
        return spawn([b] + ([url] if url else []))
    if url:
        open_url(url)
    return True


def browser_cmd():
    """A Chromium-family browser for --app windows. Cue Prism is Electron and has no --app mode,
    so --app windows (Yathin AI web, Destin Time) keep using Chrome or Chromium."""
    for b in ("google-chrome-stable", "google-chrome", "chromium", "chromium-browser"):
        p = shutil.which(b)
        if p:
            return p
    return None


def open_url(url):
    try:
        subprocess.Popen(["xdg-open", url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception:
        pass


def open_app_window(url, wm_class="yathin-web"):
    """Opens url as a Chrome/Chromium --app window (no tabs or address bar), else in the browser."""
    b = browser_cmd()
    if b:
        return spawn([b, "--app=" + url, "--class=" + wm_class])
    open_url(url)
    return True


def spawn(argv):
    try:
        subprocess.Popen(argv, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        return True
    except Exception:
        return False


def notify(title, body="", icon="yathin-os"):
    if shutil.which("notify-send"):
        spawn(["notify-send", "-a", "Yathin OS", "-i", icon, title, body])


# ---------------------------------------------------------------- Yathin AI
class AIError(Exception):
    pass


def png_data_url(png_bytes):
    return "data:image/png;base64," + base64.b64encode(png_bytes).decode()


def parse_sse(text):
    """Join the content of an OpenAI-style SSE stream ("data: {...}" lines)."""
    out = []
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("data:"):
            continue
        data = line[5:].strip()
        if not data or data == "[DONE]":
            continue
        try:
            j = json.loads(data)
        except ValueError:
            continue
        for ch in j.get("choices") or []:
            c = (ch.get("delta") or {}).get("content") or (ch.get("message") or {}).get("content")
            if c:
                out.append(c)
    return "".join(out)


def ask_yathin_ai(messages, image_png=None, timeout=90):
    """Ask the Yathin AI Worker. Uses its open (no-login) path: no Origin header, no auth,
    mode "vision" when a screenshot is attached, "chat" otherwise. Returns answer text."""
    body = {"mode": "vision" if image_png else "chat", "messages": messages}
    if image_png:
        body["image"] = png_data_url(image_png)
    req = urllib.request.Request(WORKER_URL, data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json",
                                          "User-Agent": "YathinOS/%s MagicCursor" % VERSION})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        try:
            j = json.loads(e.read().decode("utf-8", "replace"))
        except Exception:
            j = {}
        if e.code == 429 or j.get("error") == "limit":
            raise AIError("You've used today's free Yathin AI answers. Try again later.")
        if j.get("error") == "bad_image":
            raise AIError("That selection was too big to send. Try a smaller box.")
        raise AIError("Yathin AI is busy right now (%s). Try again in a minute." % e.code)
    except Exception as e:
        raise AIError("Can't reach Yathin AI. Check your internet connection. (%s)" % e)
    t = parse_sse(raw)
    if not t:
        try:
            j = json.loads(raw)
            t = j["candidates"][0]["content"]["parts"][0]["text"]
        except Exception:
            pass
    if not t:
        raise AIError("Yathin AI sent an empty answer. Try again.")
    return t.strip()


# ------------------------------------------------------- markdown -> Pango
def md_to_pango(md):
    """Small Markdown subset (headings, bullets, bold, italics, code) to Pango markup."""
    import re
    from html import escape
    lines, out, in_code = md.replace("\r", "").split("\n"), [], False
    for ln in lines:
        if ln.strip().startswith("```"):
            in_code = not in_code
            continue
        if in_code:
            out.append("<tt>%s</tt>" % escape(ln))
            continue
        t = escape(ln)
        t = re.sub(r"`([^`]+)`", r"<tt>\1</tt>", t)
        t = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", t)
        t = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<i>\1</i>", t)
        m = re.match(r"^(#{1,6})\s+(.*)$", t)
        if m:
            size = "x-large" if len(m.group(1)) == 1 else "large"
            t = '<span size="%s" weight="bold">%s</span>' % (size, m.group(2))
        elif re.match(r"^\s*[-*•]\s+", t):
            t = re.sub(r"^(\s*)[-*•]\s+", lambda k: k.group(1) + "  •  ", t)
        out.append(t)
    return "\n".join(out).strip()


# ------------------------------------------------------------- app setup / logs
CACHE_DIR = os.path.join(os.environ.get("XDG_CACHE_HOME", os.path.expanduser("~/.cache")), "yathinos")


def setup_app(name):
    """Name the process (so GNOME matches the window to its .desktop file and dock icon)
    and log uncaught exceptions to ~/.cache/yathinos/<name>.log."""
    try:
        from gi.repository import GLib
        GLib.set_prgname(name)
        GLib.set_application_name(name.replace("-", " ").title())
    except Exception:
        pass
    log = os.path.join(CACHE_DIR, name + ".log")

    def write(kind, etype, value, tb):
        try:
            os.makedirs(CACHE_DIR, exist_ok=True)
            if os.path.exists(log) and os.path.getsize(log) > 256 * 1024:
                os.replace(log, log + ".old")
            with open(log, "a", encoding="utf-8") as f:
                f.write("%s %s %s\n" % (time.strftime("%Y-%m-%d %H:%M:%S"), kind, VERSION))
                f.write("".join(traceback.format_exception(etype, value, tb)))
        except Exception:
            pass

    def hook(etype, value, tb):
        write("ERROR", etype, value, tb)
        sys.__excepthook__(etype, value, tb)

    def thook(args):
        write("ERROR(thread)", args.exc_type, args.exc_value, args.exc_traceback)
    sys.excepthook = hook
    try:
        import threading
        threading.excepthook = thook
    except Exception:
        pass
    return log


def live_session():
    """True when running from the live USB (the installer is offered there)."""
    try:
        if os.path.isdir("/run/live/medium"):
            return True
        return "boot=live" in open("/proc/cmdline").read()
    except Exception:
        return False


def launch_desktop(desktop_id, fallback=None):
    try:
        from gi.repository import Gio
        info = Gio.DesktopAppInfo.new(desktop_id)
        if info is not None:
            info.launch([], None)
            return True
    except Exception:
        pass
    return spawn(fallback) if fallback else False


# ------------------------------------------------------------- gsettings
_DTD_DIRS = ("/usr/share/gnome-shell/extensions/dash-to-dock@micxgx.gmail.com/schemas",
             os.path.expanduser("~/.local/share/gnome-shell/extensions/dash-to-dock@micxgx.gmail.com/schemas"))


def gs(schema):
    """Gio.Settings for schema, or None when it isn't installed (never aborts the app)."""
    try:
        from gi.repository import Gio
        src = Gio.SettingsSchemaSource.get_default()
        sch = src.lookup(schema, True) if src else None
        if sch is None and schema.startswith("org.gnome.shell.extensions.dash-to-dock"):
            for d in _DTD_DIRS:
                if os.path.exists(os.path.join(d, "gschemas.compiled")):
                    s2 = Gio.SettingsSchemaSource.new_from_directory(d, src, False)
                    sch = s2.lookup(schema, False)
                    if sch:
                        break
        if sch is None:
            return None
        return Gio.Settings.new_full(sch, None, None)
    except Exception:
        return None


def gs_has(settings, key):
    try:
        return settings is not None and settings.props.settings_schema.has_key(key)
    except Exception:
        return False


def gs_set(schema, key, value):
    """Set one key; value type picks the setter. Returns True on success."""
    s = gs(schema)
    if not gs_has(s, key):
        return False
    try:
        if isinstance(value, bool):
            s.set_boolean(key, value)
        elif isinstance(value, int):
            s.set_int(key, value)
        elif isinstance(value, float):
            s.set_double(key, value)
        elif s.props.settings_schema.get_key(key).get_range().unpack()[0] == "enum":
            s.set_enum(key, [v for v in s.props.settings_schema.get_key(key).get_range().unpack()[1]].index(value)) \
                if False else s.set_string(key, value)
        else:
            s.set_string(key, value)
        return True
    except Exception:
        return False


def gs_get(schema, key, default=None):
    s = gs(schema)
    if not gs_has(s, key):
        return default
    try:
        return s.get_value(key).unpack()
    except Exception:
        return default


# ------------------------------------------------------------- personalize
IFACE = "org.gnome.desktop.interface"
BG = "org.gnome.desktop.background"
DOCK = "org.gnome.shell.extensions.dash-to-dock"

ACCENTS = [  # id, label, hex (mid tones so they read on light and dark)
    ("purple", "Purple", "#6750a4"), ("blue", "Blue", "#3584e4"), ("teal", "Teal", "#1f8a9e"),
    ("green", "Green", "#2e8b3e"), ("yellow", "Yellow", "#b98000"), ("orange", "Orange", "#e66100"),
    ("red", "Red", "#d1293d"), ("pink", "Pink", "#c64f8d"), ("slate", "Slate", "#5e7186"),
]


def wallpaper_dir():
    return os.environ.get("YATHINOS_WALLPAPER_DIR", "/usr/share/backgrounds/yathinos")


def wallpaper_files(did):
    """(light PNG, dark PNG) of a live wallpaper design: the static fallback GNOME shows."""
    d = wallpaper_dir()
    return (os.path.join(d, "live-%s-light.png" % did), os.path.join(d, "live-%s-dark.png" % did))


def apply_design(did):
    """Choose a live wallpaper: GNOME gets the matching static light/dark PNGs (GNOME itself picks
    light or dark with the style) and the live wallpaper agent animates the same design."""
    light, dark = wallpaper_files(did)
    ok = apply_wallpaper(light, dark) if os.path.exists(light) else False
    update_setting("wallpaper", did)
    s = load_settings()
    if s.get("live_enabled", True):
        spawn(["yathin-live-wallpaper"])
    return ok


def apply_wallpaper(light_path, dark_path=None):
    from gi.repository import Gio
    lu = Gio.File.new_for_path(light_path).get_uri()
    du = Gio.File.new_for_path(dark_path or light_path).get_uri()
    ok = gs_set(BG, "picture-uri", lu)
    gs_set(BG, "picture-uri-dark", du)
    gs_set(BG, "picture-options", "zoom")
    sv = "org.gnome.desktop.screensaver"
    gs_set(sv, "picture-uri", du)
    return ok


def accent_css(hexcol, gtk3=False):
    return ("/* Yathin OS accent (Yathin Settings > Personalize). Delete this file to reset. */\n"
            "@define-color accent_color %s;\n@define-color accent_bg_color %s;\n"
            "@define-color accent_fg_color #ffffff;\n"
            "button.pill, button.suggested-action { border-radius: 999px; }\n"
            "list.boxed-list, .card { border-radius: 24px; }\n") % (hexcol, hexcol)


def apply_accent(hexcol):
    """Writes the accent to ~/.config/gtk-4.0/gtk.css and gtk-3.0/gtk.css. Only accent colours are
    set, so light and dark styles both keep working. Apps pick it up when reopened."""
    base = os.environ.get("XDG_CONFIG_HOME", os.path.expanduser("~/.config"))
    for sub, g3 in (("gtk-4.0", False), ("gtk-3.0", True)):
        d = os.path.join(base, sub)
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "gtk.css"), "w") as f:
            f.write(accent_css(hexcol, g3))
    return True


def night_now(t=None):
    h = time.localtime(t).tm_hour
    return h >= 19 or h < 7


def apply_style(style):
    """style: auto | light | dark. GNOME 43 has no schedule, so auto picks by the hour and the
    Scam Guard agent re-checks it every few minutes."""
    dark = style == "dark" or (style == "auto" and night_now())
    gs_set(IFACE, "color-scheme", "prefer-dark" if dark else "default")
    gs_set(IFACE, "gtk-theme", "adw-gtk3-dark" if dark else "adw-gtk3")
    return dark


# ------------------------------------------------------------- Yathin Shield
SHIELD_ROOT = "/usr/lib/yathinos/shield-root"
SAFE_POLICY = "/etc/chromium/policies/managed/yathinos-shield.json"
HOSTS_MARK = "# >>> Yathin Shield blocklist"


def _read(p):
    try:
        with open(p, encoding="utf-8", errors="replace") as f:
            return f.read()
    except Exception:
        return ""


def shield_state():
    """What is on, read without root. Keys: firewall, updates, safebrowsing, blocklist, guard."""
    import re
    s = load_settings()
    fw = re.search(r"^\s*ENABLED\s*=\s*yes", _read("/etc/ufw/ufw.conf"), re.M) is not None
    up = re.search(r'Unattended-Upgrade\s+"1"', _read("/etc/apt/apt.conf.d/20auto-upgrades")) is not None
    return {
        "firewall": fw,
        "updates": up,
        "safebrowsing": os.path.exists(SAFE_POLICY),
        "blocklist": HOSTS_MARK in _read("/etc/hosts"),
        "guard": bool(s.get("shield_clipboard", True) or s.get("shield_remote", True)),
        "guard_running": guard_running(),
    }


def shield_summary(st=None):
    st = st or shield_state()
    names = {"firewall": "Firewall", "updates": "Security updates", "safebrowsing": "Safe Browsing",
             "guard": "Scam Guard"}
    off = [n for k, n in names.items() if not st.get(k)]
    return (not off), off


def guard_running():
    try:
        pid = int(_read(os.path.join(RUNTIME_DIR, "yathin-scam-guard.pid")).strip())
        os.kill(pid, 0)
        return True
    except Exception:
        return False


def shield_root(*args):
    """Runs the root helper through pkexec (asks for the password). Returns (ok, message)."""
    try:
        p = subprocess.run(["pkexec", SHIELD_ROOT] + list(args), capture_output=True, text=True, timeout=600)
        return p.returncode == 0, (p.stdout + p.stderr).strip()[-300:]
    except Exception as e:
        return False, str(e)


# ------------------------------------------------------------- Feedback & Help
class SendError(Exception):
    pass


def post_osfb(kind, text, category="", email="", sysinfo="", log="", timeout=30, opener=None):
    """POSTs feedback ("feedback") or a problem report ("report") to the Yathin OS feedback
    endpoint. Returns the id. Raises SendError with a friendly message."""
    if not (text or "").strip():
        raise SendError("Please write a few words first.")
    if os.environ.get("YATHINOS_NO_NETWORK") and opener is None:
        raise SendError("Sending is turned off here (test mode).")
    body = {"mode": "osfb", "kind": kind, "text": text.strip()[:6000], "category": category,
            "email": (email or "").strip()[:200], "sys": sysinfo[:4000], "log": log[:16000]}
    req = urllib.request.Request(WORKER_URL, data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json",
                                          "User-Agent": "YathinOS/%s Settings" % VERSION})
    try:
        with (opener or urllib.request.urlopen)(req, timeout=timeout) as r:
            j = json.loads(r.read().decode("utf-8", "replace") or "{}")
    except urllib.error.HTTPError as e:
        if e.code == 429:
            raise SendError("Too many messages from this network today. Please try again in a few hours.")
        if e.code == 400:
            raise SendError("Please write a few words first.")
        raise SendError("The feedback service is busy (%s). Try again later." % e.code)
    except SendError:
        raise
    except Exception as e:
        raise SendError("Can't reach the feedback service. Check your internet connection. (%s)" % e)
    if not j.get("ok") or not j.get("id"):
        raise SendError("The feedback service didn't confirm it. Try again later.")
    return str(j["id"])


def remember_report(kind, rid, text):
    s = load_settings()
    lst = list(s.get("sent_reports") or [])
    lst.insert(0, {"id": rid, "kind": kind, "when": time.strftime("%Y-%m-%d %H:%M"), "text": text.strip()[:80]})
    s["sent_reports"] = lst[:30]
    save_settings(s)
    return s["sent_reports"]


def _cmd(argv, timeout=5):
    try:
        if not shutil.which(argv[0]):
            return ""
        return subprocess.run(argv, capture_output=True, text=True, timeout=timeout).stdout
    except Exception:
        return ""


def system_info():
    pretty = ""
    for ln in _read("/etc/os-release").splitlines():
        if ln.startswith("PRETTY_NAME="):
            pretty = ln.split("=", 1)[1].strip().strip('"')
    gpu = [ln.split(": ", 1)[-1] for ln in _cmd(["lspci"]).splitlines()
           if any(k in ln for k in ("VGA", "3D controller", "Display controller"))]
    return "\n".join([
        "System: %s" % (pretty or "unknown"),
        "Yathin OS apps: %s" % VERSION,
        "Kernel: %s" % platform.release(),
        "Session: %s" % (os.environ.get("XDG_SESSION_TYPE") or "unknown"),
        "Desktop: %s" % (os.environ.get("XDG_CURRENT_DESKTOP") or "unknown"),
        "GPU: %s" % ("; ".join(gpu) if gpu else "unknown"),
        "Live session: %s" % ("yes" if live_session() else "no"),
    ])


def recent_logs(max_chars=15000):
    parts = []
    j = _cmd(["journalctl", "--user", "-p", "warning", "-n", "80", "--no-pager"], timeout=8).strip()
    if j:
        parts.append("== journalctl --user -p warning (last 80) ==\n" + j)
    try:
        import glob
        for p in sorted(glob.glob(os.path.join(CACHE_DIR, "*.log"))):
            lines = _read(p).splitlines()[-40:]
            if lines:
                parts.append("== %s ==\n%s" % (os.path.basename(p), "\n".join(lines)))
    except Exception:
        pass
    out = "\n\n".join(parts)
    return out[-max_chars:]
