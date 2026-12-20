#!/usr/bin/env python3
"""Yathin Shield virus scan wrapper (shield_scan.py / yathin-scan): clamscan arguments, output parsing,
quarantine/restore/delete, the not-installed path and the weekly timer. clamscan is faked (a shell script).
usage: python3 yathinos/tests/test_shield_scan.py"""
import json
import os
import stat
import sys
import tempfile
import unittest

TMP = tempfile.mkdtemp(prefix="yos-scan-")
os.environ["HOME"] = os.path.join(TMP, "home")
os.environ["XDG_DATA_HOME"] = os.path.join(TMP, "data")
os.environ["XDG_STATE_HOME"] = os.path.join(TMP, "state")
os.makedirs(os.environ["HOME"])
HERE = os.path.dirname(os.path.abspath(__file__))
I = os.path.join(HERE, "..", "config", "includes.chroot")
sys.path.insert(0, os.path.join(I, "usr", "lib", "yathinos"))
import shield_scan as ss  # noqa: E402

EICAR_NAME = "Win.Test.EICAR_HDB-1"


def fake_clamav(d):
    """A clamscan that reports every file named *eicar* as infected, plus a signatures dir."""
    b = os.path.join(d, "clamscan")
    with open(b, "w") as f:
        f.write("#!/bin/sh\nrc=0\nfor a in \"$@\"; do case \"$a\" in -*) continue;; esac\n"
                "  for p in $(find \"$a\" -type f -name '*eicar*'); do echo \"$p: %s FOUND\"; rc=1; done\n"
                "done\nexit $rc\n" % EICAR_NAME)
    os.chmod(b, 0o755)
    sigs = os.path.join(d, "sigs")
    os.makedirs(sigs)
    open(os.path.join(sigs, "main.cvd"), "w").close()
    return b, sigs


class ShieldScan(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp(dir=TMP)
        ss.CLAMSCAN, ss.SIGS = fake_clamav(self.d)
        ss.QDIR = os.path.join(self.d, "q")
        ss.INDEX = os.path.join(ss.QDIR, "index.json")
        ss._notify = lambda *a: None

    def test_parse(self):
        out = "/home/u/Downloads/a b.exe: Win.Trojan.X-1 FOUND\n/home/u/ok: OK\nnoise\n/x/y: Eicar-Sig FOUND"
        self.assertEqual(ss.parse_output(out), [("/home/u/Downloads/a b.exe", "Win.Trojan.X-1"),
                                                ("/x/y", "Eicar-Sig")])
        self.assertEqual(ss.parse_output(""), [])

    def test_argv(self):
        a = ss.scan_argv(["/h/Downloads"])
        self.assertEqual(a[0], ss.CLAMSCAN)
        self.assertIn("--infected", a)
        self.assertEqual(a[-1], "/h/Downloads")
        full = ss.scan_argv(["/h"], full=True)
        self.assertTrue(any(x.startswith("--exclude-dir=^") and ss.QDIR in x for x in full))

    def test_quick_paths(self):
        h = os.path.join(self.d, "h")
        for n in ("Downloads", "Documents", "Music"):
            os.makedirs(os.path.join(h, n))
        self.assertEqual(ss.quick_paths(h), [os.path.join(h, "Downloads"), os.path.join(h, "Documents")])

    def test_not_installed(self):
        ss.CLAMSCAN = os.path.join(self.d, "missing")
        self.assertFalse(ss.available())
        self.assertEqual(ss.scan(["/tmp"])["error"], "not-installed")
        self.assertEqual(ss.scan_file("/etc/hostname"), "unavailable")
        self.assertEqual(ss.main(["yathin-scan", "--timer"]), 0)      # quiet, no nagging

    def test_scan_quarantine_restore_delete(self):
        dl = os.path.join(self.d, "Downloads")
        os.makedirs(dl)
        bad, good = os.path.join(dl, "eicar.com"), os.path.join(dl, "notes.txt")
        for p in (bad, good):
            open(p, "w").write("x")
        res = ss.scan([dl])
        self.assertTrue(res["ok"])
        self.assertEqual(res["found"], [(bad, EICAR_NAME)])
        self.assertFalse(os.path.exists(bad))
        self.assertTrue(os.path.exists(good))
        name = res["quarantined"][0]
        q = os.path.join(ss.QDIR, name)
        self.assertEqual(stat.S_IMODE(os.stat(q).st_mode), 0)
        idx = json.load(open(ss.INDEX))
        self.assertEqual(idx[0]["from"], bad)
        self.assertEqual(ss.restore(name), bad)
        self.assertTrue(os.path.exists(bad))
        self.assertEqual(json.load(open(ss.INDEX)), [])
        self.assertEqual(ss.scan_file(bad), "infected:" + EICAR_NAME)
        name2 = json.load(open(ss.INDEX))[0]["name"]
        ss.delete(name2)
        self.assertFalse(os.path.exists(os.path.join(ss.QDIR, name2)))
        self.assertFalse(ss.precheck(good) is False)

    def test_precheck_blocks(self):
        p = os.path.join(self.d, "setup-eicar.exe")
        open(p, "w").write("x")
        self.assertFalse(ss.precheck(p))
        self.assertFalse(os.path.exists(p))

    def test_weekly_timer(self):
        u = os.path.join(I, "usr/lib/systemd/user")
        timer = open(os.path.join(u, "yathin-scan.timer")).read()
        svc = open(os.path.join(u, "yathin-scan.service")).read()
        self.assertIn("OnCalendar=weekly", timer)
        self.assertIn("ExecStart=/usr/bin/yathin-scan --timer", svc)
        self.assertIn("ConditionPathExists=/usr/bin/clamscan", svc)
        # enabled by the chroot hook (no symlink in git: it breaks the Pages deploys)
        self.assertFalse(os.path.lexists(os.path.join(I, "etc/systemd/user/timers.target.wants/yathin-scan.timer")))
        hook = open(os.path.join(HERE, "..", "config", "hooks", "normal", "0600-system-tools.hook.chroot")).read()
        self.assertIn("systemctl --global enable yathin-scan.timer", hook)
        self.assertIn("/usr/lib/systemd/user/yathin-scan.timer /etc/systemd/user/timers.target.wants/yathin-scan.timer", hook)


if __name__ == "__main__":
    unittest.main(verbosity=1)
