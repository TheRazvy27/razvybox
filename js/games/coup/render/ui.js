import { isUltraQuality, onGfxQualityChange, toggleGfxQuality } from '../../../core/ascii-atlas.js';
import { playTurnChime } from '../../../core/audio.js';
import {
  createColorSwatchPicker,
  getNextAvailableColorIndex,
  getPreferredColorIndex,
  PLAYER_PALETTE,
  setPreferredColorIndex,
} from '../../../core/palette.js';
import { formatAsciiCountdown, HostReactionTicker, MultiplayerClient } from '../../../net/multiplayer.js';
import { runCoupBots } from '../engine/mp-dispatch.js';
import { executeCoupValidatedAction } from '../engine/mp-dispatch.js';
import {
  COUP_ACTIONS,
  COUP_PHASES,
  COUP_ROLE_META,
  COUP_ROLES,
  createCoupState,
  getCoupAllowedActors,
  getLivingSeats,
  hydrateCoupClientState,
  resolveCoupReactionTimeout,
  sanitizeCoupStateForNetwork,
} from '../engine/rules.js';
import { getCachedCoupCanvas } from './ascii-portraits.js';

export class CoupUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'local';
    this.reactionSeconds = 8;
    this.privacyCurtain = true;
    this.seed = '';
    this.glow = true;
    this.muted = false;
    this.showCheat = false;

    const pref = getPreferredColorIndex();
    const c0 = pref !== null ? pref : 0;
    const c1 = c0 === 1 ? 0 : 1;
    const c2 = c0 === 2 ? 0 : 2;
    this.setupPlayers = [
      { name: 'Player 1', isBot: false, colorIndex: c0 },
      { name: 'Bot 2', isBot: true, colorIndex: c1 },
      { name: 'Bot 3', isBot: true, colorIndex: c2 },
    ];

    this.state = null;
    this.isMultiplayer = false;
    this.pendingAction = null; // actionId needing target selection
    this.exchangeSelected = new Set();
    this.curtainClearedKey = '';
    this.lastActiveKey = '';
    this.botTimer = null;
    this.uiTickTimer = null;

    this.reactionTicker = new HostReactionTicker(async () => {
      if (!this.state) return;
      if (resolveCoupReactionTimeout(this.state, Date.now())) {
        runCoupBots(this.state);
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeCoupStateForNetwork(this.state), this.mp.lastSeq);
        }
        this.renderGame();
        this.maybeScheduleBot();
      }
    });

    this._unsubGfx = onGfxQualityChange(() => {
      if (this.state && this.mode === 'game') {
        const btn = this.root.querySelector('#coup-gfx');
        if (btn) btn.textContent = isUltraQuality() ? '2×' : '1×';
        this.renderGame();
      }
    });

    this.mp = opts.mpClient || new MultiplayerClient({});
    this.mp.callbacks = {
      onLobbyUpdate: (lobby) => {
        if (this.mode === 'lobby') this.renderLobby(lobby);
      },
      onConnectionChange: (ok) => {
        const pill = this.root.querySelector('#coup-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeCoupValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          this.mp.saveHostState('coup', this.state);
          this.renderGame();
          await this.mp.pushState(sanitizeCoupStateForNetwork(this.state), item.seq);
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        if (this.mp.role === 'host' && this.state?.deck) return;
        this.state = hydrateCoupClientState(data.publicState, data.privateState, this.mp.seatIndex);
        this.pendingAction = null;
        this.exchangeSelected.clear();
        this.renderGame();
      },
    };

    if (opts.prejoinedLobby) {
      this.isMultiplayer = true;
      this.mp.startPolling();
      if (this.mp.role === 'host' && opts.prejoinedLobby.status === 'PLAYING') {
        const savedHost = this.mp.loadHostState('coup');
        if (savedHost?.state) {
          if (typeof savedHost.version === 'number') this.mp.version = savedHost.version;
          if (typeof savedHost.lastSeq === 'number') this.mp.lastSeq = savedHost.lastSeq;
          this.state = savedHost.state;
          this.mode = 'game';
          this.startReactionMonitoring();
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
    if (this.uiTickTimer) clearInterval(this.uiTickTimer);
    this.reactionTicker.stop();
    if (this._unsubGfx) this._unsubGfx();
    this.mp.stopPolling();
    this.root.innerHTML = '';
  }

  getMySeatIndex() {
    if (this.isMultiplayer) return this.mp.seatIndex;
    if (!this.state) return 0;
    const allowed = getCoupAllowedActors(this.state);
    const allowedHuman = allowed.find((id) => !this.state.players[id]?.isBot);
    if (allowedHuman !== undefined) return allowedHuman;
    const firstHuman = this.state.players.find((p) => !p.isBot && !p.eliminated);
    return firstHuman ? firstHuman.id : 0;
  }

  needsHotseatCurtain() {
    if (this.isMultiplayer || !this.privacyCurtain || !this.state) return false;
    if (this.state.phase === COUP_PHASES.GAME_OVER) return false;
    const humans = this.state.players.filter((p) => !p.isBot && !p.eliminated);
    if (humans.length <= 1) return false;
    const allowed = getCoupAllowedActors(this.state);
    const activeHuman = allowed.find((id) => !this.state.players[id]?.isBot);
    if (activeHuman === undefined) return false;
    const key = `${this.state.turn}:${this.state.phase}:${activeHuman}`;
    return this.curtainClearedKey !== key;
  }

  renderSetup() {
    this.mode = 'local';
    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="coup-back-hub" class="btn btn-sm">← Back to Gamebox Hub</button>
            <span style="color:#a855f7;font-weight:bold;">COUP ASCII</span>
          </div>
          <header class="setup-header">
            <pre class="ascii-logo" style="color:#a855f7;">
  ____  ___  _   _ ____  
 / ___|/ _ \\| | | |  _ \\ 
| |   | | | | | | | |_) |
| |___| |_| | |_| |  __/ 
 \\____|\\___/ \\___/|_|    
            </pre>
            <p class="subtitle">44×28 CYBER-DYSTOPIAN INFLUENCE · TIMED REACTIONS · 2–6 PLAYERS</p>
          </header>

          <div class="mode-switcher">
            <button id="coup-mode-local" class="btn btn-mode active">Local Game</button>
            <button id="coup-mode-host" class="btn btn-mode">Host Multiplayer Room</button>
          </div>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">PLAYERS (${this.setupPlayers.length}/6)</div>
              <div id="coup-players-list" class="players-list"></div>
              <button id="coup-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= 6 ? 'disabled' : ''}>+ Add Player</button>
            </div>
            <div class="panel">
              <div class="panel-title">REACTION TIMER & OPTIONS</div>
              <div class="option-row" style="margin-bottom:10px;">
                <label>Reaction Window:</label>
                <select id="coup-timer-select">
                  <option value="5" ${this.reactionSeconds === 5 ? 'selected' : ''}>5s Fast</option>
                  <option value="8" ${this.reactionSeconds === 8 ? 'selected' : ''}>8s Standard (Default)</option>
                  <option value="12" ${this.reactionSeconds === 12 ? 'selected' : ''}>12s Relaxed</option>
                  <option value="0" ${this.reactionSeconds === 0 ? 'selected' : ''}>No Timer (Manual Pass)</option>
                </select>
              </div>
              <label class="expansion-item" style="margin-bottom:10px;cursor:pointer;">
                <input type="checkbox" id="coup-curtain-toggle" ${this.privacyCurtain ? 'checked' : ''} />
                <span><strong>Hotseat Privacy Curtain</strong><br><small style="color:var(--text-dim);">Hides hidden Influence between human turns</small></span>
              </label>
              <div class="option-row">
                <label>Seed (opt):</label>
                <input id="coup-seed" type="text" value="${this.seed}" placeholder="Random" />
              </div>
              <div id="coup-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="coup-start-btn" class="btn btn-primary btn-lg">▶ DEAL COUP MATCH</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#coup-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#coup-mode-host').onclick = () => this.createHostLobby();
    this.root.querySelector('#coup-timer-select').onchange = (e) => {
      this.reactionSeconds = Number(e.target.value);
    };
    this.root.querySelector('#coup-curtain-toggle').onchange = (e) => {
      this.privacyCurtain = e.target.checked;
    };
    this.root.querySelector('#coup-seed').oninput = (e) => {
      this.seed = e.target.value;
    };
    this.root.querySelector('#coup-add-player').onclick = () => {
      if (this.setupPlayers.length >= 6) return;
      const used = this.setupPlayers.map((p) => p.colorIndex);
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: getNextAvailableColorIndex(used),
      });
      this.renderSetup();
    };

    const listEl = this.root.querySelector('#coup-players-list');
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

      row.append(nameIn, sel, rmBtn, swatch);
      listEl.appendChild(row);
    });

    this.root.querySelector('#coup-start-btn').onclick = () => this.startLocalGame();
  }

  async createHostLobby() {
    try {
      await this.mp.fetchServerInfo();
      const hostName = this.setupPlayers[0]?.name || 'Host';
      const data = await this.mp.createRoom(hostName, 'coup');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#coup-setup-err');
      if (el) el.textContent = err.message;
    }
  }

  renderLobby(lobby) {
    this.mode = 'lobby';
    const isHost = this.mp.role === 'host';
    const inviteUrl = this.mp.getInviteUrl(false);
    const cfg = lobby.config || {};
    const reactionSec = cfg.reactionSeconds ?? 8;

    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="coup-leave-lobby" class="btn btn-sm">← Leave Room</button>
            <span style="color:#a855f7;font-weight:bold;">COUP LOBBY · ${lobby.roomCode}</span>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="coup-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="coup-copy-invite" class="btn btn-sm btn-primary">Copy Invite Link</button>
            </div>
          </div>
          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">SEATS (${lobby.seats.length}/6)</div>
              <div id="coup-lobby-seats" class="players-list"></div>
              ${isHost && lobby.seats.length < 6 ? '<button id="coup-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
            </div>
            <div class="panel">
              <div class="panel-title">REACTION TIMER</div>
              <select id="coup-lobby-timer" ${!isHost ? 'disabled' : ''}>
                <option value="5" ${reactionSec === 5 ? 'selected' : ''}>5s Fast</option>
                <option value="8" ${reactionSec === 8 ? 'selected' : ''}>8s Standard</option>
                <option value="12" ${reactionSec === 12 ? 'selected' : ''}>12s Relaxed</option>
                <option value="0" ${reactionSec === 0 ? 'selected' : ''}>No Timer (Manual Pass)</option>
              </select>
            </div>
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="coup-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < 2 ? 'disabled' : ''}>▶ START MATCH</button>`
              : `<div class="subtitle">Waiting for Host to start the match...</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#coup-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#coup-copy-invite').onclick = () => {
      navigator.clipboard?.writeText(inviteUrl);
    };
    if (isHost) {
      this.root.querySelector('#coup-lobby-timer').onchange = (e) => {
        this.mp.updateLobby({ config: { ...cfg, reactionSeconds: Number(e.target.value) } });
      };
      const addBotBtn = this.root.querySelector('#coup-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });
      this.root.querySelector('#coup-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return { name: s.name, isBot: !!s.isBot, color: pal.color, colorName: pal.name };
        });
        this.state = createCoupState({ players, reactionSeconds: reactionSec });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeCoupStateForNetwork(this.state));
        this.mp.saveHostState('coup', this.state);
        this.startReactionMonitoring();
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#coup-lobby-seats');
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
      };
    });
    const seedNum = this.seed.trim() ? Number(this.seed.trim()) : null;
    this.isMultiplayer = false;
    this.state = createCoupState({
      players,
      reactionSeconds: this.reactionSeconds,
      seed: Number.isFinite(seedNum) ? seedNum : null,
    });
    this.mode = 'game';
    this.startReactionMonitoring();
    this.renderGame();
    this.maybeScheduleBot();
  }

  startReactionMonitoring() {
    if (!this.isMultiplayer || this.mp.role === 'host') {
      this.reactionTicker.start(() => this.state);
    }
    if (this.uiTickTimer) clearInterval(this.uiTickTimer);
    this.uiTickTimer = setInterval(() => {
      if (!this.state || !this.state.reactionDeadlineMs) return;
      const bar = this.root.querySelector('#coup-countdown-bar');
      if (bar) {
        bar.textContent = formatAsciiCountdown(this.state.reactionDeadlineMs, this.state.reactionSeconds * 1000);
      }
    }, 250);
  }

  maybeScheduleBot() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (!this.state || (this.isMultiplayer && this.mp.role !== 'host')) return;
    if (this.state.phase === COUP_PHASES.GAME_OVER) return;

    const allowed = getCoupAllowedActors(this.state);
    const botSeat = allowed.find((id) => this.state.players[id]?.isBot);
    if (botSeat === undefined) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (executeCoupValidatedAction(this.state, botSeat, { type: '__BOT__' }) === false) {
        // Run bot directly and cascade
        runCoupBots(this.state);
      }
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeCoupStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.renderGame();
      this.maybeScheduleBot();
    }, 520);
  }

  async dispatchAction(type, payload) {
    if (!this.state) return;
    const seat = this.getMySeatIndex();
    if (this.isMultiplayer && this.mp.role !== 'host') {
      await this.mp.submitAction(type, payload);
      return;
    }
    const ok = executeCoupValidatedAction(this.state, seat, { type, payload });
    if (ok) {
      this.pendingAction = null;
      this.exchangeSelected.clear();
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeCoupStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.renderGame();
      this.maybeScheduleBot();
    }
  }

  renderGame() {
    if (!this.state) return;
    const s = this.state;
    const mySeat = this.getMySeatIndex();
    const allowed = getCoupAllowedActors(s);
    const canAct = allowed.includes(mySeat);
    const activeKey = `${s.turn}:${s.phase}:${allowed.join(',')}`;
    if (canAct && activeKey !== this.lastActiveKey && !this.muted) {
      playTurnChime();
    }
    this.lastActiveKey = activeKey;

    const curtainNeeded = this.needsHotseatCurtain();
    const myPlayer = s.players[mySeat] || s.players[0];

    this.root.innerHTML = `
      <div class="sab-shell">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#a855f7;">COUP</strong>
            <span>Turn ${s.turn} · ${s.phase.replace(/_/g, ' ')}</span>
            <span>Court Deck: <strong style="color:var(--accent);">${s.courtDeck.length}</strong></span>
            ${this.isMultiplayer ? `<span id="coup-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="coup-cheat-btn" class="btn btn-sm ${this.showCheat ? 'active' : ''}">Cheat Sheet</button>
            <button id="coup-gfx" class="btn btn-sm">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="coup-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="coup-hub" class="btn btn-sm">Hub</button>
          </div>
        </header>

        ${this.showCheat ? `
          <div class="panel" style="margin:8px 12px;border-color:#a855f7;">
            <div class="panel-title">ACTION & COUNTERACTION CHEAT SHEET</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:6px;font-size:12px;">
              ${COUP_ROLES.map((r) => `
                <div><strong style="color:${COUP_ROLE_META[r].color};">${COUP_ROLE_META[r].name}:</strong> ${COUP_ROLE_META[r].action} · ${COUP_ROLE_META[r].block}</div>
              `).join('')}
              <div><strong style="color:var(--gold);">General:</strong> Income (+1c), Foreign Aid (+2c, blk Duke), Coup (7c, mandatory at 10+c)</div>
            </div>
          </div>
        ` : ''}

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">
              <span>${s.lastActionText}</span>
            </div>

            ${this.renderReactionBanner(s, mySeat, canAct)}
            ${this.renderChoiceModal(s, mySeat, myPlayer, canAct)}

            <div id="coup-seats-grid" class="coup-seats-grid"></div>

            ${this.renderTurnActions(s, mySeat, myPlayer, canAct)}
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">COURT TREASURY</div>
            <div class="ll-tracker-list">
              ${s.players.map((p) => `
                <div class="ll-tracker-row ${p.eliminated ? 'empty' : ''}">
                  <span style="color:${p.color};font-weight:bold;">${p.name}</span>
                  <span><strong style="color:var(--gold);">${p.coins}c</strong> · ${p.influence.filter((i) => !i.revealed).length} Inf</span>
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
              <h3 style="color:${myPlayer.color};">Pass Device to ${myPlayer.name}</h3>
              <p style="color:var(--text-dim);margin:10px 0;">Keep your hidden Influence cards secret.</p>
              <button id="coup-reveal-curtain" class="btn btn-primary btn-lg">Reveal ${myPlayer.name}'s View</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    this.root.querySelector('#coup-cheat-btn').onclick = () => {
      this.showCheat = !this.showCheat;
      this.renderGame();
    };
    this.root.querySelector('#coup-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#coup-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#coup-hub').onclick = () => {
      this.destroy();
      if (this.onBackToHub) this.onBackToHub();
    };
    const revealBtn = this.root.querySelector('#coup-reveal-curtain');
    if (revealBtn) {
      revealBtn.onclick = () => {
        this.curtainClearedKey = `${s.turn}:${s.phase}:${mySeat}`;
        this.renderGame();
      };
    }

    // Render all player Influence boards
    const seatsEl = this.root.querySelector('#coup-seats-grid');
    s.players.forEach((p) => {
      const box = document.createElement('div');
      const isCur = p.id === s.currentPlayerIndex && s.phase !== COUP_PHASES.GAME_OVER;
      box.className = `coup-seat-card ${isCur ? 'active' : ''} ${p.eliminated ? 'eliminated' : ''}`;
      box.style.borderColor = isCur ? p.color : 'var(--border)';

      const hdr = document.createElement('div');
      hdr.className = 'skl-mat-hdr';
      hdr.innerHTML = `<span style="color:${p.color};font-weight:bold;">${p.name} ${p.id === mySeat ? '(YOU)' : ''}</span><span style="color:var(--gold);font-weight:bold;">${p.coins} Coins</span>`;
      box.appendChild(hdr);

      const cardsRow = document.createElement('div');
      cardsRow.className = 'coup-cards-row';
      p.influence.forEach((inf) => {
        const isHiddenToMe = !inf.revealed && p.id !== mySeat;
        const src = getCachedCoupCanvas(inf.role || 'DUKE', {
          hidden: isHiddenToMe || inf.hidden,
          revealed: inf.revealed,
          glow: this.glow,
        });
        const cvs = document.createElement('canvas');
        cvs.width = src.width;
        cvs.height = src.height;
        cvs.className = 'coup-portrait-canvas';
        cvs.getContext('2d').drawImage(src, 0, 0);
        cardsRow.appendChild(cvs);
      });
      box.appendChild(cardsRow);
      seatsEl.appendChild(box);
    });

    this.bindCoupActions(s, mySeat);
  }

  renderReactionBanner(s, mySeat, canAct) {
    if (
      s.phase !== COUP_PHASES.CHALLENGE_ACTION &&
      s.phase !== COUP_PHASES.BLOCK_ACTION &&
      s.phase !== COUP_PHASES.CHALLENGE_BLOCK
    ) {
      return '';
    }
    const p = s.pending;
    if (!p) return '';
    const countdown = s.reactionDeadlineMs
      ? formatAsciiCountdown(s.reactionDeadlineMs, s.reactionSeconds * 1000)
      : '[MANUAL PASS]';

    let headline = '';
    if (s.phase === COUP_PHASES.CHALLENGE_ACTION) {
      const targetStr = p.targetSeat !== null ? ` → ${s.players[p.targetSeat].name}` : '';
      headline = `${s.players[p.actorSeat].name} claims ${p.claimedRole} → ${p.actionType}${targetStr}`;
    } else if (s.phase === COUP_PHASES.BLOCK_ACTION) {
      headline = `Block Window for ${s.players[p.actorSeat].name}'s ${p.actionType}`;
    } else {
      headline = `${s.players[p.blockerSeat].name} blocks as ${p.blockerRole}! Challenge block?`;
    }

    const def = COUP_ACTIONS[p.actionType];

    return `
      <div class="panel coup-reaction-banner" style="border-color:var(--gold);margin-bottom:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <strong style="color:var(--gold);">${headline}</strong>
          <span id="coup-countdown-bar" style="font-family:monospace;color:var(--accent);">${countdown}</span>
        </div>
        ${canAct ? `
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
            ${s.phase === COUP_PHASES.CHALLENGE_ACTION || s.phase === COUP_PHASES.CHALLENGE_BLOCK
              ? `<button id="coup-react-challenge" class="btn btn-danger">[!] CHALLENGE</button>`
              : def.blockRoles.map((r) => `<button class="btn btn-accent coup-react-block" data-role="${r}">[🛡] BLOCK as ${r}</button>`).join('')}
            <button id="coup-react-allow" class="btn btn-primary">[✓] ALLOW</button>
          </div>
        ` : `<div style="margin-top:6px;color:var(--text-dim);">Waiting for reaction...</div>`}
      </div>
    `;
  }

  renderChoiceModal(s, mySeat, myPlayer, canAct) {
    if (s.phase === COUP_PHASES.GAME_OVER) {
      const winNames = s.winners.map((id) => s.players[id]?.name).join(' & ');
      return `
        <div class="panel" style="border-color:var(--gold);margin-bottom:10px;">
          <div class="panel-title">GAME OVER — ${winNames} WINS THE COURT!</div>
          <button id="coup-play-again" class="btn btn-primary">Return to Setup</button>
        </div>
      `;
    }

    if (s.phase === COUP_PHASES.CHOOSE_LOSS && canAct) {
      return `
        <div class="panel" style="border-color:#ef4444;margin-bottom:10px;">
          <div class="panel-title">CHOOSE 1 INFLUENCE TO LOSE (${s.lossPrompt.reason})</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${myPlayer.influence.map((c, idx) =>
              c.revealed ? '' : `<button class="btn btn-danger coup-lose-btn" data-idx="${idx}">Lose ${c.role}</button>`
            ).join('')}
          </div>
        </div>
      `;
    }

    if (s.phase === COUP_PHASES.EXCHANGE_CHOOSE && canAct && s.exchangePool) {
      return `
        <div class="panel" style="border-color:#4ade80;margin-bottom:10px;">
          <div class="panel-title">AMBASSADOR EXCHANGE: PICK ${s.exchangePool.keepCount} CARD(S) TO KEEP</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${s.exchangePool.cards.map((role, idx) => `
              <button class="btn ${this.exchangeSelected.has(idx) ? 'btn-primary' : ''} coup-exch-pick" data-idx="${idx}">
                ${role}
              </button>
            `).join('')}
            <button id="coup-exch-confirm" class="btn btn-accent" ${this.exchangeSelected.size !== s.exchangePool.keepCount ? 'disabled' : ''}>Confirm Keep</button>
          </div>
        </div>
      `;
    }
    return '';
  }

  renderTurnActions(s, mySeat, myPlayer, canAct) {
    if (s.phase !== COUP_PHASES.CHOOSE_ACTION || !canAct) return '';
    const mustCoup = myPlayer.coins >= 10;
    const opps = getLivingSeats(s).filter((id) => id !== mySeat);

    if (this.pendingAction) {
      const def = COUP_ACTIONS[this.pendingAction];
      return `
        <div class="panel" style="border-color:var(--accent);margin-top:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>Select Target for ${def.label}</strong>
            <button id="coup-cancel-target" class="btn btn-sm">Cancel</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
            ${opps.map((tid) => `
              <button class="btn btn-primary coup-target-btn" data-seat="${tid}">
                ${s.players[tid].name} (${s.players[tid].coins}c)
              </button>
            `).join('')}
          </div>
        </div>
      `;
    }

    return `
      <div class="panel" style="margin-top:10px;">
        <div class="panel-title">${mustCoup ? 'MANDATORY COUP (10+ COINS)' : `${myPlayer.name}'s TURN — CHOOSE ACTION`}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${Object.values(COUP_ACTIONS).map((act) => {
            const disabled = (mustCoup && act.id !== 'COUP') || myPlayer.coins < act.cost;
            return `<button class="btn ${act.id === 'COUP' ? 'btn-danger' : 'btn-primary'} coup-act-btn" data-act="${act.id}" ${disabled ? 'disabled' : ''}>${act.label}</button>`;
          }).join('')}
        </div>
      </div>
    `;
  }

  bindCoupActions(s, mySeat) {
    const again = this.root.querySelector('#coup-play-again');
    if (again) {
      again.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }

    const challengeBtn = this.root.querySelector('#coup-react-challenge');
    if (challengeBtn) challengeBtn.onclick = () => this.dispatchAction('REACT', { decision: 'CHALLENGE' });

    const allowBtn = this.root.querySelector('#coup-react-allow');
    if (allowBtn) allowBtn.onclick = () => this.dispatchAction('REACT', { decision: 'ALLOW' });

    this.root.querySelectorAll('.coup-react-block').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('REACT', { decision: 'BLOCK', role: btn.dataset.role });
    });

    this.root.querySelectorAll('.coup-lose-btn').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('CHOOSE_LOSS', { influenceIdx: Number(btn.dataset.idx) });
    });

    this.root.querySelectorAll('.coup-exch-pick').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.dataset.idx);
        if (this.exchangeSelected.has(idx)) this.exchangeSelected.delete(idx);
        else if (this.exchangeSelected.size < (s.exchangePool?.keepCount || 0)) this.exchangeSelected.add(idx);
        this.renderGame();
      };
    });
    const exchConfirm = this.root.querySelector('#coup-exch-confirm');
    if (exchConfirm) {
      exchConfirm.onclick = () => {
        this.dispatchAction('EXCHANGE_CHOOSE', { keepIndices: [...this.exchangeSelected] });
      };
    }

    this.root.querySelectorAll('.coup-act-btn').forEach((btn) => {
      btn.onclick = () => {
        const actId = btn.dataset.act;
        const def = COUP_ACTIONS[actId];
        if (def.needsTarget) {
          this.pendingAction = actId;
          this.renderGame();
        } else {
          this.dispatchAction('DECLARE_ACTION', { actionType: actId, targetSeat: null });
        }
      };
    });

    const cancelTarget = this.root.querySelector('#coup-cancel-target');
    if (cancelTarget) {
      cancelTarget.onclick = () => {
        this.pendingAction = null;
        this.renderGame();
      };
    }

    this.root.querySelectorAll('.coup-target-btn').forEach((btn) => {
      btn.onclick = () => {
        const targetSeat = Number(btn.dataset.seat);
        this.dispatchAction('DECLARE_ACTION', { actionType: this.pendingAction, targetSeat });
      };
    });
    void mySeat;
  }
}
