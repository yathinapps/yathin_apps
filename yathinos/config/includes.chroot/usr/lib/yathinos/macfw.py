"""Runs "Get Mac Wi-Fi firmware" (/usr/lib/yathinos/mac-wifi-firmware through pkexec) for the Wi-Fi page,
onboarding and Settings > Hardware. No GTK here: callbacks get plain values (unit-tested).

Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import subprocess
import threading

TOOL = "/usr/lib/yathinos/mac-wifi-firmware"
LABEL = "Get Mac Wi-Fi firmware"
HINT = ("Copies Apple's Wi-Fi firmware from macOS on this Mac (no internet needed). If macOS isn't on this Mac, "
        "it downloads it from Apple: plug in your phone with USB tethering on, or an Ethernet adapter, first.")
LIVE_NOTE = "On the live USB this lasts until you restart; after installing, run it once more."


def parse_line(line):
    """'PROGRESS 40' -> ('progress', 40); 'STATUS x' -> ('status', 'x'); 'DONE' -> ('done', ''),
    'ERROR x' -> ('error', 'x'); anything else -> ('status', line)."""
    line = (line or "").strip()
    if not line:
        return None
    head, _, rest = line.partition(" ")
    if head == "PROGRESS":
        try:
            return "progress", max(0, min(100, int(rest)))
        except ValueError:
            return None
    if head == "DONE":
        return "done", ""
    if head == "ERROR":
        return "error", rest
    if head == "STATUS":
        return "status", rest
    return "status", line


def run(on_event, on_finish, mode="auto", argv=None, idle=None):
    """Starts the tool in a thread. on_event(kind, value) for each line; on_finish(ok, message).
    idle: a function that runs a callback on the GUI thread (GLib.idle_add); None calls directly."""
    call = idle or (lambda f, *a: f(*a))
    cmd = argv or ["pkexec", TOOL, mode]

    def work():
        ok, last, err = False, "", ""
        try:
            p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
            for raw in p.stdout:
                ev = parse_line(raw)
                if ev is None:
                    continue
                kind, val = ev
                if kind == "done":
                    ok = True
                elif kind == "error":
                    err = val
                elif kind == "status":
                    last = val
                call(on_event, kind, val)
            rc = p.wait()
            ok = ok and rc == 0
            if rc in (126, 127) and not err:
                err = "Password needed"
        except Exception as e:  # noqa: BLE001
            err = str(e)
        call(on_finish, ok, (last or "Wi-Fi firmware installed") if ok else (err or last or "It didn't finish"))
    t = threading.Thread(target=work, daemon=True)
    t.start()
    return t
