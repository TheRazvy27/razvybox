import { isUltraQuality, onGfxQualityChange, toggleGfxQuality } from '../../../core/ascii-atlas.js';
import { getLang, onLangChange, t, toggleLang } from '../../../core/i18n.js';
import { playTurnChime } from '../../../core/audio.js';
import { createColorSwatchPicker, getPreferredColorIndex, PLAYER_PALETTE, setPreferredColorIndex } from '../../../core/palette.js';
import { MultiplayerClient } from '../../../net/multiplayer.js';
import { stepShadowChancellorBot } from '../engine/bot.js';
import { executeShadowChancellorValidatedAction } from '../engine/mp-dispatch.js';
import {
  createShadowChancellorState,
  getEligibleChancellorSeats,
  getShadowChancellorAllowedActors,
  sanitizeShadowChancellorStateForNetwork,
  SC_PARTIES,
  SC_PHASES,
  SC_POWERS,
  SC_ROLES,
} from '../engine/rules.js';
import { renderSenateCanvas } from './ascii-senate.js';

const SC_TEXT = {
  en: {
    title: 'SHADOW CHANCELLOR',
    subtitle: '5–10P SECRET PARLIAMENT · REFORMISTS VS AUTOCRATS · HIDDEN ROLES & VETO',
    senators: 'SENATORS (5–10)',
    add_senator: '+ Add Senator',
    start_local: '▶ CONVENE PARLIAMENT',
    host_room: 'Host Multiplayer Room',
    leave_room: '← Leave Room',
    copy_invite: 'Copy Invite Link',
    start_match: '▶ CONVENE PARLIAMENT',
    waiting_host: 'Waiting for Host to start (need 5–10 Senators)...',
    dossier_title: 'SECRET DOSSIER',
    toggle_dossier: 'Toggle Secret',
    allies: 'Known Allies',
    no_allies: 'None known',
    investigations: 'Investigations',
    nominate_hdr: 'PRESIDENTIAL NOMINATION — Choose an eligible Chancellor:',
    vote_hdr: 'PARLIAMENT VOTE — Cast your secret ballot:',
    ja_btn: 'JA (YES)',
    nein_btn: 'NEIN (NO)',
    pres_leg_hdr: 'LEGISLATIVE SESSION (President) — Click 1 policy to DISCARD (pass 2):',
    chan_leg_hdr: 'LEGISLATIVE SESSION (Chancellor) — Click 1 policy to ENACT:',
    propose_veto: 'PROPOSE VETO',
    veto_resp_hdr: 'VETO PROPOSED — Accept (discard both & +1 Chaos) or Reject?',
    accept_veto: 'ACCEPT VETO',
    reject_veto: 'REJECT VETO',
    peek_hdr: 'POLICY PEEK (Top 3 Draw Pile — Private):',
    ack_peek: 'Acknowledge & End Turn',
    investigate_hdr: 'EXECUTIVE ACTION: INVESTIGATE LOYALTY (Shows Party Only):',
    special_hdr: 'EXECUTIVE ACTION: CALL SPECIAL ELECTION (Pick next President):',
    exec_hdr: 'EXECUTIVE ACTION: EXECUTION (Eliminate 1 Senator):',
    reform_card: 'REFORM POLICY',
    autocrat_card: 'AUTOCRAT POLICY',
    dead: 'ELIMINATED',
    pres_badge: 'PRES',
    chan_badge: 'CHAN',
    curtain_title: 'Pass Device to',
    curtain_sub: 'Private parliamentary business — keep screen hidden from others!',
    curtain_btn: 'Reveal Private View',
  },
  ro: {
    title: 'SHADOW CHANCELLOR',
    subtitle: 'PARLAMENT SECRET 5–10J · REFORMIȘTI VS AUTOCRAȚI · ROLURI ASCUNSE & VETO',
    senators: 'SENATORI (5–10)',
    add_senator: '+ Adaugă Senator',
    start_local: '▶ CONVOACĂ PARLAMENTUL',
    host_room: 'Găzduiește Cameră Online',
    leave_room: '← Părăsește Camera',
    copy_invite: 'Copiază Link Invitație',
    start_match: '▶ CONVOACĂ PARLAMENTUL',
    waiting_host: 'Se așteaptă Gazda (minim 5–10 Senatori)...',
    dossier_title: 'DOSAR SECRET',
    toggle_dossier: 'Arată/Ascunde Secret',
    allies: 'Aliați Cunoscuți',
    no_allies: 'Niciun aliat cunoscut',
    investigations: 'Investigații',
    nominate_hdr: 'NOMINALIZARE PREZIDENȚIALĂ — Alege un Cancelar eligibil:',
    vote_hdr: 'VOT ÎN PARLAMENT — Votează secret:',
    ja_btn: 'JA (DA)',
    nein_btn: 'NEIN (NU)',
    pres_leg_hdr: 'SESIUNE LEGISLATIVĂ (Președinte) — Alege 1 lege de ARUNCAT (pasezi 2):',
    chan_leg_hdr: 'SESIUNE LEGISLATIVĂ (Cancelar) — Alege 1 lege de PROMULGAT:',
    propose_veto: 'PROPUNE VETO',
    veto_resp_hdr: 'VETO PROPUS — Accepți (arunci ambele & +1 Haos) sau Respingi?',
    accept_veto: 'ACCEPTĂ VETO',
    reject_veto: 'RESPINGE VETO',
    peek_hdr: 'INSPECȚIE LEGI (Primele 3 din Pachet — Privat):',
    ack_peek: 'Confirmă și Încheie Tura',
    investigate_hdr: 'PUTERE EXECUTIVĂ: INVESTIGHEAZĂ LOIALITATEA (Doar Partidul):',
    special_hdr: 'PUTERE EXECUTIVĂ: ALEGERI SPECIALE (Alege următorul Președinte):',
    exec_hdr: 'PUTERE EXECUTIVĂ: EXECUȚIE (Elimină 1 Senator):',
    reform_card: 'LEGE REFORMISTĂ',
    autocrat_card: 'LEGE AUTOCRATĂ',
    dead: 'ELIMINAT',
    pres_badge: 'PREȘ',
    chan_badge: 'CANC',
    curtain_title: 'Predă Dispozitivul către',
    curtain_sub: 'Informații parlamentare secrete — ascunde ecranul de ceilalți!',
    curtain_btn: 'Arată Ecranul Privat',
  },
};

function scStr(key) {
  const lang = getLang();
  return SC_TEXT[lang]?.[key] || SC_TEXT.en[key] || key;
}

export class ShadowChancellorUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'setup';
    this.isMultiplayer = false;
    this.state = null;
    this.privateState = null;
    this.glow = true;
    this.muted = false;
    this.frame = 0;
    this.dossierOpen = true;
    this.curtainClearedKey = null;
    this.botTimer = null;
    this.lastActiveKey = '';

    const pref = getPreferredColorIndex() ?? 0;
    this.setupPlayers = [
      { name: 'Senator 1', isBot: false, colorIndex: pref },
      { name: 'Bot Viktor', isBot: true, colorIndex: (pref + 1) % 8 },
      { name: 'Bot Elena', isBot: true, colorIndex: (pref + 2) % 8 },
      { name: 'Bot Marcus', isBot: true, colorIndex: (pref + 3) % 8 },
      { name: 'Bot Clara', isBot: true, colorIndex: (pref + 4) % 8 },
    ];
    this.seed = '';

    this._unsubGfx = onGfxQualityChange(() => {
      if (this.mode === 'game' && this.state) this.renderGame();
    });
    this._unsubLang = onLangChange(() => {
      if (this.mode === 'setup') this.renderSetup();
      else if (this.mode === 'lobby' && this.mp?.lobby) this.renderLobby(this.mp.lobby);
      else if (this.mode === 'game' && this.state) this.renderGame();
    });

    this.mp = opts.mpClient || new MultiplayerClient({});
    this.mp.callbacks = {
      onLobbyUpdate: (lobby) => {
        if (this.mode === 'lobby') this.renderLobby(lobby);
      },
      onConnectionChange: (ok) => {
        const pill = this.root.querySelector('#sc-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeShadowChancellorValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          this.mp.saveHostState('shadowchancellor', this.state);
          this.renderGame();
          await this.mp.pushState(sanitizeShadowChancellorStateForNetwork(this.state), item.seq);
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        if (this.mp.role === 'host' && this.state?.players?.[0]?.role) return;
        this.state = data.publicState;
        this.privateState = data.privateState || null;
        this.renderGame();
      },
    };

    if (opts.prejoinedLobby) {
      this.isMultiplayer = true;
      this.mp.startPolling();
      if (this.mp.role === 'host' && opts.prejoinedLobby.status === 'PLAYING') {
        const savedHost = this.mp.loadHostState('shadowchancellor');
        if (savedHost?.state) {
          if (typeof savedHost.version === 'number') this.mp.version = savedHost.version;
          if (typeof savedHost.lastSeq === 'number') this.mp.lastSeq = savedHost.lastSeq;
          this.state = savedHost.state;
          this.mode = 'game';
          this.renderGame();
          this.maybeScheduleBot();
          return;
        }
      }
      this.renderLobby(opts.prejoinedLobby);
    } else {
      this.renderSetup();
    }
  }

  destroy() {
    if (this.botTimer) clearTimeout(this.botTimer);
    this.mp.stopPolling();
    if (this._unsubGfx) this._unsubGfx();
    if (this._unsubLang) this._unsubLang();
  }

  showSetup() {
    this.mode = 'setup';
    this.renderSetup();
  }

  handleJoinSuccess(data) {
    this.isMultiplayer = true;
    if (data.status === 'playing' && data.publicState) {
      this.handleSync(data);
    } else {
      this.mode = 'lobby';
      this.renderLobby(data.lobby);
    }
  }

  handleSync(data) {
    if (!data) return;
    if (data.status === 'lobby' && data.lobby) {
      this.mode = 'lobby';
      this.renderLobby(data.lobby);
      return;
    }
    if (data.publicState) {
      this.state = data.publicState;
      this.privateState = data.privateState || null;
      this.mode = 'game';
      this.renderGame();
    }
  }

  async handleMpAction(action) {
    if (!this.state || this.mp.role !== 'host') return;
    const ok = executeShadowChancellorValidatedAction(this.state, action.seatIndex, {
      type: action.type,
      payload: action.payload || {},
    });
    if (ok) {
      await this.mp.pushState(sanitizeShadowChancellorStateForNetwork(this.state), this.mp.lastSeq);
      this.renderGame();
      this.maybeScheduleBot();
    }
  }

  getMySeatIndex() {
    if (this.isMultiplayer) return this.mp.seatIndex ?? 0;
    const allowed = getShadowChancellorAllowedActors(this.state);
    const firstHuman = allowed.find((s) => !this.state.players[s]?.isBot);
    if (firstHuman !== undefined) return firstHuman;
    const anyHuman = this.state.players.find((p) => !p.isBot);
    return anyHuman ? anyHuman.id : 0;
  }

  getMyPrivate(s, mySeat) {
    if (this.isMultiplayer && this.mp.role !== 'host') return this.privateState || {};
    if (this.isMultiplayer && !s.players?.[mySeat]?.role) return this.privateState || {};
    const me = s.players[mySeat] || {};
    return {
      role: me.role,
      party: me.party,
      knownAllies: me.knownAllies || [],
      myVote: s.votes?.[mySeat] || null,
      presidentHand: mySeat === s.presidentSeat && s.phase === SC_PHASES.LEGISLATIVE_PRESIDENT ? s.presidentHand : null,
      chancellorHand:
        mySeat === s.chancellorSeat &&
        (s.phase === SC_PHASES.LEGISLATIVE_CHANCELLOR || s.phase === SC_PHASES.VETO_RESPONSE)
          ? s.chancellorHand
          : null,
      peekCards:
        mySeat === s.presidentSeat && s.phase === SC_PHASES.EXECUTIVE_ACTION && s.executivePower === SC_POWERS.POLICY_PEEK
          ? s.peekCardsBySeat?.[mySeat] || []
          : null,
      investigations: s.investigationsBySeat?.[mySeat] || [],
    };
  }

  needsHotseatCurtain() {
    if (this.isMultiplayer || !this.state) return false;
    const humans = this.state.players.filter((p) => !p.isBot && p.alive);
    if (humans.length <= 1) return false;
    const allowed = getShadowChancellorAllowedActors(this.state);
    const activeHuman = allowed.find((s) => !this.state.players[s]?.isBot);
    if (activeHuman === undefined) return false;
    const key = `${this.state.round}:${this.state.phase}:${activeHuman}`;
    return this.curtainClearedKey !== key;
  }

  renderSetup() {
    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="sc-back-hub" class="btn btn-sm">${t('back_hub')}</button>
            <div style="display:flex;gap:6px;align-items:center;">
              <button id="sc-setup-lang" class="btn btn-sm">${getLang() === 'ro' ? 'RO | en' : 'EN | ro'}</button>
              <span style="color:#ef4444;font-weight:bold;">${scStr('title')}</span>
            </div>
          </div>
          <header class="setup-header">
            <h1 style="color:#facc15;letter-spacing:2px;margin:4px 0;">${scStr('title')}</h1>
            <p class="subtitle">${scStr('subtitle')}</p>
          </header>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">${scStr('senators')}</div>
              <div id="sc-players-list" class="players-list"></div>
              <div style="display:flex;gap:8px;margin-top:8px;">
                <button id="sc-add-player" class="btn btn-sm" ${this.setupPlayers.length >= 10 ? 'disabled' : ''}>${scStr('add_senator')}</button>
              </div>
            </div>
            <div class="panel">
              <div class="panel-title">MODE & SEED</div>
              <button id="sc-host-btn" class="btn btn-mode" style="width:100%;margin-bottom:10px;">${scStr('host_room')}</button>
              <div class="panel-title">SEED (Optional)</div>
              <input id="sc-seed-input" type="text" value="${this.seed}" placeholder="Random" />
              <div id="sc-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="sc-start-btn" class="btn btn-primary btn-lg">${scStr('start_local')}</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#sc-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#sc-setup-lang').onclick = () => toggleLang();
    this.root.querySelector('#sc-seed-input').oninput = (e) => {
      this.seed = e.target.value;
    };
    this.root.querySelector('#sc-add-player').onclick = () => {
      if (this.setupPlayers.length >= 10) return;
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: this.setupPlayers.length % 8,
      });
      this.renderSetup();
    };
    this.root.querySelector('#sc-host-btn').onclick = () => this.createHostLobby();
    this.root.querySelector('#sc-start-btn').onclick = () => this.startLocalGame();

    const listEl = this.root.querySelector('#sc-players-list');
    this.setupPlayers.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'player-row';
      row.style.flexWrap = 'wrap';

      const nameIn = document.createElement('input');
      nameIn.type = 'text';
      nameIn.value = p.name;
      nameIn.oninput = (e) => {
        p.name = e.target.value;
      };

      const sel = document.createElement('select');
      sel.innerHTML = `<option value="human" ${!p.isBot ? 'selected' : ''}>Human</option><option value="bot" ${p.isBot ? 'selected' : ''}>AI Bot</option>`;
      sel.onchange = (e) => {
        p.isBot = e.target.value === 'bot';
      };

      const rmBtn = document.createElement('button');
      rmBtn.className = 'btn btn-sm';
      rmBtn.textContent = '✕';
      rmBtn.disabled = this.setupPlayers.length <= 5;
      rmBtn.onclick = () => {
        if (this.setupPlayers.length > 5) {
          this.setupPlayers.splice(idx, 1);
          this.renderSetup();
        }
      };

      const swatch = createColorSwatchPicker({
        selectedIndex: p.colorIndex,
        players: this.setupPlayers,
        selfIndex: idx,
        allowSwap: true,
        onSelect: (newIdx, ownerIdx) => {
          const prev = p.colorIndex;
          p.colorIndex = newIdx;
          if (ownerIdx !== -1) this.setupPlayers[ownerIdx].colorIndex = prev;
          if (idx === 0) setPreferredColorIndex(newIdx);
          this.renderSetup();
        },
      });

      row.append(nameIn, sel, rmBtn, swatch);
      listEl.appendChild(row);
    });
  }

  async createHostLobby() {
    try {
      await this.mp.fetchServerInfo();
      const hostName = this.setupPlayers[0]?.name || 'Host';
      const data = await this.mp.createRoom(hostName, 'shadowchancellor');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#sc-setup-err');
      if (el) el.textContent = err.message;
    }
  }

  renderLobby(lobby) {
    this.mode = 'lobby';
    const isHost = this.mp.role === 'host';
    const inviteUrl = this.mp.getInviteUrl(false);

    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="sc-leave-lobby" class="btn btn-sm">${scStr('leave_room')}</button>
            <div style="display:flex;gap:6px;align-items:center;">
              <button id="sc-lobby-lang" class="btn btn-sm">${getLang() === 'ro' ? 'RO | en' : 'EN | ro'}</button>
              <span style="color:#facc15;font-weight:bold;">SHADOW CHANCELLOR · ${lobby.roomCode}</span>
            </div>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="sc-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="sc-copy-invite" class="btn btn-sm btn-primary">${scStr('copy_invite')}</button>
            </div>
          </div>
          <div class="panel">
            <div class="panel-title">SEATS (${lobby.seats.length}/10 — Min 5)</div>
            <div id="sc-lobby-seats" class="players-list"></div>
            ${isHost && lobby.seats.length < 10 ? '<button id="sc-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="sc-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < 5 ? 'disabled' : ''}>${scStr('start_match')}</button>`
              : `<div class="subtitle">${scStr('waiting_host')}</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#sc-lobby-lang').onclick = () => toggleLang();
    this.root.querySelector('#sc-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#sc-copy-invite').onclick = () => {
      navigator.clipboard?.writeText(inviteUrl);
    };
    if (isHost) {
      const addBotBtn = this.root.querySelector('#sc-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });
      this.root.querySelector('#sc-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return { name: s.name, isBot: !!s.isBot, color: pal.color, colorName: pal.name };
        });
        this.state = createShadowChancellorState({ players });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeShadowChancellorStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#sc-lobby-seats');
    lobby.seats.forEach((s, idx) => {
      const row = document.createElement('div');
      row.className = 'player-row';
      row.style.flexWrap = 'wrap';
      row.innerHTML = `<span style="min-width:120px;font-weight:bold;">${s.name} ${s.isBot ? '[AI]' : ''}</span>`;
      const canEdit = idx === this.mp.seatIndex || (isHost && s.isBot);
      if (canEdit) {
        const swatch = createColorSwatchPicker({
          selectedIndex: s.colorIndex ?? 0,
          players: lobby.seats,
          selfIndex: idx,
          allowSwap: false,
          onSelect: (newIdx) => {
            if (idx === this.mp.seatIndex) setPreferredColorIndex(newIdx);
            this.mp.updateLobby({ setSeatColor: { seatIndex: idx, colorIndex: newIdx } });
          },
        });
        row.appendChild(swatch);
      }
      seatsEl.appendChild(row);
    });
  }

  startLocalGame() {
    const players = this.setupPlayers.map((p) => {
      const pal = PLAYER_PALETTE[p.colorIndex] || PLAYER_PALETTE[0];
      return { name: p.name.trim() || 'Senator', isBot: p.isBot, color: pal.color, colorName: pal.name };
    });
    const seedNum = this.seed.trim() ? Number(this.seed.trim()) : null;
    this.isMultiplayer = false;
    this.state = createShadowChancellorState({ players, seed: Number.isFinite(seedNum) ? seedNum : null });
    this.mode = 'game';
    this.renderGame();
    this.maybeScheduleBot();
  }

  maybeScheduleBot() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (!this.state || (this.isMultiplayer && this.mp.role !== 'host')) return;
    if (this.state.phase === SC_PHASES.GAME_OVER) return;

    const allowed = getShadowChancellorAllowedActors(this.state);
    const botReady = allowed.some((s) => this.state.players[s]?.isBot);
    if (!botReady) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepShadowChancellorBot(this.state)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeShadowChancellorStateForNetwork(this.state), this.mp.lastSeq);
        }
        this.renderGame();
        this.maybeScheduleBot();
      }
    }, 550);
  }

  async dispatchAction(type, payload = {}) {
    if (!this.state) return;
    const seat = this.getMySeatIndex();
    if (this.isMultiplayer && this.mp.role !== 'host') {
      await this.mp.submitAction(type, payload);
      return;
    }
    const ok = executeShadowChancellorValidatedAction(this.state, seat, { type, payload });
    if (ok) {
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeShadowChancellorStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.renderGame();
      this.maybeScheduleBot();
    }
  }

  renderGame() {
    if (!this.state) return;
    const s = this.state;
    this.frame++;
    const mySeat = this.getMySeatIndex();
    const priv = this.getMyPrivate(s, mySeat);
    const allowed = getShadowChancellorAllowedActors(s);
    const canAct = allowed.includes(mySeat);

    const activeKey = `${s.round}:${s.phase}:${allowed.join(',')}`;
    if (canAct && activeKey !== this.lastActiveKey && !this.muted) playTurnChime();
    this.lastActiveKey = activeKey;

    const curtainNeeded = this.needsHotseatCurtain();
    const activeHuman = allowed.find((idx) => !s.players[idx]?.isBot);

    const voteRevealHtml = s.lastVoteReveal
      ? `<div style="margin-top:6px;font-size:12px;color:#cbd5e1;">
           Last Vote: <strong style="color:${s.lastVoteReveal.passed ? '#4ade80' : '#f87171'};">${s.lastVoteReveal.passed ? 'PASSED' : 'FAILED'}</strong>
           (${s.lastVoteReveal.jaCount} JA / ${s.lastVoteReveal.neinCount} NEIN) ·
           ${Object.entries(s.lastVoteReveal.ballots || {})
             .map(([id, v]) => `<span style="color:${v === 'JA' ? '#4ade80' : '#f87171'};">${s.players[id]?.name}:${v}</span>`)
             .join(' · ')}
         </div>`
      : '';

    const roleColor =
      priv.role === SC_ROLES.SHADOW_CHANCELLOR
        ? '#facc15'
        : priv.role === SC_ROLES.CONSPIRATOR
        ? '#ef4444'
        : '#38bdf8';

    this.root.innerHTML = `
      <div class="sab-shell">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#facc15;">${scStr('title')}</strong>
            <span>R${s.round}</span>
            <span style="color:#38bdf8;">Reform ${s.reformLaws}/5</span>
            <span style="color:#ef4444;">Autocrat ${s.autocratLaws}/6</span>
            <span style="color:#eab308;">Chaos ${s.electionTracker}/3</span>
            ${this.isMultiplayer ? `<span id="sc-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="sc-lang" class="btn btn-sm">${getLang() === 'ro' ? 'RO | en' : 'EN | ro'}</button>
            <button id="sc-gfx" class="btn btn-sm">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="sc-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="sc-hub" class="btn btn-sm">${t('back_hub')}</button>
          </div>
        </header>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">
              <div>${s.lastActionText}</div>
              ${voteRevealHtml}
            </div>

            <div class="panel" id="sc-board-host" style="display:flex;justify-content:center;overflow-x:auto;"></div>

            <div class="panel" id="sc-controls">${this.renderControls(s, mySeat, priv, canAct)}</div>
          </div>

          <aside class="party-sidebar panel">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <div class="panel-title" style="margin:0;">${scStr('dossier_title')}</div>
              <button id="sc-toggle-dossier" class="btn btn-sm">${scStr('toggle_dossier')}</button>
            </div>
            <div id="sc-dossier" style="margin-top:8px;padding:8px;border:1px solid #1e293b;border-radius:6px;background:#070b12;${this.dossierOpen ? '' : 'display:none;'}">
              <div>Role: <strong style="color:${roleColor};">${priv.role || '???'}</strong> (${priv.party || '?'})</div>
              <div style="margin-top:4px;font-size:12px;color:#94a3b8;">
                ${scStr('allies')}:
                ${(priv.knownAllies || []).length > 0
                  ? priv.knownAllies.map((a) => `<span style="color:#f87171;">${a.name} (${a.role === SC_ROLES.SHADOW_CHANCELLOR ? 'SHADOW' : 'CONSP'})</span>`).join(', ')
                  : scStr('no_allies')}
              </div>
              ${(priv.investigations || []).length > 0
                ? `<div style="margin-top:4px;font-size:12px;color:#eab308;">${scStr('investigations')}: ${priv.investigations.map((i) => `${i.targetName}=${i.party}`).join(', ')}</div>`
                : ''}
            </div>

            <div class="panel-title" style="margin-top:12px;">SENATORS (${s.players.filter((p) => p.alive).length}/${s.players.length})</div>
            <div class="ll-tracker-list">
              ${s.players.map((p) => {
                const badges = [];
                if (p.id === s.presidentSeat) badges.push(`<span style="color:#facc15;">[${scStr('pres_badge')}]</span>`);
                if (p.id === s.chancellorSeat) badges.push(`<span style="color:#38bdf8;">[${scStr('chan_badge')}]</span>`);
                if (p.id === s.nominatedSeat && s.phase === SC_PHASES.VOTE) badges.push('<span style="color:#a78bfa;">[NOM]</span>');
                if (!p.alive) badges.push(`<span style="color:#ef4444;">[${scStr('dead')}]</span>`);
                if (s.phase === SC_PHASES.GAME_OVER && p.role) badges.push(`<span style="color:${p.party === SC_PARTIES.REFORM ? '#38bdf8' : '#ef4444'};">[${p.role}]</span>`);
                return `
                  <div class="ll-tracker-row" style="opacity:${p.alive ? 1 : 0.45};">
                    <span style="color:${p.color};font-weight:bold;">${p.name} ${p.id === mySeat ? '(You)' : ''}</span>
                    <span style="font-size:11px;">${badges.join(' ')}</span>
                  </div>
                `;
              }).join('')}
            </div>

            <div class="panel-title" style="margin-top:12px;">PARLIAMENT LOG</div>
            <div class="party-log">
              ${s.log.slice(-10).reverse().map((l) => `<div>${l}</div>`).join('')}
            </div>
          </aside>
        </div>

        ${curtainNeeded && activeHuman !== undefined ? `
          <div class="privacy-curtain">
            <div class="panel" style="max-width:360px;text-align:center;">
              <h3 style="color:#facc15;">${scStr('curtain_title')}: ${s.players[activeHuman].name}</h3>
              <p style="color:var(--text-dim);margin:10px 0;">${scStr('curtain_sub')}</p>
              <button id="sc-reveal-curtain" class="btn btn-primary btn-lg">${scStr('curtain_btn')}</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    this.root.querySelector('#sc-lang').onclick = () => toggleLang();
    this.root.querySelector('#sc-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#sc-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#sc-hub').onclick = () => {
      this.destroy();
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#sc-toggle-dossier').onclick = () => {
      this.dossierOpen = !this.dossierOpen;
      this.renderGame();
    };
    const revealBtn = this.root.querySelector('#sc-reveal-curtain');
    if (revealBtn) {
      revealBtn.onclick = () => {
        this.curtainClearedKey = `${s.round}:${s.phase}:${activeHuman}`;
        this.renderGame();
      };
    }

    const boardHost = this.root.querySelector('#sc-board-host');
    const cvs = renderSenateCanvas({
      reformLaws: s.reformLaws,
      autocratLaws: s.autocratLaws,
      electionTracker: s.electionTracker,
      playerCount: s.playerCount,
      drawPileCount: s.drawPileCount ?? s.drawPile?.length ?? 0,
      discardPileCount: s.discardPileCount ?? s.discardPile?.length ?? 0,
      vetoUnlocked: s.vetoUnlocked,
      glow: this.glow,
      frame: this.frame,
    });
    cvs.style.maxWidth = '100%';
    cvs.style.maxHeight = 'calc(100dvh - 235px)';
    cvs.style.width = 'auto';
    cvs.style.height = 'auto';
    cvs.style.objectFit = 'contain';
    boardHost.appendChild(cvs);

    this.bindControlEvents(s, mySeat, priv, canAct);
  }

  renderControls(s, mySeat, priv, canAct) {
    if (s.phase === SC_PHASES.GAME_OVER) {
      const winCol = s.winningParty === SC_PARTIES.REFORM ? '#38bdf8' : '#ef4444';
      return `
        <div style="text-align:center;">
          <h2 style="color:${winCol};margin:4px 0;">${s.winningParty} VICTORY!</h2>
          <p style="color:#cbd5e1;margin-bottom:10px;">${s.winReason}</p>
          <button id="sc-again-btn" class="btn btn-primary">${this.isMultiplayer ? t('back_hub') : 'Play Again'}</button>
        </div>
      `;
    }

    if (!canAct) {
      return `<div style="color:var(--text-dim);">Waiting for active Senator(s)...</div>`;
    }

    if (s.phase === SC_PHASES.NOMINATE_CHANCELLOR) {
      const eligible = getEligibleChancellorSeats(s);
      return `
        <div class="panel-title">${scStr('nominate_hdr')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${eligible.map((id) => `<button class="btn btn-primary sc-nom-btn" data-seat="${id}">${s.players[id].name}</button>`).join('')}
        </div>
      `;
    }

    if (s.phase === SC_PHASES.VOTE) {
      if (priv.myVote) {
        return `<div style="color:var(--gold);">Ballot cast (${priv.myVote}). Waiting for other Senators...</div>`;
      }
      return `
        <div class="panel-title">${scStr('vote_hdr')} (Nominee: <strong style="color:#facc15;">${s.players[s.nominatedSeat]?.name}</strong>)</div>
        <div style="display:flex;gap:12px;flex-wrap:wrap;">
          <button id="sc-vote-ja" class="btn btn-primary btn-lg" style="min-width:120px;">✓ ${scStr('ja_btn')}</button>
          <button id="sc-vote-nein" class="btn btn-lg" style="min-width:120px;border-color:#ef4444;color:#fca5a5;">✕ ${scStr('nein_btn')}</button>
        </div>
      `;
    }

    if (s.phase === SC_PHASES.LEGISLATIVE_PRESIDENT && priv.presidentHand) {
      return `
        <div class="panel-title">${scStr('pres_leg_hdr')}</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          ${priv.presidentHand.map((pol, idx) => `
            <button class="btn btn-lg sc-pres-discard" data-idx="${idx}" style="border-color:${pol === SC_PARTIES.REFORM ? '#38bdf8' : '#ef4444'};color:${pol === SC_PARTIES.REFORM ? '#38bdf8' : '#fca5a5'};">
              Discard: ${pol === SC_PARTIES.REFORM ? scStr('reform_card') : scStr('autocrat_card')}
            </button>
          `).join('')}
        </div>
      `;
    }

    if (s.phase === SC_PHASES.LEGISLATIVE_CHANCELLOR && priv.chancellorHand) {
      return `
        <div class="panel-title">${scStr('chan_leg_hdr')}</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          ${priv.chancellorHand.map((pol, idx) => `
            <button class="btn btn-lg sc-chan-enact" data-idx="${idx}" style="border-color:${pol === SC_PARTIES.REFORM ? '#38bdf8' : '#ef4444'};color:${pol === SC_PARTIES.REFORM ? '#38bdf8' : '#fca5a5'};">
              Enact: ${pol === SC_PARTIES.REFORM ? scStr('reform_card') : scStr('autocrat_card')}
            </button>
          `).join('')}
          ${s.vetoUnlocked && !s.vetoRejectedThisSession ? `<button id="sc-propose-veto" class="btn btn-lg" style="border-color:#facc15;color:#facc15;">${scStr('propose_veto')}</button>` : ''}
        </div>
      `;
    }

    if (s.phase === SC_PHASES.VETO_RESPONSE) {
      return `
        <div class="panel-title">${scStr('veto_resp_hdr')}</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button id="sc-accept-veto" class="btn btn-primary">${scStr('accept_veto')}</button>
          <button id="sc-reject-veto" class="btn" style="border-color:#ef4444;color:#fca5a5;">${scStr('reject_veto')}</button>
        </div>
      `;
    }

    if (s.phase === SC_PHASES.EXECUTIVE_ACTION) {
      if (s.executivePower === SC_POWERS.POLICY_PEEK) {
        const cards = priv.peekCards || [];
        return `
          <div class="panel-title">${scStr('peek_hdr')}</div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
            ${cards.map((pol, i) => `
              <div class="panel" style="padding:8px 12px;border-color:${pol === SC_PARTIES.REFORM ? '#38bdf8' : '#ef4444'};color:${pol === SC_PARTIES.REFORM ? '#38bdf8' : '#fca5a5'};">
                #${i + 1}: ${pol}
              </div>
            `).join('')}
          </div>
          <button id="sc-ack-peek" class="btn btn-primary">${scStr('ack_peek')}</button>
        `;
      }

      const targets = s.players.filter((p) => {
        if (!p.alive || p.id === mySeat) return false;
        if (s.executivePower === SC_POWERS.INVESTIGATE && p.investigated) return false;
        return true;
      });
      const hdrKey =
        s.executivePower === SC_POWERS.INVESTIGATE
          ? 'investigate_hdr'
          : s.executivePower === SC_POWERS.SPECIAL_ELECTION
          ? 'special_hdr'
          : 'exec_hdr';
      return `
        <div class="panel-title">${scStr(hdrKey)}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${targets.map((p) => `<button class="btn btn-primary sc-exec-btn" data-seat="${p.id}">${p.name}</button>`).join('')}
        </div>
      `;
    }

    return '';
  }

  bindControlEvents(s, _mySeat, _priv, canAct) {
    const againBtn = this.root.querySelector('#sc-again-btn');
    if (againBtn) {
      againBtn.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.showSetup();
      };
    }
    if (!canAct) return;

    this.root.querySelectorAll('.sc-nom-btn').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('NOMINATE', { targetSeat: Number(btn.dataset.seat) });
    });
    const ja = this.root.querySelector('#sc-vote-ja');
    const nein = this.root.querySelector('#sc-vote-nein');
    if (ja) ja.onclick = () => this.dispatchAction('VOTE', { vote: 'JA' });
    if (nein) nein.onclick = () => this.dispatchAction('VOTE', { vote: 'NEIN' });

    this.root.querySelectorAll('.sc-pres-discard').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('PRES_DISCARD', { index: Number(btn.dataset.idx) });
    });
    this.root.querySelectorAll('.sc-chan-enact').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('CHAN_ENACT', { index: Number(btn.dataset.idx) });
    });
    const propVeto = this.root.querySelector('#sc-propose-veto');
    if (propVeto) propVeto.onclick = () => this.dispatchAction('PROPOSE_VETO', {});
    const accVeto = this.root.querySelector('#sc-accept-veto');
    const rejVeto = this.root.querySelector('#sc-reject-veto');
    if (accVeto) accVeto.onclick = () => this.dispatchAction('RESPOND_VETO', { accept: true });
    if (rejVeto) rejVeto.onclick = () => this.dispatchAction('RESPOND_VETO', { accept: false });

    const ackPeek = this.root.querySelector('#sc-ack-peek');
    if (ackPeek) ackPeek.onclick = () => this.dispatchAction('EXEC_ACTION', {});
    this.root.querySelectorAll('.sc-exec-btn').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('EXEC_ACTION', { targetSeat: Number(btn.dataset.seat) });
    });
  }
}
