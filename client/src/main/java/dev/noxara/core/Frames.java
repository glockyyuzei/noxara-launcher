package dev.noxara.core;

import java.util.Arrays;

/** Frame times of the last seconds. The 1% low is the speed of the slowest frames, which is what stutter feels like. */
public final class Frames {
    private final float[] ms = new float[1200];
    private final float[] sorted = new float[1200];
    private int next, size;
    private long last, counted;
    public int fps, low;

    public void frame(long nanos) {
        if (last != 0) { ms[next] = (nanos - last) / 1e6f; next = (next + 1) % ms.length; size = Math.min(size + 1, ms.length); }
        last = nanos;
        if (nanos - counted < 250000000L || size < 2) return;
        counted = nanos;
        float sum = 0; int n = 0;
        // Average over the last second, the 1% low over everything that is kept.
        for (int i = 1; i <= size && sum < 1000; i++, n++) sum += ms[(next - i + ms.length) % ms.length];
        fps = Math.round(n * 1000f / Math.max(sum, 0.001f));
        System.arraycopy(ms, 0, sorted, 0, size);
        Arrays.sort(sorted, 0, size);
        int slow = Math.max(1, size / 100); float total = 0;
        for (int i = size - slow; i < size; i++) total += sorted[i];
        low = Math.round(slow * 1000f / Math.max(total, 0.001f));
    }
    /** The game was paused or in a menu, so the time since the last frame means nothing. */
    public void skip() { last = 0; }
}
