#!/usr/bin/env python3
"""Feedback & Help: payload and error handling with the network mocked (never posts for real)."""
import io
import json
import os
import sys
import tempfile
import urllib.error

os.environ["YATHINOS_NO_NETWORK"] = "1"          # any accidental real send fails instead of posting
os.environ["XDG_CONFIG_HOME"] = tempfile.mkdtemp()
os.environ["XDG_CACHE_HOME"] = tempfile.mkdtemp()
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "config", "includes.chroot",
                                "usr", "lib", "yathinos"))
import yathinos_common as yc  # noqa: E402

sent = []


class Resp(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def ok_opener(req, timeout=0):
    sent.append((req.full_url, dict(req.header_items()), json.loads(req.data.decode())))
    return Resp(b'{"ok":true,"id":"A1B2"}')


def err_opener(code, body):
    def f(req, timeout=0):
        raise urllib.error.HTTPError(req.full_url, code, "x", {}, io.BytesIO(body))
    return f


def main():
    rid = yc.post_osfb("report", "Settings crashed", "Settings", "", "System: test", "log line", opener=ok_opener)
    assert rid == "A1B2", rid
    url, headers, body = sent[-1]
    assert url == yc.WORKER_URL
    assert headers.get("Content-type") == "application/json", headers
    assert not any(k.lower() == "origin" for k in headers), headers
    assert body == {"mode": "osfb", "kind": "report", "text": "Settings crashed", "category": "Settings",
                    "email": "", "sys": "System: test", "log": "log line"}, body
    yc.post_osfb("feedback", "Love it", "Something I like", "me@example.com", opener=ok_opener)
    assert sent[-1][2]["kind"] == "feedback" and sent[-1][2]["email"] == "me@example.com"
    for code, body, want in ((429, b'{"error":"limit"}', "Too many"), (400, b'{"error":"empty"}', "write"),
                             (500, b"", "busy")):
        try:
            yc.post_osfb("report", "x", opener=err_opener(code, body))
            raise AssertionError("no error for %d" % code)
        except yc.SendError as e:
            assert want in str(e), (code, str(e))
    try:
        yc.post_osfb("report", "   ", opener=ok_opener)
        raise AssertionError("empty text accepted")
    except yc.SendError:
        pass
    try:
        yc.post_osfb("report", "real send must be blocked in tests")
        raise AssertionError("network not blocked")
    except yc.SendError as e:
        assert "test mode" in str(e)
    lst = yc.remember_report("report", "A1B2", "Settings crashed")
    assert lst[0]["id"] == "A1B2"
    info = yc.system_info()
    assert "Kernel:" in info and "Session:" in info
    yc.recent_logs()
    # exception logging
    log = yc.setup_app("yathin-test")
    try:
        raise ValueError("boom")
    except ValueError:
        sys.excepthook(*sys.exc_info())
    assert "ValueError: boom" in open(log).read()
    print("feedback: ok (%d mocked sends, no network)" % len(sent))
    return 0


if __name__ == "__main__":
    sys.exit(main())
