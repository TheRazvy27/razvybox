import { stepHanabiBot } from './bot.js';
import {
  discardHanabiCard,
  giveHanabiClue,
  HAN_PHASES,
  playHanabiCard,
} from './rules.js';

export function getHanabiActiveSeatIndex(state) {
  if (!state || state.phase === HAN_PHASES.GAME_OVER) return -1;
  return state.currentPlayerIndex;
}

export function executeHanabiValidatedAction(state, seatIndex, action) {
  if (!state || !action) return false;
  if (seatIndex !== getHanabiActiveSeatIndex(state)) return false;

  const p = action.payload || {};
  let ok = false;
  switch (action.type) {
    case 'GIVE_CLUE':
      ok = giveHanabiClue(state, seatIndex, p);
      break;
    case 'PLAY_CARD':
      ok = playHanabiCard(state, seatIndex, p.cardIndex);
      break;
    case 'DISCARD_CARD':
      ok = discardHanabiCard(state, seatIndex, p.cardIndex);
      break;
    default:
      ok = false;
  }
  if (!ok) return false;

  let guard = 0;
  while (state.phase === HAN_PHASES.PLAY && guard < 120) {
    const active = state.players[state.currentPlayerIndex];
    if (!active || !active.isBot) break;
    if (!stepHanabiBot(state)) break;
    guard++;
  }
  return true;
}
