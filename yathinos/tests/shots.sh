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
export WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS=1   # WebKit inside the CI container (tests only)
export YATHINOS_BLOCKS_DIR="$HERE/config/includes.chroot/usr/share/yathinos/blocks"
export YATHINOS_APP_DIRS="$HERE/config/includes.chroot/usr/share/applications"   # Kids Mode app list
# small copies of the bundled wallpapers (static PNGs, as the build makes them)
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
snap 00_settings_wifi 7 "$PY" "$LIB/yathin_settings.py" --page wifi
snap 00b_wifi_popup 6 "$PY" "$LIB/yathin_wifi.py"
snap 01_settings_personalize 7 "$PY" "$LIB/yathin_settings.py" --page personalize
snap 01a_settings_easy 7 "$PY" "$LIB/yathin_settings.py" --page easy
snap 01b_settings_shield 6 "$PY" "$LIB/yathin_settings.py" --page shield
snap 01c_settings_feedback 6 "$PY" "$LIB/yathin_settings.py" --page feedback
snap 02_settings_magic 6 "$PY" "$LIB/yathin_settings.py" --page magic
snap 02b_settings_face 6 "$PY" "$LIB/yathin_settings.py" --page face
snap 02c_settings_about 6 "$PY" "$LIB/yathin_settings.py" --page about
snap 02e_usage_count_dialog 6 "$PY" "$LIB/usage_count.py" --ask   # killed before any answer: sends nothing
snap 02d_settings_ai 6 "$PY" "$LIB/yathin_settings.py" --page ai
snap 10_yathin_ai 6 "$PY" "$LIB/yathin_ai.py"
snap 12_yathin_dev 7 "$PY" "$LIB/yathin_dev.py"
snap 13_yathin_blocks 12 "$PY" "$LIB/yathin_blocks.py" --demo
snap 13b_yathin_blocks_python 9 "$PY" "$LIB/yathin_blocks.py" --python
snap 14_settings_kids 6 "$PY" "$LIB/yathin_settings.py" --page kids
snap 15_settings_startup 6 "$PY" "$LIB/yathin_settings.py" --page startup
snap 05w_tour_internet 6 "$PY" "$LIB/yathin_welcome.py" --tour 0
snap 05a_tour_ai 6 "$PY" "$LIB/yathin_welcome.py" --tour 1
snap 05b_tour_shield 6 "$PY" "$LIB/yathin_welcome.py" --tour 2
snap 05c_tour_account 6 "$PY" "$LIB/yathin_welcome.py" --tour last
snap 06_welcome 6 "$PY" "$LIB/yathin_welcome.py" --grid
snap 09_account_editor 6 "$PY" "$LIB/yathin_settings.py" --page account
# live wallpaper: 3 frames of one animated design + CPU use over 20 s (agent and Xvfb)
LW="$OUT/live_wallpaper.log"
"$PY" "$LIB/live_wallpaper.py" --design aurora --dark --force --measure 20 >"$LW" 2>&1 & LWP=$!
XV0=$(awk '{print $14+$15}' /proc/$XV/stat)
for i in 1 2 3; do
  sleep 4
  import -window root "$OUT/11_live_aurora_frame$i.png" 2>>"$LW" || xwd -root -silent | convert xwd:- "$OUT/11_live_aurora_frame$i.png"
  echo "shot 11_live_aurora_frame$i"
done
sleep 9
XV1=$(awk '{print $14+$15}' /proc/$XV/stat)
wait $LWP 2>/dev/null || kill $LWP 2>/dev/null
echo "Xvfb (X server: upload + scaling) CPU over the same ~21 s: $(( (XV1 - XV0) ))0 ms" >> "$LW"
cat "$LW"
"$PY" "$LIB/live_wallpaper.py" --design ocean --light --force --measure 12 >>"$LW" 2>&1 & LWP=$!
sleep 6; import -window root "$OUT/11_live_ocean_light.png" 2>/dev/null; echo "shot 11_live_ocean_light"
sleep 7; kill $LWP 2>/dev/null; wait $LWP 2>/dev/null
cat "$LW"

if [ -f "$HERE/tests/sample_screen.png" ]; then
  TRIM=0 snap 07_magic_overlay 6 "$PY" "$LIB/magic_cursor.py" --image "$HERE/tests/sample_screen.png" --select 420,250,860,520
  snap 08_magic_card 7 "$PY" "$LIB/magic_cursor.py" --image "$HERE/tests/sample_crop.png" --card-only \
     --answer "$(cat "$HERE/tests/sample_answer.md" 2>/dev/null || echo '**Demo answer**')"
fi
kill $XV 2>/dev/null
ls -la "$OUT"
