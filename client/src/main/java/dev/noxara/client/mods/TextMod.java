package dev.noxara.client.mods;

import dev.noxara.client.gfx.Ui;
import dev.noxara.core.Place;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.world.item.ItemStack;

/** A HUD mod made of lines. The lines are put together 20 times a second, not every frame. */
abstract class TextMod extends HudMod {
    record Line(ItemStack item, String text, String value, int color) { }
    protected List<Line> lines = List.of();

    TextMod(String id, String name, String about, String icon, boolean on, Place place) { super(id, name, about, icon, on, place); }

    protected abstract void fill(Minecraft game, boolean demo, List<Line> out);
    @Override public final void refresh(Minecraft game, boolean demo) { List<Line> next = new ArrayList<>(); fill(game, demo, next); lines = next; }
    protected static void add(List<Line> out, String text) { out.add(new Line(null, text, null, 0)); }
    protected static void add(List<Line> out, String text, String value, int color) { out.add(new Line(null, text, value, color)); }

    private int high(Ui ui) { boolean items = false; for (Line l : lines) items |= l.item != null; return ui.px(items ? 20 : 18); }
    @Override protected void measure(Ui ui) {
        int wide = 0;
        for (Line l : lines) wide = Math.max(wide, (l.item == null ? 0 : ui.px(22)) + (l.text.isEmpty() ? 0 : ui.width(l.text, 13, false)) + (l.value == null ? 0 : ui.width(l.value, 13, true) + ui.px(l.text.isEmpty() ? 0 : 14)));
        w = lines.isEmpty() ? 0 : wide + ui.px(18); h = lines.size() * high(ui) + ui.px(10);
    }
    @Override protected void paint(Ui ui, int x, int y) {
        backing(ui, x, y, w, h, ui.px(7));
        int high = high(ui), row = y + ui.px(5) + high / 2, left = x + ui.px(9), right = x + w - ui.px(9); boolean end = place().ax > 0.75;
        for (Line l : lines) {
            int at = left;
            if (l.item != null) { ui.item(l.item, at - ui.px(2), row - ui.px(9), ui.px(18)); at += ui.px(22); }
            if (end && l.value == null && l.item == null) at = right - ui.width(l.text, 13, false);
            write(ui, l.text, at, row, false, ink.solid());
            if (l.value != null) write(ui, l.value, right - ui.width(l.value, 13, true), row, true, l.color == 0 ? ink.solid() : l.color);
            row += high;
        }
    }
    private void write(Ui ui, String text, int x, int middle, boolean bold, int color) {
        if (text.isEmpty()) return;
        if (shadow.get()) ui.text(text, x + 1, middle + Math.max(1, ui.px(1)), 13, bold, 0xB0000000);
        ui.text(text, x, middle, 13, bold, color);
    }
}
