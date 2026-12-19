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
import { stepHanabiBot } from '../engine/bot.js';
import { executeHanabiValidatedAction, getHanabiActiveSeatIndex } from '../engine/mp-dispatch.js';
import {
  createHanabiState,
  getHanabiScore,
  HAN_COLOR_META,
  HAN_PHASES,
  hydrateHanabiClientState,
  sanitizeHanabiStateForNetwork,
} from '../engine/rules.js';
import { getCachedHanabiCardCanvas } from './ascii-fireworks.js';

export class HanabiUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'local';
    this.rainbow = false;
    this.privacyCurtain = true;
    this.seed = '';
    this.glow = true;
    this.muted = false;

    const pref = getPreferredColorIndex();
    const c0 = pref !== null ? pref : 1;
    const c1 = c0 === 2 ? 0 : 2;
    this.setupPlayers = [
      { name: 'Player 1', isBot: false, colorIndex: c0 },
      { name: 'Bot 2', isBot: true, colorIndex: c1 },
    ];

    this.state = null;
    this.isMultiplayer = false;
    this.selectedSelfCard = null;
    this.clueTargetSeat = null;
    this.curtainClearedKey = '';
    this.lastActiveSeat = -1;
    this.botTimer = null;

    this._unsubGfx = onGfxQualityChange(() => {
      if (this.state && this.mode === 'game') {
        const btn = this.root.querySelector('#han-gfx');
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
        const pill = this.root.querySelector('#han-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeHanabiValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          this.renderGame();
          await this.mp.pushState(sanitizeHanabiStateForNetwork(this.state), item.seq);
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        this.state = hydrateHanabiClientState(data.publicState, data.privateState);
        this.selectedSelfCard = null;
        this.clueTargetSeat = null;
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

  needsHotseatCurtain() {
    if (this.isMultiplayer || !this.privacyCurtain || !this.state) return false;
    if (this.state.phase === HAN_PHASES.GAME_OVER) return false;
    const humans = this.state.players.filter((p) => !p.isBot);
    if (humans.length <= 1) return false;
    const active = this.state.players[this.state.currentPlayerIndex];
    if (!active || active.isBot) return false;
    const key = `${this.state.currentPlayerIndex}:${this.state.deck.length}:${this.state.clueTokens}:${this.state.fuseStrikes}`;
    return this.curtainClearedKey !== key;
  }

  renderSetup() {
    this.mode = 'local';
    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="han-back-hub" class="btn btn-sm">← Back to Gamebox Hub</button>
            <span style="color:#38bdf8;font-weight:bold;">HANABI ASCII</span>
          </div>
          <header class="setup-header">
            <pre class="ascii-logo" style="color:#38bdf8;">
 _   _    _    _   _    _    ____  ___ 
| | | |  / \\  | \\ | |  / \\  | __ )|_ _|
| |_| | / _ \\ |  \\| | / _ \\ |  _ \\ | | 
|  _  |/ ___ \\| |\\  |/ ___ \\| |_) || | 
|_| |_/_/   \\_\\_| \\_/_/   \\_\\____/|___|
            </pre>
            <p class="subtitle">28×20 NEON FIREWORKS · REVERSE-INFO CO-OP · 2–5 PLAYERS</p>
          </header>

          <div class="mode-switcher">
            <button id="han-mode-local" class="btn btn-mode active">Local Game</button>
            <button id="han-mode-host" class="btn btn-mode">Host Multiplayer Room</button>
          </div>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">PLAYERS (${this.setupPlayers.length}/5)</div>
              <div id="han-players-list" class="players-list"></div>
              <button id="han-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= 5 ? 'disabled' : ''}>+ Add Player</button>
            </div>
            <div class="panel">
              <div class="panel-title">VARIANT & OPTIONS</div>
              <label class="expansion-item" style="margin-bottom:10px;cursor:pointer;">
                <input type="checkbox" id="han-rainbow-toggle" ${this.rainbow ? 'checked' : ''} />
                <span><strong>Rainbow 6th Suit (+10 cards, Max 30)</strong></span>
              </label>
              <label class="expansion-item" style="margin-bottom:10px;cursor:pointer;">
                <input type="checkbox" id="han-curtain-toggle" ${this.privacyCurtain ? 'checked' : ''} />
                <span><strong>Hotseat Privacy Curtain</strong><br><small style="color:var(--text-dim);">Masks own hand between human turns</small></span>
              </label>
              <div class="option-row">
                <label>Seed (opt):</label>
                <input id="han-seed" type="text" value="${this.seed}" placeholder="Random" />
              </div>
              <div id="han-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="han-start-btn" class="btn btn-primary btn-lg">▶ LIGHT THE FUSE</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#han-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#han-mode-host').onclick = () => this.createHostLobby();
    this.root.querySelector('#han-rainbow-toggle').onchange = (e) => { this.rainbow = e.target.checked; };
    this.root.querySelector('#han-curtain-toggle').onchange = (e) => { this.privacyCurtain = e.target.checked; };
    this.root.querySelector('#han-seed').oninput = (e) => { this.seed = e.target.value; };
    this.root.querySelector('#han-add-player').onclick = () => {
      if (this.setupPlayers.length >= 5) return;
      const used = this.setupPlayers.map((p) => p.colorIndex);
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: getNextAvailableColorIndex(used),
      });
      this.renderSetup();
    };

    const listEl = this.root.querySelector('#han-players-list');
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

    this.root.querySelector('#han-start-btn').onclick = () => this.startLocalGame();
  }

  async createHostLobby() {
    try {
      await this.mp.fetchServerInfo();
      const hostName = this.setupPlayers[0]?.name || 'Host';
      const data = await this.mp.createRoom(hostName, 'hanabi');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#han-setup-err');
      if (el) el.textContent = err.message;
    }
  }

  renderLobby(lobby) {
    this.mode = 'lobby';
    const isHost = this.mp.role === 'host';
    const inviteUrl = this.mp.getInviteUrl(false);
    const cfg = lobby.config || {};
    const rainbow = !!cfg.rainbow;

    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="han-leave-lobby" class="btn btn-sm">← Leave Room</button>
            <span style="color:#38bdf8;font-weight:bold;">HANABI LOBBY · ${lobby.roomCode}</span>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="han-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="han-copy-invite" class="btn btn-sm btn-primary">Copy Invite Link</button>
            </div>
          </div>
          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">SEATS (${lobby.seats.length}/5)</div>
              <div id="han-lobby-seats" class="players-list"></div>
              ${isHost && lobby.seats.length < 5 ? '<button id="han-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
            </div>
            <div class="panel">
              <div class="panel-title">OPTIONS</div>
              <label class="expansion-item">
                <input type="checkbox" id="han-lobby-rainbow" ${rainbow ? 'checked' : ''} ${!isHost ? 'disabled' : ''} />
                <span>Rainbow 6th Suit (+10 cards)</span>
              </label>
            </div>
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="han-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < 2 ? 'disabled' : ''}>▶ LIGHT THE FUSE</button>`
              : `<div class="subtitle">Waiting for Host to start...</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#han-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#han-copy-invite').onclick = () => {
      navigator.clipboard?.writeText(inviteUrl);
    };
    if (isHost) {
      this.root.querySelector('#han-lobby-rainbow').onchange = (e) => {
        this.mp.updateLobby({ config: { ...cfg, rainbow: e.target.checked } });
      };
      const addBotBtn = this.root.querySelector('#han-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });
      this.root.querySelector('#han-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return { name: s.name, isBot: !!s.isBot, color: pal.color, colorName: pal.name };
        });
        this.state = createHanabiState({ players, rainbow });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeHanabiStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#han-lobby-seats');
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
    this.state = createHanabiState({
      players,
      rainbow: this.rainbow,
      seed: Number.isFinite(seedNum) ? seedNum : null,
    });
    this.mode = 'game';
    this.renderGame();
    this.maybeScheduleBot();
  }

  maybeScheduleBot() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (!this.state || (this.isMultiplayer && this.mp.role !== 'host')) return;
    if (this.state.phase !== HAN_PHASES.PLAY) return;

    const active = this.state.players[this.state.currentPlayerIndex];
    if (!active || !active.isBot) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepHanabiBot(this.state)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeHanabiStateForNetwork(this.state), this.mp.lastSeq);
        }
        this.renderGame();
        this.maybeScheduleBot();
      }
    }, 550);
  }

  async dispatchAction(type, payload) {
    if (!this.state) return;
    const seat = this.getMySeatIndex();
    if (this.isMultiplayer && this.mp.role !== 'host') {
      await this.mp.submitAction(type, payload);
      return;
    }
    const ok = executeHanabiValidatedAction(this.state, seat, { type, payload });
    if (ok) {
      this.selectedSelfCard = null;
      this.clueTargetSeat = null;
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeHanabiStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.renderGame();
      this.maybeScheduleBot();
    }
  }

  renderGame() {
    if (!this.state) return;
    const s = this.state;
    const mySeat = this.getMySeatIndex();
    const isMyTurn = s.phase === HAN_PHASES.PLAY && getHanabiActiveSeatIndex(s) === mySeat;
    if (isMyTurn && this.lastActiveSeat !== mySeat && !this.muted) playTurnChime();
    this.lastActiveSeat = s.currentPlayerIndex;

    const curtainNeeded = this.needsHotseatCurtain();
    const curScore = getHanabiScore(s);
    const maxScore = s.colors.length * 5;

    this.root.innerHTML = `
      <div class="sab-shell ${s.fuseFlash ? 'skull-flash' : ''}">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#38bdf8;">HANABI</strong>
            <span>Score: <strong style="color:var(--gold);">${curScore}/${maxScore}</strong></span>
            <span style="color:#38bdf8;">Clues: ${'●'.repeat(s.clueTokens)}${'○'.repeat(s.maxClueTokens - s.clueTokens)} (${s.clueTokens}/8)</span>
            <span style="color:#ef4444;">Fuses: ${'✕'.repeat(s.fuseStrikes)}${'○'.repeat(s.maxFuseStrikes - s.fuseStrikes)} (${s.fuseStrikes}/3)</span>
            <span>Deck: <strong>${s.deck.length}</strong></span>
            ${this.isMultiplayer ? `<span id="han-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="han-gfx" class="btn btn-sm">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="han-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="han-hub" class="btn btn-sm">Hub</button>
          </div>
        </header>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">
              <span>${s.lastActionText}</span>
              ${s.fireworkBurst ? `<span style="color:var(--gold);font-weight:bold;margin-left:10px;">✦ * ✦ FIREWORK LAUNCHED: ${s.fireworkBurst}! ✦ * ✦</span>` : ''}
            </div>

            ${s.phase === HAN_PHASES.GAME_OVER ? `
              <div class="panel" style="border-color:var(--gold);margin-bottom:10px;">
                <div class="panel-title">FINAL SCORE: ${s.score}/${maxScore} — ${s.rating}</div>
                <button id="han-play-again" class="btn btn-primary">Return to Setup</button>
              </div>
            ` : ''}

            <div class="han-stacks-row" id="han-stacks"></div>

            <div id="han-clue-modal"></div>

            <div class="han-teammates-col" id="han-teammates"></div>

            <div class="panel" style="margin-top:10px;">
              <div class="panel-title">YOUR MYSTERY HAND (${s.players[mySeat]?.name}) ${isMyTurn ? '— CLICK A CARD TO PLAY OR DISCARD' : ''}</div>
              <div class="han-hand-row" id="han-self-hand"></div>
              ${isMyTurn && this.selectedSelfCard !== null ? `
                <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
                  <button id="han-play-btn" class="btn btn-primary">▶ Play Selected Card</button>
                  <button id="han-discard-btn" class="btn btn-danger" ${s.clueTokens >= s.maxClueTokens ? 'disabled title="Clue tokens already full (8/8)"' : ''}>Discard (+1 Clue)</button>
                  <button id="han-cancel-self" class="btn">Cancel</button>
                </div>
              ` : ''}
            </div>
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">DISCARD MATRIX</div>
            <div class="ll-tracker-list">
              ${s.colors.map((c) => {
                const nums = s.discardPile.filter((d) => d.color === c).map((d) => d.number).sort((a, b) => a - b);
                return `
                  <div class="ll-tracker-row">
                    <span style="color:${HAN_COLOR_META[c].hex};font-weight:bold;">${HAN_COLOR_META[c].name}</span>
                    <span>${nums.join(' ') || '—'}</span>
                  </div>
                `;
              }).join('')}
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
              <h3 style="color:${s.players[mySeat]?.color};">Pass Device to ${s.players[mySeat]?.name}</h3>
              <p style="color:var(--text-dim);margin:10px 0;">Your own cards are masked so only teammates see them.</p>
              <button id="han-reveal-curtain" class="btn btn-primary btn-lg">Reveal View</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    this.root.querySelector('#han-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#han-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#han-hub').onclick = () => {
      this.destroy();
      if (this.onBackToHub) this.onBackToHub();
    };
    const revealBtn = this.root.querySelector('#han-reveal-curtain');
    if (revealBtn) {
      revealBtn.onclick = () => {
        this.curtainClearedKey = `${s.currentPlayerIndex}:${s.deck.length}:${s.clueTokens}:${s.fuseStrikes}`;
        this.renderGame();
      };
    }
    const againBtn = this.root.querySelector('#han-play-again');
    if (againBtn) {
      againBtn.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }

    // Firework Stacks
    const stacksEl = this.root.querySelector('#han-stacks');
    for (const c of s.colors) {
      const val = s.stacks[c] || 0;
      const box = document.createElement('div');
      box.className = 'han-stack-card panel';
      box.style.borderColor = HAN_COLOR_META[c].hex;
      box.innerHTML = `<div style="color:${HAN_COLOR_META[c].hex};font-weight:bold;">${HAN_COLOR_META[c].name}</div><div style="font-size:20px;font-weight:bold;">${val}/5</div>`;
      stacksEl.appendChild(box);
    }

    // Teammates' visible hands
    const matesEl = this.root.querySelector('#han-teammates');
    s.players
      .filter((p) => p.id !== mySeat)
      .forEach((p) => {
        const box = document.createElement('div');
        box.className = 'panel';
        box.style.marginTop = '8px';
        const hdr = document.createElement('div');
        hdr.className = 'panel-title';
        hdr.style.display = 'flex';
        hdr.style.justifyContent = 'space-between';
        hdr.innerHTML = `<span style="color:${p.color};">${p.name} ${p.id === s.currentPlayerIndex ? '(TURN)' : ''}</span>${isMyTurn && s.clueTokens >= 1 ? `<button class="btn btn-sm btn-primary han-clue-who" data-seat="${p.id}">Give Clue</button>` : ''}`;
        box.appendChild(hdr);

        const row = document.createElement('div');
        row.className = 'han-hand-row';
        p.hand.forEach((card) => {
          const src = getCachedHanabiCardCanvas(card, { isSelf: false, glow: this.glow });
          const cvs = document.createElement('canvas');
          cvs.width = src.width;
          cvs.height = src.height;
          cvs.className = 'han-card-canvas';
          cvs.getContext('2d').drawImage(src, 0, 0);
          row.appendChild(cvs);
        });
        box.appendChild(row);
        matesEl.appendChild(box);
      });

    // Clue Modal if giving clue
    if (isMyTurn && this.clueTargetSeat !== null) {
      const target = s.players[this.clueTargetSeat];
      const colorsInHand = [...new Set(target.hand.map((c) => c.color))];
      const numsInHand = [...new Set(target.hand.map((c) => c.number))].sort((a, b) => a - b);
      const modal = this.root.querySelector('#han-clue-modal');
      modal.innerHTML = `
        <div class="panel" style="border-color:#38bdf8;margin-top:8px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>Give Clue to ${target.name}</strong>
            <button id="han-cancel-clue" class="btn btn-sm">Cancel</button>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
            ${colorsInHand.map((c) => `<button class="btn btn-sm han-send-clue" data-type="COLOR" data-val="${c}" style="color:${HAN_COLOR_META[c].hex};">${HAN_COLOR_META[c].name}</button>`).join('')}
            ${numsInHand.map((n) => `<button class="btn btn-sm han-send-clue" data-type="NUMBER" data-val="${n}">#${n}</button>`).join('')}
          </div>
        </div>
      `;
      modal.querySelector('#han-cancel-clue').onclick = () => {
        this.clueTargetSeat = null;
        this.renderGame();
      };
      modal.querySelectorAll('.han-send-clue').forEach((btn) => {
        btn.onclick = () => {
          this.dispatchAction('GIVE_CLUE', {
            targetSeat: this.clueTargetSeat,
            clueType: btn.dataset.type,
            clueValue: btn.dataset.type === 'NUMBER' ? Number(btn.dataset.val) : btn.dataset.val,
          });
        };
      });
    }

    // Self hand (masked!)
    const selfEl = this.root.querySelector('#han-self-hand');
    const me = s.players[mySeat];
    if (me) {
      me.hand.forEach((card, idx) => {
        const wrap = document.createElement('div');
        wrap.className = `han-self-card ${this.selectedSelfCard === idx ? 'selected' : ''}`;
        const src = getCachedHanabiCardCanvas(card, { isSelf: true, glow: this.glow });
        const cvs = document.createElement('canvas');
        cvs.width = src.width;
        cvs.height = src.height;
        cvs.className = 'han-card-canvas';
        cvs.getContext('2d').drawImage(src, 0, 0);
        wrap.appendChild(cvs);
        if (isMyTurn) {
          wrap.style.cursor = 'pointer';
          wrap.onclick = () => {
            this.selectedSelfCard = idx;
            this.renderGame();
          };
        }
        selfEl.appendChild(wrap);
      });
    }

    this.root.querySelectorAll('.han-clue-who').forEach((btn) => {
      btn.onclick = () => {
        this.clueTargetSeat = Number(btn.dataset.seat);
        this.renderGame();
      };
    });

    const playBtn = this.root.querySelector('#han-play-btn');
    if (playBtn) playBtn.onclick = () => this.dispatchAction('PLAY_CARD', { cardIndex: this.selectedSelfCard });

    const discBtn = this.root.querySelector('#han-discard-btn');
    if (discBtn) discBtn.onclick = () => this.dispatchAction('DISCARD_CARD', { cardIndex: this.selectedSelfCard });

    const cancelSelf = this.root.querySelector('#han-cancel-self');
    if (cancelSelf) {
      cancelSelf.onclick = () => {
        this.selectedSelfCard = null;
        this.renderGame();
      };
    }
  }
}
