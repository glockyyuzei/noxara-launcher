import { describe, expect, it, vi } from "vitest";
import type { BrowserWindow } from "electron";
vi.mock("electron", () => ({ app: { isPackaged: false } }));
import { trustedRendererUrl, trustedSender } from "./sender";

describe("IPC sender boundary", () => {
  it("accepts only the configured development origin/page", () => {
    expect(trustedRendererUrl("http://localhost:5173/#/settings", false)).toBe(true);
    for (const url of ["https://example.com", "http://localhost:5173.evil.test/", "http://localhost:5173/other", "file:///etc/passwd", "not a url"]) expect(trustedRendererUrl(url, false)).toBe(false);
  });
  it("rejects other windows and child frames even when their URL looks trusted", () => {
    const mainFrame = { url: "http://localhost:5173/" };
    const webContents = { mainFrame };
    const window = { isDestroyed: () => false, webContents } as unknown as BrowserWindow;
    expect(trustedSender({ sender: webContents, senderFrame: mainFrame }, window)).toBe(true);
    expect(trustedSender({ sender: {}, senderFrame: mainFrame }, window)).toBe(false);
    expect(trustedSender({ sender: webContents, senderFrame: { ...mainFrame } }, window)).toBe(false);
    expect(trustedSender(null, window)).toBe(false);
  });
});
