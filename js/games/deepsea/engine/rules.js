import { createRNG } from '../../../core/rng.js';

export const DSA_PHASES = {
  DECLARE_DIR: 'DECLARE_DIR',
  ROLL_DICE: 'ROLL_DICE',
  TREASURE_ACTION: 'TREASURE_ACTION',
  ROUND_END: 'ROUND_END',
  GAME_OVER: 'GAME_OVER',
};

export const TIER_META = {
  1: { tier: 1, symbol: '▲', name: 'Tier 1', color: '#4ade80' },
  2: { tier: 2, symbol: '■', name: 'Tier 2', color: '#38bdf8' },
  3: { tier: 3, symbol: '⬟', name: 'Tier 3', color: '#facc15' },
  4: { tier: 4, symbol: '⬢', name: 'Tier 4', color: '#f472b6' },
};

const TIER_VALUES = {
  1: [0, 0, 1, 1, 2, 2, 3, 3],
  2: [4, 4, 5, 5, 6, 6, 7, 7],
  3: [8, 8, 9, 9, 10, 10, 11, 11],
  4: [12, 12, 13, 13, 14, 14, 15, 15],
};

export function createInitialRuinPath(rng) {
  const path = [];
  let uid = 0;
  for (let tier = 1; tier <= 4; tier++) {
    const vals = TIER_VALUES[tier].slice();
    rng.shuffle(vals);
    for (const v of vals) {
      path.push({
        kind: 'CHIP',
        items: [{ uid: `DSA-${uid++}`, tier, value: v }],
      });
    }
  }
  return path;
}

export function createDeepSeaState({ players, seed = null }) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const clamped = players.slice(0, 6);
  const path = createInitialRuinPath(rng);

  const state = {
    gameId: 'deepsea',
    seed: actualSeed,
    rngState: rng.getState(),
    round: 1,
    maxRounds: 3,
    oxygen: 25,
    maxOxygen: 25,
    phase: DSA_PHASES.ROLL_DICE,
    startingSeat: 0,
    currentPlayerIndex: 0,
    lastReturnedSeat: 0,
    lastDice: null,
    path,
    lastActionText: '',
    roundSummary: null,
    winners: [],
    log: [],
    players: clamped.map((p, idx) => ({
      id: idx,
      name: p.name || `Diver ${idx + 1}`,
      color: p.color || '#38bdf8',
      colorName: p.colorName || 'Blue',
      isBot: !!p.isBot,
      pos: -1, // -1 = inside Submarine
      direction: 'DOWN',
      returnedToSub: false,
      carriedChips: [], // array of { kind: 'CHIP'|'STACK', items: [{ uid, tier, value }] }
      bankedScore: 0,
      bankedTreasures: [], // flat array of { uid, tier, value }
    })),
  };

  state.rngState = rng.getState();
  beginTurn(state, true);
  addLog(state, `Deep Sea Adventure started (${state.players.length} divers). Round 1 — O₂: 25!`);
  return state;
}

function addLog(state, text) {
  state.log.push(text);
  state.lastActionText = text;
  if (state.log.length > 80) state.log.shift();
}

function beginTurn(state, skipAdvance = false) {
  if (!skipAdvance) {
    const n = state.players.length;
    let found = -1;
    for (let i = 1; i <= n; i++) {
      const idx = (state.currentPlayerIndex + i) % n;
      if (!state.players[idx].returnedToSub) {
        found = idx;
        break;
      }
    }
    if (found === -1) {
      endRound(state);
      return;
    }
    state.currentPlayerIndex = found;
  }

  const p = state.players[state.currentPlayerIndex];
  // Step 1: Consume Oxygen equal to carriedChips.length (each stack counts as 1)
  const drain = p.carriedChips.length;
  if (drain > 0) {
    state.oxygen = Math.max(0, state.oxygen - drain);
    addLog(state, `${p.name} used ${drain} O₂ (Tank: ${state.oxygen}/25).`);
  }

  // Step 2: Declare Direction (only if currently DOWN and pos >= 0)
  if (p.direction === 'DOWN' && p.pos >= 0) {
    state.phase = DSA_PHASES.DECLARE_DIR;
  } else {
    state.phase = DSA_PHASES.ROLL_DICE;
  }
}

export function declareDirection(state, seatIndex, turnUp = false) {
  if (state.phase !== DSA_PHASES.DECLARE_DIR || state.currentPlayerIndex !== seatIndex) return false;
  const p = state.players[seatIndex];
  if (turnUp) {
    p.direction = 'UP';
    addLog(state, `${p.name} turned UP toward the Submarine!`);
  }
  state.phase = DSA_PHASES.ROLL_DICE;
  return true;
}

export function rollAndMove(state, seatIndex) {
  if (state.phase !== DSA_PHASES.ROLL_DICE || state.currentPlayerIndex !== seatIndex) return false;
  const p = state.players[seatIndex];
  const rng = createRNG(state.rngState);
  const faces = [1, 1, 2, 2, 3, 3];
  const d1 = faces[rng.int(0, 5)];
  const d2 = faces[rng.int(0, 5)];
  state.rngState = rng.getState();

  const raw = d1 + d2;
  const penalty = p.carriedChips.length;
  const steps = Math.max(0, raw - penalty);
  state.lastDice = { d1, d2, penalty, steps };

  const occupied = new Set(
    state.players
      .filter((other) => other.id !== seatIndex && !other.returnedToSub && other.pos >= 0)
      .map((other) => other.pos)
  );

  let curPos = p.pos;
  if (p.direction === 'DOWN') {
    for (let s = 0; s < steps; s++) {
      let nextPos = curPos + 1;
      while (occupied.has(nextPos) && nextPos < state.path.length) {
        nextPos++;
      }
      if (nextPos >= state.path.length) break;
      curPos = nextPos;
    }
    p.pos = curPos;
    addLog(state, `${p.name} rolled [${d1}+${d2}] − ${penalty} = ${steps} steps DOWN → depth ${p.pos + 1}.`);
  } else {
    for (let s = 0; s < steps; s++) {
      let nextPos = curPos - 1;
      while (occupied.has(nextPos) && nextPos >= 0) {
        nextPos--;
      }
      if (nextPos < 0) {
        curPos = -1;
        break;
      }
      curPos = nextPos;
    }
    p.pos = curPos;
    if (p.pos < 0) {
      p.returnedToSub = true;
      state.lastReturnedSeat = seatIndex;
      addLog(state, `${p.name} rolled [${d1}+${d2}] − ${penalty} = ${steps} steps UP and reached the Submarine!`);
      concludeTurn(state);
      return true;
    }
    addLog(state, `${p.name} rolled [${d1}+${d2}] − ${penalty} = ${steps} steps UP → depth ${p.pos + 1}.`);
  }

  // Step 4: Check if Treasure Action is available
  const space = state.path[p.pos];
  const canPick = space && (space.kind === 'CHIP' || space.kind === 'STACK');
  const canDrop = space && space.kind === 'BLANK' && p.carriedChips.length > 0;
  if (canPick || canDrop) {
    state.phase = DSA_PHASES.TREASURE_ACTION;
  } else {
    concludeTurn(state);
  }
  return true;
}

export function resolveTreasureAction(state, seatIndex, actionType, chipIdx = 0) {
  if (state.phase !== DSA_PHASES.TREASURE_ACTION || state.currentPlayerIndex !== seatIndex) return false;
  const p = state.players[seatIndex];
  const space = state.path[p.pos];
  if (!space) return false;

  if (actionType === 'PICK_UP') {
    if (space.kind !== 'CHIP' && space.kind !== 'STACK') return false;
    p.carriedChips.push({ kind: space.kind, items: space.items });
    state.path[p.pos] = { kind: 'BLANK', items: [] };
    addLog(state, `${p.name} picked up a ${space.kind === 'STACK' ? `Drowned Bundle (×${space.items.length})` : TIER_META[space.items[0].tier].name} relic!`);
    concludeTurn(state);
    return true;
  }

  if (actionType === 'DROP_CHIP') {
    if (space.kind !== 'BLANK' || chipIdx < 0 || chipIdx >= p.carriedChips.length) return false;
    const [dropped] = p.carriedChips.splice(chipIdx, 1);
    state.path[p.pos] = { kind: dropped.items.length > 1 ? 'STACK' : 'CHIP', items: dropped.items };
    addLog(state, `${p.name} dropped a relic onto Blank space ${p.pos + 1}.`);
    concludeTurn(state);
    return true;
  }

  if (actionType === 'DO_NOTHING') {
    concludeTurn(state);
    return true;
  }

  return false;
}

function concludeTurn(state) {
  const allReturned = state.players.every((p) => p.returnedToSub);
  if (allReturned || state.oxygen <= 0) {
    endRound(state);
    return;
  }
  beginTurn(state, false);
}

function endRound(state) {
  const survivors = [];
  const drowned = [];

  for (const p of state.players) {
    if (p.returnedToSub) {
      let pts = 0;
      for (const chip of p.carriedChips) {
        for (const item of chip.items) {
          pts += item.value;
          p.bankedTreasures.push(item);
        }
      }
      p.bankedScore += pts;
      survivors.push({ seatIndex: p.id, name: p.name, gained: pts });
      p.carriedChips = [];
    } else {
      drowned.push(p);
    }
  }

  // Sort drowned from deepest (largest pos) to shallowest
  drowned.sort((a, b) => b.pos - a.pos);

  // Collect drowned players' carried chips in order and bundle into stacks of up to 3
  const drownedItems = [];
  for (const dp of drowned) {
    for (const chip of dp.carriedChips) {
      for (const item of chip.items) {
        drownedItems.push(item);
      }
    }
    dp.carriedChips = [];
  }

  // Compress path: remove all BLANK chips
  state.path = state.path.filter((sp) => sp.kind !== 'BLANK');

  // Append drowned items in stacks of up to 3 at the bottom of the path
  for (let i = 0; i < drownedItems.length; i += 3) {
    const chunk = drownedItems.slice(i, i + 3);
    state.path.push({
      kind: chunk.length > 1 ? 'STACK' : 'CHIP',
      items: chunk,
    });
  }

  // Next starting seat: furthest diver when round ended, or last to return if all survived
  if (drowned.length > 0) {
    state.startingSeat = drowned[0].id;
  } else {
    state.startingSeat = state.lastReturnedSeat;
  }

  state.roundSummary = {
    round: state.round,
    survivors,
    drowned: drowned.map((d) => ({ seatIndex: d.id, name: d.name })),
  };

  if (state.round >= state.maxRounds) {
    const best = Math.max(...state.players.map((p) => p.bankedScore));
    let top = state.players.filter((p) => p.bankedScore === best);
    if (top.length > 1) {
      // Tiebreaker: Tier 4 -> Tier 3 -> Tier 2 -> Tier 1 banked count
      for (let tier = 4; tier >= 1 && top.length > 1; tier--) {
        const maxT = Math.max(
          ...top.map((p) => p.bankedTreasures.filter((t) => t.tier === tier).length)
        );
        top = top.filter((p) => p.bankedTreasures.filter((t) => t.tier === tier).length === maxT);
      }
    }
    state.winners = top.map((p) => p.id);
    state.phase = DSA_PHASES.GAME_OVER;
    addLog(state, `EXPEDITION COMPLETE! Winner: ${top.map((p) => p.name).join(' & ')} (${best} pts)!`);
  } else {
    state.phase = DSA_PHASES.ROUND_END;
    addLog(
      state,
      `Round ${state.round} ended! Survivors banked treasure; ${drowned.length} diver(s) drowned.`
    );
  }
}

export function startNextDeepSeaRound(state) {
  if (state.phase !== DSA_PHASES.ROUND_END) return false;
  state.round += 1;
  state.oxygen = state.maxOxygen;
  state.lastDice = null;
  state.roundSummary = null;
  for (const p of state.players) {
    p.pos = -1;
    p.direction = 'DOWN';
    p.returnedToSub = false;
    p.carriedChips = [];
  }
  state.currentPlayerIndex = state.startingSeat % state.players.length;
  beginTurn(state, true);
  addLog(state, `Round ${state.round} begins! ${state.players[state.currentPlayerIndex].name} dives first.`);
  return true;
}

export function sanitizeDeepSeaStateForNetwork(state) {
  // Unbanked chips remain face-down (only tier shape is visible publicly!)
  const publicPath = state.path.map((sp) => ({
    kind: sp.kind,
    items: sp.items.map((it) => ({ uid: it.uid, tier: it.tier })),
  }));
  const publicPlayers = state.players.map((p) => ({
    ...p,
    carriedChips: p.carriedChips.map((c) => ({
      kind: c.kind,
      items: c.items.map((it) => ({ uid: it.uid, tier: it.tier })),
    })),
  }));
  return {
    publicState: {
      ...state,
      path: publicPath,
      players: publicPlayers,
    },
    privateBySeat: {},
  };
}

export function hydrateDeepSeaClientState(publicState) {
  return publicState;
}
