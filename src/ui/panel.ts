import { escapeHtml } from '../lib/util';
import { icon } from './icons';
import type { AppState, TabId } from './state';
import { activeDownloads, weatherIcon, workingAgents } from './state';
import { renderHome } from './views/home';
import { renderMusic } from './views/music';
import { renderTray } from './views/tray';
import { renderTools } from './views/tools';
import { renderStats } from './views/stats';
import { renderSettings } from './views/settings';

export const TABS: { id: TabId; label: string; ico: string }[] = [
  { id: 'home', label: 'Home', ico: 'home' },
  { id: 'music', label: 'Music', ico: 'music' },
  { id: 'tray', label: 'Tray', ico: 'bell' },
  { id: 'tools', label: 'Tools', ico: 'tool' },
  { id: 'stats', label: 'Stats', ico: 'chart' },
  { id: 'settings', label: 'More', ico: 'settings' },
];

function view(s: AppState): string {
  switch (s.tab) {
    case 'home': return renderHome(s);
    case 'music': return renderMusic(s);
    case 'tray': return renderTray(s);
    case 'tools': return renderTools(s);
    case 'stats': return renderStats(s);
    case 'settings': return renderSettings(s);
  }
}

export function renderPanel(s: AppState): string {
  const vol = s.system.volume;
  const volIco = vol.muted || vol.level === 0 ? 'volume-x' : 'volume';
  const temp = s.weather ? `${Math.round(s.weather.temperature)}°` : '';
  const badge = (id: TabId): string => {
    if (id === 'tray') {
      const n = s.agents.length + s.notifications.length;
      return n ? `<span class="dock-badge">${n > 9 ? '9+' : n}</span>` : '';
    }
    if (id === 'tools' && activeDownloads(s)) return `<span class="dock-badge">${activeDownloads(s)}</span>`;
    if (id === 'settings' && s.update?.available) return `<span class="dock-badge">↑</span>`;
    return '';
  };

  return `<div class="panel">
    <div class="panel-top">
      <div class="top-icons">
        ${icon('bluetooth', 12, 'on')}
        <span data-live="top-volume" data-icon-size="12" data-icon-cls="on">${icon(volIco, 12, 'on')}</span>
        ${icon('wifi', 12, 'on')}
        ${workingAgents(s) ? `<span class="tiny" style="color:var(--accent)">${workingAgents(s)} agent${workingAgents(s) === 1 ? '' : 's'}</span>` : ''}
      </div>
      <div class="top-right">
        ${s.config.showWeather && s.weather ? `<span class="weather-chip">${icon(weatherIcon(s.weather.code), 10)} ${temp} <span class="dim" style="max-width:54px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeHtml(s.weather.city)}</span></span>` : ''}
        <button class="icon-btn" data-action="tab" data-arg="settings" aria-label="Settings">${icon('settings', 13)}</button>
        <button class="icon-btn" data-action="micro" title="Shrink to a dot" aria-label="Shrink to a dot">${icon('minus', 13)}</button>
        <button class="icon-btn ${s.quitArmed ? 'danger' : ''}" data-action="quit" title="${s.quitArmed ? 'Click again to quit' : 'Quit Aura Island'}" aria-label="Quit Aura Island">${icon('power', 13)}</button>
        <button class="icon-btn" data-action="collapse" aria-label="Close">${icon('x', 13)}</button>
      </div>
    </div>
    <div class="panel-main">
      <div class="panel-card" data-effect="${s.config.effect}">
        <div class="effect-layer"><canvas id="effect-canvas"></canvas></div>
        <div class="card-veil"></div>
        <div class="view-host">${view(s)}</div>
        ${s.cloaked ? '<div class="cloak-note">Cloaked</div>' : ''}
      </div>
    </div>
    <nav class="dock">
      ${TABS.map(t => `<button class="${s.tab === t.id ? 'active' : ''}" data-action="tab" data-arg="${t.id}">
        ${icon(t.ico, 15)}<span>${t.label}</span>${badge(t.id)}
      </button>`).join('')}
    </nav>
  </div>`;
}
