//! Concurrent, resumable-by-recheck downloader used for Minecraft client jars,
//! libraries, assets, and loader installers. Verifies sha1 hashes and skips files
//! that already pass verification (spec sections 78/79: don't redownload, cache
//! metadata, use checksums).
//!
//! Cancellation: any batch can be cancelled by task id via `mark_cancelled`. The
//! batch checks the flag between files, each in-flight download checks it per-chunk,
//! and a cancelled download deletes its own partial `.part` file so no corrupted
//! half-written file is left behind looking valid. A cancelled batch returns a
//! `DownloadCancelled` error (RPC code "cancelled") so the Electron side can mark the
//! activity cancelled instead of failed.

use anyhow::{Context, Result};
use futures_util::StreamExt;
use serde::Serialize;
use sha1::{Digest, Sha1};
use std::collections::HashMap;
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use tokio::io::AsyncReadExt;

use crate::protocol::write_event;

/// Marker error reported to the Electron side as RPC code "cancelled".
#[derive(Debug, Clone, Copy)]
pub struct DownloadCancelled;

/// Minimum gap between two `download.progress` events for a given batch. Each file
/// streams in ~64 KiB chunks, so on a fast connection a single large file would emit
/// hundreds of progress events per second. Flooding stdout/IPC with them starves the
/// renderer and makes the progress bar look frozen/janky. We coalesce to a sane
/// ~10-20 events/sec per batch (shared across all concurrent files in it) and always
/// force a final event when a file completes so terminal progress is never dropped.
const PROGRESS_MIN_INTERVAL: Duration = Duration::from_millis(75);

impl std::fmt::Display for DownloadCancelled {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "download cancelled")
    }
}

impl std::error::Error for DownloadCancelled {}

/// The file arrived but its content is not what the manifest says.
#[derive(Debug)]
struct HashMismatch(String);

impl std::fmt::Display for HashMismatch {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{} did not match its checksum and was not kept", self.0)
    }
}

impl std::error::Error for HashMismatch {}

/// Limit for files whose manifest doesn't say how big they are.
const MAX_UNKNOWN_SIZE_BYTES: u64 = 1024 * 1024 * 1024;

fn cancelled_registry() -> &'static Mutex<HashSet<String>> {
    static REGISTRY: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    REGISTRY.get_or_init(|| Mutex::new(HashSet::new()))
}

/// Requests cancellation of any in-flight batch sharing `task_id`.
pub fn mark_cancelled(task_id: &str) {
    if let Ok(mut set) = cancelled_registry().lock() {
        set.insert(task_id.to_string());
    }
}

fn is_cancelled(task_id: &str) -> bool {
    cancelled_registry().lock().map(|g| g.contains(task_id)).unwrap_or(false)
}

fn clear_cancelled(task_id: &str) {
    if let Ok(mut set) = cancelled_registry().lock() {
        set.remove(task_id);
    }
}

#[derive(Debug, Clone)]
pub struct DownloadTask {
    pub url: String,
    pub dest: PathBuf,
    pub sha1: Option<String>,
    pub size: Option<u64>,
    pub label: String,
}

// Events are serialized with camelCase keys to match the Electron main process / renderer
// contract (src/shared/types/ipc.ts). WITHOUT the rename, serde emits snake_case field
// names ("task_id", "bytes_downloaded", ...) and every JS consumer — handlers.ts,
// launch.ts, App.tsx — reads camelCase ("taskId", "bytesDownloaded", ...), silently
// seeing `undefined` for every field. That was the root cause of "frozen" download
// progress and launch activities that never transitioned out of "Launching".
#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressEvent {
    pub task_id: String,
    pub label: String,
    pub bytes_downloaded: u64,
    pub total_bytes: u64,
    pub file_index: usize,
    pub file_count: usize,
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DownloadCompleteEvent {
    pub task_id: String,
    pub failed: Vec<String>,
}

/// Streams a file and computes its sha1 without ever loading it fully into memory
/// (a large library/asset can be hundreds of MB — a blocking `std::fs::read` inside
/// the async runtime would stall every other in-flight download in the batch).
async fn sha1_matches(path: &Path, expected: &str) -> bool {
    let Ok(mut file) = tokio::fs::File::open(path).await else {
        return false;
    };
    let mut hasher = Sha1::new();
    let mut buf = [0u8; 64 * 1024];
    loop {
        match file.read(&mut buf).await {
            Ok(0) => break,
            Ok(n) => hasher.update(&buf[..n]),
            Err(_) => return false,
        }
    }
    let digest = hex::encode(hasher.finalize());
    digest.eq_ignore_ascii_case(expected)
}

/// Downloads a batch of files concurrently (bounded parallelism), verifying hashes,
/// skipping already-valid files, and emitting `download.progress` / `download.complete`
/// events to stdout for the Electron main process to relay to the renderer.
pub async fn download_batch(
    client: &reqwest::Client,
    task_id: &str,
    tasks: Vec<DownloadTask>,
    max_concurrency: usize,
    max_attempts: u32,
    request_timeout: Option<std::time::Duration>,
) -> Result<Vec<String>> {
    let file_count = tasks.len();
    let downloaded_bytes = Arc::new(AtomicU64::new(0));
    let total_bytes: u64 = tasks.iter().filter_map(|t| t.size).sum();
    let failed = Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
    // Per-file bytes already counted toward `downloaded_bytes`, so a retry can subtract
    // the previous attempt's contribution instead of double-counting it in the progress.
    let file_bytes: Arc<Mutex<HashMap<String, u64>>> = Arc::new(Mutex::new(HashMap::new()));
    // Shared progress throttle clock for the whole batch (see PROGRESS_MIN_INTERVAL).
    let last_emit: Arc<Mutex<Instant>> = Arc::new(Mutex::new(Instant::now()));

    // Cancelled before any work started? Report immediately.
    if is_cancelled(task_id) {
        write_event(
            "download.complete",
            DownloadCompleteEvent {
                task_id: task_id.to_string(),
                failed: vec![],
            },
        );
        return Err(anyhow::Error::new(DownloadCancelled));
    }

    let semaphore = Arc::new(tokio::sync::Semaphore::new(max_concurrency.max(1)));
    let mut handles = Vec::with_capacity(tasks.len());

    for (index, task) in tasks.into_iter().enumerate() {
        let client = client.clone();
        let semaphore = Arc::clone(&semaphore);
        let downloaded_bytes = Arc::clone(&downloaded_bytes);
        let file_bytes = Arc::clone(&file_bytes);
        let failed = Arc::clone(&failed);
        let last_emit = Arc::clone(&last_emit);
        let task_id = task_id.to_string();

        let handle = tokio::spawn(async move {
            let _permit = semaphore.acquire_owned().await.unwrap();
            if is_cancelled(&task_id) {
                return;
            }

            // Skip re-download if a valid copy already exists. An empty sha1 means the
            // source didn't publish one (e.g. some Fabric libraries) — we still skip if
            // the file merely exists, since there's nothing to verify it against.
            if let Some(expected_sha1) = &task.sha1 {
                let already_present = task.dest.is_file()
                    && (expected_sha1.is_empty() || sha1_matches(&task.dest, expected_sha1).await);
                if already_present {
                    if let Some(size) = task.size {
                        downloaded_bytes.fetch_add(size, Ordering::Relaxed);
                    }
                    emit_progress(&task_id, &task.label, &downloaded_bytes, total_bytes, index, file_count, &last_emit, true);
                    return;
                }
            }

            // Transient network hiccups (timeouts, resets) shouldn't permanently fail a
            // file after one bad attempt — retry a couple of times with a short backoff
            // before giving up on it. A cancellation aborts the retry loop immediately.
            let attempts = max_attempts.max(1);
            let mut last_err = None;
            for attempt in 1..=attempts {
                if is_cancelled(&task_id) {
                    break;
                }
                match download_single(&client, &task, &downloaded_bytes, &file_bytes, total_bytes, &task_id, index, file_count, request_timeout, &last_emit).await {
                    Ok(()) => {
                        last_err = None;
                        break;
                    }
                    Err(e) => {
                        if e.downcast_ref::<DownloadCancelled>().is_some() {
                            break;
                        }
                        tracing::warn!("download attempt {attempt}/{attempts} failed for {}: {e:#}", task.label);
                        let refused = e.chain().any(|cause| cause.is::<crate::net::Blocked>());
                        last_err = Some(e);
                        if refused {
                            break;
                        }
                        if attempt < attempts {
                            tokio::time::sleep(std::time::Duration::from_millis(500 * attempt as u64)).await;
                        }
                    }
                }
            }
            if let Some(e) = last_err {
                // One bad copy can be a broken connection. Every attempt being wrong is not.
                if let Some(bad) = e.downcast_ref::<HashMismatch>() {
                    crate::net::report("bad-checksum", &bad.to_string());
                }
                tracing::warn!("download permanently failed for {} after {attempts} attempts: {e:#}", task.label);
                failed.lock().unwrap().push(task.label.clone());
            }
        });
        handles.push(handle);
    }

    for h in handles {
        let _ = h.await;
    }

    let cancelled = is_cancelled(task_id);
    let failed_list = failed.lock().unwrap().clone();
    write_event(
        "download.complete",
        DownloadCompleteEvent {
            task_id: task_id.to_string(),
            failed: failed_list.clone(),
        },
    );
    // Clear the flag on both terminal paths so the registry stays bounded; task ids are
    // per-operation UUIDs so a reused id is essentially impossible.
    clear_cancelled(task_id);
    if cancelled {
        return Err(anyhow::Error::new(DownloadCancelled));
    }
    Ok(failed_list)
}

async fn download_single(
    client: &reqwest::Client,
    task: &DownloadTask,
    downloaded_bytes: &AtomicU64,
    file_bytes: &Mutex<HashMap<String, u64>>,
    total_bytes: u64,
    task_id: &str,
    index: usize,
    file_count: usize,
    request_timeout: Option<std::time::Duration>,
    last_emit: &Arc<Mutex<Instant>>,
) -> Result<()> {
    if let Some(parent) = task.dest.parent() {
        tokio::fs::create_dir_all(parent).await?;
    }

    // A retried attempt must not double-count the bytes this file already contributed:
    // subtract the previous attempt's recorded bytes before streaming the file again.
    let dest_key = task.dest.to_string_lossy().to_string();
    if let Ok(mut map) = file_bytes.lock() {
        if let Some(prior) = map.remove(&dest_key) {
            downloaded_bytes.fetch_sub(prior, Ordering::Relaxed);
        }
    }
    // Track this attempt's own transfer separately so it can be recorded/rolled back.
    let mut attempt_bytes: u64 = 0;

    // Temp path is the FINAL path with a ".part" suffix APPENDED (never `with_extension`).
    // `with_extension` replaces the last extension, so "bin/java.exe" and "bin/java.dll"
    // would both map to "bin/java.part" — two concurrent downloads would then write to
    // the SAME temp file and corrupt each other (the exact failure behind "failed to
    // download 2 of 484 Java 21 runtime files" on Windows runtimes, which contain
    // bin/java.exe + bin/java.dll, bin/jimage.exe + bin/jimage.dll, etc.).
    let tmp_path = part_path_for(&task.dest);
    if is_cancelled(task_id) {
        let _ = tokio::fs::remove_file(&tmp_path).await;
        return Err(anyhow::Error::new(DownloadCancelled));
    }

    // The whole transfer is one block so that ANY failure path — mid-stream network
    // error, write error, flush error, rename error — records this attempt's bytes
    // exactly once. Without this, a retry after a mid-stream failure could not
    // subtract the previous attempt's contribution from the shared counter and the
    // progress would double-count those bytes.
    let result: Result<()> = (async {
        crate::net::check_url(&task.url)?;
        // Some Maven files come without a hash in the manifest. Ask the server for the
        // one it publishes next to the file.
        let expected_sha1 = match task.sha1.as_deref() {
            Some(sha1) if !sha1.is_empty() => Some(sha1.to_string()),
            _ => crate::net::published_sha1(client, &task.url).await?,
        };
        let max_bytes = match task.size {
            Some(size) if size > 0 => size,
            _ => MAX_UNKNOWN_SIZE_BYTES,
        };

        let mut builder = client.get(&task.url);
        if let Some(t) = request_timeout {
            builder = builder.timeout(t);
        }
        let resp = builder
            .send()
            .await
            .with_context(|| format!("request failed for {}", task.url))?
            .error_for_status()
            .with_context(|| format!("server returned an error for {}", task.url))?;

        let mut file = tokio::fs::File::create(&tmp_path).await?;
        let mut stream = resp.bytes_stream();

        use tokio::io::AsyncWriteExt;
        while let Some(chunk) = stream.next().await {
            if is_cancelled(task_id) {
                // A cancelled download must not leave a corrupted half-written file behind.
                drop(file);
                let _ = tokio::fs::remove_file(&tmp_path).await;
                return Err(anyhow::Error::new(DownloadCancelled));
            }
            let chunk = chunk?;
            if attempt_bytes + chunk.len() as u64 > max_bytes {
                drop(file);
                let _ = tokio::fs::remove_file(&tmp_path).await;
                anyhow::bail!("{} is larger than expected", task.label);
            }
            file.write_all(&chunk).await?;
            attempt_bytes += chunk.len() as u64;
            downloaded_bytes.fetch_add(chunk.len() as u64, Ordering::Relaxed);
            // Throttled: only emit when the batch's last progress event is old enough
            // (PROGRESS_MIN_INTERVAL), so a fast stream doesn't flood the IPC channel.
            emit_progress(task_id, &task.label, downloaded_bytes, total_bytes, index, file_count, last_emit, false);
        }
        file.flush().await?;
        drop(file);

        if is_cancelled(task_id) {
            let _ = tokio::fs::remove_file(&tmp_path).await;
            return Err(anyhow::Error::new(DownloadCancelled));
        }

        if let Some(expected) = &expected_sha1 {
            if !sha1_matches(&tmp_path, expected).await {
                let _ = tokio::fs::remove_file(&tmp_path).await;
                return Err(anyhow::Error::new(HashMismatch(task.label.clone())));
            }
        }

        tokio::fs::rename(&tmp_path, &task.dest).await?;
        // Force a final event so the renderer's per-file progress lands exactly on the
        // completed file (a file that finished faster than PROGRESS_MIN_INTERVAL would
        // otherwise never surface its final byte count).
        emit_progress(task_id, &task.label, downloaded_bytes, total_bytes, index, file_count, last_emit, true);
        Ok(())
    })
    .await;

    if result.is_err() {
        // A failed attempt still transferred bytes; record them so a later retry can
        // subtract this attempt's contribution instead of double-counting it. The
        // original error (including DownloadCancelled, which the retry loop downcasts
        // for) is returned unchanged.
        record_file_bytes(file_bytes, &dest_key, &downloaded_bytes, attempt_bytes);
        return result;
    }

    // Success: record the bytes this attempt transferred so a later retry can subtract them.
    if let Ok(mut map) = file_bytes.lock() {
        map.insert(dest_key, attempt_bytes);
    }
    Ok(())
}

/// Records how many bytes a file's latest attempt contributed, folding them into the
/// shared counter (replacing, never accumulating — a retry's subtraction needs the
/// *latest* figure, not the running sum of every attempt).
fn record_file_bytes(file_bytes: &Mutex<HashMap<String, u64>>, dest_key: &str, downloaded_bytes: &AtomicU64, attempt_bytes: u64) {
    if let Ok(mut map) = file_bytes.lock() {
        let prior = map.remove(dest_key).unwrap_or(0);
        map.insert(dest_key.to_string(), attempt_bytes);
        // Keep the global counter consistent: drop the old figure, keep the new one.
        if prior > 0 {
            downloaded_bytes.fetch_sub(prior, Ordering::Relaxed);
        }
    }
}

/// Temp path for an in-flight download: the final path with ".part" appended. Must be
/// a unique one-to-one mapping from the final path (never `with_extension`, which
/// replaces the last extension and makes distinct files like "bin/java.exe" and
/// "bin/java.dll" collide on the same temp path during concurrent batch downloads).
fn part_path_for(dest: &Path) -> PathBuf {
    PathBuf::from(format!("{}.part", dest.to_string_lossy()))
}

/// Emits a `download.progress` event, coalesced to at most one per PROGRESS_MIN_INTERVAL
/// per batch (shared clock across all concurrently-downloading files). `force` skips the
/// throttle check so terminal per-file progress is always delivered. Reads the shared
/// byte counter fresh so the renderer always sees aggregate progress for the batch.
fn emit_progress(
    task_id: &str,
    label: &str,
    downloaded_bytes: &AtomicU64,
    total_bytes: u64,
    index: usize,
    file_count: usize,
    last_emit: &Arc<Mutex<Instant>>,
    force: bool,
) {
    let emit = {
        let mut last = last_emit.lock().unwrap();
        if force || last.elapsed() >= PROGRESS_MIN_INTERVAL {
            *last = Instant::now();
            true
        } else {
            false
        }
    };
    if !emit {
        return;
    }
    write_event(
        "download.progress",
        DownloadProgressEvent {
            task_id: task_id.to_string(),
            label: label.to_string(),
            bytes_downloaded: downloaded_bytes.load(Ordering::Relaxed),
            total_bytes,
            file_index: index + 1,
            file_count,
        },
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn part_path_appends_suffix_and_never_collides() {
        // bin/java.exe and bin/java.dll must map to DISTINCT temp paths. The old
        // `with_extension("part")` mapped both to bin/java.part, corrupting two
        // concurrent downloads (the "failed to download 2 of 484" bug).
        let exe = part_path_for(Path::new("bin/java.exe"));
        let dll = part_path_for(Path::new("bin/java.dll"));
        assert_eq!(exe, PathBuf::from("bin/java.exe.part"));
        assert_eq!(dll, PathBuf::from("bin/java.dll.part"));
        assert_ne!(exe, dll);
    }

    #[test]
    fn part_path_handles_no_extension_files() {
        // Files with no extension (licenses, module blobs) must still get a temp path.
        let license = part_path_for(Path::new("legal/LICENSE"));
        assert_eq!(license, PathBuf::from("legal/LICENSE.part"));
    }

    #[test]
    fn part_path_handles_windows_style_paths() {
        let win = part_path_for(Path::new("C:\\runtime\\bin\\java.exe"));
        assert_eq!(win, PathBuf::from("C:\\runtime\\bin\\java.exe.part"));
    }

    /// Answers each connection with the body for its path, or 404.
    fn serve(files: Vec<(&'static str, Vec<u8>)>) -> String {
        use std::io::{Read, Write};
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { break };
                let mut buf = [0u8; 4096];
                let n = stream.read(&mut buf).unwrap_or(0);
                let request = String::from_utf8_lossy(&buf[..n]).to_string();
                let path = request.split_whitespace().nth(1).unwrap_or("/").to_string();
                let answer = if path == "/away" {
                    b"HTTP/1.1 302 Found\r\nLocation: https://example.com/x.jar\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec()
                } else if let Some((_, body)) = files.iter().find(|(name, _)| *name == path) {
                    let mut out = format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len()).into_bytes();
                    out.extend_from_slice(body);
                    out
                } else {
                    b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".to_vec()
                };
                let _ = stream.write_all(&answer);
            }
        });
        base
    }

    async fn fetch(url: String, sha1: Option<&str>, size: Option<u64>) -> (Vec<String>, bool) {
        let dir = std::env::temp_dir().join(format!("noxara-dl-{}-{}", std::process::id(), hex::encode(Sha1::digest(url.as_bytes()))));
        let _ = std::fs::remove_dir_all(&dir);
        let dest = dir.join("file.jar");
        let client = crate::net::build_client().unwrap();
        let task = DownloadTask { url, dest: dest.clone(), sha1: sha1.map(str::to_string), size, label: "file".into() };
        let failed = download_batch(&client, &dir.to_string_lossy(), vec![task], 1, 1, None).await.unwrap();
        let kept = dest.exists() || part_path_for(&dest).exists();
        let _ = std::fs::remove_dir_all(&dir);
        (failed, kept)
    }

    #[tokio::test]
    async fn files_are_only_kept_when_they_check_out() {
        let good = hex::encode(Sha1::digest(b"hello"));
        let base = serve(vec![
            ("/a.jar", b"hello".to_vec()),
            ("/b.jar", b"hello".to_vec()),
            ("/b.jar.sha1", b"0000000000000000000000000000000000000000".to_vec()),
            ("/c.jar", b"hello".to_vec()),
            ("/c.jar.sha1", good.clone().into_bytes()),
        ]);
        let ok = (Vec::<String>::new(), true);
        let refused = (vec!["file".to_string()], false);

        assert_eq!(fetch(format!("{base}/a.jar"), Some(&good), Some(5)).await, ok);
        assert_eq!(fetch(format!("{base}/a.jar?2"), None, None).await, refused, "404 for the odd path");
        assert_eq!(fetch(format!("{base}/a.jar"), Some(&"1".repeat(40)), None).await, refused, "wrong hash");
        assert_eq!(fetch(format!("{base}/a.jar"), Some(&good), Some(3)).await, refused, "bigger than the manifest says");
        assert_eq!(fetch(format!("{base}/b.jar"), Some(""), None).await, refused, "wrong published hash");
        assert_eq!(fetch(format!("{base}/c.jar"), Some(""), None).await, ok);
        assert_eq!(fetch(format!("{base}/away"), Some(&good), None).await, refused, "redirect to another server");
        assert_eq!(fetch("https://example.com/a.jar".into(), Some(&good), None).await, refused, "unknown server");
    }

    #[test]
    fn progress_event_serializes_camel_case_keys() {
        let evt = DownloadProgressEvent {
            task_id: "task-1".to_string(),
            label: "lib.jar".to_string(),
            bytes_downloaded: 1234,
            total_bytes: 9999,
            file_index: 2,
            file_count: 5,
        };
        let json = serde_json::to_string(&evt).unwrap();
        // The Electron main process reads these keys as camelCase (taskId, bytesDownloaded,
        // totalBytes, fileIndex, fileCount). If Rust emits snake_case keys the handlers
        // would see undefined for every field and progress would never reach the UI.
        assert!(json.contains("\"taskId\""), "got: {json}");
        assert!(json.contains("\"bytesDownloaded\""), "got: {json}");
        assert!(json.contains("\"totalBytes\""), "got: {json}");
        assert!(json.contains("\"fileIndex\""), "got: {json}");
        assert!(json.contains("\"fileCount\""), "got: {json}");
        assert!(!json.contains("task_id"), "got: {json}");
        assert!(!json.contains("bytes_downloaded"), "got: {json}");
    }
}
