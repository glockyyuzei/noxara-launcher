package dev.noxara.client.speed;

import dev.noxara.client.Noxara;
import dev.noxara.client.mods.Mods;
import it.unimi.dsi.fastutil.ints.IntOpenHashSet;
import it.unimi.dsi.fastutil.longs.LongOpenHashSet;
import java.util.ArrayList;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.BlockPos;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.entity.decoration.ArmorStand;
import net.minecraft.world.entity.decoration.HangingEntity;
import net.minecraft.world.entity.ExperienceOrb;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.entity.projectile.arrow.AbstractArrow;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

/**
 * Finds things that are fully behind solid blocks, so they don't have to be drawn. Looking for them costs time too,
 * so that happens on its own thread, about 40 times a second. When in doubt, a thing counts as visible.
 *
 * Players, glowing things and things with a name are never skipped, because Minecraft shows those through walls.
 */
public final class Walls {
    private record Thing(int id, long block, double x0, double y0, double z0, double x1, double y1, double z1) { }
    private static final int MOST = 1500;
    private static volatile List<Thing> things = List.of(); private static volatile ClientLevel level; private static volatile double cx, cy, cz; private static volatile boolean seen;
    private static volatile IntOpenHashSet hiddenIds = new IntOpenHashSet(0); private static volatile LongOpenHashSet hiddenBlocks = new LongOpenHashSet(0);
    private static final LongOpenHashSet blocks = new LongOpenHashSet(); private static Thread worker; private static boolean failed;
    /** For the speed test. */
    public static volatile int count;

    private static boolean on() { return Noxara.CLIENT && !failed && Mods.BOOST.on() && Mods.BOOST.walls.get(); }

    public static void tick(Minecraft game) {
        if (!on() || game.level == null || game.player == null) { if (level != null) { level = null; things = List.of(); hiddenIds = new IntOpenHashSet(0); hiddenBlocks = new LongOpenHashSet(0); blocks.clear(); count = 0; } return; }
        List<Thing> next = new ArrayList<>(); Vec3 eye = game.gameRenderer.mainCamera().position();
        for (Entity e : game.level.entitiesForRendering()) {
            if (next.size() >= MOST) break;
            if (!(e instanceof Mob || e instanceof ItemEntity || e instanceof ExperienceOrb || e instanceof AbstractArrow || e instanceof HangingEntity || e instanceof ArmorStand)) continue;
            if (e.hasCustomName() || e.isCurrentlyGlowing() || e.isVehicle() || e.isPassenger() || e.distanceToSqr(eye) > 160 * 160) continue;
            AABB b = e.getBoundingBox(); if (e.distanceToSqr(eye) < 9 || b.getSize() > 4) continue;
            // A little bigger than it is, because heads, wings and held items stick out and it moves until the next look.
            next.add(new Thing(e.getId(), 0, b.minX - 0.45, b.minY - 0.1, b.minZ - 0.45, b.maxX + 0.45, b.maxY + 0.45, b.maxZ + 0.45));
        }
        for (var it = blocks.iterator(); it.hasNext() && next.size() < MOST;) { long p = it.nextLong(); int x = BlockPos.getX(p), y = BlockPos.getY(p), z = BlockPos.getZ(p); next.add(new Thing(-1, p, x - 0.3, y - 0.3, z - 0.3, x + 1.3, y + 2, z + 1.3)); }
        blocks.clear();
        level = game.level; things = next;
        if (worker == null) { worker = new Thread(Walls::work, "Noxara walls"); worker.setDaemon(true); worker.setPriority(Thread.NORM_PRIORITY - 1); worker.start(); }
    }
    /** Called for every frame with the real place of the camera. */
    public static void camera(Vec3 p) { cx = p.x; cy = p.y; cz = p.z; seen = true; }

    public static boolean hidden(Entity e) { return !hiddenIds.isEmpty() && on() && hiddenIds.contains(e.getId()); }
    /** For chests, signs and other blocks with their own model. Asking also puts the block on the list for the next look. */
    public static boolean hidden(BlockPos p) { if (!on()) return false; long k = p.asLong(); if (blocks.size() < MOST) blocks.add(k); return hiddenBlocks.contains(k); }

    private static void work() {
        while (!failed) {
            try {
                ClientLevel l = level; List<Thing> all = things;
                if (l == null || !seen || all.isEmpty()) { if (!hiddenIds.isEmpty()) hiddenIds = new IntOpenHashSet(0); if (!hiddenBlocks.isEmpty()) hiddenBlocks = new LongOpenHashSet(0); count = 0; Thread.sleep(100); continue; }
                double x = cx, y = cy, z = cz; Look look = new Look(l, x, y, z); IntOpenHashSet ids = new IntOpenHashSet(); LongOpenHashSet places = new LongOpenHashSet();
                // With the head inside a block, like in spectator mode, everything can be seen.
                if (!look.solid((int) Math.floor(x), (int) Math.floor(y), (int) Math.floor(z))) for (Thing t : all) if (!look.sees(t)) { if (t.id < 0) places.add(t.block); else ids.add(t.id); }
                hiddenIds = ids; hiddenBlocks = places; count = ids.size() + places.size();
                Thread.sleep(25);
            } catch (InterruptedException e) { return; }
            catch (Throwable e) { failed = true; hiddenIds = new IntOpenHashSet(0); hiddenBlocks = new LongOpenHashSet(0); Noxara.LOG.error("Skipping things behind walls had an error and is off until the next start", e); }
        }
    }

    /** Looks from one point. */
    private static final class Look {
        private final ClientLevel level; private final double x, y, z; private final BlockPos.MutableBlockPos at = new BlockPos.MutableBlockPos();
        Look(ClientLevel level, double x, double y, double z) { this.level = level; this.x = x; this.y = y; this.z = z; }
        boolean solid(int bx, int by, int bz) { return level.getBlockState(at.set(bx, by, bz)).isSolidRender(); }

        boolean sees(Thing t) {
            if (x > t.x0 && x < t.x1 && y > t.y0 && y < t.y1 && z > t.z0 && z < t.z1) return true;
            double mx = (t.x0 + t.x1) / 2, my = (t.y0 + t.y1) / 2, mz = (t.z0 + t.z1) / 2;
            if (free(mx, my, mz) || free(mx, t.y1, mz)) return true;
            for (int i = 0; i < 8; i++) if (free((i & 1) == 0 ? t.x0 : t.x1, (i & 2) == 0 ? t.y0 : t.y1, (i & 4) == 0 ? t.z0 : t.z1)) return true;
            return free(t.x0, my, mz) || free(t.x1, my, mz) || free(mx, my, t.z0) || free(mx, my, t.z1);
        }
        /** Walks from block to block along the line. True when no solid block is in the way. */
        private boolean free(double tx, double ty, double tz) {
            double dx = tx - x, dy = ty - y, dz = tz - z; int bx = (int) Math.floor(x), by = (int) Math.floor(y), bz = (int) Math.floor(z), ex = (int) Math.floor(tx), ey = (int) Math.floor(ty), ez = (int) Math.floor(tz);
            int sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1; double ix = Math.abs(1 / dx), iy = Math.abs(1 / dy), iz = Math.abs(1 / dz);
            double nx = (dx > 0 ? bx + 1 - x : x - bx) * ix, ny = (dy > 0 ? by + 1 - y : y - by) * iy, nz = (dz > 0 ? bz + 1 - z : z - bz) * iz;
            for (int n = 0; n < 600; n++) {
                if (bx == ex && by == ey && bz == ez) return true;
                if (nx < ny && nx < nz) { if (nx > 1) return true; bx += sx; nx += ix; } else if (ny < nz) { if (ny > 1) return true; by += sy; ny += iy; } else { if (nz > 1) return true; bz += sz; nz += iz; }
                if (bx == ex && by == ey && bz == ez) return true;
                if (solid(bx, by, bz)) return false;
            }
            return true;
        }
    }
}
