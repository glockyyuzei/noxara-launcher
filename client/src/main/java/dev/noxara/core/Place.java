package dev.noxara.core;

/**
 * Where a HUD part sits. It is saved as a distance from the nearest corner, side or center, so it
 * stays there when the window gets another size. All numbers are in the menu's own unit.
 */
public final class Place {
    /** 0 is left or top, 0.5 the middle, 1 right or bottom. */
    public double ax, ay, dx, dy;
    public final double startAx, startAy, startDx, startDy;

    public Place(double ax, double ay, double dx, double dy) {
        this.ax = startAx = ax; this.ay = startAy = ay; this.dx = startDx = dx; this.dy = startDy = dy;
    }

    public double x(double screen, double size) { return clamp(ax * (screen - size) + dx, screen - size); }
    public double y(double screen, double size) { return clamp(ay * (screen - size) + dy, screen - size); }

    public void moveTo(double x, double y, double screenW, double screenH, double w, double h) {
        x = clamp(x, screenW - w); y = clamp(y, screenH - h);
        ax = nearest((x + w / 2) / screenW); ay = nearest((y + h / 2) / screenH);
        dx = x - ax * (screenW - w); dy = y - ay * (screenH - h);
    }

    public void reset() { ax = startAx; ay = startAy; dx = startDx; dy = startDy; }

    private static double clamp(double v, double max) { return Math.max(0, Math.min(Math.max(0, max), v)); }
    private static double nearest(double at) { return at < 1 / 3.0 ? 0 : at > 2 / 3.0 ? 1 : 0.5; }
}
