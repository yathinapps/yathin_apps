#!/usr/bin/env python3
"""Yathin OS Power: Shut down, Restart, Sleep, Sign out and Lock as big buttons (dock, app grid,
Ctrl+Alt+Delete). GNOME keeps these in the top-right system menu, where people don't find them.

  yathin-power                 the dialog
  yathin-power ACTION          poweroff | reboot | suspend | logout | lock, no dialog (tests, scripts)

Everything goes through logind (systemctl / loginctl) or gnome-session, the same path as GNOME's own menu,
so the live USB shuts down exactly as before. No password for the person at the laptop (logind's polkit
defaults + /etc/polkit-1/rules.d/50-yathinos-power.rules). Shut down and Restart ask once to confirm.
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import subprocess
import sys

# id, label, icon, command, confirm
ACTIONS = [
    ("poweroff", "Shut down", "system-shutdown-symbolic", ["systemctl", "poweroff"], True),
    ("reboot", "Restart", "system-reboot-symbolic", ["systemctl", "reboot"], True),
    ("suspend", "Sleep", "weather-clear-night-symbolic", ["systemctl", "suspend"], False),
    ("logout", "Sign out", "system-log-out-symbolic", ["gnome-session-quit", "--logout", "--no-prompt"], False),
    ("lock", "Lock", "system-lock-screen-symbolic", ["loginctl", "lock-session"], False),
]
BY_ID = {a[0]: a for a in ACTIONS}


def command(action_id):
    return list(BY_ID[action_id][3])


def needs_confirm(action_id):
    return BY_ID[action_id][4]


def is_live(cmdline_path="/proc/cmdline"):
    try:
        with open(cmdline_path) as f:
            return "boot=live" in f.read().split()
    except OSError:
        return False


def confirm_text(action_id, live=False):
    """(heading, body, button) for the short confirm."""
    if action_id == "poweroff":
        body = "Open apps will close."
        if live:
            body += " Nothing on the live USB is saved. Remove the USB stick when the laptop is off."
        return "Shut down now?", body, "Shut down"
    body = "Open apps will close."
    if live:
        body += " Nothing on the live USB is saved."
    return "Restart now?", body, "Restart"


def run(action_id):
    return subprocess.Popen(command(action_id), start_new_session=True)


def gui():
    import gi
    gi.require_version("Gtk", "4.0")
    gi.require_version("Adw", "1")
    from gi.repository import Adw, Gtk

    app = Adw.Application(application_id="org.yathinos.Power")
    live = is_live()

    def activate(a):
        if a.get_active_window():
            a.get_active_window().present()
            return
        win = Adw.ApplicationWindow(application=a, title="Power", resizable=False, default_width=460)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=18, margin_top=24, margin_bottom=24,
                      margin_start=24, margin_end=24)
        box.append(Gtk.Label(label="Power", css_classes=["title-1"]))
        grid = Gtk.Grid(column_spacing=12, row_spacing=12, column_homogeneous=True, halign=Gtk.Align.CENTER)

        def chosen(_b, aid):
            if not needs_confirm(aid):
                run(aid)
                a.quit()
                return
            head, body, ok = confirm_text(aid, live)
            d = Adw.MessageDialog(transient_for=win, heading=head, body=body)
            d.add_response("cancel", "Cancel")
            d.add_response("ok", ok)
            d.set_response_appearance("ok", Adw.ResponseAppearance.DESTRUCTIVE)
            d.set_default_response("cancel")

            def resp(_d, r):
                if r == "ok":
                    run(aid)
                    a.quit()
            d.connect("response", resp)
            d.present()

        for i, (aid, label, icon, _c, _f) in enumerate(ACTIONS):
            b = Gtk.Button(css_classes=["pill"] + (["destructive-action"] if aid == "poweroff" else []))
            inner = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6, margin_top=10, margin_bottom=10)
            inner.append(Gtk.Image(icon_name=icon, pixel_size=40))
            inner.append(Gtk.Label(label=label, css_classes=["title-4"]))
            b.set_child(inner)
            b.set_size_request(120, 110)
            b.connect("clicked", chosen, aid)
            grid.attach(b, i % 3, i // 3, 1, 1)
        box.append(grid)
        cancel = Gtk.Button(label="Cancel", halign=Gtk.Align.CENTER)
        cancel.connect("clicked", lambda *_: a.quit())
        box.append(cancel)
        win.set_content(box)
        ctl = Gtk.EventControllerKey()
        ctl.connect("key-pressed", lambda _c, kv, _k, _s: (a.quit(), True)[1] if kv == 0xff1b else False)
        win.add_controller(ctl)
        win.present()

    app.connect("activate", activate)
    return app.run([])


def main(argv):
    if len(argv) == 2 and argv[1] in BY_ID:
        return run(argv[1]).wait()
    if len(argv) > 1:
        print(__doc__)
        return 2
    return gui()


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    sys.exit(main(sys.argv))
