#!/usr/bin/env python3
"""Yathin OS opt-in anonymous usage count: the one-time question at the first login, and the CLI.

  usage-count            (autostart at every login) never asked yet: ask once; said yes: count quietly
  usage-count --ask      ask again (shows the question even if it was answered)
  usage-count --send     count now if the user said yes (Settings uses this right after turning it on)
  usage-count --set yes|no
  usage-count --status   print the choice, the markers and the read-only URLs

0.2.6: saying yes in the dialog also starts the free 3-day Yathin AI+ trial (os_trial.py): right away when
Yathin AI is signed in, else when it gets signed in on this account within 90 days.

Never blocks the login (autostart runs it in the background), shows no errors, sends nothing unless
the user said yes. The logic is in usage_core.py.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import usage_core as uc  # noqa: E402


def toast(title, body=""):
    """One short desktop notification (never a dialog, never blocks)."""
    import shutil
    import subprocess
    if shutil.which("notify-send"):
        try:
            subprocess.Popen(["notify-send", "-a", "Yathin OS", "-i", "yathin-ai", title, body],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception:
            pass


def trial(said_yes_now=False, keep_watching=False):
    """The 3-day AI+ trial: start it (or get a claim) after a fresh yes; at later logins try a waiting
    claim again, and with keep_watching keep checking (once a minute) for a Yathin AI sign-in."""
    try:
        import os_trial
        if uc.is_kid():
            return                        # Kids accounts: no trial (the server refuses under-18 too)
        if said_yes_now:
            os_trial.said_yes(notify=toast)
        elif not keep_watching:
            os_trial.step(notify=toast)
        if keep_watching and os_trial.pending(os_trial.load()):
            os_trial.watch(notify=toast)
    except Exception:
        pass


def ask():
    """Show the question once. Returns True (yes), False (no or closed) or None (no display)."""
    try:
        import gi
        gi.require_version("Gtk", "4.0")
        gi.require_version("Adw", "1")
        from gi.repository import Adw, Gtk
    except Exception:
        return None
    answer = {"v": None}
    app = Adw.Application(application_id="org.yathinos.UsageCount")

    def activate(a):
        win = Gtk.ApplicationWindow(application=a)       # invisible parent for the dialog
        d = Adw.MessageDialog(heading=uc.DIALOG_TITLE, body=uc.DIALOG_BODY, transient_for=win, modal=True)
        d.add_response("no", uc.NO_LABEL)
        d.add_response("yes", uc.YES_LABEL)
        d.set_response_appearance("yes", Adw.ResponseAppearance.SUGGESTED)
        d.set_default_response("no")      # Enter / closing the dialog = don't send
        d.set_close_response("no")

        def resp(_d, r):
            answer["v"] = (r == "yes")
            a.quit()
        d.connect("response", resp)
        d.present()
    app.connect("activate", activate)
    try:
        app.run([])
    except Exception:
        return None
    return answer["v"]


def main(argv):
    try:
        if "--status" in argv:
            print("choice:", {True: "yes", False: "no", None: "not asked"}[uc.load_choice()], "(%s)" % uc.CHOICE_FILE)
            print("live session:", uc.is_live())
            for n in ("counted", "live-boot", "active-day"):
                print("marker %s: %s" % (n, uc.marker_value(n) or "-"))
            print("read the counts:")
            for u in uc.read_urls():
                print("  " + u)
            return 0
        if "--set" in argv:
            v = argv[argv.index("--set") + 1] if len(argv) > argv.index("--set") + 1 else ""
            if v not in ("yes", "no"):
                print("usage: usage-count --set yes|no", file=sys.stderr)
                return 2
            uc.save_choice(v == "yes")
            return 0
        choice = uc.load_choice()
        if "--ask" in argv or (choice is None and "--send" not in argv):
            if "--ask" not in argv and (uc.is_ci() or uc.is_kid()):
                return 0                  # CI boot test or a Kids account: don't ask, don't send
            v = ask()
            if v is None:
                return 0                  # no display: ask next login
            uc.save_choice(v)
            choice = v
            if v is True:
                trial(said_yes_now=True)
        elif choice is True and "--send" not in argv:
            trial()                       # a later login: a waiting claim may be redeemable now
        if choice is True:
            uc.send_due()
            if "--send" not in argv:
                trial(keep_watching=True)
    except Exception:
        pass                              # never show errors, never bother the login
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
