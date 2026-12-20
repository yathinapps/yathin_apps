#!/usr/bin/env python3
"""Drivers: finds the graphics card, Wi-Fi chip, printers and Apple T2 Macs, and installs the
recommended Debian drivers in one click (pkexec /usr/lib/yathinos/drivers-root, allowlisted packages).

GTK4 + libadwaita 1.2. Test hook: YATHINOS_DRIVERS_MOCK=<json> with lspci, lsusb, hwinfo, t2, installed.
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import json
import os
import subprocess
import sys
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import drivers_detect as dd  # noqa: E402
import updates_core as uc  # noqa: E402  (APT status-line parsing + friendly errors)

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gio, GLib, Gtk  # noqa: E402

HELPER = "/usr/lib/yathinos/drivers-root"
KINDS = [("graphics", "Graphics", "video-display-symbolic"),
         ("wifi", "Wi-Fi and Bluetooth", "network-wireless-symbolic"),
         ("printer", "Printers", "printer-symbolic"),
         ("mac", "Mac", "computer-apple-symbolic")]
CSS = """
.drv-hero { border-radius: 28px; padding: 22px; background: alpha(@accent_bg_color, 0.12); }
.drv-title { font-size: 20pt; font-weight: 700; }
.drv-pill { border-radius: 999px; padding: 8px 18px; }
.drv-ok { color: #2e8b3e; font-weight: 600; }
"""


def _esc(t):
    return GLib.markup_escape_text(t or "")


def _mock():
    p = os.environ.get("YATHINOS_DRIVERS_MOCK")
    if not p:
        return None
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def scan(mock):
    if mock is None:
        return dd.scan()
    items = dd.detect(mock.get("lspci", ""), mock.get("lsusb", ""), mock.get("hwinfo", ""),
                      mock.get("t2", False), mock.get("mac_t2_installer", True))
    have = set(mock.get("installed", []))
    for it in items:
        it["missing"] = [p for p in it["packages"] if p not in have]
    return items


class DriversWindow(Adw.ApplicationWindow):
    def __init__(self, app):
        super().__init__(application=app, title="Drivers")
        self.set_default_size(820, 700)
        self.mock = _mock()
        self.busy = False
        self.toasts = Adw.ToastOverlay()
        root = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        hb = Adw.HeaderBar(title_widget=Adw.WindowTitle(title="Drivers", subtitle="Yathin OS"))
        rb = Gtk.Button(icon_name="view-refresh-symbolic", tooltip_text="Scan again")
        rb.connect("clicked", lambda *_: self.rescan())
        hb.pack_end(rb)
        root.append(hb)
        self.page = Adw.PreferencesPage()
        root.append(self.page)
        self.toasts.set_child(root)
        self.set_content(self.toasts)

        g0 = Adw.PreferencesGroup()
        hero = Gtk.Box(spacing=18, css_classes=["drv-hero"])
        hero.append(Gtk.Image(icon_name="yathin-drivers", pixel_size=64))
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4, valign=Gtk.Align.CENTER, hexpand=True)
        self.h_title = Gtk.Label(label="Looking at your hardware…", xalign=0, css_classes=["drv-title"])
        self.h_text = Gtk.Label(label="Graphics, Wi-Fi, printers and Mac chips", xalign=0, wrap=True,
                                css_classes=["dim-label"])
        v.append(self.h_title)
        v.append(self.h_text)
        hero.append(v)
        self.all_btn = Gtk.Button(label="Install all", valign=Gtk.Align.CENTER, visible=False,
                                  css_classes=["suggested-action", "drv-pill"])
        self.all_btn.connect("clicked", lambda *_: self.install(self.all_missing()))
        hero.append(self.all_btn)
        g0.add(hero)
        pb = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6, margin_top=12, visible=False)
        self.bar = Gtk.ProgressBar(show_text=True)
        self.step = Gtk.Label(xalign=0, wrap=True, css_classes=["dim-label"])
        pb.append(self.bar)
        pb.append(self.step)
        self.prog = pb
        g0.add(pb)
        self.page.add(g0)
        self.groups = []
        foot = Adw.PreferencesGroup()
        foot.add(Gtk.Label(xalign=0, wrap=True, css_classes=["dim-label"],
                           label="Drivers come from Debian. Some (NVIDIA, Broadcom) are non-free: Drivers turns on "
                                 "Debian's non-free and non-free-firmware sections when they are needed. "
                                 "Installing asks for your password."))
        self.foot = foot
        self.page.add(foot)
        self.rescan()

    def toast(self, text):
        self.toasts.add_toast(Adw.Toast(title=_esc(text), timeout=3))

    def all_missing(self):
        out = []
        for it in self.items:
            for p in it.get("missing", []):
                if p not in out:
                    out.append(p)
        return out

    # ------------------------------------------------------------ scan
    def rescan(self):
        if self.busy:
            return

        def work():
            items = scan(self.mock)
            GLib.idle_add(self.show_items, items)
        threading.Thread(target=work, daemon=True).start()

    def show_items(self, items):
        self.items = items
        for g in self.groups:
            self.page.remove(g)
        self.groups = []
        self.page.remove(self.foot)
        for kind, title, icon in KINDS:
            its = [i for i in items if i["kind"] == kind]
            if not its and kind in ("mac",):
                continue
            g = Adw.PreferencesGroup(title=title)
            if not its:
                r = Adw.ActionRow(title=_esc("Nothing found" if kind != "printer" else "No printer plugged in"),
                                  subtitle=_esc("Plug in a USB printer and press Scan again; network printers "
                                                "show up in Settings > Printers" if kind == "printer" else ""))
                r.add_prefix(Gtk.Image(icon_name=icon))
                g.add(r)
            for it in its:
                g.add(self.item_row(it, icon))
            self.page.add(g)
            self.groups.append(g)
        self.page.add(self.foot)
        miss = self.all_missing()
        specials = [i for i in items if i.get("special")]
        if miss or specials:
            self.h_title.set_label("Drivers recommended")
            self.h_text.set_label("%d recommended package%s for this laptop"
                                  % (len(miss), "" if len(miss) == 1 else "s") +
                                  (" · Mac T2 support available" if specials else ""))
        else:
            self.h_title.set_label("All set")
            self.h_text.set_label("Everything this laptop needs is installed")
        self.all_btn.set_visible(len(miss) > 1)
        return False

    def item_row(self, it, icon):
        title = ("%s %s" % (it["vendor"], it["name"])).strip() if it["vendor"] and \
            not it["name"].lower().startswith(it["vendor"].lower()) else it["name"]
        sub = it["note"]
        if it["packages"]:
            sub += "\nPackages: " + ", ".join(it["packages"])
        r = Adw.ActionRow(title=_esc(title), subtitle=_esc(sub))
        r.set_subtitle_lines(3)
        r.add_prefix(Gtk.Image(icon_name=icon, pixel_size=24))
        if it.get("special") == "mac-t2":
            b = Gtk.Button(label="Install Mac T2 support", valign=Gtk.Align.CENTER,
                           css_classes=["suggested-action", "drv-pill"])
            b.connect("clicked", lambda *_: self.run_helper(["mac-t2"], "Mac T2 support"))
            r.add_suffix(b)
        elif it.get("missing"):
            b = Gtk.Button(label="Install", valign=Gtk.Align.CENTER, css_classes=["suggested-action", "drv-pill"])
            b.connect("clicked", lambda *_, p=list(it["missing"]): self.install(p))
            r.add_suffix(b)
        elif it["packages"]:
            r.add_suffix(Gtk.Label(label="Installed", css_classes=["drv-ok"], valign=Gtk.Align.CENTER))
        else:
            r.add_suffix(Gtk.Label(label="Built in", css_classes=["dim-label"], valign=Gtk.Align.CENTER))
        return r

    # ------------------------------------------------------------ install
    def install(self, pkgs):
        if pkgs:
            self.run_helper(["install"] + list(pkgs), ", ".join(pkgs))

    def run_helper(self, args, what):
        if self.busy:
            return
        if self.mock is None and not uc.online():
            self.toast("You're offline. Connect to the internet to install drivers")
            return
        self.busy = True
        self.prog.set_visible(True)
        self.bar.set_fraction(0)
        self.bar.set_text("Installing %s…" % what)
        self.all_btn.set_sensitive(False)

        def work():
            out, rc = [], 0
            if self.mock is not None:
                for ln in self.mock.get("install_lines", []):
                    time.sleep(0.05)
                    out.append(ln)
                    GLib.idle_add(self.progress, ln)
                rc = self.mock.get("install_rc", 0)
                if rc == 0:
                    self.mock.setdefault("installed", []).extend(args[1:])
            else:
                try:
                    p = subprocess.Popen(["pkexec", HELPER] + args, stdout=subprocess.PIPE,
                                         stderr=subprocess.STDOUT, text=True, bufsize=1)
                    for ln in p.stdout:
                        out.append(ln)
                        GLib.idle_add(self.progress, ln)
                    rc = p.wait()
                except OSError as e:
                    out.append("E: %s" % e)
                    rc = 127
            GLib.idle_add(self.done, rc, "".join(out), what)
        threading.Thread(target=work, daemon=True).start()

    def progress(self, ln):
        st = uc.parse_status(ln)
        if st and st[0] in ("download", "install") and st[1] is not None:
            frac = (0.4 * st[1] / 100) if st[0] == "download" else (0.4 + 0.6 * st[1] / 100)
            self.bar.set_fraction(max(self.bar.get_fraction(), frac))
            self.step.set_label(st[2])
        elif ln.startswith(("Enabled ", "E: ")):
            self.step.set_label(ln.strip())
        return False

    def done(self, rc, out, what):
        self.busy = False
        self.prog.set_visible(False)
        self.all_btn.set_sensitive(True)
        if rc == 0:
            self.toast("Installed %s. Restart the laptop if the driver asks for it" % what)
        else:
            self.toast(uc.friendly_error(out, rc))
        self.rescan()
        return False


class App(Adw.Application):
    def __init__(self):
        super().__init__(application_id="org.yathinos.Drivers", flags=Gio.ApplicationFlags.FLAGS_NONE)

    def do_startup(self):
        Adw.Application.do_startup(self)
        css = Gtk.CssProvider()
        try:
            css.load_from_data(CSS, -1)
        except TypeError:
            css.load_from_data(CSS.encode())
        from gi.repository import Gdk
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css,
                                                  Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)

    def do_activate(self):
        (self.props.active_window or DriversWindow(self)).present()


if __name__ == "__main__":
    sys.exit(App().run(sys.argv[:1]))
