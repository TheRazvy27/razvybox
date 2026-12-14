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
 */
export function rasterizeAsciiGridToCanvas(grid, cols, rows, cellW, cellH, glowMode = false, dpr = 1) {
  const is4x = isUltra4xQuality();
  let scale = Math.min(is4x ? 4 : 2, Math.max(1, is4x ? Math.max(2, dpr * 2) : dpr));
  // Cap any single canvas dimension <= 768px when 4x is active (REQ-GFX-012)
  if (is4x) {
    const maxRaw = Math.max(cols * cellW, rows * cellH);
    if (maxRaw * scale > 768) {
      scale = Math.max(1, 768 / maxRaw);
    }
  }
  const cw = Math.max(2, Math.round(cellW * scale));
  const chPx = Math.max(2, Math.round(cellH * scale));
  const pw = cols * cw;
  const ph = rows * chPx;

  const out = document.createElement('canvas');
  out.width = pw;
  out.height = ph;
  if (is4x) {
    out.style.width = `${Math.round(cols * cellW)}px`;
    out.style.height = `${Math.round(rows * cellH)}px`;
  }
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
