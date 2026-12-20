/* Yathin OS Lock Screen: the lock screen gets the sign-in screen's background and logo
 * instead of the blurred wallpaper. Runs in the "user" and "unlock-dialog" session modes, so it
 * stays active while the screen is locked. GNOME Shell 43/44 (legacy imports).
 * Yathin OS · Created by Yathin Pedamallu · Part of Yathin Looops
 */
const { Clutter, Gio, St } = imports.gi;
const Main = imports.ui.main;
const UnlockDialog = imports.ui.unlockDialog.UnlockDialog;

const BG = '/usr/share/yathinos/login/login-bg.jpg';
const LOGO = '/usr/share/yathinos/login/login-logo.png';
const LOGO_W = 281;     // login-logo.png is 281 x 64 (art/gen_login.py)

let _orig = null;

function _brandedBackground(monitorIndex) {
    const monitor = Main.layoutManager.monitors[monitorIndex];
    const widget = new St.Widget({
        style_class: 'screen-shield-background yathinos-lock-background',
        style: `background-color: #0b1230; background-image: url("file://${BG}");` +
               ' background-size: cover; background-position: center; background-repeat: no-repeat;',
        x: monitor.x,
        y: monitor.y,
        width: monitor.width,
        height: monitor.height,
    });
    if (Gio.File.new_for_path(LOGO).query_exists(null)) {
        // the sign-in screen's logo, bottom centre at 48 px high
        const logo = new St.Widget({
            style: `background-image: url("file://${LOGO}"); background-size: contain;` +
                   ` background-repeat: no-repeat; width: ${LOGO_W * 0.75}px; height: 48px;`,
            opacity: 235,
            x_expand: true,
            y_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            y_align: Clutter.ActorAlign.END,
        });
        const bin = new St.Bin({ child: logo, style: 'padding-bottom: 36px;' });
        bin.set_size(monitor.width, monitor.height);
        widget.add_child(bin);
    }
    // no 'blur' effect: _updateBackgroundEffects() skips widgets without one
    this._backgroundGroup.add_child(widget);
}

class Extension {
    enable() {
        if (_orig)
            return;
        _orig = UnlockDialog.prototype._createBackground;
        UnlockDialog.prototype._createBackground = _brandedBackground;
    }

    disable() {
        // Kept while locked (unlock-dialog mode); restored when the extension is really turned off.
        if (_orig) {
            UnlockDialog.prototype._createBackground = _orig;
            _orig = null;
        }
    }
}

function init() {
    return new Extension();
}
