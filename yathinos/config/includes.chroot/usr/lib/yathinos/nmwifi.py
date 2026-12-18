#!/usr/bin/env python3
"""Wi-Fi and Ethernet through NetworkManager's nmcli (no GTK here, so it is unit-testable
with a fake nmcli). Used by Yathin Settings > Wi-Fi & Internet, the taskbar Wi-Fi popup and the
first-run tour.

Set YATHINOS_NMCLI to use another nmcli binary (the tests point it at a fake one).
"""
import os
import shutil
import subprocess

TIMEOUT_SCAN = 25
TIMEOUT_CONNECT = 60


def nmcli_bin():
    return os.environ.get("YATHINOS_NMCLI") or shutil.which("nmcli") or "nmcli"


def available():
    b = nmcli_bin()
    return os.path.isabs(b) and os.access(b, os.X_OK) or shutil.which(b) is not None


def run(args, timeout=15):
    """Runs nmcli; returns (returncode, stdout, stderr). Never raises."""
    env = dict(os.environ, LC_ALL="C", LANG="C")
    try:
        p = subprocess.run([nmcli_bin()] + list(args), capture_output=True, text=True, timeout=timeout, env=env)
        return p.returncode, p.stdout, p.stderr
    except FileNotFoundError:
        return 127, "", "NetworkManager (nmcli) isn't installed"
    except subprocess.TimeoutExpired:
        return 124, "", "NetworkManager didn't answer in time"
    except Exception as e:  # pragma: no cover
        return 1, "", str(e)


def split_terse(line):
    """Splits one line of `nmcli -t` output: fields are separated by ':' and a literal ':' or '\\'
    inside a field is escaped with a backslash."""
    out, cur, esc = [], [], False
    for ch in line:
        if esc:
            cur.append(ch)
            esc = False
        elif ch == "\\":
            esc = True
        elif ch == ":":
            out.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
    out.append("".join(cur))
    return out


def bars(signal):
    """0..100 -> 0..4 bars."""
    try:
        s = int(signal)
    except (TypeError, ValueError):
        return 0
    if s >= 75:
        return 4
    if s >= 50:
        return 3
    if s >= 30:
        return 2
    if s > 5:
        return 1
    return 0


SIGNAL_ICONS = ["network-wireless-signal-none-symbolic", "network-wireless-signal-weak-symbolic",
                "network-wireless-signal-ok-symbolic", "network-wireless-signal-good-symbolic",
                "network-wireless-signal-excellent-symbolic"]


def signal_icon(signal):
    return SIGNAL_ICONS[bars(signal)]


def is_secure(security):
    s = (security or "").strip()
    return bool(s) and s not in ("--", "none")


SCAN_FIELDS = "IN-USE,SSID,SIGNAL,SECURITY,BSSID"


def parse_wifi_list(text):
    """Parses `nmcli -t -f IN-USE,SSID,SIGNAL,SECURITY,BSSID dev wifi list`.
    One entry per network name (the strongest access point wins; in_use if any AP is in use),
    hidden networks (no name) are left out, sorted: connected first, then by signal."""
    nets = {}
    for line in (text or "").splitlines():
        if not line.strip():
            continue
        f = split_terse(line)
        if len(f) < 4:
            continue
        in_use, ssid, sig, sec = f[0].strip() == "*", f[1], f[2], f[3]
        if not ssid.strip():
            continue
        try:
            sig = int(sig)
        except ValueError:
            sig = 0
        n = nets.get(ssid)
        if n is None:
            nets[ssid] = {"ssid": ssid, "signal": sig, "security": sec if sec != "--" else "",
                          "secure": is_secure(sec), "in_use": in_use, "bars": bars(sig)}
        else:
            if sig > n["signal"]:
                n.update(signal=sig, bars=bars(sig))
            n["in_use"] = n["in_use"] or in_use
            if is_secure(sec):
                n["secure"] = True
                n["security"] = n["security"] or sec
    return sorted(nets.values(), key=lambda n: (not n["in_use"], -n["signal"], n["ssid"].lower()))


def scan(rescan=True):
    """Nearby networks. Returns (networks, error or None)."""
    rc, out, err = run(["-t", "-f", SCAN_FIELDS, "dev", "wifi", "list", "--rescan", "yes" if rescan else "no"],
                       timeout=TIMEOUT_SCAN)
    if rc != 0:
        return [], friendly_error(err or out, rc)
    return parse_wifi_list(out), None


def wifi_enabled():
    rc, out, _ = run(["-t", "-f", "WIFI", "radio"])
    if rc != 0:
        rc, out, _ = run(["radio", "wifi"])
    return rc == 0 and out.strip().splitlines()[:1] == ["enabled"]


def set_wifi(on):
    rc, out, err = run(["radio", "wifi", "on" if on else "off"])
    return rc == 0, (None if rc == 0 else friendly_error(err or out, rc))


def devices():
    """[{device, type, state, connection}] from `nmcli -t -f DEVICE,TYPE,STATE,CONNECTION device`."""
    rc, out, _ = run(["-t", "-f", "DEVICE,TYPE,STATE,CONNECTION", "device"])
    res = []
    if rc != 0:
        return res
    for line in out.splitlines():
        f = split_terse(line)
        if len(f) >= 4:
            res.append({"device": f[0], "type": f[1], "state": f[2], "connection": f[3] if f[3] != "--" else ""})
    return res


def wifi_device():
    for d in devices():
        if d["type"] == "wifi":
            return d
    return None


def ethernet_status():
    """[{device, state, label, connected}] for each wired port."""
    res = []
    for d in devices():
        if d["type"] != "ethernet":
            continue
        st = d["state"]
        if st.startswith("connected") and "connecting" not in st:
            label, ok = "Connected", True
        elif st == "unavailable":
            label, ok = "Cable unplugged", False
        elif "connecting" in st:
            label, ok = "Connecting…", False
        elif st == "unmanaged":
            label, ok = "Not managed", False
        else:
            label, ok = "Disconnected", False
        res.append({"device": d["device"], "state": st, "label": label, "connected": ok})
    return res


def status():
    """Everything the page shows at the top."""
    wd = wifi_device()
    eth = ethernet_status()
    connected_ssid = ""
    if wd and wd["state"].startswith("connected") and "connecting" not in wd["state"]:
        connected_ssid = wd["connection"]
    return {"nmcli": available(), "wifi_hw": wd is not None, "wifi_on": wifi_enabled(),
            "wifi_device": wd["device"] if wd else "", "ssid": connected_ssid,
            "ethernet": eth, "online": bool(connected_ssid) or any(e["connected"] for e in eth)}


def saved_wifi():
    """{ssid: connection_uuid} of saved Wi-Fi connections."""
    rc, out, _ = run(["-t", "-f", "NAME,UUID,TYPE", "connection", "show"])
    res = {}
    if rc != 0:
        return res
    for line in out.splitlines():
        f = split_terse(line)
        if len(f) >= 3 and f[2] in ("802-11-wireless", "wifi"):
            rc2, ssid, _ = run(["-g", "802-11-wireless.ssid", "connection", "show", f[1]])
            ssid = ssid.strip() if rc2 == 0 and ssid.strip() else f[0]
            res.setdefault(ssid, []).append(f[1])
    return res


def connect(ssid, password=None):
    """Connects; password only for a new secured network. Returns (ok, message)."""
    args = ["dev", "wifi", "connect", ssid]
    if password:
        args += ["password", password]
    rc, out, err = run(args, timeout=TIMEOUT_CONNECT)
    if rc == 0 and "error" not in out.lower():
        return True, "Connected to %s" % ssid
    return False, friendly_error(err or out, rc)


def connect_saved(ssid):
    """Brings up a saved network without asking for the password again."""
    for uuid in saved_wifi().get(ssid, []):
        rc, out, err = run(["connection", "up", "uuid", uuid], timeout=TIMEOUT_CONNECT)
        if rc == 0:
            return True, "Connected to %s" % ssid
        return False, friendly_error(err or out, rc)
    return connect(ssid)


def disconnect():
    wd = wifi_device()
    if not wd:
        return False, "No Wi-Fi adapter found"
    rc, out, err = run(["device", "disconnect", wd["device"]])
    return rc == 0, ("Disconnected" if rc == 0 else friendly_error(err or out, rc))


def forget(ssid):
    """Deletes every saved connection for this network name."""
    uuids = saved_wifi().get(ssid, [])
    if not uuids:
        return False, "%s isn't saved" % ssid
    for u in uuids:
        rc, out, err = run(["connection", "delete", "uuid", u])
        if rc != 0:
            return False, friendly_error(err or out, rc)
    return True, "Forgot %s" % ssid


def friendly_error(msg, rc=1):
    m = (msg or "").strip()
    low = m.lower()
    if rc == 127 or "isn't installed" in low:
        return "NetworkManager isn't available on this system"
    if "secrets were required" in low or "invalid passphrase" in low or ("psk" in low and "invalid" in low):
        return "Wrong password. Check it and try again"
    if "no network with ssid" in low:
        return "That network is out of range now. Refresh and try again"
    if "wi-fi is disabled" in low or ("radio" in low and "disabled" in low):
        return "Wi-Fi is turned off"
    if "no wi-fi device" in low or "no suitable device" in low:
        return "No Wi-Fi adapter found. It may need firmware, or try Ethernet"
    if "not authorized" in low or "insufficient privileges" in low:
        return "You're not allowed to change the network on this account"
    if "timeout" in low or "didn't answer" in low or rc == 124:
        return "It took too long to connect. Move closer to the router and try again"
    if "activation failed" in low or "connection activation failed" in low:
        return "Couldn't connect. Check the password and try again"
    first = m.splitlines()[-1] if m else "Something went wrong"
    return first.replace("Error: ", "")[:160]
