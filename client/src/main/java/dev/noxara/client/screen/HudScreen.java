package dev.noxara.client.screen;

import dev.noxara.client.Noxara;
import dev.noxara.client.gfx.Icon;
import dev.noxara.client.gfx.Ui;
import dev.noxara.client.mods.HudMod;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;

/** Move the HUD parts with the mouse. They stick to edges, the middle and each other. */
public final class HudScreen extends Page {
    private HudMod chosen; private int offX, offY, lineX = -1, lineY = -1; private boolean moving;

    public HudScreen(Screen parent) { super(parent, "noxara.editHud"); }
    HudScreen(Screen parent, HudMod mod) { this(parent); chosen = mod; if (!mod.on()) { mod.turn(true); Noxara.save(); } }

    @Override protected void draw() {
        ui.fill(0, 0, ui.w, ui.h, Ui.alpha(0x66070809, fresh ? Motion.at(since, 0, 0.18) : 1));
        if (moving) { if (lineX >= 0) ui.fill(lineX, 0, 1, ui.h, 0x90FFFFFF); if (lineY >= 0) ui.fill(0, lineY, ui.w, 1, 0x90FFFFFF); }
        boolean any = false;
        for (HudMod m : Mods.HUD) if (m.on()) {
            any = true; int[] at = new int[2];
            Mods.guard(m, () -> { m.refresh(minecraft, true); ui.end(); m.draw(ui.g); ui.begin(); Ui own = m.ui(ui.g); at[0] = m.x(own); at[1] = m.y(own); });
            float l = spot("move:" + m.name, at[0], at[1], m.w, m.h, () -> { chosen = m; offX = mx - at[0]; offY = my - at[1]; }, (px, py) -> drag(m, px, py));
            boolean on = chosen == m; int o = ui.px(2);
            ui.ring(at[0] - o, at[1] - o, m.w + o * 2, m.h + o * 2, ui.px(8), on ? 0xF0FFFFFF : Ui.mix(0x48FFFFFF, 0xB0FFFFFF, l));
            if (on && !moving) tools(m, at[0], at[1]);
        }
        String help = any ? "Drag a part to move it. Scroll on it to change its size." : "No HUD mod is on. Turn one on in Mods.";
        int bw = ui.px(90), bh = ui.px(34), gap = ui.px(6), total = bw * 2 + gap, bx = (ui.w - total) / 2, by = ui.h - bh - ui.px(76);
        int hw = ui.width(help, 13, false) + ui.px(24); ui.round((ui.w - hw) / 2, by - ui.px(42), hw, ui.px(28), ui.px(8), 0xC00F1013); ui.center(help, ui.w / 2, by - ui.px(28), 13, false, Ui.INK);
        ui.round(bx - ui.px(6), by - ui.px(6), total + ui.px(12), bh + ui.px(12), ui.px(11), Ui.PANEL);
        button("Reset all", "Reset all", bx, by, bw, bh, false, () -> { for (HudMod m : Mods.HUD) { m.place().reset(); reset(m); } Noxara.save(); });
        button("Done", "Done", bx + bw + gap, by, bw, bh, true, this::onClose);
    }
    private void tools(HudMod m, int x, int y) {
        int b = ui.px(28), gap = ui.px(4), w = b * 3 + gap * 2, tx = Math.max(ui.px(6), Math.min(ui.w - w - ui.px(6), x + (m.w - w) / 2)), ty = y - b - ui.px(8); if (ty < ui.px(6)) ty = y + m.h + ui.px(8);
        icon("Options of " + m.name, Icon.PENCIL, tx, ty, b, () -> minecraft.gui.setScreen(new MenuScreen(parent instanceof MenuScreen ? null : parent, m)));
        icon("Normal place and size", Icon.RESET, tx + b + gap, ty, b, () -> { m.place().reset(); reset(m); Noxara.save(); });
        icon("Turn off " + m.name, Icon.QUIT, tx + (b + gap) * 2, ty, b, () -> { m.turn(false); chosen = null; Noxara.save(); });
    }
    private static void reset(HudMod m) { for (var s : m.settings) if (s.id.equals("size")) s.reset(); }

    private void drag(HudMod m, int px, int py) {
        moving = true; int x = px - offX, y = py - offY, near = ui.px(7); lineX = lineY = -1;
        // Sticks to: the margin at the edges, the middle, and the sides of the other parts.
        int edge = Math.round(10 * HudMod.unit(ui)), bestX = near + 1, bestY = near + 1, toX = x, toY = y;
        int[][] xs = {{edge, 0}, {ui.w / 2, 1}, {ui.w - edge, 2}}, ys = {{edge, 0}, {ui.h / 2, 1}, {ui.h - edge, 2}};
        for (int[] g : xs) { int d = g[0] - (x + m.w * g[1] / 2); if (Math.abs(d) < bestX) { bestX = Math.abs(d); toX = x + d; lineX = g[0]; } }
        for (int[] g : ys) { int d = g[0] - (y + m.h * g[1] / 2); if (Math.abs(d) < bestY) { bestY = Math.abs(d); toY = y + d; lineY = g[0]; } }
        for (HudMod o : Mods.HUD) if (o != m && o.on()) {
            Ui own = o.ui(ui.g); int ox = o.x(own), oy = o.y(own), space = Math.round(6 * HudMod.unit(ui));
            for (int[] g : new int[][] {{ox, 0}, {ox + o.w, m.w}, {ox + o.w + space, 0}, {ox - space, m.w}}) { int d = g[0] - g[1] - x; if (Math.abs(d) < bestX) { bestX = Math.abs(d); toX = x + d; lineX = g[0]; } }
            for (int[] g : new int[][] {{oy, 0}, {oy + o.h, m.h}, {oy + o.h + space, 0}, {oy - space, m.h}}) { int d = g[0] - g[1] - y; if (Math.abs(d) < bestY) { bestY = Math.abs(d); toY = y + d; lineY = g[0]; } }
        }
        put(m, toX, toY);
    }
    private void put(HudMod m, int x, int y) { float u = HudMod.unit(ui); m.place().moveTo(x / u, y / u, ui.w / u, ui.h / u, m.w / u, m.h / u); }
    @Override protected void released() { if (moving) { moving = false; Noxara.save(); } }
    @Override protected boolean missed() { chosen = null; return false; }

    @Override public boolean mouseScrolled(double sx, double sy, double dx, double dy) {
        for (HudMod m : Mods.HUD) if (m.on()) { Ui own = m.ui(ui.g); int x = m.x(own), y = m.y(own); if (mx >= x && my >= y && mx < x + m.w && my < y + m.h) { for (var s : m.settings) if (s instanceof dev.noxara.core.Setting.Range r && s.id.equals("size")) r.set(r.get() + Math.signum(dy) * 5); chosen = m; Noxara.save(); return true; } }
        return true;
    }
    @Override public boolean keyPressed(KeyEvent e) {
        // With a part chosen, the arrow keys move it by one step.
        if (chosen != null && (e.isLeft() || e.isRight() || e.isUp() || e.isDown())) {
            Ui own = chosen.ui(ui.g); int step = ui.px(e.hasShiftDown() ? 10 : 1); put(chosen, chosen.x(own) + (e.isRight() ? step : e.isLeft() ? -step : 0), chosen.y(own) + (e.isDown() ? step : e.isUp() ? -step : 0)); Noxara.save(); return true;
        }
        return super.keyPressed(e);
    }
}
