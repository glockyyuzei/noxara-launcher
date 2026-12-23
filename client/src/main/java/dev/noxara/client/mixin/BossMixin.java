package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.BossHealthOverlay;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Boss Bar. */
@Mixin(BossHealthOverlay.class)
abstract class BossMixin {
    @Inject(method = "extractRenderState", at = @At("HEAD"), cancellable = true)
    private void noxara$start(GuiGraphicsExtractor g, CallbackInfo info) {
        if (!Noxara.CLIENT || !Mods.BOSS.on()) return; if (!Mods.BOSS.show.get()) { info.cancel(); return; }
        float s = Mods.BOSS.size.f() / 100, mid = g.guiWidth() / 2f; g.pose().pushMatrix(); g.pose().translate(mid * (1 - s), Mods.BOSS.down.f()); g.pose().scale(s, s);
    }
    @Inject(method = "extractRenderState", at = @At("RETURN"))
    private void noxara$end(GuiGraphicsExtractor g, CallbackInfo info) { if (Noxara.CLIENT && Mods.BOSS.on() && Mods.BOSS.show.get()) g.pose().popMatrix(); }
}
