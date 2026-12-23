package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.Players;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.PlayerTabOverlay;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** The icon in the player list. */
@Mixin(PlayerTabOverlay.class)
abstract class TabMixin {
    @Inject(method = "getNameForDisplay", at = @At("RETURN"), cancellable = true)
    private void noxara$name(PlayerInfo info, CallbackInfoReturnable<Component> name) { name.setReturnValue(Players.name(info.getProfile().id(), name.getReturnValue())); }
    /** Tab Editor: the delay in numbers. */
    @Inject(method = "extractPingIcon", at = @At("HEAD"), cancellable = true)
    private void noxara$ping(GuiGraphicsExtractor g, int width, int x, int y, PlayerInfo info, CallbackInfo done) {
        if (!Noxara.CLIENT || !Mods.TAB.on() || !Mods.TAB.ping.get()) return; done.cancel(); int ms = info.getLatency(); String t = ms < 0 ? "?" : String.valueOf(Math.min(ms, 9999)); Font f = Minecraft.getInstance().font;
        g.pose().pushMatrix(); g.pose().translate(x + width - 1, y + 2); g.pose().scale(0.5f, 0.5f); g.text(f, t, -f.width(t), 0, ms < 0 ? 0xFF90949C : ms < 80 ? 0xFF8FE3A8 : ms < 180 ? 0xFFFFD27A : 0xFFFF8A8A, true); g.pose().popMatrix();
    }
}
