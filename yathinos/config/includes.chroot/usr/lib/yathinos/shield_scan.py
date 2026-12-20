#!/usr/bin/env python3
"""Yathin Shield virus scan (ClamAV, on demand: clamscan, no resident on-access daemon).

  yathin-scan quick              Downloads, Desktop and Documents
  yathin-scan full               your whole home folder
  yathin-scan file PATH          one file (yathin-open-foreign scans .exe/.msi/.apk/... before opening them)
  yathin-scan --timer            the weekly quick scan (systemd user timer); quiet unless something is found
  yathin-scan quarantine         list what is in quarantine
  yathin-scan restore NAME | delete NAME

ClamAV and its signatures are install on click (Shield > Scan now runs yathin-get clamav the first time).
Found threats move to ~/.local/share/yathinos/quarantine (no permissions, with a record of where they were).
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import json
import os
import shutil
import subprocess
import sys
import time

CLAMSCAN = "/usr/bin/clamscan"
SIGS = "/var/lib/clamav"
QDIR = os.path.join(os.environ.get("XDG_DATA_HOME", os.path.expanduser("~/.local/share")), "yathinos", "quarantine")
INDEX = os.path.join(QDIR, "index.json")
LAST = os.path.join(os.environ.get("XDG_STATE_HOME", os.path.expanduser("~/.local/state")), "yathinos",
                    "last-scan.json")


def available():
    return os.path.exists(CLAMSCAN) and any(n.endswith((".cvd", ".cld")) for n in _ls(SIGS))


def _ls(d):
    try:
        return os.listdir(d)
    except OSError:
        return []


def quick_paths(home=None):
    home = home or os.path.expanduser("~")
    out = []
    for n in ("Downloads", "Desktop", "Documents"):
        p = os.path.join(home, n)
        if os.path.isdir(p):
            out.append(p)
    return out


def scan_argv(paths, full=False):
    a = [CLAMSCAN, "--infected", "--no-summary", "--recursive=yes", "--max-filesize=200M", "--max-scansize=400M"]
    if full:
        a += ["--exclude-dir=^%s" % QDIR, "--exclude-dir=/\\.cache/", "--exclude-dir=/\\.local/share/Trash/",
              "--exclude-dir=/\\.wine/drive_c/windows/"]
    return a + list(paths)


def parse_output(text):
    """clamscan --infected lines '/path: Name FOUND' -> [(path, threat)] (pure, unit-tested)."""
    found = []
    for ln in (text or "").splitlines():
        ln = ln.strip()
        if not ln.endswith(" FOUND") or ": " not in ln:
            continue
        path, _, rest = ln.rpartition(": ")
        found.append((path, rest[:-len(" FOUND")].strip()))
    return found


def _load_index():
    try:
        return json.load(open(INDEX))
    except Exception:
        return []


def _save_index(items):
    os.makedirs(QDIR, exist_ok=True)
    with open(INDEX, "w") as f:
        json.dump(items, f, indent=1)


def quarantine(path, threat, qdir=None):
    """Moves a file into quarantine with no permissions. Returns the quarantine name or None."""
    global QDIR, INDEX
    if qdir:
        QDIR, INDEX = qdir, os.path.join(qdir, "index.json")
    if not os.path.isfile(path):
        return None
    os.makedirs(QDIR, exist_ok=True)
    os.chmod(QDIR, 0o700)
    name = "%d-%s" % (int(time.time() * 1000), os.path.basename(path))
    dst = os.path.join(QDIR, name)
    shutil.move(path, dst)
    os.chmod(dst, 0)
    items = _load_index()
    items.append({"name": name, "from": path, "threat": threat, "when": int(time.time())})
    _save_index(items)
    return name


def restore(name):
    items = _load_index()
    for it in items:
        if it["name"] == name:
            src = os.path.join(QDIR, name)
            os.chmod(src, 0o600)
            os.makedirs(os.path.dirname(it["from"]), exist_ok=True)
            shutil.move(src, it["from"])
            _save_index([i for i in items if i["name"] != name])
            return it["from"]
    return None


def delete(name):
    items = _load_index()
    p = os.path.join(QDIR, name)
    if os.path.exists(p):
        os.chmod(p, 0o600)
        os.remove(p)
    _save_index([i for i in items if i["name"] != name])
    return True


def scan(paths, full=False, move=True):
    """Runs clamscan; returns {'found': [(path, threat)], 'quarantined': [...], 'ok': bool, 'error': str}."""
    if not available():
        return {"found": [], "quarantined": [], "ok": False, "error": "not-installed"}
    if not paths:
        return {"found": [], "quarantined": [], "ok": True, "error": ""}
    r = subprocess.run(["nice", "-n", "15", "ionice", "-c3"] + scan_argv(paths, full), capture_output=True,
                       text=True)
    found = parse_output(r.stdout)
    q = [quarantine(p, t) for p, t in found] if move else []
    res = {"found": found, "quarantined": [x for x in q if x], "ok": r.returncode in (0, 1),
           "error": "" if r.returncode in (0, 1) else (r.stderr.strip().splitlines() or ["scan failed"])[-1],
           "when": int(time.time()), "kind": "full" if full else "quick"}
    try:
        os.makedirs(os.path.dirname(LAST), exist_ok=True)
        json.dump(res, open(LAST, "w"))
    except OSError:
        pass
    return res


def scan_file(path):
    """For yathin-open-foreign: 'clean', 'infected:<threat>', or 'unavailable'. Infected files are quarantined."""
    if not available():
        return "unavailable"
    r = subprocess.run(scan_argv([path]), capture_output=True, text=True)
    found = parse_output(r.stdout)
    if found:
        quarantine(found[0][0], found[0][1])
        return "infected:" + found[0][1]
    return "clean" if r.returncode == 0 else "unavailable"


def precheck(path):
    """Before opening a downloaded program (.exe, .msi, .apk, ...): scan it if ClamAV is installed.
    Returns False (and tells the person) when it was a threat and went to quarantine."""
    res = scan_file(path)
    if res.startswith("infected:"):
        _notify("Yathin Shield blocked %s" % os.path.basename(path),
                "It contains %s and was moved to quarantine. Settings → Shield shows it." % res[9:])
        return False
    return True


def _notify(title, body):
    subprocess.run(["notify-send", "-i", "yathin-shield", "-a", "Yathin Shield", title, body],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main(argv):
    a = argv[1:]
    if not a:
        print(__doc__)
        return 2
    if a[0] == "--timer":
        if not available():
            return 0                     # ClamAV not installed yet: nothing to do, no nagging
        res = scan(quick_paths())
        if res["found"]:
            _notify("Yathin Shield moved %d threat(s) to quarantine" % len(res["found"]),
                    ", ".join(os.path.basename(p) for p, _t in res["found"])[:200])
        return 0
    if a[0] in ("quick", "full"):
        res = scan(quick_paths() if a[0] == "quick" else [os.path.expanduser("~")], full=a[0] == "full")
        print(json.dumps(res))
        return 0 if res["ok"] else 1
    if a[0] == "file" and len(a) == 2:
        print(scan_file(a[1]))
        return 0
    if a[0] == "quarantine":
        print(json.dumps(_load_index(), indent=1))
        return 0
    if a[0] == "restore" and len(a) == 2:
        print(restore(a[1]) or "not found")
        return 0
    if a[0] == "delete" and len(a) == 2:
        delete(a[1])
        return 0
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
