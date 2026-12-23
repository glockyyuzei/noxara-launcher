/**
 * Decides what Discord shows. This is the only module that does; the renderer never talks to Discord.
 *
 *   Noxara is open             -> "In the launcher"
 *   an instance starts         -> "Minecraft 26.3 • Noxara Client", "Starting the game"
 *   the game runs              -> the same first line, and below it where the player is
 *   the game closed            -> back to the launcher, or to another game that still runs
 *
 * Where the player is comes from Noxara inside the game (it writes "@noxara at world"). A "Connecting to" line
 * alone is only an attempt. Without Noxara in the game (Forge, old versions) the second line just says "Playing".
 * Nothing here throws: without Discord it only keeps its lists.
 */
import { discordRpc, type DiscordActivity, type Place } from "./discord-rpc";
import { rememberServerAddress } from "../../shared/privacy";
import type { DiscordServerPrivacy } from "../../shared/types/ipc";
import { NOXARA_SITE } from "../../shared/constants/site";

/** The slice of the Discord client the controller needs — injected so tests can use a
 * fake instead of touching a real socket. */
export interface PresenceTarget {
  setEnabled(enabled: boolean): void;
  setActivity(activity: DiscordActivity): void;
}

/** Non-secret info we already know about a launch, used to describe it on Discord. */
export interface LaunchSessionInfo {
  instanceName: string;
  minecraftVersion: string;
  loader: string;
  /** Started as Noxara Client. */
  client?: boolean;
  /** Resolved from the `--server` game arg when the user joined a server on launch. */
  server?: string;
}

interface RunningSession {
  instanceId: string;
  info: LaunchSessionInfo;
  /** Epoch ms the JVM actually came up (game.started) — the real session start. */
  startedAt: number;
}

const LOOK_AGAIN = 5 * 60_000;

export class PresenceController {
  private enabled = false;
  private privacy: DiscordServerPrivacy = "domain";
  private launching = new Map<string, LaunchSessionInfo>();
  private sessions = new Map<string, RunningSession>();
  private places = new Map<string, Place>();
  /** The last address the game tried to reach, per instance. Only shown once the game says it is on a server. */
  private tried = new Map<string, string>();
  private readonly opened = Date.now();
  private pictures = false;
  private asked = 0;

  constructor(private target: PresenceTarget = discordRpc, private look: () => Promise<boolean> = picturesOnline) {}

  setPrivacy(privacy: DiscordServerPrivacy): void {
    this.privacy = privacy;
    if (privacy === "disabled") this.stop();
    else this.refresh();
  }

  /** Enables presence and immediately pushes whatever activity is correct now. */
  start(): void {
    if (this.enabled || this.privacy === "disabled") return;
    this.enabled = true;
    this.asked = 0;
    this.target.setEnabled(true);
    this.refresh();
  }

  /** Disables presence and drops the Discord connection (presence clears on the pipe
   * closing). Session bookkeeping survives so re-enabling restores the right state. */
  stop(): void {
    this.enabled = false;
    this.target.setEnabled(false);
  }

  /** A real launch pipeline started for an instance. */
  onLaunchStart(instanceId: string, info: LaunchSessionInfo): void {
    if (info.server) rememberServerAddress(info.server);
    this.launching.delete(instanceId);
    this.launching.set(instanceId, { ...info });
    this.refresh();
  }

  /** The launch pipeline failed before the JVM ever came up. */
  onLaunchFailed(instanceId: string): void {
    if (this.launching.delete(instanceId)) {
      this.forget(instanceId);
      this.refresh();
    }
  }

  /** The core reported the Minecraft JVM actually started. */
  onGameStarted(instanceId: string): void {
    if (this.sessions.has(instanceId)) return;
    const info = this.launching.get(instanceId);
    this.launching.delete(instanceId);
    this.sessions.set(instanceId, {
      instanceId,
      info: info ?? { instanceName: "Minecraft", minecraftVersion: "", loader: "" },
      startedAt: Date.now(),
    });
    this.refresh();
  }

  /** The game tries to reach a server. Kept to itself until it is really there. */
  onServerTried(instanceId: string, server: string): void {
    if (!server) return;
    rememberServerAddress(server);
    this.tried.set(instanceId, server);
  }

  /** Noxara in the game said where the player is. */
  onPlace(instanceId: string, place: Place): void {
    if (this.places.get(instanceId) === place) return;
    this.places.set(instanceId, place);
    if (place !== "server") this.tried.delete(instanceId);
    this.refresh();
  }

  /** The connection was lost. The game shows a message for it, so the player is in the menus. */
  onServerDisconnected(instanceId: string): void {
    if (this.places.get(instanceId) === "server") this.onPlace(instanceId, "menu");
  }

  /** Minecraft exited — return to the launcher presence (or another running session). */
  onGameExited(instanceId: string): void {
    this.sessions.delete(instanceId);
    this.forget(instanceId);
    this.launching.delete(instanceId);
    this.refresh();
  }

  private forget(instanceId: string): void {
    this.places.delete(instanceId);
    this.tried.delete(instanceId);
  }

  private refresh(): void {
    if (!this.enabled) return;
    this.target.setActivity({ ...this.now(), pictures: this.pictures });
    this.findPictures();
  }

  /** Asks the website for the pictures until they are there, at most every five minutes. */
  private findPictures(): void {
    if (this.pictures || Date.now() - this.asked < LOOK_AGAIN) return;
    this.asked = Date.now();
    const later = () => { setTimeout(() => { if (this.enabled) this.findPictures(); }, LOOK_AGAIN + 1000).unref?.(); };
    void this.look().then((yes) => { if (yes) { this.pictures = true; this.refresh(); } else later(); }, later);
  }

  private now(): DiscordActivity {
    const launch = [...this.launching.values()].pop();
    if (launch) return { place: "starting", ...about(launch) };
    const session = [...this.sessions.values()].pop();
    if (!session) return { place: "launcher", start: this.opened };
    return {
      place: this.places.get(session.instanceId) ?? "game",
      ...about(session.info),
      server: this.tried.get(session.instanceId),
      hideServer: this.privacy !== "domain",
      start: session.startedAt,
    };
  }
}
/** Never the name of the instance: players write anything in there. */
const about = (i: LaunchSessionInfo) => ({ minecraftVersion: i.minecraftVersion, loader: i.loader, client: i.client === true });

/** The pictures are on the website. As long as it is not online with them, Discord gets the texts only. */
async function picturesOnline(): Promise<boolean> {
  const res = await fetch(`${NOXARA_SITE}/discord/launcher.png`, { method: "HEAD", redirect: "error", signal: AbortSignal.timeout(8000) });
  return res.ok && res.headers.get("content-type") === "image/png";
}

/** "@noxara at menu", "world" or "server", written by Noxara in the game. The start is checked, so a chat message can't say it. */
export function parsePlace(line: string): Place | null {
  return (/(?:^|\[STDOUT\]: )@noxara at (menu|world|server)\s*$/.exec(line)?.[1] as Place | undefined) ?? null;
}

export const presence = new PresenceController();

/** Parses the `--server` address out of the extra game args the renderer passes on a
 * server launch (legacy callers append `--server <address> [--port <port>]`). Returns
 * undefined when the user launched plain singleplayer. */
export function extractServerAddress(extraGameArgs?: string[]): string | undefined {
  if (!extraGameArgs) return undefined;
  const index = extraGameArgs.indexOf("--server");
  const address = index >= 0 ? extraGameArgs[index + 1] : undefined;
  return address && address.trim() ? address.trim() : undefined;
}

/** A target parsed out of the game's own console output when it connects to a server. */
export interface ServerTarget {
  address: string;
  port: number;
}

/** Matches Minecraft's client log line for connecting to a server. Both formats the
 * game uses across versions:
 *   [Netty Client IO #1/INFO]: Connecting to play.hypixel.net, 25565      (<= 1.19.2)
 *   [Netty Client IO #1/INFO]: Connecting to play.hypixel.net:25565       (1.19.3+)
 *   [Netty Client IO #0/INFO]: Connecting to host "play.hypixel.net"      (quoted form)
 */
const CONNECT_RE = /Connecting to (?:host )?(.+)$/i;

export function parseServerConnect(line: string): ServerTarget | null {
  const match = line.match(CONNECT_RE);
  if (!match) return null;
  // Strip surrounding quotes/brackets handled below; trim accidental whitespace.
  const raw = match[1].trim().replace(/^["']|["']$/g, "").trim();
  if (!raw) return null;

  // IPv6 bracket form: [2001:db8::1]:25565
  if (raw.startsWith("[")) {
    const end = raw.indexOf("]");
    if (end > 1) {
      const port = parseTrailingPort(raw.slice(end + 1));
      return { address: raw.slice(1, end), port };
    }
    return null;
  }

  const colon = raw.lastIndexOf(":");
  if (colon > 0) {
    const port = parsePort(raw.slice(colon + 1));
    if (port !== null) return { address: raw.slice(0, colon), port };
  }

  // Comma form: play.hypixel.net, 25565
  const comma = raw.indexOf(",");
  if (comma > 0) {
    const port = parsePort(raw.slice(comma + 1).trim());
    if (port !== null) return { address: raw.slice(0, comma).trim(), port };
  }

  return { address: raw, port: 25565 };
}

function parseTrailingPort(rest: string): number {
  const match = rest.match(/^:(\d{1,5})$/);
  return match ? Number(match[1]) : 25565;
}

function parsePort(value: string): number | null {
  const port = Number(value);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : null;
}

/** True when a game log line means the player is no longer on a multiplayer server:
 * a dropped/kicked connection, or a singleplayer world loading up (the integrated
 * server starting). Returning to the title screen or another server is handled by the
 * next connect/startup line, so these are best-effort clear signals. */
export function isServerDisconnect(line: string): boolean {
  return /Connection lost|Disconnected from|Starting integrated minecraft server/i.test(line);
}
