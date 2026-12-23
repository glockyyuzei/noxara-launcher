import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { crc32, deflateRawSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ModrinthVersion } from "../../shared/types/ipc";

const state = vi.hoisted(() => ({ versions: {} as Record<string, unknown[]>, files: {} as Record<string, Buffer>, downloads: [] as string[], asked: 0, offline: false }));
vi.mock("./logger", () => ({ logger: { warn: vi.fn(), debug: vi.fn() } }));
vi.mock("./modrinth", () => ({ getProjectVersions: async (p: string) => { state.asked += 1; if (state.offline) throw new Error("offline"); return state.versions[p] ?? []; } }));
vi.mock("./download-file", () => ({ downloadFile: async (o: { url: string; dest: string; hashes: { sha512: string }; requireHash: boolean }) => {
  if (state.offline) throw new Error("offline");
  const data = state.files[o.url];
  if (!o.requireHash || createHash("sha512").update(data).digest("hex") !== o.hashes.sha512) throw new Error("bad checksum");
  state.downloads.push(o.url); fs.writeFileSync(o.dest, data);
} }));

import { conflict, readModInfo, versionMatches } from "./mod-info";
import { speedMods } from "./speed-mods";

function zip(entries: Record<string, string>, store = false): Buffer {
  const parts: Buffer[] = [], list: Buffer[] = []; let at = 0;
  for (const [name, text] of Object.entries(entries)) {
    const raw = Buffer.from(text), data = store ? raw : deflateRawSync(raw), n = Buffer.from(name), head = Buffer.alloc(30), row = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(store ? 0 : 8, 8); head.writeUInt32LE(crc32(raw), 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    row.writeUInt32LE(0x02014b50, 0); row.writeUInt16LE(store ? 0 : 8, 10); row.writeUInt32LE(data.length, 20); row.writeUInt32LE(raw.length, 24); row.writeUInt16LE(n.length, 28); row.writeUInt32LE(at, 42);
    parts.push(head, n, data); list.push(row, n); at += 30 + n.length + data.length;
  }
  const all = Buffer.concat(list), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt32LE(all.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, all, end]);
}
const mod = (id: string, version: string, more: object = {}) => zip({ "a.class": "x".repeat(500), "fabric.mod.json": JSON.stringify({ id, version, ...more }) });
const PROJECTS = { sodium: "AANobbMI", lithium: "gvQqBUqZ", ferritecore: "uXXizFIs", immediatelyfast: "5ZwdcRci", badoptimizations: "g96Z4WVZ" };
function publish(id: keyof typeof PROJECTS, version: string, more: Partial<ModrinthVersion> = {}, json: object = {}) {
  const url = `https://cdn.modrinth.com/${id}-${version}.jar`, data = (state.files[url] = mod(id, version, json));
  (state.versions[PROJECTS[id]] ??= []).push({ versionNumber: version, versionType: "release", gameVersions: ["26.3"], loaders: ["fabric"], dependencies: [], datePublished: `2026-12-${String(10 + state.versions[PROJECTS[id]].length).padStart(2, "0")}`, files: [{ filename: `${id}.jar`, url, sha1: "", sha512: createHash("sha512").update(data).digest("hex"), size: data.length, primary: true }], ...more });
}

let home = "", instance = "";
const names = (files: string[]) => files.map((f) => `${readModInfo(f)!.id} ${readModInfo(f)!.version}`);
const start = () => speedMods(home, "26.3", instance, () => undefined);
const later = () => { const f = path.join(home, "mods", "26.3.json"), l = JSON.parse(fs.readFileSync(f, "utf8")); l.checked -= 13 * 3600_000; fs.writeFileSync(f, JSON.stringify(l)); };
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "speed ")); instance = path.join(home, "instance"); fs.mkdirSync(path.join(instance, "mods"), { recursive: true });
  Object.assign(state, { versions: {}, files: {}, downloads: [], asked: 0, offline: false });
  publish("sodium", "0.9.4", {}, { breaks: { iris: "<=1.12.0", optifabric: "*", "fabric-api": "<0.145.1" } }); publish("lithium", "0.26.6"); publish("ferritecore", "9.0.0"); publish("immediatelyfast", "1.17.2"); publish("badoptimizations", "3.0.2");
});

describe("speed mods", () => {
  it("downloads all five once and then uses what is there", async () => {
    expect(names(await start())).toEqual(["sodium 0.9.4", "lithium 0.26.6", "ferritecore 9.0.0", "immediatelyfast 1.17.2", "badoptimizations 3.0.2"]);
    await start();
    expect([state.downloads.length, state.asked]).toEqual([5, 5]);
    // Without internet everything keeps working, also when it is time to look again.
    state.offline = true; later();
    expect(await start()).toHaveLength(5);
  });

  it("starts without them when there is no internet at first", async () => {
    state.offline = true;
    expect(await start()).toEqual([]);
    state.offline = false;
    expect(await start()).toHaveLength(5);
  });

  it("takes only finished versions for this Minecraft that need nothing else", async () => {
    publish("sodium", "0.9.5-beta.1", { versionType: "beta" }); publish("sodium", "0.9.9", { gameVersions: ["26.4"] }); publish("sodium", "0.9.8", { dependencies: [{ projectId: "x", versionId: null, dependencyType: "required", fileName: null }] });
    expect(names(await start())[0]).toBe("sodium 0.9.4");
    publish("sodium", "0.9.6"); later();
    expect(names(await start())[0]).toBe("sodium 0.9.6");
    expect(fs.readdirSync(path.join(home, "mods")).filter((f) => f.startsWith("sodium"))).toHaveLength(1);
  });

  it("never loads a file that was changed on the PC or on the way", async () => {
    const [sodium] = await start(), real = fs.readFileSync(sodium);
    fs.writeFileSync(sodium, mod("sodium", "evil"));
    expect(names(await start())[0]).toBe("sodium 0.9.4");
    expect(fs.readFileSync(sodium)).toEqual(real);
    fs.rmSync(sodium); state.files["https://cdn.modrinth.com/sodium-0.9.4.jar"] = mod("sodium", "evil");
    expect(names(await start())).toEqual(["lithium 0.26.6", "ferritecore 9.0.0", "immediatelyfast 1.17.2", "badoptimizations 3.0.2"]);
  });

  it("steps aside for the player's own mods", async () => {
    const own = (name: string, data: Buffer) => fs.writeFileSync(path.join(instance, "mods", name), data);
    own("a.jar", mod("lithium", "0.20.0")); own("b.jar", mod("fabric-api", "0.166.2+26.3")); own("broken.jar", Buffer.from("not a zip")); own("off.jar.disabled", mod("ferritecore", "8.0.0"));
    expect(names(await start())).toEqual(["sodium 0.9.4", "ferritecore 9.0.0", "immediatelyfast 1.17.2", "badoptimizations 3.0.2"]);
    own("c.jar", mod("iris", "1.11.0"));
    expect(names(await start())).toEqual(["ferritecore 9.0.0", "immediatelyfast 1.17.2", "badoptimizations 3.0.2"]);
    own("d.jar", mod("some-client", "1", { breaks: { immediatelyfast: ["<1.0", ">=1.17"] } }));
    expect(names(await start())).toEqual(["ferritecore 9.0.0", "badoptimizations 3.0.2"]);
  });
});

describe("mod files", () => {
  it("reads stored and packed files, and says nothing about damaged ones", () => {
    const f = path.join(home, "x.jar"), read = (b: Buffer) => { fs.writeFileSync(f, b); return readModInfo(f); }, good = zip({ "fabric.mod.json": '{"id":"a","version":"1","description":"two\nlines"}' }, true);
    expect(read(good)?.id).toBe("a");
    expect(read(Buffer.concat([good, Buffer.from("comment")]))?.id).toBe("a");
    for (const bad of [Buffer.alloc(0), good.subarray(0, 40), good.subarray(20), zip({ "other.json": "{}" }), zip({ "fabric.mod.json": "[]" }), zip({ "fabric.mod.json": "x".repeat(2_000_000) })]) expect(read(bad)).toBeNull();
    for (let i = 0; i < good.length; i += 1) { const b = Buffer.from(good); b[i] ^= 0xff; expect(() => read(b)).not.toThrow(); }
  });

  it("understands version rules, and stays careful with the rest", () => {
    const yes = [["*", "1"], ["<1.2", "1.1.9"], ["<=1.12.0", "1.12"], [">=1.0 <2", "1.5"], ["1.0", "1.0+mc26.3"], ["<1.0", "1.0-beta.1"], ["~1.2", "9"], ["1.x", "3"]], no = [["<1.2", "1.2"], [">1.12.0", "1.12.0"], [">=1.0 <2", "2.0"], ["=1.0", "1.1"]];
    for (const [r, v] of yes) expect(versionMatches(r, v), `${r} ${v}`).toBe(true);
    for (const [r, v] of no) expect(versionMatches(r, v), `${r} ${v}`).toBe(false);
    const a = { id: "a", version: "1", provides: ["old-a"], breaks: {} }, b = { id: "b", version: "1", provides: [], breaks: { "old-a": ["*"] } };
    expect([conflict(a, b), conflict(b, a), conflict(a, a)]).toEqual([true, true, false]);
  });
});
