import fs from "node:fs";
import path from "node:path";
import type { InstanceRecord } from "../../shared/types/ipc";

/**
 * Format detection helpers shared by the local modpack importer. Kept free of
 * database/Electron imports so the metadata mapping can be unit tested directly.
 */

export interface CurseForgeLoader {
  loader: InstanceRecord["loader"];
  loaderVersion: string | null;
}

/**
 * Resolves a CurseForge `modLoaders[].id` such as `forge-47.2.0`,
 * `neoforge-21.1.80`, `fabric-0.16.5` or `quilt-0.27.0`. Forge (and NeoForge on
 * 1.20.1) publish full `<minecraft>-<build>` versions, so those are normalized here.
 */
export function loaderFromCurseForgeId(
  id: string | undefined,
  minecraftVersion: string
): CurseForgeLoader {
  const value = (id ?? "").trim();
  const dash = value.indexOf("-");
  const kind = (dash === -1 ? value : value.slice(0, dash)).toLowerCase();
  const build = dash === -1 ? "" : value.slice(dash + 1);
  if (!["fabric", "forge", "neoforge", "quilt"].includes(kind)) {
    return { loader: "vanilla", loaderVersion: null };
  }
  const loader = kind as InstanceRecord["loader"];
  if (!build || !minecraftVersion) return { loader, loaderVersion: null };
  if (loader === "forge" && !build.startsWith(`${minecraftVersion}-`)) {
    return { loader, loaderVersion: `${minecraftVersion}-${build}` };
  }
  if (loader === "neoforge" && minecraftVersion === "1.20.1" && !build.startsWith("1.20.1-")) {
    return { loader, loaderVersion: `1.20.1-${build}` };
  }
  return { loader, loaderVersion: build };
}

/** Turns a filename or folder name into a readable default instance name. */
export function titleFromName(value: string): string {
  return (
    value
      .replace(/\.(mrpack|zip)$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase())
      .slice(0, 64) || "Imported Modpack"
  );
}

/**
 * Finds the real pack root inside an extracted archive. Some packs wrap everything
 * in a single top-level folder; others put `mods/` at the archive root.
 */
export function packRootFor(extractDir: string): string {
  const markers = [
    "mods",
    "config",
    "resourcepacks",
    "shaderpacks",
    "options.txt",
    "manifest.json",
    "modrinth.index.json",
  ];
  const hasMarker = (dir: string) => markers.some((marker) => fs.existsSync(path.join(dir, marker)));
  if (hasMarker(extractDir)) return extractDir;
  try {
    const entries = fs.readdirSync(extractDir, { withFileTypes: true });
    if (entries.length === 1 && entries[0].isDirectory()) {
      const nested = path.join(extractDir, entries[0].name);
      if (hasMarker(nested)) return nested;
    }
  } catch {
    // fall through to the extraction root
  }
  return extractDir;
}
