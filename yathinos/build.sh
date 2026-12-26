#!/bin/bash
# Builds the Yathin OS ISO with Debian live-build. Run as root on Debian 12 (bookworm),
# e.g. inside `docker run --privileged debian:bookworm`.
#   usage: build.sh SRC_DIR WORK_DIR OUT_DIR
set -euo pipefail
SRC="$(cd "${1:-$(dirname "$0")}" && pwd)"
WORK="${2:-/work}"
OUT="${3:-$WORK/out}"
VERSION=0.2.9
export DEBIAN_FRONTEND=noninteractive

apt-get update -q
apt-get install -y -q --no-install-recommends live-build debootstrap squashfs-tools xorriso \
  isolinux syslinux-common grub-efi-amd64-bin grub-pc-bin mtools dosfstools \
  python3 python3-pil python3-cairo fonts-roboto ca-certificates curl rsync cpio

rm -rf "$WORK/lb"; mkdir -p "$WORK/lb" "$OUT"
cd "$WORK/lb"
lb config \
  --distribution bookworm \
  --architectures amd64 \
  --binary-images iso-hybrid \
  --archive-areas "main contrib non-free-firmware" \
  --debian-installer none \
  --bootloaders "grub-efi,syslinux" \
  --linux-flavours amd64 \
  --memtest none \
  --apt-recommends true \
  --security true --updates true \
  --mirror-bootstrap http://deb.debian.org/debian/ \
  --mirror-chroot http://deb.debian.org/debian/ \
  --mirror-binary http://deb.debian.org/debian/ \
  --mirror-chroot-security http://security.debian.org/debian-security/ \
  --mirror-binary-security http://security.debian.org/debian-security/ \
  --chroot-squashfs-compression-type xz \
  --iso-application "Yathin OS" \
  --iso-publisher "Yathin Looops - https://yathinlooops.pages.dev/" \
  --iso-volume "YATHINOS_${VERSION//./_}" \
  --bootappend-live "boot=live components quiet splash username=yathin user-fullname=Yathin hostname=yathinos locales=en_US.UTF-8 keyboard-layouts=us"

# our config (package lists, hooks, files, boot menus)
rsync -a "$SRC/config/" config/

# artwork, generated fresh
python3 "$SRC/art/gen_art.py" "$WORK/art"
A="$WORK/art"; I=config/includes.chroot
mkdir -p "$I/usr/share/backgrounds/yathinos" "$I/usr/share/gnome-background-properties"
install -m644 "$A"/live-*.png "$I/usr/share/backgrounds/yathinos/"
# the wallpapers also show up in GNOME Settings > Background
{
  echo '<?xml version="1.0"?>'; echo '<!DOCTYPE wallpapers SYSTEM "gnome-wp-list.dtd">'; echo '<wallpapers>'
  for f in "$A"/live-*-light.png; do
    id=$(basename "$f" -light.png); id=${id#live-}
    echo "  <wallpaper deleted=\"false\"><name>Yathin OS ${id^}</name>"
    echo "    <filename>/usr/share/backgrounds/yathinos/live-$id-light.png</filename>"
    echo "    <filename-dark>/usr/share/backgrounds/yathinos/live-$id-dark.png</filename-dark>"
    echo "    <options>zoom</options><shade_type>solid</shade_type></wallpaper>"
  done
  echo '</wallpapers>'
} > "$I/usr/share/gnome-background-properties/yathinos.xml"
install -D -m644 "$A/gdm-logo.png"       "$I/usr/share/pixmaps/yathin-os-gdm.png"
install -D -m644 "$A/plymouth-logo.png"  "$I/usr/share/plymouth/themes/yathinos/logo.png"
install -D -m644 "$A/plymouth-dot.png"   "$I/usr/share/plymouth/themes/yathinos/dot.png"
install -D -m644 "$A/grub-background.png" "$I/boot/grub/themes/yathinos/background.png"
install -D -m644 "$A/yathin-os.png"      "$I/usr/share/icons/hicolor/256x256/apps/yathin-os.png"
install -D -m644 "$A/yathin-os.png"      "$I/usr/share/pixmaps/yathin-os.png"
mkdir -p "$I/usr/share/yathinos/art"; cp "$A"/calamares-*.png "$I/usr/share/yathinos/art/"
install -D -m644 "$A/grub-live-splash.png" config/bootloaders/grub-pc/splash.png
install -D -m644 "$A/isolinux-splash.png"  config/bootloaders/syslinux_common/splash.png
install -D -m644 "$A/grub-live-splash.png" config/bootloaders/syslinux_common/splash800x600.png

# Cue Prism (Yathin Looops' own browser): bundle the .deb from its GitHub release when it exists.
# The chroot hook installs it and makes it the default; without it Chromium stays the default.
mkdir -p "$I/usr/share/yathinos/debs-extra"
# Takes the newest cue-prism-v* release that has an amd64 .deb (by version number, not by date).
# 0.2.7 shipped without Prism (Firefox ESR became the browser): the anonymous API call was rate-limited on the
# shared runner. Now: the API with the workflow's token (GH_TOKEN), then the releases Atom feed (no API limit).
CP_API="https://api.github.com/repos/yathinapps/yathin_apps/releases?per_page=100"
CP_AUTH=(); [ -n "${GH_TOKEN:-}" ] && CP_AUTH=(-H "Authorization: Bearer $GH_TOKEN")
CP_URL=$(curl -fsSL --retry 3 "${CP_AUTH[@]}" "$CP_API" 2>/dev/null | python3 -c '
import json, re, sys
try:
    best = None
    for r in json.load(sys.stdin):
        m = re.match(r"cue-prism-v(\d+(?:\.\d+)*)$", r.get("tag_name", ""))
        if not m or r.get("draft") or r.get("prerelease"):
            continue
        ver = tuple(int(x) for x in m.group(1).split("."))
        for a in r.get("assets", []):
            if re.match(r"cue-prism_.*_amd64\.deb$", a["name"]) and (best is None or ver > best[0]):
                best = (ver, a["browser_download_url"])
    if best:
        print(best[1])
except Exception:
    pass' || true)
if [ -z "$CP_URL" ]; then
  CP_VER=$(curl -fsSL --retry 3 https://github.com/yathinapps/yathin_apps/releases.atom 2>/dev/null \
    | grep -oE 'releases/tag/cue-prism-v[0-9]+(\.[0-9]+)*' | sed 's#.*cue-prism-v##' | sort -uV | tail -1 || true)
  [ -n "$CP_VER" ] && CP_URL="https://github.com/yathinapps/yathin_apps/releases/download/cue-prism-v$CP_VER/cue-prism_${CP_VER}_amd64.deb"
  echo "Cue Prism: API gave nothing; releases feed says ${CP_VER:-none}"
fi
if [ -n "$CP_URL" ] && curl -fsSL --retry 3 "$CP_URL" -o "$I/usr/share/yathinos/debs-extra/$(basename "$CP_URL")"; then
  echo "Cue Prism: bundled $(basename "$CP_URL")" | tee "$OUT/prism.txt"
else
  echo "Cue Prism: no cue-prism-v* release with an amd64 .deb found, Firefox ESR will be the browser" | tee "$OUT/prism.txt"
fi

# Yathin Shield: free malware/phishing hosts blocklist (StevenBlack, MIT), used offline; off by default
mkdir -p "$I/usr/share/yathinos/shield"
if curl -fsSL --retry 3 https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts -o /tmp/sb-hosts; then
  { echo "# StevenBlack unified hosts (adware + malware), https://github.com/StevenBlack/hosts (MIT)"
    grep -E '^0\.0\.0\.0 [^ ]+' /tmp/sb-hosts | grep -v '^0\.0\.0\.0 0\.0\.0\.0'; } \
    > "$I/usr/share/yathinos/shield/blocklist.hosts"
  echo "blocklist: $(wc -l < "$I/usr/share/yathinos/shield/blocklist.hosts") entries"
else
  echo "WARN: blocklist download failed; the Shield blocklist switch will be off"
fi

# yathinos-core/-extras .debs from the git files (hooks 0050/9900 register them, so dpkg owns Yathin's files
# and Settings > Update can update them from the yathinos-apt repo)
mkdir -p "$I/usr/share/yathinos/debs-core"
bash "$SRC/pkg/build-core-deb.sh" "$SRC" "$I/usr/share/yathinos/debs-core" \
  || echo "WARN: yathinos-core .deb not built; the ISO will not get Yathin updates through apt"

export MKSQUASHFS_OPTIONS="-b 1M"   # 1 MiB blocks: ~5% smaller squashfs than the 128K default

lb build 2>&1 | tee "$OUT/build.log"
ISO=$(ls -1 *.iso 2>/dev/null | head -1 || true)
if [ -z "$ISO" ]; then echo "ERROR: no ISO produced"; tail -60 "$OUT/build.log"; exit 1; fi

# the coding tools and Wine must run inside the finished system
C="$WORK/lb/chroot"
mount -t proc proc "$C/proc" 2>/dev/null || true
set +e
chroot "$C" /bin/sh -c 'set -e
  echo "python3: $(python3 --version)"
  echo "git:     $(git --version)"
  echo "wine:    $(wine --version)"
  python3 -c "import gi; gi.require_version(\"WebKit\", \"6.0\")" && echo "webkit:  WebKitGTK 6 OK"' 2>&1 | tee "$OUT/toolchain.txt"
RC=${PIPESTATUS[0]}
set -e
umount "$C/proc" 2>/dev/null || true
if [ "$RC" != 0 ]; then echo "ERROR: toolchain check failed in the chroot"; exit 1; fi
grep -h "^Cue Prism" "$OUT/build.log" >> "$OUT/prism.txt" 2>/dev/null || true
mv "$ISO" "$OUT/yathinos-${VERSION}-amd64.iso"
cd "$OUT" && sha256sum "yathinos-${VERSION}-amd64.iso" > "yathinos-${VERSION}-amd64.iso.sha256"
du -h "$OUT/yathinos-${VERSION}-amd64.iso"
# size report: what is on the ISO next to the squashfs, and the kernels inside it
{ echo "== /live"; ls -la "$WORK/lb/binary/live/"; echo "== kernels in the image"; ls "$WORK/lb/chroot/lib/modules";
  du -sh "$WORK/lb/chroot/lib/modules/"* "$WORK/lb/chroot/usr/lib/firmware" 2>/dev/null; } | tee "$OUT/size.txt"
du -sh "$WORK/lb/chroot/opt/yathinos" 2>/dev/null || true
