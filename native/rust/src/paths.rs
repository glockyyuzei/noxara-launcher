//! Checks for file names that come from archives and manifests.

use std::io::Read;
use std::path::PathBuf;

/// Names Windows treats as devices, with or without an extension.
fn is_reserved(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or_default().trim_end().to_ascii_lowercase();
    matches!(stem.as_str(), "con" | "prn" | "aux" | "nul")
        || ((stem.starts_with("com") || stem.starts_with("lpt"))
            && stem.len() == 4
            && stem.as_bytes()[3].is_ascii_digit())
}

pub fn is_safe_name(name: &str) -> bool {
    !name.is_empty()
        && name != "."
        && name != ".."
        && !name.ends_with(['.', ' '])
        && !name.chars().any(|c| c.is_control() || matches!(c, '/' | '\\' | ':' | '<' | '>' | '"' | '|' | '?' | '*'))
        && !is_reserved(name)
}

/// Turns "a/b/c" into a relative path, or None when any part could leave the target
/// folder or means something special on Windows.
pub fn safe_relative(raw: &str) -> Option<PathBuf> {
    if raw.starts_with(['/', '\\']) {
        return None;
    }
    let mut out = PathBuf::new();
    for part in raw.trim_end_matches(['/', '\\']).split(['/', '\\']) {
        if part == "." {
            continue;
        }
        if !is_safe_name(part) {
            return None;
        }
        out.push(part);
    }
    (!out.as_os_str().is_empty()).then_some(out)
}

/// Reads a zip entry but stops at `max`, so a fake size can't fill the memory.
pub fn read_capped<R: Read>(reader: R, max: u64) -> anyhow::Result<Vec<u8>> {
    let mut buf = Vec::new();
    reader.take(max + 1).read_to_end(&mut buf)?;
    if buf.len() as u64 > max {
        anyhow::bail!("archive entry is too large");
    }
    Ok(buf)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unsafe_names_are_refused() {
        for ok in ["mods/a.jar", "./config/x.toml", "overrides/", "bin/java.exe", "legal/java.base/LICENSE", "a b/c+d.txt"] {
            assert!(safe_relative(ok).is_some(), "{ok}");
        }
        for bad in [
            "../a", "a/../../b", "..\\a", "a\\..\\..\\b", "/etc/passwd", "\\\\server\\share", "C:\\x", "C:/x",
            "a.txt:stream", "mods/con", "NUL.txt", "com1.jar", "a//b", "bad.", "bad ", "a\u{0}b", "",
        ] {
            assert!(safe_relative(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn big_entries_are_cut_off() {
        assert_eq!(read_capped(&[0u8; 10][..], 10).unwrap().len(), 10);
        assert!(read_capped(std::io::repeat(0), 1024).is_err());
    }
}
