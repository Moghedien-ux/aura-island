use crate::types::ConfigProbe;
use std::path::Path;

pub fn read_raw(path: &Path) -> Option<String> {
    std::fs::read_to_string(path).ok()
}

pub fn probe(raw: &Option<String>) -> ConfigProbe {
    raw.as_deref()
        .and_then(|s| serde_json::from_str::<ConfigProbe>(s).ok())
        .unwrap_or_default()
}
