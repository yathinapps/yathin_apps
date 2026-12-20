"""Cue Store backend: what's installed, running the root helper with progress, opening apps,
and the Steam Proton default. No GTK here.
"""
import os
import re
import shutil
import subprocess
import threading

HERE = os.path.dirname(os.path.abspath(__file__))
HELPER = os.environ.get("YATHINOS_CUESTORE_HELPER", "/usr/lib/yathinos/cuestore/cuestore-helper")
FAKE = os.environ.get("YATHINOS_CUESTORE_FAKE_INSTALLED")   # tests/screenshots: comma-separated IDs
STEAM_ID = "com.valvesoftware.Steam"


def have_flatpak():
    return shutil.which("flatpak") is not None


def installed_flatpaks():
    if FAKE is not None:
        return {i for i in FAKE.split(",") if i and "." in i}
    if not have_flatpak():
        return set()
    try:
        r = subprocess.run(["flatpak", "list", "--system", "--app", "--columns=application"],
                           capture_output=True, text=True, timeout=30)
        return {ln.strip() for ln in r.stdout.splitlines() if ln.strip()}
    except Exception:
        return set()


def installed_apt(pkg):
    if FAKE is not None:
        return pkg in FAKE.split(",")
    try:
        r = subprocess.run(["dpkg-query", "-W", "-f=${Status}", pkg], capture_output=True, text=True, timeout=15)
        return "install ok installed" in r.stdout
    except Exception:
        return False


def is_installed(app, flatpaks=None):
    if app.get("source") == "apt":
        return installed_apt(app["id"] if "id" in app else app["app_id"])
    flatpaks = installed_flatpaks() if flatpaks is None else flatpaks
    return (app.get("id") or app.get("app_id")) in flatpaks


def updates_available():
    if FAKE is not None or not have_flatpak():
        return []
    try:
        r = subprocess.run(["flatpak", "remote-ls", "--updates", "--system", "--app", "--columns=application"],
                           capture_output=True, text=True, timeout=120)
        return [ln.strip() for ln in r.stdout.splitlines() if ln.strip()]
    except Exception:
        return []


def installed_info():
    """[(app_id, name, version)] of system Flatpak apps."""
    if FAKE is not None:
        return [(i, i.split(".")[-1], "") for i in sorted(installed_flatpaks())]
    if not have_flatpak():
        return []
    try:
        r = subprocess.run(["flatpak", "list", "--system", "--app", "--columns=application,name,version"],
                           capture_output=True, text=True, timeout=30)
    except Exception:
        return []
    out = []
    for ln in r.stdout.splitlines():
        p = ln.split("\t")
        if p and p[0]:
            out.append((p[0], p[1] if len(p) > 1 else p[0], p[2] if len(p) > 2 else ""))
    return out


def open_app(app):
    app_id = app.get("id") or app.get("app_id")
    if app.get("source") == "apt":
        if app_id == "waydroid":
            subprocess.Popen(["waydroid", "show-full-ui"], start_new_session=True)
        return
    subprocess.Popen(["flatpak", "run", app_id], start_new_session=True,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def helper_argv(action, ids, source="flatpak"):
    if source == "apt":
        return ["pkexec", HELPER, "apt-" + action] + list(ids)
    return ["pkexec", HELPER, action] + list(ids)


class Operation:
    """Runs the root helper in a thread. on_progress(fraction|None, text), on_done(ok, message)."""

    def __init__(self, action, ids, source, on_progress, on_done):
        self.argv = helper_argv(action, ids, source)
        self.on_progress, self.on_done = on_progress, on_done

    def start(self):
        threading.Thread(target=self._run, daemon=True).start()

    def _run(self):
        err = ""
        try:
            p = subprocess.Popen(self.argv, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
        except OSError as e:
            self.on_done(False, str(e))
            return
        ok = False
        for line in p.stdout:
            kind, _, rest = line.strip().partition(" ")
            if kind == "PROGRESS":
                try:
                    self.on_progress(int(rest) / 100.0, None)
                except ValueError:
                    pass
            elif kind == "STATUS":
                self.on_progress(None, rest)
            elif kind == "DONE":
                ok = True
            elif kind == "ERROR":
                err = rest
        rc = p.wait()
        if rc in (126, 127) and not err:
            err = "Cancelled" if rc == 126 else "Not allowed"
        self.on_done(ok and rc == 0, err)


# ---- Steam: Proton (Steam Play) for all titles, pre-set for the Flatpak, only if Steam never ran ----
STEAM_VDF = """"InstallConfigStore"
{
\t"Software"
\t{
\t\t"Valve"
\t\t{
\t\t\t"Steam"
\t\t\t{
\t\t\t\t"CompatToolMapping"
\t\t\t\t{
\t\t\t\t\t"0"
\t\t\t\t\t{
\t\t\t\t\t\t"name"\t\t"proton_experimental"
\t\t\t\t\t\t"config"\t\t""
\t\t\t\t\t\t"priority"\t\t"75"
\t\t\t\t\t}
\t\t\t\t}
\t\t\t}
\t\t}
\t}
}
"""


def steam_config_path(home=None):
    home = home or os.path.expanduser("~")
    return os.path.join(home, ".var", "app", STEAM_ID, ".local", "share", "Steam", "config", "config.vdf")


def preset_steam_proton(home=None):
    """Writes Steam's config.vdf with Steam Play on for all titles, but only when there is no config yet
    (Steam merges it on first start). Never touches an existing config. Returns True if written."""
    path = steam_config_path(home)
    if os.path.exists(path):
        return False
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(STEAM_VDF)
    return True


def steam_proton_on(home=None):
    try:
        with open(steam_config_path(home), encoding="utf-8") as f:
            t = f.read()
    except OSError:
        return False
    return re.search(r'"CompatToolMapping"\s*\{\s*"0"\s*\{\s*"name"\s*"proton', t) is not None
