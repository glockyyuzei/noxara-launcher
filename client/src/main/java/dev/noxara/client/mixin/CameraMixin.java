package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.Camera;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(Camera.class)
abstract class CameraMixin {
    /** Freelook: the camera follows the mouse and not the player. */
    @Redirect(method = "alignWithEntity", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/Entity;getViewYRot(F)F"))
    private float noxara$yaw(Entity e, float partial) { return Noxara.CLIENT && Mods.FREELOOK.active() ? Mods.FREELOOK.yaw : e.getViewYRot(partial); }
    @Redirect(method = "alignWithEntity", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/Entity;getViewXRot(F)F"))
    private float noxara$pitch(Entity e, float partial) { return Noxara.CLIENT && Mods.FREELOOK.active() ? Mods.FREELOOK.pitch : e.getViewXRot(partial); }
    @Inject(method = "calculateFov", at = @At("RETURN"), cancellable = true)
    private void noxara$zoom(float partial, CallbackInfoReturnable<Float> fov) { if (Noxara.CLIENT && Mods.ZOOM.on()) fov.setReturnValue(Mods.ZOOM.fov(fov.getReturnValue())); }
}
