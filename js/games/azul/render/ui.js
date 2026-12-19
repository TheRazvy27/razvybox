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
import { stepAzulBot } from '../engine/bot.js';
import { executeAzulValidatedAction, getAzulActiveSeatIndex } from '../engine/mp-dispatch.js';
import {
  AZ_PHASES,
  AZUL_COLORS,
  AZUL_TILE_META,
  createAzulState,
  FLOOR_PENALTIES,
  getLegalDraftDestinations,
  getWallColorAt,
  hydrateAzulClientState,
  sanitizeAzulStateForNetwork,
} from '../engine/rules.js';
import { getCachedAzulTileCanvas } from './ascii-mosaic.js';

export class AzulUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'local';
    this.seed = '';
    this.glow = true;
    this.muted = false;

    const pref = getPreferredColorIndex();
    const c0 = pref !== null ? pref : 0;
    const c1 = c0 === 1 ? 0 : 1;
    this.setupPlayers = [
      { name: 'Player 1', isBot: false, colorIndex: c0 },
      { name: 'Bot 2', isBot: true, colorIndex: c1 },
    ];

    this.state = null;
    this.isMultiplayer = false;
    this.selectedSource = null; // { sourceType, sourceIdx, color, count }
    this.lastActiveSeat = -1;
    this.botTimer = null;

    this._unsubGfx = onGfxQualityChange(() => {
      if (this.state && this.mode === 'game') {
        const btn = this.root.querySelector('#az-gfx');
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
        const pill = this.root.querySelector('#az-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeAzulValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          this.renderGame();
          await this.mp.pushState(sanitizeAzulStateForNetwork(this.state), item.seq);
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        this.state = hydrateAzulClientState(data.publicState);
        this.selectedSource = null;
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
            <button id="az-back-hub" class="btn btn-sm">← Back to Gamebox Hub</button>
            <span style="color:#38bdf8;font-weight:bold;">AZUL ASCII</span>
          </div>
          <header class="setup-header">
            <pre class="ascii-logo" style="color:#38bdf8;">
    _    _____ _   _ _     
   / \\  |__  /| | | | |    
  / _ \\   / / | | | | |    
 / ___ \\ / /_ | |_| | |___ 
/_/   \\_\\____| \\___/|_____|
            </pre>
            <p class="subtitle">16×8 STAINED-GLASS ASCII MOSAICS · EXACT CHAIN SCORING · 2–4 PLAYERS</p>
          </header>

          <div class="mode-switcher">
            <button id="az-mode-local" class="btn btn-mode active">Local Game</button>
            <button id="az-mode-host" class="btn btn-mode">Host Multiplayer Room</button>
          </div>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">PLAYERS (${this.setupPlayers.length}/4)</div>
              <div id="az-players-list" class="players-list"></div>
              <button id="az-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= 4 ? 'disabled' : ''}>+ Add Player</button>
            </div>
            <div class="panel">
              <div class="panel-title">OPTIONS</div>
              <div class="option-row">
                <label>Seed (opt):</label>
                <input id="az-seed" type="text" value="${this.seed}" placeholder="Random" />
              </div>
              <p style="color:var(--text-dim);font-size:12px;margin-top:10px;">
                Every tile color features a distinct stained-glass geometric ASCII pattern for full colorblind accessibility.
              </p>
              <div id="az-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="az-start-btn" class="btn btn-primary btn-lg">▶ START AZUL MATCH</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#az-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#az-mode-host').onclick = () => this.createHostLobby();
    this.root.querySelector('#az-seed').oninput = (e) => { this.seed = e.target.value; };
    this.root.querySelector('#az-add-player').onclick = () => {
      if (this.setupPlayers.length >= 4) return;
      const used = this.setupPlayers.map((p) => p.colorIndex);
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: getNextAvailableColorIndex(used),
      });
      this.renderSetup();
    };

    const listEl = this.root.querySelector('#az-players-list');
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

    this.root.querySelector('#az-start-btn').onclick = () => this.startLocalGame();
  }

  async createHostLobby() {
    try {
      await this.mp.fetchServerInfo();
      const hostName = this.setupPlayers[0]?.name || 'Host';
      const data = await this.mp.createRoom(hostName, 'azul');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#az-setup-err');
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
            <button id="az-leave-lobby" class="btn btn-sm">← Leave Room</button>
            <span style="color:#38bdf8;font-weight:bold;">AZUL LOBBY · ${lobby.roomCode}</span>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="az-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="az-copy-invite" class="btn btn-sm btn-primary">Copy Invite Link</button>
            </div>
          </div>
          <div class="panel">
            <div class="panel-title">SEATS (${lobby.seats.length}/4)</div>
            <div id="az-lobby-seats" class="players-list"></div>
            ${isHost && lobby.seats.length < 4 ? '<button id="az-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="az-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < 2 ? 'disabled' : ''}>▶ START MATCH</button>`
              : `<div class="subtitle">Waiting for Host to start the match...</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#az-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#az-copy-invite').onclick = () => {
      navigator.clipboard?.writeText(inviteUrl);
    };
    if (isHost) {
      const addBotBtn = this.root.querySelector('#az-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });
      this.root.querySelector('#az-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return { name: s.name, isBot: !!s.isBot, color: pal.color, colorName: pal.name };
        });
        this.state = createAzulState({ players });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeAzulStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#az-lobby-seats');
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
    this.state = createAzulState({
      players,
      seed: Number.isFinite(seedNum) ? seedNum : null,
    });
    this.mode = 'game';
    this.selectedSource = null;
    this.renderGame();
    this.maybeScheduleBot();
  }

  maybeScheduleBot() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (!this.state || (this.isMultiplayer && this.mp.role !== 'host')) return;
    if (this.state.phase !== AZ_PHASES.DRAFT) return;

    const active = this.state.players[this.state.currentPlayerIndex];
    if (!active || !active.isBot) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepAzulBot(this.state)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeAzulStateForNetwork(this.state), this.mp.lastSeq);
        }
        this.renderGame();
        this.maybeScheduleBot();
      }
    }, 480);
  }

  async dispatchDraft(destRow) {
    if (!this.state || !this.selectedSource) return;
    const seat = this.getMySeatIndex();
    const payload = {
      sourceType: this.selectedSource.sourceType,
      sourceIdx: this.selectedSource.sourceIdx,
      color: this.selectedSource.color,
      destRow,
    };
    if (this.isMultiplayer && this.mp.role !== 'host') {
      await this.mp.submitAction('DRAFT', payload);
      this.selectedSource = null;
      return;
    }
    const ok = executeAzulValidatedAction(this.state, seat, { type: 'DRAFT', payload });
    if (ok) {
      this.selectedSource = null;
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeAzulStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.renderGame();
      this.maybeScheduleBot();
    }
  }

  makeTileImg(color, { guide = false, sizePx = 32 } = {}) {
    const src = getCachedAzulTileCanvas(color, { guide, glow: this.glow });
    const cvs = document.createElement('canvas');
    cvs.width = src.width;
    cvs.height = src.height;
    cvs.style.width = `${sizePx}px`;
    cvs.style.height = `${sizePx}px`;
    cvs.style.imageRendering = 'pixelated';
    cvs.getContext('2d').drawImage(src, 0, 0);
    return cvs;
  }

  renderGame() {
    if (!this.state) return;
    const s = this.state;
    const mySeat = this.getMySeatIndex();
    const isMyTurn = s.phase === AZ_PHASES.DRAFT && getAzulActiveSeatIndex(s) === mySeat;
    if (isMyTurn && this.lastActiveSeat !== mySeat && !this.muted) playTurnChime();
    this.lastActiveSeat = s.currentPlayerIndex;

    const myPlayer = s.players[mySeat] || s.players[0];
    const legalDests =
      isMyTurn && this.selectedSource
        ? getLegalDraftDestinations(myPlayer, this.selectedSource.color)
        : [];

    this.root.innerHTML = `
      <div class="sab-shell">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#38bdf8;">AZUL</strong>
            <span>R${s.round} · Bag: <strong>${s.bag.length}</strong> · Lid: <strong>${s.lid.length}</strong></span>
            ${this.isMultiplayer ? `<span id="az-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="az-gfx" class="btn btn-sm">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="az-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="az-hub" class="btn btn-sm">Hub</button>
          </div>
        </header>

        <div class="sab-players-strip">
          ${s.players.map((p) => {
            const isCur = p.id === s.currentPlayerIndex && s.phase === AZ_PHASES.DRAFT;
            return `
              <div class="sab-player-chip ${isCur ? 'active' : ''}" style="border-color:${isCur ? p.color : 'var(--border)'};">
                <span class="dot" style="background:${p.color};"></span>
                <span class="name">${p.name}</span>
                <span style="color:var(--gold);font-weight:bold;">${p.score} pts</span>
              </div>
            `;
          }).join('')}
        </div>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">
              <span>${s.lastActionText}</span>
              ${this.selectedSource ? `<strong style="color:var(--accent);margin-left:10px;">Selected ${this.selectedSource.count}× ${this.selectedSource.color} — click a highlighted Pattern Line or Floor!</strong>` : ''}
            </div>

            ${s.phase === AZ_PHASES.GAME_OVER ? `
              <div class="panel" style="border-color:var(--gold);margin-bottom:10px;">
                <div class="panel-title">MATCH COMPLETE!</div>
                ${s.players.map((p) => `
                  <div><strong style="color:${p.color};">${p.name}:</strong> ${p.score} pts ${p.bonuses ? `(Rows: +${p.bonuses.rowsDone * 2}, Cols: +${p.bonuses.colsDone * 7}, Colors: +${p.bonuses.colorsDone * 10})` : ''}</div>
                `).join('')}
                <button id="az-play-again" class="btn btn-primary" style="margin-top:8px;">Return to Setup</button>
              </div>
            ` : ''}

            <div class="az-factories-row" id="az-factories"></div>

            <div class="az-boards-wrap">
              <div class="panel az-my-board" id="az-my-board"></div>
              <div class="az-opps-col" id="az-opps-boards"></div>
            </div>
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">TILE LEGEND</div>
            <div class="ll-tracker-list" id="az-legend"></div>
            <div class="panel-title" style="margin-top:12px;">RECENT LOG</div>
            <div class="party-log">
              ${s.log.slice(-8).reverse().map((l) => `<div>${l}</div>`).join('')}
            </div>
          </aside>
        </div>
      </div>
    `;

    this.root.querySelector('#az-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#az-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#az-hub').onclick = () => {
      this.destroy();
      if (this.onBackToHub) this.onBackToHub();
    };
    const againBtn = this.root.querySelector('#az-play-again');
    if (againBtn) {
      againBtn.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }

    // Legend
    const legEl = this.root.querySelector('#az-legend');
    for (const c of AZUL_COLORS) {
      const row = document.createElement('div');
      row.className = 'll-tracker-row';
      row.innerHTML = `<span style="color:${AZUL_TILE_META[c].hex};font-weight:bold;">${AZUL_TILE_META[c].symbol} ${AZUL_TILE_META[c].name}</span><span style="color:var(--text-dim);">${AZUL_TILE_META[c].label}</span>`;
      legEl.appendChild(row);
    }

    // Render Factories + Center Pool
    const facWrap = this.root.querySelector('#az-factories');
    s.factories.forEach((fac, fIdx) => {
      const ring = document.createElement('div');
      ring.className = 'az-factory-ring';
      ring.innerHTML = `<div class="az-fac-lbl">F${fIdx + 1}</div>`;
      const grid = document.createElement('div');
      grid.className = 'az-fac-tiles';
      fac.forEach((col) => {
        const isSel =
          this.selectedSource?.sourceType === 'FACTORY' &&
          this.selectedSource?.sourceIdx === fIdx &&
          this.selectedSource?.color === col;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `az-tile-btn ${isSel ? 'selected' : ''}`;
        btn.appendChild(this.makeTileImg(col, { sizePx: 30 }));
        if (isMyTurn) {
          btn.onclick = () => {
            const count = fac.filter((t) => t === col).length;
            this.selectedSource = { sourceType: 'FACTORY', sourceIdx: fIdx, color: col, count };
            this.renderGame();
          };
        }
        grid.appendChild(btn);
      });
      ring.appendChild(grid);
      facWrap.appendChild(ring);
    });

    // Center Pool
    const centerRing = document.createElement('div');
    centerRing.className = 'az-factory-ring az-center-ring';
    centerRing.innerHTML = `<div class="az-fac-lbl">CENTER POOL</div>`;
    const centerTiles = document.createElement('div');
    centerTiles.className = 'az-center-tiles';
    if (s.centerHasFirstMarker) {
      const m = this.makeTileImg('FIRST', { sizePx: 30 });
      m.title = '1st Player Marker (taken with first Center draft)';
      centerTiles.appendChild(m);
    }
    s.centerPool.forEach((col) => {
      const isSel =
        this.selectedSource?.sourceType === 'CENTER' &&
        this.selectedSource?.color === col;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `az-tile-btn ${isSel ? 'selected' : ''}`;
      btn.appendChild(this.makeTileImg(col, { sizePx: 30 }));
      if (isMyTurn) {
        btn.onclick = () => {
          const count = s.centerPool.filter((t) => t === col).length;
          this.selectedSource = { sourceType: 'CENTER', sourceIdx: 0, color: col, count };
          this.renderGame();
        };
      }
      centerTiles.appendChild(btn);
    });
    centerRing.appendChild(centerTiles);
    facWrap.appendChild(centerRing);

    // Render my full interactive board
    const myBoard = this.root.querySelector('#az-my-board');
    myBoard.innerHTML = `<div class="panel-title" style="color:${myPlayer.color};">${myPlayer.name}'s MOSAIC BOARD (${myPlayer.score} pts)</div>`;

    const boardGrid = document.createElement('div');
    boardGrid.className = 'az-player-grid';

    const patternCol = document.createElement('div');
    patternCol.className = 'az-pattern-col';
    for (let r = 0; r < 5; r++) {
      const line = myPlayer.patternLines[r];
      const isLegal = legalDests.includes(r);
      const rowEl = document.createElement('div');
      rowEl.className = `az-pattern-row ${isLegal ? 'legal-dest' : ''}`;

      for (let slot = 0; slot < line.capacity; slot++) {
        const filled = slot >= line.capacity - line.count;
        if (filled && line.color) {
          rowEl.appendChild(this.makeTileImg(line.color, { sizePx: 32 }));
        } else {
          const empty = document.createElement('div');
          empty.className = 'az-empty-slot';
          rowEl.appendChild(empty);
        }
      }

      if (isLegal && this.selectedSource) {
        const overflow = Math.max(0, this.selectedSource.count - (line.capacity - line.count));
        const badge = document.createElement('span');
        badge.className = 'az-preview-badge';
        badge.textContent = overflow > 0 ? `+${overflow} Floor` : 'Fits!';
        rowEl.appendChild(badge);
        rowEl.onclick = () => this.dispatchDraft(r);
      }
      patternCol.appendChild(rowEl);
    }

    const wallCol = document.createElement('div');
    wallCol.className = 'az-wall-col';
    for (let r = 0; r < 5; r++) {
      const rowEl = document.createElement('div');
      rowEl.className = 'az-wall-row';
      for (let c = 0; c < 5; c++) {
        const placed = myPlayer.wall[r][c];
        const expected = getWallColorAt(r, c);
        rowEl.appendChild(this.makeTileImg(placed || expected, { guide: !placed, sizePx: 32 }));
      }
      wallCol.appendChild(rowEl);
    }

    boardGrid.append(patternCol, wallCol);
    myBoard.appendChild(boardGrid);

    // Floor Line
    const floorEl = document.createElement('div');
    floorEl.className = `az-floor-line ${legalDests.includes(-1) ? 'legal-dest' : ''}`;
    FLOOR_PENALTIES.forEach((pen, idx) => {
      const slot = document.createElement('div');
      slot.className = 'az-floor-slot';
      const item = myPlayer.floorLine[idx];
      if (item) {
        slot.appendChild(this.makeTileImg(item, { sizePx: 26 }));
      } else {
        slot.textContent = String(pen);
      }
      floorEl.appendChild(slot);
    });
    if (legalDests.includes(-1)) {
      floorEl.onclick = () => this.dispatchDraft(-1);
    }
    myBoard.appendChild(floorEl);

    // Opponent compact mini-boards
    const oppsWrap = this.root.querySelector('#az-opps-boards');
    s.players
      .filter((p) => p.id !== mySeat)
      .forEach((p) => {
        const card = document.createElement('div');
        card.className = 'panel az-opp-mini';
        card.innerHTML = `<div class="panel-title" style="color:${p.color};">${p.name} · ${p.score} pts</div>`;
        const miniWall = document.createElement('div');
        miniWall.className = 'az-wall-col';
        for (let r = 0; r < 5; r++) {
          const rowEl = document.createElement('div');
          rowEl.className = 'az-wall-row';
          for (let c = 0; c < 5; c++) {
            const placed = p.wall[r][c];
            rowEl.appendChild(this.makeTileImg(placed || getWallColorAt(r, c), { guide: !placed, sizePx: 18 }));
          }
          miniWall.appendChild(rowEl);
        }
        card.appendChild(miniWall);
        oppsWrap.appendChild(card);
      });
  }
}
