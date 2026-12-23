package dev.noxara.core;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.google.gson.JsonPrimitive;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Asks the Noxara website which players on a server use Noxara, and what they wear.
 *
 * The website gets a hash of the server address and the UUIDs in the player list. All of this happens on its own
 * thread, so a slow or missing website never holds up the game. Without a pass the answer has no cosmetics in it.
 */
public final class Online {
    /** The cloak of a player. file is null when the player uses Noxara without one. */
    public static final class Worn {
        public static final Worn NOTHING = new Worn(null, false);
        public final Path file; public final boolean glow;
        Worn(Path file, boolean glow) { this.file = file; this.glow = glow; }
    }
    private static final class Item { String hash; boolean glow; long at; }
    private static final class Stay { final String server; final UUID me; Stay(String server, UUID me) { this.server = server; this.me = me; } }

    private static final int EVERY = 60000, NEW_PLAYER = 6000, SHORTEST = 10000, ITEM_AGE = 600000, MOST = 300;
    private static final Pattern PICTURE = Pattern.compile("/api/v1/cosmetics/texture/([0-9a-f]{32})"), ID = Pattern.compile("[a-z0-9-]{1,40}");

    private final String site, pass; private final Path folder;
    private final Map<String, Item> items = new HashMap<String, Item>(); // only used on the worker
    private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> { Thread t = new Thread(r, "Noxara online"); t.setDaemon(true); return t; });
    private final Set<UUID> known = new HashSet<UUID>();
    private volatile Map<UUID, Worn> seen = Collections.emptyMap();
    private volatile Stay stay; private volatile boolean busy; private volatile long next; private long last; private int fails;

    /** pass may be null. Throws when the address is not https, except for a website on this PC. */
    public Online(String site, String pass, Path folder) {
        if (!site.matches("https://[a-z0-9.-]+") && !site.matches("http://(localhost|127\\.0\\.0\\.1)(:\\d{1,5})?")) throw new IllegalArgumentException("wrong website address");
        this.site = site; this.pass = pass; this.folder = folder;
        worker.execute(this::clean);
    }

    /** Everyone on this server who uses Noxara. */
    public Map<UUID, Worn> seen() { return seen; }

    /** Called about once a second by the game. server is null when the player is not on one. Returns true when the server changed. */
    public boolean tick(String server, UUID me, Collection<UUID> players, long now) {
        String at = server == null ? null : address(server);
        Stay s = stay;
        if (s == null ? at == null : s.server.equals(at) && s.me.equals(me)) {
            if (s == null) return false;
            // Someone new came in. Their game needs a moment to say hello first.
            boolean fresh = false; for (UUID p : players) fresh |= known.add(p);
            if (fresh) next = Math.min(next, Math.max(now + NEW_PLAYER, last + SHORTEST));
            if (busy || now < next) return false;
            busy = true; last = now; next = now + EVERY;
            final List<UUID> all = new ArrayList<UUID>(players); known.retainAll(new HashSet<UUID>(all)); final Stay here = s;
            worker.execute(() -> ask(here, all));
            return false;
        }
        if (s != null) { final Stay old = s; worker.execute(() -> goodbye(old)); }
        seen = Collections.emptyMap(); known.clear(); known.addAll(players); next = now + 1500;
        stay = at == null ? null : new Stay(at, me);
        return true;
    }

    /** play.example.net, Play.Example.net:25565 and play.example.net. are the same server. */
    static String address(String server) {
        String s = server.trim().toLowerCase(Locale.ROOT);
        if (s.endsWith(":25565")) s = s.substring(0, s.length() - 6);
        while (s.endsWith(".")) s = s.substring(0, s.length() - 1);
        return s;
    }

    private JsonObject body(Stay s) throws IOException {
        JsonObject o = new JsonObject();
        try {
            StringBuilder hex = new StringBuilder();
            for (byte b : MessageDigest.getInstance("SHA-256").digest(s.server.getBytes(StandardCharsets.UTF_8))) hex.append(String.format("%02x", b));
            o.addProperty("server", hex.toString());
        } catch (java.security.NoSuchAlgorithmException e) { throw new IOException(e); }
        o.addProperty("uuid", s.me.toString()); if (pass != null) o.addProperty("pass", pass);
        return o;
    }

    private void ask(Stay s, List<UUID> players) {
        try {
            JsonObject o = body(s); JsonArray list = new JsonArray();
            for (UUID p : players) if (list.size() < MOST && !p.equals(s.me)) list.add(new JsonPrimitive(p.toString()));
            o.add("players", list);
            JsonObject answer = json(send("POST", "/api/v1/presence", o, 200000));
            Map<UUID, List<String>> wears = new HashMap<UUID, List<String>>(); Set<String> ids = new HashSet<String>();
            for (JsonElement e : answer.getAsJsonArray("players")) {
                JsonObject p = e.getAsJsonObject(); List<String> worn = new ArrayList<String>();
                if (p.has("wears")) for (JsonElement w : p.getAsJsonArray("wears")) if (ID.matcher(w.getAsString()).matches()) worn.add(w.getAsString());
                wears.put(uuid(p.get("uuid").getAsString()), worn); ids.addAll(worn);
            }
            learn(ids);
            Map<UUID, Worn> all = new HashMap<UUID, Worn>();
            for (Map.Entry<UUID, List<String>> e : wears.entrySet()) {
                Worn worn = Worn.NOTHING;
                for (String id : e.getValue()) { Item i = items.get(id); Path f = i == null || i.hash == null ? null : picture(i.hash); if (f != null) worn = new Worn(f, i.glow); }
                all.put(e.getKey(), worn);
            }
            if (stay == s) seen = Collections.unmodifiableMap(all);
            fails = 0;
        } catch (IOException | RuntimeException e) {
            // No website, no icons. Try again later, and less and less often.
            fails = Math.min(fails + 1, 4); next = Math.max(next, System.currentTimeMillis() + ((long) EVERY << fails - 1));
        } finally { busy = false; }
    }
    private void goodbye(Stay s) { try { send("DELETE", "/api/v1/presence", body(s), 10000); } catch (IOException ignored) { /* the website forgets the player by itself after a while */ } }

    /** Looks up cosmetics that were not seen before, or a while ago. */
    private void learn(Set<String> ids) throws IOException {
        long now = System.currentTimeMillis(); List<String> need = new ArrayList<String>();
        for (String id : ids) { Item i = items.get(id); if ((i == null || now - i.at > ITEM_AGE) && need.size() < 50) need.add(id); }
        if (need.isEmpty()) return;
        JsonObject answer = json(send("GET", "/api/v1/cosmetics?ids=" + String.join(",", need), null, 500000));
        for (String id : need) { Item i = new Item(); i.at = now; items.put(id, i); }
        for (JsonElement e : answer.getAsJsonArray("items")) {
            JsonObject o = e.getAsJsonObject(); Item i = items.get(o.get("id").getAsString());
            Matcher m = PICTURE.matcher(o.has("texture") && o.get("texture").isJsonPrimitive() ? o.get("texture").getAsString() : "");
            if (i != null && "Cloak".equals(o.get("slot").getAsString()) && m.matches()) { i.hash = m.group(1); i.glow = o.has("glow") && o.get("glow").getAsBoolean(); }
        }
    }

    /** The picture as a file. The launcher uses the same folder and names. null when it could not be loaded. */
    private Path picture(String hash) {
        Path file = folder.resolve(hash + ".png");
        try {
            if (Files.exists(file)) return file;
            byte[] data = send("GET", "/api/v1/cosmetics/texture/" + hash, null, 2500000);
            if (!cloak(data)) return null;
            Files.createDirectories(folder); Path half = folder.resolve(hash + "." + System.nanoTime() + ".new");
            Files.write(half, data); Files.move(half, file, StandardCopyOption.REPLACE_EXISTING);
            return file;
        } catch (IOException e) { return null; }
    }
    /** Reads the size from the start of a PNG, so a small file cannot unpack into a huge picture. */
    public static boolean cloak(byte[] d) {
        if (d.length < 33 || (d[0] & 255) != 0x89 || d[1] != 'P' || d[2] != 'N' || d[3] != 'G' || d[12] != 'I' || d[13] != 'H') return false;
        int w = (d[16] & 255) << 24 | (d[17] & 255) << 16 | (d[18] & 255) << 8 | d[19] & 255, h = (d[20] & 255) << 24 | (d[21] & 255) << 16 | (d[22] & 255) << 8 | d[23] & 255;
        return w >= 64 && w <= 2048 && w % 64 == 0 && w == h * 2;
    }
    /** Pictures that nobody wore for two months are deleted. */
    private void clean() {
        try (java.nio.file.DirectoryStream<Path> all = Files.newDirectoryStream(folder, "*.{png,new}")) {
            for (Path f : all) if (System.currentTimeMillis() - Files.getLastModifiedTime(f).toMillis() > 60L * 24 * 3600 * 1000) Files.deleteIfExists(f);
        } catch (IOException ignored) { /* no folder yet */ }
    }

    private static UUID uuid(String s) { String p = s.replace("-", ""); if (!p.matches("[0-9a-f]{32}")) throw new IllegalArgumentException("not a uuid"); return new UUID(Long.parseUnsignedLong(p.substring(0, 16), 16), Long.parseUnsignedLong(p.substring(16), 16)); }
    private static JsonObject json(byte[] data) { return new JsonParser().parse(new String(data, StandardCharsets.UTF_8)).getAsJsonObject(); }

    private byte[] send(String method, String path, JsonObject body, int most) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(site + path).openConnection();
        try {
            c.setRequestMethod(method); c.setConnectTimeout(6000); c.setReadTimeout(12000); c.setInstanceFollowRedirects(false); c.setUseCaches(false);
            c.setRequestProperty("User-Agent", "NoxaraClient"); c.setRequestProperty("Accept", "application/json, image/png");
            if (body != null) { c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json"); c.getOutputStream().write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            if (c.getResponseCode() != 200) throw new IOException("answer " + c.getResponseCode());
            try (InputStream in = c.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] part = new byte[8192]; int n;
                while ((n = in.read(part)) > 0) { if (out.size() + n > most) throw new IOException("too big"); out.write(part, 0, n); }
                return out.toByteArray();
            }
        } finally { c.disconnect(); }
    }
}
