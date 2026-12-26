import { EFFECTS } from '../effects';
import { icon } from '../icons';
import type { AppState } from '../state';

const ACCENTS = ['#ff8a3d', '#5b8cff', '#3ee6b0', '#ff6ec7', '#9b7bff', '#ffc861'];

function row(ico: string, name: string, desc: string, control: string): string {
  return `<div class="set-row"><span class="ico">${icon(ico, 13)}</span><span class="txt"><span class="name">${name}</span><span class="desc" style="display:block">${desc}</span></span>${control}</div>`;
}

function toggle(key: string, on: boolean): string {
  return `<button class="switch" data-on="${on}" data-action="toggle" data-arg="${key}" aria-label="Toggle ${key}" aria-pressed="${on}"></button>`;
}

function aiChatSection(s: AppState): string {
  const c = s.config;
  const provider = c.aiProvider || 'openai';
  const key = (c.aiKeys?.[provider] || '');
  const model = c.aiModel || '';
  const customUrl = c.aiCustomUrl || '';
  const providers: { id: string; label: string }[] = [
    { id: 'openai', label: 'OpenAI' },
    { id: 'anthropic', label: 'Anthropic' },
    { id: 'gemini', label: 'Gemini' },
    { id: 'openrouter', label: 'OpenRouter' },
    { id: 'custom', label: 'Custom' },
  ];
  const modelPlaceholder = provider === 'openai' ? 'gpt-4o-mini'
    : provider === 'anthropic' ? 'claude-3-5-haiku-latest'
    : provider === 'gemini' ? 'gemini-1.5-flash'
    : provider === 'openrouter' ? 'openai/gpt-4o-mini'
    : 'model-name';
  const keyPlaceholder = provider === 'gemini' ? 'Paste your Gemini API key' : 'Paste your API key';
  return `<div class="section-label">AI Chat</div>
    <div class="set-group">
      <div class="set-row" style="display:block">
        <div class="row spread" style="margin-bottom:8px"><span class="name">Provider</span><span class="desc">Choose which AI to use</span></div>
        <div class="chip-row" style="justify-content:flex-start">
          ${providers.map(p => `<button class="chip ${provider === p.id ? 'active' : ''}" data-action="ai-provider" data-arg="${p.id}">${p.label}</button>`).join('')}
        </div>
      </div>
      <div class="set-row">
        <span class="ico">${icon('key', 13)}</span>
        <span class="txt"><span class="name">API key</span><span class="desc" style="display:block">Stored locally on this device.</span></span>
        <input type="password" value="${key.replace(/"/g, '&quot;')}" placeholder="${keyPlaceholder}" data-action="ai-key-input"
          style="width:150px;background:rgba(255,255,255,.07);border:0;border-radius:8px;padding:5px 8px;font-size:10px;outline:none;text-align:right" />
      </div>
      <div class="set-row">
        <span class="ico">${icon('sparkles', 13)}</span>
        <span class="txt"><span class="name">Model</span><span class="desc" style="display:block">Leave empty for the default.</span></span>
        <input value="${model.replace(/"/g, '&quot;')}" placeholder="${modelPlaceholder}" data-action="ai-model-input"
          style="width:150px;background:rgba(255,255,255,.07);border:0;border-radius:8px;padding:5px 8px;font-size:10px;outline:none;text-align:right" />
      </div>
      ${provider === 'custom' ? `<div class="set-row">
        <span class="ico">${icon('link', 13)}</span>
        <span class="txt"><span class="name">Custom endpoint</span><span class="desc" style="display:block">OpenAI-compatible base URL.</span></span>
        <input value="${customUrl.replace(/"/g, '&quot;')}" placeholder="https://api.example.com/v1" data-action="ai-custom-url-input"
          style="width:150px;background:rgba(255,255,255,.07);border:0;border-radius:8px;padding:5px 8px;font-size:10px;outline:none;text-align:right" />
      </div>` : ''}
      <div class="hint" style="padding:0 4px 2px">Your key is saved locally in Aura's config and sent only to the provider you select.</div>
    </div>`;
}

export function renderSettings(s: AppState): string {
  const c = s.config;
  return `<div class="view settings-view">
    <div class="section-label">Appearance</div>
    <div class="set-group">
      ${row('layers', 'Material', 'Solid is opaque, Glass is translucent, Liquid adds depth.', `
        <div class="segmented">
          ${(['solid', 'glass', 'liquid'] as const).map(g => `<button class="${c.glass === g ? 'active' : ''}" data-action="glass" data-arg="${g}">${g[0].toUpperCase() + g.slice(1)}</button>`).join('')}
        </div>`)}
      <div class="set-row" style="display:block">
        <div class="row spread" style="margin-bottom:8px"><span class="name">Island effect</span><span class="desc">${EFFECTS.find(e => e.id === c.effect)?.label || 'None'}</span></div>
        <div class="effect-grid">
          ${EFFECTS.map(e => `<button class="effect-tile ${c.effect === e.id ? 'active' : ''}" data-action="effect" data-arg="${e.id}" title="${e.label}">
            <canvas class="swatch" data-fx-preview="${e.id}"></canvas>
            <span class="label">${e.label}</span>
          </button>`).join('')}
        </div>
      </div>
      <div class="set-row">
        <span class="ico">${icon('palette', 13)}</span>
        <span class="txt"><span class="name">Accent</span><span class="desc" style="display:block">Tints buttons, bars and effects.</span></span>
        <div class="row" style="gap:5px">
          ${ACCENTS.map(a => `<button style="width:16px;height:16px;border-radius:50%;background:${a};box-shadow:${c.accent === a ? '0 0 0 2px #0b0b0d, 0 0 0 3.5px ' + a : 'inset 0 0 0 1px rgba(255,255,255,.25)'}" data-action="accent" data-arg="${a}" aria-label="Accent ${a}"></button>`).join('')}
        </div>
      </div>
      ${row('music', 'Album colours', 'Tint the island with the colours of the playing cover art.', toggle('matchArtColor', c.matchArtColor))}
    </div>

    <div class="section-label">Behaviour</div>
    <div class="set-group">
      ${row('hand', 'Hover to open', 'Peek at the media controls when the pointer rests on the notch.', toggle('hoverOpen', c.hoverOpen))}
      ${row('panel-top', 'Edge line', 'Rest as a thin line at the top of the screen.', toggle('edgeLine', c.edgeLine))}
      ${row('maximize', 'Edge peek', 'With Edge line, pointing at it shows the small notch.', toggle('edgePeek', c.edgePeek))}
      ${row('monitor', 'Every monitor', 'Place an island on each display.', toggle('multiMonitor', c.multiMonitor))}
      ${row('grip', 'Always on top', 'Keep the island above other windows.', toggle('alwaysOnTop', c.alwaysOnTop))}
      ${row('power', 'Start with the system', 'Launch Aura Island when you sign in.', toggle('autostart', c.autostart))}
      ${row('bell', 'Quiet mode', 'Silence island toasts and sounds while agents work.', toggle('quiet', c.quiet))}
    </div>

    <div class="section-label">Tools</div>
    <div class="set-group">
      ${row('clipboard', 'Clipboard History', 'Saved text clips, links, colors and one-click re-copy.', toggle('clipboard', c.clipboard))}
      ${row('folder', 'Drop Shelf', 'Park files in the notch, with Phone Link transfer.', toggle('shelf', c.shelf))}
      ${row('phone', 'Phone Link', 'Scan a code to send files and text over Wi-Fi.', toggle('phoneLink', c.phoneLink))}
      ${row('download', 'Download Progress', 'An arrow while files are downloading.', toggle('downloads', c.downloads))}
      ${row('bot', 'AI Agent Alerts', 'Working state, completions and approvals from local agents.', toggle('agentNotifications', c.agentNotifications))}
      ${row('message', 'AI Chat', 'Chat with an AI from the notch using your own API key.', toggle('aiChat', c.aiChat))}
      ${row('zap', 'Ring Light', 'Warm edge glow for video calls.', toggle('ringLight', c.ringLight))}
    </div>

    ${c.aiChat ? aiChatSection(s) : ''}

    <div class="section-label">Weather</div>
    <div class="set-group">
      ${row('sun', 'Show weather', 'Temperature in the notch and a card on Home.', toggle('showWeather', c.showWeather))}
      <div class="set-row">
        <span class="ico">${icon('search', 13)}</span>
        <span class="txt"><span class="name">City</span><span class="desc" style="display:block">Leave empty to detect from your network.</span></span>
        <input value="${c.weatherCity.replace(/"/g, '&quot;')}" placeholder="Auto" data-action="city-input"
          style="width:92px;background:rgba(255,255,255,.07);border:0;border-radius:8px;padding:5px 8px;font-size:10px;outline:none;text-align:right" />
      </div>
    </div>

    <div class="section-label">Updates</div>
    <div class="set-group">
      <div class="set-row">
        <span class="ico">${icon('refresh', 13)}</span>
        <span class="txt"><span class="name">Aura Island v${s.update?.current || __APP_VERSION__}</span><span class="desc" style="display:block">${s.update?.available ? `v${s.update.latest} is available on GitHub` : 'You are up to date'}</span></span>
        ${s.update?.available
          ? `<button class="btn small accent" data-action="open-update">Get v${s.update.latest}</button>`
          : `<button class="btn small" data-action="check-update">Check</button>`}
      </div>
    </div>

    <div class="about">
      <div class="logo">Aura <span>Island</span></div>
      <div>v${__APP_VERSION__}</div>
    </div>
  </div>`;
}
