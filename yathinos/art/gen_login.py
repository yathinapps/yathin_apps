#!/usr/bin/env python3
"""Sign-in and lock screen art for Yathin OS (Pillow only).

Dark navy with slow, soft cyan, amber and coral ribbons (the colours of the ribbon logo).

usage: gen_login.py [OUTDIR]   (default: config/includes.chroot/usr/share/yathinos/login)
  login-bg.jpg     2560x1440 background for the GDM greeter and the lock screen
  login-logo.png   ribbon mark + "Yathin OS" wordmark on transparent (greeter logo, lock screen)
"""
import glob
import math
import os
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import brand_logo  # noqa: E402

NAVY = (11, 18, 48)          # #0b1230
NAVY_DEEP = (6, 9, 26)
CYAN = (0, 210, 255)
AMBER = (255, 174, 0)
CORAL = (255, 95, 60)
OUT = os.path.join(HERE, "..", "config", "includes.chroot", "usr", "share", "yathinos", "login")


def font(size, bold=True):
    w = "Bold" if bold else "Medium"
    for p in ("/usr/share/fonts/truetype/roboto/unhinted/RobotoTTF/Roboto-%s.ttf",
              "/usr/share/fonts/**/Roboto-%s.ttf"):
        hits = glob.glob(p % w, recursive=True)
        if hits:
            return ImageFont.truetype(hits[0], size)
    return ImageFont.load_default()


def ribbon(w, h, color, y0, amp, phase, thick, alpha, blur):
    """One soft ribbon: a wavy band across the screen, widening to the right like the logo."""
    layer = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(layer)
    top, bot = [], []
    n = 160
    for i in range(n + 1):
        t = i / n
        x = -0.05 * w + t * 1.1 * w
        yc = y0 * h + amp * h * math.sin(phase + t * math.pi * 1.25)
        half = thick * h * (0.35 + 0.65 * t) / 2
        top.append((x, yc - half))
        bot.append((x, yc + half))
    d.polygon(top + bot[::-1], fill=int(255 * alpha))
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    col = Image.new("RGB", (w, h), color)
    return col, layer


def background(w=2560, h=1440):
    # navy with a gentle vertical gradient and a soft centre glow
    base = Image.new("RGB", (w, h), NAVY)
    grad = Image.linear_gradient("L").resize((w, h))
    base = Image.composite(Image.new("RGB", (w, h), NAVY_DEEP), base, grad)
    glow = Image.new("L", (w, h), 0)
    ImageDraw.Draw(glow).ellipse((w * 0.2, h * 0.15, w * 0.8, h * 0.85), fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(h * 0.18))
    base = Image.composite(Image.new("RGB", (w, h), (24, 32, 80)), base, glow)
    s = h / 1440
    for color, y0, amp, ph, thick, alpha, blur in (
            (CYAN, 0.30, 0.10, 0.4, 0.13, 0.48, 38 * s),
            (AMBER, 0.52, 0.06, 1.6, 0.10, 0.40, 30 * s),
            (CORAL, 0.72, 0.09, 2.6, 0.12, 0.46, 40 * s),
            (CYAN, 0.18, 0.05, 3.1, 0.05, 0.16, 70 * s),
            (CORAL, 0.86, 0.04, 0.9, 0.06, 0.14, 70 * s)):
        col, mask = ribbon(w, h, color, y0, amp, ph, thick, alpha, blur)
        base = Image.composite(col, base, mask)
    # darken the middle so the user list and password field stay readable
    v = Image.new("L", (w, h), 0)
    ImageDraw.Draw(v).ellipse((w * 0.3, h * 0.2, w * 0.7, h * 0.85), fill=110)
    v = v.filter(ImageFilter.GaussianBlur(h * 0.12))
    base = Image.composite(Image.new("RGB", (w, h), NAVY_DEEP), base, v)
    # a little noise against banding
    noise = Image.effect_noise((w, h), 5)
    up = noise.point(lambda v: max(0, v - 128)).convert("RGB")
    down = noise.point(lambda v: max(0, 128 - v)).convert("RGB")
    base = ImageChops.subtract(ImageChops.add(base, up), down)
    return base


def logo(height=64):
    m = brand_logo.mark(int(height * 1.55))
    f = font(int(height * 0.58))
    tw = int(ImageDraw.Draw(Image.new("RGBA", (1, 1))).textlength("Yathin OS", font=f))
    im = Image.new("RGBA", (m.width + int(height * 0.25) + tw + 4, height), (0, 0, 0, 0))
    im.alpha_composite(m, (0, (height - m.height) // 2))
    d = ImageDraw.Draw(im)
    bb = d.textbbox((0, 0), "Yathin OS", font=f)
    d.text((m.width + int(height * 0.25), (height - (bb[3] - bb[1])) // 2 - bb[1]), "Yathin OS", font=f,
           fill=(255, 255, 255))
    return im


def main(out=OUT):
    os.makedirs(out, exist_ok=True)
    background().save(os.path.join(out, "login-bg.jpg"), quality=88, optimize=True, progressive=True)
    logo(64).save(os.path.join(out, "login-logo.png"), optimize=True)
    print("wrote", out)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else OUT)
