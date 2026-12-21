//! Secondary overlay windows: the ring light and extra island windows on
//! additional monitors.

use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

pub fn set_ring_light(app: &AppHandle, on: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("ringlight") {
        if on {
            let _ = win.show();
            return Ok(());
        }
        let _ = win.close();
        return Ok(());
    }
    if !on {
        return Ok(());
    }

    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    let mut rect: Option<(i32, i32, i32, i32)> = None;
    for m in &monitors {
        let p = m.position();
        let s = m.size();
        rect = Some(match rect {
            None => (p.x, p.y, s.width as i32, s.height as i32),
            Some((x, y, w, h)) => {
                let x1 = x.min(p.x);
                let y1 = y.min(p.y);
                let x2 = (x + w).max(p.x + s.width as i32);
                let y2 = (y + h).max(p.y + s.height as i32);
                (x1, y1, x2 - x1, y2 - y1)
            }
        });
    }
    let (x, y, w, h) = rect.ok_or("no monitor available")?;

    let win = WebviewWindowBuilder::new(app, "ringlight", WebviewUrl::App("ringlight.html".into()))
        .title("Aura Ring Light")
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .build()
        .map_err(|e| e.to_string())?;
    win.set_position(PhysicalPosition::new(x, y)).map_err(|e| e.to_string())?;
    win.set_size(PhysicalSize::new(w as u32, h as u32)).map_err(|e| e.to_string())?;
    win.set_ignore_cursor_events(true).map_err(|e| e.to_string())?;
    win.show().map_err(|e| e.to_string())?;
    Ok(())
}

pub fn sync_islands(app: &AppHandle, enabled: bool) -> Result<(), String> {
    for (label, win) in app.webview_windows() {
        if label.starts_with("island-") {
            let _ = win.close();
        }
    }
    if !enabled {
        return Ok(());
    }

    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    let main_monitor = app
        .get_webview_window("main")
        .and_then(|w| w.current_monitor().ok().flatten())
        .map(|m| (m.position().x, m.position().y));

    for (i, m) in monitors.iter().enumerate() {
        if main_monitor == Some((m.position().x, m.position().y)) {
            continue;
        }
        let scale = m.scale_factor();
        let logical_w = 400.0;
        let logical_h = 44.0;
        let label = format!("island-{i}");
        let win = WebviewWindowBuilder::new(app, &label, WebviewUrl::App("index.html".into()))
            .title("Aura Island")
            .inner_size(logical_w, logical_h)
            .transparent(true)
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .shadow(false)
            .resizable(false)
            .focused(false)
            .visible(false)
            .build()
            .map_err(|e| e.to_string())?;
        let pw = (logical_w * scale) as i32;
        let ph = (logical_h * scale) as i32;
        win.set_size(PhysicalSize::new(pw as u32, ph as u32)).map_err(|e| e.to_string())?;
        win.set_position(PhysicalPosition::new(m.position().x + (m.size().width as i32 - pw) / 2, m.position().y))
            .map_err(|e| e.to_string())?;
        win.show().map_err(|e| e.to_string())?;
    }
    Ok(())
}
