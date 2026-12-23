/**
 * Orchestrates a real launch: resolve version metadata, ensure client jar + libraries +
 * assets are present (downloading/verifying via noxara-core), pick a Java runtime, then
 * hand off to noxara-core's launch.start which spawns the JVM and streams output.
 *
 * Every phase reports real progress through the global activity system (the launch
 * itself, the file downloads, and any loader install that runs on first launch).
 */
import path from "node:path";
import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { earlierGames, stopEarlierGame } from "./running-games";
import { coreBridge, type CoreBridgeError } from "./core-bridge";
import { getDb } from "./database";
import { getActiveAccount, resolveMinecraftSession } from "./accounts";
import { carrySkinIntoInstance } from "./skins";
import { getSettings } from "./settings";
import { detectJava, ensureJavaRuntime, testJavaPath } from "./java";
import { ensureVersionAssetsAndLibraries } from "./game-files";
import { getFabricVersionDetail } from "./fabric";
import { getQuiltVersionDetail } from "./quilt";
import { installForge } from "./forge";
import { installNeoForge } from "./neoforge";
import { listInstances } from "./instances";
import { clientExit, clientOutput, prepareClient } from "./client";
import { startActivity, updateActivity, progressActivity, succeedActivity, failActivity } from "./activity";
import {
  presence,
  extractServerAddress, parsePlace, parseServerConnect,
  isServerDisconnect,
} from "./presence";
import { mojangJavaOptions } from "./java-options";
import { logger } from "./logger";
import type { GameOutputPayload } from "../../shared/types/ipc";

/** Maps an instance id to the activity that represents its launch, so game.started
 * can flip it to Completed exactly when the JVM actually comes up. */
const launchActivityByInstance = new Map<string, string>();
const launchRequests = new Set<string>();
const runningInstances = new Set<string>();

/** Instance ids the user explicitly stopped via killInstance. A killed process exits
 * non-zero, which the core reports as `crashed: true` — but an intentional stop is not
 * a crash. The set is consumed when the corresponding game.exit is forwarded so the
 * renderer never shows a false crash banner/toast for a stop the user requested. */
const userStoppedInstances = new Set<string>();

/** Records that the user asked to stop this instance (called by killInstance). */
function markUserStopped(instanceId: string): void {
  userStoppedInstances.add(instanceId);
}

/** True if `instanceId` was intentionally stopped (does not consume the marker —
 * the renderer forwarder in handlers.ts consumes it via takeUserStopped). */
function isUserStopped(instanceId: string): boolean {
  return userStoppedInstances.has(instanceId);
}

/** True if `instanceId` was intentionally stopped and the marker hasn't been consumed. */
export function takeUserStopped(instanceId: string): boolean {
  return userStoppedInstances.delete(instanceId);
}

coreBridge.on("game.started", (p: { instanceId: string }) => {
  runningInstances.add(p.instanceId);
  presence.onGameStarted(p.instanceId);
  const activityId = launchActivityByInstance.get(p.instanceId);
  if (activityId) {
    succeedActivity(activityId, { description: "Game started" });
    launchActivityByInstance.delete(p.instanceId);
  }
});

// Safety net: if a JVM exits without ever reporting game.started (spawn failure,
// instant crash, user kill before boot), the launch activity must still be finalized.
// Without this, an orphaned "launching" activity would keep the instance looking busy
// forever even though the process is gone.
coreBridge.on("game.exit", (p: { instanceId: string; code: number | null; crashed: boolean }) => {
  runningInstances.delete(p.instanceId);
  const advice = clientExit(p.instanceId, p.crashed && !isUserStopped(p.instanceId));
  if (advice) logger.warn("[client] the game closed before the menu showed", { instanceId: p.instanceId });
  presence.onGameExited(p.instanceId);
  const activityId = launchActivityByInstance.get(p.instanceId);
  if (!activityId) return;
  launchActivityByInstance.delete(p.instanceId);
  if (p.crashed && !isUserStopped(p.instanceId)) {
    failActivity(activityId, `Minecraft closed before it finished starting.${advice ? ` ${advice}` : ""}`);
  } else {
    succeedActivity(activityId, { description: "Game exited" });
  }
});

// A "Connecting to" log is only an attempt, not proof of a joined session.
// Without an authoritative join event, console output may clear server presence
// on disconnect but must not publish the attempted server as connected.
coreBridge.on("game.output", (p: GameOutputPayload) => {
  clientOutput(p.instanceId, p.line);
  // Noxara in the game says where the player really is. Then the last address the game tried is the right one.
  const place = parsePlace(p.line);
  if (place) return presence.onPlace(p.instanceId, place);
  const tried = p.line.includes("[CHAT]") ? null : parseServerConnect(p.line);
  if (tried) return presence.onServerTried(p.instanceId, tried.address);
  if (isServerDisconnect(p.line)) {
    presence.onServerDisconnected(p.instanceId);
  }
});

async function resolveJavaPath(
  instanceJavaPath: string | null,
  recommendedMajor: number,
  activityId: string,
  javaComponent: string | null
): Promise<string> {
  const settings = getSettings();
  const explicitPath = instanceJavaPath || (!settings.autoDetectJava ? settings.defaultJavaPath : "");
  if (explicitPath) {
    if (!fs.existsSync(explicitPath) || !(await testJavaPath(explicitPath))) {
      throw new Error(
        `The selected Java runtime at "${explicitPath}" is missing or not executable. ` +
          "Choose a working Java executable in the instance or launcher settings."
      );
    }
    return explicitPath;
  }

  const installs = await detectJava();
  const exact = installs.find((j) => j.majorVersion === recommendedMajor);
  if (exact) return exact.path;

  // Newer JVMs are not necessarily compatible with older games/loaders. Install
  // the requested major rather than treating it as a minimum.
  // No matching Java installed anywhere — automatically install Mojang's official
  // bundled runtime (same one the vanilla launcher ships) so the user can launch
  // without installing anything. Progress streams under the launch activity.
  progressActivity(activityId, {}, "downloading", { description: `Downloading Java ${recommendedMajor} runtime` });
  try {
    const managedPath = await ensureJavaRuntime(javaComponent ?? "", recommendedMajor, activityId);
    if (managedPath && fs.existsSync(managedPath)) {
      return managedPath;
    }
  } catch (err) {
    throw new Error(
      `No compatible Java was found and the automatic Java ${recommendedMajor} download failed: ` +
        `${err instanceof Error ? err.message : "unknown error"}`
    );
  }

  throw new Error(
    `No installed Java runtime matches Minecraft's requested Java ${recommendedMajor}. ` +
      `Open Java Manager to install one.`
  );
}

export async function launchInstance(instanceId: string, extraGameArgs?: string[]): Promise<{ started: boolean }> {
  if (launchRequests.has(instanceId) || launchActivityByInstance.has(instanceId) || runningInstances.has(instanceId) || earlierGames().includes(instanceId)) {
    throw new Error("This instance is already launching or running.");
  }
  // Reserve synchronously, including the interval before the core reports started.
  launchRequests.add(instanceId);
  try {
    return await prepareAndLaunchInstance(instanceId, extraGameArgs);
  } finally {
    launchRequests.delete(instanceId);
  }
}

async function prepareAndLaunchInstance(instanceId: string, extraGameArgs?: string[]): Promise<{ started: boolean }> {
  const db = getDb();
  const instance = db.prepare("SELECT * FROM instances WHERE id = ?").get(instanceId) as
    | {
        id: string;
        name: string;
        minecraft_version: string;
        loader: "vanilla" | "fabric" | "forge" | "neoforge" | "quilt";
        loader_version: string | null;
        instance_dir: string;
        java_path: string | null;
        min_ram_mb: number;
        max_ram_mb: number;
        jvm_args: string;
        game_args: string;
        launch_mode?: "standard" | "client";
      }
    | undefined;
  if (!instance) throw new Error(`instance ${instanceId} not found`);
  // Capture identity before any downloads/authentication can yield to account switching.
  const activeAccount = getActiveAccount();
  if (!activeAccount) throw new Error("No active account. Add a Microsoft account or offline profile first.");

  // Rich Presence: show "Launching Minecraft" for the whole (possibly long) pipeline —
  // downloads, loader installs, Java resolution. game.started/game.exit switch it to
  // gameplay / launcher presence via the handlers above.
  presence.onLaunchStart(instanceId, {
    instanceName: instance.name,
    minecraftVersion: instance.minecraft_version,
    loader: instance.loader,
    client: instance.launch_mode === "client",
    server: extractServerAddress(extraGameArgs),
  });

  // The launch activity doubles as the taskId for the file downloads, so the batch
  // progress events update this same record. Cancelling it aborts the in-flight
  // batch in noxara-core (RPC code "cancelled").
  const activityId = randomUUID();
  startActivity(activityId, {
    type: "instance",
    title: instance.name,
    instanceId: instance.id,
    description: "Preparing to launch",
    status: "preparing",
    control: {
      cancel: async () => {
        await coreBridge.call("downloads.cancel", { taskId: activityId }).catch(() => undefined);
      },
    },
  });
  updateActivity(activityId, { cancellable: true });
  launchActivityByInstance.set(instanceId, activityId);

  let launchDispatched = false;
  try {
    const manifest = await coreBridge.call<{ versions: { id: string }[] }>("mojang.getVersionManifest", {
      forceRefresh: false,
    });
    if (!manifest.versions.some((v) => v.id === instance.minecraft_version)) {
      throw new Error(`Unknown Minecraft version: ${instance.minecraft_version}`);
    }

    const { detail: vanillaDetail, recommendedJavaMajor } = await coreBridge.call<{
      detail: any;
      recommendedJavaMajor: number;
    }>("mojang.getVersionDetail", { versionId: instance.minecraft_version });

    let versionDetail: any = vanillaDetail;
    // The exact runtime component Mojang's version JSON requests (e.g. "java-runtime-21").
    // Loader-merged details inherit javaVersion from the vanilla base, so reading it
    // from the vanilla detail is authoritative for every loader path.
    const javaComponent =
      (vanillaDetail?.javaVersion as { component?: string } | undefined)?.component ?? null;

    // The menus are only a look: when they can't be prepared (no internet, for example), the
    // game starts as it is. When the player asked for Noxara Client, they get to see the reason.
    const noxara = async () => {
      const found = await prepareClient(instance, (description) => progressActivity(activityId, {}, "preparing", { description }));
      if (!found) return null;
      // A Vanilla instance gets Fabric for this start only. Its record stays Vanilla.
      progressActivity(activityId, {}, "preparing", { description: found.mode === "client" ? "Preparing Noxara Client" : "Preparing the Noxara menus" });
      ({ detail: versionDetail } = await getFabricVersionDetail(instance.minecraft_version, found.fabric));
      return found;
    };
    const client = await noxara().catch((err) => {
      if (instance.launch_mode === "client") throw err;
      logger.warn("[client] starting without the Noxara menus", { error: (err as Error).message });
      return null;
    });
    if (instance.loader === "fabric" && !client) {
      if (!instance.loader_version) {
        throw new Error("This instance has no Fabric Loader version recorded — try recreating it.");
      }
      progressActivity(activityId, {}, "preparing", { description: `Resolving Fabric ${instance.loader_version}` });
      ({ detail: versionDetail } = await getFabricVersionDetail(instance.minecraft_version, instance.loader_version));
    } else if (instance.loader === "quilt") {
      if (!instance.loader_version) {
        throw new Error("This instance has no Quilt Loader version recorded — try recreating it.");
      }
      progressActivity(activityId, {}, "preparing", { description: `Resolving Quilt ${instance.loader_version}` });
      ({ detail: versionDetail } = await getQuiltVersionDetail(instance.minecraft_version, instance.loader_version));
    } else if (instance.loader === "forge" || instance.loader === "neoforge") {
      if (!instance.loader_version) {
        throw new Error(
          `This instance has no ${instance.loader === "forge" ? "Forge" : "NeoForge"} version recorded — try recreating it.`
        );
      }
      // Forge/NeoForge's own installer tools need a real vanilla client jar to patch
      // against (the MINECRAFT_JAR token) and a working JVM to run in — resolve both
      // before running the installer pipeline. NeoForge's installer is Forge-derived
      // and shares the same processor/install_profile format.
      const nativesDir = path.join(instance.instance_dir, "natives");
      progressActivity(activityId, {}, "downloading", { description: "Downloading Minecraft files" });
      const { clientJarPath: vanillaClientJarPath } = await ensureVersionAssetsAndLibraries(
        vanillaDetail,
        nativesDir,
        activityId
      );
      const javaPathForInstall = await resolveJavaPath(instance.java_path, recommendedJavaMajor, activityId, javaComponent);

      const loaderName = instance.loader === "forge" ? "Forge" : "NeoForge";
      const loaderActivityId = randomUUID();
      startActivity(loaderActivityId, {
        type: "loader",
        title: loaderName,
        instanceId: instance.id,
        description: `Installing ${loaderName} ${instance.loader_version}`,
        status: "installing",
        control: {
          cancel: async () => {
            await coreBridge.call("downloads.cancel", { taskId: loaderActivityId }).catch(() => undefined);
          },
        },
      });
      updateActivity(loaderActivityId, { cancellable: true });
      try {
        const { detail } =
          instance.loader === "forge"
            ? await installForge(
                loaderActivityId,
                instance.minecraft_version,
                instance.loader_version,
                javaPathForInstall,
                vanillaClientJarPath,
                vanillaDetail
              )
            : await installNeoForge(
                loaderActivityId,
                instance.minecraft_version,
                instance.loader_version,
                javaPathForInstall,
                vanillaClientJarPath,
                vanillaDetail
              );
        succeedActivity(loaderActivityId, { description: `${loaderName} installed` });
        versionDetail = detail;
      } catch (err) {
        if (!isCancelledError(err)) {
          failActivity(loaderActivityId, err instanceof Error ? err.message : `${loaderName} install failed`);
        }
        throw err;
      }
    }

    progressActivity(activityId, {}, "downloading", { description: "Downloading Minecraft files" });
    const { clientJarPath, librariesDirPath, assetsDirPath } = await ensureVersionAssetsAndLibraries(
      versionDetail,
      path.join(instance.instance_dir, "natives"),
      activityId
    );
    progressActivity(activityId, {}, "verifying", { description: "Preparing launch" });

    const javaPath = await resolveJavaPath(instance.java_path, recommendedJavaMajor, activityId, javaComponent);
    const account = await resolveMinecraftSession(activeAccount.id);

    db.prepare("UPDATE instances SET last_played_at = ? WHERE id = ?").run(new Date().toISOString(), instanceId);

    // Offline accounts with a selected skin carry that PNG into the game directory on
    // every launch so the skin actually accompanies the profile the game uses — the
    // file is verified byte-for-byte after the copy and persists in the instance until
    // the next launch overwrites it. Best-effort: a skin problem must never block the
    // game from starting, so a failure here is logged, not thrown.
    if (activeAccount.kind === "offline") {
      const carried = carrySkinIntoInstance(activeAccount.id, instance.instance_dir);
      if (carried.ok) {
        logger.debug("[launch] carried offline skin", { pngPath: carried.pngPath });
      } else if (carried.reason) {
        logger.debug("[launch] offline skin not carried", { reason: carried.reason });
      }
    }

    const settings = getSettings();
    const ownJava = instance.jvm_args ? instance.jvm_args.split(/\s+/).filter(Boolean) : [];
    // Set the "launching" state BEFORE handing off to the core. Doing it after the
    // await races with game.started (which completes the activity) — if the response
    // and the started event arrive in the same stdout chunk, the activity could be
    // completed first and this later call would (pre-guard) resurrect it into a stuck
    // "launching" state even after the game closed.
    progressActivity(activityId, {}, "launching", { description: "Launching Minecraft" });
    launchDispatched = true;
    const result = await coreBridge.call<{ started: boolean }>("launch.start", {
      instance: {
        instance_id: instance.id,
        instance_dir: instance.instance_dir,
        natives_dir: path.join(instance.instance_dir, "natives"),
        libraries_dir: librariesDirPath,
        assets_dir: assetsDirPath,
        client_jar: clientJarPath,
        java_path: javaPath,
        min_ram_mb: instance.min_ram_mb,
        max_ram_mb: instance.max_ram_mb,
        extra_jvm_args: [...mojangJavaOptions(vanillaDetail, ownJava, instance.max_ram_mb), ...ownJava, ...(client?.jvmArgs ?? [])],
        extra_game_args: [
          ...(instance.game_args ? instance.game_args.split(/\s+/).filter(Boolean) : []),
          ...(extraGameArgs ?? []),
        ],
        width: settings.launchWidth,
        height: settings.launchHeight,
      },
      account: {
        username: account.username,
        uuid: account.uuid,
        access_token: account.accessToken,
        user_type: account.userType,
      },
      versionDetail,
    });
    return result;
  } catch (err) {
    if (launchDispatched && err instanceof Error && (err as CoreBridgeError).code === "timeout") {
      // A bridge timeout does not cancel the native launch. Keep its reservation
      // and presence until game.started/game.exit establishes the actual outcome.
      // Those events may already have arrived before the RPC timed out.
      if (launchActivityByInstance.get(instanceId) === activityId) {
        updateActivity(activityId, {
          description: "Launch response timed out; waiting for the game to start or exit",
          cancellable: false,
        });
      }
      throw Object.assign(new Error(
        "The launch response timed out. Minecraft may still be starting; wait for it to start or exit before launching again."
      ), { code: "timeout" });
    }
    presence.onLaunchFailed(instanceId);
    if (!isCancelledError(err)) {
      failActivity(activityId, err instanceof Error ? err.message : "Launch failed");
    }
    launchActivityByInstance.delete(instanceId);
    throw err;
  }
}

/** True when a core operation was deliberately cancelled (RPC code "cancelled") — in
 * that case the activity was already marked cancelled by cancelActivity, so services
 * must not flip it to failed a moment later. */
function isCancelledError(err: unknown): boolean {
  return err instanceof Error && (err as CoreBridgeError).code === "cancelled";
}

/** The set of instance ids whose Minecraft process is still alive on the Rust side. */
export async function listRunningInstances(): Promise<string[]> {
  const result = await coreBridge.call<{ running: string[] }>("launch.running");
  return [...new Set([...(result.running ?? []), ...earlierGames()])];
}

/** Terminates the tracked Minecraft process for an instance, if one is running. */
export async function killInstance(instanceId: string): Promise<void> {
  const instance = listInstances().find((i) => i.id === instanceId);
  const activityId = randomUUID();
  startActivity(activityId, {
    type: "instance",
    title: instance?.name ?? "Instance",
    instanceId,
    description: "Stopping instance",
    status: "stopping",
  });
  // The core can emit game.exit before replying to launch.stop.
  markUserStopped(instanceId);
  try {
    const stopped =
      (await stopEarlierGame(instanceId)) ||
      (await coreBridge.call<{ stopped: boolean }>("launch.stop", { instanceId })).stopped;
    if (!stopped) userStoppedInstances.delete(instanceId);
    succeedActivity(activityId, { description: "Instance stopped" });
  } catch (err) {
    userStoppedInstances.delete(instanceId);
    failActivity(activityId, err instanceof Error ? err.message : "Failed to stop instance");
    throw err;
  }
}
