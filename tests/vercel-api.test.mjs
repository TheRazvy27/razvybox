import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { clearMemoryRedisForTests } from '../api/_redis.js';
import handler from '../api/index.js';

function invoke(method, urlPath, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const rawBody = body !== null ? JSON.stringify(body) : '';
    const req = Readable.from(rawBody ? [rawBody] : []);
    req.method = method;
    req.url = urlPath;
    req.headers = { host: 'razvybox.vercel.app', 'x-forwarded-proto': 'https', ...headers };

    const outHeaders = {};
    let chunks = [];
    const res = {
      statusCode: 200,
      setHeader(k, v) {
        outHeaders[k.toLowerCase()] = v;
      },
      end(chunk) {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        const text = Buffer.concat(chunks).toString('utf-8');
        resolve({
          status: res.statusCode,
          headers: outHeaders,
          json: text ? JSON.parse(text) : null,
        });
      },
    };

    handler(req, res).catch(reject);
  });
}

async function run() {
  clearMemoryRedisForTests();

  // 1. /api/server-info
  const info = await invoke('GET', '/api/server-info');
  assert.equal(info.status, 200);
  assert.equal(info.json.isLocalHost, false);
  assert.equal(info.json.isCloud, true);
  assert.equal(info.json.tunnelStatus, 'cloud');
  assert.equal(info.json.publicUrl, 'https://razvybox.vercel.app');
  assert.equal(info.json.lanUrl, null);
  assert.equal(info.json.cloudflaredInstalled, false);
  assert.ok(info.headers['cache-control']?.includes('no-store'));

  // 2. /api/tunnel/* returns 403 in cloud mode
  for (const ep of ['/api/tunnel/start', '/api/tunnel/stop']) {
    const r = await invoke('POST', ep, {});
    assert.equal(r.status, 403);
  }

  // 3. Create room, join, reconnect, spectator overflow
  const created = await invoke('POST', '/api/rooms', { name: 'HostA', gameId: 'whist' });
  assert.equal(created.status, 201);
  assert.equal(created.json.roomCode.length, 5);
  assert.equal(created.json.gameId, 'whist');
  const code = created.json.roomCode;
  const hostTok = created.json.hostToken;

  const j1 = await invoke('POST', `/api/rooms/${code}/join`, { name: 'GuestB' });
  assert.equal(j1.status, 200);
  assert.equal(j1.json.seatIndex, 1);
  assert.equal(j1.json.role, 'guest');
  const guestTok = j1.json.clientToken;

  // Reconnect with same token
  const recon = await invoke('POST', `/api/rooms/${code}/join`, { name: 'GuestB', reconnectToken: guestTok });
  assert.equal(recon.status, 200);
  assert.equal(recon.json.seatIndex, 1);
  assert.equal(recon.json.clientToken, guestTok);

  // Additional guests auto-expand seats up to game max (6p for Whist) in LOBBY
  const j2 = await invoke('POST', `/api/rooms/${code}/join`, { name: 'GuestC' });
  assert.equal(j2.status, 200);
  assert.equal(j2.json.role, 'guest');
  assert.equal(j2.json.seatIndex, 2);

  // Fill remaining Whist seats (3, 4, 5), then 7th player overflows to spectator
  for (let i = 3; i < 6; i++) {
    const jx = await invoke('POST', `/api/rooms/${code}/join`, { name: `Guest${i}` });
    assert.equal(jx.json.role, 'guest');
    assert.equal(jx.json.seatIndex, i);
  }
  const spec = await invoke('POST', `/api/rooms/${code}/join`, { name: 'SpecOverflow' });
  assert.equal(spec.status, 200);
  assert.equal(spec.json.role, 'spectator');
  assert.equal(spec.json.seatIndex, -1);
  const specTok = spec.json.clientToken;

  // 4. Lobby updates (addBot, gameId switch)
  const lob = await invoke('POST', `/api/rooms/${code}/lobby`, {
    clientToken: hostTok,
    addBot: true,
    config: { scheduleType: 'quick' },
  });
  assert.equal(lob.status, 200);
  assert.equal(lob.json.lobby.seats.length, 7);
  assert.equal(lob.json.lobby.config.scheduleType, 'quick');

  // 5. Start match with split publicState + privateBySeat
  const start = await invoke('POST', `/api/rooms/${code}/start`, {
    clientToken: hostTok,
    publicState: { gameId: 'whist', phase: 'BIDDING', handSize: 1 },
    privateBySeat: {
      0: { hand: [{ hidden: true }], foreheadCards: [{ seatIndex: 1, card: { id: 'AS' } }] },
      1: { hand: [{ hidden: true }], foreheadCards: [{ seatIndex: 0, card: { id: 'KH' } }] },
    },
  });
  assert.equal(start.status, 200);
  assert.equal(start.json.version, 1);

  // 6. Strict privateBySeat isolation & version-gated /sync
  const syncHost = await invoke('GET', `/api/rooms/${code}/sync?token=${hostTok}&sinceVersion=0&sinceSeq=0`);
  assert.equal(syncHost.status, 200);
  assert.equal(syncHost.json.changed, true);
  assert.equal(syncHost.json.privateState.foreheadCards[0].card.id, 'AS');

  const syncGuest = await invoke('GET', `/api/rooms/${code}/sync?token=${guestTok}&sinceVersion=0`);
  assert.equal(syncGuest.json.privateState.foreheadCards[0].card.id, 'KH');

  const syncSpec = await invoke('GET', `/api/rooms/${code}/sync?token=${specTok}&sinceVersion=0`);
  assert.equal(syncSpec.json.privateState, null);

  // Unchanged sinceVersion=1 omits state payload
  const syncSame = await invoke('GET', `/api/rooms/${code}/sync?token=${guestTok}&sinceVersion=1`);
  assert.equal(syncSame.json.changed, false);
  assert.equal(syncSame.json.publicState, undefined);
  assert.equal(syncSame.json.privateState, undefined);

  // 7. Action queue & state publish pruning
  const act = await invoke('POST', `/api/rooms/${code}/action`, {
    clientToken: guestTok,
    action: { type: 'PLACE_BID', payload: { bid: 1 } },
  });
  assert.equal(act.status, 200);
  assert.equal(act.json.seq, 1);

  const hostPoll = await invoke('GET', `/api/rooms/${code}/sync?token=${hostTok}&sinceVersion=1&sinceSeq=0`);
  assert.equal(hostPoll.json.actions.length, 1);
  assert.equal(hostPoll.json.actions[0].seq, 1);

  const pub2 = await invoke('POST', `/api/rooms/${code}/state`, {
    clientToken: hostTok,
    publicState: { gameId: 'whist', phase: 'PLAY_TRICK', handSize: 1 },
    privateBySeat: { 0: { hand: [] }, 1: { hand: [] } },
    lastProcessedSeq: 1,
  });
  assert.equal(pub2.status, 200);
  assert.equal(pub2.json.version, 2);

  const hostPoll2 = await invoke('GET', `/api/rooms/${code}/sync?token=${hostTok}&sinceVersion=2&sinceSeq=0`);
  assert.equal(hostPoll2.json.actions.length, 0, 'Processed actions pruned from queue');

  // 8. Concurrency stress test: 20 simultaneous actions, state pushes, and syncs
  const stressPromises = [];
  for (let i = 0; i < 10; i++) {
    stressPromises.push(
      invoke('POST', `/api/rooms/${code}/action`, {
        clientToken: guestTok,
        action: { type: 'STRESS_ACT', payload: { idx: i } },
      })
    );
  }
  for (let i = 0; i < 5; i++) {
    stressPromises.push(
      invoke('POST', `/api/rooms/${code}/state`, {
        clientToken: hostTok,
        publicState: { gameId: 'whist', phase: 'PLAY_TRICK', stress: i },
        privateBySeat: { 0: { secret: 'hostOnly' }, 1: { secret: 'guestOnly' } },
        lastProcessedSeq: 1, // Must NEVER prune newly appended actions with seq > 1!
      })
    );
  }
  for (let i = 0; i < 5; i++) {
    stressPromises.push(invoke('GET', `/api/rooms/${code}/sync?token=${guestTok}&sinceVersion=0`));
  }
  const stressResults = await Promise.all(stressPromises);
  assert.ok(stressResults.every((r) => r.status === 200), 'All 20 concurrent requests succeeded');

  const afterStress = await invoke('GET', `/api/rooms/${code}/sync?token=${hostTok}&sinceVersion=0&sinceSeq=1`);
  assert.equal(afterStress.json.actions.length, 10, `All 10 concurrent actions preserved (got ${afterStress.json.actions.length})`);
  assert.equal(afterStress.json.version, 7, `Version bumped monotonically to 7 (got ${afterStress.json.version})`);
  assert.equal(afterStress.json.privateState.secret, 'hostOnly', 'No secret leak after stress');

  const guestAfterStress = await invoke('GET', `/api/rooms/${code}/sync?token=${guestTok}&sinceVersion=0`);
  assert.equal(guestAfterStress.json.privateState.secret, 'guestOnly', 'Guest still gets only guestOnly secret');

  // 9. Missing Redis credentials on Vercel returns 503
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = '1';
  try {
    const r503 = await invoke('POST', '/api/rooms', { name: 'FailTest' });
    assert.equal(r503.status, 503);
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }

  console.log('Vercel API Tests: 8 passed, 0 failed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
