/**
 * Putting a modpack's files into an instance. A pack is first collected in a staging
 * folder, and only moved in once everything was downloaded and checked. If a step fails
 * the instance goes back to how it was.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { assertWithin } from "../filesystem/paths";

/** A file a pack installed, with its hash so a file the user changed is never deleted. */
export interface PackFileRecord {
  path: string;
  sha1: string | null;
  size: number;
}

/** A pack file that is ready in the staging folder. */
export interface StagedFile extends PackFileRecord {
  from: string;
  sha1: string;
}

/** Keyed by lower-case path, because Windows treats A.txt and a.txt as the same file. */
export type StagedFiles = Map<string, StagedFile>;

/** Folders a pack must not write to. */
const LAUNCHER_FOLDERS = new Set([".noxara", ".yuzei", ".git", "__macosx"]);

export function isLauncherFolder(rel: string): boolean {
  return LAUNCHER_FOLDERS.has(rel.split("/")[0].toLowerCase());
}

export function sha1Of(filePath: string): string {
  return createHash("sha1").update(fs.readFileSync(filePath)).digest("hex");
}

/** Every normal file under `root`, as paths with "/". Links are left out. */
export function relativeTree(root: string): string[] {
  if (!fs.existsSync(root)) return [];
  const out: string[] = [];
  const walk = (dir: string, rel: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const entryRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), entryRel);
      else if (entry.isFile()) out.push(entryRel);
    }
  };
  walk(root, "");
  return out;
}

export function stage(staged: StagedFiles, file: StagedFile): void {
  staged.set(file.path.toLowerCase(), file);
}

/** Adds a whole folder. A later file replaces an earlier one with the same path. */
export function stageFolder(staged: StagedFiles, root: string): void {
  for (const rel of relativeTree(root)) {
    if (isLauncherFolder(rel)) continue;
    const from = path.join(root, rel);
    stage(staged, { path: rel, from, sha1: sha1Of(from), size: fs.statSync(from).size });
  }
}

/** Reads the file list saved with an installed pack. Old packs kept overrides separately. */
export function recordedFiles(manifestJson: string | null): PackFileRecord[] {
  try {
    const manifest = manifestJson ? JSON.parse(manifestJson) : null;
    const overrides = (manifest?.overrides ?? []) as Array<string | { path: string; sha1: string | null }>;
    return [
      ...((manifest?.files ?? []) as PackFileRecord[]),
      ...overrides.map((o) => (typeof o === "string" ? { path: o, sha1: null, size: 0 } : { ...o, size: 0 })),
    ];
  } catch {
    return [];
  }
}

/** The pack files that are still the way the pack left them. */
export function untouchedFiles(instanceDir: string, records: PackFileRecord[]): string[] {
  return records
    .filter((file) => {
      try {
        const filePath = assertWithin(instanceDir, file.path);
        return fs.existsSync(filePath) && (!file.sha1 || sha1Of(filePath) === file.sha1);
      } catch {
        return false; // outside the instance or unreadable, leave it alone
      }
    })
    .map((file) => file.path);
}

/**
 * Moves the staged files into the instance and removes `oldFiles` (the version being
 * replaced). `save` writes the database rows and runs last.
 */
export function putInPlace(
  instanceDir: string,
  stagingDir: string,
  staged: StagedFile[],
  oldFiles: string[],
  save: () => void
): void {
  const aside = path.join(stagingDir, `${randomUUID()}.old`);
  const setAside: string[] = [];
  const written: string[] = [];

  const moveAside = (rel: string) => {
    const from = assertWithin(instanceDir, rel);
    if (!fs.existsSync(from)) return;
    const to = assertWithin(aside, rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
    setAside.push(rel);
  };

  try {
    oldFiles.forEach(moveAside);
    for (const file of staged) {
      moveAside(file.path);
      const dest = assertWithin(instanceDir, file.path);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.renameSync(file.from, dest);
      written.push(file.path);
    }
    save();
  } catch (err) {
    for (const rel of written) fs.rmSync(path.join(instanceDir, rel), { force: true });
    for (const rel of setAside) {
      const back = path.join(instanceDir, rel);
      fs.mkdirSync(path.dirname(back), { recursive: true });
      fs.renameSync(path.join(aside, rel), back);
    }
    fs.rmSync(aside, { recursive: true, force: true });
    throw err;
  }
  try {
    fs.rmSync(aside, { recursive: true, force: true });
  } catch {
    // A locked leftover doesn't make the install fail.
  }
}

/** Runs `work` for every item, a few at a time. The first error stops the rest. */
export async function forEachLimited<T>(items: T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (next < items.length && !failed) {
      const item = items[next++];
      try {
        await work(item);
      } catch (err) {
        failed = true;
        throw err;
      }
    }
  };
  const results = await Promise.allSettled(Array.from({ length: Math.min(limit, items.length) }, worker));
  const error = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (error) throw error.reason;
}
