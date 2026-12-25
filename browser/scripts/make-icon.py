"""Cue Prism logo: four overlapping translucent rings (green, blue, cyan, purple) with a glowing cyan ball,
recreated as clean vectors from the user's art (scripts/brand/prism-logo-user.webp).

Writes
  scripts/brand/prism-mark.svg            the mark (rings + ball), transparent, 512x512
  scripts/brand/prism-mark-small.svg      the mark for 16-32 px (thicker rings, no ball)
  scripts/brand/prism-logo.svg            mark above the "Cue Prism" wordmark (indigo, for light backgrounds)
  scripts/brand/prism-logo-dark.svg       same, light lavender wordmark for dark backgrounds
  scripts/brand/prism-loader.svg          the loading animation (ball hops ring to ring, SMIL)
  pages/prism-mark.svg, pages/prism-loader.svg, pages/prism-loader-small.svg, ui/prism-loader-small.svg
  pages/wordmark.png, pages/wordmark-light.png (+ .svg)  "Cue Prism" text, indigo / lavender
  build/icon.png (1024), build/icon.ico (16-256), build/icon.icns, build/icons/NxN.png,
  pages/icon.png (256), ui/icon.png (64)
Needs: pip install cairosvg pillow fonttools icnsutil, and the Inter font (downloaded from google/fonts if missing).
"""
import io
import math
import os
import urllib.request

import cairosvg
from PIL import Image

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
brand = os.path.join(here, 'brand')
build = os.path.join(root, 'build')

# ---- geometry, measured on the 1024 px source (ring centre lines) ----
S = 0.916                      # source px -> 512 box
C0 = (512.0, 437.0)            # source content centre -> (256, 256)
def T(x, y): return (256 + (x - C0[0]) * S, 256 + (y - C0[1]) * S)
RING_R = 168 * S
RING_W = 39 * S
RINGS = [  # id, centre (source px), gradient stops (start -> end, top-left to bottom-right)
    ('green',  (469, 374), ('#2ee89c', '#05e3c6')),
    ('blue',   (452, 475), ('#14b8ff', '#1b6dfb')),
    ('cyan',   (563, 503), ('#0fe6fb', '#00c2ea')),
    ('purple', (568, 398), ('#a35cf5', '#8a2be2')),
]
CENTRES = {k: T(*c) for k, c, _ in RINGS}
BALL_ANGLE = -42.0             # on the purple ring, as in the art


def f(v): return ('%.2f' % v).rstrip('0').rstrip('.')


def defs(prefix=''):
    out = []
    for k, (cx, cy), (a, b) in RINGS:
        x, y = CENTRES[k]
        out.append(f'<linearGradient id="{prefix}g-{k}" gradientUnits="userSpaceOnUse" x1="{f(x - RING_R)}" y1="{f(y - RING_R)}" '
                   f'x2="{f(x + RING_R)}" y2="{f(y + RING_R)}"><stop offset="0" stop-color="{a}"/><stop offset="1" stop-color="{b}"/></linearGradient>')
    out.append(f'<radialGradient id="{prefix}halo"><stop offset="0" stop-color="#8ff3ff" stop-opacity="1"/>'
               f'<stop offset=".45" stop-color="#3f7dff" stop-opacity=".85"/><stop offset=".72" stop-color="#5a46f0" stop-opacity=".55"/>'
               f'<stop offset="1" stop-color="#6a4cff" stop-opacity="0"/></radialGradient>')
    out.append(f'<radialGradient id="{prefix}core" cx=".4" cy=".38"><stop offset="0" stop-color="#ffffff"/>'
               f'<stop offset=".55" stop-color="#bdf7ff"/><stop offset="1" stop-color="#4fd8ff"/></radialGradient>')
    return '<defs>' + ''.join(out) + '</defs>'


def rings_svg(prefix='', width=RING_W, opacity=0.86, glow=False):
    out = []
    if glow:
        for k, _, _ in RINGS:
            x, y = CENTRES[k]
            out.append(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(RING_R)}" fill="none" stroke="url(#{prefix}g-{k})" '
                       f'stroke-width="{f(width * 1.9)}" stroke-opacity=".10"/>')
    for k, _, _ in RINGS:
        x, y = CENTRES[k]
        out.append(f'<circle class="ring ring-{k}" cx="{f(x)}" cy="{f(y)}" r="{f(RING_R)}" fill="none" stroke="url(#{prefix}g-{k})" '
                   f'stroke-width="{f(width)}" stroke-opacity="{opacity}"/>')
    return ''.join(out)


def ball_svg(prefix='', x=0.0, y=0.0, scale=1.0, extra=''):
    return (f'<g {extra} transform="translate({f(x)} {f(y)})">'
            f'<circle r="{f(46 * S * scale)}" fill="url(#{prefix}halo)"/>'
            f'<circle r="{f(16 * S * scale)}" fill="url(#{prefix}core)"/></g>')


def streaks_svg():
    cx, cy = CENTRES['purple']
    out = []
    for a0, a1, r in ((-67, -60, 207), (-25, -18, 203)):
        rr = r * S
        p0 = (cx + rr * math.cos(math.radians(a0)), cy + rr * math.sin(math.radians(a0)))
        p1 = (cx + rr * math.cos(math.radians(a1)), cy + rr * math.sin(math.radians(a1)))
        out.append(f'<path d="M{f(p0[0])} {f(p0[1])}A{f(rr)} {f(rr)} 0 0 1 {f(p1[0])} {f(p1[1])}" fill="none" '
                   f'stroke="#7a5cff" stroke-width="{f(5 * S)}" stroke-linecap="round" stroke-opacity=".9"/>')
    return ''.join(out)


def ball_pos():
    cx, cy = CENTRES['purple']
    return cx + RING_R * math.cos(math.radians(BALL_ANGLE)), cy + RING_R * math.sin(math.radians(BALL_ANGLE))


def mark_svg():
    bx, by = ball_pos()
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">'
            f'<title>Cue Prism</title>{defs()}{rings_svg()}{streaks_svg()}{ball_svg("", bx, by)}</svg>')


def mark_small_svg():
    # 16-32 px: thicker, opaque rings, no ball (it would be a 1 px dot)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">'
            f'<title>Cue Prism</title>{defs()}{rings_svg(width=RING_W * 1.55, opacity=0.92, glow=False)}</svg>')


# ---- the loop the loading ball follows: purple -> cyan -> blue -> green -> purple, clockwise on each ring ----
def intersections(a, b):
    (x0, y0), (x1, y1) = CENTRES[a], CENTRES[b]
    d = math.hypot(x1 - x0, y1 - y0)
    h = math.sqrt(RING_R ** 2 - (d / 2) ** 2)
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    ux, uy = (x1 - x0) / d, (y1 - y0) / d
    return [(mx - uy * h, my + ux * h), (mx + uy * h, my - ux * h)]


def ang(k, p):
    cx, cy = CENTRES[k]
    return math.degrees(math.atan2(p[1] - cy, p[0] - cx)) % 360


ORDER = ['purple', 'cyan', 'blue', 'green']


def loop_path():
    """Pick, for every ring, entry and exit crossing points so each ring's clockwise arc is long (a good
    share of the ring) and the whole loop closes. Returns (path d, per-ring sweep degrees)."""
    best = None
    pts = {}
    for i, k in enumerate(ORDER):
        pts[(k, ORDER[(i + 1) % 4])] = intersections(k, ORDER[(i + 1) % 4])
    import itertools
    for choice in itertools.product([0, 1], repeat=4):
        hop = [pts[(ORDER[i], ORDER[(i + 1) % 4])][choice[i]] for i in range(4)]
        sweeps = []
        for i, k in enumerate(ORDER):
            entry = hop[i - 1]  # crossing with the previous ring
            exit_ = hop[i]
            s = (ang(k, exit_) - ang(k, entry)) % 360
            sweeps.append(s)
        score = sum(abs(s - 270) for s in sweeps)
        if best is None or score < best[0]:
            best = (score, hop, sweeps)
    _, hop, sweeps = best
    d = f'M{f(hop[-1][0])} {f(hop[-1][1])}'
    for i, k in enumerate(ORDER):
        e = hop[i]
        large = 1 if sweeps[i] > 180 else 0
        d += f'A{f(RING_R)} {f(RING_R)} 0 {large} 1 {f(e[0])} {f(e[1])}'
    return d, sweeps


def loader_svg(prefix='l', small=False, per_ring=1.75):
    d, sweeps = loop_path()
    dur = per_ring * 4
    # keyPoints so each ring takes the same time (paced would make longer arcs slower)
    total = sum(sweeps)
    kp, acc = ['0'], 0.0
    for s in sweeps:
        acc += s
        kp.append(f(acc / total))
    kt = ';'.join(f(i / 4) for i in range(5))
    width = RING_W * (1.55 if small else 1)
    ball_scale = 2.9 if small else 1.15
    trail = ''
    if not small:
        for i, (lag, op, sc) in enumerate([(0.03 * n, 0.62 - 0.09 * n, 1.0 - 0.1 * n) for n in range(6, 0, -1)]):
            trail += (f'<g class="trail" opacity="{op}"><circle r="{f(12 * S * sc)}" fill="#7ee8ff"/>'
                      f'<animateMotion dur="{f(dur)}s" repeatCount="indefinite" begin="-{f(lag)}s" calcMode="linear" '
                      f'keyPoints="{";".join(kp)}" keyTimes="{kt}" path="{d}"/></g>')
    ball = (f'<g class="ball"><circle r="{f(46 * S * ball_scale)}" fill="url(#{prefix}halo)"/>'
            f'<circle r="{f(16 * S * ball_scale)}" fill="url(#{prefix}core)"/>'
            f'<animateMotion dur="{f(dur)}s" repeatCount="indefinite" calcMode="linear" keyPoints="{";".join(kp)}" '
            f'keyTimes="{kt}" path="{d}"/></g>')
    bx, by = ball_pos()
    still = ball_svg(prefix, bx, by, ball_scale, 'class="still"')
    css = ('<style>.still{display:none}'
           '@media (prefers-reduced-motion: reduce){.ball,.trail{display:none}.still{display:inline;animation:cp-pulse 2.4s ease-in-out infinite}'
           '.rings{animation:cp-glow 2.4s ease-in-out infinite}}'
           '@keyframes cp-pulse{0%,100%{opacity:.55}50%{opacity:1}}@keyframes cp-glow{0%,100%{opacity:.8}50%{opacity:1}}</style>')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="Loading">'
            f'{css}{defs(prefix)}<g class="rings">{rings_svg(prefix, width=width, opacity=0.7 if small else 0.86)}</g>'
            f'{trail}{ball}{still}</svg>')


# ---- wordmark: "Cue Prism" in Inter Medium, outlined ----
def font_path():
    p = os.path.join(brand, 'Inter-Medium.ttf')
    if os.path.exists(p):
        return p
    tmp = os.path.join(brand, '.inter-var.ttf')
    if not os.path.exists(tmp):
        urllib.request.urlretrieve('https://github.com/google/fonts/raw/main/ofl/inter/Inter%5Bopsz,wght%5D.ttf', tmp)
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
    instancer.instantiateVariableFont(TTFont(tmp), {'wght': 500, 'opsz': 32}).save(p)
    os.remove(tmp)
    return p


def text_path(text, size):
    from fontTools.ttLib import TTFont
    from fontTools.pens.svgPathPen import SVGPathPen
    from fontTools.pens.transformPen import TransformPen
    font = TTFont(font_path())
    gs = font.getGlyphSet()
    cmap = font.getBestCmap()
    upm = font['head'].unitsPerEm
    sc = size / upm
    x = 0.0
    pen = SVGPathPen(gs)
    for ch in text:
        g = cmap[ord(ch)]
        tp = TransformPen(pen, (sc, 0, 0, -sc, x, 0))
        gs[g].draw(tp)
        x += gs[g].width * sc
    cap = font['OS/2'].sCapHeight * sc
    return pen.getCommands(), x, cap


WM_LIGHT_BG = '#3b2da0'   # indigo, from the art
WM_DARK_BG = '#c3b8ff'    # lavender for dark backgrounds


def wordmark_svg(color):
    d, w, cap = text_path('Cue Prism', 100)
    pad = 4
    desc = 2  # no descenders in "Cue Prism"
    H = cap + pad * 2 + desc
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {f(w + pad * 2)} {f(H)}" width="{f(w + pad * 2)}" height="{f(H)}">'
            f'<title>Cue Prism</title><path transform="translate({pad} {f(cap + pad)})" fill="{color}" d="{d}"/></svg>'), w + pad * 2, H


def logo_svg(color):
    d, w, cap = text_path('Cue Prism', 100)
    # mark 512 wide, text ~1.15x the rings' width, 1.0x like the art
    tw = 560.0
    k = tw / w
    W, Hm = 640.0, 512.0
    gap = 34.0
    H = Hm + gap + cap * k + 24
    bx, by = ball_pos()
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {f(W)} {f(H)}" width="{f(W)}" height="{f(H)}"><title>Cue Prism</title>{defs()}'
            f'<g transform="translate({f((W - 512) / 2)} 0)">{rings_svg()}{streaks_svg()}{ball_svg("", bx, by)}</g>'
            f'<path transform="translate({f((W - tw) / 2)} {f(Hm + gap + cap * k)}) scale({f(k)})" fill="{color}" d="{d}"/></svg>')


def png(svg, size, h=None):
    data = cairosvg.svg2png(bytestring=svg.encode(), output_width=size, output_height=h or size)
    return Image.open(io.BytesIO(data)).convert('RGBA')


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as fh:
        fh.write(text + '\n')


def main():
    mark, small = mark_svg(), mark_small_svg()
    write(os.path.join(brand, 'prism-mark.svg'), mark)
    write(os.path.join(brand, 'prism-mark-small.svg'), small)
    write(os.path.join(brand, 'prism-logo.svg'), logo_svg(WM_LIGHT_BG))
    write(os.path.join(brand, 'prism-logo-dark.svg'), logo_svg(WM_DARK_BG))
    loader, loader_small = loader_svg('l'), loader_svg('s', small=True)
    write(os.path.join(brand, 'prism-loader.svg'), loader)
    for p in ('pages', 'ui'):
        write(os.path.join(root, p, 'prism-loader-small.svg'), loader_small)
    write(os.path.join(root, 'pages', 'prism-loader.svg'), loader)
    write(os.path.join(root, 'pages', 'prism-mark.svg'), mark)

    for name, color in (('wordmark', WM_LIGHT_BG), ('wordmark-light', WM_DARK_BG)):
        svg, w, h = wordmark_svg(color)
        write(os.path.join(root, 'pages', name + '.svg'), svg)
        png(svg, 900, int(round(900 * h / w))).save(os.path.join(root, 'pages', name + '.png'), optimize=True)

    def icon(size):
        return png(small if size <= 32 else mark, size)

    os.makedirs(os.path.join(build, 'icons'), exist_ok=True)
    for s in (16, 24, 32, 48, 64, 128, 256, 512, 1024):
        icon(s).save(os.path.join(build, 'icons', f'{s}x{s}.png'), optimize=True)
    icon(1024).save(os.path.join(build, 'icon.png'), optimize=True)
    icon(256).save(os.path.join(root, 'pages', 'icon.png'), optimize=True)
    icon(64).save(os.path.join(root, 'ui', 'icon.png'), optimize=True)
    # .ico: every size rendered on its own (16/32 use the small mark)
    sizes = [16, 24, 32, 48, 64, 128, 256]
    imgs = [icon(s) for s in sizes]
    imgs[-1].save(os.path.join(build, 'icon.ico'), format='ICO', sizes=[(s, s) for s in sizes], append_images=imgs[:-1])
    # .icns
    try:
        from icnsutil import IcnsFile
        ic = IcnsFile()
        tmp = []
        for s, key in ((16, 'icp4'), (32, 'icp5'), (64, 'icp6'), (128, 'ic07'), (256, 'ic08'), (512, 'ic09'), (1024, 'ic10')):
            p = os.path.join(build, f'.icns-{s}.png')
            icon(s).save(p)
            tmp.append(p)
            ic.add_media(key, file=p)
        ic.write(os.path.join(build, 'icon.icns'))
        for p in tmp:
            os.remove(p)
    except ImportError:
        print('icnsutil missing: build/icon.icns not updated')
    print('sweeps per ring:', [round(s) for s in loop_path()[1]])


if __name__ == '__main__':
    main()
