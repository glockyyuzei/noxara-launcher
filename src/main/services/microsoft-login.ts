/**
 * Ties together auth/microsoft.ts (raw OAuth/Xbox/Minecraft calls) and
 * services/accounts.ts (persistence) into the two calls the renderer actually needs:
 *   1. start a device-code login (fast, returns immediately)
 *   2. wait for the user to finish signing in, then save the resulting account
 *
 * This file is what was missing before — auth/microsoft.ts had the real OAuth logic,
 * but nothing exposed it to the UI. This is the bridge.
 */
import { randomUUID } from "node:crypto";
import { noteChange } from "../security/log";
import * as msa from "../auth/microsoft";
import { saveMicrosoftAccount, setActiveAccount, listAccounts } from "./accounts";
import type { AccountRecord } from "../../shared/types/ipc";

/** The sign-in that is waiting for the user. The real device code never leaves the main
 * process; the window only gets a random id for it. */
let waiting: { id: string; info: msa.DeviceCodeInfo; cancel: AbortController } | null = null;

export async function startMicrosoftLogin(): Promise<msa.DeviceCodeInfo> {
  cancelMicrosoftLogin();
  const info = await msa.requestDeviceCode();
  waiting = { id: randomUUID(), info, cancel: new AbortController() };
  return { ...info, deviceCode: waiting.id };
}

/** Called when the window is closed, so a forgotten code can't add an account later. */
export function cancelMicrosoftLogin(): void {
  waiting?.cancel.abort(new Error("Sign-in cancelled."));
  waiting = null;
}

/**
 * Polls until the user finishes signing in (or the code expires / is declined), then runs
 * the Xbox Live -> XSTS -> Minecraft Services -> profile chain and saves the account.
 */
export async function completeMicrosoftLogin(loginId: string): Promise<AccountRecord> {
  const login = waiting;
  if (!login || login.id !== loginId) throw new Error("This sign-in is no longer active. Start again.");
  const { deviceCode, pollIntervalSeconds, expiresInSeconds } = login.info;
  let tokens: { accessToken: string; refreshToken: string };
  try {
    tokens = await msa.pollForToken(deviceCode, pollIntervalSeconds, expiresInSeconds, login.cancel.signal);
  } finally {
    if (waiting === login) waiting = null;
  }
  const { accessToken, refreshToken } = tokens;
  const session = await msa.completeMinecraftLogin(accessToken, refreshToken);
  // The Minecraft access token is passed along so the account row can embed a real
  // avatar (cropped skin head) immediately — never a disposable third-party URL.
  const account = await saveMicrosoftAccount(
    session.minecraftUsername,
    session.minecraftUuid,
    session.msaRefreshToken,
    session.minecraftAccessToken
  );

  // A freshly added account should become active immediately, matching how offline
  // profile creation already behaves — the person just went through a login flow,
  // they expect to be playing as that account now.
  setActiveAccount(account.id);
  noteChange("A Microsoft account was added");
  return listAccounts().find((a) => a.id === account.id) ?? account;
}
