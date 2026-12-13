import {
  declareDirection,
  DSA_PHASES,
  resolveTreasureAction,
  rollAndMove,
} from './rules.js';

export function stepDeepSeaBot(state) {
  if (!state || state.phase === DSA_PHASES.ROUND_END || state.phase === DSA_PHASES.GAME_OVER) {
    return false;
  }
  const seat = state.currentPlayerIndex;
  const bot = state.players[seat];
  if (!bot || !bot.isBot) return false;

  if (state.phase === DSA_PHASES.DECLARE_DIR) {
    const totalCarry = state.players.reduce(
      (acc, p) => acc + (p.returnedToSub ? 0 : p.carriedChips.length),
      0
    );
    const activeDivers = Math.max(1, state.players.filter((p) => !p.returnedToSub).length);
    const avgDrainPerCycle = Math.max(1, totalCarry);
    const estTurnsLeft = (state.oxygen / avgDrainPerCycle) * activeDivers;
    const estStepsPerTurn = Math.max(0.8, 3.5 - bot.carriedChips.length);
    const turnsToReturn = (bot.pos + 1) / estStepsPerTurn;

    const shouldTurnUp =
      bot.carriedChips.length > 0 &&
      (turnsToReturn >= estTurnsLeft * 0.72 || bot.carriedChips.length >= 3 || (bot.pos >= 12 && bot.carriedChips.length >= 2));

    return declareDirection(state, seat, shouldTurnUp);
  }

  if (state.phase === DSA_PHASES.ROLL_DICE) {
    return rollAndMove(state, seat);
  }

  if (state.phase === DSA_PHASES.TREASURE_ACTION) {
    const space = state.path[bot.pos];
    if (!space) return resolveTreasureAction(state, seat, 'DO_NOTHING');
    if (space.kind === 'CHIP' || space.kind === 'STACK') {
      const tier = space.items[0]?.tier || 1;
      const shouldPick =
        bot.carriedChips.length < 3 ||
        (bot.carriedChips.length === 3 && tier >= 3 && state.oxygen >= 10);
      return resolveTreasureAction(state, seat, shouldPick ? 'PICK_UP' : 'DO_NOTHING');
    }
    if (space.kind === 'BLANK' && bot.carriedChips.length >= 4 && state.oxygen <= 10) {
      // Drop lowest tier chip to lighten load and survive
      let minIdx = 0;
      let minTier = 99;
      bot.carriedChips.forEach((c, idx) => {
        const t = c.items.length > 1 ? 4 : c.items[0]?.tier || 1;
        if (t < minTier) {
          minTier = t;
          minIdx = idx;
        }
      });
      return resolveTreasureAction(state, seat, 'DROP_CHIP', minIdx);
    }
    return resolveTreasureAction(state, seat, 'DO_NOTHING');
  }

  return false;
}
