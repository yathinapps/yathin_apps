"""Yathin Settings > Accounts: password, picture, "Require password at startup", and other people.

Changes that need root go through pkexec to two small allowlist helpers in /usr/lib/yathinos/login
(polkit actions org.yathinos.accounts.manage and org.yathinos.accounts.password). The picture is set
through AccountsService (yathin_account.Account), like the Welcome tour does.
GTK4 + libadwaita 1.2. Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops

Test hooks (no root needed): YATHIN_ACCOUNTS_DRYRUN=1 makes every helper call succeed without running
it; YATHIN_GDM_CONF / YATHIN_KIDS_LIST point at other files.
"""
import grp
import os
import pwd
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "login"))
import accountslib as al  # noqa: E402
import yathinos_common as yc  # noqa: E402

import gi  # noqa: E402
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk  # noqa: E402

HELPER = os.path.join(HERE, "login", "accounts-helper")
PASSWD = os.path.join(HERE, "login", "passwd-helper")
GDM_CONF = os.environ.get("YATHIN_GDM_CONF", "/etc/gdm3/daemon.conf")
KIDS_LIST = os.environ.get("YATHIN_KIDS_LIST", "/var/lib/yathinos/kids-users")
TYPE_LABELS = ["Standard", "Administrator", "Kids"]
TYPE_HELP = {"standard": "Uses apps and changes their own settings",
             "admin": "Can also install apps, add people and change sign-in settings",
             "kids": "Standard account with Kids Mode on: big icons and only the apps for kids"}
LIVE_TEXT = ("You're trying Yathin OS from USB, so there's no password yet and nothing is saved. "
             "Install Yathin OS to get your own sign-in.")


def esc(t):
    return GLib.markup_escape_text(t or "")


def autologin_user():
    try:
        return al.autologin_user(open(GDM_CONF).read())
    except OSError:
        return None


def kids_users():
    try:
        return {ln.strip() for ln in open(KIDS_LIST) if ln.strip()}
    except OSError:
        return set()


def is_admin(username):
    for g in ("sudo", "admin", "wheel"):
        try:
            if username in grp.getgrnam(g).gr_mem:
                return True
        except KeyError:
            pass
    return False


def people():
    """Everyone with a login on this laptop: [(username, full name, uid)]."""
    out = []
    for p in pwd.getpwall():
        if 1000 <= p.pw_uid < 60000 and not p.pw_shell.endswith(("nologin", "false")):
            out.append((p.pw_name, (p.pw_gecos or "").split(",")[0], p.pw_uid))
    return sorted(out, key=lambda x: x[2])


def account_type(username, kids=None):
    if username in (kids if kids is not None else kids_users()):
        return "Kids"
    return "Administrator" if is_admin(username) else "Standard"


def run_root(argv, stdin_text, cb):
    """Runs a helper through pkexec; cb(ok, message). Exit 126/127 = cancelled / not allowed."""
    if os.environ.get("YATHIN_ACCOUNTS_DRYRUN"):
        GLib.idle_add(lambda: (cb(True, "dry run: %s" % " ".join(argv)), False)[1])
        return
    try:
        p = Gio.Subprocess.new(["pkexec"] + argv, Gio.SubprocessFlags.STDIN_PIPE |
                               Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE)
    except GLib.Error as e:
        cb(False, e.message)
        return

    def done(proc, res):
        try:
            _ok, out, err = proc.communicate_utf8_finish(res)
        except GLib.Error as e:
            cb(False, e.message)
            return
        code = proc.get_exit_status()
        if code == 0:
            cb(True, (out or "").strip())
        elif code in (126, 127):
            cb(False, "Not changed (the password wasn't given)")
        else:
            cb(False, (err or "").strip().splitlines()[-1] if (err or "").strip() else "Something went wrong")
    p.communicate_utf8_async(stdin_text, None, done)


class FormDialog(Adw.Window):
    """A small modal form: rows in a boxed list, an error line, Cancel and a primary button."""

    def __init__(self, parent, title, action_label, rows, validate, submit):
        super().__init__(transient_for=parent, modal=True, title=title, default_width=440, resizable=False)
        self.validate, self.submit = validate, submit
        box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        hb = Adw.HeaderBar(show_end_title_buttons=False, show_start_title_buttons=False)
        cancel = Gtk.Button(label="Cancel")
        cancel.connect("clicked", lambda *_: self.close())
        hb.pack_start(cancel)
        self.ok = Gtk.Button(label=action_label, css_classes=["suggested-action"])
        self.ok.connect("clicked", self.on_ok)
        hb.pack_end(self.ok)
        box.append(hb)
        inner = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=10, margin_top=18, margin_bottom=18,
                        margin_start=18, margin_end=18)
        lst = Gtk.ListBox(css_classes=["boxed-list"], selection_mode=Gtk.SelectionMode.NONE)
        for r in rows:
            lst.append(r)
        inner.append(lst)
        self._rows = rows
        self.err = Gtk.Label(xalign=0, wrap=True, css_classes=["error"], visible=False)
        inner.append(self.err)
        box.append(inner)
        self.set_content(box)

    def show_error(self, text):
        self.err.set_label(text or "")
        self.err.set_visible(bool(text))
        self.ok.set_sensitive(True)

    def on_ok(self, *_):
        problem = self.validate()
        if problem:
            self.show_error(problem)
            return
        self.ok.set_sensitive(False)
        self.err.set_visible(False)
        self.submit(self)


class AccountsPage(Gtk.ScrolledWindow):
    def __init__(self, toast, window_getter=None):
        super().__init__(hscrollbar_policy=Gtk.PolicyType.NEVER, vexpand=True)
        self.toast = toast
        self.win = window_getter or (lambda: self.get_root())
        self.live = yc.live_session() and not os.environ.get("YATHIN_ACCOUNTS_INSTALLED")
        pw = pwd.getpwuid(os.getuid())
        self.username = pw.pw_name
        self.real_name = (pw.pw_gecos or "").split(",")[0]
        self.acc = None
        try:
            from yathin_account import Account
            self.acc = Account()
            self.real_name = self.acc.real_name or self.real_name
        except Exception:
            pass
        self._guard = False
        self._chooser = None
        self.page = Adw.PreferencesPage()
        self.set_child(self.page)
        self.build()
        demo = os.environ.get("YATHIN_ACCOUNTS_DEMO")      # screenshots: open a dialog by itself
        if demo in ("add", "password"):
            GLib.timeout_add(900, lambda: (self.demo(demo), False)[1])

    def demo(self, which):
        if which == "password":
            self.on_password()
            return
        d = self.on_add()
        rows = d._rows
        rows[0].set_text("Yathin Pedamallu")
        rows[2].set_selected(2)
        rows[3].set_text("secret")

    # ------------------------------------------------------------------ layout
    def build(self):
        head = Adw.PreferencesGroup()
        hb = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=6, halign=Gtk.Align.CENTER, margin_bottom=6)
        self.avatar = Adw.Avatar(size=104, text=self.real_name or self.username, show_initials=True)
        self.load_icon()
        hb.append(self.avatar)
        hb.append(Gtk.Label(label=self.real_name or self.username, css_classes=["title-2"]))
        hb.append(Gtk.Label(label="%s · %s" % (account_type(self.username), self.username),
                            css_classes=["dim-label"]))
        head.add(hb)
        self.page.add(head)

        if self.live:
            lg = Adw.PreferencesGroup()
            row = Adw.ActionRow(title="Trying Yathin OS", subtitle=esc(LIVE_TEXT))
            row.add_prefix(Gtk.Image(icon_name="dialog-information-symbolic"))
            b = Gtk.Button(label="Install…", valign=Gtk.Align.CENTER, css_classes=["suggested-action"])
            b.connect("clicked", lambda *_: yc.launch_desktop("install-debian.desktop", ["install-debian"]))
            row.add_suffix(b)
            lg.add(row)
            self.page.add(lg)

        g = Adw.PreferencesGroup(title="Your account")
        r = Adw.ActionRow(title="Password", subtitle="Change the password you sign in with")
        b = Gtk.Button(label="Change…", valign=Gtk.Align.CENTER)
        b.connect("clicked", self.on_password)
        r.add_suffix(b)
        r.set_sensitive(not self.live)
        g.add(r)
        r = Adw.ActionRow(title="Picture", subtitle="Shown on the sign-in and lock screens")
        b = Gtk.Button(label="Choose…", valign=Gtk.Align.CENTER)
        b.connect("clicked", self.on_pick)
        r.add_suffix(b)
        g.add(r)
        auto = autologin_user() == self.username
        r = Adw.ActionRow(title="Require password at startup",
                          subtitle="Recommended. When it's off, this laptop signs you in by itself")
        self.req = Gtk.Switch(active=not auto, valign=Gtk.Align.CENTER)
        self.req.connect("notify::active", self.on_require)
        r.add_suffix(self.req)
        r.set_activatable_widget(self.req)
        r.set_sensitive(not self.live)
        g.add(r)
        self.page.add(g)

        self.people_group = Adw.PreferencesGroup(title="Other people",
                                                 description="Everyone gets their own sign-in, files and settings")
        self.page.add(self.people_group)
        self.fill_people()

        lk = Adw.PreferencesGroup(title="Lock screen")
        r = Adw.ActionRow(title="Locks by itself",
                          subtitle="When the laptop sleeps, when you close the lid, after 10 minutes "
                                   "without use, and when you press Super+L")
        r.add_prefix(Gtk.Image(icon_name="system-lock-screen-symbolic"))
        b = Gtk.Button(label="Lock now", valign=Gtk.Align.CENTER)
        b.connect("clicked", lambda *_: yc.spawn(["loginctl", "lock-session"]))
        r.add_suffix(b)
        lk.add(r)
        self.page.add(lk)

    def fill_people(self):
        for r in getattr(self, "_people_rows", []):
            self.people_group.remove(r)
        self._people_rows = []
        kids = kids_users()
        for name, full, _uid in people():
            if name == self.username:
                continue
            r = Adw.ActionRow(title=esc(full or name), subtitle=esc("%s · %s" % (account_type(name, kids), name)))
            r.add_prefix(Adw.Avatar(size=36, text=full or name, show_initials=True))
            self.people_group.add(r)
            self._people_rows.append(r)
        add = Adw.ActionRow(title="Add another person",
                            subtitle="A standard, administrator or Kids account")
        add.add_prefix(Gtk.Image(icon_name="list-add-symbolic"))
        b = Gtk.Button(label="Add…", valign=Gtk.Align.CENTER, css_classes=["suggested-action"])
        b.connect("clicked", self.on_add)
        add.add_suffix(b)
        add.set_sensitive(not self.live)
        self.people_group.add(add)
        self._people_rows.append(add)

    def load_icon(self):
        path = (self.acc.icon if self.acc else "") or os.path.expanduser("~/.face")
        if path and os.path.exists(path):
            try:
                self.avatar.set_custom_image(Gdk.Texture.new_from_file(Gio.File.new_for_path(path)))
            except Exception:
                pass

    # ------------------------------------------------------------------ password
    def on_password(self, *_):
        new = Adw.PasswordEntryRow(title="New password")
        again = Adw.PasswordEntryRow(title="Type it again")

        def validate():
            return al.password_problem(new.get_text(), again.get_text())

        def submit(dlg):
            def done(ok, msg):
                if ok:
                    dlg.close()
                    self.toast("Password changed. Use it next time you sign in")
                else:
                    dlg.show_error(msg)
            run_root([PASSWD, "set"], new.get_text() + "\n", done)
        d = FormDialog(self.win(), "Change password", "Change", [new, again], validate, submit)
        d.present()
        return d

    # ------------------------------------------------------------------ picture
    def on_pick(self, *_):
        ch = Gtk.FileChooserNative(title="Choose a picture", transient_for=self.win(),
                                   action=Gtk.FileChooserAction.OPEN, accept_label="Use picture")
        f = Gtk.FileFilter()
        f.set_name("Pictures")
        for m in ("image/png", "image/jpeg", "image/webp", "image/gif"):
            f.add_mime_type(m)
        ch.add_filter(f)
        pics = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES)
        if pics and os.path.isdir(pics):
            try:
                ch.set_current_folder(Gio.File.new_for_path(pics))
            except Exception:
                pass
        ch.connect("response", self._picked)
        self._chooser = ch
        ch.show()

    def _picked(self, ch, resp):
        f = ch.get_file() if resp == Gtk.ResponseType.ACCEPT else None
        self._chooser = None
        if f is None or not f.get_path():
            return
        if self.acc is None:
            self.toast("Couldn't save the picture")
            return

        def done(ok, msg):
            self.toast("Picture saved" + ((" (%s)" % msg) if msg else ""))
        self.acc.set_icon(f.get_path(), done)
        self.load_icon()

    # ------------------------------------------------------------------ startup password
    def on_require(self, sw, _p):
        if self._guard:
            return
        want = sw.get_active()

        def done(ok, msg):
            if ok:
                self.toast("This laptop asks for your password at startup" if want else
                           "This laptop signs you in by itself at startup")
            else:
                self._guard = True
                sw.set_active(not want)
                self._guard = False
                self.toast(msg or "Not changed")
        run_root([HELPER, "autologin", "off" if want else "on"], "", done)

    # ------------------------------------------------------------------ add a person
    def on_add(self, *_):
        full = Adw.EntryRow(title="Name")
        user = Adw.EntryRow(title="Username")
        kind = Adw.ComboRow(title="Account type", model=Gtk.StringList.new(TYPE_LABELS))
        kind.set_subtitle(TYPE_HELP["standard"])
        pw1 = Adw.PasswordEntryRow(title="Password")
        pw2 = Adw.PasswordEntryRow(title="Type it again")
        state = {"auto": True}

        def name_changed(*_):
            if state["auto"]:
                state["setting"] = True
                user.set_text(al.suggest_username(full.get_text()))
                state["setting"] = False

        def user_changed(*_):
            if not state.get("setting"):
                state["auto"] = False
        full.connect("changed", name_changed)
        user.connect("changed", user_changed)
        kinds = list(al.TYPES)
        kind.connect("notify::selected", lambda r, _p: r.set_subtitle(TYPE_HELP[kinds[r.get_selected()]]))

        def validate():
            if not al.valid_full_name(full.get_text()):
                return "Type the person's name"
            u = user.get_text().strip()
            if not al.valid_username(u):
                return "Usernames use lowercase letters and numbers and start with a letter"
            try:
                pwd.getpwnam(u)
                return "Someone already uses the username %s" % u
            except KeyError:
                pass
            return al.password_problem(pw1.get_text(), pw2.get_text())

        def submit(dlg):
            k = kinds[kind.get_selected()]

            def done(ok, msg):
                if ok:
                    dlg.close()
                    self.toast("%s can now sign in%s" % (full.get_text().strip(),
                                                         " (Kids Mode turns on at their first sign-in)"
                                                         if k == "kids" else ""))
                    self.fill_people()
                else:
                    dlg.show_error(msg)
            run_root([HELPER, "adduser", user.get_text().strip(), k],
                     "%s\n%s\n" % (full.get_text().strip(), pw1.get_text()), done)
        d = FormDialog(self.win(), "Add a person", "Add", [full, user, kind, pw1, pw2], validate, submit)
        d.present()
        return d
