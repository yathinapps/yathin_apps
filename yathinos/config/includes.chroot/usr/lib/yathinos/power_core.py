"""Power modes (Power Saver / Balanced / Performance) through power-profiles-daemon.

GNOME 43's Quick Settings shows the same switch on its own once power-profiles-daemon is installed;
Yathin Settings > Battery & Power uses this module. No root needed: power-profiles-daemon lets the
person at the laptop switch modes. Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import re
import shutil
import subprocess

PROFILES = [  # id, title, subtitle, icon
    ("power-saver", "Power Saver", "Longer battery; a bit slower. The animated background pauses",
     "power-profile-power-saver-symbolic"),
    ("balanced", "Balanced", "Good speed and battery life (recommended)", "power-profile-balanced-symbolic"),
    ("performance", "Performance", "Fastest; uses more battery and runs warmer", "power-profile-performance-symbolic"),
]
CTL = os.environ.get("YATHINOS_POWERPROFILESCTL", "powerprofilesctl")


def available():
    return shutil.which(CTL) is not None or os.path.isabs(CTL) and os.path.exists(CTL)


def _run(args, timeout=5):
    p = subprocess.run([CTL] + args, capture_output=True, text=True, timeout=timeout)
    return p.returncode, (p.stdout or "") + (p.stderr or "")


def parse_list(text):
    """`powerprofilesctl list` -> (active id, [available ids]). The daemon only lists the modes this
    laptop supports (Performance is missing on some), marking the active one with '*'."""
    active, ids, cur = None, [], None
    for ln in (text or "").splitlines():
        m = re.match(r"^(\*?)\s*([a-z-]+):\s*$", ln)
        if m:
            cur = m.group(2)
            ids.append(cur)
            if m.group(1) == "*":
                active = cur
            continue
    order = [p[0] for p in PROFILES]
    return active, [i for i in order if i in ids]


def state():
    """-> dict(ok, active, available, message)."""
    if not available():
        return {"ok": False, "active": None, "available": [], "message": "Power modes need power-profiles-daemon"}
    try:
        rc, out = _run(["list"])
    except (OSError, subprocess.TimeoutExpired) as e:
        return {"ok": False, "active": None, "available": [], "message": str(e)}
    if rc != 0:
        return {"ok": False, "active": None, "available": [],
                "message": "The power mode service isn't running"}
    active, ids = parse_list(out)
    return {"ok": True, "active": active, "available": ids, "message": ""}


def set_profile(pid):
    if pid not in [p[0] for p in PROFILES]:
        return False, "Unknown power mode"
    try:
        rc, out = _run(["set", pid])
    except (OSError, subprocess.TimeoutExpired) as e:
        return False, str(e)
    return rc == 0, out.strip()
