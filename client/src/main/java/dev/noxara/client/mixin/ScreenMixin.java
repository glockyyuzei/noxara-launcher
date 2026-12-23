package dev.noxara.client.mixin;

import dev.noxara.client.Theme;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** The other menus outside of a world, such as Options, get the same valley as the main menu. */
@Mixin(Screen.class)
abstract class ScreenMixin {
    @Inject(method = "extractPanorama", at = @At("HEAD"), cancellable = true)
    private void noxara$sky(GuiGraphicsExtractor g, float a, CallbackInfo done) {
        if (!Theme.on()) return;
        done.cancel();
        Theme.background(g, g.guiWidth() / 2, g.guiHeight() / 2, false, false, false);
    }
}
