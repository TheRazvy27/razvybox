import {
  executeWhistAction,
  getLegalWhistBids,
  getLegalWhistCards,
  getWhistAllowedActors,
  isReverseForeheadHand,
  WH_PHASES,
} from './rules.js';

export function stepWhistBot(state) {
  if (state.phase === WH_PHASES.TRICK_PAUSE) {
    return executeWhistAction(state, 0, { type: 'NEXT_TRICK', payload: {} });
  }
  if (state.phase === WH_PHASES.HAND_SCORE) {
    return executeWhistAction(state, 0, { type: 'NEXT_HAND', payload: {} });
  }

  const allowed = getWhistAllowedActors(state);
  if (allowed.length === 0) return false;
  const seat = allowed[0];
  const me = state.players[seat];
  if (!me || !me.isBot) return false;

  if (state.phase === WH_PHASES.BIDDING) {
    const legal = getLegalWhistBids(state, seat);
    if (legal.length === 0) return false;

    let est = 0;
    if (isReverseForeheadHand(state)) {
      // Estimate based on opponent forehead cards: if an opponent has trump or high Ace/King, bid 0!
      const oppCards = state.players.filter((p) => p.id !== seat && p.hand[0]).map((p) => p.hand[0]);
      const oppHasStrong = oppCards.some((c) => c.suit === state.trumpSuit || c.value >= 13);
      est = oppHasStrong ? 0 : 1;
    } else if (state.handSize === 1 && state.oneCardMode === 'blind') {
      est = Math.random() < 0.35 ? 1 : 0;
    } else {
      for (const c of me.hand) {
        if (state.trumpSuit && c.suit === state.trumpSuit) {
          est += c.value >= 11 ? 0.85 : 0.45;
        } else if (c.value === 14) {
          est += 0.8;
        } else if (c.value === 13) {
          est += 0.45;
        }
      }
      est = Math.round(est);
    }

    let best = legal[0];
    let bestDist = Infinity;
    for (const b of legal) {
      const d = Math.abs(b - est);
      if (d < bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return executeWhistAction(state, seat, { type: 'PLACE_BID', payload: { bid: best } });
  }

  if (state.phase === WH_PHASES.PLAY_TRICK) {
    const legalIds = getLegalWhistCards(me.hand, state.currentTrick, state.trumpSuit, state.mandatoryOvertrump);
    if (legalIds.length === 0) return false;
    const legalCards = me.hand.filter((c) => legalIds.includes(c.id));
    const wantWin = me.tricksWon < (me.bid ?? 0);

    // Sort by strength (trump highest, then value)
    const scoreCard = (c) => (state.trumpSuit && c.suit === state.trumpSuit ? 100 : 0) + c.value;
    legalCards.sort((a, b) => scoreCard(a) - scoreCard(b));
    const pick = wantWin ? legalCards[legalCards.length - 1] : legalCards[0];
    return executeWhistAction(state, seat, { type: 'PLAY_CARD', payload: { cardId: pick.id } });
  }

  return false;
}
