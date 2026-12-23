package dev.noxara.client.mods;

import dev.noxara.client.Keybinds;
import dev.noxara.core.Mod;
import dev.noxara.core.Setting;
import net.minecraft.client.Minecraft;

/** Changes the field of view while the key is held. The key is in Minecraft's own Controls. */
public final class Zoom extends Mod {
    private final Setting.Range close = add(new Setting.Range("How close", 4, 1.5, 10, 0.5, "x"));
    private final Setting.Toggle smooth = add(new Setting.Toggle("Smooth", true)), wheel = add(new Setting.Toggle("Mouse wheel zooms more", true)), slow = add(new Setting.Toggle("Slower mouse while zoomed", true));
    private double now = 1, extra = 1; private long last;
    Zoom() { super("zoom", "Zoom", "Hold a key to look closer", "zoom", true); in("Controls"); }

    public boolean held() { Minecraft g = Minecraft.getInstance(); return on() && Keybinds.zoom != null && Keybinds.zoom.isDown() && g.gui.screen() == null; }
    public float fov(float fov) {
        long t = System.nanoTime(); double dt = Math.min(0.1, (t - last) / 1e9); last = t; boolean held = held();
        if (!held) extra = 1;
        double goal = held ? Math.max(1, Math.min(40, close.get() * extra)) : 1;
        now = smooth.get() ? now + (goal - now) * (1 - Math.exp(-dt * 16)) : goal;
        if (Math.abs(now - goal) < 0.002) now = goal;
        return now == 1 ? fov : (float) (fov / now);
    }
    public double mouse(double turn) { return slow.get() && now > 1.01 && on() ? turn / now : turn; }
    /** True when the wheel was used for the zoom, so the hotbar stays. */
    public boolean scroll(double by) { if (!held() || !wheel.get()) return false; extra = Math.max(0.3, Math.min(10, extra * Math.pow(1.18, by))); return true; }
}
