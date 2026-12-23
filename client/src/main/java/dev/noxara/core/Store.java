package dev.noxara.core;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Collection;
import java.util.Map;

/** Reads and writes the settings file. */
public final class Store {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final int MAX_BYTES = 1000000;
    private final Path file;

    public Store(Path file) { this.file = file; }

    /** A mod whose HUD part can be moved. */
    public interface Placed { Place place(); }

    /** Returns false when the file was damaged. It is kept next to the new one, so nothing is lost. */
    public boolean load(Collection<? extends Mod> mods) {
        if (!Files.exists(file)) return true;
        try {
            if (Files.size(file) > MAX_BYTES) throw new IOException("too big");
            JsonObject all = new JsonParser().parse(new String(Files.readAllBytes(file), StandardCharsets.UTF_8)).getAsJsonObject().getAsJsonObject("mods");
            for (Mod mod : mods) if (all.has(mod.id)) read(mod, all.getAsJsonObject(mod.id));
            return true;
        } catch (IOException e) {
            return false;
        } catch (RuntimeException e) {
            try { Files.move(file, file.resolveSibling(file.getFileName() + ".damaged"), StandardCopyOption.REPLACE_EXISTING); } catch (IOException ignored) { }
            return false;
        }
    }

    private static void read(Mod mod, JsonObject json) {
        if (json.has("on") && json.get("on").getAsJsonPrimitive().isBoolean()) mod.turn(json.get("on").getAsBoolean());
        JsonObject options = json.has("options") ? json.getAsJsonObject("options") : new JsonObject();
        for (Map.Entry<String, JsonElement> e : options.entrySet()) for (Setting<?> s : mod.settings) {
            if (s.id.equals(e.getKey())) try { s.load(e.getValue()); } catch (RuntimeException ignored) { /* one bad value keeps its default */ }
        }
        if (mod instanceof Placed && json.has("place")) {
            JsonArray p = json.getAsJsonArray("place");
            Place at = ((Placed) mod).place();
            double[] v = new double[4];
            for (int i = 0; i < 4; i++) { v[i] = p.get(i).getAsDouble(); if (!(Math.abs(v[i]) < 20000)) return; }
            at.ax = side(v[0]); at.ay = side(v[1]); at.dx = v[2]; at.dy = v[3];
        }
    }

    private static double side(double v) { return v < 0.25 ? 0 : v > 0.75 ? 1 : 0.5; }

    /** Writes to a second file first and then swaps, so a power cut cannot leave half a file. */
    public void save(Collection<? extends Mod> mods) throws IOException {
        JsonObject all = new JsonObject();
        for (Mod mod : mods) {
            JsonObject json = new JsonObject(), options = new JsonObject();
            json.addProperty("on", mod.wanted());
            for (Setting<?> s : mod.settings) options.add(s.id, s.save());
            json.add("options", options);
            if (mod instanceof Placed) {
                Place p = ((Placed) mod).place();
                JsonArray at = new JsonArray();
                for (double v : new double[] {p.ax, p.ay, Math.round(p.dx * 10) / 10.0, Math.round(p.dy * 10) / 10.0}) at.add(new com.google.gson.JsonPrimitive(v));
                json.add("place", at);
            }
            all.add(mod.id, json);
        }
        JsonObject root = new JsonObject();
        root.addProperty("version", 1);
        root.add("mods", all);
        Files.createDirectories(file.getParent());
        Path next = file.resolveSibling(file.getFileName() + ".new");
        Files.write(next, GSON.toJson(root).getBytes(StandardCharsets.UTF_8));
        try { Files.move(next, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE); }
        catch (AtomicMoveNotSupportedException e) { Files.move(next, file, StandardCopyOption.REPLACE_EXISTING); }
    }
}
