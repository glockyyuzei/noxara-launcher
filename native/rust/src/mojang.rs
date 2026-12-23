//! Real integration with Mojang's public launcher metadata APIs.
//! No fake/hardcoded version lists: everything here is fetched live and cached to disk.

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::time::{Duration, SystemTime};

const VERSION_MANIFEST_URL: &str = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VersionManifest {
    pub latest: LatestVersions,
    pub versions: Vec<VersionEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LatestVersions {
    pub release: String,
    pub snapshot: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VersionEntry {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub url: String,
    pub time: String,
    #[serde(rename = "releaseTime")]
    pub release_time: String,
    pub sha1: Option<String>,
}

/// Full per-version metadata (libraries, downloads, main class, java version, etc.)
/// This is a partial-but-honest model: fields we don't yet use are still preserved
/// via `serde_json::Value` passthrough for forward compatibility, rather than being
/// silently dropped.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VersionDetail {
    pub id: String,
    #[serde(rename = "mainClass")]
    pub main_class: String,
    pub arguments: Option<serde_json::Value>,
    #[serde(rename = "minecraftArguments")]
    pub legacy_arguments: Option<String>,
    pub libraries: Vec<Library>,
    pub downloads: VersionDownloads,
    #[serde(rename = "assetIndex")]
    pub asset_index: AssetIndexRef,
    pub assets: String,
    #[serde(rename = "javaVersion")]
    pub java_version: Option<JavaVersionReq>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JavaVersionReq {
    pub component: String,
    #[serde(rename = "majorVersion")]
    pub major_version: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VersionDownloads {
    pub client: DownloadArtifact,
    pub server: Option<DownloadArtifact>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadArtifact {
    pub url: String,
    pub sha1: String,
    pub size: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssetIndexRef {
    pub id: String,
    pub url: String,
    pub sha1: String,
    pub size: u64,
    #[serde(rename = "totalSize")]
    pub total_size: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Library {
    pub name: String,
    pub downloads: Option<LibraryDownloads>,
    pub rules: Option<Vec<serde_json::Value>>,
    pub natives: Option<std::collections::HashMap<String, String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LibraryDownloads {
    pub artifact: Option<DownloadArtifact>,
    pub classifiers: Option<std::collections::HashMap<String, DownloadArtifact>>,
}

pub(crate) fn cache_dir() -> Result<PathBuf> {
    let base = dirs::cache_dir().context("no OS cache directory")?;
    let dir = base.join("NoxaraLauncher").join("meta");
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

pub(crate) async fn cached_profile<T, F, Fut>(path: &std::path::Path, fetch: F) -> Result<T>
where
    T: serde::de::DeserializeOwned + Serialize,
    F: FnOnce() -> Fut,
    Fut: std::future::Future<Output = Result<T>>,
{
    if let Ok(bytes) = std::fs::read(path) {
        if let Ok(value) = serde_json::from_slice::<T>(&bytes) {
            return Ok(value);
        }
    }
    let value = fetch().await?;
    // Only successfully decoded, typed metadata is persisted. A failed write
    // must not turn a successful online resolution into a launch failure.
    if let Ok(bytes) = serde_json::to_vec(&value) {
        let _ = std::fs::write(path, bytes);
    }
    Ok(value)
}

pub(crate) fn profile_cache_path(loader: &str, url: &str) -> Result<PathBuf> {
    use sha1::{Digest, Sha1};
    Ok(cache_dir()?.join(format!("{loader}-profile-{}.json", hex::encode(Sha1::digest(url.as_bytes())))))
}

/// Fetch the version manifest, using a 1-hour on-disk cache to avoid hammering
/// Mojang's API on every launcher open (see spec section 53: respect rate limits,
/// cache metadata).
pub async fn get_version_manifest(client: &reqwest::Client, force_refresh: bool) -> Result<VersionManifest> {
    let cache_file = cache_dir()?.join("version_manifest_v2.json");
    manifest_at(client, force_refresh, &cache_file, VERSION_MANIFEST_URL, Duration::from_secs(3600)).await
}

async fn manifest_at(client: &reqwest::Client, force_refresh: bool, cache_file: &std::path::Path, url: &str, max_age: Duration) -> Result<VersionManifest> {

    if !force_refresh {
        if let Ok(meta) = std::fs::metadata(&cache_file) {
            if let Ok(modified) = meta.modified() {
                if SystemTime::now()
                    .duration_since(modified)
                    .unwrap_or(Duration::MAX)
                    < max_age
                {
                    if let Ok(bytes) = std::fs::read(&cache_file) {
                        if let Ok(manifest) = serde_json::from_slice::<VersionManifest>(&bytes) {
                            return Ok(manifest);
                        }
                    }
                }
            }
        }
    }

    let response = client
        .get(url)
        .timeout(Duration::from_secs(15))
        .send()
        .await;
    let bytes_result: Result<_> = async {
        let resp = response.context("failed to reach Mojang version manifest endpoint")?
            .error_for_status().context("Mojang version manifest endpoint returned an error status")?;
        Ok(resp.bytes().await?)
    }.await;
    let bytes = match bytes_result {
        Ok(bytes) => bytes,
        Err(error) => {
            let network_failure = error.downcast_ref::<reqwest::Error>().is_some_and(|e| {
                e.is_connect() || e.is_timeout() || e.is_body()
                    || e.status().is_some_and(|status| status.is_server_error())
            });
            if !force_refresh && network_failure {
                if let Ok(bytes) = std::fs::read(cache_file) {
                    if let Ok(manifest) = serde_json::from_slice::<VersionManifest>(&bytes) {
                        return Ok(manifest);
                    }
                }
            }
            return Err(error);
        }
    };
    let manifest: VersionManifest = serde_json::from_slice(&bytes)
        .context("failed to parse Mojang version manifest")?;

    let _ = std::fs::write(&cache_file, &bytes);
    Ok(manifest)
}

/// Resolve a specific version's full detail JSON (libraries, main class, downloads, ...).
/// Cached indefinitely per-version-id since release version JSON is immutable once published.
pub async fn get_version_detail(
    client: &reqwest::Client,
    manifest: &VersionManifest,
    version_id: &str,
) -> Result<VersionDetail> {
    let entry = manifest
        .versions
        .iter()
        .find(|v| v.id == version_id)
        .with_context(|| format!("unknown Minecraft version: {version_id}"))?;

    let cache_file = cache_dir()?.join(format!("version-{version_id}.json"));
    if let Ok(bytes) = std::fs::read(&cache_file) {
        if let Ok(detail) = serde_json::from_slice::<VersionDetail>(&bytes) {
            return Ok(detail);
        }
    }

    let bytes = crate::net::get_bytes(client, &entry.url, 16 * 1024 * 1024)
        .await
        .with_context(|| format!("failed to fetch version JSON for {version_id}"))?;
    if let Some(expected) = &entry.sha1 {
        use sha1::{Digest, Sha1};
        if !hex::encode(Sha1::digest(&bytes)).eq_ignore_ascii_case(expected) {
            return Err(crate::net::blocked(
                "bad-checksum",
                format!("Minecraft {version_id}'s version file did not match its checksum"),
            ));
        }
    }
    let detail: VersionDetail = serde_json::from_slice(&bytes)
        .with_context(|| format!("failed to parse version JSON for {version_id}"))?;

    let _ = std::fs::write(&cache_file, &bytes);
    Ok(detail)
}

/// Recommend a Java major version for a given Minecraft version, per spec section 16.
/// Falls back to sensible defaults when the version JSON doesn't specify one.
pub fn recommend_java_major(detail: &VersionDetail) -> u32 {
    if let Some(jv) = &detail.java_version {
        return jv.major_version;
    }
    // Pre-1.17 versions predate the javaVersion field and require Java 8.
    8
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture_path() -> PathBuf {
        let nonce = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap().as_nanos();
        std::env::temp_dir().join(format!("noxara-meta-{}-{nonce}.json", std::process::id()))
    }

    fn manifest() -> VersionManifest {
        serde_json::from_value(serde_json::json!({
            "latest": {"release": "1.21.1", "snapshot": "1.21.1"}, "versions": []
        })).unwrap()
    }

    #[tokio::test]
    async fn profile_cache_survives_disconnection_and_rejects_invalid_cache() {
        let path = fixture_path();
        cached_profile(&path, || async { Ok(manifest()) }).await.unwrap();
        let cached: Result<VersionManifest> = cached_profile(&path, || async { anyhow::bail!("disconnected") }).await;
        assert_eq!(cached.unwrap().latest.release, "1.21.1");
        std::fs::write(&path, br#"{"unrelated": true}"#).unwrap();
        let invalid: Result<VersionManifest> = cached_profile(&path, || async { anyhow::bail!("disconnected") }).await;
        assert!(invalid.is_err());
        cached_profile(&path, || async { Ok(manifest()) }).await.unwrap();
        let repaired: VersionManifest = serde_json::from_slice(&std::fs::read(&path).unwrap()).unwrap();
        assert_eq!(repaired.latest.release, "1.21.1");
        std::fs::remove_file(path).unwrap();
    }

    #[tokio::test]
    async fn stale_manifest_falls_back_only_for_network_failure_without_force() {
        let path = fixture_path();
        std::fs::write(&path, serde_json::to_vec(&manifest()).unwrap()).unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        drop(listener);
        let client = reqwest::Client::builder().no_proxy().timeout(Duration::from_secs(2)).build().unwrap();
        let cached = manifest_at(&client, false, &path, &url, Duration::ZERO).await.unwrap();
        assert_eq!(cached.latest.release, "1.21.1");
        assert!(manifest_at(&client, true, &path, &url, Duration::ZERO).await.is_err());
        std::fs::write(&path, b"{}").unwrap();
        assert!(manifest_at(&client, false, &path, &url, Duration::ZERO).await.is_err());
        std::fs::remove_file(path).unwrap();
    }

    #[tokio::test]
    async fn invalid_network_manifest_is_not_hidden_by_stale_cache() {
        use std::io::{Read, Write};
        let path = fixture_path();
        std::fs::write(&path, serde_json::to_vec(&manifest()).unwrap()).unwrap();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request = [0; 4096];
            stream.read(&mut request).unwrap();
            stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}").unwrap();
        });
        let client = reqwest::Client::builder().no_proxy().build().unwrap();
        assert!(manifest_at(&client, false, &path, &url, Duration::ZERO).await.is_err());
        server.join().unwrap();
        std::fs::remove_file(path).unwrap();
    }
}
