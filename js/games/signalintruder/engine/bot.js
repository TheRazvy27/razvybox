import {
  executeSignalIntruderAction,
  getActivePlayers,
  getSignalIntruderAllowedActors,
  SI_PHASES,
} from './rules.js';

export function stepSignalIntruderBot(state, nowMs = Date.now()) {
  const allowed = getSignalIntruderAllowedActors(state);
  if (allowed.length === 0) return false;
  const botSeat = allowed.find((s) => state.players.find((p) => p.seatIndex === s)?.isBot);
  if (botSeat === undefined) return false;

  const me = state.players.find((p) => p.seatIndex === botSeat);
  const active = getActivePlayers(state);

  if (state.phase === SI_PHASES.ACCUSATION_VOTE && state.accusation) {
    const target = state.players.find((p) => p.seatIndex === state.accusation.targetSeat);
    let vote = 'INNOCENT';
    if (me.isIntruder) {
      vote = target?.isIntruder ? 'INNOCENT' : 'GUILTY';
    } else {
      vote = target?.isIntruder ? 'GUILTY' : (Math.random() < 0.25 ? 'GUILTY' : 'INNOCENT');
    }
    return executeSignalIntruderAction(state, botSeat, { type: 'VOTE_ACCUSATION', payload: { vote } }, nowMs);
  }

  if (state.phase === SI_PHASES.FINAL_VOTE) {
    if (me.isIntruder && Math.random() < 0.35) {
      const guessId = state.locationIds[Math.floor(Math.random() * state.locationIds.length)];
      return executeSignalIntruderAction(state, botSeat, { type: 'INTRUDER_GUESS', payload: { locationId: guessId } }, nowMs);
    }
    const others = active.filter((p) => p.seatIndex !== botSeat);
    if (others.length === 0) return false;
    const target = others[Math.floor(Math.random() * others.length)];
    return executeSignalIntruderAction(state, botSeat, { type: 'FINAL_VOTE', payload: { targetSeat: target.seatIndex } }, nowMs);
  }

  if (state.phase === SI_PHASES.INTERROGATION) {
    // Bot Intruder guesses if timer is very low (< 15s) or small chance
    const remMs = state.roundDeadlineMs ? state.roundDeadlineMs - nowMs : 60000;
    if (me.isIntruder && remMs < 15000) {
      const guessId = state.locationIds[Math.floor(Math.random() * state.locationIds.length)];
      return executeSignalIntruderAction(state, botSeat, { type: 'INTRUDER_GUESS', payload: { locationId: guessId } }, nowMs);
    }
    // Occasionally accuse if timer is below half and hasn't accused
    if (!me.hasAccusedThisRound && remMs < state.roundDurationMs * 0.5 && Math.random() < 0.25) {
      const others = active.filter((p) => p.seatIndex !== botSeat);
      if (others.length > 0) {
        const suspect = others[Math.floor(Math.random() * others.length)];
        return executeSignalIntruderAction(state, botSeat, { type: 'ACCUSE', payload: { targetSeat: suspect.seatIndex } }, nowMs);
      }
    }
    return false;
  }

  return false;
}
