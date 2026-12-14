/**
 * Official Splendor 90 Development Cards (40 T1 + 30 T2 + 20 T3) & 10 Nobles
 * SDD-14 §1.1 (REQ-SPL-001..002)
 */

export const SPL_GEMS = ['DIAMOND', 'SAPPHIRE', 'EMERALD', 'RUBY', 'ONYX'];

export const SPL_GEM_META = {
  DIAMOND: { name: 'Diamond', short: 'D', hex: '#f8fafc' },
  SAPPHIRE: { name: 'Sapphire', short: 'S', hex: '#38bdf8' },
  EMERALD: { name: 'Emerald', short: 'E', hex: '#4ade80' },
  RUBY: { name: 'Ruby', short: 'R', hex: '#ff4d6d' },
  ONYX: { name: 'Onyx', short: 'O', hex: '#a78bfa' },
  GOLD: { name: 'Gold', short: 'G', hex: '#facc15' },
};

// [bonus, points, { DIAMOND, SAPPHIRE, EMERALD, RUBY, ONYX }]
const c = (bonus, points, cost) => ({ bonus, points, cost });

export const SPLENDOR_TIER_1 = [
  // 8 DIAMOND
  c('DIAMOND', 0, { SAPPHIRE: 1, EMERALD: 1, RUBY: 1, ONYX: 1 }),
  c('DIAMOND', 0, { SAPPHIRE: 1, EMERALD: 2, RUBY: 1, ONYX: 1 }),
  c('DIAMOND', 0, { SAPPHIRE: 2, EMERALD: 2, ONYX: 1 }),
  c('DIAMOND', 0, { DIAMOND: 3, SAPPHIRE: 1, ONYX: 1 }),
  c('DIAMOND', 0, { RUBY: 2, ONYX: 1 }),
  c('DIAMOND', 0, { SAPPHIRE: 2, ONYX: 2 }),
  c('DIAMOND', 0, { SAPPHIRE: 3 }),
  c('DIAMOND', 1, { EMERALD: 4 }),
  // 8 SAPPHIRE
  c('SAPPHIRE', 0, { DIAMOND: 1, EMERALD: 1, RUBY: 1, ONYX: 1 }),
  c('SAPPHIRE', 0, { DIAMOND: 1, EMERALD: 1, RUBY: 2, ONYX: 1 }),
  c('SAPPHIRE', 0, { DIAMOND: 1, EMERALD: 2, RUBY: 2 }),
  c('SAPPHIRE', 0, { SAPPHIRE: 1, EMERALD: 3, RUBY: 1 }),
  c('SAPPHIRE', 0, { DIAMOND: 1, ONYX: 2 }),
  c('SAPPHIRE', 0, { EMERALD: 2, ONYX: 2 }),
  c('SAPPHIRE', 0, { ONYX: 3 }),
  c('SAPPHIRE', 1, { RUBY: 4 }),
  // 8 EMERALD
  c('EMERALD', 0, { DIAMOND: 1, SAPPHIRE: 1, RUBY: 1, ONYX: 1 }),
  c('EMERALD', 0, { DIAMOND: 1, SAPPHIRE: 1, RUBY: 1, ONYX: 2 }),
  c('EMERALD', 0, { SAPPHIRE: 1, RUBY: 2, ONYX: 2 }),
  c('EMERALD', 0, { DIAMOND: 1, SAPPHIRE: 3, EMERALD: 1 }),
  c('EMERALD', 0, { DIAMOND: 2, SAPPHIRE: 1 }),
  c('EMERALD', 0, { SAPPHIRE: 2, RUBY: 2 }),
  c('EMERALD', 0, { RUBY: 3 }),
  c('EMERALD', 1, { ONYX: 4 }),
  // 8 RUBY
  c('RUBY', 0, { DIAMOND: 1, SAPPHIRE: 1, EMERALD: 1, ONYX: 1 }),
  c('RUBY', 0, { DIAMOND: 2, SAPPHIRE: 1, EMERALD: 1, ONYX: 1 }),
  c('RUBY', 0, { DIAMOND: 2, EMERALD: 1, ONYX: 2 }),
  c('RUBY', 0, { DIAMOND: 1, RUBY: 1, ONYX: 3 }),
  c('RUBY', 0, { SAPPHIRE: 2, EMERALD: 1 }),
  c('RUBY', 0, { DIAMOND: 2, RUBY: 2 }),
  c('RUBY', 0, { DIAMOND: 3 }),
  c('RUBY', 1, { DIAMOND: 4 }),
  // 8 ONYX
  c('ONYX', 0, { DIAMOND: 1, SAPPHIRE: 1, EMERALD: 1, RUBY: 1 }),
  c('ONYX', 0, { DIAMOND: 1, SAPPHIRE: 2, EMERALD: 1, RUBY: 1 }),
  c('ONYX', 0, { DIAMOND: 2, SAPPHIRE: 2, RUBY: 1 }),
  c('ONYX', 0, { EMERALD: 1, RUBY: 3, ONYX: 1 }),
  c('ONYX', 0, { EMERALD: 2, RUBY: 1 }),
  c('ONYX', 0, { DIAMOND: 2, EMERALD: 2 }),
  c('ONYX', 0, { EMERALD: 3 }),
  c('ONYX', 1, { SAPPHIRE: 4 }),
];

export const SPLENDOR_TIER_2 = [
  // 6 DIAMOND
  c('DIAMOND', 1, { EMERALD: 3, RUBY: 2, ONYX: 2 }),
  c('DIAMOND', 1, { DIAMOND: 2, SAPPHIRE: 3, RUBY: 3 }),
  c('DIAMOND', 2, { EMERALD: 1, RUBY: 4, ONYX: 2 }),
  c('DIAMOND', 2, { RUBY: 5, ONYX: 3 }),
  c('DIAMOND', 2, { RUBY: 5 }),
  c('DIAMOND', 3, { DIAMOND: 6 }),
  // 6 SAPPHIRE
  c('SAPPHIRE', 1, { SAPPHIRE: 2, EMERALD: 2, RUBY: 3 }),
  c('SAPPHIRE', 1, { SAPPHIRE: 2, EMERALD: 3, ONYX: 3 }),
  c('SAPPHIRE', 2, { DIAMOND: 5, SAPPHIRE: 3 }),
  c('SAPPHIRE', 2, { DIAMOND: 2, RUBY: 1, ONYX: 4 }),
  c('SAPPHIRE', 2, { SAPPHIRE: 5 }),
  c('SAPPHIRE', 3, { SAPPHIRE: 6 }),
  // 6 EMERALD
  c('EMERALD', 1, { DIAMOND: 2, SAPPHIRE: 3, ONYX: 2 }),
  c('EMERALD', 1, { DIAMOND: 3, EMERALD: 2, RUBY: 3 }),
  c('EMERALD', 2, { SAPPHIRE: 5, EMERALD: 3 }),
  c('EMERALD', 2, { DIAMOND: 4, SAPPHIRE: 2, ONYX: 1 }),
  c('EMERALD', 2, { EMERALD: 5 }),
  c('EMERALD', 3, { EMERALD: 6 }),
  // 6 RUBY
  c('RUBY', 1, { DIAMOND: 2, RUBY: 2, ONYX: 3 }),
  c('RUBY', 1, { SAPPHIRE: 3, RUBY: 2, ONYX: 3 }),
  c('RUBY', 2, { DIAMOND: 1, SAPPHIRE: 4, EMERALD: 2 }),
  c('RUBY', 2, { DIAMOND: 3, ONYX: 5 }),
  c('RUBY', 2, { ONYX: 5 }),
  c('RUBY', 3, { RUBY: 6 }),
  // 6 ONYX
  c('ONYX', 1, { DIAMOND: 3, SAPPHIRE: 2, EMERALD: 2 }),
  c('ONYX', 1, { DIAMOND: 3, EMERALD: 3, ONYX: 2 }),
  c('ONYX', 2, { SAPPHIRE: 1, EMERALD: 4, RUBY: 2 }),
  c('ONYX', 2, { EMERALD: 5, RUBY: 3 }),
  c('ONYX', 2, { DIAMOND: 5 }),
  c('ONYX', 3, { ONYX: 6 }),
];

export const SPLENDOR_TIER_3 = [
  // 4 DIAMOND
  c('DIAMOND', 3, { SAPPHIRE: 3, EMERALD: 3, RUBY: 5, ONYX: 3 }),
  c('DIAMOND', 4, { ONYX: 7 }),
  c('DIAMOND', 4, { DIAMOND: 3, RUBY: 3, ONYX: 6 }),
  c('DIAMOND', 5, { DIAMOND: 3, ONYX: 7 }),
  // 4 SAPPHIRE
  c('SAPPHIRE', 3, { DIAMOND: 3, EMERALD: 3, RUBY: 3, ONYX: 5 }),
  c('SAPPHIRE', 4, { DIAMOND: 7 }),
  c('SAPPHIRE', 4, { DIAMOND: 6, SAPPHIRE: 3, ONYX: 3 }),
  c('SAPPHIRE', 5, { DIAMOND: 7, SAPPHIRE: 3 }),
  // 4 EMERALD
  c('EMERALD', 3, { DIAMOND: 5, SAPPHIRE: 3, RUBY: 3, ONYX: 3 }),
  c('EMERALD', 4, { SAPPHIRE: 7 }),
  c('EMERALD', 4, { DIAMOND: 3, SAPPHIRE: 6, EMERALD: 3 }),
  c('EMERALD', 5, { SAPPHIRE: 7, EMERALD: 3 }),
  // 4 RUBY
  c('RUBY', 3, { DIAMOND: 3, SAPPHIRE: 5, EMERALD: 3, ONYX: 3 }),
  c('RUBY', 4, { EMERALD: 7 }),
  c('RUBY', 4, { SAPPHIRE: 3, EMERALD: 6, RUBY: 3 }),
  c('RUBY', 5, { EMERALD: 7, RUBY: 3 }),
  // 4 ONYX
  c('ONYX', 3, { DIAMOND: 3, SAPPHIRE: 3, EMERALD: 5, RUBY: 3 }),
  c('ONYX', 4, { RUBY: 7 }),
  c('ONYX', 4, { EMERALD: 3, RUBY: 6, ONYX: 3 }),
  c('ONYX', 5, { RUBY: 7, ONYX: 3 }),
];

export const SPLENDOR_NOBLES = [
  { id: 'N1', name: 'Catherine de Medici', points: 3, req: { EMERALD: 3, SAPPHIRE: 3, RUBY: 3 } },
  { id: 'N2', name: 'Elisabeth of Austria', points: 3, req: { DIAMOND: 3, SAPPHIRE: 3, ONYX: 3 } },
  { id: 'N3', name: 'Isabella of Castile', points: 3, req: { DIAMOND: 4, ONYX: 4 } },
  { id: 'N4', name: 'Suleiman the Magnificent', points: 3, req: { SAPPHIRE: 4, EMERALD: 4 } },
  { id: 'N5', name: 'Henry VIII', points: 3, req: { RUBY: 4, ONYX: 4 } },
  { id: 'N6', name: 'Mary Stuart', points: 3, req: { EMERALD: 4, RUBY: 4 } },
  { id: 'N7', name: 'Charles V', points: 3, req: { DIAMOND: 3, RUBY: 3, ONYX: 3 } },
  { id: 'N8', name: 'Francis I', points: 3, req: { DIAMOND: 3, SAPPHIRE: 3, EMERALD: 3 } },
  { id: 'N9', name: 'Anne of Brittany', points: 3, req: { DIAMOND: 4, SAPPHIRE: 4 } },
  { id: 'N10', name: 'Niccolo Machiavelli', points: 3, req: { EMERALD: 3, RUBY: 3, ONYX: 3 } },
];

export function buildSplendorDecks(rng = null) {
  const mapDeck = (arr, tier) => {
    const out = arr.map((card, i) => ({
      uid: `SPL-T${tier}-${i}`,
      tier,
      bonus: card.bonus,
      points: card.points,
      cost: { ...card.cost },
    }));
    if (rng) rng.shuffle(out);
    return out;
  };
  return {
    1: mapDeck(SPLENDOR_TIER_1, 1),
    2: mapDeck(SPLENDOR_TIER_2, 2),
    3: mapDeck(SPLENDOR_TIER_3, 3),
  };
}
