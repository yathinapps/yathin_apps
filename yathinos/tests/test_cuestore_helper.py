"""Cue Store root helper: only flatpak install/remove/update of Flathub app IDs, and the curated apt set."""
import importlib.machinery
import importlib.util
import os

P = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "config", "includes.chroot", "usr", "lib",
                 "yathinos", "cuestore", "cuestore-helper")
loader = importlib.machinery.SourceFileLoader("cuestore_helper", P)
spec = importlib.util.spec_from_loader("cuestore_helper", loader)
h = importlib.util.module_from_spec(spec)
loader.exec_module(h)


def refused(argv):
    try:
        h.check(argv)
    except h.Refused:
        return True
    return False


# allowed
for app in ("com.spotify.Client", "com.valvesoftware.Steam", "org.prismlauncher.PrismLauncher", "us.zoom.Zoom",
            "com.heroicgameslauncher.hgl", "net.supertuxkart.SuperTuxKart", "io.github.some_dev.My-App"):
    assert h.valid_app_id(app), app
    assert h.check(["install", app]) == ("install", [app])
    assert h.check(["remove", app]) == ("remove", [app])
assert h.check(["install", "com.valvesoftware.Steam", "net.lutris.Lutris"])[1] == ["com.valvesoftware.Steam", "net.lutris.Lutris"]
assert h.check(["update"]) == ("update", [])
assert h.check(["update", "org.videolan.VLC"]) == ("update", ["org.videolan.VLC"])
assert h.check(["apt-install", "waydroid"]) == ("apt-install", ["waydroid"])
assert h.check(["apt-remove", "waydroid"]) == ("apt-remove", ["waydroid"])

# refused: other actions, options, refs, paths, runtimes, shell tricks, other remotes, other packages
for argv in ([], ["run", "com.spotify.Client"], ["remote-add", "evil", "https://x"], ["install"], ["remove"],
             ["install", "--user", "com.spotify.Client"], ["install", "-y"], ["install", "--from", "x.flatpakref"],
             ["install", "app/com.spotify.Client/x86_64/stable"], ["install", "com.spotify.Client//stable"],
             ["install", "/tmp/evil.flatpak"], ["install", "https://evil.example/x.flatpakref"],
             ["install", "spotify"], ["install", "com.spotify"], ["install", "com.spotify.Client;rm -rf /"],
             ["install", "com.spotify.Client $(id)"], ["install", "com..Client"], ["install", ".com.a.b"],
             ["install", "com.spotify.Client "], ["install", "1com.spotify.Client"],
             ["install", "org.freedesktop.Platform"], ["install", "org.gnome.Platform"], ["install", "org.kde.Sdk"],
             ["install", "com.spotify.Client.Debug"], ["install", "com.spotify.Client.Locale"],
             ["install", "com.spotify.Client", "com.spotify.Client"], ["install"] + ["a.b.c%d" % i for i in range(17)],
             ["install", "a." + "b" * 300 + ".c"], ["install", "flathub", "com.spotify.Client"],
             ["apt-install", "steam"], ["apt-install", "waydroid", "weston"], ["apt-install", "bash"],
             ["apt-install", "waydroid;reboot"], ["apt-remove", "systemd"], ["apt-install"],
             ["update", "--appstream"], ["update", "--commit=abc"]):
    assert refused(argv), argv

# the exact commands: always --system, apps only, flathub, non-interactive
assert h.flatpak_cmd("install", ["com.spotify.Client"]) == [
    "flatpak", "install", "--system", "--app", "-y", "--noninteractive", "flathub", "com.spotify.Client"]
assert h.flatpak_cmd("remove", ["com.spotify.Client"])[:3] == ["flatpak", "uninstall", "--system"]
assert "--app" in h.flatpak_cmd("update", [])
assert h.APT_ALLOWED["waydroid"] == ["waydroid", "weston"]
# install-on-click ids (yathin-get): office modules, ClamAV, 32-bit Wine, Face Cursor; nothing else
assert set(h.APT_ALLOWED) == {"waydroid", "yathin-write", "yathin-sheets", "yathin-slides", "clamav", "wine32",
                              "facecursor"}
assert h.APT_ALLOWED["yathin-write"][0] == "libreoffice-writer"
assert h.check(["apt-install", "yathin-sheets"]) == ("apt-install", ["yathin-sheets"])
for bad in (["apt-install", "libreoffice"], ["apt-install", "yathin-write", "x"], ["apt-install", "rm -rf /"]):
    try:
        h.check(bad)
        raise AssertionError("allowed: %r" % bad)
    except h.Refused:
        pass
assert set(h.SCRIPTS) == {"wine32", "facecursor"} and all(v.startswith("/usr/lib/yathinos/") for v in h.SCRIPTS.values())

# not root -> refuses to do anything
if os.geteuid() != 0:
    assert h.main(["install", "com.spotify.Client"]) == 1

# polkit action points at the helper
pol = open(os.path.join(os.path.dirname(P), "..", "..", "..", "share", "polkit-1", "actions",
                        "org.yathinos.cuestore.policy")).read()
assert "/usr/lib/yathinos/cuestore/cuestore-helper" in pol and "auth_admin" in pol
print("cuestore helper allowlist tests passed")
