package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Weather Changer. The world of a singleplayer game uses the same class, so only the shown one is changed. */
@Mixin(Level.class)
abstract class WeatherMixin {
    @Inject(method = "getRainLevel", at = @At("RETURN"), cancellable = true)
    private void noxara$rain(float partial, CallbackInfoReturnable<Float> level) { if (Noxara.CLIENT && (Object) this instanceof ClientLevel && Mods.WEATHER.on()) level.setReturnValue(Mods.WEATHER.rain(level.getReturnValue())); }
    @Inject(method = "getThunderLevel", at = @At("RETURN"), cancellable = true)
    private void noxara$thunder(float partial, CallbackInfoReturnable<Float> level) { if (Noxara.CLIENT && (Object) this instanceof ClientLevel && Mods.WEATHER.on()) level.setReturnValue(Mods.WEATHER.thunder(level.getReturnValue())); }
}
