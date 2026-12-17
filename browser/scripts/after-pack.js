// Ad-hoc sign the final macOS app (free, no certificate) so it can launch on Apple Silicon.
const { execFileSync } = require('child_process');
const path = require('path');
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  // Arch enum: x64=1, arm64=3, universal=4. Intermediate x64/arm64 builds are merged, so only sign the result.
  if (context.arch !== 4) return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  try {
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
    console.log('ad-hoc signed', app);
  } catch (e) {
    console.warn('ad-hoc signing skipped:', e.message);
  }
};
