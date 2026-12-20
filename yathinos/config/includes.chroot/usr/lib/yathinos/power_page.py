"""Yathin Settings > Battery & Power: Power Saver / Balanced / Performance (power-profiles-daemon).
GTK4 + libadwaita 1.2. Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import power_core as pc  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, GLib, Gtk  # noqa: E402


def _esc(t):
    return GLib.markup_escape_text(t or "")


class PowerPage(Gtk.ScrolledWindow):
    def __init__(self, toast=None):
        super().__init__(hscrollbar_policy=Gtk.PolicyType.NEVER, vexpand=True)
        self.toast = toast or (lambda *_: None)
        self._guard = False
        page = Adw.PreferencesPage()
        self.set_child(page)
        g = Adw.PreferencesGroup(title="Power mode",
                                 description="Also in Quick Settings (the menu at the top right)")
        self.checks = {}
        first = None
        for pid, title, sub, icon in pc.PROFILES:
            r = Adw.ActionRow(title=_esc(title), subtitle=_esc(sub), activatable=True)
            r.add_prefix(Gtk.Image(icon_name=icon, pixel_size=24))
            ck = Gtk.CheckButton(valign=Gtk.Align.CENTER)
            if first is None:
                first = ck
            else:
                ck.set_group(first)
            ck.connect("toggled", self.on_toggle, pid)
            r.add_suffix(ck)
            r.set_activatable_widget(ck)
            g.add(r)
            self.checks[pid] = (r, ck)
        page.add(g)
        self.note = Gtk.Label(xalign=0, wrap=True, css_classes=["dim-label"], margin_top=8, visible=False)
        g.add(self.note)
        GLib.idle_add(self.refresh)

    def refresh(self):
        def work():
            st = pc.state()
            GLib.idle_add(self._show, st)
        threading.Thread(target=work, daemon=True).start()
        return False

    def _show(self, st):
        self._guard = True
        for pid, (r, ck) in self.checks.items():
            r.set_sensitive(st["ok"] and pid in st["available"])
            ck.set_active(pid == st["active"])
            if st["ok"] and pid not in st["available"]:
                r.set_subtitle(_esc("Not supported on this laptop"))
        self._guard = False
        self.note.set_visible(not st["ok"])
        self.note.set_label(st["message"])
        return False

    def on_toggle(self, ck, pid):
        if self._guard or not ck.get_active():
            return

        def work():
            ok, msg = pc.set_profile(pid)
            GLib.idle_add(done, ok, msg)

        def done(ok, msg):
            if ok:
                self.toast("Power mode: %s" % dict((p[0], p[1]) for p in pc.PROFILES)[pid])
            else:
                self.toast("Not changed. %s" % (msg.splitlines()[-1] if msg else ""))
                self.refresh()
            return False
        threading.Thread(target=work, daemon=True).start()
