import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ token: "tok" as string | null, calls: [] as unknown[][], answer: (_path: string): unknown => ({}), synced: 0, syncFails: false }));
vi.mock("./logger", () => ({ logger: { warn: () => undefined } }));
vi.mock("./client", () => ({ syncCloak: async () => { state.synced++; if (state.syncFails) throw new Error("offline"); } }));
vi.mock("./noxara-account", () => {
  class SiteError extends Error { constructor(readonly status: number, message: string) { super(message); } }
  return {
    SiteError, token: async () => state.token,
    readAccount: (raw: { name: string; astrals: number }) => ({ name: raw.name, astrals: raw.astrals }),
    call: async (path: string, body: unknown, token: unknown) => { state.calls.push([path, body, token]); const a = state.answer(path); if (a instanceof Error) throw a; return a; },
  };
});
import { SiteError } from "./noxara-account";
import { buyCloak, getWardrobe, readItem, wearCloak } from "./noxara-wardrobe";

const PICTURE = `/api/v1/cosmetics/texture/${"a1".repeat(16)}`;
const item = (more: object = {}) => ({ id: "silk", slot: "Cloak", name: "Silk", about: "Soft", price: 180, glow: true, texture: PICTURE, ...more });
const me = { name: "Glocky", astrals: 20, owned: ["silk", "../x", 4], worn: ["silk"] };
beforeEach(() => { state.token = "tok"; state.calls = []; state.synced = 0; state.syncFails = false; state.answer = (p) => (p.endsWith("/me") ? me : p.endsWith("/cosmetics") ? { items: [item(), item({ id: "Bad Id" })], soon: [{ name: "Halo", slot: "Hat" }, null] } : me); });

describe("Wardrobe", () => {
  it("takes only cloaks with a picture from the website", () => {
    expect(readItem(item())).toEqual({ id: "silk", name: "Silk", about: "Soft", price: 180, glow: true, picture: PICTURE });
    for (const bad of [null, item({ id: "../a" }), item({ slot: "Hat" }), item({ texture: "https://evil.example/a.png" }), item({ texture: `${PICTURE}/../../me` })]) expect(readItem(bad)).toBeNull();
  });

  it("shows what the player owns and wears", async () => {
    expect(await getWardrobe()).toEqual({ account: { name: "Glocky", astrals: 20 }, owned: ["silk"], worn: ["silk"], problem: null, items: [readItem(item())], soon: [{ name: "Halo", slot: "Hat" }] });
  });

  it("still shows the cloaks without an account, and says why", async () => {
    state.token = null;
    expect(await getWardrobe()).toMatchObject({ account: null, owned: [], problem: null, items: [{ id: "silk" }] });
    expect(state.calls).toEqual([["/api/v1/cosmetics", undefined, null]]);
    state.token = "old"; const usual = state.answer;
    state.answer = (p) => (p.endsWith("/me") ? new SiteError(401, "Sign in first") : usual(p));
    expect(await getWardrobe()).toMatchObject({ account: null, problem: expect.stringMatching(/signed out/), items: [{ id: "silk" }] });
  });

  it("changes the cloak on the website first, then in the game", async () => {
    expect(await wearCloak("silk", false)).toMatchObject({ worn: ["silk"] });
    await buyCloak("silk");
    expect(state.calls).toEqual([["/api/v1/cosmetics/wear", { item: "silk", on: false }, "tok"], ["/api/v1/cosmetics/buy", { item: "silk" }, "tok"]]);
    expect(state.synced).toBe(2);
    state.syncFails = true;
    await expect(wearCloak("silk", true)).resolves.toBeTruthy();
  });

  it("changes nothing without an account, with a strange name, or when the website says no", async () => {
    await expect(wearCloak("../me", true)).rejects.toThrow("Unknown cloak");
    state.token = null;
    await expect(buyCloak("silk")).rejects.toThrow("Connect your Noxara account");
    expect(state.calls).toEqual([]);
    state.token = "tok"; state.answer = () => new SiteError(400, "Not enough Astrals");
    await expect(buyCloak("silk")).rejects.toThrow("Not enough Astrals");
    expect(state.synced).toBe(0);
  });
});
