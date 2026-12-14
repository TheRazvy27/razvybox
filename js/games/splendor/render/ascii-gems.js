import {
  isUltraQuality,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';
import { SPL_GEM_META } from '../data/cards.js';

const gemCache = new LRUCanvasCache();
onGfxQualityChange(() => gemCache.clear());

function makeGrid(cols, rows) {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ ch: ' ', color: '#475569' }))
  );
}

function putText(g, x, y, text, color) {
  const rows = g.length;
  const cols = g[0]?.length || 0;
  for (let i = 0; i < text.length; i++) {
    const cx = x + i;
    if (cx >= 0 && cx < cols && y >= 0 && y < rows) {
      g[y][cx] = { ch: text[i], color };
    }
  }
}

function drawFrame(g, borderCol) {
  const rows = g.length;
  const cols = g[0]?.length || 0;
  for (let x = 0; x < cols; x++) {
    const edge = x === 0 || x === cols - 1;
    g[0][x] = { ch: edge ? '+' : '=', color: borderCol };
    g[rows - 1][x] = { ch: edge ? '+' : '=', color: borderCol };
  }
  for (let y = 1; y < rows - 1; y++) {
    g[y][0] = { ch: '|', color: borderCol };
    g[y][cols - 1] = { ch: '|', color: borderCol };
  }
}

export function buildSplendorCardGrid(card, { affordable = false, goldNeeded = 0, ultra = isUltraQuality() } = {}) {
  const cols = ultra ? 28 : 14;
  const rows = ultra ? 20 : 10;
  const g = makeGrid(cols, rows);
  const meta = SPL_GEM_META[card.bonus] || SPL_GEM_META.DIAMOND;
  const borderCol = affordable ? '#4ade80' : meta.hex;
  drawFrame(g, borderCol);

  // Header: VP & Bonus Gem
  const vpStr = card.points > 0 ? `${card.points}VP` : '0VP';
  const hdr = ultra ? `${vpStr}  [${meta.name.toUpperCase()}]` : `${vpStr} ${meta.short}`;
  putText(g, 2, ultra ? 2 : 1, hdr.slice(0, cols - 4), meta.hex);

  // Faceted gem center
  const gemArt = ultra
    ? ['    /\\    ', '   /✦✦\\   ', '   \\✦✦/   ', '    \\/    ']
    : [' /✦\\ ', ' \\✦/ '];
  const sy = ultra ? 5 : 3;
  gemArt.forEach((line, i) => {
    putText(g, Math.floor((cols - line.length) / 2), sy + i, line, meta.hex);
  });

  // Cost lines
  const costEntries = Object.entries(card.cost).filter(([, v]) => v > 0);
  if (ultra) {
    let cy = 11;
    for (const [gName, amt] of costEntries) {
      const gm = SPL_GEM_META[gName];
      putText(g, 3, cy, `${gm.short}:${amt} ${gm.name}`, gm.hex);
      cy += 2;
    }
  } else {
    const compact = costEntries.map(([gName, amt]) => `${SPL_GEM_META[gName].short}${amt}`).join(' ');
    putText(g, 2, rows - 3, compact.slice(0, cols - 4), '#f8fafc');
  }

  if (affordable) {
    const badge = goldNeeded > 0 ? `[BUY ${goldNeeded}G]` : '[BUY]';
    putText(g, cols - badge.length - 2, rows - 2, badge, '#4ade80');
  }
  return g;
}

export function getCachedSplendorCardCanvas(card, { affordable = false, goldNeeded = 0, glow = true } = {}) {
  const ultra = isUltraQuality();
  const key = `SPL:${card.uid}:${affordable ? 1 : 0}:${goldNeeded}:${ultra ? '2x' : '1x'}:${glow ? 'G' : 'F'}`;
  let out = gemCache.get(key);
  if (out) return out;

  const cols = ultra ? 28 : 14;
  const rows = ultra ? 20 : 10;
  const cellW = ultra ? 5 : 10;
  const cellH = ultra ? 9 : 18;
  const grid = buildSplendorCardGrid(card, { affordable, goldNeeded, ultra });
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  out = rasterizeAsciiGridToCanvas(grid, cols, rows, cellW, cellH, glow, dpr);
  gemCache.set(key, out);
  return out;
}
