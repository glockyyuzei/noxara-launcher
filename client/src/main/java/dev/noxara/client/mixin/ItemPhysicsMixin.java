package dev.noxara.client.mixin;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.math.Axis;
import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Lying;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.ItemEntityRenderer;
import net.minecraft.client.renderer.entity.state.ItemEntityRenderState;
import net.minecraft.client.renderer.state.level.CameraRenderState;
import net.minecraft.util.Mth;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.phys.AABB;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Item Physics. */
@Mixin(ItemEntityRenderer.class)
abstract class ItemPhysicsMixin {
    @Unique private static boolean noxara$on() { return Noxara.CLIENT && Mods.ITEMS.on(); }
    @Inject(method = "extractRenderState(Lnet/minecraft/world/entity/item/ItemEntity;Lnet/minecraft/client/renderer/entity/state/ItemEntityRenderState;F)V", at = @At("RETURN"))
    private void noxara$ground(ItemEntity item, ItemEntityRenderState state, float partial, CallbackInfo info) { ((Lying) state).noxara$lies(item.onGround()); }
    /** The normal up and down comes from this sine. -1 is its lowest point. */
    @Redirect(method = "submit(Lnet/minecraft/client/renderer/entity/state/ItemEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/level/CameraRenderState;)V", at = @At(value = "INVOKE", target = "Lnet/minecraft/util/Mth;sin(D)F"))
    private float noxara$bob(double t) { return noxara$on() ? -1 : Mth.sin(t); }
    @Redirect(method = "submit(Lnet/minecraft/client/renderer/entity/state/ItemEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/level/CameraRenderState;)V", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/item/ItemEntity;getSpin(FF)F"))
    private float noxara$spin(float age, float offset, ItemEntityRenderState state, PoseStack pose, SubmitNodeCollector out, CameraRenderState camera) {
        if (!noxara$on()) return ItemEntity.getSpin(age, offset); if (((Lying) state).noxara$lies() || !Mods.ITEMS.roll.get()) return offset * 6;
        return offset * 6 + age * 0.35f;
    }
    @Inject(method = "submit(Lnet/minecraft/client/renderer/entity/state/ItemEntityRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/level/CameraRenderState;)V", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/entity/ItemEntityRenderer;submitMultipleFromCount(Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;ILnet/minecraft/client/renderer/entity/state/ItemClusterRenderState;Lnet/minecraft/util/RandomSource;Lnet/minecraft/world/phys/AABB;)V"))
    private void noxara$flat(ItemEntityRenderState state, PoseStack pose, SubmitNodeCollector out, CameraRenderState camera, CallbackInfo info) {
        if (!noxara$on() || !Mods.ITEMS.flat.get()) return; AABB box = state.item.getModelBoundingBox(); if (box.getZsize() > 0.0625) return; // blocks already stand on a side
        if (((Lying) state).noxara$lies()) { pose.translate(0, (float) box.minY - 0.03f, 0); pose.rotate(Axis.XP, (float) Math.PI / 2); } else if (Mods.ITEMS.roll.get()) pose.rotate(Axis.XP, state.ageInTicks * 0.45f);
    }
}
