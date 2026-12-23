package dev.noxara.client;

import dev.noxara.client.gfx.Icon;

/** Every Minecraft button has this. A button with a skin is drawn by Noxara and still does its own work. */
public interface Skinned {
    record Skin(Icon icon, String label) { }
    Skin noxara$skin();
    void noxara$skin(Skin skin);
}
