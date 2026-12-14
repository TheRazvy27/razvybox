import { SIGNAL_LOCATIONS } from '../js/games/signalintruder/data/locations.js';
import { stepSignalIntruderBot } from '../js/games/signalintruder/engine/bot.js';
import {
  accusePlayer,
  castFinalVote,
  createSignalIntruderState,
  expireTimerToFinalVote,
  getSignalIntruderAllowedActors,
  sanitizeSignalIntruderStateForNetwork,
  SI_PHASES,
  startNextSignalRound,
  submitIntruderGuess,
  voteAccusation,
} from '../js/games/signalintruder/engine/rules.js';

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

function mkPlayers(n, bots = false, tv = false) {
  const arr = [];
  if (tv) arr.push({ seatIndex: 0, name: 'TV STAGE', isTvStage: true });
  for (let i = 0; i < n; i++) {
    arr.push({ seatIndex: tv ? i + 1 : i, name: `P${i + 1}`, isBot: bots });
  }
  return arr;
}

test('30 bilingual locations (EN & RO) with 7-10 roles each', () => {
  assert(SIGNAL_LOCATIONS.length === 30, `Expected 30 locations, got ${SIGNAL_LOCATIONS.length}`);
  const ids = new Set();
  for (const loc of SIGNAL_LOCATIONS) {
    assert(loc.id && !ids.has(loc.id), `Unique id for ${loc.id}`);
    ids.add(loc.id);
    assert(loc.en?.name && loc.ro?.name, `EN/RO names for ${loc.id}`);
    assert(loc.en.roles.length >= 7 && loc.en.roles.length <= 10, `EN 7-10 roles for ${loc.id}`);
    assert(loc.ro.roles.length >= 7 && loc.ro.roles.length <= 10, `RO 7-10 roles for ${loc.id}`);
  }
});

test('Strict privateBySeat isolation for Agents, Intruder & TV Stage (null)', () => {
  const st = createSignalIntruderState({
    players: mkPlayers(5, false, true),
    wordLang: 'ro',
    tvStageMode: true,
    seed: 101,
    nowMs: 100000,
  });
  const net = sanitizeSignalIntruderStateForNetwork(st);
  assert(net.publicState.wordLang === 'ro', 'wordLang synced as ro');
  assert(net.publicState.players.every((p) => p.isIntruder === null && p.roleName === null), 'Public hides roles');
  assert(net.privateBySeat['0'] === null, 'TV Stage seat 0 receives null privateState');

  const intruder = st.players.find((p) => p.isIntruder);
  const agent = st.players.find((p) => !p.isIntruder && !p.isTvStage);
  const privIntr = net.privateBySeat[String(intruder.seatIndex)];
  const privAgent = net.privateBySeat[String(agent.seatIndex)];

  assert(privIntr.isIntruder === true && privIntr.locationId === null, 'Intruder sees no location');
  assert(privIntr.roleName === 'INTRUS', 'RO Intruder role label is INTRUS');
  assert(privAgent.isIntruder === false && privAgent.locationId === st.secretLocationId, 'Agent sees secret location');
  assert(privAgent.roleName && privAgent.roleName !== 'INTRUS', 'Agent sees RO role');

  // 7p allows 2 Intruders; 5p clamps to 1
  const st7 = createSignalIntruderState({ players: mkPlayers(7), intruderCount: 2, seed: 77 });
  assert(st7.players.filter((p) => p.isIntruder).length === 2, '7p allows 2 Intruders');
});

test('Accusation vote (unanimous vs failed + clock pause/resume) & Intruder guess', () => {
  const st = createSignalIntruderState({ players: mkPlayers(4), maxRounds: 3, roundDurationMin: 5, seed: 202, nowMs: 10000 });
  const intruder = st.players.find((p) => p.isIntruder);
  const agents = st.players.filter((p) => !p.isIntruder);

  // Accuse agent[1], non-unanimous -> clock pauses then resumes
  assert(accusePlayer(st, agents[0].seatIndex, agents[1].seatIndex, 20000), 'Accuse starts vote');
  assert(st.phase === SI_PHASES.ACCUSATION_VOTE && st.pausedRemainingMs > 0, 'Clock paused during vote');
  assert(voteAccusation(st, agents[0].seatIndex, 'GUILTY', 25000), 'Vote 1');
  assert(voteAccusation(st, intruder.seatIndex, 'INNOCENT', 26000), 'Vote 2');
  assert(voteAccusation(st, agents[2].seatIndex, 'GUILTY', 27000), 'Vote 3');
  assert(st.phase === SI_PHASES.INTERROGATION && st.pausedRemainingMs === null && st.roundDeadlineMs > 27000, 'Non-unanimous vote resumes clock');

  // Now unanimous GUILTY on Intruder -> Agents win (+2 accuser, +1 other agents)
  assert(accusePlayer(st, agents[1].seatIndex, intruder.seatIndex, 30000), 'Accuse intruder');
  for (const p of agents) assert(voteAccusation(st, p.seatIndex, 'GUILTY', 31000), 'Unanimous GUILTY');
  assert(st.phase === SI_PHASES.REVEAL && st.reveal.agentsWon === true, 'Agents win round');
  assert(agents[1].score === 2 && agents[0].score === 1, 'Accuser +2, other agents +1');

  // Round 2: Intruder guesses correct location -> +4 pts
  assert(startNextSignalRound(st, 40000), 'Round 2 starts');
  const intr2 = st.players.find((p) => p.isIntruder);
  assert(submitIntruderGuess(st, intr2.seatIndex, st.secretLocationId), 'Intruder guesses exact location');
  assert(st.phase === SI_PHASES.REVEAL && st.reveal.agentsWon === false, 'Intruder wins round');
  assert(st.reveal.scoreDeltas[intr2.seatIndex] === 4, 'Intruder gets +4 pts');
});

test('Timer expiry FINAL_VOTE & full 3-round AI bot match', () => {
  const st = createSignalIntruderState({ players: mkPlayers(4), maxRounds: 1, seed: 303, nowMs: 1000 });
  const intruder = st.players.find((p) => p.isIntruder);
  const agents = st.players.filter((p) => !p.isIntruder);

  assert(expireTimerToFinalVote(st), 'Timer expires to FINAL_VOTE');
  // Majority votes for Intruder -> Agents win
  for (const a of agents) assert(castFinalVote(st, a.seatIndex, intruder.seatIndex), 'Agent votes intruder');
  assert(castFinalVote(st, intruder.seatIndex, agents[0].seatIndex), 'Intruder votes agent');
  assert(st.phase === SI_PHASES.REVEAL && st.reveal.agentsWon === true, 'Final vote catches Intruder');
  assert(startNextSignalRound(st), '1-round match finishes into GAME_OVER');
  assert(st.phase === SI_PHASES.GAME_OVER && st.winners.length >= 1, 'Match has winners');

  // Full 3-round AI bot match in RO
  const botSt = createSignalIntruderState({ players: mkPlayers(5, true), maxRounds: 3, wordLang: 'ro', seed: 404, nowMs: 1000 });
  let clockMs = 1000;
  let guard = 0;
  while (botSt.phase !== SI_PHASES.GAME_OVER && guard < 300) {
    if (botSt.phase === SI_PHASES.REVEAL) {
      startNextSignalRound(botSt, clockMs);
    } else if (botSt.phase === SI_PHASES.INTERROGATION) {
      clockMs += 60000;
      if (botSt.roundDeadlineMs && clockMs >= botSt.roundDeadlineMs) {
        expireTimerToFinalVote(botSt);
      } else {
        stepSignalIntruderBot(botSt, clockMs);
      }
    } else {
      assert(getSignalIntruderAllowedActors(botSt).length > 0, 'Allowed actors exist in voting');
      assert(stepSignalIntruderBot(botSt, clockMs) === true, 'Bot makes valid vote');
    }
    guard++;
  }
  assert(botSt.phase === SI_PHASES.GAME_OVER, 'Full 3-round RO AI match reaches GAME_OVER');
});

log(`\nSignal Intruder Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
