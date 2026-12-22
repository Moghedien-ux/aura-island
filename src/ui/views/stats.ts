import { bytes, duration } from '../../lib/util';
import { EFFECTS } from '../effects';
import { icon } from '../icons';
import type { AppState } from '../state';

export function renderStats(s: AppState): string {
  const sy = s.system;
  const memPct = sy.memoryTotal ? (sy.memoryUsed / sy.memoryTotal) * 100 : 0;
  const diskPct = sy.diskTotal ? (sy.diskUsed / sy.diskTotal) * 100 : 0;
  const b = sy.battery;

  return `<div class="view stats-view stagger">
    <div class="section-label">System <span class="badge">live</span></div>
    <div class="stat-block">
      <div class="stat-head"><span class="stat-name">${icon('cpu', 12)} CPU</span><span class="stat-value"><span data-live="cpu">${Math.round(sy.cpu)}</span>%</span></div>
      <canvas class="spark" data-spark="cpu"></canvas>
    </div>
    <div class="stat-block">
      <div class="stat-head"><span class="stat-name">${icon('memory', 12)} Memory</span><span class="stat-value"><span data-live="mem">${bytes(sy.memoryUsed)}</span> <small>of ${bytes(sy.memoryTotal)}</small></span></div>
      <div class="bar"><span data-live="mem-bar" style="width:${memPct.toFixed(1)}%"></span></div>
    </div>
    <div class="stat-block">
      <div class="stat-head"><span class="stat-name">${icon('disk', 12)} Storage</span><span class="stat-value"><span data-live="disk">${Math.round(diskPct)}</span>% <small>${bytes(sy.diskTotal)}</small></span></div>
      <div class="bar"><span data-live="disk-bar" style="width:${diskPct.toFixed(1)}%"></span></div>
    </div>
    <div class="stat-grid">
      <div class="stat-mini">
        <div class="k">${icon('battery', 11)} Battery</div>
        <div class="v" data-live="battery-mini">${b.present ? Math.round(b.level) + '%' : 'AC'}</div>
        <div class="s" data-live="battery-state">${b.charging ? 'charging' : b.present ? 'discharging' : 'desktop'}</div>
      </div>
      <div class="stat-mini">
        <div class="k">${icon('activity', 11)} Network</div>
        <div class="v" data-live="net-down" style="font-size:12px">↓ ${bytes(sy.netDown)}/s</div>
        <div class="s" data-live="net-up">↑ ${bytes(sy.netUp)}/s</div>
      </div>
      <div class="stat-mini">
        <div class="k">${icon('volume', 11)} Volume</div>
        <div class="v" data-live="volume-mini">${Math.round(sy.volume.level)}%</div>
        <div class="s" data-live="volume-sub">${sy.volume.muted ? 'muted' : 'output'}</div>
      </div>
      <div class="stat-mini">
        <div class="k">${icon('clock', 11)} Uptime</div>
        <div class="v" style="font-size:12px" data-live="uptime">${duration(sy.uptime)}</div>
        <div class="s">since boot</div>
      </div>
    </div>
    <div class="stat-block">
      <div class="stat-head"><span class="stat-name">${icon('sparkles', 12)} Island look</span><span class="stat-value" style="font-size:10px">${EFFECTS.find(e => e.id === s.config.effect)?.label || 'None'}</span></div>
      <div class="hint" style="text-align:left">Rendering at 30fps with automatic pause when hidden. Change the effect in Settings.</div>
    </div>
    <div class="divider"></div>
    <div class="row dim" style="justify-content:center;gap:5px;font-size:9px">
      <span class="dim">${s.system.host || 'this device'}</span><span class="dim">·</span><span class="dim">${s.system.os || ''}</span><span class="dim">·</span><span class="dim">Aura Island ${__APP_VERSION__}</span>
    </div>
  </div>`;
}
