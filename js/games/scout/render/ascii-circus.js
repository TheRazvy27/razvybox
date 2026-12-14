import {
  isUltraQuality,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';

const circusCache = new LRUCanvasCache();
onGfxQualityChange(() => circusCache.clear());

const NUM_COLORS = {
  1: '#38bdf8',
  2: '#4ade80',
  3: '#facc15',
  4: '#fb923c',
  5: '#ff4d6d',
  6: '#e879f9',
  7: '#2dd4bf',
  8: '#a78bfa',
  9: '#f8fafc',
  10: '#fde047',
};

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

export function buildScoutCardGrid(card, { hidden = false, selected = false, ultra = isUltraQuality() } = {}) {
  const cols = ultra ? 20 : 10;
  const rows = ultra ? 26 : 13;
  const g = makeGrid(cols, rows);

  if (hidden || !card || card.hidden) {
    drawFrame(g, '#fb923c');
    for (let y = 2; y < rows - 2; y++) {
      for (let x = 2; x < cols - 2; x++) {
        g[y][x] = { ch: (x + y) % 2 === 0 ? '*' : ':', color: '#7c2d12' };
      }
    }
    const lbl = ultra ? 'SCOUT' : 'SCT';
    putText(g, Math.floor((cols - lbl.length) / 2), Math.floor(rows / 2), lbl, '#facc15');
    return g;
  }

  const topCol = NUM_COLORS[card.top] || '#f8fafc';
  const borderCol = selected ? '#facc15' : topCol;
  drawFrame(g, borderCol);

  // Top active number (bright)
  const topStr = `[ ${card.top} ]`;
  putText(g, Math.floor((cols - topStr.length) / 2), ultra ? 4 : 2, topStr, topCol);
  if (ultra) {
    putText(g, Math.floor((cols - 5) / 2), 6, '▲ TOP', topCol);
  }

  // Subtle divider
  const midY = Math.floor(rows / 2);
  for (let x = 2; x < cols - 2; x++) {
    g[midY][x] = { ch: x % 2 === 0 ? '-' : '·', color: '#334155' };
  }

  // Bottom inverted number (dimmed)
  const botStr = `(${card.bottom})`;
  putText(g, Math.floor((cols - botStr.length) / 2), rows - (ultra ? 5 : 3), botStr, '#64748b');
  return g;
}

export function getCachedScoutCardCanvas(card, { hidden = false, selected = false, glow = true } = {}) {
  const ultra = isUltraQuality();
  const key = hidden
    ? `SCT:BACK:${ultra ? '2x' : '1x'}`
    : `SCT:${card.top}:${card.bottom}:${selected ? 'S' : 'N'}:${ultra ? '2x' : '1x'}:${glow ? 'G' : 'F'}`;
  let out = circusCache.get(key);
  if (out) return out;

  const cols = ultra ? 20 : 10;
  const rows = ultra ? 26 : 13;
  const cellW = ultra ? 5 : 10;
  const cellH = ultra ? 7 : 14;
  const grid = buildScoutCardGrid(card, { hidden, selected, ultra });
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  out = rasterizeAsciiGridToCanvas(grid, cols, rows, cellW, cellH, glow && !hidden, dpr);
  circusCache.set(key, out);
  return out;
}
