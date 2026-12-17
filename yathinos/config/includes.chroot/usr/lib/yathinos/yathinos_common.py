"""Shared helpers for the Yathin OS apps (settings, AI client, shortcuts).

Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import base64
import json
import os
import shutil
import subprocess
import urllib.error
import urllib.request

VERSION = "0.1"
HOME_URL = "https://yathinlooops.pages.dev/"
YATHIN_AI_URL = "https://yathinlooops.pages.dev/yathinai/"
GAMES_URL = "https://yathinlooops.pages.dev/games/"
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
    "pointer_theme": "Adwaita",     # Adwaita | DMZ-White | DMZ-Black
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


def browser_cmd():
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
