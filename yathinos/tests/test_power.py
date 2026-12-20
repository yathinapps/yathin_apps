#!/usr/bin/env python3
"""Yathin OS Power dialog (power.py / yathin-power): action table, commands, confirm texts, live-USB
detection, CLI dispatch, launcher, icon, dock pin, Ctrl+Alt+Delete binding and the polkit rule.
No GTK needed: the GUI is only imported when the dialog opens.
usage: python3 yathinos/tests/test_power.py"""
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
import power  # noqa: E402

RULE = os.path.join(I, "etc", "polkit-1", "rules.d", "50-yathinos-power.rules")
EXPECTED_POLKIT = {
    "org.freedesktop.login1.power-off", "org.freedesktop.login1.power-off-multiple-sessions",
    "org.freedesktop.login1.reboot", "org.freedesktop.login1.reboot-multiple-sessions",
    "org.freedesktop.login1.suspend", "org.freedesktop.login1.suspend-multiple-sessions",
}


class Actions(unittest.TestCase):
    def test_ids_and_order(self):
        self.assertEqual([a[0] for a in power.ACTIONS], ["poweroff", "reboot", "suspend", "logout", "lock"])
        self.assertEqual(set(power.BY_ID), {"poweroff", "reboot", "suspend", "logout", "lock"})

    def test_commands_go_through_logind_or_session(self):
        self.assertEqual(power.command("poweroff"), ["systemctl", "poweroff"])
        self.assertEqual(power.command("reboot"), ["systemctl", "reboot"])
        self.assertEqual(power.command("suspend"), ["systemctl", "suspend"])
        self.assertEqual(power.command("lock"), ["loginctl", "lock-session"])
        self.assertEqual(power.command("logout")[0], "gnome-session-quit")
        self.assertIn("--logout", power.command("logout"))
        for aid in power.BY_ID:  # never forces past inhibitors, never sudo
            c = power.command(aid)
            self.assertNotIn("sudo", c)
            self.assertNotIn("pkexec", c)
            self.assertFalse(any("ignore-inhibitors" in x or x == "-i" or x == "--force" for x in c), c)

    def test_command_is_a_copy(self):
        c = power.command("poweroff")
        c.append("x")
        self.assertEqual(power.command("poweroff"), ["systemctl", "poweroff"])

    def test_confirm_only_for_shutdown_and_restart(self):
        self.assertTrue(power.needs_confirm("poweroff"))
        self.assertTrue(power.needs_confirm("reboot"))
        for aid in ("suspend", "logout", "lock"):
            self.assertFalse(power.needs_confirm(aid))

    def test_labels_plain_words(self):
        labels = [a[1] for a in power.ACTIONS]
        self.assertEqual(labels, ["Shut down", "Restart", "Sleep", "Sign out", "Lock"])


class Confirm(unittest.TestCase):
    def test_shutdown_texts(self):
        h, b, ok = power.confirm_text("poweroff")
        self.assertEqual((h, ok), ("Shut down now?", "Shut down"))
        self.assertNotIn("USB", b)
        h, b, ok = power.confirm_text("poweroff", live=True)
        self.assertIn("live USB", b)
        self.assertIn("Remove the USB stick", b)

    def test_restart_texts(self):
        h, b, ok = power.confirm_text("reboot")
        self.assertEqual((h, ok), ("Restart now?", "Restart"))
        self.assertNotIn("USB", b)
        self.assertIn("live USB", power.confirm_text("reboot", live=True)[1])


class Live(unittest.TestCase):
    def _cmdline(self, text):
        f = tempfile.NamedTemporaryFile("w", delete=False)
        f.write(text)
        f.close()
        self.addCleanup(os.unlink, f.name)
        return f.name

    def test_live_detection(self):
        self.assertTrue(power.is_live(self._cmdline("BOOT_IMAGE=/live/vmlinuz boot=live components quiet\n")))
        self.assertFalse(power.is_live(self._cmdline("BOOT_IMAGE=/boot/vmlinuz root=UUID=x ro quiet\n")))
        self.assertFalse(power.is_live(self._cmdline("root=/dev/sda1 noboot=live\n")))
        self.assertFalse(power.is_live("/nonexistent/cmdline"))


class Cli(unittest.TestCase):
    def test_action_runs_command_without_dialog(self):
        with mock.patch.object(power.subprocess, "Popen") as P:
            P.return_value.wait.return_value = 0
            self.assertEqual(power.main(["yathin-power", "lock"]), 0)
            P.assert_called_once()
            self.assertEqual(P.call_args[0][0], ["loginctl", "lock-session"])
            self.assertTrue(P.call_args[1].get("start_new_session"))

    def test_unknown_action_prints_usage(self):
        with mock.patch.object(power.subprocess, "Popen") as P, mock.patch("sys.stdout"):
            self.assertEqual(power.main(["yathin-power", "selfdestruct"]), 2)
            self.assertEqual(power.main(["yathin-power", "lock", "extra"]), 2)
            P.assert_not_called()

    def test_no_args_opens_gui(self):
        with mock.patch.object(power, "gui", return_value=0) as g:
            self.assertEqual(power.main(["yathin-power"]), 0)
            g.assert_called_once()


class Files(unittest.TestCase):
    def test_wrapper(self):
        p = os.path.join(I, "usr", "bin", "yathin-power")
        self.assertTrue(os.access(p, os.X_OK), "yathin-power must be executable")
        self.assertIn("/usr/lib/yathinos/power.py", open(p).read())

    def test_desktop_entry(self):
        d = open(os.path.join(I, "usr", "share", "applications", "yathin-power.desktop")).read()
        self.assertIn("Exec=yathin-power\n", d)
        self.assertIn("Icon=yathin-power\n", d)
        self.assertIn("Name=Power\n", d)
        self.assertRegex(d, r"(?m)^Keywords=.*shut down.*restart")
        self.assertTrue(os.path.exists(os.path.join(I, "usr", "share", "icons", "hicolor", "scalable",
                                                    "apps", "yathin-power.svg")))

    def test_dock_and_shortcut(self):
        dc = open(os.path.join(I, "etc", "dconf", "db", "local.d", "00-yathinos")).read()
        fav = re.search(r"(?m)^favorite-apps=(.*)$", dc).group(1)
        self.assertIn("'yathin-power.desktop'", fav)
        self.assertRegex(dc, r"(?m)^logout=@as \[\]$")  # GNOME's own Ctrl+Alt+Del sign-out prompt is off
        blk = dc[dc.index("[org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/yathin-power]"):]
        blk = blk[:blk.index("\n[", 1)]
        self.assertIn("command='yathin-power'", blk)
        self.assertIn("binding='<Control><Alt>Delete'", blk)
        self.assertIn("custom-keybindings/yathin-power/'", dc)

    def test_polkit_rule_is_a_fixed_list(self):
        r = open(RULE).read()
        self.assertEqual(set(re.findall(r'"(org\.freedesktop\.login1\.[a-z-]+)"', r)), EXPECTED_POLKIT)
        self.assertIn("subject.local", r)
        self.assertIn("subject.active", r)
        self.assertNotIn("ignore-inhibit", r.replace("(ignore-inhibit)", ""))
        self.assertNotRegex(r, r"indexOf\(\"org\.freedesktop\.login1\.\"\)|startsWith|match\(")

    def test_polkit_rule_behaviour(self):
        """Run the rule in node when it is available: YES only for the listed actions, local+active."""
        node = next((p for p in ("/usr/bin/node", "/usr/local/bin/node") if os.path.exists(p)), None)
        if not node:
            self.skipTest("node not installed")
        js = ("var rules=[];var polkit={Result:{YES:'yes'},addRule:function(f){rules.push(f)}};\n"
              + open(RULE).read() +
              "\nfunction ask(id,l,a){return rules[0]({id:id},{local:l,active:a})||'none'}\n"
              "var out=[ask('org.freedesktop.login1.power-off',true,true),"
              "ask('org.freedesktop.login1.reboot-multiple-sessions',true,true),"
              "ask('org.freedesktop.login1.power-off',false,true),"
              "ask('org.freedesktop.login1.power-off',true,false),"
              "ask('org.freedesktop.login1.power-off-ignore-inhibit',true,true),"
              "ask('org.freedesktop.login1.set-wall-message',true,true)];console.log(out.join(','))\n")
        out = subprocess.run([node, "-e", js], capture_output=True, text=True, timeout=30).stdout.strip()
        self.assertEqual(out, "yes,yes,none,none,none,none")


if __name__ == "__main__":
    unittest.main(verbosity=1)
