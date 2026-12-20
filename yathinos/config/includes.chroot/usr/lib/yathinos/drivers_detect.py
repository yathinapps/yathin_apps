"""Drivers: finds graphics cards, Wi-Fi chips, printers and Apple T2 Macs, and recommends Debian packages.

Reads `lspci -nn`, `lsusb` and (when installed) `hwinfo --short`. Pure functions on text, so it is
unit-tested with sample output. The root helper (drivers-root) only installs packages from ALLOWED.
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import re
import shutil
import subprocess

# packages the Drivers app may install (the root helper refuses anything else)
ALLOWED = {
    "nvidia-driver": "non-free",
    "firmware-misc-nonfree": "non-free-firmware",
    "firmware-amd-graphics": "non-free-firmware",
    "firmware-iwlwifi": "non-free-firmware",
    "firmware-realtek": "non-free-firmware",
    "broadcom-sta-dkms": "non-free",
    "printer-driver-all": "main",
    "cups": "main",
    "system-config-printer": "main",
}
MAC_T2 = "/usr/lib/yathinos/mac-t2-install"

# Broadcom chips that need the proprietary "wl" driver (broadcom-sta-dkms) rather than brcmfmac/b43
BROADCOM_STA = {"4311", "4312", "4313", "4315", "4328", "4329", "432a", "432b", "432c", "432d", "4331",
                "4353", "4357", "4358", "4359", "4360", "43a0", "43b1", "4727"}
PRINTER_VENDORS = {"03f0": "HP", "04a9": "Canon", "04b8": "Epson", "04f9": "Brother", "04e8": "Samsung",
                   "043d": "Lexmark", "0924": "Xerox", "0482": "Kyocera", "04da": "Panasonic"}
USB_WIFI = {"0bda": ("Realtek", "firmware-realtek"), "8087": ("Intel", "firmware-iwlwifi"),
            "2357": ("TP-Link (Realtek)", "firmware-realtek"), "7392": ("Edimax (Realtek)", "firmware-realtek")}

PCI_RE = re.compile(r"^(?P<slot>\S+)\s+(?P<cls>[^\[]+?)\s*\[(?P<ccode>[0-9a-f]{4})\]:\s*(?P<name>.*?)"
                    r"\s*\[(?P<ven>[0-9a-f]{4}):(?P<dev>[0-9a-f]{4})\]", re.I)
USB_RE = re.compile(r"ID (?P<ven>[0-9a-f]{4}):(?P<dev>[0-9a-f]{4})\s*(?P<name>.*)$", re.I)


def run(cmd, timeout=10):
    if shutil.which(cmd[0]) is None:
        return ""
    try:
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout).stdout
    except (OSError, subprocess.TimeoutExpired):
        return ""


def parse_lspci(text):
    out = []
    for ln in (text or "").splitlines():
        m = PCI_RE.search(ln)
        if m:
            d = m.groupdict()
            d["ven"], d["dev"], d["ccode"] = d["ven"].lower(), d["dev"].lower(), d["ccode"].lower()
            out.append(d)
    return out


def parse_lsusb(text):
    out = []
    for ln in (text or "").splitlines():
        m = USB_RE.search(ln)
        if m:
            d = m.groupdict()
            d["ven"], d["dev"] = d["ven"].lower(), d["dev"].lower()
            out.append(d)
    return out


def hwinfo_printers(text):
    """Printer names from `hwinfo --short` (section 'printer:')."""
    names, on = [], False
    for ln in (text or "").splitlines():
        if re.match(r"^\S", ln):
            on = ln.strip().rstrip(":").lower() == "printer"
            continue
        if on and ln.strip():
            names.append(re.sub(r"^\s*\S+\s+", "", ln).strip() or ln.strip())
    return names


def _short(name):
    name = re.sub(r"\s*\(rev [0-9a-f]+\)\s*$", "", name or "")
    m = re.findall(r"\[([^\]]*[A-Za-z]{3}[^\]]*)\]", name)   # lspci marketing name, e.g. [GeForce RTX 3050 Mobile]
    if m:
        vendor = name.split()[0] if name.split() else ""
        name = (vendor + " " + m[-1]) if vendor and not m[-1].startswith(vendor) else m[-1]
    name = re.sub(r"\[[^\]]*\]", "", name)
    return re.sub(r"\s{2,}", " ", name).strip()


def detect(lspci="", lsusb="", hwinfo_short="", t2=False, mac_t2_installer=None):
    """-> list of dicts: kind (graphics|wifi|printer|mac), name, vendor, packages [..], note, special."""
    found = []
    for d in parse_lspci(lspci):
        c = d["ccode"]
        if c.startswith("03"):                                    # display controllers
            name = _short(d["name"])
            if d["ven"] == "10de":
                found.append({"kind": "graphics", "vendor": "NVIDIA", "name": name,
                              "packages": ["nvidia-driver", "firmware-misc-nonfree"],
                              "note": "NVIDIA's own driver: faster graphics and games. Restart after installing. "
                                      "(Older cards may need a legacy driver.)"})
            elif d["ven"] == "1002":
                found.append({"kind": "graphics", "vendor": "AMD", "name": name,
                              "packages": ["firmware-amd-graphics"],
                              "note": "Firmware for AMD Radeon graphics (the driver is built into Linux)."})
            elif d["ven"] == "8086":
                found.append({"kind": "graphics", "vendor": "Intel", "name": name,
                              "packages": ["firmware-misc-nonfree"],
                              "note": "Built into Linux. The firmware helps newer Intel graphics."})
            else:
                found.append({"kind": "graphics", "vendor": "", "name": name, "packages": [],
                              "note": "Uses the built-in driver."})
        elif c == "0280" or (c.startswith("02") and re.search(r"(?i)wireless|wi-?fi|802\.11|wlan", d["name"])):
            name = _short(d["name"])
            if d["ven"] == "8086":
                found.append({"kind": "wifi", "vendor": "Intel", "name": name, "packages": ["firmware-iwlwifi"],
                              "note": "Firmware for Intel Wi-Fi and Bluetooth."})
            elif d["ven"] == "10ec":
                found.append({"kind": "wifi", "vendor": "Realtek", "name": name, "packages": ["firmware-realtek"],
                              "note": "Firmware for Realtek Wi-Fi and Bluetooth."})
            elif d["ven"] == "14e4":
                if d["dev"] in BROADCOM_STA:
                    found.append({"kind": "wifi", "vendor": "Broadcom", "name": name,
                                  "packages": ["broadcom-sta-dkms"],
                                  "note": "This Broadcom chip needs the Broadcom 'wl' driver. Restart after installing."})
                else:
                    found.append({"kind": "wifi", "vendor": "Broadcom", "name": name, "packages": [],
                                  "note": "Uses the built-in brcmfmac driver and firmware (already included)."})
            else:
                found.append({"kind": "wifi", "vendor": "", "name": name, "packages": [],
                              "note": "Uses the built-in driver."})
    usb = parse_lsusb(lsusb)
    for d in usb:
        if d["ven"] in USB_WIFI and re.search(r"(?i)wireless|wlan|802\.11|wi-?fi|bluetooth", d["name"]):
            vendor, pkg = USB_WIFI[d["ven"]]
            kind = "wifi"
            found.append({"kind": kind, "vendor": vendor, "name": _short(d["name"]) + " (USB)",
                          "packages": [pkg], "note": "Firmware for this USB Wi-Fi/Bluetooth adapter."})
    printers = []
    for d in usb:
        if d["ven"] in PRINTER_VENDORS and re.search(r"(?i)print|laserjet|deskjet|officejet|pixma|"
                                                     r"envy|ecotank|mfc|dcp|hl-", d["name"]):
            printers.append("%s %s" % (PRINTER_VENDORS[d["ven"]], _short(re.sub(
                r"(?i)^(hewlett-packard|canon,? inc\.?|seiko epson corp\.?|brother industries,? ltd)\s*", "",
                d["name"]))))
    for n in hwinfo_printers(hwinfo_short):
        if not any(n.lower() in p.lower() or p.lower() in n.lower() for p in printers):
            printers.append(n)
    for p in printers:
        found.append({"kind": "printer", "vendor": "", "name": p.strip(),
                      "packages": ["cups", "system-config-printer", "printer-driver-all"],
                      "note": "Printing system plus drivers for most printers (HP, Canon, Epson, Brother...)."})
    if t2:
        has = mac_t2_installer if mac_t2_installer is not None else os.path.exists(MAC_T2)
        found.append({"kind": "mac", "vendor": "Apple", "name": "Apple T2 chip (keyboard, trackpad, audio)",
                      "packages": [], "special": "mac-t2" if has else None,
                      "note": "Installs the T2 drivers so the built-in keyboard and trackpad work."
                              if has else "Mac T2 support isn't on this system."})
    return found


def installed(pkgs, dpkg_query=None):
    """Which of pkgs are installed (dpkg-query)."""
    if not pkgs:
        return set()
    if dpkg_query is None:
        dpkg_query = run(["dpkg-query", "-W", "-f=${Package} ${db:Status-Status}\n"] + list(pkgs))
    ok = set()
    for ln in dpkg_query.splitlines():
        parts = ln.split()
        if len(parts) >= 2 and parts[1] == "installed":
            ok.add(parts[0])
    return ok


def scan():
    """Runs the tools on this laptop and returns detect()'s list, each with 'missing' packages."""
    t2 = False
    try:
        import hwinfo as hw
        t2 = hw.t2_present()
    except Exception:  # noqa: BLE001
        t2 = False
    items = detect(run(["lspci", "-nn"]), run(["lsusb"]), run(["hwinfo", "--short", "--printer"], 30), t2)
    allp = sorted({p for it in items for p in it["packages"]})
    have = installed(allp)
    for it in items:
        it["missing"] = [p for p in it["packages"] if p not in have]
    return items
