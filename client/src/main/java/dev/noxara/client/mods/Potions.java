package dev.noxara.client.mods;

import dev.noxara.core.Place;
import dev.noxara.core.Setting;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.world.effect.MobEffectInstance;

public final class Potions extends TextMod {
    private final Setting.Toggle colors = add(new Setting.Toggle("Warn when it ends soon", true));
    public final Setting.Toggle hide = add(new Setting.Toggle("Hide Minecraft's effect icons", false));
    Potions() { super("potions", "Potion Effects", "Your effects and the time that is left", "potions", true, new Place(1, 0.5, -10, 0)); looks(); }

    @Override protected void fill(Minecraft game, boolean demo, List<Line> out) {
        if (game.player != null) {
            List<MobEffectInstance> all = new ArrayList<>(game.player.getActiveEffects());
            all.sort((a, b) -> Boolean.compare(a.isInfiniteDuration(), b.isInfiniteDuration()) * 2 + Integer.compare(a.getDuration(), b.getDuration()));
            for (MobEffectInstance e : all) {
                int s = e.getDuration() / 20; String time = e.isInfiniteDuration() ? "∞" : String.format(java.util.Locale.ROOT, "%d:%02d", s / 60, s % 60);
                add(out, Component.translatable(e.getDescriptionId()).getString() + level(e.getAmplifier()), time, colors.get() && !e.isInfiniteDuration() && s < 10 ? 0xFFFF6B6B : 0);
            }
        }
        if (out.isEmpty() && demo) { add(out, "Speed II", "1:24", 0); add(out, "Strength", "0:08", colors.get() ? 0xFFFF6B6B : 0); }
    }
    private static String level(int amp) { return amp <= 0 ? "" : " " + (amp < 10 ? new String[] {"", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"}[amp] : String.valueOf(amp + 1)); }
}
