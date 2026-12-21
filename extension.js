// SPDX-License-Identifier: GPL-3.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Shortcut} from './settings.js';
import {WindowState} from './window.js';

export default class PinkyExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._windows = new Map();
        this._bindings = [];

        const seat = global.stage.get_context().get_backend().get_default_seat();
        this._keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        global.display.connectObject(
            'window-created', (_display, win) => this._track(win),
            'grab-op-begin', (_display, win) => this._cancelGrab(win),
            'workareas-changed', () => this._workAreasChanged(),
            this);
        Main.layoutManager.connectObject('monitors-changed',
            () => this._unpinAll('Display layout changed'), this);

        // Mutter keeps the above flag across screen locks and extension reloads.
        for (const win of global.display.list_all_windows())
            this._track(win);

        const focused = () => this._windows.get(global.display.focus_window);
        this._bind(Shortcut.PIN, () => focused()?.togglePin());
        this._bind(Shortcut.ABOVE, () => focused()?.toggleAbove());
        this._bind(Shortcut.UNPIN_ALL, () => this._unpinAll());
    }

    disable() {
        for (const name of this._bindings)
            Main.wm.removeKeybinding(name);
        this._bindings = null;
        Main.layoutManager.disconnectObject(this);
        global.display.disconnectObject(this);
        for (const state of this._windows.values())
            state.destroy();
        this._windows.clear();
        this._keyboard = null;
        this._settings = null;
    }

    _bind(name, handler) {
        // Mutter indexes bindings by name across all extensions.
        const action = Main.wm.addKeybinding(name, this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, Shell.ActionMode.NORMAL, handler);
        if (action !== Meta.KeyBindingAction.NONE)
            this._bindings.push(name);
        else
            Main.notify('Pinky could not register a shortcut', name);
    }

    _track(win) {
        const state = new WindowState(win, this._settings, () => this._windows.delete(win));
        this._windows.set(win, state);
    }

    _cancelGrab(win) {
        if (!this._windows.get(win)?.pinned)
            return;

        // Escape uses Mutter's native cancellation path for keyboard and pointer grabs.
        const time = GLib.get_monotonic_time();
        this._keyboard.notify_keyval(time, Clutter.KEY_Escape, Clutter.KeyState.PRESSED);
        this._keyboard.notify_keyval(time, Clutter.KEY_Escape, Clutter.KeyState.RELEASED);
    }

    _unpinAll(reason = null) {
        let count = 0;
        for (const state of this._windows.values()) {
            if (state.pinned) {
                state.unpin();
                count++;
            }
        }
        if (count)
            Main.notify('All windows unlocked', reason ?? `${count} window${count > 1 ? 's' : ''}`);
    }

    _workAreasChanged() {
        let released = false;
        for (const state of this._windows.values()) {
            if (state.workAreaChanged()) {
                state.unpin();
                released = true;
            }
        }
        if (released)
            Main.notify('Windows unlocked', 'Desktop work area changed');
    }
}
