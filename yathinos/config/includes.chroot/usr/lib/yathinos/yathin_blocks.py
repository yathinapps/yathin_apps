#!/usr/bin/env python3
"""Yathin Blocks: block coding for kids, fully offline (Google Blockly bundled locally).

The page (/usr/share/yathinos/blocks/index.html) runs in a WebKitGTK 6 window (GTK4 + libadwaita).
Nothing is loaded from the network: every request that isn't a local file is refused.
Projects are saved in ~/Code/Blocks through the "yathin" script message handler.

  yathin-blocks            open it
  yathin-blocks --demo     open it and run the starter program (screenshots)
  yathin-blocks --python   open it with "Show Python" on

Without WebKitGTK 6 it opens the same page in the browser (saving then uses browser storage).
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import yathinos_common as yc  # noqa: E402

PAGE_DIR = os.environ.get("YATHINOS_BLOCKS_DIR", "/usr/share/yathinos/blocks")
SAVE_DIR = os.path.join(os.path.expanduser("~"), "Code", "Blocks")


# ------------------------------------------------------------------ files (no GTK, unit-tested)
def safe_name(name):
    """A file name kids can't use to escape ~/Code/Blocks."""
    n = re.sub(r"[^\w\- ]+", "", (name or "").strip())[:60].strip()
    return n or "my-program"


def save_project(name, data, folder=None):
    folder = folder or SAVE_DIR
    n = safe_name(name)
    json.loads(data)                                  # only valid JSON is written
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, n + ".json")
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(data)
    os.replace(tmp, path)
    return {"ok": True, "name": n, "path": path.replace(os.path.expanduser("~"), "~", 1)}


def list_projects(folder=None):
    folder = folder or SAVE_DIR
    try:
        files = [f[:-5] for f in os.listdir(folder) if f.endswith(".json")]
    except OSError:
        files = []
    return {"ok": True, "files": sorted(files, key=str.lower)}


def open_project(name, folder=None):
    folder = folder or SAVE_DIR
    path = os.path.join(folder, safe_name(name) + ".json")
    try:
        with open(path, encoding="utf-8") as f:
            return {"ok": True, "data": f.read()}
    except OSError as e:
        return {"ok": False, "error": e.strerror or str(e)}


def handle(msg, folder=None):
    """One request from the page: {"id", "cmd": save|list|open, ...}. Returns the reply dict."""
    cmd = msg.get("cmd")
    try:
        if cmd == "save":
            return save_project(msg.get("name"), msg.get("data") or "{}", folder)
        if cmd == "list":
            return list_projects(folder)
        if cmd == "open":
            return open_project(msg.get("name"), folder)
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": str(e)}
    return {"ok": False, "error": "unknown command"}


# ------------------------------------------------------------------ window
def page_uri(query=""):
    from urllib.parse import quote
    return "file://" + quote(os.path.join(PAGE_DIR, "index.html")) + (("?" + query) if query else "")


def run_window(query):
    import gi
    gi.require_version("Gtk", "4.0")
    gi.require_version("Adw", "1")
    gi.require_version("WebKit", "6.0")
    from gi.repository import Adw, Gio, Gtk, WebKit

    class Win(Adw.ApplicationWindow):
        def __init__(self, app):
            super().__init__(application=app, title="Yathin Blocks")
            self.set_default_size(1280, 800)
            ucm = WebKit.UserContentManager()
            ucm.connect("script-message-received::yathin", self.on_message)
            ucm.register_script_message_handler("yathin", None)
            self.web = WebKit.WebView(user_content_manager=ucm, vexpand=True, hexpand=True)
            st = self.web.get_settings()
            st.set_allow_file_access_from_file_urls(True)
            st.set_enable_developer_extras(False)
            try:
                st.set_enable_back_forward_navigation_gestures(False)
            except Exception:
                pass
            self.web.connect("decide-policy", self.on_policy)
            self.web.connect("context-menu", lambda *_: True)        # no "Reload/Inspect" menu
            hb = Adw.HeaderBar(title_widget=Adw.WindowTitle(title="Yathin Blocks",
                                                             subtitle="Make things move with blocks"))
            folder = Gtk.Button(icon_name="folder-open-symbolic", tooltip_text="Open my Code/Blocks folder")
            folder.connect("clicked", lambda *_: (os.makedirs(SAVE_DIR, exist_ok=True),
                                                  yc.open_url("file://" + SAVE_DIR)))
            hb.pack_end(folder)
            box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
            box.append(hb)
            box.append(self.web)
            self.set_content(box)
            self.web.load_uri(page_uri(query))

        def on_policy(self, _web, decision, kind):
            """Only local files: the app works the same with or without internet."""
            try:
                if kind in (WebKit.PolicyDecisionType.NAVIGATION_ACTION, WebKit.PolicyDecisionType.NEW_WINDOW_ACTION):
                    uri = decision.get_navigation_action().get_request().get_uri()
                    if not (uri.startswith("file://") or uri.startswith("about:") or uri.startswith("blob:")):
                        decision.ignore()
                        return True
                    if kind == WebKit.PolicyDecisionType.NEW_WINDOW_ACTION:
                        decision.ignore()
                        return True
            except Exception:
                pass
            return False

        def on_message(self, _ucm, value):
            try:
                msg = json.loads(value.to_string())
            except Exception:
                return
            reply = handle(msg)
            js = "window.yathinReply(%d, %s);" % (int(msg.get("id", 0)), json.dumps(reply))
            self.web.evaluate_javascript(js, -1, None, None, None, None, None)

    class App(Adw.Application):
        def __init__(self):
            super().__init__(application_id="org.yathinos.Blocks", flags=Gio.ApplicationFlags.FLAGS_NONE)

        def do_activate(self):
            (self.props.active_window or Win(self)).present()

    return App().run([sys.argv[0]])


def main(argv):
    yc.setup_app("yathin-blocks")
    q = []
    if "--demo" in argv:
        q.append("demo=1")
    if "--python" in argv:
        q.append("python=1")
    if "--selftest" in argv:
        q.append("selftest=1")
    query = "&".join(q)
    try:
        return run_window(query)
    except (ImportError, ValueError) as e:
        # no WebKitGTK 6: the same offline page in the browser
        sys.stderr.write("WebKitGTK 6 not available (%s); opening in the browser\n" % e)
        uri = page_uri(query)
        b = yc.browser_cmd()
        if b:
            return 0 if yc.spawn([b, "--app=" + uri, "--class=yathin-blocks"]) else 1
        yc.open_browser(uri)
        return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
