package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.particle.Particle;
import net.minecraft.client.particle.ParticleEngine;
import net.minecraft.core.particles.ParticleOptions;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Particle Changer. */
@Mixin(ParticleEngine.class)
abstract class ParticleMixin {
    @Inject(method = "createParticle", at = @At("HEAD"), cancellable = true)
    private void noxara$fewer(ParticleOptions what, double x, double y, double z, double dx, double dy, double dz, CallbackInfoReturnable<Particle> made) { if (Noxara.CLIENT && Mods.PARTICLES.skip(what)) made.setReturnValue(null); }
}
