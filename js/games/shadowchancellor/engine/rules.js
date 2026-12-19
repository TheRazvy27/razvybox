import { createRNG } from '../../../core/rng.js';

export const SC_PHASES = {
  NOMINATE_CHANCELLOR: 'NOMINATE_CHANCELLOR',
  VOTE: 'VOTE',
  LEGISLATIVE_PRESIDENT: 'LEGISLATIVE_PRESIDENT',
  LEGISLATIVE_CHANCELLOR: 'LEGISLATIVE_CHANCELLOR',
  VETO_RESPONSE: 'VETO_RESPONSE',
  EXECUTIVE_ACTION: 'EXECUTIVE_ACTION',
  GAME_OVER: 'GAME_OVER',
};

export const SC_ROLES = {
  REFORMIST: 'REFORMIST',
  CONSPIRATOR: 'CONSPIRATOR',
  SHADOW_CHANCELLOR: 'SHADOW_CHANCELLOR',
};

export const SC_PARTIES = {
  REFORM: 'REFORM',
  AUTOCRAT: 'AUTOCRAT',
};

export const SC_POWERS = {
  INVESTIGATE: 'INVESTIGATE',
  SPECIAL_ELECTION: 'SPECIAL_ELECTION',
  POLICY_PEEK: 'POLICY_PEEK',
  EXECUTION: 'EXECUTION',
};

// Role counts for 5-10 players: [reformists, conspirators, shadowChancellors]
export const ROLE_TABLE = {
  5: [3, 1, 1],
  6: [4, 1, 1],
  7: [4, 2, 1],
  8: [5, 2, 1],
  9: [5, 3, 1],
  10: [6, 3, 1],
};

// Executive power slots for Autocrat Laws 1..6 (index 0..5)
export function getExecutiveTrack(playerCount) {
  if (playerCount <= 6) {
    return [null, null, SC_POWERS.POLICY_PEEK, SC_POWERS.EXECUTION, SC_POWERS.EXECUTION, null];
  }
  if (playerCount <= 8) {
    return [null, SC_POWERS.INVESTIGATE, SC_POWERS.SPECIAL_ELECTION, SC_POWERS.EXECUTION, SC_POWERS.EXECUTION, null];
  }
  return [SC_POWERS.INVESTIGATE, SC_POWERS.INVESTIGATE, SC_POWERS.SPECIAL_ELECTION, SC_POWERS.EXECUTION, SC_POWERS.EXECUTION, null];
}

function buildPolicyDeck(rng) {
  const deck = [];
  for (let i = 0; i < 6; i++) deck.push(SC_PARTIES.REFORM);
  for (let i = 0; i < 11; i++) deck.push(SC_PARTIES.AUTOCRAT);
  rng.shuffle(deck);
  return deck;
}

function ensureDrawPile(state, minCards = 3) {
  if (state.drawPile.length >= minCards) return;
  if (state.discardPile.length === 0) return;
  const rng = createRNG(state.rngState);
  state.drawPile.push(...state.discardPile);
  state.discardPile = [];
  rng.shuffle(state.drawPile);
  state.rngState = rng.getState();
  addLog(state, `Policy deck reshuffled (${state.drawPile.length} tiles in draw pile).`);
}

function addLog(state, msg) {
  state.log.push(msg);
  state.lastActionText = msg;
  if (state.log.length > 90) state.log.shift();
}

export function createShadowChancellorState({ players, seed = null }) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const clamped = players.slice(0, 10);
  const count = Math.max(5, clamped.length);
  const [numRef, numConsp, numShadow] = ROLE_TABLE[count] || ROLE_TABLE[5];

  const rolePool = [
    ...Array(numRef).fill(SC_ROLES.REFORMIST),
    ...Array(numConsp).fill(SC_ROLES.CONSPIRATOR),
    ...Array(numShadow).fill(SC_ROLES.SHADOW_CHANCELLOR),
  ];
  rng.shuffle(rolePool);

  const mappedPlayers = clamped.map((p, idx) => {
    const role = rolePool[idx] || SC_ROLES.REFORMIST;
    const party = role === SC_ROLES.REFORMIST ? SC_PARTIES.REFORM : SC_PARTIES.AUTOCRAT;
    return {
      id: idx,
      name: p.name || `Senator ${idx + 1}`,
      color: p.color || '#38bdf8',
      colorName: p.colorName || 'Blue',
      isBot: !!p.isBot,
      alive: true,
      investigated: false,
      role,
      party,
    };
  });

  // Compute knownAllies per exact 5-6 vs 7-10 rules
  const shadowPlayer = mappedPlayers.find((p) => p.role === SC_ROLES.SHADOW_CHANCELLOR);
  const conspirators = mappedPlayers.filter((p) => p.role === SC_ROLES.CONSPIRATOR);

  for (const p of mappedPlayers) {
    if (p.role === SC_ROLES.REFORMIST) {
      p.knownAllies = [];
    } else if (p.role === SC_ROLES.CONSPIRATOR) {
      p.knownAllies = mappedPlayers
        .filter((other) => other.id !== p.id && other.party === SC_PARTIES.AUTOCRAT)
        .map((other) => ({ id: other.id, name: other.name, role: other.role }));
    } else {
      // Shadow Chancellor: knows Conspirators ONLY in 5-6 player games
      if (mappedPlayers.length <= 6) {
        p.knownAllies = conspirators.map((c) => ({ id: c.id, name: c.name, role: c.role }));
      } else {
        p.knownAllies = [];
      }
    }
  }

  const startPres = rng.int(0, mappedPlayers.length - 1);
  const drawPile = buildPolicyDeck(rng);

  const state = {
    gameId: 'shadowchancellor',
    seed: actualSeed,
    rngState: rng.getState(),
    playerCount: mappedPlayers.length,
    round: 1,
    phase: SC_PHASES.NOMINATE_CHANCELLOR,
    presidentSeat: startPres,
    chancellorSeat: null,
    nominatedSeat: null,
    lastPresidentSeat: null,
    lastChancellorSeat: null,
    specialElectionReturnSeat: null,
    reformLaws: 0,
    autocratLaws: 0,
    electionTracker: 0,
    vetoUnlocked: false,
    vetoRejectedThisSession: false,
    executivePower: null,
    drawPile,
    discardPile: [],
    presidentHand: [],
    chancellorHand: [],
    votes: {},
    lastVoteReveal: null,
    peekCardsBySeat: {},
    investigationsBySeat: {},
    winningParty: null,
    winReason: null,
    winners: [],
    lastActionText: '',
    log: [],
    players: mappedPlayers,
    shadowKnownCount: shadowPlayer ? 1 : 0,
  };

  addLog(state, `Parliament convened (${mappedPlayers.length} Senators). President ${mappedPlayers[startPres].name} must nominate a Chancellor.`);
  return state;
}

export function getLivingPlayers(state) {
  return state.players.filter((p) => p.alive);
}

export function getNextLivingSeat(state, fromSeat) {
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const idx = (fromSeat + step) % n;
    if (state.players[idx].alive) return idx;
  }
  return fromSeat;
}

export function getEligibleChancellorSeats(state) {
  const living = getLivingPlayers(state);
  const livingCount = living.length;
  const eligible = living
    .filter((p) => {
      if (p.id === state.presidentSeat) return false;
      if (p.id === state.lastChancellorSeat) return false;
      if (livingCount > 5 && p.id === state.lastPresidentSeat) return false;
      return true;
    })
    .map((p) => p.id);

  if (eligible.length > 0) return eligible;
  // Extreme fallback if executions leave only term-limited candidates
  return living.filter((p) => p.id !== state.presidentSeat).map((p) => p.id);
}

export function getShadowChancellorAllowedActors(state) {
  if (state.phase === SC_PHASES.GAME_OVER) return [];
  if (state.phase === SC_PHASES.VOTE) {
    const votesMap = state.votes || state.votedSeats || {};
    return state.players
      .filter((p) => p.alive && !votesMap[p.id])
      .map((p) => p.id);
  }
  if (state.phase === SC_PHASES.LEGISLATIVE_CHANCELLOR) {
    return state.chancellorSeat !== null ? [state.chancellorSeat] : [];
  }
  return [state.presidentSeat];
}

function advancePresident(state) {
  if (state.specialElectionReturnSeat !== null) {
    const nextSeat = state.players[state.specialElectionReturnSeat]?.alive
      ? state.specialElectionReturnSeat
      : getNextLivingSeat(state, state.specialElectionReturnSeat);
    state.specialElectionReturnSeat = null;
    state.presidentSeat = nextSeat;
  } else {
    state.presidentSeat = getNextLivingSeat(state, state.presidentSeat);
  }
  state.chancellorSeat = null;
  state.nominatedSeat = null;
  state.executivePower = null;
  state.vetoRejectedThisSession = false;
  state.round += 1;
  state.phase = SC_PHASES.NOMINATE_CHANCELLOR;
  addLog(state, `Round ${state.round}: President ${state.players[state.presidentSeat].name} nominates a Chancellor.`);
}

function finishGame(state, party, reason) {
  state.phase = SC_PHASES.GAME_OVER;
  state.winningParty = party;
  state.winReason = reason;
  state.winners = state.players.filter((p) => p.party === party).map((p) => p.id);
  const label = party === SC_PARTIES.REFORM ? 'Reformists' : 'Autocrats';
  addLog(state, `GAME OVER — ${label} win (${reason})!`);
}

function enactPolicyTile(state, policy, byChaos = false) {
  if (policy === SC_PARTIES.REFORM) {
    state.reformLaws += 1;
    addLog(state, `${byChaos ? 'CHAOS ENACTS' : 'Enacted'} a REFORM Policy (${state.reformLaws}/5).`);
    if (state.reformLaws >= 5) {
      finishGame(state, SC_PARTIES.REFORM, '5 Reform Laws enacted');
      return;
    }
    advancePresident(state);
    return;
  }

  state.autocratLaws += 1;
  if (state.autocratLaws >= 5) state.vetoUnlocked = true;
  addLog(state, `${byChaos ? 'CHAOS ENACTS' : 'Enacted'} an AUTOCRAT Policy (${state.autocratLaws}/6).`);

  if (state.autocratLaws >= 6) {
    finishGame(state, SC_PARTIES.AUTOCRAT, '6 Autocrat Laws enacted');
    return;
  }

  if (byChaos) {
    advancePresident(state);
    return;
  }

  const track = getExecutiveTrack(state.playerCount);
  const power = track[state.autocratLaws - 1] || null;
  if (!power) {
    advancePresident(state);
    return;
  }

  // Check if any valid target exists for INVESTIGATE
  if (power === SC_POWERS.INVESTIGATE) {
    const targets = state.players.filter((p) => p.alive && !p.investigated && p.id !== state.presidentSeat);
    if (targets.length === 0) {
      addLog(state, 'No un-investigated Senators left; Executive Power skipped.');
      advancePresident(state);
      return;
    }
  }

  state.executivePower = power;
  state.phase = SC_PHASES.EXECUTIVE_ACTION;

  if (power === SC_POWERS.POLICY_PEEK) {
    ensureDrawPile(state, 3);
    state.peekCardsBySeat[state.presidentSeat] = state.drawPile.slice(0, 3);
    addLog(state, `Executive Power: President ${state.players[state.presidentSeat].name} peeks at the top 3 Policy Tiles.`);
  } else {
    addLog(state, `Executive Power unlocked: ${power} — President ${state.players[state.presidentSeat].name} must choose.`);
  }
}

function triggerChaosIfNeeded(state) {
  if (state.electionTracker < 3) return false;
  state.electionTracker = 0;
  state.lastPresidentSeat = null;
  state.lastChancellorSeat = null;
  ensureDrawPile(state, 1);
  const top = state.drawPile.shift();
  addLog(state, 'ELECTION CHAOS (3/3)! Top Policy Tile enacted automatically; term limits cleared.');
  if (top) {
    enactPolicyTile(state, top, true);
  } else {
    advancePresident(state);
  }
  return true;
}

export function nominateChancellor(state, seat, targetSeat) {
  if (state.phase !== SC_PHASES.NOMINATE_CHANCELLOR || seat !== state.presidentSeat) return false;
  const eligible = getEligibleChancellorSeats(state);
  if (!eligible.includes(targetSeat)) return false;

  state.nominatedSeat = targetSeat;
  state.votes = {};
  state.lastVoteReveal = null;
  state.phase = SC_PHASES.VOTE;
  addLog(state, `President ${state.players[seat].name} nominated ${state.players[targetSeat].name} for Chancellor. Vote JA or NEIN!`);
  return true;
}

export function castBallot(state, seat, vote) {
  if (state.phase !== SC_PHASES.VOTE) return false;
  const player = state.players[seat];
  if (!player || !player.alive || state.votes[seat]) return false;
  if (vote !== 'JA' && vote !== 'NEIN') return false;

  state.votes[seat] = vote;
  const living = getLivingPlayers(state);
  const allVoted = living.every((p) => !!state.votes[p.id]);
  if (!allVoted) return true;

  let jaCount = 0;
  let neinCount = 0;
  const ballots = {};
  for (const p of living) {
    const v = state.votes[p.id];
    ballots[p.id] = v;
    if (v === 'JA') jaCount++;
    else neinCount++;
  }
  const passed = jaCount > living.length / 2;
  state.lastVoteReveal = { passed, jaCount, neinCount, ballots, nominee: state.nominatedSeat };

  if (passed) {
    state.electionTracker = 0;
    state.chancellorSeat = state.nominatedSeat;
    state.lastPresidentSeat = state.presidentSeat;
    state.lastChancellorSeat = state.chancellorSeat;

    const chan = state.players[state.chancellorSeat];
    addLog(state, `Vote PASSED (${jaCount} JA / ${neinCount} NEIN). ${chan.name} is elected Chancellor!`);

    if (state.autocratLaws >= 3 && chan.role === SC_ROLES.SHADOW_CHANCELLOR) {
      finishGame(state, SC_PARTIES.AUTOCRAT, 'Shadow Chancellor elected with >= 3 Autocrat Laws');
      return true;
    }

    if (state.autocratLaws >= 3) {
      addLog(state, `Confirmed: ${chan.name} is NOT the Shadow Chancellor.`);
    }

    ensureDrawPile(state, 3);
    state.presidentHand = state.drawPile.splice(0, 3);
    state.chancellorHand = [];
    state.vetoRejectedThisSession = false;
    state.phase = SC_PHASES.LEGISLATIVE_PRESIDENT;
    return true;
  }

  state.electionTracker += 1;
  addLog(state, `Vote FAILED (${jaCount} JA / ${neinCount} NEIN). Election Tracker: ${state.electionTracker}/3.`);
  if (!triggerChaosIfNeeded(state)) {
    advancePresident(state);
  }
  return true;
}

export function presidentDiscardPolicy(state, seat, discardIndex) {
  if (state.phase !== SC_PHASES.LEGISLATIVE_PRESIDENT || seat !== state.presidentSeat) return false;
  if (discardIndex < 0 || discardIndex >= state.presidentHand.length) return false;

  const [discarded] = state.presidentHand.splice(discardIndex, 1);
  state.discardPile.push(discarded);
  state.chancellorHand = [...state.presidentHand];
  state.presidentHand = [];
  state.phase = SC_PHASES.LEGISLATIVE_CHANCELLOR;
  addLog(state, `President ${state.players[seat].name} discarded 1 tile and passed 2 to Chancellor ${state.players[state.chancellorSeat].name}.`);
  return true;
}

export function chancellorEnactPolicy(state, seat, enactIndex) {
  if (state.phase !== SC_PHASES.LEGISLATIVE_CHANCELLOR || seat !== state.chancellorSeat) return false;
  if (enactIndex < 0 || enactIndex >= state.chancellorHand.length) return false;

  const [enacted] = state.chancellorHand.splice(enactIndex, 1);
  if (state.chancellorHand.length > 0) {
    state.discardPile.push(...state.chancellorHand);
  }
  state.chancellorHand = [];
  enactPolicyTile(state, enacted, false);
  return true;
}

export function chancellorProposeVeto(state, seat) {
  if (state.phase !== SC_PHASES.LEGISLATIVE_CHANCELLOR || seat !== state.chancellorSeat) return false;
  if (!state.vetoUnlocked || state.vetoRejectedThisSession) return false;
  state.phase = SC_PHASES.VETO_RESPONSE;
  addLog(state, `Chancellor ${state.players[seat].name} proposed a VETO!`);
  return true;
}

export function presidentRespondVeto(state, seat, accept) {
  if (state.phase !== SC_PHASES.VETO_RESPONSE || seat !== state.presidentSeat) return false;
  if (accept) {
    state.discardPile.push(...state.chancellorHand);
    state.chancellorHand = [];
    state.electionTracker += 1;
    addLog(state, `President ${state.players[seat].name} ACCEPTED the Veto! Election Tracker: ${state.electionTracker}/3.`);
    if (!triggerChaosIfNeeded(state)) {
      advancePresident(state);
    }
    return true;
  }

  state.vetoRejectedThisSession = true;
  state.phase = SC_PHASES.LEGISLATIVE_CHANCELLOR;
  addLog(state, `President ${state.players[seat].name} REJECTED the Veto! Chancellor must enact a policy.`);
  return true;
}

export function executeExecutiveAction(state, seat, payload = {}) {
  if (state.phase !== SC_PHASES.EXECUTIVE_ACTION || seat !== state.presidentSeat) return false;
  const power = state.executivePower;

  if (power === SC_POWERS.POLICY_PEEK) {
    delete state.peekCardsBySeat[seat];
    addLog(state, `President ${state.players[seat].name} finished Policy Peek.`);
    advancePresident(state);
    return true;
  }

  const targetSeat = payload.targetSeat;
  const target = state.players[targetSeat];
  if (!target || !target.alive || targetSeat === seat) return false;

  if (power === SC_POWERS.INVESTIGATE) {
    if (target.investigated) return false;
    target.investigated = true;
    if (!state.investigationsBySeat[seat]) state.investigationsBySeat[seat] = [];
    state.investigationsBySeat[seat].push({
      targetSeat,
      targetName: target.name,
      party: target.party,
    });
    addLog(state, `President ${state.players[seat].name} investigated ${target.name}'s party membership.`);
    advancePresident(state);
    return true;
  }

  if (power === SC_POWERS.SPECIAL_ELECTION) {
    state.specialElectionReturnSeat = getNextLivingSeat(state, state.presidentSeat);
    state.presidentSeat = targetSeat;
    state.chancellorSeat = null;
    state.nominatedSeat = null;
    state.executivePower = null;
    state.round += 1;
    state.phase = SC_PHASES.NOMINATE_CHANCELLOR;
    addLog(state, `SPECIAL ELECTION! ${target.name} is the next President.`);
    return true;
  }

  if (power === SC_POWERS.EXECUTION) {
    target.alive = false;
    addLog(state, `EXECUTION! Senator ${target.name} has been eliminated.`);
    if (target.role === SC_ROLES.SHADOW_CHANCELLOR) {
      finishGame(state, SC_PARTIES.REFORM, 'Shadow Chancellor was executed');
      return true;
    }
    advancePresident(state);
    return true;
  }

  return false;
}

export function executeShadowChancellorAction(state, seat, action) {
  if (!action || !action.type) return false;
  const p = action.payload || {};
  switch (action.type) {
    case 'NOMINATE':
      return nominateChancellor(state, seat, p.targetSeat);
    case 'VOTE':
      return castBallot(state, seat, p.vote);
    case 'PRES_DISCARD':
      return presidentDiscardPolicy(state, seat, p.index);
    case 'CHAN_ENACT':
      return chancellorEnactPolicy(state, seat, p.index);
    case 'PROPOSE_VETO':
      return chancellorProposeVeto(state, seat);
    case 'RESPOND_VETO':
      return presidentRespondVeto(state, seat, !!p.accept);
    case 'EXEC_ACTION':
      return executeExecutiveAction(state, seat, p);
    default:
      return false;
  }
}

export function sanitizeShadowChancellorStateForNetwork(state) {
  const isOver = state.phase === SC_PHASES.GAME_OVER;
  const votedSeats = {};
  for (const p of state.players) {
    votedSeats[p.id] = !!state.votes[p.id];
  }

  const publicState = {
    gameId: 'shadowchancellor',
    seed: state.seed,
    playerCount: state.playerCount,
    round: state.round,
    phase: state.phase,
    presidentSeat: state.presidentSeat,
    chancellorSeat: state.chancellorSeat,
    nominatedSeat: state.nominatedSeat,
    lastPresidentSeat: state.lastPresidentSeat,
    lastChancellorSeat: state.lastChancellorSeat,
    specialElectionReturnSeat: state.specialElectionReturnSeat,
    reformLaws: state.reformLaws,
    autocratLaws: state.autocratLaws,
    electionTracker: state.electionTracker,
    vetoUnlocked: state.vetoUnlocked,
    vetoRejectedThisSession: state.vetoRejectedThisSession,
    executivePower: state.executivePower,
    drawPileCount: state.drawPile.length,
    discardPileCount: state.discardPile.length,
    votedSeats,
    lastVoteReveal: state.lastVoteReveal,
    winningParty: state.winningParty,
    winReason: state.winReason,
    winners: state.winners,
    lastActionText: state.lastActionText,
    log: state.log.slice(-30),
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      colorName: p.colorName,
      isBot: p.isBot,
      alive: p.alive,
      investigated: p.investigated,
      role: isOver ? p.role : null,
      party: isOver ? p.party : null,
    })),
  };

  const privateBySeat = {};
  for (const p of state.players) {
    const s = String(p.id);
    privateBySeat[s] = {
      role: p.role,
      party: p.party,
      knownAllies: p.knownAllies,
      myVote: state.votes[p.id] || null,
      presidentHand:
        p.id === state.presidentSeat && state.phase === SC_PHASES.LEGISLATIVE_PRESIDENT
          ? [...state.presidentHand]
          : null,
      chancellorHand:
        p.id === state.chancellorSeat &&
        (state.phase === SC_PHASES.LEGISLATIVE_CHANCELLOR || state.phase === SC_PHASES.VETO_RESPONSE)
          ? [...state.chancellorHand]
          : null,
      peekCards:
        p.id === state.presidentSeat &&
        state.phase === SC_PHASES.EXECUTIVE_ACTION &&
        state.executivePower === SC_POWERS.POLICY_PEEK
          ? [...(state.peekCardsBySeat[p.id] || [])]
          : null,
      investigations: state.investigationsBySeat[p.id] || [],
    };
  }

  return { publicState, privateBySeat };
}
