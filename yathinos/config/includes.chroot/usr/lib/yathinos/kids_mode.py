#!/usr/bin/env python3
"""Kids Mode: a menu filter. When it's on, the app grid and the dock show only the kids' apps
(Yathin Blocks, Scratch, a drawing app if one is installed, Destin Time) with big dock icons.
Yathin Settings stays visible so a grown-up can turn it off.

It works per user and is fully undone when switched off:
  * every other app gets a user override in ~/.local/share/applications with NoDisplay=true,
    marked with X-Yathin-Kids-Hidden=true (only files carrying that mark are ever removed);
  * the dock favourites and icon size are saved, swapped, and restored afterwards.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402

MARK = "X-Yathin-Kids-Hidden=true"
BLOCKS = "yathin-blocks.desktop"
SCRATCH = "yathin-scratch.desktop"
DESTIN = "yathin-destin.desktop"
PAINT = ["com.github.maoschanz.drawing.desktop", "tuxpaint.desktop", "org.kde.kolourpaint.desktop",
         "com.github.PintaProject.Pinta.desktop", "pinta.desktop"]
KEEP = ["yathin-settings.desktop", "yathin-cuestore.desktop", "yathin-easy-settings.desktop"]   # never hidden (Settings turns Kids Mode off; Cue Store shows only kids apps)
SHELL = "org.gnome.shell"


def system_dirs():
    env = os.environ.get("YATHINOS_APP_DIRS")
    if env:
        return [d for d in env.split(":") if d]
    return ["/usr/share/applications", "/usr/local/share/applications"]


def user_dir():
    base = os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share")
    return os.path.join(base, "applications")


def _entry(path):
    """Keys of the [Desktop Entry] group."""
    keys, inside = {}, False
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            for ln in f:
                ln = ln.rstrip("\n")
                if ln.startswith("["):
                    inside = ln.strip() == "[Desktop Entry]"
                    continue
                if inside and "=" in ln and not ln.startswith("#"):
                    k, v = ln.split("=", 1)
                    keys[k.strip()] = v.strip()
    except OSError:
        pass
    return keys


def visible_apps():
    """{desktop_id: path} of apps that show in the app grid today."""
    apps = {}
    for d in system_dirs():
        if not os.path.isdir(d):
            continue
        for name in sorted(os.listdir(d)):
            if not name.endswith(".desktop") or name in apps:
                continue
            p = os.path.join(d, name)
            k = _entry(p)
            if k.get("Type", "Application") != "Application":
                continue
            if k.get("NoDisplay", "").lower() == "true" or k.get("Hidden", "").lower() == "true":
                continue
            only = k.get("OnlyShowIn", "")
            if only and "GNOME" not in only.split(";"):
                continue
            if "GNOME" in k.get("NotShowIn", "").split(";"):
                continue
            apps[name] = p
    return apps


def kids_apps(apps=None):
    """The kids' apps that exist here, in menu order."""
    apps = visible_apps() if apps is None else apps
    out = [a for a in (BLOCKS, SCRATCH) if a in apps]
    out += [p for p in PAINT if p in apps][:1]
    if DESTIN in apps:
        out.append(DESTIN)
    return out


def hidden_copy(text):
    """The .desktop text with NoDisplay=true and our mark in its [Desktop Entry] group."""
    out, inside, done = [], False, False
    for ln in text.splitlines():
        if ln.startswith("["):
            if inside and not done:
                out += ["NoDisplay=true", MARK]
                done = True
            inside = ln.strip() == "[Desktop Entry]"
            out.append(ln)
            continue
        if inside and (ln.startswith("NoDisplay=") or ln.startswith("Hidden=")):
            continue
        out.append(ln)
    if not done:
        out += ["NoDisplay=true", MARK]
    return "\n".join(out) + "\n"


def is_ours(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return MARK in f.read()
    except OSError:
        return False


def is_on():
    return bool(yc.load_settings().get("kids_mode", False))


def _shell():
    return yc.gs(SHELL)


def set_mode(on):
    """Turns Kids Mode on or off. Returns how many apps the menu shows."""
    s = yc.load_settings()
    ud = user_dir()
    apps = visible_apps()
    kids = kids_apps(apps)
    if on:
        os.makedirs(ud, exist_ok=True)
        allowed = set(kids) | set(KEEP)
        for name, path in apps.items():
            if name in allowed:
                continue
            dst = os.path.join(ud, name)
            if os.path.exists(dst) and not is_ours(dst):
                continue              # the user's own override: leave it alone
            try:
                with open(path, encoding="utf-8", errors="replace") as f:
                    txt = hidden_copy(f.read())
                with open(dst, "w", encoding="utf-8") as f:
                    f.write(txt)
            except OSError:
                pass
        sh = _shell()
        if sh is not None and not s.get("kids_mode"):
            try:
                s["kids_saved_favorites"] = list(sh.get_strv("favorite-apps"))
            except Exception:
                pass
            s["kids_saved_icon_size"] = yc.gs_get(yc.DOCK, "dash-max-icon-size", 48)
        if sh is not None:
            try:
                sh.set_strv("favorite-apps", kids)
            except Exception:
                pass
        yc.gs_set(yc.DOCK, "dash-max-icon-size", 64)
        s["kids_mode"] = True
    else:
        if os.path.isdir(ud):
            for name in os.listdir(ud):
                p = os.path.join(ud, name)
                if name.endswith(".desktop") and is_ours(p):
                    try:
                        os.remove(p)
                    except OSError:
                        pass
        sh = _shell()
        fav = s.pop("kids_saved_favorites", None)
        if sh is not None and fav:
            try:
                sh.set_strv("favorite-apps", fav)
            except Exception:
                pass
        size = s.pop("kids_saved_icon_size", None)
        if size:
            yc.gs_set(yc.DOCK, "dash-max-icon-size", int(size))
        s["kids_mode"] = False
    yc.save_settings(s)
    return len(kids) + len([k for k in KEEP if k in apps]) if on else len(apps)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] in ("on", "off"):
        print(set_mode(sys.argv[1] == "on"))
    else:
        print("on" if is_on() else "off", kids_apps())
