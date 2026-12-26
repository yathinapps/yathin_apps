#!/usr/bin/env python3
"""Yathin Settings: Wi-Fi & Internet, Personalize, Yathin Shield, Magic Cursor, Face Cursor, Yathin AI,
Kids Mode, Feedback & Help and About Yathin OS (with the opt-in anonymous usage count switch).

GTK4 + libadwaita (uses only libadwaita 1.2 APIs, the version in Debian 12).
  yathin-settings [--page wifi|personalize|easy|accounts|shield|magic|face|ai|kids|hardware|power|updates|feedback|about|account]
  yathin-settings --magic on|off|toggle      (Quick Settings toggle)
  yathin-settings --apply                    (login: push saved shortcuts + style into GNOME)
"""
import json
import os
import platform
import subprocess
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, GdkPixbuf, Gio, GLib, Gtk  # noqa: E402

import datetime_core  # noqa: E402
import desktop_icons  # noqa: E402
import scam_check  # noqa: E402
import wallanim  # noqa: E402

RUN = yc.RUNTIME_DIR
FACE_PREVIEW = os.path.join(RUN, "yathin-face-preview.jpg")
FACE_FLAG = os.path.join(RUN, "yathin-face-preview.on")
FACE_STATUS = os.path.join(RUN, "yathin-face-status.json")
FACE_PID = os.path.join(RUN, "yathin-face-cursor.pid")

CSS = """
.yos-hero { border-radius: 28px; padding: 22px; background: alpha(@accent_bg_color, 0.12); }
.yos-hero-ok { background: alpha(#2e8b3e, 0.14); }
.yos-hero-warn { background: alpha(#e66100, 0.14); }
.yos-hero-title { font-size: 20pt; font-weight: 700; }
.yos-preview { border-radius: 24px; background: #1c1b1f; }
.yos-pill { border-radius: 999px; padding: 10px 22px; }
.yos-stop { border-radius: 999px; padding: 10px 22px; background: #b3261e; color: white; }
.yos-wall { border-radius: 18px; padding: 6px; border: 3px solid transparent; background: none; }
.yos-wall-on { border-color: @accent_bg_color; }
.yos-wall { padding: 4px; }
.yos-acc { border-radius: 999px; min-width: 40px; min-height: 40px; padding: 0; color: white; }
.yos-text { border-radius: 10px; background: alpha(@view_fg_color, 0.04); }
.yos-mono { font-family: monospace; font-size: 9pt; }
.yos-sidebar { background: alpha(@window_fg_color, 0.03); }
.yos-ptr { border-radius: 16px; padding: 6px 10px; border: 3px solid transparent; }
.yos-ptr-on { border-color: @accent_bg_color; background: alpha(@accent_bg_color, 0.10); }
.yos-ptr-swatch { border-radius: 999px; min-width: 26px; min-height: 26px; border: 2px solid alpha(#000, 0.55); }
"""

PAGES = [  # name, title, icon
    ("wifi", "Wi-Fi & Internet", "network-wireless-symbolic"),
    ("personalize", "Personalize", "preferences-desktop-wallpaper-symbolic"),
    ("easy", "Pointer & Easy Access", "preferences-desktop-accessibility-symbolic"),
    ("accounts", "Accounts", "system-users-symbolic"),
    ("shield", "Yathin Shield", "yathin-shield-symbolic"),
    ("magic", "Magic Cursor", "yathin-magic-cursor-symbolic"),
    ("face", "Face Cursor", "yathin-face-cursor-symbolic"),
    ("ai", "Yathin AI", "yathin-ai-symbolic"),
    ("kids", "Kids Mode", "yathin-kids-symbolic"),
    ("hardware", "Hardware", "input-keyboard-symbolic"),
    ("power", "Battery & Power", "battery-good-symbolic"),
    ("startup", "Startup", "system-reboot-symbolic"),
    ("updates", "Updates", "software-update-available-symbolic"),
    ("feedback", "Feedback & Help", "mail-send-symbolic"),
    ("about", "About", "help-about-symbolic"),
]

FB_CATEGORIES = ["Idea", "Something I like", "Something I don't like", "Other"]
REPORT_APPS = ["Yathin AI", "Magic Cursor", "Face Cursor", "Settings", "Welcome", "Scam Guard/Shield",
               "Installer", "Other"]


def esc(t):
    return GLib.markup_escape_text(t) if t else t


def face_running():
    try:
        os.kill(int(open(FACE_PID).read().strip()), 0)
        return True
    except Exception:
        return False


def os_pretty():
    try:
        for ln in open("/etc/os-release"):
            if ln.startswith("PRETTY_NAME="):
                return ln.split("=", 1)[1].strip().strip('"')
    except Exception:
        pass
    return "Yathin OS %s" % yc.VERSION


def arow(title, subtitle=None):
    """Adw.ActionRow with escaped text (titles/subtitles are Pango markup in libadwaita 1.2)."""
    r = Adw.ActionRow(title=esc(title))
    if subtitle:
        r.set_subtitle(esc(subtitle))
    return r


def switch_row(title, subtitle, active, cb):
    row = arow(title, subtitle)
    sw = Gtk.Switch(active=active, valign=Gtk.Align.CENTER)
    sw.connect("notify::active", lambda s, _p: cb(s.get_active()))
    row.add_suffix(sw)
    row.set_activatable_widget(sw)
    return row, sw


def combo_row(title, subtitle, labels, values, current, cb):
    row = Adw.ComboRow(title=esc(title), model=Gtk.StringList.new(labels))
    if subtitle:
        row.set_subtitle(esc(subtitle))
    try:
        row.set_selected(values.index(current))
    except ValueError:
        row.set_selected(0)
    row.connect("notify::selected", lambda r, _p: cb(values[r.get_selected()]))
    return row


def scale_row(title, subtitle, lo, hi, step, value, cb, digits=1):
    row = arow(title, subtitle)
    sc = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, lo, hi, step)
    sc.set_value(value)
    sc.set_digits(digits)
    sc.set_draw_value(True)
    sc.set_size_request(220, -1)
    sc.set_valign(Gtk.Align.CENTER)
    sc.connect("value-changed", lambda s: cb(round(s.get_value(), 2)))
    row.add_suffix(sc)
    return row


def button_row(title, subtitle, label, cb, suggested=False):
    row = arow(title, subtitle)
    b = Gtk.Button(label=label, valign=Gtk.Align.CENTER,
                   css_classes=(["suggested-action", "yos-pill"] if suggested else ["yos-pill"]))
    b.connect("clicked", lambda *_: cb())
    row.add_suffix(b)
    return row, b


def text_box(title, rows=4):
    """A multi-line text field as a list row (libadwaita 1.2 groups put plain widgets after all rows,
    so the field has to be a row to stay in order)."""
    tv = Gtk.TextView(wrap_mode=Gtk.WrapMode.WORD_CHAR, top_margin=6, bottom_margin=6, left_margin=8,
                      right_margin=8, accepts_tab=False, css_classes=["yos-text"])
    sc = Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER, min_content_height=22 * rows, child=tv)
    box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6, margin_top=10, margin_bottom=10,
                  margin_start=12, margin_end=12)
    box.append(Gtk.Label(label=title, xalign=0, css_classes=["dim-label", "caption"]))
    box.append(sc)
    row = Adw.PreferencesRow(title=esc(title), activatable=False)
    row.set_child(box)
    return row, tv


def tv_text(tv):
    b = tv.get_buffer()
    return b.get_text(b.get_start_iter(), b.get_end_iter(), False)


class ShortcutDialog(Gtk.Window):
    def __init__(self, parent, title, on_done):
        super().__init__(transient_for=parent, modal=True, title=title, default_width=380, default_height=180)
        self.on_done = on_done
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12, margin_top=28, margin_bottom=28,
                      margin_start=24, margin_end=24, valign=Gtk.Align.CENTER)
        box.append(Gtk.Image(icon_name="input-keyboard-symbolic", pixel_size=48))
        box.append(Gtk.Label(label="Press the new shortcut…", css_classes=["title-3"]))
        box.append(Gtk.Label(label="Esc to cancel · Backspace to clear", css_classes=["dim-label"]))
        self.set_child(box)
        k = Gtk.EventControllerKey()
        k.connect("key-pressed", self.on_key)
        self.add_controller(k)

    def on_key(self, _c, keyval, _code, state):
        mods = state & Gtk.accelerator_get_default_mod_mask()
        if keyval in (Gdk.KEY_Shift_L, Gdk.KEY_Shift_R, Gdk.KEY_Control_L, Gdk.KEY_Control_R,
                      Gdk.KEY_Alt_L, Gdk.KEY_Alt_R, Gdk.KEY_Super_L, Gdk.KEY_Super_R, Gdk.KEY_Meta_L):
            return True
        if keyval == Gdk.KEY_Escape and not mods:
            self.close()
            return True
        if keyval == Gdk.KEY_BackSpace and not mods:
            self.on_done("")
            self.close()
            return True
        self.on_done(Gtk.accelerator_name(Gdk.keyval_to_lower(keyval), mods))
        self.close()
        return True


class AccountWindow(Adw.Window):
    def __init__(self, parent):
        super().__init__(transient_for=parent, modal=True, title="Your account", default_width=560,
                         default_height=620)
        from yathin_account import AccountEditor
        self.toasts = Adw.ToastOverlay()
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        box.append(Adw.HeaderBar(title_widget=Adw.WindowTitle(title="Your account", subtitle="")))
        clamp = Adw.Clamp(maximum_size=480, margin_top=18, margin_bottom=24, margin_start=18, margin_end=18)
        clamp.set_child(AccountEditor(lambda t: self.toasts.add_toast(Adw.Toast(title=esc(t), timeout=3)), self))
        sc = Gtk.ScrolledWindow(vexpand=True, hscrollbar_policy=Gtk.PolicyType.NEVER, child=clamp)
        box.append(sc)
        self.toasts.set_child(box)
        self.set_content(self.toasts)


class SettingsWindow(Adw.ApplicationWindow):
    def __init__(self, app, page="personalize"):
        super().__init__(application=app, title="Yathin Settings")
        self.set_default_size(1040, 780)
        self.s = yc.load_settings()
        self.app = app
        self.toasts = Adw.ToastOverlay()
        self.stack = Gtk.Stack(transition_type=Gtk.StackTransitionType.CROSSFADE, hexpand=True)
        self.wtitle = Adw.WindowTitle(title="Yathin Settings", subtitle="")
        hb = Adw.HeaderBar(title_widget=self.wtitle)
        root = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        root.append(hb)
        main = Gtk.Box(vexpand=True)
        self.side = Gtk.ListBox(css_classes=["navigation-sidebar"], selection_mode=Gtk.SelectionMode.SINGLE)
        sscroll = Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER, child=self.side,
                                     css_classes=["yos-sidebar"])
        sscroll.set_size_request(230, -1)
        main.append(sscroll)
        main.append(Gtk.Separator(orientation=Gtk.Orientation.VERTICAL))
        main.append(self.stack)
        root.append(main)
        self.toasts.set_child(root)
        self.set_content(self.toasts)

        builders = {"wifi": self.wifi_page, "personalize": self.personalize_page, "easy": self.easy_page, "accounts": self.accounts_page, "shield": self.shield_page,
                    "magic": self.magic_page,
                    "face": self.face_page, "ai": self.ai_page, "kids": self.kids_page,
                    "feedback": self.feedback_page, "hardware": self.hardware_page,
                    "power": self.power_page, "startup": self.startup_page, "updates": self.updates_page,
                    "about": self.about_page}
        self.rows = {}
        for name, title, icon in PAGES:
            try:
                w = builders[name]()
            except Exception as e:          # one broken page must never take the whole Settings app down
                import traceback
                traceback.print_exc()
                w = Adw.StatusPage(icon_name="dialog-warning-symbolic", title=title,
                                   description=esc("This page couldn't open (%s). Please send feedback." % e))
            self.stack.add_named(w, name)
            row = Gtk.ListBoxRow()
            rb = Gtk.Box(spacing=12, margin_top=8, margin_bottom=8, margin_start=6)
            rb.append(Gtk.Image(icon_name=icon))
            rb.append(Gtk.Label(label=title, xalign=0))
            row.set_child(rb)
            row.page = name
            self.side.append(row)
            self.rows[name] = row
        self.side.connect("row-selected", self.on_side)
        open_account = page == "account"
        if page not in self.rows:
            page = "about" if open_account else "personalize"
        self.side.select_row(self.rows[page])
        self.show_page(page)
        self.preview_timer = GLib.timeout_add(400, self.refresh_preview)
        self.refresh_shield()
        if open_account:
            GLib.timeout_add(300, lambda: (self.open_account(), False)[1])

    # ---------------------------------------------------------------- helpers
    def on_side(self, _lb, row):
        if row is not None:
            self.show_page(row.page)

    def show_page(self, name):
        self.stack.set_visible_child_name(name)
        self.wtitle.set_title(dict((n, t) for n, t, _i in PAGES).get(name, "Yathin Settings"))
        if name != "face" and getattr(self, "preview_switch", None) and self.preview_switch.get_active():
            self.preview_switch.set_active(False)
        if name == "shield":
            self.refresh_shield()

    def toast(self, text, timeout=3):
        self.toasts.add_toast(Adw.Toast(title=esc(text), timeout=timeout))

    def set(self, key, value, apply_keys=False):
        self.s = yc.load_settings()
        self.s[key] = value
        yc.save_settings(self.s)
        if apply_keys:
            yc.apply_shortcuts(self.s)

    def hero(self, icon, title, text):
        b = Gtk.Box(spacing=18, css_classes=["yos-hero"], margin_bottom=6)
        b.append(Gtk.Image(icon_name=icon, pixel_size=64))
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4, valign=Gtk.Align.CENTER)
        b.title_label = Gtk.Label(label=title, xalign=0, css_classes=["yos-hero-title"])
        b.text_label = Gtk.Label(label=text, xalign=0, wrap=True, css_classes=["dim-label"])
        v.append(b.title_label)
        v.append(b.text_label)
        b.append(v)
        return b

    def open_account(self):
        AccountWindow(self).present()

    # ---------------------------------------------------------------- Wi-Fi & Internet
    def wifi_page(self):
        from yathin_wifi import WifiPanel
        return WifiPanel(self.toast)

    # ---------------------------------------------------------------- Personalize
    def personalize_page(self):
        page = Adw.PreferencesPage()
        g0 = Adw.PreferencesGroup()
        g0.add(self.hero("preferences-desktop-wallpaper", "Personalize",
                         "Wallpaper, light or dark style, accent color, dock, text size and clock."))
        page.add(g0)

        wg = Adw.PreferencesGroup(title="Wallpaper",
                                  description="20 animated wallpapers: each design has a light and a dark "
                                              "version that follows the style. Point at one to preview it")
        self.wall_tiles = {}
        self.wall_stack = Gtk.Stack(transition_type=Gtk.StackTransitionType.CROSSFADE)
        for dark in (False, True):
            grid = Gtk.Grid(column_spacing=8, row_spacing=8, halign=Gtk.Align.CENTER, margin_top=6,
                            margin_bottom=8)
            for n, d in enumerate(wallanim.DESIGNS):
                grid.attach(self.wall_tile(d[0], d[1], dark), n % 5, n // 5, 1, 1)
            self.wall_stack.add_titled(grid, "dark" if dark else "light", "Dark" if dark else "Light")
        sw = Gtk.StackSwitcher(stack=self.wall_stack, halign=Gtk.Align.CENTER, margin_top=4)
        wg.add(sw)
        wg.add(self.wall_stack)
        self.wall_stack.set_visible_child_name("dark" if Adw.StyleManager.get_default().get_dark() else "light")
        page.add(wg)
        og = Adw.PreferencesGroup()
        r, _ = switch_row("Animated background",
                          "Moves gently; pauses when a window is maximized or full screen, when locked or idle, "
                          "and in Power Saver. Off shows the still picture",
                          self.s.get("live_enabled", True), self.on_live)
        og.add(r)
        r, _ = switch_row("Pause on low battery", "Pauses when the charger is unplugged and the battery is below 20%",
                          self.s.get("live_pause_battery", True), lambda v: self.set("live_pause_battery", v))
        og.add(r)
        og.add(combo_row("Animation speed", None, ["Normal", "Slow"], ["normal", "slow"],
                         self.s.get("live_speed", "normal"), lambda v: self.set("live_speed", v)))
        own, _ = button_row("Choose your own picture", "Any photo from your Pictures folder (not animated)",
                            "Choose…", self.on_own_wall)
        og.add(own)
        page.add(og)

        sg = Adw.PreferencesGroup(title="Style")
        sg.add(combo_row("Light or dark", "Automatic is light by day and dark from 7 pm to 7 am",
                         ["Automatic", "Light", "Dark"], ["auto", "light", "dark"], self.s.get("style", "light"),
                         self.on_style))
        sg.add(self.accent_row())
        page.add(sg)

        dg = Adw.PreferencesGroup(title="Dock")
        dock = yc.gs(yc.DOCK)
        if dock is None:
            dg.add(arow("Dock settings", "Available in the Yathin OS desktop (Dash to Dock)"))
        else:
            pos = (yc.gs_get(yc.DOCK, "dock-position", "BOTTOM") or "BOTTOM").upper()
            dg.add(combo_row("Position", None, ["Bottom", "Left", "Right"], ["BOTTOM", "LEFT", "RIGHT"], pos,
                             lambda v: yc.gs_set(yc.DOCK, "dock-position", v)))
            dg.add(scale_row("Icon size", "Pixels", 24, 64, 4, yc.gs_get(yc.DOCK, "dash-max-icon-size", 48),
                             lambda v: yc.gs_set(yc.DOCK, "dash-max-icon-size", int(v)), 0))
            r, _ = switch_row("Hide the dock automatically", "It comes back when you move to the edge",
                              not yc.gs_get(yc.DOCK, "dock-fixed", True), self.on_autohide)
            dg.add(r)
        page.add(dg)

        tg = Adw.PreferencesGroup(title="Text and pointer")
        r, _b = button_row("Pointer, text size and easy access",
                           "Pointer size and color, pointer speed, click highlight, text size, high contrast",
                           "Open", lambda: (self.side.select_row(self.rows["easy"]), self.show_page("easy")))
        tg.add(r)
        page.add(tg)

        # ---- Date & time: 12/24-hour, automatic time zone, time zone picker ----
        dtg = Adw.PreferencesGroup(title="Date & time",
                                   description="The time itself comes from the internet (NTP)")
        dtg.add(combo_row("Time format", None, [l for _v, l in datetime_core.FORMATS],
                          [v for v, _l in datetime_core.FORMATS],
                          datetime_core.normalize_format(yc.gs_get(yc.IFACE, "clock-format", "12h")),
                          lambda v: yc.gs_set(yc.IFACE, "clock-format", v)))
        r, _ = switch_row("Set time zone automatically", "Uses your location or internet connection",
                          bool(yc.gs_get("org.gnome.desktop.datetime", "automatic-timezone", True)),
                          self.on_auto_tz)
        dtg.add(r)
        tz = datetime_core.current_timezone()
        self.tz_row, _b = button_row("Time zone", datetime_core.label(tz), "Change", self.pick_timezone)
        dtg.add(self.tz_row)
        page.add(dtg)

        # ---- Desktop icons (Desktop Icons NG): Home, Trash and the files in ~/Desktop ----
        dig = Adw.PreferencesGroup(title="Desktop icons",
                                   description="Home, Trash and your Desktop folder. Right-click an app in the "
                                               "app grid → Add to desktop")
        r, _ = switch_row("Show desktop icons", None, desktop_icons.enabled(), self.on_desktop_icons)
        dig.add(r)
        dig.add(combo_row("Icon size", None, [l for _v, l in desktop_icons.SIZES], [v for v, _l in desktop_icons.SIZES],
                          desktop_icons.size(), desktop_icons.set_size))
        page.add(dig)
        return page

    def on_auto_tz(self, on):
        yc.gs_set("org.gnome.desktop.datetime", "automatic-timezone", bool(on))
        yc.gs_set("org.gnome.system.location", "enabled", True) if on else None

    def on_desktop_icons(self, on):
        desktop_icons.set_enabled(on)
        self.toast("Desktop icons on" if on else "Desktop icons off")

    def pick_timezone(self):
        zones = datetime_core.timezones()
        win = Adw.Window(transient_for=self, modal=True, title="Time zone", default_width=420, default_height=560)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        box.append(Adw.HeaderBar())
        se = Gtk.SearchEntry(placeholder_text="Search a city, e.g. Chicago", margin_start=12, margin_end=12,
                             margin_top=6, margin_bottom=6)
        box.append(se)
        lb = Gtk.ListBox(css_classes=["boxed-list"], margin_start=12, margin_end=12, margin_bottom=12)
        box.append(Gtk.ScrolledWindow(child=lb, vexpand=True))
        win.set_content(box)

        def fill(*_):
            while True:
                c = lb.get_first_child()
                if c is None:
                    break
                lb.remove(c)
            for z in datetime_core.search(zones, se.get_text())[:200]:
                row = Adw.ActionRow(title=esc(datetime_core.label(z)), subtitle=esc(z), activatable=True)
                row.tz = z
                lb.append(row)

        def chosen(_lb, row):
            tz = row.tz
            win.close()

            def work():
                ok, msg = datetime_core.set_timezone(tz)
                GLib.idle_add(lambda: (self._tz_done(ok, msg, tz), False)[1])
            threading.Thread(target=work, daemon=True).start()
        se.connect("search-changed", fill)
        lb.connect("row-activated", chosen)
        fill()
        win.present()

    def _tz_done(self, ok, msg, tz):
        if ok:
            self.tz_row.set_subtitle(esc(datetime_core.label(tz)))
            yc.gs_set("org.gnome.desktop.datetime", "automatic-timezone", False)
        self.toast(msg)

    def wall_tile(self, did, name, dark):
        """A wallpaper thumbnail drawn by the same renderer as the live wallpaper; plays on hover."""
        scene = wallanim.Scene(did, dark)
        area = Gtk.DrawingArea(content_width=108, content_height=61)
        area.t = 0.0
        area.timer = None
        area.set_draw_func(lambda a, cr, w, h: scene.render(cr, w, h, a.t))
        b = Gtk.Button(css_classes=["yos-wall"] + (["yos-wall-on"] if did == self.s.get("wallpaper") else []),
                       tooltip_text="%s (%s)" % (name, "dark" if dark else "light"))
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4)
        v.append(area)
        v.append(Gtk.Label(label=name, css_classes=["caption"]))
        b.set_child(v)
        b.connect("clicked", lambda *_: self.on_wall(did))

        def step():
            area.t += 0.05 * 6          # 6x speed so a short hover shows the motion
            area.queue_draw()
            return True

        def enter(*_):
            if area.timer is None:
                area.timer = GLib.timeout_add(50, step)

        def leave(*_):
            if area.timer is not None:
                GLib.source_remove(area.timer)
                area.timer = None
        m = Gtk.EventControllerMotion()
        m.connect("enter", enter)
        m.connect("leave", leave)
        b.add_controller(m)
        self.wall_tiles.setdefault(did, []).append(b)
        return b

    def on_wall(self, did):
        yc.apply_design(did)
        self.s = yc.load_settings()
        for k, bs in self.wall_tiles.items():
            for b in bs:
                (b.add_css_class if k == did else b.remove_css_class)("yos-wall-on")
        self.toast("Wallpaper: %s" % wallanim.design_name(did))

    def on_live(self, on):
        self.set("live_enabled", on)
        if on and self.s.get("wallpaper") in wallanim.BY_ID:
            yc.spawn(["yathin-live-wallpaper"])
        elif not on:
            yc.spawn(["yathin-live-wallpaper", "--stop"])
        self.toast("Animated wallpaper on" if on else "Animated wallpaper off")

    def on_own_wall(self):
        ch = Gtk.FileChooserNative(title="Choose a wallpaper", transient_for=self,
                                   action=Gtk.FileChooserAction.OPEN, accept_label="Set wallpaper")
        f = Gtk.FileFilter()
        f.set_name("Pictures")
        for m in ("image/png", "image/jpeg", "image/webp", "image/svg+xml"):
            f.add_mime_type(m)
        ch.add_filter(f)
        pics = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES)
        if pics and os.path.isdir(pics):
            try:
                ch.set_current_folder(Gio.File.new_for_path(pics))
            except Exception:
                pass
        ch.connect("response", self._own_wall_done)
        self._chooser = ch          # keep a reference while it is open
        ch.show()

    def _own_wall_done(self, ch, resp):
        f = ch.get_file() if resp == Gtk.ResponseType.ACCEPT else None
        self._chooser = None
        if f is None or not f.get_path():
            return
        yc.apply_wallpaper(f.get_path(), f.get_path())
        self.set("wallpaper", "custom")           # the live wallpaper agent stops for a custom picture
        for bs in self.wall_tiles.values():
            for b in bs:
                b.remove_css_class("yos-wall-on")
        self.toast("Wallpaper changed")

    def on_style(self, v):
        self.set("style", v)
        dark = yc.apply_style(v)
        Adw.StyleManager.get_default().set_color_scheme(
            Adw.ColorScheme.FORCE_DARK if dark else Adw.ColorScheme.FORCE_LIGHT if v == "light"
            else Adw.ColorScheme.DEFAULT)
        self.toast({"auto": "Automatic: light by day, dark at night", "light": "Light style",
                    "dark": "Dark style"}[v])

    def accent_row(self):
        """Accent colour buttons (Personalize and Pointer & Easy Access each have a row; both stay in step)."""
        acc_row = arow("Accent color", "Buttons, switches and highlights. Apps may need a reopen")
        acc_box = Gtk.Box(spacing=6, valign=Gtk.Align.CENTER)
        buttons = {}
        for aid, label, hexcol in yc.ACCENTS:
            b = Gtk.Button(css_classes=["yos-acc", "yos-acc-" + aid], tooltip_text=label, valign=Gtk.Align.CENTER)
            if aid == self.s.get("accent", "purple"):
                b.set_icon_name("object-select-symbolic")
            b.connect("clicked", lambda _b, a=aid, h=hexcol, lb=label: self.on_accent(a, h, lb))
            acc_box.append(b)
            buttons[aid] = b
        if not hasattr(self, "acc_sets"):
            self.acc_sets = []
        self.acc_sets.append(buttons)
        self.acc_buttons = buttons
        acc_row.add_suffix(acc_box)
        return acc_row

    def on_accent(self, aid, hexcol, label):
        try:
            yc.apply_accent(hexcol)
        except OSError as e:
            self.toast("Couldn't save the accent: %s" % e)
            return
        self.set("accent", aid)
        for buttons in getattr(self, "acc_sets", [self.acc_buttons]):
            for k, b in buttons.items():
                if k == aid:
                    b.set_icon_name("object-select-symbolic")
                else:
                    b.set_child(None)
        self.app.set_accent(hexcol)
        self.toast("%s accent saved. Reopen apps to see it everywhere" % label)

    def on_autohide(self, on):
        yc.gs_set(yc.DOCK, "dock-fixed", not on)
        yc.gs_set(yc.DOCK, "autohide", on)
        yc.gs_set(yc.DOCK, "intellihide", on)

    def on_pointer(self, v):
        self.set("pointer_theme", v)
        yc.apply_pointer_theme(v)

    # ---------------------------------------------------------------- Pointer & Easy Access (0.2.8)
    def easy_page(self):
        """One friendly page (also in Kids Mode: Settings is never hidden) for the pointer and easy access."""
        page = Adw.PreferencesPage()
        g0 = Adw.PreferencesGroup()
        g0.add(self.hero("preferences-desktop-accessibility", "Pointer & Easy Access",
                         "Make the pointer bigger or colorful, find it fast, and make text easier to read."))
        page.add(g0)

        pg = Adw.PreferencesGroup(title="Mouse pointer")
        cs = int(yc.gs_get(yc.IFACE, "cursor-size", 24) or 24)
        srow = arow("Pointer size", "Small to extra large")
        sc = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 0, len(yc.POINTER_SIZES) - 1, 1)
        sc.set_value(min(range(len(yc.POINTER_SIZES)), key=lambda i: abs(yc.POINTER_SIZES[i][0] - cs)))
        sc.set_draw_value(False)
        sc.set_round_digits(0)
        for i, (_px, label) in enumerate(yc.POINTER_SIZES):
            sc.add_mark(i, Gtk.PositionType.BOTTOM, label if i in (0, len(yc.POINTER_SIZES) - 1) else None)
        sc.set_size_request(260, -1)
        sc.set_valign(Gtk.Align.CENTER)
        sc.connect("value-changed", self.on_pointer_size)
        srow.add_suffix(sc)
        pg.add(srow)

        pg.add(arow("Pointer color", "White and black show on everything; colors are easy to spot"))
        flow = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, max_children_per_line=9, min_children_per_line=3,
                           column_spacing=6, row_spacing=6, homogeneous=True, margin_start=10, margin_end=10,
                           margin_top=2, margin_bottom=10)
        self.ptr_buttons = {}
        cur = yc.gs_get(yc.IFACE, "cursor-theme", "Adwaita") or "Adwaita"
        for theme, label, hexcol in yc.pointer_themes():
            b = Gtk.Button(css_classes=["yos-ptr"] + (["yos-ptr-on"] if theme == cur else []), tooltip_text=label)
            v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=2)
            sw = Gtk.Box(css_classes=["yos-ptr-swatch", "yos-ptr-" + theme.lower()], halign=Gtk.Align.CENTER)
            v.append(sw)
            v.append(Gtk.Label(label=label, css_classes=["caption"]))
            b.set_child(v)
            b.connect("clicked", lambda _b, t=theme, lb=label: self.on_pointer_color(t, lb))
            flow.append(b)
            self.ptr_buttons[theme] = b
        crow = Adw.PreferencesRow(activatable=False, child=flow)   # its own row: room for every color
        pg.add(crow)
        mouse = "org.gnome.desktop.peripherals.mouse"
        sprow = scale_row("Pointer speed", "Slow to fast (mouse and touchpad)", -1, 1, 0.1,
                          float(yc.gs_get(mouse, "speed", 0.0) or 0.0), self.on_pointer_speed)
        pg.add(sprow)
        r, _ = switch_row("Click highlight", "A ring flashes where you click",
                          bool(yc.gs_get(yc.POINTER_SCHEMA, "click-highlight", False)),
                          lambda v: yc.gs_set(yc.POINTER_SCHEMA, "click-highlight", v))
        pg.add(r)
        r, _ = switch_row("Find my pointer", "Press Ctrl to show circles around the pointer",
                          bool(yc.gs_get(yc.IFACE, "locate-pointer", False)),
                          lambda v: yc.gs_set(yc.IFACE, "locate-pointer", v))
        pg.add(r)
        page.add(pg)

        tg = Adw.PreferencesGroup(title="Seeing")
        tsf = float(yc.gs_get(yc.IFACE, "text-scaling-factor", 1.0) or 1.0)
        trow = arow("Text size", "Small to largest, for every app")
        ts = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 0.8, 2.0, 0.05)
        ts.set_value(tsf)
        ts.set_digits(2)
        ts.set_draw_value(False)
        for v, label in ((0.8, "Small"), (1.0, None), (1.5, None), (2.0, "Largest")):
            ts.add_mark(v, Gtk.PositionType.BOTTOM, label)
        ts.set_size_request(260, -1)
        ts.set_valign(Gtk.Align.CENTER)
        ts.connect("value-changed", self.on_text_size)
        trow.add_suffix(ts)
        tg.add(trow)
        a11y = "org.gnome.desktop.a11y.interface"
        r, _ = switch_row("High contrast", "Stronger outlines and colors",
                          bool(yc.gs_get(a11y, "high-contrast", False)), lambda v: yc.gs_set(a11y, "high-contrast", v))
        tg.add(r)
        r, _ = switch_row("Animations", "Windows, menus and apps move smoothly. Off keeps everything still",
                          bool(yc.gs_get(yc.IFACE, "enable-animations", True)),
                          lambda v: yc.gs_set(yc.IFACE, "enable-animations", v))
        tg.add(r)
        page.add(tg)

        lg = Adw.PreferencesGroup(title="Look")
        designs = list(wallanim.DESIGNS)
        cur_w = self.s.get("wallpaper") if self.s.get("wallpaper") in [d[0] for d in designs] else designs[0][0]
        lg.add(combo_row("Wallpaper", "More choices with previews in Personalize", [d[1] for d in designs],
                         [d[0] for d in designs], cur_w, self.on_wall))
        lg.add(self.accent_row())
        page.add(lg)
        return page

    def on_pointer_size(self, sc):
        i = int(round(sc.get_value()))
        if abs(sc.get_value() - i) > 0.01:
            sc.set_value(i)              # snap to the marks
            return
        px = yc.POINTER_SIZES[i][0]
        if yc.gs_get(yc.IFACE, "cursor-size", 24) != px:
            yc.gs_set(yc.IFACE, "cursor-size", px)

    def on_pointer_color(self, theme, label):
        self.on_pointer(theme)
        for t, b in self.ptr_buttons.items():
            (b.add_css_class if t == theme else b.remove_css_class)("yos-ptr-on")
        self.toast("Pointer: %s" % label)

    def on_pointer_speed(self, v):
        for sch in ("org.gnome.desktop.peripherals.mouse", "org.gnome.desktop.peripherals.touchpad"):
            yc.gs_set(sch, "speed", float(v))

    def on_text_size(self, sc):
        v = round(sc.get_value() * 20) / 20.0
        yc.gs_set(yc.IFACE, "text-scaling-factor", float(v))

    # ---------------------------------------------------------------- Yathin Shield
    def shield_page(self):
        page = Adw.PreferencesPage()
        g0 = Adw.PreferencesGroup()
        self.shield_hero = self.hero("yathin-shield", "Protected", "")
        g0.add(self.shield_hero)
        page.add(g0)
        st = yc.shield_state()
        self.shield_sw = {}
        g = Adw.PreferencesGroup(title="System protection",
                                 description="Free and built in. Changes ask for your password")
        for key, title, sub in (
                ("firewall", "Firewall", "Blocks incoming connections; apps can still go online"),
                ("updates", "Automatic security updates", "Installs Debian security fixes in the background"),
                ("safebrowsing", "Safe Browsing in Chromium and Chrome", "Warns about dangerous sites and downloads"),
                ("blocklist", "Block known malware and phishing sites",
                 "Offline blocklist (StevenBlack hosts). Also blocks many ad sites")):
            r, sw = switch_row(title, sub, st.get(key, False), lambda v, k=key: self.on_shield(k, v))
            if key == "blocklist" and not os.path.exists("/usr/share/yathinos/shield/blocklist.hosts"):
                r.set_sensitive(False)
                r.set_subtitle(esc("The blocklist isn't on this system"))
            g.add(r)
            self.shield_sw[key] = sw
        page.add(g)

        # ---- virus scan (ClamAV, on demand; installed on the first scan) ----
        import shield_scan
        vg = Adw.PreferencesGroup(title="Virus scan",
                                  description="ClamAV, free. Scans only when you ask, plus a quick scan once a week. "
                                              "Threats go to quarantine")
        self.scan_row, self.scan_btn = button_row(
            "Scan now", "Quick: Downloads, Desktop and Documents" if shield_scan.available() else
            "The virus scanner installs the first time (about 250 MB, needs the internet)", "Scan now",
            lambda: self.on_scan("quick"), suggested=True)
        vg.add(self.scan_row)
        self.full_row, self.full_btn = button_row("Full scan", "Your whole home folder (takes longer)", "Full scan",
                                                  lambda: self.on_scan("full"))
        vg.add(self.full_row)
        nq = len(shield_scan._load_index())
        self.q_row = arow("Quarantine", "%d item(s). They can't run. Restore or delete them with yathin-scan" % nq
                          if nq else "Empty")
        vg.add(self.q_row)
        page.add(vg)

        sg = Adw.PreferencesGroup(title="Scam Guard",
                                  description="Runs quietly in the background and works offline")
        r, _ = switch_row("Check what I copy", "Links, phone numbers, crypto wallets and pushy messages",
                          self.s.get("shield_clipboard", True), lambda v: (self.set("shield_clipboard", v),
                                                                           self.refresh_shield()))
        sg.add(r)
        r, _ = switch_row("Warn about remote-access apps", "AnyDesk, TeamViewer, RustDesk, UltraViewer and others",
                          self.s.get("shield_remote", True), lambda v: (self.set("shield_remote", v),
                                                                        self.refresh_shield()))
        sg.add(r)
        self.guard_row, self.guard_btn = button_row("Scam Guard agent", "Checking…", "Start", self.start_guard)
        sg.add(self.guard_row)
        page.add(sg)

        cg = Adw.PreferencesGroup(title="Is this a scam?",
                                  description="Paste a message, link or phone number to check it offline")
        fr, self.scam_tv = text_box("Message, link or phone number", 3)
        cg.add(fr)
        bx = Gtk.Box(spacing=8)
        cb = Gtk.Button(label="Check", css_classes=["suggested-action", "yos-pill"])
        cb.connect("clicked", self.on_scam_check)
        ab = Gtk.Button(label="Ask Yathin AI", css_classes=["yos-pill"])
        ab.connect("clicked", lambda *_: yc.spawn(["yathin-ai", "--ask", "Is this a scam? Give a scam risk of "
                                                   "Low, Medium or High with reasons:\n" + tv_text(self.scam_tv)]))
        bx.append(cb)
        bx.append(ab)
        cg.add(bx)
        self.scam_result = Gtk.Label(xalign=0, wrap=True, selectable=True, margin_top=8, visible=False)
        cg.add(self.scam_result)
        page.add(cg)
        return page

    def on_scan(self, kind):
        import shield_scan
        if not shield_scan.available():
            # install on click: yathin-get shows "Installing Yathin Shield virus scan…" (or the offline message)
            self.scan_row.set_subtitle(esc("Installing the virus scanner…"))

            def inst():
                subprocess.run(["yathin-get", "clamav"])
                GLib.idle_add(lambda: (self._scan_after_install(kind), False)[1])
            threading.Thread(target=inst, daemon=True).start()
            return
        row = self.scan_row if kind == "quick" else self.full_row
        self.scan_btn.set_sensitive(False)
        self.full_btn.set_sensitive(False)
        row.set_subtitle(esc("Scanning… you can keep working"))

        def work():
            return shield_scan.scan(shield_scan.quick_paths() if kind == "quick" else [os.path.expanduser("~")],
                                    full=kind == "full")

        def done(res):
            self.scan_btn.set_sensitive(True)
            self.full_btn.set_sensitive(True)
            if not res["ok"]:
                row.set_subtitle(esc("The scan didn't finish: %s" % res["error"]))
            elif res["found"]:
                row.set_subtitle(esc("%d threat(s) moved to quarantine: %s" % (
                    len(res["found"]), ", ".join(os.path.basename(p) for p, _t in res["found"])[:160])))
                self.q_row.set_subtitle(esc("%d item(s)" % len(shield_scan._load_index())))
            else:
                row.set_subtitle(esc("No threats found"))
            self.toast("Scan finished: " + ("%d threat(s) quarantined" % len(res["found"]) if res["found"]
                                            else "no threats"))
        threading.Thread(target=lambda: (lambda r: GLib.idle_add(lambda: (done(r), False)[1]))(work()),
                         daemon=True).start()

    def _scan_after_install(self, kind):
        import shield_scan
        if shield_scan.available():
            self.on_scan(kind)
        else:
            self.scan_row.set_subtitle(esc("The virus scanner isn't installed yet. Connect to the internet and "
                                           "press Scan now again"))

    def refresh_shield(self):
        if not hasattr(self, "shield_hero"):
            return
        st = yc.shield_state()
        ok, off = yc.shield_summary(st)
        h = self.shield_hero
        h.title_label.set_label("Protected" if ok else "Needs attention")
        h.text_label.set_label("Firewall, security updates, Safe Browsing and Scam Guard are on."
                               if ok else "Turned off: %s." % ", ".join(off))
        for c in ("yos-hero-ok", "yos-hero-warn"):
            h.remove_css_class(c)
        h.add_css_class("yos-hero-ok" if ok else "yos-hero-warn")
        run = st.get("guard_running")
        self.guard_row.set_subtitle(esc("Running" if run else "Not running"))
        self.guard_btn.set_visible(not run)

    def start_guard(self):
        yc.spawn(["yathin-scam-guard"])
        GLib.timeout_add(1500, lambda: (self.refresh_shield(), False)[1])

    def on_shield(self, key, on):
        sw = self.shield_sw[key]
        if getattr(sw, "_guard", False):
            return
        sw.set_sensitive(False)

        def work():
            ok, msg = yc.shield_root(key, "on" if on else "off")
            GLib.idle_add(done, ok, msg)

        def done(ok, msg):
            sw.set_sensitive(True)
            if not ok:
                sw._guard = True
                sw.set_active(not on)
                sw._guard = False
                self.toast("Not changed. %s" % (msg.splitlines()[-1] if msg else "Password needed"))
            else:
                self.toast("Done")
            self.refresh_shield()
            return False
        threading.Thread(target=work, daemon=True).start()

    def on_scam_check(self, *_):
        r = scam_check.analyze(tv_text(self.scam_tv))
        col = {"low": "#2e8b3e", "medium": "#c66a00", "high": "#c01c28"}[r["level"]]
        lines = ['<span size="large" weight="bold" foreground="%s">Scam risk: %s</span>' % (col, r["level"].title())]
        lines += ["•  " + esc(x) for x in r["reasons"]] or ["Nothing suspicious found offline. Still be careful "
                                                           "with anyone who asks for money or codes."]
        self.scam_result.set_markup("\n".join(lines))
        self.scam_result.set_visible(True)

    # ---------------------------------------------------------------- Magic Cursor
    def magic_page(self):
        page = Adw.PreferencesPage()
        g0 = Adw.PreferencesGroup()
        g0.add(self.hero("yathin-magic-cursor", "Magic Cursor",
                         "Draw a box around anything on your screen and Yathin AI explains it in a floating card."))
        page.add(g0)

        g = Adw.PreferencesGroup(title="Magic Cursor")
        row, _ = switch_row("Use Magic Cursor", "Turn the shortcut on or off", self.s["magic_enabled"],
                            lambda v: (self.set("magic_enabled", v, True),
                                       self.toast("Magic Cursor on" if v else "Magic Cursor off")))
        g.add(row)
        self.mc_key_row = arow("Shortcut", "Press it anywhere to start drawing a box")
        self.mc_key_label = Gtk.ShortcutLabel(accelerator=self.s["magic_hotkey"], valign=Gtk.Align.CENTER,
                                              disabled_text="Off")
        self.mc_key_row.add_suffix(self.mc_key_label)
        ch = Gtk.Button(label="Change", valign=Gtk.Align.CENTER)
        ch.connect("clicked", lambda *_: ShortcutDialog(self, "Magic Cursor shortcut", self.on_mc_key).present())
        self.mc_key_row.add_suffix(ch)
        g.add(self.mc_key_row)
        try_row, _ = button_row("Try it now", "Opens the box-drawing overlay", "Start", self.try_magic, True)
        g.add(try_row)
        page.add(g)

        st = Adw.PreferencesGroup(title="Look",
                                  description="Same light and dark themes and glowing selection ring as the "
                                              "Windows Magic Pointer")
        st.add(combo_row("Card theme", None, ["Match system", "Light", "Dark"], ["auto", "light", "dark"],
                         self.s["magic_theme"], lambda v: self.set("magic_theme", v)))
        st.add(combo_row("Selection ring", None, ["Rainbow glow", "Material accent", "Classic dashed"],
                         ["rainbow", "material", "classic"], self.s["magic_ring"], lambda v: self.set("magic_ring", v)))
        page.add(st)

        info = Adw.PreferencesGroup(title="Privacy")
        info.add(arow("Only the box you draw is sent",
                      "It goes to Yathin AI's free mode to get the answer. No account needed."))
        page.add(info)
        return page

    def try_magic(self):
        self.minimize()
        GLib.timeout_add(450, lambda: (yc.spawn(["yathin-magic-cursor"]), False)[1])

    def on_mc_key(self, accel):
        self.set("magic_hotkey", accel or "<Super><Shift>m", True)
        self.mc_key_label.set_accelerator(self.s["magic_hotkey"])
        self.toast("Shortcut saved")

    # ---------------------------------------------------------------- Face Cursor
    def face_page(self):
        page = Adw.PreferencesPage()
        g0 = Adw.PreferencesGroup()
        g0.add(self.hero("yathin-face-cursor", "Face Cursor",
                         "Move the pointer with your head using the webcam. Open your mouth (or blink) to click. "
                         "Works fully offline: the camera picture never leaves this laptop."))
        page.add(g0)

        g = Adw.PreferencesGroup(title="Face Cursor")
        row, self.face_switch = switch_row("Use Face Cursor", "Super+Esc stops it at any time",
                                           face_running(), self.on_face_toggle)
        g.add(row)
        self.face_status = arow("Status", "Off")
        g.add(self.face_status)
        row2, _ = switch_row("Start when I log in", None, self.s["face_autostart"],
                             lambda v: (self.set("face_autostart", v), yc.set_face_autostart(v)))
        g.add(row2)
        page.add(g)

        pv = Adw.PreferencesGroup(title="Live camera preview")
        self.preview = Gtk.Picture(can_shrink=True, css_classes=["yos-preview"])
        self.preview.set_size_request(-1, 300)
        self.preview.set_visible(False)
        pv.add(self.preview)
        page.add(pv)
        pv = Adw.PreferencesGroup()
        prow, self.preview_switch = switch_row("Show preview", "Shows the tracked nose, mouth and eyes", False,
                                               self.on_preview_toggle)
        pv.add(prow)
        brow, _ = button_row("Center the pointer", "Look straight at the screen, then press", "Recenter",
                             lambda: (self.set("face_recenter_at", GLib.get_real_time() / 1e6),
                                      self.toast("Recentered")))
        pv.add(brow)
        page.add(pv)

        tune = Adw.PreferencesGroup(title="Tuning")
        tune.add(scale_row("Speed", "How far the pointer moves when you turn your head", 1, 10, 0.5,
                           self.s["face_speed"], lambda v: self.set("face_speed", v)))
        tune.add(scale_row("Smoothing", "Higher is steadier, lower is quicker", 0, 0.95, 0.05,
                           self.s["face_smoothing"], lambda v: self.set("face_smoothing", v), 2))
        tune.add(combo_row("Click by", None, ["Opening my mouth", "A long blink", "Mouth or long blink", "No clicking"],
                           ["mouth", "blink", "both", "none"], self.s["face_click"], lambda v: self.set("face_click", v)))
        tune.add(scale_row("Mouth sensitivity", "Lower clicks with a smaller mouth opening", 0.15, 0.7, 0.05,
                           self.s["face_mouth_threshold"], lambda v: self.set("face_mouth_threshold", v), 2))
        tune.add(scale_row("Long blink length", "Seconds your eyes stay closed to click", 0.2, 1.5, 0.1,
                           self.s["face_blink_seconds"], lambda v: self.set("face_blink_seconds", v)))
        tune.add(combo_row("Pointer movement", "Absolute follows your head exactly; relative feels like a mouse",
                           ["Absolute", "Relative"], ["absolute", "relative"], self.s["face_motion"],
                           lambda v: self.set("face_motion", v)))
        stop = arow("Emergency stop", "Press this anywhere to stop Face Cursor")
        stop.add_suffix(Gtk.ShortcutLabel(accelerator=self.s["face_stop_hotkey"], valign=Gtk.Align.CENTER))
        sb = Gtk.Button(label="Stop now", valign=Gtk.Align.CENTER, css_classes=["yos-stop"])
        sb.connect("clicked", lambda *_: (yc.spawn(["yathin-face-cursor", "--stop"]), self.face_switch.set_active(False)))
        stop.add_suffix(sb)
        tune.add(stop)
        page.add(tune)
        return page

    def on_face_toggle(self, on):
        self.set("face_enabled", on)
        if on and not face_running():
            yc.spawn(["yathin-face-cursor", "--start"])
            self.toast("Starting Face Cursor…")
        elif not on and face_running():
            yc.spawn(["yathin-face-cursor", "--stop"])

    def on_preview_toggle(self, on):
        self.preview.set_visible(on)
        if on:
            self.touch_flag()
            if not face_running():
                yc.spawn(["yathin-face-cursor", "--preview-only"])
        elif not self.face_switch.get_active():
            yc.spawn(["yathin-face-cursor", "--stop"])

    def touch_flag(self):
        try:
            os.makedirs(RUN, exist_ok=True)
            with open(FACE_FLAG, "a"):
                os.utime(FACE_FLAG, None)
        except OSError:
            pass

    def refresh_preview(self):
        if self.stack.get_visible_child_name() != "face":
            return True
        try:
            st = json.load(open(FACE_STATUS))
        except Exception:
            st = {}
        run = face_running()
        if st.get("error"):
            self.face_status.set_subtitle(esc(st["error"]))
        elif run:
            self.face_status.set_subtitle(("Watching your face · %.0f fps" % st.get("fps", 0)) if st.get("face")
                                          else "On · looking for your face")
        else:
            self.face_status.set_subtitle("Off")
        if self.preview_switch.get_active():
            self.touch_flag()
            try:
                pb = GdkPixbuf.Pixbuf.new_from_file(FACE_PREVIEW)
                self.preview.set_paintable(Gdk.Texture.new_for_pixbuf(pb))
            except Exception:
                self.face_status.set_subtitle("Starting the camera…")
        return True

    # ---------------------------------------------------------------- Yathin AI
    def ai_page(self):
        page = Adw.PreferencesPage()
        g0 = Adw.PreferencesGroup()
        g0.add(self.hero("yathin-ai", "Yathin AI",
                         "Chat with Yathin AI, share your screen so it can see what you see, "
                         "and let it do things on this laptop."))
        page.add(g0)
        g = Adw.PreferencesGroup(title="Share screen")
        r, _ = switch_row("Share screen button", "Shows the screen button in the Yathin AI app",
                          self.s["ai_share_button"], lambda v: self.set("ai_share_button", v))
        g.add(r)
        r, _ = switch_row("Start with sharing on", "Every question sends a screenshot of your screen",
                          self.s["ai_share_auto"], lambda v: self.set("ai_share_auto", v))
        g.add(r)
        open_row, _ = button_row("Open Yathin AI", "Also in the dock and Quick Settings", "Open",
                                 lambda: yc.spawn(["yathin-ai"]), True)
        g.add(open_row)
        page.add(g)
        t = Adw.PreferencesGroup(title="Tools", description="Things Yathin AI may do for you when you ask")
        for key, title, sub in (("ai_tool_apps", "Open apps", "Chrome, Files, Terminal, Calculator, Camera and more"),
                                ("ai_tool_web", "Open websites", "Opens links in your browser"),
                                ("ai_tool_cursor", "Magic Cursor & Face Cursor", "Turn them on or off for you"),
                                ("ai_tool_games", "Game Center", "Opens the free Yathin Looops games"),
                                ("ai_tool_scam", "Scam check", "Checks messages and links with Scam Guard, offline")):
            r, _ = switch_row(title, sub, self.s.get(key, True), lambda v, k=key: self.set(k, v))
            t.add(r)
        page.add(t)
        p = Adw.PreferencesGroup(title="Privacy")
        p.add(arow("Screenshots are only sent when sharing is on",
                   "They go to Yathin AI's free mode with your question. No account needed."))
        page.add(p)
        lg = Adw.PreferencesGroup(title="Yathin Looops")
        lr, _ = button_row("More free apps and games", yc.HOME_URL, "Visit", lambda: yc.open_url(yc.HOME_URL))
        lg.add(lr)
        page.add(lg)
        return page

    # ---------------------------------------------------------------- Feedback & Help
    def feedback_page(self):
        page = Adw.PreferencesPage()
        g0 = Adw.PreferencesGroup()
        g0.add(self.hero("help-browser", "Feedback & Help",
                         "Tell us what you'd like, or report a problem so it gets fixed in a Yathin OS update."))
        page.add(g0)

        fg = Adw.PreferencesGroup(title="Send feedback", description="Ideas and likes go to the Yathin OS team")
        self.fb_cat = combo_row("Type", None, FB_CATEGORIES, FB_CATEGORIES, FB_CATEGORIES[0], lambda v: None)
        fg.add(self.fb_cat)
        fr, self.fb_tv = text_box("Your message", 4)
        fg.add(fr)
        self.fb_email = Adw.EntryRow(title="Email (optional, so we can reply)")
        fg.add(self.fb_email)
        self.fb_send = Gtk.Button(label="Send feedback", halign=Gtk.Align.END, margin_top=8,
                                  css_classes=["suggested-action", "yos-pill"])
        self.fb_send.connect("clicked", lambda *_: self.send_form("feedback"))
        fg.add(self.fb_send)
        page.add(fg)

        rg = Adw.PreferencesGroup(title="Report a problem",
                                  description="Goes to the developer to fix (checked by the owner first)")
        self.rp_app = combo_row("App", None, REPORT_APPS, REPORT_APPS, REPORT_APPS[0], lambda v: self.update_preview())
        rg.add(self.rp_app)
        fr, self.rp_tv = text_box("What went wrong?", 4)
        self.rp_tv.get_buffer().connect("changed", lambda *_: self.update_preview(light=True))
        rg.add(fr)
        inc_row = arow("Include system info and recent error log", "Helps fix it faster. You can see it below")
        self.rp_inc = Gtk.CheckButton(active=True, valign=Gtk.Align.CENTER)
        self.rp_inc.connect("toggled", lambda *_: self.update_preview())
        inc_row.add_prefix(self.rp_inc)
        inc_row.set_activatable_widget(self.rp_inc)
        rg.add(inc_row)
        self.rp_exp = Adw.ExpanderRow(title=esc("Preview what's sent"))
        self.rp_preview = Gtk.Label(xalign=0, wrap=True, selectable=True, css_classes=["yos-mono"],
                                    margin_top=8, margin_bottom=8, margin_start=12, margin_end=12,
                                    label="(open to load)")
        self.rp_exp.add_row(self.rp_preview)
        self.rp_exp.connect("notify::expanded", lambda *_: self.update_preview())
        rg.add(self.rp_exp)
        self.rp_send = Gtk.Button(label="Send report", halign=Gtk.Align.END, margin_top=8,
                                  css_classes=["suggested-action", "yos-pill"])
        self.rp_send.connect("clicked", lambda *_: self.send_form("report"))
        rg.add(self.rp_send)
        page.add(rg)

        self.reports_group = Adw.PreferencesGroup(title="Your reports")
        self.report_rows = []
        page.add(self.reports_group)
        self.fill_reports()
        self._sys_cache = None
        return page

    def fill_reports(self):
        for r in self.report_rows:
            self.reports_group.remove(r)
        self.report_rows = []
        lst = yc.load_settings().get("sent_reports") or []
        if not lst:
            r = arow("Nothing sent yet", "Feedback and reports you send show up here with their number")
            self.reports_group.add(r)
            self.report_rows.append(r)
        for it in lst[:10]:
            kind = "Report" if it.get("kind") == "report" else "Feedback"
            r = arow("%s #%s" % (kind, it.get("id", "?")), "%s · %s" % (it.get("when", ""), it.get("text", "")))
            self.reports_group.add(r)
            self.report_rows.append(r)

    def update_preview(self, light=False):
        if not getattr(self, "rp_exp", None) or not self.rp_exp.get_expanded():
            return
        text = tv_text(self.rp_tv)
        app = REPORT_APPS[self.rp_app.get_selected()]
        inc = self.rp_inc.get_active()
        if inc and self._sys_cache is None:
            if light:
                return
            self.rp_preview.set_label("Collecting system info…")

            def work():
                data = (yc.system_info(), yc.recent_logs())
                GLib.idle_add(done, data)

            def done(data):
                self._sys_cache = data
                self.update_preview()
                return False
            threading.Thread(target=work, daemon=True).start()
            return
        sysinfo, log = self._sys_cache if (inc and self._sys_cache) else ("", "")
        prev = {"kind": "report", "category": app, "text": text, "sys": sysinfo, "log": log}
        s = json.dumps(prev, indent=1, ensure_ascii=False)
        self.rp_preview.set_label(s if len(s) < 6000 else s[:6000] + "\n… (%d more characters)" % (len(s) - 6000))

    def send_form(self, kind):
        if kind == "feedback":
            text, cat, email = tv_text(self.fb_tv), FB_CATEGORIES[self.fb_cat.get_selected()], self.fb_email.get_text()
            btn, inc = self.fb_send, False
        else:
            text, cat, email = tv_text(self.rp_tv), REPORT_APPS[self.rp_app.get_selected()], ""
            btn, inc = self.rp_send, self.rp_inc.get_active()
        if not text.strip():
            self.toast("Please write a few words first")
            return
        btn.set_sensitive(False)
        btn.set_label("Sending…")
        cache = self._sys_cache

        def work():
            try:
                sysinfo, log = ("", "")
                if inc:
                    sysinfo, log = cache or (yc.system_info(), yc.recent_logs())
                rid = yc.post_osfb(kind, text, cat, email, sysinfo, log)
                GLib.idle_add(done, rid, None)
            except Exception as e:
                GLib.idle_add(done, None, str(e))

        def done(rid, err):
            btn.set_sensitive(True)
            btn.set_label("Send feedback" if kind == "feedback" else "Send report")
            if err:
                self.toast(err, 5)
                return False
            yc.remember_report(kind, rid, text)
            (self.fb_tv if kind == "feedback" else self.rp_tv).get_buffer().set_text("")
            self.fill_reports()
            self.toast("Thanks! Report #%s sent. Fixes come in a Yathin OS update." % rid if kind == "report"
                       else "Thanks! Feedback #%s sent." % rid, 5)
            return False
        threading.Thread(target=work, daemon=True).start()

    # ---------------------------------------------------------------- Accounts
    def accounts_page(self):
        from accounts_page import AccountsPage
        return AccountsPage(self.toast, lambda: self)

    # ---------------------------------------------------------------- Hardware
    def hardware_page(self):
        from hardware_page import HardwarePage
        return HardwarePage(self.toast)

    def power_page(self):
        from power_page import PowerPage
        return PowerPage(self.toast)

    def startup_page(self):
        from startup_page import StartupPage
        return StartupPage(self.toast)

    def updates_page(self):
        from updates_page import UpdatesPage
        return UpdatesPage(self.toast, open_wifi=lambda: (self.side.select_row(self.rows["wifi"]), None)[1])

    # ---------------------------------------------------------------- Kids Mode
    def kids_page(self):
        import kids_mode
        page = Adw.PreferencesPage()
        g = Adw.PreferencesGroup()
        on = kids_mode.is_on()
        self.kids_hero = self.hero("yathin-blocks", "Kids Mode",
                                   "A simple app menu with big icons and only the kids' apps. "
                                   "Turn it off any time to get everything back, just as it was.")
        g.add(self.kids_hero)
        page.add(g)
        sg = Adw.PreferencesGroup()
        row, self.kids_switch = switch_row("Kids Mode", "Show only the kids' apps in the app menu and the dock",
                                           on, self.on_kids)
        sg.add(row)
        page.add(sg)
        ag = Adw.PreferencesGroup(title="Apps in Kids Mode",
                                  description="Yathin Settings stays in the menu so a grown-up can turn Kids Mode off.")
        names = {"yathin-blocks.desktop": ("yathin-blocks", "Yathin Blocks", "Block coding, works offline"),
                 "yathin-scratch.desktop": ("yathin-scratch", "Scratch (online)", "Make games and stories"),
                 "yathin-destin.desktop": ("yathin-destin", "Destin Time", "Maps and places")}
        for app_id in kids_mode.kids_apps():
            icon, title, sub = names.get(app_id, (app_id[:-8], "Drawing", "Draw and paint"))
            r = arow(title, sub)
            r.add_prefix(Gtk.Image(icon_name=icon, pixel_size=40))
            ag.add(r)
        page.add(ag)
        return page

    def on_kids(self, on):
        import kids_mode
        if on == kids_mode.is_on():
            return
        try:
            kids_mode.set_mode(on)
            self.toast("Kids Mode is on: the app menu shows only the kids' apps" if on else
                       "Kids Mode is off: all your apps are back")
        except Exception as e:  # noqa: BLE001
            self.toast("Couldn't change Kids Mode: %s" % e)

    # ---------------------------------------------------------------- About
    def about_page(self):
        page = Adw.PreferencesPage()
        g = Adw.PreferencesGroup()
        sp = Adw.StatusPage(icon_name="yathin-os", title="Yathin OS",
                            description="Version %s\nCreated by Yathin Pedamallu · Part of Yathin Looops" % yc.VERSION)
        btn = Gtk.Button(label="Visit Yathin Looops", halign=Gtk.Align.CENTER,
                         css_classes=["suggested-action", "yos-pill"])
        btn.connect("clicked", lambda *_: yc.open_url(yc.HOME_URL))
        sp.set_child(btn)
        g.add(sp)
        page.add(g)
        ag = Adw.PreferencesGroup(title="Accounts")
        try:
            import pwd
            pw = pwd.getpwuid(os.getuid())
            who = (pw.pw_gecos or "").split(",")[0] or pw.pw_name
        except Exception:
            who = os.environ.get("USER", "")
        ar, _ = button_row("Your account", "%s · name, picture and login" % who, "Edit…", self.open_account)
        ag.add(ar)
        page.add(ag)
        pg = Adw.PreferencesGroup(title="Privacy")
        import usage_core
        ur, _ = switch_row(usage_core.SETTING_TITLE, usage_core.SETTING_SUBTITLE,
                           usage_core.load_choice() is True, self.on_usage_count)
        pg.add(ur)
        page.add(pg)
        d = Adw.PreferencesGroup(title="This laptop")
        for t, v in (("System", os_pretty()),
                     ("Based on", "Debian 12 (bookworm)"),
                     ("Kernel", platform.release()),
                     ("Desktop", "GNOME · %s session" % (os.environ.get("XDG_SESSION_TYPE") or "x11").capitalize()),
                     ("Web browser", (yc.builtin_browser() or {}).get("name") or
                      ("Google Chrome" if yc.chrome_installed() else "Chromium")),
                     ("Website", yc.HOME_URL)):
            r = arow(t, v)
            if hasattr(r, "set_subtitle_selectable"):
                r.set_subtitle_selectable(True)
            d.add(r)
        page.add(d)
        return page


    def on_usage_count(self, on):
        """Settings > About > Send anonymous usage count (off unless the user turns it on)."""
        import usage_core
        try:
            usage_core.save_choice(on)
        except OSError as e:
            self.toast("Couldn't save: %s" % e)
            return
        if on:      # count this PC now (quietly, in the background, retries while offline)
            try:
                subprocess.Popen(["/usr/lib/yathinos/usage-count", "--send"], start_new_session=True,
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except OSError:
                pass
        self.toast("Thanks! Yathin OS will count this PC" if on else "Usage count off: nothing is sent")


class App(Adw.Application):
    def __init__(self, page):
        super().__init__(application_id="org.yathinos.Settings", flags=Gio.ApplicationFlags.FLAGS_NONE)
        self.page = page
        self.acc_css = None

    def do_startup(self):
        Adw.Application.do_startup(self)
        css = Gtk.CssProvider()
        extra = "".join(".yos-acc-%s { background: %s; }\n" % (a, h) for a, _l, h in yc.ACCENTS)
        extra += "".join(".yos-ptr-%s { background: %s; }\n" % (t.lower(), h) for t, _l, h in yc.pointer_themes())
        data = CSS + extra
        try:
            css.load_from_data(data, -1)
        except TypeError:
            css.load_from_data(data.encode())
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css,
                                                  Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)

    def set_accent(self, hexcol):
        """Show the new accent in this window right away."""
        if self.acc_css is None:
            self.acc_css = Gtk.CssProvider()
            Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), self.acc_css,
                                                      Gtk.STYLE_PROVIDER_PRIORITY_USER + 1)
        data = yc.accent_css(hexcol)
        try:
            self.acc_css.load_from_data(data, -1)
        except TypeError:
            self.acc_css.load_from_data(data.encode())

    def do_activate(self):
        w = self.props.active_window or SettingsWindow(self, self.page)
        w.present()


def main(argv):
    yc.setup_app("yathin-settings")
    page = "personalize"
    if "--magic" in argv:
        v = argv[argv.index("--magic") + 1] if len(argv) > argv.index("--magic") + 1 else "toggle"
        s = yc.load_settings()
        s["magic_enabled"] = (not s["magic_enabled"]) if v == "toggle" else (v == "on")
        yc.save_settings(s)
        yc.apply_shortcuts(s)
        yc.notify("Magic Cursor " + ("on" if s["magic_enabled"] else "off"), "", "yathin-magic-cursor")
        return 0
    if "--apply" in argv:            # called at login: push saved shortcuts + style into GNOME
        s = yc.load_settings()
        yc.apply_shortcuts(s)
        if s.get("style") == "auto":
            yc.apply_style("auto")
        return 0
    if "--page" in argv and len(argv) > argv.index("--page") + 1:
        page = argv[argv.index("--page") + 1]
    return App(page).run([argv[0]])


if __name__ == "__main__":
    sys.exit(main(sys.argv))
