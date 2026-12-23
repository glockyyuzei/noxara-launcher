package dev.noxara.client.mods;

import dev.noxara.client.Noxara;
import dev.noxara.core.Mod;
import dev.noxara.core.Setting;
import java.util.ArrayList;
import java.util.List;
import java.util.OptionalDouble;
import net.minecraft.client.Minecraft;
import net.minecraft.gizmos.GizmoStyle;
import net.minecraft.gizmos.Gizmos;
import net.minecraft.gizmos.TextGizmo;
import net.minecraft.network.chat.Component;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

/** Places that you mark. They are kept for each world and server. Drawn in the world, so they stay sharp in place when you turn. */
public final class Waypoints extends Mod {
    public record Point(String name, String world, String dimension, int x, int y, int z, int color, boolean on) { }
    private static final int[] COLORS = {0xF2F3F5, 0x7CB8FF, 0x7BE0A0, 0xFFC857, 0xFF8A8A, 0xC79BFF};
    private final Setting.Toggle beam = add(new Setting.Toggle("Beam", true)), far = add(new Setting.Toggle("Distance", true)), death = add(new Setting.Toggle("Mark where I died", true)); private final Setting.Range size = add(new Setting.Range("Text size", 100, 50, 200, 10, "%"));
    /** Saved as one text, the points are split by ~. */
    private final Setting.Text saved = new Setting.Text("Saved points", "", 60000); private String read = ""; private final List<Point> all = new ArrayList<>(); private boolean dead;
    Waypoints() { super("waypoints", "Waypoints", "Mark places and find them again", "pin", true); in("Visual"); add(saved); }

    private static String world(Minecraft g) { var s = g.getCurrentServer(); return s != null ? s.ip.toLowerCase(java.util.Locale.ROOT) : g.getSingleplayerServer() != null ? "world " + g.getSingleplayerServer().getWorldData().getLevelName() : "?"; }
    private static String dimension(Minecraft g) { return g.level.dimension().identifier().toString(); }
    private List<Point> all() {
        if (read != saved.get()) { read = saved.get(); all.clear(); for (String line : read.split("~")) { String[] p = line.split("\\|"); if (p.length == 8) try { all.add(new Point(p[0], p[1], p[2], Integer.parseInt(p[3]), Integer.parseInt(p[4]), Integer.parseInt(p[5]), Integer.parseInt(p[6], 16), p[7].equals("1"))); } catch (NumberFormatException ignored) { /* a damaged line */ } } }
        return all;
    }
    private void write(List<Point> next) { StringBuilder s = new StringBuilder(); for (Point p : next) s.append(s.isEmpty() ? "" : "~").append(p.name).append('|').append(p.world).append('|').append(p.dimension).append('|').append(p.x).append('|').append(p.y).append('|').append(p.z).append('|').append(Integer.toHexString(p.color)).append('|').append(p.on ? 1 : 0); saved.set(s.toString()); Noxara.save(); }
    private static String clean(String s) { return s.replaceAll("[|~\\p{Cntrl}\u00a7]", " "); }

    /** The points of this world, of every dimension. */
    public List<Point> world() { Minecraft g = Minecraft.getInstance(); if (g.level == null) return List.of(); String w = clean(world(g)); return all().stream().filter(p -> p.world.equals(w)).toList(); }
    public List<Point> here() { Minecraft g = Minecraft.getInstance(); if (!on() || g.level == null) return List.of(); String d = dimension(g); return world().stream().filter(p -> p.on && p.dimension.equals(d)).toList(); }
    public void remove(Point p) { List<Point> next = new ArrayList<>(all()); next.remove(p); write(next); }
    public void change(Point p, Point to) { List<Point> next = new ArrayList<>(all()); int i = next.indexOf(p); if (i >= 0) next.set(i, to); write(next); }
    public Point flip(Point p) { return new Point(p.name, p.world, p.dimension, p.x, p.y, p.z, p.color, !p.on); }
    public Point rename(Point p, String name) { return new Point(clean(name), p.world, p.dimension, p.x, p.y, p.z, p.color, p.on); }
    public Point paint(Point p) { int i = 0; for (int k = 0; k < COLORS.length; k++) if (COLORS[k] == p.color) i = k; return new Point(p.name, p.world, p.dimension, p.x, p.y, p.z, COLORS[(i + 1) % COLORS.length], p.on); }

    public void add(Minecraft g) { int n = world().size() + 1; put(g, "Point " + n, COLORS[(n - 1) % COLORS.length]); g.gui.hud.setOverlayMessage(Component.literal("Point " + n + " saved. Change it in Mods, Waypoints"), false); }
    private void put(Minecraft g, String name, int color) { if (all().size() >= 300) return; List<Point> next = new ArrayList<>(all()); next.add(new Point(name, clean(world(g)), dimension(g), g.player.getBlockX(), g.player.getBlockY(), g.player.getBlockZ(), color, true)); write(next); }
    void tick(Minecraft g) {
        boolean now = g.player != null && g.player.isDeadOrDying(); if (now && !dead && on() && death.get()) { for (Point p : world()) if (p.name.equals("Last death")) remove(p); put(g, "Last death", 0xFF6B6B); } dead = now;
    }
    /** Called while Minecraft collects the things to draw in the world. */
    public void draw(Vec3 eye) {
        for (Point p : here()) {
            double dx = p.x + 0.5 - eye.x, dy = p.y + 1.6 - eye.y, dz = p.z + 0.5 - eye.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz); int solid = 0xFF000000 | p.color;
            // Far points are drawn closer in the same direction, because Minecraft cuts off what is too far away. The size follows, so it reads the same everywhere.
            double near = Math.min(1, 24 / Math.max(0.01, d)), at = Math.min(d, 24); if (d < 1.5) continue; Vec3 place = new Vec3(eye.x + dx * near, eye.y + dy * near, eye.z + dz * near);
            float s = (float) (Math.max(3, at) * 0.055 * size.get() / 100); double line = s * 0.72; Gizmos.billboardText(p.name, place, new TextGizmo.Style(solid, s, OptionalDouble.empty())).setAlwaysOnTop();
            if (far.get()) Gizmos.billboardText(Math.round(d) + " m", place.add(0, -line, 0), new TextGizmo.Style(0xFFD5D8DD, s * 0.8f, OptionalDouble.empty())).setAlwaysOnTop();
            if (beam.get() && d < 220) { double r = 0.09; Gizmos.cuboid(new AABB(p.x + 0.5 - r, p.y, p.z + 0.5 - r, p.x + 0.5 + r, p.y + 120, p.z + 0.5 + r), GizmoStyle.fill(0x70000000 | p.color)); }
        }
    }
}
