"""Face Cursor math, kept free of camera/GUI code so it can be unit-tested.

Landmarks are MediaPipe Face Mesh points: objects or tuples with normalized x, y
(0..1, image coordinates; x grows to the right of the *image*, which is the
user's left because the webcam is not mirrored).
"""
import math

NOSE_TIP = 1
UPPER_LIP, LOWER_LIP = 13, 14          # inner lips
MOUTH_LEFT, MOUTH_RIGHT = 78, 308      # inner mouth corners
LEFT_EYE = (33, 160, 158, 133, 153, 144)    # p1..p6 for the eye aspect ratio
RIGHT_EYE = (362, 385, 387, 263, 373, 380)


def _xy(p):
    if isinstance(p, (tuple, list)):
        return float(p[0]), float(p[1])
    return float(p.x), float(p.y)


def dist(a, b):
    ax, ay = _xy(a)
    bx, by = _xy(b)
    return math.hypot(ax - bx, ay - by)


def mouth_open_ratio(lm):
    w = dist(lm[MOUTH_LEFT], lm[MOUTH_RIGHT])
    return dist(lm[UPPER_LIP], lm[LOWER_LIP]) / w if w > 1e-6 else 0.0


def eye_aspect_ratio(lm, idx):
    p1, p2, p3, p4, p5, p6 = (lm[i] for i in idx)
    w = dist(p1, p4)
    return (dist(p2, p6) + dist(p3, p5)) / (2.0 * w) if w > 1e-6 else 0.0


def eyes_ratio(lm):
    return (eye_aspect_ratio(lm, LEFT_EYE) + eye_aspect_ratio(lm, RIGHT_EYE)) / 2.0


class Smoother:
    """Exponential smoothing; `amount` 0 = raw, 0.95 = very smooth. Big jumps are
    followed faster so the pointer never lags far behind a deliberate head turn."""

    def __init__(self, amount=0.6):
        self.amount = amount
        self.v = None

    def reset(self):
        self.v = None

    def __call__(self, x, y):
        if self.v is None:
            self.v = (x, y)
            return self.v
        a = max(0.0, min(0.95, self.amount))
        jump = math.hypot(x - self.v[0], y - self.v[1])
        if jump > 0.15:            # far away: catch up quicker
            a *= 0.5
        nx = self.v[0] * a + x * (1 - a)
        ny = self.v[1] * a + y * (1 - a)
        self.v = (nx, ny)
        return self.v


class HeadMapper:
    """Maps the nose tip to a pointer position in 0..1 screen space.

    The first frame (or recenter()) sets the neutral head pose = screen centre.
    speed 1..10: at 5, moving the nose 8% of the camera frame reaches the edge.
    """

    def __init__(self, speed=5.0, smoothing=0.6, dead_zone=0.004, aspect=16 / 9):
        self.speed = speed
        self.dead_zone = dead_zone
        self.aspect = aspect
        self.neutral = None
        self.smooth = Smoother(smoothing)

    def gain(self):
        return max(0.5, min(10.0, self.speed)) * 1.25

    def recenter(self, nose=None):
        self.neutral = _xy(nose) if nose is not None else None
        self.smooth.reset()

    def map(self, nose):
        nx, ny = _xy(nose)
        if self.neutral is None:
            self.neutral = (nx, ny)
        dx = self.neutral[0] - nx            # mirror: head right -> pointer right
        dy = ny - self.neutral[1]
        if abs(dx) < self.dead_zone:
            dx = 0.0
        if abs(dy) < self.dead_zone:
            dy = 0.0
        g = self.gain()
        x = 0.5 + dx * g
        y = 0.5 + dy * g * 1.3               # heads nod less than they turn
        x = min(1.0, max(0.0, x))
        y = min(1.0, max(0.0, y))
        return self.smooth(x, y)


class ClickDetector:
    """Turns mouth-open or a long blink into one click, with a refractory period."""

    def __init__(self, mode="mouth", mouth_threshold=0.35, blink_seconds=0.4,
                 eye_closed=0.19, refractory=0.7):
        self.mode = mode
        self.mouth_threshold = mouth_threshold
        self.blink_seconds = blink_seconds
        self.eye_closed = eye_closed
        self.refractory = refractory
        self._mouth_armed = True
        self._eyes_closed_since = None
        self._blink_fired = False
        self._last_click = -1e9

    def update(self, lm, now):
        """Returns "left" when a click should happen at time `now` (seconds)."""
        click = None
        if self.mode in ("mouth", "both"):
            r = mouth_open_ratio(lm)
            if r > self.mouth_threshold and self._mouth_armed:
                click = "left"
                self._mouth_armed = False
            elif r < self.mouth_threshold * 0.6:
                self._mouth_armed = True          # mouth must close again before the next click
        if self.mode in ("blink", "both"):
            e = eyes_ratio(lm)
            if e < self.eye_closed:
                if self._eyes_closed_since is None:
                    self._eyes_closed_since = now
                elif not self._blink_fired and now - self._eyes_closed_since >= self.blink_seconds:
                    click = "left"
                    self._blink_fired = True
            else:
                self._eyes_closed_since = None
                self._blink_fired = False
        if click and now - self._last_click < self.refractory:
            return None
        if click:
            self._last_click = now
        return click

    def eyes_closed(self):
        return self._eyes_closed_since is not None


def to_abs(pos, maximum=32767):
    """0..1 pointer position -> uinput absolute axis values."""
    return int(round(pos[0] * maximum)), int(round(pos[1] * maximum))


class RelativeEmitter:
    """For relative-motion mode: turns successive 0..1 positions into integer pixel
    deltas, carrying the fractional remainder so nothing drifts."""

    def __init__(self, width=1920, height=1080):
        self.w, self.h = width, height
        self.last = None
        self.carry = [0.0, 0.0]

    def step(self, pos):
        if self.last is None:
            self.last = pos
            return 0, 0
        fx = (pos[0] - self.last[0]) * self.w + self.carry[0]
        fy = (pos[1] - self.last[1]) * self.h + self.carry[1]
        ix, iy = int(fx), int(fy)
        self.carry = [fx - ix, fy - iy]
        self.last = pos
        return ix, iy
