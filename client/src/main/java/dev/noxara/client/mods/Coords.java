package dev.noxara.client.mods;

import dev.noxara.core.Place;
import dev.noxara.core.Setting;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.core.Direction;
import net.minecraft.network.chat.Component;

public final class Coords extends TextMod {
    private final Setting.Choice shape = add(new Setting.Choice("Layout", "Rows", "Rows", "One line"));
    private final Setting.Toggle facing = add(new Setting.Toggle("Show direction", true)), biome = add(new Setting.Toggle("Show biome", true)), other = add(new Setting.Toggle("Show Nether or Overworld place", false));
    Coords() { super("coords", "Coordinates", "Where you are and which way you look", "coords", true, new Place(0, 0, 10, 46)); looks(); }

    @Override protected void fill(Minecraft game, boolean demo, List<Line> out) {
        var p = game.player;
        if (p != null && game.showOnlyReducedInfo()) { add(out, "Hidden by this server"); return; }
        int x = p == null ? 128 : p.getBlockX(), y = p == null ? 71 : p.getBlockY(), z = p == null ? -342 : p.getBlockZ();
        if (shape.is("Rows")) { add(out, "X", String.valueOf(x), 0); add(out, "Y", String.valueOf(y), 0); add(out, "Z", String.valueOf(z), 0); } else add(out, x + ", " + y + ", " + z);
        if (other.get() && p != null) {
            var here = p.level().dimension();
            if (here == net.minecraft.world.level.Level.NETHER) add(out, "Overworld", x * 8 + ", " + z * 8, 0);
            else if (here == net.minecraft.world.level.Level.OVERWORLD) add(out, "Nether", Math.floorDiv(x, 8) + ", " + Math.floorDiv(z, 8), 0);
        }
        if (facing.get()) add(out, p == null ? "North" : way(p.getDirection()));
        if (biome.get()) add(out, p == null ? "Windswept Hills" : p.level().getBiome(p.blockPosition()).unwrapKey().map(k -> Component.translatable(k.identifier().toLanguageKey("biome")).getString()).orElse(""));
    }
    private static String way(Direction d) {
        return switch (d) { case NORTH -> "North (-Z)"; case SOUTH -> "South (+Z)"; case WEST -> "West (-X)"; case EAST -> "East (+X)"; default -> ""; };
    }
}
