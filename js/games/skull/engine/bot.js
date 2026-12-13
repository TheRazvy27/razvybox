import { createRNG } from '../../../core/rng.js';
import {
  discardOwnPoolDisc,
  getSkullAllowedActors,
  getTotalDiscsOnTable,
  hasUnflippedOwnDiscs,
  openBidding,
  passBid,
  placeOpeningDisc,
  raiseBid,
  revealStackDisc,
  SKL_PHASES,
  stackDisc,
} from './rules.js';

export function stepSkullBot(state, preferredSeat = null) {
  if (!state || state.phase === SKL_PHASES.GAME_OVER || state.phase === SKL_PHASES.ROUND_END) {
    return false;
  }
  const allowed = getSkullAllowedActors(state);
  let seat = preferredSeat !== null && allowed.includes(preferredSeat) ? preferredSeat : null;
  if (seat === null) {
    seat = allowed.find((idx) => state.players[idx]?.isBot) ?? null;
  }
  if (seat === null) return false;
  const bot = state.players[seat];
  if (!bot || !bot.isBot || bot.eliminated) return false;

  const rng = createRNG((state.rngState ?? state.seed ?? 1) + state.round * 131 + seat * 17 + state.flippedFlowers);

  if (state.phase === SKL_PHASES.OPENING_PLACE) {
    const pick = bot.hand.includes('FLOWER') && rng.next() < 0.72
      ? 'FLOWER'
      : bot.hand[0];
    return placeOpeningDisc(state, seat, pick);
  }

  if (state.phase === SKL_PHASES.STACK_OR_BID) {
    const total = getTotalDiscsOnTable(state);
    if (bot.hand.length > 0 && (bot.stack.length < 2 || rng.next() < 0.55)) {
      const pick = bot.hand.includes('FLOWER') && rng.next() < 0.75
        ? 'FLOWER'
        : bot.hand[0];
      return stackDisc(state, seat, pick);
    }
    const maxSafe = Math.max(1, Math.min(total, 2));
    return openBidding(state, seat, rng.int(1, maxSafe));
  }

  if (state.phase === SKL_PHASES.BIDDING) {
    const total = getTotalDiscsOnTable(state);
    const ownHasSkull = bot.stack.some((d) => d.type === 'SKULL');
    if (!ownHasSkull && state.currentBid < Math.min(total, 3) && rng.next() < 0.45) {
      return raiseBid(state, seat, state.currentBid + 1);
    }
    return passBid(state, seat);
  }

  if (state.phase === SKL_PHASES.REVEAL) {
    if (hasUnflippedOwnDiscs(state, seat)) {
      return revealStackDisc(state, seat, seat);
    }
    const candidates = state.players.filter(
      (p) => p.id !== seat && !p.eliminated && p.stack.some((d) => !d.revealed)
    );
    if (candidates.length === 0) return false;
    const target = candidates[rng.int(0, candidates.length - 1)];
    return revealStackDisc(state, seat, target.id);
  }

  if (state.phase === SKL_PHASES.CHOOSE_OWN_DISCARD) {
    const flowerIdx = bot.pool.indexOf('FLOWER');
    return discardOwnPoolDisc(state, seat, flowerIdx !== -1 ? flowerIdx : 0);
  }

  return false;
}
