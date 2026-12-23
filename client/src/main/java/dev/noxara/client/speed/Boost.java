package dev.noxara.client.speed;

import dev.noxara.core.Mod;
import dev.noxara.core.Setting;

/** Noxara's own optimizers. They sit in one settings page, and each one can be turned off to compare. */
public final class Boost extends Mod {
    public final Setting.Toggle smartHud = add(new Setting.Toggle("Smart HUD", true));
    public final Setting.Choice hudRate = add(new Setting.Choice("HUD updates per second", "60", "30", "60", "120"));
    public final Setting.Toggle walls = add(new Setting.Toggle("Skip what is behind walls", true));
    public final Setting.Toggle idle = add(new Setting.Toggle("Save power in the background", true));
    public final Setting.Range idleFps = add(new Setting.Range("Background FPS", 30, 5, 120, 5, ""));
    public Boost() { super("speed", "Performance", "Noxara's own optimizers", "fps", true); }

    /** Explains an option in one line under its name. */
    public static String about(String id) {
        return switch (id) {
            case "smart-hud" -> "Keeps the finished HUD on the graphics card and does not build it again for every frame";
            case "hud-updates-per-second" -> "The world still runs at full speed. Only the HUD is updated this often";
            case "skip-what-is-behind-walls" -> "Mobs, items and chests that are fully hidden are not drawn. Players always are";
            case "save-power-in-the-background" -> "Fewer frames while another window is in front";
            default -> null;
        };
    }
}
