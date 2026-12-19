/**
 * Game-Agnostic Host-Authoritative Multiplayer Client (HTTP Short-Polling)
 * Supports both legacy single-blob state (Carcassonne) and split { publicState, privateState } (Saboteur).
 */

const MP_SESSION_KEY = 'ascii_gamebox_mp_session_v2';
const MP_HOST_STATE_KEY = 'ascii_gamebox_host_state_v1';

const tunnelListeners = new Set();
let sharedServerInfo = null;
let tunnelPollTimer = null;

function notifyTunnelListeners() {
  for (const fn of tunnelListeners) {
    try {
      fn(sharedServerInfo);
    } catch {
      // ignore
    }
  }
}

function scheduleTunnelPollIfStarting() {
  if (tunnelPollTimer) {
    clearTimeout(tunnelPollTimer);
    tunnelPollTimer = null;
  }
  if (sharedServerInfo?.tunnelStatus === 'starting') {
    tunnelPollTimer = setTimeout(() => {
      refreshSharedServerInfo();
    }, 1000);
  }
}

export async function refreshSharedServerInfo() {
  try {
    const res = await fetch('/api/server-info', { cache: 'no-store' });
    if (!res.ok) return null;
    sharedServerInfo = await res.json();
    notifyTunnelListeners();
    scheduleTunnelPollIfStarting();
    return sharedServerInfo;
  } catch {
    return null;
  }
}

export async function startSharedTunnel() {
  const res = await fetch('/api/tunnel/start', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  const data = await res.json();
  sharedServerInfo = data;
  notifyTunnelListeners();
  scheduleTunnelPollIfStarting();
  return { ok: res.ok, data };
}

export async function stopSharedTunnel() {
  const res = await fetch('/api/tunnel/stop', {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  const data = await res.json();
  sharedServerInfo = data;
  notifyTunnelListeners();
  scheduleTunnelPollIfStarting();
  return { ok: res.ok, data };
}

export function getSharedServerInfo() {
  return sharedServerInfo;
}

export function onTunnelStatusChange(fn) {
  tunnelListeners.add(fn);
  return () => tunnelListeners.delete(fn);
}

export class MultiplayerClient {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.serverInfo = null;
    this.roomCode = null;
    this.gameId = 'carcassonne';
    this.clientToken = null;
    this.role = null; // 'host' | 'guest' | 'spectator'
    this.seatIndex = -1;
    this.name = '';
    this.lobby = null;
    this.version = 0;
    this.lastSeq = 0;
    this.connected = false;
    this._pollTimer = null;
    this._stopped = true;
    this._pendingPush = null;
    this._pushDraining = false;
    this._pushWaiters = [];
    this._actionWatchdogTimer = null;
    this._forceResyncNextPoll = false;
    this._onVisChange = () => {
      if (!this._stopped) this._schedulePoll(100);
    };
  }

  async fetchServerInfo() {
    const info = await refreshSharedServerInfo();
    this.serverInfo = info;
    return info;
  }

  saveSession() {
    try {
      if (!this.roomCode || !this.clientToken) return;
      sessionStorage.setItem(
        MP_SESSION_KEY,
        JSON.stringify({
          roomCode: this.roomCode,
          gameId: this.gameId,
          clientToken: this.clientToken,
          role: this.role,
          seatIndex: this.seatIndex,
          name: this.name,
        })
      );
    } catch {
      // ignore
    }
  }

  loadSession() {
    try {
      const raw = sessionStorage.getItem(MP_SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  clearSession() {
    try {
      sessionStorage.removeItem(MP_SESSION_KEY);
      sessionStorage.removeItem(MP_HOST_STATE_KEY);
    } catch {
      // ignore
    }
  }

  saveHostState(gameId, stateSnapshot) {
    if (this.role !== 'host' || !this.roomCode) return;
    try {
      sessionStorage.setItem(
        MP_HOST_STATE_KEY,
        JSON.stringify({
          roomCode: this.roomCode,
          gameId: gameId || this.gameId,
          version: this.version,
          lastSeq: this.lastSeq,
          state: stateSnapshot,
        })
      );
    } catch {
      // ignore quota errors
    }
  }

  loadHostState(gameId) {
    try {
      const raw = sessionStorage.getItem(MP_HOST_STATE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.roomCode !== this.roomCode) return null;
      if (gameId && parsed.gameId !== gameId) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  clearHostState() {
    try {
      sessionStorage.removeItem(MP_HOST_STATE_KEY);
    } catch {
      // ignore
    }
  }

  async createRoom(name, gameId = 'carcassonne') {
    const res = await fetch('/api/rooms', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, gameId }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create room');
    this.roomCode = data.roomCode;
    this.gameId = data.gameId || gameId;
    this.clientToken = data.clientToken;
    this.role = 'host';
    this.seatIndex = 0;
    this.name = name;
    this.lobby = data.lobby;
    this.version = 0;
    this.lastSeq = 0;
    this._pendingPush = null;
    this.saveSession();
    this.startPolling();
    return data;
  }

  async joinRoom(code, name, reconnectToken = null) {
    const cleanCode = String(code || '').trim().toUpperCase();
    const res = await fetch(`/api/rooms/${cleanCode}/join`, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, reconnectToken }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to join room');
    this.roomCode = data.roomCode;
    this.gameId = data.gameId || data.lobby?.gameId || 'carcassonne';
    this.clientToken = data.clientToken;
    this.role = data.role;
    this.seatIndex = data.seatIndex;
    this.name = name;
    this.lobby = data.lobby;
    this.version = 0;
    this.lastSeq = 0;
    this._forceResyncNextPoll = true;
    this.saveSession();
    this.startPolling();
    return data;
  }

  async updateLobby(payload) {
    if (!this.roomCode || !this.clientToken) return null;
    const res = await fetch(`/api/rooms/${this.roomCode}/lobby`, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientToken: this.clientToken, ...payload }),
    });
    const data = await res.json();
    if (res.ok && data.lobby) {
      if (data.lobby.gameId && data.lobby.gameId !== this.gameId) {
        this.version = 0;
        this.lastSeq = 0;
      }
      this.lobby = data.lobby;
      this.gameId = data.lobby.gameId || this.gameId;
      if (this.callbacks.onLobbyUpdate) this.callbacks.onLobbyUpdate(data.lobby);
    }
    return data;
  }

  /**
   * Host-only: start match with either `{ state }` or `{ publicState, privateBySeat }`.
   */
  async startMatch(statePayload) {
    if (this.role !== 'host') return null;
    this._pendingPush = null;
    this.lastSeq = 0;
    const res = await fetch(`/api/rooms/${this.roomCode}/start`, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientToken: this.clientToken, ...statePayload }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to start match');
    this.version = data.version;
    this.lobby = data.lobby;
    return data;
  }

  async submitAction(type, payload = {}) {
    if (!this.roomCode || !this.clientToken) return null;
    const versionBefore = this.version;
    const res = await fetch(`/api/rooms/${this.roomCode}/action`, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientToken: this.clientToken,
        action: { type, payload },
      }),
    });
    const data = await res.json();
    // Guest action watchdog: if no state bump arrives within 2.5s, force an immediate re-sync
    if (this.role !== 'host' && !this._stopped) {
      if (this._actionWatchdogTimer) clearTimeout(this._actionWatchdogTimer);
      this._actionWatchdogTimer = setTimeout(() => {
        this._actionWatchdogTimer = null;
        if (!this._stopped && this.version === versionBefore) {
          this._forceResyncNextPoll = true;
          this._schedulePoll(20);
        }
      }, 2500);
    }
    return data;
  }

  /**
   * Host-only: serialized async push queue (always pushes latest state, retries transient errors).
   */
  pushState(statePayload, lastProcessedSeq = 0) {
    if (this.role !== 'host' || !this.roomCode) return Promise.resolve(null);
    const mergedSeq = Math.max(this._pendingPush?.lastProcessedSeq || 0, lastProcessedSeq || 0);
    this._pendingPush = { statePayload, lastProcessedSeq: mergedSeq };
    return new Promise((resolve) => {
      this._pushWaiters.push(resolve);
      if (!this._pushDraining) {
        this._drainPushQueue();
      }
    });
  }

  async _drainPushQueue() {
    this._pushDraining = true;
    let lastResult = null;
    try {
      while (this._pendingPush && this.role === 'host' && this.roomCode) {
        const job = this._pendingPush;
        this._pendingPush = null;
        let ok = false;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const res = await fetch(`/api/rooms/${this.roomCode}/state`, {
              method: 'POST',
              cache: 'no-store',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                clientToken: this.clientToken,
                ...job.statePayload,
                lastProcessedSeq: job.lastProcessedSeq,
              }),
            });
            const data = await res.json();
            if (res.ok) {
              if (data.version) this.version = data.version;
              lastResult = data;
              ok = true;
              break;
            }
            console.warn(`[Multiplayer] pushState failed (HTTP ${res.status}):`, data?.error);
          } catch (err) {
            console.warn('[Multiplayer] pushState network error:', err?.message || err);
          }
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
        if (!ok && this.callbacks.onConnectionChange) {
          this.callbacks.onConnectionChange(false);
        }
      }
    } finally {
      this._pushDraining = false;
      const waiters = this._pushWaiters;
      this._pushWaiters = [];
      for (const fn of waiters) fn(lastResult);
    }
  }

  startPolling() {
    this._stopped = false;
    document.addEventListener('visibilitychange', this._onVisChange);
    this._schedulePoll(50);
  }

  stopPolling() {
    this._stopped = true;
    if (this._pollTimer) clearTimeout(this._pollTimer);
    this._pollTimer = null;
    if (this._actionWatchdogTimer) clearTimeout(this._actionWatchdogTimer);
    this._actionWatchdogTimer = null;
    this._pendingPush = null;
    document.removeEventListener('visibilitychange', this._onVisChange);
  }

  _schedulePoll(delayMs) {
    if (this._stopped) return;
    if (this._pollTimer) clearTimeout(this._pollTimer);
    this._pollTimer = setTimeout(() => this._pollOnce(), delayMs);
  }

  async _pollOnce() {
    if (this._stopped || !this.roomCode) return;
    try {
      const reqVersion = this._forceResyncNextPoll ? 0 : this.version;
      this._forceResyncNextPoll = false;
      const url = `/api/rooms/${this.roomCode}/sync?token=${encodeURIComponent(this.clientToken)}&sinceVersion=${reqVersion}&sinceSeq=${this.lastSeq}`;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        this.connected = false;
        if (this.callbacks.onConnectionChange) this.callbacks.onConnectionChange(false);
      } else {
        const data = await res.json();
        if (!this.connected) {
          this.connected = true;
          if (this.callbacks.onConnectionChange) this.callbacks.onConnectionChange(true);
        }
        this.lobby = data.lobby;
        if (data.gameId) this.gameId = data.gameId;
        if (this.callbacks.onLobbyUpdate) this.callbacks.onLobbyUpdate(data.lobby);

        if (this.role === 'host' && Array.isArray(data.actions) && data.actions.length > 0) {
          for (const item of data.actions) {
            if (item.seq > this.lastSeq) {
              this.lastSeq = item.seq;
              if (this.callbacks.onHostReceiveAction) {
                await this.callbacks.onHostReceiveAction(item);
              }
            }
          }
        }

        if (this.role !== 'host' && data.changed) {
          this.version = data.version;
          if (this.callbacks.onRemoteState) {
            this.callbacks.onRemoteState(data, data.status);
          }
        }
      }
    } catch {
      this.connected = false;
      if (this.callbacks.onConnectionChange) this.callbacks.onConnectionChange(false);
    }

    const isCloud = !!(sharedServerInfo?.isCloud || this.serverInfo?.isCloud);
    const interval = document.hidden ? (isCloud ? 3500 : 2000) : (isCloud ? 1200 : 700);
    this._schedulePoll(interval);
  }

  getInviteUrl(preferLan = false) {
    if (!this.roomCode) return '';
    const info = sharedServerInfo || this.serverInfo;
    let base = window.location.origin;
    if (info) {
      if (!preferLan && info.publicUrl) {
        base = info.publicUrl;
      } else if (preferLan && info.lanUrl) {
        base = info.lanUrl;
      }
    }
    return `${base}/?room=${this.roomCode}`;
  }
}

/**
 * Multi-actor phase validation helper (REQ-NET-005).
 * Game modules may define `getAllowedActors(state) -> number[]`, or fall back to single active seat.
 */
export function isSeatAllowedToAct(state, seatIndex, getAllowedActorsFn) {
  if (typeof getAllowedActorsFn === 'function') {
    const allowed = getAllowedActorsFn(state);
    return Array.isArray(allowed) && allowed.includes(seatIndex);
  }
  return false;
}

/**
 * Deterministic Host Reaction Countdown Timer (REQ-NET-006):
 * Ticks every 250ms while a reaction window is open (`reactionDeadlineMs`).
 */
export class HostReactionTicker {
  constructor(onResolve) {
    this.onResolve = onResolve;
    this._timer = null;
  }

  start(getStateFn) {
    this.stop();
    this._timer = setInterval(() => {
      const state = getStateFn();
      if (!state || !state.reactionDeadlineMs) return;
      if (Date.now() >= state.reactionDeadlineMs) {
        this.onResolve(state);
      }
    }, 250);
  }

  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }
}

/**
 * Format an ASCII countdown bar `[████████░░░░] 5.2s` from a deadline timestamp.
 */
export function formatAsciiCountdown(deadlineMs, totalMs = 8000, width = 12) {
  if (!deadlineMs) return '';
  const rem = Math.max(0, deadlineMs - Date.now());
  const ratio = Math.min(1, rem / Math.max(1, totalMs));
  const filled = Math.round(ratio * width);
  const bar = '█'.repeat(filled) + '░'.repeat(width - filled);
  return `[${bar}] ${(rem / 1000).toFixed(1)}s`;
}
