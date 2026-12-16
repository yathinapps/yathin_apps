#!/usr/bin/env python3
"""Welcome to Yathin OS: first-login app (GTK4 + libadwaita 1.2).

  yathin-welcome            open it
  yathin-welcome --first-run  open only if it hasn't been closed with "don't show again"
"""
import os
import subprocess
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk  # noqa: E402

DONE = os.path.join(yc.CONFIG_DIR, "welcome-done")

CSS = """
.wl-bg { background: linear-gradient(135deg, #efe7ff 0%, #fde7ee 55%, #e3f1ff 100%); }
.wl-title { font-size: 30pt; font-weight: 800; color: #1d1b20; }
.wl-sub { font-size: 13pt; color: #49454f; }
.wl-tile { border-radius: 28px; padding: 18px; background: rgba(255,255,255,0.82); color: #1d1b20;
           box-shadow: 0 1px 3px rgba(0,0,0,0.10); }
.wl-tile:hover { background: #ffffff; }
.wl-tile-title { font-size: 13pt; font-weight: 700; }
.wl-tile-sub { color: #625b71; }
.wl-done { border-radius: 999px; padding: 10px 28px; background: #6750a4; color: white; font-weight: 700; }
.wl-foot { color: #625b71; }
"""


class Welcome(Adw.ApplicationWindow):
    def __init__(self, app):
        super().__init__(application=app, title="Welcome to Yathin OS")
        self.set_default_size(980, 720)
        self.toasts = Adw.ToastOverlay()
        outer = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, css_classes=["wl-bg"])
        hb = Adw.HeaderBar(css_classes=["flat"])
        hb.set_title_widget(Gtk.Label(label=""))
        outer.append(hb)
        scroll = Gtk.ScrolledWindow(vexpand=True, hscrollbar_policy=Gtk.PolicyType.NEVER)
        clamp = Adw.Clamp(maximum_size=860)
        body = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10, margin_start=28, margin_end=28,
                       margin_bottom=28)
        body.append(Gtk.Image(icon_name="yathin-os", pixel_size=96, margin_top=4))
        body.append(Gtk.Label(label="Welcome to Yathin OS", css_classes=["wl-title"]))
        body.append(Gtk.Label(label="Your laptop, Android-style. Built by Yathin Pedamallu · Part of Yathin Looops",
                              css_classes=["wl-sub"], wrap=True, justify=Gtk.Justification.CENTER, margin_bottom=16))
        grid = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, max_children_per_line=3, min_children_per_line=2,
                           column_spacing=16, row_spacing=16, homogeneous=True)
        chrome_sub = "Installed. Open it" if yc.chrome_installed() else "Chromium is ready now; add Chrome in one tap"
        self.chrome_tile = self.tile("yathin-get-chrome", "Get Google Chrome", chrome_sub, self.on_chrome)
        for t in (self.chrome_tile,
                  self.tile("yathin-ai", "Open Yathin AI", "Chat, learn and create with Yathin AI",
                            lambda *_: yc.spawn(["yathin-ai"])),
                  self.tile("yathin-magic-cursor", "Turn on Magic Cursor",
                            "Super+Shift+M, then draw a box around anything", self.on_magic),
                  self.tile("yathin-face-cursor", "Turn on Face Cursor",
                            "Move the pointer with your head. Super+Esc stops it", self.on_face),
                  self.tile("yathin-game-center", "Game Center", "13 free games from Yathin Looops",
                            lambda *_: yc.open_url(yc.GAMES_URL)),
                  self.tile("yathin-settings", "Yathin Settings", "Shortcuts, styles, speed and more",
                            lambda *_: yc.spawn(["yathin-settings"]))):
            grid.append(t)
        body.append(grid)
        foot = Gtk.Box(spacing=12, halign=Gtk.Align.CENTER, margin_top=22)
        self.again = Gtk.CheckButton(label="Show this when I log in", active=not os.path.exists(DONE))
        foot.append(self.again)
        done = Gtk.Button(label="Let's go", css_classes=["wl-done"])
        done.connect("clicked", lambda *_: self.close())
        foot.append(done)
        body.append(foot)
        body.append(Gtk.Label(label="Free and open source · based on Debian 12", css_classes=["wl-foot"], margin_top=8))
        clamp.set_child(body)
        scroll.set_child(clamp)
        outer.append(scroll)
        self.toasts.set_child(outer)
        self.set_content(self.toasts)
        self.connect("close-request", self.on_close)

    def tile(self, icon, title, sub, cb):
        b = Gtk.Button(css_classes=["wl-tile", "flat"])
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8, halign=Gtk.Align.START)
        v.append(Gtk.Image(icon_name=icon, pixel_size=56, halign=Gtk.Align.START))
        v.append(Gtk.Label(label=title, xalign=0, css_classes=["wl-tile-title"]))
        lab = Gtk.Label(label=sub, xalign=0, wrap=True, css_classes=["wl-tile-sub"], max_width_chars=26)
        v.append(lab)
        b.set_child(v)
        b.sub_label = lab
        b.connect("clicked", cb)
        return b

    def toast(self, t):
        self.toasts.add_toast(Adw.Toast(title=t, timeout=3))

    def on_magic(self, *_):
        s = yc.update_setting("magic_enabled", True)
        yc.apply_shortcuts(s)
        self.toast("Magic Cursor is on: press Super+Shift+M")

    def on_face(self, *_):
        yc.update_setting("face_enabled", True)
        yc.spawn(["yathin-face-cursor", "--start"])
        self.toast("Face Cursor is starting. Press Super+Esc to stop")

    def on_chrome(self, *_):
        if yc.chrome_installed():
            yc.spawn(["google-chrome-stable"])
            return
        self.chrome_tile.set_sensitive(False)
        self.chrome_tile.sub_label.set_label("Installing Google Chrome… (asks for your password)")

        def work():
            rc = subprocess.call(["yathin-get-chrome", "--no-launch"])
            GLib.idle_add(done, rc)

        def done(rc):
            self.chrome_tile.set_sensitive(True)
            if rc == 0 and yc.chrome_installed():
                self.chrome_tile.sub_label.set_label("Installed. It's now your default browser")
                self.toast("Google Chrome is installed")
            else:
                self.chrome_tile.sub_label.set_label("Didn't finish. Check your internet and try again")
            return False
        threading.Thread(target=work, daemon=True).start()

    def on_close(self, *_):
        os.makedirs(yc.CONFIG_DIR, exist_ok=True)
        if self.again.get_active():
            if os.path.exists(DONE):
                os.remove(DONE)
        else:
            open(DONE, "w").close()
        return False


class App(Adw.Application):
    def __init__(self):
        super().__init__(application_id="org.yathinos.Welcome", flags=Gio.ApplicationFlags.FLAGS_NONE)

    def do_startup(self):
        Adw.Application.do_startup(self)
        css = Gtk.CssProvider()
        try:
            css.load_from_data(CSS, -1)
        except TypeError:
            css.load_from_data(CSS.encode())
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css,
                                                  Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.FORCE_LIGHT)

    def do_activate(self):
        (self.props.active_window or Welcome(self)).present()


def main(argv):
    if "--first-run" in argv:
        yc.apply_shortcuts()               # make sure the saved shortcuts are in GNOME
        if os.path.exists(DONE):
            return 0
    return App().run([argv[0]])


if __name__ == "__main__":
    sys.exit(main(sys.argv))
