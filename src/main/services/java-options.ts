/**
 * Mojang puts the best Java options for each Minecraft version into its version file ("default-user-jvm").
 * Without them the game runs with Java's own choice, which stutters more and can be slower than the official launcher.
 */
import os from "node:os";

type Rule = { action?: string; os?: { name?: string; arch?: string; versionRange?: { min?: string; max?: string } } };
type Entry = string | { rules?: Rule[]; value?: string | string[] };

const NAMES: Partial<Record<NodeJS.Platform, string>> = { win32: "windows", darwin: "osx", linux: "linux" };
/** Zero needs room to work while the game runs. With less memory Java's own choice is the safer one. */
const ZGC_MB = 3072;
/** Only options that tune Java. Everything else in the file is ignored, also when the file was changed. */
const TUNING = /^-XX:(?:[+-][A-Za-z0-9]+|[A-Za-z0-9]+=[A-Za-z0-9]+)$/;
const COLLECTOR = /^-XX:[+-]Use\w*GC$/;

function compare(a: string, b: string): number {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}
function fits(rule: Rule, platform: NodeJS.Platform, arch: string, release: string): boolean {
  const { name, arch: wanted, versionRange } = rule.os ?? {};
  if (name && name !== NAMES[platform]) return false;
  if (wanted && wanted !== arch) return false;
  if (versionRange?.min && compare(release, versionRange.min) < 0) return false;
  return !(versionRange?.max && compare(release, versionRange.max) >= 0);
}
/** Like Mojang: the last rule that fits decides, and nothing fits means no. */
function allowed(rules: Rule[] | undefined, platform: NodeJS.Platform, arch: string, release: string): boolean {
  if (!rules?.length) return true;
  let yes = false;
  for (const r of rules) if (fits(r, platform, arch, release)) yes = r.action === "allow";
  return yes;
}

/** The options for this PC. The memory stays the launcher's, and what the player wrote always wins. */
export function mojangJavaOptions(detail: unknown, own: string[], maxRamMb: number, pc = { platform: process.platform, arch: process.arch as string, release: os.release() }): string[] {
  const list = (detail as { arguments?: Record<string, unknown> } | null)?.arguments?.["default-user-jvm"];
  if (!Array.isArray(list)) return [];
  let out: string[] = [];
  for (const e of list as Entry[]) {
    if (typeof e === "string") out.push(e);
    else if (e && allowed(e.rules, pc.platform, pc.arch, pc.release)) out.push(...(Array.isArray(e.value) ? e.value : [e.value ?? ""]));
  }
  out = out.filter((o) => typeof o === "string" && TUNING.test(o));
  const ownCollector = own.some((o) => COLLECTOR.test(o));
  if (ownCollector || (out.includes("-XX:+UseZGC") && maxRamMb < ZGC_MB)) out = out.filter((o) => !COLLECTOR.test(o) && !/^-XX:(?:G1|MaxGCPause)/.test(o));
  const names = new Set(own.map((o) => o.replace(/^-XX:[+-]?/, "").split("=")[0]));
  out = out.filter((o) => !names.has(o.replace(/^-XX:[+-]?/, "").split("=")[0]));
  // Another Java than Mojang's may not know one of them. It must start anyway.
  return out.length ? ["-XX:+IgnoreUnrecognizedVMOptions", ...out] : [];
}
