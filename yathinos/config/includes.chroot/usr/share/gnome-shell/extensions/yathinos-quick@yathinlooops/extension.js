/* Yathin OS Quick Settings toggles (GNOME Shell 43/44). Part of Yathin Looops. */
const { GObject, GLib, Gio } = imports.gi;
const Main = imports.ui.main;
const QuickSettings = imports.ui.quickSettings;
const QuickSettingsMenu = Main.panel.statusArea.quickSettings;
const Config = imports.misc.config;

function run(argv) {
    try { GLib.spawn_async(null, argv, null, GLib.SpawnFlags.SEARCH_PATH, null); } catch (e) { logError(e); }
}
function readJSON(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        if (ok) return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) { }
    return null;
}
function faceRunning() {
    const p = GLib.build_filenamev([GLib.get_user_runtime_dir(), 'yathin-face-cursor.pid']);
    try {
        const [ok, bytes] = GLib.file_get_contents(p);
        if (!ok) return false;
        const pid = new TextDecoder().decode(bytes).trim();
        return GLib.file_test('/proc/' + pid, GLib.FileTest.EXISTS);
    } catch (e) { return false; }
}
function magicOn() {
    const s = readJSON(GLib.build_filenamev([GLib.get_user_config_dir(), 'yathinos', 'settings.json']));
    return !s || s.magic_enabled !== false;
}

function makeToggle(label, icon, toggleMode) {
    const props = { iconName: icon, toggleMode: toggleMode };
    // GNOME 43 uses "label", GNOME 44+ uses "title"
    if (Config.PACKAGE_VERSION.startsWith('43')) props.label = label; else props.title = label;
    return new QuickSettings.QuickToggle(props);
}

const YathinIndicator = GObject.registerClass(
class YathinIndicator extends QuickSettings.SystemIndicator {
    _init() {
        super._init();
        this.magic = makeToggle('Magic Cursor', 'yathin-magic-cursor-symbolic', true);
        this.magic.checked = magicOn();
        this.magic.connect('clicked', () => run(['yathin-settings', '--magic', this.magic.checked ? 'on' : 'off']));
        this.face = makeToggle('Face Cursor', 'yathin-face-cursor-symbolic', true);
        this.face.checked = faceRunning();
        this.face.connect('clicked', () => run(['yathin-face-cursor', this.face.checked ? '--start' : '--stop']));
        this.ai = makeToggle('Yathin AI', 'yathin-ai-symbolic', false);
        this.ai.connect('clicked', () => { run(['yathin-ai']); QuickSettingsMenu.menu.close(); });
        this.quickSettingsItems.push(this.magic, this.face, this.ai);
        this._openId = QuickSettingsMenu.menu.connect('open-state-changed', (m, open) => {
            if (open) { this.face.checked = faceRunning(); this.magic.checked = magicOn(); }
        });
    }
    destroy() {
        if (this._openId) QuickSettingsMenu.menu.disconnect(this._openId);
        this.quickSettingsItems.forEach(i => i.destroy());
        super.destroy();
    }
});

class Extension {
    enable() {
        this._ind = new YathinIndicator();
        QuickSettingsMenu._indicators.add_child(this._ind);
        QuickSettingsMenu._addItems(this._ind.quickSettingsItems);
    }
    disable() {
        if (this._ind) { this._ind.destroy(); this._ind = null; }
    }
}

function init() { return new Extension(); }
