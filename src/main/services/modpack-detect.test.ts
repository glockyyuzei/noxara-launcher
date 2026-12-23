import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loaderFromCurseForgeId, packRootFor, titleFromName } from "./modpack-detect";

const tempDirs: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "noxara-pack-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("loaderFromCurseForgeId", () => {
  it("prefixes Forge builds with the Minecraft version once", () => {
    expect(loaderFromCurseForgeId("forge-47.2.0", "1.20.1")).toEqual({
      loader: "forge",
      loaderVersion: "1.20.1-47.2.0",
    });
    expect(loaderFromCurseForgeId("forge-1.20.1-47.2.0", "1.20.1")).toEqual({
      loader: "forge",
      loaderVersion: "1.20.1-47.2.0",
    });
  });

  it("keeps NeoForge builds bare except for the 1.20.1 line", () => {
    expect(loaderFromCurseForgeId("neoforge-21.1.80", "1.21.1")).toEqual({
      loader: "neoforge",
      loaderVersion: "21.1.80",
    });
    expect(loaderFromCurseForgeId("neoforge-47.1.106", "1.20.1")).toEqual({
      loader: "neoforge",
      loaderVersion: "1.20.1-47.1.106",
    });
  });

  it("passes Fabric and Quilt builds through", () => {
    expect(loaderFromCurseForgeId("fabric-0.16.5", "1.21.1")).toEqual({
      loader: "fabric",
      loaderVersion: "0.16.5",
    });
    expect(loaderFromCurseForgeId("quilt-0.27.0", "1.20.4")).toEqual({
      loader: "quilt",
      loaderVersion: "0.27.0",
    });
  });

  it("falls back to vanilla for missing or unknown loaders", () => {
    expect(loaderFromCurseForgeId(undefined, "1.20.1")).toEqual({ loader: "vanilla", loaderVersion: null });
    expect(loaderFromCurseForgeId("", "1.20.1")).toEqual({ loader: "vanilla", loaderVersion: null });
    expect(loaderFromCurseForgeId("liteloader-1.12.2", "1.12.2")).toEqual({ loader: "vanilla", loaderVersion: null });
  });

  it("returns the loader without a build when the pack has no pinned version", () => {
    expect(loaderFromCurseForgeId("fabric", "1.20.1")).toEqual({ loader: "fabric", loaderVersion: null });
    expect(loaderFromCurseForgeId("forge-47.2.0", "")).toEqual({ loader: "forge", loaderVersion: null });
  });
});

describe("titleFromName", () => {
  it("turns filenames and folder names into readable names", () => {
    expect(titleFromName("my_cool-pack-v1.2.zip")).toBe("My Cool Pack V1.2");
    expect(titleFromName("Better MC [FORGE] 20.mrpack")).toBe("Better MC [FORGE] 20");
  });

  it("never returns an empty name", () => {
    expect(titleFromName(".zip")).toBe("Imported Modpack");
  });
});

describe("packRootFor", () => {
  it("keeps the extraction root when it already holds pack folders", () => {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, "mods"));
    expect(packRootFor(dir)).toBe(dir);
  });

  it("descends into a single wrapping folder", () => {
    const dir = tempDir();
    const nested = path.join(dir, "MyPack");
    fs.mkdirSync(path.join(nested, "config"), { recursive: true });
    expect(packRootFor(dir)).toBe(nested);
  });

  it("falls back to the extraction root when no markers exist", () => {
    const dir = tempDir();
    fs.writeFileSync(path.join(dir, "readme.txt"), "hello");
    expect(packRootFor(dir)).toBe(dir);
  });
});
