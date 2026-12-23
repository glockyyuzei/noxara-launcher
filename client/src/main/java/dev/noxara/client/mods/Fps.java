package dev.noxara.client.mods;

import dev.noxara.core.Frames;
import dev.noxara.core.Place;
import dev.noxara.core.Setting;
import java.util.List;
import net.minecraft.client.Minecraft;

public final class Fps extends TextMod {
    final Frames frames = new Frames();
    private final Setting.Toggle low = add(new Setting.Toggle("Show 1% low", false)), time = add(new Setting.Toggle("Show frame time", false));
    Fps() { super("fps", "FPS", "Frames per second, and how steady they are", "fps", true, new Place(0, 0, 10, 10)); looks(); }

    @Override protected void fill(Minecraft game, boolean demo, List<Line> out) {
        int fps = demo && frames.fps == 0 ? 240 : frames.fps, slow = demo && frames.low == 0 ? 180 : frames.low;
        if (!low.get() && !time.get()) { add(out, fps + " FPS"); return; }
        add(out, "FPS", String.valueOf(fps), 0);
        if (low.get()) add(out, "1% low", String.valueOf(slow), 0);
        if (time.get()) add(out, "Frame", String.format(java.util.Locale.ROOT, "%.1f ms", 1000f / Math.max(1, fps)), 0);
    }
}
