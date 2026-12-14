import {
  executeWhistAction,
  getWhistAllowedActors,
} from './rules.js';

export function validateWhistAction(state, seat, action) {
  if (!action || typeof action.type !== 'string') return false;
  const allowed = getWhistAllowedActors(state);
  return allowed.includes(seat);
}

export function executeWhistValidatedAction(state, seat, action) {
  if (!validateWhistAction(state, seat, action)) return false;
  return executeWhistAction(state, seat, action);
}
