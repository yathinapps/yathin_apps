#!/usr/bin/env python3
"""Yathin OS opt-in anonymous usage count (0.2.5): the logic, with no GTK.

Off unless the user says "Yes, count me" in the one-time dialog (usage_count.py) or turns on
Settings > About > "Send anonymous usage count". When on, Yathin OS sends plain GET requests to the free
Abacus counter (https://abacus.jasoncameron.dev), each one adds 1 to a number and nothing else:

  /hit/praveenp-yathinos/installs     once per installed system
  /hit/praveenp-yathinos/live-boots   once per boot of the live USB (boot=live on /proc/cmdline)
  /hit/praveenp-yathinos/active-days  at most once per calendar day per system

No name, account, hardware, IP, ID or anything else about the user is sent or kept by us.
The choice lives in ~/.config/yathinos/usage.json; the "already counted" markers live in
/var/lib/yathinos/usage/ (one per system, see /usr/lib/tmpfiles.d/yathinos-usage.conf), or in
~/.config/yathinos/ when that folder can't be written.
"""
import datetime
import json
import os
import time
import urllib.error
import urllib.request

BASE = "https://abacus.jasoncameron.dev"
NAMESPACE = "praveenp-yathinos"
KEYS = ("installs", "live-boots", "active-days")
TIMEOUT = 5                     # seconds per request
RETRY_WAITS = (0, 30, 60, 120, 240)   # quiet retries while offline (about 7.5 minutes in all)

CONFIG_DIR = os.path.join(os.environ.get("XDG_CONFIG_HOME", os.path.expanduser("~/.config")), "yathinos")
CHOICE_FILE = os.path.join(CONFIG_DIR, "usage.json")
SYSTEM_DIR = os.environ.get("YATHIN_USAGE_DIR", "/var/lib/yathinos/usage")
CMDLINE = os.environ.get("YATHIN_CMDLINE_FILE", "/proc/cmdline")
BOOT_ID = os.environ.get("YATHIN_BOOT_ID_FILE", "/proc/sys/kernel/random/boot_id")
KIDS_LIST = os.environ.get("YATHIN_KIDS_LIST", "/var/lib/yathinos/kids-users")

DIALOG_TITLE = "Help Yathin count how many people use Yathin OS?"
DIALOG_BODY = ("It sends one anonymous \u201chello\u201d with no name, no IP saved by us, nothing about you. "
               "You can change this in Yathin Settings.\n\n"
               "Say yes and get a free 3-day Yathin AI+ trial (separate from the 7-day trial). "
               "Sign in to Yathin AI to use it \u2014 you have 90 days.")
YES_LABEL = "Yes, count me"
NO_LABEL = "No thanks"
SETTING_TITLE = "Send anonymous usage count"
SETTING_SUBTITLE = ("Adds 1 to a public counter of Yathin OS installs, live USB starts and active days. "
                    "No name, no IP saved by us, nothing about you. Off unless you turn it on.")


def url(key, action="hit"):
    if key not in KEYS:
        raise ValueError("unknown usage key: %r" % key)
    return "%s/%s/%s/%s" % (BASE, action, NAMESPACE, key)


# ---------------------------------------------------------------- the user's choice
def load_choice(path=None):
    """True (yes), False (no) or None (never asked). Anything unreadable counts as never asked."""
    try:
        with open(path or CHOICE_FILE, encoding="utf-8") as f:
            v = json.load(f).get("send")
        return v if isinstance(v, bool) else None
    except (OSError, ValueError, AttributeError):
        return None


def save_choice(send, path=None, today=None):
    path = path or CHOICE_FILE
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = {"send": bool(send), "decided": (today or datetime.date.today()).isoformat(),
            "about": "Yathin OS anonymous usage count: true sends one counter tick, false sends nothing. "
                     "Change it in Yathin Settings > About."}
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
    os.replace(tmp, path)
    return data


# ---------------------------------------------------------------- what this system is
def read(path, default=""):
    try:
        with open(path, encoding="utf-8") as f:
            return f.read().strip()
    except OSError:
        return default


def is_live(cmdline=None):
    cl = read(CMDLINE) if cmdline is None else cmdline
    return "boot=live" in cl.split()


def is_ci(cmdline=None):
    """The QEMU checks in CI boot with yathinos.demo=1: never ask there (it would cover the screenshots)."""
    cl = read(CMDLINE) if cmdline is None else cmdline
    return "yathinos.demo=1" in cl.split() or os.environ.get("YATHIN_USAGE_NO_DIALOG") == "1"


def is_kid(user=None, kids_list=None):
    """Kids accounts are never asked (and so never counted)."""
    user = user or os.environ.get("USER") or ""
    try:
        with open(kids_list or KIDS_LIST, encoding="utf-8") as f:
            return user in {ln.strip() for ln in f if ln.strip()}
    except OSError:
        return False


def boot_id():
    return read(BOOT_ID) or "unknown"


# ---------------------------------------------------------------- "already counted" markers
def _marker_paths(name, system_dir=None, config_dir=None):
    return [os.path.join(system_dir or SYSTEM_DIR, name), os.path.join(config_dir or CONFIG_DIR, "usage-" + name)]


def marker_value(name, system_dir=None, config_dir=None):
    """The value in the system marker, else the user one ("" if neither)."""
    for p in _marker_paths(name, system_dir, config_dir):
        v = read(p)
        if v:
            return v
    return ""


def write_marker(name, value, system_dir=None, config_dir=None):
    """Write the marker in the shared system folder (0666 in a sticky 1777 folder, so every user on the
    PC sees and updates the same one); fall back to ~/.config when that can't be written."""
    for i, p in enumerate(_marker_paths(name, system_dir, config_dir)):
        try:
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, "w", encoding="utf-8") as f:
                f.write(value + "\n")
            if i == 0:
                try:
                    os.chmod(p, 0o666)
                except OSError:
                    pass
            return p
        except OSError:
            continue
    return None


def due(live, today, boot, system_dir=None, config_dir=None):
    """[(key, marker name, marker value)] still to send for this login, in order."""
    out = []
    if live:
        if marker_value("live-boot", system_dir, config_dir) != boot:
            out.append(("live-boots", "live-boot", boot))
    elif not marker_value("counted", system_dir, config_dir):
        out.append(("installs", "counted", today))
    if marker_value("active-day", system_dir, config_dir) != today:
        out.append(("active-days", "active-day", today))
    return out


# ---------------------------------------------------------------- sending
def hit(key, opener=None, timeout=TIMEOUT):
    """One GET. True when the counter answered with a value; never raises."""
    req = urllib.request.Request(url(key), headers={"User-Agent": "YathinOS", "Accept": "application/json"})
    try:
        with (opener or urllib.request.urlopen)(req, timeout=timeout) as r:
            data = json.loads(r.read(4096).decode("utf-8", "replace") or "{}")
            return isinstance(data, dict) and isinstance(data.get("value"), int)
    except (urllib.error.URLError, OSError, ValueError):
        return False
    except Exception:
        return False


def send_due(live=None, today=None, boot=None, opener=None, sleep=time.sleep, waits=RETRY_WAITS,
             system_dir=None, config_dir=None, choice_path=None):
    """Send whatever is due, quietly retrying while offline. Returns the keys that were counted.
    Checks the choice again before every try, so turning it off in Settings stops any retry."""
    live = is_live() if live is None else live
    today = today or datetime.date.today().isoformat()
    boot = boot or boot_id()
    todo = due(live, today, boot, system_dir, config_dir)
    sent = []
    for wait in waits:
        if not todo:
            break
        if wait:
            sleep(wait)
        if load_choice(choice_path) is not True:
            break
        left = []
        for key, name, value in todo:
            if hit(key, opener):
                write_marker(name, value, system_dir, config_dir)
                sent.append(key)
            else:
                left.append((key, name, value))
        todo = left
    return sent


def read_urls():
    return [url(k, "get") for k in KEYS]
