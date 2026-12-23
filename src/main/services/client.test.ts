import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ root: "", menus: true, speed: true, players: null as boolean | null, pass: null as string | null, mods: [] as string[], cloak: null as { file: string; glow: boolean } | null }));
vi.mock("electron", () => ({ app: { getAppPath: () => process.cwd() } }));
vi.mock("../filesystem/paths", () => ({ rootDir: () => state.root }));
vi.mock("../security/log", () => ({ blocked: (_kind: string, text: string) => new Error(text) }));
vi.mock("./settings", () => ({ getSettings: () => ({ noxaraMenus: state.menus, noxaraSpeed: state.speed, noxaraPlayers: state.players }) }));
vi.mock("./speed-mods", () => ({ speedMods: async () => state.mods }));
vi.mock("./noxara-account", () => ({ siteOrigin: () => "https://noxara.example", gamePass: async () => { if (state.pass === "offline") throw new Error("offline"); return state.pass; }, wornCloak: async () => { if (!state.cloak) throw new Error("offline"); return state.cloak; } }));
vi.mock("./logger", () => ({ logger: { warn: vi.fn() } }));

import { CLIENT_BUILDS, clientProblem, olderThan } from "../../shared/constants/client";
import { clientExit, clientOutput, prepareClient } from "./client";

const instance = (more: object = {}) => ({ id: "a", minecraft_version: "26.3", loader: "vanilla" as const, loader_version: null, instance_dir: state.root, ...more });
const jars = (args: string[]) => args.find((a) => a.startsWith("-Dfabric.addMods="))!.slice("-Dfabric.addMods=".length).split(path.delimiter);
const jar = (args: string[]) => jars(args)[0];

beforeEach(() => { state.root = fs.mkdtempSync(path.join(os.tmpdir(), "noxara client ")); state.menus = true; state.speed = true; state.players = null; state.pass = null; state.mods = []; state.cloak = null; clientExit("a", false); });

describe("Noxara in the game", () => {
  it("ships the file that its hash belongs to", () => {
    for (const build of Object.values(CLIENT_BUILDS)) expect(createHash("sha256").update(fs.readFileSync(path.join("assets/client", build.file))).digest("hex")).toBe(build.sha256);
  });

  it("stays out of versions and loaders it does not know", async () => {
    for (const other of [{ minecraft_version: "1.21.4" }, { minecraft_version: "constructor" }, { loader: "forge" as const }, { loader: "quilt" as const }]) expect(await prepareClient(instance({ launch_mode: "client", ...other }))).toBeNull();
    expect(clientProblem({ minecraftVersion: "26.3", loader: "neoforge" })).toMatch(/Vanilla or Fabric/);
  });

  it("only changes the menus in Standard, and nothing when that is off", async () => {
    const look = await prepareClient(instance());
    expect(look?.jvmArgs).toContain("-Dnoxara.mode=look");
    state.menus = false;
    expect(await prepareClient(instance())).toBeNull();
    expect((await prepareClient(instance({ launch_mode: "client" })))?.jvmArgs).toContain("-Dnoxara.mode=client");
  });

  it("puts its file in the launcher folder and repairs a changed one", async () => {
    const first = jar((await prepareClient(instance({ launch_mode: "client" })))!.jvmArgs);
    expect(first.startsWith(state.root)).toBe(true);
    fs.writeFileSync(first, "something else");
    const again = jar((await prepareClient(instance({ launch_mode: "client" })))!.jvmArgs);
    expect(createHash("sha256").update(fs.readFileSync(again)).digest("hex")).toBe(CLIENT_BUILDS["26.3"].sha256);
  });

  it("tells the game where the worn cloak is written down, and keeps the last one when the website is away", async () => {
    const args = async (more: object = {}) => (await prepareClient(instance(more)))!.jvmArgs.join(" "), folder = path.join(state.root, "client", "cloaks"), worn = path.join(folder, "worn.txt"), hash = "ab".repeat(16);
    expect(await args({ launch_mode: "client" })).toContain(`-Dnoxara.cloaks=${folder}`);
    expect(fs.existsSync(worn)).toBe(false);
    state.cloak = { file: path.join(folder, `${hash}.png`), glow: false };
    await args({ launch_mode: "client" });
    expect(fs.readFileSync(worn, "utf8")).toBe(`${hash} 0`);
    state.cloak = null;
    await args({ launch_mode: "client" });
    expect(fs.readFileSync(worn, "utf8")).toBe(`${hash} 0`);
    expect(await args()).not.toContain("noxara.cloaks");
  });

  it("keeps the player's Fabric unless it is too old", async () => {
    const of = async (v: string, launch_mode?: "client") => (await prepareClient(instance({ loader: "fabric", loader_version: v, launch_mode })))!.fabric;
    expect([await of("0.19.5"), await of("0.20.4"), await of("0.16.10")]).toEqual(["0.19.5", "0.20.4", "0.20.1"]);
    // Lithium needs a newer one than the menus do.
    expect([await of("0.19.5", "client"), await of("0.20.4", "client")]).toEqual(["0.20.1", "0.20.4"]);
    expect(olderThan("0.9.0", "0.10.0")).toBe(true);
  });

  it("starts without the menus once after a crash before the menu showed", async () => {
    await prepareClient(instance());
    expect(clientExit("a", true)).toMatch(/without the Noxara menus/);
    expect(await prepareClient(instance())).toBeNull();
    expect(await prepareClient(instance())).not.toBeNull();
    // A crash later in the game has nothing to do with the menus.
    clientOutput("a", "[12:00:00] [Render thread/INFO]: [STDOUT]: @noxara ready 0.1.0 look");
    expect(clientExit("a", true)).toBeNull();
    expect(await prepareClient(instance())).not.toBeNull();
  });

  it("loads the speed mods only in the client, and leaves them out after a crash before the menu", async () => {
    state.mods = [path.join(state.root, "sodium.jar"), path.join(state.root, "lithium.jar")];
    const start = async (id: string, more: object = { launch_mode: "client" }) => jars((await prepareClient(instance({ id, ...more })))!.jvmArgs).slice(1);
    expect(await start("b")).toEqual(state.mods);
    expect(await start("b", {})).toEqual([]);
    await start("b");
    expect(clientExit("b", true)).toMatch(/without the speed mods/);
    expect(await start("b")).toEqual([]);
    expect(clientExit("b", true)).toMatch(/Standard/);
    expect(await start("c")).toEqual(state.mods);
    state.speed = false;
    expect(await start("c")).toEqual([]);
  });

  it("gives the game the website and a pass only after the player said yes, and never as an option", async () => {
    state.pass = "secret-pass-0123456789";
    const start = async (more: object = { launch_mode: "client" }) => (await prepareClient(instance(more)))!.jvmArgs.join("\n");
    for (const answer of [null, false]) { state.players = answer; expect(await start()).not.toMatch(/noxara\.(site|pass)/); }
    state.players = true;
    const args = await start(), file = /-Dnoxara\.pass=(.*)/.exec(args)![1];
    expect(args).toContain("-Dnoxara.site=https://noxara.example");
    expect(args).not.toContain(state.pass);
    expect(fs.readFileSync(file, "utf8")).toBe(state.pass);
    // An old pass that no game picked up is deleted at the next start.
    await start();
    expect(fs.existsSync(file)).toBe(false);
    expect(await start({})).not.toMatch(/noxara\.(site|pass)/);
    for (const none of [null, "offline"]) { state.pass = none; expect(await start()).toMatch(/noxara\.site/); expect(await start()).not.toMatch(/noxara\.pass/); }
  });
});
