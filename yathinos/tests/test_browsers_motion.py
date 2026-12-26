#!/usr/bin/env python3
"""Yathin OS 0.2.8: animations in virtual machines (yathinos-motion extension), the browsers (Prism default,
Chromium + Firefox ESR preinstalled, Get Google Chrome on demand), the Edizor app launcher and Pointer & Easy Access
(pointer colours made by make-cursors.py, click highlight extension + its GSettings schema).
usage: python3 yathinos/tests/test_browsers_motion.py"""
import json
import os
import re
import subprocess
import tempfile
import unittest

Y = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
C = os.path.join(Y, "config")
I = os.path.join(C, "includes.chroot")


def rd(*p):
    return open(os.path.join(*p), encoding="utf-8").read()


class Motion(unittest.TestCase):
    EXT = os.path.join(I, "usr/share/gnome-shell/extensions/yathinos-motion@yathinlooops")

    def test_metadata(self):
        md = json.loads(rd(self.EXT, "metadata.json"))
        self.assertEqual(md["uuid"], "yathinos-motion@yathinlooops")
        self.assertIn("43", md["shell-version"])
        self.assertIn("unlock-dialog", md["session-modes"])   # locking the screen must not flip animations

    def test_code(self):
        js = rd(self.EXT, "extension.js")
        self.assertIn("is_rendering_hardware_accelerated", js)
        self.assertIn("uninhibit_animations()", js)
        self.assertIn("inhibit_animations()", js)
        self.assertRegex(js, r"function init\(\)")
        # never touches the user's own switch
        self.assertNotIn("enable-animations", js.split("*/", 1)[1])

    def test_enabled(self):
        d = rd(I, "etc/dconf/db/local.d/00-yathinos")
        line = re.search(r"(?m)^enabled-extensions=(.*)$", d).group(1)
        self.assertIn("'yathinos-motion@yathinlooops'", line)
        self.assertRegex(d, r"(?m)^enable-animations=true$")


class Browsers(unittest.TestCase):
    def test_packages(self):
        pl = rd(C, "package-lists/yathinos.list.chroot").split()
        self.assertIn("chromium", pl)
        self.assertNotIn("firefox-esr", pl)   # 0.2.9: Firefox replaced by Google Chrome

    def test_slim_keeps_browsers(self):
        h = rd(C, "hooks/normal/0950-slim.hook.chroot")
        slim = re.search(r'SLIM="([^"]*)"', h, re.S).group(1).split()
        for p in ("chromium", "chromium-common", "chromium-sandbox", "firefox-esr"):
            self.assertNotIn(p, slim)
        self.assertNotIn('SLIM="$SLIM firefox-esr"', h)

    def test_prism_default(self):
        h = rd(C, "hooks/normal/0100-yathinos.hook.chroot")
        self.assertIn("Cue Prism installed as the default browser", h)
        b = rd(Y, "build.sh")
        self.assertIn("GH_TOKEN", b)
        self.assertIn("releases.atom", b)

    def test_dock(self):
        d = rd(I, "etc/dconf/db/local.d/00-yathinos")
        self.assertIn("favorite-apps=['yathin-ai.desktop', 'chromium.desktop', 'yathin-get-chrome.desktop', ", d)
        self.assertNotIn("firefox", d)
        h = rd(C, "hooks/normal/0100-yathinos.hook.chroot")
        self.assertIn("'$CP_ID', 'yathin-get-chrome.desktop', 'chromium.desktop', ", h)

    def test_get_chrome(self):
        r = rd(I, "usr/lib/yathinos/get-chrome-root")
        self.assertIn("https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb", r)
        self.assertIn("dpkg-deb -f", r)
        u = rd(I, "usr/bin/yathin-get-chrome")
        self.assertNotIn("xdg-settings set default-web-browser", u)   # Prism stays the default
        d = rd(I, "usr/share/applications/yathin-get-chrome.desktop")
        self.assertIn("Name=Google Chrome", d)
        self.assertNotRegex(d + u + r, r"(?i)microsoft|edge|windows")


class Edizor(unittest.TestCase):
    def test_launcher(self):
        d = rd(I, "usr/share/applications/yathin-edizor.desktop")
        self.assertIn("Name=Edizor", d)
        self.assertIn("Exec=yathin-edizor", d)
        self.assertIn("StartupWMClass=yathin-edizor", d)
        self.assertTrue(os.path.exists(os.path.join(I, "usr/share/icons/hicolor/scalable/apps/yathin-edizor.svg")))
        fav = re.search(r"(?m)^favorite-apps=(.*)$", rd(I, "etc/dconf/db/local.d/00-yathinos")).group(1)
        self.assertIn("'yathin-edizor.desktop'", fav)

    def _run(self, bins):
        with tempfile.TemporaryDirectory() as t:
            for n in bins:
                p = os.path.join(t, n)
                open(p, "w").write("#!/bin/sh\necho %s \"$@\"\n" % n)
                os.chmod(p, 0o755)
            env = dict(os.environ, PATH=t, YATHIN_WEBAPP_DRYRUN="1", HOME=t)   # only the fake browsers
            return subprocess.run(["/bin/sh", os.path.join(I, "usr/bin/yathin-edizor")], env=env,
                                  capture_output=True, text=True).stdout.strip()

    def test_app_window(self):
        out = self._run(["chromium"])
        self.assertTrue(out.startswith("chromium --app=https://yathinlooops.pages.dev/edizor/ --class=yathin-edizor"), out)
        self.assertIn("--user-data-dir=", out)

    def test_fallback(self):
        out = self._run(["yathin-webapp"])
        self.assertEqual(out, "yathin-webapp https://yathinlooops.pages.dev/edizor/")


class Pointer(unittest.TestCase):
    def test_schema_and_extension(self):
        x = rd(I, "usr/share/glib-2.0/schemas/org.yathinos.pointer.gschema.xml")
        self.assertIn('id="org.yathinos.pointer"', x)
        self.assertIn('name="click-highlight"', x)
        js = rd(I, "usr/share/gnome-shell/extensions/yathinos-pointer@yathinlooops/extension.js")
        self.assertIn("org.yathinos.pointer", js)
        self.assertIn("global.get_pointer()", js)
        d = rd(I, "etc/dconf/db/local.d/00-yathinos")
        self.assertIn("'yathinos-pointer@yathinlooops'", re.search(r"(?m)^enabled-extensions=(.*)$", d).group(1))
        self.assertTrue(os.access(os.path.join(C, "hooks/normal/0975-cursors.hook.chroot"), os.X_OK))

    def test_settings_page(self):
        st = rd(I, "usr/lib/yathinos/yathin_settings.py")
        self.assertIn('("easy", "Pointer & Easy Access"', st)
        for k in ("cursor-size", "cursor-theme", "locate-pointer", "high-contrast", "text-scaling-factor",
                  "click-highlight", "speed"):
            self.assertIn(k, st + rd(I, "usr/lib/yathinos/yathinos_common.py"))
        km = rd(I, "usr/lib/yathinos/kids_mode.py")
        self.assertIn("yathin-easy-settings.desktop", km)       # stays in the app menu in Kids Mode
        self.assertIn("Exec=yathin-settings --page easy", rd(I, "usr/share/applications/yathin-easy-settings.desktop"))

    def test_make_cursors(self):
        try:
            from PIL import Image  # noqa: F401
        except ImportError:
            self.skipTest("no PIL")
        import importlib.util
        import struct
        spec = importlib.util.spec_from_file_location("mc", os.path.join(I, "usr/lib/yathinos/make-cursors.py"))
        mc = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mc)
        # a 2x2 premultiplied ARGB cursor at 24 px: white, black, transparent, half-grey
        px = struct.pack("<4I", 0xFFFFFFFF, 0xFF000000, 0x00000000, 0xFF808080)
        cur = mc.write_xcursor([(24, 2, 2, 0, 0, 0, px)], [])
        imgs, _ = mc.read_xcursor(mc.convert(cur, "tint", (0xff, 0x00, 0x00)))
        self.assertEqual(sorted({i[0] for i in imgs}), [24, 64, 96])     # bigger sizes added
        p0 = struct.unpack("<4I", imgs[0][6])
        self.assertEqual(p0[0], 0xFFFF0000)            # white body -> the colour
        self.assertEqual(p0[2] >> 24, 0)               # transparent stays transparent
        inv = struct.unpack("<4I", mc.read_xcursor(mc.convert(cur, "invert", None))[0][0][6])
        self.assertEqual(inv[0], 0xFF000000)
        with tempfile.TemporaryDirectory() as t:
            src = os.path.join(t, "src", "DMZ-White", "cursors")
            os.makedirs(src)
            open(os.path.join(src, "left_ptr"), "wb").write(cur)
            os.symlink("left_ptr", os.path.join(src, "arrow"))
            mc.make(os.path.join(t, "src"), os.path.join(t, "out"), "Yathin-Pink", "DMZ-White", "Pink", "tint",
                    (0xff, 0x4f, 0xa3))
            o = os.path.join(t, "out", "Yathin-Pink")
            self.assertEqual(os.readlink(os.path.join(o, "cursors", "arrow")), "left_ptr")   # relative alias
            self.assertIn("Inherits=DMZ-White", open(os.path.join(o, "index.theme")).read())


if __name__ == "__main__":
    unittest.main(verbosity=1)
