"""Yathin Dev languages/templates, Yathin Blocks file bridge and the Wine command lines."""
import json
import os
import sys
import tempfile

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "config", "includes.chroot",
                                "usr", "lib", "yathinos"))
import dev_langs as dl  # noqa: E402
import yathin_blocks as yb  # noqa: E402
import yathin_wine as yw  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "config", "includes.chroot")

# every language the brief asks for is offered, with the right packages
need = {"java": ["default-jdk"], "go": ["golang"], "rust": ["rustc", "cargo"], "ruby": ["ruby"],
        "php": ["php-cli"], "lua": ["lua5.4"], "csharp": ["mono-devel"], "r": ["r-base"], "sqlite": ["sqlite3"],
        "perl": [], "bash": []}
for lid, pk in need.items():
    assert dl.lang(lid)[4] == pk, (lid, dl.lang(lid)[4])
assert dl.installed("bash") and dl.installed("perl")
assert dl.install_cmd("bash") is None
assert dl.lang("javascript")[4] == ["nodejs", "npm"] and dl.lang("c")[4] == ["gcc", "libc6-dev", "make"]
assert yw.wine32_ready(exists=lambda p: True) and not yw.wine32_ready(exists=lambda p: False)
assert dl.install_cmd("rust") == ["pkexec", "/usr/lib/yathinos/dev-install", "rustc", "cargo"]
# the root helper allows exactly the packages Yathin Dev offers
helper = open(os.path.join(ROOT, "usr", "lib", "yathinos", "dev-install")).read()
allowed = helper.split('ALLOWED="')[1].split('"')[0].split()
assert sorted(allowed) == dl.ALLOWED_PACKAGES, (allowed, dl.ALLOWED_PACKAGES)
assert dl.installed("java", which=lambda c: c == "java") is False   # needs java AND javac

t = tempfile.mkdtemp()
paths = {lid: dl.write_hello(lid, t) for lid in [r[0] for r in dl.LANGS]}
assert len(set(paths.values())) == len(dl.LANGS)
assert paths["csharp"].endswith("Csharp/hello.cs") and paths["cpp"].endswith("Cpp/hello.cpp"), paths
open(paths["python"], "w").write("# mine\n")
dl.write_hello("python", t)
assert open(paths["python"]).read() == "# mine\n"          # never overwrites
assert os.access(paths["bash"], os.X_OK)
d, first = dl.make_template("discord", t)
assert first.endswith("discord-bot/bot.py") and os.access(os.path.join(d, "run.sh"), os.X_OK)
assert oct(os.stat(os.path.join(d, ".env")).st_mode & 0o777) == "0o600"
compile(open(first).read(), first, "exec")
d, first = dl.make_template("web", t)
assert json.load(open(os.path.join(d, "package.json")))["scripts"]["start"] == "node server.js"
assert os.path.exists(os.path.join(d, "public", "index.html"))

# Yathin Blocks: save/list/open in a folder, names can't escape it
bt = tempfile.mkdtemp()
r = yb.handle({"cmd": "save", "name": "../../etc/My Game!", "data": '{"workspace": {}}'}, bt)
assert r["ok"] and r["name"] == "etcMy Game", r
assert os.path.exists(os.path.join(bt, "etcMy Game.json"))
assert yb.handle({"cmd": "list"}, bt)["files"] == ["etcMy Game"]
assert json.loads(yb.handle({"cmd": "open", "name": "etcMy Game"}, bt)["data"]) == {"workspace": {}}
assert not yb.handle({"cmd": "save", "name": "x", "data": "not json"}, bt)["ok"]
assert not yb.handle({"cmd": "open", "name": "nope"}, bt)["ok"]
assert not yb.handle({"cmd": "rm"}, bt)["ok"]
assert yb.page_uri("demo=1").startswith("file://") and yb.page_uri("demo=1").endswith("index.html?demo=1")
blocks = os.path.join(ROOT, "usr", "share", "yathinos", "blocks")
html = open(os.path.join(blocks, "index.html")).read()
for src in ("blockly/blockly_compressed.js", "blockly/blocks_compressed.js", "blockly/javascript_compressed.js",
            "blockly/python_compressed.js", "blockly/msg/en.js", "app.js", "app.css"):
    assert src in html and os.path.exists(os.path.join(blocks, src)), src
assert "http://" not in html and "https://" not in html                   # nothing from the network

# Wine
assert yw.command_for("/x/Setup.MSI")[1:] == ["msiexec", "/i", "/x/Setup.MSI"]
assert yw.command_for("/x/game.exe")[1:] == ["/x/game.exe"]
assert yw.command_for("/x/run.bat")[1:] == ["start", "/unix", "/x/run.bat"]
env = yw.quiet_env()
assert "mscoree=d" in env["WINEDLLOVERRIDES"] and "mshtml=d" in env["WINEDLLOVERRIDES"] and "DISPLAY" not in env
print("dev/blocks/wine tests passed")
