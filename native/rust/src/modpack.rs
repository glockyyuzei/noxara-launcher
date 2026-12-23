//! Modrinth modpack (.mrpack) extraction and creation. The Electron main process
//! downloads the archive, then asks this module to unzip it into a staging directory.
//! Every entry is constrained to stay inside the destination via the zip crate's
//! `enclosed_name()` (blocks `..`/absolute traversal), mirroring the path-safety rules
//! used everywhere else in the launcher.
//!
//! Creation is the inverse: the main process writes `modrinth.index.json` and prepares
//! an `overrides/` tree, and this module zips the two together into the final archive.

use anyhow::{Context, Result};
use std::fs::File;
use std::io::{Read, Write};
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

/// Zip-bomb guards for `.mrpack` extraction. A hostile archive can claim tiny
/// compressed sizes but inflate enormously; cap both the number of entries and the
/// total uncompressed bytes so extracting can't exhaust disk or memory. Legit modpacks
/// are well under these limits (a large modpack is a few hundred MB across a few
/// thousand files).
const MAX_ENTRIES: usize = 60_000;
const MAX_TOTAL_UNCOMPRESSED_BYTES: u64 = 4 * 1024 * 1024 * 1024;
/// A backup holds whole worlds, so it only gets a sanity limit.
const MAX_BACKUP_ENTRIES: usize = 2_000_000;
const MAX_BACKUP_BYTES: u64 = 512 * 1024 * 1024 * 1024;

/// Extracts every entry in `zip_path` into `dest_dir`, returning the list of relative
/// paths written. An archive with a path that would leave the destination is refused.
/// Runs on a blocking worker so a large archive never stalls the async runtime.
pub async fn extract(zip_path: &str, dest_dir: &str, own_backup: bool) -> Result<Vec<String>> {
    let zip_path = zip_path.to_string();
    let dest_dir = dest_dir.to_string();
    tokio::task::spawn_blocking(move || extract_sync(&zip_path, &dest_dir, own_backup))
        .await
        .context("modpack extraction task failed")?
}

fn extract_sync(zip_path: &str, dest_dir: &str, own_backup: bool) -> Result<Vec<String>> {
    let file = File::open(zip_path).context("failed to open modpack archive")?;
    let mut archive = ZipArchive::new(file).context("the archive is damaged or not a zip file")?;
    let dest = Path::new(dest_dir);
    std::fs::create_dir_all(dest)?;

    let (max_entries, max_bytes) = if own_backup {
        (MAX_BACKUP_ENTRIES, MAX_BACKUP_BYTES)
    } else {
        (MAX_ENTRIES, MAX_TOTAL_UNCOMPRESSED_BYTES)
    };
    if archive.len() > max_entries {
        anyhow::bail!("the archive has too many files ({} > {max_entries})", archive.len());
    }

    // Check every name and the claimed size before anything is written.
    let mut claimed: u64 = 0;
    for i in 0..archive.len() {
        let entry = archive.by_index_raw(i).context("failed to read archive entry")?;
        let name = entry.name().map(|n| n.into_owned()).unwrap_or_default();
        let safe = if own_backup { entry.enclosed_name().is_some() } else { crate::paths::safe_relative(&name).is_some() };
        if !safe || entry.is_symlink() {
            let name: String = name.chars().filter(|c| !c.is_control()).take(80).collect();
            return Err(crate::net::blocked("blocked-path", format!("The archive has an unsafe file name: {name}")));
        }
        claimed = claimed.saturating_add(entry.size());
    }
    if claimed > max_bytes {
        anyhow::bail!("the archive is too large to extract safely");
    }

    let mut entries = Vec::with_capacity(archive.len());
    let mut total_uncompressed: u64 = 0;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).context("failed to read archive entry")?;
        let Some(enclosed) = entry.enclosed_name() else {
            continue;
        };

        let out_path = dest.join(&enclosed);
        entries.push(enclosed.to_string_lossy().replace('\\', "/"));

        if entry.is_dir() {
            std::fs::create_dir_all(&out_path)?;
            continue;
        }
        if let Some(parent) = out_path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let mut out = File::create(&out_path)?;
        let mut buf = [0u8; 64 * 1024];
        loop {
            let n = entry.read(&mut buf)?;
            if n == 0 {
                break;
            }
            // The central-directory size can be lied about; enforce the cap against
            // what actually decompressed out, not just what the header claimed.
            total_uncompressed = total_uncompressed.saturating_add(n as u64);
            if total_uncompressed > max_bytes {
                anyhow::bail!("the archive is too large to extract safely");
            }
            out.write_all(&buf[..n])?;
        }
    }
    Ok(entries)
}

/// Zips `index_path` (written at `modrinth.index.json` inside the archive) plus every
/// file under `overrides_dir` (nested under an `overrides/` folder) into `zip_path`.
/// Directory entries are recreated implicitly by file entries, so empty directories
/// under overrides are intentionally not preserved. Runs on a blocking worker.
pub async fn create(zip_path: &str, index_path: &str, overrides_dir: &str) -> Result<()> {
    let zip_path = zip_path.to_string();
    let index_path = index_path.to_string();
    let overrides_dir = overrides_dir.to_string();
    tokio::task::spawn_blocking(move || create_sync(&zip_path, &index_path, &overrides_dir))
        .await
        .context("modpack creation task failed")?
}

fn create_sync(zip_path: &str, index_path: &str, overrides_dir: &str) -> Result<()> {
    let file = File::create(zip_path).context("failed to create modpack archive")?;
    let mut zip = ZipWriter::new(file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    zip.start_file("modrinth.index.json", options)?;
    let mut index = File::open(index_path).context("failed to open modrinth.index.json")?;
    std::io::copy(&mut index, &mut zip)?;

    let override_root = Path::new(overrides_dir);
    if override_root.is_dir() {
        zip_dir(&mut zip, override_root, override_root, "overrides", &options)?;
    }

    let _ = zip.finish()?;
    Ok(())
}

/// Zips every file under `source_dir` into `zip_path` with no path prefix — a
/// faithful, restore-able snapshot of a directory (used for instance backups).
/// Directory entries are recreated implicitly by file entries. Runs on a blocking worker.
pub async fn create_directory_archive(zip_path: &str, source_dir: &str) -> Result<()> {
    let zip_path = zip_path.to_string();
    let source_dir = source_dir.to_string();
    tokio::task::spawn_blocking(move || create_directory_archive_sync(&zip_path, &source_dir))
        .await
        .context("backup archive task failed")?
}

fn create_directory_archive_sync(zip_path: &str, source_dir: &str) -> Result<()> {
    let file = File::create(zip_path).context("failed to create backup archive")?;
    let mut zip = ZipWriter::new(file);
    let options = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
    let root = Path::new(source_dir);
    if root.is_dir() {
        zip_dir(&mut zip, root, root, "", &options)?;
    }
    let _ = zip.finish()?;
    Ok(())
}

/// Recursively writes every file under `dir` into the zip, path-prefixed with `rel`.
fn zip_dir(
    zip: &mut ZipWriter<File>,
    base: &Path,
    dir: &Path,
    prefix: &str,
    options: &SimpleFileOptions,
) -> Result<()> {
    for entry in std::fs::read_dir(dir)?.flatten() {
        let path = entry.path();
        let ft = entry.file_type().context("failed to read entry type")?;
        if ft.is_dir() {
            zip_dir(zip, base, &path, prefix, options)?;
            continue;
        }
        if !ft.is_file() {
            continue;
        }
        let rel = path
            .strip_prefix(base)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        let mut out = String::from(prefix);
        if !out.is_empty() {
            out.push('/');
        }
        out.push_str(&rel);

        let mut f = File::open(&path)?;
        let huge = f.metadata()?.len() >= u32::MAX as u64;
        zip.start_file(out, options.large_file(huge))?;
        std::io::copy(&mut f, zip)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pack(name: &str, files: &[(&str, &[u8])]) -> (std::path::PathBuf, std::path::PathBuf) {
        let root = std::env::temp_dir().join(format!("noxara-pack-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let zip_path = root.join("pack.zip");
        let mut zip = ZipWriter::new(File::create(&zip_path).unwrap());
        for (file, body) in files {
            zip.start_file(*file, SimpleFileOptions::default()).unwrap();
            zip.write_all(body).unwrap();
        }
        zip.finish().unwrap();
        (zip_path, root.join("out"))
    }

    fn run(name: &str, files: &[(&str, &[u8])], own_backup: bool) -> (Result<Vec<String>>, std::path::PathBuf) {
        let (zip, out) = pack(name, files);
        (extract_sync(zip.to_str().unwrap(), out.to_str().unwrap(), own_backup), out)
    }

    #[test]
    fn a_pack_with_an_escaping_path_writes_nothing() {
        for (i, bad) in ["../evil.txt", "overrides/../../evil.txt", "/evil.txt", "..\\evil.txt", "C:\\evil.txt", "mods/NUL", "a.txt:hidden"].iter().enumerate() {
            let (result, out) = run(&format!("bad{i}"), &[("modrinth.index.json", b"{}"), (bad, b"x")], false);
            assert!(result.is_err(), "{bad}");
            assert_eq!(std::fs::read_dir(&out).unwrap().count(), 0, "{bad}");
            assert!(!out.parent().unwrap().join("evil.txt").exists());
            std::fs::remove_dir_all(out.parent().unwrap()).unwrap();
        }
    }

    #[test]
    fn normal_packs_and_large_backups_extract() {
        let (result, out) = run("good", &[("modrinth.index.json", b"{}"), ("overrides/config/a.toml", b"a=1")], false);
        assert_eq!(result.unwrap().len(), 2);
        assert_eq!(std::fs::read(out.join("overrides/config/a.toml")).unwrap(), b"a=1");
        std::fs::remove_dir_all(out.parent().unwrap()).unwrap();

        // More files than a pack may have, which a backup of a big instance can reach.
        let names: Vec<String> = (0..MAX_ENTRIES + 1).map(|i| format!("saves/w/{i}")).collect();
        let files: Vec<(&str, &[u8])> = names.iter().map(|n| (n.as_str(), &b""[..])).collect();
        let (zip, out) = pack("many", &files);
        assert!(extract_sync(zip.to_str().unwrap(), out.to_str().unwrap(), false).is_err());
        assert_eq!(extract_sync(zip.to_str().unwrap(), out.to_str().unwrap(), true).unwrap().len(), MAX_ENTRIES + 1);
        std::fs::remove_dir_all(out.parent().unwrap()).unwrap();
    }
}
