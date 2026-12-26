import './styles/island.css';
import './styles/views.css';
import {
  addShelf, aiChat, applyAlwaysOnTop, checkUpdate, clearClipboard, copyClipboard, dismissAgent, getLyrics, getMedia,
  getSystem, getWeather, isTauri, listAgentEvents, listClipboard, listDownloads, listShelf,
  loadConfig, mediaAction, notesRead, notesWrite, onBackendEvent, openPath, openUrl, openShelf,
  phoneStart, phoneStatus, phoneStop, pinClipboard, quitApp,
  removeClipboard, removeShelf, resizeIsland, saveConfig, setAutostart, setRingLight, setVolume,
  takeScreenshot, toggleMute,
} from './lib/bridge';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { DEFAULT_CONFIG, type Config, type MediaState, type SystemState } from './lib/types';
import { renderClosed as closedHtml } from './ui/closed';
import { TABS, renderPanel } from './ui/panel';
import { mountEffect, paintEffectPreview, type EffectHandle } from './ui/effects';
import { icon } from './ui/icons';
import type { AppState } from './ui/state';
import { activeLyricIndex, effectiveAccent, teleprompterHint } from './ui/state';
import { duration } from './lib/util';

const islandEl = document.getElementById('island') as HTMLElement;
const closedEl = document.getElementById('closed-view') as HTMLElement;
const panelEl = document.getElementById('panel-view') as HTMLElement;
// Extra islands on secondary monitors render the resting pill only.
const isSecondary = isTauri && getCurrentWindow().label !== 'main';

const EMPTY_MEDIA: MediaState = {
  active: false, title: '', artist: '', album: '', app: '', playing: false,
  position: 0, duration: 0, art: null, accent: null,
};
const EMPTY_SYSTEM: SystemState = {
  cpu: 0, memoryUsed: 0, memoryTotal: 0, diskUsed: 0, diskTotal: 0, uptime: 0,
  battery: { present: false, level: 100, charging: false, minutesLeft: null },
  volume: { level: 50, muted: false }, netDown: 0, netUp: 0, host: '', os: '',
};

const state: AppState = {
  config: { ...DEFAULT_CONFIG },
  media: { ...EMPTY_MEDIA },
  system: { ...EMPTY_SYSTEM },
  weather: null,
  lyrics: null,
  clipboard: [],
  shelf: [],
  downloads: [],
  agents: [],
  notifications: [],
  phone: { running: false, url: '', qr: null, port: 0 },
  tab: 'home',
  tool: null,
  open: false,
  peek: false,
  cloaked: false,
  timer: { total: 25 * 60, remaining: 25 * 60, running: false },
  stopwatch: { elapsed: 0, running: false },
  teleprompter: { running: false, speed: 60, mirror: false, text: '', scroll: 0 },
  lyricIndex: 0,
  shot: '',
  toast: null,
  update: null,
  notes: '',
  micro: false,
  quitArmed: false,
  clipQuery: '',
  timerCustom: '',
  aiMessages: [],
  aiDraft: '',
  aiLoading: false,
  aiError: '',
};

// ============================================================ rendering
let effectHandle: EffectHandle | null = null;
let closedKey = '';
let panelKey = '';
let renderedTab = '';
let renderedTool: string | null = null;

function renderClosed(force = false): void {
  const s = state;
  const key = JSON.stringify([
    s.media.title, s.media.artist, s.media.playing, s.media.art, s.peek,
    s.system.battery.level, s.system.battery.charging, s.system.battery.present,
    s.weather?.temperature, s.weather?.code,
    s.config.showBattery, s.config.showClock, s.config.showMedia, s.config.showWeather,
    new Date().toTimeString().slice(0, 5), s.cloaked, s.toast?.text, s.toast?.until, s.micro,
  ]);
  if (!force && key === closedKey) return;
  closedKey = key;
  closedEl.innerHTML = closedHtml(s);
  // The pill's natural width changes with media, weather and battery, so the
  // window must follow it – otherwise the background clips the content.
  if (!state.open) applyLayout();
}

function lyricsSignature(): string {
  const l = state.lyrics;
  if (!l) return 'none';
  const first = l.lines[0]?.text || '';
  const last = l.lines[l.lines.length - 1]?.text || '';
  return `${l.lines.length}|${first}|${last}|${l.plain.length}`;
}

function panelSignature(): string {
  const s = state;
  return JSON.stringify([
    s.tab, s.tool, s.config, s.media.title, s.media.artist, s.media.playing, s.media.art,
    s.media.accent, s.media.duration, s.clipboard.map(c => `${c.id}:${c.pinned ? 1 : 0}`),
    s.shelf.map(f => f.id), s.downloads.map(d => `${d.name}:${d.size}:${d.active ? 1 : 0}`),
    s.agents.map(a => `${a.id}:${a.status}`), s.notifications.map(n => n.id),
    s.phone.running, s.phone.qr, s.phone.url, lyricsSignature(),
    s.weather?.temperature, s.weather?.code, s.weather?.label, s.weather?.city,
    s.cloaked, s.timer.total, s.stopwatch.running, s.teleprompter.running,
    s.teleprompter.mirror, s.shot, s.update?.available, s.update?.latest,
    s.aiMessages.length, s.aiMessages[s.aiMessages.length - 1]?.content?.slice(-40), s.aiLoading, s.aiError,
  ]);
}

interface FocusSnapshot {
  action: string;
  arg: string;
  value: string;
  start: number | null;
  end: number | null;
  scroll: number;
  isText: boolean;
}

/** Remembers the focused input so an innerHTML re-render never eats typing. */
function captureFocus(): FocusSnapshot | null {
  const el = document.activeElement as HTMLInputElement | HTMLTextAreaElement | null;
  if (!el || !panelEl.contains(el)) return null;
  if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return null;
  let start: number | null = null;
  let end: number | null = null;
  try {
    start = el.selectionStart;
    end = el.selectionEnd;
  } catch { /* number/range inputs have no text selection */ }
  return {
    action: el.dataset.action || '',
    arg: el.dataset.arg || '',
    value: el.value,
    start,
    end,
    scroll: el.scrollTop,
    isText: el.type !== 'range' && el.type !== 'checkbox' && el.type !== 'number',
  };
}

function restoreFocus(snap: FocusSnapshot | null): void {
  if (!snap?.action) return;
  const all = Array.from(panelEl.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(`[data-action="${snap.action}"]`));
  const el = all.find(e => (e.dataset.arg || '') === snap.arg) || all[0];
  if (!el) return;
  el.focus({ preventScroll: true });
  if (snap.isText && el.type !== 'range' && el.value !== snap.value) el.value = snap.value;
  if (snap.start != null) {
    try { el.setSelectionRange(snap.start, snap.end ?? snap.start); } catch { /* unsupported input type */ }
  }
  if (el.tagName === 'TEXTAREA' || el.id === 'tp-scroll') el.scrollTop = snap.scroll;
}

function renderPanelView(force = false): void {
  if (!state.open) return;
  const key = panelSignature();
  if (!force && key === panelKey) return;
  panelKey = key;

  const focus = captureFocus();
  const sameView = renderedTab === state.tab && renderedTool === state.tool;
  const prevScroll = sameView ? (panelEl.querySelector<HTMLElement>('.view')?.scrollTop ?? 0) : 0;

  // Entry animations only play when the view really changes; live data refreshes
  // re-render in place without replaying the stagger.
  panelEl.classList.toggle('fresh', !sameView);
  panelEl.innerHTML = renderPanel(state);
  renderedTab = state.tab;
  renderedTool = state.tool;

  const view = panelEl.querySelector<HTMLElement>('.view');
  if (view && sameView) view.scrollTop = prevScroll;

  if (state.tab === 'tools' && state.tool === 'teleprompter') {
    const tp = document.getElementById('tp-scroll') as HTMLElement | null;
    if (tp) {
      if (focus?.action === 'tp-text') {
        state.teleprompter.scroll = focus.scroll;
        tp.scrollTop = focus.scroll;
      } else {
        tp.scrollTop = state.teleprompter.scroll;
      }
    }
  }
  if (state.tab === 'tools' && state.tool === 'clipboard') applyClipFilter(state.clipQuery);
  if (state.tab === 'tools' && state.tool === 'ai') {
    const log = document.getElementById('ai-log');
    if (log) log.scrollTop = log.scrollHeight;
  }
  // The sheet is rebuilt from scratch, so mark and scroll to the current line.
  state.lyricIndex = -1;
  syncLyricsSheet(false);
  restoreFocus(focus);
  mountPanelEffect();
  paintPreviews();
  redrawSparks();
}

function paintPreviews(): void {
  requestAnimationFrame(() => {
    document.querySelectorAll<HTMLCanvasElement>('[data-fx-preview]').forEach(c => {
      paintEffectPreview(c, c.dataset.fxPreview || 'off', effectiveAccent(state));
    });
  });
}

function mountPanelEffect(): void {
  effectHandle?.destroy();
  effectHandle = null;
  const canvas = document.getElementById('effect-canvas') as HTMLCanvasElement | null;
  if (canvas && state.config.effect !== 'off') {
    effectHandle = mountEffect(canvas, state.config.effect, effectiveAccent(state), state.media.playing);
  }
}

function syncIslandData(): void {
  islandEl.dataset.state = state.open ? 'open' : state.peek ? 'peek' : 'closed';
  islandEl.dataset.glass = state.config.glass;
  islandEl.dataset.mode = state.config.edgeLine ? 'edge' : 'notch';
  islandEl.dataset.cloak = String(state.cloaked);
  islandEl.dataset.micro = String(state.micro);
  islandEl.style.setProperty('--accent', effectiveAccent(state));
}

// ============================================================ layout
let lastW = 0;
let lastH = 0;
function applyLayout(): void {
  const pill = closedEl.querySelector('.pill') as HTMLElement | null;
  const measured = pill ? Math.ceil(pill.getBoundingClientRect().width) : 380;
  let w = Math.max(228, Math.min(420, measured));
  if (state.config.edgeLine && !state.open && !state.peek) w = 380;
  if (state.open) w = 404;
  let h = state.open ? 560 : state.peek ? 76 : state.config.edgeLine ? 7 : 34;
  if (state.micro) {
    w = 20;
    h = 8;
  }
  if (w === lastW && h === lastH) return;
  lastW = w;
  lastH = h;
  islandEl.style.width = `${w}px`;
  islandEl.style.height = `${h}px`;
  void resizeIsland(w + 20, h + 10);
}

function openIsland(): void {
  state.open = true;
  state.peek = false;
  state.micro = false;
  syncIslandData();
  renderPanelView(true);
  applyLayout();
}

function collapse(): void {
  if (!state.open) return;
  state.open = false;
  state.tool = null;
  stopTeleprompter();
  panelKey = '';
  panelEl.innerHTML = '';
  effectHandle?.destroy();
  effectHandle = null;
  renderedTab = '';
  renderedTool = null;
  syncIslandData();
  renderClosed(true);
  applyLayout();
}

/** Shrinks the island to a tiny empty tab, out of the way until clicked. */
function enterMicro(): void {
  state.open = false;
  state.peek = false;
  state.micro = true;
  state.tool = null;
  stopTeleprompter();
  panelKey = '';
  panelEl.innerHTML = '';
  effectHandle?.destroy();
  effectHandle = null;
  renderedTab = '';
  renderedTool = null;
  syncIslandData();
  renderClosed(true);
  applyLayout();
}

function leaveMicro(): void {
  if (!state.micro) return;
  state.micro = false;
  syncIslandData();
  renderClosed(true);
  applyLayout();
}

// ============================================================ live fields
function setText(name: string, text: string): void {
  document.querySelectorAll(`[data-live="${name}"]`).forEach(el => { if (el.textContent !== text) el.textContent = text; });
}

function setStyle(name: string, prop: string, value: string): void {
  document.querySelectorAll<HTMLElement>(`[data-live="${name}"]`).forEach(el => { if (el.style.getPropertyValue(prop) !== value) el.style.setProperty(prop, value); });
}

function setIcon(name: string, ico: string, size = 14): void {
  document.querySelectorAll<HTMLElement>(`[data-live="${name}"]`).forEach(el => {
    if (el.dataset.icon === ico) return;
    el.dataset.icon = ico;
    el.innerHTML = icon(ico, Number(el.dataset.iconSize) || size, el.dataset.iconCls || '');
  });
}

function syncLyricsSheet(smooth: boolean): void {
  const sheet = document.querySelector<HTMLElement>('[data-live="lyrics-sheet"]');
  if (!sheet || !state.lyrics?.lines.length) return;
  const rows = sheet.querySelectorAll<HTMLElement>('.lyric-row');
  const idx = activeLyricIndex(state);
  rows.forEach((r, i) => r.classList.toggle('active', i === idx));
  if (idx !== state.lyricIndex) {
    const row = rows[idx];
    state.lyricIndex = idx;
    if (row) sheet.scrollTo({
      top: row.offsetTop - sheet.clientHeight / 2 + row.offsetHeight / 2,
      behavior: smooth ? 'smooth' : 'auto',
    });
  }
}

function updateLive(): void {
  const sy = state.system;
  const now = new Date();
  setText('clock', now.toTimeString().slice(0, 5));
  setText('clock-chip', now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }));
  setText('battery-text', `${Math.round(sy.battery.level)}%`);
  setText('battery-big', sy.battery.present ? `${Math.round(sy.battery.level)}%` : 'AC');
  setText('battery-sub', sy.battery.charging
    ? 'Charging'
    : sy.battery.present
      ? (sy.battery.minutesLeft ? `${Math.floor(sy.battery.minutesLeft / 60)}h ${sy.battery.minutesLeft % 60}m left` : 'On battery')
      : 'Plugged in');
  setText('battery-ring-text', sy.battery.present ? `${Math.round(sy.battery.level)}` : 'AC');
  setText('battery-mini', sy.battery.present ? `${Math.round(sy.battery.level)}%` : 'AC');
  setText('battery-state', sy.battery.charging ? 'charging' : sy.battery.present ? 'discharging' : 'desktop');
  setIcon('battery-head-ico', sy.battery.charging ? 'battery-charging' : 'battery', 13);
  const ring = document.querySelector<SVGCircleElement>('[data-live="battery-ring"]');
  if (ring) {
    const c = 2 * Math.PI * 18;
    ring.style.strokeDashoffset = (c * (1 - sy.battery.level / 100)).toFixed(1);
  }
  document.querySelectorAll<HTMLElement>('[data-live="battery-fill"], .battery-fill').forEach(el => {
    el.style.width = `${Math.max(4, sy.battery.level)}%`;
    el.dataset.low = String(sy.battery.level <= 20 && !sy.battery.charging);
    el.dataset.charging = String(sy.battery.charging);
  });
  setText('cpu', `${Math.round(sy.cpu)}`);
  setText('mem', bytesShort(sy.memoryUsed));
  setStyle('mem-bar', 'width', `${sy.memoryTotal ? (sy.memoryUsed / sy.memoryTotal) * 100 : 0}%`);
  setText('disk', `${sy.diskTotal ? Math.round((sy.diskUsed / sy.diskTotal) * 100) : 0}`);
  setStyle('disk-bar', 'width', `${sy.diskTotal ? (sy.diskUsed / sy.diskTotal) * 100 : 0}%`);
  setText('net-down', `↓ ${bytesShort(sy.netDown)}/s`);
  setText('net-up', `↑ ${bytesShort(sy.netUp)}/s`);
  setText('volume-mini', `${Math.round(sy.volume.level)}%`);
  setText('volume-text', `${Math.round(sy.volume.level)}%`);
  setText('volume-sub', sy.volume.muted ? 'muted' : 'output');
  const volIco = sy.volume.muted || sy.volume.level === 0 ? 'volume-x' : 'volume';
  setIcon('mute-ico', volIco);
  setIcon('top-volume', volIco, 12);
  setText('uptime', duration(sy.uptime));
  setText('timer-tile', timerLabel());
  setText('timer-big', timerLabel());
  const timerRing = document.querySelector<SVGCircleElement>('[data-live="timer-ring"]');
  if (timerRing) {
    const c = 2 * Math.PI * 64;
    timerRing.style.strokeDashoffset = (c * (1 - Math.max(0, state.timer.remaining / Math.max(1, state.timer.total)))).toFixed(1);
  }
  setText('stopwatch', duration(state.stopwatch.elapsed));

  const seek = document.querySelector<HTMLInputElement>('[data-live="seek"]');
  if (seek) {
    const max = String(Math.max(1, Math.round(state.media.duration)));
    if (seek.max !== max) seek.max = max;
    const disabled = !(state.media.duration > 0);
    if (seek.disabled !== disabled) seek.disabled = disabled;
    if (document.activeElement !== seek) {
      seek.value = String(Math.round(state.media.position));
      seek.style.setProperty('--v', `${state.media.duration ? (state.media.position / state.media.duration) * 100 : 0}%`);
    }
  }
  setText('duration-total', state.media.duration > 0 ? duration(state.media.duration) : '--:--');
  if (state.media.duration > 0) {
    setStyle('pill-progress', 'width', `${Math.min(100, (state.media.position / state.media.duration) * 100).toFixed(1)}%`);
  }
  setText('position', duration(state.media.position));
  syncLyricsSheet(true);
  const vol = document.querySelector<HTMLInputElement>('[data-live="volume"]');
  if (vol && document.activeElement !== vol) {
    vol.value = String(Math.round(sy.volume.level));
    vol.style.setProperty('--v', `${Math.round(sy.volume.level)}%`);
  }
}

function bytesShort(n: number): string {
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(0)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${Math.round(n)} B`;
}

function timerLabel(): string {
  const t = state.timer;
  const s = Math.max(0, Math.ceil(t.remaining));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// ============================================================ data refresh
async function refreshSystem(): Promise<void> {
  try {
    state.system = await getSystem();
    updateLive();
    renderClosed();
    pushSpark('cpu', state.system.cpu);
  } catch { /* backend not ready */ }
}

function mediaKey(m: MediaState): string {
  // Include late-arriving metadata (duration, cover accent) so seek limits,
  // total time and tints refresh when a player fills them in after the title.
  return `${m.title}|${m.artist}|${m.album}|${m.playing}|${m.active}|${m.duration}|${m.art ? m.art.length : 0}|${m.accent || ''}`;
}

async function refreshMedia(): Promise<void> {
  const before = mediaKey(state.media);
  const prevTrack = `${state.media.title}|${state.media.artist}`;
  try {
    state.media = await getMedia();
  } catch { return; }
  if (mediaKey(state.media) !== before) {
    const trackChanged = `${state.media.title}|${state.media.artist}` !== prevTrack;
    if (trackChanged) {
      state.lyrics = null;
      state.lyricIndex = -1;
    }
    syncIslandData();
    renderClosed(true);
    void refreshLyrics();
    renderPanelView();
    effectHandle?.setPlaying(state.media.playing);
    effectHandle?.setAccent(effectiveAccent(state));
  }
  updateLive();
}

async function refreshLists(): Promise<void> {
  try {
    const [clip, shelf, downloads, agents, phone] = await Promise.all([
      listClipboard(), listShelf(), listDownloads(), listAgentEvents(), phoneStatus(),
    ]);
    state.clipboard = state.config.clipboard ? clip : [];
    state.shelf = state.config.shelf ? shelf : [];
    state.downloads = state.config.downloads ? downloads : [];
    state.agents = state.config.agentNotifications ? agents : [];
    state.phone = phone;
    renderPanelView();
  } catch { /* ignore */ }
}

async function refreshWeather(): Promise<void> {
  if (!state.config.showWeather) return;
  try {
    state.weather = await getWeather(state.config.weatherCity);
    renderClosed(true);
    renderPanelView();
  } catch { /* offline */ }
}

let lyricsFor = '';
async function refreshLyrics(): Promise<void> {
  if (isSecondary) return;
  const m = state.media;
  const key = `${m.title}|${m.artist}|${Math.round(m.duration || 0)}`;
  if (!m.title || key === lyricsFor) return;
  lyricsFor = key;
  try {
    state.lyrics = await getLyrics(m.title, m.artist, m.album, m.duration);
  } catch {
    // Distinguish "looked, found nothing" from "never looked".
    state.lyrics = { synced: false, lines: [], plain: '' };
  }
  renderPanelView();
}

// ============================================================ sparklines
const history: Record<string, number[]> = { cpu: [] };
function pushSpark(name: string, v: number): void {
  const arr = (history[name] ||= []);
  arr.push(v);
  if (arr.length > 48) arr.shift();
  document.querySelectorAll<HTMLCanvasElement>(`[data-spark="${name}"]`).forEach(c => drawSpark(c, arr));
}
function drawSpark(canvas: HTMLCanvasElement, data: number[]): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return;
  canvas.width = Math.round(r.width * dpr);
  canvas.height = Math.round(r.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, r.width, r.height);
  if (data.length < 2) return;
  const max = Math.max(20, ...data);
  const pts = data.map((v, i) => [ (i / (data.length - 1)) * r.width, r.height - (v / max) * (r.height - 3) - 1 ] as const);
  const grad = ctx.createLinearGradient(0, 0, 0, r.height);
  grad.addColorStop(0, 'rgba(255,138,61,0.35)');
  grad.addColorStop(1, 'rgba(255,138,61,0)');
  ctx.beginPath();
  ctx.moveTo(pts[0][0], r.height);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(pts[pts.length - 1][0], r.height);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = 'rgba(255,150,80,0.9)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function redrawSparks(): void {
  document.querySelectorAll<HTMLCanvasElement>('[data-spark]').forEach(c => {
    const data = history[c.dataset.spark || ''];
    if (data) drawSpark(c, data);
  });
}

// ============================================================ teleprompter
let tpRaf = 0;
let tpLast = 0;

function stopTeleprompter(reset = false): void {
  if (tpRaf) {
    cancelAnimationFrame(tpRaf);
    tpRaf = 0;
  }
  tpLast = 0;
  state.teleprompter.running = false;
  if (reset) state.teleprompter.scroll = 0;
}

function startTeleprompter(): void {
  if (tpRaf) cancelAnimationFrame(tpRaf);
  tpLast = 0;
  const step = (now: number): void => {
    if (!state.teleprompter.running) { tpRaf = 0; return; }
    const el = document.getElementById('tp-scroll');
    if (!el || state.tab !== 'tools' || state.tool !== 'teleprompter' || !state.open) {
      stopTeleprompter();
      tpRaf = 0;
      return;
    }
    if (!tpLast) tpLast = now;
    // Clamp dt so a long frame or a minimized window never jumps the script.
    const dt = Math.min(0.1, Math.max(0, (now - tpLast) / 1000));
    tpLast = now;
    const max = el.scrollHeight - el.clientHeight;
    const next = Math.min(max, Math.max(0, state.teleprompter.scroll + state.teleprompter.speed * dt));
    state.teleprompter.scroll = next;
    el.scrollTop = next;
    if (max <= 0.5 || next >= max - 0.5) {
      // Finished: rewind so tapping Scroll again starts from the top.
      stopTeleprompter(true);
      tpRaf = 0;
      renderPanelView(true);
      return;
    }
    tpRaf = requestAnimationFrame(step);
  };
  tpRaf = requestAnimationFrame(step);
}

// ============================================================ clipboard filter
function applyClipFilter(query: string): void {
  const q = query.trim().toLowerCase();
  document.querySelectorAll<HTMLElement>('.clip-list .clip[data-clip]').forEach(c => {
    c.style.display = !q || (c.textContent || '').toLowerCase().includes(q) ? '' : 'none';
  });
}

// ============================================================ actions
let saveTimer: number | undefined;
let noteTimer: number | undefined;
function persist(): void {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => { void saveConfig(state.config); }, 250);
}

function beep(): void {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.55);
  } catch { /* audio blocked */ }
}

let noteSeq = 0;
function notify(title: string, body: string, status: 'done' | 'working' | 'approval' | 'error' = 'done', agent = 'Island', record = true): void {
  if (record) {
    // Local notices use negative ids so they never collide with backend agent ids.
    state.notifications.unshift({ id: -(++noteSeq), agent, title, body, status, at: Date.now() });
    state.notifications = state.notifications.slice(0, 20);
  }
  if (!state.config.quiet) {
    state.toast = {
      text: `${agent} · ${title}`,
      icon: status === 'working' ? 'activity' : status === 'approval' ? 'hand' : status === 'error' ? 'alert-circle' : 'check-circle',
      until: Date.now() + 5000,
    };
    if (status !== 'working') beep();
  }
  renderClosed(true);
  renderPanelView();
}

function setTool(id: string | null): void {
  if (id !== state.tool) stopTeleprompter();
  state.tool = id;
  if (id) state.tab = 'tools';
  renderPanelView(true);
}

async function doMedia(action: 'toggle' | 'next' | 'previous'): Promise<void> {
  try { await mediaAction(action); } catch { /* no player */ }
  await refreshMedia();
}

async function handleAction(action: string, arg: string | undefined, el: HTMLElement): Promise<void> {
  switch (action) {
    case 'collapse': collapse(); return;
    case 'micro': enterMicro(); return;
    case 'quit':
      if (!state.quitArmed) {
        state.quitArmed = true;
        renderPanelView(true);
        window.setTimeout(() => {
          state.quitArmed = false;
          renderPanelView();
        }, 2600);
      } else {
        await quitApp();
      }
      return;
    case 'tab':
      stopTeleprompter();
      state.tab = (arg || 'home') as AppState['tab'];
      state.tool = null;
      if (state.tab === 'music' && state.media.active && (!state.lyrics || !state.lyrics.lines.length)) {
        lyricsFor = '';
        void refreshLyrics();
      }
      renderPanelView(true);
      return;
    case 'tool':
      if (!state.open) openIsland();
      setTool(arg || null);
      return;
    case 'tool-back': setTool(null); return;
    case 'media-toggle': await doMedia('toggle'); return;
    case 'weather-refresh':
      await refreshWeather();
      notify('Weather', state.weather ? `${Math.round(state.weather.temperature)}° · ${state.weather.label}` : 'Weather unavailable right now.', 'done', 'Weather');
      return;
    case 'media-next': await doMedia('next'); return;
    case 'media-prev': await doMedia('previous'); return;
    case 'mute':
      await toggleMute();
      // Show the change right away; the audio worker confirms it a beat later.
      state.system.volume.muted = !state.system.volume.muted;
      updateLive();
      renderClosed(true);
      renderPanelView(true);
      window.setTimeout(() => { void refreshSystem(); }, 200);
      return;
    case 'effect':
      state.config.effect = arg || 'aurora';
      persist();
      renderPanelView(true);
      renderClosed(true);
      return;
    case 'glass': state.config.glass = (arg as Config['glass']) || 'glass'; persist(); syncIslandData(); renderPanelView(true); return;
    case 'accent':
      state.config.accent = arg || '#ff8a3d';
      state.config.matchArtColor = false; // an explicit choice wins over cover art
      persist();
      syncIslandData();
      renderPanelView(true);
      renderClosed(true);
      return;
    case 'toggle': {
      const key = arg as keyof Config;
      if (!key) return;
      const next = !state.config[key];
      (state.config as unknown as Record<string, unknown>)[key] = next;
      if (key === 'alwaysOnTop') void applyAlwaysOnTop(next);
      if (key === 'autostart') void setAutostart(next);
      if (key === 'ringLight') void setRingLight(next);
      if (key === 'edgeLine' && next) state.peek = false;
      if (key === 'showWeather') {
        if (next) void refreshWeather();
        else state.weather = null;
      }
      if (key === 'phoneLink' && !next) {
        try { await phoneStop(); state.phone = await phoneStatus(); } catch { /* already stopped */ }
      }
      if (key === 'clipboard' && !next) state.clipboard = [];
      if (key === 'shelf' && !next) state.shelf = [];
      if (key === 'downloads' && !next) state.downloads = [];
      if (key === 'agentNotifications' && !next) state.agents = [];
      if ((key === 'clipboard' || key === 'shelf' || key === 'downloads' || key === 'agentNotifications') && next) {
        void refreshLists();
      }
      // Close a tool detail if its feature was just switched off.
      const featureTool: Partial<Record<keyof Config, string>> = { clipboard: 'clipboard', shelf: 'shelf', phoneLink: 'phone', aiChat: 'ai' };
      if (featureTool[key] === state.tool && !next) state.tool = null;
      persist();
      syncIslandData();
      renderPanelView(true);
      renderClosed(true);
      applyLayout();
      return;
    }
    case 'cloak':
      state.cloaked = !state.cloaked;
      syncIslandData();
      renderPanelView(true);
      renderClosed(true);
      return;
    case 'ring':
      state.config.ringLight = !state.config.ringLight;
      void setRingLight(state.config.ringLight);
      persist();
      renderPanelView(true);
      return;
    case 'copy-clip':
      await copyClipboard(Number(arg));
      notify('Clipboard', 'Copied to the clipboard.', 'done', 'Clipboard');
      return;
    case 'del-clip':
      await removeClipboard(Number(arg));
      await refreshLists();
      renderPanelView(true);
      return;
    case 'pin-clip':
      await pinClipboard(Number(arg));
      await refreshLists();
      renderPanelView(true);
      return;
    case 'note-clear':
      state.notes = '';
      await notesWrite('');
      renderPanelView(true);
      return;
    case 'check-update':
      try {
        state.update = await checkUpdate();
        notify('Updates', state.update.available ? `v${state.update.latest} is available` : 'You are up to date', 'done', 'Aura');
      } catch {
        notify('Updates', 'Could not reach GitHub right now.', 'error', 'Aura');
      }
      renderPanelView(true);
      return;
    case 'open-update':
      if (state.update?.url) await openUrl(state.update.url);
      return;
    case 'clear-clips':
      await clearClipboard();
      await refreshLists();
      renderPanelView(true);
      return;
    case 'shelf-open':
      if (arg) await openShelf(Number(arg));
      return;
    case 'shelf-del':
      await removeShelf(Number(arg));
      await refreshLists();
      renderPanelView(true);
      return;
    case 'phone-start':
      try { state.phone = await phoneStart(); notify('Phone Link', `Sharing at ${state.phone.url}`, 'done', 'Phone'); } catch (e) { notify('Phone Link', String(e), 'error', 'Phone'); }
      renderPanelView(true);
      return;
    case 'phone-stop':
      await phoneStop();
      state.phone = await phoneStatus();
      renderPanelView(true);
      return;
    case 'timer-toggle':
      if (state.timer.remaining <= 0) state.timer.remaining = state.timer.total;
      state.timer.running = !state.timer.running;
      renderPanelView(true);
      return;
    case 'timer-reset':
      state.timer.running = false;
      state.timer.remaining = state.timer.total;
      renderPanelView(true);
      updateLive();
      return;
    case 'timer-preset': {
      const mins = Number(arg) || 25;
      state.timer = { total: mins * 60, remaining: mins * 60, running: false };
      renderPanelView(true);
      updateLive();
      return;
    }
    case 'timer-custom-set': {
      const input = document.querySelector<HTMLInputElement>('[data-action="timer-custom"]');
      const raw = Number(input?.value ?? state.timerCustom);
      if (!Number.isFinite(raw) || raw <= 0) return;
      const mins = Math.max(1, Math.min(180, Math.round(raw)));
      state.timer = { total: mins * 60, remaining: mins * 60, running: false };
      state.timerCustom = '';
      renderPanelView(true);
      updateLive();
      return;
    }
    case 'stopwatch-toggle':
      state.stopwatch.running = !state.stopwatch.running;
      renderPanelView(true);
      return;
    case 'stopwatch-reset':
      state.stopwatch = { elapsed: 0, running: false };
      renderPanelView(true);
      return;
    case 'tp-toggle': {
      const tp = document.getElementById('tp-scroll') as HTMLElement | null;
      if (tp) state.teleprompter.scroll = tp.scrollTop;
      if (!state.teleprompter.running) {
        state.teleprompter.running = true;
        renderPanelView(true);
        startTeleprompter();
      } else {
        stopTeleprompter();
        renderPanelView(true);
      }
      return;
    }
    case 'tp-mirror':
      state.teleprompter.mirror = !state.teleprompter.mirror;
      renderPanelView(true);
      return;
    case 'screenshot':
      try { state.shot = await takeScreenshot(); } catch (e) { state.shot = String(e); }
      renderPanelView(true);
      return;
    case 'dismiss-note':
      state.notifications = state.notifications.filter(n => n.id !== Number(arg));
      renderPanelView(true);
      return;
    case 'agent-dismiss':
      await dismissAgent(Number(arg));
      state.agents = state.agents.filter(a => a.id !== Number(arg));
      renderPanelView(true);
      return;
    case 'clear-agents':
      for (const a of [...state.agents]) await dismissAgent(a.id);
      state.agents = [];
      state.notifications = [];
      renderPanelView(true);
      return;
    case 'ai-send': {
      const text = state.aiDraft.trim();
      if (!text || state.aiLoading) return;
      const provider = state.config.aiProvider;
      const key = (state.config.aiKeys?.[provider] || '').trim();
      if (!key) {
        state.aiError = 'Add an API key for this provider in Settings → AI Chat.';
        renderPanelView(true);
        return;
      }
      state.aiError = '';
      state.aiDraft = '';
      state.aiMessages.push({ role: 'user', content: text, at: Date.now() });
      state.aiLoading = true;
      renderPanelView(true);
      try {
        const reply = await aiChat({
          provider,
          model: state.config.aiModel,
          apiKey: key,
          customUrl: state.config.aiCustomUrl,
          messages: state.aiMessages.slice(-20).map(m => ({ role: m.role, content: m.content })),
        });
        state.aiMessages.push({ role: 'assistant', content: reply || '(empty response)', at: Date.now() });
      } catch (err) {
        state.aiError = String(err);
      } finally {
        state.aiLoading = false;
        renderPanelView(true);
      }
      return;
    }
    case 'ai-clear':
      state.aiMessages = [];
      state.aiError = '';
      renderPanelView(true);
      return;
    case 'ai-provider': {
      const p = (arg || 'openai') as Config['aiProvider'];
      state.config.aiProvider = p;
      state.aiError = '';
      persist();
      renderPanelView(true);
      return;
    }
    default:
      break;
  }
  // generic fallback for buttons that only exist in one place
  if (action === 'open-downloads') void openPath(el.dataset.arg || '');
}

// ============================================================ events
function wire(): void {
  islandEl.addEventListener('mouseenter', () => {
    if (state.open || state.peek) return;
    if (state.config.edgeLine && !state.config.edgePeek) return;
    if (!state.config.hoverOpen && !state.config.edgeLine) return;
    state.peek = true;
    syncIslandData();
    renderClosed(true);
    applyLayout();
  });
  islandEl.addEventListener('mouseleave', () => {
    if (!state.peek) return;
    state.peek = false;
    syncIslandData();
    renderClosed(true);
    applyLayout();
  });
  islandEl.addEventListener('click', e => {
    if (isSecondary) return;
    if (state.micro) {
      leaveMicro();
      return;
    }
    const t = e.target as HTMLElement;
    if (t.closest('[data-action]')) return;
    if (!state.open) openIsland();
  });
  // Right-click the resting notch to tuck it away (or bring it back).
  islandEl.addEventListener('contextmenu', e => {
    if (state.open || isSecondary) return;
    e.preventDefault();
    if (state.micro) leaveMicro();
    else enterMicro();
  });
  // Double-click the resting notch to play/pause without opening it.
  islandEl.addEventListener('dblclick', () => {
    if (!state.open && !state.micro) void doMedia('toggle');
  });
  // Scroll over the resting notch to nudge the volume.
  islandEl.addEventListener('wheel', e => {
    if (state.open || state.micro) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 5 : -5;
    const level = Math.max(0, Math.min(100, Math.round(state.system.volume.level + delta)));
    state.system.volume.level = level;
    void setVolume(level);
    state.toast = { text: `Volume ${level}%`, icon: level === 0 ? 'volume-x' : 'volume', until: Date.now() + 1300 };
    renderClosed(true);
  }, { passive: false });

  document.addEventListener('click', e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!el) return;
    const action = el.dataset.action || '';
    if (action === 'seek') return;
    void handleAction(action, el.dataset.arg, el);
  });

  // Scroll events do not bubble, so listen in the capture phase to remember
  // where the teleprompter was paused or edited.
  panelEl.addEventListener('scroll', e => {
    const el = e.target as HTMLElement | null;
    if (el?.id === 'tp-scroll') state.teleprompter.scroll = el.scrollTop;
  }, true);

  document.addEventListener('input', e => {
    const el = e.target as HTMLInputElement | HTMLTextAreaElement;
    if (el.dataset.action === 'seek') {
      const v = Number(el.value);
      el.style.setProperty('--v', `${state.media.duration ? (v / state.media.duration) * 100 : 0}%`);
      setText('position', duration(v));
    } else if (el.dataset.action === 'volume') {
      const level = Number(el.value);
      state.system.volume.level = level;
      el.style.setProperty('--v', `${level}%`);
      void setVolume(level);
      setText('volume-text', `${level}%`);
      setText('volume-mini', `${level}%`);
      const volIco = state.system.volume.muted || level === 0 ? 'volume-x' : 'volume';
      setIcon('mute-ico', volIco);
      setIcon('top-volume', volIco, 12);
    } else if (el.dataset.action === 'tp-speed') {
      state.teleprompter.speed = Number(el.value);
      el.style.setProperty('--v', `${((Number(el.value) - 20) / 120) * 100}%`);
    } else if (el.dataset.action === 'tp-text') {
      state.teleprompter.text = (el as HTMLTextAreaElement).value;
      setText('tp-hint', teleprompterHint(state.teleprompter.text));
    } else if (el.dataset.action === 'note-text') {
      state.notes = (el as HTMLTextAreaElement).value;
      const status = document.querySelector('[data-live="notes-status"]');
      if (status) status.textContent = 'Saving…';
      clearTimeout(noteTimer);
      noteTimer = window.setTimeout(async () => {
        await notesWrite(state.notes);
        const st = document.querySelector('[data-live="notes-status"]');
        if (st) st.textContent = 'Saved just now';
      }, 500);
    } else if (el.dataset.action === 'clip-search') {
      state.clipQuery = (el as HTMLInputElement).value;
      applyClipFilter(state.clipQuery);
    } else if (el.dataset.action === 'timer-custom') {
      state.timerCustom = (el as HTMLInputElement).value;
    } else if (el.dataset.action === 'ai-draft') {
      state.aiDraft = (el as HTMLTextAreaElement).value;
    } else if (el.dataset.action === 'ai-key-input') {
      const provider = state.config.aiProvider;
      state.config.aiKeys = { ...(state.config.aiKeys || {}), [provider]: (el as HTMLInputElement).value };
      persist();
    } else if (el.dataset.action === 'ai-model-input') {
      state.config.aiModel = (el as HTMLInputElement).value;
      persist();
    } else if (el.dataset.action === 'ai-custom-url-input') {
      state.config.aiCustomUrl = (el as HTMLInputElement).value;
      persist();
    }
  });

  document.addEventListener('change', e => {
    const el = e.target as HTMLInputElement;
    if (el.dataset.action === 'seek') void mediaAction('seek', Number(el.value));
    if (el.dataset.action === 'city-input') {
      state.config.weatherCity = el.value.trim();
      persist();
      void refreshWeather();
    }
  });

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (state.cloaked) {
        state.cloaked = false;
        syncIslandData();
        renderPanelView(true);
      } else if (state.open) collapse();
      return;
    }
    const target = e.target as HTMLElement | null;
    if (e.key === 'Enter' && target?.dataset.action === 'timer-custom') {
      e.preventDefault();
      void handleAction('timer-custom-set', undefined, target);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && target?.dataset.action === 'ai-draft') {
      e.preventDefault();
      void handleAction('ai-send', undefined, target);
      return;
    }
    if (state.open && /^[1-6]$/.test(e.key) && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
      const tab = TABS[Number(e.key) - 1];
      if (tab) {
        stopTeleprompter();
        state.tab = tab.id;
        state.tool = null;
        renderPanelView(true);
      }
    }
  });

  window.addEventListener('blur', () => {
    window.setTimeout(() => { if (state.open) collapse(); }, 80);
  });

  if (isTauri) {
    void import('@tauri-apps/api/webview').then(({ getCurrentWebview }) =>
      getCurrentWebview().onDragDropEvent(async ev => {
        const zone = document.querySelector('[data-dropzone]');
        if (!state.config.shelf) {
          zone?.classList.remove('hot');
          return;
        }
        if (ev.payload.type === 'drop') {
          await addShelf(ev.payload.paths);
          await refreshLists();
          if (!state.open) openIsland();
          setTool('shelf');
        }
        zone?.classList.toggle('hot', ev.payload.type === 'over');
      }),
    ).catch(() => undefined);
  }
}

// ============================================================ polling
let lastTick = performance.now();
function tick(): void {
  const now = performance.now();
  // Wall-clock delta: background throttling or a missed tick never slows the timer.
  const dt = Math.max(0, (now - lastTick) / 1000);
  lastTick = now;
  if (state.toast && Date.now() > state.toast.until) {
    state.toast = null;
    renderClosed(true);
  }
  if (state.timer.running) {
    state.timer.remaining = Math.max(0, state.timer.remaining - dt);
    if (state.timer.remaining <= 0) {
      state.timer.running = false;
      state.timer.remaining = 0;
      notify('Timer', 'Time is up.', 'done', 'Timer');
      renderPanelView(true);
    }
  }
  if (state.stopwatch.running) state.stopwatch.elapsed += dt;
  updateLive();
  renderClosed();
}

async function start(): Promise<void> {
  document.body.classList.toggle('demo', !isTauri);
  if (isSecondary) document.body.classList.add('secondary');
  state.config = await loadConfig();
  syncIslandData();
  renderClosed(true);
  applyLayout();

  await Promise.all([refreshSystem(), refreshMedia()]);
  renderClosed(true);
  wire();
  window.setInterval(tick, 1000);
  window.setInterval(() => void refreshSystem(), isSecondary ? 4000 : 2000);
  window.setInterval(() => void refreshMedia(), isSecondary ? 2500 : 1000);
  if (isSecondary) return;

  await refreshLists();
  state.notes = await notesRead().catch(() => '');
  if (state.config.weatherCity || isTauri) void refreshWeather();
  else {
    state.weather = { temperature: 21, code: 1, label: 'Mostly clear', city: 'Local', high: 24, low: 14 };
    renderClosed(true);
  }

  window.setInterval(() => void refreshLists(), 5000);
  window.setInterval(() => void refreshWeather(), 15 * 60 * 1000);

  if (isTauri) {
    await applyAlwaysOnTop(state.config.alwaysOnTop);
    // Re-apply persisted OS-level state (multi-monitor islands, ring light).
    await saveConfig(state.config);
    if (state.config.ringLight) void setRingLight(true);
    if (state.config.autostart) void setAutostart(true);
    checkUpdate()
      .then(u => {
        state.update = u;
        if (u.available) notify('Update available', `v${u.latest} is out – you are on v${u.current}`, 'done', 'Aura');
        renderPanelView();
      })
      .catch(() => undefined);
    await onBackendEvent('hotkey', payload => {
      if (payload === 'toggle') { state.open ? collapse() : openIsland(); }
      if (payload === 'open') openIsland();
      if (payload === 'micro') { state.micro ? leaveMicro() : enterMicro(); }
      if (payload === 'cloak') {
        state.cloaked = !state.cloaked;
        syncIslandData();
        renderPanelView(true);
        renderClosed(true);
      }
    });
    await onBackendEvent('agent-event', payload => {
      const p = payload as { agent?: string; title?: string; body?: string; status?: 'done' | 'working' | 'approval' | 'error' };
      if (!state.config.agentNotifications) return;
      // The event also lands in the backend list, so record it once there and
      // only toast here — recording it twice doubled tray rows and badges.
      notify(p.title || 'Agent update', p.body || '', p.status || 'done', p.agent || 'Agent', false);
      void refreshLists();
    });
    await onBackendEvent('downloads-changed', () => void refreshLists());
  }
}

void start();
