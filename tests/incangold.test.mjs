import { stepIncanGoldBot } from '../js/games/incangold/engine/bot.js';
import {
  createBaseTempleDeck,
  createIncanGoldState,
  IG_PHASES,
  sanitizeIncanGoldStateForNetwork,
  startNextExpedition,
  submitIncanDecision,
} from '../js/games/incangold/engine/rules.js';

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

test('30-card base deck + remainder splitting + solo-retreat Artifact claim + hidden decisions', () => {
  const base = createBaseTempleDeck();
  assert(base.length === 30, '30 base cards (15 Treasure + 15 Hazard)');

  const st = createIncanGoldState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    seed: 101,
  });
  // Force clean deterministic path: 11 Treasure + Artifact #1 (5G)
  st.players.forEach((p) => { p.pocket = 0; p.campChest = 0; p.inTemple = true; });
  st.revealedPath = [
    { card: { kind: 'TREASURE', value: 11 }, remainderGems: 2, claimed: false },
    { card: { kind: 'ARTIFACT', expeditionNum: 1, value: 5 }, remainderGems: 0, claimed: false },
  ];
  st.expeditionDeck = [{ uid: 't', kind: 'TREASURE', value: 7 }];

  assert(submitIncanDecision(st, 0, 'RETREAT') === true, 'Seat 0 locks RETREAT');
  const net = sanitizeIncanGoldStateForNetwork(st);
  assert(net.publicState.lockedSeats['0'] === true, 'Public state shows Seat 0 locked');
  assert(net.privateBySeat['0'].myDecision === 'RETREAT', 'Seat 0 sees own decision');
  assert(net.privateBySeat['1'].myDecision === null, 'Seat 1 cannot see Seat 0 decision');

  assert(submitIncanDecision(st, 1, 'STAY') === true, 'Seat 1 stays');
  assert(submitIncanDecision(st, 2, 'STAY') === true, 'Seat 2 stays -> resolves!');
  // Seat 0 retreated alone: got 2 remainder gems + 5 Artifact = 7 gems!
  assert(st.players[0].campChest === 7, `Expected Seat 0 campChest 7, got ${st.players[0].campChest}`);
});

test('2nd hazard collapses temple, wipes pockets & permanently removes 1 hazard copy', () => {
  const st = createIncanGoldState({
    players: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
    seed: 202,
  });
  st.activeHazards = { LAVA: 1 };
  st.players[0].pocket = 10;
  st.expeditionDeck = [{ uid: 'lava2', kind: 'HAZARD', hazardType: 'LAVA' }];
  const prevLavaCount = st.persistentDeck.filter((c) => c.hazardType === 'LAVA').length;
  assert(prevLavaCount === 3, 'Starts with 3 Lava copies');

  submitIncanDecision(st, 0, 'STAY');
  submitIncanDecision(st, 1, 'STAY');
  submitIncanDecision(st, 2, 'STAY');

  assert(st.collapsed === true, 'Temple collapsed on 2nd Lava');
  assert(st.players[0].pocket === 0, 'Pocket wiped on collapse');
  assert(st.phase === IG_PHASES.EXPEDITION_END, 'Expedition ended on collapse');
  const newLavaCount = st.persistentDeck.filter((c) => c.hazardType === 'LAVA').length;
  assert(newLavaCount === 2, '1 copy of Lava permanently removed from persistentDeck');
});

test('Full 5-expedition Incan Gold AI bot match reaches GAME_OVER', () => {
  const st = createIncanGoldState({
    players: [
      { name: 'Bot1', isBot: true },
      { name: 'Bot2', isBot: true },
      { name: 'Bot3', isBot: true },
      { name: 'Bot4', isBot: true },
    ],
    seed: 808,
  });
  let steps = 0;
  while (st.phase !== IG_PHASES.GAME_OVER && steps < 2000) {
    if (st.phase === IG_PHASES.EXPEDITION_END) startNextExpedition(st);
    else assert(stepIncanGoldBot(st) === true, 'Incan Gold bot must make a valid move');
    steps++;
  }
  assert(st.phase === IG_PHASES.GAME_OVER, 'Incan Gold match reaches GAME_OVER after 5 expeditions');
  assert(st.expedition === 5, 'Played all 5 expeditions');
  assert(st.winners.length >= 1, 'At least 1 winner');
});

log(`\nIncan Gold Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
