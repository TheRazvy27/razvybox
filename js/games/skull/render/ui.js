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
import { stepSkullBot } from '../engine/bot.js';
import { executeSkullValidatedAction } from '../engine/mp-dispatch.js';
import {
  createSkullState,
  getSkullAllowedActors,
  getTotalDiscsOnTable,
  hasUnflippedOwnDiscs,
  hydrateSkullClientState,
  sanitizeSkullStateForNetwork,
  SKL_PHASES,
} from '../engine/rules.js';
import { getCachedCoasterCanvas } from './ascii-coaster.js';

export class SkullUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'local';
    this.privacyCurtain = true;
    this.seed = '';
    this.glow = true;
    this.muted = false;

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
    this.curtainClearedKey = '';
    this.bidInput = 1;
    this.lastActiveKey = '';
    this.botTimer = null;

    this._unsubGfx = onGfxQualityChange(() => {
      if (this.state && this.mode === 'game') {
        const btn = this.root.querySelector('#skl-gfx');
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
        const pill = this.root.querySelector('#skl-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeSkullValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          this.renderGame();
          await this.mp.pushState(sanitizeSkullStateForNetwork(this.state), item.seq);
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        this.state = hydrateSkullClientState(data.publicState, data.privateState, this.mp.seatIndex);
        this.bidInput = Math.max(1, (this.state.currentBid || 0) + 1);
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
    const allowed = getSkullAllowedActors(this.state);
    const allowedHuman = allowed.find((id) => !this.state.players[id]?.isBot);
    if (allowedHuman !== undefined) return allowedHuman;
    const firstHuman = this.state.players.find((p) => !p.isBot && !p.eliminated);
    return firstHuman ? firstHuman.id : 0;
  }

  needsHotseatCurtain() {
    if (this.isMultiplayer || !this.privacyCurtain || !this.state) return false;
    if (this.state.phase === SKL_PHASES.ROUND_END || this.state.phase === SKL_PHASES.GAME_OVER) return false;
    const humans = this.state.players.filter((p) => !p.isBot && !p.eliminated);
    if (humans.length <= 1) return false;
    const allowed = getSkullAllowedActors(this.state);
    const activeHuman = allowed.find((id) => !this.state.players[id]?.isBot);
    if (activeHuman === undefined) return false;
    const key = `${this.state.round}:${this.state.phase}:${activeHuman}:${this.state.players[activeHuman].stack.length}`;
    return this.curtainClearedKey !== key;
  }

  renderSetup() {
    this.mode = 'local';
    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="skl-back-hub" class="btn btn-sm">← Back to Gamebox Hub</button>
            <span style="color:#f59e0b;font-weight:bold;">SKULL ASCII</span>
          </div>
          <header class="setup-header">
            <pre class="ascii-logo" style="color:#f59e0b;">
 ____  _  __ _   _  _     _     
/ ___|| |/ /| | | || |   | |    
\\___ \\| ' / | | | || |   | |    
 ___) | . \\ | |_| || |___| |___ 
|____/|_|\\_\\ \\___/ |_____|_____|
            </pre>
            <p class="subtitle">44×24 ASCII COASTER MEDALLIONS · PURE BLUFFING · 3–6 PLAYERS</p>
          </header>

          <div class="mode-switcher">
            <button id="skl-mode-local" class="btn btn-mode active">Local Game</button>
            <button id="skl-mode-host" class="btn btn-mode">Host Multiplayer Room</button>
          </div>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">PLAYERS (${this.setupPlayers.length}/6)</div>
              <div id="skl-players-list" class="players-list"></div>
              <button id="skl-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= 6 ? 'disabled' : ''}>+ Add Player</button>
            </div>
            <div class="panel">
              <div class="panel-title">OPTIONS</div>
              <label class="expansion-item" style="margin-bottom:10px;cursor:pointer;">
                <input type="checkbox" id="skl-curtain-toggle" ${this.privacyCurtain ? 'checked' : ''} />
                <span><strong>Hotseat Privacy Curtain</strong><br><small style="color:var(--text-dim);">Hides hand & stack between human turns</small></span>
              </label>
              <div class="option-row">
                <label>Seed (opt):</label>
                <input id="skl-seed" type="text" value="${this.seed}" placeholder="Random" />
              </div>
              <div id="skl-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="skl-start-btn" class="btn btn-primary btn-lg">▶ DEAL SKULL MATCH</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#skl-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#skl-mode-host').onclick = () => this.createHostLobby();
    this.root.querySelector('#skl-curtain-toggle').onchange = (e) => {
      this.privacyCurtain = e.target.checked;
    };
    this.root.querySelector('#skl-seed').oninput = (e) => {
      this.seed = e.target.value;
    };
    this.root.querySelector('#skl-add-player').onclick = () => {
      if (this.setupPlayers.length >= 6) return;
      const used = this.setupPlayers.map((p) => p.colorIndex);
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: getNextAvailableColorIndex(used),
      });
      this.renderSetup();
    };

    const listEl = this.root.querySelector('#skl-players-list');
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

    this.root.querySelector('#skl-start-btn').onclick = () => this.startLocalGame();
  }

  async createHostLobby() {
    try {
      await this.mp.fetchServerInfo();
      const hostName = this.setupPlayers[0]?.name || 'Host';
      const data = await this.mp.createRoom(hostName, 'skull');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#skl-setup-err');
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
            <button id="skl-leave-lobby" class="btn btn-sm">← Leave Room</button>
            <span style="color:#f59e0b;font-weight:bold;">SKULL LOBBY · ${lobby.roomCode}</span>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="skl-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="skl-copy-invite" class="btn btn-sm btn-primary">Copy Invite Link</button>
            </div>
          </div>
          <div class="panel">
            <div class="panel-title">SEATS (${lobby.seats.length}/6, Min 3)</div>
            <div id="skl-lobby-seats" class="players-list"></div>
            ${isHost && lobby.seats.length < 6 ? '<button id="skl-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="skl-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < 3 ? 'disabled' : ''}>▶ START MATCH</button>`
              : `<div class="subtitle">Waiting for Host to start the match (3–6 players)...</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#skl-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#skl-copy-invite').onclick = () => {
      navigator.clipboard?.writeText(inviteUrl);
    };
    if (isHost) {
      const addBotBtn = this.root.querySelector('#skl-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });
      this.root.querySelector('#skl-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return { name: s.name, isBot: !!s.isBot || !s.claimed, color: pal.color, colorName: pal.name };
        });
        this.state = createSkullState({ players });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeSkullStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#skl-lobby-seats');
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
    this.state = createSkullState({
      players,
      seed: Number.isFinite(seedNum) ? seedNum : null,
    });
    this.mode = 'game';
    this.bidInput = 1;
    this.renderGame();
    this.maybeScheduleBot();
  }

  maybeScheduleBot() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (!this.state || (this.isMultiplayer && this.mp.role !== 'host')) return;
    if (this.state.phase === SKL_PHASES.ROUND_END || this.state.phase === SKL_PHASES.GAME_OVER) return;

    const allowed = getSkullAllowedActors(this.state);
    const botSeat = allowed.find((id) => this.state.players[id]?.isBot);
    if (botSeat === undefined) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepSkullBot(this.state, botSeat)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeSkullStateForNetwork(this.state), this.mp.lastSeq);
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
    const ok = executeSkullValidatedAction(this.state, seat, { type, payload });
    if (ok) {
      this.bidInput = Math.max(1, (this.state.currentBid || 0) + 1);
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeSkullStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.renderGame();
      this.maybeScheduleBot();
    }
  }

  renderGame() {
    if (!this.state) return;
    const s = this.state;
    const mySeat = this.getMySeatIndex();
    const allowed = getSkullAllowedActors(s);
    const canAct = allowed.includes(mySeat);
    const activeKey = `${s.round}:${s.phase}:${allowed.join(',')}`;
    if (canAct && activeKey !== this.lastActiveKey && !this.muted) {
      playTurnChime();
    }
    this.lastActiveKey = activeKey;

    const curtainNeeded = this.needsHotseatCurtain();
    const myPlayer = s.players[mySeat] || s.players[0];
    const totalOnTable = getTotalDiscsOnTable(s);
    const minBid = s.phase === SKL_PHASES.BIDDING ? s.currentBid + 1 : 1;
    if (this.bidInput < minBid) this.bidInput = minBid;
    if (this.bidInput > Math.max(1, totalOnTable)) this.bidInput = Math.max(1, totalOnTable);

    const ownUnflipped = s.phase === SKL_PHASES.REVEAL && hasUnflippedOwnDiscs(s, mySeat);

    this.root.innerHTML = `
      <div class="sab-shell ${s.skullFlash ? 'skull-flash' : ''}">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#f59e0b;">SKULL</strong>
            <span>R${s.round} · ${s.phase.replace(/_/g, ' ')}</span>
            <span>Table Discs: <strong style="color:var(--accent);">${totalOnTable}</strong></span>
            ${s.currentBid > 0 ? `<span>Bid: <strong style="color:var(--gold);">${s.currentBid}</strong> (${s.flippedFlowers}/${s.currentBid})</span>` : ''}
            ${this.isMultiplayer ? `<span id="skl-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="skl-gfx" class="btn btn-sm">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="skl-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="skl-hub" class="btn btn-sm">Hub</button>
          </div>
        </header>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">
              <span>${s.lastActionText}</span>
            </div>

            <div id="skl-coasters-grid" class="skl-coasters-grid"></div>

            ${this.renderSkullActionBar(s, mySeat, myPlayer, canAct, totalOnTable, minBid, ownUnflipped)}
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">PLAYERS (2 PTS WINS)</div>
            <div class="ll-tracker-list">
              ${s.players.map((p) => `
                <div class="ll-tracker-row ${p.eliminated ? 'empty' : ''}">
                  <span style="color:${p.color};font-weight:bold;">${p.name} ${p.eliminated ? '(OUT)' : ''}</span>
                  <span>${'✿'.repeat(p.points)} (${p.pool.length} discs)</span>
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
              <p style="color:var(--text-dim);margin:10px 0;">Keep your Flower & Skull discs secret.</p>
              <button id="skl-reveal-curtain" class="btn btn-primary btn-lg">Reveal ${myPlayer.name}'s Mat</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    this.root.querySelector('#skl-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#skl-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#skl-hub').onclick = () => {
      if (this.botTimer) clearTimeout(this.botTimer);
      this.mp.stopPolling();
      if (this.onBackToHub) this.onBackToHub();
    };
    const revealBtn = this.root.querySelector('#skl-reveal-curtain');
    if (revealBtn) {
      revealBtn.onclick = () => {
        this.curtainClearedKey = `${s.round}:${s.phase}:${mySeat}:${myPlayer.stack.length}`;
        this.renderGame();
      };
    }

    // Render coaster mats
    const gridEl = this.root.querySelector('#skl-coasters-grid');
    s.players.forEach((p) => {
      const card = document.createElement('div');
      const isTurn = allowed.includes(p.id);
      const canFlipThis =
        canAct &&
        s.phase === SKL_PHASES.REVEAL &&
        !p.eliminated &&
        p.stack.some((d) => !d.revealed) &&
        (!ownUnflipped || p.id === mySeat);

      card.className = `skl-mat-card ${isTurn ? 'active' : ''} ${canFlipThis ? 'clickable' : ''} ${p.eliminated ? 'eliminated' : ''}`;
      card.style.borderColor = isTurn ? p.color : 'var(--border)';

      const hdr = document.createElement('div');
      hdr.className = 'skl-mat-hdr';
      hdr.innerHTML = `<span style="color:${p.color};font-weight:bold;">${p.name}</span><span>${p.points > 0 ? '🌹'.repeat(p.points) : ''} Stack: ${p.stack.length}</span>`;
      card.appendChild(hdr);

      // Determine coaster visual: top revealed disc, or BACK if any unrevealed, or EMPTY
      const topRevealed = [...p.stack].reverse().find((d) => d.revealed);
      const hasUnrevealed = p.stack.some((d) => !d.revealed);
      let kind = 'EMPTY';
      if (topRevealed) {
        kind = topRevealed.type;
      } else if (hasUnrevealed) {
        // Show owner's own top disc privately if they are viewing, else BACK
        kind = 'BACK';
      }

      const src = getCachedCoasterCanvas(kind, {
        hasRosePoint: p.points >= 1,
        playerColor: p.color,
        glow: this.glow,
      });
      const cvs = document.createElement('canvas');
      cvs.width = src.width;
      cvs.height = src.height;
      cvs.className = 'skl-coaster-canvas';
      cvs.getContext('2d').drawImage(src, 0, 0);
      card.appendChild(cvs);

      // Stack dots summary
      const dots = document.createElement('div');
      dots.className = 'skl-stack-dots';
      dots.innerHTML = p.stack.map((d) => {
        if (d.revealed) return d.type === 'SKULL' ? '<span style="color:#ef4444;">[☠]</span>' : '<span style="color:#4ade80;">[✿]</span>';
        if (p.id === mySeat && d.type !== 'HIDDEN') {
          return `<span style="color:#94a3b8;">[${d.type === 'SKULL' ? '☠?' : '✿?'}]</span>`;
        }
        return '<span style="color:#f59e0b;">[●]</span>';
      }).join(' ') || '<span style="color:var(--text-dim);">Empty Mat</span>';
      card.appendChild(dots);

      if (canFlipThis) {
        const hint = document.createElement('div');
        hint.className = 'skl-flip-hint';
        hint.textContent = p.id === mySeat ? '▶ FLIP YOUR TOP DISC' : '▶ FLIP TOP DISC';
        card.appendChild(hint);
        card.onclick = () => this.dispatchAction('REVEAL_DISC', { targetSeat: p.id });
      }

      gridEl.appendChild(card);
    });

    this.bindSkullActions(s, mySeat, totalOnTable, minBid);
  }

  renderSkullActionBar(s, mySeat, myPlayer, canAct, totalOnTable, minBid, ownUnflipped) {
    if (s.phase === SKL_PHASES.ROUND_END || s.phase === SKL_PHASES.GAME_OVER) {
      const isOver = s.phase === SKL_PHASES.GAME_OVER;
      const canNext = !this.isMultiplayer || this.mp.role === 'host';
      return `
        <div class="panel" style="border-color:var(--gold);margin-top:10px;">
          <div class="panel-title">${isOver ? 'MATCH COMPLETE!' : `ROUND ${s.round} COMPLETE`}</div>
          ${isOver
            ? `<button id="skl-play-again" class="btn btn-primary">Return to Setup</button>`
            : canNext
              ? `<button id="skl-next-round" class="btn btn-primary">▶ Start Next Round</button>`
              : `<span style="color:var(--text-dim);">Waiting for Host...</span>`}
        </div>
      `;
    }

    if (s.phase === SKL_PHASES.CHOOSE_OWN_DISCARD && canAct) {
      return `
        <div class="panel" style="border-color:#ef4444;margin-top:10px;">
          <div class="panel-title">HIT YOUR OWN SKULL — CHOOSE 1 DISC TO PERMANENTLY LOSE</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${myPlayer.pool.map((d, idx) => `
              <button class="btn ${d === 'SKULL' ? 'btn-danger' : ''} skl-discard-pool" data-idx="${idx}">
                Lose ${d}
              </button>
            `).join('')}
          </div>
        </div>
      `;
    }

    if (s.phase === SKL_PHASES.REVEAL) {
      return `
        <div class="panel" style="border-color:var(--accent);margin-top:10px;">
          ${canAct
            ? `<strong>${ownUnflipped ? 'Flip all of YOUR OWN discs first!' : `Click any opponent coaster to flip (${s.flippedFlowers}/${s.currentBid} Flowers).`}</strong>`
            : `<span>${s.players[s.challengerSeat]?.name} is revealing discs (${s.flippedFlowers}/${s.currentBid})...</span>`}
        </div>
      `;
    }

    if (!canAct) {
      return `<div class="panel" style="margin-top:10px;color:var(--text-dim);">Waiting for other players...</div>`;
    }

    const canPlace =
      (s.phase === SKL_PHASES.OPENING_PLACE || s.phase === SKL_PHASES.STACK_OR_BID) &&
      myPlayer.hand.length > 0;
    const canBid = s.phase === SKL_PHASES.STACK_OR_BID || s.phase === SKL_PHASES.BIDDING;

    return `
      <div class="panel skl-action-dock" style="margin-top:10px;">
        ${canPlace ? `
          <div style="margin-bottom:10px;">
            <div class="panel-title">${s.phase === SKL_PHASES.OPENING_PLACE ? 'PLACE 1 OPENING DISC FACE-DOWN' : 'ADD DISC TO STACK'}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              ${myPlayer.hand.includes('FLOWER') ? `<button id="skl-place-flower" class="btn btn-primary">✿ Place Flower (${myPlayer.hand.filter((d) => d === 'FLOWER').length})</button>` : ''}
              ${myPlayer.hand.includes('SKULL') ? `<button id="skl-place-skull" class="btn btn-danger">☠ Place Skull</button>` : ''}
            </div>
          </div>
        ` : ''}

        ${canBid ? `
          <div>
            <div class="panel-title">${s.phase === SKL_PHASES.STACK_OR_BID ? 'OR OPEN BIDDING' : `RAISE BID (CURRENT: ${s.currentBid}) OR PASS`}</div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <button id="skl-bid-minus" class="btn btn-sm">−</button>
              <strong id="skl-bid-val" style="min-width:28px;text-align:center;color:var(--gold);">${this.bidInput}</strong>
              <button id="skl-bid-plus" class="btn btn-sm">+</button>
              <button id="skl-bid-submit" class="btn btn-accent">${s.phase === SKL_PHASES.STACK_OR_BID ? 'Open Bid' : 'Raise Bid'}</button>
              ${s.phase === SKL_PHASES.BIDDING ? `<button id="skl-pass-bid" class="btn">Pass</button>` : ''}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  bindSkullActions(s, mySeat, totalOnTable, minBid) {
    const nextBtn = this.root.querySelector('#skl-next-round');
    if (nextBtn) nextBtn.onclick = () => this.dispatchAction('NEXT_ROUND', {});

    const againBtn = this.root.querySelector('#skl-play-again');
    if (againBtn) {
      againBtn.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }

    this.root.querySelectorAll('.skl-discard-pool').forEach((btn) => {
      btn.onclick = () => this.dispatchAction('DISCARD_OWN', { poolIndex: Number(btn.dataset.idx) });
    });

    const placeFlower = this.root.querySelector('#skl-place-flower');
    if (placeFlower) {
      placeFlower.onclick = () => {
        const type = s.phase === SKL_PHASES.OPENING_PLACE ? 'PLACE_OPENING' : 'STACK_DISC';
        this.dispatchAction(type, { discType: 'FLOWER' });
      };
    }
    const placeSkull = this.root.querySelector('#skl-place-skull');
    if (placeSkull) {
      placeSkull.onclick = () => {
        const type = s.phase === SKL_PHASES.OPENING_PLACE ? 'PLACE_OPENING' : 'STACK_DISC';
        this.dispatchAction(type, { discType: 'SKULL' });
      };
    }

    const bidMinus = this.root.querySelector('#skl-bid-minus');
    const bidPlus = this.root.querySelector('#skl-bid-plus');
    const bidVal = this.root.querySelector('#skl-bid-val');
    if (bidMinus) {
      bidMinus.onclick = () => {
        this.bidInput = Math.max(minBid, this.bidInput - 1);
        if (bidVal) bidVal.textContent = String(this.bidInput);
      };
    }
    if (bidPlus) {
      bidPlus.onclick = () => {
        this.bidInput = Math.min(Math.max(minBid, totalOnTable), this.bidInput + 1);
        if (bidVal) bidVal.textContent = String(this.bidInput);
      };
    }
    const bidSubmit = this.root.querySelector('#skl-bid-submit');
    if (bidSubmit) {
      bidSubmit.onclick = () => {
        const type = s.phase === SKL_PHASES.STACK_OR_BID ? 'OPEN_BID' : 'RAISE_BID';
        this.dispatchAction(type, { bid: this.bidInput });
      };
    }
    const passBtn = this.root.querySelector('#skl-pass-bid');
    if (passBtn) passBtn.onclick = () => this.dispatchAction('PASS_BID', {});
    void mySeat;
  }
}
