"""yathin-open-foreign: file kinds, dialog choices, store search text, .dmg/.pkg extraction, mime types."""
import os
import shutil
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..", "config", "includes.chroot")
sys.path.insert(0, os.path.join(ROOT, "usr", "lib", "yathinos"))
import open_foreign as of  # noqa: E402

assert of.kind_of("/x/Setup.EXE") == "windows" and of.kind_of("a.msi") == "windows"
assert of.kind_of("game.apk") == "apk" and of.kind_of("bundle.aab") == "aab"
assert of.kind_of("Spotify.dmg") == "mac" and of.kind_of("Tool.pkg") == "mac" and of.kind_of("/Apps/Zoom.app/") == "mac"
assert of.kind_of("notes.txt") == "unknown"

assert of.store_query("/d/Spotify-1.2.3-arm64.dmg") == "Spotify"
assert of.store_query("zoomusInstallerFull.pkg") == "zoomusInstallerFull"
assert of.store_query("Visual_Studio_Code-universal.dmg") == "Visual Studio Code"
assert of.store_query("OBS-Studio-30.1.2-macOS-Apple.dmg") == "OBS Studio"
assert of.store_query("Discord.app") == "Discord"


def ids(spec):
    return [b[0] for b in spec[2]]


assert ids(of.dialog_spec("a.exe", "windows", has_bottles=False)) == ["wine", "cancel"]
assert ids(of.dialog_spec("a.exe", "windows", has_bottles=True)) == ["wine", "bottles", "cancel"]
t, body, _ = of.dialog_spec("g.apk", "apk", has_waydroid=False)
assert "Install Android support" in [b[1] for b in of.dialog_spec("g.apk", "apk")[2]]
assert "may not" in body and "kernel" in body
assert ids(of.dialog_spec("g.apk", "apk", has_waydroid=True)) == ["waydroid", "cancel"]
t, body, b = of.dialog_spec("x.aab", "aab", has_java=False)
assert ".apk" in body and ids((t, body, b)) == ["cancel"]
assert ids(of.dialog_spec("x.aab", "aab", has_java=True)) == ["convert", "cancel"]
T = tempfile.mkdtemp()
dmg = os.path.join(T, "Cool App-2.0.dmg")
t, body, b = of.dialog_spec(dmg, "mac")
assert "can't run on Yathin OS" in body and "Windows" in body
assert ids((t, body, b)) == ["store", "cancel"]          # file doesn't exist -> no Extract
if shutil.which("7z"):
    # a real archive with a .dmg name: 7z detects the format by content
    src = os.path.join(T, "src")
    os.makedirs(os.path.join(src, "Cool App.app", "Contents"))
    open(os.path.join(src, "Cool App.app", "Contents", "Info.plist"), "w").write("<plist/>")
    subprocess.run(["7z", "a", "-tzip", dmg + ".zip", "Cool App.app"], cwd=src, capture_output=True, check=True)
    os.rename(dmg + ".zip", dmg)
    assert ids(of.dialog_spec(dmg, "mac", has_7z=True)) == ["store", "extract", "cancel"]
    ok, out = of.extract(dmg)
    assert ok and out.endswith("Cool App-2.0 (extracted)"), out
    assert os.path.exists(os.path.join(out, "Cool App.app", "Contents", "Info.plist"))
    ok2, out2 = of.extract(dmg)
    assert ok2 and out2.endswith("(extracted 2)")
    junk = os.path.join(T, "junk.pkg")
    open(junk, "wb").write(b"not an archive")
    assert of.extract(junk)[0] is False
    print("extract: ok")
else:
    print("extract: skipped (no 7z)")

# mime: our package defines .aab/.pkg/.app and the .desktop claims every type we handle
xml = open(os.path.join(ROOT, "usr", "share", "mime", "packages", "yathinos-foreign.xml")).read()
for m in ("application/x-android-app-bundle", "application/x-apple-installer-package", "application/x-apple-app"):
    assert m in xml
desk = open(os.path.join(ROOT, "usr", "share", "applications", "yathin-open-foreign.desktop")).read()
for m in ("application/x-msi", "application/x-ms-dos-executable", "application/vnd.android.package-archive",
          "application/x-android-app-bundle", "application/x-apple-diskimage", "application/x-apple-installer-package",
          "application/x-apple-app"):
    assert m in desk, m
if shutil.which("update-mime-database") and shutil.which("gio"):
    data = os.path.join(T, "data")
    os.makedirs(os.path.join(data, "mime", "packages"))
    shutil.copy(os.path.join(ROOT, "usr", "share", "mime", "packages", "yathinos-foreign.xml"),
                os.path.join(data, "mime", "packages"))
    subprocess.run(["update-mime-database", os.path.join(data, "mime")], check=True, capture_output=True)
    env = dict(os.environ, XDG_DATA_HOME=data, XDG_DATA_DIRS=data + ":/usr/share", XDG_CURRENT_DESKTOP="X-Generic")
    for name, want in (("a.aab", "application/x-android-app-bundle"), ("a.pkg", "application/x-apple-installer-package"),
                       ("a.dmg", "application/x-apple-diskimage"), ("a.apk", "application/vnd.android.package-archive")):
        p = os.path.join(T, name)
        open(p, "wb").write(b"PK\x03\x04" if name.endswith(("aab", "apk")) else b"\x00" * 16)
        out = subprocess.run(["gio", "info", "-a", "standard::content-type", p], env=env, capture_output=True,
                             text=True).stdout
        got = out.split("standard::content-type:")[-1].strip()
        assert got == want, (name, got)
    print("mime database: ok")
print("open-foreign tests passed")
