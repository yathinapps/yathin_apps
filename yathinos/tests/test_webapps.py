#!/usr/bin/env python3
"""Online Apps launchers (yathin-web-*.desktop) and /usr/bin/yathin-webapp.

- 13 launchers, generic names, our own icons, no trademarked names in Name/GenericName/Comment/Icon
- Exec is /usr/bin/yathin-webapp https://...
- yathin-webapp picks: gio open (default browser) -> Prism (browser.conf BIN) -> chromium -> chrome -> firefox (if installed) -> xdg-open
  (checked with mocked programs on PATH, nothing is launched)
"""
import configparser
import glob
import os
import stat
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
I = os.path.join(HERE, "..", "config", "includes.chroot")
APPS = os.path.join(I, "usr/share/applications")
ICONS = os.path.join(I, "usr/share/icons/hicolor/scalable/apps")
WEBAPP = os.path.join(I, "usr/bin/yathin-webapp")
BANNED = ["microsoft", "office 365", "microsoft 365", "word", "excel", "powerpoint", "outlook", "onedrive",
          "onenote", "teams", "clipchamp", "to do"]
fails = []


def check(cond, msg):
    if not cond:
        fails.append(msg)


files = sorted(glob.glob(os.path.join(APPS, "yathin-web-*.desktop")))
check(len(files) == 13, "expected 13 yathin-web-*.desktop, got %d" % len(files))
check(not glob.glob(os.path.join(APPS, "yathin-ms-*")), "old yathin-ms-*.desktop still present")
check(not glob.glob(os.path.join(ICONS, "yathin-ms-*")), "old yathin-ms-* icons still present")
names = set()
for f in files:
    cp = configparser.ConfigParser(interpolation=None, strict=False)
    cp.optionxform = str
    cp.read(f)
    e = cp["Desktop Entry"]
    base = os.path.basename(f)
    for k in ("Name", "GenericName", "Comment", "Icon"):
        v = e.get(k, "").lower()
        for b in BANNED:
            check(b not in v.replace("words", ""), "%s: %s mentions '%s'" % (base, k, b))
    names.add(e["Name"])
    ex = e["Exec"].split()
    check(ex[0] == "/usr/bin/yathin-webapp" and len(ex) == 2 and ex[1].startswith("https://"),
          "%s: bad Exec %r" % (base, e["Exec"]))
    check(os.path.exists(os.path.join(ICONS, e["Icon"] + ".svg")), "%s: icon %s missing" % (base, e["Icon"]))
    check("X-Yathin-WebApps" in e.get("Categories", ""), "%s: not in the Online Apps folder category" % base)
check(len(names) == len(files), "duplicate launcher names")
check(os.stat(WEBAPP).st_mode & stat.S_IXUSR, "yathin-webapp is not executable")

# dconf app folder + dock point at files that exist
dconf = open(os.path.join(I, "etc/dconf/db/local.d/00-yathinos")).read()
check("yathin-ms-" not in dconf and "X-Yathin-Microsoft" not in dconf, "dconf still references yathin-ms-*")
for ln in dconf.splitlines():
    if ln.startswith(("apps=", "favorite-apps=")):
        for d in [x.strip(" '") for x in ln.split("=", 1)[1].strip("[]").split(",")]:
            if d.startswith("yathin-web-"):
                check(os.path.exists(os.path.join(APPS, d)), "dconf references missing %s" % d)


def run_webapp(path_bins, conf_bin=None, url="https://www.office.com/launch/word", nogio=True):
    with tempfile.TemporaryDirectory() as d:
        b = os.path.join(d, "bin")
        os.mkdir(b)
        for tool in ("sh", "sed", "head", "cat"):
            src = subprocess.run(["sh", "-c", "command -v " + tool], capture_output=True, text=True).stdout.strip()
            os.symlink(src, os.path.join(b, tool))
        for n in path_bins:
            p = os.path.join(b, n)
            with open(p, "w") as fh:
                fh.write("#!/bin/sh\necho %s \"$@\"\n" % n)
            os.chmod(p, 0o755)
        conf = os.path.join(d, "browser.conf")
        with open(conf, "w") as fh:
            if conf_bin:
                fh.write("DESKTOP=cue-prism.desktop\nBIN=%s\nNAME=Prism\n" % os.path.join(b, conf_bin))
        env = {"PATH": b, "YATHIN_WEBAPP_DRYRUN": "1", "YATHIN_BROWSER_CONF": conf,
               "YATHIN_WEBAPP_NOGIO": "1" if nogio else "0"}
        r = subprocess.run([os.path.join(b, "sh"), WEBAPP, url], env=env, capture_output=True, text=True)
        out = r.stdout.strip().replace(b + "/", "")
        return r.returncode, out


cases = [
    (dict(path_bins=["gio", "cue-prism", "chromium"], nogio=False), "gio open https://www.office.com/launch/word"),
    (dict(path_bins=["cue-prism", "firefox-esr", "chromium"], conf_bin="cue-prism"),
     "cue-prism https://www.office.com/launch/word"),
    (dict(path_bins=["firefox-esr", "chromium"]), "chromium https://www.office.com/launch/word"),
    (dict(path_bins=["chromium"]), "chromium https://www.office.com/launch/word"),
    (dict(path_bins=["xdg-open"]), "xdg-open https://www.office.com/launch/word"),
]
for kw, want in cases:
    rc, out = run_webapp(**kw)
    check(rc == 0 and out.endswith(want), "yathin-webapp %s: got %r, want %r" % (kw, out, want))
rc, _ = run_webapp(["chromium"], url="file:///etc/passwd")
check(rc == 2, "yathin-webapp must refuse non-web addresses")

if fails:
    print("\n".join("FAIL: " + f for f in fails))
    sys.exit(1)
print("webapps: %d launchers OK, yathin-webapp fallbacks OK" % len(files))
