import { createRNG } from '../../../core/rng.js';
import { getSignalLocationById, SIGNAL_LOCATIONS } from '../data/locations.js';

export const SI_PHASES = {
  INTERROGATION: 'INTERROGATION',
  ACCUSATION_VOTE: 'ACCUSATION_VOTE',
  FINAL_VOTE: 'FINAL_VOTE',
  REVEAL: 'REVEAL',
  GAME_OVER: 'GAME_OVER',
};

function addLog(state, msg) {
  state.log.push(msg);
  state.lastActionText = msg;
  if (state.log.length > 80) state.log.shift();
}

function dealRound(state, nowMs = Date.now()) {
  const rng = createRNG(state.rngState);
  const loc = SIGNAL_LOCATIONS[rng.int(0, SIGNAL_LOCATIONS.length - 1)];
  state.secretLocationId = loc.id;

  const active = state.players.filter((p) => !p.isTvStage);
  const maxIntruders = active.length >= 7 && state.intruderCount === 2 ? 2 : 1;
  const indices = active.map((_, i) => i);
  rng.shuffle(indices);
  const intruderSet = new Set(indices.slice(0, maxIntruders));

  const rolesEn = [...loc.en.roles];
  const rolesRo = [...loc.ro.roles];
  const roleIndices = rolesEn.map((_, i) => i);
  rng.shuffle(roleIndices);

  let rCursor = 0;
  active.forEach((p, idx) => {
    p.hasAccusedThisRound = false;
    if (intruderSet.has(idx)) {
      p.isIntruder = true;
      p.roleEn = 'INTRUDER';
      p.roleRo = 'INTRUS';
    } else {
      p.isIntruder = false;
      const ri = roleIndices[rCursor % roleIndices.length];
      rCursor++;
      p.roleEn = rolesEn[ri];
      p.roleRo = rolesRo[ri];
    }
  });

  const first = active[rng.int(0, active.length - 1)];
  state.firstQuestionerSeat = first.seatIndex;
  state.rngState = rng.getState();

  state.phase = SI_PHASES.INTERROGATION;
  state.roundDeadlineMs = nowMs + state.roundDurationMs;
  state.pausedRemainingMs = null;
  state.manualPaused = false;
  state.accusation = null;
  state.finalVotes = {};
  state.reveal = null;

  addLog(state, `Round ${state.round}/${state.maxRounds} started! ${first.name} asks the first question.`);
}

export function createSignalIntruderState({
  players,
  maxRounds = 3,
  roundDurationMin = 8,
  intruderCount = 1,
  wordLang = 'en',
  tvStageMode = false,
  seed = null,
  nowMs = Date.now(),
}) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const lang = wordLang === 'ro' ? 'ro' : 'en';

  const mapped = players.slice(0, tvStageMode ? 11 : 10).map((p, idx) => ({
    id: idx,
    seatIndex: p.seatIndex !== undefined ? p.seatIndex : idx,
    name: p.name || `Agent ${idx + 1}`,
    color: p.color || '#38bdf8',
    colorName: p.colorName || 'Blue',
    isBot: !!p.isBot,
    isTvStage: !!p.isTvStage,
    score: 0,
    hasAccusedThisRound: false,
    isIntruder: false,
    roleEn: '',
    roleRo: '',
  }));

  const state = {
    gameId: 'signalintruder',
    seed: actualSeed,
    rngState: rng.getState(),
    round: 1,
    maxRounds: [1, 3, 5].includes(Number(maxRounds)) ? Number(maxRounds) : 3,
    roundDurationMs: ([5, 8, 10].includes(Number(roundDurationMin)) ? Number(roundDurationMin) : 8) * 60 * 1000,
    intruderCount: Number(intruderCount) === 2 ? 2 : 1,
    wordLang: lang,
    tvStageMode: !!tvStageMode,
    phase: SI_PHASES.INTERROGATION,
    roundDeadlineMs: null,
    pausedRemainingMs: null,
    manualPaused: false,
    firstQuestionerSeat: 0,
    secretLocationId: SIGNAL_LOCATIONS[0].id,
    locationIds: SIGNAL_LOCATIONS.map((l) => l.id),
    accusation: null,
    finalVotes: {},
    reveal: null,
    winners: [],
    lastActionText: '',
    log: [],
    players: mapped,
  };

  dealRound(state, nowMs);
  return state;
}

export function getActivePlayers(state) {
  return state.players.filter((p) => !p.isTvStage);
}

export function getSignalIntruderAllowedActors(state) {
  const active = getActivePlayers(state);
  if (state.phase === SI_PHASES.INTERROGATION) {
    return active.map((p) => p.seatIndex);
  }
  if (state.phase === SI_PHASES.ACCUSATION_VOTE && state.accusation) {
    const voted = state.accusation.votes
      ? (seat) => !!state.accusation.votes[seat]
      : (seat) => Array.isArray(state.accusation.votedSeats) && state.accusation.votedSeats.includes(seat);
    return active
      .filter((p) => p.seatIndex !== state.accusation.targetSeat && !voted(p.seatIndex))
      .map((p) => p.seatIndex);
  }
  if (state.phase === SI_PHASES.FINAL_VOTE) {
    const voted = state.finalVotes
      ? (seat) => state.finalVotes[seat] !== undefined
      : (seat) => Array.isArray(state.finalVotedSeats) && state.finalVotedSeats.includes(seat);
    return active
      .filter((p) => !voted(p.seatIndex))
      .map((p) => p.seatIndex);
  }
  if (state.phase === SI_PHASES.REVEAL) {
    return [state.players[0]?.seatIndex ?? 0];
  }
  return [];
}

function finalizeReveal(state, agentsWon, reason, bonusAccuserSeat = null, intruderPts = 2) {
  const deltas = {};
  for (const p of getActivePlayers(state)) deltas[p.seatIndex] = 0;

  if (agentsWon) {
    for (const p of getActivePlayers(state)) {
      if (!p.isIntruder) {
        const pts = p.seatIndex === bonusAccuserSeat ? 2 : 1;
        p.score += pts;
        deltas[p.seatIndex] = pts;
      }
    }
  } else {
    for (const p of getActivePlayers(state)) {
      if (p.isIntruder) {
        p.score += intruderPts;
        deltas[p.seatIndex] = intruderPts;
      }
    }
  }

  const loc = getSignalLocationById(state.secretLocationId);
  const intruderSeats = getActivePlayers(state).filter((p) => p.isIntruder).map((p) => p.seatIndex);
  state.phase = SI_PHASES.REVEAL;
  state.roundDeadlineMs = null;
  state.pausedRemainingMs = null;
  state.reveal = {
    locationId: state.secretLocationId,
    locationName: state.wordLang === 'ro' ? loc.ro.name : loc.en.name,
    agentsWon,
    reason,
    intruderSeats,
    scoreDeltas: deltas,
  };
  addLog(state, `${agentsWon ? 'AGENTS WIN' : 'INTRUDER WINS'} (${reason}) — Location was ${state.reveal.locationName}.`);
}

export function accusePlayer(state, seat, targetSeat, nowMs = Date.now()) {
  if (state.phase !== SI_PHASES.INTERROGATION) return false;
  const accuser = state.players.find((p) => p.seatIndex === seat && !p.isTvStage);
  const target = state.players.find((p) => p.seatIndex === targetSeat && !p.isTvStage);
  if (!accuser || !target || accuser.hasAccusedThisRound || seat === targetSeat) return false;

  accuser.hasAccusedThisRound = true;
  if (state.roundDeadlineMs) {
    state.pausedRemainingMs = Math.max(1000, state.roundDeadlineMs - nowMs);
    state.roundDeadlineMs = null;
  }
  state.accusation = {
    accuserSeat: seat,
    targetSeat,
    votes: {},
    ballots: null,
  };
  state.phase = SI_PHASES.ACCUSATION_VOTE;
  addLog(state, `${accuser.name} accused ${target.name}! Unanimous GUILTY vote required.`);
  return true;
}

export function voteAccusation(state, seat, vote, nowMs = Date.now()) {
  if (state.phase !== SI_PHASES.ACCUSATION_VOTE || !state.accusation) return false;
  const voter = state.players.find((p) => p.seatIndex === seat && !p.isTvStage);
  if (!voter || seat === state.accusation.targetSeat || state.accusation.votes[seat]) return false;
  if (vote !== 'GUILTY' && vote !== 'INNOCENT') return false;

  state.accusation.votes[seat] = vote;
  const eligible = getActivePlayers(state).filter((p) => p.seatIndex !== state.accusation.targetSeat);
  const allVoted = eligible.every((p) => !!state.accusation.votes[p.seatIndex]);
  if (!allVoted) return true;

  const unanimous = eligible.every((p) => state.accusation.votes[p.seatIndex] === 'GUILTY');
  state.accusation.ballots = { ...state.accusation.votes };

  if (unanimous) {
    const target = state.players.find((p) => p.seatIndex === state.accusation.targetSeat);
    if (target?.isIntruder) {
      finalizeReveal(state, true, `${target.name} was caught as Intruder!`, state.accusation.accuserSeat, 0);
    } else {
      finalizeReveal(state, false, `Innocent Agent ${target?.name} was wrongly convicted!`, null, 4);
    }
    return true;
  }

  // Resume clock
  const rem = state.pausedRemainingMs ?? state.roundDurationMs;
  state.roundDeadlineMs = nowMs + rem;
  state.pausedRemainingMs = null;
  state.phase = SI_PHASES.INTERROGATION;
  addLog(state, `Accusation against ${state.players.find((p) => p.seatIndex === state.accusation.targetSeat)?.name} failed (not unanimous). Clock resumed!`);
  return true;
}

export function submitIntruderGuess(state, seat, locationId) {
  if (state.phase !== SI_PHASES.INTERROGATION && state.phase !== SI_PHASES.FINAL_VOTE) return false;
  const player = state.players.find((p) => p.seatIndex === seat && !p.isTvStage);
  if (!player || !player.isIntruder) return false;
  if (!state.locationIds.includes(locationId)) return false;

  const guessedLoc = getSignalLocationById(locationId);
  const guessedName = state.wordLang === 'ro' ? guessedLoc.ro.name : guessedLoc.en.name;
  if (locationId === state.secretLocationId) {
    finalizeReveal(state, false, `${player.name} guessed the secret location (${guessedName})!`, null, 4);
  } else {
    finalizeReveal(state, true, `${player.name} guessed wrong (${guessedName})!`, null, 0);
  }
  return true;
}

export function expireTimerToFinalVote(state) {
  if (state.phase !== SI_PHASES.INTERROGATION) return false;
  state.roundDeadlineMs = null;
  state.pausedRemainingMs = 0;
  state.finalVotes = {};
  state.phase = SI_PHASES.FINAL_VOTE;
  addLog(state, 'TIME EXPIRED! Everyone must cast a Final Suspect Vote (Intruder may still guess!).');
  return true;
}

export function castFinalVote(state, seat, targetSeat) {
  if (state.phase !== SI_PHASES.FINAL_VOTE) return false;
  const voter = state.players.find((p) => p.seatIndex === seat && !p.isTvStage);
  const target = state.players.find((p) => p.seatIndex === targetSeat && !p.isTvStage);
  if (!voter || !target || seat === targetSeat || state.finalVotes[seat]) return false;

  state.finalVotes[seat] = targetSeat;
  const active = getActivePlayers(state);
  const allVoted = active.every((p) => state.finalVotes[p.seatIndex] !== undefined);
  if (!allVoted) return true;

  const counts = {};
  for (const p of active) counts[p.seatIndex] = 0;
  for (const t of Object.values(state.finalVotes)) counts[t] = (counts[t] || 0) + 1;

  let topVotes = -1;
  let topSeats = [];
  for (const [s, c] of Object.entries(counts)) {
    if (c > topVotes) {
      topVotes = c;
      topSeats = [Number(s)];
    } else if (c === topVotes) {
      topSeats.push(Number(s));
    }
  }

  if (topSeats.length !== 1) {
    finalizeReveal(state, false, 'Final Vote tied — Intruder escaped!', null, 2);
    return true;
  }

  const indicted = state.players.find((p) => p.seatIndex === topSeats[0]);
  if (indicted?.isIntruder) {
    finalizeReveal(state, true, `${indicted.name} was indicted by Final Vote!`, null, 0);
  } else {
    finalizeReveal(state, false, `Final Vote indicted innocent ${indicted?.name}!`, null, 2);
  }
  return true;
}

export function togglePauseTimer(state, nowMs = Date.now()) {
  if (state.phase !== SI_PHASES.INTERROGATION) return false;
  if (state.manualPaused) {
    const rem = state.pausedRemainingMs ?? state.roundDurationMs;
    state.roundDeadlineMs = nowMs + rem;
    state.pausedRemainingMs = null;
    state.manualPaused = false;
    addLog(state, 'Countdown timer resumed.');
  } else {
    state.pausedRemainingMs = state.roundDeadlineMs ? Math.max(1000, state.roundDeadlineMs - nowMs) : state.roundDurationMs;
    state.roundDeadlineMs = null;
    state.manualPaused = true;
    addLog(state, 'Countdown timer paused.');
  }
  return true;
}

export function startNextSignalRound(state, nowMs = Date.now()) {
  if (state.phase !== SI_PHASES.REVEAL) return false;
  if (state.round >= state.maxRounds) {
    state.phase = SI_PHASES.GAME_OVER;
    const active = getActivePlayers(state);
    const maxScore = Math.max(...active.map((p) => p.score));
    state.winners = active.filter((p) => p.score === maxScore).map((p) => p.seatIndex);
    addLog(state, `MATCH OVER! Winner(s): ${active.filter((p) => p.score === maxScore).map((p) => p.name).join(', ')} (${maxScore} pts).`);
    return true;
  }
  state.round += 1;
  dealRound(state, nowMs);
  return true;
}

export function executeSignalIntruderAction(state, seat, action, nowMs = Date.now()) {
  if (!action || !action.type) return false;
  const p = action.payload || {};
  switch (action.type) {
    case 'ACCUSE':
      return accusePlayer(state, seat, p.targetSeat, nowMs);
    case 'VOTE_ACCUSATION':
      return voteAccusation(state, seat, p.vote, nowMs);
    case 'INTRUDER_GUESS':
      return submitIntruderGuess(state, seat, p.locationId);
    case 'EXPIRE_TIMER':
      return expireTimerToFinalVote(state);
    case 'FINAL_VOTE':
      return castFinalVote(state, seat, p.targetSeat);
    case 'TOGGLE_PAUSE':
      return togglePauseTimer(state, nowMs);
    case 'NEXT_ROUND':
      return startNextSignalRound(state, nowMs);
    default:
      return false;
  }
}

export function sanitizeSignalIntruderStateForNetwork(state) {
  const isRevealed = state.phase === SI_PHASES.REVEAL || state.phase === SI_PHASES.GAME_OVER;

  const publicState = {
    gameId: 'signalintruder',
    seed: state.seed,
    round: state.round,
    maxRounds: state.maxRounds,
    roundDurationMs: state.roundDurationMs,
    roundDeadlineMs: state.roundDeadlineMs,
    pausedRemainingMs: state.pausedRemainingMs,
    manualPaused: state.manualPaused,
    intruderCount: state.intruderCount,
    wordLang: state.wordLang,
    tvStageMode: state.tvStageMode,
    phase: state.phase,
    firstQuestionerSeat: state.firstQuestionerSeat,
    locationIds: state.locationIds,
    accusation: state.accusation
      ? {
          accuserSeat: state.accusation.accuserSeat,
          targetSeat: state.accusation.targetSeat,
          votesCount: Object.keys(state.accusation.votes).length,
          votedSeats: Object.keys(state.accusation.votes).map(Number),
          ballots: state.accusation.ballots,
        }
      : null,
    finalVotesCount: Object.keys(state.finalVotes || {}).length,
    finalVotedSeats: Object.keys(state.finalVotes || {}).map(Number),
    reveal: isRevealed ? state.reveal : null,
    winners: state.winners,
    lastActionText: state.lastActionText,
    log: state.log.slice(-30),
    players: state.players.map((p) => ({
      id: p.id,
      seatIndex: p.seatIndex,
      name: p.name,
      color: p.color,
      colorName: p.colorName,
      isBot: p.isBot,
      isTvStage: p.isTvStage,
      score: p.score,
      hasAccusedThisRound: p.hasAccusedThisRound,
      isIntruder: isRevealed ? p.isIntruder : null,
      roleName: isRevealed ? (state.wordLang === 'ro' ? p.roleRo : p.roleEn) : null,
    })),
  };

  const privateBySeat = {};
  for (const p of state.players) {
    const s = String(p.seatIndex);
    if (p.isTvStage) {
      privateBySeat[s] = null;
    } else if (p.isIntruder) {
      privateBySeat[s] = {
        isIntruder: true,
        locationId: null,
        roleName: state.wordLang === 'ro' ? 'INTRUS' : 'INTRUDER',
        myAccusationVote: state.accusation?.votes[p.seatIndex] || null,
        myFinalVote: state.finalVotes?.[p.seatIndex] ?? null,
      };
    } else {
      privateBySeat[s] = {
        isIntruder: false,
        locationId: state.secretLocationId,
        roleName: state.wordLang === 'ro' ? p.roleRo : p.roleEn,
        myAccusationVote: state.accusation?.votes[p.seatIndex] || null,
        myFinalVote: state.finalVotes?.[p.seatIndex] ?? null,
      };
    }
  }

  return { publicState, privateBySeat };
}
