import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ root: "", call: vi.fn() }));
vi.mock("./core-bridge", () => ({ coreBridge: { call: state.call } }));
vi.mock("./settings", () => ({ getSettings: () => ({ maxConcurrentDownloads: 2, downloadRetryCount: 1, downloadTimeoutSec: 5 }) }));
vi.mock("../filesystem/paths", () => ({
  librariesDir: () => path.join(state.root, "libraries"),
  assetsDir: () => path.join(state.root, "assets"),
  versionsDir: () => path.join(state.root, "versions"),
}));
import { ensureVersionAssetsAndLibraries } from "./game-files";

const index = '{"objects":{"test/sound":{"hash":"0123456789012345678901234567890123456789","size":7}}}';
const detail = {
  id: "1.21.4", assets: "19",
  downloads: { client: { url: "https://piston-data.mojang.com/client", sha1: "abc", size: 1 } },
  libraries: [],
  assetIndex: { id: "19", url: "https://piston-data.mojang.com/index", sha1: createHash("sha1").update(index).digest("hex"), size: Buffer.byteLength(index) },
};
const indexPath = () => path.join(state.root, "assets", "indexes", "19.json");

beforeEach(() => {
  state.root = fs.mkdtempSync(path.join(os.tmpdir(), "noxara-files-test-"));
  state.call.mockReset().mockResolvedValue({ failed: [] });
  fs.mkdirSync(path.dirname(indexPath()), { recursive: true });
});
afterEach(() => { vi.unstubAllGlobals(); fs.rmSync(state.root, { recursive: true, force: true }); });

describe("installed asset index", () => {
  it("prepares installed assets without network when the cached index matches its digest", async () => {
    fs.writeFileSync(indexPath(), index);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("disconnected")));
    await expect(ensureVersionAssetsAndLibraries(detail, path.join(state.root, "natives"))).resolves.toMatchObject({
      assetsDirPath: path.join(state.root, "assets"),
    });
    const tasks = state.call.mock.calls[0][1].tasks;
    expect(tasks).toContainEqual(expect.objectContaining({ label: "asset:test/sound", sha1: "0123456789012345678901234567890123456789" }));
  });

  it("repairs a corrupt cache and preserves the exact verified response bytes", async () => {
    fs.writeFileSync(indexPath(), "{}");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(index)));
    await ensureVersionAssetsAndLibraries(detail, path.join(state.root, "natives"));
    expect(fs.readFileSync(indexPath(), "utf8")).toBe(index);
  });

  it("rejects a mismatched downloaded index before replacing local data", async () => {
    fs.writeFileSync(indexPath(), "old");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response('{"objects":{}}')));
    await expect(ensureVersionAssetsAndLibraries(detail, path.join(state.root, "natives"))).rejects.toThrow(/integrity/i);
    expect(fs.readFileSync(indexPath(), "utf8")).toBe("old");
  });
});
