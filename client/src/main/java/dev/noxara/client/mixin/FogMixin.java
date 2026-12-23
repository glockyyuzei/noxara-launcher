package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.Camera;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.renderer.fog.FogData;
import net.minecraft.client.renderer.fog.FogRenderer;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.material.FogType;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Fog Customizer. Lava, powder snow, blindness and darkness stay as they are. */
@Mixin(FogRenderer.class)
abstract class FogMixin {
    @Inject(method = "setupFog", at = @At("RETURN"))
    private void noxara$fog(Camera camera, int chunks, DeltaTracker delta, float dark, ClientLevel level, CallbackInfoReturnable<FogData> result) {
        if (!Noxara.CLIENT || !Mods.FOG.on()) return;
        if (camera.entity() instanceof LivingEntity e && (e.hasEffect(MobEffects.BLINDNESS) || e.hasEffect(MobEffects.DARKNESS))) return;
        FogData f = result.getReturnValue(); FogType in = camera.getFluidInCamera();
        if (in == FogType.WATER) { if (Mods.FOG.water.get()) { f.environmentalStart = 0; f.environmentalEnd = Math.max(f.environmentalEnd, 160); } return; }
        if (in != FogType.NONE || Mods.FOG.far.is("Normal") || level.dimension() == Level.NETHER && !Mods.FOG.nether.get()) return;
        boolean off = Mods.FOG.far.is("Off"); float by = off ? 1000 : 2.5f; f.environmentalStart *= by; f.environmentalEnd *= by; if (off) { f.environmentalStart = 1e6f; f.environmentalEnd = 2e6f; f.renderDistanceStart = 1e6f; f.renderDistanceEnd = 2e6f; }
    }
}
