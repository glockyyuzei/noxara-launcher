package dev.noxara.client.mods;

import dev.noxara.client.gfx.Ui;
import dev.noxara.core.Place;
import dev.noxara.core.Setting;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;

public final class Keys extends HudMod {
    private final Setting.Toggle mouse = add(new Setting.Toggle("Show mouse buttons", true)), clicks = add(new Setting.Toggle("Clicks on the mouse buttons", true)), space = add(new Setting.Toggle("Show jump", true)), sneak = add(new Setting.Toggle("Show sneak", false));
    private final Setting.Tint lit = add(new Setting.Tint("Pressed color", 0xF2F3F5));
    /** How far every key has lit up, for a soft fade. */
    private final float[] hot = new float[8]; private long last;
    private String left = "", right = "";
    Keys() { super("keys", "Keystrokes", "The keys you press", "keys", true, new Place(0, 1, 10, -10)); looks(); }

    @Override public void refresh(Minecraft game, boolean demo) {
        long now = System.currentTimeMillis(); int l = Mods.CPS.left.count(now), r = Mods.CPS.right.count(now);
        left = clicks.get() && l > 0 ? l + " CPS" : "LMB"; right = clicks.get() && r > 0 ? r + " CPS" : "RMB";
    }
    @Override protected void measure(Ui ui) {
        int k = ui.px(30), gap = ui.px(4); w = k * 3 + gap * 2;
        h = k * 2 + gap + (mouse.get() ? ui.px(28) + gap : 0) + (space.get() ? ui.px(18) + gap : 0) + (sneak.get() ? ui.px(18) + gap : 0);
    }
    @Override protected void paint(Ui ui, int x, int y) {
        var o = Minecraft.getInstance().options; int k = ui.px(30), gap = ui.px(4), half = (w - gap) / 2; long now = System.nanoTime(); float ease = 1 - (float) Math.exp(-Math.min(0.1, (now - last) / 1e9) * 26); last = now;
        key(ui, 0, o.keyUp, name(o.keyUp), x + k + gap, y, k, k, ease);
        y += k + gap; key(ui, 1, o.keyLeft, name(o.keyLeft), x, y, k, k, ease); key(ui, 2, o.keyDown, name(o.keyDown), x + k + gap, y, k, k, ease); key(ui, 3, o.keyRight, name(o.keyRight), x + (k + gap) * 2, y, k, k, ease);
        y += k + gap;
        if (mouse.get()) { key(ui, 4, o.keyAttack, left, x, y, half, ui.px(28), ease); key(ui, 5, o.keyUse, right, x + w - half, y, half, ui.px(28), ease); y += ui.px(28) + gap; }
        if (space.get()) { key(ui, 6, o.keyJump, "—", x, y, w, ui.px(18), ease); y += ui.px(18) + gap; }
        if (sneak.get()) key(ui, 7, o.keyShift, "Sneak", x, y, w, ui.px(18), ease);
    }
    private static String name(KeyMapping key) { String s = key.getTranslatedKeyMessage().getString(); return s.length() > 3 ? s.substring(0, 3) : s.toUpperCase(java.util.Locale.ROOT); }
    private void key(Ui ui, int i, KeyMapping key, String text, int x, int y, int w, int h, float ease) {
        hot[i] += ((key.isDown() ? 1 : 0) - hot[i]) * ease;
        backing(ui, x, y, w, h, ui.px(6)); ui.round(x, y, w, h, ui.px(6), Ui.alpha(lit.solid(), hot[i] * 0.92));
        double size = text.length() > 3 ? 11 : 13;
        ui.center(text, x + w / 2, y + h / 2, size, true, Ui.mix(ink.solid(), bright(lit.get()) ? Ui.DARK : -1, hot[i]));
    }
    static boolean bright(int c) { return (c >> 16 & 255) * 0.3 + (c >> 8 & 255) * 0.59 + (c & 255) * 0.11 > 140; }
}
