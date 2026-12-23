package dev.noxara.client.mods;

import dev.noxara.client.Players;
import dev.noxara.core.Mod;
import dev.noxara.core.Setting;

/** The settings of Noxara itself. It sits in the same list as the mods, so it is saved and drawn the same way. */
public final class Look extends Mod {
    public final Setting.Toggle theme = add(new Setting.Toggle("Noxara menus", true));
    public final Setting.Toggle motion = add(new Setting.Toggle("Menu animations", true));
    public final Setting.Choice style = add(new Setting.Choice("Animation style", "Pop", "Pop", "Slide", "Fade"));
    public final Setting.Choice pace = add(new Setting.Choice("Animation speed", "Normal", "Slow", "Normal", "Fast"));
    public final Setting.Toggle moving = add(new Setting.Toggle("Moving island", true));
    public final Setting.Range menuSize = add(new Setting.Range("Menu size", 100, 70, 140, 5, "%"));
    public final Setting.Range hudSize = add(new Setting.Range("HUD size", 100, 50, 200, 5, "%"));
    /** Only shown when the launcher was allowed to look for other Noxara players. */
    public final Setting.Toggle icons = Players.ON ? add(new Setting.Toggle("Noxara icon by names", true)) : new Setting.Toggle("Noxara icon by names", true);
    public final Setting.Toggle cloaks = Players.ON ? add(new Setting.Toggle("Cloaks of other players", true)) : new Setting.Toggle("Cloaks of other players", true);
    public Look() { super("noxara", "Settings", "For every mod and menu", "settings", true); }
}
