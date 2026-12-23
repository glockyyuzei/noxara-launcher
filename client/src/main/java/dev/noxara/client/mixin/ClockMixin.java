package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.ClientClockManager;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Time Changer. Only the clock that this PC shows. */
@Mixin(ClientClockManager.ClientClockInstance.class)
abstract class ClockMixin {
    @Inject(method = "totalTicks", at = @At("RETURN"), cancellable = true)
    private void noxara$time(CallbackInfoReturnable<Long> ticks) { if (Noxara.CLIENT && Mods.TIME.active()) ticks.setReturnValue(Mods.TIME.ticks(ticks.getReturnValue())); }
    @Inject(method = "partialTick", at = @At("RETURN"), cancellable = true)
    private void noxara$still(CallbackInfoReturnable<Float> part) { if (Noxara.CLIENT && Mods.TIME.active()) part.setReturnValue(0f); }
}
