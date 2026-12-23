package dev.noxara.client.screen;

import dev.noxara.client.Skinned;
import dev.noxara.client.gfx.Icon;
import dev.noxara.client.gfx.Ui;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractButton;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Renderable;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.network.chat.contents.TranslatableContents;

/**
 * Puts the buttons of a Minecraft screen in the Noxara order: logo, wide buttons, a row of icons.
 * The buttons themselves are Minecraft's. A button that is not known, for example from another mod,
 * gets its own wide row, so nothing is ever lost.
 */
final class Column {
    private static final int WIDE = 248, HIGH = 36, GAP = 6;
    private final Ui ui;
    private final List<AbstractWidget[]> rows = new ArrayList<>();
    private final List<AbstractWidget> icons = new ArrayList<>();
    int logoY, top, bottom;

    Column(Ui ui) { this.ui = ui; }

    static String key(AbstractWidget w) { return w.getMessage().getContents() instanceof TranslatableContents t ? t.getKey() : ""; }
    void row(AbstractWidget... widgets) {
        for (AbstractWidget w : widgets) if (w instanceof Skinned s) s.noxara$skin(new Skinned.Skin(null, null));
        if (widgets.length > 0) rows.add(widgets);
    }
    void icon(AbstractWidget w, Icon icon) {
        if (w instanceof Skinned s) s.noxara$skin(new Skinned.Skin(icon, w.getMessage().getString()));
        w.setTooltip(null); icons.add(w);
    }

    /** Everything is rounded to Minecraft's own units, so what is drawn is also what can be clicked. */
    void place(int guiW, int guiH, double at, boolean logo) {
        int k = ui.gui(), wide = even(ui.px(WIDE) / k), high = Math.max(12, Math.round(ui.px(HIGH) / (float) k)), gap = Math.max(1, Math.round(ui.px(GAP) / (float) k)), head = logo ? Math.round(ui.px(94) / (float) k) : 0;
        int total = head + rows.size() * (high + gap) + (icons.isEmpty() ? 0 : high + gap * 2);
        // Small windows with many buttons: smaller rows before anything leaves the screen.
        while (total > guiH - 24 && high > 14) { high--; total = head + rows.size() * (high + gap) + (icons.isEmpty() ? 0 : high + gap * 2); }
        int y = Math.max(10, (int) Math.round(guiH * at - total / 2.0)), left = (guiW - wide) / 2;
        logoY = y * k + ui.px(37); y += head; top = y;
        for (AbstractWidget[] row : rows) {
            int each = (wide - gap * (row.length - 1)) / row.length;
            for (int i = 0; i < row.length; i++) { int x = left + i * (each + gap); row[i].setRectangle(i == row.length - 1 ? left + wide - x : each, high, x, y); }
            y += high + gap;
        }
        if (!icons.isEmpty()) {
            y += gap; int x = (guiW - icons.size() * high - (icons.size() - 1) * gap) / 2;
            for (AbstractWidget w : icons) { w.setRectangle(high, high, x, y); x += high + gap; }
            y += high;
        }
        bottom = y;
    }
    /** Draws everything, row after row. Later rows come a moment later. */
    void draw(GuiGraphicsExtractor g, List<? extends GuiEventListener> all, int mouseX, int mouseY, float a, long since, boolean fresh) {
        for (GuiEventListener c : all) {
            if (!(c instanceof Renderable r)) continue;
            float t = c instanceof AbstractWidget w ? Motion.at(since, fresh ? 0.05 + 0.03 * index(w) : 0, fresh ? 0.26 : 0.12) : 1;
            if (t >= 1) { r.extractRenderState(g, mouseX, mouseY, a); continue; }
            AbstractWidget w = (AbstractWidget) c; Motion.start(g, t, w.getX() + w.getWidth() / 2f, w.getY() + w.getHeight() / 2f, ui.px(1) / (float) ui.gui()); r.extractRenderState(g, mouseX, mouseY, a); Motion.end(g);
        }
    }
    private int index(AbstractWidget w) { for (int i = 0; i < rows.size(); i++) for (AbstractWidget o : rows.get(i)) if (o == w) return i; return rows.size(); }
    private static int even(int v) { return v / 2 * 2; }

    static Tooltip none() { return null; }
    static boolean button(Object o) { return o instanceof AbstractButton; }
}
