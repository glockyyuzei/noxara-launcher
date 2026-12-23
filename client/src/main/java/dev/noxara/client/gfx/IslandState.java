package dev.noxara.client.gfx;

import net.minecraft.client.gui.navigation.ScreenRectangle;
import net.minecraft.client.renderer.state.gui.pip.PictureInPictureRenderState;
import org.jspecify.annotations.Nullable;

/** Asks Minecraft's menu renderer to draw the island. fine is how many times bigger it is drawn, for smooth edges. */
public record IslandState(Island island, int guiW, int guiH, int fine) implements PictureInPictureRenderState {
    @Override public int x0() { return 0; }
    @Override public int y0() { return 0; }
    @Override public int x1() { return guiW * fine; }
    @Override public int y1() { return guiH * fine; }
    @Override public float scale() { return 1; }
    @Override public @Nullable ScreenRectangle scissorArea() { return null; }
    @Override public ScreenRectangle bounds() { return new ScreenRectangle(0, 0, guiW, guiH); }
}
