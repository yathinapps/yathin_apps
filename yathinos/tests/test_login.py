"""Sign-in and lock screen: config files, the accounts helpers' allowlists and GDM auto-login editing.

Runs without root: the helpers are exercised on their refusal paths and on a temporary daemon.conf.
"""
import configparser
import json
import os
import pwd
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "config", "includes.chroot")
LOGIN = os.path.join(ROOT, "usr", "lib", "yathinos", "login")
sys.path.insert(0, LOGIN)
import accountslib as al  # noqa: E402

FAILS = []


def check(cond, what):
    print(("ok   " if cond else "FAIL ") + what)
    if not cond:
        FAILS.append(what)


def p(*parts):
    return os.path.join(ROOT, *parts)


# ---- accountslib ----
check(al.valid_username("mounica") and al.valid_username("kid-2"), "usernames: normal ones pass")
for bad in ("", "Root", "root", "1abc", "a b", "x" * 40, "gdm", "ab:c"):
    check(not al.valid_username(bad), "usernames: %r refused" % bad)
check(al.suggest_username("Mounica P.") == "mounica", "suggest username from a name")
check(al.suggest_username("2Cool Kid") == "u2cool", "suggest username starts with a letter")
check(al.valid_full_name("Yathin Pedamallu") and not al.valid_full_name("a:b") and not al.valid_full_name("  "),
      "full names validated (no colon, not blank)")
check(al.password_problem("") and al.password_problem("abc") and al.password_problem("abcd", "abce"),
      "passwords: empty, short and mismatched refused")
check(al.password_problem("abcd\nx") is not None, "passwords: newline refused")
check(al.password_problem("good pass", "good pass") is None, "passwords: good one accepted")

DEBIAN = """# GDM configuration storage
[daemon]
# Uncomment the line below to force the login screen to use Xorg
WaylandEnable=false

# Enabling automatic login
#  AutomaticLoginEnable = true
#  AutomaticLogin = user1

[security]

[xdmcp]
"""
LIVE = DEBIAN.replace("[daemon]\n", "[daemon]\nAutomaticLoginEnable=true\nAutomaticLogin=yathin\n"
                      "TimedLoginEnable=true\nTimedLogin=yathin\nTimedLoginDelay=5\n")
check(al.autologin_user(DEBIAN) is None, "stock daemon.conf: no auto-login")
check(al.autologin_user(LIVE) == "yathin", "live-config daemon.conf: auto-login detected")
on = al.set_autologin(DEBIAN, "mounica")
check(al.autologin_user(on) == "mounica", "set_autologin on")
cp = configparser.ConfigParser(strict=True, interpolation=None)
cp.read_string(on)
check(cp.get("daemon", "AutomaticLogin") == "mounica" and cp.has_section("security"),
      "set_autologin keeps a valid keyfile with its sections")
off = al.set_autologin(LIVE, None)
check(al.autologin_user(off) is None, "set_autologin off clears live auto-login")
check(re.search(r"^TimedLoginEnable = false", off, re.M) is not None, "set_autologin off stops timed login")
check(al.set_autologin(al.set_autologin(DEBIAN, "a"), "a") == al.set_autologin(DEBIAN, "a"),
      "set_autologin is idempotent")
check(al.autologin_user(al.set_autologin("", "kid")) == "kid", "set_autologin adds a [daemon] section")

# ---- helpers: allowlist and refusals (no root needed) ----
env = dict(os.environ, PKEXEC_UID=str(os.getuid()) if os.getuid() >= 1000 else "1000")
tmp = tempfile.mkdtemp()
conf = os.path.join(tmp, "daemon.conf")
open(conf, "w").write(LIVE)
H = os.path.join(LOGIN, "accounts-helper")
PW = os.path.join(LOGIN, "passwd-helper")


def run(argv, stdin="", extra=None):
    e = dict(env, **(extra or {}))
    r = subprocess.run([sys.executable] + argv, input=stdin, capture_output=True, text=True, env=e)
    return r.returncode, (r.stdout + r.stderr).strip()


check(run([H, "rm", "-rf", "/"])[0] == 2, "accounts-helper refuses commands outside the allowlist")
check(run([H, "autologin", "maybe"])[0] == 2, "accounts-helper refuses bad autologin values")
check(run([H, "autologin", "on"], extra={"PKEXEC_UID": ""})[0] == 2, "accounts-helper needs pkexec")
if os.getuid() >= 1000 and not os.path.isdir("/run/live/medium"):
    code, _ = run([H, "autologin", "off"], extra={"YATHIN_GDM_CONF": conf})
    check(code == 0 and al.autologin_user(open(conf).read()) is None, "accounts-helper autologin off edits daemon.conf")
    code, _ = run([H, "autologin", "on"], extra={"YATHIN_GDM_CONF": conf})
    me = pwd.getpwuid(os.getuid()).pw_name
    check(code == 0 and al.autologin_user(open(conf).read()) == me, "accounts-helper autologin on, for the caller only")
    check(run([H, "adduser", "Bad Name", "standard"], "X\npassword\n")[0] == 4, "adduser refuses bad usernames")
    check(run([H, "adduser", me, "standard"], "X\npassword\n")[0] == 5, "adduser refuses existing users")
    check(run([H, "adduser", "newkid", "superuser"], "X\npassword\n")[0] == 2, "adduser refuses unknown types")
    check(run([H, "adduser", "newkid", "kids"], "X\nab\n")[0] == 4, "adduser refuses short passwords")
    check(run([PW, "set"], "ab\n")[0] == 4, "passwd-helper refuses short passwords")
check(run([PW, "set", "root"])[0] == 2, "passwd-helper only takes 'set' (the caller's own password)")
check(run([PW, "set"], "goodpass\n", {"PKEXEC_UID": "0"})[0] == 2, "passwd-helper never changes root's password")

# ---- polkit policy ----
pol = ET.parse(p("usr", "share", "polkit-1", "actions", "org.yathinos.accounts.policy")).getroot()
acts = {a.get("id"): a for a in pol.findall("action")}
check(set(acts) == {"org.yathinos.accounts.manage", "org.yathinos.accounts.password"}, "polkit: two actions")
for aid, path, auth in (("org.yathinos.accounts.manage", "/usr/lib/yathinos/login/accounts-helper", "auth_admin_keep"),
                        ("org.yathinos.accounts.password", "/usr/lib/yathinos/login/passwd-helper", "auth_self")):
    a = acts[aid]
    ex = [n.text for n in a.findall("annotate") if n.get("key") == "org.freedesktop.policykit.exec.path"]
    check(ex == [path] and os.path.exists(p(path.lstrip("/"))), "polkit: %s runs only %s" % (aid, path))
    check(a.find("defaults/allow_active").text == auth and a.find("defaults/allow_any").text == "no",
          "polkit: %s needs %s" % (aid, auth))

# ---- dconf keyfiles ----
for f in (p("etc", "dconf", "db", "local.d", "10-yathinos-lock"), p("usr", "share", "gdm", "dconf", "95-yathinos-login"),
          p("etc", "dconf", "db", "local.d", "00-yathinos")):
    c = configparser.ConfigParser(strict=True, interpolation=None)
    c.optionxform = str
    try:
        c.read(f)
        good = True
    except configparser.Error as e:
        good = False
        print(e)
    check(good, "dconf keyfile parses: %s" % os.path.basename(f))
lock = configparser.ConfigParser(interpolation=None)
lock.read(p("etc", "dconf", "db", "local.d", "10-yathinos-lock"))
check(lock.get("org/gnome/desktop/screensaver", "lock-enabled") == "true", "lock: locks (also before suspend)")
check(lock.get("org/gnome/desktop/screensaver", "lock-delay") == "uint32 0", "lock: no grace period")
check(lock.get("org/gnome/desktop/session", "idle-delay") == "uint32 600", "lock: 10 minutes idle")
check(lock.get("org/gnome/settings-daemon/plugins/media-keys", "screensaver") == "['<Super>l']", "lock: Super+L")
greeter = configparser.ConfigParser(interpolation=None)
greeter.read(p("usr", "share", "gdm", "dconf", "95-yathinos-login"))
logo = greeter.get("org/gnome/login-screen", "logo").strip("'")
check(os.path.exists(p(logo.lstrip("/"))), "greeter: logo file is shipped")
check(greeter.get("org/gnome/desktop/a11y", "always-show-universal-access-status") == "true",
      "greeter: accessibility menu always shown")
check(greeter.get("org/gnome/desktop/interface", "clock-show-date") == "true", "greeter: clock with date")
d00 = open(p("etc", "dconf", "db", "local.d", "00-yathinos")).read()
check("'yathinos-lock@yathinlooops'" in d00, "lock-screen extension is enabled")
logind = configparser.ConfigParser()
logind.read(p("etc", "systemd", "logind.conf.d", "yathinos-lid.conf"))
check(logind.get("Login", "HandleLidSwitch") == "suspend", "lid close suspends (and so locks)")

# ---- extension, unit, autostart, hook ----
ext = p("usr", "share", "gnome-shell", "extensions", "yathinos-lock@yathinlooops")
md = json.load(open(os.path.join(ext, "metadata.json")))
check(md["uuid"] == "yathinos-lock@yathinlooops" and "unlock-dialog" in md["session-modes"] and "43" in md["shell-version"],
      "extension metadata: unlock-dialog mode, GNOME 43")
js = open(os.path.join(ext, "extension.js")).read()
check("/usr/share/yathinos/login/login-bg.jpg" in js and "_createBackground" in js, "extension draws the login background")
unit = configparser.ConfigParser()
unit.read(p("etc", "systemd", "system", "yathin-login-policy.service"))
check("display-manager.service" in unit.get("Unit", "Before") and unit.get("Service", "Type") == "oneshot",
      "login-policy runs once before GDM")
hook = open(os.path.join(HERE, "..", "config", "hooks", "normal", "0200-login.hook.chroot")).read()
check("graphical.target.wants" in hook and "patch-gdm-theme" in hook and "generate-config" in hook,
      "hook enables the policy, patches the theme and regenerates the greeter config")
for f in ("login-policy", "accounts-helper", "passwd-helper", "patch-gdm-theme", "kids-first-login"):
    check(os.access(os.path.join(LOGIN, f), os.X_OK), "%s is executable" % f)
r = subprocess.run(["sh", "-n", os.path.join(LOGIN, "login-policy")], capture_output=True)
check(r.returncode == 0, "login-policy shell syntax")
r = subprocess.run(["sh", "-n", os.path.join(HERE, "..", "config", "hooks", "normal", "0200-login.hook.chroot")],
                   capture_output=True)
check(r.returncode == 0, "0200-login hook shell syntax")

print("\n%d failed" % len(FAILS))
sys.exit(1 if FAILS else 0)
