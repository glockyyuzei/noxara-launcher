package dev.noxara.client;

import dev.noxara.client.gfx.Island;
import dev.noxara.client.gfx.IslandState;
import dev.noxara.client.gfx.Ui;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.resources.Identifier;

/** The look of the menus. When it is off, every Minecraft screen is exactly as it was. */
public final class Theme {
    private static Island island;
    private static boolean failed;
    private static long last;

    public static boolean on() { return Mods.LOOK.theme.get() && !failed; }
    /** A theme must never stop someone from playing. After an error the normal menus come back. */
    public static void fail(Throwable e) {
        failed = true; Noxara.LOG.error("The Noxara menus are off until the next start", e);
        Minecraft game = Minecraft.getInstance();
        game.execute(() -> { var now = game.gui.screen(); if (now instanceof dev.noxara.client.screen.NoxaraTitle || now instanceof dev.noxara.client.screen.NoxaraPause) game.gui.setScreen(game.level == null ? null : new net.minecraft.client.gui.screens.PauseScreen(true)); });
    }

    /** The moving background. With blocks set, the island is in front and moves away from the mouse. */
    public static void background(GuiGraphicsExtractor g, int mouseX, int mouseY, boolean blocks, boolean free, boolean gate) {
        try {
            Ui ui = Noxara.ui(g);
            if (island == null) { island = new Island(Minecraft.getInstance().getResourceManager().open(Ui.id("island/home.bin"))); island.scatter(); }
            long now = System.nanoTime(); float dt = last == 0 ? 0 : Math.min((now - last) / 1e9f, 0.05f); last = now;
            boolean moves = Mods.LOOK.moving.get();
            float mx = (mouseX + 0.5f) / g.guiWidth(), my = (mouseY + 0.5f) / g.guiHeight();
            island.goalX = moves ? mx * 2 - 1 : 0; island.goalY = moves ? 1 - my * 2 : 0; island.gateOpen = gate && moves;
            if (moves) island.step(dt, mx, my, blocks && free, ui.w, ui.h); else island.step(5, 0, 0, false, ui.w, ui.h);
            ui.begin(); ui.sky(island.lookX, island.lookY); ui.end();
            if (!blocks) return;
            int fine = ui.w * (long) ui.h <= 2100000L ? 2 : 1;
            ((dev.noxara.client.mixin.GraphicsAccess) g).noxara$state().addPicturesInPictureState(new IslandState(island, g.guiWidth(), g.guiHeight(), fine));
        } catch (Exception e) { fail(e); }
    }

    /** Draws Minecraft's own buttons, sliders and text fields in the Noxara style. Returns false for everything else. */
    public static boolean sprite(GuiGraphicsExtractor g, Identifier id, int x, int y, int w, int h, int color) {
        String path = id.getPath();
        if (!path.startsWith("widget/") || !id.getNamespace().equals("minecraft") || !on()) return false;
        int fill, line;
        switch (path) {
            case "widget/button" -> { fill = 0xD8111215; line = 0x2EFFFFFF; }
            case "widget/button_highlighted", "widget/slider_handle_highlighted" -> { fill = 0xF0363A41; line = 0x8CFFFFFF; }
            case "widget/button_disabled" -> { fill = 0x90111215; line = 0x16FFFFFF; }
            case "widget/slider" -> { fill = 0xC80B0C0E; line = 0x24FFFFFF; }
            case "widget/slider_highlighted" -> { fill = 0xE0181A1D; line = 0x60FFFFFF; }
            case "widget/slider_handle" -> { fill = 0xFF3A3E45; line = 0x50FFFFFF; }
            case "widget/text_field" -> { fill = 0xE00B0C0E; line = 0x30FFFFFF; }
            case "widget/text_field_highlighted" -> { fill = 0xF00B0C0E; line = 0xB0FFFFFF; }
            default -> { return false; }
        }
        double a = (color >>> 24) / 255.0;
        // The sizes come in Minecraft's units, and the place may be moved by a list that scrolls.
        Ui ui = Noxara.ui(g); int k = ui.gui();
        ui.begin(); ui.box(x * k, y * k, w * k, h * k, Math.min(ui.px(8), Math.max(3, h * k / 4)), Ui.alpha(fill, a), Ui.alpha(line, a)); ui.end();
        return true;
    }
}
