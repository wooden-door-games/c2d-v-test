// game-menu.js
// In-game top-left hamburger menu (Dark preset style, Russian UI):
// - Скин (live skin switching without pausing, with transformation animation)
// - Достижения (progress counter, scrollable tiles, checkmark & strikethrough, reset confirmation)
// - Настройки (Character / SFX / Music volume + Control Mode + Walk Algorithm)
// - Чат (live toggle in Co-op, disabled in Solo)

(function () {
  const PREFS_KEY = 'coal2d_ingame_prefs_v1';
  const ACH_KEY_PREFIX = 'coal2d_achievements_v1';

  const DEFAULT_PREFS = {
    characterVol: 1.0,
    sfxVol: 1.0,
    musicVol: 1.0,
    controlMode: 'hybrid',
    walkAlgorithm: 'advanced'
  };

  const CONTROL_LABELS = {
    'keyboard': 'Клавиатура',
    'point-and-click': 'Мышь',
    'hybrid': 'Клавиатура и мышь'
  };

  const ALGO_LABELS = {
    'advanced': 'Умный',
    'legacy': 'Классический'
  };

  const GameAchievements = {
    _cache: new Map(),
    _spoilersRevealed: false,
    _storageWritable: true,

    _resolvePlayerId(playerRef) {
      const coopOn = (typeof Coop !== 'undefined' && Coop.active);
      if (!coopOn) return 'solo';
      const ref = (playerRef && typeof playerRef === 'object' && playerRef.__isLuaTable && playerRef.__map)
        ? playerRef.__map
        : playerRef;
      if (ref && typeof ref === 'object') {
        if (typeof ref.id === 'string' && ref.id) return ref.id;
        if (typeof ref.playerId === 'string' && ref.playerId) return ref.playerId;
      }
      if (typeof ref === 'string' && ref.trim()) return ref.trim();
      return (typeof Coop.getContextPlayerId === 'function' ? Coop.getContextPlayerId() : null) || Coop.activePlayerId || 'host';
    },

    _storageKey(playerId) {
      return playerId && playerId !== 'solo' ? `${ACH_KEY_PREFIX}_${playerId}` : ACH_KEY_PREFIX;
    },

    _syncFromStorage() {
      if (!this._storageWritable) return;
      try {
        // Test readability without throwing away in-memory state if storage is unavailable
        void localStorage.getItem(ACH_KEY_PREFIX);
        this._cache.clear();
      } catch (_) {}
    },

    _loadSet(playerId) {
      const pid = this._resolvePlayerId(playerId);
      if (this._cache.has(pid)) return this._cache.get(pid);
      const set = new Set();
      try {
        const raw = localStorage.getItem(this._storageKey(pid));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) parsed.forEach(id => { if (typeof id === 'string' && id) set.add(id); });
        }
      } catch (_) {}
      this._cache.set(pid, set);
      return set;
    },

    _saveSet(playerId, set) {
      const pid = this._resolvePlayerId(playerId);
      try {
        localStorage.setItem(this._storageKey(pid), JSON.stringify(Array.from(set)));
        this._storageWritable = true;
      } catch (err) {
        this._storageWritable = false;
        try { console.warn('[Achievements] Failed to save to localStorage:', err?.message || err); } catch (_) {}
      }
    },

    getAll() {
      const list = (typeof Level !== 'undefined' && Array.isArray(Level.data?.achievements)) ? Level.data.achievements : [];
      return list.filter(a => a && typeof a.id === 'string' && a.id.trim());
    },

    getById(id) {
      const needle = String(id || '').trim();
      if (!needle) return null;
      return this.getAll().find(a => a.id === needle) || null;
    },

    resolveAchievement(idOrName) {
      const needle = String(idOrName || '').trim();
      if (!needle) return null;
      const all = this.getAll();
      const exactId = all.find(a => a.id === needle);
      if (exactId) return exactId;
      const lower = needle.toLowerCase();
      const ciId = all.find(a => a.id.toLowerCase() === lower);
      if (ciId) return ciId;
      const ciName = all.find(a => typeof a.name === 'string' && a.name.trim().toLowerCase() === lower);
      if (ciName) return ciName;
      return null;
    },

    has(id, playerRef = null) {
      const needle = String(id || '').trim();
      if (!needle) return false;
      const def = this.resolveAchievement(needle);
      const set = this._loadSet(playerRef);
      if (def) return set.has(def.id);
      return set.has(needle);
    },

    award(id, playerRef = null) {
      const needle = String(id || '').trim();
      if (!needle) return false;
      const def = this.resolveAchievement(needle);
      if (!def) {
        try {
          if (typeof ScriptEngine !== 'undefined' && typeof ScriptEngine.log === 'function') {
            ScriptEngine.log(`Achievements: unknown achievement "${needle}" (check Technical ID in Explorer > Achievements)`, 'warn', 'Achievements');
          } else {
            console.warn(`[Achievements] Unknown achievement "${needle}"`);
          }
        } catch (_) {}
      }
      const canonicalId = def ? def.id : needle;
      const pid = this._resolvePlayerId(playerRef);
      const set = this._loadSet(pid);
      if (set.has(canonicalId)) return false;
      set.add(canonicalId);
      this._saveSet(pid, set);
      if (typeof GameMenu !== 'undefined') {
        GameMenu._showAchievementToast(def || { id: needle, name: needle }, pid);
        if (GameMenu._activePanel === 'achievements') GameMenu._renderAchievementsPanel();
      }
      return true;
    },

    awardAll(id) {
      const needle = String(id || '').trim();
      if (!needle) return false;
      let awardedAny = false;
      if (typeof Coop !== 'undefined' && Coop.active && Coop.players && Coop.players.size > 0) {
        Coop.players.forEach((rec, pid) => {
          if (rec && rec.connected !== false) {
            if (this.award(needle, pid)) awardedAny = true;
          }
        });
      } else {
        awardedAny = this.award(needle, 'solo');
      }
      return awardedAny;
    },

    reset(playerRef = null) {
      const pid = this._resolvePlayerId(playerRef);
      const existing = this._cache.get(pid);
      if (existing && typeof existing.clear === 'function') existing.clear();
      this._cache.set(pid, new Set());
      try { localStorage.removeItem(this._storageKey(pid)); } catch (_) {}
      if (typeof GameMenu !== 'undefined' && GameMenu._activePanel === 'achievements') {
        GameMenu._renderAchievementsPanel();
      }
      return true;
    }
  };
  window.GameAchievements = GameAchievements;

  const GameMenu = {
    _root: null,
    _dropdown: null,
    _panel: null,
    _toastLayer: null,
    _activeToasts: [],
    _lastToastSoundAt: 0,
    _activePanel: null, // null | 'skins' | 'settings' | 'achievements'
    _menuOpen: false,
    _prefs: null,

    _loadPrefs() {
      if (this._prefs) return this._prefs;
      let loaded = {};
      try {
        loaded = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') || {};
      } catch (_) {}
      this._prefs = {
        characterVol: clamp01(loaded.characterVol ?? DEFAULT_PREFS.characterVol),
        sfxVol: clamp01(loaded.sfxVol ?? DEFAULT_PREFS.sfxVol),
        musicVol: clamp01(loaded.musicVol ?? DEFAULT_PREFS.musicVol),
        controlMode: (loaded.controlMode === 'keyboard' || loaded.controlMode === 'point-and-click' || loaded.controlMode === 'hybrid')
          ? loaded.controlMode : DEFAULT_PREFS.controlMode,
        walkAlgorithm: (loaded.walkAlgorithm === 'legacy' || loaded.walkAlgorithm === 'advanced')
          ? loaded.walkAlgorithm : DEFAULT_PREFS.walkAlgorithm
      };
      return this._prefs;
    },

    _savePrefs() {
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(this._loadPrefs()));
      } catch (_) {}
    },

    getVolumes() {
      const p = this._loadPrefs();
      const hasMenuMusic = !!(typeof window !== 'undefined' && window.StandaloneGame?.getConfig?.()?.menuMusicTrack);
      return {
        character: p.characterVol,
        sfx: this.hasAudioFolder('sfx') ? p.sfxVol : 1.0,
        music: (this.hasAudioFolder('soundtracks') || hasMenuMusic) ? p.musicVol : 1.0,
        rawSfx: p.sfxVol,
        rawMusic: p.musicVol
      };
    },

    hasAudioFolder(folderName) {
      if (typeof Level === 'undefined') return false;
      const target = String(folderName || '').trim().toLowerCase();
      if (!target) return false;
      if (target === 'soundtracks' && (Level.data?.soundtracksSettings?.tracks?.length || 0) > 0) {
        return true;
      }
      if (!Level.allFolders) return false;
      return Level.allFolders().some(f => f && f.space === 'audio' && String(f.name || '').trim().toLowerCase() === target);
    },

    getAudioCategory(assetOrId) {
      if (!assetOrId) return 'other';
      if (assetOrId === '__builtin_sfx__') return 'sfx';
      if (typeof Level === 'undefined' || !Level.data) return 'other';
      if (typeof assetOrId === 'object' && assetOrId.isSoundtrackService) return 'music';
      const ostTracks = Array.isArray(Level.data.soundtracksSettings?.tracks) ? Level.data.soundtracksSettings.tracks : [];
      if (typeof assetOrId === 'string' && ostTracks.some(t => t && (t.id === assetOrId || t.name === assetOrId || t.fileName === assetOrId))) {
        return 'music';
      }
      const item = (typeof assetOrId === 'string')
        ? (Level.data.audio || []).find(a => a.id === assetOrId || a.name === assetOrId)
        : assetOrId;
      if (item && item.isSoundtrackService) return 'music';
      if (!item || !item.parent) return 'other';
      const all = Level.allFolders ? Level.allFolders().filter(f => f && f.space === 'audio') : [];
      const byId = new Map(all.map(f => [f.id, f]));
      let curId = item.parent;
      let guard = 0;
      while (curId && guard++ < 24) {
        const fld = byId.get(curId);
        if (!fld) break;
        const nm = String(fld.name || '').trim().toLowerCase();
        if (nm === 'soundtracks') return 'music';
        if (nm === 'sfx') return 'sfx';
        curId = fld.parent || null;
      }
      return 'other';
    },

    getAudioVolumeMultiplier(assetOrId) {
      const cat = this.getAudioCategory(assetOrId);
      const vols = this.getVolumes();
      if (cat === 'music') return vols.music;
      if (cat === 'sfx') return vols.sfx;
      return 1.0;
    },

    getDeveloperControlMode() {
      const v = (typeof Level !== 'undefined' && Level.data?.player?.controlMode) || 'user';
      return (v === 'keyboard' || v === 'point-and-click' || v === 'hybrid') ? v : 'user';
    },

    getDeveloperWalkAlgorithm() {
      const v = (typeof Level !== 'undefined' && Level.data?.player?.walkAlgorithm) || 'user';
      return (v === 'advanced' || v === 'legacy') ? v : 'user';
    },

    getEffectiveControlMode() {
      const dev = this.getDeveloperControlMode();
      if (dev !== 'user') return dev;
      return this._loadPrefs().controlMode;
    },

    getEffectiveWalkAlgorithm() {
      const dev = this.getDeveloperWalkAlgorithm();
      if (dev !== 'user') return dev;
      return this._loadPrefs().walkAlgorithm;
    },

    ensureDom() {
      if (this._root) return this._root;
      const host = document.getElementById('viewport-wrap') || document.body;
      const root = document.createElement('div');
      root.id = 'gm-root';
      root.className = 'gm-root hidden';
      root.innerHTML = `
        <div class="gm-topbar">
          <button type="button" class="gm-hamburger" aria-label="Меню" title="Меню">
            <span></span><span></span><span></span>
          </button>
          <button type="button" class="gm-chat-btn gm-disabled" data-gm="chat" disabled aria-disabled="true" aria-label="Чат" title="Чат">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
            </svg>
            <span class="gm-chat-dot hidden" data-gm-chat-badge></span>
          </button>
        </div>
        <div class="gm-dropdown hidden" role="menu">
          <button type="button" class="gm-menu-item" data-gm="skins">
            <span class="gm-mi-dot gm-dot-blue"></span>
            <span class="gm-mi-label">Скин</span>
          </button>
          <button type="button" class="gm-menu-item" data-gm="achievements">
            <span class="gm-mi-dot gm-dot-gold"></span>
            <span class="gm-mi-label">Достижения</span>
          </button>
          <button type="button" class="gm-menu-item" data-gm="settings">
            <span class="gm-mi-dot gm-dot-gray"></span>
            <span class="gm-mi-label">Настройки</span>
          </button>
          <button type="button" class="gm-menu-item gm-exit-item hidden" data-gm="exit-menu">
            <span class="gm-mi-dot gm-dot-red"></span>
            <span class="gm-mi-label">Выйти в меню</span>
          </button>
        </div>
        <div class="gm-panel hidden" role="dialog"></div>
        <div class="gm-exit-confirm hidden" role="dialog" aria-modal="true">
          <div class="gm-ach-confirm-card">
            <div class="gm-ach-confirm-title">Выйти в главное меню?</div>
            <div class="gm-ach-confirm-text">Внимание: текущий прогресс прохождения будет <b>утерян</b>! Вы уверены, что хотите выйти?</div>
            <div class="gm-ach-confirm-actions">
              <button type="button" class="gm-ach-cbtn cancel">Остаться</button>
              <button type="button" class="gm-ach-cbtn danger">Выйти</button>
            </div>
          </div>
        </div>
      `;

      // Prevent clicks inside menu from triggering canvas point-and-click movement
      ['mousedown', 'mouseup', 'click', 'wheel', 'touchstart', 'pointerdown'].forEach(ev => {
        root.addEventListener(ev, e => e.stopPropagation());
      });

      const burger = root.querySelector('.gm-hamburger');
      burger.onclick = () => this.toggleDropdown();

      root.querySelector('[data-gm="skins"]').onclick = () => this.openPanel('skins');
      root.querySelector('[data-gm="achievements"]').onclick = () => this.openPanel('achievements');
      root.querySelector('[data-gm="settings"]').onclick = () => this.openPanel('settings');
      root.querySelector('[data-gm="chat"]').onclick = () => {
        if (typeof Coop === 'undefined' || !Coop.active) return;
        this.closeAll();
        Coop.toggleChat(!Coop._chatOpen);
        this.syncChatButton();
      };
      const exitConfirm = root.querySelector('.gm-exit-confirm');
      root.querySelector('[data-gm="exit-menu"]').onclick = () => {
        this._menuOpen = false;
        this._dropdown.classList.add('hidden');
        this._root.querySelector('.gm-hamburger')?.classList.remove('active');
        exitConfirm.classList.remove('hidden');
      };
      exitConfirm.querySelector('.cancel').onclick = () => exitConfirm.classList.add('hidden');
      exitConfirm.querySelector('.danger').onclick = () => {
        exitConfirm.classList.add('hidden');
        this.closeAll();
        if (typeof window.stopPlay === 'function') window.stopPlay();
      };

      host.appendChild(root);
      this._root = root;
      this._topbar = root.querySelector('.gm-topbar');
      this._dropdown = root.querySelector('.gm-dropdown');
      this._panel = root.querySelector('.gm-panel');
      this._exitConfirm = exitConfirm;
      this._ensureToastLayer();
      this.syncSplitSide();
      this.syncChatButton();
      return root;
    },

    _ensureToastLayer() {
      if (this._toastLayer && document.body.contains(this._toastLayer)) return this._toastLayer;
      let layer = document.getElementById('gm-ach-toast-layer');
      if (!layer) {
        layer = document.createElement('div');
        layer.id = 'gm-ach-toast-layer';
        document.body.appendChild(layer);
      }
      this._toastLayer = layer;
      this._syncToastSplitSide();
      return layer;
    },

    _syncToastSplitSide() {
      if (!this._toastLayer) return;
      if (typeof Coop !== 'undefined' && (Coop.isSplitScreen ? Coop.isSplitScreen() : Coop.active)) {
        const isRight = Coop.activePlayerId && Coop.activePlayerId !== 'host';
        this._toastLayer.classList.toggle('coop-half-left', !isRight);
        this._toastLayer.classList.toggle('coop-half-right', !!isRight);
      } else {
        this._toastLayer.classList.remove('coop-half-left', 'coop-half-right');
      }
    },

    syncSplitSide() {
      if (this._root) {
        if (typeof Coop !== 'undefined' && (Coop.isSplitScreen ? Coop.isSplitScreen() : Coop.active)) {
          const isRight = Coop.activePlayerId && Coop.activePlayerId !== 'host';
          this._root.classList.toggle('coop-half-left', !isRight);
          this._root.classList.toggle('coop-half-right', !!isRight);
        } else {
          this._root.classList.remove('coop-half-left', 'coop-half-right');
        }
      }
      this._syncToastSplitSide();
      if (this._activePanel === 'achievements') this._renderAchievementsPanel();
    },

    syncChatButton() {
      if (!this._root) return;
      const btn = this._root.querySelector('[data-gm="chat"]');
      if (!btn) return;
      const badge = btn.querySelector('[data-gm-chat-badge]');
      const coopOn = typeof Coop !== 'undefined' && Coop.active;
      if (coopOn) {
        btn.disabled = false;
        btn.removeAttribute('aria-disabled');
        btn.classList.remove('gm-disabled');
        btn.classList.toggle('active', !!Coop._chatOpen);
        btn.title = Coop._chatOpen ? 'Скрыть чат' : 'Чат';
        const unread = !Coop._chatOpen ? (Coop._chatUnread || 0) : 0;
        if (badge) {
          badge.classList.toggle('hidden', unread <= 0);
        }
      } else {
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
        btn.classList.add('gm-disabled');
        btn.classList.remove('active');
        btn.title = 'Чат (только в мультиплеере)';
        if (badge) badge.classList.add('hidden');
      }
    },

    _playDefaultAchievementChime(volume) {
      const vol = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.9));
      if (vol <= 0.001) return;
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const howlerCtx = (typeof Howler !== 'undefined' && Howler.ctx && Howler.ctx.state !== 'closed') ? Howler.ctx : null;
        const ctx = howlerCtx || this._achAudioCtx || (this._achAudioCtx = new AC());
        if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
          ctx.resume().catch(() => {});
        }
        const now = ctx.currentTime;
        const notes = [
          { freq: 523.25, t: 0.0, d: 0.24, g: 0.18 },
          { freq: 659.25, t: 0.08, d: 0.28, g: 0.18 },
          { freq: 783.99, t: 0.17, d: 0.48, g: 0.22 }
        ];
        notes.forEach(n => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(n.freq, now + n.t);
          gain.gain.setValueAtTime(0.0001, now + n.t);
          gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, n.g * vol), now + n.t + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + n.t + n.d);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + n.t);
          osc.stop(now + n.t + n.d + 0.03);
        });
      } catch (_) {}
    },

    playAchievementSound(overrideSoundId, overrideVolume, isPreview = false) {
      const cfg = (typeof Level !== 'undefined' && Level.data?.achievementsSettings) ? Level.data.achievementsSettings : {};
      const soundId = (overrideSoundId !== undefined) ? overrideSoundId : cfg.toastSoundId;
      if (soundId === '__none__') return;
      const baseVol = (overrideVolume !== undefined) ? Number(overrideVolume) : (Number.isFinite(Number(cfg.toastSoundVolume)) ? Number(cfg.toastSoundVolume) : 0.9);
      const sfxMul = isPreview ? 1.0 : this.getVolumes().sfx;
      const finalVol = Math.max(0, Math.min(1, baseVol * sfxMul));
      if (finalVol <= 0.001) return;

      if (soundId && typeof Level !== 'undefined' && Array.isArray(Level.data?.audio)) {
        const asset = Level.data.audio.find(a => a && a.id === soundId);
        if (asset && asset.dataUrl && typeof Howl !== 'undefined') {
          try {
            const h = new Howl({
              src: [asset.dataUrl],
              volume: Math.max(0, Math.min(1, (asset.volume ?? 1) * finalVol)),
              rate: asset.playbackRate ?? 1,
              onend: () => { try { h.unload(); } catch (_) {} },
              onloaderror: () => { try { h.unload(); } catch (_) {} this._playDefaultAchievementChime(finalVol); }
            });
            h.play();
            return;
          } catch (_) {}
        }
      }
      this._playDefaultAchievementChime(finalVol);
    },

    previewAchievementSound(soundId, volume) {
      this.playAchievementSound(soundId, volume, true);
    },

    _removeToastRecord(rec) {
      if (!rec) return;
      if (rec.showTimer) { clearTimeout(rec.showTimer); rec.showTimer = null; }
      if (rec.hideTimer) { clearTimeout(rec.hideTimer); rec.hideTimer = null; }
      if (rec.el && rec.el.parentNode) rec.el.parentNode.removeChild(rec.el);
      const idx = this._activeToasts.indexOf(rec);
      if (idx >= 0) this._activeToasts.splice(idx, 1);
    },

    _clearAllToasts() {
      while (this._activeToasts.length) {
        this._removeToastRecord(this._activeToasts[0]);
      }
      if (this._toastLayer) this._toastLayer.innerHTML = '';
    },

    _showAchievementToast(def, pid) {
      const layer = this._ensureToastLayer();
      if (!layer) return;
      const activePid = (typeof Coop !== 'undefined' && Coop.active) ? (Coop.activePlayerId || 'host') : 'solo';
      if (pid && pid !== 'solo' && activePid !== 'solo' && pid !== activePid) return;

      this._syncToastSplitSide();

      // Cap simultaneous visible achievement toasts at 5
      while (this._activeToasts.length >= 5) {
        this._removeToastRecord(this._activeToasts[0]);
      }

      const toastEl = document.createElement('div');
      toastEl.className = 'gm-ach-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');

      const iconWrap = document.createElement('div');
      iconWrap.className = 'gm-ach-toast-icon';
      if (def.iconDataUrl) {
        const img = document.createElement('img');
        img.src = def.iconDataUrl;
        img.alt = '';
        iconWrap.appendChild(img);
      } else {
        iconWrap.textContent = '🏆';
      }
      const textWrap = document.createElement('div');
      textWrap.className = 'gm-ach-toast-text';
      const kicker = document.createElement('div');
      kicker.className = 'gm-ach-toast-kicker';
      kicker.textContent = 'Достижение получено';
      const title = document.createElement('div');
      title.className = 'gm-ach-toast-title';
      title.textContent = def.name || def.id || 'Достижение';
      textWrap.append(kicker, title);
      toastEl.append(iconWrap, textWrap);

      layer.appendChild(toastEl);

      const now = Date.now();
      if (now - this._lastToastSoundAt >= 150) {
        this._lastToastSoundAt = now;
        this.playAchievementSound();
      }

      const rec = { el: toastEl, showTimer: null, hideTimer: null };
      this._activeToasts.push(rec);

      rec.showTimer = setTimeout(() => {
        rec.showTimer = null;
        if (!rec.el || !rec.el.parentNode) {
          this._removeToastRecord(rec);
          return;
        }
        rec.el.classList.add('is-hiding');
        rec.hideTimer = setTimeout(() => {
          this._removeToastRecord(rec);
        }, 420);
      }, 3400);
    },

    onPlayStart() {
      this._lobbyTempShow = false;
      GameAchievements._spoilersRevealed = false;
      GameAchievements._syncFromStorage();
      this.ensureDom();
      this._root.classList.remove('gm-lobby-panel');
      this._topbar?.classList.remove('hidden');
      this._root.querySelector('[data-gm="exit-menu"]')?.classList.toggle('hidden', !document.body.classList.contains('standalone-game-mode'));
      this._root.classList.remove('hidden');
      this.closeAll();
      this.syncSplitSide();
      this.syncChatButton();
      this._applyLiveAudioVolumes();
    },

    onPlayStop() {
      this._lobbyTempShow = false;
      GameAchievements._spoilersRevealed = false;
      this._clearAllToasts();
      this.closeAll();
      if (this._topbar) this._topbar.classList.add('hidden');
      if (this._root) {
        this._root.classList.remove('gm-lobby-panel');
        this._root.classList.add('hidden');
      }
      try { window.StandaloneGame?.onSubpanelClose?.(); } catch (_) {}
    },

    isAnyPanelOpen() {
      const exitOpen = !!(this._exitConfirm && !this._exitConfirm.classList.contains('hidden'));
      return !!(this._menuOpen || this._activePanel || exitOpen);
    },

    toggleMenu() {
      this.ensureDom();
      if (this.isAnyPanelOpen()) {
        this.closeAll();
      } else {
        this.syncChatButton();
        this._menuOpen = true;
        this._dropdown.classList.remove('hidden');
        this._root.querySelector('.gm-hamburger')?.classList.add('active');
      }
    },

    toggleDropdown() {
      this.ensureDom();
      if (this._activePanel) {
        this._activePanel = null;
        this._panel.classList.add('hidden');
        this.syncChatButton();
        this._menuOpen = true;
        this._dropdown.classList.remove('hidden');
        return;
      }
      this._menuOpen = !this._menuOpen;
      if (this._menuOpen) this.syncChatButton();
      this._dropdown.classList.toggle('hidden', !this._menuOpen);
      this._root.querySelector('.gm-hamburger')?.classList.toggle('active', this._menuOpen);
    },

    closeAll() {
      this._menuOpen = false;
      this._activePanel = null;
      if (this._dropdown) this._dropdown.classList.add('hidden');
      if (this._panel) this._panel.classList.add('hidden');
      if (this._exitConfirm) this._exitConfirm.classList.add('hidden');
      this._root?.querySelector('.gm-hamburger')?.classList.remove('active');
      if (this._lobbyTempShow && typeof Viewport !== 'undefined' && Viewport.mode !== 'play') {
        this._lobbyTempShow = false;
        this._root?.classList.remove('gm-lobby-panel');
        this._topbar?.classList.add('hidden');
        this._root?.classList.add('hidden');
        try { window.StandaloneGame?.onSubpanelClose?.(); } catch (_) {}
      }
    },

    openPanel(kind) {
      this.ensureDom();
      const inLobby = document.body.classList.contains('standalone-game-mode') && !document.body.classList.contains('playing');
      if (inLobby) {
        this._lobbyTempShow = true;
        this._root.classList.add('gm-lobby-panel');
        this._root.classList.remove('hidden');
        this._topbar?.classList.add('hidden');
        try { window.StandaloneGame?.onSubpanelOpen?.(); } catch (_) {}
      } else {
        this._root.classList.remove('gm-lobby-panel');
      }
      this._menuOpen = false;
      this._dropdown.classList.add('hidden');
      this._exitConfirm?.classList.add('hidden');
      this._activePanel = kind;
      this._panel.classList.remove('hidden');
      this._root.querySelector('.gm-hamburger')?.classList.add('active');
      if (kind === 'skins') this._renderSkinsPanel();
      else if (kind === 'settings') this._renderSettingsPanel();
      else if (kind === 'achievements') this._renderAchievementsPanel();
    },

    _isTouchScreen() {
      return !!((typeof Viewport !== 'undefined' && Viewport._isTouchDevice?.())
        || (typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || 'ontouchstart' in window)));
    },

    _renderAchievementsPanel() {
      const panel = this._panel;
      const all = GameAchievements.getAll();
      const pid = GameAchievements._resolvePlayerId(null);
      const unlocked = GameAchievements._loadSet(pid);
      const unlockedCount = all.reduce((acc, a) => acc + (unlocked.has(a.id) ? 1 : 0), 0);

      panel.innerHTML = '';
      panel.classList.add('gm-panel-ach');

      const bar = document.createElement('div');
      bar.className = 'gm-titlebar gm-ach-titlebar';
      const title = document.createElement('span');
      title.textContent = `Достижения (${unlockedCount}/${all.length})`;
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'gm-close gm-ach-close';
      closeBtn.title = 'Закрыть';
      closeBtn.textContent = '✕';
      closeBtn.onclick = () => this.closeAll();
      bar.append(title, closeBtn);
      panel.appendChild(bar);

      const body = document.createElement('div');
      body.className = 'gm-body gm-ach-body';

      const lockedCount = Math.max(0, all.length - unlockedCount);
      if (lockedCount > 0) {
        const spoilerBar = document.createElement('div');
        spoilerBar.className = 'gm-ach-spoiler-bar';
        const spoilerBtn = document.createElement('button');
        spoilerBtn.type = 'button';
        spoilerBtn.className = 'gm-ach-spoiler-btn' + (GameAchievements._spoilersRevealed ? ' is-open' : '');
        spoilerBtn.textContent = GameAchievements._spoilersRevealed ? 'Скрыть спойлеры' : 'Показать спойлеры';
        spoilerBtn.onclick = () => {
          GameAchievements._spoilersRevealed = !GameAchievements._spoilersRevealed;
          this._renderAchievementsPanel();
        };
        const spoilerWarn = document.createElement('span');
        spoilerWarn.className = 'gm-ach-spoiler-warn';
        spoilerWarn.textContent = 'На свой страх и риск';
        spoilerBar.append(spoilerBtn, spoilerWarn);
        body.appendChild(spoilerBar);
      }

      const listEl = document.createElement('div');
      listEl.className = 'gm-ach-list';
      if (!all.length) {
        const empty = document.createElement('div');
        empty.className = 'gm-ach-empty';
        empty.textContent = 'В этой игре пока нет достижений.';
        listEl.appendChild(empty);
      } else {
        all.forEach((ach) => {
          const isDone = unlocked.has(ach.id);
          const isBlurred = !isDone && !GameAchievements._spoilersRevealed;
          const row = document.createElement('div');
          row.className = 'gm-ach-item' + (isDone ? ' is-unlocked' : '') + (isBlurred ? ' is-blurred' : '');

          const iconBox = document.createElement('div');
          iconBox.className = 'gm-ach-icon';
          if (ach.iconDataUrl) {
            const img = document.createElement('img');
            img.src = ach.iconDataUrl;
            img.alt = ach.name || '';
            iconBox.appendChild(img);
          } else {
            const ph = document.createElement('span');
            ph.className = 'gm-ach-icon-ph';
            ph.textContent = '★';
            iconBox.appendChild(ph);
          }
          if (isDone) {
            const chk = document.createElement('div');
            chk.className = 'gm-ach-check';
            chk.setAttribute('aria-label', 'Выполнено');
            chk.textContent = '✓';
            iconBox.appendChild(chk);
          }

          const info = document.createElement('div');
          info.className = 'gm-ach-info';
          const nm = document.createElement('div');
          nm.className = 'gm-ach-name';
          nm.textContent = ach.name || ach.id;
          const desc = document.createElement('div');
          desc.className = 'gm-ach-desc';
          desc.textContent = ach.description || '';
          info.append(nm, desc);

          row.append(iconBox, info);
          listEl.appendChild(row);
        });
      }
      body.appendChild(listEl);

      const footer = document.createElement('div');
      footer.className = 'gm-ach-footer';
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'gm-ach-reset-btn';
      resetBtn.textContent = 'Удалить свой прогресс';
      resetBtn.disabled = unlockedCount === 0;
      footer.appendChild(resetBtn);
      body.appendChild(footer);

      const confirmOverlay = document.createElement('div');
      confirmOverlay.className = 'gm-ach-confirm hidden';
      confirmOverlay.innerHTML = `
        <div class="gm-ach-confirm-card">
          <div class="gm-ach-confirm-title">Сбросить прогресс достижений?</div>
          <div class="gm-ach-confirm-text">Это действие <b>необратимо</b>: весь ваш прогресс достижений будет полностью удалён. Сразу после подтверждения произойдёт выход из игры, чтобы сбросить прогресс.</div>
          <div class="gm-ach-confirm-actions">
            <button type="button" class="gm-ach-cbtn cancel">Отмена</button>
            <button type="button" class="gm-ach-cbtn danger">Удалить и выйти</button>
          </div>
        </div>
      `;
      resetBtn.onclick = () => confirmOverlay.classList.remove('hidden');
      confirmOverlay.querySelector('.cancel').onclick = () => confirmOverlay.classList.add('hidden');
      confirmOverlay.querySelector('.danger').onclick = () => {
        const activePid = GameAchievements._resolvePlayerId(null);
        GameAchievements.reset(activePid);
        confirmOverlay.classList.add('hidden');
        this.closeAll();
        setTimeout(() => {
          const isWebPlay = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('playmode') === 'web';
          if (isWebPlay) {
            try { window.location.reload(); } catch (_) {}
            return;
          }
          if (typeof stopPlay === 'function') stopPlay();
          else if (typeof Viewport !== 'undefined' && typeof Viewport.stopPlay === 'function') Viewport.stopPlay();
          else {
            try { window.location.reload(); } catch (_) {}
          }
        }, 40);
      };

      body.appendChild(confirmOverlay);
      panel.appendChild(body);
    },

    _renderSkinsPanel() {
      const panel = this._panel;
      panel.classList.remove('gm-panel-ach');
      const curSkinId = (typeof Viewport !== 'undefined' && Viewport.play?.skin?.id)
        || (() => { try { return localStorage.getItem('coal2d_skin'); } catch (_) { return null; } })()
        || (typeof SKINS !== 'undefined' ? SKINS[0]?.id : 'duck');
      const isSide = typeof Level !== 'undefined' && Level.getCurrentLevel?.()?.cameraMode === 'side';
      const viewMode = isSide ? 'side' : 'topdown';

      panel.innerHTML = `
        <div class="gm-titlebar">
          <span>СКИНЫ</span>
          <button type="button" class="gm-close" title="Закрыть">✕</button>
        </div>
        <div class="gm-body">
          <div class="gm-hint">Облик персонажа меняется сразу</div>
          <div class="gm-skin-grid"></div>
        </div>
      `;
      panel.querySelector('.gm-close').onclick = () => this.closeAll();

      const grid = panel.querySelector('.gm-skin-grid');
      const skins = (typeof SKINS !== 'undefined' && Array.isArray(SKINS)) ? SKINS : [];
      skins.forEach((sk) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'gm-skin-card' + (sk.id === curSkinId ? ' active' : '');
        const cv = document.createElement('canvas');
        cv.width = 56;
        cv.height = 56;
        const ctx = cv.getContext('2d');
        if (ctx && typeof drawCustomCharacter === 'function') {
          ctx.save();
          ctx.translate(28, 28);
          drawCustomCharacter(ctx, 0, sk, 1.55, viewMode, 1);
          ctx.restore();
        }
        const name = document.createElement('div');
        name.className = 'gm-skin-name';
        name.textContent = sk.name || sk.id;
        card.append(cv, name);
        card.onclick = () => {
          try { localStorage.setItem('coal2d_skin', sk.id); } catch (_) {}
          try {
            if (window.electronAPI && typeof window.electronAPI.saveConfig === 'function') {
              window.electronAPI.saveConfig({ playerSkin: sk.id });
            }
          } catch (_) {}
          if (typeof Viewport !== 'undefined' && Viewport.play) {
            const prevSkin = Viewport.play.skin || null;
            Viewport.play.skin = sk;
            if (Viewport.mode === 'play' && prevSkin?.id !== sk.id && typeof Viewport.triggerSkinTransform === 'function') {
              Viewport.triggerSkinTransform(prevSkin);
            }
          }
          grid.querySelectorAll('.gm-skin-card').forEach(el => el.classList.remove('active'));
          card.classList.add('active');
        };
        grid.appendChild(card);
      });
    },

    _renderSettingsPanel() {
      const panel = this._panel;
      panel.classList.remove('gm-panel-ach');
      const prefs = this._loadPrefs();
      const hasSfx = this.hasAudioFolder('sfx');
      const hasMusic = this.hasAudioFolder('soundtracks');
      const devCtrl = this.getDeveloperControlMode();
      const devAlgo = this.getDeveloperWalkAlgorithm();
      const isTouch = this._isTouchScreen();

      panel.innerHTML = `
        <div class="gm-titlebar">
          <span>НАСТРОЙКИ</span>
          <button type="button" class="gm-close" title="Закрыть">✕</button>
        </div>
        <div class="gm-body gm-settings-body">
          <div class="gm-section">ЗВУК</div>

          <div class="gm-setting-row">
            <div class="gm-setting-head">
              <span>Персонаж</span>
              <b data-val="characterVol">${Math.round(prefs.characterVol * 100)}%</b>
            </div>
            <div class="gm-sub">Шаги, прыжок и приземление</div>
            <input type="range" class="gm-slider" min="0" max="100" step="1" value="${Math.round(prefs.characterVol * 100)}" data-key="characterVol">
          </div>

          <div class="gm-setting-row ${hasSfx ? '' : 'gm-row-disabled'}">
            <div class="gm-setting-head">
              <span>Эффекты</span>
              <b data-val="sfxVol">${hasSfx ? Math.round(prefs.sfxVol * 100) + '%' : '—'}</b>
            </div>
            <div class="gm-sub">${hasSfx ? 'Звуки окружения и событий' : 'Недоступно в этой игре'}</div>
            <input type="range" class="gm-slider" min="0" max="100" step="1" value="${Math.round(prefs.sfxVol * 100)}" data-key="sfxVol" ${hasSfx ? '' : 'disabled'}>
          </div>

          <div class="gm-setting-row ${hasMusic ? '' : 'gm-row-disabled'}">
            <div class="gm-setting-head">
              <span>Музыка</span>
              <b data-val="musicVol">${hasMusic ? Math.round(prefs.musicVol * 100) + '%' : '—'}</b>
            </div>
            <div class="gm-sub">${hasMusic ? 'Фоновое сопровождение' : 'Недоступно в этой игре'}</div>
            <input type="range" class="gm-slider" min="0" max="100" step="1" value="${Math.round(prefs.musicVol * 100)}" data-key="musicVol" ${hasMusic ? '' : 'disabled'}>
          </div>

          <div class="gm-section">УПРАВЛЕНИЕ</div>

          <div class="gm-setting-row">
            <div class="gm-setting-head"><span>Способ управления</span></div>
            <div class="gm-ctrl-slot"></div>
          </div>

          <div class="gm-setting-row">
            <div class="gm-setting-head"><span>Алгоритм движения</span></div>
            <div class="gm-sub">«Умный» плавно обходит углы и препятствия</div>
            <div class="gm-algo-slot"></div>
          </div>
        </div>
      `;
      panel.querySelector('.gm-close').onclick = () => this.closeAll();

      // Volume sliders
      panel.querySelectorAll('.gm-slider').forEach(inp => {
        inp.oninput = () => {
          const key = inp.dataset.key;
          const pct = Math.max(0, Math.min(100, Number(inp.value) || 0));
          prefs[key] = pct / 100;
          const valEl = panel.querySelector(`[data-val="${key}"]`);
          if (valEl) valEl.textContent = `${pct}%`;
          this._savePrefs();
          this._applyLiveAudioVolumes();
        };
      });

      // Control mode (hide "Клавиатура и мышь" selector on touch/mobile screens)
      const ctrlSlot = panel.querySelector('.gm-ctrl-slot');
      if (isTouch) {
        const touchNote = document.createElement('div');
        touchNote.className = 'gm-locked-box';
        touchNote.innerHTML = `<span class="gm-locked-val">Сенсорное управление</span><span class="gm-locked-note" style="color:#94a3b8 !important;">Джойстик / стрелки, кнопка прыжка и нажатие на подсказки.</span>`;
        ctrlSlot.appendChild(touchNote);
      } else if (devCtrl !== 'user') {
        const lock = document.createElement('div');
        lock.className = 'gm-locked-box';
        lock.innerHTML = `<span class="gm-locked-val">${CONTROL_LABELS[devCtrl] || devCtrl}</span><span class="gm-locked-note">Установлено разработчиком игры. Изменить нельзя.</span>`;
        ctrlSlot.appendChild(lock);
      } else {
        const grp = document.createElement('div');
        grp.className = 'gm-seg-group gm-seg-col';
        ['keyboard', 'point-and-click', 'hybrid'].forEach(mode => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'gm-seg-btn' + (prefs.controlMode === mode ? ' active' : '');
          b.textContent = CONTROL_LABELS[mode];
          b.onclick = () => {
            prefs.controlMode = mode;
            this._savePrefs();
            if (mode === 'keyboard' && typeof Viewport !== 'undefined' && Viewport.play) {
              Viewport.play.moveTarget = null;
            }
            grp.querySelectorAll('.gm-seg-btn').forEach(x => x.classList.remove('active'));
            b.classList.add('active');
          };
          grp.appendChild(b);
        });
        ctrlSlot.appendChild(grp);
      }

      // Walk algorithm
      const algoSlot = panel.querySelector('.gm-algo-slot');
      if (devAlgo !== 'user') {
        const lock = document.createElement('div');
        lock.className = 'gm-locked-box';
        lock.innerHTML = `<span class="gm-locked-val">${ALGO_LABELS[devAlgo] || devAlgo}</span><span class="gm-locked-note">Установлено разработчиком игры. Изменить нельзя.</span>`;
        algoSlot.appendChild(lock);
      } else {
        const grp = document.createElement('div');
        grp.className = 'gm-seg-group';
        ['advanced', 'legacy'].forEach(algo => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'gm-seg-btn' + (prefs.walkAlgorithm === algo ? ' active' : '');
          b.textContent = ALGO_LABELS[algo];
          b.onclick = () => {
            prefs.walkAlgorithm = algo;
            this._savePrefs();
            grp.querySelectorAll('.gm-seg-btn').forEach(x => x.classList.remove('active'));
            b.classList.add('active');
          };
          grp.appendChild(b);
        });
        algoSlot.appendChild(grp);
      }
    },

    _applyLiveAudioVolumes() {
      const vols = this.getVolumes();
      if (typeof RetroMinigameUI !== 'undefined' && typeof RetroMinigameUI.StageMusic?.applyLiveVolume === 'function') {
        RetroMinigameUI.StageMusic.applyLiveVolume();
      }
      // Character walk loop
      if (typeof Viewport !== 'undefined' && Viewport.play?.walkSound) {
        const pCfg = (typeof Level !== 'undefined' && Level.data?.player) ? Level.data.player : {};
        const baseWalk = pCfg.walkSoundVolume ?? 0.8;
        try {
          Viewport.play.walkSound.volume(Math.max(0, Math.min(1, baseWalk * vols.character)));
        } catch (_) {}
      }
      // Active script sounds (Soundtracks & SFX folders)
      if (typeof ScriptEngine !== 'undefined' && ScriptEngine._activeScriptSounds) {
        for (const entry of ScriptEngine._activeScriptSounds) {
          if (!entry || !entry.howl || entry._fadingOut) continue;
          const mul = this.getAudioVolumeMultiplier(entry.id);
          const base = Number.isFinite(entry.baseVol) ? entry.baseVol : 1;
          try {
            entry.howl.volume(Math.max(0, Math.min(1, base * mul)));
          } catch (_) {}
        }
      }
      try { window.StandaloneGame?.syncMenuMusicVolume?.(); } catch (_) {}
    }
  };

  function clamp01(v) {
    const n = Number(v);
    if (!Number.isFinite(n)) return 1;
    return Math.max(0, Math.min(1, n));
  }

  window.GameMenu = GameMenu;
})();
