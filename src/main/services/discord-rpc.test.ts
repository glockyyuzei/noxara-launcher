import { afterEach, describe, expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import net from "node:net";
import { buildPresencePayload, discordRpc, type DiscordActivity } from "./discord-rpc";

class Pipe extends EventEmitter {
  writable = true;
  frames: Buffer[] = [];
  write(frame: Buffer) { this.frames.push(frame); return true; }
  destroy() { this.writable = false; }
}
function frame(opcode: number, payload: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.writeUInt32LE(opcode, 0);
  header.writeUInt32LE(payload.length, 4);
  return Buffer.concat([header, payload]);
}
function ready(pipe: Pipe) {
  pipe.emit("connect");
  pipe.emit("data", frame(1, Buffer.from('{"cmd":"DISPATCH","evt":"READY"}')));
}
afterEach(() => {
  discordRpc.setEnabled(false);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Discord IPC lifecycle", () => {
  it("waits for READY on reconnect and resends the latest activity with its original timestamp", () => {
    vi.useFakeTimers();
    const first = new Pipe();
    const second = new Pipe();
    vi.spyOn(net, "createConnection")
      .mockReturnValueOnce(first as unknown as net.Socket)
      .mockReturnValueOnce(second as unknown as net.Socket);
    discordRpc.setEnabled(true);
    discordRpc.setActivity({ place: "game", start: 123456 });
    ready(first);
    first.emit("close");
    vi.advanceTimersByTime(2000);
    discordRpc.setActivity({ place: "world", start: 123456 });
    expect(second.frames).toHaveLength(0);
    ready(second);
    const sent = JSON.parse(second.frames[1].subarray(8).toString());
    expect(sent.args.activity.timestamps.start).toBe(123456);
    expect(sent.args.activity).toMatchObject({ details: "Singleplayer", state: "Minecraft" });
    discordRpc.setEnabled(false);
    vi.advanceTimersByTime(60000);
    expect(second.writable).toBe(false);
  });

  it("clears using a null activity", () => {
    const pipe = new Pipe();
    vi.spyOn(net, "createConnection").mockReturnValue(pipe as unknown as net.Socket);
    discordRpc.setEnabled(true);
    ready(pipe);
    discordRpc.clearActivity();
    expect(JSON.parse(pipe.frames.at(-1)!.subarray(8).toString()).args.activity).toBeNull();
  });
  it("echoes PING bytes unchanged", () => {
    const pipe = new Pipe();
    vi.spyOn(net, "createConnection").mockReturnValue(pipe as unknown as net.Socket);
    discordRpc.setEnabled(true);
    ready(pipe);
    const ping = Buffer.from("opaque-ping");
    pipe.emit("data", frame(3, ping));
    expect(pipe.frames.at(-1)).toEqual(frame(4, ping));
  });
});

describe("Discord outbound privacy boundary", () => {
  it("drops everything that is not on the list", () => {
    const hostile = {
      place: "server", server: "192.168.1.20:25565", state: "10.0.0.7", details: "203.0.113.1", largeText: "::1", largeImage: "http://127.0.0.1/icon",
      party: { id: "192.168.1.20" }, secrets: { join: "192.168.1.20" }, buttons: [{ label: "Join", url: "http://192.168.1.20" }],
      metadata: { address: "::1" }, dimension: "10.0.0.7", mode: "constructor", day: "203.0.113.1", minecraftVersion: "192.168.1.20", loader: "private.example.com", start: 1234, pictures: true,
    } as unknown as DiscordActivity;
    const json = JSON.stringify(buildPresencePayload(hostile));
    for (const value of ["192.168.1.20", "203.0.113.1", "::1", "127.0.0.1", "10.0.0.7", "party", "secrets", "metadata", "Join", "private"]) expect(json).not.toContain(value);
    expect(buildPresencePayload(hostile)).toMatchObject({ details: "On a server", state: "Minecraft" });
  });
  it("shows only the domain of a server", () => {
    expect(buildPresencePayload({ place: "server", server: "PLAY.Example.COM:25565/path" }).details).toBe("On play.example.com");
    expect(buildPresencePayload({ place: "server", server: "play.example.com", hideServer: true }).details).toBe("On a server");
  });
  it("names the version, and the loader or the client", () => {
    expect(buildPresencePayload({ place: "game", minecraftVersion: "1.21.1", loader: "neoforge" }).state).toBe("Minecraft 1.21.1 • NeoForge");
    expect(buildPresencePayload({ place: "game", minecraftVersion: "1.21.1", loader: "vanilla" }).state).toBe("Minecraft 1.21.1");
    expect(buildPresencePayload({ place: "game", minecraftVersion: "26.3", loader: "fabric", client: true })).toMatchObject({ name: "Noxara Client", state: "Minecraft 26.3" });
  });
  it("shows nothing for an unknown place", () => {
    expect(buildPresencePayload({ place: "constructor" as never })).toEqual({});
    expect(buildPresencePayload({})).toEqual({});
  });
  it("does not send the same thing twice", () => {
    const pipe = new Pipe();
    vi.spyOn(net, "createConnection").mockReturnValue(pipe as unknown as net.Socket);
    discordRpc.setEnabled(true); ready(pipe); const before = pipe.frames.length;
    discordRpc.setActivity({ place: "menu", start: 5 }); discordRpc.setActivity({ place: "menu", start: 5 });
    expect(pipe.frames.length).toBe(before + 1);
  });
});
