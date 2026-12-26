#!/usr/bin/env python3
"""Welcome to Yathin OS: first-login feature tour + quick-start tiles (GTK4 + libadwaita 1.2).

  yathin-welcome               open it (the tour until it has been finished once, then the tiles)
  yathin-welcome --first-run   at login: open only if "Show this when I log in" is on
  yathin-welcome --tour [N|last]  open the tour (at page N; page 0 is "Connect to the internet")
  yathin-welcome --grid        open the tiles
"""
import os
import subprocess
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk  # noqa: E402

DONE = os.path.join(yc.CONFIG_DIR, "welcome-done")      # exists = don't show at login
TOUR_DONE = os.path.join(yc.CONFIG_DIR, "tour-done")    # exists = tour finished (per user)

CSS = """
.wl-bg { background: linear-gradient(135deg, #efe7ff 0%, #fde7ee 55%, #e3f1ff 100%); }
.wl-title { font-size: 30pt; font-weight: 800; color: #1d1b20; }
.wl-tour-title { font-size: 26pt; font-weight: 800; color: #1d1b20; }
.wl-sub { font-size: 13pt; color: #49454f; }
.wl-tour-text { font-size: 13pt; color: #49454f; }
.wl-tile { border-radius: 28px; padding: 18px; background: rgba(255,255,255,0.82); color: #1d1b20;
           box-shadow: 0 1px 3px rgba(0,0,0,0.10); }
.wl-tile:hover { background: #ffffff; }
.wl-tile-title { font-size: 13pt; font-weight: 700; }
.wl-tile-sub { color: #625b71; }
.wl-done { border-radius: 999px; padding: 10px 28px; background: #6750a4; color: white; font-weight: 700; }
.wl-try { border-radius: 999px; padding: 10px 30px; background: #6750a4; color: white; font-weight: 700; }
.wl-nav { border-radius: 999px; padding: 8px 22px; }
.wl-tag { border-radius: 999px; padding: 4px 14px; background: rgba(103,80,164,0.12); color: #4f378b;
          font-weight: 700; }
.wl-foot { color: #625b71; }
.wl-card { border-radius: 28px; padding: 18px; background: rgba(255,255,255,0.86); }
"""


def show_app_grid():
    try:
        bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        bus.call_sync("org.gnome.Shell", "/org/gnome/Shell", "org.gnome.Shell", "ShowApplications",
                      None, None, Gio.DBusCallFlags.NONE, 2000, None)
        return True
    except Exception:
        return False


class Welcome(Adw.ApplicationWindow):
    def __init__(self, app, mode="auto", start_page=0):
        super().__init__(application=app, title="Welcome to Yathin OS")
        self.set_default_size(980, 720)
        self.live = yc.live_session()
        self.toasts = Adw.ToastOverlay()
        outer = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, css_classes=["wl-bg"])
        hb = Adw.HeaderBar(css_classes=["flat"])
        hb.set_title_widget(Gtk.Label(label=""))
        outer.append(hb)
        self.views = Gtk.Stack(transition_type=Gtk.StackTransitionType.CROSSFADE, vexpand=True)
        self.views.add_named(self.build_tour(), "tour")
        self.views.add_named(self.build_grid(), "grid")
        outer.append(self.views)
        self.toasts.set_child(outer)
        self.set_content(self.toasts)
        self.connect("close-request", self.on_close)
        if mode == "auto":
            mode = "grid" if os.path.exists(TOUR_DONE) else "tour"
        self.views.set_visible_child_name(mode)
        if mode == "tour" and start_page:
            n = self.carousel.get_n_pages()
            idx = n - 1 if start_page == "last" else max(0, min(n - 1, int(start_page)))
            GLib.timeout_add(250, lambda: (self.carousel.scroll_to(self.carousel.get_nth_page(idx), False),
                                           self.on_page(self.carousel, idx), False)[2])

    # ------------------------------------------------------------------ tour
    def tour_pages(self):
        p = [
            ("yathin-ai", "Yathin AI", "Your AI, built in. Turn on Share screen and it sees what you see. "
             "Ask it to open apps, websites and games, or to check if something is a scam.",
             "In the dock and Quick Settings", "Open Yathin AI", lambda: yc.spawn(["yathin-ai"])),
            ("yathin-shield", "Yathin Shield", "Firewall, automatic security updates and Safe Browsing are on. "
             "Scam Guard warns you about scam links, fake support numbers and remote-access apps, offline.",
             "Free · always on", "See Shield", lambda: yc.spawn(["yathin-settings", "--page", "shield"])),
            ("yathin-magic-cursor", "Magic Cursor", "Press the shortcut, draw a box around anything on the "
             "screen, and Yathin AI explains it in a floating card.",
             "Super+Shift+M", "Try it", self.try_magic),
            ("yathin-face-cursor", "Face Cursor", "Move the pointer with your head using the webcam. Open your "
             "mouth or blink to click. Works offline.",
             "Super+Esc stops it", "Turn it on", self.on_face),
            ("preferences-desktop-wallpaper", "Personalize", "20 animated wallpapers (light and dark), "
             "light or dark style, an accent color, the dock and text size.",
             "Yathin Settings", "Personalize", lambda: yc.spawn(["yathin-settings", "--page", "personalize"])),
            ("yathin-game-center", "Game Center", "Free games from Yathin Looops, one click away.",
             "In the dock", "Play", lambda: yc.spawn(["yathin-game-center"])),
            ("yathin-destin", "Destin Time", "Maps and places by Yathin Looops, in its own window. "
             "Find where you're going; Yathin AI can open it too (\"open maps\").",
             "In the dock", "Open Destin Time", lambda: yc.spawn(["yathin-destin"])),
            self.browser_page(),
            ("yathin-settings", "Quick Settings", "Click the top-right corner of the screen (Wi-Fi, sound, "
             "battery) for Magic Cursor, Face Cursor and Yathin AI toggles.",
             "Top-right corner", "Show me", self.on_quick),
            ("yathin-os", "App grid and dock", "Your favourite apps sit in the dock. The dotted button opens "
             "every app, just like an Android phone.",
             "Super key", "Show all apps", self.on_grid),
        ]
        if self.live:
            p.append(("yathin-os", "Install Yathin OS", "Like it? Install Yathin OS on this laptop. It takes "
                      "about 10 minutes and keeps your files and settings from then on.",
                      "Live USB", "Install", lambda: yc.launch_desktop("install-debian.desktop",
                                                                       ["install-debian"])))
        p.append(("yathin-os", "Explore more free apps", "Yathin Looops has more free apps and games: "
                  "yathinlooops.pages.dev", "Yathin Looops", "Visit Yathin Looops",
                  lambda: yc.open_url(yc.HOME_URL)))
        return p

    def browser_page(self):
        bb = yc.builtin_browser()
        if bb:
            icon = os.path.splitext(bb["desktop"])[0]
            return (icon, "Prism, your built-in browser",
                    "Fast, private browsing by Cue, ready to go. Chromium and Google Chrome are here too, and "
                    "Google Chrome installs in one tap from the tiles after the tour.",
                    "Default browser", "Open Prism", lambda: yc.open_browser())
        return ("yathin-get-chrome", "Chrome or Chromium", "Chromium is ready now. Want Google Chrome? "
                "It installs in one tap from Google's official site.",
                "Your choice", "Get Chrome" if not yc.chrome_installed() else "Open Chrome", self.on_chrome)

    def build_tour(self):
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        self.carousel = Adw.Carousel(vexpand=True, hexpand=True, allow_scroll_wheel=False, spacing=24)
        self.carousel.append(self.internet_page())
        for icon, title, text, tag, btn, cb in self.tour_pages():
            self.carousel.append(self.tour_page(icon, title, text, tag, btn, cb))
        self.carousel.append(self.account_page())
        self.carousel.connect("page-changed", self.on_page)
        box.append(self.carousel)
        box.append(Adw.CarouselIndicatorDots(carousel=self.carousel, margin_top=4))
        nav = Gtk.CenterBox(margin_start=28, margin_end=28, margin_top=10, margin_bottom=22)
        self.back = Gtk.Button(label="Back", css_classes=["wl-nav"], sensitive=False)
        self.back.connect("clicked", lambda *_: self.go(-1))
        self.skip = Gtk.Button(label="Skip to your account", css_classes=["flat", "wl-nav"])
        self.skip.connect("clicked", lambda *_: self.go_to(self.carousel.get_n_pages() - 1))
        self.next = Gtk.Button(label="Next", css_classes=["wl-done"])
        self.next.connect("clicked", lambda *_: self.go(1))
        nav.set_start_widget(self.back)
        nav.set_center_widget(self.skip)
        nav.set_end_widget(self.next)
        box.append(nav)
        return box

    def tour_page(self, icon, title, text, tag, btn, cb):
        clamp = Adw.Clamp(maximum_size=620, hexpand=True)
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=14, valign=Gtk.Align.CENTER,
                    margin_start=28, margin_end=28)
        v.append(Gtk.Image(icon_name=icon, pixel_size=128))
        v.append(Gtk.Label(label=title, css_classes=["wl-tour-title"], wrap=True,
                           justify=Gtk.Justification.CENTER))
        v.append(Gtk.Label(label=tag, css_classes=["wl-tag"], halign=Gtk.Align.CENTER))
        v.append(Gtk.Label(label=text, css_classes=["wl-tour-text"], wrap=True, max_width_chars=52,
                           justify=Gtk.Justification.CENTER))
        b = Gtk.Button(label=btn, css_classes=["wl-try"], halign=Gtk.Align.CENTER, margin_top=10)
        b.connect("clicked", lambda *_: cb())
        v.append(b)
        clamp.set_child(v)
        return clamp

    def internet_page(self):
        """Step 1: Connect to the internet (the same Wi-Fi page as Settings and the taskbar). Skippable."""
        from yathin_wifi import WifiPanel
        clamp = Adw.Clamp(maximum_size=620, hexpand=True)
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8, margin_start=28, margin_end=28)
        v.append(Gtk.Label(label="Connect to the internet", css_classes=["wl-tour-title"], wrap=True,
                           justify=Gtk.Justification.CENTER))
        v.append(Gtk.Label(label="Pick your Wi-Fi network and type its password. You can also do this later "
                                 "from the Wi-Fi icon at the top of the screen.",
                           css_classes=["wl-tour-text"], wrap=True, max_width_chars=60,
                           justify=Gtk.Justification.CENTER))
        card = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, css_classes=["wl-card"], vexpand=True)
        self.wifi_panel = WifiPanel(self.toast, compact=True)
        self.wifi_panel.set_vexpand(True)
        card.append(self.wifi_panel)
        v.append(card)
        skip = Gtk.Button(label="Skip for now", css_classes=["flat", "wl-nav"], halign=Gtk.Align.CENTER)
        skip.connect("clicked", lambda *_: self.go(1))
        v.append(skip)
        clamp.set_child(v)
        return clamp

    def account_page(self):
        from yathin_account import AccountEditor
        sc = Gtk.ScrolledWindow(hscrollbar_policy=Gtk.PolicyType.NEVER, hexpand=True, vexpand=True)
        clamp = Adw.Clamp(maximum_size=520)
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10, valign=Gtk.Align.CENTER,
                    margin_start=28, margin_end=28, margin_top=8, margin_bottom=8)
        v.append(Gtk.Label(label="Your account", css_classes=["wl-tour-title"]))
        v.append(Gtk.Label(label="Your settings, wallpaper and apps are saved for you. Everyone who uses this "
                                 "laptop gets their own login.", css_classes=["wl-tour-text"], wrap=True,
                           max_width_chars=52, justify=Gtk.Justification.CENTER))
        card = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, css_classes=["wl-card"], margin_top=6)
        card.append(AccountEditor(self.toast, self, compact=True))
        v.append(card)
        clamp.set_child(v)
        sc.set_child(clamp)
        return sc

    def go(self, d):
        n = self.carousel.get_n_pages()
        i = int(round(self.carousel.get_position()))
        if d > 0 and i >= n - 1:
            self.finish_tour()
            return
        self.go_to(max(0, min(n - 1, i + d)))

    def go_to(self, i):
        self.carousel.scroll_to(self.carousel.get_nth_page(i), True)

    def on_page(self, carousel, index):
        last = index >= carousel.get_n_pages() - 1
        self.back.set_sensitive(index > 0)
        self.next.set_label("Finish" if last else "Next")
        self.skip.set_visible(not last)
        if last:
            self.account_seen = True
        return False

    def finish_tour(self):
        if not getattr(self, "account_seen", False):
            return
        os.makedirs(yc.CONFIG_DIR, exist_ok=True)
        open(TOUR_DONE, "w").close()
        self.views.set_visible_child_name("grid")

    def restart_tour(self, *_):
        self.views.set_visible_child_name("tour")
        self.carousel.scroll_to(self.carousel.get_nth_page(0), False)
        self.on_page(self.carousel, 0)

    # ------------------------------------------------------------------ tiles
    def build_grid(self):
        scroll = Gtk.ScrolledWindow(vexpand=True, hscrollbar_policy=Gtk.PolicyType.NEVER)
        clamp = Adw.Clamp(maximum_size=860)
        body = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10, margin_start=28, margin_end=28,
                       margin_bottom=28)
        body.append(Gtk.Image(icon_name="yathin-os", pixel_size=96, margin_top=4))
        body.append(Gtk.Label(label="Welcome to Yathin OS", css_classes=["wl-title"]))
        body.append(Gtk.Label(label="Your laptop, Android-style. Built by Yathin Pedamallu · Part of Yathin Looops",
                              css_classes=["wl-sub"], wrap=True, justify=Gtk.Justification.CENTER, margin_bottom=16))
        grid = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, max_children_per_line=3, min_children_per_line=3,
                           column_spacing=16, row_spacing=16, homogeneous=True)
        chrome_sub = ("Installed. Open it" if yc.chrome_installed() else
                      "Optional: add Chrome in one tap" if yc.builtin_browser() else
                      "Chromium is ready now; add Chrome in one tap")
        self.chrome_tile = self.tile("yathin-get-chrome", "Get Google Chrome", chrome_sub, self.on_chrome)
        bb = yc.builtin_browser()
        tiles = []
        if bb:
            tiles.append(self.tile(os.path.splitext(bb["desktop"])[0], "Prism",
                                   "Your built-in browser, by Cue", lambda *_: yc.open_browser()))
        for t in tiles + [self.chrome_tile,
                  self.tile("network-wireless", "Connect to Wi-Fi", "Pick a network and type its password",
                            lambda *_: yc.spawn(["yathin-wifi"])),
                  self.tile("yathin-web-apps", "Online Apps", "Docs, sheets, slides, mail and cloud files on the web",
                            lambda *_: yc.spawn(["yathin-webapp", "https://www.office.com/"])),
                  self.tile("yathin-dev", "Yathin Dev", "Code in Python, Java, Go, Rust… or make a Discord bot",
                            lambda *_: yc.spawn(["yathin-dev"])),
                  self.tile("yathin-blocks", "Yathin Blocks", "Block coding for kids. Works offline",
                            lambda *_: yc.spawn(["yathin-blocks"])),
                  self.tile("yathin-ai", "Open Yathin AI", "Chat, share your screen, check for scams",
                            lambda *_: yc.spawn(["yathin-ai"])),
                  self.tile("yathin-magic-cursor", "Turn on Magic Cursor",
                            "Super+Shift+M, then draw a box around anything", self.on_magic),
                  self.tile("yathin-face-cursor", "Turn on Face Cursor",
                            "Move the pointer with your head. Super+Esc stops it", self.on_face),
                  self.tile("yathin-shield", "Yathin Shield", "Firewall, updates and Scam Guard",
                            lambda *_: yc.spawn(["yathin-settings", "--page", "shield"])),
                  self.tile("preferences-desktop-wallpaper", "Personalize", "Wallpaper, dark style, accent, dock",
                            lambda *_: yc.spawn(["yathin-settings", "--page", "personalize"])),
                  self.tile("yathin-destin", "Destin Time", "Maps and places by Yathin Looops",
                            lambda *_: yc.spawn(["yathin-destin"])),
                  self.tile("yathin-game-center", "Game Center", "Free games from Yathin Looops",
                            lambda *_: yc.spawn(["yathin-game-center"])),
                  self.tile("yathin-settings", "Yathin Settings", "Shortcuts, styles, feedback and more",
                            lambda *_: yc.spawn(["yathin-settings"])),
                  self.tile("yathin-os", "Yathin Looops", "Explore more free apps",
                            lambda *_: yc.open_url(yc.HOME_URL))]:
            grid.append(t)
        body.append(grid)
        foot = Gtk.Box(spacing=12, halign=Gtk.Align.CENTER, margin_top=22)
        self.again = Gtk.CheckButton(label="Show this when I log in", active=not os.path.exists(DONE))
        foot.append(self.again)
        tour = Gtk.Button(label="Take the tour again", css_classes=["wl-nav"])
        tour.connect("clicked", self.restart_tour)
        foot.append(tour)
        done = Gtk.Button(label="Let's go", css_classes=["wl-done"])
        done.connect("clicked", lambda *_: self.close())
        foot.append(done)
        body.append(foot)
        body.append(Gtk.Label(label="Free and open source · based on Debian 12", css_classes=["wl-foot"], margin_top=8))
        clamp.set_child(body)
        scroll.set_child(clamp)
        return scroll

    def tile(self, icon, title, sub, cb):
        b = Gtk.Button(css_classes=["wl-tile", "flat"])
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=8, halign=Gtk.Align.START)
        v.append(Gtk.Image(icon_name=icon, pixel_size=56, halign=Gtk.Align.START))
        v.append(Gtk.Label(label=title, xalign=0, css_classes=["wl-tile-title"]))
        lab = Gtk.Label(label=sub, xalign=0, wrap=True, css_classes=["wl-tile-sub"], max_width_chars=26)
        v.append(lab)
        b.set_child(v)
        b.sub_label = lab
        b.connect("clicked", cb)
        return b

    # ------------------------------------------------------------------ actions
    def toast(self, t):
        self.toasts.add_toast(Adw.Toast(title=GLib.markup_escape_text(t), timeout=3))

    def on_magic(self, *_):
        s = yc.update_setting("magic_enabled", True)
        yc.apply_shortcuts(s)
        self.toast("Magic Cursor is on: press Super+Shift+M")

    def try_magic(self):
        self.on_magic()
        self.minimize()
        GLib.timeout_add(500, lambda: (yc.spawn(["yathin-magic-cursor"]), False)[1])

    def on_face(self, *_):
        yc.update_setting("face_enabled", True)
        yc.spawn(["yathin-face-cursor", "--start"])
        self.toast("Face Cursor is starting. Press Super+Esc to stop")

    def on_quick(self):
        self.toast("Click the top-right corner of the screen to open Quick Settings")

    def on_grid(self):
        if show_app_grid():
            self.minimize()
        else:
            self.toast("Press the Super key, or click the dotted button in the dock")

    def on_chrome(self, *_):
        if yc.chrome_installed():
            yc.spawn(["google-chrome-stable"])
            return
        self.chrome_tile.set_sensitive(False)
        self.chrome_tile.sub_label.set_label("Installing Google Chrome… (asks for your password)")
        self.toast("Installing Google Chrome… it asks for your password")

        def work():
            rc = subprocess.call(["yathin-get-chrome", "--no-launch"])
            GLib.idle_add(done, rc)

        def done(rc):
            self.chrome_tile.set_sensitive(True)
            if rc == 0 and yc.chrome_installed():
                self.chrome_tile.sub_label.set_label("Installed. Find it in the app grid")
                self.toast("Google Chrome is installed")
            else:
                self.chrome_tile.sub_label.set_label("Didn't finish. Check your internet and try again")
            return False
        threading.Thread(target=work, daemon=True).start()

    def on_close(self, *_):
        os.makedirs(yc.CONFIG_DIR, exist_ok=True)
        if self.again.get_active():
            if os.path.exists(DONE):
                os.remove(DONE)
        else:
            open(DONE, "w").close()
        return False


class App(Adw.Application):
    def __init__(self, mode, page):
        super().__init__(application_id="org.yathinos.Welcome", flags=Gio.ApplicationFlags.FLAGS_NONE)
        self.mode, self.page = mode, page

    def do_startup(self):
        Adw.Application.do_startup(self)
        css = Gtk.CssProvider()
        try:
            css.load_from_data(CSS, -1)
        except TypeError:
            css.load_from_data(CSS.encode())
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), css,
                                                  Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        Adw.StyleManager.get_default().set_color_scheme(Adw.ColorScheme.FORCE_LIGHT)

    def do_activate(self):
        (self.props.active_window or Welcome(self, self.mode, self.page)).present()


def main(argv):
    yc.setup_app("yathin-welcome")
    mode, page = "auto", 0
    if "--first-run" in argv:
        s = yc.load_settings()
        yc.apply_shortcuts(s)               # make sure the saved shortcuts are in GNOME
        if s.get("style") == "auto":
            yc.apply_style("auto")
        if os.path.exists(DONE):
            return 0
    if "--grid" in argv:
        mode = "grid"
    if "--tour" in argv:
        mode = "tour"
        i = argv.index("--tour")
        if len(argv) > i + 1 and (argv[i + 1].isdigit() or argv[i + 1] == "last"):
            page = argv[i + 1]
    return App(mode, page).run([argv[0]])


if __name__ == "__main__":
    sys.exit(main(sys.argv))
