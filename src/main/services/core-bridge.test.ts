import { describe, expect, it, vi } from "vitest";
vi.mock("electron", () => ({ app: { isPackaged: false, getAppPath: () => "Z:/noxara-test-missing-sidecar" } }));
vi.mock("./logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
import { CoreBridge } from "./core-bridge";

describe("core bridge spawn failure", () => {
  it("rejects outstanding work rather than emitting an unhandled process error", async () => {
    const bridge = new CoreBridge();
    bridge.start();
    await expect(bridge.call("launch.running")).rejects.toThrow(/core process/);
    await expect(bridge.call("launch.running")).rejects.toThrow(/not running/);
  });
});
