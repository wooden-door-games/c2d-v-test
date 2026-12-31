// api/relay.js
// Same-origin Vercel HTTPS relay for COAL 2D Co-op (works across MTS/mobile CGNAT without VPN, MQTT, or TURN).
// Uses Upstash Redis REST API (connect free "Upstash Redis" in Vercel -> Storage) with atomic Lua EVAL,
// or falls back to in-memory rooms when running outside Vercel (e.g., local single-process dev server).

const ROOM_TTL_SEC = 300;
const ROOM_CLOSE_GRACE_SEC = 15;
const MAX_ROOM_MESSAGES = 200;

const LUA_SYNC = [
  "local key = KEYS[1]",
  "local seqKey = key .. ':seq'",
  "local cursor = tonumber(ARGV[1]) or 0",
  "local ttl = " + ROOM_TTL_SEC,
  "local seq = tonumber(redis.call('GET', seqKey) or '0')",
  "local added = 0",
  "for i = 2, #ARGV do",
  "  seq = redis.call('INCR', seqKey)",
  "  redis.call('ZADD', key, seq, tostring(seq) .. '\\n' .. ARGV[i])",
  "  added = added + 1",
  "end",
  "if added > 0 then",
  "  redis.call('ZREMRANGEBYRANK', key, 0, -" + (MAX_ROOM_MESSAGES + 1) + ")",
  "end",
  "redis.call('EXPIRE', seqKey, ttl)",
  "redis.call('EXPIRE', key, ttl)",
  "if cursor < 0 then",
  "  return { seq, {} }",
  "end",
  "local raw = redis.call('ZRANGEBYSCORE', key, '(' .. tostring(cursor), '+inf')",
  "return { seq, raw }"
].join('\n');

// Local single-process fallback store (used only when not running on Vercel and Redis env vars are absent)
const memRooms = new Map();

function getRedisCreds() {
  const url = String(process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
  const token = String(process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  return (url && token) ? { url, token } : null;
}

async function redisExec(creds, cmdArray) {
  const res = await fetch(creds.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${creds.token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(cmdArray)
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`Upstash HTTP ${res.status}: ${txt.slice(0, 160)}`);
  }
  const json = await res.json();
  if (json && json.error) {
    throw new Error(`Upstash Redis error: ${json.error}`);
  }
  return json ? json.result : null;
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return resolve(req.body);
    }
    if (typeof req.body === 'string') {
      try { return resolve(JSON.parse(req.body)); } catch (_) { return resolve({}); }
    }
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 512 * 1024) raw = raw.slice(0, 512 * 1024);
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); } catch (_) { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.end(JSON.stringify(obj));
}

function sanitizeRoom(val) {
  return String(val || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

function sanitizePeer(val) {
  return String(val || '').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 48);
}

function memorySync(roomCode, peerId, cursor, encodedOut) {
  const now = Date.now();
  let room = memRooms.get(roomCode);
  if (!room || (now - room.updatedAt) > ROOM_TTL_SEC * 1000) {
    room = { seq: 0, items: [], updatedAt: now };
    memRooms.set(roomCode, room);
  }
  room.updatedAt = now;
  for (let i = 0; i < encodedOut.length; i++) {
    room.seq += 1;
    room.items.push({ seq: room.seq, raw: encodedOut[i] });
  }
  if (room.items.length > MAX_ROOM_MESSAGES) {
    room.items.splice(0, room.items.length - MAX_ROOM_MESSAGES);
  }
  if (cursor < 0) return { seq: room.seq, items: [] };
  const unseen = [];
  for (let i = 0; i < room.items.length; i++) {
    if (room.items[i].seq > cursor) {
      unseen.push(`${room.items[i].seq}\n${room.items[i].raw}`);
    }
  }
  return { seq: room.seq, items: unseen };
}

function memoryClose(roomCode, peerId, encodedBye, isEmpty) {
  if (isEmpty) {
    memRooms.delete(roomCode);
    return;
  }
  const room = memRooms.get(roomCode);
  if (!room) return;
  if (encodedBye) {
    room.seq += 1;
    room.items.push({ seq: room.seq, raw: encodedBye });
    if (room.items.length > MAX_ROOM_MESSAGES) {
      room.items.splice(0, room.items.length - MAX_ROOM_MESSAGES);
    }
  }
  room.updatedAt = Date.now() - (ROOM_TTL_SEC - ROOM_CLOSE_GRACE_SEC) * 1000;
}

function filterMessages(rawList, peerId) {
  const out = [];
  if (!Array.isArray(rawList)) return out;
  for (let i = 0; i < rawList.length; i++) {
    const entry = String(rawList[i] || '');
    const nl = entry.indexOf('\n');
    const jsonPart = nl >= 0 ? entry.slice(nl + 1) : entry;
    try {
      const parsed = JSON.parse(jsonPart);
      if (!parsed || typeof parsed !== 'object') continue;
      if (parsed.f === peerId) continue;
      if (parsed.t && parsed.t !== '*' && parsed.t !== peerId) continue;
      if (parsed.d !== undefined) out.push(parsed.d);
    } catch (_) {}
  }
  return out;
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Cache-Control', 'no-store');
    return res.end();
  }

  const creds = getRedisCreds();
  const onVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

  if (!creds && onVercel) {
    return sendJson(res, 503, {
      ok: false,
      code: 'RELAY_REDIS_NOT_CONFIGURED',
      msg: 'Connect free Upstash Redis in Vercel Dashboard -> Storage -> Create Database -> Upstash Redis -> Connect to Project.'
    });
  }

  if (req.method === 'GET') {
    if (creds) {
      try {
        await redisExec(creds, ['PING']);
        return sendJson(res, 200, { ok: true, mode: 'redis' });
      } catch (err) {
        return sendJson(res, 502, { ok: false, code: 'RELAY_REDIS_ERROR', msg: err?.message || 'Redis unreachable' });
      }
    }
    return sendJson(res, 200, { ok: true, mode: 'memory' });
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED' });
  }

  const body = await readJsonBody(req);
  const action = String(body.action || 'sync');

  if (action === 'probe') {
    if (creds) {
      try {
        await redisExec(creds, ['PING']);
        return sendJson(res, 200, { ok: true, mode: 'redis' });
      } catch (err) {
        return sendJson(res, 502, { ok: false, code: 'RELAY_REDIS_ERROR', msg: err?.message || 'Redis unreachable' });
      }
    }
    return sendJson(res, 200, { ok: true, mode: 'memory' });
  }

  const roomCode = sanitizeRoom(body.room);
  const peerId = sanitizePeer(body.peerId);
  if (roomCode.length < 4 || !peerId) {
    return sendJson(res, 400, { ok: false, code: 'INVALID_PARAMS' });
  }

  if (action === 'close') {
    const isEmpty = Boolean(body.empty);
    const byeData = body.bye;
    const encodedBye = byeData !== undefined
      ? JSON.stringify({ f: peerId, t: '*', d: byeData })
      : '';
    try {
      if (creds) {
        const redisKey = `coal2d:room:${roomCode}`;
        const seqKey = `${redisKey}:seq`;
        if (isEmpty || !encodedBye) {
          await redisExec(creds, ['DEL', redisKey, seqKey]);
        } else {
          const closeLua = [
            "local key = KEYS[1]",
            "local seqKey = key .. ':seq'",
            "local seq = redis.call('INCR', seqKey)",
            "redis.call('ZADD', key, seq, tostring(seq) .. '\\n' .. ARGV[1])",
            "redis.call('EXPIRE', seqKey, " + ROOM_CLOSE_GRACE_SEC + ")",
            "redis.call('EXPIRE', key, " + ROOM_CLOSE_GRACE_SEC + ")",
            "return seq"
          ].join('\n');
          await redisExec(creds, ['EVAL', closeLua, 1, redisKey, encodedBye]);
        }
      } else {
        memoryClose(roomCode, peerId, encodedBye, isEmpty || !encodedBye);
      }
      return sendJson(res, 200, { ok: true, closed: true, deleted: isEmpty || !encodedBye });
    } catch (err) {
      return sendJson(res, 502, { ok: false, code: 'RELAY_CLOSE_FAILED', msg: err?.message || 'Relay close error' });
    }
  }

  const cursor = Number.isFinite(Number(body.cursor)) ? Number(body.cursor) : -1;
  const outArr = Array.isArray(body.out) ? body.out.slice(0, 32) : [];
  const encodedOut = [];
  for (let i = 0; i < outArr.length; i++) {
    const item = outArr[i];
    if (!item || typeof item !== 'object' || item.data === undefined) continue;
    encodedOut.push(JSON.stringify({
      f: peerId,
      t: item.to ? sanitizePeer(item.to) || '*' : '*',
      d: item.data
    }));
  }

  try {
    let newSeq = 0;
    let rawItems = [];
    if (creds) {
      const redisKey = `coal2d:room:${roomCode}`;
      const result = await redisExec(creds, ['EVAL', LUA_SYNC, 1, redisKey, String(cursor), ...encodedOut]);
      newSeq = Number(result?.[0] || 0);
      rawItems = Array.isArray(result?.[1]) ? result[1] : [];
    } else {
      const memRes = memorySync(roomCode, peerId, cursor, encodedOut);
      newSeq = memRes.seq;
      rawItems = memRes.items;
    }

    return sendJson(res, 200, {
      ok: true,
      mode: creds ? 'redis' : 'memory',
      cursor: newSeq,
      messages: filterMessages(rawItems, peerId)
    });
  } catch (err) {
    return sendJson(res, 502, {
      ok: false,
      code: 'RELAY_SYNC_FAILED',
      msg: err?.message || 'Relay sync error'
    });
  }
};
