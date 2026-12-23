/**
 * The admin panel inside the launcher. It uses the same rules and the same history as the panel on the website.
 *
 * The launcher token alone can't open it. The admin types the password once, the website checks it and gives a key.
 * The key stays in this process: it is never saved, never sent to the window, and gone when the launcher closes.
 */
import { noteChange } from "../security/log";
import { call, SiteError, sitePicture, token } from "./noxara-account";
import type { AdminDoor, AdminRole } from "../../shared/types/ipc";

const PAGES = ["overview", "players", "player", "cosmetics", "team", "history"] as const;
const QUERY = ["q", "sort", "page", "only", "id"];
export type AdminPage = (typeof PAGES)[number];

let door: { key: string; until: number; role: AdminRole; token: string } | null = null;

const role = (v: unknown): AdminRole => (v === "owner" || v === "editor" ? v : "viewer");

export async function adminDoor(): Promise<AdminDoor> {
  // Another account in the meantime means another door.
  if (door && (door.until < Date.now() || door.token !== (await token()))) door = null;
  return door ? { open: true, role: door.role } : { open: false, role: null };
}

export async function openAdmin(password: string): Promise<AdminDoor> {
  const t = await token();
  if (!t) throw new Error("Connect your Noxara account first.");
  const r = await call<{ key?: unknown; until?: unknown; role?: unknown }>("/api/v1/admin/unlock", { password }, t);
  if (typeof r.key !== "string" || !/^\d{13}\.[\w-]{43}$/.test(r.key) || typeof r.until !== "number") throw new Error("The Noxara website sent an answer that makes no sense.");
  door = { key: r.key, until: r.until, role: role(r.role), token: t };
  noteChange("The admin panel was opened");
  return { open: true, role: door.role };
}

export function closeAdmin(): void {
  door = null;
}

/** One of the admin pages of the website. Without a body it reads, with a body it changes something. */
export async function adminCall(page: string, query: Record<string, string>, body?: object): Promise<unknown> {
  if (!PAGES.includes(page as AdminPage)) throw new Error("Unknown admin page.");
  if (!(await adminDoor()).open || !door) throw new Error("The admin panel is locked. Type your password again.");
  const q = new URLSearchParams();
  for (const k of QUERY) if (typeof query[k] === "string" && query[k]) q.set(k, query[k].slice(0, 200));
  try {
    return await call(`/api/v1/admin/${page}${q.size ? `?${q}` : ""}`, body, door.token, { "x-noxara-admin": door.key }, 2_000_000);
  } catch (err) {
    // No longer in the team, or signed out.
    if (err instanceof SiteError && (err.status === 401 || err.status === 404) && page !== "player" && page !== "cosmetics") door = null;
    throw err;
  }
}

/** A cloak picture for the window. The window itself can't load anything from the website. */
export const adminPicture = (address: string) => sitePicture(address);
