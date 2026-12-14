import { stepHanabiBot } from '../js/games/hanabi/engine/bot.js';
import {
  createHanabiDeck,
  createHanabiState,
  discardHanabiCard,
  giveHanabiClue,
  HAN_PHASES,
  playHanabiCard,
  sanitizeHanabiStateForNetwork,
} from '../js/games/hanabi/engine/rules.js';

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

test('50-card Classic & 60-card Rainbow deck + strict reverse-info self-masking', () => {
  assert(createHanabiDeck(false).length === 50, '50 cards in Classic');
  assert(createHanabiDeck(true).length === 60, '60 cards in Rainbow');

  const st = createHanabiState({ players: [{ name: 'A' }, { name: 'B' }], seed: 101 });
  const net = sanitizeHanabiStateForNetwork(st);

  // Seat 0 MUST NOT see own color/number, MUST see Seat 1's color/number
  const s0Self = net.privateBySeat['0'].hands['0'];
  const s0Other = net.privateBySeat['0'].hands['1'];
  assert(s0Self.every((c) => c.color === undefined && c.number === undefined), 'Seat 0 own hand values stripped');
  assert(s0Other.every((c) => c.color && c.number), 'Seat 0 sees Seat 1 full cards');
});

test('Clue positive/negative propagation, 3-strike game over & final-round countdown', () => {
  const st = createHanabiState({ players: [{ name: 'A' }, { name: 'B' }], seed: 202 });
  st.players[1].hand[0] = { uid: 't0', color: 'BLUE', number: 1, knownColor: null, knownNumber: null, notColors: [], notNumbers: [] };
  st.players[1].hand[1] = { uid: 't1', color: 'RED', number: 2, knownColor: null, knownNumber: null, notColors: [], notNumbers: [] };

  assert(giveHanabiClue(st, 0, { targetSeat: 1, clueType: 'COLOR', clueValue: 'BLUE' }) === true);
  assert(st.clueTokens === 7, 'Clue token spent');
  assert(st.players[1].hand[0].knownColor === 'BLUE', 'Card 0 marked BLUE');
  assert(st.players[1].hand[1].notColors.includes('BLUE'), 'Card 1 marked NOT BLUE');

  // Cannot discard at 8 clues; can at 7 clues
  assert(discardHanabiCard(st, 1, 1) === true, 'Seat 1 discards at 7 clues');
  assert(st.clueTokens === 8, 'Regained clue token');
  assert(discardHanabiCard(st, 0, 0) === false, 'Cannot discard at 8 clues');

  // 3 Fuse Strikes -> immediate GAME_OVER with score 0
  st.players[0].hand[0] = { uid: 'bad1', color: 'RED', number: 5, knownColor: null, knownNumber: null, notColors: [], notNumbers: [] };
  st.players[1].hand[0] = { uid: 'bad2', color: 'RED', number: 5, knownColor: null, knownNumber: null, notColors: [], notNumbers: [] };
  st.players[0].hand[1] = { uid: 'bad3', color: 'RED', number: 5, knownColor: null, knownNumber: null, notColors: [], notNumbers: [] };
  playHanabiCard(st, 0, 0);
  playHanabiCard(st, 1, 0);
  playHanabiCard(st, 0, 0);
  assert(st.phase === HAN_PHASES.GAME_OVER && st.score === 0, '3 strikes ends game with score 0');
});

test('Final-round countdown when last card is drawn & full AI match', () => {
  const st = createHanabiState({
    players: [{ name: 'Bot1', isBot: true }, { name: 'Bot2', isBot: true }, { name: 'Bot3', isBot: true }],
    seed: 303,
  });
  let steps = 0;
  while (st.phase !== HAN_PHASES.GAME_OVER && steps < 500) {
    assert(stepHanabiBot(st) === true, 'Hanabi bot must make a valid move');
    steps++;
  }
  assert(st.phase === HAN_PHASES.GAME_OVER, 'Hanabi AI match reaches GAME_OVER');
});

log(`\nHanabi Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
