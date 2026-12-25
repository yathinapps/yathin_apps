**Prism by Cue · Cue Prism 1.0.6**: a fast, private web browser by Yathin Looops. Created by Yathin Pedamallu.

What's new in 1.0.6
- New Cue Prism logo: four overlapping see-through rings in green, blue, cyan and purple with a glowing cyan ball, for the app icon (taskbar, dock, Start menu) and the new "Cue Prism" name logo. The new tab page now shows the logo above the name.
- New loading animation: while a page loads, the tab icon and the spot for the padlock in the address bar show the Prism rings with the ball travelling from ring to ring.
- When a page is slow to show anything (more than about half a second on its first load, or when leaving the new tab page), a big Prism loader sits in the middle of the window until the page appears.
- If your computer is set to reduce motion, Prism shows the still logo with a gentle fade in and out instead of the moving ball.
- 1.0.1 to 1.0.5 users get this update automatically.

What's new in 1.0.5
- Sign in with Google works again on Windows. Google blocks sign-in inside app windows ("Couldn't sign you in. This browser or app may not be secure"), so Prism now opens the sign-in page in your own web browser. Sign in there, and Prism picks it up right away; the browser tab says "You're signed in to Prism. You can close this tab." While Prism waits, a small window offers Open the page again and Cancel, and the wait ends by itself after 5 minutes.
- Your Google sign-in goes only to Prism on your own computer (127.0.0.1), and your Yathin AI session stays in Prism, never in a web page.
- 1.0.1 to 1.0.4 users get this update automatically.

What's new in 1.0.4
- Scam Guard no longer warns on Microsoft's own web addresses ending in .cloud.microsoft (Word, Excel, PowerPoint and OneNote on the web), so Docs Online, Sheets Online, Slides Online and Notes on Yathin OS open straight away. Typo-domains like icl0ud.com are still caught.
- 1.0.1 to 1.0.3 users get this update automatically.

What's new in 1.0.3
- Sign in with Google: the new profile button (next to the menu) signs you in with your Yathin AI account, the same Google account as Yathin AI on yathinlooops.pages.dev. Sign-in opens in a small window; the session stays on this computer (encrypted where the system allows).
- Guest mode: until you sign in, the new tab page and the profile menu show a small note, "You're in guest mode. Sign in to save wallpapers and settings.", with a Sign in button. You can dismiss it on the new tab page.
- New tab wallpapers (signed-in accounts): click Customize at the bottom right of the new tab page.
  - Colors: 300 solid colours in a palette grid, plus a custom colour picker.
  - Photos: 900 photographs (Lorem Picsum, Unsplash License) in categories: Warm, Soft, Sea & sky, Green, Bright, Dark, Black & white. The photo is downloaded once at your screen's resolution and kept on this computer, and the photographer is credited in the corner.
  - Make with Yathin AI: describe a wallpaper, pick a style (Photo, Painting, Anime, Minimal, Dreamy) and Yathin AI paints it for your screen, free. Kid-safe mode stays on for kids accounts (and accounts that haven't set their age), keeps pictures friendly and blocks unsafe words.
  - Your choice is saved per account on this computer. Guests see the picker locked with "Sign in to change wallpaper".
- 1.0.1 and 1.0.2 users get this update automatically.

What's new in 1.0.2
- New Cue Prism logo: a four-point star ribbon in orange, yellow, cyan and navy for the app icon (taskbar, dock, Start menu, tabs), and the new lowercase "cue prism" name logo with three colored dots on the new tab page, the About page and the Settings, History, Downloads and Bookmarks pages. Dark mode uses a light version of the name logo.
- Bookmark folders and editing:
  - Star a page (or press Ctrl+D) and a small popup lets you change the name, pick a folder (Bookmarks bar, Other bookmarks, or New folder…) or Remove it. Clicking a filled star opens the same popup.
  - Right-click a bookmark on the bar for Open in new tab, Edit (name and URL) and Delete. Right-click an empty part of the bar for Add folder.
  - Folders on the bar open a dropdown. Drag bookmarks to reorder them, or drop one onto a folder to move it inside.
  - The Bookmarks page (Ctrl+Shift+O) now has folders: rename and delete bookmarks, create, rename and delete folders, and move bookmarks between folders.
  - Your existing bookmarks move to the Bookmarks bar automatically.
- 1.0.1 users get this update automatically.

What's new in 1.0.1
- Google is now the default search engine for the address bar, the new tab page and the Yathin AI sidebar. DuckDuckGo, Bing and Brave stay selectable in Settings. Anyone still on the old DuckDuckGo default is moved to Google once.
- New tab: the search box reads "Search Google or type a URL", search result pages no longer show up in "Your top sites", and the Yathin Looops tile (with the real loop logo) is the store.
- Nine-dots launcher: "Open Yathin Looops →" goes straight to yathinlooops.pages.dev. The broken /store/ link is gone.
- Sites now see a plain Chrome user agent, so Google and other sites load their normal pages.
- The ad blocker never blocks Google (google.com, gstatic.com, googleapis.com, googleusercontent.com) or Yathin Looops.
- New flat prism icon.
- Automatic updates: Prism checks shortly after starting and every 6 hours. The Windows installer and the AppImage download updates quietly and show an "Update ready — Restart" bar; the portable, .deb and Mac builds show "Update available" with a link. Settings → About has a "Check for updates" button.

| Download | For |
|---|---|
| `CuePrism-Setup-1.0.6.exe` | Windows 10/11 installer (updates itself) |
| `CuePrism-Portable-1.0.6.exe` | Windows portable (no install) |
| `CuePrism-1.0.6.dmg` | macOS (Intel + Apple Silicon) |
| `CuePrism-1.0.6.AppImage` | Linux (any distro, x64, updates itself) |
| `cue-prism_1.0.6_amd64.deb` | Debian / Ubuntu / Yathin OS |

The apps are free and not code-signed, so Windows and macOS show a warning the first time you open them. See the [README](https://github.com/yathinapps/yathin_apps/tree/main/browser#readme) for the one-time steps.
