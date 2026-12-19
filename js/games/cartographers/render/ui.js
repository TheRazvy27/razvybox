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
import { CRT_SEASONS, CRT_TERRAIN_META } from '../data/cards.js';
import { stepCartographersBot } from '../engine/bot.js';
import { executeCartographersValidatedAction } from '../engine/mp-dispatch.js';
import {
  canPlaceShape,
  countMonsterPenalty,
  createCartographersState,
  CRT_PHASES,
  evaluateDecree,
  getCartographersAllowedActors,
  getNeighborTargetSeat,
  hasAnyPlacement,
  hasAnyRuinsPlacement,
  hydrateCartographersClientState,
  sanitizeCartographersStateForNetwork,
  transformShape,
} from '../engine/rules.js';
import { mapCoordsToCell, renderCartographersMapCanvas } from './ascii-map.js';

export class CartographersUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'local';
    this.seed = '';
    this.glow = true;
    this.muted = false;

    const pref = getPreferredColorIndex();
    const c0 = pref !== null ? pref : 4;
    this.setupPlayers = [{ name: 'Cartographer 1', isBot: false, colorIndex: c0 }];

    this.state = null;
    this.isMultiplayer = false;
    this.shapeIdx = 0;
    this.rot = 0;
    this.flipX = false;
    this.terrainIdx = 0;
    this.hoverRow = 4;
    this.hoverCol = 4;
    this.lastActiveKey = '';
    this.botTimer = null;

    this._keyHandler = (e) => {
      if (this.mode !== 'game' || !this.state || this.state.phase !== CRT_PHASES.DRAW_PLACE) return;
      if (e.key === 'r' || e.key === 'R') {
        this.rot = (this.rot + 1) % 4;
        this.renderGame();
      } else if (e.key === 'f' || e.key === 'F') {
        this.flipX = !this.flipX;
        this.renderGame();
      }
    };
    window.addEventListener('keydown', this._keyHandler);

    this._unsubGfx = onGfxQualityChange(() => {
      if (this.state && this.mode === 'game') {
        const btn = this.root.querySelector('#crt-gfx');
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
        const pill = this.root.querySelector('#crt-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeCartographersValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          this.renderGame();
          await this.mp.pushState(sanitizeCartographersStateForNetwork(this.state), item.seq);
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        this.state = hydrateCartographersClientState(data.publicState);
        this.shapeIdx = 0;
        this.terrainIdx = 0;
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
    window.removeEventListener('keydown', this._keyHandler);
    if (this._unsubGfx) this._unsubGfx();
    this.mp.stopPolling();
    this.root.innerHTML = '';
  }

  getMySeatIndex() {
    if (this.isMultiplayer) return this.mp.seatIndex;
    if (!this.state) return 0;
    const allowed = getCartographersAllowedActors(this.state);
    const humanAllowed = allowed.find((id) => !this.state.players[id]?.isBot);
    if (humanAllowed !== undefined) return humanAllowed;
    const firstHuman = this.state.players.find((p) => !p.isBot);
    return firstHuman ? firstHuman.id : 0;
  }

  renderSetup() {
    this.mode = 'local';
    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="crt-back-hub" class="btn btn-sm">← Back to Gamebox Hub</button>
            <span style="color:#a78bfa;font-weight:bold;">CARTOGRAPHERS ASCII</span>
          </div>
          <header class="setup-header">
            <pre class="ascii-logo" style="color:#a78bfa;">
  ____    _    ____ _____ ___   ____ ____      _    ____  _   _ _____ ____  ____  
 / ___|  / \\  |  _ \\_   _/ _ \\ / ___|  _ \\    / \\  |  _ \\| | | | ____|  _ \\/ ___| 
| |     / _ \\ | |_) || || | | | |  _| |_) |  / _ \\ | |_) | |_| |  _| | |_) \\___ \\ 
| |___ / ___ \\|  _ < | || |_| | |_| |  _ <  / ___ \\|  __/|  _  | |___|  _ < ___) |
 \\____/_/   \\_\\_| \\_\\|_| \\___/ \\____|_| \\_\\/_/   \\_\\_|   |_| |_|_____|_| \\_\\____/ 
            </pre>
            <p class="subtitle">11×11 ASCII KINGDOMS · 12 DECREES · SIMULTANEOUS FLIP-AND-WRITE · 1–10 PLAYERS</p>
          </header>

          <div class="mode-switcher">
            <button id="crt-mode-local" class="btn btn-mode active">Local / Solo Game</button>
            <button id="crt-mode-host" class="btn btn-mode">Host Multiplayer Room</button>
          </div>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">CARTOGRAPHERS (${this.setupPlayers.length}/10)</div>
              <div id="crt-players-list" class="players-list"></div>
              <button id="crt-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= 10 ? 'disabled' : ''}>+ Add Player</button>
            </div>
            <div class="panel">
              <div class="panel-title">OPTIONS</div>
              <div class="option-row">
                <label>Seed (opt):</label>
                <input id="crt-seed" type="text" value="${this.seed}" placeholder="Random" />
              </div>
              <p style="color:var(--text-dim);font-size:12px;margin-top:10px;">
                Press [R] to Rotate and [F] to Flip shapes. Surround Mountains on all 4 sides for +1 Coin!
              </p>
              <div id="crt-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="crt-start-btn" class="btn btn-primary btn-lg">▶ UNROLL PARCHMENT</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#crt-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#crt-mode-host').onclick = () => this.createHostLobby();
    this.root.querySelector('#crt-seed').oninput = (e) => { this.seed = e.target.value; };
    this.root.querySelector('#crt-add-player').onclick = () => {
      if (this.setupPlayers.length >= 10) return;
      const used = this.setupPlayers.map((p) => p.colorIndex);
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: getNextAvailableColorIndex(used),
      });
      this.renderSetup();
    };

    const listEl = this.root.querySelector('#crt-players-list');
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
      rmBtn.disabled = this.setupPlayers.length <= 1;
      rmBtn.onclick = () => {
        if (this.setupPlayers.length > 1) {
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

    this.root.querySelector('#crt-start-btn').onclick = () => this.startLocalGame();
  }

  async createHostLobby() {
    try {
      await this.mp.fetchServerInfo();
      const hostName = this.setupPlayers[0]?.name || 'Host';
      const data = await this.mp.createRoom(hostName, 'cartographers');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#crt-setup-err');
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
            <button id="crt-leave-lobby" class="btn btn-sm">← Leave Room</button>
            <span style="color:#a78bfa;font-weight:bold;">CARTOGRAPHERS LOBBY · ${lobby.roomCode}</span>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="crt-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="crt-copy-invite" class="btn btn-sm btn-primary">Copy Invite Link</button>
            </div>
          </div>
          <div class="panel">
            <div class="panel-title">CARTOGRAPHERS (${lobby.seats.length}/10)</div>
            <div id="crt-lobby-seats" class="players-list"></div>
            ${isHost && lobby.seats.length < 10 ? '<button id="crt-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="crt-lobby-start" class="btn btn-primary btn-lg">▶ UNROLL PARCHMENT</button>`
              : `<div class="subtitle">Waiting for Host to unroll parchment...</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#crt-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#crt-copy-invite').onclick = () => {
      navigator.clipboard?.writeText(inviteUrl);
    };
    if (isHost) {
      const addBotBtn = this.root.querySelector('#crt-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });
      this.root.querySelector('#crt-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return { name: s.name, isBot: !!s.isBot, color: pal.color, colorName: pal.name };
        });
        this.state = createCartographersState({ players });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeCartographersStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#crt-lobby-seats');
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
        name: p.name.trim() || 'Cartographer',
        isBot: p.isBot,
        color: pal.color,
        colorName: pal.name,
      };
    });
    const seedNum = this.seed.trim() ? Number(this.seed.trim()) : null;
    this.isMultiplayer = false;
    this.state = createCartographersState({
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
    if (this.state.phase !== CRT_PHASES.DRAW_PLACE) return;

    const allowed = getCartographersAllowedActors(this.state);
    const botSeat = allowed.find((id) => this.state.players[id]?.isBot);
    if (botSeat === undefined) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepCartographersBot(this.state, botSeat)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeCartographersStateForNetwork(this.state), this.mp.lastSeq);
        }
        this.renderGame();
        this.maybeScheduleBot();
      }
    }, 350);
  }

  async dispatchPlace(payload) {
    if (!this.state) return;
    const seat = this.getMySeatIndex();
    if (this.isMultiplayer && this.mp.role !== 'host') {
      await this.mp.submitAction('PLACE_SHAPE', payload);
      return;
    }
    const ok = executeCartographersValidatedAction(this.state, seat, { type: 'PLACE_SHAPE', payload });
    if (ok) {
      this.shapeIdx = 0;
      this.terrainIdx = 0;
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeCartographersStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.renderGame();
      this.maybeScheduleBot();
    }
  }

  renderGame() {
    if (!this.state) return;
    const s = this.state;
    const mySeat = this.getMySeatIndex();
    const allowed = getCartographersAllowedActors(s);
    const canAct = allowed.includes(mySeat);
    const season = CRT_SEASONS[s.seasonIndex];

    const activeKey = `${s.seasonIndex}:${s.seasonTime}:${allowed.join(',')}`;
    if (canAct && activeKey !== this.lastActiveKey && !this.muted) playTurnChime();
    this.lastActiveKey = activeKey;

    const card = s.currentCard;
    const isAmbush = card?.kind === 'AMBUSH';
    const targetSeat = isAmbush ? getNeighborTargetSeat(s, mySeat) : mySeat;
    const targetPlayer = s.players[targetSeat] || s.players[0];
    const myPlayer = s.players[mySeat] || s.players[0];

    let ghostCells = [];
    let ghostValid = false;
    let ghostTerrain = 'FOREST';
    let mustRuins = false;
    let canFitStandard = true;

    if (s.phase === CRT_PHASES.DRAW_PLACE && card && canAct) {
      ghostTerrain = isAmbush ? 'MONSTER' : card.terrains[this.terrainIdx % card.terrains.length];
      canFitStandard = hasAnyPlacement(targetPlayer.grid, card.shapes);
      mustRuins = !isAmbush && s.ruinsPending && hasAnyRuinsPlacement(targetPlayer.grid, card.shapes);

      if (canFitStandard) {
        const base = card.shapes[this.shapeIdx % card.shapes.length];
        const shape = transformShape(base, this.rot, this.flipX);
        ghostValid = canPlaceShape(targetPlayer.grid, shape, this.hoverRow, this.hoverCol, mustRuins);
        ghostCells = shape
          .map(([dr, dc]) => [this.hoverRow + dr, this.hoverCol + dc])
          .filter(([r, c]) => r >= 0 && r < 11 && c >= 0 && c < 11);
      } else if (!isAmbush) {
        ghostValid = canPlaceShape(targetPlayer.grid, [[0, 0]], this.hoverRow, this.hoverCol, false);
        ghostCells = [[this.hoverRow, this.hoverCol]];
      }
    }

    this.root.innerHTML = `
      <div class="sab-shell">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#a78bfa;">CARTOGRAPHERS</strong>
            <span>${season.name} (${s.seasonTime}/${season.threshold} Time)</span>
            <span>Decrees: <strong style="color:var(--gold);">${season.decrees.join(' + ')}</strong></span>
            <span>Coins: <strong style="color:#facc15;">${myPlayer.coins}</strong></span>
            ${this.isMultiplayer ? `<span id="crt-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="crt-gfx" class="btn btn-sm">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="crt-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="crt-hub" class="btn btn-sm">Hub</button>
          </div>
        </header>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">
              <span>${s.lastActionText}</span>
              ${mustRuins ? `<strong style="color:#facc15;margin-left:8px;">RUINS ACTIVE: Must cover an Ω Ruins space!</strong>` : ''}
              ${isAmbush ? `<strong style="color:#ff4d6d;margin-left:8px;">AMBUSH: Drawing Monsters onto ${targetPlayer.name}'s Map!</strong>` : ''}
            </div>

            ${s.phase === CRT_PHASES.GAME_OVER ? `
              <div class="panel" style="border-color:var(--gold);margin-bottom:10px;">
                <div class="panel-title">EXPEDITION COMPLETE — WINNER: ${s.winners.map((id) => s.players[id]?.name).join(' & ')}!</div>
                <button id="crt-play-again" class="btn btn-primary">Return to Setup</button>
              </div>
            ` : canAct && card ? `
              <div class="panel" style="margin-bottom:10px;">
                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                  <strong>${card.name}</strong>
                  ${card.shapes.length > 1 && canFitStandard ? card.shapes.map((_, i) => `<button class="btn btn-sm crt-shape-pick ${this.shapeIdx === i ? 'active' : ''}" data-idx="${i}">Shape ${i + 1}</button>`).join('') : ''}
                  ${!isAmbush && card.terrains.length > 1 ? card.terrains.map((t, i) => `<button class="btn btn-sm crt-terr-pick ${this.terrainIdx === i ? 'active' : ''}" data-idx="${i}" style="color:${CRT_TERRAIN_META[t].hex};">${CRT_TERRAIN_META[t].name}</button>`).join('') : ''}
                  ${canFitStandard ? `<button id="crt-rot" class="btn btn-sm">↻ Rotate [R]</button><button id="crt-flip" class="btn btn-sm">⇄ Flip [F]</button>` : ''}
                  <button id="crt-confirm-place" class="btn btn-primary" ${!ghostValid && !(isAmbush && !canFitStandard) ? 'disabled' : ''}>${isAmbush && !canFitStandard ? 'Pass Ambush' : 'Confirm Placement'}</button>
                </div>
              </div>
            ` : `<div class="panel" style="margin-bottom:10px;color:#4ade80;">Placement Locked ✓ — Waiting for other Cartographers...</div>`}

            <div class="panel crt-map-wrap" id="crt-map-host"></div>
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">DECREE LIVE PREVIEW (${myPlayer.name})</div>
            <div class="ll-tracker-list">
              ${['A', 'B', 'C', 'D'].map((k) => {
                const dec = s.decrees[k];
                const pts = evaluateDecree(myPlayer.grid, dec.id);
                const active = season.decrees.includes(k);
                return `
                  <div class="ll-tracker-row" style="${active ? 'border:1px solid var(--gold);' : ''}">
                    <span><strong>[${k}]</strong> ${dec.name}</span>
                    <strong style="color:${active ? 'var(--gold)' : 'var(--text-dim)'};">${pts}</strong>
                  </div>
                `;
              }).join('')}
              <div class="ll-tracker-row">
                <span>Coins / Monster Pen</span>
                <span>+${myPlayer.coins} / -${countMonsterPenalty(myPlayer.grid)}</span>
              </div>
            </div>
            <div class="panel-title" style="margin-top:12px;">STANDINGS</div>
            <div class="ll-tracker-list">
              ${s.players.map((p) => `
                <div class="ll-tracker-row">
                  <span style="color:${p.color};font-weight:bold;">${p.name} ${s.placedSeats[p.id] ? '✓' : ''}</span>
                  <strong>${p.score} pts</strong>
                </div>
              `).join('')}
            </div>
          </aside>
        </div>
      </div>
    `;

    this.root.querySelector('#crt-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#crt-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#crt-hub').onclick = () => {
      this.destroy();
      if (this.onBackToHub) this.onBackToHub();
    };

    const mapHost = this.root.querySelector('#crt-map-host');
    const cvs = renderCartographersMapCanvas(targetPlayer.grid, {
      ghostCells,
      ghostValid,
      ghostTerrain,
      glow: this.glow,
    });
    cvs.className = 'crt-map-canvas';
    mapHost.appendChild(cvs);

    if (s.phase === CRT_PHASES.DRAW_PLACE && canAct) {
      cvs.onclick = (e) => {
        const { row, col } = mapCoordsToCell(cvs, e.clientX, e.clientY);
        this.hoverRow = row;
        this.hoverCol = col;
        this.renderGame();
      };
    }

    this.bindControls(s, card, isAmbush, canFitStandard, ghostTerrain);
  }

  bindControls(s, card, isAmbush, canFitStandard, ghostTerrain) {
    const again = this.root.querySelector('#crt-play-again');
    if (again) {
      again.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }

    this.root.querySelectorAll('.crt-shape-pick').forEach((btn) => {
      btn.onclick = () => {
        this.shapeIdx = Number(btn.dataset.idx);
        this.renderGame();
      };
    });
    this.root.querySelectorAll('.crt-terr-pick').forEach((btn) => {
      btn.onclick = () => {
        this.terrainIdx = Number(btn.dataset.idx);
        this.renderGame();
      };
    });

    const rotBtn = this.root.querySelector('#crt-rot');
    if (rotBtn) rotBtn.onclick = () => { this.rot = (this.rot + 1) % 4; this.renderGame(); };

    const flipBtn = this.root.querySelector('#crt-flip');
    if (flipBtn) flipBtn.onclick = () => { this.flipX = !this.flipX; this.renderGame(); };

    const confirmBtn = this.root.querySelector('#crt-confirm-place');
    if (confirmBtn && card) {
      confirmBtn.onclick = () => {
        this.dispatchPlace({
          shapeIdx: this.shapeIdx % card.shapes.length,
          rot: this.rot,
          flipX: this.flipX,
          row: this.hoverRow,
          col: this.hoverCol,
          terrain: isAmbush ? null : ghostTerrain,
          pass: !canFitStandard,
        });
      };
    }
    void s;
  }
}
