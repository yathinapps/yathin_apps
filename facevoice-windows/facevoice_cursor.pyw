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
APP_VERSION = "1.2"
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
    "blink_sensitivity": 0.5,    # 0 (only firm blinks) .. 1 (light blinks count)
    "mouse_idle_resume": 1.5,    # seconds the real mouse must rest before face control comes back
    "double_alt_typing": True,   # double-tap Alt toggles typing mode
    "dictation_fillers": ["uh oh", "uh", "um", "umm", "oh", "hmm", "er", "ah"],
    "dictation_fillers_alone": ["like", "so", "huh"],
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
    "firefox": ("firefox", ["firefox.exe"], []),
    "powerpoint": ("powerpnt", ["powerpnt.exe"], []),
    "spotify": ("spotify:", ["spotify.exe"], []),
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
    saved = load_json(SETTINGS_FILE(), {})
    s.update(saved)
    if set(DEFAULT_SETTINGS) - set(saved):
        save_json(SETTINGS_FILE(), s)      # so new options (like dictation_fillers) are there to edit
    return s


DEFAULT_MACROS = {
    "start my day": ["open google chrome", "go to gmail", "new tab", "go to youtube"],
    "homework time": ["open notepad and type homework notes", "press enter"],
}


def default_commands_file():
    d = dict(DEFAULT_COMMANDS)
    d["macros"] = dict(DEFAULT_MACROS)
    return d


def _commands_raw():
    p = COMMANDS_FILE()
    if not os.path.exists(p):
        save_json(p, default_commands_file())
    raw = load_json(p, default_commands_file())
    if "macros" not in raw:            # 1.1 file: add the macros section once, keep the user's phrases
        raw["macros"] = dict(DEFAULT_MACROS)
        save_json(p, raw)
    return raw


def load_commands(raw=None):
    """phrase -> action. Long commands ("new tab in chrome") need no entry here."""
    raw = _commands_raw() if raw is None else raw
    return {" ".join(phrase_words(str(k))): str(v).strip() for k, v in raw.items() if isinstance(v, str)}


def load_macros(raw=None):
    """"macros": {"phrase": ["step", ...]}. A step is any command you can say ("open chrome",
    "go to youtube", "type hello"), or keys:ctrl+t, wait:1, url:<link>, run:<path>."""
    raw = _commands_raw() if raw is None else raw
    m = raw.get("macros") or {}
    out = {}
    if isinstance(m, dict):
        for k, v in m.items():
            if isinstance(v, str):
                v = [v]
            if isinstance(v, list) and v:
                out[" ".join(phrase_words(str(k)))] = [str(x) for x in v]
    return out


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
        LAST_SET[:] = [int(x), int(y), time.monotonic()]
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


# ---------------------------------------------------------------- keys and windows (1.2)
SW_MINIMIZE, SW_MAXIMIZE, SW_RESTORE, SW_SHOWNOACTIVATE = 6, 3, 9, 4
PYNPUT_KEY = {"win": "cmd", "volume_up": "media_volume_up", "volume_down": "media_volume_down",
              "volume_mute": "media_volume_mute", "media_next": "media_next", "media_previous": "media_previous",
              "control": "ctrl", "escape": "esc", "pageup": "page_up", "pagedown": "page_down"}

# app key -> exe names (lower case) and title words used to find its windows
APP_WINDOWS = {
    "chrome": (["chrome.exe"], []), "edge": (["msedge.exe"], []), "firefox": (["firefox.exe"], []),
    "notepad": (["notepad.exe"], []), "file explorer": ([], ["@CabinetWClass"]),
    "word": (["winword.exe"], []), "excel": (["excel.exe"], []), "powerpoint": (["powerpnt.exe"], []),
    "paint": (["mspaint.exe"], []), "calculator": (["calculatorapp.exe", "calculator.exe"], ["Calculator"]),
    "settings": (["systemsettings.exe"], ["Settings"]), "spotify": (["spotify.exe"], []),
    "hark": ([], ["hark"]),
}
BROWSER_EXES = ("chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "vivaldi.exe")


def send_keys(spec):
    """'ctrl+shift+t', 'f5', 'win+d', 'volume_up*5'. Uses pynput (SendInput), no PowerShell."""
    from pynput.keyboard import Controller, Key
    kb = Controller()
    spec, _, rep = spec.lower().partition("*")
    parts = spec.split("+")
    if spec.endswith("++"):
        parts = spec[:-2].split("+") + ["+"]
    parts = [p.strip() for p in parts if p.strip() or p == "+"]

    def k(name):
        name = PYNPUT_KEY.get(name, name)
        if len(name) == 1:
            return name
        return getattr(Key, name)

    mods, key = [k(p) for p in parts[:-1]], k(parts[-1])
    for _ in range(max(1, int(rep or 1))):
        for m in mods:
            kb.press(m)
        kb.press(key)
        kb.release(key)
        for m in reversed(mods):
            kb.release(m)
        time.sleep(0.03)


def type_lines(text):
    """Type text; '\\n' becomes Enter."""
    from pynput.keyboard import Controller, Key
    kb = Controller()
    for i, part in enumerate(text.split("\n")):
        if i:
            kb.press(Key.enter)
            kb.release(Key.enter)
            time.sleep(0.02)
        if part:
            kb.type(part)


def window_class(hwnd):
    b = ctypes.create_unicode_buffer(256)
    user32.GetClassNameW(hwnd, b, 256)
    return b.value


def foreground():
    if not IS_WIN:
        return None
    return user32.GetForegroundWindow() or None


def window_exe(hwnd):
    try:
        return _process_exe(hwnd)
    except Exception:
        return "", 0


def find_app_windows(app):
    """Top-level windows of an app, topmost (most recently used) first."""
    exes, titles = APP_WINDOWS.get(app, ([app + ".exe"], [app]))
    me = os.getpid()
    out = []
    for hwnd, title, exe, pid in list_windows():
        if pid == me:
            continue
        if exe and exe in exes:
            out.append(hwnd)
            continue
        for tw in titles:
            if tw.startswith("@"):
                if window_class(hwnd) == tw[1:]:
                    out.append(hwnd)
                    break
            elif re.search(r"\b%s\b" % re.escape(tw.lower()), title.lower()):
                out.append(hwnd)
                break
    return out


def focus_window(hwnd):
    """Bring a window to the front. Windows only allows this right after input, so an
    Alt key event is sent first (the usual trick); AttachThreadInput is the fallback."""
    if not IS_WIN or not hwnd:
        return False
    if user32.IsIconic(hwnd):
        user32.ShowWindow(hwnd, SW_RESTORE)
    if user32.GetForegroundWindow() == hwnd:
        return True
    user32.keybd_event(0x12, 0, 0, 0)            # Alt down
    ok = user32.SetForegroundWindow(hwnd)
    user32.keybd_event(0x12, 0, 2, 0)            # Alt up
    if not ok or user32.GetForegroundWindow() != hwnd:
        fg = user32.GetForegroundWindow()
        t1 = user32.GetWindowThreadProcessId(fg, None)
        t2 = kernel32.GetCurrentThreadId()
        user32.AttachThreadInput(t2, t1, True)
        user32.BringWindowToTop(hwnd)
        user32.SetForegroundWindow(hwnd)
        user32.AttachThreadInput(t2, t1, False)
    time.sleep(0.12)
    return user32.GetForegroundWindow() == hwnd


class PlanRunner:
    """Runs parsed plans one at a time on a worker thread (waiting for windows must not freeze the UI)."""

    def __init__(self, app):
        self.app = app
        self.q = queue.Queue()
        threading.Thread(target=self._loop, daemon=True).start()

    def run(self, plan):
        self.q.put(plan)

    def _loop(self):
        while True:
            plan = self.q.get()
            try:
                self._run(plan)
            except Exception as e:
                self.app.post_status("Could not finish the command: %s" % e)

    def _target(self, target):
        """The window an action is for: the named app's, else the last window the user used."""
        if target:
            return target
        fg = foreground()
        if fg and window_exe(fg)[1] != os.getpid():
            return fg
        return self.app.last_external

    def _ensure(self, app, new=False):
        if app == "browser":
            for b in BROWSERS:
                w = find_app_windows(b)
                if w:
                    focus_window(w[0])
                    return w[0]
            app = "edge"
        before = set(find_app_windows(app))
        if before and not new:
            focus_window(next(iter(find_app_windows(app))))
            return find_app_windows(app)[0]
        self.app.post_status("Opening %s\u2026" % APP_LABEL.get(app, app))
        if app == "hark":
            self.app.post_ui("legacy", "open_hark")
        else:
            self.app.post_ui("legacy", "open:" + app)
        end = time.time() + 5.0
        while time.time() < end:
            time.sleep(0.25)
            now = find_app_windows(app)
            fresh = [w for w in now if w not in before]
            if fresh or (now and not new and not before):
                w = (fresh or now)[0]
                time.sleep(0.4)                  # let the new window finish drawing
                focus_window(w)
                return w
        now = find_app_windows(app)
        if now:
            focus_window(now[0])
            return now[0]
        self.app.post_status("%s did not open in 5 seconds." % APP_LABEL.get(app, app))
        return None

    def _is_browser(self, hwnd):
        return bool(hwnd) and window_exe(hwnd)[0] in BROWSER_EXES

    def _run(self, plan):
        target = None
        for st in plan:
            d = st["do"]
            if d in ("app", "open_wait"):
                target = self._ensure(st["app"], new=(d == "open_wait"))
                if target is None:
                    return
                continue
            if d == "open":
                self.app.post_ui("legacy", "open_hark" if st["app"] == "hark" else "open:" + st["app"])
                continue
            if d == "close":
                self.app.post_ui("legacy", "close_hark" if st["app"] == "hark" else "close:" + st["app"])
                continue
            if d == "legacy":
                self.app.post_ui("legacy", st["action"])
                time.sleep(0.2)
                continue
            if d == "wait":
                time.sleep(min(10.0, float(st["s"])))
                continue
            hwnd = self._target(target)
            if hwnd and foreground() != hwnd:
                focus_window(hwnd)
            if d == "act":
                spec = ACTIONS[st["act"]][1]
                if spec.startswith("keys:"):
                    send_keys(spec[5:])
                elif spec == "private":
                    exe = window_exe(hwnd)[0] if hwnd else ""
                    send_keys("ctrl+shift+p" if exe == "firefox.exe" else "ctrl+shift+n")
                elif spec.startswith("scroll:"):
                    if target:
                        send_keys("page_down" if spec.endswith("down") else "page_up")
                    else:
                        mouse_scroll(-360 if spec.endswith("down") else 360)
                elif spec.startswith("win:") and hwnd:
                    op = spec[4:]
                    if window_exe(hwnd)[1] == os.getpid() and op == "close":
                        continue
                    if op == "close":
                        user32.PostMessageW(hwnd, WM_CLOSE, 0, 0)
                    else:
                        user32.ShowWindow(hwnd, {"min": SW_MINIMIZE, "max": SW_MAXIMIZE, "restore": SW_RESTORE}[op])
            elif d == "keys":
                send_keys(st["keys"])
            elif d == "press":
                send_keys(st["key"])
            elif d == "type":
                if st["text"]:
                    type_text(st["text"])
            elif d in ("goto", "search"):
                text = st["url"] if d == "goto" else st["q"]
                if self._is_browser(hwnd):
                    send_keys("ctrl+l")
                    time.sleep(0.15)
                    type_text(text)
                    time.sleep(0.05)
                    send_keys("enter")
                else:
                    import urllib.parse
                    webbrowser.open(st["url"] if d == "goto" else
                                    "https://www.google.com/search?q=" + urllib.parse.quote_plus(text))
            time.sleep(0.12)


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


# ---------------------------------------------------------------- blink state machine (pure logic)
class BlinkDetector:
    """Long blink -> click, one-eye wink -> right click. Pure logic, one reading per frame.

    Why 1.2 changed this: a fixed EAR of 0.19 was too strict for many webcams (glasses,
    dim light, narrow eyes) and both eyes had to pass on their own, so a slightly
    uneven blink never counted. Now:
      * the open-eye EAR is measured for each person (calibration) and "closed" is a
        share of it, set by the blink sensitivity slider;
      * the blendshape score (eyeBlinkLeft/Right) is an OR, and the two eyes are
        averaged for a blink;
      * a short loss of the face (<= lost_grace) keeps the timer running (it fires on the
        next frame that sees the eyes still closed, never while the face is lost);
      * a reopen needs 2 open frames (or 0.1 s), so one noisy frame does not reset it.
    The caller freezes the cursor while `freeze` is true and clicks at the
    position from just before the eyes started closing.
    """

    def __init__(self, hold=0.5, sensitivity=0.5, lost_grace=0.4, cooldown=0.6, abs_ear=0.19,
                 wink=True):
        self.hold, self.sensitivity, self.lost_grace = hold, sensitivity, lost_grace
        self.cooldown, self.abs_ear, self.wink = cooldown, abs_ear, wink
        self.baseline = None
        self.cal_until = None
        self.cal_start = None
        self.cal_samples = []
        self.reset()
        self.last_fire = -99.0
        self.last_update = None

    def reset(self):
        self.state = "open"          # open | closed | wink
        self.since = None
        self.fired = False
        self.open_frames = 0
        self.open_since = None
        self.last_face = None
        self.reopened_at = -99.0

    def start_calibration(self, t, seconds=2.0):
        self.cal_until = t + seconds
        self.cal_start = t
        self.cal_samples = []

    @property
    def calibrating(self):
        return self.cal_until is not None

    def thresholds(self):
        s = min(max(float(self.sensitivity), 0.0), 1.0)
        ratio = 0.5 + 0.25 * s            # share of the open-eye EAR that counts as closed (0.625 at 0.5)
        bs_thr = 0.65 - 0.3 * s           # blendshape score that counts as closed (0.50 at 0.5)
        thr = self.baseline * ratio if self.baseline else self.abs_ear
        return thr, bs_thr

    def _calibrate(self, t, ear, bmax):
        if bmax < 0.35 and ear > 0.08:
            self.cal_samples.append(ear)
        if t < self.cal_until or (len(self.cal_samples) < 5 and t - self.cal_start < 8.0):
            return                                   # slow camera / eyes closed: keep going until 5 open-eye frames
        self.cal_until = None
        if len(self.cal_samples) >= 5:
            v = sorted(self.cal_samples)[len(self.cal_samples) // 2]
            if 0.12 <= v <= 0.6:
                self.baseline = v

    def update(self, t, face, ear_l=0.0, ear_r=0.0, bl_l=0.0, bl_r=0.0):
        """Returns dict: click (None|'click'|'right_click'), eyes ('open'|'closed'|'wink'|'no face'),
        progress 0..1, freeze (bool), started (eyes just began to close)."""
        out = {"click": None, "eyes": self.state, "progress": 0.0, "freeze": False, "started": False}
        if self.last_update is not None and t - self.last_update > max(self.lost_grace, 1.0) and self.state != "open":
            self.reset()                                 # no frames for a while: only count time we saw
        self.last_update = t
        if not face:
            if self.state != "open" and self.last_face is not None and t - self.last_face <= self.lost_grace:
                reading = self.state                       # short tracking gap: keep counting
            else:
                if self.state != "open":
                    self.reset()
                out["eyes"] = "no face"
                return out
        else:
            self.last_face = t
            ear = (ear_l + ear_r) / 2.0
            if self.cal_until is not None:
                self._calibrate(t, ear, max(bl_l, bl_r))
            thr, bst = self.thresholds()
            if self.state == "closed":                    # hysteresis: easier to stay closed
                thr_c, bst_c = thr * 1.15, bst - 0.1
            else:
                thr_c, bst_c = thr, bst
            both = ear < thr_c or min(bl_l, bl_r) > bst_c or (
                (ear_l < thr_c or bl_l > bst_c) and (ear_r < thr_c or bl_r > bst_c))
            reading = "closed" if both else "open"
            if not both and self.wink:
                lc, rc = ear_l < thr or bl_l > bst, ear_r < thr or bl_r > bst
                lo = ear_l > thr * 1.25 and bl_l < bst - 0.15
                ro = ear_r > thr * 1.25 and bl_r < bst - 0.15
                if (lc and ro) or (rc and lo):
                    reading = "wink"
        # state transitions
        if reading == "open":
            if self.state != "open":
                self.open_frames += 1
                if self.open_since is None:
                    self.open_since = t
                if self.open_frames >= 2 or t - self.open_since >= 0.1:
                    self.state, self.since, self.fired = "open", None, False
                    self.reopened_at = t
            self.open_frames = 0 if self.state == "open" else self.open_frames
        else:
            self.open_frames, self.open_since = 0, None
            if self.state == "open":
                self.state, self.since, self.fired = reading, t, False
                out["started"] = True
            elif self.state == "wink" and reading == "closed":
                self.state = "closed"                     # a wink that became a full blink keeps its start
            elif self.state == "closed" and reading == "wink":
                pass                                      # one eye opening first: still the same blink
        out["eyes"] = self.state
        if self.state in ("closed", "wink") and self.since is not None:
            el = t - self.since
            out["progress"] = min(1.0, el / self.hold) if self.hold > 0 else 1.0
            if not self.fired and el >= self.hold and t - self.last_fire >= self.cooldown and face and not self.calibrating:
                self.fired = True
                self.last_fire = t
                out["click"] = "click" if self.state == "closed" else "right_click"
        out["freeze"] = self.state != "open" or t - self.reopened_at < 0.15
        return out


def run_blink_trace(trace, **kw):
    """trace: list of (t, face, ear_l, ear_r, bl_l, bl_r). Returns (clicks, detector)."""
    d = BlinkDetector(**kw)
    clicks = []
    for row in trace:
        r = d.update(*row)
        if r["click"]:
            clicks.append((round(row[0], 2), r["click"]))
    return clicks, d


def blink_trace(segments, fps=30.0, t0=0.0):
    """segments: list of (seconds, reading) where reading is a 4-tuple (ear_l, ear_r, bl_l, bl_r)
    or None for 'no face'. Returns a trace for run_blink_trace."""
    out, t = [], t0
    for secs, rd in segments:
        n = max(1, int(round(secs * fps)))
        for _ in range(n):
            out.append((t, rd is not None) + (tuple(rd) if rd else (0.0, 0.0, 0.0, 0.0)))
            t += 1.0 / fps
    return out


# MediaPipe Face Landmarker readings measured on photos (see selftest): (ear_l, ear_r, blink_l, blink_r)
EYES_OPEN = (0.351, 0.360, 0.028, 0.011)
EYES_CLOSED = (0.028, 0.030, 0.751, 0.670)
EYES_HALF = (0.19, 0.20, 0.35, 0.30)
# a weak, uneven closure (dim light / glasses): what v1.1's fixed rule missed
WEAK_OPEN = (0.30, 0.31, 0.05, 0.04)
WEAK_CLOSED = (0.17, 0.205, 0.55, 0.42)
WINK_LEFT = (0.05, 0.36, 0.72, 0.03)


def old_blink_clicks(trace, hold=0.5, thr=0.19):
    """v1.1 rule, kept only to show the difference in tests."""
    since, clicks = None, []
    for t, face, el, er, bl, br in trace:
        if not face:
            continue
        both = (el < thr or bl > 0.6) and (er < thr or br > 0.6)
        if both:
            if since is None:
                since = t
            elif t - since >= hold:
                clicks.append(round(t, 2))
                since = t + 99
        else:
            since = None
    return clicks


# ---------------------------------------------------------------- manual mouse override (pure logic)
class MouseGuard:
    """Pauses face control while the real mouse/touchpad is used; resumes after `idle` seconds."""

    def __init__(self, idle=1.5):
        self.idle = idle
        self.last = None
        self.paused = False

    def physical(self, t):
        """A real (not injected) mouse event. Returns True when this starts a pause."""
        self.last = t
        if not self.paused:
            self.paused = True
            return True
        return False

    def check(self, t):
        """'active', 'paused' or 'resumed' (once, when the mouse has been idle long enough)."""
        if self.paused and self.last is not None and t - self.last >= self.idle:
            self.paused = False
            return "resumed"
        return "paused" if self.paused else "active"


LAST_SET = [None, None, 0.0]   # x, y, time of our own last SetCursorPos


def is_own_move(x, y, t, injected):
    """Mouse-hook events that our own SetCursorPos / mouse_event made are not the user's hand."""
    if injected:
        return True
    lx, ly, lt = LAST_SET
    return lx is not None and abs(x - lx) <= 2 and abs(y - ly) <= 2 and t - lt < 0.25


# ---------------------------------------------------------------- double-Alt detector (pure logic)
class DoubleTap:
    """Two quick taps of one key (Alt) with no other key in between."""

    def __init__(self, window=0.4):
        self.window = window
        self.down_at = None
        self.tainted = False
        self.last_tap = None

    def key_down(self, is_target, t):
        if not is_target:
            self.last_tap = None
            if self.down_at is not None:
                self.tainted = True               # Alt+Tab and friends are not taps
            return False
        if self.down_at is None:                  # ignore key auto-repeat
            self.down_at = t
            self.tainted = False
        return False

    def key_up(self, is_target, t):
        if not is_target or self.down_at is None:
            return False
        held, self.down_at = t - self.down_at, None
        if self.tainted or held > self.window:
            self.last_tap, self.tainted = None, False
            return False
        if self.last_tap is not None and t - self.last_tap <= self.window + 0.15 and \
                (t - held) - self.last_tap <= self.window:
            self.last_tap = None
            return True
        self.last_tap = t
        return False


# ---------------------------------------------------------------- dictation text (pure logic)
DEFAULT_FILLERS = ["uh oh", "uh", "um", "umm", "oh", "hmm", "er", "ah"]
DEFAULT_FILLERS_ALONE = ["like", "so", "huh"]   # removed only when the whole utterance is filler
SPOKEN_PUNCT = [
    ("new paragraph", "\n\n"), ("new line", "\n"), ("next line", "\n"), ("full stop", "."), ("period", "."),
    ("comma", ","), ("karma", ","), ("coma", ","), ("goma", ","),   # the small model often hears "comma" as these
    ("question mark", "?"), ("exclamation mark", "!"), ("exclamation point", "!"),
]


class DictationFormatter:
    """Turns recognized words into typed text: spoken punctuation, capitals, spaces between utterances."""

    def __init__(self, fillers=None, fillers_alone=None):
        self.fillers = [f.lower().strip() for f in (fillers if fillers is not None else DEFAULT_FILLERS) if f.strip()]
        self.fillers_alone = [f.lower().strip() for f in (fillers_alone if fillers_alone is not None else DEFAULT_FILLERS_ALONE) if f.strip()]
        self.cap_next = True
        self.need_space = False

    def format(self, text):
        t = " " + re.sub(r"[^a-z0-9' ]", " ", text.lower()) + " "
        t = re.sub(r"\s+", " ", t)
        rest = t
        for f in sorted(self.fillers + self.fillers_alone, key=len, reverse=True):
            rest = rest.replace(" " + f + " ", " ")
        if not rest.strip():
            return ""
        for f in sorted(self.fillers, key=len, reverse=True):
            while " " + f + " " in t:
                t = t.replace(" " + f + " ", " ")
        for phrase, mark in SPOKEN_PUNCT:
            t = t.replace(" " + phrase + " ", " \x00%s\x00 " % mark)
        out = []
        for tok in re.findall(r"\x00[^\x00]*\x00|\S+", t):
            if tok.startswith("\x00"):
                mark = tok.strip("\x00")
                out.append(mark)
                if mark in ".?!" or "\n" in mark:
                    self.cap_next = True
                self.need_space = "\n" not in mark
                continue
            w = tok
            if w == "i" or w.startswith("i'"):
                w = "I" + w[1:]
            if self.cap_next:
                w = w[:1].upper() + w[1:]
                self.cap_next = False
            out.append((" " if self.need_space else "") + w)
            self.need_space = True
        return "".join(out)


def is_stop_typing(text):
    t = " ".join(re.sub(r"[^a-z ]", " ", text.lower()).split())
    if not t:
        return False, ""
    for tail in ("stop typing", "stop typing mode", "exit typing", "exit typing mode", "stop dictation"):
        if t == tail:
            return True, ""
        if t.endswith(" " + tail):
            return True, t[: -len(tail)].strip()
    return difflib.SequenceMatcher(None, t, "stop typing").ratio() >= 0.85, ""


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
        self.anchor = None            # cursor position that the centre nose maps to (direct mode)
        self.fx, self.fy = OneEuro(), OneEuro()
        self.latest_frame = None
        self.lock = threading.Lock()
        self.recenter_flag = True
        self.mouth_since = None
        self.last_click = 0.0
        self.dwell_anchor = None
        self.dwell_since = None
        self.dwell_done = False
        self.fps = 0.0
        self._mouth_stage = 0
        self.blink = BlinkDetector()
        self.blink_info = {"eyes": "no face", "progress": 0.0}
        self.calibrate_flag = True
        self.history = []             # (time, cursor x, y) for the last ~0.6 s
        self.frozen_at = None         # cursor position held while the eyes are closed
        self.guard = MouseGuard(float(app.settings.get("mouse_idle_resume", 1.5)))
        self.mouse_paused = False

    def start(self):
        if self.running:
            return
        self.running = True
        self.calibrate_flag = True
        self.thread = threading.Thread(target=self._loop, daemon=True)
        self.thread.start()

    def stop(self):
        self.running = False

    def recenter(self):
        self.recenter_flag = True

    def calibrate(self):
        self.calibrate_flag = True

    def physical_mouse(self):
        """Called from the mouse hook for real mouse/touchpad input."""
        if self.guard.physical(time.monotonic()):
            self.app.post_status("Mouse in use \u2014 face paused")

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
        self.app.post_status("Camera on. Keep your eyes open for 2 seconds (blink calibration), then look at the middle of the screen.")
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
            s = self.app.settings
            self.blink.hold = float(s.get("blink_hold", 0.5))
            self.blink.sensitivity = float(s.get("blink_sensitivity", 0.5))
            self.blink.abs_ear = float(s.get("ear_threshold", 0.19))
            self.blink.wink = bool(s.get("wink_right_click", True))
            self.blink.cooldown = float(s.get("cooldown", 0.9))
            self.guard.idle = float(s.get("mouse_idle_resume", 1.5))
            if self.calibrate_flag:
                self.calibrate_flag = False
                self.blink.start_calibration(now, 2.0)
            h, w = rgb.shape[:2]
            info = {"face": False}
            active = not self.paused and self.app.face_on
            gs = self.guard.check(now)
            if gs == "resumed":
                # re-anchor where the user left the cursor so it does not jump back
                self.recenter_flag = True
                self.anchor = get_cursor()
                vx_acc = vy_acc = 0.0
                self.fx.reset(); self.fy.reset()
                self.history = []
                self.app.post_status("Face control on again.")
            self.mouse_paused = gs == "paused"
            if res.face_landmarks:
                lms = res.face_landmarks[0]
                pts = [(l.x * w, l.y * h) for l in lms]
                nx, ny = lms[1].x, lms[1].y
                sx, sy = self.fx(nx, now), self.fy(ny, now)
                if self.recenter_flag or self.center is None:
                    self.center = (sx, sy)
                    self.recenter_flag = False
                info = {"face": True, "nose": (int(nx * w), int(ny * h)), "pts": pts if s.get("show_mesh") else None}
                ear_r, ear_l = eye_ratio(pts, RIGHT_EYE), eye_ratio(pts, LEFT_EYE)
                mar = mouth_ratio(pts)
                bs = {}
                if res.face_blendshapes:
                    bs = {c.category_name: c.score for c in res.face_blendshapes[0]}
                bl, br = bs.get("eyeBlinkLeft", 0.0), bs.get("eyeBlinkRight", 0.0)
                info.update(ear=(ear_l + ear_r) / 2, mar=mar, bl=max(bl, br))
                b = self.blink.update(now, True, ear_l, ear_r, bl, br)
            else:
                b = self.blink.update(now, False)
                mar, bs = 0.0, {}
            thr, bst = self.blink.thresholds()
            b.update(thr=thr, bst=bst, baseline=self.blink.baseline, calibrating=self.blink.calibrating)
            self.blink_info = b
            if active and not self.mouse_paused:
                mode = s.get("click_mode", "long blink")
                freeze = b["freeze"] and mode == "long blink" or (b["freeze"] and b["eyes"] == "wink")
                if b["started"]:
                    # the eyelids start to drop (and the head dips) a little before "closed" is seen:
                    # go back to where the cursor was ~0.15 s earlier and hold it there
                    old = [p for p in self.history if p[0] <= now - 0.15]
                    self.frozen_at = (old[-1][1], old[-1][2]) if old else get_cursor()
                    if mode == "long blink" or b["eyes"] == "wink":
                        set_cursor(*self.frozen_at)
                if freeze and self.frozen_at:
                    set_cursor(*self.frozen_at)
                elif info["face"]:
                    self.frozen_at = None
                    vx_acc, vy_acc = self._move(sx, sy, sw, sh, vx_acc, vy_acc)
                cx, cy = get_cursor()
                self.history.append((now, cx, cy))
                self.history = [p for p in self.history if p[0] >= now - 0.6]
                if b["click"] and (b["click"] == "right_click" or mode == "long blink") and self._can_click(now):
                    if self.frozen_at:
                        set_cursor(*self.frozen_at)
                    self._do_click(b["click"], now)
                if info["face"]:
                    self._other_clicks(mode, mar, bs, now)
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
            ax, ay = self.anchor if self.anchor else (sw / 2, sh / 2)
            tx = ax + dx * gain * sw
            ty = ay + dy * gain * sh * 1.3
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

    def _other_clicks(self, mode, mar, bs, now):
        s = self.app.settings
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


def heard_from_grammar(raw, free_raw_fn, parses=None, short_raw_fn=None):
    """One grammar-recognizer result -> ("skip", None) | ("dictate", None) | ("heard", (text, how, conf, grammar)).
    free_raw_fn() decodes the same audio with the free recognizer (only called when needed).
    parses(text) -> bool: when the grammar's words are not a command but the free decode is, the free one wins
    (the bigger 1.2 grammar sometimes turns "type hello world" into "tab power word").
    short_raw_fn() decodes it with the small 1.1 grammar (only the short phrases); in noise that one is
    better at one- and two-word commands, so it is the last try."""
    cache = []

    def free_raw():
        if not cache:
            cache.append(free_raw_fn())
        return cache[0]

    text, conf = parse_vosk(raw)
    words = text.split()
    real = [w for w in words if w != "[unk]"]
    if not real:
        return "skip", None                     # noise or speech that is not a command
    if real in (["type"], ["write"]) and len(words) == 1:
        return "dictate", None
    res = (" ".join(real), "grammar", conf, text)
    needs_free = "[unk]" in words or any(w in ("type", "write", "search", "google", "find", "go", "open", "switch",
                                               "close", "press", "visit", "look") for w in real)
    if needs_free:
        fraw = free_raw()
        ftext, fconf = parse_vosk(fraw)
        merged = merge_heard(result_words(raw), result_words(fraw))
        if merged.strip() in ("type", "write"):
            return "dictate", None
        if merged != " ".join(real):
            res = (merged, "mixed", min(conf, fconf) if ftext else conf, text)
    def guess(plan):     # "open <something not in the app list>" is only a Start-menu guess
        return len(plan) == 1 and plan[0]["do"] == "legacy" and plan[0]["action"].startswith("open:") and \
            plan[0]["action"][5:] not in APPS

    plan = parses(res[0]) if parses is not None else True
    if parses is not None and (not plan or guess(plan)):
        if not plan:
            ftext, fconf = parse_vosk(free_raw())
            if ftext and fconf >= MIN_FREE_CONF and parses(ftext):
                return "heard", (ftext, "free", fconf, text)
        if short_raw_fn is not None:
            sraw = short_raw_fn()
            stext, sconf = parse_vosk(sraw)
            swords = stext.split()
            sreal = [w for w in swords if w != "[unk]"]
            if sreal and sreal[0] in ("type", "write"):
                merged = merge_heard(result_words(sraw), result_words(free_raw()))
                if merged.split()[1:] and parses(merged):
                    return "heard", (merged, "mixed", sconf, stext)
            elif sreal and parses(" ".join(sreal)) and not guess(parses(" ".join(sreal))) and \
                    len(parse_vosk(free_raw())[0].split()) <= len(sreal) + 1:
                # (a long free-text sentence squeezed into a short phrase is ordinary talk, not a command)
                return "heard", (" ".join(sreal), "grammar", sconf, stext)
    return "heard", res


def plan_for_heard(text, how, conf, commands, macros):
    """Heard text -> (plan or None, reason). Same rules the app uses."""
    if how == "free" and conf < MIN_FREE_CONF:
        return None, "not sure"
    if how == "mixed" and conf < MIN_MIXED_CONF:
        return None, "not sure"
    plan = parse_command(text, commands, macros)
    if plan is None and how == "grammar":
        a = grammar_action(text, commands)
        plan = [{"do": "legacy", "action": a}] if a else None
    if not plan:
        return None, "no match"
    if len(plan) == 1 and plan[0]["do"] == "type" and not plan[0]["text"]:
        return None, "no text"
    return plan, "ok"


MIN_MIXED_CONF = 0.4


class VoiceListener:
    """Command grammar for commands (long ones too); free dictation for the words inside
    them (type / search / go to <site>) and for typing mode."""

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
                r = vosk.KaldiRecognizer(model, rate, json.dumps(command_grammar(self.app.commands, self.app.macros)))
                r.SetWords(True)
                return r
            except Exception:
                return None

        def make_short_rec():
            try:
                return vosk.KaldiRecognizer(model, rate, json.dumps(build_grammar(self.app.commands)))
            except Exception:
                return None

        cmd_rec = make_cmd_rec()
        short_rec = make_short_rec()
        free_rec = vosk.KaldiRecognizer(model, rate)
        free_rec.SetWords(True)
        q = queue.Queue()
        buf = []            # audio of the utterance in progress (for re-decoding)
        mode = "command"    # command | dictate (one utterance after "type") | typing (typing mode)
        dict_since = 0.0

        def cb(indata, frames, t, status):
            q.put(bytes(indata))

        def short_decode(audio):
            short_rec.Reset()
            short_rec.AcceptWaveform(audio)
            return short_rec.FinalResult()

        def free_decode(audio):
            free_rec.Reset()
            free_rec.AcceptWaveform(audio)
            raw = free_rec.FinalResult()
            return parse_vosk(raw) + (raw,)

        ready = "Listening. Try \u201copen new tab in google chrome\u201d, \u201copen Hark AI\u201d or \u201cclick\u201d."
        try:
            with sd.RawInputStream(samplerate=rate, blocksize=4000, dtype="int16", channels=1, callback=cb):
                self.app.post_status(ready if cmd_rec else "Listening (free mode).")
                while self.running:
                    if self.rebuild:
                        self.rebuild = False
                        cmd_rec = make_cmd_rec()
                        short_rec = make_short_rec()
                        buf = []
                    want_typing = bool(self.app.typing_mode)
                    if want_typing and mode != "typing":
                        mode = "typing"
                        free_rec.Reset()
                        buf = []
                    elif not want_typing and mode == "typing":
                        mode = "command"
                        free_rec.Reset()
                        if cmd_rec:
                            cmd_rec.Reset()
                    try:
                        data = q.get(timeout=0.3)
                    except queue.Empty:
                        continue

                    if mode == "typing":
                        if free_rec.AcceptWaveform(data):
                            text, conf = parse_vosk(free_rec.Result())
                            if text:
                                self.app.post_dictation(text, conf)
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

                    if cmd_rec is None:   # grammar unavailable: free dictation for everything
                        if free_rec.AcceptWaveform(data):
                            text, conf = parse_vosk(free_rec.Result())
                            if text:
                                self.app.post_heard(text, "free", conf)
                        continue

                    buf.append(data)
                    if not cmd_rec.AcceptWaveform(data):
                        if len(buf) > 60:          # keep at most ~15 s
                            del buf[:-60]
                        continue
                    raw = cmd_rec.Result()
                    text, conf = parse_vosk(raw)
                    audio, buf = b"".join(buf), []
                    kind, val = heard_from_grammar(raw, lambda: free_decode(audio)[2],
                                                   lambda t: parse_command(t, self.app.commands, self.app.macros),
                                                   (lambda: short_decode(audio)) if short_rec else None)
                    if kind == "dictate":
                        mode, dict_since = "dictate", time.time()
                        free_rec.Reset()
                        self.app.post_status("Listening for text to type\u2026")
                    elif kind == "heard":
                        self.app.post_heard(*val)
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


# ---------------------------------------------------------------- long commands (pure logic)
# Spoken app names -> app key. Longest names are matched first.
APP_ALIASES = {
    "google chrome": "chrome", "chrome": "chrome", "chrome browser": "chrome",
    "microsoft edge": "edge", "edge": "edge", "edge browser": "edge",
    "firefox": "firefox",
    "notepad": "notepad", "note pad": "notepad",
    "file explorer": "file explorer", "files explorer": "file explorer", "explorer": "file explorer",
    "microsoft word": "word", "word": "word",
    "microsoft excel": "excel", "excel": "excel",
    "powerpoint": "powerpoint", "power point": "powerpoint", "microsoft powerpoint": "powerpoint",
    "paint": "paint", "microsoft paint": "paint",
    "calculator": "calculator", "settings": "settings", "spotify": "spotify",
    "hark ai": "hark", "hark a i": "hark", "hark": "hark",
}
APP_LABEL = {"chrome": "Chrome", "edge": "Edge", "firefox": "Firefox", "notepad": "Notepad",
             "file explorer": "File Explorer", "word": "Word", "excel": "Excel", "powerpoint": "PowerPoint",
             "paint": "Paint", "calculator": "Calculator", "settings": "Settings", "spotify": "Spotify",
             "hark": "Hark AI"}
BROWSERS = ("chrome", "edge", "firefox")

SITES = {
    "youtube": "https://www.youtube.com", "you tube": "https://www.youtube.com",
    "google": "https://www.google.com", "gmail": "https://mail.google.com", "g mail": "https://mail.google.com",
    "google maps": "https://maps.google.com", "maps": "https://maps.google.com",
    "hark": "https://hark.com", "hark ai": "https://hark.com", "hark a i": "https://hark.com",
    "yathin looops": "https://yathinlooops.pages.dev/", "yathin loops": "https://yathinlooops.pages.dev/",
    "looops": "https://yathinlooops.pages.dev/",
    "wikipedia": "https://www.wikipedia.org", "amazon": "https://www.amazon.com", "netflix": "https://www.netflix.com",
    "github": "https://github.com", "reddit": "https://www.reddit.com", "weather": "https://weather.com",
    "news": "https://news.google.com", "google news": "https://news.google.com",
}

# action key -> (phrases, step). Steps: keys:<combo>, win:<min|max|restore|close>, scroll:<up|down>,
# private (new private window for the target browser), legacy:<old action>.
ACTIONS = {
    "new_tab": (["new tab", "open new tab", "open tab", "another tab", "open another tab", "add tab", "add new tab"], "keys:ctrl+t"),
    "close_tab": (["close tab", "close current tab", "close that tab"], "keys:ctrl+w"),
    "reopen_tab": (["reopen tab", "reopen closed tab", "reopen last tab", "open closed tab", "open last closed tab",
                    "bring back tab", "restore tab", "restore closed tab"], "keys:ctrl+shift+t"),
    "next_tab": (["next tab", "go to next tab", "switch tab"], "keys:ctrl+tab"),
    "prev_tab": (["previous tab", "go to previous tab", "last tab"], "keys:ctrl+shift+tab"),
    "new_window": (["new window", "open new window", "another window"], "keys:ctrl+n"),
    "private_window": (["incognito", "incognito window", "new incognito window", "open incognito",
                        "open incognito window", "incognito tab", "new incognito tab", "open incognito tab",
                        "incognito mode", "private window", "new private window", "open private window",
                        "inprivate window", "private mode"], "private"),
    "refresh": (["refresh", "reload", "refresh page", "reload page", "refresh tab", "reload tab"], "keys:f5"),
    "back": (["go back", "back", "previous page", "go to previous page", "back page"], "keys:alt+left"),
    "forward": (["go forward", "forward", "next page", "go to next page"], "keys:alt+right"),
    "address_bar": (["address bar", "go to address bar", "focus address bar"], "keys:ctrl+l"),
    "zoom_in": (["zoom in", "make it bigger", "bigger"], "keys:ctrl+="),
    "zoom_out": (["zoom out", "make it smaller", "smaller"], "keys:ctrl+-"),
    "zoom_reset": (["reset zoom", "normal zoom", "actual size"], "keys:ctrl+0"),
    "scroll_up": (["scroll up", "page up", "move up"], "scroll:up"),
    "scroll_down": (["scroll down", "page down", "move down"], "scroll:down"),
    "scroll_top": (["scroll to top", "go to top", "top of page", "scroll top", "back to top"], "keys:ctrl+home"),
    "scroll_bottom": (["scroll to bottom", "go to bottom", "bottom of page", "scroll bottom", "go to end"], "keys:ctrl+end"),
    "copy": (["copy", "copy that", "copy it", "copy text"], "keys:ctrl+c"),
    "paste": (["paste", "paste that", "paste it", "paste here"], "keys:ctrl+v"),
    "cut": (["cut", "cut that", "cut it"], "keys:ctrl+x"),
    "undo": (["undo", "undo that"], "keys:ctrl+z"),
    "redo": (["redo", "redo that"], "keys:ctrl+y"),
    "save": (["save", "save file", "save it", "save document", "save that"], "keys:ctrl+s"),
    "select_all": (["select all", "select everything"], "keys:ctrl+a"),
    "find": (["find", "find on page", "find in page", "search page", "search in page"], "keys:ctrl+f"),
    "minimize": (["minimize", "minimize window", "minimise", "minimise window"], "win:min"),
    "maximize": (["maximize", "maximize window", "maximise", "maximise window", "full screen window", "make window bigger"], "win:max"),
    "restore": (["restore", "restore window", "restore down"], "win:restore"),
    "close_window": (["close window", "close that window", "close app", "close program"], "win:close"),
    "show_desktop": (["show desktop", "go to desktop", "minimize all", "minimize everything"], "keys:win+d"),
    "volume_up": (["volume up", "turn volume up", "turn up volume", "louder", "raise volume", "increase volume"], "keys:volume_up*5"),
    "volume_down": (["volume down", "turn volume down", "turn down volume", "quieter", "lower volume", "decrease volume"], "keys:volume_down*5"),
    "mute": (["mute", "mute volume", "mute sound", "sound off", "sound on", "mute audio"], "keys:volume_mute"),
    "play_pause": (["play", "play music", "pause music", "play video", "pause video", "play pause", "resume music",
                    "pause media", "play media", "resume video", "pause song", "play song"], "keys:media_play_pause"),
    "next_track": (["next song", "skip song"], "keys:media_next"),
    "prev_track": (["previous song", "last song"], "keys:media_previous"),
    "screenshot": (["screenshot", "take screenshot", "screen shot", "take screen shot", "snip", "snipping tool"], "keys:win+shift+s"),
    "enter": (["press enter", "enter", "hit enter"], "keys:enter"),
}
ACTION_LABEL = {"keys:ctrl+=": "Ctrl+Plus", "keys:volume_up*5": "Volume up", "keys:volume_down*5": "Volume down",
                "keys:volume_mute": "Mute", "keys:media_play_pause": "Play/Pause", "keys:media_next": "Next track",
                "keys:media_previous": "Previous track", "private": "new private window",
                "win:min": "minimize", "win:max": "maximize", "win:restore": "restore", "win:close": "close window",
                "scroll:up": "scroll up", "scroll:down": "scroll down"}

KEY_NAMES = {
    "enter": "enter", "return": "enter", "escape": "esc", "esc": "esc", "tab": "tab", "space": "space",
    "spacebar": "space", "space bar": "space", "back space": "backspace", "delete": "delete", "home": "home",
    "end": "end", "page up": "page_up", "page down": "page_down", "up": "up", "down": "down", "left": "left",
    "right": "right", "up arrow": "up", "down arrow": "down", "left arrow": "left", "right arrow": "right",
    "windows": "win", "windows key": "win", "start key": "win", "caps lock": "caps_lock", "insert": "insert",
    "print screen": "print_screen", "control": "ctrl", "shift": "shift", "alt": "alt",
}
for _i in range(1, 13):
    KEY_NAMES["f %d" % _i] = "f%d" % _i
    KEY_NAMES["f%d" % _i] = "f%d" % _i
_NUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
        "ten": 10, "eleven": 11, "twelve": 12}
for _w, _n in _NUM.items():
    KEY_NAMES["f " + _w] = "f%d" % _n

LEAD_FILLERS = ["please", "hey computer", "hey", "okay", "ok", "can you please", "could you please", "can you",
                "could you", "would you", "will you", "i want to", "i want you to", "i'd like to", "i would like to",
                "let's", "lets", "just", "now", "go ahead and", "and", "then", "uh", "um", "so"]
TAIL_FILLERS = ["please", "for me", "now", "thanks", "thank you"]
TYPE_SOUNDALIKES = {"tight", "tied", "tie", "typed", "types", "pipe", "taip", "type's"}
DROP_WORDS = {"the", "a", "an", "this", "current", "my", "that", "it"}   # ignored when matching action phrases
VERBS = {"open", "close", "go", "search", "type", "write", "press", "switch", "scroll", "zoom", "new", "reopen",
         "refresh", "reload", "copy", "paste", "cut", "undo", "redo", "save", "select", "find", "minimize",
         "minimise", "maximize", "maximise", "restore", "show", "volume", "mute", "play", "pause", "take",
         "screenshot", "click", "double", "right", "left", "next", "previous", "turn", "look", "bring", "visit",
         "navigate", "google", "hit", "skip", "focus"}
PREPS = ("in", "on", "inside", "using", "with", "from", "into")
SLOT_FREE = {"type", "write", "search", "google", "find", "look up", "search for", "go to", "visit",
             "navigate to", "switch to", "open", "close", "press", "bring up", "focus"}


def clean_words(text):
    t = text.lower().replace("[unk]", " ")
    t = re.sub(r"[^a-z0-9' ]", " ", t)
    return t.split()


def strip_fillers(words):
    w = list(words)
    changed = True
    while changed and w:
        changed = False
        for f in sorted(LEAD_FILLERS, key=len, reverse=True):
            fw = f.split()
            if w[:len(fw)] == fw and len(w) > len(fw):
                w = w[len(fw):]
                changed = True
                break
        for f in sorted(TAIL_FILLERS, key=len, reverse=True):
            fw = f.split()
            if w[-len(fw):] == fw and len(w) > len(fw):
                w = w[:-len(fw)]
                changed = True
                break
    return w


def _canon(words):
    # small words are ignored inside a phrase ("close this tab"), never in front of it ("my louder")
    return " ".join(x for i, x in enumerate(words) if i == 0 or x not in DROP_WORDS)


_PHRASE_INDEX = {}
for _k, (_ps, _step) in ACTIONS.items():
    for _p in _ps:
        _PHRASE_INDEX[_canon(_p.split())] = _k


def match_app(words):
    """Exact or close app name -> app key, else None."""
    s = " ".join(x for x in words if x not in ("the", "app", "application", "program", "window", "browser"))
    if not s:
        if words and words[-1] == "browser":
            return "browser"
        return None
    if s in APP_ALIASES:
        return APP_ALIASES[s]
    hit = difflib.get_close_matches(s, list(APP_ALIASES), n=1, cutoff=0.8)
    if hit:
        return APP_ALIASES[hit[0]]
    sq = re.sub(r"[^a-z]", "", s)
    if difflib.SequenceMatcher(None, sq, "harkai").ratio() >= 0.75:
        return "hark"
    return None


SITE_NAME = {}
for _name, _url in SITES.items():
    SITE_NAME.setdefault(_url, _name)
SITE_NAME[SITES["yathin looops"]] = "yathin looops"


def match_site(words):
    s = " ".join(x for x in words if x not in ("the", "website", "site", "page", "dot", "com"))
    raw = " ".join(words)
    if s in SITES:
        return SITES[s], SITE_NAME[SITES[s]]
    m = re.match(r"^([a-z0-9-]+(?: [a-z0-9-]+)?) dot (com|org|net|dev|io|in|co|edu|gov|ai|app)$", raw)
    if m:
        host = m.group(1).replace(" ", "") + "." + m.group(2)
        return "https://" + host, host
    sq = re.sub(r"[^a-z]", "", s)
    if sq and (difflib.SequenceMatcher(None, sq, "yathinlooops").ratio() >= 0.7 or ("loops" in s and len(words) <= 3)):
        return SITES["yathin looops"], "yathin looops"
    hit = difflib.get_close_matches(s, list(SITES), n=1, cutoff=0.85)
    if hit:
        return SITES[hit[0]], SITE_NAME[SITES[hit[0]]]
    return None, None


def match_key(words):
    s = " ".join(words)
    if s in KEY_NAMES:
        return KEY_NAMES[s]
    if len(s) == 1 and s.isalnum():
        return s
    m = re.match(r"^(control|ctrl|alt|shift|windows)((?: (?:control|ctrl|alt|shift|windows))*) (.+)$", s)
    if m:
        mods = [{"control": "ctrl", "windows": "win"}.get(x, x) for x in (m.group(1) + m.group(2)).split()]
        k = match_key(m.group(3).split())
        if k:
            return "+".join(mods + [k])
    return None


def split_app_context(words):
    """('<action words>', app) for '<action> in <app>' / 'in <app> <action>'; app None if none."""
    for n in (3, 2, 1):
        if len(words) > n + 1 and words[-n - 1] in PREPS:
            app = match_app(words[-n:])
            if app:
                return words[:-n - 1], app
    if words and words[0] in PREPS:
        for n in (3, 2, 1):
            if len(words) > n + 1:
                app = match_app(words[1:n + 1])
                if app:
                    return words[n + 1:], app
    return words, None


def split_clauses(words):
    """Split on 'then' / 'and then' / 'and <verb>' (but not inside type/search text)."""
    out, cur = [], []
    i = 0
    while i < len(words):
        w = words[i]
        free_text = cur and cur[0] in ("type", "write", "search", "google", "find")
        if w == "then" or (w == "and" and i + 1 < len(words) and (words[i + 1] == "then" or
                                                                  ((words[i + 1] in VERBS or words[i + 1] in TYPE_SOUNDALIKES)
                                                                   and not free_text))):
            if w == "and" and i + 1 < len(words) and words[i + 1] == "then":
                i += 1
            if cur:
                out.append(cur)
            cur = []
        else:
            cur.append(w)
        i += 1
    if cur:
        out.append(cur)
    return out


def parse_clause(words, commands):
    """One clause -> (steps, app). steps is None when it is not a command."""
    words = strip_fillers(words)
    if not words:
        return None, None
    words, app = split_app_context(words)
    words = strip_fillers(words)
    if not words:
        return ([], app) if app else (None, None)
    s = " ".join(words)
    canon = _canon(words)
    # 1. fixed actions
    if canon in _PHRASE_INDEX:
        return [{"do": "act", "act": _PHRASE_INDEX[canon]}], app
    # 2. the user's commands.json phrases (click, pause, open hark ...)
    if s in commands:
        return [{"do": "legacy", "action": commands[s]}], app
    if canon in commands:
        return [{"do": "legacy", "action": commands[canon]}], app
    # 3. slots
    m = re.match(r"^(?:type|write|dictate)(?: (.+))?$", s)
    if m:
        return [{"do": "type", "text": m.group(1) or ""}], app
    m = re.match(r"^(?:search(?: the web| google| online)?(?: for)?|google|look up|search up)(?: (.+))?$", s)
    if m:
        if not m.group(1):
            return None, None
        return [{"do": "search", "q": m.group(1)}], app
    m = re.match(r"^find (.+)$", s)
    if m and canon not in _PHRASE_INDEX:
        return [{"do": "act", "act": "find"}, {"do": "type", "text": m.group(1)}], app
    m = re.match(r"^press (.+)$", s)
    if m:
        k = match_key(m.group(1).split())
        return ([{"do": "press", "key": k}], app) if k else (None, None)
    m = re.match(r"^(?:switch to|go to|bring up|focus|show me|show|change to)(?: the)? (.+)$", s)
    if m:
        a = match_app(m.group(1).split())
        if a and a != "browser":
            return [{"do": "app", "app": a}], None
    m = re.match(r"^(?:go to|open|visit|navigate to|take me to|load|open up)(?: the)? (.+?)(?: website| site| page)?$", s)
    if m:
        target = m.group(1).split()
        a = match_app(target)
        if a and a != "browser" and not (app and s.startswith(("go to", "visit", "navigate"))):
            if s.startswith("open") and not app:
                return [{"do": "open", "app": a}], None
            return [{"do": "app", "app": a}], None
        url, name = match_site(target)
        if url:
            return [{"do": "goto", "url": url, "name": name}], app
    m = re.match(r"^(?:open|start|launch|run) (.+)$", s)
    if m:
        a = match_app(m.group(1).split())
        if a and a != "browser":
            return [{"do": "open", "app": a}], None
    m = re.match(r"^(?:close|quit|exit) (.+)$", s)
    if m:
        a = match_app(m.group(1).split())
        if a and a != "browser":
            return [{"do": "close", "app": a}], None
    # 4. close spelling (difflib) on fixed and user phrases
    pool = list(_PHRASE_INDEX) + list(commands)
    hit = difflib.get_close_matches(canon, pool, n=1, cutoff=0.86)
    if hit:
        h = hit[0]
        if h in _PHRASE_INDEX:
            return [{"do": "act", "act": _PHRASE_INDEX[h]}], app
        return [{"do": "legacy", "action": commands[h]}], app
    # 5. v1.1 rules (open/close Hark AI sound-alikes, Start-menu apps)
    a, extra = match_command(s, commands)
    if a and a != "type":
        if a.startswith("close:") and a[6:] not in APPS:
            return None, None                    # never close windows of an app we only guessed ("close the door")
        if a.startswith("open:") and a[5:] not in APPS:
            name = a[5:].split()
            if len(name) > 3 or set(name) & (set(PREPS) | {"and", "then", "new", "tab", "tabs", "window", "door", "it", "up", "down", "back"}):
                return None, None                # not an app name; the Start-menu search would be a guess
        return [{"do": "legacy", "action": a}], app
    return None, None


def parse_command(text, commands, macros=None):
    """Heard text -> plan (list of steps) or None.

    "open new tab in google chrome" -> [app chrome, act new_tab]
    "open notepad and type hello world" -> [open notepad (wait for it), type "hello world"]
    """
    words = strip_fillers(clean_words(text))
    if not words:
        return None
    s = " ".join(words)
    macros = macros or {}
    mkey = s if s in macros else (difflib.get_close_matches(s, list(macros), n=1, cutoff=0.88) or [None])[0]
    if mkey:
        plan = []
        for step in macros[mkey]:
            st = str(step).strip()
            if st.lower().startswith(("keys:", "wait:", "url:", "run:", "open:", "close:")):
                kind, _, arg = st.partition(":")
                kind = kind.lower()
                plan.append({"do": "keys", "keys": arg.strip().lower()} if kind == "keys" else
                            {"do": "wait", "s": float(arg or 1)} if kind == "wait" else
                            {"do": "legacy", "action": kind + ":" + arg.strip()})
            else:
                sub = parse_command(st, commands, None)
                if sub is None:
                    return None
                plan += sub
        return [{"do": "open_wait", "app": st["app"]} if st["do"] == "open" and n < len(plan) - 1 else st
                for n, st in enumerate(plan)]
    plan = _plan_words(words, commands)
    if plan is None:
        # the small model often hears "and" as "in"/"on": "select all in copy"
        for k, w in enumerate(words):
            if w in ("in", "on") and 0 < k < len(words) - 1 and words[k + 1] in VERBS and \
                    words[k + 1] not in ("google", "search", "type", "write", "find", "look"):
                plan = _plan_words(words[:k] + ["and"] + words[k + 1:], commands)
                if plan:
                    break
    if plan is None:
        # ... and "a" as "and": "can you open and new tab"
        for k, w in enumerate(words):
            if w == "and" and 0 < k < len(words) - 1:
                plan = _plan_words(words[:k] + words[k + 1:], commands)
                if plan:
                    break
    return plan


def _plan_words(words, commands):
    clauses = split_clauses(words)
    plan, ctx = [], None
    for i, cl in enumerate(clauses):
        if i and len(cl) > 1 and cl[0] in TYPE_SOUNDALIKES:
            cl = ["type"] + cl[1:]                      # free dictation hears "type" as "tight", "tie" ...
        steps, app = parse_clause(cl, commands)
        if steps is None:
            return None
        if app:
            if app == "browser":
                app = ctx if ctx in BROWSERS else "browser"
            if app != ctx:
                plan.append({"do": "app", "app": app})
                ctx = app
        for st in steps:
            if st["do"] == "legacy":            # "open notepad" from commands.json -> app step (so chains wait for it)
                a = st["action"]
                if a in ("open_hark", "close_hark"):
                    st = {"do": a[:a.index("_")], "app": "hark"}
                elif a.startswith(("open:", "close:")) and a.split(":", 1)[1] in APP_LABEL:
                    st = {"do": a.split(":", 1)[0], "app": a.split(":", 1)[1]}
            if st["do"] == "open" and i < len(clauses) - 1:
                st = {"do": "open_wait", "app": st["app"]}
            if st["do"] in ("open", "open_wait", "app"):
                ctx = st["app"]
            plan.append(st)
    return plan or None


def step_label(st):
    d = st["do"]
    if d in ("app", "open_wait"):
        name = APP_LABEL.get(st["app"], st["app"].title())
        return ("open + focus " if d == "open_wait" else "focus ") + name
    if d == "open":
        return "open " + APP_LABEL.get(st["app"], st["app"].title())
    if d == "close":
        return "close " + APP_LABEL.get(st["app"], st["app"].title())
    if d == "act":
        spec = ACTIONS[st["act"]][1]
        if spec.startswith("keys:") and spec not in ACTION_LABEL:
            return "+".join(p.capitalize() if len(p) > 1 else p.upper() for p in spec[5:].split("+"))
        return ACTION_LABEL.get(spec, st["act"].replace("_", " "))
    if d == "keys":
        return st["keys"]
    if d == "goto":
        return "go to " + st.get("name", st["url"])
    if d == "search":
        return "search \u201c%s\u201d" % st["q"]
    if d == "type":
        return "type \u201c%s\u201d" % st["text"]
    if d == "press":
        return "press " + st["key"]
    if d == "wait":
        return "wait %ss" % st["s"]
    if d == "legacy":
        return describe_action(st["action"])
    return d


def describe_plan(plan):
    return " \u2192 ".join("[%s]" % step_label(s) for s in plan)


# ---------------------------------------------------------------- grammar for long commands
def command_grammar(commands, macros=None, compact=False):
    """Phrases for the Vosk grammar. The decoder can string phrases together ("new tab" + "in google chrome"),
    but listing every action x app combo as its own phrase (~15k phrases, builds in ~0.02 s) was more accurate
    in noise in the 1.2 bench (97/110 vs 90/110 at 10 dB), so that is the default; compact=True leaves them out."""
    out = list(build_grammar(commands))
    for _k, (ps, _s) in ACTIONS.items():
        out += ps
    for name in APP_ALIASES:
        out += [name, "in " + name, "on " + name, "open " + name, "switch to " + name, "close " + name]
    for name in SITES:
        out += ["go to " + name, "open " + name, name]
    for k in KEY_NAMES:
        out.append("press " + k)
    out += ["type", "write", "search for", "search", "google", "look up", "find", "go to", "switch to",
            "press", "and", "then", "and then", "please", "can you", "could you", "the", "this", "a", "in", "on",
            "dot com", "[unk]"]
    out += list((macros or {}).keys())
    if not compact:                      # every action x app combo (for comparison in the bench)
        for _k, (ps, _s) in ACTIONS.items():
            for p in ps:
                for name in APP_ALIASES:
                    out += [p + " in " + name, "in " + name + " " + p, "open " + name + " and " + p]
    seen, res = set(), []
    for p in out:
        p = " ".join(phrase_words(p)) if p != "[unk]" else p
        if p != "[unk]" and any(w in GRAMMAR_OOV or any(c.isdigit() for c in w) for w in p.split()):
            continue                     # Vosk would drop the word and the phrase would mean something else
        if p and p not in seen:
            seen.add(p)
            res.append(p)
    return res


# words the small English model does not know (checked with Vosk's warnings); said via free dictation instead
GRAMMAR_OOV = {"yathin", "looops", "inprivate", "spacebar", "unmute", "backspace", "chatgpt", "mozilla"}

SLOT_TRIGGERS = [("search", "for"), ("go", "to"), ("switch", "to"), ("look", "up"), ("navigate", "to"),
                 ("type",), ("write",), ("search",), ("google",), ("find",), ("open",), ("close",),
                 ("press",), ("visit",)]


def merge_heard(gwords, fwords):
    """Combine the grammar result with a free-dictation pass of the same audio.

    gwords/fwords: lists of {"word", "start", "end"}. [unk] spans and the free-text part
    after slot words (type / search for / go to <unknown> ...) are filled with the free
    words spoken in that time. Returns the merged text.
    """
    toks = [w["word"] for w in gwords]
    keep = [w != "[unk]" for w in toks]
    i = 0
    while i < len(toks):
        trig = None
        for tg in SLOT_TRIGGERS:
            if tuple(toks[i:i + len(tg)]) == tg:
                trig = tg
                break
        if not trig:
            i += 1
            continue
        j = i + len(trig)
        end = j
        while end < len(toks) and not (toks[end] in ("and", "then") and end + 1 < len(toks) and toks[end + 1] in VERBS):
            end += 1
        content = toks[j:end]
        # a trailing "in <app>" is context, not content
        rest_words, app = split_app_context(content)
        if app and len(rest_words) < len(content):
            end = j + len(rest_words)
            content = rest_words
        known = False
        if content and "[unk]" not in content:
            if _canon(list(trig) + content) in _PHRASE_INDEX:
                known = True
            elif trig in (("open",), ("close",), ("switch", "to")):
                known = match_app(content) is not None or (trig == ("open",) and match_site(content)[0] is not None)
            elif trig in (("go", "to"), ("visit",), ("navigate", "to")):
                known = match_app(content) is not None or match_site(content)[0] is not None
            elif trig == ("press",):
                known = match_key(content) is not None
        if not known and j < end:
            span_free = [f for f in fwords if gwords[j]["start"] - 0.05 <= (f["start"] + f["end"]) / 2 <= gwords[end - 1]["end"] + 0.05]
            if span_free or "[unk]" in content:
                for k in range(j, end):
                    keep[k] = False
        i = max(end, i + 1)
    # rebuild: kept grammar words + free words that fall in the gaps
    out = []
    prev_end = -1e9
    k = 0
    n = len(toks)
    while k < n:
        if keep[k]:
            out.append(toks[k])
            prev_end = gwords[k]["end"]
            k += 1
            continue
        m = k
        while m < n and not keep[m]:
            m += 1
        nxt = gwords[m]["start"] if m < n else 1e9
        lo = prev_end
        for f in fwords:
            mid = (f["start"] + f["end"]) / 2
            if lo < mid < nxt and f["word"] != "[unk]":
                out.append(f["word"])
        k = m
    # free words after the last grammar word (e.g. "type" then the words)
    if toks and keep[-1] and toks[-1] in ("type", "write", "search", "for", "to", "google", "find", "press", "up"):
        last = gwords[-1]["end"]
        out += [f["word"] for f in fwords if (f["start"] + f["end"]) / 2 > last + 0.05]
    return " ".join(out)


def result_words(result_json):
    try:
        return [w for w in (json.loads(result_json).get("result") or []) if "word" in w]
    except Exception:
        return []


VOICE_HINT = ("Say: \u201copen new tab in google chrome\u201d \u00b7 \u201cgo to youtube in edge\u201d \u00b7 "
              "\u201csearch for dinosaur facts\u201d \u00b7 \u201copen notepad and type hello world\u201d \u00b7 "
              "\u201cswitch to notepad\u201d \u00b7 \u201cclose this tab\u201d \u00b7 \u201cscroll down in chrome\u201d \u00b7 "
              "\u201cvolume up\u201d \u00b7 \u201copen Hark AI\u201d \u00b7 \u201cclick\u201d \u00b7 \u201cpause\u201d \u00b7 "
              "double-tap Alt = typing mode")

LONG_EXAMPLES = [
    "open new tab in google chrome", "close this tab", "reopen closed tab", "next tab", "go to youtube in edge",
    "open chrome and go to gmail", "search for dinosaur facts", "open incognito window in chrome",
    "refresh the page", "go back", "zoom in", "scroll down in chrome", "scroll to the bottom",
    "switch to notepad", "open notepad and type hello world", "type hello then press enter",
    "copy", "paste", "undo", "save", "select all", "find homework",
    "minimize this window", "maximize the window", "show desktop", "close this window",
    "volume up", "mute", "play music", "next song", "take a screenshot", "press escape",
    "open Hark AI", "go to yathin looops", "click", "right click", "scroll up", "pause", "start", "recenter",
]


# ---------------------------------------------------------------- UI
class App:
    def __init__(self):
        import tkinter as tk
        from tkinter import ttk
        self.tk, self.ttk = tk, ttk
        self.settings = load_settings()
        raw = _commands_raw()
        self.commands = load_commands(raw)
        self.macros = load_macros(raw)
        self.face_on = True
        self.events = queue.Queue()
        self.face = FaceController(self)
        self.voice = VoiceListener(self)
        self.runner = PlanRunner(self)
        self.hotkeys = None
        self.mouse_listener = None
        self.key_listener = None
        self.last_external = None
        self.typing_mode = False
        self.formatter = None
        self.alt_taps = DoubleTap(0.4)
        self._fg_tick = 0

        self.root = root = tk.Tk()
        root.title("%s %s" % (APP_NAME, APP_VERSION))
        root.geometry("720x820")
        root.minsize(620, 640)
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
        ttk.Button(row, text="Calibrate blink", command=self.calibrate).pack(side="left", padx=6)

        row2 = ttk.Frame(top); row2.pack(fill="x", pady=6)
        ttk.Label(row2, text="Sensitivity").pack(side="left")
        self.sens = tk.DoubleVar(value=float(self.settings["sensitivity"]))
        ttk.Scale(row2, from_=0.2, to=3.0, variable=self.sens, command=lambda v: self._set("sensitivity", round(float(v), 2))).pack(side="left", fill="x", expand=True, padx=8)
        ttk.Label(row2, text="Move").pack(side="left")
        self.move_mode = tk.StringVar(value=self.settings["move_mode"])
        mm = ttk.Combobox(row2, textvariable=self.move_mode, values=["joystick", "direct"], width=9, state="readonly")
        mm.pack(side="left", padx=4)
        mm.bind("<<ComboboxSelected>>", lambda e: (self._set("move_mode", self.move_mode.get()), self.face.recenter()))

        row2b = ttk.Frame(top); row2b.pack(fill="x", pady=2)
        ttk.Label(row2b, text="Blink sensitivity").pack(side="left")
        self.blink_sens = tk.DoubleVar(value=float(self.settings["blink_sensitivity"]))
        ttk.Scale(row2b, from_=0.0, to=1.0, variable=self.blink_sens, command=lambda v: self._set("blink_sensitivity", round(float(v), 2))).pack(side="left", fill="x", expand=True, padx=8)
        ttk.Label(row2b, text="Mouse rest (s)").pack(side="left")
        self.idle_var = tk.DoubleVar(value=float(self.settings["mouse_idle_resume"]))
        self.idle_lbl = ttk.Label(row2b, text="%.1f" % self.idle_var.get(), width=4)
        ttk.Scale(row2b, from_=0.5, to=5.0, variable=self.idle_var, command=self._set_idle).pack(side="left", padx=4)
        self.idle_lbl.pack(side="left")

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
        self.type_btn = ttk.Button(row4, text="Typing mode", command=self.toggle_typing)
        self.type_btn.pack(side="right", padx=6)
        ttk.Label(top, text=VOICE_HINT, style="Sub.TLabel", wraplength=680, font=("Segoe UI", 8)).pack(anchor="w")
        self.log = tk.Listbox(top, height=6, bg="#1b1d33", fg="#eef0ff", highlightthickness=0, borderwidth=0, selectbackground="#14b8a6")
        self.log.pack(fill="both", expand=True)

        self.status = tk.StringVar(value="Press Start. Allow the camera and microphone if Windows asks.")
        ttk.Label(top, textvariable=self.status, style="Sub.TLabel", wraplength=680).pack(anchor="w", pady=(6, 0))
        ttk.Label(root, text=FOOTER, style="Sub.TLabel", anchor="center").pack(fill="x", pady=(0, 8))

        self._make_indicator()
        root.protocol("WM_DELETE_WINDOW", self.quit)
        self._start_hotkeys()
        self._start_hooks()
        root.after(40, self._tick)

    # -- settings
    def _set(self, k, v):
        self.settings[k] = v
        save_json(SETTINGS_FILE(), self.settings)

    def _set_idle(self, v):
        v = round(float(v) * 2) / 2.0
        self.idle_lbl.configure(text="%.1f" % v)
        self._set("mouse_idle_resume", v)

    # -- thread -> UI messages
    def post_status(self, s):
        self.events.put(("status", s))

    def post_heard(self, text, how="grammar", conf=1.0, grammar=None):
        self.events.put(("heard", (text, how, conf, grammar)))

    def post_typed(self, text, conf=1.0, heard=None):
        self.events.put(("typed", (text, conf, heard)))

    def post_dictation(self, text, conf=1.0):
        self.events.put(("dictation", (text, conf)))

    def post_action(self, a):
        self.events.put(("action", a))

    def post_ui(self, kind, val):
        self.events.put(("ui", (kind, val)))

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

    def _start_hooks(self):
        """Low-level hooks (no admin): real mouse use pauses face control; double-tap Alt toggles typing mode.
        Events our own program injected (SetCursorPos, clicks, key presses) carry the injected flag and are ignored."""
        if not IS_WIN:
            return
        try:
            from pynput import mouse, keyboard

            def mfilter(msg, data):
                try:
                    injected = bool(data.flags & 0x3)         # LLMHF_INJECTED | LLMHF_LOWER_IL_INJECTED
                    if not is_own_move(data.pt.x, data.pt.y, time.monotonic(), injected):
                        self.face.physical_mouse()
                except Exception:
                    pass
                return False                                   # never block or forward: just watch

            self.mouse_listener = mouse.Listener(win32_event_filter=mfilter)
            self.mouse_listener.daemon = True
            self.mouse_listener.start()

            def kfilter(msg, data):
                try:
                    if data.flags & 0x12:                      # LLKHF_INJECTED | LLKHF_LOWER_IL_INJECTED
                        return False
                    is_alt = data.vkCode in (0x12, 0xA4, 0xA5)
                    t = time.monotonic()
                    if msg in (0x100, 0x104):
                        self.alt_taps.key_down(is_alt, t)
                    elif msg in (0x101, 0x105):
                        if self.alt_taps.key_up(is_alt, t) and self.settings.get("double_alt_typing", True):
                            self.events.put(("hotkey", "typing"))
                except Exception:
                    pass
                return False

            self.key_listener = keyboard.Listener(win32_event_filter=kfilter)
            self.key_listener.daemon = True
            self.key_listener.start()
        except Exception as e:
            self.status.set("Mouse/keyboard watch unavailable: %s" % e)

    # -- typing mode
    def _make_indicator(self):
        tk = self.tk
        self.ind = tk.Toplevel(self.root)
        self.ind.withdraw()
        self.ind.overrideredirect(True)
        self.ind.attributes("-topmost", True)
        try:
            self.ind.attributes("-alpha", 0.92)
        except Exception:
            pass
        tk.Label(self.ind, text="\u2328  Typing mode \u2014 say \u2018stop typing\u2019 or double-tap Alt",
                 bg="#14b8a6", fg="#04121a", font=("Segoe UI", 10, "bold"), padx=14, pady=6).pack()

    def _show_indicator(self, on):
        if not on:
            self.ind.withdraw()
            return
        self.ind.update_idletasks()
        sw, sh = self.root.winfo_screenwidth(), self.root.winfo_screenheight()
        w, h = self.ind.winfo_reqwidth(), self.ind.winfo_reqheight()
        self.ind.geometry("+%d+%d" % ((sw - w) // 2, sh - h - 70))
        self.ind.deiconify()
        self.ind.attributes("-topmost", True)
        if IS_WIN:
            try:   # never take the keyboard focus: the words must go to the user's window
                hwnd = user32.GetAncestor(self.ind.winfo_id(), 2)
                ex = user32.GetWindowLongW(hwnd, -20)
                user32.SetWindowLongW(hwnd, -20, ex | 0x08000000 | 0x00000080)   # WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
            except Exception:
                pass

    def toggle_typing(self, on=None):
        self.typing_mode = (not self.typing_mode) if on is None else on
        if self.typing_mode:
            s = self.settings
            self.formatter = DictationFormatter(s.get("dictation_fillers"), s.get("dictation_fillers_alone"))
            self.status.set("Typing mode on: what you say is typed. Say \u201cstop typing\u201d or double-tap Alt to stop.")
            self.add_log("typing mode on")
            if not self.voice.running and self.voice_on.get():
                self.voice.start()
        else:
            self.status.set("Typing mode off. Voice commands are back.")
            self.add_log("typing mode off")
        self.type_btn.configure(text="Stop typing" if self.typing_mode else "Typing mode")
        self._show_indicator(self.typing_mode)
        if self.typing_mode and IS_WIN and self.last_external:
            # showing the banner (or pressing the button) can pull focus here: hand it back to the user's window
            self.root.after(80, lambda: (foreground() and window_exe(foreground())[1] == os.getpid() and
                                         threading.Thread(target=focus_window, args=(self.last_external,), daemon=True).start()))

    def _dictate(self, text, conf):
        stop, before = is_stop_typing(text)
        if stop:
            if before:
                out = self.formatter.format(before)
                if out:
                    type_lines(out)
            self.toggle_typing(False)
            return
        if conf < 0.45:
            self.add_log("\u201c%s\u201d (not sure, not typed)" % text)
            return
        out = self.formatter.format(text)
        if out:
            self.add_log("typed \u201c%s\u201d" % out.replace("\n", "\u21b5"))
            type_lines(out)

    # -- run / pause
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

    def calibrate(self):
        self.face.calibrate()
        self.status.set("Calibrating: keep your eyes open and look at the screen for 2 seconds\u2026")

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
        _commands_raw()
        try:
            subprocess.Popen(["notepad.exe", p]) if IS_WIN else shell_open(p)
            self.status.set("Edit the phrases or \u201cmacros\u201d, save in Notepad, then press Reload commands.")
        except Exception as e:
            self.status.set("Could not open the file: %s" % e)

    def reload_commands(self):
        raw = _commands_raw()
        self.commands = load_commands(raw)
        self.macros = load_macros(raw)
        self.voice.request_rebuild()
        self.status.set("Loaded %d phrases and %d macros." % (len(self.commands), len(self.macros)))

    def test_voice(self):
        from tkinter import messagebox
        macros = ", ".join(sorted(self.macros)) or "(none)"
        messagebox.showinfo(
            "Test voice",
            "Press Start, then say one of these, clearly and a little slowly. "
            "The Heard list shows what was heard and the steps it ran, like\n"
            "\u201copen new tab in google chrome\u201d \u2192 [focus Chrome] \u2192 [Ctrl+T]\n\n"
            "Long commands:\n\u2022 " + "\n\u2022 ".join(LONG_EXAMPLES[:22]) +
            "\n\nAlso: " + ", ".join(LONG_EXAMPLES[22:]) +
            "\n\nYou can add \u201cin <app>\u201d (chrome, edge, firefox, notepad, word, excel, powerpoint, paint, "
            "file explorer, calculator, settings, spotify, Hark AI) or chain with \u201cand\u201d / \u201cthen\u201d.\n"
            "Your macros: " + macros +
            "\n\nTyping mode: double-tap Alt (or say \u201ctype\u201d for one sentence). Say \u201cperiod\u201d, "
            "\u201ccomma\u201d, \u201cquestion mark\u201d, \u201cnew line\u201d. Say \u201cstop typing\u201d to finish.")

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
            elif action == "calibrate":
                self.calibrate()
            elif action == "typing_mode":
                self.toggle_typing(True)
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
                try:
                    shell_open(target)
                except Exception:
                    lnk = find_start_shortcut(name)
                    if not lnk:
                        raise
                    shell_open(lnk)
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

    def _handle_heard(self, text, how, conf, grammar=None):
        plan, why = plan_for_heard(text, how, conf, self.commands, self.macros)
        if plan is None:
            if why != "no text":
                self.add_log("\u201c%s\u201d (%s)" % (text, "not sure, ignored" if why == "not sure" else why))
            return
        self.add_log("\u201c%s\u201d \u2192 %s" % (text, describe_plan(plan)))
        # quick mouse/face steps run here; everything else on the plan runner
        if len(plan) == 1 and plan[0]["do"] == "legacy" and not plan[0]["action"].startswith(("open", "close", "url", "run")):
            self.run_action(plan[0]["action"])
        else:
            self.runner.run(plan)

    def _tick(self):
        try:
            self._fg_tick += 1
            if IS_WIN and self._fg_tick % 8 == 0:          # remember the last window the user worked in
                fg = foreground()
                if fg and window_exe(fg)[1] != os.getpid():
                    self.last_external = fg
            while True:
                kind, val = self.events.get_nowait()
                if kind == "status":
                    self.status.set(val)
                elif kind == "heard":
                    text, how, conf, grammar = val
                    if self.typing_mode:
                        continue
                    self._handle_heard(text, how, conf, grammar)
                elif kind == "dictation":
                    if self.typing_mode:
                        self._dictate(*val)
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
                elif kind == "ui":
                    k, v = val
                    if k == "legacy":
                        self.run_action(v)
                elif kind == "hotkey":
                    if val == "pause":
                        self.toggle_pause()
                    elif val == "typing":
                        self.toggle_typing()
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
            # eyes indicator + hold ring
            b = self.face.blink_info or {}
            eyes = b.get("eyes", "no face")
            col = {"open": (120, 230, 140), "closed": (255, 190, 60), "wink": (255, 140, 220)}.get(eyes, (170, 170, 170))
            cx0, cy0, r = 440, 40, 22
            cv2.circle(img, (cx0, cy0), r, (60, 60, 80), 3)
            prog = float(b.get("progress", 0.0))
            if prog > 0:
                cv2.ellipse(img, (cx0, cy0), (r, r), -90, 0, int(360 * prog), col, 4)
            cv2.circle(img, (cx0, cy0), 6, col, -1)
            label = "Eyes: " + eyes
            if b.get("calibrating"):
                label = "Calibrating - eyes open"
            cv2.putText(img, label, (290 if not b.get("calibrating") else 230, 84), cv2.FONT_HERSHEY_SIMPLEX, 0.5, col, 1)
            if info.get("face") and "ear" in info:
                cv2.putText(img, "EAR %.2f / closed < %.2f  blink %.2f" % (info["ear"], b.get("thr", 0), info.get("bl", 0)),
                            (8, 352), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (220, 220, 220), 1)
            if self.face.paused:
                cv2.putText(img, "PAUSED", (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 120, 120), 2)
            elif self.face.mouse_paused:
                cv2.putText(img, "MOUSE IN USE - FACE PAUSED", (10, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 200, 120), 2)
            if self.typing_mode:
                cv2.putText(img, "TYPING MODE", (10, 56), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (20, 184, 166), 2)
            self._img_ref = ImageTk.PhotoImage(Image.fromarray(img))
            self.canvas.delete("all")
            self.canvas.create_image(0, 0, anchor="nw", image=self._img_ref)
        except Exception:
            pass

    def quit(self):
        self.face.stop()
        self.voice.stop()
        for l in (self.hotkeys, self.mouse_listener, self.key_listener):
            try:
                if l:
                    l.stop()
            except Exception:
                pass
        self.root.after(150, self.root.destroy)

    def run(self):
        self.root.mainloop()


# ---------------------------------------------------------------- self test
LOGIC_CHECKS = {
    # heard text -> parsed plan (describe_plan)
    "open new tab in google chrome": "[focus Chrome] \u2192 [Ctrl+T]",
    "close this tab": "[Ctrl+W]",
    "go to youtube in edge": "[focus Edge] \u2192 [go to youtube]",
    "search for dinosaur facts": "[search \u201cdinosaur facts\u201d]",
    "switch to notepad": "[focus Notepad]",
    "open notepad and type hello world": "[open + focus Notepad] \u2192 [type \u201chello world\u201d]",
    "scroll down in chrome": "[focus Chrome] \u2192 [scroll down]",
    "zoom in": "[Ctrl+Plus]", "volume up": "[Volume up]", "minimize this window": "[minimize]",
    "can you please open a new tab in chrome": "[focus Chrome] \u2192 [Ctrl+T]",
    "in chrome open new tab": "[focus Chrome] \u2192 [Ctrl+T]",
    "open chrome and go to youtube": "[open + focus Chrome] \u2192 [go to youtube]",
    "reopen closed tab": "[Ctrl+Shift+T]", "open incognito window in edge": "[focus Edge] \u2192 [new private window]",
    "take a screenshot": "[Win+Shift+S]", "go back": "[Alt+Left]", "refresh the page": "[F5]",
    "type hello and then press enter": "[type \u201chello\u201d] \u2192 [Enter]",
    "open hark ai": "[open Hark AI]", "open high day i": "[open Hark AI]", "click": "[click]", "pause": "[pause]",
    "select all and copy": "[Ctrl+A] \u2192 [Ctrl+C]", "go to yathin loops": "[go to yathin looops]",
    "next tab in firefox": "[focus Firefox] \u2192 [Ctrl+Tab]", "press control shift t": "[press ctrl+shift+t]",
    "start my day": "[open + focus Chrome] \u2192 [go to gmail] \u2192 [Ctrl+T] \u2192 [go to youtube]",
}
NOT_COMMANDS = ["I like pizza and pasta", "what time is it", "the weather is nice today",
                "tell me a story about dinosaurs", "my brother is in the kitchen", "can you help me with homework"]


def logic_selftest(lines):
    """Checks that need no camera, microphone or models (also run by the sandbox bench)."""
    cmds = load_commands(default_commands_file())
    macros = load_macros(default_commands_file())
    for heard, want in LOGIC_CHECKS.items():
        plan = parse_command(heard, cmds, macros)
        got = describe_plan(plan) if plan else None
        assert got == want, "%r -> %r, wanted %r" % (heard, got, want)
    for t in NOT_COMMANDS:
        assert parse_command(t, cmds, macros) is None, t
    W = lambda *ws: [{"word": w, "start": a, "end": b} for (w, a, b) in ws]
    # grammar heard "go to [unk] in edge"; free pass heard the site name
    assert merge_heard(W(("go", 0, .2), ("to", .2, .3), ("[unk]", .3, .9), ("in", .9, 1.0), ("edge", 1.0, 1.3)),
                       W(("go", 0, .2), ("to", .2, .3), ("you", .35, .5), ("tube", .5, .8), ("in", .9, 1), ("ash", 1, 1.3))) == "go to you tube in edge"
    # grammar turned the search words into command words; free text wins inside the slot
    assert merge_heard(W(("search", 0, .3), ("for", .3, .45), ("next", .5, .8), ("tab", .8, 1.1)),
                       W(("search", 0, .3), ("for", .3, .45), ("dinosaur", .5, .8), ("facts", .8, 1.1))) == "search for dinosaur facts"
    # a known app after open stays as heard by the grammar
    assert merge_heard(W(("open", 0, .3), ("notepad", .3, .8), ("and", .8, .9), ("type", .9, 1.1), ("[unk]", 1.1, 1.8)),
                       W(("open", 0, .3), ("no", .3, .5), ("pad", .5, .8), ("and", .8, .9), ("tight", .9, 1.1), ("hello", 1.2, 1.4), ("world", 1.4, 1.8))) == "open notepad and type hello world"
    assert merge_heard(W(("new", 0, .3), ("tab", .3, .6), ("in", .6, .7), ("google", .7, 1), ("chrome", 1, 1.3)), []) == "new tab in google chrome"
    lines.append("long commands ok (%d plans, %d non-commands)" % (len(LOGIC_CHECKS), len(NOT_COMMANDS)))

    # blink state machine with MediaPipe readings measured on open/closed-eye photos
    O, C, H = EYES_OPEN, EYES_CLOSED, EYES_HALF
    tr = lambda segs, fps=30.0: blink_trace(segs, fps)
    clicks = lambda segs, fps=30.0: [c for _, c in run_blink_trace(tr(segs, fps))[0]]
    assert clicks([(1, O), (0.05, H), (0.6, C), (0.05, H), (1, O)]) == ["click"], "long blink"
    assert clicks([(1, O), (0.15, C), (0.6, O), (0.15, C), (0.6, O), (0.2, C), (1, O)]) == [], "quick blinks"
    assert clicks([(1, O), (0.3, C), (0.1, None), (0.3, C), (1, O)]) == ["click"], "face lost 0.1 s mid-blink"
    assert clicks([(1, O), (0.2, C), (1.0, None), (1, O)]) == [], "face gone: no click"
    assert clicks([(1, O), (0.3, C), (1 / 30.0, O), (0.3, C), (1, O)]) == ["click"], "one noisy open frame"
    assert clicks([(1, O), (0.6, C), (1, O)], fps=10) == ["click"], "10 fps camera"
    assert clicks([(1, O), (2.0, C), (1, O)]) == ["click"], "one click per closure"
    assert clicks([(1, O), (0.7, C), (0.5, O), (0.7, C), (1, O)]) == ["click", "click"], "two long blinks"
    assert clicks([(1, O), (0.7, WINK_LEFT), (1, O)]) == ["right_click"], "wink"
    weak = [(1, WEAK_OPEN), (0.7, WEAK_CLOSED), (1, WEAK_OPEN)]
    assert old_blink_clicks(tr(weak)) == [] and clicks(weak) == ["click"], "weak, uneven blink (v1.1 missed it)"
    d = BlinkDetector()
    d.start_calibration(0.0, 2.0)
    got = []
    for row in tr([(2.2, WEAK_OPEN), (0.7, WEAK_CLOSED), (1, WEAK_OPEN)]):
        r = d.update(*row)
        if r["click"]:
            got.append(r["click"])
    assert got == ["click"] and abs(d.baseline - 0.305) < 0.01, (got, d.baseline)
    assert clicks([(1, O), (0.2, C)]) == [] and run_blink_trace(tr([(1, O), (0.2, C)]) + [(5.0, True) + C])[0] == [], "frame gap"
    d = BlinkDetector()
    d.start_calibration(0.0, 2.0)
    for row in tr([(3.0, O)], fps=2):              # a slow camera still calibrates once it has 5 open frames
        d.update(*row)
    assert d.baseline and abs(d.baseline - 0.3555) < 0.01, d.baseline
    # freeze: the cursor must hold still from the first closed frame until just after reopening
    d = BlinkDetector()
    fz = [d.update(*row)["freeze"] for row in tr([(0.5, O), (0.6, C), (0.5, O)])]
    assert not fz[0] and all(fz[15:33]) and not fz[-1]
    lines.append("blink state machine ok")

    g = MouseGuard(1.5)
    assert g.physical(0.0) is True and g.check(1.0) == "paused" and g.physical(1.2) is False
    assert g.check(2.6) == "paused" and g.check(2.71) == "resumed" and g.check(3.0) == "active"
    LAST_SET[:] = [100, 100, 10.0]
    assert is_own_move(101, 100, 10.05, False) and not is_own_move(300, 100, 10.05, False) and is_own_move(5, 5, 99, True)
    lines.append("mouse override ok")

    def taps(ev):
        dt = DoubleTap(0.4)
        return [x for x in ((dt.key_up(k, t) if up else dt.key_down(k, t)) for k, t, up in ev) if x]
    assert taps([(1, 0, 0), (1, .08, 1), (1, .25, 0), (1, .32, 1)]) == [True]
    assert taps([(1, 0, 0), (1, .08, 1), (0, .1, 0), (0, .12, 1), (1, .2, 0), (1, .28, 1)]) == []      # other key between
    assert taps([(1, 0, 0), (1, .08, 1), (1, .9, 0), (1, .95, 1)]) == []                                 # too slow
    assert taps([(1, 0, 0), (0, .05, 0), (0, .1, 1), (1, .15, 1), (1, .2, 0), (1, .25, 1)]) == []       # Alt+Tab is not a tap
    assert taps([(1, 0, 0), (1, .6, 1), (1, .7, 0), (1, .75, 1)]) == []                                  # long hold
    assert taps([(1, 0, 0), (1, .05, 0), (1, .1, 0), (1, .15, 1), (1, .3, 0), (1, .35, 1)]) == [True]  # key repeat
    lines.append("double-Alt ok")

    f = DictationFormatter()
    out = [f.format(u) for u in ["hello world", "um", "how are you question mark", "i am fine period new line this is uh great",
                                 "like", "i like pizza comma and pasta exclamation mark", "new paragraph thanks full stop"]]
    assert out == ["Hello world", "", " how are you?", " I am fine.\nThis is great", "", " I like pizza, and pasta!",
                   "\n\nThanks."], out
    assert is_stop_typing("stop typing") == (True, "") and is_stop_typing("see you soon stop typing") == (True, "see you soon")
    assert is_stop_typing("stop the music")[0] is False
    lines.append("typing mode text ok")


def selftest(out_path):
    lines = ["version " + APP_VERSION]
    ok = True
    try:
        logic_selftest(lines)
        import numpy as np
        import cv2
        lines.append("cv2 " + cv2.__version__)
        mp, lm = make_landmarker()
        img = np.zeros((480, 640, 3), dtype=np.uint8)
        lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=img), 1)
        lines.append("mediapipe " + getattr(mp, "__version__", "?") + " face landmarker loaded")
        # real blink test: photos of the same face with eyes open / closed (one with glasses), fed as a
        # 15 fps video: 2.2 s open (calibration), 0.7 s closed, 0.6 s open, 0.15 s closed, 0.6 s open, black 0.1 s
        ts = [10]
        for who in ("m1", "b1"):
            frames = {}
            for k in ("open", "closed"):
                im = cv2.imread(resource_path("testdata", "%s_%s.jpg" % (who, k)))
                frames[k] = cv2.cvtColor(cv2.resize(im, (640, 480)), cv2.COLOR_BGR2RGB)
            frames["none"] = np.zeros((480, 640, 3), dtype=np.uint8)
            seq = [("open", 2.2), ("closed", 0.4), ("none", 0.07), ("closed", 0.3), ("open", 0.6), ("closed", 0.14), ("open", 0.6)]
            d = BlinkDetector()
            d.start_calibration(0.0, 2.0)
            t, clicks, readings = 0.0, [], {}
            for k, secs in seq:
                for _ in range(max(1, int(round(secs * 15)))):
                    ts[0] += 67
                    res = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=frames[k]), ts[0])
                    if res.face_landmarks:
                        h, w = 480, 640
                        pts = [(p.x * w, p.y * h) for p in res.face_landmarks[0]]
                        bs = {c.category_name: c.score for c in res.face_blendshapes[0]}
                        rd = (eye_ratio(pts, LEFT_EYE), eye_ratio(pts, RIGHT_EYE), bs["eyeBlinkLeft"], bs["eyeBlinkRight"])
                        readings[k] = rd
                        r = d.update(t, True, *rd)
                    else:
                        r = d.update(t, False)
                    if r["click"]:
                        clicks.append(r["click"])
                    t += 1 / 15.0
            fmt = lambda rd: "EAR %.2f/%.2f blink %.2f/%.2f" % rd if rd else "-"
            lines.append("blink photos %s: open %s | closed %s | baseline %s | clicks %s" % (
                who, fmt(readings.get("open")), fmt(readings.get("closed")),
                "%.3f" % d.baseline if d.baseline else None, clicks))
            assert clicks == ["click"], (who, clicks)
        lm.close()
        import vosk
        vosk.SetLogLevel(-1)
        model = vosk.Model(VOSK_MODEL)
        rec = vosk.KaldiRecognizer(model, 16000)
        rec.AcceptWaveform(b"\x00\x00" * 8000)
        json.loads(rec.FinalResult())
        lines.append("vosk model loaded")
        grammar = command_grammar(DEFAULT_COMMANDS, DEFAULT_MACROS)
        assert "open hark ai" in grammar and "close hark ai" in grammar and "open notepad" in grammar
        assert "type" in grammar and "[unk]" in grammar and "right click" in grammar and "in google chrome" in grammar
        t0 = time.time()
        grec = vosk.KaldiRecognizer(model, 16000, json.dumps(grammar))
        grec.SetWords(True)
        grec.AcceptWaveform(b"\x00\x00" * 16000)
        parse_vosk(grec.FinalResult())
        lines.append("grammar recognizer ok (%d phrases, %.2f s)" % (len(grammar), time.time() - t0))
        import sounddevice  # noqa: F401  (portaudio dll present)
        lines.append("sounddevice ok")
        import pynput  # noqa: F401
        from pynput.keyboard import Key
        for name in ("media_volume_up", "media_volume_down", "media_volume_mute", "media_play_pause", "media_next",
                     "media_previous", "cmd", "page_down", "page_up", "f5", "esc", "enter", "home", "end"):
            getattr(Key, name)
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
        assert grammar_action("open hey i", DEFAULT_COMMANDS) == "open_hark"
        assert words_after('{"result": [{"word": "hi", "start": 0.5, "end": 0.8, "conf": 1}, {"word": "hello", "start": 0.9, "end": 1.2, "conf": 1}]}', 0.8) == "hello"
        assert match_command("type hello there", DEFAULT_COMMANDS) == ("type", "hello there")
        assert describe_action("open_hark") == "open Hark AI"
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
