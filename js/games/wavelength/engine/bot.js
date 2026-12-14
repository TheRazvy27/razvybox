import { createRNG } from '../../../core/rng.js';
import {
  getWavelengthAllowedActors,
  lockInDial,
  submitPsychicClue,
  voteLeftRight,
  WL_PHASES,
} from './rules.js';

export function stepWavelengthBot(state) {
  if (!state || state.phase === WL_PHASES.REVEAL || state.phase === WL_PHASES.GAME_OVER) {
    return false;
  }
  const allowed = getWavelengthAllowedActors(state);
  const seat = allowed.find((id) => state.players[id]?.isBot);
  if (seat === undefined) return false;

  const rng = createRNG((state.rngState ?? state.seed ?? 1) + state.round * 73 + seat * 11);

  if (state.phase === WL_PHASES.PSYCHIC_CLUE) {
    const t = state.targetCenter;
    const { left, right } = state.spectrum;
    let clue = `Balanced ${left}/${right}`;
    if (t <= 24) clue = `Pure ${left}`;
    else if (t <= 43) clue = `Leaning ${left}`;
    else if (t >= 76) clue = `Pure ${right}`;
    else if (t >= 57) clue = `Leaning ${right}`;
    return submitPsychicClue(state, seat, clue);
  }

  if (state.phase === WL_PHASES.TEAM_GUESS) {
    const offset = rng.int(-7, 7);
    const guess = Math.max(5, Math.min(95, state.targetCenter + offset));
    return lockInDial(state, seat, guess);
  }

  if (state.phase === WL_PHASES.OPPONENT_LEFTRIGHT) {
    const side = rng.next() < 0.5 ? 'LEFT' : 'RIGHT';
    return voteLeftRight(state, seat, side);
  }

  return false;
}
