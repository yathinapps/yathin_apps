#!/usr/bin/env python3
"""Yathin OS live wallpaper (Xorg session): animates the chosen wallpaper behind all windows.

GNOME 43 has no video wallpapers, so this draws in a GTK3 desktop-type window per monitor
(below every window, no input, not in the dock, Alt+Tab or the overview), like the DING
desktop-icons extension. Frames are rendered at a small internal size with cairo (wallanim.py)
and scaled up, at 20 fps (8 fps in a virtual machine). It pauses when a maximized or fullscreen window covers the desktop,
when the screen is locked or idle, in Power Saver mode, and on battery (setting). If anything fails it hides itself
and GNOME's static PNG of the same wallpaper shows instead.

  yathin-live-wallpaper                 run (once per session; autostart)
  yathin-live-wallpaper --stop          stop it
  yathin-live-wallpaper --design ID [--dark] [--force] [--measure SECONDS]   (tests)
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import signal
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402

PIDFILE = os.path.join(yc.RUNTIME_DIR, "yathin-live-wallpaper.pid")
FPS = 20
VM_FPS = 8                # 0.2.7: in a virtual machine (software drawing, 2 CPUs) the full-screen redraw is costly
IDLE_PAUSE_MS = 3 * 60 * 1000
LOW_BATTERY = 20          # percent: below this, on battery, the animation pauses (0.2.2 paused on any battery)


SHELL_SLOW_S = 2.0        # gnome-shell watchdog: a D-Bus ping slower than this counts as a stall
SHELL_STRIKES = 3         # stalls in a row before the animation turns itself off for this session
OFF_MARK = "yathin-live-wallpaper.off"


def in_vm():
    """True in a virtual machine (VirtualBox, QEMU, VMware, Hyper-V ...), where frames are drawn in software."""
    try:
        import subprocess
        return subprocess.run(["systemd-detect-virt", "--vm", "--quiet"], timeout=3).returncode == 0
    except Exception:
        return False


def frame_rate(vm):
    return VM_FPS if vm else FPS


def watchdog_step(strikes, ping_seconds):
    """Next strike count after one ping (None = no answer). Returns (strikes, turn_off)."""
    stalled = ping_seconds is None or ping_seconds > SHELL_SLOW_S
    strikes = strikes + 1 if stalled else 0
    return strikes, strikes >= SHELL_STRIKES


def battery_pause(on_battery, percent, setting=True):
    """Pause only on battery AND below LOW_BATTERY % (pure, unit-tested). Unknown percent: keep animating."""
    if not setting or not on_battery:
        return False
    try:
        return float(percent) < LOW_BATTERY
    except (TypeError, ValueError):
        return False


def running_pid():
    try:
        pid = int(open(PIDFILE).read().strip())
        os.kill(pid, 0)
        with open("/proc/%d/cmdline" % pid, "rb") as f:
            if b"live_wallpaper" not in f.read():
                return None
        return pid
    except Exception:
        return None


def arg(argv, name, default=None):
    if name in argv and len(argv) > argv.index(name) + 1:
        return argv[argv.index(name) + 1]
    return default


class Live:
    def __init__(self, argv):
        import gi
        gi.require_version("Gtk", "3.0")
        gi.require_version("Gdk", "3.0")
        from gi.repository import Gdk, Gio, GLib, Gtk
        import cairo
        import wallanim
        self.Gdk, self.Gio, self.GLib, self.Gtk, self.cairo, self.wa = Gdk, Gio, GLib, Gtk, cairo, wallanim
        self.force = "--force" in argv
        self.design_arg = arg(argv, "--design")
        self.dark_arg = True if "--dark" in argv else (False if "--light" in argv else None)
        self.measure = float(arg(argv, "--measure", "0") or 0)
        self.fps = FPS if self.force else frame_rate(in_vm())
        self.s = yc.load_settings()
        self.s_mtime = 0
        self.windows = []
        self.scene = None
        self.scene_key = None
        self.small = None
        self.anim_t = 0.0
        self.last = time.monotonic()
        self.fast = None
        self.frames = 0
        self.pause = {}           # reason -> bool
        self.failed = False
        self.strikes = 0
        self.iface = yc.gs(yc.IFACE)
        if self.iface is not None:
            self.iface.connect("changed::color-scheme", lambda *_: self.refresh_scene())
        self.upower = None
        try:
            sysbus = Gio.bus_get_sync(Gio.BusType.SYSTEM, None)
            self.upower = Gio.DBusProxy.new_sync(sysbus, Gio.DBusProxyFlags.NONE, None, "org.freedesktop.UPower",
                                                 "/org/freedesktop/UPower", "org.freedesktop.UPower", None)
        except Exception:
            self.upower = None
        self.battery = None       # UPower's combined battery (Percentage)
        try:
            self.battery = Gio.DBusProxy.new_sync(sysbus, Gio.DBusProxyFlags.NONE, None, "org.freedesktop.UPower",
                                                  "/org/freedesktop/UPower/devices/DisplayDevice",
                                                  "org.freedesktop.UPower.Device", None)
        except Exception:
            self.battery = None
        self.ppd = None           # power-profiles-daemon: pause in Power Saver mode
        try:
            self.ppd = Gio.DBusProxy.new_sync(sysbus, Gio.DBusProxyFlags.NONE, None, "net.hadess.PowerProfiles",
                                              "/net/hadess/PowerProfiles", "net.hadess.PowerProfiles", None)
        except Exception:
            self.ppd = None
        try:
            self.bus = Gio.bus_get_sync(Gio.BusType.SESSION, None)
        except Exception:
            self.bus = None
        self.wnck = None
        if not self.force:
            try:
                gi.require_version("Wnck", "3.0")
                from gi.repository import Wnck
                Wnck.set_client_type(Wnck.ClientType.PAGER)
                self.Wnck = Wnck
                self.wnck = Wnck.Screen.get_default()
            except Exception:
                self.wnck = None
        disp = Gdk.Display.get_default()
        disp.connect("monitor-added", lambda *_: self.build_windows())
        disp.connect("monitor-removed", lambda *_: self.build_windows())

    # ------------------------------------------------------------------ state
    def settings(self):
        try:
            m = os.path.getmtime(yc.SETTINGS_FILE)
        except OSError:
            m = 0
        if m != self.s_mtime:
            self.s_mtime = m
            self.s = yc.load_settings()
            self.refresh_scene()
        return self.s

    def design(self):
        return self.design_arg or self.s.get("wallpaper", self.wa.DEFAULT)

    def wanted(self):
        if self.force:
            return True
        return bool(self.s.get("live_enabled", True)) and self.design() in self.wa.BY_ID

    def is_dark(self):
        if self.dark_arg is not None:
            return self.dark_arg
        if self.iface is not None:
            try:
                return self.iface.get_string("color-scheme") == "prefer-dark"
            except Exception:
                pass
        st = self.s.get("style", "light")
        return st == "dark" or (st == "auto" and yc.night_now())

    def refresh_scene(self):
        key = (self.design(), self.is_dark())
        if key == self.scene_key or key[0] not in self.wa.BY_ID:
            return
        self.scene_key = key
        self.scene = self.wa.Scene(*key)
        w, h = self.screen_size()
        iw = self.wa.internal_width(self.scene.style)
        ih = max(9, round(iw * h / max(1, w)))
        self.small = self.cairo.ImageSurface(self.cairo.FORMAT_RGB24, iw, ih)
        self.render()

    def screen_size(self):
        d = self.Gdk.Display.get_default()
        m = d.get_monitor(0) if d.get_n_monitors() else None
        if m is None:
            return 1920, 1080
        g = m.get_geometry()
        return g.width, g.height

    # ------------------------------------------------------------------ windows
    def build_windows(self):
        Gtk, Gdk = self.Gtk, self.Gdk
        for w in self.windows:
            w.destroy()
        self.windows = []
        d = Gdk.Display.get_default()
        for i in range(d.get_n_monitors()):
            g = d.get_monitor(i).get_geometry()
            w = Gtk.Window(title="Yathin live wallpaper")
            w.set_type_hint(Gdk.WindowTypeHint.DESKTOP)
            w.set_decorated(False)
            w.set_skip_taskbar_hint(True)
            w.set_skip_pager_hint(True)
            w.set_keep_below(True)
            w.set_accept_focus(False)
            w.set_focus_on_map(False)
            w.set_app_paintable(True)
            w.stick()
            w.move(g.x, g.y)
            w.set_default_size(g.width, g.height)
            w.resize(g.width, g.height)
            w.connect("draw", self.on_draw)
            w.realize()
            gw = w.get_window()
            if gw is not None:
                gw.input_shape_combine_region(self.cairo.Region(), 0, 0)    # clicks go through
            w.show()
            self.windows.append(w)
        self.refresh_scene()

    def set_visible(self, on):
        for w in self.windows:
            (w.show if on else w.hide)()

    def on_draw(self, w, cr):
        if self.small is None:
            return False
        aw, ah = w.get_allocated_width(), w.get_allocated_height()
        cr.scale(aw / self.small.get_width(), ah / self.small.get_height())
        cr.set_source_surface(self.small, 0, 0)
        cr.get_source().set_filter(self.cairo.FILTER_BILINEAR)
        cr.paint()
        return True

    # ------------------------------------------------------------------ animation
    def render(self):
        if self.scene is None or self.small is None:
            return
        cr = self.cairo.Context(self.small)
        self.scene.render(cr, self.small.get_width(), self.small.get_height(), self.anim_t)
        self.small.flush()
        for w in self.windows:
            w.queue_draw()

    def tick(self):
        now = time.monotonic()
        dt = min(0.25, now - self.last)
        self.last = now
        speed = 0.5 if self.s.get("live_speed", "normal") == "slow" else 1.0
        self.anim_t += dt * speed
        try:
            self.render()
            self.frames += 1
        except Exception as e:
            self.fail(e)
            return False
        return True

    def start_fast(self):
        if self.fast is None:
            self.last = time.monotonic()
            self.fast = self.GLib.timeout_add(1000 // self.fps, self.tick)

    def stop_fast(self):
        if self.fast is not None:
            self.GLib.source_remove(self.fast)
            self.fast = None

    def fail(self, e):
        sys.stderr.write("live wallpaper: %s, showing the static picture\n" % e)
        self.failed = True
        self.stop_fast()
        self.set_visible(False)

    # ------------------------------------------------------------------ pausing
    def _dbus(self, name, path, iface, method, sig_out):
        if self.bus is None:
            return None
        try:
            r = self.bus.call_sync(name, path, iface, method, None, self.GLib.VariantType(sig_out),
                                   self.Gio.DBusCallFlags.NONE, 800, None)
            return r.unpack()[0]
        except Exception:
            return None

    def covered(self):
        if self.wnck is None:
            return False
        try:
            self.wnck.force_update()
            ws = self.wnck.get_active_workspace()
            for w in self.wnck.get_windows():
                if w.get_window_type() != self.Wnck.WindowType.NORMAL:
                    continue
                if w.is_minimized() or (ws is not None and not w.is_on_workspace(ws)):
                    continue
                if w.is_fullscreen() or w.is_maximized():
                    return True
        except Exception:
            return False
        return False

    def check(self):
        """Every 2 s: settings, pause reasons, start/stop the 20 fps timer."""
        self.settings()
        if not self.wanted():
            if not self.force and (not self.s.get("live_enabled", True) or self.design() not in self.wa.BY_ID):
                self.GLib.idle_add(self.quit)
            return True
        if self.failed:
            return True
        if not self.force:
            self.pause["locked"] = bool(self._dbus("org.gnome.ScreenSaver", "/org/gnome/ScreenSaver",
                                                   "org.gnome.ScreenSaver", "GetActive", "(b)"))
            idle = self._dbus("org.gnome.Mutter.IdleMonitor", "/org/gnome/Mutter/IdleMonitor/Core",
                              "org.gnome.Mutter.IdleMonitor", "GetIdletime", "(t)")
            self.pause["idle"] = bool(idle and idle > IDLE_PAUSE_MS)
            self.pause["covered"] = self.covered()
            on_batt, pct = False, None
            if self.upower is not None:
                v = self.upower.get_cached_property("OnBattery")
                on_batt = bool(v.unpack()) if v is not None else False
            if on_batt and self.battery is not None:
                v = self.battery.get_cached_property("Percentage")
                pct = v.unpack() if v is not None else None
            self.pause["battery"] = battery_pause(on_batt, pct, self.s.get("live_pause_battery", True))
            saver = False
            if self.ppd is not None:
                v = self.ppd.get_cached_property("ActiveProfile")
                saver = v is not None and v.unpack() == "power-saver"
            self.pause["power_saver"] = saver
        if not self.force and self.fast is not None and self.shell_watchdog():
            return True
        self.keep_lowest()
        if any(self.pause.values()):
            self.stop_fast()
        else:
            self.start_fast()
        return True

    def shell_watchdog(self):
        """If gnome-shell stops answering while we animate, turn the animation off for this session
        (a T2 Mac hung on 0.2.2; never add load to a struggling desktop). True when it turned off."""
        if self.bus is None:
            return False
        t0 = time.monotonic()
        try:
            self.bus.call_sync("org.gnome.Shell", "/org/gnome/Shell", "org.freedesktop.DBus.Peer", "Ping", None,
                               None, self.Gio.DBusCallFlags.NONE, 4000, None)
            dt = time.monotonic() - t0
        except Exception:
            dt = None
        self.strikes, off = watchdog_step(self.strikes, dt)
        if off:
            try:
                open(os.path.join(yc.RUNTIME_DIR, OFF_MARK), "w").write("gnome-shell stalled\n")
            except OSError:
                pass
            yc.notify("Animated background paused", "The desktop was slow to respond, so the background "
                      "stays still until you restart. Turn it back on in Settings → Personalize.", "yathin-os")
            self.fail(RuntimeError("gnome-shell not responding"))
            return True
        return False

    def keep_lowest(self):
        """Desktop Icons NG also draws in desktop-type windows: keep the wallpaper under them."""
        for w in self.windows:
            gw = w.get_window()
            if gw is not None:
                try:
                    gw.lower()
                except Exception:
                    pass

    def quit(self):
        self.stop_fast()
        self.Gtk.main_quit()
        return False

    def run(self):
        self.build_windows()
        self.check()
        self.GLib.timeout_add_seconds(2, self.check)
        self.GLib.unix_signal_add(self.GLib.PRIORITY_DEFAULT, signal.SIGTERM, lambda *_: self.quit())
        self.GLib.unix_signal_add(self.GLib.PRIORITY_DEFAULT, signal.SIGINT, lambda *_: self.quit())
        if self.measure:
            self.GLib.timeout_add(int(self.measure * 1000), self.report)
        t0, c0 = time.monotonic(), os.times()
        self._m0 = (t0, c0.user + c0.system, 0)
        self.Gtk.main()

    def report(self):
        t1, c1 = time.monotonic(), os.times()
        wall = t1 - self._m0[0]
        cpu = (c1.user + c1.system) - self._m0[1]
        print("live wallpaper %s (%s): %d frames in %.1f s = %.1f fps, CPU %.2f s = %.1f%% of one core, "
              "internal %dx%d" % (self.design(), "dark" if self.is_dark() else "light", self.frames, wall,
                                  self.frames / wall, cpu, 100 * cpu / wall, self.small.get_width(),
                                  self.small.get_height()), flush=True)
        self.quit()
        return False


def main(argv):
    if "--stop" in argv:
        pid = running_pid()
        if pid:
            os.kill(pid, signal.SIGTERM)
        return 0
    if os.environ.get("XDG_SESSION_TYPE") == "wayland" or (os.environ.get("WAYLAND_DISPLAY")
                                                              and not os.environ.get("DISPLAY")):
        return 0          # Wayland: GNOME shows the static picture
    os.environ["GDK_BACKEND"] = "x11"
    force = "--force" in argv
    if not force:
        s = yc.load_settings()
        if not s.get("live_enabled", True):
            return 0
        if running_pid():
            return 0
        if os.path.exists(os.path.join(yc.RUNTIME_DIR, OFF_MARK)):
            return 0      # the watchdog turned it off for this session
    yc.setup_app("yathin-live-wallpaper")
    try:
        os.nice(5)
    except OSError:
        pass
    if not force:
        os.makedirs(yc.RUNTIME_DIR, exist_ok=True)
        with open(PIDFILE, "w") as f:
            f.write(str(os.getpid()))
    try:
        Live(argv).run()
    except Exception as e:
        sys.stderr.write("live wallpaper failed (%s); the static wallpaper stays\n" % e)
        return 1
    finally:
        try:
            if not force and open(PIDFILE).read().strip() == str(os.getpid()):
                os.remove(PIDFILE)
        except OSError:
            pass
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
