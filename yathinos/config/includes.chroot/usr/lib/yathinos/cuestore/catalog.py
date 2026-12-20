"""Cue Store catalog: the curated lists (Essentials, Featured, Kids, Gaming) and the store categories.

Pure data and small helpers, no GTK, so tests can import it.
Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
"""

FLATPAK, APT, YATHIN = "flatpak", "apt", "yathin"


def _app(app_id, name, summary, source=FLATPAK, kid_safe=False, icon=None):
    return {"id": app_id, "name": name, "summary": summary, "source": source, "kid_safe": kid_safe,
            "icon": icon}


# One-click Essentials (Install / Open / Remove)
ESSENTIALS = [
    _app("com.discordapp.Discord", "Discord", "Chat, talk and hang out with friends"),
    _app("com.spotify.Client", "Spotify", "Music and podcasts"),
    _app("com.visualstudio.code", "VS Code", "Code editor with extensions and Git"),
    _app("org.chromium.Chromium", "Chromium", "Open-source web browser"),
    _app("us.zoom.Zoom", "Zoom", "Video meetings and calls"),
    _app("com.obsproject.Studio", "OBS Studio", "Record and stream your screen", kid_safe=True),
    _app("org.videolan.VLC", "VLC", "Plays almost any video or music file", kid_safe=True),
    _app("org.gimp.GIMP", "GIMP", "Edit photos and make pictures", kid_safe=True),
    _app("org.libreoffice.LibreOffice", "LibreOffice", "Documents, spreadsheets and slides", kid_safe=True),
    _app("org.prismlauncher.PrismLauncher", "Minecraft (Prism Launcher)",
         "Play Minecraft Java Edition (needs your own Minecraft account)", kid_safe=True),
    _app("org.telegram.desktop", "Telegram", "Fast, secure messaging"),
    _app("com.valvesoftware.Steam", "Steam", "PC games store; runs Windows games with Proton"),
    _app("net.lutris.Lutris", "Lutris", "One place for all your games"),
    _app("com.usebottles.bottles", "Bottles", "Run Windows apps in tidy, separate bottles"),
    _app("com.heroicgameslauncher.hgl", "Heroic Games Launcher", "Games from Epic, GOG and Amazon"),
    _app("waydroid", "Waydroid (Android apps)", "Run Android apps in a window. Needs a compatible kernel",
         source=APT, icon="waydroid"),
]

KIDS = [
    _app("org.kde.gcompris", "GCompris", "100+ learning games for ages 2 to 10", kid_safe=True),
    _app("org.tuxpaint.Tuxpaint", "Tux Paint", "Drawing for kids, with stamps and sounds", kid_safe=True),
    _app("org.supertuxproject.SuperTux", "SuperTux", "Jump-and-run with Tux the penguin", kid_safe=True),
    _app("net.supertuxkart.SuperTuxKart", "SuperTuxKart", "Kart racing with friends", kid_safe=True),
    _app("org.kde.ktuberling", "KTuberling", "Potato-head dress-up for little ones", kid_safe=True),
    _app("org.kde.klettres", "KLettres", "Learn the alphabet and first words", kid_safe=True),
    _app("org.kde.kturtle", "KTurtle", "First steps in programming with a turtle", kid_safe=True),
    _app("com.github.PintaProject.Pinta", "Pinta", "Simple painting and drawing", kid_safe=True),
    _app("org.luanti.luanti", "Luanti", "Build worlds out of blocks", kid_safe=True),
]

FEATURED = [
    {"id": "com.valvesoftware.Steam", "title": "Play PC games", "text": "Steam with Proton runs thousands of Windows games",
     "colors": ("#1b2838", "#6750a4")},
    {"id": "com.spotify.Client", "title": "Music for everything", "text": "Spotify: millions of songs and podcasts",
     "colors": ("#1db954", "#0f5132")},
    {"id": "com.obsproject.Studio", "title": "Start streaming", "text": "OBS Studio records and streams your screen",
     "colors": ("#302e31", "#7e57c2")},
    {"id": "org.prismlauncher.PrismLauncher", "title": "Minecraft", "text": "Prism Launcher manages your Minecraft",
     "colors": ("#3f8f3a", "#6750a4")},
    {"id": "org.kde.gcompris", "title": "Learn and play", "text": "GCompris: 100+ games for kids", "kids": True,
     "colors": ("#f9a825", "#e65100")},
    {"id": "org.tuxpaint.Tuxpaint", "title": "Draw anything", "text": "Tux Paint, made for kids", "kids": True,
     "colors": ("#e91e63", "#6750a4")},
]

def _yathin(desktop, name, summary, icon, kid_safe=True, shot=None):
    """A Yathin OS launcher (always "installed"; the big ones install on first click through yathin-get)."""
    return {"id": desktop, "name": name, "summary": summary, "source": YATHIN, "kid_safe": kid_safe, "icon": icon,
            "shot": shot}


SITE = "https://yathinlooops.pages.dev/"
# Yathin Office: our names for LibreOffice's modules (install on click) and Maker 2.0
YATHIN_OFFICE = [
    _yathin("yathin-write.desktop", "Yathin Write", "Documents, letters and reports. Opens .docx, .doc and .odt",
            "yathin-write"),
    _yathin("yathin-sheets.desktop", "Yathin Sheets", "Spreadsheets. Opens .xlsx, .xls, .csv and .ods",
            "yathin-sheets"),
    _yathin("yathin-slides.desktop", "Yathin Slides", "Presentations. Opens .pptx, .ppt and .odp", "yathin-slides"),
    _yathin("yathin-design.desktop", "Yathin Design (Maker 2.0)",
            "Posts, posters, thumbnails and cards, with templates", "yathin-design",
            shot=SITE + "hub-img/maker.webp"),
]
# Everyday apps: third-party apps under their real names (Flathub / web); our own labels stay generic
EVERYDAY = [
    _app("us.zoom.Zoom", "Zoom", "Video meetings and calls"),
    _app("com.google.Chrome", "Google Chrome", "Google's web browser"),
    _app("com.spotify.Client", "Spotify", "Music and podcasts"),
    _app("com.discordapp.Discord", "Discord", "Chat, talk and hang out with friends"),
    _app("com.slack.Slack", "Slack", "Team chat"),
    _app("org.telegram.desktop", "Telegram", "Fast, secure messaging"),
    _app("org.videolan.VLC", "VLC", "Plays almost any video or music file", kid_safe=True),
    _app("com.obsproject.Studio", "OBS Studio", "Record and stream your screen", kid_safe=True),
    _app("com.visualstudio.code", "Code Editor (Visual Studio Code)", "Code editor with extensions and Git"),
    _app("org.shotcut.Shotcut", "Yathin Video Editor (Shotcut)", "Edit long videos: cut, titles, music, export MP4",
         kid_safe=True),
    _yathin("yathin-web-whatsapp.desktop", "Phone Chats (web)", "Chats from your phone, in a window", "yathin-web-chat",
            kid_safe=False),
    _yathin("yathin-web-teams.desktop", "Work Chat (web)", "Meetings and chat, in a window", "yathin-web-chat",
            kid_safe=False),
    _yathin("yathin-web-meet.desktop", "Video Meetings (web)", "Video meetings, in a window", "yathin-web-video",
            kid_safe=False),
]


def yathin_apps(path="/usr/share/yathinos/app-folders.json", apps_dir="/usr/share/applications"):
    """All Yathin Looops apps (the Yathin Apps folder), read from the launchers themselves."""
    import json
    import os
    try:
        ids = json.load(open(path)).get("apps", [])
    except Exception:
        return []
    out = []
    for d in ids:
        name, summary, icon = d[:-8], "", d[:-8]
        try:
            for ln in open(os.path.join(apps_dir, d), encoding="utf-8"):
                if ln.startswith("Name="):
                    name = ln[5:].strip()
                elif ln.startswith("Comment="):
                    summary = ln[8:].strip()
                elif ln.startswith("Icon="):
                    icon = ln[5:].strip()
        except OSError:
            continue
        out.append(_yathin(d, name, summary, icon))
    return out


GAMING = ["com.valvesoftware.Steam", "net.lutris.Lutris"]
STEAM_NOTE = ("In Steam: Settings \u2192 Compatibility \u2192 Enable Steam Play for all titles, "
              "to run Windows games with Proton.")

# Store categories -> Flathub (main category, optional subcategory). Kids is curated, never from the API.
CATEGORIES = [
    {"key": "games", "name": "Games", "icon": "input-gaming-symbolic", "flathub": ("Game", None)},
    {"key": "productivity", "name": "Productivity", "icon": "x-office-document-symbolic", "flathub": ("Office", None)},
    {"key": "social", "name": "Social", "icon": "user-available-symbolic", "flathub": ("Network", "Chat")},
    {"key": "media", "name": "Music & Video", "icon": "folder-music-symbolic", "flathub": ("AudioVideo", None)},
    {"key": "developer", "name": "Developer", "icon": "utilities-terminal-symbolic", "flathub": ("Development", None)},
    {"key": "kids", "name": "Kids", "icon": "face-smile-big-symbolic", "flathub": None},
]

_BY_ID = {a["id"]: a for a in ESSENTIALS + KIDS + EVERYDAY + YATHIN_OFFICE}


def get(app_id):
    return _BY_ID.get(app_id)


def is_kid_safe(app_id):
    a = _BY_ID.get(app_id)
    return bool(a and a["kid_safe"])


def essentials(kids_mode=False):
    return [a for a in ESSENTIALS if a["kid_safe"] or not kids_mode]


def featured(kids_mode=False):
    return [f for f in FEATURED if not kids_mode or is_kid_safe(f["id"])]


def categories(kids_mode=False):
    return [c for c in CATEGORIES if c["key"] == "kids" or not kids_mode]


def filter_results(hits, kids_mode=False):
    """Search/category hits shown to the user: in Kids Mode only kid-safe curated apps."""
    if not kids_mode:
        return hits
    return [h for h in hits if is_kid_safe(h.get("app_id") or h.get("id"))]


def search_local(query, kids_mode=False):
    """Curated apps whose name/summary/id match (used offline and for apt apps)."""
    q = (query or "").strip().lower()
    if not q:
        return []
    pool = essentials(kids_mode) + [k for k in KIDS if k not in ESSENTIALS]
    out = []
    for a in pool:
        if q in a["name"].lower() or q in a["summary"].lower() or q in a["id"].lower():
            out.append({"app_id": a["id"], "name": a["name"], "summary": a["summary"], "source": a["source"]})
    return out
