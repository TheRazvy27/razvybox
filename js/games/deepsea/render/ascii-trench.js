import {
  isUltraQuality,
  rasterizeAsciiGridToCanvas,
} from '../../../core/ascii-atlas.js';
import { TIER_META } from '../engine/rules.js';

function makeGrid(cols, rows) {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ ch: ' ', color: '#1e293b' }))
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

function zoneColor(depthIdx) {
  if (depthIdx < 8) return '#14b8a6'; // Turquoise Shallows
  if (depthIdx < 16) return '#38bdf8'; // Cobalt Midwater
  if (depthIdx < 24) return '#6366f1'; // Indigo Abyss
  return '#a855f7'; // Pitch-Violet Hadal Zone
}

export function renderDeepSeaTrenchCanvas(state, { glow = true, frame = 0 } = {}) {
  const ultra = isUltraQuality();
  const cols = ultra ? 96 : 48;
  const rowPerStep = ultra ? 3 : 2;
  const headerRows = ultra ? 10 : 8;
  const rows = headerRows + state.path.length * rowPerStep + 3;
  const g = makeGrid(cols, rows);

  // Surface waves
  const waveCol = '#38bdf8';
  for (let x = 0; x < cols; x++) {
    g[0][x] = { ch: (x + frame) % 2 === 0 ? '~' : '-', color: waveCol };
  }

  // Enlarged Submarine & Oxygen Tank ASCII art at top
  const pulse = frame % 2 === 0;
  const o2Color = state.oxygen > 14 ? '#38bdf8' : state.oxygen > 7 ? '#facc15' : (pulse ? '#ef4444' : '#fb7185');
  const activeDiver = state.players[state.currentPlayerIndex];
  const nextDrain = activeDiver && !activeDiver.returnedToSub ? activeDiver.carriedChips.length : 0;
  const barWidth = ultra ? 25 : 15;
  const filled = Math.round((state.oxygen / (state.maxOxygen || 25)) * barWidth);
  const barStr = '#'.repeat(Math.max(0, filled)) + '.'.repeat(Math.max(0, barWidth - filled));

  const subX = Math.max(1, Math.floor(cols / 2) - (ultra ? 22 : 18));
  putText(g, subX, 1, '          .===[PERISCOPE]==.', '#facc15');
  putText(g, subX, 2, '  _______/___[ SUBMARINE ]___\\_______', '#38bdf8');
  putText(g, subX, 3, ` |  O2 TANK: ${String(state.oxygen).padStart(2, ' ')}/25  R${state.round}/3  DRAIN:-${nextDrain} |`, o2Color);
  putText(g, subX, 4, ` |  [${barStr}]  |`, o2Color);
  putText(g, subX, 5, '  `==================================`', '#38bdf8');

  // Divers inside Sub
  const inSub = state.players.filter((p) => p.pos < 0);
  if (inSub.length > 0) {
    let dx = 2;
    for (const dp of inSub) {
      const tag = `[${dp.name.slice(0, 5)}]`;
      putText(g, dx, headerRows - 1, tag, dp.color);
      dx += tag.length + 1;
    }
  }

  // Winding S-curve trench + chips + divers
  const diverByPos = new Map();
  for (const p of state.players) {
    if (!p.returnedToSub && p.pos >= 0) {
      diverByPos.set(p.pos, p);
    }
  }

  for (let i = 0; i < state.path.length; i++) {
    const y = headerRows + i * rowPerStep;
    const zCol = zoneColor(i);
    const waveOffset = Math.round(Math.sin(i * 0.42) * (ultra ? 16 : 7));
    const centerX = Math.floor(cols / 2) + waveOffset;
    const wallLeft = Math.max(2, centerX - (ultra ? 18 : 10));
    const wallRight = Math.min(cols - 3, centerX + (ultra ? 18 : 10));

    for (let r = 0; r < rowPerStep; r++) {
      const ry = y + r;
      if (ry >= rows) continue;
      // Trench walls
      g[ry][wallLeft] = { ch: '|', color: zCol };
      g[ry][wallRight] = { ch: '|', color: zCol };
      // Ambient bubbles
      if ((i + r + frame) % 5 === 0) {
        const bx = wallLeft + 2 + ((i * 7 + r * 3) % Math.max(2, wallRight - wallLeft - 4));
        g[ry][bx] = { ch: (i + frame) % 2 === 0 ? 'o' : '.', color: '#1e3a8a' };
      }
    }

    // Depth label on left
    putText(g, 1, y, `${String(i + 1).padStart(2, '0')}m`, zCol);

    // Chip / Stack / Blank marker
    const sp = state.path[i];
    if (sp.kind === 'BLANK') {
      putText(g, centerX - 2, y, '· · ·', '#475569');
    } else if (sp.kind === 'STACK') {
      const icons = sp.items.map((it) => TIER_META[it.tier]?.symbol || '▲').join('');
      putText(g, centerX - 4, y, `[${icons} x${sp.items.length}]`, '#facc15');
    } else {
      const tier = sp.items[0]?.tier || 1;
      const meta = TIER_META[tier];
      const lbl = ultra ? `[${meta.symbol} T${tier}]` : `${meta.symbol}${tier}`;
      putText(g, centerX - Math.floor(lbl.length / 2), y, lbl, meta.color);
    }

    // Diver on this depth?
    const diver = diverByPos.get(i);
    if (diver) {
      const arrow = diver.direction === 'UP' ? '^' : 'v';
      const loot = diver.carriedChips.length > 0 ? `+${diver.carriedChips.length}` : '';
      const dStr = `${arrow}[o]>${diver.name.slice(0, 6)}${loot}`;
      putText(g, centerX + 5, y, dStr, diver.color);
    }
  }

  const cellW = ultra ? 7 : 10;
  const cellH = ultra ? 12 : 16;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const fixedH = Math.max(220, (state.path.length * 2 + 8) * 14);
  return rasterizeAsciiGridToCanvas(g, cols, rows, cellW, cellH, glow, dpr, { cssW: 420, cssH: fixedH });
}
