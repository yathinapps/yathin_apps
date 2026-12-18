#!/usr/bin/env python3
"""Unit tests for nmwifi (Yathin Wi-Fi) against a fake nmcli. No NetworkManager or GTK needed.
usage: python3 yathinos/tests/test_nmwifi.py"""
import os
import shutil
import stat
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "config", "includes.chroot", "usr", "lib", "yathinos"))
import nmwifi  # noqa: E402

SCAN = (
    "*:HomeNet:82:WPA2:AA\\:BB\\:CC\\:00\\:00\\:01\n"
    " :HomeNet:40:WPA2:AA\\:BB\\:CC\\:00\\:00\\:02\n"
    " :Cafe Free:67:--:AA\\:BB\\:CC\\:00\\:00\\:03\n"
    " :Weird\\:Name\\\\x:20:WPA1 WPA2:AA\\:BB\\:CC\\:00\\:00\\:04\n"
    " ::90:WPA2:AA\\:BB\\:CC\\:00\\:00\\:05\n"
    " :Neighbour 5G:91:WPA3:AA\\:BB\\:CC\\:00\\:00\\:06\n"
    "\n"
)

# A fake nmcli: answers from files in $FAKE_NM and logs every call to $FAKE_NM/calls.
FAKE = r'''#!/usr/bin/env python3
import os, sys
d = os.environ["FAKE_NM"]
a = sys.argv[1:]
with open(os.path.join(d, "calls"), "a") as f:
    f.write(" ".join(a) + "\n")
def out(name, rc=0):
    p = os.path.join(d, name)
    if os.path.exists(p):
        sys.stdout.write(open(p).read())
    sys.exit(rc)
j = " ".join(a)
if "dev wifi list" in j: out("scan")
if j.startswith("-t -f WIFI radio"): out("radio")
if j.startswith("radio wifi"): sys.exit(0)
if j.startswith("-t -f DEVICE,TYPE,STATE,CONNECTION device"): out("devices")
if j.startswith("-t -f NAME,UUID,TYPE connection show"): out("conns")
if j.startswith("-g 802-11-wireless.ssid connection show"):
    sys.stdout.write({"u-home": "HomeNet\n", "u-old": "OldNet\n"}.get(a[-1], "")); sys.exit(0)
if "dev wifi connect" in j:
    if "password" in a and a[a.index("password") + 1] != "rightpass":
        sys.stderr.write("Error: Connection activation failed: Secrets were required, but not provided.\n")
        sys.exit(4)
    sys.stdout.write("Device 'wlan0' successfully activated with 'x'.\n"); sys.exit(0)
if j.startswith("connection up uuid"): sys.exit(0)
if j.startswith("connection delete uuid"): sys.exit(0)
if j.startswith("device disconnect"): sys.exit(0)
sys.stderr.write("Error: unknown call\n"); sys.exit(2)
'''


class NmwifiTest(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        b = os.path.join(self.d, "nmcli")
        with open(b, "w") as f:
            f.write(FAKE)
        os.chmod(b, os.stat(b).st_mode | stat.S_IEXEC)
        os.environ["YATHINOS_NMCLI"] = b
        os.environ["FAKE_NM"] = self.d
        self.put("scan", SCAN)
        self.put("radio", "enabled\n")
        self.put("devices", "wlan0:wifi:connected:HomeNet\nenp3s0:ethernet:unavailable:--\nlo:loopback:unmanaged:--\n")
        self.put("conns", "HomeNet:u-home:802-11-wireless\nWired connection 1:u-eth:802-3-ethernet\n"
                          "OldNet:u-old:802-11-wireless\n")

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def put(self, name, text):
        with open(os.path.join(self.d, name), "w") as f:
            f.write(text)

    def calls(self):
        p = os.path.join(self.d, "calls")
        if not os.path.exists(p):
            return []
        with open(p) as f:
            return f.read().splitlines()

    # ---- parsing
    def test_split_terse_escapes(self):
        self.assertEqual(nmwifi.split_terse("a\\:b:c\\\\d:"), ["a:b", "c\\d", ""])

    def test_parse_wifi_list(self):
        nets = nmwifi.parse_wifi_list(SCAN)
        names = [n["ssid"] for n in nets]
        self.assertEqual(names, ["HomeNet", "Neighbour 5G", "Cafe Free", "Weird:Name\\x"])  # connected first
        home = nets[0]
        self.assertTrue(home["in_use"])
        self.assertEqual(home["signal"], 82)          # strongest AP of the two wins
        self.assertEqual(home["bars"], 4)
        self.assertTrue(home["secure"])
        cafe = nets[2]
        self.assertFalse(cafe["secure"])
        self.assertEqual(cafe["security"], "")
        self.assertEqual(nets[3]["security"], "WPA1 WPA2")
        self.assertNotIn("", names)                  # hidden network left out

    def test_parse_junk(self):
        self.assertEqual(nmwifi.parse_wifi_list(""), [])
        self.assertEqual(nmwifi.parse_wifi_list(None), [])
        self.assertEqual(nmwifi.parse_wifi_list("garbage\n::\n"), [])
        self.assertEqual(nmwifi.parse_wifi_list(" :Net:abc:WPA2:x")[0]["signal"], 0)

    def test_bars_and_icons(self):
        self.assertEqual([nmwifi.bars(s) for s in (0, 5, 6, 30, 50, 75, 100, "x", None)], [0, 0, 1, 2, 3, 4, 4, 0, 0])
        self.assertTrue(nmwifi.signal_icon(90).endswith("excellent-symbolic"))
        self.assertFalse(nmwifi.is_secure("--"))
        self.assertTrue(nmwifi.is_secure("WPA2"))

    # ---- calls through the fake nmcli
    def test_scan_uses_rescan(self):
        nets, err = nmwifi.scan(rescan=True)
        self.assertIsNone(err)
        self.assertEqual(len(nets), 4)
        self.assertIn("-t -f IN-USE,SSID,SIGNAL,SECURITY,BSSID dev wifi list --rescan yes", self.calls())

    def test_status(self):
        st = nmwifi.status()
        self.assertTrue(st["wifi_hw"])
        self.assertTrue(st["wifi_on"])
        self.assertEqual(st["ssid"], "HomeNet")
        self.assertTrue(st["online"])
        self.assertEqual(st["ethernet"], [{"device": "enp3s0", "state": "unavailable",
                                           "label": "Cable unplugged", "connected": False}])

    def test_status_offline_and_off(self):
        self.put("radio", "disabled\n")
        self.put("devices", "wlan0:wifi:unavailable:--\nenp3s0:ethernet:connected:Wired connection 1\n")
        st = nmwifi.status()
        self.assertFalse(st["wifi_on"])
        self.assertEqual(st["ssid"], "")
        self.assertTrue(st["online"])                 # through Ethernet
        self.assertEqual(st["ethernet"][0]["label"], "Connected")

    def test_no_wifi_adapter(self):
        self.put("devices", "enp3s0:ethernet:disconnected:--\n")
        st = nmwifi.status()
        self.assertFalse(st["wifi_hw"])
        self.assertFalse(st["online"])
        self.assertEqual(nmwifi.disconnect(), (False, "No Wi-Fi adapter found"))

    def test_connect_ok_and_wrong_password(self):
        ok, msg = nmwifi.connect("Weird:Name", "rightpass")
        self.assertTrue(ok, msg)
        self.assertIn("dev wifi connect Weird:Name password rightpass", self.calls())
        ok, msg = nmwifi.connect("HomeNet", "nope12345")
        self.assertFalse(ok)
        self.assertEqual(msg, "Wrong password. Check it and try again")

    def test_saved_connect_disconnect_forget(self):
        self.assertEqual(nmwifi.saved_wifi(), {"HomeNet": ["u-home"], "OldNet": ["u-old"]})
        self.assertEqual(nmwifi.connect_saved("HomeNet"), (True, "Connected to HomeNet"))
        self.assertIn("connection up uuid u-home", self.calls())
        self.assertEqual(nmwifi.disconnect(), (True, "Disconnected"))
        self.assertIn("device disconnect wlan0", self.calls())
        self.assertEqual(nmwifi.forget("OldNet"), (True, "Forgot OldNet"))
        self.assertIn("connection delete uuid u-old", self.calls())
        self.assertFalse(nmwifi.forget("Nope")[0])

    def test_toggle(self):
        self.assertEqual(nmwifi.set_wifi(False), (True, None))
        self.assertIn("radio wifi off", self.calls())

    def test_missing_nmcli(self):
        os.environ["YATHINOS_NMCLI"] = os.path.join(self.d, "does-not-exist")
        nets, err = nmwifi.scan()
        self.assertEqual(nets, [])
        self.assertEqual(err, "NetworkManager isn't available on this system")

    def test_friendly_errors(self):
        f = nmwifi.friendly_error
        self.assertEqual(f("Error: No network with SSID 'x' found."), "That network is out of range now. Refresh and try again")
        self.assertEqual(f("Error: Wi-Fi is disabled"), "Wi-Fi is turned off")
        self.assertEqual(f("", 124), "It took too long to connect. Move closer to the router and try again")
        self.assertEqual(f("Error: something odd"), "something odd")


if __name__ == "__main__":
    unittest.main(verbosity=1)
