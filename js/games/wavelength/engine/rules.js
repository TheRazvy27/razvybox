import { createRNG } from '../../../core/rng.js';
import { getWavelengthSpectrums } from '../data/spectrums.js';

export const WL_PHASES = {
  PSYCHIC_CLUE: 'PSYCHIC_CLUE',
  TEAM_GUESS: 'TEAM_GUESS',
  OPPONENT_LEFTRIGHT: 'OPPONENT_LEFTRIGHT',
  REVEAL: 'REVEAL',
  GAME_OVER: 'GAME_OVER',
};

export function createWavelengthState({
  players,
  mode = null, // 'TEAM' | 'COOP'
  wordLanguage = 'en', // 'en' | 'ro'
  maxRounds = 7,
  targetScore = 10,
  seed = null,
}) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const clamped = players.slice(0, 12);
  const chosenMode = mode || (clamped.length >= 4 ? 'TEAM' : 'COOP');
  const lang = wordLanguage === 'ro' ? 'ro' : 'en';

  const deck = getWavelengthSpectrums(lang).map((pair, i) => ({ id: i, left: pair[0], right: pair[1] }));
  rng.shuffle(deck);

  const mappedPlayers = clamped.map((p, idx) => ({
    id: idx,
    name: p.name || `Player ${idx + 1}`,
    color: p.color || (idx % 2 === 0 ? '#38bdf8' : '#e879f9'),
    colorName: p.colorName || 'Blue',
    isBot: !!p.isBot,
    team: p.team !== undefined ? p.team : idx % 2, // 0 = Cyan Left, 1 = Magenta Right
  }));

  const state = {
    gameId: 'wavelength',
    seed: actualSeed,
    rngState: rng.getState(),
    mode: chosenMode,
    wordLanguage: lang,
    maxRounds: Number(maxRounds) || 7,
    targetScore: Number(targetScore) || 10,
    round: 1,
    phase: WL_PHASES.PSYCHIC_CLUE,
    activeTeam: 0,
    psychicCursor: [0, 0],
    psychicSeat: 0,
    teamScores: [0, 0],
    coopScore: 0,
    deck,
    spectrum: null,
    targetCenter: 50,
    rerolledThisRound: false,
    clue: '',
    guessNeedle: 50,
    leftRightVote: null, // 'LEFT' | 'RIGHT'
    roundPoints: 0,
    opponentBonus: 0,
    catchUpBonusTurn: false,
    lastActionText: '',
    winners: [],
    log: [],
    players: mappedPlayers,
  };

  setupRound(state, 0);
  return state;
}

function addLog(state, text) {
  state.log.push(text);
  state.lastActionText = text;
  if (state.log.length > 80) state.log.shift();
}

function pickPsychicForTeam(state, teamIdx) {
  if (state.mode === 'COOP') {
    const idx = state.psychicCursor[0] % state.players.length;
    state.psychicCursor[0] += 1;
    return state.players[idx].id;
  }
  const teamMembers = state.players.filter((p) => p.team === teamIdx);
  if (teamMembers.length === 0) return 0;
  const idx = state.psychicCursor[teamIdx] % teamMembers.length;
  state.psychicCursor[teamIdx] += 1;
  return teamMembers[idx].id;
}

function drawSpectrum(state) {
  if (state.deck.length === 0) {
    const rng = createRNG(state.rngState);
    state.deck = getWavelengthSpectrums(state.wordLanguage).map((pair, i) => ({ id: i, left: pair[0], right: pair[1] }));
    rng.shuffle(state.deck);
    state.rngState = rng.getState();
  }
  return state.deck.pop();
}

function setupRound(state, teamIdx) {
  const rng = createRNG(state.rngState);
  state.activeTeam = teamIdx;
  state.psychicSeat = pickPsychicForTeam(state, teamIdx);
  state.spectrum = drawSpectrum(state);
  state.targetCenter = rng.int(10, 90);
  state.rngState = rng.getState();
  state.rerolledThisRound = false;
  state.clue = '';
  state.guessNeedle = 50;
  state.leftRightVote = null;
  state.roundPoints = 0;
  state.opponentBonus = 0;
  state.catchUpBonusTurn = false;
  state.phase = WL_PHASES.PSYCHIC_CLUE;
  addLog(
    state,
    `Round ${state.round}: ${state.players[state.psychicSeat].name} is the Psychic (${state.spectrum.left} ↔ ${state.spectrum.right}).`
  );
}

export function getWavelengthAllowedActors(state) {
  if (!state || state.phase === WL_PHASES.GAME_OVER) return [];
  if (state.phase === WL_PHASES.PSYCHIC_CLUE) return [state.psychicSeat];
  if (state.phase === WL_PHASES.TEAM_GUESS) {
    if (state.mode === 'COOP') {
      const others = state.players.filter((p) => p.id !== state.psychicSeat).map((p) => p.id);
      return others.length > 0 ? others : [state.psychicSeat];
    }
    const teamGuessers = state.players
      .filter((p) => p.team === state.activeTeam && p.id !== state.psychicSeat)
      .map((p) => p.id);
    return teamGuessers.length > 0 ? teamGuessers : [state.psychicSeat];
  }
  if (state.phase === WL_PHASES.OPPONENT_LEFTRIGHT) {
    const opps = state.players.filter((p) => p.team !== state.activeTeam).map((p) => p.id);
    return opps.length > 0 ? opps : [0];
  }
  if (state.phase === WL_PHASES.REVEAL) return [0]; // Host/Seat 0 advances
  return [];
}

export function rerollSpectrum(state, seatIndex) {
  if (state.phase !== WL_PHASES.PSYCHIC_CLUE || seatIndex !== state.psychicSeat) return false;
  if (state.rerolledThisRound) return false;
  state.rerolledThisRound = true;
  state.spectrum = drawSpectrum(state);
  addLog(state, `${state.players[seatIndex].name} rerolled the Spectrum: ${state.spectrum.left} ↔ ${state.spectrum.right}.`);
  return true;
}

export function submitPsychicClue(state, seatIndex, clueText) {
  if (state.phase !== WL_PHASES.PSYCHIC_CLUE || seatIndex !== state.psychicSeat) return false;
  const clean = String(clueText || '').trim().slice(0, 48);
  if (!clean) return false;
  state.clue = clean;
  state.phase = WL_PHASES.TEAM_GUESS;
  addLog(state, `${state.players[seatIndex].name} gave clue: "${clean}".`);
  return true;
}

export function moveNeedle(state, seatIndex, pos) {
  if (state.phase !== WL_PHASES.TEAM_GUESS) return false;
  if (!getWavelengthAllowedActors(state).includes(seatIndex)) return false;
  const val = Math.max(0, Math.min(100, Math.round(Number(pos))));
  if (!Number.isFinite(val)) return false;
  state.guessNeedle = val;
  return true;
}

export function lockInDial(state, seatIndex, finalPos = null) {
  if (state.phase !== WL_PHASES.TEAM_GUESS) return false;
  if (!getWavelengthAllowedActors(state).includes(seatIndex)) return false;
  if (finalPos !== null && finalPos !== undefined) {
    state.guessNeedle = Math.max(0, Math.min(100, Math.round(Number(finalPos))));
  }

  const hasOpponents =
    state.mode === 'TEAM' && state.players.some((p) => p.team !== state.activeTeam);
  if (hasOpponents) {
    state.phase = WL_PHASES.OPPONENT_LEFTRIGHT;
    addLog(state, `${state.players[seatIndex].name} locked the dial at ${state.guessNeedle}! Opponents vote LEFT or RIGHT.`);
  } else {
    resolveWavelengthReveal(state);
  }
  return true;
}

export function voteLeftRight(state, seatIndex, side) {
  if (state.phase !== WL_PHASES.OPPONENT_LEFTRIGHT) return false;
  if (!getWavelengthAllowedActors(state).includes(seatIndex)) return false;
  if (side !== 'LEFT' && side !== 'RIGHT') return false;
  state.leftRightVote = side;
  resolveWavelengthReveal(state);
  return true;
}

export function scoreWavelengthDial(guess, targetCenter) {
  const diff = Math.abs(guess - targetCenter);
  if (diff <= 3) return 4;
  if (diff <= 9) return 3;
  if (diff <= 15) return 2;
  return 0;
}

function resolveWavelengthReveal(state) {
  const pts = scoreWavelengthDial(state.guessNeedle, state.targetCenter);
  state.roundPoints = pts;
  let oppBonus = 0;

  if (state.mode === 'TEAM') {
    state.teamScores[state.activeTeam] += pts;
    if (pts < 4 && state.leftRightVote) {
      const actualSide = state.targetCenter < state.guessNeedle ? 'LEFT' : state.targetCenter > state.guessNeedle ? 'RIGHT' : null;
      if (actualSide && state.leftRightVote === actualSide) {
        oppBonus = 1;
        state.teamScores[1 - state.activeTeam] += 1;
      }
    }
    state.opponentBonus = oppBonus;

    // Catch-Up Rule: if active team scored 4 points and is STILL behind, bonus turn!
    state.catchUpBonusTurn =
      pts === 4 && state.teamScores[state.activeTeam] < state.teamScores[1 - state.activeTeam];

    const t0 = state.teamScores[0];
    const t1 = state.teamScores[1];
    if (t0 >= state.targetScore || t1 >= state.targetScore) {
      if (t0 !== t1) {
        const winTeam = t0 > t1 ? 0 : 1;
        state.winners = state.players.filter((p) => p.team === winTeam).map((p) => p.id);
        state.phase = WL_PHASES.GAME_OVER;
        addLog(state, `REVEAL: Target ${state.targetCenter}! Team ${winTeam === 0 ? 'Left (Cyan)' : 'Right (Magenta)'} WINS (${t0}–${t1})!`);
        return;
      }
    }
    state.phase = WL_PHASES.REVEAL;
    addLog(
      state,
      `REVEAL: Target ${state.targetCenter} (Guess ${state.guessNeedle}) -> +${pts} pts${oppBonus ? ' (+1 Opp Bonus)' : ''}${state.catchUpBonusTurn ? ' — CATCH-UP BONUS TURN!' : ''}.`
    );
  } else {
    state.coopScore += pts;
    if (state.round >= state.maxRounds) {
      state.winners = state.players.map((p) => p.id);
      state.phase = WL_PHASES.GAME_OVER;
      addLog(state, `FINAL REVEAL: Target ${state.targetCenter} -> +${pts} pts! Total Co-op Score: ${state.coopScore}.`);
      return;
    }
    state.phase = WL_PHASES.REVEAL;
    addLog(state, `REVEAL: Target ${state.targetCenter} (Guess ${state.guessNeedle}) -> +${pts} pts (Total: ${state.coopScore}).`);
  }
}

export function startNextWavelengthRound(state) {
  if (state.phase !== WL_PHASES.REVEAL) return false;
  state.round += 1;
  const nextTeam =
    state.mode === 'TEAM'
      ? state.catchUpBonusTurn
        ? state.activeTeam
        : 1 - state.activeTeam
      : 0;
  setupRound(state, nextTeam);
  return true;
}

export function sanitizeWavelengthStateForNetwork(state) {
  const isRevealed = state.phase === WL_PHASES.REVEAL || state.phase === WL_PHASES.GAME_OVER;
  const publicState = {
    ...state,
    deck: undefined,
    deckCount: state.deck.length,
    targetCenter: isRevealed ? state.targetCenter : null,
  };
  const privateBySeat = {};
  for (const p of state.players) {
    privateBySeat[String(p.id)] = {
      seatIndex: p.id,
      targetCenter: p.id === state.psychicSeat || isRevealed ? state.targetCenter : null,
    };
  }
  return { publicState, privateBySeat };
}

export function hydrateWavelengthClientState(publicState, privateState) {
  return {
    ...publicState,
    deck: Array.from({ length: publicState.deckCount || 0 }, () => ({ id: -1, left: '?', right: '?' })),
    targetCenter:
      publicState.targetCenter !== null && publicState.targetCenter !== undefined
        ? publicState.targetCenter
        : privateState?.targetCenter ?? null,
  };
}
