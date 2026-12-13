import { createRNG } from '../../../core/rng.js';

export const COUP_ROLES = ['DUKE', 'ASSASSIN', 'CAPTAIN', 'AMBASSADOR', 'CONTESSA'];

export const COUP_ROLE_META = {
  DUKE: { name: 'Duke', color: '#a855f7', action: 'Tax (+3 coins)', block: 'Blocks Foreign Aid' },
  ASSASSIN: { name: 'Assassin', color: '#ef4444', action: 'Assassinate (3c -> -1 Inf)', block: '—' },
  CAPTAIN: { name: 'Captain', color: '#38bdf8', action: 'Steal (up to 2c)', block: 'Blocks Steal' },
  AMBASSADOR: { name: 'Ambassador', color: '#4ade80', action: 'Exchange (draw 2, keep)', block: 'Blocks Steal' },
  CONTESSA: { name: 'Contessa', color: '#f472b6', action: '—', block: 'Blocks Assassinate' },
};

export const COUP_PHASES = {
  CHOOSE_ACTION: 'CHOOSE_ACTION',
  CHALLENGE_ACTION: 'CHALLENGE_ACTION',
  BLOCK_ACTION: 'BLOCK_ACTION',
  CHALLENGE_BLOCK: 'CHALLENGE_BLOCK',
  CHOOSE_LOSS: 'CHOOSE_LOSS',
  EXCHANGE_CHOOSE: 'EXCHANGE_CHOOSE',
  GAME_OVER: 'GAME_OVER',
};

export const COUP_ACTIONS = {
  INCOME: { id: 'INCOME', label: 'Income (+1c)', cost: 0, claim: null, needsTarget: false, blockRoles: [] },
  FOREIGN_AID: { id: 'FOREIGN_AID', label: 'Foreign Aid (+2c)', cost: 0, claim: null, needsTarget: false, blockRoles: ['DUKE'] },
  COUP: { id: 'COUP', label: 'Coup (7c)', cost: 7, claim: null, needsTarget: true, blockRoles: [] },
  TAX: { id: 'TAX', label: 'Tax (+3c · Duke)', cost: 0, claim: 'DUKE', needsTarget: false, blockRoles: [] },
  ASSASSINATE: { id: 'ASSASSINATE', label: 'Assassinate (3c · Assassin)', cost: 3, claim: 'ASSASSIN', needsTarget: true, blockRoles: ['CONTESSA'] },
  STEAL: { id: 'STEAL', label: 'Steal (+2c · Captain)', cost: 0, claim: 'CAPTAIN', needsTarget: true, blockRoles: ['CAPTAIN', 'AMBASSADOR'] },
  EXCHANGE: { id: 'EXCHANGE', label: 'Exchange (Ambassador)', cost: 0, claim: 'AMBASSADOR', needsTarget: false, blockRoles: [] },
};

function createCourtDeck(rng) {
  const deck = [];
  for (const role of COUP_ROLES) {
    for (let i = 0; i < 3; i++) deck.push(role);
  }
  rng.shuffle(deck);
  return deck;
}

export function createCoupState({ players, reactionSeconds = 8, seed = null }) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const clamped = players.slice(0, 6);
  const deck = createCourtDeck(rng);

  const state = {
    gameId: 'coup',
    seed: actualSeed,
    rngState: rng.getState(),
    reactionSeconds: Number.isFinite(Number(reactionSeconds)) ? Number(reactionSeconds) : 8,
    turn: 1,
    phase: COUP_PHASES.CHOOSE_ACTION,
    currentPlayerIndex: 0,
    courtDeck: deck,
    pending: null,
    // pending = { actionType, actorSeat, targetSeat, claimedRole, blockerSeat, blockerRole, allowedReactors, passedSeats, afterLoss }
    lossPrompt: null, // { seatIndex, reason, nextStep }
    exchangePool: null, // { seatIndex, cards: string[], keepCount: number }
    reactionDeadlineMs: null,
    lastActionText: '',
    winners: [],
    log: [],
    players: clamped.map((p, idx) => ({
      id: idx,
      name: p.name || `Player ${idx + 1}`,
      color: p.color || '#38bdf8',
      colorName: p.colorName || 'Blue',
      isBot: !!p.isBot,
      coins: clamped.length === 2 && idx === 0 ? 1 : 2,
      influence: [
        { role: deck.pop(), revealed: false },
        { role: deck.pop(), revealed: false },
      ],
      eliminated: false,
    })),
  };

  state.rngState = rng.getState();
  addLog(state, `Coup started (${state.players.length} players). ${state.players[0].name}'s turn.`);
  return state;
}

function addLog(state, text) {
  state.log.push(text);
  state.lastActionText = text;
  if (state.log.length > 80) state.log.shift();
}

export function getLivingSeats(state) {
  return state.players.filter((p) => !p.eliminated).map((p) => p.id);
}

export function getHiddenCount(player) {
  return player.influence.filter((c) => !c.revealed).length;
}

export function getCoupAllowedActors(state) {
  if (!state || state.phase === COUP_PHASES.GAME_OVER) return [];
  if (state.phase === COUP_PHASES.CHOOSE_ACTION) return [state.currentPlayerIndex];
  if (state.phase === COUP_PHASES.CHOOSE_LOSS && state.lossPrompt) return [state.lossPrompt.seatIndex];
  if (state.phase === COUP_PHASES.EXCHANGE_CHOOSE && state.exchangePool) return [state.exchangePool.seatIndex];
  if (
    (state.phase === COUP_PHASES.CHALLENGE_ACTION ||
      state.phase === COUP_PHASES.BLOCK_ACTION ||
      state.phase === COUP_PHASES.CHALLENGE_BLOCK) &&
    state.pending
  ) {
    return state.pending.allowedReactors.filter((s) => !state.pending.passedSeats.includes(s));
  }
  return [];
}

function setReactionDeadline(state, nowMs = Date.now()) {
  if (state.reactionSeconds > 0) {
    state.reactionDeadlineMs = nowMs + state.reactionSeconds * 1000;
  } else {
    state.reactionDeadlineMs = null;
  }
}

function checkGameOver(state) {
  const alive = state.players.filter((p) => !p.eliminated);
  if (alive.length <= 1) {
    state.winners = alive.map((p) => p.id);
    state.phase = COUP_PHASES.GAME_OVER;
    state.pending = null;
    state.lossPrompt = null;
    state.exchangePool = null;
    state.reactionDeadlineMs = null;
    addLog(state, `GAME OVER! ${alive[0]?.name || 'Winner'} claims the Court!`);
    return true;
  }
  return false;
}

function advanceTurn(state) {
  if (checkGameOver(state)) return;
  state.pending = null;
  state.lossPrompt = null;
  state.exchangePool = null;
  state.reactionDeadlineMs = null;

  const n = state.players.length;
  for (let i = 1; i <= n; i++) {
    const next = (state.currentPlayerIndex + i) % n;
    if (!state.players[next].eliminated) {
      state.currentPlayerIndex = next;
      break;
    }
  }
  state.turn += 1;
  state.phase = COUP_PHASES.CHOOSE_ACTION;
  addLog(state, `Turn ${state.turn}: ${state.players[state.currentPlayerIndex].name}'s turn.`);
}

function triggerLoseInfluence(state, seatIndex, reason, nextStep) {
  const p = state.players[seatIndex];
  if (!p || p.eliminated) {
    continueAfterLoss(state, nextStep);
    return;
  }
  const hiddenIndices = [];
  p.influence.forEach((inf, idx) => {
    if (!inf.revealed) hiddenIndices.push(idx);
  });
  if (hiddenIndices.length === 0) {
    p.eliminated = true;
    if (!checkGameOver(state)) continueAfterLoss(state, nextStep);
    return;
  }
  if (hiddenIndices.length === 1) {
    const card = p.influence[hiddenIndices[0]];
    card.revealed = true;
    p.eliminated = true;
    addLog(state, `${p.name} lost ${card.role} (${reason}) and is ELIMINATED!`);
    if (!checkGameOver(state)) continueAfterLoss(state, nextStep);
    return;
  }

  state.phase = COUP_PHASES.CHOOSE_LOSS;
  state.reactionDeadlineMs = null;
  state.lossPrompt = { seatIndex, reason, nextStep };
  addLog(state, `${p.name} must choose 1 Influence to lose (${reason}).`);
}

export function chooseInfluenceLoss(state, seatIndex, influenceIdx) {
  if (state.phase !== COUP_PHASES.CHOOSE_LOSS || !state.lossPrompt) return false;
  if (state.lossPrompt.seatIndex !== seatIndex) return false;
  const p = state.players[seatIndex];
  const card = p?.influence[influenceIdx];
  if (!card || card.revealed) return false;

  card.revealed = true;
  if (getHiddenCount(p) === 0) p.eliminated = true;
  const { reason, nextStep } = state.lossPrompt;
  state.lossPrompt = null;
  addLog(state, `${p.name} revealed & lost ${card.role} (${reason}).`);

  if (checkGameOver(state)) return true;
  continueAfterLoss(state, nextStep);
  return true;
}

function continueAfterLoss(state, nextStep) {
  if (!nextStep || nextStep.type === 'END_TURN') {
    advanceTurn(state);
    return;
  }
  if (nextStep.type === 'RESOLVE_ACTION') {
    resolvePendingAction(state);
    return;
  }
  if (nextStep.type === 'ENTER_BLOCK') {
    enterBlockWindowOrResolve(state);
  }
}

export function declareCoupAction(state, seatIndex, actionType, targetSeat = null, nowMs = Date.now()) {
  if (state.phase !== COUP_PHASES.CHOOSE_ACTION || state.currentPlayerIndex !== seatIndex) return false;
  const actor = state.players[seatIndex];
  const def = COUP_ACTIONS[actionType];
  if (!actor || actor.eliminated || !def) return false;

  // Mandatory Coup at >= 10 coins
  if (actor.coins >= 10 && actionType !== 'COUP') return false;
  if (actor.coins < def.cost) return false;

  if (def.needsTarget) {
    const target = state.players[targetSeat];
    if (!target || target.eliminated || targetSeat === seatIndex) return false;
  }

  actor.coins -= def.cost;
  const livingOpps = getLivingSeats(state).filter((s) => s !== seatIndex);

  if (actionType === 'INCOME') {
    actor.coins += 1;
    addLog(state, `${actor.name} took Income (+1 coin).`);
    advanceTurn(state);
    return true;
  }

  if (actionType === 'COUP') {
    const target = state.players[targetSeat];
    addLog(state, `${actor.name} paid 7 coins to COUP ${target.name}!`);
    triggerLoseInfluence(state, targetSeat, `Couped by ${actor.name}`, { type: 'END_TURN' });
    return true;
  }

  state.pending = {
    actionType,
    actorSeat: seatIndex,
    targetSeat: def.needsTarget ? targetSeat : null,
    claimedRole: def.claim,
    blockerSeat: null,
    blockerRole: null,
    allowedReactors: livingOpps,
    passedSeats: [],
  };

  if (def.claim) {
    state.phase = COUP_PHASES.CHALLENGE_ACTION;
    setReactionDeadline(state, nowMs);
    const targetStr = def.needsTarget ? ` against ${state.players[targetSeat].name}` : '';
    addLog(state, `${actor.name} claims ${def.claim} → ${def.label}${targetStr}.`);
    return true;
  }

  // Foreign Aid (no claim, blockable by Duke)
  enterBlockWindowOrResolve(state, nowMs);
  return true;
}

function enterBlockWindowOrResolve(state, nowMs = Date.now()) {
  const p = state.pending;
  if (!p) {
    advanceTurn(state);
    return;
  }
  const def = COUP_ACTIONS[p.actionType];
  if (!def.blockRoles || def.blockRoles.length === 0) {
    resolvePendingAction(state);
    return;
  }

  // Foreign Aid: any living opponent can block; Assassinate/Steal: only target can block (if still alive)
  const blockers =
    p.actionType === 'FOREIGN_AID'
      ? getLivingSeats(state).filter((s) => s !== p.actorSeat)
      : p.targetSeat !== null && !state.players[p.targetSeat].eliminated
        ? [p.targetSeat]
        : [];

  if (blockers.length === 0) {
    resolvePendingAction(state);
    return;
  }

  p.allowedReactors = blockers;
  p.passedSeats = [];
  state.phase = COUP_PHASES.BLOCK_ACTION;
  setReactionDeadline(state, nowMs);
  addLog(state, `Waiting for block response (${def.blockRoles.join(' / ')})...`);
}

function swapRevealedCardFromDeck(state, player, role) {
  const idx = player.influence.findIndex((c) => !c.revealed && c.role === role);
  if (idx === -1) return false;
  const rng = createRNG(state.rngState);
  state.courtDeck.push(role);
  rng.shuffle(state.courtDeck);
  state.rngState = rng.getState();
  player.influence[idx].role = state.courtDeck.pop();
  return true;
}

export function reactToWindow(state, seatIndex, decision, role = null, nowMs = Date.now()) {
  const allowed = getCoupAllowedActors(state);
  if (!allowed.includes(seatIndex)) return false;
  const p = state.pending;
  if (!p) return false;

  if (decision === 'ALLOW') {
    if (!p.passedSeats.includes(seatIndex)) p.passedSeats.push(seatIndex);
    const remaining = p.allowedReactors.filter((s) => !p.passedSeats.includes(s));
    if (remaining.length === 0) {
      advanceWindowOnAllAllowed(state, nowMs);
    }
    return true;
  }

  if (decision === 'CHALLENGE' && state.phase === COUP_PHASES.CHALLENGE_ACTION) {
    const actor = state.players[p.actorSeat];
    const challenger = state.players[seatIndex];
    const hasRole = actor.influence.some((c) => !c.revealed && c.role === p.claimedRole);
    state.reactionDeadlineMs = null;

    if (hasRole) {
      swapRevealedCardFromDeck(state, actor, p.claimedRole);
      addLog(state, `${challenger.name} challenged ${actor.name}'s ${p.claimedRole} — FAILED! ${actor.name} proved it & drew a replacement.`);
      triggerLoseInfluence(state, seatIndex, `Failed challenge vs ${actor.name}`, { type: 'ENTER_BLOCK' });
    } else {
      addLog(state, `${challenger.name} challenged ${actor.name}'s ${p.claimedRole} — CAUGHT BLUFFING!`);
      if (p.actionType === 'ASSASSINATE') {
        actor.coins += COUP_ACTIONS.ASSASSINATE.cost; // Refund Rule!
      }
      triggerLoseInfluence(state, p.actorSeat, 'Caught bluffing', { type: 'END_TURN' });
    }
    return true;
  }

  if (decision === 'BLOCK' && state.phase === COUP_PHASES.BLOCK_ACTION) {
    const def = COUP_ACTIONS[p.actionType];
    const blockRole = role && def.blockRoles.includes(role) ? role : def.blockRoles[0];
    if (!blockRole) return false;
    p.blockerSeat = seatIndex;
    p.blockerRole = blockRole;
    p.allowedReactors = getLivingSeats(state).filter((s) => s !== seatIndex);
    p.passedSeats = [];
    state.phase = COUP_PHASES.CHALLENGE_BLOCK;
    setReactionDeadline(state, nowMs);
    addLog(state, `${state.players[seatIndex].name} blocks as ${blockRole}!`);
    return true;
  }

  if (decision === 'CHALLENGE' && state.phase === COUP_PHASES.CHALLENGE_BLOCK) {
    const blocker = state.players[p.blockerSeat];
    const challenger = state.players[seatIndex];
    const hasRole = blocker.influence.some((c) => !c.revealed && c.role === p.blockerRole);
    state.reactionDeadlineMs = null;

    if (hasRole) {
      swapRevealedCardFromDeck(state, blocker, p.blockerRole);
      addLog(state, `${challenger.name} challenged ${blocker.name}'s ${p.blockerRole} block — FAILED! Block stands.`);
      triggerLoseInfluence(state, seatIndex, `Failed block challenge`, { type: 'END_TURN' });
    } else {
      addLog(state, `${challenger.name} challenged ${blocker.name}'s ${p.blockerRole} block — CAUGHT BLUFFING!`);
      triggerLoseInfluence(state, p.blockerSeat, 'Bluffed a block', { type: 'RESOLVE_ACTION' });
    }
    return true;
  }

  return false;
}

function advanceWindowOnAllAllowed(state, nowMs = Date.now()) {
  if (state.phase === COUP_PHASES.CHALLENGE_ACTION) {
    enterBlockWindowOrResolve(state, nowMs);
  } else if (state.phase === COUP_PHASES.BLOCK_ACTION) {
    resolvePendingAction(state);
  } else if (state.phase === COUP_PHASES.CHALLENGE_BLOCK) {
    addLog(state, `Block by ${state.players[state.pending.blockerSeat].name} stood unchallenged.`);
    advanceTurn(state);
  }
}

export function resolveCoupReactionTimeout(state, nowMs = Date.now()) {
  if (!state.reactionDeadlineMs || nowMs < state.reactionDeadlineMs) return false;
  if (
    state.phase !== COUP_PHASES.CHALLENGE_ACTION &&
    state.phase !== COUP_PHASES.BLOCK_ACTION &&
    state.phase !== COUP_PHASES.CHALLENGE_BLOCK
  ) {
    return false;
  }
  addLog(state, 'Reaction timer expired — allowed.');
  advanceWindowOnAllAllowed(state, nowMs);
  return true;
}

function resolvePendingAction(state) {
  const p = state.pending;
  if (!p) {
    advanceTurn(state);
    return;
  }
  const actor = state.players[p.actorSeat];
  if (actor.eliminated) {
    advanceTurn(state);
    return;
  }

  switch (p.actionType) {
    case 'FOREIGN_AID':
      actor.coins += 2;
      addLog(state, `${actor.name} collected Foreign Aid (+2 coins).`);
      advanceTurn(state);
      break;
    case 'TAX':
      actor.coins += 3;
      addLog(state, `${actor.name} collected Tax (+3 coins).`);
      advanceTurn(state);
      break;
    case 'STEAL': {
      const target = state.players[p.targetSeat];
      const taken = Math.min(2, target.coins);
      target.coins -= taken;
      actor.coins += taken;
      addLog(state, `${actor.name} stole ${taken} coin(s) from ${target.name}.`);
      advanceTurn(state);
      break;
    }
    case 'ASSASSINATE': {
      const target = state.players[p.targetSeat];
      if (target.eliminated) {
        advanceTurn(state);
      } else {
        addLog(state, `${actor.name}'s Assassination hits ${target.name}!`);
        triggerLoseInfluence(state, p.targetSeat, `Assassinated by ${actor.name}`, { type: 'END_TURN' });
      }
      break;
    }
    case 'EXCHANGE': {
      const hiddenCount = getHiddenCount(actor);
      const hiddenRoles = actor.influence.filter((c) => !c.revealed).map((c) => c.role);
      const drawn = [];
      for (let i = 0; i < 2 && state.courtDeck.length > 0; i++) {
        drawn.push(state.courtDeck.pop());
      }
      state.exchangePool = {
        seatIndex: actor.id,
        cards: [...hiddenRoles, ...drawn],
        keepCount: hiddenCount,
      };
      state.phase = COUP_PHASES.EXCHANGE_CHOOSE;
      state.reactionDeadlineMs = null;
      addLog(state, `${actor.name} is choosing ${hiddenCount} Influence card(s) to keep (Exchange).`);
      break;
    }
    default:
      advanceTurn(state);
  }
}

export function resolveExchangeChoice(state, seatIndex, keepIndices) {
  if (state.phase !== COUP_PHASES.EXCHANGE_CHOOSE || !state.exchangePool) return false;
  if (state.exchangePool.seatIndex !== seatIndex) return false;
  const { cards, keepCount } = state.exchangePool;
  if (!Array.isArray(keepIndices) || keepIndices.length !== keepCount) return false;
  const uniq = new Set(keepIndices);
  if (uniq.size !== keepCount || keepIndices.some((i) => i < 0 || i >= cards.length)) return false;

  const actor = state.players[seatIndex];
  const kept = keepIndices.map((i) => cards[i]);
  const returned = cards.filter((_, idx) => !uniq.has(idx));

  let ki = 0;
  for (const inf of actor.influence) {
    if (!inf.revealed) {
      inf.role = kept[ki++];
    }
  }
  const rng = createRNG(state.rngState);
  state.courtDeck.push(...returned);
  rng.shuffle(state.courtDeck);
  state.rngState = rng.getState();

  state.exchangePool = null;
  addLog(state, `${actor.name} completed Ambassador Exchange.`);
  advanceTurn(state);
  return true;
}

export function sanitizeCoupStateForNetwork(state) {
  const publicPlayers = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    colorName: p.colorName,
    isBot: p.isBot,
    coins: p.coins,
    eliminated: p.eliminated,
    influence: p.influence.map((c) =>
      c.revealed ? { role: c.role, revealed: true } : { hidden: true, revealed: false }
    ),
  }));

  const publicState = {
    gameId: 'coup',
    seed: state.seed,
    reactionSeconds: state.reactionSeconds,
    turn: state.turn,
    phase: state.phase,
    currentPlayerIndex: state.currentPlayerIndex,
    deckCount: state.courtDeck.length,
    pending: state.pending ? { ...state.pending } : null,
    lossPrompt: state.lossPrompt ? { ...state.lossPrompt } : null,
    exchangeSeat: state.exchangePool ? state.exchangePool.seatIndex : null,
    reactionDeadlineMs: state.reactionDeadlineMs,
    lastActionText: state.lastActionText,
    winners: state.winners,
    log: state.log.slice(-40),
    players: publicPlayers,
  };

  const privateBySeat = {};
  for (const p of state.players) {
    privateBySeat[String(p.id)] = {
      seatIndex: p.id,
      influence: p.influence.map((c) => ({ ...c })),
      exchangePool:
        state.exchangePool && state.exchangePool.seatIndex === p.id
          ? { ...state.exchangePool, cards: state.exchangePool.cards.slice() }
          : null,
    };
  }

  return { publicState, privateBySeat };
}

export function hydrateCoupClientState(publicState, privateState, mySeatIndex) {
  const players = publicState.players.map((p) => {
    if (p.id === mySeatIndex && privateState) {
      return { ...p, influence: privateState.influence.map((c) => ({ ...c })) };
    }
    return p;
  });
  return {
    ...publicState,
    courtDeck: Array.from({ length: publicState.deckCount }, () => 'HIDDEN'),
    exchangePool:
      privateState && privateState.exchangePool
        ? privateState.exchangePool
        : publicState.exchangeSeat !== null
          ? { seatIndex: publicState.exchangeSeat, cards: [], keepCount: 0 }
          : null,
    players,
  };
}
