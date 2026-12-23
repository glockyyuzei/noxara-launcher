package dev.noxara.client.mixin;

import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.client.renderer.texture.OverlayTexture;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

/** The small picture with the color of a hit. */
@Mixin(OverlayTexture.class)
public interface OverlayAccess {
    @Accessor("texture") DynamicTexture noxara$texture();
}
