#!/bin/bash
# End-to-end test of the Yathin OS update channel. Run as root in a throwaway Debian 12 container
# (it rewrites /usr/lib/os-release and installs packages). Needs: the signing key in gpg, apt-utils,
# dpkg-dev, python3, gnupg, curl.
#   1. build yathinos-core/-extras, make a signed flat repo, serve it on http://127.0.0.1:8099/
#   2. apt update (signature checked with the committed public key) + install yathinos-core
#   3. bump the version (and add a file), rebuild the repo, press "Update" (system-update apply)
#      and check apt upgraded yathinos-core and the new file is there
#   usage: test-repo.sh YATHINOS_DIR
set -euo pipefail
Y="$(cd "$1" && pwd)"
W=$(mktemp -d); chmod 755 "$W"
KEYRING="$Y/config/includes.chroot/usr/share/keyrings/yathinos-updates.gpg"
pass() { echo "PASS: $*"; }
fail() { echo "FAIL: $*"; exit 1; }
t() { if eval "$2"; then pass "$1"; else fail "$1"; fi; }   # t "what" 'test'

# a Yathin OS identity, as on a real install, so the postinst branding/diversion path runs
cp /usr/lib/os-release "$W/os-release.orig"
cat > /usr/lib/os-release <<'OSR'
PRETTY_NAME="Yathin OS 0.0.1"
NAME="Yathin OS"
VERSION_ID="0.0.1"
VERSION="0.0.1 (bookworm)"
VERSION_CODENAME=bookworm
ID=yathinos
ID_LIKE=debian
OSR

# ---- 1. build + repo ----
mapfile -t D1 < <(bash "$Y/pkg/build-core-deb.sh" "$Y" "$W/out1")
V1=$(dpkg-deb -f "${D1[0]}" Version)
bash "$Y/pkg/make-repo.sh" "$W/repo" "${D1[@]}" >/dev/null
gpgv --keyring "$KEYRING" "$W/repo/InRelease" 2>/dev/null && pass "InRelease is signed by the committed public key" \
  || fail "InRelease signature does not match yathinos-updates.gpg"
( cd "$W/repo" && exec python3 -m http.server 8099 --bind 127.0.0.1 >/dev/null 2>&1 ) &
SRV=$!; trap 'kill $SRV 2>/dev/null || true' EXIT
sleep 1
install -D -m644 "$KEYRING" /usr/share/keyrings/yathinos-test.gpg
cat > /etc/apt/sources.list.d/yathinos-test.sources <<SRC
Types: deb
URIs: http://127.0.0.1:8099/
Suites: ./
Signed-By: /usr/share/keyrings/yathinos-test.gpg
SRC

# ---- 2. apt update + install ----
apt-get update -q 2>&1 | tee "$W/upd1" | grep -E '127.0.0.1|^E:|^W:' || true
grep -q '^E:' "$W/upd1" && fail "apt update against the local repo"
t "apt sees yathinos-core $V1" '[ "$(apt-cache policy yathinos-core | sed -n '\''s/^ *Candidate: *//p'\'')" = "$V1" ]'
DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends yathinos-core >"$W/inst1" 2>&1 \
  || { tail -30 "$W/inst1"; fail "install yathinos-core"; }
grep 'yathinos-core:' "$W/inst1" || true
t "yathinos-core $V1 installed" '[ "$(dpkg-query -W -f='\''${Version}'\'' yathinos-core)" = "$V1" ]'
t "dpkg owns /usr/lib/yathinos/yathin_settings.py" 'dpkg-query -L yathinos-core | grep -qx /usr/lib/yathinos/yathin_settings.py'
t "system-update is executable" '[ -x /usr/lib/yathinos/system-update ]'
t "os-release diverted from base-files" 'dpkg-divert --listpackage /usr/lib/os-release | grep -qx yathinos-core'
BASE=$(sed -n 's/^BASE=//p' /usr/share/yathinos/core-version)
t "os-release says Yathin OS $BASE" 'grep -qx "PRETTY_NAME=\"Yathin OS $BASE\"" /usr/lib/os-release'
# the real channel file is a conffile pointing at GitHub; aim it at the local repo (a local edit that the
# upgrade must keep without asking: --force-confold) and drop the test file
sed -i 's#^URIs: .*#URIs: http://127.0.0.1:8099/#' /etc/apt/sources.list.d/yathinos.sources
rm -f /etc/apt/sources.list.d/yathinos-test.sources
/usr/lib/yathinos/system-update check | tee "$W/check1"
t "system-update check" 'grep -q '\''^UPGRADABLE='\'' "$W/check1"'

# ---- 3. bump: new version with a new file, then Update ----
cp -a "$Y" "$W/y2"; rm -rf "$W/y2/.git"
echo "bump test" > "$W/y2/config/includes.chroot/usr/share/yathinos/bump-test.txt"
V2="${V1}1"
mapfile -t D2 < <(YATHIN_CORE_VERSION="$V2" bash "$W/y2/pkg/build-core-deb.sh" "$W/y2" "$W/out2")
bash "$Y/pkg/make-repo.sh" "$W/repo" "${D2[@]}" >/dev/null
/usr/lib/yathinos/system-update apply | tee "$W/apply" | grep -vE '^(Get|Hit|Ign|Reading|Building|Preparing|Unpacking|Setting|Selecting|Processing)' || true
[ "$(dpkg-query -W -f='${Version}' yathinos-core)" = "$V2" ] && pass "apt upgraded yathinos-core $V1 -> $V2" \
  || fail "yathinos-core not upgraded"
t "new file from the update is installed" '[ -f /usr/share/yathinos/bump-test.txt ]'
t "Update message shown" 'grep -q "^Yathin OS updated to $BASE. Restart apps to see changes.$" "$W/apply"'
t "system-update apply RESULT=ok" 'grep -q '\''^RESULT=ok'\'' "$W/apply"'
t "locally edited conffile kept, no prompt" 'grep -q '\''127.0.0.1:8099'\'' /etc/apt/sources.list.d/yathinos.sources'
t "nothing left to update" '/usr/lib/yathinos/system-update check | grep -q '\''^UPGRADABLE=0'\'''

# ---- restore ----
sed -i 's#^URIs: .*#URIs: https://github.com/yathinapps/yathin_apps/releases/download/yathinos-apt/#' /etc/apt/sources.list.d/yathinos.sources
echo "ALL TESTS PASSED"
