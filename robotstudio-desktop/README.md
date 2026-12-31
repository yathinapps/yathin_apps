# Robot Studio desktop app (Microsoft Store)

The real Windows app of [Robot Studio](https://yathinlooops.com/yathinai/robot/studio/), made by Yathin Pedamallu,
a 10-year-old developer, as part of Yathin Looops.

- Built with Electron (MIT, third-party). Robot Studio itself is © 2026 Yathin Looops, all rights reserved. Robot Studio's files are bundled inside the app (`node bundle.js` copies them into `site/`),
  served at their normal address so saved programs, Yathin AI and sign-in work the same as on the website.
- Its own engine gives USB (Web Serial, WebUSB, WebHID) and Bluetooth (Web Bluetooth) robots, with an in-app picker
  (`preload.js`) for the device-chooser events (`select-serial-port`, `select-usb-device`, `select-hid-device`,
  `select-bluetooth-device`). A robot you pick once is remembered.
- Internet is only used for Yathin AI (AI helper), Google sign-in, fonts and picture search.
- No self-update, no copying itself, no shortcuts of its own: install and updates come from the Microsoft Store.

Built, smoke-tested and packed as MSIX by `.github/workflows/robotstudio-desktop.yml` (`--smoke <dir>` runs the CI test).
The website's one-file `RobotStudio.exe` lives in `robotstudio-windows/` and is separate.
