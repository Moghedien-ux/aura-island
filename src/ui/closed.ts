import { escapeHtml, clock, duration } from '../lib/util';
import { icon } from './icons';
import { artStyle, weatherIcon } from './state';
import type { AppState } from './state';

/** The closed / peek pill that rests at the top of the screen. */
export function renderClosed(s: AppState): string {
  if (s.micro) return `<div class="pill micro" title="Click to bring the island back"><span class="micro-dot"></span></div>`;
  const m = s.media;
  const hasMedia = s.config.showMedia && m.active && !!m.title;
  const battery = s.system.battery;
  const bLevel = Math.round(battery.level);
  const temp = s.weather ? `${Math.round(s.weather.temperature)}°` : '';
  const time = clock();

  const left = s.toast
    ? `<div class="pill-mini-art" data-empty="true" style="color:var(--accent)">${icon(s.toast.icon, 12)}</div>
       <span class="pill-title" style="max-width:230px">${escapeHtml(s.toast.text)}</span>`
    : hasMedia
    ? `<div class="pill-mini-art" style="${artStyle(m)}" data-empty="false">${m.art ? '' : icon('music', 11)}</div>
       <span class="pill-title">${escapeHtml(m.title)}</span>
       <div class="eq" data-playing="${m.playing}"><i></i><i></i><i></i><i></i></div>`
    : `<div class="pill-mini-art" data-empty="true">${icon('sparkles', 12)}</div>
       <span class="pill-title">Aura Island</span>`;

  const stats = [
    s.config.showBattery && battery.present
      ? `<span class="pill-stat" title="Battery ${bLevel}%">
           <span class="battery-shell"><span class="battery-fill" data-low="${bLevel <= 20 && !battery.charging}" data-charging="${battery.charging}" style="width:${Math.max(4, bLevel)}%"></span></span>
           <span data-live="battery-text">${bLevel}%</span>
         </span>`
      : '',
    s.config.showClock ? `<span class="pill-stat" data-live="clock">${time}</span>` : '',
    s.config.showWeather && s.weather ? `<span class="pill-stat">${icon(weatherIcon(s.weather.code), 11)}<span>${temp}</span></span>` : '',
  ].filter(Boolean).join('<span class="pill-dot"></span>');

  const progress = hasMedia
    ? m.duration > 0
      ? `<div class="pill-progress" data-live="pill-progress" style="width:${Math.min(100, (m.position / m.duration) * 100).toFixed(1)}%"></div>`
      : `<div class="pill-progress indeterminate"></div>`
    : '';

  const peek = s.peek
    ? `<div class="peek-row">
         <button data-action="media-prev" aria-label="Previous">${icon('skip-back', 15)}</button>
         <button class="peek-play" data-action="media-toggle" aria-label="Play or pause">${icon(m.playing ? 'pause' : 'play', 15)}</button>
         <button data-action="media-next" aria-label="Next">${icon('skip-forward', 15)}</button>
         <span class="peek-time" data-live="position">${duration(m.position)}</span>
       </div>`
    : '';

  return `<div class="pill">
      ${left}
      <span class="pill-spacer"></span>
      <div class="pill-stats">${stats}</div>
    </div>${peek}${progress}`;
}
