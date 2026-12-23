package dev.noxara.core;

import java.util.ArrayList;
import java.util.List;

/** One mod in the menu. A mod that is off does no work at all. */
public class Mod {
    public final String id, name, about, icon;
    public final boolean startOn;
    /** The tab in the menu. */
    public String group = "HUD";
    /** Some servers don't allow it. The menu says so. */
    public boolean limited;
    public final List<Setting<?>> settings = new ArrayList<Setting<?>>();
    private boolean on;
    /** Set when the mod threw an error. It stays off until the game starts again. */
    public boolean broken;

    public Mod(String id, String name, String about, String icon, boolean startOn) {
        this.id = id; this.name = name; this.about = about; this.icon = icon;
        this.startOn = startOn; this.on = startOn;
    }

    @SuppressWarnings("unchecked") public <M extends Mod> M in(String name) { group = name; return (M) this; }
    @SuppressWarnings("unchecked") public <M extends Mod> M limited() { limited = true; return (M) this; }
    protected <S extends Setting<?>> S add(S setting) { settings.add(setting); return setting; }
    public boolean on() { return on && !broken; }
    public boolean wanted() { return on; }
    public void turn(boolean next) { on = next; if (next) broken = false; }
    public void reset() { for (Setting<?> s : settings) s.reset(); }
}
