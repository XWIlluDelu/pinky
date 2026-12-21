// SPDX-License-Identifier: GPL-3.0-or-later
// Generated with AI for personal use.
// Do NOT upload to extensions.gnome.org (EGO) unless you understand JavaScript
// and can maintain this code.

export const Shortcut = {
    PIN: 'pin-key',
    ABOVE: 'above-key',
    UNPIN_ALL: 'unpin-all-key',
};

export const BorderColor = {
    PIN: 'pin-color',
    ABOVE: 'above-color',
    BOTH: 'both-color',
};

// The Shell and the color picker must agree even after a manual GSettings edit.
export function readColor(settings, key) {
    const value = settings.get_string(key);
    return /^#[0-9a-f]{6}$/i.test(value) ? value : settings.get_default_value(key).unpack();
}
