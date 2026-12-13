import {
  isUltraQuality,
  LRUCanvasCache,
  onGfxQualityChange,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';
import { AZUL_TILE_META } from '../engine/rules.js';

const mosaicCache = new LRUCanvasCache();
onGfxQualityChange(() => mosaicCache.clear());

export function clearAzulMosaicCache() {
  mosaicCache.clear();
}

function getPatternLines(color, ultra) {
  if (!ultra) {
    switch (color) {
      case 'BLUE':
        return ['+======+', '| *  * |', '| *  * |', '+======+'];
      case 'YELLOW':
        return ['+------+', '| \\||/ |', '| /||\\ |', '+------+'];
      case 'RED':
        return ['+======+', '|  /\\  |', '|  \\/  |', '+======+'];
      case 'BLACK':
        return ['+######+', '| #==# |', '| #==# |', '+######+'];
      case 'TEAL':
        return ['+------+', '| ✦--✦ |', '| ✦--✦ |', '+------+'];
      case 'FIRST':
        return ['+======+', '| [1ST]|', '| MARK |', '+------+'];
      default:
        return ['. . . . ', ' . . . .', '. . . . ', ' . . . .'];
    }
  }

  switch (color) {
    case 'BLUE':
      return [
        '+==============+',
        '|  *   /\\   *  |',
        '|    * ** *    |',
        '|  ==*✦**✦*==  |',
        '|  ==*✦**✦*==  |',
        '|    * ** *    |',
        '|  *   \\/   *  |',
        '+==============+',
      ];
    case 'YELLOW':
      return [
        '+--------------+',
        '| \\  \\ || /  / |',
        '|  \\  \\||/  /  |',
        '| --==++++==-- |',
        '| --==++++==-- |',
        '|  /  /||\\  \\  |',
        '| /  / || \\  \\ |',
        '+--------------+',
      ];
    case 'RED':
      return [
        '+==============+',
        '|      /\\      |',
        '|    ./◆ \\.    |',
        '|  ./ ◆◆◆◆ \\.  |',
        '|  `\\ ◆◆◆◆ /`  |',
        '|    `\\ ◆/`    |',
        '|      \\/      |',
        '+==============+',
      ];
    case 'BLACK':
      return [
        '+##############+',
        '| #==#====#==# |',
        '| |##|    |##| |',
        '| #==# 88 #==# |',
        '| #==# 88 #==# |',
        '| |##|    |##| |',
        '| #==#====#==# |',
        '+##############+',
      ];
    case 'TEAL':
      return [
        '+--------------+',
        '|  ✦   ||   ✦  |',
        '|   \\  ✦✦  /   |',
        '| ==✦==**==✦== |',
        '| ==✦==**==✦== |',
        '|   /  ✦✦  \\   |',
        '|  ✦   ||   ✦  |',
        '+--------------+',
      ];
    case 'FIRST':
      return [
        '+==============+',
        '|   ★  1ST  ★  |',
        '|  .--------.  |',
        '|  |  1 ST  |  |',
        '|  | PLAYER |  |',
        '|  `--------`  |',
        '|   ★ MARK ★   |',
        '+==============+',
      ];
    default:
      return Array.from({ length: 8 }, (_, r) => (r % 2 === 0 ? '. . . . . . . . ' : ' . . . . . . . .'));
  }
}

export function buildAzulTileGrid(color, { guide = false, ultra = isUltraQuality() } = {}) {
  const cols = ultra ? 16 : 8;
  const rows = ultra ? 8 : 4;
  const lines = getPatternLines(color, ultra);
  const meta = AZUL_TILE_META[color] || AZUL_TILE_META.BLUE;
  const mainCol = guide ? '#334155' : meta.hex;
  const accentCol = guide ? '#1e293b' : meta.darkHex || '#f8fafc';

  return Array.from({ length: rows }, (_, r) => {
    const line = lines[r] || '';
    return Array.from({ length: cols }, (__, c) => {
      const ch = line[c] || ' ';
      if (ch === ' ') return { ch: ' ', color: mainCol };
      const isFrame = ch === '+' || ch === '-' || ch === '=' || ch === '|' || ch === '#';
      return {
        ch,
        color: guide ? '#334155' : isFrame ? (color === 'BLACK' ? '#a78bfa' : mainCol) : accentCol === '#f8fafc' && (ch === '✦' || ch === '◆' || ch === '*') ? '#f8fafc' : mainCol,
      };
    });
  });
}

export function getCachedAzulTileCanvas(color, opts = {}) {
  const ultra = opts.ultra ?? isUltraQuality();
  const guide = !!opts.guide;
  const glow = opts.glow ?? true;
  const key = `AZ:${color}:${guide ? 'G' : 'F'}:${ultra ? '2x' : '1x'}:${glow ? '1' : '0'}`;
  let c = mosaicCache.get(key);
  if (c) return c;

  const cols = ultra ? 16 : 8;
  const rows = ultra ? 8 : 4;
  const cellW = ultra ? 4 : 8;
  const cellH = ultra ? 8 : 16;
  const grid = buildAzulTileGrid(color, { guide, ultra });
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  c = rasterizeAsciiGridToCanvas(grid, cols, rows, cellW, cellH, glow && !guide, dpr);
  mosaicCache.set(key, c);
  return c;
}
