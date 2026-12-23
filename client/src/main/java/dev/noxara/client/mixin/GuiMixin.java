package dev.noxara.client.mixin;

import dev.noxara.client.Theme;
import dev.noxara.client.screen.NoxaraPause;
import dev.noxara.client.screen.NoxaraTitle;
import dev.noxara.client.speed.HudCache;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Gui;
import net.minecraft.client.gui.Hud;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.renderer.state.gui.GuiRenderState;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Swaps the two menus at the moment they are put on screen, so it works for everyone who opens them. */
@Mixin(Gui.class)
abstract class GuiMixin {
    @Shadow private boolean clientLevelTeardownInProgress;

    @ModifyVariable(method = "setScreen", at = @At("HEAD"), argsOnly = true)
    private Screen noxara$swap(Screen next) {
        if (!Theme.on()) return next;
        // Closing the last screen outside of a world means: back to the main menu.
        if (next == null) return Minecraft.getInstance().level == null && !clientLevelTeardownInProgress ? new NoxaraTitle() : null;
        // Only Minecraft's own screens. When another mod already brought its own menu, that one stays.
        if (next.getClass() == TitleScreen.class) return new NoxaraTitle();
        return next.getClass() == PauseScreen.class && ((PauseScreen) next).showsPauseMenu() ? new NoxaraPause() : next;
    }

    @Shadow @Final private GuiRenderState guiRenderState;
    @Shadow @Final public Hud hud;

    /** The first half of the smart HUD: no new layout while the finished one is good enough. */
    @Inject(method = "extractRenderState", at = @At("HEAD"), cancellable = true)
    private void noxara$reuse(DeltaTracker delta, boolean world, boolean loaded, CallbackInfo info) {
        if (HudCache.begin(world, loaded, HudCache.ready)) { guiRenderState.isHudHidden = hud.isHidden(); info.cancel(); }
    }
}
