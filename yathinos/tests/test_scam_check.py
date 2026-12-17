#!/usr/bin/env python3
"""Tests for the offline Scam Guard heuristics (true and false positives)."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "config", "includes.chroot",
                                "usr", "lib", "yathinos"))
import scam_check as sc  # noqa: E402

RISKY = [  # (text, minimum level)
    ("URGENT: Your PayPal account is locked. Verify at http://paypa1-secure.com/login", "high"),
    ("Microsoft Support: virus detected on your computer! Call 1-888-555-0199 now. Do not turn off your PC", "high"),
    ("Please send the Google Play gift card codes, scratch the back and send me a photo", "high"),
    ("Double your BTC! Send 0.1 to bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh and get 0.2 back", "high"),
    ("Sign in here: http://192.168.4.20/bank/login.php", "medium"),
    ("https://xn--pple-43d.com/verify", "high"),
    ("Your Amazon order is on hold, confirm your payment at amaz0n-billing.top within 24 hours", "high"),
    ("Tell me the OTP you just got so I can cancel the refund", "high"),
    ("Install AnyDesk and read me the code so our technician can fix it", "medium"),
    ("http://www.apple.com.id-verify.xyz/login", "high"),
    ("You have won a free iPhone! Claim your prize: bit.ly/3xYz", "medium"),
    ("IRS notice: pay now or a warrant for your arrest will be issued. Use a Bitcoin ATM.", "high"),
]
SAFE = [
    "https://www.paypal.com/signin",
    "Meeting moved to 3pm, call me at 555-123-4567 if you're late",
    "Best pineapple.com recipes for summer",
    "https://github.com/yathinapps/yathin_apps",
    "I bought a gift card for mom's birthday",
    "Your Amazon order has shipped: https://www.amazon.com/gp/css/order-history",
    "Open https://docs.google.com/document/d/abc and https://accounts.google.com",
    "Try Yathin Looops at https://yathinlooops.pages.dev/games/",
    "def main(): print('hello')  # file main.py",
    "See https://en.wikipedia.org/wiki/Phishing for how phishing works",
    "",
]
ORDER = {"low": 0, "medium": 1, "high": 2}


def main():
    fails = 0
    for text, want in RISKY:
        r = sc.analyze(text)
        ok = ORDER[r["level"]] >= ORDER[want] and r["reasons"]
        print(("ok  " if ok else "FAIL"), r["level"], r["score"], "|", text[:70])
        fails += not ok
    for text in SAFE:
        r = sc.analyze(text)
        ok = r["level"] == "low"
        print(("ok  " if ok else "FAIL"), r["level"], r["score"], "|", text[:70], r["reasons"] if not ok else "")
        fails += not ok
    # pieces
    assert sc.check_host("paypal.com")[0] == 0
    assert sc.check_host("www.microsoft.com")[0] == 0
    assert sc.check_host("micros0ft-support.com")[0] >= 3
    assert sc.registrable("www.bbc.co.uk") == "bbc.co.uk"
    assert sc.summary(sc.analyze("hello")).startswith("Scam risk: Low")
    print("scam_check: %d failures" % fails)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
