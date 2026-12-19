import { getGfxQuality, isUltraQuality, onGfxQualityChange, toggleGfxQuality } from '../../../core/ascii-atlas.js';
import { playTurnChime } from '../../../core/audio.js';
import {
  createColorSwatchPicker,
  getPreferredColorIndex,
  PLAYER_PALETTE,
  setPreferredColorIndex,
} from '../../../core/palette.js';
import { MultiplayerClient } from '../../../net/multiplayer.js';
import { exportStateJSON, hasAutosave, importStateJSON, loadAutosave, saveAutosave } from '../../../storage/persistence.js';
import { EXPANSION_META, getTotalTileCount, TILE_ABBEY } from '../data/catalog.js';
import { rotateAnchor } from '../data/tile-helpers.js';
import { getLegalPlacements, getTile } from '../engine/board.js';
import { stepBot } from '../engine/bot.js';
import { executeValidatedAction, getActiveSeatIndex } from '../engine/mp-dispatch.js';
import {
  autoAdvanceIfNoActions,
  buildTowerFloor,
  capTower,
  captureTowerTarget,
  createGameState,
  deserializeState,
  evictWithPrincess,
  getArrowBonusTargets,
  getDragonMoves,
  getLegalActionsForCurrentPhase,
  getLegalFigureActions,
  getMaxPlayersForCarcassonne,
  getTowerCaptureTargets,
  getWagonMoveTargets,
  moveDragonStep,
  moveFairy,
  moveWagon,
  PHASES,
  placeAbbey,
  placeBarn,
  placeFigure,
  placeTile,
  ransomPrisoner,
  recallAbbot,
  resolveArrowBonus,
  sanitizeStateForNetwork,
  serializeState,
  skipFigureAction,
} from '../engine/rules.js';
import { getCachedTileCanvas, TILE_PX_SIZE } from './ascii-shader.js';
import { BoardViewport } from './viewport.js';

export class CarcassonneUI {
  constructor(opts = {}) {
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = 'local'; // 'local' | 'host' | 'join'
    const prefColor = getPreferredColorIndex();
    const p1Color = prefColor !== null ? prefColor : 0;
    const p2Color = p1Color === 1 ? 0 : 1;
    this.setupPlayers = [
      { name: 'Player 1', isBot: false, colorIndex: p1Color },
      { name: 'Bot 2', isBot: true, colorIndex: p2Color },
    ];
    this.setupExpansions = {
      abbot: true,
      river: false,
      innsCathedrals: false,
      tradersBuilders: false,
      princessDragon: false,
      tower: false,
      abbeyMayor: false,
      anniversary20: false,
    };

    this.state = null;
    this.activeRot = 0;
    this.abbeyMode = false;
    this.turnSnapshot = null;
    this.selectionBadges = [];
    this.slotActions = [];
    this.botTimer = null;
    this.autoSkipTimer = null;
    this.muted = false;
    this.lastActiveSeat = -1;
    this.activeDrawerTab = null;
    this._keyHandler = null;
    this._ac = new AbortController();
    this._unsubGfx = onGfxQualityChange(() => {
      if (!this._destroyed) {
        this._updateGfxBtn();
        if (this.state) this.refreshUI();
      }
    });
    this._destroyed = false;

    this.viewport = new BoardViewport(document.getElementById('board-canvas'), {
      onPlaceTile: (x, y, rot) => this.handlePlaceTile(x, y, rot),
      onPlaceAbbey: (x, y) => this.handlePlaceAbbey(x, y),
      onSelectBadge: (badge) => this.handleSelectBadge(badge),
      onHoverTile: (tile, tx, ty) => this.updateHoverBar(tile, tx, ty),
      onSelectGhost: () => this._renderMobileDock(),
      onSnapRotation: (rot) => {
        this.activeRot = rot;
        this.refreshUI();
      },
    });

    this.mp = opts.mpClient || new MultiplayerClient({});
    this.mp.callbacks = {
      onLobbyUpdate: (lobby) => this._handleLobbyUpdate(lobby),
      onConnectionChange: (ok) => this._updateConnectionBadge(ok),
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          this.mp.saveHostState('carcassonne', serializeState(this.state));
          saveAutosave(this.state, 'carcassonne');
          this.refreshUI();
          await this.mp.pushState({ state: sanitizeStateForNetwork(this.state) }, item.seq);
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.state) return;
        const liveState = deserializeState(data.state);
        if (document.getElementById('game-screen').style.display === 'none') {
          this.startMatch(liveState, true);
        } else {
          this.state = liveState;
          this.refreshUI();
        }
      },
    };

    this._initSetupScreen();
    this._initGameControls();
    if (opts.prejoinedLobby) {
      if (this.mp.role === 'host' && opts.prejoinedLobby.status === 'PLAYING') {
        const savedHost = this.mp.loadHostState('carcassonne');
        if (savedHost && savedHost.state) {
          this.mp.version = savedHost.version || opts.prejoinedLobby.version || 1;
          this.mp.lastSeq = savedHost.lastSeq || 0;
          const restored = deserializeState(savedHost.state);
          this.startMatch(restored, true);
        } else {
          this._enterLobbyView();
        }
      } else {
        this._enterLobbyView();
      }
    } else {
      this.mp.fetchServerInfo();
    }
  }

  destroy() {
    this._destroyed = true;
    if (this._ac) this._ac.abort();
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.autoSkipTimer) clearTimeout(this.autoSkipTimer);
    this.mp.stopPolling();
    this.viewport.stopLoop();
    if (this._unsubGfx) {
      this._unsubGfx();
      this._unsubGfx = null;
    }
    if (this._keyHandler) {
      window.removeEventListener('keydown', this._keyHandler);
      this._keyHandler = null;
    }
  }

  _setSetupMode(mode) {
    this.mode = mode;
    document.getElementById('mode-local').classList.toggle('active', mode === 'local');
    document.getElementById('mode-host').classList.toggle('active', mode === 'host');
    document.getElementById('mode-join').classList.toggle('active', mode === 'join');

    document.getElementById('join-panel').style.display = mode === 'join' ? 'block' : 'none';
    document.getElementById('lobby-panel').style.display = 'none';
    document.getElementById('setup-grid').style.display = mode === 'join' ? 'none' : 'grid';
    document.getElementById('local-players-panel').style.display = mode === 'local' ? 'block' : 'none';
    document.getElementById('btn-start-game').style.display = mode === 'local' ? 'inline-block' : 'none';
    document.getElementById('btn-leave-lobby').style.display = 'none';

    if (mode === 'host') {
      this._hostNewRoom();
    }
  }

  async _hostNewRoom() {
    if (!this.mp.serverInfo) {
      await this.mp.fetchServerInfo();
    }
    if (!this.mp.serverInfo) {
      alert('Multiplayer requires running server.py (not available on file:// or static-only server).');
      this._setSetupMode('local');
      return;
    }
    try {
      const hostName = this.setupPlayers[0]?.name || 'Host';
      await this.mp.createRoom(hostName, 'carcassonne');
      this._enterLobbyView();
    } catch (err) {
      alert(`Failed to create room: ${err.message}`);
      this._setSetupMode('local');
    }
  }

  _enterLobbyView() {
    document.getElementById('join-panel').style.display = 'none';
    document.getElementById('lobby-panel').style.display = 'block';
    document.getElementById('setup-grid').style.display = 'grid';
    document.getElementById('local-players-panel').style.display = 'block';
    document.getElementById('btn-leave-lobby').style.display = 'inline-block';

    const isHost = this.mp.role === 'host';
    document.getElementById('local-players-panel').querySelector('.panel-title').textContent = 'MATCH OPTIONS';
    document.getElementById('player-list').style.display = 'none';
    document.getElementById('btn-add-player').parentElement.style.display = 'none';
    document.getElementById('lobby-host-seat-controls').style.display = isHost ? 'flex' : 'none';
    document.getElementById('btn-start-game').style.display = isHost ? 'inline-block' : 'none';
    document.getElementById('expansions-panel').style.opacity = isHost ? '1' : '0.75';

    this._renderLobby(this.mp.lobby);
  }

  _leaveLobby() {
    this.mp.stopPolling();
    this.mp.clearSession();
    this.mp.roomCode = null;
    this.mp.role = null;
    document.getElementById('player-list').style.display = 'flex';
    document.getElementById('btn-add-player').parentElement.style.display = 'flex';
    this._updatePlayerLimitLabel();
    this._setSetupMode('local');
  }

  _updatePlayerLimitLabel() {
    const maxP = getMaxPlayersForCarcassonne(this.setupExpansions);
    const titleEl = document.getElementById('local-players-panel').querySelector('.panel-title');
    if (this.mp.roomCode) {
      titleEl.textContent = 'MATCH OPTIONS';
    } else {
      titleEl.textContent = maxP === 6
        ? 'PLAYERS (2–6 · 6th player unlocked by Inns & Cathedrals)'
        : 'PLAYERS (2–5 · Enable Inns & Cathedrals for 6p)';
    }
  }

  _handleLobbyUpdate(lobby) {
    if (!lobby) return;
    if (document.getElementById('setup-screen').style.display !== 'none' && this.mp.roomCode) {
      this._renderLobby(lobby);
      if (this.mp.role !== 'host' && lobby.config) {
        this.setupExpansions = { ...lobby.config.expansions };
        this._renderSetupExpansions(true);
        this._updateTileCounter();
      }
    }
  }

  _renderLobby(lobby) {
    if (!lobby) return;
    document.getElementById('lobby-room-badge').textContent = `ROOM: ${lobby.roomCode}`;
    const inviteUrl = this.mp.getInviteUrl(false);
    document.getElementById('lobby-invite-url').textContent = `Invite Link: ${inviteUrl}`;

    const lanBtn = document.getElementById('btn-copy-lan');
    if (this.mp.serverInfo?.lanUrl && !inviteUrl.includes(this.mp.serverInfo.lanUrl)) {
      lanBtn.style.display = 'inline-block';
    } else {
      lanBtn.style.display = 'none';
    }

    const seatsEl = document.getElementById('lobby-seats');
    seatsEl.innerHTML = '';
    const isHost = this.mp.role === 'host';

    for (const s of lobby.seats) {
      const pal = PLAYER_PALETTE[s.colorIndex % PLAYER_PALETTE.length];
      const row = document.createElement('div');
      row.className = 'lobby-seat-row';

      const dot = document.createElement('span');
      dot.className = `presence-dot ${s.connected ? 'online' : 'offline'}`;
      dot.dataset.seatIndex = String(s.seatIndex);

      const colorBox = document.createElement('span');
      colorBox.className = 'color-dot';
      colorBox.style.backgroundColor = pal.color;

      const isMine = s.seatIndex === this.mp.seatIndex;
      if (isMine || isHost) {
        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.value = s.name;
        nameInput.style.flex = '1';
        let nameDebounce = null;
        const sendName = () => {
          if (isHost) {
            this.mp.updateLobby({ seatUpdate: { seatIndex: s.seatIndex, name: nameInput.value } });
          } else if (isMine) {
            this.mp.updateLobby({ name: nameInput.value });
          }
        };
        nameInput.addEventListener('input', () => {
          if (nameDebounce) clearTimeout(nameDebounce);
          nameDebounce = setTimeout(sendName, 300);
        });
        nameInput.addEventListener('change', () => {
          if (nameDebounce) clearTimeout(nameDebounce);
          sendName();
        });
        row.append(dot, colorBox, nameInput);

        if (isMine || (isHost && (s.isBot || !s.claimed))) {
          const swatch = createColorSwatchPicker({
            selectedIndex: s.colorIndex,
            players: lobby.seats,
            selfIndex: s.seatIndex,
            allowSwap: isHost,
            onSelect: (newColorIdx) => {
              if (isMine) setPreferredColorIndex(newColorIdx);
              if (isHost) {
                this.mp.updateLobby({ seatUpdate: { seatIndex: s.seatIndex, colorIndex: newColorIdx } });
              } else {
                this.mp.updateLobby({ colorIndex: newColorIdx });
              }
            },
          });
          row.appendChild(swatch);
        }
      } else {
        const label = document.createElement('span');
        label.style.flex = '1';
        label.textContent = s.claimed || s.isBot ? s.name : '(Open Human Seat)';
        row.append(dot, colorBox, label);
      }

      if (isHost && s.seatIndex > 0) {
        const botBtn = document.createElement('button');
        botBtn.className = 'btn btn-sm';
        botBtn.textContent = s.isBot ? 'AI Bot' : 'Human Seat';
        botBtn.addEventListener('click', () => {
          this.mp.updateLobby({ seatUpdate: { seatIndex: s.seatIndex, isBot: !s.isBot } });
        });
        row.appendChild(botBtn);
      } else {
        const roleTag = document.createElement('span');
        roleTag.style.color = '#94a3b8';
        roleTag.style.fontSize = '11px';
        roleTag.textContent = s.seatIndex === 0 ? 'HOST' : s.isBot ? 'AI BOT' : s.claimed ? 'JOINED' : 'OPEN';
        row.appendChild(roleTag);
      }

      seatsEl.appendChild(row);
    }
  }

  _initSetupScreen() {
    const sig = { signal: this._ac.signal };
    this._renderSetupPlayers();
    this._renderSetupExpansions();
    this._updateTileCounter();

    document.getElementById('mode-local').addEventListener('click', () => this._setSetupMode('local'), sig);
    document.getElementById('mode-host').addEventListener('click', () => this._setSetupMode('host'), sig);
    document.getElementById('mode-join').addEventListener('click', () => this._setSetupMode('join'), sig);
    document.getElementById('btn-leave-lobby').addEventListener('click', () => this._leaveLobby(), sig);

    document.getElementById('btn-join-room').addEventListener('click', async () => {
      const code = document.getElementById('input-join-code').value.trim().toUpperCase();
      const name = document.getElementById('input-join-name').value.trim() || 'Guest';
      const errEl = document.getElementById('join-error');
      errEl.textContent = '';
      try {
        await this.mp.joinRoom(code, name);
        this._enterLobbyView();
      } catch (err) {
        errEl.textContent = err.message;
      }
    }, sig);

    document.getElementById('btn-copy-invite').addEventListener('click', () => {
      this._shareOrCopyUrl(this.mp.getInviteUrl(false), 'btn-copy-invite');
    }, sig);
    document.getElementById('btn-copy-lan').addEventListener('click', () => {
      this._shareOrCopyUrl(this.mp.getInviteUrl(true), 'btn-copy-lan');
    }, sig);

    document.getElementById('btn-lobby-add-seat').addEventListener('click', () => {
      if (this.mp.lobby) {
        const maxP = getMaxPlayersForCarcassonne(this.setupExpansions);
        this.mp.updateLobby({ seatCount: Math.min(maxP, this.mp.lobby.seats.length + 1) });
      }
    }, sig);
    document.getElementById('btn-lobby-rem-seat').addEventListener('click', () => {
      if (this.mp.lobby) {
        this.mp.updateLobby({ seatCount: Math.max(2, this.mp.lobby.seats.length - 1) });
      }
    }, sig);

    document.getElementById('btn-add-player').addEventListener('click', () => {
      const maxP = getMaxPlayersForCarcassonne(this.setupExpansions);
      if (this.setupPlayers.length >= maxP) return;
      const idx = this.setupPlayers.length;
      const used = new Set(this.setupPlayers.map((p) => p.colorIndex));
      let nextColor = 0;
      for (const pal of PLAYER_PALETTE) {
        if (!used.has(pal.index)) { nextColor = pal.index; break; }
      }
      this.setupPlayers.push({ name: `Bot ${idx + 1}`, isBot: true, colorIndex: nextColor });
      this._renderSetupPlayers();
    }, sig);

    document.getElementById('btn-remove-player').addEventListener('click', () => {
      if (this.setupPlayers.length <= 2) return;
      this.setupPlayers.pop();
      this._renderSetupPlayers();
    }, sig);

    document.getElementById('btn-start-game').addEventListener('click', async () => {
      const seedInput = document.getElementById('input-seed').value.trim();
      const options = {
        showLegalHints: document.getElementById('opt-hints').checked,
        enableFarmers: document.getElementById('opt-farmers').checked,
      };

      if (this.mp.roomCode && this.mp.role === 'host') {
        const seats = this.mp.lobby.seats.map((s) => ({
          name: s.name,
          isBot: !!s.isBot || !s.claimed,
          colorIndex: s.colorIndex,
        }));
        const gameState = createGameState({
          seed: seedInput || String(Math.floor(Math.random() * 999999)),
          players: seats,
          expansions: { ...this.setupExpansions },
          options,
        });
        await this.mp.startMatch({ state: sanitizeStateForNetwork(gameState) });
        this.startMatch(gameState, true);
      } else {
        const config = {
          seed: seedInput || String(Math.floor(Math.random() * 999999)),
          players: this.setupPlayers.map((p) => ({ ...p })),
          expansions: { ...this.setupExpansions },
          options,
        };
        this.startMatch(createGameState(config), false);
      }
    }, sig);

    const resumeBtn = document.getElementById('btn-resume-save');
    if (hasAutosave('carcassonne')) {
      resumeBtn.style.display = 'inline-block';
      resumeBtn.addEventListener('click', () => {
        const saved = loadAutosave('carcassonne');
        if (saved) this.startMatch(saved, false);
      });
    } else {
      resumeBtn.style.display = 'none';
    }

    document.getElementById('input-import-json').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const loaded = importStateJSON(text, 'carcassonne');
        this.startMatch(loaded, false);
      } catch (err) {
        alert(`Failed to import save: ${err.message}`);
      }
    });
    this._updatePlayerLimitLabel();
  }

  async _shareOrCopyUrl(url, btnId) {
    if (!url) return;
    const btn = document.getElementById(btnId);
    try {
      if (navigator.share && window.innerWidth <= 900) {
        await navigator.share({ title: 'Carcassonne ASCII Room', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      if (btn) {
        const orig = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = orig; }, 1500);
      }
    } catch {
      window.prompt('Copy invite link:', url);
    }
  }

  _syncHostConfigToServer() {
    if (this.mp.roomCode && this.mp.role === 'host') {
      this.mp.updateLobby({
        config: {
          seed: document.getElementById('input-seed').value.trim(),
          expansions: { ...this.setupExpansions },
          options: {
            showLegalHints: document.getElementById('opt-hints').checked,
            enableFarmers: document.getElementById('opt-farmers').checked,
          },
        },
      });
    }
  }

  _renderSetupPlayers() {
    const list = document.getElementById('player-list');
    list.innerHTML = '';
    this.setupPlayers.forEach((p, selfIdx) => {
      const pal = PLAYER_PALETTE[p.colorIndex % PLAYER_PALETTE.length];
      const row = document.createElement('div');
      row.className = 'player-row';

      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.backgroundColor = pal.color;

      const input = document.createElement('input');
      input.type = 'text';
      input.value = p.name;
      input.addEventListener('input', () => { p.name = input.value; });

      const toggle = document.createElement('button');
      toggle.className = 'btn btn-sm';
      toggle.textContent = p.isBot ? 'AI Bot' : 'Human';
      toggle.addEventListener('click', () => {
        p.isBot = !p.isBot;
        toggle.textContent = p.isBot ? 'AI Bot' : 'Human';
      });

      const swatch = createColorSwatchPicker({
        selectedIndex: p.colorIndex,
        players: this.setupPlayers,
        selfIndex: selfIdx,
        allowSwap: true,
        onSelect: (newIdx, otherIdx) => {
          if (otherIdx !== -1) {
            this.setupPlayers[otherIdx].colorIndex = p.colorIndex;
          }
          p.colorIndex = newIdx;
          if (selfIdx === 0) setPreferredColorIndex(newIdx);
          this._renderSetupPlayers();
        },
      });

      row.append(dot, input, toggle, swatch);
      list.appendChild(row);
    });
  }

  _renderSetupExpansions(readOnly = false) {
    const list = document.getElementById('expansion-list');
    list.innerHTML = '';
    for (const meta of EXPANSION_META) {
      const item = document.createElement('label');
      item.className = 'expansion-item';

      const top = document.createElement('div');
      top.className = 'expansion-top';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = this.setupExpansions[meta.key];
      cb.disabled = readOnly;
      cb.addEventListener('change', () => {
        this.setupExpansions[meta.key] = cb.checked;
        // Enforce 5-player cap if Inns & Cathedrals is unchecked (REQ-CARC-001)
        const maxP = getMaxPlayersForCarcassonne(this.setupExpansions);
        if (this.setupPlayers.length > maxP) {
          this.setupPlayers.length = maxP;
          this._renderSetupPlayers();
        }
        if (this.mp.roomCode && this.mp.role === 'host' && this.mp.lobby && this.mp.lobby.seats.length > maxP) {
          this.mp.updateLobby({ seatCount: maxP });
        }
        this._updatePlayerLimitLabel();
        this._updateTileCounter();
        this._syncHostConfigToServer();
      });
      const title = document.createElement('span');
      title.textContent = meta.key === 'abbot'
        ? `${meta.name} (Gardens on 8 Base tiles + 1 Abbot / player)`
        : `${meta.name} (${meta.count} tiles)`;
      top.append(cb, title);

      const desc = document.createElement('div');
      desc.className = 'expansion-desc';
      desc.textContent = meta.desc;

      item.append(top, desc);
      list.appendChild(item);
    }
  }

  _updateTileCounter() {
    const total = getTotalTileCount(this.setupExpansions);
    const added = total - 72;
    const mins = Math.round(total * 0.35);
    document.getElementById('tile-counter').textContent =
      `Base (72) + Selected (${added}) = ${total} tiles (~${mins} min)`;
  }

  _initGameControls() {
    const sig = { signal: this._ac.signal };
    document.getElementById('btn-rotate-cw').addEventListener('click', () => this.rotate(1), sig);
    document.getElementById('btn-rotate-ccw').addEventListener('click', () => this.rotate(-1), sig);
    document.getElementById('btn-zoom-in').addEventListener('click', () => this.viewport.setZoom(this.viewport.zoom * 1.18), sig);
    document.getElementById('btn-zoom-out').addEventListener('click', () => this.viewport.setZoom(this.viewport.zoom * 0.85), sig);
    document.getElementById('btn-recenter').addEventListener('click', () => this.viewport.centerOn(0, 0), sig);
    document.getElementById('btn-mob-recenter').addEventListener('click', () => this.viewport.centerOn(0, 0), sig);

    const glowBtn = document.getElementById('btn-toggle-glow');
    glowBtn.classList.toggle('active', this.viewport.glowMode);
    glowBtn.textContent = `CRT Glow: ${this.viewport.glowMode ? 'ON' : 'OFF'}`;
    document.body.classList.toggle('crt-scanlines', this.viewport.glowMode);

    glowBtn.addEventListener('click', () => this.toggleGlow(), sig);

    const gfxBtn = document.getElementById('btn-toggle-gfx');
    if (gfxBtn) {
      this._updateGfxBtn();
      gfxBtn.addEventListener('click', () => {
        toggleGfxQuality();
      }, sig);
    }

    const animBtn = document.getElementById('btn-toggle-anim');
    animBtn.addEventListener('click', () => {
      this.viewport.animateAmbient = !this.viewport.animateAmbient;
      animBtn.classList.toggle('active', this.viewport.animateAmbient);
      animBtn.textContent = `Anim: ${this.viewport.animateAmbient ? 'ON' : 'OFF'}`;
    }, sig);

    const muteBtn = document.getElementById('btn-toggle-mute');
    muteBtn.addEventListener('click', () => {
      this.muted = !this.muted;
      muteBtn.textContent = `Sound: ${this.muted ? 'OFF' : 'ON'}`;
    }, sig);

    const helpModal = document.getElementById('help-modal');
    document.getElementById('btn-help').addEventListener('click', () => {
      helpModal.style.display = helpModal.style.display === 'none' ? 'flex' : 'none';
    }, sig);
    document.getElementById('btn-close-help').addEventListener('click', () => {
      helpModal.style.display = 'none';
    }, sig);

    document.getElementById('btn-undo').addEventListener('click', () => this.undoTurn(), sig);
    document.getElementById('btn-export').addEventListener('click', () => {
      if (this.state) exportStateJSON(this.state, 'carcassonne');
    }, sig);
    document.getElementById('btn-new-setup').addEventListener('click', () => this.exitToMenu(), sig);
    const backHubBtn = document.getElementById('btn-back-hub');
    if (backHubBtn) {
      backHubBtn.onclick = () => {
        if (this.isMultiplayer || this.mp.roomCode) this.mp.clearSession();
        this.destroy();
        if (this.onBackToHub) this.onBackToHub();
      };
    }

    // Mobile drawer tabs
    document.getElementById('btn-mob-scores').addEventListener('click', () => this.openMobileDrawer('scores'), sig);
    document.getElementById('btn-mob-log').addEventListener('click', () => this.openMobileDrawer('log'), sig);
    document.getElementById('btn-mob-menu').addEventListener('click', () => this.openMobileDrawer('menu'), sig);
    document.getElementById('btn-close-drawer').addEventListener('click', () => this.closeMobileDrawer(), sig);

    this._keyHandler = (e) => {
      if (!this.state || document.getElementById('game-screen').style.display === 'none') return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;

      const k = e.key.toLowerCase();
      if (k === 'r') {
        this.rotate(e.shiftKey ? -1 : 1);
      } else if (k === 'h') {
        helpModal.style.display = helpModal.style.display === 'none' ? 'flex' : 'none';
      } else if (k === 'u') {
        this.undoTurn();
      } else if (k === '0') {
        this.viewport.centerOn(0, 0);
      } else if (k === '=' || k === '+') {
        this.viewport.setZoom(this.viewport.zoom * 1.15);
      } else if (k === '-') {
        this.viewport.setZoom(this.viewport.zoom * 0.85);
      } else if (k === 'w' || e.key === 'ArrowUp') {
        this.viewport.panY -= 60 / this.viewport.zoom;
      } else if (k === 's' || e.key === 'ArrowDown') {
        this.viewport.panY += 60 / this.viewport.zoom;
      } else if (k === 'a' || e.key === 'ArrowLeft') {
        this.viewport.panX -= 60 / this.viewport.zoom;
      } else if (k === 'd' || e.key === 'ArrowRight') {
        this.viewport.panX += 60 / this.viewport.zoom;
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        this._handleSkipKey();
      } else if (e.key >= '1' && e.key <= '9') {
        const idx = Number(e.key) - 1;
        if (this.slotActions[idx]) {
          this.slotActions[idx]();
        }
      }
    };
    window.addEventListener('keydown', this._keyHandler);
  }

  _updateGfxBtn() {
    const gfxBtn = document.getElementById('btn-toggle-gfx');
    if (!gfxBtn) return;
    const ultra = isUltraQuality();
    gfxBtn.classList.toggle('active', ultra);
    gfxBtn.textContent = ultra ? 'GFX: Ultra 2×' : 'GFX: Std 1×';
  }

  toggleGlow() {
    this.viewport.glowMode = !this.viewport.glowMode;
    const glowBtn = document.getElementById('btn-toggle-glow');
    glowBtn.classList.toggle('active', this.viewport.glowMode);
    glowBtn.textContent = `CRT Glow: ${this.viewport.glowMode ? 'ON' : 'OFF'}`;
    document.body.classList.toggle('crt-scanlines', this.viewport.glowMode);
    this._renderActivePreview();
  }

  exitToMenu() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (this.autoSkipTimer) clearTimeout(this.autoSkipTimer);
    this.mp.stopPolling();
    this.mp.clearSession();
    this.viewport.stopLoop();
    this.closeMobileDrawer();
    document.getElementById('game-screen').style.display = 'none';
    document.getElementById('setup-screen').style.display = 'flex';
  }

  startMatch(state, isMultiplayer = false) {
    this.state = state;
    this.isMultiplayer = isMultiplayer;
    this.activeRot = 0;
    this.abbeyMode = false;
    this.lastActiveSeat = -1;
    this.turnSnapshot = isMultiplayer ? null : serializeState(state);
    this.viewport.showLegalHints = state.options.showLegalHints;

    document.getElementById('btn-undo').style.display = isMultiplayer ? 'none' : 'inline-block';
    document.getElementById('mp-status-pill').style.display = isMultiplayer ? 'block' : 'none';
    document.getElementById('setup-screen').style.display = 'none';
    document.getElementById('game-screen').style.display = 'flex';
    this.viewport.resize();
    this.viewport.centerOn(0, 0);
    this.viewport.startLoop();

    this.refreshUI();
    if (isMultiplayer && this.mp.role === 'host') {
      this.mp.saveHostState('carcassonne', serializeState(this.state));
    }
    if (!isMultiplayer) {
      this._scheduleAutoSkipOrBot();
    }
  }

  isLocalPlayersTurn() {
    if (!this.state || this.state.phase === PHASES.GAME_OVER) return false;
    const activeSeat = getActiveSeatIndex(this.state);
    if (this.isMultiplayer) {
      return activeSeat === this.mp.seatIndex;
    }
    return !this.state.players[activeSeat]?.isBot;
  }

  _dispatchAction(type, payload, localFn) {
    if (!this.isLocalPlayersTurn()) return;
    if (this.isMultiplayer) {
      if (this.mp.role === 'host') {
        if (executeValidatedAction(this.state, 0, { type, payload })) {
          this.activeRot = 0;
          this.abbeyMode = false;
          saveAutosave(this.state, 'carcassonne');
          this.mp.pushState({ state: sanitizeStateForNetwork(this.state) }, this.mp.lastSeq);
          this.mp.saveHostState('carcassonne', serializeState(this.state));
          this.refreshUI();
        }
      } else {
        if (this.mp.pendingAction) return;
        this.viewport.selectedGhost = null;
        this.mp.submitAction(type, payload);
        this.activeRot = 0;
        this.abbeyMode = false;
      }
      return;
    }

    if (localFn()) {
      this.activeRot = 0;
      this.abbeyMode = false;
      this.afterHumanAction();
    }
  }

  rotate(delta) {
    if (!this.state || this.state.phase !== PHASES.PLACE_TILE || !this.isLocalPlayersTurn()) return;
    this.activeRot = (this.activeRot + delta + 4) % 4;
    this.refreshUI();
  }

  handlePlaceTile(x, y, rot) {
    this._dispatchAction('PLACE_TILE', { x, y, rot }, () => placeTile(this.state, x, y, rot));
  }

  handlePlaceAbbey(x, y) {
    this._dispatchAction('PLACE_ABBEY', { x, y }, () => placeAbbey(this.state, x, y));
  }

  handleSelectBadge(badge) {
    if (badge && badge.run) badge.run();
  }

  _handleSkipKey() {
    if (!this.isLocalPlayersTurn()) return;
    if (this.state.phase === PHASES.PLACE_FIGURE_OR_ACTION) {
      this._dispatchAction('SKIP_FIGURE', {}, () => skipFigureAction(this.state));
    } else if (this.state.phase === PHASES.TOWER_CAPTURE) {
      this._dispatchAction('TOWER_CAPTURE', { figureId: null }, () => captureTowerTarget(this.state, null));
    } else if (this.state.phase === PHASES.ARROW_BONUS) {
      this._dispatchAction('ARROW_BONUS', { skip: true }, () => resolveArrowBonus(this.state, { skip: true }));
    } else if (this.state.phase === PHASES.WAGON_MOVE) {
      this._dispatchAction('WAGON_MOVE', { skip: true }, () => moveWagon(this.state, { skip: true }));
    }
  }

  undoTurn() {
    if (this.isMultiplayer || !this.turnSnapshot || !this.state) return;
    this.state = deserializeState(this.turnSnapshot);
    this.activeRot = 0;
    this.abbeyMode = false;
    this.refreshUI();
  }

  afterHumanAction() {
    if (this.autoSkipTimer) {
      clearTimeout(this.autoSkipTimer);
      this.autoSkipTimer = null;
    }
    if (this.state.phase === PHASES.PLACE_TILE) {
      this.turnSnapshot = serializeState(this.state);
      saveAutosave(this.state, 'carcassonne');
    }
    this.refreshUI();
    this._scheduleAutoSkipOrBot();
  }

  _scheduleAutoSkipOrBot() {
    if (this.isMultiplayer || !this.state || this.state.phase === PHASES.GAME_OVER) return;
    const activePlayer = this.state.players[this.state.currentPlayerIndex];
    if (
      !activePlayer?.isBot &&
      (this.state.phase === PHASES.PLACE_FIGURE_OR_ACTION ||
        this.state.phase === PHASES.TOWER_CAPTURE ||
        this.state.phase === PHASES.ARROW_BONUS ||
        this.state.phase === PHASES.WAGON_MOVE)
    ) {
      const legal = getLegalActionsForCurrentPhase(this.state);
      if (legal.length === 0) {
        this.autoSkipTimer = setTimeout(() => {
          this.autoSkipTimer = null;
          if (!this.state) return;
          if (autoAdvanceIfNoActions(this.state)) {
            this.afterHumanAction();
          }
        }, 350);
        return;
      }
    }
    this._scheduleBotIfNeeded();
  }

  _scheduleBotIfNeeded() {
    if (this.isMultiplayer) return;
    if (this.botTimer) clearTimeout(this.botTimer);
    if (!this.state || this.state.phase === PHASES.GAME_OVER) return;

    const activeIdx = getActiveSeatIndex(this.state);
    const activePlayer = this.state.players[activeIdx];
    if (!activePlayer?.isBot) {
      if (this.state.phase === PHASES.PLACE_TILE) {
        this.turnSnapshot = serializeState(this.state);
        saveAutosave(this.state, 'carcassonne');
      }
      return;
    }

    this.botTimer = setTimeout(() => {
      if (!this.state) return;
      if (stepBot(this.state)) {
        this.refreshUI();
        this._scheduleAutoSkipOrBot();
      }
    }, 140);
  }

  _updateConnectionBadge(ok) {
    const pill = document.getElementById('mp-status-pill');
    if (!pill) return;
    pill.textContent = ok ? 'Connected' : 'Reconnecting...';
    pill.classList.toggle('offline', !ok);
  }

  refreshUI() {
    const s = this.state;
    if (!s) return;

    const activeSeat = getActiveSeatIndex(s);
    const isMyTurn = this.isLocalPlayersTurn();
    if (this.isMultiplayer && isMyTurn && this.lastActiveSeat !== activeSeat && !this.muted) {
      playTurnChime();
    }
    this.lastActiveSeat = activeSeat;

    const remRiver = s.remainingRiver !== undefined ? s.remainingRiver : s.riverDeck.length;
    const remMain = s.remainingMain !== undefined ? s.remainingMain : s.mainDeck.length;
    const remainingTotal = remRiver + remMain;

    document.getElementById('phase-badge').textContent = s.phase.replace(/_/g, ' ');
    document.getElementById('deck-counter').textContent =
      remRiver > 0 ? `River: ${remRiver} | Deck: ${remMain}` : `Tiles Left: ${remainingTotal}`;

    const activeP = s.players[activeSeat] || s.players[s.currentPlayerIndex];
    const banner = document.getElementById('active-player-banner');
    if (s.phase === PHASES.GAME_OVER) {
      banner.textContent = `GAME OVER — Winner: ${s.winners.map((id) => s.players[id].name).join(', ')}`;
    } else if (this.isMultiplayer && !isMyTurn) {
      banner.textContent = `Waiting for ${activeP.name}...`;
    } else {
      banner.textContent = `Turn ${s.turn}: ${activeP.name}${activeP.isBot ? ' (AI)' : this.isMultiplayer ? ' (YOUR TURN)' : ''}`;
    }
    banner.style.borderLeftColor = activeP.color;

    // Mobile topbar
    const mobPill = document.getElementById('mob-turn-pill');
    mobPill.textContent =
      s.phase === PHASES.GAME_OVER
        ? 'GAME OVER'
        : this.isMultiplayer && !isMyTurn
          ? `Wait: ${activeP.name}`
          : this.isMultiplayer
            ? 'YOUR TURN'
            : `T${s.turn}: ${activeP.name}`;
    mobPill.classList.toggle('your-turn', isMyTurn);
    mobPill.style.borderLeftColor = activeP.color;
    document.getElementById('mob-deck-count').textContent = `${remainingTotal} left`;

    this._renderActivePreview();
    this._renderActionPanel();
    this._renderScoreboard();
    this._renderEventLog();
    this._renderMobileDock();

    if (this.activeDrawerTab) {
      this._renderMobileDrawerContent(this.activeDrawerTab);
    }

    this.viewport.setState(s, this.activeRot, this.selectionBadges, this.abbeyMode, !isMyTurn);
  }

  _renderActivePreview(targetCanvasId = 'preview-canvas', size = 288) {
    const canvas = document.getElementById(targetCanvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#04060a';
    ctx.fillRect(0, 0, size, size);

    const tileDef = this.abbeyMode
      ? TILE_ABBEY
      : this.state?.activeTile || (this.state?.lastPlaced ? getTile(this.state.board, this.state.lastPlaced.x, this.state.lastPlaced.y)?.def : null);
    const rot = this.abbeyMode
      ? 0
      : this.state?.activeTile ? this.activeRot : (this.state?.lastPlaced ? getTile(this.state.board, this.state.lastPlaced.x, this.state.lastPlaced.y)?.rot || 0 : 0);

    if (targetCanvasId === 'preview-canvas') {
      document.getElementById('rot-label').textContent = `${rot * 90}°`;
      const descEl = document.getElementById('tile-desc');
      if (tileDef) {
        const abbotEnabled = Boolean(this.state?.expansions?.abbot);
        const desc = abbotEnabled ? tileDef.description : tileDef.description.replace(' + Garden', '');
        descEl.textContent = `[${tileDef.id}] ${desc}`;
      } else {
        descEl.textContent = 'No active tile';
      }
    }

    if (tileDef) {
      const abbotEnabled = Boolean(this.state?.expansions?.abbot);
      const bmp = getCachedTileCanvas(tileDef, rot, this.viewport.glowMode, dpr, abbotEnabled);
      ctx.drawImage(bmp, 0, 0, size, size);
    }
  }

  _renderActionPanel() {
    const panel = document.getElementById('action-panel');
    panel.innerHTML = '';
    this.selectionBadges = [];
    this.slotActions = [];

    const s = this.state;
    const activeSeat = getActiveSeatIndex(s);
    const player = s.players[activeSeat] || s.players[s.currentPlayerIndex];
    const isMyTurn = this.isLocalPlayersTurn();

    if (!isMyTurn && s.phase !== PHASES.GAME_OVER) {
      const wait = document.createElement('div');
      wait.style.color = '#94a3b8';
      wait.style.fontSize = '11px';
      wait.textContent = `Waiting for ${player.name} to act...`;
      panel.appendChild(wait);
      return;
    }

    const addAction = (label, type, payload, localFn, badgeInfo = null) => {
      const slotNum = this.slotActions.length + 1;
      const wrapped = () => this._dispatchAction(type, payload, localFn);
      this.slotActions.push(wrapped);

      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.textContent = slotNum <= 9 ? `[${slotNum}] ${label}` : label;
      btn.addEventListener('click', wrapped);
      panel.appendChild(btn);

      if (badgeInfo && slotNum <= 18) {
        this.selectionBadges.push({
          badge: String(slotNum),
          wx: badgeInfo.wx,
          wy: badgeInfo.wy,
          color: badgeInfo.color || player.color,
          run: wrapped,
        });
      }
      return btn;
    };

    const remRiver = s.remainingRiver !== undefined ? s.remainingRiver : s.riverDeck.length;

    if (s.phase === PHASES.PLACE_TILE) {
      const info = document.createElement('div');
      info.style.color = '#94a3b8';
      info.style.fontSize = '11px';
      info.textContent = this.abbeyMode
        ? 'Abbey Mode: Click a gold dashed [ABBEY] hole on the board.'
        : 'Click a highlighted cyan ghost box on the board to place tile (R to rotate).';
      panel.appendChild(info);

      if (s.expansions.abbeyMayor && player.abbeyTile > 0 && remRiver === 0) {
        const holes = getLegalPlacements(s, TILE_ABBEY);
        const btn = document.createElement('button');
        btn.id = 'btn-abbey-mode';
        btn.className = `btn${this.abbeyMode ? ' btn-accent active' : holes.length > 0 ? ' btn-accent' : ''}`;
        if (holes.length === 0) {
          btn.disabled = true;
          btn.title = 'Requires an empty space surrounded on all 4 orthogonal sides (N, E, S, W)';
          btn.textContent = '[A] Play Abbey Tile (No 4-sided hole)';
        } else {
          btn.textContent = this.abbeyMode
            ? `[A] Cancel Abbey Mode (${holes.length} hole${holes.length > 1 ? 's' : ''})`
            : `[A] Play Abbey Tile (${holes.length} hole${holes.length > 1 ? 's' : ''})`;
          btn.addEventListener('click', () => {
            this.abbeyMode = !this.abbeyMode;
            this.refreshUI();
          });
        }
        panel.appendChild(btn);
      }
    } else if (s.phase === PHASES.PLACE_FIGURE_OR_ACTION) {
      const acts = getLegalFigureActions(s);

      for (const pf of acts.placeFigures) {
        const tile = getTile(s.board, pf.x, pf.y);
        const fDef = tile.def.features.find((f) => f.id === pf.featureId);
        const [ax, ay] = rotateAnchor(fDef.anchor, tile.rot);
        const wx = (pf.x - 0.5 + ax) * TILE_PX_SIZE;
        const wy = (pf.y - 0.5 + ay) * TILE_PX_SIZE;
        const tag = pf.isPortal ? ' (Portal)' : pf.triggersArrow ? ' (Arrow!)' : '';
        addAction(`${pf.kind} on ${pf.featureType}${tag}`, 'PLACE_FIGURE', pf, () => placeFigure(s, pf), { wx, wy });
      }

      for (const ar of acts.abbotRecalls) {
        addAction(`Recall Abbot at (${ar.x},${ar.y}) (+${ar.score} pts)`, 'RECALL_ABBOT', {}, () => recallAbbot(s), {
          wx: ar.x * TILE_PX_SIZE,
          wy: ar.y * TILE_PX_SIZE - 26,
          color: '#facc15',
        });
      }

      for (const pe of acts.princessEvict) {
        addAction(
          `Princess: Evict ${s.players[pe.ownerId].name} ${pe.kind}`,
          'PRINCESS_EVICT',
          { figureId: pe.figureId },
          () => evictWithPrincess(s, pe.figureId),
          { wx: pe.x * TILE_PX_SIZE, wy: pe.y * TILE_PX_SIZE, color: '#f472b6' }
        );
      }

      for (const bc of acts.barnCorners) {
        addAction(
          `Place Barn at corner (${bc.cx},${bc.cy})`,
          'PLACE_BARN',
          bc,
          () => placeBarn(s, bc.cx, bc.cy),
          { wx: (bc.cx + 0.5) * TILE_PX_SIZE, wy: (bc.cy + 0.5) * TILE_PX_SIZE, color: '#facc15' }
        );
      }

      for (const tb of acts.towerBuilds) {
        addAction(
          `Tower +1 Floor at (${tb.x},${tb.y})`,
          'TOWER_BUILD',
          { x: tb.x, y: tb.y },
          () => buildTowerFloor(s, tb.x, tb.y),
          { wx: tb.x * TILE_PX_SIZE, wy: tb.y * TILE_PX_SIZE, color: '#cbd5e1' }
        );
      }

      for (const tc of acts.towerCaps) {
        addAction(
          `Cap Tower at (${tc.x},${tc.y})`,
          'TOWER_CAP',
          { x: tc.x, y: tc.y },
          () => capTower(s, tc.x, tc.y),
          { wx: tc.x * TILE_PX_SIZE, wy: tc.y * TILE_PX_SIZE - 24, color: '#cbd5e1' }
        );
      }

      for (const fm of acts.fairyMoves) {
        addAction(
          `Move Fairy to ${fm.kind} (${fm.x},${fm.y})`,
          'FAIRY_MOVE',
          { figureId: fm.figureId },
          () => moveFairy(s, fm.figureId),
          { wx: fm.x * TILE_PX_SIZE - 24, wy: fm.y * TILE_PX_SIZE - 24, color: '#6ee7b7' }
        );
      }

      const skipBtn = addAction('End Turn / Skip [Space]', 'SKIP_FIGURE', {}, () => skipFigureAction(s));
      if (skipBtn) {
        skipBtn.id = 'btn-skip-action';
        skipBtn.classList.add('btn-primary');
      }
    } else if (s.phase === PHASES.TOWER_CAPTURE && s.pendingTowerPos) {
      const tile = getTile(s.board, s.pendingTowerPos.x, s.pendingTowerPos.y);
      const targets = getTowerCaptureTargets(s, s.pendingTowerPos.x, s.pendingTowerPos.y, tile.towerHeight);
      for (const t of targets) {
        addAction(
          `Capture ${s.players[t.ownerId].name}'s ${t.kind} (${t.x},${t.y})`,
          'TOWER_CAPTURE',
          { figureId: t.id },
          () => captureTowerTarget(s, t.id),
          { wx: t.x * TILE_PX_SIZE, wy: t.y * TILE_PX_SIZE, color: '#ef4444' }
        );
      }
      addAction('Skip Capture [Space]', 'TOWER_CAPTURE', { figureId: null }, () => captureTowerTarget(s, null));
    } else if (s.phase === PHASES.DRAGON_MOVEMENT) {
      const moves = getDragonMoves(s);
      for (const m of moves) {
        addAction(
          `Move Dragon to (${m.x},${m.y}) [${s.dragonStepsLeft} left]`,
          'MOVE_DRAGON',
          m,
          () => moveDragonStep(s, m.x, m.y),
          { wx: m.x * TILE_PX_SIZE, wy: m.y * TILE_PX_SIZE, color: '#ef4444' }
        );
      }
    } else if (s.phase === PHASES.ARROW_BONUS) {
      const targets = getArrowBonusTargets(s);
      for (const t of targets.slice(0, 12)) {
        addAction(
          `Arrow ${s.arrowAction}: ${t.type} (${t.x},${t.y})`,
          'ARROW_BONUS',
          t,
          () => resolveArrowBonus(s, t),
          { wx: t.x * TILE_PX_SIZE, wy: t.y * TILE_PX_SIZE, color: '#3b82f6' }
        );
      }
      addAction('Skip Arrow Bonus [Space]', 'ARROW_BONUS', { skip: true }, () => resolveArrowBonus(s, { skip: true }));
    } else if (s.phase === PHASES.WAGON_MOVE) {
      const targets = getWagonMoveTargets(s);
      for (const t of targets) {
        addAction(
          `Move Wagon to ${t.type} (${t.x},${t.y})`,
          'WAGON_MOVE',
          t,
          () => moveWagon(s, t),
          { wx: t.x * TILE_PX_SIZE, wy: t.y * TILE_PX_SIZE, color: '#facc15' }
        );
      }
      addAction('Return Wagon to Supply [Space]', 'WAGON_MOVE', { skip: true }, () => moveWagon(s, { skip: true }));
    }

    if (s.expansions.tower && player.score >= 3 && s.phase !== PHASES.GAME_OVER && s.phase !== PHASES.DRAGON_MOVEMENT) {
      for (const other of s.players) {
        if (other.id === player.id) continue;
        if (other.prisoners.some((p) => p.ownerId === player.id)) {
          addAction(`Ransom Prisoner from ${other.name} (-3 pts)`, 'RANSOM_PRISONER', { captorId: other.id }, () => ransomPrisoner(s, other.id));
        }
      }
    }
  }

  _renderMobileDock() {
    const dock = document.getElementById('mobile-dock');
    if (!dock) return;
    dock.innerHTML = '';
    const s = this.state;
    if (!s) return;

    const activeSeat = getActiveSeatIndex(s);
    const activeP = s.players[activeSeat] || s.players[s.currentPlayerIndex];

    if (!this.isLocalPlayersTurn()) {
      const msg = document.createElement('div');
      msg.style.color = '#94a3b8';
      msg.style.fontSize = '13px';
      msg.textContent = s.phase === PHASES.GAME_OVER ? 'Match Finished!' : `Waiting for ${activeP.name}...`;
      dock.appendChild(msg);
      return;
    }

    if (s.phase === PHASES.PLACE_TILE) {
      const prevCanvas = document.createElement('canvas');
      prevCanvas.id = 'mob-preview-canvas';
      dock.appendChild(prevCanvas);
      this._renderActivePreview('mob-preview-canvas', 56);

      const ccw = document.createElement('button');
      ccw.className = 'btn';
      ccw.textContent = '↺';
      ccw.addEventListener('click', () => this.rotate(-1));

      const cw = document.createElement('button');
      cw.className = 'btn';
      cw.textContent = '↻';
      cw.addEventListener('click', () => this.rotate(1));

      const confirm = document.createElement('button');
      confirm.className = 'btn btn-primary';
      confirm.textContent = '✓ Place';
      confirm.disabled = !this.viewport.selectedGhost;
      confirm.addEventListener('click', () => this.viewport.confirmSelectedGhost());

      dock.append(ccw, cw, confirm);

      const remRiver = s.remainingRiver !== undefined ? s.remainingRiver : s.riverDeck.length;
      if (s.expansions.abbeyMayor && activeP.abbeyTile > 0 && remRiver === 0) {
        const holes = getLegalPlacements(s, TILE_ABBEY);
        const abBtn = document.createElement('button');
        abBtn.className = `btn${this.abbeyMode ? ' btn-accent active' : ' btn-accent'}`;
        abBtn.disabled = holes.length === 0;
        abBtn.textContent = this.abbeyMode ? 'Cancel Abbey' : 'Abbey';
        abBtn.addEventListener('click', () => {
          this.abbeyMode = !this.abbeyMode;
          this.refreshUI();
        });
        dock.appendChild(abBtn);
      }
      return;
    }

    // Figure / sub-phase scrollable pill buttons
    const desktopBtns = document.querySelectorAll('#action-panel .btn');
    desktopBtns.forEach((b) => {
      const clone = document.createElement('button');
      clone.className = 'btn';
      clone.textContent = b.textContent;
      clone.addEventListener('click', () => b.click());
      dock.appendChild(clone);
    });
  }

  openMobileDrawer(tab) {
    this.activeDrawerTab = tab;
    document.getElementById('mobile-drawer').style.display = 'flex';
    document.getElementById('mob-drawer-title').textContent = tab.toUpperCase();
    this._renderMobileDrawerContent(tab);
  }

  closeMobileDrawer() {
    this.activeDrawerTab = null;
    document.getElementById('mobile-drawer').style.display = 'none';
  }

  _renderMobileDrawerContent(tab) {
    const body = document.getElementById('mob-drawer-body');
    body.innerHTML = '';

    if (tab === 'scores') {
      const sb = document.getElementById('scoreboard').cloneNode(true);
      sb.style.maxHeight = 'none';
      body.appendChild(sb);
    } else if (tab === 'log') {
      const log = document.getElementById('event-log').cloneNode(true);
      log.style.maxHeight = '55dvh';
      body.appendChild(log);
    } else if (tab === 'menu') {
      if (this.isMultiplayer && this.mp.roomCode) {
        const invBtn = document.createElement('button');
        invBtn.className = 'btn btn-accent';
        invBtn.textContent = `Share / Copy Room Link (${this.mp.roomCode})`;
        invBtn.addEventListener('click', () => this._shareOrCopyUrl(this.mp.getInviteUrl(false), ''));
        body.appendChild(invBtn);
      }

      const gfxBtn = document.createElement('button');
      gfxBtn.className = 'btn';
      gfxBtn.textContent = isUltraQuality() ? 'GFX: Ultra 2× (96×48)' : 'GFX: Std 1× (48×24)';
      gfxBtn.addEventListener('click', () => {
        toggleGfxQuality();
        gfxBtn.textContent = isUltraQuality() ? 'GFX: Ultra 2× (96×48)' : 'GFX: Std 1× (48×24)';
      });

      const glowBtn = document.createElement('button');
      glowBtn.className = 'btn';
      glowBtn.textContent = `CRT Glow: ${this.viewport.glowMode ? 'ON' : 'OFF'}`;
      glowBtn.addEventListener('click', () => {
        this.toggleGlow();
        glowBtn.textContent = `CRT Glow: ${this.viewport.glowMode ? 'ON' : 'OFF'}`;
      });

      const muteBtn = document.createElement('button');
      muteBtn.className = 'btn';
      muteBtn.textContent = `Turn Sound: ${this.muted ? 'OFF' : 'ON'}`;
      muteBtn.addEventListener('click', () => {
        this.muted = !this.muted;
        muteBtn.textContent = `Turn Sound: ${this.muted ? 'OFF' : 'ON'}`;
      });

      const helpBtn = document.createElement('button');
      helpBtn.className = 'btn';
      helpBtn.textContent = 'Legend & Controls';
      helpBtn.addEventListener('click', () => {
        this.closeMobileDrawer();
        document.getElementById('help-modal').style.display = 'flex';
      });

      const expBtn = document.createElement('button');
      expBtn.className = 'btn';
      expBtn.textContent = 'Export JSON Save';
      expBtn.addEventListener('click', () => exportStateJSON(this.state, 'carcassonne'));

      const exitBtn = document.createElement('button');
      exitBtn.className = 'btn';
      exitBtn.textContent = 'Exit to Main Menu';
      exitBtn.addEventListener('click', () => this.exitToMenu());

      body.append(gfxBtn, glowBtn, muteBtn, helpBtn, expBtn, exitBtn);
    }
  }

  _renderScoreboard() {
    const sb = document.getElementById('scoreboard');
    sb.innerHTML = '';
    const s = this.state;
    const lobbySeats = this.isMultiplayer && this.mp.lobby ? this.mp.lobby.seats : null;

    for (const p of s.players) {
      const row = document.createElement('div');
      row.className = `score-row${p.id === s.currentPlayerIndex ? ' active' : ''}`;

      const seatInfo = lobbySeats ? lobbySeats[p.id] : null;
      const dotHtml = seatInfo
        ? `<span class="presence-dot ${seatInfo.connected ? 'online' : 'offline'}" style="margin-right:4px;"></span>`
        : '';

      const top = document.createElement('div');
      top.className = 'score-top';
      top.innerHTML = `<span style="color:${p.color}">${dotHtml}■ ${p.name}${p.isBot ? ' [AI]' : ''}</span><span>${p.score} pts</span>`;

      if (this.isMultiplayer && this.mp.role === 'host' && p.id > 0 && !p.isBot && s.phase !== PHASES.GAME_OVER) {
        const botBtn = document.createElement('button');
        botBtn.className = 'btn btn-sm carc-bot-seat-btn';
        botBtn.style.cssText = 'padding:1px 6px;font-size:10px;margin-left:6px;';
        botBtn.title = 'Convert stuck/disconnected player to AI Bot';
        botBtn.textContent = '→ Bot';
        botBtn.onclick = async () => {
          p.isBot = true;
          let guard = 0;
          while (s.phase !== PHASES.GAME_OVER && guard < 120) {
            const activeIdx = getActiveSeatIndex(s);
            if (!s.players[activeIdx]?.isBot) break;
            if (!stepBot(s)) break;
            guard++;
          }
          await this.mp.pushState({ state: sanitizeStateForNetwork(s) }, this.mp.lastSeq);
          this.mp.saveHostState('carcassonne', serializeState(s));
          this.refreshUI();
        };
        top.appendChild(botBtn);
      }

      const parts = [`M:${p.meeples}`];
      if (s.expansions.abbot) parts.push(`Abbot:${p.abbot}`);
      if (s.expansions.innsCathedrals) parts.push(`Big:${p.bigMeeple}`);
      if (s.expansions.tradersBuilders) {
        parts.push(`B:${p.builder} P:${p.pig}`);
        parts.push(`W:${p.tradeGoods.WINE}/G:${p.tradeGoods.GRAIN}/L:${p.tradeGoods.CLOTH}`);
      }
      if (s.expansions.abbeyMayor) {
        parts.push(`Y:${p.mayor} b:${p.barn} Wg:${p.wagon} Abbey:${p.abbeyTile > 0 ? '1' : 'Used'}`);
      }
      if (s.expansions.tower) {
        parts.push(`Twr:${p.towerFloors} Pris:${p.prisoners.length}`);
      }

      const sup = document.createElement('div');
      sup.className = 'score-supply';
      sup.textContent = parts.join(' · ');

      row.append(top, sup);
      sb.appendChild(row);
    }
  }

  _renderEventLog() {
    const el = document.getElementById('event-log');
    el.innerHTML = '';
    const recent = this.state.historyLog.slice(-40);
    for (const line of recent) {
      const div = document.createElement('div');
      div.textContent = line;
      el.appendChild(div);
    }
    el.scrollTop = el.scrollHeight;
  }

  updateHoverBar(tile, tx, ty) {
    const bar = document.getElementById('hover-bar');
    if (!tile) {
      bar.textContent = `(${tx}, ${ty}) Empty · Drag to pan · Scroll/Pinch to zoom`;
      return;
    }
    const figs = this.state.figures.filter((f) => f.x === tx && f.y === ty);
    const figText = figs.length > 0
      ? ' | Figures: ' + figs.map((f) => `${this.state.players[f.ownerId].name} ${f.kind}`).join(', ')
      : '';
    const twrText = tile.towerHeight > 0 ? ` | Tower H:${tile.towerHeight}${tile.towerCapped ? ' (Capped)' : ''}` : '';
    const desc = this.state.expansions?.abbot ? tile.def.description : tile.def.description.replace(' + Garden', '');
    bar.textContent = `(${tx}, ${ty}) [${tile.def.id}] ${desc}${twrText}${figText}`;
  }
}
