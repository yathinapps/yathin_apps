#!/usr/bin/env python3
"""Unit tests for hwinfo (laptop/Mac detection) and laptop-input-setup with fake DMI, PCI and /proc/modules.
No real hardware, root or GTK needed.  usage: python3 yathinos/tests/test_hwinfo.py"""
import importlib.machinery
import importlib.util
import os
import shutil
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.path.join(HERE, "..", "config", "includes.chroot", "usr", "lib", "yathinos")
sys.path.insert(0, LIB)
import hwinfo  # noqa: E402

# PCI ids: Apple T2 bridge, T2 secure enclave, Intel and AMD devices that every laptop has
T2_BRIDGE = ("0x106b", "0x1801")
T2_SEP = ("0x106b", "0x1802")
INTEL_HOST = ("0x8086", "0x9b61")
INTEL_ISH = ("0x8086", "0x02fc")
AMD_HOST = ("0x1022", "0x1630")
APPLE_NVME_2015 = ("0x106b", "0x2001")


class FakeMachine:
    """A throwaway /sys and /proc: DMI strings, PCI devices, loaded and built-in modules."""

    def __init__(self, vendor="", product="", board_vendor="", pci=(), loaded=(), builtin=(), serio=False):
        self.root = tempfile.mkdtemp(prefix="yos-hw-")
        self.sys = os.path.join(self.root, "sys")
        self.proc = os.path.join(self.root, "proc")
        dmi = os.path.join(self.sys, "class", "dmi", "id")
        os.makedirs(dmi)
        os.makedirs(self.proc)
        for k, v in (("sys_vendor", vendor), ("product_name", product), ("board_vendor", board_vendor)):
            if v:
                with open(os.path.join(dmi, k), "w") as f:
                    f.write(v + "\n")
        for i, (ven, dev) in enumerate(pci):
            d = os.path.join(self.sys, "bus", "pci", "devices", "0000:%02x:00.0" % i)
            os.makedirs(d)
            with open(os.path.join(d, "vendor"), "w") as f:
                f.write(ven + "\n")
            with open(os.path.join(d, "device"), "w") as f:
                f.write(dev + "\n")
        with open(os.path.join(self.proc, "modules"), "w") as f:
            for m in loaded:
                f.write("%s 16384 0 - Live 0x0000000000000000\n" % m)
        for m in builtin:
            os.makedirs(os.path.join(self.sys, "module", m))
        if serio:
            os.makedirs(os.path.join(self.sys, "bus", "serio"))

    def __enter__(self):
        self._old = (hwinfo.SYS, hwinfo.PROC)
        hwinfo.SYS, hwinfo.PROC = self.sys, self.proc
        return self

    def __exit__(self, *_):
        hwinfo.SYS, hwinfo.PROC = self._old
        shutil.rmtree(self.root, ignore_errors=True)


def summary_drivers():
    return {drv: ok for _what, drv, ok in hwinfo.input_summary()}


class T2Macs(unittest.TestCase):
    def test_macbook_pro_2020_t2_without_driver(self):     # the user's laptop: 2020 Intel MacBook Pro, USB only
        with FakeMachine("Apple Inc.", "MacBookPro16,2", pci=[INTEL_HOST, T2_BRIDGE, T2_SEP], loaded=["usbhid"]):
            self.assertTrue(hwinfo.is_mac())
            self.assertEqual(hwinfo.mac_model(), "MacBookPro16,2")
            self.assertEqual(hwinfo.mac_model_name(), "MacBook Pro (13-inch, 2020, four ports) (MacBookPro16,2)")
            self.assertTrue(hwinfo.t2_present())
            self.assertFalse(hwinfo.t2_driver_ok())
            self.assertTrue(hwinfo.t2_needs_driver())
            self.assertEqual(hwinfo.mac_keyboard_kind(), "t2")
            self.assertTrue(hwinfo.natural_scroll_default())
            d = summary_drivers()
            self.assertIn("apple-bce", d)
            self.assertFalse(d["apple-bce"])
            self.assertIn("apple-touchbar", d)
            self.assertNotIn("applespi", d)

    def test_t2_with_driver_loaded(self):
        with FakeMachine("Apple Inc.", "MacBookAir9,1", pci=[T2_BRIDGE], loaded=["apple_bce", "hid_apple"]):
            self.assertTrue(hwinfo.t2_driver_ok())
            self.assertFalse(hwinfo.t2_needs_driver())
            self.assertTrue(summary_drivers()["apple-bce"])
            self.assertTrue(summary_drivers()["hid-apple"])

    def test_t2_driver_built_in(self):                    # /sys/module/apple_bce without /proc/modules entry
        with FakeMachine("Apple Inc.", "MacBookPro15,1", pci=[T2_BRIDGE], builtin=["apple_bce"]):
            self.assertTrue(hwinfo.t2_driver_ok())

    def test_t2_found_by_pci_only(self):                   # unknown model id, T2 seen on PCI
        with FakeMachine("Apple Inc.", "MacBookPro99,9", pci=[T2_SEP]):
            self.assertTrue(hwinfo.t2_present())
            self.assertEqual(hwinfo.mac_model_name(), "MacBookPro99,9")

    def test_t2_found_by_model_only(self):                 # PCI not readable, model id says T2
        with FakeMachine("Apple Inc.", "Macmini8,1"):
            self.assertTrue(hwinfo.t2_present())
            self.assertEqual(hwinfo.mac_keyboard_kind(), "t2")

    def test_every_t2_model(self):
        for model in hwinfo.T2_MODELS:
            with FakeMachine("Apple Inc.", model):
                self.assertTrue(hwinfo.t2_present(), model)
                self.assertIn(model, hwinfo.mac_model_name())

    def test_pci_ids_case_insensitive(self):
        with FakeMachine("Apple Inc.", "Mac", pci=[("0x106B", "0x1801")]):
            self.assertTrue(hwinfo.t2_present())


class OtherMacs(unittest.TestCase):
    def test_spi_macbook_pro_2017(self):
        with FakeMachine("Apple Inc.", "MacBookPro14,1", pci=[INTEL_HOST, APPLE_NVME_2015], loaded=["applespi"]):
            self.assertFalse(hwinfo.t2_present())
            self.assertEqual(hwinfo.mac_keyboard_kind(), "spi")
            self.assertEqual(hwinfo.mac_model_name(), "MacBook Pro (13-inch, 2017, two ports) (MacBookPro14,1)")
            d = summary_drivers()
            self.assertTrue(d["applespi"])
            self.assertNotIn("apple-bce", d)

    def test_every_spi_model(self):
        for model in hwinfo.SPI_MODELS:
            with FakeMachine("Apple Inc.", model):
                self.assertEqual(hwinfo.mac_keyboard_kind(), "spi", model)

    def test_older_mac_usb_keyboard(self):
        with FakeMachine("Apple Inc.", "MacBookPro11,1", pci=[INTEL_HOST], loaded=["bcm5974", "hid_apple"]):
            self.assertEqual(hwinfo.mac_keyboard_kind(), "usb")
            self.assertTrue(summary_drivers()["bcm5974"])
            self.assertTrue(hwinfo.natural_scroll_default())

    def test_mac_by_board_vendor(self):
        with FakeMachine("", "MacBookAir7,2", board_vendor="Apple Inc."):
            self.assertTrue(hwinfo.is_mac())
            self.assertEqual(hwinfo.mac_model(), "MacBookAir7,2")


class NonMacs(unittest.TestCase):
    def test_dell_i2c_touchpad(self):
        with FakeMachine("Dell Inc.", "XPS 13 9310", pci=[INTEL_HOST, INTEL_ISH],
                         loaded=["i2c_hid_acpi", "hid_multitouch", "intel_ish_ipc"]):
            self.assertFalse(hwinfo.is_mac())
            self.assertEqual(hwinfo.mac_model(), "")
            self.assertEqual(hwinfo.mac_model_name(), "")
            self.assertEqual(hwinfo.mac_keyboard_kind(), "")
            self.assertFalse(hwinfo.t2_present())
            self.assertFalse(hwinfo.t2_needs_driver())
            self.assertFalse(hwinfo.natural_scroll_default())
            d = summary_drivers()
            self.assertTrue(d["i2c-hid"])
            self.assertTrue(d["hid-multitouch"])
            self.assertNotIn("apple-bce", d)
            self.assertNotIn("hid-apple", d)

    def test_thinkpad_ps2_synaptics(self):
        with FakeMachine("LENOVO", "20U9CTO1WW", pci=[INTEL_HOST], loaded=["psmouse"], serio=True):
            d = summary_drivers()
            self.assertTrue(d["i8042/psmouse"])
            self.assertFalse(d["i2c-hid"])

    def test_amd_laptop_old_i2c_hid_name(self):            # kernels before 5.12 call it i2c_hid
        with FakeMachine("ASUSTeK COMPUTER INC.", "Zenbook UM425", pci=[AMD_HOST], loaded=["i2c_hid"]):
            self.assertTrue(summary_drivers()["i2c-hid"])

    def test_apple_pci_device_on_a_pc_is_not_t2(self):     # e.g. an Apple Thunderbolt adapter on a PC
        with FakeMachine("HP", "EliteBook 840 G7", pci=[("0x106b", "0x003f")]):
            self.assertFalse(hwinfo.t2_present())

    def test_empty_sysfs(self):                            # containers, VMs without DMI
        with FakeMachine():
            self.assertFalse(hwinfo.is_mac())
            self.assertFalse(hwinfo.t2_present())
            self.assertEqual(hwinfo.pci_ids(), set())
            self.assertEqual(hwinfo.loaded_modules(), set())
            self.assertTrue(hwinfo.input_summary())
        old = hwinfo.SYS
        hwinfo.SYS = "/nonexistent-yathinos"
        try:
            self.assertEqual(hwinfo.pci_ids(), set())
            self.assertEqual(hwinfo.dmi("sys_vendor"), "")
        finally:
            hwinfo.SYS = old

    def test_module_name_dash_or_underscore(self):
        with FakeMachine(loaded=["hid_multitouch"]):
            self.assertTrue(hwinfo.module_loaded("hid-multitouch"))
            self.assertTrue(hwinfo.module_loaded("hid_multitouch"))
            self.assertFalse(hwinfo.module_loaded("hid-apple"))


def load_setup():
    path = os.path.join(LIB, "laptop-input-setup")
    loader = importlib.machinery.SourceFileLoader("laptop_input_setup", path)
    spec = importlib.util.spec_from_loader("laptop_input_setup", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


class LaptopInputSetup(unittest.TestCase):
    def run_setup(self, machine):
        etc = tempfile.mkdtemp(prefix="yos-etc-")
        mod = load_setup()
        mod.ETC = etc
        os.environ["YATHINOS_ETC"] = etc
        try:
            with machine:
                mod.main()
            with open(os.path.join(etc, "dconf/db/local.d/50-yathin-touchpad")) as f:
                dconf = f.read()
            with open(os.path.join(etc, "X11/xorg.conf.d/41-yathin-natural-scroll.conf")) as f:
                xorg = f.read()
        finally:
            os.environ.pop("YATHINOS_ETC", None)
            shutil.rmtree(etc, ignore_errors=True)
        return dconf, xorg

    def test_mac_gets_natural_scrolling(self):
        dconf, xorg = self.run_setup(FakeMachine("Apple Inc.", "MacBookPro16,2", pci=[T2_BRIDGE]))
        self.assertIn("tap-to-click=true", dconf)
        self.assertIn("natural-scroll=true", dconf)
        self.assertIn('"NaturalScrolling" "true"', xorg)

    def test_pc_keeps_classic_scrolling(self):
        dconf, xorg = self.run_setup(FakeMachine("Dell Inc.", "XPS 13 9310"))
        self.assertIn("tap-to-click=true", dconf)
        self.assertIn("natural-scroll=false", dconf)
        self.assertIn('"NaturalScrolling" "false"', xorg)


if __name__ == "__main__":
    unittest.main(verbosity=1)
