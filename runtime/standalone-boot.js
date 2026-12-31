// standalone-boot.js
// Clean standalone game bootstrapper (NO editor UI).
// Renders the Wooden Construct styled Main Menu (blurred glowing spheres, tabs, DonationAlerts modal,
// Menu Music from soundtracks/, Settings/Skins/Achievements integration, and multi-transport Co-op).

(function () {
  'use strict';

  let _pristineGameDataJson = '';
  let _menuMusicHowl = null;
  let _menuMusicTimer = null;
  let _menuUnlockBound = false;
  let _menuPausedForBlur = false;
  let _mobileAudioUnlocked = false;
  let _menuFocusBound = false;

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
          if (typeof GameMenu !== 'undefined' && GameMenu.closeAll) GameMenu.closeAll();
          if (typeof Coop !== 'undefined' && Coop.netMode) Coop.stopNetwork();
          else if (typeof Coop !== 'undefined' && Coop.active) Coop.reset(true);
          if (typeof Viewport !== 'undefined' && Viewport.stopPlay) Viewport.stopPlay();
          if (typeof ScriptEngine !== 'undefined') {
            ScriptEngine.stopScriptSounds?.();
          }
          if (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.forceStop) RetroMinigameUI.forceStop();
          if (typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.forceStop) GeneratorMinigameUI.forceStop();
          if (typeof GameUI !== 'undefined' && GameUI.close) GameUI.close();
          if (typeof CoalEvents !== 'undefined' && CoalEvents.reset) CoalEvents.reset();
        } catch (_) {}
        restorePristineLevelData();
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
    logoPath: '',
    donationUrl: '',
    menuMusicTrack: '',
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
  let _menuView = 'main'; // 'main' | 'coop'
  let _coopRole = 'none'; // 'none' | 'player' | 'host'

  function loadJson(url) {
    return fetch(url, { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status} while loading ${url}`);
      return r.json();
    });
  }

  function restorePristineLevelData() {
    if (!_pristineGameDataJson || typeof Level === 'undefined') return;
    try {
      const fresh = JSON.parse(_pristineGameDataJson);
      Level.data = fresh;
      Level._objMapSrc = null;
      Level._objMap = null;
      Level._objMapLen = -1;
      if (typeof Level.migrate === 'function') Level.migrate();
      if (typeof Level._bindLevelAccessors === 'function') Level._bindLevelAccessors();
      switchToStartLevel();
    } catch (_) {}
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

  function formatDiagLines(list) {
    if (!Array.isArray(list) || !list.length) return 'Диагностический журнал пока пуст.';
    return list.map(d => {
      const ep = d.endpoint ? ` [${d.endpoint}]` : '';
      const det = d.detail ? ` — ${d.detail}` : '';
      return `${d.time} [${d.level.toUpperCase()}] ${d.code}${ep}${det}`;
    }).join('\n');
  }

  function getMusicVolMultiplier() {
    if (typeof GameMenu !== 'undefined' && typeof GameMenu.getVolumes === 'function') {
      return Number(GameMenu.getVolumes().music ?? 1);
    }
    return 1;
  }

  function syncMenuMusicVolume() {
    if (!_menuMusicHowl) return;
    try {
      const target = Math.max(0, Math.min(1, 0.72 * getMusicVolMultiplier()));
      _menuMusicHowl.volume(target);
    } catch (_) {}
  }

  function isWindowFocused() {
    if (document.hidden) return false;
    if (typeof document.hasFocus === 'function') {
      return document.hasFocus();
    }
    return true;
  }

  function unlockMobileAudio() {
    if (typeof Howler !== 'undefined') {
      try {
        Howler.autoUnlock = true;
        if (typeof Howler.mute === 'function') Howler.mute(false);
      } catch (_) {}
      const ctx = Howler.ctx;
      if (ctx) {
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          try { ctx.resume().catch(() => {}); } catch (_) {}
        }
        if (!_mobileAudioUnlocked && ctx.state !== 'closed') {
          try {
            const buf = ctx.createBuffer(1, 1, 22050);
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(ctx.destination);
            if (src.start) src.start(0);
            else if (src.noteOn) src.noteOn(0);
            _mobileAudioUnlocked = true;
          } catch (_) {}
        }
      }
    }
    if (!document.body.classList.contains('playing') && !_menuPausedForBlur && isWindowFocused()) {
      if (_menuMusicHowl && !_menuMusicHowl.playing()) {
        try {
          _menuMusicHowl.play();
          syncMenuMusicVolume();
        } catch (_) {}
      }
    }
  }

  function bindMenuFocusHandlers() {
    if (_menuFocusBound) return;
    _menuFocusBound = true;
    const pauseForFocusLoss = () => {
      if (document.body.classList.contains('playing')) return;
      if (!_menuMusicHowl) return;
      _menuPausedForBlur = true;
      try {
        if (_menuMusicHowl.playing()) _menuMusicHowl.pause();
        else _menuMusicHowl.volume(0);
      } catch (_) {}
    };
    const resumeForFocusGain = () => {
      if (document.body.classList.contains('playing')) return;
      if (document.hidden) return;
      _menuPausedForBlur = false;
      if (_menuMusicHowl) {
        try {
          if (typeof Howler !== 'undefined' && Howler.ctx && Howler.ctx.state === 'suspended') {
            Howler.ctx.resume().catch(() => {});
          }
          if (!_menuMusicHowl.playing()) _menuMusicHowl.play();
          syncMenuMusicVolume();
        } catch (_) {}
      } else {
        startMenuMusic();
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pauseForFocusLoss();
      else resumeForFocusGain();
    });
    window.addEventListener('blur', pauseForFocusLoss);
    window.addEventListener('focus', resumeForFocusGain);
    window.addEventListener('pagehide', pauseForFocusLoss);
    window.addEventListener('pageshow', resumeForFocusGain);
  }

  function startMenuMusic() {
    bindMenuFocusHandlers();
    bindMenuAudioUnlock();
    const track = String(_config.menuMusicTrack || '').trim();
    if (!track || typeof Howl === 'undefined') return;
    if (document.body.classList.contains('playing')) return;
    if (!isWindowFocused()) {
      _menuPausedForBlur = true;
      return;
    }
    _menuPausedForBlur = false;
    if (_menuMusicHowl) {
      try {
        if (_menuMusicHowl.playing()) {
          syncMenuMusicVolume();
          return;
        }
        _menuMusicHowl.play();
        syncMenuMusicVolume();
        return;
      } catch (_) {}
    }

    const srcUrl = track.startsWith('data:') || /^https?:\/\//i.test(track)
      ? track
      : `./soundtracks/${encodeURIComponent(track)}`;

    const targetVol = Math.max(0, Math.min(1, 0.72 * getMusicVolMultiplier()));
    try {
      _menuMusicHowl = new Howl({
        src: [srcUrl],
        loop: true,
        html5: false,
        volume: targetVol,
        onloaderror: () => {
          try { _menuMusicHowl?.unload(); } catch (_) {}
          _menuMusicHowl = null;
        },
        onplayerror: () => {
          bindMenuAudioUnlock();
        }
      });
      _menuMusicHowl.play();
    } catch (_) {}
  }

  function bindMenuAudioUnlock() {
    if (_menuUnlockBound) return;
    _menuUnlockBound = true;
    const unlock = () => unlockMobileAudio();
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('touchend', unlock, { passive: true });
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('click', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  function stopMenuMusic(fadeMs = 320) {
    _menuPausedForBlur = false;
    if (_menuMusicTimer) { clearTimeout(_menuMusicTimer); _menuMusicTimer = null; }
    if (!_menuMusicHowl) return;
    const h = _menuMusicHowl;
    _menuMusicHowl = null;
    try {
      if (fadeMs > 0 && h.playing()) {
        const cur = Number(h.volume() || 0.5);
        h.fade(cur, 0, fadeMs);
        _menuMusicTimer = setTimeout(() => {
          try { h.stop(); h.unload(); } catch (_) {}
        }, fadeMs + 30);
      } else {
        h.stop();
        h.unload();
      }
    } catch (_) {
      try { h.unload(); } catch (__) {}
    }
  }

  function setSubpanelOpen(isOpen) {
    if (!_lobbyEl) return;
    _lobbyEl.classList.toggle('sg-subpanel-open', Boolean(isOpen));
  }

  function renderProvidersList() {
    const details = document.createElement('details');
    details.className = 'sg-details';
    const sum = document.createElement('summary');
    sum.textContent = 'Провайдеры подключения';
    const ul = document.createElement('ul');
    ul.className = 'sg-provider-list';
    const items = [
      '1. Vercel HTTPS Relay (/api/relay · порт 443)',
      '2. Свой WebSocket Relay (customRelayUrl)',
      '3. WebRTC P2P DataChannel (прямое соединение)',
      '4. MQTT-over-WSS (Eclipse / Mosquitto / HiveMQ / EMQX)',
      '5. Резерв HTTPS/WSS (ntfy.sh, WebTorrent трекеры, PeerJS)'
    ];
    items.forEach(txt => {
      const li = document.createElement('li');
      li.textContent = txt;
      ul.appendChild(li);
    });
    details.append(sum, ul);
    return details;
  }

  function closeDonateModal() {
    const backdrop = document.getElementById('sg-donate-modal');
    if (backdrop) backdrop.remove();
    if (typeof GameMenu === 'undefined' || !GameMenu.isAnyPanelOpen?.()) {
      setSubpanelOpen(false);
    }
  }

  function openDonateModal() {
    closeDonateModal();
    setSubpanelOpen(true);
    const url = String(_config.donationUrl || '').trim();

    const backdrop = document.createElement('div');
    backdrop.id = 'sg-donate-modal';
    backdrop.className = 'sg-modal-backdrop';

    const card = document.createElement('div');
    card.className = 'sg-modal-card';

    const head = document.createElement('div');
    head.className = 'sg-card-head';
    const hTitle = document.createElement('span');
    hTitle.textContent = 'Внешний переход';
    head.appendChild(hTitle);

    const body = document.createElement('div');
    body.className = 'sg-modal-body';

    const msg = document.createElement('div');
    msg.innerHTML = url
      ? 'Вы покидаете <b>COAL 2D</b> и переходите на сайт <b>DonationAlerts</b> для поддержки разработки. Продолжить?'
      : 'Ссылка на DonationAlerts не указана при сборке этого билда.';

    const acts = document.createElement('div');
    acts.className = 'sg-modal-actions';

    const btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.className = 'sg-btn sg-btn-small sg-btn-center';
    btnCancel.textContent = url ? 'Отмена' : 'Закрыть';
    btnCancel.onclick = () => closeDonateModal();
    acts.appendChild(btnCancel);

    if (url) {
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.className = 'sg-btn sg-btn-primary sg-btn-small sg-btn-center';
      link.style.textDecoration = 'none';
      link.textContent = 'Перейти на DonationAlerts';
      link.onclick = () => {
        setTimeout(() => closeDonateModal(), 80);
      };
      acts.appendChild(link);
    }

    body.append(msg, acts);
    card.append(head, body);
    backdrop.appendChild(card);
    backdrop.onclick = (e) => {
      if (e.target === backdrop) closeDonateModal();
    };
    document.body.appendChild(backdrop);
  }

  function setMenuView(view, role = 'none') {
    _menuView = view;
    if (role !== undefined) _coopRole = role;
    if (!_lobbyEl) return;
    const headTitle = _lobbyEl.querySelector('#sg-card-title');
    const backBtn = _lobbyEl.querySelector('#sg-back-btn');
    const mainTab = _lobbyEl.querySelector('#sg-tab-main');
    const coopTab = _lobbyEl.querySelector('#sg-tab-coop');
    const btnRolePlayer = _lobbyEl.querySelector('#sg-role-player');
    const btnRoleHost = _lobbyEl.querySelector('#sg-role-host');
    const subPlayer = _lobbyEl.querySelector('#sg-sub-player');
    const subHost = _lobbyEl.querySelector('#sg-sub-host');

    const isCoop = _menuView === 'coop';
    if (headTitle) headTitle.textContent = isCoop ? 'МУЛЬТИПЛЕЕР (BETA)' : 'ГЛАВНОЕ МЕНЮ';
    if (backBtn) backBtn.classList.toggle('hidden', !isCoop);
    if (mainTab) mainTab.classList.toggle('hidden', isCoop);
    if (coopTab) coopTab.classList.toggle('hidden', !isCoop);

    if (btnRolePlayer) btnRolePlayer.classList.toggle('is-selected', _coopRole === 'player');
    if (btnRoleHost) btnRoleHost.classList.toggle('is-selected', _coopRole === 'host');
    if (subPlayer) subPlayer.classList.toggle('hidden', _coopRole !== 'player');
    if (subHost) subHost.classList.toggle('hidden', _coopRole !== 'host');
  }

  function ensureLobbyDom() {
    if (_lobbyEl) return _lobbyEl;
    const el = document.createElement('div');
    el.id = 'sg-lobby';
    el.className = 'sg-lobby hidden';

    // Blurred glowing floating spheres background
    const orbs = document.createElement('div');
    orbs.className = 'sg-orbs';
    orbs.setAttribute('aria-hidden', 'true');
    for (let i = 1; i <= 5; i++) {
      const orb = document.createElement('div');
      orb.className = `sg-orb sg-orb-${i}`;
      orbs.appendChild(orb);
    }
    const veil = document.createElement('div');
    veil.className = 'sg-blur-veil';
    veil.setAttribute('aria-hidden', 'true');

    const shell = document.createElement('div');
    shell.className = 'sg-shell';

    // Centered Logo
    const logoWrap = document.createElement('div');
    logoWrap.className = 'sg-logo-wrap';
    if (_config.logoPath) {
      const img = document.createElement('img');
      img.className = 'sg-logo-img';
      img.src = _config.logoPath;
      img.alt = _config.title || 'Game Logo';
      img.onerror = () => {
        img.remove();
        const fallback = document.createElement('h1');
        fallback.className = 'sg-title';
        fallback.textContent = _config.title || 'COAL 2D';
        logoWrap.prepend(fallback);
      };
      logoWrap.appendChild(img);
    } else {
      const fallback = document.createElement('h1');
      fallback.className = 'sg-title';
      fallback.textContent = _config.title || 'COAL 2D';
      logoWrap.appendChild(fallback);
    }
    const ver = document.createElement('div');
    ver.className = 'sg-ver';
    ver.textContent = `v${_config.version || '1.0.0'}`;
    logoWrap.appendChild(ver);

    // Main Wooden Construct Card
    const card = document.createElement('div');
    card.className = 'sg-card';

    const cardHead = document.createElement('div');
    cardHead.className = 'sg-card-head';
    const cardTitle = document.createElement('span');
    cardTitle.id = 'sg-card-title';
    cardTitle.textContent = 'ГЛАВНОЕ МЕНЮ';
    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.id = 'sg-back-btn';
    backBtn.className = 'sg-back-btn hidden';
    backBtn.textContent = '← Назад';
    backBtn.onclick = () => {
      showBanner('', false);
      setMenuView('main', 'none');
    };
    cardHead.append(cardTitle, backBtn);

    const cardBody = document.createElement('div');
    cardBody.className = 'sg-card-body';

    const banner = document.createElement('div');
    banner.id = 'sg-banner';
    banner.className = 'sg-banner hidden';

    // TAB 1: Main Menu Buttons
    const tabMain = document.createElement('div');
    tabMain.id = 'sg-tab-main';
    tabMain.className = 'sg-menu-list';

    const makeMenuBtn = (label, dotCls, onClick, opts = {}) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sg-btn' + (opts.primary ? ' sg-btn-primary' : '');
      const left = document.createElement('span');
      left.className = 'sg-btn-row';
      const dot = document.createElement('span');
      dot.className = `sg-dot ${dotCls}`;
      const txt = document.createElement('span');
      txt.textContent = label;
      left.append(dot, txt);
      b.appendChild(left);
      if (opts.tag) {
        const tg = document.createElement('span');
        tg.className = 'sg-beta-tag';
        tg.textContent = opts.tag;
        b.appendChild(tg);
      }
      b.onclick = onClick;
      return b;
    };

    const btnSolo = makeMenuBtn('Играть в соло (Эпизод 1)', 'sg-dot-blue', () => launchSolo(), { primary: true });
    tabMain.appendChild(btnSolo);

    const canCoop = !!(_config.allowCoop && typeof window.NetCoop !== 'undefined');
    if (canCoop) {
      const btnMulti = makeMenuBtn('Мультиплеер', 'sg-dot-green', () => {
        showBanner('', false);
        setMenuView('coop', _coopRole);
      }, { tag: 'BETA' });
      tabMain.appendChild(btnMulti);
    }

    const div1 = document.createElement('div');
    div1.className = 'sg-divider';
    tabMain.appendChild(div1);

    tabMain.appendChild(makeMenuBtn('Настройки', 'sg-dot-gray', () => {
      if (typeof GameMenu !== 'undefined') GameMenu.openPanel?.('settings');
    }));
    tabMain.appendChild(makeMenuBtn('Скины', 'sg-dot-blue', () => {
      if (typeof GameMenu !== 'undefined') GameMenu.openPanel?.('skins');
    }));
    tabMain.appendChild(makeMenuBtn('Достижения', 'sg-dot-gold', () => {
      if (typeof GameMenu !== 'undefined') GameMenu.openPanel?.('achievements');
    }));

    const div2 = document.createElement('div');
    div2.className = 'sg-divider';
    tabMain.appendChild(div2);

    tabMain.appendChild(makeMenuBtn('Поддержать разработку', 'sg-dot-amber', () => openDonateModal()));

    // TAB 2: Multiplayer Tab
    const tabCoop = document.createElement('div');
    tabCoop.id = 'sg-tab-coop';
    tabCoop.className = 'sg-menu-list hidden';

    if (canCoop) {
      const nickLbl = document.createElement('label');
      nickLbl.className = 'sg-field-lbl';
      const nickTxt = document.createElement('span');
      nickTxt.textContent = 'Ваш никнейм (сохраняется автоматически)';
      const nickInput = document.createElement('input');
      nickInput.type = 'text';
      nickInput.id = 'sg-nick';
      nickInput.className = 'sg-input';
      nickInput.maxLength = 24;
      nickInput.placeholder = 'Введите никнейм...';
      nickInput.value = getSavedNick() || `Игрок_${Math.floor(100 + Math.random() * 899)}`;
      nickInput.addEventListener('input', () => saveNick(nickInput.value.trim()));
      nickLbl.append(nickTxt, nickInput);

      const roleAsk = document.createElement('div');
      roleAsk.className = 'sg-role-prompt';
      roleAsk.textContent = 'Кем вы хотите быть?';

      const roleTabs = document.createElement('div');
      roleTabs.className = 'sg-role-tabs';

      const btnRolePlayer = document.createElement('button');
      btnRolePlayer.type = 'button';
      btnRolePlayer.id = 'sg-role-player';
      btnRolePlayer.className = 'sg-btn sg-btn-center';
      btnRolePlayer.textContent = 'Я игрок!';
      btnRolePlayer.onclick = () => setMenuView('coop', 'player');

      const btnRoleHost = document.createElement('button');
      btnRoleHost.type = 'button';
      btnRoleHost.id = 'sg-role-host';
      btnRoleHost.className = 'sg-btn sg-btn-center';
      btnRoleHost.textContent = 'Я хост!';
      btnRoleHost.onclick = () => setMenuView('coop', 'host');

      roleTabs.append(btnRolePlayer, btnRoleHost);

      // Subtab: Join by code
      const subPlayer = document.createElement('div');
      subPlayer.id = 'sg-sub-player';
      subPlayer.className = 'sg-subtab hidden';

      const codeInput = document.createElement('input');
      codeInput.type = 'text';
      codeInput.id = 'sg-room-code';
      codeInput.className = 'sg-input sg-code';
      codeInput.maxLength = 8;
      codeInput.placeholder = 'КОД';

      const urlRoom = new URLSearchParams(window.location.search).get('room');
      if (urlRoom) {
        codeInput.value = window.NetCoop.normalizeCode(urlRoom);
      }

      const btnJoin = document.createElement('button');
      btnJoin.type = 'button';
      btnJoin.className = 'sg-btn sg-btn-primary sg-btn-center';
      btnJoin.textContent = 'Подключиться';
      btnJoin.onclick = () => launchCoopJoin(codeInput.value.trim(), nickInput.value.trim());
      codeInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          launchCoopJoin(codeInput.value.trim(), nickInput.value.trim());
        }
      });

      const joinRow = document.createElement('div');
      joinRow.className = 'sg-row';
      joinRow.append(codeInput, btnJoin);
      subPlayer.appendChild(joinRow);

      // Subtab: Host room
      const subHost = document.createElement('div');
      subHost.id = 'sg-sub-host';
      subHost.className = 'sg-subtab hidden';

      const btnHost = document.createElement('button');
      btnHost.type = 'button';
      btnHost.className = 'sg-btn sg-btn-primary sg-btn-center';
      btnHost.textContent = 'Создать комнату';
      btnHost.onclick = () => launchCoopHost(nickInput.value.trim());
      subHost.appendChild(btnHost);

      const statusLine = document.createElement('div');
      statusLine.id = 'sg-net-status';
      statusLine.className = 'sg-status hidden';

      const providers = renderProvidersList();

      const diagDetails = document.createElement('details');
      diagDetails.id = 'sg-diag';
      diagDetails.className = 'sg-details sg-diag hidden';
      const diagSum = document.createElement('summary');
      diagSum.textContent = 'Журнал подключения (логи)';
      const diagPre = document.createElement('pre');
      diagPre.id = 'sg-diag-log';
      const diagCopy = document.createElement('button');
      diagCopy.type = 'button';
      diagCopy.className = 'sg-btn sg-btn-small sg-btn-center';
      diagCopy.textContent = 'Скопировать лог';
      diagCopy.onclick = () => {
        try { navigator.clipboard?.writeText(diagPre.textContent || ''); } catch (_) {}
        diagCopy.textContent = 'Скопировано';
        setTimeout(() => { diagCopy.textContent = 'Скопировать лог'; }, 1400);
      };
      diagDetails.append(diagSum, diagPre, diagCopy);

      tabCoop.append(nickLbl, roleAsk, roleTabs, subPlayer, subHost, statusLine, providers, diagDetails);

      if (urlRoom) {
        _menuView = 'coop';
        _coopRole = 'player';
      }
    }

    cardBody.append(banner, tabMain, tabCoop);
    card.append(cardHead, cardBody);
    shell.append(logoWrap, card);
    el.append(orbs, veil, shell);
    (document.getElementById('viewport-wrap') || document.body).appendChild(el);
    _lobbyEl = el;
    setMenuView(_menuView, _coopRole);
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
    if (typeof GameMenu !== 'undefined' && GameMenu.onPlayStop) {
      try { GameMenu.onPlayStop(); } catch (_) {}
    }
    const el = ensureLobbyDom();
    el.classList.remove('hidden');
    setSubpanelOpen(false);
    if (reasonMsg) showBanner(reasonMsg, isError);
    if (typeof Viewport !== 'undefined' && Viewport.render) {
      try { Viewport.resize?.(); Viewport.render(); } catch (_) {}
    }
    startMenuMusic();
  }

  function hideLobbyScreen() {
    closeDonateModal();
    setSubpanelOpen(false);
    if (_lobbyEl) _lobbyEl.classList.add('hidden');
    showBanner('', false);
    stopMenuMusic(320);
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
    unlockMobileAudio();
    restorePristineLevelData();
    hideLobbyScreen();
    document.body.classList.add('playing');
    try { document.activeElement?.blur?.(); } catch (_) {}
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
    unlockMobileAudio();
    const nick = rawNick || 'Host';
    saveNick(nick);
    showBanner('', false);
    setLobbyBusy(true);
    try {
      restorePristineLevelData();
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
      try { _netTransport?.close?.(); } catch (_) {}
      _netTransport = null;
      showBanner(`${err?.title || 'Ошибка'}: ${err?.message || String(err)}`, true);
    } finally {
      setLobbyBusy(false);
    }
  }

  async function launchCoopJoin(rawCode, rawNick) {
    unlockMobileAudio();
    const nick = rawNick || 'Player';
    saveNick(nick);
    showBanner('', false);
    setLobbyBusy(true);
    try {
      restorePristineLevelData();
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
      try { _netTransport?.close?.(); } catch (_) {}
      _netTransport = null;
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
      if (typeof Viewport === 'undefined' || Viewport.mode !== 'play') {
        if (e.key === 'Escape') {
          const donateModal = document.getElementById('sg-donate-modal');
          if (donateModal) {
            e.preventDefault();
            closeDonateModal();
            return;
          }
          if (typeof GameMenu !== 'undefined' && GameMenu.isAnyPanelOpen?.()) {
            e.preventDefault();
            GameMenu.closeAll();
          }
        }
        return;
      }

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
      _pristineGameDataJson = JSON.stringify(data);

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
    syncMenuMusicVolume,
    unlockMobileAudio,
    onSubpanelOpen: () => setSubpanelOpen(true),
    onSubpanelClose: () => {
      if (!document.getElementById('sg-donate-modal')) setSubpanelOpen(false);
    },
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
