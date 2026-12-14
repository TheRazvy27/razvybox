import { createRNG } from '../../../core/rng.js';

export const SCT_PHASES = {
  FLIP_DECISION: 'FLIP_DECISION',
  PLAY: 'PLAY',
  ROUND_END: 'ROUND_END',
  GAME_OVER: 'GAME_OVER',
};

export function createScoutDeck(playerCount, rng = null) {
  const deck = [];
  let uid = 0;
  for (let a = 1; a <= 10; a++) {
    for (let b = a + 1; b <= 10; b++) {
      if (playerCount <= 3 && (a === 10 || b === 10)) continue;
      if (playerCount === 4 && a === 9 && b === 10) continue;
      const flipStart = rng ? rng.next() < 0.5 : false;
      deck.push({
        uid: `SCT-${uid++}`,
        top: flipStart ? b : a,
        bottom: flipStart ? a : b,
      });
    }
  }
  if (rng) rng.shuffle(deck);
  return deck;
}

export function evaluateScoutCombo(cards) {
  if (!Array.isArray(cards) || cards.length === 0) return null;
  const nums = cards.map((c) => c.top);
  if (nums.length === 1) {
    return { type: 'SET', count: 1, value: nums[0] };
  }
  if (nums.every((v) => v === nums[0])) {
    return { type: 'SET', count: nums.length, value: nums[0] };
  }
  let asc = true;
  let desc = true;
  for (let i = 1; i < nums.length; i++) {
    if (nums[i] !== nums[i - 1] + 1) asc = false;
    if (nums[i] !== nums[i - 1] - 1) desc = false;
  }
  if (asc || desc) {
    return { type: 'RUN', count: nums.length, value: Math.min(...nums) };
  }
  return null;
}

export function doesComboBeat(newCombo, curCombo) {
  if (!newCombo) return false;
  if (!curCombo) return true;
  if (newCombo.count !== curCombo.count) return newCombo.count > curCombo.count;
  if (newCombo.type !== curCombo.type) return newCombo.type === 'SET';
  return newCombo.value > curCombo.value;
}

export function createScoutState({ players, seed = null }) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const clamped = players.slice(0, 5);

  const state = {
    gameId: 'scout',
    seed: actualSeed,
    rngState: rng.getState(),
    round: 1,
    maxRounds: clamped.length,
    phase: SCT_PHASES.FLIP_DECISION,
    startingSeat: 0,
    currentPlayerIndex: 0,
    flipDecisions: {},
    tableShow: null, // { ownerSeat, cards: [...], combo }
    inScoutAndShow: false,
    lastRoundSummary: null,
    lastActionText: '',
    winners: [],
    log: [],
    players: clamped.map((p, idx) => ({
      id: idx,
      name: p.name || `Player ${idx + 1}`,
      color: p.color || '#fb923c',
      colorName: p.colorName || 'Orange',
      isBot: !!p.isBot,
      score: 0,
      hand: [],
      capturedCount: 0,
      scoutTokens: 0,
      snsTokens: clamped.length === 2 ? 3 : 1,
    })),
  };

  setupScoutRound(state);
  return state;
}

function addLog(state, text) {
  state.log.push(text);
  state.lastActionText = text;
  if (state.log.length > 80) state.log.shift();
}

function setupScoutRound(state) {
  const rng = createRNG(state.rngState);
  const deck = createScoutDeck(state.players.length, rng);
  state.rngState = rng.getState();

  const handSize =
    state.players.length === 2
      ? 11
      : state.players.length === 3
        ? 12
        : state.players.length === 4
          ? 11
          : 9;

  state.flipDecisions = {};
  state.tableShow = null;
  state.inScoutAndShow = false;
  state.lastRoundSummary = null;
  state.phase = SCT_PHASES.FLIP_DECISION;
  state.currentPlayerIndex = state.startingSeat % state.players.length;

  for (const p of state.players) {
    p.hand = Array.from({ length: handSize }, () => deck.pop());
    p.capturedCount = 0;
    p.scoutTokens = 0;
    p.snsTokens = state.players.length === 2 ? 3 : 1;
  }
  addLog(state, `Scout Round ${state.round}/${state.maxRounds} dealt! Choose Keep or Flip 180° for your hand.`);
}

export function getScoutAllowedActors(state) {
  if (!state || state.phase === SCT_PHASES.GAME_OVER) return [];
  if (state.phase === SCT_PHASES.FLIP_DECISION) {
    return state.players
      .filter((p) => !state.flipDecisions[p.id])
      .map((p) => p.id);
  }
  if (state.phase === SCT_PHASES.ROUND_END) return [0];
  return [state.currentPlayerIndex];
}

export function submitHandFlip(state, seatIndex, flip = false) {
  if (state.phase !== SCT_PHASES.FLIP_DECISION) return false;
  const p = state.players[seatIndex];
  if (!p || state.flipDecisions[seatIndex]) return false;

  if (flip) {
    p.hand = p.hand.slice().reverse().map((c) => ({
      uid: c.uid,
      top: c.bottom,
      bottom: c.top,
    }));
  }
  state.flipDecisions[seatIndex] = flip ? 'FLIP' : 'KEEP';

  if (getScoutAllowedActors(state).length === 0) {
    state.phase = SCT_PHASES.PLAY;
    addLog(state, `All hands locked! ${state.players[state.currentPlayerIndex].name} opens the Show.`);
  }
  return true;
}

export function playScoutShow(state, seatIndex, startIdx, endIdx) {
  if (state.phase !== SCT_PHASES.PLAY || state.currentPlayerIndex !== seatIndex) return false;
  const p = state.players[seatIndex];
  if (!p || startIdx < 0 || endIdx >= p.hand.length || startIdx > endIdx) return false;

  const slice = p.hand.slice(startIdx, endIdx + 1);
  const combo = evaluateScoutCombo(slice);
  if (!combo) return false;
  if (state.tableShow && !doesComboBeat(combo, state.tableShow.combo)) return false;

  p.hand.splice(startIdx, endIdx - startIdx + 1);
  if (state.tableShow) {
    p.capturedCount += state.tableShow.cards.length;
  }
  state.tableShow = {
    ownerSeat: seatIndex,
    cards: slice,
    combo,
  };
  state.inScoutAndShow = false;

  addLog(state, `${p.name} played SHOW [${slice.map((c) => c.top).join('-')}].`);

  if (p.hand.length === 0) {
    finishScoutRound(state, null);
    return true;
  }

  advanceScoutTurn(state);
  return true;
}

export function scoutTableCard(state, seatIndex, { side, flip = false, insertIdx, useScoutAndShow = false }) {
  if (state.phase !== SCT_PHASES.PLAY || state.currentPlayerIndex !== seatIndex) return false;
  if (state.inScoutAndShow || !state.tableShow || state.tableShow.cards.length === 0) return false;
  if (state.tableShow.ownerSeat === seatIndex) return false;

  const p = state.players[seatIndex];
  if (!p) return false;
  if (useScoutAndShow && p.snsTokens <= 0) return false;
  if (insertIdx < 0 || insertIdx > p.hand.length) return false;
  if (side !== 'LEFT' && side !== 'RIGHT') return false;

  const taken = side === 'LEFT' ? state.tableShow.cards.shift() : state.tableShow.cards.pop();
  const card = flip ? { uid: taken.uid, top: taken.bottom, bottom: taken.top } : { ...taken };
  p.hand.splice(insertIdx, 0, card);

  const owner = state.players[state.tableShow.ownerSeat];
  if (owner) owner.scoutTokens += 1;

  if (state.tableShow.cards.length === 0) {
    state.tableShow = null;
  } else {
    state.tableShow.combo = evaluateScoutCombo(state.tableShow.cards);
  }

  if (useScoutAndShow) {
    p.snsTokens -= 1;
    state.inScoutAndShow = true;
    addLog(state, `${p.name} used SCOUT & SHOW (took ${card.top}) — now play a Show!`);
    return true;
  }

  addLog(state, `${p.name} scouted ${card.top} (+1 VP to ${owner?.name}).`);
  advanceScoutTurn(state);
  return true;
}

function advanceScoutTurn(state) {
  const next = (state.currentPlayerIndex + 1) % state.players.length;
  if (state.tableShow && next === state.tableShow.ownerSeat) {
    // Table Show went all the way around unbeaten!
    finishScoutRound(state, state.tableShow.ownerSeat);
    return;
  }
  state.currentPlayerIndex = next;
}

function finishScoutRound(state, unbeatenOwnerSeat) {
  const breakdown = state.players.map((p) => {
    const handPenalty = p.id === unbeatenOwnerSeat ? 0 : p.hand.length;
    const roundPts = p.capturedCount + p.scoutTokens - handPenalty;
    p.score += roundPts;
    return {
      seatIndex: p.id,
      name: p.name,
      captured: p.capturedCount,
      scoutTokens: p.scoutTokens,
      handPenalty,
      roundPts,
      total: p.score,
    };
  });

  state.lastRoundSummary = {
    round: state.round,
    unbeatenOwnerSeat,
    breakdown,
  };

  if (state.round >= state.maxRounds) {
    const best = Math.max(...state.players.map((p) => p.score));
    state.winners = state.players.filter((p) => p.score === best).map((p) => p.id);
    state.phase = SCT_PHASES.GAME_OVER;
    addLog(state, `SCOUT COMPLETE! Winner: ${state.winners.map((id) => state.players[id].name).join(' & ')} (${best} pts)!`);
  } else {
    state.phase = SCT_PHASES.ROUND_END;
    addLog(state, `Round ${state.round} complete!`);
  }
}

export function startNextScoutRound(state) {
  if (state.phase !== SCT_PHASES.ROUND_END) return false;
  state.round += 1;
  state.startingSeat = (state.startingSeat + 1) % state.players.length;
  setupScoutRound(state);
  return true;
}

export function sanitizeScoutStateForNetwork(state) {
  const revealAll = state.phase === SCT_PHASES.ROUND_END || state.phase === SCT_PHASES.GAME_OVER;
  const publicPlayers = state.players.map((p) => ({
    ...p,
    handCount: p.hand.length,
    hand: revealAll ? p.hand.map((c) => ({ ...c })) : Array.from({ length: p.hand.length }, () => ({ hidden: true })),
  }));
  const publicState = {
    ...state,
    flipDecisions: Object.fromEntries(
      Object.entries(state.flipDecisions).map(([k, v]) => [k, v ? 'LOCKED' : null])
    ),
    players: publicPlayers,
  };
  const privateBySeat = {};
  for (const p of state.players) {
    privateBySeat[String(p.id)] = {
      seatIndex: p.id,
      hand: p.hand.map((c) => ({ ...c })),
      myFlip: state.flipDecisions[p.id] || null,
    };
  }
  return { publicState, privateBySeat };
}

export function hydrateScoutClientState(publicState, privateState, mySeatIndex) {
  const players = publicState.players.map((p) => {
    if (p.id === mySeatIndex && privateState?.hand) {
      return { ...p, hand: privateState.hand.map((c) => ({ ...c })) };
    }
    return p;
  });
  return { ...publicState, players };
}
