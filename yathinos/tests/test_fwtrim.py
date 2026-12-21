#!/usr/bin/env python3
"""Yathin OS 0.2.4 firmware + kernel for new laptops: fwtrim.py (old iwlwifi versions, router/phone/server
firmware), the kernel hook (trixie-backports kernel + firmware, SOF, alsa-ucm-conf), the live initrd slimming
and the squashfs excludes.
usage: python3 yathinos/tests/test_fwtrim.py"""
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
C = os.path.join(HERE, "..", "config")
I = os.path.join(C, "includes.chroot")
LIB = os.path.join(I, "usr", "lib", "yathinos")
sys.path.insert(0, LIB)
import fwtrim  # noqa: E402

FILES = ["iwlwifi-sc-a0-wh-b0-101.ucode"] + ["iwlwifi-sc-a0-wh-b0-c%d.ucode" % v for v in (101, 102, 103, 106, 107, 108)] \
    + ["iwlwifi-bz-b0-fm-c0-%d.ucode" % v for v in (92, 93, 94, 96, 97, 98, 100, 101)] \
    + ["iwlwifi-so-a0-gf-a0-%d.ucode" % v for v in (72, 89)] + ["iwlwifi-8265-36.ucode", "iwlwifi-cc-a0-72.ucode",
                                                               "iwlwifi-cc-a0-77.ucode"]


class Select(unittest.TestCase):
    def test_max_versions(self):
        m = fwtrim.iwl_max_versions(["iwlwifi-sc-a0-wh-b0-c110.ucode", "iwlwifi-bz-b0-fm-c0-100.ucode",
                                     "iwlwifi-bz-b0-fm-c0-93.ucode", "iwlwifi-cc-a0-77.ucode", "something.bin"])
        self.assertEqual(m, {"iwlwifi-sc-a0-wh-b0-c": [110], "iwlwifi-bz-b0-fm-c0-": [93, 100], "iwlwifi-cc-a0-": [77]})

    def test_keep_newest_supported(self):
        maxes = {"iwlwifi-sc-a0-wh-b0-c": [107], "iwlwifi-bz-b0-fm-c0-": [93, 100], "iwlwifi-cc-a0-": [77]}
        keep, drop = fwtrim.iwl_keep(FILES, maxes)
        self.assertIn("iwlwifi-sc-a0-wh-b0-c107.ucode", keep)      # newest <= the kernel's max
        self.assertNotIn("iwlwifi-sc-a0-wh-b0-c108.ucode", keep)   # too new for this kernel
        self.assertIn("iwlwifi-sc-a0-wh-b0-101.ucode", keep)       # family no kernel names: newest stays
        self.assertIn("iwlwifi-sc-a0-wh-b0-c106.ucode", drop)

        self.assertEqual({f for f in keep if "bz-b0" in f},
                         {"iwlwifi-bz-b0-fm-c0-93.ucode", "iwlwifi-bz-b0-fm-c0-100.ucode"})  # one per kernel
        self.assertIn("iwlwifi-so-a0-gf-a0-89.ucode", keep)      # no kernel knows "so" here: two newest stay
        self.assertIn("iwlwifi-so-a0-gf-a0-72.ucode", keep)
        self.assertIn("iwlwifi-bz-b0-fm-c0-92.ucode", drop)
        self.assertIn("iwlwifi-8265-36.ucode", keep)
        self.assertEqual(keep | drop, set(FILES))
        self.assertFalse(keep & drop)

    def test_sibling_family_max(self):
        # mainline lists iwlwifi-sc-a0-wh-a0-cNNN, not wh-b0 (the Lunar Lake BE201): the sc family's max counts
        keep, drop = fwtrim.iwl_keep(FILES, {"iwlwifi-sc-a0-wh-a0-c": [106], "iwlwifi-sc-a0-fm-c0-c": [106]})
        self.assertEqual({f for f in keep if "wh-b0-c" in f}, {"iwlwifi-sc-a0-wh-b0-c106.ucode"})
        self.assertEqual(fwtrim.sibling_max("iwlwifi-sc-a0-wh-b0-c", {"iwlwifi-sc2-a0-wh-a0-c": [99]}), [])
        self.assertEqual(fwtrim.family("iwlwifi-sc-a0-wh-b0-c"), ("sc", True))
        self.assertEqual(fwtrim.family("iwlwifi-sc-a0-wh-b0-"), ("sc", False))

    def test_every_family_keeps_one(self):
        keep, _ = fwtrim.iwl_keep(FILES, {"iwlwifi-cc-a0-": [50]})   # nothing <= max: still keep the newest two
        self.assertIn("iwlwifi-cc-a0-77.ucode", keep)
        self.assertIn("iwlwifi-cc-a0-72.ucode", keep)

    def test_trim_on_a_tree(self):
        tmp = tempfile.mkdtemp()
        fw = os.path.join(tmp, "firmware")
        iw = os.path.join(fw, "intel", "iwlwifi")
        os.makedirs(iw)
        for f in FILES:
            with open(os.path.join(iw, f), "wb") as fh:
                fh.write(b"x" * 1000)
            os.symlink("intel/iwlwifi/" + f, os.path.join(fw, f))
        for d in ("ath11k/IPQ8074/hw2.0", "ath11k/WCN6855/hw2.0", "ath12k/WCN7850/hw2.0", "mediatek/mt7996",
                  "intel/ice/ddp", "intel/vpu", "intel/ish"):
            os.makedirs(os.path.join(fw, d))
            with open(os.path.join(fw, d, "f.bin"), "wb") as fh:
                fh.write(b"y" * 10)
        for f in ("intel/ibt-0190-0291-iml.sfi", "mediatek/WIFI_RAM_CODE_MT7925_1_1.bin", "mediatek/mt7986_wm.bin"):
            open(os.path.join(fw, f), "w").close()
        with mock.patch.object(fwtrim, "module_firmware", return_value=["iwlwifi-sc-a0-wh-b0-c107.ucode"]):
            keep, drop, freed = fwtrim.trim(fw, "/nonexistent", log=lambda *_: None)
        left = set(os.listdir(iw))
        self.assertEqual(left, keep)
        self.assertIn("iwlwifi-sc-a0-wh-b0-c107.ucode", left)
        self.assertTrue(os.path.islink(os.path.join(fw, "iwlwifi-sc-a0-wh-b0-c107.ucode")))
        self.assertFalse(os.path.lexists(os.path.join(fw, "iwlwifi-sc-a0-wh-b0-c101.ucode")))   # dangling link gone
        for gone in ("ath11k/IPQ8074", "mediatek/mt7996", "intel/ice", "mediatek/mt7986_wm.bin"):
            self.assertFalse(os.path.exists(os.path.join(fw, gone)), gone)
        for kept in ("ath11k/WCN6855", "ath12k/WCN7850", "intel/vpu", "intel/ish", "intel/ibt-0190-0291-iml.sfi",
                     "mediatek/WIFI_RAM_CODE_MT7925_1_1.bin"):
            self.assertTrue(os.path.exists(os.path.join(fw, kept)), kept)
        self.assertGreater(freed, 0)

    def test_laptop_chips_never_trimmed(self):
        pats = " ".join(fwtrim.NOT_LAPTOP)
        for chip in ("WCN6855", "WCN7850", "QCA6174", "QCA6390", "mt7921", "mt7922", "mt7925", "rtw89", "iwlwifi",
                     "ibt", "vpu", "ish", "amdgpu", "amdnpu", "sof", "i915", "xe/"):
            self.assertNotIn(chip, pats)

    def test_dpkg_excludes(self):
        t = fwtrim.dpkg_excludes()
        self.assertIn("path-exclude=/usr/lib/firmware/mediatek/mt7996/*", t)
        self.assertIn("path-exclude=/usr/lib/firmware/qat_*.bin\n", t)


class Hooks(unittest.TestCase):
    def read(self, *p):
        return open(os.path.join(C, *p)).read()

    def test_kernel_hook(self):
        t = self.read("hooks", "normal", "0060-kernel.hook.chroot")
        self.assertIn("deb http://deb.debian.org/debian trixie-backports main non-free-firmware", t)
        self.assertIn("-t trixie-backports linux-image-amd64", t)
        self.assertIn("-t sid firmware-sof-signed", t)
        self.assertIn("Pin-Priority: -10", t)
        self.assertIn('rm -f "$SID" "$SIDP"', t)           # unstable is only used while building
        self.assertIn("rm -rf /boot/firmware", t)
        self.assertIn("UCMV=1.2.12", t)
        subprocess.run(["sh", "-n", os.path.join(C, "hooks", "normal", "0060-kernel.hook.chroot")], check=True)
        subprocess.run(["sh", "-n", os.path.join(C, "hooks", "normal", "0125-firmware-trim.hook.chroot")], check=True)

    def test_live_initrd_only_at_build_time(self):
        ex = self.read("rootfs", "excludes").split()
        for p in ("etc/yathinos/live-initrd", "etc/initramfs-tools/conf.d/zz-yathin-live.conf",
                  "etc/initramfs-tools/hooks/zz-yathin-live-slim", "boot/firmware", "var/lib/apt/lists/*",
                  "var/cache/apt/*.bin"):
            self.assertIn(p, ex)
        hook = os.path.join(I, "etc", "initramfs-tools", "hooks", "zz-yathin-live-slim")
        t = open(hook).read()
        self.assertIn("[ -e /etc/yathinos/live-initrd ] || exit 0", t)
        self.assertNotIn("drivers/gpu", t)                 # boot splash drivers stay
        for keep in ("drivers/usb", "drivers/nvme/host", "fs/squashfs", "fs/overlayfs", "fs/isofs", "drivers/hid"):
            self.assertNotIn(keep + " ", t)
        self.assertTrue(os.access(hook, os.X_OK))
        subprocess.run(["sh", "-n", hook], check=True)
        self.assertEqual(subprocess.run(["sh", hook, "prereqs"], capture_output=True, text=True).returncode, 0)

    def test_build_only_files_not_in_core_deb(self):
        t = open(os.path.join(HERE, "..", "pkg", "build-core-deb.sh")).read()
        line = [ln for ln in t.splitlines() if ln.startswith("BUILD_ONLY=")][0]
        for p in ("etc/yathinos/live-initrd", "etc/initramfs-tools/conf.d/zz-yathin-live.conf",
                  "etc/initramfs-tools/hooks/zz-yathin-live-slim"):
            self.assertIn(p, line)
        self.assertIn("$BUILD_ONLY; do rm -f", t)

    def test_slim_hook_on_a_tree(self):
        tmp = tempfile.mkdtemp()
        k = os.path.join(tmp, "usr", "lib", "modules", "7.3.4+deb13-amd64", "kernel")
        for d in ("drivers/net/ethernet/intel", "drivers/scsi/lpfc", "fs/xfs", "drivers/usb/storage",
                  "drivers/gpu/drm/xe", "fs/squashfs", "drivers/nvme/host"):
            os.makedirs(os.path.join(k, d))
        os.makedirs(os.path.join(tmp, "usr", "lib", "firmware", "cxgb4"))
        os.makedirs(os.path.join(tmp, "usr", "lib", "firmware", "i915"))
        hook = open(os.path.join(I, "etc", "initramfs-tools", "hooks", "zz-yathin-live-slim")).read()
        flag = os.path.join(tmp, "flag")
        open(flag, "w").close()
        hook = hook.replace("/etc/yathinos/live-initrd", flag)
        hp = os.path.join(tmp, "hook.sh")
        with open(hp, "w") as f:
            f.write(hook)
        subprocess.run(["sh", hp], check=True, env=dict(os.environ, DESTDIR=tmp, version="7.3.4+deb13-amd64"))
        left = {d for d in ("drivers/net/ethernet", "drivers/scsi/lpfc", "fs/xfs", "drivers/usb/storage",
                            "drivers/gpu/drm/xe", "fs/squashfs", "drivers/nvme/host") if os.path.isdir(os.path.join(k, d))}
        self.assertEqual(left, {"drivers/usb/storage", "drivers/gpu/drm/xe", "fs/squashfs", "drivers/nvme/host"})
        self.assertFalse(os.path.exists(os.path.join(tmp, "usr", "lib", "firmware", "cxgb4")))
        self.assertTrue(os.path.exists(os.path.join(tmp, "usr", "lib", "firmware", "i915")))
        os.remove(flag)          # no flag (installed system): nothing removed
        os.makedirs(os.path.join(k, "fs/xfs"))
        subprocess.run(["sh", hp], check=True, env=dict(os.environ, DESTDIR=tmp, version="7.3.4+deb13-amd64"))
        self.assertTrue(os.path.isdir(os.path.join(k, "fs/xfs")))

    def test_live_menu_safe_graphics(self):
        t = self.read("hooks", "normal", "0910-yathinos-input-menu.hook.binary")
        self.assertIn('GFX = "nomodeset"', t)
        self.assertIn('"Yathin OS (safe graphics)"', t)
        self.assertIn('FAILSAFE = "Yathin OS (fail-safe)"', t)
        self.assertIn("Yathin OS (fail-safe)", self.read("hooks", "normal", "0900-yathinos-menu.hook.binary"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
