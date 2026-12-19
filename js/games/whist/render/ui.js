import { getGfxLabel, onGfxQualityChange, toggleGfxQuality } from '../../../core/ascii-atlas.js';
import { playTurnChime } from '../../../core/audio.js';
import { getLang, onLangChange, t, toggleLang } from '../../../core/i18n.js';
import { createColorSwatchPicker, getPreferredColorIndex, PLAYER_PALETTE, setPreferredColorIndex } from '../../../core/palette.js';
import { MultiplayerClient } from '../../../net/multiplayer.js';
import { stepWhistBot } from '../engine/bot.js';
import { executeWhistValidatedAction } from '../engine/mp-dispatch.js';
import {
  createWhistState,
  getLegalWhistBids,
  getLegalWhistCards,
  getWhistAllowedActors,
  isReverseForeheadHand,
  sanitizeWhistStateForNetwork,
  SUIT_META,
  WH_PHASES,
} from '../engine/rules.js';
import { renderWhistCardCanvas } from './ascii-cards.js';

const WH_TEXT = {
  en: {
    title: 'ROMANIAN WHIST',
    subtitle: '3–6P TRICK-TAKING · EXACT BIDS · FOREHEAD 1-CARD · 5-STREAK BONUSES',
    players_hdr: 'PLAYERS (3–6)',
    add_player: '+ Add Player',
    schedule_lbl: 'GAME SCHEDULE',
    onecard_lbl: '1-CARD HANDS MODE',
    streaks_lbl: 'STREAKS (5 IN A ROW)',
    inc1_lbl: 'Include 1-card hands in streaks',
    no3zero_lbl: 'No 3 consecutive 0-bids',
    overtrump_lbl: 'Mandatory overtrumping (Obligat să supratai)',
    start_local: '▶ DEAL WHIST',
    host_room: 'Host Multiplayer Room',
    leave_room: '← Leave Room',
    copy_invite: 'Copy Invite Link',
    start_match: '▶ DEAL WHIST',
    waiting_host: 'Waiting for Host to deal...',
    dealer_tip: 'Total bids cannot equal cards dealt',
    forehead_hdr: 'OPPONENTS’ FOREHEAD CARDS (PE FRUNTE — YOUR CARD IS MASKED)',
    your_hand: 'YOUR HAND',
    trump_lbl: 'TRUMP',
    no_trump: 'NO TRUMP (8-CARD)',
    next_trick: 'Continue Trick',
    next_hand: '▶ Deal Next Hand',
    finish_match: '▶ Final Podium',
    scoresheet: 'WHIST SCORE SHEET',
    curtain_title: 'Pass Device to',
    curtain_sub: 'Private Whist hand — keep screen hidden from others!',
    curtain_btn: 'Reveal Hand',
  },
  ro: {
    title: 'WHIST ROMÂNESC',
    subtitle: '3–6J LICITAȚIE & LEVATE · PE FRUNTE (1 CARTE) · PREMIU / PENALIZARE LA 5',
    players_hdr: 'JUCĂTORI (3–6)',
    add_player: '+ Adaugă Jucător',
    schedule_lbl: 'PROGRAM JOC',
    onecard_lbl: 'MOD JOCURI DE 1 CARTE',
    streaks_lbl: 'SERII (5 LA RÂND)',
    inc1_lbl: 'Include mâinile de 1 carte în serii',
    no3zero_lbl: 'Interzis 3 licitații de 0 consecutive',
    overtrump_lbl: 'Obligat să supratai cu atu mai mare',
    start_local: '▶ ÎMPARTE CĂRȚILE',
    host_room: 'Găzduiește Cameră Online',
    leave_room: '← Părăsește Camera',
    copy_invite: 'Copiază Link Invitație',
    start_match: '▶ ÎMPARTE CĂRȚILE',
    waiting_host: 'Se așteaptă Gazda să împartă...',
    dealer_tip: 'Suma licitațiilor nu poate egala numărul de cărți',
    forehead_hdr: 'CĂRȚILE ADVERSARILOR (PE FRUNTE — CARTEA TA E ASCUNSĂ)',
    your_hand: 'MÂNA TA',
    trump_lbl: 'ATU',
    no_trump: 'FĂRĂ ATU (8 CĂRȚI)',
    next_trick: 'Continuă Levata',
    next_hand: '▶ Mâna Următoare',
    finish_match: '▶ Podium Final',
    scoresheet: 'FOAIE DE SCOR WHIST',
    curtain_title: 'Predă Dispozitivul către',
    curtain_sub: 'Cărți private de Whist — ascunde ecranul de ceilalți!',
    curtain_btn: 'Arată Cărțile',
  },
};

function whStr(key) {
  const lang = getLang();
  return WH_TEXT[lang]?.[key] || WH_TEXT.en[key] || key;
}

export class WhistUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'setup';
    this.isMultiplayer = false;
    this.state = null;
    this.privateState = null;

    this.scheduleType = '1-8-1';
    this.oneCardMode = 'forehead';
    this.streaks = 'standard';
    this.include1CardInStreaks = false;
    this.noThreeZeroBids = false;
    this.mandatoryOvertrump = false;
    this.seed = '';

    this.glow = true;
    this.muted = false;
    this.curtainClearedKey = null;
    this.lastActiveKey = '';
    this.botTimer = null;
    this.trickTimer = null;

    const pref = getPreferredColorIndex() ?? 1;
    this.setupPlayers = [
      { name: 'Player 1', isBot: false, colorIndex: pref },
      { name: 'Bot Ana', isBot: true, colorIndex: (pref + 1) % 8 },
      { name: 'Bot Mihai', isBot: true, colorIndex: (pref + 2) % 8 },
      { name: 'Bot Radu', isBot: true, colorIndex: (pref + 3) % 8 },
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
        const pill = this.root.querySelector('#wh-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeWhistValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          this.mp.saveHostState('whist', this.state);
          this.renderGame();
          await this.mp.pushState(sanitizeWhistStateForNetwork(this.state), item.seq);
          this.maybeScheduleAutomation();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        if (this.mp.role === 'host' && this.state?.schedule) return;
        this.state = data.publicState;
        this.privateState = data.privateState || null;
        this.renderGame();
      },
    };

    if (opts.prejoinedLobby) {
      this.isMultiplayer = true;
      this.mp.startPolling();
      if (this.mp.role === 'host' && opts.prejoinedLobby.status === 'PLAYING') {
        const savedHost = this.mp.loadHostState('whist');
        if (savedHost?.state) {
          if (typeof savedHost.version === 'number') this.mp.version = savedHost.version;
          if (typeof savedHost.lastSeq === 'number') this.mp.lastSeq = savedHost.lastSeq;
          this.state = savedHost.state;
          this.mode = 'game';
          this.renderGame();
          this.maybeScheduleAutomation();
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
    if (this.trickTimer) clearTimeout(this.trickTimer);
    this.mp.stopPolling();
    if (this._unsubGfx) this._unsubGfx();
    if (this._unsubLang) this._unsubLang();
  }

  getMySeatIndex() {
    if (this.isMultiplayer) return this.mp.seatIndex ?? 0;
    const allowed = getWhistAllowedActors(this.state);
    const activeHuman = allowed.find((s) => !this.state.players[s]?.isBot);
    if (activeHuman !== undefined) return activeHuman;
    const anyHuman = this.state.players.find((p) => !p.isBot);
    return anyHuman ? anyHuman.id : 0;
  }

  getMyPrivate(s, mySeat) {
    if (this.isMultiplayer && this.mp.role !== 'host') return this.privateState || { hand: [] };
    if (this.isMultiplayer && !s.players?.[mySeat]?.hand) return this.privateState || { hand: [] };
    if (isReverseForeheadHand(s)) {
      return {
        hand: (s.players[mySeat]?.hand || []).map(() => ({ hidden: true })),
        foreheadCards: s.players
          .filter((o) => o.id !== mySeat)
          .map((o) => ({ seatIndex: o.id, name: o.name, card: o.hand?.[0] || null })),
      };
    }
    if (s.handSize === 1 && s.oneCardMode === 'blind' && s.phase === WH_PHASES.BIDDING) {
      return {
        hand: (s.players[mySeat]?.hand || []).map(() => ({ hidden: true })),
        foreheadCards: null,
      };
    }
    return {
      hand: s.players[mySeat]?.hand || [],
      foreheadCards: null,
    };
  }

  needsHotseatCurtain() {
    if (this.isMultiplayer || !this.state) return false;
    const humans = this.state.players.filter((p) => !p.isBot);
    if (humans.length <= 1) return false;
    const allowed = getWhistAllowedActors(this.state);
    const activeHuman = allowed.find((s) => !this.state.players[s]?.isBot);
    if (activeHuman === undefined) return false;
    if (this.state.phase === WH_PHASES.TRICK_PAUSE || this.state.phase === WH_PHASES.HAND_SCORE || this.state.phase === WH_PHASES.GAME_OVER) return false;
    const key = `${this.state.handIndex}:${this.state.trickNumber}:${this.state.phase}:${activeHuman}`;
    return this.curtainClearedKey !== key;
  }

  renderSetup() {
    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="wh-back-hub" class="btn btn-sm">${t('back_hub')}</button>
            <div style="display:flex;gap:6px;align-items:center;">
              <button id="wh-setup-lang" class="btn btn-sm">${getLang() === 'ro' ? 'RO | en' : 'EN | ro'}</button>
              <span style="color:#facc15;font-weight:bold;">${whStr('title')}</span>
            </div>
          </div>
          <header class="setup-header">
            <h1 style="color:#facc15;letter-spacing:2px;margin:4px 0;">${whStr('title')}</h1>
            <p class="subtitle">${whStr('subtitle')}</p>
          </header>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">${whStr('players_hdr')}</div>
              <div id="wh-players-list" class="players-list"></div>
              <button id="wh-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= 6 ? 'disabled' : ''}>${whStr('add_player')}</button>
            </div>
            <div class="panel">
              <div class="panel-title">HOUSE RULES & MODE</div>
              <button id="wh-host-btn" class="btn btn-mode" style="width:100%;margin-bottom:10px;">${whStr('host_room')}</button>

              <label class="panel-title">${whStr('schedule_lbl')}</label>
              <select id="wh-sched-sel" style="width:100%;margin-bottom:8px;">
                <option value="1-8-1" ${this.scheduleType === '1-8-1' ? 'selected' : ''}>1–8–1 (Standard)</option>
                <option value="8-1-8" ${this.scheduleType === '8-1-8' ? 'selected' : ''}>8–1–8</option>
                <option value="quick" ${this.scheduleType === 'quick' ? 'selected' : ''}>Quick (15 Hands)</option>
              </select>

              <label class="panel-title">${whStr('onecard_lbl')}</label>
              <select id="wh-onecard-sel" style="width:100%;margin-bottom:8px;">
                <option value="forehead" ${this.oneCardMode === 'forehead' ? 'selected' : ''}>Forehead (Pe frunte)</option>
                <option value="regular" ${this.oneCardMode === 'regular' ? 'selected' : ''}>Regular (See Own)</option>
                <option value="blind" ${this.oneCardMode === 'blind' ? 'selected' : ''}>Blind (Hidden)</option>
              </select>

              <label class="panel-title">${whStr('streaks_lbl')}</label>
              <select id="wh-streaks-sel" style="width:100%;margin-bottom:8px;">
                <option value="standard" ${this.streaks === 'standard' ? 'selected' : ''}>Standard (+10 / -10)</option>
                <option value="light" ${this.streaks === 'light' ? 'selected' : ''}>Light (+5 / -5)</option>
                <option value="off" ${this.streaks === 'off' ? 'selected' : ''}>Off</option>
              </select>

              <div style="display:flex;flex-direction:column;gap:6px;margin:8px 0;font-size:12px;">
                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                  <input id="wh-inc1-chk" type="checkbox" ${this.include1CardInStreaks ? 'checked' : ''} /> ${whStr('inc1_lbl')}
                </label>
                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                  <input id="wh-no3z-chk" type="checkbox" ${this.noThreeZeroBids ? 'checked' : ''} /> ${whStr('no3zero_lbl')}
                </label>
                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                  <input id="wh-over-chk" type="checkbox" ${this.mandatoryOvertrump ? 'checked' : ''} /> ${whStr('overtrump_lbl')}
                </label>
              </div>

              <label class="panel-title">SEED (Optional)</label>
              <input id="wh-seed-input" type="text" value="${this.seed}" placeholder="Random" />
              <div id="wh-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="wh-start-btn" class="btn btn-primary btn-lg">${whStr('start_local')}</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#wh-back-hub').onclick = () => { if (this.onBackToHub) this.onBackToHub(); };
    this.root.querySelector('#wh-setup-lang').onclick = () => toggleLang();
    this.root.querySelector('#wh-sched-sel').onchange = (e) => { this.scheduleType = e.target.value; };
    this.root.querySelector('#wh-onecard-sel').onchange = (e) => { this.oneCardMode = e.target.value; };
    this.root.querySelector('#wh-streaks-sel').onchange = (e) => { this.streaks = e.target.value; };
    this.root.querySelector('#wh-inc1-chk').onchange = (e) => { this.include1CardInStreaks = e.target.checked; };
    this.root.querySelector('#wh-no3z-chk').onchange = (e) => { this.noThreeZeroBids = e.target.checked; };
    this.root.querySelector('#wh-over-chk').onchange = (e) => { this.mandatoryOvertrump = e.target.checked; };
    this.root.querySelector('#wh-seed-input').oninput = (e) => { this.seed = e.target.value; };
    this.root.querySelector('#wh-add-player').onclick = () => {
      if (this.setupPlayers.length >= 6) return;
      this.setupPlayers.push({ name: `Bot ${this.setupPlayers.length + 1}`, isBot: true, colorIndex: this.setupPlayers.length % 8 });
      this.renderSetup();
    };
    this.root.querySelector('#wh-host-btn').onclick = () => this.createHostLobby();
    this.root.querySelector('#wh-start-btn').onclick = () => this.startLocalGame();

    const listEl = this.root.querySelector('#wh-players-list');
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
      const data = await this.mp.createRoom(hostName, 'whist');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#wh-setup-err');
      if (el) el.textContent = err.message;
    }
  }

  renderLobby(lobby) {
    this.mode = 'lobby';
    const isHost = this.mp.role === 'host';
    const inviteUrl = this.mp.getInviteUrl(false);
    const cfg = lobby.config || {};
    const scheduleType = cfg.scheduleType || this.scheduleType || '1-8-1';
    const oneCardMode = cfg.oneCardMode || this.oneCardMode || 'forehead';
    const streaks = cfg.streaks || this.streaks || 'standard';
    const include1CardInStreaks = !!cfg.include1CardInStreaks;
    const noThreeZeroBids = !!cfg.noThreeZeroBids;
    const mandatoryOvertrump = !!cfg.mandatoryOvertrump;

    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="wh-leave-lobby" class="btn btn-sm">${whStr('leave_room')}</button>
            <div style="display:flex;gap:6px;align-items:center;">
              <button id="wh-lobby-lang" class="btn btn-sm">${getLang() === 'ro' ? 'RO | en' : 'EN | ro'}</button>
              <span style="color:#facc15;font-weight:bold;">ROMANIAN WHIST · ${lobby.roomCode}</span>
            </div>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="wh-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="wh-copy-invite" class="btn btn-sm btn-primary">${whStr('copy_invite')}</button>
            </div>
          </div>
          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">SEATS (${lobby.seats.length}/6 — Min 3)</div>
              <div id="wh-lobby-seats" class="players-list"></div>
              ${isHost && lobby.seats.length < 6 ? '<button id="wh-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
            </div>
            <div class="panel">
              <div class="panel-title">HOUSE RULES</div>
              <label class="panel-title">${whStr('schedule_lbl')}</label>
              <select id="wh-lobby-sched" style="width:100%;margin-bottom:8px;" ${!isHost ? 'disabled' : ''}>
                <option value="1-8-1" ${scheduleType === '1-8-1' ? 'selected' : ''}>1–8–1 (Standard)</option>
                <option value="8-1-8" ${scheduleType === '8-1-8' ? 'selected' : ''}>8–1–8</option>
                <option value="quick" ${scheduleType === 'quick' ? 'selected' : ''}>Quick (15 Hands)</option>
              </select>

              <label class="panel-title">${whStr('onecard_lbl')}</label>
              <select id="wh-lobby-onecard" style="width:100%;margin-bottom:8px;" ${!isHost ? 'disabled' : ''}>
                <option value="forehead" ${oneCardMode === 'forehead' ? 'selected' : ''}>Forehead (Pe frunte)</option>
                <option value="regular" ${oneCardMode === 'regular' ? 'selected' : ''}>Regular (See Own)</option>
                <option value="blind" ${oneCardMode === 'blind' ? 'selected' : ''}>Blind (Hidden)</option>
              </select>

              <label class="panel-title">${whStr('streaks_lbl')}</label>
              <select id="wh-lobby-streaks" style="width:100%;margin-bottom:8px;" ${!isHost ? 'disabled' : ''}>
                <option value="standard" ${streaks === 'standard' ? 'selected' : ''}>Standard (+10 / -10)</option>
                <option value="light" ${streaks === 'light' ? 'selected' : ''}>Light (+5 / -5)</option>
                <option value="off" ${streaks === 'off' ? 'selected' : ''}>Off</option>
              </select>

              <div style="display:flex;flex-direction:column;gap:6px;margin-top:6px;font-size:12px;">
                <label style="display:flex;align-items:center;gap:6px;"><input id="wh-lobby-inc1" type="checkbox" ${include1CardInStreaks ? 'checked' : ''} ${!isHost ? 'disabled' : ''} /> ${whStr('inc1_lbl')}</label>
                <label style="display:flex;align-items:center;gap:6px;"><input id="wh-lobby-no3z" type="checkbox" ${noThreeZeroBids ? 'checked' : ''} ${!isHost ? 'disabled' : ''} /> ${whStr('no3zero_lbl')}</label>
                <label style="display:flex;align-items:center;gap:6px;"><input id="wh-lobby-over" type="checkbox" ${mandatoryOvertrump ? 'checked' : ''} ${!isHost ? 'disabled' : ''} /> ${whStr('overtrump_lbl')}</label>
              </div>
            </div>
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="wh-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < 3 ? 'disabled' : ''}>${whStr('start_match')}</button>`
              : `<div class="subtitle">${whStr('waiting_host')}</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#wh-lobby-lang').onclick = () => toggleLang();
    this.root.querySelector('#wh-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#wh-copy-invite').onclick = () => navigator.clipboard?.writeText(inviteUrl);

    if (isHost) {
      const pushCfg = (patch) => this.mp.updateLobby({ config: { ...cfg, ...patch } });
      this.root.querySelector('#wh-lobby-sched').onchange = (e) => pushCfg({ scheduleType: e.target.value });
      this.root.querySelector('#wh-lobby-onecard').onchange = (e) => pushCfg({ oneCardMode: e.target.value });
      this.root.querySelector('#wh-lobby-streaks').onchange = (e) => pushCfg({ streaks: e.target.value });
      this.root.querySelector('#wh-lobby-inc1').onchange = (e) => pushCfg({ include1CardInStreaks: e.target.checked });
      this.root.querySelector('#wh-lobby-no3z').onchange = (e) => pushCfg({ noThreeZeroBids: e.target.checked });
      this.root.querySelector('#wh-lobby-over').onchange = (e) => pushCfg({ mandatoryOvertrump: e.target.checked });
      const addBotBtn = this.root.querySelector('#wh-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });

      this.root.querySelector('#wh-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return { name: s.name, isBot: !!s.isBot, color: pal.color, colorName: pal.name };
        });
        this.state = createWhistState({
          players,
          scheduleType,
          oneCardMode,
          streaks,
          include1CardInStreaks,
          noThreeZeroBids,
          mandatoryOvertrump,
        });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeWhistStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleAutomation();
      };
    }

    const seatsEl = this.root.querySelector('#wh-lobby-seats');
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
      return { name: p.name.trim() || 'Player', isBot: p.isBot, color: pal.color, colorName: pal.name };
    });
    const seedNum = this.seed.trim() ? Number(this.seed.trim()) : null;
    this.isMultiplayer = false;
    this.state = createWhistState({
      players,
      scheduleType: this.scheduleType,
      oneCardMode: this.oneCardMode,
      streaks: this.streaks,
      include1CardInStreaks: this.include1CardInStreaks,
      noThreeZeroBids: this.noThreeZeroBids,
      mandatoryOvertrump: this.mandatoryOvertrump,
      seed: Number.isFinite(seedNum) ? seedNum : null,
    });
    this.mode = 'game';
    this.renderGame();
    this.maybeScheduleAutomation();
  }

  maybeScheduleAutomation() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.trickTimer) clearTimeout(this.trickTimer);
    if (!this.state || (this.isMultiplayer && this.mp.role !== 'host')) return;
    if (this.state.phase === WH_PHASES.GAME_OVER) return;

    if (this.state.phase === WH_PHASES.TRICK_PAUSE) {
      this.trickTimer = setTimeout(async () => {
        if (!this.state || this.state.phase !== WH_PHASES.TRICK_PAUSE) return;
        if (executeWhistValidatedAction(this.state, 0, { type: 'NEXT_TRICK', payload: {} })) {
          if (this.isMultiplayer && this.mp.role === 'host') {
            await this.mp.pushState(sanitizeWhistStateForNetwork(this.state), this.mp.lastSeq);
          }
          this.renderGame();
          this.maybeScheduleAutomation();
        }
      }, 1100);
      return;
    }

    const allowed = getWhistAllowedActors(this.state);
    if (allowed.length === 0) return;
    if (this.state.phase === WH_PHASES.HAND_SCORE) return; // Wait for human click to advance hand

    const actor = allowed[0];
    if (!this.state.players[actor]?.isBot) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepWhistBot(this.state)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeWhistStateForNetwork(this.state), this.mp.lastSeq);
        }
        this.renderGame();
        this.maybeScheduleAutomation();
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
    const ok = executeWhistValidatedAction(this.state, seat, { type, payload });
    if (ok) {
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeWhistStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.renderGame();
      this.maybeScheduleAutomation();
    }
  }

  renderGame() {
    if (!this.state) return;
    const s = this.state;
    const mySeat = this.getMySeatIndex();
    const priv = this.getMyPrivate(s, mySeat);
    const allowed = getWhistAllowedActors(s);
    const canAct = allowed.includes(mySeat);
    const isHost = !this.isMultiplayer || this.mp.role === 'host';

    const activeKey = `${s.handIndex}:${s.trickNumber}:${s.phase}:${allowed.join(',')}`;
    if (canAct && activeKey !== this.lastActiveKey && !this.muted) playTurnChime();
    this.lastActiveKey = activeKey;

    const curtainNeeded = this.needsHotseatCurtain();
    const activeHuman = allowed.find((idx) => !s.players[idx]?.isBot);
    const trumpMeta = s.trumpSuit ? SUIT_META[s.trumpSuit] : null;
    const trumpText = trumpMeta ? `${trumpMeta.symbol} ${trumpMeta.name}` : whStr('no_trump');

    const trickCards = s.phase === WH_PHASES.TRICK_PAUSE && s.lastTrick ? s.lastTrick.cards : s.currentTrick;

    this.root.innerHTML = `
      <div class="sab-shell">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#facc15;">${whStr('title')}</strong>
            <span>Hand ${s.handIndex + 1}/${s.schedule.length} (${s.handSize}c)</span>
            <span style="color:${trumpMeta ? trumpMeta.color : '#94a3b8'};font-weight:bold;">${whStr('trump_lbl')}: ${trumpText}</span>
            ${this.isMultiplayer ? `<span id="wh-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="wh-lang" class="btn btn-sm">${getLang() === 'ro' ? 'RO | en' : 'EN | ro'}</button>
            <button id="wh-gfx" class="btn btn-sm">${getGfxLabel(true)}</button>
            <button id="wh-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="wh-hub" class="btn btn-sm">${t('back_hub')}</button>
          </div>
        </header>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">${s.lastActionText}</div>

            <div class="panel" style="display:flex;gap:14px;align-items:center;flex-wrap:wrap;justify-content:space-between;background:#04060a;">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                <div id="wh-trump-host"></div>
                <div>
                  <div class="panel-title" style="margin:0 0 4px 0;">CURRENT TRICK (${trickCards.length}/${s.players.length})</div>
                  <div id="wh-trick-host" style="display:flex;gap:8px;flex-wrap:wrap;min-height:80px;align-items:center;"></div>
                </div>
              </div>
            </div>

            ${priv.foreheadCards ? `
              <div class="panel" style="background:#070b12;border-color:#facc15;">
                <div class="panel-title" style="color:#facc15;">${whStr('forehead_hdr')}</div>
                <div id="wh-forehead-host" style="display:flex;gap:10px;flex-wrap:wrap;"></div>
              </div>
            ` : ''}

            <div class="panel" id="wh-controls">${this.renderControls(s, mySeat, canAct, isHost)}</div>

            <div class="panel" style="background:#04060a;">
              <div class="panel-title">${whStr('your_hand')} (${priv.hand.length})</div>
              <div id="wh-hand-host" style="display:flex;gap:8px;flex-wrap:wrap;"></div>
            </div>
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">PLAYERS</div>
            <div class="ll-tracker-list">
              ${s.players.map((p) => {
                const dots = '●'.repeat(p.winStreak) + '○'.repeat(Math.max(0, 5 - p.winStreak));
                return `
                  <div class="ll-tracker-row" style="flex-direction:column;align-items:flex-start;gap:2px;">
                    <div style="display:flex;justify-content:space-between;width:100%;">
                      <span style="color:${p.color};font-weight:bold;">${p.name} ${p.id === s.dealerSeat ? '[D]' : ''} ${p.id === mySeat ? '(You)' : ''}</span>
                      <strong style="color:var(--gold);">${p.score} pts</strong>
                    </div>
                    <div style="font-size:11px;color:var(--text-dim);display:flex;justify-content:space-between;width:100%;">
                      <span>Bid: ${p.bid ?? '-'} · Won: ${p.tricksWon}</span>
                      ${s.streaks !== 'off' ? `<span style="color:#4ade80;" title="Win Streak">${dots}</span>` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>

            <div class="panel-title" style="margin-top:10px;">${whStr('scoresheet')}</div>
            <div id="wh-scoresheet" style="overflow-x:auto;max-height:220px;overflow-y:auto;font-size:11px;">
              <table style="width:100%;border-collapse:collapse;text-align:center;">
                <thead>
                  <tr style="border-bottom:1px solid #334155;color:#94a3b8;">
                    <th>#</th>
                    ${s.players.map((p) => `<th style="color:${p.color};">${p.name.slice(0, 5)}</th>`).join('')}
                  </tr>
                </thead>
                <tbody>
                  ${s.scoreSheet.slice(-12).map((row) => `
                    <tr style="border-bottom:1px solid #1e293b;">
                      <td style="color:#94a3b8;">${row.handSize}c</td>
                      ${row.rows.map((r) => `<td>${r.bid}→<strong>${r.total}</strong>${r.streakEvent ? `<span style="color:#facc15;">(${r.streakEvent})</span>` : ''}</td>`).join('')}
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </aside>
        </div>

        ${curtainNeeded && activeHuman !== undefined ? `
          <div class="privacy-curtain">
            <div class="panel" style="max-width:360px;text-align:center;">
              <h3 style="color:#facc15;">${whStr('curtain_title')}: ${s.players[activeHuman].name}</h3>
              <p style="color:var(--text-dim);margin:10px 0;">${whStr('curtain_sub')}</p>
              <button id="wh-reveal-curtain" class="btn btn-primary btn-lg">${whStr('curtain_btn')}</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    // Render Trump Card
    const trumpHost = this.root.querySelector('#wh-trump-host');
    if (s.trumpCard) {
      const tc = renderWhistCardCanvas(s.trumpCard, { playable: true, isTrump: true, glow: this.glow, compact: true });
      trumpHost.appendChild(tc);
    }

    // Render Trick Cards
    const trickHost = this.root.querySelector('#wh-trick-host');
    for (const play of trickCards) {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:2px;';
      const lbl = document.createElement('span');
      lbl.style.cssText = `font-size:11px;color:${s.players[play.seatIndex]?.color || '#e2e8f0'};`;
      lbl.textContent = s.players[play.seatIndex]?.name || '';
      const cvs = renderWhistCardCanvas(play.card, {
        playable: true,
        isTrump: s.trumpSuit && play.card.suit === s.trumpSuit,
        glow: this.glow,
        compact: true,
      });
      wrap.append(lbl, cvs);
      trickHost.appendChild(wrap);
    }

    // Render Forehead Cards if 1-card Pe frunte
    const foreheadHost = this.root.querySelector('#wh-forehead-host');
    if (foreheadHost && priv.foreheadCards) {
      for (const item of priv.foreheadCards) {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:2px;';
        const lbl = document.createElement('span');
        lbl.style.cssText = `font-size:11px;color:${s.players[item.seatIndex]?.color || '#e2e8f0'};font-weight:bold;`;
        lbl.textContent = item.name;
        const cvs = renderWhistCardCanvas(item.card, {
          playable: true,
          isTrump: s.trumpSuit && item.card?.suit === s.trumpSuit,
          glow: this.glow,
          compact: true,
        });
        wrap.append(lbl, cvs);
        foreheadHost.appendChild(wrap);
      }
    }

    // Render Hand Cards
    const handHost = this.root.querySelector('#wh-hand-host');
    const legalCardIds =
      s.phase === WH_PHASES.PLAY_TRICK && canAct && !priv.hand[0]?.hidden
        ? new Set(getLegalWhistCards(priv.hand, s.currentTrick, s.trumpSuit, s.mandatoryOvertrump))
        : null;

    priv.hand.forEach((card) => {
      const isPlayable = s.phase === WH_PHASES.PLAY_TRICK && canAct && (card.hidden || legalCardIds?.has(card.id));
      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.style.cssText = `padding:3px;background:#04060a;border-color:${isPlayable ? '#38bdf8' : '#1e293b'};opacity:${s.phase === WH_PHASES.PLAY_TRICK && canAct && !isPlayable ? 0.42 : 1};`;
      btn.disabled = !isPlayable;
      const cvs = renderWhistCardCanvas(card, {
        playable: card.hidden ? true : (s.phase !== WH_PHASES.PLAY_TRICK || !canAct || isPlayable),
        isTrump: !card.hidden && s.trumpSuit && card.suit === s.trumpSuit,
        glow: this.glow,
      });
      btn.appendChild(cvs);
      if (isPlayable) {
        btn.onclick = () => {
          // On forehead/blind 1-card play, server/host uses player's actual single card id if masked
          const actualId = card.hidden ? (this.state.players[mySeat]?.hand?.[0]?.id || 'PLAY_MASKED') : card.id;
          this.dispatchAction('PLAY_CARD', { cardId: actualId });
        };
      }
      handHost.appendChild(btn);
    });

    // Bind chrome & controls
    this.root.querySelector('#wh-lang').onclick = () => toggleLang();
    this.root.querySelector('#wh-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#wh-glow').onclick = () => { this.glow = !this.glow; this.renderGame(); };
    this.root.querySelector('#wh-hub').onclick = () => { this.destroy(); if (this.onBackToHub) this.onBackToHub(); };

    const revealBtn = this.root.querySelector('#wh-reveal-curtain');
    if (revealBtn) {
      revealBtn.onclick = () => {
        this.curtainClearedKey = `${s.handIndex}:${s.trickNumber}:${s.phase}:${activeHuman}`;
        this.renderGame();
      };
    }

    this.root.querySelectorAll('.wh-bid-btn').forEach((b) => {
      b.onclick = () => this.dispatchAction('PLACE_BID', { bid: Number(b.dataset.bid) });
    });
    const ntBtn = this.root.querySelector('#wh-next-trick');
    if (ntBtn) ntBtn.onclick = () => this.dispatchAction('NEXT_TRICK', {});
    const nhBtn = this.root.querySelector('#wh-next-hand');
    if (nhBtn) nhBtn.onclick = () => this.dispatchAction('NEXT_HAND', {});
    const agBtn = this.root.querySelector('#wh-again-btn');
    if (agBtn) {
      agBtn.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }
  }

  renderControls(s, mySeat, canAct, isHost) {
    if (s.phase === WH_PHASES.GAME_OVER) {
      const winnerNames = s.players.filter((p) => s.winners.includes(p.id)).map((p) => p.name).join(', ');
      return `
        <div style="text-align:center;">
          <h2 style="color:var(--gold);margin:4px 0;">WHIST MATCH COMPLETE!</h2>
          <p style="color:#4ade80;margin-bottom:10px;">Winner(s): <strong>${winnerNames}</strong></p>
          <button id="wh-again-btn" class="btn btn-primary">${this.isMultiplayer ? t('back_hub') : 'Play Again'}</button>
        </div>
      `;
    }

    if (s.phase === WH_PHASES.TRICK_PAUSE) {
      const winName = s.players[s.lastTrick?.winnerSeat]?.name || '';
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <span style="color:#4ade80;font-weight:bold;">${winName} wins the trick!</span>
          ${isHost ? `<button id="wh-next-trick" class="btn btn-sm btn-primary">${whStr('next_trick')}</button>` : ''}
        </div>
      `;
    }

    if (s.phase === WH_PHASES.HAND_SCORE) {
      return `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <span style="color:var(--gold);font-weight:bold;">Hand ${s.handIndex + 1} complete!</span>
          ${isHost ? `<button id="wh-next-hand" class="btn btn-primary">${s.handIndex + 1 >= s.schedule.length ? whStr('finish_match') : whStr('next_hand')}</button>` : '<span class="subtitle">Waiting for Host...</span>'}
        </div>
      `;
    }

    if (s.phase === WH_PHASES.BIDDING) {
      if (!canAct) {
        return `<div style="color:var(--text-dim);">Waiting for ${s.players[s.bidTurnSeat]?.name} to bid...</div>`;
      }
      const legal = new Set(getLegalWhistBids(s, mySeat));
      return `
        <div class="panel-title">BIDDING — Choose how many tricks you will win (0..${s.handSize}):</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${Array.from({ length: s.handSize + 1 }, (_, b) => {
            const ok = legal.has(b);
            return `<button class="btn btn-primary wh-bid-btn" data-bid="${b}" ${!ok ? `disabled title="${whStr('dealer_tip')}" style="opacity:0.35;"` : ''}>${b}</button>`;
          }).join('')}
        </div>
      `;
    }

    if (s.phase === WH_PHASES.PLAY_TRICK) {
      return canAct
        ? `<div style="color:#38bdf8;font-weight:bold;">Your turn! Click a highlighted card in your hand to play.</div>`
        : `<div style="color:var(--text-dim);">Waiting for ${s.players[s.currentTurnSeat]?.name} to play a card...</div>`;
    }

    return '';
  }
}
