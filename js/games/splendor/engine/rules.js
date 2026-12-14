import { createRNG } from '../../../core/rng.js';
import { buildSplendorDecks, SPL_GEMS, SPLENDOR_NOBLES } from '../data/cards.js';

export const SPL_PHASES = {
  TURN: 'TURN',
  RETURN_TOKENS: 'RETURN_TOKENS',
  PICK_NOBLE: 'PICK_NOBLE',
  GAME_OVER: 'GAME_OVER',
};

export function getGemCountForPlayers(n) {
  if (n <= 2) return 4;
  if (n === 3) return 5;
  return 7;
}

export function createSplendorState({ players, seed = null }) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const clamped = players.slice(0, 4);
  const gemPerCol = getGemCountForPlayers(clamped.length);

  const decks = buildSplendorDecks(rng);
  const table = {
    1: Array.from({ length: 4 }, () => decks[1].pop()).filter(Boolean),
    2: Array.from({ length: 4 }, () => decks[2].pop()).filter(Boolean),
    3: Array.from({ length: 4 }, () => decks[3].pop()).filter(Boolean),
  };

  const noblesPool = SPLENDOR_NOBLES.map((n) => ({ ...n, req: { ...n.req } }));
  rng.shuffle(noblesPool);
  const nobles = noblesPool.slice(0, clamped.length + 1);

  const bank = {
    DIAMOND: gemPerCol,
    SAPPHIRE: gemPerCol,
    EMERALD: gemPerCol,
    RUBY: gemPerCol,
    ONYX: gemPerCol,
    GOLD: 5,
  };

  const state = {
    gameId: 'splendor',
    seed: actualSeed,
    rngState: rng.getState(),
    round: 1,
    phase: SPL_PHASES.TURN,
    currentPlayerIndex: 0,
    finalRound: false,
    bank,
    decks,
    table,
    nobles,
    eligibleNobles: [],
    lastActionText: '',
    winners: [],
    log: [],
    players: clamped.map((p, idx) => ({
      id: idx,
      name: p.name || `Player ${idx + 1}`,
      color: p.color || '#4ade80',
      colorName: p.colorName || 'Green',
      isBot: !!p.isBot,
      points: 0,
      tokens: { DIAMOND: 0, SAPPHIRE: 0, EMERALD: 0, RUBY: 0, ONYX: 0, GOLD: 0 },
      bonuses: { DIAMOND: 0, SAPPHIRE: 0, EMERALD: 0, RUBY: 0, ONYX: 0 },
      purchasedCount: 0,
      reserved: [],
      nobles: [],
    })),
  };

  addLog(state, `Splendor started (${state.players.length} players, ${gemPerCol} gems/color). ${state.players[0].name} goes first.`);
  return state;
}

function addLog(state, text) {
  state.log.push(text);
  state.lastActionText = text;
  if (state.log.length > 80) state.log.shift();
}

export function getTotalTokens(player) {
  return SPL_GEMS.reduce((acc, g) => acc + (player.tokens[g] || 0), 0) + (player.tokens.GOLD || 0);
}

export function getCardPayment(player, card) {
  let goldNeeded = 0;
  const spend = {};
  for (const gem of SPL_GEMS) {
    const raw = card.cost[gem] || 0;
    const afterDiscount = Math.max(0, raw - (player.bonuses[gem] || 0));
    const have = player.tokens[gem] || 0;
    const payGem = Math.min(afterDiscount, have);
    spend[gem] = payGem;
    goldNeeded += afterDiscount - payGem;
  }
  return {
    affordable: (player.tokens.GOLD || 0) >= goldNeeded,
    goldNeeded,
    spend,
  };
}

export function takeThreeGems(state, seatIndex, colors) {
  if (state.phase !== SPL_PHASES.TURN || state.currentPlayerIndex !== seatIndex) return false;
  if (!Array.isArray(colors) || colors.length < 1 || colors.length > 3) return false;
  const uniq = new Set(colors);
  if (uniq.size !== colors.length) return false;
  if (colors.some((c) => !SPL_GEMS.includes(c) || state.bank[c] < 1)) return false;

  // Official rule: can only take < 3 if fewer than 3 colors are available in bank
  const availableColors = SPL_GEMS.filter((c) => state.bank[c] >= 1).length;
  if (colors.length < Math.min(3, availableColors)) return false;

  const p = state.players[seatIndex];
  for (const c of colors) {
    state.bank[c] -= 1;
    p.tokens[c] += 1;
  }
  addLog(state, `${p.name} took ${colors.join(', ')}.`);
  afterPlayerAction(state, seatIndex);
  return true;
}

export function takeTwoGems(state, seatIndex, color) {
  if (state.phase !== SPL_PHASES.TURN || state.currentPlayerIndex !== seatIndex) return false;
  if (!SPL_GEMS.includes(color) || state.bank[color] < 4) return false;

  const p = state.players[seatIndex];
  state.bank[color] -= 2;
  p.tokens[color] += 2;
  addLog(state, `${p.name} took 2× ${color}.`);
  afterPlayerAction(state, seatIndex);
  return true;
}

export function reserveSplendorCard(state, seatIndex, { source, tier, index }) {
  if (state.phase !== SPL_PHASES.TURN || state.currentPlayerIndex !== seatIndex) return false;
  const p = state.players[seatIndex];
  if (!p || p.reserved.length >= 3) return false;

  let card = null;
  if (source === 'TABLE') {
    const row = state.table[tier];
    if (!row || index < 0 || index >= row.length) return false;
    card = row.splice(index, 1)[0];
    if (state.decks[tier].length > 0) {
      row.splice(index, 0, state.decks[tier].pop());
    }
  } else if (source === 'DECK') {
    if (!state.decks[tier] || state.decks[tier].length === 0) return false;
    card = state.decks[tier].pop();
  } else {
    return false;
  }

  p.reserved.push(card);
  let gotGold = false;
  if (state.bank.GOLD > 0) {
    state.bank.GOLD -= 1;
    p.tokens.GOLD += 1;
    gotGold = true;
  }
  addLog(state, `${p.name} reserved a Tier ${tier} card${gotGold ? ' (+1 Gold)' : ''}.`);
  afterPlayerAction(state, seatIndex);
  return true;
}

export function buySplendorCard(state, seatIndex, { source, tier, index }) {
  if (state.phase !== SPL_PHASES.TURN || state.currentPlayerIndex !== seatIndex) return false;
  const p = state.players[seatIndex];
  if (!p) return false;

  let card = null;
  if (source === 'TABLE') {
    card = state.table[tier]?.[index] || null;
  } else if (source === 'RESERVED') {
    card = p.reserved[index] || null;
  }
  if (!card) return false;

  const pay = getCardPayment(p, card);
  if (!pay.affordable) return false;

  for (const gem of SPL_GEMS) {
    const amt = pay.spend[gem] || 0;
    p.tokens[gem] -= amt;
    state.bank[gem] += amt;
  }
  p.tokens.GOLD -= pay.goldNeeded;
  state.bank.GOLD += pay.goldNeeded;

  if (source === 'TABLE') {
    const row = state.table[tier];
    row.splice(index, 1);
    if (state.decks[tier].length > 0) {
      row.splice(index, 0, state.decks[tier].pop());
    }
  } else {
    p.reserved.splice(index, 1);
  }

  p.bonuses[card.bonus] += 1;
  p.points += card.points;
  p.purchasedCount += 1;

  addLog(state, `${p.name} bought Tier ${card.tier} ${card.bonus} (+${card.points} VP).`);
  afterPlayerAction(state, seatIndex);
  return true;
}

function afterPlayerAction(state, seatIndex) {
  const p = state.players[seatIndex];
  if (getTotalTokens(p) > 10) {
    state.phase = SPL_PHASES.RETURN_TOKENS;
    return;
  }
  checkNoblesAndAdvance(state, seatIndex);
}

export function returnExcessToken(state, seatIndex, color) {
  if (state.phase !== SPL_PHASES.RETURN_TOKENS || state.currentPlayerIndex !== seatIndex) return false;
  const p = state.players[seatIndex];
  const valid = [...SPL_GEMS, 'GOLD'];
  if (!valid.includes(color) || (p.tokens[color] || 0) <= 0) return false;

  p.tokens[color] -= 1;
  state.bank[color] += 1;

  if (getTotalTokens(p) <= 10) {
    checkNoblesAndAdvance(state, seatIndex);
  }
  return true;
}

function checkNoblesAndAdvance(state, seatIndex) {
  const p = state.players[seatIndex];
  const qualifying = state.nobles.filter((n) =>
    Object.entries(n.req).every(([gem, need]) => (p.bonuses[gem] || 0) >= need)
  );

  if (qualifying.length === 1) {
    claimNoble(state, seatIndex, qualifying[0].id);
    finishTurn(state, seatIndex);
  } else if (qualifying.length > 1) {
    state.eligibleNobles = qualifying.map((n) => n.id);
    state.phase = SPL_PHASES.PICK_NOBLE;
  } else {
    finishTurn(state, seatIndex);
  }
}

export function pickNobleChoice(state, seatIndex, nobleId) {
  if (state.phase !== SPL_PHASES.PICK_NOBLE || state.currentPlayerIndex !== seatIndex) return false;
  if (!state.eligibleNobles.includes(nobleId)) return false;
  claimNoble(state, seatIndex, nobleId);
  state.eligibleNobles = [];
  finishTurn(state, seatIndex);
  return true;
}

function claimNoble(state, seatIndex, nobleId) {
  const idx = state.nobles.findIndex((n) => n.id === nobleId);
  if (idx === -1) return;
  const [noble] = state.nobles.splice(idx, 1);
  const p = state.players[seatIndex];
  p.nobles.push(noble);
  p.points += noble.points;
  addLog(state, `${p.name} was visited by ${noble.name} (+3 VP)!`);
}

function finishTurn(state, seatIndex) {
  if (state.players.some((p) => p.points >= 15)) {
    state.finalRound = true;
  }

  if (state.finalRound && seatIndex === state.players.length - 1) {
    const bestPts = Math.max(...state.players.map((p) => p.points));
    let top = state.players.filter((p) => p.points === bestPts);
    if (top.length > 1) {
      const minCards = Math.min(...top.map((p) => p.purchasedCount));
      top = top.filter((p) => p.purchasedCount === minCards);
    }
    state.winners = top.map((p) => p.id);
    state.phase = SPL_PHASES.GAME_OVER;
    addLog(state, `GAME OVER! Winner: ${top.map((p) => p.name).join(' & ')} (${bestPts} VP)!`);
    return;
  }

  state.phase = SPL_PHASES.TURN;
  state.currentPlayerIndex = (seatIndex + 1) % state.players.length;
  if (state.currentPlayerIndex === 0) state.round += 1;
}

export function sanitizeSplendorStateForNetwork(state) {
  const publicState = {
    ...state,
    decks: {
      1: Array.from({ length: state.decks[1].length }, () => ({ hidden: true })),
      2: Array.from({ length: state.decks[2].length }, () => ({ hidden: true })),
      3: Array.from({ length: state.decks[3].length }, () => ({ hidden: true })),
    },
  };
  return { publicState, privateBySeat: {} };
}

export function hydrateSplendorClientState(publicState) {
  return publicState;
}
