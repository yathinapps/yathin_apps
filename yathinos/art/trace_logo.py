"""Trace the Yathin OS ribbon logo into a transparent SVG + PNGs."""
import sys, numpy as np
from PIL import Image
src = sys.argv[1]; out = sys.argv[2]
a = np.array(Image.open(src).convert("RGB")).astype(float)
PAL = {"navy": (26, 20, 97), "coral": (255, 93, 57), "amber": (255, 174, 0), "cyan": (3, 209, 255)}
names = list(PAL); cols = np.array([PAL[n] for n in names], float)
bright = a.max(2)
fg = bright > 45
d = ((a[:, :, None, :] - cols[None, None]) ** 2).sum(-1)
lab = d.argmin(2)
H, W = fg.shape
def runs(col):
    idx = np.where(col)[0]
    if len(idx) == 0: return None
    br = np.where(np.diff(idx) > 2)[0]
    starts = np.r_[idx[0], idx[br + 1]]; ends = np.r_[idx[br], idx[-1]]
    k = (ends - starts).argmax()
    return starts[k], ends[k]
def trace(mask, step=3):
    xs = np.where(mask.any(0))[0]
    if len(xs) == 0: return None
    top, bot = [], []
    for x in range(xs.min(), xs.max() + 1, step):
        r = runs(mask[:, x])
        if r is None or r[1] - r[0] < 3: continue
        top.append((x, r[0])); bot.append((x, r[1] + 1))
    pts = top + bot[::-1]
    return "M" + " L".join("%d %d" % p for p in pts) + " Z"
paths = {}
for i, n in enumerate(names):
    m = fg & (lab == i) & (d[:, :, i] < 70 ** 2 * 3)
    # ribbons split where they cross the bar; cut each ribbon left of its fan-out for column tracing
    if n == "navy": m[:, 445:] = False
    paths[n] = trace(m)
box = (150, 280, 875, 730)  # crop with margin
vb = "%d %d %d %d" % (box[0], box[1], box[2] - box[0], box[3] - box[1])
def svg(colors):
    body = "".join('<path d="%s" fill="%s" stroke="%s" stroke-width="3" stroke-linejoin="round"/>' % (paths[n], colors[n], colors[n]) for n in ["coral", "amber", "cyan", "navy"] if paths[n])
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="%s">%s</svg>\n' % (vb, body)
hexc = {n: "#%02x%02x%02x" % PAL[n] for n in PAL}
open(out + "/yathinos-logo.svg", "w").write(svg(hexc))
light = dict(hexc, cyan="#00a6d6", amber="#f0a000", coral="#f0502c", navy="#1a1461")
open(out + "/yathinos-logo-light.svg", "w").write(svg(light))
# transparent PNG straight from the bitmap (soft alpha from brightness, unpremultiplied colour)
alpha = np.clip((bright - 18) / 50.0, 0, 1)
rgb = cols[lab]; rgb = np.where(fg[..., None], a, rgb)
im = np.dstack([rgb, alpha * 255]).astype(np.uint8)
Image.fromarray(im, "RGBA").crop(box).save(out + "/yathinos-logo-cutout.png")
print(paths["navy"][:80])
