import {
  MissingRedisCredentialsError,
  pairsToObject,
  redisCommand,
  subscribeRoomWake,
} from './_redis.js';

export const config = {
  maxDuration: 300,
};

const HEARTBEAT_MS = 20000;
const MAX_STREAM_MS = 240000;

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  res.end(JSON.stringify(data));
}

function isTokenAuthorized(metaObj, token) {
  if (!metaObj || !metaObj.roomCode || !token) return false;
  if (token === metaObj.hostToken) return true;
  try {
    const seats = JSON.parse(metaObj.seats || '[]');
    if (seats.some((s) => s.clientToken === token)) return true;
  } catch {
    // ignore
  }
  try {
    const specs = JSON.parse(metaObj.spectators || '[]');
    if (specs.some((s) => s.clientToken === token)) return true;
  } catch {
    // ignore
  }
  return false;
}

export async function handleRoomEvents(req, res, forcedCode = null, maxStreamMs = MAX_STREAM_MS) {
  try {
    const host = req.headers?.host || 'localhost';
    const proto = req.headers?.['x-forwarded-proto'] || 'https';
    const urlObj = new URL(req.url, `${proto}://${host}`);
    const match = urlObj.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/events$/);
    const code = (forcedCode || match?.[1] || urlObj.searchParams.get('code') || '').trim().toUpperCase();
    const token = urlObj.searchParams.get('token') || '';

    if (!code) return sendJson(res, 404, { error: 'Room not found' });

    const rawMeta = await redisCommand(['HGETALL', `room:${code}:meta`]);
    const metaObj = pairsToObject(rawMeta);
    if (!metaObj || !metaObj.roomCode) {
      return sendJson(res, 404, { error: 'Room not found' });
    }
    if (!isTokenAuthorized(metaObj, token)) {
      return sendJson(res, 403, { error: 'Unauthorized' });
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
    res.setHeader('CDN-Cache-Control', 'no-store');
    if (typeof res.flushHeaders === 'function') res.flushHeaders();

    res.write('retry: 500\nevent: connected\ndata: ok\n\n');

    const ac = new AbortController();
    let closed = false;

    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(pingTimer);
      clearTimeout(maxTimer);
      ac.abort();
      try {
        if (!res.writableEnded) res.end();
      } catch {
        // ignore
      }
    };

    const unsub = subscribeRoomWake(
      code,
      (payload) => {
        if (closed || res.writableEnded) return;
        try {
          res.write(`event: wake\ndata: ${payload}\n\n`);
        } catch {
          cleanup();
        }
      },
      ac.signal
    );

    const pingTimer = setInterval(() => {
      if (closed || res.writableEnded) {
        cleanup();
        return;
      }
      try {
        res.write(': ping\n\n');
      } catch {
        cleanup();
      }
    }, HEARTBEAT_MS);

    const maxTimer = setTimeout(() => {
      cleanup();
    }, maxStreamMs);

    req.on('close', () => {
      unsub();
      cleanup();
    });
    req.on('aborted', () => {
      unsub();
      cleanup();
    });

    await new Promise((resolve) => {
      ac.signal.addEventListener('abort', resolve, { once: true });
    });
  } catch (err) {
    if (err instanceof MissingRedisCredentialsError) {
      return sendJson(res, 503, { error: err.message });
    }
    if (!res.headersSent) {
      return sendJson(res, 500, { error: err?.message || 'Internal server error' });
    }
    try {
      res.end();
    } catch {
      // ignore
    }
  }
}

export default async function handler(req, res) {
  if ((req.method || 'GET').toUpperCase() !== 'GET') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }
  return handleRoomEvents(req, res);
}
