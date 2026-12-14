import { stepScoutBot } from '../js/games/scout/engine/bot.js';
import {
  createScoutDeck,
  createScoutState,
  doesComboBeat,
  evaluateScoutCombo,
  playScoutShow,
  sanitizeScoutStateForNetwork,
  scoutTableCard,
  SCT_PHASES,
  startNextScoutRound,
  submitHandFlip,
} from '../js/games/scout/engine/rules.js';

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

test('45-card deck scaling & Set > Run > Value hierarchy', () => {
  assert(createScoutDeck(5).length === 45, '5p uses 45 cards');
  assert(createScoutDeck(4).length === 44, '4p uses 44 cards');
  assert(createScoutDeck(3).length === 36, '3p uses 36 cards');

  const set2 = evaluateScoutCombo([{ top: 2 }, { top: 2 }]);
  const run89 = evaluateScoutCombo([{ top: 8 }, { top: 9 }]);
  const run45 = evaluateScoutCombo([{ top: 4 }, { top: 5 }]);
  const run54 = evaluateScoutCombo([{ top: 5 }, { top: 4 }]);
  const set3 = evaluateScoutCombo([{ top: 1 }, { top: 1 }, { top: 1 }]);

  assert(doesComboBeat(set2, run89) === true, 'Set 2-2 beats Run 8-9');
  assert(doesComboBeat(run89, set2) === false, 'Run 8-9 does not beat Set 2-2');
  assert(doesComboBeat(run45, run54) === false, 'Same value run 4-5 == 5-4');
  assert(doesComboBeat(set3, set2) === true, '3 cards beats 2 cards');
});

test('Hand flip math, Scout insertion, secret hand & unbeaten Show round-end', () => {
  const st = createScoutState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    seed: 101,
  });
  const origFirst = { ...st.players[0].hand[0] };
  const origLast = { ...st.players[0].hand[st.players[0].hand.length - 1] };
  submitHandFlip(st, 0, true);
  assert(st.players[0].hand[0].top === origLast.bottom, 'Flip reverses hand and swaps top/bottom');
  assert(st.players[0].hand[st.players[0].hand.length - 1].top === origFirst.bottom, 'Flip swaps ends');

  submitHandFlip(st, 1, false);
  submitHandFlip(st, 2, false);
  assert(st.phase === SCT_PHASES.PLAY, 'All flips locked -> PLAY');

  const net = sanitizeScoutStateForNetwork(st);
  assert(net.publicState.players[1].hand[0].hidden === true, 'Public state hides hands');
  assert(net.privateBySeat['1'].hand[0].top !== undefined, 'Seat 1 sees own hand');

  // Seat 0 plays 1-card Show, Seat 1 scouts it into slot 0, Seat 2 passes/shows? No, if Seat 1 scouts 1-card Show, tableShow becomes null.
  // Let's test unbeaten Show: Seat 0 plays 2-card Set, Seat 1 scouts LEFT, Seat 2 scouts RIGHT? Wait: if Seat 1 & 2 scout, tableShow becomes empty.
  // So give Seat 0 a 3-card Set, Seat 1 & 2 scout 1 card each -> Seat 0's Show returns unbeaten!
  st.players[0].hand = [{ uid: 'x1', top: 9, bottom: 1 }, { uid: 'x2', top: 9, bottom: 2 }, { uid: 'x3', top: 9, bottom: 3 }, { uid: 'x4', top: 2, bottom: 5 }];
  assert(playScoutShow(st, 0, 0, 2) === true, 'Seat 0 plays 9-9-9');
  assert(scoutTableCard(st, 1, { side: 'LEFT', flip: false, insertIdx: 0 }) === true, 'Seat 1 scouts');
  assert(scoutTableCard(st, 2, { side: 'RIGHT', flip: false, insertIdx: 0 }) === true, 'Seat 2 scouts -> returns to Seat 0 unbeaten!');
  assert(st.phase === SCT_PHASES.ROUND_END, 'Unbeaten Show ends round');
  assert(st.lastRoundSummary.unbeatenOwnerSeat === 0, 'Seat 0 is unbeaten owner');
  assert(st.lastRoundSummary.breakdown[0].handPenalty === 0, 'Unbeaten owner takes 0 hand penalty');
});

test('Full 4-player Scout AI bot match reaches GAME_OVER', () => {
  const st = createScoutState({
    players: [
      { name: 'Bot1', isBot: true },
      { name: 'Bot2', isBot: true },
      { name: 'Bot3', isBot: true },
      { name: 'Bot4', isBot: true },
    ],
    seed: 606,
  });
  let steps = 0;
  while (st.phase !== SCT_PHASES.GAME_OVER && steps < 2500) {
    if (st.phase === SCT_PHASES.ROUND_END) startNextScoutRound(st);
    else assert(stepScoutBot(st) === true, 'Scout bot must make a valid move');
    steps++;
  }
  assert(st.phase === SCT_PHASES.GAME_OVER, 'Scout match reaches GAME_OVER');
  assert(st.winners.length >= 1, 'At least 1 winner');
});

log(`\nScout Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
