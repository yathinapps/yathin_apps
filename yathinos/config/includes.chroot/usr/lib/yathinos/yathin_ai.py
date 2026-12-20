#!/usr/bin/env python3
"""Yathin AI for Yathin OS: a native chat app with Share screen and tools.

  yathin-ai            open the app
  yathin-ai --web      open the full web version in a browser app window
  yathin-ai --share    open with Share screen already on
  yathin-ai --ask Q    open and ask Q right away
  yathin-ai --code     open and get help with my code (what `yathin` saw in the Terminal)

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
import scam_check  # noqa: E402
import yathinos_common as yc  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk, Pango  # noqa: E402

APPS = {   # name the AI may use -> command
    "chrome": ["yathin-browser"], "browser": ["yathin-browser"], "chromium": ["yathin-browser"],
    "prism": ["yathin-browser"], "cue prism": ["yathin-browser"], "web browser": ["yathin-browser"],
    "files": ["nautilus"], "terminal": ["gnome-terminal"], "text editor": ["gnome-text-editor"],
    "calculator": ["gnome-calculator"], "camera": ["cheese"], "settings": ["yathin-settings"],
    "system settings": ["gnome-control-center"], "game center": ["yathin-game-center"],
    "magic cursor": ["yathin-magic-cursor"], "maps": ["yathin-destin"], "destin time": ["yathin-destin"],
}

TOOL_RE = re.compile(r"\[\[(open_app|open_url|magic_cursor|face_cursor|game_center|scam_check)(?::([^\]]*))?\]\]",
                     re.I)
SCAM_Q = ("Is this a scam? Look at what's on my screen and give me a scam risk of Low, Medium or High, "
          "the reasons, and what I should do.")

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
    if s.get("ai_tool_scam", True):
        tools.append("[[scam_check:TEXT]] runs the offline Yathin Shield scam check on a link, phone number "
                     "or message (put the exact text after the colon)")
    p = ("You are Yathin AI, the built-in assistant of Yathin OS, an Android-style Linux for laptops "
         "made by Yathin Pedamallu (part of Yathin Looops, https://yathinlooops.pages.dev/). "
         "Be friendly, clear and short. Use simple Markdown (short headings, bullets, bold). "
         "When the user shares their screen, a screenshot of their whole screen is attached: "
         "look at it carefully and refer to what is actually visible. "
         "When the user asks whether something is a scam (a message, email, website, pop-up, phone number "
         "or payment request), start your answer with a line '**Scam risk: Low**', '**Scam risk: Medium**' or "
         "'**Scam risk: High**', then the reasons as bullets (look-alike web addresses, pressure or threats, "
         "requests for gift cards, crypto, codes or remote access, fake support numbers), then what to do. "
         "Never tell the user to share passwords, one-time codes or remote access.")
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
            yc.open_browser()
            return "Opened " + arg.title()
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
    if name == "scam_check" and s.get("ai_tool_scam", True):
        r = scam_check.analyze(arg)
        return "Offline scam check: %s risk%s" % (r["level"].title(),
                                                  (" (" + r["reasons"][0] + ")") if r["reasons"] else "")
    return None


def code_help():
    """(question shown in the chat, context sent along) from ~/.cache/yathin/term-context.json,
    which the `yathin` Terminal command writes on each run or error. None when there's nothing yet."""
    try:
        import yathin_cli
        ctx = yathin_cli.load_context()
        if not ctx.get("cwd"):
            return None
        q = ("Help with my code: explain my last error simply and give me the fixed file."
             if (ctx.get("last_error") or "").strip() else
             "Help with my code: look at what I'm doing in the Terminal and suggest what to do next.")
        extra = yathin_cli.context_text(ctx)
        if yathin_cli.kids_on():
            extra += "\n\n" + yathin_cli.KIDSAFE
        return q, extra
    except Exception:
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
        code_btn = Gtk.Button(tooltip_text="Help with my code: sends what you're doing in the Terminal "
                                           "(folder, language, last error)")
        code_btn.set_child(Adw.ButtonContent(icon_name="utilities-terminal-symbolic", label="Help with my code"))
        code_btn.connect("clicked", lambda *_: self.on_code_help())
        hb.pack_start(code_btn)
        menu = Gio.Menu()
        menu.append("New chat", "win.new")
        menu.append("Yathin AI settings & tools", "win.settings")
        menu.append("Report a problem", "win.report")
        menu.append("Open the web version", "win.web")
        menu.append("Visit Yathin Looops", "win.looops")
        hb.pack_end(Gtk.MenuButton(icon_name="open-menu-symbolic", menu_model=menu))
        for name, cb in (("new", self.new_chat),
                         ("settings", lambda *_: yc.spawn(["yathin-settings", "--page", "ai"])),
                         ("report", lambda *_: yc.spawn(["yathin-settings", "--page", "feedback"])),
                         ("web", lambda *_: yc.open_app_window(yc.YATHIN_AI_URL, "yathin-ai-web")),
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

    # ------------------------------------------------------------ chat
    def new_chat(self, *_):
        self.s = yc.load_settings()
        self.msgs = [{"role": "system", "content": system_prompt(self.s)}]
        while (c := self.list.get_first_child()) is not None:
            self.list.remove(c)
        sp = Adw.StatusPage(icon_name="yathin-ai", title="Hi, I'm Yathin AI",
                            description="Ask me anything. Turn on Share screen and I can see what you see.")
        # a plain Grid: FlowBox inside a StatusPage overlapped the link below it on GTK 4.8
        chips = Gtk.Grid(column_spacing=8, row_spacing=8, halign=Gtk.Align.CENTER, column_homogeneous=True)
        for i, (label, q, share) in enumerate((
                ("What's on my screen?", "Explain what's on my screen right now.", True),
                ("Is this a scam?", SCAM_Q, True),
                ("Open Chrome", "Open the web browser.", False),
                ("Turn on Magic Cursor", "Turn on Magic Cursor.", False),
                ("Play a game", "Open Game Center.", False),
                ("Help with my code", None, False))):
            b = Gtk.Button(label=label, css_classes=["yai-chip"])
            if q is None:
                b.connect("clicked", lambda *_: self.on_code_help())
            else:
                b.connect("clicked", lambda _b, q=q, sh=share: self.ask(q, force_share=sh))
            chips.attach(b, i % 2, i // 2, 1, 1)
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

    def on_code_help(self):
        h = code_help()
        if h is None:
            self.toasts.add_toast(Adw.Toast(title="Nothing from the Terminal yet. First try: yathin run FILE",
                                        timeout=5))
            return
        self.ask(h[0], extra=h[1], no_share=True)

    def ask(self, q, force_share=False, extra=None, no_share=False):
        if self.busy:
            return
        share = not no_share and (force_share or self.share_btn.get_active())
        self.busy = True
        self.send_btn.set_sensitive(False)
        self.bubble(("🖥  " if share else "") + q, True)
        content = q + ("\n\n" + extra if extra else "")
        if self.s.get("ai_tool_scam", True) and not extra:
            r = scam_check.analyze(q)
            if r["level"] != "low":
                content += "\n\n(Yathin Shield offline check of this text: %s)" % scam_check.summary(r)
        self.msgs.append({"role": "user", "content": content})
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
    def __init__(self):
        super().__init__(application_id="org.yathinos.YathinAI",
                         flags=Gio.ApplicationFlags.HANDLES_COMMAND_LINE)
        self.share = False
        self.ask_text = None
        # registered options are parsed by GApplication and forwarded to the running window
        self.add_main_option("share", 0, GLib.OptionFlags.NONE, GLib.OptionArg.NONE,
                             "Open with Share screen on", None)
        self.add_main_option("code", 0, GLib.OptionFlags.NONE, GLib.OptionArg.NONE,
                             "Help with my code (uses what the yathin command saw in the Terminal)", None)
        self.add_main_option("ask", 0, GLib.OptionFlags.NONE, GLib.OptionArg.STRING,
                             "Ask this question right away", "QUESTION")

    def do_command_line(self, cmdline):
        opts = cmdline.get_options_dict()
        share = opts.contains("share")
        ask = None
        v = opts.lookup_value("ask", GLib.VariantType.new("s"))
        if v is not None:
            ask = v.get_string()
        w = self.props.active_window
        if w is None:
            self.share = share
            w = ChatWindow(self, share)
        elif share:
            w.share_btn.set_active(True)
        w.present()
        if ask:
            GLib.timeout_add(500, lambda: (w.ask(ask), False)[1])
        elif opts.contains("code"):
            GLib.timeout_add(500, lambda: (w.on_code_help(), False)[1])
        return 0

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
        yc.open_app_window(yc.YATHIN_AI_URL, "yathin-ai-web")
        return 0
    yc.setup_app("yathin-ai")
    return App().run(argv)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
