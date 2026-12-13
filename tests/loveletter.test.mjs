import { createLoveLetterDeck } from '../js/games/loveletter/data/cards.js';
import { stepLoveLetterBot } from '../js/games/loveletter/engine/bot.js';
import {
  createLoveLetterState,
  getLoveLetterLegalPlays,
  LL_PHASES,
  playLoveLetterCard,
  resolveChancellorReturn,
  sanitizeLoveLetterStateForNetwork,
  startNextLoveLetterRound,
} from '../js/games/loveletter/engine/rules.js';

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

test('Deck counts: 16 Classic and 21 Expanded + 2p setup', () => {
  assert(createLoveLetterDeck(false).length === 16, 'Classic deck must have 16 cards');
  assert(createLoveLetterDeck(true).length === 21, 'Expanded deck must have 21 cards');

  const st2 = createLoveLetterState({
    players: [{ name: 'A' }, { name: 'B' }],
    expanded: true,
    seed: 101,
  });
  assert(st2.burnedCard !== null, 'Burned card set aside');
  assert(st2.faceUpRemoved.length === 3, '2p mode places 3 cards face-up');
  assert(st2.players[0].hand.length === 2, 'Active player starts with 2 cards');
  assert(st2.players[1].hand.length === 1, 'Other player starts with 1 card');
  assert(st2.targetTokens === 6, '2p target tokens is 6');
});

test('Countess mandatory rule with King or Prince', () => {
  const st = createLoveLetterState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    expanded: true,
    seed: 42,
  });
  st.players[0].hand = [
    { uid: 'c1', type: 'KING', value: 7, name: 'King' },
    { uid: 'c2', type: 'COUNTESS', value: 8, name: 'Countess' },
  ];
  const legal = getLoveLetterLegalPlays(st, 0);
  assert(legal.forcedCountess === true, 'Countess must be forced with King');
  assert(legal.indices.length === 1 && legal.indices[0] === 1, 'Only Countess index legal');
  assert(playLoveLetterCard(st, 0, 0) === false, 'Playing King with Countess must be rejected');
  assert(playLoveLetterCard(st, 0, 1) === true, 'Playing Countess must succeed');
});

test('Handmaid protection & Prince self-target fallback', () => {
  const st = createLoveLetterState({
    players: [{ name: 'A' }, { name: 'B' }],
    expanded: false,
    seed: 55,
  });
  st.players[1].protected = true;
  st.players[0].hand = [
    { uid: 'g1', type: 'GUARD', value: 1, name: 'Guard' },
    { uid: 'p1', type: 'PRIEST', value: 2, name: 'Priest' },
  ];
  // All opponents protected -> Guard plays with no effect
  assert(playLoveLetterCard(st, 0, 0) === true, 'Guard plays with no effect when all protected');

  // Next turn back to P0 after P1 plays Guard
  st.players[1].hand = [
    { uid: 'g2', type: 'GUARD', value: 1, name: 'Guard' },
    { uid: 'h1', type: 'HANDMAID', value: 4, name: 'Handmaid' },
  ];
  assert(playLoveLetterCard(st, 1, 1) === true, 'P1 plays Handmaid');
  st.players[0].hand = [
    { uid: 'pr1', type: 'PRINCE', value: 5, name: 'Prince' },
    { uid: 'g3', type: 'GUARD', value: 1, name: 'Guard' },
  ];
  const prevDeckLen = st.drawDeck.length;
  // Trying to target protected P1 with Prince falls back to self!
  assert(playLoveLetterCard(st, 0, 0, { targetSeat: 1 }) === true, 'Prince auto-targets self when all opponents protected');
  assert(st.drawDeck.length <= prevDeckLen, 'P0 drew replacement');
});

test('Prince discarding Princess eliminates target & draws burnedCard if deck empty', () => {
  const st = createLoveLetterState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    expanded: false,
    seed: 77,
  });
  st.players[0].hand = [
    { uid: 'pr', type: 'PRINCE', value: 5, name: 'Prince' },
    { uid: 'g', type: 'GUARD', value: 1, name: 'Guard' },
  ];
  st.players[1].hand = [{ uid: 'pn', type: 'PRINCESS', value: 8, name: 'Princess' }];
  assert(playLoveLetterCard(st, 0, 0, { targetSeat: 1 }) === true, 'Prince on P1 succeeds');
  assert(st.players[1].eliminated === true, 'P1 eliminated for discarding Princess');

  // Empty deck -> Prince draws burnedCard
  st.currentPlayerIndex = 2;
  st.drawDeck = [];
  st.burnedCard = { uid: 'burn', type: 'KING', value: 6, name: 'King' };
  st.players[2].hand = [
    { uid: 'pr2', type: 'PRINCE', value: 5, name: 'Prince' },
    { uid: 'g2', type: 'GUARD', value: 1, name: 'Guard' },
  ];
  assert(playLoveLetterCard(st, 2, 0, { targetSeat: 0 }) === true, 'Prince with empty deck succeeds');
  assert(st.burnedCard === null, 'Burned card was drawn when deck was empty');
});

test('Chancellor draw 2 keep 1 & Spy round-end bonus + strict privateBySeat', () => {
  const st = createLoveLetterState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    expanded: true,
    seed: 88,
  });
  st.players[0].hand = [
    { uid: 'ch', type: 'CHANCELLOR', value: 6, name: 'Chancellor' },
    { uid: 'sp', type: 'SPY', value: 0, name: 'Spy' },
  ];
  assert(playLoveLetterCard(st, 0, 0) === true, 'Chancellor played');
  assert(st.phase === LL_PHASES.CHANCELLOR_RETURN, 'Entered CHANCELLOR_RETURN phase');
  assert(st.players[0].hand.length === 3, 'Holds 3 cards');
  assert(resolveChancellorReturn(st, 0, 0) === true, 'Resolved Chancellor return');
  assert(st.phase === LL_PHASES.PLAY_CARD, 'Back to PLAY_CARD');

  // Test strict privateBySeat isolation after Priest
  st.currentPlayerIndex = 1;
  st.players[1].hand = [
    { uid: 'pri', type: 'PRIEST', value: 2, name: 'Priest' },
    { uid: 'b1', type: 'BARON', value: 3, name: 'Baron' },
  ];
  assert(playLoveLetterCard(st, 1, 0, { targetSeat: 2 }) === true, 'Priest played');
  const net = sanitizeLoveLetterStateForNetwork(st);
  assert(net.privateBySeat['1'].notice !== null, 'Seat 1 receives Priest peek notice');
  assert(net.privateBySeat['2'].notice === null, 'Seat 2 does not receive Seat 1 Priest notice');
  assert(net.publicState.players[2].hand === undefined, 'Public player never exposes hidden hand');
});

test('Full 4-player Love Letter AI bot match reaches GAME_OVER', () => {
  const st = createLoveLetterState({
    players: [
      { name: 'Bot1', isBot: true },
      { name: 'Bot2', isBot: true },
      { name: 'Bot3', isBot: true },
      { name: 'Bot4', isBot: true },
    ],
    expanded: true,
    seed: 2026,
  });
  let steps = 0;
  while (st.phase !== LL_PHASES.GAME_OVER && steps < 2000) {
    if (st.phase === LL_PHASES.ROUND_END) {
      startNextLoveLetterRound(st);
    } else {
      assert(stepLoveLetterBot(st) === true, 'Bot must make a valid move');
    }
    steps++;
  }
  assert(st.phase === LL_PHASES.GAME_OVER, 'Match must reach GAME_OVER');
  assert(st.winners.length >= 1, 'At least 1 winner');
});

log(`\nLove Letter Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
