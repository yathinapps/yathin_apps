#!/usr/bin/env python3
"""Yathin Dev: programming languages in one click (GTK4 + libadwaita 1.2).

Shows which languages are installed, installs the others with one click (pkexec + apt), and writes
a "hello world" starter in ~/Code that opens in Code (Geany). Templates: a Discord bot (Python venv +
discord.py on demand) and a web app (Node.js, no downloads needed).

Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import shutil
import subprocess
import sys
import threading

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402
import dev_langs as dl  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk  # noqa: E402

CSS = """
.dev-hero { border-radius: 28px; padding: 22px; background: alpha(@accent_bg_color, 0.12); }
.dev-hero-title { font-size: 20pt; font-weight: 700; }
.dev-pill { border-radius: 999px; padding: 6px 18px; }
.dev-ok { color: #2e8b3e; font-weight: 700; }
.dev-badge { border-radius: 999px; padding: 2px 10px; background: alpha(#2e8b3e, 0.14); color: #2e8b3e;
             font-weight: 700; font-size: 9pt; }
.dev-badge-off { background: alpha(@window_fg_color, 0.08); color: alpha(@window_fg_color, 0.7); }
.dev-tile { border-radius: 24px; padding: 16px; background: alpha(@accent_bg_color, 0.08); }
.dev-tile-title { font-size: 13pt; font-weight: 700; }
"""

ICONS = {"python": "text-x-python", "javascript": "text-x-javascript", "c": "text-x-csrc",
         "cpp": "text-x-c++src", "java": "text-x-java", "go": "text-x-go", "rust": "text-rust",
         "ruby": "text-x-ruby", "php": "application-x-php", "lua": "text-x-lua", "csharp": "text-x-csharp",
         "r": "text-x-r", "sqlite": "application-x-sqlite3", "perl": "application-x-perl",
         "bash": "application-x-shellscript"}


def editor_cmd(path):
    for e in ("geany", "gnome-text-editor"):
        if shutil.which(e):
            return [e, path]
    return ["xdg-open", path]


def open_in_editor(path):
    return yc.spawn(editor_cmd(path))


class DevWindow(Adw.ApplicationWindow):
    def __init__(self, app):
        super().__init__(application=app, title="Yathin Dev")
        self.set_default_size(980, 820)
        self.toasts = Adw.ToastOverlay()
        root = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        hb = Adw.HeaderBar(title_widget=Adw.WindowTitle(title="Yathin Dev", subtitle="Code in any language"))
        for icon, tip, cb in (("utilities-terminal-symbolic", "Terminal (Command Prompt)", self.on_terminal),
                              ("folder-symbolic", "Open my Code folder", self.on_folder)):
            b = Gtk.Button(icon_name=icon, tooltip_text=tip)
            b.connect("clicked", lambda *_a, c=cb: c())
            hb.pack_end(b)
        root.append(hb)
        self.page = Adw.PreferencesPage(vexpand=True)
        root.append(self.page)
        self.toasts.set_child(root)
        self.set_content(self.toasts)
        self.rows = {}
        self.busy = False
        self.build()

    def toast(self, t, timeout=3):
        self.toasts.add_toast(Adw.Toast(title=GLib.markup_escape_text(t), timeout=timeout))

    # ------------------------------------------------------------------ UI
    def build(self):
        g = Adw.PreferencesGroup()
        hero = Gtk.Box(spacing=18, css_classes=["dev-hero"], margin_bottom=6)
        hero.append(Gtk.Image(icon_name="yathin-dev", pixel_size=64))
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=4, valign=Gtk.Align.CENTER)
        v.append(Gtk.Label(label="Start coding", xalign=0, css_classes=["dev-hero-title"]))
        v.append(Gtk.Label(label="Pick a language and press Hello world: Yathin Dev writes a starter file in your "
                                 "Code folder and opens it in Code. Missing a language? Install it with one click.",
                           xalign=0, wrap=True, css_classes=["dim-label"]))
        hero.append(v)
        g.add(hero)
        self.page.add(g)

        cg = Adw.PreferencesGroup(title="Terminal")
        self.lang_row_t = Adw.ActionRow(title="Change coding language",
                                        subtitle=self.lang_subtitle(), activatable=True)
        self.lang_row_t.add_prefix(Gtk.Image(icon_name="utilities-terminal-symbolic", pixel_size=24))
        chg = Gtk.Button(label="Change…", valign=Gtk.Align.CENTER, css_classes=["dev-pill"])
        chg.connect("clicked", lambda *_: self.on_change_lang())
        self.lang_row_t.add_suffix(chg)
        self.lang_row_t.connect("activated", lambda *_: self.on_change_lang())
        cg.add(self.lang_row_t)
        self.page.add(cg)
        self.connect("notify::is-active", lambda *_: self.lang_row_t.set_subtitle(self.lang_subtitle()))

        tg = Adw.PreferencesGroup(title="Make something")
        tiles = Gtk.Box(spacing=14, homogeneous=True)
        tiles.append(self.template_tile("yathin-dev-discord", "Make a Discord bot",
                                        "Python + discord.py. Says hello and rolls dice", "discord"))
        tiles.append(self.template_tile("yathin-dev-web", "Make a web app",
                                        "Node.js server with a page and a tiny API", "web"))
        tg.add(tiles)
        self.page.add(tg)

        lg = Adw.PreferencesGroup(title="Languages",
                                  description="Installed ones are ready to use in the Terminal and in Code.")
        for row in dl.LANGS:
            lg.add(self.lang_row(row))
        self.page.add(lg)

    def template_tile(self, icon, title, sub, tid):
        b = Gtk.Button(css_classes=["dev-tile", "flat"])
        box = Gtk.Box(spacing=14)
        box.append(Gtk.Image(icon_name=icon, pixel_size=48, valign=Gtk.Align.CENTER))
        v = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=2, valign=Gtk.Align.CENTER)
        v.append(Gtk.Label(label=title, xalign=0, css_classes=["dev-tile-title"]))
        v.append(Gtk.Label(label=sub, xalign=0, wrap=True, css_classes=["dim-label"]))
        box.append(v)
        b.set_child(box)
        b.connect("clicked", lambda *_: self.on_template(tid))
        return b

    def lang_row(self, row):
        lid, name, sub = row[0], row[1], row[2]
        r = Adw.ActionRow(title=GLib.markup_escape_text(name), subtitle=GLib.markup_escape_text(sub))
        r.add_prefix(Gtk.Image(icon_name=ICONS.get(lid, "text-x-script"), pixel_size=32))
        badge = Gtk.Label(valign=Gtk.Align.CENTER, css_classes=["dev-badge"])
        inst = Gtk.Button(label="Install", valign=Gtk.Align.CENTER, css_classes=["suggested-action", "dev-pill"])
        inst.connect("clicked", lambda *_: self.on_install(lid))
        hello = Gtk.Button(label="Open hello world", valign=Gtk.Align.CENTER, css_classes=["dev-pill"])
        hello.connect("clicked", lambda *_: self.on_hello(lid))
        r.add_suffix(badge)
        r.add_suffix(inst)
        r.add_suffix(hello)
        self.rows[lid] = (r, badge, inst, hello)
        self.refresh(lid)
        return r

    def refresh(self, lid):
        r, badge, inst, hello = self.rows[lid]
        ok = dl.installed(lid)
        pk = dl.lang(lid)[4]
        badge.set_label("Installed" if ok else "Not installed")
        (badge.remove_css_class if ok else badge.add_css_class)("dev-badge-off")
        inst.set_visible(not ok and bool(pk))
        inst.set_sensitive(not self.busy)
        hello.set_sensitive(True)
        if not ok and pk:
            r.set_subtitle(GLib.markup_escape_text("%s · installs %s" % (dl.lang(lid)[2], ", ".join(pk))))

    # ------------------------------------------------------------------ actions
    def on_hello(self, lid):
        try:
            p = dl.write_hello(lid)
        except OSError as e:
            self.toast("Couldn't write the file: %s" % e)
            return
        open_in_editor(p)
        msg = "Opened %s" % p.replace(os.path.expanduser("~"), "~", 1)
        if not dl.installed(lid):
            msg += ". Install %s to run it" % dl.lang(lid)[1]
        else:
            msg += ". Run it: %s" % dl.lang(lid)[7]
        self.toast(msg, 6)

    def on_install(self, lid):
        if self.busy:
            return
        cmd = dl.install_cmd(lid)
        if not cmd:
            return
        self.busy = True
        _r, _b, inst, _h = self.rows[lid]
        inst.set_label("Installing…")
        for k in self.rows:
            self.rows[k][2].set_sensitive(False)
        self.toast("Installing %s… it asks for your password" % dl.lang(lid)[1], 5)

        def work():
            try:
                p = subprocess.run(cmd, capture_output=True, text=True, timeout=3600)
                ok, out = p.returncode == 0, (p.stdout + p.stderr).strip()[-200:]
            except Exception as e:  # noqa: BLE001
                ok, out = False, str(e)
            GLib.idle_add(done, ok, out)

        def done(ok, out):
            self.busy = False
            inst.set_label("Install")
            for k in self.rows:
                self.refresh(k)
            if ok and dl.installed(lid):
                self.toast("%s is installed" % dl.lang(lid)[1])
            elif "dismissed" in out.lower() or "not authorized" in out.lower():
                self.toast("Install cancelled")
            else:
                self.toast("Didn't finish. Check your internet and try again", 5)
            return False
        threading.Thread(target=work, daemon=True).start()

    def on_template(self, tid):
        try:
            folder, first = dl.make_template(tid)
        except OSError as e:
            self.toast("Couldn't make it: %s" % e)
            return
        open_in_editor(first)
        short = folder.replace(os.path.expanduser("~"), "~", 1)
        if tid == "web":
            self.toast("Made %s. In the Terminal: cd %s && npm start" % (short, short), 8)
            return
        self.toast("Made %s. Getting discord.py ready in the background…" % short, 5)

        def work():
            try:
                rc = subprocess.run(dl.discord_setup_cmd(folder), capture_output=True, timeout=900).returncode
            except Exception:  # noqa: BLE001
                rc = 1
            GLib.idle_add(lambda: (self.toast(
                "discord.py is ready. Put your token in .env, then run ./run.sh" if rc == 0 else
                "No internet right now: ./run.sh gets discord.py the first time you start the bot", 8), False)[1])
        threading.Thread(target=work, daemon=True).start()

    def lang_subtitle(self):
        try:
            import yathin_cli
            name = yathin_cli.lang_name(yathin_cli.current_lang())
        except Exception:  # noqa: BLE001
            name = "Python"
        return GLib.markup_escape_text("Now: %s · the Terminal shows it in the prompt. Same as typing yathin lang"
                                       % name)

    def on_change_lang(self):
        """Opens a Terminal running `yathin lang` (the language picker), then leaves a shell open there."""
        os.makedirs(dl.CODE_DIR, exist_ok=True)
        cmd = ["gnome-terminal", "--title=Change coding language", "--working-directory=" + dl.CODE_DIR, "--",
               "bash", "-c", "yathin lang; exec bash -i"]
        if not yc.spawn(cmd):
            yc.spawn(["x-terminal-emulator", "-e", "bash -c 'yathin lang; exec bash -i'"])

    def on_terminal(self):
        os.makedirs(dl.CODE_DIR, exist_ok=True)
        if not yc.spawn(["gnome-terminal", "--working-directory=" + dl.CODE_DIR]):
            yc.spawn(["x-terminal-emulator"])

    def on_folder(self):
        os.makedirs(dl.CODE_DIR, exist_ok=True)
        yc.open_url(Gio.File.new_for_path(dl.CODE_DIR).get_uri())


class App(Adw.Application):
    def __init__(self):
        super().__init__(application_id="org.yathinos.Dev", flags=Gio.ApplicationFlags.FLAGS_NONE)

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
        (self.props.active_window or DevWindow(self)).present()


def main(argv):
    yc.setup_app("yathin-dev")
    return App().run([argv[0]])


if __name__ == "__main__":
    sys.exit(main(sys.argv))
