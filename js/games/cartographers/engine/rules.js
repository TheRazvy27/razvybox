import { createRNG } from '../../../core/rng.js';
import {
  CRT_AMBUSH_CARDS,
  CRT_DECREES,
  CRT_EXPLORE_BASE,
  CRT_SEASONS,
  SIDE_A_MOUNTAINS,
  SIDE_A_RUINS,
} from '../data/cards.js';

export const CRT_PHASES = {
  DRAW_PLACE: 'DRAW_PLACE',
  GAME_OVER: 'GAME_OVER',
};

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

export function createEmptyKingdomGrid() {
  const grid = Array.from({ length: 11 }, () =>
    Array.from({ length: 11 }, () => ({ terrain: 'EMPTY', isRuins: false }))
  );
  for (const [r, c] of SIDE_A_MOUNTAINS) {
    grid[r][c].terrain = 'MOUNTAIN';
  }
  for (const [r, c] of SIDE_A_RUINS) {
    grid[r][c].isRuins = true;
  }
  return grid;
}

export function transformShape(cells, rot = 0, flipX = false) {
  let pts = cells.map(([r, c]) => [r, flipX ? -c : c]);
  const steps = ((rot % 4) + 4) % 4;
  for (let s = 0; s < steps; s++) {
    pts = pts.map(([r, c]) => [c, -r]);
  }
  const minR = Math.min(...pts.map(([r]) => r));
  const minC = Math.min(...pts.map(([, c]) => c));
  return pts.map(([r, c]) => [r - minR, c - minC]);
}

export function canPlaceShape(grid, shapeCells, baseR, baseC, requireRuins = false) {
  let coversRuins = false;
  for (const [dr, dc] of shapeCells) {
    const r = baseR + dr;
    const c = baseC + dc;
    if (r < 0 || r >= 11 || c < 0 || c >= 11) return false;
    if (grid[r][c].terrain !== 'EMPTY') return false;
    if (grid[r][c].isRuins) coversRuins = true;
  }
  if (requireRuins && !coversRuins) return false;
  return true;
}

export function hasAnyRuinsPlacement(grid, shapes) {
  for (const baseShape of shapes) {
    for (const flipX of [false, true]) {
      for (let rot = 0; rot < 4; rot++) {
        const s = transformShape(baseShape, rot, flipX);
        for (let r = 0; r < 11; r++) {
          for (let c = 0; c < 11; c++) {
            if (canPlaceShape(grid, s, r, c, true)) return true;
          }
        }
      }
    }
  }
  return false;
}

export function hasAnyPlacement(grid, shapes) {
  for (const baseShape of shapes) {
    for (const flipX of [false, true]) {
      for (let rot = 0; rot < 4; rot++) {
        const s = transformShape(baseShape, rot, flipX);
        for (let r = 0; r < 11; r++) {
          for (let c = 0; c < 11; c++) {
            if (canPlaceShape(grid, s, r, c, false)) return true;
          }
        }
      }
    }
  }
  return false;
}

function getClusters(grid, targetTerrain) {
  const seen = Array.from({ length: 11 }, () => Array(11).fill(false));
  const clusters = [];
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      if (seen[r][c] || grid[r][c].terrain !== targetTerrain) continue;
      const queue = [[r, c]];
      seen[r][c] = true;
      const cells = [];
      while (queue.length > 0) {
        const [cr, cc] = queue.shift();
        cells.push([cr, cc]);
        for (const [dr, dc] of DIRS) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (nr >= 0 && nr < 11 && nc >= 0 && nc < 11 && !seen[nr][nc] && grid[nr][nc].terrain === targetTerrain) {
            seen[nr][nc] = true;
            queue.push([nr, nc]);
          }
        }
      }
      clusters.push(cells);
    }
  }
  return clusters;
}

function isSurrounded(grid, r, c) {
  return DIRS.every(([dr, dc]) => {
    const nr = r + dr;
    const nc = c + dc;
    if (nr < 0 || nr >= 11 || nc < 0 || nc >= 11) return true;
    return grid[nr][nc].terrain !== 'EMPTY';
  });
}

function isAdjacentTo(grid, r, c, terrain) {
  return DIRS.some(([dr, dc]) => {
    const nr = r + dr;
    const nc = c + dc;
    return nr >= 0 && nr < 11 && nc >= 0 && nc < 11 && grid[nr][nc].terrain === terrain;
  });
}

export function evaluateDecree(grid, decreeId) {
  let pts = 0;
  switch (decreeId) {
    case 'SENTINEL_WOOD':
      for (let r = 0; r < 11; r++) {
        for (let c = 0; c < 11; c++) {
          if ((r === 0 || r === 10 || c === 0 || c === 10) && grid[r][c].terrain === 'FOREST') pts++;
        }
      }
      return pts;

    case 'GREENBOUGH':
      for (let r = 0; r < 11; r++) {
        if (grid[r].some((cell) => cell.terrain === 'FOREST')) pts++;
      }
      for (let c = 0; c < 11; c++) {
        if (grid.some((row) => row[c].terrain === 'FOREST')) pts++;
      }
      return pts;

    case 'TREETOWER':
      for (let r = 0; r < 11; r++) {
        for (let c = 0; c < 11; c++) {
          if (grid[r][c].terrain === 'FOREST' && isSurrounded(grid, r, c)) pts++;
        }
      }
      return pts;

    case 'STONESIDE_FOREST': {
      const clusters = getClusters(grid, 'FOREST');
      const connectedMountains = new Set();
      for (const cl of clusters) {
        const touched = new Set();
        for (const [r, c] of cl) {
          for (const [dr, dc] of DIRS) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < 11 && nc >= 0 && nc < 11 && grid[nr][nc].terrain === 'MOUNTAIN') {
              touched.add(`${nr},${nc}`);
            }
          }
        }
        if (touched.size >= 2) {
          for (const m of touched) connectedMountains.add(m);
        }
      }
      return connectedMountains.size * 3;
    }

    case 'CANAL_LAKE':
      for (let r = 0; r < 11; r++) {
        for (let c = 0; c < 11; c++) {
          if (grid[r][c].terrain === 'WATER' && isAdjacentTo(grid, r, c, 'FARM')) pts++;
          if (grid[r][c].terrain === 'FARM' && isAdjacentTo(grid, r, c, 'WATER')) pts++;
        }
      }
      return pts;

    case 'MAGES_VALLEY':
      for (let r = 0; r < 11; r++) {
        for (let c = 0; c < 11; c++) {
          if (grid[r][c].terrain === 'WATER' && isAdjacentTo(grid, r, c, 'MOUNTAIN')) pts += 2;
          if (grid[r][c].terrain === 'FARM' && isAdjacentTo(grid, r, c, 'MOUNTAIN')) pts += 1;
        }
      }
      return pts;

    case 'THE_CAULDRONS':
      for (let r = 0; r < 11; r++) {
        for (let c = 0; c < 11; c++) {
          if (grid[r][c].terrain === 'EMPTY' && isSurrounded(grid, r, c)) pts++;
        }
      }
      return pts;

    case 'GOLDEN_GRANARY':
      for (let r = 0; r < 11; r++) {
        for (let c = 0; c < 11; c++) {
          if (grid[r][c].terrain === 'FARM' && grid[r][c].isRuins) pts += 3;
          if (grid[r][c].terrain === 'WATER') {
            const adjRuins = DIRS.some(([dr, dc]) => {
              const nr = r + dr;
              const nc = c + dc;
              return nr >= 0 && nr < 11 && nc >= 0 && nc < 11 && grid[nr][nc].isRuins;
            });
            if (adjRuins) pts++;
          }
        }
      }
      return pts;

    case 'SHIELDGATE': {
      const sizes = getClusters(grid, 'VILLAGE').map((cl) => cl.length).sort((a, b) => b - a);
      if (sizes.length === 0) return 0;
      return (sizes.length >= 2 ? sizes[1] : sizes[0]) * 2;
    }

    case 'WILDHOLDS':
      return getClusters(grid, 'VILLAGE').filter((cl) => cl.length >= 6).length * 8;

    case 'GREAT_CITY': {
      const clusters = getClusters(grid, 'VILLAGE');
      let best = 0;
      for (const cl of clusters) {
        const touchesMountain = cl.some(([r, c]) => isAdjacentTo(grid, r, c, 'MOUNTAIN'));
        if (!touchesMountain && cl.length > best) best = cl.length;
      }
      return best;
    }

    case 'BORDERLANDS':
      for (let r = 0; r < 11; r++) {
        if (grid[r].every((cell) => cell.terrain !== 'EMPTY')) pts += 6;
      }
      for (let c = 0; c < 11; c++) {
        if (grid.every((row) => row[c].terrain !== 'EMPTY')) pts += 6;
      }
      return pts;

    default:
      return 0;
  }
}

export function countMonsterPenalty(grid) {
  let pen = 0;
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      if (grid[r][c].terrain === 'EMPTY' && isAdjacentTo(grid, r, c, 'MONSTER')) {
        pen++;
      }
    }
  }
  return pen;
}

export function createCartographersState({ players, seed = null }) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const clamped = players.slice(0, 10);

  const decPool = CRT_DECREES.map((d) => ({ ...d }));
  rng.shuffle(decPool);
  const decrees = {
    A: decPool[0],
    B: decPool[1],
    C: decPool[2],
    D: decPool[3],
  };

  const ambushPool = CRT_AMBUSH_CARDS.map((a) => ({ ...a }));
  rng.shuffle(ambushPool);

  const state = {
    gameId: 'cartographers',
    seed: actualSeed,
    rngState: rng.getState(),
    seasonIndex: 0,
    seasonTime: 0,
    decrees,
    ambushPool,
    exploreDeck: [],
    currentCard: null,
    ruinsPending: false,
    placedSeats: {},
    phase: CRT_PHASES.DRAW_PLACE,
    lastActionText: '',
    winners: [],
    log: [],
    players: clamped.map((p, idx) => ({
      id: idx,
      name: p.name || `Cartographer ${idx + 1}`,
      color: p.color || '#a78bfa',
      colorName: p.colorName || 'Pink',
      isBot: !!p.isBot,
      grid: createEmptyKingdomGrid(),
      coins: 0,
      awardedMountains: [],
      seasonScores: [],
      score: 0,
    })),
  };

  startSeason(state);
  return state;
}

function addLog(state, text) {
  state.log.push(text);
  state.lastActionText = text;
  if (state.log.length > 80) state.log.shift();
}

function startSeason(state) {
  const rng = createRNG(state.rngState);
  const deck = CRT_EXPLORE_BASE.map((c) => ({ ...c }));
  if (state.ambushPool.length > 0) {
    deck.push(state.ambushPool.pop());
  }
  rng.shuffle(deck);
  state.rngState = rng.getState();

  state.exploreDeck = deck;
  state.seasonTime = 0;
  state.ruinsPending = false;
  state.placedSeats = {};
  const season = CRT_SEASONS[state.seasonIndex];
  addLog(state, `${season.name} begins (Threshold: ${season.threshold} Time, Decrees: ${season.decrees.join(' & ')}).`);
  drawNextExploreCard(state);
}

function drawNextExploreCard(state) {
  state.ruinsPending = false;
  state.placedSeats = {};

  while (state.exploreDeck.length > 0) {
    const card = state.exploreDeck.pop();
    if (card.kind === 'RUINS') {
      state.ruinsPending = true;
      addLog(state, `Flipped ${card.name} — next terrain MUST cover a Ruins space!`);
      continue;
    }
    state.currentCard = card;
    state.seasonTime += card.time || 0;
    addLog(state, `Explore Card: ${card.name} (Time +${card.time || 0} → ${state.seasonTime}/${CRT_SEASONS[state.seasonIndex].threshold}).`);
    return;
  }

  // If deck exhausted, score season
  scoreCurrentSeason(state);
}

export function getNeighborTargetSeat(state, actorSeat) {
  const n = state.players.length;
  if (n <= 1) return actorSeat;
  const dir = state.seasonIndex % 2 === 0 ? 1 : -1;
  return (actorSeat + dir + n) % n;
}

export function getCartographersAllowedActors(state) {
  if (!state || state.phase !== CRT_PHASES.DRAW_PLACE) return [];
  return state.players
    .filter((p) => !state.placedSeats[p.id])
    .map((p) => p.id);
}

export function placeCartographersShape(state, seatIndex, { shapeIdx = 0, rot = 0, flipX = false, row = 0, col = 0, terrain = null, pass = false }) {
  if (state.phase !== CRT_PHASES.DRAW_PLACE || state.placedSeats[seatIndex]) return false;
  const card = state.currentCard;
  if (!card) return false;

  if (card.kind === 'AMBUSH') {
    const targetSeat = getNeighborTargetSeat(state, seatIndex);
    const targetGrid = state.players[targetSeat].grid;
    if (pass) {
      if (hasAnyPlacement(targetGrid, card.shapes)) return false;
      state.placedSeats[seatIndex] = true;
    } else {
      const baseShape = card.shapes[shapeIdx] || card.shapes[0];
      const transformed = transformShape(baseShape, rot, flipX);
      if (!canPlaceShape(targetGrid, transformed, row, col, false)) return false;
      for (const [dr, dc] of transformed) {
        targetGrid[row + dr][col + dc].terrain = 'MONSTER';
      }
      state.placedSeats[seatIndex] = true;
    }
  } else {
    const p = state.players[seatIndex];
    const chosenTerrain = card.terrains.includes(terrain) ? terrain : card.terrains[0];
    const mustRuins = state.ruinsPending && hasAnyRuinsPlacement(p.grid, card.shapes);

    if (pass) {
      // Allow 1x1 wild fallback if standard shapes cannot fit
      if (hasAnyPlacement(p.grid, card.shapes)) return false;
      if (!canPlaceShape(p.grid, [[0, 0]], row, col, false)) return false;
      p.grid[row][col].terrain = chosenTerrain;
      state.placedSeats[seatIndex] = true;
    } else {
      const baseShape = card.shapes[shapeIdx] || card.shapes[0];
      const transformed = transformShape(baseShape, rot, flipX);
      if (!canPlaceShape(p.grid, transformed, row, col, mustRuins)) return false;
      for (const [dr, dc] of transformed) {
        p.grid[row + dr][col + dc].terrain = chosenTerrain;
      }
      state.placedSeats[seatIndex] = true;
    }

    // Check Mountain coins (all 4 orthogonal spaces filled)
    for (let mIdx = 0; mIdx < SIDE_A_MOUNTAINS.length; mIdx++) {
      if (p.awardedMountains.includes(mIdx)) continue;
      const [mr, mc] = SIDE_A_MOUNTAINS[mIdx];
      if (isSurrounded(p.grid, mr, mc)) {
        p.awardedMountains.push(mIdx);
        p.coins += 1;
      }
    }
  }

  if (getCartographersAllowedActors(state).length === 0) {
    const season = CRT_SEASONS[state.seasonIndex];
    if (state.seasonTime >= season.threshold) {
      scoreCurrentSeason(state);
    } else {
      drawNextExploreCard(state);
    }
  }
  return true;
}

function scoreCurrentSeason(state) {
  const season = CRT_SEASONS[state.seasonIndex];
  const [d1Key, d2Key] = season.decrees;
  const d1 = state.decrees[d1Key].id;
  const d2 = state.decrees[d2Key].id;

  for (const p of state.players) {
    const s1 = evaluateDecree(p.grid, d1);
    const s2 = evaluateDecree(p.grid, d2);
    const monPen = countMonsterPenalty(p.grid);
    const totalSeason = s1 + s2 + p.coins - monPen;
    p.score += totalSeason;
    p.seasonScores.push({
      season: season.name,
      s1,
      s2,
      coins: p.coins,
      monPen,
      totalSeason,
    });
  }
  addLog(state, `${season.name} scored (${d1Key}+${d2Key} + Coins - Monsters)!`);

  if (state.seasonIndex >= CRT_SEASONS.length - 1) {
    const best = Math.max(...state.players.map((p) => p.score));
    state.winners = state.players.filter((p) => p.score === best).map((p) => p.id);
    state.phase = CRT_PHASES.GAME_OVER;
    addLog(state, `GAME OVER! Winner: ${state.winners.map((id) => state.players[id].name).join(' & ')} (${best} pts)!`);
    return;
  }

  state.seasonIndex += 1;
  startSeason(state);
}

export function sanitizeCartographersStateForNetwork(state) {
  const publicState = {
    ...state,
    exploreDeck: undefined,
    ambushPool: undefined,
    remainingDeck: state.exploreDeck.length,
  };
  return { publicState, privateBySeat: {} };
}

export function hydrateCartographersClientState(publicState) {
  return {
    ...publicState,
    exploreDeck: Array.from({ length: publicState.remainingDeck || 0 }, () => ({ hidden: true })),
    ambushPool: [],
  };
}
