import { createRNG } from '../../../core/rng.js';

export const HAN_COLORS_5 = ['RED', 'YELLOW', 'GREEN', 'BLUE', 'WHITE'];
export const HAN_COLORS_6 = ['RED', 'YELLOW', 'GREEN', 'BLUE', 'WHITE', 'RAINBOW'];

export const HAN_COLOR_META = {
  RED: { name: 'Red', hex: '#ff4d6d', short: 'R' },
  YELLOW: { name: 'Yellow', hex: '#facc15', short: 'Y' },
  GREEN: { name: 'Green', hex: '#4ade80', short: 'G' },
  BLUE: { name: 'Blue', hex: '#38bdf8', short: 'B' },
  WHITE: { name: 'White', hex: '#f8fafc', short: 'W' },
  RAINBOW: { name: 'Rainbow', hex: '#e879f9', short: 'M' },
};

export const HAN_PHASES = {
  PLAY: 'PLAY',
  GAME_OVER: 'GAME_OVER',
};

const COUNTS_PER_NUM = { 1: 3, 2: 2, 3: 2, 4: 2, 5: 1 };

export function createHanabiDeck(rainbow = false, rng = null) {
  const colors = rainbow ? HAN_COLORS_6 : HAN_COLORS_5;
  const deck = [];
  let uid = 0;
  for (const color of colors) {
    for (let num = 1; num <= 5; num++) {
      for (let c = 0; c < COUNTS_PER_NUM[num]; c++) {
        deck.push({
          uid: `HAN-${uid++}`,
          color,
          number: num,
          knownColor: null,
          knownNumber: null,
          notColors: [],
          notNumbers: [],
        });
      }
    }
  }
  if (rng) rng.shuffle(deck);
  return deck;
}

export function getHanabiRating(score, rainbow = false) {
  const pct = score / (rainbow ? 30 : 25);
  if (score === 0) return 'Horrible — Audience Booed!';
  if (pct < 0.25) return 'Mediocre — Barely a Spark';
  if (pct < 0.45) return 'Honorable — Crowd Applauded';
  if (pct < 0.65) return 'Excellent — Brilliant Display!';
  if (pct < 0.85) return 'Extraordinary — Unforgettable!';
  if (pct < 1.0) return 'Amazing — Nearly Flawless!';
  return 'Legendary — Perfect Firework Symphony!';
}

export function createHanabiState({ players, rainbow = false, seed = null }) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const clamped = players.slice(0, 5);
  const handSize = clamped.length <= 3 ? 5 : 4;
  const colors = rainbow ? HAN_COLORS_6 : HAN_COLORS_5;
  const deck = createHanabiDeck(rainbow, rng);

  const stacks = {};
  for (const c of colors) stacks[c] = 0;

  const state = {
    gameId: 'hanabi',
    seed: actualSeed,
    rngState: rng.getState(),
    rainbow: !!rainbow,
    colors,
    handSize,
    phase: HAN_PHASES.PLAY,
    currentPlayerIndex: 0,
    clueTokens: 8,
    maxClueTokens: 8,
    fuseStrikes: 0,
    maxFuseStrikes: 3,
    finalTurnsRemaining: null,
    stacks,
    deck,
    discardPile: [],
    fireworkBurst: null,
    fuseFlash: false,
    score: 0,
    rating: '',
    lastActionText: '',
    log: [],
    players: clamped.map((p, idx) => ({
      id: idx,
      name: p.name || `Player ${idx + 1}`,
      color: p.color || '#38bdf8',
      colorName: p.colorName || 'Blue',
      isBot: !!p.isBot,
      hand: Array.from({ length: handSize }, () => deck.pop()),
    })),
  };

  state.rngState = rng.getState();
  addLog(state, `Hanabi started (${state.players.length} players, ${rainbow ? '6-suit Rainbow' : '5-suit Classic'}).`);
  return state;
}

function addLog(state, text) {
  state.log.push(text);
  state.lastActionText = text;
  if (state.log.length > 80) state.log.shift();
}

export function getHanabiScore(state) {
  if (state.fuseStrikes >= state.maxFuseStrikes) return 0;
  return state.colors.reduce((acc, c) => acc + (state.stacks[c] || 0), 0);
}

export function giveHanabiClue(state, seatIndex, { targetSeat, clueType, clueValue }) {
  if (state.phase !== HAN_PHASES.PLAY || state.currentPlayerIndex !== seatIndex) return false;
  if (state.clueTokens < 1) return false;
  if (targetSeat === seatIndex || targetSeat < 0 || targetSeat >= state.players.length) return false;

  const target = state.players[targetSeat];
  let matched = 0;
  if (clueType === 'COLOR') {
    if (!state.colors.includes(clueValue)) return false;
    matched = target.hand.filter((c) => c.color === clueValue).length;
    if (matched === 0) return false;
    for (const c of target.hand) {
      if (c.color === clueValue) c.knownColor = clueValue;
      else if (!c.notColors.includes(clueValue)) c.notColors.push(clueValue);
    }
  } else if (clueType === 'NUMBER') {
    const num = Number(clueValue);
    if (!Number.isInteger(num) || num < 1 || num > 5) return false;
    matched = target.hand.filter((c) => c.number === num).length;
    if (matched === 0) return false;
    for (const c of target.hand) {
      if (c.number === num) c.knownNumber = num;
      else if (!c.notNumbers.includes(num)) c.notNumbers.push(num);
    }
  } else {
    return false;
  }

  state.clueTokens -= 1;
  state.fireworkBurst = null;
  state.fuseFlash = false;
  const label = clueType === 'COLOR' ? HAN_COLOR_META[clueValue].name : `#${clueValue}`;
  addLog(state, `${state.players[seatIndex].name} clued ${target.name}: ${matched}× ${label}.`);
  advanceHanabiTurn(state);
  return true;
}

export function playHanabiCard(state, seatIndex, cardIndex) {
  if (state.phase !== HAN_PHASES.PLAY || state.currentPlayerIndex !== seatIndex) return false;
  const player = state.players[seatIndex];
  if (!player || cardIndex < 0 || cardIndex >= player.hand.length) return false;

  const [card] = player.hand.splice(cardIndex, 1);
  state.fireworkBurst = null;
  state.fuseFlash = false;

  if (card.number === state.stacks[card.color] + 1) {
    state.stacks[card.color] = card.number;
    let bonusMsg = '';
    if (card.number === 5) {
      state.fireworkBurst = card.color;
      if (state.clueTokens < state.maxClueTokens) {
        state.clueTokens += 1;
        bonusMsg = ' (+1 Clue Token!)';
      }
    }
    addLog(state, `${player.name} played ${HAN_COLOR_META[card.color].name} ${card.number}!${bonusMsg}`);
  } else {
    state.discardPile.push(card);
    state.fuseStrikes += 1;
    state.fuseFlash = true;
    addLog(
      state,
      `STRIKE ${state.fuseStrikes}/${state.maxFuseStrikes}! ${player.name} misplayed ${HAN_COLOR_META[card.color].name} ${card.number}.`
    );
  }

  drawReplacementIfAvailable(state, player);
  advanceHanabiTurn(state);
  return true;
}

export function discardHanabiCard(state, seatIndex, cardIndex) {
  if (state.phase !== HAN_PHASES.PLAY || state.currentPlayerIndex !== seatIndex) return false;
  if (state.clueTokens >= state.maxClueTokens) return false;
  const player = state.players[seatIndex];
  if (!player || cardIndex < 0 || cardIndex >= player.hand.length) return false;

  const [card] = player.hand.splice(cardIndex, 1);
  state.discardPile.push(card);
  state.clueTokens = Math.min(state.maxClueTokens, state.clueTokens + 1);
  state.fireworkBurst = null;
  state.fuseFlash = false;
  addLog(state, `${player.name} discarded ${HAN_COLOR_META[card.color].name} ${card.number} (+1 Clue).`);

  drawReplacementIfAvailable(state, player);
  advanceHanabiTurn(state);
  return true;
}

function drawReplacementIfAvailable(state, player) {
  if (state.deck.length > 0) {
    player.hand.push(state.deck.pop());
    if (state.deck.length === 0 && state.finalTurnsRemaining === null) {
      // +1 because advanceHanabiTurn decrements right after this turn, so every player gets 1 more turn
      state.finalTurnsRemaining = state.players.length + 1;
      addLog(state, 'Last card drawn! Every player gets 1 final turn.');
    }
  }
}

function advanceHanabiTurn(state) {
  const maxPossible = state.colors.length * 5;
  const curScore = getHanabiScore(state);

  if (state.fuseStrikes >= state.maxFuseStrikes) {
    state.score = 0;
    state.rating = getHanabiRating(0, state.rainbow);
    state.phase = HAN_PHASES.GAME_OVER;
    addLog(state, '3 Fuse Strikes! Show cancelled — Score: 0.');
    return;
  }

  if (curScore === maxPossible) {
    state.score = curScore;
    state.rating = getHanabiRating(curScore, state.rainbow);
    state.phase = HAN_PHASES.GAME_OVER;
    addLog(state, `PERFECT ${curScore}/${maxPossible}! ${state.rating}`);
    return;
  }

  if (state.finalTurnsRemaining !== null) {
    state.finalTurnsRemaining -= 1;
    if (state.finalTurnsRemaining <= 0) {
      state.score = curScore;
      state.rating = getHanabiRating(curScore, state.rainbow);
      state.phase = HAN_PHASES.GAME_OVER;
      addLog(state, `Final turn complete! Score: ${curScore}/${maxPossible} — ${state.rating}`);
      return;
    }
  }

  state.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
}

export function sanitizeHanabiStateForNetwork(state) {
  const isOver = state.phase === HAN_PHASES.GAME_OVER;
  const publicPlayers = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    colorName: p.colorName,
    isBot: p.isBot,
    handCount: p.hand.length,
    hand: p.hand.map((c) => ({
      uid: c.uid,
      knownColor: c.knownColor,
      knownNumber: c.knownNumber,
      notColors: c.notColors.slice(),
      notNumbers: c.notNumbers.slice(),
    })),
  }));

  const publicState = {
    gameId: 'hanabi',
    seed: state.seed,
    rainbow: state.rainbow,
    colors: state.colors.slice(),
    handSize: state.handSize,
    phase: state.phase,
    currentPlayerIndex: state.currentPlayerIndex,
    clueTokens: state.clueTokens,
    maxClueTokens: state.maxClueTokens,
    fuseStrikes: state.fuseStrikes,
    maxFuseStrikes: state.maxFuseStrikes,
    finalTurnsRemaining: state.finalTurnsRemaining,
    stacks: { ...state.stacks },
    deckCount: state.deck.length,
    discardPile: state.discardPile.map((c) => ({ ...c })),
    fireworkBurst: state.fireworkBurst,
    fuseFlash: state.fuseFlash,
    score: state.score,
    rating: state.rating,
    lastActionText: state.lastActionText,
    log: state.log.slice(-40),
    players: publicPlayers,
  };

  // Strict Reverse-Info: each seat sees ALL OTHER players' cards, NEVER their own!
  const privateBySeat = {};
  for (const viewer of state.players) {
    const visibleHands = {};
    for (const target of state.players) {
      if (target.id === viewer.id && !isOver) {
        visibleHands[String(target.id)] = target.hand.map((c) => ({
          uid: c.uid,
          knownColor: c.knownColor,
          knownNumber: c.knownNumber,
          notColors: c.notColors.slice(),
          notNumbers: c.notNumbers.slice(),
        }));
      } else {
        visibleHands[String(target.id)] = target.hand.map((c) => ({ ...c }));
      }
    }
    privateBySeat[String(viewer.id)] = {
      seatIndex: viewer.id,
      hands: visibleHands,
    };
  }

  return { publicState, privateBySeat };
}

export function hydrateHanabiClientState(publicState, privateState) {
  const players = publicState.players.map((p) => {
    const hand =
      privateState && privateState.hands && privateState.hands[String(p.id)]
        ? privateState.hands[String(p.id)].map((c) => ({ ...c }))
        : p.hand;
    return { ...p, hand };
  });
  return {
    ...publicState,
    deck: Array.from({ length: publicState.deckCount || 0 }, () => ({ hidden: true })),
    players,
  };
}
