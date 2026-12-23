/**
 * Central place for every Noxara directory path, plus path-safety helpers used
 * before any filesystem write/delete/extract (spec section 64: file system safety).
 */
import path from "node:path";
import fs from "node:fs";
import { app } from "electron";
import { getSettings } from "../services/settings";

export function rootDir(): string {
  return path.join(app.getPath("userData"));
}

export function instancesDir(): string {
  // Honors the user's "Game directory" setting; empty means the launcher default.
  const dir = getSettings().gameDir.trim() || path.join(rootDir(), "instances");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function instanceDir(instanceId: string): string {
  return path.join(instancesDir(), instanceId);
}

export function librariesDir(): string {
  const dir = path.join(rootDir(), "libraries");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function assetsDir(): string {
  const dir = path.join(rootDir(), "assets");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function versionsDir(): string {
  const dir = path.join(rootDir(), "versions");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function javaDir(): string {
  // Where Noxara-managed Java runtimes are installed. Deliberately mirrors the
  // directories noxara-core's detection scans (native/rust/src/java.rs), so a runtime
  // we auto-download also shows up in the Java manager's detection list. On Windows
  // that's %APPDATA%\.noxara\java, on macOS ~/Library/Application Support/NoxaraLauncher/java,
  // on Linux ~/.noxara/java.
  let dir: string;
  if (process.platform === "darwin") {
    dir = path.join(app.getPath("appData"), "NoxaraLauncher", "java");
  } else if (process.platform === "linux") {
    dir = path.join(app.getPath("home"), ".noxara", "java");
  } else {
    dir = path.join(app.getPath("appData"), ".noxara", "java");
  }
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function skinsDir(): string {
  const dir = path.join(rootDir(), "skins");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Asserts `candidate` resolves to a path inside `base`. Throws otherwise.
 * Used before every extraction, deletion, or write derived from user/network input
 * (archive entries, instance names, mod filenames) to block path traversal.
 */
export function assertWithin(base: string, candidate: string): string {
  const resolvedBase = path.resolve(base);
  const resolvedCandidate = path.resolve(base, candidate);
  const relative = path.relative(resolvedBase, resolvedCandidate);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Path traversal blocked: "${candidate}" escapes "${base}"`);
  }
  return resolvedCandidate;
}

/**
 * Checks a relative path from a pack's file list and returns it with "/" separators, or
 * null when it could leave the folder or means something special on Windows. Same rules
 * as paths.rs in noxara-core.
 */
export function safeRelativePath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 400) return null;
  const parts = raw.split(/[\\/]/).filter((p, i) => !(p === "." && i === 0));
  if (parts.length === 0) return null;
  for (const part of parts) {
    if (!part || part === ".." || /[<>:"|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part)) return null;
    if (/^(con|prn|aux|nul|com\d|lpt\d)\s*(\.|$)/i.test(part)) return null;
  }
  return parts.join("/");
}

/** Sanitizes a user-supplied instance name into a safe directory-name fragment. */
export function slugifyInstanceName(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_ ]/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 64);
  return slug.length > 0 ? slug : "instance";
}
