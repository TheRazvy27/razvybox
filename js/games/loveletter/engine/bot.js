import { createRNG } from '../../../core/rng.js';
import {
  getEligibleOpponents,
  getEligiblePrinceTargets,
  getLoveLetterLegalPlays,
  getLoveLetterRemainingTracker,
  LL_PHASES,
  playLoveLetterCard,
  resolveChancellorReturn,
} from './rules.js';

export function stepLoveLetterBot(state) {
  if (!state || state.phase === LL_PHASES.GAME_OVER || state.phase === LL_PHASES.ROUND_END) {
    return false;
  }
  const seat = state.currentPlayerIndex;
  const bot = state.players[seat];
  if (!bot || !bot.isBot || bot.eliminated) return false;

  const rng = createRNG((state.rngState ?? state.seed ?? 1) + state.round * 97 + seat * 13);

  if (state.phase === LL_PHASES.CHANCELLOR_RETURN) {
    // Keep highest-value card (prefer non-Princess if tied, or Princess if >= 8)
    let bestIdx = 0;
    let bestScore = -999;
    bot.hand.forEach((c, idx) => {
      const score = c.value + (c.type === 'PRINCESS' ? 1.5 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    });
    return resolveChancellorReturn(state, seat, bestIdx);
  }

  if (state.phase !== LL_PHASES.PLAY_CARD) return false;

  const legal = getLoveLetterLegalPlays(state, seat);
  if (legal.indices.length === 0) return false;

  // Score each legal play
  const opps = getEligibleOpponents(state, seat);
  let chosenIdx = legal.indices[0];
  let bestPriority = -999;

  for (const idx of legal.indices) {
    const c = bot.hand[idx];
    const other = bot.hand[1 - idx];
    let prio = 10 - c.value;
    if (c.type === 'PRINCESS') prio = -1000;
    else if (c.type === 'SPY') prio = 22;
    else if (c.type === 'HANDMAID') prio = 18;
    else if (c.type === 'CHANCELLOR') prio = 16;
    else if (c.type === 'GUARD') prio = opps.length > 0 ? 15 : 6;
    else if (c.type === 'PRIEST') prio = opps.length > 0 ? 14 : 5;
    else if (c.type === 'BARON') prio = other && other.value >= 5 && opps.length > 0 ? 17 : 3;
    else if (c.type === 'PRINCE') prio = opps.length > 0 ? 11 : 4;
    else if (c.type === 'KING') prio = other && other.value <= 3 && opps.length > 0 ? 12 : 2;
    if (prio > bestPriority) {
      bestPriority = prio;
      chosenIdx = idx;
    }
  }

  const card = bot.hand[chosenIdx];
  const opts = {};

  if (card.type === 'GUARD' && opps.length > 0) {
    opts.targetSeat = opps[rng.int(0, opps.length - 1)];
    const tracker = getLoveLetterRemainingTracker(state).filter(
      (t) => t.value !== 1 && t.remaining > 0
    );
    if (tracker.length > 0) {
      // Prefer guessing Priest/Baron/Prince/King/Princess with remaining > 0
      tracker.sort((a, b) => b.value - a.value);
      const pickPool = tracker.slice(0, Math.min(4, tracker.length));
      opts.guessValue = pickPool[rng.int(0, pickPool.length - 1)].value;
    } else {
      opts.guessValue = 2;
    }
  } else if ((card.type === 'PRIEST' || card.type === 'BARON' || card.type === 'KING') && opps.length > 0) {
    opts.targetSeat = opps[rng.int(0, opps.length - 1)];
  } else if (card.type === 'PRINCE') {
    const targets = opps.length > 0 ? opps : getEligiblePrinceTargets(state, seat);
    opts.targetSeat = targets[rng.int(0, targets.length - 1)];
  }

  return playLoveLetterCard(state, seat, chosenIdx, opts);
}
