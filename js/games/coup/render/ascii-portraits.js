import {
  isUltraQuality,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';
import { COUP_ROLE_META } from '../engine/rules.js';

const coupCache = new LRUCanvasCache();
onGfxQualityChange(() => coupCache.clear());

export function clearCoupPortraitCache() {
  coupCache.clear();
}

function makeGrid(cols, rows) {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ ch: ' ', color: '#94a3b8' }))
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

function drawFrame(g, borderCol, ultra) {
  const rows = g.length;
  const cols = g[0]?.length || 0;
  for (let x = 0; x < cols; x++) {
    const corner = x === 0 || x === cols - 1;
    g[0][x] = { ch: corner ? '+' : '=', color: borderCol };
    g[rows - 1][x] = { ch: corner ? '+' : '=', color: borderCol };
  }
  for (let y = 1; y < rows - 1; y++) {
    g[y][0] = { ch: '|', color: borderCol };
    g[y][cols - 1] = { ch: '|', color: borderCol };
  }
  if (ultra) {
    for (let x = 2; x < cols - 2; x++) {
      g[2][x] = { ch: '-', color: '#1e293b' };
      g[rows - 3][x] = { ch: '-', color: '#1e293b' };
    }
  }
}

function getPortrait(role) {
  switch (role) {
    case 'DUKE':
      return [
        '   ✦   ✦   ✦   ',
        '  /|\\_/|\\_/|\\  ',
        '  [==#===#==]  ',
        '  | (◉) (◉) |  ',
        '  |   \\=/   |  ',
        '  /_________\\  ',
        '  [TAX: +3 CR] ',
      ];
    case 'ASSASSIN':
      return [
        '    .-"""-.    ',
        '   / /===\\ \\   ',
        '  |  (X) (X) | ',
        '   \\   ^   /   ',
        '   /  /|\\  \\   ',
        '  /  / | \\  \\  ',
        ' [KILL: 3 CR]  ',
      ];
    case 'CAPTAIN':
      return [
        '   .=======.   ',
        '  /  [✦|✦]  \\  ',
        '  | (●) (●) |  ',
        '  |  \\===/  |  ',
        '  |__|===|__|  ',
        '   /  | |  \\   ',
        '  [STEAL: +2]  ',
      ];
    case 'AMBASSADOR':
      return [
        '   .-------.   ',
        '  /  ✦===✦  \\  ',
        ' |  (◠) (◠)  | ',
        ' |   \\___/   | ',
        '  \\  / | \\  /  ',
        '   `===+===`   ',
        '  [EXCH: +2]   ',
      ];
    case 'CONTESSA':
      return [
        '   ✦ * ✦ * ✦   ',
        '   /|\\_|_/|\\   ',
        '  | (♥) (♥) |  ',
        '  |   \\_/   |  ',
        '  /  =====  \\  ',
        ' /___________\\ ',
        ' [BLK ASSASSN] ',
      ];
    default:
      return ['   [ ? ]   '];
  }
}

export function buildCoupPortraitGrid(role, { hidden = false, revealed = false, ultra = isUltraQuality() } = {}) {
  const cols = ultra ? 44 : 22;
  const rows = ultra ? 28 : 14;
  const g = makeGrid(cols, rows);

  if (hidden) {
    drawFrame(g, '#475569', ultra);
    for (let y = 3; y < rows - 3; y++) {
      for (let x = 3; x < cols - 3; x++) {
        g[y][x] = { ch: (x + y) % 2 === 0 ? ':' : '.', color: '#1e293b' };
      }
    }
    const lbl = ultra ? '[ COURT INFLUENCE ]' : '[ HIDDEN ]';
    putText(g, Math.floor((cols - lbl.length) / 2), Math.floor(rows / 2), lbl, '#64748b');
    return g;
  }

  const meta = COUP_ROLE_META[role] || COUP_ROLE_META.DUKE;
  const baseCol = revealed ? '#64748b' : meta.color;
  drawFrame(g, baseCol, ultra);

  const hdr = meta.name.toUpperCase();
  putText(g, Math.floor((cols - hdr.length) / 2), ultra ? 3 : 2, hdr, revealed ? '#94a3b8' : meta.color);

  const art = getPortrait(role);
  const sy = ultra ? 7 : 4;
  for (let i = 0; i < art.length; i++) {
    const line = art[i];
    const x = Math.floor((cols - line.length) / 2);
    const y = ultra ? sy + i * 2 : sy + i;
    if (y < rows - 3) {
      putText(g, x, y, line, revealed ? '#475569' : meta.color);
    }
  }

  if (revealed) {
    // Crisp struck-through dimmed ASCII overlay for lost Influence
    for (let y = 2; y < rows - 2; y++) {
      const x1 = Math.floor((y / rows) * (cols - 4)) + 2;
      const x2 = cols - 1 - x1;
      if (x1 > 1 && x1 < cols - 1) g[y][x1] = { ch: '\\', color: '#ef4444' };
      if (x2 > 1 && x2 < cols - 1) g[y][x2] = { ch: '/', color: '#ef4444' };
    }
    const lostLbl = 'X INFLUENCE LOST X';
    putText(g, Math.floor((cols - lostLbl.length) / 2), Math.floor(rows / 2), lostLbl, '#ef4444');
  }

  return g;
}

export function getCachedCoupCanvas(role, opts = {}) {
  const ultra = opts.ultra ?? isUltraQuality();
  const hidden = !!opts.hidden;
  const revealed = !!opts.revealed;
  const glow = opts.glow ?? true;
  const key = hidden
    ? `COUP:BACK:${ultra ? '2x' : '1x'}`
    : `COUP:${role}:${revealed ? 'LOST' : 'LIVE'}:${ultra ? '2x' : '1x'}:${glow ? 'G' : 'F'}`;
  let c = coupCache.get(key);
  if (c) return c;
  const cols = ultra ? 44 : 22;
  const rows = ultra ? 28 : 14;
  const cellW = ultra ? 4 : 8;
  const cellH = ultra ? 8 : 16;
  const grid = buildCoupPortraitGrid(role, { hidden, revealed, ultra });
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  c = rasterizeAsciiGridToCanvas(grid, cols, rows, cellW, cellH, glow && !revealed, dpr);
  coupCache.set(key, c);
  return c;
}
