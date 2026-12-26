import type {
  AgentEvent, ChatMessage, ClipboardItem, Config, DownloadItem, LyricsState, MediaState,
  PhoneStatus, ShelfItem, SystemState, UpdateInfo, WeatherState,
} from '../lib/types';
import { clock, gradientFor } from '../lib/util';

export type TabId = 'home' | 'music' | 'tray' | 'tools' | 'stats' | 'settings';

export interface TimerState {
  total: number;
  remaining: number;
  running: boolean;
}

export interface AppState {
  config: Config;
  media: MediaState;
  system: SystemState;
  weather: WeatherState | null;
  lyrics: LyricsState | null;
  clipboard: ClipboardItem[];
  shelf: ShelfItem[];
  downloads: DownloadItem[];
  agents: AgentEvent[];
  notifications: AgentEvent[];
  phone: PhoneStatus;
  tab: TabId;
  tool: string | null;
  open: boolean;
  peek: boolean;
  cloaked: boolean;
  timer: TimerState;
  stopwatch: { elapsed: number; running: boolean };
  teleprompter: { running: boolean; speed: number; mirror: boolean; text: string; scroll: number };
  lyricIndex: number;
  shot: string;
  toast: { text: string; icon: string; until: number } | null;
  update: UpdateInfo | null;
  notes: string;
  micro: boolean;
  quitArmed: boolean;
  clipQuery: string;
  timerCustom: string;
  aiMessages: ChatMessage[];
  aiDraft: string;
  aiLoading: boolean;
  aiError: string;
}

export function greeting(d = new Date()): string {
  const h = d.getHours();
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function dateLine(d = new Date()): string {
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

export function artStyle(m: MediaState): string {
  // Single quotes: the data URL is injected into a double-quoted style attribute.
  if (m.art) return `background-image:url('${m.art}')`;
  return `background-image:${gradientFor(`${m.title} ${m.artist}`)}`;
}

export function nowClock(): string {
  return clock();
}

export function weatherIcon(code: number): 'sun' | 'cloud' | 'moon' {
  if (code === 0 || code === 1) return 'sun';
  return 'cloud';
}

/** The accent actually in use: cover art wins when the setting allows it. */
export function effectiveAccent(s: AppState): string {
  return s.config.matchArtColor && s.media.active && s.media.accent ? s.media.accent : s.config.accent;
}

export function timerText(t: TimerState): string {
  const s = Math.max(0, Math.ceil(t.remaining));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function workingAgents(s: AppState): number {
  return s.agents.filter(a => a.status === 'working').length;
}

export function activeDownloads(s: AppState): number {
  return s.downloads.filter(d => d.active).length;
}

export function currentLyric(s: AppState): { current: string; next: string } {
  const lines = s.lyrics?.lines || [];
  if (!lines.length) return { current: '', next: '' };
  let idx = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= s.media.position) idx = i;
  }
  return { current: lines[idx]?.text || '', next: lines[idx + 1]?.text || '' };
}

/** Index of the lyric line playing at the current position. */
export function activeLyricIndex(s: AppState): number {
  const lines = s.lyrics?.lines || [];
  let idx = 0;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= s.media.position) idx = i;
  }
  return idx;
}

export function teleprompterHint(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const mins = Math.max(1, Math.round(words / 150));
  return `${words} words · ${mins} min at 150 wpm`;
}
