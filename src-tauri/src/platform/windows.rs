//! Windows integration: SMTC media sessions and Core Audio volume, all COM
//! work confined to one worker thread that initializes MTA once.

use crate::types::{BatteryState, MediaState, PlatformCommand, Shared, VolumeState};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use std::sync::mpsc::Receiver;
use std::sync::Arc;
use std::time::Duration;
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSession,
    GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};
use windows::Storage::Streams::DataReader;
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{eConsole, eRender, IMMDeviceEnumerator, MMDeviceEnumerator};
use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

pub fn spawn(shared: Arc<Shared>, rx: Receiver<PlatformCommand>) {
    std::thread::spawn(move || unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let mut manager: Option<GlobalSystemMediaTransportControlsSessionManager> = None;
        let mut endpoint: Option<IAudioEndpointVolume> = None;
        let mut art_cache: (String, Option<String>, Option<String>) = (String::new(), None, None);
        let mut tick: u64 = 0;

        loop {
            tick += 1;
            if manager.is_none() {
                manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                    .and_then(|op| op.get())
                    .ok();
            }
            if let Some(mgr) = &manager {
                if let Ok(session) = mgr.GetCurrentSession() {
                    let mut state = read_session(&session, &mut art_cache);
                    if !state.active {
                        state = MediaState::default();
                    }
                    *shared.media.lock().unwrap() = state;
                } else {
                    *shared.media.lock().unwrap() = MediaState::default();
                }
            }

            if endpoint.is_none() || tick % 20 == 0 {
                endpoint = audio_endpoint();
            }
            if let Some(ep) = &endpoint {
                if let Ok(v) = read_volume(ep) {
                    *shared.volume.lock().unwrap() = v;
                }
            }

            while let Ok(cmd) = rx.try_recv() {
                match cmd {
                    PlatformCommand::MediaToggle => with_session(&manager, |s| {
                        let _ = s.TryTogglePlayPauseAsync().and_then(|op| op.get());
                    }),
                    PlatformCommand::MediaNext => with_session(&manager, |s| {
                        let _ = s.TrySkipNextAsync().and_then(|op| op.get());
                    }),
                    PlatformCommand::MediaPrevious => with_session(&manager, |s| {
                        let _ = s.TrySkipPreviousAsync().and_then(|op| op.get());
                    }),
                    PlatformCommand::MediaSeek(pos) => with_session(&manager, |s| {
                        let _ = s.TryChangePlaybackPositionAsync((pos * 10_000_000.0) as i64);
                    }),
                    PlatformCommand::SetVolume(level) => {
                        if endpoint.is_none() {
                            endpoint = audio_endpoint();
                        }
                        if let Some(ep) = &endpoint {
                            let _ = ep.SetMasterVolumeLevelScalar((level / 100.0).clamp(0.0, 1.0), std::ptr::null());
                            let _ = ep.SetMute(false, std::ptr::null());
                        }
                    }
                    PlatformCommand::ToggleMute => {
                        if endpoint.is_none() {
                            endpoint = audio_endpoint();
                        }
                        if let Some(ep) = &endpoint {
                            if let Ok(muted) = ep.GetMute() {
                                let _ = ep.SetMute(!muted.as_bool(), std::ptr::null());
                            }
                        }
                    }
                }
            }
            std::thread::sleep(Duration::from_millis(700));
        }
    });
}

unsafe fn with_session(
    manager: &Option<GlobalSystemMediaTransportControlsSessionManager>,
    f: impl FnOnce(&GlobalSystemMediaTransportControlsSession),
) {
    if let Some(mgr) = manager {
        if let Ok(session) = mgr.GetCurrentSession() {
            f(&session);
        }
    }
}

unsafe fn read_session(
    session: &GlobalSystemMediaTransportControlsSession,
    art_cache: &mut (String, Option<String>, Option<String>),
) -> MediaState {
    let mut state = MediaState::default();
    let props = match session.TryGetMediaPropertiesAsync().and_then(|op| op.get()) {
        Ok(p) => p,
        Err(_) => return state,
    };
    let title = props.Title().map(|s| s.to_string()).unwrap_or_default();
    if title.is_empty() {
        return state;
    }
    state.active = true;
    state.title = title;
    state.artist = props.Artist().map(|s| s.to_string()).unwrap_or_default();
    state.album = props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default();

    let mut playing = false;
    let mut rate = 1.0f64;
    if let Ok(info) = session.GetPlaybackInfo() {
        playing = info.PlaybackStatus().map(|s| s == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing).unwrap_or(false);
        if let Ok(r) = info.PlaybackRate() {
            if let Ok(v) = r.Value() {
                rate = v;
            }
        }
    }
    state.playing = playing;
    let mut updated_100ns = 0i64;
    if let Ok(tl) = session.GetTimelineProperties() {
        if let Ok(pos) = tl.Position() {
            state.position = pos.Duration as f64 / 10_000_000.0;
        }
        if let Ok(end) = tl.EndTime() {
            state.duration = end.Duration as f64 / 10_000_000.0;
        }
        if let Ok(u) = tl.LastUpdatedTime() {
            updated_100ns = u.UniversalTime;
        }
    }
    // Some players (notably browsers) only refresh the timeline snapshot, so
    // the position would look frozen between their updates. Advance it from the
    // snapshot's timestamp while playing.
    if playing && updated_100ns > 0 {
        let now_100ns = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos() as i64 / 100)
            .unwrap_or(0)
            + 116_444_736_000_000_000i64;
        let elapsed = ((now_100ns - updated_100ns) as f64 / 10_000_000.0).clamp(0.0, 30.0);
        let advanced = state.position + elapsed * rate.max(0.0);
        state.position = if state.duration > 0.0 { advanced.min(state.duration) } else { advanced };
    }

    let app_id = session.SourceAppUserModelId().map(|s| s.to_string()).unwrap_or_default();
    state.app = friendly_app(&app_id);

    let key = format!("{}|{}|{}", state.title, state.artist, state.album);
    if art_cache.0 != key {
        if cfg!(debug_assertions) {
            eprintln!(
                "[media] app={} title={:?} pos={:.1}s dur={:.1}s rate={:.2} playing={} updated={}",
                state.app, state.title, state.position, state.duration, rate, playing, updated_100ns
            );
        }
        art_cache.0 = key;
        let mut accent = None;
        art_cache.1 = read_thumbnail(&props, &mut accent);
        art_cache.2 = accent;
    }
    state.art = art_cache.1.clone();
    state.accent = art_cache.2.clone();
    state
}

unsafe fn read_thumbnail(
    props: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties,
    accent_out: &mut Option<String>,
) -> Option<String> {
    let thumb = match props.Thumbnail() {
        Ok(t) => t,
        Err(e) => {
            if cfg!(debug_assertions) { eprintln!("[art] no thumbnail: {e}"); }
            return None;
        }
    };
    let stream = match thumb.OpenReadAsync().and_then(|op| op.get()) {
        Ok(s) => s,
        Err(e) => {
            if cfg!(debug_assertions) { eprintln!("[art] open stream failed: {e}"); }
            return None;
        }
    };
    let size = match stream.Size() {
        Ok(s) => s as u32,
        Err(e) => {
            if cfg!(debug_assertions) { eprintln!("[art] size failed: {e}"); }
            return None;
        }
    };
    if size == 0 || size > 12_000_000 {
        if cfg!(debug_assertions) { eprintln!("[art] unusable size {size}"); }
        return None;
    }
    let reader = DataReader::CreateDataReader(&stream).ok()?;
    reader.LoadAsync(size).ok()?.get().ok()?;
    let mut buf = vec![0u8; size as usize];
    reader.ReadBytes(&mut buf).ok()?;
    if cfg!(debug_assertions) { eprintln!("[art] ok {size} bytes, first={:02x?}", &buf[..buf.len().min(8)]); }
    *accent_out = crate::platform::accent_from_image(&buf);
    let mime = if buf.starts_with(&[0x89, b'P', b'N', b'G']) {
        "image/png"
    } else if buf.starts_with(b"GIF8") {
        "image/gif"
    } else if buf.len() > 12 && buf.starts_with(b"RIFF") {
        "image/webp"
    } else {
        "image/jpeg"
    };
    Some(format!("data:{};base64,{}", mime, B64.encode(&buf)))
}

fn friendly_app(app_id: &str) -> String {
    let file = app_id.rsplit(['\\', '/']).next().unwrap_or(app_id);
    let stem = file.trim_end_matches(".exe");
    match stem.to_ascii_lowercase().as_str() {
        "spotify" => "Spotify".into(),
        "chrome" => "Chrome".into(),
        "msedge" => "Edge".into(),
        "firefox" => "Firefox".into(),
        "brave" => "Brave".into(),
        "opera" => "Opera".into(),
        "vlc" => "VLC".into(),
        "music.ui" | "applemusic" => "Apple Music".into(),
        "zunemusic" => "Media Player".into(),
        "discord" => "Discord".into(),
        _ if stem.is_empty() => "Player".into(),
        _ => {
            let mut chars = stem.chars();
            match chars.next() {
                Some(f) => f.to_uppercase().collect::<String>() + chars.as_str(),
                None => "Player".into(),
            }
        }
    }
}

unsafe fn audio_endpoint() -> Option<IAudioEndpointVolume> {
    let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
    let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole).ok()?;
    device.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None).ok()
}

unsafe fn read_volume(ep: &IAudioEndpointVolume) -> windows::core::Result<VolumeState> {
    let v = ep.GetMasterVolumeLevelScalar()?;
    let muted = ep.GetMute().map(|b| b.as_bool()).unwrap_or(false);
    Ok(VolumeState { level: (v * 100.0).round(), muted })
}

pub fn battery() -> Result<BatteryState, String> {
    unsafe {
        let mut st = SYSTEM_POWER_STATUS::default();
        GetSystemPowerStatus(&mut st).map_err(|e| e.to_string())?;
        // 255 means "unknown" (typical on desktops with no battery) and
        // BatteryFlag 128/255 means no system battery.
        let present = st.BatteryFlag != 128 && st.BatteryFlag != 255 && st.BatteryLifePercent != 255;
        let level = if present { st.BatteryLifePercent as f32 } else { 100.0 };
        let charging = present && (st.ACLineStatus == 1 || (st.BatteryFlag & 8) != 0);
        let minutes_left = if present && !charging && st.BatteryLifeTime != u32::MAX && st.BatteryLifeTime > 0 {
            Some(st.BatteryLifeTime / 60)
        } else {
            None
        };
        Ok(BatteryState { present, level, charging, minutes_left })
    }
}
