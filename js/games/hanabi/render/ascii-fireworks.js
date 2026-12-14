import {
  isUltraQuality,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';
import { HAN_COLOR_META } from '../engine/rules.js';

const fireworkCache = new LRUCanvasCache();
onGfxQualityChange(() => fireworkCache.clear());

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

export function buildHanabiCardGrid(card, { isSelf = false, ultra = isUltraQuality() } = {}) {
  const cols = ultra ? 28 : 14;
  const rows = ultra ? 20 : 10;
  const g = makeGrid(cols, rows);

  if (isSelf) {
    const kCol = card.knownColor ? HAN_COLOR_META[card.knownColor].hex : '#64748b';
    const kColName = card.knownColor ? HAN_COLOR_META[card.knownColor].name.toUpperCase() : '?';
    const kNum = card.knownNumber !== null ? String(card.knownNumber) : '?';
    drawFrame(g, kCol);

    const badge = ultra ? `[ ${kNum} | ${kColName} ]` : `[${kNum}|${card.knownColor ? HAN_COLOR_META[card.knownColor].short : '?'}]`;
    putText(g, Math.floor((cols - badge.length) / 2), ultra ? 3 : 2, badge, kCol);

    const art = ultra
      ? ['    .---.    ', '   (  ?  )   ', '    `---`    ', '   MYSTERY   ']
      : ['  ( ? )  ', ' MYSTERY '];
    const sy = ultra ? 7 : 4;
    art.forEach((line, i) => {
      putText(g, Math.floor((cols - line.length) / 2), sy + i * (ultra ? 2 : 1), line, kCol);
    });

    if (ultra && (card.notNumbers?.length || card.notColors?.length)) {
      const notStr = `!${card.notNumbers.join('')}${card.notColors.map((c) => HAN_COLOR_META[c].short).join('')}`;
      putText(g, Math.floor((cols - notStr.length) / 2), rows - 3, notStr.slice(0, cols - 4), '#475569');
    }
    return g;
  }

  const meta = HAN_COLOR_META[card.color] || HAN_COLOR_META.WHITE;
  drawFrame(g, meta.hex);
  const hdr = ultra ? `${meta.name.toUpperCase()} #${card.number}` : `${meta.short}#${card.number}`;
  putText(g, Math.floor((cols - hdr.length) / 2), ultra ? 2 : 1, hdr, meta.hex);

  const burst = ultra
    ? ['   \\  *  /   ', `  --✦(${card.number})✦--  `, '   /  *  \\   ', '  ✦ * ✦ * ✦  ']
    : [` *(${card.number})* `, '  ✦*✦  '];
  const sy = ultra ? 6 : 3;
  burst.forEach((line, i) => {
    putText(g, Math.floor((cols - line.length) / 2), sy + i * (ultra ? 2 : 1), line, meta.hex);
  });

  if (card.knownColor || card.knownNumber !== null) {
    const clueTag = `${card.knownNumber ?? '?'}|${card.knownColor ? HAN_COLOR_META[card.knownColor].short : '?'}`;
    putText(g, Math.floor((cols - clueTag.length) / 2), rows - (ultra ? 3 : 2), clueTag, '#facc15');
  }
  return g;
}

export function getCachedHanabiCardCanvas(card, { isSelf = false, glow = true } = {}) {
  const ultra = isUltraQuality();
  const key = isSelf
    ? `HAN:S:${card.knownColor || 'N'}:${card.knownNumber || 'N'}:${(card.notColors || []).join('')}:${(card.notNumbers || []).join('')}:${ultra ? '2x' : '1x'}:${glow ? 'G' : 'F'}`
    : `HAN:O:${card.color}:${card.number}:${card.knownColor || 'N'}:${card.knownNumber || 'N'}:${ultra ? '2x' : '1x'}:${glow ? 'G' : 'F'}`;
  let out = fireworkCache.get(key);
  if (out) return out;

  const cols = ultra ? 28 : 14;
  const rows = ultra ? 20 : 10;
  const cellW = ultra ? 5 : 10;
  const cellH = ultra ? 9 : 18;
  const grid = buildHanabiCardGrid(card, { isSelf, ultra });
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  out = rasterizeAsciiGridToCanvas(grid, cols, rows, cellW, cellH, glow, dpr);
  fireworkCache.set(key, out);
  return out;
}
