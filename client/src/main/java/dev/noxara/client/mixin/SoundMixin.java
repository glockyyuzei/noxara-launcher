package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.resources.sounds.SoundInstance;
import net.minecraft.client.sounds.SoundEngine;
import net.minecraft.sounds.SoundSource;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Better Sounds. */
@Mixin(SoundEngine.class)
abstract class SoundMixin {
    @Shadow private float calculateVolume(float volume, SoundSource source) { return 0; }
    @Redirect(method = "play", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/sounds/SoundEngine;calculateVolume(FLnet/minecraft/sounds/SoundSource;)F"))
    private float noxara$start(SoundEngine self, float volume, SoundSource source, SoundInstance sound) { float v = calculateVolume(volume, source); return Noxara.CLIENT ? v * Mods.SOUNDS.volume(sound.getIdentifier()) : v; }
    @Inject(method = "calculateVolume(Lnet/minecraft/client/resources/sounds/SoundInstance;)F", at = @At("RETURN"), cancellable = true)
    private void noxara$moving(SoundInstance sound, CallbackInfoReturnable<Float> volume) { if (Noxara.CLIENT && Mods.SOUNDS.on()) volume.setReturnValue(volume.getReturnValue() * Mods.SOUNDS.volume(sound.getIdentifier())); }
}
