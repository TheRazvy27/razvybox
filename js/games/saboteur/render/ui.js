import { isUltraQuality, onGfxQualityChange, toggleGfxQuality } from '../../../core/ascii-atlas.js';
import { playTurnChime } from '../../../core/audio.js';
import {
  createColorSwatchPicker,
  getPreferredColorIndex,
  PLAYER_PALETTE,
  setPreferredColorIndex,
} from '../../../core/palette.js';
import { MultiplayerClient } from '../../../net/multiplayer.js';
import { ROLE_META } from '../data/cards.js';
import { stepSaboteurBot } from '../engine/bot.js';
import { executeSaboteurValidatedAction, getSaboteurActiveSeatIndex } from '../engine/mp-dispatch.js';
import {
  createSaboteurState,
  hydrateSaboteurClientState,
  passAndDiscard,
  pickGoldCard,
  playActionCard,
  playPathCard,
  resolveTheft,
  SAB_PHASES,
  sanitizeSaboteurStateForNetwork,
  selfCleanse,
  startNextRound,
} from '../engine/rules.js';
import { getCachedMineCardCanvas } from './ascii-mine.js';
import { MineViewport } from './mine-viewport.js';

export class SaboteurUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'local';
    this.saboteur2 = false;
    this.privacyCurtain = true;
    this.seed = '';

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
    this.selectedCardIndex = null;
    this.multiSelectedIndices = new Set();
    this.multiMode = null; // null | 'DISCARD' | 'CLEANSE'
    this.activeRot = 0;
    this.roleRevealed = false;
    this.curtainClearedForTurn = false;
    this.muted = false;
    this.lastActiveSeat = -1;
    this.viewport = null;
    this.botTimer = null;
    this._keyHandler = null;
    this._unsubGfx = onGfxQualityChange(() => {
      if (this.state && this.mode === 'game') {
        const btn = this.root.querySelector('#sab-gfx');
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
        const pill = this.root.querySelector('#sab-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeSaboteurValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          this.mp.saveHostState('saboteur', this.state);
          this.renderGame();
          await this.mp.pushState(sanitizeSaboteurStateForNetwork(this.state), item.seq);
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        const hydrated = hydrateSaboteurClientState(data.publicState, data.privateState);
        if (!this.viewport) {
          this.startMatch(hydrated, true);
        } else {
          this.state = hydrated;
          this.renderGame();
        }
      },
    };

    if (opts.prejoinedLobby) {
      if (this.mp.role === 'host' && opts.prejoinedLobby.status === 'PLAYING') {
        const savedHost = this.mp.loadHostState('saboteur');
        if (savedHost && savedHost.state) {
          if (typeof savedHost.version === 'number') this.mp.version = savedHost.version;
          if (typeof savedHost.lastSeq === 'number') this.mp.lastSeq = savedHost.lastSeq;
          this.startMatch(savedHost.state, true);
        } else {
          this.renderLobby(opts.prejoinedLobby);
        }
      } else {
        this.renderLobby(opts.prejoinedLobby);
      }
    } else {
      this.mp.fetchServerInfo();
      this.renderSetup();
    }
  }

  destroy() {
    if (this.botTimer) clearTimeout(this.botTimer);
    this.mp.stopPolling();
    if (this.viewport) this.viewport.destroy();
    if (this._unsubGfx) {
      this._unsubGfx();
      this._unsubGfx = null;
    }
    if (this._keyHandler) {
      window.removeEventListener('keydown', this._keyHandler);
      this._keyHandler = null;
    }
    this.root.innerHTML = '';
  }

  getLocalSeatIndex() {
    if (this.isMultiplayer) return this.mp.seatIndex;
    if (!this.state) return 0;
    return this.state.currentPlayerIndex;
  }

  isLocalPlayersTurn() {
    if (!this.state || this.state.phase === SAB_PHASES.GAME_OVER) return false;
    const active = getSaboteurActiveSeatIndex(this.state);
    if (this.isMultiplayer) return active === this.mp.seatIndex;
    if (this.state.phase === SAB_PHASES.ROUND_END) return true;
    return !this.state.players[active]?.isBot;
  }

  renderSetup() {
    this.mode = 'local';
    const minP = this.saboteur2 ? 2 : 3;
    const maxP = this.saboteur2 ? 12 : 10;
    while (this.setupPlayers.length < minP) {
      const idx = this.setupPlayers.length;
      this.setupPlayers.push({ name: `Bot ${idx + 1}`, isBot: true, colorIndex: idx % PLAYER_PALETTE.length });
    }
    if (this.setupPlayers.length > maxP) this.setupPlayers.length = maxP;

    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <button id="sab-back-hub" class="btn btn-sm">← Back to Gamebox Hub</button>
            <span style="color:var(--gold);font-weight:bold;">SABOTEUR &amp; SABOTEUR 2</span>
          </div>
          <div class="mode-switcher">
            <button id="sab-mode-local" class="btn btn-mode active">Local Game</button>
            <button id="sab-mode-host" class="btn btn-mode">Host Multiplayer Room</button>
          </div>
          <div class="setup-grid">
            <section class="panel">
              <div class="panel-title">PLAYERS (${minP}–${maxP})</div>
              <div id="sab-player-list" class="player-list"></div>
              <div class="player-controls">
                <button id="sab-add-p" class="btn">+ Add Player</button>
                <button id="sab-rem-p" class="btn">- Remove Player</button>
              </div>
            </section>
            <section class="panel">
              <div class="panel-title">OPTIONS &amp; EXPANSION</div>
              <label class="check-row"><input id="sab-opt-s2" type="checkbox" ${this.saboteur2 ? 'checked' : ''}/> Enable Saboteur 2 Expansion (2–12p, Bridges, Doors, Crystals, Roles)</label>
              <label class="check-row"><input id="sab-opt-curtain" type="checkbox" ${this.privacyCurtain ? 'checked' : ''}/> Allow Local Pass-and-Play Privacy Curtain</label>
              <div class="option-row" style="margin-top:10px;">
                <label>Seed:</label>
                <input id="sab-seed" type="text" value="${this.seed}" placeholder="Random" />
              </div>
            </section>
          </div>
          <div class="setup-actions">
            <button id="sab-start-btn" class="btn btn-primary">▶ START SABOTEUR MATCH</button>
          </div>
        </div>
      </div>
    `;

    const listEl = this.root.querySelector('#sab-player-list');
    this.setupPlayers.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'player-row';
      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.backgroundColor = PLAYER_PALETTE[p.colorIndex % PLAYER_PALETTE.length].color;
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = p.name;
      inp.addEventListener('input', () => { p.name = inp.value; });
      const tog = document.createElement('button');
      tog.className = 'btn btn-sm';
      tog.textContent = p.isBot ? 'AI Bot' : 'Human';
      tog.addEventListener('click', () => {
        p.isBot = !p.isBot;
        tog.textContent = p.isBot ? 'AI Bot' : 'Human';
      });
      const sw = createColorSwatchPicker({
        selectedIndex: p.colorIndex,
        players: this.setupPlayers,
        selfIndex: idx,
        allowSwap: true,
        onSelect: (newIdx, otherIdx) => {
          if (otherIdx !== -1) this.setupPlayers[otherIdx].colorIndex = p.colorIndex;
          p.colorIndex = newIdx;
          if (idx === 0) setPreferredColorIndex(newIdx);
          this.renderSetup();
        },
      });
      row.append(dot, inp, tog, sw);
      listEl.appendChild(row);
    });

    this.root.querySelector('#sab-back-hub').onclick = () => {
      this.destroy();
      this.onBackToHub?.();
    };
    this.root.querySelector('#sab-opt-s2').onchange = (e) => {
      this.saboteur2 = e.target.checked;
      this.renderSetup();
    };
    this.root.querySelector('#sab-opt-curtain').onchange = (e) => {
      this.privacyCurtain = e.target.checked;
    };
    this.root.querySelector('#sab-add-p').onclick = () => {
      if (this.setupPlayers.length >= maxP) return;
      const idx = this.setupPlayers.length;
      this.setupPlayers.push({ name: `Bot ${idx + 1}`, isBot: true, colorIndex: idx % PLAYER_PALETTE.length });
      this.renderSetup();
    };
    this.root.querySelector('#sab-rem-p').onclick = () => {
      if (this.setupPlayers.length <= minP) return;
      this.setupPlayers.pop();
      this.renderSetup();
    };
    this.root.querySelector('#sab-mode-host').onclick = async () => {
      if (!this.mp.serverInfo) await this.mp.fetchServerInfo();
      if (!this.mp.serverInfo) {
        alert('Multiplayer requires running server.py.');
        return;
      }
      await this.mp.createRoom(this.setupPlayers[0].name || 'Host', 'saboteur');
      this.mode = 'lobby';
      this.renderLobby(this.mp.lobby);
    };
    this.root.querySelector('#sab-start-btn').onclick = () => {
      this.seed = this.root.querySelector('#sab-seed').value.trim();
      const st = createSaboteurState({
        seed: this.seed || String(Math.floor(Math.random() * 999999)),
        saboteur2: this.saboteur2,
        privacyCurtain: this.privacyCurtain,
        players: this.setupPlayers,
      });
      this.startMatch(st, false);
    };
  }

  renderLobby(lobby) {
    if (!lobby) return;
    this.mode = 'lobby';
    const isHost = this.mp.role === 'host';
    const s2 = Boolean(lobby.config?.saboteur2);
    const minP = s2 ? 2 : 3;
    const maxP = s2 ? 12 : 10;
    const inviteUrl = this.mp.getInviteUrl(false);

    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div class="panel lobby-panel">
            <div class="lobby-header">
              <div>
                <span class="panel-title" style="border:none;">SABOTEUR LOBBY</span>
                <span class="room-badge">ROOM: ${lobby.roomCode}</span>
              </div>
              <div class="lobby-invite-actions">
                <button id="sab-copy-inv" class="btn btn-sm btn-accent">Copy Invite Link</button>
                <button id="sab-leave-lobby" class="btn btn-sm">✕ Leave</button>
              </div>
            </div>
            <div class="invite-url-box">Invite Link: ${inviteUrl}</div>
            <label class="check-row"><input id="sab-lobby-s2" type="checkbox" ${s2 ? 'checked' : ''} ${isHost ? '' : 'disabled'}/> Saboteur 2 Expansion (2–12 Players)</label>
            <div id="sab-lobby-seats" class="lobby-seats" style="margin-top:8px;"></div>
            ${isHost ? `
              <div class="player-controls">
                <button id="sab-lob-add" class="btn btn-sm">+ Add Seat</button>
                <button id="sab-lob-rem" class="btn btn-sm">- Remove Seat</button>
              </div>
              <div class="setup-actions">
                <button id="sab-lob-start" class="btn btn-primary">▶ START SABOTEUR MATCH</button>
              </div>
            ` : `<p style="color:var(--muted);text-align:center;margin-top:12px;">Waiting for Host to start the match...</p>`}
          </div>
        </div>
      </div>
    `;

    const seatsEl = this.root.querySelector('#sab-lobby-seats');
    for (const s of lobby.seats) {
      const row = document.createElement('div');
      row.className = 'lobby-seat-row';
      const dot = document.createElement('span');
      dot.className = `presence-dot ${s.connected ? 'online' : 'offline'}`;
      const isMine = s.seatIndex === this.mp.seatIndex;
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.value = s.name;
      inp.disabled = !(isMine || isHost);
      inp.style.flex = '1';
      inp.onchange = () => {
        if (isHost) this.mp.updateLobby({ seatUpdate: { seatIndex: s.seatIndex, name: inp.value } });
        else if (isMine) this.mp.updateLobby({ name: inp.value });
      };
      row.append(dot, inp);
      if (isMine || (isHost && (s.isBot || !s.claimed))) {
        row.appendChild(createColorSwatchPicker({
          selectedIndex: s.colorIndex,
          players: lobby.seats,
          selfIndex: s.seatIndex,
          allowSwap: isHost,
          onSelect: (cIdx) => {
            if (isMine) setPreferredColorIndex(cIdx);
            if (isHost) this.mp.updateLobby({ seatUpdate: { seatIndex: s.seatIndex, colorIndex: cIdx } });
            else this.mp.updateLobby({ colorIndex: cIdx });
          },
        }));
      }
      if (isHost && s.seatIndex > 0) {
        const b = document.createElement('button');
        b.className = 'btn btn-sm';
        b.textContent = s.isBot ? 'AI Bot' : 'Human Seat';
        b.onclick = () => this.mp.updateLobby({ seatUpdate: { seatIndex: s.seatIndex, isBot: !s.isBot } });
        row.appendChild(b);
      }
      seatsEl.appendChild(row);
    }

    this.root.querySelector('#sab-copy-inv').onclick = async () => {
      try { await navigator.clipboard.writeText(inviteUrl); } catch { window.prompt('Copy:', inviteUrl); }
    };
    this.root.querySelector('#sab-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.destroy();
      this.onBackToHub?.();
    };
    if (isHost) {
      this.root.querySelector('#sab-lobby-s2').onchange = (e) => {
        this.mp.updateLobby({ config: { ...lobby.config, saboteur2: e.target.checked } });
      };
      this.root.querySelector('#sab-lob-add').onclick = () => {
        this.mp.updateLobby({ seatCount: Math.min(maxP, lobby.seats.length + 1) });
      };
      this.root.querySelector('#sab-lob-rem').onclick = () => {
        this.mp.updateLobby({ seatCount: Math.max(minP, lobby.seats.length - 1) });
      };
      this.root.querySelector('#sab-lob-start').onclick = async () => {
        const st = createSaboteurState({
          seed: lobby.config?.seed || String(Math.floor(Math.random() * 999999)),
          saboteur2: Boolean(lobby.config?.saboteur2),
          privacyCurtain: false,
          players: lobby.seats.map((s) => ({ name: s.name, isBot: s.isBot, colorIndex: s.colorIndex })),
        });
        await this.mp.startMatch(sanitizeSaboteurStateForNetwork(st));
        this.mp.saveHostState('saboteur', st);
        this.startMatch(st, true);
      };
    }
  }

  startMatch(state, isMultiplayer) {
    this.state = state;
    this.isMultiplayer = isMultiplayer;
    this.mode = 'game';
    this.selectedCardIndex = null;
    this.multiSelectedIndices.clear();
    this.multiMode = null;
    this.activeRot = 0;
    this.lastActiveSeat = -1;
    this.curtainClearedForTurn = false;

    this.root.innerHTML = `
      <div class="sab-root">
        <div class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;">
            <span id="sab-turn-badge" class="mob-turn-pill">R1</span>
            <span id="sab-deck-badge" class="deck-counter">Deck: 0</span>
          </div>
          <button id="sab-role-pill" class="sab-role-pill">MY SECRET ROLE (Tap)</button>
          <div style="display:flex;gap:4px;">
            ${isMultiplayer ? '<span id="sab-conn-pill" class="mp-status-pill" style="position:static;">Connected</span>' : ''}
            <button id="sab-recenter" class="btn btn-sm" title="Recenter">⌖</button>
            <button id="sab-gfx" class="btn btn-sm" title="Toggle 1x / 2x Quality">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="sab-glow" class="btn btn-sm">Glow</button>
            <button id="sab-exit" class="btn btn-sm">Hub</button>
          </div>
        </div>
        <div id="sab-player-strip" class="sab-player-strip"></div>
        <div class="sab-main">
          <canvas id="sab-mine-canvas"></canvas>
          <div id="sab-log-toast" class="sab-log-toast"></div>
        </div>
        <div id="sab-hand-dock" class="sab-hand-dock"></div>
        <div id="sab-overlay-slot"></div>
      </div>
    `;

    this.viewport = new MineViewport(this.root.querySelector('#sab-mine-canvas'), {
      onPlacePath: (x, y, rot) => this._doPlacePath(x, y, rot),
      onMapGoal: (goalIdx) => this._doPlayAction({ goalIndex: goalIdx }),
      onRockfall: (x, y) => this._doPlayAction({ x, y }),
      onSelectGhost: () => this.renderHandDock(),
      onSnapRotation: (rot) => {
        this.activeRot = rot;
        this.renderGame();
      },
    });
    this.viewport.startLoop();

    this.root.querySelector('#sab-role-pill').onclick = () => {
      this.roleRevealed = !this.roleRevealed;
      this._updateRolePill();
    };
    this.root.querySelector('#sab-recenter').onclick = () => this.viewport.centerOnMine();
    this.root.querySelector('#sab-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#sab-glow').onclick = () => {
      this.viewport.glowMode = !this.viewport.glowMode;
      this.renderHandDock();
    };
    this.root.querySelector('#sab-exit').onclick = () => {
      if (this.isMultiplayer) this.mp.clearSession();
      this.destroy();
      this.onBackToHub?.();
    };

    this._keyHandler = (e) => {
      if (e.key.toLowerCase() === 'r') {
        this.activeRot = this.activeRot === 0 ? 2 : 0;
        this.renderGame();
      }
    };
    window.addEventListener('keydown', this._keyHandler);

    this.renderGame();
    if (!isMultiplayer) this._scheduleBotIfNeeded();
  }

  _dispatch(type, payload, localFn) {
    if (!this.isLocalPlayersTurn()) return;
    this.selectedCardIndex = null;
    this.multiSelectedIndices.clear();
    this.multiMode = null;
    this.curtainClearedForTurn = false;

    if (this.isMultiplayer) {
      if (this.mp.role === 'host') {
        if (executeSaboteurValidatedAction(this.state, 0, { type, payload })) {
          this.mp.saveHostState('saboteur', this.state);
          this.mp.pushState(sanitizeSaboteurStateForNetwork(this.state), this.mp.lastSeq);
          this.renderGame();
        }
      } else {
        this.mp.submitAction(type, payload);
      }
      return;
    }

    if (localFn()) {
      this.renderGame();
      this._scheduleBotIfNeeded();
    }
  }

  _doPlacePath(x, y, rot) {
    const idx = this.selectedCardIndex;
    if (idx === null) return;
    this._dispatch('PLAY_PATH', { cardIndex: idx, x, y, rot }, () =>
      playPathCard(this.state, this.state.currentPlayerIndex, idx, x, y, rot)
    );
  }

  _doPlayAction(target) {
    const idx = this.selectedCardIndex;
    if (idx === null) return;
    this._dispatch('PLAY_ACTION', { cardIndex: idx, target }, () =>
      playActionCard(this.state, this.state.currentPlayerIndex, idx, target)
    );
  }

  _scheduleBotIfNeeded() {
    if (this.isMultiplayer || !this.state || this.state.phase === SAB_PHASES.GAME_OVER) return;
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.state.phase === SAB_PHASES.ROUND_END) return;
    const p = this.state.players[this.state.currentPlayerIndex];
    if (!p || !p.isBot) return;

    this.botTimer = setTimeout(() => {
      if (!this.state) return;
      if (stepSaboteurBot(this.state)) {
        this.renderGame();
        this._scheduleBotIfNeeded();
      }
    }, 180);
  }

  renderGame() {
    const s = this.state;
    if (!s) return;

    const localSeat = this.getLocalSeatIndex();
    const isMyTurn = this.isLocalPlayersTurn();
    if (this.isMultiplayer && isMyTurn && this.lastActiveSeat !== s.currentPlayerIndex && !this.muted) {
      playTurnChime();
    }
    this.lastActiveSeat = s.currentPlayerIndex;

    const activeP = s.players[s.currentPlayerIndex];
    const badge = this.root.querySelector('#sab-turn-badge');
    badge.textContent =
      s.phase === SAB_PHASES.GAME_OVER
        ? 'GAME OVER'
        : this.isMultiplayer && !isMyTurn
          ? `R${s.round}/${s.maxRounds} · Wait: ${activeP?.name}`
          : `R${s.round}/${s.maxRounds} · ${activeP?.name}${this.isMultiplayer ? ' (YOUR TURN)' : ''}`;
    badge.classList.toggle('your-turn', isMyTurn);
    badge.style.borderLeftColor = activeP?.color || '#38bdf8';

    const rem = s.remainingDeck !== undefined ? s.remainingDeck : s.drawDeck.length;
    this.root.querySelector('#sab-deck-badge').textContent = `Deck: ${rem}`;
    this.root.querySelector('#sab-log-toast').textContent = s.historyLog[s.historyLog.length - 1] || '';

    this._updateRolePill();
    this.renderPlayerStrip();
    this.renderHandDock();
    this.renderOverlays();

    const localPlayer = s.players[localSeat];
    const selectedCard =
      this.selectedCardIndex !== null && localPlayer ? localPlayer.hand[this.selectedCardIndex] || null : null;
    this.viewport.setState(s, localSeat, selectedCard, this.activeRot, !isMyTurn || s.phase !== SAB_PHASES.PLAY_TURN);
  }

  _updateRolePill() {
    const pill = this.root.querySelector('#sab-role-pill');
    const localPlayer = this.state?.players[this.getLocalSeatIndex()];
    if (!localPlayer || !localPlayer.role) {
      pill.textContent = 'SPECTATOR';
      return;
    }
    if (this.roleRevealed || this.isMultiplayer) {
      const meta = ROLE_META[localPlayer.role] || { name: localPlayer.role, color: '#facc15' };
      pill.textContent = `ROLE: ${meta.name}`;
      pill.style.borderColor = meta.color;
      pill.style.color = meta.color;
    } else {
      pill.textContent = 'MY SECRET ROLE (Tap to Peek)';
      pill.style.borderColor = '#facc15';
      pill.style.color = '#facc15';
    }
  }

  renderPlayerStrip() {
    const strip = this.root.querySelector('#sab-player-strip');
    strip.innerHTML = '';
    const s = this.state;
    const localPlayer = s.players[this.getLocalSeatIndex()];
    const selectedCard =
      this.selectedCardIndex !== null && localPlayer ? localPlayer.hand[this.selectedCardIndex] : null;
    const isPlayerTargetAction =
      selectedCard &&
      selectedCard.kind === 'ACTION' &&
      ['BREAK_TOOL', 'FIX_TOOL', 'HANDS_OFF', 'TRAPPED', 'FREE', 'SWAP_HAND', 'INSPECTION', 'SWAP_HATS'].includes(
        selectedCard.actionType
      );

    for (const p of s.players) {
      const chip = document.createElement('div');
      chip.className = `sab-player-chip${p.id === s.currentPlayerIndex ? ' active' : ''}`;
      const handCount = p.handCount !== undefined ? p.handCount : p.hand.length;
      const icons = [
        p.brokenTools.includes('PICKAXE') ? '⛏❌' : '',
        p.brokenTools.includes('LANTERN') ? '☀❌' : '',
        p.brokenTools.includes('CART') ? '🛒❌' : '',
        p.trapped ? '🔒TRAP' : '',
        p.theftCount > 0 ? `💰THEFT×${p.theftCount}` : '',
      ].filter(Boolean).join(' ');

      const knownRole = localPlayer?.knownRoles?.[p.id] || p.revealedRole;
      const roleTag = knownRole ? ` [${ROLE_META[knownRole]?.name || knownRole}]` : '';

      const showConvertBot = this.isMultiplayer && this.mp.role === 'host' && p.id !== 0 && !p.isBot;
      chip.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;font-weight:bold;">
          <span style="color:${p.color}">■ ${p.name}${roleTag}</span>
          <span style="display:flex;align-items:center;gap:4px;">
            <span style="color:#facc15">${p.gold}G</span>
            ${showConvertBot ? `<button class="btn btn-sm sab-bot-seat-btn" data-seat="${p.id}" style="padding:1px 4px;font-size:9px;min-height:18px;" title="Convert stuck seat to AI Bot">→Bot</button>` : ''}
          </span>
        </div>
        <div style="color:#94a3b8;font-size:10px;">Cards: ${handCount} ${icons}</div>
      `;
      const botBtn = chip.querySelector('.sab-bot-seat-btn');
      if (botBtn) {
        botBtn.onclick = (ev) => {
          ev.stopPropagation();
          p.isBot = true;
          if (!p.name.includes('(Bot)')) p.name = `${p.name} (Bot)`;
          let guard = 0;
          while (
            this.state.phase !== SAB_PHASES.GAME_OVER &&
            this.state.phase !== SAB_PHASES.ROUND_END &&
            guard < 120
          ) {
            const activeIdx = getSaboteurActiveSeatIndex(this.state);
            const activePlayer = this.state.players[activeIdx];
            if (!activePlayer || !activePlayer.isBot) break;
            if (!stepSaboteurBot(this.state)) break;
            guard++;
          }
          this.mp.saveHostState('saboteur', this.state);
          this.mp.pushState(sanitizeSaboteurStateForNetwork(this.state), this.mp.lastSeq);
          this.renderGame();
        };
      }

      if (isPlayerTargetAction && this.isLocalPlayersTurn()) {
        chip.classList.add('targetable');
        chip.onclick = () => this._doPlayAction({ targetSeat: p.id });
      }
      strip.appendChild(chip);
    }
  }

  renderHandDock() {
    const dock = this.root.querySelector('#sab-hand-dock');
    dock.innerHTML = '';
    const s = this.state;
    const localSeat = this.getLocalSeatIndex();
    const player = s.players[localSeat];

    if (!player || s.phase !== SAB_PHASES.PLAY_TURN) return;
    if (!this.isLocalPlayersTurn()) {
      const w = document.createElement('div');
      w.style.color = '#94a3b8';
      w.textContent = `Waiting for ${s.players[s.currentPlayerIndex]?.name}...`;
      dock.appendChild(w);
      return;
    }

    const ctrl = document.createElement('div');
    ctrl.className = 'sab-hand-controls';

    const selectedCard = this.selectedCardIndex !== null ? player.hand[this.selectedCardIndex] : null;
    if (selectedCard && selectedCard.kind === 'PATH') {
      const flipBtn = document.createElement('button');
      flipBtn.className = 'btn btn-sm';
      flipBtn.textContent = `↻ Flip 180° (${this.activeRot * 90}°) [R]`;
      flipBtn.onclick = () => {
        this.activeRot = this.activeRot === 0 ? 2 : 0;
        this.renderGame();
      };
      ctrl.appendChild(flipBtn);

      if (this.viewport?.selectedGhost) {
        const placeBtn = document.createElement('button');
        placeBtn.className = 'btn btn-sm btn-primary';
        placeBtn.textContent = '✓ Place';
        placeBtn.onclick = () => this.viewport.confirmSelectedGhost();
        ctrl.appendChild(placeBtn);
      }
    }

    if (selectedCard && selectedCard.kind === 'ACTION' && selectedCard.actionType === 'THEFT') {
      const theftBtn = document.createElement('button');
      theftBtn.className = 'btn btn-sm btn-primary';
      theftBtn.textContent = 'Play Theft on Self';
      theftBtn.onclick = () => this._doPlayAction({});
      ctrl.appendChild(theftBtn);
    }

    const discBtn = document.createElement('button');
    discBtn.className = `btn btn-sm${this.multiMode === 'DISCARD' ? ' active' : ''}`;
    discBtn.textContent =
      this.multiMode === 'DISCARD'
        ? `Confirm Discard (${this.multiSelectedIndices.size}/${s.saboteur2 ? '1-3' : '1'})`
        : s.saboteur2
          ? 'Pass & Discard 1–3'
          : 'Pass & Discard 1';
    discBtn.onclick = () => {
      if (this.multiMode === 'DISCARD') {
        if (this.multiSelectedIndices.size > 0) {
          const indices = Array.from(this.multiSelectedIndices);
          this._dispatch('PASS_DISCARD', { cardIndices: indices }, () =>
            passAndDiscard(this.state, localSeat, indices)
          );
        } else {
          this.multiMode = null;
          this.renderHandDock();
        }
      } else {
        this.multiMode = 'DISCARD';
        this.selectedCardIndex = null;
        this.multiSelectedIndices.clear();
        this.renderHandDock();
      }
    };
    ctrl.appendChild(discBtn);

    if (s.saboteur2 && (player.brokenTools.length > 0 || player.trapped) && player.hand.length >= 2) {
      const clBtn = document.createElement('button');
      clBtn.className = `btn btn-sm btn-accent${this.multiMode === 'CLEANSE' ? ' active' : ''}`;
      clBtn.textContent =
        this.multiMode === 'CLEANSE'
          ? `Confirm 2-Card Cleanse (${this.multiSelectedIndices.size}/2)`
          : '2-Card Cleanse';
      clBtn.onclick = () => {
        if (this.multiMode === 'CLEANSE' && this.multiSelectedIndices.size === 2) {
          const penalty = player.trapped ? 'TRAPPED' : player.brokenTools[0];
          const indices = Array.from(this.multiSelectedIndices);
          this._dispatch('SELF_CLEANSE', { cardIndices: indices, penalty }, () =>
            selfCleanse(this.state, localSeat, indices, penalty)
          );
        } else {
          this.multiMode = this.multiMode === 'CLEANSE' ? null : 'CLEANSE';
          this.selectedCardIndex = null;
          this.multiSelectedIndices.clear();
          this.renderHandDock();
        }
      };
      ctrl.appendChild(clBtn);
    }

    dock.appendChild(ctrl);

    const cardsRow = document.createElement('div');
    cardsRow.className = 'sab-hand-cards';
    player.hand.forEach((c, idx) => {
      const btn = document.createElement('button');
      const isSel = this.selectedCardIndex === idx;
      const isMulti = this.multiSelectedIndices.has(idx);
      btn.className = `sab-card-btn${isSel ? ' selected' : ''}${isMulti ? ' multi-selected' : ''}`;

      if (c.kind === 'PATH') {
        const cvs = document.createElement('canvas');
        cvs.className = 'sab-card-thumb';
        cvs.width = 96;
        cvs.height = 132;
        const ctx = cvs.getContext('2d');
        const bmp = getCachedMineCardCanvas(c, isSel ? this.activeRot : 0, this.viewport?.glowMode, 1);
        ctx.drawImage(bmp, 0, 0, 96, 132);
        btn.appendChild(cvs);
      } else {
        const box = document.createElement('div');
        box.className = 'sab-action-icon';
        box.textContent = c.actionType.slice(0, 4);
        btn.appendChild(box);
      }
      const lbl = document.createElement('span');
      lbl.textContent = c.label;
      btn.appendChild(lbl);

      btn.onclick = () => {
        if (this.multiMode) {
          if (this.multiSelectedIndices.has(idx)) this.multiSelectedIndices.delete(idx);
          else {
            const maxSel = this.multiMode === 'CLEANSE' ? 2 : s.saboteur2 ? 3 : 1;
            if (this.multiSelectedIndices.size < maxSel) this.multiSelectedIndices.add(idx);
          }
          this.renderHandDock();
        } else {
          this.selectedCardIndex = this.selectedCardIndex === idx ? null : idx;
          this.renderGame();
        }
      };
      cardsRow.appendChild(btn);
    });
    dock.appendChild(cardsRow);
  }

  renderOverlays() {
    const slot = this.root.querySelector('#sab-overlay-slot');
    slot.innerHTML = '';
    const s = this.state;

    // Pass-and-Play Privacy Curtain for local >1 human games
    const humanCount = s.players.filter((p) => !p.isBot).length;
    if (!this.isMultiplayer && s.privacyCurtain && humanCount > 1 && !this.curtainClearedForTurn && s.phase === SAB_PHASES.PLAY_TURN) {
      const p = s.players[s.currentPlayerIndex];
      if (!p.isBot) {
        const ov = document.createElement('div');
        ov.className = 'sab-overlay';
        ov.innerHTML = `
          <div class="sab-overlay-card">
            <h3 style="color:${p.color};">Pass device to ${p.name}</h3>
            <p style="color:var(--muted);">Tap below when ready to reveal your secret hand &amp; role.</p>
            <button id="sab-clear-curtain" class="btn btn-primary">Reveal Hand &amp; Role</button>
          </div>
        `;
        ov.querySelector('#sab-clear-curtain').onclick = () => {
          this.curtainClearedForTurn = true;
          this.renderOverlays();
        };
        slot.appendChild(ov);
        return;
      }
    }

    if (s.phase === SAB_PHASES.GOLD_DRAFT && this.isLocalPlayersTurn()) {
      const ov = document.createElement('div');
      ov.className = 'sab-overlay';
      ov.innerHTML = `<div class="sab-overlay-card"><h3 style="color:var(--gold);">Draft 1 Gold Nugget Card</h3><div id="sab-gold-picks" style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px;"></div></div>`;
      const row = ov.querySelector('#sab-gold-picks');
      s.goldDraftPool.forEach((g, idx) => {
        const b = document.createElement('button');
        b.className = 'btn btn-accent';
        b.textContent = `${g.value} Gold`;
        b.onclick = () => this._dispatch('PICK_GOLD', { goldCardIndex: idx }, () => pickGoldCard(s, s.currentPlayerIndex, idx));
        row.appendChild(b);
      });
      slot.appendChild(ov);
    } else if (s.phase === SAB_PHASES.THEFT_RESOLUTION && this.isLocalPlayersTurn()) {
      const ov = document.createElement('div');
      ov.className = 'sab-overlay';
      ov.innerHTML = `<div class="sab-overlay-card"><h3 style="color:var(--gold);">Theft Resolution: Pick Victim (-1 GP)</h3><div id="sab-theft-picks" style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:12px;"></div></div>`;
      const row = ov.querySelector('#sab-theft-picks');
      for (const p of s.players) {
        if (p.id === s.currentPlayerIndex || p.gold < 1) continue;
        const b = document.createElement('button');
        b.className = 'btn';
        b.textContent = `${p.name} (${p.gold}G)`;
        b.onclick = () => this._dispatch('RESOLVE_THEFT', { victimSeat: p.id }, () => resolveTheft(s, s.currentPlayerIndex, p.id));
        row.appendChild(b);
      }
      slot.appendChild(ov);
    } else if (s.phase === SAB_PHASES.ROUND_END) {
      const ov = document.createElement('div');
      ov.className = 'sab-overlay';
      const isHostOrLocal = !this.isMultiplayer || this.mp.role === 'host';
      ov.innerHTML = `
        <div class="sab-overlay-card">
          <h3 style="color:var(--gold);">Round ${s.round} Complete!</h3>
          <p>${s.roundOutcome?.winnerTeam || ''} won this round.</p>
          <div style="text-align:left;margin:12px 0;font-size:12px;">
            ${s.players.map((p) => `<div><span style="color:${p.color}">${p.name}</span> (${ROLE_META[p.role || p.revealedRole]?.name || p.role || ''}): <b>${p.gold} Gold</b></div>`).join('')}
          </div>
          ${isHostOrLocal ? '<button id="sab-next-round" class="btn btn-primary">▶ Start Next Round</button>' : '<p style="color:var(--muted);">Waiting for Host to start next round...</p>'}
        </div>
      `;
      const nr = ov.querySelector('#sab-next-round');
      if (nr) {
        nr.onclick = () => this._dispatch('NEXT_ROUND', {}, () => startNextRound(s));
      }
      slot.appendChild(ov);
    }
  }
}
