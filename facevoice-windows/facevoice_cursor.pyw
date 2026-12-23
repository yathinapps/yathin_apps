"""FaceVoice Cursor - move the mouse with your face and control the PC with your voice.

Part of Yathin Looops. Created by Yathin Pedamallu.

Everything runs on this computer: the webcam and microphone are read locally,
face tracking uses MediaPipe Face Landmarker and speech uses Vosk (offline).
Nothing is sent to the internet, and no account is needed.
"""

import ctypes
import ctypes.wintypes as wt
import difflib
import json
import math
import os
import queue
import re
import subprocess
import sys
import threading
import time
import traceback
import webbrowser

APP_NAME = "FaceVoice Cursor"
APP_VERSION = "1.1"
FOOTER = "FaceVoice Cursor \u00b7 Part of Yathin Looops \u00b7 Created by Yathin Pedamallu"
IS_WIN = sys.platform == "win32"


# ---------------------------------------------------------------- paths
def resource_path(*parts):
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, *parts)


def data_dir():
    root = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    d = os.path.join(root, "FaceVoiceCursor")
    os.makedirs(d, exist_ok=True)
    return d


FACE_MODEL = resource_path("models", "face_landmarker.task")
VOSK_MODEL = resource_path("models", "vosk-model-small-en-us-0.15")
SETTINGS_FILE = lambda: os.path.join(data_dir(), "settings.json")
COMMANDS_FILE = lambda: os.path.join(data_dir(), "commands.json")

DEFAULT_SETTINGS = {
    "camera_index": 0,
    "sensitivity": 1.0,          # 0.2 .. 3.0
    "move_mode": "joystick",     # joystick | direct
    "click_mode": "long blink",  # long blink | open mouth | dwell | off
    "wink_right_click": True,
    "voice_enabled": True,
    "show_mesh": False,
    "blink_hold": 0.5,           # seconds eyes must stay closed for a click
    "ear_threshold": 0.19,
    "mouth_threshold": 0.45,
    "dwell_seconds": 1.0,
    "cooldown": 0.9,
    "deadzone": 0.012,
}

# phrase -> action. Actions: click, right_click, double_click, scroll_up, scroll_down,
# pause, start, recenter, open_hark, close_hark, open:<app>, close:<app>, url:<link>, run:<path>
DEFAULT_COMMANDS = {
    "open hark ai": "open_hark",
    "open hark": "open_hark",
    "close hark ai": "close_hark",
    "close hark": "close_hark",
    "click": "click",
    "left click": "click",
    "right click": "right_click",
    "double click": "double_click",
    "scroll up": "scroll_up",
    "scroll down": "scroll_down",
    "pause": "pause",
    "stop": "pause",
    "start": "start",
    "resume": "start",
    "recenter": "recenter",
    "center": "recenter",
    "open notepad": "open:notepad",
    "close notepad": "close:notepad",
    "open calculator": "open:calculator",
    "close calculator": "close:calculator",
    "open chrome": "open:chrome",
    "close chrome": "close:chrome",
    "open edge": "open:edge",
    "close edge": "close:edge",
    "open file explorer": "open:file explorer",
    "close file explorer": "close:file explorer",
    "open paint": "open:paint",
    "close paint": "close:paint",
    "open word": "open:word",
    "close word": "close:word",
    "open excel": "open:excel",
    "close excel": "close:excel",
    "open settings": "open:settings",
    "close settings": "close:settings",
}

# app name -> (what to launch, exe names to close, window-title words to close)
APPS = {
    "notepad": ("notepad.exe", ["notepad.exe"], ["Notepad"]),
    "calculator": ("calc.exe", ["calculatorapp.exe", "calculator.exe"], ["Calculator"]),
    "chrome": ("chrome", ["chrome.exe"], []),
    "edge": ("msedge", ["msedge.exe"], []),
    "file explorer": ("explorer.exe", [], ["File Explorer"]),
    "explorer": ("explorer.exe", [], ["File Explorer"]),
    "paint": ("mspaint.exe", ["mspaint.exe"], []),
    "word": ("winword", ["winword.exe"], []),
    "excel": ("excel", ["excel.exe"], []),
    "settings": ("ms-settings:", ["systemsettings.exe"], []),
}


def load_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as f:
            v = json.load(f)
        if isinstance(v, dict):
            return v
    except Exception:
        pass
    return dict(default)


def save_json(path, value):
    try:
        with open(path, "w", encoding="utf-8") as f:
            json.dump(value, f, indent=2)
    except Exception:
        pass


def load_settings():
    s = dict(DEFAULT_SETTINGS)
    s.update(load_json(SETTINGS_FILE(), {}))
    return s


def load_commands():
    p = COMMANDS_FILE()
    if not os.path.exists(p):
        save_json(p, DEFAULT_COMMANDS)
    cmds = load_json(p, DEFAULT_COMMANDS)
    return {str(k).lower().strip(): str(v).strip() for k, v in cmds.items()}


# ---------------------------------------------------------------- win32 helpers
if IS_WIN:
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            user32.SetProcessDPIAware()
        except Exception:
            pass

MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP = 0x0002, 0x0004
MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP = 0x0008, 0x0010
MOUSEEVENTF_WHEEL = 0x0800
WM_CLOSE = 0x0010


def screen_size():
    if IS_WIN:
        return user32.GetSystemMetrics(0), user32.GetSystemMetrics(1)
    return 1920, 1080


def get_cursor():
    if IS_WIN:
        pt = wt.POINT()
        user32.GetCursorPos(ctypes.byref(pt))
        return pt.x, pt.y
    return 0, 0


def set_cursor(x, y):
    if IS_WIN:
        user32.SetCursorPos(int(x), int(y))


def mouse_click(button="left", double=False):
    if not IS_WIN:
        return
    down, up = (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP) if button == "left" else (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP)
    for i in range(2 if double else 1):
        user32.mouse_event(down, 0, 0, 0, 0)
        time.sleep(0.02)
        user32.mouse_event(up, 0, 0, 0, 0)
        if double and i == 0:
            time.sleep(0.08)


def mouse_scroll(amount):
    if IS_WIN:
        user32.mouse_event(MOUSEEVENTF_WHEEL, 0, 0, ctypes.c_uint32(int(amount) & 0xFFFFFFFF).value, 0)


def type_text(text):
    try:
        from pynput.keyboard import Controller
        Controller().type(text)
    except Exception:
        pass


def _process_exe(hwnd):
    pid = wt.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    h = kernel32.OpenProcess(0x1000, False, pid.value)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not h:
        return "", pid.value
    try:
        buf = ctypes.create_unicode_buffer(520)
        size = wt.DWORD(520)
        if kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
            return os.path.basename(buf.value).lower(), pid.value
    finally:
        kernel32.CloseHandle(h)
    return "", pid.value


def list_windows():
    """Visible top-level windows as (hwnd, title, exe, pid)."""
    out = []
    if not IS_WIN:
        return out
    EnumProc = ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)

    def cb(hwnd, _):
        if user32.IsWindowVisible(hwnd) and not user32.GetWindow(hwnd, 4):  # no owner
            n = user32.GetWindowTextLengthW(hwnd)
            if n > 0:
                b = ctypes.create_unicode_buffer(n + 1)
                user32.GetWindowTextW(hwnd, b, n + 1)
                exe, pid = _process_exe(hwnd)
                out.append((hwnd, b.value, exe, pid))
        return True

    user32.EnumWindows(EnumProc(cb), 0)
    return out


def close_windows(title_words=(), exes=()):
    """Politely ask matching windows to close (WM_CLOSE). Never kills anything."""
    me = os.getpid()
    count = 0
    tw = [w.lower() for w in title_words]
    ex = [e.lower() for e in exes]
    for hwnd, title, exe, pid in list_windows():
        if pid == me or APP_NAME.lower() in title.lower():
            continue
        t = title.lower()
        if (exe and exe in ex) or any(w in t for w in tw):
            user32.PostMessageW(hwnd, WM_CLOSE, 0, 0)
            count += 1
    return count


def find_start_shortcut(word):
    roots = [
        os.path.join(os.environ.get("APPDATA", ""), r"Microsoft\Windows\Start Menu\Programs"),
        os.path.join(os.environ.get("PROGRAMDATA", ""), r"Microsoft\Windows\Start Menu\Programs"),
    ]
    word = word.lower()
    for r in roots:
        if not os.path.isdir(r):
            continue
        for dp, _, files in os.walk(r):
            for f in files:
                if f.lower().endswith(".lnk") and word in f.lower() and "uninstall" not in f.lower():
                    return os.path.join(dp, f)
    return None


def shell_open(target):
    if IS_WIN:
        os.startfile(target)
    else:
        subprocess.Popen(["xdg-open", target])


# ---------------------------------------------------------------- filters
class OneEuro:
    def __init__(self, min_cutoff=1.2, beta=0.02, d_cutoff=1.0):
        self.min_cutoff, self.beta, self.d_cutoff = min_cutoff, beta, d_cutoff
        self.x = self.dx = self.t = None

    @staticmethod
    def _a(cutoff, dt):
        tau = 1.0 / (2 * math.pi * cutoff)
        return 1.0 / (1.0 + tau / dt)

    def __call__(self, x, t):
        if self.t is None:
            self.x, self.dx, self.t = x, 0.0, t
            return x
        dt = max(1e-3, t - self.t)
        self.t = t
        dx = (x - self.x) / dt
        ad = self._a(self.d_cutoff, dt)
        self.dx = ad * dx + (1 - ad) * self.dx
        a = self._a(self.min_cutoff + self.beta * abs(self.dx), dt)
        self.x = a * x + (1 - a) * self.x
        return self.x

    def reset(self):
        self.x = self.dx = self.t = None


def _dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def eye_ratio(p, idx):
    # idx: outer, top1, top2, inner, bottom2, bottom1
    o, t1, t2, i, b2, b1 = (p[k] for k in idx)
    w = _dist(o, i)
    return (_dist(t1, b1) + _dist(t2, b2)) / (2.0 * w) if w else 0.3


RIGHT_EYE = (33, 160, 158, 133, 153, 144)
LEFT_EYE = (362, 385, 387, 263, 373, 380)


def mouth_ratio(p):
    w = _dist(p[78], p[308])
    return _dist(p[13], p[14]) / w if w else 0.0


# ---------------------------------------------------------------- face tracker
def make_landmarker():
    import mediapipe as mp
    from mediapipe.tasks import python as mpt
    from mediapipe.tasks.python import vision

    with open(FACE_MODEL, "rb") as f:
        buf = f.read()
    opts = vision.FaceLandmarkerOptions(
        base_options=mpt.BaseOptions(model_asset_buffer=buf),
        running_mode=vision.RunningMode.VIDEO,
        num_faces=1,
        output_face_blendshapes=True,
    )
    return mp, vision.FaceLandmarker.create_from_options(opts)


class FaceController:
    def __init__(self, app):
        self.app = app
        self.running = False
        self.paused = False
        self.thread = None
        self.center = None
        self.fx, self.fy = OneEuro(), OneEuro()
        self.latest_frame = None
        self.lock = threading.Lock()
        self.recenter_flag = True
        self.eyes_closed_since = None
        self.wink_since = None
        self.mouth_since = None
        self.last_click = 0.0
        self.dwell_anchor = None
        self.dwell_since = None
        self.dwell_done = False
        self.fps = 0.0
        self._mouth_stage = 0

    def start(self):
        if self.running:
            return
        self.running = True
        self.thread = threading.Thread(target=self._loop, daemon=True)
        self.thread.start()

    def stop(self):
        self.running = False

    def recenter(self):
        self.recenter_flag = True

    def _loop(self):
        import cv2
        try:
            mp, landmarker = make_landmarker()
        except Exception as e:
            self.app.post_status("Face tracking could not start: %s" % e)
            self.running = False
            return
        idx = int(self.app.settings.get("camera_index", 0))
        cap = cv2.VideoCapture(idx, cv2.CAP_DSHOW) if IS_WIN else cv2.VideoCapture(idx)
        if not cap.isOpened():
            cap = cv2.VideoCapture(idx)
        if not cap.isOpened():
            self.app.post_status("No camera found. Check that the webcam is plugged in and allowed in Privacy settings.")
            self.running = False
            landmarker.close()
            return
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
        self.app.post_status("Camera on. Look at the middle of the screen, then press Recenter.")
        self.fx.reset(); self.fy.reset()
        t0 = time.monotonic()
        last_ts = 0
        sw, sh = screen_size()
        vx_acc = vy_acc = 0.0
        while self.running:
            ok, frame = cap.read()
            if not ok:
                time.sleep(0.03)
                continue
            frame = cv2.flip(frame, 1)
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            now = time.monotonic()
            ts = int((now - t0) * 1000)
            if ts <= last_ts:
                ts = last_ts + 1
            last_ts = ts
            try:
                res = landmarker.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), ts)
            except Exception as e:
                self.app.post_status("Tracking error: %s" % e)
                continue
            h, w = rgb.shape[:2]
            info = {"face": False}
            if res.face_landmarks:
                lms = res.face_landmarks[0]
                pts = [(l.x * w, l.y * h) for l in lms]
                nx, ny = lms[1].x, lms[1].y
                sx, sy = self.fx(nx, now), self.fy(ny, now)
                if self.recenter_flag or self.center is None:
                    self.center = (sx, sy)
                    self.recenter_flag = False
                info = {"face": True, "nose": (int(nx * w), int(ny * h)), "pts": pts if self.app.settings.get("show_mesh") else None}
                ear_r, ear_l = eye_ratio(pts, RIGHT_EYE), eye_ratio(pts, LEFT_EYE)
                mar = mouth_ratio(pts)
                bs = {}
                if res.face_blendshapes:
                    bs = {c.category_name: c.score for c in res.face_blendshapes[0]}
                info.update(ear=(ear_l + ear_r) / 2, mar=mar)
                active = not self.paused and self.app.face_on
                if active:
                    vx_acc, vy_acc = self._move(sx, sy, sw, sh, vx_acc, vy_acc)
                    self._gestures(ear_l, ear_r, mar, bs, now)
            with self.lock:
                self.latest_frame = (rgb, info)
            dt = time.monotonic() - now
            self.fps = 0.9 * self.fps + 0.1 * (1.0 / max(dt, 1e-3)) if self.fps else 1.0 / max(dt, 1e-3)
        cap.release()
        landmarker.close()
        with self.lock:
            self.latest_frame = None

    def _move(self, sx, sy, sw, sh, vx_acc, vy_acc):
        s = self.app.settings
        sens = float(s.get("sensitivity", 1.0))
        dz = float(s.get("deadzone", 0.012))
        dx, dy = sx - self.center[0], sy - self.center[1]
        if s.get("move_mode") == "direct":
            gain = 9.0 * sens
            tx = sw / 2 + dx * gain * sw
            ty = sh / 2 + dy * gain * sh * 1.3
            set_cursor(min(max(tx, 0), sw - 1), min(max(ty, 0), sh - 1))
            return 0.0, 0.0

        def speed(d):
            a = abs(d) - dz
            if a <= 0:
                return 0.0
            # gentle near the middle, faster further out
            return math.copysign((a * 60) ** 1.6 * 9.0 * sens, d)

        vx = speed(dx)
        vy = speed(dy * 1.3)
        if vx or vy:
            vx_acc += vx
            vy_acc += vy
            mx, my = int(vx_acc), int(vy_acc)
            vx_acc -= mx
            vy_acc -= my
            if mx or my:
                cx, cy = get_cursor()
                set_cursor(min(max(cx + mx, 0), sw - 1), min(max(cy + my, 0), sh - 1))
        return vx_acc, vy_acc

    def _can_click(self, now):
        return now - self.last_click >= float(self.app.settings.get("cooldown", 0.9))

    def _do_click(self, kind, now):
        self.last_click = now
        self.app.post_action(kind)

    def _gestures(self, ear_l, ear_r, mar, bs, now):
        s = self.app.settings
        mode = s.get("click_mode", "long blink")
        thr = float(s.get("ear_threshold", 0.19))
        hold = float(s.get("blink_hold", 0.5))
        bl, br = bs.get("eyeBlinkLeft", 0.0), bs.get("eyeBlinkRight", 0.0)
        l_closed = ear_l < thr or bl > 0.6
        r_closed = ear_r < thr or br > 0.6
        both = l_closed and r_closed
        one = l_closed != r_closed and abs(ear_l - ear_r) > 0.06

        # long blink -> left click (quick blinks under the hold time are ignored)
        if mode == "long blink" and both:
            if self.eyes_closed_since is None:
                self.eyes_closed_since = now
            elif now - self.eyes_closed_since >= hold and self._can_click(now):
                self._do_click("click", now)
                self.eyes_closed_since = now + 99  # one click per closure
        elif not both:
            self.eyes_closed_since = None

        # one-eye wink held -> right click
        if s.get("wink_right_click", True) and one:
            if self.wink_since is None:
                self.wink_since = now
            elif now - self.wink_since >= hold and self._can_click(now):
                self._do_click("right_click", now)
                self.wink_since = now + 99
        elif not one:
            self.wink_since = None

        # open mouth -> click; keep it open 1.5 s more -> right click
        if mode == "open mouth":
            open_ = mar > float(s.get("mouth_threshold", 0.45)) or bs.get("jawOpen", 0.0) > 0.55
            if open_:
                if self.mouth_since is None:
                    self.mouth_since = now
                    self._mouth_stage = 0
                el = now - self.mouth_since
                if self._mouth_stage == 0 and el >= 0.35 and self._can_click(now):
                    self._do_click("click", now)
                    self._mouth_stage = 1
                elif self._mouth_stage == 1 and el >= 1.9:
                    self.last_click = 0
                    self._do_click("right_click", now)
                    self._mouth_stage = 2
            else:
                self.mouth_since = None

        # dwell: cursor still for N seconds -> click (once per stop)
        if mode == "dwell":
            pos = get_cursor()
            if self.dwell_anchor is None or _dist(pos, self.dwell_anchor) > 14:
                self.dwell_anchor, self.dwell_since, self.dwell_done = pos, now, False
            elif not self.dwell_done and now - self.dwell_since >= float(s.get("dwell_seconds", 1.0)) and self._can_click(now):
                self._do_click("click", now)
                self.dwell_done = True


# ---------------------------------------------------------------- voice
# Hark AI is spoken as one or two words; the small model often hears it as these.
HARK_SOUNDALIKES = [
    "hark", "harks", "heart", "hearts", "hawk", "hawks", "harp", "hard", "park", "art", "arc", "ark",
    "hike", "hack", "high day", "hi day", "hey day", "high dee", "hide", "harked", "hulk",
]
AI_SOUNDALIKES = ["ai", "a i", "a eye", "ay eye", "eye", "i", "day i", "dei", "a"]

# Phrases that need no commands.json entry.
BUILTIN_PHRASES = {
    "hey hark": "open_hark",
    "open hark a i": "open_hark",
    "close hark a i": "close_hark",
    "type": "type",
}

MIN_FREE_CONF = 0.55   # free-dictation results below this average word confidence are ignored
FUZZY_CUTOFF = 0.82


def phrase_words(p):
    return re.sub(r"[^a-z0-9' ]", " ", p.lower()).split()


def all_phrases(commands):
    """Every phrase the command grammar listens for, as (phrase, action)."""
    out = {}
    for k, v in commands.items():
        k = " ".join(phrase_words(k))
        if k:
            out[k] = v
    for name in APPS:
        out.setdefault("open " + name, "open:" + name)
        out.setdefault("close " + name, "close:" + name)
    for k, v in BUILTIN_PHRASES.items():
        out.setdefault(k, v)
    return out


def build_grammar(commands, oov=()):
    """JSON-able list for vosk.KaldiRecognizer(model, rate, grammar).

    Words not in the model vocabulary are dropped by Vosk itself; `oov` lets us
    drop whole phrases that would otherwise collapse into something else.
    """
    oov = set(oov)
    phrases = []
    for p in all_phrases(commands):
        if any(w in oov for w in p.split()):
            continue
        phrases.append(p)
    # bare verbs let "open <any Start-menu app>" come back as "open [unk]"
    phrases += ["open", "close"]
    phrases.append("[unk]")
    seen, res = set(), []
    for p in phrases:
        if p not in seen:
            seen.add(p)
            res.append(p)
    return res


def parse_vosk(result_json):
    """(text, average word confidence) from a Vosk Result()/FinalResult() string."""
    try:
        r = json.loads(result_json)
    except Exception:
        return "", 0.0
    text = (r.get("text") or "").strip()
    words = r.get("result") or []
    confs = [float(w.get("conf", 0)) for w in words if w.get("word") != "[unk]"]
    conf = sum(confs) / len(confs) if confs else (1.0 if text else 0.0)
    return text, conf


def words_after(result_json, t_end):
    """Words of a free-dictation result that end clearly after time t_end (seconds), or None.

    Free dictation sometimes merges "type" into the next word ("hello" from 0.0 s),
    so a word is kept when it ends more than 0.1 s after "type" ended.
    """
    try:
        words = json.loads(result_json).get("result") or []
    except Exception:
        return None
    if not words or t_end is None:
        return None
    return " ".join(w["word"] for w in words if float(w["end"]) > t_end + 0.1)


def word_end(result_json, word):
    try:
        for w in json.loads(result_json).get("result") or []:
            if w.get("word") == word:
                return float(w["end"])
    except Exception:
        pass
    return None


def strip_type_word(text):
    """'type hello world' -> 'hello world' (free dictation often hears type as tight/tie/pipe)."""
    w = text.split()
    if w and (w[0] in ("type", "types", "typed", "tight", "tie", "type's", "pipe", "taip") or
              difflib.SequenceMatcher(None, w[0], "type").ratio() >= 0.75):
        w = w[1:]
    return " ".join(w)


class VoiceListener:
    """Listens with a small command grammar; free dictation only for 'type ...'."""

    def __init__(self, app):
        self.app = app
        self.running = False
        self.thread = None
        self.rebuild = False

    def start(self):
        if self.running:
            return
        self.running = True
        self.thread = threading.Thread(target=self._loop, daemon=True)
        self.thread.start()

    def stop(self):
        self.running = False

    def request_rebuild(self):
        self.rebuild = True

    def _loop(self):
        try:
            import sounddevice as sd
            import vosk
            vosk.SetLogLevel(-1)
            model = vosk.Model(VOSK_MODEL)
        except Exception as e:
            self.app.post_status("Voice could not start: %s" % e)
            self.running = False
            return
        rate = 16000

        def make_cmd_rec():
            try:
                r = vosk.KaldiRecognizer(model, rate, json.dumps(build_grammar(self.app.commands)))
                r.SetWords(True)
                return r
            except Exception:
                return None

        cmd_rec = make_cmd_rec()
        free_rec = vosk.KaldiRecognizer(model, rate)
        free_rec.SetWords(True)
        q = queue.Queue()
        buf = []            # audio of the utterance in progress (for re-decoding)
        mode = "command"    # command | dictate
        dict_since = 0.0

        def cb(indata, frames, t, status):
            q.put(bytes(indata))

        def free_decode(audio):
            free_rec.Reset()
            free_rec.AcceptWaveform(audio)
            raw = free_rec.FinalResult()
            return parse_vosk(raw) + (raw,)

        ready = "Listening. Say \u201copen Hark AI\u201d, \u201copen notepad\u201d or \u201cclick\u201d."
        try:
            with sd.RawInputStream(samplerate=rate, blocksize=4000, dtype="int16", channels=1, callback=cb):
                self.app.post_status(ready if cmd_rec else "Listening (free mode).")
                while self.running:
                    if self.rebuild:
                        self.rebuild = False
                        cmd_rec = make_cmd_rec()
                        buf = []
                    try:
                        data = q.get(timeout=0.3)
                    except queue.Empty:
                        continue

                    if mode == "dictate":
                        if free_rec.AcceptWaveform(data):
                            text, conf = parse_vosk(free_rec.Result())
                            if text:
                                self.app.post_typed(text, conf)
                                mode = "command"
                                self.app.post_status(ready)
                        elif time.time() - dict_since > 10 and not json.loads(free_rec.PartialResult()).get("partial"):
                            mode = "command"
                            self.app.post_status("Nothing to type. " + ready)
                        continue

                    if cmd_rec is None:   # grammar unavailable: old free-dictation behaviour
                        if free_rec.AcceptWaveform(data):
                            text, conf = parse_vosk(free_rec.Result())
                            if text:
                                self.app.post_heard(text, "free", conf)
                        continue

                    buf.append(data)
                    if not cmd_rec.AcceptWaveform(data):
                        if len(buf) > 48:          # keep at most ~12 s
                            del buf[:-48]
                        continue
                    raw = cmd_rec.Result()
                    text, conf = parse_vosk(raw)
                    audio, buf = b"".join(buf), []
                    words = text.split()
                    real = [w for w in words if w != "[unk]"]
                    if not real:
                        continue                   # noise or speech that is not a command
                    if real[0] == "type":
                        ftext, fconf, fraw = free_decode(audio)
                        rest = words_after(fraw, word_end(raw, "type"))   # words spoken after "type"
                        if rest is None:
                            rest = strip_type_word(ftext) if ftext else ""
                        if rest and ("[unk]" in words or len(real) > 1):
                            self.app.post_typed(rest, fconf, heard=ftext)
                        else:
                            mode, dict_since = "dictate", time.time()
                            free_rec.Reset()
                            self.app.post_status("Listening for text to type\u2026")
                        continue
                    if real in (["open"], ["close"]):
                        ftext, fconf, _ = free_decode(audio)   # app not in the list: hear its name freely
                        self.app.post_heard(ftext or text, "free", fconf)
                        continue
                    self.app.post_heard(" ".join(real), "grammar", conf)
        except Exception as e:
            self.app.post_status("Microphone problem: %s" % e)
        self.running = False


def normalize(text):
    t = " " + text.lower().replace("[unk]", " ").strip() + " "
    t = re.sub(r"[^a-z0-9 ]", " ", t)
    t = re.sub(r"\s+", " ", t)
    hark = "|".join(re.escape(a) for a in sorted(HARK_SOUNDALIKES, key=len, reverse=True))
    ai = "|".join(re.escape(a) for a in sorted(AI_SOUNDALIKES, key=len, reverse=True))
    t = re.sub(r"^ (open|close) (?:%s)(?: (?:%s))? $" % (hark, ai), r" \1 hark ai ", t)
    t = re.sub(r"^ (open|close) (?:a i|ai|ay eye|a eye) $", r" \1 hark ai ", t)
    t = t.replace(" a i ", " ai ")
    return re.sub(r"\s+", " ", t).strip()


def _squash(s):
    return re.sub(r"[^a-z]", "", s)


def match_command(text, commands):
    """Return (action, extra) for heard text, or (None, None)."""
    phrases = all_phrases(commands)
    t = normalize(text)
    if not t:
        return None, None
    if t.startswith("type "):
        return "type", text.split(" ", 1)[1].strip() if " " in text else ""
    if t in phrases:
        return phrases[t], None
    best = difflib.get_close_matches(t, list(phrases.keys()), n=1, cutoff=FUZZY_CUTOFF)
    if best:
        return phrases[best[0]], None
    m = re.match(r"^(open|close) (.+)$", t)
    if m:
        verb, name = m.group(1), re.sub(r"^(the|my|a) ", "", m.group(2).strip())
        apps = list(APPS.keys())
        hit = name if name in APPS else (difflib.get_close_matches(name, apps, n=1, cutoff=0.75) or [None])[0]
        if hit:
            return "%s:%s" % (verb, hit), None
        # sounds like "hark ai"? (high day i, hi day, hike a i ...)
        if difflib.SequenceMatcher(None, _squash(name), "harkai").ratio() >= 0.6 or \
                difflib.SequenceMatcher(None, _squash(name), "hark").ratio() >= 0.75:
            return verb + "_hark", None
        return "%s:%s" % (verb, name), None
    return None, None


def grammar_action(text, commands):
    """Grammar results are trusted only when they are one whole command phrase.

    The grammar decoder can string command words together from other speech
    ("word type resume"); those are not commands.
    """
    t = normalize(text)
    hit = all_phrases(commands).get(t)
    if hit:
        return hit
    # the grammar spelled "hark ai" with its other small words ("open hey i", "close hark i")
    m = re.match(r"^(open|close)((?: (?:hark|hey|a|i|ai))+)$", t)
    if m and set(m.group(2).split()) & {"hark", "hey"}:
        return m.group(1) + "_hark"
    return None


def describe_action(action, extra=None):
    if action == "open_hark":
        return "open Hark AI"
    if action == "close_hark":
        return "close Hark AI"
    if action == "type":
        return "type \u201c%s\u201d" % (extra or "")
    if ":" in action:
        k, v = action.split(":", 1)
        return "%s %s" % ({"open": "open", "close": "close", "url": "open link", "run": "run"}.get(k, k), v)
    return action.replace("_", " ")


VOICE_HINT = ("Say: \u201copen Hark AI\u201d \u00b7 \u201cclose Hark AI\u201d \u00b7 \u201copen notepad\u201d \u00b7 "
              "\u201cclick\u201d \u00b7 \u201cright click\u201d \u00b7 \u201cdouble click\u201d \u00b7 \u201cscroll up / down\u201d \u00b7 "
              "\u201ctype\u201d then your words \u00b7 \u201cpause\u201d \u00b7 \u201cstart\u201d \u00b7 \u201crecenter\u201d")


# ---------------------------------------------------------------- UI
class App:
    def __init__(self):
        import tkinter as tk
        from tkinter import ttk
        self.tk, self.ttk = tk, ttk
        self.settings = load_settings()
        self.commands = load_commands()
        self.face_on = True
        self.events = queue.Queue()
        self.face = FaceController(self)
        self.voice = VoiceListener(self)
        self.hotkeys = None

        self.root = root = tk.Tk()
        root.title("%s %s" % (APP_NAME, APP_VERSION))
        root.geometry("720x760")
        root.minsize(620, 600)
        try:
            root.iconbitmap(resource_path("FaceVoiceCursor.ico"))
        except Exception:
            pass
        root.configure(bg="#0f1020")
        st = ttk.Style()
        try:
            st.theme_use("clam")
        except Exception:
            pass
        bg, fg = "#0f1020", "#eef0ff"
        st.configure(".", background=bg, foreground=fg, fieldbackground="#1b1d33")
        st.configure("TButton", padding=6, background="#26294a", foreground=fg)
        st.map("TButton", background=[("active", "#353a66")])
        st.configure("Accent.TButton", background="#14b8a6", foreground="#04121a")
        st.map("Accent.TButton", background=[("active", "#2dd4bf")])
        st.configure("TCheckbutton", background=bg, foreground=fg)
        st.configure("TLabel", background=bg, foreground=fg)
        st.configure("Sub.TLabel", foreground="#9aa0c8")
        st.configure("TCombobox", foreground="#04121a")

        top = ttk.Frame(root, padding=10)
        top.pack(fill="both", expand=True)
        ttk.Label(top, text=APP_NAME, font=("Segoe UI", 16, "bold")).pack(anchor="w")
        ttk.Label(top, text="Move the mouse with your nose. Click with a long blink. Talk to your PC.", style="Sub.TLabel").pack(anchor="w")

        self.canvas = tk.Canvas(top, width=480, height=360, bg="#000", highlightthickness=0)
        self.canvas.pack(pady=8)
        self._img_ref = None

        row = ttk.Frame(top); row.pack(fill="x", pady=2)
        self.start_btn = ttk.Button(row, text="Start", style="Accent.TButton", command=self.toggle_run)
        self.start_btn.pack(side="left")
        ttk.Button(row, text="Recenter (Ctrl+Alt+R)", command=self.face.recenter).pack(side="left", padx=6)
        self.pause_btn = ttk.Button(row, text="Pause (Ctrl+Alt+P)", command=self.toggle_pause)
        self.pause_btn.pack(side="left")

        row2 = ttk.Frame(top); row2.pack(fill="x", pady=6)
        ttk.Label(row2, text="Sensitivity").pack(side="left")
        self.sens = tk.DoubleVar(value=float(self.settings["sensitivity"]))
        ttk.Scale(row2, from_=0.2, to=3.0, variable=self.sens, command=lambda v: self._set("sensitivity", round(float(v), 2))).pack(side="left", fill="x", expand=True, padx=8)
        ttk.Label(row2, text="Move").pack(side="left")
        self.move_mode = tk.StringVar(value=self.settings["move_mode"])
        mm = ttk.Combobox(row2, textvariable=self.move_mode, values=["joystick", "direct"], width=9, state="readonly")
        mm.pack(side="left", padx=4)
        mm.bind("<<ComboboxSelected>>", lambda e: (self._set("move_mode", self.move_mode.get()), self.face.recenter()))

        row3 = ttk.Frame(top); row3.pack(fill="x", pady=2)
        ttk.Label(row3, text="Click with").pack(side="left")
        self.click_mode = tk.StringVar(value=self.settings["click_mode"])
        cm = ttk.Combobox(row3, textvariable=self.click_mode, values=["long blink", "open mouth", "dwell", "off"], width=11, state="readonly")
        cm.pack(side="left", padx=6)
        cm.bind("<<ComboboxSelected>>", lambda e: self._set("click_mode", self.click_mode.get()))
        self.wink = tk.BooleanVar(value=bool(self.settings["wink_right_click"]))
        ttk.Checkbutton(row3, text="Wink = right click", variable=self.wink, command=lambda: self._set("wink_right_click", self.wink.get())).pack(side="left", padx=6)
        self.voice_on = tk.BooleanVar(value=bool(self.settings["voice_enabled"]))
        ttk.Checkbutton(row3, text="Voice", variable=self.voice_on, command=self.toggle_voice).pack(side="left", padx=6)
        self.mesh = tk.BooleanVar(value=bool(self.settings["show_mesh"]))
        ttk.Checkbutton(row3, text="Show face points", variable=self.mesh, command=lambda: self._set("show_mesh", self.mesh.get())).pack(side="left")

        row4 = ttk.Frame(top); row4.pack(fill="x", pady=4)
        ttk.Label(row4, text="Heard").pack(side="left")
        ttk.Button(row4, text="Edit commands", command=self.edit_commands).pack(side="right")
        ttk.Button(row4, text="Reload commands", command=self.reload_commands).pack(side="right", padx=6)
        ttk.Button(row4, text="Test voice", command=self.test_voice).pack(side="right")
        ttk.Label(top, text=VOICE_HINT, style="Sub.TLabel", wraplength=680, font=("Segoe UI", 8)).pack(anchor="w")
        self.log = tk.Listbox(top, height=6, bg="#1b1d33", fg="#eef0ff", highlightthickness=0, borderwidth=0, selectbackground="#14b8a6")
        self.log.pack(fill="both", expand=True)

        self.status = tk.StringVar(value="Press Start. Allow the camera and microphone if Windows asks.")
        ttk.Label(top, textvariable=self.status, style="Sub.TLabel", wraplength=680).pack(anchor="w", pady=(6, 0))
        ttk.Label(root, text=FOOTER, style="Sub.TLabel", anchor="center").pack(fill="x", pady=(0, 8))

        root.protocol("WM_DELETE_WINDOW", self.quit)
        self._start_hotkeys()
        root.after(40, self._tick)

    # -- settings
    def _set(self, k, v):
        self.settings[k] = v
        save_json(SETTINGS_FILE(), self.settings)

    # -- thread -> UI messages
    def post_status(self, s):
        self.events.put(("status", s))

    def post_heard(self, text, how="grammar", conf=1.0):
        self.events.put(("heard", (text, how, conf)))

    def post_typed(self, text, conf=1.0, heard=None):
        self.events.put(("typed", (text, conf, heard)))

    def post_action(self, a):
        self.events.put(("action", a))

    def _start_hotkeys(self):
        try:
            from pynput import keyboard
            self.hotkeys = keyboard.GlobalHotKeys({
                "<ctrl>+<alt>+p": lambda: self.events.put(("hotkey", "pause")),
                "<ctrl>+<alt>+r": lambda: self.events.put(("hotkey", "recenter")),
            })
            self.hotkeys.daemon = True
            self.hotkeys.start()
        except Exception:
            self.hotkeys = None

    def toggle_run(self):
        if self.face.running:
            self.face.stop()
            self.voice.stop()
            self.start_btn.configure(text="Start")
            self.status.set("Stopped.")
        else:
            self.face.paused = False
            self.face.recenter()
            self.face.start()
            if self.voice_on.get():
                self.voice.start()
            self.start_btn.configure(text="Stop")
            self.status.set("Starting camera\u2026")

    def toggle_pause(self, force=None):
        self.face.paused = (not self.face.paused) if force is None else force
        self.pause_btn.configure(text="Resume (Ctrl+Alt+P)" if self.face.paused else "Pause (Ctrl+Alt+P)")
        self.status.set("Face control paused. Voice still listens." if self.face.paused else "Face control on.")
        if not self.face.paused:
            self.face.recenter()

    def toggle_voice(self):
        self._set("voice_enabled", self.voice_on.get())
        if self.voice_on.get() and self.face.running:
            self.voice.start()
        elif not self.voice_on.get():
            self.voice.stop()
            self.status.set("Voice off.")

    def edit_commands(self):
        p = COMMANDS_FILE()
        if not os.path.exists(p):
            save_json(p, DEFAULT_COMMANDS)
        try:
            subprocess.Popen(["notepad.exe", p]) if IS_WIN else shell_open(p)
            self.status.set("Edit the phrases, save in Notepad, then press Reload commands.")
        except Exception as e:
            self.status.set("Could not open the file: %s" % e)

    def reload_commands(self):
        self.commands = load_commands()
        self.voice.request_rebuild()
        self.status.set("Loaded %d voice commands." % len(self.commands))

    def test_voice(self):
        from tkinter import messagebox
        phrases = sorted(all_phrases(self.commands).keys())
        messagebox.showinfo(
            "Test voice",
            "Press Start, then say one of these, clearly and a little slowly. "
            "The Heard list shows what was heard and which command ran.\n\n"
            + VOICE_HINT + "\n\nAll phrases:\n" + ", ".join(phrases)
            + "\n\nTo type: say \u201ctype\u201d, wait for \u201cListening for text to type\u2026\u201d, then say the words.")

    def add_log(self, s):
        self.log.insert(0, time.strftime("%H:%M:%S  ") + s)
        if self.log.size() > 100:
            self.log.delete(100, "end")

    # -- actions
    def run_action(self, action, extra=None, source="voice"):
        try:
            if action == "click":
                mouse_click("left")
            elif action == "right_click":
                mouse_click("right")
            elif action == "double_click":
                mouse_click("left", double=True)
            elif action == "scroll_up":
                mouse_scroll(360)
            elif action == "scroll_down":
                mouse_scroll(-360)
            elif action == "pause":
                self.toggle_pause(True)
            elif action == "start":
                if not self.face.running:
                    self.toggle_run()
                self.toggle_pause(False)
            elif action == "recenter":
                self.face.recenter()
            elif action == "type":
                if extra:
                    type_text(extra)
            elif action == "open_hark":
                lnk = find_start_shortcut("hark")
                shell_open(lnk) if lnk else webbrowser.open("https://hark.com")
            elif action == "close_hark":
                n = close_windows(title_words=["hark"])
                self.status.set("Asked %d Hark window(s) to close." % n)
            elif action.startswith("open:"):
                name = action[5:].strip().lower()
                target = APPS.get(name, (name, [], []))[0]
                if name not in APPS:
                    target = find_start_shortcut(name)
                    if not target:
                        self.status.set("No app called \u201c%s\u201d in the Start menu." % name)
                        return False
                shell_open(target)
            elif action.startswith("close:"):
                name = action[6:].strip().lower()
                _, exes, titles = APPS.get(name, ("", [name + ".exe"], [name]))
                n = close_windows(title_words=titles, exes=exes)
                self.status.set("Asked %d %s window(s) to close." % (n, name))
            elif action.startswith("url:"):
                webbrowser.open(action[4:].strip())
            elif action.startswith("run:"):
                shell_open(action[4:].strip())
            else:
                return False
            return True
        except Exception as e:
            self.status.set("Could not do \u201c%s\u201d: %s" % (action, e))
            return False

    def _tick(self):
        try:
            while True:
                kind, val = self.events.get_nowait()
                if kind == "status":
                    self.status.set(val)
                elif kind == "heard":
                    text, how, conf = val
                    if how != "grammar" and conf < MIN_FREE_CONF:
                        self.add_log("\u201c%s\u201d (not sure, ignored)" % text)
                        continue
                    if how == "grammar":
                        action, extra = grammar_action(text, self.commands), None
                    else:
                        action, extra = match_command(text, self.commands)
                    if action == "type":
                        if extra:
                            self.add_log("\u201c%s\u201d \u2192 %s" % (text, describe_action(action, extra)))
                            type_text(extra)
                    elif action:
                        self.add_log("\u201c%s\u201d \u2192 %s" % (text, describe_action(action, extra)))
                        self.run_action(action, extra)
                    else:
                        self.add_log("\u201c%s\u201d (no match)" % text)
                elif kind == "typed":
                    text, conf, heard = val
                    if conf < MIN_FREE_CONF:
                        self.add_log("\u201c%s\u201d (not sure, not typed)" % (heard or text))
                    else:
                        self.add_log("\u201c%s\u201d \u2192 %s" % (heard or ("type " + text), describe_action("type", text)))
                        type_text(text)
                elif kind == "action":
                    self.add_log("face \u2192 %s" % val.replace("_", " "))
                    self.run_action(val, source="face")
                elif kind == "hotkey":
                    if val == "pause":
                        self.toggle_pause()
                    else:
                        self.face.recenter()
                        self.status.set("Recentered.")
        except queue.Empty:
            pass
        self._draw()
        self.root.after(33, self._tick)

    def _draw(self):
        with self.face.lock:
            lf = self.face.latest_frame
        if lf is None:
            return
        rgb, info = lf
        try:
            import cv2
            from PIL import Image, ImageTk
            img = cv2.resize(rgb, (480, 360))
            sx, sy = 480 / rgb.shape[1], 360 / rgb.shape[0]
            if info.get("pts"):
                for (x, y) in info["pts"][::3]:
                    cv2.circle(img, (int(x * sx), int(y * sy)), 1, (120, 220, 255), -1)
            if info.get("face"):
                nx, ny = info["nose"]
                cv2.circle(img, (int(nx * sx), int(ny * sy)), 7, (20, 184, 166), -1)
                cv2.circle(img, (int(nx * sx), int(ny * sy)), 9, (255, 255, 255), 1)
                if self.face.center is not None:
                    cx, cy = int(self.face.center[0] * 480), int(self.face.center[1] * 360)
                    cv2.drawMarker(img, (cx, cy), (255, 200, 60), cv2.MARKER_CROSS, 14, 1)
            else:
                cv2.putText(img, "Looking for your face...", (110, 340), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)
            if self.face.paused:
                cv2.putText(img, "PAUSED", (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 120, 120), 2)
            self._img_ref = ImageTk.PhotoImage(Image.fromarray(img))
            self.canvas.delete("all")
            self.canvas.create_image(0, 0, anchor="nw", image=self._img_ref)
        except Exception:
            pass

    def quit(self):
        self.face.stop()
        self.voice.stop()
        try:
            if self.hotkeys:
                self.hotkeys.stop()
        except Exception:
            pass
        self.root.after(150, self.root.destroy)

    def run(self):
        self.root.mainloop()


# ---------------------------------------------------------------- self test
def selftest(out_path):
    lines = ["version " + APP_VERSION]
    ok = True
    try:
        import numpy as np
        import cv2
        lines.append("cv2 " + cv2.__version__)
        mp, lm = make_landmarker()
        img = np.zeros((480, 640, 3), dtype=np.uint8)
        lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=img), 1)
        lm.close()
        lines.append("mediapipe " + getattr(mp, "__version__", "?") + " face landmarker loaded")
        import vosk
        vosk.SetLogLevel(-1)
        model = vosk.Model(VOSK_MODEL)
        rec = vosk.KaldiRecognizer(model, 16000)
        rec.AcceptWaveform(b"\x00\x00" * 8000)
        json.loads(rec.FinalResult())
        lines.append("vosk model loaded")
        grammar = build_grammar(DEFAULT_COMMANDS)
        assert "open hark ai" in grammar and "close hark ai" in grammar and "open notepad" in grammar
        assert "type" in grammar and "[unk]" in grammar and "right click" in grammar
        grec = vosk.KaldiRecognizer(model, 16000, json.dumps(grammar))
        grec.SetWords(True)
        grec.AcceptWaveform(b"\x00\x00" * 16000)
        parse_vosk(grec.FinalResult())
        lines.append("grammar recognizer ok (%d phrases)" % len(grammar))
        import sounddevice  # noqa: F401  (portaudio dll present)
        lines.append("sounddevice ok")
        import pynput  # noqa: F401
        from PIL import Image, ImageTk  # noqa: F401
        import tkinter  # noqa: F401
        checks = {
            "open notepad": "open:notepad", "open the notepad": "open:notepad",
            "open heart ai": "open_hark", "close hark a i": "close_hark",
            "open high day i": "open_hark", "open hi day i": "open_hark", "close high day": "close_hark",
            "open a i": "open_hark", "close ai": "close_hark", "open hawk eye": "open_hark",
            "open hark": "open_hark", "open hark ai": "open_hark", "hey hark": "open_hark",
            "open calculator": "open:calculator", "close chrome": "close:chrome", "open paint": "open:paint",
            "right click": "right_click", "double click": "double_click", "click": "click",
            "scroll down": "scroll_down", "scroll up": "scroll_up", "pause": "pause", "start": "start",
            "recenter": "recenter", "open spotify": "open:spotify", "open file explorer": "open:file explorer",
        }
        for heard, want in checks.items():
            got = match_command(heard, DEFAULT_COMMANDS)[0]
            assert got == want, "%r -> %r, wanted %r" % (heard, got, want)
        assert match_command("the weather is nice today", DEFAULT_COMMANDS)[0] is None
        assert grammar_action("open hark a i", DEFAULT_COMMANDS) == "open_hark"
        assert grammar_action("open notepad [unk]", DEFAULT_COMMANDS) == "open:notepad"
        assert grammar_action("word type resume", DEFAULT_COMMANDS) is None
        assert grammar_action("close word type", DEFAULT_COMMANDS) is None
        assert grammar_action("open hey i", DEFAULT_COMMANDS) == "open_hark"
        assert grammar_action("open hark open", DEFAULT_COMMANDS) is None
        assert grammar_action("open a", DEFAULT_COMMANDS) is None
        assert words_after('{"result": [{"word": "hi", "start": 0.5, "end": 0.8, "conf": 1}, {"word": "hello", "start": 0.9, "end": 1.2, "conf": 1}]}', 0.8) == "hello"
        assert match_command("type hello there", DEFAULT_COMMANDS) == ("type", "hello there")
        assert strip_type_word("type hello world") == "hello world"
        assert describe_action("open_hark") == "open Hark AI"
        assert parse_vosk('{"text": "open hark ai", "result": [{"word": "open", "conf": 1.0}, {"word": "hark", "conf": 0.5}]}')[1] == 0.75
        lines.append("commands ok")
    except Exception:
        ok = False
        lines.append(traceback.format_exc())
    with open(out_path, "w", encoding="utf-8") as f:
        f.write(("OK\n" if ok else "FAIL\n") + "\n".join(lines) + "\n")
    return 0 if ok else 1


def main():
    if "--selftest" in sys.argv:
        i = sys.argv.index("--selftest")
        out = sys.argv[i + 1] if len(sys.argv) > i + 1 else "facevoice_selftest.txt"
        sys.exit(selftest(out))
    App().run()


if __name__ == "__main__":
    main()
