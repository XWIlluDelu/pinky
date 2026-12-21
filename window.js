// SPDX-License-Identifier: GPL-3.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

function fitsSizeLimits(win, pin) {
    // Mutter applies size hints to the client, excluding server decorations.
    if (pin.fullscreen)
        return true;
    const r = win.frame_rect_to_client_rect(pin.rect);
    const [, minWidth, minHeight] = win.get_min_size();
    const [, maxWidth, maxHeight] = win.get_max_size();
    if (r.width < minWidth || r.height < minHeight)
        return false;
    return pin.maximized === Meta.MaximizeFlags.BOTH ||
        ((!maxWidth || r.width <= maxWidth) && (!maxHeight || r.height <= maxHeight));
}

export class WindowState {
    _frame = null;
    _pin = null;

    constructor(win, settings, onClose) {
        this._win = win;
        this._settings = settings;
        win.connectObject(
            'notify::above', () => this._syncFrame(),
            'notify::window-type', () => this._syncType(),
            'unmanaging', () => {
                this.destroy();
                onClose();
            }, this);
        this._syncFrame();
    }

    destroy() {
        this._releasePin();
        this._win.disconnectObject(this);
        this._removeFrame();
    }

    get pinned() {
        return this._pin !== null;
    }

    get _supported() {
        return [Meta.WindowType.NORMAL, Meta.WindowType.DIALOG,
            Meta.WindowType.MODAL_DIALOG, Meta.WindowType.UTILITY]
            .includes(this._win.get_window_type());
    }

    _syncType() {
        if (!this._supported || this._win.is_attached_dialog())
            this._releasePin();
        this._syncFrame();
    }

    toggleAbove() {
        if (!this._supported)
            return;
        const win = this._win;
        // Match the Shell menu. On a maximized window Mutter can set 'above'
        // without putting the window in the top layer, even after restoring it.
        if (win.is_maximized()) {
            Main.notify('Always on top unavailable', 'Restore the window before changing this setting.');
            return;
        }
        if (win.is_above())
            win.unmake_above();
        else
            win.make_above();
        Main.notify(win.is_above() ? 'Always on top' : 'No longer on top', win.title);
    }

    togglePin() {
        if (!this._supported)
            return;
        const win = this._win;
        if (this.pinned) {
            this.unpin();
            Main.notify('Window unpinned', win.title);
            return;
        }
        if (win.is_attached_dialog()) {
            Main.notify('Cannot pin this dialog', 'Its position is controlled by the parent window.');
            return;
        }

        const maximized = win.get_maximize_flags();
        const fullscreen = win.is_fullscreen();
        this._pin = {
            rect: win.get_frame_rect(),
            workArea: win.get_work_area_current_monitor(),
            // Side tiling uses vertical maximization. Keep its visible rectangle
            // as a floating window because flags do not encode the tile partner.
            maximized: fullscreen || maximized === Meta.MaximizeFlags.BOTH ? maximized : 0,
            fullscreen,
            restoring: false,
            restoreId: 0,
        };
        const restore = () => this._restore();
        win.connectObject(
            'notify::maximized-horizontally', restore,
            'notify::maximized-vertically', restore,
            'notify::fullscreen', restore,
            this._pin);
        this._syncFrame();
        this._restore();
        if (this.pinned)
            Main.notify('Window pinned', win.title);
    }

    workAreaChanged() {
        return this.pinned && !this._pin.workArea.equal(this._win.get_work_area_current_monitor());
    }

    unpin() {
        this._releasePin();
        this._syncFrame();
    }

    _releasePin() {
        if (!this.pinned)
            return;
        if (this._pin.restoreId)
            global.compositor.get_laters().remove(this._pin.restoreId);
        this._win.disconnectObject(this._pin);
        this._pin = null;
    }

    _geometryChanged() {
        const pin = this._pin;
        if (!pin) {
            this._positionFrame();
            return;
        }
        if (pin.restoreId)
            return;
        // Wayland size hints can arrive after size-changed in the same commit.
        pin.restoreId = global.compositor.get_laters().add(Meta.LaterType.BEFORE_REDRAW, () => {
            pin.restoreId = 0;
            this._restore();
            return GLib.SOURCE_REMOVE;
        });
    }

    _restore() {
        const win = this._win;
        const pin = this._pin;
        if (pin.restoring)
            return;
        // Forcing fullscreen back here overwrites Mutter's saved floating size.
        if (pin.fullscreen !== win.is_fullscreen()) {
            this.unpin();
            Main.notify('Window unpinned', `${win.title}: fullscreen changed`);
            return;
        }
        if (!fitsSizeLimits(win, pin)) {
            this.unpin();
            Main.notify('Window unpinned', `${win.title}: application size limits changed`);
            return;
        }

        // Maximization changes can emit state signals synchronously.
        pin.restoring = true;
        try {
            const {rect, maximized} = pin;
            const current = win.get_maximize_flags();
            if (current & ~maximized)
                win.set_unmaximize_flags(current & ~maximized);
            if (maximized & ~current)
                win.set_maximize_flags(maximized & ~current);
            if (current !== maximized || !win.get_frame_rect().equal(rect))
                win.move_resize_frame(false, rect.x, rect.y, rect.width, rect.height);
        } finally {
            pin.restoring = false;
        }
        this._positionFrame();
    }

    _syncFrame() {
        const win = this._win;
        if (!this._supported || (!this.pinned && !win.is_above())) {
            this._removeFrame();
            return;
        }
        if (!this._frame) {
            // A child actor follows the window's stacking and visibility. Its
            // destruction also disconnects the signals bound to the actor.
            this._frame = new St.Widget({reactive: false});
            win.get_compositor_private().add_child(this._frame);
            win.connectObject(
                'position-changed', () => this._geometryChanged(),
                'size-changed', () => this._geometryChanged(),
                this._frame);
            this._settings.connectObject('changed', () => this._restyle(), this._frame);
        }
        this._positionFrame();
        this._restyle();
    }

    _removeFrame() {
        this._frame?.destroy();
        this._frame = null;
    }

    _positionFrame() {
        const win = this._win;
        const r = win.get_frame_rect();
        const b = win.get_buffer_rect();
        // Cancel the physical monitor transform so CSS scaling applies only once.
        const scale = win.get_compositor_private().get_child_transform().get_value(0, 0);
        this._frame.set_position((r.x - b.x) / scale, (r.y - b.y) / scale);
        this._frame.set_scale(1 / scale, 1 / scale);
        this._frame.set_size(r.width, r.height);
    }

    _restyle() {
        const state = this.pinned ? (this._win.is_above() ? 'both' : 'pin') : 'above';
        const key = `${state}-color`;
        const value = this._settings.get_string(key);
        const color = /^#[0-9a-f]{6}$/i.test(value)
            ? value : this._settings.get_default_value(key).unpack();
        const width = this._settings.get_int('border-width');
        this._frame.style = `border: ${width}px solid ${color};`;
        this._frame.opacity = Math.round(255 * this._settings.get_double('border-opacity'));
    }
}
