package dev.noxara.client.mixin;

import dev.noxara.client.gfx.IslandRenderer;
import dev.noxara.client.speed.HudCache;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.gui.render.GuiRenderer;
import net.minecraft.client.gui.render.pip.PictureInPictureRenderer;
import net.minecraft.client.renderer.StagedVertexBuffer;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyVariable;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Tells Minecraft's menu renderer about the island. */
@Mixin(GuiRenderer.class)
abstract class GuiRendererMixin {
    @ModifyVariable(method = "<init>", at = @At("HEAD"), argsOnly = true)
    private static List<PictureInPictureRenderer<?>> noxara$add(List<PictureInPictureRenderer<?>> all) {
        List<PictureInPictureRenderer<?>> more = new ArrayList<>(all);
        more.add(new IslandRenderer());
        return more;
    }

    // ---- The second half of the smart HUD, see HudCache ----
    @Shadow @Final private List<?> draws;
    @Shadow @Final private StagedVertexBuffer vertexBuffer;
    @Shadow private int firstDrawIndexAfterBlur;
    @Shadow private void draw() { }
    /** The buffer of an older frame is still in use. */
    @Unique private boolean noxara$held;

    @Inject(method = "render", at = @At("HEAD"), cancellable = true)
    private void noxara$again(CallbackInfo info) {
        if (HudCache.reuse && noxara$held) {
            try { draw(); info.cancel(); return; } catch (RuntimeException e) { HudCache.fail(e); }
        }
        if (noxara$held) { noxara$held = HudCache.ready = false; vertexBuffer.endDraw(); vertexBuffer.endFrame(); draws.clear(); firstDrawIndexAfterBlur = Integer.MAX_VALUE; }
    }
    /** Normally the buffer is given back at the end of the frame. Now it stays until the next one is made. */
    @Redirect(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/StagedVertexBuffer;endDraw()V"))
    private void noxara$endDraw(StagedVertexBuffer buffer) { if (!HudCache.keep) buffer.endDraw(); }
    @Redirect(method = "render", at = @At(value = "INVOKE", target = "Lnet/minecraft/client/renderer/StagedVertexBuffer;endFrame()V"))
    private void noxara$endFrame(StagedVertexBuffer buffer) { if (HudCache.keep) noxara$held = HudCache.ready = true; else buffer.endFrame(); }
    @Redirect(method = "render", at = @At(value = "INVOKE", target = "Ljava/util/List;clear()V"))
    private void noxara$clear(List<?> list) { if (!HudCache.keep) list.clear(); }
    /** The item pictures age by one frame here. They must not while the HUD still shows them. */
    @Inject(method = "endFrame", at = @At("HEAD"), cancellable = true)
    private void noxara$items(CallbackInfo info) { if (HudCache.reuse) info.cancel(); }
}
