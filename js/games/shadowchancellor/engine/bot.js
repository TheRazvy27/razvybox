import {
  executeShadowChancellorAction,
  getEligibleChancellorSeats,
  getShadowChancellorAllowedActors,
  SC_PARTIES,
  SC_PHASES,
  SC_POWERS,
  SC_ROLES,
} from './rules.js';

export function stepShadowChancellorBot(state) {
  const allowed = getShadowChancellorAllowedActors(state);
  if (allowed.length === 0) return false;
  const botSeat = allowed.find((s) => state.players[s]?.isBot);
  if (botSeat === undefined) return false;

  const me = state.players[botSeat];
  const isAutocrat = me.party === SC_PARTIES.AUTOCRAT;
  const allyIds = new Set((me.knownAllies || []).map((a) => a.id));
  const invBad = new Set(
    (state.investigationsBySeat[botSeat] || [])
      .filter((i) => i.party === SC_PARTIES.AUTOCRAT)
      .map((i) => i.targetSeat),
  );

  if (state.phase === SC_PHASES.NOMINATE_CHANCELLOR) {
    const eligible = getEligibleChancellorSeats(state);
    if (eligible.length === 0) return false;
    let pick = eligible[Math.floor(Math.random() * eligible.length)];
    if (isAutocrat) {
      if (state.autocratLaws >= 3) {
        const shadowAlly = (me.knownAllies || []).find(
          (a) => a.role === SC_ROLES.SHADOW_CHANCELLOR && eligible.includes(a.id),
        );
        if (shadowAlly) pick = shadowAlly.id;
      }
      const anyAlly = eligible.find((id) => allyIds.has(id));
      if (anyAlly !== undefined && state.autocratLaws < 3) pick = anyAlly;
    } else {
      const clean = eligible.filter((id) => !invBad.has(id));
      if (clean.length > 0) pick = clean[Math.floor(Math.random() * clean.length)];
    }
    return executeShadowChancellorAction(state, botSeat, { type: 'NOMINATE', payload: { targetSeat: pick } });
  }

  if (state.phase === SC_PHASES.VOTE) {
    let vote = 'JA';
    if (isAutocrat) {
      if (state.autocratLaws >= 3) {
        const shadow = (me.knownAllies || []).find((a) => a.role === SC_ROLES.SHADOW_CHANCELLOR);
        if (shadow && state.nominatedSeat === shadow.id) vote = 'JA';
        else vote = Math.random() < 0.65 ? 'JA' : 'NEIN';
      } else {
        vote = allyIds.has(state.nominatedSeat) || allyIds.has(state.presidentSeat) || Math.random() < 0.7 ? 'JA' : 'NEIN';
      }
    } else {
      if (invBad.has(state.nominatedSeat) || invBad.has(state.presidentSeat)) {
        vote = 'NEIN';
      } else if (state.electionTracker >= 2) {
        vote = 'JA';
      } else {
        vote = Math.random() < 0.72 ? 'JA' : 'NEIN';
      }
    }
    return executeShadowChancellorAction(state, botSeat, { type: 'VOTE', payload: { vote } });
  }

  if (state.phase === SC_PHASES.LEGISLATIVE_PRESIDENT) {
    const hand = state.presidentHand;
    // Discard the policy we do NOT want
    const unwanted = isAutocrat ? SC_PARTIES.REFORM : SC_PARTIES.AUTOCRAT;
    let idx = hand.findIndex((c) => c === unwanted);
    if (idx === -1) idx = 0;
    return executeShadowChancellorAction(state, botSeat, { type: 'PRES_DISCARD', payload: { index: idx } });
  }

  if (state.phase === SC_PHASES.LEGISLATIVE_CHANCELLOR) {
    const hand = state.chancellorHand;
    const wanted = isAutocrat ? SC_PARTIES.AUTOCRAT : SC_PARTIES.REFORM;
    if (state.vetoUnlocked && !state.vetoRejectedThisSession && !hand.includes(wanted)) {
      return executeShadowChancellorAction(state, botSeat, { type: 'PROPOSE_VETO', payload: {} });
    }
    let idx = hand.findIndex((c) => c === wanted);
    if (idx === -1) idx = 0;
    return executeShadowChancellorAction(state, botSeat, { type: 'CHAN_ENACT', payload: { index: idx } });
  }

  if (state.phase === SC_PHASES.VETO_RESPONSE) {
    // Accept veto if Reformist (always good to block 2 Autocrat policies) or if Autocrat and >0 tracker
    const accept = !isAutocrat || state.electionTracker < 2;
    return executeShadowChancellorAction(state, botSeat, { type: 'RESPOND_VETO', payload: { accept } });
  }

  if (state.phase === SC_PHASES.EXECUTIVE_ACTION) {
    const power = state.executivePower;
    if (power === SC_POWERS.POLICY_PEEK) {
      return executeShadowChancellorAction(state, botSeat, { type: 'EXEC_ACTION', payload: {} });
    }
    const livingOthers = state.players.filter((p) => p.alive && p.id !== botSeat);
    if (livingOthers.length === 0) return false;

    if (power === SC_POWERS.INVESTIGATE) {
      const candidates = livingOthers.filter((p) => !p.investigated && !allyIds.has(p.id));
      const pool = candidates.length > 0 ? candidates : livingOthers.filter((p) => !p.investigated);
      if (pool.length === 0) return false;
      const t = pool[Math.floor(Math.random() * pool.length)];
      return executeShadowChancellorAction(state, botSeat, { type: 'EXEC_ACTION', payload: { targetSeat: t.id } });
    }

    if (power === SC_POWERS.SPECIAL_ELECTION) {
      const allies = livingOthers.filter((p) => allyIds.has(p.id));
      const clean = livingOthers.filter((p) => !invBad.has(p.id));
      const pool = isAutocrat && allies.length > 0 ? allies : clean.length > 0 ? clean : livingOthers;
      const t = pool[Math.floor(Math.random() * pool.length)];
      return executeShadowChancellorAction(state, botSeat, { type: 'EXEC_ACTION', payload: { targetSeat: t.id } });
    }

    if (power === SC_POWERS.EXECUTION) {
      const knownEnemies = livingOthers.filter((p) => invBad.has(p.id));
      const nonAllies = livingOthers.filter((p) => !allyIds.has(p.id));
      const pool = !isAutocrat && knownEnemies.length > 0 ? knownEnemies : nonAllies.length > 0 ? nonAllies : livingOthers;
      const t = pool[Math.floor(Math.random() * pool.length)];
      return executeShadowChancellorAction(state, botSeat, { type: 'EXEC_ACTION', payload: { targetSeat: t.id } });
    }
  }

  return false;
}
