# SPDX-License-Identifier: GPL-3.0-or-later
"""Behavior checks against real GTK windows, Mutter input and rendered pixels."""
import json
import subprocess
import time

import gi

gi.require_version("Gtk", "4.0")
from gi.repository import Gio, GLib

BUS = Gio.bus_get_sync(Gio.BusType.SESSION, None)
UUID = "pinky@xwilludelu.github.io"
RED, BLUE, PURPLE, GREEN = "red", "blue", "purple", "green"
SUPER, SHIFT, P, T, U, LEFT, RIGHT = 125, 42, 25, 20, 22, 105, 106


def pump(seconds=0.1):
    until = time.monotonic() + seconds
    while time.monotonic() < until:
        while GLib.MainContext.default().iteration(False):
            pass
        time.sleep(0.005)


def call(interface, method, args=None, dest="org.gnome.Shell", path="/org/gnome/Shell"):
    return BUS.call_sync(dest, path, interface, method, args, None,
                         Gio.DBusCallFlags.NO_AUTO_START, 5000, None).unpack()


def js(code):
    code = "const {Clutter, GLib} = imports.gi;\n" + code
    ok, result = call("org.gnome.Shell", "Eval", GLib.Variant("(s)", (code,)))
    assert ok, result
    return json.loads(result) if result else None


def wait_for(predicate, message, timeout=5):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        if predicate():
            return
        pump(0.05)
    raise AssertionError(message)


def ready():
    try:
        return UUID in call("org.gnome.Shell.Extensions", "ListExtensions")[0]
    except GLib.Error as error:
        if any(error.matches(Gio.dbus_error_quark(), code) for code in
               (Gio.DBusError.SERVICE_UNKNOWN, Gio.DBusError.NAME_HAS_NO_OWNER,
                Gio.DBusError.UNKNOWN_METHOD)):
            return False
        raise


def extension(method):
    result = call("org.gnome.Shell.Extensions", method, GLib.Variant("(s)", (UUID,)))
    if method == "EnableExtension":
        wait_for(lambda: extension("GetExtensionInfo")[0].get("state") == 1, "extension enable")
    return result


def rect():
    return js("(()=>{const r=global.testWin.get_frame_rect();return [r.x,r.y,r.width,r.height]})()")


def key(keys, hold=0.08):
    def send(code, state):
        js(f"global.testKeyboard.notify_key(GLib.get_monotonic_time(),"
           f"{code},Clutter.KeyState.{state});true")

    for code in keys:
        send(code, "PRESSED")
    pump(hold)
    for code in reversed(keys):
        send(code, "RELEASED")
    pump(0.25)


def window(title="Pinky behavior test", parent=None):
    w = Gtk.Window(title=title, default_width=500, default_height=300)
    if parent is not None:
        w.set_transient_for(parent)
        w.set_modal(True)
    w.set_child(Gtk.Label(label="Window content"))
    w.present()
    pump(0.5)
    js(f"global.testWin=global.display.list_all_windows().find(w=>w.title==={json.dumps(title)});true")
    js("global.testMain.activateWindow(global.testWin);true")
    wait_for(lambda: js("global.display.focus_window===global.testWin"), "window focus")
    return w


def edge_pixels(inset=0):
    # Sample the rendered frame in stage coordinates, away from rounded corners.
    x, y, w, h = rect()
    cx, cy = x + w // 2, y + h // 2
    points = [(x + inset, cy), (x + w - 1 - inset, cy), (cx, y + inset), (cx, y + h - 1 - inset)]
    return js(f"""
        (async () => {{
            const screenshot = new imports.gi.Shell.Screenshot();
            const pixels = [];
            for (const [x, y] of {json.dumps(points)}) {{
                const [color] = await screenshot.pick_color(x, y);
                pixels.push([color.red, color.green, color.blue]);
            }}
            return pixels;
        }})()
    """)


def border(color, inset=0):
    # Transparency and shadows change the rendered RGB values.
    matches = {
        RED: lambda r, g, b: r > max(g, b) + 15,
        BLUE: lambda r, g, b: b > g + 15 and g > r + 10,
        PURPLE: lambda r, g, b: b > r + 15 and r > g + 10,
        GREEN: lambda r, g, b: g > max(r, b) + 15,
    }
    # Shell may report the final frame before its animation has finished.
    wait_for(lambda: all(matches[color](*rgb) for rgb in edge_pixels(inset)),
             f"missing {color} border at inset {inset}", timeout=2)


def same_rect(expected, message):
    # A move can briefly succeed before Pinky restores the window on redraw.
    wait_for(lambda: rect() == expected, message)
    pump(0.2)
    actual = rect()
    assert actual == expected, (message, expected, actual)


def check_move(*, locked):
    before = rect()
    x, y, width, height = before
    target = [x + 40, y + 30, width, height]
    js(f"global.testWin.move_frame(false,{target[0]},{target[1]});true")
    same_rect(before if locked else target, "locked window moved" if locked else "window still locked")


def test_preferences():
    subprocess.run(["gnome-extensions", "prefs", UUID], check=True, timeout=10)
    # The preferences service uses an error page with a different window title
    # when an import fails or the extension does not provide a preferences page.
    wait_for(lambda: js('global.display.focus_window?.title === "Pinky"'),
             "GNOME failed to load Pinky preferences")
    js("global.display.focus_window.delete(global.get_current_time());true")
    wait_for(lambda: js('!global.display.list_all_windows().some(w => w.title === "Pinky")'),
             "close Pinky preferences")


def test_shortcuts():
    first = window("First window")
    js("global.first = global.testWin;true")
    key([SUPER, SHIFT, P])
    border(RED)
    second = window("Second window")
    # Count state changes so a long press that toggles three times cannot pass.
    js("""
        global.aboveChanges = 0;
        global.aboveId = global.testWin.connect("notify::above", () => global.aboveChanges++);
        true
    """)
    key([SUPER, SHIFT, T], hold=1.8)
    assert js("global.testWin.is_above() && global.aboveChanges === 1"), "shortcut repeated"
    js("global.testWin.disconnect(global.aboveId);true")
    key([SUPER, SHIFT, P])
    border(PURPLE)
    key([SUPER, SHIFT, U])
    border(BLUE)
    check_move(locked=False)
    key([SUPER, SHIFT, T])
    assert not js("global.testWin.is_above()"), "second press must turn off Always on Top"
    second.destroy()
    js("global.testWin = global.first;true")
    check_move(locked=False)
    first.destroy()


def test_stacking():
    other = window("Other window")
    js("global.other=global.testWin;global.other.move_frame(false,200,220);true")
    w = window()
    floating = rect()
    js("global.testWin.maximize();true")
    wait_for(lambda: js("global.testWin.is_maximized()"), "maximize window")
    key([SUPER, SHIFT, T])
    assert not js("global.testWin.is_above()"), "maximized window got a misleading above flag"
    key([SUPER, SHIFT, P])
    js("global.testWin.unmaximize();true")
    pump(0.25)
    assert js("global.testWin.is_maximized()"), "lock must preserve maximization"
    key([SUPER, SHIFT, P])
    js("global.testWin.unmaximize();true")
    same_rect(floating, "unlock must preserve the floating rectangle")
    js("global.testWin.move_frame(false,150,180);true")
    key([SUPER, SHIFT, T])
    js("global.testMain.activateWindow(global.other);true")
    wait_for(lambda: js("global.display.focus_window===global.other"), "focus overlapping window")
    pump(0.3)
    assert js("""global.display.sort_windows_by_stacking(
        [global.testWin, global.other])[1] === global.testWin"""), "ordinary window covered the always-on-top window"
    border(BLUE)
    w.destroy()
    other.destroy()


def test_attached_dialog():
    parent = window("Parent window")
    js("global.parentWin=global.testWin;global.parentWin.move_frame(false,150,180);true")
    dialog = window("Attached dialog", parent)
    assert js("global.testWin.is_attached_dialog()")
    before = rect()
    edges = edge_pixels()
    key([SUPER, SHIFT, P])
    assert edge_pixels() == edges, "attached dialog falsely marked as locked"
    js("global.parentWin.move_frame(false,410,390);true")
    wait_for(lambda: rect() != before, "attached dialog must follow its parent")
    dialog.destroy()
    parent.destroy()


def test_binding_ownership():
    extension("DisableExtension")
    js("""
        global.otherCalls = 0;
        global.testMain.wm.addKeybinding("pin-key", global.pinkySettings,
            imports.gi.Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            imports.gi.Shell.ActionMode.NORMAL, () => global.otherCalls++)
    """)
    extension("EnableExtension")
    key([SUPER, SHIFT, P])
    assert js("global.otherCalls === 1"), "existing binding was replaced"
    extension("DisableExtension")
    key([SUPER, SHIFT, P])
    assert js("global.otherCalls === 2"), "Pinky removed another owner's binding"
    js('global.testMain.wm.removeKeybinding("pin-key");true')
    extension("EnableExtension")


def test_border_settings():
    w = window()
    original = edge_pixels()
    key([SUPER, SHIFT, P])
    js("""
        global.pinkySettings.set_int("border-width", 3);
        global.pinkySettings.set_string("pin-color", "#44cc88");
        true
    """)
    border(GREEN, inset=2)
    js("global.testWin.make_above();true")  # An external change, as from the window menu.
    border(PURPLE)
    js('global.pinkySettings.set_double("border-opacity", 0);true')
    wait_for(lambda: edge_pixels() == original, "zero opacity should hide the border")
    check_move(locked=True)
    js("""
        for (const key of ["border-width", "pin-color", "border-opacity"])
            global.pinkySettings.reset(key);
        true
    """)
    w.destroy()


def test_geometry():
    w = window()
    key([SUPER, LEFT])
    tiled = rect()
    key([SUPER, SHIFT, P])
    same_rect(tiled, "locking a tile preserves its visible rectangle")
    key([SUPER, RIGHT])
    same_rect(tiled, "native layout shortcut bypassed the lock")
    key([SUPER, SHIFT, U])
    key([SUPER, RIGHT])
    assert rect() != tiled, "native tiling must work after unlocking"
    js("global.testWin.unmaximize();true")
    pump(0.5)
    key([SUPER, SHIFT, P])
    before = rect()
    # Require a real grab to start before accepting its cancellation.
    js("""
        global.grabStarted = false;
        global.grabId = global.display.connect("grab-op-begin", () => global.grabStarted = true);
        true
    """)

    def check_cancelled(action):
        wait_for(lambda: js("global.grabStarted && !global.display.is_grabbed()"), action)
        js("global.grabStarted = false;true")
        same_rect(before, action)

    for keys in ([56, 65], [56, 66]):  # Alt+F7 / Alt+F8: native keyboard move/resize
        key(keys)
        check_cancelled("keyboard move/resize")
    x, y, width, height = before
    # Drag the client's titlebar and outer resize edge, without a WM modifier.
    for px, py in [(x + width // 2, y + 15), (x + width + 3, y + height // 2)]:
        js(f"global.testPointer.notify_absolute_motion(GLib.get_monotonic_time(),{px},{py});true")
        pump()
        js("global.testPointer.notify_button(GLib.get_monotonic_time(),1,Clutter.ButtonState.PRESSED);true")
        pump(0.2)
        js(f"global.testPointer.notify_absolute_motion(GLib.get_monotonic_time(),{px+80},{py+40});true")
        check_cancelled("pointer move/resize while the button is down")
        js("global.testPointer.notify_button(GLib.get_monotonic_time(),1,Clutter.ButtonState.RELEASED);true")
    js("global.display.disconnect(global.grabId);true")
    w.destroy()


def test_constraints_and_lifecycle():
    w = window()
    js("global.testWin.move_frame(false,100,150);true")
    pump()
    key([SUPER, SHIFT, T])
    key([SUPER, SHIFT, P])
    w.get_child().set_size_request(900, 600)
    pump(0.7)
    assert rect()[2] >= 900, "client minimum size must win"
    border(BLUE)  # Automatic unlocking leaves above intact.
    key([SUPER, SHIFT, P])
    border(PURPLE)  # The new, feasible size can be locked again.
    w.get_child().set_size_request(-1, -1)
    w.set_resizable(False)
    w.set_default_size(360, 240)
    pump(0.6)
    assert rect()[2] < 900, "client maximum size must win"
    border(BLUE)
    key([SUPER, SHIFT, P])
    extension("DisableExtension")
    check_move(locked=False)
    assert js("global.testWin.is_above()"), "disable must preserve Mutter's above state"
    assert extension("EnableExtension") == (True,)
    border(BLUE)
    key([SUPER, SHIFT, P])
    w.destroy()


def test_fullscreen_transitions():
    for maximized in (False, True):
        w = window()
        js("global.testWin.move_frame(false,150,160);true")
        pump(0.3)
        floating = rect()
        key([SUPER, SHIFT, T])
        if maximized:
            js("global.testWin.maximize();true")
            pump(0.5)
        before = rect()
        key([SUPER, SHIFT, P])
        w.fullscreen()
        wait_for(lambda: js("global.testWin.is_fullscreen()"), "enter fullscreen")
        border(BLUE)  # Entering fullscreen releases the lock, preserving above.
        key([SUPER, SHIFT, P])
        border(PURPLE)
        w.unfullscreen()
        same_rect(before, "leaving fullscreen preserves the original restore rectangle")
        assert js("!global.testWin.is_fullscreen()"), "fullscreen exit must complete"
        assert js("global.testWin.is_maximized()") == maximized, "restore pre-fullscreen state"
        border(BLUE)
        if maximized:
            js("global.testWin.unmaximize();true")
            same_rect(floating, "fullscreen must also preserve the floating restore rectangle")
        w.destroy()


def configure_monitors(*layout, physical=False):
    """Place virtual monitors left to right using (x, scale) pairs."""
    iface = "org.gnome.Mutter.DisplayConfig"
    path = "/org/gnome/Mutter/DisplayConfig"
    serial, monitors, _, _ = call(iface, "GetCurrentState", dest=iface, path=path)
    outputs = []
    for i, (x, scale) in enumerate(layout):
        connector, mode = monitors[i][0][0], monitors[i][1][0][0]
        outputs.append((x, 0, scale, 0, i == 0, [(connector, mode, {})]))
    options = {"layout-mode": GLib.Variant("u", 2 if physical else 1)}
    config = GLib.Variant("(uua(iiduba(ssa{sv}))a{sv})", (serial, 1, outputs, options))
    call(iface, "ApplyMonitorsConfig", config, dest=iface, path=path)
    pump(0.8)


def test_displays():
    configure_monitors((0, 1.5), (1280, 1.0))
    first = window("Primary display")
    js("global.primary = global.testWin;global.primary.move_frame(false,100,100);true")
    pump()
    key([SUPER, SHIFT, P])
    before = rect()
    js("global.testWin.move_resize_frame(false,200,180,600,350);true")
    same_rect(before, "lock retains logical geometry at 150%")
    border(RED)

    second = window("Secondary display")
    js("global.testWin.move_to_monitor(0);true")
    wait_for(lambda: js("global.testWin.get_monitor() === 0"), "start on the 150% monitor")
    key([SUPER, SHIFT, T])
    js("global.testWin.move_to_monitor(1);true")
    wait_for(lambda: js("global.testWin.get_monitor() === 1"), "move to the 100% monitor")
    border(BLUE)
    key([SUPER, SHIFT, P])

    # A dock on the secondary display must release only that display's lock.
    js("""
        global.dock = new imports.gi.St.Widget({x: 1280, y: 0, width: 1280, height: 180});
        global.testMain.layoutManager.addChrome(global.dock, {affectsStruts: true});
        true
    """)
    pump(0.4)
    check_move(locked=False)
    border(BLUE)
    js("global.testMain.layoutManager.removeChrome(global.dock);global.dock.destroy();true")
    pump(0.4)
    key([SUPER, SHIFT, P])
    border(PURPLE)
    js("global.secondary = global.testWin;global.testWin = global.primary;true")
    check_move(locked=True)

    # Removing the second display must also unlock the unchanged primary.
    configure_monitors((0, 1.5))
    check_move(locked=False)
    first.destroy()
    js("global.testWin = global.secondary;true")
    assert js("global.testWin.get_monitor() === 0 && global.testWin.is_above()")
    check_move(locked=False)
    second.destroy()


def test_physical_scaling():
    configure_monitors((0, 2.0), physical=True)
    w = window()
    inside = edge_pixels(2)
    key([SUPER, SHIFT, T])
    border(BLUE)
    border(BLUE, inset=1)
    assert edge_pixels(2) == inside, "a 1px border at 200% must end after two physical pixels"
    w.destroy()


if __name__ == "__main__":
    wait_for(ready, "GNOME startup and extension discovery", timeout=20)
    assert extension("EnableExtension") == (True,)
    js("""
        const seat = global.stage.get_context().get_backend().get_default_seat();
        global.testKeyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
        global.testPointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE);
        global.testPointer.notify_absolute_motion(GLib.get_monotonic_time(), 600, 400);
        true
    """)
    pump(0.2)  # Initial pointer creation can enter the hot corner at (0, 0).
    js("global.testMain.overview.hide();true")
    wait_for(lambda: js("!global.testMain.overview.visible && "
                        "global.testMain.actionMode===imports.gi.Shell.ActionMode.NORMAL"),
             "normal desktop input mode")
    from gi.repository import Gtk
    Gtk.init()
    js("""
        const {Gio} = imports.gi;
        new Gio.Settings({schema_id: "org.gnome.desktop.notifications"})
            .set_boolean("show-banners", false);
        const source = Gio.SettingsSchemaSource.new_from_directory(
            GLib.build_filenamev([GLib.get_user_data_dir(), "gnome-shell", "extensions",
                                  "pinky@xwilludelu.github.io", "schemas"]),
            Gio.SettingsSchemaSource.get_default(), false);
        global.pinkySettings = new Gio.Settings({
            settings_schema: source.lookup("org.gnome.shell.extensions.pinky", false),
        });
        true
    """)
    for test in (test_preferences, test_shortcuts, test_stacking, test_attached_dialog,
                 test_binding_ownership, test_border_settings, test_geometry,
                 test_constraints_and_lifecycle, test_fullscreen_transitions,
                 test_displays, test_physical_scaling):
        test()
        print("PASS", test.__name__, flush=True)
