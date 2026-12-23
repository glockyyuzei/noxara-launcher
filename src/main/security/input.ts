/**
 * Checks for values that come from the window. The window only shows the launcher's own
 * pages, but if a page ever got taken over it still shouldn't be able to run a program
 * or read a file the user didn't pick.
 */
import fs from "node:fs";
import path from "node:path";
import { dialog, type BrowserWindow } from "electron";
import { blocked } from "./log";

function bad(what: string): never {
  throw blocked("bad-input", `Refused a request with an invalid ${what}`);
}

export function text(value: unknown, what: string, max = 200): string {
  if (typeof value !== "string" || value.length > max || value.includes("\0")) bad(what);
  return value as string;
}

/** Ids are uuids, Modrinth ids or slugs. */
export function id(value: unknown, what = "id"): string {
  if (typeof value !== "string" || !/^[\w!@$()`.+,"'-]{1,64}$/.test(value) || value.includes("..")) bad(what);
  return value as string;
}

export function optionalId(value: unknown): string | null | undefined {
  return value === null || value === undefined ? value : id(value);
}

/** Version names end up in addresses and file names. */
export function version(value: unknown, what = "version"): string {
  const v = text(value, what, 100);
  if (!v || /[\\/:*?"<>|\x00-\x1f]/.test(v) || v.includes("..")) bad(what);
  return v;
}

export function optionalVersion(value: unknown): string | null | undefined {
  return value === null || value === undefined ? value : version(value);
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
  if (!allowed.includes(value as T)) bad(what);
  return value as T;
}

export function number(value: unknown, what: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) bad(what);
  return value as number;
}

export function object<T extends object>(value: unknown, what: string): T {
  if (!value || typeof value !== "object" || Array.isArray(value)) bad(what);
  return value as T;
}

export const LOADERS = ["vanilla", "fabric", "forge", "neoforge", "quilt"] as const;
export const CATEGORIES = ["modpack", "resourcepack", "shader"] as const;

/* Paths ------------------------------------------------------------------- */

/** Paths the user picked in a Windows dialog, or that the launcher found itself. */
const approved = new Set<string>();

function key(p: string): string {
  const full = path.resolve(p);
  return process.platform === "win32" ? full.toLowerCase() : full;
}

export function approvePath(p: string): void {
  approved.add(key(p));
}

export function isApprovedPath(p: string): boolean {
  return approved.has(key(p));
}

/** Files and folders for import/export must come from the picker. */
export function pickedPath(value: unknown): string {
  const p = text(value, "path", 4096);
  if (!isApprovedPath(p)) throw blocked("blocked-path", "Refused a file that was not picked in the file window");
  return p;
}

const JAVA_NAMES = new Set(["java", "java.exe", "javaw", "javaw.exe"]);

/**
 * A Java path gets executed. Detected and picked ones are fine. For a typed one the main
 * process asks, because the window alone must not decide which program runs.
 */
export async function javaPath(value: unknown, win: BrowserWindow | null, current?: string | null): Promise<string> {
  const p = text(value, "Java path", 4096).trim();
  if (!p || p === current || isApprovedPath(p)) return p;
  if (!path.isAbsolute(p) || p.startsWith("\\\\") || !JAVA_NAMES.has(path.basename(p).toLowerCase())) {
    throw blocked("blocked-path", "Refused a Java path that is not a java program on this computer");
  }
  if (!fs.existsSync(p) || !fs.statSync(p).isFile()) throw new Error("There is no file at that path.");
  const options = {
    type: "question" as const,
    title: "Use this Java?",
    message: "Run this program as Java?",
    detail: `${p}\n\nOnly continue if you typed or pasted this path yourself.`,
    buttons: ["Cancel", "Run it"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  };
  const { response } = win ? await dialog.showMessageBox(win, options) : await dialog.showMessageBox(options);
  if (response !== 1) throw new Error("Cancelled.");
  approvePath(p);
  return p;
}

/** Extra game arguments are only used to join a server. */
export function gameArgs(value: unknown): string[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.length > 4 || value.length % 2 !== 0) bad("launch option");
  const args = value as unknown[];
  for (let i = 0; i < args.length; i += 2) {
    const flag = oneOf(args[i], ["--server", "--port", "--quickPlayMultiplayer"] as const, "launch option");
    const arg = text(args[i + 1], "launch option", 260);
    if (!(flag === "--port" ? /^\d{1,5}$/ : /^[\w.:[\]-]+$/).test(arg) || arg.startsWith("-")) bad("launch option");
  }
  return args as string[];
}
