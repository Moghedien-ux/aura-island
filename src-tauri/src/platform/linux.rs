//! Linux integration through MPRIS (playerctl), PipeWire/PulseAudio and sysfs.

use crate::types::{BatteryState, MediaState, PlatformCommand, Shared, VolumeState};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use std::process::Command;
use std::sync::mpsc::Receiver;
use std::sync::Arc;
use std::time::Duration;

fn run(cmd: &str, args: &[&str]) -> Option<String> {
    let out = Command::new(cmd).args(args).output().ok()?;
    if !out.status.success() {
        return None;
    }
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    Some(s)
}

const FORMAT: &str = "{{status}}||{{title}}||{{artist}}||{{album}}||{{position}}||{{mpris:length}}||{{playerName}}||{{mpris:artUrl}}";

fn media() -> MediaState {
    let mut m = MediaState::default();
    let Some(raw) = run("playerctl", &["metadata", "--format", FORMAT]) else { return m };
    let p: Vec<&str> = raw.split("||").collect();
    if p.len() < 8 || p[1].is_empty() {
        return m;
    }
    m.active = true;
    m.playing = p[0] == "Playing";
    m.title = p[1].into();
    m.artist = p[2].into();
    m.album = p[3].into();
    m.position = p[4].parse::<f64>().unwrap_or(0.0) / 1_000_000.0;
    m.duration = p[5].parse::<f64>().unwrap_or(0.0) / 1_000_000.0;
    m.app = {
        let n = p[6].to_string();
        let mut c = n.chars();
        c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or(n)
    };
    if p[7].starts_with("file://") {
        let path = p[7].trim_start_matches("file://");
        if let Ok(bytes) = std::fs::read(path) {
            let mime = if bytes.starts_with(&[0x89, b'P', b'N', b'G']) { "image/png" } else { "image/jpeg" };
            m.accent = crate::platform::accent_from_image(&bytes);
            m.art = Some(format!("data:{};base64,{}", mime, B64.encode(bytes)));
        }
    }
    m
}

fn volume() -> VolumeState {
    let mut v = VolumeState::default();
    if let Some(out) = run("wpctl", &["get-volume", "@DEFAULT_AUDIO_SINK@"]) {
        // "Volume: 0.46 [MUTED]"
        let num = out.split_whitespace().nth(1).and_then(|n| n.parse::<f32>().ok()).unwrap_or(0.5);
        v.level = (num * 100.0).round();
        v.muted = out.contains("MUTED");
        return v;
    }
    if let Some(out) = run("pactl", &["get-sink-volume", "@DEFAULT_SINK@"]) {
        if let Some(pct) = out.split('%').next().and_then(|s| s.split_whitespace().last()).and_then(|n| n.parse::<f32>().ok()) {
            v.level = pct;
        }
        v.muted = run("pactl", &["get-sink-mute", "@DEFAULT_SINK@"]).map(|s| s.contains("yes")).unwrap_or(false);
    }
    v
}

fn set_volume(level: f32) {
    let v = format!("{}%", level.round() as i32);
    if run("wpctl", &["set-volume", "@DEFAULT_AUDIO_SINK@", &v]).is_none() {
        let _ = run("pactl", &["set-sink-volume", "@DEFAULT_SINK@", &v]);
    }
}

fn toggle_mute() {
    if run("wpctl", &["set-mute", "@DEFAULT_AUDIO_SINK@", "toggle"]).is_none() {
        let _ = run("pactl", &["set-sink-mute", "@DEFAULT_SINK@", "toggle"]);
    }
}

pub fn spawn(shared: Arc<Shared>, rx: Receiver<PlatformCommand>) {
    std::thread::spawn(move || {
        let mut tick: u64 = 0;
        loop {
            tick += 1;
            *shared.media.lock().unwrap() = media();
            if tick % 3 == 0 {
                *shared.volume.lock().unwrap() = volume();
            }
            while let Ok(cmd) = rx.try_recv() {
                match cmd {
                    PlatformCommand::MediaToggle => { let _ = run("playerctl", &["play-pause"]); }
                    PlatformCommand::MediaNext => { let _ = run("playerctl", &["next"]); }
                    PlatformCommand::MediaPrevious => { let _ = run("playerctl", &["previous"]); }
                    PlatformCommand::MediaSeek(pos) => { let _ = run("playerctl", &["position", &format!("{pos}")]); }
                    PlatformCommand::SetVolume(level) => set_volume(level),
                    PlatformCommand::ToggleMute => toggle_mute(),
                }
            }
            std::thread::sleep(Duration::from_millis(900));
        }
    });
}

pub fn battery() -> Result<BatteryState, String> {
    for name in ["BAT0", "BAT1", "BAT2"] {
        let base = format!("/sys/class/power_supply/{name}");
        if let Ok(cap) = std::fs::read_to_string(format!("{base}/capacity")) {
            let level = cap.trim().parse::<f32>().unwrap_or(100.0);
            let status = std::fs::read_to_string(format!("{base}/status")).unwrap_or_default();
            let charging = status.trim().eq_ignore_ascii_case("charging") || status.trim().eq_ignore_ascii_case("full");
            let read = |f: &str| std::fs::read_to_string(format!("{base}/{f}")).ok().and_then(|s| s.trim().parse::<f64>().ok());
            let mut minutes_left = None;
            if !charging {
                if let (Some(e), Some(p)) = (read("energy_now"), read("power_now")) {
                    if p > 0.0 { minutes_left = Some((e / p * 60.0) as u32); }
                } else if let (Some(e), Some(p)) = (read("charge_now"), read("current_now")) {
                    if p > 0.0 { minutes_left = Some((e / p * 60.0) as u32); }
                }
            }
            return Ok(BatteryState { present: true, level, charging, minutes_left });
        }
    }
    Ok(BatteryState { present: false, level: 100.0, charging: true, minutes_left: None })
}
