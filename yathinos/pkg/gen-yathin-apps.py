#!/usr/bin/env python3
"""Generates the Yathin Apps and Yathin Office launchers (and their icons) in config/includes.chroot.

  python3 yathinos/pkg/gen-yathin-apps.py          (from the repo root; re-run after adding an app)

Yathin Apps: every user-facing web app folder in this repo opens in app mode through yathin-webapp from
https://yathinlooops.pages.dev/<folder>/ (one launcher each: yathin-app-<name>.desktop, "Yathin Apps" folder).
Yathin Office: Write / Sheets / Slides (LibreOffice modules, install on click through yathin-get) and Design
(the repo's maker/ app, Maker 2.0). Our own labels never use other companies' trademarks.
"""
import json
import os
import sys

from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
INC = os.path.join(ROOT, "yathinos", "config", "includes.chroot")
APPS_DIR = os.path.join(INC, "usr", "share", "applications")
ICON_DIR = os.path.join(INC, "usr", "share", "icons", "hicolor", "128x128", "apps")
SITE = "https://yathinlooops.pages.dev/"

# folder, launcher name, short comment, categories, icon file in the folder (first that exists)
APPS = [
    ("", "Yathin Looops Hub", "All Yathin Looops apps in one place", "Network;WebBrowser;", None),
    ("fridgechef", "Fridge Chef", "Recipes from what's in your fridge", "Education;Utility;",
     ["icon-512.png", "fridgechef_icon.png"]),
    ("plantdoc", "Plant Doc", "Find out what's wrong with a plant from a photo", "Education;Science;",
     ["icon-512.png", "plantdoc_icon.png"]),
    ("studybuddy", "Study Buddy", "Learn anything, or hear a story", "Education;",
     ["icon-512.png", "studybuddy_icon.png"]),
    ("textlift", "TextLift", "Pull the text out of any video", "Utility;", ["textlift_icon.png", "icon-180.png"]),
    ("screenread", "Screen Read", "Grab text from any screenshot", "Utility;", ["screenread_icon_sq.png"]),
    ("snapkit", "Snap Kit", "8 free photo tools in one app", "Graphics;", ["snapkit_icon.png", "icon-180.png"]),
    ("tripready", "Trip Ready", "Free travel guide for any place", "Utility;", ["icon-512.png", "tripready_icon.png"]),
    ("whattowear", "What to Wear", "Outfit ideas for today's weather", "Utility;",
     ["icon-512.png", "whattowear_icon_sq.png"]),
    ("pettranslator", "Pet Translator", "Read dog and cat body language", "Education;",
     ["pettranslator_icon.png", "icon-180.png"]),
    ("quizlooop", "QuizLooop", "Quizzes on any topic", "Education;Game;", ["icon.png"]),
    ("shopncode", "Shop N' Code", "Build a website with AI", "Development;", ["icon-512.png", "shopncode_icon.png"]),
    ("brickbuilder", "Brick Builder", "Build with bricks in 3D", "Game;", ["brickbuilder_icon.png"]),
    ("finko", "Finko", "Your virtual robot pet", "Game;", ["finko_icon.png"]),
    ("dinorun", "Dino Run", "Jump over the cactus", "Game;", ["dinorun_icon.png"]),
    ("classview", "ClassView", "Classroom screen monitor", "Education;", ["classview_icon.png"]),
    ("yathinai", "Yathin AI Studio", "Voice and robot studio with Yathin AI", "Utility;",
     ["yathinai_icon.png", "icon-180.png"]),
    ("yathinai-next", "Yathin AI Web", "Chat, code and create with Yathin AI in the browser", "Utility;",
     ["yathinai_icon_new.png", "yathinai_icon.png", "icon-180.png"]),
]
# already in Yathin OS as their own launchers (kept, listed in the Yathin Apps folder instead of duplicated)
EXISTING = ["yathin-destin.desktop", "yathin-game-center.desktop"]
SKIPPED = ["promo", "videos", "hub-img", "android", "*-windows", "os (the Yathin OS web page)",
           "browser (Cue Prism's source)", "yathinos (this OS)", "magiccursor (Windows app page; Yathin OS has it built in)",
           "store (Microsoft Store packaging scripts, no web app)"]

OFFICE = [
    # id, name, generic, comment, mime types, StartupWMClass, icon letter, colour
    ("yathin-write", "Yathin Write", "Documents", "Write documents, letters and reports",
     "application/vnd.openxmlformats-officedocument.wordprocessingml.document;application/msword;"
     "application/vnd.oasis.opendocument.text;application/rtf;text/rtf;", "libreoffice-writer", "W", "#3f6fd8"),
    ("yathin-sheets", "Yathin Sheets", "Spreadsheets", "Tables, budgets and charts",
     "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;application/vnd.ms-excel;"
     "application/vnd.oasis.opendocument.spreadsheet;text/csv;", "libreoffice-calc", "S", "#1f9d55"),
    ("yathin-slides", "Yathin Slides", "Presentations", "Slide shows and presentations",
     "application/vnd.openxmlformats-officedocument.presentationml.presentation;application/vnd.ms-powerpoint;"
     "application/vnd.oasis.opendocument.presentation;", "libreoffice-impress", "P", "#e0702a"),
]


def icon_from(folder, names, out):
    for n in names or []:
        p = os.path.join(ROOT, folder, n)
        if os.path.isfile(p):
            im = Image.open(p).convert("RGBA")
            side = min(im.size)
            im = im.crop(((im.width - side) // 2, (im.height - side) // 2,
                          (im.width - side) // 2 + side, (im.height - side) // 2 + side))
            im.resize((128, 128), Image.LANCZOS).save(out, optimize=True)
            return True
    return False


def letter_icon(letter, colour, out):
    """A simple Yathin-style rounded tile with a letter (our own art, no third-party logos)."""
    from PIL import ImageDraw, ImageFont
    s = 512
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((24, 24, s - 24, s - 24), radius=120, fill=colour)
    d.rounded_rectangle((120, 96, s - 120, s - 96), radius=28, fill=(255, 255, 255, 235))
    font = None
    for f in ("/usr/share/fonts/truetype/roboto/unhinted/RobotoTTF/Roboto-Bold.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"):
        if os.path.exists(f):
            font = ImageFont.truetype(f, 210)
            break
    font = font or ImageFont.load_default()
    bb = d.textbbox((0, 0), letter, font=font)
    d.text(((s - (bb[2] - bb[0])) / 2 - bb[0], (s - (bb[3] - bb[1])) / 2 - bb[1]), letter, font=font, fill=colour)
    im.resize((128, 128), Image.LANCZOS).save(out, optimize=True)


def slug(folder):
    return folder or "hub"


def write(path, text):
    with open(path, "w") as f:
        f.write(text)


def main():
    os.makedirs(ICON_DIR, exist_ok=True)
    made = []
    for folder, name, comment, cats, icons in APPS:
        sid = slug(folder)
        icon = "yathin-app-" + sid
        out = os.path.join(ICON_DIR, icon + ".png")
        if not icon_from(folder, icons, out):
            if folder == "":
                icon = "yathin-os"
            else:
                letter_icon(name[0], "#6750a4", out)
        url = SITE + (folder + "/" if folder else "")
        write(os.path.join(APPS_DIR, "yathin-app-%s.desktop" % sid),
              "[Desktop Entry]\nType=Application\nName=%s\nComment=%s\nExec=/usr/bin/yathin-webapp %s\n"
              "Icon=%s\nTerminal=false\nCategories=%sX-Yathin-Apps;\nKeywords=Yathin;Looops;%s;\n"
              % (name, comment, url, icon, cats, name.replace(" ", "")))
        made.append("yathin-app-%s.desktop" % sid)
    # Yathin Office
    office = []
    for oid, name, generic, comment, mime, wm, letter, colour in OFFICE:
        letter_icon(letter, colour, os.path.join(ICON_DIR, oid + ".png"))
        write(os.path.join(APPS_DIR, oid + ".desktop"),
              "[Desktop Entry]\nType=Application\nName=%s\nGenericName=%s\nComment=%s (installed the first time "
              "you open it)\nExec=/usr/bin/yathin-get %s -- %%U\nIcon=%s\nTerminal=false\nStartupNotify=true\n"
              "StartupWMClass=%s\nCategories=Office;X-Yathin-Office;\nMimeType=%s\n"
              % (name, generic, comment, oid, oid, wm, mime))
        office.append(oid + ".desktop")
    icon_from("maker", ["icon-512.png", "maker_icon.png"], os.path.join(ICON_DIR, "yathin-design.png"))
    write(os.path.join(APPS_DIR, "yathin-design.desktop"),
          "[Desktop Entry]\nType=Application\nName=Yathin Design\nGenericName=Design\nComment=Posts, posters, "
          "thumbnails and cards (Maker 2.0)\nExec=/usr/bin/yathin-webapp %smaker/\nIcon=yathin-design\n"
          "Terminal=false\nCategories=Graphics;Office;X-Yathin-Office;\nKeywords=Design;Poster;Maker;\n" % SITE)
    office.append("yathin-design.desktop")
    # app-grid folders (read by hook 0140 into dconf)
    folders = {"apps": made + EXISTING, "office": office}
    with open(os.path.join(INC, "usr", "share", "yathinos", "app-folders.json"), "w") as f:
        json.dump(folders, f, indent=1)
    # LibreOffice's own launchers stay out of the grid (ours open the same modules), once installed
    lo = os.path.join(INC, "usr", "local", "share", "applications")
    os.makedirs(lo, exist_ok=True)
    for m in ("writer", "calc", "impress", "startcenter", "draw", "math", "base", "xsltfilter"):
        write(os.path.join(lo, "libreoffice-%s.desktop" % m),
              "[Desktop Entry]\nType=Application\nName=LibreOffice %s\nExec=libreoffice %s%%U\n"
              "NoDisplay=true\n" % (m.capitalize(), "--%s " % m if m not in ("startcenter", "xsltfilter") else ""))
    print("Yathin Apps: %d launchers; Yathin Office: %s" % (len(made), ", ".join(office)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
