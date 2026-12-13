import { stepLoveLetterBot } from './bot.js';
import {
  LL_PHASES,
  playLoveLetterCard,
  resolveChancellorReturn,
  startNextLoveLetterRound,
} from './rules.js';

export function getLoveLetterActiveSeatIndex(state) {
  if (!state || state.phase === LL_PHASES.GAME_OVER) return -1;
  if (state.phase === LL_PHASES.ROUND_END) return 0; // Host advances round
  return state.currentPlayerIndex;
}

export function executeLoveLetterValidatedAction(state, seatIndex, action) {
  if (!state || !action) return false;
  const expected = getLoveLetterActiveSeatIndex(state);
  if (seatIndex !== expected) return false;

  const p = action.payload || {};
  let ok = false;
  switch (action.type) {
    case 'PLAY_CARD':
      ok = playLoveLetterCard(state, seatIndex, p.cardIndex, p.opts || {});
      break;
    case 'CHANCELLOR_RETURN':
      ok = resolveChancellorReturn(state, seatIndex, p.keepIndex, p.bottomIndices);
      break;
    case 'NEXT_ROUND':
      ok = startNextLoveLetterRound(state);
      break;
    default:
      ok = false;
  }
  if (!ok) return false;

  let guard = 0;
  while (
    state.phase !== LL_PHASES.GAME_OVER &&
    state.phase !== LL_PHASES.ROUND_END &&
    guard < 120
  ) {
    const active = state.players[state.currentPlayerIndex];
    if (!active || !active.isBot) break;
    if (!stepLoveLetterBot(state)) break;
    guard++;
  }
  return true;
}
