import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ root: "", answer: 0, asked: 0 }));
vi.mock("electron", () => ({
  app: { getPath: () => state.root },
  dialog: { showMessageBox: async () => { state.asked += 1; return { response: state.answer }; } },
}));

import { checkUrl, CURSEFORGE_HOSTS, PACK_HOSTS, allowLoopbackForTests } from "./hosts";
import * as check from "./input";
import { coreProblem } from "./core-check";
import { childEnv } from "./child-env";
import { listSecurityEvents, noteChange } from "./log";
import { downloadFile } from "../services/download-file";
import { mavenCoordToRelPath } from "../services/game-files";
import { safeRelativePath } from "../filesystem/paths";
import { putInPlace, relativeTree, stage, stageFolder, untouchedFiles, type StagedFiles } from "../services/pack-files";

const sha1 = (s: string) => createHash("sha1").update(s).digest("hex");
const sha512 = (s: string) => createHash("sha512").update(s).digest("hex");

beforeAll(() => { state.root = fs.mkdtempSync(path.join(os.tmpdir(), "noxara-security-")); });
afterAll(() => { fs.rmSync(state.root, { recursive: true, force: true }); });

describe("servers", () => {
  it("only accepts https addresses on the list", () => {
    for (const ok of ["https://api.modrinth.com/v2/search", "https://resources.download.minecraft.net/a", "https://piston-data.mojang.com/a"]) {
      expect(checkUrl(ok).href).toBe(ok);
    }
    expect(checkUrl("http://textures.minecraft.net/texture/a").protocol).toBe("https:");
    for (const bad of [
      "http://api.modrinth.com/", "https://example.com/", "https://api.modrinth.com.example.com/", "https://evilminecraft.net/",
      "https://api.modrinth.com@example.com/", "https://u:p@api.modrinth.com/", "https://api.modrinth.com:444/",
      "file:///C:/Windows/win.ini", "https://127.0.0.1/", "javascript:alert(1)", "nonsense",
    ]) expect(() => checkUrl(bad), bad).toThrow(/Refused/);
    expect(() => checkUrl("https://github.com/a/b.jar")).toThrow();
    expect(checkUrl("https://github.com/a/b.jar", PACK_HOSTS).hostname).toBe("github.com");
    expect(checkUrl("https://edge.forgecdn.net/a.jar", CURSEFORGE_HOSTS).hostname).toBe("edge.forgecdn.net");
  });

  it("writes refusals to the local log", () => {
    noteChange("test change");
    const events = listSecurityEvents();
    expect(events[0]).toMatchObject({ kind: "change", message: "test change" });
    expect(events.some((e) => e.kind === "blocked-host" && e.message.includes("example.com"))).toBe(true);
    expect(fs.readFileSync(path.join(state.root, "logs", "security.log"), "utf-8")).toContain("example.com");
  });
});

describe("downloads", () => {
  let server: http.Server;
  let base = "";
  const other = http.createServer((_, res) => res.end("other"));
  beforeAll(async () => {
    allowLoopbackForTests();
    server = http.createServer((req, res) => {
      if (req.url === "/away") return void res.writeHead(302, { Location: "https://example.com/x.jar" }).end();
      if (req.url === "/moved") return void res.writeHead(302, { Location: "/file" }).end();
      if (req.url === "/cut") { res.writeHead(200, { "Content-Length": "100" }); res.write("part"); return void setTimeout(() => res.destroy(), 20); }
      res.end("hello");
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => { server.close(); other.close(); });

  const get = async (url: string, extra: object = {}) => {
    const dest = path.join(state.root, "dl", "file.jar");
    fs.rmSync(path.dirname(dest), { recursive: true, force: true });
    const result = await downloadFile({ url, dest, hosts: PACK_HOSTS, requireHash: true, label: "file.jar", ...extra }).then(() => "ok", (e: Error) => e.message);
    return { result, left: fs.existsSync(path.dirname(dest)) ? fs.readdirSync(path.dirname(dest)) : [] };
  };

  it("keeps a file only when its hash, size and server are right", async () => {
    const hashes = { sha1: sha1("hello"), sha512: sha512("hello") };
    expect(await get(`${base}/file`, { hashes, size: 5 })).toEqual({ result: "ok", left: ["file.jar"] });
    expect(await get(`${base}/moved`, { hashes })).toEqual({ result: "ok", left: ["file.jar"] });
    for (const [url, extra, reason] of [
      ["/file", { hashes: { sha1: sha1("other") } }, /checksum/],
      ["/file", { hashes: { sha1: sha1("hello"), sha512: sha512("other") } }, /checksum/],
      ["/file", {}, /no checksum/],
      ["/file", { hashes, size: 3 }, /larger/],
      ["/away", { hashes }, /Refused/],
      ["/cut", { hashes }, /./],
    ] as const) {
      const got = await get(base + url, extra);
      expect(got.result, url).toMatch(reason);
      expect(got.left, url).toEqual([]);
    }
    expect((await get("https://example.com/a.jar", { hashes })).result).toMatch(/Refused/);
  });
});

describe("paths", () => {
  it("refuses names that leave the folder or are special on Windows", () => {
    for (const ok of ["mods/a.jar", "config/x y.toml", "./options.txt"]) expect(safeRelativePath(ok), ok).toBeTruthy();
    for (const bad of ["../a", "a/../../b", "..\\a", "/a", "\\\\pc\\x", "C:\\x", "a:b", "NUL", "mods/com1.jar", "a//b", "a.", "", null, 5]) {
      expect(safeRelativePath(bad), String(bad)).toBeNull();
    }
    for (const bad of ["a:../../../evil:1", "a:b:../..", "..:..:..", "a:b:1:../../x", "a:b:1@/../x"]) {
      expect(mavenCoordToRelPath(bad).split(path.sep)).not.toContain("..");
      expect(path.isAbsolute(mavenCoordToRelPath(bad))).toBe(false);
    }
    expect(mavenCoordToRelPath("net.fabricmc:sponge-mixin:0.15.3+mixin.0.8.7").split(path.sep).join("/"))
      .toBe("net/fabricmc/sponge-mixin/0.15.3+mixin.0.8.7/sponge-mixin-0.15.3+mixin.0.8.7.jar");
  });
});

describe("requests from the window", () => {
  beforeEach(() => { state.answer = 0; state.asked = 0; });

  it("refuses odd values", () => {
    for (const bad of ["../x", "a/b", "", "x".repeat(65), 5, null, "a?b=c", "..\\x"]) expect(() => check.id(bad), String(bad)).toThrow();
    for (const bad of ["../1.21", "1.21/../../x", "a\\b", "", {}, "1:2"]) expect(() => check.version(bad), String(bad)).toThrow();
    for (const ok of ["1.21.1", "24w14a", "3D Shareware v1.34", "1.20.1-47.4.0", "0.16.10+build.1"]) expect(check.version(ok)).toBe(ok);
    expect(check.gameArgs(["--server", "play.example.com", "--port", "25565"])).toHaveLength(4);
    for (const bad of [["--gameDir", "C:/"], ["--server", "--accessToken"], ["--server"], "x", ["--port", "1;calc"]]) {
      expect(() => check.gameArgs(bad), JSON.stringify(bad)).toThrow();
    }
  });

  it("only uses files the user picked", () => {
    const file = path.join(state.root, "pack.mrpack");
    expect(() => check.pickedPath(file)).toThrow(/not picked/);
    check.approvePath(file);
    expect(check.pickedPath(file)).toBe(file);
  });

  it("never runs another program as Java without asking", async () => {
    const evil = path.join(state.root, "evil.exe");
    const java = path.join(state.root, "java.exe");
    fs.writeFileSync(evil, "x");
    fs.writeFileSync(java, "x");
    await expect(check.javaPath(evil, null)).rejects.toThrow(/Refused/);
    await expect(check.javaPath("\\\\server\\share\\java.exe", null)).rejects.toThrow(/Refused/);
    expect(state.asked).toBe(0);
    await expect(check.javaPath(java, null)).rejects.toThrow("Cancelled.");
    state.answer = 1;
    await expect(check.javaPath(java, null)).resolves.toBe(java);
    await expect(check.javaPath(java, null)).resolves.toBe(java);
    expect(state.asked).toBe(2); // the third time it was already allowed
  });
});

describe("the core file", () => {
  it("is refused after it was changed", () => {
    const bin = path.join(state.root, "noxara-core.exe");
    const list = path.join(state.root, "core-hash.json");
    fs.writeFileSync(bin, "original");
    expect(coreProblem(bin, list)).toMatch(/without/);
    fs.writeFileSync(list, JSON.stringify({ "noxara-core.exe": createHash("sha256").update("original").digest("hex") }));
    expect(coreProblem(bin, list)).toBeNull();
    fs.appendFileSync(bin, "!");
    expect(coreProblem(bin, list)).toMatch(/changed/);
    fs.rmSync(bin);
    expect(coreProblem(bin, list)).toMatch(/missing/);
  });

  it("doesn't get keys from the environment", () => {
    expect(childEnv({ PATH: "p", GH_TOKEN: "x", NOXARA_MSA_CLIENT_ID: "x", NODE_OPTIONS: "x", JAVA_HOME: "j" })).toEqual({ PATH: "p", JAVA_HOME: "j" });
  });
});

describe("putting a pack in place", () => {
  const setup = () => {
    const dir = fs.mkdtempSync(path.join(state.root, "inst-"));
    const write = (rel: string, body: string) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), body); };
    write("mods/old.jar", "old");
    write("config/a.toml", "edited by me");
    write("saves/w/level.dat", "world");
    write("stage/mods/new.jar", "new");
    write("stage/config/a.toml", "from pack");
    write("stage/.noxara/x", "nope");
    const staged: StagedFiles = new Map();
    stageFolder(staged, path.join(dir, "stage"));
    return { dir, staged, tmp: path.join(dir, "tmp") };
  };
  const tree = (dir: string) => relativeTree(dir).filter((f) => !/^(stage|tmp)\//.test(f)).sort().map((f) => `${f}=${fs.readFileSync(path.join(dir, f), "utf-8")}`);

  it("replaces the old pack and keeps the user's own files", () => {
    const { dir, staged, tmp } = setup();
    expect([...staged.keys()].some((k) => k.startsWith(".noxara"))).toBe(false);
    const old = untouchedFiles(dir, [{ path: "mods/old.jar", sha1: sha1("old"), size: 3 }, { path: "config/a.toml", sha1: sha1("original"), size: 1 }, { path: "../../outside", sha1: null, size: 0 }]);
    expect(old).toEqual(["mods/old.jar"]);
    putInPlace(dir, tmp, [...staged.values()], old, () => undefined);
    expect(tree(dir)).toEqual(["config/a.toml=from pack", "mods/new.jar=new", "saves/w/level.dat=world"]);
  });

  it("puts everything back when a step fails", () => {
    const { dir, staged, tmp } = setup();
    const before = tree(dir);
    expect(() => putInPlace(dir, tmp, [...staged.values()], ["mods/old.jar"], () => { throw new Error("database"); })).toThrow("database");
    expect(tree(dir)).toEqual(before);
    const again = setup();
    stage(again.staged, { path: "mods/gone.jar", from: path.join(again.dir, "stage/none"), sha1: "x", size: 1 });
    expect(() => putInPlace(again.dir, again.tmp, [...again.staged.values()], ["mods/old.jar"], () => undefined)).toThrow();
    expect(tree(again.dir)).toEqual(before);
  });
});
