import { createRNG } from '../../../core/rng.js';

export const WH_PHASES = {
  BIDDING: 'BIDDING',
  PLAY_TRICK: 'PLAY_TRICK',
  TRICK_PAUSE: 'TRICK_PAUSE',
  HAND_SCORE: 'HAND_SCORE',
  GAME_OVER: 'GAME_OVER',
};

export const SUITS = ['S', 'H', 'D', 'C'];
export const SUIT_META = {
  S: { symbol: '♠', name: 'Spades', color: '#e2e8f0' },
  H: { symbol: '♥', name: 'Hearts', color: '#ff4d6d' },
  D: { symbol: '♦', name: 'Diamonds', color: '#fb923c' },
  C: { symbol: '♣', name: 'Clubs', color: '#4ade80' },
};

const ALL_RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const RANK_VALUE = Object.fromEntries(ALL_RANKS.map((r, i) => [r, i + 2]));

export function buildWhistDeck(playerCount, rng = null) {
  const minRankIdxByPlayers = { 3: 7, 4: 5, 5: 3, 6: 1 }; // 3p->'9'(7), 4p->'7'(5), 5p->'5'(3), 6p->'3'(1)
  const startIdx = minRankIdxByPlayers[playerCount] ?? 5;
  const ranks = ALL_RANKS.slice(startIdx);
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of ranks) {
      deck.push({
        id: `${rank}${suit}`,
        rank,
        suit,
        value: RANK_VALUE[rank],
      });
    }
  }
  if (rng) rng.shuffle(deck);
  return deck;
}

export function buildWhistSchedule(playerCount, scheduleType = '1-8-1') {
  if (scheduleType === 'quick') {
    return [1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 5, 4, 3, 2, 1];
  }
  const n = Math.max(3, Math.min(6, playerCount));
  if (scheduleType === '8-1-8') {
    return [
      ...Array(n).fill(8),
      7, 6, 5, 4, 3, 2,
      ...Array(n).fill(1),
      2, 3, 4, 5, 6, 7,
      ...Array(n).fill(8),
    ];
  }
  // Default '1-8-1'
  return [
    ...Array(n).fill(1),
    2, 3, 4, 5, 6, 7,
    ...Array(n).fill(8),
    7, 6, 5, 4, 3, 2,
    ...Array(n).fill(1),
  ];
}

function addLog(state, msg) {
  state.log.push(msg);
  state.lastActionText = msg;
  if (state.log.length > 90) state.log.shift();
}

function dealWhistHand(state) {
  const rng = createRNG(state.rngState);
  const n = state.players.length;
  const handSize = state.schedule[state.handIndex];
  const deck = buildWhistDeck(n, rng);
  state.rngState = rng.getState();

  for (const p of state.players) {
    p.hand = deck.splice(0, handSize);
    p.bid = null;
    p.tricksWon = 0;
  }

  if (handSize < 8 && deck.length > 0) {
    state.trumpCard = deck[0];
    state.trumpSuit = state.trumpCard.suit;
  } else {
    state.trumpCard = null;
    state.trumpSuit = null;
  }

  state.handSize = handSize;
  state.currentTrick = [];
  state.lastTrick = null;
  state.trickNumber = 1;
  state.bidTurnSeat = (state.dealerSeat + 1) % n;
  state.leadSeat = (state.dealerSeat + 1) % n;
  state.currentTurnSeat = state.bidTurnSeat;
  state.phase = WH_PHASES.BIDDING;

  const trumpLabel = state.trumpSuit ? `${SUIT_META[state.trumpSuit].symbol} ${SUIT_META[state.trumpSuit].name}` : 'No Trump';
  addLog(state, `Hand ${state.handIndex + 1}/${state.schedule.length} (${handSize} card${handSize > 1 ? 's' : ''}) · Trump: ${trumpLabel}. ${state.players[state.bidTurnSeat].name} bids first.`);
}

export function createWhistState({
  players,
  scheduleType = '1-8-1',
  oneCardMode = 'forehead',
  streaks = 'standard',
  include1CardInStreaks = false,
  noThreeZeroBids = false,
  mandatoryOvertrump = false,
  seed = null,
}) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const clamped = players.slice(0, 6);
  const schedule = buildWhistSchedule(clamped.length, scheduleType);

  const mapped = clamped.map((p, idx) => ({
    id: idx,
    name: p.name || `Player ${idx + 1}`,
    color: p.color || '#38bdf8',
    colorName: p.colorName || 'Blue',
    isBot: !!p.isBot,
    score: 0,
    hand: [],
    bid: null,
    tricksWon: 0,
    winStreak: 0,
    loseStreak: 0,
    consecutiveZeroBids: 0,
  }));

  const state = {
    gameId: 'whist',
    seed: actualSeed,
    rngState: rng.getState(),
    scheduleType,
    schedule,
    oneCardMode, // 'forehead' | 'regular' | 'blind'
    streaks, // 'standard' | 'light' | 'off'
    include1CardInStreaks: !!include1CardInStreaks,
    noThreeZeroBids: !!noThreeZeroBids,
    mandatoryOvertrump: !!mandatoryOvertrump,
    handIndex: 0,
    handSize: schedule[0],
    dealerSeat: 0,
    trumpCard: null,
    trumpSuit: null,
    phase: WH_PHASES.BIDDING,
    bidTurnSeat: 1 % mapped.length,
    leadSeat: 1 % mapped.length,
    currentTurnSeat: 1 % mapped.length,
    currentTrick: [],
    lastTrick: null,
    trickNumber: 1,
    scoreSheet: [],
    winners: [],
    lastActionText: '',
    log: [],
    players: mapped,
  };

  dealWhistHand(state);
  return state;
}

export function getWhistAllowedActors(state) {
  if (state.phase === WH_PHASES.BIDDING) return [state.bidTurnSeat];
  if (state.phase === WH_PHASES.PLAY_TRICK) return [state.currentTurnSeat];
  if (state.phase === WH_PHASES.TRICK_PAUSE || state.phase === WH_PHASES.HAND_SCORE) return [0];
  return [];
}

export function getLegalWhistBids(state, seat) {
  if (state.phase !== WH_PHASES.BIDDING || seat !== state.bidTurnSeat) return [];
  const n = state.players.length;
  const maxBid = state.handSize;
  let legal = Array.from({ length: maxBid + 1 }, (_, i) => i);

  // Dealer restriction: total bids cannot equal handSize
  if (seat === state.dealerSeat) {
    const sumOthers = state.players.reduce((acc, p) => acc + (p.id !== seat && p.bid !== null ? p.bid : 0), 0);
    const forbidden = maxBid - sumOthers;
    if (forbidden >= 0 && forbidden <= maxBid) {
      legal = legal.filter((b) => b !== forbidden);
    }
  }

  // Optional: No 3 consecutive 0-bids
  const p = state.players[seat];
  if (state.noThreeZeroBids && p && p.consecutiveZeroBids >= 2 && legal.length > 1) {
    legal = legal.filter((b) => b !== 0);
  }

  return legal;
}

export function getLegalWhistCards(hand, currentTrick, trumpSuit, mandatoryOvertrump = false) {
  if (!hand || hand.length === 0) return [];
  if (!currentTrick || currentTrick.length === 0) return hand.map((c) => c.id);

  const ledSuit = currentTrick[0].card.suit;
  const follow = hand.filter((c) => c.suit === ledSuit);
  if (follow.length > 0) return follow.map((c) => c.id);

  if (trumpSuit) {
    const trumpsInHand = hand.filter((c) => c.suit === trumpSuit);
    if (trumpsInHand.length > 0) {
      if (mandatoryOvertrump) {
        const trumpsOnTable = currentTrick.filter((t) => t.card.suit === trumpSuit).map((t) => t.card.value);
        if (trumpsOnTable.length > 0) {
          const maxTableTrump = Math.max(...trumpsOnTable);
          const higher = trumpsInHand.filter((c) => c.value > maxTableTrump);
          if (higher.length > 0) return higher.map((c) => c.id);
        }
      }
      return trumpsInHand.map((c) => c.id);
    }
  }

  return hand.map((c) => c.id);
}

export function placeWhistBid(state, seat, bid) {
  const legal = getLegalWhistBids(state, seat);
  if (!legal.includes(bid)) return false;

  const p = state.players[seat];
  p.bid = bid;
  p.consecutiveZeroBids = bid === 0 ? p.consecutiveZeroBids + 1 : 0;
  addLog(state, `${p.name} bids ${bid}.`);

  const n = state.players.length;
  if (seat === state.dealerSeat) {
    state.phase = WH_PHASES.PLAY_TRICK;
    state.currentTurnSeat = state.leadSeat;
    addLog(state, `Bidding complete! ${state.players[state.currentTurnSeat].name} leads Trick 1.`);
  } else {
    state.bidTurnSeat = (seat + 1) % n;
    state.currentTurnSeat = state.bidTurnSeat;
  }
  return true;
}

function resolveTrickWinner(trick, trumpSuit) {
  const ledSuit = trick[0].card.suit;
  let winner = trick[0];
  for (let i = 1; i < trick.length; i++) {
    const play = trick[i];
    const wIsTrump = trumpSuit && winner.card.suit === trumpSuit;
    const pIsTrump = trumpSuit && play.card.suit === trumpSuit;
    if (pIsTrump && !wIsTrump) {
      winner = play;
    } else if (pIsTrump && wIsTrump && play.card.value > winner.card.value) {
      winner = play;
    } else if (!wIsTrump && play.card.suit === ledSuit && play.card.value > winner.card.value) {
      winner = play;
    }
  }
  return winner.seatIndex;
}

function scoreCompletedHand(state) {
  const streakEligible = state.streaks !== 'off' && (state.handSize > 1 || state.include1CardInStreaks);
  const streakPts = state.streaks === 'light' ? 5 : 10;
  const rows = [];

  for (const p of state.players) {
    const exact = p.tricksWon === p.bid;
    const delta = exact ? 5 + p.bid : -Math.abs(p.tricksWon - p.bid);
    p.score += delta;
    let streakEvent = null;

    if (streakEligible) {
      if (exact) {
        p.winStreak += 1;
        p.loseStreak = 0;
        if (p.winStreak >= 5) {
          p.score += streakPts;
          p.winStreak = 0;
          streakEvent = `+${streakPts}`;
          addLog(state, `PREMIU! ${p.name} hit 5 exact bids in a row (+${streakPts} pts)!`);
        }
      } else {
        p.loseStreak += 1;
        p.winStreak = 0;
        if (p.loseStreak >= 5) {
          p.score -= streakPts;
          p.loseStreak = 0;
          streakEvent = `-${streakPts}`;
          addLog(state, `PENALIZARE! ${p.name} missed 5 bids in a row (-${streakPts} pts)!`);
        }
      }
    }

    rows.push({
      seatIndex: p.id,
      bid: p.bid,
      tricksWon: p.tricksWon,
      delta,
      total: p.score,
      streakEvent,
    });
  }

  state.scoreSheet.push({
    handIndex: state.handIndex,
    handSize: state.handSize,
    trumpSuit: state.trumpSuit,
    rows,
  });

  state.phase = WH_PHASES.HAND_SCORE;
  addLog(state, `Hand ${state.handIndex + 1} scored!`);
}

export function playWhistCard(state, seat, cardId) {
  if (state.phase !== WH_PHASES.PLAY_TRICK || seat !== state.currentTurnSeat) return false;
  const p = state.players[seat];
  if (cardId === 'PLAY_MASKED' && p.hand.length === 1) cardId = p.hand[0].id;
  const legal = getLegalWhistCards(p.hand, state.currentTrick, state.trumpSuit, state.mandatoryOvertrump);
  if (!legal.includes(cardId)) return false;

  const idx = p.hand.findIndex((c) => c.id === cardId);
  const [card] = p.hand.splice(idx, 1);
  state.currentTrick.push({ seatIndex: seat, card });
  addLog(state, `${p.name} played ${card.rank}${SUIT_META[card.suit].symbol}.`);

  const n = state.players.length;
  if (state.currentTrick.length < n) {
    state.currentTurnSeat = (seat + 1) % n;
    return true;
  }

  // Trick complete
  const winSeat = resolveTrickWinner(state.currentTrick, state.trumpSuit);
  state.players[winSeat].tricksWon += 1;
  state.lastTrick = {
    cards: [...state.currentTrick],
    winnerSeat: winSeat,
  };
  state.leadSeat = winSeat;
  addLog(state, `${state.players[winSeat].name} wins Trick ${state.trickNumber}!`);

  if (state.trickNumber >= state.handSize) {
    state.currentTrick = [];
    scoreCompletedHand(state);
  } else {
    state.phase = WH_PHASES.TRICK_PAUSE;
  }
  return true;
}

export function continueAfterTrick(state) {
  if (state.phase !== WH_PHASES.TRICK_PAUSE) return false;
  state.currentTrick = [];
  state.trickNumber += 1;
  state.currentTurnSeat = state.leadSeat;
  state.phase = WH_PHASES.PLAY_TRICK;
  return true;
}

export function startNextWhistHand(state) {
  if (state.phase !== WH_PHASES.HAND_SCORE) return false;
  if (state.handIndex + 1 >= state.schedule.length) {
    state.phase = WH_PHASES.GAME_OVER;
    const maxScore = Math.max(...state.players.map((p) => p.score));
    state.winners = state.players.filter((p) => p.score === maxScore).map((p) => p.id);
    addLog(state, `GAME OVER! Winner(s): ${state.players.filter((p) => p.score === maxScore).map((p) => p.name).join(', ')} (${maxScore} pts).`);
    return true;
  }
  state.handIndex += 1;
  state.dealerSeat = (state.dealerSeat + 1) % state.players.length;
  dealWhistHand(state);
  return true;
}

export function executeWhistAction(state, seat, action) {
  if (!action || !action.type) return false;
  const p = action.payload || {};
  switch (action.type) {
    case 'PLACE_BID':
      return placeWhistBid(state, seat, Number(p.bid));
    case 'PLAY_CARD':
      return playWhistCard(state, seat, p.cardId);
    case 'NEXT_TRICK':
      return continueAfterTrick(state);
    case 'NEXT_HAND':
      return startNextWhistHand(state);
    default:
      return false;
  }
}

export function isReverseForeheadHand(state) {
  return state.handSize === 1 && state.oneCardMode === 'forehead';
}

export function sanitizeWhistStateForNetwork(state) {
  const isForehead = isReverseForeheadHand(state);
  const isBlindBidding = state.handSize === 1 && state.oneCardMode === 'blind' && state.phase === WH_PHASES.BIDDING;

  const publicState = {
    gameId: 'whist',
    seed: state.seed,
    scheduleType: state.scheduleType,
    schedule: state.schedule,
    oneCardMode: state.oneCardMode,
    streaks: state.streaks,
    include1CardInStreaks: state.include1CardInStreaks,
    noThreeZeroBids: state.noThreeZeroBids,
    mandatoryOvertrump: state.mandatoryOvertrump,
    handIndex: state.handIndex,
    handSize: state.handSize,
    dealerSeat: state.dealerSeat,
    trumpCard: state.trumpCard,
    trumpSuit: state.trumpSuit,
    phase: state.phase,
    bidTurnSeat: state.bidTurnSeat,
    leadSeat: state.leadSeat,
    currentTurnSeat: state.currentTurnSeat,
    currentTrick: state.currentTrick,
    lastTrick: state.lastTrick,
    trickNumber: state.trickNumber,
    scoreSheet: state.scoreSheet,
    winners: state.winners,
    lastActionText: state.lastActionText,
    log: state.log.slice(-30),
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      colorName: p.colorName,
      isBot: p.isBot,
      score: p.score,
      handCount: p.hand.length,
      bid: p.bid,
      tricksWon: p.tricksWon,
      winStreak: p.winStreak,
      loseStreak: p.loseStreak,
      consecutiveZeroBids: p.consecutiveZeroBids,
    })),
  };

  const privateBySeat = {};
  for (const p of state.players) {
    const s = String(p.id);
    if (isForehead) {
      privateBySeat[s] = {
        hand: p.hand.map(() => ({ hidden: true })), // Own card masked!
        foreheadCards: state.players
          .filter((o) => o.id !== p.id)
          .map((o) => ({ seatIndex: o.id, name: o.name, card: o.hand[0] || null })),
      };
    } else if (isBlindBidding) {
      privateBySeat[s] = {
        hand: p.hand.map(() => ({ hidden: true })),
        foreheadCards: null,
      };
    } else {
      privateBySeat[s] = {
        hand: [...p.hand],
        foreheadCards: null,
      };
    }
  }

  return { publicState, privateBySeat };
}
