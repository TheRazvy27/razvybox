/**
 * Love Letter Card Manifests (Classic 16-Card & Expanded 21-Card Editions)
 * SDD-09 §1.1 (REQ-LL-001, REQ-LL-002)
 */

export const LL_TARGET_TOKENS = {
  2: 6,
  3: 5,
  4: 4,
  5: 3,
  6: 3,
};

export const LL_CARD_TYPES = {
  SPY: 'SPY',
  GUARD: 'GUARD',
  PRIEST: 'PRIEST',
  BARON: 'BARON',
  HANDMAID: 'HANDMAID',
  PRINCE: 'PRINCE',
  CHANCELLOR: 'CHANCELLOR',
  KING: 'KING',
  COUNTESS: 'COUNTESS',
  PRINCESS: 'PRINCESS',
};

export const LL_CARD_META = {
  SPY: {
    type: 'SPY',
    name: 'Spy',
    color: '#2dd4bf',
    accent: '#0f766e',
    desc: 'If only you (still in round) played/discarded Spy, gain +1 Favor at round end.',
    needsTarget: false,
  },
  GUARD: {
    type: 'GUARD',
    name: 'Guard',
    color: '#ef4444',
    accent: '#991b1b',
    desc: 'Name a non-Guard card; if target holds it, they are eliminated.',
    needsTarget: true,
    allowSelf: false,
    needsGuess: true,
  },
  PRIEST: {
    type: 'PRIEST',
    name: 'Priest',
    color: '#38bdf8',
    accent: '#0369a1',
    desc: 'Privately view target opponent’s hand card.',
    needsTarget: true,
    allowSelf: false,
  },
  BARON: {
    type: 'BARON',
    name: 'Baron',
    color: '#4ade80',
    accent: '#15803d',
    desc: 'Compare hands privately; lower value is eliminated.',
    needsTarget: true,
    allowSelf: false,
  },
  HANDMAID: {
    type: 'HANDMAID',
    name: 'Handmaid',
    color: '#facc15',
    accent: '#a16207',
    desc: 'Protected from all effects until the start of your next turn.',
    needsTarget: false,
  },
  PRINCE: {
    type: 'PRINCE',
    name: 'Prince',
    color: '#a855f7',
    accent: '#6b21a8',
    desc: 'Any player (even you) discards their hand & draws a replacement.',
    needsTarget: true,
    allowSelf: true,
  },
  CHANCELLOR: {
    type: 'CHANCELLOR',
    name: 'Chancellor',
    color: '#cbd5e1',
    accent: '#475569',
    desc: 'Draw up to 2 cards, keep 1, place the rest on the bottom of the deck.',
    needsTarget: false,
  },
  KING: {
    type: 'KING',
    name: 'King',
    color: '#f59e0b',
    accent: '#b45309',
    desc: 'Trade hands with target opponent.',
    needsTarget: true,
    allowSelf: false,
  },
  COUNTESS: {
    type: 'COUNTESS',
    name: 'Countess',
    color: '#e879f9',
    accent: '#a21caf',
    desc: 'Must be played if holding King or Prince.',
    needsTarget: false,
  },
  PRINCESS: {
    type: 'PRINCESS',
    name: 'Princess',
    color: '#fdf2f8',
    accent: '#f472b6',
    desc: 'If played or discarded for any reason, you are eliminated.',
    needsTarget: false,
  },
};

export function getLoveLetterManifest(expanded = true) {
  if (!expanded) {
    // Classic 16-card edition (values 1..8)
    return [
      { type: 'GUARD', value: 1, count: 5 },
      { type: 'PRIEST', value: 2, count: 2 },
      { type: 'BARON', value: 3, count: 2 },
      { type: 'HANDMAID', value: 4, count: 2 },
      { type: 'PRINCE', value: 5, count: 2 },
      { type: 'KING', value: 6, count: 1 },
      { type: 'COUNTESS', value: 7, count: 1 },
      { type: 'PRINCESS', value: 8, count: 1 },
    ];
  }
  // Expanded 21-card edition (values 0..9)
  return [
    { type: 'SPY', value: 0, count: 2 },
    { type: 'GUARD', value: 1, count: 6 },
    { type: 'PRIEST', value: 2, count: 2 },
    { type: 'BARON', value: 3, count: 2 },
    { type: 'HANDMAID', value: 4, count: 2 },
    { type: 'PRINCE', value: 5, count: 2 },
    { type: 'CHANCELLOR', value: 6, count: 2 },
    { type: 'KING', value: 7, count: 1 },
    { type: 'COUNTESS', value: 8, count: 1 },
    { type: 'PRINCESS', value: 9, count: 1 },
  ];
}

export function createLoveLetterDeck(expanded = true, rng = null) {
  const manifest = getLoveLetterManifest(expanded);
  const deck = [];
  let seq = 0;
  for (const entry of manifest) {
    const meta = LL_CARD_META[entry.type];
    for (let i = 0; i < entry.count; i++) {
      deck.push({
        uid: `LL-${entry.type}-${seq++}`,
        type: entry.type,
        value: entry.value,
        name: meta.name,
      });
    }
  }
  if (rng) {
    rng.shuffle(deck);
  }
  return deck;
}
