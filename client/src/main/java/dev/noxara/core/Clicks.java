package dev.noxara.core;

/** Counts real clicks of the last second. It never clicks for the player. */
public final class Clicks {
    private final long[] times = new long[64];
    private int next;

    public void add(long now) { times[next] = now; next = (next + 1) % times.length; }
    public int count(long now) { int n = 0; for (long t : times) if (t != 0 && now - t < 1000) n++; return n; }
}
