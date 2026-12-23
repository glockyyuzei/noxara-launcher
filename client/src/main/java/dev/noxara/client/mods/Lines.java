package dev.noxara.client.mods;

import dev.noxara.client.Keybinds;
import dev.noxara.core.Place;
import dev.noxara.core.Setting;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.core.component.DataComponents;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.ArrowItem;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.EntityHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;

/** HUD mods that are only a few lines of text. Each one is a small class, and Mods lists them all. */
public final class Lines {
    private static final int GOOD = 0xFF8FE3A8, FAIR = 0xFFFFD27A, BAD = 0xFFFF8A8A;
    private static String time(long ms, boolean seconds) { long s = ms / 1000, h = s / 3600, m = s / 60 % 60; return seconds ? h > 0 ? String.format("%d:%02d:%02d", h, m, s % 60) : String.format("%d:%02d", m, s % 60) : h > 0 ? h + " h " + m + " min" : m + " min"; }
    private static String number(double v, int decimals) { return String.format(Locale.ROOT, "%." + decimals + "f", v); }

    static final class Ping extends TextMod {
        private final Setting.Toggle label = add(new Setting.Toggle("Label", true)), color = add(new Setting.Toggle("Color by delay", true));
        Ping() { super("ping", "Ping", "Delay to the server", "signal", false, new Place(1, 0, -10, 10)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            PlayerInfo i = g.player == null || g.getConnection() == null ? null : g.getConnection().getPlayerInfo(g.player.getUUID()); if (i == null && !demo) return;
            int ms = i == null ? 24 : Math.max(0, i.getLatency()); add(out, label.get() ? "Ping" : "", ms + " ms", color.get() ? ms < 80 ? GOOD : ms < 180 ? FAIR : BAD : 0);
        }
    }
    static final class Clock extends TextMod {
        private final Setting.Choice as = add(new Setting.Choice("Format", "24 hour", "24 hour", "12 hour")); private final Setting.Toggle seconds = add(new Setting.Toggle("Seconds", false)), date = add(new Setting.Toggle("Date", false));
        Clock() { super("clock", "Clock", "Your real time", "clock", false, new Place(1, 0, -10, 46)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            LocalDateTime now = LocalDateTime.now(); add(out, now.format(DateTimeFormatter.ofPattern(as.is("24 hour") ? seconds.get() ? "HH:mm:ss" : "HH:mm" : seconds.get() ? "h:mm:ss a" : "h:mm a", Locale.ENGLISH)));
            if (date.get()) add(out, now.format(DateTimeFormatter.ofPattern("EEE, MMM d", Locale.ENGLISH)));
        }
    }
    static final class Days extends TextMod {
        private final Setting.Toggle time = add(new Setting.Toggle("World time", false));
        Days() { super("day", "Day Counter", "Days in this world", "calendar", false, new Place(1, 0, -10, 82)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            long t = g.level == null ? 41 * 24000 + 6000 : Tweaks.realTime(g.level); add(out, "Day", String.valueOf(t / 24000), 0);
            if (time.get()) { long d = (t + 6000) % 24000; add(out, "Time", String.format("%02d:%02d", d / 1000, d % 1000 * 60 / 1000), 0); }
        }
    }
    static final class Playtime extends TextMod {
        private final Setting.Toggle seconds = add(new Setting.Toggle("Seconds", true)), all = add(new Setting.Toggle("Keep counting across worlds", true)); private static final long START = System.currentTimeMillis(); private long here; private Object world;
        Playtime() { super("playtime", "Playtime", "Time played this session", "hourglass", false, new Place(1, 0, -10, 118)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            Object w = g.getConnection(); if (w != world) { world = w; here = System.currentTimeMillis(); } add(out, "Played", time(System.currentTimeMillis() - (all.get() || here == 0 ? START : here), seconds.get()), 0);
        }
    }
    public static final class Stopwatch extends TextMod {
        private final Setting.Toggle small = add(new Setting.Toggle("Tenths", true)); private long from, kept; private boolean runs;
        Stopwatch() { super("stopwatch", "Stopwatch", "Start and stop it with a key", "timer", false, new Place(0.5, 0, 0, 98)); looks(); }
        public void press() { long now = System.currentTimeMillis(); if (runs) kept += now - from; else from = now; runs = !runs; }
        public void clear() { kept = 0; from = System.currentTimeMillis(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) { long ms = kept + (runs ? System.currentTimeMillis() - from : 0); if (demo && ms == 0) ms = 83400; add(out, time(ms, true) + (small.get() ? "." + ms / 100 % 10 : "")); }
    }
    static final class Memory extends TextMod {
        private final Setting.Choice as = add(new Setting.Choice("Show", "Percent", "Percent", "MB"));
        Memory() { super("memory", "Memory Usage", "How much memory the game uses", "memory", false, new Place(1, 0, -10, 154)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) { Runtime r = Runtime.getRuntime(); long used = r.totalMemory() - r.freeMemory(); add(out, "Memory", as.is("Percent") ? used * 100 / r.maxMemory() + "%" : used / 1048576 + " / " + r.maxMemory() / 1048576, 0); }
    }
    static final class Server extends TextMod {
        private final Setting.Toggle count = add(new Setting.Toggle("Player count", false));
        Server() { super("server", "Server Address", "The server you are on", "server", false, new Place(0.5, 0, 0, 62)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            var s = g.getCurrentServer(); add(out, s != null ? s.ip : g.player == null ? "play.example.net" : "Singleplayer");
            if (count.get() && g.getConnection() != null) add(out, "Players", String.valueOf(g.getConnection().getOnlinePlayerIds().size()), 0);
        }
    }
    static final class Speed extends TextMod {
        private final Setting.Choice unit = add(new Setting.Choice("Unit", "Blocks/s", "Blocks/s", "km/h")); private final Setting.Toggle fall = add(new Setting.Toggle("Include falling", false)); private double soft;
        Speed() { super("speed-meter", "Speed", "How fast you move", "wind", false, new Place(0, 0, 10, 190)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            double v = 5.6; if (g.player != null) { Entity e = g.player.getRootVehicle(); double x = e.getX() - e.xo, y = fall.get() ? e.getY() - e.yo : 0, z = e.getZ() - e.zo; v = Math.sqrt(x * x + y * y + z * z) * 20; }
            soft += (v - soft) * 0.4; if (demo && g.player == null) soft = v; add(out, "Speed", number(Math.max(0, soft < 0.05 ? 0 : soft) * (unit.is("km/h") ? 3.6 : 1), 1) + (unit.is("km/h") ? " km/h" : " b/s"), 0);
        }
    }
    static final class Combo extends TextMod {
        private final Setting.Toggle hide = add(new Setting.Toggle("Hide at zero", true)); private final Setting.Range keep = add(new Setting.Range("Reset after", 2, 1, 5, 0.5, " s"));
        private int hits, wait, red, mine; private LivingEntity aim; private long last;
        Combo() { super("combo", "Combo Counter", "Hits in a row without being hit", "swords", false, new Place(0.5, 1, 0, -150)); looks(); }
        void hit(Entity e) { if (e instanceof LivingEntity l) { aim = l; wait = 10; red = l.hurtTime; } }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            if (g.player != null) {
                // Only counts when the server showed that the hit landed.
                if (aim != null) { int now = aim.hurtTime; if (now > red) { hits++; last = System.currentTimeMillis(); aim = null; } else { red = now; if (--wait <= 0) aim = null; } }
                if (g.player.hurtTime > mine || System.currentTimeMillis() - last > keep.get() * 1000) hits = 0;
                mine = g.player.hurtTime;
            }
            int n = demo && hits == 0 ? 4 : hits; if (n > 0 || !hide.get()) add(out, "Combo", String.valueOf(n), 0);
        }
    }
    static final class Reach extends TextMod {
        private final Setting.Range decimals = add(new Setting.Range("Decimals", 2, 0, 3, 1, "")), keep = add(new Setting.Range("Hide after", 3, 1, 10, 1, " s")); private double far; private long at;
        Reach() { super("reach", "Reach Display", "How far away your last hit was", "ruler", false, new Place(0.5, 1, 0, -186)); limited(); looks(); }
        void hit(Entity e) { Minecraft g = Minecraft.getInstance(); Vec3 eye = g.player.getEyePosition(); HitResult h = g.hitResult; far = h instanceof EntityHitResult t && t.getEntity() == e ? h.getLocation().distanceTo(eye) : Math.sqrt(e.getBoundingBox().distanceToSqr(eye)); at = System.currentTimeMillis(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) { if (demo || System.currentTimeMillis() - at < keep.get() * 1000) add(out, "Reach", number(demo && at == 0 ? 2.87 : far, (int) Math.round(decimals.get())), 0); }
    }
    private static int count(Minecraft g, java.util.function.Predicate<ItemStack> what) { int n = 0; var inv = g.player.getInventory(); for (int i = 0; i < inv.getContainerSize(); i++) { ItemStack s = inv.getItem(i); if (!s.isEmpty() && what.test(s)) n += s.getCount(); } return n; }
    static final class Count extends TextMod {
        private final Setting.Toggle hand = add(new Setting.Toggle("Held item", true)), arrows = add(new Setting.Toggle("Arrows", true)), apples = add(new Setting.Toggle("Golden apples", true)), pearls = add(new Setting.Toggle("Ender pearls", true)), totems = add(new Setting.Toggle("Totems", true)), fireworks = add(new Setting.Toggle("Fireworks", false)), zero = add(new Setting.Toggle("Show at zero", false));
        Count() { super("items", "Item Counter", "Counts what you carry", "box", false, new Place(1, 1, -10, -190)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            if (g.player == null) { out.add(new Line(new ItemStack(Items.ARROW), "", "64", 0)); out.add(new Line(new ItemStack(Items.GOLDEN_APPLE), "", "8", 0)); return; }
            ItemStack held = g.player.getMainHandItem(); if (hand.get() && !held.isEmpty() && held.getMaxStackSize() > 1) out.add(new Line(held, "", String.valueOf(count(g, s -> ItemStack.isSameItem(s, held))), 0));
            line(g, out, arrows, Items.ARROW, s -> s.getItem() instanceof ArrowItem); line(g, out, apples, Items.GOLDEN_APPLE, s -> s.is(Items.GOLDEN_APPLE) || s.is(Items.ENCHANTED_GOLDEN_APPLE)); line(g, out, pearls, Items.ENDER_PEARL, s -> s.is(Items.ENDER_PEARL)); line(g, out, totems, Items.TOTEM_OF_UNDYING, s -> s.is(Items.TOTEM_OF_UNDYING)); line(g, out, fireworks, Items.FIREWORK_ROCKET, s -> s.is(Items.FIREWORK_ROCKET));
            if (out.isEmpty() && demo) out.add(new Line(new ItemStack(Items.ARROW), "", "0", 0));
        }
        private void line(Minecraft g, List<Line> out, Setting.Toggle on, Item icon, java.util.function.Predicate<ItemStack> what) { if (!on.get()) return; int n = count(g, what); if (n > 0 || zero.get()) out.add(new Line(new ItemStack(icon), "", String.valueOf(n), 0)); }
    }
    static final class Tracker extends TextMod {
        private record Got(ItemStack item, int n, long at) { }
        private final Setting.Range keep = add(new Setting.Range("Keep for", 4, 1, 10, 1, " s")), most = add(new Setting.Range("Lines", 4, 1, 8, 1, "")); private final Setting.Toggle names = add(new Setting.Toggle("Names", true)); private final List<Got> got = new ArrayList<>();
        Tracker() { super("tracker", "Item Tracker", "What you just picked up", "package", false, new Place(1, 1, -10, -250)); looks(); }
        void add(ItemStack item, int n) { long now = System.currentTimeMillis(); for (int i = 0; i < got.size(); i++) if (ItemStack.isSameItemSameComponents(got.get(i).item, item)) { got.set(i, new Got(got.get(i).item, got.get(i).n + n, now)); return; } got.add(new Got(item.copy(), n, now)); while (got.size() > most.get()) got.removeFirst(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) { got.removeIf(e -> System.currentTimeMillis() - e.at > keep.get() * 1000); for (Got e : got) out.add(new Line(e.item, names.get() ? e.item.getHoverName().getString() : "", "+" + e.n, GOOD)); if (out.isEmpty() && demo) out.add(new Line(new ItemStack(Items.DIAMOND), names.get() ? "Diamond" : "", "+3", GOOD)); }
    }
    static final class Cooldowns extends TextMod {
        private final Setting.Toggle attack = add(new Setting.Toggle("Attack too", false)); private final Map<Item, float[]> seen = new HashMap<>();
        Cooldowns() { super("cooldown", "Cooldowns", "Pearls, shields and more", "loader", true, new Place(0.5, 1, 160, -10)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            if (g.player != null) {
                var inv = g.player.getInventory(); List<Item> done = new ArrayList<>();
                for (int i = 0; i <= 9; i++) {
                    ItemStack s = i == 9 ? g.player.getOffhandItem() : inv.getItem(i); if (s.isEmpty() || done.contains(s.getItem())) continue;
                    float left = g.player.getCooldowns().getCooldownPercent(s, 0); if (left <= 0) { seen.remove(s.getItem()); continue; } done.add(s.getItem());
                    // Minecraft only tells the share that is left. How fast it shrinks gives the seconds.
                    float[] was = seen.computeIfAbsent(s.getItem(), k -> new float[] {2, 0}); float step = was[0] - left; if (was[0] <= 1 && step > 0) was[1] = left / step / 20; was[0] = left;
                    out.add(new Line(s, "", was[1] > 0 ? number(was[1], 1) : "", 0));
                }
                float a = g.player.getAttackStrengthScale(0); if (attack.get() && a < 1) out.add(new Line(g.player.getMainHandItem().isEmpty() ? null : g.player.getMainHandItem(), g.player.getMainHandItem().isEmpty() ? "Attack" : "", Math.round(a * 100) + "%", 0));
            }
            if (out.isEmpty() && demo) out.add(new Line(new ItemStack(Items.ENDER_PEARL), "", "0.6", 0));
        }
    }
    static final class Pvp extends TextMod {
        private final Setting.Toggle potions = add(new Setting.Toggle("Healing potions", true)), arrows = add(new Setting.Toggle("Arrows", true)), pearls = add(new Setting.Toggle("Pearls", true)), apples = add(new Setting.Toggle("Golden apples", true));
        Pvp() { super("pvp", "PvP Info", "Potions, arrows and pearls in one box", "target", false, new Place(0, 0.5, 10, 0)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            boolean d = g.player == null; if (potions.get()) add(out, "Healing", d ? "6" : String.valueOf(count(g, s -> { var p = s.get(DataComponents.POTION_CONTENTS); if (p == null) return false; for (var e : p.getAllEffects()) if (e.getEffect().value() == net.minecraft.world.effect.MobEffects.INSTANT_HEALTH.value()) return true; return false; })), 0);
            if (arrows.get()) add(out, "Arrows", d ? "64" : String.valueOf(count(g, s -> s.getItem() instanceof ArrowItem)), 0); if (pearls.get()) add(out, "Pearls", d ? "16" : String.valueOf(count(g, s -> s.is(Items.ENDER_PEARL))), 0); if (apples.get()) add(out, "Apples", d ? "8" : String.valueOf(count(g, s -> s.is(Items.GOLDEN_APPLE) || s.is(Items.ENCHANTED_GOLDEN_APPLE))), 0);
        }
    }
    static final class Packs extends TextMod {
        private final Setting.Range most = add(new Setting.Range("How many", 1, 1, 5, 1, "")); private final Setting.Toggle none = add(new Setting.Toggle("Say when there is none", false));
        Packs() { super("packs", "Pack Display", "Your resource pack", "layers", false, new Place(1, 1, -10, -300)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            var all = new ArrayList<>(g.getResourcePackRepository().getSelectedPacks()); for (int i = all.size() - 1; i >= 0 && out.size() < most.get(); i--) { var p = all.get(i); if (p.getId().startsWith("file/")) { String t = p.getTitle().getString().replaceAll("\\u00a7.", "").trim(); add(out, t.length() > 32 ? t.substring(0, 31) + "…" : t); } }
            if (out.isEmpty() && (demo || none.get())) add(out, demo ? "My Pack 16x" : "No resource pack");
        }
    }
    static final class Sprint extends TextMod {
        Sprint() { super("sprint-text", "Sprint Status", "Shows sprinting, sneaking and flying", "footprints", false, new Place(0, 1, 10, -196)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            var p = g.player; if (p == null) { if (demo) add(out, "Sprinting (toggled)"); return; }
            if (p.getAbilities().flying) add(out, "Flying"); else if (p.isShiftKeyDown()) add(out, Mods.SPRINT.sneaking() ? "Sneaking (toggled)" : "Sneaking"); else if (Mods.SPRINT.sprinting()) add(out, "Sprinting (toggled)"); else if (p.isSprinting()) add(out, "Sprinting"); else if (demo) add(out, "Sprinting (toggled)");
        }
    }
    static final class Food extends TextMod {
        private final Setting.Toggle hunger = add(new Setting.Toggle("Hunger too", true));
        Food() { super("saturation", "Saturation", "The hidden food value that heals you", "drumstick", false, new Place(0, 1, 10, -232)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) { var f = g.player == null ? null : g.player.getFoodData(); if (hunger.get()) add(out, "Food", String.valueOf(f == null ? 18 : f.getFoodLevel()), 0); add(out, "Saturation", number(f == null ? 7.4 : f.getSaturationLevel(), 1), 0); }
    }
    static final class Aim extends TextMod {
        private final Setting.Toggle entities = add(new Setting.Toggle("Mobs and players too", true)), id = add(new Setting.Toggle("Show the ID", false));
        Aim() { super("waila", "Block Info", "What you are looking at", "info", false, new Place(0.5, 0, 0, 134)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) {
            if (g.level != null && g.hitResult instanceof BlockHitResult h && h.getType() == HitResult.Type.BLOCK) {
                var s = g.level.getBlockState(h.getBlockPos()); if (!s.isAir()) { ItemStack i = new ItemStack(s.getBlock()); out.add(new Line(i.isEmpty() ? null : i, s.getBlock().getName().getString(), null, 0)); if (id.get()) add(out, net.minecraft.core.registries.BuiltInRegistries.BLOCK.getKey(s.getBlock()).toString()); }
            } else if (entities.get() && g.hitResult instanceof EntityHitResult h) { add(out, h.getEntity().getName().getString()); if (id.get()) add(out, net.minecraft.core.registries.BuiltInRegistries.ENTITY_TYPE.getKey(h.getEntity().getType()).toString()); }
            if (out.isEmpty() && demo) out.add(new Line(new ItemStack(Items.GRASS_BLOCK), "Grass Block", null, 0));
        }
    }
    static final class Ground extends TextMod {
        private final Setting.Toggle sky = add(new Setting.Toggle("Sky light too", true));
        Ground() { super("light-level", "Light Level", "How bright it is where you stand", "bulb", false, new Place(0, 0, 10, 226)); looks(); }
        @Override protected void fill(Minecraft g, boolean demo, List<Line> out) { int b = 7, s = 15; if (g.level != null && g.player != null) { b = g.level.getBrightness(net.minecraft.world.level.LightLayer.BLOCK, g.player.blockPosition()); s = g.level.getBrightness(net.minecraft.world.level.LightLayer.SKY, g.player.blockPosition()); } add(out, "Block light", String.valueOf(b), b == 0 ? BAD : 0); if (sky.get()) add(out, "Sky light", String.valueOf(s), 0); }
    }
}
