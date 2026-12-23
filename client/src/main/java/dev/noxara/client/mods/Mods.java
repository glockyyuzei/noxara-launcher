package dev.noxara.client.mods;

import dev.noxara.client.Noxara;
import dev.noxara.client.gfx.Ui;
import dev.noxara.client.screen.Motion;
import dev.noxara.client.speed.Boost;
import dev.noxara.client.speed.SpeedTest;
import dev.noxara.client.speed.Walls;
import dev.noxara.core.Mod;
import java.util.Collection;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.item.ItemStack;

/** All mods. To add one: make its class and put it in this list. The menu, the HUD editor and the saved file follow. */
public final class Mods {
    public static final Look LOOK = new Look();
    public static final Boost BOOST = new Boost();
    public static final Cps CPS = new Cps();
    public static final Fps FPS = new Fps();
    public static final Potions POTIONS = new Potions();
    public static final Zoom ZOOM = new Zoom();
    public static final Crosshair CROSSHAIR = new Crosshair();
    public static final Lines.Stopwatch STOPWATCH = new Lines.Stopwatch();
    static final Lines.Combo COMBO = new Lines.Combo(); static final Lines.Reach REACH = new Lines.Reach(); static final Lines.Tracker TRACKER = new Lines.Tracker();
    public static final Waypoints WAYPOINTS = new Waypoints();
    public static final Tweaks.HitColor HITCOLOR = new Tweaks.HitColor(); public static final Tweaks.HurtCam HURT = new Tweaks.HurtCam(); public static final Tweaks.Tnt TNT = new Tweaks.Tnt();
    public static final Tweaks.Shown HITBOX = Tweaks.hitbox(), CHUNKS = Tweaks.chunks();
    public static final Tweaks.Outline OUTLINE = new Tweaks.Outline(); public static final Tweaks.Light LIGHT = new Tweaks.Light(); public static final Tweaks.Time TIME = new Tweaks.Time(); public static final Tweaks.Weather WEATHER = new Tweaks.Weather();
    public static final Tweaks.Fog FOG = new Tweaks.Fog(); public static final Tweaks.Particles PARTICLES = new Tweaks.Particles(); public static final Tweaks.Hand HAND = new Tweaks.Hand(); public static final Tweaks.Clear CLEAR = new Tweaks.Clear();
    public static final Tweaks.Names NAMES = new Tweaks.Names(); public static final Tweaks.Colors COLORS = new Tweaks.Colors(); public static final Tweaks.Blur BLUR = new Tweaks.Blur(); public static final Tweaks.Items ITEMS = new Tweaks.Items();
    public static final Tweaks.Sprint SPRINT = new Tweaks.Sprint(); public static final Tweaks.Freelook FREELOOK = new Tweaks.Freelook(); public static final Tweaks.Snap SNAP = new Tweaks.Snap(); public static final Tweaks.AutoText TEXT = new Tweaks.AutoText(); public static final Tweaks.Tooltips TOOLTIPS = new Tweaks.Tooltips();
    public static final Tweaks.Chat CHAT = new Tweaks.Chat(); public static final Tweaks.Sounds SOUNDS = new Tweaks.Sounds(); public static final Tweaks.Boss BOSS = new Tweaks.Boss(); public static final Tweaks.Score SCORE = new Tweaks.Score(); public static final Tweaks.Titles TITLES = new Tweaks.Titles(); public static final Tweaks.Tab TAB = new Tweaks.Tab();

    public static final List<Mod> LIST = java.util.Arrays.asList(
        FPS, new Coords(), new Keys(), CPS, new Armor(), POTIONS, new Lines.Cooldowns().in("PvP"), new Compass(), new Lines.Ping(), new Lines.Clock(), new Lines.Days(), new Lines.Playtime(), STOPWATCH, new Lines.Memory(), new Lines.Server(), new Lines.Speed(), new Lines.Count(), TRACKER, new Lines.Pvp().in("PvP"), new Lines.Packs(), new Lines.Sprint(), new Lines.Food(), new Lines.Aim(), new Lines.Ground(),
        CROSSHAIR, COMBO.in("PvP"), REACH.in("PvP"), HITBOX, HITCOLOR, HURT, TNT,
        WAYPOINTS, OUTLINE, LIGHT, TIME, WEATHER, FOG, PARTICLES, HAND, CLEAR, NAMES, COLORS, BLUR, ITEMS, CHUNKS,
        ZOOM, SPRINT, FREELOOK, SNAP, TOOLTIPS, TEXT,
        SCORE, CHAT, BOSS, TITLES, TAB, SOUNDS);
    public static final List<String> GROUPS = List.of("All", "HUD", "PvP", "Visual", "Controls", "Game", "On");
    public static final List<Mod> ALL = java.util.stream.Stream.concat(LIST.stream(), java.util.stream.Stream.of(LOOK, BOOST)).toList();
    public static final List<HudMod> HUD = LIST.stream().filter(HudMod.class::isInstance).map(HudMod.class::cast).toList();

    /** A mod that throws an error is turned off for this session. It must not crash the game. */
    public static void guard(Mod mod, Runnable work) {
        if (mod.broken) return;
        try { work.run(); } catch (Throwable e) {
            mod.broken = true; Noxara.LOG.error("{} had an error and is off until the next start", mod.name, e);
            Minecraft game = Minecraft.getInstance(); if (game.player != null) game.gui.hud.setOverlayMessage(net.minecraft.network.chat.Component.literal(mod.name + " had an error and was turned off"), false);
        }
    }

    public static void tick(Minecraft game) { Walls.tick(game); SpeedTest.tick(game); FREELOOK.tick(game); SNAP.tick(game); HITCOLOR.tick(game); HITBOX.tick(game); CHUNKS.tick(game); WAYPOINTS.tick(game); for (HudMod m : HUD) if (m.on()) guard(m, () -> m.refresh(game, false)); }
    public static void frame() {
        Motion.frame(); if (!Noxara.CLIENT) return;
        long now = System.nanoTime(); if (FPS.on()) FPS.frames.frame(now); SpeedTest.frame(now); Walls.camera(Minecraft.getInstance().gameRenderer.mainCamera().position());
    }
    public static void hud(GuiGraphicsExtractor g) {
        Minecraft game = Minecraft.getInstance();
        // F3 uses the same corners, and the HUD editor draws the mods itself.
        if (!Noxara.CLIENT || game.player == null || game.debugEntries.isOverlayVisible() || game.gui.screen() instanceof dev.noxara.client.screen.HudScreen) return;
        for (HudMod m : HUD) if (m.on()) guard(m, () -> m.draw(g));
    }
    /** The player hit something. */
    public static void hit(Entity target) { if (COMBO.on()) guard(COMBO, () -> COMBO.hit(target)); if (REACH.on()) guard(REACH, () -> REACH.hit(target)); }
    public static void picked(ItemStack item, int count) { if (TRACKER.on()) guard(TRACKER, () -> TRACKER.add(item, count)); }
    public static void effects(Collection<Identifier> out) { if (Minecraft.getInstance().player == null) return; COLORS.request(out); BLUR.request(out); }
    public static void click(int button) { if (!Noxara.CLIENT) return; long now = System.currentTimeMillis(); if (button == 1) CPS.left.add(now); else if (button == 3) CPS.right.add(now); }

    private static final Identifier CROSS = Identifier.withDefaultNamespace("hud/crosshair");
    public static boolean crosshair(GuiGraphicsExtractor g, Identifier id) {
        if (!Noxara.CLIENT || !CROSSHAIR.on() || !id.equals(CROSS)) return false;
        guard(CROSSHAIR, () -> { Ui ui = new Ui(g, 1); ui.begin(); CROSSHAIR.paint(ui, ui.w / 2, ui.h / 2); ui.end(); });
        return !CROSSHAIR.broken;
    }
}
