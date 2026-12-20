/* Yathin OS Quick Settings toggles + the taskbar Wi-Fi icon (GNOME Shell 43/44). Part of Yathin Looops. */
const { GObject, GLib, Gio, St } = imports.gi;
const Main = imports.ui.main;
const PanelMenu = imports.ui.panelMenu;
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

/* Top bar Wi-Fi icon: shows the connection (signal / cable / off) and opens the Yathin Wi-Fi popup. */
const WifiButton = GObject.registerClass(
class WifiButton extends PanelMenu.Button {
    _init() {
        super._init(0.5, 'Yathin Wi-Fi', true);    // dontCreateMenu: a click opens the popup window
        this._icon = new St.Icon({ icon_name: 'network-wireless-symbolic', style_class: 'system-status-icon' });
        this.add_child(this._icon);
        this.accessible_name = 'Wi-Fi & Internet';
        this._client = null;
        this._ids = [];
        try {
            const NM = imports.gi.NM;
            NM.Client.new_async(null, (o, res) => {
                try {
                    this._client = NM.Client.new_finish(res);
                    for (const sig of ['notify::primary-connection', 'notify::wireless-enabled',
                                       'notify::connectivity', 'notify::state', 'active-connection-added',
                                       'active-connection-removed'])
                        this._ids.push(this._client.connect(sig, () => this._sync()));
                    this._sync();
                } catch (e) { logError(e); }
            });
        } catch (e) { logError(e); }
        this._timer = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 10, () => { this._sync(); return GLib.SOURCE_CONTINUE; });
    }
    _sync() {
        let icon = 'network-wireless-symbolic';
        try {
            const c = this._client;
            if (!c) { this._icon.icon_name = icon; return; }
            const pc = c.get_primary_connection();
            const type = pc ? pc.get_connection_type() : '';
            if (type === '802-3-ethernet') {
                icon = 'network-wired-symbolic';
            } else if (type === '802-11-wireless') {
                let strength = 80;
                for (const d of pc.get_devices()) {
                    if (d.get_active_access_point && d.get_active_access_point())
                        strength = d.get_active_access_point().get_strength();
                }
                icon = strength >= 75 ? 'network-wireless-signal-excellent-symbolic'
                    : strength >= 50 ? 'network-wireless-signal-good-symbolic'
                    : strength >= 30 ? 'network-wireless-signal-ok-symbolic'
                    : 'network-wireless-signal-weak-symbolic';
            } else if (!c.wireless_enabled) {
                icon = 'network-wireless-disabled-symbolic';
            } else {
                icon = 'network-wireless-offline-symbolic';
            }
        } catch (e) { logError(e); }
        this._icon.icon_name = icon;
    }
    vfunc_event(event) {
        const t = event.type();
        if (t === imports.gi.Clutter.EventType.BUTTON_RELEASE || t === imports.gi.Clutter.EventType.TOUCH_END) {
            run(['yathin-wifi']);
            return imports.gi.Clutter.EVENT_STOP;
        }
        return imports.gi.Clutter.EVENT_PROPAGATE;
    }
    destroy() {
        if (this._timer) { GLib.source_remove(this._timer); this._timer = 0; }
        if (this._client) this._ids.forEach(id => this._client.disconnect(id));
        this._ids = [];
        super.destroy();
    }
});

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
        this.wifi = makeToggle('Wi-Fi networks', 'network-wireless-symbolic', false);
        this.wifi.connect('clicked', () => { run(['yathin-wifi']); QuickSettingsMenu.menu.close(); });
        this.quickSettingsItems.push(this.wifi, this.magic, this.face, this.ai);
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

/* App grid / dock right-click: "Add to desktop" (copies the launcher to ~/Desktop for Desktop Icons NG). */
let AppMenuMod = null;
try { AppMenuMod = imports.ui.appMenu; } catch (e) { AppMenuMod = null; }
let _origSetApp = null;
function patchAppMenu() {
    if (!AppMenuMod || !AppMenuMod.AppMenu || _origSetApp) return;
    const proto = AppMenuMod.AppMenu.prototype;
    _origSetApp = proto.setApp;
    proto.setApp = function (app) {
        _origSetApp.call(this, app);
        try {
            if (!this._yosDesktop) {
                this._yosDesktop = this.addAction('Add to desktop', () => {
                    const a = this._app;
                    if (a && a.get_id()) run(['yathin-desktop-icon', 'add', a.get_id()]);
                });
            }
            this._yosDesktop.visible = !!(app && app.get_id());
        } catch (e) { logError(e); }
    };
}
function unpatchAppMenu() {
    if (AppMenuMod && _origSetApp) AppMenuMod.AppMenu.prototype.setApp = _origSetApp;
    _origSetApp = null;
}

class Extension {
    enable() {
        patchAppMenu();
        this._ind = new YathinIndicator();
        QuickSettingsMenu._indicators.add_child(this._ind);
        QuickSettingsMenu._addItems(this._ind.quickSettingsItems);
        try {
            this._wifi = new WifiButton();
            Main.panel.addToStatusArea('yathinos-wifi', this._wifi, 0, 'right');
        } catch (e) { logError(e); }
    }
    disable() {
        unpatchAppMenu();
        if (this._wifi) { this._wifi.destroy(); this._wifi = null; }
        if (this._ind) { this._ind.destroy(); this._ind = null; }
    }
}

function init() { return new Extension(); }
