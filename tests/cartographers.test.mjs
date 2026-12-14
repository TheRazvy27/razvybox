import { CRT_DECREES } from '../js/games/cartographers/data/cards.js';
import { stepCartographersBot } from '../js/games/cartographers/engine/bot.js';
import {
  countMonsterPenalty,
  createCartographersState,
  createEmptyKingdomGrid,
  CRT_PHASES,
  evaluateDecree,
  placeCartographersShape,
} from '../js/games/cartographers/engine/rules.js';

const log = typeof console !== 'undefined' && console.log ? (...a) => console.log(...a) : (...a) => print(...a);
const logErr = typeof console !== 'undefined' && console.error ? (...a) => console.error(...a) : (...a) => print(...a);

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    logErr('FAIL:', msg);
    failed++;
  }
}

function test(name, fn) {
  try {
    fn();
    log('PASS:', name);
    passed++;
  } catch (e) {
    logErr('FAIL:', name, e);
    failed++;
  }
}

test('All 12 Decree evaluators & Monster penalty', () => {
  assert(CRT_DECREES.length === 12, '12 Scoring Decrees');
  const g = createEmptyKingdomGrid();
  g[0][0].terrain = 'FOREST';
  g[0][1].terrain = 'FOREST';
  g[1][5].terrain = 'FARM'; // On Ruins!
  g[0][5].terrain = 'WATER'; // Adj to Ruins & Farm
  g[5][4].terrain = 'VILLAGE';
  g[10][10].terrain = 'MONSTER'; // Corner monster with 2 empty orthogonal neighbors

  for (const dec of CRT_DECREES) {
    const val = evaluateDecree(g, dec.id);
    assert(typeof val === 'number' && val >= 0, `Decree ${dec.id} returns non-negative number`);
  }
  assert(evaluateDecree(g, 'SENTINEL_WOOD') === 2, 'Sentinel Wood counts 2 edge forests');
  assert(evaluateDecree(g, 'GOLDEN_GRANARY') === 4, 'Farm on Ruins (3) + Water adj Ruins (1) = 4');
  assert(countMonsterPenalty(g) === 2, 'Corner monster has 2 empty orthogonal neighbors');
});

test('Mountain coins, Ruins constraint & Ambush neighbor placement', () => {
  const st = createCartographersState({
    players: [{ name: 'A' }, { name: 'B' }],
    seed: 202,
  });
  // Mountain at (1, 3): fill 3 orthogonal spaces, then 4th via placeCartographersShape
  st.players[0].grid[0][3].terrain = 'FOREST';
  st.players[0].grid[2][3].terrain = 'FOREST';
  st.players[0].grid[1][2].terrain = 'FOREST';
  st.ruinsPending = true;
  st.currentCard = { id: 'T', kind: 'TERRAIN', name: 'Test', time: 1, terrains: ['FOREST'], shapes: [[[0, 0]]] };

  // Must cover a Ruins space (e.g., (1, 5)) when ruinsPending is true
  assert(placeCartographersShape(st, 0, { row: 1, col: 4, terrain: 'FOREST' }) === false, 'Rejects non-ruins when ruinsPending');
  assert(placeCartographersShape(st, 0, { row: 1, col: 5, terrain: 'FOREST' }) === true, 'Accepts placement on Ruins (1,5)');

  // Now complete Seat 1's turn, then test Mountain coin on (1,4)
  placeCartographersShape(st, 1, { row: 1, col: 5, terrain: 'FOREST' });
  st.ruinsPending = false;
  st.currentCard = { id: 'T2', kind: 'TERRAIN', name: 'Test2', time: 1, terrains: ['VILLAGE'], shapes: [[[0, 0]]] };
  assert(placeCartographersShape(st, 0, { row: 1, col: 4, terrain: 'VILLAGE' }) === true);
  assert(st.players[0].coins === 1, 'Surrounding Mountain (1,3) grants +1 Coin');

  // Test Ambush: Seat 0 draws Monster onto Seat 1's map
  placeCartographersShape(st, 1, { row: 0, col: 0, terrain: 'VILLAGE' });
  st.currentCard = { id: 'AMB', kind: 'AMBUSH', name: 'Goblin', time: 0, shapes: [[[0, 0]]] };
  assert(placeCartographersShape(st, 0, { row: 0, col: 9 }) === true);
  assert(st.players[1].grid[0][9].terrain === 'MONSTER', 'Ambush placed Monster on neighbor Seat 1 map');
});

test('Full 4-player 4-season Cartographers AI match reaches GAME_OVER', () => {
  const st = createCartographersState({
    players: [
      { name: 'Bot1', isBot: true },
      { name: 'Bot2', isBot: true },
      { name: 'Bot3', isBot: true },
      { name: 'Bot4', isBot: true },
    ],
    seed: 909,
  });
  let steps = 0;
  while (st.phase !== CRT_PHASES.GAME_OVER && steps < 1000) {
    assert(stepCartographersBot(st) === true, 'Cartographers bot must make a valid placement');
    steps++;
  }
  assert(st.phase === CRT_PHASES.GAME_OVER, 'Cartographers AI match reaches GAME_OVER after 4 seasons');
  assert(st.seasonIndex === 3 && st.players[0].seasonScores.length === 4, 'Scored all 4 seasons');
});

log(`\nCartographers Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
