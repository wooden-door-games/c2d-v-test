// standalone-boot.js
// Lightweight standalone game bootstrapper (NO editor, NO toolbar, NO explorer, NO flicker).
// Loads game.data.json + config.json, applies minimal editor-global shims for runtime compatibility,
// presents a clean title & real Co-op lobby screen, and launches the game immediately.

(function () {
  'use strict';

  // Minimal safe no-op shims for editor-only globals referenced inside shared runtime files
  function installRuntimeShims() {
    const noop = () => {};
    if (typeof window.Builder === 'undefined') {
      window.Builder = { active: false, painting: false, hover: null, begin: noop, stroke: noop, end: noop, render: noop };
    }
    if (typeof window.SpriteEditor === 'undefined') {
      window.SpriteEditor = { active: false, mode: '', onMouseDown: noop, onMouseMove: () => false, onMouseUp: noop, exit: noop, render: noop };
    }
    if (typeof window.ContextMenu === 'undefined') {
      window.ContextMenu = { open: noop, close: noop };
    }
    if (typeof window.InsertMenu === 'undefined') {
      window.InsertMenu = { open: noop, close: noop };
    }
    if (typeof window.Explorer === 'undefined') {
      window.Explorer = { render: noop, renderProps: noop, deselectAll: noop, validateSelection: noop };
    }
    if (typeof window.EngineSettings === 'undefined') {
      window.EngineSettings = { get: () => ({ instantRetroMinigamePass: false }) };
    }
    if (typeof window.CRTEditor === 'undefined') {
      window.CRTEditor = { active: false };
    }
    if (typeof window.HistoryStack === 'undefined') {
      window.HistoryStack = { push: noop, undo: noop, redo: noop };
    }
    if (typeof window.scheduleAutosave === 'undefined') {
      window.scheduleAutosave = noop;
    }
    if (typeof window.setPlayState === 'undefined') {
      window.setPlayState = (playing) => {
        document.body.classList.toggle('playing', !!playing);
      };
    }
    if (typeof window.stopPlay === 'undefined') {
      window.stopPlay = (reasonMsg = '', isError = false) => {
        try {
          if (typeof Coop !== 'undefined' && Coop.netMode) Coop.stopNetwork();
          if (typeof Viewport !== 'undefined' && Viewport.stopPlay) Viewport.stopPlay();
          if (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.forceStop) RetroMinigameUI.forceStop();
          if (typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.forceStop) GeneratorMinigameUI.forceStop();
        } catch (_) {}
        showLobbyScreen(reasonMsg, isError);
      };
    }
    if (typeof window.AppLog === 'undefined') {
      window.AppLog = () => {};
    }
    if (typeof window.EngineTasks === 'undefined') {
      window.EngineTasks = { start: noop, update: noop, finish: noop, pulse: noop, clear: noop };
    }
    if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
      CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, radii) {
        let r = Array.isArray(radii) ? (Number(radii[0]) || 0) : (Number(radii) || 0);
        if (w < 0) { x += w; w = -w; }
        if (h < 0) { y += h; h = -h; }
        r = Math.max(0, Math.min(r, w / 2, h / 2));
        this.moveTo(x + r, y);
        this.arcTo(x + w, y, x + w, y + h, r);
        this.arcTo(x + w, y + h, x, y + h, r);
        this.arcTo(x, y + h, x, y, r);
        this.arcTo(x, y, x + w, y, r);
        this.closePath();
        return this;
      };
    }
  }

  let _config = {
    title: 'Game',
    version: '1.0.0',
    appId: 'coal2d-game',
    allowCoop: true,
    maxPlayers: 4,
    customRelayUrl: '',
    vercelRelayUrl: '/api/relay',
    enableCustomWs: true,
    enableVercelRelay: true,
    enableMqtt: true,
    enableWebrtc: true,
    enableBtTrackers: true,
    enablePeerJs: true,
    iceServers: null
  };

  let _netTransport = null;
  let _lobbyEl = null;

  function loadJson(url) {
    return fetch(url, { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status} while loading ${url}`);
      return r.json();
    });
  }

  function showLoadError(msg) {
    const ov = document.getElementById('sg-loader');
    if (!ov) return;
    ov.classList.remove('hidden');
    ov.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'sg-error-box';
    const h = document.createElement('h2');
    h.textContent = 'Не удалось загрузить игру';
    const p = document.createElement('p');
    p.textContent = String(msg || 'Проверьте наличие файлов game.data.json и config.json рядом с index.html.');
    box.append(h, p);
    ov.appendChild(box);
  }

  function hideLoader() {
    const ov = document.getElementById('sg-loader');
    if (!ov) return;
    ov.classList.add('sg-fade');
    setTimeout(() => ov.classList.add('hidden'), 260);
  }

  function getSavedNick() {
    try { return localStorage.getItem('sg_player_nick') || ''; } catch (_) { return ''; }
  }
  function saveNick(v) {
    try { localStorage.setItem('sg_player_nick', String(v || '').slice(0, 24)); } catch (_) {}
  }

  function getSavedSkinId() {
    try { return localStorage.getItem('sg_player_skin') || ''; } catch (_) { return ''; }
  }
  function saveSkinId(id) {
    try { localStorage.setItem('sg_player_skin', String(id || '')); } catch (_) {}
  }

  function formatDiagLines(list) {
    if (!Array.isArray(list) || !list.length) return 'Диагностический журнал пока пуст.';
    return list.map(d => {
      const ep = d.endpoint ? ` [${d.endpoint}]` : '';
      const det = d.detail ? ` — ${d.detail}` : '';
      return `${d.time} [${d.level.toUpperCase()}] ${d.code}${ep}${det}`;
    }).join('\n');
  }

  function ensureLobbyDom() {
    if (_lobbyEl) return _lobbyEl;
    const el = document.createElement('div');
    el.id = 'sg-lobby';
    el.className = 'sg-lobby hidden';

    const card = document.createElement('div');
    card.className = 'sg-card';

    const title = document.createElement('h1');
    title.className = 'sg-title';
    title.textContent = _config.title || 'Game';

    const sub = document.createElement('div');
    sub.className = 'sg-ver';
    sub.textContent = `v${_config.version || '1.0.0'}`;

    const banner = document.createElement('div');
    banner.id = 'sg-banner';
    banner.className = 'sg-banner hidden';

    const mainBtns = document.createElement('div');
    mainBtns.className = 'sg-actions';

    const btnSolo = document.createElement('button');
    btnSolo.type = 'button';
    btnSolo.className = 'sg-btn sg-btn-primary';
    btnSolo.textContent = 'Играть соло';
    btnSolo.onclick = () => launchSolo();

    mainBtns.appendChild(btnSolo);

    // Optional Co-op panel
    let coopSection = null;
    if (_config.allowCoop && typeof window.NetCoop !== 'undefined') {
      coopSection = document.createElement('div');
      coopSection.className = 'sg-coop-box';

      const cTitle = document.createElement('div');
      cTitle.className = 'sg-coop-title';
      cTitle.textContent = 'Кооператив онлайн';

      const nickInput = document.createElement('input');
      nickInput.type = 'text';
      nickInput.id = 'sg-nick';
      nickInput.className = 'sg-input';
      nickInput.maxLength = 24;
      nickInput.placeholder = 'Ваш никнейм';
      nickInput.value = getSavedNick() || `Игрок_${Math.floor(100 + Math.random() * 899)}`;

      const row = document.createElement('div');
      row.className = 'sg-row';

      const btnHost = document.createElement('button');
      btnHost.type = 'button';
      btnHost.className = 'sg-btn sg-btn-accent';
      btnHost.textContent = 'Создать комнату';
      btnHost.onclick = () => launchCoopHost(nickInput.value.trim());

      const codeInput = document.createElement('input');
      codeInput.type = 'text';
      codeInput.id = 'sg-room-code';
      codeInput.className = 'sg-input sg-code';
      codeInput.maxLength = 8;
      codeInput.placeholder = 'КОД';

      const urlRoom = new URLSearchParams(window.location.search).get('room');
      if (urlRoom) codeInput.value = window.NetCoop.normalizeCode(urlRoom);

      const btnJoin = document.createElement('button');
      btnJoin.type = 'button';
      btnJoin.className = 'sg-btn';
      btnJoin.textContent = 'Войти';
      btnJoin.onclick = () => launchCoopJoin(codeInput.value.trim(), nickInput.value.trim());

      const joinRow = document.createElement('div');
      joinRow.className = 'sg-row';
      joinRow.append(codeInput, btnJoin);
      row.append(btnHost);

      const statusLine = document.createElement('div');
      statusLine.id = 'sg-net-status';
      statusLine.className = 'sg-status hidden';

      const diagDetails = document.createElement('details');
      diagDetails.id = 'sg-diag';
      diagDetails.className = 'sg-diag hidden';
      const diagSum = document.createElement('summary');
      diagSum.textContent = 'Диагностика сети (для разработчика)';
      const diagPre = document.createElement('pre');
      diagPre.id = 'sg-diag-log';
      const diagCopy = document.createElement('button');
      diagCopy.type = 'button';
      diagCopy.className = 'sg-btn sg-btn-small';
      diagCopy.textContent = 'Скопировать лог';
      diagCopy.onclick = () => {
        try { navigator.clipboard?.writeText(diagPre.textContent || ''); } catch (_) {}
        diagCopy.textContent = 'Скопировано';
        setTimeout(() => { diagCopy.textContent = 'Скопировать лог'; }, 1400);
      };
      diagDetails.append(diagSum, diagPre, diagCopy);

      coopSection.append(cTitle, nickInput, row, joinRow, statusLine, diagDetails);
    }

    // Secondary buttons (Skins / Achievements / Settings)
    const secRow = document.createElement('div');
    secRow.className = 'sg-sec-row';
    const btnSkins = document.createElement('button');
    btnSkins.type = 'button';
    btnSkins.className = 'sg-btn sg-btn-ghost';
    btnSkins.textContent = 'Скины';
    btnSkins.onclick = () => {
      if (typeof GameMenu !== 'undefined') GameMenu.openPanel?.('skins');
    };
    const btnAch = document.createElement('button');
    btnAch.type = 'button';
    btnAch.className = 'sg-btn sg-btn-ghost';
    btnAch.textContent = 'Достижения';
    btnAch.onclick = () => {
      if (typeof GameMenu !== 'undefined') GameMenu.openPanel?.('achievements');
    };
    const btnSet = document.createElement('button');
    btnSet.type = 'button';
    btnSet.className = 'sg-btn sg-btn-ghost';
    btnSet.textContent = 'Настройки';
    btnSet.onclick = () => {
      if (typeof GameMenu !== 'undefined') GameMenu.openPanel?.('settings');
    };
    secRow.append(btnSkins, btnAch, btnSet);

    card.append(title, sub, banner, mainBtns);
    if (coopSection) card.appendChild(coopSection);
    card.appendChild(secRow);
    el.appendChild(card);
    (document.getElementById('viewport-wrap') || document.body).appendChild(el);
    _lobbyEl = el;
    return el;
  }

  function showBanner(msg, isError = false) {
    const el = document.getElementById('sg-banner');
    if (!el) return;
    if (!msg) { el.classList.add('hidden'); el.textContent = ''; return; }
    el.textContent = msg;
    el.classList.toggle('is-error', !!isError);
    el.classList.remove('hidden');
  }

  function updateNetStatus(text, isErr = false) {
    const el = document.getElementById('sg-net-status');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('hidden', !text);
    el.classList.toggle('is-error', !!isErr);
  }

  function updateDiagnostics(tr) {
    const wrap = document.getElementById('sg-diag');
    const pre = document.getElementById('sg-diag-log');
    if (!wrap || !pre || !tr) return;
    const list = tr.getDiagnostics?.() || [];
    if (list.length > 0) {
      wrap.classList.remove('hidden');
      pre.textContent = formatDiagLines(list);
    }
  }

  function showLobbyScreen(reasonMsg = '', isError = false) {
    document.body.classList.remove('playing');
    const el = ensureLobbyDom();
    el.classList.remove('hidden');
    if (reasonMsg) showBanner(reasonMsg, isError);
    if (typeof Viewport !== 'undefined' && Viewport.render) {
      try { Viewport.resize?.(); Viewport.render(); } catch (_) {}
    }
  }

  function hideLobbyScreen() {
    if (_lobbyEl) _lobbyEl.classList.add('hidden');
    showBanner('', false);
  }

  function buildTransport() {
    const tr = new window.NetCoop.NetworkCoopTransport({
      appId: _config.appId,
      gameVersion: _config.version,
      maxPlayers: _config.maxPlayers,
      customRelayUrl: _config.customRelayUrl,
      vercelRelayUrl: _config.vercelRelayUrl,
      enableCustomWs: _config.enableCustomWs,
      enableVercelRelay: _config.enableVercelRelay,
      enableMqtt: _config.enableMqtt,
      enableWebrtc: _config.enableWebrtc,
      enableBtTrackers: _config.enableBtTrackers,
      enablePeerJs: _config.enablePeerJs,
      iceServers: Array.isArray(_config.iceServers) && _config.iceServers.length ? _config.iceServers : undefined
    });
    tr.onStatus((info) => {
      updateNetStatus(info.text, info.status === 'error');
      updateDiagnostics(tr);
    });
    tr.onError(() => updateDiagnostics(tr));
    return tr;
  }

  function switchToStartLevel() {
    if (typeof Level === 'undefined' || !Level.data) return;
    const startId = (Level.data.startLevelId && Level.data.levels?.[Level.data.startLevelId])
      ? Level.data.startLevelId
      : (typeof Viewport !== 'undefined' && Viewport.getStartLevelName ? Viewport.getStartLevelName() : null);
    if (startId && typeof Level.switchLevel === 'function') {
      Level.switchLevel(startId, { savePrev: false, restoreCam: false });
    }
  }

  function launchSolo() {
    hideLobbyScreen();
    document.body.classList.add('playing');
    try { document.activeElement?.blur?.(); } catch (_) {}
    switchToStartLevel();
    if (typeof Viewport !== 'undefined' && Viewport.startPlay) {
      Viewport.startPlay(null, { coop: false });
      Viewport.render?.();
    }
  }

  function setLobbyBusy(busy) {
    if (!_lobbyEl) return;
    _lobbyEl.querySelectorAll('button, input').forEach(node => { node.disabled = !!busy; });
  }

  async function launchCoopHost(rawNick) {
    const nick = rawNick || 'Host';
    saveNick(nick);
    showBanner('', false);
    setLobbyBusy(true);
    try {
      _netTransport = buildTransport();
      const info = await _netTransport.hostRoom({
        name: nick,
        skinId: getSavedSkinId() || localStorage.getItem('coal2d_skin') || null,
        color: '#38bdf8',
        device: window.innerWidth <= 820 ? 'mobile' : 'pc'
      });
      hideLobbyScreen();
      document.body.classList.add('playing');
      try { document.activeElement?.blur?.(); } catch (_) {}
      switchToStartLevel();
      Viewport.startPlay(null, {
        coop: false,
        netTransport: _netTransport,
        netMeta: {
          name: nick,
          skinId: getSavedSkinId() || localStorage.getItem('coal2d_skin') || null,
          color: '#38bdf8',
          onHostLeft: (msg) => window.stopPlay?.(msg, true),
          onKicked: (msg) => window.stopPlay?.(msg, true)
        }
      });
      Viewport.render?.();
      if (typeof Coop !== 'undefined' && Coop.showToast) {
        Coop.showToast(`Комната ${info.roomCode} открыта! Нажмите на бейдж сверху, чтобы скопировать ссылку.`);
      }
    } catch (err) {
      updateDiagnostics(_netTransport);
      showBanner(`${err?.title || 'Ошибка'}: ${err?.message || String(err)}`, true);
    } finally {
      setLobbyBusy(false);
    }
  }

  async function launchCoopJoin(rawCode, rawNick) {
    const nick = rawNick || 'Player';
    saveNick(nick);
    showBanner('', false);
    setLobbyBusy(true);
    try {
      _netTransport = buildTransport();
      await _netTransport.joinRoom(rawCode, {
        name: nick,
        skinId: getSavedSkinId() || localStorage.getItem('coal2d_skin') || null,
        color: '#fbbf24',
        device: window.innerWidth <= 820 ? 'mobile' : 'pc'
      });
      hideLobbyScreen();
      document.body.classList.add('playing');
      try { document.activeElement?.blur?.(); } catch (_) {}
      switchToStartLevel();
      Viewport.startPlay(null, {
        coop: false,
        netTransport: _netTransport,
        netMeta: {
          name: nick,
          skinId: getSavedSkinId() || localStorage.getItem('coal2d_skin') || null,
          color: '#fbbf24',
          onHostLeft: (msg) => window.stopPlay?.(msg, true),
          onKicked: (msg) => window.stopPlay?.(msg, true)
        }
      });
      Viewport.render?.();
    } catch (err) {
      updateDiagnostics(_netTransport);
      showBanner(`${err?.title || 'Ошибка'}: ${err?.message || String(err)}`, true);
    } finally {
      setLobbyBusy(false);
    }
  }

  let _loopStarted = false;
  let _inputBound = false;

  function bindGameplayInput() {
    if (_inputBound) return;
    _inputBound = true;

    const ruMap = { ц: 'w', ф: 'a', ы: 's', в: 'd', у: 'e', а: 'f', й: 'q', к: 'r', е: 't', п: 'g', м: 'v', и: 'b', з: 'p', щ: 'o', ш: 'i', н: 'y', г: 'u', я: 'z', ч: 'x', с: 'c' };
    const arrowMap = { ArrowLeft: 'arrowleft', ArrowRight: 'arrowright', ArrowUp: 'arrowup', ArrowDown: 'arrowdown' };

    window.addEventListener('keydown', (e) => {
      if (['TEXTAREA', 'INPUT', 'SELECT'].includes(e.target?.tagName) && e.key !== 'Escape') return;
      if (typeof GameUI !== 'undefined') {
        if (GameUI.isOpen?.() && (e.key === 'Escape' || e.key === 'Enter')) {
          e.preventDefault();
          GameUI.close();
          return;
        }
        if (GameUI.blocking?.()) return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && (e.code === 'KeyW' || e.key?.toLowerCase() === 'w')) {
        e.preventDefault();
      }
      if (typeof Viewport === 'undefined' || Viewport.mode !== 'play') return;

      if (typeof Coop !== 'undefined' && Coop.active && Coop.handlePlayKeyDown?.(e)) return;
      if (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.isBlocking?.()) return;
      if (typeof CoalEvents !== 'undefined') {
        if (CoalEvents.onKeyDown && CoalEvents.onKeyDown(e)) return;
        if (CoalEvents.isBlocking && CoalEvents.isBlocking()) {
          if (e.key === 'Escape') e.preventDefault();
          return;
        }
      }
      if (e.code === 'Tab' || e.key === 'Tab') {
        e.preventDefault();
        if (typeof GameMenu !== 'undefined') {
          if (GameMenu.toggleMenu) GameMenu.toggleMenu();
          else if (GameMenu.toggleDropdown) GameMenu.toggleDropdown();
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (typeof GameMenu !== 'undefined') {
          if (GameMenu.isAnyPanelOpen?.()) GameMenu.closeAll();
          else if (GameMenu.toggleMenu) GameMenu.toggleMenu();
          else if (GameMenu.toggleDropdown) GameMenu.toggleDropdown();
          return;
        }
        window.stopPlay?.();
        return;
      }
      if (e.key === 'F11') {
        e.preventDefault();
        try {
          if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
          else document.exitFullscreen?.();
        } catch (_) {}
        return;
      }
      if (Viewport.isInputLocked?.()) {
        e.preventDefault();
        return;
      }
      const num = parseInt(e.key, 10);
      if (!isNaN(num) && num >= 1 && typeof ScriptEngine !== 'undefined' && num <= ScriptEngine.inventory.length) {
        ScriptEngine.activeSlotIdx = ScriptEngine.activeSlotIdx === num - 1 ? -1 : num - 1;
        return;
      }
      if (e.code === 'Space' || arrowMap[e.key]) e.preventDefault();
      const rawK = String(e.key || '').toLowerCase();
      const codeKey = e.code === 'Space' ? 'space' : (e.code === 'Enter' ? 'enter' : (arrowMap[e.key] || (/^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : '')));
      const k = ruMap[rawK] || arrowMap[e.key] || (rawK.length === 1 ? rawK : codeKey) || codeKey;
      if (k && (!e.repeat || k === 'w' || k === 'a' || k === 's' || k === 'd' || k.startsWith('arrow') || k === 'space')) {
        Viewport.play.keys[k] = true;
      }
      if (e.code === 'Space') Viewport.play.keys.space = true;
      if (k && !e.repeat && typeof ScriptEngine !== 'undefined' && ScriptEngine.fireKeyEvent) {
        ScriptEngine.fireKeyEvent('pressed', k);
      }
      if (k === 'f' && !e.repeat) Viewport.toggleFlashlight?.();
    });

    window.addEventListener('keyup', (e) => {
      if (typeof Viewport === 'undefined') return;
      if (e.code === 'Space') {
        Viewport.spaceDown = false;
        if (Viewport.play?.keys) Viewport.play.keys.space = false;
      }
      const rawK = String(e.key || '').toLowerCase();
      const codeKey = e.code === 'Space' ? 'space' : (e.code === 'Enter' ? 'enter' : (arrowMap[e.key] || (/^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : '')));
      const k = ruMap[rawK] || arrowMap[e.key] || (rawK.length === 1 ? rawK : codeKey) || codeKey;
      if (k && Viewport.play?.keys) Viewport.play.keys[k] = false;
      if (codeKey && Viewport.play?.keys) Viewport.play.keys[codeKey] = false;
      if (Viewport.mode === 'play' && k && typeof ScriptEngine !== 'undefined' && ScriptEngine.fireKeyEvent) {
        ScriptEngine.fireKeyEvent('released', k);
      }
    });

    window.addEventListener('blur', () => {
      if (typeof Viewport !== 'undefined' && Viewport.play?.keys) {
        const ks = Viewport.play.keys;
        for (const key in ks) ks[key] = false;
      }
    });

    window.addEventListener('resize', () => {
      if (typeof Viewport !== 'undefined') {
        Viewport.resize?.();
        if (Viewport.mode !== 'play') Viewport.render?.();
      }
    });
  }

  function startGameLoop() {
    if (_loopStarted) return;
    _loopStarted = true;
    let last = performance.now();
    function frame(t) {
      requestAnimationFrame(frame);
      const dt = Math.min(Math.max(0, (t - last) / 1000), 0.1);
      last = t;
      if (typeof Viewport !== 'undefined' && Viewport.mode === 'play') {
        Viewport.update?.(dt);
        Viewport.render?.();
      }
    }
    requestAnimationFrame(frame);
  }

  async function bootStandalone() {
    document.body.classList.add('standalone-game-mode');
    installRuntimeShims();

    try {
      try {
        const cfg = await loadJson('./config.json');
        if (cfg && typeof cfg === 'object') _config = { ..._config, ...cfg };
      } catch (_) {}

      if (_config.title) document.title = _config.title;

      const data = await loadJson('./game.data.json');
      if (!data || typeof data !== 'object') {
        throw new Error('game.data.json is empty or invalid.');
      }

      if (typeof Level !== 'undefined') {
        Level.data = data;
        Level._objMapSrc = null;
        Level._objMap = null;
        Level._objMapLen = -1;
        if (typeof Level.migrate === 'function') Level.migrate();
        if (typeof Level._bindLevelAccessors === 'function') Level._bindLevelAccessors();
        switchToStartLevel();
      }

      if (typeof GameMenu !== 'undefined') {
        GameMenu.ensureDom?.();
      }
      if (typeof Viewport !== 'undefined') {
        Viewport.init?.();
        const spawn = (typeof Level !== 'undefined' && Level.data?.objects)
          ? Level.data.objects.find(o => o && (o.type === 'playerSpawn' || o.type === 'spawn'))
          : null;
        if (spawn && Viewport.cam) {
          Viewport.cam.x = spawn.x || 0;
          Viewport.cam.y = spawn.y || 0;
        }
        Viewport.resize?.();
        Viewport.render?.();
      }

      // Auto-hydrate icons if available
      if (typeof window.hydrateIcons === 'function') {
        window.hydrateIcons(document.body);
      }

      hideLoader();
      bindGameplayInput();
      startGameLoop();
      showLobbyScreen();
    } catch (err) {
      console.error('[StandaloneBoot]', err);
      showLoadError(err?.message || String(err));
    }
  }

  window.StandaloneGame = {
    getConfig: () => ({ ..._config }),
    showLobby: showLobbyScreen,
    launchSolo,
    launchCoopHost,
    launchCoopJoin
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootStandalone);
  } else {
    bootStandalone();
  }
})();
