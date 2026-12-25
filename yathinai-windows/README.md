# Yathin AI for Windows

A small one-file app (`YathinAI.exe`, about 1.4 MB) that opens [Yathin AI](https://yathinlooops.pages.dev/yathinai/)
in its own window. Made by Yathin Pedamallu, a 10-year-old, as part of Yathin Looops.

**Get it:** https://github.com/yathinapps/yathin_apps/releases/download/yathinai-windows/YathinAI.exe
Open it, click **More info**, then **Run anyway**.

- No installer, no admin. The first run copies the app to `%LOCALAPPDATA%\YathinAI\YathinAI.exe` and adds
  "Yathin AI" to the Start menu and the desktop (once; delete a shortcut and it stays deleted).
- Stays signed in: the page's data lives in `%LOCALAPPDATA%\YathinAI\WebView2`.
- Links to other sites open in your normal browser. Google sign-in opens in a small app window, with
  "Use your web browser instead" as a backup (it uses `/yathinai/app-signin` and a one-time 127.0.0.1 listener).
- Updates itself: on start (and every 6 hours) it reads `YathinAI.version.txt` on the `yathinai-windows` release,
  downloads a newer `YathinAI.exe`, checks its SHA-256, swaps it in and restarts (or shows a Restart bar if
  you're already using it).
- Opening it again just brings the open window to the front.
- If the built-in web engine (WebView2 Runtime) is missing, it installs it for the current user, once.
- Log: `%LOCALAPPDATA%\YathinAI\app.log`.

To remove it: close it, delete `%LOCALAPPDATA%\YathinAI` and the two "Yathin AI" shortcuts.

Built and tested on a Windows runner by `.github/workflows/yathinai-windows.yml` (C#, .NET Framework 4.6.2,
WinForms + the WebView2 SDK embedded in the exe). The release is never marked Latest.
