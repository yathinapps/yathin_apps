#!/bin/bash
# Headless screenshots for the sign-in work: greeter + lock screen mocks and Settings > Accounts.
# usage: login_shots.sh OUTDIR
set -u
OUT="${1:-shots}"; mkdir -p "$OUT"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
LIB="$HERE/config/includes.chroot/usr/lib/yathinos"
PY="${PYTHON:-/usr/bin/python3}"
export HOME="$(mktemp -d)" XDG_RUNTIME_DIR="$(mktemp -d)" GDK_BACKEND=x11 GSK_RENDERER=cairo LIBGL_ALWAYS_SOFTWARE=1
export NO_AT_BRIDGE=1 GTK_A11Y=none YATHINOS_NO_NETWORK=1 YATHIN_ACCOUNTS_DRYRUN=1
mkdir -p "$HOME/.config/gtk-4.0"
printf '[Settings]\ngtk-font-name=Roboto 11\ngtk-icon-theme-name=Papirus\n' > "$HOME/.config/gtk-4.0/settings.ini"
# a sample kids list so "Other people" shows account types
export YATHIN_KIDS_LIST="$HOME/kids-users"; : > "$YATHIN_KIDS_LIST"
Xvfb :78 -screen 0 1280x800x24 >/dev/null 2>&1 & XV=$!
export DISPLAY=:78; sleep 2
snap() {  # name, seconds, trim, command...
  local name="$1" wait="$2" trim="$3"; shift 3
  "$@" >"$OUT/$name.log" 2>&1 & local pid=$!
  sleep "$wait"
  import -window root "$OUT/$name.png" 2>>"$OUT/$name.log"
  [ "$trim" = 1 ] && convert "$OUT/$name.png" -trim +repage "$OUT/$name.png" 2>/dev/null
  kill $pid 2>/dev/null; wait $pid 2>/dev/null
  echo "shot $name"
}
snap login_greeter 5 0 "$PY" "$HERE/tests/greeter_mock.py" login
snap login_lockscreen 5 0 "$PY" "$HERE/tests/greeter_mock.py" lock
YATHIN_ACCOUNTS_INSTALLED=1 snap login_settings_accounts 7 1 "$PY" "$LIB/yathin_settings.py" --page accounts
YATHIN_ACCOUNTS_INSTALLED=1 YATHIN_ACCOUNTS_DEMO=add snap login_settings_add_person 8 1 "$PY" "$LIB/yathin_settings.py" --page accounts
YATHIN_ACCOUNTS_INSTALLED=1 YATHIN_ACCOUNTS_DEMO=password snap login_settings_password 8 1 "$PY" "$LIB/yathin_settings.py" --page accounts
kill $XV 2>/dev/null
