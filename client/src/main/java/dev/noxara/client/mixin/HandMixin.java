package dev.noxara.client.mixin;

import net.minecraft.client.renderer.state.level.FirstPersonHandsAndItemsRenderState;
import net.minecraft.client.renderer.state.level.PlayerRenderState;
import com.mojang.blaze3d.vertex.PoseStack;
import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.renderer.FirstPersonHandsAndItemsRenderer;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.HumanoidArm;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Item Customizer. */
@Mixin(FirstPersonHandsAndItemsRenderer.class)
abstract class HandMixin {
    @Inject(method = "submitArmWithItem", at = @At(value = "INVOKE", target = "Lcom/mojang/blaze3d/vertex/PoseStack;pushPose()V", ordinal = 0, shift = At.Shift.AFTER))
    private void noxara$hand(PlayerRenderState player, FirstPersonHandsAndItemsRenderState state, float partial, float turn, InteractionHand hand, float swing, ItemStack item, float down, PoseStack pose, SubmitNodeCollector out, int light, CallbackInfo info) {
        if (!Noxara.CLIENT || item.isEmpty() || player.avatarRenderState == null) return;
        Mods.HAND.apply(pose, (hand == InteractionHand.MAIN_HAND ? player.avatarRenderState.mainArm : player.avatarRenderState.mainArm.getOpposite()) == HumanoidArm.RIGHT);
    }
}
