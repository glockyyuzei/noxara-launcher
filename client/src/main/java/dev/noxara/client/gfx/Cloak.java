package dev.noxara.client.gfx;

import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import dev.noxara.client.Noxara;
import dev.noxara.client.Players;
import dev.noxara.core.Online;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.core.component.DataComponents;
import net.minecraft.resources.Identifier;
import net.minecraft.util.Util;
import net.minecraft.world.entity.Entity;

/**
 * The cloak from the website: one shape for all, only the picture changes. It is Minecraft's cape, 10 x 16 x 1,
 * bent in rows. Minecraft already works out how a cape swings when you walk, turn and fall, so that is reused,
 * and only the soft wave on top is ours. The website draws the same shape (three/cloak.ts).
 */
public final class Cloak {
    private static final int ROWS = 14, FAR_ROWS = 5, MOST = 40;
    private static final Map<Path, Cloak> MADE = new HashMap<>();
    private static final Path FOLDER = folder();
    private static final Pattern WORN = Pattern.compile("([0-9a-f]{32}) ([01])");
    /** The cloak of the player. The launcher writes down which one, and it can change while the game runs. */
    private static volatile Path own; private static volatile boolean ownGlow; private static long written; private static int ticks;
    private final String name; private final boolean glow; private RenderType cloth, light;

    private Cloak(String name, boolean glow) { this.name = name; this.glow = glow; }

    private static Path folder() { String f = System.getProperty("noxara.cloaks"); try { return f == null ? null : Path.of(f); } catch (java.nio.file.InvalidPathException e) { return null; } }
    /** Looks once a second if another cloak was chosen in the launcher. */
    public static void tick() { if (FOLDER != null && ticks++ % 20 == 0) Util.backgroundExecutor().execute(Cloak::look); }
    private static synchronized void look() {
        try {
            Path file = FOLDER.resolve("worn.txt"); long now = Files.getLastModifiedTime(file).toMillis(); if (now == written) return;
            Matcher m = WORN.matcher(Files.size(file) > 100 ? "" : Files.readString(file).trim()); boolean any = m.matches();
            ownGlow = any && m.group(2).equals("1"); own = any ? FOLDER.resolve(m.group(1) + ".png") : null; written = now;
        } catch (IOException e) { /* nothing was chosen yet */ }
    }

    /** The cloak from this file, or null while it is still loading. The picture is prepared on another thread, so nothing stutters when someone walks in. */
    private static Cloak get(Path file, boolean glow, int size) {
        Cloak c = MADE.get(file);
        if (c == null) { if (MADE.size() >= MOST) return null; MADE.put(file, c = new Cloak("made/cloak" + made++, glow)); c.load(file, size); }
        return c.cloth == null ? null : c;
    }
    private static int made;

    private void load(Path file, int size) {
        Util.backgroundExecutor().execute(() -> {
            try {
                if (Files.size(file) > 2500000) throw new IOException("too big");
                byte[] data = Files.readAllBytes(file); if (!Online.cloak(data)) throw new IOException("not a cloak picture");
                NativeImage image = NativeImage.read(data); while (image.getWidth() > size) image = half(image);
                // The second picture holds only the bright parts. It is drawn on top without shadows, so they glow in the dark.
                int w = image.getWidth(), h = image.getHeight(), k = w / 64; NativeImage bright = new NativeImage(w, h, true), cloth = image;
                for (int y = 0; y < 17 * k; y++) for (int x = 0; x < 12 * k; x++) {
                    int c = image.getPixel(x, y); float v = Math.max(c >> 16 & 255, Math.max(c >> 8 & 255, c & 255)) / 255f, t = Math.max(0, Math.min(1, (v - 0.42f) / 0.53f));
                    bright.setPixel(x, y, Math.round(t * t * (3 - 2 * t) * 255) << 24 | c & 0xFFFFFF);
                }
                Minecraft.getInstance().execute(() -> {
                    if (MADE.get(file) != this) { cloth.close(); bright.close(); return; } // left the server meanwhile
                    light = RenderTypes.entityTranslucentEmissive(add(name + "_light", bright)); this.cloth = RenderTypes.entityCutout(add(name, cloth));
                });
            } catch (Exception e) { Noxara.LOG.warn("A cloak could not be loaded: {}", e.toString()); }
        });
    }
    private static NativeImage half(NativeImage from) {
        NativeImage to = new NativeImage(from.getWidth() / 2, from.getHeight() / 2, true);
        for (int y = 0; y < to.getHeight(); y++) for (int x = 0; x < to.getWidth(); x++) {
            int a = from.getPixel(x * 2, y * 2), b = from.getPixel(x * 2 + 1, y * 2), c = from.getPixel(x * 2, y * 2 + 1), d = from.getPixel(x * 2 + 1, y * 2 + 1), mix = 0;
            for (int s = 0; s < 32; s += 8) mix |= (a >>> s & 255) + (b >>> s & 255) + (c >>> s & 255) + (d >>> s & 255) + 2 >> 2 << s;
            to.setPixel(x, y, mix);
        }
        from.close(); return to;
    }
    /** Frees the cloaks of other players. Called when the player leaves the server. */
    public static void forget() {
        MADE.entrySet().removeIf(e -> {
            if (e.getKey().equals(own)) return false;
            if (e.getValue().cloth != null) for (String s : new String[] {"", "_light"}) Minecraft.getInstance().getTextureManager().release(Ui.id(e.getValue().name + s));
            return true;
        });
    }
    private static Identifier add(String name, NativeImage image) { Identifier id = Ui.id(name); Minecraft.getInstance().getTextureManager().register(id, new DynamicTexture(id::toString, image)); return id; }

    /** Returns true when a Noxara cloak was drawn, so Minecraft's cape is not drawn under it. */
    public static boolean submit(PoseStack pose, net.minecraft.client.model.geom.ModelPart body, SubmitNodeCollector out, int lightCoords, AvatarRenderState state) {
        Minecraft game = Minecraft.getInstance();
        if (!Noxara.CLIENT || game.player == null || game.level == null || state.isInvisible || !state.showCape || state.chestEquipment.has(DataComponents.GLIDER)) return false;
        boolean self = state.id == game.player.getId(); Cloak c = null;
        if (self) { Path mine = own; c = mine == null ? null : get(mine, ownGlow, 2048); }
        else { Entity who = game.level.getEntity(state.id); Online.Worn worn = who == null ? null : Players.worn(who.getUUID()); if (worn != null && worn.file != null) c = get(worn.file, worn.glow, 1024); }
        if (c == null) return false;
        // Far away nobody sees the waves, so the cloak gets fewer parts and no second picture.
        boolean far = state.distanceToCameraSq > 28 * 28; int rows = far ? FAR_ROWS : ROWS; Cloak cloak = c;
        pose.pushPose(); body.translateAndRotate(pose);
        if (!state.chestEquipment.isEmpty()) pose.translate(0, -0.03f, 0.069f);
        float t = (System.nanoTime() / 1000000 + state.id * 977L) % 3600000 / 1000f, lift = (float) Math.toRadians(Math.max(2, 6 + state.capeLean / 2 + state.capeFlap)), side = (float) Math.toRadians(state.capeLean2 / 2);
        out.submitCustomGeometry(pose, c.cloth, (at, b) -> cloak.shape(at, b, rows, lift, side, t, lightCoords, false));
        if (c.glow && !far) out.order(1).submitCustomGeometry(pose, c.light, (at, b) -> cloak.shape(at, b, rows, lift, side, t, 15728880, true));
        pose.popPose();
        return true;
    }

    private void shape(PoseStack.Pose at, VertexConsumer b, int rows, float lift, float side, float t, int light, boolean only) {
        float x = 0, y = 0, z = 2.02f, step = 16f / rows, wind = (float) Math.sin(t * 0.55) * 0.5f + 0.5f, out = only ? 1.02f : 1; float[] last = null;
        for (int j = 0; j <= rows; j++) {
            float s = j / (float) rows, a = Math.max(0.03f, lift * (0.62f + 0.5f * s) + (float) Math.sin(t * 2.1 - s * 3.4) * (0.05f + 0.05f * wind) * s + (float) Math.sin(t * 3.7 - s * 6) * 0.022f * s);
            float turn = side * s * 0.8f + (float) Math.sin(t * 1.4 - s * 2) * 0.035f * s, cos = (float) Math.cos(a), sin = (float) Math.sin(a), ax = (float) Math.cos(turn) * 5, az = (float) Math.sin(turn) * 5;
            if (j > 0) { x += side * s * step; y += cos * step; z += sin * step; }
            // y goes down and z goes back here. n points away from the back.
            float ny = -sin, nz = cos; float[] row = {x, y, z, ax, az, x, y + ny * out, z + nz * out, ny, nz, s};
            if (last != null) {
                int c = only ? Math.round((0.36f + 0.64f * (float) Math.pow(0.5 + 0.5 * Math.cos(6.2832 * (s * 0.8 - t * 0.15)), 7)) * 255) << 24 | 0xFFFFFF : -1;
                float v0 = 1.03f + last[10] * 15.94f, v1 = 1.03f + s * 15.94f;
                quad(at, b, last, row, 5, 5, 1, -1, 1.03f, 10.97f, v0, v1, 0, ny, nz, c, light);
                if (!only) {
                    quad(at, b, last, row, 0, 0, -1, 1, 12.03f, 21.97f, v0, v1, 0, -ny, -nz, c, light);
                    quad(at, b, last, row, 0, 5, 1, 1, 0.03f, 0.97f, v0, v1, 1, 0, 0, c, light);
                    quad(at, b, last, row, 5, 0, -1, -1, 11.03f, 11.97f, v0, v1, -1, 0, 0, c, light);
                }
            }
            if (!only && (j == 0 || j == rows)) {
                float u = j == 0 ? 1 : 11, n = j == 0 ? -1 : 1;
                point(at, b, row, 0, 1, u, 0.03f, 0, n, 0, light); point(at, b, row, 5, 1, u, 0.97f, 0, n, 0, light); point(at, b, row, 5, -1, u + 9.97f, 0.97f, 0, n, 0, light); point(at, b, row, 0, -1, u + 9.97f, 0.03f, 0, n, 0, light);
            }
            last = row;
        }
    }
    /** One strip between two rows. from and to choose the inner (0) or outer (5) layer, sa and sb the side. */
    private static void quad(PoseStack.Pose at, VertexConsumer b, float[] up, float[] low, int from, int to, int sa, int sb, float u0, float u1, float v0, float v1, float nx, float ny, float nz, int color, int light) {
        vertex(at, b, up, from, sa, u0, v0, nx, ny, nz, color, light); vertex(at, b, low, from, sa, u0, v1, nx, ny, nz, color, light);
        vertex(at, b, low, to, sb, u1, v1, nx, ny, nz, color, light); vertex(at, b, up, to, sb, u1, v0, nx, ny, nz, color, light);
    }
    private static void point(PoseStack.Pose at, VertexConsumer b, float[] r, int layer, int side, float u, float v, float nx, float ny, float nz, int light) { vertex(at, b, r, layer, side, u, v, nx, ny, nz, -1, light); }
    private static void vertex(PoseStack.Pose at, VertexConsumer b, float[] r, int layer, int side, float u, float v, float nx, float ny, float nz, int color, int light) {
        b.addVertex(at, (r[layer] + r[3] * side) / 16, r[layer + 1] / 16, (r[layer + 2] + r[4] * side) / 16).setColor(color).setUv(u / 64, v / 32).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(at, nx, ny, nz);
    }
}
