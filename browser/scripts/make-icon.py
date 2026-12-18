"""Generate Cue Prism's icons and wordmark from the user's own logo art (scripts/brand/*.png).

- App icon: scripts/brand/prism-icon-user.png (four-point star ribbon on white). The near-white background
  (the outside, flood-filled from the corners, and the white hole in the middle of the star) becomes
  transparent with soft, colour-unmixed edges; the art is cropped to its content with ~6% padding, square.
  Writes build/icon.png, icon.ico, icon.icns, build/icons/NxN.png, pages/icon.png and ui/icon.png.
- Wordmark: scripts/brand/prism-wordmark-user.png ("cue prism" with three dots). Background made transparent,
  cropped. Writes pages/wordmark.png (dark text, for light mode) and pages/wordmark-light.png (near-white text,
  same dots, for dark mode).
Needs Pillow, numpy and scipy."""
import os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
out = os.path.join(root, 'build')
SRC_ICON = os.path.join(here, 'brand', 'prism-icon-user.png')
SRC_WORD = os.path.join(here, 'brand', 'prism-wordmark-user.png')


def knock_out_white(path, mode):
    """Return an RGBA float array with the white background removed.
    mode 'icon': background = near-white regions connected to the corners, plus large enclosed white holes.
    mode 'all': every near-white region is background (letter counters included)."""
    src = np.asarray(Image.open(path).convert('RGBA')).astype(np.float64)
    H, W, _ = src.shape
    corners = [src[0, 0, 3], src[0, -1, 3], src[-1, 0, 3], src[-1, -1, 3]]
    if max(corners) < 10:
        # The art already has a transparent background: keep its alpha, just drop stray near-transparent
        # specks and any leftover opaque near-white background.
        out = src.copy()
        out[out[..., 3] < 6] = 0
        mn0 = out[..., :3].min(axis=2)
        lab, _ = ndi.label((out[..., 3] > 0) & (mn0 > 240))
        for y, x in [(0, 0), (0, W - 1), (H - 1, 0), (H - 1, W - 1)]:
            if lab[y, x]:
                out[lab == lab[y, x]] = 0
        return out
    # Opaque art on white: composite and knock the white out.
    rgb = src[..., :3] * (src[..., 3:] / 255.0) + 255.0 * (1 - src[..., 3:] / 255.0)
    mn = rgb.min(axis=2)
    soft = mn > 200            # soft tolerance for the flood fill
    lab, n = ndi.label(soft)
    if mode == 'icon':
        keep = set(lab[y, x] for y, x in [(0, 0), (0, W - 1), (H - 1, 0), (H - 1, W - 1)]) - {0}
        sizes = ndi.sum(np.ones_like(mn), lab, index=np.arange(1, n + 1))
        for i, s in enumerate(sizes, 1):  # big enclosed white areas (the star's centre) are background too
            if s > 0.01 * H * W:
                keep.add(i)
        bg = np.isin(lab, list(keep))
    else:
        bg = soft
    # Core content: at least 3 px away from the background. Edge band in between gets unmixed from white.
    core = ~ndi.binary_dilation(bg, iterations=3)
    _, (iy, ix) = ndi.distance_transform_edt(~core, return_indices=True)
    F = rgb[iy, ix]                                      # nearest solid colour for each pixel
    denom = np.maximum(255.0 - F, 1.0)
    a = np.clip(((255.0 - rgb) / denom).max(axis=2), 0, 1)
    a[core] = 1.0
    a[bg & ~ndi.binary_dilation(~bg, iterations=2)] = 0.0   # flat background: fully clear
    a[bg & (mn > 247)] = 0.0
    a[a < 0.02] = 0.0
    col = np.where(a[..., None] > 0, (rgb - (1 - a[..., None]) * 255.0) / np.maximum(a[..., None], 1e-3), 0)
    col = np.where(core[..., None], rgb, np.clip(col, 0, 255))
    # keep the hue of the nearest solid pixel on very faint edge pixels (avoids grey fringes)
    faint = (a > 0) & (a < 0.5) & ~core
    col[faint] = F[faint]
    return np.dstack([col, a * 255.0])


def crop(arr, pad_frac, square):
    a = arr[..., 3]
    ys, xs = np.where(a > 8)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    h, w = y1 - y0, x1 - x0
    side = max(h, w) if square else None
    pad = int(round((side or max(h, w)) * pad_frac))
    if square:
        S = side + 2 * pad
        canvas = np.zeros((S, S, 4))
        oy, ox = (S - h) // 2, (S - w) // 2
    else:
        canvas = np.zeros((h + 2 * pad, w + 2 * pad, 4))
        oy, ox = pad, pad
    canvas[oy:oy + h, ox:ox + w] = arr[y0:y1, x0:x1]
    return Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8), 'RGBA')


def resize(img, s):
    # resample in premultiplied space so transparent edges don't pick up dark halos
    pm = img.convert('RGBa').resize((s, s), Image.LANCZOS)
    return pm.convert('RGBA')


if __name__ == '__main__':
    icon = crop(knock_out_white(SRC_ICON, 'icon'), 0.06, True)
    icon = resize(icon, 1024)
    os.makedirs(os.path.join(out, 'icons'), exist_ok=True)
    icon.save(os.path.join(out, 'icon.png'))
    imgs = {s: (icon if s == 1024 else resize(icon, s)) for s in (16, 24, 32, 48, 64, 128, 256, 512, 1024)}
    for s, im in imgs.items():
        im.save(os.path.join(out, 'icons', f'{s}x{s}.png'))
    ico_sizes = [16, 24, 32, 48, 64, 128, 256]
    imgs[256].save(os.path.join(out, 'icon.ico'), sizes=[(s, s) for s in ico_sizes],
                   append_images=[imgs[s] for s in ico_sizes if s != 256])
    icon.save(os.path.join(out, 'icon.icns'))
    imgs[256].save(os.path.join(root, 'pages', 'icon.png'))
    imgs[64].save(os.path.join(root, 'ui', 'icon.png'))

    word = crop(knock_out_white(SRC_WORD, 'all'), 0.02, False)
    tw = 900
    word = word.convert('RGBa').resize((tw, round(word.height * tw / word.width)), Image.LANCZOS).convert('RGBA')
    word.save(os.path.join(root, 'pages', 'wordmark.png'))
    # light version: dark, unsaturated pixels (the text) become near-white; the coloured dots stay
    w = np.asarray(word).astype(np.float64)
    rgb = w[..., :3]
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    text = (sat < 40) & (rgb.max(axis=2) < 140)
    light = w.copy()
    light[text, :3] = [241, 243, 244]
    Image.fromarray(light.astype(np.uint8), 'RGBA').save(os.path.join(root, 'pages', 'wordmark-light.png'))
    print('icons and wordmarks written')
