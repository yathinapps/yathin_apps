"""Desktop icons (Desktop Icons NG, ding@rastersoft.com) for Yathin OS: on/off, icon size, and
"Add to desktop" for apps (app grid right-click, yathinos-quick extension -> yathin-desktop-icon add ID).

  yathin-desktop-icon add APP.desktop      copy the app's launcher to ~/Desktop (trusted, so it opens)
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402

UUID = "ding@rastersoft.com"
SHELL = "org.gnome.shell"
DING = "org.gnome.shell.extensions.ding"
SIZES = [("small", "Small"), ("standard", "Medium"), ("large", "Large")]
APP_DIRS = [os.path.expanduser("~/.local/share/applications"), "/usr/local/share/applications",
            "/usr/share/applications", "/var/lib/flatpak/exports/share/applications",
            os.path.expanduser("~/.local/share/flatpak/exports/share/applications")]


def toggled(exts, uuid, on):
    """The enabled-extensions list with uuid added or removed (pure, unit-tested)."""
    exts = [e for e in (exts or []) if e != uuid]
    if on:
        exts.append(uuid)
    return exts


def enabled():
    s = yc.gs(SHELL)
    try:
        return UUID in s.get_strv("enabled-extensions")
    except Exception:
        return True


def set_enabled(on):
    s = yc.gs(SHELL)
    if s is None:
        return False
    s.set_strv("enabled-extensions", toggled(s.get_strv("enabled-extensions"), UUID, on))
    return True


def size():
    v = yc.gs_get(DING, "icon-size", "standard") or "standard"
    return v if v in [k for k, _l in SIZES] else "standard"


def set_size(v):
    return yc.gs_set(DING, "icon-size", v)


def find_desktop_file(app_id, dirs=None):
    """Path of APP.desktop in the XDG application dirs (first match wins, like GLib)."""
    if not app_id or "/" in app_id or not app_id.endswith(".desktop"):
        return None
    for d in dirs or APP_DIRS:
        p = os.path.join(d, app_id)
        if os.path.isfile(p):
            return p
    return None


def desktop_dir():
    try:
        r = subprocess.run(["xdg-user-dir", "DESKTOP"], capture_output=True, text=True, timeout=5)
        d = r.stdout.strip()
        if d and d != os.path.expanduser("~"):
            return d
    except Exception:
        pass
    return os.path.expanduser("~/Desktop")


def add_to_desktop(app_id, dirs=None, dest_dir=None, trust=True):
    """Copies the launcher to the Desktop folder, executable and trusted. Returns the new path or None."""
    src = find_desktop_file(app_id, dirs)
    if not src:
        return None
    dest_dir = dest_dir or desktop_dir()
    os.makedirs(dest_dir, exist_ok=True)
    dst = os.path.join(dest_dir, app_id)
    shutil.copyfile(src, dst)
    os.chmod(dst, 0o755)
    if trust:
        subprocess.run(["gio", "set", "-t", "string", dst, "metadata::trusted", "true"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return dst


def main(argv):
    if len(argv) >= 3 and argv[1] == "add":
        p = add_to_desktop(argv[2])
        if p:
            yc.notify("Added to the desktop", os.path.basename(p)[:-8], "user-desktop")
            return 0
        yc.notify("Couldn't add it to the desktop", argv[2], "dialog-warning")
        return 1
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
