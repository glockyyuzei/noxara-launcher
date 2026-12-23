package dev.noxara.client.mods;

import dev.noxara.core.Place;
import dev.noxara.core.Setting;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;

public final class Armor extends TextMod {
    private static final EquipmentSlot[] SLOTS = {EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET, EquipmentSlot.MAINHAND, EquipmentSlot.OFFHAND};
    private final Setting.Choice as = add(new Setting.Choice("Durability", "Percent", "Percent", "Number", "Both"));
    private final Setting.Toggle hand = add(new Setting.Toggle("Held items", true)), names = add(new Setting.Toggle("Item names", false));
    private final Setting.Range warn = add(new Setting.Range("Warn below", 15, 0, 50, 5, "%"));
    private final Setting.Tint alarm = add(new Setting.Tint("Warning color", 0xFF6B6B));
    Armor() { super("armor", "Armor Status", "What you wear and how long it lasts", "armor", true, new Place(1, 1, -10, -10)); looks(); }

    @Override protected void fill(Minecraft game, boolean demo, List<Line> out) {
        if (game.player != null) for (EquipmentSlot slot : SLOTS) if (hand.get() || slot.isArmor()) line(out, game.player.getItemBySlot(slot), -1);
        if (out.isEmpty() && demo) { line(out, new ItemStack(Items.NETHERITE_HELMET), 0.18f); line(out, new ItemStack(Items.DIAMOND_CHESTPLATE), 0.36f); line(out, new ItemStack(Items.IRON_LEGGINGS), 0.09f); line(out, new ItemStack(Items.IRON_BOOTS), 0.88f); }
    }
    private void line(List<Line> out, ItemStack item, float sample) {
        if (item.isEmpty()) return;
        String name = names.get() ? item.getHoverName().getString() : "";
        if (!item.isDamageableItem()) { if (item.getCount() > 1) out.add(new Line(item, name, String.valueOf(item.getCount()), 0)); return; }
        int max = item.getMaxDamage(), left = sample < 0 ? max - item.getDamageValue() : Math.round(max * (1 - sample)), percent = Math.round(left * 100f / max);
        String value = as.is("Percent") ? percent + "%" : as.is("Number") ? String.valueOf(left) : left + " (" + percent + "%)";
        out.add(new Line(item, name, value, percent < warn.get() ? alarm.solid() : 0));
    }
}
