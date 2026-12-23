package dev.noxara.client.mixin;

import dev.noxara.client.mods.Lying;
import net.minecraft.client.renderer.entity.state.ItemEntityRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;

/** Item Physics needs to know if the item lies on the ground. */
@Mixin(ItemEntityRenderState.class)
abstract class ItemStateMixin implements Lying {
    @Unique private boolean noxara$ground;
    @Override public boolean noxara$lies() { return noxara$ground; }
    @Override public void noxara$lies(boolean v) { noxara$ground = v; }
}
