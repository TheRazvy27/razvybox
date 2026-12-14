import { isSeatAllowedToAct } from '../../../net/multiplayer.js';
import { stepIncanGoldBot } from './bot.js';
import {
  getIncanGoldAllowedActors,
  IG_PHASES,
  startNextExpedition,
  submitIncanDecision,
} from './rules.js';

export function executeIncanGoldValidatedAction(state, seatIndex, action) {
  if (!state || !action) return false;
  if (!isSeatAllowedToAct(state, seatIndex, getIncanGoldAllowedActors)) return false;

  const p = action.payload || {};
  let ok = false;
  if (action.type === 'DECISION') {
    ok = submitIncanDecision(state, seatIndex, p.choice);
  } else if (action.type === 'NEXT_EXPEDITION') {
    ok = startNextExpedition(state);
  }
  if (!ok) return false;

  let guard = 0;
  while (state.phase === IG_PHASES.DECISION && guard < 120) {
    const allowed = getIncanGoldAllowedActors(state);
    const botSeat = allowed.find((s) => state.players[s]?.isBot);
    if (botSeat === undefined) break;
    if (!stepIncanGoldBot(state, botSeat)) break;
    guard++;
  }
  return true;
}
