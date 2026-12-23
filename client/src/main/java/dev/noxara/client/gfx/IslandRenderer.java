package dev.noxara.client.gfx;

import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.mojang.renderpearl.api.textures.FilterMode;
import dev.noxara.client.mixin.PictureAccess;
import net.minecraft.client.gui.render.TextureSetup;
import net.minecraft.client.gui.render.pip.PictureInPictureRenderer;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.state.gui.BlitRenderState;
import net.minecraft.client.renderer.state.gui.GuiRenderState;

/**
 * Draws the island. Every corner is placed on the screen here, and only sides that face the camera are
 * sent to the graphics card, so the whole island is a few thousand flat shapes in one go.
 */
public final class IslandRenderer extends PictureInPictureRenderer<IslandState> {
    private static final int FULL = 15728880;
    private static final RenderType BLOCKS = RenderTypes.entityCutout(Ui.id("textures/gui/island.png")), SHINE = RenderTypes.text(Ui.id("textures/gui/island.png")),
        WATER = RenderTypes.text(Ui.id("textures/gui/water.png")), GLOW = RenderTypes.text(Ui.id("textures/gui/glow.png"));
    /** The corners of every side, as bits x + 2y + 4z, in the order left-top, left-bottom, right-bottom, right-top. */
    private static final int[][] SIDE = {{7, 5, 1, 3}, {2, 0, 4, 6}, {2, 6, 7, 3}, {4, 0, 1, 5}, {6, 4, 5, 7}, {3, 1, 0, 2}};
    private final float[] cx = new float[8], cy = new float[8], cz = new float[8], sx = new float[8], sy = new float[8], sz = new float[8];
    private final float[] turn = new float[9];
    private float k;

    @Override public Class<IslandState> getRenderStateClass() { return IslandState.class; }
    @Override protected String getTextureLabel() { return "noxara island"; }

    @Override protected void renderToTexture(IslandState state, PoseStack unused, SubmitNodeCollector out) {
        net.minecraft.client.Minecraft.getInstance().gameRenderer.lighting().setupFor(com.mojang.blaze3d.platform.Lighting.Entry.ENTITY_IN_UI);
        Island v = state.island(); PoseStack flat = new PoseStack();
        k = (float) (state.guiW() * net.minecraft.client.Minecraft.getInstance().getWindow().getGuiScale()) * state.fine() / v.width;
        out.submitCustomGeometry(flat, BLOCKS, (pose, b) -> { blocks(v, b); plants(v, b); });
        out.order(1).submitCustomGeometry(flat, WATER, (pose, b) -> water(v, b));
        out.order(2).submitCustomGeometry(flat, SHINE, (pose, b) -> shine(v, b));
        out.order(3).submitCustomGeometry(flat, GLOW, (pose, b) -> glow(v, b));
    }

    @Override protected void blitTexture(IslandState state, GuiRenderState gui) {
        // Drawn bigger and then made smaller with a smooth filter: that is what takes the stairs off the edges.
        gui.addBlitToCurrentLayer(new BlitRenderState(RenderPipelines.GUI_TEXTURED_PREMULTIPLIED_ALPHA,
            TextureSetup.singleTexture(((PictureAccess) (Object) this).noxara$view(), RenderSystem.getSamplerCache().getRepeat(FilterMode.LINEAR)),
            state.pose(), 0, 0, state.guiW(), state.guiH(), 0, 1, 1, 0, -1, null, null));
    }

    // ---- From the island to the screen ----
    private void place(Island v, int n, float x, float y, float z) {
        float a = x - v.eye[0], b = y + v.floatY - v.eye[1], c = z - v.eye[2];
        float depth = a * v.front[0] + b * v.front[1] + c * v.front[2], f = v.focal / depth * k;
        sx[n] = v.midX * k + (a * v.right[0] + b * v.right[1] + c * v.right[2]) * f;
        sy[n] = v.midY * k - (a * v.up[0] + b * v.up[1] + c * v.up[2]) * f;
        sz[n] = (57 - depth) * 12;
    }
    private boolean faces(int a, int b, int c) { return (sx[b] - sx[a]) * (sy[c] - sy[a]) - (sy[b] - sy[a]) * (sx[c] - sx[a]) < 0; }

    /** Moves the eight corners of body i. Returns how far it is out of its place. */
    private float corners(Island v, int i, float hw, float lo, float hi) {
        float l = v.lift[i], px = v.dir[i][0] * l * Island.DISTANCE, py = v.dir[i][1] * l * Island.DISTANCE, pz = v.dir[i][2] * l * Island.DISTANCE;
        if (v.leafy[i]) { px += 0.05f * Math.sin(v.time * 1.1 + v.x[i] * 0.5 + v.z[i] * 0.4); pz += 0.05f * Math.cos(v.time * 0.8 + v.z[i] * 0.6); }
        if (v.bob[i] > 0) py += Math.sin(v.time * 0.6 + v.bob[i]) * 0.22f;
        boolean spin = Math.abs(l) > 0.004f; if (spin) rotation(v, i, l);
        for (int n = 0; n < 8; n++) {
            float x = (n & 1) != 0 ? hw : -hw, y = (n & 2) != 0 ? hi : lo, z = (n & 4) != 0 ? hw : -hw;
            if (spin) { float a = turn[0] * x + turn[1] * y + turn[2] * z, b = turn[3] * x + turn[4] * y + turn[5] * z; z = turn[6] * x + turn[7] * y + turn[8] * z; x = a; y = b; }
            cx[n] = v.x[i] + px + x; cy[n] = v.y[i] + py + y; cz[n] = v.z[i] + pz + z; place(v, n, cx[n], cy[n], cz[n]);
        }
        return Math.min(1, Math.abs(l));
    }
    private void rotation(Island v, int i, float l) {
        float[] d = v.dir[i]; float ax = d[1] * 0.22f - d[2] * 0.9f + 0.01f, ay = d[2] * 0.31f - d[0] * 0.22f + v.seed[i] - 0.5f, az = d[0] * 0.9f - d[1] * 0.31f, m = (float) Math.sqrt(ax * ax + ay * ay + az * az) + 1e-6f;
        ax /= m; ay /= m; az /= m; float a = l * (v.seed[i] - 0.4f) * 1.1f, s = (float) Math.sin(a), c = (float) Math.cos(a), o = 1 - c;
        turn[0] = o * ax * ax + c; turn[1] = o * ax * ay - az * s; turn[2] = o * ax * az + ay * s;
        turn[3] = o * ax * ay + az * s; turn[4] = o * ay * ay + c; turn[5] = o * ay * az - ax * s;
        turn[6] = o * ax * az - ay * s; turn[7] = o * ay * az + ax * s; turn[8] = o * az * az + c;
    }
    private float warm(Island v, float x, float y, float z, float wide) { float a = x - v.pointer[0], b = y - v.pointer[1], c = z - v.pointer[2]; return v.heat * (float) Math.exp(-(a * a + b * b + c * c) / wide); }
    private static int gray(float light) { int c = Math.max(0, Math.min(255, Math.round(light * 255))); return 0xFF000000 | c << 16 | c << 8 | c; }
    /** The launcher works with real light. This gives nearly the same picture with plain colors. */
    private static float seen(float light) { return (float) Math.pow(Math.max(0, light) * 0.62f, 0.5) * 1.02f; }

    private void put(VertexConsumer b, int n, float u, float t, int color, boolean solid) { b.addVertex(sx[n], sy[n], sz[n]).setColor(color).setUv(u / 256, t / 256); end(b, solid); }
    private static void end(VertexConsumer b, boolean solid) { if (solid) b.setOverlay(net.minecraft.client.renderer.texture.OverlayTexture.NO_OVERLAY).setLight(FULL).setNormal(0, -1, 0); else b.setLight(FULL); }

    private void blocks(Island v, VertexConsumer b) {
        for (int i = 0; i < v.blocks; i++) {
            float hot = warm(v, v.x[i], v.y[i], v.z[i], 15);
            if (v.core[i] && hot < 0.03f) continue; // hidden behind the blocks in front
            float l = corners(v, i, 0.5f, -0.5f, 0.5f), tint = 0.88f + v.seed[i] * 0.22f;
            for (int side = 0; side < 6; side++) {
                if (l < 0.01f && (v.open[i] >> side & 1) == 0 && !v.core[i]) continue;
                int[] q = SIDE[side]; if (!faces(q[0], q[1], q[2])) continue;
                int t = v.tile[i][side == 2 ? 0 : side == 3 ? 2 : 1], u0 = t % 8 * 16, v0 = t / 8 * 16;
                float light = v.light[i][side] / 5f * 3.2f + hot * 0.35f; light += (1.3f - light) * l * 0.35f;
                for (int c = 0; c < 4; c++) {
                    float ao = v.ao[i][q[c]]; ao += (1 - ao) * l * 0.7f;
                    float shade = v.core[i] ? 0.2f : seen(light * ao) * tint;
                    put(b, q[c], u0 + (c < 2 ? 0.02f : 15.98f), v0 + (c == 0 || c == 3 ? 0.02f : 15.98f), gray(shade), true);
                }
            }
        }
        lamp(v, b);
    }

    private void lamp(Island v, VertexConsumer b) { // the lantern on the post, with its cap
        box(v, b, -7, 2.9f, 4, 0.35f, 0.425f, 0xFFFFE9C4); box(v, b, -7, 3.4f, 4, 0.45f, 0.08f, 0xFF34363B);
        place(v, 0, 3.5f, 6.5f, -4.2f); place(v, 1, 3.5f, 2.5f, -4.2f); place(v, 2, 5.5f, 2.5f, -4.2f); place(v, 3, 5.5f, 6.5f, -4.2f);
        put(b, 0, 128, 0, -1, true); put(b, 1, 128, 256, -1, true); put(b, 2, 256, 256, -1, true); put(b, 3, 256, 0, -1, true);
    }
    private void box(Island v, VertexConsumer b, float x, float y, float z, float r, float h, int color) {
        for (int n = 0; n < 8; n++) place(v, n, x + ((n & 1) != 0 ? r : -r), y + ((n & 2) != 0 ? h : -h), z + ((n & 4) != 0 ? r : -r));
        for (int[] q : SIDE) if (faces(q[0], q[1], q[2])) for (int c = 0; c < 4; c++) put(b, q[c], 105, 20, color, true); // the snow tile is nearly white
    }

    private void plants(Island v, VertexConsumer b) {
        for (int n = 0; n < v.tuftHost.length; n++) {
            int i = v.tuftHost[n]; float[] t = v.tuft[n]; float l = v.lift[i], x = v.x[i] + t[0] + v.dir[i][0] * l * 1.9f, y = v.y[i] + 0.5f + v.dir[i][1] * l * 1.9f, z = v.z[i] + t[1] + v.dir[i][2] * l * 1.9f;
            if (v.bob[i] > 0) y += Math.sin(v.time * 0.6 + v.bob[i]) * 0.22f;
            for (int r = 0; r < 2; r++) { double a = t[3] + r * Math.PI / 2; sheet(v, b, x, y, z, (float) Math.cos(a) * 0.45f, -(float) Math.sin(a) * 0.45f, t[2], 0, 32, 16, 16, gray(seen(v.light[i][2] / 5f * 3f))); }
        }
        for (int n = 0; n < v.vineHost.length; n++) {
            int i = v.vineHost[n]; float[] t = v.vine[n]; float l = v.lift[i], sway = 0.03f * (float) Math.sin(v.time * 1.1 + v.x[i]);
            float x = v.x[i] + t[0] * 0.56f + v.dir[i][0] * l * 1.9f + sway, y = v.y[i] + 0.45f + v.dir[i][1] * l * 1.9f - t[2], z = v.z[i] + t[1] * 0.56f + v.dir[i][2] * l * 1.9f;
            if (v.bob[i] > 0) y += Math.sin(v.time * 0.6 + v.bob[i]) * 0.22f;
            sheet(v, b, x, y, z, t[1] * 0.45f, -t[0] * 0.45f, t[2], 16, 32, 16, 48, gray(0.8f));
        }
    }
    private void sheet(Island v, VertexConsumer b, float x, float y, float z, float ax, float az, float h, int u, int t, int uw, int th, int color) {
        place(v, 0, x - ax, y + h, z - az); place(v, 1, x - ax, y, z - az); place(v, 2, x + ax, y, z + az); place(v, 3, x + ax, y + h, z + az);
        boolean back = !faces(0, 1, 2);
        for (int c = 0; c < 4; c++) { int n = back ? 3 - c : c; put(b, n, n < 2 ? u : u + uw, n == 0 || n == 3 ? t : t + th, color, true); }
    }

    private void drop(VertexConsumer b, int n, float u, float t, int color) { b.addVertex(sx[n], sy[n], sz[n]).setColor(color).setUv(u, t).setLight(FULL); }
    private void water(Island v, VertexConsumer b) {
        for (int i = v.blocks; i < v.bodies; i++) {
            float l = corners(v, i, 0.5f, -0.5f, 0.2f), hot = warm(v, v.x[i], v.y[i], v.z[i], 15), run = -v.time * 0.12f;
            for (int side : new int[] {2, 4, 0, 1}) {
                if (side != 2 && l < 0.02f && !(side == 4 && v.z[i] == (int) Island.FALL_Z)) continue;
                int[] q = SIDE[side]; if (!faces(q[0], q[1], q[2])) continue;
                int color = 0xD8000000 | gray(Math.min(1, 0.72f + hot * 0.4f + l * 0.1f)) & 0xFFFFFF;
                for (int c = 0; c < 4; c++) drop(b, q[c], (v.x[i] + (c < 2 ? 0 : 1)) * 0.5f, v.z[i] * 0.25f + (c == 0 || c == 3 ? 0 : 0.25f) + run, color);
            }
        }
        for (int c = 0; c < Island.COLUMNS; c++) for (int row = 0; row < Island.ROWS; row++) {
            int i = c * Island.ROWS + row, m = i * 3; float full = v.flow[i], hx = Island.homeX(c), hy = Island.homeY(row), x = hx + v.shift[m], y = hy + v.shift[m + 1], z = Island.FALL_Z + 0.85f + v.shift[m + 2], w = 0.25f * (0.6f + 0.4f * full);
            float down = -hy, fade = 1 - step(Island.DROP * 0.45f, Island.DROP, down), a = fade * step(0.02f, 0.45f, full) * 0.9f; if (a < 0.1f) continue;
            place(v, 0, x - w, y + 0.25f, z); place(v, 1, x - w, y - 0.25f, z); place(v, 2, x + w, y - 0.25f, z); place(v, 3, x + w, y + 0.25f, z);
            int color = Math.round(a * 255) << 24 | gray(Math.min(1, 0.86f + warm(v, x, y, z, 9) * 0.3f)) & 0xFFFFFF; float run = -v.time * 1.44f, t0 = -(hy + 0.25f) * 0.16f + run, t1 = -(hy - 0.25f) * 0.16f + run;
            drop(b, 0, (hx - 0.25f) * 0.5f, t0, color); drop(b, 1, (hx - 0.25f) * 0.5f, t1, color); drop(b, 2, (hx + 0.25f) * 0.5f, t1, color); drop(b, 3, (hx + 0.25f) * 0.5f, t0, color);
        }
        for (float[] d : v.drops) if (d[1] > -Island.DROP - 3) {
            float r = d[6] / 2, h = r * (1 + Math.min(2, Math.abs(d[4]) * 0.09f));
            place(v, 0, d[0] - r, d[1] + h, d[2]); place(v, 1, d[0] - r, d[1] - h, d[2]); place(v, 2, d[0] + r, d[1] - h, d[2]); place(v, 3, d[0] + r, d[1] + h, d[2]);
            for (int n = 0; n < 4; n++) drop(b, n, 0.1f, 0.1f, 0xE8FFFFFF);
        }
    }
    private static float step(float a, float b, float v) { float t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }

    /** Light from inside: strong on the hidden layer and on sides turned inward. */
    private void shine(Island v, VertexConsumer b) {
        if (v.heat < 0.02f) return;
        for (int i = 0; i < v.blocks; i++) {
            float hot = warm(v, v.x[i], v.y[i], v.z[i], 15); if (hot < 0.05f && Math.abs(v.lift[i]) < 0.05f) continue;
            float l = corners(v, i, 0.502f, -0.502f, 0.502f);
            for (int side = 0; side < 6; side++) {
                float[] n = Island.NORMAL[side], d = v.dir[i]; float in = Math.max(0, -(n[0] * d[0] + n[1] * d[1] + n[2] * d[2])), a = v.core[i] ? hot * 0.95f : in * l * 0.75f + l * (v.leafy[i] ? 0.03f : 0.09f);
                if (a < 0.1f) continue;
                int[] q = SIDE[side]; if (!faces(q[0], q[1], q[2])) continue;
                int color = Math.round(Math.min(0.95f, a) * 255) << 24 | 0xE4F1FF;
                for (int c = 0; c < 4; c++) put(b, q[c], 105, 20, color, false);
            }
        }
    }
    private void glow(Island v, VertexConsumer b) {
        ball(v, b, 4.5f, 4.5f, -3.3f, 6.5f, 0.42f + (float) Math.sin(v.time * 0.9) * 0.06f, 0xC9DCF0);
        ball(v, b, -7, 2.9f, 4.4f, 3.4f, 0.5f, 0xFFD9A0);
        if (v.heat > 0.05f) ball(v, b, v.pointer[0], v.pointer[1], v.pointer[2] + 3, 12, v.heat * 0.3f, 0xDCEBFA);
    }
    private void ball(Island v, VertexConsumer b, float x, float y, float z, float size, float a, int color) {
        place(v, 0, x, y, z); float f = size / 2 * v.focal * k / 57, px = sx[0], py = sy[0], pz = sz[0]; int c = Math.round(Math.min(1, a) * 255) << 24 | color;
        b.addVertex(px - f, py - f, pz).setColor(c).setUv(0, 0).setLight(FULL); b.addVertex(px - f, py + f, pz).setColor(c).setUv(0, 1).setLight(FULL);
        b.addVertex(px + f, py + f, pz).setColor(c).setUv(1, 1).setLight(FULL); b.addVertex(px + f, py - f, pz).setColor(c).setUv(1, 0).setLight(FULL);
    }
}
