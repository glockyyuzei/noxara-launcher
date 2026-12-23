/** Reads fabric.mod.json out of a mod file, and works out if two mods may run together. */
import fs from "node:fs";
import { inflateRawSync } from "node:zlib";

export interface ModInfo { id: string; version: string; provides: string[]; breaks: Record<string, string[]> }

const MAX_JSON = 1024 * 1024;

/** Finds one file in a zip without unpacking the rest. null when it isn't there or the zip is damaged. */
export function readZipEntry(file: string, name: string, max = MAX_JSON): Buffer | null {
  let fd: number | null = null;
  try {
    fd = fs.openSync(file, "r");
    const size = fs.fstatSync(fd).size, read = (at: number, n: number) => { const b = Buffer.alloc(n); if (fs.readSync(fd!, b, 0, n, at) !== n) throw new Error("short"); return b; };
    // The list of files is at the end. A comment of up to 64 KB may come after it.
    const tail = read(Math.max(0, size - 65_557), Math.min(size, 65_557)), end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    if (end < 0 || end + 22 > tail.length) return null;
    const length = tail.readUInt32LE(end + 12), start = tail.readUInt32LE(end + 16);
    if (start + length > size || length > 32 * 1024 * 1024) return null;
    const all = read(start, length);
    for (let at = 0; at + 46 <= all.length && all.readUInt32LE(at) === 0x02014b50;) {
      const n = all.readUInt16LE(at + 28), next = at + 46 + n + all.readUInt16LE(at + 30) + all.readUInt16LE(at + 32);
      if (all.toString("utf8", at + 46, at + 46 + n) === name) {
        const how = all.readUInt16LE(at + 10), packed = all.readUInt32LE(at + 20), full = all.readUInt32LE(at + 24), from = all.readUInt32LE(at + 42);
        if (packed > max || full > max) return null;
        const head = read(from, 30), data = read(from + 30 + head.readUInt16LE(26) + head.readUInt16LE(28), packed);
        return how === 0 ? data : how === 8 ? inflateRawSync(data, { maxOutputLength: max }) : null;
      }
      at = next;
    }
    return null;
  } catch { return null; } finally { if (fd !== null) fs.closeSync(fd); }
}

const texts = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === "string");

export function readModInfo(file: string): ModInfo | null {
  const data = readZipEntry(file, "fabric.mod.json");
  if (!data) return null;
  try {
    // Some mods have real line breaks inside their texts, which Fabric accepts and JSON.parse does not.
     
    const raw = JSON.parse(data.toString("utf8").replace(/^\uFEFF/, "").replace(/[\u0000-\u001f]/g, " ")) as Record<string, unknown>;
    if (typeof raw.id !== "string") return null;
    const breaks = raw.breaks && typeof raw.breaks === "object" && !Array.isArray(raw.breaks) ? Object.fromEntries(Object.entries(raw.breaks).map(([k, v]) => [k, texts(v)])) : {};
    return { id: raw.id, version: String(raw.version ?? ""), provides: raw.provides === undefined ? [] : texts(raw.provides), breaks };
  } catch { return null; }
}

function compare(a: string, b: string): number {
  const parts = (v: string) => v.split("+")[0].split(/[.-]/).map((p) => (/^\d+$/.test(p) ? Number(p) : -1)), x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i += 1) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/** Fabric's version rules, as far as mods use them. A rule we can't read counts as a match, so two mods that may not fit stay apart. */
export function versionMatches(rule: string, version: string): boolean {
  return rule.trim().split(/\s+/).every((part) => {
    if (part === "*" || part === "") return true;
    const m = /^(<=|>=|<|>|=)?v?(\d[\w.+-]*)$/.exec(part);
    if (!m || /[xX*]/.test(m[2])) return true;
    const c = compare(version, m[2]);
    return m[1] === "<" ? c < 0 : m[1] === "<=" ? c <= 0 : m[1] === ">" ? c > 0 : m[1] === ">=" ? c >= 0 : c === 0;
  });
}

/** True when one of the two says that it does not work with the other. */
export function conflict(a: ModInfo, b: ModInfo): boolean {
  const says = (x: ModInfo, y: ModInfo) => [y.id, ...y.provides].some((id) => Object.hasOwn(x.breaks, id) && x.breaks[id].some((rule) => versionMatches(rule, y.version)));
  return says(a, b) || says(b, a);
}
