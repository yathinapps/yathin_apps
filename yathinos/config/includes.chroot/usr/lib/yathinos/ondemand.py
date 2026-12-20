#!/usr/bin/env python3
"""Install on click for Yathin OS: big optional apps show up as normal tiles (app grid, Cue Store); the first
click installs them ("Installing <name>…" with progress), then opens them. Keeps the ISO small.

  yathin-get ID [-- ARGS...]    open ID (installing it first if needed), passing ARGS (e.g. files) to it
  yathin-get --list             the catalog, with installed yes/no

Root work goes through the Cue Store helper's fixed allowlist (pkexec cuestore-helper apt-install ID).
Without internet it says so plainly ("Connect to the internet to finish setting up …") instead of failing.
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import shutil
import socket
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

HELPER = "/usr/lib/yathinos/cuestore/cuestore-helper"
LO = "/usr/lib/libreoffice/program/"

# id -> name, what it is, size note, installed-check paths (all must exist), launch argv (files appended)
CATALOG = {
    "yathin-write": {"name": "Yathin Write", "what": "documents", "size": "about 150 MB",
                     "check": [LO + "swriter"], "launch": ["libreoffice", "--writer"], "files": True},
    "yathin-sheets": {"name": "Yathin Sheets", "what": "spreadsheets", "size": "about 140 MB",
                      "check": [LO + "scalc"], "launch": ["libreoffice", "--calc"], "files": True},
    "yathin-slides": {"name": "Yathin Slides", "what": "presentations", "size": "about 120 MB",
                      "check": [LO + "simpress"], "launch": ["libreoffice", "--impress"], "files": True},
    "clamav": {"name": "Yathin Shield virus scan", "what": "ClamAV virus scanning", "size": "about 250 MB",
               "check": ["/usr/bin/clamscan", "/var/lib/clamav/main.cvd"], "launch": [], "files": False},
    "wine32": {"name": "Windows app support (32-bit)", "what": "32-bit Windows installers and apps",
               "size": "about 400 MB", "check": ["/usr/lib/i386-linux-gnu/wine"], "launch": [], "files": False},
    "facecursor": {"name": "Face Cursor", "what": "move the pointer with your head", "size": "about 310 MB",
                   "check": ["/opt/yathinos/venv/.yathin-ready"], "launch": ["yathin-face-cursor"],
                   "files": False},
}


def installed(app_id, exists=os.path.exists):
    c = CATALOG.get(app_id)
    return bool(c) and all(exists(p) for p in c["check"])


def launch_argv(app_id, args=()):
    c = CATALOG[app_id]
    if not c["launch"]:
        return []
    return list(c["launch"]) + (list(args) if c["files"] else [])


def online(hosts=(("deb.debian.org", 80), ("1.1.1.1", 53)), timeout=3.0):
    for h, p in hosts:
        try:
            with socket.create_connection((h, p), timeout=timeout):
                return True
        except OSError:
            continue
    return False


def offline_message(app_id):
    return "Connect to the internet to finish setting up %s" % CATALOG[app_id]["name"]


def helper_argv(app_id):
    return ["pkexec", HELPER, "apt-install", app_id]


def parse(line):
    """Cue Store helper lines -> (kind, value)."""
    line = (line or "").strip()
    head, _, rest = line.partition(" ")
    if head == "PROGRESS":
        try:
            return "progress", max(0, min(100, int(rest)))
        except ValueError:
            return None
    if head in ("DONE", "ERROR", "STATUS"):
        return head.lower(), rest
    return ("status", line) if line else None


# ------------------------------------------------------------------ GTK window
def gui(app_id, args, ask_first=False):
    import threading

    import gi
    gi.require_version("Gtk", "4.0")
    gi.require_version("Adw", "1")
    from gi.repository import Adw, GLib, Gtk

    c = CATALOG[app_id]
    app = Adw.Application(application_id="org.yathinos.Get." + app_id.replace("-", "_"))
    res = {"rc": 1}

    def activate(a):
        win = Adw.ApplicationWindow(application=a, title="Installing %s" % c["name"], default_width=440,
                                    resizable=False)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14, margin_top=24, margin_bottom=24,
                      margin_start=24, margin_end=24)
        title = Gtk.Label(label="Installing %s…" % c["name"], xalign=0, css_classes=["title-2"], wrap=True)
        sub = Gtk.Label(label="%s · %s, one time" % (c["what"].capitalize(), c["size"]), xalign=0, wrap=True,
                        css_classes=["dim-label"])
        bar = Gtk.ProgressBar(show_text=False)
        status = Gtk.Label(label="Starting…", xalign=0, wrap=True, css_classes=["caption", "dim-label"])
        btn = Gtk.Button(label="Cancel", halign=Gtk.Align.END)
        btn.connect("clicked", lambda *_: a.quit())
        for w in (title, sub, bar, status, btn):
            box.append(w)
        win.set_content(box)

        def fail(text, heading="Couldn't install %s" % c["name"]):
            d = Adw.MessageDialog(transient_for=win, heading=heading, body=text)
            d.add_response("ok", "OK")
            d.connect("response", lambda *_: a.quit())
            d.present()

        def done(ok, msg):
            if ok:
                argv = launch_argv(app_id, args)
                if argv:
                    subprocess.Popen(argv, start_new_session=True)
                res["rc"] = 0
                a.quit()
            elif not online():
                fail(offline_message(app_id) + ". Use Wi-Fi, Ethernet or USB tethering from your phone, "
                     "then open it again.", "No internet connection")
            else:
                fail(msg or "Something went wrong. Try again in a minute.")

        def work():
            ok, last, err = False, "", ""
            try:
                p = subprocess.Popen(helper_argv(app_id), stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                     text=True, bufsize=1)
                for raw in p.stdout:
                    ev = parse(raw)
                    if not ev:
                        continue
                    k, v = ev
                    if k == "progress":
                        GLib.idle_add(bar.set_fraction, v / 100.0)
                    elif k == "status" and v:
                        last = v
                        GLib.idle_add(status.set_label, v[:120])
                    elif k == "error":
                        err = v
                    elif k == "done":
                        ok = True
                ok = ok and p.wait() == 0 and installed(app_id)
            except Exception as e:  # noqa: BLE001
                err = str(e)
            GLib.idle_add(lambda: (done(ok, err or last), False)[1])

        def start():
            if not online():
                win.present()
                fail(offline_message(app_id) + ". Use Wi-Fi, Ethernet or USB tethering from your phone, "
                     "then open it again.", "No internet connection")
                return
            win.present()
            threading.Thread(target=work, daemon=True).start()

        if ask_first:
            title.set_label("Install %s to open this file?" % c["name"])
            sub.set_label("%s is installed the first time you use it (%s)." % (c["name"], c["size"]))
            bar.set_visible(False)
            status.set_visible(False)
            btn.set_label("Not now")
            go = Gtk.Button(label="Install", css_classes=["suggested-action"])
            row = Gtk.Box(spacing=8, halign=Gtk.Align.END)
            box.remove(btn)
            row.append(btn)
            row.append(go)
            box.append(row)

            def install(*_):
                go.set_visible(False)
                btn.set_label("Cancel")
                title.set_label("Installing %s…" % c["name"])
                sub.set_label("%s · %s, one time" % (c["what"].capitalize(), c["size"]))
                bar.set_visible(True)
                status.set_visible(True)
                start()
            go.connect("clicked", install)
            win.present()
        else:
            start()
    app.connect("activate", activate)
    app.run([])
    return res["rc"]


def main(argv):
    if "--list" in argv:
        for k in CATALOG:
            print("%-14s %-32s %s" % (k, CATALOG[k]["name"], "installed" if installed(k) else "install on click"))
        return 0
    args = argv[1:]
    extra = []
    if "--" in args:
        i = args.index("--")
        args, extra = args[:i], args[i + 1:]
    if not args or args[0] not in CATALOG:
        print(__doc__)
        return 2
    app_id = args[0]
    files = extra + args[1:]
    if installed(app_id):
        argv2 = launch_argv(app_id, files)
        if argv2:
            os.execvp(argv2[0], argv2)
        return 0
    if shutil.which("pkexec") is None:
        print("pkexec is missing")
        return 1
    return gui(app_id, files, ask_first=bool(files) and CATALOG[app_id]["files"])


if __name__ == "__main__":
    sys.exit(main(sys.argv))
