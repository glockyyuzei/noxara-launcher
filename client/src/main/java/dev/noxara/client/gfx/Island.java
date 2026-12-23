package dev.noxara.client.gfx;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Random;

/**
 * The floating island of the launcher: the same blocks, the same springs. The block data comes from
 * the launcher's own island (islandWorld.ts), with light and shadow already worked out for every side.
 */
public final class Island {
    /** How wide the push is around the pointer and how far a block travels, in blocks. */
    static final float RADIUS = 5.6f, DISTANCE = 1.9f;
    static final float[][] NORMAL = {{1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1}};
    private static final float[] TARGET = {0, 0.9f, 0}, GATE = {4.5f, 5, -3.4f};
    static final float FALL_X = 0.5f, FALL_TOP = 0.2f, FALL_Z = 5, DROP = 11.5f, PIECE = 0.5f;
    static final int COLUMNS = 4, ROWS = 23, DROPS = 90;

    final int blocks, bodies;
    final byte[] x, y, z; final byte[][] tile; final boolean[] leafy, core; final int[] open;
    final float[][] dir, ao, light; final float[] seed, bob, lift, speed;
    final int[] tuftHost, vineHost; final float[][] tuft, vine;
    private final boolean[] solid = new boolean[40 * 40 * 40];

    final float[] pointer = {0, 0, 6}; float heat, time, floatY;
    final float[] shift = new float[COLUMNS * ROWS * 3], drift = new float[COLUMNS * ROWS * 3], flow = new float[COLUMNS * ROWS], before = new float[COLUMNS * ROWS];
    final float[][] drops = new float[DROPS][7];
    private final Random rng = new Random(9);
    private int nextDrop; private float owed; private boolean settled;

    public float lookX, lookY, goalX, goalY; public boolean gateOpen;
    // Camera
    final float[] eye = new float[3], right = new float[3], up = new float[3], front = new float[3];
    float focal, midX, midY; int width = 1, height = 1;

    public Island(InputStream file) throws IOException {
        try (DataInputStream in = new DataInputStream(new java.io.BufferedInputStream(file))) {
            blocks = in.readInt();
            int max = blocks + 64;
            x = new byte[max]; y = new byte[max]; z = new byte[max]; tile = new byte[max][3]; leafy = new boolean[max]; core = new boolean[max]; open = new int[max];
            dir = new float[max][3]; ao = new float[max][8]; light = new float[max][6]; seed = new float[max]; bob = new float[max];
            for (int i = 0; i < blocks; i++) {
                x[i] = in.readByte(); y[i] = in.readByte(); z[i] = in.readByte(); in.readFully(tile[i]);
                int bits = in.readUnsignedByte(); leafy[i] = (bits & 1) != 0; core[i] = (bits & 2) != 0; open[i] = bits >> 2;
                for (int k = 0; k < 3; k++) dir[i][k] = in.readFloat();
                for (int k = 0; k < 8; k++) ao[i][k] = in.readUnsignedByte() / 255f;
                seed[i] = in.readFloat(); bob[i] = in.readFloat();
                for (int k = 0; k < 6; k++) light[i][k] = in.readUnsignedByte() / 51f;
                solid[cell(x[i], y[i], z[i])] = true;
            }
            tuftHost = new int[in.readInt()]; tuft = new float[tuftHost.length][4];
            for (int i = 0; i < tuftHost.length; i++) { tuftHost[i] = in.readInt(); for (int k = 0; k < 4; k++) tuft[i][k] = in.readFloat(); }
            vineHost = new int[in.readInt()]; vine = new float[vineHost.length][3];
            for (int i = 0; i < vineHost.length; i++) { vineHost[i] = in.readInt(); for (int k = 0; k < 3; k++) vine[i][k] = in.readFloat(); }
            int water = in.readInt(); bodies = blocks + water;
            for (int i = blocks; i < bodies; i++) {
                x[i] = in.readByte(); y[i] = in.readByte(); z[i] = in.readByte();
                dir[i] = new float[] {x[i] * 0.03f, 0.96f, 0.28f}; seed[i] = rng.nextFloat();
            }
        }
        lift = new float[bodies]; speed = new float[bodies];
        java.util.Arrays.fill(flow, 1);
        for (float[] d : drops) d[1] = -99;
    }
    private static int cell(int x, int y, int z) { return (x + 20) + (y + 20) * 40 + (z + 20) * 1600; }

    /** Scatters every block, so they fly together. */
    public void scatter() { for (int i = 0; i < bodies; i++) if (!core[i]) lift[i] = 3 + seed[i] * 5; settled = false; }

    /** mx and my are 0 to 1 across the picture. over is false when the mouse is on a button. */
    public void step(float dt, float mx, float my, boolean over, int w, int h) {
        time += dt; width = w; height = h;
        float ease = 1 - (float) Math.exp(-dt * 4);
        lookX += (goalX - lookX) * ease; lookY += (goalY - lookY) * ease;
        floatY = (float) Math.sin(time * 0.5) * 0.18f;
        camera();
        float[] hit = gateOpen ? GATE : over ? ray(mx * w, my * h) : null;
        // Short steps keep the springs stable when a frame is slow.
        for (float left = dt; left > 0; left -= 0.012f) once(Math.min(left, 0.012f), hit);
    }

    private void camera() {
        float yaw = 0.4f + lookX * 0.17f, pitch = 0.24f - lookY * 0.0935f, far = 57, cp = (float) Math.cos(pitch), sp = (float) Math.sin(pitch), cy = (float) Math.cos(yaw), sy = (float) Math.sin(yaw);
        eye[0] = TARGET[0] + far * cp * sy; eye[1] = TARGET[1] + far * sp; eye[2] = TARGET[2] + far * cp * cy;
        front[0] = -cp * sy; front[1] = -sp; front[2] = -cp * cy;
        right[0] = cy; right[1] = 0; right[2] = -sy;
        up[0] = -sp * sy; up[1] = cp; up[2] = -sp * cy;
        // On narrow windows the lens gets wider, so the sides of the island are not cut off.
        float fit = Math.min(1, (float) width / height / 2.05f);
        focal = height / 2f / ((float) Math.tan(Math.toRadians(15)) / fit); midX = width * 0.5f; midY = height * 0.81f;
    }

    /** The first block under this pixel, or the falling water. */
    private float[] ray(float px, float py) {
        float[] d = new float[3], o = {eye[0], eye[1] - floatY, eye[2]}; float a = (px - midX) / focal, b = (midY - py) / focal, len = 0;
        for (int k = 0; k < 3; k++) { d[k] = front[k] + right[k] * a + up[k] * b; len += d[k] * d[k]; }
        len = (float) Math.sqrt(len); for (int k = 0; k < 3; k++) d[k] /= len;
        float wet = (FALL_Z + 0.7f - o[2]) / d[2], wx = o[0] + d[0] * wet, wy = o[1] + d[1] * wet;
        if (!(wet > 0 && wx > FALL_X - 0.4f && wx < FALL_X + 2.4f && wy < FALL_TOP + 0.3f && wy > FALL_TOP - DROP * 0.85f)) wet = 1e9f;
        float t = 30;
        for (int n = 0; n < 160 && t < 90 && t < wet; n++) {
            float next = 1e9f;
            int cx = Math.round(o[0] + d[0] * t), cy = Math.round(o[1] + d[1] * t), cz = Math.round(o[2] + d[2] * t);
            if (Math.abs(cx) < 19 && Math.abs(cy) < 19 && Math.abs(cz) < 19 && solid[cell(cx, cy, cz)]) return new float[] {o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t};
            int[] c = {cx, cy, cz};
            for (int k = 0; k < 3; k++) if (Math.abs(d[k]) > 1e-6f) next = Math.min(next, (c[k] + Math.signum(d[k]) * 0.5f - o[k]) / d[k]);
            t = Math.max(next, t) + 1e-3f;
        }
        return wet < 1e8f ? new float[] {wx, wy, FALL_Z + 0.7f} : null;
    }

    private void once(float dt, float[] hit) {
        heat += ((hit != null ? 1 : 0) - heat) * (1 - (float) Math.exp(-dt * (hit != null ? 7 : 4)));
        if (hit != null) { float k = heat < 0.05f ? 1 : 1 - (float) Math.exp(-dt * 13); for (int i = 0; i < 3; i++) pointer[i] += (hit[i] - pointer[i]) * k; }
        water(dt, hit != null);
        if (settled && hit == null) return;
        boolean moving = false;
        for (int i = 0; i < bodies; i++) {
            if (core[i]) continue;
            float goal = 0;
            if (hit != null) {
                float a = x[i] - pointer[0], b = y[i] - pointer[1], c = z[i] - pointer[2], near = 1 - (float) Math.sqrt(a * a + b * b + c * c) / RADIUS;
                if (near > 0) goal = near * near * (3 - 2 * near) * (0.6f + seed[i] * 0.65f);
            }
            // Each block has its own stiffness, so neighbours do not move as one slab.
            speed[i] += ((goal - lift[i]) * (55 + seed[i] * 65) - speed[i] * 9.5f) * dt;
            lift[i] += speed[i] * dt;
            if (Math.abs(speed[i]) > 0.002f || Math.abs(goal - lift[i]) > 0.002f) moving = true; else lift[i] = goal;
        }
        settled = !moving && heat < 0.01f;
    }

    static float homeX(int c) { return FALL_X + (c + 0.5f) * PIECE; }
    static float homeY(int row) { return FALL_TOP - (row + 0.5f) * PIECE; }

    private void water(float dt, boolean hit) {
        float lip = 0; int n = 0;
        for (int i = blocks; i < bodies; i++) if (z[i] >= FALL_Z - 1) { lip += Math.min(1, Math.abs(lift[i])); n++; }
        lip /= Math.max(1, n);
        System.arraycopy(flow, 0, before, 0, flow.length);
        float moved = 9 * dt / PIECE, most = 0; int mostAt = -1;
        for (int c = 0; c < COLUMNS; c++) for (int row = 0; row < ROWS; row++) {
            int i = c * ROWS + row, k = i * 3; float from = row - moved; int at = (int) Math.floor(from);
            float above = at < 0 ? 1 - lip * 0.75f : before[c * ROWS + at], below = at + 1 < 0 ? above : before[c * ROWS + Math.min(at + 1, ROWS - 1)];
            flow[i] = above + (below - above) * (from - at);
            float gx = 0, gy = 0, gz = 0;
            if (hit) {
                float dx = homeX(c) - pointer[0], dy = homeY(row) - pointer[1], dz = (FALL_Z + 0.68f - pointer[2]) * 0.6f, near = 1 - (float) Math.sqrt(dx * dx + dy * dy + dz * dz) / (RADIUS * 0.62f);
                if (near > 0) { // water parts to both sides of the pointer and is thrown forward
                    float push = near * near * (3 - 2 * near), side = Math.abs(dx) < 0.12f ? (c < COLUMNS / 2 ? -1 : 1) : Math.signum(dx);
                    gx = side * push * 1.5f; gy = -push * 0.35f; gz = push * 1.35f; flow[i] = Math.min(flow[i], 1 - push * 0.8f);
                    if (push > most) { most = push; mostAt = i; }
                }
            }
            if (row < 3) { gy += lip * (3 - row) * 0.4f; gz += lip * (3 - row) * 0.22f; }
            float[] goal = {gx, gy, gz};
            for (int a = 0; a < 3; a++) { drift[k + a] += ((goal[a] - shift[k + a]) * 70 - drift[k + a] * 10) * dt; shift[k + a] += drift[k + a] * dt; }
        }
        owed += dt * (3 + (most + lip) * 75);
        while (owed > 1) {
            owed -= 1; float push = mostAt >= 0 ? most : lip * 0.7f; float[] d = drops[nextDrop]; nextDrop = (nextDrop + 1) % DROPS;
            if (mostAt >= 0) { int k = mostAt * 3; d[0] = homeX(mostAt / ROWS) + shift[k] + (rng.nextFloat() - 0.5f) * 1.4f; d[1] = homeY(mostAt % ROWS) + shift[k + 1] + (rng.nextFloat() - 0.3f) * 1.6f; d[2] = FALL_Z + 0.98f + shift[k + 2]; }
            else { d[0] = FALL_X + rng.nextFloat() * 2; d[1] = FALL_TOP + lip; d[2] = FALL_Z + 0.7f; }
            d[3] = (rng.nextFloat() - 0.5f) * (1.5f + push * 8); d[4] = rng.nextFloat() * (1 + push * 5); d[5] = 0.6f + rng.nextFloat() * (1 + push * 5); d[6] = 0.1f + rng.nextFloat() * 0.16f;
        }
        for (float[] d : drops) if (d[1] > -DROP - 3) { d[4] -= 24 * dt; d[0] += d[3] * dt; d[1] += d[4] * dt; d[2] += d[5] * dt; }
    }
}
