#!/bin/bash
# Yathin OS 0.2.4 QEMU checks (CI, GitHub's ubuntu runner with KVM; nothing here ships in the image).
#
#   qemu_qa.sh install SQUASHFS WORKDIR SHOTDIR
#       Scripted install the way Calamares does it: unpack filesystem.squashfs to a GPT disk (EFI system
#       partition + ext4), run the image's own /usr/sbin/bootloader-config (the 0.2.3 change: initrds are made
#       there, before update-grub), then grub-install + grub-mkconfig (Calamares "bootloader") and
#       update-initramfs -k all -c -t (Calamares "initramfs"). Checks /boot and grub.cfg, then boots the disk
#       with UEFI (OVMF) and waits for the GDM sign-in screen. Boots it a second time as an Apple Mac
#       (SMBIOS "Apple Inc.") to see GRUB pick the T2 kernel. Exit 1 when the installed system can't boot.
#       0.2.4 dual boot: a stand-in Windows Boot Manager on the shared EFI partition (os-prober itself skips
#       loop devices, so a stand-in os-prober reports it the way the real one does): grub.cfg must list it
#       (GRUB_DISABLE_OS_PROBER=false), Settings > Startup's root helper must make it / Yathin OS the saved
#       default (grub-set-default), grub-reboot must set a one-time choice, the safe graphics entry must be
#       there, and the disk still boots Yathin OS by default (and the T2 kernel on a Mac) with Windows listed.
#
#   qemu_qa.sh live ISO WORKDIR SHOTDIR
#       Live session checks: the kernel (trixie-backports, +deb13), 12-hour clock, two screenshots a few seconds apart
#       (animated background), desktop icons, a 30-minute 1080p H.264 MP4 and an MP3 decoded with gst-launch,
#       yathin-get's offline dialog with networking off; the T2 kernel's live entry; the UEFI boot menu on a
#       PC and on a Mac (screenshots). A test script reaches the live system on a second read-only disk
#       (label YQA) and is started with systemd.run= on the kernel command line.
# Serial markers: "YINST ..." (installed system), "YQ ..." (live). Results: SHOTDIR/*.png, *-serial.log, result.txt
set -uo pipefail
MODE=$1; SRC=$2; W=$3; S=$4
mkdir -p "$W" "$S"
W=$(cd "$W" && pwd); S=$(cd "$S" && pwd)
RES=$S/result.txt
res() { echo "$*" | tee -a "$RES"; }

ACCEL="-accel tcg"
if [ -e /dev/kvm ]; then
  sudo chmod 666 /dev/kvm 2>/dev/null || true
  ACCEL="-enable-kvm -cpu host"
fi
CODE=$(ls /usr/share/OVMF/OVMF_CODE_4M.fd /usr/share/OVMF/OVMF_CODE.fd 2>/dev/null | head -1)
VARS=$(ls /usr/share/OVMF/OVMF_VARS_4M.fd /usr/share/OVMF/OVMF_VARS.fd 2>/dev/null | head -1)

QPID=""
qstart() {   # name, then extra qemu args
  local name=$1; shift
  : > "$S/$name-serial.log"
  rm -f "$W/mon"
  qemu-system-x86_64 $ACCEL -m 6144 -smp 4 -vga none -device VGA,edid=on,xres=1280,yres=800 -display none \
    -monitor unix:$W/mon,server,nowait -serial file:$S/$name-serial.log "$@" &
  QPID=$!
  sleep 2
}
qstop() { [ -n "$QPID" ] && { kill $QPID 2>/dev/null; sleep 2; kill -9 $QPID 2>/dev/null; wait $QPID 2>/dev/null; }; QPID=""; }
mon() { echo "$1" | python3 -c "
import socket,sys,time; s=socket.socket(socket.AF_UNIX); s.connect('$W/mon'); time.sleep(.3); s.recv(4096)
s.sendall(sys.stdin.read().encode()+b'\n'); time.sleep(1.5); s.close()" 2>/dev/null; }
shot() { rm -f "$W/q.ppm"; mon "screendump $W/q.ppm"; sleep 1
  python3 -c "from PIL import Image; Image.open('$W/q.ppm').save('$S/$1.png')" 2>/dev/null && echo "shot $1"; }
# wait until the serial log has a line matching $2, at most $3 seconds; also handles "shot"/"shotpair" markers
wait_for() {
  local log=$1 pat=$2 max=$3 t0 seen=0 cnt line name
  t0=$(date +%s)
  while [ $(( $(date +%s) - t0 )) -lt "$max" ]; do
    kill -0 "$QPID" 2>/dev/null || { echo "qemu exited"; return 1; }
    cnt=$(grep -ac 'YQ shot' "$log" || true)
    while [ "$seen" -lt "$cnt" ]; do
      seen=$((seen + 1))
      line=$(grep -ao 'YQ shot.*' "$log" | sed -n "${seen}p" | tr -d '\r')
      name=$(echo "$line" | awk '{print $3}')
      case "$line" in
        "YQ shotpair "*) mon "mouse_move 4 4"; shot "${name}_a"; sleep 5; shot "${name}_b" ;;
        *) shot "$name" ;;
      esac
    done
    grep -aq "$pat" "$log" && return 0
    sleep 2
  done
  echo "timeout waiting for '$pat'"
  return 1
}

# ------------------------------------------------------------------------------------------------ install
if [ "$MODE" = install ]; then
  SQ=$SRC
  D=$W/disk.img
  rm -f "$D"; truncate -s 16G "$D"
  sudo parted -s "$D" mklabel gpt mkpart ESP fat32 1MiB 301MiB set 1 esp on mkpart root ext4 301MiB 100%
  LOOP=$(sudo losetup -fP --show "$D")
  sleep 1
  sudo mkfs.vfat -F32 -n EFI "${LOOP}p1" >/dev/null
  sudo mkfs.ext4 -q -F -L yathinos "${LOOP}p2"
  R=/tmp/calamares-root-yqa
  sudo mkdir -p $R && sudo mount "${LOOP}p2" $R
  sudo unsquashfs -f -no-progress -d $R "$SQ" >/dev/null
  echo "== /boot as unpacked from the squashfs:"; ls -la $R/boot | tee "$S/boot-unpacked.txt"
  if ls $R/boot/initrd.img-* >/dev/null 2>&1; then res "NOTE squashfs still has initrds"; else res "OK squashfs has no initrds (made at install time)"; fi
  sudo mkdir -p $R/boot/efi && sudo mount "${LOOP}p1" $R/boot/efi
  RU=$(sudo blkid -s UUID -o value "${LOOP}p2"); EU=$(sudo blkid -s UUID -o value "${LOOP}p1")
  printf 'UUID=%s / ext4 errors=remount-ro 0 1\nUUID=%s /boot/efi vfat umask=0077 0 1\n' "$RU" "$EU" | sudo tee $R/etc/fstab >/dev/null
  for m in dev dev/pts sys run; do sudo mount --bind /$m $R/$m; done
  sudo mount -t proc proc $R/proc
  sudo cp --remove-destination /etc/resolv.conf $R/etc/resolv.conf 2>/dev/null || true
  # a Windows 11 laptop's ESP: EFI/Microsoft/Boot/bootmgfw.efi (a stand-in file) next to where GRUB goes.
  # os-prober skips loop devices (udev path /virtual/), so a stand-in prints what os-prober prints for it
  sudo mkdir -p $R/boot/efi/EFI/Microsoft/Boot
  echo "stand-in Windows Boot Manager (Yathin OS QA)" | sudo tee $R/boot/efi/EFI/Microsoft/Boot/bootmgfw.efi >/dev/null
  sudo mv $R/usr/bin/os-prober $R/usr/bin/os-prober.yqa-real
  printf '#!/bin/sh\necho "%s@/EFI/Microsoft/Boot/bootmgfw.efi:Windows Boot Manager:Windows:efi"\n' "${LOOP}p1" \
    | sudo tee $R/usr/bin/os-prober >/dev/null
  sudo chmod 755 $R/usr/bin/os-prober
  # the changed installer step, run like Calamares' shellprocess runs it (on the live system, finding the
  # target through its /proc mount), on "UEFI firmware" (efivars present in a private mount namespace)
  echo "== bootloader-config"
  sudo unshare -m bash -c "mount -t tmpfs tmpfs /sys/firmware && mkdir -p /sys/firmware/efi/efivars && bash $R/usr/sbin/bootloader-config" \
    2>&1 | tee "$S/bootloader-config.log" | tail -25
  echo "== after bootloader-config:"; ls -la $R/boot | tee "$S/boot-after-blconfig.txt"
  # Calamares "bootloader" (grub-install + grub-mkconfig) and "initramfs" modules
  sudo chroot $R grub-install --target=x86_64-efi --efi-directory=/boot/efi --bootloader-id=debian --removable \
    --no-nvram --force 2>&1 | tail -3
  sudo chroot $R grub-mkconfig -o /boot/grub/grub.cfg 2>&1 | tail -8
  sudo chroot $R update-initramfs -k all -c -t 2>&1 | tail -4
  sudo cp $R/boot/grub/grub.cfg "$S/installed-grub.cfg"; sudo chmod a+r "$S/installed-grub.cfg"
  echo "== /boot final:"; ls -la $R/boot | tee "$S/boot-final.txt"
  FAIL=0
  for k in $(ls $R/lib/modules); do
    if [ -s "$R/boot/initrd.img-$k" ]; then res "OK initrd made for $k"; else res "FAIL no initrd for $k"; FAIL=1; fi
    if grep -q "initrd.*/initrd.img-$k" "$S/installed-grub.cfg"; then res "OK grub.cfg has initrd line for $k"; else res "FAIL grub.cfg has no initrd line for $k"; FAIL=1; fi
  done
  grep -q 'yathin-mac-t2' "$S/installed-grub.cfg" && res "OK installed grub.cfg has the Mac (T2) entry + Apple auto-pick" \
    || res "WARN installed grub.cfg has no Mac (T2) entry"
  grep -q 'smbios' "$S/installed-grub.cfg" && res "OK installed grub.cfg has the smbios check"
  # ---- 0.2.4: dual boot with Windows, safe graphics, Secure Boot files, Settings > Startup ----
  if grep -q "menuentry 'Windows Boot Manager" "$S/installed-grub.cfg" && grep -q 'chainloader /EFI/Microsoft/Boot/bootmgfw.efi' "$S/installed-grub.cfg"; then
    res "OK installed grub.cfg lists Windows Boot Manager (os-prober on)"
  else
    res "FAIL installed grub.cfg has no Windows Boot Manager entry (GRUB_DISABLE_OS_PROBER / os-prober)"; FAIL=1
  fi
  [ -s $R/boot/efi/EFI/Microsoft/Boot/bootmgfw.efi ] && res "OK the Windows files on the shared EFI partition are untouched" \
    || { res "FAIL EFI/Microsoft/Boot/bootmgfw.efi is gone from the EFI partition"; FAIL=1; }
  grep -q "menuentry 'Yathin OS (safe graphics)'" "$S/installed-grub.cfg" && grep -A12 "Yathin OS (safe graphics)" "$S/installed-grub.cfg" | grep -q nomodeset \
    && res "OK installed grub.cfg has Yathin OS (safe graphics) with nomodeset" || { res "FAIL no safe graphics entry in the installed grub.cfg"; FAIL=1; }
  grep -q '^GRUB_DEFAULT=saved' $R/etc/default/grub.d/yathinos.cfg && grep -q 'set default="${saved_entry}"' "$S/installed-grub.cfg" \
    && res "OK installed GRUB uses GRUB_DEFAULT=saved" || res "WARN installed GRUB is not on GRUB_DEFAULT=saved"
  if sudo cmp -s $R/boot/efi/EFI/BOOT/BOOTX64.EFI $R/usr/lib/shim/shimx64.efi.signed && [ -s $R/boot/efi/EFI/BOOT/grubx64.efi ]; then
    res "OK Secure Boot: the ESP boots Debian's signed shim, then signed GRUB (grubx64.efi)"
  else
    res "WARN the ESP's BOOTX64.EFI is not Debian's signed shim (Secure Boot would need to be off)"
  fi
  WID=$(grep -o "menuentry 'Windows Boot Manager[^{]*" "$S/installed-grub.cfg" | grep -o "osprober-efi-[A-Za-z0-9-]*" | head -1)
  if [ -n "$WID" ]; then
    sudo chroot $R /usr/lib/yathinos/startup-root set windows 10 > "$S/startup-root.log" 2>&1
    E1=$(sudo chroot $R grub-editenv list 2>/dev/null | tr '\n' ' ')
    case "$E1" in *"saved_entry=$WID"*) res "OK Settings > Startup: Windows as default -> saved_entry=$WID" ;;
                  *) res "FAIL Settings > Startup could not make Windows the default ($E1)"; FAIL=1 ;; esac
    grep -q '^GRUB_TIMEOUT=10' $R/etc/default/grub.d/zz-yathin-startup.cfg && grep -q 'set timeout=10' $R/boot/grub/grub.cfg \
      && res "OK Settings > Startup: menu timeout 10 s in grub.cfg" || res "FAIL Settings > Startup timeout not applied"
    sudo chroot $R grub-reboot "$WID"
    E2=$(sudo chroot $R grub-editenv list 2>/dev/null | tr '\n' ' ')
    case "$E2" in *"next_entry=$WID"*) res "OK Restart into Windows: grub-reboot set next_entry=$WID" ;;
                  *) res "FAIL grub-reboot did not set next_entry ($E2)"; FAIL=1 ;; esac
    sudo chroot $R grub-editenv /boot/grub/grubenv unset next_entry
    sudo chroot $R /usr/lib/yathinos/startup-root set yathin 5 >> "$S/startup-root.log" 2>&1
    E3=$(sudo chroot $R grub-editenv list 2>/dev/null | tr '\n' ' ')
    case "$E3" in *"saved_entry=yathin-default"*) res "OK Settings > Startup: back to Yathin OS (saved_entry=yathin-default)" ;;
                  *) res "FAIL Settings > Startup could not make Yathin OS the default ($E3)"; FAIL=1 ;; esac
    sudo cp $R/boot/grub/grub.cfg "$S/installed-grub-after-startup.cfg"; sudo chmod a+r "$S/installed-grub-after-startup.cfg"
  fi
  sudo mv $R/usr/bin/os-prober.yqa-real $R/usr/bin/os-prober
  # a person to sign in as (Calamares' users module), and a probe that reports to the serial port
  sudo chroot $R useradd -m -s /bin/bash -c "QA Tester" tester
  echo 'tester:qa-test-1' | sudo chroot $R chpasswd
  sudo tee $R/usr/local/sbin/yqa-installed >/dev/null <<'P'
#!/bin/sh
o() { echo "YINST $*" > /dev/ttyS0; }
o kernel $(uname -r)
o cmdline $(cut -c1-300 /proc/cmdline)
i=0
while [ $i -lt 150 ]; do
  if pgrep -u Debian-gdm -x gnome-shell >/dev/null 2>&1 || pgrep -u Debian-gdm -f gdm-greeter >/dev/null 2>&1; then
    o greeter up after $((i * 4))s; break
  fi
  i=$((i + 1)); sleep 4
done
[ $i -ge 150 ] && o greeter NOT up
o gdm $(systemctl is-active gdm) default $(systemctl get-default)
o failed $(systemctl --failed --no-legend --plain 2>/dev/null | awk '{print $1}' | tr '\n' ' ')
sleep 25
o ready
P
  sudo chmod 755 $R/usr/local/sbin/yqa-installed
  printf '[Unit]\nDescription=Yathin OS QA probe\nAfter=gdm.service\n[Service]\nType=simple\nExecStart=/usr/local/sbin/yqa-installed\n[Install]\nWantedBy=multi-user.target\n' \
    | sudo tee $R/etc/systemd/system/yqa-installed.service >/dev/null
  sudo ln -sf /etc/systemd/system/yqa-installed.service $R/etc/systemd/system/multi-user.target.wants/yqa-installed.service
  sync
  for m in proc run sys dev/pts dev boot/efi; do sudo umount -l $R/$m 2>/dev/null; done
  sudo umount $R; sudo losetup -d "$LOOP"
  [ "$FAIL" = 0 ] || { res "FAIL /boot or grub.cfg is incomplete: the installed system would not boot"; exit 1; }

  boot_disk() {   # name, extra qemu args
    local name=$1; shift
    cp "$VARS" "$W/vars-$name.fd"
    qstart "$name" -machine q35 -drive if=pflash,format=raw,readonly=on,file="$CODE" \
      -drive if=pflash,format=raw,file="$W/vars-$name.fd" -drive file="$D",format=raw,if=virtio "$@"
    sleep 6; shot "${name}_00_grub"
    if wait_for "$S/$name-serial.log" 'YINST ready' 900; then :; fi
    mon "mouse_move 20 20"; mon "sendkey shift"; sleep 3; shot "${name}_99_end"
    qstop
    # markers can follow console escape codes on the same line: grep -o keeps them from "YINST"/"YQ" on
    tr -d '\r' < "$S/$name-serial.log" | grep -ao 'YINST .*' | tee "$S/$name-markers.txt"
  }
  boot_disk installed-pc
  if grep -q 'YINST greeter up' "$S/installed-pc-markers.txt"; then
    res "OK installed system (UEFI, $(grep -a 'YINST kernel' "$S/installed-pc-markers.txt" | awk '{print $3}')) boots to the GDM sign-in"
  else
    res "FAIL installed system did not reach the GDM sign-in"; exit 1
  fi
  # qemu option values: a literal comma is written as ",," (MacBookPro16,1 -> MacBookPro16,,1)
  boot_disk installed-mac -smbios "type=1,manufacturer=Apple Inc.,product=MacBookPro16,,1"
  K=$(grep -a 'YINST kernel' "$S/installed-mac-markers.txt" | awk '{print $3}')
  case "$K" in *t2*) res "OK installed system on 'Apple Inc.' SMBIOS: GRUB picked the T2 kernel $K" ;;
               "") res "WARN installed system as a Mac: no kernel marker" ;;
               *) res "WARN installed system as a Mac booted $K, not the T2 kernel" ;; esac
  grep -q 'YINST greeter up' "$S/installed-mac-markers.txt" && res "OK T2 kernel (installed) reaches the GDM sign-in in QEMU"
  grep -aq 'pm_async=off' "$S/installed-mac-markers.txt" && res "OK T2 kernel options on the installed Mac entry"
  exit 0
fi

# ------------------------------------------------------------------------------------------------ live
ISO=$SRC
LS=$(xorriso -indev "$ISO" -ls /live/ 2>/dev/null | tr -d "'")
DK=$(echo "$LS" | tr ' ' '\n' | grep -E '^vmlinuz-.*-amd64$' | sort -V | tail -1)
TK=$(echo "$LS" | tr ' ' '\n' | grep -E '^vmlinuz-.*-t2-' | sort -V | tail -1)
res "live kernels: default $DK, Mac $TK"
for k in "$DK" "$TK"; do
  [ -n "$k" ] || continue
  xorriso -osirrox on -indev "$ISO" -extract /live/$k "$W/$k" -extract /live/initrd.img-${k#vmlinuz-} "$W/initrd-${k#vmlinuz-}" >/dev/null 2>&1
done

# the test disk: qa script + media
Q=$W/yqa; mkdir -p "$Q"
if [ ! -s "$Q/test.mp4" ]; then
  T0=$(date +%s)
  ffmpeg -loglevel error -y -f lavfi -i testsrc=size=1920x1080:rate=24 -t 1800 -c:v libx264 -preset ultrafast \
    -crf 38 -pix_fmt yuv420p -movflags +faststart "$Q/test.mp4"
  ffmpeg -loglevel error -y -f lavfi -i "sine=frequency=440:duration=120" -c:a libmp3lame -b:a 128k "$Q/test.mp3"
  res "test media: test.mp4 $(stat -c %s "$Q/test.mp4") bytes (30 min, 1920x1080 H.264), test.mp3 $(stat -c %s "$Q/test.mp3") bytes, made in $(( $(date +%s) - T0 ))s"
fi
cat > "$Q/qa.sh" <<'QA'
#!/bin/sh
# runs as root in the live session (systemd-run from systemd.run=)
Q=/run/yqa
o() { echo "YQ $*" > /dev/ttyS0; }
M=full; grep -q 'yqa.mode=t2' /proc/cmdline && M=t2
o start mode $M kernel $(uname -r)
U=yathin; i=0
while [ $i -lt 200 ]; do pgrep -u $U -x gnome-shell >/dev/null 2>&1 && break; i=$((i + 1)); sleep 4; done
if ! pgrep -u $U -x gnome-shell >/dev/null 2>&1; then o session NOT up; o done; exit 0; fi
o session up after $((i * 4))s
sleep 50
SH=$(pgrep -u $U -x gnome-shell | head -1)
ev() { tr '\0' '\n' < /proc/$SH/environ | grep "^$1=" | head -1; }
UI=$(id -u $U)
E="XDG_RUNTIME_DIR=/run/user/$UI DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$UI/bus $(ev DISPLAY) $(ev WAYLAND_DISPLAY) $(ev XAUTHORITY) $(ev XDG_SESSION_TYPE) $(ev XDG_CURRENT_DESKTOP)"
asu() { runuser -u $U -- env $E "$@"; }
o env $E
# close the Welcome window (and the Mac keyboard notice, and the usage-count question: never answered here) so the screenshots show the desktop
pkill -u $U -f 'yathin_welcome|yathin-welcome' ; pkill -u $U -f 't2-notice' ; pkill -u $U -f 'usage_count' ; sleep 3
o welcome-open $(pgrep -u $U -f 'yathin_welcome|yathin-welcome' | wc -l)
o clock-format $(asu gsettings get org.gnome.desktop.interface clock-format)
o automatic-timezone $(asu gsettings get org.gnome.desktop.datetime automatic-timezone)
o ntp $(timedatectl show -p NTP --value) timesyncd $(systemctl is-active systemd-timesyncd) tz $(timedatectl show -p Timezone --value)
o time-now $(date '+%I:%M %p')
o extensions $(asu gsettings get org.gnome.shell enabled-extensions | tr -d ' ')
o ding-state $(asu gnome-extensions info ding@rastersoft.com 2>&1 | grep -i 'state' | tr -d ' ')
o ding-procs $(pgrep -u $U -f 'ding@rastersoft.com' | wc -l)
o wallpaper-procs $(pgrep -u $U -f live_wallpaper | wc -l)
o zram $(cat /proc/swaps | grep -c zram)
o shotpair desktop
sleep 16
if [ "$M" = t2 ]; then o done; exit 0; fi
o mp4-probe $(ffprobe -v error -show_entries format=duration:stream=codec_name,width,height -of csv=p=0 $Q/test.mp4 | tr '\n' ' ')
o gst $(gst-launch-1.0 --version 2>&1 | head -1)
T0=$(date +%s)
asu timeout 2400 gst-launch-1.0 -q filesrc location=$Q/test.mp4 ! qtdemux ! decodebin ! fakesink sync=false > /tmp/gst-mp4.log 2>&1
o mp4-decode rc $? seconds $(( $(date +%s) - T0 )) $(tail -c 200 /tmp/gst-mp4.log | tr '\n' ' ')
T0=$(date +%s)
asu timeout 600 gst-launch-1.0 -q filesrc location=$Q/test.mp3 ! decodebin ! audioconvert ! fakesink sync=false > /tmp/gst-mp3.log 2>&1
o mp3-decode rc $? seconds $(( $(date +%s) - T0 )) $(tail -c 200 /tmp/gst-mp3.log | tr '\n' ' ')
nmcli networking off; sleep 6
o networking $(nmcli networking) online-check $(python3 -c 'import sys; sys.path.insert(0, "/usr/lib/yathinos"); import ondemand; print(ondemand.online())')
asu setsid /usr/bin/yathin-get yathin-write > /tmp/yget.log 2>&1 &
sleep 25
command -v xwininfo >/dev/null && o yget-windows $(asu xwininfo -root -tree 2>/dev/null | grep -c -E 'No internet connection|Installing Yathin Write')
o shot yget_offline
sleep 8
o yget-log $(head -c 300 /tmp/yget.log | tr '\n' ' ')
pkill -f 'ondemand.py yathin-write'
nmcli networking on
o done
QA
chmod 755 "$Q/qa.sh"
xorriso -as mkisofs -quiet -V YQA -J -R -o "$W/yqa.iso" "$Q" 2>&1 | tail -2
RUN="systemd.run=\"/bin/sh -c 'mkdir -p /run/yqa; mount -o ro /dev/disk/by-label/YQA /run/yqa; systemd-run --unit=yqa /bin/sh /run/yqa/qa.sh'\" systemd.run_success_action=none"
BASE="boot=live components quiet splash username=yathin user-fullname=Yathin hostname=yathinos locales=en_US.UTF-8 keyboard-layouts=us"

live_boot() {   # name kver extra-append timeout
  local name=$1 kv=$2 extra=$3 max=$4
  qstart "$name" -cdrom "$ISO" -kernel "$W/vmlinuz-$kv" -initrd "$W/initrd-$kv" -append "$BASE $extra $RUN" \
    -drive file="$W/yqa.iso",format=raw,if=virtio,readonly=on -netdev user,id=n0 -device virtio-net-pci,netdev=n0
  wait_for "$S/$name-serial.log" 'YQ done' "$max" || true
  shot "${name}_zz_end"
  qstop
  tr -d '\r' < "$S/$name-serial.log" | grep -ao 'YQ .*' | tee "$S/$name-markers.txt"
}
m() { grep -a "^YQ $2" "$S/$1-markers.txt" | head -1 | cut -c1-400; }

live_boot live-pc "${DK#vmlinuz-}" "" 3600
K=$(m live-pc start | awk '{print $6}')
case "$K" in *+deb13-amd64) res "OK live session kernel $K" ;; *) res "FAIL live session kernel '$K' (want the trixie-backports *+deb13-amd64)" ;; esac
grep -q "clock-format '12h'" "$S/live-pc-markers.txt" && res "OK clock-format 12h ($(m live-pc time-now))" || res "FAIL $(m live-pc clock-format)"
res "INFO $(m live-pc automatic-timezone) | $(m live-pc ntp) | $(m live-pc zram)"
grep -q "ding@rastersoft.com" "$S/live-pc-markers.txt" && res "OK desktop icons extension enabled: $(m live-pc ding-state) $(m live-pc ding-procs)" || res "FAIL desktop icons extension not enabled"
python3 - "$S" <<'PY' | tee -a "$RES"
import sys
from PIL import Image, ImageChops
s = sys.argv[1]
try:
    a = Image.open(s + "/desktop_a.png").convert("RGB"); b = Image.open(s + "/desktop_b.png").convert("RGB")
    w, h = a.size
    box = (0, 40, w, h - 90)                      # between the top bar (clock) and the dock
    d = ImageChops.difference(a.crop(box), b.crop(box))
    bb = d.getbbox()
    n = sum(1 for p in d.getdata() if max(p) > 8)
    print(("OK animated background: screenshots 5 s apart differ (%d pixels, area %s)" % (n, bb)) if n > 500
          else "FAIL animated background: screenshots 5 s apart are the same (%d pixels differ)" % n)
except Exception as e:
    print("FAIL animated background check: %s" % e)
PY
res "INFO $(m live-pc wallpaper-procs)"
grep -aq 'mp4-decode rc 0' "$S/live-pc-markers.txt" && res "OK 30-min 1080p H.264 MP4 decoded with gst-launch: $(m live-pc mp4-decode)" || res "FAIL $(m live-pc mp4-decode) $(m live-pc mp4-probe)"
grep -aq 'mp3-decode rc 0' "$S/live-pc-markers.txt" && res "OK MP3 decoded with gst-launch: $(m live-pc mp3-decode)" || res "FAIL $(m live-pc mp3-decode)"
res "INFO $(m live-pc networking) $(m live-pc yget-windows) (screenshot yget_offline.png)"
grep -aq 'online-check False' "$S/live-pc-markers.txt" && res "OK yathin-get sees no internet with networking off" || res "FAIL $(m live-pc networking)"

if [ -n "$TK" ]; then
  live_boot live-t2 "${TK#vmlinuz-}" "intel_iommu=on iommu=pt pm_async=off pcie_ports=compat yqa.mode=t2" 1500
  K=$(m live-t2 start | awk '{print $6}')
  grep -q 'YQ session up' "$S/live-t2-markers.txt" && res "OK live T2 kernel $K reaches the desktop in QEMU" || res "WARN live T2 kernel '$K': desktop not seen"
fi

# the ISO's own boot menu under UEFI: a PC, and a machine that says it is made by Apple
for who in pc mac; do
  cp "$VARS" "$W/vars-grub-$who.fd"
  SM=()   # two separate arguments: -smbios and its value
  [ $who = mac ] && SM=(-smbios "type=1,manufacturer=Apple Inc.,product=MacBookPro16,,1")
  qstart "grub-$who" -machine q35 -drive if=pflash,format=raw,readonly=on,file="$CODE" \
    -drive if=pflash,format=raw,file="$W/vars-grub-$who.fd" -cdrom "$ISO" "${SM[@]}"
  for t in 4 7 10; do sleep 3; shot "isogrub_${who}_${t}s"; done
  qstop
done
exit 0
