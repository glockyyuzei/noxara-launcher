package dev.noxara.client.mods;

import dev.noxara.client.gfx.Ui;
import dev.noxara.core.Mod;
import dev.noxara.core.Place;
import dev.noxara.core.Setting;
import dev.noxara.core.Store;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;

/** A mod that shows something on the screen while playing. */
public abstract class HudMod extends Mod implements Store.Placed {
    private final Place place;
    protected Setting.Choice back; protected Setting.Range dark, size; protected Setting.Tint ink; protected Setting.Toggle shadow;
    /** Size in real pixels, set by measure(). */
    public int w, h;

    protected HudMod(String id, String name, String about, String icon, boolean on, Place place) { super(id, name, about, icon, on); this.place = place; }
    @Override public Place place() { return place; }

    /** The options that every HUD mod has. They come last. */
    protected void looks() {
        back = add(new Setting.Choice("Background", "Dark", "Dark", "Outline", "None"));
        dark = add(new Setting.Range("Background strength", 55, 10, 100, 5, "%"));
        ink = add(new Setting.Tint("Text color", 0xF2F3F5));
        shadow = add(new Setting.Toggle("Text shadow", false));
        size = add(new Setting.Range("Size", 100, 50, 200, 5, "%"));
    }

    public Ui ui(GuiGraphicsExtractor g) { return new Ui(g, Mods.LOOK.hudSize.get() / 100 * size.get() / 100); }
    /** Called 20 times a second, and only when the mod is on. demo is true in the menu, where there may be no player. */
    public void refresh(Minecraft game, boolean demo) { }
    /** Works out w and h. */
    protected abstract void measure(Ui ui);
    protected abstract void paint(Ui ui, int x, int y);

    public final int x(Ui ui) { return (int) Math.round(place.x(ui.w / unit(ui), w / unit(ui)) * unit(ui)); }
    public final int y(Ui ui) { return (int) Math.round(place.y(ui.h / unit(ui), h / unit(ui)) * unit(ui)); }
    /** Places are saved without the HUD size, so a bigger HUD keeps its distance to the edge. */
    public static float unit(Ui ui) { return Ui.scale(ui.w, ui.h, 1); }

    public final void draw(GuiGraphicsExtractor g) {
        Ui ui = ui(g); measure(ui); if (w <= 0 || h <= 0) return;
        ui.begin(); paint(ui, x(ui), y(ui)); ui.end();
    }
    public final void drawAt(GuiGraphicsExtractor g, int cx, int cy) { Ui ui = ui(g); measure(ui); ui.begin(); paint(ui, cx - w / 2, cy - h / 2); ui.end(); }

    protected final void backing(Ui ui, int x, int y, int w, int h, int r) {
        if (back.is("None")) return;
        ui.round(x, y, w, h, r, Ui.alpha(0xFF0C0D10, dark.get() / 100));
        if (back.is("Outline")) ui.ring(x, y, w, h, r, 0x90FFFFFF);
    }
}
