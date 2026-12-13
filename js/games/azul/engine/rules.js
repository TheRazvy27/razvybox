import { createRNG } from '../../../core/rng.js';

export const AZUL_COLORS = ['BLUE', 'YELLOW', 'RED', 'BLACK', 'TEAL'];

export const AZUL_TILE_META = {
  BLUE: { name: 'Blue', hex: '#38bdf8', symbol: '*', label: 'Cobalt Starburst' },
  YELLOW: { name: 'Yellow', hex: '#facc15', symbol: '+', label: 'Amber Sunburst' },
  RED: { name: 'Red', hex: '#ff4d6d', symbol: '◆', label: 'Crimson Diamond' },
  BLACK: { name: 'Black', hex: '#a78bfa', darkHex: '#312e81', symbol: '#', label: 'Obsidian Lattice' },
  TEAL: { name: 'Teal', hex: '#2dd4bf', symbol: '✦', label: 'Turquoise Snowflake' },
  FIRST: { name: '1st', hex: '#f8fafc', symbol: '1', label: '1st Player Marker' },
};

export const FLOOR_PENALTIES = [-1, -1, -2, -2, -2, -3, -3];

export const AZ_PHASES = {
  DRAFT: 'DRAFT',
  GAME_OVER: 'GAME_OVER',
};

export function getWallColorAt(row, col) {
  return AZUL_COLORS[(col - row + 5) % 5];
}

export function getWallColForColor(row, color) {
  const idx = AZUL_COLORS.indexOf(color);
  if (idx === -1) return -1;
  return (idx + row) % 5;
}

export function getFactoryCountForPlayers(n) {
  if (n <= 2) return 5;
  if (n === 3) return 7;
  return 9;
}

function createFullBag(rng) {
  const bag = [];
  for (const c of AZUL_COLORS) {
    for (let i = 0; i < 20; i++) bag.push(c);
  }
  rng.shuffle(bag);
  return bag;
}

export function createAzulState({ players, seed = null }) {
  const actualSeed = seed ?? Math.floor(Math.random() * 1000000);
  const rng = createRNG(actualSeed);
  const clamped = players.slice(0, 4);
  const bag = createFullBag(rng);
  const factoryCount = getFactoryCountForPlayers(clamped.length);

  const state = {
    gameId: 'azul',
    seed: actualSeed,
    rngState: rng.getState(),
    round: 1,
    phase: AZ_PHASES.DRAFT,
    currentPlayerIndex: 0,
    nextRoundFirstSeat: 0,
    bag,
    lid: [],
    factories: Array.from({ length: factoryCount }, () => []),
    centerPool: [],
    centerHasFirstMarker: true,
    lastActionText: '',
    winners: [],
    log: [],
    players: clamped.map((p, idx) => ({
      id: idx,
      name: p.name || `Player ${idx + 1}`,
      color: p.color || '#38bdf8',
      colorName: p.colorName || 'Blue',
      isBot: !!p.isBot,
      score: 0,
      patternLines: Array.from({ length: 5 }, (_, r) => ({
        capacity: r + 1,
        color: null,
        count: 0,
      })),
      wall: Array.from({ length: 5 }, () => Array(5).fill(null)),
      floorLine: [], // array of color strings or 'FIRST'
      bonuses: null,
    })),
  };

  refillFactories(state);
  addLog(state, `Azul started (${state.players.length} players, ${factoryCount} factories). ${state.players[0].name} goes first.`);
  return state;
}

function addLog(state, text) {
  state.log.push(text);
  state.lastActionText = text;
  if (state.log.length > 80) state.log.shift();
}

export function refillFactories(state) {
  const rng = createRNG(state.rngState);
  for (let f = 0; f < state.factories.length; f++) {
    const fac = [];
    for (let i = 0; i < 4; i++) {
      if (state.bag.length === 0 && state.lid.length > 0) {
        state.bag = state.lid.splice(0, state.lid.length);
        rng.shuffle(state.bag);
      }
      if (state.bag.length > 0) {
        fac.push(state.bag.pop());
      }
    }
    state.factories[f] = fac;
  }
  state.rngState = rng.getState();
  state.centerPool = [];
  state.centerHasFirstMarker = true;
}

export function isPatternLineLegal(player, row, color) {
  if (row < 0 || row > 4) return false;
  const line = player.patternLines[row];
  if (!line || line.count >= line.capacity) return false;
  if (line.color !== null && line.color !== color) return false;
  const wallCol = getWallColForColor(row, color);
  if (player.wall[row][wallCol] !== null) return false;
  return true;
}

export function getLegalDraftDestinations(player, color) {
  const rows = [];
  for (let r = 0; r < 5; r++) {
    if (isPatternLineLegal(player, r, color)) rows.push(r);
  }
  rows.push(-1); // Floor line is always legal
  return rows;
}

function addToFloorLine(state, player, tileOrMarker) {
  if (player.floorLine.length < 7) {
    player.floorLine.push(tileOrMarker);
  } else if (tileOrMarker !== 'FIRST') {
    state.lid.push(tileOrMarker);
  }
}

export function draftAzulTiles(state, seatIndex, { sourceType, sourceIdx = 0, color, destRow }) {
  if (state.phase !== AZ_PHASES.DRAFT || state.currentPlayerIndex !== seatIndex) return false;
  if (!AZUL_COLORS.includes(color)) return false;
  const player = state.players[seatIndex];
  if (!player) return false;

  if (destRow !== -1 && !isPatternLineLegal(player, destRow, color)) {
    return false;
  }

  let takenCount = 0;
  let tookFirstMarker = false;

  if (sourceType === 'FACTORY') {
    const fac = state.factories[sourceIdx];
    if (!fac || fac.length === 0 || !fac.includes(color)) return false;
    const remaining = [];
    for (const t of fac) {
      if (t === color) takenCount++;
      else remaining.push(t);
    }
    state.factories[sourceIdx] = [];
    state.centerPool.push(...remaining);
  } else if (sourceType === 'CENTER') {
    if (!state.centerPool.includes(color)) return false;
    const remaining = [];
    for (const t of state.centerPool) {
      if (t === color) takenCount++;
      else remaining.push(t);
    }
    state.centerPool = remaining;
    if (state.centerHasFirstMarker) {
      state.centerHasFirstMarker = false;
      state.nextRoundFirstSeat = seatIndex;
      tookFirstMarker = true;
      addToFloorLine(state, player, 'FIRST');
    }
  } else {
    return false;
  }

  if (destRow === -1) {
    for (let i = 0; i < takenCount; i++) addToFloorLine(state, player, color);
  } else {
    const line = player.patternLines[destRow];
    line.color = color;
    const space = line.capacity - line.count;
    const placed = Math.min(space, takenCount);
    const overflow = takenCount - placed;
    line.count += placed;
    for (let i = 0; i < overflow; i++) addToFloorLine(state, player, color);
  }

  const srcLabel = sourceType === 'FACTORY' ? `Factory ${sourceIdx + 1}` : 'Center';
  const dstLabel = destRow === -1 ? 'Floor Line' : `Pattern Line ${destRow + 1}`;
  addLog(
    state,
    `${player.name} drafted ${takenCount} ${color} from ${srcLabel} → ${dstLabel}${tookFirstMarker ? ' (+1st Marker)' : ''}.`
  );

  const anyFactoryTiles = state.factories.some((f) => f.length > 0);
  if (!anyFactoryTiles && state.centerPool.length === 0) {
    resolveWallTiling(state);
  } else {
    state.currentPlayerIndex = (state.currentPlayerIndex + 1) % state.players.length;
  }
  return true;
}

export function scoreWallPlacement(wall, row, col) {
  let hLen = 1;
  for (let c = col - 1; c >= 0 && wall[row][c] !== null; c--) hLen++;
  for (let c = col + 1; c < 5 && wall[row][c] !== null; c++) hLen++;

  let vLen = 1;
  for (let r = row - 1; r >= 0 && wall[r][col] !== null; r--) vLen++;
  for (let r = row + 1; r < 5 && wall[r][col] !== null; r++) vLen++;

  if (hLen === 1 && vLen === 1) return 1;
  if (hLen > 1 && vLen === 1) return hLen;
  if (hLen === 1 && vLen > 1) return vLen;
  return hLen + vLen;
}

function resolveWallTiling(state) {
  for (const p of state.players) {
    for (let r = 0; r < 5; r++) {
      const line = p.patternLines[r];
      if (line.count === line.capacity && line.color) {
        const col = getWallColForColor(r, line.color);
        p.wall[r][col] = line.color;
        const pts = scoreWallPlacement(p.wall, r, col);
        p.score += pts;
        for (let k = 0; k < line.capacity - 1; k++) {
          state.lid.push(line.color);
        }
        line.color = null;
        line.count = 0;
      }
    }

    let penalty = 0;
    for (let i = 0; i < p.floorLine.length; i++) {
      penalty += FLOOR_PENALTIES[i] || 0;
      if (p.floorLine[i] !== 'FIRST') {
        state.lid.push(p.floorLine[i]);
      }
    }
    p.floorLine = [];
    p.score = Math.max(0, p.score + penalty);
  }

  // Check end-game trigger: at least one complete horizontal row (5 tiles)
  const gameEnds = state.players.some((p) =>
    p.wall.some((row) => row.every((cell) => cell !== null))
  );

  if (gameEnds) {
    for (const p of state.players) {
      let rowsDone = 0;
      let colsDone = 0;
      let colorsDone = 0;

      for (let r = 0; r < 5; r++) {
        if (p.wall[r].every((c) => c !== null)) rowsDone++;
      }
      for (let c = 0; c < 5; c++) {
        if (p.wall.every((row) => row[c] !== null)) colsDone++;
      }
      for (const colName of AZUL_COLORS) {
        let count = 0;
        for (let r = 0; r < 5; r++) {
          for (let c = 0; c < 5; c++) {
            if (p.wall[r][c] === colName) count++;
          }
        }
        if (count === 5) colorsDone++;
      }

      const bonusPts = rowsDone * 2 + colsDone * 7 + colorsDone * 10;
      p.bonuses = { rowsDone, colsDone, colorsDone, bonusPts };
      p.score += bonusPts;
    }

    const bestScore = Math.max(...state.players.map((p) => p.score));
    let top = state.players.filter((p) => p.score === bestScore);
    if (top.length > 1) {
      const bestRows = Math.max(...top.map((p) => p.bonuses.rowsDone));
      top = top.filter((p) => p.bonuses.rowsDone === bestRows);
    }
    state.winners = top.map((p) => p.id);
    state.phase = AZ_PHASES.GAME_OVER;
    addLog(
      state,
      `GAME OVER! Winner: ${top.map((p) => p.name).join(' & ')} with ${bestScore} pts!`
    );
    return;
  }

  state.round += 1;
  state.currentPlayerIndex = state.nextRoundFirstSeat;
  refillFactories(state);
  addLog(
    state,
    `Wall-Tiling complete! Round ${state.round} begins — ${state.players[state.currentPlayerIndex].name} starts.`
  );
}

export function sanitizeAzulStateForNetwork(state) {
  // Azul has no hidden player hands; hide Bag exact order for anti-peek
  const publicState = {
    ...state,
    bagCount: state.bag.length,
    bag: undefined,
    lidCount: state.lid.length,
    lid: undefined,
  };
  return { publicState, privateBySeat: {} };
}

export function hydrateAzulClientState(publicState) {
  return {
    ...publicState,
    bag: Array.from({ length: publicState.bagCount || 0 }, () => 'HIDDEN'),
    lid: Array.from({ length: publicState.lidCount || 0 }, () => 'HIDDEN'),
  };
}
