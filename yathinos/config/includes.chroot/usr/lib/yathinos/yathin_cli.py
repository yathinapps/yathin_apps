#!/usr/bin/env python3
"""yathin: the Yathin OS command-line helper for coding in the Terminal.

  yathin lang [LANG]     pick your coding language (arrow keys or numbers); installs it if missing
  yathin new NAME        make a starter file in your language and open it in Code
  yathin run FILE        run a file with the right compiler or interpreter
  yathin ai "REQUEST"    ask Yathin AI for code or commands (it sees this folder, your language
                         and your last error). With no request it helps with your last error.
  yathin help            this list

Your language is kept in ~/.config/yathin/lang and shown in the prompt. Each run writes
~/.cache/yathin/term-context.json, which Yathin AI's "Help with my code" button reads.

Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dev_langs as dl  # noqa: E402

VERSION = "0.2.4"
WORKER_URL = os.environ.get("YATHIN_AI_URL", "https://yathin-ai.yathinlooops.workers.dev")
DEFAULT_LANG = "python"
TIP = "Type 'yathin lang' to switch coding language, 'yathin ai' for help"


def config_dir():
    return os.path.join(os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config"), "yathin")


def cache_dir():
    return os.path.join(os.environ.get("XDG_CACHE_HOME") or os.path.expanduser("~/.cache"), "yathin")


def lang_file():
    return os.path.join(config_dir(), "lang")


def context_file():
    return os.path.join(cache_dir(), "term-context.json")


# ------------------------------------------------------------------ languages
LANG_IDS = [row[0] for row in dl.LANGS]
ALIASES = {"py": "python", "python3": "python", "js": "javascript", "node": "javascript", "nodejs": "javascript",
           "c++": "cpp", "cxx": "cpp", "golang": "go", "rs": "rust", "rb": "ruby", "c#": "csharp",
           "cs": "csharp", "sql": "sqlite", "sh": "bash", "shell": "bash", "pl": "perl"}

# extension -> language id (for `yathin run` and `yathin new NAME.ext`)
EXT_LANG = {".py": "python", ".js": "javascript", ".mjs": "javascript", ".c": "c", ".cpp": "cpp", ".cc": "cpp",
            ".cxx": "cpp", ".java": "java", ".go": "go", ".rs": "rust", ".rb": "ruby", ".php": "php",
            ".lua": "lua", ".cs": "csharp", ".r": "r", ".sql": "sqlite", ".pl": "perl", ".sh": "bash"}


def norm_lang(name):
    n = (name or "").strip().lower()
    n = ALIASES.get(n, n)
    if n in LANG_IDS:
        return n
    for row in dl.LANGS:   # "C++", "JavaScript (Node.js)", "Go"
        if n and (row[1].lower() == n or row[1].lower().split(" ")[0] == n):
            return row[0]
    return None


def lang_name(lid):
    return dl.lang(lid)[1]


def ext_of(lid):
    return os.path.splitext(dl.lang(lid)[5])[1]


def current_lang():
    try:
        with open(lang_file(), encoding="utf-8") as f:
            lid = norm_lang(f.read())
        if lid:
            return lid
    except OSError:
        pass
    return DEFAULT_LANG


def set_lang(lid):
    os.makedirs(config_dir(), exist_ok=True)
    tmp = lang_file() + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(lid + "\n")
    os.replace(tmp, lang_file())


def prompt_label(lid=None):
    """Short label shown in the prompt: (python)."""
    return (lid or current_lang())


# ------------------------------------------------------------------ context
def dir_listing(path=".", limit=60):
    try:
        names = sorted(os.listdir(path), key=str.lower)
    except OSError:
        return []
    out = []
    for n in names:
        if n.startswith(".") or n in ("__pycache__", "node_modules"):
            continue
        out.append(n + ("/" if os.path.isdir(os.path.join(path, n)) else ""))
    extra = len(out) - limit
    out = out[:limit]
    if extra > 0:
        out.append("... and %d more" % extra)
    return out


def load_context():
    try:
        with open(context_file(), encoding="utf-8") as f:
            j = json.load(f)
        return j if isinstance(j, dict) else {}
    except (OSError, ValueError):
        return {}


def save_context(**upd):
    """Update ~/.cache/yathin/term-context.json (cwd, files, language, last run and error)."""
    ctx = load_context()
    ctx.update(upd)
    ctx["cwd"] = os.getcwd()
    ctx["files"] = dir_listing()
    ctx["lang"] = current_lang()
    ctx["updated"] = time.strftime("%Y-%m-%d %H:%M:%S")
    try:
        os.makedirs(cache_dir(), exist_ok=True)
        tmp = context_file() + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(ctx, f, indent=2)
        os.replace(tmp, context_file())
    except OSError:
        pass
    return ctx


def context_text(ctx, cwd=None, files=None, lang=None):
    """The context block sent to Yathin AI (also used by the Yathin AI app's Help with my code)."""
    cwd = cwd or ctx.get("cwd") or os.getcwd()
    files = files if files is not None else (ctx.get("files") or [])
    lid = norm_lang(lang or ctx.get("lang") or "") or DEFAULT_LANG
    lines = ["[Terminal context from Yathin OS]",
             "Current folder: %s" % cwd.replace(os.path.expanduser("~"), "~", 1),
             "Coding language: %s" % lang_name(lid),
             "Files here: %s" % (", ".join(files) if files else "(empty folder)")]
    err = (ctx.get("last_error") or "").strip()
    if err:
        lines.append("Last run: `%s` (file %s) failed with exit code %s. Its error output:" % (
            ctx.get("last_command", "?"), ctx.get("last_file", "?"), ctx.get("exit_code", "?")))
        lines.append("```\n%s\n```" % err[-3000:])
        src = ctx.get("last_file")
        if src:
            p = src if os.path.isabs(src) else os.path.join(cwd, src)
            try:
                if os.path.getsize(p) <= 12000:
                    with open(p, encoding="utf-8", errors="replace") as f:
                        lines.append("Contents of %s:\n```\n%s\n```" % (os.path.basename(p), f.read()))
            except OSError:
                pass
    return "\n".join(lines)


# ------------------------------------------------------------------ yathin lang
def _getch():
    import termios
    import tty
    fd = sys.stdin.fileno()
    old = termios.tcgetattr(fd)
    try:
        tty.setraw(fd)
        c = os.read(fd, 1).decode(errors="ignore")
        if c == "\x1b":
            c += os.read(fd, 2).decode(errors="ignore")
        return c
    finally:
        termios.tcsetattr(fd, termios.TCSADRAIN, old)


def _menu_lines(sel, cur, which):
    out = ["Pick your coding language (↑/↓ or a number, Enter to choose, q to cancel):", ""]
    for i, row in enumerate(dl.LANGS):
        mark = "✓ installed" if dl.installed(row[0], which=which) else "  not installed"
        star = " (current)" if row[0] == cur else ""
        line = "%s %2d. %-22s %s%s" % (">" if i == sel else " ", i + 1, row[1], mark, star)
        out.append("\x1b[7m%s\x1b[0m" % line if i == sel else line)
    return out


def pick_interactive(cur, which=shutil.which):
    """Arrow-key / number menu. Returns a language id or None."""
    sel = LANG_IDS.index(cur) if cur in LANG_IDS else 0
    num = ""
    drawn = 0
    out = sys.stdout
    out.write("\x1b[?25l")
    try:
        while True:
            if drawn:
                out.write("\x1b[%dA" % drawn)
            lines = _menu_lines(sel, cur, which)
            for ln in lines:
                out.write("\r\x1b[2K" + ln + "\n")
            out.write("\r\x1b[2K" + ("Number: " + num if num else ""))
            out.flush()
            drawn = len(lines)
            c = _getch()
            if c in ("\x1b[A", "k"):
                sel, num = (sel - 1) % len(LANG_IDS), ""
            elif c in ("\x1b[B", "j", "\t"):
                sel, num = (sel + 1) % len(LANG_IDS), ""
            elif c.isdigit():
                num = (num + c)[-2:]
                n = int(num)
                if 1 <= n <= len(LANG_IDS):
                    sel = n - 1
                if n * 10 > len(LANG_IDS):     # no two-digit number can start with it: done typing
                    num = ""
            elif c in ("\x7f", "\b"):
                num = num[:-1]
            elif c in ("\r", "\n", " "):
                return LANG_IDS[sel]
            elif c in ("q", "Q", "\x1b", "\x03", "\x04"):
                return None
    finally:
        out.write("\r\x1b[2K\x1b[?25h\n")
        out.flush()


def ask_yes(q, default=False, inp=input):
    try:
        a = inp("%s (y/n) " % q).strip().lower()
    except (EOFError, KeyboardInterrupt):
        print()
        return False
    if not a:
        return default
    return a[0] == "y"


def install_lang(lid, run=subprocess.call):
    cmd = dl.install_cmd(lid)
    if not cmd:
        print("%s comes with Yathin OS but its command is missing here." % lang_name(lid))
        return False
    print("Installing %s with Yathin Dev's installer (it asks for your password)…" % lang_name(lid))
    try:
        rc = run(cmd)
    except OSError as e:
        print("Couldn't start the installer: %s" % e)
        return False
    if rc == 0:
        print("%s is installed." % lang_name(lid))
        return True
    print("The install didn't finish (check your internet, or it was cancelled).")
    return False


def cmd_lang(args, which=shutil.which, inp=input, run=subprocess.call, isatty=None):
    cur = current_lang()
    isatty = sys.stdin.isatty() and sys.stdout.isatty() if isatty is None else isatty
    if args:
        lid = norm_lang(args[0])
        if lid is None:
            print("I don't know '%s'. Pick one of: %s" % (args[0], ", ".join(LANG_IDS)))
            return 2
    elif not isatty:
        print("Current language: %s" % lang_name(cur))
        for i, row in enumerate(dl.LANGS):
            print("%2d. %-22s %s" % (i + 1, row[1], "installed" if dl.installed(row[0], which=which) else "-"))
        print("Choose with: yathin lang NAME")
        return 0
    else:
        lid = pick_interactive(cur, which)
        if lid is None:
            print("No change. Still %s." % lang_name(cur))
            return 1
    if not dl.installed(lid, which=which):
        print("%s isn't installed yet." % lang_name(lid))
        if not dl.install_cmd(lid):
            print("It should come with Yathin OS. Try reinstalling it from Yathin Dev.")
            return 1
        if not ask_yes("Install %s now?" % lang_name(lid), True, inp):
            print("Kept %s. Install %s any time from Yathin Dev or with: yathin lang %s" % (
                lang_name(cur), lang_name(lid), lid))
            return 1
        if not install_lang(lid, run):
            return 1
    set_lang(lid)
    save_context()
    print("Coding language: %s. Your prompt shows (%s). Try: yathin new hello" % (lang_name(lid), lid))
    return 0


# ------------------------------------------------------------------ yathin new
def starter_text(lid, stem):
    row = dl.lang(lid)
    text = row[6]
    if lid == "java":
        cls = re.sub(r"\W", "", stem[:1].upper() + stem[1:]) or "Main"
        if cls[0].isdigit():
            cls = "App" + cls
        text = text.replace("public class Hello", "public class " + cls)
    if lid == "csharp":
        text = text.replace("class Hello", "class Program")
    return text


def new_file_path(name, lid):
    root, ext = os.path.splitext(name)
    if ext.lower() in EXT_LANG:
        lid = EXT_LANG[ext.lower()]
    else:
        ext = ext_of(lid)
        root = name
    if lid == "java":   # the class name must match the file name
        base = os.path.basename(root)
        cls = re.sub(r"\W", "", base[:1].upper() + base[1:]) or "Main"
        if cls[0].isdigit():
            cls = "App" + cls
        root = os.path.join(os.path.dirname(root), cls)
    return root + ext, lid


def editor_cmd(path):
    for e in ("geany", "gnome-text-editor"):
        if shutil.which(e):
            return [e, path]
    return None


def cmd_new(args, spawn=None):
    if not args:
        print("Usage: yathin new NAME   (for example: yathin new game)")
        return 2
    path, lid = new_file_path(args[0], current_lang())
    if os.path.exists(path):
        print("%s already exists, so I left it alone. Open it with: geany %s" % (path, path))
        return 1
    d = os.path.dirname(path)
    if d:
        os.makedirs(d, exist_ok=True)
    text = starter_text(lid, os.path.splitext(os.path.basename(path))[0])
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    if text.startswith("#!"):
        os.chmod(path, 0o755)
    print("Made %s (%s)." % (path, lang_name(lid)))
    ed = editor_cmd(path)
    if ed and (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")):
        (spawn or _spawn)(ed)
        print("Opened it in Code. Run it with: yathin run %s" % path)
    else:
        print("Run it with: yathin run %s" % path)
    if not dl.installed(lid):
        print("Note: %s isn't installed yet. Type: yathin lang %s" % (lang_name(lid), lid))
    save_context()
    return 0


def _spawn(argv):
    try:
        subprocess.Popen(argv, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        return True
    except OSError:
        return False


# ------------------------------------------------------------------ yathin run
def run_plan(path, tmpdir):
    """(language id, [steps], stdin file or None). Each step is an argv list; the last one runs the program."""
    ext = os.path.splitext(path)[1].lower()
    lid = EXT_LANG.get(ext)
    if lid is None:
        raise ValueError("I don't know how to run %s files." % (ext or "these"))
    exe = os.path.join(tmpdir, "prog")
    steps = {
        "python": [["python3", path]],
        "javascript": [["node", path]],
        "c": [["gcc", path, "-o", exe, "-lm"], [exe]],
        "cpp": [["g++", path, "-o", exe], [exe]],
        "java": [["java", path]],
        "go": [["go", "run", path]],
        "rust": [["rustc", path, "-o", exe], [exe]],
        "ruby": [["ruby", path]],
        "php": [["php", path]],
        "lua": [["lua5.4", path]],
        "csharp": [["mcs", "-out:" + exe + ".exe", path], ["mono", exe + ".exe"]],
        "r": [["Rscript", path]],
        "sqlite": [["sqlite3", ":memory:"]],
        "perl": [["perl", path]],
        "bash": [["bash", path]],
    }[lid]
    return lid, steps, (path if lid == "sqlite" else None)


def _run_step(argv, stdin_path=None, popen=subprocess.Popen):
    """Runs one step with the terminal's stdin/stdout; stderr is shown live and kept. Returns (rc, stderr)."""
    kept = []
    stdin = open(stdin_path, "rb") if stdin_path else None
    try:
        p = popen(argv, stdin=stdin, stderr=subprocess.PIPE)
    except FileNotFoundError:
        if stdin:
            stdin.close()
        return 127, ""

    def pump():
        for chunk in iter(lambda: p.stderr.read1(4096) if hasattr(p.stderr, "read1") else p.stderr.read(4096), b""):
            try:
                sys.stderr.buffer.write(chunk)
                sys.stderr.flush()
            except (AttributeError, ValueError):
                pass
            kept.append(chunk)
    t = threading.Thread(target=pump, daemon=True)
    t.start()
    try:
        rc = p.wait()
    except KeyboardInterrupt:
        p.terminate()
        rc = p.wait()
    t.join(2)
    if stdin:
        stdin.close()
    return rc, b"".join(kept).decode("utf-8", "replace")


def cmd_run(args, popen=subprocess.Popen, which=shutil.which):
    if not args:
        print("Usage: yathin run FILE   (for example: yathin run hello.py)")
        return 2
    path = args[0]
    if not os.path.isfile(path):
        print("I can't find %s here. Files: %s" % (path, ", ".join(dir_listing()) or "(none)"))
        return 2
    try:
        tmp = tempfile.mkdtemp(prefix="yathin-run-")
        lid, steps, stdin_path = run_plan(path, tmp)
    except ValueError as e:
        print(e)
        return 2
    missing = [s[0] for s in steps if not os.path.isabs(s[0]) and not which(s[0])]
    if missing:
        print("%s isn't installed (needs %s). Type: yathin lang %s" % (lang_name(lid), ", ".join(missing), lid))
        return 127
    shown = " && ".join(" ".join(s) for s in steps)
    rc, err = 0, ""
    for i, step in enumerate(steps):
        rc, err = _run_step(step, stdin_path if i == len(steps) - 1 else None, popen)
        if rc != 0:
            break
    shutil.rmtree(tmp, ignore_errors=True)
    if rc == 0:
        save_context(last_command=shown, last_file=os.path.abspath(path), exit_code=0, last_error="")
    else:
        if not err.strip():
            err = "(exit code %d, no error text)" % rc
        save_context(last_command=shown, last_file=os.path.abspath(path), exit_code=rc, last_error=err[-4000:])
        print("\n\x1b[33mThat didn't work (exit code %d). Type: yathin ai   to get help with this error.\x1b[0m" % rc,
              file=sys.stderr)
    return rc


# ------------------------------------------------------------------ yathin ai
class AIError(Exception):
    pass


KIDSAFE = ("The user is a child (Kids Mode is on): keep everything kid-friendly, gentle, simple and encouraging; "
           "no scary, violent, romantic or grown-up topics; never suggest sudo, deleting files, or installing "
           "anything without a grown-up.")


def kids_on():
    try:
        import kids_mode
        return kids_mode.is_on()
    except Exception:
        return False


def system_prompt(kid=False):
    p = ("You are Yathin AI, the coding helper inside the Yathin OS Terminal (Debian-based Linux, bash). "
         "The user is working in the terminal; you get their current folder, file list, coding language and "
         "their last error. Help with exactly what they ask, in their coding language unless they ask for another. "
         "Be short and friendly. FORMAT: one or two sentences, then the code. Put a whole file in ONE fenced code "
         "block with the language name, and put 'File: <name>' on the line just before it. Put shell commands "
         "(only when needed) in a separate ```bash block, one command per line. To fix an error, give the full "
         "corrected file. Run files with `yathin run <file>`. Never suggest commands that delete the user's files "
         "or need passwords unless they ask.")
    return p + (" " + KIDSAFE if kid else "")


def parse_sse(text):
    out = []
    for line in text.splitlines():
        line = line.strip()
        if not line.startswith("data:"):
            continue
        data = line[5:].strip()
        if not data or data == "[DONE]":
            continue
        try:
            j = json.loads(data)
        except ValueError:
            continue
        for ch in j.get("choices") or []:
            c = (ch.get("delta") or {}).get("content") or (ch.get("message") or {}).get("content")
            if c:
                out.append(c)
    return "".join(out)


def ask_worker(messages, kid=False, timeout=90, opener=None):
    """Asks the Yathin AI Worker on its open, no-key path (mode "code", no Origin header, same as the
    Yathin AI app). Returns the answer text. Raises AIError with a friendly message."""
    if os.environ.get("YATHINOS_NO_NETWORK") and opener is None:
        raise AIError("offline")
    body = {"mode": "code", "messages": messages, "kid": bool(kid)}
    req = urllib.request.Request(WORKER_URL, data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json",
                                          "User-Agent": "YathinOS/%s yathin-cli" % VERSION})
    try:
        with (opener or urllib.request.urlopen)(req, timeout=timeout) as r:
            raw = r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        try:
            j = json.loads(e.read().decode("utf-8", "replace"))
        except Exception:
            j = {}
        if e.code == 429 or j.get("error") == "limit":
            raise AIError("You've used today's free Yathin AI answers. Try again later.")
        raise AIError("Yathin AI is busy right now (%s). Try again in a minute." % e.code)
    except (urllib.error.URLError, OSError, TimeoutError) as e:
        raise AIError("offline") from e
    t = parse_sse(raw).strip()
    if not t:
        raise AIError("Yathin AI sent an empty answer. Try again.")
    return t


FENCE_RE = re.compile(r"```([\w+#.-]*)[^\n]*\n(.*?)```", re.S)
SHELL_TAGS = {"bash", "sh", "shell", "console", "zsh", "terminal"}


def split_answer(text):
    """[(kind, lang_tag, code, filename_hint)] for each fenced block; kind is 'cmd' or 'code'."""
    blocks = []
    for m in FENCE_RE.finditer(text):
        tag, code = m.group(1).lower(), m.group(2).rstrip("\n")
        before = text[:m.start()].rstrip().splitlines()[-1:] or [""]
        hint = None
        fm = re.search(r"(?:File|Filename|Save (?:it )?as)\s*:?\s*`?([\w./-]+\.\w+)`?", before[0], re.I)
        if fm:
            hint = os.path.basename(fm.group(1))
        kind = "cmd" if tag in SHELL_TAGS and not hint else "code"
        if kind == "cmd":
            code = "\n".join(re.sub(r"^\s*\$\s+", "", ln) for ln in code.splitlines())
        blocks.append((kind, tag, code, hint))
    return blocks


TAG_EXT = {"python": ".py", "py": ".py", "javascript": ".js", "js": ".js", "node": ".js", "c": ".c", "cpp": ".cpp",
           "c++": ".cpp", "java": ".java", "go": ".go", "rust": ".rs", "rs": ".rs", "ruby": ".rb", "php": ".php",
           "lua": ".lua", "csharp": ".cs", "cs": ".cs", "c#": ".cs", "r": ".R", "sql": ".sql", "sqlite": ".sql",
           "perl": ".pl", "html": ".html", "css": ".css", "json": ".json", "bash": ".sh", "sh": ".sh"}


def suggest_name(tag, hint, ctx, lid):
    if hint:
        return hint
    lf = ctx.get("last_file")
    if lf and ctx.get("last_error") and os.path.splitext(lf)[1].lower() == TAG_EXT.get(tag, ext_of(lid)).lower():
        return os.path.basename(lf)
    ext = TAG_EXT.get(tag) or ext_of(lid)
    return ("Main" if ext == ".java" else "ai_code") + ext


RISKY_RE = re.compile(r"\b(sudo|pkexec|su|rm|dd|mkfs|shutdown|reboot|chmod\s+-R|chown)\b|>\s*/dev/|:\(\)\s*\{")


def color(text, code):
    return "\x1b[%sm%s\x1b[0m" % (code, text) if sys.stdout.isatty() else text


def show_answer(text):
    def repl(m):
        return color("```" + m.group(1), "2") + "\n" + color(m.group(2).rstrip("\n"), "36") + "\n" + color("```", "2")
    print()
    print(FENCE_RE.sub(lambda m: repl(m) + "\n", text).rstrip())
    print()


def cmd_ai(args, opener=None, inp=input, run_file=None, run_shell=None, isatty=None):
    isatty = sys.stdin.isatty() if isatty is None else isatty
    ctx = load_context()
    lid = current_lang()
    req = " ".join(args).strip()
    if not req:
        if ctx.get("last_error") and ctx.get("cwd") == os.getcwd():
            req = "Help with my code: explain my last error simply and give me the fixed file."
            print(color("Asking Yathin AI about your last error…", "35"))
        elif isatty:
            try:
                req = inp("What should Yathin AI help with? ").strip()
            except (EOFError, KeyboardInterrupt):
                print()
                return 1
        if not req:
            print('Usage: yathin ai "make a number guessing game"')
            return 2
    else:
        print(color("Asking Yathin AI…", "35"))
    kid = kids_on()
    tctx = dict(ctx)
    if tctx.get("cwd") != os.getcwd():       # the last error belongs to another folder
        for k in ("last_error", "last_file", "last_command", "exit_code"):
            tctx.pop(k, None)
    content = req + "\n\n" + context_text(tctx, cwd=os.getcwd(), files=dir_listing(), lang=lid)
    msgs = [{"role": "system", "content": system_prompt(kid)}, {"role": "user", "content": content}]
    try:
        ans = ask_worker(msgs, kid=kid, opener=opener)
    except AIError as e:
        if str(e) == "offline":
            print("You're offline, so Yathin AI can't answer right now. Connect to Wi-Fi and run the same "
                  "command again.")
            if ctx.get("last_error"):
                print("Meanwhile: the error above usually names the line number. Look at that line in Code.")
            return 3
        print(str(e))
        return 3
    save_context(last_ai_request=req[:500])
    show_answer(ans)
    blocks = split_answer(ans)
    if not blocks:
        return 0
    if not isatty:
        print("(Not run: open a Terminal and use yathin ai there to save or run code.)")
        return 0
    did = False
    code = [b for b in blocks if b[0] == "code"]
    cmds = [b for b in blocks if b[0] == "cmd"]
    saved = None
    if code:
        kind, tag, body, hint = code[0] if len(code) == 1 else max(code, key=lambda b: len(b[2]))
        name = suggest_name(tag, hint, tctx, lid)
        if ask_yes("Save the code to %s?" % name, False, inp):
            try:
                other = inp("File name [%s]: " % name).strip()
            except (EOFError, KeyboardInterrupt):
                other = ""
            name = other or name
            if os.path.exists(name) and not ask_yes("%s already exists. Replace it?" % name, False, inp):
                print("Not saved.")
            else:
                d = os.path.dirname(name)
                if d:
                    os.makedirs(d, exist_ok=True)
                with open(name, "w", encoding="utf-8") as f:
                    f.write(body + "\n")
                print("Saved %s." % name)
                saved = name
                did = True
        if saved and os.path.splitext(saved)[1].lower() in EXT_LANG and ask_yes("Run %s now?" % saved, False, inp):
            (run_file or (lambda p: cmd_run([p])))(saved)
    if cmds:
        lines = [ln for b in cmds for ln in b[2].splitlines() if ln.strip() and not ln.strip().startswith("#")]
        if lines:
            if kid and any(RISKY_RE.search(ln) for ln in lines):
                print("Those commands change the computer, so ask a grown-up to run them.")
            else:
                print("Commands:\n" + "\n".join("  $ " + ln for ln in lines))
                if ask_yes("Run these commands?", False, inp):
                    rshell = run_shell or (lambda c: subprocess.call(["bash", "-c", c]))
                    for ln in lines:
                        print(color("$ " + ln, "2"))
                        rc = rshell(ln)
                        if rc != 0:
                            save_context(last_command=ln, last_file="", exit_code=rc,
                                         last_error="(command failed with exit code %d)" % rc)
                            print("That command failed (exit code %d), so I stopped." % rc)
                            break
                    did = True
    if not did:
        print("Nothing was saved or run.")
    return 0


# ------------------------------------------------------------------ help / main
HELP = """yathin: coding helper for the Yathin OS Terminal

  yathin lang            pick your coding language (arrow keys or numbers)
  yathin lang NAME       switch straight to NAME, for example: yathin lang java
                         (a language that isn't installed is offered for install)
  yathin new NAME        make a starter file in your language and open it in Code
  yathin run FILE        run a file with the right compiler or interpreter
  yathin ai "REQUEST"    ask Yathin AI to write code or commands for what you're doing.
                         It sees this folder's file names, your language and your last error,
                         shows its answer, then asks before saving or running anything.
  yathin ai              help with your last error
  yathin help            this list

Current language: {lang}. Languages: {langs}
"""


def cmd_help(_args=None):
    print(HELP.format(lang=lang_name(current_lang()), langs=", ".join(LANG_IDS)))
    return 0


def main(argv):
    if not argv or argv[0] in ("help", "-h", "--help"):
        return cmd_help()
    cmd, args = argv[0], argv[1:]
    if cmd in ("--prompt",):            # used by the bash prompt
        print(prompt_label())
        return 0
    if cmd in ("--tip",):
        print(TIP)
        return 0
    if cmd in ("--version", "version"):
        print("yathin %s" % VERSION)
        return 0
    fn = {"lang": cmd_lang, "language": cmd_lang, "new": cmd_new, "run": cmd_run, "ai": cmd_ai}.get(cmd)
    if fn is None:
        print("Unknown command '%s'." % cmd)
        cmd_help()
        return 2
    try:
        return fn(args)
    except KeyboardInterrupt:
        print()
        return 130


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
