/**
 * Zero-dependency Upstash Redis REST client with atomic hash/counter operations
 * and an in-memory fallback for local unit tests.
 */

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
