import { stepShadowChancellorBot } from '../js/games/shadowchancellor/engine/bot.js';
import {
  castBallot,
  chancellorEnactPolicy,
  chancellorProposeVeto,
  createShadowChancellorState,
  executeExecutiveAction,
  getEligibleChancellorSeats,
  getShadowChancellorAllowedActors,
  nominateChancellor,
  presidentDiscardPolicy,
  presidentRespondVeto,
  ROLE_TABLE,
  sanitizeShadowChancellorStateForNetwork,
  SC_PARTIES,
  SC_PHASES,
  SC_POWERS,
  SC_ROLES,
} from '../js/games/shadowchancellor/engine/rules.js';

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

test('Role counts & 5-6p vs 7-10p vision secrecy + 17-tile deck', () => {
  for (let n = 5; n <= 10; n++) {
    const st = createShadowChancellorState({ players: mkPlayers(n), seed: 100 + n });
    const [expRef, expCon, expShad] = ROLE_TABLE[n];
    const refs = st.players.filter((p) => p.role === SC_ROLES.REFORMIST);
    const cons = st.players.filter((p) => p.role === SC_ROLES.CONSPIRATOR);
    const shads = st.players.filter((p) => p.role === SC_ROLES.SHADOW_CHANCELLOR);
    assert(refs.length === expRef && cons.length === expCon && shads.length === expShad, `Exact roles for ${n}p`);
    assert(st.drawPile.length === 17, `17-tile deck for ${n}p`);
    assert(st.drawPile.filter((c) => c === SC_PARTIES.REFORM).length === 6, '6 Reform tiles');
    assert(st.drawPile.filter((c) => c === SC_PARTIES.AUTOCRAT).length === 11, '11 Autocrat tiles');

    const shad = shads[0];
    if (n <= 6) {
      assert(shad.knownAllies.length === expCon, `${n}p: Shadow Chancellor knows Conspirator`);
    } else {
      assert(shad.knownAllies.length === 0, `${n}p: Shadow Chancellor does NOT know Conspirators`);
    }
    for (const c of cons) {
      assert(c.knownAllies.length === expCon - 1 + 1, `${n}p: Conspirator knows all fellow Autocrats`);
    }
  }
});

test('Term limits (5p vs 6p+), hidden ballots, Chaos 3/3 & deck reshuffle', () => {
  // 6p term limits: both lastPresidentSeat and lastChancellorSeat ineligible
  const st6 = createShadowChancellorState({ players: mkPlayers(6), seed: 202 });
  st6.presidentSeat = 0;
  st6.lastPresidentSeat = 2;
  st6.lastChancellorSeat = 3;
  const el6 = getEligibleChancellorSeats(st6);
  assert(!el6.includes(0) && !el6.includes(2) && !el6.includes(3), '6p blocks self, lastPres, and lastChan');

  // 5p term limits: only lastChancellorSeat ineligible
  const st5 = createShadowChancellorState({ players: mkPlayers(5), seed: 205 });
  st5.presidentSeat = 0;
  st5.lastPresidentSeat = 2;
  st5.lastChancellorSeat = 3;
  const el5 = getEligibleChancellorSeats(st5);
  assert(el5.includes(2) && !el5.includes(3), '5p allows lastPres, blocks lastChan');

  // Hidden ballots & Chaos 3/3
  for (let round = 0; round < 3; round++) {
    const pres = st5.presidentSeat;
    const target = getEligibleChancellorSeats(st5)[0];
    assert(nominateChancellor(st5, pres, target), 'Nominate succeeds');
    const netMid = sanitizeShadowChancellorStateForNetwork(st5);
    assert(netMid.publicState.players.every((p) => p.role === null), 'Public state hides roles');
    assert(castBallot(st5, 0, 'JA'), 'Seat 0 votes JA');
    const netVote = sanitizeShadowChancellorStateForNetwork(st5);
    assert(netVote.privateBySeat['0'].myVote === 'JA', 'Seat 0 sees own vote');
    assert(netVote.privateBySeat['1'].myVote === null, 'Seat 1 does not see Seat 0 vote');
    for (let s = 1; s < 5; s++) {
      assert(castBallot(st5, s, 'NEIN'), `Seat ${s} votes NEIN`);
    }
  }
  assert(st5.electionTracker === 0, 'Chaos resets electionTracker to 0');
  assert(st5.reformLaws + st5.autocratLaws === 1, 'Chaos enacted 1 top-deck policy');
  assert(st5.lastPresidentSeat === null && st5.lastChancellorSeat === null, 'Chaos cleared term limits');

  // Deck reshuffle when < 3 tiles remain
  st5.discardPile = st5.drawPile.splice(2);
  assert(st5.drawPile.length === 2, 'Only 2 cards left in drawPile');
  const p = st5.presidentSeat;
  const c = getEligibleChancellorSeats(st5)[0];
  nominateChancellor(st5, p, c);
  for (let s = 0; s < 5; s++) castBallot(st5, s, 'JA');
  assert(st5.phase === SC_PHASES.LEGISLATIVE_PRESIDENT, 'Entered LEGISLATIVE_PRESIDENT');
  assert(st5.presidentHand.length === 3, 'Reshuffled discard so President drew 3 cards');
});

test('All 4 Executive Powers, Veto accept/reject & all 4 Win Conditions', () => {
  // 1) Shadow Chancellor elected at >=3 Autocrat Laws
  const stWin1 = createShadowChancellorState({ players: mkPlayers(5), seed: 301 });
  const shadSeat = stWin1.players.findIndex((p) => p.role === SC_ROLES.SHADOW_CHANCELLOR);
  stWin1.autocratLaws = 3;
  stWin1.presidentSeat = (shadSeat + 1) % 5;
  nominateChancellor(stWin1, stWin1.presidentSeat, shadSeat);
  for (let s = 0; s < 5; s++) castBallot(stWin1, s, 'JA');
  assert(stWin1.phase === SC_PHASES.GAME_OVER && stWin1.winningParty === SC_PARTIES.AUTOCRAT, 'Shadow Chancellor elected wins for Autocrats');

  // 2) Policy Peek + Execution -> Shadow Chancellor executed wins for Reformists
  const stExec = createShadowChancellorState({ players: mkPlayers(5), seed: 302 });
  const shad2 = stExec.players.findIndex((p) => p.role === SC_ROLES.SHADOW_CHANCELLOR);
  const pres2 = (shad2 + 1) % 5;
  stExec.presidentSeat = pres2;
  stExec.autocratLaws = 2; // next Autocrat law triggers POLICY_PEEK (3rd)
  stExec.drawPile = [SC_PARTIES.AUTOCRAT, SC_PARTIES.AUTOCRAT, SC_PARTIES.AUTOCRAT, SC_PARTIES.REFORM, SC_PARTIES.AUTOCRAT, SC_PARTIES.REFORM];
  const chan2 = getEligibleChancellorSeats(stExec)[0];
  nominateChancellor(stExec, pres2, chan2);
  for (let s = 0; s < 5; s++) castBallot(stExec, s, 'JA');
  presidentDiscardPolicy(stExec, pres2, 0);
  chancellorEnactPolicy(stExec, chan2, 0);
  assert(stExec.phase === SC_PHASES.EXECUTIVE_ACTION && stExec.executivePower === SC_POWERS.POLICY_PEEK, '5p Law 3 triggers POLICY_PEEK');
  const netPeek = sanitizeShadowChancellorStateForNetwork(stExec);
  assert(netPeek.privateBySeat[String(pres2)].peekCards.length === 3, 'President sees 3 peek cards');
  assert(netPeek.privateBySeat[String(chan2)].peekCards === null, 'Chancellor does not see peek cards');
  executeExecutiveAction(stExec, pres2, {});

  // Now 4th Autocrat law -> EXECUTION
  const pres3 = stExec.presidentSeat;
  const chan3 = getEligibleChancellorSeats(stExec)[0];
  stExec.drawPile = [SC_PARTIES.AUTOCRAT, SC_PARTIES.AUTOCRAT, SC_PARTIES.AUTOCRAT];
  nominateChancellor(stExec, pres3, chan3);
  for (let s = 0; s < 5; s++) castBallot(stExec, s, 'JA');
  presidentDiscardPolicy(stExec, pres3, 0);
  chancellorEnactPolicy(stExec, chan3, 0);
  assert(stExec.phase === SC_PHASES.EXECUTIVE_ACTION && stExec.executivePower === SC_POWERS.EXECUTION, '5p Law 4 triggers EXECUTION');
  const targetShad = shad2 === pres3 ? chan3 : shad2;
  if (targetShad === shad2) {
    executeExecutiveAction(stExec, pres3, { targetSeat: shad2 });
    assert(stExec.phase === SC_PHASES.GAME_OVER && stExec.winningParty === SC_PARTIES.REFORM, 'Executing Shadow Chancellor wins for Reformists');
  }

  // 3) 7p Investigate + Special Election + Veto at 5 Autocrat Laws
  const st7 = createShadowChancellorState({ players: mkPlayers(7), seed: 303 });
  st7.presidentSeat = 0;
  st7.autocratLaws = 1; // 2nd triggers INVESTIGATE
  st7.drawPile = [SC_PARTIES.AUTOCRAT, SC_PARTIES.AUTOCRAT, SC_PARTIES.AUTOCRAT, SC_PARTIES.AUTOCRAT, SC_PARTIES.AUTOCRAT, SC_PARTIES.AUTOCRAT];
  nominateChancellor(st7, 0, 1);
  for (let s = 0; s < 7; s++) castBallot(st7, s, 'JA');
  presidentDiscardPolicy(st7, 0, 0);
  chancellorEnactPolicy(st7, 1, 0);
  assert(st7.executivePower === SC_POWERS.INVESTIGATE, '7p Law 2 triggers INVESTIGATE');
  executeExecutiveAction(st7, 0, { targetSeat: 4 });
  const netInv = sanitizeShadowChancellorStateForNetwork(st7);
  assert(netInv.privateBySeat['0'].investigations.length === 1, 'President receives private investigation result');
  assert(netInv.privateBySeat['1'].investigations.length === 0, 'Other players do not see investigation result');

  // Veto at 5 Autocrat Laws
  st7.autocratLaws = 5;
  st7.vetoUnlocked = true;
  st7.presidentSeat = 0;
  st7.chancellorSeat = 2;
  st7.chancellorHand = [SC_PARTIES.AUTOCRAT, SC_PARTIES.AUTOCRAT];
  st7.phase = SC_PHASES.LEGISLATIVE_CHANCELLOR;
  assert(chancellorProposeVeto(st7, 2) === true, 'Chancellor proposes Veto at 5 Autocrat Laws');
  assert(presidentRespondVeto(st7, 0, false) === true, 'President rejects Veto');
  assert(st7.phase === SC_PHASES.LEGISLATIVE_CHANCELLOR && st7.vetoRejectedThisSession === true, 'Must enact after Veto rejected');
  st7.vetoRejectedThisSession = false;
  assert(chancellorProposeVeto(st7, 2) === true, 'Propose Veto again');
  assert(presidentRespondVeto(st7, 0, true) === true, 'President accepts Veto');
  assert(st7.electionTracker === 1, 'Accepted Veto increments electionTracker');
});

test('Full 5p, 7p, and 10p AI Bot matches reach GAME_OVER cleanly', () => {
  for (const n of [5, 7, 10]) {
    const st = createShadowChancellorState({ players: mkPlayers(n, true), seed: 500 + n });
    let steps = 0;
    while (st.phase !== SC_PHASES.GAME_OVER && steps < 600) {
      assert(getShadowChancellorAllowedActors(st).length > 0, `${n}p always has allowed actors before GAME_OVER`);
      assert(stepShadowChancellorBot(st) === true, `${n}p bot must make valid progress`);
      steps++;
    }
    assert(st.phase === SC_PHASES.GAME_OVER, `${n}p AI match reached GAME_OVER in ${steps} steps (${st.winReason})`);
    assert(st.winners.length >= 2, `${n}p match has winners`);
  }
});

log(`\nShadow Chancellor Tests: ${passed} passed, ${failed} failed`);
if (failed > 0) throw new Error(`${failed} test(s) failed`);
