#!/usr/bin/env python3
"""Cue Store: the Yathin OS app store.

Apps come from Flathub (Flatpak, installed system-wide through a polkit helper that only allows
install/remove/update of Flathub app IDs) and a small curated set of Debian packages (Waydroid).
Developers can submit their own apps; approved ones show under Community.

  yathin-cuestore [--page home|search|installed|submit|category:KEY] [--search TEXT] [--details APP_ID]
                  [--install APP_ID] [--kids]

Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import argparse
import os
import sys
import threading

import gi

gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))
import backend  # noqa: E402
import catalog  # noqa: E402
import flathub  # noqa: E402
import submit  # noqa: E402

try:
    import kids_mode  # noqa: E402
except Exception:  # pragma: no cover
    kids_mode = None

APP_ID = "org.yathinos.CueStore"
PURPLE = "#6750a4"
CONFIG_DIR = os.path.join(os.environ.get("XDG_CONFIG_HOME", os.path.expanduser("~/.config")), "yathinos")

CSS = """
.cs-title { font-size: 20px; font-weight: 700; margin-top: 18px; }
.cs-sub { opacity: .72; }
.cs-banner { border-radius: 22px; padding: 18px; min-width: 300px; min-height: 140px; color: white; }
.cs-banner label { color: white; }
.cs-btitle { font-size: 21px; font-weight: 800; }
.cs-card { border-radius: 18px; padding: 16px; background: alpha(currentColor, .05); }
.cs-gaming { border-radius: 22px; padding: 18px; color: white;
             background: linear-gradient(120deg, #1b2838, #6750a4 70%, #b388ff); }
.cs-gaming label { color: white; }
.cs-submit { border-radius: 22px; padding: 18px; background: alpha(#6750a4, .12); }
.cs-cat { border-radius: 16px; padding: 14px 18px; min-width: 150px; }
.cs-appname { font-weight: 700; font-size: 15px; }
.cs-bigname { font-weight: 800; font-size: 28px; }
.cs-pill { border-radius: 99px; padding: 2px 10px; font-size: 12px; background: alpha(#6750a4, .15); color: #6750a4; }
.cs-kids { border-radius: 99px; padding: 4px 12px; background: #f9a825; color: #3e2700; font-weight: 700; }
.cs-progress { padding: 8px 16px; background: alpha(#6750a4, .10); }
.cs-shot { border-radius: 14px; }
.cs-err { color: #c01c28; }
list.cs-list { border-radius: 16px; }
"""


def fetch_feed(url):
    """The Community feed: a local file (tests) or the web, cached for 3 hours."""
    if url.startswith("file://"):
        import json
        with open(url[7:], encoding="utf-8") as f:
            return json.load(f)
    return flathub._cached("community:" + url, lambda: flathub._get(url), 3 * 3600)


def kids_on(force=False):
    if force or os.environ.get("YATHINOS_KIDS") == "1":
        return True
    try:
        return bool(kids_mode and kids_mode.is_on())
    except Exception:
        return False


def idle(fn, *a):
    GLib.idle_add(lambda: (fn(*a), False)[1])


def bg(work, done=None):
    def run():
        try:
            r = work()
        except Exception as e:  # noqa: BLE001
            r = e
        if done:
            idle(done, r)
    threading.Thread(target=run, daemon=True).start()


def label(text, css=None, wrap=True, xalign=0.0, lines=0):
    lb = Gtk.Label(label=text, xalign=xalign, wrap=wrap)
    if wrap:
        lb.set_wrap_mode(2)  # WORD_CHAR
    if lines:
        lb.set_lines(lines)
        lb.set_ellipsize(3)
    for c in (css or "").split():
        lb.add_css_class(c)
    return lb


def app_key(app):
    return app.get("id") or app.get("app_id")


def norm(app):
    """Any app dict (catalog, Flathub hit, community) -> the shape the UI uses."""
    a = dict(app)
    a["id"] = app_key(app)
    cur = catalog.get(a["id"])
    if cur:
        for k in ("name", "summary", "source", "kid_safe"):
            a.setdefault(k, cur[k])
        if cur.get("icon") and not a.get("icon_name"):
            a["icon_name"] = cur["icon"]
    a.setdefault("source", "flatpak")
    a.setdefault("summary", "")
    a.setdefault("name", a["id"])
    return a


class IconLoader:
    """Theme icon first (Papirus ships most store apps), then the Flathub icon."""

    def __init__(self):
        self.theme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default())
        self.urls = {}

    def apply(self, image, app, size):
        image.set_pixel_size(size)
        if app.get("source") == "yathin" and app.get("icon") and not app.get("icon_name"):
            app = dict(app, icon_name=app["icon"])
        for name in (app.get("icon_name"), app["id"]):
            if name and self.theme.has_icon(name):
                image.set_from_icon_name(name)
                return
        image.set_from_icon_name("application-x-executable")
        url = app.get("icon") if isinstance(app.get("icon"), str) else None
        if app.get("source") in ("apt", "yathin") or app.get("community_source") in ("deb", "appimage", "web") and not url:
            return

        def work():
            u = url or self.urls.get(app["id"])
            if not u:
                d = flathub.appstream(app["id"]) or {}
                u = d.get("icon")
                self.urls[app["id"]] = u
            return flathub.icon_file(u)

        bg(work, lambda p: image.set_from_file(p) if isinstance(p, str) and p else None)


class CueStore(Adw.Application):
    def __init__(self, args):
        super().__init__(application_id=APP_ID, flags=Gio.ApplicationFlags.NON_UNIQUE)
        self.args = args
        self.kids = kids_on(args.kids)
        self.installed = set()
        self.apt_installed = {}
        self.busy = {}            # app id -> "Installing…" etc.
        self.queue = []
        self.running = None
        self.action_boxes = []    # (box, app) to refresh after changes
        self.community = []
        self.history = []

    # ------------------------------------------------------------------ setup
    def do_activate(self):
        Adw.Application.do_activate(self)
        prov = Gtk.CssProvider()
        css = CSS
        for i, f in enumerate(catalog.FEATURED):
            css += ".cs-feat%d { background: linear-gradient(135deg, %s, %s); }\n" % (i, f["colors"][0], f["colors"][1])
        prov.load_from_data(css.encode())
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(), prov, 800)
        self.icons = IconLoader()
        self.refresh_installed(sync=True)
        self.build_window()
        self.win.present()
        a = self.args
        if a.search:
            self.open_search(a.search)
        elif a.details:
            self.open_details(norm({"id": a.details}))
        elif a.install:
            app = norm({"id": a.install})
            self.open_details(app)
            if not self.is_installed(app):
                self.install(app)
        elif a.page:
            if a.page.startswith("category:"):
                self.open_category(a.page.split(":", 1)[1])
            elif a.page == "submit":
                self.open_submit()
            else:
                self.stack.set_visible_child_name(a.page)
        bg(lambda: submit.community(fetch_feed), self.got_community)

    def build_window(self):
        self.win = Adw.ApplicationWindow(application=self, title="Cue Store")
        self.win.set_default_size(self.args.width, self.args.height)
        self.win.set_icon_name("yathin-cuestore")
        self.toasts = Adw.ToastOverlay()
        outer = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        self.toasts.set_child(outer)
        self.win.set_content(self.toasts)

        hb = Adw.HeaderBar()
        self.back = Gtk.Button(icon_name="go-previous-symbolic", tooltip_text="Back", visible=False)
        self.back.connect("clicked", lambda *_: self.go_back())
        hb.pack_start(self.back)
        self.stack = Adw.ViewStack()
        self.title = Adw.ViewSwitcherTitle(title="Cue Store", stack=self.stack)
        hb.set_title_widget(self.title)
        menu = Gio.Menu()
        if not self.kids:
            menu.append("Submit an app", "app.submit")
        menu.append("Check for updates", "app.updates")
        menu.append("About Cue Store", "app.about")
        for name, cb in (("submit", lambda *_: self.open_submit()), ("updates", lambda *_: self.do_updates()),
                         ("about", lambda *_: self.about())):
            act = Gio.SimpleAction.new(name, None)
            act.connect("activate", cb)
            self.add_action(act)
        hb.pack_end(Gtk.MenuButton(icon_name="open-menu-symbolic", menu_model=menu, tooltip_text="Menu"))
        if self.kids:
            hb.pack_end(label("Kids Mode", "cs-kids", wrap=False))
        outer.append(hb)

        self.pages = Gtk.Stack(transition_type=Gtk.StackTransitionType.SLIDE_LEFT_RIGHT, vexpand=True)
        self.pages.add_named(self.stack, "main")
        outer.append(self.pages)
        self.stack.add_titled_with_icon(self.build_home(), "home", "Home", "go-home-symbolic")
        if not self.kids:
            self.stack.add_titled_with_icon(self.build_search(), "search", "Search", "system-search-symbolic")
        self.stack.add_titled_with_icon(self.build_installed(), "installed", "Installed", "emblem-ok-symbolic")
        sw = Adw.ViewSwitcherBar(stack=self.stack)
        self.title.connect("notify::title-visible", lambda t, _p: sw.set_reveal(t.get_title_visible()))

        # progress bar for installs
        self.prog_rev = Gtk.Revealer(transition_type=Gtk.RevealerTransitionType.SLIDE_UP)
        pb = Gtk.Box(spacing=12, css_classes=["cs-progress"])
        self.prog_label = label("", wrap=False)
        self.prog_label.set_hexpand(True)
        self.prog = Gtk.ProgressBar(valign=Gtk.Align.CENTER, hexpand=True)
        pb.append(self.prog_label)
        pb.append(self.prog)
        self.prog_rev.set_child(pb)
        outer.append(self.prog_rev)
        outer.append(sw)

    def scroller(self, child, width=1040):
        clamp = Adw.Clamp(maximum_size=width, child=child)
        return Gtk.ScrolledWindow(child=clamp, hscrollbar_policy=Gtk.PolicyType.NEVER, vexpand=True)

    def page_box(self):
        return Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10, margin_top=12, margin_bottom=24,
                       margin_start=18, margin_end=18)

    # ------------------------------------------------------------------ home
    def build_home(self):
        box = self.page_box()
        box.append(label("Featured", "cs-title"))
        row = Gtk.Box(spacing=12)
        for i, f in enumerate(catalog.FEATURED):
            if self.kids and not catalog.is_kid_safe(f["id"]):
                continue
            row.append(self.banner(i, f))
        fs = Gtk.ScrolledWindow(child=row, vscrollbar_policy=Gtk.PolicyType.NEVER, min_content_height=150)
        box.append(fs)

        if not self.kids:
            box.append(self.gaming_tile())

        box.append(label("Categories", "cs-title"))
        flow = Gtk.FlowBox(selection_mode=Gtk.SelectionMode.NONE, max_children_per_line=6, min_children_per_line=2,
                           column_spacing=10, row_spacing=10, homogeneous=True)
        for c in catalog.categories(self.kids):
            b = Gtk.Button(css_classes=["cs-cat"])
            bx = Gtk.Box(spacing=10)
            bx.append(Gtk.Image(icon_name=c["icon"], pixel_size=22))
            bx.append(label(c["name"], "cs-appname", wrap=False))
            b.set_child(bx)
            b.connect("clicked", lambda _b, k=c["key"]: self.open_category(k))
            flow.append(b)
        box.append(flow)

        # ---- Yathin OS 0.2.3: Yathin Office, all Yathin apps, everyday apps ----
        box.append(label("Yathin Office", "cs-title"))
        box.append(label("Write, Sheets and Slides install the first time you open them. Design is Maker 2.0.",
                         "cs-sub"))
        box.append(self.app_list(catalog.YATHIN_OFFICE))
        tile = Gtk.Box(spacing=14, css_classes=["cs-submit"], margin_top=12)
        tile.append(Gtk.Image(icon_name="yathin-os", pixel_size=40))
        tt = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, hexpand=True)
        tt.append(label("All Yathin apps", "cs-appname"))
        tt.append(label("Every Yathin Looops app: Fridge Chef, Plant Doc, Study Buddy, games and more", "cs-sub"))
        tile.append(tt)
        ab = Gtk.Button(label="See all", valign=Gtk.Align.CENTER, css_classes=["suggested-action", "pill"])
        ab.connect("clicked", lambda *_: self.open_yathin_apps())
        tile.append(ab)
        box.append(tile)
        box.append(label("Everyday apps", "cs-title"))
        box.append(label("The apps people use every day, one click each.", "cs-sub"))
        box.append(self.app_list([a for a in catalog.EVERYDAY if a["kid_safe"] or not self.kids]))

        self.community_box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10, visible=False)
        box.append(self.community_box)

        box.append(label("Essentials", "cs-title"))
        box.append(label("One click to install, open or remove." if not self.kids else
                         "Apps that are fine for kids.", "cs-sub"))
        box.append(self.app_list(catalog.essentials(self.kids)))

        if not self.kids:
            sub = Gtk.Box(spacing=14, css_classes=["cs-submit"], margin_top=18)
            sub.append(Gtk.Image(icon_name="list-add-symbolic", pixel_size=32))
            t = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, hexpand=True)
            t.append(label("Made an app?", "cs-appname"))
            t.append(label("Submit it to Cue Store. We check every app before it's listed under Community.", "cs-sub"))
            sub.append(t)
            b = Gtk.Button(label="Submit an app", valign=Gtk.Align.CENTER, css_classes=["suggested-action", "pill"])
            b.connect("clicked", lambda *_: self.open_submit())
            sub.append(b)
            box.append(sub)
        return self.scroller(box)

    def banner(self, i, f):
        app = norm({"id": f["id"]})
        b = Gtk.Button(css_classes=["cs-banner", "cs-feat%d" % i, "flat"])
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6)
        top = Gtk.Box(spacing=12)
        img = Gtk.Image()
        self.icons.apply(img, app, 56)
        top.append(img)
        tl = label(f["title"], "cs-btitle", wrap=True)
        tl.set_wrap_mode(0)  # whole words only
        top.append(tl)
        v.append(top)
        v.append(label(f["text"], wrap=True))
        b.set_child(v)
        b.connect("clicked", lambda *_: self.open_details(app))
        return b

    def gaming_tile(self):
        box = Gtk.Box(spacing=16, css_classes=["cs-gaming"], margin_top=16)
        box.append(Gtk.Image(icon_name="input-gaming-symbolic", pixel_size=48))
        t = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, hexpand=True, spacing=4)
        t.append(label("Gaming", "cs-btitle"))
        t.append(label("Steam (with Proton for Windows games) and Lutris, in one click.", wrap=True))
        box.append(t)
        self.gaming_btn = Gtk.Button(valign=Gtk.Align.CENTER, css_classes=["pill"])
        self.gaming_btn.connect("clicked", lambda *_: self.install_gaming())
        box.append(self.gaming_btn)
        self.update_gaming()
        return box

    def update_gaming(self):
        if not hasattr(self, "gaming_btn"):
            return
        missing = [i for i in catalog.GAMING if i not in self.installed]
        busy = any(i in self.busy for i in catalog.GAMING)
        if busy:
            self.gaming_btn.set_label("Installing\u2026")
        elif missing:
            self.gaming_btn.set_label("Install Steam + Lutris" if len(missing) == 2 else "Install the rest")
        else:
            self.gaming_btn.set_label("Open Steam")
        self.gaming_btn.set_sensitive(not busy)

    def install_gaming(self):
        missing = [i for i in catalog.GAMING if i not in self.installed]
        if not missing:
            backend.open_app({"id": backend.STEAM_ID, "source": "flatpak"})
            return
        apps = [norm({"id": i}) for i in missing]
        self.enqueue("install", apps, "Installing " + " + ".join(a["name"] for a in apps))

    def got_community(self, apps):
        if not isinstance(apps, list):
            return
        self.community = [norm(a) for a in apps if not self.kids or a.get("kid_safe")]
        if not self.community:
            return
        self.community_box.append(label("Community", "cs-title"))
        self.community_box.append(label("Apps from independent developers, checked by the Yathin OS team.", "cs-sub"))
        self.community_box.append(self.app_list(self.community))
        self.community_box.set_visible(True)

    # ------------------------------------------------------------------ lists and buttons
    def app_list(self, apps):
        lb = Gtk.ListBox(selection_mode=Gtk.SelectionMode.NONE, css_classes=["boxed-list", "cs-list"])
        for app in apps:
            lb.append(self.app_row(norm(app)))
        lb.connect("row-activated", lambda _l, r: self.launch_yathin(r.app) if r.app.get("source") == "yathin"
                   else self.open_details(r.app))
        return lb

    def launch_yathin(self, app):
        """Yathin OS launchers: open them (the big ones show "Installing <name>…" the first time)."""
        try:
            info = Gio.DesktopAppInfo.new(app["id"])
            if info is not None:
                info.launch([], None)
                return
        except Exception:
            pass
        self.toasts.add_toast(Adw.Toast(title="%s isn't available" % app["name"]))

    def open_yathin_apps(self):
        box = self.page_box()
        box.append(label("All Yathin apps", "cs-title"))
        box.append(label("Made by Yathin Looops. They open in their own window; some work offline after the "
                         "first visit.", "cs-sub"))
        box.append(self.app_list(catalog.yathin_apps()))
        self.show_page("yathin-apps", self.scroller(box))

    def app_row(self, app):
        row = Gtk.ListBoxRow(activatable=True)
        row.app = app
        h = Gtk.Box(spacing=14, margin_top=10, margin_bottom=10, margin_start=12, margin_end=12)
        img = Gtk.Image()
        self.icons.apply(img, app, 48)
        h.append(img)
        t = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, hexpand=True, valign=Gtk.Align.CENTER, spacing=2)
        t.append(label(app["name"], "cs-appname", lines=1))
        if app.get("summary"):
            t.append(label(app["summary"], "cs-sub", lines=2))
        h.append(t)
        acts = Gtk.Box(spacing=6, valign=Gtk.Align.CENTER)
        h.append(acts)
        self.action_boxes.append((acts, app))
        self.fill_actions(acts, app)
        row.set_child(h)
        return row

    def is_installed(self, app):
        if app.get("source") == "yathin":
            return True
        if app.get("source") == "apt":
            if app["id"] not in self.apt_installed:
                self.apt_installed[app["id"]] = backend.installed_apt(app["id"])
            return self.apt_installed[app["id"]]
        return app["id"] in self.installed

    def fill_actions(self, box, app, big=False):
        while box.get_first_child():
            box.remove(box.get_first_child())
        cls = ["pill"] if big else []
        if app.get("source") == "community":
            b = Gtk.Button(label="Open web app" if app.get("community_source") == "web" else "Download",
                           css_classes=cls + ["suggested-action"])
            b.connect("clicked", lambda *_: Gio.AppInfo.launch_default_for_uri(app["target"], None))
            box.append(b)
            return
        if app["id"] in self.busy:
            b = Gtk.Button(label=self.busy[app["id"]], sensitive=False, css_classes=cls)
            box.append(b)
            return
        if app.get("source") == "yathin":
            o = Gtk.Button(label="Open", css_classes=cls + ["suggested-action"])
            o.connect("clicked", lambda *_: self.launch_yathin(app))
            box.append(o)
            return
        if self.is_installed(app):
            o = Gtk.Button(label="Open", css_classes=cls + ["suggested-action"])
            o.connect("clicked", lambda *_: backend.open_app(app))
            r = Gtk.Button(icon_name="user-trash-symbolic", tooltip_text="Remove", css_classes=cls)
            if big:
                r.set_label("Remove")
            r.connect("clicked", lambda *_: self.confirm_remove(app))
            box.append(o)
            box.append(r)
        else:
            b = Gtk.Button(label="Install", css_classes=cls + ["suggested-action"])
            b.connect("clicked", lambda *_: self.install(app))
            box.append(b)

    def refresh_actions(self):
        alive = []
        for box, app in self.action_boxes:
            if box.get_root() is None and box is not getattr(self, "details_actions", None):
                continue
            self.fill_actions(box, app, big=box is getattr(self, "details_actions", None))
            alive.append((box, app))
        self.action_boxes = alive
        self.update_gaming()

    def refresh_installed(self, sync=False):
        def work():
            return backend.installed_flatpaks()

        def done(s):
            if isinstance(s, set):
                self.installed = s
            self.apt_installed = {}
            if not sync:
                self.refresh_actions()
                self.fill_installed()
        if sync:
            done(work())
        else:
            bg(work, done)

    # ------------------------------------------------------------------ installs
    def install(self, app):
        if app.get("source") == "apt" and app["id"] == "waydroid":
            self.android_note(lambda: self.enqueue("install", [app], "Installing Android support"))
            return
        self.enqueue("install", [app], "Installing " + app["name"])

    def confirm_remove(self, app):
        d = Adw.MessageDialog(transient_for=self.win, heading="Remove %s?" % app["name"],
                              body="Its settings in your home folder stay, so you can reinstall it later.")
        d.add_response("cancel", "Cancel")
        d.add_response("remove", "Remove")
        d.set_response_appearance("remove", Adw.ResponseAppearance.DESTRUCTIVE)
        d.connect("response", lambda _d, r: r == "remove" and self.enqueue("remove", [app], "Removing " + app["name"]))
        d.present()

    def do_updates(self):
        self.enqueue("update", [], "Updating apps")

    def enqueue(self, action, apps, text):
        for a in apps:
            self.busy[a["id"]] = "Queued" if self.running else ("Installing\u2026" if action == "install" else
                                                                 "Removing\u2026" if action == "remove" else "Updating\u2026")
        self.queue.append((action, apps, text))
        self.refresh_actions()
        if not self.running:
            self.next_op()

    def next_op(self):
        if not self.queue:
            self.running = None
            self.prog_rev.set_reveal_child(False)
            return
        action, apps, text = self.queue.pop(0)
        self.running = (action, apps)
        for a in apps:
            self.busy[a["id"]] = "Installing\u2026" if action == "install" else "Removing\u2026" if action == "remove" \
                else "Updating\u2026"
        self.refresh_actions()
        self.prog_label.set_label(text)
        self.prog.set_fraction(0)
        self.prog.set_text(None)
        self.prog_rev.set_reveal_child(True)
        self.pulse = GLib.timeout_add(250, self._pulse)
        self._got_pct = False
        source = "apt" if apps and apps[0].get("source") == "apt" else "flatpak"
        op = backend.Operation(action, [a["id"] for a in apps], source,
                               lambda f, t: idle(self.on_progress, f, t),
                               lambda ok, msg: idle(self.on_done, action, apps, text, ok, msg))
        op.start()

    def _pulse(self):
        if not self._got_pct:
            self.prog.pulse()
        return self.running is not None

    def on_progress(self, frac, text):
        if frac is not None:
            self._got_pct = True
            self.prog.set_fraction(max(0.0, min(1.0, frac)))
        if text:
            self.prog.set_show_text(True)
            self.prog.set_text(text[:80])

    def on_done(self, action, apps, text, ok, msg):
        for a in apps:
            self.busy.pop(a["id"], None)
        if ok:
            done = {"install": "installed", "remove": "removed", "update": "updated"}[action]
            names = " + ".join(a["name"] for a in apps) or "Your apps"
            self.toasts.add_toast(Adw.Toast(title="%s %s" % (names, done), timeout=4))
            if action == "install" and any(a["id"] == backend.STEAM_ID for a in apps):
                written = False
                try:
                    written = backend.preset_steam_proton()
                except OSError:
                    pass
                self.steam_note(written)
        else:
            self.toasts.add_toast(Adw.Toast(title="Couldn't finish: %s" % (msg or text), timeout=6))
        self.running = None
        self.refresh_installed()
        self.next_op()

    def steam_note(self, written):
        body = catalog.STEAM_NOTE
        if written:
            body = ("Steam Play (Proton) is set to on for all titles. If Steam ever turns it off: " + catalog.STEAM_NOTE)
        d = Adw.MessageDialog(transient_for=self.win, heading="Steam is ready", body=body)
        d.add_response("ok", "Got it")
        d.add_response("open", "Open Steam")
        d.set_response_appearance("open", Adw.ResponseAppearance.SUGGESTED)
        d.connect("response", lambda _d, r: r == "open" and backend.open_app({"id": backend.STEAM_ID}))
        d.present()

    def android_note(self, go):
        d = Adw.MessageDialog(
            transient_for=self.win, heading="Install Android support?",
            body="This installs Waydroid from the Waydroid project's free repository and downloads Android "
                 "(about 1 GB). Android support needs a compatible kernel and graphics, so it may not work on "
                 "every PC.")
        d.add_response("cancel", "Not now")
        d.add_response("go", "Install")
        d.set_response_appearance("go", Adw.ResponseAppearance.SUGGESTED)
        d.connect("response", lambda _d, r: r == "go" and go())
        d.present()

    # ------------------------------------------------------------------ navigation
    def show_page(self, name, widget):
        old = self.pages.get_child_by_name(name)
        if old:
            self.pages.remove(old)
        self.pages.add_named(widget, name)
        cur = self.pages.get_visible_child_name()
        if cur != name:
            self.history.append(cur)
        self.pages.set_visible_child_name(name)
        self.back.set_visible(True)
        self.title.set_visible(False)

    def go_back(self):
        prev = self.history.pop() if self.history else "main"
        self.pages.set_visible_child_name(prev)
        if prev == "main":
            self.history.clear()
            self.back.set_visible(False)
            self.title.set_visible(True)

    # ------------------------------------------------------------------ search
    def build_search(self):
        box = self.page_box()
        self.search_entry = Gtk.SearchEntry(placeholder_text="Search apps and games")
        self.search_entry.connect("activate", lambda e: self.run_search(e.get_text()))
        self.search_entry.connect("search-changed", lambda e: len(e.get_text()) > 2 and self.run_search(e.get_text()))
        box.append(self.search_entry)
        self.search_status = label("Search Flathub's thousands of apps.", "cs-sub")
        box.append(self.search_status)
        self.search_results = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        box.append(self.search_results)
        return self.scroller(box)

    def open_search(self, text):
        if self.kids:
            return
        self.stack.set_visible_child_name("search")
        self.search_entry.set_text(text)
        self.run_search(text)

    def run_search(self, text):
        text = text.strip()
        if not text:
            return
        self._search_seq = getattr(self, "_search_seq", 0) + 1
        seq = self._search_seq
        self.search_status.set_label("Searching for \u201c%s\u201d\u2026" % text)

        def work():
            local = catalog.search_local(text, self.kids)
            comm = [c for c in self.community if text.lower() in (c["name"] + " " + c["summary"]).lower()]
            hits = flathub.search(text)
            seen, out = set(), []
            for h in local + comm + hits:
                if h.get("app_id", h.get("id")) not in seen:
                    seen.add(h.get("app_id", h.get("id")))
                    out.append(h)
            return catalog.filter_results(out, self.kids)[:40]

        def done(res):
            if seq != self._search_seq:
                return
            while self.search_results.get_first_child():
                self.search_results.remove(self.search_results.get_first_child())
            if isinstance(res, Exception) or not res:
                self.search_status.set_label("No apps found for \u201c%s\u201d." % text)
                return
            self.search_status.set_label("%d results for \u201c%s\u201d" % (len(res), text))
            self.search_results.append(self.app_list(res))
        bg(work, done)

    # ------------------------------------------------------------------ category
    def open_category(self, key):
        cat = next((c for c in catalog.categories(self.kids) if c["key"] == key), None)
        if not cat:
            return
        box = self.page_box()
        box.append(label(cat["name"], "cs-bigname"))
        holder = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        box.append(holder)
        self.show_page("category", self.scroller(box))
        if cat["flathub"] is None:
            holder.append(self.app_list(catalog.KIDS))
            return
        spin = Gtk.Spinner(spinning=True, margin_top=30)
        holder.append(spin)
        main, sub = cat["flathub"]

        def done(res):
            holder.remove(spin)
            extra = [c for c in self.community if c.get("category") == cat["name"]]
            res = extra + (res if isinstance(res, list) else [])
            if not res:
                holder.append(label("Can't reach Flathub right now. Check your internet connection.", "cs-sub"))
                return
            holder.append(self.app_list(res))
        bg(lambda: flathub.category(main, sub), done)

    # ------------------------------------------------------------------ details
    def open_details(self, app):
        app = norm(app)
        if self.kids and not catalog.is_kid_safe(app["id"]) and not app.get("kid_safe"):
            self.toasts.add_toast(Adw.Toast(title="That app isn't available in Kids Mode"))
            return
        box = self.page_box()
        head = Gtk.Box(spacing=20, margin_top=8)
        img = Gtk.Image()
        self.icons.apply(img, app, 112)
        head.append(img)
        info = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4, hexpand=True, valign=Gtk.Align.CENTER)
        name_l = label(app["name"], "cs-bigname")
        dev_l = label(app.get("developer") or "", "cs-sub")
        info.append(name_l)
        info.append(dev_l)
        pills = Gtk.Box(spacing=6, margin_top=4)
        src = {"apt": "Debian package", "community": "Community"}.get(app.get("source"), "Flathub")
        pills.append(label(src, "cs-pill", wrap=False))
        if catalog.is_kid_safe(app["id"]) or app.get("kid_safe"):
            pills.append(label("Kid-safe", "cs-pill", wrap=False))
        if app.get("age"):
            pills.append(label("Age: " + app["age"], "cs-pill", wrap=False))
        info.append(pills)
        head.append(info)
        self.details_actions = Gtk.Box(spacing=8, valign=Gtk.Align.CENTER)
        self.fill_actions(self.details_actions, app, big=True)
        self.action_boxes.append((self.details_actions, app))
        head.append(self.details_actions)
        box.append(head)
        summary_l = label(app.get("summary") or "", "cs-appname")
        summary_l.set_margin_top(14)
        box.append(summary_l)
        shots = Gtk.Box(spacing=12)
        box.append(Gtk.ScrolledWindow(child=shots, vscrollbar_policy=Gtk.PolicyType.NEVER, visible=False))
        desc_l = label(app.get("description") or "")
        desc_l.set_selectable(True)
        box.append(desc_l)
        facts = label("", "cs-sub")
        box.append(facts)
        if app["id"] == "waydroid":
            desc_l.set_label("Waydroid runs a full Android system in a window, so you can install Android apps "
                             "(.apk files) on Yathin OS. It comes from the Waydroid project's own repository and "
                             "downloads Android (about 1 GB) when you install it.\n\nHonest note: Android support needs "
                             "a compatible kernel (binder) and graphics, so it may not work on every PC. "
                             "Double-click an .apk in Files to install it once Waydroid is set up.")
            dev_l.set_label("Waydroid project")
        self.show_page("details", self.scroller(box, 900))
        if app.get("source") in ("apt", "community"):
            if app.get("source") == "community":
                facts.set_label("By %s \u00b7 %s" % (app.get("developer", ""), app.get("website", "")))
            return

        def done(d):
            if not isinstance(d, dict) or not d.get("found"):
                if not app.get("description"):
                    desc_l.set_label("Details aren't available right now. Check your internet connection.")
                return
            name_l.set_label(d["name"])
            dev_l.set_label(d["developer"])
            if d["summary"]:
                summary_l.set_label(d["summary"])
            desc_l.set_label(d["description"])
            bits = [b for b in ("Version " + d["version"] if d["version"] else "", d["license"],
                                "Flathub ID " + app["id"]) if b]
            facts.set_label(" \u00b7 ".join(bits))
            if d["screenshots"]:
                shots.get_parent().get_parent().set_visible(True)
                for u in d["screenshots"]:
                    pic = Gtk.Picture(can_shrink=True, css_classes=["cs-shot"])
                    pic.set_size_request(420, 236)
                    shots.append(pic)
                    bg(lambda u=u: flathub.icon_file(u), lambda p, pic=pic: isinstance(p, str) and pic.set_filename(p))
        bg(lambda: flathub.details(app["id"]), done)

    # ------------------------------------------------------------------ installed
    def build_installed(self):
        box = self.page_box()
        top = Gtk.Box(spacing=12)
        top.append(label("Installed apps", "cs-bigname"))
        sp = Gtk.Box(hexpand=True)
        top.append(sp)
        self.upd_btn = Gtk.Button(label="Updates", css_classes=["pill", "suggested-action"], valign=Gtk.Align.CENTER)
        self.upd_btn.connect("clicked", lambda *_: self.do_updates())
        top.append(self.upd_btn)
        box.append(top)
        self.upd_label = label("Checking for updates\u2026", "cs-sub")
        box.append(self.upd_label)
        self.inst_holder = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        box.append(self.inst_holder)
        self.fill_installed()
        return self.scroller(box)

    def fill_installed(self):
        if not hasattr(self, "inst_holder"):
            return
        while self.inst_holder.get_first_child():
            self.inst_holder.remove(self.inst_holder.get_first_child())
        apps = []
        for app_id, name, ver in backend.installed_info():
            a = norm({"id": app_id, "name": catalog.get(app_id)["name"] if catalog.get(app_id) else name,
                      "summary": ("Version " + ver) if ver else ""})
            if self.kids and not catalog.is_kid_safe(app_id):
                continue
            apps.append(a)
        way = norm({"id": "waydroid"})
        if not self.kids and self.is_installed(way):
            apps.append(way)
        if apps:
            self.inst_holder.append(self.app_list(apps))
        else:
            self.inst_holder.append(label("No store apps yet. Find some on the Home page.", "cs-sub"))

        def done(u):
            if not isinstance(u, list):
                return
            self.upd_label.set_label("%d update%s ready" % (len(u), "" if len(u) == 1 else "s") if u
                                     else "Everything is up to date.")
        bg(backend.updates_available, done)

    # ------------------------------------------------------------------ submit an app
    def open_submit(self):
        if self.kids:
            return
        box = self.page_box()
        box.append(label("Submit an app", "cs-bigname"))
        box.append(label("Tell us about your app. The Yathin OS team checks every submission before it's listed "
                         "under Community; nothing is published automatically.", "cs-sub"))
        f = {}

        def group(title):
            g = Adw.PreferencesGroup(title=title, margin_top=10)
            box.append(g)
            return g

        def entry(g, key, title):
            r = Adw.EntryRow(title=title)
            g.add(r)
            f[key] = r
            return r

        g = group("About the app")
        entry(g, "name", "App name")
        entry(g, "short", "Short description (one line)")
        cat = Adw.ComboRow(title="Category", model=Gtk.StringList.new(submit.CATEGORIES))
        g.add(cat)
        age = Adw.ComboRow(title="Age rating", model=Gtk.StringList.new(submit.AGES))
        g.add(age)
        box.append(label("Full description", "cs-appname"))
        tv = Gtk.TextView(wrap_mode=Gtk.WrapMode.WORD_CHAR, top_margin=10, bottom_margin=10, left_margin=10,
                          right_margin=10, css_classes=["card"])
        tv.set_size_request(-1, 120)
        box.append(tv)

        g = group("Where it installs from")
        src = Adw.ComboRow(title="Source", model=Gtk.StringList.new([t for _, t in submit.SOURCES]))
        g.add(src)
        tgt = entry(g, "target", "Flathub app ID")
        src.connect("notify::selected", lambda r, _p: tgt.set_title(submit.SOURCES[r.get_selected()][1]))

        g = group("Pictures")
        files = {"icon": None, "shots": []}
        icon_row = Adw.ActionRow(title="Icon", subtitle="PNG, 512 KB max")
        ib = Gtk.Button(label="Choose\u2026", valign=Gtk.Align.CENTER)
        icon_row.add_suffix(ib)
        g.add(icon_row)
        shot_row = Adw.ActionRow(title="Screenshots", subtitle="Up to 3, PNG or JPEG, 1 MB each")
        sb = Gtk.Button(label="Add\u2026", valign=Gtk.Align.CENTER)
        cb = Gtk.Button(icon_name="edit-clear-symbolic", valign=Gtk.Align.CENTER, tooltip_text="Clear")
        shot_row.add_suffix(sb)
        shot_row.add_suffix(cb)
        g.add(shot_row)

        def pick(multi, cb_done):
            dlg = Gtk.FileChooserNative(title="Choose a picture", transient_for=self.win,
                                        action=Gtk.FileChooserAction.OPEN, select_multiple=multi)
            flt = Gtk.FileFilter(name="Pictures")
            for m in (["image/png"] if not multi else ["image/png", "image/jpeg"]):
                flt.add_mime_type(m)
            dlg.add_filter(flt)

            def resp(d, r):
                if r == Gtk.ResponseType.ACCEPT:
                    fl = d.get_files()
                    cb_done([fl.get_item(i).get_path() for i in range(fl.get_n_items())])
                d.destroy()
            dlg.connect("response", resp)
            dlg.show()
            self._dlg = dlg

        def set_icon(paths):
            files["icon"] = paths[0] if paths else None
            icon_row.set_subtitle(os.path.basename(files["icon"]) if files["icon"] else "PNG, 512 KB max")

        def add_shots(paths):
            files["shots"] = (files["shots"] + paths)[:3]
            shot_row.set_subtitle(", ".join(os.path.basename(p) for p in files["shots"]) or "Up to 3")
        ib.connect("clicked", lambda *_: pick(False, set_icon))
        sb.connect("clicked", lambda *_: pick(True, add_shots))
        cb.connect("clicked", lambda *_: (files.__setitem__("shots", []), shot_row.set_subtitle("Up to 3, PNG or JPEG, 1 MB each")))

        g = group("Developer")
        entry(g, "dev", "Developer name")
        entry(g, "email", "Email (we only use it about this app)")
        entry(g, "website", "Website (https://)")
        owns = Gtk.CheckButton(label="I own this app or have the right to publish it", margin_top=12)
        box.append(owns)
        err = label("", "cs-err")
        box.append(err)
        send_b = Gtk.Button(label="Send for review", css_classes=["suggested-action", "pill"],
                            halign=Gtk.Align.START, margin_top=6)
        box.append(send_b)

        def form():
            buf = tv.get_buffer()
            return {"name": f["name"].get_text(), "short": f["short"].get_text(),
                    "full": buf.get_text(buf.get_start_iter(), buf.get_end_iter(), False),
                    "category": submit.CATEGORIES[cat.get_selected()], "age": submit.AGES[age.get_selected()],
                    "source": submit.SOURCES[src.get_selected()][0], "target": f["target"].get_text(),
                    "icon": files["icon"], "shots": files["shots"], "dev": f["dev"].get_text(),
                    "email": f["email"].get_text(), "website": f["website"].get_text(), "owns": owns.get_active()}

        def send(*_):
            data = form()
            for r in f.values():
                r.remove_css_class("error")
            errs = submit.validate(data)
            if errs:
                for k, _m in errs:
                    if k in f:
                        f[k].add_css_class("error")
                err.set_label("\n".join(m for _k, m in errs))
                return
            err.set_label("")
            send_b.set_sensitive(False)
            send_b.set_label("Sending\u2026")

            def done(r):
                send_b.set_sensitive(True)
                send_b.set_label("Send for review")
                if isinstance(r, Exception):
                    err.set_label(str(r))
                    return
                d = Adw.MessageDialog(transient_for=self.win, heading="Thanks! Your app is in review",
                                      body="Submission %s. If it's approved, it will show in Cue Store under "
                                           "Community." % r)
                d.add_response("ok", "Done")
                d.connect("response", lambda *_: self.go_back())
                d.present()
            bg(lambda: submit.send(data, submit.device_id(CONFIG_DIR)), done)
        send_b.connect("clicked", send)
        self.submit_form = (f, tv, files, owns, cat, age, src)
        self.show_page("submit", self.scroller(box, 760))

    def about(self):
        d = Adw.AboutWindow(transient_for=self.win, application_name="Cue Store", application_icon="yathin-cuestore",
                            version="1.0", developer_name="Yathin Pedamallu",
                            website="https://yathinlooops.pages.dev/",
                            comments="The Yathin OS app store. Apps come from Flathub and Debian.")
        d.present()


def main(argv=None):
    p = argparse.ArgumentParser(prog="yathin-cuestore")
    p.add_argument("--page", default="")
    p.add_argument("--search", default="")
    p.add_argument("--details", default="")
    p.add_argument("--install", default="")
    p.add_argument("--kids", action="store_true")
    p.add_argument("--width", type=int, default=1100)
    p.add_argument("--height", type=int, default=780)
    args, _rest = p.parse_known_args(argv)
    return CueStore(args).run([sys.argv[0]])


if __name__ == "__main__":
    sys.exit(main())
