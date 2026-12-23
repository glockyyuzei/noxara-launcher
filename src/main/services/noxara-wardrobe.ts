/**
 * The wardrobe inside the launcher. The website stays in charge: it checks who owns what, and what it costs.
 * After every change the game gets the new cloak too, also while it is running (see syncCloak in client.ts).
 */
import { syncCloak } from "./client";
import { logger } from "./logger";
import { call, readAccount, SiteError, token } from "./noxara-account";
import type { Wardrobe, WardrobeItem } from "../../shared/types/ipc";

const ID = /^[a-z0-9-]{1,40}$/, PICTURE = /^\/api\/v1\/cosmetics\/texture\/[0-9a-f]{32}$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && ID.test(x)).slice(0, 500) : []);

/** Only what the page needs, and only addresses that belong to the website. */
export function readItem(raw: unknown): WardrobeItem | null {
  const r = (raw ?? {}) as Record<string, unknown>, id = text(r.id, 40), picture = text(r.texture, 200);
  if (!ID.test(id) || r.slot !== "Cloak" || !PICTURE.test(picture)) return null;
  return { id, name: text(r.name, 40) || id, about: text(r.about, 200), price: typeof r.price === "number" && r.price >= 0 ? Math.floor(r.price) : 0, picture, glow: r.glow === true };
}
const mine = (raw: unknown) => { const r = raw as Record<string, unknown>; return { account: readAccount(raw), owned: ids(r.owned), worn: ids(r.worn) }; };

export async function getWardrobe(): Promise<Wardrobe> {
  let t = await token(), me: ReturnType<typeof mine> | null = null, problem: string | null = null;
  if (t) {
    try { me = mine(await call("/api/v1/me", undefined, t)); }
    // The cloaks can still be looked at. The page says what is wrong with the account.
    catch (err) { t = null; problem = err instanceof SiteError && err.status === 401 ? "You were signed out. Connect your Noxara account again." : err instanceof Error ? err.message : "The Noxara website did not answer."; }
  }
  const shop = await call<{ items?: unknown; soon?: unknown }>("/api/v1/cosmetics", undefined, t);
  return {
    account: me?.account ?? null, owned: me?.owned ?? [], worn: me?.worn ?? [], problem,
    items: (Array.isArray(shop.items) ? shop.items : []).map(readItem).filter((i): i is WardrobeItem => i !== null).slice(0, 500),
    soon: (Array.isArray(shop.soon) ? shop.soon : []).slice(0, 20).map((s) => ({ name: text((s as Record<string, unknown>)?.name, 30), slot: text((s as Record<string, unknown>)?.slot, 20) })).filter((s) => s.name),
  };
}

async function change(path: "buy" | "wear", id: string, more: object = {}): Promise<Pick<Wardrobe, "account" | "owned" | "worn">> {
  if (!ID.test(id)) throw new Error("Unknown cloak.");
  const t = await token();
  if (!t) throw new Error("Connect your Noxara account first.");
  const now = mine(await call(`/api/v1/cosmetics/${path}`, { item: id, ...more }, t));
  await syncCloak().catch((err) => logger.warn("[wardrobe] the game keeps the old cloak until the next start", { error: err instanceof Error ? err.message : String(err) }));
  return now;
}
/** Puts a cloak on (true) or takes it off. */
export const wearCloak = (id: string, on: boolean) => change("wear", id, { on });
/** Pays with Astrals. The website puts it on right away. */
export const buyCloak = (id: string) => change("buy", id);
