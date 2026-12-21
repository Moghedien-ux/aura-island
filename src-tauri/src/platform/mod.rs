use crate::types::{BatteryState, PlatformCommand, Shared};
use std::sync::mpsc::Receiver;
use std::sync::Arc;

#[cfg(windows)]
mod windows;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "linux")]
mod linux;

/// Starts the single platform worker that owns media and volume integration.
pub fn spawn(shared: Arc<Shared>, rx: Receiver<PlatformCommand>) {
    #[cfg(windows)]
    windows::spawn(shared, rx);
    #[cfg(target_os = "macos")]
    macos::spawn(shared, rx);
    #[cfg(target_os = "linux")]
    linux::spawn(shared, rx);
}

/// Picks a representative, vivid colour from cover art so the island can tint
/// itself with the album. Saturating pixels dominate; dark covers are lifted
/// so the accent stays readable on the black notch.
pub fn accent_from_image(bytes: &[u8]) -> Option<String> {
    let img = image::load_from_memory(bytes).ok()?;
    let small = img.resize(32, 32, image::imageops::FilterType::Triangle).to_rgb8();
    let (mut wr, mut wg, mut wb, mut wsum) = (0f32, 0f32, 0f32, 0f32);
    for p in small.pixels() {
        let (r, g, b) = (p[0] as f32 / 255.0, p[1] as f32 / 255.0, p[2] as f32 / 255.0);
        let max = r.max(g).max(b);
        let min = r.min(g).min(b);
        let sat = if max > 0.0 { (max - min) / max } else { 0.0 };
        let w = 0.05 + sat * sat * (0.3 + max * 0.7);
        wr += r * w;
        wg += g * w;
        wb += b * w;
        wsum += w;
    }
    if wsum <= 0.0 {
        return None;
    }
    let (mut r, mut g, mut b) = ((wr / wsum) * 255.0, (wg / wsum) * 255.0, (wb / wsum) * 255.0);
    let luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if luma < 120.0 {
        let k = (120.0 / luma.max(1.0)).min(3.2);
        r = (r * k).min(255.0);
        g = (g * k).min(255.0);
        b = (b * k).min(255.0);
    }
    Some(format!("#{:02x}{:02x}{:02x}", r as u8, g as u8, b as u8))
}

pub fn battery() -> Result<BatteryState, String> {    #[cfg(windows)]
    {
        return windows::battery();
    }
    #[cfg(target_os = "macos")]
    {
        return macos::battery();
    }
    #[cfg(target_os = "linux")]
    {
        return linux::battery();
    }
    #[allow(unreachable_code)]
    Err("unsupported platform".into())
}
