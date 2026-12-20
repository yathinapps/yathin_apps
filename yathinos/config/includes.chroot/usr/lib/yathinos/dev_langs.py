"""Languages and starter projects for Yathin Dev (no GTK here, so it is unit-tested).

Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import os
import shutil

CODE_DIR = os.path.join(os.path.expanduser("~"), "Code")

# id, name, what it's for, commands that must exist, apt packages, hello file, hello text, how to run
LANGS = [
    ("python", "Python", "Easy to learn; apps, games, AI and bots", ["python3"], [],
     "hello.py", 'print("Hello from Yathin OS!")\n\nname = input("What is your name? ")\nprint("Hi", name)\n',
     "python3 hello.py"),
    ("javascript", "JavaScript (Node.js)", "Websites, servers and tools", ["node", "npm"], ["nodejs", "npm"],
     "hello.js", 'console.log("Hello from Yathin OS!");\n', "node hello.js"),
    ("c", "C", "Fast programs close to the computer", ["gcc"], ["gcc", "libc6-dev", "make"],
     "hello.c", '#include <stdio.h>\n\nint main(void) {\n    printf("Hello from Yathin OS!\\n");\n    return 0;\n}\n',
     "gcc hello.c -o hello && ./hello"),
    ("cpp", "C++", "Games, apps and speedy code", ["g++"], ["g++", "libc6-dev", "make"],
     "hello.cpp", '#include <iostream>\n\nint main() {\n    std::cout << "Hello from Yathin OS!" << std::endl;\n'
                  '    return 0;\n}\n', "g++ hello.cpp -o hello && ./hello"),
    ("java", "Java", "Apps, Minecraft mods and Android", ["java", "javac"], ["default-jdk"],
     "Hello.java", 'public class Hello {\n    public static void main(String[] args) {\n'
                   '        System.out.println("Hello from Yathin OS!");\n    }\n}\n', "java Hello.java"),
    ("go", "Go", "Simple, fast servers and tools", ["go"], ["golang"],
     "hello.go", 'package main\n\nimport "fmt"\n\nfunc main() {\n\tfmt.Println("Hello from Yathin OS!")\n}\n',
     "go run hello.go"),
    ("rust", "Rust", "Safe and very fast programs", ["rustc", "cargo"], ["rustc", "cargo"],
     "hello.rs", 'fn main() {\n    println!("Hello from Yathin OS!");\n}\n', "rustc hello.rs && ./hello"),
    ("ruby", "Ruby", "Friendly scripting and web apps", ["ruby"], ["ruby"],
     "hello.rb", 'puts "Hello from Yathin OS!"\n', "ruby hello.rb"),
    ("php", "PHP", "Websites and web servers", ["php"], ["php-cli"],
     "hello.php", '<?php\necho "Hello from Yathin OS!\\n";\n', "php hello.php"),
    ("lua", "Lua", "Game scripting (Roblox-style)", ["lua5.4"], ["lua5.4"],
     "hello.lua", 'print("Hello from Yathin OS!")\n', "lua5.4 hello.lua"),
    ("csharp", "C#", "Apps and Unity-style games (Mono)", ["mcs", "mono"], ["mono-devel"],
     "hello.cs", 'using System;\n\nclass Hello {\n    static void Main() {\n'
                 '        Console.WriteLine("Hello from Yathin OS!");\n    }\n}\n', "mcs hello.cs && mono hello.exe"),
    ("r", "R", "Data, charts and statistics", ["Rscript"], ["r-base"],
     "hello.R", 'cat("Hello from Yathin OS!\\n")\nprint(summary(c(3, 1, 4, 1, 5, 9)))\n', "Rscript hello.R"),
    ("sqlite", "SQLite", "Databases with SQL", ["sqlite3"], ["sqlite3"],
     "hello.sql", "CREATE TABLE pets (name TEXT, kind TEXT);\nINSERT INTO pets VALUES ('Bolt', 'dog'), "
                  "('Mochi', 'cat');\nSELECT 'Hello from Yathin OS!';\nSELECT * FROM pets;\n",
     "sqlite3 :memory: < hello.sql"),
    ("perl", "Perl", "Text and system scripts", ["perl"], [],
     "hello.pl", '#!/usr/bin/perl\nuse strict;\nuse warnings;\n\nprint "Hello from Yathin OS!\\n";\n', "perl hello.pl"),
    ("bash", "Bash", "Command-line scripts", ["bash"], [],
     "hello.sh", '#!/bin/bash\necho "Hello from Yathin OS!"\necho "Today is $(date +%A)."\n', "bash hello.sh"),
]

# every package Yathin Dev may install (the root helper refuses anything else)
ALLOWED_PACKAGES = sorted({p for lang in LANGS for p in lang[4]})


def lang(lid):
    for row in LANGS:
        if row[0] == lid:
            return row
    raise KeyError(lid)


def installed(lid, which=shutil.which):
    return all(which(c) for c in lang(lid)[3])


def install_cmd(lid):
    """The pkexec command that installs a language (None when it comes with Yathin OS)."""
    pk = lang(lid)[4]
    return ["pkexec", "/usr/lib/yathinos/dev-install"] + pk if pk else None


def write_hello(lid, base=None):
    """Writes ~/Code/<Lang>/<hello file> (never overwrites the child's own edits). Returns its path."""
    row = lang(lid)
    d = os.path.join(base or CODE_DIR, row[1].split(" ")[0].replace("#", "sharp").replace("+", "p"))
    os.makedirs(d, exist_ok=True)
    p = os.path.join(d, row[5])
    if not os.path.exists(p):
        with open(p, "w", encoding="utf-8") as f:
            f.write(row[6])
        if row[6].startswith("#!"):
            os.chmod(p, 0o755)
    return p


# ------------------------------------------------------------------ templates
DISCORD_BOT = '''"""My Discord bot (made with Yathin Dev).

1. Make a bot at https://discord.com/developers/applications (Bot > Reset Token, and turn on
   "Message Content Intent"), then invite it to your server (OAuth2 > URL Generator > bot).
2. Put the token in the file named .env next to this one:  DISCORD_TOKEN=your-token
3. Run ./run.sh in the Terminal. Type !hello in your server.
"""
import os

import discord

TOKEN = os.environ.get("DISCORD_TOKEN", "")
if not TOKEN and os.path.exists(".env"):
    for line in open(".env"):
        if line.startswith("DISCORD_TOKEN="):
            TOKEN = line.split("=", 1)[1].strip()

intents = discord.Intents.default()
intents.message_content = True
client = discord.Client(intents=intents)


@client.event
async def on_ready():
    print(f"Logged in as {client.user}. Type !hello in your server.")


@client.event
async def on_message(message):
    if message.author == client.user:
        return
    if message.content.startswith("!hello"):
        await message.channel.send(f"Hello {message.author.display_name}! I run on Yathin OS.")
    elif message.content.startswith("!roll"):
        import random
        await message.channel.send(f"You rolled a {random.randint(1, 6)}")


if not TOKEN:
    raise SystemExit("Put your bot token in .env first (DISCORD_TOKEN=...)")
client.run(TOKEN)
'''

DISCORD_RUN = '''#!/bin/bash
# Sets up this bot's own Python (a venv) the first time, installs discord.py, then starts the bot.
cd "$(dirname "$0")"
if [ ! -x .venv/bin/python ] || ! .venv/bin/python -c "import discord" 2>/dev/null; then
  echo "First run: getting discord.py (needs the internet)..."
  python3 -m venv .venv && .venv/bin/pip install --disable-pip-version-check -q discord.py || exit 1
fi
exec .venv/bin/python bot.py
'''

WEB_SERVER = '''// My web app (made with Yathin Dev). Start it with:  npm start   then open http://localhost:3000
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".png": "image/png" };
let clicks = 0;

http.createServer((req, res) => {
  if (req.url === "/api/click") {               // a tiny API: counts clicks
    clicks++;
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ clicks }));
  }
  const file = path.join(__dirname, "public", req.url === "/" ? "index.html" : path.normalize(req.url));
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "text/plain" });
    res.end(data);
  });
}).listen(PORT, () => console.log(`Your web app is running: http://localhost:${PORT}`));
'''

WEB_INDEX = '''<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>My web app</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <h1>Hello from Yathin OS!</h1>
  <p>Edit <code>public/index.html</code>, save, and reload this page.</p>
  <button id="b">Click me</button>
  <p id="out"></p>
  <script src="app.js"></script>
</body>
</html>
'''

WEB_CSS = '''body { font-family: Roboto, sans-serif; max-width: 640px; margin: 60px auto; text-align: center; }
button { font-size: 20px; padding: 12px 28px; border: 0; border-radius: 999px; background: #6750a4; color: #fff; }
'''

WEB_JS = '''document.getElementById("b").onclick = async () => {
  const r = await fetch("/api/click");
  const j = await r.json();
  document.getElementById("out").textContent = `Clicked ${j.clicks} times`;
};
'''

WEB_PACKAGE = '''{
  "name": "my-web-app",
  "version": "1.0.0",
  "description": "Made with Yathin Dev",
  "main": "server.js",
  "scripts": { "start": "node server.js" },
  "license": "MIT"
}
'''


def _write(path, text, mode=0o644):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if not os.path.exists(path):
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        os.chmod(path, mode)


def make_template(tid, base=None):
    """Creates ~/Code/discord-bot or ~/Code/web-app. Returns (folder, the file to open first)."""
    base = base or CODE_DIR
    if tid == "discord":
        d = os.path.join(base, "discord-bot")
        _write(os.path.join(d, "bot.py"), DISCORD_BOT)
        _write(os.path.join(d, "run.sh"), DISCORD_RUN, 0o755)
        _write(os.path.join(d, ".env"), "DISCORD_TOKEN=\n", 0o600)
        _write(os.path.join(d, "requirements.txt"), "discord.py\n")
        return d, os.path.join(d, "bot.py")
    if tid == "web":
        d = os.path.join(base, "web-app")
        _write(os.path.join(d, "package.json"), WEB_PACKAGE)
        _write(os.path.join(d, "server.js"), WEB_SERVER)
        _write(os.path.join(d, "public", "index.html"), WEB_INDEX)
        _write(os.path.join(d, "public", "style.css"), WEB_CSS)
        _write(os.path.join(d, "public", "app.js"), WEB_JS)
        return d, os.path.join(d, "server.js")
    raise KeyError(tid)


def discord_setup_cmd(folder):
    """Creates the bot's venv and installs discord.py (run in the background on demand)."""
    return ["bash", "-c", 'cd "$1" && { [ -x .venv/bin/python ] || python3 -m venv .venv; } && '
            '.venv/bin/pip install --disable-pip-version-check -q discord.py', "discord-setup", folder]
