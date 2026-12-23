/**
 * SQLite persistence layer. Runs versioned migrations from database/migrations on
 * startup, tracked in a `_migrations` table, so upgrades never destroy user data
 * (spec section 66).
 */
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { app } from "electron";
import { logger } from "./logger";

let db: Database.Database | null = null;

function migrationsDir(): string {
  // In dev, migrations live in the repo; when packaged they're copied alongside
  // extraResources. Fall back to the app path either way.
  const packaged = path.join(process.resourcesPath ?? "", "database", "migrations");
  const dev = path.join(app.getAppPath(), "database", "migrations");
  return app.isPackaged && fs.existsSync(packaged) ? packaged : dev;
}

export function getDb(): Database.Database {
  if (db) return db;

  const dbPath = path.join(app.getPath("userData"), "noxara.db");
  try {
    db = openAndMigrate(dbPath);
    return db;
  } catch (err) {
    // SQL, permissions and locking failures do not imply corruption. Keep the
    // existing profile path, schema history and SQLite-managed sidecars in place;
    // even confirmed corruption requires explicit recovery, never a forced reset.
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Unable to initialize database at "${dbPath}": ${detail}. ` +
      "The database was not reset. Check file permissions, available disk space, " +
      "and other processes using this profile; retry after resolving the error. " +
      "If it persists, keep the database files and contact support before attempting recovery.",
      { cause: err }
    );
  }
}

function openAndMigrate(dbPath: string): Database.Database {
  const instance = new Database(dbPath);
  try {
    instance.pragma("journal_mode = WAL");
    instance.pragma("foreign_keys = ON");

    instance.exec(`CREATE TABLE IF NOT EXISTS _migrations (
      name TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )`);

    const dir = migrationsDir();
    const applied = new Set(
      (instance.prepare("SELECT name FROM _migrations").all() as { name: string }[]).map((r) => r.name)
    );

    const files = fs.existsSync(dir)
      ? fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()
      : [];

    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = fs.readFileSync(path.join(dir, file), "utf-8");
      const run = instance.transaction(() => {
        instance!.exec(sql);
        instance!.prepare("INSERT INTO _migrations (name, applied_at) VALUES (?, ?)").run(
          file,
          new Date().toISOString()
        );
      });
      run();
      logger.info("[database] applied migration", { file });
    }

    return instance;
  } catch (err) {
    // A failed initialization must not retain a connection or cache a partial
    // result. Each migration rolls back independently; a later call can retry.
    try {
      instance.close();
    } catch {
      // Already closed/failed to open; nothing to do.
    }
    throw err;
  }
}

export function closeDb(): void {
  db?.close();
  db = null;
}
