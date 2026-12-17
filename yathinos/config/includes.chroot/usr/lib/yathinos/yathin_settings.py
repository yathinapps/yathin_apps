#!/usr/bin/env python3
"""Yathin Settings: Magic Cursor, Face Cursor and About Yathin OS.

GTK4 + libadwaita (uses only libadwaita 1.2 APIs, the version in Debian 12).
  yathin-settings [--page magic|face|ai|about] [--magic on|off]
"""
import json
import os
import platform
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, GdkPixbuf, Gio, GLib, Gtk  # noqa: E402

RUN = yc.RUNTIME_DIR
FACE_PREVIEW = os.path.join(RUN, "yathin-face-preview.jpg")
FACE_FLAG = os.path.join(RUN, "yathin-face-preview.on")
FACE_STATUS = os.path.join(RUN, "yathin-face-status.json")
FACE_PID = os.path.join(RUN, "yathin-face-cursor.pid")

CSS = """
.yos-hero { border-radius: 28px; padding: 22px; background: alpha(@accent_bg_color, 0.12); }
.yos-hero-title { font-size: 20pt; font-weight: 700; }
.yos-preview { border-radius: 24px; background: #1c1b1f; }
.yos-pill { border-radius: 999px; padding: 10px 22px; }
.yos-stop { border-radius: 999px; padding: 10px 22px; background: #b3261e; color: white; }
"""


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


def switch_row(title, subtitle, active, cb):
    row = Adw.ActionRow(title=title, subtitle=subtitle)
    sw = Gtk.Switch(active=active, valign=Gtk.Align.CENTER)
    sw.connect("notify::active", lambda s, _p: cb(s.get_active()))
    row.add_suffix(sw)
    row.set_activatable_widget(sw)
    return row, sw


def combo_row(title, subtitle, labels, values, current, cb):
    row = Adw.ComboRow(title=title, subtitle=subtitle, model=Gtk.StringList.new(labels))
    try:
        row.set_selected(values.index(current))
    except ValueError:
        row.set_selected(0)
    row.connect("notify::selected", lambda r, _p: cb(values[r.get_selected()]))
    return row


def scale_row(title, subtitle, lo, hi, step, value, cb, digits=1):
    row = Adw.ActionRow(title=title, subtitle=subtitle)
    sc = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, lo, hi, step)
    sc.set_value(value)
    sc.set_digits(digits)
    sc.set_draw_value(True)
    sc.set_size_request(220, -1)
    sc.set_valign(Gtk.Align.CENTER)
    sc.connect("value-changed", lambda s: cb(round(s.get_value(), 2)))
    row.add_suffix(sc)
    return row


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


class SettingsWindow(Adw.ApplicationWindow):
    def __init__(self, app, page="magic"):
        super().__init__(application=app, title="Yathin Settings")
        self.set_default_size(860, 760)
        self.s = yc.load_settings()
        self.toasts = Adw.ToastOverlay()
        self.stack = Adw.ViewStack()
        hb = Adw.HeaderBar()
        sw = Adw.ViewSwitcher(stack=self.stack, policy=Adw.ViewSwitcherPolicy.WIDE)
        hb.set_title_widget(sw)
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        box.append(hb)
        box.append(self.stack)
        self.toasts.set_child(box)
        self.set_content(self.toasts)
        self.stack.add_titled_with_icon(self.magic_page(), "magic", "Magic Cursor", "yathin-magic-cursor-symbolic")
        self.stack.add_titled_with_icon(self.face_page(), "face", "Face Cursor", "yathin-face-cursor-symbolic")
        self.stack.add_titled_with_icon(self.ai_page(), "ai", "Yathin AI", "yathin-ai-symbolic")
        self.stack.add_titled_with_icon(self.about_page(), "about", "About", "help-about-symbolic")
        self.stack.set_visible_child_name(page)
        self.stack.connect("notify::visible-child-name", lambda *_: self.on_page())
        self.preview_timer = GLib.timeout_add(150, self.refresh_preview)

    # ---------------------------------------------------------------- helpers
    def toast(self, text):
        self.toasts.add_toast(Adw.Toast(title=text, timeout=2))

    def set(self, key, value, apply_keys=False):
        self.s[key] = value
        yc.save_settings(self.s)
        if apply_keys:
            yc.apply_shortcuts(self.s)

    def hero(self, icon, title, text):
        b = Gtk.Box(spacing=18, css_classes=["yos-hero"], margin_bottom=6)
        b.append(Gtk.Image(icon_name=icon, pixel_size=64))
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4, valign=Gtk.Align.CENTER)
        v.append(Gtk.Label(label=title, xalign=0, css_classes=["yos-hero-title"]))
        v.append(Gtk.Label(label=text, xalign=0, wrap=True, css_classes=["dim-label"]))
        b.append(v)
        return b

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
        self.mc_key_row = Adw.ActionRow(title="Shortcut", subtitle="Press it anywhere to start drawing a box")
        self.mc_key_label = Gtk.ShortcutLabel(accelerator=self.s["magic_hotkey"], valign=Gtk.Align.CENTER,
                                              disabled_text="Off")
        self.mc_key_row.add_suffix(self.mc_key_label)
        ch = Gtk.Button(label="Change", valign=Gtk.Align.CENTER)
        ch.connect("clicked", lambda *_: ShortcutDialog(self, "Magic Cursor shortcut", self.on_mc_key).present())
        self.mc_key_row.add_suffix(ch)
        g.add(self.mc_key_row)
        try_row = Adw.ActionRow(title="Try it now", subtitle="Opens the box-drawing overlay")
        tb = Gtk.Button(label="Start", valign=Gtk.Align.CENTER, css_classes=["suggested-action", "yos-pill"])
        tb.connect("clicked", lambda *_: (self.minimize(), GLib.timeout_add(450, lambda: yc.spawn(["yathin-magic-cursor"]) and False)))
        try_row.add_suffix(tb)
        g.add(try_row)
        page.add(g)

        st = Adw.PreferencesGroup(title="Look", description="Same light and dark themes and glowing selection ring as the Windows Magic Pointer")
        st.add(combo_row("Card theme", None, ["Match system", "Light", "Dark"], ["auto", "light", "dark"],
                         self.s["magic_theme"], lambda v: self.set("magic_theme", v)))
        st.add(combo_row("Selection ring", None, ["Rainbow glow", "Material accent", "Classic dashed"],
                         ["rainbow", "material", "classic"], self.s["magic_ring"], lambda v: self.set("magic_ring", v)))
        st.add(combo_row("Pointer style", "The mouse pointer for the whole system",
                         ["Adwaita", "DMZ White", "DMZ Black"], ["Adwaita", "DMZ-White", "DMZ-Black"],
                         self.s["pointer_theme"], self.on_pointer))
        page.add(st)

        info = Adw.PreferencesGroup(title="Privacy")
        info.add(Adw.ActionRow(title="Only the box you draw is sent",
                               subtitle="It goes to Yathin AI's free mode to get the answer. No account needed."))
        page.add(info)
        return page

    def on_mc_key(self, accel):
        self.set("magic_hotkey", accel or "<Super><Shift>m", True)
        self.mc_key_label.set_accelerator(self.s["magic_hotkey"])
        self.toast("Shortcut saved")

    def on_pointer(self, v):
        self.set("pointer_theme", v)
        yc.apply_pointer_theme(v)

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
        self.face_status = Adw.ActionRow(title="Status", subtitle="Off")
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
        brow = Adw.ActionRow(title="Center the pointer", subtitle="Look straight at the screen, then press")
        rb = Gtk.Button(label="Recenter", valign=Gtk.Align.CENTER, css_classes=["yos-pill"])
        rb.connect("clicked", lambda *_: (self.set("face_recenter_at", GLib.get_real_time() / 1e6),
                                          self.toast("Recentered")))
        brow.add_suffix(rb)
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
        stop = Adw.ActionRow(title="Emergency stop", subtitle="Press this anywhere to stop Face Cursor")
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

    def on_page(self):
        if self.stack.get_visible_child_name() != "face" and self.preview_switch.get_active():
            self.preview_switch.set_active(False)

    def refresh_preview(self):
        try:
            st = json.load(open(FACE_STATUS))
        except Exception:
            st = {}
        run = face_running()
        if st.get("error"):
            self.face_status.set_subtitle(st["error"])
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
        open_row = Adw.ActionRow(title="Open Yathin AI", subtitle="Also in the dock and Quick Settings")
        b = Gtk.Button(label="Open", valign=Gtk.Align.CENTER, css_classes=["suggested-action", "yos-pill"])
        b.connect("clicked", lambda *_: yc.spawn(["yathin-ai"]))
        open_row.add_suffix(b)
        g.add(open_row)
        page.add(g)
        t = Adw.PreferencesGroup(title="Tools", description="Things Yathin AI may do for you when you ask")
        for key, title, sub in (("ai_tool_apps", "Open apps", "Chrome, Files, Terminal, Calculator, Camera and more"),
                                ("ai_tool_web", "Open websites", "Opens links in your browser"),
                                ("ai_tool_cursor", "Magic Cursor & Face Cursor", "Turn them on or off for you"),
                                ("ai_tool_games", "Game Center", "Opens the free Yathin Looops games")):
            r, _ = switch_row(title, sub, self.s[key], lambda v, k=key: self.set(k, v))
            t.add(r)
        page.add(t)
        p = Adw.PreferencesGroup(title="Privacy")
        p.add(Adw.ActionRow(title="Screenshots are only sent when sharing is on",
                            subtitle="They go to Yathin AI's free mode with your question. No account needed."))
        page.add(p)
        lg = Adw.PreferencesGroup(title="Yathin Looops")
        lr = Adw.ActionRow(title="More free apps and games", subtitle=yc.HOME_URL)
        lb = Gtk.Button(label="Visit", valign=Gtk.Align.CENTER, css_classes=["yos-pill"])
        lb.connect("clicked", lambda *_: yc.open_url(yc.HOME_URL))
        lr.add_suffix(lb)
        lg.add(lr)
        page.add(lg)
        return page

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
        d = Adw.PreferencesGroup(title="This laptop")
        for t, v in (("System", os_pretty()),
                     ("Based on", "Debian 12 (bookworm)"),
                     ("Kernel", platform.release()),
                     ("Desktop", "GNOME · %s session" % (os.environ.get("XDG_SESSION_TYPE") or "x11").capitalize()),
                     ("Web browser", "Google Chrome" if yc.chrome_installed() else "Chromium"),
                     ("Website", yc.HOME_URL)):
            r = Adw.ActionRow(title=t, subtitle=v)
            r.set_subtitle_selectable(True) if hasattr(r, "set_subtitle_selectable") else None
            d.add(r)
        page.add(d)
        return page


class App(Adw.Application):
    def __init__(self, page):
        super().__init__(application_id="org.yathinos.Settings", flags=Gio.ApplicationFlags.FLAGS_NONE)
        self.page = page

    def do_startup(self):
        Adw.Application.do_startup(self)
        css = Gtk.CssProvider()
        try:
            css.load_from_data(CSS, -1)
        except TypeError:
            css.load_from_data(CSS.encode())
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css,
                                                  Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)

    def do_activate(self):
        w = self.props.active_window or SettingsWindow(self, self.page)
        w.present()


def main(argv):
    page = "magic"
    if "--magic" in argv:
        v = argv[argv.index("--magic") + 1] if len(argv) > argv.index("--magic") + 1 else "toggle"
        s = yc.load_settings()
        s["magic_enabled"] = (not s["magic_enabled"]) if v == "toggle" else (v == "on")
        yc.save_settings(s)
        yc.apply_shortcuts(s)
        yc.notify("Magic Cursor " + ("on" if s["magic_enabled"] else "off"), "", "yathin-magic-cursor")
        return 0
    if "--apply" in argv:            # called at login: push saved shortcuts into GNOME
        yc.apply_shortcuts()
        return 0
    if "--page" in argv and len(argv) > argv.index("--page") + 1:
        page = argv[argv.index("--page") + 1]
    return App(page).run([argv[0]])


if __name__ == "__main__":
    sys.exit(main(sys.argv))
