#!/usr/bin/env python3
"""Yathin OS 0.2.5 opt-in anonymous usage count (usage_core.py, usage_count.py): off by default, the
choice file, live/installed detection, once-per-install / once-per-boot / once-per-day markers, quiet
retries, the URLs, the autostart entry and the Settings switch. Never touches the network.
usage: python3 yathinos/tests/test_usage_count.py"""
import io
import json
import os
import sys
import tempfile
import unittest
import urllib.error

HERE = os.path.dirname(os.path.abspath(__file__))
I = os.path.join(HERE, "..", "config", "includes.chroot")
LIB = os.path.join(I, "usr", "lib", "yathinos")
sys.path.insert(0, LIB)
import usage_core as uc  # noqa: E402
import usage_count  # noqa: E402


class FakeResp(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class Net:
    """Records the URLs; fails the first `fail` calls like an offline PC."""
    def __init__(self, fail=0):
        self.urls, self.fail = [], fail

    def __call__(self, req, timeout=None):
        assert timeout == 5
        self.urls.append(req.full_url)
        if self.fail > 0:
            self.fail -= 1
            raise urllib.error.URLError("offline")
        return FakeResp(json.dumps({"value": 7}).encode())


class Base(unittest.TestCase):
    def setUp(self):
        self.t = tempfile.mkdtemp()
        self.sysd = os.path.join(self.t, "var-lib-usage")
        self.cfg = os.path.join(self.t, "config")
        self.choice = os.path.join(self.cfg, "usage.json")
        self.sleeps = []

    def send(self, net, live=False, today="2026-12-22", boot="b1", **kw):
        return uc.send_due(live=live, today=today, boot=boot, opener=net, sleep=self.sleeps.append,
                           system_dir=self.sysd, config_dir=self.cfg, choice_path=self.choice, **kw)


class Choice(Base):
    def test_default_is_not_asked_and_sends_nothing(self):
        self.assertIsNone(uc.load_choice(self.choice))
        net = Net()
        self.assertEqual(self.send(net), [])
        self.assertEqual(net.urls, [])

    def test_no_sends_nothing(self):
        uc.save_choice(False, self.choice)
        self.assertIs(uc.load_choice(self.choice), False)
        net = Net()
        self.assertEqual(self.send(net), [])
        self.assertEqual(net.urls, [])

    def test_garbage_file_counts_as_not_asked(self):
        os.makedirs(self.cfg)
        for junk in ("{", "[]", '{"send": "yes"}', '{"send": 1}'):
            open(self.choice, "w").write(junk)
            self.assertIsNone(uc.load_choice(self.choice))

    def test_saved_file(self):
        d = uc.save_choice(True, self.choice)
        self.assertEqual(json.load(open(self.choice))["send"], True)
        self.assertIn("decided", d)


class Detect(unittest.TestCase):
    def test_live(self):
        self.assertTrue(uc.is_live("BOOT_IMAGE=/live/vmlinuz boot=live components quiet splash"))
        self.assertFalse(uc.is_live("BOOT_IMAGE=/boot/vmlinuz root=UUID=x ro quiet splash"))
        self.assertFalse(uc.is_live("boot=liveish"))

    def test_ci_never_asks(self):
        self.assertTrue(uc.is_ci("boot=live yathinos.demo=1"))
        self.assertFalse(uc.is_ci("boot=live quiet"))

    def test_kids_never_asked(self):
        with tempfile.NamedTemporaryFile("w", delete=False) as f:
            f.write("sam\n")
        self.assertTrue(uc.is_kid("sam", f.name))
        self.assertFalse(uc.is_kid("mom", f.name))
        self.assertFalse(uc.is_kid("sam", "/nonexistent"))


class Counting(Base):
    def setUp(self):
        super().setUp()
        uc.save_choice(True, self.choice)

    def test_installed_counts_install_once_and_day_once(self):
        net = Net()
        self.assertEqual(self.send(net), ["installs", "active-days"])
        self.assertEqual(net.urls, ["https://abacus.jasoncameron.dev/hit/praveenp-yathinos/installs",
                                    "https://abacus.jasoncameron.dev/hit/praveenp-yathinos/active-days"])
        self.assertEqual(self.send(net), [])                         # same day, next login
        self.assertEqual(self.send(net, today="2026-12-23"), ["active-days"])   # next day
        self.assertEqual(len(net.urls), 3)
        # the markers are shared by every user of the PC
        self.assertEqual(oct(os.stat(os.path.join(self.sysd, "counted")).st_mode & 0o777), "0o666")

    def test_live_counts_each_boot_never_install(self):
        net = Net()
        self.assertEqual(self.send(net, live=True, boot="b1"), ["live-boots", "active-days"])
        self.assertEqual(self.send(net, live=True, boot="b1"), [])
        self.assertEqual(self.send(net, live=True, boot="b2"), ["live-boots"])
        self.assertFalse(any(u.endswith("/installs") for u in net.urls))

    def test_offline_retries_quietly_then_gives_up(self):
        net = Net(fail=100)
        self.assertEqual(self.send(net), [])
        self.assertEqual(self.sleeps, [w for w in uc.RETRY_WAITS if w])
        self.assertEqual(uc.marker_value("counted", self.sysd, self.cfg), "")   # tries again next login

    def test_retry_succeeds_when_online(self):
        net = Net(fail=2)                                            # offline for the first try
        self.assertEqual(self.send(net), ["installs", "active-days"])
        self.assertEqual(self.sleeps, [uc.RETRY_WAITS[1]])

    def test_turning_off_stops_retries(self):
        net = Net(fail=2)

        def sleep(s):
            uc.save_choice(False, self.choice)
        sent = uc.send_due(live=False, today="d", boot="b", opener=net, sleep=sleep,
                           system_dir=self.sysd, config_dir=self.cfg, choice_path=self.choice)
        self.assertEqual(sent, [])
        self.assertEqual(len(net.urls), 2)

    def test_falls_back_to_home_when_system_dir_is_read_only(self):
        ro = os.path.join(self.t, "ro")
        os.makedirs(ro)
        open(os.path.join(ro, "x"), "w").close()
        bad = os.path.join(ro, "x", "usage")                         # a file in the way: can't mkdir
        sent = uc.send_due(live=False, today="d", boot="b", opener=Net(), sleep=self.sleeps.append,
                           system_dir=bad, config_dir=self.cfg, choice_path=self.choice)
        self.assertEqual(sent, ["installs", "active-days"])
        self.assertEqual(open(os.path.join(self.cfg, "usage-counted")).read().strip(), "d")

    def test_bad_answer_is_not_counted(self):
        def opener(req, timeout=None):
            return FakeResp(b'{"error":"Too many requests"}')
        sent = uc.send_due(live=False, today="d", boot="b", opener=opener, sleep=self.sleeps.append,
                           system_dir=self.sysd, config_dir=self.cfg, choice_path=self.choice)
        self.assertEqual(sent, [])


class Urls(unittest.TestCase):
    def test_urls(self):
        self.assertEqual(uc.read_urls(), ["https://abacus.jasoncameron.dev/get/praveenp-yathinos/installs",
                                          "https://abacus.jasoncameron.dev/get/praveenp-yathinos/live-boots",
                                          "https://abacus.jasoncameron.dev/get/praveenp-yathinos/active-days"])
        with self.assertRaises(ValueError):
            uc.url("username")

    def test_abacus_key_format(self):
        import re
        for k in uc.KEYS + (uc.NAMESPACE,):
            self.assertRegex(k, r"^[A-Za-z0-9_\-.]{3,64}$")
        self.assertIsNone(re.search(r"[?&]", uc.url("installs")))   # nothing but the key in the request


class Texts(unittest.TestCase):
    def test_dialog_words(self):
        self.assertEqual(uc.DIALOG_TITLE, "Help Yathin count how many people use Yathin OS?")
        self.assertIn("no name, no IP saved by us, nothing about you", uc.DIALOG_BODY)
        self.assertIn("Yathin Settings", uc.DIALOG_BODY)
        self.assertEqual((uc.YES_LABEL, uc.NO_LABEL), ("Yes, count me", "No thanks"))
        for s in (uc.DIALOG_TITLE, uc.DIALOG_BODY, uc.SETTING_TITLE, uc.SETTING_SUBTITLE):
            self.assertNotRegex(s, r"(?i)microsoft|windows")

    def test_dialog_defaults_to_no(self):
        src = open(os.path.join(LIB, "usage_count.py")).read()
        self.assertIn('set_default_response("no")', src)
        self.assertIn('set_close_response("no")', src)


class Cli(Base):
    def test_ci_boot_neither_asks_nor_sends(self):
        os.environ["YATHIN_USAGE_NO_DIALOG"] = "1"
        asked = []
        old = usage_count.ask
        usage_count.ask = lambda: asked.append(1)
        old_choice = uc.CHOICE_FILE
        uc.CHOICE_FILE = self.choice
        try:
            self.assertEqual(usage_count.main(["usage-count"]), 0)
        finally:
            usage_count.ask = old
            uc.CHOICE_FILE = old_choice
            del os.environ["YATHIN_USAGE_NO_DIALOG"]
        self.assertEqual(asked, [])
        self.assertFalse(os.path.exists(self.choice))

    def test_set(self):
        old_choice = uc.CHOICE_FILE
        uc.CHOICE_FILE = self.choice
        try:
            usage_count.main(["usage-count", "--set", "no"])
            self.assertIs(uc.load_choice(self.choice), False)
            self.assertEqual(usage_count.main(["usage-count", "--set", "maybe"]), 2)
        finally:
            uc.CHOICE_FILE = old_choice


class Files(unittest.TestCase):
    def test_autostart(self):
        t = open(os.path.join(I, "etc", "xdg", "autostart", "yathin-usage-count.desktop")).read()
        self.assertIn("Exec=/usr/lib/yathinos/usage-count\n", t)
        self.assertIn("NoDisplay=true", t)
        self.assertRegex(t, r"X-GNOME-Autostart-Delay=\d+")

    def test_launcher_and_tmpfiles(self):
        lp = os.path.join(LIB, "usage-count")
        self.assertTrue(os.access(lp, os.X_OK))
        self.assertIn("usage_count.py", open(lp).read())
        tf = open(os.path.join(I, "usr", "lib", "tmpfiles.d", "yathinos-usage.conf")).read()
        self.assertIn("d /var/lib/yathinos/usage 1777 root root -", tf)

    def test_settings_switch(self):
        s = open(os.path.join(LIB, "yathin_settings.py")).read()
        self.assertIn("usage_core.SETTING_TITLE", s)
        self.assertIn("def on_usage_count", s)

    def test_hook(self):
        h = open(os.path.join(HERE, "..", "config", "hooks", "normal", "0100-yathinos.hook.chroot")).read()
        self.assertIn("chmod 1777 /var/lib/yathinos/usage", h)
        self.assertIn("chmod 755 /usr/lib/yathinos/usage-count", h)


if __name__ == "__main__":
    unittest.main(verbosity=1)
