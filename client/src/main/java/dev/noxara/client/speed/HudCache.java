package dev.noxara.client.speed;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.Minecraft;

/**
 * Minecraft puts the whole HUD together again for every frame: it lays out the text, sorts all parts, writes them into
 * a buffer and sends that to the graphics card. At 600 frames per second that is 600 times for a picture that hardly changes.
 *
 * With this, the finished buffer stays on the graphics card and is drawn again as it is, until it is time for a new one.
 * It is the same drawing, so it looks the same, blending and all. It only works while no menu is open.
 * GuiMixin skips the first half (layout), GuiRendererMixin the second (sorting and sending).
 */
public final class HudCache {
    /** This frame draws what is on the graphics card already. */
    public static boolean reuse;
    /** This frame makes a new one, and it may be used again. */
    public static boolean keep;
    /** There is a finished HUD on the graphics card. */
    public static boolean ready;
    private static boolean failed; private static long made; private static int w, h, scale; private static Object level;
    /** For the speed test. */
    public static long built, reused;

    /** Decides for the coming frame. ready is true when there is something on the graphics card. */
    public static boolean begin(boolean world, boolean loaded, boolean ready) {
        Minecraft game = Minecraft.getInstance(); reuse = false;
        keep = world && loaded && !failed && Noxara.CLIENT && Mods.BOOST.on() && Mods.BOOST.smartHud.get() && game.gui.screen() == null && game.gui.overlay() == null && game.player != null && !dev.noxara.client.screen.Motion.leaving();
        if (!keep) { built++; return false; }
        long now = System.nanoTime(), every = 1000000000L / Integer.parseInt(Mods.BOOST.hudRate.get()); var window = game.getWindow();
        boolean same = ready && w == window.getWidth() && h == window.getHeight() && scale == window.getGuiScale() && level == game.level;
        if (same && now - made < every) { reuse = true; reused++; return true; }
        // Steps of the same length keep the rhythm, instead of drifting a little with every frame.
        made = now - made < every * 2 ? made + every : now; w = window.getWidth(); h = window.getHeight(); scale = window.getGuiScale(); level = game.level; built++;
        return false;
    }
    /** Something went wrong: off until the next start, and the HUD is built the normal way again. */
    public static void fail(Throwable e) { failed = true; reuse = keep = false; level = null; Noxara.LOG.error("Smart HUD had an error and is off until the next start", e); }
}
