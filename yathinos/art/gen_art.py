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

# Wallpaper set: id -> (light palette, dark palette). Each becomes wall-<id>-light.jpg / -dark.jpg.
WALLS = {
    "lilac": (LIGHT, DARK),
    "ocean": (dict(bg=(240, 247, 253), blobs=[(150, 200, 255), (120, 220, 230), (190, 180, 255), (160, 235, 255), (200, 230, 250)]),
              dict(bg=(10, 20, 34), blobs=[(20, 70, 140), (10, 100, 120), (60, 50, 140), (20, 90, 150), (30, 60, 100)])),
    "forest": (dict(bg=(243, 250, 244), blobs=[(170, 225, 180), (200, 235, 160), (140, 210, 200), (230, 240, 180), (180, 220, 200)]),
               dict(bg=(12, 24, 18), blobs=[(30, 90, 60), (60, 100, 40), (20, 80, 80), (80, 90, 40), (40, 70, 60)])),
    "sunset": (dict(bg=(255, 246, 240), blobs=[(255, 190, 150), (255, 160, 170), (255, 220, 150), (220, 170, 255), (255, 200, 190)]),
               dict(bg=(30, 16, 20), blobs=[(140, 60, 40), (130, 40, 70), (150, 100, 30), (90, 40, 120), (110, 50, 50)])),
    "rose": (dict(bg=(253, 243, 247), blobs=[(255, 180, 210), (240, 190, 255), (255, 205, 200), (250, 170, 190), (230, 200, 240)]),
             dict(bg=(28, 14, 22), blobs=[(130, 40, 80), (100, 50, 130), (140, 60, 70), (120, 30, 60), (90, 50, 100)])),
    "mint": (dict(bg=(240, 252, 249), blobs=[(160, 240, 215), (170, 225, 255), (200, 250, 200), (150, 230, 230), (220, 245, 220)]),
             dict(bg=(10, 26, 24), blobs=[(20, 110, 90), (20, 80, 120), (40, 110, 60), (20, 100, 100), (40, 80, 70)])),
    "sand": (dict(bg=(252, 248, 240), blobs=[(250, 220, 170), (240, 200, 160), (255, 235, 190), (220, 210, 180), (250, 210, 190)]),
             dict(bg=(28, 24, 16), blobs=[(120, 90, 40), (110, 70, 40), (140, 110, 50), (90, 80, 50), (120, 80, 60)])),
    "graphite": (dict(bg=(244, 245, 247), blobs=[(200, 205, 215), (180, 190, 205), (215, 210, 220), (190, 200, 200), (225, 225, 230)]),
                 dict(bg=(16, 17, 20), blobs=[(55, 60, 72), (45, 52, 65), (70, 66, 80), (50, 60, 60), (40, 42, 50)])),
}


def wallpapers(out, w=3840, h=2160):
    """All wallpapers (JPEG, light + dark) and 240x135 picker thumbnails (light/dark split)."""
    for i, (wid, (lp, dp)) in enumerate(WALLS.items()):
        seed = 11 if wid == "lilac" else 20 + i
        blobs(w, h, lp, seed=seed).save(os.path.join(out, "wall-%s-light.jpg" % wid), quality=92)
        blobs(w, h, dp, seed=seed).save(os.path.join(out, "wall-%s-dark.jpg" % wid), quality=92)
        tl = blobs(480, 270, lp, seed=seed).resize((240, 135), Image.LANCZOS)
        td = blobs(480, 270, dp, seed=seed).resize((240, 135), Image.LANCZOS)
        mask = Image.new("L", (240, 135), 0)
        ImageDraw.Draw(mask).polygon([(150, 0), (240, 0), (240, 135), (90, 135)], fill=255)
        tl.paste(td, (0, 0), mask)
        tl.save(os.path.join(out, "thumb-%s.png" % wid))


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
        wallpapers(out, 1280, 720)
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
