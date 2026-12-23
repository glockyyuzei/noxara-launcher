package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Your own name when you look at yourself. */
@Mixin(LivingEntityRenderer.class)
abstract class OwnNameMixin {
    @Inject(method = "shouldShowName(Lnet/minecraft/world/entity/LivingEntity;D)Z", at = @At("HEAD"), cancellable = true)
    private void noxara$own(LivingEntity entity, double far, CallbackInfoReturnable<Boolean> show) { Minecraft g = Minecraft.getInstance(); if (Noxara.CLIENT && entity == g.player && Mods.NAMES.on() && Mods.NAMES.own.get() && g.gui.screen() == null && !g.gui.hud.isHidden() && !g.options.getCameraType().isFirstPerson()) show.setReturnValue(true); }
}
