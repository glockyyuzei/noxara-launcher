package dev.noxara.client.screen;

import dev.noxara.client.Keybinds;
import dev.noxara.client.Noxara;
import dev.noxara.client.gfx.Icon;
import dev.noxara.client.gfx.Ui;
import dev.noxara.client.mods.HudMod;
import dev.noxara.client.mods.Mods;
import dev.noxara.client.mods.Waypoints;
import dev.noxara.client.speed.Boost;
import dev.noxara.client.speed.SpeedTest;
import dev.noxara.core.Mod;
import dev.noxara.core.Setting;
import java.util.List;
import java.util.Locale;
import java.util.function.Consumer;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;

/** The mod menu: all mods, and the options of one mod. */
public final class MenuScreen extends Page {
    private static final int[] SWATCH = {0xF2F3F5, 0xA9ADB5, 0x16181C, 0xFF6B6B, 0xFFC857, 0x7BE0A0, 0x7CB8FF, 0xC79BFF};
    private Mod open; private String find = ""; private boolean typing;
    private float scroll, scrollTo; private int most;

    public MenuScreen(Screen parent) { super(parent, "noxara.mods"); }
    MenuScreen(Screen parent, Mod open) { this(parent); this.open = open; }
    public MenuScreen(Screen parent, String page) { this(parent); if (page.equals("Performance")) { open = Mods.BOOST; scrollTo = 1e6f; } }

    /** What is being typed right now: a text option or the name of a waypoint. */
    private record Edit(String id, String text, int most, Consumer<String> done) { }
    private Edit edit; private String group = "All"; private long turned;

    /** Letters only arrive while Minecraft is told that something is being typed. In the list you can type at once to search. */
    private boolean listening;
    private void listen(boolean want) { if (want == listening) return; listening = want; if (want) minecraft.textInputManager().startTextInput(this); else minecraft.textInputManager().stopTextInput(this); }
    @Override public void removed() { listen(false); super.removed(); }

    @Override protected void draw() {
        listen(edit != null || open == null);
        float t = Motion.at(since, 0, fresh ? 0.24 : 0.14); ui.fill(0, 0, ui.w, ui.h, Ui.alpha(0x8C07080A, fresh ? Motion.soft(t) : 1));
        int w = Math.min(ui.px(820), ui.w - ui.px(28)), h = Math.min(ui.px(520), ui.h - ui.px(28)), x = (ui.w - w) / 2, y = (ui.h - h) / 2;
        Motion.start(ui.g, t, ui.w / 2f, ui.h / 2f, ui.px(1)); try { panel(x, y, w, h); } finally { Motion.end(ui.g); }
    }
    private void panel(int x, int y, int w, int h) {
        ui.round(x - ui.px(1), y + ui.px(3), w + ui.px(2), h + ui.px(4), ui.px(13), 0x40000000);
        ui.box(x, y, w, h, ui.px(12), Ui.PANEL, 0x26FFFFFF);
        scroll += (scrollTo - scroll) * follow(20);
        int head = ui.px(54), mid = y + head / 2, b = ui.px(32), pad = ui.px(12), gap = ui.px(6), right = x + w - pad - b;
        icon("Close", Icon.QUIT, right, mid - b / 2, b, this::onClose); right -= gap;
        if (Noxara.CLIENT) {
            if (open != Mods.LOOK) { right -= b; icon("Settings", Icon.SETTINGS, right, mid - b / 2, b, () -> show(Mods.LOOK)); right -= gap; }
            if (open != Mods.BOOST) { int pw = ui.width("Performance", 13, false) + ui.px(26); right -= pw; button("Performance", "Performance", right, mid - b / 2, pw, b, false, () -> show(Mods.BOOST)); right -= gap; }
            int ew = ui.width("Edit HUD", 13, false) + ui.px(26); right -= ew; button("Edit HUD", "Edit HUD", right, mid - b / 2, ew, b, false, () -> minecraft.gui.setScreen(new HudScreen(this))); right -= gap;
        }
        if (open == null) { int title = ui.text("Mods", x + ui.px(18), mid, 16, true, Ui.INK), sw = Math.min(ui.px(230), right - x - title - ui.px(34)); search(right - sw, mid - b / 2, sw, b); }
        else if (!Noxara.CLIENT) ui.text("Menu settings", x + ui.px(18), mid, 16, true, Ui.INK);
        else { float l = spot("All mods", x + pad, mid - b / 2, ui.px(100), b, () -> show(null)); if (l > 0.02f) ui.round(x + pad, mid - b / 2, ui.px(100), b, ui.px(7), Ui.alpha(0x20FFFFFF, l)); ui.icon(Icon.BACK, x + pad + ui.px(14), mid, 16, Ui.INK); ui.text("All mods", x + pad + ui.px(28), mid, 13, false, Ui.INK); }
        ui.fill(x + 1, y + head, w - 2, Math.max(1, Math.round(ui.s)), 0x18FFFFFF); int top = y + head + 1;
        if (open == null) { int tabs = ui.px(42); tabs(x + pad, top, tabs); top += tabs; }
        // Turning a page: the content comes in from the side it belongs to.
        float in = Motion.soft(Motion.at(turned, 0, 0.16)), before = Ui.fade; if (in < 1) { ui.g.pose().pushMatrix(); ui.g.pose().translate((open == null ? -1 : 1) * ui.px(14) * (1 - in), 0); Ui.fade = before * in; }
        if (open == null) list(x, top, w, y + h - top); else options(x, top, w, y + h - top);
        if (in < 1) { ui.g.pose().popMatrix(); Ui.fade = before; }
    }
    private void show(Mod mod) { open = mod; scroll = scrollTo = 0; typing = false; edit = null; turned = System.nanoTime(); }

    private void tabs(int x, int y, int h) {
        for (String name : Mods.GROUPS) {
            int w = ui.width(name, 13, false) + ui.px(24), hh = ui.px(28), top = y + (h - hh) / 2 + ui.px(2); float l = spot("tab:" + name, x, top, w, hh, () -> { group = name; find = ""; typing = false; scroll = scrollTo = 0; turned = System.nanoTime(); }), t = ease("tab" + name, group.equals(name) && find.isBlank() ? 1 : 0);
            ui.round(x, top, w, hh, ui.px(7), Ui.mix(Ui.alpha(0x18FFFFFF, l), 0xFFE4E6EA, t)); ui.center(name, x + w / 2, top + hh / 2, 13, false, Ui.mix(Ui.mix(Ui.SOFT, -1, l), Ui.DARK, t)); x += w + ui.px(4);
        }
    }

    private void search(int x, int y, int w, int h) {
        float l = spot("Search", x, y, w, h, () -> typing = true);
        ui.box(x, y, w, h, ui.px(7), 0xFF16181B, typing ? 0xD0FFFFFF : Ui.mix(Ui.LINE, 0x50FFFFFF, l)); ui.icon(Icon.SEARCH, x + ui.px(16), y + h / 2, 15, Ui.SOFT);
        int at = x + ui.px(30); String shown = ui.cut(find, 13, false, w - ui.px(40));
        if (find.isEmpty() && !typing) ui.text("Search mods and options", at, y + h / 2, 13, false, 0xFF90949C); else at += ui.text(shown, at, y + h / 2, 13, false, Ui.INK);
        if (typing && System.currentTimeMillis() / 500 % 2 == 0) ui.fill(at + 1, y + ui.px(9), Math.max(1, ui.px(1)), h - ui.px(18), -1);
    }
    /** Searching also looks inside the options, so typing an option finds its mod. */
    private boolean matches(Mod m) {
        String f = find.trim().toLowerCase(Locale.ROOT); if (f.isEmpty()) return group.equals("All") || (group.equals("On") ? m.wanted() : m.group.equals(group));
        if ((m.name + " " + m.about).toLowerCase(Locale.ROOT).contains(f)) return true;
        for (Setting<?> s : m.settings) if (s.name.toLowerCase(Locale.ROOT).contains(f)) return true;
        return false;
    }

    private void list(int x, int y, int w, int h) {
        List<Mod> shown = Mods.LIST.stream().filter(this::matches).toList();
        int pad = ui.px(12), gap = ui.px(8), columns = w > ui.px(560) ? 3 : w > ui.px(360) ? 2 : 1, cw = (w - pad * 2 - gap * (columns - 1)) / columns, ch = ui.px(118);
        if (shown.isEmpty()) { ui.center(find.isBlank() ? "No mod is on" : "Nothing found for “" + find + "”", x + w / 2, y + h / 2, 14, false, Ui.SOFT); return; }
        most = Math.max(0, (shown.size() + columns - 1) / columns * (ch + gap) - gap + pad * 2 - h); scrollTo = Math.max(0, Math.min(most, scrollTo));
        clip(x, y, w, h);
        for (int i = 0; i < shown.size(); i++) card(shown.get(i), x + pad + i % columns * (cw + gap), y + pad + i / columns * (ch + gap) - Math.round(scroll), cw, ch);
        unclip(); bar(x + w, y, h);
    }
    private void card(Mod m, int x, int y, int w, int h) {
        float l = spot("card:" + m.name, x, y, w, h, () -> show(m)), t = ease("on" + m.id, m.on() ? 1 : 0); int pad = ui.px(13);
        ui.box(x, y, w, h, ui.px(9), Ui.mix(Ui.mix(0x08FFFFFF, 0x14FFFFFF, t), 0x22FFFFFF, l), Ui.mix(0x18FFFFFF, 0x50FFFFFF, t));
        ui.icon(Icon.of(m.icon), x + pad + ui.px(10), y + ui.px(24), 20, Ui.mix(0xFF9A9EA6, -1, t));
        ui.text(m.name, x + pad + ui.px(30), y + ui.px(24), 14, true, Ui.INK);
        String about = m.broken ? "Had an error. Turn it on to try again" : m.about; wrap(about, x + pad, y + ui.px(48), w - pad * 2, m.broken ? 0xFFFFB4A8 : Ui.SOFT);
        ui.text("Options", x + pad, y + h - ui.px(20), 13, false, Ui.mix(0xFF90949C, -1, l));
        toggle("switch:" + m.name, m.on(), x + w - pad - ui.px(36), y + h - ui.px(20), () -> { m.turn(!m.on()); Noxara.save(); });
    }
    private int wrap(String text, int x, int y, int w, int color) {
        StringBuilder line = new StringBuilder();
        for (String word : text.split(" ")) { if (line.length() > 0 && ui.width(line + " " + word, 13, false) > w) { ui.text(line.toString(), x, y, 13, false, color); y += ui.px(17); line.setLength(0); } if (line.length() > 0) line.append(' '); line.append(word); }
        ui.text(line.toString(), x, y, 13, false, color); return y + ui.px(17);
    }

    private void options(int x, int y, int w, int h) {
        Mod m = open; boolean own = m == Mods.LOOK || m == Mods.BOOST; int side = own ? 0 : Math.min(ui.px(250), w * 2 / 5), pad = ui.px(14);
        if (!own) {
            int bx = x + pad, bw = side - pad * 2, by = y + pad, bh = ui.px(140);
            ui.g.fillGradient(bx, by, bx + bw, by + bh * 46 / 100, Ui.alpha(0xFF59616C, Ui.fade), Ui.alpha(0xFF7B828B, Ui.fade)); ui.g.fillGradient(bx, by + bh * 46 / 100, bx + bw, by + bh, Ui.alpha(0xFF4E5A49, Ui.fade), Ui.alpha(0xFF333C31, Ui.fade)); ui.ring(bx, by, bw, bh, 1, 0x30FFFFFF);
            clip(bx, by, bw, bh); preview(m, bx + bw / 2, by + bh / 2); unclip();
            int ny = by + bh + ui.px(24); ui.text(m.name, bx, ny, 16, true, Ui.INK); toggle("switch:" + m.name, m.on(), bx + bw - ui.px(36), ny, () -> { m.turn(!m.on()); Noxara.save(); });
            int after = wrap(m.about, bx, ny + ui.px(24), bw, Ui.SOFT) + ui.px(4), high = ui.px(32);
            if (m.limited) after = wrap("Some servers don't allow this. Look at their rules first.", bx, after, bw, 0xFFFFD27A) + ui.px(4);
            KeyMapping[] keys = Keybinds.of(m);
            if (keys.length > 0) {
                StringBuilder k = new StringBuilder(); int missing = 0; for (KeyMapping key : keys) if (key.isUnbound()) missing++; else k.append(k.isEmpty() ? "" : ", ").append(key.getTranslatedKeyMessage().getString());
                String text = k.isEmpty() ? "No key set yet." : (keys.length - missing == 1 ? "Key: " : "Keys: ") + k + "."; after = wrap(text + (missing > 0 ? " Set one in Options, Controls." : " Change it in Options, Controls."), bx, after, bw, Ui.SOFT) + ui.px(4);
            }
            if (m instanceof HudMod hud) { button("Move it", "Move it", bx, after, bw, high, false, () -> minecraft.gui.setScreen(new HudScreen(this, hud))); after += high + ui.px(6); button("Use this look on all", "Use this look on all", bx, after, bw, high, false, () -> everywhere(hud)); after += high + ui.px(6); }
            button("Reset", "Reset", bx, after, bw, high, false, () -> { reset(m); if (m instanceof HudMod hud) hud.place().reset(); Noxara.save(); });
            ui.fill(x + side, y, Math.max(1, Math.round(ui.s)), h - 1, 0x18FFFFFF);
        }
        int left = x + side + pad, wide = w - side - pad * 2 - ui.px(4), row = ui.px(40), at = y + ui.px(8) - Math.round(scroll), start = at;
        clip(x + side, y, w - side, h);
        for (Setting<?> s : m.settings) {
            if (hidden(s)) continue; String about = m == Mods.BOOST ? Boost.about(s.id) : null; int high = about == null ? row : ui.px(58);
            if (at + high > y - row && at < y + h) setting(s, left, at, wide, high, about); at += high;
        }
        if (m == Mods.BOOST) at = speed(left, at + ui.px(14), wide);
        if (m == Mods.WAYPOINTS) at = points(left, at + ui.px(14), wide, row);
        if (own) { button("Reset", "Reset", left, at + ui.px(10), ui.px(90), ui.px(32), false, () -> { reset(m); Noxara.save(); }); at += ui.px(46); }
        unclip(); most = Math.max(0, at - start + ui.px(16) - h); scrollTo = Math.max(0, Math.min(most, scrollTo)); bar(x + w, y, h);
    }
    /** The list of waypoints is one long text in the file. It has its own list in the menu. */
    private static boolean hidden(Setting<?> s) { return s instanceof Setting.Text t && t.most > 1000 || !Noxara.CLIENT && (s == Mods.LOOK.hudSize || s == Mods.LOOK.theme); }
    private static void reset(Mod m) { for (Setting<?> s : m.settings) if (!hidden(s)) s.reset(); }

    private int speed(int x, int y, int w) {
        ui.text("Speed test", x, y + ui.px(10), 15, true, Ui.INK); y = wrap("Runs your world for about half a minute with these options on and off. Stand still and look at something normal.", x, y + ui.px(32), w - ui.px(130), Ui.SOFT);
        boolean world = minecraft.player != null; int bw = ui.px(110), bh = ui.px(32); if (world) button("Start the speed test", "Start test", x + w - bw, y - ui.px(42), bw, bh, true, SpeedTest::start); else ui.right("Open a world first", x + w, y - ui.px(26), 13, false, Ui.SOFT);
        List<SpeedTest.Result> all = SpeedTest.last; y += ui.px(8); if (!SpeedTest.note.isEmpty()) { ui.text(SpeedTest.note, x, y + ui.px(6), 13, false, Ui.SOFT); y += ui.px(26); }
        int best = 1; for (SpeedTest.Result r : all) best = Math.max(best, r.fps());
        for (SpeedTest.Result r : all) {
            int mid = y + ui.px(16), bx = x + ui.px(140), space = w - ui.px(140) - ui.px(170), hh = ui.px(8); ui.text(r.name(), x, mid, 13, false, Ui.INK);
            ui.round(bx, mid - hh / 2, space, hh, hh / 2, 0xFF24272C); ui.round(bx, mid - hh / 2, Math.max(hh, space * r.fps() / best), hh, hh / 2, 0xFFE4E6EA); ui.right(r.fps() + " FPS", x + w - ui.px(80), mid, 13, true, Ui.INK); ui.right("1% " + r.low(), x + w, mid, 13, false, Ui.SOFT); y += ui.px(32);
        }
        return y;
    }

    private int points(int x, int y, int w, int row) {
        ui.text("Places in this world", x, y + ui.px(10), 15, true, Ui.INK); int bw = ui.px(96), bh = ui.px(30); boolean world = minecraft.player != null;
        if (world) button("Save this place", "Save here", x + w - bw, y - ui.px(5), bw, bh, false, () -> Mods.WAYPOINTS.add(minecraft)); y += ui.px(34);
        List<Waypoints.Point> all = Mods.WAYPOINTS.world(); if (all.isEmpty()) { ui.text(world ? "Nothing saved yet" : "Open a world to see its places", x, y + row / 2, 13, false, Ui.SOFT); return y + row; }
        for (int i = 0; i < all.size(); i++) {
            Waypoints.Point p = all.get(i); int mid = y + row / 2, d = ui.px(18), b = ui.px(28), right = x + w; String id = "point" + i;
            float c = spot("Color of " + p.name(), x, mid - d / 2, d, d, () -> Mods.WAYPOINTS.change(p, Mods.WAYPOINTS.paint(p))); ui.box(x, mid - d / 2, d, d, ui.px(5), 0xFF000000 | p.color(), Ui.mix(0x30FFFFFF, -1, c));
            icon("Delete " + p.name(), Icon.TRASH, right - b, mid - b / 2, b, () -> Mods.WAYPOINTS.remove(p)); toggle("point:" + p.name() + i, p.on(), right - b - ui.px(48), mid, () -> Mods.WAYPOINTS.change(p, Mods.WAYPOINTS.flip(p)));
            String place = p.x() + " " + p.y() + " " + p.z() + (p.dimension().endsWith("overworld") ? "" : p.dimension().endsWith("the_nether") ? " Nether" : p.dimension().endsWith("the_end") ? " End" : ""); int pw = ui.width(place, 13, false); ui.right(place, right - b - ui.px(62), mid, 13, false, Ui.SOFT);
            field(id, "Name of " + p.name(), p.name(), "Name", 32, x + d + ui.px(8), mid, w - d - b - pw - ui.px(90), name -> { List<Waypoints.Point> now = Mods.WAYPOINTS.world(); int k = Integer.parseInt(id.substring(5)); if (k < now.size() && !name.isBlank()) Mods.WAYPOINTS.change(now.get(k), Mods.WAYPOINTS.rename(now.get(k), name)); });
            ui.fill(x, y + row - 1, w, 1, 0x10FFFFFF); y += row;
        }
        return y;
    }
    /** One line to type in. Every letter is used at once. */
    private void field(String id, String label, String text, String empty, int length, int x, int mid, int w, Consumer<String> done) {
        boolean on = edit != null && edit.id.equals(id); int h = ui.px(28), y = mid - h / 2; float l = spot("text:" + label, x, y, w, h, () -> edit = new Edit(id, text, length, done));
        ui.box(x, y, w, h, ui.px(7), 0xFF16181B, on ? 0xD0FFFFFF : Ui.mix(Ui.LINE, 0x50FFFFFF, l)); String shown = on ? edit.text : text; while (on && !shown.isEmpty() && ui.width(shown, 13, false) > w - ui.px(20)) shown = shown.substring(shown.offsetByCodePoints(0, 1));
        int at = x + ui.px(9); if (shown.isEmpty() && !on) ui.text(empty, at, mid, 13, false, 0xFF7C8088); else at += ui.text(on ? shown : ui.cut(shown, 13, false, w - ui.px(18)), at, mid, 13, false, Ui.INK);
        if (on && System.currentTimeMillis() / 500 % 2 == 0) ui.fill(at + 1, y + ui.px(7), Math.max(1, ui.px(1)), h - ui.px(14), -1);
    }
    private void write(String next) { if (next.length() > edit.most) return; edit = new Edit(edit.id, next, edit.most, edit.done); edit.done.accept(next); }
    @Override protected void click() { edit = null; super.click(); }

    private void preview(Mod m, int cx, int cy) {
        if (m instanceof HudMod hud) Mods.guard(m, () -> { hud.refresh(minecraft, true); ui.end(); hud.drawAt(ui.g, cx, cy); ui.begin(); });
        else if (m == Mods.CROSSHAIR) Mods.CROSSHAIR.paint(ui, cx, cy);
        else ui.icon(Icon.of(m.icon), cx, cy, 44, 0xD0FFFFFF);
    }
    private void everywhere(HudMod from) {
        for (HudMod to : Mods.HUD) for (Setting<?> a : from.settings) for (Setting<?> b : to.settings)
            if (a != b && a.id.equals(b.id) && List.of("background", "background-strength", "text-color", "text-shadow").contains(a.id)) b.load(a.save());
        Noxara.save();
    }

    private void setting(Setting<?> s, int x, int y, int w, int h, String about) {
        int mid = y + h / 2, right = x + w; if (about == null) ui.text(s.name, x, mid, 13, false, Ui.INK); else { ui.text(s.name, x, mid - ui.px(9), 13, false, Ui.INK); ui.text(about, x, mid + ui.px(10), 12, false, Ui.SOFT); } ui.fill(x, y + h - 1, w, 1, 0x10FFFFFF);
        switch (s) {
            case Setting.Toggle t -> toggle("option:" + s.name, t.get(), right - ui.px(36), mid, () -> { t.set(!t.get()); changed(s); });
            case Setting.Choice c -> {
                int total = ui.px(6); int[] each = new int[c.options.length]; for (int i = 0; i < each.length; i++) total += each[i] = ui.width(c.options[i], 13, false) + ui.px(20);
                int bx = right - total, bh = ui.px(30), by = mid - bh / 2; ui.box(bx, by, total, bh, ui.px(7), 0xFF16181B, Ui.LINE); bx += ui.px(3);
                for (int i = 0; i < each.length; i++) { String o = c.options[i]; float l = spot(s.name + ":" + o, bx, by + ui.px(3), each[i], bh - ui.px(6), () -> { c.set(o); changed(s); }), t = ease(s.id + o + open.id, c.is(o) ? 1 : 0); ui.round(bx, by + ui.px(3), each[i], bh - ui.px(6), ui.px(5), Ui.mix(Ui.alpha(0x18FFFFFF, l), 0x34FFFFFF, t)); ui.center(o, bx + each[i] / 2, mid, 13, false, Ui.mix(Ui.SOFT, -1, Math.max(l, t))); bx += each[i]; }
            }
            case Setting.Range r -> {
                int tw = Math.min(ui.px(150), w / 3), vx = right - ui.px(56), sx = vx - ui.px(10) - tw, th = Math.max(2, ui.px(4)), d = ui.px(14); double p = (r.get() - r.min) / (r.max - r.min); int at = sx + (int) Math.round(p * tw);
                float l = spot("slider:" + s.name, sx - d / 2, mid - ui.px(13), tw + d, ui.px(26), null, (px, py) -> { double before = r.get(); r.set(r.min + (px - sx) / (double) tw * (r.max - r.min)); if (before != r.get()) changed(s); });
                ui.round(sx, mid - th / 2, tw, th, th / 2, 0xFF3A3D44); ui.round(sx, mid - th / 2, Math.max(th, at - sx), th, th / 2, 0xFFF2F3F5); int big = d + Math.round(ui.px(3) * l); ui.round(at - big / 2, mid - big / 2, big, big, big / 2, -1); ui.right(r.text(), right, mid, 13, false, Ui.INK);
            }
            case Setting.Tint t -> {
                int d = ui.px(20), gap = ui.px(5), sx = right - SWATCH.length * (d + gap) + gap;
                for (int c : SWATCH) { float l = spot("color:" + s.name + c, sx - gap / 2, mid - d / 2 - ui.px(3), d + gap, d + ui.px(6), () -> { t.set(c); changed(s); }); boolean on = t.get() == c; if (on) ui.ring(sx - ui.px(2), mid - d / 2 - ui.px(2), d + ui.px(4), d + ui.px(4), ui.px(7), Math.max(1, ui.px(1.5)), -1); ui.box(sx, mid - d / 2, d, d, ui.px(5), 0xFF000000 | c, Ui.mix(0x30FFFFFF, 0xB0FFFFFF, l)); sx += d + gap; }
            }
            case Setting.Text t -> { int fw = w - Math.max(ui.px(110), ui.width(s.name, 13, false) + ui.px(16)); field(s.id, s.name, t.get(), "Click to type", t.most, right - fw, mid, fw, v -> { t.set(v); changed(s); }); }
            default -> { }
        }
    }
    private void changed(Setting<?> s) {
        Noxara.save();
        if (s == Mods.LOOK.theme) minecraft.execute(() -> { });
    }

    private void bar(int right, int y, int h) {
        if (most <= 0) return;
        int all = h + most, size = Math.max(ui.px(28), h * h / all), at = y + Math.round((h - size) * (scroll / most)); ui.round(right - ui.px(7), at + ui.px(3), ui.px(3), size - ui.px(6), ui.px(2), 0x50FFFFFF);
    }
    @Override public boolean mouseScrolled(double x, double y, double dx, double dy) { scrollTo = Math.max(0, Math.min(most, scrollTo - (float) dy * ui.px(52))); return true; }
    @Override protected boolean missed() { typing = false; edit = null; return false; }
    @Override public boolean charTyped(CharacterEvent e) { if (edit != null) { if (e.isAllowedChatCharacter()) write(edit.text + e.codepointAsString()); return true; } if (open != null || !e.isAllowedChatCharacter()) return false; typing = true; if (find.length() < 40) find += e.codepointAsString(); scrollTo = 0; return true; }
    @Override public boolean keyPressed(KeyEvent e) {
        if (edit != null) { // 42 Backspace, 40 and 88 Enter, 25 V
            String t = edit.text; if (e.key() == 42) { if (!t.isEmpty()) write(e.hasControlDown() ? "" : t.substring(0, t.offsetByCodePoints(t.length(), -1))); }
            else if (e.isPaste()) write((t + minecraft.keyboardHandler.getClipboard().replaceAll("[\\p{Cntrl}\u00a7]", "")).substring(0, Math.min(edit.most, t.length() + minecraft.keyboardHandler.getClipboard().replaceAll("[\\p{Cntrl}\u00a7]", "").length())));
            else if (e.isEscape() || e.key() == 40 || e.key() == 88) edit = null;
            return true;
        }
        if (typing && e.key() == 42 && !find.isEmpty()) { find = e.hasControlDown() ? "" : find.substring(0, find.offsetByCodePoints(find.length(), -1)); return true; }
        if (typing && e.key() == 44) return true; // the space is typed, it must not press a button
        if (e.isEscape() && open != null && Noxara.CLIENT) { show(null); return true; }
        if (e.isEscape() && !find.isEmpty()) { find = ""; typing = false; return true; }
        if (Keybinds.menu.matches(e)) { onClose(); return true; }
        return super.keyPressed(e);
    }
}
