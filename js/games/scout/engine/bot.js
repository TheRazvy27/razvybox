import {
  doesComboBeat,
  evaluateScoutCombo,
  getScoutAllowedActors,
  playScoutShow,
  scoutTableCard,
  SCT_PHASES,
  submitHandFlip,
} from './rules.js';

function countPotentialCombos(hand) {
  let best = 1;
  for (let i = 0; i < hand.length; i++) {
    for (let j = i + 1; j < hand.length; j++) {
      const c = evaluateScoutCombo(hand.slice(i, j + 1));
      if (c && c.count > best) best = c.count;
    }
  }
  return best;
}

export function stepScoutBot(state, preferredSeat = null) {
  if (!state || state.phase === SCT_PHASES.ROUND_END || state.phase === SCT_PHASES.GAME_OVER) {
    return false;
  }
  const allowed = getScoutAllowedActors(state);
  let seat = preferredSeat !== null && allowed.includes(preferredSeat) ? preferredSeat : null;
  if (seat === null) seat = allowed.find((id) => state.players[id]?.isBot) ?? null;
  if (seat === null) return false;

  const bot = state.players[seat];
  if (!bot || !bot.isBot) return false;

  if (state.phase === SCT_PHASES.FLIP_DECISION) {
    const keepScore = countPotentialCombos(bot.hand);
    const flipped = bot.hand.slice().reverse().map((c) => ({ top: c.bottom, bottom: c.top }));
    const flipScore = countPotentialCombos(flipped);
    return submitHandFlip(state, seat, flipScore > keepScore);
  }

  if (state.phase !== SCT_PHASES.PLAY) return false;

  // Find all legal SHOW moves
  const shows = [];
  for (let i = 0; i < bot.hand.length; i++) {
    for (let j = i; j < bot.hand.length; j++) {
      const combo = evaluateScoutCombo(bot.hand.slice(i, j + 1));
      if (combo && (!state.tableShow || doesComboBeat(combo, state.tableShow.combo))) {
        shows.push({ i, j, combo });
      }
    }
  }

  if (shows.length > 0) {
    // Prefer longest combo, then lowest winning value
    shows.sort((a, b) => {
      if (b.combo.count !== a.combo.count) return b.combo.count - a.combo.count;
      if (a.combo.type !== b.combo.type) return a.combo.type === 'RUN' ? -1 : 1;
      return a.combo.value - b.combo.value;
    });
    const pick = shows[0];
    return playScoutShow(state, seat, pick.i, pick.j);
  }

  // Must SCOUT if tableShow exists
  if (state.tableShow && state.tableShow.cards.length > 0 && state.tableShow.ownerSeat !== seat) {
    const leftCard = state.tableShow.cards[0];
    const rightCard = state.tableShow.cards[state.tableShow.cards.length - 1];
    const side = rightCard.top >= leftCard.top ? 'RIGHT' : 'LEFT';
    const chosen = side === 'LEFT' ? leftCard : rightCard;
    const flip = chosen.bottom > chosen.top;
    const val = flip ? chosen.bottom : chosen.top;

    // Insert next to a matching or adjacent card in hand if possible
    let insertIdx = 0;
    for (let k = 0; k < bot.hand.length; k++) {
      if (Math.abs(bot.hand[k].top - val) <= 1) {
        insertIdx = k;
        break;
      }
    }
    return scoutTableCard(state, seat, { side, flip, insertIdx, useScoutAndShow: false });
  }

  return false;
}
