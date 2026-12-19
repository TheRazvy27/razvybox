import {
  isUltraQuality,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';
import { CRT_TERRAIN_META } from '../data/cards.js';

function cellPattern(terrain, isRuins, ultra) {
  if (ultra) {
    switch (terrain) {
      case 'FOREST':
        return [' /^\\', '/A#\\', ' || '];
      case 'VILLAGE':
        return [' /\\ ', '|H=|', '+--+'];
      case 'FARM':
        return ['w"w"', ':"w:', 'w"w"'];
      case 'WATER':
        return ['~-~=', '-~-~', '=~-~'];
      case 'MOUNTAIN':
        return [' /\\ ', '/MM\\', '===='];
      case 'MONSTER':
        return ['\\XX/', '>@@<', '/XX\\'];
      default:
        return isRuins ? ['.ΩΩ.', 'Ω  Ω', '.ΩΩ.'] : [' . .', '.  .', ' . .'];
    }
  }
  switch (terrain) {
    case 'FOREST':
      return ['^A', '||'];
    case 'VILLAGE':
      return ['H=', '++'];
    case 'FARM':
      return ['w:', ':w'];
    case 'WATER':
      return ['~~', '--'];
    case 'MOUNTAIN':
      return ['/\\', '=='];
    case 'MONSTER':
      return ['XX', '@@'];
    default:
      return isRuins ? ['Ω.', '.Ω'] : ['. ', ' .'];
  }
}

export function renderCartographersMapCanvas(
  grid,
  { ghostCells = [], ghostValid = true, ghostTerrain = 'FOREST', glow = true } = {}
) {
  const ultra = isUltraQuality();
  const cw = ultra ? 4 : 2;
  const ch = ultra ? 3 : 2;
  const cols = 11 * cw;
  const rows = 11 * ch;

  const ghostSet = new Set(ghostCells.map(([r, c]) => `${r},${c}`));
  const g = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ ch: ' ', color: '#1e293b' }))
  );

  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      const cell = grid[r][c];
      const isGhost = ghostSet.has(`${r},${c}`);
      const t = isGhost ? ghostTerrain : cell.terrain;
      const meta = CRT_TERRAIN_META[t] || CRT_TERRAIN_META.EMPTY;
      let col =
        t === 'EMPTY' && cell.isRuins ? CRT_TERRAIN_META.RUINS.hex : meta.hex;
      if (isGhost) {
        col = ghostValid ? '#38bdf8' : '#ef4444';
      }
      const pat = cellPattern(t, cell.isRuins, ultra);
      for (let py = 0; py < ch; py++) {
        for (let px = 0; px < cw; px++) {
          const chChar = pat[py]?.[px] || ' ';
          g[r * ch + py][c * cw + px] = { ch: chChar, color: col };
        }
      }
    }
  }

  const cellW = ultra ? 8 : 16;
  const cellH = ultra ? 11 : 16;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return rasterizeAsciiGridToCanvas(g, cols, rows, cellW, cellH, glow, dpr, { cssW: 352, cssH: 352 });
}

export function mapCoordsToCell(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const col = Math.floor(((clientX - rect.left) / rect.width) * 11);
  const row = Math.floor(((clientY - rect.top) / rect.height) * 11);
  return {
    row: Math.max(0, Math.min(10, row)),
    col: Math.max(0, Math.min(10, col)),
  };
}
