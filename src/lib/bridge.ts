// The only module that talks to the Rust backend. In a plain browser it
// falls back to a demo dataset so the UI can be developed and previewed
// without the desktop shell.
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';import type {
  AgentEvent, AiProvider, ChatMessage, ClipboardItem, Config, DownloadItem, LyricsState, MediaState,
  PhoneStatus, ShelfItem, SystemState, UpdateInfo, WeatherState,
} from './types';
import { DEFAULT_CONFIG } from './types';

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

// ---------------------------------------------------------------- demo state
const demo: {
  media: MediaState;
  system: SystemState;
  weather: WeatherState;
  clipboard: ClipboardItem[];
  shelf: ShelfItem[];
  agents: AgentEvent[];
  phone: PhoneStatus;
  downloads: DownloadItem[];
} = {
  media: {
    active: true,
    title: 'Midnight City',
    artist: 'M83',
    album: "Hurry Up, We're Dreaming",
    app: 'Demo Player',
    playing: true,
    position: 84,
    duration: 244,
    art: null,
    accent: null,
  },
  system: {
    cpu: 18,
    memoryUsed: 9.4 * 1024 ** 3,
    memoryTotal: 32 * 1024 ** 3,
    diskUsed: 412 * 1024 ** 3,
    diskTotal: 1024 * 1024 ** 3,
    uptime: 8 * 3600,
    battery: { present: true, level: 82, charging: false, minutesLeft: 194 },
    volume: { level: 46, muted: false },
    netDown: 1.4 * 1024 ** 2,
    netUp: 220 * 1024,
    host: 'aura-demo',
    os: 'Windows 11',
  },
  weather: { temperature: 21, code: 1, label: 'Mostly clear', city: 'Local', high: 24, low: 14 },
  clipboard: [
    { id: 3, text: 'https://github.com/tauri-apps/tauri', kind: 'link', at: Date.now() - 120000, pinned: false },
    { id: 2, text: '#ff8a3d', kind: 'color', at: Date.now() - 400000, pinned: false },
    { id: 1, text: 'cargo tauri build --bundles nsis', kind: 'code', at: Date.now() - 900000, pinned: false },
  ],
  shelf: [
    { id: 1, name: 'design-spec.pdf', path: 'C:/Users/demo/Downloads/design-spec.pdf', size: 2.4 * 1024 ** 2, at: Date.now() - 300000 },
    { id: 2, name: 'logo.png', path: 'C:/Users/demo/Desktop/logo.png', size: 84 * 1024, at: Date.now() - 600000 },
  ],
  agents: [
    { id: 1, agent: 'Claude', title: 'Refactor auth module', body: 'Finished: 3 files changed, tests passing', status: 'done', at: Date.now() - 180000 },
    { id: 2, agent: 'Codex', title: 'Build the island UI', body: 'Working on panel animations…', status: 'working', at: Date.now() - 40000 },
  ],
  phone: { running: false, url: '', qr: null, port: 0 },
  downloads: [
    { name: 'electron-v40.zip', path: 'C:/Users/demo/Downloads/electron-v40.zip', size: 96 * 1024 ** 2, active: true },
  ],
};

if (isTauri) {
  // no demo ticking needed against a real backend
} else {
  setInterval(() => {
    if (demo.media.playing) {
      demo.media.position = (demo.media.position + 1) % Math.max(1, demo.media.duration);
    }
    demo.system.cpu = 14 + Math.round(Math.random() * 22);
    demo.system.memoryUsed = (9.2 + Math.random() * 0.5) * 1024 ** 3;
  }, 1000);
}

// ---------------------------------------------------------------- config
export async function loadConfig(): Promise<Config> {
  if (isTauri) {
    try {
      const raw = await invoke<string | null>('read_config');
      if (raw) return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
    } catch (e) {
      console.warn('read_config failed', e);
    }
    return { ...DEFAULT_CONFIG };
  }
  try {
    return { ...DEFAULT_CONFIG, ...JSON.parse(localStorage.getItem('aura.config') || '{}') };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

export async function saveConfig(config: Config): Promise<void> {
  if (isTauri) {
    await invoke('write_config', { config: JSON.stringify(config) }).catch(e => console.warn('write_config', e));
    return;
  }
  localStorage.setItem('aura.config', JSON.stringify(config));
}

// ---------------------------------------------------------------- system
export async function getSystem(): Promise<SystemState> {
  if (isTauri) return invoke<SystemState>('get_system');
  return structuredClone(demo.system);
}

export async function getMedia(): Promise<MediaState> {
  if (isTauri) return invoke<MediaState>('get_media');
  return structuredClone(demo.media);
}

export async function mediaAction(action: 'toggle' | 'next' | 'previous' | 'seek', value?: number): Promise<void> {
  if (isTauri) {
    await invoke('media_action', { action, value: value ?? null });
    return;
  }
  if (action === 'toggle') demo.media.playing = !demo.media.playing;
  if (action === 'next') { demo.media.title = 'Outro'; demo.media.position = 0; }
  if (action === 'previous') { demo.media.title = 'Intro'; demo.media.position = 0; }
  if (action === 'seek' && value != null) demo.media.position = value;
}

export async function setVolume(level: number): Promise<void> {
  if (isTauri) { await invoke('set_volume', { level }); return; }
  demo.system.volume = { level: Math.round(level), muted: false };
}

export async function toggleMute(): Promise<void> {
  if (isTauri) { await invoke('toggle_mute'); return; }
  demo.system.volume.muted = !demo.system.volume.muted;
}

export async function getWeather(city: string): Promise<WeatherState> {
  if (isTauri) return invoke<WeatherState>('get_weather', { city });
  return structuredClone(demo.weather);
}

export async function getLyrics(title: string, artist: string, album: string, duration: number): Promise<LyricsState> {
  if (isTauri) return invoke<LyricsState>('get_lyrics', { title, artist, album, duration });
  return {
    synced: false,
    plain: '',
    lines: [
      { time: 0, text: 'Waiting for the lyrics service…' },
      { time: 8, text: 'In the desktop app this fills with the real song lyrics.' },
    ],
  };
}

// ---------------------------------------------------------------- clipboard
export async function listClipboard(): Promise<ClipboardItem[]> {
  if (isTauri) return invoke<ClipboardItem[]>('clipboard_list');
  return [...demo.clipboard];
}

export async function copyClipboard(id: number): Promise<void> {
  if (isTauri) { await invoke('clipboard_copy', { id }); return; }
  const item = demo.clipboard.find(c => c.id === id);
  if (item) await navigator.clipboard?.writeText(item.text).catch(() => undefined);
}

export async function removeClipboard(id: number): Promise<void> {
  if (isTauri) { await invoke('clipboard_delete', { id }); return; }
  demo.clipboard = demo.clipboard.filter(c => c.id !== id);
}

export async function clearClipboard(): Promise<void> {
  if (isTauri) { await invoke('clipboard_clear'); return; }
  demo.clipboard = [];
}

// ---------------------------------------------------------------- shelf
export async function listShelf(): Promise<ShelfItem[]> {
  if (isTauri) return invoke<ShelfItem[]>('shelf_list');
  return [...demo.shelf];
}

export async function addShelf(paths: string[]): Promise<void> {
  if (isTauri) { await invoke('shelf_add', { paths }); return; }
  for (const p of paths) {
    demo.shelf.push({ id: Date.now() + Math.random(), name: p.split(/[\\/]/).pop() || p, path: p, size: 0, at: Date.now() });
  }
}

export async function openShelf(id: number): Promise<void> {
  if (isTauri) { await invoke('shelf_open', { id }); return; }
}

export async function removeShelf(id: number): Promise<void> {
  if (isTauri) { await invoke('shelf_remove', { id }); return; }
  demo.shelf = demo.shelf.filter(s => s.id !== id);
}

// ---------------------------------------------------------------- phone link
export async function phoneStart(): Promise<PhoneStatus> {
  if (isTauri) return invoke<PhoneStatus>('phone_start');
  return { running: true, url: 'http://192.168.1.42:8737', qr: null, port: 8737 };
}

export async function phoneStop(): Promise<void> {
  if (isTauri) { await invoke('phone_stop'); return; }
}

export async function phoneStatus(): Promise<PhoneStatus> {
  if (isTauri) return invoke<PhoneStatus>('phone_status');
  return { running: false, url: '', qr: null, port: 0 };
}

// ---------------------------------------------------------------- downloads / agents
export async function listDownloads(): Promise<DownloadItem[]> {
  if (isTauri) return invoke<DownloadItem[]>('downloads_list');
  return [...demo.downloads];
}

export async function listAgentEvents(): Promise<AgentEvent[]> {
  if (isTauri) return invoke<AgentEvent[]>('agent_events');
  return [...demo.agents];
}

export async function dismissAgent(id: number): Promise<void> {
  if (isTauri) { await invoke('agent_dismiss', { id }); return; }
  demo.agents = demo.agents.filter(a => a.id !== id);
}

// ---------------------------------------------------------------- windows / os
export async function resizeIsland(width: number, height: number): Promise<void> {
  if (!isTauri) return;
  await invoke('set_island_size', { width, height }).catch(() => undefined);
}

export async function setRingLight(on: boolean): Promise<void> {
  if (isTauri) await invoke('set_ring_light', { on });
}

export async function takeScreenshot(): Promise<string> {
  if (isTauri) return invoke<string>('screenshot');
  return 'Screenshots need the desktop app.';
}

export async function setAutostart(on: boolean): Promise<void> {
  if (!isTauri) return;
  try {
    const mod = await import('@tauri-apps/plugin-autostart');
    if (on) await mod.enable();
    else await mod.disable();
  } catch (e) {
    console.warn('autostart', e);
  }
}

export async function applyAlwaysOnTop(on: boolean): Promise<void> {
  if (!isTauri) return;
  await getCurrentWindow().setAlwaysOnTop(on).catch(() => undefined);
}

export async function openPath(path: string): Promise<void> {
  if (!isTauri) return;
  try {
    const mod = await import('@tauri-apps/plugin-opener');
    await mod.openPath(path);
  } catch (e) {
    console.warn('openPath', e);
  }
}

// ---------------------------------------------------------------- notes
export async function notesRead(): Promise<string> {
  if (isTauri) return invoke<string>('notes_read');
  return localStorage.getItem('aura.notes') || '';
}

export async function notesWrite(text: string): Promise<void> {
  if (isTauri) { await invoke('notes_write', { text }); return; }
  localStorage.setItem('aura.notes', text);
}

// ---------------------------------------------------------------- ai chat
export interface AiChatRequest {
  provider: AiProvider;
  model: string;
  apiKey: string;
  customUrl: string;
  messages: Pick<ChatMessage, 'role' | 'content'>[];
}

export async function aiChat(req: AiChatRequest): Promise<string> {
  if (isTauri) return invoke<string>('ai_chat', { req });
  // Demo fallback: a small local echo so the UI can be previewed.
  const last = req.messages[req.messages.length - 1]?.content || '';
  await new Promise(r => setTimeout(r, 500));
  return `Demo mode (no desktop backend).\n\nYou said: "${last.slice(0, 200)}"\n\nIn the desktop app this sends your message to ${req.provider}${req.model ? ` (${req.model})` : ''} using the API key you saved in Settings.`;
}

// ---------------------------------------------------------------- updates
export async function checkUpdate(): Promise<UpdateInfo> {
  if (isTauri) return invoke<UpdateInfo>('check_update');
  return { current: __APP_VERSION__, latest: __APP_VERSION__, url: 'https://github.com/Moghedien-ux/aura-island', available: false };
}

export async function openUrl(url: string): Promise<void> {
  if (!isTauri) { window.open(url, '_blank'); return; }
  try {
    const mod = await import('@tauri-apps/plugin-opener');
    await mod.openUrl(url);
  } catch (e) {
    console.warn('openUrl', e);
  }
}

export async function quitApp(): Promise<void> {
  if (isTauri) { await invoke('quit_app'); return; }
  console.info('[demo] quit requested');
}

export async function pinClipboard(id: number): Promise<void> {
  if (isTauri) { await invoke('clipboard_pin', { id }); return; }
  const item = demo.clipboard.find(c => c.id === id);
  if (item) item.pinned = !item.pinned;
}

// ---------------------------------------------------------------- events
export async function onBackendEvent(name: string, handler: (payload: unknown) => void): Promise<UnlistenFn | null> {
  if (!isTauri) return null;
  return listen(name, e => handler(e.payload));
}
