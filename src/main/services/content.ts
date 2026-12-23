/**
 * Installs/removes/enables resource packs, shaders, and modpacks for an instance.
 *
 * Resource packs and shaders are single downloaded files dropped into the
 * instance's `resourcepacks` / `shaderpacks` folders (created at instance-creation
 * time) and tracked in the `content_items` SQLite table. Enable/disable renames the
 * file to a `.disabled` suffix so the game ignores it without deleting it.
 *
 * Modpacks are archives. They are extracted by noxara-core (which refuses paths that
 * leave the folder), the files on their list are downloaded and checked, and everything is
 * moved into the instance in one step (see pack-files.ts). Their mods are saved in the
 * `mods` table with source='modpack'. Uninstalling removes only files that still have the
 * hash they were installed with, so the user's changes stay.
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { getDb } from "./database";
import { getInstanceDirById, listInstances, createInstance, deleteInstance } from "./instances";
import { assertWithin, rootDir, safeRelativePath } from "../filesystem/paths";
import { registerDownload, unregisterDownload, signalFor } from "./download-control";
import { startActivity, updateActivity, progressActivity, succeedActivity, failActivity } from "./activity";
import { downloadFile } from "./download-file";
import {
  forEachLimited,
  isLauncherFolder,
  putInPlace,
  recordedFiles,
  relativeTree,
  stage,
  stageFolder,
  untouchedFiles,
  type StagedFile,
  type StagedFiles,
} from "./pack-files";
import { CURSEFORGE_HOSTS, MODRINTH_FILE_HOSTS, PACK_HOSTS, PACK_REDIRECT_HOSTS, checkUrl } from "../security/hosts";
import { blocked } from "../security/log";
import { createProgressCoalescer } from "./coalesce";
import { coreBridge } from "./core-bridge";
import { loaderFromCurseForgeId, packRootFor, titleFromName } from "./modpack-detect";
import * as modrinth from "./modrinth";
import type {
  ContentCategory,
  InstanceRecord,
  InstalledContent,
  ModLoader,
  ModpackImportInput,
  ModpackProbe,
  ModpackUpdateInfo,
  ModrinthVersion,
  ModrinthVersionFile,
} from "../../shared/types/ipc";

/** Emits "progress" / "complete" for the IPC layer to forward to the renderer. */
export const contentDownloadEvents = new EventEmitter();

interface ContentRow {
  id: string;
  instance_id: string;
  category: ContentCategory;
  name: string;
  version: string;
  source: "modrinth" | "local";
  source_id: string | null;
  source_version_id: string | null;
  filename: string;
  enabled: number;
  sha1: string | null;
  game_version: string | null;
  loader: string | null;
  manifest: string | null;
}

/** The staging folder a modpack's files are extracted into before merging. */
function modpackStagingDir(instanceDir: string): string {
  const dir = path.join(instanceDir, ".noxara", "modpacks");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Big packs take a while on a slow disk. */
const EXTRACT_TIMEOUT_MS = 30 * 60 * 1000;

const PACK_DOWNLOADS_AT_ONCE = 4;

function dirForCategory(instanceId: string, category: ContentCategory): string {
  const instanceDir = getInstanceDirById(instanceId);
  const sub = category === "resourcepack" ? "resourcepacks" : category === "shader" ? "shaderpacks" : "mods";
  const dir = path.join(instanceDir, sub);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function rowToRecord(row: ContentRow): InstalledContent {
  const dir = dirForCategory(row.instance_id, row.category);
  const fileExists = row.category === "modpack"
    ? !row.filename || fs.existsSync(path.join(modpackStagingDir(getInstanceDirById(row.instance_id)), row.filename))
    : fs.existsSync(path.join(dir, row.filename));
  return {
    id: row.id,
    instanceId: row.instance_id,
    category: row.category,
    name: row.name,
    version: row.version,
    source: row.source,
    sourceId: row.source_id,
    sourceVersionId: row.source_version_id,
    filename: row.filename,
    enabled: Boolean(row.enabled),
    fileExists,
    manifest: row.manifest ?? undefined,
  };
}

export function listInstalledContent(instanceId: string, category: ContentCategory): InstalledContent[] {
  const rows = getDb()
    .prepare("SELECT * FROM content_items WHERE instance_id = ? AND category = ? ORDER BY name COLLATE NOCASE ASC")
    .all(instanceId, category) as ContentRow[];
  return rows.map(rowToRecord);
}

function instanceLoaderAndVersion(instanceId: string): { loader: ModLoader | null; gameVersion: string } {
  const instance = listInstances().find((i) => i.id === instanceId);
  if (!instance) throw new Error(`instance ${instanceId} not found`);
  const loader = ["fabric", "forge", "neoforge", "quilt"].includes(instance.loader)
    ? (instance.loader as ModLoader)
    : null;
  return { loader, gameVersion: instance.minecraftVersion };
}

async function downloadWithProgress(
  file: ModrinthVersionFile,
  destPath: string,
  taskId: string,
  name: string,
  category: ContentCategory,
  instanceId: string
): Promise<string> {
  // Coalesce per-chunk progress so a fast stream can't flood the IPC channel and
  // renderer (keeps the activity overlay smooth at ~13 updates/sec).
  const progress = createProgressCoalescer((bytesDownloaded, totalBytes) => {
    contentDownloadEvents.emit("progress", { taskId, name, category, instanceId, bytesDownloaded, totalBytes });
    // The activity has the same taskId, so the overlay shows real bytes, rate and ETA.
    progressActivity(taskId, {
      currentBytes: bytesDownloaded,
      totalBytes,
      progress: totalBytes > 0 ? Math.min(1, bytesDownloaded / totalBytes) : undefined,
    });
  });
  const { sha1 } = await downloadFile({
    url: file.url,
    dest: destPath,
    hosts: MODRINTH_FILE_HOSTS,
    hashes: file,
    requireHash: true,
    size: file.size,
    label: file.filename,
    // Cancel on the Downloads page aborts this signal.
    signal: signalFor(taskId),
    onProgress: (bytes, total) => progress.push(bytes, total),
  });
  progress.flush();
  return sha1;
}

/** Lists the pack's mods with the others, so they show up on the Mods tab. */
function insertPackMods(
  instanceId: string,
  staged: StagedFile[],
  info: { version: string; sourceId: string; gameVersion: string; loader: string | null }
): void {
  const insert = getDb().prepare(
    `INSERT INTO mods (id, instance_id, name, version, source, source_id, source_version_id, filename, enabled, sha1, game_version, loader)
     VALUES (?, ?, ?, ?, 'modpack', ?, NULL, ?, 1, ?, ?, ?)`
  );
  for (const file of staged) {
    if (!/^mods\/[^/]+\.(jar|zip)$/i.test(file.path)) continue;
    const filename = path.basename(file.path);
    const name = filename.replace(/\.(jar|zip)$/i, "") || "pack mod";
    insert.run(randomUUID(), instanceId, name, info.version, info.sourceId, filename, file.sha1, info.gameVersion, info.loader);
  }
}

/** Mod rows are matched by filename, local packs have no project id to match on. */
function deletePackMods(instanceId: string, row: ContentRow): void {
  const remove = getDb().prepare("DELETE FROM mods WHERE instance_id = ? AND source = 'modpack' AND filename = ?");
  for (const file of recordedFiles(row.manifest)) {
    if (file.path.startsWith("mods/")) remove.run(instanceId, path.basename(file.path));
  }
}

function saveContentRow(row: ContentRow): void {
  getDb()
    .prepare(
      `INSERT INTO content_items
        (id, instance_id, category, name, version, source, source_id, source_version_id,
         filename, enabled, sha1, game_version, loader, manifest)
       VALUES (@id, @instance_id, @category, @name, @version, @source, @source_id, @source_version_id,
               @filename, @enabled, @sha1, @game_version, @loader, @manifest)
       ON CONFLICT(id) DO UPDATE SET
         name = @name, version = @version, source = @source, source_id = @source_id,
         source_version_id = @source_version_id, filename = @filename, enabled = @enabled,
         sha1 = @sha1, game_version = @game_version, loader = @loader, manifest = @manifest`
    )
    .run(row);
}

/** Last step of every pack install: files, mod rows and the pack's own row together. */
function finishPack(row: Omit<ContentRow, "manifest">, staged: StagedFiles, old?: ContentRow): InstalledContent {
  const instanceDir = getInstanceDirById(row.instance_id);
  const files = [...staged.values()];
  const full: ContentRow = {
    ...row,
    manifest: JSON.stringify({ files: files.map(({ path: rel, sha1, size }) => ({ path: rel, sha1, size })) }),
  };
  const oldFiles = old ? untouchedFiles(instanceDir, recordedFiles(old.manifest)) : [];
  putInPlace(instanceDir, modpackStagingDir(instanceDir), files, oldFiles, () =>
    getDb().transaction(() => {
      if (old) deletePackMods(row.instance_id, old);
      insertPackMods(row.instance_id, files, {
        version: row.version,
        sourceId: row.source_id ?? row.id,
        gameVersion: row.game_version ?? "",
        loader: row.loader,
      });
      saveContentRow(full);
    })()
  );
  return rowToRecord(full);
}

async function installModpack(instanceId: string, version: ModrinthVersion): Promise<InstalledContent> {
  const { loader } = instanceLoaderAndVersion(instanceId);
  if (!loader) {
    throw new Error("Modpacks require a Fabric or Forge instance.");
  }
  if (!version.loaders.includes(loader)) {
    throw new Error(
      `This modpack doesn't support the ${loader} loader (supports: ${version.loaders.join(", ") || "none"}).`
    );
  }

  const contentId = randomUUID();
  const taskId = randomUUID();
  // Register so the Downloads page can Cancel the .mrpack download / Retry the whole
  // pack install under the SAME taskId.
  registerDownload(taskId, {
    kind: "content",
    run: () => installModpackCore(instanceId, version, contentId, taskId).then(() => undefined),
  });
  try {
    const result = await installModpackCore(instanceId, version, contentId, taskId);
    unregisterDownload(taskId);
    return result;
  } catch (err) {
    // Keep the handles registered so a failed install can be Retried from the UI.
    throw err;
  }
}

async function installModpackCore(
  instanceId: string,
  version: ModrinthVersion,
  contentId: string,
  taskId: string
): Promise<InstalledContent> {
  const { loader, gameVersion } = instanceLoaderAndVersion(instanceId);
  const file = version.files.find((f) => f.primary) ?? version.files[0];
  if (!file) throw new Error("This modpack version has no downloadable file.");

  const mrpackPath = path.join(modpackStagingDir(getInstanceDirById(instanceId)), `${contentId}.mrpack`);
  startActivity(taskId, {
    type: "modpack",
    title: version.name,
    instanceId,
    description: "Downloading modpack",
    status: "downloading",
  });
  try {
    await downloadWithProgress(file, mrpackPath, taskId, version.name, "modpack", instanceId);
    progressActivity(taskId, {}, "installing", { description: "Installing modpack contents" });
    const result = await installMrpackContents(instanceId, mrpackPath, {
      contentId,
      gameVersion,
      loader,
      meta: {
        taskId,
        packName: version.name,
        versionNumber: version.versionNumber,
        source: "modrinth",
        sourceId: version.projectId,
        sourceVersionId: version.id,
      },
    });
    contentDownloadEvents.emit("complete", { taskId, category: "modpack", success: true });
    succeedActivity(taskId, { description: "Modpack installed" });
    return result;
  } catch (err) {
    fs.rmSync(mrpackPath, { force: true });
    contentDownloadEvents.emit("complete", {
      taskId,
      category: "modpack",
      success: false,
      error: err instanceof Error ? err.message : "Modpack install failed",
    });
    failActivity(taskId, err instanceof Error ? err.message : "Modpack install failed");
    throw err;
  }
}

interface MrpackInstallOptions {
  contentId: string;
  gameVersion: string;
  loader: ModLoader | null;
  meta: {
    taskId: string;
    packName: string;
    versionNumber: string;
    source: "modrinth" | "local";
    sourceId: string | null;
    sourceVersionId: string | null;
  };
}

interface MrpackIndex {
  name?: unknown;
  files?: Array<{
    path?: unknown;
    hashes?: { sha1?: string; sha512?: string };
    downloads?: unknown[];
    fileSize?: number;
    env?: { client?: string };
  }>;
}

/** Installs a .mrpack that is already on disk: extracts it, downloads the files its list
 * names, then moves everything into the instance in one go. A pack with the same
 * source_id is replaced. */
async function installMrpackContents(
  instanceId: string,
  mrpackPath: string,
  opts: MrpackInstallOptions
): Promise<InstalledContent> {
  const staging = modpackStagingDir(getInstanceDirById(instanceId));
  const extractDir = path.join(staging, `${opts.contentId}.extracted`);
  const filesDir = path.join(staging, `${opts.contentId}.files`);

  try {
    await coreBridge.call("modpack.extract", { zipPath: mrpackPath, destDir: extractDir }, EXTRACT_TIMEOUT_MS);
    const manifest = readJsonFile<MrpackIndex>(path.join(extractDir, "modrinth.index.json"));
    if (!manifest) throw new Error("This .mrpack is missing its modrinth.index.json manifest.");

    const staged: StagedFiles = new Map();
    stageFolder(staged, path.join(extractDir, "overrides"));
    stageFolder(staged, path.join(extractDir, "client-overrides"));

    // Check the whole list first, so a bad pack is refused before anything is downloaded.
    const wanted = (Array.isArray(manifest.files) ? manifest.files : [])
      .filter((entry) => entry?.env?.client !== "unsupported")
      .map((entry) => {
        const rel = safeRelativePath(entry?.path);
        if (!rel || isLauncherFolder(rel)) {
          throw blocked("blocked-path", `The pack "${opts.meta.packName}" lists a file outside the instance folder`);
        }
        const url = entry.downloads?.[0];
        if (typeof url !== "string") throw new Error(`The pack has no download for ${path.basename(rel)}.`);
        checkUrl(url, PACK_HOSTS);
        return { rel, url, hashes: entry.hashes, size: Number(entry.fileSize) || undefined };
      });

    let done = 0;
    await forEachLimited(wanted, PACK_DOWNLOADS_AT_ONCE, async ({ rel, url, hashes, size }) => {
      const from = assertWithin(filesDir, rel);
      const saved = await downloadFile({
        url,
        dest: from,
        hosts: PACK_HOSTS,
        redirectHosts: PACK_REDIRECT_HOSTS,
        hashes,
        requireHash: true,
        size,
        label: path.basename(rel),
        signal: signalFor(opts.meta.taskId),
      });
      stage(staged, { path: rel, from, sha1: saved.sha1, size: saved.size });
      done += 1;
      progressActivity(
        opts.meta.taskId,
        { completedFiles: done, totalFiles: wanted.length, progress: done / wanted.length, currentFile: path.basename(rel) },
        "installing"
      );
    });

    const existing = opts.meta.sourceId
      ? (getDb()
          .prepare("SELECT * FROM content_items WHERE instance_id = ? AND category = 'modpack' AND source_id = ?")
          .get(instanceId, opts.meta.sourceId) as ContentRow | undefined)
      : undefined;
    const filename = path.basename(mrpackPath);
    const result = finishPack(
      {
        id: existing?.id ?? opts.contentId,
        instance_id: instanceId,
        category: "modpack",
        name: (typeof manifest.name === "string" && manifest.name.trim().slice(0, 100)) || opts.meta.packName,
        version: opts.meta.versionNumber,
        source: opts.meta.source,
        source_id: opts.meta.sourceId,
        source_version_id: opts.meta.sourceVersionId,
        filename,
        enabled: 1,
        sha1: null,
        game_version: opts.gameVersion,
        loader: opts.loader,
      },
      staged,
      existing
    );
    // The new .mrpack stays so `fileExists` is right. The replaced version's can go.
    if (existing?.filename && existing.filename !== filename) {
      fs.rmSync(assertWithin(staging, path.basename(existing.filename)), { force: true });
    }
    return result;
  } finally {
    fs.rmSync(extractDir, { recursive: true, force: true });
    fs.rmSync(filesDir, { recursive: true, force: true });
  }
}

/** Checks whether any installed Modrinth modpack has a newer published version for the
 * instance's loader + game version, mirroring the mods update check. */
export async function checkModpackUpdates(instanceId: string): Promise<ModpackUpdateInfo[]> {
  const { loader, gameVersion } = instanceLoaderAndVersion(instanceId);

  const installed = listInstalledContent(instanceId, "modpack").filter(
    (c) => c.source === "modrinth" && c.sourceId && c.sourceVersionId
  );

  const updates: ModpackUpdateInfo[] = [];
  for (const pack of installed) {
    try {
      const versions = await modrinth.getProjectVersions(pack.sourceId!, loader ?? undefined, gameVersion);
      const latest = versions[0]; // Modrinth returns newest-first.
      if (latest && latest.id !== pack.sourceVersionId) {
        updates.push({ contentId: pack.id, currentVersion: pack.version, latestVersion: latest });
      }
    } catch {
      // Skip packs whose project lookup fails (e.g. removed from Modrinth).
      continue;
    }
  }
  return updates;
}

/** Checks installed resource packs / shaders for a newer published version. These
 * aren't loader-scoped on Modrinth, so no loader filter is applied — only the
 * instance's Minecraft version narrows the search. */
export async function checkContentUpdates(
  instanceId: string,
  category: Exclude<ContentCategory, "modpack">
): Promise<ModpackUpdateInfo[]> {
  const { gameVersion } = instanceLoaderAndVersion(instanceId);

  const installed = listInstalledContent(instanceId, category).filter(
    (c) => c.source === "modrinth" && c.sourceId && c.sourceVersionId
  );

  const updates: ModpackUpdateInfo[] = [];
  for (const item of installed) {
    try {
      const versions = await modrinth.getProjectVersions(item.sourceId!, undefined, gameVersion);
      const latest = versions[0];
      if (latest && latest.id !== item.sourceVersionId) {
        updates.push({ contentId: item.id, currentVersion: item.version, latestVersion: latest });
      }
    } catch {
      // Skip projects whose lookup fails (e.g. removed from Modrinth).
      continue;
    }
  }
  return updates;
}

/** Reads a dependency's pinned version from an mrpack manifest, normalizing wildcards
 * ("*" / "latest") to null so the instance resolves the loader's recommended build. */
function normalizeDependency(value: string | undefined): string | null {
  if (!value || value === "*" || value === "latest") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function loaderFromDependencies(deps: Record<string, string>): {
  loader: InstanceRecord["loader"];
  loaderVersion: string | null;
} {
  if (deps["fabric-loader"]) return { loader: "fabric", loaderVersion: normalizeDependency(deps["fabric-loader"]) };
  if (deps["quilt-loader"]) return { loader: "quilt", loaderVersion: normalizeDependency(deps["quilt-loader"]) };
  if (deps["neoforge"]) return { loader: "neoforge", loaderVersion: normalizeDependency(deps["neoforge"]) };
  if (deps["forge"]) return { loader: "forge", loaderVersion: normalizeDependency(deps["forge"]) };
  return { loader: "vanilla", loaderVersion: null };
}

/** The CurseForge website download endpoint redirects to the real CDN file. It is the
 * same public endpoint the website uses, so no API key is required. */
function curseForgeDownloadUrl(projectId: number, fileId: number): string {
  return `https://www.curseforge.com/api/v1/mods/${projectId}/files/${fileId}/download`;
}

interface CurseForgeManifest {
  name?: string;
  version?: string;
  minecraft?: {
    version?: string;
    modLoaders?: Array<{ id?: string; primary?: boolean }>;
  };
  files?: Array<{ projectID?: number; fileID?: number; required?: boolean }>;
  overrides?: string;
}

function readJsonFile<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf-8")) as T;
  } catch {
    return null;
  }
}

/** Finds a CurseForge manifest at the archive root or inside its single top folder. */
function findCurseForgeManifest(root: string): { manifest: CurseForgeManifest; rootDir: string } | null {
  const candidates = [root];
  try {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory()) candidates.push(path.join(root, entry.name));
    }
  } catch {
    return null;
  }
  for (const dir of candidates) {
    const manifestPath = path.join(dir, "manifest.json");
    if (!fs.existsSync(manifestPath)) continue;
    const manifest = readJsonFile<CurseForgeManifest>(manifestPath);
    if (manifest?.minecraft?.version && Array.isArray(manifest.files)) {
      return { manifest, rootDir: dir };
    }
  }
  return null;
}

/** Resolves the loader + pinned build from a CurseForge `modLoaders` list. */
function loaderFromCurseForge(
  manifest: CurseForgeManifest,
  minecraftVersion: string
): { loader: InstanceRecord["loader"]; loaderVersion: string | null } {
  const list = manifest.minecraft?.modLoaders ?? [];
  const chosen = list.find((entry) => entry.primary) ?? list[0];
  return loaderFromCurseForgeId(chosen?.id, minecraftVersion);
}

/** The real name is at the end of the address CurseForge redirected to. */
function curseForgeFileName(address: string, projectId: number, fileId: number): string {
  try {
    const name = safeRelativePath(path.posix.basename(decodeURIComponent(new URL(address).pathname)));
    if (name && !name.includes("/") && /\.(jar|zip)$/i.test(name)) return name;
  } catch {
    // fall through to the ids
  }
  return `${projectId}-${fileId}.jar`;
}

/** The `content_items` row shared by the local import formats. */
function localPackRow(
  instanceId: string,
  opts: { contentId: string; gameVersion: string; loader: string | null },
  name: string,
  version: string
): Omit<ContentRow, "manifest"> {
  return {
    id: opts.contentId,
    instance_id: instanceId,
    category: "modpack",
    name: name.slice(0, 100),
    version: version.slice(0, 60),
    source: "local",
    source_id: null,
    source_version_id: null,
    filename: "",
    enabled: 1,
    sha1: null,
    game_version: opts.gameVersion,
    loader: opts.loader,
  };
}

/** Gets a local pack's files into the staging folder, from an archive or a folder. */
async function unpackLocal(packPath: string, extractDir: string): Promise<void> {
  if (fs.statSync(packPath).isDirectory()) {
    fs.cpSync(packPath, extractDir, { recursive: true });
  } else {
    await coreBridge.call("modpack.extract", { zipPath: packPath, destDir: extractDir }, EXTRACT_TIMEOUT_MS);
  }
}

/** Inspects a local file/folder and reports what kind of pack it contains. */
export async function probeModpack(packPath: string): Promise<ModpackProbe> {
  if (!fs.existsSync(packPath)) {
    throw new Error("The selected modpack no longer exists.");
  }
  const stat = fs.statSync(packPath);
  const suggestedName = titleFromName(path.basename(packPath));

  if (stat.isDirectory()) {
    const curseForge = findCurseForgeManifest(packPath);
    if (curseForge) {
      const minecraftVersion = curseForge.manifest.minecraft?.version ?? null;
      const { loader, loaderVersion } = loaderFromCurseForge(curseForge.manifest, minecraftVersion ?? "");
      const externalFileCount = (curseForge.manifest.files ?? []).filter((f) => f.required !== false).length;
      return {
        format: "curseforge",
        suggestedName: curseForge.manifest.name?.trim() || suggestedName,
        minecraftVersion,
        loader,
        loaderVersion,
        externalFileCount,
        needsMetadata: !minecraftVersion,
        detail: `CurseForge pack · ${externalFileCount} file${externalFileCount === 1 ? "" : "s"}`,
      };
    }
    return {
      format: "raw",
      suggestedName,
      minecraftVersion: null,
      loader: null,
      loaderVersion: null,
      externalFileCount: 0,
      needsMetadata: true,
      detail: "Folder pack — choose the Minecraft version and loader",
    };
  }

  if (!/\.(mrpack|zip)$/i.test(packPath)) {
    throw new Error("Choose a .mrpack or .zip file, or a modpack folder.");
  }

  const probeDir = path.join(rootDir(), ".noxara", "probes", randomUUID());
  fs.mkdirSync(probeDir, { recursive: true });
  try {
    await coreBridge.call<{ entries: string[] }>(
      "modpack.extract",
      { zipPath: packPath, destDir: probeDir },
      EXTRACT_TIMEOUT_MS
    );

    const index = readJsonFile<{
      name?: string;
      versionId?: string;
      dependencies?: Record<string, string>;
      files?: unknown[];
    }>(path.join(probeDir, "modrinth.index.json"));
    if (index) {
      const dependencies = index.dependencies ?? {};
      const { loader, loaderVersion } = loaderFromDependencies(dependencies);
      const minecraftVersion = dependencies.minecraft ?? null;
      return {
        format: "modrinth",
        suggestedName: index.name?.trim() || suggestedName,
        minecraftVersion,
        loader,
        loaderVersion,
        externalFileCount: index.files?.length ?? 0,
        needsMetadata: !minecraftVersion,
        detail: `Modrinth pack · ${index.files?.length ?? 0} file${(index.files?.length ?? 0) === 1 ? "" : "s"}`,
      };
    }

    const curseForge = findCurseForgeManifest(probeDir);
    if (curseForge) {
      const minecraftVersion = curseForge.manifest.minecraft?.version ?? null;
      const { loader, loaderVersion } = loaderFromCurseForge(curseForge.manifest, minecraftVersion ?? "");
      const externalFileCount = (curseForge.manifest.files ?? []).filter((f) => f.required !== false).length;
      return {
        format: "curseforge",
        suggestedName: curseForge.manifest.name?.trim() || suggestedName,
        minecraftVersion,
        loader,
        loaderVersion,
        externalFileCount,
        needsMetadata: !minecraftVersion,
        detail: `CurseForge pack · ${externalFileCount} file${externalFileCount === 1 ? "" : "s"}`,
      };
    }

    const root = packRootFor(probeDir);
    const fileCount = relativeTree(root).length;
    return {
      format: "raw",
      suggestedName,
      minecraftVersion: null,
      loader: null,
      loaderVersion: null,
      externalFileCount: 0,
      needsMetadata: true,
      detail: `Archive · ${fileCount} file${fileCount === 1 ? "" : "s"} — choose the Minecraft version and loader`,
    };
  } finally {
    fs.rmSync(probeDir, { recursive: true, force: true });
  }
}

/** Installs a CurseForge manifest pack: downloads each listed file through CurseForge's
 * public download link and adds the pack's own files. */
async function installCurseForgeContents(
  instanceId: string,
  packPath: string,
  opts: { contentId: string; taskId: string; packName: string; gameVersion: string; loader: string | null }
): Promise<InstalledContent> {
  const staging = modpackStagingDir(getInstanceDirById(instanceId));
  const extractDir = path.join(staging, `${opts.contentId}.curseforge`);
  const filesDir = path.join(staging, `${opts.contentId}.files`);

  try {
    await unpackLocal(packPath, extractDir);
    const found = findCurseForgeManifest(extractDir);
    if (!found) throw new Error("This CurseForge pack is missing its manifest.json.");
    const { manifest, rootDir: manifestRoot } = found;

    const overrides = safeRelativePath(manifest.overrides ?? "overrides");
    if (!overrides) {
      throw blocked("blocked-path", `The pack "${opts.packName}" points to a folder outside its own archive`);
    }
    const staged: StagedFiles = new Map();
    stageFolder(staged, path.join(manifestRoot, overrides));

    const files = (manifest.files ?? []).filter(
      (entry): entry is { projectID: number; fileID: number; required?: boolean } =>
        Number.isSafeInteger(entry?.projectID) && Number.isSafeInteger(entry?.fileID) && entry.required !== false
    );
    let done = 0;
    await forEachLimited(files, PACK_DOWNLOADS_AT_ONCE, async ({ projectID, fileID }) => {
      const from = path.join(filesDir, `${projectID}-${fileID}`);
      // CurseForge gives no checksum without an API key, so the server check is all
      // there is: the file must come from CurseForge itself.
      const saved = await downloadFile({
        url: curseForgeDownloadUrl(projectID, fileID),
        dest: from,
        hosts: CURSEFORGE_HOSTS,
        label: `CurseForge file ${projectID}/${fileID}`,
        signal: signalFor(opts.taskId),
      });
      const rel = `mods/${curseForgeFileName(saved.url, projectID, fileID)}`;
      stage(staged, { path: rel, from, sha1: saved.sha1, size: saved.size });
      done += 1;
      progressActivity(
        opts.taskId,
        { progress: done / files.length, completedFiles: done, totalFiles: files.length, currentFile: path.basename(rel) },
        "importing",
        { description: `Downloaded ${done} of ${files.length} files` }
      );
    });

    const name = typeof manifest.name === "string" ? manifest.name.trim() : "";
    const version = typeof manifest.version === "string" ? manifest.version.trim() : "";
    return finishPack(localPackRow(instanceId, opts, name || opts.packName, version || "local"), staged);
  } finally {
    fs.rmSync(extractDir, { recursive: true, force: true });
    fs.rmSync(filesDir, { recursive: true, force: true });
  }
}

/** Installs a raw pack (folder or ZIP with no manifest) by moving its whole tree into
 * the instance. The user chooses the Minecraft version and loader in the import dialog. */
async function installRawContents(
  instanceId: string,
  packPath: string,
  opts: { contentId: string; packName: string; gameVersion: string; loader: string | null }
): Promise<InstalledContent> {
  const extractDir = path.join(modpackStagingDir(getInstanceDirById(instanceId)), `${opts.contentId}.raw`);
  try {
    await unpackLocal(packPath, extractDir);
    const staged: StagedFiles = new Map();
    stageFolder(staged, fs.statSync(packPath).isDirectory() ? extractDir : packRootFor(extractDir));
    return finishPack(localPackRow(instanceId, opts, opts.packName, "local"), staged);
  } finally {
    fs.rmSync(extractDir, { recursive: true, force: true });
  }
}

/**
 * Imports a local modpack (Modrinth .mrpack, CurseForge ZIP/folder, or a raw
 * ZIP/folder) into a brand-new instance. Metadata comes from the pack when it has a
 * manifest; raw packs use the version/loader chosen in the import dialog. On any
 * failure the freshly-created instance is deleted so a half-installed pack never
 * leaves a broken instance behind.
 */
export async function importModpackFromFile(
  packPath: string,
  input: ModpackImportInput
): Promise<InstanceRecord> {
  const probe = await probeModpack(packPath);

  const minecraftVersion = (input.minecraftVersion?.trim() || probe.minecraftVersion || "").trim();
  if (!minecraftVersion) {
    throw new Error("Choose the Minecraft version this pack is built for.");
  }
  const loader = input.loader ?? probe.loader ?? "vanilla";
  const loaderVersion =
    input.loaderVersion ?? probe.loaderVersion ?? (loader === "vanilla" ? null : "latest");

  const contentId = randomUUID();
  const importTaskId = randomUUID();
  const packName = input.name.trim() || probe.suggestedName;

  startActivity(importTaskId, {
    type: "modpack",
    title: packName,
    description: "Importing modpack",
    status: "importing",
  });

  const baseInput = {
    name: packName,
    minecraftVersion,
    loader,
    minRamMb: input.minRamMb,
    maxRamMb: input.maxRamMb,
  };

  let instance: InstanceRecord;
  try {
    instance = await createInstance({ ...baseInput, loaderVersion });
  } catch (err) {
    // A pack can pin a loader build that is no longer published. Fall back to the
    // registry's recommended build rather than failing the whole import.
    const message = err instanceof Error ? err.message : "";
    const pinned = loader !== "vanilla" && loaderVersion !== "latest";
    if (!pinned || !/not a published build|no published|does not support/i.test(message)) {
      failActivity(importTaskId, message || "Modpack import failed");
      throw err;
    }
    try {
      instance = await createInstance({ ...baseInput, loaderVersion: "latest" });
    } catch (retryError) {
      failActivity(importTaskId, retryError instanceof Error ? retryError.message : "Modpack import failed");
      throw retryError;
    }
  }

  try {
    progressActivity(importTaskId, {}, "importing", { description: "Installing pack contents" });
    updateActivity(importTaskId, { instanceId: instance.id });
    const instancePath = getInstanceDirById(instance.id);
    const staging = modpackStagingDir(instancePath);

    if (probe.format === "modrinth") {
      const target = path.join(staging, `${contentId}.mrpack`);
      fs.copyFileSync(packPath, target);
      await installMrpackContents(instance.id, target, {
        contentId,
        gameVersion: instance.minecraftVersion,
        loader: loader === "vanilla" ? null : loader,
        meta: {
          taskId: importTaskId,
          packName,
          versionNumber: "local",
          source: "local",
          sourceId: null,
          sourceVersionId: null,
        },
      });
    } else if (probe.format === "curseforge") {
      await installCurseForgeContents(instance.id, packPath, {
        contentId,
        taskId: importTaskId,
        packName,
        gameVersion: instance.minecraftVersion,
        loader: loader === "vanilla" ? null : loader,
      });
    } else {
      await installRawContents(instance.id, packPath, {
        contentId,
        packName,
        gameVersion: instance.minecraftVersion,
        loader: loader === "vanilla" ? null : loader,
      });
    }

    succeedActivity(importTaskId, { description: "Modpack imported" });
    return instance;
  } catch (err) {
    try {
      await deleteInstance(instance.id);
    } catch {
      // Best-effort cleanup — never mask the original import failure.
    }
    failActivity(importTaskId, err instanceof Error ? err.message : "Modpack import failed");
    throw err;
  }
}

/**
 * Installs a Modrinth modpack into a brand-new instance created just for it. The
 * instance's Minecraft version + loader are taken from the chosen version's own tags
 * (gameVersions[0] / loaders[0]), so this works even when the user has no instances
 * yet — the modpack gets its own dedicated instance. The pack is then installed into
 * it the same way any online install does. On failure the freshly-created instance is
 * deleted so a half-installed pack never leaves a broken instance behind.
 */
export async function installModpackNewInstance(
  versionId: string,
  input: ModpackImportInput
): Promise<InstanceRecord> {
  const version = await modrinth.getVersion(versionId);

  const minecraftVersion = version.gameVersions[0];
  if (!minecraftVersion) {
    throw new Error("This modpack version doesn't declare its Minecraft version, so an instance can't be created for it.");
  }
  const loader = version.loaders.find((l): l is InstanceRecord["loader"] =>
    ["fabric", "forge", "neoforge", "quilt"].includes(l)
  );
  if (!loader) {
    throw new Error("This modpack version doesn't declare a supported mod loader.");
  }

  const packName = input.name.trim() || version.name.trim() || "Modpack Instance";
  const baseInput = {
    name: packName,
    minecraftVersion,
    loader,
    minRamMb: input.minRamMb,
    maxRamMb: input.maxRamMb,
  };

  const instance = await createInstance({ ...baseInput, loaderVersion: "latest" });

  try {
    await installContent(instance.id, versionId, "modpack");
  } catch (err) {
    // The instance was created purely for this pack; don't leave a broken,
    // half-installed instance behind when the pack contents fail to land.
    try {
      await deleteInstance(instance.id);
    } catch {
      // Best-effort cleanup — never mask the original install failure.
    }
    throw err;
  }
  return instance;
}

/** Uninstalls a modpack: deletes the files it installed, but leaves any file the user has
 * edited since. */
function uninstallModpack(instanceId: string, row: ContentRow): void {
  const instanceDir = getInstanceDirById(instanceId);
  for (const rel of untouchedFiles(instanceDir, recordedFiles(row.manifest))) {
    fs.rmSync(assertWithin(instanceDir, rel), { force: true });
  }
  deletePackMods(instanceId, row);
  if (row.filename) {
    fs.rmSync(assertWithin(modpackStagingDir(instanceDir), path.basename(row.filename)), { force: true });
  }
}

export async function installContent(
  instanceId: string,
  versionId: string,
  category: ContentCategory
): Promise<InstalledContent> {
  const version = await modrinth.getVersion(versionId);

  if (category === "modpack") {
    return installModpack(instanceId, version);
  }

  const taskId = randomUUID();
  // Register so the Downloads page can Cancel/Retry the single-file download.
  registerDownload(taskId, {
    kind: "content",
    run: () => installSingleFileCore(instanceId, version, category, taskId).then(() => undefined),
  });
  try {
    const result = await installSingleFileCore(instanceId, version, category, taskId);
    unregisterDownload(taskId);
    return result;
  } catch (err) {
    // Keep the handles registered so a failed download can be Retried from the UI.
    throw err;
  }
}

async function installSingleFileCore(
  instanceId: string,
  version: ModrinthVersion,
  category: ContentCategory,
  taskId: string
): Promise<InstalledContent> {
  const { gameVersion } = instanceLoaderAndVersion(instanceId);

  const file = version.files.find((f) => f.primary) ?? version.files[0];
  if (!file) throw new Error("This version has no downloadable file.");

  const dir = dirForCategory(instanceId, category);
  const safeFilename = path.basename(file.filename);
  const destPath = assertWithin(dir, safeFilename);

  startActivity(taskId, {
    type: "content",
    title: version.name,
    instanceId,
    description: "Downloading",
    status: "downloading",
  });

  let actualSha1: string;
  try {
    actualSha1 = await downloadWithProgress(file, destPath, taskId, version.name, category, instanceId);
  } catch (err) {
    contentDownloadEvents.emit("complete", {
      taskId,
      category,
      success: false,
      error: err instanceof Error ? err.message : "Download failed",
    });
    failActivity(taskId, err instanceof Error ? err.message : "Download failed");
    throw err;
  }

  const db = getDb();
  const existing = db
    .prepare("SELECT id, filename FROM content_items WHERE instance_id = ? AND category = ? AND source_id = ?")
    .get(instanceId, category, version.projectId) as { id: string; filename: string } | undefined;
  const id = existing?.id ?? randomUUID();
  // Updating/reinstalling: drop the previously-downloaded file when its name changed
  // so an update never leaves a stale duplicate behind.
  if (existing?.filename) {
    const oldPath = assertWithin(dir, path.basename(existing.filename));
    if (oldPath !== destPath) fs.rmSync(oldPath, { force: true });
    fs.rmSync(`${oldPath}.disabled`, { force: true });
  }

  const row: ContentRow = {
    id,
    instance_id: instanceId,
    category,
    name: version.name.split(" ")[0] || version.name,
    version: version.versionNumber,
    source: "modrinth",
    source_id: version.projectId,
    source_version_id: version.id,
    filename: safeFilename,
    enabled: 1,
    sha1: actualSha1,
    game_version: gameVersion,
    loader: null,
    manifest: null,
  };

  db.prepare(
    `INSERT INTO content_items
      (id, instance_id, category, name, version, source, source_id, source_version_id,
       filename, enabled, sha1, game_version, loader, manifest)
     VALUES (@id, @instance_id, @category, @name, @version, @source, @source_id, @source_version_id,
             @filename, @enabled, @sha1, @game_version, @loader, @manifest)
     ON CONFLICT(id) DO UPDATE SET
       name = @name, version = @version, filename = @filename, sha1 = @sha1,
       source_version_id = @source_version_id, game_version = @game_version, enabled = 1`
  ).run(row);

  contentDownloadEvents.emit("complete", { taskId, category, success: true });
  succeedActivity(taskId, { description: "Installed" });
  return rowToRecord(row);
}

export function removeContent(instanceId: string, itemId: string, category: ContentCategory): void {
  const db = getDb();
  const row = db
    .prepare("SELECT * FROM content_items WHERE id = ? AND instance_id = ? AND category = ?")
    .get(itemId, instanceId, category) as ContentRow | undefined;
  if (!row) throw new Error("Item not found for this instance.");

  if (category === "modpack") {
    uninstallModpack(instanceId, row);
  } else {
    const dir = dirForCategory(instanceId, category);
    const filePath = assertWithin(dir, path.basename(row.filename));
    fs.rmSync(filePath, { force: true });
    // Also clear the `.disabled` twin if present.
    fs.rmSync(`${filePath}.disabled`, { force: true });
  }

  db.prepare("DELETE FROM content_items WHERE id = ?").run(itemId);
}

export function setContentEnabled(
  instanceId: string,
  itemId: string,
  category: ContentCategory,
  enabled: boolean
): void {
  if (category === "modpack") {
    // A modpack isn't a single toggleable file — its individual mods are.
    getDb().prepare("UPDATE content_items SET enabled = ? WHERE id = ? AND instance_id = ?").run(
      enabled ? 1 : 0,
      itemId,
      instanceId
    );
    return;
  }

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM content_items WHERE id = ? AND instance_id = ? AND category = ?")
    .get(itemId, instanceId, category) as ContentRow | undefined;
  if (!row) throw new Error("Item not found for this instance.");

  const dir = dirForCategory(instanceId, category);
  const filePath = assertWithin(dir, path.basename(row.filename));
  const disabledPath = `${filePath}.disabled`;

  const fileExists = fs.existsSync(filePath);
  const disabledExists = fs.existsSync(disabledPath);
  if (enabled) {
    if (disabledExists) {
      fs.renameSync(disabledPath, filePath);
    } else if (!fileExists) {
      // Nothing to enable — the file is gone from the instance folder entirely.
      throw new Error("This item's file is missing from the instance folder — reinstall it.");
    }
  } else {
    if (fileExists) {
      fs.renameSync(filePath, disabledPath);
    } else if (!disabledExists) {
      throw new Error("This item's file is missing from the instance folder — reinstall it.");
    }
  }
  db.prepare("UPDATE content_items SET enabled = ? WHERE id = ?").run(enabled ? 1 : 0, itemId);
}
