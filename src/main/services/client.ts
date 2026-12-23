/**
 * Noxara in the game. This is the only place that knows about it: launch.ts asks for the extra
 * Java options and the Fabric version, and gets null when the game should start as it is.
 *
 * Nothing is put into the instance. Fabric loads the file from the launcher's own folder, so the
 * mods folder of the player is never touched and removing Noxara is deleting one folder.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { app } from "electron";
import { rootDir } from "../filesystem/paths";
import { blocked } from "../security/log";
import { CLIENT_BUILDS, OLDEST_FABRIC, clientProblem, olderThan } from "../../shared/constants/client";
import type { InstanceLoader, LaunchMode } from "../../shared/types/ipc";
import { getSettings } from "./settings";
import { gamePass, siteOrigin, wornCloak } from "./noxara-account";
import { speedMods } from "./speed-mods";
import { logger } from "./logger";

export interface ClientLaunch { fabric: string; jvmArgs: string[]; mode: LaunchMode }

const home = () => path.join(rootDir(), "client");
const sha256 = (data: Buffer) => createHash("sha256").update(data).digest("hex");

/** Writes the file only when it is not there yet, and checks it before every start. */
function installed(version: string): string {
  const build = CLIENT_BUILDS[version], file = path.join(home(), `noxara-${version}-${build.sha256.slice(0, 12)}.jar`);
  if (fs.existsSync(file) && sha256(fs.readFileSync(file)) === build.sha256) return file;
  const data = fs.readFileSync(path.join(app.getAppPath(), "assets", "client", build.file));
  if (sha256(data) !== build.sha256) throw blocked("bad-checksum", `${build.file} is not the file this launcher was built with`);
  fs.mkdirSync(home(), { recursive: true });
  const next = `${file}.new`;
  fs.writeFileSync(next, data);
  fs.renameSync(next, file);
  return file;
}

/** Instances where the game closed before its menu showed, with Noxara in it. */
const failed = new Set<string>();
/** Instances that start without the speed mods until the launcher is opened again. */
const slow = new Set<string>();
const starting = new Map<string, { mode: LaunchMode; speed: boolean }>();
/** The mod prints this line when the main menu is there. */
export function clientOutput(instanceId: string, line: string): void { if (starting.has(instanceId) && line.includes("@noxara ready")) { starting.delete(instanceId); failed.delete(instanceId); } }
/** When the game crashed before its menu with Noxara in it: what happens at the next start. Else null. */
export function clientExit(instanceId: string, crashed: boolean): string | null {
  const last = starting.get(instanceId);
  starting.delete(instanceId);
  if (!last || !crashed) return null;
  if (last.mode === "standard") { failed.add(instanceId); return "The next start is without the Noxara menus."; }
  if (last.speed) { slow.add(instanceId); return "The next start is without the speed mods."; }
  return "Try Standard to see if it is Noxara Client.";
}

/** The pass of the account for the game. It is a file and not an option, because every program can read the options of a game. */
async function passFile(): Promise<string | null> {
  for (const f of fs.readdirSync(home())) if (f.startsWith("pass-")) fs.rmSync(path.join(home(), f), { force: true });
  const pass = await gamePass().catch(() => null);
  if (!pass) return null;
  const file = path.join(home(), `pass-${randomUUID()}`);
  fs.writeFileSync(file, pass, { mode: 0o600 });
  return file;
}

/**
 * Writes down which cloak the player wears. The game looks at this file every second, so a change in the wardrobe
 * shows up in a running game. Without internet the last one stays.
 */
export async function syncCloak(): Promise<void> {
  const folder = path.join(home(), "cloaks"), cloak = await wornCloak(folder), file = path.join(folder, "worn.txt");
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(`${file}.new`, cloak ? `${path.basename(cloak.file, ".png")} ${cloak.glow ? 1 : 0}` : "none");
  fs.renameSync(`${file}.new`, file);
}

type Row = { id: string; minecraft_version: string; loader: InstanceLoader; loader_version: string | null; instance_dir: string; launch_mode?: LaunchMode };
export async function prepareClient(instance: Row, say: (text: string) => void = () => undefined): Promise<ClientLaunch | null> {
  starting.delete(instance.id);
  if (clientProblem({ minecraftVersion: instance.minecraft_version, loader: instance.loader })) return null;
  const mode: LaunchMode = instance.launch_mode === "client" ? "client" : "standard", settings = getSettings();
  if (mode === "standard" && !settings.noxaraMenus) return null;
  // The menus are only a look. After a start that failed they stay out of the way once, so the player can always play.
  if (mode === "standard" && failed.delete(instance.id)) { logger.warn("[client] starting without the Noxara menus, because the last start failed"); return null; }

  const build = CLIENT_BUILDS[instance.minecraft_version], mods = [installed(instance.minecraft_version)], more: string[] = [];
  if (mode === "client") {
    // No internet or no account only means: no cloak. It never stops the game.
    await syncCloak().catch(() => undefined);
    more.push(`-Dnoxara.cloaks=${path.join(home(), "cloaks")}`);
    if (settings.noxaraPlayers === true) {
      more.push(`-Dnoxara.site=${siteOrigin()}`);
      const pass = await passFile().catch(() => null);
      if (pass) more.push(`-Dnoxara.pass=${pass}`);
    }
    if (settings.noxaraSpeed && !slow.has(instance.id)) mods.push(...(await speedMods(home(), instance.minecraft_version, instance.instance_dir, say)));
  }
  starting.set(instance.id, { mode, speed: mods.length > 1 });
  const own = instance.loader === "fabric" ? instance.loader_version : null, oldest = mode === "client" ? build.fabric : OLDEST_FABRIC;
  return {
    mode, fabric: own && !olderThan(own, oldest) ? own : build.fabric,
    jvmArgs: [`-Dfabric.addMods=${mods.join(path.delimiter)}`, `-Dnoxara.mode=${mode === "client" ? "client" : "look"}`, `-Dnoxara.home=${home()}`, ...more],
  };
}
