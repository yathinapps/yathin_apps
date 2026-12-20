#!/usr/bin/env python3
"""Wi-Fi & Internet for Yathin OS (GTK4 + libadwaita 1.2).

The same WifiPanel is used in three places:
  * Yathin Settings > Wi-Fi & Internet
  * the taskbar Wi-Fi popup:  yathin-wifi           (a small window)
  * the first-run tour step "Connect to the internet"
All network work goes through nmwifi (nmcli) on a worker thread so the window never freezes.
"""
import os
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import hwinfo  # noqa: E402
import macfw  # noqa: E402
import nmwifi  # noqa: E402
import yathinos_common as yc  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk  # noqa: E402

CSS = """
.yw-hero { border-radius: 28px; padding: 20px; background: alpha(@accent_bg_color, 0.12); }
.yw-ok { background: alpha(#2e8b3e, 0.14); }
.yw-warn { background: alpha(#e66100, 0.14); }
.yw-title { font-size: 18pt; font-weight: 700; }
.yw-pill { border-radius: 999px; padding: 8px 20px; }
"""
_css_done = False


def ensure_css():
    global _css_done
    if _css_done or Gdk.Display.get_default() is None:
        return
    p = Gtk.CssProvider()
    try:
        p.load_from_data(CSS, -1)
    except TypeError:
        p.load_from_data(CSS.encode())
    Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), p,
                                              Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
    _css_done = True


def esc(t):
    return GLib.markup_escape_text(t) if t else ""


def bg(work, done):
    """Runs work() on a thread, then done(result) on the GTK main loop."""
    def t():
        try:
            r = work()
        except Exception as e:  # keep the UI alive whatever nmcli does
            r = e
        GLib.idle_add(lambda: (done(r), False)[1])
    threading.Thread(target=t, daemon=True).start()


class WifiPanel(Adw.PreferencesPage):
    """Wi-Fi on/off, nearby networks (signal bars + lock), connect with a password dialog,
    connected/failed status, Disconnect, Forget, and Ethernet status."""

    def __init__(self, toast=None, compact=False):
        super().__init__()
        ensure_css()
        self._toast = toast
        self.compact = compact
        self.busy = False
        self.connecting = None
        self.last_result = None          # (ok, message) of the last connect attempt
        self.net_rows = []
        self.saved = {}

        g0 = Adw.PreferencesGroup()
        self.hero = Gtk.Box(spacing=16, css_classes=["yw-hero"])
        self.hero_icon = Gtk.Image(icon_name="network-wireless-symbolic", pixel_size=48 if compact else 56)
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4, valign=Gtk.Align.CENTER, hexpand=True)
        self.hero_title = Gtk.Label(label="Checking the connection…", xalign=0, wrap=True, css_classes=["yw-title"])
        self.hero_text = Gtk.Label(label="", xalign=0, wrap=True, css_classes=["dim-label"])
        v.append(self.hero_title)
        v.append(self.hero_text)
        self.disc_btn = Gtk.Button(label="Disconnect", valign=Gtk.Align.CENTER, visible=False,
                                   css_classes=["yw-pill"])
        self.disc_btn.connect("clicked", lambda *_: self.on_disconnect())
        self.hero.append(self.hero_icon)
        self.hero.append(v)
        self.hero.append(self.disc_btn)
        g0.add(self.hero)
        self.add(g0)

        g1 = Adw.PreferencesGroup()
        self.wifi_row = Adw.ActionRow(title="Wi-Fi", subtitle=esc("Turn Wi-Fi on or off"))
        self.wifi_row.add_prefix(Gtk.Image(icon_name="network-wireless-symbolic"))
        self.wifi_sw = Gtk.Switch(valign=Gtk.Align.CENTER)
        self._sw_guard = False
        self.wifi_sw.connect("notify::active", self.on_switch)
        self.wifi_row.add_suffix(self.wifi_sw)
        self.wifi_row.set_activatable_widget(self.wifi_sw)
        g1.add(self.wifi_row)
        # T2 Macs: the Broadcom Wi-Fi needs Apple's firmware from macOS (shown only when it's missing)
        self.fw_row = Adw.ActionRow(title=esc(macfw.LABEL), subtitle=esc(macfw.HINT), visible=False)
        self.fw_row.add_prefix(Gtk.Image(icon_name="computer-apple-symbolic"))
        self.fw_btn = Gtk.Button(label="Get it", valign=Gtk.Align.CENTER, css_classes=["suggested-action", "yw-pill"])
        self.fw_btn.connect("clicked", lambda *_: self.on_mac_firmware())
        self.fw_row.add_suffix(self.fw_btn)
        self.fw_bar = Gtk.ProgressBar(visible=False, valign=Gtk.Align.CENTER, width_request=120)
        self.fw_row.add_suffix(self.fw_bar)
        g1.add(self.fw_row)
        self.fw_running = False
        self.add(g1)

        self.nets = Adw.PreferencesGroup(title="Networks nearby",
                                         description="Pick a network. Locked ones need the Wi-Fi password")
        hdr = Gtk.Box(spacing=6)
        self.spinner = Gtk.Spinner()
        self.refresh_btn = Gtk.Button(icon_name="view-refresh-symbolic", tooltip_text="Look for networks again",
                                      css_classes=["flat"], valign=Gtk.Align.CENTER)
        self.refresh_btn.connect("clicked", lambda *_: self.refresh(rescan=True))
        hdr.append(self.spinner)
        hdr.append(self.refresh_btn)
        self.nets.set_header_suffix(hdr)
        self.add(self.nets)

        self.eth = Adw.PreferencesGroup(title="Ethernet (cable)")
        self.eth_rows = []
        self.add(self.eth)

        self.connect("map", lambda *_: self.refresh(rescan=True))
        self.timer = GLib.timeout_add_seconds(20, self._tick)

    # ------------------------------------------------------------------ helpers
    def toast(self, text):
        if self._toast:
            self._toast(text)

    def window(self):
        r = self.get_root()
        return r if isinstance(r, Gtk.Window) else None

    def _tick(self):
        if self.get_mapped() and not self.busy and not self.connecting:
            self.refresh(rescan=False)
        return True

    # ------------------------------------------------------------------ Mac Wi-Fi firmware
    def on_mac_firmware(self):
        if self.fw_running:
            return
        self.fw_running = True
        self.fw_btn.set_sensitive(False)
        self.fw_bar.set_visible(True)
        self.fw_bar.set_fraction(0.02)

        def event(kind, val):
            if kind == "progress":
                self.fw_bar.set_fraction(val / 100.0)
            elif kind in ("status", "error") and val:
                self.fw_row.set_subtitle(esc(val))

        def finish(ok, msg):
            self.fw_running = False
            self.fw_btn.set_sensitive(True)
            self.fw_bar.set_visible(False)
            self.fw_row.set_subtitle(esc(msg if not ok else msg + ". " + macfw.LIVE_NOTE))
            self.toast(("Wi-Fi firmware installed" if ok else "Wi-Fi firmware: " + msg))
            GLib.timeout_add_seconds(4, lambda: (self.refresh(rescan=True), False)[1])
        macfw.run(event, finish, idle=lambda f, *a: GLib.idle_add(lambda: (f(*a), False)[1]))

    # ------------------------------------------------------------------ refresh
    def refresh(self, rescan=False):
        if self.busy:
            return
        self.busy = True
        self.spinner.start()
        self.refresh_btn.set_sensitive(False)

        def work():
            st = nmwifi.status()
            nets, err = ([], None)
            if st["wifi_on"] and st["wifi_hw"]:
                nets, err = nmwifi.scan(rescan=rescan)
            return st, nets, err, nmwifi.saved_wifi()
        bg(work, self._refreshed)

    def _refreshed(self, r):
        self.busy = False
        self.spinner.stop()
        self.refresh_btn.set_sensitive(True)
        if isinstance(r, Exception):
            self.set_hero("warn", "network-error-symbolic", "Couldn't check the network", str(r))
            return
        st, nets, err, saved = r
        self.saved = saved
        self.show_status(st)
        self._sw_guard = True
        self.wifi_sw.set_active(st["wifi_on"])
        self._sw_guard = False
        self.wifi_sw.set_sensitive(st["nmcli"] and st["wifi_hw"])
        self.fw_row.set_visible(self.fw_running or (not st["wifi_hw"] and hwinfo.mac_wifi_needs_firmware()))
        if not st["wifi_hw"]:
            self.wifi_row.set_subtitle(esc("No Wi-Fi adapter found. It may need firmware; Ethernet still works"))
        else:
            self.wifi_row.set_subtitle(esc("On" if st["wifi_on"] else "Off"))
        self.fill_networks(nets, st, err)
        self.fill_ethernet(st["ethernet"])

    def set_hero(self, kind, icon, title, text=""):
        for c in ("yw-ok", "yw-warn"):
            self.hero.remove_css_class(c)
        if kind in ("ok", "warn"):
            self.hero.add_css_class("yw-" + kind)
        self.hero_icon.set_from_icon_name(icon)
        self.hero_title.set_label(title)
        self.hero_text.set_label(text)
        self.hero_text.set_visible(bool(text))

    def show_status(self, st):
        self.current_ssid = st["ssid"]
        self.disc_btn.set_visible(bool(st["ssid"]))
        failed = self.last_result if self.last_result and not self.last_result[0] else None
        if not st["nmcli"]:
            self.set_hero("warn", "network-error-symbolic", "Network tools missing",
                          "NetworkManager isn't running on this system.")
        elif st["ssid"]:
            eth = " · Ethernet connected too" if any(e["connected"] for e in st["ethernet"]) else ""
            self.set_hero("ok", "network-wireless-signal-excellent-symbolic", "Connected to %s" % st["ssid"],
                          "You're online" + eth)
        elif any(e["connected"] for e in st["ethernet"]):
            self.set_hero("ok", "network-wired-symbolic", "Connected with a cable", "You're online through Ethernet")
        elif failed:
            self.set_hero("warn", "network-wireless-offline-symbolic", "Couldn't connect", failed[1])
        elif not st["wifi_hw"] and hwinfo.mac_wifi_needs_firmware():
            self.set_hero("warn", "network-wireless-offline-symbolic", "Your Mac's Wi-Fi needs Apple's firmware",
                          "Press \u201c%s\u201d below. It copies it from macOS on this Mac." % macfw.LABEL)
        elif not st["wifi_hw"]:
            self.set_hero("warn", "network-wireless-offline-symbolic", "No Wi-Fi adapter",
                          "Plug in an Ethernet cable or a USB Wi-Fi adapter, or use USB tethering from a phone.")
        elif not st["wifi_on"]:
            self.set_hero("warn", "network-wireless-disabled-symbolic", "Wi-Fi is off", "Turn it on to see networks.")
        else:
            self.set_hero("", "network-wireless-offline-symbolic", "Not connected", "Choose a network below.")

    def fill_networks(self, nets, st, err):
        for r in self.net_rows:
            self.nets.remove(r)
        self.net_rows = []
        if not st["wifi_hw"] or not st["wifi_on"]:
            msg = ("Turn Wi-Fi on to see networks" if st["wifi_hw"] else "No Wi-Fi adapter on this laptop")
            self._add_net_row(Adw.ActionRow(title=esc(msg)))
            return
        if err:
            self._add_net_row(Adw.ActionRow(title=esc("Couldn't look for networks"), subtitle=esc(err)))
            return
        if not nets:
            self._add_net_row(Adw.ActionRow(title=esc("No networks found yet"),
                                            subtitle=esc("Press refresh to look again")))
            return
        for n in nets[: 12 if self.compact else 40]:
            self._add_net_row(self.net_row(n))

    def _add_net_row(self, row):
        self.nets.add(row)
        self.net_rows.append(row)

    def net_row(self, n):
        saved = n["ssid"] in self.saved
        if n["in_use"]:
            sub = "Connected"
        elif self.connecting == n["ssid"]:
            sub = "Connecting…"
        else:
            sub = ("Saved · " if saved else "") + ("Secured" if n["secure"] else "Open network")
        row = Adw.ActionRow(title=esc(n["ssid"]), subtitle=esc(sub), activatable=True)
        row.add_prefix(Gtk.Image(icon_name=nmwifi.signal_icon(n["signal"]),
                                 tooltip_text="Signal %d%%" % n["signal"]))
        if n["secure"]:
            row.add_suffix(Gtk.Image(icon_name="channel-secure-symbolic", tooltip_text="Needs a password"))
        if n["in_use"]:
            row.add_suffix(Gtk.Image(icon_name="object-select-symbolic"))
        if saved:
            fb = Gtk.Button(icon_name="user-trash-symbolic", tooltip_text="Forget this network",
                            valign=Gtk.Align.CENTER, css_classes=["flat"])
            fb.connect("clicked", lambda *_: self.on_forget(n["ssid"]))
            row.add_suffix(fb)
        row.connect("activated", lambda *_: self.on_network(n))
        return row

    def fill_ethernet(self, eth):
        for r in self.eth_rows:
            self.eth.remove(r)
        self.eth_rows = []
        if not eth:
            rows = [Adw.ActionRow(title=esc("No Ethernet port"), subtitle=esc("This laptop has no network cable port"))]
        else:
            rows = []
            for e in eth:
                r = Adw.ActionRow(title=esc("Ethernet (%s)" % e["device"]), subtitle=esc(e["label"]))
                r.add_prefix(Gtk.Image(icon_name="network-wired-symbolic" if e["connected"]
                                       else "network-wired-disconnected-symbolic"))
                rows.append(r)
        for r in rows:
            self.eth.add(r)
            self.eth_rows.append(r)

    # ------------------------------------------------------------------ actions
    def on_switch(self, sw, _p):
        if self._sw_guard:
            return
        on = sw.get_active()
        sw.set_sensitive(False)

        def done(r):
            sw.set_sensitive(True)
            ok, msg = r if not isinstance(r, Exception) else (False, str(r))
            if not ok:
                self.toast("Couldn't change Wi-Fi: %s" % msg)
            else:
                self.toast("Wi-Fi on" if on else "Wi-Fi off")
            GLib.timeout_add(1500 if on else 300, lambda: (self.refresh(rescan=on), False)[1])
        bg(lambda: nmwifi.set_wifi(on), done)

    def on_network(self, n):
        if n["in_use"]:
            self.toast("Already connected to %s" % n["ssid"])
            return
        if self.connecting:
            return
        if n["ssid"] in self.saved:
            self.do_connect(n["ssid"], None, saved=True)
        elif n["secure"]:
            self.ask_password(n)
        else:
            self.do_connect(n["ssid"], None)

    def ask_password(self, n, retry_msg=None):
        d = Adw.MessageDialog(transient_for=self.window(), modal=True,
                              heading="Connect to “%s”" % n["ssid"],
                              body=retry_msg or "Type the Wi-Fi password. It's often on a sticker on the router.")
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8)
        entry = Gtk.Entry(visibility=False, input_purpose=Gtk.InputPurpose.PASSWORD, activates_default=True,
                          placeholder_text="Password")
        entry.set_icon_from_icon_name(Gtk.EntryIconPosition.SECONDARY, "view-reveal-symbolic")
        entry.set_icon_tooltip_text(Gtk.EntryIconPosition.SECONDARY, "Show or hide the password")
        show = Gtk.CheckButton(label="Show password")

        def set_vis(v):
            entry.set_visibility(v)
            entry.set_icon_from_icon_name(Gtk.EntryIconPosition.SECONDARY,
                                          "view-conceal-symbolic" if v else "view-reveal-symbolic")
            if show.get_active() != v:
                show.set_active(v)
        show.connect("toggled", lambda b: set_vis(b.get_active()))
        entry.connect("icon-press", lambda *_: set_vis(not entry.get_visibility()))
        box.append(entry)
        box.append(show)
        d.set_extra_child(box)
        d.add_response("cancel", "Cancel")
        d.add_response("connect", "Connect")
        d.set_response_appearance("connect", Adw.ResponseAppearance.SUGGESTED)
        d.set_default_response("connect")
        d.set_close_response("cancel")
        wpa = "WPA" in (n.get("security") or "").upper() or "SAE" in (n.get("security") or "").upper()
        minlen = 8 if wpa else 1

        def changed(*_):
            d.set_response_enabled("connect", len(entry.get_text()) >= minlen)
        entry.connect("changed", changed)
        changed()

        def resp(_d, r):
            if r == "connect" and len(entry.get_text()) >= minlen:
                self.do_connect(n["ssid"], entry.get_text(), net=n)
        d.connect("response", resp)
        self.pw_dialog = d          # tests and the tour peek at it
        d.present()
        entry.grab_focus()
        return d

    def do_connect(self, ssid, password, saved=False, net=None):
        self.connecting = ssid
        self.set_hero("", "network-wireless-acquiring-symbolic", "Connecting to %s…" % ssid, "")
        for r in self.net_rows:
            if hasattr(r, "get_title") and r.get_title() == esc(ssid):
                r.set_subtitle("Connecting…")

        def work():
            return nmwifi.connect_saved(ssid) if saved else nmwifi.connect(ssid, password)

        def done(r):
            self.connecting = None
            ok, msg = r if not isinstance(r, Exception) else (False, str(r))
            self.last_result = (ok, msg)
            self.toast(msg if ok else "Couldn't connect: %s" % msg)
            if not ok:
                self.set_hero("warn", "network-wireless-offline-symbolic", "Couldn't connect to %s" % ssid, msg)
                if password and net is not None and "password" in msg.lower():
                    # a wrong password leaves a half-made saved connection behind; drop it and ask again
                    bg(lambda: nmwifi.forget(ssid), lambda _r: None)
                    self.ask_password(net, retry_msg=msg)
            self.refresh(rescan=False)
        bg(work, done)

    def on_disconnect(self):
        self.disc_btn.set_sensitive(False)

        def done(r):
            self.disc_btn.set_sensitive(True)
            ok, msg = r if not isinstance(r, Exception) else (False, str(r))
            self.last_result = None
            self.toast(msg)
            self.refresh(rescan=False)
        bg(nmwifi.disconnect, done)

    def on_forget(self, ssid):
        d = Adw.MessageDialog(transient_for=self.window(), modal=True, heading="Forget “%s”?" % ssid,
                              body="Yathin OS won't join it on its own anymore, and you'll need the password "
                                   "to connect again.")
        d.add_response("cancel", "Cancel")
        d.add_response("forget", "Forget")
        d.set_response_appearance("forget", Adw.ResponseAppearance.DESTRUCTIVE)
        d.set_close_response("cancel")

        def resp(_d, r):
            if r != "forget":
                return

            def done(res):
                ok, msg = res if not isinstance(res, Exception) else (False, str(res))
                self.toast(msg)
                self.refresh(rescan=False)
            bg(lambda: nmwifi.forget(ssid), done)
        d.connect("response", resp)
        d.present()


class WifiWindow(Adw.ApplicationWindow):
    """The taskbar popup: a small Wi-Fi window."""

    def __init__(self, app):
        super().__init__(application=app, title="Wi-Fi")
        self.set_default_size(460, 680)
        self.toasts = Adw.ToastOverlay()
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        hb = Adw.HeaderBar(title_widget=Adw.WindowTitle(title="Wi-Fi & Internet", subtitle=""))
        more = Gtk.Button(icon_name="emblem-system-symbolic", tooltip_text="Open in Yathin Settings")
        more.connect("clicked", lambda *_: (yc.spawn(["yathin-settings", "--page", "wifi"]), self.close()))
        hb.pack_end(more)
        box.append(hb)
        self.panel = WifiPanel(lambda t: self.toasts.add_toast(Adw.Toast(title=esc(t), timeout=3)), compact=True)
        self.panel.set_vexpand(True)
        box.append(self.panel)
        self.toasts.set_child(box)
        self.set_content(self.toasts)
        k = Gtk.EventControllerKey()
        k.connect("key-pressed", lambda _c, kv, *_: (self.close(), True)[1] if kv == Gdk.KEY_Escape else False)
        self.add_controller(k)


class App(Adw.Application):
    def __init__(self):
        super().__init__(application_id="org.yathinos.Wifi", flags=Gio.ApplicationFlags.FLAGS_NONE)

    def do_activate(self):
        (self.props.active_window or WifiWindow(self)).present()


def main(argv):
    yc.setup_app("yathin-wifi")
    return App().run([argv[0]])


if __name__ == "__main__":
    sys.exit(main(sys.argv))
