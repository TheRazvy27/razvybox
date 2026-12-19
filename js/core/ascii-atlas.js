/**
 * Shared Pre-Baked Monospace Glyph Atlas, Lazy LRU Offscreen Cache & Adaptive Graphics Quality
 * SDD-08 §1 (REQ-GFX-001..004)
 */

export const GFX_QUALITY_KEY = 'gamebox_gfx_quality';

const ATLAS_CHARS =
  ` .,:;'"-_=~+*xoO08#H@M%\\/|[](){}^v<>?!✦▲◆●$`;

const FONT_FAMILY =
  '"SF Mono", "JetBrains Mono", "Cascadia Mono", "Consolas", "Menlo", "DejaVu Sans Mono", "Roboto Mono", monospace';

const listeners = new Set();
const registeredCaches = new Set();

export function isMobileViewport() {
  return typeof window !== 'undefined' && window.innerWidth <= 900;
}

export function getDefaultGfxQuality() {
  if (isMobileViewport()) {
    return 'standard';
  }
  return 'ultra';
}

export function getGfxQuality() {
  try {
    const saved = localStorage.getItem(GFX_QUALITY_KEY);
    if (saved === 'ultra4x') return isMobileViewport() ? 'ultra' : 'ultra4x';
    if (saved === 'ultra' || saved === 'standard') return saved;
  } catch {
    // ignore
  }
  return getDefaultGfxQuality();
}

export function isUltraQuality() {
  return getGfxQuality() !== 'standard';
}

export function isUltra4xQuality() {
  return getGfxQuality() === 'ultra4x';
}

export function getQualityTier() {
  const q = getGfxQuality();
  if (q === 'ultra4x') return 4;
  if (q === 'ultra') return 2;
  return 1;
}

export function getGfxLabel(compact = false) {
  const q = getGfxQuality();
  if (q === 'ultra4x') return compact ? '4× EXP' : 'GFX: Ultra 4× (Exp)';
  if (q === 'ultra') return compact ? '2×' : (isMobileViewport() ? 'GFX: Ultra 2× (Exp)' : 'GFX: Ultra 2×');
  return compact ? '1×' : 'GFX: Std 1×';
}

export function setGfxQuality(quality) {
  let q = quality === 'standard' ? 'standard' : quality === 'ultra4x' ? 'ultra4x' : 'ultra';
  if (q === 'ultra4x' && isMobileViewport()) q = 'ultra';
  try {
    localStorage.setItem(GFX_QUALITY_KEY, q);
  } catch {
    // ignore
  }
  for (const cache of registeredCaches) {
    try { cache.clear(); } catch { /* ignore */ }
  }
  for (const fn of listeners) {
    try { fn(q); } catch { /* ignore */ }
  }
  return q;
}

export function toggleGfxQuality() {
  const q = getGfxQuality();
  if (isMobileViewport()) {
    return setGfxQuality(q === 'standard' ? 'ultra' : 'standard');
  }
  if (q === 'standard') return setGfxQuality('ultra');
  if (q === 'ultra') return setGfxQuality('ultra4x');
  return setGfxQuality('standard');
}

export function onGfxQualityChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Lazy LRU Offscreen Canvas Cache (max 180 on Desktop, 90 on Mobile).
 */
export class LRUCanvasCache {
  constructor() {
    this.map = new Map();
    registeredCaches.add(this);
  }

  getMaxEntries() {
    if (isUltra4xQuality()) return 64;
    if (isMobileViewport()) return 90;
    return 180;
  }

  get(key) {
    const val = this.map.get(key);
    if (!val) return null;
    // Refresh recency
    this.map.delete(key);
    this.map.set(key, val);
    return val;
  }

  set(key, canvas) {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.getMaxEntries()) {
      const oldestKey = this.map.keys().next().value;
      this.map.delete(oldestKey);
    }
    this.map.set(key, canvas);
  }

  clear() {
    this.map.clear();
  }
}

// Pre-baked alpha mask cache keyed by `${cellW}x${cellH}`
const atlasMaskCache = new Map();

function getGlyphAtlasMasks(cellW, cellH) {
  const key = `${cellW}x${cellH}`;
  const existing = atlasMaskCache.get(key);
  if (existing) return existing;

  const glyphs = new Map();
  const c = document.createElement('canvas');
  c.width = cellW;
  c.height = cellH;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const fontSize = Math.max(7, Math.round(cellH * 0.82));
  ctx.font = `bold ${fontSize}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const bakeChar = (ch) => {
    ctx.clearRect(0, 0, cellW, cellH);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(ch, cellW * 0.5, cellH * 0.54);
    const data = ctx.getImageData(0, 0, cellW, cellH).data;
    const alpha = new Uint8Array(cellW * cellH);
    for (let i = 0; i < alpha.length; i++) {
      alpha[i] = data[i * 4 + 3];
    }
    glyphs.set(ch, alpha);
    return alpha;
  };

  for (let i = 0; i < ATLAS_CHARS.length; i++) {
    bakeChar(ATLAS_CHARS[i]);
  }
  atlasMaskCache.set(key, { glyphs, bakeChar });
  return { glyphs, bakeChar };
}

const rgbParseCache = new Map();
export function parseCssColorRgb(color) {
  const cached = rgbParseCache.get(color);
  if (cached) return cached;
  let r = 226; let g = 232; let b = 240;
  if (color.startsWith('#')) {
    const hex = color.slice(1);
    if (hex.length === 6) {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    } else if (hex.length === 3) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
    }
  } else if (color.startsWith('rgb')) {
    const m = color.match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (m) {
      r = Number(m[1]);
      g = Number(m[2]);
      b = Number(m[3]);
    }
  }
  const res = [r, g, b];
  if (rgbParseCache.size < 2048) rgbParseCache.set(color, res);
  return res;
}

/**
 * Rasterize a 2D grid[rows][cols] of { ch, color } onto an offscreen canvas
 * using the pre-baked glyph alpha atlas (zero per-cell fillText() calls).
 * Always locks CSS display size (REQ-REV-001) so 1x/2x/4x never stretch layouts.
 */
export function rasterizeAsciiGridToCanvas(grid, cols, rows, cellW, cellH, glowMode = false, dpr = 1, opts = {}) {
  const tier = getQualityTier();
  const cssW = Math.round(opts.cssW ?? cols * cellW);
  const cssH = Math.round(opts.cssH ?? rows * cellH);
  let scale = tier === 4 ? Math.max(3, dpr * 2) : tier === 2 ? Math.max(2, dpr) : Math.max(1, Math.min(2, dpr));
  // Cap any single canvas dimension <= 768px for VRAM safety (REQ-GFX-012)
  const maxRaw = Math.max(cols * cellW, rows * cellH);
  if (maxRaw * scale > 768) {
    scale = Math.max(1, 768 / maxRaw);
  }
  const cw = Math.max(2, Math.round(cellW * scale));
  const chPx = Math.max(2, Math.round(cellH * scale));
  const pw = cols * cw;
  const ph = rows * chPx;

  const out = document.createElement('canvas');
  out.width = pw;
  out.height = ph;
  out.style.width = `${cssW}px`;
  out.style.height = `${cssH}px`;
  out.dataset.gfxTier = String(getQualityTier());
  out.dataset.asciiCols = String(cols);
  out.dataset.asciiRows = String(rows);
  const ctx = out.getContext('2d');

  const { glyphs, bakeChar } = getGlyphAtlasMasks(cw, chPx);
  const imgData = ctx.createImageData(pw, ph);
  const buf = imgData.data;

  // Fill pitch-black #04060a background
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = 4;
    buf[i + 1] = 6;
    buf[i + 2] = 10;
    buf[i + 3] = 255;
  }

  for (let r = 0; r < rows; r++) {
    const rowArr = grid[r];
    const baseY = r * chPx;
    for (let c = 0; c < cols; c++) {
      const cell = rowArr[c];
      if (!cell || cell.ch === ' ') continue;
      let mask = glyphs.get(cell.ch);
      if (!mask) mask = bakeChar(cell.ch);
      const [cr, cg, cb] = cell.rgb || parseCssColorRgb(cell.color);
      const baseX = c * cw;

      for (let py = 0; py < chPx; py++) {
        const dstRow = (baseY + py) * pw;
        const srcRow = py * cw;
        for (let px = 0; px < cw; px++) {
          const a = mask[srcRow + px];
          if (a === 0) continue;
          const di = (dstRow + baseX + px) * 4;
          if (a >= 245) {
            buf[di] = cr;
            buf[di + 1] = cg;
            buf[di + 2] = cb;
          } else {
            const t = a / 255;
            const inv = 1 - t;
            buf[di] = (cr * t + buf[di] * inv) | 0;
            buf[di + 1] = (cg * t + buf[di + 1] * inv) | 0;
            buf[di + 2] = (cb * t + buf[di + 2] * inv) | 0;
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // Fast single-pass phosphor bloom in glowMode
  if (glowMode) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.22;
    ctx.drawImage(out, -1, 0);
    ctx.drawImage(out, 1, 0);
    ctx.restore();
  }

  return out;
}

const DEFAULT_SCENE_RAMP = ' .,:;-=+*xoO#%@';

/**
 * Two-Layer Procedural Scene-to-ASCII Pipeline (SDD-19 REQ-REV-001..005).
 * Layer 1: Supersampled procedural artwork quantized into shaded colored ASCII glyphs
 *          at true density scaling (1x -> 2x -> 4x) inside a FIXED CSS display box.
 * Layer 2: Crisp post-quantization vector/text readability overlays (badges, banners, frames).
 */
export function rasterizeSceneToAsciiCanvas({
  cssW,
  cssH,
  baseCols = 22,
  baseRows = 16,
  drawScene,
  drawOverlay = null,
  glowMode = false,
  ramp = DEFAULT_SCENE_RAMP,
  bgRgb = [4, 6, 10],
}) {
  const tier = getQualityTier();
  const cols = Math.max(8, Math.round(baseCols * tier));
  const rows = Math.max(6, Math.round(baseRows * tier));

  // Scale backing resolution with tier while keeping max dimension <= 768px (VRAM safety)
  let scale = tier;
  const maxDim = Math.max(cssW, cssH);
  if (maxDim * scale > 768) {
    scale = Math.max(1, 768 / maxDim);
  }
  const pw = Math.max(cols * 2, Math.round(cssW * scale));
  const ph = Math.max(rows * 2, Math.round(cssH * scale));
  const cw = Math.max(2, Math.floor(pw / cols));
  const chPx = Math.max(2, Math.floor(ph / rows));
  const actualW = cols * cw;
  const actualH = rows * chPx;

  // 1. Render procedural scene into supersampled 2x buffer
  const sw = cols * 2;
  const sh = rows * 2;
  const src = document.createElement('canvas');
  src.width = sw;
  src.height = sh;
  const sctx = src.getContext('2d', { willReadFrequently: true });
  sctx.fillStyle = `rgb(${bgRgb[0]},${bgRgb[1]},${bgRgb[2]})`;
  sctx.fillRect(0, 0, sw, sh);
  if (drawScene) drawScene(sctx, sw, sh, tier);

  const srcData = sctx.getImageData(0, 0, sw, sh).data;

  // 2. Quantize each 2x2 super-cell into an ASCII glyph + boosted vibrant color
  const out = document.createElement('canvas');
  out.width = actualW;
  out.height = actualH;
  out.style.width = `${Math.round(cssW)}px`;
  out.style.height = `${Math.round(cssH)}px`;
  out.dataset.gfxTier = String(tier);
  out.dataset.asciiCols = String(cols);
  out.dataset.asciiRows = String(rows);
  const ctx = out.getContext('2d');

  const { glyphs, bakeChar } = getGlyphAtlasMasks(cw, chPx);
  const imgData = ctx.createImageData(actualW, actualH);
  const buf = imgData.data;

  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = bgRgb[0];
    buf[i + 1] = bgRgb[1];
    buf[i + 2] = bgRgb[2];
    buf[i + 3] = 255;
  }

  const rampLen = ramp.length;
  for (let r = 0; r < rows; r++) {
    const sy0 = r * 2;
    const baseY = r * chPx;
    for (let c = 0; c < cols; c++) {
      const sx0 = c * 2;
      let tr = 0;
      let tg = 0;
      let tb = 0;
      for (let dy = 0; dy < 2; dy++) {
        const rowOff = (sy0 + dy) * sw;
        for (let dx = 0; dx < 2; dx++) {
          const idx = (rowOff + sx0 + dx) * 4;
          tr += srcData[idx];
          tg += srcData[idx + 1];
          tb += srcData[idx + 2];
        }
      }
      const ar = tr >> 2;
      const ag = tg >> 2;
      const ab = tb >> 2;
      const lum = (0.299 * ar + 0.587 * ag + 0.114 * ab) / 255;
      if (lum < 0.055) continue;

      const ri = Math.min(rampLen - 1, Math.max(1, Math.floor(lum * rampLen)));
      const ch = ramp[ri];
      if (ch === ' ') continue;

      let mask = glyphs.get(ch);
      if (!mask) mask = bakeChar(ch);

      // Gently boost saturation/brightness so colored ASCII pops on #04060a
      const boost = 1.15;
      const cr = Math.min(255, (ar * boost) | 0);
      const cg = Math.min(255, (ag * boost) | 0);
      const cb = Math.min(255, (ab * boost) | 0);
      const baseX = c * cw;

      for (let py = 0; py < chPx; py++) {
        const dstRow = (baseY + py) * actualW;
        const srcRow = py * cw;
        for (let px = 0; px < cw; px++) {
          const a = mask[srcRow + px];
          if (a === 0) continue;
          const di = (dstRow + baseX + px) * 4;
          if (a >= 245) {
            buf[di] = cr;
            buf[di + 1] = cg;
            buf[di + 2] = cb;
          } else {
            const t = a / 255;
            const inv = 1 - t;
            buf[di] = (cr * t + buf[di] * inv) | 0;
            buf[di + 1] = (cg * t + buf[di + 1] * inv) | 0;
            buf[di + 2] = (cb * t + buf[di + 2] * inv) | 0;
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  if (glowMode) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.22;
    ctx.drawImage(out, -1, 0);
    ctx.drawImage(out, 1, 0);
    ctx.restore();
  }

  // 3. Layer 2: Crisp Readability Overlays (post-quantization)
  if (drawOverlay) {
    ctx.save();
    drawOverlay(ctx, actualW, actualH, actualW / cssW, tier);
    ctx.restore();
  }

  return out;
}

export function drawOverlayPill(ctx, x, y, w, h, {
  bg = 'rgba(4, 6, 10, 0.9)',
  border = '#38bdf8',
  radius = 4,
  lineWidth = 1.5,
} = {}) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fillStyle = bg;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawOverlayBadge(ctx, text, x, y, {
  fontSize = 14,
  color = '#f8fafc',
  bg = 'rgba(4, 6, 10, 0.92)',
  border = '#38bdf8',
  align = 'left',
  padX = 6,
  padY = 3,
  lineWidth = 1.5,
} = {}) {
  ctx.save();
  ctx.font = `bold ${Math.round(fontSize)}px ${FONT_FAMILY}`;
  const metrics = ctx.measureText(text);
  const w = metrics.width + padX * 2;
  const h = fontSize + padY * 2;
  const bx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  drawOverlayPill(ctx, bx, y, w, h, { bg, border, radius: Math.max(3, fontSize * 0.25), lineWidth });
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + w / 2, y + h / 2 + fontSize * 0.04);
  ctx.restore();
  return { x: bx, y, w, h };
}

export function drawOverlayBanner(ctx, text, pw, y, {
  fontSize = 12,
  color = '#f8fafc',
  bg = 'rgba(4, 6, 10, 0.92)',
  border = '#38bdf8',
  h = null,
  marginX = 6,
  lineWidth = 1.5,
} = {}) {
  const bh = h ?? Math.round(fontSize * 1.65);
  const bw = Math.max(20, pw - marginX * 2);
  drawOverlayPill(ctx, marginX, y, bw, bh, { bg, border, radius: Math.max(3, bh * 0.2), lineWidth });
  ctx.save();
  ctx.font = `bold ${Math.round(fontSize)}px ${FONT_FAMILY}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, pw / 2, y + bh / 2 + fontSize * 0.04, bw - 8);
  ctx.restore();
}

export function drawCardFrame(ctx, pw, ph, {
  borderColor = '#38bdf8',
  accentColor = null,
  tier = 1,
  warningStripes = false,
  scale = 1,
} = {}) {
  ctx.save();
  const lw = Math.max(1.5, 1.8 * scale);
  const pad = Math.max(2, 2.5 * scale);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = lw;
  ctx.strokeRect(pad, pad, pw - pad * 2, ph - pad * 2);

  if (tier >= 2) {
    const innerPad = pad + Math.max(2.5, 3.2 * scale);
    ctx.strokeStyle = accentColor || borderColor;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = Math.max(1, 1 * scale);
    ctx.strokeRect(innerPad, innerPad, pw - innerPad * 2, ph - innerPad * 2);
    ctx.globalAlpha = 1;
  }

  if (warningStripes) {
    ctx.fillStyle = borderColor;
    const stripeH = Math.max(3, 4 * scale);
    const step = Math.max(6, 9 * scale);
    for (let sx = pad; sx < pw - pad - step / 2; sx += step) {
      ctx.fillRect(sx, pad, step * 0.45, stripeH);
      ctx.fillRect(sx, ph - pad - stripeH, step * 0.45, stripeH);
    }
  }
  ctx.restore();
}
