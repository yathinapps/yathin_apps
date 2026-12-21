#!/usr/bin/env python3
"""Yathin OS 0.2.4 dual boot: Settings > Startup (startup_core.py, startup-root), the installed GRUB scripts
(09_yathin_mac_t2 with GRUB_DEFAULT=saved / grub-reboot, 11_yathin_safe_graphics), /etc/default/grub.d,
the polkit action, and the Settings page registration. No GTK and no GRUB needed: the grub.d scripts run
against a stub grub-mkconfig_lib and a fake /boot.
usage: python3 yathinos/tests/test_startup.py"""
import importlib.machinery
import importlib.util
import os
import re
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
I = os.path.join(HERE, "..", "config", "includes.chroot")
LIB = os.path.join(I, "usr", "lib", "yathinos")
sys.path.insert(0, LIB)
import startup_core as sc  # noqa: E402

GRUBD = os.path.join(I, "etc", "grub.d")
DEFAULTS = os.path.join(I, "etc", "default", "grub.d", "yathinos.cfg")
POLICY = os.path.join(I, "usr", "share", "polkit-1", "actions", "org.yathinos.startup.policy")

# what grub-mkconfig makes on a Lenovo with Windows 11 (09 + 10_linux + 11 + 30_os-prober + 30_uefi-firmware)
GRUB_CFG = r"""
### BEGIN /etc/grub.d/00_header ###
if [ -s $prefix/grubenv ]; then
  load_env
fi
if [ "${next_entry}" ] ; then
   set default="${next_entry}"
   set next_entry=
   save_env next_entry
   set boot_once=true
else
   set default="${saved_entry}"
fi
function load_video {
  if [ x$feature_all_video_module = xy ]; then
    insmod all_video
  fi
}
### BEGIN /etc/grub.d/09_yathin_mac_t2 ###
menuentry 'Yathin OS' --class debian --class gnu-linux --class os --id yathin-default {
	load_video
	linux	/boot/vmlinuz-7.3.4+deb13-amd64 root=UUID=abcd ro quiet splash
}
menuentry 'Yathin OS (Mac with T2 chip)' --class debian --class gnu-linux --class os --id yathin-mac-t2 {
	linux	/boot/vmlinuz-6.18.70-1-t2-bookworm root=UUID=abcd ro quiet splash intel_iommu=on
}
### BEGIN /etc/grub.d/10_linux ###
menuentry 'Yathin OS' --class debian --class gnu-linux --class os $menuentry_id_option 'gnulinux-simple-abcd' {
	load_video
	if [ x$feature_platform_search_hint = xy ]; then
	  search --no-floppy --fs-uuid --set=root abcd
	fi
	linux	/boot/vmlinuz-7.3.4+deb13-amd64 root=UUID=abcd ro quiet splash
}
submenu 'Advanced options for Yathin OS' $menuentry_id_option 'gnulinux-advanced-abcd' {
	menuentry 'Yathin OS, with Linux 7.3.4+deb13-amd64' --class debian $menuentry_id_option 'gnulinux-7.3.4+deb13-amd64-advanced-abcd' {
		linux	/boot/vmlinuz-7.3.4+deb13-amd64 root=UUID=abcd ro quiet splash
	}
	menuentry 'Windows lookalike inside a submenu' --class windows $menuentry_id_option 'not-top-level' {
		chainloader /EFI/x.efi
	}
}
### BEGIN /etc/grub.d/11_yathin_safe_graphics ###
menuentry 'Yathin OS (safe graphics)' --class debian --class gnu-linux --class os --id yathin-safe-graphics {
	linux	/boot/vmlinuz-7.3.4+deb13-amd64 root=UUID=abcd ro quiet nomodeset
}
### BEGIN /etc/grub.d/30_os-prober ###
menuentry 'Windows Boot Manager (on /dev/nvme0n1p1)' --class windows --class os $menuentry_id_option 'osprober-efi-1A2B-3C4D' {
	insmod part_gpt
	insmod fat
	search --no-floppy --fs-uuid --set=root 1A2B-3C4D
	chainloader /EFI/Microsoft/Boot/bootmgfw.efi
}
### BEGIN /etc/grub.d/30_uefi-firmware ###
menuentry 'UEFI Firmware Settings' $menuentry_id_option 'uefi-firmware' {
	fwsetup
}
"""


def load_helper():
    path = os.path.join(LIB, "startup-root")
    loader = importlib.machinery.SourceFileLoader("startup_root", path)
    spec = importlib.util.spec_from_loader("startup_root", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


class ParseGrub(unittest.TestCase):
    def setUp(self):
        self.e = sc.parse_grub_cfg(GRUB_CFG)

    def test_top_level_entries_only(self):
        titles = [x["title"] for x in self.e]
        self.assertEqual(titles, ["Yathin OS", "Yathin OS (Mac with T2 chip)", "Yathin OS", "Yathin OS (safe graphics)",
                                  "Windows Boot Manager (on /dev/nvme0n1p1)", "UEFI Firmware Settings"])
        self.assertNotIn("not-top-level", [x["id"] for x in self.e])

    def test_ids_and_kinds(self):
        by = {x["id"]: x["kind"] for x in self.e}
        self.assertEqual(by["yathin-default"], "yathin")
        self.assertEqual(by["gnulinux-simple-abcd"], "yathin")
        self.assertEqual(by["osprober-efi-1A2B-3C4D"], "windows")
        self.assertEqual(by["uefi-firmware"], "other")
        self.assertEqual([w["id"] for w in sc.windows_entries(self.e)], ["osprober-efi-1A2B-3C4D"])

    def test_yathin_id(self):
        self.assertEqual(sc.yathin_entry_id(self.e), "yathin-default")
        no09 = [x for x in self.e if not x["id"].startswith("yathin-")]
        self.assertEqual(sc.yathin_entry_id(no09), "gnulinux-simple-abcd")
        self.assertEqual(sc.yathin_entry_id([]), "0")

    def test_quoted_title_with_apostrophe(self):
        e = sc.parse_grub_cfg("menuentry 'Praveen'\\''s Windows' --class windows $menuentry_id_option 'w1' {\n}\n")
        self.assertEqual(e[0]["title"], "Praveen's Windows")
        self.assertEqual(e[0]["kind"], "windows")


class Settings(unittest.TestCase):
    def setUp(self):
        self.e = sc.parse_grub_cfg(GRUB_CFG)

    def test_render(self):
        t = sc.render_cfg("yathin", 5)
        cfg = sc.parse_shell_cfg(t)
        self.assertEqual(cfg["GRUB_DEFAULT"], "saved")
        self.assertEqual(cfg["GRUB_SAVEDEFAULT"], "false")
        self.assertEqual(cfg["GRUB_TIMEOUT"], "5")
        self.assertEqual(cfg["GRUB_TIMEOUT_STYLE"], "menu")
        self.assertEqual(cfg["GRUB_DISABLE_OS_PROBER"], "false")
        self.assertEqual(sc.parse_shell_cfg(sc.render_cfg("last", 10))["GRUB_SAVEDEFAULT"], "true")
        self.assertEqual(sc.parse_shell_cfg(sc.render_cfg("windows", 0))["GRUB_TIMEOUT_STYLE"], "hidden")

    def test_render_rejects_bad_input(self):
        for mode, t in (("macos", 5), ("yathin", -1), ("yathin", 61), ("yathin; rm -rf /", 5)):
            with self.assertRaises(ValueError):
                sc.render_cfg(mode, t)
        with self.assertRaises(ValueError):
            sc.render_cfg("yathin", "5; reboot")

    def test_saved_target(self):
        self.assertEqual(sc.saved_target("yathin", self.e), "yathin-default")
        self.assertEqual(sc.saved_target("windows", self.e), "osprober-efi-1A2B-3C4D")
        self.assertIsNone(sc.saved_target("last", self.e))
        with self.assertRaises(LookupError):
            sc.saved_target("windows", [x for x in self.e if x["kind"] != "windows"])

    def test_current(self):
        st = sc.current(self.e, sc.parse_grubenv("# GRUB Environment Block\nsaved_entry=osprober-efi-1A2B-3C4D\n"),
                        {"GRUB_TIMEOUT": "10"})
        self.assertEqual((st["mode"], st["timeout"]), ("windows", 10))
        st = sc.current(self.e, {}, {"GRUB_SAVEDEFAULT": "true", "GRUB_TIMEOUT": "5"})
        self.assertEqual(st["mode"], "last")
        st = sc.current(self.e, {"saved_entry": "yathin-default"}, {"GRUB_TIMEOUT": "x"})
        self.assertEqual((st["mode"], st["timeout"]), ("yathin", 5))

    def test_once_ok(self):
        self.assertTrue(sc.once_ok("ext2\n", "")[0])
        self.assertFalse(sc.once_ok("btrfs\n", "")[0])
        self.assertFalse(sc.once_ok("ext2", "cryptodisk luks2")[0])
        self.assertFalse(sc.once_ok("ext2", "lvm")[0])

    def test_commands_use_pkexec_helper(self):
        self.assertEqual(sc.set_command("windows", 5), ["pkexec", sc.HELPER, "set", "windows", "5"])
        self.assertEqual(sc.once_command(), ["pkexec", sc.HELPER, "reboot-windows"])
        with self.assertRaises(ValueError):
            sc.set_command("other", 5)


class Helper(unittest.TestCase):
    def setUp(self):
        self.h = load_helper()
        self.tmp = tempfile.mkdtemp()
        self.cfg = os.path.join(self.tmp, "grub.cfg")
        with open(self.cfg, "w") as f:
            f.write(GRUB_CFG)
        self.p = [mock.patch.object(self.h.sc, "GRUB_CFG", self.cfg),
                  mock.patch.object(self.h.sc, "STARTUP_CFG", os.path.join(self.tmp, "grub.d", "zz-yathin-startup.cfg")),
                  mock.patch.object(self.h.sc, "is_live", return_value=False),
                  mock.patch.object(self.h.os, "geteuid", return_value=0)]
        for p in self.p:
            p.start()
        self.calls = []
        self.h.run = lambda argv: (self.calls.append(argv), 0)[1]

    def tearDown(self):
        for p in self.p:
            p.stop()

    def test_set_windows(self):
        self.assertEqual(self.h.main(["startup-root", "set", "windows", "10"]), 0)
        self.assertEqual(self.calls, [["update-grub"], ["grub-set-default", "osprober-efi-1A2B-3C4D"]])
        cfg = sc.parse_shell_cfg(open(self.h.sc.STARTUP_CFG).read())
        self.assertEqual((cfg["GRUB_DEFAULT"], cfg["GRUB_TIMEOUT"], cfg["GRUB_SAVEDEFAULT"]), ("saved", "10", "false"))

    def test_set_yathin_and_last(self):
        self.assertEqual(self.h.main(["startup-root", "set", "yathin", "5"]), 0)
        self.assertEqual(self.calls[-1], ["grub-set-default", "yathin-default"])
        self.calls.clear()
        self.assertEqual(self.h.main(["startup-root", "set", "last", "3"]), 0)
        self.assertEqual(self.calls, [["update-grub"]])      # GRUB saves the choice itself

    def test_rejects(self):
        self.assertEqual(self.h.main(["startup-root", "set", "evil", "5"]), 2)
        self.assertEqual(self.h.main(["startup-root", "set", "yathin", "99"]), 2)
        self.assertEqual(self.h.main(["startup-root", "rm", "-rf"]), 2)
        self.assertEqual(self.calls, [])
        with mock.patch.object(self.h.os, "geteuid", return_value=1000):
            self.assertEqual(self.h.main(["startup-root", "set", "yathin", "5"]), 1)
        with mock.patch.object(self.h.sc, "is_live", return_value=True):
            self.assertEqual(self.h.main(["startup-root", "set", "yathin", "5"]), 4)

    def test_no_windows(self):
        with open(self.cfg, "w") as f:
            f.write(GRUB_CFG.split("### BEGIN /etc/grub.d/30_os-prober")[0])
        self.assertEqual(self.h.main(["startup-root", "set", "windows", "5"]), 3)
        self.assertEqual(self.calls, [["update-grub"]])      # one new os-prober search, then no
        self.assertEqual(self.h.main(["startup-root", "reboot-windows"]), 3)

    def test_reboot_windows(self):
        probe = mock.Mock(side_effect=[mock.Mock(stdout="ext2\n"), mock.Mock(stdout="\n")])
        with mock.patch.object(self.h.subprocess, "run", probe):
            self.assertEqual(self.h.main(["startup-root", "reboot-windows"]), 0)
        self.assertEqual(self.calls, [["grub-reboot", "osprober-efi-1A2B-3C4D"], ["systemctl", "reboot"]])

    def test_reboot_windows_refused_on_btrfs(self):
        probe = mock.Mock(side_effect=[mock.Mock(stdout="btrfs\n"), mock.Mock(stdout="\n")])
        with mock.patch.object(self.h.subprocess, "run", probe):
            self.assertEqual(self.h.main(["startup-root", "reboot-windows"]), 5)
        self.assertEqual(self.calls, [])


def run_grubd(script, boot_files, env_extra=None, pin=None):
    """Run an /etc/grub.d script against a fake /boot and a stub grub-mkconfig_lib; returns stdout."""
    tmp = tempfile.mkdtemp()
    boot = os.path.join(tmp, "boot")
    os.makedirs(boot)
    for n in boot_files:
        open(os.path.join(boot, n), "w").close()
    pinf = os.path.join(tmp, "default-kernel")
    if pin:
        with open(pinf, "w") as f:
            f.write(pin + "\n")
    lib = os.path.join(tmp, "lib.sh")
    with open(lib, "w") as f:
        f.write('make_system_path_relative_to_its_root() { echo "$1" | sed "s#^%s##"; }\n'
                'prepare_grub_to_access_device() { echo "search --fs-uuid --set=root abcd"; }\n'
                'gettext_printf() { :; }\n'
                'save_default_entry() { [ "x${GRUB_SAVEDEFAULT}" = "xtrue" ] && echo "savedefault"; true; }\n' % tmp)
    src = open(os.path.join(GRUBD, script)).read()
    src = src.replace(". /usr/share/grub/grub-mkconfig_lib", ". " + lib).replace("/boot/", boot + "/")
    src = src.replace("/etc/yathinos/default-kernel", pinf)
    sp = os.path.join(tmp, script)
    with open(sp, "w") as f:
        f.write(src)
    env = dict(os.environ, GRUB_DEVICE="/dev/nvme0n1p2", GRUB_DEVICE_UUID="", GRUB_DEVICE_BOOT="/dev/nvme0n1p2",
               GRUB_CMDLINE_LINUX="", GRUB_CMDLINE_LINUX_DEFAULT="quiet splash", GRUB_FS="ext2")
    env.update(env_extra or {})
    return subprocess.run(["sh", sp], capture_output=True, text=True, env=env, check=True).stdout


class GrubScripts(unittest.TestCase):
    BOOT = ["vmlinuz-7.3.4+deb13-amd64", "initrd.img-7.3.4+deb13-amd64", "vmlinuz-6.18.70-1-t2-bookworm",
            "initrd.img-6.18.70-1-t2-bookworm"]

    def test_09_respects_saved_and_once(self):
        out = run_grubd("09_yathin_mac_t2", self.BOOT, {"GRUB_DEFAULT": "saved"})
        self.assertIn('if [ "${boot_once}" != "true" ]; then', out)
        self.assertIn('-z "${saved_entry}" -o "${saved_entry}" = "yathin-default"', out)
        self.assertIn('set default=yathin-mac-t2', out)
        e = sc.parse_grub_cfg(out)
        self.assertEqual([x["id"] for x in e], ["yathin-default", "yathin-mac-t2"])
        self.assertIn("/boot/vmlinuz-7.3.4+deb13-amd64", out)
        self.assertNotIn("savedefault", out)
        # the default is only touched inside the if (never unconditionally after 00_header's saved/next_entry)
        head = out.split("menuentry")[0]
        self.assertEqual(len(re.findall(r"^set default", head, re.M)), 0)

    def test_09_savedefault_for_last_used(self):
        out = run_grubd("09_yathin_mac_t2", self.BOOT, {"GRUB_DEFAULT": "saved", "GRUB_SAVEDEFAULT": "true"})
        self.assertEqual(out.count("savedefault"), 2)

    def test_09_leaves_custom_default_alone(self):
        out = run_grubd("09_yathin_mac_t2", self.BOOT, {"GRUB_DEFAULT": "2"})
        self.assertNotIn("set default", out)

    def test_09_pinned_dkms_kernel(self):
        out = run_grubd("09_yathin_mac_t2", self.BOOT + ["vmlinuz-6.12.95+deb12-amd64"], {"GRUB_DEFAULT": "saved"},
                        pin="6.12.95+deb12-amd64")
        first = out.split("menuentry")[1]
        self.assertIn("vmlinuz-6.12.95+deb12-amd64", first)

    def test_11_safe_graphics(self):
        out = run_grubd("11_yathin_safe_graphics", self.BOOT)
        e = sc.parse_grub_cfg(out)
        self.assertEqual([(x["title"], x["id"]) for x in e], [("Yathin OS (safe graphics)", "yathin-safe-graphics")])
        line = [ln for ln in out.splitlines() if ln.strip().startswith("linux")][0]
        self.assertIn("nomodeset", line)
        self.assertNotIn("splash", line)
        self.assertIn("vmlinuz-7.3.4+deb13-amd64", line)
        self.assertNotIn("t2", line)
        self.assertIn("initrd.img-7.3.4+deb13-amd64", out)

    def test_scripts_executable(self):
        for n in ("09_yathin_mac_t2", "11_yathin_safe_graphics"):
            self.assertTrue(os.access(os.path.join(GRUBD, n), os.X_OK), n)


class Files(unittest.TestCase):
    def test_grub_defaults(self):
        cfg = sc.parse_shell_cfg(open(DEFAULTS).read())
        self.assertEqual(cfg["GRUB_DISABLE_OS_PROBER"], "false")
        self.assertEqual(cfg["GRUB_DEFAULT"], "saved")
        self.assertEqual(cfg["GRUB_TIMEOUT"], "5")
        # Settings' file is read after this one (grub-mkconfig sources grub.d/*.cfg in order)
        self.assertLess("yathinos.cfg", os.path.basename(sc.STARTUP_CFG))

    def test_polkit(self):
        t = open(POLICY).read()
        self.assertIn('<action id="org.yathinos.startup">', t)
        self.assertIn("/usr/lib/yathinos/startup-root", t)
        self.assertIn("<allow_active>auth_admin_keep</allow_active>", t)
        self.assertNotIn("<allow_active>yes", t)
        self.assertTrue(os.access(os.path.join(LIB, "startup-root"), os.X_OK))

    def test_settings_page_registered(self):
        t = open(os.path.join(LIB, "yathin_settings.py")).read()
        self.assertIn('("startup", "Startup",', t)
        self.assertIn('"startup": self.startup_page', t)
        self.assertIn("from startup_page import StartupPage", t)

    def test_os_prober_and_signed_boot_packages(self):
        pl = open(os.path.join(HERE, "..", "config", "package-lists", "yathinos.list.chroot")).read().split()
        for p in ("os-prober", "ntfs-3g", "shim-signed", "grub-efi-amd64-signed"):
            self.assertIn(p, pl)


if __name__ == "__main__":
    unittest.main(verbosity=2)
