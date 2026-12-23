package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.Skinned;
import dev.noxara.client.Theme;
import dev.noxara.client.gfx.Ui;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractButton;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Draws a button that has a Noxara skin. All other buttons only get the new background, see GraphicsMixin. */
@Mixin(AbstractButton.class)
abstract class ButtonMixin extends AbstractWidget implements Skinned {
    @Unique private Skin noxara$skin;
    @Unique private float noxara$hot;
    @Unique private long noxara$last;

    private ButtonMixin(int x, int y, int w, int h, Component text) { super(x, y, w, h, text); }
    @Override public Skin noxara$skin() { return noxara$skin; }
    @Override public void noxara$skin(Skin skin) { noxara$skin = skin; }

    @Inject(method = "extractWidgetRenderState", at = @At("HEAD"), cancellable = true)
    private void noxara$draw(GuiGraphicsExtractor g, int mouseX, int mouseY, float a, CallbackInfo done) {
        if (noxara$skin == null || !Theme.on()) return;
        done.cancel();
        long now = System.nanoTime(); boolean over = isHoveredOrFocused() && isActive();
        noxara$hot += ((over ? 1 : 0) - noxara$hot) * (1 - (float) Math.exp(-Math.min(0.1, (now - noxara$last) / 1e9) * 18)); noxara$last = now;
        Ui ui = Noxara.ui(g).begin(); int k = ui.gui(), x = getX() * k, y = getY() * k, w = getWidth() * k, h = getHeight() * k, ink = active ? Ui.INK : 0xFF7C8088;
        if ("text".equals(noxara$skin.label())) { ui.text(ui.font(message, 13, false), x, y + h / 2, 13, over ? -1 : 0xC0F2F3F5, false); ui.end(); handleCursor(g); return; }
        ui.box(x, y, w, h, ui.px(8), Ui.mix(active ? 0xC4111215 : 0x80111215, 0xE634373E, noxara$hot), Ui.mix(0x1CFFFFFF, isFocused() ? 0xE0FFFFFF : 0x48FFFFFF, noxara$hot));
        if (noxara$skin.icon() != null) {
            ui.icon(noxara$skin.icon(), x + w / 2, y + h / 2, 17, ink);
            if (noxara$hot > 0.05f) ui.center(noxara$skin.label(), x + w / 2, y + h + ui.px(15), 13, false, Ui.alpha(-1, noxara$hot));
        } else {
            String plain = message.getString(); Component text = plain.endsWith("...") ? ui.font(Component.literal(plain.substring(0, plain.length() - 3)), 14, false) : ui.font(message, 14, false); int wide = net.minecraft.client.Minecraft.getInstance().font.width(text);
            if (wide > w - ui.px(12)) { String cut = ui.cut(message.getString(), 14, false, w - ui.px(12)); ui.center(cut, x + w / 2, y + h / 2, 14, false, ink); }
            else ui.text(text, x + (w - wide) / 2, y + h / 2, 14, ink, false);
        }
        ui.end(); handleCursor(g);
    }
}
