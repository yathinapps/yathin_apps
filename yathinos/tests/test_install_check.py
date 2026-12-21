#!/usr/bin/env python3
"""Yathin OS 0.2.4 installing next to Windows: the BitLocker pre-check (install_check.py), the install-debian
wrapper (0100 hook), Calamares' partition.conf and bootloader-config (shared EFI partition, os-prober,
signed shim/GRUB, no live-only wrapper on the installed system). No GTK needed.
usage: python3 yathinos/tests/test_install_check.py"""
import json
import os
import sys
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
C = os.path.join(HERE, "..", "config")
I = os.path.join(C, "includes.chroot")
LIB = os.path.join(I, "usr", "lib", "yathinos")
sys.path.insert(0, LIB)
import install_check as ic  # noqa: E402

# lsblk -J -b -o NAME,PATH,FSTYPE,PARTTYPE,SIZE,LABEL,PARTLABEL,TYPE on a Windows 11 laptop
def lsblk(c_fstype="BitLocker"):
    return json.dumps({"blockdevices": [
        {"name": "nvme0n1", "path": "/dev/nvme0n1", "fstype": None, "parttype": None, "size": 1024209543168,
         "label": None, "partlabel": None, "type": "disk", "children": [
            {"name": "nvme0n1p1", "path": "/dev/nvme0n1p1", "fstype": "vfat",
             "parttype": "c12a7328-f81f-11d2-ba4b-00a0c93ec93b", "size": 272629760, "label": "SYSTEM",
             "partlabel": "EFI system partition", "type": "part"},
            {"name": "nvme0n1p2", "path": "/dev/nvme0n1p2", "fstype": None,
             "parttype": "e3c9e316-0b5c-4db8-817d-f92df00215ae", "size": 16777216, "label": None,
             "partlabel": "Microsoft reserved partition", "type": "part"},
            {"name": "nvme0n1p3", "path": "/dev/nvme0n1p3", "fstype": c_fstype,
             "parttype": "ebd0a0a2-b9e5-4433-87c0-68b6b72699c7", "size": 1021000000000, "label": None,
             "partlabel": "Basic data partition", "type": "part"},
            {"name": "nvme0n1p4", "path": "/dev/nvme0n1p4", "fstype": "ntfs",
             "parttype": "de94bba4-06d1-4d40-a16a-bfd50179d6ac", "size": 2147483648, "label": "WINRE_DRV",
             "partlabel": "Basic data partition", "type": "part"}]},
        {"name": "sda", "path": "/dev/sda", "fstype": "iso9660", "parttype": None, "size": 31000000000,
         "label": "YATHINOS_0_2_4", "partlabel": None, "type": "disk"}]})


class Scan(unittest.TestCase):
    def test_bitlocker_found(self):
        f = ic.scan(lsblk())
        self.assertEqual([b["path"] for b in f["bitlocker"]], ["/dev/nvme0n1p3"])
        self.assertEqual([e["path"] for e in f["esp"]], ["/dev/nvme0n1p1"])
        self.assertEqual(f["windows"], [])          # the recovery partition isn't "Windows"

    def test_plain_ntfs(self):
        f = ic.scan(lsblk("ntfs"))
        self.assertEqual(f["bitlocker"], [])
        self.assertEqual([w["path"] for w in f["windows"]], ["/dev/nvme0n1p3"])

    def test_message(self):
        head, body = ic.bitlocker_message(ic.scan(lsblk()))
        self.assertEqual(head, "BitLocker is on")
        for words in ("/dev/nvme0n1p3", "1021 GB", "recovery key", "Suspend protection", "Shrink Volume",
                      "/boot/efi without formatting", "Erase disk"):
            self.assertIn(words, body)

    def test_main_no_bitlocker_no_window(self):
        run = mock.Mock(return_value=mock.Mock(stdout=lsblk("ntfs")))
        with mock.patch.object(ic.subprocess, "run", run), mock.patch.object(ic, "gui") as g:
            self.assertEqual(ic.main(["install_check.py"]), 0)
            g.assert_not_called()

    def test_main_bitlocker_cancel_and_continue(self):
        run = mock.Mock(return_value=mock.Mock(stdout=lsblk()))
        with mock.patch.object(ic.subprocess, "run", run):
            with mock.patch.object(ic, "gui", return_value=False):
                self.assertEqual(ic.main(["install_check.py"]), 1)
            with mock.patch.object(ic, "gui", return_value=True):
                self.assertEqual(ic.main(["install_check.py"]), 0)
            with mock.patch.object(ic, "gui", side_effect=RuntimeError("no display")):
                self.assertEqual(ic.main(["install_check.py"]), 0)

    def test_broken_lsblk_never_blocks(self):
        with mock.patch.object(ic.subprocess, "run", side_effect=OSError("no lsblk")):
            self.assertEqual(ic.main(["install_check.py"]), 0)
        with mock.patch.object(ic.subprocess, "run", return_value=mock.Mock(stdout="not json")):
            self.assertEqual(ic.main(["install_check.py"]), 0)


class InstallerFiles(unittest.TestCase):
    def test_wrapper_in_hook(self):
        t = open(os.path.join(C, "hooks", "normal", "0100-yathinos.hook.chroot")).read()
        self.assertIn("dpkg-divert --package yathinos-installer --rename --divert /usr/bin/install-debian.calamares", t)
        self.assertIn("/usr/bin/python3 /usr/lib/yathinos/install_check.py || exit 0", t)
        self.assertIn('exec /usr/bin/install-debian.calamares "$@"', t)

    def test_partition_conf(self):
        t = open(os.path.join(I, "etc", "calamares", "modules", "partition.conf")).read()
        self.assertIn('efiSystemPartition: "/boot/efi"', t)
        self.assertIn("allowManualPartitioning: true", t)
        self.assertIn('defaultFileSystemType: "ext4"', t)

    def test_bootloader_config(self):
        t = open(os.path.join(LIB, "bootloader-config")).read()
        self.assertIn("GRUB_DISABLE_OS_PROBER=false", t)
        self.assertIn("/usr/sbin/update-grub", t)
        self.assertIn("dpkg-divert --package yathinos-installer --rename --remove /usr/bin/install-debian", t)
        self.assertNotIn("mkfs", t)                 # never formats anything (the ESP is Calamares' mount)
        self.assertIn("apt-get update", t)          # the ISO has no apt lists since 0.2.4


if __name__ == "__main__":
    unittest.main(verbosity=2)
