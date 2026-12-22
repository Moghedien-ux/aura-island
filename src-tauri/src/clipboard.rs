//! Clipboard history: polls the system clipboard on a worker thread, keeps a
//! de-duplicated ring of recent text clips and notifies the UI on changes.

use crate::types::{now_ms, ClipboardItem, Shared};
use arboard::Clipboard;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

fn classify(text: &str) -> &'static str {
    let t = text.trim();
    if t.starts_with("http://") || t.starts_with("https://") {
        "link"
    } else if t.len() == 7 && t.starts_with('#') && t[1..].chars().all(|c| c.is_ascii_hexdigit()) {
        "color"
    } else if t.contains('\n') || t.contains("fn ") || t.contains("=>") || t.contains("();") {
        "code"
    } else {
        "text"
    }
}

pub fn spawn(shared: Arc<Shared>, app: AppHandle) {
    std::thread::spawn(move || {
        let mut cb = match Clipboard::new() {
            Ok(c) => c,
            Err(_) => return, // no display / clipboard unavailable
        };
        let mut last = cb.get_text().unwrap_or_default();
        loop {
            if let Ok(text) = cb.get_text() {
                if text != last {
                    // Always remember the latest text so re-enabling the feature
                    // starts fresh instead of recording what was copied while off.
                    last = text.clone();
                    let enabled = shared.config.lock().unwrap().clipboard;
                    if enabled && !text.trim().is_empty() && text.len() <= 100_000 {
                        let mut list = shared.clipboard.lock().unwrap();
                        if !list.iter().any(|i| i.text == text) {
                            let id = now_ms();
                            let kind = classify(&text).to_string();
                            list.insert(0, ClipboardItem {
                                id,
                                text,
                                kind,
                                at: id,
                                pinned: false,
                            });
                            list.truncate(60);
                            drop(list);
                            let _ = app.emit("clipboard-changed", ());
                        }
                    }
                }
            }
            std::thread::sleep(Duration::from_millis(800));
        }
    });
}

pub fn copy(items: &[ClipboardItem], id: u64) -> Result<(), String> {
    let item = items.iter().find(|i| i.id == id).ok_or("clip not found")?;
    let mut cb = Clipboard::new().map_err(|e| e.to_string())?;
    cb.set_text(item.text.clone()).map_err(|e| e.to_string())
}
