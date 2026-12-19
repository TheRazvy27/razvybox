import { getGfxLabel, isUltraQuality, onGfxQualityChange, toggleGfxQuality } from '../../../core/ascii-atlas.js';
import { playTurnChime } from '../../../core/audio.js';
import {
  createColorSwatchPicker,
  getNextAvailableColorIndex,
  getPreferredColorIndex,
  PLAYER_PALETTE,
  setPreferredColorIndex,
} from '../../../core/palette.js';
import { MultiplayerClient } from '../../../net/multiplayer.js';
import { stepDeepSeaBot } from '../engine/bot.js';
import { executeDeepSeaValidatedAction, getDeepSeaActiveSeatIndex } from '../engine/mp-dispatch.js';
import {
  createDeepSeaState,
  DSA_PHASES,
  hydrateDeepSeaClientState,
  sanitizeDeepSeaStateForNetwork,
  TIER_META,
} from '../engine/rules.js';
import { renderDeepSeaTrenchCanvas } from './ascii-trench.js';

export class DeepSeaUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'local';
    this.seed = '';
    this.glow = true;
    this.muted = false;
    this.frame = 0;

    const pref = getPreferredColorIndex();
    const c0 = pref !== null ? pref : 0;
    const c1 = c0 === 1 ? 0 : 1;
    const c2 = c0 === 2 ? 0 : 2;
    this.setupPlayers = [
      { name: 'Diver 1', isBot: false, colorIndex: c0 },
      { name: 'Bot 2', isBot: true, colorIndex: c1 },
      { name: 'Bot 3', isBot: true, colorIndex: c2 },
    ];

    this.state = null;
    this.isMultiplayer = false;
    this.lastActiveKey = '';
    this.botTimer = null;

    this._unsubGfx = onGfxQualityChange(() => {
      if (this.state && this.mode === 'game') {
        const btn = this.root.querySelector('#dsa-gfx');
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
        const pill = this.root.querySelector('#dsa-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeDeepSeaValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          await this.mp.pushState(sanitizeDeepSeaStateForNetwork(this.state), item.seq);
          this.renderGame();
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        this.state = hydrateDeepSeaClientState(data.publicState);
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
            <button id="dsa-back-hub" class="btn btn-sm">← Back to Gamebox Hub</button>
            <span style="color:#2dd4bf;font-weight:bold;">DEEP SEA ADVENTURE ASCII</span>
          </div>
          <header class="setup-header">
            <pre class="ascii-logo" style="color:#2dd4bf;">
 ____  _____ _____ ____    ____  _____    _    
|  _ \\| ____| ____|  _ \\  / ___|| ____|  / \\   
| | | |  _| |  _| | |_) | \\___ \\|  _|   / _ \\  
| |_| | |___| |___|  __/   ___) | |___ / ___ \\ 
|____/|_____|_____|_|     |____/|_____/_/   \\_\\
            </pre>
            <p class="subtitle">BIOLUMINESCENT ASCII OCEAN TRENCH · SHARED O₂ · 2–6 PLAYERS</p>
          </header>

          <div class="mode-switcher">
            <button id="dsa-mode-local" class="btn btn-mode active">Local Game</button>
            <button id="dsa-mode-host" class="btn btn-mode">Host Multiplayer Room</button>
          </div>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">DIVERS (${this.setupPlayers.length}/6)</div>
              <div id="dsa-players-list" class="players-list"></div>
              <button id="dsa-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= 6 ? 'disabled' : ''}>+ Add Diver</button>
            </div>
            <div class="panel">
              <div class="panel-title">EXPEDITION OPTIONS</div>
              <div class="option-row">
                <label>Seed (opt):</label>
                <input id="dsa-seed" type="text" value="${this.seed}" placeholder="Random" />
              </div>
              <p style="color:var(--text-dim);font-size:12px;margin-top:10px;">
                3 Rounds · Shared 25 O₂ Tank · Unbanked chip values remain face-down until you make it back to the Submarine!
              </p>
              <div id="dsa-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="dsa-start-btn" class="btn btn-primary btn-lg">▶ LAUNCH SUBMARINE</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#dsa-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#dsa-mode-host').onclick = () => this.createHostLobby();
    this.root.querySelector('#dsa-seed').oninput = (e) => { this.seed = e.target.value; };
    this.root.querySelector('#dsa-add-player').onclick = () => {
      if (this.setupPlayers.length >= 6) return;
      const used = this.setupPlayers.map((p) => p.colorIndex);
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: getNextAvailableColorIndex(used),
      });
      this.renderSetup();
    };

    const listEl = this.root.querySelector('#dsa-players-list');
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

    this.root.querySelector('#dsa-start-btn').onclick = () => this.startLocalGame();
  }

  async createHostLobby() {
    try {
      await this.mp.fetchServerInfo();
      const hostName = this.setupPlayers[0]?.name || 'Host';
      const data = await this.mp.createRoom(hostName, 'deepsea');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#dsa-setup-err');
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
            <button id="dsa-leave-lobby" class="btn btn-sm">← Leave Room</button>
            <span style="color:#2dd4bf;font-weight:bold;">DEEP SEA LOBBY · ${lobby.roomCode}</span>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="dsa-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="dsa-copy-invite" class="btn btn-sm btn-primary">Copy Invite Link</button>
            </div>
          </div>
          <div class="panel">
            <div class="panel-title">DIVERS (${lobby.seats.length}/6)</div>
            <div id="dsa-lobby-seats" class="players-list"></div>
            ${isHost && lobby.seats.length < 6 ? '<button id="dsa-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="dsa-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < 2 ? 'disabled' : ''}>▶ LAUNCH SUBMARINE</button>`
              : `<div class="subtitle">Waiting for Host to launch submarine...</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#dsa-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#dsa-copy-invite').onclick = () => {
      navigator.clipboard?.writeText(inviteUrl);
    };
    if (isHost) {
      const addBotBtn = this.root.querySelector('#dsa-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });
      this.root.querySelector('#dsa-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return { name: s.name, isBot: !!s.isBot, color: pal.color, colorName: pal.name };
        });
        this.state = createDeepSeaState({ players });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeDeepSeaStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#dsa-lobby-seats');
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
        name: p.name.trim() || 'Diver',
        isBot: p.isBot,
        color: pal.color,
        colorName: pal.name,
      };
    });
    const seedNum = this.seed.trim() ? Number(this.seed.trim()) : null;
    this.isMultiplayer = false;
    this.state = createDeepSeaState({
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
    if (this.state.phase === DSA_PHASES.ROUND_END || this.state.phase === DSA_PHASES.GAME_OVER) return;

    const active = this.state.players[this.state.currentPlayerIndex];
    if (!active || !active.isBot) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepDeepSeaBot(this.state)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeDeepSeaStateForNetwork(this.state), this.mp.lastSeq);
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
    const ok = executeDeepSeaValidatedAction(this.state, seat, { type, payload });
    if (ok) {
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeDeepSeaStateForNetwork(this.state), this.mp.lastSeq);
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
    const isMyTurn =
      getDeepSeaActiveSeatIndex(s) === mySeat &&
      s.phase !== DSA_PHASES.ROUND_END &&
      s.phase !== DSA_PHASES.GAME_OVER;

    const activeKey = `${s.round}:${s.phase}:${s.currentPlayerIndex}`;
    if (isMyTurn && activeKey !== this.lastActiveKey && !this.muted) playTurnChime();
    this.lastActiveKey = activeKey;

    const o2Pct = Math.round((s.oxygen / s.maxOxygen) * 100);
    const o2Col = s.oxygen > 14 ? '#38bdf8' : s.oxygen > 7 ? '#facc15' : '#ef4444';
    const myPlayer = s.players[mySeat] || s.players[0];
    const activeDiver = s.players[s.currentPlayerIndex] || myPlayer;
    const nextDrain = activeDiver && !activeDiver.returnedToSub ? activeDiver.carriedChips.length : 0;
    const barSegs = Array.from({ length: 25 }, (_, idx) =>
      `<span style="flex:1;height:14px;border-radius:2px;background:${idx < s.oxygen ? o2Col : '#1e293b'};opacity:${idx < s.oxygen ? 1 : 0.45};"></span>`
    ).join('');

    this.root.innerHTML = `
      <div class="sab-shell">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#2dd4bf;">DEEP SEA ADVENTURE</strong>
            <span>R${s.round}/3</span>
            <span style="color:${o2Col};font-weight:bold;">O₂: ${s.oxygen}/25 (${o2Pct}%)</span>
            ${this.isMultiplayer ? `<span id="dsa-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="dsa-gfx" class="btn btn-sm">${getGfxLabel(true)}</button>
            <button id="dsa-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="dsa-hub" class="btn btn-sm">Hub</button>
          </div>
        </header>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div id="dsa-o2-tank" class="panel" style="padding:10px 14px;border-color:${o2Col};background:#070b12;">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:6px;">
                <span style="font-size:18px;font-weight:bold;color:${o2Col};letter-spacing:1px;">O₂ TANK: ${s.oxygen} / 25 (${o2Pct}%)</span>
                <span style="font-size:13px;color:${nextDrain > 0 ? '#facc15' : '#94a3b8'};font-weight:bold;">Drain next turn: -${nextDrain} O₂</span>
              </div>
              <div style="display:flex;gap:3px;width:100%;">${barSegs}</div>
            </div>

            <div class="party-banner" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
              <span>${s.lastActionText}</span>
              ${s.lastDice ? `<span style="color:var(--gold);">Last Roll: [${s.lastDice.d1}+${s.lastDice.d2}] − ${s.lastDice.penalty} = ${s.lastDice.steps} steps</span>` : ''}
            </div>

            ${this.renderControls(s, myPlayer, isMyTurn)}

            <div class="dsa-trench-scroll panel" id="dsa-trench-host"></div>
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">DIVERS & TREASURE</div>
            <div class="ll-tracker-list">
              ${s.players.map((p) => `
                <div class="ll-tracker-row" style="flex-direction:column;align-items:flex-start;gap:2px;">
                  <div style="display:flex;justify-content:space-between;width:100%;">
                    <span style="color:${p.color};font-weight:bold;">${p.name} ${p.returnedToSub ? '✓SUB' : p.pos >= 0 ? `@${p.pos + 1}m ${p.direction === 'UP' ? '▲' : '▼'}` : 'SUB'}</span>
                    <strong style="color:var(--gold);">${p.bankedScore} pts</strong>
                  </div>
                  <div style="font-size:11px;color:var(--text-dim);">
                    Carrying: ${p.carriedChips.map((c) => c.items.map((it) => TIER_META[it.tier]?.symbol || '▲').join('')).join(' ') || 'None'}
                  </div>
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

    this.root.querySelector('#dsa-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#dsa-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#dsa-hub').onclick = () => {
      this.destroy();
      if (this.onBackToHub) this.onBackToHub();
    };

    const trenchHost = this.root.querySelector('#dsa-trench-host');
    const cvs = renderDeepSeaTrenchCanvas(s, { glow: this.glow, frame: this.frame });
    cvs.className = 'dsa-trench-canvas';
    trenchHost.appendChild(cvs);

    this.bindControls(s);
  }

  renderControls(s, myPlayer, isMyTurn) {
    if (s.phase === DSA_PHASES.ROUND_END || s.phase === DSA_PHASES.GAME_OVER) {
      const isOver = s.phase === DSA_PHASES.GAME_OVER;
      const canNext = !this.isMultiplayer || this.mp.role === 'host';
      return `
        <div class="panel" style="border-color:var(--gold);margin-bottom:10px;">
          <div class="panel-title">${isOver ? 'EXPEDITION COMPLETE!' : `ROUND ${s.round} COMPLETE`}</div>
          ${s.roundSummary ? `
            <div style="margin-bottom:8px;font-size:12px;">
              Survivors: ${s.roundSummary.survivors.map((x) => `${x.name} (+${x.gained})`).join(', ') || 'None'}
              ${s.roundSummary.drowned.length ? ` · Drowned: ${s.roundSummary.drowned.map((x) => x.name).join(', ')}` : ''}
            </div>
          ` : ''}
          ${isOver
            ? `<button id="dsa-play-again" class="btn btn-primary">Return to Setup</button>`
            : canNext
              ? `<button id="dsa-next-round" class="btn btn-primary">▶ Dive Round ${s.round + 1}</button>`
              : `<span style="color:var(--text-dim);">Waiting for Host...</span>`}
        </div>
      `;
    }

    if (!isMyTurn) {
      return `<div class="panel" style="margin-bottom:10px;color:var(--text-dim);">Waiting for ${s.players[s.currentPlayerIndex]?.name}...</div>`;
    }

    if (s.phase === DSA_PHASES.DECLARE_DIR) {
      return `
        <div class="panel" style="border-color:#2dd4bf;margin-bottom:10px;">
          <div class="panel-title">${myPlayer.name}: DECLARE DIRECTION</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button id="dsa-stay-down" class="btn btn-primary">▼ Keep Diving DOWN</button>
            <button id="dsa-turn-up" class="btn btn-accent">▲ Turn UP to Submarine</button>
          </div>
        </div>
      `;
    }

    if (s.phase === DSA_PHASES.ROLL_DICE) {
      return `
        <div class="panel" style="border-color:#38bdf8;margin-bottom:10px;">
          <div class="panel-title">${myPlayer.name}: ROLL DICE (Load Penalty: −${myPlayer.carriedChips.length})</div>
          <button id="dsa-roll-btn" class="btn btn-primary">🎲 Roll Dice & Move (${myPlayer.direction})</button>
        </div>
      `;
    }

    if (s.phase === DSA_PHASES.TREASURE_ACTION) {
      const space = s.path[myPlayer.pos];
      const canPick = space && (space.kind === 'CHIP' || space.kind === 'STACK');
      const canDrop = space && space.kind === 'BLANK' && myPlayer.carriedChips.length > 0;
      return `
        <div class="panel" style="border-color:var(--gold);margin-bottom:10px;">
          <div class="panel-title">${myPlayer.name}: RUIN ACTION (Depth ${myPlayer.pos + 1}m)</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${canPick ? `<button id="dsa-pickup-btn" class="btn btn-primary">Pick Up ${space.kind === 'STACK' ? `Bundle (×${space.items.length})` : TIER_META[space.items[0].tier].name}</button>` : ''}
            ${canDrop ? myPlayer.carriedChips.map((c, idx) => `
              <button class="btn btn-accent dsa-drop-btn" data-idx="${idx}">
                Drop ${c.items.map((it) => TIER_META[it.tier].symbol).join('')}
              </button>
            `).join('') : ''}
            <button id="dsa-skip-btn" class="btn">Do Nothing</button>
          </div>
        </div>
      `;
    }

    return '';
  }

  bindControls() {
    const nextBtn = this.root.querySelector('#dsa-next-round');
    if (nextBtn) nextBtn.onclick = () => this.dispatchAction('NEXT_ROUND', {});

    const againBtn = this.root.querySelector('#dsa-play-again');
    if (againBtn) {
      againBtn.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }

    const stayDown = this.root.querySelector('#dsa-stay-down');
    if (stayDown) stayDown.onclick = () => this.dispatchAction('DECLARE_DIR', { turnUp: false });

    const turnUp = this.root.querySelector('#dsa-turn-up');
    if (turnUp) turnUp.onclick = () => this.dispatchAction('DECLARE_DIR', { turnUp: true });

    const rollBtn = this.root.querySelector('#dsa-roll-btn');
    if (rollBtn) rollBtn.onclick = () => this.dispatchAction('ROLL_DICE', {});

    const pickBtn = this.root.querySelector('#dsa-pickup-btn');
    if (pickBtn) pickBtn.onclick = () => this.dispatchAction('TREASURE_ACTION', { actionType: 'PICK_UP' });

    const skipBtn = this.root.querySelector('#dsa-skip-btn');
    if (skipBtn) skipBtn.onclick = () => this.dispatchAction('TREASURE_ACTION', { actionType: 'DO_NOTHING' });

    this.root.querySelectorAll('.dsa-drop-btn').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('TREASURE_ACTION', { actionType: 'DROP_CHIP', chipIdx: Number(btn.dataset.idx) });
    });
  }
}
