/**
 * The speed mods of Noxara Client. They are made by others and are not part of the launcher: every PC gets the
 * official files from Modrinth, unchanged, and checked against the hash that Modrinth gives.
 *
 * They live in the launcher's own folder. When the player already has one of them in the instance, or a mod that
 * does not work with it, the one from here stays out.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { MODRINTH_FILE_HOSTS } from "../security/hosts";
import { downloadFile } from "./download-file";
import { getProjectVersions } from "./modrinth";
import { conflict, readModInfo, type ModInfo } from "./mod-info";
import { logger } from "./logger";
import { SPEED_MODS } from "../../shared/constants/client";

interface Kept { id: string; version: string; url: string; sha512: string; size: number }
interface List { checked: number; mods: Kept[] }

const CHECK_EVERY = 12 * 60 * 60_000, PATIENCE = 8_000, MAX_SIZE = 20 * 1024 * 1024;
const good = (m: Partial<Kept> | null): m is Kept => !!m && SPEED_MODS.some((s) => s.id === m.id) && typeof m.version === "string" && typeof m.url === "string" && /^[0-9a-f]{128}$/.test(m.sha512 ?? "") && typeof m.size === "number" && m.size > 0 && m.size <= MAX_SIZE;
const fileOf = (folder: string, m: Kept) => path.join(folder, `${m.id}-${m.sha512.slice(0, 16)}.jar`);

function readList(file: string): List {
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<List>;
    return { checked: Number(raw.checked) || 0, mods: Array.isArray(raw.mods) ? raw.mods.filter(good) : [] };
  } catch { return { checked: 0, mods: [] }; }
}

/** The newest finished version for exactly this Minecraft. Versions that need other mods are skipped. */
async function newest(project: string, id: string, game: string): Promise<Kept | null> {
  const all = (await getProjectVersions(project, "fabric", game))
    .filter((v) => v.versionType === "release" && v.gameVersions.includes(game) && v.loaders.includes("fabric") && !v.dependencies.some((d) => d.dependencyType === "required"))
    .sort((a, b) => b.datePublished.localeCompare(a.datePublished));
  for (const v of all) {
    const f = v.files.find((x) => x.primary) ?? v.files[0], kept = f && { id, version: v.versionNumber, url: f.url, sha512: (f.sha512 ?? "").toLowerCase(), size: f.size };
    if (kept && good(kept)) return kept;
  }
  return null;
}

/** Paths of the mods to load. Never throws: a mod that can't be loaded now is left out, and the game starts without it. */
export async function speedMods(home: string, game: string, instanceDir: string, say: (text: string) => void): Promise<string[]> {
  const folder = path.join(home, "mods"), listFile = path.join(folder, `${game}.json`);
  let list = readList(listFile);
  try {
    if (Math.abs(Date.now() - list.checked) > CHECK_EVERY || list.mods.length < SPEED_MODS.length) {
      say("Looking for speed mods");
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<null>((r) => { timer = setTimeout(() => r(null), PATIENCE); });
      const found = await Promise.all(SPEED_MODS.map((m) => Promise.race([newest(m.project, m.id, game).catch(() => null), late])));
      clearTimeout(timer);
      const mods = SPEED_MODS.map((m, i) => found[i] ?? list.mods.find((k) => k.id === m.id)).filter((k): k is Kept => !!k);
      list = { checked: found.every(Boolean) ? Date.now() : list.checked, mods };
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(`${listFile}.new`, JSON.stringify(list, null, 1));
      fs.renameSync(`${listFile}.new`, listFile);
    }
  } catch (err) { logger.warn("[speed mods] the list could not be updated", { error: (err as Error).message }); }

  const own = ownMods(instanceDir), use: string[] = [];
  for (const m of list.mods) {
    const file = fileOf(folder, m), name = SPEED_MODS.find((s) => s.id === m.id)!.name;
    try {
      if (own.some((o) => o.id === m.id || o.provides.includes(m.id))) continue;
      if (!fs.existsSync(file) || createHash("sha512").update(fs.readFileSync(file)).digest("hex") !== m.sha512) {
        say(`Downloading ${name}`);
        await downloadFile({ url: m.url, dest: file, hosts: MODRINTH_FILE_HOSTS, hashes: { sha512: m.sha512 }, requireHash: true, size: m.size, label: name });
      }
      const info = readModInfo(file);
      if (!info) throw new Error("not a Fabric mod");
      const clash = own.find((o) => conflict(info, o));
      if (clash) { logger.debug("[speed mods] left out", { mod: m.id, because: clash.id }); continue; }
      use.push(file);
    } catch (err) { logger.warn("[speed mods] left out", { mod: m.id, error: (err as Error).message }); }
  }
  clean(folder);
  return use;
}

/** What the player put into the instance. */
function ownMods(instanceDir: string): ModInfo[] {
  const dir = path.join(instanceDir, "mods");
  try { return fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".jar")).map((f) => readModInfo(path.join(dir, f))).filter((m): m is ModInfo => !!m); } catch { return []; }
}

/** Deletes versions that no list names anymore. A game that is still running may hold one, then it goes next time. */
function clean(folder: string): void {
  try {
    const files = fs.readdirSync(folder), keep = new Set(files.filter((f) => f.endsWith(".json")).flatMap((f) => readList(path.join(folder, f)).mods.map((m) => path.basename(fileOf(folder, m)))));
    for (const f of files) if (f.endsWith(".jar") && !keep.has(f)) fs.rmSync(path.join(folder, f), { force: true });
  } catch { /* next time */ }
}
