package dev.noxara.client;

import dev.noxara.client.gfx.Cloak;
import dev.noxara.client.gfx.Ui;
import dev.noxara.client.mods.Mods;
import dev.noxara.core.Online;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Collection;
import java.util.List;
import java.util.UUID;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.Style;

/**
 * Other players with Noxara: the icon next to their name and the cloak on their back.
 * The launcher gives the address of the website only when the player said yes to this.
 */
public final class Players {
    private static final String SITE = System.getProperty("noxara.site");
    public static final boolean ON = Noxara.CLIENT && SITE != null;
    private static final Component MARK = Component.literal("\ue000").withStyle(Style.EMPTY.withFont(new FontDescription.Resource(Ui.id("mark"))).withColor(0xFFFFFF).withItalic(false).withBold(false));
    private static Online online; private static int ticks;

    static void start(Path home) {
        if (!ON) return;
        try { online = new Online(SITE, pass(), home.resolve("cloaks")); } catch (IllegalArgumentException e) { Noxara.LOG.warn("Other Noxara players stay unknown: {}", e.getMessage()); }
    }
    /** The pass lies in a file that is deleted at once, because other programs can read the options that a game was started with. */
    private static String pass() {
        String file = System.getProperty("noxara.pass"); if (file == null) return null;
        try { Path p = Path.of(file); String pass = Files.readString(p, StandardCharsets.UTF_8).trim(); Files.deleteIfExists(p); return pass.isEmpty() || pass.length() > 300 ? null : pass; }
        catch (IOException | RuntimeException e) { return null; }
    }

    static void tick(Minecraft game) {
        if (online == null || ticks++ % 20 != 0) return;
        ServerData server = game.getCurrentServer(); boolean there = game.player != null && game.getConnection() != null && !game.isLocalServer() && server != null && !server.isRealm();
        Collection<UUID> all = there ? game.getConnection().getOnlinePlayerIds() : List.of();
        if (online.tick(there ? server.ip : null, there ? game.player.getUUID() : null, all, System.currentTimeMillis())) Cloak.forget();
    }

    public static Online.Worn worn(UUID player) { return online == null || !Mods.LOOK.cloaks.get() ? null : online.seen().get(player); }

    /** The name with the Noxara icon in front, when this player uses Noxara. */
    public static Component name(UUID player, Component name) {
        if (online == null || !Mods.LOOK.icons.get()) return name;
        Minecraft game = Minecraft.getInstance();
        if (!online.seen().containsKey(player) && (game.player == null || !player.equals(game.player.getUUID()))) return name;
        return Component.empty().append(MARK).append(" ").append(name);
    }
}
