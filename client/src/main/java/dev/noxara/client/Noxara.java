package dev.noxara.client;

import dev.noxara.client.gfx.Cloak;
import dev.noxara.client.gfx.Ui;
import dev.noxara.client.mods.Mods;
import dev.noxara.client.mods.Tweaks;
import dev.noxara.core.Store;
import java.io.IOException;
import java.nio.file.Path;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.world.level.Level;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Noxara in the game. The launcher picks the mode with -Dnoxara.mode:
 * "look" only changes the menus, "client" also has the mods, the HUD and the mod menu.
 */
public final class Noxara implements ClientModInitializer {
    public static final Logger LOG = LoggerFactory.getLogger("Noxara");
    public static final boolean CLIENT = !"look".equals(System.getProperty("noxara.mode"));
    public static final String VERSION = FabricLoader.getInstance().getModContainer("noxara").map(m -> m.getMetadata().getVersion().getFriendlyString()).orElse("dev");
    private static Store store;
    private static boolean ready;
    private static long saveAt; private static String place = ""; private static int ticks;

    @Override public void onInitializeClient() {
        // One settings file for every instance. The launcher says where, else it stays in the game folder.
        String home = System.getProperty("noxara.home");
        Path folder = home != null ? Path.of(home) : FabricLoader.getInstance().getConfigDir().resolve("noxara");
        if (CLIENT) Players.start(folder);
        store = new Store(folder.resolve("settings.json"));
        if (!store.load(Mods.ALL)) LOG.warn("The settings file could not be read. Noxara starts with the normal settings");
        Runtime.getRuntime().addShutdownHook(new Thread(() -> { if (saveAt != 0) write(); }, "Noxara save"));
    }

    /** Settings are written a moment after the last change, not on every step of a slider. */
    public static void save() { saveAt = System.currentTimeMillis() + 800; }
    private static void write() {
        saveAt = 0;
        try { store.save(Mods.ALL); } catch (IOException e) { LOG.error("The settings could not be saved", e); }
    }

    /** Called 20 times a second. */
    public static void tick(Minecraft game) {
        if (!ready && game.isGameLoadFinished()) { ready = true; System.out.println("@noxara ready " + VERSION + " " + (CLIENT ? "client" : "look")); }
        if (ready && (game.level == null) != place.equals("menu") || ready && ++ticks % 20 == 0) { String now = where(game); if (!now.equals(place)) System.out.println("@noxara at " + (place = now)); }
        if (saveAt != 0 && System.currentTimeMillis() > saveAt) write();
        if (!CLIENT) return;
        Keybinds.tick(game);
        Players.tick(game);
        Cloak.tick();
        if (game.player != null) Mods.tick(game);
    }

    /** Discord in the launcher shows this. Only the kind of place, never a name or an address. For example "world nether night survival 12". */
    private static String where(Minecraft game) {
        if (game.level == null) return "menu";
        boolean own = game.getSingleplayerServer() != null; var in = game.level.dimension(); long time = Tweaks.realTime(game.level); var mode = game.gameMode == null ? null : game.gameMode.getPlayerMode();
        String dimension = in == Level.OVERWORLD ? "overworld" : in == Level.NETHER ? "nether" : in == Level.END ? "end" : "other";
        return (own ? "world " : "server ") + dimension + (Math.floorMod(time, 24000L) < 13000 ? " day " : " night ") + (game.level.getLevelData().isHardcore() ? "hardcore" : mode == null ? "survival" : mode.getName()) + " " + (own ? time / 24000 : 0);
    }

    public static Ui ui(net.minecraft.client.gui.GuiGraphicsExtractor g) { return new Ui(g, Mods.LOOK.menuSize.get() / 100); }
}
