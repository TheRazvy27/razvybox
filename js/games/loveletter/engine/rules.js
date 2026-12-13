import { createRNG } from '../../../core/rng.js';
import {
  createLoveLetterDeck,
  getLoveLetterManifest,
  LL_CARD_META,
  LL_TARGET_TOKENS,
} from '../data/cards.js';

export const LL_PHASES = {
  PLAY_CARD: 'PLAY_CARD',
  CHANCELLOR_RETURN: 'CHANCELLOR_RETURN',
  ROUND_END: 'ROUND_END',
  GAME_OVER: 'GAME_OVER',
};

export function createLoveLetterState({
  players,
  expanded = true,
  seed = null,
}) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const maxP = expanded ? 6 : 4;
  const clamped = players.slice(0, maxP);
  const targetTokens = LL_TARGET_TOKENS[clamped.length] || 4;

  const state = {
    gameId: 'loveletter',
    seed: actualSeed,
    rngState: rng.getState(),
    expanded: !!expanded,
    round: 1,
    targetTokens,
    phase: LL_PHASES.PLAY_CARD,
    startingSeat: 0,
    currentPlayerIndex: 0,
    drawDeck: [],
    burnedCard: null,
    faceUpRemoved: [],
    privateNotices: {},
    lastActionText: '',
    roundOutcome: null,
    winners: [],
    log: [],
    players: clamped.map((p, idx) => ({
      id: idx,
      name: p.name || `Player ${idx + 1}`,
      color: p.color || '#38bdf8',
      colorName: p.colorName || 'Blue',
      isBot: !!p.isBot,
      tokens: 0,
      hand: [],
      discards: [],
      eliminated: false,
      protected: false,
    })),
  };

  setupLoveLetterRound(state);
  return state;
}

export function setupLoveLetterRound(state) {
  const rng = createRNG(state.rngState);
  const deck = createLoveLetterDeck(state.expanded, rng);
  state.rngState = rng.getState();

  // Top of deck is end of array (pop), bottom of deck is index 0 (unshift)
  state.burnedCard = deck.pop() || null;
  state.faceUpRemoved = [];
  if (state.players.length === 2) {
    for (let i = 0; i < 3; i++) {
      const c = deck.pop();
      if (c) state.faceUpRemoved.push(c);
    }
  }

  for (const p of state.players) {
    p.hand = [];
    p.discards = [];
    p.eliminated = false;
    p.protected = false;
    const c = deck.pop();
    if (c) p.hand.push(c);
  }

  state.drawDeck = deck;
  state.privateNotices = {};
  state.roundOutcome = null;
  state.phase = LL_PHASES.PLAY_CARD;
  state.currentPlayerIndex = state.startingSeat % state.players.length;

  // Active player starts turn by drawing 1 card
  const first = state.players[state.currentPlayerIndex];
  const drawn = state.drawDeck.pop();
  if (drawn) first.hand.push(drawn);

  addLog(state, `Round ${state.round} started (${state.expanded ? '21-card Expanded' : '16-card Classic'}). ${first.name} goes first.`);
}

export function startNextLoveLetterRound(state) {
  if (state.phase !== LL_PHASES.ROUND_END) return false;
  state.round += 1;
  setupLoveLetterRound(state);
  return true;
}

function addLog(state, text) {
  state.log.push(text);
  state.lastActionText = text;
  if (state.log.length > 80) state.log.shift();
}

export function getEligibleOpponents(state, actorSeat) {
  return state.players
    .filter((p) => p.id !== actorSeat && !p.eliminated && !p.protected)
    .map((p) => p.id);
}

export function getEligiblePrinceTargets(state, actorSeat) {
  const opps = getEligibleOpponents(state, actorSeat);
  // Prince can always target self; if all opponents protected, only self is valid
  return [...opps, actorSeat];
}

export function getLoveLetterLegalPlays(state, seatIndex) {
  if (state.phase !== LL_PHASES.PLAY_CARD || state.currentPlayerIndex !== seatIndex) {
    return { indices: [], forcedCountess: false, disabledReasons: {} };
  }
  const p = state.players[seatIndex];
  if (!p || p.eliminated) {
    return { indices: [], forcedCountess: false, disabledReasons: {} };
  }

  const countessIdx = p.hand.findIndex((c) => c.type === 'COUNTESS');
  const hasRoyal = p.hand.some((c) => c.type === 'KING' || c.type === 'PRINCE');
  if (countessIdx !== -1 && hasRoyal) {
    const disabledReasons = {};
    p.hand.forEach((_, idx) => {
      if (idx !== countessIdx) {
        disabledReasons[idx] = 'Countess must be played with King or Prince';
      }
    });
    return { indices: [countessIdx], forcedCountess: true, disabledReasons };
  }

  return {
    indices: p.hand.map((_, idx) => idx),
    forcedCountess: false,
    disabledReasons: {},
  };
}

function eliminatePlayer(state, seatIndex, reasonText) {
  const p = state.players[seatIndex];
  if (!p || p.eliminated) return;
  p.eliminated = true;
  p.protected = false;
  while (p.hand.length > 0) {
    p.discards.push(p.hand.pop());
  }
  if (reasonText) addLog(state, reasonText);
}

export function playLoveLetterCard(state, seatIndex, cardIndex, opts = {}) {
  if (state.phase !== LL_PHASES.PLAY_CARD || state.currentPlayerIndex !== seatIndex) {
    return false;
  }
  const actor = state.players[seatIndex];
  if (!actor || actor.eliminated) return false;
  if (cardIndex < 0 || cardIndex >= actor.hand.length) return false;

  const legal = getLoveLetterLegalPlays(state, seatIndex);
  if (!legal.indices.includes(cardIndex)) return false;

  const [card] = actor.hand.splice(cardIndex, 1);
  actor.discards.push(card);
  actor.protected = false;

  // Clear actor's stale notice before resolving new effect
  delete state.privateNotices[seatIndex];

  const meta = LL_CARD_META[card.type];
  const eligibleOpps = getEligibleOpponents(state, seatIndex);

  switch (card.type) {
    case 'SPY': {
      addLog(state, `${actor.name} played Spy (0).`);
      break;
    }

    case 'PRINCESS': {
      eliminatePlayer(state, seatIndex, `${actor.name} played Princess and is eliminated!`);
      break;
    }

    case 'COUNTESS': {
      addLog(state, `${actor.name} played Countess (${card.value}).`);
      break;
    }

    case 'HANDMAID': {
      actor.protected = true;
      addLog(state, `${actor.name} played Handmaid (${card.value}) and is protected until next turn.`);
      break;
    }

    case 'GUARD': {
      if (eligibleOpps.length === 0) {
        addLog(state, `${actor.name} played Guard (1), but all opponents are protected (no effect).`);
        break;
      }
      const targetSeat = opts.targetSeat;
      const guessValue = Number(opts.guessValue);
      const validValues = getLoveLetterManifest(state.expanded)
        .map((m) => m.value)
        .filter((v) => v !== 1);
      if (!eligibleOpps.includes(targetSeat) || !validValues.includes(guessValue)) {
        // Revert splice
        actor.discards.pop();
        actor.hand.splice(cardIndex, 0, card);
        return false;
      }
      const target = state.players[targetSeat];
      const guessedMeta = getLoveLetterManifest(state.expanded).find((m) => m.value === guessValue);
      const guessedName = guessedMeta ? LL_CARD_META[guessedMeta.type].name : String(guessValue);
      if (target.hand[0] && target.hand[0].value === guessValue) {
        eliminatePlayer(
          state,
          targetSeat,
          `${actor.name} played Guard on ${target.name} guessing ${guessedName} (${guessValue}) — HIT! ${target.name} is eliminated!`
        );
      } else {
        addLog(state, `${actor.name} played Guard on ${target.name} guessing ${guessedName} (${guessValue}) — miss.`);
      }
      break;
    }

    case 'PRIEST': {
      if (eligibleOpps.length === 0) {
        addLog(state, `${actor.name} played Priest (2), but all opponents are protected (no effect).`);
        break;
      }
      const targetSeat = opts.targetSeat;
      if (!eligibleOpps.includes(targetSeat)) {
        actor.discards.pop();
        actor.hand.splice(cardIndex, 0, card);
        return false;
      }
      const target = state.players[targetSeat];
      state.privateNotices[seatIndex] = {
        type: 'PRIEST_PEEK',
        title: `Priest Vision: ${target.name}'s Hand`,
        cards: target.hand.map((c) => ({ ...c, ownerName: target.name })),
      };
      addLog(state, `${actor.name} played Priest (2) and privately peeked at ${target.name}'s hand.`);
      break;
    }

    case 'BARON': {
      if (eligibleOpps.length === 0) {
        addLog(state, `${actor.name} played Baron (3), but all opponents are protected (no effect).`);
        break;
      }
      const targetSeat = opts.targetSeat;
      if (!eligibleOpps.includes(targetSeat)) {
        actor.discards.pop();
        actor.hand.splice(cardIndex, 0, card);
        return false;
      }
      const target = state.players[targetSeat];
      const myCard = actor.hand[0];
      const theirCard = target.hand[0];
      const notice = {
        type: 'BARON_COMPARE',
        title: `Baron Comparison: ${actor.name} vs ${target.name}`,
        cards: [
          { ...myCard, ownerName: actor.name },
          { ...theirCard, ownerName: target.name },
        ],
      };
      state.privateNotices[seatIndex] = notice;
      state.privateNotices[targetSeat] = notice;

      if (myCard.value > theirCard.value) {
        eliminatePlayer(
          state,
          targetSeat,
          `${actor.name} compared hands with ${target.name} (Baron) — ${target.name} held lower (${theirCard.name}) and is eliminated!`
        );
      } else if (theirCard.value > myCard.value) {
        eliminatePlayer(
          state,
          seatIndex,
          `${actor.name} compared hands with ${target.name} (Baron) — ${actor.name} held lower (${myCard.name}) and is eliminated!`
        );
      } else {
        addLog(state, `${actor.name} compared hands with ${target.name} (Baron) — tie!`);
      }
      break;
    }

    case 'PRINCE': {
      const validTargets = getEligiblePrinceTargets(state, seatIndex);
      let targetSeat = opts.targetSeat;
      if (eligibleOpps.length === 0) {
        targetSeat = seatIndex;
      }
      if (!validTargets.includes(targetSeat)) {
        actor.discards.pop();
        actor.hand.splice(cardIndex, 0, card);
        return false;
      }
      const target = state.players[targetSeat];
      const discarded = target.hand.pop();
      if (discarded) {
        target.discards.push(discarded);
        if (discarded.type === 'PRINCESS') {
          eliminatePlayer(
            state,
            targetSeat,
            `${actor.name} played Prince on ${target.name}, forcing Princess discard — ${target.name} is eliminated!`
          );
          break;
        }
      }
      const replacement = state.drawDeck.pop() || (() => {
        const b = state.burnedCard;
        state.burnedCard = null;
        return b;
      })();
      if (replacement) target.hand.push(replacement);
      addLog(
        state,
        `${actor.name} played Prince (5) on ${target.id === actor.id ? 'themselves' : target.name} (${discarded ? discarded.name : 'empty'} discarded).`
      );
      break;
    }

    case 'CHANCELLOR': {
      const drawCount = Math.min(2, state.drawDeck.length);
      for (let i = 0; i < drawCount; i++) {
        actor.hand.push(state.drawDeck.pop());
      }
      if (drawCount === 0) {
        addLog(state, `${actor.name} played Chancellor (6), but deck is empty.`);
        break;
      }
      state.phase = LL_PHASES.CHANCELLOR_RETURN;
      addLog(state, `${actor.name} played Chancellor (6) and drew ${drawCount} card(s) to choose from.`);
      return true;
    }

    case 'KING': {
      if (eligibleOpps.length === 0) {
        addLog(state, `${actor.name} played King (${card.value}), but all opponents are protected (no effect).`);
        break;
      }
      const targetSeat = opts.targetSeat;
      if (!eligibleOpps.includes(targetSeat)) {
        actor.discards.pop();
        actor.hand.splice(cardIndex, 0, card);
        return false;
      }
      const target = state.players[targetSeat];
      const tmp = actor.hand;
      actor.hand = target.hand;
      target.hand = tmp;
      addLog(state, `${actor.name} played King (${card.value}) and swapped hands with ${target.name}!`);
      break;
    }

    default:
      addLog(state, `${actor.name} played ${meta.name}.`);
  }

  advanceOrEndRound(state);
  return true;
}

export function resolveChancellorReturn(state, seatIndex, keepIndex, bottomIndices = null) {
  if (state.phase !== LL_PHASES.CHANCELLOR_RETURN || state.currentPlayerIndex !== seatIndex) {
    return false;
  }
  const actor = state.players[seatIndex];
  if (!actor || keepIndex < 0 || keepIndex >= actor.hand.length) return false;

  const kept = actor.hand[keepIndex];
  const restIndices = actor.hand
    .map((_, idx) => idx)
    .filter((idx) => idx !== keepIndex);

  let orderedRest = [];
  if (Array.isArray(bottomIndices) && bottomIndices.length === restIndices.length) {
    const set = new Set(bottomIndices);
    if (set.size === restIndices.length && bottomIndices.every((i) => restIndices.includes(i))) {
      orderedRest = bottomIndices.map((i) => actor.hand[i]);
    }
  }
  if (orderedRest.length === 0) {
    orderedRest = restIndices.map((i) => actor.hand[i]);
  }

  actor.hand = [kept];
  // First element of orderedRest goes deepest (bottom), or in order onto bottom:
  // Pushing to index 0 (unshift) in reverse puts orderedRest[0] on the very bottom.
  for (let i = orderedRest.length - 1; i >= 0; i--) {
    state.drawDeck.unshift(orderedRest[i]);
  }

  addLog(state, `${actor.name} kept 1 card and placed ${orderedRest.length} card(s) on the bottom.`);
  state.phase = LL_PHASES.PLAY_CARD;
  advanceOrEndRound(state);
  return true;
}

function advanceOrEndRound(state) {
  const alive = state.players.filter((p) => !p.eliminated);
  if (alive.length <= 1 || state.drawDeck.length === 0) {
    finishRound(state, alive);
    return;
  }

  let next = (state.currentPlayerIndex + 1) % state.players.length;
  let guard = 0;
  while (state.players[next].eliminated && guard < state.players.length) {
    next = (next + 1) % state.players.length;
    guard++;
  }
  state.currentPlayerIndex = next;
  const nextPlayer = state.players[next];
  nextPlayer.protected = false;
  const drawn = state.drawDeck.pop();
  if (drawn) nextPlayer.hand.push(drawn);
}

function finishRound(state, alive) {
  let maxVal = -1;
  for (const p of alive) {
    const val = p.hand[0] ? p.hand[0].value : -1;
    if (val > maxVal) maxVal = val;
  }

  let topCandidates = alive.filter((p) => (p.hand[0]?.value ?? -1) === maxVal);
  if (topCandidates.length > 1) {
    let maxDiscardSum = -1;
    for (const p of topCandidates) {
      const sum = p.discards.reduce((acc, c) => acc + c.value, 0);
      if (sum > maxDiscardSum) maxDiscardSum = sum;
    }
    topCandidates = topCandidates.filter(
      (p) => p.discards.reduce((acc, c) => acc + c.value, 0) === maxDiscardSum
    );
  }

  for (const w of topCandidates) {
    w.tokens += 1;
  }

  // Spy bonus rule: if exactly ONE non-eliminated player played or discarded >= 1 Spy, +1 bonus Favor Token
  let spyBonusSeat = null;
  if (state.expanded) {
    const spyHolders = alive.filter((p) => p.discards.some((c) => c.type === 'SPY'));
    if (spyHolders.length === 1) {
      spyHolders[0].tokens += 1;
      spyBonusSeat = spyHolders[0].id;
    }
  }

  const winnerNames = topCandidates.map((w) => w.name).join(' & ');
  const spyMsg =
    spyBonusSeat !== null
      ? ` (+1 Spy bonus to ${state.players[spyBonusSeat].name})`
      : '';
  addLog(state, `Round ${state.round} won by ${winnerNames}${spyMsg}!`);

  state.startingSeat = topCandidates[0] ? topCandidates[0].id : 0;
  state.roundOutcome = {
    winners: topCandidates.map((w) => w.id),
    spyBonusSeat,
    revealedHands: alive.map((p) => ({
      seatIndex: p.id,
      name: p.name,
      card: p.hand[0] || null,
      discardSum: p.discards.reduce((acc, c) => acc + c.value, 0),
    })),
  };

  const matchWinners = state.players.filter((p) => p.tokens >= state.targetTokens);
  if (matchWinners.length > 0) {
    const topTokens = Math.max(...state.players.map((p) => p.tokens));
    state.winners = state.players.filter((p) => p.tokens === topTokens).map((p) => p.id);
    state.phase = LL_PHASES.GAME_OVER;
    addLog(
      state,
      `MATCH OVER! Winner: ${state.winners.map((id) => state.players[id].name).join(' & ')} (${topTokens} Favor Tokens)!`
    );
  } else {
    state.phase = LL_PHASES.ROUND_END;
  }
}

export function getLoveLetterRemainingTracker(state) {
  const manifest = getLoveLetterManifest(state.expanded);
  const visibleCounts = {};
  for (const c of state.faceUpRemoved) {
    visibleCounts[c.type] = (visibleCounts[c.type] || 0) + 1;
  }
  for (const p of state.players) {
    for (const c of p.discards) {
      visibleCounts[c.type] = (visibleCounts[c.type] || 0) + 1;
    }
    if ((state.phase === LL_PHASES.ROUND_END || state.phase === LL_PHASES.GAME_OVER) && p.hand[0]) {
      visibleCounts[p.hand[0].type] = (visibleCounts[p.hand[0].type] || 0) + 1;
    }
  }
  return manifest.map((m) => ({
    type: m.type,
    value: m.value,
    name: LL_CARD_META[m.type].name,
    color: LL_CARD_META[m.type].color,
    total: m.count,
    seen: visibleCounts[m.type] || 0,
    remaining: Math.max(0, m.count - (visibleCounts[m.type] || 0)),
  }));
}

export function sanitizeLoveLetterStateForNetwork(state) {
  const revealAll = state.phase === LL_PHASES.ROUND_END || state.phase === LL_PHASES.GAME_OVER;
  const publicPlayers = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    colorName: p.colorName,
    isBot: p.isBot,
    tokens: p.tokens,
    handCount: p.hand.length,
    discards: p.discards.map((c) => ({ ...c })),
    eliminated: p.eliminated,
    protected: p.protected,
    revealedHand: revealAll ? p.hand.map((c) => ({ ...c })) : null,
  }));

  const publicState = {
    gameId: 'loveletter',
    seed: state.seed,
    expanded: state.expanded,
    round: state.round,
    targetTokens: state.targetTokens,
    phase: state.phase,
    startingSeat: state.startingSeat,
    currentPlayerIndex: state.currentPlayerIndex,
    remainingDeck: state.drawDeck.length,
    hasBurnedCard: !!state.burnedCard,
    faceUpRemoved: state.faceUpRemoved.map((c) => ({ ...c })),
    lastActionText: state.lastActionText,
    roundOutcome: state.roundOutcome,
    winners: state.winners,
    log: state.log.slice(-40),
    players: publicPlayers,
  };

  const privateBySeat = {};
  for (const p of state.players) {
    privateBySeat[String(p.id)] = {
      seatIndex: p.id,
      hand: p.hand.map((c) => ({ ...c })),
      notice: state.privateNotices[p.id] || null,
    };
  }

  return { publicState, privateBySeat };
}

export function hydrateLoveLetterClientState(publicState, privateState, mySeatIndex) {
  const players = publicState.players.map((p) => {
    let hand = [];
    if (p.id === mySeatIndex && privateState && Array.isArray(privateState.hand)) {
      hand = privateState.hand.map((c) => ({ ...c }));
    } else if (p.revealedHand) {
      hand = p.revealedHand.map((c) => ({ ...c }));
    } else {
      hand = Array.from({ length: p.handCount }, () => ({ hidden: true }));
    }
    return {
      ...p,
      hand,
    };
  });

  return {
    ...publicState,
    drawDeck: Array.from({ length: publicState.remainingDeck }, () => ({ hidden: true })),
    burnedCard: publicState.hasBurnedCard ? { hidden: true } : null,
    privateNotices:
      privateState && privateState.notice && mySeatIndex >= 0
        ? { [mySeatIndex]: privateState.notice }
        : {},
    players,
  };
}
