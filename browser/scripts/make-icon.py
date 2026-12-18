"""Generate the Cue Prism icon: a flat, Google-style prism.
A clean flat triangle, a white light line going in (thin grey edge so it shows on white),
and 4 bold flat bands coming out in Google blue, red, yellow and green. Transparent background.
Writes build/icon.png, icon.ico, icon.icns, build/icons/NxN.png, pages/icon.png and ui/icon.png."""
import os
from PIL import Image, ImageDraw

S = 1024
SS = 4  # supersample for clean edges
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
out = os.path.join(root, 'build')

BLUE, RED, YELLOW, GREEN = (66, 133, 244), (234, 67, 53), (251, 188, 4), (52, 168, 83)
BODY, EDGE, BEAM_EDGE = (232, 234, 237), (95, 99, 104), (154, 160, 166)


def lerp(p, q, t):
    return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)


def build(size=S):
    B = size * SS
    P = lambda x, y: (x * B, y * B)
    img = Image.new('RGBA', (B, B), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    small = size <= 32  # chunkier strokes so the icon still reads at 16 px
    top, left, right = P(0.40, 0.17), P(0.12, 0.79), P(0.68, 0.79)

    # 4 flat bands fanning out of the right face to the right edge
    a = lerp(top, right, 0.38)
    b = lerp(top, right, 0.70)
    y0, y1 = 0.26 * B, 0.94 * B
    xe = 0.99 * B
    cols = [BLUE, RED, YELLOW, GREEN]
    n = len(cols)
    for i, c in enumerate(cols):
        s0, s1 = lerp(a, b, i / n), lerp(a, b, (i + 1) / n)
        e0, e1 = (xe, y0 + (y1 - y0) * i / n), (xe, y0 + (y1 - y0) * (i + 1) / n)
        d.polygon([s0, e0, e1, s1], fill=c + (255,))

    # white light line going in from the left, with a thin grey edge
    hit = lerp(top, left, 0.52)
    start = (0.0, hit[1] + 0.20 * B)
    w = (0.085 if small else 0.055) * B
    e = (0.03 if small else 0.016) * B
    d.line([start, hit], fill=BEAM_EDGE + (255,), width=int(w + 2 * e))
    d.line([start, hit], fill=(255, 255, 255, 255), width=int(w))

    # flat prism body with a bold grey outline
    ow = int((0.075 if small else 0.045) * B)
    d.polygon([top, left, right], fill=BODY + (255,))
    d.line([top, left, right, top], fill=EDGE + (255,), width=ow, joint='curve')
    for p in (top, left, right):
        r = ow / 2
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=EDGE + (255,))
    return img.resize((size, size), Image.LANCZOS)


if __name__ == '__main__':
    img = build(S)
    os.makedirs(os.path.join(out, 'icons'), exist_ok=True)
    img.save(os.path.join(out, 'icon.png'))
    for s in (16, 24, 32, 48, 64, 128, 256, 512, 1024):
        # render each size from its own supersampled canvas so small sizes stay crisp
        build(s).save(os.path.join(out, 'icons', f'{s}x{s}.png'))
    img.save(os.path.join(out, 'icon.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    img.save(os.path.join(out, 'icon.icns'))
    build(256).save(os.path.join(root, 'pages', 'icon.png'))
    build(64).save(os.path.join(root, 'ui', 'icon.png'))
    print('icons written')
