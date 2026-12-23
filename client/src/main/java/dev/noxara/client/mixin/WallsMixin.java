package dev.noxara.client.mixin;

import dev.noxara.client.speed.Walls;
import net.minecraft.client.renderer.culling.Frustum;
import net.minecraft.client.renderer.entity.EntityRenderDispatcher;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Mobs and items behind walls, see Walls. */
@Mixin(EntityRenderDispatcher.class)
abstract class WallsMixin {
    @Inject(method = "shouldRender", at = @At("HEAD"), cancellable = true)
    private void noxara$walls(Entity entity, Frustum culler, double x, double y, double z, float partial, CallbackInfoReturnable<Boolean> draw) { if (Walls.hidden(entity)) draw.setReturnValue(false); }
}
