package dev.noxara.client.mods;

import dev.noxara.client.gfx.Ui;
import dev.noxara.core.Mod;
import dev.noxara.core.Setting;

public final class Crosshair extends Mod {
    private final Setting.Choice shape = add(new Setting.Choice("Shape", "Cross", "Cross", "Dot", "Circle", "T"));
    private final Setting.Range length = add(new Setting.Range("Length", 6, 1, 20, 1, " px")), thick = add(new Setting.Range("Thickness", 2, 1, 6, 1, " px")), gap = add(new Setting.Range("Gap", 3, 0, 12, 1, " px"));
    private final Setting.Toggle dot = add(new Setting.Toggle("Dot in the middle", false)), edge = add(new Setting.Toggle("Dark outline", true));
    private final Setting.Tint tint = add(new Setting.Tint("Color", 0xFFFFFF));
    private final Setting.Range clear = add(new Setting.Range("Strength", 100, 20, 100, 5, "%"));
    Crosshair() { super("crosshair", "Crosshair", "Your own crosshair", "crosshair", false); in("PvP"); }

    public void paint(Ui ui, int cx, int cy) {
        int k = Math.max(1, Math.round(ui.s)), l = (int) (length.get() * k), t = (int) (thick.get() * k), g = (int) (gap.get() * k), c = Ui.alpha(tint.solid(), clear.get() / 100);
        // Both passes together: first the outline, then the color, so the outline never covers the color.
        for (int pass = edge.get() ? 0 : 1; pass < 2; pass++) {
            int o = pass == 0 ? k : 0, color = pass == 0 ? Ui.alpha(0xC0000000, clear.get() / 100) : c, a = t / 2, b = t - a;
            if (shape.is("Cross") || shape.is("T")) {
                box(ui, cx - g - l, cy - a, cx - g, cy + b, o, color); box(ui, cx + g + (t & 1), cy - a, cx + g + l + (t & 1), cy + b, o, color); box(ui, cx - a, cy + g + (t & 1), cx + b, cy + g + l + (t & 1), o, color);
                if (shape.is("Cross")) box(ui, cx - a, cy - g - l, cx + b, cy - g, o, color);
            }
            if (shape.is("Circle")) { int r = l + g; ui.ring(cx - r - o, cy - r - o, (r + o) * 2, (r + o) * 2, r + o, t + o * 2, color); }
            if (shape.is("Dot") || dot.get()) { int r = Math.max(t, shape.is("Dot") ? t + k : t); box(ui, cx - r / 2, cy - r / 2, cx - r / 2 + r, cy - r / 2 + r, o, color); }
        }
    }
    private static void box(Ui ui, int x0, int y0, int x1, int y1, int o, int color) { ui.fill(x0 - o, y0 - o, x1 - x0 + o * 2, y1 - y0 + o * 2, color); }
}
