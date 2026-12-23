package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.client.MouseHandler;
import net.minecraft.client.input.MouseButtonInfo;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MouseHandler.class)
abstract class MouseMixin {
    @Shadow @Final private Minecraft minecraft;

    @Inject(method = "onButton", at = @At("HEAD"))
    private void noxara$click(long window, MouseButtonInfo button, int action, CallbackInfo info) { if (action == 1 && minecraft.gui.screen() == null) Mods.click(button.button()); }
    @Inject(method = "onScroll", at = @At("HEAD"), cancellable = true)
    private void noxara$scroll(long window, double x, double y, CallbackInfo info) { if (Noxara.CLIENT && window == minecraft.getWindow().handle() && (Mods.ZOOM.scroll(y) || minecraft.gui.screen() != null && Mods.TOOLTIPS.scroll(y))) info.cancel(); }
    @Redirect(method = "turnPlayer", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/player/LocalPlayer;turn(DD)V"))
    private void noxara$turn(LocalPlayer player, double x, double y) {
        if (!Noxara.CLIENT) { player.turn(x, y); return; }
        x = Mods.ZOOM.mouse(x); y = Mods.ZOOM.mouse(y); if (!Mods.FREELOOK.turn(x, y)) player.turn(x, y);
    }
}
