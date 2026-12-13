import { isSeatAllowedToAct } from '../../../net/multiplayer.js';
import { stepCoupBot } from './bot.js';
import {
  chooseInfluenceLoss,
  COUP_PHASES,
  declareCoupAction,
  getCoupAllowedActors,
  reactToWindow,
  resolveCoupReactionTimeout,
  resolveExchangeChoice,
} from './rules.js';

export function executeCoupValidatedAction(state, seatIndex, action) {
  if (!state || !action) return false;
  if (action.type === 'TIMEOUT_TICK') {
    const ok = resolveCoupReactionTimeout(state, Date.now());
    if (ok) runCoupBots(state);
    return ok;
  }
  if (!isSeatAllowedToAct(state, seatIndex, getCoupAllowedActors)) return false;

  const p = action.payload || {};
  let ok = false;
  switch (action.type) {
    case 'DECLARE_ACTION':
      ok = declareCoupAction(state, seatIndex, p.actionType, p.targetSeat);
      break;
    case 'REACT':
      ok = reactToWindow(state, seatIndex, p.decision, p.role);
      break;
    case 'CHOOSE_LOSS':
      ok = chooseInfluenceLoss(state, seatIndex, p.influenceIdx);
      break;
    case 'EXCHANGE_CHOOSE':
      ok = resolveExchangeChoice(state, seatIndex, p.keepIndices);
      break;
    default:
      ok = false;
  }
  if (!ok) return false;

  runCoupBots(state);
  return true;
}

export function runCoupBots(state) {
  let guard = 0;
  while (state.phase !== COUP_PHASES.GAME_OVER && guard < 120) {
    const allowed = getCoupAllowedActors(state);
    const botSeat = allowed.find((s) => state.players[s]?.isBot);
    if (botSeat === undefined) break;
    if (!stepCoupBot(state, botSeat)) break;
    guard++;
  }
}
