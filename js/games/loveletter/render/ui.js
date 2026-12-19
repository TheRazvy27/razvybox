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
import { getLoveLetterManifest, LL_CARD_META } from '../data/cards.js';
import { stepLoveLetterBot } from '../engine/bot.js';
import { executeLoveLetterValidatedAction, getLoveLetterActiveSeatIndex } from '../engine/mp-dispatch.js';
import {
  createLoveLetterState,
  getEligibleOpponents,
  getEligiblePrinceTargets,
  getLoveLetterLegalPlays,
  getLoveLetterRemainingTracker,
  hydrateLoveLetterClientState,
  LL_PHASES,
  playLoveLetterCard,
  resolveChancellorReturn,
  sanitizeLoveLetterStateForNetwork,
  startNextLoveLetterRound,
} from '../engine/rules.js';
import { getCachedTarotCanvas } from './ascii-tarot.js';

export class LoveLetterUI {
  constructor(rootEl, opts = {}) {
    this.root = rootEl;
    this.onBackToHub = opts.onBackToHub || null;
    this.mode = opts.prejoinedLobby ? 'lobby' : 'local';
    this.expanded = true; // Default ON: 21-card (2-6p)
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
    this.curtainClearedForKey = '';
    this.pendingCardIdx = null;
    this.pendingTargetSeat = null;
    this.chancellorKeepIdx = 0;
    this.dismissedNoticeKey = '';
    this.lastActiveSeat = -1;
    this.botTimer = null;

    this._unsubGfx = onGfxQualityChange(() => {
      if (this.state && this.mode === 'game') {
        const btn = this.root.querySelector('#ll-gfx');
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
        const pill = this.root.querySelector('#ll-conn-pill');
        if (pill) {
          pill.textContent = ok ? 'Connected' : 'Reconnecting...';
          pill.classList.toggle('offline', !ok);
        }
      },
      onHostReceiveAction: async (item) => {
        if (!this.state) return;
        const ok = executeLoveLetterValidatedAction(this.state, item.seatIndex, item.action);
        if (ok) {
          this.renderGame();
          await this.mp.pushState(sanitizeLoveLetterStateForNetwork(this.state), item.seq);
          this.maybeScheduleBot();
        }
      },
      onRemoteState: (data, status) => {
        if (status !== 'PLAYING' || !data.publicState) return;
        this.isMultiplayer = true;
        this.mode = 'game';
        this.state = hydrateLoveLetterClientState(data.publicState, data.privateState, this.mp.seatIndex);
        this.pendingCardIdx = null;
        this.pendingTargetSeat = null;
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
    if (this.state.phase === LL_PHASES.ROUND_END || this.state.phase === LL_PHASES.GAME_OVER) return false;
    const humans = this.state.players.filter((p) => !p.isBot && !p.eliminated);
    if (humans.length <= 1) return false;
    const active = this.state.players[this.state.currentPlayerIndex];
    if (!active || active.isBot) return false;
    const key = `${this.state.round}:${this.state.currentPlayerIndex}:${active.discards.length}`;
    return this.curtainClearedForKey !== key;
  }

  renderSetup() {
    this.mode = 'local';
    const maxP = this.expanded ? 6 : 4;
    if (this.setupPlayers.length > maxP) {
      this.setupPlayers = this.setupPlayers.slice(0, maxP);
    }

    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="ll-back-hub" class="btn btn-sm">← Back to Gamebox Hub</button>
            <span style="color:#f472b6;font-weight:bold;">LOVE LETTER ASCII</span>
          </div>
          <header class="setup-header">
            <pre class="ascii-logo" style="color:#f472b6;">
 _     ___ __   __ ___   _     ___ _____ _____ ___ ___ 
| |   / _ \\\\ \\ / /| __| | |   | __|_   _|_   _| __| _ \\
| |__| (_) |\\ V / | _|  | |__ | _|  | |   | | | _||   /
|____|\\___/  \\_/  |___| |____||___| |_|   |_| |___|_|_\\
            </pre>
            <p class="subtitle">48×32 COLORED ASCII TAROT · DEDUCTION & BLUFFING · 2–6 PLAYERS</p>
          </header>

          <div class="mode-switcher">
            <button id="ll-mode-local" class="btn btn-mode active">Local Game</button>
            <button id="ll-mode-host" class="btn btn-mode">Host Multiplayer Room</button>
          </div>

          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">PLAYERS (${this.setupPlayers.length}/${maxP})</div>
              <div id="ll-players-list" class="players-list"></div>
              <button id="ll-add-player" class="btn btn-sm" style="margin-top:8px;" ${this.setupPlayers.length >= maxP ? 'disabled' : ''}>+ Add Player</button>
            </div>
            <div class="panel">
              <div class="panel-title">EDITION & OPTIONS</div>
              <label class="expansion-item" style="margin-bottom:10px;cursor:pointer;">
                <input type="checkbox" id="ll-expanded-toggle" ${this.expanded ? 'checked' : ''} />
                <span><strong>Expanded 21-Card Edition (2–6p)</strong><br><small style="color:var(--text-dim);">Includes 0 Spy & 6 Chancellor (Uncheck for Classic 16-card 2–4p)</small></span>
              </label>
              <label class="expansion-item" style="margin-bottom:10px;cursor:pointer;">
                <input type="checkbox" id="ll-curtain-toggle" ${this.privacyCurtain ? 'checked' : ''} />
                <span><strong>Hotseat Privacy Curtain</strong><br><small style="color:var(--text-dim);">Pass-the-device veil when 2+ humans share a screen</small></span>
              </label>
              <div class="option-row">
                <label>Seed (opt):</label>
                <input id="ll-seed" type="text" value="${this.seed}" placeholder="Random" />
              </div>
              <div id="ll-setup-err" class="error-text" style="margin-top:8px;"></div>
            </div>
          </div>

          <div class="setup-actions">
            <button id="ll-start-btn" class="btn btn-primary btn-lg">▶ DEAL LOVE LETTER</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#ll-back-hub').onclick = () => {
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#ll-mode-host').onclick = () => this.createHostLobby();
    this.root.querySelector('#ll-expanded-toggle').onchange = (e) => {
      this.expanded = e.target.checked;
      this.renderSetup();
    };
    this.root.querySelector('#ll-curtain-toggle').onchange = (e) => {
      this.privacyCurtain = e.target.checked;
    };
    this.root.querySelector('#ll-seed').oninput = (e) => {
      this.seed = e.target.value;
    };
    this.root.querySelector('#ll-add-player').onclick = () => {
      if (this.setupPlayers.length >= maxP) return;
      const used = this.setupPlayers.map((p) => p.colorIndex);
      this.setupPlayers.push({
        name: `Bot ${this.setupPlayers.length + 1}`,
        isBot: true,
        colorIndex: getNextAvailableColorIndex(used),
      });
      this.renderSetup();
    };

    const listEl = this.root.querySelector('#ll-players-list');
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

    this.root.querySelector('#ll-start-btn').onclick = () => this.startLocalGame();
  }

  async createHostLobby() {
    try {
      await this.mp.fetchServerInfo();
      const hostName = this.setupPlayers[0]?.name || 'Host';
      const data = await this.mp.createRoom(hostName, 'loveletter');
      this.isMultiplayer = true;
      this.mode = 'lobby';
      this.mp.startPolling();
      this.renderLobby(data.lobby);
    } catch (err) {
      const el = this.root.querySelector('#ll-setup-err');
      if (el) el.textContent = err.message;
    }
  }

  renderLobby(lobby) {
    this.mode = 'lobby';
    const isHost = this.mp.role === 'host';
    const inviteUrl = this.mp.getInviteUrl(false);
    const cfg = lobby.config || {};
    const expanded = cfg.expanded !== false;

    this.root.innerHTML = `
      <div class="setup-screen">
        <div class="setup-container">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
            <button id="ll-leave-lobby" class="btn btn-sm">← Leave Room</button>
            <span style="color:#f472b6;font-weight:bold;">LOVE LETTER LOBBY · ${lobby.roomCode}</span>
          </div>
          <div class="panel" style="margin-bottom:12px;">
            <div class="panel-title">ROOM CODE: <span style="color:var(--gold);">${lobby.roomCode}</span></div>
            <div class="invite-row">
              <input id="ll-invite-url" type="text" readonly value="${inviteUrl}" />
              <button id="ll-copy-invite" class="btn btn-sm btn-primary">Copy Invite Link</button>
            </div>
          </div>
          <div class="setup-grid">
            <div class="panel">
              <div class="panel-title">SEATS (${lobby.seats.length}/${expanded ? 6 : 4})</div>
              <div id="ll-lobby-seats" class="players-list"></div>
              ${isHost && lobby.seats.length < (expanded ? 6 : 4) ? '<button id="ll-lobby-add-bot" class="btn btn-sm" style="margin-top:8px;">+ Add AI Bot</button>' : ''}
            </div>
            <div class="panel">
              <div class="panel-title">MATCH SETTINGS</div>
              <label class="expansion-item">
                <input type="checkbox" id="ll-lobby-expanded" ${expanded ? 'checked' : ''} ${!isHost ? 'disabled' : ''} />
                <span>Expanded 21-Card Edition (2–6p)</span>
              </label>
            </div>
          </div>
          <div class="setup-actions">
            ${isHost
              ? `<button id="ll-lobby-start" class="btn btn-primary btn-lg" ${lobby.seats.length < 2 ? 'disabled' : ''}>▶ START MATCH</button>`
              : `<div class="subtitle">Waiting for Host to start the match...</div>`}
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#ll-leave-lobby').onclick = () => {
      this.mp.stopPolling();
      this.mp.clearSession();
      this.isMultiplayer = false;
      if (this.onBackToHub) this.onBackToHub();
    };
    this.root.querySelector('#ll-copy-invite').onclick = () => {
      navigator.clipboard?.writeText(inviteUrl);
    };
    if (isHost) {
      this.root.querySelector('#ll-lobby-expanded').onchange = (e) => {
        this.mp.updateLobby({ config: { ...cfg, expanded: e.target.checked } });
      };
      const addBotBtn = this.root.querySelector('#ll-lobby-add-bot');
      if (addBotBtn) {
        addBotBtn.onclick = () => this.mp.updateLobby({ addBot: true });
      }
      this.root.querySelector('#ll-lobby-start').onclick = async () => {
        const players = lobby.seats.map((s) => {
          const pal = PLAYER_PALETTE[s.colorIndex ?? 0] || PLAYER_PALETTE[0];
          return { name: s.name, isBot: !!s.isBot, color: pal.color, colorName: pal.name };
        });
        this.state = createLoveLetterState({ players, expanded });
        this.mode = 'game';
        await this.mp.startMatch(sanitizeLoveLetterStateForNetwork(this.state));
        this.renderGame();
        this.maybeScheduleBot();
      };
    }

    const seatsEl = this.root.querySelector('#ll-lobby-seats');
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
    this.state = createLoveLetterState({
      players,
      expanded: this.expanded,
      seed: Number.isFinite(seedNum) ? seedNum : null,
    });
    this.mode = 'game';
    this.renderGame();
    this.maybeScheduleBot();
  }

  maybeScheduleBot() {
    if (this.botTimer) clearTimeout(this.botTimer);
    if (!this.state || (this.isMultiplayer && this.mp.role !== 'host')) return;
    if (this.state.phase === LL_PHASES.ROUND_END || this.state.phase === LL_PHASES.GAME_OVER) return;

    const active = this.state.players[this.state.currentPlayerIndex];
    if (!active || !active.isBot) return;

    this.botTimer = setTimeout(async () => {
      if (!this.state) return;
      if (stepLoveLetterBot(this.state)) {
        if (this.isMultiplayer && this.mp.role === 'host') {
          await this.mp.pushState(sanitizeLoveLetterStateForNetwork(this.state), this.mp.lastSeq);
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
    const ok = executeLoveLetterValidatedAction(this.state, seat, { type, payload });
    if (ok) {
      this.pendingCardIdx = null;
      this.pendingTargetSeat = null;
      if (this.isMultiplayer && this.mp.role === 'host') {
        await this.mp.pushState(sanitizeLoveLetterStateForNetwork(this.state), this.mp.lastSeq);
      }
      this.renderGame();
      this.maybeScheduleBot();
    }
  }

  renderGame() {
    if (!this.state) return;
    const s = this.state;
    const mySeat = this.getMySeatIndex();
    const isMyTurn =
      getLoveLetterActiveSeatIndex(s) === mySeat &&
      (s.phase === LL_PHASES.PLAY_CARD || s.phase === LL_PHASES.CHANCELLOR_RETURN);

    if (isMyTurn && this.lastActiveSeat !== mySeat && !this.muted) {
      playTurnChime();
    }
    this.lastActiveSeat = s.currentPlayerIndex;

    const curtainNeeded = this.needsHotseatCurtain();
    const activePlayer = s.players[s.currentPlayerIndex];
    const tracker = getLoveLetterRemainingTracker(s);
    const notice = s.privateNotices[mySeat] || null;
    const noticeKey = notice ? `${s.round}:${notice.title}:${notice.cards?.map((c) => c.uid).join(',')}` : '';
    const showNotice = notice && this.dismissedNoticeKey !== noticeKey;

    const myPlayer = s.players[mySeat] || s.players[0];
    const legal = isMyTurn && s.phase === LL_PHASES.PLAY_CARD ? getLoveLetterLegalPlays(s, mySeat) : { indices: [], disabledReasons: {} };

    this.root.innerHTML = `
      <div class="sab-shell">
        <header class="sab-topbar">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong style="color:#f472b6;">LOVE LETTER</strong>
            <span>R${s.round} · Goal: ${s.targetTokens}♥</span>
            <span>Deck: <strong style="color:var(--accent);">${s.drawDeck.length}</strong></span>
            ${this.isMultiplayer ? `<span id="ll-conn-pill" class="conn-pill">Connected</span>` : ''}
          </div>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="ll-gfx" class="btn btn-sm" title="Toggle 1x / 2x Quality">${isUltraQuality() ? '2×' : '1×'}</button>
            <button id="ll-glow" class="btn btn-sm ${this.glow ? 'active' : ''}">Glow</button>
            <button id="ll-hub" class="btn btn-sm">Hub</button>
          </div>
        </header>

        <div class="sab-players-strip">
          ${s.players.map((p) => {
            const isCur = p.id === s.currentPlayerIndex && s.phase !== LL_PHASES.ROUND_END && s.phase !== LL_PHASES.GAME_OVER;
            const tokensStr = '♥'.repeat(p.tokens) || '0';
            return `
              <div class="sab-player-chip ${isCur ? 'active' : ''} ${p.eliminated ? 'eliminated' : ''}" style="border-color:${isCur ? p.color : 'var(--border)'};">
                <span class="dot" style="background:${p.color};"></span>
                <span class="name">${p.name}</span>
                <span style="color:#f472b6;font-weight:bold;">${tokensStr}</span>
                ${p.protected ? '<span style="color:#facc15;" title="Handmaid Protected">🛡</span>' : ''}
                ${p.eliminated ? '<span style="color:#ef4444;">✕</span>' : ''}
                <span style="color:var(--text-dim);font-size:11px;">[${p.discards.map((c) => `${c.value}`).join(',')}]</span>
              </div>
            `;
          }).join('')}
        </div>

        <div class="party-main-grid">
          <div class="party-table-col">
            <div class="party-banner">
              <span>${s.lastActionText || 'Your move.'}</span>
              ${s.faceUpRemoved.length > 0 ? `<span style="color:var(--text-dim);margin-left:10px;">Removed (2p): ${s.faceUpRemoved.map((c) => `${c.name}(${c.value})`).join(', ')}</span>` : ''}
            </div>

            <div class="party-board-cards" id="ll-board-cards"></div>

            ${showNotice ? `
              <div class="panel" style="border-color:#38bdf8;margin:10px 0;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <strong style="color:#38bdf8;">${notice.title}</strong>
                  <button id="ll-dismiss-notice" class="btn btn-sm">Dismiss</button>
                </div>
                <div style="display:flex;gap:12px;margin-top:8px;flex-wrap:wrap;">
                  ${notice.cards.map((c) => `<div class="ll-mini-peek"><strong>${c.ownerName}:</strong> ${c.name} (${c.value})</div>`).join('')}
                </div>
              </div>
            ` : ''}

            ${this.renderInteractiveModal(s, mySeat)}

            <div class="party-hand-dock">
              <div class="panel-title">${myPlayer.name}'s Hand ${isMyTurn ? '— YOUR TURN' : s.phase === LL_PHASES.ROUND_END ? '— ROUND OVER' : s.phase === LL_PHASES.GAME_OVER ? '— GAME OVER' : `— Waiting for ${activePlayer?.name}`}</div>
              <div id="ll-hand-cards" class="ll-hand-row"></div>
            </div>
          </div>

          <aside class="party-sidebar panel">
            <div class="panel-title">CARD TRACKER (${s.expanded ? '21' : '16'})</div>
            <div class="ll-tracker-list">
              ${tracker.map((t) => `
                <div class="ll-tracker-row ${t.remaining === 0 ? 'empty' : ''}">
                  <span style="color:${t.color};font-weight:bold;">[${t.value}] ${t.name}</span>
                  <span>${t.remaining}/${t.total}</span>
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
              <h3 style="color:${activePlayer.color};">Pass Device to ${activePlayer.name}</h3>
              <p style="color:var(--text-dim);margin:10px 0;">Keep your hand secret from other players.</p>
              <button id="ll-reveal-curtain" class="btn btn-primary btn-lg">Reveal ${activePlayer.name}'s Hand</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;

    this.root.querySelector('#ll-gfx').onclick = () => toggleGfxQuality();
    this.root.querySelector('#ll-glow').onclick = () => {
      this.glow = !this.glow;
      this.renderGame();
    };
    this.root.querySelector('#ll-hub').onclick = () => {
      if (this.botTimer) clearTimeout(this.botTimer);
      this.mp.stopPolling();
      if (this.onBackToHub) this.onBackToHub();
    };

    const revealCurtainBtn = this.root.querySelector('#ll-reveal-curtain');
    if (revealCurtainBtn) {
      revealCurtainBtn.onclick = () => {
        this.curtainClearedForKey = `${s.round}:${s.currentPlayerIndex}:${activePlayer.discards.length}`;
        this.renderGame();
      };
    }

    const dismissBtn = this.root.querySelector('#ll-dismiss-notice');
    if (dismissBtn) {
      dismissBtn.onclick = () => {
        this.dismissedNoticeKey = noticeKey;
        this.renderGame();
      };
    }

    // Render board discard highlights (last played card per player)
    const boardEl = this.root.querySelector('#ll-board-cards');
    for (const p of s.players) {
      const topDiscard = p.discards[p.discards.length - 1] || null;
      const slot = document.createElement('div');
      slot.className = 'll-board-slot';
      const label = document.createElement('div');
      label.className = 'll-slot-label';
      label.style.color = p.color;
      label.textContent = `${p.name} ${p.eliminated ? '(OUT)' : p.protected ? '🛡' : ''}`;
      slot.appendChild(label);

      const canvas = getCachedTarotCanvas(topDiscard, {
        hidden: !topDiscard,
        glow: this.glow,
      });
      const clone = document.createElement('canvas');
      clone.width = canvas.width;
      clone.height = canvas.height;
      clone.className = 'll-tarot-canvas';
      clone.getContext('2d').drawImage(canvas, 0, 0);
      slot.appendChild(clone);
      boardEl.appendChild(slot);
    }

    // Render my hand
    const handEl = this.root.querySelector('#ll-hand-cards');
    myPlayer.hand.forEach((card, idx) => {
      const wrap = document.createElement('div');
      const isSelected = this.pendingCardIdx === idx;
      const isAllowed = isMyTurn && s.phase === LL_PHASES.PLAY_CARD && legal.indices.includes(idx);
      const disabledReason = legal.disabledReasons[idx] || '';
      wrap.className = `ll-hand-card ${isSelected ? 'selected' : ''} ${disabledReason ? 'disabled' : ''}`;
      if (disabledReason) wrap.title = disabledReason;

      const src = getCachedTarotCanvas(card, { hidden: !!card.hidden, glow: this.glow, selected: isSelected });
      const cvs = document.createElement('canvas');
      cvs.width = src.width;
      cvs.height = src.height;
      cvs.className = 'll-tarot-canvas';
      cvs.getContext('2d').drawImage(src, 0, 0);
      wrap.appendChild(cvs);

      const meta = card.type ? LL_CARD_META[card.type] : null;
      const cap = document.createElement('div');
      cap.className = 'll-card-cap';
      cap.textContent = card.hidden ? 'Sealed' : `${card.name} (${card.value})`;
      wrap.appendChild(cap);

      if (meta && !card.hidden) {
        const desc = document.createElement('div');
        desc.className = 'll-card-desc';
        desc.textContent = disabledReason || meta.desc;
        wrap.appendChild(desc);
      }

      if (isAllowed) {
        wrap.style.cursor = 'pointer';
        wrap.onclick = () => this.onClickHandCard(idx, card);
      }
      handEl.appendChild(wrap);
    });

    this.bindModalActions(s, mySeat);
  }

  onClickHandCard(idx, card) {
    const s = this.state;
    const mySeat = this.getMySeatIndex();
    const meta = LL_CARD_META[card.type];
    const opps = getEligibleOpponents(s, mySeat);

    if (!meta.needsTarget || (card.type !== 'PRINCE' && opps.length === 0)) {
      this.dispatchAction('PLAY_CARD', { cardIndex: idx, opts: {} });
      return;
    }
    if (card.type === 'PRINCE' && opps.length === 0) {
      this.dispatchAction('PLAY_CARD', { cardIndex: idx, opts: { targetSeat: mySeat } });
      return;
    }

    this.pendingCardIdx = idx;
    this.pendingTargetSeat = null;
    this.renderGame();
  }

  renderInteractiveModal(s, mySeat) {
    if (s.phase === LL_PHASES.ROUND_END || s.phase === LL_PHASES.GAME_OVER) {
      const isOver = s.phase === LL_PHASES.GAME_OVER;
      const outcome = s.roundOutcome;
      const canNext = !this.isMultiplayer || this.mp.role === 'host';
      return `
        <div class="panel" style="border-color:var(--gold);margin:10px 0;">
          <div class="panel-title">${isOver ? 'MATCH COMPLETE!' : `ROUND ${s.round} COMPLETE`}</div>
          ${outcome ? `
            <div style="margin-bottom:8px;">
              ${outcome.revealedHands.map((r) => `<div><strong>${r.name}:</strong> ${r.card ? `${r.card.name} (${r.card.value})` : '—'} (Discards: ${r.discardSum})</div>`).join('')}
            </div>
          ` : ''}
          ${isOver
            ? `<button id="ll-play-again" class="btn btn-primary">Return to Setup</button>`
            : canNext
              ? `<button id="ll-next-round" class="btn btn-primary">▶ Deal Next Round</button>`
              : `<span style="color:var(--text-dim);">Waiting for Host to deal next round...</span>`}
        </div>
      `;
    }

    if (s.phase === LL_PHASES.CHANCELLOR_RETURN && s.currentPlayerIndex === mySeat) {
      const me = s.players[mySeat];
      return `
        <div class="panel" style="border-color:#cbd5e1;margin:10px 0;">
          <div class="panel-title">CHANCELLOR: CHOOSE 1 CARD TO KEEP</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${me.hand.map((c, idx) => `
              <button class="btn ${this.chancellorKeepIdx === idx ? 'btn-primary' : ''} ll-chanc-pick" data-idx="${idx}">
                Keep ${c.name} (${c.value})
              </button>
            `).join('')}
            <button id="ll-chanc-confirm" class="btn btn-accent">Confirm & Return Others</button>
          </div>
        </div>
      `;
    }

    if (this.pendingCardIdx !== null && s.phase === LL_PHASES.PLAY_CARD && s.currentPlayerIndex === mySeat) {
      const card = s.players[mySeat]?.hand[this.pendingCardIdx];
      if (!card) return '';
      const meta = LL_CARD_META[card.type];
      const targets = card.type === 'PRINCE'
        ? getEligiblePrinceTargets(s, mySeat)
        : getEligibleOpponents(s, mySeat);

      const guessValues = getLoveLetterManifest(s.expanded).filter((m) => m.value !== 1);

      return `
        <div class="panel" style="border-color:${meta.color};margin:10px 0;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="color:${meta.color};">Playing ${card.name} (${card.value}) — Choose Target</strong>
            <button id="ll-cancel-play" class="btn btn-sm">Cancel</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
            ${targets.map((tid) => `
              <button class="btn ${this.pendingTargetSeat === tid ? 'btn-primary' : ''} ll-target-btn" data-seat="${tid}">
                ${tid === mySeat ? `${s.players[tid].name} (Self)` : s.players[tid].name}
              </button>
            `).join('')}
          </div>
          ${meta.needsGuess && this.pendingTargetSeat !== null ? `
            <div style="margin-top:10px;">
              <div style="margin-bottom:6px;color:var(--text-dim);">Guess ${s.players[this.pendingTargetSeat].name}'s card:</div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${guessValues.map((gv) => `
                  <button class="btn btn-sm ll-guess-btn" data-val="${gv.value}">
                    [${gv.value}] ${LL_CARD_META[gv.type].name}
                  </button>
                `).join('')}
              </div>
            </div>
          ` : ''}
        </div>
      `;
    }
    return '';
  }

  bindModalActions(s, mySeat) {
    const nextBtn = this.root.querySelector('#ll-next-round');
    if (nextBtn) {
      nextBtn.onclick = () => this.dispatchAction('NEXT_ROUND', {});
    }
    const againBtn = this.root.querySelector('#ll-play-again');
    if (againBtn) {
      againBtn.onclick = () => {
        if (this.isMultiplayer && this.onBackToHub) this.onBackToHub();
        else this.renderSetup();
      };
    }

    this.root.querySelectorAll('.ll-chanc-pick').forEach((btn) => {
      btn.onclick = () => {
        this.chancellorKeepIdx = Number(btn.dataset.idx);
        this.renderGame();
      };
    });
    const chancConfirm = this.root.querySelector('#ll-chanc-confirm');
    if (chancConfirm) {
      chancConfirm.onclick = () => {
        const keep = Math.min(this.chancellorKeepIdx, s.players[mySeat].hand.length - 1);
        this.dispatchAction('CHANCELLOR_RETURN', { keepIndex: keep });
      };
    }

    const cancelBtn = this.root.querySelector('#ll-cancel-play');
    if (cancelBtn) {
      cancelBtn.onclick = () => {
        this.pendingCardIdx = null;
        this.pendingTargetSeat = null;
        this.renderGame();
      };
    }

    this.root.querySelectorAll('.ll-target-btn').forEach((btn) => {
      btn.onclick = () => {
        const targetSeat = Number(btn.dataset.seat);
        const card = s.players[mySeat]?.hand[this.pendingCardIdx];
        if (!card) return;
        if (LL_CARD_META[card.type].needsGuess) {
          this.pendingTargetSeat = targetSeat;
          this.renderGame();
        } else {
          this.dispatchAction('PLAY_CARD', {
            cardIndex: this.pendingCardIdx,
            opts: { targetSeat },
          });
        }
      };
    });

    this.root.querySelectorAll('.ll-guess-btn').forEach((btn) => {
      btn.onclick = () => {
        const guessValue = Number(btn.dataset.val);
        this.dispatchAction('PLAY_CARD', {
          cardIndex: this.pendingCardIdx,
          opts: { targetSeat: this.pendingTargetSeat, guessValue },
        });
      };
    });
  }
}
