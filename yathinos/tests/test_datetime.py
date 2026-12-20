#!/usr/bin/env python3
"""Time defaults (0.2.3): 12-hour clock, automatic time zone, NTP, the zone list. No GTK or root needed.
usage: python3 yathinos/tests/test_datetime.py"""
import os
import sys
import tempfile
import unittest


def rd(p):
    with open(p) as f:
        return f.read()

HERE = os.path.dirname(os.path.abspath(__file__))
I = os.path.join(HERE, "..", "config", "includes.chroot")
sys.path.insert(0, os.path.join(I, "usr", "lib", "yathinos"))
import datetime_core as dc  # noqa: E402


class TimeDefaults(unittest.TestCase):
    def test_dconf_defaults(self):
        t = rd(os.path.join(I, "etc/dconf/db/local.d/00-yathinos"))
        self.assertIn("clock-format='12h'", t)
        self.assertIn("[org/gnome/desktop/datetime]\nautomatic-timezone=true", t)
        self.assertIn("[org/gnome/system/location]\nenabled=true", t)

    def test_format(self):
        self.assertEqual(dc.DEFAULT_FORMAT, "12h")
        self.assertEqual(dc.normalize_format("24h"), "24h")
        self.assertEqual(dc.normalize_format(None), "12h")
        self.assertEqual(dc.normalize_format("bogus"), "12h")

    def test_ntp_and_packages(self):
        hook = rd(os.path.join(HERE, "..", "config/hooks/normal/0130-time-desktop.hook.chroot"))
        self.assertIn("systemctl enable systemd-timesyncd", hook)
        pk = rd(os.path.join(HERE, "..", "config/package-lists/laptop.list.chroot")).split()
        self.assertIn("systemd-timesyncd", pk)

    def test_zones(self):
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, "zone1970.tab"), "w") as f:
                f.write("# comment\nUS\t+415100-0873900\tAmerica/Chicago\tCentral\n"
                        "IN\t+2232+08822\tAsia/Kolkata\n")
            os.makedirs(os.path.join(d, "America"))
            open(os.path.join(d, "America", "Chicago"), "w").close()
            z = dc.timezones(d)
            self.assertEqual(z, ["America/Chicago", "Asia/Kolkata", "UTC"])
            self.assertEqual(dc.search(z, "chic"), ["America/Chicago"])
            self.assertTrue(dc.valid("America/Chicago", d))
            self.assertTrue(dc.valid("UTC", d))
            for bad in ("", "../etc/passwd", "/etc/passwd", "Mars/Base"):
                self.assertFalse(dc.valid(bad, d), bad)
        self.assertEqual(dc.label("America/Argentina/Buenos_Aires"), "Buenos Aires (America)")
        self.assertTrue(dc.is_utc("Etc/UTC"))
        self.assertFalse(dc.is_utc("America/Chicago"))

    def test_dispatcher_only_when_utc(self):
        p = os.path.join(I, "etc/NetworkManager/dispatcher.d/90-yathin-timezone")
        self.assertTrue(os.path.exists(p))
        self.assertIn("UTC", rd(p))


if __name__ == "__main__":
    unittest.main(verbosity=1)
