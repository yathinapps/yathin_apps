#!/usr/bin/env python3
"""Animated background watchdog (live_wallpaper.py): gnome-shell stalls turn the animation off for the
session; battery pause rule. No GTK, display or D-Bus needed.  usage: python3 yathinos/tests/test_live_wallpaper.py"""
import os
import sys
import tempfile
import unittest

TMP = tempfile.mkdtemp(prefix="yos-lw-")
os.environ["XDG_CONFIG_HOME"] = os.path.join(TMP, "config")
os.environ["XDG_RUNTIME_DIR"] = os.path.join(TMP, "run")
os.makedirs(os.environ["XDG_RUNTIME_DIR"])
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "config", "includes.chroot", "usr", "lib", "yathinos"))
import live_wallpaper as lw  # noqa: E402
import yathinos_common as yc  # noqa: E402


class FakeBus:
    def __init__(self, delays):
        self.delays = list(delays)        # seconds per ping, or None = no answer

    def call_sync(self, *a):
        d = self.delays.pop(0)
        if d is None:
            raise RuntimeError("timeout")
        CLOCK[0] += d                        # the ping took d seconds


REAL_MONO = lw.time.monotonic
CLOCK = [1000.0]


class FakeGio:
    class DBusCallFlags:
        NONE = 0


def fake_live(delays):
    o = object.__new__(lw.Live)
    o.bus, o.Gio, o.strikes, o.failed = FakeBus(delays), FakeGio, 0, None
    o.fail = lambda e: setattr(o, "failed", e)
    lw.time.monotonic = lambda: CLOCK[0]
    return o


class Watchdog(unittest.TestCase):
    def setUp(self):
        self.notes = []
        yc.notify = lambda *a, **k: self.notes.append(a)
        mark = os.path.join(yc.RUNTIME_DIR, lw.OFF_MARK)
        if os.path.exists(mark):
            os.remove(mark)

    def tearDown(self):
        lw.time.monotonic = REAL_MONO

    def test_step(self):
        self.assertEqual(lw.watchdog_step(0, 0.01), (0, False))
        self.assertEqual(lw.watchdog_step(2, 0.01), (0, False))         # a quick answer resets
        self.assertEqual(lw.watchdog_step(0, None), (1, False))
        self.assertEqual(lw.watchdog_step(1, lw.SHELL_SLOW_S + 1), (2, False))
        self.assertEqual(lw.watchdog_step(lw.SHELL_STRIKES - 1, None), (lw.SHELL_STRIKES, True))

    def test_turns_off_after_strikes(self):
        o = fake_live([None, 5.0, None])
        self.assertFalse(o.shell_watchdog())
        self.assertFalse(o.shell_watchdog())
        self.assertTrue(o.shell_watchdog())
        self.assertIsNotNone(o.failed)
        self.assertTrue(os.path.exists(os.path.join(yc.RUNTIME_DIR, lw.OFF_MARK)))
        self.assertEqual(len(self.notes), 1)
        # the next start in this session does nothing
        os.environ.pop("WAYLAND_DISPLAY", None)
        os.environ["XDG_SESSION_TYPE"] = "x11"
        self.assertEqual(lw.main(["yathin-live-wallpaper"]), 0)

    def test_healthy_shell_keeps_running(self):
        o = fake_live([0.01, None, 0.02, None, 0.01])
        for _ in range(5):
            self.assertFalse(o.shell_watchdog())
        self.assertIsNone(o.failed)
        self.assertFalse(os.path.exists(os.path.join(yc.RUNTIME_DIR, lw.OFF_MARK)))

    def test_no_bus(self):
        o = fake_live([])
        o.bus = None
        self.assertFalse(o.shell_watchdog())

    def test_wayland_static(self):
        os.environ["XDG_SESSION_TYPE"] = "wayland"
        try:
            self.assertEqual(lw.main(["yathin-live-wallpaper"]), 0)
        finally:
            os.environ["XDG_SESSION_TYPE"] = "x11"

    def test_battery(self):
        self.assertFalse(lw.battery_pause(False, 5))
        self.assertTrue(lw.battery_pause(True, 5))
        self.assertFalse(lw.battery_pause(True, 80))
        self.assertFalse(lw.battery_pause(True, None))
        self.assertFalse(lw.battery_pause(True, 5, setting=False))


if __name__ == "__main__":
    unittest.main(verbosity=1)
