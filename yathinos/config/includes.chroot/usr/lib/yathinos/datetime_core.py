"""Date & time for Yathin Settings: time format, automatic time zone, the time zone list.
No GTK here (unit-tested). Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import subprocess

ZONEINFO = os.environ.get("YATHINOS_ZONEINFO", "/usr/share/zoneinfo")
FORMATS = [("12h", "12-hour (9:07 AM)"), ("24h", "24-hour (09:07)")]
DEFAULT_FORMAT = "12h"
UTC_NAMES = {"", "UTC", "Etc/UTC", "Etc/Universal", "Universal", "Zulu", "Etc/Zulu", "Etc/GMT", "GMT"}


def normalize_format(v):
    return v if v in ("12h", "24h") else DEFAULT_FORMAT


def timezones(zoneinfo=None):
    """Sorted list of IANA zone names (Area/City) from zone1970.tab, falling back to zone.tab."""
    zi = zoneinfo or ZONEINFO
    names = set()
    for tab in ("zone1970.tab", "zone.tab"):
        try:
            with open(os.path.join(zi, tab), encoding="utf-8") as f:
                for ln in f:
                    if ln.startswith("#") or not ln.strip():
                        continue
                    parts = ln.rstrip("\n").split("\t")
                    if len(parts) >= 3 and "/" in parts[2]:
                        names.add(parts[2])
        except OSError:
            continue
        if names:
            break
    names.add("UTC")
    return sorted(names)


def label(tz):
    """'America/Chicago' -> 'Chicago (America)'; 'America/Argentina/Buenos_Aires' -> 'Buenos Aires (America)'."""
    if "/" not in tz:
        return tz
    parts = tz.split("/")
    return "%s (%s)" % (parts[-1].replace("_", " "), parts[0])


def search(zones, text):
    t = (text or "").strip().lower().replace(" ", "_")
    if not t:
        return list(zones)
    return [z for z in zones if t in z.lower()]


def valid(tz, zoneinfo=None):
    if not tz or ".." in tz or tz.startswith("/"):
        return False
    return tz == "UTC" or os.path.isfile(os.path.join(zoneinfo or ZONEINFO, tz))


def current_timezone():
    try:
        r = subprocess.run(["timedatectl", "show", "-p", "Timezone", "--value"], capture_output=True, text=True,
                           timeout=10)
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout.strip()
    except Exception:
        pass
    try:
        link = os.readlink("/etc/localtime")
        return link.split("zoneinfo/", 1)[1]
    except Exception:
        return "UTC"


def is_utc(tz):
    return tz in UTC_NAMES


def set_timezone(tz):
    """Through systemd-timedated (polkit asks for the password when needed). Returns (ok, message)."""
    if not valid(tz):
        return False, "Unknown time zone %s" % tz
    try:
        r = subprocess.run(["gdbus", "call", "--system", "--dest", "org.freedesktop.timedate1",
                            "--object-path", "/org/freedesktop/timedate1",
                            "--method", "org.freedesktop.timedate1.SetTimezone", tz, "true"],
                           capture_output=True, text=True, timeout=120)
        if r.returncode == 0:
            return True, "Time zone set to %s" % label(tz)
        return False, (r.stderr.strip().splitlines() or ["Couldn't change the time zone"])[-1]
    except Exception as e:  # noqa: BLE001
        return False, str(e)
