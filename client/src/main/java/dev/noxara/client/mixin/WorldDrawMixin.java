package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.extract.LevelExtractor;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Waypoints. Minecraft collects simple shapes and texts for the world here. Not inside DebugRenderer: BadOptimizations skips that one when it is empty. */
@Mixin(LevelExtractor.class)
abstract class WorldDrawMixin {
    @Inject(method = "extract(Lnet/minecraft/client/DeltaTracker;Lnet/minecraft/client/Camera;F)V", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/debug/DebugRenderer;emitGizmos(Lnet/minecraft/client/renderer/culling/Frustum;DDDF)V"))
    private void noxara$points(CallbackInfo info) { if (Noxara.CLIENT && Mods.WAYPOINTS.on()) Mods.guard(Mods.WAYPOINTS, () -> Mods.WAYPOINTS.draw(Minecraft.getInstance().gameRenderer.mainCamera().position())); }
}
