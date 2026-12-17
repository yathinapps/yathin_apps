#!/usr/bin/env python3
"""Magic Cursor for Yathin OS: draw a box around anything on screen and get an
instant Yathin AI explanation in a floating card.

Linux port of the Windows Magic Pointer (tkinter + mss + keyboard + Gemini key):
  * hotkey      -> a GNOME custom shortcut (default Super+Shift+M) runs this program
  * screen grab -> X11: PIL ImageGrab / gnome-screenshot; Wayland: xdg-desktop-portal Screenshot
  * selection   -> full-screen GTK4 overlay with the rounded, glowing selection ring
  * AI          -> the Yathin AI Worker's open "vision" mode (no login, no API key)
  * themes      -> the same light/dark palettes as the Windows app, plus ring styles

Options: --image FILE (use a picture instead of grabbing the screen),
         --select X1,Y1,X2,Y2 (pre-select, for tests), --answer TEXT (skip the network).
"""
import io
import math
import os
import random
import subprocess
import sys
import tempfile
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
gi.require_version("Gdk", "4.0")
from gi.repository import Adw, Gdk, GdkPixbuf, Gio, GLib, Gtk, Pango  # noqa: E402
import cairo  # noqa: E402
from PIL import Image  # noqa: E402

SYSTEM = ("You are Yathin AI, built into the Magic Cursor of Yathin OS (made by Yathin Pedamallu, "
          "part of Yathin Looops). The image is the part of the user's screen they selected. "
          "Answer clearly, naturally and helpfully, with a calm, neutral tone. Do not gush or flatter. "
          "By default give a full, well-organized explanation: what it is, how it works or why, the "
          "important details, and a practical example or steps, using a few short headings, bullet "
          "points and bold where they help. Keep it short only if the user asks or it's a one-word fact. "
          "Start directly with the answer. ALWAYS look at the selected screenshot and use it. If the user "
          "only greets you or is vague, say briefly what you see and explain the most useful thing about it.")
FIRST_QUESTION = "Explain what's in this part of my screen."
CHIPS = [("Explain", FIRST_QUESTION), ("Summarize", "Summarize this in 3 short bullet points."),
         ("Translate", "Translate any text here to English."), ("Solve", "Solve this step by step.")]

# Windows app palettes (light / dark), unchanged
THEMES = {
    "light": dict(PANEL="#ffffff", FIELD="#f0f4f9", TEXT="#1f1f1f", MUTED="#444746",
                  ACCENT="#0b57d0", SELECT="#c2dbff", ERR="#b3261e"),
    "dark": dict(PANEL="#131314", FIELD="#1e1f20", TEXT="#e3e3e3", MUTED="#c4c7c5",
                 ACCENT="#a8c7fa", SELECT="#3c4c6c", ERR="#f2b8b5"),
}
RING_COLORS = {   # rainbow = the Windows app's glowing gradient ring
    "rainbow": ["#4796e3", "#9177c7", "#ca6673", "#f2a60c", "#4796e3"],
    "material": ["#6750a4", "#7f67be", "#6750a4"],
    "classic": ["#ffffff", "#ffffff"],
}


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


# ------------------------------------------------------------------ capture
def portal_screenshot(interactive=False, timeout=40):
    """xdg-desktop-portal Screenshot (works on GNOME Wayland). Returns a PIL image or None."""
    bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
    token = "yathin%d" % random.randint(1, 10 ** 9)
    sender = bus.get_unique_name()[1:].replace(".", "_")
    handle = "/org/freedesktop/portal/desktop/request/%s/%s" % (sender, token)
    loop, out = GLib.MainLoop(), {}

    def on_response(_c, _s, _p, _i, _sig, params, *_a):
        code, res = params.unpack()
        out["code"], out["uri"] = code, res.get("uri")
        loop.quit()
    sid = bus.signal_subscribe("org.freedesktop.portal.Desktop", "org.freedesktop.portal.Request", "Response",
                               handle, None, Gio.DBusSignalFlags.NO_MATCH_RULE, on_response)
    try:
        bus.call_sync("org.freedesktop.portal.Desktop", "/org/freedesktop/portal/desktop",
                      "org.freedesktop.portal.Screenshot", "Screenshot",
                      GLib.Variant("(sa{sv})", ("", {"handle_token": GLib.Variant("s", token),
                                                     "interactive": GLib.Variant("b", interactive)})),
                      GLib.VariantType("(o)"), Gio.DBusCallFlags.NONE, -1, None)
        GLib.timeout_add_seconds(timeout, loop.quit)
        loop.run()
    finally:
        bus.signal_unsubscribe(sid)
    if out.get("code") == 0 and out.get("uri"):
        path = Gio.File.new_for_uri(out["uri"]).get_path()
        img = Image.open(path).convert("RGB")
        try:
            os.remove(path)          # the portal saves into ~/Pictures; we only needed it in memory
        except OSError:
            pass
        return img
    return None


def grab_screen():
    """Returns (PIL image of the whole desktop, method name)."""
    wayland = os.environ.get("XDG_SESSION_TYPE") == "wayland" or (
        os.environ.get("WAYLAND_DISPLAY") and not os.environ.get("DISPLAY"))
    if not wayland:
        try:
            from PIL import ImageGrab
            return ImageGrab.grab(xdisplay=None).convert("RGB"), "x11"
        except Exception:
            pass
    else:
        try:
            img = portal_screenshot(False)
            if img is not None:
                return img, "portal"
        except Exception:
            pass
    tmp = os.path.join(tempfile.gettempdir(), "yathin-mc-%d.png" % os.getpid())
    try:
        subprocess.run(["gnome-screenshot", "-f", tmp], check=True, timeout=20,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        img = Image.open(tmp).convert("RGB")
        os.remove(tmp)
        return img, "gnome-screenshot"
    except Exception:
        return None, "none"


def pil_to_surface(img):
    b = io.BytesIO()
    img.save(b, "PNG")
    b.seek(0)
    return cairo.ImageSurface.create_from_png(b)


def pil_to_texture(img):
    b = io.BytesIO()
    img.save(b, "PNG")
    loader = GdkPixbuf.PixbufLoader.new_with_type("png")
    loader.write(b.getvalue())
    loader.close()
    return Gdk.Texture.new_for_pixbuf(loader.get_pixbuf())


def rounded_rect(cr, x, y, w, h, r):
    r = max(0, min(r, w / 2, h / 2))
    cr.new_sub_path()
    cr.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    cr.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    cr.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    cr.arc(x + r, y + r, r, math.pi, 1.5 * math.pi)
    cr.close_path()


# ------------------------------------------------------------------ overlay
class Overlay(Gtk.Window):
    def __init__(self, app, shot, ring, preselect=None):
        super().__init__(application=app, title="Magic Cursor", decorated=False)
        self.app, self.full, self.ring = app, shot, ring
        self.img = shot
        self.surface = None
        self.box = None
        self.start = None
        self.phase = 0.0
        self.preselect = preselect
        self.area = Gtk.DrawingArea(hexpand=True, vexpand=True)
        self.area.set_draw_func(self.draw)
        self.area.set_cursor(Gdk.Cursor.new_from_name("crosshair"))
        self.set_child(self.area)
        drag = Gtk.GestureDrag()
        drag.connect("drag-begin", self.on_begin)
        drag.connect("drag-update", self.on_update)
        drag.connect("drag-end", self.on_end)
        self.area.add_controller(drag)
        keys = Gtk.EventControllerKey()
        keys.connect("key-pressed", self.on_key)
        self.add_controller(keys)
        self.connect("realize", self.on_realize)
        self.area.add_tick_callback(self.tick)
        try:   # size to the monitor too, in case the window manager ignores fullscreen
            g = Gdk.Display.get_default().get_monitors().get_item(0).get_geometry()
            self.set_default_size(g.width, g.height)
        except Exception:
            pass
        self.fullscreen()

    def on_realize(self, *_):
        # Crop the desktop grab to the monitor this window covers (multi-monitor + HiDPI safe).
        try:
            disp = self.get_display()
            mons = [disp.get_monitors().get_item(i) for i in range(disp.get_monitors().get_n_items())]
            geos = [m.get_geometry() for m in mons]
            minx, miny = min(g.x for g in geos), min(g.y for g in geos)
            total_w = max(g.x + g.width for g in geos) - minx
            mon = disp.get_monitor_at_surface(self.get_surface()) or mons[0]
            g = mon.get_geometry()
            k = self.full.width / float(total_w)
            box = (int((g.x - minx) * k), int((g.y - miny) * k),
                   int((g.x - minx + g.width) * k), int((g.y - miny + g.height) * k))
            if box != (0, 0, self.full.width, self.full.height):
                self.img = self.full.crop(box)
        except Exception:
            self.img = self.full
        self.surface = pil_to_surface(self.img)

    def scale(self):
        w = max(1, self.area.get_width())
        return self.img.width / float(w)

    def tick(self, _w, _clock):
        self.phase = (self.phase + 0.012) % 1.0
        if self.preselect and self.area.get_width() > 1 and self.box is None:
            s = self.scale()
            x1, y1, x2, y2 = self.preselect
            self.box = (x1 / s, y1 / s, x2 / s, y2 / s)
        self.area.queue_draw()
        return True

    def draw(self, _a, cr, w, h):
        if self.surface is None:
            self.surface = pil_to_surface(self.img)
        sx, sy = w / float(self.img.width), h / float(self.img.height)
        cr.save()
        cr.scale(sx, sy)
        cr.set_source_surface(self.surface, 0, 0)
        cr.paint()
        cr.restore()
        cr.set_source_rgba(0.02, 0.02, 0.06, 0.48)       # dim everything ...
        cr.rectangle(0, 0, w, h)
        if self.box:
            x1, y1, x2, y2 = self.norm_box()
            r = min(28, (x2 - x1) / 2.5, (y2 - y1) / 2.5)
            rounded_rect(cr, x1, y1, x2 - x1, y2 - y1, r)  # ... except the selection
            cr.set_fill_rule(cairo.FILL_RULE_EVEN_ODD)
        cr.fill()
        if self.box:
            self.draw_ring(cr, x1, y1, x2, y2, r)
        self.draw_hint(cr, w)

    def norm_box(self):
        x1, y1, x2, y2 = self.box
        return min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2)

    def gradient(self, x1, y1, x2, y2):
        cols = RING_COLORS.get(self.ring, RING_COLORS["rainbow"])
        ang = self.phase * 2 * math.pi
        cx, cy, L = (x1 + x2) / 2, (y1 + y2) / 2, max(x2 - x1, y2 - y1)
        g = cairo.LinearGradient(cx - math.cos(ang) * L, cy - math.sin(ang) * L,
                                 cx + math.cos(ang) * L, cy + math.sin(ang) * L)
        for i, c in enumerate(cols):
            g.add_color_stop_rgb(i / max(1, len(cols) - 1), *hex_rgb(c))
        return g

    def draw_ring(self, cr, x1, y1, x2, y2, r):
        if self.ring == "classic":
            cr.set_source_rgb(1, 1, 1)
            cr.set_line_width(2)
            cr.set_dash([8, 6], self.phase * 28)
            rounded_rect(cr, x1, y1, x2 - x1, y2 - y1, r)
            cr.stroke()
            cr.set_dash([])
            return
        for width, alpha in ((14, 0.16), (9, 0.28), (4, 1.0)):   # soft glow, then the crisp ring
            cr.push_group()
            cr.set_source(self.gradient(x1, y1, x2, y2))
            cr.set_line_width(width)
            rounded_rect(cr, x1 - 2, y1 - 2, x2 - x1 + 4, y2 - y1 + 4, r + 2)
            cr.stroke()
            cr.pop_group_to_source()
            cr.paint_with_alpha(alpha)

    def draw_hint(self, cr, w):
        text = "Draw a box around anything  ·  Esc to cancel"
        cr.select_font_face("Roboto", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_NORMAL)
        cr.set_font_size(15)
        ext = cr.text_extents(text)
        pw, ph = ext.width + 44, 40
        x, y = (w - pw) / 2, 28
        rounded_rect(cr, x, y, pw, ph, 20)
        cr.set_source_rgba(0.11, 0.11, 0.13, 0.86)
        cr.fill()
        cr.set_source_rgb(1, 1, 1)
        cr.move_to(x + 22, y + 26)
        cr.show_text(text)

    def on_begin(self, _g, x, y):
        self.start = (x, y)
        self.box = (x, y, x, y)
        self.preselect = None

    def on_update(self, _g, dx, dy):
        if self.start:
            self.box = (self.start[0], self.start[1], self.start[0] + dx, self.start[1] + dy)

    def on_end(self, _g, dx, dy):
        if not self.start:
            return
        self.on_update(_g, dx, dy)
        x1, y1, x2, y2 = self.norm_box()
        if x2 - x1 < 8 or y2 - y1 < 8:
            self.box = None
            return
        self.finish()

    def finish(self):
        s = self.scale()
        x1, y1, x2, y2 = self.norm_box()
        crop = self.img.crop((int(x1 * s), int(y1 * s), int(x2 * s), int(y2 * s)))
        self.app.show_card(crop)
        self.close()

    def on_key(self, _c, keyval, _code, _state):
        if keyval == Gdk.KEY_Escape:
            self.app.quit()
            return True
        if keyval in (Gdk.KEY_Return, Gdk.KEY_KP_Enter) and self.box:
            self.finish()
            return True
        return False


# ------------------------------------------------------------------ card
CARD_CSS = """
.mc-card { background: @panel; color: @text; }
.mc-thumb { border-radius: 18px; }
.mc-answer { font-family: Roboto, sans-serif; font-size: 11.5pt; color: @text; }
.mc-muted { color: @muted; }
.mc-field { background: @field; border-radius: 24px; padding: 4px 6px; }
.mc-field entry, .mc-field text { background: transparent; border: none; box-shadow: none; }
.mc-chip { border-radius: 16px; padding: 4px 12px; background: @field; }
.mc-send { border-radius: 20px; min-width: 40px; min-height: 40px; background: @accent; color: @panel; }
.mc-err { color: @err; }
"""


class Card(Adw.ApplicationWindow):
    def __init__(self, app, crop, theme, fixed_answer=None):
        super().__init__(application=app, title="Magic Cursor · Yathin AI")
        self.app, self.crop, self.fixed = app, crop, fixed_answer
        b = io.BytesIO()
        crop.save(b, "PNG")
        self.png = b.getvalue()
        self.msgs = [{"role": "system", "content": SYSTEM}]
        self.last_answer = ""
        self.set_default_size(460, 600)
        pal = THEMES[theme]
        css = Gtk.CssProvider()
        defs = "".join("@define-color %s %s;\n" % (k.lower(), v) for k, v in pal.items())
        data = (defs + CARD_CSS)
        try:
            css.load_from_data(data, -1)
        except TypeError:
            css.load_from_data(data.encode())
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css,
                                                  Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        self.add_css_class("mc-card")

        root = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        hb = Adw.HeaderBar()
        t = Gtk.Box(spacing=8)
        t.append(Gtk.Image.new_from_icon_name("yathin-magic-cursor"))
        t.append(Gtk.Label(label="Magic Cursor", css_classes=["title"]))
        hb.set_title_widget(t)
        copy = Gtk.Button(icon_name="edit-copy-symbolic", tooltip_text="Copy answer")
        copy.connect("clicked", self.on_copy)
        hb.pack_end(copy)
        ai = Gtk.Button(icon_name="yathin-ai", tooltip_text="Open Yathin AI")
        ai.connect("clicked", lambda *_: yc.spawn(["yathin-ai"]))
        hb.pack_end(ai)
        root.append(hb)

        scroll = Gtk.ScrolledWindow(vexpand=True, hscrollbar_policy=Gtk.PolicyType.NEVER)
        body = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14,
                       margin_start=18, margin_end=18, margin_top=6, margin_bottom=12)
        pic = Gtk.Picture.new_for_paintable(pil_to_texture(crop))
        pic.set_can_shrink(True)
        pic.set_size_request(-1, min(160, max(60, int(crop.height * 420 / max(1, crop.width)))))
        pic.add_css_class("mc-thumb")
        body.append(pic)
        chips = Gtk.Box(spacing=8, halign=Gtk.Align.START)
        for label, q in CHIPS:
            c = Gtk.Button(label=label, css_classes=["mc-chip", "flat"])
            c.connect("clicked", lambda _b, q=q: self.ask(q))
            chips.append(c)
        body.append(chips)
        self.status = Gtk.Box(spacing=10)
        self.spinner = Gtk.Spinner(spinning=True)
        self.status.append(self.spinner)
        self.status.append(Gtk.Label(label="Yathin AI is looking…", css_classes=["mc-muted"]))
        body.append(self.status)
        self.answer = Gtk.Label(xalign=0, wrap=True, selectable=True, use_markup=True,
                                css_classes=["mc-answer"])
        self.answer.set_wrap_mode(Pango.WrapMode.WORD_CHAR)
        body.append(self.answer)
        scroll.set_child(body)
        root.append(scroll)

        field = Gtk.Box(spacing=6, margin_start=14, margin_end=14, margin_bottom=14, css_classes=["mc-field"])
        self.entry = Gtk.Entry(hexpand=True, placeholder_text="Ask a follow-up…")
        self.entry.connect("activate", lambda *_: self.on_send())
        send = Gtk.Button(icon_name="go-up-symbolic", css_classes=["mc-send"])
        send.connect("clicked", lambda *_: self.on_send())
        field.append(self.entry)
        field.append(send)
        root.append(field)
        self.set_content(root)
        keys = Gtk.EventControllerKey()
        keys.connect("key-pressed", lambda _c, kv, *_: (self.close() or True) if kv == Gdk.KEY_Escape else False)
        self.add_controller(keys)
        self.ask(FIRST_QUESTION)

    def on_send(self):
        q = self.entry.get_text().strip()
        if q:
            self.entry.set_text("")
            self.ask(q)

    def ask(self, q):
        self.msgs.append({"role": "user", "content": q})
        self.status.set_visible(True)
        self.spinner.start()
        threading.Thread(target=self._worker, daemon=True).start()

    def _worker(self):
        try:
            t = self.fixed if self.fixed else yc.ask_yathin_ai(self.msgs, self.png)
            GLib.idle_add(self._done, t, None)
        except Exception as e:
            GLib.idle_add(self._done, None, str(e))

    def _done(self, text, err):
        self.spinner.stop()
        self.status.set_visible(False)
        if err:
            self.msgs.pop()
            self.answer.set_markup('<span foreground="%s">%s</span>' % (
                THEMES["light"]["ERR"], GLib.markup_escape_text(err)))
            return False
        self.msgs.append({"role": "assistant", "content": text})
        self.last_answer = text
        try:
            self.answer.set_markup(yc.md_to_pango(text))
        except Exception:
            self.answer.set_text(text)
        return False

    def on_copy(self, *_):
        if self.last_answer:
            data = GLib.Bytes.new(self.last_answer.encode("utf-8"))
            self.get_display().get_clipboard().set_content(
                Gdk.ContentProvider.new_for_bytes("text/plain;charset=utf-8", data))


# ------------------------------------------------------------------ app
class MagicCursor(Adw.Application):
    def __init__(self, args):
        super().__init__(application_id="org.yathinos.MagicCursor",
                         flags=Gio.ApplicationFlags.NON_UNIQUE)
        self.args = args
        self.settings = yc.load_settings()
        self.theme = "light"

    def do_startup(self):
        # libadwaita is only initialised here; StyleManager must not be touched before
        Adw.Application.do_startup(self)
        th = self.settings.get("magic_theme", "auto")
        if th == "auto":
            th = "dark" if Adw.StyleManager.get_default().get_dark() else "light"
        self.theme = th
        Adw.StyleManager.get_default().set_color_scheme(
            Adw.ColorScheme.FORCE_DARK if th == "dark" else Adw.ColorScheme.FORCE_LIGHT)

    def do_activate(self):
        self.hold()
        img = None
        if self.args.get("image"):
            img = Image.open(self.args["image"]).convert("RGB")
        else:
            img, how = grab_screen()
            if img is None:
                yc.notify("Magic Cursor couldn't see the screen",
                          "Screen capture was blocked. On Wayland, allow the screenshot request.", "yathin-magic-cursor")
                self.release()
                return
        if self.args.get("card_only"):
            self.show_card(img)
            return
        Overlay(self, img, self.settings.get("magic_ring", "rainbow"), self.args.get("select")).present()

    def show_card(self, crop):
        Card(self, crop, self.theme, self.args.get("answer")).present()
        self.release()


def parse_args(argv):
    a, i = {}, 1
    while i < len(argv):
        k = argv[i]
        if k == "--image":
            a["image"] = argv[i + 1]
            i += 1
        elif k == "--select":
            a["select"] = tuple(int(v) for v in argv[i + 1].split(","))
            i += 1
        elif k == "--answer":
            a["answer"] = argv[i + 1]
            i += 1
        elif k == "--card-only":
            a["card_only"] = True
        i += 1
    return a


def main(argv):
    yc.setup_app("yathin-magic-cursor")
    args = parse_args(argv)
    if not yc.load_settings().get("magic_enabled", True) and "image" not in args:
        yc.notify("Magic Cursor is off", "Turn it on in Yathin Settings.", "yathin-magic-cursor")
        return 0
    return MagicCursor(args).run([argv[0]])


if __name__ == "__main__":
    sys.exit(main(sys.argv))
