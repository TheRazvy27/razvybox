import {
  SPLENDOR_NOBLES,
  SPLENDOR_TIER_1,
  SPLENDOR_TIER_2,
  SPLENDOR_TIER_3,
} from '../js/games/splendor/data/cards.js';
import { stepSplendorBot } from '../js/games/splendor/engine/bot.js';
import {
  buySplendorCard,
  createSplendorState,
  getGemCountForPlayers,
  getTotalTokens,
  reserveSplendorCard,
  returnExcessToken,
  SPL_PHASES,
  takeThreeGems,
  takeTwoGems,
} from '../js/games/splendor/engine/rules.js';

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

test('90-card deck, 10 Nobles & 2/3/4p gem bank scaling', () => {
  assert(SPLENDOR_TIER_1.length === 40, '40 Tier 1 cards');
  assert(SPLENDOR_TIER_2.length === 30, '30 Tier 2 cards');
  assert(SPLENDOR_TIER_3.length === 20, '20 Tier 3 cards');
  assert(SPLENDOR_NOBLES.length === 10, '10 Nobles');
  assert(getGemCountForPlayers(2) === 4, '2p = 4/color');
  assert(getGemCountForPlayers(3) === 5, '3p = 5/color');
  assert(getGemCountForPlayers(4) === 7, '4p = 7/color');
});

test('Permanent discount + Gold Wild math, 10-token cap & Noble trigger', () => {
  const st = createSplendorState({ players: [{ name: 'A' }, { name: 'B' }], seed: 101 });
  // Take 3 gems, then 2 identical
  assert(takeThreeGems(st, 0, ['DIAMOND', 'SAPPHIRE', 'EMERALD']) === true);
  assert(takeTwoGems(st, 1, 'RUBY') === true);
  assert(takeTwoGems(st, 0, 'RUBY') === false, 'Cannot take 2 Ruby when bank < 4');

  // Give Seat 0 9 tokens and reserve (+1 Gold -> 10) -> then take 3 -> 13 -> RETURN_TOKENS
  st.players[0].tokens = { DIAMOND: 3, SAPPHIRE: 3, EMERALD: 3, RUBY: 0, ONYX: 0, GOLD: 0 };
  assert(reserveSplendorCard(st, 0, { source: 'DECK', tier: 1 }) === true);
  assert(getTotalTokens(st.players[0]) === 10, '10 tokens after reserve Gold');
  st.currentPlayerIndex = 0;
  assert(takeThreeGems(st, 0, ['DIAMOND', 'SAPPHIRE', 'ONYX']) === true);
  assert(st.phase === SPL_PHASES.RETURN_TOKENS, 'Exceeding 10 tokens triggers RETURN_TOKENS');
  returnExcessToken(st, 0, 'DIAMOND');
  returnExcessToken(st, 0, 'SAPPHIRE');
  returnExcessToken(st, 0, 'ONYX');
  assert(st.phase === SPL_PHASES.TURN, 'Returned to 10 tokens');

  // Buy with permanent discount + Gold Wild + Noble trigger
  st.currentPlayerIndex = 0;
  st.nobles = [{ id: 'N_TEST', name: 'Test Noble', points: 3, req: { EMERALD: 1 } }];
  st.table[1][0] = { uid: 'testbuy', tier: 1, bonus: 'EMERALD', points: 1, cost: { EMERALD: 4 } };
  st.players[0].bonuses.EMERALD = 1; // discount 1 -> needs 3 (has 2 Emerald + 1 Gold!)
  st.players[0].tokens.EMERALD = 2;
  st.players[0].tokens.GOLD = 1;
  assert(buySplendorCard(st, 0, { source: 'TABLE', tier: 1, index: 0 }) === true, 'Bought using discount + Gold Wild');
  assert(st.players[0].nobles.length === 1, 'Auto-claimed Noble');
  assert(st.players[0].points === 4, '1 card pt + 3 Noble pt = 4 VP');
});

test('Equal-turns end game & full 4-player Splendor AI match', () => {
  const st = createSplendorState({
    players: [
      { name: 'Bot1', isBot: true },
      { name: 'Bot2', isBot: true },
      { name: 'Bot3', isBot: true },
      { name: 'Bot4', isBot: true },
    ],
    seed: 505,
  });
  let steps = 0;
  while (st.phase !== SPL_PHASES.GAME_OVER && steps < 1000) {
    assert(stepSplendorBot(st) === true, 'Splendor bot must make a valid move');
    steps++;
  }
  assert(st.phase === SPL_PHASES.GAME_OVER, 'Splendor AI match reaches GAME_OVER');
  assert(st.winners.length >= 1, 'At least 1 winner');
});

log(`\nSplendor Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
