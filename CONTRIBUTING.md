# Contributing to Yathin Looops

Thanks for wanting to help! 🎉

Yathin Looops is a set of free apps, games, Chrome extensions, Yathin AI and Yathin OS, made by **Yathin Pedamallu, a 10-year-old developer**. The apps are free to use. The code, art and text are © 2026 Yathin Pedamallu / Yathin Looops, **All rights reserved** ([LICENSE](LICENSE)). The live site is **https://yathinlooops.com/**.

> **Contributions are by invitation only** (since December 31, 2026). Unsolicited pull requests are closed. If you would like to help, email support@yathinlooops.com. The steps below are for invited collaborators.

## Run the site on your computer

The site is plain static HTML, CSS and JavaScript. There is no build step.

```bash
git clone https://github.com/yathinapps/yathin_apps.git
cd yathin_apps
python3 -m http.server 8000
```

Then open http://localhost:8000/ in your browser. Some AI features need a free Gemini key or sign-in, but most pages and every game work offline like this.

## Where things live

Each app has its own folder with an `index.html`:

| Folder | What it is |
| --- | --- |
| `index.html`, `hark.css`, `hark.js` | The hub page (home page) and shared styles |
| `games/` | Game Center: `2048`, `blockblaster`, `colortiles`, `homerun`, `kart`, `lasertag`, `mazemuncher`, `memory`, `minesweeper`, `popcorn`, `snake`, `solitaire`, `tictactoe` |
| `dinorun/`, `finko/` | Dino Run and Finko the robot pet |
| `yathinai/`, `yathinai-next/` | Yathin AI |
| `os/`, `yathinos/`, `yathinos-setup/` | Yathin OS page, the OS build files, and the Windows setup |
| `browser/` | Cue Prism browser |
| `quizlooop/`, `studybuddy/`, `maker/`, `edizor/`, `smartcanvas/`, `shopncode/`, `tripready/`, `textlift/`, `pettranslator/`, `destin/`, `natureid/`, `sitefromscratch/` | Web apps |
| `screenread/`, `snapkit/`, `focusshield/` | Chrome extensions (each has its extension inside) |
| `magiccursor/`, `facevoice/`, `classview/`, `fridgechef/`, `plantdoc/`, `finko-windows/`, … | Windows apps (`*-windows/` holds the desktop code) |
| `brickbuilder/`, `whattowear/`, `fixitcam/`, `android/` | Android apps |
| `faq/`, `privacy/`, `changelog/`, `press/`, `code-signing/` | Info pages |
| `functions/` | Small Cloudflare Pages functions |
| `.github/workflows/` | Builds for Windows, Android, Yathin OS and the store |

## Report a bug or ask for a feature

- Open a [GitHub issue](https://github.com/yathinapps/yathin_apps/issues/new/choose) and pick the bug or feature template.
- Or email **support@yathinlooops.com**.

Please say which app, what you did, what you expected, and what happened. A screenshot helps a lot.

## Send a pull request

1. Fork the repo and make a branch: `git checkout -b fix-minesweeper-help`.
2. Make a small, focused change. One fix per pull request is perfect.
3. Test it locally with `python3 -m http.server` (try a phone-sized window too).
4. Commit with a clear message, push, and open a pull request. Say what you changed and why, and link the issue (`Fixes #12`).

We'll review it as soon as we can and may suggest small changes. That's normal!

## Kind rules

- **Be kind.** Kids use these apps and help build them. Keep words, pictures and content friendly for everyone. See the [Code of Conduct](CODE_OF_CONDUCT.md).
- **No trackers, no ads, no selling data.** Don't add analytics, ad scripts or anything that follows people around.
- **Keep it free.** No paywalls, sign-up walls or paid-only features.
- **Keep it light.** Plain HTML/CSS/JS is preferred. Ask in an issue before adding a big library.
- **Ownership.** By sending an invited pull request, you agree that Yathin Pedamallu / Yathin Looops may use, change and publish your contribution as part of Yathin Looops under its All rights reserved license. Only add code, images or sounds you're allowed to share, and keep third-party licenses (see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)).

Thank you for helping make Yathin Looops better! 💙
