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
import { stepIncanGoldBot } from '../engine/bot.js';
import { executeIncanGoldValidatedAction } from '../engine/mp-dispatch.js';
import {
  createIncanGoldState,
  getIncanGoldAllowedActors,
  hydrateIncanGoldClientState,
  IG_PHASES,
  sanitizeIncanGoldStateForNetwork,
} from '../engine/rules.js';
import { getCachedIncanChamberCanvas } from './ascii-temple.js';

export class IncanGoldUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'local';
    this.privacyCurtain = true;
    this.seed = '';
    this.glow = true;
    this.muted = false;

    const pref = getPreferredColorIndex();
    const c0 = pref !== null ? pref : 3;
    const c1 = c0 === 0 ? 1 : 0;
    const c2 = c0 === 2 ? 1 : 2;
    this.setupPlayers = [
      { name: 'Explorer 1', isBot: false, colorIndex: c0 },
      { name: 'Bot 2', isBot: true, colorIndex: c1 },
      { name: 'Bot 3', isBot: true, colorIndex: c2 },
    ];

    this.state = null;
    this.isMultiplayer = false;
    this.curtainClearedKey = '';
    this.lastActiveKey = '';
    this.botTimer = null;

    this._unsubGfx = onGfxQualityChange(() => {
      if (this.state && this.mode === 'game') {
        const btn = this.root.querySelector('#ig-gfx');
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
        const pill = this.root.querySelector('#ig-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeIncanGoldValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          await this.mp.pushState(sanitizeIncanGoldStateForNetwork(this.state), item.seq);
          this.renderGame();
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        this.state = hydrateIncanGoldClientState(data.publicState, data.privateState, this.mp.seatIndex);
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
    const allowed = getIncanGoldAllowedActors(this.state);
    const humanAllowed = allowed.find((id) => !this.state.players[id]?.isBot);
    if (humanAllowed !== undefined) return humanAllowed;
    const firstHuman = this.state.players.find((p) => !p.isBot);
    return firstHuman ? firstHuman.id : 0;
  }

  needsHotseatCurtain() {
    if (this.isMultiplayer || !this.privacyCurtain || !this.state) return false;
    if (this.state.phase !== IG_PHASES.DECISION) return false;
    const humans = this.state.players.filter((p) => !p.isBot && p.inTemple);
    if (humans.length <= 1) return false;
    const allowed = getIncanGoldAllowedActors(this.state);
    const activeHuman = allowed.find((id) => !this.state.players[id]?.isBot);
    if (activeHuman === undefined) return false;
    const key = `${this.state.expedition}:${this.state.revealedPath.length}:${activeHuman}`;
    return this.curtainClearedKey !== key;
  }

  renderSetup() {
    this.mode = 'local';
    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="ig-back-hub" class="btn btn-sm">← Back to Gamebox Hub</button>
            <span style="color:#facc15;font-weight:bold;">INCAN GOLD ASCII</span>
          </div>
          <header class="setup-header">
            <pre class="ascii-logo" style="color:#facc15;">
 ___ _   _  ____    _    _   _    ____  ___  _     ____  
|_ _| \\ | |/ ___|  / \\  | \\ | |  / ___|/ _ \\| |   |  _ \\ 
 | ||  \\| | |     / _ \\ |  \\| | | |  _| | | | |   | | | |
 | || |\\  | |___ / ___ \\| |\\  | | |_| | |_| | |___| |_| |
|___|_| \\_|\\____/_/   \\_\\_| \\_|  \\____|\\___/|_____|____/ 
            </pre>
            <p class="subtitle">TORCH-LIT MAYAN TEMPLE · SIMULTANEOUS PUSH-YOUR-LUCK · 3–8 PLAYERS</p>
          </header>

          <div class="mode-switcher">
            <button id="ig-mode-local" class="btn btn-mode active">Local Game</button>
            <button id="ig-mode-host" class="btn btn-mode">Host Multiplayer Room</button>
          </div>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">EXPLORERS (${this.setupPlayers.length}/8)</div>
              <div id="ig-players-list" class="players-list"></div>
              <button id="ig-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= 8 ? 'disabled' : ''}>+ Add Explorer</button>
            </div>
            <div class="panel">
              <div class="panel-title">OPTIONS</div>
              <label class="expansion-item" style="margin-bottom:10px;cursor:pointer;">
                <input type="checkbox" id="ig-curtain-toggle" ${this.privacyCurtain ? 'checked' : ''} />
                <span><strong>Hotseat Privacy Curtain</strong><br><small style="color:var(--text-dim);">Hides Stay/Retreat votes in pass-and-play</small></span>
              </label>
              <div class="option-row">
                <label>Seed (opt):</label>
                <input id="ig-seed" type="text" value="${this.seed}" placeholder="Random" />
              </div>
              <div id="ig-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="ig-start-btn" class="btn btn-primary btn-lg">▶ ENTER TEMPLE</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#ig-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#ig-mode-host').onclick = () => this.createHostLobby();
    this.root.querySelector('#ig-curtain-toggle').onchange = (e) => {
      this.privacyCurtain = e.target.checked;
    };
    this.root.querySelector('#ig-seed').oninput = (e) => { this.seed = e.target.value; };
    this.root.querySelector('#ig-add-player').onclick = () => {
      if (this.setupPlayers.length >= 8) return;
      const used = this.setupPlayers.map((p) => p.colorIndex);
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: getNextAvailableColorIndex(used),
      });
      this.renderSetup();
    };

    const listEl = this.root.querySelector('#ig-players-list');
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

    this.root.querySelector('#ig-start-btn').onclick = () => this.startLocalGame();
  }

  async createHostLobby() {
    try {
      await this.mp.fetchServerInfo();
      const hostName = this.setupPlayers[0]?.name || 'Host';
      const data = await this.mp.createRoom(hostName, 'incangold');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#ig-setup-err');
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
            <button id="ig-leave-lobby" class="btn btn-sm">← Leave Room</button>
            <span style="color:#facc15;font-weight:bold;">INCAN GOLD LOBBY · ${lobby.roomCode}</span>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="ig-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="ig-copy-invite" class="btn btn-sm btn-primary">Copy Invite Link</button>
            </div>
          </div>
          <div class="panel">
            <div class="panel-title">EXPLORERS (${lobby.seats.length}/8, Min 3)</div>
            <div id="ig-lobby-seats" class="players-list"></div>
            ${isHost && lobby.seats.length < 8 ? '<button id="ig-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="ig-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < 3 ? 'disabled' : ''}>▶ ENTER TEMPLE</button>`
              : `<div class="subtitle">Waiting for Host to start (3–8 explorers)...</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#ig-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#ig-copy-invite').onclick = () => {
      navigator.clipboard?.writeText(inviteUrl);
    };
    if (isHost) {
      const addBotBtn = this.root.querySelector('#ig-lobby-add-bot');
      if (addBotBtn) addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });
      this.root.querySelector('#ig-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s, idx) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return { name: s.name, isBot: !!s.isBot || (!s.claimed && idx > 0), color: pal.color, colorName: pal.name };
        });
        this.state = createIncanGoldState({ players });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeIncanGoldStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#ig-lobby-seats');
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
        name: p.name.trim() || 'Explorer',
        isBot: p.isBot,
        color: pal.color,
        colorName: pal.name,
      };
    });
    const seedNum = this.seed.trim() ? Number(this.seed.trim()) : null;
    this.isMultiplayer = false;
    this.state = createIncanGoldState({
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
    if (this.state.phase !== IG_PHASES.DECISION) return;

    const allowed = getIncanGoldAllowedActors(this.state);
    const botSeat = allowed.find((id) => this.state.players[id]?.isBot);
    if (botSeat === undefined) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepIncanGoldBot(this.state, botSeat)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeIncanGoldStateForNetwork(this.state), this.mp.lastSeq);
        }
        this.renderGame();
        this.maybeScheduleBot();
      }
    }, 450);
  }

  async dispatchAction(type, payload) {
    if (!this.state) return;
    const seat = this.getMySeatIndex();
    if (this.isMultiplayer && this.mp.role !== 'host') {
      await this.mp.submitAction(type, payload);
      return;
    }
    const ok = executeIncanGoldValidatedAction(this.state, seat, { type, payload });
    if (ok) {
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeIncanGoldStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.renderGame();
      this.maybeScheduleBot();
    }
  }

  renderGame() {
    if (!this.state) return;
    const s = this.state;
    const mySeat = this.getMySeatIndex();
    const allowed = getIncanGoldAllowedActors(s);
    const canAct = allowed.includes(mySeat);

    const activeKey = `${s.expedition}:${s.phase}:${s.revealedPath.length}:${allowed.join(',')}`;
    if (canAct && activeKey !== this.lastActiveKey && !this.muted) playTurnChime();
    this.lastActiveKey = activeKey;

    const curtainNeeded = this.needsHotseatCurtain();
    const myPlayer = s.players[mySeat] || s.players[0];
    const pathGems = s.revealedPath.reduce((acc, e) => acc + e.remainderGems, 0);

    this.root.innerHTML = `
      <div class="sab-shell ${s.collapsed ? 'skull-flash' : ''}">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#facc15;">INCAN GOLD</strong>
            <span>Exp ${s.expedition}/5</span>
            <span>Path Loot: <strong style="color:#ff4d6d;">${pathGems}◆</strong></span>
            <span>Deck: <strong>${s.expeditionDeck.length}</strong></span>
            ${this.isMultiplayer ? `<span id="ig-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="ig-gfx" class="btn btn-sm">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="ig-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="ig-hub" class="btn btn-sm">Hub</button>
          </div>
        </header>

        <div class="sab-players-strip">
          ${s.players.map((p) => {
            const locked = !!s.decisions[p.id];
            return `
              <div class="sab-player-chip" style="border-color:${p.inTemple ? p.color : 'var(--border)'};">
                <span class="dot" style="background:${p.color};"></span>
                <span class="name">${p.name}</span>
                <span style="color:var(--gold);font-weight:bold;">Chest: ${p.campChest}◆</span>
                ${p.inTemple
                  ? `<span style="color:#2dd4bf;">Pocket: ${p.pocket}◆ ${locked ? '✓' : '…'}</span>`
                  : `<span style="color:var(--text-dim);">CAMP</span>`}
              </div>
            `;
          }).join('')}
        </div>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">
              <span>${s.lastActionText}</span>
            </div>

            ${this.renderControls(s, myPlayer, canAct)}

            <div class="ig-corridor-grid" id="ig-corridor"></div>
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">CAMP CHESTS</div>
            <div class="ll-tracker-list">
              ${s.players.map((p) => `
                <div class="ll-tracker-row">
                  <span style="color:${p.color};font-weight:bold;">${p.name}</span>
                  <span><strong style="color:var(--gold);">${p.campChest}◆</strong> ${p.inTemple ? `(+${p.pocket})` : ''}</span>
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
              <p style="color:var(--text-dim);margin:10px 0;">Secretly choose whether to Stay or Retreat to Camp.</p>
              <button id="ig-reveal-curtain" class="btn btn-primary btn-lg">Reveal ${myPlayer.name}'s Choice</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    this.root.querySelector('#ig-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#ig-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#ig-hub').onclick = () => {
      this.destroy();
      if (this.onBackToHub) this.onBackToHub();
    };
    const revealBtn = this.root.querySelector('#ig-reveal-curtain');
    if (revealBtn) {
      revealBtn.onclick = () => {
        this.curtainClearedKey = `${s.expedition}:${s.revealedPath.length}:${mySeat}`;
        this.renderGame();
      };
    }

    const corrEl = this.root.querySelector('#ig-corridor');
    s.revealedPath.forEach((entry, idx) => {
      const slot = document.createElement('div');
      slot.className = 'ig-chamber-slot panel';
      const lbl = document.createElement('div');
      lbl.className = 'll-slot-label';
      lbl.textContent = `Chamber ${idx + 1}`;
      slot.appendChild(lbl);

      const src = getCachedIncanChamberCanvas(entry, { glow: this.glow });
      const cvs = document.createElement('canvas');
      cvs.width = src.width;
      cvs.height = src.height;
      cvs.className = 'ig-chamber-canvas';
      cvs.getContext('2d').drawImage(src, 0, 0);
      slot.appendChild(cvs);
      corrEl.appendChild(slot);
    });

    this.bindControls();
  }

  renderControls(s, myPlayer, canAct) {
    if (s.phase === IG_PHASES.EXPEDITION_END || s.phase === IG_PHASES.GAME_OVER) {
      const isOver = s.phase === IG_PHASES.GAME_OVER;
      const canNext = !this.isMultiplayer || this.mp.role === 'host';
      return `
        <div class="panel" style="border-color:var(--gold);margin-bottom:10px;">
          <div class="panel-title">${isOver ? 'ALL 5 EXPEDITIONS COMPLETE!' : `EXPEDITION ${s.expedition} COMPLETE`}</div>
          ${isOver
            ? `<button id="ig-play-again" class="btn btn-primary">Return to Setup</button>`
            : canNext
              ? `<button id="ig-next-exp" class="btn btn-primary">▶ Start Expedition ${s.expedition + 1}</button>`
              : `<span style="color:var(--text-dim);">Waiting for Host...</span>`}
        </div>
      `;
    }

    if (!myPlayer.inTemple) {
      return `<div class="panel" style="margin-bottom:10px;color:var(--text-dim);">You are safely back in Camp (${myPlayer.campChest}◆). Waiting for remaining explorers...</div>`;
    }

    if (!canAct) {
      return `<div class="panel" style="margin-bottom:10px;color:#4ade80;">Choice Locked In ✓ — Waiting for other explorers...</div>`;
    }

    return `
      <div class="panel" style="border-color:#facc15;margin-bottom:10px;">
        <div class="panel-title">${myPlayer.name} (Pocket: ${myPlayer.pocket}◆) — CHOOSE SECRETLY</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <button id="ig-stay" class="btn btn-danger">🔥 KEEP GOING</button>
          <button id="ig-retreat" class="btn btn-primary">⛺ RETREAT TO CAMP</button>
        </div>
      </div>
    `;
  }

  bindControls() {
    const stay = this.root.querySelector('#ig-stay');
    if (stay) stay.onclick = () => this.dispatchAction('DECISION', { choice: 'STAY' });

    const retreat = this.root.querySelector('#ig-retreat');
    if (retreat) retreat.onclick = () => this.dispatchAction('DECISION', { choice: 'RETREAT' });

    const nextExp = this.root.querySelector('#ig-next-exp');
    if (nextExp) nextExp.onclick = () => this.dispatchAction('NEXT_EXPEDITION', {});

    const again = this.root.querySelector('#ig-play-again');
    if (again) {
      again.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }
  }
}
