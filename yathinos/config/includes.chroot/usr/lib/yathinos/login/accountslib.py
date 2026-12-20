"""Pure helpers shared by the Yathin OS account tools (no root, no GTK; unit-tested)."""
import re

USER_RE = re.compile(r"^[a-z][a-z0-9_-]{0,30}$")
RESERVED = {"root", "daemon", "bin", "sys", "sync", "games", "man", "lp", "mail", "news", "uucp",
            "proxy", "www-data", "backup", "list", "irc", "nobody", "admin", "sudo", "gdm",
            "debian-gdm", "systemd-network", "messagebus", "polkitd", "live", "user"}
TYPES = ("standard", "admin", "kids")


def valid_username(name):
    return bool(name) and bool(USER_RE.match(name)) and name not in RESERVED


def suggest_username(full_name):
    """'Mounica P.' -> 'mounica'; '' -> ''."""
    words = re.findall(r"[a-z0-9]+", (full_name or "").lower())
    if not words:
        return ""
    u = words[0]
    if not u[0].isalpha():
        u = "u" + u
    return u[:31]


def valid_full_name(name):
    return bool(name and name.strip()) and len(name) <= 64 and not re.search(r"[:,=\n\r\t\\]", name)


def password_problem(pw, confirm=None):
    """None when the password is acceptable, else a short reason."""
    if pw is None or pw == "":
        return "Type a password"
    if len(pw) < 4:
        return "Use at least 4 characters"
    if len(pw) > 256 or "\n" in pw or "\r" in pw or "\0" in pw:
        return "That password has characters that can't be used"
    if confirm is not None and pw != confirm:
        return "The passwords don't match"
    return None


def set_autologin(text, user):
    """daemon.conf text with automatic login for user (or off when user is None)."""
    lines = text.splitlines()
    out, in_daemon, seen_daemon = [], False, False
    keys = {"AutomaticLoginEnable": "true" if user else "false"}
    if user:
        keys["AutomaticLogin"] = user
    done = set()

    def flush():
        for k, v in keys.items():
            if k not in done:
                out.append("%s = %s" % (k, v))
                done.add(k)
    for ln in lines:
        s = ln.strip()
        if s.startswith("["):
            if in_daemon:
                flush()
            in_daemon = s == "[daemon]"
            seen_daemon = seen_daemon or in_daemon
            out.append(ln)
            continue
        if in_daemon:
            key = s.lstrip("#").strip().split("=", 1)[0].strip() if "=" in s else ""
            if key in ("AutomaticLoginEnable", "AutomaticLogin", "TimedLoginEnable"):
                if key == "TimedLoginEnable":
                    out.append("TimedLoginEnable = false" if not s.startswith("#") else ln)
                    continue
                if key in keys and key not in done:
                    out.append("%s = %s" % (key, keys[key]))
                    done.add(key)
                elif key == "AutomaticLogin" and not user and not s.startswith("#"):
                    out.append("# AutomaticLogin =")
                else:
                    out.append(ln)
                continue
        out.append(ln)
    if in_daemon:
        flush()
    if not seen_daemon:
        out.append("[daemon]")
        flush()
    return "\n".join(out) + "\n"


def autologin_user(text):
    """The user GDM logs in automatically, from daemon.conf text, or None."""
    in_daemon, enable, user = False, False, None
    for ln in text.splitlines():
        s = ln.strip()
        if s.startswith("["):
            in_daemon = s == "[daemon]"
            continue
        if not in_daemon or s.startswith("#") or "=" not in s:
            continue
        k, v = [x.strip() for x in s.split("=", 1)]
        if k == "AutomaticLoginEnable":
            enable = v.lower() in ("true", "1", "yes")
        elif k == "AutomaticLogin":
            user = v or None
    return user if enable else None
