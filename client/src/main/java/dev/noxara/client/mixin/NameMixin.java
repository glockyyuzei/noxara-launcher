package dev.noxara.client.mixin;

import dev.noxara.client.Players;
import net.minecraft.client.renderer.entity.EntityRenderer;
import net.minecraft.client.renderer.entity.state.EntityRenderState;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** The icon over the heads of players. */
@Mixin(EntityRenderer.class)
abstract class NameMixin {
    @Inject(method = "extractNameTags(Lnet/minecraft/world/entity/Entity;Lnet/minecraft/client/renderer/entity/state/EntityRenderState;FDD)V", at = @At("RETURN"))
    private void noxara$name(Entity entity, EntityRenderState state, float partial, double near, double below, CallbackInfo info) {
        if (state.nameTag != null && entity instanceof Player) state.nameTag = Players.name(entity.getUUID(), state.nameTag);
    }
}
