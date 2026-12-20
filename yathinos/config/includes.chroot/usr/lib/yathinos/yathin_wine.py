#!/usr/bin/env python3
"""Run Windows apps (.exe, .msi) with Wine.

  yathin-wine FILE.exe|FILE.msi|FILE.bat|FILE.lnk   run it (double-click in Files lands here)
  yathin-wine                                       pick a Windows app to run
  yathin-wine --setup                               only get the Wine prefix ready (quietly)

The first time, the Wine prefix (~/.wine) is set up quietly in the background: no window, and no
Mono/Gecko download popups (mscoree/mshtml are turned off while wineboot runs). It is updated the same
quiet way after Wine itself is upgraded.

Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import fcntl
import os
import shutil
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402

PREFIX = os.environ.get("WINEPREFIX") or os.path.expanduser("~/.wine")
MARK = os.path.join(PREFIX, ".yathinos-wine-version")
WINDOWS_EXT = (".exe", ".msi", ".bat", ".cmd", ".lnk", ".com")


def wine_bin():
    return shutil.which("wine") or shutil.which("wine-stable") or shutil.which("wine64")


def wine_version():
    w = wine_bin()
    if not w:
        return ""
    try:
        return subprocess.run([w, "--version"], capture_output=True, text=True, timeout=30).stdout.strip()
    except Exception:
        return ""


def base_env():
    env = dict(os.environ)
    env["WINEPREFIX"] = PREFIX
    env.setdefault("WINEDEBUG", "-all")
    return env


def quiet_env():
    """wineboot without a window and without the Mono/Gecko install prompts."""
    env = base_env()
    env["WINEDLLOVERRIDES"] = "mscoree=d;mshtml=d;winemenubuilder.exe=d"
    env.pop("DISPLAY", None)
    env.pop("WAYLAND_DISPLAY", None)
    return env


def prefix_version():
    """Wine's version plus whether the 32-bit half is there: a prefix made without it has no 32-bit
    Windows DLLs, so it is updated (wineboot -u) once wine32 arrives."""
    return wine_version() + (" +wine32" if wine32_ready() else "")


def prefix_ready(version=None):
    version = version if version is not None else prefix_version()
    try:
        with open(MARK) as f:
            return os.path.isdir(os.path.join(PREFIX, "drive_c")) and f.read().strip() == version
    except OSError:
        return False


def setup_prefix(notify=True):
    """Creates (or updates) the prefix quietly. Safe to call from several processes at once."""
    w = wine_bin()
    if not w:
        return False
    os.makedirs(os.path.dirname(PREFIX.rstrip("/")) or "/", exist_ok=True)
    lock_path = os.path.join(yc.RUNTIME_DIR, "yathin-wine-setup.lock")
    os.makedirs(yc.RUNTIME_DIR, exist_ok=True)
    with open(lock_path, "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        ver = prefix_version()
        if prefix_ready(ver):
            return True
        if notify:
            yc.notify("Getting Windows apps ready", "First time only. This takes a minute.", "yathin-wine")
        boot = shutil.which("wineboot") or None
        argv = [boot, "-u"] if boot else [w, "wineboot", "-u"]
        try:
            subprocess.run(argv, env=quiet_env(), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                           timeout=900)
            ws = shutil.which("wineserver")
            if ws:
                subprocess.run([ws, "-w"], env=quiet_env(), timeout=300)
        except Exception:
            pass
        ok = os.path.isdir(os.path.join(PREFIX, "drive_c"))
        if ok:
            with open(MARK, "w") as f:
                f.write(ver)
        return ok


def command_for(path):
    """The wine command line for a Windows file (pure function, unit-tested)."""
    low = path.lower()
    w = wine_bin() or "wine"
    if low.endswith(".msi"):
        return [w, "msiexec", "/i", path]
    if low.endswith((".bat", ".cmd", ".lnk")):
        return [w, "start", "/unix", path]
    return [w, path]


WINE32_HELPER = "/usr/lib/yathinos/wine32-install"


def wine32_ready(exists=os.path.exists):
    """The 32-bit half of Wine is installed on demand (the ISO ships 64-bit Wine only)."""
    return any(exists(p) for p in ("/usr/lib/wine/wine", "/usr/lib/i386-linux-gnu/wine",
                                    "/usr/lib/i386-linux-gnu/wine/i386-unix"))


def pe_arch(path):
    """'x86', 'x64', 'arm64' or '' from a Windows program's PE header; 'msi' for .msi (pure, unit-tested)."""
    if path.lower().endswith(".msi"):
        return "msi"
    try:
        with open(path, "rb") as f:
            head = f.read(4096)
        if head[:2] != b"MZ":
            return ""
        off = int.from_bytes(head[0x3C:0x40], "little")
        if off + 6 > len(head):
            with open(path, "rb") as f:
                f.seek(off)
                pe = f.read(6)
        else:
            pe = head[off:off + 6]
        if pe[:4] != b"PE\0\0":
            return ""
        machine = int.from_bytes(pe[4:6], "little")
        return {0x14C: "x86", 0x8664: "x64", 0xAA64: "arm64"}.get(machine, "")
    except OSError:
        return ""


def needs_wine32(path):
    """32-bit programs, installers we can't read and .msi packages (their custom actions are usually 32-bit)."""
    return pe_arch(path) != "x64"


def ensure_wine32(path=""):
    """Before a Windows app runs: the 32-bit half of Wine is install on click (yathin-get wine32 shows
    "Installing Windows app support (32-bit)…", or a clear "Connect to the internet…" dialog when offline).
    Returns True when the app can run."""
    if wine32_ready():
        return True
    if path and not needs_wine32(path):
        return True                       # a 64-bit program runs on the 64-bit Wine in the ISO
    if not shutil.which("yathin-get"):
        return os.path.exists(WINE32_HELPER) and subprocess.run(["pkexec", WINE32_HELPER]).returncode == 0
    subprocess.run(["yathin-get", "wine32"])
    return wine32_ready()


def run_file(path):
    path = os.path.abspath(path)
    if not wine_bin():
        yc.notify("Windows apps aren't available", "Wine is not installed.", "dialog-error")
        return 1
    try:
        import shield_scan
        if not shield_scan.precheck(path):     # ClamAV (if installed) said it's a threat: quarantined
            return 1
    except Exception:
        pass
    if not ensure_wine32(path):
        return 1                          # yathin-get already told the person why (offline or failed)
    if not prefix_ready():
        setup_prefix()
    env = base_env()
    try:
        subprocess.Popen(command_for(path), env=env, cwd=os.path.dirname(path) or None,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        return 0
    except Exception as e:  # noqa: BLE001
        yc.notify("Couldn't start the Windows app", str(e), "dialog-error")
        return 1


def pick_and_run():
    """A file picker for Windows apps (GTK4)."""
    import gi
    gi.require_version("Gtk", "4.0")
    from gi.repository import Gio, GLib, Gtk

    if wine_bin() and not prefix_ready():           # get the prefix ready while the person picks a file
        yc.spawn([sys.executable, os.path.abspath(__file__), "--setup"])
    app = Gtk.Application(application_id="org.yathinos.RunWindowsApp", flags=Gio.ApplicationFlags.NON_UNIQUE)
    result = {"rc": 0}

    def activate(a):
        dlg = Gtk.FileChooserNative(title="Run a Windows app", action=Gtk.FileChooserAction.OPEN,
                                    accept_label="Run")
        f = Gtk.FileFilter()
        f.set_name("Windows apps (.exe, .msi)")
        for ext in WINDOWS_EXT:
            f.add_pattern("*" + ext)
            f.add_pattern("*" + ext.upper())
        dlg.add_filter(f)
        dl = os.path.expanduser("~/Downloads")
        if os.path.isdir(dl):
            try:
                dlg.set_current_folder(Gio.File.new_for_path(dl))
            except Exception:
                pass

        def resp(d, r):
            if r == Gtk.ResponseType.ACCEPT and d.get_file() is not None:
                result["rc"] = run_file(d.get_file().get_path())
            a.quit()
        dlg.connect("response", resp)
        a.hold()
        dlg.show()
        app.dlg = dlg                      # keep a reference
        GLib.idle_add(lambda: False)

    app.connect("activate", activate)
    app.run([sys.argv[0]])
    return result["rc"]


def main(argv):
    yc.setup_app("yathin-wine")
    args = [a for a in argv[1:] if not a.startswith("--")]
    if "--setup" in argv:
        return 0 if setup_prefix(notify=False) else 1
    if args:
        p = args[0]
        if p.startswith("file://"):
            from urllib.parse import unquote, urlparse
            p = unquote(urlparse(p).path)
        return run_file(p)
    return pick_and_run()


if __name__ == "__main__":
    sys.exit(main(sys.argv))
