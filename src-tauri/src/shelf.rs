//! The Drop Shelf: files parked from drag & drop or Phone Link, persisted as
//! a small JSON list next to the app config.

use crate::types::{now_ms, ShelfItem, Shared};
use std::path::{Path, PathBuf};

fn shelf_file(shared: &Shared) -> PathBuf {
    shared.data_dir.join("shelf.json")
}

pub fn load(shared: &Shared) {
    let path = shelf_file(shared);
    if let Ok(text) = std::fs::read_to_string(&path) {
        if let Ok(items) = serde_json::from_str::<Vec<ShelfItem>>(&text) {
            *shared.shelf.lock().unwrap() = items;
        }
    }
}

fn save(shared: &Shared) {
    let items = shared.shelf.lock().unwrap().clone();
    if let Ok(text) = serde_json::to_string_pretty(&items) {
        let _ = std::fs::create_dir_all(&shared.data_dir);
        let _ = std::fs::write(shelf_file(shared), text);
    }
}

pub fn add(shared: &Shared, paths: &[String]) -> Vec<ShelfItem> {
    if !shared.config.lock().unwrap().shelf {
        return Vec::new();
    }
    let mut added = Vec::new();
    {
        let mut items = shared.shelf.lock().unwrap();
        for p in paths {
            let path = Path::new(p);
            if !path.exists() {
                continue;
            }
            let size = std::fs::metadata(path).map(|m| m.len()).unwrap_or(0);
            let item = ShelfItem {
                id: now_ms() + items.len() as u64,
                name: path.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| p.clone()),
                path: p.clone(),
                size,
                at: now_ms(),
            };
            if !items.iter().any(|i| i.path == item.path) {
                items.push(item.clone());
                added.push(item);
            }
        }
        items.truncate(64);
    }
    save(shared);
    added
}

pub fn remove(shared: &Shared, id: u64) -> bool {
    let removed = {
        let mut items = shared.shelf.lock().unwrap();
        let before = items.len();
        items.retain(|i| i.id != id);
        items.len() != before
    };
    save(shared);
    removed
}

pub fn path_of(shared: &Shared, id: u64) -> Option<String> {
    shared.shelf.lock().unwrap().iter().find(|i| i.id == id).map(|i| i.path.clone())
}
