//! macOS integration through osascript, pmset and the system's own players.

use crate::types::{BatteryState, MediaState, PlatformCommand, Shared, VolumeState};
use std::process::Command;
use std::sync::mpsc::Receiver;
use std::sync::Arc;
use std::time::Duration;

fn osa(script: &str) -> Option<String> {
    let out = Command::new("osascript").arg("-e").arg(script).output().ok()?;
    if !out.status.success() {
        return None;
    }
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if s.is_empty() { None } else { Some(s) }
}

const MEDIA_SCRIPT: &str = r#"
set out to ""
tell application "System Events"
  if exists process "Spotify" then
    tell application "Spotify"
      if player state is not stopped then
        set out to "S|" & name of current track & "|" & artist of current track & "|" & album of current track & "|" & (player position as text) & "|" & ((duration of current track) / 1000 as text) & "|" & (player state as text)
      end if
    end tell
  end if
  if out is "" and exists process "Music" then
    tell application "Music"
      if player state is not stopped then
        set out to "M|" & name of current track & "|" & artist of current track & "|" & album of current track & "|" & (player position as text) & "|" & (duration of current track as text) & "|" & (player state as text)
      end if
    end tell
  end if
end tell
return out
"#;

fn media() -> MediaState {
    let mut m = MediaState::default();
    let Some(raw) = osa(MEDIA_SCRIPT) else { return m };
    let parts: Vec<&str> = raw.split('|').collect();
    if parts.len() < 8 {
        return m;
    }
    m.active = true;
    m.app = if parts[0] == "S" { "Spotify" } else { "Music" }.into();
    m.title = parts[1].into();
    m.artist = parts[2].into();
    m.album = parts[3].into();
    m.position = parts[4].parse().unwrap_or(0.0);
    m.duration = parts[5].parse().unwrap_or(0.0);
    m.playing = parts[6].to_ascii_lowercase().contains("playing");
    m
}

fn control(cmd: &str) {
    let script = format!(
        r#"tell application "System Events"
  if exists process "Spotify" then
    tell application "Spotify" to {cmd}
  else if exists process "Music" then
    tell application "Music" to {cmd}
  end if
end tell"#
    );
    let _ = osa(&script);
}

fn volume() -> VolumeState {
    let raw = osa("set vs to get volume settings\nreturn ((output volume of vs) as text) & \"|\" & ((output muted of vs) as text)").unwrap_or_default();
    let mut v = VolumeState::default();
    if let Some((l, m)) = raw.split_once('|') {
        v.level = l.trim().parse().unwrap_or(50.0);
        v.muted = m.trim() == "true";
    }
    v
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
                    PlatformCommand::MediaToggle => control("playpause"),
                    PlatformCommand::MediaNext => control("next track"),
                    PlatformCommand::MediaPrevious => control("previous track"),
                    PlatformCommand::MediaSeek(pos) => control(&format!("set player position to {pos}")),
                    PlatformCommand::SetVolume(level) => {
                        let _ = osa(&format!("set volume output volume {level}"));
                        let _ = osa("set volume without output muted");
                    }
                    PlatformCommand::ToggleMute => {
                        let v = volume();
                        let _ = osa(if v.muted { "set volume without output muted" } else { "set volume with output muted" });
                    }
                }
            }
            std::thread::sleep(Duration::from_millis(900));
        }
    });
}

pub fn battery() -> Result<BatteryState, String> {
    let out = Command::new("pmset").args(["-g", "batt"]).output().map_err(|e| e.to_string())?;
    let text = String::from_utf8_lossy(&out.stdout);
    let present = text.contains("InternalBattery");
    let level = text
        .split('%')
        .next()
        .and_then(|s| s.rsplit(|c: char| !c.is_ascii_digit()).next())
        .and_then(|s| s.parse::<f32>().ok())
        .unwrap_or(100.0);
    let charging = text.contains("charging") || text.contains("AC Power");
    let minutes_left = if present && !charging {
        text.split(';').find_map(|part| {
            let p = part.trim();
            if !p.contains("remaining") {
                return None;
            }
            let hm = p.split_whitespace().next()?;
            let mut it = hm.split(':');
            let h: u32 = it.next()?.parse().ok()?;
            let m: u32 = it.next()?.parse().ok()?;
            Some(h * 60 + m)
        })
    } else {
        None
    };
    Ok(BatteryState { present, level, charging, minutes_left })
}
