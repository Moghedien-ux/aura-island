// Shared types mirrored by the Rust side.

export interface MediaState {
  active: boolean;
  title: string;
  artist: string;
  album: string;
  app: string;
  playing: boolean;
  position: number;
  duration: number;
  art: string | null; // data: URL when the platform exposes cover art
  accent: string | null; // dominant cover colour, computed natively
}

export interface BatteryState {
  present: boolean;
  level: number;
  charging: boolean;
  minutesLeft: number | null;
}

export interface VolumeState {
  level: number; // 0..100
  muted: boolean;
}

export interface SystemState {
  cpu: number;
  memoryUsed: number;
  memoryTotal: number;
  diskUsed: number;
  diskTotal: number;
  uptime: number;
  battery: BatteryState;
  volume: VolumeState;
  netDown: number;
  netUp: number;
  host: string;
  os: string;
}

export interface UpdateInfo {
  current: string;
  latest: string;
  url: string;
  available: boolean;
}

export interface WeatherState {
  temperature: number;
  code: number;
  label: string;
  city: string;
  high: number;
  low: number;
}

export interface LyricLine {
  time: number;
  text: string;
}

export interface LyricsState {
  synced: boolean;
  lines: LyricLine[];
  plain: string;
}

export interface ClipboardItem {
  id: number;
  text: string;
  kind: 'text' | 'link' | 'color' | 'code';
  at: number;
  pinned: boolean;
}

export interface ShelfItem {
  id: number;
  name: string;
  path: string;
  size: number;
  at: number;
}

export interface DownloadItem {
  name: string;
  path: string;
  size: number;
  active: boolean;
}

export interface AgentEvent {
  id: number;
  agent: string;
  title: string;
  body: string;
  status: 'working' | 'done' | 'approval' | 'error';
  at: number;
}

export interface PhoneStatus {
  running: boolean;
  url: string;
  qr: string | null;
  port: number;
}

export type GlassMode = 'solid' | 'glass' | 'liquid';

export type AiProvider = 'openai' | 'anthropic' | 'gemini' | 'openrouter' | 'custom';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  at: number;
}

export interface Config {
  accent: string;
  glass: GlassMode;
  effect: string;
  matchArtColor: boolean;
  hoverOpen: boolean;
  edgeLine: boolean;
  edgePeek: boolean;
  multiMonitor: boolean;
  alwaysOnTop: boolean;
  autostart: boolean;
  clipboard: boolean;
  shelf: boolean;
  phoneLink: boolean;
  downloads: boolean;
  agentNotifications: boolean;
  ringLight: boolean;
  aiChat: boolean;
  aiProvider: AiProvider;
  aiModel: string;
  aiKeys: Partial<Record<AiProvider, string>>;
  aiCustomUrl: string;
  showWeather: boolean;
  weatherCity: string;
  showBattery: boolean;
  showClock: boolean;
  showMedia: boolean;
  quiet: boolean;
}

export const DEFAULT_CONFIG: Config = {
  accent: '#ff8a3d',
  glass: 'glass',
  effect: 'aurora',
  matchArtColor: true,
  hoverOpen: true,
  edgeLine: false,
  edgePeek: true,
  multiMonitor: false,
  alwaysOnTop: true,
  autostart: false,
  clipboard: true,
  shelf: true,
  phoneLink: true,
  downloads: true,
  agentNotifications: true,
  ringLight: false,
  aiChat: false,
  aiProvider: 'openai',
  aiModel: '',
  aiKeys: {},
  aiCustomUrl: '',
  showWeather: true,
  weatherCity: '',
  showBattery: true,
  showClock: true,
  showMedia: true,
  quiet: false,
};
