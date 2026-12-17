"""Offline scam heuristics for Yathin Shield (Scam Guard and Yathin AI).

Plain Python, no dependencies, no network. analyze(text) returns
  {"level": "low"|"medium"|"high", "score": int, "reasons": [str], "kinds": [str]}
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""
import ipaddress
import re

# brand -> official registrable domains (anything else using the brand's name is suspicious)
BRANDS = {
    "paypal": {"paypal.com", "paypal.me", "paypalobjects.com"},
    "apple": {"apple.com", "icloud.com", "apple.news", "mzstatic.com"},
    "icloud": {"icloud.com", "apple.com"},
    "microsoft": {"microsoft.com", "live.com", "microsoftonline.com", "office.com", "outlook.com",
                  "windows.com", "bing.com", "msn.com", "azure.com", "xbox.com", "skype.com"},
    "windows": {"windows.com", "microsoft.com"},
    "outlook": {"outlook.com", "live.com", "office.com", "microsoft.com"},
    "office365": {"office.com", "microsoft.com"},
    "google": {"google.com", "googleapis.com", "gstatic.com", "youtube.com", "gmail.com", "google.co.in",
               "google.co.uk", "googleusercontent.com", "goo.gl", "g.co", "android.com", "blogger.com"},
    "gmail": {"gmail.com", "google.com"},
    "amazon": {"amazon.com", "amazon.in", "amazon.co.uk", "amazon.de", "amazon.ca", "amazon.com.au",
               "amazonaws.com", "amzn.to", "amzn.com", "media-amazon.com", "amazon.jobs"},
    "netflix": {"netflix.com", "nflxext.com", "nflximg.net"},
    "facebook": {"facebook.com", "fb.com", "fb.me", "fbcdn.net", "meta.com"},
    "instagram": {"instagram.com", "cdninstagram.com"},
    "whatsapp": {"whatsapp.com", "whatsapp.net", "wa.me"},
    "bankofamerica": {"bankofamerica.com", "bofa.com"},
    "chase": {"chase.com", "jpmorganchase.com"},
    "wellsfargo": {"wellsfargo.com", "wf.com"},
    "citibank": {"citibank.com", "citi.com"},
    "irs": {"irs.gov"},
    "usps": {"usps.com", "usps.gov"},
    "fedex": {"fedex.com"},
    "dhl": {"dhl.com", "dhl.de"},
    "ups": {"ups.com"},
    "coinbase": {"coinbase.com"},
    "binance": {"binance.com", "binance.us"},
    "metamask": {"metamask.io"},
    "steam": {"steampowered.com", "steamcommunity.com", "steamstatic.com"},
    "roblox": {"roblox.com", "rbxcdn.com"},
    "sbi": {"sbi.co.in", "onlinesbi.sbi", "onlinesbi.com", "sbi"},
    "hdfc": {"hdfcbank.com", "hdfc.com"},
    "icici": {"icicibank.com"},
    "paytm": {"paytm.com", "paytm.in"},
    "phonepe": {"phonepe.com"},
    "github": {"github.com", "github.io", "githubusercontent.com"},
    "yathinlooops": {"yathinlooops.pages.dev", "pages.dev", "workers.dev"},
}

SHORTENERS = {"bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "cutt.ly", "rb.gy", "ow.ly", "shorturl.at",
              "tiny.cc", "rebrand.ly", "s.id", "t.ly", "v.gd", "buff.ly", "lnkd.in", "shorte.st", "adf.ly"}
RISKY_TLDS = {"zip", "mov", "xyz", "top", "click", "quest", "gq", "tk", "ml", "cf", "ga", "rest", "cam",
              "loan", "work", "support", "country", "kim", "men", "buzz", "monster", "cyou", "sbs"}
SECOND_LEVEL = {"co.uk", "co.in", "com.au", "co.jp", "com.br", "co.nz", "org.uk", "gov.in", "net.in",
                "co.za", "com.mx", "com.sg", "ac.uk", "org.in", "nic.in"}
COMMON_TLDS = ("com|net|org|info|xyz|top|io|co|ru|cn|online|site|live|app|link|click|shop|in|us|uk|me|"
               "biz|tk|ml|ga|cf|gq|zip|mov|support|store|tech|club|vip|win|icu|cyou|sbs|buzz|rest|cam")

CONFUSABLE = str.maketrans({"а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x", "і": "i", "ӏ": "l",
                            "ј": "j", "ԁ": "d", "ɡ": "g", "ո": "n", "ս": "u", "ᴠ": "v", "ѡ": "w",
                            "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "$": "s", "@": "a"})

URL_RE = re.compile(r"""(?ix)
    \b(?:(?:https?|hxxps?)://[^\s<>"']+ | www\.[^\s<>"']+ |
       (?:[a-z0-9\u00a1-\uffff-]+\.)+(?:%s|xn--[a-z0-9-]+)(?:/[^\s<>"']*)?(?![\w.]) )""" % COMMON_TLDS)
PHONE_RE = re.compile(r"(?<![\w/.])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?![\w])")
TOLLFREE_RE = re.compile(r"(?:\+?1[\s.-]?)?\(?8(?:00|33|44|55|66|77|88)\)?[\s.-]?\d{3}[\s.-]?\d{4}")
CRYPTO_RES = (
    ("Bitcoin", re.compile(r"\b(?:bc1[ac-hj-np-z02-9]{25,60}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b")),
    ("Ethereum", re.compile(r"\b0x[a-fA-F0-9]{40}\b")),
    ("Tron/USDT", re.compile(r"\bT[1-9A-HJ-NP-Za-km-z]{33}\b")),
)

# (pattern, points, reason)
PHRASES = [
    (r"\burgent(ly)?\b|\bimmediately\b|\bact now\b|\bwithin (24|48|12) hours\b|\bfinal (notice|warning)\b",
     1, "Pressure to act fast"),
    (r"\b(account|card|apple id|password)\b[^.!?\n]{0,30}\b(is |has been |was |will be )?(locked|suspended|disabled|"
     r"compromised|blocked|restricted|deactivated|on hold)\b", 2, "Says your account is locked or suspended"),
    (r"\b(verify|confirm|update) (your )?(account|identity|payment|billing|details|information)\b",
     1, "Asks you to verify your account or payment details"),
    (r"\bunusual (sign[- ]?in )?activity\b|\bsuspicious (activity|login|sign[- ]?in)\b", 1,
     "Talks about unusual activity"),
    (r"\b(virus|malware|trojan|spyware)\b[^.!?\n]{0,25}\b(detected|found|infected)\b|\b(computer|pc|laptop|device)"
     r" (is |has been )?(infected|hacked|compromised)\b", 2, "Fake virus warning"),
    (r"\bdo not (turn off|shut ?down|restart|close)\b", 2, "Tells you not to turn off your computer"),
    (r"\b(arrest|warrant|legal action|lawsuit|police|deport(ed|ation)?)\b", 2, "Threatens arrest or legal action"),
    (r"\b(you('ve| have)? won|winner|lottery|claim your (prize|reward|gift)|free (iphone|gift|money))\b", 2,
     "Promises a prize you didn't enter for"),
    (r"\b(wire transfer|western union|moneygram|bitcoin atm|crypto atm)\b", 2, "Asks for hard-to-reverse payment"),
    (r"\b(otp|one[- ]time (code|password|pin)|verification code|security code)\b[^.!?\n]{0,40}\b(share|send|tell|"
     r"read|give)\b|\b(share|send|tell|read|give)\b[^.!?\n]{0,40}\b(otp|one[- ]time (code|password|pin)|"
     r"verification code)\b", 4, "Asks you to share a one-time code (never share these)"),
    (r"\b(anydesk|teamviewer|rustdesk|ultraviewer|supremo|screenconnect|remote ?pc|aeroadmin|ammyy)\b", 2,
     "Mentions a remote-access app (scammers use these to take over)"),
    (r"\b(refund|overpaid|overpayment)\b[^.!?\n]{0,40}\b(send|return|pay|transfer)\b", 2,
     "Refund trick: asks you to send money back"),
    (r"\b(tech(nical)? support|help ?desk|customer (care|support)|helpline)\b", 1, "Claims to be support"),
    (r"\b(double your|guaranteed (returns?|profit)|investment opportunity|100% profit)\b", 2,
     "Too-good-to-be-true investment"),
]
PHRASES = [(re.compile(p, re.I), pts, why) for p, pts, why in PHRASES]
GIFT_RE = re.compile(r"\b(gift ?cards?|itunes cards?|google play cards?|steam cards?|apple cards?|amazon cards?|"
                     r"ebay cards?|vanilla cards?|razer gold)\b", re.I)
GIFT_PRESSURE = re.compile(r"\b(send|code|codes|scratch|read (me|out|the)|pay (with|using|by)|photo|picture|"
                           r"buy (some|a few|\d+)|purchase|numbers? on the back)\b", re.I)
SUPPORT_CTX = re.compile(r"\b(microsoft|windows|apple|icloud|google|amazon|paypal|norton|mcafee|geek squad|virus|"
                         r"support|helpline|technician|refund|call (now|immediately|us|this number))\b", re.I)
PAY_CTX = re.compile(r"\b(send|pay|deposit|transfer|double|giveaway|fee|refund|wallet|invest|release)\b", re.I)


def _norm(label):
    t = label.lower().translate(CONFUSABLE)
    return t.replace("rn", "m").replace("vv", "w")


def _lev(a, b):
    if abs(len(a) - len(b)) > 2:
        return 9
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def registrable(host):
    parts = host.split(".")
    if len(parts) >= 3 and ".".join(parts[-2:]) in SECOND_LEVEL:
        return ".".join(parts[-3:])
    return ".".join(parts[-2:])


def _host_of(url):
    u = re.sub(r"^(?:https?|hxxps?)://", "", url, flags=re.I)
    auth = re.split(r"[/?#]", u, 1)[0]
    has_at = "@" in auth
    auth = auth.rsplit("@", 1)[-1]
    host = auth.split(":")[0].strip(".").lower()
    return host, has_at


def _decode_idna(host):
    out = []
    for lab in host.split("."):
        if lab.startswith("xn--"):
            try:
                lab = lab.encode("ascii").decode("idna")
            except Exception:
                pass
        out.append(lab)
    return ".".join(out)


def check_host(host, has_at=False):
    """Returns (score, reasons) for one host name."""
    score, why = 0, []
    if not host:
        return 0, []
    try:
        ipaddress.ip_address(host.strip("[]"))
        return 3, ["Link goes to a bare IP address (%s), not a real website name" % host]
    except ValueError:
        pass
    shown = _decode_idna(host)
    if "xn--" in host:
        score += 3
        why.append("Uses look-alike letters (punycode: %s shows as %s)" % (host, shown))
    elif any(ord(c) > 127 for c in host):
        score += 3
        why.append("Uses look-alike letters from another alphabet (%s)" % host)
    if has_at:
        score += 2
        why.append("Hides the real address after an @ sign")
    reg = registrable(host)
    reg_shown = registrable(shown)
    if reg in SHORTENERS or host in SHORTENERS:
        score += 1
        why.append("Short link (%s) hides where it really goes" % host)
    tld = host.rsplit(".", 1)[-1]
    if tld in RISKY_TLDS:
        score += 1
        why.append("Uses a domain ending (.%s) that scammers use a lot" % tld)
    if host.count(".") >= 4:
        score += 1
        why.append("Very long chain of sub-domains")
    tokens = [t for t in re.split(r"[.\-_]", shown) if t]
    for brand, official in BRANDS.items():
        if reg in official or reg_shown in official or host in official or \
                any(host.endswith("." + o) for o in official):
            continue
        hit = False
        for t in tokens:
            n = _norm(t)
            if n == brand or (len(brand) >= 5 and t != brand and _lev(n, brand) <= 1) or \
                    (len(brand) >= 7 and _lev(n, brand) <= 2 and len(n) >= 6):
                hit = True
                break
            if len(brand) >= 5 and n.startswith(brand) and len(n) > len(brand) and n[len(brand)].isdigit():
                hit = True
                break
        if hit:
            score += 3
            why.append("Pretends to be %s, but the real %s site is %s" % (brand.title(), brand.title(),
                                                                          sorted(official)[0]))
            break
    return score, why


def analyze(text):
    text = (text or "")[:20000]
    score, reasons, kinds = 0, [], []
    seen = set()
    for m in URL_RE.finditer(text):
        url = m.group(0).rstrip(").,;:!?'\"]")
        host, has_at = _host_of(url)
        if not host or host in seen or "." not in host:
            continue
        seen.add(host)
        kinds.append("link")
        s, w = check_host(host, has_at)
        score += s
        reasons += w
    phones = PHONE_RE.findall(text) + TOLLFREE_RE.findall(text)
    if phones:
        kinds.append("phone")
        if SUPPORT_CTX.search(text) and (TOLLFREE_RE.search(text) or re.search(r"\bcall\b", text, re.I)):
            score += 3
            reasons.append("Tech-support style phone number (real companies don't ask you to call from a pop-up)")
    for name, rx in CRYPTO_RES:
        if rx.search(text):
            kinds.append("crypto")
            if PAY_CTX.search(text):
                score += 3
                reasons.append("Asks you to send crypto (%s): those payments can't be reversed" % name)
            else:
                score += 1
                reasons.append("Contains a %s wallet address: double-check who it belongs to" % name)
            break
    if GIFT_RE.search(text) and GIFT_PRESSURE.search(text):
        kinds.append("giftcard")
        score += 4
        reasons.append("Asks for gift cards or their codes: no real company or government takes payment that way")
    for rx, pts, why in PHRASES:
        if rx.search(text):
            score += pts
            reasons.append(why)
            kinds.append("pressure")
    level = "high" if score >= 4 else "medium" if score >= 2 else "low"
    # keep order, drop duplicates
    out, s2 = [], set()
    for r in reasons:
        if r not in s2:
            out.append(r)
            s2.add(r)
    return {"level": level, "score": score, "reasons": out, "kinds": sorted(set(kinds))}


def summary(res):
    lv = res["level"].title()
    if not res["reasons"]:
        return "Scam risk: %s. Nothing suspicious found offline." % lv
    return "Scam risk: %s. %s" % (lv, "; ".join(res["reasons"][:4]))


if __name__ == "__main__":
    import json
    import sys
    print(json.dumps(analyze(" ".join(sys.argv[1:]) or sys.stdin.read()), indent=2))
