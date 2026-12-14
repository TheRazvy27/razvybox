import {
  isUltraQuality,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';
import { IG_HAZARD_META } from '../engine/rules.js';

const templeCache = new LRUCanvasCache();
onGfxQualityChange(() => templeCache.clear());

function makeGrid(cols, rows) {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ ch: ' ', color: '#64748b' }))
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

function getHazardLines(hazardType) {
  switch (hazardType) {
    case 'SNAKES':
      return ['  ~oo~  /\\  ', ' ( == )<  > ', '  \\__/  \\/  '];
    case 'SPIDERS':
      return [' /\\/\\/\\/\\/\\ ', '  \\(XX)/    ', ' /\\/\\/\\/\\/\\ '];
    case 'MUMMY':
      return ['  .======.  ', '  |[◉][◉]|  ', '  |======|  '];
    case 'LAVA':
      return ['  /\\ /\\ /\\  ', ' ~~~~~~~~~~ ', ' ###########'];
    case 'BOULDER':
      return ['   .----.   ', '  / #### \\  ', '  \\______/  '];
    default:
      return ['   [ !! ]   '];
  }
}

export function buildIncanChamberGrid(entry, { ultra = isUltraQuality() } = {}) {
  const cols = ultra ? 28 : 14;
  const rows = ultra ? 16 : 8;
  const g = makeGrid(cols, rows);
  const { card, remainderGems, claimed } = entry;

  if (card.kind === 'TREASURE') {
    const borderCol = remainderGems > 0 ? '#facc15' : '#2dd4bf';
    drawFrame(g, borderCol);
    const title = ultra ? `TREASURE: ${card.value}` : `GEMS:${card.value}`;
    putText(g, Math.floor((cols - title.length) / 2), ultra ? 2 : 1, title, '#2dd4bf');

    const gemArt = ultra
      ? ['  ◆  ✦  ◆  ', ' ◆ ◆ ✦ ◆ ◆ ', '  ◆  ◆  ◆  ']
      : [' ◆ ✦ ◆ ', '  ◆ ◆  '];
    const sy = ultra ? 5 : 3;
    gemArt.forEach((line, i) => {
      const col = i % 2 === 0 ? '#ff4d6d' : '#facc15';
      putText(g, Math.floor((cols - line.length) / 2), sy + i * (ultra ? 2 : 1), line, col);
    });

    const remTxt = remainderGems > 0 ? `PATH: +${remainderGems}◆` : 'PATH: 0';
    putText(g, Math.floor((cols - remTxt.length) / 2), rows - (ultra ? 3 : 2), remTxt, remainderGems > 0 ? '#facc15' : '#64748b');
    return g;
  }

  if (card.kind === 'ARTIFACT') {
    drawFrame(g, claimed ? '#475569' : '#facc15');
    const title = ultra ? `ARTIFACT #${card.expeditionNum}` : `ART#${card.expeditionNum}`;
    putText(g, Math.floor((cols - title.length) / 2), ultra ? 2 : 1, title, claimed ? '#64748b' : '#facc15');
    const art = ultra ? ['   ✦ * ✦   ', '  [====✦]  ', `   ${card.value} GEMS   `] : [` ✦${card.value}G✦ `];
    const sy = ultra ? 6 : 3;
    art.forEach((line, i) => {
      putText(g, Math.floor((cols - line.length) / 2), sy + i * (ultra ? 2 : 1), line, claimed ? '#475569' : '#facc15');
    });
    if (claimed) {
      const cTxt = 'CLAIMED';
      putText(g, Math.floor((cols - cTxt.length) / 2), rows - 2, cTxt, '#4ade80');
    }
    return g;
  }

  // HAZARD
  const meta = IG_HAZARD_META[card.hazardType] || IG_HAZARD_META.SNAKES;
  drawFrame(g, '#ef4444');
  const hdr = ultra ? `! ${meta.name.toUpperCase()} !` : meta.name.slice(0, 10).toUpperCase();
  putText(g, Math.floor((cols - hdr.length) / 2), ultra ? 2 : 1, hdr, '#ef4444');
  const art = getHazardLines(card.hazardType);
  const sy = ultra ? 6 : 3;
  art.forEach((line, i) => {
    putText(g, Math.floor((cols - line.length) / 2), sy + i * (ultra ? 2 : 1), line, meta.color);
  });
  return g;
}

export function getCachedIncanChamberCanvas(entry, { glow = true } = {}) {
  const ultra = isUltraQuality();
  const c = entry.card;
  const key = `IG:${c.kind}:${c.value || c.hazardType}:${entry.remainderGems}:${entry.claimed ? 1 : 0}:${ultra ? '2x' : '1x'}:${glow ? 'G' : 'F'}`;
  let out = templeCache.get(key);
  if (out) return out;

  const cols = ultra ? 28 : 14;
  const rows = ultra ? 16 : 8;
  const cellW = ultra ? 6 : 12;
  const cellH = ultra ? 10 : 20;
  const grid = buildIncanChamberGrid(entry, { ultra });
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  out = rasterizeAsciiGridToCanvas(grid, cols, rows, cellW, cellH, glow, dpr);
  templeCache.set(key, out);
  return out;
}
