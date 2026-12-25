# Cue Prism

<img src="build/icons/256x256.png" width="96" align="right" alt="Prism icon">

**Prism** is the web browser from **Cue**, part of [Yathin Looops](https://yathinlooops.pages.dev/).
*Cue Prism · by Yathin Looops · Created by Yathin Pedamallu*

Prism uses the Chromium engine, so websites work just like they do in Chrome. It runs on **Windows, macOS and Linux**, ships inside **Yathin OS**, and is completely free.

## What's inside

- **A familiar, Material You design**: tabs, back/forward/reload, an address bar that searches or opens URLs, bookmarks and a bookmarks bar, history, a downloads manager, incognito windows, zoom, find-in-page and print. Light and dark themes follow your system, and the font is Roboto.
- **Search your way**: Google by default, with DuckDuckGo, Bing or Brave available in Settings.
- **New tab page** with Yathin Looops, Yathin AI, Game Center, Destin Time and the Store, plus your most-visited sites.
- **Sign in with Google** using your Yathin AI account (the same account as Yathin AI on yathinlooops.pages.dev). Sign-in opens in your own web browser (Google blocks sign-in inside app windows) and hands the result back to Prism over 127.0.0.1 only. Without an account Prism runs in **guest mode**.
- **New tab wallpapers** for signed-in accounts: 300 solid colours plus a custom colour, 900 photos (Lorem Picsum, Unsplash License, photographer credited) in categories, or **Make with Yathin AI** from a description (free, kid-safe for kids accounts). Saved per account on this computer.
- **Nine-dots apps launcher** with every Yathin Looops app one click away.
- **Yathin AI sidebar** ✨ to chat, ask about the page you're reading, or have it explain a screenshot of the tab.
- **Built-in protection that works offline**:
  - Blocks known malware and phishing sites using lists bundled into the app at build time.
  - **Scam Guard** warns about look-alike brand domains (like `paypa1.com`), punycode tricks, raw IP addresses, and login forms on suspicious domain endings. You can go back or continue anyway.
  - Ad and tracker blocker, which you can switch on or off.
  - Automatic HTTPS upgrade when a site supports it.
- **Private by design**: your data stays in your normal app-data folder on your own computer. Incognito windows keep nothing after you close them.

## Download

Get the latest version from the **[Cue Prism 1.0.6 release](https://github.com/yathinapps/yathin_apps/releases/tag/cue-prism-v1.0.6)**.

| Your computer | File |
|---|---|
| Windows 10 / 11 (installer) | `CuePrism-Setup-1.0.6.exe` |
| Windows (portable, no install) | `CuePrism-Portable-1.0.6.exe` |
| macOS (Intel and Apple Silicon) | `CuePrism-1.0.6.dmg` |
| Linux (any distro) | `CuePrism-1.0.6.AppImage` |
| Debian / Ubuntu / Yathin OS | `cue-prism_1.0.6_amd64.deb` |

## Opening Prism the first time

Prism is free, so it isn't signed with a paid certificate. Your computer will ask you to confirm the first time you open it. That's normal.

### Windows: "Windows protected your PC" (SmartScreen)
1. Run `CuePrism-Setup-1.0.6.exe` (or the portable `.exe`).
2. When the blue SmartScreen box appears, click **More info**.
3. Click **Run anyway**.

### macOS: "Prism can't be opened because it is from an unidentified developer"
1. Open the `.dmg` and drag **Cue Prism** into **Applications**.
2. In Applications, **right-click** (or Control-click) **Cue Prism** and choose **Open**.
3. Click **Open** in the dialog. You only need to do this once.

If macOS says the app "is damaged", open Terminal and run:
`xattr -dr com.apple.quarantine "/Applications/Cue Prism.app"`.
On newer macOS versions you can also go to **System Settings → Privacy & Security** and click **Open Anyway**.

### Linux
- **AppImage**: `chmod +x CuePrism-1.0.6.AppImage && ./CuePrism-1.0.6.AppImage` (some distros need `libfuse2`).
- **.deb**: `sudo apt install ./cue-prism_1.0.6_amd64.deb`, then open **Prism** from your apps menu.

## Make Prism your default browser
Go to **⋮ → Prism settings → Default browser → Make default**. On Windows, this opens *Settings → Default apps*, where you pick **Prism** as your web browser.

## Keyboard shortcuts
| Action | Windows / Linux | macOS |
|---|---|---|
| New tab / window / incognito | Ctrl+T / Ctrl+N / Ctrl+Shift+N | ⌘T / ⌘N / ⌘⇧N |
| Close tab / reopen closed tab | Ctrl+W / Ctrl+Shift+T | ⌘W / ⌘⇧T |
| Address bar | Ctrl+L, Alt+D, F6 | ⌘L |
| Find in page | Ctrl+F | ⌘F |
| Zoom in / out / reset | Ctrl+= / Ctrl+- / Ctrl+0 | ⌘= / ⌘- / ⌘0 |
| Bookmark page | Ctrl+D | ⌘D |
| History / Downloads | Ctrl+H / Ctrl+J | ⌘Y / ⌘J |
| Yathin AI sidebar | Ctrl+Shift+Y | ⌘⇧Y |
| Print | Ctrl+P | ⌘P |

## For developers

```bash
cd browser
npm install
npm run fetch-lists                 # download the protection lists into data/
node scripts/fetch-app-icons.js     # download Yathin Looops app icons
npm start                           # run Prism
npm run smoke                       # headless test: screenshots into shots/
npx electron-builder --linux        # or --win / --mac
```

Builds and releases run automatically in GitHub Actions (`.github/workflows/yathin-browser.yml`) whenever something in `browser/` changes.

---
Made by Yathin Pedamallu · Part of [Yathin Looops](https://yathinlooops.pages.dev/)
