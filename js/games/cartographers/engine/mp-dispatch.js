import { isSeatAllowedToAct } from '../../../net/multiplayer.js';
import { stepCartographersBot } from './bot.js';
import {
  CRT_PHASES,
  getCartographersAllowedActors,
  placeCartographersShape,
} from './rules.js';

export function executeCartographersValidatedAction(state, seatIndex, action) {
  if (!state || !action) return false;
  if (!isSeatAllowedToAct(state, seatIndex, getCartographersAllowedActors)) return false;

  const p = action.payload || {};
  let ok = false;
  if (action.type === 'PLACE_SHAPE') {
    ok = placeCartographersShape(state, seatIndex, p);
  }
  if (!ok) return false;

  let guard = 0;
  while (state.phase === CRT_PHASES.DRAW_PLACE && guard < 120) {
    const allowed = getCartographersAllowedActors(state);
    const botSeat = allowed.find((s) => state.players[s]?.isBot);
    if (botSeat === undefined) break;
    if (!stepCartographersBot(state, botSeat)) break;
    guard++;
  }
  return true;
}
