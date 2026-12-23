import type { DiscordServerPrivacy } from "./types/ipc";

/** The only server-to-presence display decision. Fail closed for IPs and malformed input. */
export function discordServerLabel(input: unknown, privacy: DiscordServerPrivacy = "domain"): string {
  const generic = "Playing multiplayer";
  if (privacy !== "domain" || typeof input !== "string") return generic;
  const value = input.trim();
  if (!value || value.length > 2048 || /[\s\\@\[\]]/.test(value) || value.startsWith("/")) return generic;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`);
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (url.username || url.password || host.length > 253 || host.includes(":") || /(?:\d{1,3}\.){3}\d{1,3}/.test(host)) return generic;
    if (host === "localhost" || host.endsWith(".localhost")) return generic;
    const labels = host.split(".");
    if (labels.length < 2 || !/^[a-z]{2,63}$/.test(labels.at(-1)!)) return generic;
    if (!labels.every((label) => /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/.test(label))) return generic;
    return `Playing on ${host}`;
  } catch { return generic; }
}

// Server values stay in memory only, so log sanitization can also catch later arbitrary
// messages about the same domain (without destroying Java package/class names).
const privateAddresses = new Set<string>();
export function rememberServerAddress(value: string): void {
  const label = discordServerLabel(value);
  if (label.startsWith("Playing on ")) privateAddresses.add(label.slice("Playing on ".length));
}

/** Sanitizes launcher-owned diagnostics; it cannot control files written by Minecraft/mods. */
export function redactLogText(value: string): string {
  let text = value
    .replace(/\b(?:(?:Setting user|Logged in as)\s*[:=]?|Username\s*[:=])\s*[^\s,;]+/gi, "[username redacted]")
    .replace(/\b(?:Connecting to|Connected to|Disconnected from)(?: host)?[^\r\n]*/gi, "[server connection redacted]")
    .replace(/\bBearer\s+[^\s"']+/gi, "Bearer [REDACTED]")
    .replace(/\b(access[_-]?token|refresh[_-]?token|client[_-]?secret|password|device[_-]?code)\b["']?\s*[:=]\s*["']?[^\s,"'}]+/gi, "$1=[REDACTED]")
    .replace(/\beyJ[A-Za-z\d_-]+\.[A-Za-z\d_-]+\.[A-Za-z\d_-]+\b/g, "[REDACTED]")
    .replace(/(?<![a-z])[a-z]:[\\/][^\r\n"'<>|]*/gi, "[local path]")
    .replace(/\/(?:Users|home)\/[^\r\n"'<>]*/g, "[user path]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, "[IP]")
    .replace(/\[[a-f\d:.%]+\](?::\d+)?/gi, "[IP]")
    .replace(/(?<![\w])(?:[a-f\d]{0,4}:){2,}[a-f\d:.%]+/gi, "[IP]")
    .replace(/\blocalhost(?::\d+)?\b/gi, "[host]")
    .replace(/\b[a-z][a-z\d+.-]*:\/\/[^\s"'<>]+/gi, "[URL]");
  for (const address of privateAddresses) {
    text = text.replace(new RegExp(address.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "[server]");
  }
  return text;
}
