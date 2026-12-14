import { WAVELENGTH_SPECTRUMS, WAVELENGTH_SPECTRUMS_RO } from '../js/games/wavelength/data/spectrums.js';
import { stepWavelengthBot } from '../js/games/wavelength/engine/bot.js';
import {
  createWavelengthState,
  lockInDial,
  rerollSpectrum,
  sanitizeWavelengthStateForNetwork,
  scoreWavelengthDial,
  startNextWavelengthRound,
  submitPsychicClue,
  voteLeftRight,
  WL_PHASES,
} from '../js/games/wavelength/engine/rules.js';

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

test('100+ Spectrums & exact dial scoring', () => {
  assert(WAVELENGTH_SPECTRUMS.length >= 100, `Expected >= 100 spectrums, got ${WAVELENGTH_SPECTRUMS.length}`);
  assert(scoreWavelengthDial(50, 50) === 4, 'Exact center = 4');
  assert(scoreWavelengthDial(53, 50) === 4, 'Diff 3 = 4');
  assert(scoreWavelengthDial(54, 50) === 3, 'Diff 4 = 3');
  assert(scoreWavelengthDial(59, 50) === 3, 'Diff 9 = 3');
  assert(scoreWavelengthDial(65, 50) === 2, 'Diff 15 = 2');
  assert(scoreWavelengthDial(66, 50) === 0, 'Diff 16 = 0');
});

test('Psychic target secrecy, Opponent Left/Right +1 bonus & Catch-Up bonus turn', () => {
  const st = createWavelengthState({
    players: [
      { name: 'A', team: 0 },
      { name: 'B', team: 1 },
      { name: 'C', team: 0 },
      { name: 'D', team: 1 },
    ],
    mode: 'TEAM',
    seed: 101,
  });
  st.targetCenter = 70;
  const netHidden = sanitizeWavelengthStateForNetwork(st);
  assert(netHidden.publicState.targetCenter === null, 'Public state hides targetCenter');
  assert(netHidden.privateBySeat['0'].targetCenter === 70, 'Psychic receives targetCenter');
  assert(netHidden.privateBySeat['1'].targetCenter === null, 'Other seats do not receive targetCenter');

  assert(rerollSpectrum(st, 0) === true, 'Psychic can reroll once');
  assert(rerollSpectrum(st, 0) === false, 'Cannot reroll twice');
  assert(submitPsychicClue(st, 0, 'Warmish') === true, 'Psychic submits clue');
  assert(lockInDial(st, 2, 60) === true, 'Teammate locks dial at 60 (diff 10 -> 2 pts)');
  assert(st.phase === WL_PHASES.OPPONENT_LEFTRIGHT, 'Enters OPPONENT_LEFTRIGHT');
  assert(voteLeftRight(st, 1, 'RIGHT') === true, 'Opponent votes RIGHT (correct -> +1 bonus)');
  assert(st.teamScores[0] === 2 && st.teamScores[1] === 1, 'Scores: Team 0 = 2, Team 1 = 1');

  // Catch-up rule: Team 1 is behind (1 vs 7), scores 4-pt bullseye -> gets immediate bonus turn!
  startNextWavelengthRound(st);
  st.teamScores[0] = 7;
  st.teamScores[1] = 1;
  st.targetCenter = 40;
  submitPsychicClue(st, st.psychicSeat, 'Exact');
  lockInDial(st, st.players.find((p) => p.team === 1 && p.id !== st.psychicSeat).id, 40);
  voteLeftRight(st, 0, 'LEFT');
  assert(st.teamScores[1] === 5, 'Team 1 scored 4 (now 5 vs 7)');
  assert(st.catchUpBonusTurn === true, 'Catch-up rule triggered while still behind');
  startNextWavelengthRound(st);
  assert(st.activeTeam === 1, 'Team 1 takes bonus turn');
});

test('Full 4-player Team Wavelength AI bot match reaches GAME_OVER', () => {
  const st = createWavelengthState({
    players: [
      { name: 'Bot1', isBot: true, team: 0 },
      { name: 'Bot2', isBot: true, team: 1 },
      { name: 'Bot3', isBot: true, team: 0 },
      { name: 'Bot4', isBot: true, team: 1 },
    ],
    mode: 'TEAM',
    seed: 404,
  });
  let steps = 0;
  while (st.phase !== WL_PHASES.GAME_OVER && steps < 500) {
    if (st.phase === WL_PHASES.REVEAL) startNextWavelengthRound(st);
    else assert(stepWavelengthBot(st) === true, 'Wavelength bot must make a valid move');
    steps++;
  }
  assert(st.phase === WL_PHASES.GAME_OVER, 'Wavelength match reaches GAME_OVER');
  assert(st.winners.length >= 2, 'Winning team has winners');
});

test('Romanian spectrum deck & synchronized wordLanguage', () => {
  assert(WAVELENGTH_SPECTRUMS_RO.length >= 100, `Expected >= 100 RO spectrums, got ${WAVELENGTH_SPECTRUMS_RO.length}`);
  const st = createWavelengthState({
    players: [
      { name: 'Ana', team: 0 },
      { name: 'Mihai', team: 1 },
    ],
    mode: 'COOP',
    wordLanguage: 'ro',
    seed: 77,
  });
  assert(st.wordLanguage === 'ro', 'State stores wordLanguage = ro');
  const roSet = new Set(WAVELENGTH_SPECTRUMS_RO.map(([l, r]) => `${l}::${r}`));
  assert(roSet.has(`${st.spectrum.left}::${st.spectrum.right}`), 'Drawn spectrum comes from WAVELENGTH_SPECTRUMS_RO');
  const net = sanitizeWavelengthStateForNetwork(st);
  assert(net.publicState.wordLanguage === 'ro', 'publicState preserves wordLanguage = ro');
});

log(`\nWavelength Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
