/**
 * The servers the launcher may talk to. fetchWithTimeout checks every address and
 * every redirect against these lists. noxara-core has its own list in net.rs.
 */
import { blocked } from "./log";

/** Where .mrpack files may point, from Modrinth's own format rules. */
export const PACK_HOSTS = ["cdn.modrinth.com", "github.com", "raw.githubusercontent.com", "gitlab.com"];
/** GitHub sends release downloads to one of these. */
export const PACK_REDIRECT_HOSTS = [
  ...PACK_HOSTS,
  "objects.githubusercontent.com",
  "release-assets.githubusercontent.com",
];
export const MODRINTH_FILE_HOSTS = ["cdn.modrinth.com", "cdn-raw.modrinth.com"];
export const CURSEFORGE_HOSTS = ["www.curseforge.com", ".forgecdn.net"];

export const LAUNCHER_HOSTS = [
  "api.modrinth.com",
  ...MODRINTH_FILE_HOSTS,
  ".mojang.com",
  ".minecraft.net",
  "api.minecraftservices.com",
  "login.microsoftonline.com",
  "user.auth.xboxlive.com",
  "xsts.auth.xboxlive.com",
  "crafatar.com",
];

let allowLoopback = false;
/** Unit tests run their own small server on this computer. */
export function allowLoopbackForTests(): void {
  allowLoopback = true;
}

let devSite = "";
/** Only while developing: the website running on this computer. */
export function allowDevSite(origin: string): void {
  devSite = origin;
}

/** A dot in front means the domain and everything under it. */
export function hostAllowed(host: string, hosts: readonly string[]): boolean {
  const name = host.toLowerCase();
  return hosts.some((h) => (h.startsWith(".") ? name === h.slice(1) || name.endsWith(h) : name === h));
}

export function checkUrl(input: string | URL, hosts: readonly string[] = LAUNCHER_HOSTS): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw blocked("blocked-host", "Refused to open an invalid address");
  }
  if (allowLoopback && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) return url;
  if (devSite && url.origin === devSite && hostAllowed(url.hostname, hosts)) return url;
  // Mojang still lists skin images with http.
  if (url.protocol === "http:" && url.hostname === "textures.minecraft.net") url.protocol = "https:";
  if (url.protocol !== "https:" || url.port || url.username || url.password || !hostAllowed(url.hostname, hosts)) {
    throw blocked("blocked-host", `Refused to connect to ${url.hostname || "an unknown address"}`);
  }
  return url;
}
