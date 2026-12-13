import { stepDeepSeaBot } from './bot.js';
import {
  declareDirection,
  DSA_PHASES,
  resolveTreasureAction,
  rollAndMove,
  startNextDeepSeaRound,
} from './rules.js';

export function getDeepSeaActiveSeatIndex(state) {
  if (!state || state.phase === DSA_PHASES.GAME_OVER) return -1;
  if (state.phase === DSA_PHASES.ROUND_END) return 0;
  return state.currentPlayerIndex;
}

export function executeDeepSeaValidatedAction(state, seatIndex, action) {
  if (!state || !action) return false;
  if (seatIndex !== getDeepSeaActiveSeatIndex(state)) return false;

  const p = action.payload || {};
  let ok = false;
  switch (action.type) {
    case 'DECLARE_DIR':
      ok = declareDirection(state, seatIndex, !!p.turnUp);
      break;
    case 'ROLL_DICE':
      ok = rollAndMove(state, seatIndex);
      break;
    case 'TREASURE_ACTION':
      ok = resolveTreasureAction(state, seatIndex, p.actionType, p.chipIdx);
      break;
    case 'NEXT_ROUND':
      ok = startNextDeepSeaRound(state);
      break;
    default:
      ok = false;
  }
  if (!ok) return false;

  let guard = 0;
  while (
    state.phase !== DSA_PHASES.GAME_OVER &&
    state.phase !== DSA_PHASES.ROUND_END &&
    guard < 120
  ) {
    const active = state.players[state.currentPlayerIndex];
    if (!active || !active.isBot) break;
    if (!stepDeepSeaBot(state)) break;
    guard++;
  }
  return true;
}
