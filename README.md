# Pinky

Keep a reference window in place while you work. Pinky lets you lock its position and size, keep it above other windows, or do both. It runs on GNOME Shell 50 and 51 on Wayland.

![Pinky windows showing Locked in red, Always on Top in blue and Both in purple](screenshot.png)

| Default shortcut | Action |
| --- | --- |
| `Super+Shift+P` | Lock or unlock the focused window’s position and size. |
| `Super+Shift+T` | Toggle Always on Top for the focused window. |
| `Super+Shift+U` | Unlock all windows without changing Always on Top. |

A **red** border means the window is locked, **blue** means Always on Top, and **purple** means both. The border also follows changes made from GNOME’s window menu. You can still minimize or close a locked window.

## Install or update

Choose **one** installation method. The [0.1.0 preview](https://github.com/XWIlluDelu/pinky/releases/tag/v0.1.0) uses GSettings and has no preferences window. For the new preferences window, [build from source](#from-source).

### From a release

Download the `.shell-extension.zip` asset from [Releases](https://github.com/XWIlluDelu/pinky/releases). From the download directory, run

```sh
gnome-extensions install --force pinky@xwilludelu.github.io.shell-extension.zip
```

### From source

With `gnome-extensions` and `glib-compile-schemas` installed, run these commands from the repository root.

```sh
./pack.sh
gnome-extensions install --force dist/pinky@xwilludelu.github.io.shell-extension.zip
```

### Enable Pinky

After either installation, **log out and back in**, then run

```sh
gnome-extensions enable pinky@xwilludelu.github.io
```

Upgrading preserves your shortcuts and border settings.

## Preferences

Open **Extensions → Pinky → Preferences** or run `gnome-extensions prefs pinky@xwilludelu.github.io`.

- Select an action, press a combination with Ctrl, Alt or Super, then choose **Set**. **Disable** clears the shortcut. Press Esc to cancel.
- GNOME may ask to let the preferences window capture system shortcuts. This lets you record combinations the desktop would otherwise handle. Capture ends when the shortcut dialog closes.
- Pinky checks for duplicates among its three actions. If a shortcut has no effect, check for conflicts in GNOME’s Keyboard settings or other extensions.
- Adjust the border width (1–8 px), opacity and three colors. Changes apply immediately. Setting opacity to 0% hides the borders while the controls keep working.
- Use the reset button beside **Shortcuts** or **Borders** to restore that group’s defaults.

<details>
<summary>Show preferences</summary>

<img src="preferences.png" width="435" alt="Pinky preferences showing the three shortcuts, 1 px border, 65% opacity and color controls">

</details>

## Window behavior

| Window | What to expect |
| --- | --- |
| Maximized | A locked window stays maximized. To change Always on Top, unlock it if needed and restore it first. |
| Side-tiled or maximized along one axis | Locking makes the window float at the same size and position. It stays floating after you unlock it. |
| Fullscreen | You can lock a fullscreen window. Entering or leaving fullscreen unlocks it so GNOME can restore the previous size. |
| Attached dialog | The dialog follows its parent. Lock the parent window before opening the dialog. |

### Why did my window unlock?

- **Only affected windows** unlock when an app requires a different size or a panel or dock changes the available desktop area.
- **All windows** unlock when you lock the screen, disable Pinky or change the display layout, resolution or scale.

Unlocking leaves the window where it is and preserves Always on Top.

## Feedback and development

[Report a bug](https://github.com/XWIlluDelu/pinky/issues) with the Pinky and GNOME Shell versions, affected app, display scale and steps to reproduce. See the [maintainer guide](DEVELOPMENT.md) for the code walkthrough and isolated tests.

Licensed under [GPL-3.0-or-later](LICENSE).
