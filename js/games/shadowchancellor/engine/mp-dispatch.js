import {
  executeShadowChancellorAction,
  getShadowChancellorAllowedActors,
} from './rules.js';

export function validateShadowChancellorAction(state, seat, action) {
  const allowed = getShadowChancellorAllowedActors(state);
  if (!allowed.includes(seat)) return false;
  if (!action || typeof action.type !== 'string') return false;
  return true;
}

export function executeShadowChancellorValidatedAction(state, seat, action) {
  if (!validateShadowChancellorAction(state, seat, action)) return false;
  return executeShadowChancellorAction(state, seat, action);
}
