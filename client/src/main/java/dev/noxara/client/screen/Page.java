package dev.noxara.client.screen;

import dev.noxara.client.Noxara;
import dev.noxara.client.gfx.Icon;
import dev.noxara.client.gfx.Ui;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

/**
 * Base of Noxara's own screens. A screen draws itself every frame and says what can be clicked while it
 * draws, so what you see and what you can click are always the same. Tab, arrows and Enter work everywhere.
 */
abstract class Page extends Screen {
    interface Drag { void to(int x, int y); }
    private record Spot(String id, int x, int y, int w, int h, Runnable click, Drag drag) { boolean has(double px, double py) { return px >= x && py >= y && px < x + w && py < y + h; } }
    protected final Screen parent;
    protected Ui ui; protected int mx, my;
    private List<Spot> spots = new ArrayList<>(), old = List.of();
    private final Map<String, Float> glow = new HashMap<>();
    private String focus, held; private Drag dragging; private int clipTop = 0, clipBottom = 1 << 20; private boolean keys;
    protected float dt; private long last;
    /** When the screen came up, and if it came from the game and not from another screen. */
    protected long since = System.nanoTime(); protected boolean fresh = true;
    @Override public void added() { super.added(); fresh = Motion.fresh(); since = System.nanoTime(); }

    Page(Screen parent, String title) { super(Component.translatable(title)); this.parent = parent; }
    protected abstract void draw();

    @Override public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float a) {
        long now = System.nanoTime(); dt = last == 0 ? 0.016f : Math.min(0.1f, (now - last) / 1e9f); last = now;
        where();
        spots = new ArrayList<>(); clipTop = 0; clipBottom = 1 << 20;
        ui = Noxara.ui(g).begin(); draw(); ui.end();
        old = spots;
    }

    /** Where the mouse is right now, in real pixels. */
    private void where() { var window = minecraft.getWindow(); double k = window.getWidth() / (double) Math.max(1, window.getScreenWidth()); mx = (int) (minecraft.mouseHandler.xpos() * k); my = (int) (minecraft.mouseHandler.ypos() * k); }

    // ---- What can be clicked ----
    /** Returns how strongly it is lit, from 0 to 1. */
    protected float spot(String id, int x, int y, int w, int h, Runnable click) { return spot(id, x, y, w, h, click, null); }
    protected float spot(String id, int x, int y, int w, int h, Runnable click, Drag drag) {
        int top = Math.max(y, clipTop), bottom = Math.min(y + h, clipBottom);
        if (bottom > top) spots.add(new Spot(id, x, top, w, bottom - top, click, drag));
        boolean over = held != null ? held.equals(id) : mx >= x && my >= top && mx < x + w && my < bottom;
        // Only the thing on top is lit: a later spot in the same place wins.
        if (over && held == null) for (int i = old.size() - 1; i >= 0; i--) if (old.get(i).has(mx, my)) { over = old.get(i).id.equals(id); break; }
        float at = glow.getOrDefault(id, 0f); at += ((over ? 1 : 0) - at) * follow(18); glow.put(id, at);
        if (keys && id.equals(focus)) ui.ring(x - ui.px(2), y - ui.px(2), w + ui.px(4), h + ui.px(4), ui.px(9), 0xE0FFFFFF);
        return at;
    }
    protected float ease(String id, float goal) { float at = glow.getOrDefault(id, goal); at += (goal - at) * follow(16); glow.put(id, at); return at; }
    /** How much of the way is done in this frame. All of it when animations are off. */
    protected float follow(double speed) { return Motion.on() ? 1 - (float) Math.exp(-dt * speed) : 1; }
    protected void clip(int x, int y, int w, int h) { ui.g.enableScissor(x, y, x + w, y + h); clipTop = y; clipBottom = y + h; }
    protected void unclip() { ui.g.disableScissor(); clipTop = 0; clipBottom = 1 << 20; }

    // ---- Parts ----
    protected void button(String id, String text, int x, int y, int w, int h, boolean main, Runnable click) {
        float l = spot(id, x, y, w, h, click);
        if (main) ui.round(x, y, w, h, ui.px(7), Ui.mix(0xFFE4E6EA, -1, l)); else ui.box(x, y, w, h, ui.px(7), Ui.mix(0x14FFFFFF, 0x2EFFFFFF, l), Ui.mix(Ui.LINE, 0x50FFFFFF, l));
        ui.center(text, x + w / 2, y + h / 2, 13, main, main ? Ui.DARK : Ui.INK);
    }
    protected void icon(String id, Icon icon, int x, int y, int size, Runnable click) {
        float l = spot(id, x, y, size, size, click);
        ui.box(x, y, size, size, ui.px(7), Ui.mix(0x14FFFFFF, 0x2EFFFFFF, l), Ui.mix(Ui.LINE, 0x50FFFFFF, l)); ui.icon(icon, x + size / 2, y + size / 2, 16, Ui.INK);
    }
    protected void toggle(String id, boolean on, int x, int middle, Runnable click) {
        int w = ui.px(36), h = ui.px(20), y = middle - h / 2; float t = ease("sw" + id, on ? 1 : 0), l = spot(id, x - ui.px(4), y - ui.px(6), w + ui.px(8), h + ui.px(12), click); int d = ui.px(14), pad = (h - d) / 2;
        ui.round(x, y, w, h, h / 2, Ui.mix(Ui.mix(0xFF3A3D44, 0xFF50545D, l), 0xFFF2F3F5, t)); ui.round(x + pad + Math.round((w - d - pad * 2) * t), y + pad, d, d, d / 2, Ui.mix(0xFFB9BDC5, 0xFF0C0D10, t));
    }

    // ---- Mouse and keyboard ----
    @Override public boolean mouseClicked(MouseButtonEvent e, boolean twice) {
        if (e.button() != 1) return false;
        where(); keys = false;
        for (int i = old.size() - 1; i >= 0; i--) { Spot s = old.get(i); if (s.has(mx, my)) { focus = s.id; if (s.drag != null) { held = s.id; dragging = s.drag; dragging.to(mx, my); } if (s.click != null) { click(); s.click.run(); } return true; } }
        return missed();
    }
    protected boolean missed() { return false; }
    protected void click() { net.minecraft.client.gui.components.AbstractWidget.playButtonClickSound(minecraft.getSoundManager()); }
    @Override public boolean mouseReleased(MouseButtonEvent e) { if (e.button() == 1 && held != null) { held = null; dragging = null; released(); } return true; }
    protected void released() { }
    @Override public void mouseMoved(double x, double y) { if (dragging != null) { where(); dragging.to(mx, my); } }
    @Override public boolean keyPressed(KeyEvent e) {
        if (e.isEscape()) { onClose(); return true; }
        if (e.isCycleFocus() || e.isDown() || e.isUp()) { move(e.isUp() || e.hasShiftDown() ? -1 : 1); return true; }
        if (e.isSelection() && keys) { for (Spot s : old) if (s.id.equals(focus)) { if (s.click != null) { click(); s.click.run(); } return true; } }
        return false;
    }
    private void move(int by) {
        if (old.isEmpty()) return;
        int at = by > 0 ? -1 : 0; for (int i = 0; i < old.size(); i++) if (old.get(i).id.equals(focus)) at = i;
        keys = true; focus = old.get(Math.floorMod(at + by, old.size())).id; focused(focus);
        minecraft.getNarrator().saySystemNow(Component.literal(focus.replaceAll(".*:", "")));
    }
    protected void focused(String id) { }
    protected boolean isFocus(String id) { return keys && id.equals(focus); }
    @Override public void onClose() { minecraft.gui.setScreen(parent); }
    @Override public boolean isPauseScreen() { return parent != null && parent.isPauseScreen(); }
    @Override public void extractBackground(GuiGraphicsExtractor g, int x, int y, float a) {
        if (minecraft.level == null) dev.noxara.client.Theme.background(g, x, y, false, false, false);
        minecraft.gui.hud.extractDeferredSubtitles();
    }
}
