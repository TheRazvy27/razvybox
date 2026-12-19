import crypto from 'node:crypto';
import {
  hgetFields,
  hsetWithTtl,
  MissingRedisCredentialsError,
  pairsToObject,
  publishRoomWake,
  redisCommand,
  redisPipeline,
  roomWakeBus,
  roomWakeChannel,
} from './_redis.js';
import { handleRoomEvents } from './events.js';

const ROOM_TTL_SECONDS = 6 * 3600;
const ROOM_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const HEARTBEAT_THROTTLE_SEC = 10;

export const VALID_GAME_IDS = new Set([
  'carcassonne',
  'saboteur',
  'loveletter',
  'skull',
  'coup',
  'azul',
  'deepsea',
  'wavelength',
  'incangold',
  'hanabi',
  'scout',
  'splendor',
  'cartographers',
  'shadowchancellor',
  'signalintruder',
  'whist',
]);

// Isolated Redis keys per room so heartbeats, actions, meta, and state NEVER overwrite each other
const kMeta = (code) => `room:${code}:meta`;
const kState = (code) => `room:${code}:state`;
const kActions = (code) => `room:${code}:actions`;
const kHb = (code) => `room:${code}:hb`;

function nowSec() {
  return Date.now() / 1000;
}

function randomToken() {
  return crypto.randomBytes(16).toString('base64url');
}

async function generateUniqueRoomCode() {
  for (let i = 0; i < 30; i++) {
    let code = '';
    for (let j = 0; j < 5; j++) {
      code += ROOM_ALPHABET[crypto.randomInt(ROOM_ALPHABET.length)];
    }
    const exists = await redisCommand(['EXISTS', kMeta(code)]);
    if (!exists) return code;
  }
  let code = '';
  for (let j = 0; j < 6; j++) {
    code += ROOM_ALPHABET[crypto.randomInt(ROOM_ALPHABET.length)];
  }
  return code;
}

function parseMetaFields(raw) {
  if (!raw || !raw.roomCode) return null;
  return {
    roomCode: raw.roomCode,
    gameId: raw.gameId || 'carcassonne',
    hostToken: raw.hostToken,
    status: raw.status || 'LOBBY',
    version: Number(raw.version || 0),
    nextSeq: Number(raw.nextSeq || 0),
    lastProcessedSeq: Number(raw.lastProcessedSeq || 0),
    config: raw.config ? JSON.parse(raw.config) : {},
    seats: raw.seats ? JSON.parse(raw.seats) : [],
    spectators: raw.spectators ? JSON.parse(raw.spectators) : [],
  };
}

function sanitizeLobby(meta, hbMap = {}) {
  const now = nowSec();
  const seats = meta.seats.map((s) => {
    const lastSeen = s.clientToken ? Number(hbMap[s.clientToken] || s.lastSeen || 0) : 0;
    const connected = lastSeen > 0 ? now - lastSeen < 16.0 : false;
    return {
      seatIndex: s.seatIndex,
      name: s.name,
      colorIndex: s.colorIndex,
      isBot: s.isBot,
      claimed: s.claimed,
      connected: s.isBot ? true : connected,
    };
  });
  return {
    roomCode: meta.roomCode,
    gameId: meta.gameId || 'carcassonne',
    status: meta.status,
    config: meta.config,
    seats,
    version: meta.version,
  };
}

function findClientInRoom(meta, token) {
  if (!token) return null;
  if (token === meta.hostToken) return { role: 'host', seatIndex: 0 };
  for (const s of meta.seats) {
    if (s.clientToken === token) {
      return { role: s.seatIndex === 0 ? 'host' : 'guest', seatIndex: s.seatIndex };
    }
  }
  for (const sp of meta.spectators) {
    if (sp.clientToken === token) {
      return { role: 'spectator', seatIndex: -1 };
    }
  }
  return null;
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
  res.setHeader('CDN-Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return req.body ? JSON.parse(req.body) : {};
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  return raw ? JSON.parse(raw) : {};
}

async function loadMetaAndHb(code) {
  const [metaRes, hbRes] = await redisPipeline([
    ['HGETALL', kMeta(code)],
    ['HGETALL', kHb(code)],
  ]);
  const meta = parseMetaFields(pairsToObject(metaRes?.result));
  const hbMap = pairsToObject(hbRes?.result);
  return { meta, hbMap };
}

async function handleCreateRoom(req, res) {
  const body = await readJsonBody(req);
  const hostName = String(body.name || 'Host').trim().slice(0, 24) || 'Host';
  let gameId = String(body.gameId || 'carcassonne').trim().toLowerCase();
  if (!VALID_GAME_IDS.has(gameId)) gameId = 'carcassonne';

  const code = await generateUniqueRoomCode();
  const hostToken = randomToken();
  const now = nowSec();

  const defaultConfig =
    gameId === 'saboteur'
      ? { seed: '', saboteur2: false, privacyCurtain: false }
      : {
          seed: '',
          expansions: {
            abbot: true,
            river: false,
            innsCathedrals: false,
            tradersBuilders: false,
            princessDragon: false,
            tower: false,
            abbeyMayor: false,
            anniversary20: false,
          },
          options: { showLegalHints: true, enableFarmers: true },
        };

  const defaultSeats = [
    { seatIndex: 0, name: hostName, colorIndex: 0, isBot: false, claimed: true, clientToken: hostToken, lastSeen: now },
    { seatIndex: 1, name: 'Player 2', colorIndex: 1, isBot: false, claimed: false, clientToken: null, lastSeen: 0 },
  ];
  if (['saboteur', 'skull', 'incangold'].includes(gameId)) {
    defaultSeats.push({
      seatIndex: 2,
      name: 'Player 3',
      colorIndex: 2,
      isBot: false,
      claimed: false,
      clientToken: null,
      lastSeen: 0,
    });
  }

  await redisPipeline([
    [
      'HSET',
      kMeta(code),
      'roomCode', code,
      'gameId', gameId,
      'hostToken', hostToken,
      'status', 'LOBBY',
      'version', '0',
      'nextSeq', '0',
      'lastProcessedSeq', '0',
      'config', JSON.stringify(defaultConfig),
      'seats', JSON.stringify(defaultSeats),
      'spectators', '[]',
    ],
    ['EXPIRE', kMeta(code), ROOM_TTL_SECONDS],
    ['HSET', kHb(code), hostToken, String(now)],
    ['EXPIRE', kHb(code), ROOM_TTL_SECONDS],
  ]);

  const meta = {
    roomCode: code,
    gameId,
    hostToken,
    status: 'LOBBY',
    version: 0,
    config: defaultConfig,
    seats: defaultSeats,
    spectators: [],
  };

  return sendJson(res, 201, {
    roomCode: code,
    gameId,
    hostToken,
    clientToken: hostToken,
    seatIndex: 0,
    role: 'host',
    lobby: sanitizeLobby(meta, { [hostToken]: String(now) }),
  });
}

function maxPlayersForGame(gameId, config) {
  switch (gameId) {
    case 'carcassonne':
      return config?.expansions?.innsCathedrals ? 6 : 5;
    case 'saboteur':
      return config?.saboteur2 ? 12 : 10;
    case 'azul':
    case 'splendor':
      return 4;
    case 'hanabi':
    case 'scout':
      return 5;
    case 'loveletter':
    case 'skull':
    case 'coup':
    case 'deepsea':
    case 'whist':
      return 6;
    case 'incangold':
      return 8;
    case 'cartographers':
    case 'shadowchancellor':
    case 'signalintruder':
      return 10;
    case 'wavelength':
      return 12;
    default:
      return 6;
  }
}

async function handleJoin(code, req, res) {
  const body = await readJsonBody(req);
  const name = String(body.name || 'Guest').trim().slice(0, 24) || 'Guest';
  const reconnectToken = body.reconnectToken || null;

  const { meta, hbMap } = await loadMetaAndHb(code);
  if (!meta) return sendJson(res, 404, { error: 'Room not found' });

  const now = nowSec();

  if (reconnectToken) {
    const existing = findClientInRoom(meta, reconnectToken);
    if (existing) {
      hbMap[reconnectToken] = String(now);
      await hsetWithTtl(kHb(code), { [reconnectToken]: String(now) }, ROOM_TTL_SECONDS);
      return sendJson(res, 200, {
        roomCode: code,
        gameId: meta.gameId,
        clientToken: reconnectToken,
        seatIndex: existing.seatIndex,
        role: existing.role,
        lobby: sanitizeLobby(meta, hbMap),
      });
    }
  }

  if (meta.status === 'LOBBY') {
    for (const seat of meta.seats) {
      if (!seat.isBot && !seat.claimed) {
        const token = randomToken();
        seat.claimed = true;
        seat.name = name;
        seat.clientToken = token;
        seat.lastSeen = now;
        hbMap[token] = String(now);
        await redisPipeline([
          ['HSET', kMeta(code), 'seats', JSON.stringify(meta.seats)],
          ['EXPIRE', kMeta(code), ROOM_TTL_SECONDS],
          ['HSET', kHb(code), token, String(now)],
          ['EXPIRE', kHb(code), ROOM_TTL_SECONDS],
        ]);
        await publishRoomWake(code, `join:${seat.seatIndex}`);
        return sendJson(res, 200, {
          roomCode: code,
          gameId: meta.gameId,
          clientToken: token,
          seatIndex: seat.seatIndex,
          role: 'guest',
          lobby: sanitizeLobby(meta, hbMap),
        });
      }
    }
    const maxP = maxPlayersForGame(meta.gameId, meta.config);
    if (meta.seats.length < maxP) {
      const token = randomToken();
      const usedColors = new Set(meta.seats.map((s) => s.colorIndex));
      let colorIndex = meta.seats.length % 8;
      for (let c = 0; c < 8; c++) {
        if (!usedColors.has(c)) {
          colorIndex = c;
          break;
        }
      }
      const newSeat = {
        seatIndex: meta.seats.length,
        name,
        colorIndex,
        isBot: false,
        claimed: true,
        clientToken: token,
        lastSeen: now,
      };
      meta.seats.push(newSeat);
      hbMap[token] = String(now);
      await redisPipeline([
        ['HSET', kMeta(code), 'seats', JSON.stringify(meta.seats)],
        ['EXPIRE', kMeta(code), ROOM_TTL_SECONDS],
        ['HSET', kHb(code), token, String(now)],
        ['EXPIRE', kHb(code), ROOM_TTL_SECONDS],
      ]);
      await publishRoomWake(code, `join:${newSeat.seatIndex}`);
      return sendJson(res, 200, {
        roomCode: code,
        gameId: meta.gameId,
        clientToken: token,
        seatIndex: newSeat.seatIndex,
        role: 'guest',
        lobby: sanitizeLobby(meta, hbMap),
      });
    }
  }

  const token = randomToken();
  meta.spectators.push({ clientToken: token, name, lastSeen: now });
  hbMap[token] = String(now);
  await redisPipeline([
    ['HSET', kMeta(code), 'spectators', JSON.stringify(meta.spectators)],
    ['EXPIRE', kMeta(code), ROOM_TTL_SECONDS],
    ['HSET', kHb(code), token, String(now)],
    ['EXPIRE', kHb(code), ROOM_TTL_SECONDS],
  ]);
  return sendJson(res, 200, {
    roomCode: code,
    gameId: meta.gameId,
    clientToken: token,
    seatIndex: -1,
    role: 'spectator',
    lobby: sanitizeLobby(meta, hbMap),
  });
}

async function handleLobby(code, req, res) {
  const body = await readJsonBody(req);
  const token = body.clientToken;

  const { meta, hbMap } = await loadMetaAndHb(code);
  if (!meta) return sendJson(res, 404, { error: 'Room not found' });

  const caller = findClientInRoom(meta, token);
  if (!caller) return sendJson(res, 403, { error: 'Unauthorized' });

  const updates = {};

  if (caller.role === 'host') {
    if ('gameId' in body && meta.status === 'LOBBY') {
      const newGid = String(body.gameId).trim().toLowerCase();
      if (VALID_GAME_IDS.has(newGid) && newGid !== meta.gameId) {
        meta.gameId = newGid;
        updates.gameId = newGid;
      }
    }
    if (body.config && typeof body.config === 'object') {
      meta.config = body.config;
      updates.config = JSON.stringify(meta.config);
    }
    if ('seatCount' in body) {
      const maxAllowed = meta.gameId === 'saboteur' ? 12 : 6;
      const targetCount = Math.max(2, Math.min(maxAllowed, Number(body.seatCount)));
      while (meta.seats.length < targetCount) {
        const idx = meta.seats.length;
        meta.seats.push({
          seatIndex: idx,
          name: `Player ${idx + 1}`,
          colorIndex: idx % 8,
          isBot: false,
          claimed: false,
          clientToken: null,
          lastSeen: 0,
        });
      }
      while (meta.seats.length > targetCount) {
        const removed = meta.seats.pop();
        if (removed.clientToken) {
          meta.spectators.push({
            clientToken: removed.clientToken,
            name: removed.name,
            lastSeen: removed.lastSeen,
          });
          updates.spectators = JSON.stringify(meta.spectators);
        }
      }
      updates.seats = JSON.stringify(meta.seats);
    }
    if (body.addBot && meta.seats.length < 12) {
      const idx = meta.seats.length;
      meta.seats.push({
        seatIndex: idx,
        name: `Bot ${idx + 1}`,
        colorIndex: idx % 8,
        isBot: true,
        claimed: false,
        clientToken: null,
        lastSeen: 0,
      });
      updates.seats = JSON.stringify(meta.seats);
    }
    if (body.seatUpdate && typeof body.seatUpdate === 'object') {
      const su = body.seatUpdate;
      const idx = Number(su.seatIndex ?? -1);
      if (idx >= 0 && idx < meta.seats.length) {
        const seat = meta.seats[idx];
        if ('isBot' in su && idx > 0) {
          seat.isBot = !!su.isBot;
          if (seat.isBot) {
            seat.claimed = false;
            seat.clientToken = null;
            if (seat.name.startsWith('Player ')) seat.name = `Bot ${idx + 1}`;
          } else if (seat.name.startsWith('Bot ')) {
            seat.name = `Player ${idx + 1}`;
          }
        }
        if ('name' in su) seat.name = String(su.name).slice(0, 24);
        if ('colorIndex' in su) {
          const newC = ((Number(su.colorIndex) % 8) + 8) % 8;
          for (const other of meta.seats) {
            if (other.seatIndex !== idx && other.colorIndex === newC) {
              other.colorIndex = seat.colorIndex;
              break;
            }
          }
          seat.colorIndex = newC;
        }
        if (su.kick && idx > 0) {
          seat.claimed = false;
          seat.clientToken = null;
          seat.lastSeen = 0;
          seat.name = `Player ${idx + 1}`;
        }
        updates.seats = JSON.stringify(meta.seats);
      }
    }
    if (body.setSeatColor && typeof body.setSeatColor === 'object') {
      const idx = Number(body.setSeatColor.seatIndex ?? -1);
      if (idx >= 0 && idx < meta.seats.length) {
        const newC = ((Number(body.setSeatColor.colorIndex) % 8) + 8) % 8;
        const taken = meta.seats.some((o) => o.seatIndex !== idx && o.colorIndex === newC);
        if (!taken) {
          meta.seats[idx].colorIndex = newC;
          updates.seats = JSON.stringify(meta.seats);
        }
      }
    }
  } else {
    const idx = caller.seatIndex;
    if (idx >= 0 && idx < meta.seats.length) {
      const seat = meta.seats[idx];
      if ('name' in body) {
        seat.name = String(body.name).slice(0, 24);
        updates.seats = JSON.stringify(meta.seats);
      }
      const cVal = 'colorIndex' in body ? body.colorIndex : body.setSeatColor?.colorIndex;
      if (cVal !== undefined) {
        const newC = ((Number(cVal) % 8) + 8) % 8;
        const taken = meta.seats.some((o) => o.seatIndex !== idx && o.colorIndex === newC);
        if (!taken) {
          seat.colorIndex = newC;
          updates.seats = JSON.stringify(meta.seats);
        }
      }
    }
  }

  if (Object.keys(updates).length > 0) {
    await hsetWithTtl(kMeta(code), updates, ROOM_TTL_SECONDS);
    await publishRoomWake(code, `lobby:${Date.now()}`);
  }
  return sendJson(res, 200, { ok: true, lobby: sanitizeLobby(meta, hbMap) });
}

function buildStateFieldArray(body) {
  const flat = [];
  if (body.publicState !== undefined && body.publicState !== null) {
    flat.push('mode', 'split', 'publicState', JSON.stringify(body.publicState), 'state', '');
    const privMap = body.privateBySeat && typeof body.privateBySeat === 'object' ? body.privateBySeat : {};
    for (const [seatKey, val] of Object.entries(privMap)) {
      flat.push(`priv:${seatKey}`, val === null || val === undefined ? 'null' : JSON.stringify(val));
    }
  } else {
    flat.push('mode', 'legacy', 'state', body.state !== undefined && body.state !== null ? JSON.stringify(body.state) : '', 'publicState', '');
  }
  return flat;
}

async function handleStart(code, req, res) {
  const body = await readJsonBody(req);
  const token = body.clientToken;

  const { meta, hbMap } = await loadMetaAndHb(code);
  if (!meta) return sendJson(res, 404, { error: 'Room not found' });
  if (token !== meta.hostToken) return sendJson(res, 403, { error: 'Only host can start match' });

  const stateFlat = buildStateFieldArray(body);
  const [verRes] = await redisPipeline([
    ['HINCRBY', kMeta(code), 'version', 1],
    ['HSET', kMeta(code), 'status', 'PLAYING', 'lastProcessedSeq', '0', 'nextSeq', '0'],
    ['EXPIRE', kMeta(code), ROOM_TTL_SECONDS],
    ['DEL', kState(code), kActions(code)],
    ['HSET', kState(code), ...stateFlat],
    ['EXPIRE', kState(code), ROOM_TTL_SECONDS],
  ]);

  const nextVersion = Number(verRes?.result || 1);
  meta.status = 'PLAYING';
  meta.version = nextVersion;
  await publishRoomWake(code, `start:${nextVersion}`);
  return sendJson(res, 200, { ok: true, version: nextVersion, lobby: sanitizeLobby(meta, hbMap) });
}

async function handleAction(code, req, res) {
  const body = await readJsonBody(req);
  const token = body.clientToken;

  const raw = await hgetFields(kMeta(code), ['roomCode', 'hostToken', 'seats', 'spectators']);
  if (!raw.roomCode) return sendJson(res, 404, { error: 'Room not found' });

  const meta = parseMetaFields(raw);
  const caller = findClientInRoom(meta, token);
  if (!caller || caller.seatIndex < 0) {
    return sendJson(res, 403, { error: 'Only seated players can submit actions' });
  }

  // Atomic monotonic sequence number — never races with concurrent actions or state pushes!
  const seq = Number(await redisCommand(['HINCRBY', kMeta(code), 'nextSeq', 1]));
  const entry = {
    seq,
    seatIndex: caller.seatIndex,
    action: body.action,
    timestamp: nowSec(),
  };

  const wakeMsg = `action:${seq}`;
  await redisPipeline([
    ['HSET', kActions(code), String(seq), JSON.stringify(entry)],
    ['EXPIRE', kActions(code), ROOM_TTL_SECONDS],
    ['EXPIRE', kMeta(code), ROOM_TTL_SECONDS],
    ['PUBLISH', roomWakeChannel(code), wakeMsg],
  ]);
  roomWakeBus.emit(roomWakeChannel(code), wakeMsg);

  return sendJson(res, 200, { ok: true, seq });
}

async function handleState(code, req, res) {
  const body = await readJsonBody(req);
  const token = body.clientToken;
  const lastSeq = Number(body.lastProcessedSeq || 0);

  const raw = await hgetFields(kMeta(code), ['roomCode', 'hostToken', 'lastProcessedSeq']);
  if (!raw.roomCode) return sendJson(res, 404, { error: 'Room not found' });
  if (token !== raw.hostToken) return sendJson(res, 403, { error: 'Only host can publish state' });

  const stateFlat = buildStateFieldArray(body);
  const cmds = [
    ['HSET', kState(code), ...stateFlat],
    ['EXPIRE', kState(code), ROOM_TTL_SECONDS],
    ['HINCRBY', kMeta(code), 'version', 1],
    ['EXPIRE', kMeta(code), ROOM_TTL_SECONDS],
  ];

  // Safely prune ONLY actions with seq <= lastSeq without ever deleting newer concurrent actions!
  if (lastSeq > Number(raw.lastProcessedSeq || 0)) {
    cmds.push(['HSET', kMeta(code), 'lastProcessedSeq', String(lastSeq)]);
    const existingKeys = await redisCommand(['HKEYS', kActions(code)]);
    const toDelete = Array.isArray(existingKeys) ? existingKeys.filter((k) => Number(k) <= lastSeq) : [];
    if (toDelete.length > 0) {
      cmds.push(['HDEL', kActions(code), ...toDelete]);
    }
  }

  const wakeMsg = `state:${Date.now()}`;
  cmds.push(['PUBLISH', roomWakeChannel(code), wakeMsg]);
  const results = await redisPipeline(cmds);
  const nextVersion = Number(results[2]?.result || 1);
  roomWakeBus.emit(roomWakeChannel(code), `state:${nextVersion}`);
  return sendJson(res, 200, { ok: true, version: nextVersion });
}

async function handleSync(code, urlObj, res) {
  const token = urlObj.searchParams.get('token') || '';
  const sinceVersion = Number(urlObj.searchParams.get('sinceVersion') || '0');
  const sinceSeq = Number(urlObj.searchParams.get('sinceSeq') || '0');

  // Lightweight pipeline: meta + heartbeats ONLY (skipping state payload unless version changed)
  const { meta, hbMap } = await loadMetaAndHb(code);
  if (!meta) return sendJson(res, 404, { error: 'Room not found' });

  const now = nowSec();
  const caller = findClientInRoom(meta, token);

  // Throttled heartbeat written strictly to isolated kHb(code) hash (at most once per 10s)
  if (caller && token) {
    const prevSeen = Number(hbMap[token] || 0);
    if (now - prevSeen >= HEARTBEAT_THROTTLE_SEC) {
      hbMap[token] = String(now);
      await hsetWithTtl(kHb(code), { [token]: String(now) }, ROOM_TTL_SECONDS);
    }
  }

  const changed = meta.version > sinceVersion;
  const resp = {
    roomCode: code,
    gameId: meta.gameId,
    status: meta.status,
    version: meta.version,
    changed,
    lobby: sanitizeLobby(meta, hbMap),
  };

  const followUps = [];
  let stateIdx = -1;
  let actionsIdx = -1;

  if (changed) {
    const seatIdx = caller ? caller.seatIndex : -1;
    const fields = ['mode', 'state', 'publicState'];
    if (seatIdx >= 0) fields.push(`priv:${seatIdx}`);
    stateIdx = followUps.length;
    followUps.push(['HMGET', kState(code), ...fields]);
  }

  if (caller && caller.role === 'host') {
    actionsIdx = followUps.length;
    followUps.push(['HGETALL', kActions(code)]);
  }

  if (followUps.length > 0) {
    const resArr = await redisPipeline(followUps);
    if (stateIdx >= 0) {
      const vals = resArr[stateIdx]?.result || [];
      const [mode, legacyState, pubState, privStr] = vals;
      if (mode === 'split' && pubState) {
        resp.publicState = JSON.parse(pubState);
        const seatIdx = caller ? caller.seatIndex : -1;
        resp.privateState = seatIdx >= 0 && privStr && privStr !== 'null' ? JSON.parse(privStr) : null;
      } else if (legacyState) {
        resp.state = JSON.parse(legacyState);
      }
    }
    if (actionsIdx >= 0) {
      const actObj = pairsToObject(resArr[actionsIdx]?.result);
      resp.actions = Object.values(actObj)
        .map((s) => JSON.parse(s))
        .filter((a) => a.seq > sinceSeq)
        .sort((a, b) => a.seq - b.seq);
    }
  }

  return sendJson(res, 200, resp);
}

export default async function handler(req, res) {
  try {
    const host = req.headers?.host || 'localhost';
    const proto = req.headers?.['x-forwarded-proto'] || 'https';
    const urlObj = new URL(req.url, `${proto}://${host}`);
    const pathname = urlObj.pathname;
    const method = (req.method || 'GET').toUpperCase();

    if (method === 'GET' && pathname === '/api/server-info') {
      return sendJson(res, 200, {
        isLocalHost: false,
        isCloud: true,
        tunnelStatus: 'cloud',
        publicUrl: `${proto}://${host}`,
        lanUrl: null,
        cloudflaredInstalled: false,
      });
    }

    if (pathname.startsWith('/api/tunnel/')) {
      return sendJson(res, 403, { error: 'Forbidden: tunnel control is unavailable in cloud mode' });
    }

    if (method === 'POST' && pathname === '/api/rooms') {
      return await handleCreateRoom(req, res);
    }

    const eventsMatch = pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/events$/);
    if (method === 'GET' && eventsMatch) {
      return await handleRoomEvents(req, res, eventsMatch[1]);
    }

    const syncMatch = pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/sync$/);
    if (method === 'GET' && syncMatch) {
      return await handleSync(syncMatch[1], urlObj, res);
    }

    const actionMatch = pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/(join|lobby|start|action|state)$/);
    if (method === 'POST' && actionMatch) {
      const [, code, op] = actionMatch;
      if (op === 'join') return await handleJoin(code, req, res);
      if (op === 'lobby') return await handleLobby(code, req, res);
      if (op === 'start') return await handleStart(code, req, res);
      if (op === 'action') return await handleAction(code, req, res);
      if (op === 'state') return await handleState(code, req, res);
    }

    return sendJson(res, 404, { error: 'Endpoint not found' });
  } catch (err) {
    if (err instanceof MissingRedisCredentialsError) {
      return sendJson(res, 503, { error: err.message });
    }
    return sendJson(res, 500, { error: err?.message || 'Internal server error' });
  }
}
