import { isSeatAllowedToAct } from '../../../net/multiplayer.js';
import { stepSkullBot } from './bot.js';
import {
  discardOwnPoolDisc,
  getSkullAllowedActors,
  openBidding,
  passBid,
  placeOpeningDisc,
  raiseBid,
  revealStackDisc,
  SKL_PHASES,
  stackDisc,
  startNextSkullRound,
} from './rules.js';

export function executeSkullValidatedAction(state, seatIndex, action) {
  if (!state || !action) return false;
  if (!isSeatAllowedToAct(state, seatIndex, getSkullAllowedActors)) return false;

  const p = action.payload || {};
  let ok = false;
  switch (action.type) {
    case 'PLACE_OPENING':
      ok = placeOpeningDisc(state, seatIndex, p.discType);
      break;
    case 'STACK_DISC':
      ok = stackDisc(state, seatIndex, p.discType);
      break;
    case 'OPEN_BID':
      ok = openBidding(state, seatIndex, p.bid);
      break;
    case 'RAISE_BID':
      ok = raiseBid(state, seatIndex, p.bid);
      break;
    case 'PASS_BID':
      ok = passBid(state, seatIndex);
      break;
    case 'REVEAL_DISC':
      ok = revealStackDisc(state, seatIndex, p.targetSeat);
      break;
    case 'DISCARD_OWN':
      ok = discardOwnPoolDisc(state, seatIndex, p.poolIndex);
      break;
    case 'NEXT_ROUND':
      ok = startNextSkullRound(state);
      break;
    default:
      ok = false;
  }
  if (!ok) return false;

  let guard = 0;
  while (
    state.phase !== SKL_PHASES.GAME_OVER &&
    state.phase !== SKL_PHASES.ROUND_END &&
    guard < 120
  ) {
    const allowed = getSkullAllowedActors(state);
    const botSeat = allowed.find((s) => state.players[s]?.isBot);
    if (botSeat === undefined) break;
    if (!stepSkullBot(state, botSeat)) break;
    guard++;
  }
  return true;
}
