import { stepSplendorBot } from './bot.js';
import {
  buySplendorCard,
  pickNobleChoice,
  reserveSplendorCard,
  returnExcessToken,
  SPL_PHASES,
  takeThreeGems,
  takeTwoGems,
} from './rules.js';

export function getSplendorActiveSeatIndex(state) {
  if (!state || state.phase === SPL_PHASES.GAME_OVER) return -1;
  return state.currentPlayerIndex;
}

export function executeSplendorValidatedAction(state, seatIndex, action) {
  if (!state || !action) return false;
  if (seatIndex !== getSplendorActiveSeatIndex(state)) return false;

  const p = action.payload || {};
  let ok = false;
  switch (action.type) {
    case 'TAKE_3':
      ok = takeThreeGems(state, seatIndex, p.colors);
      break;
    case 'TAKE_2':
      ok = takeTwoGems(state, seatIndex, p.color);
      break;
    case 'RESERVE':
      ok = reserveSplendorCard(state, seatIndex, p);
      break;
    case 'BUY':
      ok = buySplendorCard(state, seatIndex, p);
      break;
    case 'RETURN_TOKEN':
      ok = returnExcessToken(state, seatIndex, p.color);
      break;
    case 'PICK_NOBLE':
      ok = pickNobleChoice(state, seatIndex, p.nobleId);
      break;
    default:
      ok = false;
  }
  if (!ok) return false;

  let guard = 0;
  while (state.phase !== SPL_PHASES.GAME_OVER && guard < 120) {
    const active = state.players[state.currentPlayerIndex];
    if (!active || !active.isBot) break;
    if (!stepSplendorBot(state)) break;
    guard++;
  }
  return true;
}
