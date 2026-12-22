use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

// ------------------------------------------------------------ media / audio
#[derive(Clone, Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MediaState {
    pub active: bool,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub app: String,
    pub playing: bool,
    pub position: f64,
    pub duration: f64,
    pub art: Option<String>,
    pub accent: Option<String>,
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatteryState {
    pub present: bool,
    pub level: f32,
    pub charging: bool,
    pub minutes_left: Option<u32>,
}

impl Default for BatteryState {
    fn default() -> Self {
        Self { present: false, level: 100.0, charging: false, minutes_left: None }
    }
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VolumeState {
    pub level: f32,
    pub muted: bool,
}

impl Default for VolumeState {
    fn default() -> Self {
        Self { level: 50.0, muted: false }
    }
}

#[derive(Clone, Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SystemState {
    pub cpu: f32,
    pub memory_used: u64,
    pub memory_total: u64,
    pub disk_used: u64,
    pub disk_total: u64,
    pub uptime: u64,
    pub battery: BatteryState,
    pub volume: VolumeState,
    pub net_down: u64,
    pub net_up: u64,
    pub host: String,
    pub os: String,
}

#[derive(Clone, Debug, Default)]
pub struct StatsInner {
    pub cpu: f32,
    pub memory_used: u64,
    pub memory_total: u64,
    pub disk_used: u64,
    pub disk_total: u64,
    pub uptime: u64,
    pub net_down: u64,
    pub net_up: u64,
    pub host: String,
    pub os: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current: String,
    pub latest: String,
    pub url: String,
    pub available: bool,
}

// ------------------------------------------------------------ lists
#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardItem {
    pub id: u64,
    pub text: String,
    pub kind: String,
    pub at: u64,
    pub pinned: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShelfItem {
    pub id: u64,
    pub name: String,
    pub path: String,
    pub size: u64,
    pub at: u64,
}

#[derive(Clone, Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct DownloadItem {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub active: bool,
}

#[derive(Clone, Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AgentEvent {
    pub id: u64,
    pub agent: String,
    pub title: String,
    pub body: String,
    pub status: String,
    pub at: u64,
}

#[derive(Clone, Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PhoneStatus {
    pub running: bool,
    pub url: String,
    pub qr: Option<String>,
    pub port: u16,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub time: f64,
    pub text: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsState {
    pub synced: bool,
    pub lines: Vec<LyricLine>,
    pub plain: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherState {
    pub temperature: f64,
    pub code: u32,
    pub label: String,
    pub city: String,
    pub high: f64,
    pub low: f64,
}

// ------------------------------------------------------------ platform commands
pub enum PlatformCommand {
    MediaToggle,
    MediaNext,
    MediaPrevious,
    MediaSeek(f64),
    SetVolume(f32),
    ToggleMute,
}

// ------------------------------------------------------------ shared state
#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ConfigProbe {
    pub multi_monitor: bool,
    pub clipboard: bool,
    pub shelf: bool,
    pub downloads: bool,
    pub phone_link: bool,
    pub agent_notifications: bool,
}

impl Default for ConfigProbe {
    fn default() -> Self {
        // Mirrors DEFAULT_CONFIG in src/lib/types.ts so a missing or older config file
        // starts with every tool enabled and the same resting window size as 1.2.x.
        Self {
            multi_monitor: false,
            clipboard: true,
            shelf: true,
            downloads: true,
            phone_link: true,
            agent_notifications: true,
        }
    }
}

pub struct Shared {
    pub media: Mutex<MediaState>,
    pub volume: Mutex<VolumeState>,
    pub battery: Mutex<BatteryState>,
    pub stats: Mutex<StatsInner>,
    pub clipboard: Mutex<Vec<ClipboardItem>>,
    pub shelf: Mutex<Vec<ShelfItem>>,
    pub downloads: Mutex<Vec<DownloadItem>>,
    pub agents: Mutex<Vec<AgentEvent>>,
    pub phone: Mutex<PhoneStatus>,
    pub config: Mutex<ConfigProbe>,
    pub media_tx: mpsc::Sender<PlatformCommand>,
    pub config_path: PathBuf,
    pub data_dir: PathBuf,
    pub phone_stop: Mutex<Option<Arc<std::sync::atomic::AtomicBool>>>,
}
