/**
 * Local security log. Anything the launcher refused (unknown server, wrong checksum,
 * unsafe path, changed core file) is written to logs/security.log and shown in
 * Settings > Security. Account and path changes are noted too, so the user can see
 * something they didn't do themselves.
 *
 * Nothing here is sent anywhere.
 */
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { app } from "electron";
import { redactLogText } from "../../shared/privacy";
import type { SecurityEvent, SecurityEventKind } from "../../shared/types/ipc";

const MAX_EVENTS = 200;
const MAX_LOG_BYTES = 1024 * 1024;
/** The same problem repeated within this time counts as one. */
const REPEAT_MS = 60_000;

/** Emits "event" for the IPC layer to pass to the window. */
export const securityEvents = new EventEmitter();

let events: SecurityEvent[] | null = null;

function logFile(): string {
  return path.join(app.getPath("userData"), "logs", "security.log");
}

function load(): SecurityEvent[] {
  if (events) return events;
  events = [];
  try {
    for (const line of fs.readFileSync(logFile(), "utf-8").split("\n").slice(-MAX_EVENTS)) {
      if (!line) continue;
      try {
        const entry = JSON.parse(line) as SecurityEvent;
        if (typeof entry.message === "string" && typeof entry.at === "string") events.push(entry);
      } catch {
        // half-written line
      }
    }
  } catch {
    // no log yet
  }
  return events;
}

function add(kind: SecurityEventKind, message: string): void {
  const list = load();
  const text = redactLogText(message).slice(0, 300);
  const last = list[list.length - 1];
  if (last && last.kind === kind && last.message === text && Date.now() - Date.parse(last.at) < REPEAT_MS) return;

  const entry: SecurityEvent = { at: new Date().toISOString(), kind, message: text };
  list.push(entry);
  if (list.length > MAX_EVENTS) list.splice(0, list.length - MAX_EVENTS);
  try {
    const file = logFile();
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    if (fs.existsSync(file) && fs.statSync(file).size > MAX_LOG_BYTES) fs.renameSync(file, `${file}.old`);
    fs.appendFileSync(file, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
  } catch {
    // The list in Settings still has it.
  }
  securityEvents.emit("event", entry);
}

/** Something was refused. */
export function reportBlocked(kind: Exclude<SecurityEventKind, "change">, message: string): void {
  add(kind, message);
}

/** Something important was changed from inside the launcher. */
export function noteChange(message: string): void {
  add("change", message);
}

export function listSecurityEvents(): SecurityEvent[] {
  return [...load()].reverse();
}

export class BlockedError extends Error {
  readonly code = "blocked";
}

/** Logs it and returns the error to throw. */
export function blocked(kind: Exclude<SecurityEventKind, "change">, message: string): BlockedError {
  reportBlocked(kind, message);
  return new BlockedError(message);
}
