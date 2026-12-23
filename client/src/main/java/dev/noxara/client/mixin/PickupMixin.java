package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.network.protocol.game.ClientboundTakeItemEntityPacket;
import net.minecraft.world.entity.item.ItemEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Item Tracker. */
@Mixin(ClientPacketListener.class)
abstract class PickupMixin {
    @Inject(method = "handleTakeItemEntity", at = @At("HEAD"))
    private void noxara$got(ClientboundTakeItemEntityPacket packet, CallbackInfo info) { Minecraft g = Minecraft.getInstance(); if (Noxara.CLIENT && g.isSameThread() && g.level != null && g.player != null && packet.getPlayerId() == g.player.getId() && g.level.getEntity(packet.getItemId()) instanceof ItemEntity item) Mods.picked(item.getItem(), packet.getAmount()); }
}
