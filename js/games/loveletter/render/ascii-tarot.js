import {
  isUltraQuality,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';
import { LL_CARD_META } from '../data/cards.js';

export const TAROT_WORLD_W = 192;
export const TAROT_WORLD_H = 256;

const tarotCache = new LRUCanvasCache();
onGfxQualityChange(() => tarotCache.clear());

export function clearLoveLetterTarotCache() {
  tarotCache.clear();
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

function drawFrame(g, borderCol, cornerCol, ultra) {
  const rows = g.length;
  const cols = g[0]?.length || 0;
  for (let x = 0; x < cols; x++) {
    const edge = x === 0 || x === cols - 1;
    g[0][x] = { ch: edge ? '+' : '=', color: edge ? cornerCol : borderCol };
    g[rows - 1][x] = { ch: edge ? '+' : '=', color: edge ? cornerCol : borderCol };
  }
  for (let y = 1; y < rows - 1; y++) {
    g[y][0] = { ch: '|', color: borderCol };
    g[y][cols - 1] = { ch: '|', color: borderCol };
  }
  if (ultra) {
    for (let x = 2; x < cols - 2; x++) {
      g[2][x] = { ch: x % 4 === 0 ? '*' : '-', color: '#334155' };
      g[rows - 3][x] = { ch: x % 4 === 0 ? '*' : '-', color: '#334155' };
    }
    for (let y = 3; y < rows - 3; y++) {
      g[y][2] = { ch: ':', color: '#334155' };
      g[y][cols - 3] = { ch: ':', color: '#334155' };
    }
  }
}

function getPortraitLines(type) {
  switch (type) {
    case 'SPY':
      return [
        '   .-"""-.   ',
        '  /  .-.  \\  ',
        ' |  ( o )  | ',
        '  \\  \'-\'  /  ',
        '  /\'-----`\\  ',
        ' /  |   |  \\ ',
        '/___|_._|___\\',
      ];
    case 'GUARD':
      return [
        '    /\\   |   ',
        '   /__\\  |   ',
        '   |##| /|\\  ',
        '  [====] |   ',
        '   |  |  |   ',
        '   |__|  |   ',
        '  /____\\ |   ',
      ];
    case 'PRIEST':
      return [
        '    .-+.     ',
        '   (  |  )   ',
        '    \\ | /    ',
        '   .-===--.  ',
        '   |  +   |  ',
        '    \\   /    ',
        '   .[===].   ',
      ];
    case 'BARON':
      return [
        '     _|_     ',
        '  .-/   \\-.  ',
        ' /_\\  |  /_\\ ',
        ' \\_/  |  \\_/ ',
        '      |      ',
        '    __|__    ',
        '   [=====]   ',
      ];
    case 'HANDMAID':
      return [
        '   .-----.   ',
        '  /  ✦ ✦  \\  ',
        ' |   \\_/   | ',
        ' |  /===\\  | ',
        '  \\ \\   / /  ',
        '   \\ \\_/ /   ',
        '    \\___/    ',
      ];
    case 'PRINCE':
      return [
        '  ^   ^   ^  ',
        ' /|\\ /|\\ /|\\ ',
        ' |*===*===*| ',
        '  \\_______/  ',
        '   |  ✦  |   ',
        '  /_______\\  ',
        ' [=========] ',
      ];
    case 'CHANCELLOR':
      return [
        '  .-------.  ',
        ' (  ~~~~~  ) ',
        '  | ~~~~~ |  ',
        '  | ~~~~~ |  ',
        '  |  [✦]  |  ',
        ' (_________) ',
        '   //   \\\\   ',
      ];
    case 'KING':
      return [
        '    ✦ | ✦    ',
        '  \\__\\|/__/  ',
        '  |#######|  ',
        '   \\  |  /   ',
        '    | | |    ',
        '    |✦|✦|    ',
        '   [=====]   ',
      ];
    case 'COUNTESS':
      return [
        '  _.--✦--._  ',
        ' / \\  |  / \\ ',
        '|   \\ | /   |',
        ' \\___\\|/___/ ',
        '   .-`+`-.   ',
        '  /   |   \\  ',
        ' ' + '`' + '---^---' + '`' + ' ',
      ];
    case 'PRINCESS':
      return [
        '    ✦ * ✦    ',
        '  * /\\|/\\ *  ',
        '  |==✦=✦==|  ',
        '   \\_____/   ',
        '   / ♥♥♥ \\   ',
        '  /_______\\  ',
        ' *~*~*~*~*~* ',
      ];
    default:
      return [
        '   .-----.   ',
        '  /  ? ?  \\  ',
        ' |    ?    | ',
        '  \\       /  ',
        '   `-----`   ',
      ];
  }
}

export function buildLoveLetterTarotGrid(card, { hidden = false, ultra = isUltraQuality(), selected = false } = {}) {
  const cols = ultra ? 48 : 24;
  const rows = ultra ? 32 : 16;
  const g = makeGrid(cols, rows);

  if (hidden || !card || card.hidden) {
    drawFrame(g, '#fb7185', '#facc15', ultra);
    const midY = Math.floor(rows / 2);
    for (let y = 3; y < rows - 3; y++) {
      for (let x = 3; x < cols - 3; x++) {
        const checker = (x + y) % 2 === 0;
        g[y][x] = { ch: checker ? ':' : '.', color: checker ? '#4c1d95' : '#312e81' };
      }
    }
    const label = ultra ? '♥ LOVE LETTER ♥' : '♥ SEALED ♥';
    putText(g, Math.floor((cols - label.length) / 2), midY, label, '#f472b6');
    return g;
  }

  const meta = LL_CARD_META[card.type] || LL_CARD_META.GUARD;
  const borderCol = selected ? '#facc15' : meta.color;
  drawFrame(g, borderCol, '#facc15', ultra);

  // Header badge with value & name
  const valStr = `[${card.value}]`;
  const titleStr = ultra ? `${valStr} ${meta.name.toUpperCase()}` : `${valStr}${meta.name.slice(0, 7).toUpperCase()}`;
  const headerY = ultra ? 3 : 2;
  putText(g, ultra ? 4 : 2, headerY, valStr, '#facc15');
  putText(g, ultra ? 8 : 6, headerY, meta.name.toUpperCase().slice(0, cols - (ultra ? 11 : 8)), meta.color);

  // Portrait
  const art = getPortraitLines(card.type);
  const startY = ultra ? 9 : 4;
  for (let i = 0; i < art.length; i++) {
    const line = art[i];
    const x = Math.floor((cols - line.length) / 2);
    if (ultra) {
      // Double-spaced vertically for 48x32 tarot height with jewel highlights
      const y = startY + i * 2;
      if (y < rows - 6) {
        putText(g, x, y, line, meta.color);
        // Add subtle shimmer shadow row beneath
        putText(g, x, y + 1, line.replace(/[^✦*#|]/g, '·'), meta.accent);
      }
    } else {
      const y = startY + i;
      if (y < rows - 3) {
        putText(g, x, y, line, meta.color);
      }
    }
  }

  // Footer value & short emblem
  const footerY = ultra ? rows - 4 : rows - 2;
  const footer = ultra ? `★ ${meta.name.toUpperCase()} (${card.value}) ★` : `(${card.value}) ${meta.name.slice(0, 10)}`;
  putText(g, Math.floor((cols - footer.length) / 2), footerY, footer, '#f8fafc');
  void titleStr;
  return g;
}

export function getCachedTarotCanvas(card, opts = {}) {
  const ultra = opts.ultra ?? isUltraQuality();
  const hidden = !!opts.hidden || !card || !!card.hidden;
  const selected = !!opts.selected;
  const key = hidden
    ? `LL:BACK:${ultra ? '2x' : '1x'}`
    : `LL:${card.type}:${card.value}:${ultra ? '2x' : '1x'}:${selected ? 'S' : 'N'}`;

  let c = tarotCache.get(key);
  if (c) return c;

  const cols = ultra ? 48 : 24;
  const rows = ultra ? 32 : 16;
  const cellW = ultra ? 4 : 8;
  const cellH = ultra ? 8 : 16;
  const grid = buildLoveLetterTarotGrid(card, { hidden, ultra, selected });
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  c = rasterizeAsciiGridToCanvas(grid, cols, rows, cellW, cellH, opts.glow ?? true, dpr);
  tarotCache.set(key, c);
  return c;
}
