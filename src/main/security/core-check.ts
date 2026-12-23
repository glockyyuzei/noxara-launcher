/**
 * noxara-core.exe sits next to the app, outside app.asar, so Electron's own check
 * doesn't cover it. The build writes its hash into the app (scripts/core-hash.cjs) and
 * this compares them before the launcher starts it.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

export function sha256File(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/** Null when the file is the one that was shipped, otherwise the reason. */
export function coreProblem(binPath: string, hashFile: string): string | null {
  let expected: unknown;
  try {
    expected = (JSON.parse(fs.readFileSync(hashFile, "utf-8")) as Record<string, unknown>)[path.basename(binPath)];
  } catch {
    return "The launcher was built without its core checksum";
  }
  if (typeof expected !== "string") return "The launcher was built without its core checksum";
  if (!fs.existsSync(binPath)) return `${path.basename(binPath)} is missing`;
  return sha256File(binPath) === expected ? null : `${path.basename(binPath)} was changed after it was installed`;
}
