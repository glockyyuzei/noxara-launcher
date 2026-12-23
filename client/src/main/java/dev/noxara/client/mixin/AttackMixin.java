package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.multiplayer.MultiPlayerGameMode;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Combo Counter and Reach Display. */
@Mixin(MultiPlayerGameMode.class)
abstract class AttackMixin {
    @Inject(method = "attack", at = @At("HEAD"))
    private void noxara$hit(Player player, Entity target, CallbackInfo info) { if (Noxara.CLIENT) Mods.hit(target); }
}
