import { stepAzulBot } from './bot.js';
import { AZ_PHASES, draftAzulTiles } from './rules.js';

export function getAzulActiveSeatIndex(state) {
  if (!state || state.phase === AZ_PHASES.GAME_OVER) return -1;
  return state.currentPlayerIndex;
}

export function executeAzulValidatedAction(state, seatIndex, action) {
  if (!state || !action) return false;
  if (seatIndex !== getAzulActiveSeatIndex(state)) return false;

  const p = action.payload || {};
  let ok = false;
  if (action.type === 'DRAFT') {
    ok = draftAzulTiles(state, seatIndex, p);
  }
  if (!ok) return false;

  let guard = 0;
  while (state.phase === AZ_PHASES.DRAFT && guard < 120) {
    const active = state.players[state.currentPlayerIndex];
    if (!active || !active.isBot) break;
    if (!stepAzulBot(state)) break;
    guard++;
  }
  return true;
}
