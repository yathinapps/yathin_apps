#!/usr/bin/env python3
"""Face Cursor: move the pointer with your head, fully offline.

Webcam -> MediaPipe Face Mesh (runs on the CPU, no network) -> nose tip -> pointer
through a virtual uinput device (works on X11 and Wayland). Mouth open or a long
blink clicks. Super+Esc (or `yathin-face-cursor --stop`) stops it at once.

  yathin-face-cursor --start | --stop | --toggle | --status | --preview-only
"""
import json
import os
import signal
import sys
import time
import types

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402
from face_logic import ClickDetector, HeadMapper, RelativeEmitter, NOSE_TIP, to_abs, mouth_open_ratio, eyes_ratio  # noqa: E402

PIDFILE = os.path.join(yc.RUNTIME_DIR, "yathin-face-cursor.pid")
STATUS = os.path.join(yc.RUNTIME_DIR, "yathin-face-status.json")
PREVIEW = os.path.join(yc.RUNTIME_DIR, "yathin-face-preview.jpg")
PREVIEW_FLAG = os.path.join(yc.RUNTIME_DIR, "yathin-face-preview.on")   # Settings touches it while showing the preview
ABS_MAX = 32767


def running_pid():
    try:
        pid = int(open(PIDFILE).read().strip())
        os.kill(pid, 0)
        return pid
    except Exception:
        return None


def write_status(**kw):
    os.makedirs(yc.RUNTIME_DIR, exist_ok=True)
    kw["time"] = time.time()
    tmp = STATUS + ".tmp"
    with open(tmp, "w") as f:
        json.dump(kw, f)
    os.replace(tmp, STATUS)


def stop():
    pid = running_pid()
    if pid:
        os.kill(pid, signal.SIGTERM)
        for _ in range(30):
            if not running_pid():
                break
            time.sleep(0.1)
        yc.notify("Face Cursor stopped", "Turn it back on in Yathin Settings.", "yathin-face-cursor")
    write_status(running=False, error=None)
    return 0


def start_detached(extra=()):
    if running_pid():
        return 0
    yc.spawn([sys.executable, os.path.abspath(__file__), "--run"] + list(extra))
    return 0


def _load_mediapipe():
    # mediapipe's drawing helpers import matplotlib, which we don't ship (we never plot).
    try:
        import matplotlib.pyplot  # noqa: F401
    except Exception:
        m = types.ModuleType("matplotlib")
        m.pyplot = types.ModuleType("matplotlib.pyplot")
        sys.modules["matplotlib"] = m
        sys.modules["matplotlib.pyplot"] = m.pyplot
    from mediapipe.python.solutions import face_mesh
    return face_mesh


class Pointer:
    def __init__(self, motion):
        from evdev import AbsInfo, UInput, ecodes as e
        self.e = e
        self.motion = motion
        if motion == "relative":
            cap = {e.EV_REL: [e.REL_X, e.REL_Y], e.EV_KEY: [e.BTN_LEFT, e.BTN_RIGHT]}
        else:
            ai = AbsInfo(value=0, min=0, max=ABS_MAX, fuzz=0, flat=0, resolution=0)
            cap = {e.EV_ABS: [(e.ABS_X, ai), (e.ABS_Y, ai)], e.EV_KEY: [e.BTN_LEFT, e.BTN_RIGHT]}
        self.ui = UInput(cap, name="Yathin Face Cursor", version=0x1)
        self.rel = RelativeEmitter(*screen_size())

    def move(self, pos):
        e = self.e
        if self.motion == "relative":
            dx, dy = self.rel.step(pos)
            if dx or dy:
                self.ui.write(e.EV_REL, e.REL_X, dx)
                self.ui.write(e.EV_REL, e.REL_Y, dy)
        else:
            x, y = to_abs(pos, ABS_MAX)
            self.ui.write(e.EV_ABS, e.ABS_X, x)
            self.ui.write(e.EV_ABS, e.ABS_Y, y)
        self.ui.syn()

    def click(self, button="left"):
        e = self.e
        b = e.BTN_LEFT if button == "left" else e.BTN_RIGHT
        self.ui.write(e.EV_KEY, b, 1)
        self.ui.syn()
        time.sleep(0.02)
        self.ui.write(e.EV_KEY, b, 0)
        self.ui.syn()

    def close(self):
        try:
            self.ui.close()
        except Exception:
            pass


def screen_size():
    try:
        import gi
        gi.require_version("Gdk", "4.0")
        from gi.repository import Gdk
        d = Gdk.Display.get_default()
        mons = d.get_monitors() if d else None
        if mons and mons.get_n_items():
            g = mons.get_item(0).get_geometry()
            return g.width, g.height
    except Exception:
        pass
    return 1920, 1080


def run(preview_only=False):
    os.makedirs(yc.RUNTIME_DIR, exist_ok=True)
    if running_pid():
        print("Face Cursor is already running.")
        return 0
    with open(PIDFILE, "w") as f:
        f.write(str(os.getpid()))
    stopping = {"now": False}

    def _term(*_):
        stopping["now"] = True
    signal.signal(signal.SIGTERM, _term)
    signal.signal(signal.SIGINT, _term)

    s = yc.load_settings()
    pointer = None
    cap = None
    try:
        try:
            import cv2
            face_mesh = _load_mediapipe()
        except Exception as ex:
            write_status(running=False, error="Face tracking parts are missing: %s" % ex)
            yc.notify("Face Cursor can't start", "Face tracking parts are missing.", "yathin-face-cursor")
            return 2
        cap = cv2.VideoCapture(int(s.get("face_camera", 0)))
        if not cap or not cap.isOpened():
            write_status(running=False, error="No webcam found (or another app is using it).")
            yc.notify("Face Cursor can't start", "No webcam found, or another app is using it.", "yathin-face-cursor")
            return 3
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
        if not preview_only:
            try:
                pointer = Pointer(s.get("face_motion", "absolute"))
            except Exception as ex:
                write_status(running=False, error="Can't create the virtual pointer (/dev/uinput): %s" % ex)
                yc.notify("Face Cursor can't start", "No access to /dev/uinput. Log out and back in once.", "yathin-face-cursor")
                return 4
            yc.notify("Face Cursor is on", "Move your head to move the pointer. Open your mouth to click. "
                      "Super+Esc stops it.", "yathin-face-cursor")
        mesh = face_mesh.FaceMesh(max_num_faces=1, refine_landmarks=False,
                                  min_detection_confidence=0.5, min_tracking_confidence=0.5)
        mapper = HeadMapper(s["face_speed"], s["face_smoothing"])
        clicker = ClickDetector(s["face_click"], s["face_mouth_threshold"], s["face_blink_seconds"])
        settings_mtime = _mtime(yc.SETTINGS_FILE)
        frames, t0, last_preview, lost_since = 0, time.time(), 0.0, None
        pos = (0.5, 0.5)
        while not stopping["now"]:
            ok, frame = cap.read()
            if not ok:
                time.sleep(0.05)
                continue
            now = time.time()
            frames += 1
            m = _mtime(yc.SETTINGS_FILE)
            if m != settings_mtime:                     # live-apply changes made in Settings
                settings_mtime = m
                s = yc.load_settings()
                mapper.speed = s["face_speed"]
                mapper.smooth.amount = s["face_smoothing"]
                clicker.mode = s["face_click"]
                clicker.mouth_threshold = s["face_mouth_threshold"]
                clicker.blink_seconds = s["face_blink_seconds"]
                if s.get("face_recenter_at", 0) > now - 5:
                    mapper.recenter()
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            res = mesh.process(rgb)
            face = bool(res.multi_face_landmarks)
            mouth = eyes = 0.0
            if face:
                lost_since = None
                lm = res.multi_face_landmarks[0].landmark
                pos = mapper.map(lm[NOSE_TIP])
                mouth, eyes = mouth_open_ratio(lm), eyes_ratio(lm)
                if pointer:
                    pointer.move(pos)
                    btn = clicker.update(lm, now)
                    if btn:
                        pointer.click(btn)
            elif lost_since is None:
                lost_since = now
            elif now - lost_since > 2.0:
                mapper.recenter()                        # face came back after a while: recentre
            if now - last_preview > 0.12 and _fresh(PREVIEW_FLAG, 3.0):
                last_preview = now
                _write_preview(cv2, frame, res, pos, face, mouth, eyes)
            if frames % 15 == 0:
                fps = frames / max(0.001, now - t0)
                write_status(running=True, preview_only=preview_only, face=face, fps=round(fps, 1),
                             mouth=round(mouth, 3), eyes=round(eyes, 3), error=None)
        return 0
    finally:
        if pointer:
            pointer.close()
        if cap is not None:
            cap.release()
        try:
            os.remove(PIDFILE)
        except OSError:
            pass
        write_status(running=False, error=None)


def _mtime(p):
    try:
        return os.path.getmtime(p)
    except OSError:
        return 0


def _fresh(p, secs):
    return time.time() - _mtime(p) < secs


def _write_preview(cv2, frame, res, pos, face, mouth, eyes):
    img = cv2.flip(frame, 1)
    h, w = img.shape[:2]
    if face:
        lm = res.multi_face_landmarks[0].landmark
        for i in (1, 13, 14, 78, 308, 33, 133, 362, 263):
            p = lm[i]
            cv2.circle(img, (int((1 - p.x) * w), int(p.y * h)), 3, (255, 140, 103), -1)
        n = lm[NOSE_TIP]
        cv2.circle(img, (int((1 - n.x) * w), int(n.y * h)), 9, (255, 255, 255), 2)
    # mini screen map with the pointer position
    mw, mh = 128, 72
    cv2.rectangle(img, (w - mw - 12, 12), (w - 12, 12 + mh), (40, 30, 30), -1)
    cv2.circle(img, (int(w - mw - 12 + pos[0] * mw), int(12 + pos[1] * mh)), 5, (110, 200, 255), -1)
    label = ("Face found  mouth %.2f  eyes %.2f" % (mouth, eyes)) if face else "Looking for your face..."
    cv2.putText(img, label, (12, h - 16), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2, cv2.LINE_AA)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 75])
    if ok:
        tmp = PREVIEW + ".tmp"
        with open(tmp, "wb") as f:
            f.write(buf.tobytes())
        os.replace(tmp, PREVIEW)


def main(argv):
    yc.setup_app("yathin-face-cursor")
    a = argv[1] if len(argv) > 1 else "--start"
    if a == "--stop":
        return stop()
    if a == "--toggle":
        return stop() if running_pid() else start_detached()
    if a == "--status":
        print(json.dumps({"running": bool(running_pid())}))
        return 0
    if a == "--start":
        return start_detached()
    if a == "--preview-only":
        return start_detached(["--preview-only"])
    if a == "--run":
        return run(preview_only="--preview-only" in argv)
    print(__doc__)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
