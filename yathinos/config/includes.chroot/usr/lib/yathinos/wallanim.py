"""Yathin OS live wallpapers: 10 Material You designs x (light, dark) = 20 wallpapers.

Each wallpaper is a parameter set for a procedural cairo animation. The same code renders
  - the static PNG (gen_art.py, frame t=0, full size) used by GNOME and as the fallback,
  - the live animation (yathin-live-wallpaper, small internal size scaled up),
  - the animated thumbnails in Yathin Settings > Personalize.
Only needs pycairo. Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import math
import random

import cairo

TAU = math.pi * 2


def _hex(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


# id -> (name, style, light palette, dark palette); palette = (bg top, bg bottom, [colours])
DESIGNS = [
    # the default: the Yathin OS logo's cyan, amber and coral ribbons on navy
    ("yathin", "Yathin", "brand",
     ("#f5f7fd", "#e8ecf8", ["#00b4e6", "#f5a300", "#f4552f", "#2a2275"]),
     ("#0a0c26", "#120f38", ["#03d1ff", "#ffae00", "#ff5d39", "#2b2480"])),
    ("lilac", "Lilac", "blobs",
     ("#f8f5fd", "#f3eefc", ["#c4aaff", "#ffc4d6", "#a0d4ff", "#ffd6a0", "#b6e8ca"]),
     ("#14121e", "#1b1730", ["#4f378b", "#7d5260", "#265482", "#6e5028", "#28644f"])),
    ("ocean", "Ocean", "waves",
     ("#eef6ff", "#d9ecff", ["#9cc9ff", "#7fd3e6", "#b9b4ff", "#5fa8f0", "#c8e6ff"]),
     ("#07111f", "#0b1c33", ["#1d4f8f", "#0f6f80", "#3c3a8c", "#12589a", "#1b3b66"])),
    ("aurora", "Aurora", "aurora",
     ("#f2f7ff", "#e8f4f2", ["#8fe3c8", "#a5b8ff", "#f5b8e6", "#7fd6f0"]),
     ("#050b16", "#0c1426", ["#2fd6a0", "#5b7cff", "#c45bd6", "#20b8d6"])),
    ("glow", "Glow", "bokeh",
     ("#fff7f2", "#fdeef4", ["#ffb38a", "#ff9fbf", "#ffd27a", "#c9a6ff", "#9fd8ff"]),
     ("#140d14", "#1d1220", ["#ff8a5b", "#ff5b9a", "#ffc24d", "#9a6bff", "#4db8ff"])),
    ("shapes", "Shapes", "geometric",
     ("#f6f4ef", "#efece4", ["#e8a87c", "#85c7c2", "#c38d9e", "#41b3a3", "#e27d60"]),
     ("#121416", "#191c20", ["#b5683f", "#2f8f88", "#8f4f66", "#1f7a70", "#a84d33"])),
    ("silk", "Silk", "mesh",
     ("#fbf4ff", "#f1f7ff", ["#e3c6ff", "#c6e2ff", "#ffd9e8", "#d6f5e8", "#fff0c9"]),
     ("#120f1c", "#0e1522", ["#5a3d8a", "#2c5a8a", "#8a3d62", "#2f7a5f", "#8a6a2c"])),
    ("ripple", "Ripple", "ripples",
     ("#f0fbf8", "#e6f6f8", ["#7fd8c4", "#8cc8f0", "#b4e6a0", "#5cc0b0"]),
     ("#061614", "#0a1c20", ["#1fa088", "#2a7fb8", "#4f9a3a", "#16806f"])),
    ("dunes", "Dunes", "dunes",
     ("#fff8ee", "#fbe9d6", ["#f6d3a8", "#eebc8a", "#e3a274", "#d48a62", "#c27556"]),
     ("#16110c", "#20160f", ["#6b4a2c", "#7d5532", "#8f5f37", "#a0683c", "#b27442"])),
    ("bloom", "Bloom", "bloom",
     ("#fdf6f9", "#f6eef9", ["#f4b6cf", "#d9b8f2", "#ffcfb8", "#f7e0a8"]),
     ("#170f15", "#1a1220", ["#a8466f", "#7a4fb0", "#b8603e", "#a8862c"])),
    ("ribbons", "Ribbons", "ribbons",
     ("#f3f6fb", "#eef0f8", ["#8aa8ff", "#ff9ec7", "#9be3d0", "#ffcf8a", "#b9a0ff"]),
     ("#0d0f18", "#141626", ["#3e5fd6", "#c2457f", "#2d9c86", "#c98a2e", "#6d4fd6"])),
]
BY_ID = {d[0]: d for d in DESIGNS}
SOFT = {"blobs", "mesh", "bokeh", "aurora"}     # soft gradients: fine at a smaller internal size


def internal_width(style):
    """Internal render width for the live wallpaper (scaled up on screen). Keeps CPU low."""
    return 240 if style in SOFT else 280 if style == "ripples" else 360
DEFAULT = "yathin"


def design_name(did):
    return BY_ID.get(did, BY_ID[DEFAULT])[1]


class Scene:
    """Precomputed random parameters for one wallpaper (stable between frames)."""

    def __init__(self, did, dark):
        d = BY_ID.get(did, BY_ID[DEFAULT])
        self.id, self.name, self.style = d[0], d[1], d[2]
        pal = d[4] if dark else d[3]
        self.dark = dark
        self.top, self.bottom = _hex(pal[0]), _hex(pal[1])
        self.cols = [_hex(c) for c in pal[2]]
        rnd = random.Random(sum(map(ord, did)) * 7 + 3)
        self.p = [[rnd.random() for _ in range(8)] for _ in range(48)]

    # ------------------------------------------------------------------ helpers
    def col(self, i):
        return self.cols[i % len(self.cols)]

    def bg(self, cr, w, h):
        g = cairo.LinearGradient(0, 0, w * 0.3, h)
        g.add_color_stop_rgb(0, *self.top)
        g.add_color_stop_rgb(1, *self.bottom)
        cr.set_source(g)
        cr.paint()

    def soft(self, cr, x, y, r, c, a):
        g = cairo.RadialGradient(x, y, 0, x, y, r)
        g.add_color_stop_rgba(0, c[0], c[1], c[2], a)
        g.add_color_stop_rgba(0.55, c[0], c[1], c[2], a * 0.55)
        g.add_color_stop_rgba(1, c[0], c[1], c[2], 0)
        cr.set_source(g)
        cr.arc(x, y, r, 0, TAU)
        cr.fill()

    # ------------------------------------------------------------------ render
    def render(self, cr, w, h, t):
        """Draws one frame of size w x h at time t (seconds)."""
        cr.save()
        self.bg(cr, w, h)
        getattr(self, "_" + self.style)(cr, w, h, t)
        cr.restore()

    def _blobs(self, cr, w, h, t):
        m = max(w, h)
        for i in range(6):
            p = self.p[i]
            x = (0.1 + 0.8 * p[0] + 0.12 * math.sin(t * (0.05 + 0.04 * p[2]) + p[3] * TAU)) * w
            y = (0.1 + 0.8 * p[1] + 0.12 * math.cos(t * (0.04 + 0.04 * p[4]) + p[5] * TAU)) * h
            r = (0.32 + 0.22 * p[6]) * m * (1 + 0.06 * math.sin(t * 0.11 + p[7] * TAU))
            self.soft(cr, x, y, r, self.col(i), 0.85 if not self.dark else 0.75)

    def _waves(self, cr, w, h, t):
        n = 5
        for i in range(n):
            p = self.p[i]
            base = h * (0.38 + 0.13 * i)
            amp = h * (0.05 + 0.04 * p[0])
            k = TAU * (0.7 + 0.8 * p[1]) / w
            s = 0.18 + 0.12 * p[2]
            cr.move_to(0, h)
            steps = 40
            for j in range(steps + 1):
                x = w * j / steps
                y = base + amp * math.sin(x * k + t * s + p[3] * TAU) + amp * 0.45 * math.sin(x * k * 2.3 - t * s * 1.3)
                cr.line_to(x, y)
            cr.line_to(w, h)
            cr.close_path()
            c = self.col(i)
            g = cairo.LinearGradient(0, base - amp, 0, h)
            g.add_color_stop_rgba(0, c[0], c[1], c[2], 0.55)
            g.add_color_stop_rgba(1, c[0], c[1], c[2], 0.85)
            cr.set_source(g)
            cr.fill()

    def _aurora(self, cr, w, h, t):
        for i in range(4):
            p = self.p[i]
            c = self.col(i)
            y0 = h * (0.2 + 0.15 * i)
            thick = h * (0.18 + 0.1 * p[0])
            steps = 36
            top, bot = [], []
            for j in range(steps + 1):
                x = w * j / steps
                ph = x / w * TAU * (1 + p[1]) + t * (0.12 + 0.1 * p[2]) + p[3] * TAU
                y = y0 + h * 0.08 * math.sin(ph) + h * 0.03 * math.sin(ph * 2.7 - t * 0.3)
                th = thick * (0.6 + 0.4 * math.sin(ph * 0.7 + t * 0.2))
                top.append((x, y - th))
                bot.append((x, y + th * 0.3))
            cr.move_to(*top[0])
            for pt in top[1:]:
                cr.line_to(*pt)
            for pt in reversed(bot):
                cr.line_to(*pt)
            cr.close_path()
            g = cairo.LinearGradient(0, y0 - thick, 0, y0 + thick * 0.3)
            a = 0.75 if self.dark else 0.6
            g.add_color_stop_rgba(0, c[0], c[1], c[2], 0)
            g.add_color_stop_rgba(0.7, c[0], c[1], c[2], a)
            g.add_color_stop_rgba(1, c[0], c[1], c[2], 0)
            cr.set_source(g)
            cr.fill()
        self.soft(cr, w * 0.8, h * 1.05, max(w, h) * 0.5, self.col(1), 0.35)

    def _bokeh(self, cr, w, h, t):
        m = max(w, h)
        self.soft(cr, w * 0.3, h * 0.4, m * 0.6, self.col(0), 0.35)
        self.soft(cr, w * 0.8, h * 0.7, m * 0.5, self.col(3), 0.3)
        for i in range(34):
            p = self.p[i]
            y = ((p[1] - t * (0.004 + 0.006 * p[2])) % 1.2 - 0.1) * h
            x = (p[0] + 0.03 * math.sin(t * 0.2 + p[3] * TAU)) * w
            r = m * (0.015 + 0.05 * p[4] ** 2)
            a = (0.25 + 0.45 * p[5]) * (0.55 + 0.45 * math.sin(t * (0.5 + p[6]) + p[7] * TAU))
            self.soft(cr, x, y, r, self.col(i), max(0.0, a))

    def _geometric(self, cr, w, h, t):
        m = max(w, h)
        for i in range(9):
            p = self.p[i]
            cx = (0.05 + 0.9 * p[0]) * w + 0.03 * w * math.sin(t * 0.07 + p[1] * TAU)
            cy = (0.05 + 0.9 * p[2]) * h + 0.03 * h * math.cos(t * 0.06 + p[3] * TAU)
            size = m * (0.12 + 0.2 * p[4])
            ang = p[5] * TAU + t * (0.03 + 0.04 * p[6]) * (1 if i % 2 else -1)
            c = self.col(i)
            cr.save()
            cr.translate(cx, cy)
            cr.rotate(ang)
            kind = i % 3
            if kind == 0:
                for k in range(3):
                    a = k * TAU / 3
                    (cr.move_to if k == 0 else cr.line_to)(size * math.cos(a), size * math.sin(a))
                cr.close_path()
            elif kind == 1:
                s = size * 0.8
                r = s * 0.25
                cr.new_sub_path()
                cr.arc(s - r, -s + r, r, -math.pi / 2, 0)
                cr.arc(s - r, s - r, r, 0, math.pi / 2)
                cr.arc(-s + r, s - r, r, math.pi / 2, math.pi)
                cr.arc(-s + r, -s + r, r, math.pi, 1.5 * math.pi)
                cr.close_path()
            else:
                cr.arc(0, 0, size * 0.75, 0, TAU)
            cr.set_source_rgba(c[0], c[1], c[2], 0.55 if not self.dark else 0.6)
            cr.fill()
            cr.restore()

    def _mesh(self, cr, w, h, t):
        n = len(self.cols)

        def cc(i, phase):
            a = self.col(i)
            b = self.col(i + 1)
            f = 0.5 + 0.5 * math.sin(t * 0.09 + phase)
            return tuple(a[k] * (1 - f) + b[k] * f for k in range(3))
        if not hasattr(cairo, "MeshPattern"):        # very old cairo bindings: soft blobs instead
            return self._blobs(cr, w, h, t)
        mp = cairo.MeshPattern()
        dx, dy = w * 0.18 * math.sin(t * 0.07), h * 0.18 * math.cos(t * 0.05)
        mp.begin_patch()
        mp.move_to(-w * 0.1, -h * 0.1)
        mp.curve_to(w * 0.3 + dx, -h * 0.2, w * 0.7 - dx, h * 0.1, w * 1.1, -h * 0.1)
        mp.curve_to(w * 0.9, h * 0.3 + dy, w * 1.2, h * 0.7 - dy, w * 1.1, h * 1.1)
        mp.curve_to(w * 0.7 + dx, h * 0.9, w * 0.3 - dx, h * 1.2, -w * 0.1, h * 1.1)
        mp.curve_to(-w * 0.2, h * 0.7 + dy, w * 0.1, h * 0.3 - dy, -w * 0.1, -h * 0.1)
        for k in range(4):
            mp.set_corner_color_rgb(k, *cc(k % n, k * 1.7))
        mp.end_patch()
        cr.set_source(mp)
        cr.paint()
        self.soft(cr, w * (0.5 + 0.25 * math.sin(t * 0.05)), h * (0.5 + 0.2 * math.cos(t * 0.04)),
                  max(w, h) * 0.35, self.col(4), 0.35)

    def _ripples(self, cr, w, h, t):
        m = max(w, h)
        centers = [(0.22, 0.3), (0.8, 0.75)]
        for ci, (fx, fy) in enumerate(centers):
            x, y = fx * w, fy * h
            self.soft(cr, x, y, m * 0.35, self.col(ci), 0.45)
            for k in range(6):
                ph = (t * 0.035 + k / 6.0 + ci * 0.37) % 1.0
                r = m * (0.05 + 0.75 * ph)
                a = (1 - ph) ** 1.6 * (0.55 if self.dark else 0.45)
                c = self.col(ci + k)
                cr.set_source_rgba(c[0], c[1], c[2], a)
                cr.set_line_width(m * (0.012 + 0.03 * (1 - ph)))
                cr.arc(x, y, r, 0, TAU)
                cr.stroke()

    def _dunes(self, cr, w, h, t):
        self.soft(cr, w * 0.75, h * 0.22, max(w, h) * 0.22, self.col(0), 0.9)
        for i in range(5):
            p = self.p[i]
            base = h * (0.42 + 0.12 * i)
            amp = h * (0.08 + 0.05 * p[0])
            shift = t * (0.004 + 0.004 * i) * w
            cr.move_to(0, h)
            steps = 32
            for j in range(steps + 1):
                x = w * j / steps
                u = (x + shift) / w * TAU * (0.6 + 0.4 * p[1]) + p[2] * TAU
                cr.line_to(x, base - amp * (0.6 * math.sin(u) + 0.4 * math.sin(u * 1.9 + 1.3)))
            cr.line_to(w, h)
            cr.close_path()
            c = self.col(i)
            cr.set_source_rgba(c[0], c[1], c[2], 0.92)
            cr.fill()

    def _bloom(self, cr, w, h, t):
        m = max(w, h)
        cx, cy = w * 0.72, h * 0.62
        for i in range(4):
            R = m * (0.55 - 0.11 * i)
            petals = 8 - i % 2 * 2
            rot = t * (0.02 + 0.01 * i) * (1 if i % 2 else -1) + i * 0.4
            c = self.col(i)
            steps = 96
            for j in range(steps + 1):
                th = TAU * j / steps
                r = R * (1 + 0.075 * math.cos(petals * (th + rot)))
                (cr.move_to if j == 0 else cr.line_to)(cx + r * math.cos(th), cy + r * math.sin(th))
            cr.close_path()
            cr.set_source_rgba(c[0], c[1], c[2], 0.65 if not self.dark else 0.7)
            cr.fill()
        self.soft(cr, w * 0.15, h * 0.2, m * 0.3, self.col(3), 0.5)

    def _ribbons(self, cr, w, h, t):
        for i in range(5):
            p = self.p[i]
            c = self.col(i)
            ph = t * (0.05 + 0.04 * p[0]) + p[1] * TAU
            y0 = h * (-0.1 + 0.3 * i)
            amp = h * 0.18
            thick = h * (0.14 + 0.1 * p[2])
            pts = []
            for j in range(4):
                x = w * (-0.1 + 0.4 * j)
                pts.append((x, y0 + x * 0.35 + amp * math.sin(ph + j * 1.4)))
            cr.move_to(*pts[0])
            cr.curve_to(pts[1][0], pts[1][1], pts[2][0], pts[2][1], pts[3][0], pts[3][1])
            cr.line_to(pts[3][0], pts[3][1] + thick)
            cr.curve_to(pts[2][0], pts[2][1] + thick * 1.6, pts[1][0], pts[1][1] + thick * 0.6,
                        pts[0][0], pts[0][1] + thick)
            cr.close_path()
            g = cairo.LinearGradient(0, 0, w, h)
            g.add_color_stop_rgba(0, c[0], c[1], c[2], 0.15)
            g.add_color_stop_rgba(0.5, c[0], c[1], c[2], 0.8)
            g.add_color_stop_rgba(1, c[0], c[1], c[2], 0.2)
            cr.set_source(g)
            cr.fill()


    def _brand(self, cr, w, h, t):
        """Three ribbons (cyan, amber, coral) leave a navy bar on the left and fan out to the right,
        drifting slowly like the Yathin OS logo breathing. 3 ribbons x 2 passes x 25 points per frame."""
        n = 24
        yc = h * 0.56
        bar_end = w * 0.22
        # soft glow behind the fan
        self.soft(cr, w * 0.58, yc, max(w, h) * 0.55, self.col(0), 0.10 if self.dark else 0.07)
        self.soft(cr, w * 0.75, h * 0.85, max(w, h) * 0.45, self.col(2), 0.08 if self.dark else 0.06)
        bh = h * 0.05
        for i, off in ((2, 1.0), (1, 0.08), (0, -1.0)):          # coral, amber, cyan (cyan on top)
            p = self.p[i]
            c = self.col(i)
            ph = p[1] * TAU
            mid, ths = [], []
            for k in range(n + 1):
                u = k / n
                x = bar_end + (w * 1.05 - bar_end) * u
                fan = u * u * (3 - 2 * u)                       # smoothstep: tight at the bar, wide at the right
                drift = math.sin(t * (0.10 + 0.05 * p[0]) + ph + u * 2.2) * h * 0.045 * fan
                drift += math.sin(t * 0.07 + p[2] * TAU + u * 3.1) * h * 0.02 * fan
                mid.append((x, yc + off * fan * h * 0.30 + drift))
                ths.append(bh * 0.5 + h * (0.05 + 0.012 * math.sin(t * 0.13 + ph + u * 4)) * fan)
            for grow, alpha in ((2.4, 0.09 if self.dark else 0.07), (1.0, 0.95 if self.dark else 0.9)):
                cr.move_to(mid[0][0], mid[0][1] - ths[0] / 2)
                for (x, y), th in zip(mid[1:], ths[1:]):
                    cr.line_to(x, y - th * grow / 2)
                for (x, y), th in zip(reversed(mid), reversed(ths)):
                    cr.line_to(x, y + th * grow / 2)
                cr.close_path()
                g = cairo.LinearGradient(bar_end, 0, w, 0)
                g.add_color_stop_rgba(0, c[0], c[1], c[2], alpha * 0.55)
                g.add_color_stop_rgba(0.35, c[0], c[1], c[2], alpha)
                g.add_color_stop_rgba(1, c[0], c[1], c[2], alpha * 0.85)
                cr.set_source(g)
                cr.fill()

        # the navy bar the ribbons split from (drawn over the ribbons' roots)
        nb = self.col(3)
        a_bar = 1.0 if self.dark else 0.85
        g = cairo.LinearGradient(0, 0, bar_end + w * 0.06, 0)
        g.add_color_stop_rgba(0, nb[0], nb[1], nb[2], 0.0)
        g.add_color_stop_rgba(0.3, nb[0], nb[1], nb[2], a_bar)
        g.add_color_stop_rgba(bar_end / (bar_end + w * 0.06), nb[0], nb[1], nb[2], a_bar)
        g.add_color_stop_rgba(1, nb[0], nb[1], nb[2], 0.0)
        cr.set_source(g)
        cr.rectangle(-1, yc - bh / 2, bar_end + w * 0.06, bh)
        cr.fill()


def render_png(did, dark, path, w, h, t=0.0):
    surf = cairo.ImageSurface(cairo.FORMAT_RGB24, w, h)
    Scene(did, dark).render(cairo.Context(surf), w, h, t)
    surf.write_to_png(path)


def png_name(did, dark):
    return "live-%s-%s.png" % (did, "dark" if dark else "light")
