#!/bin/bash
# Headless screenshots of the Yathin OS apps (Xvfb + GTK4). usage: shots.sh OUTDIR
# Runs in the sandbox and in the Actions "apps" job (debian:bookworm container).
set -u
OUT="${1:-shots}"; mkdir -p "$OUT"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
LIB="$HERE/config/includes.chroot/usr/lib/yathinos"
PY="${PYTHON:-/usr/bin/python3}"
export HOME="$(mktemp -d)" XDG_RUNTIME_DIR="$(mktemp -d)" GDK_BACKEND=x11 GSK_RENDERER=cairo LIBGL_ALWAYS_SOFTWARE=1 NO_AT_BRIDGE=1
export GTK_A11Y=none YATHINOS_NO_NETWORK=1      # never post feedback from tests
# small copies of the bundled wallpapers for the Personalize page
export YATHINOS_WALLPAPER_DIR="$HOME/walls"
"$PY" "$HERE/art/gen_art.py" "$YATHINOS_WALLPAPER_DIR" --walls-only >/dev/null 2>&1 || echo "WARN: gen_art failed"
mkdir -p "$HOME/.config/gtk-4.0" "$HOME/.local/share/icons"
cp -r "$HERE/config/includes.chroot/usr/share/icons/hicolor" "$HOME/.local/share/icons/"
cp "$HERE/config/includes.chroot/etc/skel/.config/gtk-4.0/gtk.css" "$HOME/.config/gtk-4.0/" 2>/dev/null || true
printf '[Settings]\ngtk-font-name=Roboto 11\ngtk-icon-theme-name=Papirus\n' > "$HOME/.config/gtk-4.0/settings.ini"
PATH="$HOME/bin:$PATH"; mkdir -p "$HOME/bin"
for n in yathin-magic-cursor yathin-face-cursor yathin-ai yathin-scam-guard yathin-destin; do printf '#!/bin/sh\nexit 0\n' > "$HOME/bin/$n"; chmod +x "$HOME/bin/$n"; done

Xvfb :77 -screen 0 1280x860x24 >/dev/null 2>&1 & XV=$!
export DISPLAY=:77; sleep 2
snap() {  # name, seconds, command...
  local name="$1" wait="$2"; shift 2
  "$@" >"$OUT/$name.log" 2>&1 & local pid=$!
  sleep "$wait"
  import -window root "$OUT/$name.png" 2>>"$OUT/$name.log" || xwd -root -silent | convert xwd:- "$OUT/$name.png"
  [ "${TRIM:-1}" = 1 ] && convert "$OUT/$name.png" -trim +repage "$OUT/$name.png" 2>/dev/null
  kill $pid 2>/dev/null; wait $pid 2>/dev/null
  echo "shot $name"
}
snap 01_settings_personalize 7 "$PY" "$LIB/yathin_settings.py" --page personalize
snap 01b_settings_shield 6 "$PY" "$LIB/yathin_settings.py" --page shield
snap 01c_settings_feedback 6 "$PY" "$LIB/yathin_settings.py" --page feedback
snap 02_settings_magic 6 "$PY" "$LIB/yathin_settings.py" --page magic
snap 02b_settings_face 6 "$PY" "$LIB/yathin_settings.py" --page face
snap 02c_settings_about 6 "$PY" "$LIB/yathin_settings.py" --page about
snap 02d_settings_ai 6 "$PY" "$LIB/yathin_settings.py" --page ai
snap 10_yathin_ai 6 "$PY" "$LIB/yathin_ai.py"
snap 05a_tour_ai 6 "$PY" "$LIB/yathin_welcome.py" --tour 0
snap 05b_tour_shield 6 "$PY" "$LIB/yathin_welcome.py" --tour 1
snap 05c_tour_account 6 "$PY" "$LIB/yathin_welcome.py" --tour last
snap 06_welcome 6 "$PY" "$LIB/yathin_welcome.py" --grid
snap 09_account_editor 6 "$PY" "$LIB/yathin_settings.py" --page account
if [ -f "$HERE/tests/sample_screen.png" ]; then
  TRIM=0 snap 07_magic_overlay 6 "$PY" "$LIB/magic_cursor.py" --image "$HERE/tests/sample_screen.png" --select 420,250,860,520
  snap 08_magic_card 7 "$PY" "$LIB/magic_cursor.py" --image "$HERE/tests/sample_crop.png" --card-only \
     --answer "$(cat "$HERE/tests/sample_answer.md" 2>/dev/null || echo '**Demo answer**')"
fi
kill $XV 2>/dev/null
ls -la "$OUT"
