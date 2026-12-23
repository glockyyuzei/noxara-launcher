package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Minecraft.class)
abstract class GameMixin {
    @Inject(method = "tick", at = @At("TAIL"))
    private void noxara$tick(CallbackInfo info) { Noxara.tick((Minecraft) (Object) this); }
    @Inject(method = "renderFrame", at = @At("HEAD"))
    private void noxara$frame(boolean advance, CallbackInfo info) { Mods.frame(); }
}
