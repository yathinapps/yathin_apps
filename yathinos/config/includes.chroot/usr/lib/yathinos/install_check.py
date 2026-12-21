#!/usr/bin/python3
"""Yathin OS installer pre-check (runs before Calamares, from /usr/bin/install-debian).

Installing next to Windows: Calamares' "Install alongside" shrinks the Windows (NTFS) partition and reuses
the existing EFI system partition (it is mounted as /boot/efi and never formatted; GRUB goes into its own
EFI/debian folder next to EFI/Microsoft). That can't work on a drive encrypted with BitLocker: the partition
can't be resized from Linux, and changing how the laptop starts makes Windows ask for its BitLocker recovery
key. So when a BitLocker partition is found this shows what to do in Windows first, with Continue anyway /
Cancel. Exit status 0 = start the installer, 1 = don't. Nothing found = no window at all.
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import json
import subprocess
import sys

ESP = "c12a7328-f81f-11d2-ba4b-00a0c93ec93b"
MSDATA = "ebd0a0a2-b9e5-4433-87c0-68b6b72699c7"
LSBLK = ["lsblk", "-J", "-b", "-o", "NAME,PATH,FSTYPE,PARTTYPE,SIZE,LABEL,PARTLABEL,TYPE"]


def _walk(devs):
    for d in devs or []:
        yield d
        yield from _walk(d.get("children"))


def scan(lsblk_json):
    """{"bitlocker": [...], "windows": [...], "esp": [...]} from `lsblk -J` output (str or dict)."""
    data = json.loads(lsblk_json) if isinstance(lsblk_json, str) else lsblk_json
    out = {"bitlocker": [], "windows": [], "esp": []}
    for d in _walk(data.get("blockdevices")):
        if d.get("type") not in ("part", "crypt", "disk"):
            continue
        fs = (d.get("fstype") or "").lower()
        pt = (d.get("parttype") or "").lower()
        info = {"path": d.get("path") or "/dev/" + d.get("name", "?"), "size": int(d.get("size") or 0),
                "label": d.get("label") or d.get("partlabel") or ""}
        if fs == "bitlocker":
            out["bitlocker"].append(info)
        elif fs == "ntfs" and pt in (MSDATA, "0x7", "0x07", ""):
            out["windows"].append(info)
        if pt in (ESP, "0xef"):
            out["esp"].append(info)
    return out


def gb(n):
    return "%.0f GB" % (n / 1e9) if n >= 1e9 else "%.0f MB" % (n / 1e6)


def bitlocker_message(found):
    drives = ", ".join("%s (%s%s)" % (b["path"], gb(b["size"]), ", " + b["label"] if b["label"] else "")
                       for b in found["bitlocker"])
    return ("BitLocker is on",
            "Windows on this laptop is encrypted with BitLocker: %s.\n\n"
            "The installer can't make room on an encrypted drive, and a new boot menu can make Windows ask "
            "for its BitLocker recovery key. Before you install Yathin OS next to Windows, start Windows and:\n\n"
            "1. Save your BitLocker recovery key somewhere safe (Control Panel → BitLocker Drive Encryption "
            "→ Back up your recovery key).\n"
            "2. Make room: Disk Management → right-click C: → Shrink Volume (about 40 GB or more).\n"
            "3. Suspend BitLocker: Control Panel → BitLocker Drive Encryption → Suspend protection.\n\n"
            "Then start this USB again, choose Manual partitioning, put Yathin OS (ext4, mount point /) in the "
            "free space, and set the existing EFI partition to /boot/efi without formatting it. "
            "Installing on the whole disk (Erase disk) removes Windows." % drives)


def gui(heading, body):
    import gi
    gi.require_version("Gtk", "4.0")
    gi.require_version("Adw", "1")
    from gi.repository import Adw, Gtk
    res = {"go": False}
    app = Adw.Application(application_id="org.yathinos.InstallCheck")

    def activate(a):
        win = Gtk.ApplicationWindow(application=a, title="Install Yathin OS", default_width=10, default_height=10)
        win.set_decorated(False)
        win.present()
        d = Adw.MessageDialog(transient_for=win, heading=heading, body=body)
        d.add_response("cancel", "Cancel")
        d.add_response("go", "Continue anyway")
        d.set_response_appearance("go", Adw.ResponseAppearance.DESTRUCTIVE)
        d.set_default_response("cancel")

        def resp(_d, r):
            res["go"] = r == "go"
            a.quit()
        d.connect("response", resp)
        d.present()
    app.connect("activate", activate)
    app.run([sys.argv[0]])
    return res["go"]


def main(argv):
    try:
        out = subprocess.run(LSBLK, capture_output=True, text=True, timeout=30).stdout
        found = scan(out)
    except (OSError, subprocess.SubprocessError, ValueError):
        return 0            # never block the installer on a failed check
    if "--print" in argv:
        print(json.dumps(found, indent=1))
        return 0
    if not found["bitlocker"]:
        return 0
    head, body = bitlocker_message(found)
    try:
        return 0 if gui(head, body) else 1
    except Exception:       # noqa: BLE001 - no display: just say it on the terminal and go on
        print(head + "\n\n" + body, file=sys.stderr)
        return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
