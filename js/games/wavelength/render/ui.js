import { isUltraQuality, onGfxQualityChange, toggleGfxQuality } from '../../../core/ascii-atlas.js';
import { playTurnChime } from '../../../core/audio.js';
import { getLang, onLangChange, t, toggleLang } from '../../../core/i18n.js';
import {
  createColorSwatchPicker,
  getNextAvailableColorIndex,
  getPreferredColorIndex,
  PLAYER_PALETTE,
  setPreferredColorIndex,
} from '../../../core/palette.js';
import { MultiplayerClient } from '../../../net/multiplayer.js';
import { stepWavelengthBot } from '../engine/bot.js';
import { executeWavelengthValidatedAction } from '../engine/mp-dispatch.js';
import {
  createWavelengthState,
  getWavelengthAllowedActors,
  hydrateWavelengthClientState,
  sanitizeWavelengthStateForNetwork,
  WL_PHASES,
} from '../engine/rules.js';
import { dialCoordsToPercent, renderWavelengthDialCanvas } from './ascii-dial.js';

export class WavelengthUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'local';
    this.gameMode = 'COOP'; // 'TEAM' | 'COOP'
    this.wordLanguage = getLang();
    this.privacyCurtain = true;
    this.seed = '';
    this.glow = true;
    this.muted = false;
    this.frame = 0;

    const pref = getPreferredColorIndex();
    const c0 = pref !== null ? pref : 1;
    const c1 = c0 === 4 ? 0 : 4;
    this.setupPlayers = [
      { name: 'Player 1', isBot: false, colorIndex: c0, team: 0 },
      { name: 'Bot 2', isBot: true, colorIndex: c1, team: 1 },
    ];

    this.state = null;
    this.isMultiplayer = false;
    this.curtainClearedKey = '';
    this.lastActiveKey = '';
    this.botTimer = null;
    this.dragging = false;

    this._unsubGfx = onGfxQualityChange(() => {
      if (this.state && this.mode === 'game') {
        const btn = this.root.querySelector('#wl-gfx');
        if (btn) btn.textContent = isUltraQuality() ? '2×' : '1×';
        this.renderGame();
      }
    });
    this._unsubLang = onLangChange(() => {
      if (this.mode === 'local') this.renderSetup();
      else if (this.mode === 'lobby' && this.mp.lobby) this.renderLobby(this.mp.lobby);
      else if (this.mode === 'game' && this.state) this.renderGame();
    });

    this.mp = opts.mpClient || new MultiplayerClient({});
    this.mp.callbacks = {
      onLobbyUpdate: (lobby) => {
        if (this.mode === 'lobby') this.renderLobby(lobby);
      },
      onConnectionChange: (ok) => {
        const pill = this.root.querySelector('#wl-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeWavelengthValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          this.renderGame();
          await this.mp.pushState(sanitizeWavelengthStateForNetwork(this.state), item.seq);
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        this.state = hydrateWavelengthClientState(data.publicState, data.privateState);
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
    if (this._unsubGfx) this._unsubGfx();
    if (this._unsubLang) this._unsubLang();
    this.mp.stopPolling();
    this.root.innerHTML = '';
  }

  getMySeatIndex() {
    if (this.isMultiplayer) return this.mp.seatIndex;
    if (!this.state) return 0;
    const allowed = getWavelengthAllowedActors(this.state);
    const humanAllowed = allowed.find((id) => !this.state.players[id]?.isBot);
    if (humanAllowed !== undefined) return humanAllowed;
    const firstHuman = this.state.players.find((p) => !p.isBot);
    return firstHuman ? firstHuman.id : 0;
  }

  needsHotseatCurtain() {
    if (this.isMultiplayer || !this.privacyCurtain || !this.state) return false;
    if (this.state.phase !== WL_PHASES.PSYCHIC_CLUE) return false;
    const humans = this.state.players.filter((p) => !p.isBot);
    if (humans.length <= 1) return false;
    if (this.state.players[this.state.psychicSeat]?.isBot) return false;
    const key = `${this.state.round}:${this.state.psychicSeat}`;
    return this.curtainClearedKey !== key;
  }

  renderSetup() {
    this.mode = 'local';
    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="wl-back-hub" class="btn btn-sm">${t('back_hub')}</button>
            <span style="color:#f472b6;font-weight:bold;">WAVELENGTH ASCII</span>
          </div>
          <header class="setup-header">
            <pre class="ascii-logo" style="color:#f472b6;">
__        ___ __     _______ _     _____ _   _  ____ _____ _   _ 
\\ \\      / / \\\\ \\   / / ____| |   | ____| \\ | |/ ___|_   _| | | |
 \\ \\ /\\ / / _ \\\\ \\ / /|  _| | |   |  _| |  \\| | |  _  | | | |_| |
  \\ V  V / ___ \\\\ V / | |___| |___| |___| |\\  | |_| | | | |  _  |
   \\_/\\_/_/   \\_\\\\_/  |_____|_____|_____|_| \\_|\\____| |_| |_| |_|
            </pre>
            <p class="subtitle">80×36 NEON ASCII RADAR DIAL · 105 SPECTRUMS · 2–12 PLAYERS</p>
          </header>

          <div class="mode-switcher">
            <button id="wl-mode-local" class="btn btn-mode active">${t('local_game')}</button>
            <button id="wl-mode-host" class="btn btn-mode">${t('host_room')}</button>
          </div>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">PLAYERS (${this.setupPlayers.length}/12)</div>
              <div id="wl-players-list" class="players-list"></div>
              <button id="wl-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= 12 ? 'disabled' : ''}>+ Add Player</button>
            </div>
            <div class="panel">
              <div class="panel-title">MODE & OPTIONS</div>
              <div class="option-row" style="margin-bottom:10px;">
                <label>Mode:</label>
                <select id="wl-game-mode">
                  <option value="COOP" ${this.gameMode === 'COOP' ? 'selected' : ''}>Co-op High Score (7 Rounds)</option>
                  <option value="TEAM" ${this.gameMode === 'TEAM' ? 'selected' : ''}>Team Battle (First to 10 pts)</option>
                </select>
              </div>
              <div class="option-row" style="margin-bottom:10px;">
                <label>${t('word_lang_label')}</label>
                <select id="wl-word-lang">
                  <option value="en" ${this.wordLanguage === 'en' ? 'selected' : ''}>${t('word_lang_en')}</option>
                  <option value="ro" ${this.wordLanguage === 'ro' ? 'selected' : ''}>${t('word_lang_ro')}</option>
                </select>
              </div>
              <label class="expansion-item" style="margin-bottom:10px;cursor:pointer;">
                <input type="checkbox" id="wl-curtain-toggle" ${this.privacyCurtain ? 'checked' : ''} />
                <span><strong>Hotseat Privacy Curtain</strong><br><small style="color:var(--text-dim);">Hides Psychic's target wedge in pass-and-play</small></span>
              </label>
              <div class="option-row">
                <label>Seed (opt):</label>
                <input id="wl-seed" type="text" value="${this.seed}" placeholder="Random" />
              </div>
              <div id="wl-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="wl-start-btn" class="btn btn-primary btn-lg">▶ CALIBRATE RADAR</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#wl-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#wl-mode-host').onclick = () => this.createHostLobby();
    this.root.querySelector('#wl-game-mode').onchange = (e) => {
      this.gameMode = e.target.value;
      this.renderSetup();
    };
    this.root.querySelector('#wl-word-lang').onchange = (e) => {
      this.wordLanguage = e.target.value === 'ro' ? 'ro' : 'en';
    };
    this.root.querySelector('#wl-curtain-toggle').onchange = (e) => {
      this.privacyCurtain = e.target.checked;
    };
    this.root.querySelector('#wl-seed').oninput = (e) => { this.seed = e.target.value; };
    this.root.querySelector('#wl-add-player').onclick = () => {
      if (this.setupPlayers.length >= 12) return;
      const used = this.setupPlayers.map((p) => p.colorIndex);
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: getNextAvailableColorIndex(used),
        team: this.setupPlayers.length % 2,
      });
      if (this.setupPlayers.length >= 4 && this.gameMode === 'COOP') {
        this.gameMode = 'TEAM';
      }
      this.renderSetup();
    };

    const listEl = this.root.querySelector('#wl-players-list');
    this.setupPlayers.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'player-row';
      row.style.flexWrap = 'wrap';

      const nameIn = document.createElement('input');
      nameIn.type = 'text';
      nameIn.value = p.name;
      nameIn.maxLength = 18;
      nameIn.oninput = () => { p.name = nameIn.value; };

      const sel = document.createElement('select');
      sel.innerHTML = `<option value="human">Human</option><option value="bot">AI Bot</option>`;
      sel.value = p.isBot ? 'bot' : 'human';
      sel.onchange = () => { p.isBot = sel.value === 'bot'; };

      const teamBtn = document.createElement('button');
      teamBtn.className = 'btn btn-sm';
      teamBtn.style.color = p.team === 0 ? '#38bdf8' : '#e879f9';
      teamBtn.textContent = p.team === 0 ? 'Cyan' : 'Magenta';
      teamBtn.onclick = () => {
        p.team = 1 - p.team;
        this.renderSetup();
      };

      const rmBtn = document.createElement('button');
      rmBtn.className = 'btn btn-sm btn-danger';
      rmBtn.textContent = '✕';
      rmBtn.disabled = this.setupPlayers.length <= 2;
      rmBtn.onclick = () => {
        if (this.setupPlayers.length > 2) {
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

      row.append(nameIn, sel, ...(this.gameMode === 'TEAM' ? [teamBtn] : []), rmBtn, swatch);
      listEl.appendChild(row);
    });

    this.root.querySelector('#wl-start-btn').onclick = () => this.startLocalGame();
  }

  async createHostLobby() {
    try {
      await this.mp.fetchServerInfo();
      const hostName = this.setupPlayers[0]?.name || 'Host';
      const data = await this.mp.createRoom(hostName, 'wavelength');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#wl-setup-err');
      if (el) el.textContent = err.message;
    }
  }

  renderLobby(lobby) {
    this.mode = 'lobby';
    const isHost = this.mp.role === 'host';
    const inviteUrl = this.mp.getInviteUrl(false);
    const cfg = lobby.config || {};
    const wlMode = cfg.mode || (lobby.seats.length >= 4 ? 'TEAM' : 'COOP');
    const wlWordLang = cfg.wordLanguage || this.wordLanguage || 'en';

    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="wl-leave-lobby" class="btn btn-sm">← ${t('leave_room')}</button>
            <span style="color:#f472b6;font-weight:bold;">WAVELENGTH LOBBY · ${lobby.roomCode}</span>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="wl-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="wl-copy-invite" class="btn btn-sm btn-primary">${t('copy_invite')}</button>
            </div>
          </div>
          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">SEATS (${lobby.seats.length}/12)</div>
              <div id="wl-lobby-seats" class="players-list"></div>
              ${isHost && lobby.seats.length < 12 ? '<button id="wl-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
            </div>
            <div class="panel">
              <div class="panel-title">GAME MODE</div>
              <select id="wl-lobby-mode" ${!isHost ? 'disabled' : ''}>
                <option value="COOP" ${wlMode === 'COOP' ? 'selected' : ''}>Co-op High Score (7 Rounds)</option>
                <option value="TEAM" ${wlMode === 'TEAM' ? 'selected' : ''}>Team Battle (First to 10)</option>
              </select>
              <div class="panel-title" style="margin-top:12px;">${t('wl_word_lang')}</div>
              <select id="wl-lobby-word-lang" ${!isHost ? 'disabled' : ''}>
                <option value="en" ${wlWordLang === 'en' ? 'selected' : ''}>English (EN)</option>
                <option value="ro" ${wlWordLang === 'ro' ? 'selected' : ''}>Română (RO)</option>
              </select>
            </div>
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="wl-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < 2 ? 'disabled' : ''}>▶ ${t('start_match')}</button>`
              : `<div class="subtitle">${t('waiting_host')}</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#wl-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#wl-copy-invite').onclick = () => {
      navigator.clipboard?.writeText(inviteUrl);
    };
    if (isHost) {
      this.root.querySelector('#wl-lobby-mode').onchange = (e) => {
        this.mp.updateLobby({ config: { ...cfg, mode: e.target.value } });
      };
      this.root.querySelector('#wl-lobby-word-lang').onchange = (e) => {
        this.wordLanguage = e.target.value === 'ro' ? 'ro' : 'en';
        this.mp.updateLobby({ config: { ...cfg, wordLanguage: this.wordLanguage } });
      };
      const addBotBtn = this.root.querySelector('#wl-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });
      this.root.querySelector('#wl-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s, idx) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return {
            name: s.name,
            isBot: !!s.isBot,
            color: pal.color,
            colorName: pal.name,
            team: idx % 2,
          };
        });
        this.state = createWavelengthState({ players, mode: wlMode, wordLanguage: wlWordLang });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeWavelengthStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#wl-lobby-seats');
    lobby.seats.forEach((s, idx) => {
      const row = document.createElement('div');
      row.className = 'player-row';
      row.style.flexWrap = 'wrap';
      row.innerHTML = `<span style="min-width:110px;font-weight:bold;">${s.name} ${s.isBot ? '[AI]' : ''}</span>`;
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
      return {
        name: p.name.trim() || 'Player',
        isBot: p.isBot,
        color: pal.color,
        colorName: pal.name,
        team: p.team,
      };
    });
    const seedNum = this.seed.trim() ? Number(this.seed.trim()) : null;
    this.isMultiplayer = false;
    this.state = createWavelengthState({
      players,
      mode: this.gameMode,
      wordLanguage: this.wordLanguage,
      seed: Number.isFinite(seedNum) ? seedNum : null,
    });
    this.mode = 'game';
    this.renderGame();
    this.maybeScheduleBot();
  }

  maybeScheduleBot() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (!this.state || (this.isMultiplayer && this.mp.role !== 'host')) return;
    if (this.state.phase === WL_PHASES.REVEAL || this.state.phase === WL_PHASES.GAME_OVER) return;

    const allowed = getWavelengthAllowedActors(this.state);
    const anyHuman = allowed.some((s) => !this.state.players[s]?.isBot);
    if (anyHuman) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepWavelengthBot(this.state)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeWavelengthStateForNetwork(this.state), this.mp.lastSeq);
        }
        this.renderGame();
        this.maybeScheduleBot();
      }
    }, 650);
  }

  async dispatchAction(type, payload) {
    if (!this.state) return;
    const seat = this.getMySeatIndex();
    if (this.isMultiplayer && this.mp.role !== 'host') {
      await this.mp.submitAction(type, payload);
      return;
    }
    const ok = executeWavelengthValidatedAction(this.state, seat, { type, payload });
    if (ok) {
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeWavelengthStateForNetwork(this.state), this.mp.lastSeq);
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
    const allowed = getWavelengthAllowedActors(s);
    const canAct = allowed.includes(mySeat);

    const activeKey = `${s.round}:${s.phase}:${allowed.join(',')}`;
    if (canAct && activeKey !== this.lastActiveKey && !this.muted) playTurnChime();
    this.lastActiveKey = activeKey;

    const curtainNeeded = this.needsHotseatCurtain();
    const isPsychic = mySeat === s.psychicSeat;
    const isRevealed = s.phase === WL_PHASES.REVEAL || s.phase === WL_PHASES.GAME_OVER;
    const showTarget = (isPsychic || isRevealed) && s.targetCenter !== null;

    this.root.innerHTML = `
      <div class="sab-shell">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#f472b6;">WAVELENGTH</strong>
            <span>R${s.round}${s.mode === 'COOP' ? `/${s.maxRounds}` : ''}</span>
            ${s.mode === 'TEAM'
              ? `<span><strong style="color:#38bdf8;">Cyan: ${s.teamScores[0]}</strong> vs <strong style="color:#e879f9;">Magenta: ${s.teamScores[1]}</strong> (Goal: ${s.targetScore})</span>`
              : `<span>Co-op Score: <strong style="color:var(--gold);">${s.coopScore}</strong></span>`}
            ${this.isMultiplayer ? `<span id="wl-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="wl-lang" class="btn btn-sm">${getLang() === 'ro' ? 'RO | en' : 'EN | ro'}</button>
            <button id="wl-gfx" class="btn btn-sm">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="wl-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="wl-hub" class="btn btn-sm">${t('back_hub')}</button>
          </div>
        </header>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">
              <span>${s.lastActionText}</span>
              ${s.clue ? `<div style="margin-top:4px;font-size:16px;color:var(--gold);font-weight:bold;">CLUE: "${s.clue}"</div>` : ''}
            </div>

            <div class="panel wl-dial-wrap" id="wl-dial-host"></div>

            ${this.renderControls(s, mySeat, canAct, isPsychic)}
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">PLAYERS</div>
            <div class="ll-tracker-list">
              ${s.players.map((p) => `
                <div class="ll-tracker-row">
                  <span style="color:${s.mode === 'TEAM' ? (p.team === 0 ? '#38bdf8' : '#e879f9') : p.color};font-weight:bold;">
                    ${p.name} ${p.id === s.psychicSeat ? '★ PSYCHIC' : ''}
                  </span>
                  <span>${s.mode === 'TEAM' ? (p.team === 0 ? 'Cyan' : 'Magenta') : ''}</span>
                </div>
              `).join('')}
            </div>
            <div class="panel-title" style="margin-top:12px;">RECENT LOG</div>
            <div class="party-log">
              ${s.log.slice(-8).reverse().map((l) => `<div>${l}</div>`).join('')}
            </div>
          </aside>
        </div>

        ${curtainNeeded ? `
          <div class="privacy-curtain">
            <div class="panel" style="max-width:360px;text-align:center;">
              <h3 style="color:#f472b6;">Pass Device to Psychic: ${s.players[s.psychicSeat].name}</h3>
              <p style="color:var(--text-dim);margin:10px 0;">Only the Psychic may see the secret target wedge!</p>
              <button id="wl-reveal-curtain" class="btn btn-primary btn-lg">Reveal Psychic Target</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    this.root.querySelector('#wl-lang').onclick = () => toggleLang();
    this.root.querySelector('#wl-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#wl-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#wl-hub').onclick = () => {
      this.destroy();
      if (this.onBackToHub) this.onBackToHub();
    };
    const revealBtn = this.root.querySelector('#wl-reveal-curtain');
    if (revealBtn) {
      revealBtn.onclick = () => {
        this.curtainClearedKey = `${s.round}:${s.psychicSeat}`;
        this.renderGame();
      };
    }

    const dialHost = this.root.querySelector('#wl-dial-host');
    const cvs = renderWavelengthDialCanvas({
      guessNeedle: s.guessNeedle,
      targetCenter: s.targetCenter,
      showTarget,
      leftLabel: s.spectrum?.left || 'LEFT',
      rightLabel: s.spectrum?.right || 'RIGHT',
      glow: this.glow,
      frame: this.frame,
    });
    cvs.className = 'wl-dial-canvas';
    dialHost.appendChild(cvs);

    // Interactive touch/pointer drag on dial during TEAM_GUESS
    if (s.phase === WL_PHASES.TEAM_GUESS && canAct) {
      const updateFromPtr = (clientX, clientY, commit = false) => {
        const pct = dialCoordsToPercent(cvs, clientX, clientY);
        s.guessNeedle = pct;
        const fresh = renderWavelengthDialCanvas({
          guessNeedle: pct,
          targetCenter: s.targetCenter,
          showTarget,
          leftLabel: s.spectrum?.left || 'LEFT',
          rightLabel: s.spectrum?.right || 'RIGHT',
          glow: this.glow,
          frame: this.frame,
        });
        cvs.getContext('2d').drawImage(fresh, 0, 0, cvs.width, cvs.height);
        const valSpan = this.root.querySelector('#wl-needle-readout');
        if (valSpan) valSpan.textContent = String(pct);
        if (commit) this.dispatchAction('MOVE_NEEDLE', { pos: pct });
      };

      cvs.onpointerdown = (e) => {
        this.dragging = true;
        cvs.setPointerCapture?.(e.pointerId);
        updateFromPtr(e.clientX, e.clientY, false);
      };
      cvs.onpointermove = (e) => {
        if (this.dragging) updateFromPtr(e.clientX, e.clientY, false);
      };
      cvs.onpointerup = (e) => {
        if (this.dragging) {
          this.dragging = false;
          updateFromPtr(e.clientX, e.clientY, true);
        }
      };
    }

    this.bindControls(s);
  }

  renderControls(s, mySeat, canAct, isPsychic) {
    if (s.phase === WL_PHASES.REVEAL || s.phase === WL_PHASES.GAME_OVER) {
      const isOver = s.phase === WL_PHASES.GAME_OVER;
      const canNext = !this.isMultiplayer || this.mp.role === 'host';
      return `
        <div class="panel" style="border-color:var(--gold);margin-top:10px;">
          <div class="panel-title">${isOver ? 'MATCH COMPLETE!' : `REVEAL: +${s.roundPoints} PTS ${s.opponentBonus ? '(+1 OPP BONUS)' : ''}`}</div>
          ${s.catchUpBonusTurn ? `<div style="color:var(--accent);font-weight:bold;margin-bottom:6px;">CATCH-UP RULE: Scoring team takes an immediate bonus turn!</div>` : ''}
          ${isOver
            ? `<button id="wl-play-again" class="btn btn-primary">Return to Setup</button>`
            : canNext
              ? `<button id="wl-next-round" class="btn btn-primary">▶ Next Round</button>`
              : `<span style="color:var(--text-dim);">Waiting for Host...</span>`}
        </div>
      `;
    }

    if (s.phase === WL_PHASES.PSYCHIC_CLUE) {
      if (!isPsychic) {
        return `<div class="panel" style="margin-top:10px;color:var(--text-dim);">Waiting for Psychic (${s.players[s.psychicSeat]?.name}) to submit a clue...</div>`;
      }
      return `
        <div class="panel" style="border-color:#f472b6;margin-top:10px;">
          <div class="panel-title">YOU ARE PSYCHIC — TARGET: ${s.targetCenter}/100</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input id="wl-clue-input" type="text" maxlength="48" placeholder="Enter 1–4 word clue..." style="flex:1;min-width:180px;" />
            <button id="wl-submit-clue" class="btn btn-primary">Submit Clue</button>
            ${!s.rerolledThisRound ? `<button id="wl-reroll-btn" class="btn">Reroll Spectrum</button>` : ''}
          </div>
        </div>
      `;
    }

    if (s.phase === WL_PHASES.TEAM_GUESS) {
      if (!canAct) {
        return `<div class="panel" style="margin-top:10px;color:var(--text-dim);">Active team is aiming the Neon Radar Needle...</div>`;
      }
      return `
        <div class="panel" style="border-color:#38bdf8;margin-top:10px;">
          <div class="panel-title">AIM RADAR NEEDLE (DRAG DIAL OR FINE-TUNE): <strong id="wl-needle-readout" style="color:var(--gold);">${s.guessNeedle}</strong></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button class="btn wl-step" data-delta="-5">◀ -5</button>
            <button class="btn wl-step" data-delta="-1">◀ -1</button>
            <button class="btn wl-step" data-delta="1">+1 ▶</button>
            <button class="btn wl-step" data-delta="5">+5 ▶</button>
            <button id="wl-lock-dial" class="btn btn-accent">LOCK IN DIAL</button>
          </div>
        </div>
      `;
    }

    if (s.phase === WL_PHASES.OPPONENT_LEFTRIGHT) {
      if (!canAct) {
        return `<div class="panel" style="margin-top:10px;color:var(--text-dim);">Opposing team is voting LEFT or RIGHT...</div>`;
      }
      return `
        <div class="panel" style="border-color:#e879f9;margin-top:10px;">
          <div class="panel-title">OPPONENT BONUS (+1 PT): IS THE TARGET LEFT OR RIGHT OF ${s.guessNeedle}?</div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button id="wl-vote-left" class="btn btn-primary">◀ LEFT</button>
            <button id="wl-vote-right" class="btn btn-accent">RIGHT ▶</button>
          </div>
        </div>
      `;
    }

    return '';
  }

  bindControls(s) {
    const nextBtn = this.root.querySelector('#wl-next-round');
    if (nextBtn) nextBtn.onclick = () => this.dispatchAction('NEXT_ROUND', {});

    const againBtn = this.root.querySelector('#wl-play-again');
    if (againBtn) {
      againBtn.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }

    const submitClue = this.root.querySelector('#wl-submit-clue');
    if (submitClue) {
      submitClue.onclick = () => {
        const val = this.root.querySelector('#wl-clue-input')?.value?.trim() || '';
        if (val) this.dispatchAction('SUBMIT_CLUE', { clue: val });
      };
    }

    const reroll = this.root.querySelector('#wl-reroll-btn');
    if (reroll) reroll.onclick = () => this.dispatchAction('REROLL_SPECTRUM', {});

    this.root.querySelectorAll('.wl-step').forEach((btn) => {
      btn.onclick = () => {
        const delta = Number(btn.dataset.delta);
        const next = Math.max(0, Math.min(100, s.guessNeedle + delta));
        this.dispatchAction('MOVE_NEEDLE', { pos: next });
      };
    });

    const lockDial = this.root.querySelector('#wl-lock-dial');
    if (lockDial) lockDial.onclick = () => this.dispatchAction('LOCK_DIAL', { pos: s.guessNeedle });

    const voteL = this.root.querySelector('#wl-vote-left');
    if (voteL) voteL.onclick = () => this.dispatchAction('VOTE_LEFTRIGHT', { side: 'LEFT' });

    const voteR = this.root.querySelector('#wl-vote-right');
    if (voteR) voteR.onclick = () => this.dispatchAction('VOTE_LEFTRIGHT', { side: 'RIGHT' });
  }
}
