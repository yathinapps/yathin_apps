"""Kids Mode: hides every app but the kids' apps (and Yathin Settings), and undoes it exactly."""
import os
import sys
import tempfile

T = tempfile.mkdtemp()
SYS = os.path.join(T, "sys")
os.makedirs(SYS)
os.environ.update(YATHINOS_APP_DIRS=SYS, XDG_DATA_HOME=os.path.join(T, "data"),
                  XDG_CONFIG_HOME=os.path.join(T, "config"))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "config", "includes.chroot",
                                "usr", "lib", "yathinos"))
import kids_mode as km  # noqa: E402


def app(name, extra=""):
    with open(os.path.join(SYS, name), "w") as f:
        f.write("[Desktop Entry]\nType=Application\nName=%s\nExec=true\n%s\n[Desktop Action new]\nName=New\n"
                % (name, extra))


for n in ("yathin-blocks.desktop", "yathin-scratch.desktop", "yathin-destin.desktop", "yathin-settings.desktop",
          "org.gnome.Nautilus.desktop", "yathin-dev.desktop", "com.github.maoschanz.drawing.desktop",
          "tuxpaint.desktop"):
    app(n)
app("hidden.desktop", "NoDisplay=true")
app("kde-only.desktop", "OnlyShowIn=KDE;")

ud = km.user_dir()
os.makedirs(ud)
with open(os.path.join(ud, "org.gnome.Nautilus.desktop"), "w") as f:   # the person's own override
    f.write("[Desktop Entry]\nType=Application\nName=My Files\nExec=nautilus\n")

assert km.kids_apps() == ["yathin-blocks.desktop", "yathin-scratch.desktop",
                          "com.github.maoschanz.drawing.desktop", "yathin-destin.desktop"], km.kids_apps()
assert not km.is_on()
km.set_mode(True)
assert km.is_on()
hidden = sorted(f for f in os.listdir(ud) if km.is_ours(os.path.join(ud, f)))
assert hidden == ["tuxpaint.desktop", "yathin-dev.desktop"], hidden
txt = open(os.path.join(ud, "yathin-dev.desktop")).read()
head = txt.split("[Desktop Action")[0]
assert "NoDisplay=true" in head and km.MARK in head, txt
assert "Name=yathin-dev.desktop" in txt and "[Desktop Action new]" in txt
assert "My Files" in open(os.path.join(ud, "org.gnome.Nautilus.desktop")).read()   # left alone
km.set_mode(True)                                                                   # twice is fine
km.set_mode(False)
assert not km.is_on()
assert sorted(os.listdir(ud)) == ["org.gnome.Nautilus.desktop"], os.listdir(ud)
print("kids mode tests passed")
