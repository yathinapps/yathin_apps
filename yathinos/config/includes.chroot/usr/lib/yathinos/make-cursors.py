#!/usr/bin/env python3
"""Yathin OS pointer themes, generated at build time (hook 0975-cursors) from Debian's DMZ cursors (CC-BY-SA 3.0,
dmz-cursor-theme), so the ISO carries no extra artwork: only the small recoloured copies (~0.3 MB each, xz).

  make-cursors.py [SRC_ICONS_DIR] [OUT_ICONS_DIR]       (default /usr/share/icons for both)

Themes (DMZ stops at 48 px; extra 64 and 96 px sizes are scaled up from it, so "Extra large" in Settings is really large):
  Yathin-White (DMZ-White), Yathin-Black (DMZ-Black), Yathin-Inverted (DMZ-White, colours inverted),
  Yathin-Purple, Yathin-Cyan, Yathin-Green, Yathin-Pink, Yathin-Yellow (DMZ-White: white body -> the colour,
  the dark outline and shading stay, so the pointer still shows on any background).
Xcursor files: "Xcur" header + table of contents + image chunks (premultiplied ARGB, little endian).
"""
import os
import shutil
import struct
import sys

from PIL import Image

THEMES = [  # name, source, label, kind, colour
    ("Yathin-White", "DMZ-White", "White", "copy", None),
    ("Yathin-Black", "DMZ-Black", "Black", "copy", None),
    ("Yathin-Inverted", "DMZ-White", "Inverted", "invert", None),
    ("Yathin-Purple", "DMZ-White", "Yathin purple", "tint", (0x8e, 0x6c, 0xff)),
    ("Yathin-Cyan", "DMZ-White", "Cyan", "tint", (0x00, 0xc8, 0xe6)),
    ("Yathin-Green", "DMZ-White", "Green", "tint", (0x2e, 0xd0, 0x6e)),
    ("Yathin-Pink", "DMZ-White", "Pink", "tint", (0xff, 0x4f, 0xa3)),
    ("Yathin-Yellow", "DMZ-White", "Yellow", "tint", (0xff, 0xcc, 0x00)),
]
EXTRA_SIZES = (64, 96)
DARK = (0x14, 0x10, 0x24)
IMG = 0xFFFD0002


def read_xcursor(data):
    """-> (images, others): images = [(size, w, h, xhot, yhot, delay, pixels bytes)], others = raw non-image chunks."""
    if data[:4] != b"Xcur":
        raise ValueError("not an Xcursor file")
    _hsize, _ver, ntoc = struct.unpack_from("<III", data, 4)
    images, others = [], []
    for i in range(ntoc):
        typ, sub, pos = struct.unpack_from("<III", data, 16 + 12 * i)
        if typ == IMG:
            _h, _t, size, _v, w, h, xh, yh, delay = struct.unpack_from("<9I", data, pos)
            images.append((size, w, h, xh, yh, delay, data[pos + 36:pos + 36 + 4 * w * h]))
        else:
            clen = struct.unpack_from("<I", data, pos)[0]
            # comment chunk: header(16) + length u32 + string
            n = struct.unpack_from("<I", data, pos + 16)[0] if clen == 20 else 0
            others.append((typ, sub, data[pos:pos + 20 + n]))
    return images, others


def write_xcursor(images, others):
    n = len(images) + len(others)
    pos = 16 + 12 * n
    toc, body = b"", b""
    for size, w, h, xh, yh, delay, px in images:
        toc += struct.pack("<III", IMG, size, pos)
        chunk = struct.pack("<9I", 36, IMG, size, 1, w, h, xh, yh, delay) + px
        body += chunk
        pos += len(chunk)
    for typ, sub, raw in others:
        toc += struct.pack("<III", typ, sub, pos)
        body += raw
        pos += len(raw)
    return b"Xcur" + struct.pack("<III", 16, 0x10000, n) + toc + body


def to_img(w, h, px):
    return Image.frombytes("RGBa", (w, h), px, "raw", "BGRa").convert("RGBA")


def from_img(im):
    return im.convert("RGBa").tobytes("raw", "BGRa")


def recolor(im, kind, colour):
    if kind == "copy":
        return im
    r, g, b, a = im.split()
    if kind == "invert":
        r, g, b = (c.point(lambda v: 255 - v) for c in (r, g, b))
        return Image.merge("RGBA", (r, g, b, a))
    lum = Image.merge("RGB", (r, g, b)).convert("L")
    chans = [lum.point(lambda v, d=d, t=t: int(d + (t - d) * v / 255 + 0.5)) for d, t in zip(DARK, colour)]
    return Image.merge("RGBA", (*chans, a))


def convert(data, kind, colour):
    images, others = read_xcursor(data)
    out = []
    for size, w, h, xh, yh, delay, px in images:
        out.append((size, w, h, xh, yh, delay, from_img(recolor(to_img(w, h, px), kind, colour))))
    big = max(i[0] for i in images)
    frames = [i for i in out if i[0] == big]
    for ns in EXTRA_SIZES:
        if ns <= big:
            continue
        f = ns / big
        for size, w, h, xh, yh, delay, px in frames:
            nw, nh = max(1, round(w * f)), max(1, round(h * f))
            im = to_img(w, h, px).resize((nw, nh), Image.LANCZOS)
            out.append((ns, nw, nh, min(nw - 1, round(xh * f)), min(nh - 1, round(yh * f)), delay, from_img(im)))
    return write_xcursor(out, others)


def make(src_root, out_root, name, src, label, kind, colour):
    sd = os.path.join(src_root, src, "cursors")
    od = os.path.join(out_root, name, "cursors")
    shutil.rmtree(os.path.join(out_root, name), ignore_errors=True)
    os.makedirs(od)
    files = links = 0
    for f in sorted(os.listdir(sd)):
        p = os.path.join(sd, f)
        if os.path.islink(p):
            t = os.readlink(p)
            if os.path.isabs(t) or "/" in t:          # only same-folder aliases, kept relative
                t = os.path.basename(t)
            os.symlink(t, os.path.join(od, f))
            links += 1
        elif os.path.isfile(p):
            with open(p, "rb") as fh:
                data = fh.read()
            try:
                data = convert(data, kind, colour)
            except ValueError:
                pass
            with open(os.path.join(od, f), "wb") as fh:
                fh.write(data)
            files += 1
    with open(os.path.join(out_root, name, "index.theme"), "w") as fh:
        fh.write("[Icon Theme]\nName=Yathin %s\nComment=Yathin OS pointer (%s), made from DMZ (CC-BY-SA 3.0)\n"
                 "Inherits=%s\n" % (label, label, src))
    return files, links


def main(argv):
    src_root = argv[1] if len(argv) > 1 else "/usr/share/icons"
    out_root = argv[2] if len(argv) > 2 else "/usr/share/icons"
    for name, src, label, kind, colour in THEMES:
        if not os.path.isdir(os.path.join(src_root, src, "cursors")):
            print("make-cursors: %s missing, skipping %s" % (src, name))
            continue
        files, links = make(src_root, out_root, name, src, label, kind, colour)
        print("make-cursors: %s from %s: %d cursors, %d aliases" % (name, src, files, links))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
