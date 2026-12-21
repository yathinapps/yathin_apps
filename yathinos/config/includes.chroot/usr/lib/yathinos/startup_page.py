"""Yathin Settings > Startup: the system that starts by default (Yathin OS / Windows / the one used last), how
long the boot menu waits, and "Restart into Windows" once. Logic in startup_core.py; root work through
pkexec startup-root (polkit org.yathinos.startup, your password).
GTK4 + libadwaita 1.2. Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import subprocess
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import startup_core as sc  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, GLib, Gtk  # noqa: E402


def _esc(t):
    return GLib.markup_escape_text(t or "")


def timeout_label(t):
    return "Don't show it (hold Shift or press Esc to see it)" if t == 0 else "%d seconds" % t


class StartupPage(Gtk.ScrolledWindow):
    def __init__(self, toast=None):
        super().__init__(hscrollbar_policy=Gtk.PolicyType.NEVER, vexpand=True)
        self.toast = toast or (lambda *_: None)
        self._guard = False
        self.st = None
        page = Adw.PreferencesPage()
        self.set_child(page)

        self.note = Gtk.Label(xalign=0, wrap=True, css_classes=["dim-label"], margin_bottom=6, visible=False)
        ng = Adw.PreferencesGroup()
        ng.add(self.note)
        page.add(ng)

        g = Adw.PreferencesGroup(title="Start this system",
                                 description="Which system starts when you turn the laptop on. The boot menu "
                                             "still lets you pick another one each time.")
        self.checks = {}
        first = None
        for mode in sc.MODES:
            sub = {"yathin": "Yathin OS starts unless you pick something else in the menu",
                   "windows": "Windows starts unless you pick Yathin OS in the menu",
                   "last": "Whatever you picked in the menu last time"}[mode]
            r = Adw.ActionRow(title=_esc(sc.MODE_LABELS[mode]), subtitle=_esc(sub), activatable=True)
            ck = Gtk.CheckButton(valign=Gtk.Align.CENTER)
            if first is None:
                first = ck
            else:
                ck.set_group(first)
            r.add_prefix(ck)
            r.set_activatable_widget(ck)
            g.add(r)
            self.checks[mode] = (r, ck)
        page.add(g)

        tg = Adw.PreferencesGroup(title="Boot menu")
        self.tmodel = Gtk.StringList()
        for t in sc.TIMEOUTS:
            self.tmodel.append(timeout_label(t))
        self.trow = Adw.ComboRow(title="Show the menu for", model=self.tmodel)
        tg.add(self.trow)
        self.apply_btn = Gtk.Button(label="Save", css_classes=["suggested-action"], halign=Gtk.Align.END,
                                    margin_top=12)
        self.apply_btn.connect("clicked", self.on_apply)
        tg.add(self.apply_btn)
        page.add(tg)

        og = Adw.PreferencesGroup(title="Just this once")
        self.once_row = Adw.ActionRow(title="Restart into Windows",
                                      subtitle=_esc("Starts Windows one time; the next start is back to normal"))
        self.once_btn = Gtk.Button(label="Restart", valign=Gtk.Align.CENTER)
        self.once_btn.connect("clicked", self.on_once)
        self.once_row.add_suffix(self.once_btn)
        og.add(self.once_row)
        page.add(og)
        GLib.idle_add(self.refresh)

    def refresh(self):
        def work():
            try:
                st = sc.load()
            except Exception as e:  # noqa: BLE001 - shown to the person, never a crash
                st = {"error": str(e)}
            GLib.idle_add(self._show, st)
        threading.Thread(target=work, daemon=True).start()
        return False

    def _show(self, st):
        self.st = st
        self._guard = True
        if "error" in st:
            self._note("Couldn't read the boot menu: %s" % st["error"])
            self._enable(False)
            self._guard = False
            return False
        wins = st.get("windows", [])
        if st.get("live"):
            self._note("This is the live USB. Install Yathin OS to choose how the laptop starts.")
            self._enable(False)
        elif not st.get("has_grub"):
            self._note("No boot menu found (/boot/grub/grub.cfg).")
            self._enable(False)
        else:
            self._enable(True)
            if not wins:
                self._note("Windows isn't in the boot menu. If Windows is on this laptop, Save runs a new "
                           "search for it.")
            else:
                self.note.set_visible(False)
        self.checks[st.get("mode", "yathin")][1].set_active(True)
        t = st.get("timeout", sc.DEFAULT_TIMEOUT)
        self.trow.set_selected(sc.TIMEOUTS.index(t) if t in sc.TIMEOUTS else sc.TIMEOUTS.index(sc.DEFAULT_TIMEOUT))
        once = bool(wins) and st.get("once_ok", True) and not st.get("live")
        self.once_btn.set_sensitive(once)
        if wins and not st.get("once_ok", True):
            self.once_row.set_subtitle(_esc(st.get("once_why", "")))
        elif wins:
            self.once_row.set_subtitle(_esc("Starts %s one time; the next start is back to normal"
                                            % wins[0]["title"]))
        self._guard = False
        return False

    def _note(self, text):
        self.note.set_label(text)
        self.note.set_visible(True)

    def _enable(self, on):
        for r, _ck in self.checks.values():
            r.set_sensitive(on)
        self.trow.set_sensitive(on)
        self.apply_btn.set_sensitive(on)
        self.once_btn.set_sensitive(on)

    def mode(self):
        for m, (_r, ck) in self.checks.items():
            if ck.get_active():
                return m
        return "yathin"

    def _run(self, argv, done):
        def work():
            try:
                p = subprocess.run(argv, capture_output=True, text=True, timeout=600)
                out = (p.stdout or "") + (p.stderr or "")
                GLib.idle_add(done, p.returncode, out)
            except (OSError, subprocess.SubprocessError) as e:
                GLib.idle_add(done, 1, str(e))
        threading.Thread(target=work, daemon=True).start()

    @staticmethod
    def _last_error(out):
        lines = [ln for ln in (out or "").splitlines() if ln.startswith("E: ")]
        return lines[-1][3:] if lines else ""

    def on_apply(self, *_):
        mode = self.mode()
        t = sc.TIMEOUTS[self.trow.get_selected()] if self.trow.get_selected() < len(sc.TIMEOUTS) else 5
        self.apply_btn.set_sensitive(False)
        self.apply_btn.set_label("Saving…")

        def done(rc, out):
            self.apply_btn.set_label("Save")
            self.apply_btn.set_sensitive(True)
            if rc == 0:
                self.toast("Startup: %s, menu %s" % (sc.MODE_LABELS[mode], timeout_label(t).split(" (")[0].lower()))
            elif rc in (126, 127):
                self.toast("Not changed (no password given)")
            else:
                self.toast("Not changed. %s" % self._last_error(out))
            self.refresh()
            return False
        self._run(sc.set_command(mode, t), done)

    def on_once(self, *_):
        wins = (self.st or {}).get("windows", [])
        if not wins:
            return
        d = Adw.MessageDialog(transient_for=self.get_root(), heading="Restart into Windows?",
                              body="Save your work first. The laptop restarts now and starts Windows once; "
                                   "the next time it starts as usual.")
        d.add_response("cancel", "Cancel")
        d.add_response("restart", "Restart")
        d.set_response_appearance("restart", Adw.ResponseAppearance.SUGGESTED)
        d.set_default_response("cancel")

        def resp(_d, r):
            if r != "restart":
                return

            def done(rc, out):
                if rc not in (0, -15) and "DONE" not in (out or ""):
                    self.toast("Couldn't restart into Windows. %s" % self._last_error(out))
                return False
            self._run(sc.once_command(), done)
        d.connect("response", resp)
        d.present()
