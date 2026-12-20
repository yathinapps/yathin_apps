#!/usr/bin/env python3
"""Unit tests for Updates (updates_core), Drivers (drivers_detect, apt_components) and power modes
(power_core), with mocked GitHub answers, apt output, lspci/lsusb/hwinfo text and a fake powerprofilesctl.
No network, root, GTK or hardware needed.  usage: python3 yathinos/tests/test_system_tools.py"""
import json
import os
import stat
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.path.join(HERE, "..", "config", "includes.chroot", "usr", "lib", "yathinos")
sys.path.insert(0, LIB)
import apt_components as ac  # noqa: E402
import drivers_detect as dd  # noqa: E402
import power_core as pc  # noqa: E402
import updates_core as uc  # noqa: E402

RELEASES = [
    {"tag_name": "cue-prism-v1.0.2", "draft": False, "prerelease": False, "html_url": "https://x/prism"},
    {"tag_name": "yathinos-v0.1", "draft": False, "prerelease": False, "html_url": "https://x/0.1"},
    {"tag_name": "yathinos-v0.3", "draft": False, "prerelease": False, "html_url": "https://x/0.3",
     "name": "Yathin OS 0.3"},
    {"tag_name": "yathinos-v0.4", "draft": True, "prerelease": False, "html_url": "https://x/0.4-draft"},
    {"tag_name": "yathinos-v0.3.5-beta", "draft": False, "prerelease": True, "html_url": "https://x/beta"},
    {"tag_name": "yathinos-0.2.10", "draft": False, "prerelease": False, "html_url": "https://x/0.2.10"},
]

LSPCI = """\
00:02.0 VGA compatible controller [0300]: Intel Corporation TigerLake-LP GT2 [Iris Xe Graphics] [8086:9a49] (rev 01)
01:00.0 3D controller [0302]: NVIDIA Corporation GA107M [GeForce RTX 3050 Mobile] [10de:25a2] (rev a1)
00:14.3 Network controller [0280]: Intel Corporation Wi-Fi 6 AX201 [8086:a0f0] (rev 20)
02:00.0 Ethernet controller [0200]: Realtek Semiconductor Co., Ltd. RTL8111/8168 PCI Express Gigabit Ethernet [10ec:8168] (rev 15)
"""
LSPCI_AMD_BCM = """\
05:00.0 VGA compatible controller [0300]: Advanced Micro Devices, Inc. [AMD/ATI] Renoir [1002:1636] (rev c6)
03:00.0 Network controller [0280]: Broadcom Inc. and subsidiaries BCM4360 802.11ac Wireless Network Adapter [14e4:43a0] (rev 03)
04:00.0 Network controller [0280]: Broadcom Inc. and subsidiaries BCM43142 802.11b/g/n [14e4:4365] (rev 01)
06:00.0 Network controller [0280]: Realtek Semiconductor Co., Ltd. RTL8822CE 802.11ac PCIe Wireless Network Adapter [10ec:c822]
"""
LSUSB = """\
Bus 001 Device 002: ID 8087:0026 Intel Corp. AX201 Bluetooth
Bus 001 Device 004: ID 03f0:c311 HP, Inc HP DeskJet 2700 series
Bus 001 Device 005: ID 0bda:8179 Realtek Semiconductor Corp. RTL8188EUS 802.11n Wireless Network Adapter
Bus 001 Device 006: ID 046d:c52b Logitech, Inc. Unifying Receiver
"""
HWINFO = """\
printer:
  /dev/usb/lp0         Brother HL-L2350DW series
mouse:
  /dev/input/mice      Logitech Unifying Receiver
"""


class Versions(unittest.TestCase):
    def test_parse(self):
        self.assertEqual(uc.parse_version("yathinos-v0.2.10"), (0, 2, 10))
        self.assertEqual(uc.parse_version("0.3"), (0, 3))
        self.assertIsNone(uc.parse_version("nightly"))
        self.assertTrue(uc.is_newer((0, 2, 10), (0, 2, 9)))
        self.assertTrue(uc.is_newer((0, 3), (0, 2, 10)))
        self.assertFalse(uc.is_newer((0, 3, 0), (0, 3)))

    def test_current_version_from_os_release(self):
        with tempfile.NamedTemporaryFile("w", delete=False) as f:
            f.write('NAME="Yathin OS"\nVERSION_ID="0.2.1"\n')
        try:
            self.assertEqual(uc.current_version(f.name), "0.2.1")
        finally:
            os.unlink(f.name)
        self.assertEqual(uc.current_version("/nonexistent"), uc.FALLBACK_VERSION)

    def test_latest_skips_drafts_prereleases_and_other_apps(self):
        r = uc.latest_os_release(RELEASES)
        self.assertEqual(r["version"], "0.3")
        self.assertEqual(r["url"], "https://x/0.3")


class CheckOs(unittest.TestCase):
    def op(self, data):
        return lambda _req, _t: json.dumps(data)

    def test_newer(self):
        r = uc.check_os(self.op(RELEASES), installed="0.2.1")
        self.assertEqual(r["state"], "newer")
        self.assertEqual(r["message"], "Yathin OS 0.3 is available")
        self.assertEqual(r["url"], "https://x/0.3")

    def test_current(self):
        r = uc.check_os(self.op(RELEASES), installed="0.3")
        self.assertEqual(r["state"], "current")
        r = uc.check_os(self.op([]), installed="0.2.1")
        self.assertEqual(r["state"], "current")

    def test_offline(self):
        def boom(_req, _t):
            raise uc.Offline("no route")
        r = uc.check_os(boom, installed="0.2.1")
        self.assertEqual(r["state"], "offline")
        self.assertIn("offline", r["message"])

    def test_bad_json(self):
        r = uc.check_os(lambda *_: "{not json", installed="0.2.1")
        self.assertEqual(r["state"], "error")

    def test_urlerror_is_offline(self):
        import urllib.error

        def err(_req, _t):
            raise urllib.error.URLError("Temporary failure in name resolution")
        self.assertRaises(uc.Offline, uc.fetch_releases, err)


class AptStatus(unittest.TestCase):
    def test_lines(self):
        self.assertEqual(uc.parse_status("dlstatus:1:12.5:Retrieving file 1 of 3\n"),
                         ("download", 12.5, "Retrieving file 1 of 3"))
        self.assertEqual(uc.parse_status("pmstatus:bash:40.0:Installing bash (amd64)"),
                         ("install", 40.0, "Installing bash (amd64)"))
        self.assertEqual(uc.parse_status("pmerror:foo:50:subprocess failed")[0], "error")
        self.assertEqual(uc.parse_status("STAGE:upgrade"), ("stage", None, "upgrade"))
        self.assertEqual(uc.parse_status("UPGRADABLE:7"), ("count", None, "7"))
        self.assertEqual(uc.parse_status("DONE")[0], "done")
        self.assertEqual(uc.parse_status("FAILED:x"), ("failed", None, "x"))
        self.assertIsNone(uc.parse_status("Hit:1 http://deb.debian.org/debian bookworm InRelease"))

    def test_friendly_errors(self):
        self.assertIn("password", uc.friendly_error("", 126))
        self.assertIn("already running", uc.friendly_error(
            "E: Could not get lock /var/lib/dpkg/lock-frontend. It is held by process 1234", 100))
        self.assertIn("internet", uc.friendly_error("Err:1 http://deb.debian.org Temporary failure resolving", 100))
        self.assertIn("signing-key", uc.friendly_error("W: GPG error: ... NO_PUBKEY ABCD", 100))
        self.assertIn("disk space", uc.friendly_error("E: You don't have enough free space in /var/cache", 100))
        self.assertIn("Broken packages", uc.friendly_error("E: Broken packages", 100))

    def test_install_uses_system_update_when_present(self):
        self.assertEqual(uc.helper_cmd("install", exists=lambda p: True),
                         ["pkexec", "/usr/lib/yathinos/system-update", "apply"])
        self.assertEqual(uc.helper_cmd("install", exists=lambda p: False), ["pkexec", uc.HELPER, "install"])
        self.assertEqual(uc.helper_cmd("check", exists=lambda p: True), ["pkexec", uc.HELPER, "check"])

    def test_helper_never_mentions_a_yathin_repo(self):
        txt = open(os.path.join(LIB, "update-root")).read()
        self.assertNotIn("sources.list", txt.split("#!/bin/sh", 1)[1].split("export", 1)[1])
        self.assertNotIn("add-apt-repository", txt)


class Drivers(unittest.TestCase):
    def test_intel_nvidia_laptop(self):
        items = dd.detect(LSPCI, LSUSB, HWINFO, t2=False)
        kinds = [(i["kind"], i["vendor"]) for i in items]
        self.assertIn(("graphics", "Intel"), kinds)
        self.assertIn(("graphics", "NVIDIA"), kinds)
        nv = [i for i in items if i["vendor"] == "NVIDIA"][0]
        self.assertIn("nvidia-driver", nv["packages"])
        self.assertIn("GeForce RTX 3050 Mobile", nv["name"])
        wifi = [i for i in items if i["kind"] == "wifi"]
        self.assertEqual(wifi[0]["packages"], ["firmware-iwlwifi"])
        self.assertTrue(any("firmware-realtek" in i["packages"] for i in wifi))   # USB RTL8188EUS
        self.assertFalse(any("Ethernet" in i["name"] for i in items))
        printers = [i["name"] for i in items if i["kind"] == "printer"]
        self.assertEqual(len(printers), 2, printers)                               # HP over USB + Brother (hwinfo)
        self.assertTrue(any("DeskJet" in p for p in printers))
        self.assertTrue(any("Brother" in p for p in printers))

    def test_amd_broadcom_realtek(self):
        items = dd.detect(LSPCI_AMD_BCM, "", "", t2=False)
        amd = [i for i in items if i["vendor"] == "AMD"][0]
        self.assertEqual(amd["packages"], ["firmware-amd-graphics"])
        bcm = [i for i in items if i["vendor"] == "Broadcom"]
        self.assertEqual(bcm[0]["packages"], ["broadcom-sta-dkms"])                # BCM4360 needs wl
        self.assertEqual(bcm[1]["packages"], [])                                   # brcmfmac chip
        rtl = [i for i in items if i["vendor"] == "Realtek"][0]
        self.assertEqual(rtl["packages"], ["firmware-realtek"])

    def test_t2_mac(self):
        items = dd.detect("", "", "", t2=True, mac_t2_installer=True)
        self.assertEqual(items[0]["special"], "mac-t2")
        items = dd.detect("", "", "", t2=True, mac_t2_installer=False)
        self.assertIsNone(items[0]["special"])

    def test_every_recommendation_is_allowlisted(self):
        items = dd.detect(LSPCI + LSPCI_AMD_BCM, LSUSB, HWINFO, t2=True, mac_t2_installer=True)
        for it in items:
            for p in it["packages"]:
                self.assertIn(p, dd.ALLOWED)
        self.assertEqual(set(dd.ALLOWED) >= {"nvidia-driver", "firmware-amd-graphics", "firmware-iwlwifi",
                                             "firmware-realtek", "broadcom-sta-dkms", "printer-driver-all",
                                             "cups"}, True)

    def test_installed(self):
        q = "cups installed\nnvidia-driver not-installed\nfirmware-iwlwifi installed\n"
        self.assertEqual(dd.installed(["cups", "nvidia-driver", "firmware-iwlwifi"], q),
                         {"cups", "firmware-iwlwifi"})


class AptComponents(unittest.TestCase):
    LIST = ("deb http://deb.debian.org/debian/ bookworm main\n"
            "deb http://security.debian.org/debian-security bookworm-security main contrib\n"
            "deb [signed-by=/x.gpg arch=amd64] https://deb.debian.org/debian bookworm-updates main # c\n"
            "# deb https://apt.yathin.example/ stable main\n"
            "deb https://dl.google.com/linux/chrome/deb/ stable main\n")

    def test_list(self):
        new, ch = ac.fix_list(self.LIST, ["contrib", "non-free-firmware"])
        self.assertTrue(ch)
        lines = new.splitlines()
        self.assertEqual(lines[0], "deb http://deb.debian.org/debian/ bookworm main contrib non-free-firmware")
        self.assertEqual(lines[1], "deb http://security.debian.org/debian-security bookworm-security main contrib "
                                   "non-free-firmware")
        self.assertTrue(lines[2].startswith("deb [signed-by=/x.gpg arch=amd64] https://deb.debian.org/debian "
                                            "bookworm-updates main contrib non-free-firmware"))
        self.assertEqual(lines[3], "# deb https://apt.yathin.example/ stable main")      # stays off
        self.assertEqual(lines[4], "deb https://dl.google.com/linux/chrome/deb/ stable main")
        again, ch2 = ac.fix_list(new, ["contrib", "non-free-firmware"])
        self.assertFalse(ch2)
        self.assertEqual(again, new)

    def test_deb822(self):
        src = ("Types: deb\nURIs: http://deb.debian.org/debian\nSuites: bookworm\nComponents: main\n\n"
               "Types: deb\nURIs: https://apt.yathin.example/\nSuites: stable\nComponents: main\nEnabled: no\n")
        new, ch = ac.fix_deb822(src, ["non-free", "non-free-firmware"])
        self.assertTrue(ch)
        self.assertIn("Components: main non-free non-free-firmware\n\nTypes", new)
        self.assertIn("Components: main\nEnabled: no", new)

    def test_ensure_on_a_tree(self):
        with tempfile.TemporaryDirectory() as root:
            os.makedirs(os.path.join(root, "etc/apt/sources.list.d"))
            with open(os.path.join(root, "etc/apt/sources.list"), "w") as f:
                f.write(self.LIST)
            ch = ac.ensure(["non-free-firmware"], root)
            self.assertEqual(len(ch), 1)
            self.assertEqual(ac.ensure(["non-free-firmware"], root), [])


class Power(unittest.TestCase):
    LIST = ("  performance:\n    Driver:     intel_pstate\n    Degraded:   no\n\n"
            "* balanced:\n    Driver:     intel_pstate\n\n  power-saver:\n    Driver:     intel_pstate\n")

    def test_parse(self):
        self.assertEqual(pc.parse_list(self.LIST), ("balanced", ["power-saver", "balanced", "performance"]))
        self.assertEqual(pc.parse_list("* balanced:\n  Driver: placeholder\n\n  power-saver:\n"),
                         ("balanced", ["power-saver", "balanced"]))

    def test_fake_ctl(self):
        with tempfile.TemporaryDirectory() as d:
            st = os.path.join(d, "state")
            open(st, "w").write("balanced")
            ctl = os.path.join(d, "powerprofilesctl")
            with open(ctl, "w") as f:
                f.write("#!/bin/sh\nS=%s\nif [ \"$1\" = set ]; then echo $2 > $S; exit 0; fi\n"
                        "a=$(cat $S)\nfor p in performance balanced power-saver; do\n"
                        "  [ $p = $a ] && echo \"* $p:\" || echo \"  $p:\"; echo '    Driver: fake'; echo; done\n" % st)
            os.chmod(ctl, os.stat(ctl).st_mode | stat.S_IEXEC)
            old = pc.CTL
            pc.CTL = ctl
            try:
                self.assertEqual(pc.state()["active"], "balanced")
                self.assertTrue(pc.set_profile("power-saver")[0])
                self.assertEqual(pc.state()["active"], "power-saver")
                self.assertFalse(pc.set_profile("turbo")[0])
            finally:
                pc.CTL = old


if __name__ == "__main__":
    unittest.main(verbosity=1)
