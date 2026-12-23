package dev.noxara.client.mods;

import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.vertex.PoseStack;
import dev.noxara.client.Keybinds;
import dev.noxara.client.Noxara;
import dev.noxara.client.gfx.Ui;
import dev.noxara.core.Mod;
import dev.noxara.core.Setting;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.Collection;
import java.util.Locale;
import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.debug.DebugScreenEntries;
import net.minecraft.client.gui.components.debug.DebugScreenEntryStatus;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.particles.ParticleOptions;
import net.minecraft.core.particles.ParticleTypes;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.Input;

/** Mods that change how something in Minecraft looks or feels. The mixin package asks them at the right moment. */
public final class Tweaks {
    /** Reads the true time of the world, also while Time Changer shows another one. */
    static boolean raw;
    public static long realTime(ClientLevel level) { raw = true; try { return level.getOverworldClockTime(); } finally { raw = false; } }

    // ---- PvP ----
    public static final class HitColor extends Mod {
        private final Setting.Tint color = add(new Setting.Tint("Color", 0xFF3B3B)); private final Setting.Range strong = add(new Setting.Range("Strength", 30, 0, 100, 5, "%")); private int now = 0xB2FF0000;
        HitColor() { super("hitcolor", "Hit Color", "The color flash when something is hit", "droplet", false); in("PvP"); }
        /** Minecraft keeps the color in a small picture. It is only painted again when the setting changed. */
        void tick(Minecraft g) {
            int want = on() ? Math.round((1 - strong.f() / 100) * 255) << 24 | color.get() : 0xB2FF0000; if (want == now) return; now = want;
            var texture = ((dev.noxara.client.mixin.OverlayAccess) g.gameRenderer.overlayTexture()).noxara$texture(); NativeImage p = texture.getPixels(); if (p == null) return;
            for (int y = 0; y < 8; y++) for (int x = 0; x < 16; x++) p.setPixel(x, y, want); texture.upload();
        }
    }
    public static final class HurtCam extends Mod {
        private final Setting.Range shake = add(new Setting.Range("Shake", 30, 0, 100, 5, "%"));
        HurtCam() { super("hurt", "Hurt Cam", "How much the screen tilts when you are hit", "activity", false); in("PvP"); }
        public float tilt(float normal) { return on() ? shake.f() / 100 : normal; }
    }
    public static final class Tnt extends Mod {
        private final Setting.Toggle color = add(new Setting.Toggle("Color by time", true)), exact = add(new Setting.Toggle("Tenths", true));
        Tnt() { super("tnt", "TNT Countdown", "Seconds until it blows, over lit TNT", "bomb", false); in("PvP"); }
        public Component text(float ticks) { double s = Math.max(0, ticks / 20); int c = !color.get() ? 0xFFFFFF : s > 2.5 ? 0x8FE3A8 : s > 1.2 ? 0xFFD27A : 0xFF6B6B; return Component.literal(String.format(Locale.ROOT, exact.get() ? "%.1f" : "%.0f", s)).withStyle(Style.EMPTY.withColor(c)); }
    }
    /** Uses the boxes that Minecraft already has behind F3. */
    public static final class Shown extends Mod {
        private final Identifier what; private boolean set;
        Shown(String id, String name, String about, String icon, String group, Identifier what) { super(id, name, about, icon, false); this.what = what; in(group); }
        void tick(Minecraft g) { if (on() == set) return; set = on(); g.debugEntries.setStatus(what, set ? DebugScreenEntryStatus.ALWAYS_ON : DebugScreenEntryStatus.NEVER); }
    }
    static Shown hitbox() { return new Shown("hitbox", "Hitbox", "Boxes around mobs and players", "scan", "PvP", DebugScreenEntries.ENTITY_HITBOXES); }
    static Shown chunks() { return new Shown("chunk", "Chunk Borders", "Lines between chunks", "grid", "Visual", DebugScreenEntries.CHUNK_BORDERS); }

    // ---- Visual ----
    public static final class Outline extends Mod {
        private final Setting.Tint color = add(new Setting.Tint("Color", 0xF2F3F5)); private final Setting.Range strong = add(new Setting.Range("Strength", 90, 10, 100, 5, "%")), width = add(new Setting.Range("Width", 2, 1, 8, 0.5, "x"));
        Outline() { super("outline", "Block Outline", "The lines around the block you aim at", "cuboid", false); in("Visual"); }
        public int color(int normal) { return on() ? Math.round(strong.f() * 2.55f) << 24 | color.get() : normal; }
        public float width(float normal) { return on() ? normal * width.f() : normal; }
    }
    public static final class Light extends Mod {
        private final Setting.Range bright = add(new Setting.Range("Brightness", 100, 10, 100, 5, "%"));
        Light() { super("light", "Lighting", "See in the dark", "sun", false); in("Visual"); }
        public float amount() { return on() ? bright.f() / 100 : 0; }
    }
    public static final class Time extends Mod {
        private final Setting.Choice time = add(new Setting.Choice("Time", "Sunset", "Day", "Sunset", "Night", "Midnight")); private final Setting.Range shift = add(new Setting.Range("Fine tuning", 0, -3000, 3000, 100, ""));
        Time() { super("time", "Time Changer", "Your own time of day. Only you see it", "sunset", false); in("Visual"); }
        public boolean active() { return on() && !raw && Minecraft.getInstance().isSameThread(); }
        public long ticks(long real) { return Math.floorDiv(real, 24000L) * 24000L + Math.floorMod((time.is("Day") ? 6000 : time.is("Sunset") ? 12600 : time.is("Night") ? 14500 : 18000) + Math.round(shift.get()), 24000); }
    }
    public static final class Weather extends Mod {
        private final Setting.Choice kind = add(new Setting.Choice("Weather", "Clear", "Clear", "Rain", "Thunder"));
        Weather() { super("weather", "Weather Changer", "Your own weather. Only you see it", "rain", false); in("Visual"); }
        public float rain(float real) { return !on() ? real : kind.is("Clear") ? 0 : 1; }
        public float thunder(float real) { return !on() ? real : kind.is("Thunder") ? 1 : 0; }
    }
    public static final class Fog extends Mod {
        public final Setting.Choice far = add(new Setting.Choice("Fog in the distance", "Off", "Normal", "Far", "Off")); public final Setting.Toggle water = add(new Setting.Toggle("Clear water", true)), nether = add(new Setting.Toggle("In the Nether too", true));
        Fog() { super("fog", "Fog Customizer", "Less fog, or none", "fog", false); in("Visual"); }
    }
    public static final class Particles extends Mod {
        private final Setting.Range all = add(new Setting.Range("All particles", 100, 0, 100, 5, "%")), hits = add(new Setting.Range("Hits", 100, 0, 100, 5, "%")), potions = add(new Setting.Range("Potions", 50, 0, 100, 5, "%")), blasts = add(new Setting.Range("Explosions", 60, 0, 100, 5, "%")), rain = add(new Setting.Range("Rain drops", 100, 0, 100, 5, "%"));
        private final java.util.SplittableRandom random = new java.util.SplittableRandom();
        Particles() { super("particles", "Particle Changer", "Fewer particles, which also helps FPS", "sparkles", false); in("Visual"); }
        public boolean skip(ParticleOptions p) {
            if (!on()) return false; var t = p.getType(); double keep = all.get() / 100;
            if (t == ParticleTypes.CRIT || t == ParticleTypes.ENCHANTED_HIT || t == ParticleTypes.DAMAGE_INDICATOR || t == ParticleTypes.SWEEP_ATTACK) keep *= hits.get() / 100;
            else if (t == ParticleTypes.ENTITY_EFFECT || t == ParticleTypes.EFFECT || t == ParticleTypes.INSTANT_EFFECT || t == ParticleTypes.WITCH) keep *= potions.get() / 100;
            else if (t == ParticleTypes.EXPLOSION || t == ParticleTypes.EXPLOSION_EMITTER || t == ParticleTypes.LARGE_SMOKE || t == ParticleTypes.POOF) keep *= blasts.get() / 100;
            else if (t == ParticleTypes.RAIN || t == ParticleTypes.SPLASH) keep *= rain.get() / 100;
            return keep < 1 && random.nextDouble() >= keep;
        }
    }
    public static final class Hand extends Mod {
        private final Setting.Range size = add(new Setting.Range("Size", 100, 40, 160, 5, "%")), x = add(new Setting.Range("In or out", 0, -50, 50, 5, "")), y = add(new Setting.Range("Up or down", 0, -50, 50, 5, "")), z = add(new Setting.Range("Near or far", 0, -50, 50, 5, ""));
        Hand() { super("hand", "Item Customizer", "Size and place of the items in your hands", "hand", false); in("Visual"); }
        public void apply(PoseStack pose, boolean right) { if (!on()) return; float s = size.f() / 100; pose.translate((right ? 1 : -1) * x.f() / 100, y.f() / 100, z.f() / 100); if (s != 1) { pose.translate((right ? 0.56f : -0.56f) * (1 - s), -0.52f * (1 - s), -0.72f * (1 - s)); pose.scale(s, s, s); } }
    }
    public static final class Clear extends Mod {
        public final Setting.Range fire = add(new Setting.Range("Fire height", 50, 0, 100, 5, "%")); public final Setting.Toggle pumpkin = add(new Setting.Toggle("Pumpkin", false)), snow = add(new Setting.Toggle("Powder snow frost", true)), vignette = add(new Setting.Toggle("Dark corners", false));
        Clear() { super("clear", "Clear View", "Low fire, no pumpkin and no dark corners", "flame", false); in("Visual"); }
        public boolean hides(Identifier id) { String p = id.getPath(); return on() && (!pumpkin.get() && p.contains("pumpkinblur") || !snow.get() && p.contains("powder_snow")); }
    }
    public static final class Names extends Mod {
        public final Setting.Toggle own = add(new Setting.Toggle("My own name", true));
        Names() { super("names", "Nametags", "See your own name when you look at yourself", "tag", true); in("Visual"); }
    }
    /** Whole-screen effects. Each step is a small file in post_effect, because Minecraft reads those numbers from there. */
    public static final class Colors extends Mod {
        private final Setting.Range much = add(new Setting.Range("Saturation", 140, 0, 200, 20, "%"));
        Colors() { super("color", "Color Saturation", "Stronger or weaker colors", "palette", false); in("Visual"); }
        void request(Collection<Identifier> out) { int v = (int) Math.round(much.get() / 20) * 20; if (on() && v != 100) out.add(Ui.id("saturation_" + v)); }
    }
    public static final class Blur extends Mod {
        private final Setting.Range much = add(new Setting.Range("Amount", 40, 10, 80, 10, "%"));
        Blur() { super("blur", "Motion Blur", "Soft trails when you turn", "waves", false); in("Visual"); }
        private long last; private double frame = 1 / 60.0;
        /** The amount is for 60 frames per second. More frames each keep more of the last picture, so the trail lasts as long at any FPS. */
        void request(Collection<Identifier> out) {
            long now = System.nanoTime(); frame += (Math.min(0.1, (now - last) / 1e9) - frame) * 0.05; last = now; if (!on() || Minecraft.getInstance().gui.screen() != null) return;
            int keep = (int) Math.round(Math.pow(much.get() / 100, frame * 60) * 20) * 5; if (keep > 0) out.add(Ui.id("motion_" + Math.min(90, keep)));
        }
    }
    public static final class Items extends Mod {
        public final Setting.Toggle flat = add(new Setting.Toggle("Lie flat", true)); public final Setting.Toggle roll = add(new Setting.Toggle("Turn while falling", true));
        Items() { super("physics", "Item Physics", "Dropped items fall and lie on the ground", "package", false); in("Visual"); }
    }

    // ---- Controls ----
    public static final class Sprint extends Mod {
        private final Setting.Choice sprint = add(new Setting.Choice("Sprint", "Toggle", "Always", "Toggle", "Hold")), sneak = add(new Setting.Choice("Sneak", "Hold", "Toggle", "Hold")); private boolean run, low, wasRun, wasLow;
        Sprint() { super("sprint", "Toggle Sprint", "Sprint and sneak without holding the key", "footprints", true); in("Controls"); }
        public boolean sprinting() { return on() && (sprint.is("Always") || sprint.is("Toggle") && run); }
        public boolean sneaking() { return on() && sneak.is("Toggle") && low; }
        public Input input(Input i) {
            if (!on()) { run = low = false; return i; }
            if (i.sprint() && !wasRun) run = !run; if (i.shift() && !wasLow) low = !low; wasRun = i.sprint(); wasLow = i.shift(); if (!sneak.is("Toggle")) low = false; if (!sprint.is("Toggle")) run = false;
            // The key itself still counts, so holding it works as always.
            return new Input(i.forward(), i.backward(), i.left(), i.right(), i.jump(), sneak.is("Toggle") ? low : i.shift(), sprint.is("Toggle") ? run : sprint.is("Always") || i.sprint());
        }
    }
    public static final class Freelook extends Mod {
        private final Setting.Choice press = add(new Setting.Choice("Press", "Hold", "Hold", "Toggle")); private final Setting.Toggle front = add(new Setting.Toggle("Start from the front", false)); private boolean active, was; private CameraType before; public float yaw, pitch;
        Freelook() { super("freelook", "Freelook", "Look around while you keep walking", "eye", false); in("Controls"); limited(); }
        public boolean active() { return active; }
        /** Hypixel does not allow this, so it stays off there. */
        private static boolean allowed(Minecraft g) { var s = g.getCurrentServer(); return s == null || !s.ip.toLowerCase(Locale.ROOT).contains("hypixel"); }
        void tick(Minecraft g) {
            boolean down = Keybinds.freelook.isDown(), want = on() && g.player != null && g.gui.screen() == null && allowed(g) && (press.is("Hold") ? down : down && !was ? !active : active); was = down; if (want == active) return; active = want;
            if (want) { before = g.options.getCameraType(); yaw = g.player.getYRot() + (front.get() ? 180 : 0); pitch = g.player.getXRot(); g.options.setCameraType(CameraType.THIRD_PERSON_BACK); } else if (before != null) g.options.setCameraType(before);
        }
        /** Returns true when the mouse moved the camera and not the player. */
        public boolean turn(double x, double y) { if (!active) return false; yaw += (float) (x * 0.15); pitch = (float) Math.max(-90, Math.min(90, pitch + y * 0.15)); return true; }
    }
    public static final class Snap extends Mod {
        private final Setting.Choice view = add(new Setting.Choice("View", "Behind", "Behind", "Front")); private boolean active; private CameraType before;
        Snap() { super("snap", "Snaplook", "Hold a key to see yourself from outside", "rotate", false); in("Controls"); }
        void tick(Minecraft g) { boolean want = on() && g.gui.screen() == null && Keybinds.snap.isDown(); if (want == active) return; active = want; if (want) { before = g.options.getCameraType(); g.options.setCameraType(view.is("Front") ? CameraType.THIRD_PERSON_FRONT : CameraType.THIRD_PERSON_BACK); } else if (before != null) g.options.setCameraType(before); }
    }
    public static final class AutoText extends Mod {
        private final Setting.Text[] texts = {add(new Setting.Text("Message 1", "/hub", 200)), add(new Setting.Text("Message 2", "gg", 200)), add(new Setting.Text("Message 3", "", 200))}; private long last;
        AutoText() { super("text", "Auto Text", "One key, one message", "text", false); in("Controls"); limited(); }
        /** At most one message every two seconds, so it can't be used for spam. */
        public void send(Minecraft g, int i) { String t = texts[i].get().trim(); long now = System.currentTimeMillis(); if (!on() || t.isEmpty() || g.getConnection() == null || now - last < 2000) return; last = now; if (t.startsWith("/")) g.getConnection().sendCommand(t.substring(1)); else g.getConnection().sendChat(t); }
    }
    public static final class Tooltips extends Mod {
        private final Setting.Range step = add(new Setting.Range("Speed", 12, 4, 40, 2, "")); private int offset, w, h, most; private long shown;
        Tooltips() { super("tooltips", "Scrollable Tooltips", "Scroll long item texts with the mouse wheel", "scroll", true); in("Controls"); }
        /** Moves a tooltip that is higher than the window. */
        public int place(int y, int screen, int wide, int high) { if (!on()) return y; if (wide != w || high != h) { w = wide; h = high; offset = 0; } most = Math.max(0, high + 8 - screen); shown = System.currentTimeMillis(); if (most == 0) return y; offset = Math.max(0, Math.min(most, offset)); return 4 - offset; }
        public boolean scroll(double by) { if (!on() || most == 0 || System.currentTimeMillis() - shown > 150) return false; offset = (int) Math.max(0, Math.min(most, offset - by * step.get())); return true; }
    }

    // ---- Game screens ----
    public static final class Chat extends Mod {
        public final Setting.Toggle time = add(new Setting.Toggle("Time in front", true)), stack = add(new Setting.Toggle("Put repeats together", true)); public String last = ""; public int times;
        Chat() { super("chat", "Chat", "Times, and repeated lines in one", "chat", false); in("Game"); }
        public Component stamp(Component text, int n) { var out = Component.empty(); if (time.get()) out.append(Component.literal(LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm ")) ).withStyle(Style.EMPTY.withColor(0x8A8E96))); out.append(text); if (n > 1) out.append(Component.literal(" x" + n).withStyle(Style.EMPTY.withColor(0x8A8E96))); return out; }
    }
    public static final class Sounds extends Mod {
        private final Setting.Range hits = vol("Hits"), arrows = vol("Arrow hits"), blasts = vol("Explosions"), steps = vol("Footsteps"), rain = vol("Rain"), mobs = vol("Mobs"), portals = vol("Portals"), anvils = vol("Anvils");
        Sounds() { super("sound", "Better Sounds", "Volume for each kind of sound", "volume", false); in("Game"); }
        private Setting.Range vol(String name) { return add(new Setting.Range(name, 100, 0, 100, 5, "%")); }
        public float volume(Identifier id) {
            if (!on()) return 1; String p = id.getPath(); Setting.Range r = p.startsWith("entity.player.attack") || p.equals("entity.player.hurt") ? hits : p.startsWith("entity.arrow.hit") ? arrows : p.contains("explode") ? blasts : p.endsWith(".step") ? steps : p.startsWith("weather.rain") ? rain : p.contains("portal") ? portals : p.contains("anvil") ? anvils : p.startsWith("entity.") && !p.startsWith("entity.player") && !p.startsWith("entity.item") && !p.startsWith("entity.experience") ? mobs : null;
            return r == null ? 1 : r.f() / 100;
        }
    }
    public static final class Boss extends Mod {
        public final Setting.Toggle show = add(new Setting.Toggle("Show it", true)); public final Setting.Range size = add(new Setting.Range("Size", 100, 50, 150, 5, "%")), down = add(new Setting.Range("Move down", 0, 0, 200, 5, ""));
        Boss() { super("boss", "Boss Bar", "Size and place of the boss bar", "crown", false); in("Game"); }
    }
    public static final class Score extends Mod {
        public final Setting.Toggle show = add(new Setting.Toggle("Show it", true)), numbers = add(new Setting.Toggle("Red numbers", false)); public final Setting.Range size = add(new Setting.Range("Size", 100, 50, 150, 5, "%")), down = add(new Setting.Range("Move down", 0, -150, 150, 5, ""));
        Score() { super("score", "Scoreboard", "The list at the side of the screen", "list", true); in("Game"); }
    }
    public static final class Titles extends Mod {
        public final Setting.Toggle show = add(new Setting.Toggle("Show them", true)); public final Setting.Range size = add(new Setting.Range("Size", 70, 30, 150, 5, "%")), up = add(new Setting.Range("Move up", 0, 0, 150, 5, ""));
        Titles() { super("titles", "Titles", "The big text in the middle of the screen", "type", false); in("Game"); }
    }
    public static final class Tab extends Mod {
        public final Setting.Toggle ping = add(new Setting.Toggle("Ping as a number", true));
        Tab() { super("tab", "Tab Editor", "The player list", "table", false); in("Game"); }
    }
    static void save() { Noxara.save(); }
}
