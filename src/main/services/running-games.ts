/**
 * Remembers which games are running in a small file, so a launcher that was closed and
 * opened again still knows about them. Without it the same instance could be started
 * twice, or deleted and restored while the game is using it.
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { rootDir } from "../filesystem/paths";
import { coreBridge } from "./core-bridge";

const CHECK_MS = 5_000;

/** Games started now, by instance id. Written to disk. */
const pids = new Map<string, number>();
/** Games from before this start of the launcher. noxara-core doesn't know these. */
const earlier = new Map<string, number>();
let timer: NodeJS.Timeout | null = null;

function file(): string {
  return path.join(rootDir(), "running-games.json");
}

function save(): void {
  try {
    fs.writeFileSync(file(), JSON.stringify(Object.fromEntries([...earlier, ...pids])));
  } catch {
    // Only matters after a restart.
  }
}

/** The number can belong to another program by now, so check that it is Java. */
export function isJavaProcess(pid: number): Promise<boolean> {
  if (!Number.isSafeInteger(pid) || pid <= 0) return Promise.resolve(false);
  const [command, args] =
    process.platform === "win32"
      ? [path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tasklist.exe"), ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"]]
      : ["ps", ["-p", String(pid), "-o", "comm="]];
  return new Promise((resolve) => {
    execFile(command as string, args as string[], { windowsHide: true, timeout: 10_000 }, (err, out) =>
      resolve(!err && /\bjavaw?\b/i.test(out))
    );
  });
}

async function checkEarlier(): Promise<void> {
  for (const [instanceId, pid] of [...earlier]) {
    if (await isJavaProcess(pid)) continue;
    earlier.delete(instanceId);
    save();
    coreBridge.emit("game.exit", { instanceId, code: 0, crashed: false });
  }
  if (earlier.size === 0 && timer) {
    clearInterval(timer);
    timer = null;
  }
}

coreBridge.on("game.started", (p: { instanceId: string; pid?: number }) => {
  if (!p.pid) return;
  pids.set(p.instanceId, p.pid);
  save();
});
coreBridge.on("game.exit", (p: { instanceId: string }) => {
  if (pids.delete(p.instanceId)) save();
});

/** Looks for games that kept running while the launcher was closed. */
export async function findEarlierGames(): Promise<void> {
  let saved: Record<string, number> = {};
  try {
    saved = JSON.parse(fs.readFileSync(file(), "utf-8"));
  } catch {
    return;
  }
  for (const [instanceId, pid] of Object.entries(saved ?? {})) {
    if (!pids.has(instanceId) && (await isJavaProcess(pid))) earlier.set(instanceId, pid);
  }
  save();
  if (earlier.size > 0 && !timer) {
    timer = setInterval(() => void checkEarlier(), CHECK_MS);
    timer.unref();
  }
}

export function earlierGames(): string[] {
  return [...earlier.keys()];
}

/** Stops a game from before the restart. False when it isn't one of those. */
export async function stopEarlierGame(instanceId: string): Promise<boolean> {
  const pid = earlier.get(instanceId);
  if (pid === undefined) return false;
  if (await isJavaProcess(pid)) process.kill(pid);
  await checkEarlier();
  return true;
}
