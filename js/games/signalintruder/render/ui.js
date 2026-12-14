import { isUltraQuality, onGfxQualityChange, toggleGfxQuality } from '../../../core/ascii-atlas.js';
import { playTurnChime } from '../../../core/audio.js';
import { getLang, onLangChange, t, toggleLang } from '../../../core/i18n.js';
import { createColorSwatchPicker, getPreferredColorIndex, PLAYER_PALETTE, setPreferredColorIndex } from '../../../core/palette.js';
import { MultiplayerClient } from '../../../net/multiplayer.js';
import { getSignalLocationById, SIGNAL_LOCATIONS } from '../data/locations.js';
import { stepSignalIntruderBot } from '../engine/bot.js';
import { executeSignalIntruderValidatedAction } from '../engine/mp-dispatch.js';
import {
  createSignalIntruderState,
  getActivePlayers,
  getSignalIntruderAllowedActors,
  sanitizeSignalIntruderStateForNetwork,
  SI_PHASES,
} from '../engine/rules.js';
import { renderSignalClockCanvas, renderSignalDossierCanvas } from './ascii-dossier.js';

const SI_TEXT = {
  en: {
    title: 'SIGNAL INTRUDER',
    subtitle: '3–10P SOCIAL DEDUCTION · INTERROGATE THE INTRUDER · OPTIONAL TV STAGE MODE',
    players_hdr: 'PLAYERS (3–10)',
    add_player: '+ Add Player',
    rounds_lbl: 'ROUNDS',
    timer_lbl: 'ROUND TIMER',
    intruders_lbl: 'INTRUDERS',
    word_lang_lbl: 'LOCATION LANGUAGE',
    tv_stage_lbl: 'TV / Stage Display Mode (Host does not play)',
    start_local: '▶ DEPLOY SIGNAL',
    host_room: 'Host Multiplayer Room',
    leave_room: '← Leave Room',
    copy_invite: 'Copy Invite Link',
    start_match: '▶ START MISSION',
    waiting_host: 'Waiting for Host to start the mission...',
    hide_role: 'Tap to Hide Role',
    show_role: 'Tap to Reveal Role',
    loc_grid_hdr: '30 LOCATIONS (Tap to cross out)',
    loc_grid_tv: '30 POSSIBLE LOCATIONS',
    accuse_btn: '[!] ACCUSE PLAYER',
    guess_btn: '[🎯] GUESS LOCATION',
    cancel: 'Cancel',
    pause_btn: 'Pause Clock',
    resume_btn: 'Resume Clock',
    guilty_btn: 'GUILTY (INTRUDER)',
    innocent_btn: 'INNOCENT',
    final_vote_hdr: 'TIME EXPIRED — Vote for the Intruder:',
    next_round: '▶ Next Round',
    finish_match: '▶ Final Podium',
    first_q: 'First Questioner',
    tv_badge: 'TV STAGE',
    curtain_title: 'Pass Device to',
    curtain_sub: 'Classified Signal Dossier — keep screen hidden from others!',
    curtain_btn: 'Reveal Dossier',
  },
  ro: {
    title: 'SIGNAL INTRUDER',
    subtitle: 'DEDUCȚIE SOCIALĂ 3–10J · DEMASCĂ INTRUSUL · MOD OPȚIONAL ECRAN TV',
    players_hdr: 'JUCĂTORI (3–10)',
    add_player: '+ Adaugă Jucător',
    rounds_lbl: 'RUNDE',
    timer_lbl: 'CRONOMETRU RUNDĂ',
    intruders_lbl: 'INTRUȘI',
    word_lang_lbl: 'LIMBA LOCAȚIILOR',
    tv_stage_lbl: 'Mod Ecran TV / Scenă (Gazda nu joacă)',
    start_local: '▶ LANSEAZĂ MISIUNEA',
    host_room: 'Găzduiește Cameră Online',
    leave_room: '← Părăsește Camera',
    copy_invite: 'Copiază Link Invitație',
    start_match: '▶ PORNEȘTE MISIUNEA',
    waiting_host: 'Se așteaptă Gazda să pornească misiunea...',
    hide_role: 'Apasă pentru a Ascunde Rolul',
    show_role: 'Apasă pentru a Arăta Rolul',
    loc_grid_hdr: '30 LOCAȚII (Apasă pentru a tăia)',
    loc_grid_tv: '30 LOCAȚII POSIBILE',
    accuse_btn: '[!] ACUZĂ JUCĂTOR',
    guess_btn: '[🎯] GHICEȘTE LOCAȚIA',
    cancel: 'Anulează',
    pause_btn: 'Pauză Ceas',
    resume_btn: 'Continuă Ceas',
    guilty_btn: 'VINOVAT (INTRUS)',
    innocent_btn: 'NEVINOVAT',
    final_vote_hdr: 'TIMPUL A EXPIRAT — Votează Intrusul:',
    next_round: '▶ Runda Următoare',
    finish_match: '▶ Podium Final',
    first_q: 'Primul Întrebător',
    tv_badge: 'ECRAN TV',
    curtain_title: 'Predă Dispozitivul către',
    curtain_sub: 'Dosar Clasificat — ascunde ecranul de ceilalți!',
    curtain_btn: 'Arată Dosarul',
  },
};

function siStr(key) {
  const lang = getLang();
  return SI_TEXT[lang]?.[key] || SI_TEXT.en[key] || key;
}

export class SignalIntruderUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'setup';
    this.isMultiplayer = false;
    this.state = null;
    this.privateState = null;

    this.maxRounds = 3;
    this.roundDurationMin = 8;
    this.intruderCount = 1;
    this.wordLang = getLang();
    this.tvStageMode = false;
    this.seed = '';

    this.glow = true;
    this.muted = false;
    this.frame = 0;
    this.roleHidden = false;
    this.subMode = null; // null | 'ACCUSE' | 'GUESS'
    this.crossedLocations = new Set();
    this.lastRoundSeen = 0;
    this.curtainClearedKey = null;
    this.lastActiveKey = '';
    this.botTimer = null;
    this.clockTimer = null;

    const pref = getPreferredColorIndex() ?? 1;
    this.setupPlayers = [
      { name: 'Agent 1', isBot: false, colorIndex: pref },
      { name: 'Bot Nova', isBot: true, colorIndex: (pref + 1) % 8 },
      { name: 'Bot Orion', isBot: true, colorIndex: (pref + 2) % 8 },
      { name: 'Bot Vega', isBot: true, colorIndex: (pref + 3) % 8 },
    ];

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
        const pill = this.root.querySelector('#si-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeSignalIntruderValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          await this.mp.pushState(sanitizeSignalIntruderStateForNetwork(this.state), item.seq);
          this.renderGame();
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        if (this.mp.role === 'host' && this.state?.secretLocationId) return;
        this.state = data.publicState;
        this.privateState = data.privateState ?? null;
        this.renderGame();
      },
    };

    if (opts.prejoinedLobby) {
      this.isMultiplayer = true;
      this.mp.startPolling();
      this.renderLobby(opts.prejoinedLobby);
    } else {
      this.renderSetup();
    }
  }

  destroy() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.clockTimer) clearInterval(this.clockTimer);
    if (this._unsubGfx) this._unsubGfx();
    if (this._unsubLang) this._unsubLang();
  }

  getMySeatIndex() {
    if (this.isMultiplayer) return this.mp.seatIndex ?? 0;
    const allowed = getSignalIntruderAllowedActors(this.state);
    const activeHuman = allowed.find((s) => {
      const p = this.state.players.find((pl) => pl.seatIndex === s);
      return p && !p.isBot && !p.isTvStage;
    });
    if (activeHuman !== undefined) return activeHuman;
    const anyHuman = this.state.players.find((p) => !p.isBot && !p.isTvStage);
    return anyHuman ? anyHuman.seatIndex : 0;
  }

  getMyPrivate(s, mySeat) {
    if (this.isMultiplayer && this.mp.role !== 'host') return this.privateState;
    if (this.isMultiplayer && !s.secretLocationId) return this.privateState;
    const me = s.players.find((p) => p.seatIndex === mySeat);
    if (!me || me.isTvStage) return null;
    if (me.isIntruder) {
      return {
        isIntruder: true,
        locationId: null,
        roleName: s.wordLang === 'ro' ? 'INTRUS' : 'INTRUDER',
        myAccusationVote: s.accusation?.votes[mySeat] || null,
        myFinalVote: s.finalVotes?.[mySeat] ?? null,
      };
    }
    return {
      isIntruder: false,
      locationId: s.secretLocationId,
      roleName: s.wordLang === 'ro' ? me.roleRo : me.roleEn,
      myAccusationVote: s.accusation?.votes[mySeat] || null,
      myFinalVote: s.finalVotes?.[mySeat] ?? null,
    };
  }

  needsHotseatCurtain() {
    if (this.isMultiplayer || !this.state) return false;
    const humans = this.state.players.filter((p) => !p.isBot && !p.isTvStage);
    if (humans.length <= 1) return false;
    const allowed = getSignalIntruderAllowedActors(this.state);
    const activeHuman = allowed.find((s) => {
      const p = this.state.players.find((pl) => pl.seatIndex === s);
      return p && !p.isBot;
    });
    if (activeHuman === undefined) return false;
    if (this.state.phase === SI_PHASES.REVEAL || this.state.phase === SI_PHASES.GAME_OVER) return false;
    const key = `${this.state.round}:${this.state.phase}:${activeHuman}`;
    return this.curtainClearedKey !== key;
  }

  renderSetup() {
    const canTwoIntruders = this.setupPlayers.length >= 7;
    if (!canTwoIntruders) this.intruderCount = 1;

    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="si-back-hub" class="btn btn-sm">${t('back_hub')}</button>
            <div style="display:flex;gap:6px;align-items:center;">
              <button id="si-setup-lang" class="btn btn-sm">${getLang() === 'ro' ? 'RO | en' : 'EN | ro'}</button>
              <span style="color:#2dd4bf;font-weight:bold;">${siStr('title')}</span>
            </div>
          </div>
          <header class="setup-header">
            <h1 style="color:#38bdf8;letter-spacing:2px;margin:4px 0;">${siStr('title')}</h1>
            <p class="subtitle">${siStr('subtitle')}</p>
          </header>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">${siStr('players_hdr')}</div>
              <div id="si-players-list" class="players-list"></div>
              <button id="si-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= 10 ? 'disabled' : ''}>${siStr('add_player')}</button>
            </div>
            <div class="panel">
              <div class="panel-title">MISSION CONFIG</div>
              <button id="si-host-btn" class="btn btn-mode" style="width:100%;margin-bottom:10px;">${siStr('host_room')}</button>

              <label class="panel-title">${siStr('rounds_lbl')}</label>
              <select id="si-rounds-sel" style="width:100%;margin-bottom:8px;">
                <option value="1" ${this.maxRounds === 1 ? 'selected' : ''}>1 Round</option>
                <option value="3" ${this.maxRounds === 3 ? 'selected' : ''}>3 Rounds</option>
                <option value="5" ${this.maxRounds === 5 ? 'selected' : ''}>5 Rounds</option>
              </select>

              <label class="panel-title">${siStr('timer_lbl')}</label>
              <select id="si-timer-sel" style="width:100%;margin-bottom:8px;">
                <option value="5" ${this.roundDurationMin === 5 ? 'selected' : ''}>5 Minutes</option>
                <option value="8" ${this.roundDurationMin === 8 ? 'selected' : ''}>8 Minutes</option>
                <option value="10" ${this.roundDurationMin === 10 ? 'selected' : ''}>10 Minutes</option>
              </select>

              <label class="panel-title">${siStr('intruders_lbl')}</label>
              <select id="si-intruders-sel" style="width:100%;margin-bottom:8px;" ${!canTwoIntruders ? 'disabled' : ''}>
                <option value="1" ${this.intruderCount === 1 ? 'selected' : ''}>1 Intruder</option>
                <option value="2" ${this.intruderCount === 2 ? 'selected' : ''}>2 Intruders (7–10p)</option>
              </select>

              <label class="panel-title">${siStr('word_lang_lbl')}</label>
              <select id="si-word-lang" style="width:100%;margin-bottom:8px;">
                <option value="en" ${this.wordLang === 'en' ? 'selected' : ''}>English (EN)</option>
                <option value="ro" ${this.wordLang === 'ro' ? 'selected' : ''}>Română (RO)</option>
              </select>

              <label class="panel-title">SEED (Optional)</label>
              <input id="si-seed-input" type="text" value="${this.seed}" placeholder="Random" />
              <div id="si-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="si-start-btn" class="btn btn-primary btn-lg">${siStr('start_local')}</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#si-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#si-setup-lang').onclick = () => toggleLang();
    this.root.querySelector('#si-rounds-sel').onchange = (e) => { this.maxRounds = Number(e.target.value); };
    this.root.querySelector('#si-timer-sel').onchange = (e) => { this.roundDurationMin = Number(e.target.value); };
    this.root.querySelector('#si-intruders-sel').onchange = (e) => { this.intruderCount = Number(e.target.value); };
    this.root.querySelector('#si-word-lang').onchange = (e) => { this.wordLang = e.target.value === 'ro' ? 'ro' : 'en'; };
    this.root.querySelector('#si-seed-input').oninput = (e) => { this.seed = e.target.value; };
    this.root.querySelector('#si-add-player').onclick = () => {
      if (this.setupPlayers.length >= 10) return;
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: this.setupPlayers.length % 8,
      });
      this.renderSetup();
    };
    this.root.querySelector('#si-host-btn').onclick = () => this.createHostLobby();
    this.root.querySelector('#si-start-btn').onclick = () => this.startLocalGame();

    const listEl = this.root.querySelector('#si-players-list');
    this.setupPlayers.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'player-row';
      row.style.flexWrap = 'wrap';

      const nameIn = document.createElement('input');
      nameIn.type = 'text';
      nameIn.value = p.name;
      nameIn.oninput = (e) => { p.name = e.target.value; };

      const sel = document.createElement('select');
      sel.innerHTML = `<option value="human" ${!p.isBot ? 'selected' : ''}>Human</option><option value="bot" ${p.isBot ? 'selected' : ''}>AI Bot</option>`;
      sel.onchange = (e) => { p.isBot = e.target.value === 'bot'; };

      const rmBtn = document.createElement('button');
      rmBtn.className = 'btn btn-sm';
      rmBtn.textContent = '✕';
      rmBtn.disabled = this.setupPlayers.length <= 3;
      rmBtn.onclick = () => {
        if (this.setupPlayers.length > 3) {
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
      const data = await this.mp.createRoom(hostName, 'signalintruder');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#si-setup-err');
      if (el) el.textContent = err.message;
    }
  }

  renderLobby(lobby) {
    this.mode = 'lobby';
    const isHost = this.mp.role === 'host';
    const inviteUrl = this.mp.getInviteUrl(false);
    const cfg = lobby.config || {};
    const maxRounds = cfg.maxRounds || this.maxRounds || 3;
    const roundDurationMin = cfg.roundDurationMin || this.roundDurationMin || 8;
    const wordLang = cfg.wordLang || this.wordLang || 'en';
    const tvStageMode = !!cfg.tvStageMode;
    const minSeats = tvStageMode ? 4 : 3;
    const activeCount = tvStageMode ? Math.max(0, lobby.seats.length - 1) : lobby.seats.length;
    const intruderCount = activeCount >= 7 && cfg.intruderCount === 2 ? 2 : 1;

    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="si-leave-lobby" class="btn btn-sm">${siStr('leave_room')}</button>
            <div style="display:flex;gap:6px;align-items:center;">
              <button id="si-lobby-lang" class="btn btn-sm">${getLang() === 'ro' ? 'RO | en' : 'EN | ro'}</button>
              <span style="color:#38bdf8;font-weight:bold;">SIGNAL INTRUDER · ${lobby.roomCode}</span>
            </div>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="si-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="si-copy-invite" class="btn btn-sm btn-primary">${siStr('copy_invite')}</button>
            </div>
          </div>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">SEATS (${lobby.seats.length}/${tvStageMode ? 11 : 10} · Active ${activeCount}, Min 3)</div>
              <div id="si-lobby-seats" class="players-list"></div>
              ${isHost && lobby.seats.length < (tvStageMode ? 11 : 10) ? '<button id="si-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
            </div>
            <div class="panel">
              <div class="panel-title">MISSION SETTINGS</div>
              <label style="display:flex;align-items:center;gap:8px;margin-bottom:10px;cursor:pointer;color:#facc15;font-weight:bold;">
                <input id="si-lobby-tv-stage" type="checkbox" ${tvStageMode ? 'checked' : ''} ${!isHost ? 'disabled' : ''} />
                <span>${siStr('tv_stage_lbl')}</span>
              </label>

              <label class="panel-title">${siStr('rounds_lbl')}</label>
              <select id="si-lobby-rounds" style="width:100%;margin-bottom:8px;" ${!isHost ? 'disabled' : ''}>
                <option value="1" ${maxRounds === 1 ? 'selected' : ''}>1 Round</option>
                <option value="3" ${maxRounds === 3 ? 'selected' : ''}>3 Rounds</option>
                <option value="5" ${maxRounds === 5 ? 'selected' : ''}>5 Rounds</option>
              </select>

              <label class="panel-title">${siStr('timer_lbl')}</label>
              <select id="si-lobby-timer" style="width:100%;margin-bottom:8px;" ${!isHost ? 'disabled' : ''}>
                <option value="5" ${roundDurationMin === 5 ? 'selected' : ''}>5 Minutes</option>
                <option value="8" ${roundDurationMin === 8 ? 'selected' : ''}>8 Minutes</option>
                <option value="10" ${roundDurationMin === 10 ? 'selected' : ''}>10 Minutes</option>
              </select>

              <label class="panel-title">${siStr('intruders_lbl')}</label>
              <select id="si-lobby-intruders" style="width:100%;margin-bottom:8px;" ${!isHost || activeCount < 7 ? 'disabled' : ''}>
                <option value="1" ${intruderCount === 1 ? 'selected' : ''}>1 Intruder</option>
                <option value="2" ${intruderCount === 2 ? 'selected' : ''}>2 Intruders (7–10p)</option>
              </select>

              <label class="panel-title">${siStr('word_lang_lbl')}</label>
              <select id="si-lobby-word-lang" style="width:100%;" ${!isHost ? 'disabled' : ''}>
                <option value="en" ${wordLang === 'en' ? 'selected' : ''}>English (EN)</option>
                <option value="ro" ${wordLang === 'ro' ? 'selected' : ''}>Română (RO)</option>
              </select>
            </div>
          </div>

          <div class="setup-actions">
            ${isHost
              ? `<button id="si-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < minSeats ? 'disabled' : ''}>${siStr('start_match')}</button>`
              : `<div class="subtitle">${siStr('waiting_host')}</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#si-lobby-lang').onclick = () => toggleLang();
    this.root.querySelector('#si-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#si-copy-invite').onclick = () => navigator.clipboard?.writeText(inviteUrl);

    if (isHost) {
      const pushCfg = (patch) => this.mp.updateLobby({ config: { ...cfg, ...patch } });
      this.root.querySelector('#si-lobby-tv-stage').onchange = (e) => pushCfg({ tvStageMode: e.target.checked });
      this.root.querySelector('#si-lobby-rounds').onchange = (e) => pushCfg({ maxRounds: Number(e.target.value) });
      this.root.querySelector('#si-lobby-timer').onchange = (e) => pushCfg({ roundDurationMin: Number(e.target.value) });
      this.root.querySelector('#si-lobby-intruders').onchange = (e) => pushCfg({ intruderCount: Number(e.target.value) });
      this.root.querySelector('#si-lobby-word-lang').onchange = (e) => pushCfg({ wordLang: e.target.value === 'ro' ? 'ro' : 'en' });
      const addBotBtn = this.root.querySelector('#si-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });

      this.root.querySelector('#si-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s, idx) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return {
            seatIndex: idx,
            name: idx === 0 && tvStageMode ? 'TV STAGE' : s.name,
            isBot: !!s.isBot,
            isTvStage: tvStageMode && idx === 0,
            color: pal.color,
            colorName: pal.name,
          };
        });
        this.state = createSignalIntruderState({
          players,
          maxRounds,
          roundDurationMin,
          intruderCount,
          wordLang,
          tvStageMode,
        });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeSignalIntruderStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#si-lobby-seats');
    lobby.seats.forEach((s, idx) => {
      const row = document.createElement('div');
      row.className = 'player-row';
      row.style.flexWrap = 'wrap';
      const tvTag = tvStageMode && idx === 0 ? ` <span style="color:#facc15;">[${siStr('tv_badge')}]</span>` : '';
      row.innerHTML = `<span style="min-width:130px;font-weight:bold;">${s.name} ${s.isBot ? '[AI]' : ''}${tvTag}</span>`;
      if (!(tvStageMode && idx === 0)) {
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
      }
      seatsEl.appendChild(row);
    });
  }

  startLocalGame() {
    const players = this.setupPlayers.map((p, idx) => {
      const pal = PLAYER_PALETTE[p.colorIndex] || PLAYER_PALETTE[0];
      return {
        seatIndex: idx,
        name: p.name.trim() || `Agent ${idx + 1}`,
        isBot: p.isBot,
        isTvStage: false,
        color: pal.color,
        colorName: pal.name,
      };
    });
    const seedNum = this.seed.trim() ? Number(this.seed.trim()) : null;
    this.isMultiplayer = false;
    this.state = createSignalIntruderState({
      players,
      maxRounds: this.maxRounds,
      roundDurationMin: this.roundDurationMin,
      intruderCount: this.intruderCount,
      wordLang: this.wordLang,
      tvStageMode: false,
      seed: Number.isFinite(seedNum) ? seedNum : null,
    });
    this.mode = 'game';
    this.renderGame();
    this.maybeScheduleBot();
  }

  maybeScheduleBot() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (!this.state || (this.isMultiplayer && this.mp.role !== 'host')) return;
    if (this.state.phase === SI_PHASES.REVEAL || this.state.phase === SI_PHASES.GAME_OVER) return;

    const allowed = getSignalIntruderAllowedActors(this.state);
    const anyBot = allowed.some((s) => this.state.players.find((p) => p.seatIndex === s)?.isBot);
    if (!anyBot) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepSignalIntruderBot(this.state)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeSignalIntruderStateForNetwork(this.state), this.mp.lastSeq);
        }
        this.renderGame();
        this.maybeScheduleBot();
      }
    }, 800);
  }

  ensureClockTicker() {
    if (this.clockTimer) clearInterval(this.clockTimer);
    this.clockTimer = setInterval(async () => {
      if (!this.state || this.mode !== 'game') return;
      const s = this.state;
      const rem = this.getRemainingMs(s);

      // Host auto-expires timer when clock hits 0:00 during INTERROGATION
      if (
        s.phase === SI_PHASES.INTERROGATION &&
        !s.manualPaused &&
        s.roundDeadlineMs &&
        rem <= 0 &&
        (!this.isMultiplayer || this.mp.role === 'host')
      ) {
        if (executeSignalIntruderValidatedAction(s, 0, { type: 'EXPIRE_TIMER', payload: {} })) {
          if (this.isMultiplayer && this.mp.role === 'host') {
            await this.mp.pushState(sanitizeSignalIntruderStateForNetwork(s), this.mp.lastSeq);
          }
          this.renderGame();
          this.maybeScheduleBot();
          return;
        }
      }

      const clockHost = this.root.querySelector('#si-clock-host');
      if (clockHost && s.phase === SI_PHASES.INTERROGATION) {
        const isTv = s.tvStageMode && this.getMySeatIndex() === 0;
        const fresh = renderSignalClockCanvas({
          remainingMs: rem,
          phase: s.phase,
          paused: !!s.manualPaused || !!s.pausedRemainingMs,
          glow: this.glow,
          large: isTv,
          frame: ++this.frame,
        });
        fresh.style.maxWidth = '100%';
        fresh.style.height = 'auto';
        clockHost.replaceChildren(fresh);
      }
    }, 1000);
  }

  getRemainingMs(s) {
    if (s.pausedRemainingMs !== null && s.pausedRemainingMs !== undefined) return s.pausedRemainingMs;
    if (s.roundDeadlineMs) return Math.max(0, s.roundDeadlineMs - Date.now());
    return 0;
  }

  async dispatchAction(type, payload = {}) {
    if (!this.state) return;
    const seat = this.getMySeatIndex();
    if (this.isMultiplayer && this.mp.role !== 'host') {
      await this.mp.submitAction(type, payload);
      return;
    }
    const ok = executeSignalIntruderValidatedAction(this.state, seat, { type, payload });
    if (ok) {
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeSignalIntruderStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.subMode = null;
      this.renderGame();
      this.maybeScheduleBot();
    }
  }

  renderGame() {
    if (!this.state) return;
    const s = this.state;
    if (s.round !== this.lastRoundSeen) {
      this.lastRoundSeen = s.round;
      this.crossedLocations.clear();
      this.subMode = null;
    }
    this.frame++;
    this.ensureClockTicker();

    const mySeat = this.getMySeatIndex();
    const me = s.players.find((p) => p.seatIndex === mySeat);
    const isTvView = !!(me?.isTvStage || (s.tvStageMode && this.mp?.role === 'host' && mySeat === 0));
    const priv = isTvView ? null : this.getMyPrivate(s, mySeat);
    const allowed = getSignalIntruderAllowedActors(s);
    const canAct = !isTvView && allowed.includes(mySeat);

    const activeKey = `${s.round}:${s.phase}:${allowed.join(',')}`;
    if (canAct && activeKey !== this.lastActiveKey && !this.muted) playTurnChime();
    this.lastActiveKey = activeKey;

    const curtainNeeded = !isTvView && this.needsHotseatCurtain();
    const activeHuman = allowed.find((idx) => {
      const p = s.players.find((pl) => pl.seatIndex === idx);
      return p && !p.isBot && !p.isTvStage;
    });

    const locName = (loc) => (s.wordLang === 'ro' ? loc.ro.name : loc.en.name);
    const activePlayers = getActivePlayers(s);
    const firstQName = activePlayers.find((p) => p.seatIndex === s.firstQuestionerSeat)?.name || '';
    const isHost = !this.isMultiplayer || this.mp.role === 'host';
    const inviteUrl = this.isMultiplayer ? this.mp.getInviteUrl(false) : '';

    this.root.innerHTML = `
      <div class="sab-shell">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#38bdf8;">${siStr('title')}</strong>
            <span>R${s.round}/${s.maxRounds}</span>
            <span style="color:#2dd4bf;">${s.wordLang.toUpperCase()}</span>
            ${isTvView ? `<span style="color:#facc15;font-weight:bold;">[${siStr('tv_badge')}]</span>` : ''}
            ${this.isMultiplayer ? `<span id="si-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="si-lang" class="btn btn-sm">${getLang() === 'ro' ? 'RO | en' : 'EN | ro'}</button>
            <button id="si-gfx" class="btn btn-sm">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="si-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="si-hub" class="btn btn-sm">${t('back_hub')}</button>
          </div>
        </header>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">
              <div>${s.lastActionText}</div>
              ${s.phase === SI_PHASES.INTERROGATION ? `<div style="margin-top:4px;font-size:12px;color:var(--gold);">${siStr('first_q')}: <strong>${firstQName}</strong></div>` : ''}
            </div>

            <div class="panel" id="si-clock-host" style="display:flex;justify-content:center;background:#04060a;"></div>

            ${isTvView && inviteUrl ? `
              <div class="panel">
                <div class="invite-row">
                  <input type="text" readonly value="${inviteUrl}" />
                  <button id="si-tv-copy" class="btn btn-sm btn-primary">${siStr('copy_invite')}</button>
                </div>
              </div>
            ` : ''}

            ${!isTvView ? `
              <div class="panel" style="display:flex;flex-direction:column;align-items:center;gap:8px;background:#04060a;">
                <div id="si-dossier-host" style="display:flex;justify-content:center;max-width:100%;overflow-x:auto;"></div>
                <button id="si-toggle-hide" class="btn btn-sm">${this.roleHidden ? siStr('show_role') : siStr('hide_role')}</button>
              </div>
            ` : ''}

            <div class="panel" id="si-controls">${this.renderControls(s, mySeat, priv, isTvView, isHost)}</div>

            <div class="panel">
              <div class="panel-title">${isTvView ? siStr('loc_grid_tv') : siStr('loc_grid_hdr')}</div>
              <div id="si-loc-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:6px;">
                ${SIGNAL_LOCATIONS.map((loc) => {
                  const crossed = !isTvView && this.crossedLocations.has(loc.id);
                  return `
                    <button class="btn btn-sm si-loc-item" data-loc="${loc.id}" style="justify-content:flex-start;text-align:left;opacity:${crossed ? 0.35 : 1};text-decoration:${crossed ? 'line-through' : 'none'};">
                      <span style="color:#2dd4bf;margin-right:4px;">${loc.icon}</span>
                      <span>${locName(loc)}</span>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">AGENTS (${activePlayers.length})</div>
            <div class="ll-tracker-list">
              ${activePlayers.map((p) => {
                const badges = [];
                if (p.seatIndex === s.firstQuestionerSeat && s.phase === SI_PHASES.INTERROGATION) badges.push('<span style="color:#facc15;">[1ST]</span>');
                if (s.reveal && p.isIntruder) badges.push('<span style="color:#ef4444;">[INTRUDER]</span>');
                return `
                  <div class="ll-tracker-row">
                    <span style="color:${p.color};font-weight:bold;">${p.name} ${p.seatIndex === mySeat ? '(You)' : ''}</span>
                    <span><strong>${p.score}</strong> pts ${badges.join(' ')}</span>
                  </div>
                `;
              }).join('')}
            </div>

            <div class="panel-title" style="margin-top:12px;">SIGNAL LOG</div>
            <div class="party-log">
              ${s.log.slice(-10).reverse().map((l) => `<div>${l}</div>`).join('')}
            </div>
          </aside>
        </div>

        ${curtainNeeded && activeHuman !== undefined ? `
          <div class="privacy-curtain">
            <div class="panel" style="max-width:360px;text-align:center;">
              <h3 style="color:#38bdf8;">${siStr('curtain_title')}: ${s.players.find((p) => p.seatIndex === activeHuman)?.name}</h3>
              <p style="color:var(--text-dim);margin:10px 0;">${siStr('curtain_sub')}</p>
              <button id="si-reveal-curtain" class="btn btn-primary btn-lg">${siStr('curtain_btn')}</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    // Render Clock & Dossier canvases
    const clockHost = this.root.querySelector('#si-clock-host');
    const clockCvs = renderSignalClockCanvas({
      remainingMs: this.getRemainingMs(s),
      phase: s.phase,
      paused: !!s.manualPaused || !!s.pausedRemainingMs,
      glow: this.glow,
      large: isTvView,
      frame: this.frame,
    });
    clockCvs.style.maxWidth = '100%';
    clockCvs.style.height = 'auto';
    clockHost.appendChild(clockCvs);

    const dossierHost = this.root.querySelector('#si-dossier-host');
    if (dossierHost && priv) {
      const loc = priv.locationId ? getSignalLocationById(priv.locationId) : null;
      const dosCvs = renderSignalDossierCanvas({
        isIntruder: !!priv.isIntruder,
        locationIcon: loc ? loc.icon : '[???]',
        locationName: loc ? locName(loc) : 'UNKNOWN',
        roleName: priv.roleName || 'AGENT',
        hidden: this.roleHidden,
        glow: this.glow,
        frame: this.frame,
      });
      dosCvs.style.maxWidth = '100%';
      dosCvs.style.height = 'auto';
      dossierHost.appendChild(dosCvs);
    }

    // Bind chrome
    this.root.querySelector('#si-lang').onclick = () => toggleLang();
    this.root.querySelector('#si-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#si-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#si-hub').onclick = () => {
      this.destroy();
      if (this.onBackToHub) this.onBackToHub();
    };
    const tvCopy = this.root.querySelector('#si-tv-copy');
    if (tvCopy) tvCopy.onclick = () => navigator.clipboard?.writeText(inviteUrl);

    const hideBtn = this.root.querySelector('#si-toggle-hide');
    if (hideBtn) {
      hideBtn.onclick = () => {
        this.roleHidden = !this.roleHidden;
        this.renderGame();
      };
    }

    const revealBtn = this.root.querySelector('#si-reveal-curtain');
    if (revealBtn) {
      revealBtn.onclick = () => {
        this.curtainClearedKey = `${s.round}:${s.phase}:${activeHuman}`;
        this.renderGame();
      };
    }

    if (!isTvView) {
      this.root.querySelectorAll('.si-loc-item').forEach((btn) => {
        btn.onclick = () => {
          const id = btn.dataset.loc;
          if (this.crossedLocations.has(id)) this.crossedLocations.delete(id);
          else this.crossedLocations.add(id);
          this.renderGame();
        };
      });
    }

    this.bindControlEvents(s, mySeat, priv, isTvView, isHost);
  }

  renderControls(s, mySeat, priv, isTvView, isHost) {
    const active = getActivePlayers(s);
    const locName = (loc) => (s.wordLang === 'ro' ? loc.ro.name : loc.en.name);

    if (s.phase === SI_PHASES.GAME_OVER) {
      const winnerNames = active.filter((p) => s.winners.includes(p.seatIndex)).map((p) => p.name).join(', ');
      return `
        <div style="text-align:center;">
          <h2 style="color:var(--gold);margin:4px 0;">MATCH COMPLETE!</h2>
          <p style="color:#38bdf8;margin-bottom:10px;">Winner(s): <strong>${winnerNames}</strong></p>
          <button id="si-again-btn" class="btn btn-primary">${this.isMultiplayer ? t('back_hub') : 'Play Again'}</button>
        </div>
      `;
    }

    if (s.phase === SI_PHASES.REVEAL && s.reveal) {
      const r = s.reveal;
      return `
        <div>
          <h3 style="color:${r.agentsWon ? '#38bdf8' : '#ef4444'};margin:4px 0;">${r.agentsWon ? 'AGENTS WIN THE ROUND!' : 'INTRUDER WINS THE ROUND!'}</h3>
          <p style="margin:4px 0;">${r.reason}</p>
          <p style="margin:4px 0;color:var(--gold);">Secret Location: <strong>${r.locationName}</strong></p>
          <div style="margin:8px 0;font-size:12px;">
            ${active.map((p) => `<div><strong style="color:${p.color};">${p.name}</strong>: ${p.roleName} (${r.scoreDeltas[p.seatIndex] >= 0 ? '+' : ''}${r.scoreDeltas[p.seatIndex]} pts)</div>`).join('')}
          </div>
          ${isHost ? `<button id="si-next-round" class="btn btn-primary">${s.round >= s.maxRounds ? siStr('finish_match') : siStr('next_round')}</button>` : '<div class="subtitle">Waiting for Host...</div>'}
        </div>
      `;
    }

    if (s.phase === SI_PHASES.ACCUSATION_VOTE && s.accusation) {
      const targetName = active.find((p) => p.seatIndex === s.accusation.targetSeat)?.name || '?';
      if (isTvView) {
        return `<div>Accusation Vote in progress against <strong style="color:#facc15;">${targetName}</strong> (${s.accusation.votesCount}/${active.length - 1} voted).</div>`;
      }
      if (mySeat === s.accusation.targetSeat) {
        return `<div>You are under accusation! Waiting for other Agents to vote...</div>`;
      }
      if (priv?.myAccusationVote) {
        return `<div style="color:var(--gold);">Voted ${priv.myAccusationVote}. Waiting for others...</div>`;
      }
      return `
        <div class="panel-title">Accusation against ${targetName} (Unanimous GUILTY required):</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button id="si-vote-guilty" class="btn btn-primary">${siStr('guilty_btn')}</button>
          <button id="si-vote-innocent" class="btn">${siStr('innocent_btn')}</button>
        </div>
      `;
    }

    if (s.phase === SI_PHASES.FINAL_VOTE) {
      if (isTvView) {
        return `<div>${siStr('final_vote_hdr')} (${s.finalVotesCount}/${active.length} voted)</div>`;
      }
      if (this.subMode === 'GUESS' && priv?.isIntruder) {
        return `
          <div class="panel-title">${siStr('guess_btn')}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            ${SIGNAL_LOCATIONS.map((loc) => `<button class="btn btn-sm si-guess-pick" data-loc="${loc.id}">${locName(loc)}</button>`).join('')}
          </div>
          <button id="si-cancel-sub" class="btn btn-sm">${siStr('cancel')}</button>
        `;
      }
      if (priv?.myFinalVote !== null && priv?.myFinalVote !== undefined) {
        return `<div style="color:var(--gold);">Final vote submitted. Waiting for others...</div>`;
      }
      return `
        <div class="panel-title">${siStr('final_vote_hdr')}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
          ${active.filter((p) => p.seatIndex !== mySeat).map((p) => `<button class="btn btn-primary si-final-pick" data-seat="${p.seatIndex}">${p.name}</button>`).join('')}
        </div>
        ${priv?.isIntruder ? `<button id="si-open-guess" class="btn" style="border-color:#ef4444;color:#fca5a5;">${siStr('guess_btn')}</button>` : ''}
      `;
    }

    // INTERROGATION
    if (isTvView) {
      return `
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="si-pause-btn" class="btn btn-sm">${s.manualPaused ? siStr('resume_btn') : siStr('pause_btn')}</button>
        </div>
      `;
    }

    if (this.subMode === 'ACCUSE') {
      return `
        <div class="panel-title">Select Suspect to Accuse:</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
          ${active.filter((p) => p.seatIndex !== mySeat).map((p) => `<button class="btn btn-primary si-accuse-pick" data-seat="${p.seatIndex}">${p.name}</button>`).join('')}
        </div>
        <button id="si-cancel-sub" class="btn btn-sm">${siStr('cancel')}</button>
      `;
    }

    if (this.subMode === 'GUESS' && priv?.isIntruder) {
      return `
        <div class="panel-title">Intruder Final Location Guess:</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
          ${SIGNAL_LOCATIONS.map((loc) => `<button class="btn btn-sm si-guess-pick" data-loc="${loc.id}">${locName(loc)}</button>`).join('')}
        </div>
        <button id="si-cancel-sub" class="btn btn-sm">${siStr('cancel')}</button>
      `;
    }

    const me = active.find((p) => p.seatIndex === mySeat);
    return `
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="si-open-accuse" class="btn btn-primary" ${me?.hasAccusedThisRound ? 'disabled' : ''}>${siStr('accuse_btn')}</button>
        ${priv?.isIntruder ? `<button id="si-open-guess" class="btn" style="border-color:#ef4444;color:#fca5a5;">${siStr('guess_btn')}</button>` : ''}
        ${isHost ? `<button id="si-pause-btn" class="btn btn-sm">${s.manualPaused ? siStr('resume_btn') : siStr('pause_btn')}</button>` : ''}
      </div>
    `;
  }

  bindControlEvents(s, _mySeat, _priv, _isTvView, isHost) {
    const againBtn = this.root.querySelector('#si-again-btn');
    if (againBtn) {
      againBtn.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }

    const nextBtn = this.root.querySelector('#si-next-round');
    if (nextBtn && isHost) nextBtn.onclick = () => this.dispatchAction('NEXT_ROUND', {});

    const pauseBtn = this.root.querySelector('#si-pause-btn');
    if (pauseBtn && isHost) pauseBtn.onclick = () => this.dispatchAction('TOGGLE_PAUSE', {});

    const openAccuse = this.root.querySelector('#si-open-accuse');
    if (openAccuse) openAccuse.onclick = () => { this.subMode = 'ACCUSE'; this.renderGame(); };

    const openGuess = this.root.querySelector('#si-open-guess');
    if (openGuess) openGuess.onclick = () => { this.subMode = 'GUESS'; this.renderGame(); };

    const cancelSub = this.root.querySelector('#si-cancel-sub');
    if (cancelSub) cancelSub.onclick = () => { this.subMode = null; this.renderGame(); };

    this.root.querySelectorAll('.si-accuse-pick').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('ACCUSE', { targetSeat: Number(btn.dataset.seat) });
    });
    this.root.querySelectorAll('.si-guess-pick').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('INTRUDER_GUESS', { locationId: btn.dataset.loc });
    });
    this.root.querySelectorAll('.si-final-pick').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('FINAL_VOTE', { targetSeat: Number(btn.dataset.seat) });
    });

    const guiltyBtn = this.root.querySelector('#si-vote-guilty');
    const innocentBtn = this.root.querySelector('#si-vote-innocent');
    if (guiltyBtn) guiltyBtn.onclick = () => this.dispatchAction('VOTE_ACCUSATION', { vote: 'GUILTY' });
    if (innocentBtn) innocentBtn.onclick = () => this.dispatchAction('VOTE_ACCUSATION', { vote: 'INNOCENT' });
  }
}
