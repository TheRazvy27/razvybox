import { stepSkullBot } from '../js/games/skull/engine/bot.js';
import {
  createSkullState,
  discardOwnPoolDisc,
  getSkullAllowedActors,
  openBidding,
  passBid,
  placeOpeningDisc,
  raiseBid,
  revealStackDisc,
  sanitizeSkullStateForNetwork,
  SKL_PHASES,
  stackDisc,
  startNextSkullRound,
} from '../js/games/skull/engine/rules.js';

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

test('Setup & simultaneous OPENING_PLACE multi-actor phase', () => {
  const st = createSkullState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    seed: 101,
  });
  assert(st.phase === SKL_PHASES.OPENING_PLACE, 'Starts in OPENING_PLACE');
  assert(getSkullAllowedActors(st).length === 3, 'All 3 seats allowed simultaneously');
  assert(placeOpeningDisc(st, 2, 'FLOWER') === true, 'Seat 2 can place out of turn');
  assert(placeOpeningDisc(st, 2, 'FLOWER') === false, 'Seat 2 cannot place twice in OPENING_PLACE');
  assert(placeOpeningDisc(st, 0, 'FLOWER') === true, 'Seat 0 places');
  assert(placeOpeningDisc(st, 1, 'SKULL') === true, 'Seat 1 places Skull');
  assert(st.phase === SKL_PHASES.STACK_OR_BID, 'Transitions to STACK_OR_BID');
});

test('Mandatory own-stack first reveal & point win', () => {
  const st = createSkullState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    seed: 202,
  });
  placeOpeningDisc(st, 0, 'FLOWER');
  placeOpeningDisc(st, 1, 'FLOWER');
  placeOpeningDisc(st, 2, 'FLOWER');
  stackDisc(st, 0, 'FLOWER');
  openBidding(st, 1, 2);
  raiseBid(st, 2, 3);
  passBid(st, 0);
  passBid(st, 1);
  assert(st.phase === SKL_PHASES.REVEAL && st.challengerSeat === 2, 'Seat 2 is Challenger at bid 3');
  // Must flip own stack before opponent stack
  assert(revealStackDisc(st, 2, 0) === false, 'Cannot flip opponent while own stack has unflipped discs');
  assert(revealStackDisc(st, 2, 2) === true, 'Flips own Flower (1/3)');
  assert(revealStackDisc(st, 2, 0) === true, 'Flips Seat 0 Flower (2/3)');
  assert(revealStackDisc(st, 2, 0) === true, 'Flips Seat 0 Flower (3/3) -> success');
  assert(st.players[2].points === 1, 'Challenger scored 1 point');
  assert(st.phase === SKL_PHASES.ROUND_END, 'Round ended');
});

test('Hitting opponent Skull blindly removes 1 disc & keeps pool secret', () => {
  const st = createSkullState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    seed: 303,
  });
  placeOpeningDisc(st, 0, 'FLOWER');
  placeOpeningDisc(st, 1, 'SKULL');
  placeOpeningDisc(st, 2, 'FLOWER');
  openBidding(st, 0, 2);
  passBid(st, 1);
  passBid(st, 2);

  // Seat 0 flips own flower, then Seat 1's Skull
  assert(revealStackDisc(st, 0, 0) === true, 'Flips own Flower');
  assert(revealStackDisc(st, 0, 1) === true, 'Hits Seat 1 Skull');
  assert(st.players[0].pool.length === 3, 'Seat 0 blindly lost 1 disc');
  assert(st.phase === SKL_PHASES.ROUND_END, 'Round ends after opponent Skull hit');

  const net = sanitizeSkullStateForNetwork(st);
  assert(net.publicState.players[0].pool === undefined, 'Public state never leaks exact pool composition');
  assert(net.privateBySeat['0'].pool.length === 3, 'Seat 0 sees their remaining 3 discs');
});

test('Hitting own Skull allows Challenger to choose lost disc', () => {
  const st = createSkullState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    seed: 404,
  });
  placeOpeningDisc(st, 0, 'SKULL');
  placeOpeningDisc(st, 1, 'FLOWER');
  placeOpeningDisc(st, 2, 'FLOWER');
  openBidding(st, 0, 1);
  passBid(st, 1);
  passBid(st, 2);
  assert(revealStackDisc(st, 0, 0) === true, 'Hits own Skull');
  assert(st.phase === SKL_PHASES.CHOOSE_OWN_DISCARD, 'Enters CHOOSE_OWN_DISCARD');
  const skullIdx = st.players[0].pool.indexOf('SKULL');
  assert(discardOwnPoolDisc(st, 0, skullIdx) === true, 'Challenger discards own Skull');
  assert(st.players[0].pool.length === 3 && !st.players[0].pool.includes('SKULL'), 'Skull removed');
});

test('Full 4-player Skull AI bot match reaches GAME_OVER', () => {
  const st = createSkullState({
    players: [
      { name: 'Bot1', isBot: true },
      { name: 'Bot2', isBot: true },
      { name: 'Bot3', isBot: true },
      { name: 'Bot4', isBot: true },
    ],
    seed: 505,
  });
  let steps = 0;
  while (st.phase !== SKL_PHASES.GAME_OVER && steps < 2500) {
    if (st.phase === SKL_PHASES.ROUND_END) {
      startNextSkullRound(st);
    } else {
      assert(stepSkullBot(st) === true, 'Skull bot must make a valid move');
    }
    steps++;
  }
  assert(st.phase === SKL_PHASES.GAME_OVER, 'Skull match must reach GAME_OVER');
  assert(st.winners.length === 1, 'Exactly 1 winner');
});

log(`\nSkull Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
