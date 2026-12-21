import { duration, escapeHtml } from '../../lib/util';
import { EFFECTS } from '../effects';
import { icon } from '../icons';
import { artStyle, currentLyric } from '../state';
import type { AppState } from '../state';

export function renderMusic(s: AppState): string {
  const m = s.media;
  const lyric = currentLyric(s);
  const pct = m.duration > 0 ? Math.min(100, (m.position / m.duration) * 100) : 0;

  return `<div class="view music-view stagger">
    <div class="hero-art-wrap">
      <div class="hero-art-glow"></div>
      <div class="hero-art ${m.playing ? 'playing' : ''}" style="${artStyle(m)}">
        ${m.art ? '' : icon('music', 36)}
      </div>
    </div>
    <div class="track-meta">
      <div class="title ellipsis">${escapeHtml(m.title || 'Nothing playing')}</div>
      <div class="artist ellipsis">${escapeHtml(m.artist || (m.active ? m.app : 'Open a player to begin'))}</div>
    </div>
    <div class="seek">
      <span data-live="position">${duration(m.position)}</span>
      <input type="range" min="0" max="${Math.max(1, m.duration)}" value="${Math.round(m.position)}" data-live="seek" data-action="seek" style="--v:${pct}%" aria-label="Seek" ${m.duration > 0 ? '' : 'disabled'} />
      <span>${m.duration > 0 ? duration(m.duration) : '--:--'}</span>
    </div>
    <div class="controls">
      <button data-action="media-prev" aria-label="Previous">${icon('skip-back', 18)}</button>
      <button class="play" data-action="media-toggle" aria-label="Play or pause">${icon(m.playing ? 'pause' : 'play', 20)}</button>
      <button data-action="media-next" aria-label="Next">${icon('skip-forward', 18)}</button>
    </div>
    <div class="lyrics">
      <div class="line ellipsis" data-live="lyric-line">${escapeHtml(lyric.current || (s.lyrics ? (s.lyrics.lines.length ? '· · ·' : 'No lyrics for this track') : 'Lyrics appear here'))}</div>
      <div class="next ellipsis" data-live="lyric-next">${escapeHtml(lyric.next)}</div>
    </div>
    <div class="volume-row">
      <button data-action="mute" aria-label="Mute">${icon(s.system.volume.muted || s.system.volume.level === 0 ? 'volume-x' : 'volume', 14)}</button>
      <input type="range" min="0" max="100" value="${Math.round(s.system.volume.level)}" data-live="volume" data-action="volume" style="--v:${Math.round(s.system.volume.level)}%" aria-label="Volume" />
      <span class="tiny dim" data-live="volume-text" style="width:24px;text-align:right">${Math.round(s.system.volume.level)}%</span>
    </div>
    <div class="effect-chips">
      ${EFFECTS.filter(e => e.id !== 'off').map(e => `<button class="effect-chip ${s.config.effect === e.id ? 'active' : ''}" data-action="effect" data-arg="${e.id}">
        <span class="effect-dot" style="--h:${(e.id.length * 47) % 360}"></span>${e.label}
      </button>`).join('')}
    </div>
  </div>`;
}
