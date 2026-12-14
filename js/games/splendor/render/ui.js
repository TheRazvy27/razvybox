import { isUltraQuality, onGfxQualityChange, toggleGfxQuality } from '../../../core/ascii-atlas.js';
import { playTurnChime } from '../../../core/audio.js';
import {
  createColorSwatchPicker,
  getNextAvailableColorIndex,
  getPreferredColorIndex,
  PLAYER_PALETTE,
  setPreferredColorIndex,
} from '../../../core/palette.js';
import { MultiplayerClient } from '../../../net/multiplayer.js';
import { SPL_GEM_META, SPL_GEMS } from '../data/cards.js';
import { stepSplendorBot } from '../engine/bot.js';
import { executeSplendorValidatedAction, getSplendorActiveSeatIndex } from '../engine/mp-dispatch.js';
import {
  createSplendorState,
  getCardPayment,
  getTotalTokens,
  hydrateSplendorClientState,
  sanitizeSplendorStateForNetwork,
  SPL_PHASES,
} from '../engine/rules.js';
import { getCachedSplendorCardCanvas } from './ascii-gems.js';

export class SplendorUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'local';
    this.seed = '';
    this.glow = true;
    this.muted = false;

    const pref = getPreferredColorIndex();
    const c0 = pref !== null ? pref : 2;
    const c1 = c0 === 1 ? 0 : 1;
    this.setupPlayers = [
      { name: 'Player 1', isBot: false, colorIndex: c0 },
      { name: 'Bot 2', isBot: true, colorIndex: c1 },
    ];

    this.state = null;
    this.isMultiplayer = false;
    this.selectedGems = []; // up to 3 colors, or 2 identical
    this.inspectedCard = null; // { source, tier, index, card }
    this.lastActiveSeat = -1;
    this.botTimer = null;

    this._unsubGfx = onGfxQualityChange(() => {
      if (this.state && this.mode === 'game') {
        const btn = this.root.querySelector('#spl-gfx');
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
        const pill = this.root.querySelector('#spl-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeSplendorValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          await this.mp.pushState(sanitizeSplendorStateForNetwork(this.state), item.seq);
          this.renderGame();
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        this.state = hydrateSplendorClientState(data.publicState);
        this.selectedGems = [];
        this.inspectedCard = null;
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
    this.mp.stopPolling();
    this.root.innerHTML = '';
  }

  getMySeatIndex() {
    if (this.isMultiplayer) return this.mp.seatIndex;
    if (!this.state) return 0;
    const cur = this.state.players[this.state.currentPlayerIndex];
    if (cur && !cur.isBot) return cur.id;
    const firstHuman = this.state.players.find((p) => !p.isBot);
    return firstHuman ? firstHuman.id : 0;
  }

  renderSetup() {
    this.mode = 'local';
    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="spl-back-hub" class="btn btn-sm">← Back to Gamebox Hub</button>
            <span style="color:#4ade80;font-weight:bold;">SPLENDOR ASCII</span>
          </div>
          <header class="setup-header">
            <pre class="ascii-logo" style="color:#4ade80;">
 ____  ____  _     _____ _   _ ____   ___  ____  
/ ___||  _ \\| |   | ____| \\ | |  _ \\ / _ \\|  _ \\ 
\\___ \\| |_) | |   |  _| |  \\| | | | | | | | |_) |
 ___) |  __/| |___| |___| |\\  | |_| | |_| |  _ < 
|____/|_|   |_____|_____|_| \\_|____/ \\___/|_| \\_\\
            </pre>
            <p class="subtitle">90 DEVELOPMENT CARDS · 10 NOBLES · GEM ENGINE · 2–4 PLAYERS</p>
          </header>

          <div class="mode-switcher">
            <button id="spl-mode-local" class="btn btn-mode active">Local Game</button>
            <button id="spl-mode-host" class="btn btn-mode">Host Multiplayer Room</button>
          </div>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">PLAYERS (${this.setupPlayers.length}/4)</div>
              <div id="spl-players-list" class="players-list"></div>
              <button id="spl-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= 4 ? 'disabled' : ''}>+ Add Player</button>
            </div>
            <div class="panel">
              <div class="panel-title">OPTIONS</div>
              <div class="option-row">
                <label>Seed (opt):</label>
                <input id="spl-seed" type="text" value="${this.seed}" placeholder="Random" />
              </div>
              <p style="color:var(--text-dim);font-size:12px;margin-top:10px;">
                First to 15 Prestige Points triggers the final round so every player gets equal turns.
              </p>
              <div id="spl-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="spl-start-btn" class="btn btn-primary btn-lg">▶ OPEN GEM MARKET</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#spl-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#spl-mode-host').onclick = () => this.createHostLobby();
    this.root.querySelector('#spl-seed').oninput = (e) => { this.seed = e.target.value; };
    this.root.querySelector('#spl-add-player').onclick = () => {
      if (this.setupPlayers.length >= 4) return;
      const used = this.setupPlayers.map((p) => p.colorIndex);
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: getNextAvailableColorIndex(used),
      });
      this.renderSetup();
    };

    const listEl = this.root.querySelector('#spl-players-list');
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

    this.root.querySelector('#spl-start-btn').onclick = () => this.startLocalGame();
  }

  async createHostLobby() {
    try {
      await this.mp.fetchServerInfo();
      const hostName = this.setupPlayers[0]?.name || 'Host';
      const data = await this.mp.createRoom(hostName, 'splendor');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#spl-setup-err');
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
            <button id="spl-leave-lobby" class="btn btn-sm">← Leave Room</button>
            <span style="color:#4ade80;font-weight:bold;">SPLENDOR LOBBY · ${lobby.roomCode}</span>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="spl-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="spl-copy-invite" class="btn btn-sm btn-primary">Copy Invite Link</button>
            </div>
          </div>
          <div class="panel">
            <div class="panel-title">SEATS (${lobby.seats.length}/4)</div>
            <div id="spl-lobby-seats" class="players-list"></div>
            ${isHost && lobby.seats.length < 4 ? '<button id="spl-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="spl-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < 2 ? 'disabled' : ''}>▶ OPEN GEM MARKET</button>`
              : `<div class="subtitle">Waiting for Host to open market...</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#spl-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#spl-copy-invite').onclick = () => {
      navigator.clipboard?.writeText(inviteUrl);
    };
    if (isHost) {
      const addBotBtn = this.root.querySelector('#spl-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });
      this.root.querySelector('#spl-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return { name: s.name, isBot: !!s.isBot, color: pal.color, colorName: pal.name };
        });
        this.state = createSplendorState({ players });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeSplendorStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#spl-lobby-seats');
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
    this.state = createSplendorState({
      players,
      seed: Number.isFinite(seedNum) ? seedNum : null,
    });
    this.mode = 'game';
    this.renderGame();
    this.maybeScheduleBot();
  }

  maybeScheduleBot() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (!this.state || (this.isMultiplayer && this.mp.role !== 'host')) return;
    if (this.state.phase === SPL_PHASES.GAME_OVER) return;

    const active = this.state.players[this.state.currentPlayerIndex];
    if (!active || !active.isBot) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepSplendorBot(this.state)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeSplendorStateForNetwork(this.state), this.mp.lastSeq);
        }
        this.renderGame();
        this.maybeScheduleBot();
      }
    }, 520);
  }

  async dispatchAction(type, payload) {
    if (!this.state) return;
    const seat = this.getMySeatIndex();
    if (this.isMultiplayer && this.mp.role !== 'host') {
      await this.mp.submitAction(type, payload);
      return;
    }
    const ok = executeSplendorValidatedAction(this.state, seat, { type, payload });
    if (ok) {
      this.selectedGems = [];
      this.inspectedCard = null;
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeSplendorStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.renderGame();
      this.maybeScheduleBot();
    }
  }

  renderGame() {
    if (!this.state) return;
    const s = this.state;
    const mySeat = this.getMySeatIndex();
    const isMyTurn = s.phase !== SPL_PHASES.GAME_OVER && getSplendorActiveSeatIndex(s) === mySeat;
    if (isMyTurn && this.lastActiveSeat !== mySeat && !this.muted) playTurnChime();
    this.lastActiveSeat = s.currentPlayerIndex;

    const myPlayer = s.players[mySeat] || s.players[0];

    this.root.innerHTML = `
      <div class="sab-shell">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#4ade80;">SPLENDOR</strong>
            <span>R${s.round} ${s.finalRound ? '· FINAL ROUND!' : ''}</span>
            <span>Your Tokens: <strong>${getTotalTokens(myPlayer)}/10</strong></span>
            ${this.isMultiplayer ? `<span id="spl-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="spl-gfx" class="btn btn-sm">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="spl-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="spl-hub" class="btn btn-sm">Hub</button>
          </div>
        </header>

        <div class="sab-players-strip">
          ${s.players.map((p) => {
            const isCur = s.phase !== SPL_PHASES.GAME_OVER && p.id === s.currentPlayerIndex;
            const bonusSummary = SPL_GEMS.map((g) => `${SPL_GEM_META[g].short}:${p.bonuses[g]}(+${p.tokens[g]})`).join(' ');
            return `
              <div class="sab-player-chip ${isCur ? 'active' : ''}" style="border-color:${isCur ? p.color : 'var(--border)'};">
                <span class="dot" style="background:${p.color};"></span>
                <span class="name">${p.name}</span>
                <span style="color:var(--gold);font-weight:bold;">${p.points} VP</span>
                <span style="color:var(--text-dim);font-size:11px;">${bonusSummary} G:${p.tokens.GOLD}</span>
              </div>
            `;
          }).join('')}
        </div>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">
              <span>${s.lastActionText}</span>
            </div>

            ${this.renderModals(s, myPlayer, isMyTurn)}

            <div class="panel" style="margin-bottom:10px;">
              <div class="panel-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;">
                <span>GEM BANK (CLICK TO DRAFT)</span>
                ${this.selectedGems.length > 0 ? `<button id="spl-take-gems" class="btn btn-sm btn-primary">Take ${this.selectedGems.join(' + ')}</button>` : ''}
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">
                ${SPL_GEMS.map((g) => {
                  const cnt = s.bank[g];
                  const selCount = this.selectedGems.filter((x) => x === g).length;
                  return `<button class="btn spl-gem-btn ${selCount > 0 ? 'active' : ''}" data-gem="${g}" style="color:${SPL_GEM_META[g].hex};" ${!isMyTurn || s.phase !== SPL_PHASES.TURN || cnt === 0 ? 'disabled' : ''}>◆ ${SPL_GEM_META[g].name}: ${cnt} ${selCount > 0 ? `(×${selCount})` : ''}</button>`;
                }).join('')}
                <span class="hub-pill" style="color:#facc15;">★ Gold Wild: ${s.bank.GOLD}</span>
              </div>
            </div>

            <div class="panel" style="margin-bottom:10px;">
              <div class="panel-title">NOBLES (+3 VP EACH)</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${s.nobles.map((n) => `
                  <div class="hub-pill" style="border-color:var(--gold);">
                    <strong>${n.name}:</strong> ${Object.entries(n.req).map(([g, v]) => `${v}${SPL_GEM_META[g].short}`).join(' ')}
                  </div>
                `).join('')}
              </div>
            </div>

            <div id="spl-tiers-wrap" class="spl-tiers-wrap"></div>

            ${myPlayer.reserved.length > 0 ? `
              <div class="panel" style="margin-top:10px;">
                <div class="panel-title">YOUR RESERVED CARDS (${myPlayer.reserved.length}/3)</div>
                <div id="spl-reserved-row" class="han-hand-row"></div>
              </div>
            ` : ''}
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">PRESTIGE (15 VP TRIGGERS END)</div>
            <div class="ll-tracker-list">
              ${s.players.map((p) => `
                <div class="ll-tracker-row">
                  <span style="color:${p.color};font-weight:bold;">${p.name}</span>
                  <span><strong style="color:var(--gold);">${p.points}</strong> VP (${p.purchasedCount} cards)</span>
                </div>
              `).join('')}
            </div>
            <div class="panel-title" style="margin-top:12px;">RECENT LOG</div>
            <div class="party-log">
              ${s.log.slice(-8).reverse().map((l) => `<div>${l}</div>`).join('')}
            </div>
          </aside>
        </div>
      </div>
    `;

    this.root.querySelector('#spl-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#spl-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#spl-hub').onclick = () => {
      this.destroy();
      if (this.onBackToHub) this.onBackToHub();
    };

    // Render Tiers 3, 2, 1
    const tiersEl = this.root.querySelector('#spl-tiers-wrap');
    for (const tier of [3, 2, 1]) {
      const row = document.createElement('div');
      row.className = 'spl-tier-row';

      const deckBtn = document.createElement('button');
      deckBtn.className = 'btn spl-deck-btn';
      deckBtn.innerHTML = `<strong>TIER ${tier}</strong><br><small>${s.decks[tier].length} left</small>`;
      deckBtn.disabled = !isMyTurn || s.phase !== SPL_PHASES.TURN || myPlayer.reserved.length >= 3 || s.decks[tier].length === 0;
      deckBtn.onclick = () => this.dispatchAction('RESERVE', { source: 'DECK', tier, index: 0 });
      row.appendChild(deckBtn);

      s.table[tier].forEach((card, idx) => {
        const pay = getCardPayment(myPlayer, card);
        const src = getCachedSplendorCardCanvas(card, {
          affordable: pay.affordable,
          goldNeeded: pay.goldNeeded,
          glow: this.glow,
        });
        const cvs = document.createElement('canvas');
        cvs.width = src.width;
        cvs.height = src.height;
        cvs.className = 'han-card-canvas';
        cvs.style.cursor = isMyTurn && s.phase === SPL_PHASES.TURN ? 'pointer' : 'default';
        cvs.getContext('2d').drawImage(src, 0, 0);
        if (isMyTurn && s.phase === SPL_PHASES.TURN) {
          cvs.onclick = () => {
            this.inspectedCard = { source: 'TABLE', tier, index: idx, card };
            this.renderGame();
          };
        }
        row.appendChild(cvs);
      });
      tiersEl.appendChild(row);
    }

    // Reserved row
    const resEl = this.root.querySelector('#spl-reserved-row');
    if (resEl) {
      myPlayer.reserved.forEach((card, idx) => {
        const pay = getCardPayment(myPlayer, card);
        const src = getCachedSplendorCardCanvas(card, {
          affordable: pay.affordable,
          goldNeeded: pay.goldNeeded,
          glow: this.glow,
        });
        const cvs = document.createElement('canvas');
        cvs.width = src.width;
        cvs.height = src.height;
        cvs.className = 'han-card-canvas';
        if (isMyTurn && s.phase === SPL_PHASES.TURN && pay.affordable) {
          cvs.style.cursor = 'pointer';
          cvs.onclick = () => this.dispatchAction('BUY', { source: 'RESERVED', tier: card.tier, index: idx });
        }
        cvs.getContext('2d').drawImage(src, 0, 0);
        resEl.appendChild(cvs);
      });
    }

    this.bindControls(s, myPlayer);
  }

  renderModals(s, myPlayer, isMyTurn) {
    if (s.phase === SPL_PHASES.GAME_OVER) {
      const winNames = s.winners.map((id) => s.players[id]?.name).join(' & ');
      return `
        <div class="panel" style="border-color:var(--gold);margin-bottom:10px;">
          <div class="panel-title">GAME OVER — ${winNames} WINS!</div>
          <button id="spl-play-again" class="btn btn-primary">Return to Setup</button>
        </div>
      `;
    }

    if (s.phase === SPL_PHASES.RETURN_TOKENS && isMyTurn) {
      return `
        <div class="panel" style="border-color:#ef4444;margin-bottom:10px;">
          <div class="panel-title">10-TOKEN LIMIT: CLICK A TOKEN TO RETURN TO BANK (${getTotalTokens(myPlayer)}/10)</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${[...SPL_GEMS, 'GOLD'].filter((g) => myPlayer.tokens[g] > 0).map((g) => `
              <button class="btn btn-danger spl-return-tok" data-gem="${g}">Return 1 ${SPL_GEM_META[g].name} (${myPlayer.tokens[g]})</button>
            `).join('')}
          </div>
        </div>
      `;
    }

    if (s.phase === SPL_PHASES.PICK_NOBLE && isMyTurn) {
      const elig = s.nobles.filter((n) => s.eligibleNobles.includes(n.id));
      return `
        <div class="panel" style="border-color:var(--gold);margin-bottom:10px;">
          <div class="panel-title">CHOOSE 1 NOBLE VISIT (+3 VP)</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${elig.map((n) => `<button class="btn btn-primary spl-pick-noble" data-id="${n.id}">${n.name}</button>`).join('')}
          </div>
        </div>
      `;
    }

    if (this.inspectedCard && isMyTurn && s.phase === SPL_PHASES.TURN) {
      const { source, tier, index, card } = this.inspectedCard;
      const pay = getCardPayment(myPlayer, card);
      return `
        <div class="panel" style="border-color:var(--accent);margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <strong>Tier ${tier} ${SPL_GEM_META[card.bonus].name} (${card.points} VP)</strong>
            <div style="display:flex;gap:8px;">
              <button id="spl-buy-card" class="btn btn-primary" ${!pay.affordable ? 'disabled' : ''}>Buy Card ${pay.goldNeeded > 0 ? `(${pay.goldNeeded} Gold)` : ''}</button>
              <button id="spl-reserve-card" class="btn btn-accent" ${myPlayer.reserved.length >= 3 ? 'disabled' : ''}>Reserve (+1 Gold)</button>
              <button id="spl-cancel-card" class="btn">Cancel</button>
            </div>
          </div>
        </div>
      `;
      void source; void index;
    }
    return '';
  }

  bindControls(s) {
    const again = this.root.querySelector('#spl-play-again');
    if (again) {
      again.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }

    this.root.querySelectorAll('.spl-gem-btn').forEach((btn) => {
      btn.onclick = () => {
        const g = btn.dataset.gem;
        if (this.selectedGems.length === 1 && this.selectedGems[0] === g && s.bank[g] >= 4) {
          this.selectedGems.push(g);
        } else if (this.selectedGems.includes(g)) {
          this.selectedGems = this.selectedGems.filter((x) => x !== g);
        } else if (this.selectedGems.length === 2 && this.selectedGems[0] === this.selectedGems[1]) {
          this.selectedGems = [g];
        } else if (this.selectedGems.length < 3) {
          this.selectedGems.push(g);
        }
        this.renderGame();
      };
    });

    const takeBtn = this.root.querySelector('#spl-take-gems');
    if (takeBtn) {
      takeBtn.onclick = () => {
        if (this.selectedGems.length === 2 && this.selectedGems[0] === this.selectedGems[1]) {
          this.dispatchAction('TAKE_2', { color: this.selectedGems[0] });
        } else {
          this.dispatchAction('TAKE_3', { colors: this.selectedGems });
        }
      };
    }

    const buyBtn = this.root.querySelector('#spl-buy-card');
    if (buyBtn && this.inspectedCard) {
      buyBtn.onclick = () => this.dispatchAction('BUY', this.inspectedCard);
    }
    const resBtn = this.root.querySelector('#spl-reserve-card');
    if (resBtn && this.inspectedCard) {
      resBtn.onclick = () => this.dispatchAction('RESERVE', this.inspectedCard);
    }
    const cancelCard = this.root.querySelector('#spl-cancel-card');
    if (cancelCard) {
      cancelCard.onclick = () => {
        this.inspectedCard = null;
        this.renderGame();
      };
    }

    this.root.querySelectorAll('.spl-return-tok').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('RETURN_TOKEN', { color: btn.dataset.gem });
    });

    this.root.querySelectorAll('.spl-pick-noble').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('PICK_NOBLE', { nobleId: btn.dataset.id });
    });
  }
}
