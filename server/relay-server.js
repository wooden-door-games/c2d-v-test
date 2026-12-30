// Optional self-hosted WebSocket relay server for 100% reliable Co-op in RF / Belarus.
// Run: npm install && node relay-server.js
// Set "customRelayUrl": "wss://your-domain.ru" in config.json next to index.html.
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 8088;
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('OK - COAL 2D Relay Server');
});

const wss = new WebSocketServer({ server });
// rooms: Map<roomCode, Map<peerId, WebSocket>>
const rooms = new Map();

function broadcast(roomCode, obj, excludePeerId = null) {
  const room = rooms.get(roomCode);
  if (!room) return;
  const raw = JSON.stringify(obj);
  for (const [pid, ws] of room.entries()) {
    if (excludePeerId && pid === excludePeerId) continue;
    if (ws.readyState === 1) {
      try { ws.send(raw); } catch (_) {}
    }
  }
}

wss.on('connection', (ws) => {
  let joinedRoom = null;
  let joinedPeerId = null;

  ws.on('message', (buf) => {
    let msg;
    try { msg = JSON.parse(buf.toString()); } catch (_) { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.kind === 'relay:join') {
      const code = String(msg.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      const pid = String(msg.peerId || '').slice(0, 40);
      if (!code || !pid) return;
      if (!rooms.has(code)) rooms.set(code, new Map());
      const room = rooms.get(code);
      if (room.size >= 16) {
        try { ws.send(JSON.stringify({ kind: 'relay:error', code: 'ROOM_FULL' })); } catch (_) {}
        return;
      }
      joinedRoom = code;
      joinedPeerId = pid;
      room.set(pid, ws);
      return;
    }

    if (msg.kind === 'relay:send' && joinedRoom) {
      const room = rooms.get(joinedRoom);
      if (!room) return;
      if (msg.to && msg.to !== '*') {
        const target = room.get(String(msg.to));
        if (target && target.readyState === 1) {
          try { target.send(JSON.stringify({ data: msg.data })); } catch (_) {}
        }
      } else {
        broadcast(joinedRoom, { data: msg.data }, joinedPeerId);
      }
    }
  });

  ws.on('close', () => {
    if (!joinedRoom || !joinedPeerId) return;
    const room = rooms.get(joinedRoom);
    if (!room) return;
    room.delete(joinedPeerId);
    broadcast(joinedRoom, { kind: 'relay:peer_left', peerId: joinedPeerId });
    if (room.size === 0) rooms.delete(joinedRoom);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`COAL 2D WebSocket Relay listening on port ${PORT}`);
});
