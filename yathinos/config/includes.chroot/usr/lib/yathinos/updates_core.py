"""Yathin Settings > Updates: the logic behind "Check for updates" (no GTK here, so it is unit-tested).

Two checks:
  1. Debian's own updates: `pkexec /usr/lib/yathinos/update-root check|install` runs apt-get with
     APT::Status-Fd so we can show real progress. It only uses the apt sources already on the system
     (Debian + Debian security). Yathin OS has no apt repo of its own turned on, and this never adds one.
  2. A newer Yathin OS: the GitHub releases of yathinapps/yathin_apps whose tag starts with "yathinos-"
     (yathinos-v0.3, yathinos-0.3.1 ...), compared with VERSION_ID in /etc/os-release.
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import json
import os
import re
import socket
import urllib.error
import urllib.request

RELEASES_API = "https://api.github.com/repos/yathinapps/yathin_apps/releases?per_page=100"
RELEASES_PAGE = "https://github.com/yathinapps/yathin_apps/releases"
OS_RELEASE = os.environ.get("YATHINOS_OS_RELEASE", "/etc/os-release")
HELPER = "/usr/lib/yathinos/update-root"
SYSTEM_UPDATE = "/usr/lib/yathinos/system-update"   # Debian + Yathin's yathinos-core channel (apply)


def helper_cmd(mode, exists=os.path.exists):
    """The pkexec command for check|install. Installing goes through system-update apply when it is
    there, so the yathinos-core/-extras channel is updated too; otherwise update-root install."""
    if mode == "install" and exists(SYSTEM_UPDATE):
        return ["pkexec", SYSTEM_UPDATE, "apply"]
    return ["pkexec", HELPER, mode]
FALLBACK_VERSION = "0.2.3"


class Offline(Exception):
    """No internet connection (or the server could not be reached)."""


# ---------------------------------------------------------------- versions
def parse_version(text):
    """'yathinos-v0.2.10' / '0.3' / 'v1.0-beta' -> (0, 2, 10) / (0, 3) / (1, 0). None if there is no number."""
    m = re.search(r"(\d+(?:\.\d+)*)", text or "")
    if not m:
        return None
    return tuple(int(x) for x in m.group(1).split("."))


def _norm(v):
    v = list(v or ())
    while v and v[-1] == 0:
        v.pop()
    return tuple(v)


def is_newer(a, b):
    """True when version tuple a is newer than b (0.3 == 0.3.0)."""
    return _norm(a) > _norm(b)


def vstr(v):
    return ".".join(str(x) for x in v)


def current_version(path=None):
    """The installed Yathin OS version, from VERSION_ID in /etc/os-release."""
    try:
        with open(path or OS_RELEASE, encoding="utf-8") as f:
            for ln in f:
                if ln.startswith("VERSION_ID="):
                    return ln.split("=", 1)[1].strip().strip('"\'')
    except OSError:
        pass
    return FALLBACK_VERSION


# ---------------------------------------------------------------- network
def online(hosts=(("deb.debian.org", 443), ("api.github.com", 443)), timeout=4.0):
    """Quick check: can we open a connection to any of these hosts?"""
    for host, port in hosts:
        try:
            with socket.create_connection((host, port), timeout=timeout):
                return True
        except OSError:
            continue
    return False


def fetch_releases(opener=None, timeout=10):
    """The release list (JSON) from GitHub. Raises Offline when it can't be reached."""
    req = urllib.request.Request(RELEASES_API, headers={"Accept": "application/vnd.github+json",
                                                        "User-Agent": "yathinos-updates"})
    try:
        if opener is not None:
            raw = opener(req, timeout)
        else:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError("GitHub answered %s" % e.code)
    except (urllib.error.URLError, socket.timeout, OSError) as e:
        raise Offline(str(e))
    if isinstance(raw, bytes):
        raw = raw.decode("utf-8", "replace")
    data = json.loads(raw)
    if not isinstance(data, list):
        raise RuntimeError("Unexpected answer from GitHub")
    return data


def latest_os_release(releases):
    """The newest published 'yathinos-*' release: dict(version, tag, name, url) or None."""
    best = None
    for r in releases:
        tag = r.get("tag_name") or ""
        if not tag.startswith("yathinos-") or r.get("draft") or r.get("prerelease"):
            continue
        v = parse_version(tag[len("yathinos-"):])
        if v is None:
            continue
        if best is None or is_newer(v, best["v"]):
            best = {"v": v, "version": vstr(v), "tag": tag, "name": r.get("name") or "Yathin OS %s" % vstr(v),
                    "url": r.get("html_url") or "%s/tag/%s" % (RELEASES_PAGE, tag)}
    return best


def check_os(opener=None, installed=None):
    """-> dict(state=newer|current|offline|error, installed, latest, url, message)."""
    inst = installed or current_version()
    res = {"installed": inst, "latest": None, "url": RELEASES_PAGE, "message": ""}
    try:
        rel = latest_os_release(fetch_releases(opener))
    except Offline:
        res.update(state="offline", message="You're offline. Connect to the internet and try again.")
        return res
    except Exception as e:  # noqa: BLE001 - shown to the user, never crashes Settings
        res.update(state="error", message="Couldn't check for a new Yathin OS (%s)." % e)
        return res
    if rel and is_newer(rel["v"], parse_version(inst) or ()):
        res.update(state="newer", latest=rel["version"], url=rel["url"],
                   message="Yathin OS %s is available" % rel["version"])
    else:
        res.update(state="current", latest=rel["version"] if rel else inst,
                   message="Yathin OS %s is the newest version" % inst)
    return res


# ---------------------------------------------------------------- apt progress
def parse_status(line):
    """APT::Status-Fd lines -> (kind, percent, text) or None.
       dlstatus:1:12.5:Retrieving file 1 of 3      -> ("download", 12.5, "Retrieving file 1 of 3")
       pmstatus:bash:40.0:Installing bash (amd64)  -> ("install", 40.0, "Installing bash (amd64)")
       pmerror:pkg:50:message                      -> ("error", 50.0, "pkg: message")
       STAGE:update | STAGE:upgrade                -> ("stage", None, "update")
       UPGRADABLE:7                                -> ("count", None, "7")
       DONE / FAILED:<reason>                      -> ("done", 100.0, "") / ("failed", None, reason)"""
    line = (line or "").rstrip("\n")
    if line.startswith(("dlstatus:", "pmstatus:", "pmerror:")):
        parts = line.split(":", 3)
        if len(parts) < 4:
            return None
        try:
            pct = float(parts[2])
        except ValueError:
            pct = None
        if parts[0] == "pmerror":
            return ("error", pct, "%s: %s" % (parts[1], parts[3]))
        return ("download" if parts[0] == "dlstatus" else "install", pct, parts[3])
    if line.startswith("STAGE:"):
        return ("stage", None, line[6:])
    if line.startswith("UPGRADABLE:"):
        return ("count", None, line[11:].strip())
    if line == "DONE":
        return ("done", 100.0, "")
    if line.startswith("FAILED:"):
        return ("failed", None, line[7:])
    return None


def friendly_error(output, rc):
    """Turns apt/pkexec failures into one clear sentence."""
    out = output or ""
    if rc in (126, 127) and "Error executing command" not in out:
        return "Not changed: the password wasn't entered."
    if re.search(r"Could not get lock|Unable to lock|is held by process", out):
        return ("Another update is already running (automatic security updates). "
                "Try again in a few minutes.")
    if re.search(r"Temporary failure resolving|Could not resolve|Failed to fetch|Network is unreachable|"
                 r"Connection timed out|No route to host", out):
        return "Couldn't reach the update servers. Check your internet connection and try again."
    if re.search(r"NO_PUBKEY|is not signed|EXPKEYSIG|The following signatures were invalid", out):
        return "An update source has a signing-key problem, so it was skipped. Debian updates still work."
    if re.search(r"No space left on device|You don't have enough free space", out):
        return "There isn't enough free disk space for the updates. Free up some space and try again."
    if re.search(r"dpkg was interrupted", out):
        return "An earlier update was interrupted. Click Install again to finish it."
    m = re.search(r"^(?:E|Err): (.+)$", out, re.M)
    if m:
        return "Update failed: %s" % m.group(1).strip()[:160]
    return "Update failed (code %s)." % rc
