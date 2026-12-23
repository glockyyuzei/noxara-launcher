/** The Java version Mojang ships with a Minecraft release. Null for snapshots and odd
 * version names; the launcher reads the exact one from Mojang when the game starts. */
export function javaForMinecraft(version: string): number | null {
  const parts = /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(version);
  if (!parts) return null;
  const [major, minor, patch] = [Number(parts[1]), Number(parts[2]), Number(parts[3] ?? 0)];
  if (major !== 1) return major >= 26 ? 25 : null; // versions are named after the year now
  if (minor >= 21 || (minor === 20 && patch >= 5)) return 21;
  if (minor >= 18) return 17;
  if (minor === 17) return 16;
  return 8;
}
