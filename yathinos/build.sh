#!/bin/bash
# Builds the Yathin OS ISO with Debian live-build. Run as root on Debian 12 (bookworm),
# e.g. inside `docker run --privileged debian:bookworm`.
#   usage: build.sh SRC_DIR WORK_DIR OUT_DIR
set -euo pipefail
SRC="$(cd "${1:-$(dirname "$0")}" && pwd)"
WORK="${2:-/work}"
OUT="${3:-$WORK/out}"
VERSION=0.1
export DEBIAN_FRONTEND=noninteractive

apt-get update -q
apt-get install -y -q --no-install-recommends live-build debootstrap squashfs-tools xorriso \
  isolinux syslinux-common grub-efi-amd64-bin grub-pc-bin mtools dosfstools \
  python3 python3-pil fonts-roboto ca-certificates curl rsync cpio

rm -rf "$WORK/lb"; mkdir -p "$WORK/lb" "$OUT"
cd "$WORK/lb"
lb config \
  --distribution bookworm \
  --architectures amd64 \
  --binary-images iso-hybrid \
  --archive-areas "main" \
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
  --bootappend-live "boot=live components quiet splash username=yathin hostname=yathinos locales=en_US.UTF-8 keyboard-layouts=us"

# our config (package lists, hooks, files, boot menus)
rsync -a "$SRC/config/" config/

# artwork, generated fresh
python3 "$SRC/art/gen_art.py" "$WORK/art"
A="$WORK/art"; I=config/includes.chroot
install -D -m644 "$A/yathinos-light.png" "$I/usr/share/backgrounds/yathinos/yathinos-light.png"
install -D -m644 "$A/yathinos-dark.png"  "$I/usr/share/backgrounds/yathinos/yathinos-dark.png"
install -D -m644 "$A/plymouth-logo.png"  "$I/usr/share/plymouth/themes/yathinos/logo.png"
install -D -m644 "$A/plymouth-dot.png"   "$I/usr/share/plymouth/themes/yathinos/dot.png"
install -D -m644 "$A/grub-background.png" "$I/boot/grub/themes/yathinos/background.png"
install -D -m644 "$A/yathin-os.png"      "$I/usr/share/icons/hicolor/256x256/apps/yathin-os.png"
install -D -m644 "$A/yathin-os.png"      "$I/usr/share/pixmaps/yathin-os.png"
mkdir -p "$I/usr/share/yathinos/art"; cp "$A"/calamares-*.png "$I/usr/share/yathinos/art/"
install -D -m644 "$A/grub-live-splash.png" config/bootloaders/grub-pc/splash.png
install -D -m644 "$A/isolinux-splash.png"  config/bootloaders/syslinux_common/splash.png
install -D -m644 "$A/grub-live-splash.png" config/bootloaders/syslinux_common/splash800x600.png

lb build 2>&1 | tee "$OUT/build.log"
ISO=$(ls -1 *.iso 2>/dev/null | head -1 || true)
if [ -z "$ISO" ]; then echo "ERROR: no ISO produced"; tail -60 "$OUT/build.log"; exit 1; fi
mv "$ISO" "$OUT/yathinos-${VERSION}-amd64.iso"
cd "$OUT" && sha256sum "yathinos-${VERSION}-amd64.iso" > "yathinos-${VERSION}-amd64.iso.sha256"
du -h "$OUT/yathinos-${VERSION}-amd64.iso"
du -sh "$WORK/lb/chroot/opt/yathinos" 2>/dev/null || true
