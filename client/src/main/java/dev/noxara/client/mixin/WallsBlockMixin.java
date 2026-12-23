package dev.noxara.client.mixin;

import dev.noxara.client.speed.Walls;
import net.minecraft.client.renderer.blockentity.BlockEntityRenderDispatcher;
import net.minecraft.client.renderer.blockentity.state.BlockEntityRenderState;
import net.minecraft.client.renderer.feature.ModelFeatureRenderer;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.piston.PistonMovingBlockEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Chests, signs and other blocks with their own model behind walls, see Walls. Beams that reach into the sky stay. */
@Mixin(BlockEntityRenderDispatcher.class)
abstract class WallsBlockMixin {
    @Inject(method = "tryExtractRenderState", at = @At("HEAD"), cancellable = true)
    private void noxara$walls(BlockEntity block, float partial, ModelFeatureRenderer.CrumblingOverlay crack, boolean global, CallbackInfoReturnable<BlockEntityRenderState> state) {
        if (!global && !(block instanceof PistonMovingBlockEntity) && Walls.hidden(block.getBlockPos())) state.setReturnValue(null);
    }
}
