package dev.noxara.client.mixin;

import com.mojang.renderpearl.api.pipeline.RenderPipeline;
import dev.noxara.client.Theme;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** One place for all of Minecraft's button pictures, and for the crosshair. */
@Mixin(GuiGraphicsExtractor.class)
abstract class GraphicsMixin {
    @Inject(method = "blitSprite(Lcom/mojang/renderpearl/api/pipeline/RenderPipeline;Lnet/minecraft/resources/Identifier;IIIII)V", at = @At("HEAD"), cancellable = true)
    private void noxara$sprite(RenderPipeline pipeline, Identifier id, int x, int y, int w, int h, int color, CallbackInfo done) {
        GuiGraphicsExtractor g = (GuiGraphicsExtractor) (Object) this;
        if (Theme.sprite(g, id, x, y, w, h, color) || Mods.crosshair(g, id)) done.cancel();
    }
}
