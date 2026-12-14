import { isSeatAllowedToAct } from '../../../net/multiplayer.js';
import { stepScoutBot } from './bot.js';
import {
  getScoutAllowedActors,
  playScoutShow,
  scoutTableCard,
  SCT_PHASES,
  startNextScoutRound,
  submitHandFlip,
} from './rules.js';

export function executeScoutValidatedAction(state, seatIndex, action) {
  if (!state || !action) return false;
  if (!isSeatAllowedToAct(state, seatIndex, getScoutAllowedActors)) return false;

  const p = action.payload || {};
  let ok = false;
  switch (action.type) {
    case 'FLIP_HAND':
      ok = submitHandFlip(state, seatIndex, !!p.flip);
      break;
    case 'SHOW':
      ok = playScoutShow(state, seatIndex, p.startIdx, p.endIdx);
      break;
    case 'SCOUT':
      ok = scoutTableCard(state, seatIndex, p);
      break;
    case 'NEXT_ROUND':
      ok = startNextScoutRound(state);
      break;
    default:
      ok = false;
  }
  if (!ok) return false;

  let guard = 0;
  while (
    state.phase !== SCT_PHASES.GAME_OVER &&
    state.phase !== SCT_PHASES.ROUND_END &&
    guard < 120
  ) {
    const allowed = getScoutAllowedActors(state);
    const botSeat = allowed.find((s) => state.players[s]?.isBot);
    if (botSeat === undefined) break;
    if (!stepScoutBot(state, botSeat)) break;
    guard++;
  }
  return true;
}
