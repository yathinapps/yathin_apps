// Copies the Robot Studio web files the app carries into site/ (same paths as on yathinlooops.com).
const fs = require("fs"), path = require("path");
const repo = path.join(__dirname, ".."), out = path.join(__dirname, "site");
fs.rmSync(out, { recursive: true, force: true });
const items = ["yathinai/robot/studio", "yathinai/yai-signin.js", "looops-feedback.js", "migrate.js",
  "yathinai/robot/robot_firmware.ino", "yathinai/robot/yathin_robot.py", "yathinai/robot/yathin-robot-kit.zip"];
for (const it of items) {
  const src = path.join(repo, it);
  if (!fs.existsSync(src)) { console.log("skip (missing)", it); continue }
  fs.cpSync(src, path.join(out, it), { recursive: true, filter: s => !/[\\/]sw\.js$/.test(s) });
  console.log("bundled", it);
}
