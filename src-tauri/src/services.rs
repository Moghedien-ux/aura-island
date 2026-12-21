//! Weather (Open-Meteo, no API key) and synced lyrics (LRCLIB).

use crate::types::{LyricLine, LyricsState, WeatherState};
use std::time::Duration;

fn enc(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => out.push(b as char),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

fn http(url: &str) -> Result<String, String> {
    let resp = ureq::get(url)
        .set("User-Agent", "AuraIsland/1.0 (desktop)")
        .timeout(Duration::from_secs(8))
        .call()
        .map_err(|e| e.to_string())?;
    resp.into_string().map_err(|e| e.to_string())
}

fn label(code: u32) -> &'static str {
    match code {
        0 => "Clear sky",
        1 => "Mostly clear",
        2 => "Partly cloudy",
        3 => "Overcast",
        45 | 48 => "Fog",
        51..=57 => "Drizzle",
        61..=67 => "Rain",
        71..=77 => "Snow",
        80..=82 => "Showers",
        85 | 86 => "Snow showers",
        95 => "Thunderstorm",
        96 | 99 => "Thunderstorm",
        _ => "Weather",
    }
}

/// Resolves the city (or the network location when empty) then fetches the
/// current conditions. Runs on a blocking thread from the command handler.
pub fn weather(city: &str) -> Result<WeatherState, String> {
    let (lat, lon, name) = if city.trim().is_empty() {
        let raw = http("http://ip-api.com/json/?fields=status,city,lat,lon")?;
        let v: serde_json::Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
        if v["status"].as_str() != Some("success") {
            return Err("location unavailable".into());
        }
        (
            v["lat"].as_f64().unwrap_or(0.0),
            v["lon"].as_f64().unwrap_or(0.0),
            v["city"].as_str().unwrap_or("Local").to_string(),
        )
    } else {
        let raw = http(&format!(
            "https://geocoding-api.open-meteo.com/v1/search?name={}&count=1&language=en&format=json",
            enc(city)
        ))?;
        let v: serde_json::Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
        let first = &v["results"][0];
        (
            first["latitude"].as_f64().ok_or("city not found")?,
            first["longitude"].as_f64().ok_or("city not found")?,
            first["name"].as_str().unwrap_or(city).to_string(),
        )
    };

    let raw = http(&format!(
        "https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1"
    ))?;
    let v: serde_json::Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    let code = v["current"]["weather_code"].as_u64().unwrap_or(0) as u32;
    Ok(WeatherState {
        temperature: v["current"]["temperature_2m"].as_f64().unwrap_or(0.0),
        code,
        label: label(code).to_string(),
        city: name,
        high: v["daily"]["temperature_2m_max"][0].as_f64().unwrap_or(0.0),
        low: v["daily"]["temperature_2m_min"][0].as_f64().unwrap_or(0.0),
    })
}

pub fn lyrics(title: &str, artist: &str, album: &str, duration: f64) -> Result<LyricsState, String> {
    if title.trim().is_empty() {
        return Err("no track".into());
    }
    let mut chosen: Option<serde_json::Value> = None;

    // 1) Exact lookup first – cheapest and most accurate when it hits.
    let mut url = format!(
        "https://lrclib.net/api/get?track_name={}&artist_name={}",
        enc(title),
        enc(artist)
    );
    if !album.is_empty() {
        url.push_str(&format!("&album_name={}", enc(album)));
    }
    if duration > 1.0 {
        url.push_str(&format!("&duration={}", duration.round() as i64));
    }
    if let Ok(raw) = http(&url) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            chosen = Some(v);
        }
    }

    // 2) Search fallback – many players report slightly different titles or
    // durations, and /get is strict about both.
    if chosen.is_none() {
        let search = format!(
            "https://lrclib.net/api/search?track_name={}&artist_name={}",
            enc(title),
            enc(artist)
        );
        if let Ok(raw) = http(&search) {
            if let Ok(serde_json::Value::Array(items)) = serde_json::from_str::<serde_json::Value>(&raw) {
                chosen = items
                    .into_iter()
                    .filter(|i| {
                        i["syncedLyrics"].as_str().map(|s| !s.is_empty()).unwrap_or(false)
                            || i["plainLyrics"].as_str().map(|s| !s.is_empty()).unwrap_or(false)
                    })
                    .min_by(|a, b| {
                        let da = (a["duration"].as_f64().unwrap_or(0.0) - duration).abs();
                        let db = (b["duration"].as_f64().unwrap_or(0.0) - duration).abs();
                        let sa = a["syncedLyrics"].as_str().map(|s| !s.is_empty()).unwrap_or(false);
                        let sb = b["syncedLyrics"].as_str().map(|s| !s.is_empty()).unwrap_or(false);
                        sb.cmp(&sa).then(da.partial_cmp(&db).unwrap_or(std::cmp::Ordering::Equal))
                    });
            }
        }
    }

    let Some(v) = chosen else { return Err("no lyrics found".into()) };
    let synced = v["syncedLyrics"].as_str().unwrap_or("").to_string();
    let plain = v["plainLyrics"].as_str().unwrap_or("").to_string();

    let mut lines = Vec::new();
    if !synced.is_empty() {
        for line in synced.lines() {
            let Some(rest) = line.trim_start().strip_prefix('[') else { continue };
            let Some((ts, text)) = rest.split_once(']') else { continue };
            let mut parts = ts.split(':');
            let m: f64 = parts.next().unwrap_or("0").trim().parse().unwrap_or(0.0);
            let sec: f64 = parts.next().unwrap_or("0").trim().parse().unwrap_or(0.0);
            lines.push(LyricLine { time: m * 60.0 + sec, text: text.trim().to_string() });
        }
    } else if !plain.is_empty() {
        // Give unsynced lyrics a steady pace so they can still follow along.
        for (i, line) in plain.lines().filter(|l| !l.trim().is_empty()).enumerate() {
            lines.push(LyricLine { time: i as f64 * 5.0, text: line.trim().to_string() });
        }
    }
    Ok(LyricsState { synced: !synced.is_empty(), lines, plain })
}
