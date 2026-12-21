"""Yathin Settings > Startup: which system starts by default (Yathin OS, Windows, or the one used last), how
long the boot menu waits, and a one-time "Restart into Windows". No GTK here (unit-tested); root work goes
through startup-root (pkexec, polkit action org.yathinos.startup).

How it maps onto GRUB (installed systems; /etc/default/grub.d/yathinos.cfg sets GRUB_DEFAULT=saved):
  Yathin OS      grub-set-default yathin-default (09_yathin_mac_t2 still picks the T2 kernel on a Mac)
  Windows        grub-set-default <os-prober's Windows entry id>
  Last used      GRUB_SAVEDEFAULT=true (every entry saves itself when chosen)
  menu timeout   GRUB_TIMEOUT in /etc/default/grub.d/zz-yathin-startup.cfg, then update-grub
  once           grub-reboot <Windows entry id>, then restart
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import re
import subprocess

GRUB_CFG = "/boot/grub/grub.cfg"
GRUBENV = "/boot/grub/grubenv"
STARTUP_CFG = "/etc/default/grub.d/zz-yathin-startup.cfg"
HELPER = "/usr/lib/yathinos/startup-root"
MODES = ("yathin", "windows", "last")
MODE_LABELS = {"yathin": "Yathin OS", "windows": "Windows", "last": "The one I used last"}
TIMEOUTS = (0, 3, 5, 10, 15, 30)
DEFAULT_TIMEOUT = 5
YATHIN_ID = "yathin-default"

_ENTRY = re.compile(r"""^(\s*)(menuentry|submenu)\s+(?:'((?:[^']|'\\'')*)'|"([^"]*)")(.*)$""")
_ID = re.compile(r"""(?:\$menuentry_id_option|--id)\s+['"]?([^'"\s{]+)""")


def parse_grub_cfg(text):
    """Top-level menu entries of a grub.cfg: [{"title", "id", "kind"}]; kind is yathin, windows or other.
    Entries inside a submenu ("Advanced options") are skipped: they can't be a saved default by id alone."""
    out, depth = [], 0
    for line in text.splitlines():
        m = _ENTRY.match(line)
        if m:
            kw, title, rest = m.group(2), (m.group(3) if m.group(3) is not None else m.group(4)), m.group(5)
            title = title.replace("'\\''", "'")
            if depth == 0 and kw == "menuentry":
                im = _ID.search(rest)
                out.append({"title": title, "id": im.group(1) if im else title, "kind": kind_of(title, rest)})
            if rest.rstrip().endswith("{"):
                depth += 1
            continue
        s = line.strip()
        if s == "}" and depth > 0:
            depth -= 1
        elif s.endswith("{") and depth > 0 and not s.startswith("#"):
            depth += 1      # if/for blocks inside an entry
    return out


def kind_of(title, rest=""):
    t = title.lower()
    if "--class windows" in rest or t.startswith("windows") or "windows boot manager" in t:
        return "windows"
    if t.startswith("yathin os"):
        return "yathin"
    return "other"


def windows_entries(entries):
    return [e for e in entries if e["kind"] == "windows"]


def yathin_entry_id(entries):
    """The id that means "Yathin OS": 09_yathin_mac_t2's yathin-default, else the first Yathin entry."""
    for e in entries:
        if e["id"] == YATHIN_ID:
            return YATHIN_ID
    for e in entries:
        if e["kind"] == "yathin" and "safe graphics" not in e["title"] and "Mac with T2" not in e["title"]:
            return e["id"]
    return "0"


def parse_grubenv(text):
    env = {}
    for line in (text or "").splitlines():
        if line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip()
    return env


def parse_shell_cfg(text):
    """KEY=value lines of a /etc/default/grub(.d) file (quotes removed); later lines win."""
    out = {}
    for line in (text or "").splitlines():
        m = re.match(r"^\s*([A-Z_][A-Z0-9_]*)=(.*)$", line)
        if m:
            out[m.group(1)] = m.group(2).strip().strip('"').strip("'")
    return out


def current(entries, env, cfg):
    """What Settings shows: {"mode", "timeout", "windows": [...] }"""
    wins = windows_entries(entries)
    if cfg.get("GRUB_SAVEDEFAULT", "").lower() == "true":
        mode = "last"
    else:
        saved = env.get("saved_entry", "")
        mode = "windows" if saved and any(saved in (w["id"], w["title"]) for w in wins) else "yathin"
    try:
        timeout = int(cfg.get("GRUB_TIMEOUT", DEFAULT_TIMEOUT))
    except ValueError:
        timeout = DEFAULT_TIMEOUT
    return {"mode": mode, "timeout": timeout, "windows": wins}


def render_cfg(mode, timeout):
    if mode not in MODES:
        raise ValueError("mode must be one of %s" % ", ".join(MODES))
    timeout = int(timeout)
    if not 0 <= timeout <= 60:
        raise ValueError("timeout must be 0..60 seconds")
    return ("# Yathin Settings > Startup (written by startup-root; change it there)\n"
            "GRUB_DEFAULT=saved\n"
            "GRUB_SAVEDEFAULT=%s\n"
            "GRUB_TIMEOUT=%d\n"
            # the menu must show when there's a choice to make; 0 s still lets Esc/Shift bring it up
            "GRUB_TIMEOUT_STYLE=%s\n"
            "GRUB_DISABLE_OS_PROBER=false\n") % ("true" if mode == "last" else "false", timeout,
                                                 "hidden" if timeout == 0 else "menu")


def saved_target(mode, entries):
    """The grub-set-default argument for a mode (None for "last": GRUB saves it itself)."""
    if mode == "yathin":
        return yathin_entry_id(entries)
    if mode == "windows":
        wins = windows_entries(entries)
        if not wins:
            raise LookupError("Windows isn't in the boot menu")
        return wins[0]["id"]
    return None


def once_ok(fs, abstraction):
    """grub-reboot needs GRUB to write grubenv at boot (to forget the one-time choice): not on btrfs,
    LVM, RAID or an encrypted /boot. Returns (ok, why-not)."""
    fs = (fs or "").strip()
    ab = (abstraction or "").split()
    if fs in ("btrfs", "zfs"):
        return False, "GRUB can't save a one-time choice on a %s /boot." % fs
    if any(a in ("cryptodisk", "luks", "luks2", "lvm", "diskfilter", "mdraid09", "mdraid1x") for a in ab):
        return False, "GRUB can't save a one-time choice when /boot is encrypted or on LVM/RAID."
    return True, ""


def is_live(cmdline_path="/proc/cmdline"):
    try:
        with open(cmdline_path) as f:
            return "boot=live" in f.read().split()
    except OSError:
        return False


def read_text(path):
    try:
        with open(path, errors="replace") as f:
            return f.read()
    except OSError:
        return ""


def load():
    entries = parse_grub_cfg(read_text(GRUB_CFG))
    cfg = {}
    for p in ["/etc/default/grub"] + sorted(
            os.path.join("/etc/default/grub.d", n) for n in (os.listdir("/etc/default/grub.d")
                                                         if os.path.isdir("/etc/default/grub.d") else [])
            if n.endswith(".cfg")):
        cfg.update(parse_shell_cfg(read_text(p)))
    st = current(entries, parse_grubenv(read_text(GRUBENV)), cfg)
    st["entries"] = entries
    st["live"] = is_live()
    st["has_grub"] = bool(entries)
    try:
        fs = subprocess.run(["grub-probe", "--target=fs", "/boot/grub"], capture_output=True, text=True,
                            timeout=20).stdout
        ab = subprocess.run(["grub-probe", "--target=abstraction", "/boot/grub"], capture_output=True,
                            text=True, timeout=20).stdout
    except (OSError, subprocess.SubprocessError):
        fs, ab = "", ""
    st["once_ok"], st["once_why"] = once_ok(fs, ab)
    return st


def set_command(mode, timeout):
    if mode not in MODES:
        raise ValueError(mode)
    return ["pkexec", HELPER, "set", mode, str(int(timeout))]


def once_command():
    return ["pkexec", HELPER, "reboot-windows"]
