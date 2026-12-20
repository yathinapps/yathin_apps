#!/usr/bin/env python3
"""
Yathin Robot: turn a Raspberry Pi (or any computer) into a talking robot powered by Yathin AI.

  Say "Hey Yathin" and ask anything. Wake word + speech-to-text run OFFLINE with Vosk (a small English model is
  downloaded the first time). Answers come from the free Yathin AI API (POST /v1/ask) and are spoken with pyttsx3
  (or espeak). The AI can add action tags like [move:forward 1s] [turn:left 90] [stop] [led:on]; this script turns
  them into calls to the hook functions below (edit them for your robot: gpiozero motors, an LED, or an Arduino
  over USB serial running robot_firmware.ino).

  Also built in (no internet needed): alarms and reminders (saved to ~/.yathin_robot/alarms.json), timers,
  a stopwatch, math, unit conversion, the time and date, jokes, and the weather (free Open-Meteo, no key).

Setup:
  pip install vosk pyttsx3 requests sounddevice      (+ pyserial for an Arduino, gpiozero is already on Raspberry Pi OS)
  export YATHIN_API_KEY=yai_...                       (free key: https://yathinlooops.pages.dev/yathinai/api/)

Run:
  python yathin_robot.py                    listen for "Hey Yathin"
  python yathin_robot.py --text "hello"     one question, no microphone (good for testing)
  python yathin_robot.py --chat             type instead of talking
  python yathin_robot.py --serve            + HTTP command server on port 8765 for Yathin Robot Studio
  python yathin_robot.py --gpio             drive motors/LED with gpiozero (pins in GPIO_PINS below)
  python yathin_robot.py --serial /dev/ttyUSB0   send motor commands to an Arduino/ESP32 (robot_firmware.ino)

Yathin AI · Part of Yathin Looops · Created by Yathin Pedamallu
"""
import argparse, ast, datetime as dt, json, math, operator, os, queue, random, re, subprocess, sys, threading, time, urllib.parse, zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

API = os.environ.get("YATHIN_API", "https://yathin-ai.yathinlooops.workers.dev/v1")
HOME = os.path.join(os.path.expanduser("~"), ".yathin_robot")
ALARMS_FILE = os.path.join(HOME, "alarms.json")
MODEL_URL = "https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip"
MODEL_DIR = os.path.join(HOME, "vosk-model-small-en-us-0.15")
STUDIO_URL = "https://yathinlooops.pages.dev/yathinai/robot/studio/"
WAKE = re.compile(r"\b(hey|hi|okay|ok|a|hay)\s+(yathin|yatin|yathan|nathan|within|you then|yet in|yeah thin|athene|athena|ya thin)\b", re.I)
GPIO_PINS = {"left": (17, 18), "right": (22, 23), "led": 25, "trigger": 5, "echo": 6}   # BCM numbers: change to match your wiring
SPEED = 0.8            # motor speed 0..1 for gpiozero
TURN_SECONDS_PER_90 = 0.6   # how long your robot needs to spin 90 degrees: tune this!

os.makedirs(HOME, exist_ok=True)
STATE = {"serial": None, "robot": None, "led": None, "dist": None, "quiet": False, "session": "robot", "stopwatch": None, "lock": threading.Lock()}


# ------------------------------------------------------------------ robot hooks (edit these for your robot)
def _serial_cmd(line, wait=True):
    """Send one command to robot_firmware.ino and wait for its OK / D <cm> reply."""
    ser = STATE["serial"]
    if not ser:
        return None
    with STATE["lock"]:
        ser.reset_input_buffer()
        ser.write((line + "\n").encode())
        if not wait:
            return "OK"
        end = time.time() + 15
        while time.time() < end:
            r = ser.readline().decode(errors="ignore").strip()
            if r.startswith("OK") or r.startswith("D ") or r.startswith("ERR"):
                return r
    return None


def move(direction, seconds):
    """direction 'forward' or 'back'. Runs for `seconds` then stops."""
    print(f"  [robot] move {direction} {seconds}s")
    if STATE["serial"]:
        return _serial_cmd(f"M {'F' if direction == 'forward' else 'B'} {int(seconds * 1000)}")
    if STATE["robot"]:
        (STATE["robot"].forward if direction == "forward" else STATE["robot"].backward)(SPEED)
        time.sleep(seconds)
        STATE["robot"].stop()
    else:
        time.sleep(min(seconds, 0.2))   # no hardware: just print


def turn(direction, degrees):
    """direction 'left' or 'right', degrees 1-360."""
    print(f"  [robot] turn {direction} {degrees}°")
    if STATE["serial"]:
        return _serial_cmd(f"T {'L' if direction == 'left' else 'R'} {int(degrees)}")
    if STATE["robot"]:
        (STATE["robot"].left if direction == "left" else STATE["robot"].right)(SPEED)
        time.sleep(TURN_SECONDS_PER_90 * degrees / 90)
        STATE["robot"].stop()


def stop():
    print("  [robot] stop")
    if STATE["serial"]:
        return _serial_cmd("S")
    if STATE["robot"]:
        STATE["robot"].stop()


def led(on):
    print(f"  [robot] LED {'on' if on else 'off'}")
    if STATE["serial"]:
        return _serial_cmd("LED " + ("1" if on else "0"))
    if STATE["led"]:
        STATE["led"].on() if on else STATE["led"].off()


def distance_cm():
    """Distance to the nearest obstacle in cm (HC-SR04). 999 when there's no sensor."""
    if STATE["serial"]:
        r = _serial_cmd("D?") or ""
        m = re.match(r"D\s+(-?\d+)", r)
        return int(m.group(1)) if m else 999
    if STATE["dist"]:
        return int(STATE["dist"].distance * 100)
    return 999


def setup_hardware(args):
    if args.serial:
        try:
            import serial  # pip install pyserial
            STATE["serial"] = serial.Serial(args.serial, 115200, timeout=1)
            time.sleep(2)   # Arduino resets when the port opens
            print("Connected to the robot on", args.serial)
        except Exception as e:
            print("Couldn't open the serial port:", e)
    if args.gpio:
        try:
            from gpiozero import Robot, LED, DistanceSensor
            STATE["robot"] = Robot(left=GPIO_PINS["left"], right=GPIO_PINS["right"])
            STATE["led"] = LED(GPIO_PINS["led"])
            try:
                STATE["dist"] = DistanceSensor(echo=GPIO_PINS["echo"], trigger=GPIO_PINS["trigger"], max_distance=4)
            except Exception:
                pass
            print("GPIO motors and LED ready")
        except Exception as e:
            print("gpiozero isn't available here (it's for Raspberry Pi):", e)


TAG = re.compile(r"\[(move|turn|stop|led)(?::\s*([a-z]+)(?:\s+([0-9.]+)\s*(?:s|sec|seconds|deg|°)?)?)?\]", re.I)


def run_tags(text):
    """Run every [move:..] [turn:..] [stop] [led:..] tag in text, in order. Returns the text without tags."""
    for m in TAG.finditer(text or ""):
        kind, arg, num = m.group(1).lower(), (m.group(2) or "").lower(), m.group(3)
        try:
            if kind == "move" and arg in ("forward", "back", "backward"):
                move("forward" if arg == "forward" else "back", min(10.0, max(0.2, float(num or 1))))
            elif kind == "turn" and arg in ("left", "right"):
                turn(arg, min(360, max(1, float(num or 90))))
            elif kind == "stop":
                stop()
            elif kind == "led" and arg in ("on", "off"):
                led(arg == "on")
        except Exception as e:
            print("  [robot] action failed:", e)
    return re.sub(r"\s{2,}", " ", TAG.sub("", text or "")).strip()


# ------------------------------------------------------------------ speaking
_tts = None


def say(text):
    text = re.sub(r"[*#_`]+", "", text or "").strip()
    if not text:
        return
    print("Yathin:", text)
    if STATE["quiet"]:
        return
    global _tts
    try:
        if _tts is None:
            import pyttsx3
            _tts = pyttsx3.init()
            _tts.setProperty("rate", 175)
        _tts.say(text)
        _tts.runAndWait()
        return
    except Exception:
        _tts = False
    for cmd in (["espeak-ng", text], ["espeak", text], ["say", text]):
        try:
            subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return
        except Exception:
            continue


def beep():
    if STATE["quiet"]:
        return
    try:
        import numpy as np, sounddevice as sd
        t = np.linspace(0, 0.25, int(16000 * 0.25), False)
        sd.play(0.3 * np.sin(2 * np.pi * 880 * t) * np.exp(-6 * t), 16000)
        sd.wait()
    except Exception:
        print("\a", end="", flush=True)


# ------------------------------------------------------------------ Yathin AI
def ask_ai(text):
    key = os.environ.get("YATHIN_API_KEY", "").strip()
    if not key:
        return "I need an API key first. Get a free one at yathin looops dot pages dot dev, then set YATHIN_API_KEY.", ""
    import urllib.request, urllib.error   # standard library, so --text works even before pip install
    req = urllib.request.Request(API + "/ask", data=json.dumps({"text": text, "session": STATE["session"]}).encode(),
                                 headers={"Authorization": "Bearer " + key, "Content-Type": "application/json", "User-Agent": "yathin-robot/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            j = json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        try:
            return (json.loads(e.read().decode()).get("error") or {}).get("message", "Something went wrong."), ""
        except Exception:
            return f"Yathin AI said error {e.code}.", ""
    except Exception:
        return "I can't reach Yathin AI right now. Check the internet connection.", ""
    return j.get("reply", ""), j.get("raw", j.get("reply", ""))


# ------------------------------------------------------------------ alarms + reminders (local, saved to JSON)
def load_alarms():
    try:
        with open(ALARMS_FILE) as f:
            return json.load(f)
    except Exception:
        return []


def save_alarms(a):
    with open(ALARMS_FILE, "w") as f:
        json.dump(a, f, indent=2)


def add_alarm(when, text="", kind="alarm", action=""):
    a = load_alarms()
    item = {"id": int(time.time() * 1000) % 10**9, "at": when.isoformat(timespec="seconds"), "text": text, "kind": kind, "action": action}
    a.append(item)
    save_alarms(a)
    return item


def nice_time(t):
    now = dt.datetime.now()
    s = t.strftime("%I:%M %p").lstrip("0")
    if t.date() == now.date():
        return s
    if t.date() == (now + dt.timedelta(days=1)).date():
        return s + " tomorrow"
    return s + t.strftime(" on %A")


def parse_when(s, now=None):
    """'7 am', '7:30 pm', '17:00', 'noon', 'in 20 minutes', 'in 2 hours', 'tomorrow at 6 am' -> datetime (or None)."""
    now = now or dt.datetime.now()
    s = s.lower()
    m = re.search(r"\bin\s+(an?|\d+(?:\.\d+)?)\s*(second|sec|minute|min|hour|hr)s?\b", s)
    if m:
        n = 1 if m.group(1) in ("a", "an") else float(m.group(1))
        return now + dt.timedelta(seconds=n * {"s": 1, "m": 60, "h": 3600}[m.group(2)[0]])
    if "noon" in s:
        h, mi = 12, 0
    elif "midnight" in s:
        h, mi = 0, 0
    else:
        m = re.search(r"\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)", s) or re.search(r"\b(?:at|for)\s+(\d{1,2}):(\d{2})\b()", s) or re.search(r"\b(?:at|for)\s+(\d{1,2})\b()", s)
        if not m:
            return None
        h, mi, ap = int(m.group(1)), int(m.group(2) or 0), (m.group(3) or "").replace(".", "")
        if ap == "pm" and h < 12:
            h += 12
        if ap == "am" and h == 12:
            h = 0
        if h > 23 or mi > 59:
            return None
    t = now.replace(hour=h, minute=mi, second=0, microsecond=0)
    if "tomorrow" in s or t <= now:
        t += dt.timedelta(days=1)
    return t


def alarm_loop():
    while True:
        try:
            a, now, left, due = load_alarms(), dt.datetime.now(), [], []
            for x in a:
                (due if dt.datetime.fromisoformat(x["at"]) <= now else left).append(x)
            if due:
                save_alarms(left)
                for x in due:
                    beep(); beep()
                    word = {"alarm": "Alarm", "timer": "Timer's done", "reminder": "Reminder"}.get(x["kind"], "Reminder")
                    say(f"{word}! {x['text']}".strip() if x["text"] else (f"It's {nice_time(now)}. Time to wake up!" if x["kind"] == "alarm" else word + "!"))
                    if x.get("action"):
                        run_tags(x["action"])
        except Exception as e:
            print("alarm error:", e)
        time.sleep(1)


# ------------------------------------------------------------------ local skills (work offline)
JOKES = ["Why did the robot go on vacation? It needed to recharge its batteries.",
         "What do you call a robot that takes the long way around? R2 detour.",
         "Why was the math book sad? It had too many problems.",
         "What do you call a pile of cats? A meow-ntain.",
         "Why don't skeletons fight each other? They don't have the guts.",
         "How does a computer get drunk? It takes screenshots."]
OPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv, ast.Pow: operator.pow, ast.Mod: operator.mod, ast.USub: operator.neg, ast.UAdd: operator.pos}


def safe_math(expr):
    def ev(n):
        if isinstance(n, ast.Expression):
            return ev(n.body)
        if isinstance(n, ast.Constant) and isinstance(n.value, (int, float)):
            return n.value
        if isinstance(n, ast.BinOp) and type(n.op) in OPS:
            if isinstance(n.op, ast.Pow) and abs(ev(n.right)) > 100:
                raise ValueError
            return OPS[type(n.op)](ev(n.left), ev(n.right))
        if isinstance(n, ast.UnaryOp) and type(n.op) in OPS:
            return OPS[type(n.op)](ev(n.operand))
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "sqrt" and len(n.args) == 1:
            return math.sqrt(ev(n.args[0]))
        raise ValueError
    return ev(ast.parse(expr, mode="eval"))


def math_skill(s):
    t = s.lower().replace("what's", "what is").replace(",", "")
    m = re.search(r"(?:what is|calculate|how much is)\s+(.+?)\??$", t)
    if not m:
        return None
    e = re.sub(r"^(the|a)\s+", "", m.group(1))
    e = re.sub(r"square root of\s+([\d.]+)", r"sqrt(\1)", e)
    for a, b in (("plus", "+"), ("minus", "-"), ("times", "*"), ("multiplied by", "*"), ("x", "*"), ("divided by", "/"), ("over", "/"), ("to the power of", "**"), ("squared", "**2"), ("cubed", "**3"), ("percent of", "/100*"), ("mod", "%")):
        e = re.sub(r"\b" + re.escape(a) + r"\b", b, e)
    e = e.replace("×", "*").replace("÷", "/").replace("^", "**")
    if not re.fullmatch(r"[\d.\s+\-*/%()sqrt]+", e) or not re.search(r"\d", e) or not re.search(r"[+\-*/%]|sqrt", e):
        return None
    try:
        v = safe_math(e)
    except Exception:
        return None
    v = round(v, 6)
    return f"That's {int(v) if v == int(v) else v}."


UNITS = {  # to a base unit per dimension
    "length": {"mm": .001, "millimeter": .001, "cm": .01, "centimeter": .01, "m": 1, "meter": 1, "km": 1000, "kilometer": 1000, "in": .0254, "inch": .0254, "inches": .0254, "ft": .3048, "foot": .3048, "feet": .3048, "yard": .9144, "mile": 1609.344},
    "mass": {"g": 1, "gram": 1, "kg": 1000, "kilogram": 1000, "oz": 28.3495, "ounce": 28.3495, "lb": 453.592, "lbs": 453.592, "pound": 453.592, "ton": 907185},
    "volume": {"ml": .001, "milliliter": .001, "l": 1, "liter": 1, "litre": 1, "cup": .236588, "pint": .473176, "quart": .946353, "gallon": 3.78541, "tablespoon": .0147868, "teaspoon": .00492892},
    "speed": {"mph": .44704, "kph": 1 / 3.6, "km/h": 1 / 3.6, "m/s": 1},
    "time": {"second": 1, "minute": 60, "hour": 3600, "day": 86400, "week": 604800}}


def _unit(u):
    u = u.lower().strip().rstrip(".")
    for cand in (u, u[:-1] if u.endswith("s") else u, u[:-2] if u.endswith("es") else u):
        for dim, tbl in UNITS.items():
            if cand in tbl:
                return dim, tbl[cand]
    u = re.sub(r"^degrees?\s+", "", u)
    if u in ("celsius", "c", "centigrade"):
        return "temp", "c"
    if u in ("fahrenheit", "f"):
        return "temp", "f"
    if u in ("kelvin", "kelvins", "k"):
        return "temp", "k"
    return None, None


def convert_skill(s):
    l = s.lower().strip().rstrip("?")
    r = re.search(r"how many\s+([a-z/ ]+?)\s+(?:are\s+)?in\s+(-?[\d.]+)\s*([a-z/ ]+)$", l)
    if r:   # "how many feet in 3 meters"
        l = f"{r.group(2)} {r.group(3)} to {r.group(1)}"
    m = re.search(r"(?:convert\s+)?(-?[\d.]+)\s*([a-z/ ]+?)\s+(?:to|in|into)\s+([a-z/ ]+?)$", l)
    if not m:
        return None
    n, a, b = float(m.group(1)), m.group(2), m.group(3)
    da, fa = _unit(a)
    db, fb = _unit(b)
    if not da or da != db:
        return None
    if da == "temp":
        c = {"c": n, "f": (n - 32) * 5 / 9, "k": n - 273.15}[fa]
        v = {"c": c, "f": c * 9 / 5 + 32, "k": c + 273.15}[fb]
    else:
        v = n * fa / fb
    v = round(v, 3)
    return f"{m.group(1)} {a.strip()} is about {int(v) if v == int(v) else v} {b.strip()}."


WMO = {0: "clear", 1: "mostly clear", 2: "partly cloudy", 3: "cloudy", 45: "foggy", 48: "foggy", 51: "drizzly", 53: "drizzly", 55: "drizzly", 61: "rainy", 63: "rainy", 65: "very rainy", 71: "snowy", 73: "snowy", 75: "very snowy", 80: "showery", 81: "showery", 82: "stormy with showers", 95: "stormy", 96: "stormy with hail", 99: "stormy with hail"}


def weather_skill(s):
    import requests
    tomorrow = "tomorrow" in s.lower()
    lat, lon, place = os.environ.get("YATHIN_LAT"), os.environ.get("YATHIN_LON"), os.environ.get("YATHIN_CITY", "")
    try:
        if place and not lat:
            g = requests.get("https://geocoding-api.open-meteo.com/v1/search", params={"name": place, "count": 1}, timeout=10).json()["results"][0]
            lat, lon = g["latitude"], g["longitude"]
        if not lat:
            return "Tell me where you are first: set YATHIN_CITY to your city, like export YATHIN_CITY=Dallas."
        w = requests.get("https://api.open-meteo.com/v1/forecast", params={"latitude": lat, "longitude": lon, "current": "temperature_2m,weather_code", "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max", "temperature_unit": os.environ.get("YATHIN_TEMP", "fahrenheit"), "timezone": "auto", "forecast_days": 2}, timeout=10).json()
        u = "degrees"
        if tomorrow:
            d = w["daily"]
            return f"Tomorrow{(' in ' + place) if place else ''} looks {WMO.get(d['weather_code'][1], 'mixed')}, with a high of {round(d['temperature_2m_max'][1])} and a low of {round(d['temperature_2m_min'][1])} {u}, and a {d['precipitation_probability_max'][1]} percent chance of rain."
        c, d = w["current"], w["daily"]
        return f"It's {round(c['temperature_2m'])} {u} and {WMO.get(c['weather_code'], 'mixed')}{(' in ' + place) if place else ''}. Today's high is {round(d['temperature_2m_max'][0])}."
    except Exception:
        return "I couldn't get the weather right now."


def local_skill(text):
    """Answer things the robot can do on its own. Returns the reply, or None to ask Yathin AI."""
    s = text.strip()
    l = s.lower()
    if re.search(r"\b(what time is it|what's the time|current time|tell me the time)\b", l):
        return "It's " + dt.datetime.now().strftime("%I:%M %p").lstrip("0") + "."
    if re.search(r"\b(what's the date|what is the date|what day is it|today's date)\b", l):
        return "Today is " + dt.datetime.now().strftime("%A, %B %d").replace(" 0", " ") + "."
    if "weather" in l:
        return weather_skill(l)
    if re.search(r"\b(tell me a joke|joke)\b", l):
        return random.choice(JOKES)
    if re.search(r"\b(play a sound|beep|make a sound)\b", l):
        beep(); beep()
        return "Beep boop!"
    # alarms and reminders
    if re.search(r"\b(what are my|list my|show my|do i have any)\s+(alarms|reminders|timers)\b", l):
        a = sorted(load_alarms(), key=lambda x: x["at"])
        if not a:
            return "You don't have any alarms or reminders."
        return "You have " + "; ".join(f"{'an alarm' if x['kind'] == 'alarm' else 'a ' + x['kind']} at {nice_time(dt.datetime.fromisoformat(x['at']))}{(' to ' + x['text']) if x['text'] else ''}" for x in a[:6]) + "."
    if re.search(r"\b(cancel|delete|remove|turn off|clear)\b.*\b(alarm|reminder|timer)s?\b", l):
        a = load_alarms()
        if re.search(r"\ball\b", l):
            save_alarms([])
            return f"Done, I cleared {len(a)}." if a else "There's nothing to cancel."
        t = parse_when(l)
        kind = "timer" if "timer" in l else "alarm" if "alarm" in l else "reminder"
        keep, gone = [], []
        for x in a:
            at = dt.datetime.fromisoformat(x["at"])
            hit = (t and at.hour == t.hour and at.minute == t.minute) or (not t and x["kind"] == kind) or (x["text"] and x["text"].lower() in l)
            (gone if hit and not gone else keep).append(x)
        if not gone:
            return "I couldn't find that one."
        save_alarms(keep)
        return f"Okay, I cancelled the {gone[0]['kind']} at {nice_time(dt.datetime.fromisoformat(gone[0]['at']))}."
    m = re.search(r"\b(?:set|start)\s+(?:a|an)?\s*(\d+(?:\.\d+)?|a|an|one|two|three|five|ten)\s*(second|minute|hour)s?\s+timer\b", l) or re.search(r"\b(?:set|start)\s+(?:a|an)?\s*timer\s+(?:for\s+)?(\d+(?:\.\d+)?|a|an|one|two|three|five|ten)\s*(second|sec|minute|min|hour)s?\b", l)
    if m:
        words = {"a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "five": 5, "ten": 10}
        n = float(words.get(m.group(1), m.group(1) if m.group(1)[0].isdigit() else 1))
        unit = {"s": "second", "m": "minute", "h": "hour"}[m.group(2)[0]]
        add_alarm(dt.datetime.now() + dt.timedelta(seconds=n * {"second": 1, "minute": 60, "hour": 3600}[unit]), "", "timer")
        return f"Timer set for {int(n) if n == int(n) else n} {unit}{'s' if n != 1 else ''}."
    if "stopwatch" in l:
        if re.search(r"\b(stop|pause|end)\b", l):
            if not STATE["stopwatch"]:
                return "The stopwatch isn't running."
            sec = time.time() - STATE["stopwatch"]
            STATE["stopwatch"] = None
            return f"Stopwatch stopped at {int(sec // 60)} minutes and {sec % 60:.1f} seconds." if sec >= 60 else f"Stopwatch stopped at {sec:.1f} seconds."
        if re.search(r"\b(how long|check|time)\b", l) and STATE["stopwatch"]:
            return f"{time.time() - STATE['stopwatch']:.0f} seconds so far."
        STATE["stopwatch"] = time.time()
        return "Stopwatch started."
    if re.search(r"\b(set|make)\b.*\balarm\b|\bwake me( up)?\b", l):
        t = parse_when(l)
        if not t:
            return "What time should I set the alarm for?"
        add_alarm(t, "", "alarm")
        return f"Alarm set for {nice_time(t)}."
    if re.search(r"\bremind me\b", l):
        t = parse_when(l)
        if not t:
            return "When should I remind you?"
        what = re.sub(r"\b(in\s+(an?|\d+(\.\d+)?)\s*(second|sec|minute|min|hour|hr)s?|tomorrow|(at|for)\s+\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?)?|\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?)|noon|midnight)\b", "", l)
        what = re.sub(r"^.*?remind me\s*(to|that|about)?\s*", "", what).strip(" .?!,") or ""
        action = "[led:on]" if re.search(r"\b(light|led)\b", what) else ""
        add_alarm(t, what, "reminder", action)
        return f"Okay, I'll remind you{(' to ' + what) if what else ''} at {nice_time(t)}."
    for f in (convert_skill, math_skill):
        r = f(s)
        if r:
            return r
    return None


def handle(text):
    """One thing the user said -> spoken answer + robot actions. Returns the reply text."""
    text = (text or "").strip()
    if not text:
        return ""
    if re.fullmatch(r"(stop|halt|freeze)[.! ]*", text.lower()):
        stop()
        say("Stopping.")
        return "Stopping."
    reply = local_skill(text)
    raw = reply
    if reply is None:
        reply, raw = ask_ai(text)
    if raw and raw != reply:   # the AI asked for actions: say the words, then move
        clean = run_tags(raw)
        say(clean or reply)
        return clean or reply
    say(reply)
    return reply


# ------------------------------------------------------------------ HTTP command server for Yathin Robot Studio
def run_command(line):
    """Studio command language (same as robot_firmware.ino): M F 1000 | M B 1000 | T L 90 | T R 90 | S | LED 1 | LED 0 | D? | BEEP 200 | SAY text | ASK text | ALARM 07:30 text"""
    p = line.strip().split(" ", 1)
    c, rest = p[0].upper(), (p[1] if len(p) > 1 else "")
    try:
        if c == "M":
            d, ms = rest.split()
            move("forward" if d.upper() == "F" else "back", int(ms) / 1000)
        elif c == "T":
            d, deg = rest.split()
            turn("left" if d.upper() == "L" else "right", float(deg))
        elif c == "S":
            stop()
        elif c == "LED":
            led(rest.strip() == "1")
        elif c == "D?":
            return f"D {distance_cm()}"
        elif c == "BEEP":
            if STATE["serial"]:
                _serial_cmd("BEEP " + (rest.strip() or "200"))
            beep()
        elif c == "SAY":
            say(rest)
        elif c == "ASK":
            return "R " + handle(rest)
        elif c == "ALARM":
            hm, _, txt = rest.partition(" ")
            t = parse_when("at " + hm)
            if not t:
                return "ERR time"
            add_alarm(t, txt, "alarm" if not txt else "reminder")
        else:
            return "ERR unknown"
        return "OK"
    except Exception as e:
        return "ERR " + str(e)[:80]


STUDIO_FILES = ["index.html", "studio.js", "manifest.webmanifest", "sw.js", "icon-192.png", "icon-512.png", "blockly/blockly_compressed.js", "blockly/blocks_compressed.js", "blockly/javascript_compressed.js", "blockly/python_compressed.js", "blockly/en.js",
                "blockly/media/sprites.png", "blockly/media/sprites.svg", "blockly/media/click.mp3", "blockly/media/delete.mp3", "blockly/media/disconnect.mp3",
                "blockly/media/1x1.gif", "blockly/media/dropdown-arrow.svg", "blockly/media/delete-icon.svg", "blockly/media/foldout-icon.svg", "blockly/media/resize-handle.svg",
                "blockly/media/handopen.cur", "blockly/media/handclosed.cur", "blockly/media/handdelete.cur"]


def studio_cache():
    """Download Yathin Robot Studio once so it can be opened from the robot itself (http://robot-ip:8765/)."""
    d = os.path.join(HOME, "studio")
    if os.path.exists(os.path.join(d, "index.html")):
        return d
    try:
        import requests
        for f in STUDIO_FILES:
            r = requests.get(STUDIO_URL + f, timeout=30)
            if r.ok:
                os.makedirs(os.path.dirname(os.path.join(d, f)), exist_ok=True)
                open(os.path.join(d, f), "wb").write(r.content)
    except Exception as e:
        print("Couldn't download Robot Studio:", e)
    return d


class Cmd(BaseHTTPRequestHandler):
    def _send(self, code, body, ctype="text/plain; charset=utf-8"):
        b = body if isinstance(body, bytes) else body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_OPTIONS(self):
        self._send(204, b"")

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == "/cmd":
            out = [run_command(x) for x in urllib.parse.parse_qs(u.query).get("c", [])]
            return self._send(200, "\n".join(out) or "ERR empty")
        if u.path == "/status":
            return self._send(200, json.dumps({"ok": True, "name": "Yathin Robot", "serial": bool(STATE["serial"]), "gpio": bool(STATE["robot"]), "alarms": len(load_alarms())}), "application/json")
        d = studio_cache()
        f = os.path.normpath(os.path.join(d, (u.path.lstrip("/") or "index.html")))
        if f.startswith(d) and os.path.isfile(f):
            ct = {"html": "text/html", "js": "text/javascript", "png": "image/png", "webmanifest": "application/manifest+json", "svg": "image/svg+xml", "mp3": "audio/mpeg", "gif": "image/gif", "cur": "image/x-icon", "json": "application/json"}.get(f.rsplit(".", 1)[-1], "application/octet-stream")
            return self._send(200, open(f, "rb").read(), ct)
        self._send(404, "not found")

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        lines = [x for x in self.rfile.read(n).decode(errors="ignore").splitlines() if x.strip()]
        self._send(200, "\n".join(run_command(x) for x in lines) or "ERR empty")

    def log_message(self, *a):
        pass


def serve(port):
    srv = ThreadingHTTPServer(("0.0.0.0", port), Cmd)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    print(f"Robot Studio commands: http://<this-computer's-ip>:{port}/cmd?c=M%20F%201000   (open http://localhost:{port}/ for the Studio)")


# ------------------------------------------------------------------ listening (Vosk, offline)
def get_model():
    if not os.path.isdir(MODEL_DIR):
        import requests
        print("Downloading the small English speech model (about 40 MB, first run only)...")
        z = os.path.join(HOME, "model.zip")
        with requests.get(MODEL_URL, stream=True, timeout=60) as r:
            r.raise_for_status()
            with open(z, "wb") as f:
                for chunk in r.iter_content(1 << 16):
                    f.write(chunk)
        zipfile.ZipFile(z).extractall(HOME)
        os.remove(z)
    return MODEL_DIR


def listen_forever(wake_on=True):
    import sounddevice as sd
    from vosk import Model, KaldiRecognizer
    model = Model(get_model())
    rate = int(sd.query_devices(None, "input")["default_samplerate"])
    rec = KaldiRecognizer(model, rate)
    q = queue.Queue()

    def cb(indata, frames, t, status):
        q.put(bytes(indata))

    awake_until = 0.0
    with sd.RawInputStream(samplerate=rate, blocksize=8000, dtype="int16", channels=1, callback=cb):
        print('Listening. Say "Hey Yathin" ... (Ctrl+C to quit)')
        while True:
            data = q.get()
            if not rec.AcceptWaveform(data):
                continue
            heard = json.loads(rec.Result()).get("text", "").strip()
            if not heard:
                continue
            m = WAKE.search(heard)
            if wake_on and not m and time.time() > awake_until:
                continue
            rest = heard[m.end():].strip() if m else heard
            if m and not rest:   # just the wake word: chime and listen for the question
                beep()
                awake_until = time.time() + 8
                continue
            awake_until = 0
            print("You:", rest)
            handle(rest)
            with q.mutex:      # don't hear ourselves talking
                q.queue.clear()
            rec.Reset()


# ------------------------------------------------------------------ helpers for programs made in Yathin Robot Studio ("Download Python")
def robot_start(argv=None):
    """Call once at the top of a Studio program: reads --gpio / --serial PORT / --quiet and starts the alarm clock."""
    ap = argparse.ArgumentParser(add_help=False)
    ap.add_argument("--serial"); ap.add_argument("--gpio", action="store_true"); ap.add_argument("--quiet", action="store_true")
    a, _ = ap.parse_known_args(argv)
    STATE["quiet"] = a.quiet
    setup_hardware(a)
    threading.Thread(target=alarm_loop, daemon=True).start()


def wait(seconds):
    time.sleep(seconds)


def obstacle(cm=20):
    """True when something is closer than cm."""
    return distance_cm() < cm


def ask(text):
    """Ask Yathin AI (or a built-in skill); speaks the answer, runs any moves, and returns the text."""
    return handle(text)


def alarm(hhmm, text=""):
    """Set an alarm (no text) or a reminder (with text), like alarm("07:30", "brush your teeth")."""
    t = parse_when("at " + hhmm)
    if t:
        add_alarm(t, text, "reminder" if text else "alarm")
    return t


def keep_running():
    """Keep the program alive so alarms and reminders can ring (Ctrl+C to quit)."""
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        stop()


def main():
    ap = argparse.ArgumentParser(description="Yathin Robot: a talking robot powered by Yathin AI")
    ap.add_argument("--text", help="ask one thing and exit (no microphone)")
    ap.add_argument("--chat", action="store_true", help="type instead of talking")
    ap.add_argument("--serve", nargs="?", const=8765, type=int, help="run the Robot Studio command server (default port 8765)")
    ap.add_argument("--serial", help="Arduino/ESP32 port running robot_firmware.ino, like /dev/ttyUSB0 or COM3")
    ap.add_argument("--gpio", action="store_true", help="drive motors + LED on Raspberry Pi pins with gpiozero")
    ap.add_argument("--no-wake", action="store_true", help="answer everything it hears (no 'Hey Yathin')")
    ap.add_argument("--quiet", action="store_true", help="print answers instead of speaking them")
    ap.add_argument("--session", default="robot", help="memory session name for /v1/ask")
    args = ap.parse_args()
    STATE["quiet"], STATE["session"] = args.quiet, args.session
    setup_hardware(args)
    if args.text:
        print("You:", args.text)
        r = handle(args.text)
        sys.exit(0 if r else 1)
    threading.Thread(target=alarm_loop, daemon=True).start()
    if args.serve:
        serve(args.serve)
    try:
        if args.chat:
            print("Type to talk to Yathin (Ctrl+C to quit).")
            while True:
                handle(input("You: "))
        else:
            try:
                listen_forever(not args.no_wake)
            except ImportError as e:
                print("Voice needs: pip install vosk sounddevice  (", e, ")\nFalling back to typing.")
                while True:
                    handle(input("You: "))
    except (KeyboardInterrupt, EOFError):
        stop()
        print("\nBye!")


if __name__ == "__main__":
    main()
