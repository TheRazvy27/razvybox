import { SPL_GEMS } from '../data/cards.js';
import {
  buySplendorCard,
  getCardPayment,
  pickNobleChoice,
  reserveSplendorCard,
  returnExcessToken,
  SPL_PHASES,
  takeThreeGems,
  takeTwoGems,
} from './rules.js';

export function stepSplendorBot(state) {
  if (!state || state.phase === SPL_PHASES.GAME_OVER) return false;
  const seat = state.currentPlayerIndex;
  const bot = state.players[seat];
  if (!bot || !bot.isBot) return false;

  if (state.phase === SPL_PHASES.RETURN_TOKENS) {
    let bestGem = SPL_GEMS.find((g) => bot.tokens[g] > 0) || 'GOLD';
    let maxCount = -1;
    for (const g of SPL_GEMS) {
      if (bot.tokens[g] > maxCount) {
        maxCount = bot.tokens[g];
        bestGem = g;
      }
    }
    return returnExcessToken(state, seat, bestGem);
  }

  if (state.phase === SPL_PHASES.PICK_NOBLE) {
    return pickNobleChoice(state, seat, state.eligibleNobles[0]);
  }

  if (state.phase !== SPL_PHASES.TURN) return false;

  // 1. Try buying highest-value affordable card
  const buyables = [];
  bot.reserved.forEach((card, idx) => {
    const pay = getCardPayment(bot, card);
    if (pay.affordable) buyables.push({ source: 'RESERVED', tier: card.tier, index: idx, card, pay });
  });
  for (const tier of [3, 2, 1]) {
    state.table[tier].forEach((card, idx) => {
      const pay = getCardPayment(bot, card);
      if (pay.affordable) buyables.push({ source: 'TABLE', tier, index: idx, card, pay });
    });
  }
  if (buyables.length > 0) {
    buyables.sort((a, b) => {
      if (b.card.points !== a.card.points) return b.card.points - a.card.points;
      return b.card.tier - a.card.tier;
    });
    const pick = buyables[0];
    return buySplendorCard(state, seat, { source: pick.source, tier: pick.tier, index: pick.index });
  }

  // 2. Take 3 different gems needed for affordable Tier 1/2 cards
  const avail = SPL_GEMS.filter((g) => state.bank[g] >= 1);
  if (avail.length > 0) {
    const needScores = {};
    for (const g of avail) needScores[g] = 0;
    for (const tier of [1, 2]) {
      for (const card of state.table[tier]) {
        for (const [gem, req] of Object.entries(card.cost)) {
          const gap = Math.max(0, req - (bot.bonuses[gem] || 0) - (bot.tokens[gem] || 0));
          if (gap > 0 && needScores[gem] !== undefined) needScores[gem] += gap;
        }
      }
    }
    avail.sort((a, b) => needScores[b] - needScores[a]);
    return takeThreeGems(state, seat, avail.slice(0, Math.min(3, avail.length)));
  }

  // 3. Fallback: Take 2 identical or Reserve
  const twoGem = SPL_GEMS.find((g) => state.bank[g] >= 4);
  if (twoGem) return takeTwoGems(state, seat, twoGem);

  if (bot.reserved.length < 3) {
    for (const tier of [2, 1, 3]) {
      if (state.table[tier].length > 0) {
        return reserveSplendorCard(state, seat, { source: 'TABLE', tier, index: 0 });
      }
    }
  }

  return false;
}
