#!/usr/bin/env python3
"""Generates all Yathin OS artwork (Material You style) with Pillow.

usage: gen_art.py OUTDIR                -> wallpapers, GRUB / isolinux / Plymouth / Calamares / GDM art
       gen_art.py OUTDIR --walls-only   -> only the wallpapers + thumbnails, small (for tests)
"""
import glob
import math
import os
import random
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

LIGHT = dict(bg=(248, 245, 253), blobs=[(196, 170, 255), (255, 196, 214), (160, 212, 255), (255, 214, 160), (182, 232, 202)])
DARK = dict(bg=(20, 18, 30), blobs=[(79, 55, 139), (125, 82, 96), (38, 84, 130), (110, 80, 40), (40, 100, 80)])
ACCENT = (103, 80, 164)       # Material You primary (#6750A4)

LIB = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "config", "includes.chroot", "usr", "lib",
                   "yathinos")


def wallpapers(out, w=2560, h=1440):
    """The 20 live wallpapers' static PNGs (frame t=0): live-<id>-light.png / live-<id>-dark.png.
    GNOME shows these (and they are the fallback when the animation can't run)."""
    sys.path.insert(0, LIB)
    import wallanim
    for d in wallanim.DESIGNS:
        for dark in (False, True):
            wallanim.render_png(d[0], dark, os.path.join(out, wallanim.png_name(d[0], dark)), w, h)


def font(size, bold=False):
    pats = ["/usr/share/fonts/truetype/roboto/unhinted/RobotoTTF/Roboto-%s.ttf",
            "/usr/share/fonts/truetype/roboto/hinted/Roboto-%s.ttf",
            "/usr/share/fonts/truetype/roboto/*/Roboto-%s.ttf",
            "/usr/share/fonts/**/Roboto-%s.ttf"]
    w = "Bold" if bold else "Medium"
    for p in pats:
        hits = glob.glob(p % w, recursive=True)
        if hits:
            return ImageFont.truetype(hits[0], size)
    for p in glob.glob("/usr/share/fonts/**/DejaVuSans%s.ttf" % ("-Bold" if bold else ""), recursive=True):
        return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def blobs(w, h, pal, seed=7, scale=1.0):
    """Soft gradient blobs: big blurred circles on a calm base, rendered small then upscaled."""
    rnd = random.Random(seed)
    sw, sh = max(64, w // 8), max(36, h // 8)
    img = Image.new("RGB", (sw, sh), pal["bg"])
    layer = Image.new("RGBA", (sw, sh), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    spots = [(0.18, 0.25, 0.42), (0.82, 0.22, 0.38), (0.62, 0.82, 0.46), (0.12, 0.88, 0.30), (0.45, 0.48, 0.25)]
    for (fx, fy, fr), col in zip(spots, pal["blobs"]):
        fx += rnd.uniform(-0.04, 0.04)
        fy += rnd.uniform(-0.04, 0.04)
        r = fr * max(sw, sh) * scale
        cx, cy = fx * sw, fy * sh
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=col + (235,))
    layer = layer.filter(ImageFilter.GaussianBlur(max(sw, sh) * 0.05))
    img.paste(layer, (0, 0), layer)
    img = img.filter(ImageFilter.GaussianBlur(2))
    img = img.resize((w, h), Image.BICUBIC)
    # a touch of grain removes gradient banding
    noise = Image.effect_noise((w, h), 6).convert("RGB")
    return Image.blend(img, noise, 0.018)


def logo_mark(size, fg=(255, 255, 255), bg=ACCENT):
    """Rounded-square 'Y' mark."""
    s = size * 4
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, s - 1, s - 1), radius=int(s * 0.3), fill=bg)
    w = int(s * 0.1)
    c = s / 2
    d.line((s * 0.3, s * 0.27, c, s * 0.52), fill=fg, width=w)
    d.line((s * 0.7, s * 0.27, c, s * 0.52), fill=fg, width=w)
    d.line((c, s * 0.5, c, s * 0.75), fill=fg, width=w)
    for x, y in ((s * 0.3, s * 0.27), (s * 0.7, s * 0.27), (c, s * 0.75)):
        d.ellipse((x - w / 2, y - w / 2, x + w / 2, y + w / 2), fill=fg)
    return im.resize((size, size), Image.LANCZOS)


def centered(d, img_w, y, text, f, fill):
    bb = d.textbbox((0, 0), text, font=f)
    d.text(((img_w - (bb[2] - bb[0])) / 2 - bb[0], y), text, font=f, fill=fill)


def boot_screen(w, h, subtitle=True):
    im = blobs(w, h, DARK, seed=3).convert("RGBA")
    d = ImageDraw.Draw(im)
    m = int(h * 0.16)
    im.alpha_composite(logo_mark(m), ((w - m) // 2, int(h * 0.12)))
    centered(d, w, int(h * 0.12) + m + int(h * 0.03), "Yathin OS", font(int(h * 0.075), True), (255, 255, 255))
    if subtitle:
        centered(d, w, int(h * 0.12) + m + int(h * 0.13), "by Yathin Looops", font(int(h * 0.03)), (210, 200, 235))
    return im.convert("RGB")


def main(out, walls_only=False):
    os.makedirs(out, exist_ok=True)
    if walls_only:
        wallpapers(out, 640, 360)
        return
    wallpapers(out)
    # GDM login screen logo: mark + wordmark on transparent (the greeter background is dark)
    gl = Image.new("RGBA", (300, 64), (0, 0, 0, 0))
    gl.alpha_composite(logo_mark(56), (0, 4))
    ImageDraw.Draw(gl).text((70, 8), "Yathin OS", font=font(38, True), fill=(255, 255, 255))
    gl.save(os.path.join(out, "gdm-logo.png"))
    boot_screen(800, 600).save(os.path.join(out, "grub-live-splash.png"))          # live ISO GRUB (800x600)
    boot_screen(640, 480).save(os.path.join(out, "isolinux-splash.png"))          # BIOS boot menu
    boot_screen(1920, 1080).save(os.path.join(out, "grub-background.png"))        # installed system GRUB
    # Plymouth: transparent logo + wordmark, and a dot for the progress animation
    pl = Image.new("RGBA", (520, 300), (0, 0, 0, 0))
    pl.alpha_composite(logo_mark(150), (185, 0))
    d = ImageDraw.Draw(pl)
    centered(d, 520, 175, "Yathin OS", font(72, True), (255, 255, 255))
    pl.save(os.path.join(out, "plymouth-logo.png"))
    dot = Image.new("RGBA", (24, 24), (0, 0, 0, 0))
    ImageDraw.Draw(dot).ellipse((2, 2, 21, 21), fill=(208, 188, 255, 255))
    dot.save(os.path.join(out, "plymouth-dot.png"))
    # Calamares + icon
    logo_mark(256).save(os.path.join(out, "yathin-os.png"))
    logo_mark(128).save(os.path.join(out, "calamares-logo.png"))
    wel = blobs(800, 360, LIGHT, seed=5).convert("RGBA")
    wel.alpha_composite(logo_mark(120), (340, 50))
    d = ImageDraw.Draw(wel)
    centered(d, 800, 190, "Welcome to Yathin OS", font(44, True), (40, 30, 70))
    centered(d, 800, 250, "Android-style Linux for laptops · by Yathin Looops", font(22), (80, 70, 110))
    wel.convert("RGB").save(os.path.join(out, "calamares-welcome.png"))
    sl = blobs(800, 440, LIGHT, seed=9).convert("RGBA")
    d = ImageDraw.Draw(sl)
    centered(d, 800, 120, "Installing Yathin OS…", font(42, True), (40, 30, 70))
    for i, t in enumerate(["Yathin AI built in", "Magic Cursor: box anything, get an answer",
                           "Face Cursor: move the pointer with your head"]):
        centered(d, 800, 200 + i * 44, t, font(24), (70, 60, 100))
    sl.convert("RGB").save(os.path.join(out, "calamares-slide1.png"))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("-") else "out",
         "--walls-only" in sys.argv)
