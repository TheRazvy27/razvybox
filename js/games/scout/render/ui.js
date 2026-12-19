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
import { stepScoutBot } from '../engine/bot.js';
import { executeScoutValidatedAction } from '../engine/mp-dispatch.js';
import {
  createScoutState,
  doesComboBeat,
  evaluateScoutCombo,
  getScoutAllowedActors,
  hydrateScoutClientState,
  sanitizeScoutStateForNetwork,
  SCT_PHASES,
} from '../engine/rules.js';
import { getCachedScoutCardCanvas } from './ascii-circus.js';

export class ScoutUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'local';
    this.privacyCurtain = true;
    this.seed = '';
    this.glow = true;
    this.muted = false;

    const pref = getPreferredColorIndex();
    const c0 = pref !== null ? pref : 6;
    const c1 = c0 === 1 ? 0 : 1;
    this.setupPlayers = [
      { name: 'Player 1', isBot: false, colorIndex: c0 },
      { name: 'Bot 2', isBot: true, colorIndex: c1 },
    ];

    this.state = null;
    this.isMultiplayer = false;
    this.selStart = null;
    this.selEnd = null;
    this.scoutDraft = null; // { side: 'LEFT'|'RIGHT', flip: false, useScoutAndShow: false }
    this.curtainClearedKey = '';
    this.lastActiveKey = '';
    this.botTimer = null;

    this._unsubGfx = onGfxQualityChange(() => {
      if (this.state && this.mode === 'game') {
        const btn = this.root.querySelector('#sct-gfx');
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
        const pill = this.root.querySelector('#sct-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeScoutValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          this.renderGame();
          await this.mp.pushState(sanitizeScoutStateForNetwork(this.state), item.seq);
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        this.state = hydrateScoutClientState(data.publicState, data.privateState, this.mp.seatIndex);
        this.selStart = null;
        this.selEnd = null;
        this.scoutDraft = null;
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
    const allowed = getScoutAllowedActors(this.state);
    const humanAllowed = allowed.find((id) => !this.state.players[id]?.isBot);
    if (humanAllowed !== undefined) return humanAllowed;
    const firstHuman = this.state.players.find((p) => !p.isBot);
    return firstHuman ? firstHuman.id : 0;
  }

  needsHotseatCurtain() {
    if (this.isMultiplayer || !this.privacyCurtain || !this.state) return false;
    if (this.state.phase === SCT_PHASES.ROUND_END || this.state.phase === SCT_PHASES.GAME_OVER) return false;
    const humans = this.state.players.filter((p) => !p.isBot);
    if (humans.length <= 1) return false;
    const allowed = getScoutAllowedActors(this.state);
    const activeHuman = allowed.find((id) => !this.state.players[id]?.isBot);
    if (activeHuman === undefined) return false;
    const key = `${this.state.round}:${this.state.phase}:${activeHuman}:${this.state.players[activeHuman].hand.length}`;
    return this.curtainClearedKey !== key;
  }

  renderSetup() {
    this.mode = 'local';
    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="sct-back-hub" class="btn btn-sm">← Back to Gamebox Hub</button>
            <span style="color:#fb923c;font-weight:bold;">SCOUT ASCII</span>
          </div>
          <header class="setup-header">
            <pre class="ascii-logo" style="color:#fb923c;">
 ____   ____ ___  _   _ _____ 
/ ___| / ___/ _ \\| | | |_   _|
\\___ \\| |  | | | | | | | | |  
 ___) | |__| |_| | |_| | | |  
|____/ \\____\\___/ \\___/  |_|  
            </pre>
            <p class="subtitle">20×26 CIRCUS-NEON DUAL CARDS · NO-REORDER HAND · 2–5 PLAYERS</p>
          </header>

          <div class="mode-switcher">
            <button id="sct-mode-local" class="btn btn-mode active">Local Game</button>
            <button id="sct-mode-host" class="btn btn-mode">Host Multiplayer Room</button>
          </div>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">PLAYERS (${this.setupPlayers.length}/5)</div>
              <div id="sct-players-list" class="players-list"></div>
              <button id="sct-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= 5 ? 'disabled' : ''}>+ Add Player</button>
            </div>
            <div class="panel">
              <div class="panel-title">OPTIONS</div>
              <label class="expansion-item" style="margin-bottom:10px;cursor:pointer;">
                <input type="checkbox" id="sct-curtain-toggle" ${this.privacyCurtain ? 'checked' : ''} />
                <span><strong>Hotseat Privacy Curtain</strong><br><small style="color:var(--text-dim);">Hides hand orientation & cards in pass-and-play</small></span>
              </label>
              <div class="option-row">
                <label>Seed (opt):</label>
                <input id="sct-seed" type="text" value="${this.seed}" placeholder="Random" />
              </div>
              <div id="sct-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="sct-start-btn" class="btn btn-primary btn-lg">▶ DEAL CIRCUS SHOW</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#sct-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#sct-mode-host').onclick = () => this.createHostLobby();
    this.root.querySelector('#sct-curtain-toggle').onchange = (e) => { this.privacyCurtain = e.target.checked; };
    this.root.querySelector('#sct-seed').oninput = (e) => { this.seed = e.target.value; };
    this.root.querySelector('#sct-add-player').onclick = () => {
      if (this.setupPlayers.length >= 5) return;
      const used = this.setupPlayers.map((p) => p.colorIndex);
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: getNextAvailableColorIndex(used),
      });
      this.renderSetup();
    };

    const listEl = this.root.querySelector('#sct-players-list');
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

    this.root.querySelector('#sct-start-btn').onclick = () => this.startLocalGame();
  }

  async createHostLobby() {
    try {
      await this.mp.fetchServerInfo();
      const hostName = this.setupPlayers[0]?.name || 'Host';
      const data = await this.mp.createRoom(hostName, 'scout');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#sct-setup-err');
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
            <button id="sct-leave-lobby" class="btn btn-sm">← Leave Room</button>
            <span style="color:#fb923c;font-weight:bold;">SCOUT LOBBY · ${lobby.roomCode}</span>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="sct-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="sct-copy-invite" class="btn btn-sm btn-primary">Copy Invite Link</button>
            </div>
          </div>
          <div class="panel">
            <div class="panel-title">SEATS (${lobby.seats.length}/5)</div>
            <div id="sct-lobby-seats" class="players-list"></div>
            ${isHost && lobby.seats.length < 5 ? '<button id="sct-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="sct-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < 2 ? 'disabled' : ''}>▶ DEAL CIRCUS SHOW</button>`
              : `<div class="subtitle">Waiting for Host to deal...</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#sct-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#sct-copy-invite').onclick = () => {
      navigator.clipboard?.writeText(inviteUrl);
    };
    if (isHost) {
      const addBotBtn = this.root.querySelector('#sct-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });
      this.root.querySelector('#sct-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return { name: s.name, isBot: !!s.isBot, color: pal.color, colorName: pal.name };
        });
        this.state = createScoutState({ players });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeScoutStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#sct-lobby-seats');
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
    this.state = createScoutState({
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
    if (this.state.phase === SCT_PHASES.ROUND_END || this.state.phase === SCT_PHASES.GAME_OVER) return;

    const allowed = getScoutAllowedActors(this.state);
    const botSeat = allowed.find((id) => this.state.players[id]?.isBot);
    if (botSeat === undefined) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepScoutBot(this.state, botSeat)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeScoutStateForNetwork(this.state), this.mp.lastSeq);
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
    const ok = executeScoutValidatedAction(this.state, seat, { type, payload });
    if (ok) {
      this.selStart = null;
      this.selEnd = null;
      this.scoutDraft = null;
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeScoutStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.renderGame();
      this.maybeScheduleBot();
    }
  }

  renderGame() {
    if (!this.state) return;
    const s = this.state;
    const mySeat = this.getMySeatIndex();
    const allowed = getScoutAllowedActors(s);
    const canAct = allowed.includes(mySeat);

    const activeKey = `${s.round}:${s.phase}:${allowed.join(',')}`;
    if (canAct && activeKey !== this.lastActiveKey && !this.muted) playTurnChime();
    this.lastActiveKey = activeKey;

    const curtainNeeded = this.needsHotseatCurtain();
    const myPlayer = s.players[mySeat] || s.players[0];

    let selectedCombo = null;
    let beatsTable = false;
    if (this.selStart !== null && this.selEnd !== null) {
      selectedCombo = evaluateScoutCombo(myPlayer.hand.slice(this.selStart, this.selEnd + 1));
      beatsTable = !!selectedCombo && (!s.tableShow || doesComboBeat(selectedCombo, s.tableShow.combo));
    }

    this.root.innerHTML = `
      <div class="sab-shell">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#fb923c;">SCOUT</strong>
            <span>R${s.round}/${s.maxRounds}</span>
            <span>S&S Tokens: <strong style="color:var(--gold);">${myPlayer.snsTokens}</strong></span>
            ${this.isMultiplayer ? `<span id="sct-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="sct-gfx" class="btn btn-sm">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="sct-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="sct-hub" class="btn btn-sm">Hub</button>
          </div>
        </header>

        <div class="sab-players-strip">
          ${s.players.map((p) => {
            const isCur = s.phase === SCT_PHASES.PLAY && p.id === s.currentPlayerIndex;
            return `
              <div class="sab-player-chip ${isCur ? 'active' : ''}" style="border-color:${isCur ? p.color : 'var(--border)'};">
                <span class="dot" style="background:${p.color};"></span>
                <span class="name">${p.name}</span>
                <span style="color:var(--gold);font-weight:bold;">${p.score} pts</span>
                <span style="color:var(--text-dim);font-size:11px;">Hand:${p.hand.length} Cap:${p.capturedCount} Tok:${p.scoutTokens}</span>
              </div>
            `;
          }).join('')}
        </div>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">
              <span>${s.lastActionText}</span>
            </div>

            ${this.renderTopModal(s, myPlayer, canAct)}

            <div class="panel" style="margin-bottom:10px;">
              <div class="panel-title">TABLE SHOW ${s.tableShow ? `(Owned by ${s.players[s.tableShow.ownerSeat]?.name} · ${s.tableShow.combo.type} ×${s.tableShow.combo.count})` : '(EMPTY — ANY VALID COMBO)'}</div>
              <div id="sct-table-cards" class="sct-cards-row"></div>
              ${s.phase === SCT_PHASES.PLAY && canAct && s.tableShow && !s.inScoutAndShow && s.tableShow.ownerSeat !== mySeat ? `
                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center;">
                  <button id="sct-scout-left" class="btn btn-sm btn-accent">◀ Scout Left (${s.tableShow.cards[0].top})</button>
                  ${s.tableShow.cards.length > 1 ? `<button id="sct-scout-right" class="btn btn-sm btn-accent">Scout Right (${s.tableShow.cards[s.tableShow.cards.length - 1].top}) ▶</button>` : ''}
                  ${this.scoutDraft ? `
                    <button id="sct-scout-flip" class="btn btn-sm ${this.scoutDraft.flip ? 'active' : ''}">Flip Card (${this.scoutDraft.flip ? 'BOTTOM UP' : 'TOP UP'})</button>
                    ${myPlayer.snsTokens > 0 ? `<button id="sct-scout-sns" class="btn btn-sm ${this.scoutDraft.useScoutAndShow ? 'active' : ''}">Use Scout & Show (${myPlayer.snsTokens})</button>` : ''}
                    <button id="sct-scout-cancel" class="btn btn-sm">Cancel Scout</button>
                  ` : ''}
                </div>
              ` : ''}
            </div>

            <div class="panel">
              <div class="panel-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;">
                <span>${myPlayer.name}'s NO-REORDER HAND (${myPlayer.hand.length})</span>
                ${selectedCombo ? `<span style="color:${beatsTable ? '#4ade80' : '#ef4444'};">${selectedCombo.type} ×${selectedCombo.count} (${selectedCombo.value}) ${beatsTable ? '✓ VALID SHOW' : '✕ TOO WEAK'}</span>` : ''}
              </div>
              <div id="sct-hand-cards" class="sct-cards-row"></div>
              ${s.phase === SCT_PHASES.PLAY && canAct && !this.scoutDraft ? `
                <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
                  <button id="sct-play-show" class="btn btn-primary" ${!beatsTable ? 'disabled' : ''}>▶ PLAY SHOW</button>
                  <button id="sct-clear-sel" class="btn btn-sm">Clear Selection</button>
                </div>
              ` : ''}
            </div>
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">SCOREBOARD</div>
            <div class="ll-tracker-list">
              ${s.players.map((p) => `
                <div class="ll-tracker-row">
                  <span style="color:${p.color};font-weight:bold;">${p.name}</span>
                  <span><strong style="color:var(--gold);">${p.score}</strong> pts</span>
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
              <p style="color:var(--text-dim);margin:10px 0;">Keep your dual-sided hand secret.</p>
              <button id="sct-reveal-curtain" class="btn btn-primary btn-lg">Reveal ${myPlayer.name}'s Hand</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    this.root.querySelector('#sct-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#sct-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#sct-hub').onclick = () => {
      this.destroy();
      if (this.onBackToHub) this.onBackToHub();
    };
    const revealBtn = this.root.querySelector('#sct-reveal-curtain');
    if (revealBtn) {
      revealBtn.onclick = () => {
        this.curtainClearedKey = `${s.round}:${s.phase}:${mySeat}:${myPlayer.hand.length}`;
        this.renderGame();
      };
    }

    // Render Table Show
    const tableEl = this.root.querySelector('#sct-table-cards');
    if (s.tableShow) {
      s.tableShow.cards.forEach((c) => {
        const src = getCachedScoutCardCanvas(c, { glow: this.glow });
        const cvs = document.createElement('canvas');
        cvs.width = src.width;
        cvs.height = src.height;
        cvs.className = 'sct-card-canvas';
        cvs.getContext('2d').drawImage(src, 0, 0);
        tableEl.appendChild(cvs);
      });
    } else {
      tableEl.innerHTML = '<span style="color:var(--text-dim);">No active Show on table.</span>';
    }

    // Render Hand + insertion slots when Scouting
    const handEl = this.root.querySelector('#sct-hand-cards');
    const makeInsertBtn = (idx) => {
      const btn = document.createElement('button');
      btn.className = 'btn btn-sm btn-accent sct-insert-slot';
      btn.textContent = '+';
      btn.title = `Insert here (slot ${idx})`;
      btn.onclick = () => {
        this.dispatchAction('SCOUT', {
          side: this.scoutDraft.side,
          flip: this.scoutDraft.flip,
          insertIdx: idx,
          useScoutAndShow: this.scoutDraft.useScoutAndShow,
        });
      };
      return btn;
    };

    if (this.scoutDraft) handEl.appendChild(makeInsertBtn(0));
    myPlayer.hand.forEach((card, idx) => {
      const isSel =
        this.selStart !== null &&
        this.selEnd !== null &&
        idx >= this.selStart &&
        idx <= this.selEnd;
      const wrap = document.createElement('div');
      wrap.className = `sct-hand-card ${isSel ? 'selected' : ''}`;
      const src = getCachedScoutCardCanvas(card, { hidden: !!card.hidden, selected: isSel, glow: this.glow });
      const cvs = document.createElement('canvas');
      cvs.width = src.width;
      cvs.height = src.height;
      cvs.className = 'sct-card-canvas';
      cvs.getContext('2d').drawImage(src, 0, 0);
      wrap.appendChild(cvs);

      if (s.phase === SCT_PHASES.PLAY && canAct && !this.scoutDraft && !card.hidden) {
        wrap.style.cursor = 'pointer';
        wrap.onclick = () => {
          if (this.selStart === null) {
            this.selStart = idx;
            this.selEnd = idx;
          } else if (idx >= this.selStart && idx <= this.selEnd && this.selStart === this.selEnd) {
            this.selStart = null;
            this.selEnd = null;
          } else {
            const a = Math.min(this.selStart, idx);
            const b = Math.max(this.selEnd, idx);
            this.selStart = a;
            this.selEnd = b;
          }
          this.renderGame();
        };
      }
      handEl.appendChild(wrap);
      if (this.scoutDraft) handEl.appendChild(makeInsertBtn(idx + 1));
    });

    this.bindControls();
  }

  renderTopModal(s, myPlayer, canAct) {
    if (s.phase === SCT_PHASES.ROUND_END || s.phase === SCT_PHASES.GAME_OVER) {
      const isOver = s.phase === SCT_PHASES.GAME_OVER;
      const canNext = !this.isMultiplayer || this.mp.role === 'host';
      return `
        <div class="panel" style="border-color:var(--gold);margin-bottom:10px;">
          <div class="panel-title">${isOver ? 'MATCH COMPLETE!' : `ROUND ${s.round} COMPLETE`}</div>
          ${s.lastRoundSummary ? `
            <div style="font-size:12px;margin-bottom:8px;">
              ${s.lastRoundSummary.breakdown.map((b) => `<div><strong>${b.name}:</strong> ${b.roundPts >= 0 ? `+${b.roundPts}` : b.roundPts} (Total: ${b.total})</div>`).join('')}
            </div>
          ` : ''}
          ${isOver
            ? `<button id="sct-play-again" class="btn btn-primary">Return to Setup</button>`
            : canNext
              ? `<button id="sct-next-round" class="btn btn-primary">▶ Deal Round ${s.round + 1}</button>`
              : `<span style="color:var(--text-dim);">Waiting for Host...</span>`}
        </div>
      `;
    }

    if (s.phase === SCT_PHASES.FLIP_DECISION) {
      if (!canAct) {
        return `<div class="panel" style="margin-bottom:10px;color:#4ade80;">Hand orientation locked ✓ — waiting for other players...</div>`;
      }
      return `
        <div class="panel" style="border-color:#fb923c;margin-bottom:10px;">
          <div class="panel-title">${myPlayer.name}: CHOOSE HAND ORIENTATION (CANNOT REORDER LATER)</div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button id="sct-keep-hand" class="btn btn-primary">✓ Keep As-Is</button>
            <button id="sct-flip-hand" class="btn btn-accent">↻ Flip Entire Hand 180°</button>
          </div>
        </div>
      `;
    }
    return '';
  }

  bindControls() {
    const keepBtn = this.root.querySelector('#sct-keep-hand');
    if (keepBtn) keepBtn.onclick = () => this.dispatchAction('FLIP_HAND', { flip: false });

    const flipBtn = this.root.querySelector('#sct-flip-hand');
    if (flipBtn) flipBtn.onclick = () => this.dispatchAction('FLIP_HAND', { flip: true });

    const nextBtn = this.root.querySelector('#sct-next-round');
    if (nextBtn) nextBtn.onclick = () => this.dispatchAction('NEXT_ROUND', {});

    const againBtn = this.root.querySelector('#sct-play-again');
    if (againBtn) {
      againBtn.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }

    const playShow = this.root.querySelector('#sct-play-show');
    if (playShow) {
      playShow.onclick = () => this.dispatchAction('SHOW', { startIdx: this.selStart, endIdx: this.selEnd });
    }
    const clearSel = this.root.querySelector('#sct-clear-sel');
    if (clearSel) {
      clearSel.onclick = () => {
        this.selStart = null;
        this.selEnd = null;
        this.renderGame();
      };
    }

    const scL = this.root.querySelector('#sct-scout-left');
    if (scL) {
      scL.onclick = () => {
        this.scoutDraft = { side: 'LEFT', flip: false, useScoutAndShow: false };
        this.selStart = null;
        this.selEnd = null;
        this.renderGame();
      };
    }
    const scR = this.root.querySelector('#sct-scout-right');
    if (scR) {
      scR.onclick = () => {
        this.scoutDraft = { side: 'RIGHT', flip: false, useScoutAndShow: false };
        this.selStart = null;
        this.selEnd = null;
        this.renderGame();
      };
    }
    const scFlip = this.root.querySelector('#sct-scout-flip');
    if (scFlip) {
      scFlip.onclick = () => {
        this.scoutDraft.flip = !this.scoutDraft.flip;
        this.renderGame();
      };
    }
    const scSns = this.root.querySelector('#sct-scout-sns');
    if (scSns) {
      scSns.onclick = () => {
        this.scoutDraft.useScoutAndShow = !this.scoutDraft.useScoutAndShow;
        this.renderGame();
      };
    }
    const scCancel = this.root.querySelector('#sct-scout-cancel');
    if (scCancel) {
      scCancel.onclick = () => {
        this.scoutDraft = null;
        this.renderGame();
      };
    }
  }
}
