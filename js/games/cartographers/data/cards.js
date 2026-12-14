/**
 * Cartographers: 12 Scoring Decrees, Explore Cards, Ambush Cards & Map Setup
 * SDD-14 §2.1 (REQ-CRT-001..003)
 */

export const CRT_TERRAINS = ['FOREST', 'VILLAGE', 'FARM', 'WATER'];

export const CRT_TERRAIN_META = {
  EMPTY: { name: 'Empty', hex: '#1e293b', ch: '.' },
  RUINS: { name: 'Ruins', hex: '#cbd5e1', ch: 'Ω' },
  MOUNTAIN: { name: 'Mountain', hex: '#94a3b8', ch: '▲' },
  FOREST: { name: 'Forest', hex: '#4ade80', ch: '♣' },
  VILLAGE: { name: 'Village', hex: '#fb923c', ch: 'H' },
  FARM: { name: 'Farm', hex: '#facc15', ch: 'w' },
  WATER: { name: 'Water', hex: '#38bdf8', ch: '~' },
  MONSTER: { name: 'Monster', hex: '#ff4d6d', ch: 'X' },
};

// Side A 11x11 coordinates [row, col]
export const SIDE_A_MOUNTAINS = [
  [1, 3],
  [2, 8],
  [5, 5],
  [8, 2],
  [9, 7],
];

export const SIDE_A_RUINS = [
  [1, 5],
  [2, 1],
  [2, 9],
  [8, 1],
  [8, 9],
  [9, 5],
];

export const CRT_SEASONS = [
  { name: 'Spring', threshold: 8, decrees: ['A', 'B'] },
  { name: 'Summer', threshold: 8, decrees: ['B', 'C'] },
  { name: 'Autumn', threshold: 7, decrees: ['C', 'D'] },
  { name: 'Winter', threshold: 6, decrees: ['D', 'A'] },
];

export const CRT_EXPLORE_BASE = [
  { id: 'E1', kind: 'TERRAIN', name: 'Great River', time: 1, terrains: ['WATER'], shapes: [[[0,0],[1,0],[2,0]], [[0,0],[1,0],[1,1],[2,1],[2,2]]] },
  { id: 'E2', kind: 'TERRAIN', name: 'Farmland', time: 1, terrains: ['FARM'], shapes: [[[0,0],[1,0]], [[0,0],[1,0],[1,1],[1,-1],[2,0]]] },
  { id: 'E3', kind: 'TERRAIN', name: 'Hamlet', time: 1, terrains: ['VILLAGE'], shapes: [[[0,0],[0,1],[1,0]], [[0,0],[0,1],[0,2],[1,0],[1,1]]] },
  { id: 'E4', kind: 'TERRAIN', name: 'Forgotten Forest', time: 1, terrains: ['FOREST'], shapes: [[[0,0],[1,1]], [[0,0],[0,1],[1,1],[1,2]]] },
  { id: 'E5', kind: 'TERRAIN', name: 'Hinterland Stream', time: 2, terrains: ['FARM', 'WATER'], shapes: [[[0,0],[0,1],[0,2],[1,0],[2,0]]] },
  { id: 'E6', kind: 'TERRAIN', name: 'Homestead', time: 2, terrains: ['VILLAGE', 'FARM'], shapes: [[[0,0],[1,0],[1,1],[2,0]]] },
  { id: 'E7', kind: 'TERRAIN', name: 'Orchard', time: 2, terrains: ['FOREST', 'FARM'], shapes: [[[0,0],[0,1],[0,2],[1,2]]] },
  { id: 'E8', kind: 'TERRAIN', name: 'Treetop Village', time: 2, terrains: ['FOREST', 'VILLAGE'], shapes: [[[0,0],[0,1],[1,1],[1,2]]] },
  { id: 'E9', kind: 'TERRAIN', name: 'Marshlands', time: 2, terrains: ['FOREST', 'WATER'], shapes: [[[0,0],[1,0],[1,1],[1,2],[2,0]]] },
  { id: 'E10', kind: 'TERRAIN', name: 'Fishing Village', time: 2, terrains: ['VILLAGE', 'WATER'], shapes: [[[0,0],[0,1],[0,2],[0,3]]] },
  { id: 'E11', kind: 'TERRAIN', name: 'Rift Lands', time: 0, terrains: ['FOREST', 'VILLAGE', 'FARM', 'WATER'], shapes: [[[0,0]]] },
  { id: 'R1', kind: 'RUINS', name: 'Temple Ruins', time: 0 },
  { id: 'R2', kind: 'RUINS', name: 'Outpost Ruins', time: 0 },
];

export const CRT_AMBUSH_CARDS = [
  { id: 'M1', kind: 'AMBUSH', name: 'Goblin Attack', time: 0, dir: 1, shapes: [[[0,0],[1,1],[2,2]]] },
  { id: 'M2', kind: 'AMBUSH', name: 'Bugbear Assault', time: 0, dir: 1, shapes: [[[0,0],[1,0],[0,2],[1,2]]] },
  { id: 'M3', kind: 'AMBUSH', name: 'Kobold Onslaught', time: 0, dir: -1, shapes: [[[0,0],[1,0],[1,1],[2,0]]] },
  { id: 'M4', kind: 'AMBUSH', name: 'Gnoll Raid', time: 0, dir: -1, shapes: [[[0,0],[0,1],[1,0],[2,0],[2,1]]] },
];

export const CRT_DECREES = [
  { id: 'SENTINEL_WOOD', name: 'Sentinel Wood', desc: '1 pt per Forest on the perimeter edge.' },
  { id: 'GREENBOUGH', name: 'Greenbough', desc: '1 pt per row and column containing >= 1 Forest.' },
  { id: 'TREETOWER', name: 'Treetower', desc: '1 pt per Forest surrounded on all 4 sides.' },
  { id: 'STONESIDE_FOREST', name: 'Stoneside Forest', desc: '3 pts per Mountain connected to another Mountain via Forests.' },
  { id: 'CANAL_LAKE', name: 'Canal Lake', desc: '1 pt per Water adj. to Farm + 1 pt per Farm adj. to Water.' },
  { id: 'MAGES_VALLEY', name: 'Mages Valley', desc: '2 pts per Water adj. to Mountain + 1 pt per Farm adj. to Mountain.' },
  { id: 'THE_CAULDRONS', name: 'The Cauldrons', desc: '1 pt per empty square surrounded on all 4 sides.' },
  { id: 'GOLDEN_GRANARY', name: 'Golden Granary', desc: '1 pt per Water adj. to Ruins + 3 pts per Farm on Ruins.' },
  { id: 'SHIELDGATE', name: 'Shieldgate', desc: '2 pts per Village in the 2nd largest Village cluster.' },
  { id: 'WILDHOLDS', name: 'Wildholds', desc: '8 pts per Village cluster of size 6+.' },
  { id: 'GREAT_CITY', name: 'Great City', desc: '1 pt per Village in largest Village cluster not touching a Mountain.' },
  { id: 'BORDERLANDS', name: 'Borderlands', desc: '6 pts per completely filled row or column.' },
];
