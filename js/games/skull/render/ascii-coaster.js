import {
  isUltraQuality,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';

export const COASTER_WORLD_W = 220;
export const COASTER_WORLD_H = 220;

const coasterCache = new LRUCanvasCache();
onGfxQualityChange(() => coasterCache.clear());

export function clearSkullCoasterCache() {
  coasterCache.clear();
}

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

function drawHexMedallion(g, ringColor, innerColor) {
  const rows = g.length;
  const cols = g[0]?.length || 0;
  const cx = (cols - 1) / 2;
  const cy = (rows - 1) / 2;
  const rx = cols * 0.45;
  const ry = rows * 0.44;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      const d = Math.hypot(dx, dy);
      if (d >= 0.88 && d <= 1.0) {
        g[y][x] = {
          ch: Math.abs(dx) > 0.7 ? '|' : Math.abs(dy) > 0.7 ? '=' : '*',
          color: ringColor,
        };
      } else if (d >= 0.78 && d < 0.88) {
        g[y][x] = { ch: ':', color: innerColor };
      }
    }
  }
}

export function buildSkullCoasterGrid(kind, opts = {}) {
  const ultra = opts.ultra ?? isUltraQuality();
  const cols = ultra ? 44 : 22;
  const rows = ultra ? 24 : 12;
  const g = makeGrid(cols, rows);
  const playerColor = opts.playerColor || '#f59e0b';
  const hasRosePoint = !!opts.hasRosePoint;

  if (kind === 'EMPTY') {
    drawHexMedallion(g, hasRosePoint ? '#f472b6' : playerColor, '#334155');
    const lbl = hasRosePoint ? '★ ROSE MAT ★' : 'COASTER MAT';
    putText(g, Math.floor((cols - lbl.length) / 2), Math.floor(rows / 2), lbl, hasRosePoint ? '#f472b6' : '#64748b');
    return g;
  }

  if (kind === 'BACK') {
    drawHexMedallion(g, hasRosePoint ? '#f472b6' : '#d97706', '#78350f');
    const cy = Math.floor(rows / 2);
    for (let y = 3; y < rows - 3; y++) {
      for (let x = 6; x < cols - 6; x++) {
        const dx = (x - (cols - 1) / 2) / (cols * 0.45);
        const dy = (y - (rows - 1) / 2) / (rows * 0.44);
        if (Math.hypot(dx, dy) < 0.72) {
          g[y][x] = {
            ch: (x + y) % 2 === 0 ? '✦' : '.',
            color: (x + y) % 3 === 0 ? '#f59e0b' : '#92400e',
          };
        }
      }
    }
    const lbl = ultra ? '[ SEALED DISC ]' : '[SEALED]';
    putText(g, Math.floor((cols - lbl.length) / 2), cy, lbl, '#facc15');
    return g;
  }

  if (kind === 'FLOWER') {
    drawHexMedallion(g, '#4ade80', '#166534');
    const flowerArt = ultra
      ? [
          '       _.-✦-._       ',
          '    .-*  ✿✿✿  *-.    ',
          '   /  ✿ (✿✦✿) ✿  \\   ',
          '  |  ✿✿ (\\|/) ✿✿  |  ',
          '   \\  ✿  /|\\  ✿  /   ',
          '    `-.  \\|/  .-`    ',
          '       `-._.-`       ',
          '     ~ FLOWER ~      ',
        ]
      : [
          '  .-✿-.  ',
          ' ✿(✦✿✦)✿ ',
          '  `-|-`  ',
          '  FLOWER ',
        ];
    const sy = Math.floor((rows - flowerArt.length) / 2);
    flowerArt.forEach((line, i) => {
      const x = Math.floor((cols - line.length) / 2);
      for (let j = 0; j < line.length; j++) {
        const c = line[j];
        if (c === ' ') continue;
        let col = '#4ade80';
        if (c === '✿' || c === '*') col = '#f472b6';
        else if (c === '✦') col = '#facc15';
        putText(g, x + j, sy + i, c, col);
      }
    });
    return g;
  }

  // SKULL
  drawHexMedallion(g, '#ef4444', '#7f1d1d');
  const skullArt = ultra
    ? [
        '     .---------.     ',
        '   .\'   _   _   \'.   ',
        '  /   ( X ) ( X )  \\ ',
        ' |       / \\       | ',
        ' |      (___)      | ',
        '  \\  | | | | | |  /  ',
        '   \'.|_|_|_|_|_|.\'   ',
        '     !! SKULL !!     ',
      ]
    : [
        '  .-----.  ',
        ' / X   X \\ ',
        ' |  /_\\  | ',
        '  \\|_|_|/  ',
        '   SKULL   ',
      ];
  const sy = Math.floor((rows - skullArt.length) / 2);
  skullArt.forEach((line, i) => {
    const x = Math.floor((cols - line.length) / 2);
    for (let j = 0; j < line.length; j++) {
      const c = line[j];
      if (c === ' ') continue;
      let col = '#f8fafc';
      if (c === 'X' || c === '!') col = '#ef4444';
      else if (c === '|' || c === '_') col = '#fca5a5';
      putText(g, x + j, sy + i, c, col);
    }
  });
  return g;
}

export function getCachedCoasterCanvas(kind, opts = {}) {
  const ultra = opts.ultra ?? isUltraQuality();
  const hasRose = !!opts.hasRosePoint;
  const color = opts.playerColor || '#f59e0b';
  const glow = opts.glow ?? true;
  const key = `SKL:${kind}:${ultra ? '2x' : '1x'}:${hasRose ? 'R' : 'N'}:${kind === 'EMPTY' ? color : 'C'}:${glow ? 'G' : 'F'}`;
  let c = coasterCache.get(key);
  if (c) return c;
  const cols = ultra ? 44 : 22;
  const rows = ultra ? 24 : 12;
  const cellW = ultra ? 5 : 10;
  const cellH = ultra ? 10 : 20;
  const grid = buildSkullCoasterGrid(kind, { ultra, hasRosePoint: hasRose, playerColor: color });
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  c = rasterizeAsciiGridToCanvas(grid, cols, rows, cellW, cellH, glow, dpr);
  coasterCache.set(key, c);
  return c;
}
