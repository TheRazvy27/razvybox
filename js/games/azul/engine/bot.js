import {
  AZ_PHASES,
  AZUL_COLORS,
  draftAzulTiles,
  FLOOR_PENALTIES,
  getLegalDraftDestinations,
  getWallColForColor,
  scoreWallPlacement,
} from './rules.js';

export function stepAzulBot(state) {
  if (!state || state.phase !== AZ_PHASES.DRAFT) return false;
  const seat = state.currentPlayerIndex;
  const bot = state.players[seat];
  if (!bot || !bot.isBot) return false;

  const sources = [];
  state.factories.forEach((fac, idx) => {
    if (fac.length === 0) return;
    const counts = {};
    for (const c of fac) counts[c] = (counts[c] || 0) + 1;
    for (const [color, count] of Object.entries(counts)) {
      sources.push({ sourceType: 'FACTORY', sourceIdx: idx, color, count });
    }
  });
  if (state.centerPool.length > 0) {
    const counts = {};
    for (const c of state.centerPool) counts[c] = (counts[c] || 0) + 1;
    for (const [color, count] of Object.entries(counts)) {
      sources.push({ sourceType: 'CENTER', sourceIdx: 0, color, count });
    }
  }

  if (sources.length === 0) return false;

  let bestMove = null;
  let bestVal = -Infinity;

  for (const src of sources) {
    const dests = getLegalDraftDestinations(bot, src.color);
    for (const destRow of dests) {
      let val = 0;
      const firstPenalty =
        src.sourceType === 'CENTER' && state.centerHasFirstMarker
          ? FLOOR_PENALTIES[bot.floorLine.length] || -3
          : 0;

      if (destRow === -1) {
        let pen = firstPenalty;
        const startSlot = bot.floorLine.length + (firstPenalty < 0 ? 1 : 0);
        for (let i = 0; i < src.count; i++) {
          pen += FLOOR_PENALTIES[startSlot + i] || 0;
        }
        val = pen * 2 - 2;
      } else {
        const line = bot.patternLines[destRow];
        const space = line.capacity - line.count;
        const overflow = Math.max(0, src.count - space);
        const startSlot = bot.floorLine.length + (firstPenalty < 0 ? 1 : 0);
        let pen = firstPenalty;
        for (let i = 0; i < overflow; i++) {
          pen += FLOOR_PENALTIES[startSlot + i] || 0;
        }

        const completes = line.count + Math.min(space, src.count) === line.capacity;
        const col = getWallColForColor(destRow, src.color);
        const chainPts = completes ? scoreWallPlacement(bot.wall, destRow, col) : 0;
        const fillRatio = (line.count + Math.min(space, src.count)) / line.capacity;

        // Adjacency bonus even if not completing yet
        let adj = 0;
        if (col > 0 && bot.wall[destRow][col - 1]) adj += 1;
        if (col < 4 && bot.wall[destRow][col + 1]) adj += 1;
        if (destRow > 0 && bot.wall[destRow - 1][col]) adj += 1;
        if (destRow < 4 && bot.wall[destRow + 1][col]) adj += 1;

        val =
          (completes ? chainPts * 3.5 + 4 : fillRatio * 3.0) +
          adj * 0.9 +
          pen * 1.8 +
          (src.sourceType === 'CENTER' && state.centerHasFirstMarker ? 0.5 : 0);
      }

      if (val > bestVal) {
        bestVal = val;
        bestMove = {
          sourceType: src.sourceType,
          sourceIdx: src.sourceIdx,
          color: src.color,
          destRow,
        };
      }
    }
  }

  if (!bestMove) return false;
  return draftAzulTiles(state, seat, bestMove);
}
