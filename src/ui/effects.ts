// Lightweight canvas effect engine. Every effect is a pure draw function of
// (time, size, accent), throttled to ~30fps and paused when the panel is not
// visible, so the island stays cheap even with an expensive effect selected.

export interface EffectDef {
  id: string;
  label: string;
  reactive?: boolean;
}

export const EFFECTS: EffectDef[] = [
  { id: 'off', label: 'None' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'waves', label: 'Waves', reactive: true },
  { id: 'synthwave', label: 'Synthwave' },
  { id: 'fireflies', label: 'Fireflies' },
  { id: 'holo', label: 'Holographic' },
  { id: 'topo', label: 'Topographic' },
  { id: 'nightsky', label: 'Night sky' },
  { id: 'ambient', label: 'Ambient', reactive: true },
  { id: 'visualizer', label: 'Visualizer', reactive: true },
  { id: 'midnight_liquid', label: 'Midnight Liquid' },
  { id: 'titanium', label: 'Liquid Titanium', reactive: true },
  { id: 'supernova', label: 'Supernova Horizon', reactive: true },
  { id: 'matrix', label: 'Cyber Matrix 3D' },
  { id: 'orrery', label: 'Celestial Orrery' },
  { id: 'prism', label: 'Prism Core', reactive: true },
];

export function effectLabel(id: string): string {
  return EFFECTS.find(e => e.id === id)?.label || 'None';
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
  if (!m) return [255, 138, 61];
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

type Draw = (c: CanvasRenderingContext2D, w: number, h: number, t: number, a: [number, number, number], playing: boolean) => void;

const rgba = (a: [number, number, number], alpha: number) => `rgba(${a[0]},${a[1]},${a[2]},${alpha})`;

const draws: Record<string, Draw> = {
  aurora(c, w, h, t, a) {
    c.fillStyle = '#05060a';
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const x = w * (0.3 + 0.3 * Math.sin(t * 0.12 + i * 1.7));
      const y = h * (0.35 + 0.25 * Math.cos(t * 0.09 + i * 2.1));
      const r = Math.max(w, h) * (0.4 + 0.1 * Math.sin(t * 0.2 + i));
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      const hue: [number, number, number] = i % 2 ? [46, 230, 176] : i === 2 ? [120, 108, 255] : a;
      g.addColorStop(0, rgba(hue, 0.16));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    c.globalCompositeOperation = 'source-over';
  },
  waves(c, w, h, t, a) {
    c.fillStyle = '#070a10';
    c.fillRect(0, 0, w, h);
    for (let l = 0; l < 4; l++) {
      c.beginPath();
      const amp = 14 + l * 9;
      for (let x = 0; x <= w; x += 6) {
        const y = h * 0.55 + Math.sin(x * 0.018 + t * (0.8 + l * 0.18) + l) * amp + Math.sin(x * 0.045 - t * 0.6) * 6;
        x === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
      }
      c.strokeStyle = l % 2 ? rgba(a, 0.26 - l * 0.045) : `rgba(130,180,255,${0.22 - l * 0.04})`;
      c.lineWidth = 1.1;
      c.stroke();
    }
  },
  synthwave(c, w, h, t) {
    const sky = c.createLinearGradient(0, 0, 0, h * 0.6);
    sky.addColorStop(0, '#160726');
    sky.addColorStop(1, '#43124f');
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h * 0.6);
    const sunY = h * 0.44;
    const g = c.createLinearGradient(0, sunY - 26, 0, sunY + 26);
    g.addColorStop(0, '#ffd36e');
    g.addColorStop(1, '#ff4f7b');
    c.save();
    c.beginPath();
    c.arc(w / 2, sunY, 26, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = g;
    c.fillRect(w / 2 - 30, sunY - 30, 60, 60);
    c.fillStyle = '#43124f';
    for (let i = 0; i < 5; i++) c.fillRect(w / 2 - 30, sunY + 2 + i * 6, 60, 1 + i * 0.7);
    c.restore();
    c.fillStyle = '#0a0512';
    c.fillRect(0, h * 0.6, w, h * 0.4);
    c.strokeStyle = 'rgba(255,90,170,0.30)';
    c.lineWidth = 1;
    for (let i = 0; i < 12; i++) {
      const y = h * 0.6 + Math.pow(i / 12, 1.8) * h * 0.4;
      c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke();
    }
    for (let i = -8; i <= 8; i++) {
      const x = w / 2 + i * 30 + Math.sin(t * 0.5) * 0;
      c.beginPath(); c.moveTo(w / 2 + (x - w / 2) * 0.2, h * 0.6); c.lineTo(x + (x - w / 2) * 1.4, h); c.stroke();
    }
  },
  fireflies(c, w, h, t, a) {
    c.fillStyle = '#040604';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const seed = i * 137.5;
      const x = (Math.sin(seed + t * 0.11 * (1 + (i % 3))) * 0.5 + 0.5) * w;
      const y = (Math.cos(seed * 1.3 + t * 0.08) * 0.5 + 0.5) * h;
      const r = 1 + (i % 3) * 0.5;
      const glow = c.createRadialGradient(x, y, 0, x, y, r * 6);
      const col: [number, number, number] = i % 4 === 0 ? a : [255, 226, 140];
      glow.addColorStop(0, rgba(col, 0.85 * (0.6 + 0.4 * Math.sin(t + i))));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = glow;
      c.beginPath(); c.arc(x, y, r * 6, 0, 7); c.fill();
      c.fillStyle = rgba(col, 0.9);
      c.beginPath(); c.arc(x, y, r * 0.8, 0, 7); c.fill();
    }
  },
  holo(c, w, h, t) {
    const g = c.createLinearGradient(0, 0, w, h);
    for (let i = 0; i <= 6; i++) {
      const hue = (t * 24 + i * 60) % 360;
      g.addColorStop(i / 6, `hsla(${hue}, 85%, 62%, 0.42)`);
    }
    c.fillStyle = '#0b0b12';
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'source-over';
  },
  topo(c, w, h, t, a) {
    c.fillStyle = '#040807';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = rgba([111, 227, 166], 0.18);
    c.lineWidth = 1;
    for (let i = 0; i < 14; i++) {
      c.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const y = h / 2 + Math.sin(x * 0.02 + i * 0.5 + t * 0.1) * (14 + i * 3) + Math.cos(x * 0.012 - t * 0.07 + i) * 9;
        x === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
      }
      c.stroke();
    }
    c.strokeStyle = rgba(a, 0.14);
    for (let i = 0; i < 5; i++) {
      c.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const y = h * 0.7 + Math.sin(x * 0.03 - i * 0.7 - t * 0.14) * (10 + i * 5);
        x === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
      }
      c.stroke();
    }
  },
  nightsky(c, w, h, t, a) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#101833');
    g.addColorStop(1, '#030409');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = ((i * 73.7) % w);
      const y = ((i * 41.3) % h);
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.7 + i));
      c.fillStyle = `rgba(255,255,255,${tw * 0.7})`;
      c.fillRect(x, y, i % 9 === 0 ? 1.6 : 1, i % 9 === 0 ? 1.6 : 1);
    }
    const mx = ((t * 40) % (w + 120)) - 60;
    const my = 20 + ((t * 10) % (h * 0.4));
    const mg = c.createLinearGradient(mx, my, mx + 46, my + 14);
    mg.addColorStop(0, rgba(a, 0.8));
    mg.addColorStop(1, 'rgba(255,255,255,0)');
    c.strokeStyle = mg;
    c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(mx, my); c.lineTo(mx + 46, my + 14); c.stroke();
  },
  ambient(c, w, h, t, a, playing) {
    c.fillStyle = '#08080c';
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    const beat = playing ? 1 + Math.sin(t * 2.4) * 0.08 : 1;
    for (let i = 0; i < 3; i++) {
      const x = w * (0.35 + 0.25 * Math.sin(t * 0.25 + i * 2.4));
      const y = h * (0.4 + 0.25 * Math.cos(t * 0.31 + i * 1.3));
      const r = Math.max(w, h) * (0.32 + 0.05 * Math.sin(t * 0.5 + i)) * beat;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, i === 0 ? rgba(a, 0.22) : i === 1 ? 'rgba(111,91,255,0.16)' : 'rgba(255,110,199,0.10)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    c.globalCompositeOperation = 'source-over';
  },
  visualizer(c, w, h, t, a, playing) {
    c.fillStyle = '#08070b';
    c.fillRect(0, 0, w, h);
    const n = Math.max(18, Math.floor(w / 8));
    for (let i = 0; i < n; i++) {
      const v = playing ? (0.18 + 0.82 * Math.abs(Math.sin(i * 0.8 + t * 3.1) * Math.sin(i * 0.23 - t * 1.7))) : 0.08;
      const bh = Math.max(2, v * h * 0.5);
      const x = (i + 0.5) * (w / n);
      const g = c.createLinearGradient(0, h - bh, 0, h);
      g.addColorStop(0, rgba(a, 0.9));
      g.addColorStop(1, rgba(a, 0.15));
      c.fillStyle = g;
      c.fillRect(x - 1.5, h - bh, 3, bh);
    }
    const g2 = c.createLinearGradient(0, 0, w, 0);
    g2.addColorStop(0, rgba(a, 0.12));
    g2.addColorStop(0.5, 'rgba(255,255,255,0.10)');
    g2.addColorStop(1, rgba(a, 0.12));
    c.fillStyle = g2;
    c.fillRect(0, 0, w, 1);
  },
  midnight_liquid(c, w, h, t, a) {
    c.fillStyle = '#05060c';
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const x = w * (0.5 + 0.33 * Math.sin(t * 0.17 + i * 1.9));
      const y = h * (0.5 + 0.3 * Math.cos(t * 0.13 + i * 2.3));
      const r = Math.max(w, h) * 0.3;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, i % 2 ? rgba(a, 0.12) : 'rgba(90,120,255,0.16)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    c.globalCompositeOperation = 'source-over';
  },
  titanium(c, w, h, t, a) {
    const g = c.createLinearGradient(0, 0, w, h);
    const off = (t * 40) % 360;
    for (let i = 0; i <= 5; i++) {
      const l = 18 + 44 * Math.abs(Math.sin((off + i * 72) * Math.PI / 180));
      g.addColorStop(i / 5, `hsl(${(off + i * 60) % 360} 8% ${l}%)`);
    }
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'overlay';
    c.fillStyle = rgba(a, 0.20);
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = 'rgba(255,255,255,0.10)';
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.ellipse(w / 2, h / 2, w * (0.3 + i * 0.1), h * (0.12 + i * 0.05), t * 0.2 + i, 0, 7);
      c.stroke();
    }
  },
  supernova(c, w, h, t, a) {
    c.fillStyle = '#040207';
    c.fillRect(0, 0, w, h);
    c.save();
    c.translate(w / 2, h / 2);
    for (let i = 0; i < 3; i++) {
      c.rotate(t * (0.1 + i * 0.05));
      const g = c.createRadialGradient(0, 0, 6, 0, 0, Math.max(w, h) * 0.5);
      g.addColorStop(0, 'rgba(255,220,150,0.0)');
      g.addColorStop(0.35, rgba(a, 0.10 + i * 0.03));
      g.addColorStop(0.55, 'rgba(255,120,90,0.05)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(0, 0, Math.max(w, h) * 0.48, Math.max(w, h) * 0.12, 0, 0, 7);
      c.fill();
    }
    const core = c.createRadialGradient(0, 0, 0, 0, 0, 46);
    core.addColorStop(0, 'rgba(0,0,0,1)');
    core.addColorStop(0.5, 'rgba(0,0,0,1)');
    core.addColorStop(0.6, 'rgba(255,214,150,0.42)');
    core.addColorStop(0.72, 'rgba(255,150,86,0.14)');
    core.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = core;
    c.beginPath(); c.arc(0, 0, 46, 0, 7); c.fill();
    c.restore();
  },
  matrix(c, w, h, t, a) {
    c.fillStyle = 'rgba(2,6,4,0.28)';
    c.fillRect(0, 0, w, h);
    c.font = '10px monospace';
    const cols = Math.floor(w / 14);
    for (let i = 0; i < cols; i++) {
      const speed = 20 + (i % 5) * 8;
      const y = ((t * speed + i * 37) % (h + 60)) - 30;
      const ch = '01アイウエオカキクケコｱｲｳｴｵ';
      for (let j = 0; j < 7; j++) {
        const yy = y - j * 12;
        if (yy < -12 || yy > h) continue;
        c.fillStyle = j === 0 ? '#c8ffdc' : `rgba(77,255,154,${0.55 - j * 0.06})`;
        c.fillText(ch[(i * 7 + j * 3) % ch.length], i * 14 + 3, yy);
      }
    }
  },
  orrery(c, w, h, t, a) {
    c.fillStyle = '#070604';
    c.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;
    const glow = c.createRadialGradient(cx, cy, 0, cx, cy, 40);
    glow.addColorStop(0, 'rgba(255,214,140,0.5)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(216,181,102,0.25)';
    c.lineWidth = 0.8;
    for (let i = 1; i <= 4; i++) {
      c.beginPath();
      c.ellipse(cx, cy, 18 + i * 13, (18 + i * 13) * 0.52, -0.35, 0, 7);
      c.stroke();
    }
    for (let i = 0; i < 4; i++) {
      const ang = t * (0.4 - i * 0.06) + i * 1.9;
      const rx = 31 + i * 13, ry = rx * 0.52;
      const x = cx + Math.cos(ang) * rx, y = cy + Math.sin(ang) * ry;
      c.fillStyle = i === 2 ? rgba(a, 0.9) : '#e8c877';
      c.beginPath(); c.arc(x, y, i === 2 ? 2.4 : 1.5, 0, 7); c.fill();
    }
    c.fillStyle = '#ffe6ac';
    c.beginPath(); c.arc(cx, cy, 3.4, 0, 7); c.fill();
  },
  prism(c, w, h, t, a) {
    c.fillStyle = '#07070d';
    c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    c.save();
    c.translate(w / 2, h * 0.62);
    for (let i = 0; i < 7; i++) {
      c.rotate((Math.PI * 2) / 7 + Math.sin(t * 0.2 + i) * 0.05);
      const g = c.createLinearGradient(0, 0, 0, -Math.max(w, h));
      g.addColorStop(0, `hsla(${(i * 52 + t * 20) % 360}, 90%, 65%, 0.35)`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(-14, -Math.max(w, h));
      c.lineTo(14, -Math.max(w, h));
      c.closePath();
      c.fill();
    }
    c.restore();
    c.globalCompositeOperation = 'source-over';
    const core = c.createRadialGradient(w / 2, h * 0.62, 0, w / 2, h * 0.62, 26);
    core.addColorStop(0, 'rgba(255,255,255,0.9)');
    core.addColorStop(0.3, rgba(a, 0.5));
    core.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = core;
    c.fillRect(0, 0, w, h);
  },
};

export interface EffectHandle {
  setPlaying(playing: boolean): void;
  setAccent(accent: string): void;
  destroy(): void;
}

/**
 * Paints a single frame of the real effect into a small canvas, so the picker
 * previews match exactly what the island will look like when selected.
 */
export function paintEffectPreview(canvas: HTMLCanvasElement, id: string, accent: string): void {
  const ctx = canvas.getContext('2d');
  const r = canvas.getBoundingClientRect();
  const w = r.width;
  const h = r.height;
  if (!ctx || !w || !h) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const draw = draws[id];
  if (draw) {
    draw(ctx, w, h, 2.4, hexToRgb(accent), true);
  } else {
    ctx.fillStyle = '#17171a';
    ctx.fillRect(0, 0, w, h);
  }
}

export function mountEffect(canvas: HTMLCanvasElement, id: string, accent: string, playing = false): EffectHandle {
  const draw = draws[id];
  const ctx = canvas.getContext('2d');
  const a = hexToRgb(accent);
  let isPlaying = playing;
  let running = true;
  let raf = 0;
  let last = 0;
  const start = performance.now();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  const frame = (now: number) => {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    if (now - last < (reduced ? 500 : 33)) return;
    last = now;
    if (!draw || !ctx) return;
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    ctx.clearRect(0, 0, r.width, r.height);
    draw(ctx, r.width, r.height, (now - start) / 1000, a, isPlaying);
  };
  raf = requestAnimationFrame(frame);

  const onVis = () => {
    if (document.hidden) { cancelAnimationFrame(raf); }
    else { last = 0; raf = requestAnimationFrame(frame); }
  };
  document.addEventListener('visibilitychange', onVis);

  return {
    setPlaying(p) { isPlaying = p; },
    setAccent(hex) { const rgb = hexToRgb(hex); a[0] = rgb[0]; a[1] = rgb[1]; a[2] = rgb[2]; },
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    },
  };
}
