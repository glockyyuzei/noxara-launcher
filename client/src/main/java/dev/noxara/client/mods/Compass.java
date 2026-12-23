package dev.noxara.client.mods;

import dev.noxara.client.gfx.Ui;
import dev.noxara.core.Place;
import dev.noxara.core.Setting;
import net.minecraft.client.Minecraft;

/** A compass bar. Waypoints show on it too. */
public final class Compass extends HudMod {
    private static final String[] NAMES = {"S", "SW", "W", "NW", "N", "NE", "E", "SE"};
    private final Setting.Range wide = add(new Setting.Range("Width", 260, 140, 460, 10, "")); private final Setting.Toggle degrees = add(new Setting.Toggle("Degrees", true)), points = add(new Setting.Toggle("Waypoints", true)); private final Setting.Tint mark = add(new Setting.Tint("Marker color", 0xF2F3F5));
    Compass() { super("compass", "Direction HUD", "A compass bar at the top", "compass", false, new Place(0.5, 0, 0, 8)); looks(); }
    @Override protected void measure(Ui ui) { w = ui.px(wide.get()); h = ui.px(degrees.get() ? 46 : 32); }
    @Override protected void paint(Ui ui, int x, int y) {
        Minecraft g = Minecraft.getInstance(); backing(ui, x, y, w, h, ui.px(7)); float yaw = g.player == null ? 200 : ((g.gameRenderer.mainCamera().yRot() % 360) + 360) % 360; double unit = w / 180.0; int mid = x + w / 2, line = y + ui.px(16);
        ui.g.enableScissor(x + 2, y, x + w - 2, y + h);
        for (int a = 0; a < 360; a += 15) {
            double d = ((a - yaw) % 360 + 540) % 360 - 180; if (Math.abs(d) > 92) continue; int at = mid + (int) Math.round(d * unit); double fade = 1 - Math.pow(Math.abs(d) / 92, 3);
            if (a % 45 == 0) ui.center(NAMES[a / 45], at, line, a % 90 == 0 ? 15 : 12, a % 90 == 0, Ui.alpha(ink.solid(), fade * (a % 90 == 0 ? 1 : 0.75))); else ui.fill(at, line - ui.px(3), Math.max(1, ui.px(1)), ui.px(6), Ui.alpha(ink.solid(), fade * 0.4));
        }
        if (points.get()) for (Waypoints.Point p : Mods.WAYPOINTS.here()) { double d = g.player == null ? 0 : ((Math.toDegrees(Math.atan2(-(p.x() + 0.5 - g.player.getX()), p.z() + 0.5 - g.player.getZ())) - yaw) % 360 + 540) % 360 - 180; if (Math.abs(d) < 88) { int r = ui.px(7); ui.round(mid + (int) Math.round(d * unit) - r / 2, y + ui.px(26), r, r, r / 2, 0xFF000000 | p.color()); } }
        ui.g.disableScissor(); int t = Math.max(1, ui.px(2)); ui.fill(mid - t / 2, y + ui.px(4), t, ui.px(5), mark.solid());
        if (degrees.get()) ui.center(Math.round((yaw + 180) % 360) % 360 + "°", mid, y + ui.px(34), 12, true, ink.solid());
    }
}
