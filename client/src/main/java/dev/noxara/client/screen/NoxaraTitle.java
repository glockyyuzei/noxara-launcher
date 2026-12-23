package dev.noxara.client.screen;

import dev.noxara.client.Noxara;
import dev.noxara.client.Skinned;
import dev.noxara.client.Theme;
import dev.noxara.client.gfx.Icon;
import dev.noxara.client.gfx.Ui;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.SharedConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.PlainTextButton;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.network.chat.Component;

/** Minecraft's main menu with the island behind it. It is still a TitleScreen, so other mods know it. */
public final class NoxaraTitle extends TitleScreen {
    private Column column;
    private AbstractWidget single, multi;
    private final long opened = System.nanoTime(); private long since = opened; private boolean first = true, fresh = true;
    @Override public void added() { super.added(); fresh = first; first = false; since = System.nanoTime(); }

    @Override protected void init() {
        super.init();
        Ui ui = new Ui(new GuiGraphicsExtractor(minecraft, new net.minecraft.client.renderer.state.gui.GuiRenderState(), 0, 0), dev.noxara.client.mods.Mods.LOOK.menuSize.get() / 100);
        column = new Column(ui);
        List<AbstractWidget> rest = new ArrayList<>(), quit = new ArrayList<>(), options = new ArrayList<>(), small = new ArrayList<>();
        List<Icon> smallIcons = new ArrayList<>();
        for (GuiEventListener c : List.copyOf(children())) {
            if (!(c instanceof AbstractWidget w)) continue;
            if (w instanceof PlainTextButton) { credits(ui, w); continue; }
            switch (Column.key(w)) {
                case "menu.singleplayer" -> { single = w; column.row(w); }
                case "menu.multiplayer" -> { multi = w; column.row(w); }
                case "menu.online" -> { small.add(w); smallIcons.add(Icon.CLOUD); }
                case "options.language", "narrator.button.language" -> { small.add(w); smallIcons.add(Icon.GLOBE); }
                case "options.accessibility", "options.accessibility.title", "narrator.button.accessibility" -> { small.add(w); smallIcons.add(Icon.ACCESS); }
                case "menu.options" -> options.add(w);
                case "menu.quit" -> quit.add(w);
                default -> { if (w instanceof net.minecraft.client.gui.components.FriendsButton) { small.add(w); smallIcons.add(Icon.USERS); } else rest.add(w); }
            }
        }
        for (AbstractWidget w : rest) column.row(w);
        for (int i = 0; i < small.size(); i++) column.icon(small.get(i), smallIcons.get(i));
        if (Noxara.CLIENT) column.icon(addRenderableWidget(Button.builder(Component.translatable("noxara.mods"), b -> minecraft.gui.setScreen(new MenuScreen(this))).build()), Icon.MODS);
        else column.icon(addRenderableWidget(Button.builder(Component.translatable("noxara.settings"), b -> minecraft.gui.setScreen(new MenuScreen(this, dev.noxara.client.mods.Mods.LOOK))).build()), Icon.PALETTE);
        for (AbstractWidget w : options) column.icon(w, Icon.SETTINGS);
        for (AbstractWidget w : quit) column.icon(w, Icon.QUIT);
        column.place(width, height, 0.3, true);
    }
    private void credits(Ui ui, AbstractWidget w) {
        int k = ui.gui(), ww = ui.width(w.getMessage().getString(), 13, false) / k + 2, hh = Math.round(ui.px(20) / (float) k), pad = Math.round(ui.px(14) / (float) k);
        if (w instanceof Skinned s) s.noxara$skin(new Skinned.Skin(null, "text"));
        w.setRectangle(ww, hh, width - ww - pad, height - hh - Math.round(ui.px(8) / (float) k));
    }

    @Override public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float a) {
        boolean free = getChildAt(mouseX, mouseY).isEmpty();
        Theme.background(g, mouseX, mouseY, true, free, over(single) || over(multi));
        Ui ui = Noxara.ui(g).begin();
        ui.fill(0, 0, ui.w, ui.h, 0x30070809);
        Motion.start(g, Motion.at(since, 0, fresh ? 0.35 : 0.12), ui.w / 2f, column.logoY, ui.px(1)); ui.logo(ui.w / 2, column.logoY, 74, -1); Motion.end(g);
        String version = "Minecraft " + SharedConstants.getCurrentVersion().name() + (Minecraft.checkModStatus().shouldReportAsModified() ? I18n.get("menu.modded") : "");
        ui.text(version, ui.px(14), ui.h - ui.px(18), 13, false, 0xC0F2F3F5);
        ui.text((Noxara.CLIENT ? "Noxara Client " : "Noxara ") + Noxara.VERSION, ui.px(14), ui.h - ui.px(36), 13, false, 0xC0F2F3F5);
        ui.right(minecraft.getUser().getName(), ui.w - ui.px(16), ui.px(24), 13, false, 0xD0F2F3F5);
        ui.end();
        column.draw(g, children(), mouseX, mouseY, a, since, fresh);
    }
    private static boolean over(AbstractWidget w) { return w != null && w.isActive() && w.isHoveredOrFocused(); }
}
