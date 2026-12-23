package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.renderer.LightmapRenderStateExtractor;
import net.minecraft.client.renderer.state.LightmapRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Lighting. */
@Mixin(LightmapRenderStateExtractor.class)
abstract class LightMixin {
    @Shadow private boolean needsUpdate;
    @Unique private float noxara$last;
    /** The light picture is only made again when something changed. BadOptimizations is even stricter there, so a change of ours has to be said. */
    @Inject(method = "extract", at = @At("HEAD"))
    private void noxara$changed(LightmapRenderState state, float partial, CallbackInfo info) { if (!Noxara.CLIENT) return; float now = Mods.LIGHT.amount(); if (now != noxara$last) { noxara$last = now; needsUpdate = true; } }
    @Inject(method = "extract", at = @At("RETURN"))
    private void noxara$light(LightmapRenderState state, float partial, CallbackInfo info) { if (Noxara.CLIENT && state.needsUpdate) state.nightVisionEffectIntensity = Math.max(state.nightVisionEffectIntensity, noxara$last); }
}
