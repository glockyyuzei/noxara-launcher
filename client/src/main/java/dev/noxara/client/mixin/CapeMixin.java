package dev.noxara.client.mixin;

import com.mojang.blaze3d.vertex.PoseStack;
import dev.noxara.client.gfx.Cloak;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.CapeLayer;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(CapeLayer.class)
abstract class CapeMixin extends RenderLayer<AvatarRenderState, PlayerModel> {
    private CapeMixin(RenderLayerParent<AvatarRenderState, PlayerModel> parent) { super(parent); }

    @Inject(method = "submit(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;ILnet/minecraft/client/renderer/entity/state/AvatarRenderState;FF)V", at = @At("HEAD"), cancellable = true)
    private void noxara$cloak(PoseStack pose, SubmitNodeCollector out, int light, AvatarRenderState state, float yRot, float xRot, CallbackInfo done) {
        if (Cloak.submit(pose, getParentModel().body, out, light, state)) done.cancel();
    }
}
