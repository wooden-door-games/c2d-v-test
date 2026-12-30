// net-transport.js
// Self-contained multi-transport networking engine (0 external CDNs, 0 API keys).
// Supports:
//   1. Custom WebSocket Relay (server/relay-server.js or any wss:// endpoint)
//   2. MQTT 3.1.1 over WSS with SUBACK + self-echo probe & LWT (Last Will) -> WebRTC P2P signaling & encrypted WSS relay
//   3. WebTorrent WSS Tracker signaling (pure JSON) -> independent WebRTC P2P discovery pool
//   4. PeerJS Cloud WebSocket signaling (pure JSON) -> independent fallback signaling
// Uses WebRTC DataChannels for low-latency P2P when NAT allows, with seamless fallback to
// AES-GCM-encrypted MQTT-WSS relay for strict mobile CGNAT networks (RF / Belarus).

(function () {
  'use strict';

  const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const DEFAULT_APP_ID = 'coal2d-game';
  const DEFAULT_MAX_PLAYERS = 4;

  const DEFAULT_MQTT_BROKERS = [
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://broker.emqx.io:8084/mqtt',
    'wss://test.mosquitto.org:8081',
    'wss://mqtt-dashboard.com:8884/mqtt'
  ];

  const DEFAULT_BT_TRACKERS = [
    'wss://tracker.openwebtorrent.com',
    'wss://tracker.webtorrent.dev',
    'wss://tracker.files.fm:7073/announce'
  ];

  const DEFAULT_PEERJS_HOST = 'wss://0.peerjs.com/peerjs';

  const DEFAULT_ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];

  const ERROR_META = {
    OFFLINE: {
      title: 'Нет интернета',
      msg: 'Похоже, устройство не подключено к сети. Проверьте Wi-Fi или мобильный интернет и повторите попытку.'
    },
    INVALID_CODE: {
      title: 'Неверный код комнаты',
      msg: 'Код комнаты должен состоять из 6 символов (буквы и цифры).'
    },
    ALL_RELAYS_UNREACHABLE: {
      title: 'Серверы связи недоступны',
      msg: 'Ни один из серверов подключения не ответил или не пропустил тестовый пакет. Попробуйте другую сеть или свой релей-сервер в config.json.'
    },
    MQTT_FAILED: {
      title: 'MQTT-брокер недоступен',
      msg: 'Не удалось связаться с публичным MQTT-брокером или он не пропускает сообщения. Пробуем резервный канал.'
    },
    BT_TRACKER_FAILED: {
      title: 'Резервный трекер недоступен',
      msg: 'Резервный WebTorrent-сигналинг не ответил.'
    },
    PEERJS_FAILED: {
      title: 'PeerJS недоступен',
      msg: 'Сигнальный сервер PeerJS не ответил или сбросил соединение.'
    },
    CUSTOM_RELAY_FAILED: {
      title: 'Свой релей-сервер недоступен',
      msg: 'Не удалось подключиться к customRelayUrl из config.json. Проверьте адрес, SSL (wss://) и что сервер запущен.'
    },
    NAT_BLOCKED: {
      title: 'Жёсткий мобильный NAT',
      msg: 'Прямое P2P-соединение (WebRTC) заблокировано сетью. Переключились на защищённый релей (WSS).'
    },
    HANDSHAKE_TIMEOUT: {
      title: 'Таймаут подключения',
      msg: 'Хост не ответил вовремя. Проверьте, что комната ещё открыта и код введён правильно.'
    },
    ROOM_NOT_FOUND: {
      title: 'Комната не найдена',
      msg: 'Комната с таким кодом не найдена на серверах — возможно, хост уже вышел или в коде опечатка.'
    },
    ROOM_FULL: {
      title: 'Комната заполнена',
      msg: 'В этой комнате уже достигнут максимум игроков.'
    },
    VERSION_MISMATCH: {
      title: 'Разные версии игры',
      msg: 'Версия вашей игры не совпадает с версией хоста. Обновите страницу (Ctrl+F5), чтобы загрузить свежий билд.'
    },
    HOST_DISCONNECTED: {
      title: 'Хост отключился',
      msg: 'Создатель комнаты вышел из игры или потерял связь. Сессия завершена.'
    },
    DECRYPT_FAILED: {
      title: 'Ошибка шифрования пакета',
      msg: 'Не удалось расшифровать сообщение от пира (возможен конфликт протоколов HTTP/HTTPS или повреждённый пакет).'
    },
    CONNECTION_DROPPED: {
      title: 'Связь потеряна',
      msg: 'Соединение оборвалось. Пробуем автоматически восстановить канал...'
    },
    PROTOCOL_ERROR: {
      title: 'Ошибка протокола',
      msg: 'Получены некорректные данные от сервера связи.'
    }
  };

  function randomCode(len = 6) {
    let out = '';
    const arr = new Uint8Array(len);
    if (window.crypto?.getRandomValues) window.crypto.getRandomValues(arr);
    else for (let i = 0; i < len; i++) arr[i] = Math.floor(Math.random() * 256);
    for (let i = 0; i < len; i++) out += CODE_ALPHABET[arr[i] % CODE_ALPHABET.length];
    return out;
  }

  function randomId(prefix = 'p') {
    return `${prefix}_${randomCode(8).toLowerCase()}`;
  }

  function normalizeCode(raw) {
    return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  }

  function utf8Encode(str) {
    return new TextEncoder().encode(str);
  }

  function utf8Decode(bytes) {
    return new TextDecoder().decode(bytes);
  }

  function b64Encode(bytes) {
    let bin = '';
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
    return btoa(bin);
  }

  function b64Decode(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function toHex20(str) {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    const out = [];
    for (let i = 0; i < 20; i++) {
      const ch = str.charCodeAt(i % str.length);
      h1 = Math.imul(h1 ^ (ch + i * 31), 16777619) >>> 0;
      h2 = Math.imul(h2 ^ (h1 >>> (i % 13)), 2246822507) >>> 0;
      out.push(String.fromCharCode(33 + ((h1 ^ h2) % 90)));
    }
    return out.join('');
  }

  // AES-GCM room encryption helper (keeps payloads private on public MQTT/BT brokers)
  async function deriveRoomKey(secret) {
    if (!window.crypto?.subtle) return null;
    try {
      const hash = await crypto.subtle.digest('SHA-256', utf8Encode(secret));
      return await crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    } catch (_) {
      return null;
    }
  }

  async function encryptJson(obj, cryptoKey) {
    const raw = JSON.stringify(obj);
    if (!cryptoKey || !window.crypto?.subtle) {
      return JSON.stringify({ p: 1, d: raw });
    }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cryptoKey, utf8Encode(raw));
    return JSON.stringify({
      e: 1,
      iv: b64Encode(iv),
      ct: b64Encode(new Uint8Array(ct))
    });
  }

  async function decryptJson(str, cryptoKey) {
    const env = JSON.parse(str);
    if (env && env.p === 1 && typeof env.d === 'string') {
      return JSON.parse(env.d);
    }
    if (!env || env.e !== 1 || !env.iv || !env.ct) {
      throw new Error('Malformed encrypted envelope');
    }
    if (!cryptoKey || !window.crypto?.subtle) {
      throw new Error('WebCrypto unavailable');
    }
    const iv = b64Decode(env.iv);
    const ct = b64Decode(env.ct);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, cryptoKey, ct);
    return JSON.parse(utf8Decode(pt));
  }

  // Minimal MQTT 3.1.1 over WebSocket binary codec (CONNECT + LWT, SUBSCRIBE + SUBACK check, PUBLISH, PINGREQ, DISCONNECT)
  function mqttStr(s) {
    const b = utf8Encode(String(s));
    const out = new Uint8Array(2 + b.length);
    out[0] = (b.length >> 8) & 0xff;
    out[1] = b.length & 0xff;
    out.set(b, 2);
    return out;
  }

  function mqttVarLen(len) {
    const bytes = [];
    let x = len;
    do {
      let digit = x % 128;
      x = Math.floor(x / 128);
      if (x > 0) digit |= 0x80;
      bytes.push(digit);
    } while (x > 0);
    return new Uint8Array(bytes);
  }

  function mqttConcat(...parts) {
    let total = 0;
    for (const p of parts) total += p.length;
    const out = new Uint8Array(total);
    let off = 0;
    for (const p of parts) {
      out.set(p, off);
      off += p.length;
    }
    return out;
  }

  function mqttPacket(headerByte, body) {
    return mqttConcat(new Uint8Array([headerByte]), mqttVarLen(body.length), body);
  }

  class MiniMqttClient {
    constructor(url, clientId, opts = {}) {
      this.url = url;
      this.clientId = String(clientId).replace(/[^A-Za-z0-9]/g, '').slice(0, 22) || `c2d${randomCode(10)}`;
      this.willTopic = opts.willTopic || '';
      this.willMessage = opts.willMessage || '';
      this.keepAliveSec = Math.max(8, Math.min(60, Number(opts.keepAliveSec) || 12));
      this.ws = null;
      this.connected = false;
      this._closed = false;
      this._buf = new Uint8Array(0);
      this._pingTimer = null;
      this._pktId = 1;
      this._subWaiters = new Map();
      this.onMessage = null;
      this.onClose = null;
    }

    connect(timeoutMs = 4500) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const done = (ok, err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (ok) resolve(this);
          else {
            this.close();
            reject(err || new Error('MQTT connect failed'));
          }
        };
        const timer = setTimeout(() => done(false, new Error(`Timeout (${timeoutMs}ms)`)), timeoutMs);
        try {
          this.ws = new WebSocket(this.url, 'mqtt');
        } catch (e) {
          return done(false, e);
        }
        this.ws.binaryType = 'arraybuffer';
        this.ws.onopen = () => {
          const proto = mqttStr('MQTT');
          const hasWill = !!(this.willTopic && this.willMessage);
          const flags = 0x02 | (hasWill ? 0x04 : 0x00); // clean session + optional LWT (QoS 0, retain 0)
          const kaHi = (this.keepAliveSec >> 8) & 0xff;
          const kaLo = this.keepAliveSec & 0xff;
          const rest = new Uint8Array([4, flags, kaHi, kaLo]);
          const parts = [proto, rest, mqttStr(this.clientId)];
          if (hasWill) {
            parts.push(mqttStr(this.willTopic), mqttStr(this.willMessage));
          }
          this.ws.send(mqttPacket(0x10, mqttConcat(...parts)));
        };
        this.ws.onmessage = (ev) => {
          if (!(ev.data instanceof ArrayBuffer)) return;
          this._buf = mqttConcat(this._buf, new Uint8Array(ev.data));
          this._drain(done);
        };
        this.ws.onerror = () => done(false, new Error('WebSocket error'));
        this.ws.onclose = (ev) => {
          const wasConnected = this.connected;
          this.connected = false;
          this._clearPing();
          for (const [, waiter] of this._subWaiters.entries()) {
            waiter.reject(new Error('Socket closed before SUBACK'));
          }
          this._subWaiters.clear();
          if (!settled) done(false, new Error(`Closed (${ev.code || 0})`));
          if (wasConnected && !this._closed && typeof this.onClose === 'function') {
            this.onClose(ev);
          }
        };
      });
    }

    _drain(onConnack) {
      while (this._buf.length >= 2) {
        const fixedHeader = this._buf[0];
        const type = (fixedHeader >> 4) & 0x0f;
        let mult = 1;
        let remLen = 0;
        let idx = 1;
        let digit = 0;
        do {
          if (idx >= this._buf.length) return;
          digit = this._buf[idx++];
          remLen += (digit & 0x7f) * mult;
          mult *= 128;
          if (mult > 128 * 128 * 128 * 128) {
            this._buf = new Uint8Array(0);
            return;
          }
        } while ((digit & 0x80) !== 0);

        if (this._buf.length < idx + remLen) return;
        const body = this._buf.slice(idx, idx + remLen);
        this._buf = this._buf.slice(idx + remLen);

        if (type === 2) { // CONNACK
          if (body.length >= 2 && body[1] === 0) {
            this.connected = true;
            const pingMs = Math.max(4000, Math.floor(this.keepAliveSec * 580));
            this._pingTimer = setInterval(() => {
              if (this.connected && this.ws?.readyState === WebSocket.OPEN) {
                try { this.ws.send(new Uint8Array([0xc0, 0x00])); } catch (_) {}
              }
            }, pingMs);
            if (onConnack) onConnack(true);
          } else if (onConnack) {
            onConnack(false, new Error(`CONNACK rejected (${body[1]})`));
          }
        } else if (type === 3) { // PUBLISH (QoS 0/1/2)
          if (body.length < 2) continue;
          const qos = (fixedHeader >> 1) & 0x03;
          const tLen = (body[0] << 8) | body[1];
          const extra = qos > 0 ? 2 : 0;
          if (body.length < 2 + tLen + extra) continue;
          const topic = utf8Decode(body.slice(2, 2 + tLen));
          const payloadStr = utf8Decode(body.slice(2 + tLen + extra));
          if (typeof this.onMessage === 'function') {
            this.onMessage(topic, payloadStr);
          }
        } else if (type === 9) { // SUBACK
          if (body.length >= 3) {
            const pktId = (body[0] << 8) | body[1];
            const rc = body[2];
            const waiter = this._subWaiters.get(pktId);
            if (waiter) {
              this._subWaiters.delete(pktId);
              if (rc === 0x80) waiter.reject(new Error('SUBACK rejected (0x80)'));
              else waiter.resolve(rc);
            }
          }
        }
      }
    }

    subscribe(topic, timeoutMs = 3000) {
      if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('Not connected'));
      }
      const id = (this._pktId++ & 0xffff) || 1;
      const body = mqttConcat(new Uint8Array([(id >> 8) & 0xff, id & 0xff]), mqttStr(topic), new Uint8Array([0x00]));
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this._subWaiters.delete(id);
          reject(new Error('SUBACK timeout'));
        }, timeoutMs);
        this._subWaiters.set(id, {
          resolve: (rc) => { clearTimeout(timer); resolve(rc); },
          reject: (err) => { clearTimeout(timer); reject(err); }
        });
        try {
          this.ws.send(mqttPacket(0x82, body));
        } catch (e) {
          clearTimeout(timer);
          this._subWaiters.delete(id);
          reject(e);
        }
      });
    }

    publish(topic, str) {
      if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
      const body = mqttConcat(mqttStr(topic), utf8Encode(String(str)));
      try {
        this.ws.send(mqttPacket(0x30, body)); // QoS 0
        return true;
      } catch (_) {
        return false;
      }
    }

    _clearPing() {
      if (this._pingTimer) {
        clearInterval(this._pingTimer);
        this._pingTimer = null;
      }
    }

    close() {
      this._closed = true;
      this.connected = false;
      this._clearPing();
      for (const [, waiter] of this._subWaiters.entries()) {
        waiter.reject(new Error('Client closed'));
      }
      this._subWaiters.clear();
      if (this.ws) {
        try {
          if (this.ws.readyState === WebSocket.OPEN) this.ws.send(new Uint8Array([0xe0, 0x00]));
          this.ws.close();
        } catch (_) {}
        this.ws = null;
      }
    }
  }

  class NetworkCoopTransport {
    constructor(opts = {}) {
      this.appId = String(opts.appId || DEFAULT_APP_ID);
      this.gameVersion = String(opts.gameVersion || '1.0.0');
      this.maxPlayers = Math.max(2, Math.min(12, Number(opts.maxPlayers) || DEFAULT_MAX_PLAYERS));
      this.customRelayUrl = String(opts.customRelayUrl || '').trim();
      this.mqttBrokers = Array.isArray(opts.mqttBrokers) && opts.mqttBrokers.length ? opts.mqttBrokers : DEFAULT_MQTT_BROKERS;
      this.btTrackers = Array.isArray(opts.btTrackers) && opts.btTrackers.length ? opts.btTrackers : DEFAULT_BT_TRACKERS;
      this.peerJsUrl = String(opts.peerJsUrl || DEFAULT_PEERJS_HOST).trim();
      this.iceServers = Array.isArray(opts.iceServers) && opts.iceServers.length ? opts.iceServers : DEFAULT_ICE_SERVERS;
      this.enabledTransports = {
        customWs: opts.enableCustomWs !== false,
        mqtt: opts.enableMqtt !== false,
        webrtc: opts.enableWebrtc !== false,
        btTrackers: opts.enableBtTrackers !== false,
        peerJs: opts.enablePeerJs !== false
      };

      this.isHostFlag = false;
      this.localPlayerId = 'host';
      this.roomCode = '';
      this.activeChannel = 'none'; // 'custom_ws' | 'webrtc_p2p' | 'mqtt_relay'
      this.activeEndpoint = '';
      this.connected = false;
      this.rttMs = null;

      this._listeners = new Set();
      this._statusListeners = new Set();
      this._errorListeners = new Set();
      this._diagnostics = [];
      this._cryptoKey = null;

      // Underlying sockets & peer links
      this._wsRelay = null;
      this._mqtt = null;
      this._btWs = null;
      this._peerJsWs = null;
      this._pcs = new Map(); // remoteId -> { pc, dc, ready }
      this._hostPeers = new Set(); // tracked by host
      this._seenNonces = new Set();
      this._pingTimer = null;
      this._heartbeatTimer = null;
      this._reconnectTimer = null;
      this._manualClose = false;
      this._pendingHostAuth = null;
      this._hostReplyReceived = false;
      this._onPeerJoin = null;
      this._onPeerLeave = null;
      this._localName = 'Player';
      this._localSkin = null;
      this._localColor = '#38bdf8';
      this._localDevice = 'pc';
      this._probeResolver = null;
      this._unloadBound = false;
      this._onPageHide = () => {
        if (this.connected) this.disconnect();
      };
    }

    isHost() { return this.isHostFlag; }
    getLocalPlayerId() { return this.localPlayerId; }
    getRoomCode() { return this.roomCode; }
    getDiagnostics() { return this._diagnostics.slice(-40); }

    _logDiag(level, code, detail = '', endpoint = '') {
      const meta = ERROR_META[code] || { title: code, msg: detail };
      const entry = {
        ts: Date.now(),
        time: new Date().toLocaleTimeString(),
        level, // 'info' | 'ok' | 'warn' | 'error'
        code,
        title: meta.title,
        message: meta.msg,
        detail: String(detail || ''),
        endpoint: String(endpoint || '')
      };
      this._diagnostics.push(entry);
      if (this._diagnostics.length > 60) this._diagnostics.shift();
      if (level === 'error' || level === 'warn') {
        console.warn(`[NetCoop:${code}]`, detail, endpoint);
        this._errorListeners.forEach(fn => { try { fn(entry); } catch (_) {} });
      } else {
        console.info(`[NetCoop:${code}]`, detail, endpoint);
      }
      return entry;
    }

    _emitStatus(status, text = '') {
      const info = {
        status, // 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error'
        text,
        channel: this.activeChannel,
        endpoint: this.activeEndpoint,
        roomCode: this.roomCode,
        isHost: this.isHostFlag,
        rttMs: this.rttMs
      };
      this._statusListeners.forEach(fn => { try { fn(info); } catch (_) {} });
    }

    onMessage(fn) {
      if (typeof fn === 'function') this._listeners.add(fn);
      return () => this._listeners.delete(fn);
    }

    onStatus(fn) {
      if (typeof fn === 'function') this._statusListeners.add(fn);
      return () => this._statusListeners.delete(fn);
    }

    onError(fn) {
      if (typeof fn === 'function') this._errorListeners.add(fn);
      return () => this._errorListeners.delete(fn);
    }

    onPeerEvents({ onJoin, onLeave }) {
      this._onPeerJoin = onJoin || null;
      this._onPeerLeave = onLeave || null;
    }

    _dispatchLocal(event, payload) {
      for (const fn of this._listeners) {
        try { fn(event, payload); } catch (e) { console.warn('[NetTransport]', e); }
      }
    }

    _isDuplicate(nonce) {
      if (!nonce) return false;
      if (this._seenNonces.has(nonce)) return true;
      this._seenNonces.add(nonce);
      if (this._seenNonces.size > 400) {
        const first = this._seenNonces.values().next().value;
        this._seenNonces.delete(first);
      }
      return false;
    }

    _topicBase() {
      return `${this.appId}/r/${this.roomCode}`;
    }

    _bindUnload() {
      if (this._unloadBound || typeof window === 'undefined') return;
      this._unloadBound = true;
      window.addEventListener('pagehide', this._onPageHide);
      window.addEventListener('beforeunload', this._onPageHide);
    }

    _unbindUnload() {
      if (!this._unloadBound || typeof window === 'undefined') return;
      this._unloadBound = false;
      window.removeEventListener('pagehide', this._onPageHide);
      window.removeEventListener('beforeunload', this._onPageHide);
    }

    async hostRoom(profile = {}) {
      this.disconnect();
      this._manualClose = false;
      this._diagnostics = [];
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const err = this._logDiag('error', 'OFFLINE', 'navigator.onLine === false');
        this._emitStatus('error', err.message);
        throw err;
      }

      this.isHostFlag = true;
      this.localPlayerId = 'host';
      this.roomCode = normalizeCode(profile.roomCode) || randomCode(6);
      this._localName = String(profile.name || 'Host').slice(0, 24);
      this._localSkin = profile.skinId || null;
      this._localColor = profile.color || '#38bdf8';
      this._localDevice = profile.device || 'pc';
      this._cryptoKey = await deriveRoomKey(`${this.appId}:${this.roomCode}:v1`);

      this._emitStatus('connecting', 'Проверяем доступность серверов связи...');
      const ok = await this._connectBestSignaling(true, 0);
      if (!ok) {
        const err = this._logDiag('error', 'ALL_RELAYS_UNREACHABLE', 'All configured endpoints failed');
        this._emitStatus('error', err.message);
        throw err;
      }
      this.connected = true;
      this._bindUnload();
      this._startKeepalive();
      this._emitStatus('connected', `Комната ${this.roomCode} открыта (${this.activeEndpoint || this.activeChannel})`);
      return {
        roomCode: this.roomCode,
        playerId: this.localPlayerId,
        channel: this.activeChannel,
        endpoint: this.activeEndpoint
      };
    }

    async joinRoom(codeRaw, profile = {}) {
      const code = normalizeCode(codeRaw);
      if (code.length < 4 || code.length > 12) {
        const err = this._logDiag('error', 'INVALID_CODE', `Got "${codeRaw}"`);
        this._emitStatus('error', err.message);
        throw err;
      }

      this.disconnect();
      this._manualClose = false;
      this._diagnostics = [];
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const err = this._logDiag('error', 'OFFLINE', 'navigator.onLine === false');
        this._emitStatus('error', err.message);
        throw err;
      }

      this.isHostFlag = false;
      this.localPlayerId = randomId('p');
      this.roomCode = code;
      this._localName = String(profile.name || 'Player').slice(0, 24);
      this._localSkin = profile.skinId || null;
      this._localColor = profile.color || '#fbbf24';
      this._localDevice = profile.device || 'pc';
      this._cryptoKey = await deriveRoomKey(`${this.appId}:${this.roomCode}:v1`);
      this._hostReplyReceived = false;

      // Try custom relay / WebTorrent / PeerJS / each working MQTT broker sequentially so Host & Client
      // always match even if one ISP routes to HiveMQ and the other to EMQX or Mosquitto.
      const totalBrokers = (this.enabledTransports.mqtt && Array.isArray(this.mqttBrokers)) ? this.mqttBrokers.length : 0;
      let anyEndpointConnected = false;
      let lastRejectErr = null;

      // Helper to perform a short handshake attempt on the currently connected signaling channel
      const attemptJoinHandshake = (waitMs) => new Promise((resolve, reject) => {
        let done = false;
        const finish = (isOk, errObj, fatal = false) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          clearInterval(retry);
          this._pendingHostAuth = null;
          if (isOk) resolve(true);
          else reject({ err: errObj, fatal });
        };
        this._pendingHostAuth = {
          accept: () => finish(true),
          reject: (codeId, detail) => finish(false, this._logDiag('error', codeId, detail, this.activeEndpoint), true)
        };
        const sendJoin = () => {
          this._sendRaw({
            kind: 'net:join_req',
            from: this.localPlayerId,
            to: 'host',
            version: this.gameVersion,
            profile: {
              id: this.localPlayerId,
              name: this._localName,
              skinId: this._localSkin,
              color: this._localColor,
              device: this._localDevice
            }
          });
        };
        sendJoin();
        const retry = setInterval(() => {
          if (!this._hostReplyReceived) sendJoin();
        }, 950);
        const timer = setTimeout(() => {
          if (!this._hostReplyReceived) {
            finish(false, this._logDiag('warn', 'ROOM_NOT_FOUND', `No welcome from host in ${Math.round(waitMs / 1000)}s`, this.activeEndpoint), false);
          }
        }, waitMs);
      });

      // Phase A: Try Custom WS Relay first if configured
      if (this.enabledTransports.customWs && this.customRelayUrl) {
        this._emitStatus('connecting', `Подключение к ${this.customRelayUrl}...`);
        try {
          await this._openCustomRelay(this.customRelayUrl);
          this.activeChannel = 'custom_ws';
          this.activeEndpoint = this.customRelayUrl;
          anyEndpointConnected = true;
          this._logDiag('ok', 'CUSTOM_RELAY_OK', 'Connected to custom WebSocket relay', this.customRelayUrl);
          await attemptJoinHandshake(5500);
          this.connected = true;
          this._bindUnload();
          this._startKeepalive();
          this._emitStatus('connected', `Подключено к ${this.roomCode} (${this.activeChannel})`);
          return { roomCode: this.roomCode, playerId: this.localPlayerId, channel: this.activeChannel, endpoint: this.activeEndpoint };
        } catch (e) {
          if (e && e.fatal) { this.disconnect(); throw e.err; }
          if (e && e.err) lastRejectErr = e.err;
          else this._logDiag('warn', 'CUSTOM_RELAY_FAILED', e?.message || String(e), this.customRelayUrl);
          this._closeSocketsOnly();
        }
      }

      // Phase B: Probe each MQTT broker in turn (3.4s handshake per working broker)
      if (totalBrokers > 0) {
        for (let i = 0; i < totalBrokers; i++) {
          const url = this.mqttBrokers[i];
          this._emitStatus('connecting', `Поиск комнаты ${this.roomCode} (${i + 1}/${totalBrokers})...`);
          const connectedMqtt = await this._connectSingleMqttBroker(url, false);
          if (!connectedMqtt) continue;
          anyEndpointConnected = true;
          try {
            await attemptJoinHandshake(3400);
            this.connected = true;
            this._bindUnload();
            this._startKeepalive();
            this._emitStatus('connected', `Подключено к ${this.roomCode} (${this.activeEndpoint})`);
            return { roomCode: this.roomCode, playerId: this.localPlayerId, channel: this.activeChannel, endpoint: this.activeEndpoint };
          } catch (e) {
            if (e && e.fatal) { this.disconnect(); throw e.err; }
            if (e && e.err) lastRejectErr = e.err;
            this._closeSocketsOnly();
          }
        }
      }

      // Phase C: Fallback to WebTorrent WSS / PeerJS P2P signaling
      const fallbackOk = await this._connectFallbackSignaling(false);
      if (fallbackOk) {
        anyEndpointConnected = true;
        try {
          await attemptJoinHandshake(6000);
          this.connected = true;
          this._bindUnload();
          this._startKeepalive();
          this._emitStatus('connected', `Подключено к ${this.roomCode} (${this.activeChannel})`);
          return { roomCode: this.roomCode, playerId: this.localPlayerId, channel: this.activeChannel, endpoint: this.activeEndpoint };
        } catch (e) {
          if (e && e.fatal) { this.disconnect(); throw e.err; }
          if (e && e.err) lastRejectErr = e.err;
        }
      }

      this.disconnect();
      if (!anyEndpointConnected) {
        const err = this._logDiag('error', 'ALL_RELAYS_UNREACHABLE', 'All configured endpoints failed');
        this._emitStatus('error', err.message);
        throw err;
      }
      const finalErr = lastRejectErr
        ? this._logDiag('error', 'ROOM_NOT_FOUND', `Checked all available relays for room ${this.roomCode}`, lastRejectErr.endpoint)
        : this._logDiag('error', 'ROOM_NOT_FOUND', `Room ${this.roomCode} not found on any broker`);
      this._emitStatus('error', finalErr.message);
      throw finalErr;
    }

    async _connectSingleMqttBroker(url, asHost) {
      let client = null;
      try {
        const lwtMsg = await encryptJson({
          kind: 'net:bye',
          from: this.localPlayerId,
          nonce: `lwt_${this.localPlayerId}_${randomCode(6)}`
        }, this._cryptoKey);

        client = new MiniMqttClient(url, `c2d${randomCode(12)}`, {
          willTopic: `${this._topicBase()}/msg`,
          willMessage: lwtMsg,
          keepAliveSec: 12
        });

        await client.connect(4500);
        client.onMessage = (topic, payload) => {
          if (topic === `${this._topicBase()}/probe`) {
            if (this._probeResolver && payload === this._probeToken) {
              const fn = this._probeResolver;
              this._probeResolver = null;
              fn(true);
            }
            return;
          }
          this._handleMqttMessage(topic, payload);
        };

        await client.subscribe(`${this._topicBase()}/#`, 3000);

        // Self-echo verification: confirms the broker actually routes PUBLISH back to subscribers
        this._probeToken = `${this.localPlayerId}_${randomCode(6)}`;
        const echoOk = await new Promise((resolve) => {
          let done = false;
          const finish = (ok) => {
            if (done) return;
            done = true;
            clearTimeout(t);
            if (this._probeResolver) this._probeResolver = null;
            resolve(ok);
          };
          const t = setTimeout(() => finish(false), 2400);
          this._probeResolver = () => finish(true);
          const sent = client.publish(`${this._topicBase()}/probe`, this._probeToken);
          if (!sent) finish(false);
        });

        if (!echoOk) {
          throw new Error('Broker accepted CONNECT+SUBACK but dropped self-echo PUBLISH');
        }

        client.onClose = () => {
          if (!this._manualClose && this.connected) {
            this._logDiag('warn', 'CONNECTION_DROPPED', 'MQTT broker closed connection', url);
            this._emitStatus('reconnecting', ERROR_META.CONNECTION_DROPPED.msg);
            this._scheduleReconnect();
          }
        };

        this._mqtt = client;
        this.activeChannel = 'mqtt_relay';
        this.activeEndpoint = url;
        this._logDiag('ok', 'MQTT_OK', 'Verified MQTT-over-WSS broker (SUBACK + echo OK)', url);

        if (this.enabledTransports.webrtc && !asHost) {
          this._startWebRtcOfferTo('host').catch(() => {});
        }
        return true;
      } catch (e) {
        try { client?.close(); } catch (_) {}
        this._logDiag('warn', 'MQTT_FAILED', e?.message || String(e), url);
        return false;
      }
    }

    async _connectBestSignaling(asHost, startBrokerIdx = 0) {
      if (this.enabledTransports.customWs && this.customRelayUrl) {
        try {
          await this._openCustomRelay(this.customRelayUrl);
          this.activeChannel = 'custom_ws';
          this.activeEndpoint = this.customRelayUrl;
          this._logDiag('ok', 'CUSTOM_RELAY_OK', 'Connected to custom WebSocket relay', this.customRelayUrl);
          return true;
        } catch (e) {
          this._logDiag('warn', 'CUSTOM_RELAY_FAILED', e?.message || String(e), this.customRelayUrl);
        }
      }

      if (this.enabledTransports.mqtt) {
        for (let i = startBrokerIdx; i < this.mqttBrokers.length; i++) {
          const url = this.mqttBrokers[i];
          if (await this._connectSingleMqttBroker(url, asHost)) return true;
        }
      }

      return await this._connectFallbackSignaling(asHost);
    }

    async _connectFallbackSignaling(asHost) {
      if (this.enabledTransports.btTrackers && this.enabledTransports.webrtc) {
        for (const url of this.btTrackers) {
          try {
            await this._openWebTorrentTracker(url, asHost);
            this.activeChannel = 'webrtc_p2p';
            this.activeEndpoint = url;
            this._logDiag('ok', 'BT_TRACKER_OK', 'Connected to WebTorrent WSS tracker', url);
            return true;
          } catch (e) {
            this._logDiag('warn', 'BT_TRACKER_FAILED', e?.message || String(e), url);
          }
        }
      }

      if (this.enabledTransports.peerJs && this.enabledTransports.webrtc) {
        try {
          await this._openPeerJsSignaling(asHost);
          this.activeChannel = 'webrtc_p2p';
          this.activeEndpoint = this.peerJsUrl;
          this._logDiag('ok', 'PEERJS_OK', 'Connected to PeerJS signaling', this.peerJsUrl);
          return true;
        } catch (e) {
          this._logDiag('warn', 'PEERJS_FAILED', e?.message || String(e), this.peerJsUrl);
        }
      }

      return false;
    }

    _openCustomRelay(url) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) { settled = true; try { ws.close(); } catch (_) {} reject(new Error('Timeout (5500ms)')); }
        }, 5500);
        let ws;
        try { ws = new WebSocket(url); } catch (e) { clearTimeout(timer); return reject(e); }
        ws.onopen = () => {
          settled = true;
          clearTimeout(timer);
          this._wsRelay = ws;
          ws.send(JSON.stringify({
            kind: 'relay:join',
            room: this.roomCode,
            appId: this.appId,
            peerId: this.localPlayerId,
            isHost: this.isHostFlag
          }));
          resolve(ws);
        };
        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg?.kind === 'relay:peer_left' && msg.peerId) {
              this._handlePeerGone(msg.peerId);
              return;
            }
            if (msg?.data) this._handleWirePacket(msg.data);
          } catch (_) {}
        };
        ws.onerror = () => {
          if (!settled) { settled = true; clearTimeout(timer); reject(new Error('WebSocket error')); }
        };
        ws.onclose = () => {
          if (!settled) { settled = true; clearTimeout(timer); reject(new Error('Socket closed')); }
          else if (!this._manualClose && this.connected && this.activeChannel === 'custom_ws') {
            this._logDiag('warn', 'CONNECTION_DROPPED', 'Custom relay disconnected', url);
            this._emitStatus('reconnecting', ERROR_META.CONNECTION_DROPPED.msg);
            this._scheduleReconnect();
          }
        };
      });
    }

    _openWebTorrentTracker(url, asHost) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) { settled = true; try { ws.close(); } catch (_) {} reject(new Error('Timeout (5000ms)')); }
        }, 5000);
        let ws;
        try { ws = new WebSocket(url); } catch (e) { clearTimeout(timer); return reject(e); }
        const infoHash = toHex20(`${this.appId}:${this.roomCode}`);
        const peerId = toHex20(this.localPlayerId);
        ws.onopen = async () => {
          try {
            this._btWs = ws;
            const payload = {
              action: 'announce',
              info_hash: infoHash,
              peer_id: peerId,
              numwant: asHost ? this.maxPlayers : 4,
              uploaded: 0,
              downloaded: 0,
              left: asHost ? 0 : 1
            };
            if (!asHost && typeof RTCPeerConnection !== 'undefined') {
              const offerId = randomCode(10);
              const pcObj = this._createPeerConnection('host', true);
              this._pcs.set(offerId, pcObj);
              const offer = await pcObj.pc.createOffer();
              await pcObj.pc.setLocalDescription(offer);
              await new Promise(r => {
                if (pcObj.pc.iceGatheringState === 'complete') return r();
                const done = () => { pcObj.pc.removeEventListener('icegatheringstatechange', onCh); r(); };
                const onCh = () => { if (pcObj.pc.iceGatheringState === 'complete') done(); };
                pcObj.pc.addEventListener('icegatheringstatechange', onCh);
                setTimeout(done, 1100);
              });
              payload.offers = [{ offer_id: offerId, offer: { type: 'offer', sdp: pcObj.pc.localDescription.sdp } }];
            }
            ws.send(JSON.stringify(payload));
            settled = true;
            clearTimeout(timer);
            resolve(ws);
          } catch (err) {
            if (!settled) { settled = true; clearTimeout(timer); reject(err); }
          }
        };
        ws.onmessage = async (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.offer && msg.offer_id && msg.peer_id && msg.peer_id !== peerId) {
              const remoteId = `wt_${b64Encode(utf8Encode(msg.peer_id)).replace(/[^a-zA-Z0-9]/g, '').slice(0, 8)}`;
              const pcObj = this._createPeerConnection(remoteId, false);
              await pcObj.pc.setRemoteDescription(msg.offer);
              const ans = await pcObj.pc.createAnswer();
              await pcObj.pc.setLocalDescription(ans);
              ws.send(JSON.stringify({
                action: 'announce',
                info_hash: infoHash,
                peer_id: peerId,
                to_peer_id: msg.peer_id,
                offer_id: msg.offer_id,
                answer: { type: 'answer', sdp: pcObj.pc.localDescription.sdp }
              }));
            } else if (msg.answer && msg.offer_id && this._pcs.has(msg.offer_id)) {
              const pcObj = this._pcs.get(msg.offer_id);
              await pcObj.pc.setRemoteDescription(msg.answer);
            }
          } catch (_) {}
        };
        ws.onerror = () => {
          if (!settled) { settled = true; clearTimeout(timer); reject(new Error('WebSocket error')); }
        };
        ws.onclose = () => {
          if (!settled) { settled = true; clearTimeout(timer); reject(new Error('Closed')); }
        };
      });
    }

    _openPeerJsSignaling(asHost) {
      return new Promise((resolve, reject) => {
        let settled = false;
        const prefix = `${this.appId.replace(/[^a-zA-Z0-9]/g, '')}__${this.roomCode}__`;
        const myPeerId = `${prefix}${this.isHostFlag ? 'host' : this.localPlayerId}`;
        const hostPeerId = `${prefix}host`;
        const url = `${this.peerJsUrl}?key=peerjs&id=${encodeURIComponent(myPeerId)}&token=${randomCode(6)}&version=1.5.4`;
        const timer = setTimeout(() => {
          if (!settled) { settled = true; try { ws.close(); } catch (_) {} reject(new Error('Timeout (5000ms)')); }
        }, 5000);
        let ws;
        try { ws = new WebSocket(url); } catch (e) { clearTimeout(timer); return reject(e); }
        ws.onopen = () => {
          this._peerJsWs = ws;
        };
        ws.onmessage = async (ev) => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg.type === 'OPEN' && !settled) {
              settled = true;
              clearTimeout(timer);
              if (!asHost && typeof RTCPeerConnection !== 'undefined') {
                try {
                  const pcObj = this._createPeerConnection('host', true);
                  pcObj.pc.onicecandidate = (iceEv) => {
                    if (iceEv.candidate && this._peerJsWs?.readyState === WebSocket.OPEN) {
                      this._peerJsWs.send(JSON.stringify({
                        type: 'CANDIDATE',
                        dst: hostPeerId,
                        payload: { candidate: iceEv.candidate, type: 'data', connectionId: 'dc_game' }
                      }));
                    }
                  };
                  const offer = await pcObj.pc.createOffer();
                  await pcObj.pc.setLocalDescription(offer);
                  ws.send(JSON.stringify({
                    type: 'OFFER',
                    dst: hostPeerId,
                    payload: { sdp: pcObj.pc.localDescription, type: 'data', connectionId: 'dc_game' }
                  }));
                } catch (_) {}
              }
              resolve(ws);
            } else if (msg.type === 'OFFER' || msg.type === 'ANSWER' || msg.type === 'CANDIDATE') {
              this._handleSignalFromPeerJs(msg, prefix);
            } else if (msg.type === 'ERROR' && !settled) {
              settled = true;
              clearTimeout(timer);
              reject(new Error(msg.payload?.msg || 'PeerJS error'));
            }
          } catch (_) {}
        };
        ws.onerror = () => {
          if (!settled) { settled = true; clearTimeout(timer); reject(new Error('WebSocket error')); }
        };
        ws.onclose = () => {
          if (!settled) { settled = true; clearTimeout(timer); reject(new Error('Closed')); }
        };
      });
    }

    async _handleSignalFromPeerJs(msg, prefix = '') {
      const rawSrc = String(msg.src || '');
      const from = prefix && rawSrc.startsWith(prefix) ? rawSrc.slice(prefix.length) : (rawSrc.split('__').pop() || rawSrc);
      if (!from || from === this.localPlayerId) return;
      try {
        if (msg.type === 'OFFER' && msg.payload?.sdp) {
          const pcObj = this._createPeerConnection(from, false);
          pcObj.pc.onicecandidate = (iceEv) => {
            if (iceEv.candidate && this._peerJsWs?.readyState === WebSocket.OPEN) {
              this._peerJsWs.send(JSON.stringify({
                type: 'CANDIDATE',
                dst: msg.src,
                payload: { candidate: iceEv.candidate, type: 'data', connectionId: 'dc_game' }
              }));
            }
          };
          await pcObj.pc.setRemoteDescription(msg.payload.sdp);
          const ans = await pcObj.pc.createAnswer();
          await pcObj.pc.setLocalDescription(ans);
          this._peerJsWs?.send(JSON.stringify({
            type: 'ANSWER',
            dst: msg.src,
            payload: { sdp: pcObj.pc.localDescription, type: 'data', connectionId: 'dc_game' }
          }));
        } else if (msg.type === 'ANSWER' && msg.payload?.sdp) {
          const pcObj = this._pcs.get(from);
          if (pcObj) await pcObj.pc.setRemoteDescription(msg.payload.sdp);
        } else if (msg.type === 'CANDIDATE' && msg.payload?.candidate) {
          const pcObj = this._pcs.get(from);
          if (pcObj) await pcObj.pc.addIceCandidate(msg.payload.candidate);
        }
      } catch (_) {}
    }

    _createPeerConnection(remoteId, isInitiator) {
      const existing = this._pcs.get(remoteId);
      if (existing) {
        try { existing.pc.close(); } catch (_) {}
      }
      const pc = new RTCPeerConnection({ iceServers: this.iceServers });
      const entry = { pc, dc: null, ready: false };
      this._pcs.set(remoteId, entry);

      const bindDc = (dc) => {
        entry.dc = dc;
        dc.onopen = () => {
          entry.ready = true;
          this.activeChannel = 'webrtc_p2p';
          this._logDiag('ok', 'WEBRTC_P2P_OK', `Direct P2P DataChannel open with ${remoteId}`, this.activeEndpoint);
          this._emitStatus('connected', `Прямое P2P соединение (${this.roomCode})`);
        };
        dc.onmessage = (ev) => {
          try {
            const wire = JSON.parse(ev.data);
            this._handleWirePacket(wire);
          } catch (_) {}
        };
        dc.onclose = () => {
          entry.ready = false;
          if (!this._manualClose && this.activeChannel === 'webrtc_p2p' && this._mqtt?.connected) {
            this.activeChannel = 'mqtt_relay';
            this._logDiag('warn', 'NAT_BLOCKED', `P2P channel closed (${remoteId}), using WSS relay`, this.activeEndpoint);
          }
        };
      };

      if (isInitiator) {
        bindDc(pc.createDataChannel('game', { ordered: true }));
      } else {
        pc.ondatachannel = (ev) => bindDc(ev.channel);
      }

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        if (this._mqtt?.connected) {
          this._sendRaw({
            kind: 'net:rtc_ice',
            from: this.localPlayerId,
            to: remoteId,
            candidate: ev.candidate
          });
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed') {
          entry.ready = false;
          this._logDiag('warn', 'NAT_BLOCKED', `ICE failed with ${remoteId}, staying on WSS relay`, this.activeEndpoint);
        }
      };

      return entry;
    }

    async _startWebRtcOfferTo(remoteId) {
      if (typeof RTCPeerConnection === 'undefined') return;
      const entry = this._createPeerConnection(remoteId, true);
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      this._sendRaw({
        kind: 'net:rtc_offer',
        from: this.localPlayerId,
        to: remoteId,
        sdp: entry.pc.localDescription
      });
    }

    async _handleMqttMessage(topic, payloadStr) {
      try {
        const msg = await decryptJson(payloadStr, this._cryptoKey);
        this._handleWirePacket(msg);
      } catch (e) {
        if (topic.endsWith('/msg')) {
          this._logDiag('warn', 'DECRYPT_FAILED', e?.message || 'Decrypt error', this.activeEndpoint);
        }
      }
    }

    async _handleWirePacket(msg) {
      if (!msg || typeof msg !== 'object') return;
      if (msg.from === this.localPlayerId) return;
      if (msg.to && msg.to !== '*' && msg.to !== this.localPlayerId) return;
      if (this._isDuplicate(msg.nonce)) return;

      if (msg.kind === 'net:ping') {
        this._sendRaw({ kind: 'net:pong', from: this.localPlayerId, to: msg.from, ts: msg.ts });
        return;
      }
      if (msg.kind === 'net:pong') {
        if (typeof msg.ts === 'number') {
          this.rttMs = Math.max(1, Math.round(performance.now() - msg.ts));
        }
        return;
      }
      if (msg.kind === 'net:rtc_offer' && this.enabledTransports.webrtc) {
        try {
          const entry = this._createPeerConnection(msg.from, false);
          await entry.pc.setRemoteDescription(msg.sdp);
          const ans = await entry.pc.createAnswer();
          await entry.pc.setLocalDescription(ans);
          this._sendRaw({ kind: 'net:rtc_answer', from: this.localPlayerId, to: msg.from, sdp: entry.pc.localDescription });
        } catch (_) {}
        return;
      }
      if (msg.kind === 'net:rtc_answer') {
        try {
          const entry = this._pcs.get(msg.from);
          if (entry) await entry.pc.setRemoteDescription(msg.sdp);
        } catch (_) {}
        return;
      }
      if (msg.kind === 'net:rtc_ice') {
        try {
          const entry = this._pcs.get(msg.from);
          if (entry && msg.candidate) await entry.pc.addIceCandidate(msg.candidate);
        } catch (_) {}
        return;
      }

      if (msg.kind === 'net:join_req' && this.isHostFlag) {
        console.info('[NetCoop] Incoming join request from', msg.from, msg.profile?.name);
        if (msg.version && msg.version !== this.gameVersion) {
          this._sendRaw({
            kind: 'net:join_reject',
            from: 'host',
            to: msg.from,
            code: 'VERSION_MISMATCH',
            detail: `host=${this.gameVersion} client=${msg.version}`
          });
          return;
        }
        if (!this._hostPeers.has(msg.from) && this._hostPeers.size + 1 >= this.maxPlayers) {
          this._sendRaw({
            kind: 'net:join_reject',
            from: 'host',
            to: msg.from,
            code: 'ROOM_FULL',
            detail: `max=${this.maxPlayers}`
          });
          return;
        }
        this._hostPeers.add(msg.from);
        this._sendRaw({
          kind: 'net:join_ok',
          from: 'host',
          to: msg.from,
          version: this.gameVersion
        });
        if (typeof this._onPeerJoin === 'function') {
          this._onPeerJoin(msg.profile || { id: msg.from, name: 'Player' });
        }
        return;
      }

      if (msg.kind === 'net:join_ok' && !this.isHostFlag) {
        this._hostReplyReceived = true;
        this._pendingHostAuth?.accept?.();
        return;
      }
      if (msg.kind === 'net:join_reject' && !this.isHostFlag) {
        this._hostReplyReceived = true;
        this._pendingHostAuth?.reject?.(msg.code || 'ROOM_FULL', msg.detail || '');
        return;
      }

      if (msg.kind === 'net:bye') {
        if (msg.from === 'host' && !this.isHostFlag) {
          this._logDiag('error', 'HOST_DISCONNECTED', 'Host closed the room or lost connection', this.activeEndpoint);
          this._emitStatus('error', ERROR_META.HOST_DISCONNECTED.msg);
          this.disconnect(true);
          this._dispatchLocal('net:host_left', {});
        } else if (msg.from && msg.from !== this.localPlayerId) {
          this._handlePeerGone(msg.from);
        }
        return;
      }

      if (msg.kind === 'game') {
        this._dispatchLocal(msg.event, msg.payload);
      }
    }

    _handlePeerGone(peerId) {
      this._hostPeers.delete(peerId);
      const entry = this._pcs.get(peerId);
      if (entry) {
        try { entry.pc.close(); } catch (_) {}
        this._pcs.delete(peerId);
      }
      if (typeof this._onPeerLeave === 'function') this._onPeerLeave(peerId);
    }

    send(event, payload, to = '*') {
      this._dispatchLocal(event, payload);
      this._sendRaw({ kind: 'game', from: this.localPlayerId, to, event, payload });
    }

    async _sendRaw(wireObj) {
      if (!wireObj.nonce) wireObj.nonce = `${this.localPlayerId}_${Date.now().toString(36)}_${randomCode(4)}`;
      const str = JSON.stringify(wireObj);

      // Fast path 1: direct WebRTC DataChannel(s)
      let deliveredP2P = false;
      if (wireObj.to && wireObj.to !== '*') {
        const entry = this._pcs.get(wireObj.to);
        if (entry?.ready && entry.dc?.readyState === 'open') {
          try { entry.dc.send(str); deliveredP2P = true; } catch (_) {}
        }
      } else if (this._pcs.size > 0) {
        let allOpen = true;
        this._pcs.forEach((entry) => {
          if (entry.ready && entry.dc?.readyState === 'open') {
            try { entry.dc.send(str); deliveredP2P = true; } catch (_) { allOpen = false; }
          } else {
            allOpen = false;
          }
        });
        if (deliveredP2P && allOpen) return;
      }
      if (deliveredP2P && wireObj.to && wireObj.to !== '*') return;

      // Path 2: custom WebSocket relay
      if (this._wsRelay && this._wsRelay.readyState === WebSocket.OPEN) {
        try {
          this._wsRelay.send(JSON.stringify({ kind: 'relay:send', room: this.roomCode, to: wireObj.to || '*', data: wireObj }));
          return;
        } catch (_) {}
      }

      // Path 3: encrypted MQTT-over-WSS relay
      if (this._mqtt && this._mqtt.connected) {
        try {
          const enc = await encryptJson(wireObj, this._cryptoKey);
          this._mqtt.publish(`${this._topicBase()}/msg`, enc);
        } catch (_) {}
      }
    }

    _startKeepalive() {
      this._clearTimers();
      this._pingTimer = setInterval(() => {
        if (!this.connected) return;
        if (!this.isHostFlag) {
          this._sendRaw({ kind: 'net:ping', from: this.localPlayerId, to: 'host', ts: performance.now() });
        }
      }, 4000);
      this._heartbeatTimer = setInterval(() => {
        if (!this.connected) return;
        this._sendRaw({ kind: 'game', from: this.localPlayerId, to: '*', event: 'coop:hb', payload: { id: this.localPlayerId, ts: Date.now() } });
      }, 3000);
    }

    _scheduleReconnect() {
      if (this._manualClose || this._reconnectTimer) return;
      this._reconnectTimer = setTimeout(async () => {
        this._reconnectTimer = null;
        if (this._manualClose) return;
        this._closeSocketsOnly();
        const ok = await this._connectBestSignaling(this.isHostFlag, 0);
        if (ok) {
          this.connected = true;
          this._emitStatus('connected', `Связь восстановлена (${this.activeEndpoint || this.activeChannel})`);
          if (!this.isHostFlag) {
            this._sendRaw({ kind: 'game', from: this.localPlayerId, to: 'host', event: 'coop:sync_req', payload: { id: this.localPlayerId } });
          }
        } else {
          this._scheduleReconnect();
        }
      }, 2500);
    }

    _clearTimers() {
      if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
      if (this._heartbeatTimer) { clearInterval(this._heartbeatTimer); this._heartbeatTimer = null; }
      if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    }

    _closeSocketsOnly() {
      if (this._wsRelay) { try { this._wsRelay.close(); } catch (_) {} this._wsRelay = null; }
      if (this._mqtt) { try { this._mqtt.close(); } catch (_) {} this._mqtt = null; }
      if (this._btWs) { try { this._btWs.close(); } catch (_) {} this._btWs = null; }
      if (this._peerJsWs) { try { this._peerJsWs.close(); } catch (_) {} this._peerJsWs = null; }
      this._pcs.forEach(entry => { try { entry.pc.close(); } catch (_) {} });
      this._pcs.clear();
    }

    disconnect(skipBye = false) {
      if (this.connected && !skipBye) {
        try { this._sendRaw({ kind: 'net:bye', from: this.localPlayerId, to: '*' }); } catch (_) {}
      }
      this._manualClose = true;
      this.connected = false;
      this._unbindUnload();
      this._clearTimers();
      this._pendingHostAuth = null;
      this._closeSocketsOnly();
      this._hostPeers.clear();
      this.activeChannel = 'none';
      this.activeEndpoint = '';
      this.rttMs = null;
    }
  }

  window.NetCoop = {
    NetworkCoopTransport,
    ERROR_META,
    randomCode,
    normalizeCode,
    defaults: {
      mqttBrokers: DEFAULT_MQTT_BROKERS,
      btTrackers: DEFAULT_BT_TRACKERS,
      peerJsUrl: DEFAULT_PEERJS_HOST,
      iceServers: DEFAULT_ICE_SERVERS
    }
  };
})();
