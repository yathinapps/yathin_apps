#!/usr/bin/env python3
"""yathin-get (install on click, ondemand.py): catalog, installed check, launch argv, helper protocol and the
offline message. Nothing is installed or launched.  usage: python3 yathinos/tests/test_yathin_get.py"""
import glob
import importlib.machinery
import importlib.util
import io
import os
import socket
import sys
import unittest
from contextlib import redirect_stdout

HERE = os.path.dirname(os.path.abspath(__file__))
I = os.path.join(HERE, "..", "config", "includes.chroot")
LIB = os.path.join(I, "usr", "lib", "yathinos")
sys.path.insert(0, LIB)
import ondemand  # noqa: E402


def load_helper():
    p = os.path.join(LIB, "cuestore", "cuestore-helper")
    loader = importlib.machinery.SourceFileLoader("cuestore_helper_t", p)
    spec = importlib.util.spec_from_loader("cuestore_helper_t", loader)
    m = importlib.util.module_from_spec(spec)
    loader.exec_module(m)
    return m


class YathinGet(unittest.TestCase):
    def test_catalog_matches_helper_allowlist(self):
        h = load_helper()
        for k in ondemand.CATALOG:
            self.assertIn(k, h.APT_ALLOWED, k)
            self.assertEqual(h.check(["apt-install", k]), ("apt-install", [k]))
            self.assertEqual(ondemand.helper_argv(k), ["pkexec", ondemand.HELPER, "apt-install", k])
        for want in ("wine32", "facecursor", "clamav", "yathin-write", "yathin-sheets", "yathin-slides"):
            self.assertIn(want, ondemand.CATALOG)

    def test_installed(self):
        self.assertTrue(ondemand.installed("clamav", exists=lambda p: True))
        self.assertFalse(ondemand.installed("clamav", exists=lambda p: p == "/usr/bin/clamscan"))
        self.assertFalse(ondemand.installed("nope", exists=lambda p: True))

    def test_launch_argv(self):
        self.assertEqual(ondemand.launch_argv("yathin-write", ["/tmp/a.docx"]),
                         ["libreoffice", "--writer", "/tmp/a.docx"])
        self.assertEqual(ondemand.launch_argv("facecursor", ["/tmp/x"]), ["yathin-face-cursor"])
        self.assertEqual(ondemand.launch_argv("clamav"), [])

    def test_parse(self):
        self.assertEqual(ondemand.parse("PROGRESS 140"), ("progress", 100))
        self.assertEqual(ondemand.parse("PROGRESS x"), None)
        self.assertEqual(ondemand.parse("DONE ok"), ("done", "ok"))
        self.assertEqual(ondemand.parse("ERROR no space"), ("error", "no space"))
        self.assertEqual(ondemand.parse("Unpacking libreoffice"), ("status", "Unpacking libreoffice"))
        self.assertIsNone(ondemand.parse("  "))

    def test_offline(self):
        s = socket.socket()
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
        s.close()                                  # nothing listens there now
        self.assertFalse(ondemand.online(hosts=(("127.0.0.1", port),), timeout=1))
        self.assertEqual(ondemand.offline_message("yathin-sheets"),
                         "Connect to the internet to finish setting up Yathin Sheets")

    def test_cli(self):
        buf = io.StringIO()
        with redirect_stdout(buf):
            self.assertEqual(ondemand.main(["yathin-get", "--list"]), 0)
            self.assertEqual(ondemand.main(["yathin-get", "not-an-app"]), 2)
        self.assertIn("wine32", buf.getvalue())

    def test_launchers_use_known_ids(self):
        n = 0
        for f in glob.glob(os.path.join(I, "usr/share/applications/*.desktop")):
            with open(f) as fh:
                for ln in fh:
                    if ln.startswith("Exec=/usr/bin/yathin-get "):
                        self.assertIn(ln.split()[1], ondemand.CATALOG, f)
                        n += 1
        self.assertGreaterEqual(n, 3)


if __name__ == "__main__":
    unittest.main(verbosity=1)
