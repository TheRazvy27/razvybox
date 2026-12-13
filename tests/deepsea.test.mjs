import { createRNG } from '../js/core/rng.js';
import { stepDeepSeaBot } from '../js/games/deepsea/engine/bot.js';
import {
  createDeepSeaState,
  createInitialRuinPath,
  declareDirection,
  DSA_PHASES,
  resolveTreasureAction,
  rollAndMove,
  sanitizeDeepSeaStateForNetwork,
  startNextDeepSeaRound,
} from '../js/games/deepsea/engine/rules.js';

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

test('Exact 32-chip tier distribution & 25 O2 start', () => {
  const rng = createRNG(123);
  const path = createInitialRuinPath(rng);
  assert(path.length === 32, '32 ruin chips');
  for (let t = 1; t <= 4; t++) {
    const slice = path.slice((t - 1) * 8, t * 8);
    assert(slice.every((c) => c.items[0].tier === t), `Tier ${t} occupies 8 slots`);
  }
  const st = createDeepSeaState({ players: [{ name: 'A' }, { name: 'B' }], seed: 123 });
  assert(st.oxygen === 25, 'Starts with 25 O2');
});

test('Diver leapfrogging, O2=0 finish-turn rule, drowned 3-chip stacks & blank compression', () => {
  const st = createDeepSeaState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    seed: 303,
  });
  // Place B at pos 0, C at pos 1, A in Sub (-1)
  st.players[1].pos = 0;
  st.players[2].pos = 1;
  st.players[0].pos = -1;
  st.players[0].carriedChips = [
    { kind: 'CHIP', items: [{ uid: 'x1', tier: 1, value: 2 }] },
    { kind: 'CHIP', items: [{ uid: 'x2', tier: 2, value: 5 }] },
    { kind: 'CHIP', items: [{ uid: 'x3', tier: 3, value: 9 }] },
    { kind: 'CHIP', items: [{ uid: 'x4', tier: 4, value: 14 }] },
  ];
  st.players[1].carriedChips = [{ kind: 'CHIP', items: [{ uid: 'y1', tier: 1, value: 1 }] }];
  st.path[5] = { kind: 'BLANK', items: [] }; // Blank space to verify compression

  // Set oxygen to 1 so when A's turn finishes (or next turn starts with 4 chips), O2 hits 0
  st.oxygen = 1;
  assert(rollAndMove(st, 0) === true, 'Seat 0 rolls & moves');
  // Even if oxygen was already 0 during turn, Seat 0 finished their turn!
  if (st.phase === DSA_PHASES.TREASURE_ACTION) {
    assert(resolveTreasureAction(st, 0, 'DO_NOTHING') === true, 'Seat 0 finishes treasure action');
  }
  // Now Seat 1 starts turn, draining 1 O2 -> oxygen = 0, Seat 1 STILL gets to finish their turn!
  assert(st.oxygen === 0, 'Oxygen dropped to 0 on Seat 1 turn start');
  assert(st.phase === DSA_PHASES.DECLARE_DIR, 'Seat 1 still gets to finish their turn at O2=0');
  assert(declareDirection(st, 1, false) === true);
  assert(rollAndMove(st, 1) === true);
  if (st.phase === DSA_PHASES.TREASURE_ACTION) {
    assert(resolveTreasureAction(st, 1, 'DO_NOTHING') === true);
  }
  assert(st.phase === DSA_PHASES.ROUND_END, 'Round ends immediately after Seat 1 concludes turn');

  // Verify blank chip compressed & drowned 4 chips + 1 chip bundled into stacks of max 3
  const blanks = st.path.filter((sp) => sp.kind === 'BLANK');
  assert(blanks.length === 0, 'All blank chips compressed out');
  const stacks = st.path.filter((sp) => sp.kind === 'STACK');
  assert(stacks.length >= 1 && stacks.every((s) => s.items.length <= 3), 'Drowned chips bundled into stacks of <= 3');

  // Verify anti-peek sanitization hides chip values
  const net = sanitizeDeepSeaStateForNetwork(st);
  assert(net.publicState.path[0].items[0].value === undefined, 'Public path hides chip values');
});

test('Full 4-player 3-round Deep Sea AI match reaches GAME_OVER', () => {
  const st = createDeepSeaState({
    players: [
      { name: 'Bot1', isBot: true },
      { name: 'Bot2', isBot: true },
      { name: 'Bot3', isBot: true },
      { name: 'Bot4', isBot: true },
    ],
    seed: 909,
  });
  let steps = 0;
  while (st.phase !== DSA_PHASES.GAME_OVER && steps < 2000) {
    if (st.phase === DSA_PHASES.ROUND_END) {
      startNextDeepSeaRound(st);
    } else {
      assert(stepDeepSeaBot(st) === true, 'Deep Sea bot must make a valid move');
    }
    steps++;
  }
  assert(st.phase === DSA_PHASES.GAME_OVER, 'Deep Sea match must reach GAME_OVER after 3 rounds');
  assert(st.round === 3, 'Played 3 rounds');
  assert(st.winners.length >= 1, 'At least 1 winner');
});

log(`\nDeep Sea Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
