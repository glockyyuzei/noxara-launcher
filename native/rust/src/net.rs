//! Which servers noxara-core may talk to. Every download goes through `check_url`, and
//! redirects are checked too, so a changed or hostile manifest can't point the launcher
//! at some other server.

use anyhow::{Context, Result};
use serde::Serialize;
use std::time::Duration;

use crate::protocol::write_event;

/// A dot in front means "this domain and everything under it".
const HOSTS: &[&str] = &[
    ".mojang.com",
    ".minecraft.net",
    ".fabricmc.net",
    ".quiltmc.org",
    ".minecraftforge.net",
    ".neoforged.net",
    "repo1.maven.org",
    "repo.maven.apache.org",
];

const MAX_REDIRECTS: usize = 5;

/// Something was refused on purpose. Retrying won't help.
#[derive(Debug, Clone)]
pub struct Blocked(pub String);

impl std::fmt::Display for Blocked {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for Blocked {}

#[derive(Serialize)]
struct SecurityEvent<'a> {
    kind: &'a str,
    message: &'a str,
}

/// Tells the launcher about it so it ends up in the security log.
pub fn report(kind: &str, message: &str) {
    tracing::warn!("blocked ({kind}): {message}");
    write_event("security.blocked", SecurityEvent { kind, message });
}

pub fn blocked(kind: &str, message: String) -> anyhow::Error {
    report(kind, &message);
    anyhow::Error::new(Blocked(message))
}

fn host_allowed(host: &str) -> bool {
    let host = host.to_ascii_lowercase();
    HOSTS.iter().any(|allowed| match allowed.strip_prefix('.') {
        Some(domain) => host == domain || host.ends_with(allowed),
        None => host == *allowed,
    })
}

fn url_allowed(url: &reqwest::Url) -> bool {
    let host = url.host_str().unwrap_or_default();
    // Unit tests serve their files from this machine.
    if cfg!(test) && host == "127.0.0.1" {
        return true;
    }
    url.scheme() == "https"
        && url.port_or_known_default() == Some(443)
        && url.username().is_empty()
        && url.password().is_none()
        && host_allowed(host)
}

pub fn check_url(raw: &str) -> Result<()> {
    let url = reqwest::Url::parse(raw).with_context(|| format!("invalid download address: {raw}"))?;
    if url_allowed(&url) {
        return Ok(());
    }
    Err(blocked(
        "blocked-host",
        format!("Refused to download from {}", url.host_str().unwrap_or("an unknown address")),
    ))
}

pub fn build_client() -> Result<reqwest::Client> {
    let redirects = reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() > MAX_REDIRECTS {
            return attempt.error("too many redirects");
        }
        if url_allowed(attempt.url()) {
            return attempt.follow();
        }
        let message = format!("Refused a redirect to {}", attempt.url().host_str().unwrap_or("unknown"));
        report("blocked-host", &message);
        attempt.error(Blocked(message))
    });
    Ok(reqwest::Client::builder()
        .user_agent(concat!("NoxaraLauncher/", env!("CARGO_PKG_VERSION"), " (+https://github.com/glockyyuzei/noxara-launcher)"))
        .https_only(!cfg!(test))
        .redirect(redirects)
        // Larger asset files need time on a slow connection.
        .timeout(Duration::from_secs(120))
        .build()?)
}

/// Fetches a small file into memory and gives up past `max_bytes`.
pub async fn get_bytes(client: &reqwest::Client, url: &str, max_bytes: usize) -> Result<Vec<u8>> {
    use futures_util::StreamExt;
    check_url(url)?;
    let resp = client
        .get(url)
        .send()
        .await
        .with_context(|| format!("failed to reach {url}"))?
        .error_for_status()
        .with_context(|| format!("server returned an error for {url}"))?;
    let mut out = Vec::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        if out.len() + chunk.len() > max_bytes {
            anyhow::bail!("{url} is larger than expected");
        }
        out.extend_from_slice(&chunk);
    }
    Ok(out)
}

/// Maven servers publish the hash next to the file (`x.jar` -> `x.jar.sha1`).
/// None means there is no hash there; any other problem is an error.
pub async fn published_sha1(client: &reqwest::Client, url: &str) -> Result<Option<String>> {
    let sha_url = format!("{url}.sha1");
    let resp = client
        .get(&sha_url)
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .with_context(|| format!("failed to reach {sha_url}"))?;
    if resp.status().is_client_error() {
        return Ok(None);
    }
    let text = resp.error_for_status()?.text().await?;
    let hash = text.split_whitespace().next().unwrap_or_default().to_ascii_lowercase();
    let valid = hash.len() == 40 && hash.bytes().all(|b| b.is_ascii_hexdigit());
    Ok(valid.then_some(hash))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_known_https_hosts_are_allowed() {
        for ok in [
            "https://piston-data.mojang.com/v1/objects/x/client.jar",
            "https://libraries.minecraft.net/a.jar",
            "https://maven.fabricmc.net/a.jar",
            "https://maven.neoforged.net/releases/a.jar",
        ] {
            assert!(check_url(ok).is_ok(), "{ok}");
        }
        for bad in [
            "http://libraries.minecraft.net/a.jar",
            "https://example.com/a.jar",
            "https://minecraft.net.example.com/a.jar",
            "https://evilminecraft.net/a.jar",
            "https://libraries.minecraft.net@example.com/a.jar",
            "https://user:pw@libraries.minecraft.net/a.jar",
            "https://libraries.minecraft.net:8443/a.jar",
            "file:///C:/Windows/System32/cmd.exe",
            "https://192.168.1.1/a.jar",
        ] {
            assert!(check_url(bad).is_err(), "{bad}");
        }
    }
}
