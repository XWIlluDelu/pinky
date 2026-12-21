// SPDX-License-Identifier: GPL-3.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {Shortcut, BorderColor, readColor} from './settings.js';

function titleFor(settings, key) {
    return settings.settings_schema.get_key(key).get_summary();
}

function numericRange(settings, key) {
    return settings.settings_schema.get_key(key).get_range().recursiveUnpack()[1];
}

function shortcutConflict(settings, key, accelerator) {
    const [valid, code, mask] = Gtk.accelerator_parse(accelerator);
    return Object.values(Shortcut).find(other => other !== key &&
        settings.get_strv(other).some(accel => {
            const [ok, otherCode, otherMask] = Gtk.accelerator_parse(accel);
            return valid && ok && mask === otherMask &&
                Gdk.keyval_to_lower(code) === Gdk.keyval_to_lower(otherCode);
        }));
}

function editShortcut(window, settings, key) {
    const shortcuts = settings.get_strv(key).filter(Boolean);
    const label = new Adw.ShortcutLabel({
        accelerator: shortcuts.join(' '),
        disabledText: 'Disabled',
        halign: Gtk.Align.CENTER,
        focusable: true,
    });
    const reset = new Gtk.Button({label: 'Use Default', halign: Gtk.Align.CENTER, cssClasses: ['flat']});
    const preview = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 8});
    preview.append(label);
    preview.append(reset);
    const dialog = new Adw.AlertDialog({
        heading: titleFor(settings, key),
        body: 'Press a shortcut with Ctrl, Alt or Super. Press Esc to cancel.',
        extraChild: preview,
        closeResponse: 'cancel',
        defaultResponse: 'set',
    });
    dialog.add_response('cancel', 'Cancel');
    dialog.add_response('disable', 'Disable');
    dialog.add_response('set', shortcuts.length > 1 ? 'Replace All' : 'Set');
    dialog.set_response_appearance('set', Adw.ResponseAppearance.SUGGESTED);
    dialog.set_response_enabled('set', false);
    dialog.set_response_enabled('disable', shortcuts.length > 0);

    let pending;
    const defaultKey = settings.get_default_value(key).deepUnpack()[0];
    function propose(accelerator) {
        pending = accelerator;
        label.accelerator = pending;
        const conflict = shortcutConflict(settings, key, pending);
        dialog.body = conflict ? `Already used by “${titleFor(settings, conflict)}”. Try another shortcut.`
            : 'Choose a combination that is not used by other apps or the desktop.';
        // Keep keyboard capture active when the focused Set button becomes insensitive.
        if (conflict)
            label.grab_focus();
        dialog.set_response_enabled('set', !conflict);
        if (!conflict)
            dialog.default_widget.grab_focus();
    }
    reset.connect('clicked', () => propose(defaultKey));
    const keys = new Gtk.EventControllerKey({propagationPhase: Gtk.PropagationPhase.CAPTURE});
    keys.connect('key-pressed', (_controller, keyval, _keycode, state) => {
        const mods = state & Gtk.accelerator_get_default_mod_mask();
        const {CONTROL_MASK, ALT_MASK, SUPER_MASK} = Gdk.ModifierType;
        if (!(mods & (CONTROL_MASK | ALT_MASK | SUPER_MASK)) ||
            !Gtk.accelerator_valid(keyval, mods))
            return Gdk.EVENT_PROPAGATE;

        propose(Gtk.accelerator_name(Gdk.keyval_to_lower(keyval), mods));
        return Gdk.EVENT_STOP;
    });
    dialog.add_controller(keys);
    dialog.connect('response', (_dialog, response) => {
        if (response === 'set' && pending === defaultKey)
            settings.reset(key);
        else if (response === 'set')
            settings.set_strv(key, [pending]);
        else if (response === 'disable')
            settings.set_strv(key, []);
    });
    const surface = window.get_surface();
    surface.inhibit_system_shortcuts(null);
    dialog.connect('closed', () => surface.restore_system_shortcuts());
    dialog.present(window);
}

function addGroup(page, settings, title, keys) {
    const reset = new Gtk.Button({
        iconName: 'edit-undo-symbolic',
        tooltipText: `Restore Default ${title}`,
        cssClasses: ['flat'],
    });
    reset.connect('clicked', () => {
        for (const key of keys)
            settings.reset(key);
    });
    const group = new Adw.PreferencesGroup({title, headerSuffix: reset});
    page.add(group);
    return group;
}

function addColor(group, settings, key, title) {
    const picker = new Gtk.ColorDialogButton({
        dialog: new Gtk.ColorDialog({title, withAlpha: false}),
        valign: Gtk.Align.CENTER,
        tooltipText: title,
    });
    const row = new Adw.ActionRow({title, activatableWidget: picker});
    row.add_suffix(picker);
    group.add(row);

    const onColor = picker.connect('notify::rgba', () => {
        const {red, green, blue} = picker.rgba;
        const hex = [red, green, blue].map(c => Math.round(c * 255).toString(16).padStart(2, '0'));
        settings.set_string(key, `#${hex.join('')}`);
    });
    return () => {
        const color = new Gdk.RGBA();
        color.parse(readColor(settings, key));
        picker.block_signal_handler(onColor);
        picker.rgba = color;
        picker.unblock_signal_handler(onColor);
    };
}

export default class PinkyPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage();
        const refresh = {};
        const shortcuts = addGroup(page, settings, 'Shortcuts', Object.values(Shortcut));
        for (const key of Object.values(Shortcut)) {
            const row = new Adw.ActionRow({title: titleFor(settings, key), activatable: true});
            const label = new Adw.ShortcutLabel({disabledText: 'Disabled', valign: Gtk.Align.CENTER});
            row.add_suffix(label);
            row.connect('activated', () => editShortcut(window, settings, key));
            shortcuts.add(row);
            refresh[key] = () => {
                label.accelerator = settings.get_strv(key).filter(Boolean).join(' ');
            };
        }

        const borders = addGroup(page, settings, 'Borders',
            ['border-width', 'border-opacity', ...Object.values(BorderColor)]);
        const width = Adw.SpinRow.new_with_range(...numericRange(settings, 'border-width'), 1);
        width.title = 'Width (px)';
        settings.bind('border-width', width, 'value', Gio.SettingsBindFlags.DEFAULT);
        borders.add(width);

        const opacity = new Adw.ActionRow({title: 'Opacity'});
        const scale = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL,
            ...numericRange(settings, 'border-opacity'), 0.01);
        scale.set_size_request(190, -1);
        scale.set_format_value_func((_scale, value) => `${Math.round(value * 100)}%`);
        scale.valuePos = Gtk.PositionType.RIGHT;
        scale.drawValue = true;
        settings.bind('border-opacity', scale.adjustment, 'value', Gio.SettingsBindFlags.DEFAULT);
        opacity.add_suffix(scale);
        borders.add(opacity);
        for (const key of Object.values(BorderColor))
            refresh[key] = addColor(borders, settings, key, titleFor(settings, key));

        const changed = settings.connect('changed', (_s, key) => refresh[key]?.());
        for (const update of Object.values(refresh))
            update();
        window.connect('close-request', () => {
            settings.disconnect(changed);
            return false;
        });
        window.set_default_size(580, 650);
        window.add(page);
    }
}
