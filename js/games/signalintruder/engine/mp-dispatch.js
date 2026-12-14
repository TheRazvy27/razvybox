import {
  executeSignalIntruderAction,
  getSignalIntruderAllowedActors,
} from './rules.js';

const HOST_CONTROL_ACTIONS = new Set(['TOGGLE_PAUSE', 'EXPIRE_TIMER', 'NEXT_ROUND']);

export function validateSignalIntruderAction(state, seat, action) {
  if (!action || typeof action.type !== 'string') return false;
  if (HOST_CONTROL_ACTIONS.has(action.type) && seat === 0) return true;
  const allowed = getSignalIntruderAllowedActors(state);
  return allowed.includes(seat);
}

export function executeSignalIntruderValidatedAction(state, seat, action, nowMs = Date.now()) {
  if (!validateSignalIntruderAction(state, seat, action)) return false;
  return executeSignalIntruderAction(state, seat, action, nowMs);
}
