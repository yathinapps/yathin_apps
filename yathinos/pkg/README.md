# Yathin OS update channel

Installed Yathin OS systems get Yathin's own changes through **Yathin Settings > Update** (apt), with no new
ISO. Nothing updates in the background: the Debian security updates (unattended-upgrades) only take Debian's
security archive, and the Yathin repo is only read when someone presses Update.

| | |
|---|---|
| `yathinos-core` | every git-tracked file in `config/includes.chroot`, except the /etc files build hooks rewrite (`/etc/xdg/mimeapps.list`, `/etc/xdg/gnome-mimeapps.list`, `/etc/dconf/db/local.d/00-yathinos`). Files under /etc are conffiles. |
| `yathinos-extras` | metapackage, `Depends:` = `extras.list`. Add a Debian package there when a new version needs it. |
| version | `VERSION` in `usr/lib/yathinos/yathinos_common.py` + `.` + UTC time of the HEAD commit (`0.2.1.202612200104`). Bump `VERSION` for a release; every push is newer anyway. |
| repo | flat, signed: `deb [signed-by=/usr/share/keyrings/yathinos-updates.gpg] https://github.com/yathinapps/yathin_apps/releases/download/yathinos-apt/ ./` (`/etc/apt/sources.list.d/yathinos.sources`) |
| key | ed25519 `888500A046EBAD6BF65538AFACC87AECE1C44BFF`, private half only in the repo secret `YATHIN_APT_KEY_V2` |
| publish | `.github/workflows/yathinos-apt.yml` (push to main touching `yathinos/**`, or Run workflow). Commits with `[skip ci]` do not trigger it; run it by hand after them. |
| Update button | `pkexec /usr/lib/yathinos/system-update check|apply` (polkit `org.yathinos.update`). `apply` runs `apt-get --with-new-pkgs upgrade` (keeps local config edits) and prints `Yathin OS updated to X. Restart apps to see changes.` plus KEY=value lines. |

Rules for changes that should reach installed systems:
- New dconf defaults go in a NEW file in `/etc/dconf/db/local.d/` (00-yathinos is not packaged). postinst runs `dconf update`.
- A new systemd unit with an `[Install]` section is enabled once, the first time a package ships it.
- Changes to modprobe/modules-load/initramfs/plymouth files run `update-initramfs -u`; GRUB files run `update-grub` (not on the live USB).
- Hook-only steps (packages installed by hooks, generated art) do not reach installed systems; put packages in `extras.list`.

Files: `build-core-deb.sh` (debs), `debian/postinst`, `debian/postrm`, `make-repo.sh` (signed flat repo),
`publish-release.py` (release assets), `test-repo.sh` (end-to-end test, root in a Debian 12 container).
ISO: `build.sh` builds the debs; hook `0050-core-pkg` registers yathinos-core with dpkg (identical files),
hook `9900-core-pkg-finish` installs yathinos-extras, turns the apt source on and re-runs the postinst.
