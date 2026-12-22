# Aura Island

A Dynamic Island for **every OS** – media, notifications, clipboard, a drop shelf, phone transfer, system stats and a set of animated "premium" looks, all living in a slim pill at the top of the screen.

Aura Island is an independent reimplementation inspired by the feature set of the Windows app **Smart Notch** (Electron + React). It is built on **Tauri 2 + Rust + vanilla TypeScript**, so it uses the operating system's own webview instead of shipping a full Chromium: far less RAM and disk, a single native process, and the same UI on Windows, macOS and Linux.

```
npm install
npm run tauri dev      # run on this machine
npm run tauri build    # installers for the current OS
```

A ready-made Windows installer is built to `release/` (and belongs on the GitHub Releases page rather than in git).

> Tauri bundles for the OS you build on, so run the build on each platform to get its installers (`.exe`/NSIS on Windows, `.dmg`/`.app` on macOS, `.deb`/`.rpm`/`.AppImage` on Linux).

![Aura Island](docs/screenshots/home.png)

| Music | Tray | Tools |
| --- | --- | --- |
| ![Music](docs/screenshots/music.png) | ![Tray](docs/screenshots/tray.png) | ![Tools](docs/screenshots/tools.png) |

| Stats | Settings | Closed notch |
| --- | --- | --- |
| ![Stats](docs/screenshots/stats.png) | ![Settings](docs/screenshots/settings.png) | ![Closed](docs/screenshots/closed.png) |

> Works on Windows 10/11, macOS 11+ and Linux (WebKitGTK). Platform integrations degrade gracefully: media via SMTC (Windows), Spotify/Music (macOS), MPRIS (Linux); volume via Core Audio, `osascript`, PipeWire/PulseAudio.

---

## Feature tour

### The island
- Sits flush at the top of the screen, always on top, click-through-free only where it is visible.
- Resting pill shows now playing, an equalizer, battery, clock and weather, with a thin progress line for the current track.
- Hover peeks at media controls; click morphs into the full panel with a spring animation.
- **Micro mode**: shrink the notch to a tiny empty tab when it is in the way – from the panel's shrink button, by right-clicking the resting notch, or with `Ctrl+Alt+M`. Click the tab to bring it back.
- **Quit for real** from the panel's power button (armed on the first click, quits on the second) instead of only closing the panel.
- Scroll over the resting pill to change volume, double-click it to play/pause.
- **Album colours**: the island tints itself with the dominant colour of the playing cover art (decoded natively in Rust, toggleable in Settings).
- **Edge line** mode: rests as a thin line; hovering reveals the pill (Pro in the original).
- **Every monitor**: one island per display (resting pill on secondary displays; Pro in the original).
- Tray icon, global hotkeys (`Ctrl+Alt+N` toggle, `Ctrl+Alt+M` micro – falls back to `Ctrl+Alt+Shift+M` if another app owns it – and `Ctrl+Alt+H` cloak), start-with-system.
- Keyboard: `1`–`6` switch tabs, `Esc` closes, arrow-friendly focus states.
- **Quick extras**: clipboard search and pinning, a persisted Quick Notes scratchpad, quiet mode, battery time remaining, and a built-in update checker against GitHub releases.

### Panel tabs
| Tab | What it does |
| --- | --- |
| **Home** | Greeting, media hero, battery ring, weather, focus timer, agent count, quick actions |
| **Music** | Cover art, full auto-scrolling lyrics sheet, seek, transport controls, volume, effect picker |
| **Tray** | Agent/AI events, download activity, recent clipboard, quiet mode |
| **Tools** | Timer, stopwatch, teleprompter, clipboard history (search + pin), quick notes, drop shelf, phone link, cloak, ring light, screenshot |
| **Stats** | Live CPU graph, memory, storage, battery, network, volume, uptime, device info |
| **More** | Material, effects, accent, behaviour switches, tool toggles, weather city, update check |

### Premium looks (the Pro effect set)
Aurora · Waves · Synthwave · Fireflies · Holographic · Topographic · Night Sky · Ambient · Visualizer · **Midnight Liquid** · **Liquid Titanium** · **Supernova Horizon** · **Cyber Matrix 3D** · **Celestial Orrery** · **Prism Core**

Every effect is a canvas renderer throttled to 30 fps, paused when the panel is hidden, and honours `prefers-reduced-motion`. The effect picker draws a real frame of each effect, so what you preview is exactly what you get. All of the original's paid looks are included – there is no paywall.

### Feature parity
The original gates these behind its Pro tier; Aura Island includes them all for free:

| Smart Notch Pro feature | Aura Island |
| --- | --- |
| Liquid glass material | ✅ Solid / Glass / Liquid materials |
| 6 premium animated backgrounds | ✅ 15 effects incl. the 6 Pro ones |
| Notch on every monitor | ✅ `Every monitor` setting |
| Edge-line hover peek | ✅ `Edge line` + `Edge peek` |
| Clipboard history | ✅ Polled history with one-click re-copy |
| Drop Shelf (+ Phone link) | ✅ Drag & drop shelf, QR file transfer |
| Phone link | ✅ Local Wi-Fi server with QR + token |
| Download progress | ✅ Watches the Downloads folder |
| AI agent usage / alerts | ✅ Local agent bridge API (vendor neutral) |
| Volume Mixer | ✅ Master volume/mute (per-app mixer is Windows-only in the original) |
| Invisibility Cloak | ✅ Blur + `Ctrl+Alt+H` |
| Ring light | ✅ Click-through edge glow window |
| Unlimited teleprompter | ✅ Scroll, speed, mirror |
| Notchy AI assistant | ⚠️ Replaced by the agent bridge (no proprietary assistant) |

---

## Architecture

```
src/                 front-end (vanilla TS, no framework)
  main.ts            state machine, polling, interactions, window layout
  lib/bridge.ts      typed wrapper over Tauri commands + browser demo fallback
  ui/                island views, icons, canvas effects
  styles/            design system, island chrome, views

src-tauri/src/
  lib.rs             commands, tray, hotkeys, setup
  platform/          per-OS media + volume workers (COM / osascript / MPRIS)
  stats.rs           sysinfo poller
  clipboard.rs       clipboard watcher
  shelf.rs           persisted drop shelf
  phone.rs           local HTTP server + QR
  bridge.rs          localhost agent hook API
  downloads.rs       Downloads folder watcher
  overlay.rs         ring light & multi-monitor windows
  services.rs        weather + lyrics
  screenshot.rs      OS-native capture
```

### Why it is lighter than the Electron original
- **No bundled Chromium**: Tauri uses WebView2 / WKWebView / WebKitGTK. The original's Electron executable alone is 224 MB with a 38.6 MB app bundle; Aura Island's entire Windows installer is 1.9 MB.
- The original's native helper is a .NET Core Audio COM bridge; here media and volume are handled natively in Rust (SMTC + Core Audio on Windows, MPRIS/PipeWire on Linux, AppleScript on macOS).
- Front-end ships as **~85 KB JS + 32 KB CSS** (gzip ~33 KB) with no React runtime.
- One Rust process: COM/WinRT work is isolated on a single worker thread, stats refresh every 2 s, effects render at 30 fps and stop when hidden.
- The release profile uses LTO, `opt-level = "s"`, strip and abort-on-panic.

### Agent bridge API
Any tool can push status into the island on `127.0.0.1:8730`:

```bash
curl -X POST http://127.0.0.1:8730/agent \
  -H "Content-Type: application/json" \
  -d '{"agent":"Claude","title":"Build finished","body":"All tests pass","status":"done"}'
```

`status`: `working`, `done`, `approval` or `error`. The island shows it in the Tray tab and raises a notification card.

### Phone Link
Open **Tools → Phone Link → Start**. Scan the QR with a phone on the same Wi-Fi. The page lets you upload files to the shelf, pull parked files back, send text to the computer clipboard, and post agent events. All traffic stays on the LAN; the session URL carries a random token and stops when you press *Stop sharing*.

---

## Privacy
No telemetry. Network is used only for weather (Open-Meteo), lyrics (LRCLIB), optional IP geolocation when no city is set, the update check (GitHub API), and the Phone Link page you start yourself.

## Changelog

### 1.2.1
- Fixed a startup crash when another application already owns one of the island's hotkeys. Shortcut registration is now best-effort and can never stop the app from launching; the micro shortcut falls back to `Ctrl+Alt+Shift+M`.

### 1.2.0
- **Micro mode**: shrink the island to a tiny empty tab from the panel, the notch's right-click menu, or `Ctrl+Alt+M`; click it to restore.
- **Quit**: the panel's power button now stops Aura Island entirely (two-step confirm), instead of only closing the panel.
- **Custom timer**: any duration from 1 to 180 minutes in the Timer tool.

### 1.1.0
- Fixed the island being off-centre: layout is now synchronous and never depends on throttled animation frames, and the panel always fills the window.
- The effect picker now draws a real frame of each effect instead of an approximate CSS swatch.
- Cover art now appears in the closed pill and hero (the data URL was breaking its style attribute).
- Lyrics: search fallback when the exact LRCLIB match fails, paced plain lyrics, and a full auto-scrolling lyrics sheet.
- Progress: timeline extrapolation for players that only publish snapshots, plus an indeterminate line when no duration is available.
- New: clipboard search and pinning, Quick Notes, quiet mode, battery time remaining, device info, and an update checker.

### 1.0.0
- First release: the island, panel with six tabs, 15 effects, media, lyrics, drop shelf, phone link, agent bridge, ring light, cloak, teleprompter, stats and a Windows installer.

## License
MIT. Not affiliated with Smart Notch or its author.
