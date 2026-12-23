import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const vault = new Map<string, string>();
const opened: string[] = [];
const profiles: string[] = [];
vi.mock("keytar", () => ({
  getPassword: async (_s: string, k: string) => vault.get(k) ?? null,
  setPassword: async (_s: string, k: string, v: string) => void vault.set(k, v),
  deletePassword: async (_s: string, k: string) => vault.delete(k),
}));
vi.mock("electron", () => ({ app: { isPackaged: false, getPath: () => "" }, shell: { openExternal: async (url: string) => void opened.push(url) } }));
vi.mock("../security/log", () => ({ noteChange: () => undefined, blocked: (_k: string, m: string) => new Error(m) }));
vi.mock("./logger", () => ({ logger: { debug: () => undefined, warn: () => undefined } }));
vi.mock("./settings", () => ({ getSettings: () => ({ shareOnline: true }) }));
vi.mock("./accounts", () => ({ listAccounts: () => [], createOfflineProfile: (n: string) => void profiles.push(n), getActiveAccount: () => null, resolveMinecraftSession: async () => ({}) }));

const ME = { name: "Glocky_1", email: "a@b.co", minecraft: null, astrals: 7, streak: 3, today: 1, claimed: true, canClaim: true, owned: ["silk"], secret: "no" };
let answer: (path: string, body: Record<string, unknown>, req: IncomingMessage) => [number, unknown];
let server: Server;
let site: typeof import("./noxara-account");

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => (raw += d));
    req.on("end", () => {
      const [status, body] = answer(req.url!, raw ? JSON.parse(raw) : {}, req);
      res.writeHead(status, { "content-type": "application/json" }).end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.NOXARA_SITE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  site = await import("./noxara-account");
});
afterAll(() => server.close());
beforeEach(() => { vault.clear(); opened.length = 0; profiles.length = 0; });

describe("Noxara account", () => {
  it("is not connected without a token, and asks nobody", async () => {
    answer = () => { throw new Error("no call expected"); };
    expect(await site.getNoxaraAccount()).toBeNull();
  });

  it("collects the day once and passes on only known fields", async () => {
    vault.set("noxara-account", "tok");
    answer = (path, _b, req) => {
      expect(req.headers.authorization).toBe("Bearer tok");
      return path === "/api/v1/me" ? [200, { ...ME, claimed: false }] : [200, { amount: 2, me: { ...ME, astrals: 9 } }];
    };
    const account = await site.getNoxaraAccount();
    expect(account).toMatchObject({ astrals: 9, collected: 2, owned: 1 });
    expect(JSON.stringify(account)).not.toMatch(/tok|secret/);
  });

  it("forgets the token when the website signed it out, but keeps it when the website is down", async () => {
    vault.set("noxara-account", "tok");
    answer = () => [500, { error: "Something went wrong" }];
    await expect(site.getNoxaraAccount()).rejects.toThrow("Something went wrong");
    expect(vault.has("noxara-account")).toBe(true);
    answer = () => [404, "<html>old site</html>"];
    await expect(site.getNoxaraAccount()).rejects.toThrow("not online yet");
    expect(vault.has("noxara-account")).toBe(true);
    answer = () => [401, { error: "Sign in first" }];
    expect(await site.getNoxaraAccount()).toBeNull();
    expect(vault.has("noxara-account")).toBe(false);
  });

  it("refuses to open anything that is not the website", async () => {
    vault.set("noxara-account", "tok");
    for (const url of ["https://evil.example/x", "file:///C:/Windows/System32/calc.exe", "//evil.example"]) {
      answer = () => [200, { url }];
      await expect(site.openNoxaraWebsite()).rejects.toThrow("wrong address");
    }
    answer = () => [200, { url: "/from-launcher#abc" }];
    await site.openNoxaraWebsite();
    expect(opened).toEqual([`${process.env.NOXARA_SITE_URL}/from-launcher#abc`]);
  });

  it("connects with a code, makes a profile with the same name, and never shows the device code", async () => {
    let polls = 0;
    answer = (path) => path === "/api/auth/device/code" ? [200, { user_code: "ABCD1234", device_code: "hidden-device", verification_uri_complete: "/link?user_code=ABCD1234", interval: 1, expires_in: 600 }]
      : path === "/api/auth/device/token" ? (++polls < 2 ? [400, { error: "authorization_pending" }] : [200, { access_token: "new-token" }]) : [200, ME];
    const login = await site.startNoxaraLogin();
    expect(JSON.stringify(login)).not.toContain("hidden-device");
    expect(login.code).toBe("ABCD1234");
    expect((await site.completeNoxaraLogin(login.id)).name).toBe("Glocky_1");
    expect(vault.get("noxara-account")).toBe("new-token");
    expect(profiles).toEqual(["Glocky_1"]);
    await expect(site.completeNoxaraLogin(login.id)).rejects.toThrow("no longer active");
  }, 20_000);

  it("a closed window never connects an account", async () => {
    answer = (path) => path === "/api/auth/device/code" ? [200, { user_code: "ABCD1234", device_code: "d", verification_uri_complete: "/link", interval: 1 }] : [200, { access_token: "late" }];
    const login = await site.startNoxaraLogin(), result = site.completeNoxaraLogin(login.id);
    site.cancelNoxaraLogin();
    await expect(result).rejects.toThrow("cancelled");
    expect(vault.size).toBe(0);
  }, 20_000);

  it("fetches the worn cloak once, and only a real picture from the website", async () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "cloaks-")), hash = "0123456789abcdef".repeat(2), png = "\x89PNG\r\n\x1a\n";
    expect(await site.wornCloak(folder)).toBeNull(); // not connected
    vault.set("noxara-account", "tok");
    let texture = `/api/v1/cosmetics/texture/${hash}`, picture: string = "<html>", asked = 0;
    answer = (p) => p === "/api/v1/me" ? [200, { ...ME, worn: ["nocturne", "../x"] }] : p.startsWith("/api/v1/cosmetics?") ? [200, { items: [{ id: "nocturne", slot: "Cloak", glow: true, texture }] }] : (asked += 1, [200, Buffer.from(picture, "latin1")]);
    expect(await site.wornCloak(folder)).toBeNull(); // not a picture
    expect(fs.readdirSync(folder)).toEqual([]);
    picture = png;
    expect(await site.wornCloak(folder)).toEqual({ file: path.join(folder, `${hash}.png`), glow: true });
    expect(await site.wornCloak(folder)).not.toBeNull();
    expect(asked).toBe(2);
    texture = "https://evil.example/a.png";
    expect(await site.wornCloak(folder)).toBeNull();
  });
});

describe("admin panel", () => {
  const key = `${Date.now() + 3600_000}.${"k".repeat(43)}`;
  it("needs the password, keeps the key to itself, and only asks for known pages", async () => {
    const admin = await import("./noxara-admin");
    vault.set("noxara-account", "tok");
    const asked: string[] = [];
    answer = (path, body, req) => {
      asked.push(path);
      if (path === "/api/v1/admin/unlock") return body.password === "right" ? [200, { key, until: Date.now() + 3600_000, role: "editor" }] : [403, { error: "This password is wrong" }];
      return req.headers["x-noxara-admin"] === key ? [200, { ok: path }] : [404, { error: "Not found" }];
    };
    await expect(admin.adminCall("overview", {})).rejects.toThrow("locked");
    expect(asked).toEqual([]);
    await expect(admin.openAdmin("wrong")).rejects.toThrow("This password is wrong");
    const door = await admin.openAdmin("right");
    expect(door).toEqual({ open: true, role: "editor" }); expect(JSON.stringify(door)).not.toContain("kkk");
    expect(await admin.adminCall("players", { q: "a&b=c", evil: "1", page: "" })).toEqual({ ok: "/api/v1/admin/players?q=a%26b%3Dc" });
    for (const bad of ["unlock", "../me", "overview/../../me", "", "Overview"]) await expect(admin.adminCall(bad, {})).rejects.toThrow("Unknown admin page");
    // Another account can't use a door that is still open.
    vault.set("noxara-account", "someone else"); expect((await admin.adminDoor()).open).toBe(false);
    vault.set("noxara-account", "tok"); await admin.openAdmin("right"); admin.closeAdmin(); expect((await admin.adminDoor()).open).toBe(false);
    // Removed from the team in the meantime: the door closes.
    await admin.openAdmin("right"); answer = () => [404, { error: "Not found" }];
    await expect(admin.adminCall("overview", {})).rejects.toThrow("Not found"); expect((await admin.adminDoor()).open).toBe(false);
  });
  it("shows only real cloak pictures from the website", async () => {
    const good = "/api/v1/cosmetics/texture/" + "a".repeat(32), png = Buffer.from("89504e470d0a1a0a00", "hex");
    answer = () => [200, png]; expect(await site.sitePicture(good)).toBe(`data:image/png;base64,${png.toString("base64")}`);
    answer = () => [200, "<svg/>"]; await expect(site.sitePicture(good)).rejects.toThrow("could not be loaded");
    for (const bad of ["/api/v1/me", "https://evil.example/x.png", good + "/../../me", "//evil.example"]) await expect(site.sitePicture(bad)).rejects.toThrow("not a cloak picture");
  });
});
