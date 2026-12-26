# Yathin OS 0.2.9

**Android-style Linux for laptops.** Created by **Yathin Pedamallu** · Part of **Yathin Looops** (<https://yathinlooops.pages.dev/>).

Yathin OS is a free Linux distribution built on **Debian 12 (bookworm)** for 64-bit (amd64) laptops. It boots as a **live system** from a USB stick, and you can **install** it from there with the Calamares installer. Everything in it is free and open source, and it's built for free by GitHub Actions.

## What's inside

| | |
|---|---|
| **Desktop** | GNOME 43 set up to feel like Android: a dock along the bottom with the app drawer button on the left (Dash to Dock), the full-screen app grid, GNOME Quick Settings with Yathin toggles, the Roboto font, rounded adw-gtk3 / libadwaita styling with a Material You purple accent, Papirus icons, and a Material You wallpaper (light and dark). |
| **Boot** | GRUB menu and Plymouth splash themed for Yathin OS. |
| **Yathin AI** | Built in as its own app window (opens <https://yathinlooops.pages.dev/yathinai/>). |
| **Magic Cursor** | Press **Super+Shift+M**, draw a box around anything on screen, and Yathin AI explains it in a floating card. |
| **Face Cursor** | Move the pointer with your head using the webcam. It works **fully offline**. |
| **Yathin Settings** | Pages for Magic Cursor, Face Cursor, and About (with the opt-in anonymous usage count switch). |
| **Welcome app** | Opens at first login: Get Google Chrome, Yathin AI, Magic Cursor, Face Cursor, Game Center. |
| **Apps** | Prism (the default browser), Chromium, Google Chrome (one click installs it), Edizor (video editor, app window), Files, Terminal (Command Prompt), Code (Geany), Text Editor, Calculator, Camera (Cheese), Drawing, Yathin Dev, Yathin Blocks and Wine for Windows apps. No LibreOffice, to keep the download small. |

## New in 0.2.9
- **Firefox replaced by Google Chrome.** Firefox ESR is no longer in the image. The dock has a **Google Chrome**
  launcher next to Prism: the first click downloads Google's official `.deb` (Chrome can't be redistributed inside the
  ISO), installs it with a progress window, then opens Chrome; after that the launcher opens Chrome directly. Cue Prism
  stays the default browser and Chromium stays preinstalled.

## New in 0.2.8
- **Animations work in VirtualBox** (and other virtual machines without 3D). GNOME Shell 43 switches every animation
  off when the screen is drawn in software (llvmpipe): `main.js` AnimationsSettings calls
  `St.Settings.inhibit_animations()` when `!global.backend.is_rendering_hardware_accelerated()`. The shell's
  `AnimationsEnabled` then goes false, gnome-settings-daemon passes it on as XSETTINGS `Gtk/EnableAnimations = 0`,
  and GTK apps stop animating while Chromium/Electron browsers (Cue Prism, its loader) report
  `prefers-reduced-motion: reduce`. The new **yathinos-motion** extension takes back only that software-rendering
  inhibit (machines with 2+ CPUs); Settings > Pointer & Easy Access > Animations (enable-animations) still turns
  everything off. Nothing about Xorg/DRI2 changes (gstreamer1.0-vaapi stays removed).
- **Browsers**: Cue Prism is the default browser again (0.2.7 shipped without it because the build's anonymous GitHub
  API call was rate-limited, so Firefox ESR became the browser; the build now uses its token plus the releases feed,
  and CI fails if Prism is missing). **Chromium** and **Firefox ESR** are preinstalled too. **Get Google Chrome**
  downloads Google's official `.deb` from dl.google.com on demand (falls back to Google's apt repo) and leaves Prism
  as the default.
- **Edizor**, the Yathin Looops video editor (<https://yathinlooops.pages.dev/edizor/>), in the dock and the
  Yathin Apps folder: opens as its own app window (`chromium --app`, own profile; Prism if Chromium is missing).
- **Pointer & Easy Access** (Yathin Settings page, also the "Mouse & Easy Settings" launcher, shown in Kids Mode):
  pointer size slider (Small 24 px to Extra large 96 px), pointer colors (Default, White, Black, Inverted, Purple,
  Cyan, Green, Pink, Yellow: made at build time from Debian's DMZ cursors by `make-cursors.py`, ~4-5 MB), pointer
  speed, click highlight (yathinos-pointer extension), Find my pointer (Ctrl), text size slider, high contrast,
  animations, wallpaper and accent color.

## New in 0.2.7
- **Much faster start-up in VirtualBox** (and other virtual machines without 3D). 0.2.6's desktop could crash and
  restart again and again while starting: GDM's Xorg aborted (`dixGetPrivateAddr: Assertion 'key->initialized' failed`
  in DRI2Authenticate) each time the GStreamer VA-API plugin (`gstreamer1.0-vaapi`, `libgstvaapi.so`) opened the
  display on a graphics card without glamor (VirtualBox VMSVGA/vmwgfx and QEMU bochs with 3D off): 12-23 Xorg aborts
  per boot, so start-up took minutes and a different time every boot. Yathin OS no longer ships that plugin
  (0 aborts, desktop in 7-11 s in the test VM). Videos still play (software decode in GStreamer apps; browsers and
  ffmpeg keep VA-API hardware decode). The animated wallpaper runs at 8 fps instead of 20 in a virtual machine, the
  live boot menu waits 5 s instead of 8, and the system log is capped at 200 MB.
- **Slow to start? (green turtle in VirtualBox's status bar)**: VirtualBox is running on top of Windows' own
  hypervisor. Turn off *Memory integrity* (Windows Security > Device security > Core isolation) and Hyper-V /
  Virtual Machine Platform / WSL 2 if you don't need them, restart Windows, then run `YathinOSSetup.exe` again with the
  Yathin OS machine turned off (it re-applies the fast settings and keeps your disk).
- Measured by `.github/workflows/yathinos-bootperf.yml` (QEMU live + installed disk, boots in a row, and real
  VirtualBox on Linux and Windows/Hyper-V).

## New in 0.2.6
- **Free 3-day Yathin AI+ trial for saying yes to the usage count** (separate from the 7-day AI+ trial; once per
  Yathin AI account, 18+ only, Kids accounts are never asked). The question now also says: *"Say yes and get a free
  3-day Yathin AI+ trial (separate from the 7-day trial). Sign in to Yathin AI to use it — you have 90 days."*
  "No thanks" is still the default.
  - Signed in to Yathin AI on this account when you say yes: the trial starts right away
    (`POST /plus/os-trial {auth, consent:true}` to the Yathin AI worker).
  - Not signed in: Yathin OS gets a single-use claim (`POST /plus/os-claim {consent:true}`), keeps it in
    `~/.config/yathinos/ai-trial.json` (0600) and, once you sign in to Yathin AI within 90 days, redeems it
    (`POST /plus/os-trial {auth, claim}`) and shows *"Your 3-day AI+ trial is on"*. After 90 days it's dropped silently.
  - The Yathin AI sign-in is read (read only, never logged) from the browser that holds it: the
    `yai-user`/`yai2-sess` localStorage of yathinlooops.pages.dev in Chrome/Chromium (the Yathin AI web window) or
    Cue Prism, using a small built-in LevelDB reader (`usr/lib/yathinos/yai_session.py`). Checked at every login and
    once a minute while logged in (only after the browser's storage changes).
  - Answers become short notifications (already used, already AI+, 18+ only, offer ended, try again later);
    nothing ever blocks the desktop. Code: `os_trial.py`; tests: `tests/test_os_trial.py`.

## New in 0.2.5
- **Opt-in anonymous usage count**: about 20 seconds after the first login, Yathin OS asks once: *"Help Yathin
  count how many people use Yathin OS?"* (**Yes, count me** / **No thanks**). The default is not to send: "No
  thanks", Enter or closing the question all mean no. If you say yes, it sends single GET requests to the free
  [Abacus](https://jasoncameron.dev/abacus/) counter, namespace `praveenp-yathinos`, with nothing but the key:
  `installs` once per installed system, `live-boots` once per live-USB boot (`boot=live` on the kernel command
  line) and `active-days` at most once per calendar day per system. No name, account, hardware or ID is sent,
  and we never receive or keep IP addresses. Quiet retries for a few minutes if offline (5 s timeout each), never
  blocks the login, never shows an error. Kids accounts and the CI boot test (`yathinos.demo=1`) are never asked.
  - Choice: `~/.config/yathinos/usage.json` (`{"send": true|false}`), read at every login.
  - Change it: **Settings → About → Send anonymous usage count**, or
    `/usr/lib/yathinos/usage-count --set yes|no` (`--status` shows the choice and markers, `--ask` asks again).
  - "Already counted" markers, shared by all users of the PC: `/var/lib/yathinos/usage/` (sticky, 1777, made by
    `/usr/lib/tmpfiles.d/yathinos-usage.conf`); `~/.config/yathinos/usage-*` if that folder can't be written.
  - Read the totals: `https://abacus.jasoncameron.dev/get/praveenp-yathinos/installs`, `.../live-boots`,
    `.../active-days` (404 until the first count).
  - Code: `usr/lib/yathinos/usage_core.py` (logic), `usage_count.py` (question + CLI),
    `etc/xdg/autostart/yathin-usage-count.desktop`; tests: `tests/test_usage_count.py`. Privacy page:
    <https://yathinlooops.pages.dev/os/privacy>.

## New in 0.2.4
- **Drivers for brand-new laptops**: Linux **7.x** from Debian 13's trixie-backports (signed by Debian) instead of
  6.12, with current firmware (linux-firmware 20261019): Intel Core Ultra (Meteor, Lunar, Arrow Lake) Wi-Fi 6E/7
  (BE200/BE201/AX211), Intel Bluetooth, Intel graphics (i915 and xe: GuC, HuC, GSC, DMC), the Intel NPU and ISH
  (sensors, incl. Lenovo/Dell/HP ISH firmware), SOF audio firmware and topologies (Debian unstable) with newer
  audio profiles (alsa-ucm-conf 1.2.12), AMD Ryzen AI graphics and NPU, MediaTek MT7921/MT7922/MT7925,
  Realtek RTL8852/RTL8922 and Qualcomm WCN6855/WCN7850 Wi-Fi and Bluetooth. Kernel 6.12 couldn't use the
  Lunar Lake BE201 at all (its Wi-Fi firmware for 6.12 was never published, and its Bluetooth needs 6.15+).
- **Secure Boot**: the live USB and installed systems start through Debian's signed shim and GRUB and the
  Debian-signed kernel, so you don't have to turn Secure Boot off. Some new laptops ship with
  **"Allow Microsoft 3rd Party UEFI CA"** off: turn it on in the firmware setup (Security → Secure Boot). The
  Mac (T2) kernel isn't signed, so on a T2 Mac set Startup Security to "No Security" as before.
- **Safe graphics**: a **Yathin OS (safe graphics)** entry (nomodeset) on the live USB and on installed
  systems, for a black screen or a freeze before the desktop. The old fail-safe entry (noapic, nosmp …), which
  hangs new laptops, is gone.
- **Install next to Windows**: the installer keeps the Windows EFI partition (GRUB goes in its own folder next
  to Windows') and Windows Boot Manager is in the boot menu (os-prober). If Windows is encrypted with
  **BitLocker**, the installer first explains what to do in Windows: save the recovery key, shrink C:, suspend
  BitLocker.
- **Settings → Startup**: start Yathin OS, Windows, or the one you used last; how long the boot menu shows;
  and **Restart into Windows** once. Asks for your password.
- **Drivers**: NVIDIA and Broadcom STA drivers (DKMS) also install Debian 12's 6.12 LTS kernel with its headers
  and make it the default, since Debian 13's kernel headers don't build on Debian 12.
- **More room**: the ISO no longer carries the Raspberry Pi boot files (115 MB, by accident in 0.2.3), apt's
  package lists (350 MB; installs run apt-get update first), firmware for router, phone and server chips, or
  old Intel Wi-Fi firmware versions no kernel loads; the live USB's initrds are smaller (xz, without network-boot
  and server-storage drivers).

## New in 0.2.3
- **Newer kernel for new laptops**: Linux 6.12 LTS from Debian's bookworm-backports (still signed for Secure
  Boot), with newer firmware and Mesa, for Intel Core Ultra (Meteor Lake, Lunar Lake, Arrow Lake) graphics,
  Wi-Fi and audio.
- **Intel Macs with the T2 chip (2018-2020)**: a second kernel from t2linux with keyboard, trackpad, Touch Bar,
  audio, camera and fan support. On a Mac the boot menu picks **Yathin OS (Mac with T2 chip)** by itself, on the
  live USB and after installing. Wi-Fi works once you copy Apple's firmware from macOS with
  **Settings → Hardware → Get Mac Wi-Fi firmware** (Apple's firmware is never included in the ISO).
- **Clock**: 12-hour clock, the time zone is set automatically, and the time stays right over the internet (NTP).
- **Install on click**: apps that aren't in the ISO (for example Face Cursor) are shown everywhere and install the
  first time you open them (**yathin-get**), with a clear message when there's no internet.
- **Yathin Shield virus scan**: scan files or your home folder, quarantine, restore or delete what it finds, and an
  optional weekly scan.
- **Yathin Apps** and **Yathin Office** folders in the app grid, and **desktop icons** (Home, Trash and your
  Desktop folder) with Add to desktop.
- **Cue Store**: new rows for Yathin Office, all Yathin apps and everyday apps.
- **Power** button on the dock and in the app grid, also on **Ctrl+Alt+Delete**: big Shut down, Restart, Sleep,
  Sign out and Lock buttons, no password needed for the person at the laptop.
- **Smoother on slow computers**: zram swap, and the animated background pauses itself when the computer is
  struggling.
- **Videos and music play out of the box**: H.264/H.265, MP3, AAC and more (GStreamer codecs, hardware decode
  on Intel).
- **Online Apps** launchers have plain names and our own icons.

## New in 0.2.2
- **Smaller download (under 1.9 GB)**: 32-bit Windows app support (wine32) is added the first time you open a
  Windows app; Node.js and the C/C++ compilers install from **Yathin Dev** when you pick that language;
  Chromium is no longer bundled (Prism is the browser).
- **Yathin Settings**: Updates (Debian + Yathin OS updates through one button), Drivers (graphics, Wi-Fi,
  printers, Apple T2), Power modes and battery, plus Screen Recorder and Clipboard history.

## New in 0.2.1
- **Wi-Fi & Internet**: a Wi-Fi page in Yathin Settings, a Wi-Fi icon in the top bar (and a "Wi-Fi networks"
  Quick Settings button) that opens the small **Wi-Fi** app, and a skippable **Connect to the internet** first
  step in the tour. It lists nearby networks with signal and lock, asks for the password (show/hide), and shows
  Connected/Couldn't connect, Disconnect, Forget, a Wi-Fi on/off switch and Ethernet status. It uses
  NetworkManager (nmcli). Wi-Fi firmware for Intel, Realtek, Atheros and Broadcom chips is included
  (Debian's non-free-firmware).
- **Online Apps** folder: Docs Online, Sheets Online, Slides Online, Mail, Cloud Drive, Notes, Team Chat, Tasks,
  Video Editor and All Online Apps open the web versions in the default browser (Prism), with our own icons.
  Docs Online, Mail and Video Editor are on the dock.
- The ISO bundles the newest **Prism** release instead of a fixed version.
- **Windows apps**: Wine (64-bit and 32-bit) is built in. Double-click an `.exe` or `.msi` in Files, or open
  **Run Windows app** and pick one. The first time, the Windows setup (`~/.wine`) is made quietly in the
  background, with no Mono/Gecko popups.
- **Coding**: **Terminal (Command Prompt)**, **Code** (Geany), and Python 3 with pip and venv, Node.js with npm,
  gcc/g++/make (build-essential) and git preinstalled.
- **Yathin Dev**: shows which languages are installed and installs the rest in one click (Java, Go, Rust,
  Ruby, PHP, Lua, C#, R, SQLite; Perl and Bash are built in). **Open hello world** writes a starter file to
  `~/Code` and opens it in Code. Templates: **Make a Discord bot** (Python venv + discord.py, fetched when
  needed) and **Make a web app** (Node.js, no downloads).
- **Yathin Blocks** (for kids): block coding that works offline (Google Blockly is bundled). A sprite on a stage
  can move, turn, say things, change color and draw, with repeat and if/else. Run and Stop, Save and Open
  (`~/Code/Blocks`), and **Show Python**. Plus a **Scratch (online)** launcher.
- **Kids Mode** (Yathin Settings): a simple menu and dock with big icons and only Blocks, Scratch, Drawing and
  Destin Time. Turning it off puts everything back.

## New in 0.2
- **Feature tour** on first login (swipe or Next/Back), ending with **Your account**: name, picture,
  "Ask for my password when the laptop starts", and "Add another person". Installed systems never log in
  automatically; the live USB still does.
- **Personalize** (Yathin Settings): 20 animated Material You wallpapers (10 designs, each light and
  dark; they pause when a window is maximized, when locked or idle, and on battery), your own picture, Automatic/Light/Dark style, 9 accent colors, dock position/icon size/autohide, text size,
  pointer size and 12/24-hour clock.
- **Yathin Shield**: firewall (ufw) on, automatic Debian security updates, Safe Browsing policy for
  Chromium and Chrome, optional offline malware/phishing blocklist, and **Scam Guard**, an offline
  agent that warns about scam links, fake support numbers, crypto/gift-card requests and remote-access
  apps (AnyDesk, TeamViewer...). Yathin AI has an "Is this a scam?" button.
- **Feedback & Help**: send ideas, or report a problem with optional system info and error log.
- **Destin Time** (maps) and **Prism** by Cue (built-in browser, when its release is available).

## Download

Get it from the GitHub Release **`yathinos-v0.1`**:
<https://github.com/yathinapps/yathin_apps/releases/tag/yathinos-v0.1>

* If there's one file, `yathinos-0.2.4-amd64.iso`, that's the whole system.
* If the ISO went over GitHub's 2 GB limit, the release has parts (`….iso.part00`, `….iso.part01`, …). Download every part, then join them:
  * Linux / macOS: `cat yathinos-0.2.4-amd64.iso.part* > yathinos-0.2.4-amd64.iso`
  * Windows (Command Prompt): `copy /b yathinos-0.2.4-amd64.iso.part00 + yathinos-0.2.4-amd64.iso.part01 yathinos-0.2.4-amd64.iso`
* To check the download: `sha256sum -c yathinos-0.2.4-amd64.iso.sha256`

## Put it on a USB stick (8 GB or bigger)

This **erases the USB stick**.

* **balenaEtcher** (Windows, macOS, Linux): Flash from file → pick the ISO → pick the USB → Flash.
* **Rufus** (Windows): pick the USB, SELECT the ISO, keep the default "ISO image mode" (or "DD mode" if it asks), then START.
* **dd** (Linux/macOS): `sudo dd if=yathinos-0.2.4-amd64.iso of=/dev/sdX bs=4M status=progress conv=fsync`. Replace `/dev/sdX` with your USB stick, and double-check that it's the USB and not your disk.

Then restart the laptop and open the boot menu. The key is usually F12, F9, F2, Esc or Del, depending on the brand. Choose the USB stick, then **Try or Install Yathin OS**.
The live user is **yathin** and the password is **live** (you'll need it for "Get Google Chrome" in the live session).
To install, open **Install Yathin OS** from the dock or the app grid.

> Secure Boot: leave it on. If the USB still won't start, turn on "Allow Microsoft 3rd Party UEFI CA" in the laptop's firmware settings (Security → Secure Boot); turn Secure Boot off only as a last resort. Black screen or a freeze before the desktop: pick **Yathin OS (safe graphics)** in the boot menu.
> Wi-Fi: firmware for Intel, MediaTek, Realtek, Qualcomm (Atheros) and Broadcom Wi-Fi and Bluetooth is included (Debian's non-free-firmware). Apple's Mac Wi-Fi firmware isn't: on a T2 Mac use **Settings → Hardware → Get Mac Wi-Fi firmware**.

### Installing next to Windows
1. In Windows, if BitLocker (or Device encryption) is on: save the recovery key, then **Suspend protection**
   (Control Panel → BitLocker Drive Encryption). The installer warns you if it finds a BitLocker drive.
2. Make room: Disk Management → right-click C: → **Shrink Volume** (40 GB or more). Or let the installer's
   **Install alongside** shrink an unencrypted Windows partition.
3. Boot the USB, open **Install Yathin OS** and pick **Install alongside**, or **Manual partitioning**: an ext4
   partition with mount point `/` in the free space, and the existing EFI partition as `/boot/efi` **without**
   formatting it. **Erase disk** removes Windows.
4. The boot menu then lists Yathin OS and **Windows Boot Manager**. **Settings → Startup** picks which one
   starts by default, how long the menu shows, and has **Restart into Windows** for one start.

## Try it in VirtualBox

1. New → Name "Yathin OS", Type **Linux**, Version **Debian (64-bit)**.
2. Memory **4096 MB** or more, 2+ CPUs, a disk of **25 GB** or more.
3. Settings → Display → Graphics Controller **VMSVGA**, Video memory **128 MB**.
4. Settings → Storage → the empty optical drive → choose `yathinos-0.2.4-amd64.iso`.
5. Start it. To install, run **Install Yathin OS**, then remove the ISO when it's done.

(QEMU: `qemu-system-x86_64 -enable-kvm -m 4096 -smp 2 -cdrom yathinos-0.2.4-amd64.iso`)

## Google Chrome

Google doesn't allow Chrome to be shipped inside other operating systems, so Yathin OS comes with **Chromium**, the open-source browser Chrome is built from, as the default browser.
To get the real Chrome, click **Get Google Chrome** in the Welcome app or the app grid. It asks for your password, adds **Google's official apt repository** (`dl.google.com/linux/chrome/deb`), installs `google-chrome-stable`, and makes Chrome your default browser. Chrome then updates itself through normal system updates.

## Magic Cursor: how to use it

1. Press **Super+Shift+M** (Super is the Windows key). You can also use Yathin Settings → Magic Cursor → Try it now, or the Quick Settings toggle.
2. The screen dims. **Drag a box** around anything: text, a math problem, a chart, an error message, a picture.
3. A card appears with Yathin AI's explanation. Tap **Explain / Summarize / Translate / Solve**, or type a follow-up. **Esc** closes it.

Settings → Magic Cursor lets you turn it on or off, change the shortcut, pick the card theme (light, dark, or match system), the selection ring (rainbow glow, Material accent, or classic dashed), and the system pointer style.

*How it works:* only the box you draw is sent, to the Yathin AI Worker's free **vision** mode (`https://yathin-ai.yathinlooops.workers.dev`, the same no-login path the Yathin AI web app uses). You don't need an account or API key. Free use has a daily limit, and the card tells you when you reach it.

## Face Cursor: how to use it

1. Yathin Settings → **Face Cursor** → turn on **Use Face Cursor**, or use the Welcome app or the Quick Settings toggle.
2. Look straight at the screen. Where your head is now becomes the center of the screen (or press **Recenter**).
3. **Turn or tilt your head** to move the pointer. **Open your mouth** to click, or choose **a long blink** (about 0.4 s) under "Click by".
4. **Super+Esc** stops it instantly, from anywhere.

The settings cover speed, smoothing, click gesture, mouth sensitivity, blink length, absolute or relative movement, start at login, and a **live camera preview** that shows the tracked nose, mouth and eyes.
It runs **entirely on the laptop**: OpenCV and Google's open-source MediaPipe Face Mesh model run on the CPU, and nothing is uploaded. The pointer moves through a virtual input device (`/dev/uinput`), so it works on both Xorg and Wayland.

## Laptop keyboards and trackpads

The built-in keyboard and touchpad should work from the first boot on most 64-bit Intel and AMD laptops.
Tap-to-click is on everywhere; natural scrolling is on for Macs only (like macOS).

| Laptop | How it works |
|---|---|
| **Intel Macs with the T2 chip (2018–2020)**: MacBook Pro 2018–2020 (MacBookPro15,1–15,4 and 16,1–16,4), MacBook Air 2018–2020 (MacBookAir8,1, 8,2, 9,1), Mac mini 2018, iMac 2020, iMac Pro, Mac Pro 2019 | The keyboard, trackpad, Touch Bar keys and audio sit behind the T2 chip. Yathin OS builds the free t2linux `apple-bce` driver into the ISO and loads it at boot. Pick **Yathin OS (Mac with T2 chip)** in the boot menu. If it still doesn't respond (for example after a kernel update), plug in a USB keyboard and open **Yathin Settings → Hardware → Install Mac T2 support**. Before booting: in macOS Recovery → Startup Security Utility, choose *No Security* and *Allow booting from external media*, then hold **Option** at startup. Built-in Wi-Fi needs Apple's firmware (see [t2linux](https://wiki.t2linux.org/guides/wifi-bluetooth/)); use Ethernet or a USB Wi-Fi adapter until then. |
| **MacBook 2015–2017 (12-inch) and MacBook Pro 2016–2017** (MacBook8,1, 9,1, 10,1, MacBookPro13,x, 14,x) | SPI keyboard and trackpad (`applespi`), loaded early. |
| **Older Intel Macs (about 2008–2015)** | Internal USB keyboard (`hid-apple`, F-keys first) and trackpad (`bcm5974`). |
| **Apple Silicon Macs (M1, M2, M3, M4…)** | **Not supported.** Yathin OS is built for x86-64 (amd64) PCs and cannot boot on ARM Macs. |
| **Most laptops from 2016 on** (Dell, HP, Lenovo, ASUS, Acer, MSI, Microsoft Surface Laptop, Framework…) | I2C touchpads (`i2c-hid-acpi`, `hid-multitouch`, Intel LPSS/DesignWare I2C and the pin controllers for Skylake through Meteor Lake and AMD), in the startup image so they work on the live USB. |
| **Laptops whose touchpad talks through a sensor hub** (Intel ISH, AMD Sensor Fusion Hub) | `intel_ish_ipc`/`intel_ishtp_hid` and `amd_sfh`. |
| **Older laptops (PS/2)** | `i8042`/`atkbd`/`psmouse`; Synaptics touchpads get full multi-touch over SMBus (`synaptics_intertouch=1`), Elan over I2C (`elan_i2c`). If the keyboard or touchpad is dead, pick **Yathin OS (safe input mode)** in the boot menu (resets the PS/2 controller). |

**Yathin Settings → Hardware** shows your Mac model, whether it has a T2 chip, and which keyboard/touchpad
drivers are loaded.

## Notes and limitations

* **Session type:** the login screen uses **GNOME on Xorg** by default, so Magic Cursor can capture the screen right away. Magic Cursor also supports Wayland through the xdg-desktop-portal Screenshot API, but GNOME may ask for permission. To use Wayland, remove `WaylandEnable=false` from `/etc/gdm3/daemon.conf`. Face Cursor works on both.
* "Linked from GNOME Settings": GNOME Settings doesn't accept third-party panels, so Yathin Settings is its own app, sitting with the settings apps in the app grid and reachable from Quick Settings.
* Face Cursor needs a webcam and good, even light. Glasses and beards are usually fine. It hasn't been tested on many webcams yet.
* The ISO is around 2 GB because of GNOME, Chromium and the Face Cursor model.

## Build it yourself

Every push that changes `yathinos/**` runs `.github/workflows/yathinos-iso.yml`. It runs `build.sh` with live-build inside a `debian:bookworm` container, publishes the release, and boots the ISO in QEMU for screenshots.
Locally (Debian 12, as root): `sudo ./build.sh . /tmp/yos /tmp/yos/out`

```
yathinos/
  build.sh                     live-build config + build
  art/gen_art.py               wallpaper, GRUB, Plymouth, Calamares art (Pillow)
  config/package-lists/        Debian packages
  config/hooks/normal/         build-time setup (os-release, adw-gtk3, Face Cursor venv, Plymouth, Calamares branding)
  config/bootloaders/          live boot menus (GRUB + isolinux)
  config/includes.chroot/      files placed into the system
    usr/lib/yathinos/          the apps (Python, GTK4/libadwaita)
    etc/dconf/db/local.d/      the Android-like GNOME defaults
  tests/                       unit tests + headless screenshots
```

Free and open source. Yathin OS is not affiliated with Google, Android or Debian.
