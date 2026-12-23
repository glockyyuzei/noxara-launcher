import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  PresenceController,
  extractServerAddress,
  isServerDisconnect,
  parsePlace,
  parseServerConnect,
  type PresenceTarget,
} from "./presence";
import { buildPresencePayload, type DiscordActivity } from "./discord-rpc";

class FakeTarget implements PresenceTarget {
  enabled = false;
  activities: DiscordActivity[] = [];

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  setActivity(activity: DiscordActivity): void {
    this.activities.push(activity);
  }

  get last(): DiscordActivity | undefined {
    return this.activities[this.activities.length - 1];
  }

  get calls(): number {
    return this.activities.length;
  }
}

function info(overrides: Partial<Record<"instanceName" | "server", string>> = {}) {
  return {
    instanceName: "Hermitcraft",
    minecraftVersion: "1.21",
    loader: "vanilla",
    ...overrides,
  };
}

/** What Discord would really get. */
const shown = (t: FakeTarget) => buildPresencePayload(t.last!) as { details: string; state: string; timestamps?: { start: number }; assets?: Record<string, string>; buttons?: unknown[]; status_display_type: number };

describe("PresenceController", () => {
  let target: FakeTarget;
  let presence: PresenceController;
  let online: boolean;

  beforeEach(() => { online = false; target = new FakeTarget(); presence = new PresenceController(target, async () => online); });
  afterEach(() => vi.restoreAllMocks());
  const play = (id: string, more = {}) => { presence.onLaunchStart(id, { ...info(), ...more }); presence.onGameStarted(id); };

  it("goes from the launcher into the game and back", () => {
    presence.start();
    expect(target.enabled).toBe(true);
    expect(shown(target)).toMatchObject({ details: "In the launcher", status_display_type: 0 });
    presence.onLaunchStart("a", { ...info(), minecraftVersion: "26.3", loader: "fabric", client: true });
    expect(shown(target)).toMatchObject({ details: "Minecraft 26.3 • Noxara Client", state: "Starting the game", status_display_type: 2 });
    expect(shown(target).timestamps).toBeUndefined();
    presence.onGameStarted("a");
    expect(shown(target)).toMatchObject({ details: "Minecraft 26.3 • Noxara Client", state: "Playing", timestamps: { start: target.last!.start } });
    presence.onPlace("a", "menu"); expect(shown(target).state).toBe("In the menus");
    presence.onPlace("a", "world"); expect(shown(target).state).toBe("Singleplayer");
    presence.onGameExited("a");
    expect(shown(target).details).toBe("In the launcher");
  });

  it("never shows the name of an instance", () => {
    presence.start(); play("a", { instanceName: "My Secret Modpack", loader: "forge" });
    expect(JSON.stringify(target.activities.map(buildPresencePayload))).not.toContain("Secret");
    expect(shown(target).details).toBe("Minecraft 1.21 • Forge");
  });

  it("shows a server only when the game says the player is on it", () => {
    presence.start(); play("a", { server: "play.hypixel.net" });
    presence.onServerTried("a", "play.hypixel.net");
    expect(shown(target).state).toBe("Playing");
    presence.onPlace("a", "server");
    expect(shown(target).state).toBe("Playing on play.hypixel.net");
    presence.onServerDisconnected("a");
    expect(shown(target).state).toBe("In the menus");
    // Back on a server without a known address: the old one must not come back.
    presence.onPlace("a", "server");
    expect(shown(target).state).toBe("Playing multiplayer");
  });

  it("hides IPs and follows the privacy setting at once", () => {
    presence.start(); play("a"); presence.onServerTried("a", "2001:db8::1"); presence.onPlace("a", "server");
    expect(shown(target).state).toBe("Playing multiplayer");
    presence.onPlace("a", "menu"); presence.onServerTried("a", "play.example.com"); presence.onPlace("a", "server");
    expect(shown(target).state).toBe("Playing on play.example.com");
    presence.setPrivacy("hide"); expect(shown(target).state).toBe("Playing multiplayer");
    presence.setPrivacy("disabled"); expect(target.enabled).toBe(false);
    presence.start(); expect(target.enabled).toBe(false);
  });

  it("follows the game that started last, and keeps the time of the other one", () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
    presence.start(); play("a"); presence.onServerTried("a", "a.example.com"); presence.onPlace("a", "server");
    clock.mockReturnValue(5000);
    presence.onGameStarted("a"); // said twice
    play("b"); presence.onPlace("b", "world");
    expect(shown(target)).toMatchObject({ state: "Singleplayer", timestamps: { start: 5000 } });
    presence.onGameExited("b");
    expect(shown(target)).toMatchObject({ state: "Playing on a.example.com", timestamps: { start: 1000 } });
  });

  it("goes back when a start fails, but only for that instance", () => {
    presence.start(); presence.onLaunchStart("a", { ...info(), loader: "fabric" }); presence.onLaunchStart("b", info());
    presence.onLaunchFailed("c"); expect(shown(target)).toMatchObject({ details: "Minecraft 1.21", state: "Starting the game" });
    presence.onLaunchFailed("b"); expect(shown(target).details).toBe("Minecraft 1.21 • Fabric");
    presence.onLaunchFailed("a"); expect(shown(target).details).toBe("In the launcher");
  });

  it("sends nothing while it is off, and remembers what happened", () => {
    presence.onLaunchStart("a", info()); expect(target.calls).toBe(0);
    presence.start(); presence.stop(); const calls = target.calls;
    presence.onGameStarted("a"); expect(target.calls).toBe(calls);
    presence.start(); expect(shown(target)).toMatchObject({ details: "Minecraft 1.21", state: "Playing" });
  });

  it("uses pictures and the button only when the website has them", async () => {
    presence.start(); await Promise.resolve(); await Promise.resolve();
    expect(shown(target).assets).toBeUndefined(); expect(shown(target).buttons).toBeUndefined();
    online = true; presence.stop(); presence.start(); await new Promise((r) => setTimeout(r, 0));
    expect(shown(target).assets).toEqual({ large_image: "https://noxara-launcher.vercel.app/discord/launcher.png", large_text: "Noxara Launcher", large_url: "https://noxara-launcher.vercel.app" });
    play("a"); presence.onPlace("a", "world");
    expect(shown(target).assets).toMatchObject({ large_image: "https://noxara-launcher.vercel.app/discord/world.png", large_text: "Singleplayer", small_image: "https://noxara-launcher.vercel.app/discord/noxara.png" });
    expect(shown(target).buttons).toEqual([{ label: "Get Noxara", url: "https://noxara-launcher.vercel.app" }]);
  });
});

describe("parsePlace", () => {
  it("only knows the three places", () => {
    expect(parsePlace("[12:00:00] [Render thread/INFO]: [STDOUT]: @noxara at world")).toBe("world");
    expect(parsePlace("@noxara at server")).toBe("server");
    expect(parsePlace("[12:00:00] [Render thread/INFO]: [CHAT] <Steve> @noxara at server")).toBeNull();
    expect(parsePlace("@noxara at home")).toBeNull();
  });
});

describe("extractServerAddress", () => {
  it("returns the address for a server launch", () => {
    expect(extractServerAddress(["--server", "play.hypixel.net"])).toBe("play.hypixel.net");
  });

  it("returns the address even when a port follows", () => {
    expect(extractServerAddress(["--server", "mc.example.com", "--port", "25565"])).toBe(
      "mc.example.com"
    );
  });

  it("returns undefined for singleplayer", () => {
    expect(extractServerAddress(undefined)).toBeUndefined();
    expect(extractServerAddress([])).toBeUndefined();
    expect(extractServerAddress(["--fast", "--memory", "4G"])).toBeUndefined();
  });

  it("returns undefined when the address is blank", () => {
    expect(extractServerAddress(["--server", " "])).toBeUndefined();
  });
});

describe("parseServerConnect", () => {
  it("parses the classic comma form (<= 1.19.2)", () => {
    expect(parseServerConnect("[13:45:06] [Netty Client IO #1/INFO]: Connecting to play.hypixel.net, 25565")).toEqual({
      address: "play.hypixel.net",
      port: 25565,
    });
  });

  it("parses the colon form (1.19.3+)", () => {
    expect(parseServerConnect("[13:45:06] [Netty Client IO #1/INFO]: Connecting to mc.example.com:25577")).toEqual({
      address: "mc.example.com",
      port: 25577,
    });
  });

  it("parses the quoted host form with a default port", () => {
    expect(parseServerConnect("[13:45:06] [Netty Client IO #0/INFO]: Connecting to host \"play.hypixel.net\"")).toEqual({
      address: "play.hypixel.net",
      port: 25565,
    });
  });

  it("parses bracketed IPv6 addresses", () => {
    expect(parseServerConnect("Connecting to host \"[2001:db8::1]:25565\"")).toEqual({
      address: "2001:db8::1",
      port: 25565,
    });
  });

  it("returns null for non-connecting lines", () => {
    expect(parseServerConnect("Connected to play.hypixel.net:25565")).toBeNull();
    expect(parseServerConnect("[Server thread/INFO]: Starting integrated minecraft server version 1.21")).toBeNull();
    expect(parseServerConnect("")).toBeNull();
  });
});

describe("isServerDisconnect", () => {
  it("detects a dropped connection", () => {
    expect(isServerDisconnect("[Netty Client IO #1/WARN]: Connection lost, no further messages")).toBe(true);
  });

  it("detects a singleplayer world load", () => {
    expect(isServerDisconnect("[Server thread/INFO]: Starting integrated minecraft server version 1.21")).toBe(true);
  });

  it("ignores ordinary output", () => {
    expect(isServerDisconnect("[Server thread/INFO]: Done (4.832s)! For help, type \"help\"")).toBe(false);
    expect(isServerDisconnect("")).toBe(false);
  });
});
