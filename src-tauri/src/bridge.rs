//! A tiny localhost-only bridge that lets coding agents (Claude, Codex, any
//! tool) push working state, completions and approval prompts into the island.
//!
//!   curl -X POST http://127.0.0.1:8730/agent \
//!     -H "Content-Type: application/json" \
//!     -d '{"agent":"Claude","title":"Build finished","body":"All tests pass","status":"done"}'

use crate::phone::push_agent;
use crate::types::Shared;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::Arc;
use std::time::Duration;
use tauri::AppHandle;

pub const DEFAULT_PORT: u16 = 8730;

pub fn spawn(shared: Arc<Shared>, app: AppHandle) {
    std::thread::spawn(move || {
        let mut listener = None;
        for port in DEFAULT_PORT..DEFAULT_PORT + 10 {
            if let Ok(l) = TcpListener::bind(("127.0.0.1", port)) {
                listener = Some(l);
                break;
            }
        }
        let Some(listener) = listener else { return };
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            let sh = shared.clone();
            let ap = app.clone();
            std::thread::spawn(move || {
                let _ = handle(&mut stream, &sh, &ap);
            });
        }
    });
}

fn handle(stream: &mut std::net::TcpStream, shared: &Shared, app: &AppHandle) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(3)))?;
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut line = String::new();
    reader.read_line(&mut line)?;
    let mut content_length = 0usize;
    loop {
        let mut h = String::new();
        if reader.read_line(&mut h)? == 0 {
            break;
        }
        let t = h.trim_end();
        if t.is_empty() {
            break;
        }
        if let Some((k, v)) = t.split_once(':') {
            if k.eq_ignore_ascii_case("content-length") {
                content_length = v.trim().parse().unwrap_or(0);
            }
        }
    }
    let content_length = content_length.min(256 * 1024);
    let mut body = vec![0u8; content_length];
    if content_length > 0 {
        reader.read_exact(&mut body)?;
    }
    let v: serde_json::Value = serde_json::from_slice(&body).unwrap_or_default();
    push_agent(
        shared,
        app,
        v["agent"].as_str().unwrap_or("Agent"),
        v["title"].as_str().unwrap_or("Update"),
        v["body"].as_str().unwrap_or(""),
        v["status"].as_str().unwrap_or("done"),
    );
    stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok")?;
    stream.flush()
}
