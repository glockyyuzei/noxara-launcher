package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import java.util.List;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.renderer.GameRenderer;
import net.minecraft.client.renderer.state.GameRenderState;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Hurt Cam, Color Saturation and Motion Blur. */
@Mixin(GameRenderer.class)
abstract class GameRendererMixin {
    @Shadow @Final private GameRenderState gameRenderState;
    @Shadow @Final private List<Identifier> requestedPostEffects;
    @Inject(method = "extractOptions", at = @At("TAIL"))
    private void noxara$tilt(CallbackInfo info) { if (Noxara.CLIENT) { var o = gameRenderState.optionsRenderState; o.damageTiltStrength = Mods.HURT.tilt((float) o.damageTiltStrength); } }
    @Inject(method = "update", at = @At("TAIL"))
    private void noxara$effects(DeltaTracker delta, CallbackInfo info) { if (Noxara.CLIENT) Mods.effects(requestedPostEffects); }
}
