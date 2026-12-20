#!/bin/bash
# Headless screenshots of Cue Store (mocked Flathub data, no network) and the yathin-open-foreign dialogs.
# usage: shots_cuestore.sh OUTDIR
set -u
OUT="${1:-shots}"; mkdir -p "$OUT"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
LIB="$HERE/config/includes.chroot/usr/lib/yathinos"
PY="${PYTHON:-/usr/bin/python3}"
export HOME="$(mktemp -d)" XDG_RUNTIME_DIR="$(mktemp -d)" GDK_BACKEND=x11 GSK_RENDERER=cairo LIBGL_ALWAYS_SOFTWARE=1 NO_AT_BRIDGE=1
export GTK_A11Y=none YATHINOS_NO_NETWORK=1 YATHINOS_CUESTORE_MOCK="$HERE/tests/cuestore_mock"
export YATHINOS_CUESTORE_FAKE_INSTALLED="org.videolan.VLC,com.spotify.Client,org.gimp.GIMP"
export YATHINOS_COMMUNITY_URL="file://$HERE/tests/cuestore_mock/community.json"
mkdir -p "$HOME/.config/gtk-4.0" "$HOME/.local/share/icons"
cp -r "$HERE/config/includes.chroot/usr/share/icons/hicolor" "$HOME/.local/share/icons/"
cp "$HERE/config/includes.chroot/etc/skel/.config/gtk-4.0/gtk.css" "$HOME/.config/gtk-4.0/" 2>/dev/null || true
printf '[Settings]\ngtk-font-name=Roboto 11\ngtk-icon-theme-name=Papirus\n' > "$HOME/.config/gtk-4.0/settings.ini"
Xvfb :79 -screen 0 1240x2400x24 >/dev/null 2>&1 & XV=$!
export DISPLAY=:79; sleep 2
snap() {  # name, seconds, command...
  local name="$1" wait="$2"; shift 2
  "$@" >"$OUT/$name.log" 2>&1 & local pid=$!
  sleep "$wait"
  import -window root "$OUT/$name.png" 2>>"$OUT/$name.log"
  convert "$OUT/$name.png" -trim +repage "$OUT/$name.png" 2>/dev/null
  kill $pid 2>/dev/null; wait $pid 2>/dev/null
  echo "shot $name"
}
CS="$LIB/cuestore/cuestore.py"
snap cuestore_01_home 7 "$PY" "$CS" --height 1460
snap cuestore_01b_home_full 7 "$PY" "$CS" --height 2300
snap cuestore_02_search 7 "$PY" "$CS" --search spotify --height 900
snap cuestore_03_details 7 "$PY" "$CS" --details com.spotify.Client --height 1000
snap cuestore_04_category_games 7 "$PY" "$CS" --page category:games --height 800
snap cuestore_05_installed 7 "$PY" "$CS" --page installed --height 640
snap cuestore_06_submit 7 "$PY" "$CS" --page submit --height 1460
snap cuestore_07_details_android 6 "$PY" "$CS" --details waydroid --height 640
YATHINOS_KIDS=1 snap cuestore_08_kids_home 7 "$PY" "$CS" --height 1300
F="$LIB/open_foreign.py"; D="$(mktemp -d)"; touch "$D/Setup.exe" "$D/Spotify-1.2.3.dmg" "$D/Tool.pkg" "$D/FridgeChef.apk" "$D/game-release.aab"
YATHINOS_FAKE_BOTTLES=1 snap foreign_01_exe_bottles 5 "$PY" "$F" "$D/Setup.exe" --dry
snap foreign_02_apk_no_android 5 "$PY" "$F" "$D/FridgeChef.apk" --dry
YATHINOS_FAKE_WAYDROID=1 snap foreign_03_apk_waydroid 5 "$PY" "$F" "$D/FridgeChef.apk" --dry
YATHINOS_FAKE_JAVA=1 snap foreign_04_aab 5 "$PY" "$F" "$D/game-release.aab" --dry
snap foreign_05_dmg 5 "$PY" "$F" "$D/Spotify-1.2.3.dmg" --dry
kill $XV 2>/dev/null
