# Yathin OS Setup (one-click for PCs)

`YathinOSSetup.exe`: download, open, (SmartScreen: **More info** → **Run anyway**), done.

What it does, in one friendly window with a big progress bar:

1. Checks the PC: 64-bit Windows 10/11, Intel/AMD (not ARM), memory, CPU virtualization
   (plain-language BIOS/UEFI steps if it's off), Hyper-V / WSL 2 / Memory integrity (explains, offers buttons
   that open the right settings page, never changes security settings), ~30 GB free.
2. Installs VirtualBox if it isn't there (or is older than 7): newest stable from download.virtualbox.org,
   checked against its SHA256SUMS, plus the VC++ 2015-2022 x64 runtime when missing. This is the only step
   that asks Windows for admin rights: one UAC prompt, via a second copy of setup started with "runas".
   Setup itself runs as the signed-in user so the virtual machine belongs to them.
3. Downloads the newest `yathinos-*-amd64.iso` from release `yathinos-v0.1` (GitHub API → SHA-256 from the
   asset digest or `.sha256` file; falls back to the ISO baked in at build time, see `src/BuildInfo.cs`)
   into `%LOCALAPPDATA%\YathinOS`, with resume and retries, and checks the SHA-256.
4. Builds the "Yathin OS" VM with VBoxManage (2 CPUs or half the cores, 4096 MB or less on small PCs,
   VMSVGA 128 MB, NAT, HDA audio, USB tablet, 25 GB dynamic VDI on SATA port 0 then the ISO as DVD;
   boot order disk → DVD) in `%LOCALAPPDATA%\YathinOS\VMs`, or reuses it (new ISO → swaps the DVD).
5. Copies itself to `%LOCALAPPDATA%\YathinOS\YathinOS.exe` and adds "Yathin OS" shortcuts (desktop +
   Start menu) that run `YathinOS.exe --start` (just starts the VM; repairs with full setup if needed).
6. Starts the VM.

Re-runs are safe; Cancel keeps downloads; errors show a "Try again" button. Log: `%LOCALAPPDATA%\YathinOS\setup.log`.

Options (mostly for CI): `--headless`, `--no-start`, `--start-type headless`, `--data-dir`, `--min-free-gb`,
`--no-shortcuts`, `--auto-close N`, `--screenshot file.png`, `--force-helper`.

Built and tested by `.github/workflows/yathinos-setup.yml` on a GitHub Windows runner; it uploads
`YathinOSSetup.exe` (+ `.sha256`) to the `yathinos-v0.1` release, also after every "Yathin OS ISO" run.

Made by Yathin Pedamallu, a 10-year-old. Part of Yathin Looops. VirtualBox is a trademark of Oracle.
