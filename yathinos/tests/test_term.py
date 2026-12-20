"""The `yathin` Terminal helper: language choice, starters, run, Yathin AI (mocked HTTP), context file."""
import io
import json
import os
import shutil
import sys
import tempfile
import urllib.error
from contextlib import redirect_stdout

HOME = tempfile.mkdtemp()
os.environ.update(HOME=HOME, XDG_CONFIG_HOME=os.path.join(HOME, ".config"),
                  XDG_CACHE_HOME=os.path.join(HOME, ".cache"), YATHINOS_NO_NETWORK="1")
os.environ.pop("DISPLAY", None)
os.environ.pop("WAYLAND_DISPLAY", None)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "config", "includes.chroot",
                                "usr", "lib", "yathinos"))
import yathin_cli as y  # noqa: E402
import kids_mode  # noqa: E402
import yathinos_common as yc  # noqa: E402

work = os.path.join(HOME, "proj")
os.makedirs(work)
os.chdir(work)


def quiet(fn, *a, **k):
    buf = io.StringIO()
    with redirect_stdout(buf):
        rc = fn(*a, **k)
    return rc, buf.getvalue()


def answers(*seq):
    it = iter(seq)
    return lambda _q="": next(it)


# ---------------------------------------------------------------- language
assert y.current_lang() == "python"                          # default before any choice
assert y.norm_lang("C++") == "cpp" and y.norm_lang("js") == "javascript" and y.norm_lang("Go") == "go"
assert y.norm_lang("klingon") is None
rc, out = quiet(y.cmd_lang, ["bash"], isatty=False)
assert rc == 0 and y.current_lang() == "bash"
assert open(os.path.join(HOME, ".config", "yathin", "lang")).read().strip() == "bash"
rc, out = quiet(y.main, ["--prompt"])
assert out.strip() == "bash"
# not installed -> offers Yathin Dev's installer; "n" keeps the old language and runs nothing
ran = []
nojava = lambda c: None if c in ("java", "javac") else "/usr/bin/" + c  # noqa: E731
rc, out = quiet(y.cmd_lang, ["java"], which=nojava, inp=answers("n"), run=lambda c: ran.append(c) or 0,
                isatty=True)
assert rc == 1 and ran == [] and y.current_lang() == "bash", out
# "y" runs exactly the pkexec helper Yathin Dev uses
rc, out = quiet(y.cmd_lang, ["java"], which=nojava, inp=answers("y"), run=lambda c: ran.append(c) or 0,
                isatty=True)
assert ran == [["pkexec", "/usr/lib/yathinos/dev-install", "default-jdk"]], ran
assert rc == 0 and y.current_lang() == "java"
# a failed install doesn't switch
rc, out = quiet(y.cmd_lang, ["rust"], which=lambda c: None if c in ("rustc", "cargo") else c,
                inp=answers("y"), run=lambda c: 1, isatty=True)
assert rc == 1 and y.current_lang() == "java"
# list mode without a terminal
rc, out = quiet(y.cmd_lang, [], isatty=False)
assert "Current language: Java" in out and "15. Bash" in out
# the menu draws every language with the current one marked
lines = y._menu_lines(0, "java", lambda c: c)
assert any("Java" in ln and "(current)" in ln for ln in lines) and len(lines) == 2 + len(y.LANG_IDS)

# ---------------------------------------------------------------- new
rc, out = quiet(y.cmd_new, ["guess game"])          # java: class name must match the file
assert rc == 0 and os.path.exists("Guessgame.java"), out
assert "public class Guessgame" in open("Guessgame.java").read()
y.set_lang("python")
rc, out = quiet(y.cmd_new, ["hello"])
assert os.path.exists("hello.py") and "Run it with: yathin run hello.py" in out
rc, out = quiet(y.cmd_new, ["hello"])
assert rc == 1 and "already exists" in out              # never overwrites
rc, out = quiet(y.cmd_new, ["tool.sh"])                  # an extension picks the language
assert os.access("tool.sh", os.X_OK)
spawned = []
os.environ["DISPLAY"] = ":0"
if y.editor_cmd("x"):
    quiet(y.cmd_new, ["shown"], spawn=spawned.append)
    assert spawned and spawned[0][-1] == "shown.py"
os.environ.pop("DISPLAY")
assert y.new_file_path("web/app.js", "python") == ("web/app.js", "javascript")
assert y.new_file_path("2fast", "java")[0] == "App2fast.java"

# ---------------------------------------------------------------- run
d = tempfile.mkdtemp()
assert y.run_plan("a.py", d)[1] == [["python3", "a.py"]]
assert y.run_plan("a.c", d)[1][0][:2] == ["gcc", "a.c"] and y.run_plan("a.c", d)[1][1] == [os.path.join(d, "prog")]
assert y.run_plan("x.sql", d)[2] == "x.sql"
assert y.run_plan("M.java", d)[1] == [["java", "M.java"]]
try:
    y.run_plan("notes.txt", d)
    raise AssertionError("txt should not run")
except ValueError:
    pass
with open("ok.py", "w") as f:
    f.write("print('hi')\n")
rc, out = quiet(y.cmd_run, ["ok.py"])
assert rc == 0
ctx = y.load_context()
assert ctx["exit_code"] == 0 and ctx["last_error"] == "" and ctx["lang"] == "python" and "ok.py" in ctx["files"]
with open("bad.py", "w") as f:
    f.write("print('start')\nprint(undefined_name)\n")
sys.stderr = io.StringIO()
rc, out = quiet(y.cmd_run, ["bad.py"])
sys.stderr = sys.__stderr__
assert rc == 1
ctx = y.load_context()
assert "NameError" in ctx["last_error"] and ctx["last_file"].endswith("bad.py") and ctx["exit_code"] == 1
assert ctx["cwd"] == os.getcwd()
assert json.load(open(os.path.join(HOME, ".cache", "yathin", "term-context.json")))["last_file"].endswith("bad.py")
if shutil.which("gcc"):
    with open("c1.c", "w") as f:
        f.write('#include <stdio.h>\nint main(void){puts("c ok");return 3;}\n')
    rc, _ = quiet(y.cmd_run, ["c1.c"])
    assert rc == 3                                        # compiled, ran, exit code kept
open("x.go", "w").close()
rc, out = quiet(y.cmd_run, ["x.go"], which=lambda c: None)
assert rc == 127 and "yathin lang go" in out, out

# ---------------------------------------------------------------- context text
y.save_context(last_command="python3 bad.py", last_file=os.path.abspath("bad.py"), exit_code=1,
               last_error="NameError: name 'undefined_name' is not defined")
t = y.context_text(y.load_context())
assert "Coding language: Python" in t and "bad.py" in t and "NameError" in t and "print(undefined_name)" in t
assert "Current folder: ~/proj" in t

# ---------------------------------------------------------------- yathin ai (mocked HTTP)
class Resp:
    def __init__(self, body):
        self.b = body.encode()

    def read(self):
        return self.b

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def sse(text):
    return "data: %s\n\ndata: [DONE]\n" % json.dumps({"choices": [{"delta": {"content": text}}]})


sent = []
ANSWER = ("Here's the fix: `undefined_name` was never set.\n\nFile: bad.py\n```python\nundefined_name = 5\n"
          "print('start')\nprint(undefined_name)\n```\n\nThen:\n```bash\n$ ls\necho done\n```\n")


def opener(req, timeout=0):
    sent.append((req.full_url, dict(req.header_items()), json.loads(req.data.decode())))
    return Resp(sse(ANSWER))


ran_files, ran_cmds = [], []
rc, out = quiet(y.cmd_ai, [], opener=opener, inp=answers("y", "", "y", "y", "y"),
                run_file=ran_files.append, run_shell=lambda c: ran_cmds.append(c) or 0, isatty=True)
assert rc == 0, out
url, headers, body = sent[-1]
assert url == "https://yathin-ai.yathinlooops.workers.dev"
assert body["mode"] == "code" and body["kid"] is False
assert not any(k.lower() in ("origin", "authorization") for k in headers)       # open, no-key path
user = body["messages"][-1]["content"]
assert "Help with my code" in user and "NameError" in user and "Coding language: Python" in user
assert "bad.py" in user and "ok.py" in user                 # the folder listing goes along
assert body["messages"][0]["role"] == "system" and "Kids Mode" not in body["messages"][0]["content"]
assert open("bad.py").read().startswith("undefined_name = 5")   # saved over the file after "Replace? y"
assert ran_files == ["bad.py"] and ran_cmds == ["ls", "echo done"]

# "n" to everything: nothing is saved or run
before = open("bad.py").read()
ran_files, ran_cmds = [], []
rc, out = quiet(y.cmd_ai, ["make it better"], opener=opener, inp=answers("n", "n"),
                run_file=ran_files.append, run_shell=lambda c: ran_cmds.append(c) or 0, isatty=True)
assert open("bad.py").read() == before and not ran_files and not ran_cmds and "Nothing was saved or run" in out
# no terminal attached (piped): never runs anything
rc, out = quiet(y.cmd_ai, ["x"], opener=opener, inp=answers(), run_file=ran_files.append,
                run_shell=ran_cmds.append, isatty=False)
assert rc == 0 and not ran_files and not ran_cmds and "Not run" in out

# Kids Mode: kid flag + kid-safe prompt, risky commands are not offered
yc.update_setting("kids_mode", True)
assert kids_mode.is_on()


def kid_opener(req, timeout=0):
    sent.append((req.full_url, {}, json.loads(req.data.decode())))
    return Resp(sse("Try this:\n```bash\nsudo rm -rf /tmp/x\n```\n"))


rc, out = quiet(y.cmd_ai, ["clean up"], opener=kid_opener, inp=answers("y"), run_shell=ran_cmds.append,
                isatty=True)
body = sent[-1][2]
assert body["kid"] is True and "Kids Mode is on" in body["messages"][0]["content"]
assert not ran_cmds and "grown-up" in out
yc.update_setting("kids_mode", False)

# offline: a friendly message, exit 3, nothing else
def offline(req, timeout=0):
    raise urllib.error.URLError("Name or service not known")


rc, out = quiet(y.cmd_ai, ["hi"], opener=offline, isatty=True)
assert rc == 3 and "offline" in out.lower() and "Traceback" not in out
rc, out = quiet(y.cmd_ai, ["hi"], isatty=True)              # YATHINOS_NO_NETWORK in tests -> same message
assert rc == 3 and "offline" in out.lower()


def limited(req, timeout=0):
    raise urllib.error.HTTPError(req.full_url, 429, "x", {}, io.BytesIO(b'{"error":"limit"}'))


rc, out = quiet(y.cmd_ai, ["hi"], opener=limited, isatty=True)
assert rc == 3 and "free Yathin AI answers" in out

# answer parsing
b = y.split_answer("File: game.py\n```python\nprint(1)\n```\n```sh\n$ python3 game.py\n```")
assert b == [("code", "python", "print(1)", "game.py"), ("cmd", "sh", "python3 game.py", None)], b
assert y.split_answer("**File: print123.py**\n```python\nprint(*range(1, 4))\n```")[0][3] == "print123.py"
assert y.suggest_name("javascript", None, {}, "python") == "ai_code.js"
assert y.suggest_name("java", None, {}, "java") == "Main.java"

# help lists every command
rc, out = quiet(y.main, ["help"])
for w in ("yathin lang", "yathin new", "yathin run", "yathin ai", "yathin help"):
    assert w in out, w
assert quiet(y.main, ["--tip"])[1].strip() == y.TIP
assert quiet(y.main, ["nope"])[0] == 2

# the bash snippet prints the same tip, and the hook wires it into bash.bashrc
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "config")
snip = open(os.path.join(ROOT, "includes.chroot", "etc", "profile.d", "yathin-term.sh")).read()
assert y.TIP in snip and "__yathin_prompt" in snip
hook = open(os.path.join(ROOT, "hooks", "normal", "0150-term.hook.chroot")).read()
assert "/etc/bash.bashrc" in hook
print("test_term: all OK")
