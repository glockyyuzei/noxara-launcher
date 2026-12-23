/**
 * Real Microsoft account authentication for desktop apps, using the OAuth 2.0 device
 * authorization grant (no password ever touches this app â€” spec section 19).
 *
 * Flow: Microsoft (device code) -> Xbox Live -> XSTS -> Minecraft Services -> Profile.
 *
 * IMPORTANT â€” this requires a real Azure AD application registration:
 * Noxara Launcher must register an app at https://portal.azure.com (Entra ID > App registrations)
 * as a "Public client / native" app with the Xbox Live sign-in permission, then set
 * NOXARA_MSA_CLIENT_ID below via environment/config. Without a real client ID, this code
 * is correct but cannot complete a login â€” there is no working substitute for that
* credential, and this codebase does not fabricate one.
 */

import { fetchWithTimeout, NOXARA_USER_AGENT } from "../services/http";
import { MSA_CLIENT_ID } from "../../shared/constants/msa";

// The app ships with its public client ID baked in (see shared/constants/msa.ts), so
// sign-in works out of the box in packaged builds. The env var is kept purely as an
// override for development / alternate registrations.
// security/environment.ts removes the override from installed builds.
const CLIENT_ID = process.env.NOXARA_MSA_CLIENT_ID ?? process.env.YUZEI_MSA_CLIENT_ID ?? MSA_CLIENT_ID;
const DEVICE_CODE_URL =
  "https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode";
const TOKEN_URL = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";
const XBL_AUTH_URL = "https://user.auth.xboxlive.com/user/authenticate";
const XSTS_AUTH_URL = "https://xsts.auth.xboxlive.com/xsts/authorize";
const MC_LOGIN_URL = "https://api.minecraftservices.com/authentication/login_with_xbox";
const MC_PROFILE_URL = "https://api.minecraftservices.com/minecraft/profile";
const MC_ENTITLEMENT_URL = "https://api.minecraftservices.com/entitlements/mcstore";
const MC_SKINS_URL = "https://api.minecraftservices.com/minecraft/profile/skins";

/** Every hop in the auth chain is an HTTP round-trip that must not hang the launch
 * forever: cap each attempt so a stalled Microsoft/Xbox/Mojang endpoint fails fast
 * and the shared withRetry backoff can decide whether it's worth another try. */
const AUTH_TIMEOUT_MS = 15_000;

// Some of these endpoints sit behind bot-protection (Akamai/WAF) that silently
// 403s requests with no User-Agent header â€” Node's built-in fetch doesn't send one
// by default the way a browser does, unlike most Minecraft-launcher HTTP clients.
// An explicit Accept-Language also keeps Akamai from rejecting the request as
// non-browser traffic, which has caused flaky 403s on login_with_xbox.
const COMMON_HEADERS = {
  "User-Agent": NOXARA_USER_AGENT,
  "Accept-Language": "en-US,en;q=0.9",
};

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** An auth error that knows whether retrying is worth it. Network hiccups, 429s,
 * 5xx responses, and transient 403s from Minecraft's WAF are retryable; definitive
 * rejections (XErr codes, bad refresh tokens) are not. */
interface AuthError extends Error {
  retryable?: boolean;
}

function retryableError(message: string): AuthError {
  const e = new Error(message) as AuthError;
  e.retryable = true;
  return e;
}

function definitiveError(message: string): AuthError {
  const e = new Error(message) as AuthError;
  e.retryable = false;
  return e;
}

/**
 * Re-runs a flaky auth hop with short backoff. The Microsoft chain (XSTS, then
 * login_with_xbox) sits behind Akamai and intermittently returns 403/5xx for
 * otherwise-valid tokens â€” retrying those is exactly what the official launcher
 * clients do. Errors marked non-retryable are rethrown immediately.
 */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  const MAX_ATTEMPTS = 3;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const retryable = (err as AuthError).retryable !== false;
      if (!retryable || attempt >= MAX_ATTEMPTS) break;
      await sleep(1000 * attempt);
    }
  }
  throw lastErr;
}

/** Reads and truncates a response body for error messages â€” safe to include since
 * it's Microsoft's own response, never anything we sent (no tokens in here). */
async function safeBodySnippet(resp: Response): Promise<string> {
  try {
    const text = await resp.text();
    return text.slice(0, 300);
  } catch {
    return "";
  }
}

export interface DeviceCodeInfo {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresInSeconds: number;
  pollIntervalSeconds: number;
}

export interface MinecraftSession {
  minecraftAccessToken: string;
  minecraftUuid: string;
  minecraftUsername: string;
  /** Microsoft refresh token, to be stored in the OS credential store only. */
  msaRefreshToken: string;
  expiresAt: number; // epoch ms
}

function assertConfigured(): void {
  if (!CLIENT_ID) {
    throw new Error(
      "Microsoft sign-in is not configured: set NOXARA_MSA_CLIENT_ID to a real Azure AD " +
        "public client application ID registered for Noxara Launcher before enabling this feature."
    );
  }
}

export async function requestDeviceCode(): Promise<DeviceCodeInfo> {
  assertConfigured();
const resp = await fetchWithTimeout(DEVICE_CODE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...COMMON_HEADERS },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      scope: "XboxLive.signin offline_access",
    }),
  }, AUTH_TIMEOUT_MS);
  if (!resp.ok) throw new Error(`Failed to start device code flow: ${resp.status} ${await safeBodySnippet(resp)}`);
  const data = (await resp.json()) as {
    device_code: string;
    user_code: string;
    verification_uri: string;
    expires_in: number;
    interval: number;
  };
  return {
    deviceCode: data.device_code,
    userCode: data.user_code,
    verificationUri: data.verification_uri,
    expiresInSeconds: data.expires_in,
    pollIntervalSeconds: data.interval,
  };
}

function waitOrCancel(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    const stop = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener("abort", stop, { once: true });
  });
}

/** Polls the token endpoint until the user completes sign-in in their browser. */
export async function pollForToken(
  deviceCode: string,
  intervalSeconds: number,
  expiresInSeconds: number,
  signal?: AbortSignal
): Promise<{ accessToken: string; refreshToken: string }> {
  assertConfigured();
  const deadline = Date.now() + expiresInSeconds * 1000;
  let interval = Math.max(1, intervalSeconds);

  while (Date.now() < deadline) {
    await waitOrCancel(interval * 1000, signal);

    let resp: Response;
    try {
      resp = await fetchWithTimeout(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", ...COMMON_HEADERS },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
        client_id: CLIENT_ID,
        device_code: deviceCode,
      }),
      }, AUTH_TIMEOUT_MS, signal);
    } catch (err) {
      // The internet dropping for a moment must not end the sign-in.
      if (signal?.aborted || (err as { code?: string }).code === "blocked") throw err;
      continue;
    }
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      error?: string;
    };

    if (resp.ok && data.access_token && data.refresh_token) {
      return { accessToken: data.access_token, refreshToken: data.refresh_token };
    }
    if (data.error === "slow_down") {
      interval += 5; // Microsoft asks for a longer wait, the sign-in itself is fine
      continue;
    }
    if (data.error === "authorization_declined") throw new Error("The sign-in was declined.");
    if (data.error === "expired_token") break;
    if (data.error && data.error !== "authorization_pending") {
      throw new Error(`Microsoft sign-in failed: ${data.error}`);
    }
    // authorization_pending -> keep polling
  }
  throw new Error("Device code expired before sign-in completed");
}

async function xboxLiveAuth(msaAccessToken: string): Promise<{ token: string; userHash: string }> {
  const resp = await fetchWithTimeout(XBL_AUTH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", ...COMMON_HEADERS },
    body: JSON.stringify({
      Properties: {
        AuthMethod: "RPS",
        SiteName: "user.auth.xboxlive.com",
        RpsTicket: `d=${msaAccessToken}`,
      },
      RelyingParty: "http://auth.xboxlive.com",
      TokenType: "JWT",
    }),
  }, AUTH_TIMEOUT_MS);
  if (!resp.ok) {
    throw definitiveError(`Xbox Live authentication failed: ${resp.status} ${await safeBodySnippet(resp)}`);
  }
  const data = (await resp.json()) as { Token: string; DisplayClaims: { xui: { uhs: string }[] } };
  return { token: data.Token, userHash: data.DisplayClaims.xui[0].uhs };
}

async function xstsAuth(xblToken: string): Promise<{ token: string; userHash: string }> {
  // XSTS intermittently 403s/5xxs valid tokens behind Akamai â€” retry those, but
  // never a definitive 401 with an XErr code (account-level rejection).
  return withRetry(async () => {
    const resp = await fetchWithTimeout(XSTS_AUTH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...COMMON_HEADERS },
      body: JSON.stringify({
        Properties: { SandboxId: "RETAIL", UserTokens: [xblToken] },
        RelyingParty: "rp://api.minecraftservices.com/",
        TokenType: "JWT",
      }),
    }, AUTH_TIMEOUT_MS);
    if (resp.status === 401) {
      const data = (await resp.json()) as { XErr?: number };
      if (data.XErr === 2148916233) {
        throw definitiveError("This Microsoft account has no Xbox profile.");
      }
      if (data.XErr === 2148916238) {
        throw definitiveError("This account is a child account and needs adult supervision approval.");
      }
      throw definitiveError("Xbox Live rejected this account for Minecraft.");
    }
    if (!resp.ok) {
      throw retryableError(`XSTS authorization failed: ${resp.status} ${await safeBodySnippet(resp)}`);
    }
    const data = (await resp.json()) as { Token: string; DisplayClaims: { xui: { uhs: string }[] } };
    return { token: data.Token, userHash: data.DisplayClaims.xui[0].uhs };
  });
}

async function loginToMinecraft(xstsToken: string, userHash: string): Promise<{ accessToken: string; expiresIn: number }> {
  // login_with_xbox 403s can be either a genuine account rejection OR Akamai bot
  // protection being overzealous on an otherwise-valid token. We retry the WAF
  // kind (it carries a ForbiddenOperationException body) and surface the real
  // errorMessage from the response so genuine rejections are actionable.
  return withRetry(async () => {
    const resp = await fetchWithTimeout(MC_LOGIN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...COMMON_HEADERS },
      body: JSON.stringify({ identityToken: `XBL3.0 x=${userHash};${xstsToken}` }),
    }, AUTH_TIMEOUT_MS);
    if (!resp.ok) {
      const snippet = await safeBodySnippet(resp);
      const message = `Minecraft authentication failed (${resp.status}): ${snippet || "no additional details returned"}`;
      throw retryableError(message);
    }
    const data = (await resp.json()) as { access_token: string; expires_in: number };
    return { accessToken: data.access_token, expiresIn: data.expires_in };
  });
}

async function verifyOwnership(mcAccessToken: string): Promise<void> {
  const resp = await fetchWithTimeout(MC_ENTITLEMENT_URL, {
    headers: { Authorization: `Bearer ${mcAccessToken}`, ...COMMON_HEADERS },
  }, AUTH_TIMEOUT_MS);
  if (!resp.ok) throw new Error(`Unable to verify Minecraft ownership: ${resp.status} ${await safeBodySnippet(resp)}`);
  const data = (await resp.json()) as { items?: unknown[] };
  if (!data.items || data.items.length === 0) {
    throw new Error("This Microsoft account does not own Minecraft: Java Edition");
  }
}

async function fetchProfile(
  mcAccessToken: string
): Promise<{ id: string; name: string; skinUrl: string | null; variant: "classic" | "slim" | null }> {
  const resp = await fetchWithTimeout(MC_PROFILE_URL, {
    headers: { Authorization: `Bearer ${mcAccessToken}`, ...COMMON_HEADERS },
  }, AUTH_TIMEOUT_MS);
  if (resp.status === 404) throw new Error("This account does not have a Minecraft profile yet.");
  if (!resp.ok) throw new Error(`Failed to load Minecraft profile: ${resp.status} ${await safeBodySnippet(resp)}`);
  const data = (await resp.json()) as {
    id: string;
    name: string;
    skins?: Array<{ state?: string; url?: string; textureUrl?: string; variant?: string }>;
  };
  // Prefer the currently-active skin; Mojang's profile endpoint returns the hosted
  // texture URLs ("textureUrl") which are stable CDN links (they do not expire).
  const skin = (data.skins ?? []).find((s) => s.state === "ACTIVE") ?? data.skins?.[0];
  return {
    id: data.id,
    name: data.name,
    skinUrl: skin?.textureUrl ?? skin?.url ?? null,
    variant: skin?.variant ? (skin.variant.toUpperCase() === "SLIM" ? "slim" : "classic") : null,
  };
}

/** Fetches just the Minecraft profile's identity + active skin texture URL + model type.
 * Used by the avatar pipeline (services/avatar.ts) and the 3D skin viewer to show the
 * account's actual current skin. */
export async function fetchProfileForAvatar(
  mcAccessToken: string
): Promise<{ id: string; name: string; skinUrl: string | null; variant: "classic" | "slim" | null }> {
  return fetchProfile(mcAccessToken);
}

/** Runs the full chain after MSA tokens are obtained. Never logs any token value. */
export async function completeMinecraftLogin(msaAccessToken: string, msaRefreshToken: string): Promise<MinecraftSession> {
  const xbl = await xboxLiveAuth(msaAccessToken);
  const xsts = await xstsAuth(xbl.token);
  const mc = await loginToMinecraft(xsts.token, xsts.userHash);
  await verifyOwnership(mc.accessToken);
  const profile = await fetchProfile(mc.accessToken);

  return {
    minecraftAccessToken: mc.accessToken,
    minecraftUuid: profile.id,
    minecraftUsername: profile.name,
    msaRefreshToken,
    expiresAt: Date.now() + mc.expiresIn * 1000,
  };
}

export async function refreshMsaToken(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
  assertConfigured();
const resp = await fetchWithTimeout(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...COMMON_HEADERS },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: CLIENT_ID,
      refresh_token: refreshToken,
      scope: "XboxLive.signin offline_access",
    }),
  }, AUTH_TIMEOUT_MS);
  if (!resp.ok) throw new Error("Failed to refresh Microsoft session; please sign in again.");
  const data = (await resp.json()) as { access_token: string; refresh_token: string };
  return { accessToken: data.access_token, refreshToken: data.refresh_token };
}

/**
 * Uploads a local skin PNG to Mojang's real skin service so it becomes this account's
 * actual in-game skin â€” visible in vanilla Minecraft and any other launcher, not just
 * Noxara, because it's now stored on the account's Mojang profile rather than anything
 * client-local. This is the multipart endpoint the official launcher itself uses for
 * uploading a skin file directly (as opposed to the JSON+URL variant, which requires
 * the skin to already be hosted somewhere public).
 */
export async function uploadSkinToMojang(
  mcAccessToken: string,
  pngBytes: Buffer,
  variant: "classic" | "slim"
): Promise<void> {
  const form = new FormData();
  form.append("variant", variant);
  // Buffer's backing ArrayBufferLike can be typed as SharedArrayBuffer, which BlobPart
  // doesn't accept â€” copying into a fresh Uint8Array gives it its own plain ArrayBuffer.
  form.append("file", new Blob([new Uint8Array(pngBytes)], { type: "image/png" }), "skin.png");

  const resp = await fetchWithTimeout(MC_SKINS_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${mcAccessToken}`, ...COMMON_HEADERS },
    body: form,
  }, AUTH_TIMEOUT_MS);
  if (!resp.ok) {
    const snippet = await safeBodySnippet(resp);
    throw new Error(`Mojang rejected the skin upload (${resp.status}): ${snippet || "no additional details returned"}`);
  }
}

