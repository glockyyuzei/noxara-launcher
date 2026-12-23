package dev.noxara.client.screen;

import dev.noxara.client.Noxara;
import dev.noxara.client.gfx.Icon;
import dev.noxara.client.gfx.Ui;
import dev.noxara.client.mods.Mods;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractButton;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.Renderable;
import net.minecraft.client.gui.components.StringWidget;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.network.chat.Component;

/** The ESC screen. The player's own world stays visible behind it. */
public final class NoxaraPause extends PauseScreen {
    private Column column; private long since = System.nanoTime(); private boolean fresh = true;

    public NoxaraPause() { super(true); }

    @Override protected void init() {
        super.init();
        Ui ui = new Ui(new GuiGraphicsExtractor(minecraft, new net.minecraft.client.renderer.state.gui.GuiRenderState(), 0, 0), Mods.LOOK.menuSize.get() / 100);
        column = new Column(ui);
        AbstractWidget back = null, adv = null, stats = null, options = null, world = null, leave = null;
        List<AbstractWidget> rest = new ArrayList<>();
        for (GuiEventListener c : List.copyOf(children())) {
            if (c instanceof StringWidget s) { removeWidget(s); continue; }
            if (!(c instanceof AbstractWidget w)) continue;
            switch (Column.key(w)) {
                case "menu.returnToGame" -> back = w;
                case "gui.advancements" -> adv = w;
                case "gui.stats" -> stats = w;
                case "menu.options" -> options = w;
                case "options.worldOptions.button" -> world = w;
                case "menu.returnToMenu", "menu.disconnect" -> leave = w;
                case "menu.reportBugs" -> column.icon(w, Icon.BUG);
                case "menu.sendFeedback" -> column.icon(w, Icon.CHAT);
                case "menu.playerReporting" -> column.icon(w, Icon.REPORT);
                default -> { if (w instanceof net.minecraft.client.gui.components.FriendsButton) column.icon(w, Icon.USERS); else if (w instanceof AbstractButton) rest.add(w); }
            }
        }
        add(back); add(adv, stats); add(options, world);
        if (Noxara.CLIENT) column.row(addRenderableWidget(Button.builder(Component.translatable("noxara.mods"), b -> minecraft.gui.setScreen(new MenuScreen(this))).build()),
            addRenderableWidget(Button.builder(Component.translatable("noxara.editHud"), b -> minecraft.gui.setScreen(new HudScreen(this))).build()));
        for (AbstractWidget w : rest) column.row(w);
        add(leave);
        // Without the client there is no mod menu, so the settings of these menus get their own small button.
        if (!Noxara.CLIENT) column.icon(addRenderableWidget(Button.builder(Component.translatable("noxara.settings"), b -> minecraft.gui.setScreen(new MenuScreen(this, Mods.LOOK))).build()), Icon.PALETTE);
        column.place(width, height, 0.46, true);
    }
    private void add(AbstractWidget... widgets) {
        List<AbstractWidget> there = new ArrayList<>();
        for (AbstractWidget w : widgets) if (w != null) there.add(w);
        column.row(there.toArray(new AbstractWidget[0]));
    }

    @Override public void added() { super.added(); fresh = Motion.fresh(); since = System.nanoTime(); }
    @Override public void removed() { super.removed(); Motion.leave(this); }

    @Override public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float a) {
        shade(g, fresh ? Motion.soft(Motion.at(since, 0, 0.2)) : 1);
        minecraft.gui.hud.extractDeferredSubtitles();
        if (column == null) return;
        Ui ui = Noxara.ui(g).begin(); Motion.start(g, Motion.at(since, 0, fresh ? 0.3 : 0.12), ui.w / 2f, column.logoY, ui.px(1)); ui.logo(ui.w / 2, column.logoY, 74, -1); Motion.end(g); ui.end();
    }
    @Override public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float a) { if (column == null) super.extractRenderState(g, mouseX, mouseY, a); else column.draw(g, children(), mouseX, mouseY, a, since, fresh); }
    private void shade(GuiGraphicsExtractor g, float t) {
        g.fill(0, 0, width, height, Ui.alpha(0x7007080A, t)); int part = height / 3;
        g.fillGradient(0, 0, width, part, Ui.alpha(0x6007080A, t), 0x0007080A); g.fillGradient(0, height - part, width, height, 0x0007080A, Ui.alpha(0x8007080A, t));
    }
    /** Drawn over the game for a moment after the screen is gone. */
    void leave(GuiGraphicsExtractor g, float t) {
        if (column == null) return; float out = 1 - Motion.soft(t); shade(g, out); Ui.fade = out;
        g.pose().pushMatrix(); if (Mods.LOOK.style.is("Pop")) { float s = 1 - 0.08f * Motion.soft(t); g.pose().translate(width / 2f * (1 - s), height * 0.46f * (1 - s)); g.pose().scale(s, s); } else if (Mods.LOOK.style.is("Slide")) g.pose().translate(0, 14 * Motion.soft(t));
        Ui ui = Noxara.ui(g).begin(); ui.logo(ui.w / 2, column.logoY, 74, -1); ui.end();
        for (GuiEventListener c : children()) if (c instanceof Renderable r) r.extractRenderState(g, -1, -1, 0);
        g.pose().popMatrix();
    }
}
