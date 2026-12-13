import { stepAzulBot } from '../js/games/azul/engine/bot.js';
import {
  AZ_PHASES,
  createAzulState,
  draftAzulTiles,
  getWallColForColor,
  refillFactories,
  scoreWallPlacement,
} from '../js/games/azul/engine/rules.js';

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

test('Setup: 100-tile total, factory counts, and bag refill from lid', () => {
  const st2 = createAzulState({ players: [{ name: 'A' }, { name: 'B' }], seed: 101 });
  assert(st2.factories.length === 5, '2p has 5 factories');
  assert(st2.bag.length === 80, '80 tiles left in bag after filling 5 factories (20 tiles)');

  const st4 = createAzulState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }, { name: 'D' }],
    seed: 102,
  });
  assert(st4.factories.length === 9, '4p has 9 factories');
  assert(st4.bag.length === 64, '64 tiles left after 36 dealt');

  // Test bag refill from lid
  st2.bag = [];
  st2.lid = ['BLUE', 'YELLOW', 'RED', 'BLACK', 'TEAL', 'BLUE', 'YELLOW', 'RED', 'BLACK', 'TEAL'];
  refillFactories(st2);
  assert(st2.factories.flat().length === 10, 'Refilled 10 tiles from lid');
  assert(st2.lid.length === 0, 'Lid emptied into bag');
});

test('Exact horizontal + vertical cross-chain wall scoring', () => {
  const wall = Array.from({ length: 5 }, () => Array(5).fill(null));
  // Isolated tile -> 1 pt
  wall[2][2] = 'BLUE';
  assert(scoreWallPlacement(wall, 2, 2) === 1, 'Isolated tile scores 1');

  // Horizontal chain only (length 3) -> 3 pts
  wall[2][1] = 'TEAL';
  wall[2][3] = 'YELLOW';
  assert(scoreWallPlacement(wall, 2, 2) === 3, 'Horizontal chain of 3 scores 3');

  // Add vertical chain (length 2) -> cross-chain scores 3 + 2 = 5 pts!
  wall[1][2] = 'TEAL';
  assert(scoreWallPlacement(wall, 2, 2) === 5, 'Cross-chain (3 horiz + 2 vert) scores 5');
});

test('Drafting, 1st player marker, floor penalty clamping, and wall-tiling', () => {
  const st = createAzulState({ players: [{ name: 'A' }, { name: 'B' }], seed: 202 });
  st.factories = [['BLUE', 'RED', 'RED', 'TEAL'], [], [], [], []];
  st.centerPool = [];
  st.centerHasFirstMarker = true;

  // Seat 0 takes BLUE from Factory 0 into row 0 (capacity 1), pushing RED, RED, TEAL to center
  assert(draftAzulTiles(st, 0, { sourceType: 'FACTORY', sourceIdx: 0, color: 'BLUE', destRow: 0 }) === true);
  assert(st.centerPool.length === 3, '3 remaining tiles pushed to center');

  // Seat 1 takes RED (2 tiles) from Center into row 0 (capacity 1 -> 1 overflow + FIRST marker -> Floor)
  assert(draftAzulTiles(st, 1, { sourceType: 'CENTER', color: 'RED', destRow: 0 }) === true);
  assert(st.nextRoundFirstSeat === 1, 'Seat 1 took 1st marker');
  assert(st.players[1].floorLine.length === 2, 'Floor has FIRST + 1 overflow RED');

  // Seat 0 takes TEAL from Center into row 1 (incomplete) -> triggers Wall-Tiling!
  assert(draftAzulTiles(st, 0, { sourceType: 'CENTER', color: 'TEAL', destRow: 1 }) === true);
  assert(st.players[0].score === 1, 'Seat 0 scored 1 pt for completed row 0');
  assert(st.players[1].score === 0, 'Seat 1 floor penalty (-2) clamped at >= 0');
  assert(st.round === 2 && st.currentPlayerIndex === 1, 'Round 2 starts with Seat 1');
});

test('Full 4-player Azul AI bot match completes with bonuses', () => {
  const st = createAzulState({
    players: [
      { name: 'Bot1', isBot: true },
      { name: 'Bot2', isBot: true },
      { name: 'Bot3', isBot: true },
      { name: 'Bot4', isBot: true },
    ],
    seed: 707,
  });
  let steps = 0;
  while (st.phase !== AZ_PHASES.GAME_OVER && steps < 1000) {
    assert(stepAzulBot(st) === true, 'Azul bot must make a valid draft');
    steps++;
  }
  assert(st.phase === AZ_PHASES.GAME_OVER, 'Azul match must reach GAME_OVER');
  assert(st.winners.length >= 1, 'At least 1 winner');
  assert(st.players.some((p) => p.bonuses && p.bonuses.rowsDone >= 1), 'At least 1 completed row triggered end');
  void getWallColForColor;
});

log(`\nAzul Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
