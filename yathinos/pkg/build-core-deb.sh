#!/bin/bash
# Builds the Yathin OS packages that carry Yathin's own files, so installed systems get every Yathin change
# through Settings > Update (apt) instead of a new ISO:
#   yathinos-core_<ver>_all.deb    everything in config/includes.chroot (our apps, launchers, icons, polkit,
#                                  systemd units, apt source + signing key ...), minus the few /etc files the
#                                  build hooks rewrite (see HOOK_EDITED below)
#   yathinos-extras_<ver>_all.deb  metapackage: Depends on the Debian packages listed in pkg/extras.list, so an
#                                  update pulls in packages a new version needs
#
#   usage: build-core-deb.sh [YATHINOS_DIR] [OUT_DIR]
#   env:   YATHIN_CORE_VERSION  force the version (tests)
#
# Version: <VERSION from yathinos_common.py>.<UTC time of the git HEAD commit, YYYYMMDDHHMM>, so every push to
# main is newer than the last and the ISO and the apt repo build the same version from the same commit.
# Without git it is <VERSION>.0 (always older than any published build, so the first Update just refreshes it).
set -euo pipefail
Y="$(cd "${1:-$(dirname "$0")/..}" && pwd)"
OUT="$(mkdir -p "${2:-$Y/pkg/out}" && cd "${2:-$Y/pkg/out}" && pwd)"
INC="$Y/config/includes.chroot"
[ -d "$INC/usr/lib/yathinos" ] || { echo "build-core-deb: $INC is not a Yathin OS includes tree" >&2; exit 1; }

BASE=$(sed -n 's/^VERSION *= *"\([0-9][0-9.]*\)".*/\1/p' "$INC/usr/lib/yathinos/yathinos_common.py" | head -n 1)
[ -n "$BASE" ] || { echo "build-core-deb: VERSION not found in yathinos_common.py" >&2; exit 1; }
if [ -n "${YATHIN_CORE_VERSION:-}" ]; then
  VER="$YATHIN_CORE_VERSION"
else
  STAMP=$(TZ=UTC git -C "$Y" log -1 --format=%cd --date=format-local:%Y%m%d%H%M HEAD 2>/dev/null || true)
  VER="$BASE.${STAMP:-0}"
fi
case "$VER" in *[!0-9.]*|.*|*.) echo "build-core-deb: bad version '$VER'" >&2; exit 1;; esac

# /etc files that build hooks edit after copying (default browser, Cue Store dock entry, file types).
# Shipping them would undo those edits on every update, so they stay unowned and keep their build-time state.
# Change dconf defaults in a NEW file under /etc/dconf/db/local.d/ (postinst runs dconf update).
HOOK_EDITED="etc/xdg/mimeapps.list etc/xdg/gnome-mimeapps.list etc/dconf/db/local.d/00-yathinos"
# Paths a Debian package also ships (the apt workflow's clash check): they come with the ISO and stay unowned.
# etc/dconf/profile/user is in debian-edu-config.
DEBIAN_OWNED="etc/dconf/profile/user"
# Only for building the ISO (the live USB's slim xz initrds; also kept out of filesystem.squashfs by
# config/rootfs/excludes): an installed system must never get them, its initrds stay complete.
BUILD_ONLY="etc/yathinos/live-initrd etc/initramfs-tools/conf.d/zz-yathin-live.conf etc/initramfs-tools/hooks/zz-yathin-live-slim"

TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
R="$TMP/core"; mkdir -p "$R/DEBIAN"
# only what git tracks (no generated art, downloads or editor leftovers)
if git -C "$Y" rev-parse --is-inside-work-tree >/dev/null 2>&1 && \
   [ -n "$(git -C "$INC" ls-files . 2>/dev/null | head -n 1)" ]; then
  ( cd "$INC" && git ls-files -z . ) > "$TMP/list"
else
  ( cd "$INC" && find . -type f -o -type l | sed 's#^\./##' | tr '\n' '\0' ) > "$TMP/list"
fi
tar -C "$INC" --null -T "$TMP/list" -cf - | tar -C "$R" -xf -
for f in $HOOK_EDITED $DEBIAN_OWNED $BUILD_ONLY; do rm -f "$R/$f"; done
rm -rf "$R/usr/share/yathinos/debs" "$R/usr/share/yathinos/debs-extra" "$R/usr/share/yathinos/debs-core"

# modes: dirs 755, scripts (shebang or git +x) 755, everything else 644
find "$R" -path "$R/DEBIAN" -prune -o -type d -exec chmod 755 {} +
find "$R" -path "$R/DEBIAN" -prune -o -type f -print0 | while IFS= read -r -d '' f; do
  if [ -x "$f" ] || [ "$(head -c 2 "$f" | tr -d '\000')" = "#!" ]; then chmod 755 "$f"; else chmod 644 "$f"; fi
done
# a few non-script files that must not be executable even if they start with #!
find "$R/usr/share/applications" "$R/etc/xdg/autostart" -name '*.desktop' -exec chmod 644 {} + 2>/dev/null || true

# version stamp the Update helper reads ("Yathin OS updated to X")
mkdir -p "$R/usr/share/yathinos"
printf 'VERSION=%s\nBASE=%s\n' "$VER" "$BASE" > "$R/usr/share/yathinos/core-version"
chmod 644 "$R/usr/share/yathinos/core-version"

# everything under /etc is a conffile (Update keeps local edits: --force-confdef --force-confold)
( cd "$R" && find etc -type f 2>/dev/null | sort | sed 's#^#/#' ) > "$R/DEBIAN/conffiles"
[ -s "$R/DEBIAN/conffiles" ] || rm -f "$R/DEBIAN/conffiles"

SIZE=$(du -sk --exclude=DEBIAN "$R" | cut -f1)
cat > "$R/DEBIAN/control" <<CTL
Package: yathinos-core
Version: $VER
Architecture: all
Maintainer: Yathin Looops <praveenmarketing26@gmail.com>
Installed-Size: $SIZE
Depends: python3, python3-gi
Recommends: yathinos-extras
Section: misc
Priority: optional
Homepage: https://yathinlooops.pages.dev/
Description: Yathin OS apps, settings and branding
 Yathin's own files for Yathin OS $BASE: Yathin Settings, Welcome, Yathin AI, Magic Cursor, Face Cursor,
 Cue Store, Wi-Fi, Yathin Dev and Blocks, launchers, icons, polkit actions, systemd units, the login and
 lock screen branding and the Yathin OS update channel (apt source and signing key).
 Updated only when you press Update in Yathin Settings.
CTL
install -m 755 "$Y/pkg/debian/postinst" "$R/DEBIAN/postinst"
install -m 755 "$Y/pkg/debian/postrm" "$R/DEBIAN/postrm"
CORE="$OUT/yathinos-core_${VER}_all.deb"
dpkg-deb --root-owner-group -Zxz --build "$R" "$CORE" >/dev/null

# ---- yathinos-extras metapackage ----
E="$TMP/extras"; mkdir -p "$E/DEBIAN" "$E/usr/share/doc/yathinos-extras"
DEPS=$(sed -e 's/#.*//' -e 's/[[:space:]]//g' "$Y/pkg/extras.list" | grep -v '^$' | paste -sd, | sed 's/,/, /g')
printf 'Debian packages that Yathin OS %s needs (pulled in by Settings > Update).\n' "$BASE" \
  > "$E/usr/share/doc/yathinos-extras/README"
cat > "$E/DEBIAN/control" <<CTL
Package: yathinos-extras
Version: $VER
Architecture: all
Maintainer: Yathin Looops <praveenmarketing26@gmail.com>
Depends: $DEPS
Section: metapackages
Priority: optional
Homepage: https://yathinlooops.pages.dev/
Description: Debian packages Yathin OS needs
 Metapackage. A new Yathin OS version adds the Debian packages its features need here, so pressing Update in
 Yathin Settings installs them on laptops set up from an older download.
CTL
EXTRAS="$OUT/yathinos-extras_${VER}_all.deb"
dpkg-deb --root-owner-group -Zxz --build "$E" "$EXTRAS" >/dev/null

echo "$CORE"
echo "$EXTRAS"
