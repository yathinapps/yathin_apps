# Third-party notices

Yathin Looops' own code, art and text are **All rights reserved** (see [LICENSE](LICENSE)). The third-party parts below are **not** covered by that notice and keep their own licenses. Nothing in Yathin Looops' LICENSE limits the rights these licenses give you.

| Component | Where | License |
|---|---|---|
| Nunito font (Vernon Adams) | `fonts/` | SIL Open Font License 1.1 (`fonts/OFL.txt`) |
| Blockly (Google) | `yathinai/robot/studio/blockly/`, `yathinos/config/includes.chroot/usr/share/yathinos/blocks/blockly/` | Apache-2.0 (LICENSE/NOTICE in those folders) |
| mediabunny, @mediabunny/aac-encoder (contains FFmpeg's AAC encoder) | `edizor/lib/` | MPL-2.0; FFmpeg parts LGPL-2.1-or-later (`edizor/lib/LICENSES.txt`) |
| CodeMirror 6, language packages, fflate | `sitefromscratch/vendor/cm6.js` | MIT (`sitefromscratch/vendor/README.md`) |
| @browserrun/sandrun | `sitefromscratch/vendor/sandrun/` | MIT (`LICENSE`, `THIRD_PARTY_NOTICES.md` there) |
| Tesseract.js / tesseract.js-core, English traineddata | `screenread/chrome-extension/lib/` | Apache-2.0 |
| three.js | `games/kart/`, `games/lasertag/` | MIT |
| Chart.js, chartjs-plugin-datalabels | `plantdoc/` | MIT |
| Fabric.js | `maker/fabric.min.js` | MIT |
| Electron (includes Chromium, Node.js and their bundled libraries) | Windows desktop apps built from `browser/`, `robotstudio-desktop/` and other Electron apps | MIT (Electron); Chromium BSD-3-Clause and others, listed in each app's `LICENSES.chromium.html` |
| npm packages installed at build time | `browser/package-lock.json`, `robotstudio-desktop/package-lock.json` | Each package's own license |
| StevenBlack hosts blocklist | downloaded into Yathin OS at build time | MIT |
| MediaPipe Face Mesh, OpenCV | used by Yathin OS face cursor | Apache-2.0 |
| Runtimes loaded from public CDNs (Pyodide, ruby.wasm, sql.js and others) | Site from Scratch, at run time | Each project's own license |

## Yathin OS

Yathin OS is built from **Debian 12** and other free and open-source software (the Linux kernel, GNU tools, GNOME, Calamares, live-build, GRUB, Chromium, Wine and many more). Those packages keep their upstream licenses (GPL, LGPL, MIT, BSD, Apache and others); each installed package's license is in `/usr/share/doc/<package>/copyright` inside Yathin OS. The corresponding source code for Debian packages is available from Debian (https://sources.debian.org/ and https://snapshot.debian.org/), and on request from support@yathinlooops.com for at least three years after each Yathin OS release.

Files in this repository that are adapted from GPL-licensed upstream projects stay under their upstream license, GPL-3.0-or-later unless the file says otherwise. These include:

- `yathinos/config/bootloaders/` (adapted from live-build defaults)
- `yathinos/config/includes.chroot/etc/calamares/` (Calamares configuration)
- `yathinos/config/includes.chroot/etc/grub.d/` (GRUB configuration scripts)
- any other file in `yathinos/` that says it is derived from, or contains, GPL code

Yathin OS' own programs and art (for example the Yathin apps in `yathinos/config/includes.chroot/usr/lib/yathinos/`, the Yathin OS brand art and wallpapers) are Yathin Looops content and All rights reserved, except where a file says otherwise.

## Earlier MIT copies

Copies of Yathin Looops code that were published under the MIT License before December 31, 2026 remain under the MIT License for whoever received them.

Questions: support@yathinlooops.com
