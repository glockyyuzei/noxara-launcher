import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { migrateBrandData, migrateCredentials, migrateInstanceMetadata, remapPath, type MigrationLocations } from "./brand-migration";

let sandbox: string;
let locations: MigrationLocations;
beforeEach(() => {
  sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "noxara-migration-test-"));
  locations = { appData: path.join(sandbox, "config"), home: sandbox, cache: path.join(sandbox, "cache"), platform: "linux" };
  fs.mkdirSync(locations.appData);
  fs.mkdirSync(locations.cache);
});
afterEach(() => { vi.restoreAllMocks(); fs.rmSync(sandbox, { recursive: true, force: true }); });

function file(name: string, contents = "world data") {
  fs.mkdirSync(path.dirname(name), { recursive: true });
  fs.writeFileSync(name, contents);
}

// Old-brand identifiers are fixtures for real profiles written by the previous build.
function legacyProfile() {
  const root = path.join(locations.appData, "yuzei-launcher");
  const instance = path.join(root, "instances", "survival");
  const java = path.join(sandbox, ".yuzei", "java", "runtime", "bin", "java");
  file(path.join(instance, "saves", "world", "level.dat"));
  file(path.join(instance, ".yuzei", "modpacks", "pack.mrpack"), "archive");
  file(path.join(root, "skins", "skin.png"), "skin");
  file(path.join(root, ".yuzei", "backups", "snapshot.zip"), "backup");
  file(path.join(root, "window-state.json"), '{"windowState":{"width":1280}}');
  file(java, "java binary");
  file(path.join(sandbox, ".yuzei", "java", "runtime", ".yuzei-runtime-complete"), "ok");
  const db = new Database(path.join(root, "yuzei.db"));
  for (const migration of ["0001_init.sql", "0002_mods_and_skins.sql", "0003_content_and_servers.sql"]) {
    db.exec(fs.readFileSync(path.resolve("database/migrations", migration), "utf8"));
  }
  db.prepare("INSERT INTO instances (id,name,minecraft_version,instance_dir,java_path,created_at) VALUES (?,?,?,?,?,?)")
    .run("instance", "My Yuzei world", "1.21", instance, java, "today");
  db.prepare("INSERT INTO skins VALUES (?,?,?,?,?)").run("skin", "Skin", path.join(root, "skins", "skin.png"), "classic", "today");
  db.prepare("INSERT INTO backups VALUES (?,?,?,?,?,?)").run("backup", "instance", "Snapshot", path.join(root, ".yuzei", "backups", "snapshot.zip"), 6, "today");
  db.prepare("INSERT INTO accounts VALUES (?,?,?,?,?,?,?)").run("account", "microsoft", "Player", "uuid", null, 1, "today");
  db.prepare("INSERT INTO settings VALUES (?,?)").run("launcher", JSON.stringify({ gameDir: path.join(root, "instances"), defaultJavaPath: java, compactMode: true }));
  db.close();
  return root;
}

describe("return to Noxara", () => {
  it("moves and verifies the profile, paths and runtime without changing user-assigned names", async () => {
    const old = legacyProfile();
    const root = await migrateBrandData(locations);
    expect(root).toBe(path.join(locations.appData, "Noxara Launcher"));
    expect(fs.readFileSync(path.join(root, "instances/survival/saves/world/level.dat"), "utf8")).toBe("world data");
    expect(fs.existsSync(path.join(root, "instances/survival/.noxara/modpacks/pack.mrpack"))).toBe(true);
    expect(fs.existsSync(path.join(root, "window-state.json"))).toBe(true);
    expect(fs.existsSync(old)).toBe(true); // Never delete the old profile folder.
    const db = new Database(path.join(root, "noxara.db"));
    try {
      const instance = db.prepare("SELECT * FROM instances").get() as Record<string, string>;
      expect(instance.name).toBe("My Yuzei world");
      expect(instance.instance_dir).toBe(path.join(root, "instances", "survival"));
      expect(fs.existsSync(instance.java_path)).toBe(true);
      expect(instance.java_path).toContain(".noxara");
      for (const [table, column] of [["skins", "file_path"], ["backups", "path"]]) {
        const row = db.prepare(`SELECT ${column} FROM ${table}`).get() as Record<string, string>;
        expect(fs.existsSync(row[column])).toBe(true);
      }
      expect(db.prepare("SELECT username FROM accounts").get()).toEqual({ username: "Player" });
      expect(JSON.parse((db.prepare("SELECT value FROM settings").get() as { value: string }).value).compactMode).toBe(true);
    } finally { db.close(); }
    expect(fs.existsSync(path.join(sandbox, ".noxara/java/runtime/.noxara-runtime-complete"))).toBe(true);
    expect(await migrateBrandData(locations)).toBe(root);
  });

  it("ignores Chromium profile state Electron writes into the destination at startup", async () => {
    const old = legacyProfile();
    const root = path.join(locations.appData, "Noxara Launcher");
    // Electron initialises its profile (Local State, Preferences, caches) in userData
    // before app.whenReady() runs the migration. That state is not launcher data.
    file(path.join(root, "Local State"), '{"os_crypt":{"current":true}}');
    file(path.join(old, "Local State"), '{"os_crypt":{"legacy":true}}');
    file(path.join(root, "Preferences"), '{"profile":{"current":true}}');
    file(path.join(old, "Preferences"), '{"profile":{"legacy":true}}');
    file(path.join(old, "Cache", "data_0"), "legacy cache");
    file(path.join(old, "Network", "Cookies"), "legacy cookies");
    await expect(migrateBrandData(locations)).resolves.toBe(root);
    // The destination keeps the profile Electron created for this run.
    expect(fs.readFileSync(path.join(root, "Local State"), "utf8")).toBe('{"os_crypt":{"current":true}}');
    expect(fs.readFileSync(path.join(root, "Preferences"), "utf8")).toBe('{"profile":{"current":true}}');
    // The legacy Chromium state is left untouched rather than moved or deleted.
    expect(fs.readFileSync(path.join(old, "Local State"), "utf8")).toBe('{"os_crypt":{"legacy":true}}');
    expect(fs.existsSync(path.join(old, "Cache", "data_0"))).toBe(true);
    expect(fs.existsSync(path.join(old, "Network", "Cookies"))).toBe(true);
    expect(fs.existsSync(path.join(root, "Cache"))).toBe(false);
    // Launcher data still migrates.
    expect(fs.existsSync(path.join(root, "noxara.db"))).toBe(true);
    expect(fs.existsSync(path.join(root, "instances/survival/saves/world/level.dat"))).toBe(true);
  });

  it("skips Electron-owned moves recorded by an interrupted older journal", async () => {
    const old = legacyProfile();
    const root = path.join(locations.appData, "Noxara Launcher");
    file(path.join(root, "Local State"), "current");
    file(path.join(old, "Local State"), "legacy");
    const journal = {
      version: 1,
      complete: false,
      moves: [
        { from: path.join(old, "Local State"), to: path.join(root, "Local State") },
        { from: path.join(old, "yuzei.db"), to: path.join(root, "noxara.db") },
      ],
      paths: [],
    };
    fs.writeFileSync(path.join(locations.appData, ".noxara-return-migration.json"), JSON.stringify(journal));
    await expect(migrateBrandData(locations)).resolves.toBe(root);
    expect(fs.readFileSync(path.join(root, "Local State"), "utf8")).toBe("current");
    expect(fs.readFileSync(path.join(old, "Local State"), "utf8")).toBe("legacy");
    expect(fs.existsSync(path.join(root, "noxara.db"))).toBe(true);
  });

  it("keeps a metadata cache left by an earlier Noxara install", async () => {
    legacyProfile();
    file(path.join(locations.cache, "YuzeiLauncher/meta/version_manifest.json"), '{"legacy":true}');
    file(path.join(locations.cache, "NoxaraLauncher/meta/version_manifest.json"), '{"current":true}');
    const root = await migrateBrandData(locations);
    expect(fs.readFileSync(path.join(locations.cache, "NoxaraLauncher/meta/version_manifest.json"), "utf8")).toBe('{"current":true}');
    expect(fs.readFileSync(path.join(locations.cache, "YuzeiLauncher/meta/version_manifest.json"), "utf8")).toBe('{"legacy":true}');
    expect(fs.existsSync(path.join(root, "noxara.db"))).toBe(true);
  });

  it("merges managed runtimes into an existing runtime root without overwriting it", async () => {
    const old = legacyProfile();
    file(path.join(sandbox, ".noxara/java/kept/bin/java"), "kept runtime");
    file(path.join(sandbox, ".noxara/java/kept/.noxara-runtime-complete"), "ok");
    const root = await migrateBrandData(locations);
    expect(fs.readFileSync(path.join(sandbox, ".noxara/java/kept/bin/java"), "utf8")).toBe("kept runtime");
    expect(fs.existsSync(path.join(sandbox, ".noxara/java/runtime/bin/java"))).toBe(true);
    expect(fs.existsSync(path.join(sandbox, ".noxara/java/runtime/.noxara-runtime-complete"))).toBe(true);
    const db = new Database(path.join(root, "noxara.db"));
    try {
      const instance = db.prepare("SELECT java_path FROM instances").get() as { java_path: string };
      expect(instance.java_path).toContain(".noxara");
      expect(fs.existsSync(instance.java_path)).toBe(true);
    } finally { db.close(); }
    expect(fs.existsSync(path.join(old, "yuzei.db"))).toBe(false);
  });

  it("merges macOS profile runtimes into an existing runtime root", async () => {
    locations.platform = "darwin";
    const legacy = path.join(locations.appData, "YuzeiLauncher");
    file(path.join(legacy, "instances/survival/saves/world/level.dat"));
    file(path.join(legacy, "java/runtime/bin/java"), "legacy runtime");
    file(path.join(legacy, "java/runtime/.yuzei-runtime-complete"), "ok");
    file(path.join(locations.appData, "NoxaraLauncher/java/kept/bin/java"), "kept runtime");
    const root = await migrateBrandData(locations);
    expect(root).toBe(path.join(locations.appData, "Noxara Launcher"));
    expect(fs.existsSync(path.join(root, "instances/survival/saves/world/level.dat"))).toBe(true);
    expect(fs.readFileSync(path.join(locations.appData, "NoxaraLauncher/java/kept/bin/java"), "utf8")).toBe("kept runtime");
    expect(fs.existsSync(path.join(locations.appData, "NoxaraLauncher/java/runtime/bin/java"))).toBe(true);
    expect(fs.existsSync(path.join(locations.appData, "NoxaraLauncher/java/runtime/.noxara-runtime-complete"))).toBe(true);
  });

  it("refuses conflicting Noxara data before moving anything", async () => {
    const old = legacyProfile();
    const target = path.join(locations.appData, "Noxara Launcher", "noxara.db");
    file(target, "existing profile");
    await expect(migrateBrandData(locations)).rejects.toThrow(/already exists/);
    expect(fs.readFileSync(target, "utf8")).toBe("existing profile");
    expect(fs.existsSync(path.join(old, "yuzei.db"))).toBe(true);
  });

  it("resumes journaled moves after interruption", async () => {
    legacyProfile();
    const original = fs.renameSync.bind(fs);
    let count = 0;
    const interrupted = vi.spyOn(fs, "renameSync").mockImplementation((from, to) => {
      if (++count === 3) throw new Error("simulated interruption");
      original(from, to);
    });
    await expect(migrateBrandData(locations)).rejects.toThrow("simulated interruption");
    interrupted.mockRestore();
    const root = await migrateBrandData(locations);
    expect(fs.existsSync(path.join(root, "noxara.db"))).toBe(true);
    expect(fs.readFileSync(path.join(root, "instances/survival/saves/world/level.dat"), "utf8")).toBe("world data");
  });

  it("keeps custom folders and changes only launcher-owned metadata", async () => {
    const old = legacyProfile();
    const custom = path.join(sandbox, "custom", "Yuzei survival");
    file(path.join(custom, ".yuzei/modpacks/pack.mrpack"));
    const db = new Database(path.join(old, "yuzei.db"));
    db.prepare("UPDATE instances SET instance_dir = ?").run(custom);
    db.close();
    const root = await migrateBrandData(locations);
    const migrated = new Database(path.join(root, "noxara.db"));
    try {
      expect(migrated.prepare("SELECT instance_dir FROM instances").get()).toEqual({ instance_dir: custom });
    } finally { migrated.close(); }
    expect(fs.existsSync(path.join(custom, ".noxara/modpacks/pack.mrpack"))).toBe(true);
  });

  it("keeps original Noxara profiles and clean installs idempotent", async () => {
    const target = path.join(locations.appData, "Noxara Launcher");
    file(path.join(target, "instances/world/level.dat"));
    expect(await migrateBrandData(locations)).toBe(target);
    expect(await migrateBrandData(locations)).toBe(target);
    expect(fs.readFileSync(path.join(target, "instances/world/level.dat"), "utf8")).toBe("world data");
  });

  it("does not rewrite similarly-prefixed paths", () => {
    const from = path.join(sandbox, "yuzei-launcher");
    const to = path.join(sandbox, "Noxara Launcher");
    expect(remapPath(`${from}-backup/world`, [{ from, to }])).toBe(`${from}-backup/world`);
  });

  it("restores old backup metadata without overwriting current metadata", () => {
    file(path.join(sandbox, "restore/.yuzei/modpacks/pack.mrpack"));
    migrateInstanceMetadata(path.join(sandbox, "restore"));
    expect(fs.existsSync(path.join(sandbox, "restore/.noxara/modpacks/pack.mrpack"))).toBe(true);
    migrateInstanceMetadata(path.join(sandbox, "restore"));
    file(path.join(sandbox, "restore/.yuzei/other"));
    expect(() => migrateInstanceMetadata(path.join(sandbox, "restore"))).toThrow(/neither was overwritten/);
  });

  it.each(["win32", "darwin"] as const)("returns managed Java and cache on %s", async (platform) => {
    locations.platform = platform;
    const previous = platform === "darwin" ? "YuzeiLauncher" : ".yuzei";
    const next = platform === "darwin" ? "NoxaraLauncher" : ".noxara";
    file(path.join(locations.appData, previous, "java/runtime/bin/java"));
    file(path.join(locations.appData, previous, "java/runtime/.yuzei-runtime-complete"), "ok");
    file(path.join(locations.cache, "YuzeiLauncher/meta/manifest.json"), "{}");
    await migrateBrandData(locations);
    expect(fs.existsSync(path.join(locations.appData, next, "java/runtime/.noxara-runtime-complete"))).toBe(true);
    expect(fs.existsSync(path.join(locations.cache, "NoxaraLauncher/meta/manifest.json"))).toBe(true);
  });
});

describe("credential migration", () => {
  it("verifies copied credentials and preserves both sides of a conflict", async () => {
    const values = new Map([["YuzeiLauncher:a", "old"], ["YuzeiLauncher:b", "old-b"], ["NoxaraLauncher:b", "current-b"]]);
    await migrateCredentials({
      findCredentials: async (service) => { expect(service).toBe("YuzeiLauncher"); return [{ account: "a", password: "old" }, { account: "b", password: "old-b" }]; },
      getPassword: async (service, account) => values.get(`${service}:${account}`) ?? null,
      setPassword: async (service, account, password) => { values.set(`${service}:${account}`, password); },
      deletePassword: async (service, account) => values.delete(`${service}:${account}`),
    });
    expect(values.get("NoxaraLauncher:a")).toBe("old");
    expect(values.get("NoxaraLauncher:b")).toBe("current-b");
    expect(values.get("YuzeiLauncher:b")).toBe("old-b");
  });

  it("retains credentials if verification fails", async () => {
    const remove = vi.fn();
    await expect(migrateCredentials({
      findCredentials: async () => [{ account: "a", password: "token" }],
      getPassword: async () => null,
      setPassword: async () => {},
      deletePassword: remove,
    })).rejects.toThrow(/verify/);
    expect(remove).not.toHaveBeenCalled();
  });
});
