//! Watches the Downloads folder for in-progress files so the island can show
//! a download indicator without hooking any browser.

use crate::types::{DownloadItem, Shared};
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

pub fn downloads_dir() -> PathBuf {
    if let Ok(x) = std::env::var("XDG_DOWNLOAD_DIR") {
        return PathBuf::from(x);
    }
    let home = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")).unwrap_or_default();
    PathBuf::from(home).join("Downloads")
}

fn is_partial(name: &str) -> bool {
    let n = name.to_ascii_lowercase();
    n.ends_with(".crdownload")
        || n.ends_with(".part")
        || n.ends_with(".partial")
        || n.ends_with(".download")
        || n.ends_with(".opdownload")
        || n.ends_with(".tmp")
}

pub fn spawn(shared: Arc<Shared>, app: AppHandle) {
    std::thread::spawn(move || {
        let dir = downloads_dir();
        let mut last = String::new();
        loop {
            if !shared.config.lock().unwrap().downloads {
                let mut list = shared.downloads.lock().unwrap();
                if !list.is_empty() {
                    list.clear();
                    drop(list);
                    let _ = app.emit("downloads-changed", ());
                }
                last.clear();
                std::thread::sleep(Duration::from_secs(2));
                continue;
            }
            let mut items: Vec<DownloadItem> = Vec::new();
            if let Ok(rd) = std::fs::read_dir(&dir) {
                for entry in rd.flatten() {
                    let name = entry.file_name().to_string_lossy().to_string();
                    if is_partial(&name) {
                        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
                        items.push(DownloadItem {
                            name,
                            path: entry.path().to_string_lossy().to_string(),
                            size,
                            active: true,
                        });
                    }
                }
            }
            items.sort_by(|a, b| a.name.cmp(&b.name));
            let key = items.iter().map(|i| format!("{}:{}", i.name, i.size)).collect::<Vec<_>>().join("|");
            if key != last {
                last = key;
                *shared.downloads.lock().unwrap() = items;
                let _ = app.emit("downloads-changed", ());
            }
            std::thread::sleep(Duration::from_secs(2));
        }
    });
}
