//! Extracts platform-specific native libraries (LWJGL etc.) from their jar files into
//! an instance's natives directory, so -Djava.library.path can find them at launch.
//! Needed for Minecraft versions that ship natives as separate classifier jars rather
//! than bundling them directly into the regular library jar.

use anyhow::{Context, Result};
use std::fs;
use std::path::{Path, PathBuf};

const MAX_NATIVE_BYTES: u64 = 256 * 1024 * 1024;

/// Extracts every file in each jar (except META-INF/*) directly into `dest_dir`,
/// skipping directory entries and any path that would escape dest_dir.
/// Runs on a blocking worker so a launch never stalls the async runtime.
pub async fn extract_natives(jar_paths: &[PathBuf], dest_dir: &Path) -> Result<()> {
    let jar_paths = jar_paths.to_vec();
    let dest_dir = dest_dir.to_path_buf();
    tokio::task::spawn_blocking(move || extract_natives_sync(&jar_paths, &dest_dir))
        .await
        .context("native extraction task failed")?
}

fn extract_natives_sync(jar_paths: &[PathBuf], dest_dir: &Path) -> Result<()> {
    fs::create_dir_all(dest_dir).context("failed to create natives directory")?;

    for jar_path in jar_paths {
        let file = fs::File::open(jar_path)
            .with_context(|| format!("failed to open natives jar {}", jar_path.display()))?;
        let mut archive = zip::ZipArchive::new(file)
            .with_context(|| format!("failed to read natives jar {}", jar_path.display()))?;

        for i in 0..archive.len() {
            let mut entry = archive.by_index(i)?;
            let name = entry.name()?.into_owned();

            if entry.is_dir() || name.starts_with("META-INF") {
                continue;
            }

            // Native jars are flat (files at jar root, e.g. "lwjgl.dll"); guard against
            // any unexpected nested/traversal path the same way archive extraction
            // elsewhere in the app does.
            let file_name = match Path::new(&name).file_name() {
                Some(f) => f,
                None => continue,
            };
            if !file_name.to_str().is_some_and(crate::paths::is_safe_name) {
                continue;
            }
            let dest_path = dest_dir.join(file_name);

            let buf = crate::paths::read_capped(&mut entry, MAX_NATIVE_BYTES)?;
            fs::write(&dest_path, &buf)
                .with_context(|| format!("failed to write native file {}", dest_path.display()))?;
        }
    }

    Ok(())
}
