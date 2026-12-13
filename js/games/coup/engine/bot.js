import { createRNG } from '../../../core/rng.js';
import {
  chooseInfluenceLoss,
  COUP_ACTIONS,
  COUP_PHASES,
  declareCoupAction,
  getCoupAllowedActors,
  getLivingSeats,
  reactToWindow,
  resolveExchangeChoice,
} from './rules.js';

const ROLE_PRIORITY = {
  DUKE: 5,
  CAPTAIN: 4,
  ASSASSIN: 3,
  CONTESSA: 2,
  AMBASSADOR: 1,
};

export function stepCoupBot(state, preferredSeat = null) {
  if (!state || state.phase === COUP_PHASES.GAME_OVER) return false;
  const allowed = getCoupAllowedActors(state);
  let seat = preferredSeat !== null && allowed.includes(preferredSeat) ? preferredSeat : null;
  if (seat === null) {
    seat = allowed.find((s) => state.players[s]?.isBot) ?? null;
  }
  if (seat === null) return false;
  const bot = state.players[seat];
  if (!bot || !bot.isBot || bot.eliminated) return false;

  const rng = createRNG((state.rngState ?? state.seed ?? 1) + state.turn * 53 + seat * 19);
  const myRoles = bot.influence.filter((c) => !c.revealed).map((c) => c.role);
  const opps = getLivingSeats(state).filter((s) => s !== seat);
  opps.sort((a, b) => state.players[b].coins - state.players[a].coins);
  const richTarget = opps[0] ?? null;

  if (state.phase === COUP_PHASES.CHOOSE_ACTION) {
    if (bot.coins >= 10 && richTarget !== null) {
      return declareCoupAction(state, seat, 'COUP', richTarget);
    }
    if (bot.coins >= 7 && richTarget !== null && rng.next() < 0.85) {
      return declareCoupAction(state, seat, 'COUP', richTarget);
    }
    if (bot.coins >= 3 && richTarget !== null && myRoles.includes('ASSASSIN') && rng.next() < 0.75) {
      return declareCoupAction(state, seat, 'ASSASSINATE', richTarget);
    }
    if (myRoles.includes('DUKE')) {
      return declareCoupAction(state, seat, 'TAX');
    }
    if (myRoles.includes('CAPTAIN') && richTarget !== null && state.players[richTarget].coins >= 2) {
      return declareCoupAction(state, seat, 'STEAL', richTarget);
    }
    if (myRoles.includes('AMBASSADOR') && rng.next() < 0.35) {
      return declareCoupAction(state, seat, 'EXCHANGE');
    }
    // Calibrated bluff or safe action
    const r = rng.next();
    if (r < 0.25) return declareCoupAction(state, seat, 'TAX'); // Bluff Duke
    if (r < 0.55) return declareCoupAction(state, seat, 'FOREIGN_AID');
    return declareCoupAction(state, seat, 'INCOME');
  }

  if (state.phase === COUP_PHASES.CHOOSE_LOSS) {
    const hidden = [];
    bot.influence.forEach((c, idx) => {
      if (!c.revealed) hidden.push({ idx, prio: ROLE_PRIORITY[c.role] || 0 });
    });
    hidden.sort((a, b) => a.prio - b.prio);
    return chooseInfluenceLoss(state, seat, hidden[0]?.idx ?? 0);
  }

  if (state.phase === COUP_PHASES.EXCHANGE_CHOOSE && state.exchangePool) {
    const indexed = state.exchangePool.cards.map((role, idx) => ({
      idx,
      prio: ROLE_PRIORITY[role] || 0,
    }));
    indexed.sort((a, b) => b.prio - a.prio);
    const keep = indexed.slice(0, state.exchangePool.keepCount).map((x) => x.idx);
    return resolveExchangeChoice(state, seat, keep);
  }

  if (state.phase === COUP_PHASES.CHALLENGE_ACTION) {
    if (rng.next() < 0.14) {
      return reactToWindow(state, seat, 'CHALLENGE');
    }
    return reactToWindow(state, seat, 'ALLOW');
  }

  if (state.phase === COUP_PHASES.BLOCK_ACTION && state.pending) {
    const def = COUP_ACTIONS[state.pending.actionType];
    const matchingRole = def.blockRoles.find((r) => myRoles.includes(r));
    if (matchingRole) {
      return reactToWindow(state, seat, 'BLOCK', matchingRole);
    }
    // Desperation bluff Contessa if assassinated on last influence
    if (state.pending.actionType === 'ASSASSINATE' && myRoles.length === 1 && rng.next() < 0.45) {
      return reactToWindow(state, seat, 'BLOCK', 'CONTESSA');
    }
    return reactToWindow(state, seat, 'ALLOW');
  }

  if (state.phase === COUP_PHASES.CHALLENGE_BLOCK) {
    if (rng.next() < 0.22) {
      return reactToWindow(state, seat, 'CHALLENGE');
    }
    return reactToWindow(state, seat, 'ALLOW');
  }

  return false;
}
