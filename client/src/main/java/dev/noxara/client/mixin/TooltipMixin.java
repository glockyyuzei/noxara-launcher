package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.gui.screens.inventory.tooltip.DefaultTooltipPositioner;
import org.joml.Vector2i;
import org.joml.Vector2ic;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Scrollable Tooltips. */
@Mixin(DefaultTooltipPositioner.class)
abstract class TooltipMixin {
    @Inject(method = "positionTooltip(IIIIII)Lorg/joml/Vector2ic;", at = @At("RETURN"))
    private void noxara$scroll(int screenW, int screenH, int x, int y, int w, int h, CallbackInfoReturnable<Vector2ic> at) { if (Noxara.CLIENT && at.getReturnValue() instanceof Vector2i p) p.y = Mods.TOOLTIPS.place(p.y, screenH, w, h); }
}
