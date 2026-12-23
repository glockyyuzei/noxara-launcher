//! Shared helper for turning a Maven coordinate (group:artifact:version[:classifier])
//! into the relative jar path used by both the vanilla launcher layout and Fabric's.

use std::path::PathBuf;

/// Coordinates come from downloaded files. Real ones never have slashes or "..", so this
/// only changes the ones that try to leave the libraries folder. game-files.ts has the
/// same rule, both sides must give the same path.
fn clean(part: &str) -> String {
    let out: String = part
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || "._+-~".contains(c) { c } else { '_' })
        .collect();
    if out.trim_matches('.').is_empty() { "_".to_string() } else { out }
}

pub fn maven_coord_to_path(coordinate: &str) -> String {
    let (coordinate, extension) = coordinate.rsplit_once('@').unwrap_or((coordinate, "jar"));
    let parts: Vec<&str> = coordinate.split(':').collect();
    if parts.len() < 3 {
        return parts.iter().map(|p| clean(p)).collect::<Vec<_>>().join("/");
    }
    let group_path = parts[0].split('.').map(clean).collect::<Vec<_>>().join("/");
    let artifact = clean(parts[1]);
    let version = clean(parts[2]);
    let classifier = parts.get(3).map(|s| format!("-{}", clean(s)));
    let filename = format!("{artifact}-{version}{}.{}", classifier.unwrap_or_default(), clean(extension));
    PathBuf::from(group_path)
        .join(artifact)
        .join(version)
        .join(filename)
        .to_string_lossy()
        .replace('\\', "/")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn processor_coordinates_preserve_extension_and_classifier() {
        assert_eq!(maven_coord_to_path("net.minecraft:client:1.21.1:mappings@txt"),
            "net/minecraft/client/1.21.1/client-1.21.1-mappings.txt");
        assert_eq!(maven_coord_to_path("de.oceanlabs.mcp:mcp_config:1.20.1@zip"),
            "de/oceanlabs/mcp/mcp_config/1.20.1/mcp_config-1.20.1.zip");
        assert_eq!(maven_coord_to_path("net.neoforged:neoforge:21.1.1:universal"),
            "net/neoforged/neoforge/21.1.1/neoforge-21.1.1-universal.jar");
    }

    #[test]
    fn coordinates_cannot_leave_the_libraries_folder() {
        for bad in ["a:../../../evil:1", "a:b:../../..", "..:..:..", "a:b:1:../../x", "a:b:1@/../../x", "../../evil", "a:C:\\x:1"] {
            let path = maven_coord_to_path(bad);
            assert!(!path.starts_with('/') && !path.contains(':') && !path.contains('\\'), "{path}");
            assert!(path.split('/').all(|p| !p.is_empty() && p != ".."), "{path}");
        }
    }
}
