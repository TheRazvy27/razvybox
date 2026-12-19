import crypto from 'node:crypto';
import {
  hgetFields,
  hsetWithTtl,
  MissingRedisCredentialsError,
  redisCommand,
} from './_redis.js';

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

function roomKey(code) {
  return `room:${code}`;
}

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
    const exists = await redisCommand(['EXISTS', roomKey(code)]);
    if (!exists) return code;
  }
  let code = '';
  for (let j = 0; j < 6; j++) {
    code += ROOM_ALPHABET[crypto.randomInt(ROOM_ALPHABET.length)];
  }
  return code;
}

function sanitizeLobby(meta, version) {
  const now = nowSec();
  const seats = meta.seats.map((s) => {
    const connected = s.lastSeen > 0 ? now - s.lastSeen < 12.0 : false;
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
    version,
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
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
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

  const meta = {
    roomCode: code,
    gameId,
    hostToken,
    status: 'LOBBY',
    createdAt: now,
    lastActivity: now,
    nextSeq: 1,
    lastProcessedSeq: 0,
    config: defaultConfig,
    seats: defaultSeats,
    spectators: [],
  };

  await hsetWithTtl(
    roomKey(code),
    {
      meta: JSON.stringify(meta),
      version: '0',
      state: '',
      publicState: '',
      privateBySeat: '',
      actionQueue: '[]',
    },
    ROOM_TTL_SECONDS
  );

  return sendJson(res, 201, {
    roomCode: code,
    gameId,
    hostToken,
    clientToken: hostToken,
    seatIndex: 0,
    role: 'host',
    lobby: sanitizeLobby(meta, 0),
  });
}

async function handleJoin(code, req, res) {
  const body = await readJsonBody(req);
  const name = String(body.name || 'Guest').trim().slice(0, 24) || 'Guest';
  const reconnectToken = body.reconnectToken || null;

  const row = await hgetFields(roomKey(code), ['meta', 'version']);
  if (!row.meta) return sendJson(res, 404, { error: 'Room not found' });

  const meta = JSON.parse(row.meta);
  const version = Number(row.version || 0);
  const now = nowSec();
  meta.lastActivity = now;

  if (reconnectToken) {
    const existing = findClientInRoom(meta, reconnectToken);
    if (existing) {
      if (existing.seatIndex >= 0) {
        meta.seats[existing.seatIndex].lastSeen = now;
      } else {
        for (const sp of meta.spectators) {
          if (sp.clientToken === reconnectToken) sp.lastSeen = now;
        }
      }
      await hsetWithTtl(roomKey(code), { meta: JSON.stringify(meta) }, ROOM_TTL_SECONDS);
      return sendJson(res, 200, {
        roomCode: code,
        gameId: meta.gameId || 'carcassonne',
        clientToken: reconnectToken,
        seatIndex: existing.seatIndex,
        role: existing.role,
        lobby: sanitizeLobby(meta, version),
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
        await hsetWithTtl(roomKey(code), { meta: JSON.stringify(meta) }, ROOM_TTL_SECONDS);
        return sendJson(res, 200, {
          roomCode: code,
          gameId: meta.gameId || 'carcassonne',
          clientToken: token,
          seatIndex: seat.seatIndex,
          role: 'guest',
          lobby: sanitizeLobby(meta, version),
        });
      }
    }
  }

  const token = randomToken();
  meta.spectators.push({ clientToken: token, name, lastSeen: now });
  await hsetWithTtl(roomKey(code), { meta: JSON.stringify(meta) }, ROOM_TTL_SECONDS);
  return sendJson(res, 200, {
    roomCode: code,
    gameId: meta.gameId || 'carcassonne',
    clientToken: token,
    seatIndex: -1,
    role: 'spectator',
    lobby: sanitizeLobby(meta, version),
  });
}

async function handleLobby(code, req, res) {
  const body = await readJsonBody(req);
  const token = body.clientToken;

  const row = await hgetFields(roomKey(code), ['meta', 'version']);
  if (!row.meta) return sendJson(res, 404, { error: 'Room not found' });

  const meta = JSON.parse(row.meta);
  const version = Number(row.version || 0);
  const caller = findClientInRoom(meta, token);
  if (!caller) return sendJson(res, 403, { error: 'Unauthorized' });

  meta.lastActivity = nowSec();

  if (caller.role === 'host') {
    if ('gameId' in body && meta.status === 'LOBBY') {
      const newGid = String(body.gameId).trim().toLowerCase();
      if (VALID_GAME_IDS.has(newGid) && newGid !== meta.gameId) {
        meta.gameId = newGid;
      }
    }
    if (body.config && typeof body.config === 'object') {
      meta.config = body.config;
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
        }
      }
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
      }
    }
    if (body.setSeatColor && typeof body.setSeatColor === 'object') {
      const idx = Number(body.setSeatColor.seatIndex ?? -1);
      if (idx >= 0 && idx < meta.seats.length) {
        const newC = ((Number(body.setSeatColor.colorIndex) % 8) + 8) % 8;
        const taken = meta.seats.some((o) => o.seatIndex !== idx && o.colorIndex === newC);
        if (!taken) meta.seats[idx].colorIndex = newC;
      }
    }
  } else {
    const idx = caller.seatIndex;
    if (idx >= 0 && idx < meta.seats.length) {
      const seat = meta.seats[idx];
      if ('name' in body) seat.name = String(body.name).slice(0, 24);
      const cVal = 'colorIndex' in body ? body.colorIndex : body.setSeatColor?.colorIndex;
      if (cVal !== undefined) {
        const newC = ((Number(cVal) % 8) + 8) % 8;
        const taken = meta.seats.some((o) => o.seatIndex !== idx && o.colorIndex === newC);
        if (!taken) seat.colorIndex = newC;
      }
    }
  }

  await hsetWithTtl(roomKey(code), { meta: JSON.stringify(meta) }, ROOM_TTL_SECONDS);
  return sendJson(res, 200, { ok: true, lobby: sanitizeLobby(meta, version) });
}

async function handleStart(code, req, res) {
  const body = await readJsonBody(req);
  const token = body.clientToken;

  const row = await hgetFields(roomKey(code), ['meta']);
  if (!row.meta) return sendJson(res, 404, { error: 'Room not found' });

  const meta = JSON.parse(row.meta);
  if (token !== meta.hostToken) return sendJson(res, 403, { error: 'Only host can start match' });

  meta.status = 'PLAYING';
  meta.lastActivity = nowSec();
  const nextVersion = 1;

  await hsetWithTtl(
    roomKey(code),
    {
      meta: JSON.stringify(meta),
      version: String(nextVersion),
      state: body.state !== undefined && body.state !== null ? JSON.stringify(body.state) : '',
      publicState: body.publicState !== undefined && body.publicState !== null ? JSON.stringify(body.publicState) : '',
      privateBySeat: body.privateBySeat !== undefined && body.privateBySeat !== null ? JSON.stringify(body.privateBySeat) : '',
      actionQueue: '[]',
    },
    ROOM_TTL_SECONDS
  );

  return sendJson(res, 200, { ok: true, version: nextVersion, lobby: sanitizeLobby(meta, nextVersion) });
}

async function handleAction(code, req, res) {
  const body = await readJsonBody(req);
  const token = body.clientToken;

  const row = await hgetFields(roomKey(code), ['meta', 'actionQueue']);
  if (!row.meta) return sendJson(res, 404, { error: 'Room not found' });

  const meta = JSON.parse(row.meta);
  const caller = findClientInRoom(meta, token);
  if (!caller || caller.seatIndex < 0) {
    return sendJson(res, 403, { error: 'Only seated players can submit actions' });
  }

  const queue = row.actionQueue ? JSON.parse(row.actionQueue) : [];
  const seq = meta.nextSeq;
  meta.nextSeq += 1;
  const now = nowSec();
  meta.lastActivity = now;

  queue.push({
    seq,
    seatIndex: caller.seatIndex,
    action: body.action,
    timestamp: now,
  });

  await hsetWithTtl(
    roomKey(code),
    {
      meta: JSON.stringify(meta),
      actionQueue: JSON.stringify(queue),
    },
    ROOM_TTL_SECONDS
  );

  return sendJson(res, 200, { ok: true, seq });
}

async function handleState(code, req, res) {
  const body = await readJsonBody(req);
  const token = body.clientToken;
  const lastSeq = Number(body.lastProcessedSeq || 0);

  const row = await hgetFields(roomKey(code), ['meta', 'version', 'actionQueue']);
  if (!row.meta) return sendJson(res, 404, { error: 'Room not found' });

  const meta = JSON.parse(row.meta);
  if (token !== meta.hostToken) return sendJson(res, 403, { error: 'Only host can publish state' });

  const nextVersion = Number(row.version || 0) + 1;
  meta.lastActivity = nowSec();

  const fields = {
    meta: JSON.stringify(meta),
    version: String(nextVersion),
  };

  if (body.publicState !== undefined && body.publicState !== null) {
    fields.publicState = JSON.stringify(body.publicState);
    fields.privateBySeat = JSON.stringify(body.privateBySeat || {});
    fields.state = '';
  } else {
    fields.state = body.state !== undefined && body.state !== null ? JSON.stringify(body.state) : '';
    fields.publicState = '';
    fields.privateBySeat = '';
  }

  if (lastSeq > meta.lastProcessedSeq) {
    meta.lastProcessedSeq = lastSeq;
    fields.meta = JSON.stringify(meta);
    const queue = row.actionQueue ? JSON.parse(row.actionQueue) : [];
    const pruned = queue.filter((a) => a.seq > lastSeq);
    fields.actionQueue = JSON.stringify(pruned);
  }

  await hsetWithTtl(roomKey(code), fields, ROOM_TTL_SECONDS);
  return sendJson(res, 200, { ok: true, version: nextVersion });
}

async function handleSync(code, urlObj, res) {
  const token = urlObj.searchParams.get('token') || '';
  const sinceVersion = Number(urlObj.searchParams.get('sinceVersion') || '0');
  const sinceSeq = Number(urlObj.searchParams.get('sinceSeq') || '0');

  // Lightweight check first: skip state/publicState/privateBySeat if unchanged!
  const light = await hgetFields(roomKey(code), ['meta', 'version', 'actionQueue']);
  if (!light.meta) return sendJson(res, 404, { error: 'Room not found' });

  const meta = JSON.parse(light.meta);
  const version = Number(light.version || 0);
  const now = nowSec();
  const caller = findClientInRoom(meta, token);

  let shouldWriteMeta = false;
  if (caller) {
    if (caller.seatIndex >= 0) {
      const seat = meta.seats[caller.seatIndex];
      if (now - (seat.lastSeen || 0) >= HEARTBEAT_THROTTLE_SEC) {
        seat.lastSeen = now;
        shouldWriteMeta = true;
      }
    } else {
      for (const sp of meta.spectators) {
        if (sp.clientToken === token && now - (sp.lastSeen || 0) >= HEARTBEAT_THROTTLE_SEC) {
          sp.lastSeen = now;
          shouldWriteMeta = true;
        }
      }
    }
  }

  if (shouldWriteMeta) {
    await hsetWithTtl(roomKey(code), { meta: JSON.stringify(meta) }, ROOM_TTL_SECONDS);
  }

  const changed = version > sinceVersion;
  const resp = {
    roomCode: code,
    gameId: meta.gameId || 'carcassonne',
    status: meta.status,
    version,
    changed,
    lobby: sanitizeLobby(meta, version),
  };

  if (changed) {
    const payload = await hgetFields(roomKey(code), ['state', 'publicState', 'privateBySeat']);
    if (payload.publicState) {
      resp.publicState = JSON.parse(payload.publicState);
      const seatIdx = caller ? caller.seatIndex : -1;
      const privMap = payload.privateBySeat ? JSON.parse(payload.privateBySeat) : {};
      resp.privateState = seatIdx >= 0 ? (privMap[String(seatIdx)] ?? null) : null;
    } else if (payload.state) {
      resp.state = JSON.parse(payload.state);
    }
  }

  if (caller && caller.role === 'host') {
    const queue = light.actionQueue ? JSON.parse(light.actionQueue) : [];
    resp.actions = queue.filter((a) => a.seq > sinceSeq);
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
