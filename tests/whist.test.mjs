import { stepWhistBot } from '../js/games/whist/engine/bot.js';
import {
  buildWhistDeck,
  buildWhistSchedule,
  continueAfterTrick,
  createWhistState,
  getLegalWhistBids,
  getLegalWhistCards,
  placeWhistBid,
  playWhistCard,
  sanitizeWhistStateForNetwork,
  startNextWhistHand,
  WH_PHASES,
} from '../js/games/whist/engine/rules.js';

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

function mkPlayers(n, bots = false) {
  return Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, isBot: bots }));
}

test('Deck scaling (24/32/40/48) & schedules (1-8-1, 8-1-8, Quick)', () => {
  assert(buildWhistDeck(3).length === 24, '3p = 24 cards');
  assert(buildWhistDeck(4).length === 32, '4p = 32 cards');
  assert(buildWhistDeck(5).length === 40, '5p = 40 cards');
  assert(buildWhistDeck(6).length === 48, '6p = 48 cards');

  const s181 = buildWhistSchedule(4, '1-8-1');
  assert(s181.length === 24, `4p 1-8-1 has 3*4+12=24 hands (got ${s181.length})`);
  assert(s181[0] === 1 && s181[3] === 1 && s181[4] === 2 && s181[10] === 8, '1-8-1 shape');

  const s818 = buildWhistSchedule(4, '8-1-8');
  assert(s818.length === 24 && s818[0] === 8 && s818[10] === 1, '8-1-8 shape');

  const sq = buildWhistSchedule(4, 'quick');
  assert(sq.length === 15 && sq[0] === 1 && sq[7] === 8 && sq[14] === 1, 'Quick shape');
});

test('Dealer bid restriction & No 3 consecutive 0-bids', () => {
  const st = createWhistState({ players: mkPlayers(3), scheduleType: 'quick', noThreeZeroBids: true, seed: 11 });
  // Jump to a 2-card hand (handIndex 0 -> 1)
  st.handIndex = 0;
  st.phase = WH_PHASES.HAND_SCORE;
  startNextWhistHand(st);
  // Hand 2 has handSize = 2; dealer = 1, bidTurnSeat = 2 -> 0 -> 1
  assert(placeWhistBid(st, 2, 1), 'Seat 2 bids 1');
  assert(placeWhistBid(st, 0, 1), 'Seat 0 bids 1');
  const dealerLegal = getLegalWhistBids(st, 1);
  // sumOthers = 2, handSize = 2 => forbidden = 0
  assert(!dealerLegal.includes(0) && dealerLegal.includes(1) && dealerLegal.includes(2), 'Dealer cannot bid 0 (sum would equal 2)');

  // No 3 consecutive 0-bids
  st.players[2].consecutiveZeroBids = 2;
  st.bidTurnSeat = 2;
  st.dealerSeat = 1;
  st.phase = WH_PHASES.BIDDING;
  const noZero = getLegalWhistBids(st, 2);
  assert(!noZero.includes(0), 'Cannot bid 0 for a 3rd consecutive hand');
});

test('Compulsory trump & mandatory overtrumping legality', () => {
  const hand = [
    { id: '9H', rank: '9', suit: 'H', value: 9 },
    { id: 'KH', rank: 'K', suit: 'H', value: 13 },
    { id: 'AC', rank: 'A', suit: 'C', value: 14 },
  ];
  const trick = [
    { seatIndex: 0, card: { id: '10S', rank: '10', suit: 'S', value: 10 } },
    { seatIndex: 1, card: { id: 'JH', rank: 'J', suit: 'H', value: 11 } },
  ];
  // Void in Spades, Hearts is trump -> compulsory trump
  const comp = getLegalWhistCards(hand, trick, 'H', false);
  assert(comp.length === 2 && comp.includes('9H') && comp.includes('KH') && !comp.includes('AC'), 'Must play trump when void in led suit');

  // Mandatory overtrump -> must play KH (> JH), not 9H
  const over = getLegalWhistCards(hand, trick, 'H', true);
  assert(over.length === 1 && over[0] === 'KH', 'Mandatory overtrump restricts to KH');
});

test('Scoring (+5+bid / -|diff|), 5-streaks & privateBySeat Pe frunte masking', () => {
  const st = createWhistState({
    players: mkPlayers(3),
    scheduleType: 'quick',
    oneCardMode: 'forehead',
    streaks: 'standard',
    include1CardInStreaks: false,
    seed: 22,
  });
  // Hand 0 is 1-card Pe frunte
  const net = sanitizeWhistStateForNetwork(st);
  assert(net.privateBySeat['0'].hand[0].hidden === true, 'Own card masked on 1-card Pe frunte');
  assert(net.privateBySeat['0'].foreheadCards.length === 2, 'Sees 2 opponents forehead cards');
  assert(net.privateBySeat['0'].foreheadCards.every((fc) => fc.card && fc.card.rank), 'Opponent forehead cards have full rank/suit');

  // Play 1-card hand -> include1CardInStreaks is false so winStreak stays 0
  placeWhistBid(st, 1, 0);
  placeWhistBid(st, 2, 0);
  placeWhistBid(st, 0, 0); // sum = 0 != 1
  for (let i = 0; i < 3; i++) {
    const s = st.currentTurnSeat;
    playWhistCard(st, s, st.players[s].hand[0].id);
  }
  assert(st.phase === WH_PHASES.HAND_SCORE, '1-card hand scored');
  const exactWinner = st.players.find((p) => p.tricksWon === 0);
  assert(exactWinner.score === 5, 'Exact 0 bid scores +5');
  assert(exactWinner.winStreak === 0, '1-card hand ignored for streaks when include1CardInStreaks=false');

  // Simulate 5 consecutive wins on 2-card hands -> +10 Premiu
  exactWinner.winStreak = 4;
  st.handSize = 2;
  exactWinner.bid = 1;
  exactWinner.tricksWon = 1;
  // Trigger another hand score via playWhistCard on a 1-trick remaining state
  const stStreak = createWhistState({ players: mkPlayers(3), scheduleType: 'quick', streaks: 'standard', include1CardInStreaks: true, seed: 33 });
  stStreak.players[0].winStreak = 4;
  stStreak.players[0].bid = 0;
  stStreak.players[1].bid = 1;
  stStreak.players[2].bid = 1;
  stStreak.phase = WH_PHASES.PLAY_TRICK;
  stStreak.trumpSuit = 'S';
  stStreak.players[0].hand = [{ id: '9C', rank: '9', suit: 'C', value: 9 }];
  stStreak.players[1].hand = [{ id: 'AC', rank: 'A', suit: 'C', value: 14 }];
  stStreak.players[2].hand = [{ id: 'KC', rank: 'K', suit: 'C', value: 13 }];
  stStreak.currentTurnSeat = 0;
  playWhistCard(stStreak, 0, '9C');
  playWhistCard(stStreak, 1, 'AC');
  playWhistCard(stStreak, 2, 'KC');
  assert(stStreak.players[0].score === 15, `5-streak awards +5+0+10 = 15 (got ${stStreak.players[0].score})`);
  assert(stStreak.players[0].winStreak === 0, 'Win streak resets after Premiu');
});

test('Full 4-player Quick Whist AI Bot match completes with 0 errors', () => {
  const st = createWhistState({ players: mkPlayers(4, true), scheduleType: 'quick', oneCardMode: 'forehead', seed: 99 });
  let steps = 0;
  while (st.phase !== WH_PHASES.GAME_OVER && steps < 1500) {
    assert(stepWhistBot(st) === true, `Bot must make valid progress at phase ${st.phase}`);
    steps++;
  }
  assert(st.phase === WH_PHASES.GAME_OVER, `Whist AI match completed in ${steps} steps`);
  assert(st.scoreSheet.length === 15, 'Score sheet has all 15 Quick hands');
  assert(st.winners.length >= 1, 'Match has winner(s)');
});

log(`\nRomanian Whist Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
