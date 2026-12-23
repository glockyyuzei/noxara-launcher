package dev.noxara.client.mods;

import dev.noxara.core.Clicks;
import dev.noxara.core.Place;
import dev.noxara.core.Setting;
import java.util.List;
import net.minecraft.client.Minecraft;

public final class Cps extends TextMod {
    final Clicks left = new Clicks(), right = new Clicks();
    private final Setting.Choice show = add(new Setting.Choice("Buttons", "Both", "Both", "Left", "Right"));
    Cps() { super("cps", "CPS", "Your clicks per second", "cps", false, new Place(0, 1, 10, -160)); looks(); }

    @Override protected void fill(Minecraft game, boolean demo, List<Line> out) {
        long now = System.currentTimeMillis(); int l = demo ? 8 : left.count(now), r = demo ? 3 : right.count(now);
        add(out, (show.is("Both") ? l + " | " + r : String.valueOf(show.is("Left") ? l : r)) + " CPS");
    }
}
