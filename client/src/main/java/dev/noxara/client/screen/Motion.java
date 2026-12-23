package dev.noxara.client.screen;

import dev.noxara.client.gfx.Ui;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;

/**
 * The animations of Noxara's screens. They only move and fade what is drawn anyway, so they cost almost nothing,
 * and everything can be clicked from the first frame. With "Menu animations" off all of this returns the end at once.
 */
public final class Motion {
    private static long seen; private static NoxaraPause leaving; private static long left;

    public static boolean on() { return Mods.LOOK.motion.get(); }
    private static final float TEST = Float.parseFloat(System.getProperty("noxara.motion", "1")); // slower, to look at it
    private static float speed() { return TEST * (Mods.LOOK.pace.is("Slow") ? 0.6f : Mods.LOOK.pace.is("Fast") ? 1.7f : 1); }
    /** How far an animation is, from 0 to 1. The times are in seconds. */
    static float at(long from, double wait, double length) { return on() ? (float) Math.max(0, Math.min(1, ((System.nanoTime() - from) / 1e9 * speed() - wait) / length)) : 1; }
    static float soft(float t) { float u = 1 - t; return 1 - u * u * u; }
    /** Goes a little over the end and comes back. */
    static float pop(float t) { float u = t - 1; return 1 + 2.6f * u * u * u + 1.6f * u * u; }

    /** Called once per frame. A screen that opens right after another screen must not fade from the game again. */
    public static void frame() { if (Minecraft.getInstance().gui.screen() != null) seen = System.nanoTime(); if (leaving != null && System.nanoTime() - left > 500_000_000L) leaving = null; }
    static boolean fresh() { return System.nanoTime() - seen > 150_000_000L; }

    /** Everything drawn between start and end comes in around this middle. x and y are in the numbers that are used for drawing. */
    static void start(GuiGraphicsExtractor g, float t, float x, float y, float unit) {
        String style = Mods.LOOK.style.get(); Ui.fade = soft(Math.min(1, t * 1.6f)); g.pose().pushMatrix(); if (t >= 1) return;
        if (style.equals("Slide")) g.pose().translate(0, unit * 22 * (1 - soft(t)));
        else if (style.equals("Pop")) { float s = 0.8f + 0.2f * pop(t); g.pose().translate(x * (1 - s), y * (1 - s) + unit * 8 * (1 - soft(t))); g.pose().scale(s, s); }
    }
    static void end(GuiGraphicsExtractor g) { g.pose().popMatrix(); Ui.fade = 1; }

    // ---- Back to the game: the ESC screen shrinks away while you already play ----
    static void leave(NoxaraPause screen) { if (on()) { leaving = screen; left = System.nanoTime(); } }
    public static boolean leaving() { return leaving != null; }
    public static void after(GuiGraphicsExtractor g) {
        if (leaving == null) return; Minecraft game = Minecraft.getInstance(); float t = at(left, 0, 0.16);
        if (t >= 1 || game.gui.screen() != null || game.player == null) { leaving = null; return; }
        try { leaving.leave(g, t); } finally { Ui.fade = 1; }
    }
}
