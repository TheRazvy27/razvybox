import { createRNG } from '../../../core/rng.js';
import {
  getIncanGoldAllowedActors,
  IG_PHASES,
  submitIncanDecision,
} from './rules.js';

export function stepIncanGoldBot(state, preferredSeat = null) {
  if (!state || state.phase !== IG_PHASES.DECISION) return false;
  const allowed = getIncanGoldAllowedActors(state);
  let seat = preferredSeat !== null && allowed.includes(preferredSeat) ? preferredSeat : null;
  if (seat === null) seat = allowed.find((id) => state.players[id]?.isBot) ?? null;
  if (seat === null) return false;

  const bot = state.players[seat];
  if (!bot || !bot.isBot || !bot.inTemple) return false;

  const activeHazardTypes = Object.values(state.activeHazards).filter((c) => c >= 1).length;
  const deckLeft = Math.max(1, state.expeditionDeck.length);
  const collapseProb = (activeHazardTypes * 2) / deckLeft;

  const pathGems = state.revealedPath.reduce((acc, e) => acc + e.remainderGems, 0);
  const hasArtifact = state.revealedPath.some((e) => e.card.kind === 'ARTIFACT' && !e.claimed);
  const atRisk = bot.pocket + Math.floor(pathGems / Math.max(1, state.players.filter((p) => p.inTemple).length));

  const rng = createRNG((state.rngState ?? state.seed ?? 1) + state.expedition * 41 + seat * 13 + state.revealedPath.length);
  const riskThreshold = 0.22 + (hasArtifact ? 0.05 : 0) - Math.min(0.14, atRisk * 0.008);
  const shouldRetreat =
    activeHazardTypes >= 2 && (collapseProb > riskThreshold || atRisk >= 14 || rng.next() < collapseProb * 0.9);

  return submitIncanDecision(state, seat, shouldRetreat ? 'RETREAT' : 'STAY');
}
