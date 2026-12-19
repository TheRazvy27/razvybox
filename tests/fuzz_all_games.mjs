import assert from 'node:assert/strict';

import { stepAzulBot } from '../js/games/azul/engine/bot.js';
import { createAzulState, sanitizeAzulStateForNetwork } from '../js/games/azul/engine/rules.js';
import { stepBot as stepCarcBot } from '../js/games/carcassonne/engine/bot.js';
import { createGameState as createCarcState, PHASES as CARC_PHASES, sanitizeStateForNetwork as sanitizeCarc } from '../js/games/carcassonne/engine/rules.js';
import { stepCartographersBot } from '../js/games/cartographers/engine/bot.js';
import { createCartographersState, CRT_PHASES, sanitizeCartographersStateForNetwork } from '../js/games/cartographers/engine/rules.js';
import { stepCoupBot } from '../js/games/coup/engine/bot.js';
import { COUP_PHASES, createCoupState, sanitizeCoupStateForNetwork } from '../js/games/coup/engine/rules.js';
import { stepDeepSeaBot } from '../js/games/deepsea/engine/bot.js';
import { createDeepSeaState, DSA_PHASES, sanitizeDeepSeaStateForNetwork, startNextDeepSeaRound } from '../js/games/deepsea/engine/rules.js';
import { stepHanabiBot } from '../js/games/hanabi/engine/bot.js';
import { createHanabiState, HAN_PHASES, sanitizeHanabiStateForNetwork } from '../js/games/hanabi/engine/rules.js';
import { stepIncanGoldBot } from '../js/games/incangold/engine/bot.js';
import { createIncanGoldState, IG_PHASES, sanitizeIncanGoldStateForNetwork, startNextExpedition } from '../js/games/incangold/engine/rules.js';
import { stepLoveLetterBot } from '../js/games/loveletter/engine/bot.js';
import { createLoveLetterState, LL_PHASES, sanitizeLoveLetterStateForNetwork, startNextLoveLetterRound } from '../js/games/loveletter/engine/rules.js';
import { stepSaboteurBot } from '../js/games/saboteur/engine/bot.js';
import { createSaboteurState, SAB_PHASES, sanitizeSaboteurStateForNetwork, startNextRound as startNextSabRound } from '../js/games/saboteur/engine/rules.js';
import { stepScoutBot } from '../js/games/scout/engine/bot.js';
import { createScoutState, sanitizeScoutStateForNetwork, SCT_PHASES, startNextScoutRound } from '../js/games/scout/engine/rules.js';
import { stepShadowChancellorBot } from '../js/games/shadowchancellor/engine/bot.js';
import { createShadowChancellorState, sanitizeShadowChancellorStateForNetwork, SC_PHASES } from '../js/games/shadowchancellor/engine/rules.js';
import { stepSignalIntruderBot } from '../js/games/signalintruder/engine/bot.js';
import { createSignalIntruderState, expireTimerToFinalVote, sanitizeSignalIntruderStateForNetwork, SI_PHASES, startNextSignalRound } from '../js/games/signalintruder/engine/rules.js';
import { stepSkullBot } from '../js/games/skull/engine/bot.js';
import { createSkullState, getSkullAllowedActors, sanitizeSkullStateForNetwork, SKL_PHASES, startNextSkullRound } from '../js/games/skull/engine/rules.js';
import { stepSplendorBot } from '../js/games/splendor/engine/bot.js';
import { createSplendorState, sanitizeSplendorStateForNetwork, SPL_PHASES } from '../js/games/splendor/engine/rules.js';
import { stepWavelengthBot } from '../js/games/wavelength/engine/bot.js';
import { createWavelengthState, sanitizeWavelengthStateForNetwork, startNextWavelengthRound, WL_PHASES } from '../js/games/wavelength/engine/rules.js';
import { stepWhistBot } from '../js/games/whist/engine/bot.js';
import { createWhistState, sanitizeWhistStateForNetwork, WH_PHASES } from '../js/games/whist/engine/rules.js';

function mkPlayers(n, extra = {}) {
  return Array.from({ length: n }, (_, i) => ({
    name: `Bot${i + 1}`,
    isBot: true,
    colorIndex: i % 8,
    team: i % 2,
    ...extra,
  }));
}

function assertNoNaN(players, scoreField, label) {
  for (const p of players) {
    const val = p[scoreField];
    if (val !== undefined) {
      assert.ok(typeof val === 'number' && Number.isFinite(val), `${label}: NaN/non-finite ${scoreField} on ${p.name}: ${val}`);
    }
  }
}

const results = [];
function fuzz(name, fn) {
  const t0 = Date.now();
  fn();
  const ms = Date.now() - t0;
  results.push({ name, ms });
  console.log(`PASS: ${name} (${ms}ms)`);
}

// 1. Carcassonne (2p Base, 4p mid, 6p ALL expansions + Abbot)
fuzz('Carcassonne 2p / 4p / 6p (all expansions + Abbot)', () => {
  for (const [n, allExp] of [[2, false], [4, false], [6, true]]) {
    const st = createCarcState({
      seed: `fuzz-carc-${n}`,
      players: mkPlayers(n),
      expansions: {
        abbot: true,
        river: allExp,
        innsCathedrals: allExp,
        tradersBuilders: allExp,
        princessDragon: allExp,
        tower: allExp,
        abbeyMayor: allExp,
        anniversary20: allExp,
      },
    });
    let steps = 0;
    while (st.phase !== CARC_PHASES.GAME_OVER && steps < 4000) {
      assert.ok(stepCarcBot(st), `Carc ${n}p stalled at step ${steps} phase=${st.phase}`);
      if (steps === 15) {
        const net = sanitizeCarc(st);
        assert.equal(net.mainDeck.length, 0, 'Carc sanitize strips mainDeck');
      }
      steps++;
    }
    assert.equal(st.phase, CARC_PHASES.GAME_OVER, `Carc ${n}p did not reach GAME_OVER`);
    assertNoNaN(st.players, 'score', `Carc ${n}p`);
  }
});

// 2. Saboteur (3p Base, 7p Base, 12p Saboteur 2)
fuzz('Saboteur 3p / 7p Base & 12p Saboteur 2', () => {
  for (const [n, sab2] of [[3, false], [7, false], [12, true]]) {
    const st = createSaboteurState({ players: mkPlayers(n), saboteur2: sab2, seed: 100 + n });
    let steps = 0;
    while (st.phase !== SAB_PHASES.GAME_OVER && steps < 2500) {
      if (st.phase === SAB_PHASES.ROUND_END) {
        startNextSabRound(st);
      } else {
        assert.ok(stepSaboteurBot(st), `Saboteur ${n}p stalled at step ${steps}`);
      }
      if (steps === 10) {
        const net = sanitizeSaboteurStateForNetwork(st);
        assert.ok(net.publicState.players.every((p) => !p.role && !p.hand), 'Saboteur publicState hides roles/hands');
      }
      steps++;
    }
    assert.equal(st.phase, SAB_PHASES.GAME_OVER, `Saboteur ${n}p did not finish`);
    assertNoNaN(st.players, 'gold', `Saboteur ${n}p`);
  }
});

// 3. Love Letter (2p Classic, 4p Classic, 6p Expanded)
fuzz('Love Letter 2p / 4p Classic & 6p Expanded', () => {
  for (const [n, expanded] of [[2, false], [4, false], [6, true]]) {
    const st = createLoveLetterState({ players: mkPlayers(n), expanded, seed: 200 + n });
    let steps = 0;
    while (st.phase !== LL_PHASES.GAME_OVER && steps < 2000) {
      if (st.phase === LL_PHASES.ROUND_END) startNextLoveLetterRound(st);
      else assert.ok(stepLoveLetterBot(st), `LoveLetter ${n}p stalled`);
      if (steps === 5) {
        const net = sanitizeLoveLetterStateForNetwork(st);
        assert.ok(net.privateBySeat['0'] && net.publicState.players.every((p) => !p.hand), 'LL private isolation');
      }
      steps++;
    }
    assert.equal(st.phase, LL_PHASES.GAME_OVER, `LL ${n}p did not finish`);
    assertNoNaN(st.players, 'tokens', `LL ${n}p`);
  }
});

// 4. Skull (3p, 4p, 6p)
fuzz('Skull 3p / 4p / 6p', () => {
  for (const n of [3, 4, 6]) {
    const st = createSkullState({ players: mkPlayers(n), seed: 300 + n });
    let steps = 0;
    while (st.phase !== SKL_PHASES.GAME_OVER && steps < 2000) {
      if (st.phase === SKL_PHASES.ROUND_END) {
        startNextSkullRound(st);
      } else {
        const allowed = getSkullAllowedActors(st);
        assert.ok(allowed.length > 0 && stepSkullBot(st, allowed[0]), `Skull ${n}p stalled`);
      }
      if (steps === 5) {
        const net = sanitizeSkullStateForNetwork(st);
        assert.ok(net.privateBySeat['0'] && net.publicState.players.every((p) => !p.hand), 'Skull private isolation');
      }
      steps++;
    }
    assert.equal(st.phase, SKL_PHASES.GAME_OVER, `Skull ${n}p did not finish`);
    assertNoNaN(st.players, 'points', `Skull ${n}p`);
  }
});

// 5. Coup (2p, 4p, 6p)
fuzz('Coup 2p / 4p / 6p', () => {
  for (const n of [2, 4, 6]) {
    const st = createCoupState({ players: mkPlayers(n), seed: 400 + n });
    let steps = 0;
    while (st.phase !== COUP_PHASES.GAME_OVER && steps < 2000) {
      assert.ok(stepCoupBot(st), `Coup ${n}p stalled at phase ${st.phase}`);
      if (steps === 6) {
        const net = sanitizeCoupStateForNetwork(st);
        assert.ok(net.privateBySeat['0']?.influence, 'Coup private influence isolated');
      }
      steps++;
    }
    assert.equal(st.phase, COUP_PHASES.GAME_OVER, `Coup ${n}p did not finish`);
    assertNoNaN(st.players, 'coins', `Coup ${n}p`);
  }
});

// 6. Azul (2p, 3p, 4p)
fuzz('Azul 2p / 3p / 4p', () => {
  for (const n of [2, 3, 4]) {
    const st = createAzulState({ players: mkPlayers(n), seed: 500 + n });
    let steps = 0;
    while (st.phase !== 'GAME_OVER' && steps < 2000) {
      assert.ok(stepAzulBot(st), `Azul ${n}p stalled`);
      if (steps === 5) sanitizeAzulStateForNetwork(st);
      steps++;
    }
    assert.equal(st.phase, 'GAME_OVER', `Azul ${n}p did not finish`);
    assertNoNaN(st.players, 'score', `Azul ${n}p`);
  }
});

// 7. Deep Sea Adventure (2p, 4p, 6p)
fuzz('Deep Sea Adventure 2p / 4p / 6p', () => {
  for (const n of [2, 4, 6]) {
    const st = createDeepSeaState({ players: mkPlayers(n), seed: 600 + n });
    let steps = 0;
    while (st.phase !== DSA_PHASES.GAME_OVER && steps < 2000) {
      if (st.phase === DSA_PHASES.ROUND_END) startNextDeepSeaRound(st);
      else assert.ok(stepDeepSeaBot(st), `DSA ${n}p stalled`);
      if (steps === 6) sanitizeDeepSeaStateForNetwork(st);
      steps++;
    }
    assert.equal(st.phase, DSA_PHASES.GAME_OVER, `DSA ${n}p did not finish`);
    assertNoNaN(st.players, 'bankedScore', `DSA ${n}p`);
  }
});

// 8. Wavelength (2p Co-op, 6p Team, 12p Team RO)
fuzz('Wavelength 2p Co-op / 6p Team / 12p Team RO', () => {
  for (const [n, mode, lang] of [[2, 'COOP', 'en'], [6, 'TEAM', 'en'], [12, 'TEAM', 'ro']]) {
    const st = createWavelengthState({ players: mkPlayers(n), mode, wordLanguage: lang, seed: 700 + n });
    let steps = 0;
    while (st.phase !== WL_PHASES.GAME_OVER && steps < 1000) {
      if (st.phase === WL_PHASES.REVEAL) startNextWavelengthRound(st);
      else assert.ok(stepWavelengthBot(st), `WL ${n}p stalled`);
      if (steps === 2) {
        const net = sanitizeWavelengthStateForNetwork(st);
        if (st.phase === WL_PHASES.PSYCHIC_CLUE) assert.equal(net.publicState.targetCenter, null);
      }
      steps++;
    }
    assert.equal(st.phase, WL_PHASES.GAME_OVER, `WL ${n}p did not finish`);
  }
});

// 9. Incan Gold (3p, 5p, 8p)
fuzz('Incan Gold 3p / 5p / 8p', () => {
  for (const n of [3, 5, 8]) {
    const st = createIncanGoldState({ players: mkPlayers(n), seed: 800 + n });
    let steps = 0;
    while (st.phase !== IG_PHASES.GAME_OVER && steps < 2500) {
      if (st.phase === IG_PHASES.EXPEDITION_END) startNextExpedition(st);
      else assert.ok(stepIncanGoldBot(st), `IG ${n}p stalled`);
      if (steps === 4) sanitizeIncanGoldStateForNetwork(st);
      steps++;
    }
    assert.equal(st.phase, IG_PHASES.GAME_OVER, `IG ${n}p did not finish`);
    assertNoNaN(st.players, 'tentGems', `IG ${n}p`);
  }
});

// 10. Hanabi (2p Classic, 4p Classic, 5p Rainbow)
fuzz('Hanabi 2p / 4p Classic & 5p Rainbow', () => {
  for (const [n, rainbow] of [[2, false], [4, false], [5, true]]) {
    const st = createHanabiState({ players: mkPlayers(n), rainbow, seed: 900 + n });
    let steps = 0;
    while (st.phase !== HAN_PHASES.GAME_OVER && steps < 1000) {
      assert.ok(stepHanabiBot(st), `Hanabi ${n}p stalled`);
      if (steps === 3) {
        const net = sanitizeHanabiStateForNetwork(st);
        assert.ok(net.privateBySeat['0'].hands['0'].every((c) => c.color === undefined && c.number === undefined), 'Hanabi self-hand masked');
      }
      steps++;
    }
    assert.equal(st.phase, HAN_PHASES.GAME_OVER, `Hanabi ${n}p did not finish`);
  }
});

// 11. Scout (2p, 4p, 5p)
fuzz('Scout 2p / 4p / 5p', () => {
  for (const n of [2, 4, 5]) {
    const st = createScoutState({ players: mkPlayers(n), seed: 1000 + n });
    let steps = 0;
    while (st.phase !== SCT_PHASES.GAME_OVER && steps < 2500) {
      if (st.phase === SCT_PHASES.ROUND_END) startNextScoutRound(st);
      else assert.ok(stepScoutBot(st), `Scout ${n}p stalled`);
      if (steps === 5) sanitizeScoutStateForNetwork(st);
      steps++;
    }
    assert.equal(st.phase, SCT_PHASES.GAME_OVER, `Scout ${n}p did not finish`);
    assertNoNaN(st.players, 'score', `Scout ${n}p`);
  }
});

// 12. Splendor (2p, 3p, 4p)
fuzz('Splendor 2p / 3p / 4p', () => {
  for (const n of [2, 3, 4]) {
    const st = createSplendorState({ players: mkPlayers(n), seed: 1100 + n });
    let steps = 0;
    while (st.phase !== SPL_PHASES.GAME_OVER && steps < 1500) {
      assert.ok(stepSplendorBot(st), `Splendor ${n}p stalled`);
      if (steps === 5) sanitizeSplendorStateForNetwork(st);
      steps++;
    }
    assert.equal(st.phase, SPL_PHASES.GAME_OVER, `Splendor ${n}p did not finish`);
    assertNoNaN(st.players, 'points', `Splendor ${n}p`);
  }
});

// 13. Cartographers (1p, 5p, 10p)
fuzz('Cartographers 1p / 5p / 10p', () => {
  for (const n of [1, 5, 10]) {
    const st = createCartographersState({ players: mkPlayers(n), seed: 1200 + n });
    let steps = 0;
    while (st.phase !== CRT_PHASES.GAME_OVER && steps < 3000) {
      assert.ok(stepCartographersBot(st), `Cartographers ${n}p stalled`);
      if (steps === 5) sanitizeCartographersStateForNetwork(st);
      steps++;
    }
    assert.equal(st.phase, CRT_PHASES.GAME_OVER, `Cartographers ${n}p did not finish`);
    assertNoNaN(st.players, 'totalScore', `Cartographers ${n}p`);
  }
});

// 14. Shadow Chancellor (5p, 7p, 10p)
fuzz('Shadow Chancellor 5p / 7p / 10p', () => {
  for (const n of [5, 7, 10]) {
    const st = createShadowChancellorState({ players: mkPlayers(n), seed: 1300 + n });
    let steps = 0;
    while (st.phase !== SC_PHASES.GAME_OVER && steps < 1500) {
      assert.ok(stepShadowChancellorBot(st), `SC ${n}p stalled`);
      if (steps === 4) {
        const net = sanitizeShadowChancellorStateForNetwork(st);
        if (st.phase !== SC_PHASES.GAME_OVER) assert.ok(net.publicState.players.every((p) => p.role === null));
      }
      steps++;
    }
    assert.equal(st.phase, SC_PHASES.GAME_OVER, `SC ${n}p did not finish`);
  }
});

// 15. Signal Intruder (3p, 7p 2-Intruder, 10p + TV Stage RO)
fuzz('Signal Intruder 3p / 7p (2 Intruders) / 10p + TV Stage RO', () => {
  for (const [n, tv, ic, lang] of [[3, false, 1, 'en'], [7, false, 2, 'en'], [10, true, 2, 'ro']]) {
    const pls = tv ? [{ seatIndex: 0, name: 'TV', isTvStage: true }, ...mkPlayers(n).map((p, i) => ({ ...p, seatIndex: i + 1 }))] : mkPlayers(n);
    const st = createSignalIntruderState({ players: pls, maxRounds: 3, intruderCount: ic, wordLang: lang, tvStageMode: tv, seed: 1400 + n, nowMs: 1000 });
    let clock = 1000;
    let steps = 0;
    while (st.phase !== SI_PHASES.GAME_OVER && steps < 1000) {
      if (st.phase === SI_PHASES.REVEAL) {
        startNextSignalRound(st, clock);
      } else if (st.phase === SI_PHASES.INTERROGATION) {
        clock += 60000;
        if (st.roundDeadlineMs && clock >= st.roundDeadlineMs) expireTimerToFinalVote(st);
        else stepSignalIntruderBot(st, clock);
      } else {
        assert.ok(stepSignalIntruderBot(st, clock), `SI ${n}p stalled`);
      }
      if (steps === 2 && tv) {
        const net = sanitizeSignalIntruderStateForNetwork(st);
        assert.equal(net.privateBySeat['0'], null, 'TV Stage receives null privateState');
      }
      steps++;
    }
    assert.equal(st.phase, SI_PHASES.GAME_OVER, `SI ${n}p did not finish`);
    assertNoNaN(st.players, 'score', `SI ${n}p`);
  }
});

// 16. Romanian Whist (3p Quick, 4p 8-1-8, 6p 1-8-1 Pe frunte + overtrump + no3zero)
fuzz('Romanian Whist 3p Quick / 4p 8-1-8 / 6p 1-8-1 Pe frunte', () => {
  for (const [n, sched, over, no3] of [[3, 'quick', false, false], [4, '8-1-8', true, false], [6, '1-8-1', true, true]]) {
    const st = createWhistState({
      players: mkPlayers(n),
      scheduleType: sched,
      oneCardMode: 'forehead',
      streaks: 'standard',
      mandatoryOvertrump: over,
      noThreeZeroBids: no3,
      seed: 1500 + n,
    });
    let steps = 0;
    while (st.phase !== WH_PHASES.GAME_OVER && steps < 6000) {
      assert.ok(stepWhistBot(st), `Whist ${n}p stalled at phase ${st.phase}`);
      if (steps === 2 && st.handSize === 1) {
        const net = sanitizeWhistStateForNetwork(st);
        assert.equal(net.privateBySeat['0'].hand[0].hidden, true, 'Whist Pe frunte masks own card');
        assert.equal(net.privateBySeat['0'].foreheadCards.length, n - 1, 'Whist Pe frunte shows N-1 opponent cards');
      }
      steps++;
    }
    assert.equal(st.phase, WH_PHASES.GAME_OVER, `Whist ${n}p did not finish`);
    assertNoNaN(st.players, 'score', `Whist ${n}p`);
  }
});

console.log(`\n=== FULL-MATCH FUZZER COMPLETE: ${results.length}/16 GAMES (48 FULL MATCHES) PASSED ===`);
