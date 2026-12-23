package dev.noxara.client.mixin;

import com.mojang.blaze3d.vertex.PoseStack;
import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.renderer.ScreenEffectRenderer;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.texture.TextureAtlasSprite;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Low fire. */
@Mixin(ScreenEffectRenderer.class)
abstract class FireMixin {
    @Inject(method = "submitFire", at = @At("HEAD"), cancellable = true)
    private static void noxara$fire(PoseStack pose, SubmitNodeCollector out, TextureAtlasSprite sprite, CallbackInfo info) {
        if (!Noxara.CLIENT || !Mods.CLEAR.on()) return; if (Mods.CLEAR.fire.get() <= 0) { info.cancel(); return; }
        pose.pushPose(); pose.translate(0, -(1 - Mods.CLEAR.fire.f() / 100) * 0.6f, 0);
    }
    @Inject(method = "submitFire", at = @At("RETURN"))
    private static void noxara$back(PoseStack pose, SubmitNodeCollector out, TextureAtlasSprite sprite, CallbackInfo info) { if (Noxara.CLIENT && Mods.CLEAR.on() && Mods.CLEAR.fire.get() > 0) pose.popPose(); }
}
