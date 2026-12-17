"""Your account: name, picture and login options (shared by Welcome and Yathin Settings).

Reads and writes through AccountsService on the system D-Bus (the user may change their own
name and picture; the auto-login switch asks for the admin password). Falls back to the
passwd entry and ~/.face when AccountsService isn't there.
GTK4 + libadwaita 1.2. Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import pwd
import re
import shutil

import yathinos_common as yc

import gi
gi.require_version("Gtk", "4.0")
gi.require_version("Adw", "1")
from gi.repository import Adw, Gdk, Gio, GLib, Gtk  # noqa: E402

ACC = "org.freedesktop.Accounts"
LIVE_TEXT = ("You're trying Yathin OS from USB, so nothing is saved. "
             "Install Yathin OS to get your own login and keep your settings.")


class Account:
    def __init__(self):
        self.uid = os.getuid()
        pw = pwd.getpwuid(self.uid)
        self.username = pw.pw_name
        self.real_name = (pw.pw_gecos or "").split(",")[0]
        self.icon = os.path.expanduser("~/.face") if os.path.exists(os.path.expanduser("~/.face")) else ""
        self.autologin = None
        self.proxy = None
        try:
            bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, None)
            r = bus.call_sync(ACC, "/org/freedesktop/Accounts", ACC, "FindUserById",
                              GLib.Variant("(x)", (self.uid,)), GLib.VariantType("(o)"),
                              Gio.DBusCallFlags.NONE, 3000, None)
            path = r.unpack()[0]
            self.proxy = Gio.DBusProxy.new_sync(bus, Gio.DBusProxyFlags.NONE, None, ACC, path,
                                                ACC + ".User", None)
            v = self.proxy.get_cached_property("RealName")
            if v is not None and v.unpack():
                self.real_name = v.unpack()
            v = self.proxy.get_cached_property("IconFile")
            if v is not None and v.unpack() and os.path.exists(v.unpack()):
                self.icon = v.unpack()
            v = self.proxy.get_cached_property("AutomaticLogin")
            if v is not None:
                self.autologin = bool(v.unpack())
        except Exception:
            self.proxy = None
        if self.autologin is None:
            self.autologin = gdm_autologin_user() == self.username
        saved = yc.load_settings().get("display_name")
        if not self.real_name and saved:
            self.real_name = saved

    def display(self):
        return self.real_name or self.username

    def _call(self, method, sig, args, interactive=False, cb=None):
        if self.proxy is None:
            if cb:
                cb(False, "AccountsService isn't running")
            return False
        flags = Gio.DBusCallFlags.ALLOW_INTERACTIVE_AUTHORIZATION if interactive else Gio.DBusCallFlags.NONE

        def done(p, res):
            try:
                p.call_finish(res)
                ok, msg = True, ""
            except Exception as e:
                ok, msg = False, str(e)
            if cb:
                cb(ok, msg)
        self.proxy.call(method, GLib.Variant(sig, args), flags, 120000, None, done)
        return True

    def set_name(self, name, cb):
        yc.update_setting("display_name", name)
        self.real_name = name
        self._call("SetRealName", "(s)", (name,), True, cb)

    def set_icon(self, path, cb):
        face = os.path.expanduser("~/.face")
        try:   # ~/.face is read by GDM and many apps; always keep a copy
            if os.path.abspath(path) != os.path.abspath(face):
                shutil.copyfile(path, face)
        except OSError:
            pass
        self.icon = path

        def after(ok, msg):
            cb(True, "" if ok else "Saved as ~/.face")
        if not self._call("SetIconFile", "(s)", (path,), True, after):
            cb(True, "Saved as ~/.face")

    def set_autologin(self, on, cb):
        self._call("SetAutomaticLogin", "(b)", (on,), True, cb)


def gdm_autologin_user():
    try:
        txt = open("/etc/gdm3/daemon.conf").read()
    except OSError:
        return None
    if re.search(r"^\s*AutomaticLoginEnable\s*=\s*(true|1)", txt, re.M | re.I):
        m = re.search(r"^\s*AutomaticLogin\s*=\s*(\S+)", txt, re.M)
        return m.group(1) if m else None
    return None


def avatar_paintable(path):
    try:
        return Gdk.Texture.new_from_file(Gio.File.new_for_path(path))
    except Exception:
        return None


class AccountEditor(Gtk.Box):
    """The profile editor. toast(text) is called for messages; install_cb for the live session."""

    def __init__(self, toast, parent_window, compact=False):
        super().__init__(orientation=Gtk.Orientation.VERTICAL, spacing=14)
        self.toast = toast
        self.win = parent_window
        self.acc = Account()
        self.live = yc.live_session()
        self._chooser = None
        self._guard = False
        self.avatar = Adw.Avatar(size=96 if compact else 120, text=self.acc.display(), show_initials=True,
                                 halign=Gtk.Align.CENTER)
        self._load_icon()
        self.append(self.avatar)
        self.name_label = Gtk.Label(label=self.acc.display(), css_classes=["title-2"])
        self.append(self.name_label)
        self.append(Gtk.Label(label="Signed in as %s" % self.acc.username, css_classes=["dim-label"]))

        if self.live:
            box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL, spacing=12, css_classes=["card"],
                          margin_top=6)
            box.set_size_request(440, -1)
            lab = Gtk.Label(label=LIVE_TEXT, wrap=True, justify=Gtk.Justification.CENTER, max_width_chars=48,
                            margin_top=16, margin_start=16, margin_end=16)
            box.append(lab)
            b = Gtk.Button(label="Install Yathin OS", halign=Gtk.Align.CENTER, margin_bottom=16,
                           css_classes=["suggested-action", "pill"])
            b.connect("clicked", lambda *_: yc.launch_desktop("install-debian.desktop", ["install-debian"]))
            box.append(b)
            self.append(box)
            return

        lst = Gtk.ListBox(css_classes=["boxed-list"], selection_mode=Gtk.SelectionMode.NONE)
        lst.set_size_request(440, -1)
        self.name_row = Adw.EntryRow(title="Your name")
        self.name_row.set_text(self.acc.real_name or "")
        self.name_row.set_show_apply_button(True)
        self.name_row.connect("apply", self.on_name)
        lst.append(self.name_row)
        pic = Adw.ActionRow(title="Profile picture", subtitle="Shown on the login screen")
        pb = Gtk.Button(label="Choose…", valign=Gtk.Align.CENTER)
        pb.connect("clicked", self.on_pick)
        pic.add_suffix(pb)
        lst.append(pic)
        self.pw_row = Adw.ActionRow(title="Ask for my password when the laptop starts",
                                    subtitle="Recommended. Each person logs in to their own settings")
        self.pw_switch = Gtk.Switch(active=not self.acc.autologin, valign=Gtk.Align.CENTER)
        self.pw_switch.connect("notify::active", self.on_pw)
        self.pw_row.add_suffix(self.pw_switch)
        self.pw_row.set_activatable_widget(self.pw_switch)
        lst.append(self.pw_row)
        add = Adw.ActionRow(title="Add another person", subtitle="Everyone gets their own login and settings")
        ab = Gtk.Button(label="Add…", valign=Gtk.Align.CENTER)
        ab.connect("clicked", lambda *_: yc.spawn(["gnome-control-center", "user-accounts"]))
        add.add_suffix(ab)
        lst.append(add)
        self.append(lst)

    def _load_icon(self):
        if self.acc.icon:
            p = avatar_paintable(self.acc.icon)
            if p is not None:
                self.avatar.set_custom_image(p)

    def on_name(self, row):
        name = row.get_text().strip()
        if not name:
            return

        def done(ok, msg):
            self.toast("Name saved" if ok else "Saved for Yathin apps (system name unchanged)")
        self.acc.set_name(name, done)
        self.avatar.set_text(name)
        self.name_label.set_label(name)

    def on_pick(self, *_):
        ch = Gtk.FileChooserNative(title="Choose a profile picture", transient_for=self.win,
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
        path = f.get_path()

        def done(ok, msg):
            self.toast("Profile picture saved" + ((" (%s)" % msg) if msg else ""))
        self.acc.set_icon(path, done)
        self._load_icon()

    def on_pw(self, sw, _p):
        if self._guard:
            return
        want_password = sw.get_active()

        def done(ok, msg):
            if ok:
                self.toast("You'll log in with your password" if want_password else "Logs in automatically now")
            else:
                self._guard = True
                sw.set_active(not want_password)
                self._guard = False
                self.toast("Not changed (needs your password)")
        if not self.acc._call("SetAutomaticLogin", "(b)", (not want_password,), True, done):
            done(False, "")
