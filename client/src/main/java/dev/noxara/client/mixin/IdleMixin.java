package dev.noxara.client.mixin;

import com.mojang.blaze3d.platform.FramerateLimitTracker;
import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Fewer frames while another window is in front. */
@Mixin(FramerateLimitTracker.class)
abstract class IdleMixin {
    @Shadow @Final private Minecraft minecraft;
    @Inject(method = "getFramerateLimit", at = @At("RETURN"), cancellable = true)
    private void noxara$idle(CallbackInfoReturnable<Integer> fps) {
        if (Noxara.CLIENT && Mods.BOOST.on() && Mods.BOOST.idle.get() && !minecraft.getWindow().isFocused()) fps.setReturnValue(Math.min(fps.getReturnValue(), (int) Math.round(Mods.BOOST.idleFps.get())));
    }
}
