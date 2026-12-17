"""Generate the Cue Prism icon: a glass prism splitting a white beam into a rainbow,
on a Material-style rounded square. Writes build/icon.png, icon.ico, icon.icns, icons/NxN.png
and ui/pages copies."""
import math, os
from PIL import Image, ImageDraw, ImageFilter, ImageChops

S = 1024
here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
out = os.path.join(root, 'build')

def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(len(a)))

def gradient(size, c1, c2):
    g = Image.new('RGBA', (size, size))
    px = g.load()
    for y in range(size):
        for x in range(size):
            t = (x * 0.35 + y * 0.65) / size
            px[x, y] = lerp(c1, c2, min(1, max(0, t)))
    return g

def build():
    big = S * 2  # supersample
    # background: deep indigo -> night blue, Material rounded square
    bg = gradient(256, (44, 30, 110, 255), (12, 20, 52, 255)).resize((big, big), Image.BICUBIC)
    mask = Image.new('L', (big, big), 0)
    m = int(big * 0.06)
    ImageDraw.Draw(mask).rounded_rectangle([m, m, big - m, big - m], radius=int(big * 0.22), fill=255)
    canvas = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    canvas.paste(bg, (0, 0), mask)

    # soft glow in the centre
    glow = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse([big * 0.25, big * 0.22, big * 0.8, big * 0.78], fill=(140, 120, 255, 90))
    glow = glow.filter(ImageFilter.GaussianBlur(big * 0.08))
    canvas = Image.alpha_composite(canvas, Image.composite(glow, Image.new('RGBA', (big, big)), mask))

    # prism triangle
    cx, cy = big * 0.47, big * 0.54
    r = big * 0.26
    tri = [(cx, cy - r), (cx - r * math.sin(math.radians(60)), cy + r * 0.5), (cx + r * math.sin(math.radians(60)), cy + r * 0.5)]

    # incoming white beam from left hitting left face
    hit = ((tri[0][0] + tri[1][0]) / 2, (tri[0][1] + tri[1][1]) / 2)
    beam = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    bd = ImageDraw.Draw(beam)
    start = (big * 0.1, hit[1] + big * 0.1)
    w = big * 0.018
    bd.polygon([(start[0], start[1] - w), (hit[0], hit[1] - w * 0.8), (hit[0], hit[1] + w * 0.8), (start[0], start[1] + w)], fill=(255, 255, 255, 255))
    beam_glow = beam.filter(ImageFilter.GaussianBlur(big * 0.012))
    canvas = Image.alpha_composite(canvas, Image.composite(beam_glow, Image.new('RGBA', (big, big)), mask))
    canvas = Image.alpha_composite(canvas, Image.composite(beam, Image.new('RGBA', (big, big)), mask))

    # rainbow fan exiting right face
    exit_pt = ((tri[0][0] + tri[2][0]) / 2 + big * 0.0, (tri[0][1] + tri[2][1]) / 2 + big * 0.03)
    colors = [(255, 59, 48), (255, 149, 0), (255, 214, 10), (52, 199, 89), (10, 180, 255), (88, 86, 214), (175, 82, 222)]
    fan = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    fd = ImageDraw.Draw(fan)
    ex = big * 0.95
    spread_top, spread_bot = exit_pt[1] - big * 0.05, exit_pt[1] + big * 0.38
    n = len(colors)
    for i, c in enumerate(colors):
        y0 = spread_top + (spread_bot - spread_top) * i / n
        y1 = spread_top + (spread_bot - spread_top) * (i + 1) / n
        a0 = exit_pt[1] - big * 0.012 + big * 0.024 * i / n
        a1 = exit_pt[1] - big * 0.012 + big * 0.024 * (i + 1) / n
        fd.polygon([(exit_pt[0], a0), (ex, y0), (ex, y1), (exit_pt[0], a1)], fill=c + (255,))
    fan_glow = fan.filter(ImageFilter.GaussianBlur(big * 0.01))
    canvas = Image.alpha_composite(canvas, Image.composite(fan_glow, Image.new('RGBA', (big, big)), mask))
    canvas = Image.alpha_composite(canvas, Image.composite(fan, Image.new('RGBA', (big, big)), mask))

    # internal refracted light inside prism
    inner = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    idr = ImageDraw.Draw(inner)
    idr.polygon([(hit[0], hit[1] - w * 0.8), (exit_pt[0], exit_pt[1] - big * 0.012), (exit_pt[0], exit_pt[1] + big * 0.012), (hit[0], hit[1] + w * 0.8)], fill=(255, 255, 255, 200))

    # glass prism body: translucent fill + bright edge
    glass = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    gl = ImageDraw.Draw(glass)
    gl.polygon(tri, fill=(255, 255, 255, 70))
    # highlight facet
    facet = [tri[0], ((tri[1][0] + tri[0][0]) / 2 + big * 0.02, (tri[1][1] + tri[0][1]) / 2 + big * 0.02), (cx, cy + r * 0.2)]
    gl.polygon(facet, fill=(255, 255, 255, 60))
    canvas = Image.alpha_composite(canvas, glass)
    canvas = Image.alpha_composite(canvas, inner)
    edge = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    ed = ImageDraw.Draw(edge)
    ed.line(tri + [tri[0]], fill=(255, 255, 255, 255), width=int(big * 0.022), joint='curve')
    canvas = Image.alpha_composite(canvas, edge)

    # small sparkle (the "cue")
    sp = Image.new('RGBA', (big, big), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sp)
    sx, sy, sr = big * 0.74, big * 0.25, big * 0.06
    sd.polygon([(sx, sy - sr), (sx + sr * 0.22, sy - sr * 0.22), (sx + sr, sy), (sx + sr * 0.22, sy + sr * 0.22), (sx, sy + sr), (sx - sr * 0.22, sy + sr * 0.22), (sx - sr, sy), (sx - sr * 0.22, sy - sr * 0.22)], fill=(255, 255, 255, 255))
    canvas = Image.alpha_composite(canvas, sp)

    return canvas.resize((S, S), Image.LANCZOS)

img = build()
os.makedirs(os.path.join(out, 'icons'), exist_ok=True)
img.save(os.path.join(out, 'icon.png'))
for s in (16, 24, 32, 48, 64, 128, 256, 512, 1024):
    img.resize((s, s), Image.LANCZOS).save(os.path.join(out, 'icons', f'{s}x{s}.png'))
img.save(os.path.join(out, 'icon.ico'), sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
img.save(os.path.join(out, 'icon.icns'))
img.resize((256, 256), Image.LANCZOS).save(os.path.join(root, 'pages', 'icon.png'))
img.resize((64, 64), Image.LANCZOS).save(os.path.join(root, 'ui', 'icon.png'))
print('icons written')
