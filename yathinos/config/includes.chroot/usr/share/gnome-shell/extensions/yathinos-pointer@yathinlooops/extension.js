/* Yathin OS Click Highlight: a ring flashes where a mouse button goes down (any app, X11 session).
 * Switched on in Settings > Pointer & Easy Access (GSettings org.yathinos.pointer click-highlight).
 * The X11 shell doesn't see clicks on app windows, so while it is on this reads the pointer's button state
 * every 25 ms (global.get_pointer(); nothing runs while it is off). The ring is stepped by its own timer, so it
 * shows even with animations turned off. GNOME Shell 43/44 (legacy imports).
 * Yathin OS 0.2.8 · Created by Yathin Pedamallu · Part of Yathin Looops
 */
const { Clutter, Gio, GLib, St } = imports.gi;
const Main = imports.ui.main;

const BUTTONS = Clutter.ModifierType.BUTTON1_MASK | Clutter.ModifierType.BUTTON2_MASK |
    Clutter.ModifierType.BUTTON3_MASK;
const SIZE = 56;

class Extension {
    constructor() {
        this._settings = null;
        this._poll = 0;
        this._down = false;
        this._rings = new Set();
    }

    enable() {
        try {
            this._settings = new Gio.Settings({ schema_id: 'org.yathinos.pointer' });
        } catch (e) {
            log(`Yathin OS Click Highlight: no settings schema (${e})`);
            return;
        }
        this._changedId = this._settings.connect('changed', () => this._sync());
        this._sync();
    }

    disable() {
        this._stop();
        if (this._settings && this._changedId)
            this._settings.disconnect(this._changedId);
        this._settings = null;
        this._changedId = 0;
        for (const r of this._rings) {
            if (r.timer)
                GLib.source_remove(r.timer);
            r.actor.destroy();
        }
        this._rings.clear();
    }

    _sync() {
        if (this._settings.get_boolean('click-highlight'))
            this._start();
        else
            this._stop();
    }

    _start() {
        if (this._poll)
            return;
        this._down = false;
        this._poll = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 25, () => {
            const [x, y, mods] = global.get_pointer();
            const down = (mods & BUTTONS) !== 0;
            if (down && !this._down)
                this._ring(x, y);
            this._down = down;
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stop() {
        if (this._poll)
            GLib.source_remove(this._poll);
        this._poll = 0;
    }

    _ring(x, y) {
        let col = this._settings.get_string('highlight-color');
        if (!/^#[0-9a-fA-F]{6}$/.test(col))
            col = '#8e6cff';
        const actor = new St.Widget({
            style: `border: 4px solid ${col}; border-radius: ${SIZE / 2}px; background-color: ${col}33;`,
            width: SIZE, height: SIZE, reactive: false,
        });
        actor.set_pivot_point(0.5, 0.5);
        actor.set_position(x - SIZE / 2, y - SIZE / 2);
        Main.layoutManager.uiGroup.add_child(actor);
        const r = { actor, step: 0, timer: 0 };
        this._rings.add(r);
        r.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
            r.step++;
            const t = r.step / 22;                    // ~350 ms
            actor.set_scale(0.35 + 0.85 * t, 0.35 + 0.85 * t);
            actor.opacity = Math.max(0, Math.round(255 * (1 - t)));
            if (t >= 1) {
                actor.destroy();
                this._rings.delete(r);
                r.timer = 0;
                return GLib.SOURCE_REMOVE;
            }
            return GLib.SOURCE_CONTINUE;
        });
    }
}

function init() {
    return new Extension();
}
