package dev.noxara.client.speed;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import java.util.Arrays;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;

/**
 * Measures the optimizers in the player's own world, on the player's own PC. Every setup runs twice in a mixed order,
 * so a passing cloud or a loading chunk does not decide the result.
 */
public final class SpeedTest {
    public record Result(String name, int fps, int low) { }
    private static final String[] NAMES = {"Everything on", "Smart HUD off", "Behind walls off", "Everything off"};
    private static final int[] ORDER = {0, 1, 2, 3, 3, 2, 1, 0};
    private static final long SETTLE = 900_000_000L, LENGTH = 2_600_000_000L;
    public static List<Result> last = List.of(); public static String note = "";
    private static int step = -1; private static long from, before; private static boolean hud, walls;
    private static final double[][] times = new double[4][]; private static final int[] many = new int[4];

    public static boolean running() { return step >= 0; }
    public static void start() {
        Minecraft game = Minecraft.getInstance(); if (running() || game.player == null) return;
        hud = Mods.BOOST.smartHud.get(); walls = Mods.BOOST.walls.get(); Mods.BOOST.turn(true);
        for (int i = 0; i < 4; i++) { times[i] = new double[60000]; many[i] = 0; }
        step = 0; from = System.nanoTime(); before = 0; apply(); game.gui.setScreen(null);
    }
    private static void apply() { int k = ORDER[step]; Mods.BOOST.smartHud.set(k == 0 || k == 2); Mods.BOOST.walls.set(k == 0 || k == 1); }
    private static void stop() { step = -1; Mods.BOOST.smartHud.set(hud); Mods.BOOST.walls.set(walls); }

    /** Called once per frame. */
    public static void frame(long now) {
        if (step < 0) return;
        Minecraft game = Minecraft.getInstance();
        if (game.player == null || game.gui.screen() != null) { stop(); note = "The last test was stopped, because a menu was opened"; return; }
        int k = ORDER[step]; long in = now - from;
        if (in > SETTLE && before != 0 && many[k] < times[k].length) times[k][many[k]++] = (now - before) / 1e6;
        before = now;
        if (in < SETTLE + LENGTH) return;
        step++; from = now; before = 0;
        if (step < ORDER.length) { apply(); return; }
        stop(); Result[] all = new Result[4]; StringBuilder log = new StringBuilder();
        for (int i = 0; i < 4; i++) {
            double[] t = Arrays.copyOf(times[i], Math.max(1, many[i])); double sum = 0; for (double v : t) sum += v; Arrays.sort(t);
            // The slowest one percent of all frames is what feels like stutter.
            int n = Math.max(1, t.length / 100); double slow = 0; for (int j = 0; j < n; j++) slow += t[t.length - 1 - j];
            all[i] = new Result(NAMES[i], (int) Math.round(1000 * t.length / Math.max(0.001, sum)), (int) Math.round(1000 * n / Math.max(0.001, slow))); times[i] = null;
            log.append(' ').append(NAMES[i]).append(' ').append(all[i].fps).append('/').append(all[i].low).append(',');
        }
        last = List.of(all); boolean capped = game.options.enableVsync().get() || game.options.framerateLimit().get() < 260;
        note = capped ? "VSync or a frame limit is on, so the numbers can't go higher" : "Average FPS, and the slowest 1% behind it";
        Noxara.LOG.info("Speed test (fps/1% low):{} {}x{}, {} chunks, hidden {}, capped {}", log, game.getWindow().getWidth(), game.getWindow().getHeight(), game.options.renderDistance().get(), Walls.count, capped);
        game.gui.setScreen(new dev.noxara.client.screen.MenuScreen(null, "Performance"));
    }
    private static int wait = Boolean.getBoolean("noxara.speedtest") ? 400 : -1;
    public static void tick(Minecraft game) {
        if (wait >= 0 && wait-- == 0) start(); // -Dnoxara.speedtest=true starts it by itself, for tests
        if (step >= 0) game.gui.hud.setOverlayMessage(Component.literal("Speed test " + (step + 1) + " of " + ORDER.length + ". Stand still, don't press anything"), false);
    }
}
