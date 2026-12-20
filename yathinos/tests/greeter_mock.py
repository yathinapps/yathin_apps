#!/usr/bin/env python3
"""A GTK4 mock of the Yathin OS sign-in (GDM) and lock screens, for headless screenshots.

GDM/GNOME Shell can't run in a container, so this draws the same layout GNOME 43 uses (top bar with
the date and clock, accessibility and power menus; user picture and name; password field; logo at the
bottom; big clock on the lock screen) on the real shipped art from /usr/share/yathinos/login.
usage: greeter_mock.py login|lock [NAME]
"""
import datetime
import os
import sys

import gi
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, Gtk  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, "..", "config", "includes.chroot", "usr", "share", "yathinos", "login")
CSS = """
window { background: #0b1230; }
.bar { background: rgba(0,0,0,0.55); color: white; min-height: 30px; padding: 0 10px; }
.bar label { font-weight: 700; font-size: 11pt; }
.bar image { color: white; }
.name { color: white; font-size: 17pt; font-weight: 700; }
.hint { color: rgba(255,255,255,0.7); }
.pw { min-width: 300px; min-height: 40px; border-radius: 999px; background: rgba(255,255,255,0.12);
      color: white; border: 1px solid rgba(255,255,255,0.18); padding: 0 14px; }
.go { border-radius: 999px; min-width: 40px; min-height: 40px; background: rgba(255,255,255,0.14); color: white; }
.clock { color: white; font-size: 64pt; font-weight: 300; }
.date { color: white; font-size: 18pt; font-weight: 700; }
.small { color: rgba(255,255,255,0.75); font-size: 10.5pt; }
"""


def build(mode, name):
    now = datetime.datetime(2026, 12, 19, 18, 56)
    ov = Gtk.Overlay()
    bg = Gtk.Picture.new_for_filename(os.path.join(ART, "login-bg.jpg"))
    bg.set_content_fit(Gtk.ContentFit.COVER)
    ov.set_child(bg)

    bar = Gtk.CenterBox(css_classes=["bar"], valign=Gtk.Align.START)
    bar.set_center_widget(Gtk.Label(label=now.strftime("%a %b %-d  %H:%M")))
    right = Gtk.Box(spacing=14)
    for icon in ("preferences-desktop-accessibility-symbolic", "network-wireless-signal-excellent-symbolic",
                 "audio-volume-high-symbolic", "battery-good-symbolic", "system-shutdown-symbolic"):
        right.append(Gtk.Image(icon_name=icon))
    bar.set_end_widget(right)
    ov.add_overlay(bar)

    col = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14, halign=Gtk.Align.CENTER, valign=Gtk.Align.CENTER)
    if mode == "lock":
        col.set_margin_top(0)
        col.append(Gtk.Label(label=now.strftime("%H:%M"), css_classes=["clock"]))
        col.append(Gtk.Label(label=now.strftime("%A, %B %-d"), css_classes=["date"]))
        sp = Gtk.Box(margin_top=34)
        col.append(sp)
    av = Adw.Avatar(size=128 if mode == "login" else 96, text=name, show_initials=True)
    col.append(av)
    col.append(Gtk.Label(label=name, css_classes=["name"]))
    row = Gtk.Box(spacing=8, halign=Gtk.Align.CENTER)
    e = Gtk.PasswordEntry(css_classes=["pw"], show_peek_icon=True)
    e.set_property("placeholder-text", "Password")
    row.append(e)
    row.append(Gtk.Button(icon_name="go-next-symbolic", css_classes=["go"]))
    col.append(row)
    if mode == "login":
        col.append(Gtk.Label(label="Not listed?", css_classes=["hint"]))
    ov.add_overlay(col)

    logo = Gtk.Picture.new_for_filename(os.path.join(ART, "login-logo.png"))
    logo.set_can_shrink(False)
    lb = Gtk.Box(halign=Gtk.Align.CENTER, valign=Gtk.Align.END, margin_bottom=30)
    lb.append(logo)
    ov.add_overlay(lb)
    if mode == "lock":
        ov.add_overlay(Gtk.Label(label="Locked · press Super+L any time to lock", css_classes=["small"],
                                 halign=Gtk.Align.END, valign=Gtk.Align.END, margin_end=18, margin_bottom=14))
    return ov


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "login"
    name = sys.argv[2] if len(sys.argv) > 2 else "Yathin Pedamallu"
    app = Adw.Application(application_id="org.yathinos.GreeterMock", flags=Gio.ApplicationFlags.NON_UNIQUE)

    def act(a):
        Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.FORCE_DARK)
        css = Gtk.CssProvider()
        try:
            css.load_from_data(CSS, -1)
        except TypeError:
            css.load_from_data(CSS.encode())
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css, 800)
        w = Gtk.ApplicationWindow(application=a, decorated=False, default_width=1280, default_height=800)
        w.set_child(build(mode, name))
        w.present()
    app.connect("activate", act)
    app.run([sys.argv[0]])


if __name__ == "__main__":
    main()
