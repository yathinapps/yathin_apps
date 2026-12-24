#!/usr/bin/env python3
"""Yathin OS 0.2.6: the free 3-day Yathin AI+ trial for saying yes to the usage count (os_trial.py) and the
Yathin AI sign-in reader (yai_session.py). The worker is a local mock HTTP server (never the real one).
If chromium/google-chrome is installed, one more test signs in a real browser profile (local page) and
reads it back from Chromium's LevelDB.  usage: python3 yathinos/tests/test_os_trial.py"""
import http.server
import json
import os
import shutil
import signal
import socketserver
import struct
import subprocess
import sys
import tempfile
import threading
import time
import unittest

os.environ["no_proxy"] = os.environ["NO_PROXY"] = "127.0.0.1,localhost"   # the mock is local
HERE = os.path.dirname(os.path.abspath(__file__))
LIB = os.path.join(HERE, "..", "config", "includes.chroot", "usr", "lib", "yathinos")
sys.path.insert(0, LIB)
import os_trial as ot  # noqa: E402
import usage_core as uc  # noqa: E402
import yai_session as ys  # noqa: E402

DAY = 86400.0


class Mock:
    """A fake Yathin AI worker: answers per path from a queue of (status, body)."""
    def __init__(self):
        self.calls, self.replies = [], {}
        mock = self

        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])) or b"{}")
                mock.calls.append((self.path, body))
                q = mock.replies.get(self.path) or [(500, {"error": "no reply set"})]
                code, out = q.pop(0) if len(q) > 1 else q[0]
                data = json.dumps(out).encode()
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        self.srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), H)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = "http://127.0.0.1:%d" % self.srv.server_address[1]

    def on(self, path, *replies):
        self.replies[path] = list(replies)


SESS = {"email": "grownup@example.com", "token": "SECRET-SESSION-TOKEN", "until": 0}
NOW = 1_800_000_000.0


class Trial(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.m = Mock()
        ot.WORKER = cls.m.url

    def setUp(self):
        self.d = tempfile.mkdtemp()
        self.p = os.path.join(self.d, "ai-trial.json")
        self.m.calls.clear()
        self.m.replies.clear()
        self.toasts = []

    def tearDown(self):
        shutil.rmtree(self.d, ignore_errors=True)

    def note(self, title, body=""):
        self.toasts.append(title)

    def yes(self, sess, now=NOW):
        return ot.said_yes(now=now, path=self.p, find=lambda: sess, notify=self.note)

    def step(self, sess, now):
        return ot.step(now=now, path=self.p, find=lambda: sess, notify=self.note)

    def test_dialog_text(self):
        self.assertIn("free 3-day Yathin AI+ trial", uc.DIALOG_BODY)
        self.assertIn("separate from the 7-day trial", uc.DIALOG_BODY)
        self.assertIn("90 days", uc.DIALOG_BODY)
        self.assertIn("no name", uc.DIALOG_BODY)          # privacy text kept
        self.assertEqual(uc.NO_LABEL, "No thanks")

    def test_signed_in_redeems_now(self):
        self.m.on("/plus/os-trial", (200, {"ok": True, "granted": True, "days": 3}))
        self.assertEqual(self.yes(SESS), {})
        self.assertEqual(self.m.calls, [("/plus/os-trial", {"auth": SESS["token"], "consent": True})])
        self.assertEqual(self.toasts, ["Your 3-day AI+ trial is on"])
        self.assertTrue(ot.load(self.p)["done"])
        self.yes(SESS)                                     # a second yes: nothing more is sent
        self.assertEqual(len(self.m.calls), 1)

    def test_signed_out_claim_then_later_sign_in(self):
        self.m.on("/plus/os-claim", (200, {"ok": True, "claim": "CLAIM.sig", "expiresAt": (NOW + 90 * DAY) * 1000}))
        st = self.yes(None)
        self.assertEqual(st["claim"], "CLAIM.sig")
        self.assertEqual(self.m.calls, [("/plus/os-claim", {"consent": True})])
        self.assertIn("Sign in to Yathin AI", self.toasts[0])
        self.assertEqual(oct(os.stat(self.p).st_mode & 0o777), "0o600")
        self.step(None, NOW + 60)                          # still signed out: waits, no new calls
        self.assertEqual(len(self.m.calls), 1)
        self.m.on("/plus/os-trial", (200, {"ok": True, "granted": True}))
        self.assertEqual(self.step(SESS, NOW + 30 * DAY), {})   # signs in a month later
        self.assertEqual(self.m.calls[-1], ("/plus/os-trial", {"auth": SESS["token"], "claim": "CLAIM.sig"}))
        self.assertEqual(self.toasts[-1], "Your 3-day AI+ trial is on")

    def test_after_90_days_dropped_silently(self):
        self.m.on("/plus/os-claim", (200, {"ok": True, "claim": "C.s"}))
        self.yes(None)
        n, t = len(self.m.calls), len(self.toasts)
        self.assertEqual(self.step(SESS, NOW + 91 * DAY), {})
        self.assertEqual((len(self.m.calls), len(self.toasts)), (n, t))   # no call, no message
        self.assertFalse(os.path.exists(self.p))

    def test_server_says_expired(self):
        self.m.on("/plus/os-claim", (200, {"ok": True, "claim": "C.s"}))
        self.yes(None)
        self.m.on("/plus/os-trial", (410, {"error": "claim_expired"}))
        self.assertEqual(self.step(SESS, NOW + DAY), {})
        self.assertIn("90 days", self.toasts[-1])

    def test_already_plus(self):
        self.m.on("/plus/os-trial", (200, {"ok": True, "granted": False, "markedUsed": True, "reason": "already_plus"}))
        self.yes(SESS)
        self.assertIn("already have Yathin AI+", self.toasts[-1])
        self.assertTrue(ot.load(self.p)["done"])

    def test_used_and_claim_used(self):
        for err in ("os_trial_used", "claim_used"):
            self.setUp()
            self.m.on("/plus/os-trial", (409, {"error": err}))
            self.assertEqual(self.yes(SESS), {})
            self.assertIn("already got", self.toasts[-1])

    def test_under_18(self):
        self.m.on("/plus/os-trial", (403, {"error": "under_18"}))
        self.yes(SESS)
        self.assertIn("18+", self.toasts[-1])
        self.assertTrue(ot.load(self.p)["done"])

    def test_401_falls_back_to_claim_and_waits_for_new_sign_in(self):
        self.m.on("/plus/os-trial", (401, {"error": "login_required"}))
        self.m.on("/plus/os-claim", (200, {"ok": True, "claim": "C2.s"}))
        st = self.yes(SESS)
        self.assertEqual(st["claim"], "C2.s")
        with open(self.p) as f:
            self.assertNotIn(SESS["token"], f.read())   # the token is never stored
        n = len(self.m.calls)
        self.step(SESS, NOW + 120)                             # same old session: not retried
        self.assertEqual(len(self.m.calls), n)
        self.m.on("/plus/os-trial", (200, {"ok": True, "granted": True}))
        new = dict(SESS, token="NEW-SESSION")
        self.assertEqual(self.step(new, NOW + 180), {})
        self.assertEqual(self.m.calls[-1][1], {"auth": "NEW-SESSION", "claim": "C2.s"})

    def test_429_retries_later(self):
        self.m.on("/plus/os-trial", (429, {"error": "slow_down"}), (200, {"ok": True, "granted": True}))
        st = self.yes(SESS)
        self.assertTrue(ot.pending(st))
        self.assertIn("try your 3-day AI+ trial again later", self.toasts[-1])
        self.step(SESS, NOW + 60)                          # too soon: nothing sent
        self.assertEqual(len(self.m.calls), 1)
        self.assertEqual(self.step(SESS, NOW + ot.RETRY_AFTER + 1), {})
        self.assertEqual(self.toasts[-1], "Your 3-day AI+ trial is on")

    def test_offline_never_raises(self):
        ot.WORKER = "http://127.0.0.1:9"                   # nothing listens there
        try:
            st = self.yes(None)
            self.assertTrue(ot.pending(st) and not st.get("claim") and st["retryAt"] > NOW)
            self.assertEqual(self.toasts, [])
        finally:
            ot.WORKER = self.m.url

    def test_usage_count_skips_kids(self):
        import usage_count
        called = []
        old = (uc.is_kid, ot.said_yes)
        uc.is_kid, ot.said_yes = (lambda *a: True), (lambda **k: called.append(1))
        try:
            usage_count.trial(said_yes_now=True)
        finally:
            uc.is_kid, ot.said_yes = old
        self.assertEqual(called, [])


# ---------------------------------------------------------------- LevelDB reader
def _vi(n):
    out = bytearray()
    while n >= 0x80:
        out.append(n & 0x7F | 0x80)
        n >>= 7
    out.append(n)
    return bytes(out)


def _log_file(puts, seq=1):
    rec = struct.pack("<QI", seq, len(puts))
    for k, v in puts:
        rec += (b"\x01" + _vi(len(k)) + k + _vi(len(v)) + v) if v is not None else (b"\x00" + _vi(len(k)) + k)
    return struct.pack("<IHB", 0, len(rec), 1) + rec


class Reader(unittest.TestCase):
    O = "https://yathinlooops.pages.dev"

    def write(self, d, puts, name="000003.log", seq=1):
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, name), "wb") as f:
            f.write(_log_file(puts, seq))

    def kv(self, user, sess):
        k = lambda n: b"_" + self.O.encode() + b"\x00\x01" + n.encode()
        return [(k("yai-user"), b"\x01" + user.encode()), (k("yai2-sess"), b"\x01" + json.dumps(sess).encode())]

    def test_snappy(self):
        # "abcabcabcabcX": literal "abc", copy len 9 offset 3, literal "X"
        comp = bytes([13, 2 << 2]) + b"abc" + bytes([(9 - 1) << 2 | 2, 3, 0]) + bytes([0]) + b"X"
        self.assertEqual(ys.snappy_decompress(comp), b"abcabcabcabcX")

    def test_reads_newest_valid_session(self):
        h = tempfile.mkdtemp()
        now = time.time() * 1000
        d1 = os.path.join(h, ".config", "chromium", "Default", "Local Storage", "leveldb")
        d2 = os.path.join(h, ".config", "Cue Prism", "Local Storage", "leveldb")
        self.write(d1, self.kv("a@x.com", {"u": "a@x.com", "t": "T1", "x": now + 1e6}))
        self.write(d2, self.kv("a@x.com", {"u": "a@x.com", "t": "T2", "x": now + 9e6}))
        self.assertEqual(ys.find_session(home=h)["token"], "T2")
        self.write(d2, self.kv("guest", {"u": "a@x.com", "t": "T2", "x": now + 9e6}), name="000005.log", seq=9)
        self.assertEqual(ys.find_session(home=h)["token"], "T1")       # signed out in Prism (newer write)
        self.write(d1, self.kv("a@x.com", {"u": "a@x.com", "t": "T1", "x": now - 1}), name="000005.log", seq=9)
        self.assertIsNone(ys.find_session(home=h))                     # expired
        shutil.rmtree(h)

    def test_deleted_session(self):
        h = tempfile.mkdtemp()
        d = os.path.join(h, ".config", "google-chrome", "Profile 1", "Local Storage", "leveldb")
        kv = self.kv("a@x.com", {"u": "a@x.com", "t": "T", "x": time.time() * 1000 + 1e6})
        self.write(d, kv)
        self.write(d, [(kv[1][0], None)], name="000009.log", seq=50)
        self.assertIsNone(ys.find_session(home=h))
        shutil.rmtree(h)

    @unittest.skipUnless(shutil.which("chromium") or shutil.which("google-chrome"), "no Chromium here")
    def test_real_chromium_profile(self):
        """A real Chromium writes localStorage (big padding forces table files); the reader finds the session."""
        b = shutil.which("chromium") or shutil.which("google-chrome")
        root = tempfile.mkdtemp()
        with open(os.path.join(root, "set.html"), "w") as f:
            f.write("""<script>
var q = new URLSearchParams(location.search), pad = "abcabcabc".repeat(2000);
if (q.get("pad")) for (var i = 0; i < 300; i++) localStorage.setItem("pad" + i, pad + i);
localStorage.setItem("yai-user", "grownup@example.com");
localStorage.setItem("yai2-sess", JSON.stringify({u: "grownup@example.com", t: q.get("t"), x: Date.now() + 864e5}));
document.title = "done";
</script>""")

        class H(http.server.SimpleHTTPRequestHandler):
            def __init__(s, *a, **k):
                super().__init__(*a, directory=root, **k)

            def log_message(s, *a):
                pass
        srv = socketserver.TCPServer(("127.0.0.1", 0), H)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        origin = "http://127.0.0.1:%d" % srv.server_address[1]
        home = os.path.join(root, "home")
        ud = os.path.join(home, ".config", "chromium")

        def run(q):
            p = subprocess.Popen([b, "--headless=new", "--no-sandbox", "--no-first-run", "--disable-gpu",
                                  "--user-data-dir=" + ud, origin + "/set.html?" + q],
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            time.sleep(8)
            p.send_signal(signal.SIGTERM)                  # Chromium flushes storage on SIGTERM
            p.wait(30)
        run("pad=1&t=REAL-1")
        run("t=REAL-2")
        files = sorted(os.listdir(os.path.join(ud, "Default", "Local Storage", "leveldb")))
        print("  real Chromium LevelDB files:", files)
        s = ys.find_session(home=home, origin=origin)
        srv.shutdown()
        shutil.rmtree(root, ignore_errors=True)
        self.assertIsNotNone(s)
        self.assertEqual((s["email"], s["token"]), ("grownup@example.com", "REAL-2"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
