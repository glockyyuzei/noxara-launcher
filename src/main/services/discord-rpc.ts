/**
 * Minimal Discord Rich Presence client that speaks Discord's local IPC protocol over a
 * named pipe (Windows) or unix socket (macOS/Linux) — no native modules, no network.
 *
 * The Discord *application id* comes from the `NOXARA_DISCORD_APP_ID` environment
 * variable, falling back to the baked-in `DISCORD_APP_ID` constant. Application ids
 * are public (never secrets); the env var lets every fork override it with its own
 * Discord application. If no id resolves at all the client simply stays disconnected
 * and every call is a silent no-op, so Discord can never become a dependency for
 * launching Minecraft.
 *
 * Protocol (the same one discord-rpc / discord-rich-presence implement):
 *   frame  = u32 LE opcode | u32 LE length | JSON payload
 *   op 0   HANDSHAKE { v, client_id }            (client -> server)
 *   op 1   FRAME     commands / DISPATCH events  (both ways)
 *   op 2   CLOSE
 *   op 3   PING                                  (server -> client, must answer PONG)
 *   op 4   PONG
 *
 * Reconnection is automatic with capped exponential backoff; any failure is logged at
 * debug level and never thrown, so Rich Presence can never crash or block Noxara.
 */
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { logger } from "./logger";
import { DISCORD_APP_ID } from "../../shared/constants/discord";
import { NOXARA_SITE } from "../../shared/constants/site";
import { discordServerLabel } from "../../shared/privacy";

const APP_ID = process.env.NOXARA_DISCORD_APP_ID ?? process.env.YUZEI_DISCORD_APP_ID ?? DISCORD_APP_ID;

/** Discord exposes up to 10 pipes; apps already holding a lower one push us higher. */
const PIPE_LIMIT = 9;
const BASE_RETRY_MS = 2_000;
const MAX_RETRY_MS = 30_000;
const MAX_FRAME_BYTES = 64 * 1024;

enum Opcode {
  Handshake = 0,
  Frame = 1,
  Close = 2,
  Ping = 3,
  Pong = 4,
}

/** Where the player is. "game" means the game runs, but nothing said where. */
export type Place = "launcher" | "starting" | "game" | "menu" | "world" | "server";
export type Dimension = "overworld" | "nether" | "end" | "other";
export type Mode = "survival" | "creative" | "adventure" | "spectator" | "hardcore";
/** What Noxara in the game says about the place. Only words from these lists and the number of the day. */
export interface Spot { place: Place; dimension?: Dimension; night?: boolean; mode?: Mode; day?: number }
/** What Discord may know. The texts are made here in buildPresencePayload, so nobody can pass one in. */
export interface DiscordActivity extends Partial<Spot> {
  minecraftVersion?: string;
  loader?: string;
  /** Started with Noxara Client. */
  client?: boolean;
  /** Only used with place "server". Shown only when it is a plain domain. */
  server?: string;
  hideServer?: boolean;
  /** Epoch ms the activity started. Discord counts up from it. */
  start?: number;
  /** The pictures on the website answered. Discord shows a hole for a picture that does not exist. */
  pictures?: boolean;
}

/** Format only recognized version/loader identifiers, never user-assigned names. */
export function minecraftSessionLabel(activity: Pick<DiscordActivity, "minecraftVersion" | "loader">): string {
  // Only recognized Minecraft identifiers, never instance names, paths or arbitrary metadata.
  const version = /^(?:1\.\d{1,2}(?:\.\d{1,2})?(?:-(?:pre|rc)\d{1,2})?|\d{2}w\d{2}[a-z]|(?:2[6-9]|[3-9]\d)\.\d{1,2}(?:\.\d{1,2})?)$/.test(activity.minecraftVersion ?? "")
    ? activity.minecraftVersion : undefined;
  const loaders: Record<string, string> = { vanilla: "Vanilla", fabric: "Fabric", forge: "Forge", neoforge: "NeoForge", quilt: "Quilt" };
  const loader = Object.hasOwn(loaders, activity.loader ?? "") ? loaders[activity.loader!] : undefined;
  return version ? `${version}${loader ? ` • ${loader}` : ""}` : "Minecraft";
}

/** Small moving islands. A new set gets a new folder, because Discord keeps a picture by its address. */
export const PICTURES = `${NOXARA_SITE}/discord/v2`;
const DIMENSIONS: Record<Dimension, string> = { overworld: "the Overworld", nether: "the Nether", end: "the End", other: "another dimension" };
const MODES: Record<Mode, string> = { survival: "Survival", creative: "Building", adventure: "Adventure", spectator: "Watching", hardcore: "Hardcore" };
const from = <T,>(list: Record<string, T>, key: unknown): T | undefined => (typeof key === "string" && Object.hasOwn(list, key) ? list[key] : undefined);

/** The island follows the player: day and night, the Nether, the End. Returns the picture and the text for the mouse. */
function islandFor(activity: DiscordActivity): [string, string] {
  const { place, dimension, night } = activity;
  if (place === "launcher") return ["launcher", "Noxara Launcher"];
  if (place === "starting") return ["starting", "On the way"];
  if (place === "menu") return ["menu", "Main menu"];
  if (dimension === "nether") return ["nether", "The Nether"];
  if (dimension === "end") return ["end", "The End"];
  if (place === "server") return ["server", "Multiplayer"];
  if (place === "world" && dimension !== "other") return night ? ["night", "The Overworld at night"] : ["day", "The Overworld by day"];
  return ["game", "Minecraft"];
}

/** Final allowlist: fixed texts, a checked version, a known loader and a checked domain. Never names, paths, party info or join secrets. */
export function buildPresencePayload(activity: DiscordActivity): Record<string, unknown> {
  const place = activity.place;
  if (place !== "launcher" && place !== "starting" && place !== "game" && place !== "menu" && place !== "world" && place !== "server") return {};
  const [version, loader] = minecraftSessionLabel(activity).split(" • ");
  const client = activity.client === true, game = version === "Minecraft" ? "Minecraft" : `Minecraft ${version}`;
  const label = !client && loader && loader !== "Vanilla" ? `${game} • ${loader}` : game;
  const where = from(DIMENSIONS, activity.dimension), mode = from(MODES, activity.mode), day = activity.day;
  const days = typeof day === "number" && Number.isInteger(day) && day > 0 && day < 1_000_000 ? `Day ${day}` : null;
  const server = discordServerLabel(activity.server, activity.hideServer ? "hide" : "domain");
  const [details, state] = place === "launcher" ? ["On the home island", "Choosing the next world"]
    : place === "starting" ? [`Flying to ${game}`, "Taking off"]
    : place === "menu" ? ["At the main menu", label]
    : place === "world" ? [where && mode ? `${mode} in ${where}` : "Singleplayer", days ? `${days} • ${label}` : label]
    : place === "server" ? [server.startsWith("Playing on ") ? server.replace("Playing on", "On") : "On a server", activity.dimension === "nether" || activity.dimension === "end" ? `In ${where} • ${label}` : label]
    : ["In the game", label];
  const start = activity.start, [picture, hover] = islandFor(activity);
  return {
    type: 0,
    name: client ? "Noxara Client" : "Noxara",
    // The member list then says what the player does and not only the name of the launcher.
    status_display_type: place === "launcher" ? 0 : 2,
    details, state,
    ...(typeof start === "number" && Number.isFinite(start) && start > 0 ? { timestamps: { start } } : {}),
    ...(activity.pictures === true ? {
      assets: {
        large_image: `${PICTURES}/${picture}.webp`, large_text: hover, large_url: NOXARA_SITE,
        // The launcher already shows the logo in the big picture.
        ...(place === "launcher" ? {} : { small_image: `${PICTURES}/logo.png`, small_text: "Noxara Launcher", small_url: NOXARA_SITE }),
      },
      buttons: [{ label: "Get Noxara", url: NOXARA_SITE }, { label: "See the cloaks", url: `${NOXARA_SITE}/wardrobe` }],
    } : {}),
  };
}

class DiscordRpcClient {
  private socket: net.Socket | null = null;
  private enabled = false;
  private ready = false;
  private accepted: boolean | null = null;
  private buffer = Buffer.alloc(0);
  private retryTimer: NodeJS.Timeout | null = null;
  private retryMs = BASE_RETRY_MS;
  private pipeIndex = 0;
  /** The latest activity we were asked to show, resent on every (re)connect. */
  private currentActivity: DiscordActivity | null = null;

  /** Turns the client on/off. Disabling tears down the socket (Discord then clears the
   * presence for our pid); enabling reconnects and re-pushes the latest activity. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.connect();
    } else {
      this.disconnect();
    }
  }

  /**
   * Updates the displayed activity. Safe to call while disconnected: the value is
   * remembered and pushed the moment a connection (or reconnection) succeeds.
   * Calling with an empty activity clears the presence.
   */
  setActivity(activity: DiscordActivity): void {
    // Discord only takes a few updates per minute, so the same thing is not sent twice.
    const same = this.currentActivity !== null && JSON.stringify(buildPresencePayload(activity)) === JSON.stringify(buildPresencePayload(this.currentActivity));
    this.currentActivity = activity;
    if (same) return;
    if (this.ready && this.socket) {
      this.sendFrame(this.socket, Opcode.Frame, this.buildSetActivity(activity));
    }
  }

  clearActivity(): void {
    this.setActivity({});
  }

  private disconnect(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.destroy();
      this.socket = null;
    }
    this.buffer = Buffer.alloc(0);
    this.ready = false;
    this.currentActivity = null;
    this.pipeIndex = 0;
  }

  private connect(): void {
    if (!this.enabled) return;
    if (!APP_ID) return;
    if (this.socket || this.retryTimer) return;

    const socket = net.createConnection(this.pipePath(this.pipeIndex));
    this.socket = socket;
    let established = false;

    const cleanup = () => {
      socket.removeAllListeners();
      socket.destroy();
      if (this.socket === socket) this.socket = null;
      this.buffer = Buffer.alloc(0);
      this.ready = false;
    };

    socket.on("connect", () => {
      established = true;
      // A live pipe — next reconnect starts from pipe 0 again.
      this.pipeIndex = 0;
      this.retryMs = BASE_RETRY_MS;
      this.ready = false;
      this.sendFrame(socket, Opcode.Handshake, { v: 1, client_id: APP_ID });
    });

    socket.on("data", (chunk: Buffer) => this.onData(chunk));

    socket.on("error", () => {
      // Couldn't connect to THIS pipe yet — Discord may be holding a higher one.
      if (!established && this.pipeIndex < PIPE_LIMIT) {
        cleanup();
        this.pipeIndex += 1;
        this.connect();
        return;
      }
      cleanup();
      this.scheduleRetry();
    });

    socket.on("close", () => {
      if (!this.enabled) return; // deliberate teardown via setEnabled(false)
      cleanup();
      this.scheduleRetry();
    });
  }

  private onData(chunk: Buffer): void {
    if (!this.socket) return;
    this.buffer = Buffer.concat([this.buffer, chunk]);
    if (this.buffer.length > MAX_FRAME_BYTES + 8) { this.socket.destroy(); return; }
    while (this.buffer.length >= 8) {
      const opcode = this.buffer.readUInt32LE(0);
      const length = this.buffer.readUInt32LE(4);
      if (length > MAX_FRAME_BYTES) { this.socket.destroy(); return; }
      if (this.buffer.length < 8 + length) return;
      const payload = this.buffer.subarray(8, 8 + length);
      this.buffer = this.buffer.subarray(8 + length);
      this.handleFrame(this.socket, opcode, payload);
    }
  }

  private handleFrame(socket: net.Socket, opcode: number, payload: Buffer): void {
    switch (opcode) {
      case Opcode.Frame: {
        let msg: { cmd?: string; evt?: string; data?: { code?: unknown; message?: unknown; assets?: { large_image?: unknown } } | null } | null = null;
        try {
          msg = JSON.parse(payload.toString("utf8"));
        } catch {
          return; // malformed frame — ignore, Discord is still fine
        }
        // Discord says no by answering, not by closing. Without this line a refused status would go unnoticed.
        if (msg?.evt === "ERROR") {
          logger.warn("[discord] refused the status", { code: Number(msg.data?.code) || 0, message: String(msg.data?.message ?? "").slice(0, 300) });
        } else if (msg?.cmd === "SET_ACTIVITY" && msg.data) {
          const picture = typeof msg.data.assets?.large_image === "string";
          if (picture !== this.accepted) logger.info("[discord] shows the status", { picture });
          this.accepted = picture;
        }
        if (msg?.cmd === "DISPATCH" && msg.evt === "READY") {
          this.ready = true;
          if (this.currentActivity) {
            this.sendFrame(socket, Opcode.Frame, this.buildSetActivity(this.currentActivity));
          }
        }
        break;
      }
      case Opcode.Ping:
        // Echo the server's ping payload back as a PONG to keep the pipe alive.
        this.sendFrame(socket, Opcode.Pong, payload);
        break;
      case Opcode.Close:
        // The close listener clears the socket and schedules a reconnect.
        socket.destroy();
        break;
      default:
        break;
    }
  }

  private scheduleRetry(): void {
    if (!this.enabled || this.retryTimer) return;
    const delay = this.retryMs;
    this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
    this.pipeIndex = 0;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, delay);
  }

  private pipePath(index: number): string {
    if (process.platform === "win32") {
      return `\\\\.\\pipe\\discord-ipc-${index}`;
    }
    // Discord listens on a unix socket in $XDG_RUNTIME_DIR, falling back to /tmp.
    const runtime = process.env.XDG_RUNTIME_DIR || os.tmpdir();
    return path.join(runtime, `discord-ipc-${index}`);
  }

  private sendFrame(socket: net.Socket, opcode: Opcode, payload: unknown): void {
    if (!socket.writable) return;
    const json = Buffer.isBuffer(payload) ? payload : Buffer.from(JSON.stringify(payload), "utf8");
    const header = Buffer.alloc(8);
    header.writeUInt32LE(opcode, 0);
    header.writeUInt32LE(json.length, 4);
    try {
      socket.write(Buffer.concat([header, json]));
    } catch (err) {
      logger.debug("[discord-rpc] failed to write frame", { error: err instanceof Error ? err.message : String(err) });
    }
  }

  private buildSetActivity(activity: DiscordActivity): unknown {
    const activityPayload = buildPresencePayload(activity);
    return {
      cmd: "SET_ACTIVITY",
      args: { pid: process.pid, activity: Object.keys(activityPayload).length ? activityPayload : null },
      nonce: randomUUID(),
    };
  }
}

export const discordRpc = new DiscordRpcClient();
