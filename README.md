# Pinky

Pinky is a small GNOME Shell 50–51 / Wayland extension for keeping reference windows in place or visible above other windows. Geometry pinning and always-on-top are independent controls.

The 0.1.0 preview uses GSettings directly. Build from source for the preferences window. GNOME 50 is the minimum version: Pinky uses window size-limit APIs introduced in Mutter 50 to release pins when application constraints change.

![Red, blue and purple status borders on three example windows](screenshot.png)

## Use

| Shortcut | Action |
|---|---|
| `Super+Shift+P` | Toggle geometry pin on the focused window |
| `Super+Shift+T` | Toggle always-on-top on the focused window |
| `Super+Shift+U` | Unpin every pinned window; leave always-on-top unchanged |

Holding a shortcut acts once. A 1px inset border at 65% opacity shows the state: **red** for pinned, **blue** for always-on-top, **purple** for both. Changes through the Shell's window menu update the border too. The border follows the window's stacking and visibility, including when maximized or fullscreen. Pinky supports normal windows, dialogs and utility windows. It ignores toolbars, menus and docks. Attached dialogs move with their parents and cannot be pinned independently. Restore a maximized window before toggling always-on-top.

### What pinning preserves

- **Floating windows:** keep the current frame rectangle.
- **Side-tiled or single-axis-maximized windows:** become floating at the same rectangle. Unpinning leaves them floating; it does not rebuild the previous tiling relationship.
- **Maximized windows:** keep their rectangle and maximized state.
- **Fullscreen windows:** can be pinned, but entering or leaving fullscreen releases the pin. This preserves Mutter's original restore size.

Pinky cancels interactive moves and resizes through Mutter's Escape handler and restores pinned geometry and maximization after other attempts to change them. Closing, minimizing and changing workspaces remain available. Unpinning stops enforcement without moving the window.

Application size limits and display layout take precedence over a pin:

- If new minimum/maximum sizes no longer permit the saved rectangle, Pinky unpins that window and notifies you. You can pin its new size again. Size hints follow Mutter's rules: fullscreen ignores them, and maximized windows ignore maximum sizes.
- Changing display layout, resolution or scale releases all pins with a notification, so Mutter can place windows in the new layout. Adding or changing a panel or dock releases pins only where the available work area changed.

Disabling the extension also releases pins, including on screen lock. Always-on-top is Mutter state and remains unchanged by all these releases.

## Preferences

Open **Extensions → Pinky → Preferences** or run `gnome-extensions prefs pinky@xwilludelu.github.io`.

- Select an action, press a combination with Ctrl, Alt or Super, then choose **Set**. **Disable** clears the shortcut. Press Esc to cancel.
- GNOME may ask to let the preferences window capture system shortcuts. This lets you record combinations the desktop would otherwise handle. Capture ends when the shortcut dialog closes.
- Pinky checks for duplicates among its three actions. If a shortcut has no effect, check for conflicts in GNOME’s Keyboard settings or other extensions.
- Adjust the border width (1–8 px), opacity and three colors. Changes apply immediately. Setting opacity to 0% hides the borders while the controls keep working.
- Use the reset button beside **Shortcuts** or **Borders** to restore that group’s defaults.

## Install or update

Pinky was previously maintained in `my-linux-setup/extras/pinky`. Its UUID (`pinky@xwilludelu.github.io`) and settings schema are unchanged, so updating from that release preserves existing shortcuts and border settings.

Download the [Pinky 0.1.0 installation ZIP](https://github.com/XWIlluDelu/pinky/releases/download/v0.1.0/pinky%40xwilludelu.github.io.shell-extension.zip) from the [preview release](https://github.com/XWIlluDelu/pinky/releases/tag/v0.1.0). In the directory containing the download, run:

```bash
gnome-extensions install --force pinky@xwilludelu.github.io.shell-extension.zip
```

Log out and back in to discover a new installation or load updated code, then enable it:

```bash
gnome-extensions enable pinky@xwilludelu.github.io
gnome-extensions info pinky@xwilludelu.github.io
```

The extension should report `State: ACTIVE`.

### Build from source

From the repository root, build and install the ZIP with `gnome-extensions` and `glib-compile-schemas` available:

```bash
./pack.sh
gnome-extensions install --force dist/pinky@xwilludelu.github.io.shell-extension.zip
```

Then log out and back in and enable the extension as described above.

## Verify behavior

The opt-in integration test needs GNOME Shell 50 or 51, Python 3 with PyGObject, GTK4 and GdkPixbuf typelibs, `dbus-run-session`, and the packaging tools above:

```bash
bash tests/run.sh
# Or verify a specific release ZIP:
bash tests/run.sh dist/pinky@xwilludelu.github.io.shell-extension.zip
```

The test installs the ZIP unchanged into a temporary home, then starts a headless compositor on a private session bus with in-memory settings. It does not change the installed extension or the running desktop. Real GTK4 Wayland windows, keyboard/titlebar/edge input and screenshot pixels check pinning, held shortcuts, border appearance (including mixed-scale monitors, 150% logical and 200% physical scaling), size limits, fullscreen transitions, display/work area changes and disable/enable cleanup.

The integration test passed on GNOME Shell/Mutter 51.0 after moving to the standalone repository. Before the repository split, release verification passed on 50.5, 51.0 and 51.1. Additional checks on 50.5 covered Chrome and Qt Wayland windows, XWayland windows, minimizing, workspace changes, and moving windows between monitors with different scales.

## License and feedback

Pinky is licensed under [GPL-3.0-or-later](LICENSE): GNU GPL version 3 or, at your option, any later version.

Report bugs in the repository's [issue tracker](https://github.com/XWIlluDelu/pinky/issues), including the Pinky version, GNOME Shell version, affected application, display scale and steps to reproduce.
