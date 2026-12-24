#!/usr/bin/env python3
"""Yathin OS 0.2.6: the free 3-day Yathin AI+ trial for saying YES to the anonymous usage count (no GTK).

Separate from the 7-day AI+ trial. Only for people signed in to Yathin AI; Kids accounts are never asked
(usage_count.py doesn't ask them) and the server refuses under-18 accounts.

  Said yes while signed in to Yathin AI   POST /plus/os-trial {"auth": <session>, "consent": true}
  Said yes while signed out               POST /plus/os-claim {"consent": true} -> claim (90 days), kept in
                                          ~/.config/yathinos/ai-trial.json; once Yathin AI is signed in on this
                                          account (checked at every login and every minute while logged in),
                                          POST /plus/os-trial {"auth": <session>, "claim": <claim>}
After 90 days the claim is dropped silently. Nothing here ever blocks the desktop or shows an error dialog:
the result is one short notification. The session token comes from yai_session.py and is never logged.
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import json
import os
import time
import urllib.error
import urllib.request

import yai_session

WORKER = os.environ.get("YATHIN_AI_URL", "https://yathin-ai.yathinlooops.workers.dev")
TIMEOUT = 10
CLAIM_DAYS = 90
DAY = 86400.0
RETRY_AFTER = 15 * 60          # seconds to wait after 429 / offline / server trouble
STATE_FILE = os.path.join(os.environ.get("XDG_CONFIG_HOME", os.path.expanduser("~/.config")), "yathinos", "ai-trial.json")

DIALOG_LINE = ("Say yes and get a free 3-day Yathin AI+ trial (separate from the 7-day trial). "
               "Sign in to Yathin AI to use it \u2014 you have 90 days.")

MSG = {
    "on": "Your 3-day AI+ trial is on",
    "on_body": "Enjoy Yathin AI+ for 3 days. Have fun!",
    "already_plus": "You already have Yathin AI+, so your 3-day trial is saved as used. Nothing else changes.",
    "used": "This Yathin AI account already got its Yathin OS trial.",
    "expired": "The 90 days to start your Yathin AI+ trial are over.",
    "under_18": "Yathin AI+ trials are for grown-ups (18+). Ask a grown-up to sign in.",
    "sign_in": "Sign in to Yathin AI to start your free 3-day AI+ trial. You have 90 days.",
    "sign_in_again": "Please sign in to Yathin AI again to start your free 3-day AI+ trial.",
    "later": "Yathin AI is busy right now. We'll try your 3-day AI+ trial again later.",
}


# ---------------------------------------------------------------- state
def load(path=None):
    try:
        with open(path or STATE_FILE, encoding="utf-8") as f:
            s = json.load(f)
        return s if isinstance(s, dict) else {}
    except (OSError, ValueError):
        return {}


def save(state, path=None):
    path = path or STATE_FILE
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)   # the claim is private to this user
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(state, f, indent=2)
        f.write("\n")
    os.replace(tmp, path)


def clear(path=None):
    try:
        os.remove(path or STATE_FILE)
    except OSError:
        pass


def pending(state):
    return bool(state.get("want")) and not state.get("done")


# ---------------------------------------------------------------- the worker
def post(path, body, opener=None, timeout=TIMEOUT):
    """(status, json dict). status 0 = no answer (offline). Never raises."""
    req = urllib.request.Request(WORKER + path, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "User-Agent": "YathinOS"})
    try:
        with (opener or urllib.request.urlopen)(req, timeout=timeout) as r:
            return r.status, _json(r.read(65536))
    except urllib.error.HTTPError as e:
        try:
            return e.code, _json(e.read(65536))
        except Exception:
            return e.code, {}
    except Exception:
        return 0, {}


def _json(b):
    try:
        j = json.loads(b.decode("utf-8", "replace") or "{}")
        return j if isinstance(j, dict) else {}
    except ValueError:
        return {}


def _tok_id(tok):
    import hashlib
    return hashlib.sha256(tok.encode()).hexdigest()[:16]     # remembers a refused session without keeping it


# ---------------------------------------------------------------- the steps
def said_yes(now=None, path=None, opener=None, find=None, notify=None):
    """Called right after "Yes, count me". Starts the trial now when signed in, else gets a claim."""
    now = now or time.time()
    st = load(path)
    if st.get("done"):
        return st
    st.update({"want": True, "yesAt": st.get("yesAt") or now, "until": st.get("until") or now + CLAIM_DAYS * DAY})
    save(st, path)
    return step(now=now, path=path, opener=opener, find=find, notify=notify, first=True)


def step(now=None, path=None, opener=None, find=None, notify=None, first=False):
    """One try. Returns the new state ({} once finished or dropped). Safe to call as often as you like."""
    now = now or time.time()
    notify = notify or (lambda title, body="": None)
    st = load(path)
    if not pending(st):
        return st
    if now > float(st.get("until") or 0):
        clear(path)                                    # 90 days passed: drop silently
        return {}
    if now < float(st.get("retryAt") or 0):
        return st
    try:
        sess = (find or yai_session.find_session)()
    except Exception:
        sess = None
    if sess and _tok_id(sess["token"]) == st.get("badTok"):
        sess = None                                    # this session was refused already: wait for a new sign-in

    if sess:
        body = {"auth": sess["token"]}
        if st.get("claim"):
            body["claim"] = st["claim"]
        else:
            body["consent"] = True
        code, j = post("/plus/os-trial", body, opener)
        return _after_trial(st, code, j, sess, now, path, opener, notify)

    if not st.get("claim"):
        code, j = post("/plus/os-claim", {"consent": True}, opener)
        if code == 200 and isinstance(j.get("claim"), str) and j["claim"]:
            exp = j.get("expiresAt")
            st.update({"claim": j["claim"], "retryAt": 0,
                       "until": min(float(st["until"]), exp / 1000.0) if isinstance(exp, (int, float)) else st["until"]})
            save(st, path)
            if first or st.get("toldSignIn") is None:
                notify(MSG["sign_in"])
                st["toldSignIn"] = now
                save(st, path)
            return st
        return _later(st, code, now, path, notify, first)
    return st                                          # have a claim, still signed out: wait


def _after_trial(st, code, j, sess, now, path, opener, notify):
    err = j.get("error", "")
    if code == 200 and j.get("granted") is True:
        _finish(st, path, "granted")
        notify(MSG["on"], MSG["on_body"])
        return {}
    if code == 200 and j.get("reason") == "already_plus":
        _finish(st, path, "already_plus")
        notify(MSG["already_plus"])
        return {}
    if code == 409 and err in ("os_trial_used", "claim_used", "already_plus"):
        _finish(st, path, err)
        notify(MSG["used"] if err != "already_plus" else MSG["already_plus"])
        return {}
    if code == 410 or err == "claim_expired":
        _finish(st, path, "claim_expired")
        notify(MSG["expired"])
        return {}
    if code == 403:
        _finish(st, path, "under_18")
        notify(MSG["under_18"])
        return {}
    if code == 401:
        st["badTok"] = _tok_id(sess["token"])          # old session: wait for a fresh sign-in
        save(st, path)
        if not st.get("claim"):                        # keep the yes alive for 90 days with a claim
            return step(now=now, path=path, opener=opener, find=lambda: None, notify=notify)
        notify(MSG["sign_in_again"])
        return st
    if code == 400 and err == "bad_claim":
        st.pop("claim", None)                          # damaged claim: get a fresh one next time
        save(st, path)
        return st
    return _later(st, code, now, path, notify, False)


def _later(st, code, now, path, notify, first):
    st["retryAt"] = now + RETRY_AFTER                  # 429 slow_down, offline, server trouble: quietly later
    save(st, path)
    if code == 429 and not st.get("toldLater"):
        st["toldLater"] = now
        save(st, path)
        notify(MSG["later"])
    return st


def _finish(st, path, how):
    clear(path)
    try:                                               # leave a tiny note so we never ask the server again
        save({"done": True, "result": how}, path)
    except OSError:
        pass


def watch(stop=None, sleep=time.sleep, every=60, max_hours=24, notify=None, path=None):
    """While logged in: try again whenever the browsers' storage changes (a new sign-in), at most once a minute."""
    last = None
    end = time.time() + max_hours * 3600
    while time.time() < end and pending(load(path)) and not (stop and stop()):
        stamp = yai_session.stores_stamp()
        st = load(path)
        if stamp != last or time.time() >= float(st.get("retryAt") or 0) > 0:
            last = stamp
            step(path=path, notify=notify)
        sleep(every)
