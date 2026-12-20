"""Yathin Settings → Hardware: Mac model, Apple T2 status, keyboard/touchpad drivers, "Install Mac T2 support".

Also the one-time first-boot notice for T2 Macs (t2_notice_main, run by /usr/lib/yathinos/t2-notice).
GTK4 + libadwaita 1.2. Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import subprocess
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hwinfo  # noqa: E402
import macfw  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, GLib, Gtk  # noqa: E402

INSTALLER = "/usr/lib/yathinos/mac-t2-install"
NOTICE_STAMP = os.path.join(os.environ.get("XDG_CONFIG_HOME", os.path.expanduser("~/.config")),
                            "yathinos", "t2-notice-shown")


def _esc(t):
    return GLib.markup_escape_text(t or "")


def _row(title, subtitle=""):
    r = Adw.ActionRow(title=_esc(title))
    if subtitle:
        r.set_subtitle(_esc(subtitle))
    return r


def _status_icon(ok):
    return Gtk.Image(icon_name="emblem-ok-symbolic" if ok else "dialog-warning-symbolic",
                     css_classes=["success" if ok else "warning"])


class HardwarePage(Adw.PreferencesPage):
    def __init__(self, toast=None):
        super().__init__()
        self.toast = toast or (lambda _t: None)
        self.groups = []
        self.build()

    def build(self):
        for g in self.groups:
            self.remove(g)
        self.groups = []
        mac = hwinfo.is_mac()
        t2 = hwinfo.t2_present()
        need = hwinfo.t2_needs_driver()

        top = Adw.PreferencesGroup()
        hero = Gtk.Box(spacing=18, css_classes=["yos-hero", "yos-hero-warn" if need else "yos-hero-ok"],
                       margin_bottom=6)
        hero.append(Gtk.Image(icon_name="input-keyboard-symbolic", pixel_size=64))
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4, valign=Gtk.Align.CENTER)
        title = "Keyboard and trackpad need the T2 driver" if need else "Keyboard and trackpad"
        text = (hwinfo.T2_NOTICE + "." if need else
                "Built-in keyboards and touchpads are supported on Intel and AMD laptops and Intel Macs. "
                "If yours doesn't respond, restart and pick \"Yathin OS (safe input mode)\" in the boot menu.")
        v.append(Gtk.Label(label=title, xalign=0, wrap=True, css_classes=["yos-hero-title"]))
        v.append(Gtk.Label(label=text, xalign=0, wrap=True, css_classes=["dim-label"]))
        hero.append(v)
        top.add(hero)
        self._add(top)

        g = Adw.PreferencesGroup(title="This computer")
        if mac:
            g.add(_row("Mac model", hwinfo.mac_model_name() or "Mac (model not reported)"))
            r = _row("Apple T2 chip", ("Yes — driver loaded" if hwinfo.t2_driver_ok() else "Yes — driver not loaded")
                     if t2 else "No (this Mac doesn't need the T2 driver)")
            if t2:
                r.add_suffix(_status_icon(hwinfo.t2_driver_ok()))
            g.add(r)
        else:
            vendor = hwinfo.dmi("sys_vendor") or "Unknown maker"
            prod = hwinfo.dmi("product_name")
            g.add(_row("Model", (vendor + " " + prod).strip()))
            g.add(_row("Apple T2 chip", "No (not a Mac)"))
        self._add(g)

        if t2:
            tg = Adw.PreferencesGroup(title="Mac T2 support",
                                      description=("You're running the Mac kernel (Yathin OS (Mac with T2 chip)): "
                                                   "keyboard, trackpad, Touch Bar, audio and camera drivers are "
                                                   "built in." if hwinfo.t2_kernel() else
                                                   "Best: restart and pick \"Yathin OS (Mac with T2 chip)\" in the "
                                                   "boot menu. Or build the free t2linux driver for this kernel "
                                                   "(needs the internet and your password, about 2 minutes)."))
            self.t2_row = _row("Install Mac T2 support",
                               "Keyboard, trackpad, Touch Bar and audio" if need else
                               "Already working — reinstall only if something stopped working")
            self.t2_btn = Gtk.Button(label="Install" if need else "Reinstall", valign=Gtk.Align.CENTER,
                                     css_classes=(["suggested-action", "yos-pill"] if need else ["yos-pill"]))
            self.t2_btn.connect("clicked", self.on_install)
            self.t2_row.add_suffix(self.t2_btn)
            tg.add(self.t2_row)
            self.fw_row = _row(macfw.LABEL, ("Wi-Fi is working" if hwinfo.wifi_present() else macfw.HINT))
            self.fw_btn = Gtk.Button(label="Get firmware", valign=Gtk.Align.CENTER,
                                     css_classes=(["suggested-action", "yos-pill"] if hwinfo.mac_wifi_needs_firmware()
                                                  else ["yos-pill"]))
            self.fw_btn.connect("clicked", self.on_firmware)
            self.fw_row.add_suffix(self.fw_btn)
            tg.add(self.fw_row)
            wr = _row("Wi-Fi and Bluetooth guide", "t2linux's guide, if the button above doesn't work")
            lb = Gtk.Button(label="Open guide", valign=Gtk.Align.CENTER, css_classes=["yos-pill"])
            lb.connect("clicked", lambda *_: subprocess.Popen(["xdg-open", hwinfo.T2_GUIDE]))
            wr.add_suffix(lb)
            tg.add(wr)
            self._add(tg)

        dg = Adw.PreferencesGroup(title="Keyboard and touchpad drivers")
        for what, drv, ok in hwinfo.input_summary():
            r = _row(what, drv + (" · loaded" if ok else " · not loaded"))
            r.add_suffix(_status_icon(ok) if ok else Gtk.Label(label="—", css_classes=["dim-label"]))
            dg.add(r)
        sg = _row("Scrolling", "Natural (content follows your fingers), like macOS" if hwinfo.natural_scroll_default()
                  else "Classic. Change it in GNOME Settings → Mouse & Touchpad")
        dg.add(sg)
        self._add(dg)

    def _add(self, g):
        self.add(g)
        self.groups.append(g)

    def on_firmware(self, *_):
        self.fw_btn.set_sensitive(False)
        self.fw_row.set_subtitle(_esc("Starting…"))

        def event(kind, val):
            if kind in ("status", "error") and val:
                self.fw_row.set_subtitle(_esc(val))
            elif kind == "progress":
                self.fw_btn.set_label("%d%%" % val)

        def finish(ok, msg):
            self.fw_btn.set_label("Get firmware")
            self.fw_btn.set_sensitive(True)
            self.fw_row.set_subtitle(_esc(msg + (". " + macfw.LIVE_NOTE if ok else "")))
            self.toast("Wi-Fi firmware installed" if ok else "Wi-Fi firmware: " + msg)
        macfw.run(event, finish, idle=lambda f, *a: GLib.idle_add(lambda: (f(*a), False)[1]))

    def on_install(self, *_):
        self.t2_btn.set_sensitive(False)
        self.t2_row.set_subtitle(_esc("Installing… this takes a couple of minutes"))

        def work():
            try:
                p = subprocess.run(["pkexec", INSTALLER], capture_output=True, text=True, timeout=1800)
                ok, out = p.returncode == 0, (p.stdout + p.stderr).strip()
            except Exception as e:  # noqa: BLE001
                ok, out = False, str(e)
            GLib.idle_add(done, ok, out)

        def done(ok, out):
            last = out.splitlines()[-1] if out else ""
            if ok:
                self.toast("Mac T2 support installed. Your keyboard and trackpad should work now")
            else:
                self.toast("Couldn't install Mac T2 support. %s" % (last or "Password needed"))
            self.build()
            return False
        threading.Thread(target=work, daemon=True).start()


def should_show_notice():
    return hwinfo.t2_needs_driver() and not os.path.exists(NOTICE_STAMP)


def mark_notice_shown():
    os.makedirs(os.path.dirname(NOTICE_STAMP), exist_ok=True)
    with open(NOTICE_STAMP, "w") as f:
        f.write("shown\n")


def t2_notice_main(argv=None):
    """First login on a T2 Mac whose built-in keyboard isn't working yet: one notice, once."""
    argv = argv or sys.argv
    if "--force" not in argv and not should_show_notice():
        return 0
    app = Adw.Application(application_id="org.yathinos.T2Notice")

    def activate(a):
        win = Gtk.ApplicationWindow(application=a)       # invisible parent for the dialog
        d = Adw.MessageDialog(heading="Your Mac's built-in keyboard needs the T2 driver",
                              body="Restart and pick \"Yathin OS (Mac with T2 chip)\" in the boot menu (it is "
                                   "picked automatically on Macs). Or use a USB keyboard and run Settings → "
                                   "Hardware → Install Mac T2 support (needs the internet, about 2 minutes).",
                              transient_for=win, modal=True)
        d.add_response("later", "Later")
        d.add_response("open", "Open Hardware settings")
        d.set_response_appearance("open", Adw.ResponseAppearance.SUGGESTED)
        d.set_default_response("open")

        def resp(_d, r):
            if "--force" not in argv:
                mark_notice_shown()
            if r == "open":
                subprocess.Popen(["yathin-settings", "--page", "hardware"])
            a.quit()
        d.connect("response", resp)
        d.present()
    app.connect("activate", activate)
    return app.run([])
