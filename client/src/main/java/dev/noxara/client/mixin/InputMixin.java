package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.player.ClientInput;
import net.minecraft.client.player.KeyboardInput;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Toggle Sprint. */
@Mixin(KeyboardInput.class)
abstract class InputMixin {
    @Inject(method = "tick", at = @At("TAIL"))
    private void noxara$toggle(CallbackInfo info) { if (Noxara.CLIENT) { ClientInput me = (ClientInput) (Object) this; me.keyPresses = Mods.SPRINT.input(me.keyPresses); } }
}
