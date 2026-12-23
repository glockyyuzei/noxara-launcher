package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.renderer.entity.TntRenderer;
import net.minecraft.client.renderer.entity.state.TntRenderState;
import net.minecraft.world.entity.item.PrimedTnt;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** TNT Countdown. */
@Mixin(TntRenderer.class)
abstract class TntMixin {
    @Inject(method = "extractRenderState(Lnet/minecraft/world/entity/item/PrimedTnt;Lnet/minecraft/client/renderer/entity/state/TntRenderState;F)V", at = @At("RETURN"))
    private void noxara$time(PrimedTnt tnt, TntRenderState state, float partial, CallbackInfo info) { if (Noxara.CLIENT && Mods.TNT.on() && state.distanceToCameraSq < 64 * 64) { state.nameTag = Mods.TNT.text(state.fuseRemainingInTicks); state.nameTagAttachment = new Vec3(0, 1.1, 0); state.isDiscrete = true; // like a sneaking player: never through walls
        } }
}
