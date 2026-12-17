#!/usr/bin/env python3
"""Yathin Shield · Scam Guard: a small background agent (starts at login).

 - Checks what you copy (links, phone numbers, crypto wallets, gift-card or pressure messages)
   with offline heuristics and warns with a "Possible scam" notification + "Ask Yathin AI".
 - Warns when a remote-access app (AnyDesk, TeamViewer, RustDesk, UltraViewer...) starts or is
   downloaded/installed, and offers to close it.
 - Keeps the "Automatic" light/dark style in step with the time of day.
Low CPU: event driven clipboard + a 2 s clipboard poll, /proc scan every 5 s, no network.

  yathin-scam-guard            run the agent (once per user session)
  yathin-scam-guard --check T  print the offline verdict for text T
  yathin-scam-guard --stop     stop the running agent
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import hashlib
import json
import os
import re
import signal
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scam_check  # noqa: E402
import yathinos_common as yc  # noqa: E402

PIDFILE = os.path.join(yc.RUNTIME_DIR, "yathin-scam-guard.pid")
REMOTE_TOOLS = {   # process / file name fragment -> display name
    "anydesk": "AnyDesk", "teamviewer": "TeamViewer", "rustdesk": "RustDesk", "ultraviewer": "UltraViewer",
    "supremo": "Supremo", "screenconnect": "ScreenConnect", "connectwisecontrol": "ConnectWise Control",
    "aeroadmin": "AeroAdmin", "ammyy": "Ammyy Admin", "remotepc": "RemotePC", "splashtop": "Splashtop",
    "dwagent": "DWService", "zohoassist": "Zoho Assist", "logmein": "LogMeIn", "remoteutilities": "Remote Utilities",
    "getscreen": "Getscreen", "hoptodesk": "HopToDesk", "quickassist": "Quick Assist",
}
REMOTE_MSG = ("Nobody legit asks you to install this. Scammers do. "
              "Hang up if someone on the phone asked you.")


def remote_match(name):
    n = re.sub(r"[^a-z]", "", (name or "").lower())
    for k, v in REMOTE_TOOLS.items():
        if k in n:
            return v
    return None


class Notifier:
    """org.freedesktop.Notifications over D-Bus, with action buttons."""

    def __init__(self):
        from gi.repository import Gio
        self.Gio = Gio
        self.handlers = {}
        try:
            self.bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
            self.bus.signal_subscribe("org.freedesktop.Notifications", "org.freedesktop.Notifications",
                                      "ActionInvoked", "/org/freedesktop/Notifications", None,
                                      Gio.DBusSignalFlags.NONE, self._on_action)
        except Exception:
            self.bus = None

    def send(self, title, body, icon, actions):
        """actions: list of (key, label, callback)."""
        from gi.repository import GLib
        if self.bus is None:
            yc.notify(title, body, icon)
            return
        flat = []
        for k, label, _cb in actions:
            flat += [k, label]
        try:
            res = self.bus.call_sync(
                "org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications",
                "Notify", GLib.Variant("(susssasa{sv}i)", ("Yathin Shield", 0, icon, title, body, flat,
                                                          {"urgency": GLib.Variant("y", 2)}, 20000)),
                GLib.VariantType("(u)"), self.Gio.DBusCallFlags.NONE, 3000, None)
            nid = res.unpack()[0]
            self.handlers[nid] = {k: cb for k, _l, cb in actions}
            if len(self.handlers) > 50:
                self.handlers.pop(next(iter(self.handlers)))
        except Exception:
            yc.notify(title, body, icon)

    def _on_action(self, _bus, _sender, _path, _iface, _sig, params):
        nid, key = params.unpack()
        cb = self.handlers.get(nid, {}).get(key)
        if cb:
            try:
                cb()
            except Exception:
                pass


class Guard:
    def __init__(self):
        from gi.repository import GLib
        self.GLib = GLib
        self.notifier = Notifier()
        self.s = yc.load_settings()
        self.s_mtime = 0
        self.last_clip = None
        self.warned_pids = set()
        self.warned_files = set()
        self.monitors = []
        self.clip = None
        self.reading = False

    # ---------------------------------------------------------------- settings
    def settings(self):
        try:
            m = os.path.getmtime(yc.SETTINGS_FILE)
        except OSError:
            m = 0
        if m != self.s_mtime:
            self.s_mtime = m
            self.s = yc.load_settings()
        return self.s

    # ---------------------------------------------------------------- clipboard
    def start_clipboard(self):
        try:
            import gi
            gi.require_version("Gtk", "4.0")
            gi.require_version("Gdk", "4.0")
            from gi.repository import Gdk, Gtk
            Gtk.init()
            disp = Gdk.Display.get_default()
            if disp is None:
                return
            self.clip = disp.get_clipboard()
            self.clip.connect("changed", lambda *_: self.read_clip())
            self.GLib.timeout_add_seconds(2, self.poll_clip)
        except Exception as e:
            sys.stderr.write("Scam Guard: no clipboard (%s)\n" % e)

    def poll_clip(self):
        self.read_clip()
        return True

    def read_clip(self):
        if self.clip is None or self.reading or not self.settings().get("shield_clipboard", True):
            return
        self.reading = True
        try:
            self.clip.read_text_async(None, self._got_text)
        except Exception:
            self.reading = False

    def _got_text(self, clip, res):
        self.reading = False
        try:
            text = clip.read_text_finish(res)
        except Exception:
            return
        if not text:
            return
        h = hashlib.sha1(text.encode("utf-8", "replace")).hexdigest()
        if h == self.last_clip:
            return
        self.last_clip = h
        if len(text) < 6:
            return
        r = scam_check.analyze(text)
        if r["level"] == "low":
            return
        body = "%s risk. %s" % (r["level"].title(), " · ".join(r["reasons"][:3]))
        q = ("Is this a scam? Give a scam risk of Low, Medium or High with reasons and what I should do. "
             "My offline Scam Guard said: %s\n\nText I copied:\n%s" % (scam_check.summary(r), text[:1500]))
        self.notifier.send("Possible scam", body, "yathin-shield",
                           [("ask", "Ask Yathin AI", lambda: yc.spawn(["yathin-ai", "--ask", q])),
                            ("default", "Ask Yathin AI", lambda: yc.spawn(["yathin-ai", "--ask", q]))])

    # ---------------------------------------------------------------- remote access apps
    def scan_procs(self):
        if not self.settings().get("shield_remote", True):
            return True
        found = {}
        try:
            for d in os.listdir("/proc"):
                if not d.isdigit():
                    continue
                pid = int(d)
                try:
                    with open("/proc/%d/comm" % pid) as f:
                        comm = f.read().strip()
                    name = remote_match(comm)
                    if not name:
                        with open("/proc/%d/cmdline" % pid, "rb") as f:
                            arg0 = f.read(300).split(b"\0", 1)[0].decode("utf-8", "replace")
                        name = remote_match(os.path.basename(arg0))
                except OSError:
                    continue
                if name:
                    found.setdefault(name, []).append(pid)
        except OSError:
            return True
        for name, pids in found.items():
            new = [p for p in pids if p not in self.warned_pids]
            if not new:
                continue
            self.warned_pids.update(pids)
            self.warn_remote(name, "%s is running." % name, pids)
        alive = set()
        for p in self.warned_pids:
            if os.path.exists("/proc/%d" % p):
                alive.add(p)
        self.warned_pids = alive
        return True

    def warn_remote(self, name, what, pids=None):
        def close():
            for p in pids or []:
                try:
                    os.kill(p, signal.SIGTERM)
                except OSError:
                    pass
            yc.notify("%s closed" % name, "Good call. If someone is still on the phone, hang up.", "yathin-shield")
        q = ("Someone may have asked me to install or run %s, a remote-access app. Is this a scam? "
             "Explain the risk and what I should do." % name)
        actions = [("ask", "Ask Yathin AI", lambda: yc.spawn(["yathin-ai", "--ask", q]))]
        if pids:
            actions.insert(0, ("close", "Close it", close))
        self.notifier.send("Careful: %s" % what, REMOTE_MSG, "yathin-shield", actions)

    def watch_installs(self):
        from gi.repository import Gio
        dirs = [os.path.expanduser("~/Downloads"), os.path.expanduser("~/.local/share/applications"),
                "/usr/share/applications", "/opt", "/usr/bin"]
        for d in dirs:
            if not os.path.isdir(d):
                continue
            try:
                mon = Gio.File.new_for_path(d).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, None)
                mon.connect("changed", self.on_file)
                self.monitors.append(mon)
            except Exception:
                pass

    def on_file(self, _mon, f, other, event):
        from gi.repository import Gio
        if event not in (Gio.FileMonitorEvent.CREATED, Gio.FileMonitorEvent.MOVED_IN,
                         Gio.FileMonitorEvent.RENAMED):
            return
        if not self.settings().get("shield_remote", True):
            return
        g = other if (event == Gio.FileMonitorEvent.RENAMED and other is not None) else f
        base = g.get_basename() or ""
        if base.endswith((".crdownload", ".part", ".tmp")):
            return
        name = remote_match(base)
        if name and base not in self.warned_files:
            self.warned_files.add(base)
            self.warn_remote(name, "%s was downloaded or installed." % name)

    # ---------------------------------------------------------------- automatic style
    def style_tick(self):
        if self.settings().get("style") == "auto":
            yc.apply_style("auto")
        return True

    def run(self):
        from gi.repository import GLib
        loop = GLib.MainLoop()
        self.start_clipboard()
        self.watch_installs()
        GLib.timeout_add_seconds(5, self.scan_procs)
        GLib.timeout_add_seconds(300, self.style_tick)
        GLib.idle_add(lambda: (self.style_tick(), self.scan_procs(), False)[2])
        GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGTERM, lambda *_: (loop.quit(), False)[1])
        GLib.unix_signal_add(GLib.PRIORITY_DEFAULT, signal.SIGINT, lambda *_: (loop.quit(), False)[1])
        loop.run()


def running_pid():
    try:
        pid = int(open(PIDFILE).read().strip())
        os.kill(pid, 0)
        with open("/proc/%d/cmdline" % pid, "rb") as f:
            if b"scam_guard" not in f.read():
                return None
        return pid
    except Exception:
        return None


def main(argv):
    if "--check" in argv:
        i = argv.index("--check")
        text = " ".join(argv[i + 1:]) or sys.stdin.read()
        print(json.dumps(scam_check.analyze(text), indent=2))
        return 0
    if "--stop" in argv:
        pid = running_pid()
        if pid:
            os.kill(pid, signal.SIGTERM)
        return 0
    if "--status" in argv:
        print(json.dumps({"running": bool(running_pid())}))
        return 0
    if running_pid():
        return 0
    yc.setup_app("yathin-scam-guard")
    try:
        os.nice(10)
    except OSError:
        pass
    os.makedirs(yc.RUNTIME_DIR, exist_ok=True)
    with open(PIDFILE, "w") as f:
        f.write(str(os.getpid()))
    try:
        Guard().run()
    finally:
        try:
            if open(PIDFILE).read().strip() == str(os.getpid()):
                os.remove(PIDFILE)
        except OSError:
            pass
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
