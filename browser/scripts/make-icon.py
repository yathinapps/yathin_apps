"""Generate the Cue Prism icon: a simple line-art prism, in the spirit of Google's minimal logos.
A rounded-stroke outline triangle (dark grey #5F6368, no fill), one thin light-grey line going in
from the left, and 4 thin lines fanning out to the right in Google blue, red, yellow and green.
All strokes share one weight with round caps; no gradients, no shadows, transparent background.
Small sizes (<= 48 px) use a heavier stroke and a slightly tighter layout so the mark reads at 16-32 px.
Writes build/icon.png, icon.ico, icon.icns, build/icons/NxN.png, pages/icon.png and ui/icon.png."""
import os
from PIL import Image, ImageDraw

S = 1024
SS = 8  # supersample, then downscale for clean anti-aliased strokes
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
out = os.path.join(root, 'build')

BLUE, RED, YELLOW, GREEN = (66, 133, 244), (234, 67, 53), (251, 188, 5), (52, 168, 83)
OUTLINE = (95, 99, 104)   # #5F6368: shows on light and dark backgrounds
LIGHT = (189, 193, 198)   # #BDC1C6: the white/grey light line, visible on white and on dark


def lerp(p, q, t):
    return (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)


def stroke(d, pts, color, w):
    """Polyline with a uniform width, round joins and round caps."""
    d.line(pts, fill=color + (255,), width=int(round(w)), joint='curve')
    r = w / 2
    for p in pts:
        d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=color + (255,))


def stroke_weight(size):
    # fraction of the canvas; heavier at small sizes so lines stay >= ~1.3 px
    if size <= 16:
        return 0.085
    if size <= 24:
        return 0.070
    if size <= 32:
        return 0.060
    if size <= 48:
        return 0.048
    return 0.034


def build(size=S):
    B = size * SS
    P = lambda x, y: (x * B, y * B)
    img = Image.new('RGBA', (B, B), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    w = stroke_weight(size) * B
    small = size <= 48

    if small:  # tighter layout, less whitespace, so it fills the tiny tile
        top, left, right = P(0.40, 0.12), P(0.10, 0.80), P(0.70, 0.80)
        start_x, xe, ys = 0.04, 0.95, (0.22, 0.42, 0.62, 0.82)
    else:
        top, left, right = P(0.42, 0.20), P(0.16, 0.74), P(0.68, 0.74)
        start_x, xe, ys = 0.08, 0.92, (0.30, 0.44, 0.58, 0.72)

    # one light line entering the left face
    hit = lerp(top, left, 0.55)
    stroke(d, [(start_x * B, hit[1] + 0.13 * B), hit], LIGHT, w)

    # four colored lines fanning out of one point on the right face
    exitp = lerp(top, right, 0.55)
    for c, y in zip((BLUE, RED, YELLOW, GREEN), ys):
        stroke(d, [exitp, (xe * B, y * B)], c, w)

    # outline triangle on top, no fill
    stroke(d, [top, left, right, top], OUTLINE, w)
    return img.resize((size, size), Image.LANCZOS)


if __name__ == '__main__':
    img = build(S)
    os.makedirs(os.path.join(out, 'icons'), exist_ok=True)
    img.save(os.path.join(out, 'icon.png'))
    imgs = {}
    for s in (16, 24, 32, 48, 64, 128, 256, 512, 1024):
        # render each size from its own supersampled canvas so small sizes stay crisp
        imgs[s] = build(s)
        imgs[s].save(os.path.join(out, 'icons', f'{s}x{s}.png'))
    ico_sizes = [16, 24, 32, 48, 64, 128, 256]
    imgs[256].save(os.path.join(out, 'icon.ico'), sizes=[(s, s) for s in ico_sizes],
                   append_images=[imgs[s] for s in ico_sizes if s != 256])
    img.save(os.path.join(out, 'icon.icns'))
    imgs[256].save(os.path.join(root, 'pages', 'icon.png'))
    imgs[64].save(os.path.join(root, 'ui', 'icon.png'))
    print('icons written')
