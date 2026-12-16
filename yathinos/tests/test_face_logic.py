#!/usr/bin/env python3
"""Unit tests for Face Cursor mapping / smoothing / click logic using synthetic landmarks."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "config", "includes.chroot",
                                "usr", "lib", "yathinos"))
import face_logic as fl  # noqa: E402


class P:
    def __init__(self, x, y):
        self.x, self.y = x, y


def face(nose=(0.5, 0.5), mouth_open=0.05, eyes_open=0.3):
    """468 landmarks, all at the nose, with mouth and eye points placed to give the asked ratios."""
    lm = [P(*nose) for _ in range(478)]
    cx, cy = nose
    w = 0.10                                     # mouth width
    lm[fl.MOUTH_LEFT], lm[fl.MOUTH_RIGHT] = P(cx - w / 2, cy + 0.08), P(cx + w / 2, cy + 0.08)
    lm[fl.UPPER_LIP] = P(cx, cy + 0.08 - mouth_open * w / 2)
    lm[fl.LOWER_LIP] = P(cx, cy + 0.08 + mouth_open * w / 2)
    for eye, ex in ((fl.LEFT_EYE, cx - 0.06), (fl.RIGHT_EYE, cx + 0.06)):
        ew = 0.04
        p1, p2, p3, p4, p5, p6 = eye
        h = eyes_open * ew / 2
        ey = cy - 0.05
        lm[p1], lm[p4] = P(ex - ew / 2, ey), P(ex + ew / 2, ey)
        lm[p2], lm[p3] = P(ex - ew / 6, ey - h), P(ex + ew / 6, ey - h)
        lm[p6], lm[p5] = P(ex - ew / 6, ey + h), P(ex + ew / 6, ey + h)
    return lm


class Ratios(unittest.TestCase):
    def test_mouth_ratio(self):
        self.assertAlmostEqual(fl.mouth_open_ratio(face(mouth_open=0.5)), 0.5, places=3)
        self.assertAlmostEqual(fl.mouth_open_ratio(face(mouth_open=0.02)), 0.02, places=3)

    def test_eye_ratio(self):
        self.assertAlmostEqual(fl.eyes_ratio(face(eyes_open=0.3)), 0.3, places=3)
        self.assertLess(fl.eyes_ratio(face(eyes_open=0.05)), 0.19)


class Mapping(unittest.TestCase):
    def test_first_frame_is_center(self):
        m = fl.HeadMapper(speed=5, smoothing=0)
        self.assertEqual(m.map(P(0.43, 0.61)), (0.5, 0.5))

    def test_direction_is_mirrored(self):
        m = fl.HeadMapper(speed=5, smoothing=0)
        m.map(P(0.5, 0.5))
        x, y = m.map(P(0.46, 0.5))          # nose moves to image-left = user's right
        self.assertGreater(x, 0.5)
        x, y = m.map(P(0.5, 0.54))          # nod down
        self.assertGreater(y, 0.5)

    def test_speed_scales_and_clamps(self):
        slow, fast = fl.HeadMapper(speed=2, smoothing=0), fl.HeadMapper(speed=8, smoothing=0)
        for m in (slow, fast):
            m.map(P(0.5, 0.5))
        self.assertLess(slow.map(P(0.47, 0.5))[0], fast.map(P(0.47, 0.5))[0])
        self.assertEqual(fast.map(P(0.1, 0.9)), (1.0, 1.0))
        self.assertEqual(fast.map(P(0.9, 0.1)), (0.0, 0.0))

    def test_speed5_reaches_edge_at_8_percent(self):
        m = fl.HeadMapper(speed=5, smoothing=0)
        m.map(P(0.5, 0.5))
        self.assertAlmostEqual(m.map(P(0.42, 0.5))[0], 1.0, places=6)

    def test_dead_zone(self):
        m = fl.HeadMapper(speed=5, smoothing=0)
        m.map(P(0.5, 0.5))
        self.assertEqual(m.map(P(0.498, 0.502)), (0.5, 0.5))

    def test_recenter(self):
        m = fl.HeadMapper(speed=5, smoothing=0)
        m.map(P(0.5, 0.5))
        m.recenter()
        self.assertEqual(m.map(P(0.3, 0.3)), (0.5, 0.5))


class Smoothing(unittest.TestCase):
    def test_converges_without_overshoot(self):
        s = fl.Smoother(0.6)
        s(0.5, 0.5)
        xs = [s(0.6, 0.5)[0] for _ in range(30)]
        self.assertTrue(all(b >= a for a, b in zip(xs, xs[1:])))
        self.assertLessEqual(max(xs), 0.6 + 1e-9)
        self.assertAlmostEqual(xs[-1], 0.6, places=4)

    def test_reduces_jitter(self):
        import random
        rnd = random.Random(1)
        raw = [0.5 + rnd.uniform(-0.01, 0.01) for _ in range(200)]
        s = fl.Smoother(0.8)
        sm = [s(v, 0.5)[0] for v in raw]

        def var(a):
            mu = sum(a) / len(a)
            return sum((v - mu) ** 2 for v in a) / len(a)
        self.assertLess(var(sm[20:]), var(raw[20:]) / 4)

    def test_big_jump_catches_up_faster(self):
        a, b = fl.Smoother(0.8), fl.Smoother(0.8)
        a(0.5, 0.5)
        b(0.5, 0.5)
        small = a(0.6, 0.5)[0] - 0.5        # 0.1 move
        big = b(0.9, 0.5)[0] - 0.5          # 0.4 move (> 0.15 threshold)
        self.assertGreater(big / 0.4, small / 0.1)


class Clicks(unittest.TestCase):
    def test_mouth_click_once_until_closed(self):
        c = fl.ClickDetector("mouth", mouth_threshold=0.35, refractory=0.0)
        self.assertIsNone(c.update(face(mouth_open=0.05), 0.0))
        self.assertEqual(c.update(face(mouth_open=0.5), 0.1), "left")
        self.assertIsNone(c.update(face(mouth_open=0.5), 0.2))   # still open: no repeat
        self.assertIsNone(c.update(face(mouth_open=0.05), 0.3))  # closes, re-arms
        self.assertEqual(c.update(face(mouth_open=0.5), 0.4), "left")

    def test_refractory(self):
        c = fl.ClickDetector("mouth", refractory=0.7)
        c.update(face(mouth_open=0.5), 1.0)
        c.update(face(mouth_open=0.05), 1.1)
        self.assertIsNone(c.update(face(mouth_open=0.5), 1.3))

    def test_natural_blink_does_not_click(self):
        c = fl.ClickDetector("blink", blink_seconds=0.4)
        t = 0.0
        for closed in [0, 1, 1, 1, 0, 0]:      # ~0.1 s blink at 30 fps
            r = c.update(face(eyes_open=0.05 if closed else 0.3), t)
            self.assertIsNone(r)
            t += 1 / 30

    def test_long_blink_clicks_once(self):
        c = fl.ClickDetector("blink", blink_seconds=0.4)
        clicks = []
        t = 0.0
        for _ in range(30):                     # 1 s with eyes closed
            clicks.append(c.update(face(eyes_open=0.05), t))
            t += 1 / 30
        self.assertEqual([x for x in clicks if x], ["left"])

    def test_mode_none(self):
        c = fl.ClickDetector("none")
        self.assertIsNone(c.update(face(mouth_open=0.9, eyes_open=0.01), 5))


class Output(unittest.TestCase):
    def test_to_abs(self):
        self.assertEqual(fl.to_abs((0, 0)), (0, 0))
        self.assertEqual(fl.to_abs((1, 1)), (32767, 32767))
        self.assertEqual(fl.to_abs((0.5, 0.25)), (16384, 8192))

    def test_relative_carry_no_drift(self):
        r = fl.RelativeEmitter(1000, 1000)
        r.step((0.5, 0.5))
        tot = [0, 0]
        for _ in range(1000):
            dx, dy = r.step((r.last[0] + 0.0003, r.last[1]))
            tot[0] += dx
        self.assertAlmostEqual(tot[0], 300, delta=1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
