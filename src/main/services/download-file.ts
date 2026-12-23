/**
 * One place for every file the main process downloads (mods, packs, shaders). The file
 * is written as ".part", hashed while it comes in, and only gets its real name once the
 * server, the size and the hash are all right.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fetchWithTimeout } from "./http";
import { blocked } from "../security/log";

export interface FileHashes {
  sha1?: string | null;
  sha512?: string | null;
}

export interface DownloadFileOptions {
  url: string;
  dest: string;
  /** Allowed servers, see security/hosts.ts. */
  hosts: readonly string[];
  redirectHosts?: readonly string[];
  hashes?: FileHashes;
  /** Refuse the file when there is nothing to compare it with. */
  requireHash?: boolean;
  /** Size from the listing. The download stops when the file turns out bigger. */
  size?: number;
  label: string;
  signal?: AbortSignal;
  onProgress?: (bytes: number, total: number) => void;
}

const MAX_BYTES = 2 * 1024 * 1024 * 1024;
/** Give up when nothing arrives for this long. A slow download may take as long as it needs. */
const STALL_MS = 60_000;

/** Downloads the file and returns the sha1 of what was saved plus the final address. */
export async function downloadFile(opts: DownloadFileOptions): Promise<{ sha1: string; url: string; size: number }> {
  const sha1 = opts.hashes?.sha1?.toLowerCase() || null;
  const sha512 = opts.hashes?.sha512?.toLowerCase() || null;
  if (opts.requireHash && !sha1 && !sha512) {
    throw blocked("bad-checksum", `${opts.label} has no checksum to compare with, so it was not downloaded`);
  }

  const stall = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => stall.abort(new Error("The download stopped responding.")), STALL_MS);
  };
  const signal = opts.signal ? AbortSignal.any([opts.signal, stall.signal]) : stall.signal;

  const tmp = `${opts.dest}.part`;
  let file: fs.promises.FileHandle | null = null;
  try {
    alive();
    const res = await fetchWithTimeout(opts.url, { signal }, 0, undefined, {
      hosts: opts.hosts,
      redirectHosts: opts.redirectHosts,
    });
    if (!res.ok || !res.body) throw new Error(`Download failed (${res.status}): ${res.statusText}`);
    const total = Number(res.headers.get("content-length") ?? 0) || opts.size || 0;
    const limit = opts.size && opts.size > 0 ? opts.size : MAX_BYTES;

    await fs.promises.mkdir(path.dirname(opts.dest), { recursive: true });
    file = await fs.promises.open(tmp, "w");
    const hash1 = createHash("sha1");
    const hash512 = createHash("sha512");
    let bytes = 0;
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      alive();
      bytes += chunk.byteLength;
      if (bytes > limit) throw new Error(`${opts.label} is larger than expected.`);
      hash1.update(chunk);
      hash512.update(chunk);
      await file.write(chunk);
      opts.onProgress?.(bytes, total);
    }
    await file.close();
    file = null;

    const actual = hash1.digest("hex");
    if ((sha512 && hash512.digest("hex") !== sha512) || (sha1 && actual !== sha1)) {
      throw blocked("bad-checksum", `${opts.label} did not match its checksum and was not kept`);
    }
    await fs.promises.rename(tmp, opts.dest);
    return { sha1: actual, url: res.url || opts.url, size: bytes };
  } catch (err) {
    await file?.close().catch(() => undefined);
    await fs.promises.rm(tmp, { force: true }).catch(() => undefined);
    // fetch reports "aborted" for a stall, the real reason is on the signal
    if (stall.signal.aborted && !opts.signal?.aborted) throw stall.signal.reason;
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
