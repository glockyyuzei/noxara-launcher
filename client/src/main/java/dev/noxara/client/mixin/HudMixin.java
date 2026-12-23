package dev.noxara.client.mixin;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.Hud;
import net.minecraft.network.chat.numbers.BlankFormat;
import net.minecraft.network.chat.numbers.NumberFormat;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.scores.Objective;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Hud.class)
abstract class HudMixin {
    /** Under the chat and the player list, over the hotbar. F1 hides it with the rest. */
    @Inject(method = "extractRenderState", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/gui/Hud;extractDemoOverlay(Lnet/minecraft/client/gui/GuiGraphicsExtractor;Lnet/minecraft/client/DeltaTracker;)V"))
    private void noxara$hud(GuiGraphicsExtractor g, DeltaTracker delta, CallbackInfo info) { Mods.hud(g); dev.noxara.client.screen.Motion.after(g); }
    @Inject(method = "extractEffects", at = @At("HEAD"), cancellable = true)
    private void noxara$effects(GuiGraphicsExtractor g, DeltaTracker delta, CallbackInfo info) { if (Noxara.CLIENT && Mods.POTIONS.on() && Mods.POTIONS.hide.get()) info.cancel(); }

    // ---- Clear View, Titles and Scoreboard ----
    @Inject(method = "extractVignette", at = @At("HEAD"), cancellable = true)
    private void noxara$corners(GuiGraphicsExtractor g, Entity camera, CallbackInfo info) { if (Noxara.CLIENT && Mods.CLEAR.on() && !Mods.CLEAR.vignette.get()) info.cancel(); }
    @Inject(method = "extractTextureOverlay", at = @At("HEAD"), cancellable = true)
    private void noxara$overlay(GuiGraphicsExtractor g, Identifier picture, float strong, CallbackInfo info) { if (Noxara.CLIENT && Mods.CLEAR.hides(picture)) info.cancel(); }
    @Inject(method = "extractTitle", at = @At("HEAD"), cancellable = true)
    private void noxara$title(GuiGraphicsExtractor g, DeltaTracker delta, CallbackInfo info) {
        if (!Noxara.CLIENT || !Mods.TITLES.on()) return; if (!Mods.TITLES.show.get()) { info.cancel(); return; }
        noxara$scale(g, g.guiWidth() / 2f, g.guiHeight() / 2f, Mods.TITLES.size.f() / 100, -Mods.TITLES.up.f());
    }
    @Inject(method = "extractTitle", at = @At("RETURN"))
    private void noxara$titleEnd(GuiGraphicsExtractor g, DeltaTracker delta, CallbackInfo info) { if (Noxara.CLIENT && Mods.TITLES.on() && Mods.TITLES.show.get()) g.pose().popMatrix(); }
    @Inject(method = "displayScoreboardSidebar", at = @At("HEAD"), cancellable = true)
    private void noxara$score(GuiGraphicsExtractor g, Objective list, CallbackInfo info) {
        if (!Noxara.CLIENT || !Mods.SCORE.on()) return; if (!Mods.SCORE.show.get()) { info.cancel(); return; }
        noxara$scale(g, g.guiWidth(), g.guiHeight() / 2f, Mods.SCORE.size.f() / 100, Mods.SCORE.down.f());
    }
    @Inject(method = "displayScoreboardSidebar", at = @At("RETURN"))
    private void noxara$scoreEnd(GuiGraphicsExtractor g, Objective list, CallbackInfo info) { if (Noxara.CLIENT && Mods.SCORE.on() && Mods.SCORE.show.get()) g.pose().popMatrix(); }
    @ModifyVariable(method = "displayScoreboardSidebar", at = @At("STORE"), ordinal = 0)
    private NumberFormat noxara$numbers(NumberFormat normal) { return Noxara.CLIENT && Mods.SCORE.on() && !Mods.SCORE.numbers.get() ? BlankFormat.INSTANCE : normal; }
    @Unique private static void noxara$scale(GuiGraphicsExtractor g, float x, float y, float s, float down) { g.pose().pushMatrix(); g.pose().translate(x * (1 - s), y * (1 - s) + down); g.pose().scale(s, s); }
}
