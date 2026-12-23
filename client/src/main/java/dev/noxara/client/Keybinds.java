package dev.noxara.client;

import dev.noxara.client.gfx.Ui;
import dev.noxara.client.mods.Mods;
import dev.noxara.client.screen.MenuScreen;
import dev.noxara.core.Mod;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;

/** All keys of Noxara. They are normal Minecraft keys: Controls shows them, saves them and warns when one is used twice. */
public final class Keybinds {
    public static KeyMapping menu, zoom, freelook, snap, stopwatch, stopwatchReset, waypoint, text1, text2, text3;
    private static final int NONE = 0;

    /** The numbers are places on the keyboard (SDL scancodes). */
    public static List<KeyMapping> make() {
        KeyMapping.Category group = KeyMapping.Category.register(Ui.id("keys")); List<KeyMapping> all = new ArrayList<>();
        all.add(menu = new KeyMapping("noxara.key.menu", 229, group)); all.add(zoom = new KeyMapping("noxara.key.zoom", 6, group));
        all.add(freelook = new KeyMapping("noxara.key.freelook", 25, group)); all.add(snap = new KeyMapping("noxara.key.snap", 5, group));
        all.add(waypoint = new KeyMapping("noxara.key.waypoint", 17, group)); all.add(stopwatch = new KeyMapping("noxara.key.stopwatch", 14, group)); all.add(stopwatchReset = new KeyMapping("noxara.key.stopwatch_reset", NONE, group));
        all.add(text1 = new KeyMapping("noxara.key.text1", NONE, group)); all.add(text2 = new KeyMapping("noxara.key.text2", NONE, group)); all.add(text3 = new KeyMapping("noxara.key.text3", NONE, group));
        return all;
    }
    /** The keys that belong to a mod, for the mod menu. */
    public static KeyMapping[] of(Mod m) {
        if (m == Mods.ZOOM) return new KeyMapping[] {zoom}; if (m == Mods.FREELOOK) return new KeyMapping[] {freelook}; if (m == Mods.SNAP) return new KeyMapping[] {snap}; if (m == Mods.WAYPOINTS) return new KeyMapping[] {waypoint};
        if (m == Mods.STOPWATCH) return new KeyMapping[] {stopwatch, stopwatchReset}; return m == Mods.TEXT ? new KeyMapping[] {text1, text2, text3} : new KeyMapping[0];
    }
    static void tick(Minecraft game) {
        boolean free = game.gui.screen() == null;
        while (menu.consumeClick()) if (free) game.gui.setScreen(new MenuScreen(null));
        while (stopwatch.consumeClick()) if (Mods.STOPWATCH.on()) Mods.STOPWATCH.press();
        while (stopwatchReset.consumeClick()) if (Mods.STOPWATCH.on()) Mods.STOPWATCH.clear();
        while (waypoint.consumeClick()) if (free && Mods.WAYPOINTS.on()) Mods.WAYPOINTS.add(game);
        KeyMapping[] texts = {text1, text2, text3}; for (int i = 0; i < 3; i++) while (texts[i].consumeClick()) if (free) Mods.TEXT.send(game, i);
    }
}
