package dev.noxara.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonPrimitive;

/** One option of a mod. The menu builds its row from this, so a new option needs no menu work. */
public abstract class Setting<T> {
    public final String id;
    public final String name;
    public final T start;
    protected T value;

    protected Setting(String name, T start) {
        this.id = name.toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9]+", "-");
        this.name = name;
        this.start = start;
        this.value = start;
    }

    public T get() { return value; }
    public void set(T next) { value = next; }
    public void reset() { value = start; }
    public abstract JsonElement save();
    /** Wrong types and numbers out of range are ignored or cut, because the file can be edited by hand. */
    public abstract void load(JsonElement json);

    public static final class Toggle extends Setting<Boolean> {
        public Toggle(String name, boolean start) { super(name, start); }
        @Override public JsonElement save() { return new JsonPrimitive(value); }
        @Override public void load(JsonElement j) { if (j.getAsJsonPrimitive().isBoolean()) value = j.getAsBoolean(); }
    }

    public static final class Range extends Setting<Double> {
        public final double min, max, step;
        public final String unit;
        public Range(String name, double start, double min, double max, double step, String unit) {
            super(name, start);
            this.min = min; this.max = max; this.step = step; this.unit = unit;
        }
        @Override public void set(Double next) {
            double v = Math.round(next / step) * step;
            value = Math.max(min, Math.min(max, Math.round(v * 1000) / 1000.0));
        }
        public float f() { return value.floatValue(); }
        public String text() { return (step >= 1 ? String.valueOf(Math.round(value)) : String.valueOf(value)) + unit; }
        @Override public JsonElement save() { return new JsonPrimitive(value); }
        @Override public void load(JsonElement j) { double v = j.getAsDouble(); if (!Double.isNaN(v) && !Double.isInfinite(v)) set(v); }
    }

    public static final class Choice extends Setting<String> {
        public final String[] options;
        public Choice(String name, String start, String... options) { super(name, start); this.options = options; }
        public boolean is(String option) { return value.equals(option); }
        @Override public JsonElement save() { return new JsonPrimitive(value); }
        @Override public void load(JsonElement j) { for (String o : options) if (o.equals(j.getAsString())) value = o; }
    }

    /** A color as 0xRRGGBB. */
    public static final class Tint extends Setting<Integer> {
        public Tint(String name, int start) { super(name, start); }
        public int solid() { return 0xFF000000 | value; }
        @Override public JsonElement save() { return new JsonPrimitive(String.format("#%06x", value)); }
        @Override public void load(JsonElement j) { String s = j.getAsString(); if (s.matches("#[0-9a-fA-F]{6}")) value = Integer.parseInt(s.substring(1), 16); }
    }

    /** A line that the player types. */
    public static final class Text extends Setting<String> {
        public final int most;
        public Text(String name, String start, int most) { super(name, start); this.most = most; }
        @Override public void set(String next) { value = next.length() > most ? next.substring(0, most) : next; }
        @Override public JsonElement save() { return new JsonPrimitive(value); }
        @Override public void load(JsonElement j) { if (j.getAsJsonPrimitive().isString()) set(j.getAsString().replaceAll("[\\p{Cntrl}\u00a7]", "")); }
    }
}
