import { createRNG } from '../../../core/rng.js';

export const SKL_PHASES = {
  OPENING_PLACE: 'OPENING_PLACE',
  STACK_OR_BID: 'STACK_OR_BID',
  BIDDING: 'BIDDING',
  REVEAL: 'REVEAL',
  CHOOSE_OWN_DISCARD: 'CHOOSE_OWN_DISCARD',
  ROUND_END: 'ROUND_END',
  GAME_OVER: 'GAME_OVER',
};

export function createSkullState({ players, seed = null }) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const clamped = players.slice(0, 6);

  const state = {
    gameId: 'skull',
    seed: actualSeed,
    rngState: rng.getState(),
    round: 1,
    phase: SKL_PHASES.OPENING_PLACE,
    startingSeat: 0,
    currentPlayerIndex: 0,
    currentBid: 0,
    highestBidderSeat: null,
    challengerSeat: null,
    flippedFlowers: 0,
    hitSkullOwnerSeat: null,
    skullFlash: false,
    lastActionText: '',
    winners: [],
    log: [],
    players: clamped.map((p, idx) => ({
      id: idx,
      name: p.name || `Player ${idx + 1}`,
      color: p.color || '#38bdf8',
      colorName: p.colorName || 'Blue',
      isBot: !!p.isBot,
      points: 0,
      eliminated: false,
      passedBid: false,
      // Pool of owned discs: 3 FLOWERS + 1 SKULL
      pool: ['FLOWER', 'FLOWER', 'FLOWER', 'SKULL'],
      hand: ['FLOWER', 'FLOWER', 'FLOWER', 'SKULL'],
      stack: [], // [{ type: 'FLOWER'|'SKULL', revealed: false }]
    })),
  };

  addLog(state, `Skull match started (${state.players.length} players). Everyone secretly place 1 opening disc!`);
  return state;
}

function addLog(state, text) {
  state.log.push(text);
  state.lastActionText = text;
  if (state.log.length > 80) state.log.shift();
}

export function getTotalDiscsOnTable(state) {
  return state.players.reduce((acc, p) => acc + (p.eliminated ? 0 : p.stack.length), 0);
}

export function getSkullAllowedActors(state) {
  if (!state || state.phase === SKL_PHASES.GAME_OVER) return [];
  if (state.phase === SKL_PHASES.OPENING_PLACE) {
    return state.players
      .filter((p) => !p.eliminated && p.stack.length === 0)
      .map((p) => p.id);
  }
  if (state.phase === SKL_PHASES.REVEAL || state.phase === SKL_PHASES.CHOOSE_OWN_DISCARD) {
    return state.challengerSeat !== null ? [state.challengerSeat] : [];
  }
  if (state.phase === SKL_PHASES.ROUND_END) {
    return [0]; // Host advances round
  }
  return [state.currentPlayerIndex];
}

function nextActiveSeat(state, fromSeat, filterFn = () => true) {
  const n = state.players.length;
  for (let i = 1; i <= n; i++) {
    const idx = (fromSeat + i) % n;
    const p = state.players[idx];
    if (!p.eliminated && filterFn(p)) return idx;
  }
  return fromSeat;
}

export function placeOpeningDisc(state, seatIndex, discType) {
  if (state.phase !== SKL_PHASES.OPENING_PLACE) return false;
  const p = state.players[seatIndex];
  if (!p || p.eliminated || p.stack.length > 0) return false;
  const handIdx = p.hand.indexOf(discType);
  if (handIdx === -1) return false;

  p.hand.splice(handIdx, 1);
  p.stack.push({ type: discType, revealed: false });

  const remainingUnplaced = state.players.filter((pl) => !pl.eliminated && pl.stack.length === 0);
  if (remainingUnplaced.length === 0) {
    state.phase = SKL_PHASES.STACK_OR_BID;
    state.currentPlayerIndex = state.startingSeat;
    if (state.players[state.currentPlayerIndex].eliminated) {
      state.currentPlayerIndex = nextActiveSeat(state, state.currentPlayerIndex);
    }
    addLog(state, `All opening discs placed! ${state.players[state.currentPlayerIndex].name}'s turn to stack or open bidding.`);
  } else {
    addLog(state, `${p.name} placed their opening disc.`);
  }
  return true;
}

export function stackDisc(state, seatIndex, discType) {
  if (state.phase !== SKL_PHASES.STACK_OR_BID || state.currentPlayerIndex !== seatIndex) return false;
  const p = state.players[seatIndex];
  if (!p || p.eliminated || p.hand.length === 0) return false;
  const handIdx = p.hand.indexOf(discType);
  if (handIdx === -1) return false;

  p.hand.splice(handIdx, 1);
  p.stack.push({ type: discType, revealed: false });
  state.currentPlayerIndex = nextActiveSeat(state, seatIndex);
  addLog(state, `${p.name} added a disc to their stack (Total on table: ${getTotalDiscsOnTable(state)}).`);
  return true;
}

export function openBidding(state, seatIndex, bid) {
  if (state.phase !== SKL_PHASES.STACK_OR_BID || state.currentPlayerIndex !== seatIndex) return false;
  const p = state.players[seatIndex];
  if (!p || p.eliminated) return false;
  const maxBid = getTotalDiscsOnTable(state);
  const b = Math.floor(Number(bid));
  if (!Number.isFinite(b) || b < 1 || b > maxBid) return false;

  for (const pl of state.players) pl.passedBid = false;
  state.currentBid = b;
  state.highestBidderSeat = seatIndex;

  if (b === maxBid) {
    enterRevealPhase(state, seatIndex);
  } else {
    state.phase = SKL_PHASES.BIDDING;
    state.currentPlayerIndex = nextActiveSeat(state, seatIndex, (pl) => !pl.passedBid);
    addLog(state, `${p.name} opened bidding at ${b}!`);
  }
  return true;
}

export function raiseBid(state, seatIndex, bid) {
  if (state.phase !== SKL_PHASES.BIDDING || state.currentPlayerIndex !== seatIndex) return false;
  const p = state.players[seatIndex];
  if (!p || p.eliminated || p.passedBid) return false;
  const maxBid = getTotalDiscsOnTable(state);
  const b = Math.floor(Number(bid));
  if (!Number.isFinite(b) || b <= state.currentBid || b > maxBid) return false;

  state.currentBid = b;
  state.highestBidderSeat = seatIndex;

  if (b === maxBid) {
    enterRevealPhase(state, seatIndex);
  } else {
    state.currentPlayerIndex = nextActiveSeat(state, seatIndex, (pl) => !pl.passedBid);
    addLog(state, `${p.name} raised the bid to ${b}!`);
  }
  return true;
}

export function passBid(state, seatIndex) {
  if (state.phase !== SKL_PHASES.BIDDING || state.currentPlayerIndex !== seatIndex) return false;
  const p = state.players[seatIndex];
  if (!p || p.eliminated || p.passedBid) return false;
  if (seatIndex === state.highestBidderSeat) return false;

  p.passedBid = true;
  addLog(state, `${p.name} passed.`);

  const unpassed = state.players.filter((pl) => !pl.eliminated && !pl.passedBid);
  if (unpassed.length <= 1) {
    enterRevealPhase(state, state.highestBidderSeat);
  } else {
    state.currentPlayerIndex = nextActiveSeat(state, seatIndex, (pl) => !pl.passedBid);
  }
  return true;
}

function enterRevealPhase(state, challengerSeat) {
  state.phase = SKL_PHASES.REVEAL;
  state.challengerSeat = challengerSeat;
  state.currentPlayerIndex = challengerSeat;
  state.flippedFlowers = 0;
  state.hitSkullOwnerSeat = null;
  state.skullFlash = false;
  addLog(
    state,
    `${state.players[challengerSeat].name} won the bid (${state.currentBid})! Flip your own stack first.`
  );
}

export function hasUnflippedOwnDiscs(state, challengerSeat) {
  const p = state.players[challengerSeat];
  return p && p.stack.some((d) => !d.revealed);
}

export function revealStackDisc(state, seatIndex, targetSeat) {
  if (state.phase !== SKL_PHASES.REVEAL || seatIndex !== state.challengerSeat) return false;
  const target = state.players[targetSeat];
  if (!target || target.eliminated) return false;

  // Mandatory own-stack first rule
  if (targetSeat !== seatIndex && hasUnflippedOwnDiscs(state, seatIndex)) {
    return false;
  }

  // Flip top-most unrevealed disc
  let topUnrevealedIdx = -1;
  for (let i = target.stack.length - 1; i >= 0; i--) {
    if (!target.stack[i].revealed) {
      topUnrevealedIdx = i;
      break;
    }
  }
  if (topUnrevealedIdx === -1) return false;

  const disc = target.stack[topUnrevealedIdx];
  disc.revealed = true;

  if (disc.type === 'SKULL') {
    state.skullFlash = true;
    state.hitSkullOwnerSeat = targetSeat;
    if (targetSeat === seatIndex) {
      addLog(state, `${target.name} flipped their OWN SKULL! Choose 1 disc to permanently discard.`);
      if (target.pool.length <= 1) {
        discardOwnPoolDisc(state, seatIndex, 0);
      } else {
        state.phase = SKL_PHASES.CHOOSE_OWN_DISCARD;
      }
    } else {
      // Opponent's Skull: blindly/randomly remove 1 disc from Challenger's pool
      const challenger = state.players[seatIndex];
      const rng = createRNG(state.rngState);
      const rmIdx = rng.int(0, Math.max(0, challenger.pool.length - 1));
      state.rngState = rng.getState();
      challenger.pool.splice(rmIdx, 1);
      addLog(
        state,
        `SKULL! ${challenger.name} hit ${target.name}'s Skull and blindly lost 1 disc (${challenger.pool.length} left).`
      );
      finalizeRoundLoss(state, challenger, targetSeat);
    }
    return true;
  }

  // Flower!
  state.flippedFlowers += 1;
  addLog(state, `${state.players[seatIndex].name} flipped a Flower on ${target.name}'s mat (${state.flippedFlowers}/${state.currentBid}).`);

  if (state.flippedFlowers >= state.currentBid) {
    const challenger = state.players[seatIndex];
    challenger.points += 1;
    addLog(state, `SUCCESS! ${challenger.name} revealed ${state.currentBid} Flowers and scored +1 point (${challenger.points}/2)!`);
    if (challenger.points >= 2) {
      state.winners = [challenger.id];
      state.phase = SKL_PHASES.GAME_OVER;
      addLog(state, `GAME OVER! ${challenger.name} wins with 2 points!`);
    } else {
      state.startingSeat = challenger.id;
      state.phase = SKL_PHASES.ROUND_END;
    }
  }
  return true;
}

export function discardOwnPoolDisc(state, seatIndex, poolIndex) {
  if (state.phase !== SKL_PHASES.CHOOSE_OWN_DISCARD && state.phase !== SKL_PHASES.REVEAL) return false;
  if (seatIndex !== state.challengerSeat) return false;
  const challenger = state.players[seatIndex];
  if (!challenger || poolIndex < 0 || poolIndex >= challenger.pool.length) return false;

  const [removed] = challenger.pool.splice(poolIndex, 1);
  addLog(state, `${challenger.name} discarded a ${removed} (${challenger.pool.length} discs left).`);
  finalizeRoundLoss(state, challenger, seatIndex);
  return true;
}

function finalizeRoundLoss(state, challenger, skullOwnerSeat) {
  if (challenger.pool.length <= 0) {
    challenger.eliminated = true;
    addLog(state, `${challenger.name} has 0 discs left and is ELIMINATED!`);
  }
  const alive = state.players.filter((p) => !p.eliminated);
  if (alive.length <= 1) {
    state.winners = alive.map((p) => p.id);
    state.phase = SKL_PHASES.GAME_OVER;
    addLog(state, `GAME OVER! ${alive[0]?.name || 'Winner'} is the last survivor!`);
    return;
  }
  if (!challenger.eliminated) {
    state.startingSeat = challenger.id;
  } else if (!state.players[skullOwnerSeat].eliminated) {
    state.startingSeat = skullOwnerSeat;
  } else {
    state.startingSeat = nextActiveSeat(state, challenger.id);
  }
  state.phase = SKL_PHASES.ROUND_END;
}

export function startNextSkullRound(state) {
  if (state.phase !== SKL_PHASES.ROUND_END) return false;
  state.round += 1;
  state.currentBid = 0;
  state.highestBidderSeat = null;
  state.challengerSeat = null;
  state.flippedFlowers = 0;
  state.hitSkullOwnerSeat = null;
  state.skullFlash = false;
  for (const p of state.players) {
    p.passedBid = false;
    p.stack = [];
    p.hand = p.eliminated ? [] : p.pool.slice();
  }
  state.phase = SKL_PHASES.OPENING_PLACE;
  state.currentPlayerIndex = state.startingSeat;
  addLog(state, `Round ${state.round} started! Everyone secretly place 1 opening disc.`);
  return true;
}

export function sanitizeSkullStateForNetwork(state) {
  const revealAll = state.phase === SKL_PHASES.ROUND_END || state.phase === SKL_PHASES.GAME_OVER;
  const publicPlayers = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    colorName: p.colorName,
    isBot: p.isBot,
    points: p.points,
    eliminated: p.eliminated,
    passedBid: p.passedBid,
    poolCount: p.pool.length,
    handCount: p.hand.length,
    stack: p.stack.map((d) =>
      d.revealed || revealAll ? { type: d.type, revealed: d.revealed } : { hidden: true, revealed: false }
    ),
  }));

  const publicState = {
    gameId: 'skull',
    seed: state.seed,
    round: state.round,
    phase: state.phase,
    startingSeat: state.startingSeat,
    currentPlayerIndex: state.currentPlayerIndex,
    currentBid: state.currentBid,
    highestBidderSeat: state.highestBidderSeat,
    challengerSeat: state.challengerSeat,
    flippedFlowers: state.flippedFlowers,
    hitSkullOwnerSeat: state.hitSkullOwnerSeat,
    skullFlash: state.skullFlash,
    lastActionText: state.lastActionText,
    winners: state.winners,
    log: state.log.slice(-40),
    players: publicPlayers,
  };

  const privateBySeat = {};
  for (const p of state.players) {
    privateBySeat[String(p.id)] = {
      seatIndex: p.id,
      pool: p.pool.slice(),
      hand: p.hand.slice(),
      stack: p.stack.map((d) => ({ ...d })),
    };
  }

  return { publicState, privateBySeat };
}

export function hydrateSkullClientState(publicState, privateState, mySeatIndex) {
  const players = publicState.players.map((p) => {
    if (p.id === mySeatIndex && privateState) {
      return {
        ...p,
        pool: privateState.pool.slice(),
        hand: privateState.hand.slice(),
        stack: privateState.stack.map((d) => ({ ...d })),
      };
    }
    return {
      ...p,
      pool: Array.from({ length: p.poolCount }, () => 'HIDDEN'),
      hand: Array.from({ length: p.handCount }, () => 'HIDDEN'),
    };
  });
  return { ...publicState, players };
}
