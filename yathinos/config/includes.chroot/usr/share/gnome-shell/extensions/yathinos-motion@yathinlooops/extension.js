/* Yathin OS Motion: animations in virtual machines.
 *
 * GNOME Shell 43 turns every animation off when the screen is drawn in software (llvmpipe), which is what
 * VirtualBox (VMSVGA with 3D off), QEMU and other virtual machines without 3D give it: main.js AnimationsSettings
 * calls St.Settings.inhibit_animations() when !global.backend.is_rendering_hardware_accelerated(). That also
 * reaches the apps: the shell's AnimationsEnabled (org.gnome.Shell.Introspect) goes false, gnome-settings-daemon
 * hands it to every app as XSETTINGS Gtk/EnableAnimations = 0, so GTK apps (Yathin AI, Welcome, Settings) stop
 * animating and Chromium/Electron browsers (Cue Prism, Chromium, Firefox) report prefers-reduced-motion: reduce.
 * Window, Activities and app grid animations, the Yathin AI orb and Prism's loader all freeze.
 *
 * This takes back the shell's software-rendering inhibit only (once, and only when it was applied), so the
 * user's own switch still wins: Settings > Accessibility > Enable Animations (org.gnome.desktop.interface
 * enable-animations) off keeps everything still. Machines with one CPU keep animations off (too slow).
 * Runs in "user" and "unlock-dialog" so locking the screen does not flip it. GNOME Shell 43/44 (legacy imports).
 * Yathin OS 0.2.8 · Created by Yathin Pedamallu · Part of Yathin Looops
 */
const { GLib, St } = imports.gi;

let _released = false;

function _softwareRendering() {
    try {
        return !global.backend.is_rendering_hardware_accelerated();
    } catch (e) {
        return false;
    }
}

class Extension {
    enable() {
        if (_released || !_softwareRendering())
            return;
        if (GLib.get_num_processors() < 2) {
            log('Yathin OS Motion: software rendering on 1 CPU, animations stay off');
            return;
        }
        St.Settings.get().uninhibit_animations();
        _released = true;
        log('Yathin OS Motion: software rendering, animations kept on');
    }

    disable() {
        if (!_released)
            return;
        St.Settings.get().inhibit_animations();
        _released = false;
    }
}

function init() {
    return new Extension();
}
