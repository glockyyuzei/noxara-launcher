import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const profile = vi.hoisted(() => ({ root: "" }));
vi.mock("electron", () => ({
  app: {
    getPath: () => profile.root,
    getAppPath: () => profile.root,
    isPackaged: false,
  },
}));
vi.mock("./logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn() },
}));

import { closeDb, getDb } from "./database";

let dbPath: string;
let migrations: string;

beforeEach(() => {
  profile.root = fs.mkdtempSync(path.join(os.tmpdir(), "noxara-database-test-"));
  dbPath = path.join(profile.root, "noxara.db");
  migrations = path.join(profile.root, "database", "migrations");
  fs.cpSync(path.resolve("database/migrations"), migrations, { recursive: true });
  getDb().prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("sentinel", "keep-me");
  closeDb();
});

afterEach(() => {
  closeDb();
  vi.restoreAllMocks();
  fs.rmSync(profile.root, { recursive: true, force: true });
});

function expectMetadataPreserved(): void {
  const saved = new Database(dbPath, { readonly: true, fileMustExist: true });
  try {
    expect(saved.prepare("SELECT value FROM settings WHERE key = 'sentinel'").get())
      .toEqual({ value: "keep-me" });
    expect(saved.prepare("SELECT name FROM _migrations ORDER BY name").all()).toEqual([
      { name: "0001_init.sql" },
      { name: "0002_mods_and_skins.sql" },
      { name: "0003_content_and_servers.sql" },
      { name: "0004_launch_mode.sql" },
    ]);
  } finally {
    saved.close();
  }
  expect(fs.readdirSync(profile.root).some((name) => name.includes(".corrupt-"))).toBe(false);
}

describe("database initialization safety", () => {
  it("preserves metadata and rolls back a failed migration, then allows retry", () => {
    const migration = path.join(migrations, "0004_failure.sql");
    fs.writeFileSync(migration, "DELETE FROM settings; INSERT INTO missing_table VALUES (1);");
    const close = vi.spyOn(Database.prototype, "close");

    expect(() => getDb()).toThrow();
    expect(close.mock.contexts).toHaveLength(1);
    expect(close.mock.contexts[0]).toMatchObject({ open: false });
    expectMetadataPreserved();
    expect(() => getDb()).toThrow(dbPath);
    expect(() => getDb()).toThrow(/not reset/i);
    expect(() => getDb()).toThrow(/missing_table/);

    fs.writeFileSync(migration, "CREATE TABLE recovered (id TEXT PRIMARY KEY);");
    const recovered = getDb();
    expect(recovered.prepare("SELECT value FROM settings WHERE key = 'sentinel'").get())
      .toEqual({ value: "keep-me" });
    expect(recovered.prepare("SELECT name FROM _migrations WHERE name = '0004_failure.sql'").get())
      .toEqual({ name: "0004_failure.sql" });
    expect(getDb()).toBe(recovered);
    closeDb();
    expect(recovered.open).toBe(false);
  });

  it("preserves the database when reading migration SQL fails", () => {
    fs.writeFileSync(path.join(migrations, "0004_unreadable.sql"), "SELECT 1;");
    const read = fs.readFileSync;
    const failure = Object.assign(new Error("permission denied reading migration"), { code: "EACCES" });
    vi.spyOn(fs, "readFileSync").mockImplementation((...args) => {
      if (String(args[0]).endsWith("0004_unreadable.sql")) throw failure;
      return read(...args);
    });

    expect(() => getDb()).toThrow();
    expectMetadataPreserved();
    try {
      getDb();
    } catch (error) {
      expect(error).toHaveProperty("cause", failure);
    }
  });

  it("does not replace a database after a transient lock error", () => {
    const failure = Object.assign(new Error("database is locked"), { code: "SQLITE_BUSY" });
    vi.spyOn(Database.prototype, "pragma").mockImplementationOnce(() => { throw failure; });
    const close = vi.spyOn(Database.prototype, "close");

    expect(() => getDb()).toThrow(/database is locked/);
    expect(close.mock.contexts).toHaveLength(1);
    expect(close.mock.contexts[0]).toMatchObject({ open: false });
    expectMetadataPreserved();
    expect(getDb().prepare("SELECT value FROM settings WHERE key = 'sentinel'").get())
      .toEqual({ value: "keep-me" });
  });

  it("leaves genuinely corrupt bytes in place for explicit recovery", () => {
    const corrupt = Buffer.from("not a sqlite database");
    fs.writeFileSync(dbPath, corrupt);

    expect(() => getDb()).toThrow();
    expect(fs.readFileSync(dbPath)).toEqual(corrupt);
    expect(fs.readdirSync(profile.root).some((name) => name.includes(".corrupt-"))).toBe(false);
  });
});
