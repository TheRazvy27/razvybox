import {
  canPlaceShape,
  CRT_PHASES,
  getCartographersAllowedActors,
  getNeighborTargetSeat,
  hasAnyRuinsPlacement,
  placeCartographersShape,
  transformShape,
} from './rules.js';

export function stepCartographersBot(state, preferredSeat = null) {
  if (!state || state.phase !== CRT_PHASES.DRAW_PLACE || !state.currentCard) return false;
  const allowed = getCartographersAllowedActors(state);
  let seat = preferredSeat !== null && allowed.includes(preferredSeat) ? preferredSeat : null;
  if (seat === null) seat = allowed.find((id) => state.players[id]?.isBot) ?? null;
  if (seat === null) return false;

  const bot = state.players[seat];
  if (!bot || !bot.isBot) return false;

  const card = state.currentCard;
  const targetGrid =
    card.kind === 'AMBUSH'
      ? state.players[getNeighborTargetSeat(state, seat)].grid
      : bot.grid;
  const mustRuins =
    card.kind !== 'AMBUSH' && state.ruinsPending && hasAnyRuinsPlacement(targetGrid, card.shapes);

  for (let sIdx = 0; sIdx < card.shapes.length; sIdx++) {
    for (const flipX of [false, true]) {
      for (let rot = 0; rot < 4; rot++) {
        const shape = transformShape(card.shapes[sIdx], rot, flipX);
        for (let r = 0; r < 11; r++) {
          for (let c = 0; c < 11; c++) {
            if (canPlaceShape(targetGrid, shape, r, c, mustRuins)) {
              return placeCartographersShape(state, seat, {
                shapeIdx: sIdx,
                rot,
                flipX,
                row: r,
                col: c,
                terrain: card.terrains ? card.terrains[0] : null,
              });
            }
          }
        }
      }
    }
  }

  // Fallback: 1x1 wild or pass on Ambush
  if (card.kind === 'AMBUSH') {
    return placeCartographersShape(state, seat, { pass: true });
  }
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      if (canPlaceShape(targetGrid, [[0, 0]], r, c, false)) {
        return placeCartographersShape(state, seat, {
          pass: true,
          row: r,
          col: c,
          terrain: card.terrains[0],
        });
      }
    }
  }
  return false;
}
