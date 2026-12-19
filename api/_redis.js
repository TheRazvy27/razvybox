import { EventEmitter } from 'node:events';

/**
 * Zero-dependency Upstash Redis REST client with atomic hash/counter operations,
 * lightweight Pub/Sub wake notifications, and an in-memory fallback for local unit tests.
 */

export const roomWakeBus = new EventEmitter();
roomWakeBus.setMaxListeners(0);

export function roomWakeChannel(code) {
  return `room:${String(code || '').toUpperCase()}:wake`;
}

export class MissingRedisCredentialsError extends Error {
  constructor(msg = 'Upstash Redis REST credentials are not configured') {
    super(msg);
    this.name = 'MissingRedisCredentialsError';
    this.statusCode = 503;
  }
}

const memStore = new Map(); // key -> { fields: Map<string, string>, expiresAt: number }

function getMemEntry(key) {
  const entry = memStore.get(key);
  if (!entry) return null;
  if (entry.expiresAt && Date.now() > entry.expiresAt) {
    memStore.delete(key);
    return null;
  }
  return entry;
}

function getOrCreateMemEntry(key) {
  let entry = getMemEntry(key);
  if (!entry) {
    entry = { fields: new Map(), expiresAt: 0 };
    memStore.set(key, entry);
  }
  return entry;
}

function runMemCommand(cmd) {
  const op = String(cmd[0]).toUpperCase();
  const key = cmd[1];
  if (op === 'EXISTS') {
    return getMemEntry(key) ? 1 : 0;
  }
  if (op === 'DEL') {
    let count = 0;
    for (let i = 1; i < cmd.length; i++) {
      if (memStore.delete(cmd[i])) count++;
    }
    return count;
  }
  if (op === 'EXPIRE') {
    const entry = getMemEntry(key);
    if (!entry) return 0;
    entry.expiresAt = Date.now() + Number(cmd[2]) * 1000;
    return 1;
  }
  if (op === 'HGET') {
    const entry = getMemEntry(key);
    if (!entry) return null;
    return entry.fields.has(cmd[2]) ? entry.fields.get(cmd[2]) : null;
  }
  if (op === 'HMGET') {
    const entry = getMemEntry(key);
    return cmd.slice(2).map((f) => (entry && entry.fields.has(f) ? entry.fields.get(f) : null));
  }
  if (op === 'HSET') {
    const entry = getOrCreateMemEntry(key);
    let added = 0;
    for (let i = 2; i < cmd.length; i += 2) {
      const f = String(cmd[i]);
      const v = String(cmd[i + 1]);
      if (!entry.fields.has(f)) added++;
      entry.fields.set(f, v);
    }
    return added;
  }
  if (op === 'HINCRBY') {
    const entry = getOrCreateMemEntry(key);
    const f = String(cmd[2]);
    const inc = Number(cmd[3]);
    const cur = Number(entry.fields.get(f) || '0');
    const next = cur + inc;
    entry.fields.set(f, String(next));
    return next;
  }
  if (op === 'HDEL') {
    const entry = getMemEntry(key);
    if (!entry) return 0;
    let count = 0;
    for (let i = 2; i < cmd.length; i++) {
      if (entry.fields.delete(String(cmd[i]))) count++;
    }
    return count;
  }
  if (op === 'HKEYS') {
    const entry = getMemEntry(key);
    return entry ? Array.from(entry.fields.keys()) : [];
  }
  if (op === 'HGETALL') {
    const entry = getMemEntry(key);
    if (!entry) return [];
    const out = [];
    for (const [k, v] of entry.fields.entries()) {
      out.push(k, v);
    }
    return out;
  }
  if (op === 'PUBLISH') {
    roomWakeBus.emit(String(cmd[1]), String(cmd[2] ?? ''));
    return 1;
  }
  throw new Error(`Unsupported in-memory Redis op: ${op}`);
}

export function getRedisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (url && token) return { url: url.replace(/\/+$/, ''), token };
  if (process.env.VERCEL === '1' || process.env.VERCEL_ENV) {
    throw new MissingRedisCredentialsError();
  }
  return null;
}

export async function redisPipeline(commands) {
  if (!commands || commands.length === 0) return [];
  const cfg = getRedisConfig();
  if (!cfg) {
    return commands.map((cmd) => ({ result: runMemCommand(cmd) }));
  }
  const res = await fetch(`${cfg.url}/pipeline`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(commands),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Upstash Redis error (${res.status}): ${txt}`);
  }
  return await res.json();
}

export async function redisCommand(cmd) {
  const cfg = getRedisConfig();
  if (!cfg) {
    return runMemCommand(cmd);
  }
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(cmd),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Upstash Redis error (${res.status}): ${txt}`);
  }
  const data = await res.json();
  if (data.error) throw new Error(`Upstash Redis command error: ${data.error}`);
  return data.result;
}

export function pairsToObject(arr) {
  const out = {};
  if (!Array.isArray(arr)) return out;
  for (let i = 0; i < arr.length; i += 2) {
    out[arr[i]] = arr[i + 1];
  }
  return out;
}

export async function hgetFields(key, fields) {
  const arr = await redisCommand(['HMGET', key, ...fields]);
  const out = {};
  fields.forEach((f, i) => {
    out[f] = Array.isArray(arr) ? arr[i] ?? null : null;
  });
  return out;
}

export async function hsetWithTtl(key, fieldMap, ttlSeconds = 21600) {
  const flat = [];
  for (const [k, v] of Object.entries(fieldMap)) {
    flat.push(k, v === null || v === undefined ? '' : String(v));
  }
  const cmds = [['HSET', key, ...flat]];
  if (ttlSeconds > 0) cmds.push(['EXPIRE', key, ttlSeconds]);
  return redisPipeline(cmds);
}

export function clearMemoryRedisForTests() {
  memStore.clear();
}

/**
 * Emit a lightweight room wake signal (NEVER include secrets/private state).
 * Fires both the in-process EventEmitter fast-path (<5ms on same instance) and Upstash Redis PUBLISH.
 */
export async function publishRoomWake(code, payload) {
  const channel = roomWakeChannel(code);
  const msg = String(payload || 'update');
  roomWakeBus.emit(channel, msg);
  try {
    const cfg = getRedisConfig();
    if (!cfg) return;
    await fetch(cfg.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(['PUBLISH', channel, msg]),
    });
  } catch {
    // Best-effort pub/sub; polling safety net remains active
  }
}

/**
 * Subscribe to room wake events via both in-process EventEmitter (fast path)
 * and Upstash Redis REST /subscribe SSE stream (cross-instance).
 * Returns a cleanup function.
 */
export function subscribeRoomWake(code, onWake, abortSignal) {
  const channel = roomWakeChannel(code);
  let lastMsg = '';
  let lastAt = 0;

  const deliver = (msg) => {
    const text = String(msg || 'update').replace(/[\r\n]+/g, ' ').trim();
    if (!text) return;
    const now = Date.now();
    if (text === lastMsg && now - lastAt < 30) return;
    lastMsg = text;
    lastAt = now;
    try {
      onWake(text);
    } catch {
      // ignore closed stream write
    }
  };

  const localListener = (msg) => deliver(msg);
  roomWakeBus.on(channel, localListener);

  let closed = false;
  const subAc = new AbortController();
  const onAbort = () => {
    closed = true;
    roomWakeBus.off(channel, localListener);
    subAc.abort();
  };
  if (abortSignal) {
    if (abortSignal.aborted) {
      onAbort();
      return onAbort;
    }
    abortSignal.addEventListener('abort', onAbort, { once: true });
  }

  let cfg = null;
  try {
    cfg = getRedisConfig();
  } catch {
    cfg = null;
  }

  if (cfg) {
    (async () => {
      try {
        const res = await fetch(`${cfg.url}/subscribe/${encodeURIComponent(channel)}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.token}`,
            Accept: 'text/event-stream',
          },
          signal: subAc.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        while (!closed) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split('\n');
          buf = lines.pop() || '';
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            // Upstash SSE format: "message,<channel>,<payload>"
            if (data.startsWith('message,')) {
              const firstComma = data.indexOf(',');
              const secondComma = data.indexOf(',', firstComma + 1);
              if (secondComma !== -1) {
                deliver(data.slice(secondComma + 1));
              }
            }
          }
        }
      } catch {
        // Aborted or Upstash subscribe closed cleanly
      }
    })();
  }

  return onAbort;
}
