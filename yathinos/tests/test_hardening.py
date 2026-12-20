"""Security hardening checks: sudoers on the installed system, polkit actions and helper allowlists."""
import glob
import os
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "config", "includes.chroot")
LIB = os.path.join(ROOT, "usr", "lib", "yathinos")
LOGIN = os.path.join(LIB, "login")

# ---- sudoers: harden drops every NOPASSWD file/line, keeps normal rules, locks root, enables ufw once
with tempfile.TemporaryDirectory() as t:
    os.makedirs(t + "/etc/sudoers.d")
    open(t + "/etc/sudoers.d/live", "w").write("user ALL=(ALL) NOPASSWD: ALL\n")
    open(t + "/etc/sudoers.d/README", "w").write("# NOPASSWD in a comment is fine\n")
    open(t + "/etc/sudoers", "w").write("root ALL=(ALL:ALL) ALL\n%sudo ALL=(ALL:ALL) ALL\nx ALL=NOPASSWD: ALL\n")
    os.makedirs(t + "/etc/lightdm")
    env = dict(os.environ, ROOT=t, RUN="echo")
    out = subprocess.run(["sh", os.path.join(LOGIN, "harden")], env=env, capture_output=True, text=True).stdout
    assert not os.path.exists(t + "/etc/sudoers.d/live"), out
    assert os.path.exists(t + "/etc/sudoers.d/README")
    s = open(t + "/etc/sudoers").read()
    assert "%sudo ALL=(ALL:ALL) ALL" in s and not re.search(r"(?m)^[^#]*NOPASSWD", s), s
    assert "passwd -l root" in out, out
    assert "ufw --force enable" in out and "ufw default deny incoming" in out, out
    assert "allow-guest=false" in open(t + "/etc/lightdm/lightdm.conf.d/50-yathinos-no-guest.conf").read()
    out2 = subprocess.run(["sh", os.path.join(LOGIN, "harden")], env=env, capture_output=True, text=True).stdout
    assert "ufw --force enable" not in out2, "firewall is only forced on at the first boot"
# harden runs on the installed system only (after the live branch exits)
pol = open(os.path.join(LOGIN, "login-policy")).read()
assert pol.index("exit 0") < pol.index("login/harden"), "harden must not run on the live USB"
# no NOPASSWD shipped in the image itself
for f in glob.glob(ROOT + "/etc/sudoers.d/*"):
    assert not re.search(r"(?m)^[^#]*NOPASSWD", open(f).read()), f

# ---- new Standard and Kids accounts are never put in the sudo group
helper = open(os.path.join(LOGIN, "accounts-helper")).read()
block = helper[helper.index('if kind == "admin":'):helper.index('if kind == "kids":')]
assert '"sudo"' in block and helper.count('"sudo"') == 1, "only admin accounts join sudo"

# ---- polkit: every admin action needs an admin password; only the own-password action is auth_self
SELF_OK = {"org.yathinos.accounts.password"}      # passwd-helper only changes PKEXEC_UID's own password
helpers = {}
for f in glob.glob(ROOT + "/usr/share/polkit-1/actions/*.policy"):
    for a in ET.parse(f).getroot().iter("action"):
        aid = a.get("id")
        d = a.find("defaults")
        for k in ("allow_any", "allow_inactive", "allow_active"):
            v = d.findtext(k)
            assert v in ("no", "auth_admin", "auth_admin_keep") or (aid in SELF_OK and v == "auth_self"), \
                (aid, k, v)
        for an in a.iter("annotate"):
            if an.get("key") == "org.freedesktop.policykit.exec.path":
                helpers[aid] = an.text
for aid, path in helpers.items():
    local = os.path.join(ROOT, path.lstrip("/"))
    assert os.path.exists(local), (aid, path)
    txt = open(local, errors="replace").read()
    # each helper refuses anything outside its allowlist (an explicit allowlist, a fixed action set or PKEXEC_UID)
    assert re.search(r"ALLOW|allowlist|Allowlist|case |usage|PKEXEC_UID|not allowed", txt), (aid, path)
assert "PKEXEC_UID" in open(os.path.join(LOGIN, "passwd-helper")).read()
# polkit .rules never hand out admin rights without a password
for f in glob.glob(ROOT + "/etc/polkit-1/rules.d/*.rules"):
    r = open(f).read()
    assert "org.freedesktop.policykit.exec" not in r and "org.yathinos." not in r, f
print("hardening OK: %d polkit helpers checked" % len(helpers))
