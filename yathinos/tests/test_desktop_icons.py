#!/usr/bin/env python3
"""Desktop icons (Desktop Icons NG) setting: on by default, toggle keeps other extensions, size values,
"Add to desktop". No GNOME session needed.  usage: python3 yathinos/tests/test_desktop_icons.py"""
import os
import re
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
I = os.path.join(HERE, "..", "config", "includes.chroot")
sys.path.insert(0, os.path.join(I, "usr", "lib", "yathinos"))
import desktop_icons as di  # noqa: E402


def dconf():
    with open(os.path.join(I, "etc/dconf/db/local.d/00-yathinos")) as f:
        return f.read()


class DesktopIcons(unittest.TestCase):
    def test_on_by_default(self):
        t = dconf()
        m = re.search(r"^enabled-extensions=(.*)$", t, re.M)
        self.assertIn("'%s'" % di.UUID, m.group(1))
        sect = t.split("[org/gnome/shell/extensions/ding]", 1)[1]
        self.assertIn("show-home=true", sect)
        self.assertIn("show-trash=true", sect)
        size = re.search(r"icon-size='(\w+)'", sect).group(1)
        self.assertIn(size, [k for k, _l in di.SIZES])
        with open(os.path.join(HERE, "..", "config/package-lists/laptop.list.chroot")) as f:
            self.assertIn("gnome-shell-extension-desktop-icons-ng", f.read().split())

    def test_toggled(self):
        base = ["dash-to-dock@micxgx.gmail.com", di.UUID, "x@y"]
        self.assertEqual(di.toggled(base, di.UUID, False), ["dash-to-dock@micxgx.gmail.com", "x@y"])
        self.assertEqual(di.toggled(["a"], di.UUID, True), ["a", di.UUID])
        self.assertEqual(di.toggled(base, di.UUID, True).count(di.UUID), 1)
        self.assertEqual(di.toggled(None, di.UUID, True), [di.UUID])

    def test_find_and_add(self):
        with tempfile.TemporaryDirectory() as d:
            a, b, dest = os.path.join(d, "a"), os.path.join(d, "b"), os.path.join(d, "Desktop")
            os.makedirs(a)
            os.makedirs(b)
            for x in (a, b):
                with open(os.path.join(x, "app.desktop"), "w") as f:
                    f.write("[Desktop Entry]\nType=Application\nName=%s\nExec=true\n" % x)
            self.assertEqual(di.find_desktop_file("app.desktop", [a, b]), os.path.join(a, "app.desktop"))
            for bad in ("", "../app.desktop", "app", "x/app.desktop", "missing.desktop"):
                self.assertIsNone(di.find_desktop_file(bad, [a, b]), bad)
            p = di.add_to_desktop("app.desktop", dirs=[b, a], dest_dir=dest, trust=False)
            self.assertEqual(p, os.path.join(dest, "app.desktop"))
            self.assertTrue(os.access(p, os.X_OK))
            with open(p) as f:
                self.assertIn("Name=%s" % b, f.read())
            self.assertIsNone(di.add_to_desktop("nope.desktop", dirs=[a], dest_dir=dest, trust=False))

    def test_cli_usage(self):
        self.assertEqual(di.main(["yathin-desktop-icon"]), 2)


if __name__ == "__main__":
    unittest.main(verbosity=1)
