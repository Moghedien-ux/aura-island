import { duration, escapeHtml } from '../../lib/util';
import { icon } from '../icons';
import { artStyle, dateLine, greeting, timerText, workingAgents } from '../state';
import type { AppState } from '../state';

const RING = 2 * Math.PI * 18;

export function renderHome(s: AppState): string {
  const m = s.media;
  const b = s.system.battery;
  const level = Math.round(b.level);
  const temp = s.weather ? `${Math.round(s.weather.temperature)}°` : '--';
  const agents = workingAgents(s);
  const mem = s.system.memoryTotal ? Math.round((s.system.memoryUsed / s.system.memoryTotal) * 100) : 0;

  const media = m.active && m.title
    ? `<div class="media-hero">
         <div class="art md" style="${artStyle(m)}">${m.art ? '' : icon('music', 18)}</div>
         <div class="meta">
           <div class="title ellipsis">${escapeHtml(m.title)}</div>
           <div class="artist ellipsis">${escapeHtml(m.artist || m.app)}</div>
         </div>
         <div class="mini-controls">
           <button data-action="media-toggle" aria-label="Play or pause">${icon(m.playing ? 'pause' : 'play', 15)}</button>
           <button data-action="media-next" aria-label="Next">${icon('skip-forward', 15)}</button>
         </div>
       </div>`
    : `<div class="media-hero">
         <div class="art md" style="background:linear-gradient(135deg,#242428,#141416)">${icon('music', 18)}</div>
         <div class="meta"><div class="title">Nothing playing</div><div class="artist">Start something and it shows up here</div></div>
       </div>`;

  return `<div class="view home-view stagger">
    <div class="greeting">
      <div><h1>${greeting()}</h1><div class="sub">${dateLine()}</div></div>
      <div class="day-chip" data-live="clock-chip">${new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</div>
    </div>
    ${media}
    <div class="tiles">
      <div class="tile">
        <div class="tile-head">Battery ${icon(b.charging ? 'battery-charging' : 'battery', 13)}</div>
        <div class="row spread">
          <div>
            <div class="tile-big" data-live="battery-big">${b.present ? `${level}%` : 'AC'}</div>
            <div class="tile-sub" data-live="battery-sub">${b.charging ? 'Charging' : b.present ? (b.minutesLeft ? `${Math.floor(b.minutesLeft / 60)}h ${b.minutesLeft % 60}m left` : 'On battery') : 'Plugged in'}</div>
          </div>
          <div class="battery-ring">
            <svg width="42" height="42" viewBox="0 0 42 42">
              <circle cx="21" cy="21" r="18" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="3"/>
              <circle data-live="battery-ring" cx="21" cy="21" r="18" fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"
                stroke-dasharray="${RING.toFixed(1)}" stroke-dashoffset="${(RING * (1 - level / 100)).toFixed(1)}"/>
            </svg>
            <div class="pct" data-live="battery-ring-text">${b.present ? level : 'AC'}</div>
          </div>
        </div>
      </div>
      <button class="tile" data-action="weather-refresh" data-arg="weather">
        <div class="tile-head">${s.weather ? escapeHtml(s.weather.city || 'Weather') : 'Weather'} ${icon(s.weather?.code === 0 ? 'sun' : 'cloud', 13)}</div>
        <div class="tile-big">${temp}</div>
        <div class="tile-sub">${s.weather ? escapeHtml(s.weather.label) : 'Add a city in settings'}</div>
      </button>
      <button class="tile tint" data-action="tool" data-arg="timer">
        <div class="tile-head">Focus ${icon('timer', 13)}</div>
        <div class="tile-big" data-live="timer-tile">${timerText(s.timer)}</div>
        <div class="tile-sub">${s.timer.running ? 'Running · tap to open' : 'Tap to start a timer'}</div>
      </button>
      <button class="tile" data-action="tab:tray" data-arg="tray">
        <div class="tile-head">Agents ${icon('bot', 13)}</div>
        <div class="tile-big">${agents}<span class="dim" style="font-size:11px;font-weight:500"> working</span></div>
        <div class="tile-sub">${s.agents.length} event${s.agents.length === 1 ? '' : 's'} in the tray</div>
      </button>
    </div>
    <div class="quick-row">
      <button class="quick ${s.cloaked ? 'on' : ''}" data-action="cloak">${icon('eye-off', 13)} Cloak</button>
      <button class="quick ${s.config.ringLight ? 'on' : ''}" data-action="ring">${icon('zap', 13)} Ring</button>
      <button class="quick ${s.config.clipboard ? 'on' : ''}" data-action="tool" data-arg="clipboard">${icon('clipboard', 13)} Clips</button>
      <button class="quick ${s.phone.running ? 'on' : ''}" data-action="tool" data-arg="phone">${icon('phone', 13)} Link</button>
    </div>
    <div class="hint">RAM ${mem}% · ${duration(s.system.uptime)} uptime · <span class="kbd">Ctrl</span> + <span class="kbd">Alt</span> + <span class="kbd">N</span> to toggle</div>
  </div>`;
}
