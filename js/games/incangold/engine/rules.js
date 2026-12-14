import { createRNG } from '../../../core/rng.js';

export const IG_PHASES = {
  DECISION: 'DECISION',
  EXPEDITION_END: 'EXPEDITION_END',
  GAME_OVER: 'GAME_OVER',
};

export const IG_TREASURE_VALUES = [1, 2, 3, 4, 5, 5, 7, 7, 9, 11, 11, 13, 14, 15, 17];
export const IG_HAZARD_TYPES = ['SNAKES', 'SPIDERS', 'MUMMY', 'LAVA', 'BOULDER'];

export const IG_HAZARD_META = {
  SNAKES: { name: 'Vipers', color: '#4ade80', accent: '#ef4444' },
  SPIDERS: { name: 'Spiders', color: '#a855f7', accent: '#f8fafc' },
  MUMMY: { name: 'Mummy', color: '#facc15', accent: '#fb923c' },
  LAVA: { name: 'Molten Lava', color: '#ef4444', accent: '#facc15' },
  BOULDER: { name: 'Boulder', color: '#94a3b8', accent: '#f59e0b' },
};

export function createBaseTempleDeck() {
  const deck = [];
  let uid = 0;
  for (const val of IG_TREASURE_VALUES) {
    deck.push({ uid: `IG-T-${uid++}`, kind: 'TREASURE', value: val });
  }
  for (const h of IG_HAZARD_TYPES) {
    for (let i = 0; i < 3; i++) {
      deck.push({ uid: `IG-H-${h}-${i}`, kind: 'HAZARD', hazardType: h });
    }
  }
  return deck;
}

export function createIncanGoldState({ players, seed = null }) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const clamped = players.slice(0, 8);

  const state = {
    gameId: 'incangold',
    seed: actualSeed,
    rngState: rng.getState(),
    expedition: 1,
    maxExpeditions: 5,
    phase: IG_PHASES.DECISION,
    persistentDeck: createBaseTempleDeck(), // 30 base cards; hazards & claimed/unclaimed revealed artifacts removed permanently
    expeditionDeck: [],
    revealedPath: [], // [{ card, remainderGems, claimed }]
    activeHazards: {}, // hazardType -> count
    decisions: {}, // seatIndex -> 'STAY' | 'RETREAT'
    collapsed: false,
    lastResolution: '',
    lastActionText: '',
    winners: [],
    log: [],
    players: clamped.map((p, idx) => ({
      id: idx,
      name: p.name || `Explorer ${idx + 1}`,
      color: p.color || '#facc15',
      colorName: p.colorName || 'Yellow',
      isBot: !!p.isBot,
      inTemple: true,
      pocket: 0,
      campChest: 0,
    })),
  };

  startExpedition(state);
  return state;
}

function addLog(state, text) {
  state.log.push(text);
  state.lastActionText = text;
  if (state.log.length > 80) state.log.shift();
}

function startExpedition(state) {
  const rng = createRNG(state.rngState);
  const artifactVal = state.expedition <= 3 ? 5 : 10;
  const artifactCard = {
    uid: `IG-A-${state.expedition}`,
    kind: 'ARTIFACT',
    expeditionNum: state.expedition,
    value: artifactVal,
  };

  const deck = [...state.persistentDeck.map((c) => ({ ...c })), artifactCard];
  rng.shuffle(deck);
  state.rngState = rng.getState();

  state.expeditionDeck = deck;
  state.revealedPath = [];
  state.activeHazards = {};
  state.decisions = {};
  state.collapsed = false;
  state.lastResolution = '';
  for (const p of state.players) {
    p.inTemple = true;
    p.pocket = 0;
  }
  state.phase = IG_PHASES.DECISION;
  addLog(state, `Expedition ${state.expedition}/5 started! Flipping Chamber 1...`);
  flipNextChamber(state);
}

function flipNextChamber(state) {
  if (state.expeditionDeck.length === 0) {
    // Safety end if deck exhausted
    for (const p of state.players) {
      if (p.inTemple) {
        p.campChest += p.pocket;
        p.pocket = 0;
        p.inTemple = false;
      }
    }
    finishExpedition(state);
    return;
  }

  const card = state.expeditionDeck.pop();
  const explorers = state.players.filter((p) => p.inTemple);

  if (card.kind === 'TREASURE') {
    const share = explorers.length > 0 ? Math.floor(card.value / explorers.length) : 0;
    const rem = explorers.length > 0 ? card.value % explorers.length : card.value;
    for (const ex of explorers) ex.pocket += share;
    state.revealedPath.push({ card, remainderGems: rem, claimed: false });
    addLog(state, `Chamber ${state.revealedPath.length}: ${card.value} Gems! (+${share} each, ${rem} left on path).`);
    return;
  }

  if (card.kind === 'ARTIFACT') {
    state.revealedPath.push({ card, remainderGems: 0, claimed: false });
    addLog(state, `Chamber ${state.revealedPath.length}: ARTIFACT #${card.expeditionNum} (${card.value} Gems)! Retreat ALONE to claim it.`);
    return;
  }

  // HAZARD
  state.revealedPath.push({ card, remainderGems: 0, claimed: false });
  const prevCount = state.activeHazards[card.hazardType] || 0;
  state.activeHazards[card.hazardType] = prevCount + 1;

  if (prevCount >= 1) {
    // 2nd copy of exact same hazard -> TEMPLE COLLAPSES!
    state.collapsed = true;
    for (const ex of explorers) {
      ex.pocket = 0;
      ex.inTemple = false;
    }
    // Permanently remove 1 copy of triggering hazard from persistentDeck
    const rmIdx = state.persistentDeck.findIndex(
      (c) => c.kind === 'HAZARD' && c.hazardType === card.hazardType
    );
    if (rmIdx !== -1) state.persistentDeck.splice(rmIdx, 1);

    addLog(
      state,
      `COLLAPSE! 2nd ${IG_HAZARD_META[card.hazardType].name} appeared! All explorers inside lost their pockets.`
    );
    finishExpedition(state);
  } else {
    addLog(state, `Chamber ${state.revealedPath.length}: 1st ${IG_HAZARD_META[card.hazardType].name} hazard! Proceed carefully.`);
  }
}

export function getIncanGoldAllowedActors(state) {
  if (!state || state.phase !== IG_PHASES.DECISION) {
    if (state?.phase === IG_PHASES.EXPEDITION_END) return [0];
    return [];
  }
  return state.players
    .filter((p) => p.inTemple && !state.decisions[p.id])
    .map((p) => p.id);
}

export function submitIncanDecision(state, seatIndex, choice) {
  if (state.phase !== IG_PHASES.DECISION) return false;
  if (choice !== 'STAY' && choice !== 'RETREAT') return false;
  const p = state.players[seatIndex];
  if (!p || !p.inTemple || state.decisions[seatIndex]) return false;

  state.decisions[seatIndex] = choice;

  const undecided = getIncanGoldAllowedActors(state);
  if (undecided.length === 0) {
    resolveAllDecisions(state);
  }
  return true;
}

function resolveAllDecisions(state) {
  const retreating = state.players.filter(
    (p) => p.inTemple && state.decisions[p.id] === 'RETREAT'
  );
  state.decisions = {};

  if (retreating.length > 0) {
    // Bank pocket gems
    for (const rp of retreating) {
      rp.campChest += rp.pocket;
      rp.pocket = 0;
      rp.inTemple = false;
    }

    // Sum all remainder gems on revealed path
    let totalRem = 0;
    let lastGemEntry = null;
    for (const entry of state.revealedPath) {
      if (entry.remainderGems > 0) {
        totalRem += entry.remainderGems;
        entry.remainderGems = 0;
        lastGemEntry = entry;
      }
    }
    const bonusEach = Math.floor(totalRem / retreating.length);
    const leftover = totalRem % retreating.length;
    for (const rp of retreating) rp.campChest += bonusEach;
    if (lastGemEntry && leftover > 0) lastGemEntry.remainderGems = leftover;

    // Solo-retreat Artifact claim rule
    let artifactClaimed = 0;
    if (retreating.length === 1) {
      for (const entry of state.revealedPath) {
        if (entry.card.kind === 'ARTIFACT' && !entry.claimed) {
          entry.claimed = true;
          retreating[0].campChest += entry.card.value;
          artifactClaimed += entry.card.value;
        }
      }
    }

    const rNames = retreating.map((r) => r.name).join(', ');
    state.lastResolution = `${rNames} retreated (+${bonusEach} path gem(s)${artifactClaimed ? ` + ${artifactClaimed} Artifact` : ''}).`;
    addLog(state, state.lastResolution);
  } else {
    state.lastResolution = 'Everyone pressed deeper into the temple!';
    addLog(state, state.lastResolution);
  }

  const stillInside = state.players.filter((p) => p.inTemple);
  if (stillInside.length === 0) {
    finishExpedition(state);
  } else {
    flipNextChamber(state);
  }
}

function finishExpedition(state) {
  if (state.expedition >= state.maxExpeditions) {
    const best = Math.max(...state.players.map((p) => p.campChest));
    state.winners = state.players.filter((p) => p.campChest === best).map((p) => p.id);
    state.phase = IG_PHASES.GAME_OVER;
    addLog(
      state,
      `EXPEDITIONS COMPLETE! Winner: ${state.winners.map((id) => state.players[id].name).join(' & ')} (${best} gems)!`
    );
  } else {
    state.phase = IG_PHASES.EXPEDITION_END;
    addLog(state, `Expedition ${state.expedition} ended.`);
  }
}

export function startNextExpedition(state) {
  if (state.phase !== IG_PHASES.EXPEDITION_END) return false;
  state.expedition += 1;
  startExpedition(state);
  return true;
}

export function sanitizeIncanGoldStateForNetwork(state) {
  const lockedSeats = {};
  for (const p of state.players) {
    lockedSeats[String(p.id)] = !!state.decisions[p.id];
  }
  const publicState = {
    ...state,
    persistentDeck: undefined,
    expeditionDeck: undefined,
    remainingDeckCount: state.expeditionDeck.length,
    decisions: undefined,
    lockedSeats,
  };
  const privateBySeat = {};
  for (const p of state.players) {
    privateBySeat[String(p.id)] = {
      seatIndex: p.id,
      myDecision: state.decisions[p.id] || null,
    };
  }
  return { publicState, privateBySeat };
}

export function hydrateIncanGoldClientState(publicState, privateState, mySeatIndex) {
  const decisions = {};
  if (publicState.lockedSeats) {
    for (const [k, locked] of Object.entries(publicState.lockedSeats)) {
      if (locked) decisions[Number(k)] = Number(k) === mySeatIndex && privateState?.myDecision ? privateState.myDecision : 'HIDDEN';
    }
  }
  return {
    ...publicState,
    expeditionDeck: Array.from({ length: publicState.remainingDeckCount || 0 }, () => ({ hidden: true })),
    decisions,
  };
}
