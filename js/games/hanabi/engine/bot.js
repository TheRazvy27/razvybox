import {
  discardHanabiCard,
  giveHanabiClue,
  HAN_PHASES,
  playHanabiCard,
} from './rules.js';

export function stepHanabiBot(state) {
  if (!state || state.phase !== HAN_PHASES.PLAY) return false;
  const seat = state.currentPlayerIndex;
  const bot = state.players[seat];
  if (!bot || !bot.isBot) return false;

  // 1. Play any card known to be immediately playable
  for (let i = 0; i < bot.hand.length; i++) {
    const c = bot.hand[i];
    if (c.knownColor && c.knownNumber && state.stacks[c.knownColor] + 1 === c.knownNumber) {
      return playHanabiCard(state, seat, i);
    }
    if (c.knownNumber !== null) {
      const possibleColors = state.colors.filter((col) => !c.notColors.includes(col));
      if (possibleColors.length > 0 && possibleColors.every((col) => state.stacks[col] + 1 === c.knownNumber)) {
        return playHanabiCard(state, seat, i);
      }
    }
  }

  // 2. Give a clue about a playable card in another player's hand
  if (state.clueTokens >= 1) {
    for (let offset = 1; offset < state.players.length; offset++) {
      const tIdx = (seat + offset) % state.players.length;
      const target = state.players[tIdx];
      for (const tc of target.hand) {
        if (state.stacks[tc.color] + 1 === tc.number) {
          if (tc.knownNumber === null) {
            return giveHanabiClue(state, seat, {
              targetSeat: tIdx,
              clueType: 'NUMBER',
              clueValue: tc.number,
            });
          }
          if (tc.knownColor === null) {
            return giveHanabiClue(state, seat, {
              targetSeat: tIdx,
              clueType: 'COLOR',
              clueValue: tc.color,
            });
          }
        }
      }
    }
  }

  // 3. Discard a known-obsolete or unclued card if clues < 8
  if (state.clueTokens < state.maxClueTokens) {
    const deadIdx = bot.hand.findIndex(
      (c) => c.knownNumber !== null && state.colors.every((col) => state.stacks[col] >= c.knownNumber)
    );
    if (deadIdx !== -1) return discardHanabiCard(state, seat, deadIdx);
    const uncluedIdx = bot.hand.findIndex((c) => c.knownColor === null && c.knownNumber === null);
    return discardHanabiCard(state, seat, uncluedIdx !== -1 ? uncluedIdx : bot.hand.length - 1);
  }

  // 4. ClueTokens === 8: give any valid clue
  for (let offset = 1; offset < state.players.length; offset++) {
    const tIdx = (seat + offset) % state.players.length;
    const target = state.players[tIdx];
    if (target.hand.length > 0) {
      return giveHanabiClue(state, seat, {
        targetSeat: tIdx,
        clueType: 'NUMBER',
        clueValue: target.hand[0].number,
      });
    }
  }

  return playHanabiCard(state, seat, 0);
}
