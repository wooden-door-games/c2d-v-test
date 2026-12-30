// coal-events.js
// Cinematic sequence controller for Living Coal awakening, waypoint chase,
// elevator sync, mini-boss struggle fight, choice UI, and Dark-preset ending screen.
(function () {
  const _activeTweens = new Set();
  const _activeChases = new Set();
  const _activeTrembles = new Set();
  const _activeWatchers = new Set();
  const _doorWatchers = new Map();
  const _doorStates = new Map();
  const _doorOpenCallbacks = [];
  const _doorCloseCallbacks = [];
  const _doorWaiters = [];
  const _doorSoundConfig = {
    openSound: null,
    closeSound: null,
    openVolume: 1,
    closeVolume: 1,
    doorInSound: null,
    doorInOpenSound: null,
    doorInCloseSound: null,
    doorInVolume: 1,
    doorOutSound: null,
    doorOutOpenSound: null,
    doorOutCloseSound: null,
    doorOutVolume: 1
  };
  const _bubbles = [];
  const _lastBubblePhrase = new Map();

  let _domRoot = null;
  let _flashEl = null;
  let _struggleEl = null;
  let _struggleFill = null;
  let _choiceEl = null;
  let _endingEl = null;
  let _trueEndEl = null;
  let _trueEndTimers = [];
  let _irisCanvas = null;
  let _irisRaf = 0;
  let _bossState = null;
  let _flashAnim = null;
  let _pendingWhiteFadeOut = null;
  let _voteTimer = null;

  function _clearVoteTimer() {
    if (_voteTimer) { clearInterval(_voteTimer); _voteTimer = null; }
  }

  function _isCoopMulti() {
    return typeof Coop !== 'undefined' && Coop.active && typeof Coop.getPlayerCount === 'function' && Coop.getPlayerCount() > 1;
  }

  function _getPlayerPlay(pid) {
    if (typeof Coop !== 'undefined' && Coop.active && Coop.players) {
      if ((pid === Coop._mountedPlayerId || pid === Coop.activePlayerId) && typeof Viewport !== 'undefined' && Viewport.play) {
        return Viewport.play;
      }
      const rec = Coop.players.get(pid);
      if (rec?.play) return rec.play;
    }
    return (typeof Viewport !== 'undefined' && Viewport.play) ? Viewport.play : null;
  }

  function _getConnectedPlayers(lvlId) {
    const out = [];
    if (typeof Coop !== 'undefined' && Coop.active && Coop.players) {
      Coop.players.forEach((rec, id) => {
        if (!rec?.connected) return;
        if (lvlId && rec.levelId && rec.levelId !== lvlId) return;
        const play = _getPlayerPlay(id);
        if (play) out.push({ id, name: rec.name || id, rec, play });
      });
      if (out.length === 0 && lvlId) {
        Coop.players.forEach((rec, id) => {
          if (!rec?.connected) return;
          const play = _getPlayerPlay(id);
          if (play) out.push({ id, name: rec.name || id, rec, play });
        });
      }
    } else if (typeof Viewport !== 'undefined' && Viewport.play) {
      out.push({ id: 'host', name: 'Игрок', rec: null, play: Viewport.play });
    }
    return out;
  }

  function _getMinDistToPlayers(x, y, lvlId) {
    const list = _getConnectedPlayers(lvlId);
    if (!list.length) return null;
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < list.length; i++) {
      const p = list[i].play;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = list[i];
      }
    }
    return best ? { dist: bestDist, entry: best } : null;
  }

  function _freezeAllPlayers() {
    const list = _getConnectedPlayers(null);
    for (let i = 0; i < list.length; i++) {
      const pl = list[i].play;
      pl.controlsEnabled = false;
      pl.vx = 0; pl.vy = 0; pl._iceVx = 0; pl._iceVy = 0;
      pl.moveTarget = null;
      pl.keys = {};
      if (pl.walkSound) { try { pl.walkSound.stop(); } catch (_) {} }
    }
  }

  function _unfreezeAllPlayers(slowMap) {
    const list = _getConnectedPlayers(null);
    for (let i = 0; i < list.length; i++) {
      const { id, play: pl } = list[i];
      pl.controlsEnabled = true;
      if (slowMap && slowMap.has(id)) {
        const entry = slowMap.get(id);
        if (entry && entry.savedSpeed !== undefined) pl.speed = entry.savedSpeed;
        slowMap.delete(id);
      }
    }
  }

  function _num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function _unwrapLua(obj) {
    if (!obj || typeof obj !== 'object') return {};
    if (obj.__isLuaTable) {
      const out = {};
      if (Array.isArray(obj.__seq)) {
        for (let i = 0; i < obj.__seq.length; i++) out[i + 1] = obj.__seq[i];
      }
      if (obj.__map) {
        for (const [k, v] of Object.entries(obj.__map)) out[k] = v;
      }
      return out;
    }
    return obj;
  }

  function _unwrapArray(val) {
    if (!val) return [];
    if (Array.isArray(val)) return val.slice();
    if (val.__isLuaTable) {
      const out = [];
      if (Array.isArray(val.__seq)) {
        for (let i = 0; i < val.__seq.length; i++) {
          if (val.__seq[i] !== undefined && val.__seq[i] !== null) out.push(val.__seq[i]);
        }
      }
      if (val.__map) {
        const keys = Object.keys(val.__map)
          .filter(k => /^\d+$/.test(k))
          .sort((a, b) => Number(a) - Number(b));
        for (const k of keys) {
          if (val.__map[k] !== undefined && val.__map[k] !== null) out.push(val.__map[k]);
        }
      }
      return out;
    }
    return [];
  }

  function _resolveObj(ref) {
    if (!ref) return null;
    if (typeof ref === 'object') {
      if (ref.id && typeof Level !== 'undefined' && Level.getObject) {
        return Level.getObject(ref.id) || ref;
      }
      if (typeof ref.x === 'number' && typeof ref.y === 'number') return ref;
      if (ref.name) ref = ref.name;
    }
    if (typeof ref === 'string' && typeof Level !== 'undefined' && Array.isArray(Level.data?.objects)) {
      const objs = Level.data.objects;
      return objs.find(o => o.id === ref)
        || objs.find(o => o.name === ref && o.type !== 'script')
        || objs.find(o => o.name === ref)
        || null;
    }
    return null;
  }

  function _getFirstLevelName() {
    if (typeof Level === 'undefined') return null;
    const lvls = Level.data?.levels;
    if (lvls && typeof lvls === 'object' && !Array.isArray(lvls)) {
      const startId = Level.data?.startLevelId;
      if (startId && lvls[startId]) return lvls[startId].name || startId;
      const all = Object.values(lvls).filter(Boolean);
      if (all.length) {
        const mainLvl = all.find(l => {
          const nm = String(l.name || '').trim().toLowerCase();
          return nm === 'main' || nm === 'main level';
        });
        const pick = mainLvl || all[0];
        return pick.name || pick.id || null;
      }
    }
    if (Array.isArray(lvls) && lvls.length) return lvls[0].name || lvls[0].id || null;
    return Level.getCurrentLevel?.()?.name || null;
  }

  function _resolveAudioAsset(ref) {
    if (!ref || typeof Level === 'undefined' || !Level.data?.audio) return null;
    if (typeof ScriptEngine !== 'undefined' && typeof ScriptEngine._resolveAudioAsset === 'function') {
      return ScriptEngine._resolveAudioAsset(ref);
    }
    const dict = Level.data.audio;
    if (dict[ref]) return dict[ref];
    const list = Object.values(dict);
    const exact = list.find(a => a && (a.id === ref || a.name === ref));
    if (exact) return exact;
    const lower = String(ref).toLowerCase();
    return list.find(a => a && a.name && a.name.toLowerCase() === lower) || null;
  }

  function _playAudioRef(soundRef, vol = 1, rateOverride = null) {
    if (!soundRef) return false;
    let ref = soundRef;
    let v = _num(vol, 1);
    let rate = rateOverride;
    if (typeof soundRef === 'object') {
      const o = _unwrapLua(soundRef);
      ref = o.id || o.name || o.sound || null;
      if (o.volume !== undefined) v = _num(o.volume, v);
      if (o.rate !== undefined) rate = _num(o.rate, null);
    }
    const asset = _resolveAudioAsset(ref);
    if (!asset?.dataUrl || typeof Howl === 'undefined') return false;
    const catMul = (typeof GameMenu !== 'undefined' && GameMenu.getAudioVolumeMultiplier)
      ? GameMenu.getAudioVolumeMultiplier(asset) : 1;
    const effVol = Math.max(0, Math.min(1, (asset.volume ?? 1) * v * catMul));
    if (effVol <= 0.001) return true;
    const h = new Howl({
      src: [asset.dataUrl],
      volume: effVol,
      rate: rate !== null && Number.isFinite(rate) ? Math.max(0.25, Math.min(3, rate)) : (asset.playbackRate || 1)
    });
    h.once('end', () => { try { h.unload(); } catch (_) {} });
    h.play();
    return true;
  }

  function _emitSoot(x, y, count, opts = {}) {
    if (typeof VFX === 'undefined' || typeof VFX._spawnParticle !== 'function') return;
    const spread = _num(opts.spread, 10);
    const speed = _num(opts.speed, 65);
    const emberChance = _num(opts.emberChance, 0.22);
    const sizeBase = _num(opts.size, 3.2);
    const lifeBase = _num(opts.life, 0.55);
    const upward = _num(opts.upward, 32);
    const gravity = _num(opts.gravity, 95);
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.9);
      const isEmber = Math.random() < emberChance;
      const col = isEmber
        ? (Math.random() < 0.5 ? '#fb923c' : '#facc15')
        : (Math.random() < 0.55 ? '#0b0d12' : (Math.random() < 0.6 ? '#1f2430' : '#333947'));
      VFX._spawnParticle({
        x: x + (Math.random() - 0.5) * spread * 2,
        y: y + (Math.random() - 0.5) * spread * 2,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - upward * Math.random(),
        drag: isEmber ? 2.4 : 3.2,
        gravity: isEmber ? -20 : gravity,
        size: isEmber ? Math.max(1.8, sizeBase * 0.6) : sizeBase * (0.7 + Math.random() * 0.85),
        grow: isEmber ? -0.45 : 0.35,
        alpha: isEmber ? 0.95 : 0.88,
        color: col,
        age: 0,
        life: lifeBase * (0.65 + Math.random() * 0.65)
      });
    }
  }

  function _easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function _easeOutExpo(t) {
    return t >= 1 ? 1 : 1 - Math.pow(2, -9 * t);
  }

  function _easeOutSmooth(t) {
    return t >= 1 ? 1 : 1 - Math.pow(1 - t, 2.2);
  }

  function _formatTime(sec) {
    const total = Math.max(0, Math.floor(_num(sec, 0)));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function _ensureDom() {
    if (_domRoot) return _domRoot;
    const host = document.getElementById('viewport-wrap') || document.body;
    const root = document.createElement('div');
    root.id = 'ce-root';
    root.className = 'ce-root';
    root.innerHTML = `
      <div class="ce-flash" style="opacity:0"></div>
      <div class="ce-struggle hidden">
        <div class="ce-struggle-ring">
          <div class="ce-struggle-head">ПРОБЕЛ</div>
          <div class="ce-struggle-body">
            <div class="ce-struggle-track"><div class="ce-struggle-fill"></div></div>
          </div>
        </div>
      </div>
      <div class="ce-true-ending hidden" role="dialog" aria-modal="true"></div>
      <div class="ce-choice-overlay hidden" role="dialog" aria-modal="true"></div>
      <div class="ce-ending-overlay hidden" role="dialog" aria-modal="true"></div>
      <canvas class="ce-iris-canvas hidden"></canvas>
    `;
    ['mousedown', 'mouseup', 'click', 'wheel', 'touchstart', 'pointerdown'].forEach(ev => {
      root.addEventListener(ev, e => {
        if (e.target.closest('.ce-true-ending:not(.hidden), .ce-choice-overlay:not(.hidden), .ce-ending-overlay:not(.hidden), .ce-iris-canvas:not(.hidden)')) {
          e.stopPropagation();
        }
      });
    });
    host.appendChild(root);
    _domRoot = root;
    _flashEl = root.querySelector('.ce-flash');
    _struggleEl = root.querySelector('.ce-struggle');
    _struggleFill = root.querySelector('.ce-struggle-fill');
    if (_struggleEl) {
      _struggleEl.addEventListener('pointerdown', (e) => {
        if (!_bossState || _bossState.phase !== 'struggle') return;
        if (_isCoopMulti() && _bossState.targetPlayerId && Coop.activePlayerId !== _bossState.targetPlayerId) return;
        e.preventDefault();
        e.stopPropagation();
        CoalEvents._onBossStruggleTap();
      });
    }
    _trueEndEl = root.querySelector('.ce-true-ending');
    _choiceEl = root.querySelector('.ce-choice-overlay');
    _endingEl = root.querySelector('.ce-ending-overlay');
    _irisCanvas = root.querySelector('.ce-iris-canvas');
    return root;
  }

  function _clearIris() {
    if (_irisRaf) { cancelAnimationFrame(_irisRaf); _irisRaf = 0; }
    if (_irisCanvas) { _irisCanvas.classList.add('hidden'); }
  }

  function _drawIrisFrame(radius) {
    if (!_irisCanvas) return;
    const w = window.innerWidth || document.documentElement.clientWidth || 1280;
    const h = window.innerHeight || document.documentElement.clientHeight || 720;
    if (_irisCanvas.width !== w || _irisCanvas.height !== h) {
      _irisCanvas.width = w;
      _irisCanvas.height = h;
    }
    const ctx = _irisCanvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    if (radius > 0.5) {
      ctx.arc(w * 0.5, h * 0.5, radius, 0, Math.PI * 2, true);
    }
    ctx.fill();
  }

  function _playIrisRestart(targetLevel, opts = {}) {
    _ensureDom();
    _clearIris();
    const w = window.innerWidth || document.documentElement.clientWidth || 1280;
    const h = window.innerHeight || document.documentElement.clientHeight || 720;
    const maxR = Math.hypot(w, h) * 0.65;
    const closeMs = 820;
    const holdMs = 460;
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    let restarted = false;

    _irisCanvas.classList.remove('hidden');
    _drawIrisFrame(maxR);

    const step = () => {
      const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const elapsed = now - t0;
      if (elapsed < closeMs) {
        const u = Math.max(0, Math.min(1, elapsed / closeMs));
        _drawIrisFrame(maxR * (1 - u));
        _irisRaf = requestAnimationFrame(step);
        return;
      }
      _drawIrisFrame(0);
      if (elapsed < closeMs + holdMs) {
        _irisRaf = requestAnimationFrame(step);
        return;
      }
      if (!restarted) {
        restarted = true;
        // Under pure black cover, clear ending overlays and restart playtest from scratch on initial level
        if (_endingEl) { _endingEl.classList.add('hidden'); _endingEl.innerHTML = ''; }
        if (_trueEndEl) { _trueEndEl.classList.add('hidden'); _trueEndEl.innerHTML = ''; }
        _setBars(false, 0.1);
        _bossState = null;
        if (typeof opts.onContinue === 'function') {
          try { opts.onContinue(); } catch (_) {}
        }
        if (typeof Viewport !== 'undefined' && typeof Viewport.restartPlayFromStart === 'function') {
          Viewport.restartPlayFromStart(targetLevel, { keepIris: true, openIris: true });
        } else if (targetLevel && typeof Viewport !== 'undefined' && typeof Viewport.startLevelTransition === 'function') {
          Viewport.startLevelTransition(targetLevel, false);
        }
        // Keep black cover for one frame so the first drawn frame behind it is the fresh start level under radius=0
        _irisRaf = requestAnimationFrame(() => _clearIris());
      }
    };
    _irisRaf = requestAnimationFrame(step);
  }

  function _clearTrueEndTimers() {
    for (let i = 0; i < _trueEndTimers.length; i++) {
      clearTimeout(_trueEndTimers[i]);
    }
    _trueEndTimers = [];
  }

  function _setFlashAlpha(color, alpha) {
    _ensureDom();
    _flashEl.style.background = color || '#ffffff';
    _flashEl.style.opacity = String(Math.max(0, Math.min(1, alpha)));
  }

  function _setBars(enabled, duration = 0.45) {
    if (typeof Viewport === 'undefined' || !Viewport.camCutscene) return;
    const cs = Viewport.camCutscene;
    cs.barsEnabled = !!enabled;
    cs.manualBars = !!enabled;
    cs.manualBarDur = Math.max(0.12, _num(duration, 0.45));
  }

  function _resolveDoorTarget(obj, targetVal, slideVal, defaultSlide, forceSlideWhenClosed) {
    if (targetVal !== undefined && targetVal !== null && Number.isFinite(Number(targetVal))) {
      return Number(targetVal);
    }
    if (slideVal !== undefined && slideVal !== null && Number.isFinite(Number(slideVal))) {
      const sv = Number(slideVal);
      const orig = obj._ceOrigCoord;
      // If user passed an inspector world coordinate (closer to current pos than to 0), treat it as absolute target
      if (Math.abs(sv) >= 120 && Math.abs(sv - orig) < Math.abs(sv)) {
        return sv;
      }
      if (forceSlideWhenClosed) return orig + sv;
      return orig + sv;
    }
    return defaultSlide !== undefined ? obj._ceOrigCoord + defaultSlide : obj._ceOrigCoord;
  }

  function _matchesDoorFilter(obj, role, filter) {
    if (!filter) return true;
    if (filter === 'in' || filter === 'out') return role === filter;
    if (typeof filter === 'string') {
      return obj?.id === filter || obj?.name === filter || role === filter;
    }
    if (typeof filter === 'object') {
      return obj?.id === filter.id || obj?.name === filter.name;
    }
    return false;
  }

  function _resolveDoorSound(open, role, opts = {}) {
    if (opts.sound !== undefined && opts.sound !== null) {
      return {
        sound: opts.sound || null,
        volume: _num(opts.soundVolume ?? opts.volume, 1)
      };
    }
    if (role === 'in') {
      const snd = open
        ? (opts.openSound ?? _doorSoundConfig.doorInOpenSound ?? _doorSoundConfig.doorInSound ?? _doorSoundConfig.openSound)
        : (opts.closeSound ?? _doorSoundConfig.doorInCloseSound ?? _doorSoundConfig.doorInSound ?? _doorSoundConfig.closeSound);
      const vol = _num(opts.soundVolume ?? opts.volume, open ? (_doorSoundConfig.doorInVolume ?? _doorSoundConfig.openVolume) : (_doorSoundConfig.doorInVolume ?? _doorSoundConfig.closeVolume));
      return { sound: snd || null, volume: vol };
    }
    if (role === 'out') {
      const snd = open
        ? (opts.openSound ?? _doorSoundConfig.doorOutOpenSound ?? _doorSoundConfig.doorOutSound ?? _doorSoundConfig.openSound)
        : (opts.closeSound ?? _doorSoundConfig.doorOutCloseSound ?? _doorSoundConfig.doorOutSound ?? _doorSoundConfig.closeSound);
      const vol = _num(opts.soundVolume ?? opts.volume, open ? (_doorSoundConfig.doorOutVolume ?? _doorSoundConfig.openVolume) : (_doorSoundConfig.doorOutVolume ?? _doorSoundConfig.closeVolume));
      return { sound: snd || null, volume: vol };
    }
    const snd = open
      ? (opts.openSound ?? _doorSoundConfig.openSound)
      : (opts.closeSound ?? _doorSoundConfig.closeSound);
    const vol = _num(opts.soundVolume ?? opts.volume, open ? _doorSoundConfig.openVolume : _doorSoundConfig.closeVolume);
    return { sound: snd || null, volume: vol };
  }

  function _fireDoorTransition(obj, open, role = 'door', opts = {}, playSnd = true) {
    if (!obj) return;
    const prev = _doorStates.get(obj.id);
    const effectiveRole = (role && role !== 'door') ? role : (prev?.role || 'door');
    _doorStates.set(obj.id, { open: !!open, role: effectiveRole, name: obj.name || '', id: obj.id });

    if (playSnd && opts.silent !== true) {
      const sc = _resolveDoorSound(open, effectiveRole, opts);
      if (sc.sound) _playAudioRef(sc.sound, sc.volume);
    }

    const cbList = open ? _doorOpenCallbacks : _doorCloseCallbacks;
    for (let i = 0; i < cbList.length; i++) {
      const item = cbList[i];
      if (!item || typeof item.fn !== 'function') continue;
      if (!_matchesDoorFilter(obj, effectiveRole, item.filter)) continue;
      try { item.fn(obj.name || '', obj, effectiveRole); } catch (_) {}
    }

    if (open && _bossState) {
      if (effectiveRole === 'in' && typeof _bossState.onDoorInOpened === 'function') {
        try { _bossState.onDoorInOpened(obj); } catch (_) {}
      }
      if (effectiveRole === 'out' && typeof _bossState.onDoorOutOpened === 'function') {
        try { _bossState.onDoorOutOpened(obj); } catch (_) {}
      }
      if (typeof _bossState.onDoorOpen === 'function') {
        try { _bossState.onDoorOpen(obj.name || '', obj, effectiveRole); } catch (_) {}
      }
    } else if (!open && _bossState) {
      if (effectiveRole === 'in' && typeof _bossState.onDoorInClosed === 'function') {
        try { _bossState.onDoorInClosed(obj); } catch (_) {}
      }
      if (effectiveRole === 'out' && typeof _bossState.onDoorOutClosed === 'function') {
        try { _bossState.onDoorOutClosed(obj); } catch (_) {}
      }
      if (typeof _bossState.onDoorClose === 'function') {
        try { _bossState.onDoorClose(obj.name || '', obj, effectiveRole); } catch (_) {}
      }
    }

    for (let i = _doorWaiters.length - 1; i >= 0; i--) {
      const w = _doorWaiters[i];
      if (w.targetOpen === !!open && _matchesDoorFilter(obj, effectiveRole, w.filter)) {
        _doorWaiters.splice(i, 1);
        w.resolve(obj);
      }
    }
  }

  function _setDoorOpen(doorRef, open, opts = {}) {
    const obj = _resolveObj(doorRef);
    if (!obj) return false;
    if (obj._ceOrigY === undefined) {
      obj._ceOrigY = obj.y;
      obj._ceOrigX = obj.x;
      obj._ceOrigCol = typeof Level !== 'undefined' ? Level.getCollisionMode(obj) : 'simple';
    }
    const role = opts.role || _doorStates.get(obj.id)?.role || 'door';
    const dur = Math.max(0.05, _num(opts.duration, 0.32));
    const startX = obj.x, startY = obj.y;
    const hasExplicitX = opts.targetX !== undefined || opts.slideX !== undefined;
    const hasExplicitY = opts.targetY !== undefined || opts.slideY !== undefined;

    let targetX = obj._ceOrigX;
    let targetY = obj._ceOrigY;
    if (open || opts.forceMove || opts.targetX !== undefined || opts.targetY !== undefined || opts.slideX !== undefined || opts.slideY !== undefined) {
      if (hasExplicitX) {
        targetX = _resolveDoorTarget({ _ceOrigCoord: obj._ceOrigX }, opts.targetX, opts.slideX, 0, true);
      } else if (open) {
        targetX = obj._ceOrigX;
      }
      if (hasExplicitY) {
        targetY = _resolveDoorTarget({ _ceOrigCoord: obj._ceOrigY }, opts.targetY, opts.slideY, -(obj.h || 48), true);
      } else if (open) {
        targetY = obj._ceOrigY - (obj.h || 48);
      }
    }
    if (typeof Level !== 'undefined' && Level.setCollisionMode) {
      Level.setCollisionMode(obj, open ? 'none' : (obj._ceOrigCol === 'none' ? 'simple' : obj._ceOrigCol));
    }
    if (typeof Viewport !== 'undefined') {
      Viewport.markDynamic?.(obj.id);
      Viewport.invalidateScene?.();
    }

    const prevOpen = _doorStates.get(obj.id)?.open;
    const shouldFire = prevOpen !== !!open || opts.forceEvent;
    if (shouldFire) {
      _fireDoorTransition(obj, open, role, opts, true);
    }

    if (opts.instant) {
      obj.x = targetX;
      obj.y = targetY;
      return true;
    }
    const tw = {
      t: 0, dur,
      step(dt) {
        this.t += dt;
        const u = Math.min(1, this.t / this.dur);
        const e = _easeInOutCubic(u);
        obj.x = startX + (targetX - startX) * e;
        obj.y = startY + (targetY - startY) * e;
        if (typeof Viewport !== 'undefined') Viewport.markDynamic?.(obj.id);
        return u >= 1;
      }
    };
    _activeTweens.add(tw);
    return true;
  }

  function _saveBaseTransform(o) {
    if (!o._ceBase) {
      o._ceBase = { x: o.x, y: o.y, w: o.w, h: o.h, rot: o.rotation || 0 };
    }
    return o._ceBase;
  }

  function _restoreBaseTransform(o) {
    if (!o || !o._ceBase) return;
    o.x = o._ceBase.x;
    o.y = o._ceBase.y;
    o.w = o._ceBase.w;
    o.h = o._ceBase.h;
    o.rotation = o._ceBase.rot;
    delete o._ceBase;
  }

  // Organic multi-frequency harmonic tremor (not cheap linear random noise)
  function _startTremble(obj, opts = {}) {
    if (!obj) return { stop() {}, done: Promise.resolve() };
    const base = _saveBaseTransform(obj);
    const dur = Math.max(0.1, _num(opts.duration, 2.8));
    const startAmp = _num(opts.startAmp, 0.4);
    const endAmp = _num(opts.endAmp, 5.2);
    const rotAmp = _num(opts.rotAmp, 14);
    const pulseAmp = _num(opts.pulseAmp, 0.16);
    const infinite = !!opts.infinite;
    const sparkRate = _num(opts.sparkRate, 16);
    const p1 = Math.random() * Math.PI * 2;
    const p2 = Math.random() * Math.PI * 2;
    const p3 = Math.random() * Math.PI * 2;
    let resolveDone = null;
    const done = new Promise(res => { resolveDone = res; });

    const tr = {
      obj,
      t: 0,
      dur,
      infinite,
      stopped: false,
      sparkAcc: 0,
      step(dt) {
        if (this.stopped || !this.obj) return true;
        this.t += dt;
        const u = this.infinite ? 1 : Math.min(1, this.t / this.dur);
        const ramp = this.infinite ? 0.8 : (u * u * (0.45 + 0.55 * u));
        const amp = startAmp + (endAmp - startAmp) * ramp;
        const freq = 14 + 34 * ramp;
        const tt = this.t;

        // Multi-harmonic Lissajous burst displacement
        const burst = 0.72 + 0.28 * Math.sin(tt * 9.3 + p3) * Math.sin(tt * 23.1 + p1);
        const ox = (Math.sin(tt * freq + p1) * 0.62 + Math.sin(tt * freq * 2.13 + p2) * 0.38) * amp * burst;
        const oy = (Math.cos(tt * freq * 1.17 + p2) * 0.58 + Math.sin(tt * freq * 2.67 + p3) * 0.42) * amp * burst;
        const rot = (Math.sin(tt * freq * 0.83 + p1) * 0.7 + Math.cos(tt * freq * 1.9 + p2) * 0.3) * rotAmp * ramp;

        // Breathing / bursting elastic squash-stretch
        const pulse = Math.sin(tt * (6.5 + 14 * ramp) + p2) * pulseAmp * ramp;
        const kick = Math.pow(Math.max(0, Math.sin(tt * 5.2 + p1)), 8) * pulseAmp * 0.85 * ramp;
        const sx = 1 + pulse + kick;
        const sy = 1 - pulse * 0.72 + kick * 0.5;

        this.obj.x = base.x + ox;
        this.obj.y = base.y + oy;
        this.obj.rotation = base.rot + rot;
        this.obj.w = Math.max(4, base.w * sx);
        this.obj.h = Math.max(4, base.h * sy);
        if (typeof Viewport !== 'undefined') Viewport.markDynamic?.(this.obj.id);

        this.sparkAcc += sparkRate * (0.25 + 1.35 * ramp) * dt;
        while (this.sparkAcc >= 1) {
          this.sparkAcc -= 1;
          _emitSoot(base.x, base.y, 1, {
            spread: Math.max(6, Math.max(base.w, base.h) * 0.35),
            speed: 35 + 85 * ramp,
            emberChance: 0.25 + 0.35 * ramp,
            size: 2.6 + 1.6 * ramp,
            life: 0.38 + 0.25 * Math.random(),
            upward: 28 + 30 * ramp,
            gravity: 65
          });
        }

        if (!this.infinite && u >= 1) {
          if (opts.restore !== false) _restoreBaseTransform(this.obj);
          return true;
        }
        return false;
      },
      stop(restore = true) {
        this.stopped = true;
        if (restore) _restoreBaseTransform(this.obj);
        _activeTrembles.delete(this);
        if (resolveDone) { resolveDone(); resolveDone = null; }
      }
    };
    _activeTrembles.add(tr);
    return {
      stop: (restore = true) => tr.stop(restore),
      done
    };
  }

  function _flash(color = '#ffffff', fromAlpha = 0, toAlpha = 1, duration = 0.5, ease = 'inOut', hold = 0) {
    _ensureDom();
    const dur = Math.max(0.05, _num(duration, 0.5));
    const holdDur = Math.max(0, _num(hold, 0));
    return new Promise(resolve => {
      _flashAnim = {
        color,
        from: fromAlpha,
        to: toAlpha,
        t: 0,
        hold: holdDur,
        dur,
        ease,
        resolve
      };
      _setFlashAlpha(color, fromAlpha);
    });
  }

  function _clearAll(keepFlash = false, keepIris = false) {
    _clearTrueEndTimers();
    _clearVoteTimer();
    if (!keepIris) _clearIris();
    _activeTweens.clear();
    _activeWatchers.clear();
    _doorWatchers.clear();
    _doorStates.clear();
    _doorOpenCallbacks.length = 0;
    _doorCloseCallbacks.length = 0;
    _doorWaiters.length = 0;
    _bubbles.length = 0;
    for (const tr of _activeTrembles) {
      try { _restoreBaseTransform(tr.obj); } catch (_) {}
    }
    _activeTrembles.clear();
    for (const ch of _activeChases) ch.stopped = true;
    _activeChases.clear();
    _bossState = null;
    if (!keepFlash) {
      _flashAnim = null;
      _pendingWhiteFadeOut = null;
      if (_flashEl) _flashEl.style.opacity = '0';
    }
    if (_struggleEl) {
      _struggleEl.classList.add('hidden');
      _struggleEl.classList.remove('coop-half-left', 'coop-half-right');
    }
    if (_trueEndEl) { _trueEndEl.classList.add('hidden'); _trueEndEl.innerHTML = ''; }
    if (_choiceEl) {
      _choiceEl.classList.add('hidden');
      _choiceEl.classList.remove('is-coop-vote');
      _choiceEl.innerHTML = '';
    }
    if (_endingEl) { _endingEl.classList.add('hidden'); _endingEl.innerHTML = ''; }
    if (typeof Viewport !== 'undefined' && Viewport.camCutscene) {
      Viewport.camCutscene.manualBars = false;
    }
  }

  const CoalEvents = {
    reset(keepIris = false) {
      _clearAll(false, !!keepIris);
    },

    beforeLevelSwitch() {
      // Clear previous level objects/watchers BEFORE the new level's scripts run,
      // so chases started on the new level are NEVER wiped!
      const fade = _pendingWhiteFadeOut;
      _clearAll(!!fade);
      if (fade) {
        const baseSpd = (typeof Level !== 'undefined' && Level.data?.player?.walkSpeed) || 185;
        const applyMults = (pl) => {
          if (!pl) return;
          if (fade.speedMult && fade.speedMult !== 1) {
            pl.speed = Math.round(baseSpd * fade.speedMult);
          }
          if (fade.jumpMult && fade.jumpMult !== 1) {
            pl.jumpMultiplier = (pl.jumpMultiplier || 1) * fade.jumpMult;
          }
          pl.controlsEnabled = true;
        };
        if (typeof Coop !== 'undefined' && Coop.active && Coop.players) {
          Coop.players.forEach(rec => {
            if (rec?.connected && rec.play) applyMults(rec.play);
          });
        } else {
          const p = (typeof Viewport !== 'undefined' && Viewport.play) ? Viewport.play : null;
          applyMults(p);
        }
      }
    },

    onLevelSwitched() {
      const fade = _pendingWhiteFadeOut;
      _pendingWhiteFadeOut = null;
      if (fade) {
        _setFlashAlpha(fade.color || '#ffffff', 1);
        _flash(fade.color || '#ffffff', 1, 0, fade.duration || 1.45, 'smoothOut', fade.hold ?? 0.22);
      }
    },

    isChoiceOrEndingOpen() {
      return !!(
        (_trueEndEl && !_trueEndEl.classList.contains('hidden')) ||
        (_choiceEl && !_choiceEl.classList.contains('hidden')) ||
        (_endingEl && !_endingEl.classList.contains('hidden'))
      );
    },

    isBlocking() {
      return this.isChoiceOrEndingOpen();
    },

    onKeyDown(e) {
      if (_bossState && _bossState.phase === 'struggle') {
        if (e.code === 'Space' && !e.repeat) {
          if (_isCoopMulti() && _bossState.targetPlayerId && Coop.activePlayerId !== _bossState.targetPlayerId) {
            return false;
          }
          e.preventDefault();
          e.stopPropagation();
          this._onBossStruggleTap();
          return true;
        }
      }
      return false;
    },

    flash(color = '#ffffff', fromAlpha = 0, toAlpha = 1, duration = 0.5, ease = 'inOut') {
      return _flash(color, fromAlpha, toAlpha, duration, ease);
    },

    setBars(enabled, duration = 0.45) {
      _setBars(enabled, duration);
    },

    openDoor(ref, opts = {}) {
      return _setDoorOpen(ref, true, _unwrapLua(opts));
    },

    closeDoor(ref, opts = {}) {
      return _setDoorOpen(ref, false, _unwrapLua(opts));
    },

    setDoorSound(rawOpts) {
      const o = _unwrapLua(rawOpts);
      if (o.sound !== undefined) {
        _doorSoundConfig.openSound = o.sound || null;
        _doorSoundConfig.closeSound = o.sound || null;
      }
      if (o.openSound !== undefined) _doorSoundConfig.openSound = o.openSound || null;
      if (o.closeSound !== undefined) _doorSoundConfig.closeSound = o.closeSound || null;
      if (o.doorInSound !== undefined) _doorSoundConfig.doorInSound = o.doorInSound || null;
      if (o.doorInOpenSound !== undefined) _doorSoundConfig.doorInOpenSound = o.doorInOpenSound || null;
      if (o.doorInCloseSound !== undefined) _doorSoundConfig.doorInCloseSound = o.doorInCloseSound || null;
      if (o.doorOutSound !== undefined) _doorSoundConfig.doorOutSound = o.doorOutSound || null;
      if (o.doorOutOpenSound !== undefined) _doorSoundConfig.doorOutOpenSound = o.doorOutOpenSound || null;
      if (o.doorOutCloseSound !== undefined) _doorSoundConfig.doorOutCloseSound = o.doorOutCloseSound || null;
      if (o.volume !== undefined) {
        const v = _num(o.volume, 1);
        _doorSoundConfig.openVolume = v;
        _doorSoundConfig.closeVolume = v;
        _doorSoundConfig.doorInVolume = v;
        _doorSoundConfig.doorOutVolume = v;
      }
      if (o.openVolume !== undefined) _doorSoundConfig.openVolume = _num(o.openVolume, 1);
      if (o.closeVolume !== undefined) _doorSoundConfig.closeVolume = _num(o.closeVolume, 1);
      if (o.doorInVolume !== undefined) _doorSoundConfig.doorInVolume = _num(o.doorInVolume, 1);
      if (o.doorOutVolume !== undefined) _doorSoundConfig.doorOutVolume = _num(o.doorOutVolume, 1);
      return true;
    },

    onDoorOpen(fn, filter = null) {
      if (typeof fn !== 'function') return () => {};
      const entry = { fn, filter: filter || null };
      _doorOpenCallbacks.push(entry);
      return () => {
        const idx = _doorOpenCallbacks.indexOf(entry);
        if (idx >= 0) _doorOpenCallbacks.splice(idx, 1);
      };
    },

    onDoorClose(fn, filter = null) {
      if (typeof fn !== 'function') return () => {};
      const entry = { fn, filter: filter || null };
      _doorCloseCallbacks.push(entry);
      return () => {
        const idx = _doorCloseCallbacks.indexOf(entry);
        if (idx >= 0) _doorCloseCallbacks.splice(idx, 1);
      };
    },

    isDoorOpen(doorRef) {
      if (doorRef === 'in' || doorRef === 'out') {
        for (const st of _doorStates.values()) {
          if (st.role === doorRef) return !!st.open;
        }
        return false;
      }
      const obj = _resolveObj(doorRef);
      if (!obj) return false;
      if (_doorStates.has(obj.id)) return !!_doorStates.get(obj.id).open;
      return typeof Level !== 'undefined' ? Level.getCollisionMode(obj) === 'none' : false;
    },

    waitForDoor(doorRef, targetOpen = true) {
      const wantOpen = targetOpen !== false;
      if (this.isDoorOpen(doorRef) === wantOpen) return Promise.resolve(_resolveObj(doorRef));
      return new Promise(resolve => {
        _doorWaiters.push({ filter: doorRef || null, targetOpen: wantOpen, resolve });
      });
    },

    watchDoor(doorRef, rawOpts = {}) {
      const obj = _resolveObj(doorRef);
      if (!obj) return false;
      const o = _unwrapLua(rawOpts);
      const role = o.role || 'door';
      const closedX = _num(o.closedX, obj._ceOrigX !== undefined ? obj._ceOrigX : obj.x);
      const closedY = _num(o.closedY, obj._ceOrigY !== undefined ? obj._ceOrigY : obj.y);
      const threshold = Math.max(2, _num(o.threshold, 6));
      const initialOpen = Math.hypot(obj.x - closedX, obj.y - closedY) > threshold
        || (o.trackCollision !== false && typeof Level !== 'undefined' && Level.getCollisionMode(obj) === 'none');
      _doorStates.set(obj.id, { open: initialOpen, role, name: obj.name || '', id: obj.id });
      _doorWatchers.set(obj.id, {
        obj,
        role,
        closedX,
        closedY,
        threshold,
        trackCollision: o.trackCollision !== false,
        lastOpen: initialOpen,
        opts: o
      });
      return true;
    },

    tremble(ref, opts = {}) {
      const obj = _resolveObj(ref);
      return _startTremble(obj, _unwrapLua(opts));
    },

    emitSoot(refOrX, yOrCount, countOrOpts, maybeOpts) {
      const obj = (typeof refOrX === 'object' || typeof refOrX === 'string') ? _resolveObj(refOrX) : null;
      if (obj) {
        _emitSoot(obj.x, obj.y, _num(yOrCount, 12), _unwrapLua(countOrOpts));
      } else {
        _emitSoot(_num(refOrX, 0), _num(yOrCount, 0), _num(countOrOpts, 12), _unwrapLua(maybeOpts));
      }
    },

    hasScreenOverlays() {
      return _bubbles.length > 0;
    },

    showBubble(targetRef, text, rawOpts = {}) {
      const o = _unwrapLua(rawOpts);
      const target = _resolveObj(targetRef);
      const xFallback = typeof targetRef === 'object' && targetRef && typeof targetRef.x === 'number' ? targetRef.x : null;
      const yFallback = typeof targetRef === 'object' && targetRef && typeof targetRef.y === 'number' ? targetRef.y : null;
      if (!target && (xFallback === null || yFallback === null)) {
        if (typeof ScriptEngine !== 'undefined') ScriptEngine.log(`Bubble.show: target '${targetRef}' not found`, 'warn', 'Bubble');
        return false;
      }
      const key = target?.id || `${xFallback},${yFallback}`;
      if (o.replace !== false) {
        for (let i = _bubbles.length - 1; i >= 0; i--) {
          if (_bubbles[i].key === key) _bubbles.splice(i, 1);
        }
      }
      const cleanText = String(text ?? '');
      const dur = o.duration === undefined ? 3.0 : _num(o.duration, 3.0);
      if (o.sound) _playAudioRef(o.sound, _num(o.soundVolume ?? o.volume, 1));
      _bubbles.push({
        key,
        levelId: (typeof Level !== 'undefined' && Level.data) ? (Level.data.currentLevelId || null) : null,
        target: target || null,
        x: target ? target.x : xFallback,
        y: target ? target.y : yFallback,
        text: cleanText,
        duration: dur <= 0 ? Infinity : Math.max(0.4, dur),
        age: 0,
        closing: false,
        closeAge: 0,
        offsetX: _num(o.offsetX, 0),
        offsetY: _num(o.offsetY, -14),
        maxWidth: Math.max(90, Math.min(340, _num(o.maxWidth, 210))),
        fontSize: Math.max(10, Math.min(20, _num(o.fontSize, 12.5))),
        typewriter: o.typewriter !== false,
        charsPerSec: Math.max(8, _num(o.speed ?? o.charsPerSec, 34)),
        bg: o.bg || 'rgba(18, 20, 26, 0.92)',
        border: o.border || '#475569',
        textColor: o.textColor || '#e2e8f0'
      });
      return true;
    },

    showRandomBubble(targetRef, phrasesRaw, rawOpts = {}) {
      const list = _unwrapArray(phrasesRaw).map(v => String(v ?? '')).filter(Boolean);
      if (!list.length) return '';
      const target = _resolveObj(targetRef);
      const key = target?.id || String(targetRef || 'global');
      let idx = Math.floor(Math.random() * list.length);
      if (list.length >= 2 && _lastBubblePhrase.get(key) === list[idx]) {
        idx = (idx + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
      }
      const chosen = list[idx];
      _lastBubblePhrase.set(key, chosen);
      this.showBubble(targetRef, chosen, rawOpts);
      return chosen;
    },

    hideBubble(targetRef = null) {
      if (!targetRef) {
        for (const b of _bubbles) {
          if (!b.closing) { b.closing = true; b.closeAge = 0; }
        }
        return true;
      }
      const target = _resolveObj(targetRef);
      const key = target?.id || String(targetRef);
      let found = false;
      for (const b of _bubbles) {
        if (b.key === key && !b.closing) {
          b.closing = true;
          b.closeAge = 0;
          found = true;
        }
      }
      return found;
    },

    clearBubbles() {
      _bubbles.length = 0;
    },

    // Beat 1: Approach Coal in dining storage -> freeze -> bars -> organic tremor + zoom + shake -> white flash -> switch level
    startAwakening(rawOpts) {
      const opts = _unwrapLua(rawOpts);
      const coal = _resolveObj(opts.coal || 'Coal');
      if (!coal) {
        if (typeof ScriptEngine !== 'undefined') ScriptEngine.log('CoalEvent.startAwakening: coal sprite not found', 'warn', 'CoalEvent');
        return false;
      }
      const radius = Math.max(16, _num(opts.radius, 110));
      const targetLevel = String(opts.targetLevel || 'Погоня');
      const speedMult = _num(opts.speedMult, 1.18);
      const jumpMult = _num(opts.jumpMult, 1.10);
      const duration = Math.max(1.2, _num(opts.duration, 3.6));
      const zoomIn = _num(opts.zoomIn, 2.35);
      const flashFadeOut = Math.max(0.35, _num(opts.flashFadeOut, 1.45));
      const flashHold = Math.max(0, _num(opts.flashHold, 0.22));

      const coalLvlId = (typeof Level !== 'undefined' && Level.data) ? (Level.data.currentLevelId || null) : null;
      const getAllPlayers = (onlySameLevel = false) => {
        const list = [];
        if (typeof Coop !== 'undefined' && Coop.active && Coop.players) {
          Coop.players.forEach((rec) => {
            if (!rec?.connected || !rec.play) return;
            if (onlySameLevel && coalLvlId && rec.levelId && rec.levelId !== coalLvlId) return;
            list.push({ rec, play: rec.play });
          });
        } else {
          const p = (typeof Viewport !== 'undefined' && Viewport.play) ? Viewport.play : null;
          if (p) list.push({ rec: null, play: p });
        }
        return list;
      };

      const triggerCutscene = () => {
        const allPlayers = getAllPlayers(false);
        if (!allPlayers.length) return;
        const camTargets = [];
        for (let i = 0; i < allPlayers.length; i++) {
          const { rec, play: p } = allPlayers[i];
          p.controlsEnabled = false;
          p.vx = 0; p.vy = 0; p._iceVx = 0; p._iceVy = 0;
          p.moveTarget = null;
          p.keys = {};
          if (p.walkSound) { try { p.walkSound.stop(); } catch (_) {} }
          const sameLvl = !coalLvlId || !rec || !rec.levelId || rec.levelId === coalLvlId;
          if (sameLvl) {
            if (p.camFollow !== undefined) p.camFollow = false;
            camTargets.push({ play: p, startCamX: p.camX, startCamY: p.camY, startZoom: p.zoom });
          }
        }

        _setBars(true, 0.55);
        const base = _saveBaseTransform(coal);
        const tr = _startTremble(coal, {
          duration: duration + 0.4,
          startAmp: 0.4,
          endAmp: 6.2,
          rotAmp: 18,
          pulseAmp: 0.22,
          sparkRate: 24,
          restore: false
        });

        let shakeStarted = false;
        let flashStarted = false;
        let done = false;
        const startX = base.x, startY = base.y;
        const tw = {
          t: 0,
          dur: duration,
          step(dt) {
            if (done) return true;
            this.t += dt;
            const u = Math.min(1, this.t / this.dur);
            const e = _easeInOutCubic(u);
            for (let i = 0; i < allPlayers.length; i++) {
              const p = allPlayers[i].play;
              p.controlsEnabled = false;
              p.vx = 0; p.vy = 0; p._iceVx = 0; p._iceVy = 0;
              p.moveTarget = null;
              if (p.keys) { for (const k in p.keys) p.keys[k] = false; }
            }
            for (let i = 0; i < camTargets.length; i++) {
              const ct = camTargets[i];
              ct.play.camX = ct.startCamX + (startX - ct.startCamX) * e;
              ct.play.camY = ct.startCamY + (startY - ct.startCamY) * e;
              ct.play.zoom = ct.startZoom + (Math.max(ct.startZoom + 0.35, zoomIn) - ct.startZoom) * e;
            }

            if (!shakeStarted && u >= 0.42) {
              shakeStarted = true;
              if (typeof VFX !== 'undefined' && VFX.shakeCamera) {
                VFX.shakeCamera(duration * 0.38, 7.5, duration * 0.22, 0.25);
              }
            }
            if (!flashStarted && u >= 0.68) {
              flashStarted = true;
              _flash('#ffffff', 0, 1, duration * 0.32, 'inCubic').then(() => {
                if (done) return;
                done = true;
                tr.stop(true);
                _setBars(false, 0.12);
                if (typeof opts.onBeforeSwitch === 'function') {
                  try { opts.onBeforeSwitch(); } catch (_) {}
                }
                _pendingWhiteFadeOut = {
                  color: '#ffffff',
                  duration: flashFadeOut,
                  hold: flashHold,
                  speedMult,
                  jumpMult
                };
                if (typeof Viewport !== 'undefined' && typeof Viewport._performLevelSwitch === 'function') {
                  const res = Viewport._performLevelSwitch(targetLevel, false, false);
                  if (!res) {
                    _pendingWhiteFadeOut = null;
                    for (let i = 0; i < allPlayers.length; i++) allPlayers[i].play.controlsEnabled = true;
                    _flash('#ffffff', 1, 0, 1.1, 'smoothOut', 0.15);
                  }
                }
              });
            }
            return u >= 1 && done;
          }
        };
        _activeTweens.add(tw);
      };

      if (opts.immediate) {
        triggerCutscene();
        return true;
      }

      const watcher = {
        triggered: false,
        step() {
          if (this.triggered) return true;
          const levelPlayers = getAllPlayers(true);
          for (let i = 0; i < levelPlayers.length; i++) {
            const p = levelPlayers[i].play;
            const dist = Math.hypot(p.x - coal.x, p.y - coal.y);
            if (dist <= radius) {
              this.triggered = true;
              triggerCutscene();
              return true;
            }
          }
          return false;
        }
      };
      _activeWatchers.add(watcher);
      return true;
    },

    // Beat 2: Living, chaotic waypoint flying + elevator sync
    createChase(coalRef, rawOpts) {
      const coal = _resolveObj(coalRef || 'Coal');
      const opts = _unwrapLua(rawOpts);
      if (!coal) {
        if (typeof ScriptEngine !== 'undefined') ScriptEngine.log('CoalEvent.createChase: coal sprite not found', 'warn', 'CoalEvent');
        return null;
      }
      const chaseLvlId = (typeof Level !== 'undefined' && Level.data?.currentLevelId) || null;
      const ch = {
        coal,
        levelId: chaseLvlId,
        stopped: false,
        mode: 'idle', // 'idle' | 'waypoints' | 'elevator'
        waypoints: [],
        wpIdx: 0,
        speed: _num(opts.speed, 240),
        waitDist: _num(opts.waitDist, 320),
        resumeDist: _num(opts.resumeDist, 230),
        waiting: false,
        chaosAmp: _num(opts.chaosAmp, 16),
        flipChance: _num(opts.flipChance, 0.85),
        spinRate: _num(opts.spinRate, 0),
        trailAcc: 0,
        time: Math.random() * 100,
        baseRot: coal.rotation || 0,
        elevator: null,
        elevOffsetX: 0,
        elevOffsetY: 0,
        elevTargetY: null,
        elevSpeed: 320,
        onDone: null,

        flyWaypoints(wpRefs, wOpts) {
          const wo = _unwrapLua(wOpts);
          const list = _unwrapArray(wpRefs).map(_resolveObj).filter(Boolean);
          if (!list.length) return Promise.resolve(false);
          this.elevator = null;
          this.mode = 'waypoints';
          this.waypoints = list;
          this.wpIdx = 0;
          this.waiting = false;
          if (wo.speed !== undefined) this.speed = _num(wo.speed, this.speed);
          if (wo.waitDist !== undefined) this.waitDist = _num(wo.waitDist, this.waitDist);
          if (wo.resumeDist !== undefined) this.resumeDist = _num(wo.resumeDist, this.resumeDist);
          if (wo.chaosAmp !== undefined) this.chaosAmp = _num(wo.chaosAmp, this.chaosAmp);
          return new Promise(resolve => { this.onDone = resolve; });
        },

        // Fly into elevator window, lock tightly to elevator frame, ride quickly down/up
        rideElevator(elevRef, eOpts) {
          const eo = _unwrapLua(eOpts);
          const elev = _resolveObj(elevRef);
          if (!elev) return Promise.resolve(false);
          const offX = _num(eo.offsetX, 0);
          const offY = _num(eo.offsetY, 0);
          const entrySpeed = _num(eo.entrySpeed, 300);
          const moveY = eo.moveToY !== undefined ? _num(eo.moveToY, null) : null;
          const elevSpeed = _num(eo.speed, 380);
          const waitForExitNear = eo.waitForPlayerNear !== undefined ? _num(eo.waitForPlayerNear, 0) : 0;

          return new Promise(resolve => {
            this.mode = 'elevator';
            this.elevator = elev;
            this.elevOffsetX = offX;
            this.elevOffsetY = offY;
            this.elevPhase = 'enter';
            this.elevEntrySpd = entrySpeed;
            this.elevTargetY = moveY;
            this.elevSpeed = elevSpeed;
            this.elevWaitDist = waitForExitNear;
            this.onDone = resolve;
          });
        },

        detach() {
          this.elevator = null;
          this.mode = 'idle';
        },

        stop() {
          this.stopped = true;
          this.elevator = null;
          _activeChases.delete(this);
        },

        step(dt) {
          if (this.stopped || !this.coal) return true;
          this.time += dt;
          const t = this.time;
          const c = this.coal;
          const nearest = _getMinDistToPlayers(c.x, c.y, this.levelId);

          // Subtle soot/ember trail
          if (this.mode !== 'idle') {
            this.trailAcc += (this.waiting ? 6 : 16) * dt;
            while (this.trailAcc >= 1) {
              this.trailAcc -= 1;
              _emitSoot(c.x, c.y, 1, {
                spread: 6,
                speed: 24,
                emberChance: 0.22,
                size: 2.8,
                life: 0.42,
                upward: 14,
                gravity: 20
              });
            }
          }

          if (this.mode === 'elevator' && this.elevator) {
            const elev = this.elevator;
            const tx = elev.x + this.elevOffsetX;
            const ty = elev.y + this.elevOffsetY;
            if (this.elevPhase === 'enter') {
              const dx = tx - c.x, dy = ty - c.y;
              const d = Math.hypot(dx, dy);
              const st = this.elevEntrySpd * dt;
              if (d <= Math.max(4, st)) {
                c.x = tx;
                c.y = ty;
                this.elevPhase = 'ride';
              } else {
                c.x += (dx / d) * st;
                c.y += (dy / d) * st;
                c.rotation = (c.rotation || 0) + Math.sin(t * 14) * 280 * dt;
              }
            } else if (this.elevPhase === 'ride') {
              if (this.elevTargetY !== null) {
                const dyE = this.elevTargetY - elev.y;
                const stepE = this.elevSpeed * dt;
                if (Math.abs(dyE) <= stepE) {
                  elev.y = this.elevTargetY;
                  this.elevPhase = 'arrived';
                } else {
                  elev.y += Math.sign(dyE) * stepE;
                }
                if (typeof Viewport !== 'undefined') Viewport.markDynamic?.(elev.id);
              }
              // Hard sync strictly inside elevator frame so it NEVER drifts outside!
              const jx = Math.sin(t * 11.3) * 3.5;
              const jy = Math.cos(t * 15.7) * 2.5;
              c.x = elev.x + this.elevOffsetX + jx;
              c.y = elev.y + this.elevOffsetY + jy;
              c.rotation = Math.sin(t * 12) * 18;
              if (this.elevTargetY === null) {
                // External elevator control: stay synced until caller calls flyWaypoints/detach
              }
            } else if (this.elevPhase === 'arrived') {
              const jx = Math.sin(t * 6.5) * 4.5;
              const jy = Math.cos(t * 8.2) * 3.5;
              c.x = elev.x + this.elevOffsetX + jx;
              c.y = elev.y + this.elevOffsetY + jy;
              c.rotation = Math.sin(t * 7) * 14;
              if (this.elevWaitDist <= 0 || !nearest || nearest.dist <= this.elevWaitDist) {
                const done = this.onDone;
                this.onDone = null;
                this.mode = 'idle';
                if (done) done(true);
              }
            }
            if (typeof Viewport !== 'undefined') Viewport.markDynamic?.(c.id);
            return false;
          }

          if (this.mode === 'waypoints' && this.waypoints.length) {
            const wp = this.waypoints[this.wpIdx];
            const distToPlayer = nearest ? nearest.dist : 0;

            // Smart wait/resume tracked against the leading/closest player
            if (this.waitDist > 0 && nearest) {
              if (!this.waiting && distToPlayer > this.waitDist) this.waiting = true;
              else if (this.waiting && distToPlayer <= this.resumeDist) this.waiting = false;
            }

            if (this.waiting) {
              // Impatient bobbing hover waiting for the player
              const hx = wp.x + Math.sin(t * 3.1) * this.chaosAmp * 0.65;
              const hy = wp.y + Math.cos(t * 4.7) * this.chaosAmp * 0.85;
              c.x += (hx - c.x) * Math.min(1, dt * 3.2);
              c.y += (hy - c.y) * Math.min(1, dt * 3.2);
              c.rotation = Math.sin(t * 8.2) * 20;
              if (typeof Viewport !== 'undefined') Viewport.markDynamic?.(c.id);
              return false;
            }

            // Chaotic lively offset while darting toward waypoint
            const weaveX = Math.sin(t * 5.7) * this.chaosAmp * 0.55 + Math.cos(t * 11.1) * this.chaosAmp * 0.2;
            const weaveY = Math.cos(t * 6.9) * this.chaosAmp * 0.85 + Math.sin(t * 13.4) * this.chaosAmp * 0.25;
            const speedMod = 0.82 + 0.34 * Math.sin(t * 4.3);
            const dx = wp.x - c.x;
            const dy = wp.y - c.y;
            const d = Math.hypot(dx, dy);
            const st = this.speed * speedMod * dt;

            if (d <= Math.max(10, st + 2)) {
              this.wpIdx++;
              if (this.wpIdx >= this.waypoints.length) {
                c.x = wp.x;
                c.y = wp.y;
                this.mode = 'idle';
                const done = this.onDone;
                this.onDone = null;
                if (done) done(true);
              }
            } else {
              const nx = dx / d, ny = dy / d;
              c.x += nx * st + (-ny) * weaveX * dt * 2.2;
              c.y += ny * st + (nx) * weaveY * dt * 2.2;
              // Lively tumbling/banking flip
              if (Math.random() < this.flipChance * dt) {
                this.spinRate = (Math.random() < 0.5 ? 1 : -1) * (420 + Math.random() * 260);
              }
              if (Math.abs(this.spinRate) > 10) {
                c.rotation = (c.rotation || 0) + this.spinRate * dt;
                this.spinRate *= Math.exp(-3.4 * dt);
              } else {
                const bank = Math.max(-35, Math.min(35, ny * 40 + Math.sin(t * 11) * 18));
                c.rotation = (c.rotation || 0) + (bank - (c.rotation || 0)) * Math.min(1, dt * 8);
              }
            }
            if (typeof Viewport !== 'undefined') Viewport.markDynamic?.(c.id);
          }

          return false;
        }
      };
      _activeChases.add(ch);
      return ch;
    },

    // Beat 3: Mini-Boss Fight inside roomBounds (strictly clamped so Coal never leaves room textures)
    startBossFight(rawOpts) {
      const opts = _unwrapLua(rawOpts);
      const coal = _resolveObj(opts.coal || 'Coal');
      if (!coal) {
        if (typeof ScriptEngine !== 'undefined') ScriptEngine.log('CoalEvent.startBossFight: coal sprite not found', 'warn', 'CoalEvent');
        return false;
      }

      let bounds = null;
      if (opts.roomBounds) {
        const rb = _unwrapLua(opts.roomBounds);
        if (typeof rb.minX === 'number' && typeof rb.maxX === 'number') {
          bounds = {
            minX: rb.minX, maxX: rb.maxX,
            minY: rb.minY, maxY: rb.maxY
          };
        } else {
          const ro = _resolveObj(opts.roomBounds);
          if (ro) {
            const hw = Math.abs(ro.w || 200) * 0.5;
            const hh = Math.abs(ro.h || 120) * 0.5;
            bounds = { minX: ro.x - hw, maxX: ro.x + hw, minY: ro.y - hh, maxY: ro.y + hh };
          }
        }
      }
      if (!bounds) {
        bounds = { minX: coal.x - 180, maxX: coal.x + 180, minY: coal.y - 90, maxY: coal.y + 60 };
      }

      const bossLvlId = (typeof Level !== 'undefined' && Level.data?.currentLevelId) || null;
      const isCoopMulti = _isCoopMulti();
      const triggerPid = (typeof Coop !== 'undefined' && Coop.active && typeof Coop.getContextPlayerId === 'function')
        ? Coop.getContextPlayerId()
        : 'host';
      const triggerPlay = _getPlayerPlay(triggerPid);
      if (triggerPlay) {
        triggerPlay.moveTarget = null;
        triggerPlay.controlsEnabled = true;
      }

      // In Co-op, immediately teleport all other connected players to the triggering player (once, at start)
      if (isCoopMulti && triggerPlay && typeof Coop !== 'undefined' && Coop.players) {
        let offIdx = 0;
        Coop.players.forEach((rec, id) => {
          if (!rec?.connected || id === triggerPid) return;
          const otherPlay = _getPlayerPlay(id);
          if (!otherPlay) return;
          const ox = (offIdx % 2 === 0 ? -18 : 18) * (Math.floor(offIdx / 2) + 1);
          offIdx++;
          let tx = triggerPlay.x + ox;
          const ty = triggerPlay.y;
          if (typeof Viewport !== 'undefined' && Viewport.collides && Viewport.collides(tx, ty, otherPlay.r || 12)) {
            tx = triggerPlay.x;
          }
          if (bossLvlId) rec.levelId = bossLvlId;
          if (otherPlay.walkSound) { try { otherPlay.walkSound.stop(); } catch (_) {} }
          otherPlay.x = tx;
          otherPlay.y = ty;
          otherPlay.camX = tx;
          otherPlay.camY = ty;
          otherPlay.vx = 0;
          otherPlay.vy = 0;
          otherPlay._iceVx = 0;
          otherPlay._iceVy = 0;
          otherPlay.moveTarget = null;
          otherPlay.keys = {};
          otherPlay.ladderId = null;
          otherPlay.ladderPromptInfo = null;
          otherPlay.sofaId = null;
          otherPlay.sofaPromptInfo = null;
          otherPlay.stuckToId = null;
          otherPlay.stuckLockControls = false;
          otherPlay.controlsEnabled = true;
          otherPlay.visible = true;
        });
      }

      if (opts.doorIn) {
        _setDoorOpen(opts.doorIn, false, {
          role: 'in',
          duration: _num(opts.doorDuration, 0.28),
          targetY: opts.doorInTargetY,
          targetX: opts.doorInTargetX,
          slideY: opts.doorInSlideY,
          slideX: opts.doorInSlideX,
          sound: opts.doorInCloseSound ?? opts.doorInSound,
          openSound: opts.doorInOpenSound ?? opts.doorInSound,
          closeSound: opts.doorInCloseSound ?? opts.doorInSound,
          soundVolume: opts.doorInVolume,
          forceMove: true
        });
      }
      _setBars(true, 0.45);
      _ensureDom();

      const hw = Math.abs(coal.w || 20) * 0.5 + 4;
      const hh = Math.abs(coal.h || 20) * 0.5 + 4;
      const clampCoal = () => {
        coal.x = Math.max(bounds.minX + hw, Math.min(bounds.maxX - hw, coal.x));
        coal.y = Math.max(bounds.minY + hh, Math.min(bounds.maxY - hh, coal.y));
      };

      const st = {
        coal,
        levelId: bossLvlId,
        bounds,
        doorIn: opts.doorIn || null,
        doorOut: opts.doorOut || null,
        doorOutOpts: {
          role: 'out',
          targetY: opts.doorOutTargetY,
          targetX: opts.doorOutTargetX,
          slideY: opts.doorOutSlideY,
          slideX: opts.doorOutSlideX,
          sound: opts.doorOutOpenSound ?? opts.doorOutSound,
          openSound: opts.doorOutOpenSound ?? opts.doorOutSound,
          closeSound: opts.doorOutCloseSound ?? opts.doorOutSound,
          soundVolume: opts.doorOutVolume,
          duration: _num(opts.doorOutDuration, 0.45)
        },
        onDoorInClosed: opts.onDoorInClosed || null,
        onDoorInOpened: opts.onDoorInOpened || null,
        onDoorOutOpened: opts.onDoorOutOpened || null,
        onDoorOutClosed: opts.onDoorOutClosed || null,
        onDoorOpen: opts.onDoorOpen || null,
        onDoorClose: opts.onDoorClose || null,
        coalItemId: String(opts.coalItemId || 'Coal'),
        attacksRequired: isCoopMulti ? 10 : Math.max(1, Math.round(_num(opts.attacksRequired, 5))),
        repelled: 0,
        spamNeeded: Math.max(3, Math.round(_num(opts.spamNeeded, 7))),
        struggleWindow: Math.max(1.0, _num(opts.struggleWindow, 2.3)),
        flySpeed: _num(opts.flySpeed, 215),
        lungeSpeed: _num(opts.lungeSpeed, 460),
        phase: 'intro_tremble', // 'intro_tremble' | 'fly' | 'telegraph' | 'lunge' | 'struggle' | 'retreat' | 'cracked' | 'done'
        t: 0,
        phaseDur: 1.35,
        targetX: (bounds.minX + bounds.maxX) * 0.5,
        targetY: bounds.minY + (bounds.maxY - bounds.minY) * 0.35,
        targetPlayerId: triggerPid,
        struggleProg: 0,
        struggleTimer: 0,
        slowMap: new Map(),
        trembleHandle: null,
        trailAcc: 0,
        onCrack: opts.onCrack || null,
        onRelease: opts.onRelease || null,
        onTake: opts.onTake || null,
        endingTitle: opts.endingTitle || 'ИГРА ЗАВЕРШЕНА (ЭПИЗОД 1)',
        endingName: opts.endingName || 'Концовка (???): Дежавю',
        firstLevel: opts.firstLevel || _getFirstLevelName(),

        getTargetPlay() {
          return _getPlayerPlay(this.targetPlayerId);
        },

        pickTargetPlayer() {
          const list = _getConnectedPlayers(this.levelId);
          if (!list.length) return;
          const idx = Math.floor(Math.random() * list.length);
          this.targetPlayerId = list[idx].id;
        },

        pickFlyTarget() {
          const padX = hw + 18, padY = hh + 14;
          this.targetX = bounds.minX + padX + Math.random() * Math.max(10, bounds.maxX - bounds.minX - padX * 2);
          this.targetY = bounds.minY + padY + Math.random() * Math.max(10, (bounds.maxY - bounds.minY) * 0.72 - padY);
        },

        enterStruggle() {
          this.phase = 'struggle';
          this.struggleProg = 0;
          this.struggleTimer = this.struggleWindow;
          this.t = 0;
          const pl = this.getTargetPlay();
          if (pl) {
            pl.controlsEnabled = false;
            pl.vx = 0; pl.vy = 0; pl._iceVx = 0; pl._iceVy = 0;
          }
          const multi = _isCoopMulti();
          _struggleEl.classList.toggle('coop-half-left', multi && this.targetPlayerId === 'host');
          _struggleEl.classList.toggle('coop-half-right', multi && this.targetPlayerId === 'peer1');
          const headEl = _struggleEl.querySelector('.ce-struggle-head');
          if (headEl) {
            const isTouch = (typeof Viewport !== 'undefined' && Viewport._isTouchDevice?.());
            headEl.textContent = isTouch ? 'НАЖМИТЕ' : 'ПРОБЕЛ';
          }
          _struggleEl.classList.remove('hidden');
          _struggleFill.style.width = '0%';
          if (typeof VFX !== 'undefined' && VFX.shakeCamera) {
            VFX.shakeCamera(0.08, 6.5, 0.35, 0.25);
          }
          _emitSoot(coal.x, coal.y, 12, { spread: 10, speed: 95, emberChance: 0.3 });
          this.trembleHandle = _startTremble(coal, {
            infinite: true, startAmp: 2.5, endAmp: 4.5, rotAmp: 22, pulseAmp: 0.14, sparkRate: 20, restore: false
          });
        },

        step(dt) {
          if (this.phase === 'done') return true;
          this.t += dt;
          const pl = this.getTargetPlay();

          // Handle per-player slow debuff expiry
          if (this.slowMap.size > 0) {
            for (const [pid, entry] of Array.from(this.slowMap.entries())) {
              entry.timer -= dt;
              if (entry.timer <= 0) {
                const slowedPl = _getPlayerPlay(pid);
                if (slowedPl && entry.savedSpeed !== undefined) {
                  slowedPl.speed = entry.savedSpeed;
                }
                this.slowMap.delete(pid);
              }
            }
          }

          // Ambient soot trail while active
          if (this.phase !== 'cracked') {
            this.trailAcc += 14 * dt;
            while (this.trailAcc >= 1) {
              this.trailAcc -= 1;
              _emitSoot(coal.x, coal.y, 1, { spread: 6, speed: 24, emberChance: 0.26, size: 2.6, life: 0.4 });
            }
          }

          if (this.phase === 'intro_tremble') {
            if (!this.trembleHandle) {
              this.trembleHandle = _startTremble(coal, {
                duration: 1.35, startAmp: 0.8, endAmp: 5.5, rotAmp: 16, pulseAmp: 0.18, sparkRate: 22, restore: false
              });
              if (typeof VFX !== 'undefined' && VFX.shakeCamera) VFX.shakeCamera(0.35, 4.5, 0.7, 0.3);
            }
            if (this.t >= this.phaseDur) {
              if (this.trembleHandle) { this.trembleHandle.stop(true); this.trembleHandle = null; }
              this.pickTargetPlayer();
              this.phase = 'lunge';
              this.t = 0;
            }
            clampCoal();
            return false;
          }

          if (this.phase === 'fly') {
            const dx = this.targetX - coal.x, dy = this.targetY - coal.y;
            const d = Math.hypot(dx, dy);
            const sp = this.flySpeed * dt;
            if (d <= sp + 8) {
              this.pickFlyTarget();
            } else {
              coal.x += (dx / d) * sp + Math.sin(this.t * 7.2) * 28 * dt;
              coal.y += (dy / d) * sp + Math.cos(this.t * 9.5) * 32 * dt;
              coal.rotation = (coal.rotation || 0) + Math.sin(this.t * 10) * 180 * dt;
            }
            clampCoal();
            if (typeof Viewport !== 'undefined') Viewport.markDynamic?.(coal.id);
            if (this.t >= this.phaseDur) {
              this.phase = 'telegraph';
              this.t = 0;
              this.phaseDur = 0.68;
              this.trembleHandle = _startTremble(coal, {
                duration: 0.68, startAmp: 1.4, endAmp: 5.2, rotAmp: 15, pulseAmp: 0.2, sparkRate: 26, restore: false
              });
            }
            return false;
          }

          if (this.phase === 'telegraph') {
            clampCoal();
            if (this.t >= this.phaseDur) {
              if (this.trembleHandle) { this.trembleHandle.stop(true); this.trembleHandle = null; }
              this.pickTargetPlayer();
              this.phase = 'lunge';
              this.t = 0;
            }
            return false;
          }

          if (this.phase === 'lunge') {
            const tx = pl ? pl.x : this.targetX;
            const ty = pl ? pl.y : this.targetY;
            const dx = tx - coal.x, dy = ty - coal.y;
            const d = Math.hypot(dx, dy);
            const sp = this.lungeSpeed * dt;
            if (d <= Math.max(18, sp + 6)) {
              coal.x = pl ? pl.x + (dx >= 0 ? -10 : 10) : tx;
              coal.y = ty;
              clampCoal();
              this.enterStruggle();
            } else {
              coal.x += (dx / d) * sp;
              coal.y += (dy / d) * sp;
              coal.rotation = (coal.rotation || 0) + 520 * dt;
              clampCoal();
            }
            if (typeof Viewport !== 'undefined') Viewport.markDynamic?.(coal.id);
            if (this.t > 2.2) {
              this.phase = 'fly';
              this.t = 0;
              this.phaseDur = 1.6;
              this.pickFlyTarget();
            }
            return false;
          }

          if (this.phase === 'struggle') {
            if (pl) {
              coal.x = pl.x + ((coal.x >= pl.x) ? 14 : -14);
              coal.y = pl.y - 4;
              clampCoal();
            }
            this.struggleTimer -= dt;
            // Gentle struggle decay if player stops spamming
            this.struggleProg = Math.max(0, this.struggleProg - dt * 0.42);
            const pct = Math.max(0, Math.min(100, (this.struggleProg / this.spamNeeded) * 100));
            _struggleFill.style.width = `${pct}%`;

            if (this.struggleTimer <= 0) {
              // Failed to push off -> knock targeted player back + short slow
              if (this.trembleHandle) { this.trembleHandle.stop(true); this.trembleHandle = null; }
              _struggleEl.classList.add('hidden');
              _struggleEl.classList.remove('coop-half-left', 'coop-half-right');
              if (pl) {
                pl.controlsEnabled = true;
                const pushDir = pl.x >= coal.x ? 1 : -1;
                pl.vx = pushDir * 240;
                pl.vy = -120;
                const prevSlow = this.slowMap.get(this.targetPlayerId);
                const baseSpeed = prevSlow ? prevSlow.savedSpeed : pl.speed;
                pl.speed = Math.max(60, baseSpeed * 0.52);
                this.slowMap.set(this.targetPlayerId, { timer: 1.8, savedSpeed: baseSpeed });
              }
              if (typeof VFX !== 'undefined' && VFX.shakeCamera) VFX.shakeCamera(0.05, 8, 0.18, 0.25);
              _emitSoot(coal.x, coal.y, 16, { spread: 12, speed: 120, emberChance: 0.35 });
              this.phase = 'retreat';
              this.t = 0;
              this.phaseDur = 0.7;
              this.pickFlyTarget();
            }
            return false;
          }

          if (this.phase === 'retreat') {
            const dx = this.targetX - coal.x, dy = this.targetY - coal.y;
            const d = Math.hypot(dx, dy);
            const sp = this.flySpeed * 1.45 * dt;
            if (d > sp) {
              coal.x += (dx / d) * sp;
              coal.y += (dy / d) * sp;
              coal.rotation = (coal.rotation || 0) - 360 * dt;
            }
            clampCoal();
            if (typeof Viewport !== 'undefined') Viewport.markDynamic?.(coal.id);
            if (this.t >= this.phaseDur) {
              this.phase = 'fly';
              this.t = 0;
              this.phaseDur = 1.55 + Math.random() * 0.9;
              this.pickFlyTarget();
            }
            return false;
          }

          if (this.phase === 'cracked') {
            // Subtle cracked floating hover while players choose
            if (this.t < 1.2) {
              coal.y += Math.sin(this.t * 3.5) * 8 * dt;
              clampCoal();
              if (typeof Viewport !== 'undefined') Viewport.markDynamic?.(coal.id);
            }
            return false;
          }

          return false;
        }
      };

      _bossState = st;
      return true;
    },

    _onBossStruggleTap() {
      const st = _bossState;
      if (!st || st.phase !== 'struggle') return;
      st.struggleProg += 1;
      const pct = Math.max(0, Math.min(100, (st.struggleProg / st.spamNeeded) * 100));
      _struggleFill.style.width = `${pct}%`;

      // Micro-jolt feedback per Space tap
      if (typeof VFX !== 'undefined' && VFX.shakeCamera) VFX.shakeCamera(0.02, 3.2, 0.05, 0.09);
      _emitSoot(st.coal.x, st.coal.y, 4, { spread: 8, speed: 85, emberChance: 0.32, size: 2.6, life: 0.36 });

      if (st.struggleProg >= st.spamNeeded) {
        if (st.trembleHandle) { st.trembleHandle.stop(true); st.trembleHandle = null; }
        _struggleEl.classList.add('hidden');
        _struggleEl.classList.remove('coop-half-left', 'coop-half-right');
        st.repelled += 1;
        const pl = st.getTargetPlay();

        if (st.repelled >= st.attacksRequired) {
          // Final repel: Coal cracks with black soot burst (does NOT fly back!)
          st.phase = 'cracked';
          st.t = 0;
          _freezeAllPlayers();
          if (typeof VFX !== 'undefined' && VFX.shakeCamera) VFX.shakeCamera(0.04, 11, 0.25, 0.45);
          _emitSoot(st.coal.x, st.coal.y, 38, {
            spread: 10, speed: 150, emberChance: 0.14, size: 4.0, life: 0.85, upward: 45, gravity: 140
          });
          _flash('#ffffff', 0.55, 0, 0.32, 'fastOut');
          if (typeof st.onCrack === 'function') {
            try { st.onCrack(); } catch (_) {}
          }
          setTimeout(() => {
            if (_bossState !== st) return;
            this.showChoice({
              title: 'Уголь треснул.',
              subtitleHtml: 'Что с <strong>ней</strong> сделать?',
              onRelease: () => {
                if (typeof st.onRelease === 'function') {
                  try { st.onRelease(); } catch (_) {}
                }
                this.showEnding({
                  title: st.endingTitle,
                  endingName: st.endingName,
                  buttonText: 'Продолжить',
                  restartSession: false,
                  firstLevel: st.firstLevel
                });
              },
              onTake: () => {
                if (typeof ScriptEngine !== 'undefined' && typeof ScriptEngine.addItem === 'function') {
                  if (_isCoopMulti() && typeof Coop.withContextPlayer === 'function') {
                    const list = _getConnectedPlayers(st.levelId);
                    const winner = list.length ? list[Math.floor(Math.random() * list.length)] : null;
                    if (winner) {
                      Coop.withContextPlayer(winner.id, () => ScriptEngine.addItem(st.coalItemId || 'Coal'));
                    } else {
                      ScriptEngine.addItem(st.coalItemId || 'Coal');
                    }
                  } else {
                    ScriptEngine.addItem(st.coalItemId || 'Coal');
                  }
                }
                st.coal.visible = false;
                if (typeof Level !== 'undefined' && Level.setCollisionMode) {
                  Level.setCollisionMode(st.coal, 'none');
                }
                if (st.doorOut) {
                  _setDoorOpen(st.doorOut, true, st.doorOutOpts);
                }
                _setBars(false, 0.45);
                _unfreezeAllPlayers(st.slowMap);
                st.phase = 'done';
                _bossState = null;
                if (typeof Viewport !== 'undefined') Viewport.invalidateScene?.();
                if (typeof st.onTake === 'function') {
                  try { st.onTake(); } catch (_) {}
                }
              }
            });
          }, 520);
        } else {
          // Normal repel
          if (pl) pl.controlsEnabled = true;
          const dir = (st.coal.x >= (pl ? pl.x : 0)) ? 1 : -1;
          st.coal.x += dir * 32;
          if (typeof VFX !== 'undefined' && VFX.shakeCamera) VFX.shakeCamera(0.03, 7, 0.12, 0.22);
          _emitSoot(st.coal.x, st.coal.y, 18, { spread: 10, speed: 120, emberChance: 0.25, size: 3.2, life: 0.52 });
          st.phase = 'retreat';
          st.t = 0;
          st.phaseDur = 0.65;
          st.pickFlyTarget();
        }
      }
    },

    // Harmonious dark choice modal (Solo: single card; Co-op: 10-second per-player vote, tie -> take)
    showChoice(rawOpts) {
      _ensureDom();
      _clearVoteTimer();
      const opts = _unwrapLua(rawOpts);
      const title = String(opts.title || 'ВЫБОР');
      const subtitle = String(opts.subtitle || 'Что сделать с живым углём?');
      const releaseLabel = String(opts.releaseLabel || 'Отпустить уголь');
      const takeLabel = String(opts.takeLabel || 'Взять с собой');
      const subtitleHtml = opts.subtitleHtml ? String(opts.subtitleHtml) : _esc(subtitle);

      if (_isCoopMulti()) {
        const players = _getConnectedPlayers(null);
        const votes = new Map();
        const voteDur = 10;
        let remaining = voteDur;
        let resolved = false;

        const cardsHtml = players.map(pl => `
          <div class="ce-vote-slot" data-vote-pid="${_esc(pl.id)}">
            <div class="ce-choice-card">
              <div class="ce-win-header">
                <span class="ce-win-title">ГОЛОСОВАНИЕ</span>
                <span class="ce-vote-timer">${remaining}с</span>
              </div>
              <div class="ce-choice-body">
                <div class="ce-choice-title">${_esc(title)}</div>
                <div class="ce-choice-sub">${subtitleHtml}</div>
                <div class="ce-vote-meta">
                  <span class="ce-vote-player">${_esc(pl.name)}</span>
                  <span class="ce-vote-tally">Отпустить: 0 • Взять: 0</span>
                </div>
                <div class="ce-vote-status">Выберите решение (при ничьей — «${_esc(takeLabel)}»)</div>
              </div>
              <div class="ce-win-footer">
                <button type="button" class="ce-btn ce-btn-secondary ce-btn-release">${_esc(releaseLabel)}</button>
                <button type="button" class="ce-btn ce-btn-primary ce-btn-take">${_esc(takeLabel)}</button>
              </div>
            </div>
          </div>
        `).join('');

        _choiceEl.classList.add('is-coop-vote');
        _choiceEl.innerHTML = `<div class="ce-vote-grid">${cardsHtml}</div>`;
        _choiceEl.classList.remove('hidden');

        const updateUI = () => {
          let relCount = 0;
          let takeCount = 0;
          votes.forEach(v => { if (v === 'release') relCount++; else takeCount++; });
          _choiceEl.querySelectorAll('.ce-vote-slot').forEach(slot => {
            const timerEl = slot.querySelector('.ce-vote-timer');
            if (timerEl) {
              timerEl.textContent = `${Math.max(0, remaining)}с`;
              timerEl.classList.toggle('is-urgent', remaining <= 3);
            }
            const tallyEl = slot.querySelector('.ce-vote-tally');
            if (tallyEl) {
              tallyEl.textContent = `Отпустить: ${relCount} • Взять: ${takeCount}`;
            }
          });
        };

        const finishVote = () => {
          if (resolved) return;
          resolved = true;
          _clearVoteTimer();
          let relCount = 0;
          let takeCount = 0;
          votes.forEach(v => { if (v === 'release') relCount++; else takeCount++; });
          _choiceEl.classList.add('hidden');
          _choiceEl.classList.remove('is-coop-vote');
          _choiceEl.innerHTML = '';
          // On tie -> "Взять с собой" wins
          if (relCount > takeCount) {
            if (typeof ScriptEngine !== 'undefined' && typeof ScriptEngine.notifyCoalEnding === 'function') {
              try { ScriptEngine.notifyCoalEnding('release'); } catch (_) {}
            }
            if (typeof opts.onRelease === 'function') opts.onRelease();
          } else {
            if (typeof opts.onTake === 'function') opts.onTake();
          }
        };

        _choiceEl.querySelectorAll('.ce-vote-slot').forEach(slot => {
          const pid = slot.getAttribute('data-vote-pid');
          const btnRel = slot.querySelector('.ce-btn-release');
          const btnTake = slot.querySelector('.ce-btn-take');
          const statusEl = slot.querySelector('.ce-vote-status');
          const cast = (choice) => {
            if (resolved || votes.has(pid)) return;
            votes.set(pid, choice);
            btnRel.disabled = true;
            btnTake.disabled = true;
            (choice === 'release' ? btnRel : btnTake).classList.add('is-voted');
            if (statusEl) statusEl.textContent = 'Голос учтён — ожидание остальных...';
            updateUI();
            if (votes.size >= players.length) {
              finishVote();
            }
          };
          btnRel.onclick = () => cast('release');
          btnTake.onclick = () => cast('take');
        });

        _voteTimer = setInterval(() => {
          remaining -= 1;
          updateUI();
          if (remaining <= 0) {
            finishVote();
          }
        }, 1000);
        return;
      }

      _choiceEl.classList.remove('is-coop-vote');
      _choiceEl.innerHTML = `
        <div class="ce-choice-card">
          <div class="ce-win-header">
            <span class="ce-win-title">ВЫБОР</span>
          </div>
          <div class="ce-choice-body">
            <div class="ce-choice-title">${_esc(title)}</div>
            <div class="ce-choice-sub">${subtitleHtml}</div>
          </div>
          <div class="ce-win-footer">
            <button type="button" class="ce-btn ce-btn-secondary ce-btn-release">${_esc(releaseLabel)}</button>
            <button type="button" class="ce-btn ce-btn-primary ce-btn-take">${_esc(takeLabel)}</button>
          </div>
        </div>
      `;
      _choiceEl.classList.remove('hidden');

      const btnRel = _choiceEl.querySelector('.ce-btn-release');
      const btnTake = _choiceEl.querySelector('.ce-btn-take');
      btnRel.onclick = () => {
        _choiceEl.classList.add('hidden');
        _choiceEl.innerHTML = '';
        if (typeof ScriptEngine !== 'undefined' && typeof ScriptEngine.notifyCoalEnding === 'function') {
          try { ScriptEngine.notifyCoalEnding('release'); } catch (_) {}
        }
        if (typeof opts.onRelease === 'function') opts.onRelease();
      };
      btnTake.onclick = () => {
        _choiceEl.classList.add('hidden');
        _choiceEl.innerHTML = '';
        if (typeof opts.onTake === 'function') opts.onTake();
      };
    },

    // True Ending Sequence: black screen -> teaser with glow decay -> smooth COAL (Montserrat Black) -> ending window
    startTrueEnding(rawOpts) {
      _ensureDom();
      _clearTrueEndTimers();
      _clearVoteTimer();
      const opts = _unwrapLua(rawOpts);

      const blackDelay = Math.max(0, _num(opts.blackDelay, 3.0));
      const teaserText = String(opts.teaserText ?? 'ПРОДОЛЖЕНИЕ СЛЕДУЕТ');
      const teaserHold = Math.max(0.1, _num(opts.teaserHold, 2.0));
      const teaserFadeOut = Math.max(0.1, _num(opts.teaserFadeOut, 0.85));
      const titleText = String(opts.titleText ?? 'COAL');
      const logoFadeIn = Math.max(0.1, _num(opts.logoFadeIn, 0.95));
      const logoHold = Math.max(0.1, _num(opts.logoHold, 2.0));
      const logoFadeOut = Math.max(0.1, _num(opts.logoFadeOut, 0.95));

      _activeTweens.clear();
      _activeWatchers.clear();
      for (const ch of _activeChases) ch.stopped = true;
      _activeChases.clear();
      for (const tr of _activeTrembles) {
        try { _restoreBaseTransform(tr.obj); } catch (_) {}
      }
      _activeTrembles.clear();
      _bossState = null;

      if (_struggleEl) {
        _struggleEl.classList.add('hidden');
        _struggleEl.classList.remove('coop-half-left', 'coop-half-right');
      }
      if (_choiceEl) {
        _choiceEl.classList.add('hidden');
        _choiceEl.classList.remove('is-coop-vote');
        _choiceEl.innerHTML = '';
      }
      if (_endingEl) { _endingEl.classList.add('hidden'); _endingEl.innerHTML = ''; }

      _freezeAllPlayers();
      _setBars(false, 0.15);

      if (opts.sound) _playAudioRef(opts.sound, _num(opts.soundVolume ?? opts.volume, 1));

      _trueEndEl.innerHTML = `
        <div class="ce-te-teaser">${_esc(teaserText)}</div>
        <div class="ce-te-logo">${_esc(titleText)}</div>
      `;
      _trueEndEl.classList.remove('hidden');

      const teaserEl = _trueEndEl.querySelector('.ce-te-teaser');
      const logoEl = _trueEndEl.querySelector('.ce-te-logo');
      logoEl.style.transitionDuration = `${logoFadeIn}s`;
      teaserEl.style.transitionDuration = `${teaserFadeOut}s`;

      const schedule = (sec, fn) => {
        const id = setTimeout(() => {
          const idx = _trueEndTimers.indexOf(id);
          if (idx >= 0) _trueEndTimers.splice(idx, 1);
          fn();
        }, Math.round(Math.max(0, sec) * 1000));
        _trueEndTimers.push(id);
      };

      const tTeaserIn = blackDelay;
      const tTeaserOut = tTeaserIn + teaserHold;
      const tLogoIn = tTeaserOut + teaserFadeOut;
      const tLogoOut = tLogoIn + logoFadeIn + logoHold;
      const tShowEnd = tLogoOut + logoFadeOut;

      schedule(tTeaserIn, () => {
        if (!_trueEndEl || _trueEndEl.classList.contains('hidden')) return;
        teaserEl.classList.remove('is-fading');
        teaserEl.classList.add('is-visible');
        if (opts.teaserSound) _playAudioRef(opts.teaserSound, _num(opts.teaserSoundVolume ?? opts.volume, 1));
      });

      schedule(tTeaserOut, () => {
        if (!_trueEndEl || _trueEndEl.classList.contains('hidden')) return;
        teaserEl.classList.remove('is-visible');
        teaserEl.classList.add('is-fading');
      });

      schedule(tLogoIn, () => {
        if (!_trueEndEl || _trueEndEl.classList.contains('hidden')) return;
        logoEl.classList.remove('is-fading');
        logoEl.classList.add('is-visible');
        if (opts.logoSound) _playAudioRef(opts.logoSound, _num(opts.logoSoundVolume ?? opts.volume, 1));
      });

      schedule(tLogoOut, () => {
        if (!_trueEndEl || _trueEndEl.classList.contains('hidden')) return;
        logoEl.style.transitionDuration = `${logoFadeOut}s`;
        logoEl.classList.remove('is-visible');
        logoEl.classList.add('is-fading');
      });

      schedule(tShowEnd, () => {
        if (!_trueEndEl || _trueEndEl.classList.contains('hidden')) return;
        this.showEnding({
          title: opts.title || 'ИГРА ЗАВЕРШЕНА (ЭПИЗОД 1)',
          endingName: opts.endingName || 'Истинная концовка',
          menuLabel: opts.menuLabel || opts.menuText || 'В меню',
          buttonText: opts.buttonText || opts.restartLabel || 'Пройти заново',
          restartSession: opts.restartSession !== false,
          firstLevel: opts.firstLevel || _getFirstLevelName(),
          timeSec: opts.timeSec,
          interactions: opts.interactions,
          onMenu: opts.onMenu,
          onContinue: opts.onContinue
        });
        if (typeof ScriptEngine !== 'undefined' && typeof ScriptEngine.notifyCoalEnding === 'function') {
          try { ScriptEngine.notifyCoalEnding('true'); } catch (_) {}
        }
        if (typeof opts.onComplete === 'function') {
          try { opts.onComplete(); } catch (_) {}
        }
      });

      return true;
    },

    playEndingSequence(rawOpts) {
      return this.startTrueEnding(rawOpts);
    },

    // Dark-preset Ending Window (matches Generator Repair window style, independent of engine theme)
    showEnding(rawOpts) {
      _ensureDom();
      const opts = _unwrapLua(rawOpts);
      const title = String(opts.title || 'ИГРА ЗАВЕРШЕНА (ЭПИЗОД 1)');
      const endingName = String(opts.endingName || 'Концовка (???): Дежавю');
      const menuText = String(opts.menuLabel || opts.menuText || 'В меню');
      const btnText = String(opts.buttonText || opts.restartLabel || 'Пройти заново');
      const targetLevel = opts.firstLevel || _getFirstLevelName();

      const stats = (typeof ScriptEngine !== 'undefined' && ScriptEngine.runStats)
        ? ScriptEngine.runStats
        : { startedAt: Date.now(), interactions: 0 };
      const elapsedSec = opts.timeSec !== undefined ? _num(opts.timeSec, 0) : Math.max(0, (Date.now() - (stats.startedAt || Date.now())) / 1000);
      const interactions = opts.interactions !== undefined ? Math.round(_num(opts.interactions, 0)) : Math.round(_num(stats.interactions, 0));

      _endingEl.innerHTML = `
        <div class="ce-ending-window" role="dialog">
          <div class="ce-win-header">
            <span class="ce-win-title">КОНЕЦ ИГРЫ</span>
          </div>
          <div class="ce-ending-body">
            <div class="ce-ending-heading">${_esc(title)}</div>
            <div class="ce-ending-rows">
              <div class="ce-ending-row">
                <span class="ce-ending-lbl">Время прохождения</span>
                <span class="ce-ending-val ce-mono">${_esc(_formatTime(elapsedSec))}</span>
              </div>
              <div class="ce-ending-row">
                <span class="ce-ending-lbl">Взаимодействий</span>
                <span class="ce-ending-val ce-mono">${interactions}</span>
              </div>
              <div class="ce-ending-row">
                <span class="ce-ending-lbl">Концовка</span>
                <span class="ce-ending-val ce-ending-accent">${_esc(endingName)}</span>
              </div>
            </div>
          </div>
          <div class="ce-win-footer ce-ending-footer">
            <button type="button" class="ce-btn ce-btn-secondary ce-ending-btn ce-ending-menu">${_esc(menuText)}</button>
            <button type="button" class="ce-btn ce-btn-primary ce-ending-btn ce-ending-restart">${_esc(btnText)}</button>
          </div>
        </div>
      `;
      _endingEl.classList.remove('hidden');

      const menuBtn = _endingEl.querySelector('.ce-ending-menu');
      const restartBtn = _endingEl.querySelector('.ce-ending-restart');
      const shouldRestartSession = opts.restartSession !== undefined ? !!opts.restartSession : true;

      const showDisconnectConfirm = (heading, message, onConfirm) => {
        const existing = _endingEl.querySelector('.ce-confirm-overlay');
        if (existing) existing.remove();
        const modal = document.createElement('div');
        modal.className = 'ce-confirm-overlay';
        modal.innerHTML = `
          <div class="ce-choice-card" role="alertdialog">
            <div class="ce-win-header">
              <span class="ce-win-title">${_esc(heading)}</span>
            </div>
            <div class="ce-choice-body">
              <div class="ce-choice-sub">${_esc(message)}</div>
            </div>
            <div class="ce-win-footer">
              <button type="button" class="ce-btn ce-btn-secondary ce-confirm-cancel">Отмена</button>
              <button type="button" class="ce-btn ce-btn-danger ce-confirm-ok">Отключиться</button>
            </div>
          </div>
        `;
        modal.querySelector('.ce-confirm-cancel').onclick = () => {
          modal.remove();
        };
        modal.querySelector('.ce-confirm-ok').onclick = () => {
          modal.remove();
          if (typeof Coop !== 'undefined' && typeof Coop.reset === 'function') {
            try { Coop.reset(true); } catch (_) {}
          }
          onConfirm();
        };
        _endingEl.appendChild(modal);
      };

      const doMenu = () => {
        if (typeof opts.onMenu === 'function') {
          try { opts.onMenu(); } catch (_) {}
        }
      };

      const doRestart = () => {
        if (restartBtn.disabled) return;
        restartBtn.disabled = true;
        menuBtn.disabled = true;
        _clearTrueEndTimers();

        if (shouldRestartSession) {
          // Always close the circular black iris directly on top of the ending screen before wiping & restarting
          _playIrisRestart(targetLevel, opts);
          return;
        }

        _endingEl.classList.add('hidden');
        _endingEl.innerHTML = '';
        if (_trueEndEl) { _trueEndEl.classList.add('hidden'); _trueEndEl.innerHTML = ''; }
        _setBars(false, 0.25);
        _bossState = null;
        if (typeof opts.onContinue === 'function') {
          try { opts.onContinue(); } catch (_) {}
        }
        if (targetLevel && typeof Viewport !== 'undefined' && typeof Viewport.startLevelTransition === 'function') {
          Viewport.startLevelTransition(targetLevel, false);
        }
      };

      menuBtn.onclick = () => {
        if (_isCoopMulti()) {
          showDisconnectConfirm(
            'ВЫХОД В МЕНЮ',
            'Вы отключитесь от кооперативного лобби и выйдете в главное меню. Продолжить?',
            doMenu
          );
          return;
        }
        doMenu();
      };

      restartBtn.onclick = () => {
        if (restartBtn.disabled) return;
        if (_isCoopMulti()) {
          showDisconnectConfirm(
            'ВЫХОД ИЗ ЛОББИ',
            'Вы отключитесь от кооперативного лобби и продолжите в соло-режиме. Продолжить?',
            doRestart
          );
          return;
        }
        doRestart();
      };
    },

    update(dt) {
      if (!(dt > 0)) return;
      const stepDt = Math.min(dt, 0.05);

      if (_flashAnim) {
        const fa = _flashAnim;
        if (fa.hold > 0) {
          fa.hold -= stepDt;
          _setFlashAlpha(fa.color, fa.from);
        } else {
          fa.t += stepDt;
          const u = Math.min(1, fa.t / fa.dur);
          let e = u;
          if (fa.ease === 'inOut') e = _easeInOutCubic(u);
          else if (fa.ease === 'inCubic') e = u * u * u;
          else if (fa.ease === 'fastOut') e = _easeOutExpo(u);
          else if (fa.ease === 'smoothOut') e = _easeOutSmooth(u);
          _setFlashAlpha(fa.color, fa.from + (fa.to - fa.from) * e);
          if (u >= 1) {
            const res = fa.resolve;
            _flashAnim = null;
            if (res) res();
          }
        }
      }

      if (_activeWatchers.size) {
        for (const w of Array.from(_activeWatchers)) {
          if (w.step(stepDt)) _activeWatchers.delete(w);
        }
      }
      if (_activeTrembles.size) {
        for (const tr of Array.from(_activeTrembles)) {
          if (tr.step(stepDt)) _activeTrembles.delete(tr);
        }
      }
      if (_activeTweens.size) {
        for (const tw of Array.from(_activeTweens)) {
          if (tw.step(stepDt)) _activeTweens.delete(tw);
        }
      }
      if (_activeChases.size) {
        for (const ch of Array.from(_activeChases)) {
          if (ch.step(stepDt)) _activeChases.delete(ch);
        }
      }
      if (_doorWatchers.size) {
        for (const w of _doorWatchers.values()) {
          if (!w.obj) continue;
          const moved = Math.hypot(w.obj.x - w.closedX, w.obj.y - w.closedY) > w.threshold;
          const noCol = w.trackCollision && typeof Level !== 'undefined' && Level.getCollisionMode(w.obj) === 'none';
          const isOpenNow = moved || noCol;
          if (isOpenNow !== w.lastOpen) {
            w.lastOpen = isOpenNow;
            _fireDoorTransition(w.obj, isOpenNow, w.role, w.opts, true);
          }
        }
      }

      if (_bubbles.length) {
        for (let i = _bubbles.length - 1; i >= 0; i--) {
          const b = _bubbles[i];
          if (b.target) {
            b.x = b.target.x;
            b.y = b.target.y;
          }
          if (b.closing) {
            b.closeAge += stepDt;
            if (b.closeAge >= 0.22) _bubbles.splice(i, 1);
          } else {
            b.age += stepDt;
            if (b.age >= b.duration) {
              b.closing = true;
              b.closeAge = 0;
            }
          }
        }
      }

      if (_bossState) {
        if (_bossState.step(stepDt)) _bossState = null;
      }
    },

    drawScreenOverlays(c, cv, zoom, cx, cy) {
      if (!_bubbles.length || !cv) return;
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);

      const curLvlId = (typeof Level !== 'undefined' && Level.data) ? (Level.data.currentLevelId || null) : null;
      for (let i = 0; i < _bubbles.length; i++) {
        const b = _bubbles[i];
        if (b.levelId && curLvlId && b.levelId !== curLvlId) continue;
        const objH = b.target ? Math.abs(b.target.h || 20) : 16;
        const anchorWX = b.x + b.offsetX;
        const anchorWY = b.y - objH * 0.5 + b.offsetY;
        const sx = (anchorWX - cx) * zoom + cv.width * 0.5;
        const sy = (anchorWY - cy) * zoom + cv.height * 0.5;

        const inProg = Math.min(1, b.age / 0.14);
        const outProg = b.closing ? Math.min(1, b.closeAge / 0.22) : 0;
        const alpha = (b.closing ? (1 - outProg) : inProg);
        if (alpha <= 0.01) continue;
        const lift = (1 - inProg) * 5 + outProg * 3;

        // Typewriter reveal
        const fullText = b.text;
        const shownChars = b.typewriter
          ? Math.min(fullText.length, Math.max(1, Math.floor(b.age * b.charsPerSec)))
          : fullText.length;
        const visibleText = fullText.slice(0, shownChars);

        const fontPx = b.fontSize;
        c.font = `500 ${fontPx}px Inter, "Segoe UI", system-ui, sans-serif`;
        const padX = 10, padY = 7;
        const maxTextW = b.maxWidth - padX * 2;
        const lines = _wrapCanvasText(c, fullText, maxTextW);
        let boxTextW = 0;
        for (const ln of lines) {
          const w = c.measureText(ln).width;
          if (w > boxTextW) boxTextW = w;
        }
        const lineH = Math.round(fontPx * 1.36);
        const boxW = Math.round(Math.max(46, boxTextW + padX * 2));
        const boxH = Math.round(lines.length * lineH + padY * 2);
        const tailH = 7;

        let bx = Math.round(sx - boxW * 0.5);
        const maxBx = Math.max(10, cv.width - boxW - 10);
        bx = Math.max(10, Math.min(maxBx, bx));
        let by = Math.round(sy - boxH - tailH - lift);
        if (by < 10) by = 10;

        const tailX = Math.max(bx + 10, Math.min(bx + boxW - 10, Math.round(sx)));
        const r = 5;

        c.globalAlpha = alpha;
        // Subtle shadow
        c.fillStyle = 'rgba(0, 0, 0, 0.42)';
        _roundRectPath(c, bx, by + 2, boxW, boxH, r);
        c.fill();

        // Panel + tail
        c.fillStyle = b.bg;
        c.strokeStyle = b.border;
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(bx + r, by);
        c.lineTo(bx + boxW - r, by);
        c.quadraticCurveTo(bx + boxW, by, bx + boxW, by + r);
        c.lineTo(bx + boxW, by + boxH - r);
        c.quadraticCurveTo(bx + boxW, by + boxH, bx + boxW - r, by + boxH);
        c.lineTo(tailX + 5, by + boxH);
        c.lineTo(tailX, by + boxH + tailH);
        c.lineTo(tailX - 5, by + boxH);
        c.lineTo(bx + r, by + boxH);
        c.quadraticCurveTo(bx, by + boxH, bx, by + boxH - r);
        c.lineTo(bx, by + r);
        c.quadraticCurveTo(bx, by, bx + r, by);
        c.closePath();
        c.fill();
        c.stroke();

        // Text clipped by typewriter count
        c.fillStyle = b.textColor;
        c.textBaseline = 'top';
        c.textAlign = 'left';
        let remaining = visibleText.length;
        for (let li = 0; li < lines.length; li++) {
          if (remaining <= 0) break;
          const lineStr = lines[li];
          const drawStr = remaining >= lineStr.length ? lineStr : lineStr.slice(0, remaining);
          c.fillText(drawStr, bx + padX, by + padY + li * lineH);
          remaining -= lineStr.length + 1;
        }
      }
      c.restore();
    }
  };

  function _roundRectPath(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function _wrapCanvasText(c, text, maxW) {
    const paragraphs = String(text || '').split('\n');
    const out = [];
    for (const para of paragraphs) {
      const words = para.split(/\s+/).filter(Boolean);
      if (!words.length) { out.push(''); continue; }
      let line = words[0];
      for (let i = 1; i < words.length; i++) {
        const test = line + ' ' + words[i];
        if (c.measureText(test).width <= maxW) {
          line = test;
        } else {
          out.push(line);
          line = words[i];
        }
      }
      out.push(line);
    }
    return out.length ? out : [''];
  }

  function _esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  window.CoalEvents = CoalEvents;
})();
