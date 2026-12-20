#!/usr/bin/env python3
"""Opens files made for other systems (double-click in Files lands here):

  .exe .msi (Windows)    Wine ("Run Windows app"); also "Open with Bottles" when Bottles is installed
  .apk (Android)         Waydroid installs it; without Waydroid, offers Android support from Cue Store
  .aab (Android bundle)  explains it; converts to .apk with bundletool when Java is installed (advanced)
  .dmg .pkg .app (Mac)   explains they can't run; Search Cue Store for a version; Extract files (7z)

  yathin-open-foreign FILE [--dry]     (--dry: show the dialog only, never run anything; for screenshots)

Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import re
import shutil
import subprocess
import sys
import threading
import time

WINDOWS = (".exe", ".msi", ".bat", ".cmd", ".lnk", ".com", ".msp")
MAC = (".dmg", ".pkg", ".app", ".mpkg")
BOTTLES = "com.usebottles.bottles"
BUNDLETOOL_URL = "https://github.com/google/bundletool/releases/download/1.17.2/bundletool-all-1.17.2.jar"
DATA = os.path.join(os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share"), "yathinos")


def kind_of(path):
    p = path.lower().rstrip("/")
    if p.endswith(WINDOWS):
        return "windows"
    if p.endswith(".apk") or p.endswith(".xapk"):
        return "apk"
    if p.endswith(".aab"):
        return "aab"
    if p.endswith(MAC):
        return "mac"
    return "unknown"


def store_query(path):
    """A Cue Store search from a file name: 'Spotify-1.2.3-arm64.dmg' -> 'Spotify'."""
    name = os.path.basename(path.rstrip("/"))
    name = re.sub(r"\.(dmg|pkg|mpkg|app|exe|msi|apk|aab|zip)$", "", name, flags=re.I)
    name = re.sub(r"[_\-+.]+", " ", name)
    words = []
    for w in name.split():
        lw = w.lower()
        if re.match(r"^v?\d", lw) or lw in ("x64", "x86", "arm64", "aarch64", "amd64", "universal", "mac", "macos",
                                             "osx", "darwin", "setup", "installer", "intel", "apple", "silicon",
                                             "win", "win64", "win32", "windows", "release", "latest", "full"):
            continue
        words.append(w)
    return " ".join(words[:4]).strip() or name.strip()


def can_extract(path):
    return path.lower().endswith((".dmg", ".pkg", ".mpkg")) and os.path.isfile(path)


def seven_zip():
    return shutil.which("7z") or shutil.which("7za")


def extract_dir(path):
    base = os.path.splitext(os.path.basename(path))[0]
    d = os.path.join(os.path.dirname(os.path.abspath(path)), base + " (extracted)")
    n = 2
    while os.path.exists(d):
        d = os.path.join(os.path.dirname(os.path.abspath(path)), "%s (extracted %d)" % (base, n))
        n += 1
    return d


def extract(path):
    """Unpacks a .dmg/.pkg with 7z (and the Payload inside a .pkg). Returns (ok, folder_or_error)."""
    z = seven_zip()
    if not z:
        return False, "7-Zip isn't installed."
    out = extract_dir(path)
    os.makedirs(out)
    r = subprocess.run([z, "x", "-y", "-o" + out, path], capture_output=True, text=True)
    if r.returncode not in (0, 1):     # 1 = warnings (common with dmg)
        msg = (r.stderr or r.stdout).strip().splitlines()
        return False, msg[-1] if msg else "7z couldn't open it"
    for root, _dirs, files in os.walk(out):
        for f in files:
            if f == "Payload" or f.endswith(".pax.gz"):
                p = os.path.join(root, f)
                sub = p + " (files)"
                subprocess.run([z, "x", "-y", "-o" + sub, p], capture_output=True)
                for g in os.listdir(sub) if os.path.isdir(sub) else []:
                    q = os.path.join(sub, g)
                    if os.path.isfile(q) and not os.path.splitext(g)[1]:   # Payload~ cpio inside the gzip
                        subprocess.run([z, "x", "-y", "-o" + sub, q], capture_output=True)
    return True, out


def bottles_installed():
    try:
        r = subprocess.run(["flatpak", "info", BOTTLES], capture_output=True, timeout=20)
        return r.returncode == 0
    except Exception:
        return False


def waydroid_ready():
    return shutil.which("waydroid") is not None


def java():
    return shutil.which("java")


def run_wine(path):
    os.execvp("yathin-wine", ["yathin-wine", path])


def run_bottles(path):
    subprocess.Popen(["flatpak", "run", "--file-forwarding", BOTTLES, "@@", path, "@@"], start_new_session=True)


def open_store(args):
    subprocess.Popen(["yathin-cuestore"] + args, start_new_session=True)


def waydroid_install(path, log=lambda s: None):
    """Starts the Android session if needed, then installs the apk. Returns (ok, message)."""
    st = subprocess.run(["waydroid", "status"], capture_output=True, text=True).stdout
    if "RUNNING" not in st:
        log("Starting Android\u2026")
        env = dict(os.environ)
        if not env.get("WAYDROID_DISPLAY") and not env.get("WAYLAND_DISPLAY") and shutil.which("weston"):
            # Xorg desktop: Android shows inside a Weston window
            subprocess.Popen(["weston", "--socket=yathin-android", "--width=1100", "--height=720", "--shell=kiosk-shell.so"],
                             start_new_session=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            time.sleep(2)
            env["WAYLAND_DISPLAY"] = "yathin-android"
        subprocess.Popen(["waydroid", "session", "start"], env=env, start_new_session=True,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(60):
            time.sleep(2)
            if "RUNNING" in subprocess.run(["waydroid", "status"], capture_output=True, text=True).stdout:
                break
        else:
            return False, "Android didn't start. This PC's kernel or graphics may not support Waydroid."
    log("Installing the app\u2026")
    r = subprocess.run(["waydroid", "app", "install", path], capture_output=True, text=True)
    if r.returncode != 0:
        return False, (r.stderr or r.stdout).strip()[-300:] or "Waydroid couldn't install it."
    return True, "Installed. Find it in the app grid, or open Android from Waydroid."


def bundletool_jar(log=lambda s: None):
    jar = os.path.join(DATA, "bundletool.jar")
    if os.path.exists(jar):
        return jar
    os.makedirs(DATA, exist_ok=True)
    log("Downloading bundletool (Google, open source)\u2026")
    r = subprocess.run(["curl", "-fsSL", "--proto", "=https", "-o", jar + ".part", BUNDLETOOL_URL])
    if r.returncode != 0:
        raise RuntimeError("Couldn't download bundletool.")
    os.replace(jar + ".part", jar)
    return jar


def aab_to_apk(path, log=lambda s: None):
    """Universal .apk from an .aab, signed with a local debug key. Returns (ok, apk_path_or_error)."""
    j = java()
    if not j:
        return False, "Java isn't installed (Yathin Dev can install it)."
    try:
        jar = bundletool_jar(log)
    except RuntimeError as e:
        return False, str(e)
    ks = os.path.expanduser("~/.android/debug.keystore")
    if not os.path.exists(ks) and shutil.which("keytool"):
        os.makedirs(os.path.dirname(ks), exist_ok=True)
        subprocess.run(["keytool", "-genkeypair", "-keystore", ks, "-storepass", "android", "-keypass", "android",
                        "-alias", "androiddebugkey", "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000",
                        "-dname", "CN=Android Debug,O=Android,C=US"], capture_output=True)
    base = os.path.splitext(os.path.abspath(path))[0]
    apks = base + ".apks"
    log("Converting (this can take a minute)\u2026")
    cmd = [j, "-jar", jar, "build-apks", "--bundle=" + path, "--output=" + apks, "--mode=universal", "--overwrite"]
    if os.path.exists(ks):
        cmd += ["--ks=" + ks, "--ks-pass=pass:android", "--ks-key-alias=androiddebugkey", "--key-pass=pass:android"]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        return False, (r.stderr or r.stdout).strip()[-300:]
    import zipfile
    out = base + ".apk"
    with zipfile.ZipFile(apks) as z:
        with z.open("universal.apk") as src, open(out, "wb") as dst:
            shutil.copyfileobj(src, dst)
    os.remove(apks)
    return True, out


# ---------------------------------------------------------------------------- dialogs
TEXT = {
    "windows": ("Run this Windows app?",
                "{name} is a Windows program. Yathin OS can run many Windows apps with Wine, or in a tidy "
                "separate Bottle."),
    "apk": ("Install this Android app?", "{name} is an Android app."),
    "apk-missing": ("Android apps need Android support",
                    "{name} is an Android app. To run Android apps, install Android support (Waydroid) from Cue "
                    "Store.\n\nHonest note: Android support needs a compatible kernel and graphics, so it may not "
                    "work on every PC."),
    "aab": ("This is a Play Store bundle",
            "{name} is an Android App Bundle (.aab). Developers upload these to the Play Store, which turns them "
            "into apps for each phone, so phones (and Yathin OS) can't install them directly.\n\n"
            "Ask the developer for an .apk file instead."),
    "mac": ("This is a Mac app",
            "{name} is made for macOS, so it can't run on Yathin OS (or on Windows). Many apps have a Linux "
            "version: search Cue Store for one."),
}


def dialog_spec(path, kind, has_bottles=False, has_waydroid=False, has_java=False, has_7z=True):
    """What the dialog says and offers. Pure, so it can be tested. Returns (title, body, [(id, label, style)])."""
    name = os.path.basename(path.rstrip("/"))
    if kind == "windows":
        t, b = TEXT["windows"]
        btns = [("wine", "Run Windows app", "suggested")]
        if has_bottles:
            btns.append(("bottles", "Open with Bottles", ""))
        btns.append(("cancel", "Cancel", ""))
    elif kind == "apk":
        t, b = TEXT["apk" if has_waydroid else "apk-missing"]
        btns = [("waydroid", "Install", "suggested")] if has_waydroid else \
            [("android", "Install Android support", "suggested")]
        btns.append(("cancel", "Cancel", ""))
    elif kind == "aab":
        t, b = TEXT["aab"]
        btns = []
        if has_java:
            b += "\n\nAdvanced: convert it to an .apk with Google's bundletool (signed with a local test key)."
            btns.append(("convert", "Convert to .apk (advanced)", ""))
        btns.append(("cancel", "OK", "suggested"))
    elif kind == "mac":
        t, b = TEXT["mac"]
        btns = [("store", "Search Cue Store for a version", "suggested")]
        if has_7z and can_extract(path):
            btns.append(("extract", "Extract files", ""))
        btns.append(("cancel", "Close", ""))
    else:
        return ("Can't open this file", "Yathin OS doesn't know how to open %s." % name, [("cancel", "Close", "")])
    return t, b.format(name=name), btns


def main(argv):
    dry = "--dry" in argv
    files = [a for a in argv if not a.startswith("--")]
    if not files:
        print(__doc__)
        return 2
    path = files[0]
    if path.startswith("file://"):
        from urllib.parse import unquote, urlparse
        path = unquote(urlparse(path).path)
    kind = kind_of(path)
    if not dry and kind in ("apk", "aab", "mac"):       # .exe/.msi are scanned by yathin-wine
        import shield_scan
        if not shield_scan.precheck(path):
            return 1
    has_bottles = bottles_installed() if kind == "windows" and not dry else os.environ.get("YATHINOS_FAKE_BOTTLES") == "1"
    if kind == "windows" and not has_bottles and not dry:
        run_wine(path)            # no choice to make: straight to Wine, as before
        return 0
    has_way = waydroid_ready() if not dry else os.environ.get("YATHINOS_FAKE_WAYDROID") == "1"
    has_java = bool(java()) if not dry else os.environ.get("YATHINOS_FAKE_JAVA") == "1"
    spec = dialog_spec(path, kind, has_bottles, has_way, has_java, bool(seven_zip()))

    import gi
    gi.require_version("Gtk", "4.0")
    gi.require_version("Adw", "1")
    from gi.repository import Adw, Gio, GLib, Gtk

    icon = {"windows": "yathin-wine", "apk": "waydroid", "aab": "waydroid", "mac": "dialog-information"}.get(
        kind, "dialog-question")

    class App(Adw.Application):
        def do_activate(self):
            Adw.Application.do_activate(self)
            title, body, btns = spec
            w = Adw.ApplicationWindow(application=self, title=title, default_width=520, resizable=False)
            self.win = w
            v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14, margin_top=28, margin_bottom=22,
                        margin_start=28, margin_end=28)
            img = Gtk.Image(icon_name=icon, pixel_size=72)
            v.append(img)
            tl = Gtk.Label(label=title, wrap=True, justify=Gtk.Justification.CENTER)
            tl.add_css_class("title-2")
            v.append(tl)
            self.body = Gtk.Label(label=body, wrap=True, justify=Gtk.Justification.CENTER, max_width_chars=52)
            v.append(self.body)
            self.status = Gtk.Label(label="", wrap=True, justify=Gtk.Justification.CENTER)
            self.status.add_css_class("dim-label")
            v.append(self.status)
            self.spin = Gtk.Spinner(visible=False)
            v.append(self.spin)
            self.btnbox = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8, margin_top=6)
            for bid, lab, style in btns:
                b = Gtk.Button(label=lab, css_classes=["pill"] + (["suggested-action"] if style else []))
                b.connect("clicked", lambda _b, i=bid: self.act(i))
                self.btnbox.append(b)
            v.append(self.btnbox)
            hb = Adw.HeaderBar(css_classes=["flat"])
            hb.set_title_widget(Gtk.Label(label=""))
            outer = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
            outer.append(hb)
            outer.append(v)
            w.set_content(outer)
            w.present()

        def working(self, text):
            self.status.set_label(text)
            self.spin.set_visible(True)
            self.spin.start()
            self.btnbox.set_sensitive(False)

        def finished(self, ok, text, open_path=None):
            self.spin.stop()
            self.spin.set_visible(False)
            self.status.set_label(("\u2714 " if ok else "\u2716 ") + text)
            while self.btnbox.get_first_child():
                self.btnbox.remove(self.btnbox.get_first_child())
            if open_path:
                b = Gtk.Button(label="Show files", css_classes=["pill", "suggested-action"])
                b.connect("clicked", lambda *_: (Gio.AppInfo.launch_default_for_uri(
                    Gio.File.new_for_path(open_path).get_uri(), None), self.quit()))
                self.btnbox.append(b)
            c = Gtk.Button(label="Close", css_classes=["pill"])
            c.connect("clicked", lambda *_: self.quit())
            self.btnbox.append(c)
            self.btnbox.set_sensitive(True)

        def bg(self, work):
            log = lambda s: GLib.idle_add(self.status.set_label, s)  # noqa: E731

            def run():
                try:
                    res = work(log)
                except Exception as e:  # noqa: BLE001
                    res = (False, str(e), None)
                GLib.idle_add(lambda: (self.finished(*res), False)[1])
            threading.Thread(target=run, daemon=True).start()

        def act(self, bid):
            if dry and bid != "cancel":
                return
            if bid == "cancel":
                self.quit()
            elif bid == "wine":
                self.quit()
                subprocess.Popen(["yathin-wine", path], start_new_session=True)
            elif bid == "bottles":
                run_bottles(path)
                self.quit()
            elif bid == "android":
                open_store(["--install", "waydroid"])
                self.quit()
            elif bid == "store":
                open_store(["--search", store_query(path)])
                self.quit()
            elif bid == "waydroid":
                self.working("Getting Android ready\u2026")
                self.bg(lambda log: waydroid_install(path, log) + (None,))
            elif bid == "extract":
                self.working("Extracting\u2026")
                self.bg(lambda log: (lambda r: (r[0], ("Extracted to " + os.path.basename(r[1])) if r[0] else r[1],
                                                r[1] if r[0] else None))(extract(path)))
            elif bid == "convert":
                self.working("Converting\u2026")

                def conv(log):
                    ok, res = aab_to_apk(path, log)
                    return (ok, ("Made " + os.path.basename(res) + ". Double-click it to install.") if ok else res,
                            os.path.dirname(res) if ok else None)
                self.bg(conv)

    return App(application_id="org.yathinos.OpenForeign", flags=Gio.ApplicationFlags.NON_UNIQUE).run([sys.argv[0]])


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
