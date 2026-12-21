# Maintaining Pinky

Start with a floating window. Press `Super+Shift+P`, then `Super+Shift+T`, then `Super+Shift+U`. The border turns red, purple, then blue. Pinky owns the position and size lock (called a `pin` in the code and settings keys). Mutter owns Always on Top.

## Follow the shortcut

1. [extension.js](extension.js) registers the shortcuts in `enable()`. Each callback looks up the focused window **when the key is pressed**. A map gives each tracked Mutter window one [WindowState](window.js). Holding a key triggers its action once.
2. `WindowState.togglePin()` saves the frame rectangle, monitor work area, maximization flags and fullscreen state. The snapshot exists only while locked. An attached dialog has no independent position to save. A side tile becomes a floating rectangle because a partial maximization flag cannot recreate the tiling relationship.
3. `toggleAbove()` asks Mutter to change the window’s stacking. The same `notify::above` signal handles changes from GNOME’s window menu. On a maximized window the flag can change without the window actually staying above its neighbors, so Pinky requires the window to be restored first.
4. `_unpinAll()` releases each snapshot. The above flag belongs to Mutter and remains set. `_syncFrame()` keeps a blue border on that window. Disabling Pinky destroys the border, and enabling it again reads the flag from Mutter.

## Follow a move or resize

An interactive drag starts a Mutter grab. For a locked window, `_cancelGrab()` sends an Escape press and release through a virtual keyboard so Mutter cancels the operation. An application can also resize its own window without a grab.

For a locked window, `_geometryChanged()` schedules one restore before the next redraw. This lets the app’s size constraints arrive with the rest of its Wayland update. `_restore()` checks whether the old rectangle is still legal, using client dimensions for size hints. It releases the lock when new constraints rule out that size or fullscreen has changed. Forcing fullscreen back would overwrite Mutter’s saved floating size.

Changing maximization can immediately trigger another signal. The `restoring` flag prevents recursive calls during that operation. A later position or size event may still arrive, so the code compares the current rectangle before asking Mutter to move the window again.

The border is a non-interactive child of the window actor. `_positionFrame()` offsets the frame within the buffer to account for shadows and cancels the actor’s child scale so the theme applies scaling once.

## Check ownership when making changes

| Lifetime | Resource | Cleanup |
| --- | --- | --- |
| Extension enabled | Display and layout signals, keyboard, successful shortcut registrations | `disable()` disconnects signals, drops the keyboard and removes only bindings Pinky registered. |
| Window managed | One `WindowState` and its window signals | `unmanaging` destroys the state and removes the map entry. Disabling also destroys all states. |
| Lock active | Snapshot, maximize/fullscreen signals and a possible pending restore | `_releasePin()` cancels the pending callback and disconnects the lock’s signals before discarding it. |
| Border visible or transparent | Widget and geometry/settings signals bound to it | Destroying the widget disconnects those signals. An opacity of zero keeps tracking active. |

## Change a setting

[The schema](schemas/org.gnome.shell.extensions.pinky.gschema.xml) owns defaults and numeric ranges. [settings.js](settings.js) shares the action and color keys and validates manually entered colors. [prefs.js](prefs.js) runs in a separate GTK process. It writes GSettings, which Mutter watches for shortcut changes and Pinky watches for border changes. Keep GTK imports out of the Shell process.

The shortcut dialog temporarily requests system shortcut capture. It restores normal handling on close. A key stays pending until **Set**. **Disable** writes an empty list. If several shortcuts were set manually, the dialog checks each for conflicts and labels the confirmation **Replace All**.

## Verify a change

Install GNOME Shell with its extension preferences service and `gnome-extensions`, `glib-compile-schemas`, `dbus-run-session`, Python 3 with PyGObject, and the GTK 4 typelib. From the repository root, run either command.

```sh
bash tests/run.sh
bash tests/run.sh dist/pinky@xwilludelu.github.io.shell-extension.zip
```

The first command builds a temporary bundle. The second tests the specified ZIP as shipped. [The runner](tests/run.sh) installs into a temporary home, starts a headless Wayland Shell on a private bus, and uses in-memory settings. Only the GNOME extension preferences service can start on that bus. Shell automation is confined to that session.

[The behavior tests](tests/integration.py) drive GTK windows with virtual input. For stacking failures, inspect the order of two overlapping windows in `test_stacking()`. A blue border alone cannot prove the layer is correct. For border failures, compare the frame and buffer rectangles. `edge_pixels()` samples the four edges directly from the compositor at the current display scale.

For changes to Preferences, also try recording an existing Pinky shortcut, canceling a change with Esc, disabling an action and restoring its default. Check that an already locked window reflects border changes immediately. The headless suite opens and closes the installed preferences window and checks the effects of settings changes in Shell. The steps above exercise the individual controls.
