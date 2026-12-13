import { stepCoupBot } from '../js/games/coup/engine/bot.js';
import {
  chooseInfluenceLoss,
  COUP_PHASES,
  createCoupState,
  declareCoupAction,
  reactToWindow,
  resolveCoupReactionTimeout,
  resolveExchangeChoice,
  sanitizeCoupStateForNetwork,
} from '../js/games/coup/engine/rules.js';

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

test('Setup: 15-card deck & 2-player Seat 0 starts with 1 coin', () => {
  const st2 = createCoupState({
    players: [{ name: 'A' }, { name: 'B' }],
    seed: 101,
  });
  assert(st2.players[0].coins === 1, '2p Seat 0 starts with 1 coin');
  assert(st2.players[1].coins === 2, '2p Seat 1 starts with 2 coins');
  assert(st2.courtDeck.length === 11, '15 - 4 dealt = 11 cards in Court Deck');
});

test('Mandatory Coup at >= 10 coins', () => {
  const st = createCoupState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    seed: 202,
  });
  st.players[0].coins = 10;
  assert(declareCoupAction(st, 0, 'INCOME') === false, 'Income rejected at >= 10 coins');
  assert(declareCoupAction(st, 0, 'TAX') === false, 'Tax rejected at >= 10 coins');
  assert(declareCoupAction(st, 0, 'COUP', 1) === true, 'Coup accepted at >= 10 coins');
  assert(st.players[0].coins === 3, '7 coins deducted');
});

test('Assassinate refund on bluff catch vs NO refund when blocked by Contessa', () => {
  const st = createCoupState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    seed: 303,
  });
  st.players[0].coins = 3;
  st.players[0].influence = [
    { role: 'DUKE', revealed: false },
    { role: 'CAPTAIN', revealed: false },
  ];
  // Bluff Assassinate -> challenged by Seat 1 -> caught bluffing -> 3 coins refunded!
  assert(declareCoupAction(st, 0, 'ASSASSINATE', 1) === true, 'Assassinate declared');
  assert(st.players[0].coins === 0, '3 coins paid upfront');
  assert(reactToWindow(st, 1, 'CHALLENGE') === true, 'Seat 1 challenges bluff');
  assert(st.players[0].coins === 3, '3 coins refunded when Assassin bluff is caught');
  assert(st.phase === COUP_PHASES.CHOOSE_LOSS, 'Bluffer chooses Influence to lose');
  assert(chooseInfluenceLoss(st, 0, 0) === true, 'Bluffer loses 1 Influence');

  // Now Seat 1 genuinely has Assassin and gets blocked by Seat 2's Contessa -> coins stay spent!
  st.currentPlayerIndex = 1;
  st.players[1].coins = 3;
  st.players[1].influence = [
    { role: 'ASSASSIN', revealed: false },
    { role: 'DUKE', revealed: false },
  ];
  assert(declareCoupAction(st, 1, 'ASSASSINATE', 2) === true, 'Seat 1 declares Assassinate');
  assert(reactToWindow(st, 2, 'ALLOW') === true, 'Seat 2 allows challenge window');
  assert(reactToWindow(st, 0, 'ALLOW') === true, 'Seat 0 allows challenge window');
  assert(st.phase === COUP_PHASES.BLOCK_ACTION, 'Enters BLOCK_ACTION');
  assert(reactToWindow(st, 2, 'BLOCK', 'CONTESSA') === true, 'Seat 2 blocks with Contessa');
  assert(reactToWindow(st, 0, 'ALLOW') === true, 'Seat 0 allows block');
  assert(reactToWindow(st, 1, 'ALLOW') === true, 'Seat 1 allows block');
  assert(st.players[1].coins === 0, '3 coins stay spent when blocked by Contessa');
});

test('Ambassador Exchange, Reaction Timeout & strict privateBySeat isolation', () => {
  const st = createCoupState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    reactionSeconds: 5,
    seed: 404,
  });
  const now = 100000;
  assert(declareCoupAction(st, 0, 'EXCHANGE', null, now) === true, 'Exchange declared');
  assert(st.phase === COUP_PHASES.CHALLENGE_ACTION, 'In CHALLENGE_ACTION');
  assert(resolveCoupReactionTimeout(st, now + 4000) === false, 'Does not expire early');
  assert(resolveCoupReactionTimeout(st, now + 5100) === true, 'Expires after 5s into EXCHANGE_CHOOSE');
  assert(st.phase === COUP_PHASES.EXCHANGE_CHOOSE, 'Entered EXCHANGE_CHOOSE');
  assert(st.exchangePool.cards.length === 4, 'Holds 2 hidden + 2 drawn = 4 cards');

  const net = sanitizeCoupStateForNetwork(st);
  assert(net.privateBySeat['0'].exchangePool.cards.length === 4, 'Seat 0 sees exchange pool');
  assert(net.privateBySeat['1'].exchangePool === null, 'Seat 1 does not see Seat 0 exchange pool');
  assert(net.publicState.players[0].influence.every((i) => i.hidden), 'Public state hides unrevealed Influence');

  assert(resolveExchangeChoice(st, 0, [2, 3]) === true, 'Seat 0 completes Exchange');
  assert(st.courtDeck.length === 9, 'Deck restored to 9 cards');
});

test('Full 4-player Coup AI bot match reaches GAME_OVER', () => {
  const st = createCoupState({
    players: [
      { name: 'Bot1', isBot: true },
      { name: 'Bot2', isBot: true },
      { name: 'Bot3', isBot: true },
      { name: 'Bot4', isBot: true },
    ],
    seed: 606,
  });
  let steps = 0;
  while (st.phase !== COUP_PHASES.GAME_OVER && steps < 3000) {
    assert(stepCoupBot(st) === true, 'Coup bot must make a valid move');
    steps++;
  }
  assert(st.phase === COUP_PHASES.GAME_OVER, 'Coup match must reach GAME_OVER');
  assert(st.winners.length === 1, 'Exactly 1 winner');
});

log(`\nCoup Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
