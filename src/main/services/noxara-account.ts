/**
 * The Noxara account from the website. It holds the Astrals and cosmetics.
 *
 * Signing in works with a code: the launcher shows it, the player says yes on the website.
 * The launcher never sees the password. The token it gets is kept by Windows, next to the
 * Microsoft ones, and never goes to the window or into a log.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { app, shell } from "electron";
import * as keytar from "keytar";
import { allowDevSite } from "../security/hosts";
import { noteChange } from "../security/log";
import { fetchWithTimeout, readCapped } from "./http";
import { createOfflineProfile, getActiveAccount, listAccounts, resolveMinecraftSession } from "./accounts";
import { getSettings } from "./settings";
import { logger } from "./logger";
import { NOXARA_SITE, NOXARA_SITE_DEV } from "../../shared/constants/site";
import type { NoxaraAccount, NoxaraLoginInfo } from "../../shared/types/ipc";

const SERVICE = "NoxaraLauncher";
const KEY = "noxara-account";
const CLIENT = "noxara-launcher";
const BEAT_MS = 60_000;

let site = "";
function origin(): string {
  if (site) return site;
  if (app.isPackaged) return (site = NOXARA_SITE);
  site = new URL(process.env.NOXARA_SITE_URL || NOXARA_SITE_DEV).origin;
  allowDevSite(site);
  return site;
}

/** While developing: the website on this PC when it runs, else the real one. */
let looked: Promise<void> | null = null;
function pickSite(): Promise<void> {
  if (app.isPackaged || process.env.NOXARA_SITE_URL) return Promise.resolve();
  return (looked ??= fetchWithTimeout(`${origin()}/api/v1/me`, {}, 4_000, undefined, { hosts: [new URL(origin()).hostname] }).then(() => undefined, () => {
    site = NOXARA_SITE;
    logger.debug("[noxara] no website on this PC, using the real one");
  }));
}

export class SiteError extends Error {
  constructor(readonly status: number, message: string, readonly code = "") { super(message); }
}

export async function call<T>(path: string, body?: object, token?: string | null, more: Record<string, string> = {}, most = 200_000): Promise<T> {
  await pickSite();
  const base = origin(), headers: Record<string, string> = { accept: "application/json", ...more };
  if (body) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetchWithTimeout(base + path, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined }, 15_000, undefined, { hosts: [new URL(base).hostname] });
  } catch {
    throw new SiteError(0, app.isPackaged ? "The Noxara website did not answer. Try again later." : `The website did not answer at ${base}.`);
  }
  let data: Record<string, unknown> | null = null;
  try { data = JSON.parse((await readCapped(res, most)).toString("utf8")); } catch { /* not JSON, handled below */ }
  if (res.ok && data) return data as T;
  const text = typeof data?.error_description === "string" ? data.error_description : typeof data?.error === "string" ? data.error : typeof data?.message === "string" ? data.message : "";
  throw new SiteError(res.status, !data ? "Noxara accounts are not online yet." : res.status === 429 ? "Too many tries. Wait a minute." : text || "The Noxara website could not do this.", typeof data?.error === "string" ? data.error : "");
}

/** Only ever opens a page of the Noxara website, no matter what the answer said. */
async function openPage(url: string): Promise<void> {
  const page = new URL(url, origin());
  if (page.origin !== origin()) throw new Error("The website sent a wrong address.");
  await shell.openExternal(page.href);
}

export const token = () => keytar.getPassword(SERVICE, KEY);
const text = (v: unknown, max = 64) => (typeof v === "string" ? v.slice(0, max) : "");
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);

/** Keeps what the pages need, and nothing the website adds later by surprise. */
export function readAccount(raw: unknown, collected = 0): NoxaraAccount {
  const r = (raw ?? {}) as Record<string, unknown>, mc = r.minecraft as { name?: unknown } | null, name = text(r.name, 16);
  if (!/^\w{1,16}$/.test(name)) throw new Error("The Noxara website sent an answer that makes no sense.");
  return {
    name, email: text(r.email, 200) || null, minecraft: mc ? text(mc.name, 16) || null : null,
    astrals: count(r.astrals), streak: count(r.streak), today: count(r.today), admin: r.admin === "owner" || r.admin === "editor" || r.admin === "viewer" ? r.admin : null, claimed: r.claimed === true, canClaim: r.canClaim === true,
    owned: Array.isArray(r.owned) ? r.owned.length : 0, collected,
  };
}

let known: NoxaraAccount | null = null;
let day = "";
const today = () => new Date().toISOString().slice(0, 10);

/** The account as it is on the website now. Also collects the reward of the day. null means not connected. */
export async function getNoxaraAccount(): Promise<NoxaraAccount | null> {
  const t = await token();
  if (!t) return (known = null);
  try {
    let account = readAccount(await call("/api/v1/me", undefined, t));
    if (account.canClaim && !account.claimed) {
      try {
        const got = await call<{ amount: number; me: unknown }>("/api/v1/astrals/claim", {}, t);
        account = readAccount(got.me, count(got.amount));
      } catch { /* collected on another device a moment ago */ }
    }
    day = today();
    return (known = account);
  } catch (err) {
    if (err instanceof SiteError && err.status === 401) {
      // Signed out on the website, or banned.
      await keytar.deletePassword(SERVICE, KEY).catch(() => undefined);
      noteChange("The Noxara account was signed out on the website");
      return (known = null);
    }
    throw err;
  }
}

/* Sign in ------------------------------------------------------------------ */

let waiting: { id: string; device: string; page: string; every: number; until: number; cancel: AbortController } | null = null;

export async function startNoxaraLogin(): Promise<NoxaraLoginInfo> {
  cancelNoxaraLogin();
  const r = await call<Record<string, unknown>>("/api/auth/device/code", { client_id: CLIENT });
  const code = text(r.user_code, 16), device = text(r.device_code, 200), page = text(r.verification_uri_complete, 500);
  if (!/^[A-Z0-9-]{4,16}$/i.test(code) || !device || !page) throw new Error("The Noxara website sent an answer that makes no sense.");
  const seconds = Math.min(count(r.expires_in) || 600, 1800);
  waiting = { id: randomUUID(), device, page, every: Math.max(5, count(r.interval)), until: Date.now() + seconds * 1000, cancel: new AbortController() };
  return { id: waiting.id, code };
}

export async function openNoxaraLogin(id: string): Promise<void> {
  if (waiting?.id !== id) throw new Error("This sign-in is no longer active. Start again.");
  await openPage(waiting.page);
}

export function cancelNoxaraLogin(): void {
  waiting?.cancel.abort();
  waiting = null;
}

/** Waits until the player says yes on the website. */
export async function completeNoxaraLogin(id: string): Promise<NoxaraAccount> {
  const login = waiting;
  if (!login || login.id !== id) throw new Error("This sign-in is no longer active. Start again.");
  try {
    while (Date.now() < login.until) {
      await new Promise((r) => setTimeout(r, login.every * 1000));
      if (login.cancel.signal.aborted) throw new Error("Sign-in cancelled.");
      try {
        const r = await call<{ access_token?: unknown }>("/api/auth/device/token", { grant_type: "urn:ietf:params:oauth:grant-type:device_code", device_code: login.device, client_id: CLIENT });
        const t = text(r.access_token, 500);
        if (!t) throw new Error("The Noxara website sent an answer that makes no sense.");
        if (login.cancel.signal.aborted) throw new Error("Sign-in cancelled.");
        await keytar.setPassword(SERVICE, KEY, t);
        const account = await getNoxaraAccount();
        if (!account) throw new Error("The sign-in did not work. Start again.");
        // The same name is ready to play with, like it was registered on the website.
        if (!listAccounts().some((a) => a.username.toLowerCase() === account.name.toLowerCase()) && /^\w{3,16}$/.test(account.name)) createOfflineProfile(account.name);
        noteChange("A Noxara account was connected");
        return account;
      } catch (err) {
        if (!(err instanceof SiteError)) throw err;
        if (err.code === "authorization_pending" || err.status === 0 || err.status === 429) continue;
        if (err.code === "slow_down") { login.every += 5; continue; }
        throw new Error(err.code === "access_denied" ? "You chose No on the website." : err.code === "expired_token" ? "The code has expired. Start again." : err.message);
      }
    }
    throw new Error("The code has expired. Start again.");
  } finally {
    if (waiting === login) waiting = null;
  }
}

export async function disconnectNoxara(): Promise<void> {
  const t = await token();
  await keytar.deletePassword(SERVICE, KEY).catch(() => undefined);
  known = null;
  noteChange("The Noxara account was disconnected");
  // Also ends it on the website. If that fails, the player can still remove the device there.
  if (t) await call("/api/auth/sign-out", {}, t).catch(() => undefined);
}

/** Opens the website already signed in. The link works once, for two minutes. */
export async function openNoxaraWebsite(): Promise<void> {
  const t = await token();
  if (!t) throw new Error("Connect your Noxara account first.");
  const { url } = await call<{ url: string }>("/api/v1/open-website", {}, t);
  await openPage(url);
}

/** Proves to the website that the active Microsoft account belongs to this player. The
 * Minecraft token only goes to Mojang, the same way it does when joining a server. */
export async function linkMinecraft(): Promise<NoxaraAccount | null> {
  const t = await token(), active = getActiveAccount();
  if (!t) throw new Error("Connect your Noxara account first.");
  if (active?.kind !== "microsoft") throw new Error("Switch to your Microsoft account first.");
  const session = await resolveMinecraftSession(active.id);
  const { serverId } = await call<{ serverId: string }>("/api/v1/minecraft/start", {}, t);
  if (!/^[0-9a-f]{40}$/.test(serverId)) throw new Error("The Noxara website sent an answer that makes no sense.");
  const joined = await fetchWithTimeout("https://sessionserver.mojang.com/session/minecraft/join", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ accessToken: session.accessToken, selectedProfile: session.uuid.replaceAll("-", ""), serverId }),
  }, 15_000);
  if (!joined.ok) throw new Error("Minecraft could not confirm your account. Try again later.");
  await call("/api/v1/minecraft/finish", { username: session.username, serverId }, t);
  noteChange("Minecraft was linked to the Noxara account");
  return getNoxaraAccount();
}

/* The game ------------------------------------------------------------------- */

export const siteOrigin = () => origin();

/** What the game shows instead of the account token, to see who else uses Noxara. It can do nothing else and lasts one day. */
export async function gamePass(): Promise<string | null> {
  const t = await token();
  if (!t) return null;
  const pass = text((await call<{ pass?: unknown }>("/api/v1/game-pass", {}, t)).pass, 301);
  return /^[\w.-]{20,300}$/.test(pass) ? pass : null;
}

/** The cloak that the player wears on the website, as a file. The address of a picture holds its hash, so it is loaded once. */
export async function wornCloak(folder: string): Promise<{ file: string; glow: boolean } | null> {
  const t = await token();
  if (!t) return null;
  const me = await call<{ worn?: unknown }>("/api/v1/me", undefined, t);
  const ids = (Array.isArray(me.worn) ? me.worn : []).filter((id): id is string => typeof id === "string" && /^[a-z0-9-]{1,40}$/.test(id)).slice(0, 10);
  if (!ids.length) return null;
  const { items } = await call<{ items?: Array<Record<string, unknown>> }>(`/api/v1/cosmetics?ids=${ids.join(",")}`, undefined, t);
  const cloak = Array.isArray(items) ? items.find((i) => i?.slot === "Cloak") : undefined, hash = /^\/api\/v1\/cosmetics\/texture\/([0-9a-f]{32})$/.exec(text(cloak?.texture, 200))?.[1];
  if (!cloak || !hash) return null;
  const file = path.join(folder, `${hash}.png`);
  if (!fs.existsSync(file)) {
    const base = origin(), res = await fetchWithTimeout(`${base}/api/v1/cosmetics/texture/${hash}`, {}, 10_000, undefined, { hosts: [new URL(base).hostname] });
    const data = res.ok ? await readCapped(res, 2_500_000) : null;
    if (!data || data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return null;
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(`${file}.new`, data);
    fs.renameSync(`${file}.new`, file);
  }
  return { file, glow: cloak.glow === true };
}

/** A cloak picture as text that the window can show. Only the addresses that the website itself uses. */
export async function sitePicture(address: string): Promise<string> {
  if (!/^\/api\/v1\/cosmetics\/texture\/[0-9a-f]{32}$/.test(address)) throw new Error("This is not a cloak picture.");
  const base = origin(), res = await fetchWithTimeout(base + address, {}, 10_000, undefined, { hosts: [new URL(base).hostname] });
  const data = res.ok ? await readCapped(res, 2_500_000) : null;
  if (!data || data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("The picture could not be loaded.");
  return `data:image/png;base64,${data.toString("base64")}`;
}

/* Online count -------------------------------------------------------------- */

const run = randomUUID();
let timer: NodeJS.Timeout | null = null;

/** Once a minute: says that a launcher is open, for the online number that the Noxara team sees. It sends a random
 * number that changes with every start, and nothing about the player. Can be turned off. */
export function startNoxaraService(): void {
  if (timer) return;
  const beat = () => {
    if (getSettings().shareOnline) void call("/api/v1/live", { id: run, kind: "launcher" }).catch((err) => logger.debug("[noxara] live count", { error: err instanceof Error ? err.message : String(err) }));
    // The launcher stayed open over night: collect the next day too.
    if (known && day !== today()) void getNoxaraAccount().catch(() => undefined);
  };
  beat();
  timer = setInterval(beat, BEAT_MS);
  timer.unref();
}
