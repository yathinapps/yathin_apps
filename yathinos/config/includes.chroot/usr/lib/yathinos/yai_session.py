#!/usr/bin/env python3
"""Find the Yathin AI sign-in on this Yathin OS account (read only, no GTK, no network).

Yathin AI signs in on the web (https://yathinlooops.pages.dev/yathinai/, also opened by the Yathin AI app's
"web" button, Destin Time and the other Looops apps). The page keeps the session in the browser's
localStorage for that site: "yai-user" (the email) and "yai2-sess" = {"u": email, "t": token, "x": ms}.
On Yathin OS that browser is Chrome/Chromium (the --app windows) or Cue Prism (Electron, the default
browser). All three keep localStorage in a Chromium LevelDB folder:

  ~/.config/{google-chrome,chromium,Cue Prism}/[Default|Profile N/]Local Storage/leveldb

This module reads those folders with a small pure-Python LevelDB reader (log + table files, Snappy) and
returns the newest session that is still valid ("x" in the future and "u" == "yai-user", the same check
the pages make). The token is never printed or logged.
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import glob
import json
import os
import struct
import time

ORIGIN = os.environ.get("YATHIN_AI_ORIGIN", "https://yathinlooops.pages.dev")
BROWSERS = ("google-chrome", "chromium", "Cue Prism", "cue-prism", "google-chrome-beta")


def store_dirs(home=None):
    cfg = os.path.join(home, ".config") if home else os.environ.get("XDG_CONFIG_HOME", os.path.expanduser("~/.config"))
    out = []
    for b in BROWSERS:
        for prof in ("", "Default", "Profile *"):
            out += glob.glob(os.path.join(cfg, glob.escape(b), prof, "Local Storage", "leveldb"))
    return [d for d in out if os.path.isdir(d)]


# ---------------------------------------------------------------- tiny LevelDB reader
def _varint(b, i):
    r = s = 0
    while True:
        c = b[i]
        i += 1
        r |= (c & 0x7F) << s
        if c < 0x80:
            return r, i
        s += 7


def snappy_decompress(b):
    n, i = _varint(b, 0)
    out = bytearray()
    while i < len(b):
        t = b[i]
        i += 1
        k = t & 3
        if k == 0:                                   # literal
            ln = t >> 2
            if ln >= 60:
                nb = ln - 59
                ln = int.from_bytes(b[i:i + nb], "little")
                i += nb
            ln += 1
            out += b[i:i + ln]
            i += ln
            continue
        if k == 1:
            ln = ((t >> 2) & 7) + 4
            off = ((t >> 5) << 8) | b[i]
            i += 1
        elif k == 2:
            ln = (t >> 2) + 1
            off = int.from_bytes(b[i:i + 2], "little")
            i += 2
        else:
            ln = (t >> 2) + 1
            off = int.from_bytes(b[i:i + 4], "little")
            i += 4
        if off <= 0 or off > len(out):
            raise ValueError("bad snappy offset")
        for _ in range(ln):                          # copies may overlap
            out.append(out[-off])
    if len(out) != n:
        raise ValueError("bad snappy length")
    return bytes(out)


def _log_records(data):
    """Whole records of a LevelDB log file (32 KiB blocks, 7-byte headers)."""
    i, buf = 0, bytearray()
    while i + 7 <= len(data):
        left = 32768 - (i % 32768)
        if left < 7:
            i += left
            continue
        ln = struct.unpack_from("<H", data, i + 4)[0]
        typ = data[i + 6]
        frag = data[i + 7:i + 7 + ln]
        i += 7 + ln
        if typ == 0 and ln == 0:
            continue
        if typ == 1:
            yield bytes(frag)
            buf = bytearray()
        elif typ == 2:
            buf = bytearray(frag)
        elif typ == 3:
            buf += frag
        elif typ == 4:
            buf += frag
            yield bytes(buf)
            buf = bytearray()


def _batch(rec):
    """(seq, key, value or None) from one write batch."""
    if len(rec) < 12:
        return
    seq = struct.unpack_from("<Q", rec, 0)[0]
    cnt = struct.unpack_from("<I", rec, 8)[0]
    i = 12
    for n in range(cnt):
        tag = rec[i]
        i += 1
        kl, i = _varint(rec, i)
        k = rec[i:i + kl]
        i += kl
        if tag == 1:
            vl, i = _varint(rec, i)
            yield seq + n, k, rec[i:i + vl]
            i += vl
        else:
            yield seq + n, k, None


def _block(data, off, size):
    raw = data[off:off + size]
    if data[off + size] == 1:
        raw = snappy_decompress(raw)
    nres = struct.unpack_from("<I", raw, len(raw) - 4)[0]
    end = len(raw) - 4 - 4 * nres
    i, key = 0, b""
    while i < end:
        sh, i = _varint(raw, i)
        ns, i = _varint(raw, i)
        vl, i = _varint(raw, i)
        key = key[:sh] + raw[i:i + ns]
        i += ns
        yield key, raw[i:i + vl]
        i += vl


def _table(data):
    """(seq, user key, value or None) from one .ldb/.sst table."""
    if len(data) < 48 or data[-8:] != bytes.fromhex("57fb808b247547db"):
        return
    _, i = _varint(data, len(data) - 48)            # metaindex handle (unused)
    _, i = _varint(data, i)
    ioff, i = _varint(data, i)
    isz, i = _varint(data, i)
    for _, h in _block(data, ioff, isz):
        off, j = _varint(h, 0)
        sz, _ = _varint(h, j)
        for ik, v in _block(data, off, sz):
            if len(ik) < 8:
                continue
            tr = struct.unpack("<Q", ik[-8:])[0]
            yield tr >> 8, ik[:-8], (v if tr & 0xFF == 1 else None)


def read_keys(folder, wanted):
    """{key: value bytes} for the wanted LevelDB keys (newest write wins, deletions removed)."""
    best = {}
    for p in sorted(os.listdir(folder)):
        path = os.path.join(folder, p)
        try:
            if p.endswith(".log"):
                with open(path, "rb") as f:
                    rows = [r for rec in _log_records(f.read()) for r in _batch(rec)]
            elif p.endswith(".ldb") or p.endswith(".sst"):
                with open(path, "rb") as f:
                    rows = list(_table(f.read()))
            else:
                continue
        except Exception:
            continue                                  # a damaged or half-written file: skip it
        for seq, k, v in rows:
            if k in wanted and (k not in best or seq > best[k][0]):
                best[k] = (seq, v)
    return {k: v for k, (s, v) in best.items() if v is not None}


def _ls_key(name, origin=ORIGIN):
    return b"_" + origin.encode() + b"\x00\x01" + name.encode("latin-1")


def _ls_value(v):
    if not v:
        return ""
    if v[0] == 0:
        return v[1:].decode("utf-16-le", "replace")
    return v[1:].decode("latin-1")


def find_session(home=None, now_ms=None, origin=ORIGIN, dirs=None):
    """{"email", "token", "until"} of the newest valid Yathin AI session on this account, else None."""
    now_ms = now_ms if now_ms is not None else time.time() * 1000
    ku, ks = _ls_key("yai-user", origin), _ls_key("yai2-sess", origin)
    best = None
    for d in (dirs if dirs is not None else store_dirs(home)):
        try:
            got = read_keys(d, {ku, ks})
            user = _ls_value(got.get(ku, b""))
            s = json.loads(_ls_value(got.get(ks, b"")) or "null")
        except Exception:
            continue
        if not isinstance(s, dict) or not isinstance(s.get("t"), str) or not s["t"]:
            continue
        if s.get("u") != user or not isinstance(s.get("x"), (int, float)) or s["x"] <= now_ms:
            continue
        if best is None or s["x"] > best["until"]:
            best = {"email": user, "token": s["t"], "until": s["x"], "store": d}
    return best


def stores_stamp(home=None):
    """Cheap change check: newest mtime among the store folders (so a watcher only re-reads after a change)."""
    m = 0.0
    for d in store_dirs(home):
        try:
            m = max([m, os.path.getmtime(d)] + [os.path.getmtime(os.path.join(d, f)) for f in os.listdir(d)])
        except OSError:
            pass
    return m


if __name__ == "__main__":
    s = find_session()
    print("Signed in to Yathin AI as %s" % s["email"] if s else "Not signed in to Yathin AI on this account")
