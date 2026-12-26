mod ai;
mod bridge;
mod clipboard;
mod config;
mod downloads;
mod overlay;
mod phone;
mod platform;
mod screenshot;
mod services;
mod shelf;
mod stats;
mod types;

use std::sync::{mpsc, Arc, Mutex};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, State, Window,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use types::*;

// ============================================================ config
#[tauri::command]
fn read_config(shared: State<'_, Arc<Shared>>) -> Option<String> {
    config::read_raw(&shared.config_path)
}

#[tauri::command]
fn write_config(app: AppHandle, shared: State<'_, Arc<Shared>>, config: String) -> Result<(), String> {
    if let Some(dir) = shared.config_path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(&shared.config_path, &config).map_err(|e| e.to_string())?;
    let probe = crate::config::probe(&Some(config));
    let multi_now = probe.multi_monitor;
    let multi_before = shared.config.lock().unwrap().multi_monitor;
    *shared.config.lock().unwrap() = probe;
    if multi_before != multi_now {
        overlay::sync_islands(&app, multi_now)?;
    }
    Ok(())
}

// ============================================================ system
#[tauri::command]
fn get_system(shared: State<'_, Arc<Shared>>) -> SystemState {
    let st = shared.stats.lock().unwrap().clone();
    let battery = *shared.battery.lock().unwrap();
    let volume = *shared.volume.lock().unwrap();
    SystemState {
        cpu: st.cpu,
        memory_used: st.memory_used,
        memory_total: st.memory_total,
        disk_used: st.disk_used,
        disk_total: st.disk_total,
        uptime: st.uptime,
        battery,
        volume,
        net_down: st.net_down,
        net_up: st.net_up,
        host: st.host,
        os: st.os,
    }
}

#[tauri::command]
fn set_island_size(window: Window, width: f64, height: f64) -> Result<(), String> {
    window.set_size(LogicalSize::new(width, height)).map_err(|e| e.to_string())?;
    if let Ok(Some(m)) = window.current_monitor() {
        let scale = m.scale_factor();
        let pw = (width * scale) as i32;
        let x = m.position().x + (m.size().width as i32 - pw) / 2;
        window.set_position(PhysicalPosition::new(x, m.position().y)).map_err(|e| e.to_string())?;
    }
    Ok(())
}

// ============================================================ media & audio
#[tauri::command]
fn get_media(shared: State<'_, Arc<Shared>>) -> MediaState {
    shared.media.lock().unwrap().clone()
}

#[tauri::command]
fn media_action(shared: State<'_, Arc<Shared>>, action: String, value: Option<f64>) {
    let cmd = match action.as_str() {
        "toggle" => PlatformCommand::MediaToggle,
        "next" => PlatformCommand::MediaNext,
        "previous" => PlatformCommand::MediaPrevious,
        "seek" => PlatformCommand::MediaSeek(value.unwrap_or(0.0)),
        _ => return,
    };
    let _ = shared.media_tx.send(cmd);
}

#[tauri::command]
fn set_volume(shared: State<'_, Arc<Shared>>, level: f32) {
    let _ = shared.media_tx.send(PlatformCommand::SetVolume(level.clamp(0.0, 100.0)));
}

#[tauri::command]
fn toggle_mute(shared: State<'_, Arc<Shared>>) {
    let _ = shared.media_tx.send(PlatformCommand::ToggleMute);
}

// ============================================================ services
#[tauri::command]
async fn get_weather(city: String) -> Result<WeatherState, String> {
    match tauri::async_runtime::spawn_blocking(move || services::weather(&city)).await {
        Ok(r) => r,
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
async fn get_lyrics(title: String, artist: String, album: String, duration: f64) -> Result<LyricsState, String> {
    match tauri::async_runtime::spawn_blocking(move || services::lyrics(&title, &artist, &album, duration)).await {
        Ok(r) => r,
        Err(e) => Err(e.to_string()),
    }
}

// ============================================================ ai chat
#[tauri::command]
async fn ai_chat(req: ai::AiChatRequest) -> Result<String, String> {
    match tauri::async_runtime::spawn_blocking(move || ai::chat(req)).await {
        Ok(r) => r,
        Err(e) => Err(e.to_string()),
    }
}

// ============================================================ clipboard
#[tauri::command]
fn clipboard_list(shared: State<'_, Arc<Shared>>) -> Vec<ClipboardItem> {
    shared.clipboard.lock().unwrap().clone()
}

#[tauri::command]
fn clipboard_copy(shared: State<'_, Arc<Shared>>, id: u64) -> Result<(), String> {
    let items = shared.clipboard.lock().unwrap().clone();
    clipboard::copy(&items, id)
}

#[tauri::command]
fn clipboard_delete(shared: State<'_, Arc<Shared>>, id: u64) {
    shared.clipboard.lock().unwrap().retain(|i| i.id != id);
}

#[tauri::command]
fn clipboard_clear(shared: State<'_, Arc<Shared>>) {
    shared.clipboard.lock().unwrap().clear();
}

// ============================================================ shelf
#[tauri::command]
fn shelf_list(shared: State<'_, Arc<Shared>>) -> Vec<ShelfItem> {
    shared.shelf.lock().unwrap().clone()
}

#[tauri::command]
fn shelf_add(shared: State<'_, Arc<Shared>>, paths: Vec<String>) {
    shelf::add(&shared, &paths);
}

#[tauri::command]
fn shelf_open(app: AppHandle, shared: State<'_, Arc<Shared>>, id: u64) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let path = shelf::path_of(&shared, id).ok_or("item not found")?;
    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
fn shelf_remove(shared: State<'_, Arc<Shared>>, id: u64) {
    shelf::remove(&shared, id);
}

// ============================================================ phone link
#[tauri::command]
fn phone_start(app: AppHandle, shared: State<'_, Arc<Shared>>) -> Result<PhoneStatus, String> {
    phone::start(shared.inner().clone(), app)
}

#[tauri::command]
fn phone_stop(shared: State<'_, Arc<Shared>>) {
    phone::stop(&shared);
}

#[tauri::command]
fn phone_status(shared: State<'_, Arc<Shared>>) -> PhoneStatus {
    shared.phone.lock().unwrap().clone()
}

// ============================================================ downloads & agents
#[tauri::command]
fn downloads_list(shared: State<'_, Arc<Shared>>) -> Vec<DownloadItem> {
    shared.downloads.lock().unwrap().clone()
}

#[tauri::command]
fn agent_events(shared: State<'_, Arc<Shared>>) -> Vec<AgentEvent> {
    shared.agents.lock().unwrap().clone()
}

#[tauri::command]
fn agent_dismiss(shared: State<'_, Arc<Shared>>, id: u64) {
    shared.agents.lock().unwrap().retain(|a| a.id != id);
}

// ============================================================ overlays & capture
#[tauri::command]
fn set_ring_light(app: AppHandle, on: bool) -> Result<(), String> {
    overlay::set_ring_light(&app, on)
}

#[tauri::command]
async fn screenshot() -> Result<String, String> {
    match tauri::async_runtime::spawn_blocking(screenshot::take).await {
        Ok(r) => r,
        Err(e) => Err(e.to_string()),
    }
}

// ============================================================ notes
#[tauri::command]
fn notes_read(shared: State<'_, Arc<Shared>>) -> String {
    std::fs::read_to_string(shared.data_dir.join("notes.md")).unwrap_or_default()
}

#[tauri::command]
fn notes_write(shared: State<'_, Arc<Shared>>, text: String) -> Result<(), String> {
    std::fs::create_dir_all(&shared.data_dir).map_err(|e| e.to_string())?;
    std::fs::write(shared.data_dir.join("notes.md"), text).map_err(|e| e.to_string())
}

// ============================================================ clipboard pin
#[tauri::command]
fn clipboard_pin(shared: State<'_, Arc<Shared>>, id: u64) {
    let mut list = shared.clipboard.lock().unwrap();
    if let Some(item) = list.iter_mut().find(|i| i.id == id) {
        item.pinned = !item.pinned;
    }
}

// ============================================================ updates
fn version_parts(v: &str) -> Vec<u32> {
    v.trim_start_matches('v')
        .split('.')
        .map(|p| p.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().unwrap_or(0))
        .collect()
}

fn version_gt(a: &str, b: &str) -> bool {
    let (pa, pb) = (version_parts(a), version_parts(b));
    for i in 0..pa.len().max(pb.len()) {
        let x = pa.get(i).copied().unwrap_or(0);
        let y = pb.get(i).copied().unwrap_or(0);
        if x != y {
            return x > y;
        }
    }
    false
}

#[tauri::command]
async fn check_update() -> Result<UpdateInfo, String> {
    let work = || -> Result<UpdateInfo, String> {
        let raw = ureq::get("https://api.github.com/repos/Moghedien-ux/aura-island/releases/latest")
            .set("User-Agent", "AuraIsland")
            .set("Accept", "application/vnd.github+json")
            .timeout(std::time::Duration::from_secs(8))
            .call()
            .map_err(|e| e.to_string())?
            .into_string()
            .map_err(|e| e.to_string())?;
        let v: serde_json::Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
        let tag = v["tag_name"].as_str().unwrap_or("").to_string();
        let url = v["html_url"].as_str().unwrap_or("https://github.com/Moghedien-ux/aura-island").to_string();
        let current = env!("CARGO_PKG_VERSION").to_string();
        let available = version_gt(&tag, &current);
        Ok(UpdateInfo { current, latest: tag.trim_start_matches('v').to_string(), url, available })
    };
    match tauri::async_runtime::spawn_blocking(work).await {
        Ok(r) => r,
        Err(e) => Err(e.to_string()),
    }
}

// ============================================================ app control
#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

// ============================================================ setup helpers
fn place_at_top(win: &tauri::WebviewWindow) {
    if let Ok(Some(m)) = win.current_monitor() {
        let size = win.outer_size().unwrap_or(tauri::PhysicalSize::new(400, 44));
        let x = m.position().x + (m.size().width as i32 - size.width as i32) / 2;
        let _ = win.set_position(PhysicalPosition::new(x, m.position().y));
    }
}

fn tray(app: &mut tauri::App) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "Show / Hide Island", true, None::<&str>)?;
    let open = MenuItem::with_id(app, "open", "Open Island", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Aura Island", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle, &open, &sep, &quit])?;

    TrayIconBuilder::new()
        .icon(app.default_window_icon().unwrap().clone())
        .tooltip("Aura Island")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "quit" => app.exit(0),
            "open" => {
                let _ = app.emit("hotkey", "open");
            }
            _ => {
                let _ = app.emit("hotkey", "toggle");
            }
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let _ = tray.app_handle().emit("hotkey", "toggle");
            }
        })
        .build(app)?;
    Ok(())
}

fn bind_shortcut<R: tauri::Runtime>(
    gs: &tauri_plugin_global_shortcut::GlobalShortcut<R>,
    shortcut: Shortcut,
    action: &'static str,
) -> Result<(), tauri_plugin_global_shortcut::Error> {
    gs.on_shortcut(shortcut, move |app, _sc, event| {
        if event.state() == ShortcutState::Pressed {
            let _ = app.emit("hotkey", action);
        }
    })
}

fn shortcuts(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let gs = app.global_shortcut();
    let ctrl_alt = Modifiers::CONTROL | Modifiers::ALT;

    // A shortcut that another app already owns must never stop the island from
    // starting: every binding is best-effort.
    if let Err(e) = bind_shortcut(&gs, Shortcut::new(Some(ctrl_alt), Code::KeyN), "toggle") {
        eprintln!("[hotkey] Ctrl+Alt+N unavailable: {e}");
    }
    if let Err(e) = bind_shortcut(&gs, Shortcut::new(Some(ctrl_alt), Code::KeyH), "cloak") {
        eprintln!("[hotkey] Ctrl+Alt+H unavailable: {e}");
    }
    // Some drivers and game overlays grab Ctrl+Alt+M, so try a shifted variant too.
    if bind_shortcut(&gs, Shortcut::new(Some(ctrl_alt), Code::KeyM), "micro").is_err()
        && bind_shortcut(&gs, Shortcut::new(Some(ctrl_alt | Modifiers::SHIFT), Code::KeyM), "micro").is_err()
    {
        eprintln!("[hotkey] micro shortcut unavailable; use the panel button or right-click");
    }
    Ok(())
}

// ============================================================ run
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let handle = app.handle().clone();
            let config_dir = app.path().app_config_dir()?;
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&config_dir)?;
            std::fs::create_dir_all(&data_dir)?;
            let config_path = config_dir.join("config.json");
            // Load feature toggles before the workers start so disabled tools stay off
            // from the very first poll, not only after the UI saves its config.
            let probe = config::probe(&config::read_raw(&config_path));

            let (tx, rx) = mpsc::channel();
            let shared = Arc::new(Shared {
                media: Mutex::new(MediaState::default()),
                volume: Mutex::new(VolumeState::default()),
                battery: Mutex::new(BatteryState::default()),
                stats: Mutex::new(StatsInner::default()),
                clipboard: Mutex::new(Vec::new()),
                shelf: Mutex::new(Vec::new()),
                downloads: Mutex::new(Vec::new()),
                agents: Mutex::new(Vec::new()),
                phone: Mutex::new(PhoneStatus::default()),
                config: Mutex::new(probe.clone()),
                media_tx: tx,
                config_path,
                data_dir,
                phone_stop: Mutex::new(None),
            });
            shelf::load(&shared);
            app.manage(shared.clone());

            platform::spawn(shared.clone(), rx);
            stats::spawn(shared.clone());
            clipboard::spawn(shared.clone(), handle.clone());
            downloads::spawn(shared.clone(), handle.clone());
            bridge::spawn(shared.clone(), handle.clone());

            tray(app)?;
            shortcuts(app)?;

            if let Some(win) = app.get_webview_window("main") {
                place_at_top(&win);
                let _ = win.show();
            }
            if probe.multi_monitor {
                let _ = overlay::sync_islands(&handle, true);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            read_config,
            write_config,
            get_system,
            set_island_size,
            get_media,
            media_action,
            set_volume,
            toggle_mute,
            get_weather,
            get_lyrics,
            ai_chat,
            clipboard_list,
            clipboard_copy,
            clipboard_delete,
            clipboard_clear,
            shelf_list,
            shelf_add,
            shelf_open,
            shelf_remove,
            phone_start,
            phone_stop,
            phone_status,
            downloads_list,
            agent_events,
            agent_dismiss,
            set_ring_light,
            screenshot,
            notes_read,
            notes_write,
            clipboard_pin,
            check_update,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
