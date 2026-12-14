import { isSeatAllowedToAct } from '../../../net/multiplayer.js';
import { stepWavelengthBot } from './bot.js';
import {
  getWavelengthAllowedActors,
  lockInDial,
  moveNeedle,
  rerollSpectrum,
  startNextWavelengthRound,
  submitPsychicClue,
  voteLeftRight,
  WL_PHASES,
} from './rules.js';

export function executeWavelengthValidatedAction(state, seatIndex, action) {
  if (!state || !action) return false;
  if (!isSeatAllowedToAct(state, seatIndex, getWavelengthAllowedActors)) return false;

  const p = action.payload || {};
  let ok = false;
  switch (action.type) {
    case 'REROLL_SPECTRUM':
      ok = rerollSpectrum(state, seatIndex);
      break;
    case 'SUBMIT_CLUE':
      ok = submitPsychicClue(state, seatIndex, p.clue);
      break;
    case 'MOVE_NEEDLE':
      ok = moveNeedle(state, seatIndex, p.pos);
      break;
    case 'LOCK_DIAL':
      ok = lockInDial(state, seatIndex, p.pos);
      break;
    case 'VOTE_LEFTRIGHT':
      ok = voteLeftRight(state, seatIndex, p.side);
      break;
    case 'NEXT_ROUND':
      ok = startNextWavelengthRound(state);
      break;
    default:
      ok = false;
  }
  if (!ok) return false;

  let guard = 0;
  while (
    state.phase !== WL_PHASES.GAME_OVER &&
    state.phase !== WL_PHASES.REVEAL &&
    guard < 120
  ) {
    const allowed = getWavelengthAllowedActors(state);
    // Only auto-step bots if NO human is allowed to act in the current phase
    const anyHuman = allowed.some((s) => !state.players[s]?.isBot);
    if (anyHuman) break;
    if (!stepWavelengthBot(state)) break;
    guard++;
  }
  return true;
}
