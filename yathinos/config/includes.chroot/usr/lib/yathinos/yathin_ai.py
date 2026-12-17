#!/usr/bin/env python3
"""Yathin AI for Yathin OS: a native chat app with Share screen and tools.

  yathin-ai            open the app
  yathin-ai --web      open the full web version in a browser app window
  yathin-ai --share    open with Share screen already on
  yathin-ai --ask Q    open and ask Q right away

Tools (turned on/off in Yathin Settings > Yathin AI): open apps, open websites,
turn Magic Cursor / Face Cursor on or off, open Game Center.
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import io
import os
import re
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk, Pango  # noqa: E402

APPS = {   # name the AI may use -> command
    "chrome": ["yathin-browser"], "browser": ["yathin-browser"], "chromium": ["yathin-browser"],
    "files": ["nautilus"], "terminal": ["gnome-terminal"], "text editor": ["gnome-text-editor"],
    "calculator": ["gnome-calculator"], "camera": ["cheese"], "settings": ["yathin-settings"],
    "system settings": ["gnome-control-center"], "game center": ["yathin-game-center"],
    "magic cursor": ["yathin-magic-cursor"],
}

TOOL_RE = re.compile(r"\[\[(open_app|open_url|magic_cursor|face_cursor|game_center)(?::([^\]]*))?\]\]", re.I)

CSS = """
.yai-me { background: @accent_bg_color; color: @accent_fg_color; border-radius: 22px 22px 6px 22px; padding: 10px 16px; }
.yai-bot { background: alpha(@view_fg_color, 0.06); border-radius: 22px 22px 22px 6px; padding: 12px 16px; }
.yai-tool { background: alpha(@accent_bg_color, 0.14); border-radius: 999px; padding: 4px 12px; font-size: 9pt; }
.yai-entry { border-radius: 999px; padding: 4px 8px; min-height: 40px; }
.yai-send { border-radius: 999px; min-width: 44px; min-height: 44px; }
.yai-sharing { background: #b3261e; color: white; border-radius: 999px; padding: 4px 14px; }
.yai-chip { border-radius: 999px; padding: 6px 14px; }
.yai-foot { font-size: 9pt; }
"""


def system_prompt(s):
    tools = []
    if s.get("ai_tool_apps", True):
        tools.append("[[open_app:NAME]] opens an app. Names: " + ", ".join(sorted(set(APPS))))
    if s.get("ai_tool_web", True):
        tools.append("[[open_url:https://...]] opens a website in the browser")
    if s.get("ai_tool_cursor", True):
        tools.append("[[magic_cursor:on]] / [[magic_cursor:off]] and [[face_cursor:on]] / [[face_cursor:off]]")
    if s.get("ai_tool_games", True):
        tools.append("[[game_center]] opens the free Yathin Looops Game Center")
    p = ("You are Yathin AI, the built-in assistant of Yathin OS, an Android-style Linux for laptops "
         "made by Yathin Pedamallu (part of Yathin Looops, https://yathinlooops.pages.dev/). "
         "Be friendly, clear and short. Use simple Markdown (short headings, bullets, bold). "
         "When the user shares their screen, a screenshot of their whole screen is attached: "
         "look at it carefully and refer to what is actually visible.")
    if tools:
        p += ("\n\nYou can do things on this laptop by writing a tool tag on its own line. Only use a tool when "
              "the user asks for that action. Available tools:\n- " + "\n- ".join(tools))
    else:
        p += "\n\nYou can't open apps or change settings; tell the user how to do it instead."
    return p


def run_tool(name, arg, s):
    """Runs one tool tag. Returns a short label for the chip, or None if blocked."""
    name, arg = name.lower(), (arg or "").strip()
    if name == "open_app" and s.get("ai_tool_apps", True):
        cmd = APPS.get(arg.lower())
        if cmd == ["yathin-browser"]:
            cmd = [yc.browser_cmd() or "xdg-open"] + ([] if yc.browser_cmd() else [yc.HOME_URL])
        if cmd:
            yc.spawn(cmd)
            return "Opened " + arg.title()
        return None
    if name == "open_url" and s.get("ai_tool_web", True):
        if re.match(r"^https?://[^\s]+$", arg):
            yc.open_url(arg)
            return "Opened " + re.sub(r"^https?://", "", arg).split("/")[0]
        return None
    if name in ("magic_cursor", "face_cursor") and s.get("ai_tool_cursor", True):
        on = arg.lower() != "off"
        if name == "magic_cursor":
            yc.spawn(["yathin-settings", "--magic", "on" if on else "off"])
            return "Magic Cursor " + ("on" if on else "off")
        yc.spawn(["yathin-face-cursor", "--start" if on else "--stop"])
        return "Face Cursor " + ("on" if on else "off")
    if name == "game_center" and s.get("ai_tool_games", True):
        yc.spawn(["yathin-game-center"])
        return "Opened Game Center"
    return None


def png_of_screen(max_w=1440):
    from magic_cursor import grab_screen
    img, _how = grab_screen()
    if img is None:
        return None
    if img.width > max_w:
        img = img.resize((max_w, round(img.height * max_w / img.width)))
    buf = io.BytesIO()
    img.save(buf, "PNG", optimize=True)
    return buf.getvalue()


class ChatWindow(Adw.ApplicationWindow):
    def __init__(self, app, share=False):
        super().__init__(application=app, title="Yathin AI")
        self.set_default_size(560, 760)
        self.s = yc.load_settings()
        self.msgs = []
        self.busy = False

        hb = Adw.HeaderBar()
        hb.set_title_widget(Adw.WindowTitle(title="Yathin AI", subtitle="Built into Yathin OS"))
        self.share_btn = Gtk.ToggleButton(icon_name="video-display-symbolic", tooltip_text="Share screen")
        self.share_btn.connect("toggled", self.on_share)
        if self.s.get("ai_share_button", True):
            hb.pack_start(self.share_btn)
        menu = Gio.Menu()
        menu.append("New chat", "win.new")
        menu.append("Yathin AI settings & tools", "win.settings")
        menu.append("Open the web version", "win.web")
        menu.append("Visit Yathin Looops", "win.looops")
        hb.pack_end(Gtk.MenuButton(icon_name="open-menu-symbolic", menu_model=menu))
        for name, cb in (("new", self.new_chat),
                         ("settings", lambda *_: yc.spawn(["yathin-settings", "--page", "ai"])),
                         ("web", lambda *_: yc.open_url(yc.YATHIN_AI_URL)),
                         ("looops", lambda *_: yc.open_url(yc.HOME_URL))):
            a = Gio.SimpleAction.new(name, None)
            a.connect("activate", cb)
            self.add_action(a)

        self.banner = Gtk.Label(label="●  Sharing your screen with Yathin AI", css_classes=["yai-sharing"],
                                halign=Gtk.Align.CENTER, margin_top=6, visible=False)

        self.list = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10,
                            margin_start=16, margin_end=16, margin_top=12, margin_bottom=12)
        self.scroll = Gtk.ScrolledWindow(vexpand=True, hscrollbar_policy=Gtk.PolicyType.NEVER)
        self.scroll.set_child(self.list)

        self.entry = Gtk.Entry(placeholder_text="Ask Yathin AI…", hexpand=True, css_classes=["yai-entry"])
        self.entry.connect("activate", self.on_send)
        send = Gtk.Button(icon_name="go-up-symbolic", css_classes=["suggested-action", "yai-send"],
                          tooltip_text="Send")
        send.connect("clicked", self.on_send)
        self.send_btn = send
        bar = Gtk.Box(spacing=8, margin_start=12, margin_end=12, margin_top=6)
        bar.append(self.entry)
        bar.append(send)

        foot = Gtk.LinkButton(uri=yc.HOME_URL, label="Yathin AI · Made by Yathin Pedamallu · Yathin Looops",
                              css_classes=["yai-foot"], halign=Gtk.Align.CENTER)
        foot.connect("activate-link", lambda *_: (yc.open_url(yc.HOME_URL), True)[1])

        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        box.append(hb)
        box.append(self.banner)
        box.append(self.scroll)
        box.append(bar)
        box.append(foot)
        self.toasts = Adw.ToastOverlay(child=box)
        self.set_content(self.toasts)
        self.new_chat()
        if share or self.s.get("ai_share_auto", False):
            self.share_btn.set_active(True)
        if app.ask_text:
            GLib.timeout_add(500, lambda: (self.ask(app.ask_text), False)[1])

    # ------------------------------------------------------------ chat
    def new_chat(self, *_):
        self.s = yc.load_settings()
        self.msgs = [{"role": "system", "content": system_prompt(self.s)}]
        while (c := self.list.get_first_child()) is not None:
            self.list.remove(c)
        sp = Adw.StatusPage(icon_name="yathin-ai", title="Hi, I'm Yathin AI",
                            description="Ask me anything. Turn on Share screen and I can see what you see.")
        chips = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, max_children_per_line=2,
                            column_spacing=8, row_spacing=8, halign=Gtk.Align.CENTER)
        for label, q in (("What's on my screen?", "Explain what's on my screen right now."),
                         ("Open Chrome", "Open the web browser."),
                         ("Turn on Magic Cursor", "Turn on Magic Cursor."),
                         ("Play a game", "Open Game Center.")):
            b = Gtk.Button(label=label, css_classes=["yai-chip"])
            b.connect("clicked", lambda _b, q=q, l=label: self.ask(q, force_share=l.startswith("What")))
            chips.append(b)
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12)
        v.append(chips)
        lk = Gtk.Button(label="Explore more free apps on Yathin Looops", css_classes=["flat"],
                        halign=Gtk.Align.CENTER)
        lk.connect("clicked", lambda *_: yc.open_url(yc.HOME_URL))
        v.append(lk)
        sp.set_child(v)
        self.empty = sp
        self.list.append(sp)

    def bubble(self, text, me, markup=False):
        if self.empty is not None:
            self.list.remove(self.empty)
            self.empty = None
        lbl = Gtk.Label(wrap=True, wrap_mode=Pango.WrapMode.WORD_CHAR, xalign=0, selectable=True,
                        max_width_chars=48, css_classes=["yai-me" if me else "yai-bot"],
                        halign=Gtk.Align.END if me else Gtk.Align.START)
        if markup:
            try:
                lbl.set_markup(text)
            except Exception:
                lbl.set_text(text)
        else:
            lbl.set_text(text)
        self.list.append(lbl)
        GLib.idle_add(self.scroll_end)
        return lbl

    def scroll_end(self):
        adj = self.scroll.get_vadjustment()
        adj.set_value(adj.get_upper())
        return False

    def on_share(self, btn):
        on = btn.get_active()
        self.banner.set_visible(on)
        self.toasts.add_toast(Adw.Toast(title="Screen sharing on: each question sends a screenshot" if on
                                        else "Screen sharing off", timeout=2))

    def on_send(self, *_):
        q = self.entry.get_text().strip()
        if q:
            self.entry.set_text("")
            self.ask(q)

    def ask(self, q, force_share=False):
        if self.busy:
            return
        share = force_share or self.share_btn.get_active()
        self.busy = True
        self.send_btn.set_sensitive(False)
        self.bubble(("🖥  " if share else "") + q, True)
        self.msgs.append({"role": "user", "content": q})
        thinking = self.bubble("Thinking…", False)
        if share:
            # hide ourselves so the screenshot shows the user's screen, not this chat
            self.set_visible(False)
            GLib.timeout_add(350, self._grab_then_ask, thinking)
        else:
            threading.Thread(target=self._work, args=(thinking, None), daemon=True).start()

    def _grab_then_ask(self, thinking):
        try:
            png = png_of_screen()
        except Exception:
            png = None
        self.set_visible(True)
        self.present()
        if png is None:
            self.toasts.add_toast(Adw.Toast(title="Couldn't capture the screen, asking without it"))
        threading.Thread(target=self._work, args=(thinking, png), daemon=True).start()
        return False

    def _work(self, thinking, png):
        try:
            text, err = yc.ask_yathin_ai(self.msgs, png), None
        except Exception as e:
            text, err = None, str(e)
        GLib.idle_add(self._done, thinking, text, err)

    def _done(self, thinking, text, err):
        self.busy = False
        self.send_btn.set_sensitive(True)
        self.list.remove(thinking)
        if err:
            self.msgs.pop()
            self.bubble(err, False)
            return False
        self.msgs.append({"role": "assistant", "content": text})
        s = yc.load_settings()
        chips = []
        for m in TOOL_RE.finditer(text):
            label = run_tool(m.group(1), m.group(2), s)
            chips.append(label or "That tool is turned off in Settings")
        clean = TOOL_RE.sub("", text).strip()
        if clean:
            self.bubble(yc.md_to_pango(clean), False, markup=True)
        for c in chips:
            self.list.append(Gtk.Label(label="⚡ " + c, css_classes=["yai-tool"], halign=Gtk.Align.START))
        GLib.idle_add(self.scroll_end)
        return False


class App(Adw.Application):
    def __init__(self, share):
        super().__init__(application_id="org.yathinos.YathinAI", flags=Gio.ApplicationFlags.FLAGS_NONE)
        self.share = share
        self.ask_text = None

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
        w = self.props.active_window or ChatWindow(self, self.share)
        w.present()


def main(argv):
    if "--web" in argv:
        yc.open_url(yc.YATHIN_AI_URL)
        return 0
    app = App("--share" in argv)
    if "--ask" in argv and len(argv) > argv.index("--ask") + 1:
        app.ask_text = argv[argv.index("--ask") + 1]
    return app.run([argv[0]])


if __name__ == "__main__":
    sys.exit(main(sys.argv))
