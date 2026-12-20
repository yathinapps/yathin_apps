#!/usr/bin/env python3
"""Yathin OS ribbon logo (cyan, amber and coral ribbons splitting from a navy bar).

The vector source is brand/yathinos-logo.svg (traced from brand/yathinos-logo-original.webp by
art/trace_logo.py). This module renders it with Pillow only, so the ISO build needs no SVG library.

usage: brand_logo.py            -> regenerates brand/icons/*.png and the tile SVGs in brand/
"""
import os
import re
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
BRAND = os.path.normpath(os.path.join(HERE, "..", "brand"))
TILE_DARK = "#0b0a16"        # near-black navy app-icon tile (the logo is drawn on black)
TILE_LIGHT = "#ffffff"
SIZES = (16, 22, 24, 32, 48, 64, 96, 128, 256, 512)


def _load(light=False):
    name = "yathinos-logo-light.svg" if light else "yathinos-logo.svg"
    s = open(os.path.join(BRAND, name)).read()
    vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', s).group(1).split()]
    shapes = []
    for d, fill in re.findall(r'<path d="([^"]+)" fill="([^"]+)"', s):
        pts = [tuple(float(v) for v in t.strip("MLZ ").split()) for t in d.replace("Z", "").split("L")]
        shapes.append((pts, fill))
    return vb, shapes


def _draw(img, box, light=False, ss=1):
    """Draws the mark into img (already supersampled by ss) fitted inside box=(x, y, w, h)."""
    vb, shapes = _load(light)
    x0, y0, bw, bh = box
    k = min(bw / vb[2], bh / vb[3])
    ox = x0 + (bw - vb[2] * k) / 2
    oy = y0 + (bh - vb[3] * k) / 2
    d = ImageDraw.Draw(img)
    for pts, fill in shapes:
        p = [(ox + (x - vb[0]) * k, oy + (y - vb[1]) * k) for x, y in pts]
        d.polygon(p, fill=fill)
        d.line(p + [p[0]], fill=fill, width=max(1, int(2 * k)), joint="curve")


def mark(width, light=False):
    """Transparent logo, width px wide (height follows the logo's aspect)."""
    vb, _ = _load(light)
    h = max(1, round(width * vb[3] / vb[2]))
    ss = 4
    im = Image.new("RGBA", (width * ss, h * ss), (0, 0, 0, 0))
    _draw(im, (0, 0, width * ss, h * ss), light, ss)
    return im.resize((width, h), Image.LANCZOS)


def mark_square(size, light=False, pad=0.06):
    """Transparent logo centred in a size x size square."""
    ss = 4
    s = size * ss
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    p = s * pad
    _draw(im, (p, p, s - 2 * p, s - 2 * p), light, ss)
    return im.resize((size, size), Image.LANCZOS)


def tile(size, light=False):
    """App icon: the logo on a rounded square (deep navy, or white for the light variant)."""
    ss = 4
    s = size * ss
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    m = s * 0.03
    ImageDraw.Draw(im).rounded_rectangle((m, m, s - 1 - m, s - 1 - m), radius=int(s * 0.27),
                                         fill=TILE_LIGHT if light else TILE_DARK)
    p = s * 0.15
    _draw(im, (p, p, s - 2 * p, s - 2 * p), light, ss)
    return im.resize((size, size), Image.LANCZOS)


def tile_svg(light=False):
    """The app icon as SVG (logo paths nested in a rounded square)."""
    vb, shapes = _load(light)
    inner = 128 * 0.70
    k = min(inner / vb[2], inner / vb[3])
    tx = (128 - vb[2] * k) / 2 - vb[0] * k
    ty = (128 - vb[3] * k) / 2 - vb[1] * k
    body = "".join('<path d="%s" fill="%s" stroke="%s" stroke-width="3" stroke-linejoin="round"/>'
                   % ("M" + " L".join("%g %g" % q for q in pts) + " Z", f, f) for pts, f in shapes)
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">'
            '<rect x="4" y="4" width="120" height="120" rx="34" fill="%s"/>'
            '<g transform="translate(%.2f %.2f) scale(%.5f)">%s</g></svg>\n'
            % (TILE_LIGHT if light else TILE_DARK, tx, ty, k, body))


def main():
    ic = os.path.join(BRAND, "icons")
    os.makedirs(ic, exist_ok=True)
    for n in SIZES:
        tile(n).save(os.path.join(ic, "yathinos-%d.png" % n))
        tile(n, light=True).save(os.path.join(ic, "yathinos-light-%d.png" % n))
        mark_square(n).save(os.path.join(ic, "yathinos-mark-%d.png" % n))
    open(os.path.join(BRAND, "yathinos-icon.svg"), "w").write(tile_svg())
    open(os.path.join(BRAND, "yathinos-icon-light.svg"), "w").write(tile_svg(True))
    mark(1024).save(os.path.join(BRAND, "yathinos-logo-transparent.png"))
    mark(1024, light=True).save(os.path.join(BRAND, "yathinos-logo-light.png"))
    print("brand icons written to", ic)


if __name__ == "__main__":
    main()
