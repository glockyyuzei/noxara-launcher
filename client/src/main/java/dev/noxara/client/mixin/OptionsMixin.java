package dev.noxara.client.mixin;

import dev.noxara.client.Keybinds;
import dev.noxara.client.Noxara;
import java.util.Arrays;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Options;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Mutable;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Noxara's keys are normal Minecraft keys: they are in Controls, and Minecraft saves them and shows when a key is used twice. */
@Mixin(Options.class)
abstract class OptionsMixin {
    @Shadow @Final @Mutable public KeyMapping[] keyMappings;

    @Inject(method = "<init>", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/Options;load()V"))
    private void noxara$keys(CallbackInfo info) {
        if (!Noxara.CLIENT) return;
        KeyMapping[] mine = Keybinds.make().toArray(new KeyMapping[0]); int n = keyMappings.length;
        keyMappings = Arrays.copyOf(keyMappings, n + mine.length); System.arraycopy(mine, 0, keyMappings, n, mine.length);
    }
}
