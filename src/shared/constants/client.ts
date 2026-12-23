/** What the launcher knows about Noxara in the game. client/build.mjs fills in the hash. */
import build from "./client-build.json";
import type { InstanceRecord } from "../types/ipc";

export interface ClientBuild { version: string; file: string; sha256: string; fabric: string }
export const CLIENT_BUILDS: Record<string, ClientBuild> = build;
/** Older Fabric versions cannot load the client from its own folder. */
export const OLDEST_FABRIC = "0.19.0";

/** Made by others. The launcher gets them from Modrinth for each player, see services/speed-mods.ts. */
export const SPEED_MODS = [
  { id: "sodium", name: "Sodium", project: "AANobbMI" },
  { id: "lithium", name: "Lithium", project: "gvQqBUqZ" },
  { id: "ferritecore", name: "FerriteCore", project: "uXXizFIs" },
  { id: "immediatelyfast", name: "ImmediatelyFast", project: "5ZwdcRci" },
  { id: "badoptimizations", name: "BadOptimizations", project: "g96Z4WVZ" },
] as const;

/** Why this instance cannot use Noxara in the game, or null when it can. */
export function clientProblem(instance: Pick<InstanceRecord, "minecraftVersion" | "loader">): string | null {
  const versions = Object.keys(CLIENT_BUILDS);
  if (!Object.hasOwn(CLIENT_BUILDS, instance.minecraftVersion)) return `Noxara Client works on Minecraft ${versions.join(", ")} for now`;
  if (instance.loader !== "vanilla" && instance.loader !== "fabric") return "Noxara Client needs a Vanilla or Fabric instance";
  return null;
}

export function olderThan(a: string, b: string): boolean {
  const x = a.split(/[.+-]/).map(Number), y = b.split(/[.+-]/).map(Number);
  for (let i = 0; i < 3; i += 1) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0);
  return false;
}
