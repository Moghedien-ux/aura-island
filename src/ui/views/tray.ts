import { bytes, escapeHtml, relativeTime } from '../../lib/util';
import { icon } from '../icons';
import type { AgentEvent } from '../../lib/types';
import type { AppState } from '../state';

function agentIcon(status: AgentEvent['status']): string {
  if (status === 'working') return icon('activity', 14);
  if (status === 'done') return icon('check-circle', 14);
  if (status === 'approval') return icon('hand', 14);
  return icon('alert-circle', 14);
}

function feedClass(status: AgentEvent['status']): string {
  // The stylesheet colours `.work`, while the event status is `working`.
  return status === 'working' ? 'work' : status;
}

export function renderTray(s: AppState): string {
  const feed = [
    ...s.notifications.map(n => ({ ...n, local: true })),
    ...s.agents.map(a => ({ ...a, local: false })),
  ].sort((a, b) => b.at - a.at);
  const downloadCount = s.downloads.filter(d => d.active).length;

  const feedHtml = feed.length
    ? `<div class="feed">${feed.map(n => `
        <div class="feed-item">
          <div class="feed-ico ${feedClass(n.status)}">${agentIcon(n.status)}</div>
          <div class="feed-body">
            <div class="feed-title"><span class="agent">${escapeHtml(n.agent)}</span> ${escapeHtml(n.title)}</div>
            <div class="feed-text">${escapeHtml(n.body)}</div>
          </div>
          <div class="feed-time">${relativeTime(n.at)}</div>
          <button class="feed-dismiss icon-btn" style="width:18px;height:18px" data-action="${n.local ? 'dismiss-note' : 'agent-dismiss'}" data-arg="${n.id}" aria-label="Dismiss">${icon('x', 10)}</button>
        </div>`).join('')}</div>`
    : `<div class="empty">${icon('bell', 26)}<div class="title">All quiet</div><div class="sub">Agent updates, downloads and island events land here.</div></div>`;

  const downloads = s.config.downloads && s.downloads.length
    ? `<div class="section-label">Downloads ${downloadCount ? `<span class="badge">${downloadCount} active</span>` : ''}</div>
       <div class="feed">${s.downloads.slice(0, 3).map(d => `
        <div class="feed-item" style="padding:7px 9px">
          <div class="feed-ico ${d.active ? 'work' : 'done'}">${icon(d.active ? 'arrow-down-circle' : 'download', 13)}</div>
          <div class="feed-body">
            <div class="feed-title" style="font-size:10px">${escapeHtml(d.name)}</div>
            <div class="feed-text">${bytes(d.size)}${d.active ? ' · downloading' : ' · done'}</div>
          </div>
        </div>`).join('')}</div>`
    : '';

  const clips = s.config.clipboard && s.clipboard.length
    ? `<div class="section-label">Clipboard <button class="badge" data-action="tool" data-arg="clipboard" style="border:0;background:var(--accent-soft)">view all</button></div>
       <div class="clip-list">${s.clipboard.slice(0, 3).map(c => `
        <button class="clip" data-action="copy-clip" data-arg="${c.id}">
          <span class="clip-kind">${c.kind === 'link' ? icon('link', 11) : c.kind === 'color' ? icon('droplet', 11) : c.kind === 'code' ? icon('code', 11) : icon('file', 11)}</span>
          <span class="grow"><span class="clip-text">${escapeHtml(c.text)}</span><span class="clip-meta">${relativeTime(c.at)} ago · click to copy</span></span>
        </button>`).join('')}</div>`
    : '';

  return `<div class="view tray-view stagger">
    <div class="section-label">Activity
      <span class="row" style="gap:4px">
        <button class="chip ${s.config.quiet ? 'active' : ''}" data-action="toggle" data-arg="quiet" title="Silence toasts and sounds">${icon('bell', 9)} Quiet</button>
        <button class="chip" data-action="clear-agents">Clear</button>
      </span>
    </div>
    ${feedHtml}
    ${downloads}
    ${clips}
  </div>`;
}
