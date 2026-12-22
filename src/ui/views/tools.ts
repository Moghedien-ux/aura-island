import { bytes, duration, escapeHtml, relativeTime } from '../../lib/util';
import { icon } from '../icons';
import { teleprompterHint, timerText } from '../state';
import type { AppState } from '../state';

const TOOLS = [
  { id: 'timer', name: 'Timer', desc: 'Focus sessions', ico: 'timer' },
  { id: 'stopwatch', name: 'Stopwatch', desc: 'Count up', ico: 'stopwatch' },
  { id: 'teleprompter', name: 'Teleprompter', desc: 'Scripted scroll', ico: 'wand' },
  { id: 'clipboard', name: 'Clipboard', desc: 'History & re-copy', ico: 'clipboard' },
  { id: 'notes', name: 'Quick Notes', desc: 'Scratchpad', ico: 'file' },
  { id: 'shelf', name: 'Drop Shelf', desc: 'Park files here', ico: 'folder' },
  { id: 'phone', name: 'Phone Link', desc: 'Send over Wi-Fi', ico: 'phone' },
  { id: 'cloak', name: 'Invisibility Cloak', desc: 'Privacy blur', ico: 'eye-off' },
  { id: 'ring', name: 'Ring Light', desc: 'Call edge light', ico: 'zap' },
  { id: 'screenshot', name: 'Screenshot', desc: 'Grab the screen', ico: 'camera' },
];

export function renderTools(s: AppState): string {
  if (s.tool) return renderToolDetail(s);
  const available = TOOLS.filter(t =>
    (t.id !== 'clipboard' || s.config.clipboard)
    && (t.id !== 'shelf' || s.config.shelf)
    && (t.id !== 'phone' || s.config.phoneLink));
  return `<div class="view tools-view stagger">
    <div class="section-label">Tools</div>
    <div class="tools-grid">
      ${available.map(t => {
        const on = (t.id === 'cloak' && s.cloaked) || (t.id === 'ring' && s.config.ringLight) || (t.id === 'phone' && s.phone.running);
        return `<button class="tool-card ${on ? 'on' : ''}" data-action="tool" data-arg="${t.id}">
          <span class="tool-ico">${icon(t.ico, 14)}</span>
          <span><span class="tool-name">${t.name}</span><span class="tool-desc" style="display:block">${t.desc}</span></span>
        </button>`;
      }).join('')}
    </div>
    <div class="hint">Tools run locally. Nothing leaves your machine unless you use Phone Link or lyrics.</div>
  </div>`;
}

function head(title: string): string {
  return `<div class="detail-head"><button class="back" data-action="tool-back" aria-label="Back">${icon('chevron-right', 14, 'flip')}</button><h3>${title}</h3></div>`;
}

function renderToolDetail(s: AppState): string {
  const title = TOOLS.find(t => t.id === s.tool)?.name || 'Tool';
  let body = '';
  if (s.tool === 'timer') body = timerView(s);
  else if (s.tool === 'stopwatch') body = stopwatchView(s);
  else if (s.tool === 'teleprompter') body = teleprompterView(s);
  else if (s.tool === 'clipboard') body = clipboardView(s);
  else if (s.tool === 'notes') body = notesView(s);
  else if (s.tool === 'shelf') body = shelfView(s);
  else if (s.tool === 'phone') body = phoneView(s);
  else if (s.tool === 'cloak') body = cloakView(s);
  else if (s.tool === 'ring') body = ringView(s);
  else if (s.tool === 'screenshot') body = screenshotView(s);
  return `<div class="view"><div class="tool-detail">${head(title)}<div class="detail-body">${body}</div></div></div>`;
}

function timerView(s: AppState): string {
  const total = Math.max(1, s.timer.total);
  const pct = Math.max(0, s.timer.remaining / total);
  const c = 2 * Math.PI * 64;
  return `<div class="timer-ring">
      <svg width="148" height="148" viewBox="0 0 148 148">
        <circle cx="74" cy="74" r="64" fill="none" stroke="rgba(255,255,255,.07)" stroke-width="5"/>
        <circle cx="74" cy="74" r="64" fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round"
          stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - pct)).toFixed(1)}" data-live="timer-ring" style="transition:stroke-dashoffset .5s linear"/>
      </svg>
      <div class="inside" data-live="timer-big">${timerText(s.timer)}</div>
    </div>
    <div class="chip-row">
      ${[5, 10, 25, 45].map(m => `<button class="chip ${s.timer.total === m * 60 ? 'active' : ''}" data-action="timer-preset" data-arg="${m}">${m} min</button>`).join('')}
    </div>
    <div class="row" style="gap:6px;justify-content:center">
      <input class="search" style="max-width:88px;text-align:center" type="number" min="1" max="180" placeholder="Custom min" value="${escapeHtml(s.timerCustom)}" data-action="timer-custom" aria-label="Custom minutes" />
      <button class="btn small" data-action="timer-custom-set">Set</button>
    </div>
    <div class="action-row">
      <button class="btn primary" data-action="timer-toggle">${icon(s.timer.running ? 'pause' : 'play', 13)} ${s.timer.running ? 'Pause' : 'Start'}</button>
      <button class="btn" data-action="timer-reset" aria-label="Reset">${icon('refresh', 14)}</button>
    </div>
    <div class="hint">Runs in the background; the island pulses when time is up.</div>`;
}

function stopwatchView(s: AppState): string {
  return `<div class="big-timer" data-live="stopwatch">${duration(s.stopwatch.elapsed)}</div>
    <div class="action-row">
      <button class="btn primary" data-action="stopwatch-toggle">${icon(s.stopwatch.running ? 'pause' : 'play', 13)} ${s.stopwatch.running ? 'Pause' : 'Start'}</button>
      <button class="btn" data-action="stopwatch-reset" aria-label="Reset">${icon('refresh', 14)}</button>
    </div>
    <div class="hint">The stopwatch keeps running while you use other tabs.</div>`;
}

function teleprompterView(s: AppState): string {
  const tp = s.teleprompter;
  const paragraphs = tp.text.split(/\n+/).filter(p => p.trim());
  const body = paragraphs.map(p => `<p>${escapeHtml(p)}</p>`).join('');
  return `<div class="tp-controls">
      <button class="btn small primary" data-action="tp-toggle">${icon(tp.running ? 'pause' : 'play', 12)} ${tp.running ? 'Pause' : 'Scroll'}</button>
      <span class="tiny dim">Speed</span>
      <input type="range" min="20" max="140" value="${tp.speed}" data-action="tp-speed" style="--v:${((tp.speed - 20) / 120) * 100}%;flex:1" aria-label="Scroll speed" />
      <button class="chip ${tp.mirror ? 'active' : ''}" data-action="tp-mirror">Mirror</button>
    </div>
    ${tp.running
      ? `<div class="teleprompter-text tp-run" id="tp-scroll" data-mirror="${tp.mirror}">
           <div class="tp-mirror" style="${tp.mirror ? 'transform:scaleX(-1)' : ''}">${body || '<p class="dim">Nothing to scroll yet.</p>'}<div class="tp-tail"></div></div>
         </div>`
      : `<textarea class="teleprompter-text tp-edit" id="tp-scroll" data-action="tp-text" spellcheck="false" placeholder="Paste your script…" style="${tp.mirror ? 'transform:scaleX(-1)' : ''}">${escapeHtml(tp.text)}</textarea>`}
    <div class="hint" data-live="tp-hint">${teleprompterHint(tp.text)}</div>`;
}

function clipboardView(s: AppState): string {
  if (!s.clipboard.length) return `<div class="empty">${icon('clipboard', 26)}<div class="title">Nothing saved yet</div><div class="sub">Copy text anywhere and it appears here.</div></div>`;
  const items = [...s.clipboard].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at - a.at);
  return `<div class="row" style="gap:6px">
      <input class="search" data-action="clip-search" placeholder="Search clips…" value="${escapeHtml(s.clipQuery)}" />
      <button class="btn small" data-action="clear-clips">Clear</button>
    </div>
    <div class="clip-list">${items.map(c => `
      <div class="clip" data-clip>
        <span class="clip-kind">${c.kind === 'link' ? icon('link', 11) : c.kind === 'color' ? icon('droplet', 11) : c.kind === 'code' ? icon('code', 11) : icon('file', 11)}</span>
        <button class="grow" style="text-align:left" data-action="copy-clip" data-arg="${c.id}">
          <span class="clip-text">${escapeHtml(c.text)}</span>
          <span class="clip-meta">${relativeTime(c.at)} ago · ${c.kind}${c.pinned ? ' · pinned' : ''}</span>
        </button>
        <button class="icon-btn ${c.pinned ? 'pinned' : ''}" style="width:20px;height:20px" data-action="pin-clip" data-arg="${c.id}" aria-label="Pin">${icon('pin', 10)}</button>
        <button class="x icon-btn" style="width:20px;height:20px" data-action="del-clip" data-arg="${c.id}" aria-label="Delete">${icon('x', 10)}</button>
      </div>`).join('')}</div>`;
}

function notesView(s: AppState): string {
  return `<textarea class="notes-area" data-action="note-text" spellcheck="false" placeholder="Jot something down…">${escapeHtml(s.notes)}</textarea>
    <div class="row spread">
      <span class="tiny dim" data-live="notes-status">Saved locally · survives restarts</span>
      <button class="btn small" data-action="note-clear">Clear</button>
    </div>`;
}

function shelfView(s: AppState): string {
  return `<div class="dropzone" data-dropzone="shelf">${icon('folder', 18)}<div style="margin-top:4px">Drop files on the island to park them</div></div>
    ${s.phone.running ? `<div class="tiny dim" style="text-align:center">Phone Link is on – send files from your phone too.</div>` : ''}
    <div class="shelf-list">${s.shelf.map(f => `
      <div class="shelf-item">
        <span class="clip-kind">${icon('file', 11)}</span>
        <span class="grow"><span class="fname ellipsis" style="display:block">${escapeHtml(f.name)}</span><span class="fsize">${bytes(f.size)} · ${relativeTime(f.at)} ago</span></span>
        <button class="icon-btn" style="width:22px;height:22px" data-action="shelf-open" data-arg="${f.id}" aria-label="Open">${icon('external', 11)}</button>
        <button class="icon-btn" style="width:22px;height:22px" data-action="shelf-del" data-arg="${f.id}" aria-label="Remove">${icon('x', 10)}</button>
      </div>`).join('') || `<div class="hint">The shelf is empty.</div>`}</div>`;
}

function phoneView(s: AppState): string {
  const p = s.phone;
  return `<div class="qr-box">${p.qr ? p.qr : icon('qr', 96)}</div>
    ${p.running ? `<div class="url-line">${escapeHtml(p.url)}</div>
      <div class="hint">Scan the code with your phone camera, then send files or text both ways over your local network.</div>
      <div class="action-row"><button class="btn" data-action="phone-stop">${icon('power', 13)} Stop sharing</button></div>`
    : `<div class="hint">Starts a tiny local web page on your Wi-Fi. Nothing goes to the cloud.</div>
      <div class="action-row"><button class="btn primary" data-action="phone-start">${icon('phone', 13)} Start Phone Link</button></div>`}`;
}

function cloakView(s: AppState): string {
  return `<div class="empty" style="padding:16px">${icon('eye-off', 34)}<div class="title">${s.cloaked ? 'Cloak is on' : 'Cloak is off'}</div><div class="sub">The island blurs itself so nothing sensitive shows while you share your screen.</div></div>
    <div class="action-row"><button class="btn ${s.cloaked ? 'primary' : ''}" data-action="cloak">${icon(s.cloaked ? 'check' : 'eye-off', 13)} ${s.cloaked ? 'Turn off' : 'Turn on'}</button></div>
    <div class="hint">Hotkey <span class="kbd">Ctrl</span> + <span class="kbd">Alt</span> + <span class="kbd">H</span> · Esc clears it.</div>`;
}

function ringView(s: AppState): string {
  return `<div class="empty" style="padding:16px">${icon('zap', 34)}<div class="title">${s.config.ringLight ? 'Ring light is on' : 'Ring light is off'}</div><div class="sub">A warm glow around the edges of the display, for video calls in dim rooms.</div></div>
    <div class="action-row"><button class="btn ${s.config.ringLight ? 'primary' : ''}" data-action="ring">${icon(s.config.ringLight ? 'check' : 'zap', 13)} ${s.config.ringLight ? 'Turn off' : 'Turn on'}</button></div>
    <div class="hint">Works on every monitor. The glow is click-through, so it never blocks your apps.</div>`;
}

function screenshotView(s: AppState): string {
  return `<div class="empty" style="padding:16px">${icon('camera', 34)}<div class="title">Grab what's on screen</div><div class="sub">Saves a PNG into your Pictures folder and puts it on the clipboard path.</div></div>
    <div class="action-row"><button class="btn primary" data-action="screenshot">${icon('camera', 13)} Take screenshot</button></div>
    <div class="hint" data-live="shot-result">${escapeHtml(s.shot)}</div>`;
}
