"""Yathin Settings > Updates: "Check for updates" for Debian's own packages and for a newer Yathin OS.

Debian updates run through pkexec /usr/lib/yathinos/update-root with a live progress bar; a newer
Yathin OS (GitHub release tagged yathinos-*) shows "Yathin OS X is available" with a Download button.
Logic lives in updates_core (unit-tested). GTK4 + libadwaita 1.2.

Test hooks: YATHINOS_UPDATES_MOCK=<json file> replaces the network and the root helper:
  {"online": true, "releases": [...GitHub JSON...], "check": ["line", ...], "install": ["line", ...],
   "check_rc": 0, "install_rc": 0, "delay": 0.05}
YATHINOS_UPDATES_AUTOCHECK=1 starts a check when the page opens.
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import json
import os
import subprocess
import sys
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import updates_core as uc  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, GLib, Gtk, Pango  # noqa: E402


def _esc(t):
    return GLib.markup_escape_text(t or "")


def _mock():
    p = os.environ.get("YATHINOS_UPDATES_MOCK")
    if not p:
        return None
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def _open_url(url):
    try:
        subprocess.Popen(["xdg-open", url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError:
        pass


class UpdatesPage(Gtk.ScrolledWindow):
    def __init__(self, toast=None, open_wifi=None):
        super().__init__(hscrollbar_policy=Gtk.PolicyType.NEVER, vexpand=True)
        self.toast = toast or (lambda *_: None)
        self.open_wifi = open_wifi
        self.mock = _mock()
        self.busy = False
        self.pending = 0
        page = Adw.PreferencesPage()
        self.set_child(page)

        g0 = Adw.PreferencesGroup()
        hero = Gtk.Box(spacing=18, css_classes=["yos-hero"], margin_bottom=6)
        hero.append(Gtk.Image(icon_name="yathin-os", pixel_size=64))
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4, valign=Gtk.Align.CENTER)
        v.append(Gtk.Label(label="Updates", xalign=0, css_classes=["yos-hero-title"]))
        self.hero_text = Gtk.Label(xalign=0, wrap=True, css_classes=["dim-label"],
                                   label="Yathin OS %s · Debian 12 (bookworm)" % uc.current_version())
        v.append(self.hero_text)
        hero.append(v)
        g0.add(hero)
        self.check_btn = Gtk.Button(label="Check for updates", halign=Gtk.Align.START, margin_top=6,
                                    css_classes=["suggested-action", "yos-pill"])
        self.check_btn.connect("clicked", lambda *_: self.check())
        g0.add(self.check_btn)
        page.add(g0)

        # offline notice
        self.offline = Adw.PreferencesGroup(visible=False)
        r = Adw.ActionRow(title="You're offline",
                          subtitle=_esc("Connect to Wi-Fi or a cable, then check again."))
        r.add_prefix(Gtk.Image(icon_name="network-offline-symbolic"))
        if self.open_wifi:
            b = Gtk.Button(label="Wi-Fi settings", valign=Gtk.Align.CENTER, css_classes=["yos-pill"])
            b.connect("clicked", lambda *_: self.open_wifi())
            r.add_suffix(b)
        self.offline.add(r)
        page.add(self.offline)

        # a newer Yathin OS
        og = Adw.PreferencesGroup(title="Yathin OS")
        self.os_row = Adw.ActionRow(title="Yathin OS %s" % _esc(uc.current_version()),
                                    subtitle=_esc("Click Check for updates to see if a new version is out"))
        self.os_icon = Gtk.Image(icon_name="emblem-default-symbolic", visible=False)
        self.os_row.add_prefix(self.os_icon)
        self.dl_btn = Gtk.Button(label="Download", valign=Gtk.Align.CENTER, visible=False,
                                 css_classes=["suggested-action", "yos-pill"])
        self.dl_btn.connect("clicked", lambda *_: _open_url(self.dl_url))
        self.dl_url = uc.RELEASES_PAGE
        self.os_row.add_suffix(self.dl_btn)
        og.add(self.os_row)
        page.add(og)

        # Debian packages
        dg = Adw.PreferencesGroup(title="Apps and system (Debian)",
                                  description="Bug and security fixes from Debian. Installing asks for your password")
        self.apt_row = Adw.ActionRow(title="Debian updates", subtitle=_esc("Not checked yet"))
        self.install_btn = Gtk.Button(label="Install", valign=Gtk.Align.CENTER, visible=False,
                                      css_classes=["suggested-action", "yos-pill"])
        self.install_btn.connect("clicked", lambda *_: self.install())
        self.apt_row.add_suffix(self.install_btn)
        dg.add(self.apt_row)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6, margin_top=10, visible=False)
        self.bar = Gtk.ProgressBar(show_text=True)
        self.step = Gtk.Label(xalign=0, wrap=True, css_classes=["dim-label"], ellipsize=Pango.EllipsizeMode.END)
        box.append(self.bar)
        box.append(self.step)
        self.prog = box
        dg.add(box)
        self.err = Gtk.Label(xalign=0, wrap=True, visible=False, margin_top=8, css_classes=["error"])
        dg.add(self.err)
        page.add(dg)
        ng = Adw.PreferencesGroup()
        ng.add(Gtk.Label(xalign=0, wrap=True, css_classes=["dim-label"],
                         label="Security fixes also install automatically in the background when "
                               "\"Automatic security updates\" is on in Yathin Shield."))
        page.add(ng)
        if os.environ.get("YATHINOS_UPDATES_AUTOCHECK"):
            GLib.timeout_add(300, lambda: (self.check(), False)[1])

    # ------------------------------------------------------------ helpers
    def _set_busy(self, on):
        self.busy = on
        self.check_btn.set_sensitive(not on)
        self.install_btn.set_sensitive(not on)
        self.check_btn.set_label("Checking…" if on and self.pending else "Check for updates")

    def _online(self):
        if self.mock is not None:
            return bool(self.mock.get("online", True))
        return uc.online()

    def _opener(self):
        if self.mock is None:
            return None
        rel = self.mock.get("releases")

        def op(_req, _timeout):
            if not self.mock.get("online", True) or rel is None:
                raise uc.Offline("mock offline")
            return json.dumps(rel)
        return op

    # ------------------------------------------------------------ check
    def check(self):
        if self.busy:
            return
        self.err.set_visible(False)
        self.offline.set_visible(False)
        self.pending = 2
        self._set_busy(True)
        self.os_row.set_subtitle(_esc("Checking…"))
        self.apt_row.set_subtitle(_esc("Checking…"))
        self.install_btn.set_visible(False)

        def work():
            if not self._online():
                GLib.idle_add(self._offline)
                return
            threading.Thread(target=lambda: GLib.idle_add(self._os_done, uc.check_os(self._opener())),
                             daemon=True).start()
            self._run_helper("check")
        threading.Thread(target=work, daemon=True).start()

    def _offline(self):
        self.pending = 0
        self._set_busy(False)
        self.offline.set_visible(True)
        self.os_row.set_subtitle(_esc("Couldn't check: no internet connection"))
        self.apt_row.set_subtitle(_esc("Couldn't check: no internet connection"))
        self.toast("You're offline")

    def _os_done(self, res):
        self.pending -= 1
        st = res["state"]
        self.dl_url = res.get("url") or uc.RELEASES_PAGE
        self.os_icon.set_visible(st in ("newer", "current"))
        if st == "newer":
            self.os_row.set_title(_esc(res["message"]))
            self.os_row.set_subtitle(_esc("You have %s. Download the new ISO and install it from a USB stick"
                                          % res["installed"]))
            self.os_icon.set_from_icon_name("software-update-available-symbolic")
            self.dl_btn.set_visible(True)
        elif st == "current":
            self.os_row.set_title(_esc("Yathin OS %s" % res["installed"]))
            self.os_row.set_subtitle(_esc("You have the newest version"))
            self.os_icon.set_from_icon_name("emblem-default-symbolic")
            self.dl_btn.set_visible(False)
        elif st == "offline":
            self.os_row.set_subtitle(_esc("Couldn't check: no internet connection"))
            self.offline.set_visible(True)
        else:
            self.os_row.set_subtitle(_esc(res["message"]))
        if self.pending <= 0 and not self.prog.get_visible():
            self._set_busy(False)
        return False

    # ------------------------------------------------------------ apt
    def install(self):
        if self.busy:
            return
        if not self._online():
            self._offline()
            return
        self.err.set_visible(False)
        self.pending = 1
        self._set_busy(True)
        self.install_btn.set_label("Installing…")
        threading.Thread(target=self._run_helper, args=("install",), daemon=True).start()

    def _lines(self, mode):
        """Yields (line) from the helper (or the mock), then returns rc via self._rc."""
        if self.mock is not None:
            for ln in self.mock.get(mode, []):
                time.sleep(float(self.mock.get("delay", 0.05)))
                yield ln
            self._rc = int(self.mock.get(mode + "_rc", 0))
            return
        try:
            p = subprocess.Popen(uc.helper_cmd(mode), stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                 text=True, bufsize=1)
        except OSError as e:
            yield "E: %s" % e
            self._rc = 127
            return
        for ln in p.stdout:
            yield ln
        self._rc = p.wait()

    def _run_helper(self, mode):
        GLib.idle_add(self._prog_start, mode)
        out, count = [], None
        self._rc = 0
        for ln in self._lines(mode):
            out.append(ln)
            st = uc.parse_status(ln)
            if st is None:
                continue
            if st[0] == "count":
                count = int(st[2]) if st[2].isdigit() else None
            GLib.idle_add(self._prog, mode, st)
        GLib.idle_add(self._apt_done, mode, self._rc, "".join(out), count)

    def _prog_start(self, mode):
        self.prog.set_visible(True)
        self.bar.set_fraction(0)
        self.bar.set_text("Checking Debian's servers…" if mode == "check" else "Starting…")
        self.step.set_label("")
        return False

    def _prog(self, mode, st):
        kind, pct, text = st
        if kind == "stage":
            self.bar.set_text("Getting the list of updates…" if text == "update" else "Installing updates…")
        elif kind in ("download", "install") and pct is not None:
            # check: the whole bar is the download of package lists; install: 0-40% download, 40-100% install
            if mode == "install" and kind == "download":
                frac = 0.4 * pct / 100
            elif mode == "install":
                frac = 0.4 + 0.6 * pct / 100
            else:
                frac = pct / 100
            self.bar.set_fraction(max(self.bar.get_fraction(), min(1.0, frac)))
            self.bar.set_text("%d%%" % round(self.bar.get_fraction() * 100))
            self.step.set_label(text)
        elif kind == "error":
            self.step.set_label(text)
        return False

    def _apt_done(self, mode, rc, out, count):
        self.pending = max(0, self.pending - 1)
        self.prog.set_visible(False)
        self.install_btn.set_label("Install")
        failed = rc != 0 or "FAILED:" in out
        lock = "Could not get lock" in out or "Unable to lock" in out
        if failed or (lock and count is None):
            msg = uc.friendly_error(out, rc)
            self.err.set_label(msg)
            self.err.set_visible(True)
            self.apt_row.set_subtitle(_esc("Not finished"))
            self.install_btn.set_visible(mode == "install")
        elif count:
            self.apt_row.set_title("%d update%s available" % (count, "" if count == 1 else "s"))
            self.apt_row.set_subtitle(_esc("Installs in the background; you can keep working"))
            self.install_btn.set_label("Install %d" % count)
            self.install_btn.set_visible(True)
        else:
            self.apt_row.set_title("Debian updates")
            self.apt_row.set_subtitle(_esc("Everything is up to date" if mode == "check"
                                           else "Updates installed. Everything is up to date"))
            self.install_btn.set_visible(False)
            if mode == "install":
                self.toast("Updates installed")
        if "signing-key" not in self.err.get_label() and ("NO_PUBKEY" in out or "is not signed" in out) \
                and not failed:
            self.err.set_label("One update source was skipped because of a signing-key problem. "
                               "Debian updates still work.")
            self.err.set_visible(True)
        if self.pending <= 0:
            self._set_busy(False)
        return False
