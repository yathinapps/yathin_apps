"""Adds Debian components (contrib, non-free, non-free-firmware) to the Debian apt sources.

Only lines for Debian's own servers (deb.debian.org, security.debian.org, ftp.*.debian.org,
cdn-fastly.deb.debian.org) are touched. Any other source, including a Yathin OS repo, is left exactly
as it is (never enabled, never uncommented). Works with one-line sources.list and deb822 .sources.
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import glob
import os
import re

DEBIAN_HOST = re.compile(r"https?://([a-z0-9.-]+\.)?debian\.org/", re.I)


def _add(comps, need):
    for c in need:
        if c not in comps:
            comps.append(c)
    return comps


def fix_list(text, need):
    """One-line format. Returns (new_text, changed)."""
    out, changed = [], False
    for ln in text.splitlines(True):
        s = ln.strip()
        if s.startswith(("deb ", "deb-src ")) and DEBIAN_HOST.search(s):
            body = s.split("#", 1)[0].split()
            # deb [opts] uri suite comp...
            i = 1
            if body[1].startswith("["):
                while not body[i].endswith("]"):
                    i += 1
                i += 1
            head, comps = body[:i + 2], body[i + 2:]
            new = _add(list(comps), need)
            if new != comps:
                ln = " ".join(head + new) + "\n"
                changed = True
        out.append(ln)
    return "".join(out), changed


def fix_deb822(text, need):
    """deb822 (.sources) format. Returns (new_text, changed)."""
    blocks = re.split(r"(\n\s*\n)", text)
    changed = False
    for k, b in enumerate(blocks):
        if not re.search(r"(?mi)^URIs:.*debian\.org", b) or re.search(r"(?mi)^Enabled:\s*no", b):
            continue
        m = re.search(r"(?mi)^(Components:)(.*)$", b)
        if not m:
            continue
        comps = m.group(2).split()
        new = _add(list(comps), need)
        if new != comps:
            blocks[k] = b[:m.start()] + "Components: " + " ".join(new) + b[m.end():]
            changed = True
    return "".join(blocks), changed


def ensure(need, root="/"):
    """Adds the components in `need` to every Debian source on the system. Returns changed files."""
    files = [os.path.join(root, "etc/apt/sources.list")] + \
        sorted(glob.glob(os.path.join(root, "etc/apt/sources.list.d/*.list"))) + \
        sorted(glob.glob(os.path.join(root, "etc/apt/sources.list.d/*.sources")))
    changed = []
    for f in files:
        try:
            with open(f, encoding="utf-8") as fh:
                text = fh.read()
        except OSError:
            continue
        new, ch = (fix_deb822 if f.endswith(".sources") else fix_list)(text, need)
        if ch:
            with open(f + ".yathin-tmp", "w", encoding="utf-8") as fh:
                fh.write(new)
            os.replace(f + ".yathin-tmp", f)
            changed.append(f)
    return changed
