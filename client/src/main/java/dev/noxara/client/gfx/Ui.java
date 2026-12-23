package dev.noxara.client.gfx;

import com.mojang.blaze3d.platform.NativeImage;
import java.util.HashMap;
import java.util.Map;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;
import net.minecraft.world.item.ItemStack;

/**
 * Draws the Noxara look with Minecraft's own drawing code, so it works with every graphics API.
 * Between begin() and end() all numbers are real pixels of the window. That keeps lines and text sharp
 * at every GUI scale. px() turns the menu's unit into pixels.
 */
public final class Ui {
    public static final int INK = 0xFFF2F3F5, SOFT = 0xFFA9ADB5, LINE = 0x1CFFFFFF, DARK = 0xFF0C0D10, PANEL = 0xF00F1013;
    private static final Identifier SKY = id("textures/gui/sky.png"), LOGO = id("textures/gui/logo.png");
    private static final int[] ICONS = {16, 20, 24, 32, 48};
    private static final Map<Integer, Identifier> CORNERS = new HashMap<>();
    private static final Map<String, Component> TEXTS = new HashMap<>();
    private static final Style[] STYLES = new Style[128];

    public final GuiGraphicsExtractor g;
    public final int w, h;
    /** How many pixels one unit of the menu is. */
    public final float s;
    private final int gui;
    /** Everything is drawn this strong. Motion uses it to fade a whole menu in and out. */
    public static float fade = 1;
    private static int f(int color) { return fade >= 1 ? color : alpha(color, fade); }

    public Ui(GuiGraphicsExtractor g, double extra) {
        this.g = g;
        var window = Minecraft.getInstance().getWindow();
        gui = Math.max(1, window.getGuiScale());
        w = window.getWidth(); h = window.getHeight();
        s = scale(w, h, extra);
    }
    public static float scale(int w, int h, double extra) { return (float) (Math.max(1, Math.min(w / 1360.0, h / 800.0)) * extra); }
    public static Identifier id(String path) { return Identifier.fromNamespaceAndPath("noxara", path); }

    public Ui begin() { g.pose().pushMatrix(); g.pose().scale(1f / gui, 1f / gui); return this; }
    public void end() { g.pose().popMatrix(); }
    public int px(double units) { return (int) Math.round(units * s); }
    public int gui() { return gui; }

    // ---- Shapes ----
    public void fill(int x, int y, int w, int h, int color) { if (w > 0 && h > 0 && color >>> 24 != 0) g.fill(x, y, x + w, y + h, f(color)); }

    public void round(int x, int y, int w, int h, int r, int color) {
        r = Math.min(r, Math.min(w, h) / 2);
        if (r < 1) { fill(x, y, w, h, color); return; }
        corners(corner(r, 0), x, y, w, h, r, color);
        fill(x + r, y, w - 2 * r, r, color);
        fill(x, y + r, w, h - 2 * r, color);
        fill(x + r, y + h - r, w - 2 * r, r, color);
    }
    /** A thin line around a round box. */
    public void ring(int x, int y, int w, int h, int r, int color) { ring(x, y, w, h, r, Math.max(1, Math.round(s)), color); }
    public void ring(int x, int y, int w, int h, int r, int t, int color) {
        r = Math.max(t, Math.min(r, Math.min(w, h) / 2));
        corners(corner(r, t), x, y, w, h, r, color);
        fill(x + r, y, w - 2 * r, t, color); fill(x + r, y + h - t, w - 2 * r, t, color);
        fill(x, y + r, t, h - 2 * r, color); fill(x + w - t, y + r, t, h - 2 * r, color);
    }
    public void box(int x, int y, int w, int h, int r, int color, int line) { round(x, y, w, h, r, color); ring(x, y, w, h, r, line); }

    private void corners(Identifier tex, int x, int y, int w, int h, int r, int color) {
        int d = r * 2; color = f(color);
        g.blit(RenderPipelines.GUI_TEXTURED, tex, x, y, 0, 0, r, r, d, d, color);
        g.blit(RenderPipelines.GUI_TEXTURED, tex, x + w - r, y, r, 0, r, r, d, d, color);
        g.blit(RenderPipelines.GUI_TEXTURED, tex, x, y + h - r, 0, r, r, r, d, d, color);
        g.blit(RenderPipelines.GUI_TEXTURED, tex, x + w - r, y + h - r, r, r, r, r, d, d, color);
    }
    /** A disc or a ring of exactly this size, made once, so every corner is smooth. */
    private static Identifier corner(int r, int t) {
        return CORNERS.computeIfAbsent(r * 64 + t, k -> {
            NativeImage image = new NativeImage(r * 2, r * 2, false);
            for (int y = 0; y < r * 2; y++) for (int x = 0; x < r * 2; x++) {
                double d = Math.hypot(x + 0.5 - r, y + 0.5 - r), a = clamp(r - d + 0.5) * (t == 0 ? 1 : clamp(d - (r - t) + 0.5));
                image.setPixel(x, y, (int) Math.round(a * 255) << 24 | 0xFFFFFF);
            }
            Identifier id = id("made/corner_" + r + "_" + t);
            Minecraft.getInstance().getTextureManager().register(id, new DynamicTexture(id::toString, image));
            return id;
        });
    }
    private static double clamp(double v) { return Math.max(0, Math.min(1, v)); }

    // ---- Text ----
    private static Style style(int size, boolean bold) {
        size = Math.max(10, size > 40 ? size > 45 ? 48 : 44 : size);
        int k = size + (bold ? 64 : 0);
        if (STYLES[k] == null) STYLES[k] = Style.EMPTY.withFont(new FontDescription.Resource(id((bold ? "b" : "i") + size)));
        return STYLES[k];
    }
    public Component font(Component text, double units, boolean bold) { return text.copy().withStyle(style(px(units), bold)); }
    private Component make(String text, double units, boolean bold) {
        if (TEXTS.size() > 4000) TEXTS.clear();
        return TEXTS.computeIfAbsent((bold ? "b" : "i") + px(units) + text, k -> Component.literal(text).withStyle(style(px(units), bold)));
    }
    private static Font f() { return Minecraft.getInstance().font; }
    public int width(String text, double units, boolean bold) { return f().width(make(text, units, bold)); }

    /** Draws text with its middle at y. Returns the width. */
    public int text(String text, int x, int middle, double units, boolean bold, int color) { return text(make(text, units, bold), x, middle, units, color, false); }
    public int text(Component text, int x, int middle, double units, int color, boolean shadow) {
        // Minecraft puts the base line 7 pixels under y. Capital letters of Inter are 0.727 high.
        int y = Math.round(middle + px(units) * 0.3635f) - 7; color = f(color); if (color >>> 24 < 5) return f().width(text); // Minecraft draws a color with almost no alpha as solid
        if (shadow) g.text(f(), text, x + 1, y + 1, (color >>> 25) << 24, false);
        g.text(f(), text, x, y, color, false);
        return f().width(text);
    }
    public void center(String text, int x, int middle, double units, boolean bold, int color) { text(text, x - width(text, units, bold) / 2, middle, units, bold, color); }
    public void right(String text, int x, int middle, double units, boolean bold, int color) { text(text, x - width(text, units, bold), middle, units, bold, color); }
    public String cut(String text, double units, boolean bold, int max) {
        if (width(text, units, bold) <= max) return text;
        int n = text.length();
        while (n > 1 && width(text.substring(0, n) + "…", units, bold) > max) n--;
        return text.substring(0, n) + "…";
    }

    // ---- Pictures ----
    public void icon(Icon icon, int cx, int cy, double units, int color) {
        int size = px(units), sheet = ICONS[ICONS.length - 1];
        for (int c : ICONS) if (c >= size) { sheet = c; break; }
        // Icons keep the size they were drawn in when that is close enough, because that is the sharpest.
        int near = sheet; for (int c : ICONS) if (Math.abs(c - size) < Math.abs(near - size)) near = c;
        if (Math.abs(near - size) <= 2) sheet = size = near;
        int k = icon.ordinal();
        g.blit(RenderPipelines.GUI_TEXTURED, id("textures/gui/icons" + sheet + ".png"), cx - size / 2, cy - size / 2, k % 8 * sheet, k / 8 * sheet, size, size, sheet, sheet, sheet * 8, sheet * 10, f(color));
    }
    public void logo(int cx, int cy, double units, int color) {
        int hh = px(units), ww = Math.round(hh * 0.84f);
        g.blit(RenderPipelines.GUI_TEXTURED, LOGO, cx - ww / 2, cy - hh / 2, 0, 0, ww, hh, 252, 300, 252, 300, f(color));
    }
    /** The valley behind the island. It fills the window and moves a little with the mouse. */
    public void sky(float lookX, float lookY) {
        float k = Math.max(w / 1920f, h / 1080f) * 1.05f;
        int ww = Math.round(1920 * k), hh = Math.round(1080 * k), x = Math.round((w - ww) / 2f * (1 + lookX * 0.9f)), y = Math.round((h - hh) / 2f * (1 - lookY * 0.9f));
        g.blit(RenderPipelines.GUI_TEXTURED, SKY, x, y, 0, 0, ww, hh, 1920, 1080, 1920, 1080, -1);
    }
    public void item(ItemStack stack, int x, int y, int size) {
        g.pose().pushMatrix(); g.pose().translate(x, y); g.pose().scale(size / 16f, size / 16f); g.item(stack, 0, 0); g.pose().popMatrix();
    }

    // ---- Colors ----
    public static int alpha(int color, double a) { return (int) Math.round((color >>> 24) * Math.max(0, Math.min(1, a))) << 24 | color & 0xFFFFFF; }
    public static int mix(int a, int b, float t) {
        int r = 0; for (int k = 0; k < 32; k += 8) r |= Math.round((a >>> k & 255) + ((b >>> k & 255) - (a >>> k & 255)) * t) << k;
        return r;
    }
}
