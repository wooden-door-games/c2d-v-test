// viewport.js
// Основной холст: камера, гизмо трансформации, коллизии, физика скольжения, плейтест и рендер
const _hexRgbCache = new Map();
function _parseHexRgb(hex) {
  if (!hex) return null;
  let rgb = _hexRgbCache.get(hex);
  if (rgb !== undefined) return rgb;
  let h = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex;
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = parseInt(h, 16);
  rgb = isNaN(n) ? null : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  if (_hexRgbCache.size > 512) _hexRgbCache.clear();
  _hexRgbCache.set(hex, rgb);
  return rgb;
}
function hexToRgba(hex, a = 1) {
  const rgb = _parseHexRgb(hex);
  if (!rgb) return `rgba(0,0,0,${a})`;
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
}

const Viewport = {
  cv: null, c: null,
  cam: { x: 0, y: 0, zoom: 2 },
  tool: 'select',
  selectedIds: new Set(),
  snap: true, snapStep: 4, snapRot: true, snapRotStep: 15,
  mode: 'edit', shading: 'unlit',
  drag: null, boxSelect: null, spaceDown: false, pickingSpawn: false, pickingSpawnCoop: false,
  mouseWorld: { x: 0, y: 0 }, mouseInside: false,
  showDebugInfo: true,
  _fps: 60, _fpsStamps: [], _fpsLastTime: performance.now(),
  _drawCalls: 0, _countingDrawCalls: false,
  _cachedFilter: '', playtestInitialSnapshot: null,
  onSelect: null, onModify: null, onBeforeChange: null, onContextMenu: null, onDropSprite: null, onDropImage: null,
  turnSpeed: 16,   // чем больше, тем резче поворот (1/сек); 16 ≈ 0.15 с на разворот

  play: {
    x: 0, y: 0, angle: 0, speed: 185, keys: {}, r: 9,
    vx: 0, vy: 0, facing: 1, grounded: false, coyoteTimer: 0, jumpBufferTimer: 0, _prevJumpDown: false,
    _stepDist: 0, _prevGrounded: false, _prevVy: 0, _bobPhase: 0, _bobAmp: 0, _movingSide: false, _squashX: 1, _squashY: 1, _lean: 0,
    ladderId: null, _prevLadderKeyDown: false, ladderPromptInfo: null,
    sofaId: null, sofaSeatIdx: 1, sofaPromptInfo: null, _prevStandKeyDown: false, _sofaPrevX: 0, _sofaPrevY: 0, _sofaPrevAngle: 0,
    camX: 0, camY: 0, zoom: 1.6, walkSound: null, skin: null,
    activePromptObj: null, promptHoldTimer: 0,
    controlsEnabled: true, visible: true, gravity: null, jumpForce: null, jumpMultiplier: 1,
    stuckToId: null, stuckLockControls: false, stuckOffsetX: 0, stuckOffsetY: 0,
    highestY: 0, wrapBounds: null,
    camFollow: true, camMode: 'normal', camLockX: null, camLockY: null, camOffsetX: 0, camOffsetY: 0, camBounds: null,
    _justLanded: false, _lastLandedObj: null, _preImpactVy: 0, _touchingIds: null,
    moveTarget: null, moveRing: null, _playPointerDown: false, _stuckTime: 0, _lastTargetDist: Infinity,
    skinAnim: 0
  },
  thoughtState: { text: '', alpha: 0, forceText: '', forceUntil: 0, suppress: false },
  battery: { alpha: 0, shown: 1, on: false },
  fogCanvas: null, GIZMO_LEN: 46, GIZMO_HIT: 12,

  // Анимация кругового затмения (Iris Wipe) и баннера уровня
transition: {
    active: false,
    phase: 'none', // 'closing' -> 'hold' -> 'opening' -> 'none'
    radius: 0,
    maxRadius: 0,
    targetLevelName: null,
    holdTimer: 0,
    color: '#000000'
  },
  trainCrash: {
    active: false,
    phase: 'idle', // 'fade_in' | 'ride' | 'crash_hold' | 'iris_open'
    timer: 0,
    fadeAlpha: 0,
    uiAlpha: 0,
    progress: 0,
    targetLevelName: null,
    ambientHowl: null,
    activeHowls: new Set(),
    impactsFired: [false, false, false, false, false],
    nextAmbientAt: 1.2,
    captions: [],
    shards: [],
    shakeIntensity: 0,
    shakeTime: 0,
    lastAmbIdx: -1,
    lastImpactIdx: -1,
    _resolve: null
  },
  banner: {
    timer: 0,
    duration: 4.8,
    active: false,
    header: '',
    subtext: ''
  },
  nowPlaying: {
    active: false,
    title: '',
    audioId: null,
    timer: 0,
    duration: 4.4
  },
  showNowPlaying(title, audioId = null) {
    const clean = String(title || '').trim();
    if (!clean || this.mode !== 'play') return;
    this.nowPlaying.title = clean;
    this.nowPlaying.audioId = audioId || null;
    this.nowPlaying.timer = 0;
    this.nowPlaying.duration = 4.4;
    this.nowPlaying.active = true;
  },
  hideNowPlayingIfMatch(audioId = null) {
    const np = this.nowPlaying;
    if (!np || !np.active) return;
    if (audioId !== null && audioId !== undefined && np.audioId && np.audioId !== audioId) return;
    const fadeTail = np.duration - 0.55;
    if (np.timer < fadeTail) np.timer = fadeTail;
  },
  _engineUiPreview: null,
  setEngineUiPreview(id) {
    this._engineUiPreview = id || null;
  },
  clearEngineUiPreview() {
    this._engineUiPreview = null;
  },
  camCutscene: {
    active: false,
    returning: false,
    triggerId: null,
    targetX: 0,
    targetY: 0,
    targetZoom: 1.6,
    startX: 0,
    startY: 0,
    startZoom: 1.6,
    normalZoom: 1.6,
    duration: 0.9,
    elapsed: 0,
    barsEnabled: false,
    barProgress: 0,
    manualBars: false,
    manualBarDur: 0.45,
    _playerStarts: {}
  },
  isInputLocked() {
    return this.mode === 'play' && (
      this.trainCrash.active ||
      this.camCutscene.active ||
      (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.isBlocking()) ||
      (typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.isBlocking()) ||
      (typeof Coop !== 'undefined' && Coop.active && (
        Coop.isConfirmBlockingFor?.(Coop.activePlayerId) ||
        Coop.isSpectating?.(Coop.activePlayerId)
      ))
    );
  },
  startCameraTrigger(obj, opts = {}) {
    if (this.mode !== 'play' || !obj) return;
    const cfg = obj.camera || {};
    const targetZoom = Math.max(0.2, Math.min(8, Number(opts?.zoom ?? cfg.zoom ?? 2.8) || 2.8));
    const duration = Math.max(0.05, Number(opts?.duration ?? cfg.duration ?? 0.9) || 0.9);
    const barsEnabled = opts?.cinematicBars !== undefined ? !!opts.cinematicBars : !!cfg.cinematicBars;
    const cs = this.camCutscene;
    const wasActive = !!(cs.active || cs.returning);
    if (!wasActive) {
      cs.normalZoom = this.play.zoom;
    }
    const prevStarts = cs._playerStarts || {};
    const nextStarts = {};
    if (typeof Coop !== 'undefined' && Coop.active) {
      Coop.players.forEach((rec, id) => {
        const rp = (id === Coop.activePlayerId) ? this.play : rec.play;
        if (!rp) return;
        const prevNZ = prevStarts[id]?.normalZoom;
        nextStarts[id] = {
          startX: rp.camX,
          startY: rp.camY,
          startZoom: rp.zoom,
          normalZoom: wasActive ? (prevNZ ?? rp.zoom) : rp.zoom
        };
        if (rp.keys) { for (const k in rp.keys) rp.keys[k] = false; }
        if (rp.walkSound?.playing?.()) { try { rp.walkSound.stop(); } catch (_) {} }
        rp.promptHoldTimer = 0;
        rp.activePromptObj = null;
      });
    }
    cs._playerStarts = nextStarts;
    cs.active = true;
    cs.returning = false;
    cs.triggerId = obj.id;
    cs.startX = this.play.camX;
    cs.startY = this.play.camY;
    cs.startZoom = this.play.zoom;
    cs.targetX = obj.x;
    cs.targetY = obj.y;
    cs.targetZoom = targetZoom;
    cs.duration = duration;
    cs.elapsed = 0;
    cs.barsEnabled = barsEnabled;

    for (const k in this.play.keys) this.play.keys[k] = false;
    if (this.play.walkSound?.playing()) this.play.walkSound.stop();
    this.play.promptHoldTimer = 0;
    this.play.activePromptObj = null;
  },
  stopCameraTrigger(opts = {}) {
    const cs = this.camCutscene;
    if (!cs.active && !cs.returning) return;
    const duration = Math.max(0.05, Number(opts?.duration ?? cs.duration ?? 0.9) || 0.9);
    const prevStarts = cs._playerStarts || {};
    const nextStarts = {};
    if (typeof Coop !== 'undefined' && Coop.active) {
      Coop.players.forEach((rec, id) => {
        const rp = (id === Coop.activePlayerId) ? this.play : rec.play;
        if (!rp) return;
        nextStarts[id] = {
          startX: rp.camX,
          startY: rp.camY,
          startZoom: rp.zoom,
          normalZoom: prevStarts[id]?.normalZoom ?? cs.normalZoom ?? rp.zoom
        };
      });
    }
    cs._playerStarts = nextStarts;
    cs.active = false;
    cs.returning = true;
    cs.triggerId = null;
    cs.startX = this.play.camX;
    cs.startY = this.play.camY;
    cs.startZoom = this.play.zoom;
    cs.duration = duration;
    cs.elapsed = 0;
  },

  // Кэш сцены + пространственный индекс (SH = 256) для O(visible) рендера, пикинга и физики
  _scene: null,
  _sceneVer: 0,
  _dragIds: new Set(),
  _dragExcludeVer: 0,
  _scriptDynamicIds: new Set(),
  _scriptDynamicVer: 0,
  _chunkBitmaps: new Map(),
  _chunkKeyScratch: [],
  _canvasPool: [],
  _signLayoutCache: new WeakMap(),
  _signBitmapCache: new WeakMap(),
  _complexCache: new WeakMap(),
  _drawHookActive: false,
  _qStamp: 0,
  _qMark: new Uint32Array(256),
  _visScratch: [],
  _ovScratch: [],
  _occQueryScratch: [],
  _colScratch: [],
  _wiScratch: [],
  _resScratch: [],
  _pickScratch: [],
  _boxScratch: [],
  _auxScratch: [],
  _l999Scratch: [],
  invalidateScene() {
    this._scene = null;
    const v = ++this._sceneVer;
    const cid = (typeof Level !== 'undefined' && Level.data) ? Level.data.currentLevelId : null;
    if (cid) {
      if (this._sceneByLevel) this._sceneByLevel.delete(cid);
      if (!this._sceneVerByLevel) this._sceneVerByLevel = new Map();
      this._sceneVerByLevel.set(cid, v);
    }
  },
  invalidateLevelScene(levelId) {
    if (!levelId) return this.invalidateScene();
    const v = ++this._sceneVer;
    if (this._sceneByLevel) this._sceneByLevel.delete(levelId);
    if (!this._sceneVerByLevel) this._sceneVerByLevel = new Map();
    this._sceneVerByLevel.set(levelId, v);
    if (typeof Level !== 'undefined' && Level.data?.currentLevelId === levelId) {
      this._scene = null;
    }
  },
  markDynamic(id) {
    if (!id) return;
    if (typeof FX !== 'undefined' && FX.onObjectDynamic && typeof Level !== 'undefined') {
      const obj = Level.getObject(id);
      if (obj) FX.onObjectDynamic(obj);
    }
    if (this._scriptDynamicIds.has(id)) return;
    this._scriptDynamicIds.add(id);
    this._scriptDynamicVer++;
  },
  _clearScriptDynamics() {
    if (typeof FX !== 'undefined' && FX.clearDynamicOccluders) FX.clearDynamicOccluders();
    if (this._scriptDynamicIds.size === 0) return;
    this._scriptDynamicIds.clear();
    this._scriptDynamicVer++;
  },
  _setDragIds(ids) {
    this._dragIds.clear();
    if (ids) {
      for (let i = 0; i < ids.length; i++) this._dragIds.add(ids[i]);
    }
    this._dragExcludeVer++;
  },
  _clearDragIds() {
    if (this._dragIds.size === 0) return;
    this._dragIds.clear();
    this._dragExcludeVer++;
  },
  _cellNumKey(gx, gy) {
    return (gx + 1048576) * 2097152 + (gy + 1048576);
  },
  _getChunkCanvas(w, h) {
    if (this._canvasPool && this._canvasPool.length > 0) {
      for (let i = this._canvasPool.length - 1; i >= 0; i--) {
        const cv = this._canvasPool[i];
        if (cv.width === w && cv.height === h) {
          this._canvasPool.splice(i, 1);
          return cv;
        }
      }
      const cv = this._canvasPool.pop();
      cv.width = w; cv.height = h;
      return cv;
    }
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    return cv;
  },
  _releaseChunkCanvas(cv) {
    if (!cv) return;
    if (!this._canvasPool) this._canvasPool = [];
    const maxPool = this._isTouchDevice?.() ? 16 : 128;
    if (this._canvasPool.length < maxPool) {
      this._canvasPool.push(cv);
    } else {
      cv.width = 0; cv.height = 0;
    }
  },
  _clearRenderBatches() {
    if (this._chunkBitmaps) {
      for (const ch of this._chunkBitmaps.values()) {
        if (ch && ch.cv) this._releaseChunkCanvas(ch.cv);
      }
      this._chunkBitmaps.clear();
    }
    this._signBitmapCache = new WeakMap();
    this._complexCache = new WeakMap();
    this._batchPlan = null;
    this._dragExcludeVer++;
  },
  scene() {
    const objs = Level.data.objects;
    const cid = Level.data.currentLevelId || '__cur__';
    if (!this._sceneByLevel) this._sceneByLevel = new Map();
    if (!this._sceneVerByLevel) this._sceneVerByLevel = new Map();
    const expectedVer = this._sceneVerByLevel.get(cid);
    const cached = this._sceneByLevel.get(cid);
    if (cached && cached.src === objs && cached.len === objs.length && (expectedVer === undefined || cached.ver === expectedVer)) {
      this._scene = cached;
      return cached;
    }
    const lver = ++this._sceneVer;
    this._sceneVerByLevel.set(cid, lver);
    const sorted = objs.slice().sort((a, b) => a.layer - b.layer);
    const lights = [], fires = [], notesObjs = [], unlit = [], solids = [], oneWays = [], waterIgnores = [], builds = [], solidSigns = [], sofas = [], fragilePlanks = [], physicsSprites = [], prompts = [], teleportPoints = [], ladders = [], sprites = [], layer999Sprites = [];
    const byId = new Map();
    const indexMap = new WeakMap();
    const grid = new Map();
    const largeObjs = [];
    const SH = 256;

    for (let i = 0; i < sorted.length; i++) {
      const o = sorted[i];
      byId.set(o.id, o);
      indexMap.set(o, i);
      const t = o.type;
      if (t === 'pointLight') lights.push(o);
      else if (t === 'fire') fires.push(o);
      else if (t === 'notes') notesObjs.push(o);
      else if (t === 'build') {
        builds.push(o);
        if (Level.getCollisionMode(o) === 'oneWay') oneWays.push(o);
      }
      else if (t === 'ladder') ladders.push(o);
      else if (t === 'sign') {
        const cm = Level.getCollisionMode(o);
        if (cm === 'waterIgnore') waterIgnores.push(o);
        else if (cm === 'oneWay') oneWays.push(o);
        else if (cm !== 'none') solidSigns.push(o);
      } else if (t === 'sofa') {
        sofas.push(o);
        if (o.ignoreLighting) unlit.push(o);
        if ((o.layer || 0) >= 999) layer999Sprites.push(o);
        const cm = Level.getCollisionMode(o);
        if (cm === 'waterIgnore') waterIgnores.push(o);
        else if (cm === 'oneWay') oneWays.push(o);
        else if (cm !== 'none') solids.push(o);
      } else if (t === 'fragilePlank') {
        fragilePlanks.push(o);
        if (o.ignoreLighting) unlit.push(o);
        if ((o.layer || 0) >= 999) layer999Sprites.push(o);
        if (!o._broken) {
          const cm = Level.getCollisionMode(o);
          if (cm === 'waterIgnore') waterIgnores.push(o);
          else if (cm === 'oneWay') oneWays.push(o);
          else if (cm !== 'none') solids.push(o);
        }
      } else if (t === 'sprite' || t === 'image') {
        sprites.push(o);
        if (t === 'sprite' && o.physics) physicsSprites.push(o);
        if (o.ignoreLighting) unlit.push(o);
        if ((o.layer || 0) >= 999) layer999Sprites.push(o);
        const cm = Level.getCollisionMode(o);
        if (cm === 'waterIgnore') waterIgnores.push(o);
        else if (cm === 'oneWay') oneWays.push(o);
        else if (cm !== 'none') solids.push(o);
      } else if (t === 'textBlock') {
        unlit.push(o);
      }
      if (t === 'prompt' || t === 'teleportPoint') prompts.push(o);
      if (t === 'teleportPoint') teleportPoints.push(o);

      if (t === 'script' || t === 'teleportTrigger' || t === 'tweakGroup') continue;
      const rot = o.rotation || 0;
      const hw = rot ? Math.hypot(o.w || 0, o.h || 0) * 0.5 : Math.abs(o.w || 0) * 0.5;
      const hh = rot ? hw : Math.abs(o.h || 0) * 0.5;
      const pad = t === 'sign' ? 12 : (t === 'ladder' ? 16 : (t === 'sofa' || t === 'fragilePlank' || t === 'devText' || t === 'textBlock') ? 16 : (t === 'pointLight' || t === 'playerSpawn' || t === 'cameraTrigger' || t === 'teleportPoint' || t === 'prompt' || t === 'explosion' || t === 'fire' || t === 'notes' || t === 'spatialAudio') ? 32 : 24);
      const bw = hw + pad, bh = hh + pad;
      const gx0 = Math.floor((o.x - bw) / SH), gx1 = Math.floor((o.x + bw) / SH);
      const gy0 = Math.floor((o.y - bh) / SH), gy1 = Math.floor((o.y + bh) / SH);
      const entry = { o, sortIdx: i, bw, bh };
      if ((gx1 - gx0 + 1) * (gy1 - gy0 + 1) > 48) {
        largeObjs.push(entry);
      } else {
        for (let gy = gy0; gy <= gy1; gy++) {
          for (let gx = gx0; gx <= gx1; gx++) {
            const k = (gx + 1048576) * 2097152 + (gy + 1048576);
            let cell = grid.get(k);
            if (!cell) { cell = []; grid.set(k, cell); }
            cell.push(entry);
          }
        }
      }
    }
    const built = {
      src: objs, len: objs.length, ver: lver, levelId: cid, sorted,
      lights, fires, notesObjs, unlit, solids, oneWays, waterIgnores, builds, solidSigns, sofas, fragilePlanks, physicsSprites, prompts, teleportPoints, ladders, sprites, layer999Sprites, byId,
      indexMap, grid, largeObjs, SH
    };
    this._sceneByLevel.set(cid, built);
    this._scene = built;
    return built;
  },
  _queryBounds(sc, minX, minY, maxX, maxY, out, sortByLayer = false) {
    out.length = 0;
    const len = sc.sorted.length;
    if (len === 0) return out;
    if (this._qMark.length < len) this._qMark = new Uint32Array(len + 128);
    let stamp = ++this._qStamp;
    if (stamp === 0xffffffff) { this._qMark.fill(0); stamp = this._qStamp = 1; }
    const qMark = this._qMark;
    const dragIds = this._dragIds;
    const dynIds = this._scriptDynamicIds;
    const hasDrag = dragIds.size > 0;
    const hasDyn = dynIds.size > 0;
    const SH = sc.SH, grid = sc.grid;
    const gx0 = Math.floor(minX / SH), gx1 = Math.floor(maxX / SH);
    const gy0 = Math.floor(minY / SH), gy1 = Math.floor(maxY / SH);

    for (let gy = gy0; gy <= gy1; gy++) {
      const rowBase = (gy + 1048576);
      for (let gx = gx0; gx <= gx1; gx++) {
        const cell = grid.get((gx + 1048576) * 2097152 + rowBase);
        if (!cell) continue;
        for (let i = 0; i < cell.length; i++) {
          const it = cell[i];
          if (qMark[it.sortIdx] === stamp) continue;
          const o = it.o;
          if ((hasDrag && dragIds.has(o.id)) || (hasDyn && dynIds.has(o.id))) continue;
          qMark[it.sortIdx] = stamp;
          if (o.x + it.bw < minX || o.x - it.bw > maxX || o.y + it.bh < minY || o.y - it.bh > maxY) continue;
          out.push(it);
        }
      }
    }

    const large = sc.largeObjs;
    for (let i = 0; i < large.length; i++) {
      const it = large[i];
      if (qMark[it.sortIdx] === stamp) continue;
      const o = it.o;
      if ((hasDrag && dragIds.has(o.id)) || (hasDyn && dynIds.has(o.id))) continue;
      qMark[it.sortIdx] = stamp;
      if (o.x + it.bw < minX || o.x - it.bw > maxX || o.y + it.bh < minY || o.y - it.bh > maxY) continue;
      out.push(it);
    }

    if (hasDrag || hasDyn) {
      const addDynamicSet = (set) => {
        for (const id of set) {
          const o = sc.byId.get(id);
          if (!o || o.type === 'script') continue;
          const idx = sc.indexMap.get(o);
          if (idx === undefined || qMark[idx] === stamp) continue;
          qMark[idx] = stamp;
          const rot = o.rotation || 0;
          const hw = rot ? Math.hypot(o.w || 0, o.h || 0) * 0.5 : Math.abs(o.w || 0) * 0.5;
          const hh = rot ? hw : Math.abs(o.h || 0) * 0.5;
          const pad = 32;
          if (o.x + hw + pad < minX || o.x - hw - pad > maxX || o.y + hh + pad < minY || o.y - hh - pad > maxY) continue;
          out.push({ o, sortIdx: idx, bw: hw + pad, bh: hh + pad });
        }
      };
      if (hasDrag) addDynamicSet(dragIds);
      if (hasDyn) addDynamicSet(dynIds);
    }

    if (sortByLayer && out.length > 1) {
      out.sort((a, b) => a.sortIdx - b.sortIdx);
    }
    return out;
  },

  _syncDrawCallHook() {
    const c = this.c;
    if (!c) return;
    const want = !!this.showDebugInfo;
    if (want === this._drawHookActive) return;
    const drawMethods = ['fillRect', 'strokeRect', 'drawImage', 'fill', 'stroke', 'fillText', 'strokeText', 'putImageData'];
    if (want) {
      const self = this;
      const p = CanvasRenderingContext2D.prototype;
      c.fillRect = function (x, y, w, h) {
        if (self._countingDrawCalls) self._drawCalls++;
        return p.fillRect.call(this, x, y, w, h);
      };
      c.strokeRect = function (x, y, w, h) {
        if (self._countingDrawCalls) self._drawCalls++;
        return p.strokeRect.call(this, x, y, w, h);
      };
      c.fill = function (a, b) {
        if (self._countingDrawCalls) self._drawCalls++;
        if (b !== undefined) return p.fill.call(this, a, b);
        if (a !== undefined) return p.fill.call(this, a);
        return p.fill.call(this);
      };
      c.stroke = function (a) {
        if (self._countingDrawCalls) self._drawCalls++;
        return a !== undefined ? p.stroke.call(this, a) : p.stroke.call(this);
      };
      c.drawImage = function (img, a, b, c0, d, e, f, g, h) {
        if (self._countingDrawCalls) self._drawCalls++;
        if (e !== undefined) return p.drawImage.call(this, img, a, b, c0, d, e, f, g, h);
        if (c0 !== undefined) return p.drawImage.call(this, img, a, b, c0, d);
        return p.drawImage.call(this, img, a, b);
      };
      c.fillText = function (t, x, y, m) {
        if (self._countingDrawCalls) self._drawCalls++;
        return m !== undefined ? p.fillText.call(this, t, x, y, m) : p.fillText.call(this, t, x, y);
      };
      c.strokeText = function (t, x, y, m) {
        if (self._countingDrawCalls) self._drawCalls++;
        return m !== undefined ? p.strokeText.call(this, t, x, y, m) : p.strokeText.call(this, t, x, y);
      };
      c.putImageData = function (id, x, y, dx, dy, dw, dh) {
        if (self._countingDrawCalls) self._drawCalls++;
        return dx !== undefined ? p.putImageData.call(this, id, x, y, dx, dy, dw, dh) : p.putImageData.call(this, id, x, y);
      };
      this._drawHookActive = true;
    } else {
      for (let i = 0; i < drawMethods.length; i++) {
        delete c[drawMethods[i]];
      }
      this._drawHookActive = false;
    }
  },

  _cvRect: null,
  _getCvRect() {
    if (!this._cvRect && this.cv) {
      this._cvRect = this.cv.getBoundingClientRect();
    }
    return this._cvRect;
  },
  _updateCvRect() {
    if (this.cv) this._cvRect = this.cv.getBoundingClientRect();
  },

  init() {
    this.cv = document.getElementById('view');
    // Непрозрачный канвас быстрее; фон и так заливается целиком
    this.c = this.cv.getContext('2d', { alpha: false });
    this._syncDrawCallHook();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('scroll', () => { this._cvRect = null; }, { passive: true });
    if (typeof ResizeObserver !== 'undefined' && this.cv.parentElement) {
      this._resizeObserver = new ResizeObserver(() => this.resize());
      this._resizeObserver.observe(this.cv.parentElement);
    }
    this.resize();

    this.cv.addEventListener('mousedown', e => this.onDown(e));
    this.cv.addEventListener('touchstart', e => this.onTouchStart(e), { passive: false });
    this.cv.addEventListener('touchmove', e => this.onTouchMove(e), { passive: false });
    this.cv.addEventListener('touchend', e => this.onTouchEnd(e), { passive: false });
    this.cv.addEventListener('touchcancel', e => this.onTouchEnd(e), { passive: false });
    window.addEventListener('mousemove', e => this.onMove(e));
    window.addEventListener('mouseup', () => this.onUp());
    this.cv.addEventListener('mouseleave', () => { this.mouseInside = false; });
    this.cv.addEventListener('contextmenu', e => this.onContext(e));
    this.cv.addEventListener('wheel', e => this.onWheel(e), { passive: false });

    this.cv.addEventListener('dragover', e => { if (this.mode === 'edit' && !Builder.active && !SpriteEditor.active) e.preventDefault(); });
    this.cv.addEventListener('drop', e => {
      e.preventDefault();
      if (this.mode !== 'edit' || Builder.active || SpriteEditor.active) return;
      try {
        this._updateCvRect();
        const it = JSON.parse(e.dataTransfer.getData('text/coal-item'));
        const item = it.items?.[0] || it;
        if (item?.kind === 'sprite' && this.onDropSprite) this.onDropSprite(item.id, this.mouseToWorld(e));
        else if (item?.kind === 'image' && this.onDropImage) this.onDropImage(item.id, this.mouseToWorld(e));
      } catch (err) {}
    });
  },

  _touchActivated: false,
  _drawnPromptHits: [],
  _touchHoldState: null,
  _touchControlsEl: null,
  _touchStateSig: '',
  _touchHeldMap: { left: false, right: false, up: false, down: false, jump: false },

  _isTouchDevice() {
    if (this._touchActivated) return true;
    try {
      if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
      if (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) return true;
      if (typeof window !== 'undefined' && 'ontouchstart' in window) return true;
    } catch (_) {}
    return false;
  },

  _getInventoryLayout(viewW, viewH, count) {
    const safeCount = Math.max(1, count || 1);
    const isTouch = !!(this._isTouchDevice && this._isTouchDevice());
    const isNarrow = viewW < 640;
    const maxSlot = (isTouch && isNarrow) ? 44 : 54;
    const minSlot = (isTouch && isNarrow) ? 32 : 38;
    const gap = viewW < 460 ? 5 : 8;
    const sidePad = (isTouch && viewW < 520) ? 18 : 20;
    const fitSlot = Math.floor((viewW - sidePad - (safeCount - 1) * gap) / safeCount);
    const slotW = Math.max(minSlot, Math.min(maxSlot, fitSlot));
    const totalW = safeCount * slotW + (safeCount - 1) * gap;
    let safeBottom = 0;
    if (isTouch && typeof getComputedStyle === 'function' && document.documentElement) {
      try {
        if (this._safeBottomCache == null) {
          const probe = document.createElement('div');
          probe.style.cssText = 'position:fixed;bottom:0;height:env(safe-area-inset-bottom,0px);width:0;pointer-events:none;visibility:hidden;';
          document.body.appendChild(probe);
          this._safeBottomCache = Math.max(0, Math.round(probe.getBoundingClientRect().height || 0));
          probe.remove();
        }
        safeBottom = this._safeBottomCache;
      } catch (_) {}
    }
    const bottomMargin = (isTouch ? (isNarrow ? 18 : 16) : 16) + safeBottom;
    const startX = (viewW - totalW) / 2;
    const startY = Math.max(58, viewH - slotW - bottomMargin);
    return { slotW, gap, totalW, startX, startY, bottomMargin };
  },

  _hitTestPrompt(localX, localY) {
    const hits = this._drawnPromptHits;
    if (!Array.isArray(hits) || !hits.length) return null;
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (localX >= h.x && localX <= h.x + h.w && localY >= h.y && localY <= h.y + h.h) {
        return h;
      }
    }
    return null;
  },

  _executeLadderAction(p, ladderInfo) {
    if (!p || !ladderInfo) return false;
    if (p.ladderId) {
      const sc = this.scene();
      const activeLadder = sc.byId.get(p.ladderId);
      p.ladderId = null;
      p.vx = 0; p.vy = 0;
      p.grounded = false; p.coyoteTimer = 0; p.jumpBufferTimer = 0; p._prevGrounded = false;
      if (activeLadder) {
        const hh = Math.max(8, (activeLadder.h || 96) * 0.5);
        const topLy = -hh;
        const curLy = this._ladderWorldToLocal(activeLadder, p.x, p.y).y;
        if (curLy <= topLy + p.r * 1.15) {
          const topOut = this._ladderLocalToWorld(activeLadder, 0, topLy - p.r - 0.5);
          if (!this.collides(topOut.x, topOut.y, p.r)) {
            p.x = topOut.x;
            p.y = topOut.y;
          }
        }
      }
      p.ladderPromptInfo = null;
      return true;
    }
    const ld = ladderInfo.ladder;
    if (!ld) return false;
    const hh = Math.max(8, (ld.h || 96) * 0.5);
    const topLy = -hh, botLy = hh;
    const topClamp = topLy - p.r * 0.15;
    const botClamp = botLy - p.r * 0.85;
    const minLy = Math.min(topClamp, botClamp);
    const maxLy = Math.max(topClamp, botClamp);
    const loc = this._ladderWorldToLocal(ld, p.x, p.y);
    const startLy = Math.max(minLy, Math.min(maxLy, loc.y));
    const pos = this._ladderLocalToWorld(ld, 0, startLy);
    p.ladderId = ld.id;
    p.x = pos.x; p.y = pos.y;
    p.vx = 0; p.vy = 0;
    p.grounded = false; p.coyoteTimer = 0; p.jumpBufferTimer = 0; p._prevGrounded = false;
    p.ladderPromptInfo = {
      ladder: ld, x: p.x, y: p.y - p.r - 20,
      actionText: ld.exitText || 'Exit', objectText: ld.name || 'Ladder', keyCode: 'E'
    };
    return true;
  },

  _startPromptInteraction(hit) {
    if (!hit || hit.locked || this.isInputLocked()) return false;
    const p = this.play;
    if (!p) return false;
    if (hit.kind === 'ladder') {
      return this._executeLadderAction(p, hit.obj);
    }
    if (hit.kind === 'sofa') {
      if (p.sofaId) {
        const activeSofa = this.scene().byId.get(p.sofaId);
        if (activeSofa) this._dismountSofa(p, activeSofa);
        return true;
      }
      const sf = hit.obj?.sofa;
      if (sf) {
        const holdDur = Math.max(0, Number(hit.holdDuration) || 0);
        if (holdDur > 0) {
          this._touchHoldState = { kind: 'sofa', sofa: sf, obj: hit.obj, key: (sf.prompt?.keyCode || 'E').trim().toLowerCase() };
          p.keys[this._touchHoldState.key] = true;
        } else {
          this._sitOnSofa(sf, 1);
        }
        return true;
      }
      return false;
    }
    // Regular prompt
    const prObj = hit.obj;
    if (!prObj) return false;
    const holdDur = Math.max(0, Number(hit.holdDuration) || 0);
    if (holdDur > 0) {
      const key = (prObj.prompt?.keyCode || 'E').trim().toLowerCase();
      this._touchHoldState = { kind: 'prompt', obj: prObj, key };
      p.keys[key] = true;
    } else {
      this.triggerPrompt(prObj);
    }
    return true;
  },

  _releaseTouchHold() {
    if (!this._touchHoldState) return;
    const st = this._touchHoldState;
    this._touchHoldState = null;
    if (this.play?.keys && st.key) {
      this.play.keys[st.key] = false;
    }
    if (this.play) this.play.promptHoldTimer = 0;
  },

  onTouchStart(e) {
    this._touchActivated = true;
    if (this.mode !== 'play') return;
    if (!e.touches || !e.touches.length) return;
    e.preventDefault();
    const t = e.changedTouches ? e.changedTouches[0] : e.touches[0];
    if (!t) return;
    const rect = this._getCvRect();
    const localX = rect ? (t.clientX - rect.left) : t.clientX;
    const localY = rect ? (t.clientY - rect.top) : t.clientY;

    if (typeof Coop !== 'undefined' && (Coop.isSplitScreen ? Coop.isSplitScreen() : Coop.active) && rect) {
      const halfW = Math.floor(this.cv.width / 2);
      const clickedId = localX >= halfW ? 'peer1' : 'host';
      if (clickedId !== Coop.activePlayerId) {
        const targetRec = Coop.players.get(clickedId);
        if (targetRec && targetRec.connected) Coop.switchActivePlayer(clickedId);
        else return;
      }
    }

    if (this.isInputLocked()) return;

    // 1. Prompt direct tap (ignores keycap)
    const promptHit = this._hitTestPrompt(localX, localY);
    if (promptHit) {
      this._startPromptInteraction(promptHit);
      return;
    }

    // 2. Inventory slot tap
    if (ScriptEngine.inventory.length > 0) {
      const isSplit = typeof Coop !== 'undefined' && (Coop.isSplitScreen ? Coop.isSplitScreen() : Coop.active);
      const viewW = isSplit ? Math.floor(this.cv.width / 2) : this.cv.width;
      const offsetX = (isSplit && Coop.activePlayerId === 'peer1') ? Math.floor(this.cv.width / 2) : 0;
      const relX = localX - offsetX;
      const inv = this._getInventoryLayout(viewW, this.cv.height, ScriptEngine.inventory.length);
      if (localY >= inv.startY && localY <= inv.startY + inv.slotW) {
        const idx = Math.floor((relX - inv.startX) / (inv.slotW + inv.gap));
        if (idx >= 0 && idx < ScriptEngine.inventory.length) {
          ScriptEngine.activeSlotIdx = ScriptEngine.activeSlotIdx === idx ? -1 : idx;
          return;
        }
      }
    }

    // 3. Fallback point-and-click movement on canvas tap
    if (this.play.controlsEnabled !== false) {
      const ctrlMode = (typeof GameMenu !== 'undefined' && GameMenu.getEffectiveControlMode)
        ? GameMenu.getEffectiveControlMode() : 'hybrid';
      if (ctrlMode === 'point-and-click' || ctrlMode === 'hybrid') {
        const w = this.playScreenToWorld({ clientX: t.clientX, clientY: t.clientY });
        if (w && this._isPointWithinWalls(w.x, w.y)) {
          this.play._playPointerDown = true;
          this.play.moveTarget = { x: w.x, y: w.y };
          this.play.moveRing = { x: w.x, y: w.y, t: 1.0 };
          this.play._stuckTime = 0;
          this.play._lastTargetDist = Math.hypot(w.x - this.play.x, w.y - this.play.y);
        }
      }
    }
  },

  onTouchMove(e) {
    if (this.mode !== 'play') return;
    e.preventDefault();
    if (this._touchHoldState) return;
    if (this.play._playPointerDown && !this.isInputLocked() && this.play.controlsEnabled !== false && e.touches?.length) {
      const t = e.touches[0];
      const w = this.playScreenToWorld({ clientX: t.clientX, clientY: t.clientY });
      if (w && this._isPointWithinWalls(w.x, w.y)) {
        this.play.moveTarget = { x: w.x, y: w.y };
      }
    }
  },

  onTouchEnd(e) {
    if (this.mode !== 'play') return;
    e.preventDefault();
    this._releaseTouchHold();
    this.play._playPointerDown = false;
  },

  ensureTouchControls() {
    if (this._touchControlsEl) return this._touchControlsEl;
    const host = document.getElementById('viewport-wrap') || document.body;
    const root = document.createElement('div');
    root.id = 'mobile-game-controls';
    root.className = 'mgc-root hidden';
    root.innerHTML = `
      <div class="mgc-left">
        <div class="mgc-joystick" id="mgc-joystick">
          <div class="mgc-joy-knob" id="mgc-joy-knob"></div>
        </div>
        <div class="mgc-side-move hidden" id="mgc-side-move">
          <button type="button" class="mgc-btn mgc-arrow" data-mgc-key="left" aria-label="Влево">◀</button>
          <button type="button" class="mgc-btn mgc-arrow" data-mgc-key="right" aria-label="Вправо">▶</button>
        </div>
        <div class="mgc-ladder-move hidden" id="mgc-ladder-move">
          <button type="button" class="mgc-btn mgc-arrow" data-mgc-key="up" aria-label="Вверх">▲</button>
          <button type="button" class="mgc-btn mgc-arrow" data-mgc-key="down" aria-label="Вниз">▼</button>
        </div>
      </div>
      <div class="mgc-right">
        <button type="button" class="mgc-btn mgc-action hidden" id="mgc-btn-action" aria-label="Действие">E</button>
        <button type="button" class="mgc-btn mgc-jump hidden" id="mgc-btn-jump" aria-label="Прыжок">▲</button>
      </div>
    `;
    host.appendChild(root);

    // Hold buttons helper with multi-touch pointer capture
    const bindHold = (btn, onSet) => {
      if (!btn) return;
      let activePid = null;
      const start = (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._touchActivated = true;
        if (activePid !== null) return;
        activePid = e.pointerId;
        try { btn.setPointerCapture(e.pointerId); } catch (_) {}
        btn.classList.add('is-pressed');
        onSet(true);
      };
      const end = (e) => {
        if (activePid !== null && e.pointerId !== activePid) return;
        activePid = null;
        btn.classList.remove('is-pressed');
        onSet(false);
      };
      btn.addEventListener('pointerdown', start);
      btn.addEventListener('pointerup', end);
      btn.addEventListener('pointercancel', end);
      btn.addEventListener('lostpointercapture', end);
    };

    root.querySelectorAll('[data-mgc-key]').forEach(btn => {
      const k = btn.dataset.mgcKey;
      const map = { left: 'a', right: 'd', up: 'w', down: 's' };
      const keyName = map[k];
      bindHold(btn, (down) => {
        this._touchHeldMap[k] = down;
        if (this.play?.keys && keyName) {
          this.play.keys[keyName] = down;
          if (down) this.play.moveTarget = null;
        }
      });
    });

    // Jump button
    bindHold(root.querySelector('#mgc-btn-jump'), (down) => {
      this._touchHeldMap.jump = down;
      if (this.play?.keys) {
        this.play.keys.space = down;
        if (down && this.play.controlsEnabled !== false) {
          this.play.jumpBufferTimer = 0.15;
        }
      }
    });

    // Contextual action button (prompt / ladder / sofa)
    const actionBtn = root.querySelector('#mgc-btn-action');
    if (actionBtn) {
      let actionPid = null;
      actionBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._touchActivated = true;
        if (actionPid !== null) return;
        actionPid = e.pointerId;
        try { actionBtn.setPointerCapture(e.pointerId); } catch (_) {}
        actionBtn.classList.add('is-pressed');
        const p = this.play;
        if (!p) return;
        if (p.activePromptObj) {
          const holdDur = Math.max(0, Number(p.activePromptObj.prompt?.holdDuration) || 0);
          this._startPromptInteraction({ kind: 'prompt', obj: p.activePromptObj, holdDuration: holdDur, locked: false });
        } else if (p.ladderPromptInfo || p.ladderId) {
          this._executeLadderAction(p, p.ladderPromptInfo || { ladder: this.scene().byId.get(p.ladderId) });
        } else if (p.sofaPromptInfo || p.sofaId) {
          this._startPromptInteraction({ kind: 'sofa', obj: p.sofaPromptInfo, holdDuration: p.sofaPromptInfo?.holdDuration || 0, locked: false });
        }
      });
      const releaseAction = (e) => {
        if (actionPid !== null && e.pointerId !== actionPid) return;
        actionPid = null;
        actionBtn.classList.remove('is-pressed');
        this._releaseTouchHold();
      };
      actionBtn.addEventListener('pointerup', releaseAction);
      actionBtn.addEventListener('pointercancel', releaseAction);
      actionBtn.addEventListener('lostpointercapture', releaseAction);
    }

    // Virtual joystick for top-down levels
    const joy = root.querySelector('#mgc-joystick');
    const knob = root.querySelector('#mgc-joy-knob');
    if (joy && knob) {
      let joyPid = null;
      const maxR = 36;
      const setJoy = (clientX, clientY) => {
        const r = joy.getBoundingClientRect();
        const cx = r.left + r.width * 0.5;
        const cy = r.top + r.height * 0.5;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) { dx = (dx / dist) * maxR; dy = (dy / dist) * maxR; }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        const dead = 10;
        const p = this.play;
        if (p?.keys) {
          const left = dx < -dead, right = dx > dead, up = dy < -dead, down = dy > dead;
          p.keys.a = left; p.keys.d = right; p.keys.w = up; p.keys.s = down;
          if (left || right || up || down) p.moveTarget = null;
        }
      };
      const resetJoy = (e) => {
        if (joyPid !== null && e && e.pointerId !== joyPid) return;
        joyPid = null;
        knob.style.transform = 'translate(0px, 0px)';
        if (this.play?.keys) {
          this.play.keys.a = false; this.play.keys.d = false;
          this.play.keys.w = false; this.play.keys.s = false;
        }
      };
      joy.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._touchActivated = true;
        if (joyPid !== null) return;
        joyPid = e.pointerId;
        try { joy.setPointerCapture(e.pointerId); } catch (_) {}
        setJoy(e.clientX, e.clientY);
      });
      joy.addEventListener('pointermove', (e) => {
        if (joyPid !== e.pointerId) return;
        e.preventDefault();
        setJoy(e.clientX, e.clientY);
      });
      joy.addEventListener('pointerup', resetJoy);
      joy.addEventListener('pointercancel', resetJoy);
      joy.addEventListener('lostpointercapture', resetJoy);
    }

    this._touchControlsEl = root;
    return root;
  },

  syncTouchControls(widgetBlocking = false) {
    const show = this.mode === 'play'
      && this._isTouchDevice()
      && !widgetBlocking
      && !this.transition.active
      && !this.trainCrash.active
      && !(typeof CoalEvents !== 'undefined' && CoalEvents.isChoiceOrEndingOpen?.());

    if (!show) {
      if (this._touchControlsEl && !this._touchControlsEl.classList.contains('hidden')) {
        this._touchControlsEl.classList.add('hidden');
        this._releaseTouchHold();
      }
      this._touchStateSig = 'off';
      return;
    }

    const root = this.ensureTouchControls();
    const isSide = typeof Level !== 'undefined' && !!Level.isSideView?.();
    const p = this.play;
    const onLadder = !!(p && p.ladderId);
    const hasPrompt = !!(p && (p.activePromptObj || p.ladderPromptInfo || p.sofaPromptInfo || p.ladderId || p.sofaId));
    let actionLabel = 'OK';
    if (p?.activePromptObj) actionLabel = (p.activePromptObj.prompt?.actionText || 'Действие').slice(0, 12);
    else if (p?.ladderId) actionLabel = 'Слезать';
    else if (p?.ladderPromptInfo) actionLabel = 'Лезть';
    else if (p?.sofaId) actionLabel = 'Встать';
    else if (p?.sofaPromptInfo) actionLabel = (p.sofaPromptInfo.actionText || 'Сесть').slice(0, 12);

    const sig = `${isSide ? 1 : 0}|${onLadder ? 1 : 0}|${hasPrompt ? 1 : 0}|${actionLabel}`;
    if (sig === this._touchStateSig && !root.classList.contains('hidden')) return;
    this._touchStateSig = sig;

    root.classList.remove('hidden');
    root.querySelector('#mgc-joystick')?.classList.toggle('hidden', isSide || onLadder);
    root.querySelector('#mgc-side-move')?.classList.toggle('hidden', !isSide || onLadder);
    root.querySelector('#mgc-ladder-move')?.classList.toggle('hidden', !onLadder);
    root.querySelector('#mgc-btn-jump')?.classList.toggle('hidden', !isSide || onLadder);
    const actBtn = root.querySelector('#mgc-btn-action');
    if (actBtn) {
      actBtn.classList.toggle('hidden', !hasPrompt);
      actBtn.textContent = actionLabel;
    }
  },

  resize() {
    if (!this.cv || !this.cv.parentElement) return;
    const r = this.cv.parentElement.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    if (this.cv.width !== w) this.cv.width = w;
    if (this.cv.height !== h) this.cv.height = h;
    this._updateCvRect();
  },

  screenToWorld(sx, sy) {
    return { x: (sx - this.cv.width / 2) / this.cam.zoom + this.cam.x, y: (sy - this.cv.height / 2) / this.cam.zoom + this.cam.y };
  },
  playScreenToWorld(e) {
    const r = this._getCvRect();
    if (!r) return null;
    let sx = e.clientX - r.left;
    const sy = e.clientY - r.top;
    let vw = this.cv.width;
    if (typeof Coop !== 'undefined' && (Coop.isSplitScreen ? Coop.isSplitScreen() : Coop.active)) {
      const halfW = Math.floor(vw / 2);
      if (Coop.activePlayerId === 'peer1') {
        sx -= halfW;
        vw = vw - halfW;
      } else {
        vw = halfW;
      }
    }
    const z = this.play.zoom || 1.6;
    return { x: (sx - vw / 2) / z + this.play.camX, y: (sy - this.cv.height / 2) / z + this.play.camY };
  },
  triggerSkinTransform(prevSkin) {
    this.play._prevSkin = prevSkin || this.play.skin || null;
    this.play.skinAnim = 1.0;
  },
  _ensureSkinPixBuffers() {
    if (!this._skinPixOldCv) {
      this._skinPixOldCv = document.createElement('canvas');
      this._skinPixOldCv.width = 64;
      this._skinPixOldCv.height = 64;
      this._skinPixOldCtx = this._skinPixOldCv.getContext('2d', { willReadFrequently: true });
    }
    if (!this._skinPixTmpCv) {
      this._skinPixTmpCv = document.createElement('canvas');
      this._skinPixTmpCv.width = 64;
      this._skinPixTmpCv.height = 64;
      this._skinPixTmpCtx = this._skinPixTmpCv.getContext('2d', { willReadFrequently: true });
    }
  },
  _drawPixelSkinTransition(c, p, sAnim, viewMode, facing) {
    this._ensureSkinPixBuffers();
    const S = 64, HALF = 32;
    const oldSkin = p._prevSkin || p.skin || SKINS[0];
    const newSkin = p.skin || SKINS[0];
    const prog = Math.max(0, Math.min(1, 1 - sAnim)); // 0 -> 1

    const oCtx = this._skinPixOldCtx;
    const tCtx = this._skinPixTmpCtx;
    oCtx.clearRect(0, 0, S, S);
    oCtx.save();
    oCtx.translate(HALF, HALF);
    drawCustomCharacter(oCtx, p.angle, oldSkin, 1.25, viewMode, facing);
    oCtx.restore();

    if (prog < 0.46) {
      // Phase 1: old skin pixelates heavily into chunky blocks (no scaling)
      const u = prog / 0.46;
      const e = u * u * (3 - 2 * u);
      const res = Math.max(7, Math.round(44 - 37 * e));
      tCtx.clearRect(0, 0, S, S);
      tCtx.imageSmoothingEnabled = false;
      tCtx.drawImage(this._skinPixOldCv, 0, 0, S, S, 0, 0, res, res);
      c.save();
      c.imageSmoothingEnabled = false;
      c.drawImage(this._skinPixTmpCv, 0, 0, res, res, -HALF, -HALF, S, S);
      c.restore();
    } else {
      // Phase 2: chunky pixels dissolve cell-by-cell revealing crisp new skin
      const t = (prog - 0.46) / 0.54; // 0 -> 1
      drawCustomCharacter(c, p.angle, newSkin, 1.25, viewMode, facing);

      const grid = 8;
      const cell = S / grid;
      tCtx.clearRect(0, 0, grid, grid);
      tCtx.imageSmoothingEnabled = false;
      tCtx.drawImage(this._skinPixOldCv, 0, 0, S, S, 0, 0, grid, grid);
      const img = tCtx.getImageData(0, 0, grid, grid).data;

      c.save();
      for (let gy = 0; gy < grid; gy++) {
        for (let gx = 0; gx < grid; gx++) {
          const idx = (gy * grid + gx) * 4;
          const a = img[idx + 3];
          if (a < 28) continue;
          const h = ((gx * 37 + gy * 17 + (gx ^ gy) * 13) & 63) / 64;
          const thresh = h * 0.82;
          if (t >= thresh + 0.18) continue;
          const fade = t <= thresh ? 1 : Math.max(0, 1 - (t - thresh) / 0.18);
          const sz = cell * fade;
          const px = -HALF + gx * cell + (cell - sz) * 0.5;
          const py = -HALF + gy * cell + (cell - sz) * 0.5;
          c.fillStyle = `rgba(${img[idx]},${img[idx + 1]},${img[idx + 2]},${((a / 255) * fade).toFixed(2)})`;
          c.fillRect(px, py, sz, sz);
        }
      }
      c.restore();
    }
  },
  _getFloorHitAt(wx, wy) {
    const sc = this.scene();
    if (!sc || !Array.isArray(sc.builds) || !sc.builds.length) return null;
    const DEG2RAD = Math.PI / 180;
    for (let i = sc.builds.length - 1; i >= 0; i--) {
      const o = sc.builds[i];
      if (!o || o.active === false || o.visible === false || !o.cells || !o.cells.length) continue;
      const rot = o.rotation || 0;
      const dxw = wx - o.x, dyw = wy - o.y;
      let lx, ly;
      if (rot === 0) {
        lx = dxw; ly = dyw;
      } else {
        const a = -rot * DEG2RAD;
        const cs = Math.cos(a), sn = Math.sin(a);
        lx = dxw * cs - dyw * sn; ly = dxw * sn + dyw * cs;
      }
      if (Math.abs(lx) > o.w * 0.5 + 1 || Math.abs(ly) > o.h * 0.5 + 1) continue;
      const prep = getPrep(o);
      const floors = prep.floors;
      if (!floors || !floors.length) continue;
      for (let j = 0; j < floors.length; j++) {
        const q = floors[j];
        if (lx >= q.x - 0.5 && lx <= q.x + q.s + 0.5 && ly >= q.y - 0.5 && ly <= q.y + q.s + 0.5) {
          return { obj: o, cell: q };
        }
      }
    }
    return null;
  },
  _isPointOnIce(wx, wy) {
    const sc = this.scene();
    if (!sc || !Array.isArray(sc.builds) || !sc.builds.length) return false;
    const DEG2RAD = Math.PI / 180;
    for (let i = sc.builds.length - 1; i >= 0; i--) {
      const o = sc.builds[i];
      if (!o || o.active === false || o.visible === false || !o.cells || !o.cells.length) continue;
      if (Level.getCollisionMode(o) === 'none') continue;
      const prep = getPrep(o);
      const ices = prep.ices;
      if (!ices || !ices.length) continue;
      const rot = o.rotation || 0;
      const dxw = wx - o.x, dyw = wy - o.y;
      let lx, ly;
      if (rot === 0) {
        lx = dxw; ly = dyw;
      } else {
        const a = -rot * DEG2RAD;
        const cs = Math.cos(a), sn = Math.sin(a);
        lx = dxw * cs - dyw * sn; ly = dxw * sn + dyw * cs;
      }
      if (Math.abs(lx) > o.w * 0.5 + 2 || Math.abs(ly) > o.h * 0.5 + 2) continue;
      for (let j = 0; j < ices.length; j++) {
        const q = ices[j];
        if (lx >= q.x - 0.5 && lx <= q.x + q.s + 0.5 && ly >= q.y - 0.5 && ly <= q.y + q.s + 0.5) {
          return true;
        }
      }
    }
    return false;
  },
  _isPlayerOnIce(p, isSide) {
    if (!p) return false;
    if (!isSide) return this._isPointOnIce(p.x, p.y);
    const keepOnSeam = p._wasOnIce && (p.coyoteTimer || 0) > 0.04;
    if (!p.grounded && !keepOnSeam) return false;
    const footY = p.y + p.r + (p.grounded ? 2.5 : 4.0);
    const footHw = this._sideFootHalfW(p.r) * 0.72;
    return this._isPointOnIce(p.x, footY)
      || this._isPointOnIce(p.x - footHw, footY)
      || this._isPointOnIce(p.x + footHw, footY);
  },
  _getWallBounds() {
    const sc = this.scene();
    if (!sc || !Array.isArray(sc.list)) return null;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, found = false;
    for (let i = 0; i < sc.list.length; i++) {
      const o = sc.list[i];
      if (!o || o.type !== 'build') continue;
      if (o.active === false || o.visible === false) continue;
      const cm = Level.getCollisionMode ? Level.getCollisionMode(o) : 'solid';
      if (cm === 'none' || cm === 'waterIgnore') continue;
      const hw = Math.abs(o.w || 0) * 0.5;
      const hh = Math.abs(o.h || 0) * 0.5;
      if (!(hw > 0 && hh > 0)) continue;
      const rot = (o.rotation || 0) * (Math.PI / 180);
      const cs = Math.abs(Math.cos(rot)), sn = Math.abs(Math.sin(rot));
      const bhw = hw * cs + hh * sn;
      const bhh = hw * sn + hh * cs;
      if (o.x - bhw < minX) minX = o.x - bhw;
      if (o.x + bhw > maxX) maxX = o.x + bhw;
      if (o.y - bhh < minY) minY = o.y - bhh;
      if (o.y + bhh > maxY) maxY = o.y + bhh;
      found = true;
    }
    return found ? { minX, maxX, minY, maxY } : null;
  },
  _rayHitsWall(x0, y0, dx, dy, maxDist, step = 12) {
    for (let d = step; d <= maxDist; d += step) {
      if (this.collidesWalls(x0 + dx * d, y0 + dy * d, 2)) return true;
    }
    return false;
  },
  _isPointWithinWalls(wx, wy) {
    const p = this.play;
    if (this.collides(wx, wy, p.r) || this.collidesWalls(wx, wy, p.r)) return false;
    const isSide = typeof Level !== 'undefined' && Level.getCurrentLevel?.()?.cameraMode === 'side';
    if (!isSide) {
      // Check if player stands on a build floor; if so, never allow the ray to leave it
      let originX = p.x, originY = p.y;
      let startHit = this._getFloorHitAt(originX, originY);
      if (!startHit) {
        const probe = Math.max(2, (p.r || 10) * 0.6);
        const offsets = [[probe, 0], [-probe, 0], [0, probe], [0, -probe]];
        for (const [ox, oy] of offsets) {
          const h = this._getFloorHitAt(p.x + ox, p.y + oy);
          if (h) { startHit = h; originX = p.x + ox; originY = p.y + oy; break; }
        }
      }
      if (startHit) {
        const targetHit = this._getFloorHitAt(wx, wy);
        if (!targetHit) return false;
        const dx = wx - originX, dy = wy - originY;
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
          const cellSize = startHit.cell.s || 24;
          const step = Math.max(4, Math.min(8, cellSize * 0.3));
          for (let d = step; d < dist; d += step) {
            const t = d / dist;
            const sx = originX + dx * t;
            const sy = originY + dy * t;
            if (this.collidesWalls(sx, sy, 2)) return false;
            if (!this._getFloorHitAt(sx, sy)) return false;
          }
        }
        return true;
      }
    }
    const b = this._getWallBounds();
    if (!b) return true;
    const pad = 4;
    const playerInBox = p.x >= b.minX - pad && p.x <= b.maxX + pad && p.y >= b.minY - pad && p.y <= b.maxY + pad;
    if (playerInBox) {
      if (wx < b.minX + pad || wx > b.maxX - pad || wy < b.minY + pad || wy > b.maxY - pad) {
        return false;
      }
    }
    return true;
  },
  mouseToWorld(e) {
    const r = this._getCvRect();
    return this.screenToWorld(e.clientX - r.left, e.clientY - r.top);
  },
  snapVal(v) { return this.snap ? Math.round(v / this.snapStep) * this.snapStep : v; },

  toLocal(o, wx, wy) { return this.toLocalFrom(o.x, o.y, o.rotation || 0, wx, wy); },
  toLocalFrom(ox, oy, rotDeg, wx, wy) {
    const dx = wx - ox, dy = wy - oy, a = -(rotDeg || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  },

  hit(o, wx, wy) {
    const l = this.toLocal(o, wx, wy);
    if (Math.abs(l.x) > o.w / 2 || Math.abs(l.y) > o.h / 2) return false;
    if (o.type === 'build') {
      return o.cells.some(q => l.x >= q.x && l.x < q.x + q.s && l.y >= q.y && l.y < q.y + q.s);
    }
    return true;
  },

  _sorted() { return this.scene().sorted.slice().reverse(); },
  pickObject(wx, wy) {
    const sc = this.scene();
    const list = this._queryBounds(sc, wx - 1, wy - 1, wx + 1, wy + 1, this._pickScratch, true);
    for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i].o;
      if (!o.locked && o.type !== 'script' && o.type !== 'teleportTrigger' && o.type !== 'tweakGroup' && this.hit(o, wx, wy)) return o;
    }
    return null;
  },
  pickAny(wx, wy) {
    const sc = this.scene();
    const list = this._queryBounds(sc, wx - 1, wy - 1, wx + 1, wy + 1, this._pickScratch, true);
    for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i].o;
      if (o.type !== 'script' && o.type !== 'teleportTrigger' && o.type !== 'tweakGroup' && this.hit(o, wx, wy)) return o;
    }
    return null;
  },

  handlesOf(o) {
    const hw = o.w / 2, hh = o.h / 2;
    return [{ k: 'nw', x: -hw, y: -hh }, { k: 'n', x: 0, y: -hh }, { k: 'ne', x: hw, y: -hh }, { k: 'e', x: hw, y: 0 }, { k: 'se', x: hw, y: hh }, { k: 's', x: 0, y: hh }, { k: 'sw', x: -hw, y: hh }, { k: 'w', x: -hw, y: 0 }];
  },
  canResize: o => o && (o.type === 'sprite' || o.type === 'image' || o.type === 'build' || o.type === 'sign' || o.type === 'ladder' || o.type === 'sofa' || o.type === 'fragilePlank' || o.type === 'devText' || o.type === 'textBlock'),
  pickHandle(o, wx, wy) {
    if (!this.canResize(o)) return null;
    const l = this.toLocal(o, wx, wy), tol = 12 / this.cam.zoom;
    return this.handlesOf(o).find(h => Math.abs(l.x - h.x) <= tol && Math.abs(l.y - h.y) <= tol)?.k || null;
  },

  rotateHandlePos: o => ({ x: 0, y: -o.h / 2 - 22 / Viewport.cam.zoom }),
  pickRotateHandle(o, wx, wy) {
    const l = this.toLocal(o, wx, wy), p = this.rotateHandlePos(o);
    return Math.hypot(l.x - p.x, l.y - p.y) <= 12 / this.cam.zoom;
  },

  pickGizmoAxis(o, wx, wy) {
    const l = this.toLocal(o, wx, wy), z = this.cam.zoom, len = this.GIZMO_LEN / z, tol = this.GIZMO_HIT / z;
    if (Math.hypot(l.x, l.y) < 10 / z) return 'free';
    if (Math.abs(l.y) < tol && l.x > 6 / z && l.x < len + tol) return 'x';
    if (Math.abs(l.x) < tol && l.y > 6 / z && l.y < len + tol) return 'y';
    return null;
  },

  getGroupCenter(objs) {
    if (!objs.length) return { x: 0, y: 0 };
    return { x: objs.reduce((acc, o) => acc + o.x, 0) / objs.length, y: objs.reduce((acc, o) => acc + o.y, 0) / objs.length };
  },

  saveCurrentLevelCam() {
    if (this.mode === 'play' || typeof Level === 'undefined') return;
    const cur = Level.getCurrentLevel?.();
    if (!cur) return;
    cur.editorCam = {
      x: Number.isFinite(this.cam.x) ? this.cam.x : 0,
      y: Number.isFinite(this.cam.y) ? this.cam.y : 0,
      zoom: Number.isFinite(this.cam.zoom) ? this.cam.zoom : 1.6
    };
  },

  restoreLevelCam(lvl = null) {
    if (this.mode === 'play' || typeof Level === 'undefined') return;
    const target = lvl || Level.getCurrentLevel?.();
    if (!target) return;
    if (target.editorCam && Number.isFinite(target.editorCam.x) && Number.isFinite(target.editorCam.y) && Number.isFinite(target.editorCam.zoom)) {
      this.cam.x = target.editorCam.x;
      this.cam.y = target.editorCam.y;
      this.cam.zoom = Math.min(16, Math.max(0.2, target.editorCam.zoom));
    } else {
      const spawn = (target.objects || []).find(o => o && o.type === 'playerSpawn');
      this.cam.x = spawn && Number.isFinite(spawn.x) ? spawn.x : 0;
      this.cam.y = spawn && Number.isFinite(spawn.y) ? spawn.y : 0;
      this.cam.zoom = 1.6;
      target.editorCam = { x: this.cam.x, y: this.cam.y, zoom: this.cam.zoom };
    }
  },

  onWheel(e) {
    e.preventDefault();
    if (this.mode === 'play') {
      if (this.isInputLocked()) return;
      const cam = Level.data.camera;
      if (!cam.allowZoom) return;
      const lo = Math.min(cam.minZoom, cam.maxZoom), hi = Math.max(cam.minZoom, cam.maxZoom);
      this.play.zoom = Math.min(hi, Math.max(lo, this.play.zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
      if (this.camCutscene.returning) this.camCutscene.normalZoom = this.play.zoom;
      return;
    }
    if (document.body.classList.contains('standalone-game-mode')) return;
    const b = this.mouseToWorld(e);
    this.cam.zoom = Math.min(16, Math.max(0.2, this.cam.zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
    const a = this.mouseToWorld(e);
    this.cam.x += b.x - a.x; this.cam.y += b.y - a.y;
    this.saveCurrentLevelCam();
  },

  onContext(e) {
    e.preventDefault();
    if (this.mode === 'play' || Builder.active || SpriteEditor.active) return;
    const w = this.mouseToWorld(e);
    this.onContextMenu?.(e.clientX, e.clientY, w, this.pickAny(w.x, w.y));
  },

  onDown(e) {
    if (this.mode === 'play') {
      if (typeof Coop !== 'undefined' && (Coop.isSplitScreen ? Coop.isSplitScreen() : Coop.active)) {
        const rect = this._getCvRect();
        if (rect) {
          const localX = e.clientX - rect.left;
          const halfW = Math.floor(this.cv.width / 2);
          const clickedId = localX >= halfW ? 'peer1' : 'host';
          if (clickedId !== Coop.activePlayerId) {
            const targetRec = Coop.players.get(clickedId);
            if (targetRec && targetRec.connected) {
              Coop.switchActivePlayer(clickedId);
            } else {
              return;
            }
          }
        }
      }
      if (this.isInputLocked()) return;
      // Direct click on rendered prompt pill (works for mouse & touch fallback)
      const rectP = this._getCvRect();
      if (rectP) {
        const lx = e.clientX - rectP.left;
        const ly = e.clientY - rectP.top;
        const promptHit = this._hitTestPrompt(lx, ly);
        if (promptHit) {
          this._startPromptInteraction(promptHit);
          return;
        }
      }
      if (ScriptEngine.inventory.length > 0) {
        const rect = this._getCvRect();
        const isSplit = typeof Coop !== 'undefined' && (Coop.isSplitScreen ? Coop.isSplitScreen() : Coop.active);
        const viewW = isSplit ? Math.floor(this.cv.width / 2) : this.cv.width;
        const relX = rect ? (e.clientX - rect.left) - ((isSplit && Coop.activePlayerId === 'peer1') ? Math.floor(this.cv.width / 2) : 0) : e.clientX;
        const relY = rect ? (e.clientY - rect.top) : e.clientY;
        const inv = this._getInventoryLayout(viewW, this.cv.height, ScriptEngine.inventory.length);
        if (relY >= inv.startY && relY <= inv.startY + inv.slotW) {
          const idx = Math.floor((relX - inv.startX) / (inv.slotW + inv.gap));
          if (idx >= 0 && idx < ScriptEngine.inventory.length) {
            ScriptEngine.activeSlotIdx = ScriptEngine.activeSlotIdx === idx ? -1 : idx;
            return;
          }
        }
      }
      if (e.button === 0 && this.play.controlsEnabled !== false) {
        const ctrlMode = (typeof GameMenu !== 'undefined' && GameMenu.getEffectiveControlMode)
          ? GameMenu.getEffectiveControlMode() : 'hybrid';
        if (ctrlMode === 'point-and-click' || ctrlMode === 'hybrid') {
          const w = this.playScreenToWorld(e);
          if (w && this._isPointWithinWalls(w.x, w.y)) {
            this.play._playPointerDown = true;
            this.play.moveTarget = { x: w.x, y: w.y };
            this.play.moveRing = { x: w.x, y: w.y, t: 1.0 };
            this.play._stuckTime = 0;
            this.play._lastTargetDist = Math.hypot(w.x - this.play.x, w.y - this.play.y);
            // Side mode: clicking well above grounded player triggers jump
            const isSide = Level.getCurrentLevel()?.cameraMode === 'side';
            if (isSide && this.play.grounded && (this.play.y - w.y) > 42 && Math.abs(w.x - this.play.x) < 220) {
              this.play.jumpBufferTimer = 0.14;
            }
          }
        }
      }
      return;
    }

    if (document.body.classList.contains('standalone-game-mode')) return;
    if (this.mode !== 'play') this._updateCvRect();
    ContextMenu.close(); InsertMenu.close();
    const w = this.mouseToWorld(e);
    this.mouseWorld = w;

    if (this.pickingSpawn && e.button === 0 && !this.spaceDown) {
      if (this.collides(w.x, w.y, this.play.r)) return; // нельзя спавниться внутри стены
      if (this.pickingSpawnCoop) startCoopPlay(w);
      else startPlay(w);
      return;
    }

    if (e.button === 1 || (e.button === 0 && this.spaceDown)) {
      this.drag = { type: 'pan', sx: e.clientX, sy: e.clientY, cx: this.cam.x, cy: this.cam.y };
      return;
    }
    if (SpriteEditor.active && (e.button === 0 || (e.button === 2 && SpriteEditor.mode === 'pixel'))) {
      SpriteEditor.onMouseDown(e, w);
      return;
    }
    if (e.button !== 0) return;
    if (Builder.active) { Builder.begin(w); return; }

    const isMultiKey = e.shiftKey || e.ctrlKey || e.metaKey;
    const selectedObjs = Array.from(this.selectedIds).map(id => Level.getObject(id)).filter(Boolean);

    if (selectedObjs.length > 0) {
      const center = this.getGroupCenter(selectedObjs);
      if (this.tool === 'move') {
        const axis = this.pickGizmoAxis({ x: center.x, y: center.y, rotation: 0 }, w.x, w.y);
        if (axis) {
          this.drag = { type: 'move-multi', axis, startW: w, _changed: false, items: selectedObjs.map(o => ({ id: o.id, ox: o.x, oy: o.y })) };
          return;
        }
      }
      if (selectedObjs.length === 1 && !selectedObjs[0].locked) {
        const single = selectedObjs[0];
        if (this.tool === 'rotate' && this.pickRotateHandle(single, w.x, w.y)) {
          this.drag = { type: 'rotate', id: single.id, _changed: false }; return;
        }
        if (this.tool === 'resize' && this.canResize(single)) {
          const hk = this.pickHandle(single, w.x, w.y);
          if (hk) {
            this.drag = { type: 'resize', id: single.id, h: hk, ox: single.x, oy: single.y, ow: single.w, oh: single.h, _changed: false, origCells: single.cells ? JSON.parse(JSON.stringify(single.cells)) : null };
            return;
          }
        }
      }
    }

    const picked = this.pickObject(w.x, w.y);
    if (picked) {
      if (!['select', 'move', 'resize', 'rotate'].includes(this.tool) && typeof setTool === 'function') {
        setTool('select');
      }
      let selChanged = false;
      if (isMultiKey) {
        this.selectedIds.has(picked.id) ? this.selectedIds.delete(picked.id) : this.selectedIds.add(picked.id);
        selChanged = true;
      } else if (!this.selectedIds.has(picked.id) || (typeof Explorer !== 'undefined' && Explorer.selectedKind !== 'object')) {
        this.selectedIds.clear(); this.selectedIds.add(picked.id);
        selChanged = true;
      }
      if (selChanged) this.notifySelect();
      {   // drag works with every gizmo tool (select / move / rotate / resize)
        const active = Array.from(this.selectedIds).map(id => Level.getObject(id)).filter(Boolean);
        this.drag = { type: 'move-multi', axis: 'free', startW: w, _changed: false, items: active.map(o => ({ id: o.id, ox: o.x, oy: o.y })) };
      }
    } else {
      if (!isMultiKey && (this.selectedIds.size > 0 || (typeof Explorer !== 'undefined' && Explorer.selectedKind === 'object'))) {
        this.selectedIds.clear(); this.notifySelect(); Explorer.deselectAll();
      }
      this.boxSelect = { start: w, current: w };
    }
  },

  onMove(e) {
    if (this.mode === 'play') {
      if (this.play._playPointerDown && !this.isInputLocked() && this.play.controlsEnabled !== false) {
        const ctrlMode = (typeof GameMenu !== 'undefined' && GameMenu.getEffectiveControlMode)
          ? GameMenu.getEffectiveControlMode() : 'hybrid';
        if (ctrlMode === 'point-and-click' || ctrlMode === 'hybrid') {
          const w = this.playScreenToWorld(e);
          if (w && this._isPointWithinWalls(w.x, w.y)) {
            this.play.moveTarget = { x: w.x, y: w.y };
            this.play._stuckTime = 0;
          }
        }
      }
      return;
    }
    if (document.body.classList.contains('standalone-game-mode')) return;
    const r = this._getCvRect();
    if (!r) return;
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    this.mouseInside = inside;
    const needWorld = inside || this.drag || Builder.painting || this.boxSelect || SpriteEditor.active;
    if (!needWorld) return;
    const w = this.screenToWorld(e.clientX - r.left, e.clientY - r.top);
    this.mouseWorld = w;
    if (SpriteEditor.active && SpriteEditor.onMouseMove(e, w, inside)) return;

    if (Builder.active) {
      Builder.hover = inside ? w : null;
      if (Builder.painting) Builder.stroke(w);
    }
    if (this.boxSelect) {
      this.boxSelect.current = w;
      this.updateBoxSelection(e.shiftKey || e.ctrlKey || e.metaKey);
      return;
    }
    if (!this.drag) return;

    const d = this.drag;
    if (d.type === 'pan') {
      this.cam.x = d.cx - (e.clientX - d.sx) / this.cam.zoom;
      this.cam.y = d.cy - (e.clientY - d.sy) / this.cam.zoom;
      this.saveCurrentLevelCam();
      return;
    }
    if (d.type === 'move-multi') {
      let dx = this.snap ? Math.round((w.x - d.startW.x) / this.snapStep) * this.snapStep : (w.x - d.startW.x);
      let dy = this.snap ? Math.round((w.y - d.startW.y) / this.snapStep) * this.snapStep : (w.y - d.startW.y);
      if (d.axis === 'x') dy = 0;
      else if (d.axis === 'y') dx = 0;
      if (!d._changed && dx === 0 && dy === 0) return;
      if (d._changed && d._lastDx === dx && d._lastDy === dy) return;
      const stepDx = dx - (d._prevDx || 0);
      const stepDy = dy - (d._prevDy || 0);
      d._lastDx = dx; d._lastDy = dy;
      d._prevDx = dx; d._prevDy = dy;
      if (!d._changed) {
        this.beginChange();
        d._changed = true;
        this._setDragIds(d.items.map(it => it.id));
      }
      if (!d._dragSet) d._dragSet = new Set(d.items.map(it => it.id));
      const dragSet = d._dragSet;
      for (let i = 0; i < d.items.length; i++) {
        const it = d.items[i];
        const o = Level.getObject(it.id);
        if (!o || o.locked) continue;
        o.x = it.ox + dx; o.y = it.oy + dy;
        if (o.type === 'prompt' && o.parent) {
          const prObj = Level.getObject(o.parent);
          if (prObj && o.prompt) { o.prompt.offsetX = o.x - prObj.x; o.prompt.offsetY = o.y - prObj.y; }
        } else {
          this.syncChildPromptPositions(o.id, dragSet);
        }
      }
      this.onModify?.(true); return;
    }

    const o = Level.getObject(d.id);
    if (!o) return;
    if (d.type === 'rotate') {
      let a = Math.atan2(w.y - o.y, w.x - o.x) * 180 / Math.PI + 90;
      if (this.snapRot) a = Math.round(a / this.snapRotStep) * this.snapRotStep;
      a = ((a % 360) + 360) % 360;
      if (d._changed && d._lastRot === a) return;
      d._lastRot = a;
      if (!d._changed) { this.beginChange(); d._changed = true; this._setDragIds([d.id]); }
      o.rotation = a;
    } else if (d.type === 'resize') {
      if (!d._changed) { this.beginChange(); d._changed = true; this._setDragIds([d.id]); }
      this.applyResize(o, d, w);
    }
    this.onModify?.(true);
  },

  updateBoxSelection(isAdditive) {
    if (!this.boxSelect) return;
    const x0 = Math.min(this.boxSelect.start.x, this.boxSelect.current.x);
    const x1 = Math.max(this.boxSelect.start.x, this.boxSelect.current.x);
    const y0 = Math.min(this.boxSelect.start.y, this.boxSelect.current.y);
    const y1 = Math.max(this.boxSelect.start.y, this.boxSelect.current.y);
    const sc = this.scene();
    const hits = this._queryBounds(sc, x0, y0, x1, y1, this._boxScratch, false);
    let changed = false;
    if (!isAdditive) {
      let matchCount = 0;
      for (let i = 0; i < hits.length; i++) {
        const o = hits[i].o;
        if (!o.locked && o.type !== 'script' && o.type !== 'teleportTrigger' && o.type !== 'tweakGroup' && o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1) {
          matchCount++;
          if (!this.selectedIds.has(o.id)) { changed = true; break; }
        }
      }
      if (!changed && matchCount !== this.selectedIds.size) changed = true;
      if (!changed) return;
      this.selectedIds.clear();
      for (let i = 0; i < hits.length; i++) {
        const o = hits[i].o;
        if (!o.locked && o.type !== 'script' && o.type !== 'teleportTrigger' && o.type !== 'tweakGroup' && o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1) {
          this.selectedIds.add(o.id);
        }
      }
    } else {
      for (let i = 0; i < hits.length; i++) {
        const o = hits[i].o;
        if (!o.locked && o.type !== 'script' && o.type !== 'teleportTrigger' && o.type !== 'tweakGroup' && o.x >= x0 && o.x <= x1 && o.y >= y0 && o.y <= y1) {
          if (!this.selectedIds.has(o.id)) {
            this.selectedIds.add(o.id);
            changed = true;
          }
        }
      }
      if (!changed) return;
    }
    if (this.selectedIds.size > 0 && !['select', 'move', 'resize', 'rotate'].includes(this.tool) && typeof setTool === 'function') {
      setTool('select');
    }
    this.notifySelect();
  },

  _buildGridSnapshot(origCells, fallbackW = 16, fallbackH = 16) {
    const cs = Math.max(1, Number(origCells?.[0]?.s) || 16);
    if (!Array.isArray(origCells) || origCells.length === 0) {
      return { cs, origCols: 1, origRows: 1, grid: new Map(), fallbackCell: { x: -cs / 2, y: -cs / 2, s: cs, k: 'wall', c: '#cbd5e1' } };
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < origCells.length; i++) {
      const qc = origCells[i];
      const qcs = Number(qc.s) || cs;
      if (qc.x < minX) minX = qc.x;
      if (qc.y < minY) minY = qc.y;
      if (qc.x + qcs > maxX) maxX = qc.x + qcs;
      if (qc.y + qcs > maxY) maxY = qc.y + qcs;
    }
    const spanW = Math.max(cs, (Number.isFinite(maxX - minX) ? maxX - minX : fallbackW));
    const spanH = Math.max(cs, (Number.isFinite(maxY - minY) ? maxY - minY : fallbackH));
    const origCols = Math.max(1, Math.round(spanW / cs));
    const origRows = Math.max(1, Math.round(spanH / cs));
    const grid = new Map();
    for (let i = 0; i < origCells.length; i++) {
      const qc = origCells[i];
      const gx = Math.max(0, Math.min(origCols - 1, Math.round((qc.x - minX) / cs)));
      const gy = Math.max(0, Math.min(origRows - 1, Math.round((qc.y - minY) / cs)));
      grid.set(gx + ',' + gy, qc);
    }
    return { cs, origCols, origRows, grid, fallbackCell: origCells[0] };
  },

  _mapGridAxis(t, newCount, origCount) {
    if (origCount <= 1 || newCount <= 1) return 0;
    if (t === 0) return 0;
    if (t === newCount - 1) return origCount - 1;
    if (origCount === 2) return t < newCount / 2 ? 0 : 1;
    return 1 + ((t - 1) % (origCount - 2));
  },

  resizeBuildGridCells(snap, targetW, targetH, anchorX = 'left', anchorY = 'top') {
    const cs = snap.cs;
    const w = Math.max(1, targetW);
    const h = Math.max(1, targetH);
    const cols = Math.max(1, Math.ceil(w / cs));
    const rows = Math.max(1, Math.ceil(h / cs));
    const cells = [];

    const startX = anchorX === 'right' ? (w / 2 - cols * cs) : (-w / 2);
    const startY = anchorY === 'bottom' ? (h / 2 - rows * cs) : (-h / 2);

    for (let ty = 0; ty < rows; ty++) {
      const sy = this._mapGridAxis(ty, rows, snap.origRows);
      for (let tx = 0; tx < cols; tx++) {
        const sx = this._mapGridAxis(tx, cols, snap.origCols);
        const src = snap.grid.get(sx + ',' + sy);
        if (!src) continue;
        cells.push({
          x: startX + tx * cs,
          y: startY + ty * cs,
          s: cs,
          k: src.k,
          c: src.c
        });
      }
    }
    if (cells.length === 0 && snap.fallbackCell) {
      cells.push({
        x: -w / 2,
        y: -h / 2,
        s: cs,
        k: snap.fallbackCell.k || 'wall',
        c: snap.fallbackCell.c || '#cbd5e1'
      });
    }
    return { w, h, cols, rows, cells };
  },

  resizeBuildFromDims(o, origCells) {
    if (!o || o.type !== 'build') return;
    const srcCells = (Array.isArray(origCells) && origCells.length) ? origCells : (o.cells || []);
    if (!srcCells.length) return;
    const snap = this._buildGridSnapshot(srcCells, o.w, o.h);
    const targetW = Math.max(1, Number(o.w) || snap.cs);
    const targetH = Math.max(1, Number(o.h) || snap.cs);
    const res = this.resizeBuildGridCells(snap, targetW, targetH, 'left', 'top');
    const prevCells = o.cells;
    o.w = res.w;
    o.h = res.h;
    o.cells = res.cells;
    if (typeof disposePrep === 'function') disposePrep(prevCells);
    else if (typeof _prepCache !== 'undefined') _prepCache.delete(prevCells);
    if (typeof FX !== 'undefined') FX._segs = null;
    this.invalidateScene();
  },

  applyResize(o, d, w) {
    const l = this.toLocalFrom(d.ox, d.oy, o.rotation || 0, w.x, w.y);
    let left = -d.ow / 2, right = d.ow / 2, top = -d.oh / 2, bottom = d.oh / 2;

    if (o.type === 'build' && Array.isArray(d.origCells) && d.origCells.length > 0) {
      if (!d._buildSnap) d._buildSnap = this._buildGridSnapshot(d.origCells, d.ow, d.oh);
      const snap = d._buildSnap;
      const minS = this.snap ? Math.max(2, this.snapStep) : 2;

      let anchorX = 'left';
      let anchorY = 'top';

      if (d.h.includes('e') && !d.h.includes('w')) {
        right = Math.max(left + minS, this.snap ? this.snapVal(l.x) : l.x);
        anchorX = 'left';
      } else if (d.h.includes('w') && !d.h.includes('e')) {
        left = Math.min(right - minS, this.snap ? this.snapVal(l.x) : l.x);
        anchorX = 'right';
      }

      if (d.h.includes('s') && !d.h.includes('n')) {
        bottom = Math.max(top + minS, this.snap ? this.snapVal(l.y) : l.y);
        anchorY = 'top';
      } else if (d.h.includes('n') && !d.h.includes('s')) {
        top = Math.min(bottom - minS, this.snap ? this.snapVal(l.y) : l.y);
        anchorY = 'bottom';
      }

      const newW = Math.max(minS, Math.round(right - left));
      const newH = Math.max(minS, Math.round(bottom - top));
      o.w = newW;
      o.h = newH;
      const a = (o.rotation || 0) * Math.PI / 180;
      o.x = d.ox + ((left + right) / 2) * Math.cos(a) - ((top + bottom) / 2) * Math.sin(a);
      o.y = d.oy + ((left + right) / 2) * Math.sin(a) + ((top + bottom) / 2) * Math.cos(a);

      if (d._lastW !== newW || d._lastH !== newH || d._lastAnchorX !== anchorX || d._lastAnchorY !== anchorY) {
        d._lastW = newW;
        d._lastH = newH;
        d._lastAnchorX = anchorX;
        d._lastAnchorY = anchorY;
        const prevCells = o.cells;
        const res = this.resizeBuildGridCells(snap, newW, newH, anchorX, anchorY);
        o.cells = res.cells;
        if (typeof disposePrep === 'function') disposePrep(prevCells);
        else if (typeof _prepCache !== 'undefined') _prepCache.delete(prevCells);
        this.invalidateScene();
      }
      return;
    }

    const minS = this.snap ? Math.max(2, this.snapStep) : 4;
    if (d.h.includes('e')) right = Math.max(left + minS, this.snapVal(l.x));
    if (d.h.includes('w')) left = Math.min(right - minS, this.snapVal(l.x));
    if (d.h.includes('s')) bottom = Math.max(top + minS, this.snapVal(l.y));
    if (d.h.includes('n')) top = Math.min(bottom - minS, this.snapVal(l.y));

    const minW = o.type === 'sign' ? 24 : (o.type === 'ladder' ? 8 : (o.type === 'sofa' || o.type === 'fragilePlank' ? 16 : (o.type === 'devText' || o.type === 'textBlock' ? 24 : 4)));
    const minH = o.type === 'sign' ? 14 : (o.type === 'ladder' ? 16 : (o.type === 'sofa' ? 24 : (o.type === 'fragilePlank' ? 6 : (o.type === 'devText' ? 18 : (o.type === 'textBlock' ? 16 : 4)))));
    o.w = Math.max(minW, right - left); o.h = Math.max(minH, bottom - top);
    const a = (o.rotation || 0) * Math.PI / 180;
    o.x = d.ox + ((left + right) / 2) * Math.cos(a) - ((top + bottom) / 2) * Math.sin(a);
    o.y = d.oy + ((left + right) / 2) * Math.sin(a) + ((top + bottom) / 2) * Math.cos(a);
  },

  onUp() {
    if (this.play) this.play._playPointerDown = false;
    if (SpriteEditor.active) SpriteEditor.onMouseUp();
    if (Builder.painting) Builder.end();
    if (this.boxSelect) this.boxSelect = null;
    const dragSnap = this.drag;
    const hadDragChange = !!(dragSnap && dragSnap.type !== 'pan' && dragSnap._changed);
    const draggedIds = dragSnap && this._dragIds.size > 0 ? Array.from(this._dragIds) : null;
    this._clearDragIds();
    if (hadDragChange) {
      const handledLocal = this.commitChange(draggedIds, dragSnap);
      this.onModify?.(false, { skipLightBake: !!handledLocal });
    }
    this.drag = null;
  },

  beginChange() { this._pendingSnap = Level.undoSnapshot(); },
  commitChange(draggedIds = null, dragSnap = null) {
    let handledLocal = false;
    if (this._pendingSnap && !Level.undoEqual(this._pendingSnap, Level.undoSnapshot())) {
      this.onBeforeChange?.(this._pendingSnap);
      if (typeof FX !== 'undefined') {
        if (draggedIds && draggedIds.length > 0 && FX.onObjectGeometryChanged) {
          const origCoords = new Map();
          if (dragSnap?.items) {
            for (let i = 0; i < dragSnap.items.length; i++) {
              origCoords.set(dragSnap.items[i].id, dragSnap.items[i]);
            }
          }
          for (let i = 0; i < draggedIds.length; i++) {
            const o = Level.getObject(draggedIds[i]);
            if (!o) continue;
            const orig = origCoords.get(o.id);
            const ox = orig ? orig.ox : dragSnap?.ox;
            const oy = orig ? orig.oy : dragSnap?.oy;
            FX.onObjectGeometryChanged(o, ox, oy, true);
          }
          handledLocal = true;
        } else {
          FX._segs = null;
          if (FX.invalidateBake && this.shading === 'lit') FX.invalidateBake();
        }
      }
    }
    this._pendingSnap = null;
    return handledLocal;
  },

  select(id) {
    this.selectedIds.clear();
    if (id) this.selectedIds.add(id);
    this.notifySelect();
  },
  notifySelect() { this.onSelect?.(Array.from(this.selectedIds)); },
  focusOn(id) { const o = Level.getObject(id); if (o) { this.cam.x = o.x; this.cam.y = o.y; this.saveCurrentLevelCam(); } },
  syncChildPromptPositions(parentId, skipIds = null, levelId = null) {
    const lvlData = (levelId && typeof Level !== 'undefined' && Level.data?.levels?.[levelId]) ? Level.data.levels[levelId] : null;
    const objs = lvlData ? (lvlData.objects || []) : (Level.data?.objects || []);
    const par = parentId ? (lvlData ? objs.find(o => o && o.id === parentId) : Level.getObject(parentId)) : null;
    if (!par || par.type === 'folder' || par.type === 'tweakGroup' || par.type === 'teleportTrigger') return;
    for (let i = 0; i < objs.length; i++) {
      const c = objs[i];
      if (c.type === 'prompt' && c.parent === par.id && (!skipIds || !skipIds.has(c.id))) {
        c.x = par.x + (c.prompt?.offsetX ?? 0);
        c.y = par.y + (c.prompt?.offsetY ?? -30);
      }
    }
  },

  // Запуск кругового затмения (или мгновенный переход, если у целевого уровня включен instantTransition)
  startLevelTransition(targetLevelName, returnToLastPos = false) {
    if (this.transition.active || this.trainCrash.active) return;
    const levels = Level.data?.levels || {};
    const targetLevel = levels[targetLevelName] || Object.values(levels).find(l => l.name.toLowerCase() === String(targetLevelName).toLowerCase()) || null;
    if (!targetLevel) return;

    const isCoop = typeof Coop !== 'undefined' && Coop.active;
    if (isCoop) {
      Coop.cancelGroupTeleport?.();
      if (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.forceStop) RetroMinigameUI.forceStop();
      if (typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.forceStop) GeneratorMinigameUI.forceStop();
      if (typeof GameUI !== 'undefined' && GameUI.reset) GameUI.reset();
    }

    if (this.play) {
      this.play.activePromptObj = null;
      this.play.promptHoldTimer = 0;
      this.play.ladderId = null;
      this.play.ladderPromptInfo = null;
      this.play.sofaId = null;
      this.play.sofaPromptInfo = null;
      if (this.play.walkSound) {
        try { this.play.walkSound.stop(); } catch (_) {}
      }
    }
    if (isCoop && Coop.players) {
      Coop.players.forEach((rec) => {
        const rp = rec?.play;
        if (rp) {
          for (const kk in rp.keys) rp.keys[kk] = false;
          rp.activePromptObj = null;
          rp.promptHoldTimer = 0;
          rp.ladderId = null;
          rp.ladderPromptInfo = null;
          rp.sofaId = null;
          rp.sofaPromptInfo = null;
          if (rp.walkSound) {
            try { rp.walkSound.stop(); } catch (_) {}
          }
        }
        if (rec?.thoughtState) {
          rec.thoughtState.suppress = true;
          rec.thoughtState.forceUntil = 0;
        }
      });
    }
    const curLevel = Level.getCurrentLevel?.();
    const curLevelName = curLevel?.name || (Level.data && Level.data.name);
    if (curLevelName && this.play) {
      if (!this._levelLastPlayerPos) this._levelLastPlayerPos = new Map();
      this._levelLastPlayerPos.set(curLevelName, {
        x: this.play.x,
        y: this.play.y,
        angle: this.play.angle
      });
    }
    if (curLevel?.id && typeof ScriptEngine !== 'undefined' && ScriptEngine.suspendLevelSounds) {
      ScriptEngine.suspendLevelSounds(curLevel.id, targetLevel.instantTransition ? 0 : 0.55);
    }

    if (targetLevel.instantTransition) {
      this.banner.active = false;
      this.thoughtState.suppress = false;
      this.thoughtState.alpha = 0;
      this.thoughtState.forceUntil = 0;
      this._performLevelSwitch(targetLevelName, !!returnToLastPos, false);
      return;
    }

    this.transition.active = true;
    this.transition.phase = 'closing';
    this.transition.color = '#000000';
    this.transition.targetLevelName = targetLevelName;
    this.transition.returnToLastPos = !!returnToLastPos;
    this.transition.maxRadius = Math.hypot(this.cv.width, this.cv.height) * 0.75;
    this.transition.radius = this.transition.maxRadius;
    this.transition.holdTimer = 0;
    // Мысли на экране плавно гаснут и не появляются, пока уровень не сменится
    this.thoughtState.suppress = true; this.thoughtState.forceUntil = 0;
  },

  _performLevelSwitch(targetName, returnToLast = false, showBanner = true, audioFadeInSec = undefined) {
    const prevLvlId = Level.getCurrentLevel?.()?.id || Level.data?.currentLevelId || null;
    if (prevLvlId && typeof ScriptEngine !== 'undefined' && ScriptEngine.suspendLevelSounds) {
      ScriptEngine.suspendLevelSounds(prevLvlId, 0);
    }
    if (this.play?.walkSound) {
      try { this.play.walkSound.stop(); } catch (_) {}
    }
    const prevInv = Array.isArray(ScriptEngine.inventory) ? ScriptEngine.inventory.slice() : [];
    const prevActiveSlot = ScriptEngine.activeSlotIdx;
    const switched = Level.switchLevel(targetName, { savePrev: false, restoreCam: false });
    if (!switched) return null;

    if (typeof EngineTasks !== 'undefined') {
      EngineTasks.pulse('level-switch', `Loading level "${switched.name || 'Level'}"...`, 480);
    }
    const isFlashlightItem = (it) => {
      if (typeof Coop !== 'undefined' && typeof Coop._isFlashlightItem === 'function') {
        return Coop._isFlashlightItem(it);
      }
      if (!it) return false;
      const def = (it.itemId && typeof ItemDefs !== 'undefined')
        ? ItemDefs.find(it.itemId)
        : (typeof ItemDefs !== 'undefined' ? ItemDefs.find(it.id || it.name) : null);
      if (def && def.kind === 'flashlight') return true;
      return /flashlight|фонар/i.test(it.id || '') || /flashlight|фонар/i.test(it.name || '');
    };
    const mode = switched.itemPersistence || 'clear';
    let keptItems = [];
    let nextActiveSlot = -1;
    if (typeof Coop !== 'undefined' && typeof Coop._filterInventoryByPersistence === 'function') {
      const filtered = Coop._filterInventoryByPersistence(prevInv, prevActiveSlot, mode);
      keptItems = filtered.inventory;
      nextActiveSlot = filtered.activeSlotIdx;
    } else {
      for (let i = 0; i < prevInv.length; i++) {
        const it = prevInv[i];
        if (!it) continue;
        let keep = false;
        if (mode === 'keepAll') keep = true;
        else if (mode === 'keepExceptFlashlight') keep = !isFlashlightItem(it);
        else if (mode === 'keepOnlyFlashlight') keep = isFlashlightItem(it);
        if (keep) {
          if (i === prevActiveSlot) nextActiveSlot = keptItems.length;
          keptItems.push({ ...it });
        }
      }
    }
    if (typeof Coop === 'undefined' || !Coop.active) {
      const eqItem = (nextActiveSlot >= 0 && keptItems[nextActiveSlot]) ? keptItems[nextActiveSlot] : null;
      if (!eqItem || !isFlashlightItem(eqItem)) {
        if (this.battery) { this.battery.alpha = 0; this.battery.on = false; }
      } else if (this.battery) {
        this.battery.on = !!eqItem.on;
        if (typeof eqItem.charge === 'number') this.battery.shown = eqItem.charge;
      }
    }

    ScriptEngine.applyTweakGroupFlagsForCurrentLevel?.();

    const lastPos = (returnToLast && this._levelLastPlayerPos) ? this._levelLastPlayerPos.get(switched.name || targetName) : null;
    if (lastPos) {
      this.play.x = lastPos.x; this.play.y = lastPos.y;
      this.play.camX = lastPos.x; this.play.camY = lastPos.y;
      if (typeof lastPos.angle === 'number') {
        this.play.angle = lastPos.angle;
        this.play.targetAngle = lastPos.angle;
      }
    } else {
      const spawn = Level.data.objects.find(o => o.type === 'playerSpawn');
      if (spawn) {
        this.play.x = spawn.x; this.play.y = spawn.y;
        this.play.camX = spawn.x; this.play.camY = spawn.y;
        this.play.angle = (spawn.rotation || 0) * Math.PI / 180;
        this.play.targetAngle = this.play.angle;
      }
    }
    this.play.vx = 0; this.play.vy = 0;
    this.play._iceVx = 0; this.play._iceVy = 0; this.play._onIce = false; this.play._actualVx = 0; this.play._moveInputX = 0;
    this.play.facing = Math.cos(this.play.angle) < -0.01 ? -1 : 1;
    this.play.grounded = false; this.play.coyoteTimer = 0; this.play.jumpBufferTimer = 0; this.play._prevJumpDown = false;
    this.play._stepDist = 0; this.play._prevGrounded = false; this.play._prevVy = 0; this.play._bobPhase = 0; this.play._bobAmp = 0; this.play._movingSide = false;
    this.play._squashX = 1; this.play._squashY = 1; this.play._lean = 0;
    this.play.ladderId = null; this.play._prevLadderKeyDown = false; this.play.ladderPromptInfo = null;
    this.play.sofaId = null; this.play.sofaPromptInfo = null; this.play._prevStandKeyDown = false;
    this.play.controlsEnabled = true; this.play.visible = true;
    this.play.gravity = null; this.play.jumpForce = null; this.play.jumpMultiplier = 1;
    this.play.stuckToId = null; this.play.stuckLockControls = false; this.play.stuckOffsetX = 0; this.play.stuckOffsetY = 0;
    this.play.highestY = this.play.y; this.play.wrapBounds = null;
    this.play.camFollow = true; this.play.camMode = 'normal';
    this.play.camLockX = null; this.play.camLockY = null;
    this.play.camOffsetX = 0; this.play.camOffsetY = 0; this.play.camBounds = null;
    this.play._justLanded = false; this.play._lastLandedObj = null; this.play._preImpactVy = 0;
    this.play._touchingIds = new Set();
    if (typeof VFX !== 'undefined') VFX.clear();
    this._resetPhysicsAndPlanks(true);
    if (typeof CoalEvents !== 'undefined' && CoalEvents.beforeLevelSwitch) {
      CoalEvents.beforeLevelSwitch();
    }
    if (typeof Coop !== 'undefined' && Coop.active) {
      Coop.onLevelSwitched(switched, () => (returnToLast && this._levelLastPlayerPos ? this._levelLastPlayerPos.get(switched.name || targetName) : null));
      ScriptEngine.start({ preservedInventory: ScriptEngine.inventory, preservedActiveSlotIdx: ScriptEngine.activeSlotIdx, audioFadeInSec });
    } else {
      ScriptEngine.start({ preservedInventory: keptItems, preservedActiveSlotIdx: nextActiveSlot, audioFadeInSec });
    }
    if (typeof FX !== 'undefined') {
      FX.clearCaches();
      FX.invalidateBake(true);
    }
    if (typeof CoalEvents !== 'undefined' && CoalEvents.onLevelSwitched) {
      CoalEvents.onLevelSwitched();
    }
    this._clearRenderBatches();
    this.invalidateScene();
    if (showBanner && !switched.instantTransition) {
      this.showLevelBanner(switched.header || switched.name, switched.subtext || '');
    } else {
      this.banner.active = false;
    }
    return switched;
  },

  showLevelBanner(header, subtext) {
    if (String(header ?? '').trim() === '.' && String(subtext ?? '').trim() === '.') {
      this.banner.active = false;
      this.banner.timer = 0;
      this.banner.header = '';
      this.banner.subtext = '';
      return;
    }
    this.banner.active = true;
    this.banner.timer = 0;
    this.banner.header = header;
    this.banner.subtext = subtext;
  },

beginSpawnPick(coop = false) {
  if (this.mode === 'play') return;
  this.pickingSpawn = true;
  this.pickingSpawnCoop = !!coop;
  document.body.classList.add('picking-spawn');
  const hint = document.getElementById('pick-hint');
  if (hint) {
    hint.innerHTML = (coop
      ? 'Click in the viewport to choose Co-op spawn point &nbsp;&middot;&nbsp; ESC cancel'
      : 'Click in the viewport to choose spawn point &nbsp;&middot;&nbsp; ESC cancel');
    hint.classList.remove('hidden');
  }
  document.getElementById('btn-play-here')?.classList.toggle('active', !coop);
  document.getElementById('btn-play-coop-here')?.classList.toggle('active', !!coop);
},

cancelSpawnPick() {
  if (!this.pickingSpawn) return;
  this.pickingSpawn = false;
  this.pickingSpawnCoop = false;
  document.body.classList.remove('picking-spawn');
  document.getElementById('pick-hint')?.classList.add('hidden');
  document.getElementById('btn-play-here')?.classList.remove('active');
  document.getElementById('btn-play-coop-here')?.classList.remove('active');
},


  startCoopPlay(customPos = null) {
    return this.startPlay(customPos, { coop: true });
  },

  startPlay(customPos = null, opts = {}) {
    this.resize();
    this.cancelSpawnPick();
    this.saveCurrentLevelCam();
    if (typeof Coop !== 'undefined') Coop.reset(true);
    this.thoughtState.alpha = 0; this.thoughtState.forceUntil = 0; this.thoughtState.suppress = false;
    if (SpriteEditor.active) SpriteEditor.exit(true);
    this.playtestInitialSnapshot = Level.undoSnapshot();
    if (this._levelLastPlayerPos) this._levelLastPlayerPos.clear();

    const lvl = Level.getCurrentLevel();
    const spawn = Level.data.objects.find(o => o.type === 'playerSpawn');
    const cam = Level.data.camera, pCfg = Level.data.player || {}, p = this.play;
p.x = customPos ? customPos.x : (spawn?.x || 0);
    p.y = customPos ? customPos.y : (spawn?.y || 0);
    p.camX = p.x; 
    p.camY = p.y;
    p.speed = pCfg.walkSpeed ?? 185;
    p.zoom = cam.allowZoom ? Math.min(Math.max(cam.minZoom, cam.maxZoom), Math.max(Math.min(cam.minZoom, cam.maxZoom), cam.zoom)) : cam.zoom;
    // Направление взгляда строго соответствует повороту спавна
    p.angle = spawn ? ((spawn.rotation || 0) * Math.PI / 180) : 0;
    p.targetAngle = p.angle;
    p.vx = 0; p.vy = 0;
    p._iceVx = 0; p._iceVy = 0; p._onIce = false; p._actualVx = 0; p._moveInputX = 0;
    p.facing = Math.cos(p.angle) < -0.01 ? -1 : 1;
    p.grounded = false; p.coyoteTimer = 0; p.jumpBufferTimer = 0; p._prevJumpDown = false;
    p._stepDist = 0; p._prevGrounded = false; p._prevVy = 0; p._bobPhase = 0; p._bobAmp = 0; p._movingSide = false; p._squashX = 1; p._squashY = 1; p._lean = 0;
    p.ladderId = null; p._prevLadderKeyDown = false; p.ladderPromptInfo = null;
    p.sofaId = null; p.sofaSeatIdx = 1; p.sofaPromptInfo = null; p._prevStandKeyDown = false;
    p.activePromptObj = null; p.promptHoldTimer = 0;
    p.controlsEnabled = true; p.visible = true;
    p.gravity = null; p.jumpForce = null; p.jumpMultiplier = 1;
    p.stuckToId = null; p.stuckLockControls = false; p.stuckOffsetX = 0; p.stuckOffsetY = 0;
    p.highestY = p.y; p.wrapBounds = null;
    p.camFollow = true; p.camMode = 'normal';
    p.camLockX = null; p.camLockY = null;
    p.camOffsetX = 0; p.camOffsetY = 0; p.camBounds = null;
    p._justLanded = false; p._lastLandedObj = null; p._preImpactVy = 0;
    p._touchingIds = new Set();
    if (typeof VFX !== 'undefined') VFX.clear();

    try {
      const savedSkinId = localStorage.getItem('coal2d_skin');
      p.skin = SKINS.find(s => s.id === savedSkinId) || SKINS[0];
    } catch (e) { p.skin = SKINS[0]; }

    const charVol = (typeof GameMenu !== 'undefined' && GameMenu.getVolumes) ? GameMenu.getVolumes().character : 1.0;
    if (p.walkSound) { p.walkSound.stop(); p.walkSound = null; }
    if (pCfg.walkSoundId) {
      const it = Level.data.audio.find(a => a.id === pCfg.walkSoundId);
      if (it?.dataUrl) {
        p.walkSound = new Howl({ src: [it.dataUrl], loop: true, volume: Math.max(0, Math.min(1, (pCfg.walkSoundVolume ?? 0.8) * charVol)), rate: pCfg.walkSoundPitch || 1.0 });
      }
    }
    p.moveTarget = null;
    p.moveRing = null;
    p._playPointerDown = false;
    p._stuckTime = 0;
    p.skinAnim = 0;
    if (typeof GameMenu !== 'undefined' && GameMenu.onPlayStart) GameMenu.onPlayStart();

    this.stopTrainCrash();
    this._engineUiPreview = null;
    this.banner.active = false;
    this.nowPlaying.active = false;
    this.nowPlaying.title = '';
    this.nowPlaying.audioId = null;
    this.nowPlaying.timer = 0;
    if (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.forceStop) RetroMinigameUI.forceStop();
    if (typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.forceStop) GeneratorMinigameUI.forceStop();
    if (typeof GameUI !== 'undefined' && GameUI.close) GameUI.close(true);
    this.transition.active = false;
    this.transition.color = '#000000';
    this._clearScriptDynamics();
    this._resetPhysicsAndPlanks(true);
    this.mode = 'play'; this.drag = null; this.boxSelect = null;
    Object.assign(this.camCutscene, {
      active: false, returning: false, triggerId: null,
      barsEnabled: false, barProgress: 0, manualBars: false, elapsed: 0, normalZoom: p.zoom, _playerStarts: {}
    });
    this.selectedIds.clear(); this.notifySelect();
    ScriptEngine.resetPlaytestState?.();
    if (typeof ScriptEngine !== 'undefined') {
      ScriptEngine.runStats = { startedAt: Date.now(), interactions: 0 };
    }
    if (typeof CoalEvents !== 'undefined' && CoalEvents.reset) {
      CoalEvents.reset();
    }
    ScriptEngine.resetTweakGroupFlags?.();
    ScriptEngine.resetRetroMinigameProgress?.();
    ScriptEngine.resetGeneratorMinigameProgress?.();
    if (opts && opts.netTransport && typeof Coop !== 'undefined' && typeof Coop.startNetwork === 'function') {
      Coop.startNetwork(this.play, opts.netTransport, opts.netMeta || {});
    } else if (opts && opts.coop && typeof Coop !== 'undefined') {
      Coop.start(this.play);
    }
    ScriptEngine.start();
    if (typeof FX !== 'undefined') {
      if (FX._dirty || (FX._dirtyLights && FX._dirtyLights.size > 0)) FX._dirtyLightsImmediate = true;
    }
    this.invalidateScene();

    // Запуск красивого вступительного баннера (если не отключён instantTransition)
    if (!lvl?.instantTransition) this.showLevelBanner(lvl.header || lvl.name, lvl.subtext || '');
  },

  getStartLevelName() {
    const lvls = Level.data?.levels;
    if (!lvls || typeof lvls !== 'object') return Level.getCurrentLevel?.()?.name || null;
    const startId = Level.data?.startLevelId;
    if (startId && lvls[startId]) return lvls[startId].name || startId;
    const all = Object.values(lvls).filter(Boolean);
    if (!all.length) return null;
    const mainLvl = all.find(l => {
      const nm = String(l.name || '').trim().toLowerCase();
      return nm === 'main' || nm === 'main level';
    });
    const pick = mainLvl || all[0];
    return pick.name || pick.id || null;
  },

  // Полный перезапуск плейтеста с нуля на стартовом уровне (main / startLevelId)
  restartPlayFromStart(targetLevelName = null, opts = {}) {
    if (this.mode !== 'play') return false;
    if (typeof Coop !== 'undefined' && Coop.active) Coop.reset(true);
    this.stopTrainCrash();
    this.thoughtState.alpha = 0; this.thoughtState.forceUntil = 0; this.thoughtState.suppress = false;
    if (this.play?.walkSound) { try { this.play.walkSound.stop(); } catch (_) {} this.play.walkSound = null; }
    if (typeof ScriptEngine !== 'undefined' && ScriptEngine.stop) ScriptEngine.stop();
    if (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.forceStop) RetroMinigameUI.forceStop();
    if (typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.forceStop) GeneratorMinigameUI.forceStop();
    if (typeof GameUI !== 'undefined' && GameUI.close) GameUI.close(true);
    if (typeof VFX !== 'undefined' && VFX.clear) VFX.clear();
    if (this._levelLastPlayerPos) this._levelLastPlayerPos.clear();

    // Восстанавливаем исходный снимок редактора, чтобы все изменённые объекты/двери/доски вернулись в начало
    if (this.playtestInitialSnapshot) {
      Level.restore(this.playtestInitialSnapshot);
      this.playtestInitialSnapshot = Level.undoSnapshot();
    }

    const wanted = targetLevelName || this.getStartLevelName();
    const switched = wanted ? Level.switchLevel(wanted, { savePrev: false, restoreCam: false }) : Level.getCurrentLevel();
    const lvl = switched || Level.getCurrentLevel();

    if (typeof clearSpriteCaches === 'function') clearSpriteCaches();
    else if (typeof spriteCache !== 'undefined') spriteCache.clear();
    if (typeof ImageStore !== 'undefined' && ImageStore.prune) ImageStore.prune(Level.data?.images);
    this._signLayoutCache = new WeakMap();
    this._clearRenderBatches();
    this._clearScriptDynamics();
    this._resetPhysicsAndPlanks(true);

    const spawn = Level.data.objects.find(o => o.type === 'playerSpawn');
    const cam = Level.data.camera, pCfg = Level.data.player || {}, p = this.play;
    p.x = spawn?.x || 0;
    p.y = spawn?.y || 0;
    p.camX = p.x;
    p.camY = p.y;
    p.speed = pCfg.walkSpeed ?? 185;
    p.zoom = cam.allowZoom ? Math.min(Math.max(cam.minZoom, cam.maxZoom), Math.max(Math.min(cam.minZoom, cam.maxZoom), cam.zoom)) : cam.zoom;
    p.angle = spawn ? ((spawn.rotation || 0) * Math.PI / 180) : 0;
    p.targetAngle = p.angle;
    p.vx = 0; p.vy = 0;
    p._iceVx = 0; p._iceVy = 0; p._onIce = false; p._actualVx = 0; p._moveInputX = 0;
    p.facing = Math.cos(p.angle) < -0.01 ? -1 : 1;
    p.grounded = false; p.coyoteTimer = 0; p.jumpBufferTimer = 0; p._prevJumpDown = false;
    p._stepDist = 0; p._prevGrounded = false; p._prevVy = 0; p._bobPhase = 0; p._bobAmp = 0; p._movingSide = false; p._squashX = 1; p._squashY = 1; p._lean = 0;
    p.ladderId = null; p._prevLadderKeyDown = false; p.ladderPromptInfo = null;
    p.sofaId = null; p.sofaSeatIdx = 1; p.sofaPromptInfo = null; p._prevStandKeyDown = false;
    p.activePromptObj = null; p.promptHoldTimer = 0;
    p.controlsEnabled = true; p.visible = true;
    p.gravity = null; p.jumpForce = null; p.jumpMultiplier = 1;
    p.stuckToId = null; p.stuckLockControls = false; p.stuckOffsetX = 0; p.stuckOffsetY = 0;
    p.highestY = p.y; p.wrapBounds = null;
    p.camFollow = true; p.camMode = 'normal';
    p.camLockX = null; p.camLockY = null;
    p.camOffsetX = 0; p.camOffsetY = 0; p.camBounds = null;
    p._justLanded = false; p._lastLandedObj = null; p._preImpactVy = 0;
    p._touchingIds = new Set();
    p.moveTarget = null;
    p.moveRing = null;
    p._playPointerDown = false;
    p._stuckTime = 0;
    p.skinAnim = 0;
    p.keys = {};

    const charVol = (typeof GameMenu !== 'undefined' && GameMenu.getVolumes) ? GameMenu.getVolumes().character : 1.0;
    if (pCfg.walkSoundId) {
      const it = Level.data.audio.find(a => a.id === pCfg.walkSoundId);
      if (it?.dataUrl) {
        p.walkSound = new Howl({
          src: [it.dataUrl],
          loop: true,
          html5: false,
          volume: Math.max(0, Math.min(1, (pCfg.walkSoundVolume ?? 0.8) * charVol)),
          rate: pCfg.walkSoundPitch || 1.0,
          onplayerror: () => {
            try {
              p.walkSound?.once?.('unlock', () => {
                if (this.mode === 'play' && p.moving) {
                  try { p.walkSound.play(); } catch (_) {}
                }
              });
            } catch (_) {}
          }
        });
      }
    }
    if (typeof GameMenu !== 'undefined' && GameMenu.onPlayStart) GameMenu.onPlayStart();

    this.banner.active = false;
    this.nowPlaying.active = false;
    this.nowPlaying.title = '';
    this.nowPlaying.audioId = null;
    this.nowPlaying.timer = 0;
    Object.assign(this.camCutscene, {
      active: false, returning: false, triggerId: null,
      barsEnabled: false, barProgress: 0, manualBars: false, elapsed: 0, normalZoom: p.zoom, _playerStarts: {}
    });

    if (typeof CoalEvents !== 'undefined' && CoalEvents.reset) {
      CoalEvents.reset(!!opts.keepIris);
    }
    if (typeof ScriptEngine !== 'undefined') {
      ScriptEngine.resetPlaytestState?.();
      ScriptEngine.inventory = [];
      ScriptEngine.activeSlotIdx = -1;
      ScriptEngine.runStats = { startedAt: Date.now(), interactions: 0 };
      ScriptEngine.resetTweakGroupFlags?.();
      ScriptEngine.resetRetroMinigameProgress?.();
      ScriptEngine.resetGeneratorMinigameProgress?.();
      ScriptEngine.start();
    }

    if (typeof FX !== 'undefined') {
      FX.clearCaches();
      FX.invalidateBake(true);
      if (FX._dirty || (FX._dirtyLights && FX._dirtyLights.size > 0)) FX._dirtyLightsImmediate = true;
    }
    this.invalidateScene();

    if (opts.openIris !== false && !lvl?.instantTransition) {
      this.transition.active = true;
      this.transition.phase = 'opening';
      this.transition.color = '#000000';
      this.transition.maxRadius = Math.hypot(this.cv.width, this.cv.height) * 0.75;
      this.transition.radius = 0;
      this.transition.holdTimer = 0;
      this.transition.targetLevelName = lvl?.name || null;
      this.transition.returnToLastPos = false;
    } else {
      this.transition.active = false;
      this.transition.phase = 'none';
      this.transition.color = '#000000';
    }
    if (lvl && !lvl.instantTransition) this.showLevelBanner(lvl.header || lvl.name, lvl.subtext || '');
    return true;
  },

   stopPlay() {
    if (typeof Coop !== 'undefined') Coop.reset(true);
    this._releaseTouchHold();
    this._drawnPromptHits = [];
    if (this._touchControlsEl) this._touchControlsEl.classList.add('hidden');
    this._touchStateSig = 'off';
    this.thoughtState.alpha = 0; this.thoughtState.forceUntil = 0; this.thoughtState.suppress = false;
    this.stopTrainCrash();
    ScriptEngine.stop();
    this._clearScriptDynamics();
    this._resetPhysicsAndPlanks(false);
    if (this.play.walkSound) { this.play.walkSound.stop(); this.play.walkSound = null; }
    this.play.moveTarget = null;
    this.play.moveRing = null;
    this.play._playPointerDown = false;
    this.play.skinAnim = 0;
    if (typeof GameMenu !== 'undefined' && GameMenu.onPlayStop) GameMenu.onPlayStop();
    this.mode = 'edit';
    this.transition.active = false;
    this.transition.color = '#000000';
    this.banner.active = false;
    this.nowPlaying.active = false;
    this.nowPlaying.title = '';
    this.nowPlaying.audioId = null;
    this.nowPlaying.timer = 0;
    if (this._levelLastPlayerPos) this._levelLastPlayerPos.clear();
    if (typeof CoalEvents !== 'undefined' && CoalEvents.reset) CoalEvents.reset();
    Object.assign(this.camCutscene, { active: false, returning: false, triggerId: null, barsEnabled: false, barProgress: 0, manualBars: false, elapsed: 0, _playerStarts: {} });
    this._beam = null;
    if (typeof VFX !== 'undefined') VFX.clear();
    this.play.ladderId = null;
    this.play.ladderPromptInfo = null;
    this.play.sofaId = null;
    this.play.sofaPromptInfo = null;
    this.play.activePromptObj = null;
    this.play.promptHoldTimer = 0;
    this.play.controlsEnabled = true;
    this.play.visible = true;
    this.play.gravity = null;
    this.play.jumpForce = null;
    this.play.jumpMultiplier = 1;
    this.play.stuckToId = null;
    this.play.stuckLockControls = false;
    this.play.stuckOffsetX = 0;
    this.play.stuckOffsetY = 0;
    this.play.wrapBounds = null;
    this.play.camFollow = true;
    this.play.camMode = 'normal';
    this.play.camLockX = null;
    this.play.camLockY = null;
    this.play.camOffsetX = 0;
    this.play.camOffsetY = 0;
    this.play.camBounds = null;
    this.play._justLanded = false;
    this.play._lastLandedObj = null;
    this.play._touchingIds = null;
    if (this.playtestInitialSnapshot) {
      Level.restore(this.playtestInitialSnapshot);
      this.playtestInitialSnapshot = null;
      this.restoreLevelCam();
      if (typeof clearSpriteCaches === 'function') clearSpriteCaches();
      else spriteCache.clear();
      if (typeof ImageStore !== 'undefined' && ImageStore.prune) ImageStore.prune(Level.data?.images);
      this._signLayoutCache = new WeakMap();
      this._clearRenderBatches();
      FX.clearCaches();
      FX.invalidateBake(true); this.invalidateScene();
      Explorer.validateSelection();
      Explorer.render(); Explorer.renderProps();
    }
    if (document.body.classList.contains('standalone-game-mode')) {
      setTimeout(() => this.startPlay(), 100);
    }
  },

  _rasterColliderCache: new WeakMap(),

  _greedyMergeGridRects(grid, gw, gh) {
    const rects = [];
    const vis = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const idx = y * gw + x;
        if (!grid[idx] || vis[idx]) continue;
        let rw = 1;
        while (x + rw < gw && grid[y * gw + x + rw] && !vis[y * gw + x + rw]) rw++;
        let rh = 1;
        outer: while (y + rh < gh) {
          for (let k = 0; k < rw; k++) {
            const ni = (y + rh) * gw + x + k;
            if (!grid[ni] || vis[ni]) break outer;
          }
          rh++;
        }
        for (let yy = 0; yy < rh; yy++) {
          for (let xx = 0; xx < rw; xx++) vis[(y + yy) * gw + x + xx] = 1;
        }
        rects.push({ x0: x / gw - 0.5, y0: y / gh - 0.5, x1: (x + rw) / gw - 0.5, y1: (y + rh) / gh - 0.5 });
      }
    }
    return rects;
  },

  _getSpritePixelRects(sp) {
    if (!sp || !Array.isArray(sp.pixels)) return null;
    const cached = this._rasterColliderCache.get(sp);
    if (cached && cached.pixRef === sp.pixels && cached.w === sp.w && cached.h === sp.h) {
      return cached.rects;
    }
    const sw = Math.max(1, Math.round(sp.w || 1));
    const sh = Math.max(1, Math.round(sp.h || 1));
    const gw = Math.min(32, sw), gh = Math.min(32, sh);
    const grid = new Uint8Array(gw * gh);
    let any = false;
    for (let gy = 0; gy < gh; gy++) {
      const sy0 = Math.floor((gy * sh) / gh), sy1 = Math.max(sy0 + 1, Math.floor(((gy + 1) * sh) / gh));
      for (let gx = 0; gx < gw; gx++) {
        const sx0 = Math.floor((gx * sw) / gw), sx1 = Math.max(sx0 + 1, Math.floor(((gx + 1) * sw) / gw));
        let solidCell = false;
        for (let py = sy0; py < sy1 && !solidCell; py++) {
          for (let px = sx0; px < sx1; px++) {
            if (sp.pixels[py * sw + px]) { solidCell = true; break; }
          }
        }
        if (solidCell) { grid[gy * gw + gx] = 1; any = true; }
      }
    }
    const rects = any ? this._greedyMergeGridRects(grid, gw, gh) : [];
    this._rasterColliderCache.set(sp, { pixRef: sp.pixels, w: sp.w, h: sp.h, rects });
    return rects;
  },

  _getImageOpaqueRects(img) {
    if (!img || !img.complete || !(img.naturalWidth > 0) || !(img.naturalHeight > 0)) return null;
    const cached = this._rasterColliderCache.get(img);
    if (cached && cached.src === img.src && cached.nw === img.naturalWidth && cached.nh === img.naturalHeight) {
      return cached.rects;
    }
    const gw = Math.min(32, img.naturalWidth);
    const gh = Math.min(32, img.naturalHeight);
    let rects = [];
    try {
      const cv = this._colliderScanCv || (this._colliderScanCv = document.createElement('canvas'));
      if (cv.width !== gw || cv.height !== gh) { cv.width = gw; cv.height = gh; this._colliderScanCtx = null; }
      const ctx = this._colliderScanCtx || (this._colliderScanCtx = cv.getContext('2d', { willReadFrequently: true }));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, gw, gh);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, gw, gh);
      const data = ctx.getImageData(0, 0, gw, gh).data;
      const grid = new Uint8Array(gw * gh);
      let any = false;
      for (let i = 0; i < gw * gh; i++) {
        if (data[i * 4 + 3] > 24) { grid[i] = 1; any = true; }
      }
      if (any) rects = this._greedyMergeGridRects(grid, gw, gh);
    } catch (e) {
      rects = [{ x0: -0.5, y0: -0.5, x1: 0.5, y1: 0.5 }];
    }
    this._rasterColliderCache.set(img, { src: img.src, nw: img.naturalWidth, nh: img.naturalHeight, rects });
    return rects;
  },

  _getComplexEntry(o) {
    if (!o) return null;
    const w = Math.abs(o.w || 0), h = Math.abs(o.h || 0);
    if (!(w > 0 && h > 0)) return null;
    const sp = o.type === 'sprite' ? Level.data?.sprites?.[o.spriteId] : null;
    const img = o.type === 'image' && typeof ImageStore !== 'undefined' ? ImageStore.get(o.imageId) : null;
    const imgReady = !!(img && img.complete && img.naturalWidth > 0);
    const sig = `${o.type}|${w}|${h}|${o.flipX ? 1 : 0}${o.flipY ? 1 : 0}|${o.arrow || ''}|${o.spriteId || ''}|${sp ? (sp._ver || 0) : 0}|${o.imageId || ''}|${imgReady ? 1 : 0}`;
    const prev = this._complexCache.get(o);
    if (prev && prev.sig === sig) return prev;

    const hw = w * 0.5, hh = h * 0.5;
    const fx = o.flipX ? -1 : 1, fy = o.flipY ? -1 : 1;
    let prims = null;

    if (o.type === 'sign') {
      if (o.arrow === 'right' || o.arrow === 'left') {
        const tip = Math.min(h * 0.6, w * 0.3);
        const dir = o.arrow === 'left' ? -1 : 1;
        const bodyR = (w * 0.5 - tip) * dir;
        const backX = -w * 0.5 * dir;
        const tipX = w * 0.5 * dir;
        prims = [{
          kind: 'poly',
          pts: [
            { x: backX, y: -hh },
            { x: bodyR, y: -hh },
            { x: tipX, y: 0 },
            { x: bodyR, y: hh },
            { x: backX, y: hh }
          ]
        }];
      } else {
        prims = [{ kind: 'box', x0: -hw, y0: -hh, x1: hw, y1: hh }];
      }
    } else if (o.type === 'image') {
      const rects = this._getImageOpaqueRects(img);
      if (!rects || !rects.length) {
        prims = [{ kind: 'box', x0: -hw, y0: -hh, x1: hw, y1: hh }];
      } else {
        prims = [];
        for (let i = 0; i < rects.length; i++) {
          const r = rects[i];
          const ax = r.x0 * w * fx, bx = r.x1 * w * fx;
          const ay = r.y0 * h * fy, by = r.y1 * h * fy;
          prims.push({ kind: 'box', x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) });
        }
      }
    } else if (!sp) {
      prims = [{ kind: 'box', x0: -hw, y0: -hh, x1: hw, y1: hh }];
    } else {
      const sw = Math.max(1, sp.w || 1), sh = Math.max(1, sp.h || 1);
      prims = [];

      if (Array.isArray(sp.pixels) && sp.pixels.some(Boolean)) {
        const pixRects = this._getSpritePixelRects(sp);
        if (pixRects) {
          for (let i = 0; i < pixRects.length; i++) {
            const r = pixRects[i];
            const ax = r.x0 * w * fx, bx = r.x1 * w * fx;
            const ay = r.y0 * h * fy, by = r.y1 * h * fy;
            prims.push({ kind: 'box', x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) });
          }
        }
      }

      if (Array.isArray(sp.vectors) && sp.vectors.length) {
        const sx = (w / sw) * fx, sy = (h / sh) * fy;
        for (let i = 0; i < sp.vectors.length; i++) {
          const v = sp.vectors[i];
          if (!v || (v.w || 0) <= 0 || (v.h || 0) <= 0) continue;
          const cx = ((v.x || 0) - sw * 0.5) * sx;
          const cy = ((v.y || 0) - sh * 0.5) * sy;
          const vhw = (v.w || 0) * 0.5, vhh = (v.h || 0) * 0.5;
          const rotRad = (v.rotation || 0) * Math.PI / 180;
          if (v.type === 'circle') {
            if (Math.abs(rotRad) < 1e-5) {
              prims.push({ kind: 'ellipse', cx, cy, rx: Math.abs(vhw * sx), ry: Math.abs(vhh * sy), rot: 0 });
            } else {
              const cs = Math.cos(rotRad), sn = Math.sin(rotRad);
              const m00 = sx * vhw * cs, m01 = -sx * vhh * sn;
              const m10 = sy * vhw * sn, m11 = sy * vhh * cs;
              const a11 = m00 * m00 + m01 * m01;
              const a22 = m10 * m10 + m11 * m11;
              const a12 = m00 * m10 + m01 * m11;
              const tr = a11 + a22, diff = a11 - a22;
              const disc = Math.hypot(diff, 2 * a12);
              const rx = Math.sqrt(Math.max(0.01, 0.5 * (tr + disc)));
              const ry = Math.sqrt(Math.max(0.01, 0.5 * (tr - disc)));
              const rot = disc > 1e-6 ? 0.5 * Math.atan2(2 * a12, diff) : 0;
              prims.push({ kind: 'ellipse', cx, cy, rx, ry, rot });
            }
          } else if (v.type === 'triangle') {
            const cs = Math.cos(rotRad), sn = Math.sin(rotRad);
            const mapPt = (px, py) => ({
              x: ((v.x || 0) + px * cs - py * sn - sw * 0.5) * sx,
              y: ((v.y || 0) + px * sn + py * cs - sh * 0.5) * sy
            });
            prims.push({ kind: 'poly', pts: [mapPt(0, -vhh), mapPt(vhw, vhh), mapPt(-vhw, vhh)] });
          } else {
            if (Math.abs(rotRad) < 1e-5) {
              const xA = ((v.x || 0) - vhw - sw * 0.5) * sx, xB = ((v.x || 0) + vhw - sw * 0.5) * sx;
              const yA = ((v.y || 0) - vhh - sh * 0.5) * sy, yB = ((v.y || 0) + vhh - sh * 0.5) * sy;
              prims.push({ kind: 'box', x0: Math.min(xA, xB), y0: Math.min(yA, yB), x1: Math.max(xA, xB), y1: Math.max(yA, yB) });
            } else {
              const cs = Math.cos(rotRad), sn = Math.sin(rotRad);
              const mapPt = (px, py) => ({
                x: ((v.x || 0) + px * cs - py * sn - sw * 0.5) * sx,
                y: ((v.y || 0) + px * sn + py * cs - sh * 0.5) * sy
              });
              prims.push({
                kind: 'poly',
                pts: [mapPt(-vhw, -vhh), mapPt(vhw, -vhh), mapPt(vhw, vhh), mapPt(-vhw, vhh)]
              });
            }
          }
        }
      }
      if (!prims.length) prims = [{ kind: 'box', x0: -hw, y0: -hh, x1: hw, y1: hh }];
    }

    const entry = { sig, prims, path: null };
    this._complexCache.set(o, entry);
    return entry;
  },

  _getComplexPrimitives(o) {
    const entry = this._getComplexEntry(o);
    return entry ? entry.prims : null;
  },

  _closestPointOnEllipse(pxAbs, pyAbs, a, b) {
    if (a <= 0 || b <= 0) return { x: 0, y: 0, inside: false };
    const normSq = (pxAbs / a) * (pxAbs / a) + (pyAbs / b) * (pyAbs / b);
    const inside = normSq <= 1;
    if (Math.abs(a - b) < 1e-5) {
      const d = Math.hypot(pxAbs, pyAbs);
      if (d < 1e-6) return { x: a, y: 0, inside: true };
      return { x: (pxAbs / d) * a, y: (pyAbs / d) * b, inside };
    }
    let swapped = false, e0 = a, e1 = b, y0 = pxAbs, y1 = pyAbs;
    if (e0 < e1) { swapped = true; e0 = b; e1 = a; y0 = pyAbs; y1 = pxAbs; }
    let x = 0, y = 0;
    if (y1 > 0) {
      if (y0 > 0) {
        const z0 = y0 / e0, z1 = y1 / e1, r0 = (e0 / e1) * (e0 / e1);
        const g = z0 * z0 + z1 * z1 - 1;
        let t0, t1;
        if (g <= 0) {
          t0 = -1 + z1; t1 = 0;
        } else {
          t0 = 0; t1 = Math.hypot(r0 * z0, z1) - 1;
        }
        for (let iter = 0; iter < 22; iter++) {
          const tm = 0.5 * (t0 + t1);
          const aTerm = (r0 * z0) / (tm + r0), bTerm = z1 / (tm + 1);
          if (aTerm * aTerm + bTerm * bTerm - 1 > 0) t0 = tm;
          else t1 = tm;
        }
        const t = 0.5 * (t0 + t1);
        x = (r0 * y0) / (t + r0);
        y = y1 / (t + 1);
      } else {
        x = 0; y = e1;
      }
    } else {
      const num = e0 * y0, den = e0 * e0 - e1 * e1;
      if (num < den) {
        const xr = num / den;
        x = e0 * xr;
        y = e1 * Math.sqrt(Math.max(0, 1 - xr * xr));
      } else {
        x = e0; y = 0;
      }
    }
    return swapped ? { x: y, y: x, inside } : { x, y, inside };
  },

  _testCirclePrim(lx, ly, r, prim, outPush) {
    const rSq = r * r;
    if (prim.kind === 'box') {
      const cx = lx < prim.x0 ? prim.x0 : (lx > prim.x1 ? prim.x1 : lx);
      const cy = ly < prim.y0 ? prim.y0 : (ly > prim.y1 ? prim.y1 : ly);
      const dx = lx - cx, dy = ly - cy, dSq = dx * dx + dy * dy;
      if (dSq >= rSq) return false;
      if (outPush) {
        if (dSq > 1e-6) {
          const dist = Math.sqrt(dSq), pen = r - dist;
          outPush.x = (dx / dist) * pen; outPush.y = (dy / dist) * pen;
        } else {
          const dL = (lx - prim.x0) + r, dR = (prim.x1 - lx) + r;
          const dT = (ly - prim.y0) + r, dB = (prim.y1 - ly) + r;
          const minD = Math.min(dL, dR, dT, dB);
          if (minD === dL) { outPush.x = -dL; outPush.y = 0; }
          else if (minD === dR) { outPush.x = dR; outPush.y = 0; }
          else if (minD === dT) { outPush.x = 0; outPush.y = -dT; }
          else { outPush.x = 0; outPush.y = dB; }
        }
      }
      return true;
    }

    if (prim.kind === 'ellipse') {
      const dxC = lx - prim.cx, dyC = ly - prim.cy;
      let ex = dxC, ey = dyC, cs = 1, sn = 0;
      if (prim.rot !== 0) {
        cs = Math.cos(prim.rot); sn = Math.sin(prim.rot);
        ex = dxC * cs + dyC * sn;
        ey = -dxC * sn + dyC * cs;
      }
      const ax = Math.max(0.25, prim.rx), ay = Math.max(0.25, prim.ry);
      if (Math.abs(ex) > ax + r || Math.abs(ey) > ay + r) return false;
      const cp = this._closestPointOnEllipse(Math.abs(ex), Math.abs(ey), ax, ay);
      const qx = ex < 0 ? -cp.x : cp.x, qy = ey < 0 ? -cp.y : cp.y;
      const vx = ex - qx, vy = ey - qy, dSq = vx * vx + vy * vy;
      if (!cp.inside && dSq >= rSq) return false;
      if (outPush) {
        let pxL = 0, pyL = 0;
        const dist = Math.sqrt(dSq);
        if (cp.inside) {
          if (dist > 1e-5) {
            const pen = dist + r;
            pxL = (-vx / dist) * pen; pyL = (-vy / dist) * pen;
          } else {
            pxL = (qx >= 0 ? 1 : -1) * r; pyL = (qy >= 0 ? 1 : -1) * r;
            const dl = Math.hypot(pxL, pyL) || 1;
            pxL = (pxL / dl) * r; pyL = (pyL / dl) * r;
          }
        } else {
          const pen = r - dist;
          pxL = (vx / (dist || 1)) * pen; pyL = (vy / (dist || 1)) * pen;
        }
        outPush.x = prim.rot === 0 ? pxL : (pxL * cs - pyL * sn);
        outPush.y = prim.rot === 0 ? pyL : (pxL * sn + pyL * cs);
      }
      return true;
    }

    if (prim.kind === 'poly') {
      const pts = prim.pts, n = pts.length;
      if (n < 3) return false;
      let inside = false;
      let bestDistSq = Infinity, bestQx = 0, bestQy = 0;
      let bestAx = 0, bestAy = 0, bestBx = 0, bestBy = 0;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const ax = pts[j].x, ay = pts[j].y, bx = pts[i].x, by = pts[i].y;
        if (((by > ly) !== (ay > ly)) && (lx < (ax - bx) * (ly - by) / (ay - by + 1e-12) + bx)) {
          inside = !inside;
        }
        const ex = bx - ax, ey = by - ay, lenSq = ex * ex + ey * ey;
        let t = lenSq > 1e-8 ? ((lx - ax) * ex + (ly - ay) * ey) / lenSq : 0;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const qx = ax + t * ex, qy = ay + t * ey;
        const dx = lx - qx, dy = ly - qy, dSq = dx * dx + dy * dy;
        if (dSq < bestDistSq) {
          bestDistSq = dSq; bestQx = qx; bestQy = qy;
          bestAx = ax; bestAy = ay; bestBx = bx; bestBy = by;
        }
      }
      if (!inside && bestDistSq >= rSq) return false;
      if (outPush) {
        const dist = Math.sqrt(bestDistSq);
        if (inside) {
          if (dist > 1e-5) {
            const pen = dist + r;
            outPush.x = ((bestQx - lx) / dist) * pen;
            outPush.y = ((bestQy - ly) / dist) * pen;
          } else {
            const ex = bestBx - bestAx, ey = bestBy - bestAy;
            let nx = -ey, ny = ex;
            const nl = Math.hypot(nx, ny) || 1;
            nx /= nl; ny /= nl;
            let cx = 0, cy = 0;
            for (let i = 0; i < n; i++) { cx += pts[i].x; cy += pts[i].y; }
            cx /= n; cy /= n;
            if ((bestQx - cx) * nx + (bestQy - cy) * ny < 0) { nx = -nx; ny = -ny; }
            outPush.x = nx * r; outPush.y = ny * r;
          }
        } else {
          const pen = r - dist;
          outPush.x = ((lx - bestQx) / (dist || 1)) * pen;
          outPush.y = ((ly - bestQy) / (dist || 1)) * pen;
        }
      }
      return true;
    }
    return false;
  },

  _testSolidObject(o, px, py, r, outWorldPush = null) {
    const rot = o.rotation || 0, hw = Math.abs(o.w) * 0.5, hh = Math.abs(o.h) * 0.5;
    if (!(hw > 0 && hh > 0)) return false;
    const dxw = px - o.x, dyw = py - o.y;
    let lx, ly, cos = 1, sin = 0;
    if (rot === 0) {
      lx = dxw; ly = dyw;
    } else {
      const rad = rot * (Math.PI / 180);
      cos = Math.cos(rad); sin = Math.sin(rad);
      lx = dxw * cos + dyw * sin; ly = -dxw * sin + dyw * cos;
    }
    if (Math.abs(lx) > hw + r || Math.abs(ly) > hh + r) return false;

    const mode = Level.getCollisionMode(o);
    if (mode !== 'complex') {
      const cx = lx < -hw ? -hw : (lx > hw ? hw : lx);
      const cy = ly < -hh ? -hh : (ly > hh ? hh : ly);
      const dx = lx - cx, dy = ly - cy, distSq = dx * dx + dy * dy;
      if (distSq >= r * r) return false;
      if (outWorldPush) {
        let pLX = 0, pLY = 0;
        if (distSq > 0.0001) {
          const dist = Math.sqrt(distSq), pen = r - dist;
          pLX = (dx / dist) * pen; pLY = (dy / dist) * pen;
        } else {
          const leftDist = (hw + r) - Math.abs(lx), topDist = (hh + r) - Math.abs(ly);
          if (leftDist < topDist) pLX = (lx >= 0 ? 1 : -1) * leftDist;
          else pLY = (ly >= 0 ? 1 : -1) * topDist;
        }
        outWorldPush.x = rot === 0 ? pLX : (pLX * cos - pLY * sin);
        outWorldPush.y = rot === 0 ? pLY : (pLX * sin + pLY * cos);
      }
      return true;
    }

    const prims = this._getComplexPrimitives(o);
    if (!prims || !prims.length) return false;
    const tmp = outWorldPush ? { x: 0, y: 0 } : null;
    let hit = false, bestMagSq = -1, bestLX = 0, bestLY = 0;
    for (let i = 0; i < prims.length; i++) {
      if (this._testCirclePrim(lx, ly, r, prims[i], tmp)) {
        if (!outWorldPush) return true;
        hit = true;
        const magSq = tmp.x * tmp.x + tmp.y * tmp.y;
        if (magSq > bestMagSq) {
          bestMagSq = magSq; bestLX = tmp.x; bestLY = tmp.y;
        }
      }
    }
    if (hit && outWorldPush) {
      outWorldPush.x = rot === 0 ? bestLX : (bestLX * cos - bestLY * sin);
      outWorldPush.y = rot === 0 ? bestLY : (bestLX * sin + bestLY * cos);
    }
    return hit;
  },

  _isPointInWaterIgnore(wx, wy, pad = 2.0) {
    const sc = this.scene();
    if (!sc.waterIgnores || !sc.waterIgnores.length) return false;
    const effPad = Math.max(0.25, pad);
    const hits = this._queryBounds(sc, wx - effPad - 2, wy - effPad - 2, wx + effPad + 2, wy + effPad + 2, this._wiScratch, false);
    const DEG2RAD = Math.PI / 180;
    for (let i = 0; i < hits.length; i++) {
      const o = hits[i].o;
      if ((o.type !== 'sprite' && o.type !== 'image' && o.type !== 'sign') || Level.getCollisionMode(o) !== 'waterIgnore') continue;
      const hw = Math.abs(o.w || 0) * 0.5, hh = Math.abs(o.h || 0) * 0.5;
      if (!(hw > 0 && hh > 0)) continue;
      const dx = wx - o.x, dy = wy - o.y;
      const rot = o.rotation || 0;
      let lx, ly;
      if (rot === 0) {
        lx = dx; ly = dy;
      } else {
        const rad = rot * DEG2RAD, cos = Math.cos(rad), sin = Math.sin(rad);
        lx = dx * cos + dy * sin;
        ly = -dx * sin + dy * cos;
      }
      if (Math.abs(lx) > hw + effPad || Math.abs(ly) > hh + effPad) continue;
      const prims = this._getComplexPrimitives(o);
      if (!prims || !prims.length) return true;
      for (let k = 0; k < prims.length; k++) {
        if (this._testCirclePrim(lx, ly, effPad, prims[k], null)) return true;
      }
    }
    return false;
  },

  _sideHalfW(r = this.play.r) {
    return Math.max(3.5, r * 0.54);
  },

  _sideFootHalfW(r = this.play.r) {
    return Math.max(2.0, r * 0.34);
  },

  _hasSideSupport(px, py, r) {
    const footHw = this._sideFootHalfW(r);
    if (this._collidesSideBox(px, py + 0.85, footHw, r, false)) return true;
    const slopeHw = Math.max(1.2, footHw * 0.65);
    if (this._collidesSideBox(px, py + 3.8, slopeHw, r, false)) return true;
    if ((this.play?.vy ?? 0) >= 0 && this._findOneWayLanding(px, py + r - 3.5, py + r + 1.5, footHw)) return true;
    const hw = this._sideHalfW(r);
    if (this._hasRotatedSlopeSupport(px, py, hw, r)) return true;
    return false;
  },

  _getRotatedBuildSurfaceY(o, px) {
    if (!o || o.type !== 'build') return null;
    const rot = o.rotation || 0;
    const ohw = Math.abs(o.w || 0) * 0.5;
    const ohh = Math.abs(o.h || 0) * 0.5;
    if (!(ohw > 0 && ohh > 0)) return null;
    if (rot === 0) {
      if (px >= o.x - ohw - 0.5 && px <= o.x + ohw + 0.5) return o.y - ohh;
      return null;
    }
    const rad = rot * (Math.PI / 180);
    const cs = Math.cos(rad), sn = Math.sin(rad);
    const x1 = o.x - ohw * cs + ohh * sn;
    const y1 = o.y - ohw * sn - ohh * cs;
    const x2 = o.x + ohw * cs + ohh * sn;
    const y2 = o.y + ohw * sn - ohh * cs;
    const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
    if (px < minX - 1.0 || px > maxX + 1.0) return null;
    const dx = x2 - x1;
    if (Math.abs(dx) < 1e-4) return Math.min(y1, y2);
    const t = Math.max(0, Math.min(1, (px - x1) / dx));
    return y1 + t * (y2 - y1);
  },

  _hasRotatedSlopeSupport(px, py, hw, r) {
    const sc = this.scene();
    const hits = this._queryBounds(sc, px - hw - 4, py + r - 6, px + hw + 4, py + r + 6, this._auxScratch, false);
    for (let i = 0; i < hits.length; i++) {
      const o = hits[i].o;
      if (o.type !== 'build') continue;
      const rot = o.rotation || 0;
      if (Math.abs(rot % 180) < 0.5) continue;
      const bcm = Level.getCollisionMode(o);
      if (bcm === 'none' || bcm === 'waterIgnore') continue;
      if (bcm === 'oneWay') {
        const topY = this._getRotatedBuildSurfaceY(o, px);
        if (topY !== null && Math.abs((py + r) - topY) <= 4.0) return true;
      } else {
        if (this._testSolidBuildBox(o, px, py + 1.2, hw, r) || this._testSolidBuildBox(o, px, py + 2.8, hw, r)) {
          let normRot = ((rot % 180) + 180) % 180;
          if (normRot > 90) normRot -= 180;
          if (Math.abs(normRot) <= 65) return true;
        }
      }
    }
    return false;
  },

  playJumpSound() {
    if (typeof Coop !== 'undefined' && Coop.active && Coop.getContextPlayerId() !== Coop.activePlayerId) return;
    const pCfg = (typeof Level !== 'undefined' && Level.data?.player) ? Level.data.player : {};
    const charVol = (typeof GameMenu !== 'undefined' && GameMenu.getVolumes) ? GameMenu.getVolumes().character : 1.0;
    if (charVol <= 0.001) return;
    if (pCfg.jumpSoundId && typeof Howl !== 'undefined') {
      const a = Level.data.audio?.find(s => s.id === pCfg.jumpSoundId);
      if (a?.dataUrl) {
        const h = new Howl({
          src: [a.dataUrl],
          volume: Math.max(0, Math.min(1, (pCfg.jumpSoundVolume ?? 0.85) * (a.volume ?? 1) * charVol)),
          rate: pCfg.jumpSoundPitch || 1.0
        });
        h.once('end', () => h.unload());
        h.play();
        return;
      }
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (typeof Howler !== 'undefined' && Howler.ctx) ? Howler.ctx : (this._sfxCtx || (this._sfxCtx = new AC()));
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(155, now);
      osc.frequency.exponentialRampToValueAtTime(390, now + 0.11);
      const userVol = Math.max(0, Math.min(1, (pCfg.jumpSoundVolume ?? 0.85) * charVol));
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18 * userVol, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    } catch (_) {}
  },

  playLandSound(preImpactVy = 180) {
    if (typeof Coop !== 'undefined' && Coop.active && Coop.getContextPlayerId() !== Coop.activePlayerId) return;
    const pCfg = (typeof Level !== 'undefined' && Level.data?.player) ? Level.data.player : {};
    const charVol = (typeof GameMenu !== 'undefined' && GameMenu.getVolumes) ? GameMenu.getVolumes().character : 1.0;
    if (charVol <= 0.001) return;
    const kImpact = Math.min(1.3, Math.max(0.35, (preImpactVy || 150) / 380));
    if (pCfg.landSoundId && typeof Howl !== 'undefined') {
      const a = Level.data.audio?.find(s => s.id === pCfg.landSoundId);
      if (a?.dataUrl) {
        const h = new Howl({
          src: [a.dataUrl],
          volume: Math.max(0, Math.min(1, (pCfg.landSoundVolume ?? 0.8) * kImpact * (a.volume ?? 1) * charVol)),
          rate: pCfg.landSoundPitch || 1.0
        });
        h.once('end', () => h.unload());
        h.play();
        return;
      }
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (typeof Howler !== 'undefined' && Howler.ctx) ? Howler.ctx : (this._sfxCtx || (this._sfxCtx = new AC()));
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.075);
      const userVol = Math.max(0, Math.min(1, (pCfg.landSoundVolume ?? 0.8) * charVol));
      const vol = Math.min(0.28, 0.20 * kImpact * userVol);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(vol, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    } catch (_) {}
  },

  _getOneWayTopSpan(o) {
    if (!o) return null;
    const ohw = Math.abs(o.w || 0) * 0.5;
    const ohh = Math.abs(o.h || 0) * 0.5;
    if (!(ohw > 0 && ohh > 0)) return null;
    const rot = o.rotation || 0;
    if (rot === 0) {
      return { left: o.x - ohw, right: o.x + ohw, top: o.y - ohh };
    }
    const rad = rot * (Math.PI / 180);
    const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
    const bhw = ohw * cos + ohh * sin;
    const bhh = ohw * sin + ohh * cos;
    return { left: o.x - bhw, right: o.x + bhw, top: o.y - bhh };
  },

  _findOneWayLanding(px, prevBottom, newBottom, hw) {
    const sc = this.scene();
    if (!sc.oneWays || !sc.oneWays.length) return null;
    let best = null;
    const oneWays = sc.oneWays;
    for (let i = 0; i < oneWays.length; i++) {
      const o = oneWays[i];
      if (o.type === 'fragilePlank' && (o._broken || o.visible === false)) continue;
      if (o.type === 'build' && (o.rotation || 0) && o.cells && o.cells.length) {
        const top = this._getRotatedBuildSurfaceY(o, px);
        if (top !== null && prevBottom <= top + 5.0 && newBottom >= top - 1.5) {
          if (!best || top < best.top) best = { obj: o, top };
        }
        continue;
      }
      if (o.type === 'build' && !(o.rotation || 0) && o.cells && o.cells.length) {
        const prep = getPrep(o);
        const rects = prep.opaqueSolidRects;
        if (rects && rects.length) {
          for (let j = 0; j < rects.length; j++) {
            const q = rects[j];
            const qx0 = Math.max(-o.w / 2, q.x);
            const qx1 = Math.min(o.w / 2, q.x + q.w);
            const qy0 = Math.max(-o.h / 2, q.y);
            if (qx1 <= qx0) continue;
            const left = o.x + qx0, right = o.x + qx1, top = o.y + qy0;
            if (px + hw <= left + 0.5 || px - hw >= right - 0.5) continue;
            if (prevBottom <= top + 5.0 && newBottom >= top - 0.5) {
              if (!best || top < best.top) best = { obj: o, top };
            }
          }
          continue;
        }
        const solids = prep.sideSolids;
        if (solids && solids.length) {
          for (let j = 0; j < solids.length; j++) {
            const q = solids[j];
            const qx0 = Math.max(-o.w / 2, q.x);
            const qx1 = Math.min(o.w / 2, q.x + q.s);
            const qy0 = Math.max(-o.h / 2, q.y);
            if (qx1 <= qx0) continue;
            const left = o.x + qx0, right = o.x + qx1, top = o.y + qy0;
            if (px + hw <= left + 0.5 || px - hw >= right - 0.5) continue;
            if (prevBottom <= top + 5.0 && newBottom >= top - 0.5) {
              if (!best || top < best.top) best = { obj: o, top };
            }
          }
          continue;
        }
      }
      const span = this._getOneWayTopSpan(o);
      if (!span) continue;
      if (px + hw <= span.left + 0.5 || px - hw >= span.right - 0.5) continue;
      if (prevBottom <= span.top + 5.0 && newBottom >= span.top - 0.5) {
        if (!best || span.top < best.top) {
          best = { obj: o, top: span.top };
        }
      }
    }
    return best;
  },

  _testSolidBuildBox(o, px, py, hw, hh, outWorldPush = null) {
    const rot = o.rotation || 0;
    const dxw = px - o.x, dyw = py - o.y;
    let lx, ly, cs = 1, sn = 0, uX = 1, uY = 0, vX = 0, vY = 1;
    if (rot === 0) {
      lx = dxw; ly = dyw;
    } else {
      const a = -rot * (Math.PI / 180);
      cs = Math.cos(a); sn = Math.sin(a);
      lx = dxw * cs - dyw * sn; ly = dxw * sn + dyw * cs;
      uX = cs; uY = sn; vX = -sn; vY = cs;
    }
    const boundX = Math.abs(uX) * hw + Math.abs(vX) * hh;
    const boundY = Math.abs(uY) * hw + Math.abs(vY) * hh;
    if (Math.abs(lx) > Math.abs(o.w || 0) * 0.5 + boundX || Math.abs(ly) > Math.abs(o.h || 0) * 0.5 + boundY) return false;
    const prep = getPrep(o);
    const rects = prep.opaqueSolidRects;
    const tmp = outWorldPush ? { x: 0, y: 0 } : null;
    let hit = false, bestMagSq = -1, bestLX = 0, bestLY = 0;

    if (rects && rects.length) {
      for (let j = 0; j < rects.length; j++) {
        const q = rects[j];
        const qx0 = Math.max(-o.w / 2, q.x);
        const qx1 = Math.min(o.w / 2, q.x + q.w);
        const qy0 = Math.max(-o.h / 2, q.y);
        const qy1 = Math.min(o.h / 2, q.y + q.h);
        if (qx1 <= qx0 || qy1 <= qy0) continue;
        let pHit = false;
        if (rot === 0) {
          const ox = Math.min(lx + hw, qx1) - Math.max(lx - hw, qx0);
          const oy = Math.min(ly + hh, qy1) - Math.max(ly - hh, qy0);
          if (ox > 1e-6 && oy > 1e-6) {
            pHit = true;
            if (tmp) {
              const cx = (qx0 + qx1) * 0.5, cy = (qy0 + qy1) * 0.5;
              if (ox < oy) { tmp.x = lx < cx ? -ox : ox; tmp.y = 0; }
              else { tmp.x = 0; tmp.y = ly < cy ? -oy : oy; }
            }
          }
        } else {
          pHit = this._testOBBVsBox(lx, ly, uX, uY, vX, vY, hw, hh, qx0, qy0, qx1, qy1, tmp);
        }
        if (pHit) {
          if (!outWorldPush) return true;
          hit = true;
          const mSq = tmp.x * tmp.x + tmp.y * tmp.y;
          if (mSq > bestMagSq) { bestMagSq = mSq; bestLX = tmp.x; bestLY = tmp.y; }
        }
      }
    } else {
      const solids = prep.sideSolids;
      for (let j = 0; j < solids.length; j++) {
        const q = solids[j];
        const qx0 = Math.max(-o.w / 2, q.x);
        const qx1 = Math.min(o.w / 2, q.x + q.s);
        const qy0 = Math.max(-o.h / 2, q.y);
        const qy1 = Math.min(o.h / 2, q.y + q.s);
        if (qx1 <= qx0 || qy1 <= qy0) continue;
        let pHit = false;
        if (rot === 0) {
          const ox = Math.min(lx + hw, qx1) - Math.max(lx - hw, qx0);
          const oy = Math.min(ly + hh, qy1) - Math.max(ly - hh, qy0);
          if (ox > 1e-6 && oy > 1e-6) {
            pHit = true;
            if (tmp) {
              const cx = (qx0 + qx1) * 0.5, cy = (qy0 + qy1) * 0.5;
              if (ox < oy) { tmp.x = lx < cx ? -ox : ox; tmp.y = 0; }
              else { tmp.x = 0; tmp.y = ly < cy ? -oy : oy; }
            }
          }
        } else {
          pHit = this._testOBBVsBox(lx, ly, uX, uY, vX, vY, hw, hh, qx0, qy0, qx1, qy1, tmp);
        }
        if (pHit) {
          if (!outWorldPush) return true;
          hit = true;
          const mSq = tmp.x * tmp.x + tmp.y * tmp.y;
          if (mSq > bestMagSq) { bestMagSq = mSq; bestLX = tmp.x; bestLY = tmp.y; }
        }
      }
    }
    if (hit && outWorldPush) {
      outWorldPush.x = rot === 0 ? bestLX : (bestLX * cs + bestLY * sn);
      outWorldPush.y = rot === 0 ? bestLY : (-bestLX * sn + bestLY * cs);
    }
    return hit;
  },

  _findLandingObject(px, py, r) {
    const sc = this.scene();
    const hw = this._sideHalfW(r);
    const hits = this._queryBounds(sc, px - hw - 2, py + r - 4, px + hw + 2, py + r + 4, this._auxScratch, false);
    for (let i = 0; i < hits.length; i++) {
      const o = hits[i].o;
      if (o.id === this.play?.sofaId) continue;
      const t = o.type;
      if (t === 'fragilePlank' && (o._broken || o.visible === false)) continue;
      if (t !== 'sprite' && t !== 'image' && t !== 'sign' && t !== 'sofa' && t !== 'fragilePlank' && t !== 'build') continue;
      const cm = Level.getCollisionMode(o);
      if (cm === 'none' || cm === 'waterIgnore' || cm === 'oneWay') continue;
      if (t === 'build') {
        if (this._testSolidBuildBox(o, px, py + 1.5, hw, r) || this._testSolidBuildBox(o, px, py + 3.0, hw, r)) return o;
      } else if (this._testSolidObjectBox(o, px, py + 1.5, hw, r, null)) {
        return o;
      }
    }
    return null;
  },

  _ladderWorldToLocal(ld, wx, wy) {
    const rot = ld.rotation || 0;
    const dx = wx - ld.x, dy = wy - ld.y;
    if (!rot) return { x: dx, y: dy };
    const a = -rot * (Math.PI / 180), cs = Math.cos(a), sn = Math.sin(a);
    return { x: dx * cs - dy * sn, y: dx * sn + dy * cs };
  },

  _ladderLocalToWorld(ld, lx, ly) {
    const rot = ld.rotation || 0;
    if (!rot) return { x: ld.x + lx, y: ld.y + ly };
    const a = rot * (Math.PI / 180), cs = Math.cos(a), sn = Math.sin(a);
    return { x: ld.x + lx * cs - ly * sn, y: ld.y + lx * sn + ly * cs };
  },

  _findSideRiderPlatform(p) {
    const sc = this.scene();
    if (p.ladderId) {
      const ld = sc.byId.get(p.ladderId);
      return (ld && ld.type === 'ladder') ? ld : null;
    }
    const isSide = typeof Level !== 'undefined' && Level.isSideView?.();
    if (!isSide || !(p.grounded || p._prevGrounded)) return null;
    const hw = this._sideHalfW(p.r);
    const hits = this._queryBounds(sc, p.x - hw - 4, p.y + p.r - 4, p.x + hw + 4, p.y + p.r + 6, this._auxScratch, false);
    if (!hits.length) return null;
    const dyn = this._scriptDynamicIds;
    let fallback = null;
    for (let i = 0; i < hits.length; i++) {
      const o = hits[i].o;
      if (o.id === p.sofaId) continue;
      const t = o.type;
      if (t === 'fragilePlank' && (o._broken || o.visible === false)) continue;
      if (t !== 'sprite' && t !== 'image' && t !== 'sign' && t !== 'build' && t !== 'sofa' && t !== 'fragilePlank') continue;
      let supports = false;
      if (t === 'build') {
        const bcm = Level.getCollisionMode(o);
        if (bcm === 'none' || bcm === 'waterIgnore') continue;
        if (bcm === 'oneWay') {
          if ((o.rotation || 0) && o.cells && o.cells.length) {
            const top = this._getRotatedBuildSurfaceY(o, p.x);
            if (top !== null && Math.abs((p.y + p.r) - top) <= 4.0) {
              supports = true;
            }
          } else if (!(o.rotation || 0) && o.cells && o.cells.length) {
            const prep = getPrep(o);
            const rects = prep.opaqueSolidRects;
            if (rects && rects.length) {
              for (let j = 0; j < rects.length && !supports; j++) {
                const q = rects[j];
                const qx0 = Math.max(-o.w / 2, q.x);
                const qx1 = Math.min(o.w / 2, q.x + q.w);
                const qy0 = Math.max(-o.h / 2, q.y);
                if (qx1 <= qx0) continue;
                if (p.x + hw > o.x + qx0 + 0.5 && p.x - hw < o.x + qx1 - 0.5 && Math.abs((p.y + p.r) - (o.y + qy0)) <= 3.5) {
                  supports = true;
                }
              }
            } else {
              const solids = prep.sideSolids;
              for (let j = 0; j < solids.length && !supports; j++) {
                const q = solids[j];
                const qx0 = Math.max(-o.w / 2, q.x);
                const qx1 = Math.min(o.w / 2, q.x + q.s);
                const qy0 = Math.max(-o.h / 2, q.y);
                if (qx1 <= qx0) continue;
                if (p.x + hw > o.x + qx0 + 0.5 && p.x - hw < o.x + qx1 - 0.5 && Math.abs((p.y + p.r) - (o.y + qy0)) <= 3.5) {
                  supports = true;
                }
              }
            }
          } else {
            const span = this._getOneWayTopSpan(o);
            if (span && p.x + hw > span.left + 0.5 && p.x - hw < span.right - 0.5 && Math.abs((p.y + p.r) - span.top) <= 3.5) {
              supports = true;
            }
          }
        } else {
          const rot = o.rotation || 0, dxw = p.x - o.x, dyw = (p.y + 2.2) - o.y;
          let lx, ly, uX = 1, uY = 0, vX = 0, vY = 1;
          if (rot === 0) { lx = dxw; ly = dyw; }
          else {
            const a = -rot * (Math.PI / 180), cs = Math.cos(a), sn = Math.sin(a);
            lx = dxw * cs - dyw * sn; ly = dxw * sn + dyw * cs;
            uX = cs; uY = sn; vX = -sn; vY = cs;
          }
          const prep = getPrep(o);
          const rects = prep.opaqueSolidRects;
          if (rects && rects.length) {
            for (let j = 0; j < rects.length && !supports; j++) {
              const q = rects[j];
              if (rot === 0) {
                if (lx + hw > q.x && lx - hw < q.x + q.w && ly + p.r > q.y && ly - p.r < q.y + q.h) supports = true;
              } else if (this._testOBBVsBox(lx, ly, uX, uY, vX, vY, hw, p.r, q.x, q.y, q.x + q.w, q.y + q.h, null)) {
                supports = true;
              }
            }
          } else {
            const solids = prep.sideSolids;
            for (let j = 0; j < solids.length && !supports; j++) {
              const q = solids[j];
              if (rot === 0) {
                if (lx + hw > q.x && lx - hw < q.x + q.s && ly + p.r > q.y && ly - p.r < q.y + q.s) supports = true;
              } else if (this._testOBBVsBox(lx, ly, uX, uY, vX, vY, hw, p.r, q.x, q.y, q.x + q.s, q.y + q.s, null)) {
                supports = true;
              }
            }
          }
        }
      } else {
        const cm = Level.getCollisionMode(o);
        if (cm === 'oneWay') {
          const span = this._getOneWayTopSpan(o);
          if (span && p.x + hw > span.left + 0.5 && p.x - hw < span.right - 0.5 && Math.abs((p.y + p.r) - span.top) <= 3.0) {
            supports = true;
          }
        } else if (cm !== 'none' && cm !== 'waterIgnore' && this._testSolidObjectBox(o, p.x, p.y + 2.2, hw, p.r, null)) {
          supports = true;
        }
      }
      if (!supports) continue;
      if (dyn && dyn.has(o.id)) return o;
      if (!fallback) fallback = o;
    }
    return fallback;
  },

  _testOBBVsBox(lx, ly, uX, uY, vX, vY, hw, hh, x0, y0, x1, y1, outPush) {
    const bx = (x0 + x1) * 0.5, by = (y0 + y1) * 0.5;
    const bhw = (x1 - x0) * 0.5, bhh = (y1 - y0) * 0.5;
    if (!(bhw > 0 && bhh > 0)) return false;
    const dx = lx - bx, dy = ly - by;

    let minPen = Infinity, bestAx = 0, bestAy = 0;
    const testAxis = (ax, ay) => {
      const dist = dx * ax + dy * ay;
      const rA = Math.abs(uX * ax + uY * ay) * hw + Math.abs(vX * ax + vY * ay) * hh;
      const rB = Math.abs(ax) * bhw + Math.abs(ay) * bhh;
      const pen = (rA + rB) - Math.abs(dist);
      if (pen <= 1e-6) return false;
      if (outPush && pen < minPen) {
        minPen = pen;
        const s = dist >= 0 ? 1 : -1;
        bestAx = ax * s; bestAy = ay * s;
      }
      return true;
    };

    if (!testAxis(1, 0) || !testAxis(0, 1) || !testAxis(uX, uY) || !testAxis(vX, vY)) return false;
    if (outPush) { outPush.x = bestAx * minPen; outPush.y = bestAy * minPen; }
    return true;
  },

  _testOBBVsPoly(lx, ly, uX, uY, vX, vY, hw, hh, pts, outPush) {
    const n = pts.length;
    if (n < 3) return false;
    let minPen = Infinity, bestAx = 0, bestAy = 0;

    const testAxis = (ax, ay) => {
      const len = Math.hypot(ax, ay);
      if (len < 1e-8) return true;
      ax /= len; ay /= len;
      const c = lx * ax + ly * ay;
      const rad = Math.abs(uX * ax + uY * ay) * hw + Math.abs(vX * ax + vY * ay) * hh;
      const a0 = c - rad, a1 = c + rad;
      let b0 = Infinity, b1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const p = pts[i].x * ax + pts[i].y * ay;
        if (p < b0) b0 = p;
        if (p > b1) b1 = p;
      }
      const pen = Math.min(a1, b1) - Math.max(a0, b0);
      if (pen <= 1e-6) return false;
      if (outPush && pen < minPen) {
        minPen = pen;
        const bMid = (b0 + b1) * 0.5;
        const s = c >= bMid ? 1 : -1;
        bestAx = ax * s; bestAy = ay * s;
      }
      return true;
    };

    if (!testAxis(uX, uY) || !testAxis(vX, vY)) return false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ex = pts[i].x - pts[j].x, ey = pts[i].y - pts[j].y;
      if (!testAxis(-ey, ex)) return false;
    }
    if (outPush) { outPush.x = bestAx * minPen; outPush.y = bestAy * minPen; }
    return true;
  },

  _testOBBVsEllipse(lx, ly, uX, uY, vX, vY, hw, hh, prim, outPush) {
    const rx = Math.max(0.25, prim.rx), ry = Math.max(0.25, prim.ry);
    const dxC = lx - prim.cx, dyC = ly - prim.cy;
    let cs = 1, sn = 0;
    if (prim.rot !== 0) {
      cs = Math.cos(prim.rot); sn = Math.sin(prim.rot);
    }
    const toUnit = (wx, wy) => {
      const dx = wx - prim.cx, dy = wy - prim.cy;
      if (prim.rot === 0) return { x: dx / rx, y: dy / ry };
      return { x: (dx * cs + dy * sn) / rx, y: (-dx * sn + dy * cs) / ry };
    };

    const ux = uX * hw, uy = uY * hw, vx = vX * hh, vy = vY * hh;
    const q = [
      toUnit(lx - ux - vx, ly - uy - vy),
      toUnit(lx + ux - vx, ly + uy - vy),
      toUnit(lx + ux + vx, ly + uy + vy),
      toUnit(lx - ux + vx, ly - uy + vy)
    ];

    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < 4; i++) {
      if (q[i].x < minX) minX = q[i].x; if (q[i].x > maxX) maxX = q[i].x;
      if (q[i].y < minY) minY = q[i].y; if (q[i].y > maxY) maxY = q[i].y;
    }
    if (maxX <= -1 || minX >= 1 || maxY <= -1 || minY >= 1) return false;

    let inside = false;
    let bestDistSq = Infinity, bestQx = 0, bestQy = 0;
    for (let i = 0, j = 3; i < 4; j = i++) {
      const ax = q[j].x, ay = q[j].y, bx = q[i].x, by = q[i].y;
      if (((by > 0) !== (ay > 0)) && (0 < (ax - bx) * (-by) / (ay - by + 1e-12) + bx)) inside = !inside;
      const ex = bx - ax, ey = by - ay, lenSq = ex * ex + ey * ey;
      let t = lenSq > 1e-8 ? (-ax * ex - ay * ey) / lenSq : 0;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      const px = ax + t * ex, py = ay + t * ey;
      const dSq = px * px + py * py;
      if (dSq < bestDistSq) { bestDistSq = dSq; bestQx = px; bestQy = py; }
    }
    if (!inside && bestDistSq >= 1 - 1e-6) return false;

    if (outPush) {
      let uxP = 0, uyP = 0;
      if (inside) {
        const cenX = (dxC * cs + dyC * sn) / rx, cenY = (-dxC * sn + dyC * cs) / ry;
        const cl = Math.hypot(cenX, cenY);
        if (cl > 1e-5) {
          const dist = Math.sqrt(bestDistSq);
          const mag = 1 + dist;
          uxP = (cenX / cl) * mag; uyP = (cenY / cl) * mag;
        } else {
          uxP = 0; uyP = -1;
        }
      } else {
        const dist = Math.sqrt(bestDistSq);
        if (dist > 1e-5) {
          const mag = 1 - dist;
          uxP = (bestQx / dist) * mag; uyP = (bestQy / dist) * mag;
        } else {
          uxP = 0; uyP = -1;
        }
      }
      const exP = uxP * rx, eyP = uyP * ry;
      outPush.x = prim.rot === 0 ? exP : (exP * cs - eyP * sn);
      outPush.y = prim.rot === 0 ? eyP : (exP * sn + eyP * cs);
    }
    return true;
  },

  _testSolidObjectBox(o, px, py, hw, hh, outWorldPush = null) {
    const rot = o.rotation || 0, ohw = Math.abs(o.w) * 0.5, ohh = Math.abs(o.h) * 0.5;
    if (!(ohw > 0 && ohh > 0)) return false;
    const dxw = px - o.x, dyw = py - o.y;
    let lx, ly, cos = 1, sin = 0, uX = 1, uY = 0, vX = 0, vY = 1;
    if (rot === 0) {
      lx = dxw; ly = dyw;
    } else {
      const rad = rot * (Math.PI / 180);
      cos = Math.cos(rad); sin = Math.sin(rad);
      lx = dxw * cos + dyw * sin; ly = -dxw * sin + dyw * cos;
      uX = cos; uY = -sin; vX = sin; vY = cos;
    }
    const boundX = Math.abs(uX) * hw + Math.abs(vX) * hh;
    const boundY = Math.abs(uY) * hw + Math.abs(vY) * hh;
    if (Math.abs(lx) > ohw + boundX || Math.abs(ly) > ohh + boundY) return false;

    const mode = Level.getCollisionMode(o);
    if (mode !== 'complex') {
      if (rot === 0) {
        const ox = Math.min(lx + hw, ohw) - Math.max(lx - hw, -ohw);
        const oy = Math.min(ly + hh, ohh) - Math.max(ly - hh, -ohh);
        if (ox <= 1e-6 || oy <= 1e-6) return false;
        if (outWorldPush) {
          if (ox < oy) { outWorldPush.x = lx < 0 ? -ox : ox; outWorldPush.y = 0; }
          else { outWorldPush.x = 0; outWorldPush.y = ly < 0 ? -oy : oy; }
        }
        return true;
      }
      const pLocal = outWorldPush ? { x: 0, y: 0 } : null;
      if (!this._testOBBVsBox(lx, ly, uX, uY, vX, vY, hw, hh, -ohw, -ohh, ohw, ohh, pLocal)) return false;
      if (outWorldPush) {
        outWorldPush.x = pLocal.x * cos - pLocal.y * sin;
        outWorldPush.y = pLocal.x * sin + pLocal.y * cos;
      }
      return true;
    }

    const prims = this._getComplexPrimitives(o);
    if (!prims || !prims.length) return false;
    const tmp = outWorldPush ? { x: 0, y: 0 } : null;
    let hit = false, bestMagSq = -1, bestLX = 0, bestLY = 0;
    for (let i = 0; i < prims.length; i++) {
      const pr = prims[i];
      let pHit = false;
      if (pr.kind === 'box') {
        if (rot === 0) {
          const ox = Math.min(lx + hw, pr.x1) - Math.max(lx - hw, pr.x0);
          const oy = Math.min(ly + hh, pr.y1) - Math.max(ly - hh, pr.y0);
          if (ox > 1e-6 && oy > 1e-6) {
            pHit = true;
            if (tmp) {
              const cx = (pr.x0 + pr.x1) * 0.5, cy = (pr.y0 + pr.y1) * 0.5;
              if (ox < oy) { tmp.x = lx < cx ? -ox : ox; tmp.y = 0; }
              else { tmp.x = 0; tmp.y = ly < cy ? -oy : oy; }
            }
          }
        } else {
          pHit = this._testOBBVsBox(lx, ly, uX, uY, vX, vY, hw, hh, pr.x0, pr.y0, pr.x1, pr.y1, tmp);
        }
      } else if (pr.kind === 'poly') {
        pHit = this._testOBBVsPoly(lx, ly, uX, uY, vX, vY, hw, hh, pr.pts, tmp);
      } else if (pr.kind === 'ellipse') {
        pHit = this._testOBBVsEllipse(lx, ly, uX, uY, vX, vY, hw, hh, pr, tmp);
      }
      if (pHit) {
        if (!outWorldPush) return true;
        hit = true;
        const magSq = tmp.x * tmp.x + tmp.y * tmp.y;
        if (magSq > bestMagSq) {
          bestMagSq = magSq; bestLX = tmp.x; bestLY = tmp.y;
        }
      }
    }
    if (hit && outWorldPush) {
      outWorldPush.x = rot === 0 ? bestLX : (bestLX * cos - bestLY * sin);
      outWorldPush.y = rot === 0 ? bestLY : (bestLX * sin + bestLY * cos);
    }
    return hit;
  },

  _collidesSideBox(px, py, hw, hh, wallsOnly = false) {
    const sc = this.scene();
    const hits = this._queryBounds(sc, px - hw - 2, py - hh - 2, px + hw + 2, py + hh + 2, this._colScratch, false);
    if (!hits.length) return false;
    const DEG2RAD = Math.PI / 180;
    const hasWaterIgnores = !!(sc.waterIgnores && sc.waterIgnores.length);
    let centerOnBridge = -1;

    for (let i = 0; i < hits.length; i++) {
      const o = hits[i].o;
      if (o.type === 'build') {
        const bcm = Level.getCollisionMode(o);
        if (bcm === 'none' || bcm === 'waterIgnore' || bcm === 'oneWay') continue;
        const rot = o.rotation || 0;
        const dxw = px - o.x, dyw = py - o.y;
        let lx, ly, cs = 1, sn = 0, uX = 1, uY = 0, vX = 0, vY = 1;
        if (rot === 0) {
          lx = dxw; ly = dyw;
        } else {
          const a = -rot * DEG2RAD;
          cs = Math.cos(a); sn = Math.sin(a);
          lx = dxw * cs - dyw * sn; ly = dxw * sn + dyw * cs;
          uX = cs; uY = sn; vX = -sn; vY = cs;
        }
        const boundX = Math.abs(uX) * hw + Math.abs(vX) * hh;
        const boundY = Math.abs(uY) * hw + Math.abs(vY) * hh;
        if (Math.abs(lx) > o.w * 0.5 + boundX || Math.abs(ly) > o.h * 0.5 + boundY) continue;
        const prep = getPrep(o), waters = prep.waters;
        const rects = prep.opaqueSolidRects;
        if (rects && rects.length) {
          for (let j = 0; j < rects.length; j++) {
            const q = rects[j];
            if (rot === 0) {
              if (lx + hw > q.x + 1e-6 && lx - hw < q.x + q.w - 1e-6 && ly + hh > q.y + 1e-6 && ly - hh < q.y + q.h - 1e-6) return true;
            } else if (this._testOBBVsBox(lx, ly, uX, uY, vX, vY, hw, hh, q.x, q.y, q.x + q.w, q.y + q.h, null)) {
              return true;
            }
          }
        } else {
          const solids = prep.sideSolids;
          for (let j = 0; j < solids.length; j++) {
            const q = solids[j];
            if (rot === 0) {
              if (lx + hw > q.x + 1e-6 && lx - hw < q.x + q.s - 1e-6 && ly + hh > q.y + 1e-6 && ly - hh < q.y + q.s - 1e-6) return true;
            } else if (this._testOBBVsBox(lx, ly, uX, uY, vX, vY, hw, hh, q.x, q.y, q.x + q.s, q.y + q.s, null)) {
              return true;
            }
          }
        }
        if (waters) {
          for (let j = 0; j < waters.length; j++) {
            const q = waters[j];
            const hitWater = rot === 0
              ? (lx + hw > q.x + 1e-6 && lx - hw < q.x + q.s - 1e-6 && ly + hh > q.y + 1e-6 && ly - hh < q.y + q.s - 1e-6)
              : this._testOBBVsBox(lx, ly, uX, uY, vX, vY, hw, hh, q.x, q.y, q.x + q.s, q.y + q.s, null);
            if (hitWater) {
              if (!hasWaterIgnores) return true;
              if (centerOnBridge === -1) centerOnBridge = this._isPointInWaterIgnore(px, py, 5.5) ? 1 : 0;
              if (centerOnBridge === 1) continue;
              const cx = lx < q.x ? q.x : (lx > q.x + q.s ? q.x + q.s : lx);
              const cy = ly < q.y ? q.y : (ly > q.y + q.s ? q.y + q.s : ly);
              const wx = rot === 0 ? (o.x + cx) : (o.x + cx * cs + cy * sn);
              const wy = rot === 0 ? (o.y + cy) : (o.y - cx * sn + cy * cs);
              if (!this._isPointInWaterIgnore(wx, wy, 2.5)) return true;
            }
          }
        }
      } else if ((!wallsOnly && (o.type === 'sprite' || o.type === 'image' || o.type === 'sofa' || o.type === 'fragilePlank')) || o.type === 'sign') {
        if (this.mode === 'play' && this.play && o.id === this.play.sofaId) continue;
        if (o.type === 'fragilePlank' && (o._broken || o.visible === false)) continue;
        const cm = Level.getCollisionMode(o);
        if (cm !== 'none' && cm !== 'waterIgnore' && cm !== 'oneWay' && this._testSolidObjectBox(o, px, py, hw, hh, null)) return true;
      }
    }
    return false;
  },

  collidesWalls(px, py, r) {
    if (typeof Level !== 'undefined' && Level.isSideView?.()) {
      return this._collidesSideBox(px, py, this._sideHalfW(r), r, true);
    }
    const sc = this.scene();
    const hits = this._queryBounds(sc, px - r - 2, py - r - 2, px + r + 2, py + r + 2, this._colScratch, false);
    if (!hits.length) return false;
    const rSq = r * r, DEG2RAD = Math.PI / 180;
    const hasWaterIgnores = !!(sc.waterIgnores && sc.waterIgnores.length);
    let centerOnBridge = -1; // lazy-evaluated only if a water cell is overlapped

    for (let i = 0; i < hits.length; i++) {
      const o = hits[i].o;
      if (o.type === 'build') {
        const bcm = Level.getCollisionMode(o);
        if (bcm === 'none' || bcm === 'waterIgnore' || bcm === 'oneWay') continue;
        const rot = o.rotation || 0;
        const dxw = px - o.x, dyw = py - o.y;
        let lx, ly, cs = 1, sn = 0;
        if (rot === 0) {
          lx = dxw; ly = dyw;
        } else {
          const a = -rot * DEG2RAD;
          cs = Math.cos(a); sn = Math.sin(a);
          lx = dxw * cs - dyw * sn; ly = dxw * sn + dyw * cs;
        }
        if (Math.abs(lx) > o.w * 0.5 + r || Math.abs(ly) > o.h * 0.5 + r) continue;
        const prep = getPrep(o), solids = prep.walls, waters = prep.waters;
        for (let j = 0; j < solids.length; j++) {
          const q = solids[j];
          const qx0 = Math.max(-o.w / 2, q.x), qx1 = Math.min(o.w / 2, q.x + q.s);
          const qy0 = Math.max(-o.h / 2, q.y), qy1 = Math.min(o.h / 2, q.y + q.s);
          if (qx1 <= qx0 || qy1 <= qy0) continue;
          const cx = lx < qx0 ? qx0 : (lx > qx1 ? qx1 : lx);
          const cy = ly < qy0 ? qy0 : (ly > qy1 ? qy1 : ly);
          const dx = lx - cx, dy = ly - cy;
          if (dx * dx + dy * dy < rSq) return true;
        }
        if (waters) {
          for (let j = 0; j < waters.length; j++) {
            const q = waters[j];
            const qx0 = Math.max(-o.w / 2, q.x), qx1 = Math.min(o.w / 2, q.x + q.s);
            const qy0 = Math.max(-o.h / 2, q.y), qy1 = Math.min(o.h / 2, q.y + q.s);
            if (qx1 <= qx0 || qy1 <= qy0) continue;
            const cx = lx < qx0 ? qx0 : (lx > qx1 ? qx1 : lx);
            const cy = ly < qy0 ? qy0 : (ly > qy1 ? qy1 : ly);
            const dx = lx - cx, dy = ly - cy;
            if (dx * dx + dy * dy < rSq) {
              if (!hasWaterIgnores) return true;
              if (centerOnBridge === -1) centerOnBridge = this._isPointInWaterIgnore(px, py, 5.5) ? 1 : 0;
              if (centerOnBridge === 1) continue;
              const wx = rot === 0 ? (o.x + cx) : (o.x + cx * cs + cy * sn);
              const wy = rot === 0 ? (o.y + cy) : (o.y - cx * sn + cy * cs);
              if (!this._isPointInWaterIgnore(wx, wy, 2.5)) return true;
            }
          }
        }
      } else if (o.type === 'sign') {
        const cm = Level.getCollisionMode(o);
        if (cm !== 'none' && cm !== 'waterIgnore' && cm !== 'oneWay' && this._testSolidObject(o, px, py, r, null)) return true;
      }
    }
    return false;
  },

  collides(px, py, r) {
    if (typeof Level !== 'undefined' && Level.isSideView?.()) {
      return this._collidesSideBox(px, py, this._sideHalfW(r), r, false);
    }
    const sc = this.scene();
    const hits = this._queryBounds(sc, px - r - 2, py - r - 2, px + r + 2, py + r + 2, this._colScratch, false);
    if (!hits.length) return false;
    const rSq = r * r, DEG2RAD = Math.PI / 180;
    const hasWaterIgnores = !!(sc.waterIgnores && sc.waterIgnores.length);
    let centerOnBridge = -1;

    for (let i = 0; i < hits.length; i++) {
      const o = hits[i].o;
      if (o.type === 'build') {
        const bcm = Level.getCollisionMode(o);
        if (bcm === 'none' || bcm === 'waterIgnore' || bcm === 'oneWay') continue;
        const rot = o.rotation || 0;
        const dxw = px - o.x, dyw = py - o.y;
        let lx, ly, cs = 1, sn = 0;
        if (rot === 0) {
          lx = dxw; ly = dyw;
        } else {
          const a = -rot * DEG2RAD;
          cs = Math.cos(a); sn = Math.sin(a);
          lx = dxw * cs - dyw * sn; ly = dxw * sn + dyw * cs;
        }
        if (Math.abs(lx) > o.w * 0.5 + r || Math.abs(ly) > o.h * 0.5 + r) continue;
        const prep = getPrep(o), solids = prep.walls, waters = prep.waters;
        for (let j = 0; j < solids.length; j++) {
          const q = solids[j];
          const qx0 = Math.max(-o.w / 2, q.x), qx1 = Math.min(o.w / 2, q.x + q.s);
          const qy0 = Math.max(-o.h / 2, q.y), qy1 = Math.min(o.h / 2, q.y + q.s);
          if (qx1 <= qx0 || qy1 <= qy0) continue;
          const cx = lx < qx0 ? qx0 : (lx > qx1 ? qx1 : lx);
          const cy = ly < qy0 ? qy0 : (ly > qy1 ? qy1 : ly);
          const dx = lx - cx, dy = ly - cy;
          if (dx * dx + dy * dy < rSq) return true;
        }
        if (waters) {
          for (let j = 0; j < waters.length; j++) {
            const q = waters[j];
            const cx = lx < q.x ? q.x : (lx > q.x + q.s ? q.x + q.s : lx);
            const cy = ly < q.y ? q.y : (ly > q.y + q.s ? q.y + q.s : ly);
            const dx = lx - cx, dy = ly - cy;
            if (dx * dx + dy * dy < rSq) {
              if (!hasWaterIgnores) return true;
              if (centerOnBridge === -1) centerOnBridge = this._isPointInWaterIgnore(px, py, 5.5) ? 1 : 0;
              if (centerOnBridge === 1) continue;
              const wx = rot === 0 ? (o.x + cx) : (o.x + cx * cs + cy * sn);
              const wy = rot === 0 ? (o.y + cy) : (o.y - cx * sn + cy * cs);
              if (!this._isPointInWaterIgnore(wx, wy, 2.5)) return true;
            }
          }
        }
      } else if (o.type === 'sprite' || o.type === 'image' || o.type === 'sign' || o.type === 'sofa' || o.type === 'fragilePlank') {
        if (this.mode === 'play' && this.play && o.id === this.play.sofaId) continue;
        if (o.type === 'fragilePlank' && (o._broken || o.visible === false)) continue;
        const cm = Level.getCollisionMode(o);
        if (cm !== 'none' && cm !== 'waterIgnore' && cm !== 'oneWay' && this._testSolidObject(o, px, py, r, null)) return true;
      }
    }
    return false;
  },

  resolveObstaclePenetration() {
    const p = this.play, r = p.r;
    if (p.sofaId) return;
    const sc = this.scene();
    if (!sc.solids.length && !sc.solidSigns.length) return;
    const isSide = typeof Level !== 'undefined' && Level.isSideView?.();
    const hw = isSide ? this._sideHalfW(r) : r;
    const nearby = this._queryBounds(sc, p.x - hw - 8, p.y - r - 8, p.x + hw + 8, p.y + r + 8, this._resScratch, false);
    const push = { x: 0, y: 0 };

    for (let i = 0; i < nearby.length; i++) {
      const o = nearby[i].o;
      if (o.id === p.sofaId) continue;
      if (o.type === 'fragilePlank' && (o._broken || o.visible === false)) continue;
      if (o.type !== 'sprite' && o.type !== 'image' && o.type !== 'sign' && o.type !== 'sofa' && o.type !== 'fragilePlank') continue;
      const cm = Level.getCollisionMode(o);
      if (cm === 'none' || cm === 'waterIgnore' || cm === 'oneWay') continue;
      const passes = cm === 'complex' ? 3 : 1;
      for (let step = 0; step < passes; step++) {
        const hit = isSide
          ? this._testSolidObjectBox(o, p.x, p.y, hw, r, push)
          : this._testSolidObject(o, p.x, p.y, r, push);
        if (!hit || (push.x === 0 && push.y === 0)) break;
        const candX = p.x + push.x, candY = p.y + push.y;
        if (!this.collidesWalls(candX, candY, r)) {
          p.x = candX; p.y = candY;
        } else {
          if (!this.collidesWalls(candX, p.y, r)) p.x = candX;
          else if (!this.collidesWalls(p.x, candY, r)) p.y = candY;
          break;
        }
      }
    }
  },


  equippedItem() {
    const it = ScriptEngine.inventory[ScriptEngine.activeSlotIdx];
    const def = it?.itemId ? Level.data.items?.[it.itemId] : null;
    return def ? { it, def } : null;
  },

  toggleFlashlight() {
    const e = this.equippedItem();
    if (!e || e.def.kind !== 'flashlight') return;
    const snd = e.def.sounds;   // звуки включения/выключения (только клавиша F)
    const inf = typeof EngineSettings !== 'undefined' && EngineSettings.get().infiniteFlashlight;
    if (e.it.on) { e.it.on = false; if (snd) SFX.play(snd.off, snd.volume ?? 1); return; }
    if (!inf && e.def.battery.enabled && e.it.charge <= 0) { ScriptEngine.showThought('Батарейка разряжена.', 2.5); return; }
    e.it.on = true;
    if (snd) SFX.play(snd.on, snd.volume ?? 1);
  },

  updateFlashlight(dt) {
    const inv = ScriptEngine.inventory;
    for (let i = 0; i < inv.length; i++) {
      if (inv[i].on && i !== ScriptEngine.activeSlotIdx) inv[i].on = false;
    }
    const e = this.equippedItem(), b = this.battery;
    const show = !!(e && e.def.kind === 'flashlight' && e.def.battery.enabled);
    const inf = typeof EngineSettings !== 'undefined' && EngineSettings.get().infiniteFlashlight;
    if (show && inf) {
      e.it.charge = 1.0;
    } else if (show && e.it.on) {
      e.it.charge = Math.max(0, e.it.charge - dt / Math.max(1, e.def.battery.duration));
      if (e.it.charge <= 0) { e.it.on = false; ScriptEngine.showThought('Батарейка села...', 2.5); }
    }
    if (show) { b.shown += ((inf ? 1.0 : e.it.charge) - b.shown) * Math.min(1, dt * 8); b.on = e.it.on; }
    b.alpha += ((show ? 1 : 0) - b.alpha) * Math.min(1, dt * 8);
  },

  // Форма луча: многоугольник пересчитывается только когда луч заметно сдвинулся/повернулся
  _flashlightBeamFor(p, it, def, bmCache) {
    if (!p || !it || !def || def.kind !== 'flashlight' || !it.on) return null;
    const isSide = typeof Level !== 'undefined' && Level.isSideView?.();
    const o = ItemRender.coneOrigin(def, p.x, p.y, p.angle, isSide, p.facing || 1);
    const inf = typeof EngineSettings !== 'undefined' && EngineSettings.get().infiniteFlashlight;
    let a = def.cone.intensity;
    if (!inf && def.battery.enabled && it.charge < 0.15) {
      const t = performance.now(); a *= 0.7 + 0.3 * Math.sin(t / 60) * Math.sin(t / 170);
    }
    const L = def.cone.length, half = rad(def.cone.spread) / 2;
    const bm = bmCache || {};
    if (!bm.poly || bm.ver !== FX._staticSegsVer || bm.L !== L || bm.half !== half ||
        Math.abs(bm.x - o.x) > 0.3 || Math.abs(bm.y - o.y) > 0.3 || Math.abs(bm.dir - o.dir) > 0.002) {
      bm.poly = FX.beamPolygon(o, L, half, p.x, p.y);
      Object.assign(bm, { ver: FX._staticSegsVer, L, half, x: o.x, y: o.y, dir: o.dir });
    }
    return { def, o, a, poly: bm.poly, cache: bm };
  },

  flashlightBeam() {
    const e = this.equippedItem();
    if (!e || e.def.kind !== 'flashlight' || !e.it.on) return null;
    const res = this._flashlightBeamFor(this.play, e.it, e.def, this._beam || (this._beam = {}));
    return res ? { def: res.def, o: res.o, a: res.a, poly: res.poly } : null;
  },

  allFlashlightBeams() {
    if (typeof Coop === 'undefined' || !Coop.active) {
      const b = this.flashlightBeam();
      return b ? [b] : [];
    }
    const out = [];
    const liveId = Coop.getContextPlayerId();
    const viewerId = this._splitViewingPlayerId || liveId;
    const viewerLvlId = Coop.players.get(viewerId)?.levelId || Level.data?.currentLevelId;
    Coop.players.forEach((rec, id) => {
      if (!rec.connected) return;
      if (viewerLvlId && rec.levelId && rec.levelId !== viewerLvlId) return;
      const isAct = (id === liveId);
      const p = isAct ? this.play : rec.play;
      const inv = isAct ? ScriptEngine.inventory : rec.inventory;
      const slot = isAct ? ScriptEngine.activeSlotIdx : rec.activeSlotIdx;
      const it = (inv && slot >= 0) ? inv[slot] : null;
      const def = it?.itemId ? Level.data?.items?.[it.itemId] : null;
      if (it && def && def.kind === 'flashlight' && it.on) {
        const cache = isAct ? (this._beam || (this._beam = {})) : (rec.beam || (rec.beam = {}));
        const res = this._flashlightBeamFor(p, it, def, cache);
        if (res) out.push({ def: res.def, o: res.o, a: res.a, poly: res.poly });
      }
    });
    return out;
  },

  drawFlashlight(c, zoom, cx, cy) {
    const beams = this.allFlashlightBeams();
    if (!beams.length) return;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    c.translate(this.cv.width / 2, this.cv.height / 2); c.scale(zoom, zoom); c.translate(-cx, -cy);
    for (let i = 0; i < beams.length; i++) {
      const b = beams[i];
      ItemRender.drawBeam(c, b.def, b.o, b.a, b.poly, false);
    }
    c.restore();
  },


  updateThoughts(dt) {
    const p = this.play, ts = this.thoughtState;
    const isCoop = typeof Coop !== 'undefined' && Coop.active;
    const curPid = isCoop ? Coop.getContextPlayerId() : 'host';
    const modalBlocking = isCoop
      ? ((typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.isBlockingFor(curPid))
        || (typeof RetroMinigameUI !== 'undefined' && !!(RetroMinigameUI._coopSessions?.has(curPid)
          || RetroMinigameUI._confirmByPlayer?.has(curPid)
          || (RetroMinigameUI.active && RetroMinigameUI._ownerPlayerId === curPid)))
        || (typeof GameUI !== 'undefined' && !!(GameUI._windowsByPlayer && GameUI._windowsByPlayer[curPid]))
        || !!(Coop.isConfirmBlockingFor?.(curPid) || Coop.isSpectating?.(curPid)))
      : ((typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.isBlocking())
        || (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.isBlocking())
        || (typeof GameUI !== 'undefined' && GameUI.blocking()));
    const forced = !modalBlocking && ts.forceUntil > performance.now();
    let active = null;
    if (!modalBlocking && !forced) {
      const sc = this.scene();
      const sprites = sc.sprites;
      if (sprites && sprites.length) {
        const hits = this._queryBounds(sc, p.x - p.r - 4, p.y - p.r - 4, p.x + p.r + 4, p.y + p.r + 4, this._auxScratch, false);
        const DEG2RAD = Math.PI / 180;
        for (let i = 0; i < hits.length; i++) {
          const o = hits[i].o;
          if (!o.thought || !o.thoughtText) continue;
          const rot = o.rotation || 0, dx = p.x - o.x, dy = p.y - o.y;
          let lx, ly;
          if (rot === 0) { lx = dx; ly = dy; }
          else { const a = -rot * DEG2RAD, cs = Math.cos(a), sn = Math.sin(a); lx = dx * cs - dy * sn; ly = dx * sn + dy * cs; }
          if (Math.abs(lx) <= o.w * 0.5 + p.r + 1 && Math.abs(ly) <= o.h * 0.5 + p.r + 1) { active = o; break; }
        }
      }
    }
    if (forced) { ts.text = ts.forceText; ts.alpha = Math.min(1, ts.alpha + dt / 0.5); }
    else if (active) { ts.text = active.thoughtText; ts.alpha = Math.min(1, ts.alpha + dt / 0.5); }
    else ts.alpha = Math.max(0, ts.alpha - dt / (modalBlocking ? 0.2 : 0.9));
  },

  // Проверка касания триггеров onTouched / onTouchBegin / onTouchEnd игроком
  checkTouchTriggers() {
    const p = this.play, sc = this.scene();
    const prevTouching = p._touchingIds || new Set();
    const nowTouching = new Set();
    const hits = this._queryBounds(sc, p.x - p.r - 4, p.y - p.r - 4, p.x + p.r + 4, p.y + p.r + 4, this._auxScratch, false);
    const DEG2RAD = Math.PI / 180;
    for (let i = 0; i < hits.length; i++) {
      const o = hits[i].o;
      const hasAny = typeof o._onTouched === 'function' || typeof o._onTouchBegin === 'function' || typeof o._onTouchEnd === 'function';
      if (!hasAny) continue;
      const rot = o.rotation || 0, dx = p.x - o.x, dy = p.y - o.y;
      let lx, ly;
      if (rot === 0) { lx = dx; ly = dy; }
      else { const a = -rot * DEG2RAD, cs = Math.cos(a), sn = Math.sin(a); lx = dx * cs - dy * sn; ly = dx * sn + dy * cs; }
      if (Math.abs(lx) <= Math.abs(o.w || 0) * 0.5 + p.r + 1.5 && Math.abs(ly) <= Math.abs(o.h || 0) * 0.5 + p.r + 1.5) {
        let touched = true;
        if (o.type === 'build' && o.cells && o.cells.length && Level.getCollisionMode(o) !== 'none') {
          const padR = p.r + 1.5;
          const prep = getPrep(o);
          const rects = prep.opaqueSolidRects;
          touched = false;
          if (rects && rects.length) {
            for (let j = 0; j < rects.length && !touched; j++) {
              const q = rects[j];
              if (lx + padR >= q.x && lx - padR <= q.x + q.w && ly + padR >= q.y && ly - padR <= q.y + q.h) touched = true;
            }
          } else {
            const solids = prep.sideSolids;
            for (let j = 0; j < solids.length && !touched; j++) {
              const q = solids[j];
              if (lx + padR >= q.x && lx - padR <= q.x + q.s && ly + padR >= q.y && ly - padR <= q.y + q.s) touched = true;
            }
          }
        }
        if (touched) {
          nowTouching.add(o.id);
          if (!prevTouching.has(o.id) && typeof o._onTouchBegin === 'function') {
            o._onTouchBegin(p);
          }
          if (typeof o._onTouched === 'function') {
            o._onTouched(p);
          }
        }
      }
    }
    if (prevTouching.size > 0) {
      for (const prevId of prevTouching) {
        if (!nowTouching.has(prevId)) {
          const oldObj = sc.byId.get(prevId);
          if (oldObj && typeof oldObj._onTouchEnd === 'function') {
            oldObj._onTouchEnd(p);
          }
        }
      }
    }
    p._touchingIds = nowTouching;
  },

  update(dt) {
    this._inUpdate = true;
    try {
      return this._updateInner(dt);
    } finally {
      this._inUpdate = false;
      if (typeof Coop !== 'undefined' && Coop.flushAsyncResolutions) {
        Coop.flushAsyncResolutions();
      }
    }
  },

  _updateInner(dt) {
    const _riderSnaps = [];
    if (this.mode === 'play' && !this.transition.active) {
      const curLvlId = Level.data?.currentLevelId;
      const collectRider = (pid, pObj, allowPlatformRide = true) => {
        if (!pObj) return;
        let stuckObj = null, stuckPrev = null;
        if (pObj.stuckToId) {
          const sc0 = this.scene();
          stuckObj = sc0.byId.get(pObj.stuckToId) || null;
          if (!stuckObj) {
            pObj.stuckToId = null;
            pObj.stuckLockControls = false;
          } else {
            stuckPrev = { x: stuckObj.x, y: stuckObj.y, rot: stuckObj.rotation || 0 };
          }
        }
        const rideObj = (stuckObj || !allowPlatformRide) ? null : this._findSideRiderPlatform(pObj);
        const ridePrev = rideObj ? { x: rideObj.x, y: rideObj.y, rot: rideObj.rotation || 0 } : null;
        if (stuckObj || rideObj) {
          _riderSnaps.push({ pid, isActive: pid === null || (typeof Coop !== 'undefined' && pid === Coop.activePlayerId), rideObj, ridePrev, stuckObj, stuckPrev });
        }
      };
      if (typeof Coop !== 'undefined' && Coop.active) {
        const actId = Coop.activePlayerId;
        collectRider(actId, this.play, true);
        Coop.players.forEach((rec, id) => {
          if (!rec.connected || id === actId || !rec.play) return;
          const sameLvl = !curLvlId || !rec.levelId || rec.levelId === curLvlId;
          Coop.withContextPlayer(id, () => collectRider(id, this.play, sameLvl));
        });
      } else {
        collectRider(null, this.play, true);
      }
    }
    if (typeof ScriptEngine !== 'undefined' && ScriptEngine.updateTweens) ScriptEngine.updateTweens();
    if (this.mode === 'play' && !this.transition.active && !this.trainCrash.active && typeof ScriptEngine !== 'undefined' && ScriptEngine.updateFrame) {
      ScriptEngine.updateFrame(dt);
    }
    if (this.mode === 'play' && !this.transition.active && !this.trainCrash.active && typeof CoalEvents !== 'undefined' && CoalEvents.update) {
      CoalEvents.update(dt);
    }
    if (this.mode === 'play' && !this.transition.active && !this.trainCrash.active) {
      this._stepPhysicsAndPlanks(Math.min(dt, 0.05));
    }
    if (this.mode === 'play' && _riderSnaps.length > 0) {
      const applyRider = (snap) => {
        const p = this.play;
        const { rideObj, ridePrev, stuckObj, stuckPrev } = snap;
        if (p.stuckToId) {
          const curStuck = this.scene().byId.get(p.stuckToId) || stuckObj;
          if (!curStuck) {
            p.stuckToId = null;
            p.stuckLockControls = false;
          } else {
            if (p.stuckLockControls) {
              p.x = curStuck.x + (p.stuckOffsetX || 0);
              p.y = curStuck.y + (p.stuckOffsetY || 0);
            } else if (stuckPrev && (curStuck.x !== stuckPrev.x || curStuck.y !== stuckPrev.y)) {
              p.x += curStuck.x - stuckPrev.x;
              p.y += curStuck.y - stuckPrev.y;
            }
            p.vx = 0;
            p.vy = 0;
            p.grounded = true;
            p._prevGrounded = true;
          }
        } else if (rideObj && ridePrev && (rideObj.x !== ridePrev.x || rideObj.y !== ridePrev.y || (rideObj.rotation || 0) !== ridePrev.rot)) {
          const dRot = (rideObj.rotation || 0) - ridePrev.rot;
          let cdx = rideObj.x - ridePrev.x;
          let cdy = rideObj.y - ridePrev.y;
          if (dRot) {
            const rad = dRot * (Math.PI / 180), cs = Math.cos(rad), sn = Math.sin(rad);
            const relX = p.x - ridePrev.x, relY = p.y - ridePrev.y;
            cdx = (rideObj.x + relX * cs - relY * sn) - p.x;
            cdy = (rideObj.y + relX * sn + relY * cs) - p.y;
          }
          if (p.ladderId === rideObj.id) {
            p.x += cdx;
            p.y += cdy;
          } else {
            if (Math.abs(cdy) > 1e-5) {
              if (!this.collides(p.x, p.y + cdy, p.r)) {
                p.y += cdy;
              } else {
                let lo = 0, hi = cdy;
                for (let it = 0; it < 6; it++) {
                  const mid = (lo + hi) * 0.5;
                  if (!this.collides(p.x, p.y + mid, p.r)) lo = mid; else hi = mid;
                }
                p.y += lo;
              }
            }
            if (Math.abs(cdx) > 1e-5) {
              if (!this.collides(p.x + cdx, p.y, p.r)) {
                p.x += cdx;
              } else {
                let lo = 0, hi = cdx;
                for (let it = 0; it < 6; it++) {
                  const mid = (lo + hi) * 0.5;
                  if (!this.collides(p.x + mid, p.y, p.r)) lo = mid; else hi = mid;
                }
                p.x += lo;
              }
            }
            if (cdy > 0) {
              const rideCm = Level.getCollisionMode(rideObj);
              if (rideCm === 'oneWay') {
                const ow = this._findOneWayLanding(p.x, p.y + p.r - 3.5, p.y + p.r + 3.5, this._sideFootHalfW(p.r));
                if (ow && ow.obj.id === rideObj.id) {
                  p.y = ow.top - p.r;
                  p.grounded = true;
                  p._prevGrounded = true;
                  p.vy = 0;
                }
              } else if (!this.collides(p.x, p.y, p.r) && this.collides(p.x, p.y + 1.5, p.r)) {
                p.grounded = true;
                p._prevGrounded = true;
                p.vy = 0;
              }
            }
          }
        }
      };
      for (let ri = 0; ri < _riderSnaps.length; ri++) {
        const snap = _riderSnaps[ri];
        if (snap.isActive || typeof Coop === 'undefined' || !Coop.active) {
          applyRider(snap);
        } else {
          Coop.withContextPlayer(snap.pid, () => applyRider(snap));
        }
      }
    }
    VFX.update(dt);
    if (typeof Coop !== 'undefined' && Coop.active) Coop.update(dt);
    if (this.banner.active) {
      this.banner.timer += dt;
      if (this.banner.timer >= this.banner.duration) this.banner.active = false;
    }
    if (this.nowPlaying.active) {
      this.nowPlaying.timer += dt;
      if (this.nowPlaying.timer >= this.nowPlaying.duration) this.nowPlaying.active = false;
    }

    if (this.mode === 'play' && this.trainCrash.active) {
      this.updateTrainCrash(dt);
    }

    // Плавный кинематографичный переход между уровнями
    if (this.transition.active) {
      if (this.thoughtState.suppress) this.thoughtState.alpha = Math.max(0, this.thoughtState.alpha - dt / 0.4);
      const dur = 0.85; // Спокойное схлопывание (0.85 сек)
      const speed = this.transition.maxRadius / dur;

      if (this.transition.phase === 'closing') {
        this.transition.radius = Math.max(0, this.transition.radius - speed * dt);
        if (this.transition.radius <= 0) {
          this.transition.phase = 'hold';
          this.transition.holdTimer = 0.55; // 0.55 секунды глубокой тишины и темноты
        }
        return;
      } else if (this.transition.phase === 'hold') {
        this.transition.holdTimer -= dt;
        if (this.transition.holdTimer <= 0) {
          this._performLevelSwitch(this.transition.targetLevelName, this.transition.returnToLastPos, true);
          this.thoughtState.suppress = false; this.thoughtState.alpha = 0;
          this.transition.phase = 'opening';
        }
        return;
      } else if (this.transition.phase === 'opening') {
        this.transition.radius = Math.min(this.transition.maxRadius, this.transition.radius + speed * dt);
        if (this.transition.radius >= this.transition.maxRadius) {
          this.transition.active = false;
          this.transition.phase = 'none';
          this.transition.color = '#000000';
          if (this.trainCrash.active && this.trainCrash.phase === 'iris_open') {
            this.trainCrash.active = false;
            this.trainCrash.phase = 'idle';
            const res = this.trainCrash._resolve;
            this.trainCrash._resolve = null;
            if (typeof res === 'function') res(true);
          }
        }
      }
    }

    if (this.mode !== 'play') return;
    const p = this.play, cs = this.camCutscene;
    this._stepPlayerFrame(dt, true, cs);
    if (typeof Coop !== 'undefined' && Coop.active) {
      const origActPhys = Coop.activePlayerId;
      const actLvlId = (typeof Level !== 'undefined' && Level.data) ? Level.data.currentLevelId : null;
      const idleCs = { active: false, returning: false, barProgress: 0 };
      Coop.players.forEach((rec, id) => {
        if (!rec.connected || id === origActPhys || !rec.play) return;
        const otherCs = (!actLvlId || !rec.levelId || rec.levelId === actLvlId) ? cs : idleCs;
        Coop.withContextPlayer(id, () => this._stepPlayerFrame(dt, false, otherCs));
      });
    }

    const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const wasCamActive = !!cs.active;
    const wasCamReturning = !!cs.returning;
    let camEase = 0;
    let camFinishedReturn = false;
    if (cs.active) {
      const trig = cs.triggerId ? Level.getObject(cs.triggerId) : null;
      if (trig) { cs.targetX = trig.x; cs.targetY = trig.y; }
      cs.elapsed = Math.min(cs.duration, cs.elapsed + dt);
      const t = cs.duration > 0 ? cs.elapsed / cs.duration : 1;
      const e = easeInOut(t);
      camEase = e;
      p.camX = cs.startX + (cs.targetX - cs.startX) * e;
      p.camY = cs.startY + (cs.targetY - cs.startY) * e;
      p.zoom = cs.startZoom + (cs.targetZoom - cs.startZoom) * e;
      const barDur = Math.max(0.18, Math.min(0.45, cs.duration * 0.65));
      cs.barProgress = cs.barsEnabled
        ? Math.min(1, cs.barProgress + dt / barDur)
        : Math.max(0, cs.barProgress - dt / 0.3);
    } else if (cs.returning) {
      cs.elapsed = Math.min(cs.duration, cs.elapsed + dt);
      const t = cs.duration > 0 ? cs.elapsed / cs.duration : 1;
      const e = easeInOut(t);
      camEase = e;
      p.camX = cs.startX + (p.x - cs.startX) * e;
      p.camY = cs.startY + (p.y - cs.startY) * e;
      p.zoom = cs.startZoom + (cs.normalZoom - cs.startZoom) * e;
      const barDur = Math.max(0.18, Math.min(0.45, cs.duration * 0.7));
      cs.barProgress = Math.max(0, cs.barProgress - dt / barDur);
      if (t >= 1) {
        cs.returning = false;
        camFinishedReturn = true;
        p.camX = p.x;
        p.camY = p.y;
        p.zoom = cs.normalZoom;
      }
    } else {
      if (p.camFollow !== false && p.camMode !== 'manual') {
        const smoothK = 1 - Math.exp(-14 * dt);
        const targetX = (p.camLockX !== null && p.camLockX !== undefined ? p.camLockX : p.x) + (p.camOffsetX || 0);
        const targetY = (p.camLockY !== null && p.camLockY !== undefined ? p.camLockY : p.y) + (p.camOffsetY || 0);
        const mode = p.camMode || 'normal';
        if (mode !== 'verticalOnly') {
          p.camX += (targetX - p.camX) * smoothK;
        }
        if (mode !== 'horizontalOnly') {
          if (mode === 'upwardOnly') {
            if (targetY < p.camY) {
              p.camY += (targetY - p.camY) * smoothK;
            }
          } else {
            p.camY += (targetY - p.camY) * smoothK;
          }
        }
        if (p.camBounds) {
          const b = p.camBounds;
          if (typeof b.minX === 'number' && p.camX < b.minX) p.camX = b.minX;
          if (typeof b.maxX === 'number' && p.camX > b.maxX) p.camX = b.maxX;
          if (typeof b.minY === 'number' && p.camY < b.minY) p.camY = b.minY;
          if (typeof b.maxY === 'number' && p.camY > b.maxY) p.camY = b.maxY;
        }
      }
      const barDur = Math.max(0.12, cs.manualBarDur || 0.35);
      if (cs.manualBars) {
        cs.barProgress = Math.min(1, cs.barProgress + dt / barDur);
      } else if (cs.barProgress > 0) {
        cs.barProgress = Math.max(0, cs.barProgress - dt / barDur);
      }
    }

    // Keep unfocused Co-op players' cameras synced during CameraTrigger cutscenes and smooth follow
    if (typeof Coop !== 'undefined' && Coop.active) {
      const origActCam = Coop.activePlayerId;
      cs._playerStarts = cs._playerStarts || {};
      Coop.players.forEach((rec, id) => {
        if (!rec.connected || id === origActCam || !rec.play) return;
        const rp = rec.play;
        if (wasCamActive) {
          let ps = cs._playerStarts[id];
          if (!ps) {
            ps = cs._playerStarts[id] = { startX: rp.camX, startY: rp.camY, startZoom: rp.zoom, normalZoom: rp.zoom };
          }
          rp.camX = ps.startX + (cs.targetX - ps.startX) * camEase;
          rp.camY = ps.startY + (cs.targetY - ps.startY) * camEase;
          rp.zoom = ps.startZoom + (cs.targetZoom - ps.startZoom) * camEase;
        } else if (wasCamReturning) {
          let ps = cs._playerStarts[id];
          if (!ps) {
            ps = cs._playerStarts[id] = { startX: rp.camX, startY: rp.camY, startZoom: rp.zoom, normalZoom: cs.normalZoom ?? rp.zoom };
          }
          if (camFinishedReturn) {
            rp.camX = rp.x;
            rp.camY = rp.y;
            rp.zoom = ps.normalZoom;
          } else {
            rp.camX = ps.startX + (rp.x - ps.startX) * camEase;
            rp.camY = ps.startY + (rp.y - ps.startY) * camEase;
            rp.zoom = ps.startZoom + (ps.normalZoom - ps.startZoom) * camEase;
          }
        } else if (rp.camFollow !== false && rp.camMode !== 'manual') {
          const smoothK = 1 - Math.exp(-14 * dt);
          const targetX = (rp.camLockX !== null && rp.camLockX !== undefined ? rp.camLockX : rp.x) + (rp.camOffsetX || 0);
          const targetY = (rp.camLockY !== null && rp.camLockY !== undefined ? rp.camLockY : rp.y) + (rp.camOffsetY || 0);
          const mode = rp.camMode || 'normal';
          if (mode !== 'verticalOnly') rp.camX += (targetX - rp.camX) * smoothK;
          if (mode !== 'horizontalOnly') {
            if (mode === 'upwardOnly') {
              if (targetY < rp.camY) rp.camY += (targetY - rp.camY) * smoothK;
            } else {
              rp.camY += (targetY - rp.camY) * smoothK;
            }
          }
          if (rp.camBounds) {
            const b = rp.camBounds;
            if (typeof b.minX === 'number' && rp.camX < b.minX) rp.camX = b.minX;
            if (typeof b.maxX === 'number' && rp.camX > b.maxX) rp.camX = b.maxX;
            if (typeof b.minY === 'number' && rp.camY < b.minY) rp.camY = b.minY;
            if (typeof b.maxY === 'number' && rp.camY > b.maxY) rp.camY = b.maxY;
          }
        }
      });
    }

    ScriptEngine.updateShakes();
    ScriptEngine.updatePipesMinigame?.(dt);
    ScriptEngine.updateSpatialAudio?.(dt, p.x, p.y, !!(this.transition.active || this.trainCrash.active));
  },

  _stepPlayerFrame(dt, isActive, cs) {
    const p = this.play;
    if (!p) return;
    const k = p.keys || (p.keys = {});
    const isCoop = typeof Coop !== 'undefined' && Coop.active;
    const pid = isCoop ? Coop.getContextPlayerId() : 'host';
    const uiLock = (typeof GameUI !== 'undefined')
      ? (isActive ? GameUI.blocking() : !!(this.mode === 'play' && GameUI._windowsByPlayer && GameUI._windowsByPlayer[pid]))
      : false;
    const minigameLock = (typeof RetroMinigameUI !== 'undefined')
      ? (isCoop
        ? !!(RetroMinigameUI._coopSessions?.has(pid)
          || RetroMinigameUI._confirmByPlayer?.has(pid)
          || (RetroMinigameUI.active && RetroMinigameUI._ownerPlayerId === pid))
        : RetroMinigameUI.isBlocking())
      : false;
    const genLock = (typeof GeneratorMinigameUI !== 'undefined')
      ? (isCoop ? GeneratorMinigameUI.isBlockingFor(pid) : GeneratorMinigameUI.isBlocking())
      : false;
    const confirmLock = !!(isCoop && Coop.isConfirmBlockingFor?.(pid));
    const specLock = !!(isCoop && Coop.isSpectating?.(pid));
    const physicsPaused = this.trainCrash.active || cs.active || uiLock || minigameLock || confirmLock || specLock;
    const inputLocked = physicsPaused || genLock;
    if (inputLocked) {
      for (const kk in k) k[kk] = false;
      p.moveTarget = null;
      p._playPointerDown = false;
      p.promptHoldTimer = 0;
      p._prevJumpDown = false;
      p._prevLadderKeyDown = false;
      p._prevStandKeyDown = false;
      if (this.trainCrash.active || cs.active || minigameLock || genLock || confirmLock || specLock) {
        p.activePromptObj = null;
        p.ladderPromptInfo = null;
        p.sofaPromptInfo = null;
      }
    }

    let moved = false;
    let ePressed = false;
    if (!physicsPaused) {
      const eDown = !inputLocked && !!k.e;
      ePressed = eDown && !p._prevLadderKeyDown;
      p._prevLadderKeyDown = eDown;
      const standDown = !inputLocked && !!k.space;
      const spacePressed = standDown && !p._prevStandKeyDown;
      p._prevStandKeyDown = standDown;

      const sc = this.scene();
      const isSide = typeof Level !== 'undefined' && Level.isSideView?.();
      let activeSofa = p.sofaId ? (sc.byId.get(p.sofaId) || null) : null;
      if (p.sofaId && (!activeSofa || activeSofa.type !== 'sofa' || activeSofa.visible === false)) {
        p.sofaId = null;
        p.sofaPromptInfo = null;
        activeSofa = null;
      }

      if (activeSofa) {
        const sofaKey = (activeSofa.prompt?.keyCode || 'E').trim().toLowerCase();
        const customKeyDown = sofaKey && sofaKey !== ' ' && sofaKey !== 'space' ? !!k[sofaKey] : false;
        const seatedCand = this._findClosestPrompt(p, sc, true);
        const seatedPrObj = seatedCand?.promptObj || null;
        const seatedPrKey = seatedPrObj ? (seatedPrObj.prompt?.keyCode || 'E').trim().toLowerCase() : '';
        const blockSpaceStand = !!seatedPrObj && (seatedPrKey === 'space' || seatedPrKey === ' ');
        const blockEStand = !!seatedPrObj && (seatedPrKey === 'e' || (seatedPrKey === sofaKey && sofaKey !== ''));
        const isProg = !!activeSofa.progressionBased;
        if (isProg) {
          p._sofaSitElapsed = (p._sofaSitElapsed || 0) + dt;
        }
        const progExpired = isProg && p._sofaSitElapsed >= 60;
        const wantStand = !inputLocked && (
          progExpired
          || (spacePressed && !blockSpaceStand)
          || ((ePressed || (sofaKey !== 'e' && customKeyDown)) && !blockEStand)
        );
        if (wantStand) {
          if (!progExpired) {
            ePressed = false;
            k.space = false;
            k.e = false;
            if (sofaKey) k[sofaKey] = false;
          }
          this._dismountSofa(p, activeSofa);
        } else {
          const seat = this._sofaSeatWorld(activeSofa, p.sofaSeatIdx ?? 1);
          p.x = seat.x;
          p.y = seat.y;
          p.angle = seat.angle;
          p.targetAngle = seat.angle;
          p.facing = Math.cos(p.angle) < -0.01 ? -1 : 1;
          p.vx = 0;
          p.vy = 0;
          p.grounded = true;
          p._prevGrounded = true;
          p.coyoteTimer = 0;
          p.jumpBufferTimer = 0;
          p._stepDist = 0;
          p._bobPhase = 0;
          p._bobAmp = 0;
          p._movingSide = false;
          p._squashX = 1;
          p._squashY = 1;
          p._lean = 0;
          if (isProg && p.sofaPromptInfo) {
            const base = activeSofa.prompt?.standText || 'Stand up';
            const rem = Math.max(0, Math.ceil(60 - (p._sofaSitElapsed || 0)));
            p.sofaPromptInfo.actionText = `${base} · ${rem}s`;
          }
          this.checkTouchTriggers();
        }
      }

      let activeLadder = !p.sofaId && p.ladderId ? (sc.byId.get(p.ladderId) || null) : null;
      if (p.ladderId && (!activeLadder || activeLadder.type !== 'ladder')) {
        p.ladderId = null;
        activeLadder = null;
      }

      if (activeLadder) {
        const hh = Math.max(8, (activeLadder.h || 96) * 0.5);
        const topLy = -hh, botLy = hh;
        const curLy = this._ladderWorldToLocal(activeLadder, p.x, p.y).y;
        if (ePressed) {
          ePressed = false;
          k.e = false;
          p.ladderId = null;
          p.vx = 0;
          p.vy = 0;
          p.grounded = false;
          p.coyoteTimer = 0;
          p.jumpBufferTimer = 0;
          p._prevGrounded = false;
          // If dismounting at the top of the ladder, place player cleanly onto the top ledge when free
          if (curLy <= topLy + p.r * 1.15) {
            const topOut = this._ladderLocalToWorld(activeLadder, 0, topLy - p.r - 0.5);
            if (!this.collides(topOut.x, topOut.y, p.r)) {
              p.x = topOut.x;
              p.y = topOut.y;
            }
          }
          if (this.collides(p.x, p.y, p.r)) {
            const yOffsets = [0, -p.r * 0.8, -p.r * 1.5, p.r * 0.8, -p.r * 2.2, p.r * 1.5];
            const xOffsets = [0, -p.r, p.r, -p.r * 1.8, p.r * 1.8];
            let placed = false;
            for (let yi = 0; yi < yOffsets.length && !placed; yi++) {
              for (let xi = 0; xi < xOffsets.length && !placed; xi++) {
                const tx = p.x + xOffsets[xi], ty = p.y + yOffsets[yi];
                if (!this.collides(tx, ty, p.r)) { p.x = tx; p.y = ty; placed = true; }
              }
            }
          }
          p.ladderPromptInfo = null;
        } else {
          const climbDir = inputLocked ? 0 : (((k.s || k.arrowdown) ? 1 : 0) - ((k.w || k.arrowup) ? 1 : 0));
          const climbSpeed = Math.max(20, Number(activeLadder.climbSpeed) || 135);
          const topClamp = topLy - p.r * 0.15;
          const botClamp = botLy - p.r * 0.85;
          const minLy = Math.min(topClamp, botClamp);
          const maxLy = Math.max(topClamp, botClamp);
          const nextLy = Math.max(minLy, Math.min(maxLy, curLy + climbDir * climbSpeed * dt));
          const pos = this._ladderLocalToWorld(activeLadder, 0, nextLy);
          p.x = pos.x;
          p.y = pos.y;
          p.vx = 0;
          p.vy = climbDir * climbSpeed;
          p.grounded = false;
          p.coyoteTimer = 0;
          p.jumpBufferTimer = 0;
          p._prevGrounded = false;
          p._stepDist = 0;
          p._bobPhase = 0;
          p._bobAmp = 0;
          p._movingSide = false;
          p._squashX = 1;
          p._squashY = 1;
          p._lean = 0;
          this.checkTouchTriggers();
        }
      }

      if (!p.ladderId && !p.sofaId && !(p.stuckToId && p.stuckLockControls)) {
        if (isSide) {
          const physDt = Math.min(dt, 0.05);
          const ctrlOk = !inputLocked && p.controlsEnabled !== false;
          const ctrlMode = (typeof GameMenu !== 'undefined' && GameMenu.getEffectiveControlMode)
            ? GameMenu.getEffectiveControlMode() : 'hybrid';
          const allowKb = ctrlOk && (ctrlMode === 'keyboard' || ctrlMode === 'hybrid');
          const allowMouse = ctrlOk && (ctrlMode === 'point-and-click' || ctrlMode === 'hybrid');
          let kbMoveX = allowKb ? (((k.d || k.arrowright) ? 1 : 0) - ((k.a || k.arrowleft) ? 1 : 0)) : 0;
          if (kbMoveX !== 0 && ctrlMode === 'hybrid') p.moveTarget = null;
          let moveX = kbMoveX;
          if (!moveX && allowMouse && p.moveTarget) {
            const dxT = p.moveTarget.x - p.x;
            if (Math.abs(dxT) > 6) moveX = dxT > 0 ? 1 : -1;
            else p.moveTarget = null;
          }
          const jumpDown = ctrlOk && (!!(allowKb && (k.w || k.space || k.arrowup)) || !!(allowMouse && k.space));
          const jumpPressed = jumpDown && !p._prevJumpDown;
          p._prevJumpDown = jumpDown;

          if (moveX !== 0) p.facing = moveX > 0 ? 1 : -1;
          else if ((p.vx || 0) > 15) p.facing = 1;
          else if ((p.vx || 0) < -15) p.facing = -1;
          else if (!p.facing) p.facing = 1;
          p.angle = p.facing >= 0 ? 0 : Math.PI;
          p.targetAngle = p.angle;

          const grav = (p.gravity !== null && p.gravity !== undefined) ? p.gravity : (Level.data.player?.gravity ?? 980);
          const baseJumpF = (p.jumpForce !== null && p.jumpForce !== undefined) ? p.jumpForce : (Level.data.player?.jumpForce ?? 370);
          const jumpF = baseJumpF * (p.jumpMultiplier ?? 1);

          p.coyoteTimer = p.grounded ? 0.1 : Math.max(0, (p.coyoteTimer || 0) - physDt);
          if (jumpPressed) p.jumpBufferTimer = 0.12;
          else p.jumpBufferTimer = Math.max(0, (p.jumpBufferTimer || 0) - physDt);

          const wasGrounded = !!p._prevGrounded;
          const prevX = p.x;
          p._justLanded = false;
          p._lastLandedObj = null;
          let landedObj = null;
          let didJump = false;
          if (p.jumpBufferTimer > 0 && p.coyoteTimer > 0) {
            p.vy = -jumpF;
            p.grounded = false;
            p.coyoteTimer = 0;
            p.jumpBufferTimer = 0;
            didJump = true;
            this.playJumpSound();
            if (typeof VFX !== 'undefined' && VFX.emitJump) {
              VFX.emitJump(p.x, p.y + p.r * 0.85, moveX * p.speed);
            }
            p._squashX = 0.88;
            p._squashY = 1.13;
          }
          if (ctrlOk && !jumpDown && p.vy < -jumpF * 0.42 && !p._scriptBouncePreserve) {
            p.vy = Math.max(-jumpF * 0.42, p.vy * Math.pow(0.06, physDt * 8));
          }
          if (p.vy >= 0) p._scriptBouncePreserve = false;

          // Pre-movement depenetration guard so tiny overlaps never freeze horizontal movement
          if (this.collides(p.x, p.y, p.r)) {
            this.resolveObstaclePenetration();
            if (this.collides(p.x, p.y, p.r)) {
              const nudges = [
                [0, -0.25], [0, -0.75], [0, -1.5], [0, -3],
                [-0.5, 0], [0.5, 0], [-1.5, 0], [1.5, 0]
              ];
              for (let ni = 0; ni < nudges.length; ni++) {
                const tx = p.x + nudges[ni][0], ty = p.y + nudges[ni][1];
                if (!this.collides(tx, ty, p.r)) { p.x = tx; p.y = ty; break; }
              }
            }
          }

          const onIce = this._isPlayerOnIce(p, true);
          p._onIce = onIce;
          let effMoveVx = moveX * p.speed;
          if (onIce) {
            // Brutal, nearly uncontrollable ice physics (very low traction, long glide, sluggish counter-steer)
            const iceMax = p.speed * 1.18;
            const targetVx = moveX * iceMax;
            if (!p._wasOnIce && Math.abs(p._iceVx || 0) < Math.abs(p._actualVx || 0)) {
              p._iceVx = p._actualVx || 0;
            }
            if (moveX !== 0) {
              const accel = ((p._iceVx || 0) * moveX < 0 ? 0.78 : 0.52) * p.speed;
              const diff = targetVx - (p._iceVx || 0);
              const step = accel * physDt;
              p._iceVx = Math.abs(diff) <= step ? targetVx : (p._iceVx || 0) + Math.sign(diff) * step;
              p._iceVx = Math.max(-iceMax, Math.min(iceMax, p._iceVx));
            } else {
              p._iceVx = (p._iceVx || 0) * Math.exp(-0.22 * physDt);
              if (Math.abs(p._iceVx) < 1.5) p._iceVx = 0;
            }
            effMoveVx = p._iceVx;
          } else if (!p.grounded && Math.abs(p._iceVx || 0) > 2) {
            if (moveX !== 0) {
              const airAccel = 0.65 * p.speed;
              const diff = moveX * p.speed - p._iceVx;
              const step = airAccel * physDt;
              p._iceVx = Math.abs(diff) <= step ? moveX * p.speed : p._iceVx + Math.sign(diff) * step;
            } else {
              p._iceVx *= Math.exp(-0.10 * physDt);
            }
            effMoveVx = p._iceVx;
          } else if (Math.abs(p._iceVx || 0) > 0) {
            p._iceVx *= Math.exp(-16 * physDt);
            if (Math.abs(p._iceVx) < 2) p._iceVx = 0;
            effMoveVx = p._iceVx + (moveX * p.speed - p._iceVx) * Math.min(1, physDt * 18);
          }
          p._wasOnIce = onIce;

          const mx = (effMoveVx + (p.vx || 0)) * physDt;
          if (Math.abs(mx) > 1e-6) {
            const steps = Math.max(1, Math.ceil(Math.abs(mx) / (p.r * 0.45)));
            const sx = mx / steps;
            const maxStep = Math.max(8.5, Math.abs(sx) * 2.6 + 3.5);
            const stepHeights = [0.8, 1.8, 3.2, 5.0, 7.2, maxStep];
            for (let i = 0; i < steps; i++) {
              if (!this.collides(p.x + sx, p.y, p.r)) {
                p.x += sx;
              } else {
                let stepped = false;
                const allowIceStep = onIce || p._wasOnIce;
                if (p.grounded || wasGrounded || allowIceStep || p.vy >= -40) {
                  let prevLift = 0;
                  const heights = allowIceStep
                    ? [0.6, 1.4, 2.5, 4.0, 6.0, 8.5, Math.max(10, maxStep)]
                    : stepHeights;
                  for (let si = 0; si < heights.length; si++) {
                    const lift = heights[si];
                    if (this.collides(p.x, p.y - lift, p.r)) break;
                    if (!this.collides(p.x + sx, p.y - lift, p.r)) {
                      let lo = prevLift, hi = lift;
                      for (let it = 0; it < 6; it++) {
                        const mid = (lo + hi) * 0.5;
                        if (!this.collides(p.x + sx, p.y - mid, p.r)) hi = mid; else lo = mid;
                      }
                      if (!this.collides(p.x, p.y - hi, p.r) && !this.collides(p.x + sx, p.y - hi, p.r)) {
                        let finalY = p.y - hi;
                        for (let downStep = 0.5; downStep <= 3.0; downStep += 0.5) {
                          if (this.collides(p.x + sx, finalY + downStep, p.r)) break;
                          finalY += 0.5;
                        }
                        p.x += sx;
                        p.y = finalY;
                        stepped = true;
                      }
                      break;
                    }
                    prevLift = lift;
                  }
                }
                if (!stepped) {
                  let lo = 0, hi = sx;
                  for (let it = 0; it < 6; it++) {
                    const mid = (lo + hi) * 0.5;
                    if (!this.collides(p.x + mid, p.y, p.r)) lo = mid; else hi = mid;
                  }
                  p.x += lo;
                  // On ice corners/seams, only wipe _iceVx when genuinely blocked by a wall
                  if (allowIceStep) {
                    const wallHigher = this.collides(p.x + Math.sign(sx) * 1.5, p.y - 6.0, p.r);
                    if (wallHigher || Math.abs(p._iceVx || 0) < 25) {
                      p._iceVx = 0;
                    } else {
                      // Soft graze damping prevents violent 0 -> accel -> 0 jitter in ice dips/corners
                      p._iceVx *= 0.35;
                    }
                  } else {
                    p._iceVx = 0;
                  }
                  p.vx = 0;
                  break;
                }
              }
            }
          }

          if (p.wrapBounds && typeof p.wrapBounds.minX === 'number' && typeof p.wrapBounds.maxX === 'number') {
            const wSpan = p.wrapBounds.maxX - p.wrapBounds.minX;
            if (wSpan > 0) {
              if (p.x < p.wrapBounds.minX) p.x += wSpan;
              else if (p.x > p.wrapBounds.maxX) p.x -= wSpan;
            }
          }

          const yBeforeVert = p.y;
          p.vy = Math.min(950, (p.vy || 0) + grav * physDt);
          const preImpactVy = p.vy;
          const my = p.vy * physDt;
          p.grounded = false;
          if (Math.abs(my) > 1e-6) {
            const steps = Math.max(1, Math.ceil(Math.abs(my) / (p.r * 0.45)));
            const sy = my / steps;
            for (let i = 0; i < steps; i++) {
              if (!this.collides(p.x, p.y + sy, p.r)) {
                p.y += sy;
              } else if (sy < 0) {
                // Ceiling corner forgiveness when jumping near a ledge corner
                let nudged = false;
                const cornerTries = [1.0, -1.0, 2.2, -2.2];
                for (let ci = 0; ci < cornerTries.length; ci++) {
                  const nx = p.x + cornerTries[ci];
                  if (!this.collides(nx, p.y, p.r) && !this.collides(nx, p.y + sy, p.r)) {
                    p.x = nx;
                    p.y += sy;
                    nudged = true;
                    break;
                  }
                }
                if (!nudged) {
                  let lo = 0, hi = sy;
                  for (let it = 0; it < 7; it++) {
                    const mid = (lo + hi) * 0.5;
                    if (!this.collides(p.x, p.y + mid, p.r)) lo = mid; else hi = mid;
                  }
                  p.y += lo;
                  p.vy = 0;
                  break;
                }
              } else {
                let lo = 0, hi = sy;
                for (let it = 0; it < 7; it++) {
                  const mid = (lo + hi) * 0.5;
                  if (!this.collides(p.x, p.y + mid, p.r)) lo = mid; else hi = mid;
                }
                p.y += lo;
                if (p.vy > 0) p.grounded = true;
                p.vy = 0;
                break;
              }
            }
          }
          if (preImpactVy >= 0) {
            const ow = this._findOneWayLanding(p.x, yBeforeVert + p.r, p.y + p.r + 0.65, this._sideFootHalfW(p.r));
            if (ow) {
              const targetY = ow.top - p.r;
              if (!this.collides(p.x, targetY, p.r)) {
                p.y = targetY;
                p.grounded = true;
                p.vy = 0;
                landedObj = ow.obj;
              }
            }
          }
          if (!p.grounded && p.vy >= 0 && this.collides(p.x, p.y + 0.65, p.r)) {
            p.grounded = true;
            p.vy = 0;
          }

          // Smooth downhill slope snap when walking down angled surfaces without jumping
          if (wasGrounded && !didJump && !p.grounded && p.vy >= 0) {
            const movedX = Math.abs(p.x - prevX);
            const snapMax = Math.min(14, Math.max(3.8, movedX * 2.4 + 2.5));
            if (!this.collides(p.x, p.y, p.r) && this.collides(p.x, p.y + snapMax, p.r)) {
              let lo = 0, hi = snapMax;
              for (let it = 0; it < 6; it++) {
                const mid = (lo + hi) * 0.5;
                if (!this.collides(p.x, p.y + mid, p.r)) lo = mid; else hi = mid;
              }
              if (this._hasSideSupport(p.x, p.y + lo, p.r) || this._hasRotatedSlopeSupport(p.x, p.y + lo, this._sideHalfW(p.r), p.r)) {
                p.y += lo;
                p.grounded = true;
                p.vy = 0;
              }
            }
          }

          // Anti-air-standing check: never rest on thin air from a tiny <=1.8px corner/wall micro-ledge
          if (p.grounded) {
            const hw = this._sideHalfW(p.r);
            const onRotatedSlope = this._hasRotatedSlopeSupport(p.x, p.y, hw, p.r);
            if (!onRotatedSlope) {
              const footHw = this._sideFootHalfW(p.r);
              const coreSupported = this._hasSideSupport(p.x, p.y, p.r);
              if (!coreSupported) {
                const probeW = Math.max(0.5, (hw - footHw) * 0.55);
                const probeOff = Math.max(0.5, hw - probeW);
                const leftHit = this._collidesSideBox(p.x - probeOff, p.y + 0.85, probeW, p.r, false);
                const rightHit = this._collidesSideBox(p.x + probeOff, p.y + 0.85, probeW, p.r, false);
                if (leftHit !== rightHit) {
                  const pushDir = leftHit ? 1 : -1;
                  const onIceHere = onIce || p._wasOnIce;
                  const pushStep = !wasGrounded ? 1.9 : (moveX === 0 || moveX * pushDir > 0 ? Math.min(2.0, 110 * physDt) : 0);
                  // Prevent anti-air nudge from ping-ponging into an adjacent wall/corner inside a dip on ice
                  const blockedByWall = onIceHere && this.collides(p.x + pushDir * (pushStep + 2.0), p.y - 4.0, p.r);
                  const fightingIceSlide = onIceHere && Math.abs(p._iceVx || 0) > 20 && (p._iceVx * pushDir < 0);
                  if (pushStep > 0 && !blockedByWall && !fightingIceSlide && !this.collides(p.x + pushDir * pushStep, p.y, p.r)) {
                    p.x += pushDir * pushStep;
                    if (!this.collides(p.x, p.y + 0.65, p.r)) {
                      p.grounded = false;
                      if (!wasGrounded) {
                        const actualFallSpd = Math.max(0, (p.y - yBeforeVert) / Math.max(1e-4, physDt));
                        const maxAllowedVy = actualFallSpd + grav * physDt * 1.5;
                        p.vy = Math.min(preImpactVy, Math.max(65, maxAllowedVy));
                        const dropStep = Math.max(0.6, Math.min(3.0, p.vy * physDt * 0.5));
                        if (!this.collides(p.x, p.y + dropStep, p.r)) p.y += dropStep;
                      }
                    }
                  }
                }
              }
            }
          }

          // Prevent gravity speed from winding up while snagged/blocked vertically on a corner
          if (!p.grounded && p.vy > 0 && my > 0.5) {
            const yMoved = Math.max(0, p.y - yBeforeVert);
            if (yMoved < my * 0.35) {
              const actualSpd = yMoved / Math.max(1e-4, physDt);
              p.vy = Math.min(p.vy, Math.max(60, actualSpd + grav * physDt * 1.5));
            }
          }

          if (p.y < (p.highestY ?? Infinity)) p.highestY = p.y;

          if (!wasGrounded && p.grounded && !didJump) {
            if (!landedObj) landedObj = this._findLandingObject(p.x, p.y, p.r);
            p._justLanded = true;
            p._lastLandedObj = landedObj || null;
            p._preImpactVy = preImpactVy;
            this.playLandSound(preImpactVy);
            if (preImpactVy > 110) {
              if (typeof VFX !== 'undefined' && VFX.emitLand) {
                VFX.emitLand(p.x, p.y + p.r * 0.88, preImpactVy);
              }
              const kLand = Math.min(1, (preImpactVy - 110) / 480);
              p._squashX = 1 + 0.16 * kLand;
              p._squashY = 1 - 0.14 * kLand;
            }
          }
          p._prevGrounded = p.grounded;

          if (didJump && typeof ScriptEngine !== 'undefined' && ScriptEngine.firePlayerJumped) {
            ScriptEngine.firePlayerJumped(p);
          }
          if (p._justLanded) {
            if (landedObj && typeof landedObj._onLanded === 'function') {
              landedObj._onLanded(p, preImpactVy);
            }
            if (typeof ScriptEngine !== 'undefined' && ScriptEngine.firePlayerLanded) {
              ScriptEngine.firePlayerLanded(landedObj || null, preImpactVy);
            }
          }

          const dxMoved = Math.abs(p.x - prevX);
          p._actualVx = physDt > 1e-5 ? (p.x - prevX) / physDt : 0;
          p._moveInputX = moveX;
          moved = (moveX !== 0 || Math.abs(p._iceVx || 0) > 12) && p.grounded;
          p._movingSide = moveX !== 0 && p.grounded && dxMoved > 0.02;
          if (p.grounded && dxMoved > 0.02) {
            p._stepDist = (p._stepDist || 0) + dxMoved;
            p._bobPhase = (p._bobPhase || 0) + dxMoved * 0.10;
            if (p._stepDist >= 32) {
              p._stepDist %= 32;
              if (typeof VFX !== 'undefined' && VFX.emitFootstep) {
                VFX.emitFootstep(p.x - (p.facing || 1) * 3, p.y + p.r * 0.88, p.facing || 1, true);
              }
            }
          }
          const bobK = 1 - Math.exp(-16 * physDt);
          p._bobAmp = (p._bobAmp || 0) + (((p.grounded && p._movingSide) ? 1 : 0) - (p._bobAmp || 0)) * bobK;
          if ((p._bobAmp || 0) < 0.01 && !p._movingSide) p._bobPhase = 0;

          const sqK = 1 - Math.exp(-16 * physDt);
          p._squashX = (p._squashX || 1) + (1 - (p._squashX || 1)) * sqK;
          p._squashY = (p._squashY || 1) + (1 - (p._squashY || 1)) * sqK;
          const targetLean = p.grounded ? moveX * 0.022 : Math.max(-0.06, Math.min(0.06, (p.vy || 0) * 0.00014 * (p.facing || 1)));
          p._lean = (p._lean || 0) + (targetLean - (p._lean || 0)) * sqK;
        } else {
          const ctrlMode = (typeof GameMenu !== 'undefined' && GameMenu.getEffectiveControlMode)
            ? GameMenu.getEffectiveControlMode() : 'hybrid';
          const walkAlgo = (typeof GameMenu !== 'undefined' && GameMenu.getEffectiveWalkAlgorithm)
            ? GameMenu.getEffectiveWalkAlgorithm() : 'advanced';
          const ctrlOk = !inputLocked && p.controlsEnabled !== false;
          const allowKb = ctrlOk && (ctrlMode === 'keyboard' || ctrlMode === 'hybrid');
          const allowMouse = ctrlOk && (ctrlMode === 'point-and-click' || ctrlMode === 'hybrid');

          let dx = 0, dy = 0;
          if (allowKb) {
            if (k.w || k.arrowup) dy--;
            if (k.s || k.arrowdown) dy++;
            if (k.a || k.arrowleft) dx--;
            if (k.d || k.arrowright) dx++;
          }
          const kbActive = dx !== 0 || dy !== 0;
          if (kbActive && ctrlMode === 'hybrid') p.moveTarget = null;

          if (!kbActive && allowMouse && p.moveTarget) {
            const tx = p.moveTarget.x - p.x;
            const ty = p.moveTarget.y - p.y;
            const dist = Math.hypot(tx, ty);
            if (dist <= 6) {
              p.x = !this.collides(p.moveTarget.x, p.moveTarget.y, p.r) ? p.moveTarget.x : p.x;
              p.y = !this.collides(p.moveTarget.x, p.moveTarget.y, p.r) ? p.moveTarget.y : p.y;
              p.moveTarget = null;
              p._stuckTime = 0;
            } else {
              let dirX = tx / dist;
              let dirY = ty / dist;
              // Smart local obstacle feelers for smooth Point-and-Click steering around rocks & walls
              if (walkAlgo === 'advanced') {
                const probe = Math.min(dist, Math.max(8, p.speed * dt * 2.2));
                if (this.collides(p.x + dirX * probe, p.y + dirY * probe, p.r)) {
                  const baseAng = Math.atan2(dirY, dirX);
                  const offsets = [0.5, -0.5, 0.95, -0.95, 1.38, -1.38];
                  for (let oi = 0; oi < offsets.length; oi++) {
                    const ang = baseAng + offsets[oi];
                    const cx = Math.cos(ang), cy = Math.sin(ang);
                    if (!this.collides(p.x + cx * probe, p.y + cy * probe, p.r)) {
                      dirX = cx; dirY = cy;
                      break;
                    }
                  }
                }
              }
              dx = dirX;
              dy = dirY;
            }
          } else if (dx && dy) {
            const inv = 1 / Math.hypot(dx, dy);
            dx *= inv; dy *= inv;
          }

          const prevX = p.x, prevY = p.y;
          const onIceTD = this._isPlayerOnIce(p, false);
          p._onIce = onIceTD;
          let mx = (dx * p.speed + (p.vx || 0)) * dt, my = dy * p.speed * dt;
          if (onIceTD) {
            // Brutal top-down ice drift
            const iceMax = p.speed * 1.18;
            const tvx = dx * iceMax, tvy = dy * iceMax;
            if (dx !== 0 || dy !== 0) {
              const accel = 0.55 * p.speed;
              const dvx = tvx - (p._iceVx || 0), dvy = tvy - (p._iceVy || 0);
              const dLen = Math.hypot(dvx, dvy);
              const step = accel * dt;
              if (dLen <= step) { p._iceVx = tvx; p._iceVy = tvy; }
              else if (dLen > 1e-4) {
                p._iceVx = (p._iceVx || 0) + (dvx / dLen) * step;
                p._iceVy = (p._iceVy || 0) + (dvy / dLen) * step;
              }
              const curSpd = Math.hypot(p._iceVx, p._iceVy);
              if (curSpd > iceMax) {
                p._iceVx = (p._iceVx / curSpd) * iceMax;
                p._iceVy = (p._iceVy / curSpd) * iceMax;
              }
            } else {
              const fric = Math.exp(-0.24 * dt);
              p._iceVx = (p._iceVx || 0) * fric;
              p._iceVy = (p._iceVy || 0) * fric;
              if (Math.hypot(p._iceVx, p._iceVy) < 1.5) { p._iceVx = 0; p._iceVy = 0; }
            }
            mx = (p._iceVx + (p.vx || 0)) * dt;
            my = p._iceVy * dt;
          } else if (Math.hypot(p._iceVx || 0, p._iceVy || 0) > 2.5) {
            const stopDamp = Math.exp(-13 * dt);
            p._iceVx *= stopDamp;
            p._iceVy *= stopDamp;
            if (Math.hypot(p._iceVx, p._iceVy) < 2.5) { p._iceVx = 0; p._iceVy = 0; }
            const blend = Math.min(1, dt * 15);
            mx = ((p._iceVx + (dx * p.speed - p._iceVx) * blend) + (p.vx || 0)) * dt;
            my = (p._iceVy + (dy * p.speed - p._iceVy) * blend) * dt;
          } else {
            p._iceVx = 0;
            p._iceVy = 0;
          }

          if (walkAlgo === 'advanced') {
            // Advanced movement: flush axis contact + smooth corner sliding around obstacle edges
            const maxSlide = Math.ceil(p.r * 1.18);
            const tryAxisSlideX = (step) => {
              if (!step) return;
              if (!this.collides(p.x + step, p.y, p.r)) {
                p.x += step; moved = true; return;
              }
              // Binary search flush against obstacle edge
              let lo = 0, hi = step;
              for (let i = 0; i < 6; i++) {
                const mid = (lo + hi) * 0.5;
                if (!this.collides(p.x + mid, p.y, p.r)) lo = mid; else hi = mid;
              }
              if (Math.abs(lo) > 0.01) { p.x += lo; moved = true; }
              // Find closest open corner side (up vs down) to glide around
              const rem = step - lo;
              if (Math.abs(rem) < 0.05) return;
              let bestDir = 0, bestOff = Infinity;
              for (let off = 1.5; off <= maxSlide; off += 1.5) {
                const upOk = !this.collides(p.x, p.y - off, p.r) && !this.collides(p.x + step, p.y - off, p.r);
                const dnOk = !this.collides(p.x, p.y + off, p.r) && !this.collides(p.x + step, p.y + off, p.r);
                if (upOk || dnOk) {
                  bestDir = upOk ? -1 : 1;
                  if (upOk && dnOk) {
                    // Prefer direction player is already steering/facing vertically
                    if (dy > 0.05) bestDir = 1;
                    else if (dy < -0.05) bestDir = -1;
                  }
                  bestOff = off;
                  break;
                }
              }
              if (bestDir !== 0 && bestOff < Infinity) {
                const slide = Math.min(bestOff, Math.abs(step) * 0.92 + 0.35);
                if (!this.collides(p.x, p.y + bestDir * slide, p.r)) {
                  p.y += bestDir * slide; moved = true;
                }
              }
            };
            const tryAxisSlideY = (step) => {
              if (!step) return;
              if (!this.collides(p.x, p.y + step, p.r)) {
                p.y += step; moved = true; return;
              }
              let lo = 0, hi = step;
              for (let i = 0; i < 6; i++) {
                const mid = (lo + hi) * 0.5;
                if (!this.collides(p.x, p.y + mid, p.r)) lo = mid; else hi = mid;
              }
              if (Math.abs(lo) > 0.01) { p.y += lo; moved = true; }
              const rem = step - lo;
              if (Math.abs(rem) < 0.05) return;
              let bestDir = 0, bestOff = Infinity;
              for (let off = 1.5; off <= maxSlide; off += 1.5) {
                const lfOk = !this.collides(p.x - off, p.y, p.r) && !this.collides(p.x - off, p.y + step, p.r);
                const rtOk = !this.collides(p.x + off, p.y, p.r) && !this.collides(p.x + off, p.y + step, p.r);
                if (lfOk || rtOk) {
                  bestDir = lfOk ? -1 : 1;
                  if (lfOk && rtOk) {
                    if (dx > 0.05) bestDir = 1;
                    else if (dx < -0.05) bestDir = -1;
                  }
                  bestOff = off;
                  break;
                }
              }
              if (bestDir !== 0 && bestOff < Infinity) {
                const slide = Math.min(bestOff, Math.abs(step) * 0.92 + 0.35);
                if (!this.collides(p.x + bestDir * slide, p.y, p.r)) {
                  p.x += bestDir * slide; moved = true;
                }
              }
            };
            tryAxisSlideX(mx);
            tryAxisSlideY(my);
          } else {
            // Legacy movement: exact original axis check
            if (mx && !this.collides(p.x + mx, p.y, p.r)) { p.x += mx; moved = true; }
            if (my && !this.collides(p.x, p.y + my, p.r)) { p.y += my; moved = true; }
          }
          if (onIceTD) {
            if (Math.abs(mx) > 0.05 && Math.abs(p.x - prevX) < 0.02) p._iceVx = 0;
            if (Math.abs(my) > 0.05 && Math.abs(p.y - prevY) < 0.02) p._iceVy = 0;
          }

          // Cancel unreachable click target gracefully if stuck
          if (p.moveTarget) {
            const actualMoved = Math.hypot(p.x - prevX, p.y - prevY);
            if (actualMoved < 0.35 && !p._playPointerDown) {
              p._stuckTime = (p._stuckTime || 0) + dt;
              if (p._stuckTime > 0.45) { p.moveTarget = null; p._stuckTime = 0; }
            } else {
              p._stuckTime = 0;
            }
          }
          if (p.wrapBounds && typeof p.wrapBounds.minX === 'number' && typeof p.wrapBounds.maxX === 'number') {
            const wSpan = p.wrapBounds.maxX - p.wrapBounds.minX;
            if (wSpan > 0) {
              if (p.x < p.wrapBounds.minX) p.x += wSpan;
              else if (p.x > p.wrapBounds.maxX) p.x -= wSpan;
            }
          }
          if (p.y < (p.highestY ?? Infinity)) p.highestY = p.y;
          // Плавный поворот взгляда: управление и движение не затронуты, меняется только направление, куда смотрит скин
          if (dx || dy) p.targetAngle = Math.atan2(dy, dx);
          if (p.targetAngle === undefined) p.targetAngle = p.angle;
          const TAU = Math.PI * 2;
          const da = ((p.targetAngle - p.angle + Math.PI) % TAU + TAU) % TAU - Math.PI;   // кратчайшая дуга
          p.angle += Math.abs(da) < 0.002 ? da : da * (1 - Math.exp(-this.turnSpeed * dt));
          p.angle = ((p.angle + Math.PI) % TAU + TAU) % TAU - Math.PI;

          const stepLen = Math.hypot(p.x - prevX, p.y - prevY);
          if (stepLen > 0.02) {
            p._stepDist = (p._stepDist || 0) + stepLen;
            if (p._stepDist >= 28) {
              p._stepDist %= 28;
              if (typeof VFX !== 'undefined' && VFX.emitFootstep) {
                VFX.emitFootstep(p.x - Math.cos(p.angle) * 4, p.y - Math.sin(p.angle) * 4, 1, false);
              }
            }
          }
          p._squashX = 1; p._squashY = 1; p._lean = 0; p._bobPhase = 0; p._bobAmp = 0; p._movingSide = false;
        }

        this.resolveObstaclePenetration();
        this.checkTouchTriggers();
      } else if (p.stuckToId && p.stuckLockControls) {
        p._movingSide = false;
        p._bobAmp = 0;
        p._squashX = 1; p._squashY = 1; p._lean = 0;
        if (p.y < (p.highestY ?? Infinity)) p.highestY = p.y;
        this.checkTouchTriggers();
      }
    }

    if (p.skinAnim > 0) {
      p.skinAnim = Math.max(0, p.skinAnim - dt * 2.15);
      if (p.skinAnim <= 0) { p._prevSkin = null; p._skinAnimPop = undefined; }
    }
    if (p.moveRing) {
      p.moveRing.t -= dt * 2.2;
      if (p.moveRing.t <= 0) p.moveRing = null;
    }

    if (p.walkSound) {
      const charVol = (typeof GameMenu !== 'undefined' && GameMenu.getVolumes) ? GameMenu.getVolumes().character : 1.0;
      const baseWalk = (Level.data?.player?.walkSoundVolume ?? 0.8) * charVol;
      try { p.walkSound.volume(Math.max(0, Math.min(1, baseWalk))); } catch (_) {}
      if (isActive && moved && charVol > 0.001 && !this.trainCrash.active && !this.transition.active) {
        if (!p.walkSound.playing()) p.walkSound.play();
      } else if (p.walkSound.playing()) {
        p.walkSound.stop();
      }
    }
    this.updateFlashlight(dt);
    this.updateThoughts(dt);
    const genOpen = (typeof GeneratorMinigameUI !== 'undefined')
      ? (isCoop ? GeneratorMinigameUI.isBlockingFor(pid) : GeneratorMinigameUI.isBlocking())
      : false;
    const coopModalOrSpec = !!(isCoop && (Coop.isConfirmBlockingFor?.(pid) || Coop.isSpectating?.(pid)));
    if ((genOpen || coopModalOrSpec) && p) {
      p.activePromptObj = null;
      p.promptHoldTimer = 0;
    }
    if (!cs.active && !this.transition.active && !this.trainCrash.active && !genOpen && !coopModalOrSpec) {
      this.updatePrompts(dt, ePressed, !isActive);
    }
  },

  startTrainCrash(optsOrLevel) {
    if (this.mode !== 'play') return Promise.resolve(false);
    if (this.trainCrash.active || this.transition.active) return Promise.resolve(false);
    const rawOpts = (optsOrLevel && optsOrLevel.__isLuaTable) ? optsOrLevel.__map : optsOrLevel;
    let targetName = null;
    if (typeof rawOpts === 'string') {
      targetName = rawOpts.trim();
    } else if (rawOpts && typeof rawOpts === 'object') {
      targetName = rawOpts.targetedLevel || rawOpts.targetLevel || rawOpts.level || rawOpts.target || null;
      if (typeof targetName === 'string') targetName = targetName.trim();
    }
    // Point-and-click marker rendering is handled inside render() player layer.
    const levels = Level.data?.levels || {};
    const targetLevel = targetName
      ? (levels[targetName] || Object.values(levels).find(l => String(l.name || '').toLowerCase() === String(targetName).toLowerCase()))
      : null;
    if (!targetLevel) {
      ScriptEngine?.log?.(`TrainCrash: target level '${targetName || ''}' not found`, 'warn', 'Events');
      return Promise.resolve(false);
    }

    if (typeof Coop !== 'undefined' && Coop.active) {
      Coop.cancelGroupTeleport?.();
    }
    if (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.forceStop) RetroMinigameUI.forceStop();
    if (typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.forceStop) GeneratorMinigameUI.forceStop();
    if (typeof GameUI !== 'undefined' && GameUI.reset) GameUI.reset();

    this.stopTrainCrash();
    const tc = this.trainCrash;
    tc.active = true;
    tc.phase = 'fade_in';
    tc.timer = 0;
    tc.fadeAlpha = 0;
    tc.uiAlpha = 0;
    tc.progress = 0;
    tc.refW = this.cv?.width || 1280;
    tc.refH = this.cv?.height || 720;
    tc.targetLevelName = targetLevel.name || targetName;
    tc.impactsFired = [false, false, false, false, false];
    tc.nextAmbientAt = 1.25;
    tc.captions = [];
    tc.shards = [];
    tc.shakeIntensity = 0;
    tc.shakeTime = 0;
    tc.lastAmbIdx = -1;
    tc.lastImpactIdx = -1;

    const p = this.play;
    if (p) {
      for (const kk in p.keys) p.keys[kk] = false;
      p.activePromptObj = null;
      p.promptHoldTimer = 0;
      p.ladderPromptInfo = null;
      p.sofaPromptInfo = null;
      if (p.walkSound) {
        try { p.walkSound.stop(); } catch (_) {}
      }
    }
    this.thoughtState.suppress = true;
    this.thoughtState.forceUntil = 0;

    if (typeof Coop !== 'undefined' && Coop.active && Coop.players) {
      Coop.players.forEach((rec) => {
        const rp = rec?.play;
        if (rp) {
          for (const kk in rp.keys) rp.keys[kk] = false;
          rp.activePromptObj = null;
          rp.promptHoldTimer = 0;
          rp.ladderPromptInfo = null;
          rp.sofaPromptInfo = null;
          if (rp.walkSound) {
            try { rp.walkSound.stop(); } catch (_) {}
          }
        }
        if (rec?.thoughtState) {
          rec.thoughtState.suppress = true;
          rec.thoughtState.forceUntil = 0;
        }
      });
    }

    const curLvl = Level.getCurrentLevel?.();
    if (curLvl?.id && typeof ScriptEngine !== 'undefined' && ScriptEngine.suspendLevelSounds) {
      ScriptEngine.suspendLevelSounds(curLvl.id, 1.5);
    }

    return new Promise(resolve => {
      tc._resolve = resolve;
    });
  },

  stopTrainCrash() {
    const tc = this.trainCrash;
    if (tc.ambientHowl) {
      try { tc.ambientHowl.stop(); tc.ambientHowl.unload(); } catch (_) {}
      tc.ambientHowl = null;
    }
    if (tc.activeHowls && tc.activeHowls.size) {
      tc.activeHowls.forEach(h => {
        try { h.stop(); h.unload(); } catch (_) {}
      });
      tc.activeHowls.clear();
    }
    tc.active = false;
    tc.phase = 'idle';
    tc.timer = 0;
    tc.fadeAlpha = 0;
    tc.uiAlpha = 0;
    tc.progress = 0;
    tc.captions = [];
    tc.shards = [];
    tc.shakeIntensity = 0;
    if (typeof tc._resolve === 'function') {
      const res = tc._resolve;
      tc._resolve = null;
      res(false);
    }
  },

  _playTrainCrashSound(sndId, fadeInMs = 0, isLoop = false) {
    if (!sndId || typeof Howl === 'undefined' || typeof Level === 'undefined') return null;
    const item = (Level.data?.audio || []).find(a => a.id === sndId || a.name === sndId);
    if (!item?.dataUrl) return null;
    const targetVol = Math.max(0, Math.min(1, item.volume ?? 1));
    const h = new Howl({
      src: [item.dataUrl],
      volume: fadeInMs > 0 ? 0 : targetVol,
      rate: item.playbackRate || 1,
      loop: !!isLoop
    });
    const tc = this.trainCrash;
    tc.activeHowls.add(h);
    if (!isLoop) {
      h.once('end', () => {
        tc.activeHowls.delete(h);
        try { h.unload(); } catch (_) {}
      });
    }
    h.play();
    if (fadeInMs > 0) {
      h.fade(0, targetVol, fadeInMs);
    }
    return h;
  },

  _spawnTrainCaption(text, isImpact = false) {
    const tc = this.trainCrash;
    const w = tc.refW || this.cv?.width || 1280;
    const h = tc.refH || this.cv?.height || 720;
    const estW = isImpact ? Math.max(150, text.length * 22) : Math.max(190, text.length * 12.5);
    const estH = isImpact ? 52 : 34;

    const minX = Math.max(estW * 0.5 + 36, w * 0.14);
    const maxX = Math.min(w - estW * 0.5 - 36, w * 0.86);
    const minY = Math.max(estH + 34, h * 0.14);
    const maxY = Math.max(minY + 20, h * 0.74);

    let bestX = (minX + maxX) * 0.5;
    let bestY = (minY + maxY) * 0.5;
    let bestScore = -Infinity;

    for (let attempt = 0; attempt < 24; attempt++) {
      const cx = minX + Math.random() * Math.max(1, maxX - minX);
      const cy = minY + Math.random() * Math.max(1, maxY - minY);
      let minDist = Infinity;
      for (let i = 0; i < tc.captions.length; i++) {
        const other = tc.captions[i];
        const dx = Math.abs(cx - other.x);
        const dy = Math.abs(cy - other.y);
        const reqX = (estW + (other.w || 180)) * 0.5 + 26;
        const reqY = (estH + (other.h || 40)) * 0.5 + 20;
        const pen = (dx < reqX && dy < reqY) ? -1000 - (reqX - dx) - (reqY - dy) : Math.hypot(cx - other.x, cy - other.y);
        if (pen < minDist) minDist = pen;
      }
      if (minDist > bestScore) {
        bestScore = minDist;
        bestX = cx;
        bestY = cy;
      }
    }

    const dir = Math.random() < 0.5 ? -1 : 1;
    const angle = dir * (0.09 + Math.random() * 0.16);
    tc.captions.push({
      text,
      isImpact,
      x: bestX,
      y: bestY,
      nx: bestX / Math.max(1, w),
      ny: bestY / Math.max(1, h),
      w: estW,
      h: estH,
      angle,
      age: 0,
      life: isImpact ? 1.85 : 2.15
    });
  },

  _shatterTrainCrashUI() {
    const tc = this.trainCrash;
    const cv = this.cv;
    const w = tc.refW || cv?.width || 1280;
    const h = tc.refH || cv?.height || 720;
    const barH = 7;
    const barY = h - barH;
    const filledW = Math.max(12, Math.round(w * Math.max(0.02, tc.progress)));

    const fillChunks = 11;
    const chunkW = filledW / fillChunks;
    for (let i = 0; i < fillChunks; i++) {
      const cx = i * chunkW + chunkW * 0.5;
      const cw = Math.max(6, chunkW + 1);
      tc.shards.push({
        kind: 'rect',
        nx: cx / w,
        nw: cw / w,
        dyBottom: barH * 0.5,
        xOff: 0,
        yOff: 0,
        x: cx,
        y: barY + barH * 0.5,
        w: cw,
        h: barH,
        rot: 0,
        vx: (Math.random() - 0.5) * 300 + (i - fillChunks * 0.5) * 14,
        vy: -(160 + Math.random() * 270),
        va: (Math.random() - 0.5) * 10,
        color: '#8f2419',
        alpha: 1
      });
    }

    const remW = Math.max(0, w - filledW);
    if (remW > 8) {
      const remChunks = 3;
      const rw = remW / remChunks;
      for (let i = 0; i < remChunks; i++) {
        const cx = filledW + i * rw + rw * 0.5;
        const cw = Math.max(6, rw);
        tc.shards.push({
          kind: 'rect',
          nx: cx / w,
          nw: cw / w,
          dyBottom: barH * 0.5,
          xOff: 0,
          yOff: 0,
          x: cx,
          y: barY + barH * 0.5,
          w: cw,
          h: barH,
          rot: 0,
          vx: (Math.random() - 0.5) * 240,
          vy: -(120 + Math.random() * 210),
          va: (Math.random() - 0.5) * 8,
          color: 'rgba(255, 255, 255, 0.08)',
          alpha: 1
        });
      }
    }

    const labelParts = ['Держим', 'путь на', 'станцию...'];
    let curX = 14;
    const labelY = barY - 12;
    const c = this.c;
    if (c) {
      c.save();
      c.font = 'italic 15px Inter, "Segoe UI", sans-serif';
    }
    for (let i = 0; i < labelParts.length; i++) {
      const part = labelParts[i];
      const pw = c ? c.measureText(part + ' ').width : part.length * 8.5;
      const tx = curX + pw * 0.45;
      tc.shards.push({
        kind: 'text',
        text: part,
        isImpact: false,
        baseFontPx: 15,
        fontItalic: true,
        fontWeight: '400',
        fontFamily: 'Inter, "Segoe UI", sans-serif',
        font: 'italic 15px Inter, "Segoe UI", sans-serif',
        color: '#9ca3af',
        nx: tx / w,
        dyBottom: h - labelY,
        xOff: 0,
        yOff: 0,
        x: tx,
        y: labelY,
        rot: (Math.random() - 0.5) * 0.08,
        vx: -40 + Math.random() * 220,
        vy: -(140 + Math.random() * 220),
        va: (Math.random() - 0.5) * 7.5,
        alpha: tc.uiAlpha
      });
      curX += pw;
    }
    if (c) c.restore();

    for (let i = 0; i < tc.captions.length; i++) {
      const cap = tc.captions[i];
      let alpha = 1;
      if (cap.age < 0.14) alpha = cap.age / 0.14;
      else if (cap.age > cap.life - 0.35) alpha = Math.max(0, (cap.life - cap.age) / 0.35);
      tc.shards.push({
        kind: 'text',
        text: cap.text,
        isImpact: cap.isImpact,
        baseFontPx: cap.isImpact ? 32 : 20,
        fontItalic: false,
        fontWeight: cap.isImpact ? '900' : '700',
        fontFamily: '"Montserrat", "Inter", sans-serif',
        font: cap.isImpact ? '900 32px "Montserrat", "Inter", sans-serif' : '700 20px "Montserrat", "Inter", sans-serif',
        color: '#ffffff',
        nx: cap.nx ?? (cap.x / w),
        ny: cap.ny ?? (cap.y / h),
        xOff: 0,
        yOff: 0,
        x: cap.x,
        y: cap.y,
        rot: cap.angle,
        vx: (Math.random() - 0.5) * 280,
        vy: -(110 + Math.random() * 210),
        va: (Math.random() - 0.5) * 8,
        alpha
      });
    }
    tc.captions = [];
  },

  updateTrainCrash(dt) {
    const tc = this.trainCrash;
    if (!tc.active) return;
    tc.timer += dt;
    tc.shakeTime += dt;
    if (tc.shakeIntensity > 0.05) {
      tc.shakeIntensity = Math.max(0, tc.shakeIntensity * Math.exp(-5.5 * dt));
    } else {
      tc.shakeIntensity = 0;
    }

    const cfg = Level.data?.minigame?.trainCrash || {};
    const IMPACT_TIMES = [9, 12, 14, 16, 19];
    const IMPACT_TEXTS = ['*Бац!*', '*Бум!*', '*Трах!*', '*Удар!*', '*Грохот!*'];
    const AMBIENT_TEXTS = [
      '*звук стука колёс*',
      '*гул мотора*',
      '*трение об рельсы*',
      '*скрежет металла*',
      '*вибрация вагона*',
      '*лязг сцепок*',
      '*свист ветра за окном*',
      '*стук стыков*',
      '*тяжёлый ход состава*',
      '*дребезжание стёкол*',
      '*рокот редуктора*',
      '*глухой перестук осей*',
      '*шипение тормозных магистралей*',
      '*скрип подвески*'
    ];

    if (tc.phase === 'fade_in') {
      tc.fadeAlpha = Math.min(1, tc.timer / 1.6);
      if (tc.timer >= 1.6) {
        tc.phase = 'ride';
        tc.timer = 0;
        tc.fadeAlpha = 1;
        tc.uiAlpha = 0;
        tc.ambientHowl = this._playTrainCrashSound(cfg.ambientSoundId, 1200, true);
      }
      return;
    }

    if (tc.phase === 'ride') {
      tc.uiAlpha = Math.min(1, tc.timer / 1.15);
      tc.progress = Math.min(0.85, (tc.timer / 24.0) * 0.85);

      for (let i = tc.captions.length - 1; i >= 0; i--) {
        tc.captions[i].age += dt;
        if (tc.captions[i].age >= tc.captions[i].life) tc.captions.splice(i, 1);
      }

      if (tc.timer >= tc.nextAmbientAt && tc.timer < 22.6) {
        let idx = Math.floor(Math.random() * AMBIENT_TEXTS.length);
        if (idx === tc.lastAmbIdx) idx = (idx + 1) % AMBIENT_TEXTS.length;
        tc.lastAmbIdx = idx;
        this._spawnTrainCaption(AMBIENT_TEXTS[idx], false);
        tc.nextAmbientAt = tc.timer + 1.85 + Math.random() * 0.65;
      }

      for (let i = 0; i < IMPACT_TIMES.length; i++) {
        if (!tc.impactsFired[i] && tc.timer >= IMPACT_TIMES[i]) {
          tc.impactsFired[i] = true;
          this._playTrainCrashSound(cfg.impactSoundId, 0, false);
          tc.shakeIntensity = 20;
          let txtIdx = Math.floor(Math.random() * IMPACT_TEXTS.length);
          if (txtIdx === tc.lastImpactIdx) txtIdx = (txtIdx + 1) % IMPACT_TEXTS.length;
          tc.lastImpactIdx = txtIdx;
          this._spawnTrainCaption(IMPACT_TEXTS[txtIdx], true);
        }
      }

      if (tc.timer >= 24.0) {
        tc.progress = 0.85;
        this._playTrainCrashSound(cfg.impactSoundId, 0, false);
        this._playTrainCrashSound(cfg.derailSoundId, 0, false);
        if (tc.ambientHowl) {
          const amb = tc.ambientHowl;
          tc.ambientHowl = null;
          try {
            const v = Number(amb.volume?.() ?? 1);
            amb.fade(v, 0, 120);
          } catch (_) {}
          setTimeout(() => {
            tc.activeHowls.delete(amb);
            try { amb.stop(); amb.unload(); } catch (_) {}
          }, 140);
        }
        this._shatterTrainCrashUI();
        tc.shakeIntensity = 26;
        tc.uiAlpha = 0;
        tc.phase = 'crash_hold';
        tc.timer = 0;
      }
      return;
    }

    if (tc.phase === 'crash_hold') {
      const hLimit = (tc.refH || this.cv?.height || 720) + 150;
      for (let i = tc.shards.length - 1; i >= 0; i--) {
        const s = tc.shards[i];
        s.vy += 1250 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.xOff = (s.xOff || 0) + s.vx * dt;
        s.yOff = (s.yOff || 0) + s.vy * dt;
        s.rot += s.va * dt;
        if (s.y > hLimit) tc.shards.splice(i, 1);
      }

      if (tc.timer >= 6.0) {
        tc.shards = [];
        tc.phase = 'iris_open';
        tc.fadeAlpha = 0;
        this.transition.active = true;
        this.transition.phase = 'opening';
        this.transition.color = '#15171e';
        this.transition.maxRadius = Math.hypot(this.cv.width, this.cv.height) * 0.75;
        this.transition.radius = 0;
        this.transition.targetLevelName = tc.targetLevelName;
        this._performLevelSwitch(tc.targetLevelName, false, true, 0.85);
        this.thoughtState.suppress = false;
        this.thoughtState.alpha = 0;
      }
    }
  },

  drawTrainCrash(c, cv) {
    const tc = this.trainCrash;
    if (!tc.active || tc.phase === 'iris_open') return;
    const BG_COL = '#15171e';
    const BAR_COL = '#8f2419';
    const refW = tc.refW || 1280;
    const refH = tc.refH || 720;
    const uiScale = Math.max(0.45, Math.min(1.6, Math.min(cv.width / refW, cv.height / refH)));

    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);

    if (tc.fadeAlpha > 0.001) {
      c.save();
      c.globalAlpha = Math.max(0, Math.min(1, tc.fadeAlpha));
      c.fillStyle = BG_COL;
      c.fillRect(0, 0, cv.width, cv.height);
      c.restore();
    }

    if (tc.phase !== 'ride' && tc.phase !== 'crash_hold') {
      c.restore();
      return;
    }

    let jx = 0, jy = 0;
    if (tc.shakeIntensity > 0.1) {
      jx = (Math.random() - 0.5) * 2 * tc.shakeIntensity * uiScale;
      jy = (Math.random() - 0.5) * 2 * tc.shakeIntensity * uiScale;
    } else if (tc.phase === 'ride' && tc.uiAlpha > 0.5) {
      jx = Math.sin(tc.shakeTime * 37) * 0.45 * uiScale;
      jy = Math.cos(tc.shakeTime * 43) * 0.45 * uiScale;
    }

    c.translate(jx, jy);

    if (tc.phase === 'ride') {
      for (let i = 0; i < tc.captions.length; i++) {
        const cap = tc.captions[i];
        let a = 1;
        let sc = 1;
        if (cap.age < 0.14) {
          const p = cap.age / 0.14;
          a = p;
          sc = 0.8 + 0.24 * Math.sin(p * Math.PI * 0.65);
        } else if (cap.age > cap.life - 0.35) {
          a = Math.max(0, (cap.life - cap.age) / 0.35);
        }
        const drawX = cap.nx !== undefined ? (cap.nx * cv.width) : cap.x;
        const drawY = cap.ny !== undefined ? (cap.ny * cv.height) : cap.y;
        const fontPx = Math.max(10, Math.round((cap.isImpact ? 32 : 20) * uiScale));
        c.save();
        c.translate(drawX, drawY);
        c.rotate(cap.angle);
        c.scale(sc, sc);
        c.globalAlpha = Math.max(0, Math.min(1, a));
        c.font = cap.isImpact
          ? `900 ${fontPx}px "Montserrat", "Inter", sans-serif`
          : `700 ${fontPx}px "Montserrat", "Inter", sans-serif`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillStyle = '#ffffff';
        c.fillText(cap.text, 0, 0);
        c.restore();
      }

      if (tc.uiAlpha > 0.005) {
        const barH = Math.max(4, Math.round(7 * uiScale));
        const barY = cv.height - barH;
        const fillW = Math.round(cv.width * Math.max(0, Math.min(0.85, tc.progress)));
        const lblPx = Math.max(10, Math.round(15 * uiScale));
        const lblPadX = Math.max(8, Math.round(14 * uiScale));
        const lblGapY = Math.max(4, Math.round(6 * uiScale));

        c.save();
        c.globalAlpha = Math.max(0, Math.min(1, tc.uiAlpha));

        c.fillStyle = 'rgba(255, 255, 255, 0.05)';
        c.fillRect(0, barY, cv.width, barH);
        if (fillW > 0) {
          c.fillStyle = BAR_COL;
          c.fillRect(0, barY, fillW, barH);
        }

        c.font = `italic ${lblPx}px Inter, "Segoe UI", sans-serif`;
        c.textAlign = 'left';
        c.textBaseline = 'bottom';
        c.fillStyle = '#9ca3af';
        c.fillText('Держим путь на станцию...', lblPadX, barY - lblGapY);
        c.restore();
      }
    }

    if (tc.shards.length > 0) {
      for (let i = 0; i < tc.shards.length; i++) {
        const s = tc.shards[i];
        const drawX = (s.nx !== undefined ? s.nx * cv.width + (s.xOff || 0) * uiScale : s.x);
        const drawY = (s.dyBottom !== undefined)
          ? (cv.height - s.dyBottom * uiScale + (s.yOff || 0) * uiScale)
          : (s.ny !== undefined ? s.ny * cv.height + (s.yOff || 0) * uiScale : s.y);
        c.save();
        c.translate(drawX, drawY);
        c.rotate(s.rot);
        c.globalAlpha = Math.max(0, Math.min(1, s.alpha));
        if (s.kind === 'rect') {
          const rw = s.nw !== undefined ? s.nw * cv.width : s.w;
          const rh = Math.max(4, Math.round(s.h * uiScale));
          c.fillStyle = s.color;
          c.fillRect(-rw * 0.5, -rh * 0.5, rw, rh);
        } else {
          if (s.baseFontPx) {
            const px = Math.max(9, Math.round(s.baseFontPx * uiScale));
            c.font = `${s.fontItalic ? 'italic ' : ''}${s.fontWeight || '700'} ${px}px ${s.fontFamily || '"Montserrat", "Inter", sans-serif'}`;
          } else {
            c.font = s.font;
          }
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = s.color;
          c.fillText(s.text, 0, 0);
        }
        c.restore();
      }
    }

    c.restore();
  },

  _sofaSeatWorld(sofa, seatIdx = 1, extraLx = 0, extraLy = 0) {
    const w = Math.max(12, Math.abs(sofa.w || 34));
    const h = Math.max(18, Math.abs(sofa.h || 76));
    const fx = sofa.flipX ? -1 : 1, fy = sofa.flipY ? -1 : 1;
    const seatOffsets = [-h * (21 / 76), 0, h * (21 / 76)];
    const idx = Math.max(0, Math.min(2, seatIdx | 0));
    const lx = fx * (w * (4 / 34)) + (Number(extraLx) || 0);
    const ly = fy * seatOffsets[idx] + (Number(extraLy) || 0);
    const pos = this._ladderLocalToWorld(sofa, lx, ly);
    const angle = ((sofa.rotation || 0) * Math.PI / 180) + (sofa.flipX ? Math.PI : 0);
    return { x: pos.x, y: pos.y, angle };
  },

  _findSofaPrompt(p, sc) {
    const sofas = sc.sofas;
    if (!sofas || !sofas.length) return null;
    const now = performance.now();
    let best = null, minDSq = Infinity;
    for (let i = 0; i < sofas.length; i++) {
      const sf = sofas[i];
      if (sf.visible === false || sf.prompt?.enabled === false) continue;
      if (sf.progressionBased && (p._sofaCooldowns?.[sf.id] || 0) > now) continue;
      const maxDist = sf.prompt?.maxDistance || 52;
      const maxSq = maxDist * maxDist;
      let bestSeat = 1, seatDSq = Infinity;
      for (let si = 0; si < 3; si++) {
        const sw = this._sofaSeatWorld(sf, si);
        const dx = sw.x - p.x, dy = sw.y - p.y;
        const dSq = dx * dx + dy * dy;
        if (dSq < seatDSq) { seatDSq = dSq; bestSeat = si; }
      }
      if (seatDSq <= maxSq && seatDSq < minDSq) {
        minDSq = seatDSq;
        const offX = Number(sf.prompt?.offsetX) || 0;
        const offY = Number(sf.prompt?.offsetY) || 0;
        const promptPos = this._sofaSeatWorld(sf, bestSeat, offX, offY);
        best = { sofa: sf, seatIdx: bestSeat, x: promptPos.x, y: promptPos.y, dSq: seatDSq };
      }
    }
    return best;
  },

  _dismountSofa(p, activeSofa) {
    const prevSeatIdx = p.sofaSeatIdx ?? 1;
    if (activeSofa?.progressionBased) {
      if (!p._sofaCooldowns) p._sofaCooldowns = {};
      p._sofaCooldowns[activeSofa.id] = performance.now() + 5000;
    }
    p._sofaSitElapsed = 0;
    p.sofaId = null;
    p.sofaPromptInfo = null;
    p.vx = 0;
    p.vy = 0;
    p.grounded = false;
    p.coyoteTimer = 0;
    p.jumpBufferTimer = 0;
    p._prevGrounded = false;
    p._prevJumpDown = true;

    if (activeSofa) {
      const w = Math.max(12, Math.abs(activeSofa.w || 34));
      const h = Math.max(18, Math.abs(activeSofa.h || 76));
      const fx = activeSofa.flipX ? -1 : 1, fy = activeSofa.flipY ? -1 : 1;
      const seatOffsets = [-h * (24 / 76), 0, h * (24 / 76)];
      const seatY = fy * seatOffsets[Math.max(0, Math.min(2, prevSeatIdx | 0))];
      const frontDist = w * 0.5 + p.r + 4;
      const cands = [
        this._ladderLocalToWorld(activeSofa, fx * frontDist, seatY),
        { x: p._sofaPrevX, y: p._sofaPrevY },
        this._ladderLocalToWorld(activeSofa, fx * (frontDist + 8), 0),
        this._ladderLocalToWorld(activeSofa, -fx * frontDist, seatY),
        this._ladderLocalToWorld(activeSofa, 0, -h * 0.5 - p.r - 4),
        this._ladderLocalToWorld(activeSofa, 0, h * 0.5 + p.r + 4)
      ];
      let placed = false;
      for (let ci = 0; ci < cands.length && !placed; ci++) {
        const cnd = cands[ci];
        if (cnd && Number.isFinite(cnd.x) && Number.isFinite(cnd.y) && !this.collides(cnd.x, cnd.y, p.r)) {
          p.x = cnd.x;
          p.y = cnd.y;
          placed = true;
        }
      }
    }
    this.resolveObstaclePenetration();
    this.checkTouchTriggers();
  },

  _sitOnSofa(sf, seatIdx = 1) {
    const p = this.play;
    p._sofaPrevX = p.x;
    p._sofaPrevY = p.y;
    p._sofaPrevAngle = p.angle;
    p._sofaSitElapsed = 0;
    if (!p._sofaCooldowns) p._sofaCooldowns = {};
    const seat = this._sofaSeatWorld(sf, seatIdx);
    p.sofaId = sf.id;
    p.sofaSeatIdx = seatIdx;
    p.x = seat.x;
    p.y = seat.y;
    p.angle = seat.angle;
    p.targetAngle = seat.angle;
    p.facing = Math.cos(p.angle) < -0.01 ? -1 : 1;
    p.vx = 0;
    p.vy = 0;
    p.grounded = true;
    p._prevGrounded = true;
    p.coyoteTimer = 0;
    p.jumpBufferTimer = 0;
    p._squashX = 1;
    p._squashY = 1;
    p._lean = 0;
    p._bobPhase = 0;
    p._bobAmp = 0;
    p._movingSide = false;
    const baseStand = sf.prompt?.standText || 'Stand up';
    p.sofaPromptInfo = {
      sofa: sf,
      x: p.x,
      y: p.y,
      screenOffsetY: 'abovePlayer',
      actionText: sf.progressionBased ? `${baseStand} · 60s` : baseStand,
      objectText: sf.prompt?.objectText || '',
      keyCode: 'Space',
      holdDuration: 0
    };
    sf._onTrigger?.();
  },

  _findLadderPrompt(p, sc) {
    const ladders = sc.ladders;
    if (!ladders || !ladders.length) return null;
    let best = null, minDSq = Infinity;
    for (let i = 0; i < ladders.length; i++) {
      const ld = ladders[i];
      const hw = Math.max(8, (ld.w || 28) * 0.5);
      const hh = Math.max(8, (ld.h || 96) * 0.5);
      const loc = this._ladderWorldToLocal(ld, p.x, p.y);
      if (Math.abs(loc.x) > hw + 14) continue;
      const topLy = -hh, botLy = hh;
      const dyTop = Math.abs(loc.y - topLy);
      const dyBot = Math.abs(loc.y - botLy);
      const reachY = Math.max(24, p.r + 14);
      const nearTop = dyTop <= reachY;
      const nearBot = dyBot <= reachY;
      if (!nearTop && !nearBot) continue;
      const edge = (nearTop && (!nearBot || dyTop <= dyBot)) ? 'top' : 'bottom';
      const anchorLy = edge === 'top' ? topLy : botLy;
      const anchorW = this._ladderLocalToWorld(ld, 0, anchorLy);
      const dx = anchorW.x - p.x, dy = anchorW.y - p.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < minDSq) {
        minDSq = dSq;
        best = { ladder: ld, edge, x: anchorW.x, y: anchorW.y - (edge === 'top' ? 12 : 18), dSq };
      }
    }
    return best;
  },

  _findClosestPrompt(p, sc, isSeated = false) {
    const prompts = sc?.prompts, byId = sc?.byId;
    if (!prompts || !prompts.length) return null;
    const viewerId = (typeof Coop !== 'undefined' && Coop.active) ? Coop.getContextPlayerId() : 'host';
    let closest = null, minDSq = Infinity, bestX = 0, bestY = 0;
    for (let i = 0; i < prompts.length; i++) {
      const prObj = prompts[i];
      if (prObj.prompt?.enabled === false) continue;
      if (typeof Coop !== 'undefined' && Coop.active && Coop.isPromptDisabledForPlayer(prObj.id, viewerId)) continue;
      if (prObj.prompt?.allowSofas && !isSeated) continue;
      const rawPar = (prObj.type === 'prompt' && prObj.parent) ? byId.get(prObj.parent) : null;
      const parent = (rawPar && rawPar.type !== 'folder' && rawPar.type !== 'tweakGroup' && rawPar.type !== 'teleportTrigger') ? rawPar : null;
      const tx = parent ? parent.x + (prObj.prompt.offsetX ?? 0) : prObj.x;
      const ty = parent ? parent.y + (prObj.prompt.offsetY ?? -30) : prObj.y;
      const dx = tx - p.x, dy = ty - p.y;
      const maxDist = prObj.prompt.maxDistance || 75;
      const dSq = dx * dx + dy * dy;
      if (dSq <= maxDist * maxDist && dSq < minDSq) {
        minDSq = dSq;
        closest = prObj;
        bestX = tx;
        bestY = ty;
      }
    }
    return closest ? { promptObj: closest, dSq: minDSq, x: bestX, y: bestY } : null;
  },

  updatePrompts(dt, ePressed = false, passive = false) {
    if (this.transition.active) {
      if (this.play) {
        this.play.activePromptObj = null;
        this.play.promptHoldTimer = 0;
        this.play.ladderPromptInfo = null;
        this.play.sofaPromptInfo = null;
      }
      return;
    }
    const p = this.play, sc = this.scene(), byId = sc.byId;

    if (p.sofaId) {
      const activeSofa = byId.get(p.sofaId);
      p.ladderPromptInfo = null;
      p.sofaPromptInfo = activeSofa ? {
        sofa: activeSofa,
        x: p.x,
        y: p.y,
        screenOffsetY: 'abovePlayer',
        actionText: activeSofa.prompt?.standText || 'Stand up',
        objectText: activeSofa.prompt?.objectText || '',
        keyCode: 'Space',
        holdDuration: 0
      } : null;

      const seatedCand = this._findClosestPrompt(p, sc, true);
      const closest = seatedCand?.promptObj || null;
      p.activePromptObj = closest;

      if (closest && !passive) {
        const pr = closest.prompt;
        const key = (pr.keyCode || 'E').trim().toLowerCase();
        if (p.keys[key]) {
          const holdTime = pr.holdDuration || 0;
          if (holdTime <= 0) {
            this.triggerPrompt(closest);
            p.keys[key] = false;
          } else {
            p.promptHoldTimer += dt;
            if (p.promptHoldTimer >= holdTime) {
              this.triggerPrompt(closest);
              p.promptHoldTimer = 0;
              p.keys[key] = false;
            }
          }
        } else {
          p.promptHoldTimer = 0;
        }
      } else {
        p.promptHoldTimer = 0;
      }
      return;
    }

    if (p.ladderId) {
      const activeLadder = byId.get(p.ladderId);
      p.activePromptObj = null;
      p.sofaPromptInfo = null;
      p.promptHoldTimer = 0;
      p.ladderPromptInfo = activeLadder ? {
        ladder: activeLadder,
        x: p.x,
        y: p.y - p.r - 20,
        actionText: activeLadder.exitText || 'Exit',
        objectText: activeLadder.name || 'Ladder',
        keyCode: 'E'
      } : null;
      return;
    }

    const promptCand = this._findClosestPrompt(p, sc, false);
    const closest = promptCand?.promptObj || null;
    const minDSq = promptCand ? promptCand.dSq : Infinity;

    const ladCand = this._findLadderPrompt(p, sc);
    const sofaCand = this._findSofaPrompt(p, sc);

    if (ladCand && (!closest || ladCand.dSq <= minDSq) && (!sofaCand || ladCand.dSq <= sofaCand.dSq)) {
      p.activePromptObj = null;
      p.sofaPromptInfo = null;
      p.promptHoldTimer = 0;
      const ld = ladCand.ladder;
      p.ladderPromptInfo = {
        ladder: ld,
        x: ladCand.x,
        y: ladCand.y,
        actionText: ld.actionText || 'Climb',
        objectText: ld.name || 'Ladder',
        keyCode: 'E'
      };
      if (!passive && ePressed) {
        p.keys.e = false;
        const hh = Math.max(8, (ld.h || 96) * 0.5);
        const topLy = -hh, botLy = hh;
        const topClamp = topLy - p.r * 0.15;
        const botClamp = botLy - p.r * 0.85;
        const minLy = Math.min(topClamp, botClamp);
        const maxLy = Math.max(topClamp, botClamp);
        const loc = this._ladderWorldToLocal(ld, p.x, p.y);
        const startLy = ladCand.edge === 'top'
          ? Math.max(minLy, Math.min(maxLy, topLy + p.r * 0.35))
          : Math.max(minLy, Math.min(maxLy, loc.y));
        const pos = this._ladderLocalToWorld(ld, 0, startLy);
        p.ladderId = ld.id;
        p.x = pos.x;
        p.y = pos.y;
        p.vx = 0;
        p.vy = 0;
        p.grounded = false;
        p.coyoteTimer = 0;
        p.jumpBufferTimer = 0;
        p._prevGrounded = false;
        p._squashX = 1;
        p._squashY = 1;
        p._lean = 0;
        p._bobPhase = 0;
        p._bobAmp = 0;
        p._movingSide = false;
        p.ladderPromptInfo = {
          ladder: ld,
          x: p.x,
          y: p.y - p.r - 20,
          actionText: ld.exitText || 'Exit',
          objectText: ld.name || 'Ladder',
          keyCode: 'E'
        };
      }
      return;
    }

    if (sofaCand && (!closest || sofaCand.dSq <= minDSq)) {
      p.activePromptObj = null;
      p.ladderPromptInfo = null;
      const sf = sofaCand.sofa;
      const pr = sf.prompt || {};
      const key = (pr.keyCode || 'E').trim().toLowerCase();
      const holdTime = Math.max(0, Number(pr.holdDuration) || 0);
      p.sofaPromptInfo = {
        sofa: sf,
        x: sofaCand.x,
        y: sofaCand.y,
        actionText: pr.actionText || 'Sit',
        objectText: pr.objectText || '',
        keyCode: (pr.keyCode || 'E').toUpperCase(),
        holdDuration: holdTime
      };
      if (!passive && p.keys[key]) {
        if (holdTime <= 0) {
          this._sitOnSofa(sf, sofaCand.seatIdx);
          p.promptHoldTimer = 0;
          p.keys[key] = false;
        } else {
          p.promptHoldTimer += dt;
          if (p.promptHoldTimer >= holdTime) {
            this._sitOnSofa(sf, sofaCand.seatIdx);
            p.promptHoldTimer = 0;
            p.keys[key] = false;
          }
        }
      } else {
        p.promptHoldTimer = 0;
      }
      return;
    }

    p.ladderPromptInfo = null;
    p.sofaPromptInfo = null;
    p.activePromptObj = closest;

    if (closest && !passive) {
      const pr = closest.prompt;
      const key = (pr.keyCode || 'E').trim().toLowerCase();

      if (p.keys[key]) {
        const holdTime = pr.holdDuration || 0;
        if (holdTime <= 0) {
          // Моментальное срабатывание по клику
          this.triggerPrompt(closest);
          p.keys[key] = false;
        } else {
          // Удержание клавиши (заполнение синего круга)
          p.promptHoldTimer += dt;
          if (p.promptHoldTimer >= holdTime) {
            this.triggerPrompt(closest);
            p.promptHoldTimer = 0;
            p.keys[key] = false;
          }
        }
      } else {
        p.promptHoldTimer = 0;
      }
    } else {
      p.promptHoldTimer = 0;
    }
  },

 triggerPrompt(promptObj, playerOverride = null) {
    const isCoop = typeof Coop !== 'undefined' && Coop.active;
    const pid = (playerOverride && typeof playerOverride === 'object')
      ? (playerOverride.id || Coop?.activePlayerId || 'host')
      : (isCoop ? Coop.getContextPlayerId() : 'host');
    if (isCoop && Coop.isPromptLockedByOther(promptObj.id, pid)) {
      const ownerName = Coop.getPromptLockOwnerName(promptObj.id) || 'Other player';
      Coop.showThoughtFor(pid, `Занято (${ownerName})`, 1.8);
      return;
    }
    if (typeof ScriptEngine !== 'undefined' && ScriptEngine.runStats) {
      ScriptEngine.runStats.interactions = (ScriptEngine.runStats.interactions || 0) + 1;
    }
    const runTriggers = () => {
      const playerArg = isCoop ? Coop.makePlayerHandle(pid) : { id: 'host', name: 'Host', isHost: true, isLocal: true };
      // 1. Вызов пользовательских Lua-скриптов, если они есть (передаём triggering player)
      promptObj._onTrigger?.(playerArg);
      if (promptObj.parent) Level.getObject(promptObj.parent)?._onTrigger?.(playerArg);

      // 2. Прямая пара телепорта между PointA и PointB через teleportPairId (переносит ТОЛЬКО активировавшего игрока!)
      if (promptObj.type === 'teleportPoint') {
        const targetPoint = (typeof Level.getTeleportPartner === 'function')
          ? Level.getTeleportPartner(promptObj)
          : Level.data.objects.find(o => o.id !== promptObj.id && o.type === 'teleportPoint' && o.teleportPairId && o.teleportPairId === promptObj.teleportPairId);

        if (targetPoint) {
          const tp = this.play;
          tp.x = targetPoint.x;
          tp.y = targetPoint.y;
          tp.camX = targetPoint.x;
          tp.camY = targetPoint.y;
          tp.vx = 0;
          tp.vy = 0;
          tp._iceVx = 0;
          tp._iceVy = 0;

          tp.promptHoldTimer = 0;
          if (tp.keys) tp.keys[(promptObj.prompt?.keyCode || 'E').toLowerCase()] = false;

          if (typeof ScriptEngine !== 'undefined' && Level.data.audio.some(a => a.name === 'teleport')) {
            ScriptEngine.executeScript({ source: 'Audio.play("teleport", { scope = "local" })', name: 'sys' });
          }
        }
      }
    };
    if (isCoop) Coop.withContextPlayer(pid, runTriggers);
    else runTriggers();
    if (isCoop && Coop.netMode && !(playerOverride && playerOverride._fromNet) && Coop.transport?._sendRaw) {
      Coop.transport._sendRaw({
        kind: 'game',
        from: Coop.activePlayerId,
        to: '*',
        event: 'coop:prompt_trig',
        payload: {
          promptId: promptObj.id,
          playerId: pid,
          levelId: (typeof Level !== 'undefined' ? Level.data?.currentLevelId : null)
        }
      });
    }
  },

  _buildVisibleOccluders(sc, viewBounds, playing, showDev, fx) {
    const occs = this._occScratch || (this._occScratch = []);
    occs.length = 0;
    const hits = this._queryBounds(sc, viewBounds.minX, viewBounds.minY, viewBounds.maxX, viewBounds.maxY, this._occQueryScratch, false);
    for (let i = 0; i < hits.length; i++) {
      const it = hits[i], o = it.o, sortIdx = it.sortIdx;
      if (o.rotation) continue;
      if (o.opacity !== undefined && o.opacity < 0.999) continue;
      if (this._dragIds.has(o.id) || this._scriptDynamicIds.has(o.id)) continue;
      if (playing && !showDev && o.visible === false) continue;
      if (o.x + o.w * 0.5 < viewBounds.minX || o.x - o.w * 0.5 > viewBounds.maxX ||
          o.y + o.h * 0.5 < viewBounds.minY || o.y - o.h * 0.5 > viewBounds.maxY) continue;

      if (o.type === 'build') {
        const prep = getPrep(o);
        const isSide = typeof Level !== 'undefined' && Level.isSideView?.();
        const rects = isSide ? prep.opaqueSolidRects : prep.opaqueWallRects;
        if (!rects || !rects.length) continue;
        for (let j = 0; j < rects.length; j++) {
          const r = rects[j];
          if (r.w < 24 && r.h < 24) continue;
          const x0 = o.x + r.x, y0 = o.y + r.y, x1 = x0 + r.w, y1 = y0 + r.h;
          if (x1 < viewBounds.minX || x0 > viewBounds.maxX || y1 < viewBounds.minY || y0 > viewBounds.maxY) continue;
          occs.push({ sortIdx, isWall: true, x0, y0, x1, y1 });
        }
      } else if (o.type === 'sprite' && o.visible !== false) {
        const sp = Level.data.sprites[o.spriteId];
        if (!sp || (sp.vectors && sp.vectors.length)) continue;
        const bmp = typeof spriteCache !== 'undefined' ? spriteCache.get(sp.id) : null;
        if (!bmp || !bmp._isOpaqueRect) continue;
        if (o.w < 24 && o.h < 24) continue;
        occs.push({
          sortIdx, isWall: false,
          x0: o.x - o.w * 0.5, y0: o.y - o.h * 0.5,
          x1: o.x + o.w * 0.5, y1: o.y + o.h * 0.5
        });
      }
    }
    return occs;
  },

  _isOccluded(occs, sortIdx, x0, y0, x1, y1) {
    for (let i = 0; i < occs.length; i++) {
      const occ = occs[i];
      if (occ.sortIdx > sortIdx || (occ.isWall && occ.sortIdx >= sortIdx)) {
        if (x0 >= occ.x0 && x1 <= occ.x1 && y0 >= occ.y0 && y1 <= occ.y1) return true;
      }
    }
    return false;
  },

  _getBatchPlan(sc, playing, showDev) {
    const editSpriteId = (!playing && typeof SpriteEditor !== 'undefined' && SpriteEditor.active && SpriteEditor.staged) ? SpriteEditor.staged.id : null;
    const editTargetObjId = (!playing && typeof SpriteEditor !== 'undefined' && SpriteEditor.active && SpriteEditor.staged && !SpriteEditor.staged.isNew) ? SpriteEditor.staged.targetObjId : null;
    const planKey = `${sc.levelId}|${sc.ver}|${this._dragExcludeVer}|${this._scriptDynamicVer}|${playing ? 1 : 0}|${showDev ? 1 : 0}|${editSpriteId || ''}|${editTargetObjId || ''}`;
    if (this._batchPlan && this._batchPlan.key === planKey) return this._batchPlan;

    const allObjects = sc.sorted;
    const steps = [];
    const CHUNK = 512;
    let curBand = null;
    let bandSeq = 0;
    const dragIds = this._dragIds;
    const dynIds = this._scriptDynamicIds;
    const hasDyn = dynIds.size > 0;

    const addObjToGrid = (grid, cells, o, sortIdx) => {
      const rot = o.rotation || 0;
      const bw = rot ? (Math.abs(o.w) + Math.abs(o.h)) * 0.5 : Math.abs(o.w) * 0.5;
      const bh = rot ? bw : Math.abs(o.h) * 0.5;
      const gx = Math.floor(o.x / CHUNK);
      const gy = Math.floor(o.y / CHUNK);
      const k = (gx + 1048576) * 2097152 + (gy + 1048576);
      const x0 = o.x - bw, y0 = o.y - bh, x1 = o.x + bw, y1 = o.y + bh;
      let cell = grid.get(k);
      if (!cell) {
        cell = { gx, gy, keyStr: `${gx},${gy}`, minX: x0, minY: y0, maxX: x1, maxY: y1, items: [] };
        grid.set(k, cell);
        cells.push(cell);
      } else {
        if (x0 < cell.minX) cell.minX = x0;
        if (y0 < cell.minY) cell.minY = y0;
        if (x1 > cell.maxX) cell.maxX = x1;
        if (y1 > cell.maxY) cell.maxY = y1;
      }
      cell.items.push({ o, sortIdx });
    };

    for (let i = 0; i < allObjects.length; i++) {
      const o = allObjects[i];
      if (o.type === 'script' || o.type === 'teleportTrigger' || o.type === 'tweakGroup') continue;
      if (editTargetObjId && o.id === editTargetObjId) continue;
      if (playing && o.type === 'devText') continue;
      if (playing && !showDev && (o.type === 'prompt' || o.type === 'ladder' || o.visible === false)) continue;

      const t = o.type;

      const isMarker = (t === 'pointLight' || t === 'playerSpawn' || t === 'cameraTrigger' || t === 'teleportPoint' || t === 'prompt' || t === 'explosion' || t === 'fire' || t === 'notes' || t === 'ladder' || t === 'devText' || t === 'spatialAudio');
      if (isMarker) {
        if ((!playing || showDev) && !(playing && t === 'devText')) steps.push({ kind: 'marker', o, sortIdx: i });
        continue;
      }

      if (t === 'build') {
        curBand = null;
        steps.push({ kind: 'build', o, sortIdx: i });
        continue;
      }

      if (t === 'textBlock') continue;
      const isBatchableSprite = (t === 'sprite' || t === 'image');
      if ((isBatchableSprite || t === 'sofa' || t === 'fragilePlank') && o.ignoreLighting) continue;
      if ((isBatchableSprite || t === 'sofa' || t === 'fragilePlank') && (o.layer || 0) >= 999) continue;

      const rot = o.rotation || 0;
      const bw = rot ? (Math.abs(o.w) + Math.abs(o.h)) * 0.5 : Math.abs(o.w) * 0.5;
      const bh = rot ? bw : Math.abs(o.h) * 0.5;
      const isOversized = Math.max(bw, bh) > 192;

      const isDynamic = dragIds.has(o.id) ||
        (hasDyn && dynIds.has(o.id)) ||
        (editSpriteId && o.spriteId === editSpriteId) ||
        (playing && ScriptEngine.shakingObjects.has(o.id));

      if (!isDynamic && o.opacity !== undefined && o.opacity <= 0.004) continue;

      if (isDynamic || isOversized) {
        curBand = null;
        steps.push({ kind: 'obj', o, sortIdx: i });
        continue;
      }

      if (isBatchableSprite) {
        if (!curBand) {
          curBand = { kind: 'band', id: `p1_${bandSeq++}`, grid: new Map(), cells: [], count: 0 };
          steps.push(curBand);
        }
        addObjToGrid(curBand.grid, curBand.cells, o, i);
        curBand.count++;
      } else {
        curBand = null;
        steps.push({ kind: 'obj', o, sortIdx: i });
      }
    }

    const unlit = sc.unlit;
    let unlitGrid = null;
    let unlitCells = null;
    let unlitDirect = null;
    let unlitBatchCount = 0;
    for (let i = 0; i < unlit.length; i++) {
      const o = unlit[i];
      if (editTargetObjId && o.id === editTargetObjId) continue;
      if (playing && !showDev && o.visible === false) continue;
      const rot = o.rotation || 0;
      const bw = rot ? (Math.abs(o.w) + Math.abs(o.h)) * 0.5 : Math.abs(o.w) * 0.5;
      const bh = rot ? bw : Math.abs(o.h) * 0.5;
      const isOversized = Math.max(bw, bh) > 192;
      const isDynamic = dragIds.has(o.id) ||
        (hasDyn && dynIds.has(o.id)) ||
        (editSpriteId && o.spriteId === editSpriteId) ||
        (playing && ScriptEngine.shakingObjects.has(o.id));
      if (!isDynamic && o.opacity !== undefined && o.opacity <= 0.004) continue;
      if (!isDynamic && !isOversized && (o.type === 'sprite' || o.type === 'image')) {
        if (!unlitGrid) { unlitGrid = new Map(); unlitCells = []; }
        addObjToGrid(unlitGrid, unlitCells, o, sc.indexMap.get(o) ?? i);
        unlitBatchCount++;
      } else {
        if (!unlitDirect) unlitDirect = [];
        unlitDirect.push(o);
      }
    }

    return this._batchPlan = { key: planKey, steps, unlitGrid, unlitCells, unlitDirect, unlitBatchCount };
  },

  _computeChunkSig(items, fx, playing, v) {
    let sig = fx ? `${FX._lightsVer || 0}|${v.shadows}|${v.shadowDist}|${v.shadowBlur}|` : 'U|';
    sig += playing ? 'P|' : 'E|';
    for (let i = 0; i < items.length; i++) {
      const o = items[i].o;
      let assetState = '';
      if (o.type === 'image') assetState = ImageStore.get(o.imageId) ? '1' : '0';
      else if (o.type === 'sign') assetState = `${o.text || ''}|${o.arrow || ''}|${o.scribble ? 1 : 0}`;
      else if (o.type === 'sprite') {
        const sp = Level.data.sprites[o.spriteId];
        assetState = sp ? `${sp.w}x${sp.h}:${sp.vectors?.length || 0}:${sp._ver || 0}` : '0';
      }
      sig += `${o.id}:${o.x},${o.y},${o.w},${o.h},${o.rotation || 0},${o.flipX ? 1 : 0}${o.flipY ? 1 : 0},${o.opacity ?? 1},${o.visible !== false ? 1 : 0},${o.castShadow !== false ? 1 : 0},${o.spriteId || ''},${o.imageId || ''},${assetState};`;
    }
    return sig;
  },

  _drawBatchGrid(c, grid, cells, bandId, viewBounds, zoom, fx, fxLights, playing, showDev, sc, occs, v) {
    const CHUNK = 512;
    const baseTierScale = zoom <= 0.65 ? 1 : (zoom <= 2.2 ? 2 : 4);
    const shadowPad = fx && v.shadows > 0 ? Math.ceil((v.shadowDist || 5) * 1.5 + (v.shadowBlur || 7) * 2 + 6) : 2;
    const bleedMargin = 200 + shadowPad;
    const gx0 = Math.floor((viewBounds.minX - bleedMargin) / CHUNK);
    const gx1 = Math.floor((viewBounds.maxX + bleedMargin) / CHUNK);
    const gy0 = Math.floor((viewBounds.minY - bleedMargin) / CHUNK);
    const gy1 = Math.floor((viewBounds.maxY + bleedMargin) / CHUNK);
    const checkedVer = `${sc.levelId}|${sc.ver}|${this._dragExcludeVer}|${this._scriptDynamicVer}|${fx ? (FX._lightPosVer || 0) : 0}|${fx ? `${v.shadows}|${v.shadowDist}|${v.shadowBlur}` : ''}|${playing ? 1 : 0}|${showDev ? 1 : 0}|${bandId}`;

    const prevSmooth = c.imageSmoothingEnabled;
    const prevQuality = 'imageSmoothingQuality' in c ? c.imageSmoothingQuality : undefined;
    if ('imageSmoothingQuality' in c) c.imageSmoothingQuality = zoom < 0.75 ? 'medium' : 'high';

    const maxViewCells = (gx1 - gx0 + 1) * (gy1 - gy0 + 1);
    const useCellsIter = !!(cells && cells.length <= maxViewCells);
    const isZoomingNow = typeof FX !== 'undefined' && FX.isZooming && FX.isZooming();

    const renderCell = (cl) => {
      const items = cl && cl.items;
      if (!items || !items.length) return;
      if (cl.maxX + shadowPad < viewBounds.minX || cl.minX - shadowPad > viewBounds.maxX ||
          cl.maxY + shadowPad < viewBounds.minY || cl.minY - shadowPad > viewBounds.maxY) return;

      let hasSmooth = false;
      for (let i = 0; i < items.length; i++) {
        const o = items[i].o;
        if (o.type === 'image' || o.type === 'sign' || (o.type === 'sprite' && Level.data.sprites[o.spriteId]?.vectors?.length > 0)) {
          hasSmooth = true;
          break;
        }
      }
      const bx0 = Math.floor(cl.minX - shadowPad - 4);
      const by0 = Math.floor(cl.minY - shadowPad - 4);
      const bx1 = Math.ceil(cl.maxX + shadowPad + 4);
      const by1 = Math.ceil(cl.maxY + shadowPad + 4);
      const bwW = Math.max(1, bx1 - bx0);
      const bwH = Math.max(1, by1 - by0);
      const isMobileMem = !!(this._isTouchDevice && this._isTouchDevice());
      const maxDim = isMobileMem ? 1536 : 4096;
      let tierScale = hasSmooth
        ? (isMobileMem ? (zoom <= 1.2 ? 1 : 2) : (zoom <= 1.5 ? 2 : (zoom <= 3.5 ? 4 : (zoom <= 7.5 ? 8 : 16))))
        : (isMobileMem ? Math.min(2, baseTierScale) : baseTierScale);
      while (tierScale > 1 && (Math.max(bwW, bwH) * tierScale > maxDim || (bwW * tierScale) * (bwH * tierScale) > (isMobileMem ? 2097152 : 16777216))) {
        tierScale >>= 1;
      }

      const cellKey = cl.keyStr || `${cl.gx},${cl.gy}`;
      const cacheKey = `${sc.levelId}|${bandId}|${cellKey}|s${tierScale}|${fx ? 'L' : 'U'}`;
      let entry = this._chunkBitmaps.get(cacheKey);
      if (!entry && isZoomingNow && tierScale !== 2) {
        const fallbackKey = `${sc.levelId}|${bandId}|${cellKey}|s2|${fx ? 'L' : 'U'}`;
        const fb = this._chunkBitmaps.get(fallbackKey);
        if (fb && fb.checkedVer === checkedVer) {
          c.imageSmoothingEnabled = hasSmooth && zoom >= 0.75;
          c.drawImage(fb.cv, fb.x0, fb.y0, fb.bw, fb.bh);
          return;
        }
      }
      if (entry) {
        this._chunkBitmaps.delete(cacheKey);
        this._chunkBitmaps.set(cacheKey, entry);
      }

      if (!entry || entry.checkedVer !== checkedVer) {
        const itemSig = this._computeChunkSig(items, fx, playing, v);
        if (entry && entry.itemSig === itemSig) {
          entry.checkedVer = checkedVer;
        } else {
          const pxW = Math.max(1, Math.round(bwW * tierScale));
          const pxH = Math.max(1, Math.round(bwH * tierScale));
          let cv = entry ? entry.cv : this._getChunkCanvas(pxW, pxH);
          if (cv.width !== pxW || cv.height !== pxH) { cv.width = pxW; cv.height = pxH; }
          const cx = cv.getContext('2d');
          if (!cx) {
            // Mobile Safari canvas memory limit fallback: draw items directly without caching
            if (!entry) { cv.width = 0; cv.height = 0; }
            for (let i = 0; i < items.length; i++) {
              const o = items[i].o;
              if (o.type === 'sign') {
                this.drawSignObject(c, o, zoom, true);
              } else {
                c.save();
                if (fx && o.castShadow !== false) FX.applyShadow(c, o, zoom, fxLights);
                this.drawSpriteObject(c, o, zoom, true);
                c.restore();
              }
            }
            return;
          }
          cx.setTransform(1, 0, 0, 1, 0, 0);
          cx.clearRect(0, 0, pxW, pxH);
          cx.save();
          cx.scale(tierScale, tierScale);
          cx.translate(-bx0, -by0);
          cx.imageSmoothingEnabled = false;

          for (let i = 0; i < items.length; i++) {
            const it = items[i], o = it.o;
            if (o.type === 'sign') {
              this.drawSignObject(cx, o, tierScale, true);
            } else {
              cx.save();
              if (fx && o.castShadow !== false) FX.applyShadow(cx, o, tierScale, fxLights);
              this.drawSpriteObject(cx, o, tierScale, true);
              cx.restore();
            }
          }
          cx.restore();

          if (!entry) {
            const maxChunks = isMobileMem ? 56 : 384;
            while (this._chunkBitmaps.size >= maxChunks) {
              const oldestKey = this._chunkBitmaps.keys().next().value;
              const oldest = this._chunkBitmaps.get(oldestKey);
              if (oldest && oldest.cv) this._releaseChunkCanvas(oldest.cv);
              this._chunkBitmaps.delete(oldestKey);
            }
            entry = { cv, x0: bx0, y0: by0, bw: bwW, bh: bwH, itemSig, checkedVer };
            this._chunkBitmaps.set(cacheKey, entry);
          } else {
            entry.x0 = bx0; entry.y0 = by0; entry.bw = bwW; entry.bh = bwH;
            entry.itemSig = itemSig;
            entry.checkedVer = checkedVer;
          }
        }
      }
      c.imageSmoothingEnabled = hasSmooth;
      c.drawImage(entry.cv, entry.x0, entry.y0, entry.bw, entry.bh);
    };

    if (useCellsIter) {
      for (let i = 0; i < cells.length; i++) renderCell(cells[i]);
    } else {
      for (let gy = gy0; gy <= gy1; gy++) {
        const rowBase = gy + 1048576;
        for (let gx = gx0; gx <= gx1; gx++) {
          const cl = grid.get((gx + 1048576) * 2097152 + rowBase);
          if (cl) renderCell(cl);
        }
      }
    }
    c.imageSmoothingEnabled = prevSmooth;
    if (prevQuality !== undefined) c.imageSmoothingQuality = prevQuality;
  },

  _strokeComplexOverlay(c, o) {
    const entry = this._getComplexEntry(o);
    const prims = entry && entry.prims;
    if (!prims || !prims.length) {
      c.strokeRect(-o.w * 0.5, -o.h * 0.5, o.w, o.h);
      return;
    }
    if (typeof Path2D !== 'undefined') {
      let path = entry.path;
      if (!path) {
        path = new Path2D();
        for (let k = 0; k < prims.length; k++) {
          const p = prims[k];
          if (p.kind === 'box') {
            path.rect(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0);
          } else if (p.kind === 'poly') {
            const pts = p.pts;
            if (pts.length >= 3) {
              path.moveTo(pts[0].x, pts[0].y);
              for (let m = 1; m < pts.length; m++) path.lineTo(pts[m].x, pts[m].y);
              path.closePath();
            }
          } else if (p.kind === 'ellipse') {
            path.moveTo(p.cx + p.rx * Math.cos(p.rot), p.cy + p.rx * Math.sin(p.rot));
            path.ellipse(p.cx, p.cy, Math.max(0.5, p.rx), Math.max(0.5, p.ry), p.rot, 0, Math.PI * 2);
          }
        }
        entry.path = path;
      }
      c.stroke(path);
      return;
    }
    c.beginPath();
    for (let k = 0; k < prims.length; k++) {
      const p = prims[k];
      if (p.kind === 'box') {
        c.rect(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0);
      } else if (p.kind === 'poly') {
        const pts = p.pts;
        if (pts.length >= 3) {
          c.moveTo(pts[0].x, pts[0].y);
          for (let m = 1; m < pts.length; m++) c.lineTo(pts[m].x, pts[m].y);
          c.closePath();
        }
      } else if (p.kind === 'ellipse') {
        c.moveTo(p.cx + p.rx * Math.cos(p.rot), p.cy + p.rx * Math.sin(p.rot));
        c.ellipse(p.cx, p.cy, Math.max(0.5, p.rx), Math.max(0.5, p.ry), p.rot, 0, Math.PI * 2);
      }
    }
    c.stroke();
  },

  _drawEditorOverlaysBatched(c, sc, viewBounds, zoom, occs) {
    const z = 1 / zoom;
    const DEG2RAD = Math.PI / 180;
    const alignedSimple = this._alignedSimpleScratch || (this._alignedSimpleScratch = []);
    const rotSimple = this._rotSolidScratch || (this._rotSolidScratch = []);
    const waterIgnores = this._waterIgnoreOvScratch || (this._waterIgnoreOvScratch = []);
    const complexSolids = this._complexSolidScratch || (this._complexSolidScratch = []);
    const alignedLocked = this._alignedLockedScratch || (this._alignedLockedScratch = []);
    const rotLocked = this._rotLockedScratch || (this._rotLockedScratch = []);
    alignedSimple.length = 0;
    rotSimple.length = 0;
    waterIgnores.length = 0;
    complexSolids.length = 0;
    alignedLocked.length = 0;
    rotLocked.length = 0;

    // 1. Query ONLY objects inside the visible viewport once (O(visible))
    const vis = this._queryBounds(sc, viewBounds.minX - 16, viewBounds.minY - 16, viewBounds.maxX + 16, viewBounds.maxY + 16, this._ovScratch, false);
    for (let i = 0; i < vis.length; i++) {
      const o = vis[i].o;
      const t = o.type;
      if (t !== 'sprite' && t !== 'image' && t !== 'sign' && t !== 'sofa' && t !== 'fragilePlank') continue;
      const cm = Level.getCollisionMode(o);
      if (cm === 'none' && !o.locked) continue;
      const rot = o.rotation || 0;
      const bw = rot ? (Math.abs(o.w) + Math.abs(o.h)) * 0.5 : Math.abs(o.w) * 0.5;
      const bh = rot ? bw : Math.abs(o.h) * 0.5;
      if (o.x + bw < viewBounds.minX || o.x - bw > viewBounds.maxX || o.y + bh < viewBounds.minY || o.y - bh > viewBounds.maxY) continue;
      if (cm === 'complex') {
        complexSolids.push(o);
      } else if (cm === 'simple' && (t === 'sprite' || t === 'image' || t === 'sofa' || t === 'fragilePlank')) {
        if (rot) rotSimple.push(o);
        else alignedSimple.push(o);
      } else if (cm === 'waterIgnore') {
        waterIgnores.push(o);
      }
      if (o.locked) {
        if (rot) rotLocked.push(o);
        else alignedLocked.push(o);
      }
    }

    // 2. Light rings (sc.lights only)
    const lights = sc.lights;
    if (lights && lights.length) {
      let started = false;
      for (let i = 0; i < lights.length; i++) {
        const o = lights[i], L = o.light;
        if (!L || L.radius <= 0) continue;
        const r = L.radius;
        if (o.x + r < viewBounds.minX || o.x - r > viewBounds.maxX || o.y + r < viewBounds.minY || o.y - r > viewBounds.maxY) continue;
        if (!started) {
          c.save();
          c.strokeStyle = 'rgba(255,220,120,0.35)';
          c.lineWidth = z;
          c.setLineDash([4 * z, 4 * z]);
          c.beginPath();
          started = true;
        }
        c.moveTo(o.x + r, o.y);
        c.arc(o.x, o.y, r, 0, Math.PI * 2);
      }
      if (started) { c.stroke(); c.restore(); }
    }

    if (alignedLocked.length || rotLocked.length) {
      c.save();
      c.fillStyle = 'rgba(0,0,0,0.28)';
      if (alignedLocked.length) {
        c.beginPath();
        for (let i = 0; i < alignedLocked.length; i++) {
          const o = alignedLocked[i];
          c.rect(o.x - o.w * 0.5, o.y - o.h * 0.5, o.w, o.h);
        }
        c.fill();
      }
      for (let i = 0; i < rotLocked.length; i++) {
        const o = rotLocked[i];
        c.save();
        c.translate(o.x, o.y); c.rotate((o.rotation || 0) * DEG2RAD);
        c.fillRect(-o.w * 0.5, -o.h * 0.5, o.w, o.h);
        c.restore();
      }
      c.restore();
    }

    if (alignedSimple.length || rotSimple.length) {
      c.save();
      c.strokeStyle = 'rgba(255,90,90,0.85)';
      c.lineWidth = 1.5 * z;
      c.setLineDash([4 * z, 3 * z]);
      if (alignedSimple.length) {
        c.beginPath();
        for (let i = 0; i < alignedSimple.length; i++) {
          const o = alignedSimple[i];
          c.rect(o.x - o.w * 0.5, o.y - o.h * 0.5, o.w, o.h);
        }
        c.stroke();
      }
      for (let i = 0; i < rotSimple.length; i++) {
        const o = rotSimple[i];
        c.save();
        c.translate(o.x, o.y); c.rotate((o.rotation || 0) * DEG2RAD);
        c.strokeRect(-o.w * 0.5, -o.h * 0.5, o.w, o.h);
        c.restore();
      }
      c.restore();
    }

    if (complexSolids.length) {
      c.save();
      c.strokeStyle = 'rgba(251,146,60,0.92)';
      c.lineWidth = 1.5 * z;
      c.setLineDash([4 * z, 2.5 * z]);
      for (let i = 0; i < complexSolids.length; i++) {
        const o = complexSolids[i];
        c.save();
        c.translate(o.x, o.y);
        if (o.rotation) c.rotate(o.rotation * DEG2RAD);
        this._strokeComplexOverlay(c, o);
        c.restore();
      }
      c.restore();
    }

    if (waterIgnores.length) {
      c.save();
      c.strokeStyle = 'rgba(56,189,248,0.88)';
      c.lineWidth = 1.5 * z;
      c.setLineDash([4 * z, 3 * z]);
      for (let i = 0; i < waterIgnores.length; i++) {
        const o = waterIgnores[i];
        c.save();
        c.translate(o.x, o.y);
        if (o.rotation) c.rotate(o.rotation * DEG2RAD);
        this._strokeComplexOverlay(c, o);
        c.restore();
      }
      c.restore();
    }

    // 3. Connect paired PointA <-> PointB directly via teleportPairId (O(K), zero nested N^2 loops)
    const tps = sc.teleportPoints;
    if (tps && tps.length > 1) {
      const pairs = this._tpPairScratch || (this._tpPairScratch = new Map());
      pairs.clear();
      let started = false;
      for (let i = 0; i < tps.length; i++) {
        const pt = tps[i];
        const key = pt.teleportPairId;
        if (!key) continue;
        const first = pairs.get(key);
        if (!first) {
          pairs.set(key, pt);
        } else {
          const minX = first.x < pt.x ? first.x : pt.x;
          const maxX = first.x > pt.x ? first.x : pt.x;
          const minY = first.y < pt.y ? first.y : pt.y;
          const maxY = first.y > pt.y ? first.y : pt.y;
          if (maxX >= viewBounds.minX && minX <= viewBounds.maxX && maxY >= viewBounds.minY && minY <= viewBounds.maxY) {
            if (!started) {
              c.save();
              c.strokeStyle = 'rgba(6, 182, 212, 0.45)';
              c.lineWidth = 1.5 * z;
              c.setLineDash([5 * z, 4 * z]);
              c.beginPath();
              started = true;
            }
            c.moveTo(first.x, first.y);
            c.lineTo(pt.x, pt.y);
          }
        }
      }
      if (started) { c.stroke(); c.restore(); }
    }
  },

  render() {
    if (this.mode === 'play' && typeof Coop !== 'undefined' && (Coop.isSplitScreen ? Coop.isSplitScreen() : Coop.active) && !this._inSplitRender) {
      this._renderCoopSplit();
      return;
    }
    this._drawCalls = 0;
    this._syncDrawCallHook();
    this._countingDrawCalls = !!this.showDebugInfo;
    const c = this.c, cv = this.cv, v = Level.data.visual, playing = this.mode === 'play';
    const isStandalone = document.body.classList.contains('standalone-game-mode');
    const es = (typeof EngineSettings !== 'undefined') ? EngineSettings.get() : null;
    const forceUnlit = playing && !isStandalone && !!es?.forceUnlitPlaytest;
    const showDev = playing && !isStandalone && !!es?.showDevObjectsPlaytest;
    const showEditor = !playing && !isStandalone;
    const hideNonPlay = playing || isStandalone;
    const fx = (playing && !forceUnlit) || isStandalone || (!playing && this.shading === 'lit');
    const editTargetObjId = (showEditor && typeof SpriteEditor !== 'undefined' && SpriteEditor.active && SpriteEditor.staged && !SpriteEditor.staged.isNew) ? SpriteEditor.staged.targetObjId : null;

    const isSide = typeof Level !== 'undefined' && Level.isSideView?.();
    const bgCol = (fx || isSide || playing || isStandalone) ? (v.background || '#030305') : '#15171c';
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = bgCol;
    c.fillRect(0, 0, cv.width, cv.height);
    c.imageSmoothingEnabled = false;

    const zoom = playing ? this.play.zoom : this.cam.zoom;
    const shk = VFX.shakeOffset(zoom);
    const cx = (playing ? this.play.camX : this.cam.x) + shk.x;
    const cy = (playing ? this.play.camY : this.cam.y) + shk.y;
    FX.beginFrame(zoom);

    c.save();
    c.translate(cv.width / 2, cv.height / 2); c.scale(zoom, zoom); c.translate(-cx, -cy);
    if (showEditor) this.drawEditorGrid(c, zoom, cx, cy, bgCol);

    const sc = this.scene();
    const fxLights = (typeof FX !== 'undefined' && fx) ? sc.lights : [];
    const allObjects = sc.sorted;
    const hasShakes = playing && ScriptEngine.shakingObjects.size > 0;

    // 1. Освещаемые объекты с отсечением за экраном (Frustum + Occlusion Culling)
    const halfW = (cv.width / zoom) / 2 + 64;
    const halfH = (cv.height / zoom) / 2 + 64;
    const viewBounds = { minX: cx - halfW, maxX: cx + halfW, minY: cy - halfH, maxY: cy + halfH };
    const occs = allObjects.length >= 12 ? this._buildVisibleOccluders(sc, viewBounds, hideNonPlay, showDev, fx) : null;
    const shadowPad = fx && v.shadows > 0 ? Math.ceil((v.shadowDist || 5) * 1.5 + (v.shadowBlur || 7) * 2 + 4) : 0;
    const useBatches = allObjects.length >= 8;
    let visDirect = null;

    if (useBatches) {
      const plan = this._getBatchPlan(sc, hideNonPlay, showDev);
      const steps = plan.steps;
      for (let i = 0; i < steps.length; i++) {
        const st = steps[i];
        if (st.kind === 'band') {
          this._drawBatchGrid(c, st.grid, st.cells, st.id, viewBounds, zoom, fx, fxLights, hideNonPlay, showDev, sc, occs, v);
          continue;
        }
        if (st.kind === 'marker') {
          const o = st.o;
          const mw = Math.max(32, Math.abs(o.w || 0) * 0.5);
          const mh = Math.max(32, Math.abs(o.h || 0) * 0.5);
          if (o.x + mw < viewBounds.minX || o.x - mw > viewBounds.maxX ||
              o.y + mh < viewBounds.minY || o.y - mh > viewBounds.maxY) continue;
          this.drawMarker(c, o, showEditor);
          continue;
        }
        const o = st.o;
        if (o.opacity !== undefined && o.opacity <= 0.004) continue;
        const rot = o.rotation || 0;
        const bw = rot ? (Math.abs(o.w) + Math.abs(o.h)) * 0.5 : o.w * 0.5;
        const bh = rot ? bw : o.h * 0.5;
        if (o.x + bw < viewBounds.minX || o.x - bw > viewBounds.maxX ||
            o.y + bh < viewBounds.minY || o.y - bh > viewBounds.maxY) continue;
        const sh = hasShakes ? ScriptEngine.shakingObjects.get(o.id) : null;
        const sx = sh ? (Math.random() - 0.5) * 2 * sh.intensity : 0;
        const sy = sh ? (Math.random() - 0.5) * 2 * sh.intensity : 0;

        if (o.type === 'sprite' || o.type === 'image') {
          if (occs && occs.length) {
            const sp = (fx && o.castShadow !== false) ? shadowPad : 0;
            if (this._isOccluded(occs, st.sortIdx, o.x - bw - sp, o.y - bh - sp, o.x + bw + sp, o.y + bh + sp)) continue;
          }
          c.save();
          if (sh) c.translate(sx, sy);
          if (!(fx && o.castShadow !== false && FX.drawShadowedSprite(c, o, zoom, fxLights, this))) {
            if (fx && o.castShadow !== false) FX.applyShadow(c, o, zoom, fxLights);
            this.drawSpriteObject(c, o, zoom, showEditor);
          }
          c.restore();
        } else if (o.type === 'build') {
          if (sh) { c.save(); c.translate(sx, sy); this.drawBuildObject(c, o, fx, zoom, fxLights, viewBounds); c.restore(); }
          else this.drawBuildObject(c, o, fx, zoom, fxLights, viewBounds);
        } else if (o.type === 'sofa') {
          if (occs && occs.length) {
            const sp = (fx && o.castShadow !== false) ? shadowPad : 0;
            if (this._isOccluded(occs, st.sortIdx, o.x - bw - sp, o.y - bh - sp, o.x + bw + sp, o.y + bh + sp)) continue;
          }
          c.save();
          if (sh) c.translate(sx, sy);
          if (fx && o.castShadow !== false) FX.applyShadow(c, o, zoom, fxLights);
          this.drawSofaObject(c, o, zoom, showEditor);
          c.restore();
        } else if (o.type === 'fragilePlank') {
          if (occs && occs.length) {
            const sp = (fx && o.castShadow !== false) ? shadowPad : 0;
            if (this._isOccluded(occs, st.sortIdx, o.x - bw - sp, o.y - bh - sp, o.x + bw + sp, o.y + bh + sp)) continue;
          }
          c.save();
          if (sh) c.translate(sx, sy);
          if (fx && o.castShadow !== false && !o._broken) FX.applyShadow(c, o, zoom, fxLights);
          this.drawFragilePlankObject(c, o, zoom, showEditor);
          c.restore();
        } else if (o.type === 'sign') {
          if (occs && occs.length) {
            const sp = (fx && o.castShadow !== false) ? shadowPad : 0;
            if (this._isOccluded(occs, st.sortIdx, o.x - bw - sp, o.y - bh - sp, o.x + bw + sp, o.y + bh + sp)) continue;
          }
          if (sh) { c.save(); c.translate(sx, sy); this.drawSignObject(c, o, zoom, showEditor); c.restore(); }
          else this.drawSignObject(c, o, zoom, showEditor);
        } else if (showEditor || (showDev && o.type !== 'devText')) {
          this.drawMarker(c, o, showEditor);
        }
      }
      if (showEditor) this._drawEditorOverlaysBatched(c, sc, viewBounds, zoom, occs);
    } else {
      visDirect = this._queryBounds(sc, viewBounds.minX, viewBounds.minY, viewBounds.maxX, viewBounds.maxY, this._visScratch, true);
      for (let i = 0; i < visDirect.length; i++) {
        const it = visDirect[i], o = it.o;
        if (o.type === 'script' || o.type === 'teleportTrigger' || o.type === 'tweakGroup' || o.type === 'textBlock' || (hideNonPlay && o.type === 'devText') || (hideNonPlay && !showDev && (o.type === 'prompt' || o.type === 'ladder' || o.visible === false))) continue;
        if (o.opacity !== undefined && o.opacity <= 0.004) continue;

        const rot = o.rotation || 0;
        const bw = rot ? (Math.abs(o.w) + Math.abs(o.h)) * 0.5 : o.w * 0.5;
        const bh = rot ? bw : o.h * 0.5;
        if (o.x + bw < viewBounds.minX || o.x - bw > viewBounds.maxX ||
            o.y + bh < viewBounds.minY || o.y - bh > viewBounds.maxY) {
          continue;
        }

        if (occs && occs.length && (o.type === 'sprite' || o.type === 'image' || o.type === 'sign' || o.type === 'sofa' || o.type === 'fragilePlank') && !(o.ignoreLighting && o.type !== 'sign')) {
          const sp = (fx && o.castShadow !== false) ? shadowPad : 0;
          if (this._isOccluded(occs, it.sortIdx, o.x - bw - sp, o.y - bh - sp, o.x + bw + sp, o.y + bh + sp)) continue;
        }

        const sh = hasShakes ? ScriptEngine.shakingObjects.get(o.id) : null;
        const sx = sh ? (Math.random() - 0.5) * 2 * sh.intensity : 0;
        const sy = sh ? (Math.random() - 0.5) * 2 * sh.intensity : 0;

        if (o.type === 'sprite' || o.type === 'image') {
          if (o.ignoreLighting || (o.layer || 0) >= 999 || (editTargetObjId && o.id === editTargetObjId)) continue;
          c.save();
          if (sh) c.translate(sx, sy);
          if (!(fx && o.castShadow !== false && FX.drawShadowedSprite(c, o, zoom, fxLights, this))) {
            if (fx && o.castShadow !== false) FX.applyShadow(c, o, zoom, fxLights);
            this.drawSpriteObject(c, o, zoom, showEditor);
          }
          c.restore();
        } else if (o.type === 'sofa') {
          if (o.ignoreLighting || (o.layer || 0) >= 999) continue;
          c.save();
          if (sh) c.translate(sx, sy);
          if (fx && o.castShadow !== false) FX.applyShadow(c, o, zoom, fxLights);
          this.drawSofaObject(c, o, zoom, showEditor);
          c.restore();
        } else if (o.type === 'fragilePlank') {
          if (o.ignoreLighting || (o.layer || 0) >= 999) continue;
          c.save();
          if (sh) c.translate(sx, sy);
          if (fx && o.castShadow !== false && !o._broken) FX.applyShadow(c, o, zoom, fxLights);
          this.drawFragilePlankObject(c, o, zoom, showEditor);
          c.restore();
        } else if (o.type === 'build') {
          if (sh) { c.save(); c.translate(sx, sy); this.drawBuildObject(c, o, fx, zoom, fxLights, viewBounds); c.restore(); }
          else this.drawBuildObject(c, o, fx, zoom, fxLights, viewBounds);
        } else if (o.type === 'sign') {
          if (sh) { c.save(); c.translate(sx, sy); this.drawSignObject(c, o, zoom, showEditor); c.restore(); }
          else this.drawSignObject(c, o, zoom, showEditor);
        } else if (showEditor || showDev) {
          this.drawMarker(c, o, showEditor);
        }
      }
      if (showEditor) this._drawEditorOverlaysBatched(c, sc, viewBounds, zoom, occs);
    }

    // 2. Персонаж или редактор
    if (playing) {
      if (typeof VFX !== 'undefined' && VFX.drawParticles) VFX.drawParticles(c);
      const p = this.play, eq = this.equippedItem();
      // Point-and-click destination marker (subtle pulsing ring in world space)
      if (p.moveTarget || p.moveRing) {
        const mt = p.moveTarget;
        const mr = p.moveRing;
        if (mr) {
          c.save();
          const alpha = Math.max(0, mr.t * 0.8);
          const rad = 6 + (1 - mr.t) * 18;
          c.strokeStyle = `rgba(96, 165, 250, ${alpha.toFixed(2)})`;
          c.lineWidth = 2 / Math.max(0.5, zoom);
          c.beginPath(); c.arc(mr.x, mr.y, rad, 0, Math.PI * 2); c.stroke();
          c.restore();
        }
        if (mt) {
          c.save();
          const pulse = 5 + Math.sin(performance.now() * 0.01) * 1.8;
          c.strokeStyle = 'rgba(96, 165, 250, 0.72)';
          c.fillStyle = 'rgba(96, 165, 250, 0.16)';
          c.lineWidth = 1.6 / Math.max(0.5, zoom);
          c.beginPath(); c.arc(mt.x, mt.y, pulse, 0, Math.PI * 2); c.fill(); c.stroke();
          c.fillStyle = '#93c5fd';
          c.beginPath(); c.arc(mt.x, mt.y, 1.8, 0, Math.PI * 2); c.fill();
          c.restore();
        }
      }
      if (p.visible !== false) {
        const viewMode = isSide ? 'side' : 'topdown';
        const facing = p.facing || 1;
        const onLadder = !!p.ladderId;
        const bobY = (!onLadder && isSide && (p._bobAmp || 0) > 0.01) ? -(0.5 - 0.5 * Math.cos(p._bobPhase || 0)) * 0.4 * p._bobAmp : 0;
        const sAnim = p.skinAnim || 0;
        c.save();
        c.translate(p.x, p.y + bobY);
        if (!onLadder && isSide) {
          if (p._lean) c.rotate(p._lean);
          const sqX = p._squashX || 1, sqY = p._squashY || 1;
          if (Math.abs(sqX - 1) > 0.002 || Math.abs(sqY - 1) > 0.002) {
            c.translate(0, p.r * 0.9);
            c.scale(sqX, sqY);
            c.translate(0, -p.r * 0.9);
          }
        }
        if (sAnim > 0) {
          this._drawPixelSkinTransition(c, p, sAnim, viewMode, facing);
        } else {
          drawCustomCharacter(c, p.angle, p.skin || SKINS[0], 1.25, viewMode, facing);
        }
        c.save();
        if (isSide) {
          c.scale(facing < 0 ? -1 : 1, 1);
        } else {
          c.rotate(p.angle);
        }
        c.translate(HAND.x, HAND.y);
        const handColor = (p.skin && (p.skin.skin || p.skin.skinColor || p.skin.hand)) || '#e8c4a0';
        if (!(eq && ItemRender.drawHeld(c, eq.def, handColor, isSide))) {
          const equipped = ScriptEngine.inventory[ScriptEngine.activeSlotIdx];
          const handSpr = equipped?.inHandsIcon ? Level.data.sprites[equipped.inHandsIcon] : null;
          if (handSpr) drawSpriteContent(c, handSpr, handSpr.w, handSpr.h, zoom);
        }
        c.restore();
        c.restore();
      }
      if (typeof Coop !== 'undefined' && Coop.active) {
        Coop.drawRemotePlayers(c, zoom, isSide, this._splitViewingPlayerId || Coop.activePlayerId);
      }
    } else if (showEditor) {
      Builder.render(c, zoom, cx, cy, cv.width, cv.height);
      if (!Builder.active && !SpriteEditor.active && this.selectedIds.size > 0) {
        const selList = this._selScratch || (this._selScratch = []);
        selList.length = 0;
        const byId = sc.byId;
        for (const id of this.selectedIds) {
          const obj = byId.get(id);
          if (obj) selList.push(obj);
        }
        const sole = selList.length === 1;
        for (let i = 0; i < selList.length; i++) this.drawSelection(c, selList[i], sole);
        if (selList.length > 1 && this.tool === 'move') {
          const center = this.getGroupCenter(selList);
          c.save(); c.translate(center.x, center.y); this.drawMoveGizmo(c, 1 / zoom); c.restore();
        }
      }
      if (this.boxSelect) this.drawRubberBand(c, zoom);
    }
    c.restore();

    // 3. Свет и колоргрейдинг
    if (fx) this.drawLighting(c, zoom, cx, cy);
    if (playing && !forceUnlit) this.drawFlashlight(c, zoom, cx, cy);

    // Эффекты (огонь, ноты, взрыв и т.п.) поверх света, чтобы пламя/вспышка оставались читаемыми и подчинялись opacity
    if ((sc.fires && sc.fires.length) || (sc.notesObjs && sc.notesObjs.length) || VFX.active.length) {
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.translate(cv.width / 2, cv.height / 2); c.scale(zoom, zoom); c.translate(-cx, -cy);
      const halfW = (cv.width / 2) / zoom, halfH = (cv.height / 2) / zoom;
      const vBounds = { minX: cx - halfW, maxX: cx + halfW, minY: cy - halfH, maxY: cy + halfH };
      if (sc.fires && sc.fires.length) {
        VFX.drawFires(c, sc.fires, vBounds);
      }
      if (sc.notesObjs && sc.notesObjs.length && typeof VFX.drawNotes === 'function') {
        VFX.drawNotes(c, sc.notesObjs, vBounds);
      }
      if (VFX.active.length) VFX.draw(c);
      c.restore();
    }
    this.drawColorGrade(c, fx);

    // В lit-режиме слой 999 рисуется внутри drawLighting (drawLayer999Lit); здесь только unlit-вид редактора
    const l999 = sc.layer999Sprites;
    if (!fx && l999 && l999.length > 0) {
      let didSave = false;
      for (let i = 0; i < l999.length; i++) {
        const o = l999[i];
        if (o.ignoreLighting || (editTargetObjId && o.id === editTargetObjId)) continue;
        if (hideNonPlay && !showDev && o.visible === false) continue;
        if (o.opacity !== undefined && o.opacity <= 0.004) continue;
        const rot = o.rotation || 0;
        const bw = rot ? (Math.abs(o.w) + Math.abs(o.h)) * 0.5 : o.w * 0.5;
        const bh = rot ? bw : o.h * 0.5;
        if (o.x + bw < viewBounds.minX || o.x - bw > viewBounds.maxX ||
            o.y + bh < viewBounds.minY || o.y - bh > viewBounds.maxY) continue;
        if (!didSave) {
          c.save();
          c.setTransform(1, 0, 0, 1, 0, 0);
          c.translate(cv.width / 2, cv.height / 2);
          c.scale(zoom, zoom);
          c.translate(-cx, -cy);
          didSave = true;
        }
        c.save();
        this._drawWorldObject(c, o, zoom, showEditor);
        c.restore();
      }
      if (didSave) c.restore();
    }

    // 4. Спрайты без освещения (Unlit)
    const unlitSprites = sc.unlit;
    if (unlitSprites.length > 0 || (showEditor && SpriteEditor.active)) {
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.translate(cv.width / 2, cv.height / 2);
      c.scale(zoom, zoom);
      c.translate(-cx, -cy);
      if (useBatches && unlitSprites.length >= 6) {
        const plan = this._getBatchPlan(sc, hideNonPlay, showDev);
        if (plan.unlitGrid && plan.unlitBatchCount > 0) {
          this._drawBatchGrid(c, plan.unlitGrid, plan.unlitCells, 'unlit', viewBounds, zoom, false, fxLights, hideNonPlay, showDev, sc, occs, v);
        }
        const uDir = plan.unlitDirect;
        if (uDir) {
          for (let i = 0; i < uDir.length; i++) {
            const o = uDir[i];
            if (editTargetObjId && o.id === editTargetObjId) continue;
            if (o.opacity !== undefined && o.opacity <= 0.004) continue;
            const rot = o.rotation || 0;
            const bw = rot ? (Math.abs(o.w) + Math.abs(o.h)) * 0.5 : o.w * 0.5;
            const bh = rot ? bw : o.h * 0.5;
            if (o.x + bw < viewBounds.minX || o.x - bw > viewBounds.maxX ||
                o.y + bh < viewBounds.minY || o.y - bh > viewBounds.maxY) continue;
            if (occs && occs.length) {
              if (this._isOccluded(occs, sc.indexMap.get(o) ?? -1, o.x - bw, o.y - bh, o.x + bw, o.y + bh)) continue;
            }
            c.save();
            this._drawWorldObject(c, o, zoom, showEditor);
            c.restore();
          }
        }
      } else if (visDirect && unlitSprites.length >= 16) {
        for (let i = 0; i < visDirect.length; i++) {
          const it = visDirect[i], o = it.o;
          if (!o.ignoreLighting || (o.type !== 'sprite' && o.type !== 'image' && o.type !== 'sofa' && o.type !== 'fragilePlank' && o.type !== 'textBlock')) continue;
          if (editTargetObjId && o.id === editTargetObjId) continue;
          if (hideNonPlay && !showDev && o.visible === false) continue;
          if (o.opacity !== undefined && o.opacity <= 0.004) continue;
          const rot = o.rotation || 0;
          const bw = rot ? (Math.abs(o.w) + Math.abs(o.h)) * 0.5 : o.w * 0.5;
          const bh = rot ? bw : o.h * 0.5;
          if (o.x + bw < viewBounds.minX || o.x - bw > viewBounds.maxX ||
              o.y + bh < viewBounds.minY || o.y - bh > viewBounds.maxY) continue;
          if (occs && occs.length) {
            if (this._isOccluded(occs, it.sortIdx, o.x - bw, o.y - bh, o.x + bw, o.y + bh)) continue;
          }
          c.save();
          this._drawWorldObject(c, o, zoom, showEditor);
          c.restore();
        }
      } else {
        for (let i = 0; i < unlitSprites.length; i++) {
          const o = unlitSprites[i];
          if (editTargetObjId && o.id === editTargetObjId) continue;
          if (hideNonPlay && !showDev && o.visible === false) continue;
          if (o.opacity !== undefined && o.opacity <= 0.004) continue;
          const rot = o.rotation || 0;
          const bw = rot ? (Math.abs(o.w) + Math.abs(o.h)) * 0.5 : o.w * 0.5;
          const bh = rot ? bw : o.h * 0.5;
          if (o.x + bw < viewBounds.minX || o.x - bw > viewBounds.maxX ||
              o.y + bh < viewBounds.minY || o.y - bh > viewBounds.maxY) continue;
          if (occs && occs.length) {
            if (this._isOccluded(occs, sc.indexMap.get(o) ?? -1, o.x - bw, o.y - bh, o.x + bw, o.y + bh)) continue;
          }
          c.save();
          this._drawWorldObject(c, o, zoom, showEditor);
          c.restore();
        }
      }
      if (showEditor && SpriteEditor.active) SpriteEditor.render(c, zoom);
      c.restore();
    }

    if (playing) {
      if (this.camCutscene.barProgress > 0.001) this.drawCinematicBars(c, cv);
      this.drawPlaytestUI(c, cv, zoom, cx, cy);
      if (typeof CoalEvents !== 'undefined' && typeof CoalEvents.drawScreenOverlays === 'function' && CoalEvents.hasScreenOverlays?.()) {
        CoalEvents.drawScreenOverlays(c, cv, zoom, cx, cy);
      }
      if (this.trainCrash.active && this.trainCrash.phase !== 'iris_open') {
        this.drawTrainCrash(c, cv);
      }
      if (this.transition.active) this.drawIrisWipe(c, cv);
    }

    // Баннер отображается и в плейтесте, и при клике на «Preview Banner» прямо в редакторе
    if (this.banner.active) {
      this.drawLevelBanner(c, cv);
    }
    if (!playing && this._engineUiPreview) {
      this.drawEngineUiPreview(c, cv);
    }

    this._countingDrawCalls = false;

    const now = performance.now();
    if (!this._fpsStamps) this._fpsStamps = [];
    const stamps = this._fpsStamps;
    if (stamps.length && now - stamps[stamps.length - 1] > 250) {
      stamps.length = 0;
    }
    stamps.push(now);
    while (stamps.length > 2 && now - stamps[0] > 1000) {
      stamps.shift();
    }
    if (now - this._fpsLastTime >= 250) {
      if (stamps.length >= 2) {
        const span = stamps[stamps.length - 1] - stamps[0];
        if (span > 0) {
          let measured = Math.round(((stamps.length - 1) * 1000) / span);
          const STD_RATES = [30, 60, 75, 90, 120, 144, 165, 240];
          for (let i = 0; i < STD_RATES.length; i++) {
            if (measured === STD_RATES[i] + 1) {
              measured = STD_RATES[i];
              break;
            }
          }
          this._fps = measured;
        }
      }
      this._fpsLastTime = now;
    }

    const st = this._statusEl || (this._statusEl = document.getElementById('view-status'));
    if (st) {
      if (!this.showDebugInfo) {
        if (!st.classList.contains('hidden')) st.classList.add('hidden');
      } else {
        if (st.classList.contains('hidden')) st.classList.remove('hidden');
        if (!this._statusNodes) {
          st.innerHTML =
            `<span class="vs-seg">Level <b data-vs="lvl"></b></span>` +
            `<span class="vs-sep">·</span>` +
            `<span class="vs-seg"><span data-vs="coord-k"></span> <b data-vs="coord-v"></b></span>` +
            `<span class="vs-sep">·</span>` +
            `<span class="vs-seg">Zoom <b data-vs="zoom"></b></span>` +
            `<span class="vs-sep">·</span>` +
            `<span class="vs-seg">Mode <b data-vs="mode"></b></span>` +
            `<span class="vs-sep">·</span>` +
            `<span class="vs-seg">FPS <b data-vs="fps"></b></span>` +
            `<span class="vs-sep">·</span>` +
            `<span class="vs-seg">Draw Calls <b data-vs="dc"></b></span>`;
          this._statusNodes = {
            lvl: st.querySelector('[data-vs="lvl"]'),
            ck: st.querySelector('[data-vs="coord-k"]'),
            cv: st.querySelector('[data-vs="coord-v"]'),
            zoom: st.querySelector('[data-vs="zoom"]'),
            mode: st.querySelector('[data-vs="mode"]'),
            fps: st.querySelector('[data-vs="fps"]'),
            dc: st.querySelector('[data-vs="dc"]'),
            last: {}
          };
        }
        const n = this._statusNodes, prev = n.last;
        const lvlName = Level.getCurrentLevel()?.name || 'Level';
        const px = Math.round(playing ? this.play.x : this.mouseWorld.x);
        const py = Math.round(playing ? this.play.y : this.mouseWorld.y);
        const ckTxt = playing ? 'Pos' : 'Coords';
        const cvTxt = `${px}, ${py}`;
        const zoomTxt = playing ? `×${this.play.zoom.toFixed(2)}` : this.cam.zoom.toFixed(2);
        const modeTxt = fx ? 'Lit' : 'Unlit';
        const fpsTxt = String(this._fps);
        const dcTxt = String(this._drawCalls);
        if (prev.lvl !== lvlName) { prev.lvl = lvlName; n.lvl.textContent = lvlName; }
        if (prev.ck !== ckTxt) { prev.ck = ckTxt; n.ck.textContent = ckTxt; }
        if (prev.cv !== cvTxt) { prev.cv = cvTxt; n.cv.textContent = cvTxt; }
        if (prev.zoom !== zoomTxt) { prev.zoom = zoomTxt; n.zoom.textContent = zoomTxt; }
        if (prev.mode !== modeTxt) { prev.mode = modeTxt; n.mode.textContent = modeTxt; }
        if (prev.fps !== fpsTxt) { prev.fps = fpsTxt; n.fps.textContent = fpsTxt; }
        if (prev.dc !== dcTxt) { prev.dc = dcTxt; n.dc.textContent = dcTxt; }
      }
    }
  },

  _renderCoopSplit() {
    const mainCv = this.cv;
    const mainC = this.c;
    const W = mainCv.width;
    const H = mainCv.height;
    const halfW = Math.floor(W / 2);
    const rightW = W - halfW;
    if (halfW <= 0 || H <= 0) return;

    if (!this._splitCvL) { this._splitCvL = document.createElement('canvas'); this._splitCL = this._splitCvL.getContext('2d'); }
    if (!this._splitCvR) { this._splitCvR = document.createElement('canvas'); this._splitCR = this._splitCvR.getContext('2d'); }
    if (this._splitCvL.width !== halfW || this._splitCvL.height !== H) { this._splitCvL.width = halfW; this._splitCvL.height = H; }
    if (this._splitCvR.width !== rightW || this._splitCvR.height !== H) { this._splitCvR.width = rightW; this._splitCvR.height = H; }

    const prevFog = this.fogCanvas;
    const prevFogCtx = this._fogCtx;
    const origActiveId = Coop.activePlayerId;
    const origLvlId = (typeof Level !== 'undefined' && Level.data) ? Level.data.currentLevelId : null;
    const diffLvls = !!(Coop.arePlayersOnDifferentLevels && Coop.arePlayersOnDifferentLevels());

    this._inSplitRender = true;
    const slots = [
      { id: 'host', cv: this._splitCvL, ctx: this._splitCL, x: 0, w: halfW, fogKey: '_splitFogL', fogCtxKey: '_splitFogCtxL', label: 'HOST', accent: '#38bdf8' },
      { id: 'peer1', cv: this._splitCvR, ctx: this._splitCR, x: halfW, w: rightW, fogKey: '_splitFogR', fogCtxKey: '_splitFogCtxR', label: 'FRIEND', accent: '#fbbf24' }
    ];

    try {
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        const rec = Coop.players.get(s.id);
        if (!rec || !rec.connected) {
          Coop.drawDisconnectedPanel(mainC, s.x, 0, s.w, H);
          continue;
        }
        const specTargetId = Coop.getSpectateTarget ? Coop.getSpectateTarget(s.id) : null;
        const renderPid = specTargetId || s.id;
        const renderRec = Coop.players.get(renderPid) || rec;
        this.cv = s.cv;
        this.c = s.ctx;
        this.fogCanvas = this[s.fogKey] || null;
        this._fogCtx = this[s.fogCtxKey] || null;
        this._splitViewingPlayerId = renderPid;
        this._splitSpectatorId = specTargetId ? s.id : null;
        this._splitSlotX = s.x;
        const targetLvlId = renderRec.levelId || origLvlId;
        const doRenderSlot = () => {
          if (renderPid === origActiveId) {
            this.render();
          } else {
            Coop.withContextPlayer(renderPid, () => {
              this.render();
            });
          }
        };
        if (diffLvls && typeof FX !== 'undefined' && typeof FX.withLevelContext === 'function') {
          FX.withLevelContext(targetLvlId, doRenderSlot);
        } else {
          doRenderSlot();
        }

        this[s.fogKey] = this.fogCanvas;
        this[s.fogCtxKey] = this._fogCtx;

        mainC.setTransform(1, 0, 0, 1, 0, 0);
        mainC.drawImage(s.cv, s.x, 0);
      }
    } finally {
      this._inSplitRender = false;
      this._splitViewingPlayerId = null;
      this._splitSpectatorId = null;
      this._splitSlotX = 0;
      this.cv = mainCv;
      this.c = mainC;
      this.fogCanvas = prevFog;
      this._fogCtx = prevFogCtx;
      if (origLvlId && typeof Level !== 'undefined' && Level.data && Level.data.currentLevelId !== origLvlId) {
        Level.data.currentLevelId = origLvlId;
        Level._objMapSrc = null; Level._objMap = null; Level._objMapLen = -1;
      }
    }

    // Center divider & crisp corner tags + active border
    mainC.save();
    mainC.setTransform(1, 0, 0, 1, 0, 0);
    mainC.fillStyle = '#0f131b';
    mainC.fillRect(halfW - 1, 0, 2, H);

    const menuEl = (typeof document !== 'undefined') ? document.getElementById('gm-root') : null;
    const hasMenuBtn = !!(menuEl && !menuEl.classList.contains('hidden'))
      || (typeof GameMenu !== 'undefined' && GameMenu._root && !GameMenu._root.classList.contains('hidden'));
    const pillH = 24;
    const isz = 24;
    const badgeY = 17;

    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      const rec = Coop.players.get(s.id);
      const specTargetId = (rec?.connected && Coop.getSpectateTarget) ? Coop.getSpectateTarget(s.id) : null;
      const specRec = specTargetId ? Coop.players.get(specTargetId) : null;
      const badgeLvlId = specRec ? specRec.levelId : rec?.levelId;
      const isAct = (s.id === origActiveId && rec?.connected);
      if (isAct) {
        mainC.strokeStyle = s.accent;
        mainC.lineWidth = 2;
        mainC.strokeRect(s.x + 1, 1, s.w - 2, H - 2);
      }
      const lvlName = (diffLvls && rec?.connected && badgeLvlId && Level.data?.levels?.[badgeLvlId]?.name)
        ? ` · ${Level.data.levels[badgeLvlId].name}`
        : '';
      const badgeText = specRec
        ? `${s.label} · SPEC ${specRec.name}${lvlName}${isAct ? ' · ACTIVE' : ''}`
        : (s.label + lvlName + (isAct ? ' · ACTIVE' : (rec?.connected ? '' : ' · OFFLINE')));
      mainC.font = '700 10px "JetBrains Mono", monospace';
      const tw = mainC.measureText(badgeText).width;
      const pillW = tw + 14;
      const isRightSlot = i > 0;
      const bx = isRightSlot
        ? Math.max(s.x + 12, s.x + s.w - 12 - pillW)
        : (s.x + (hasMenuBtn ? 58 : 12));
      const by = badgeY;
      mainC.fillStyle = 'rgba(13, 15, 20, 0.90)';
      mainC.beginPath(); mainC.roundRect(bx, by, pillW, pillH, 5); mainC.fill();
      mainC.strokeStyle = isAct ? s.accent : '#334155';
      mainC.lineWidth = 1.25;
      mainC.stroke();
      mainC.fillStyle = isAct ? '#f8fafc' : '#cbd5e1';
      mainC.textAlign = 'left';
      mainC.textBaseline = 'middle';
      mainC.fillText(badgeText, bx + 7, by + pillH * 0.5 + 0.5);

      // Speaker indicator icon: bright slate = idle, light blue = local sound, orange = global sound
      const sndState = (typeof Coop !== 'undefined' && Coop.getSoundIndicatorState)
        ? Coop.getSoundIndicatorState(s.id)
        : 'idle';
      const ix = isRightSlot ? (bx - isz - 6) : (bx + pillW + 6);
      const iy = by;
      const isGlobal = sndState === 'global';
      const isLocal = sndState === 'local';
      const bgCol = isGlobal ? 'rgba(54, 26, 8, 0.94)' : (isLocal ? 'rgba(12, 38, 58, 0.94)' : 'rgba(15, 20, 30, 0.94)');
      const brCol = isGlobal ? '#f59e0b' : (isLocal ? '#38bdf8' : '#475569');
      const fgCol = isGlobal ? '#fb923c' : (isLocal ? '#7dd3fc' : '#cbd5e1');

      mainC.save();
      mainC.fillStyle = bgCol;
      mainC.beginPath(); mainC.roundRect(ix, iy, isz, isz, 5); mainC.fill();
      mainC.strokeStyle = brCol;
      mainC.lineWidth = 1.25;
      mainC.stroke();
      // Speaker cone glyph
      const cy = iy + isz * 0.5;
      const sx = ix + (isGlobal || isLocal ? 4.5 : 5.5);
      mainC.fillStyle = fgCol;
      mainC.beginPath();
      mainC.moveTo(sx, cy - 2.6);
      mainC.lineTo(sx + 3.2, cy - 2.6);
      mainC.lineTo(sx + 7.0, cy - 5.8);
      mainC.lineTo(sx + 7.0, cy + 5.8);
      mainC.lineTo(sx + 3.2, cy + 2.6);
      mainC.lineTo(sx, cy + 2.6);
      mainC.closePath();
      mainC.fill();
      if (isGlobal || isLocal) {
        const pulse = 0.68 + 0.32 * Math.sin(performance.now() * 0.012);
        mainC.strokeStyle = fgCol;
        mainC.lineWidth = 1.5;
        mainC.lineCap = 'round';
        mainC.globalAlpha = 0.96;
        mainC.beginPath();
        mainC.arc(sx + 7.2, cy, 3.2, -0.82, 0.82);
        mainC.stroke();
        mainC.globalAlpha = pulse;
        mainC.beginPath();
        mainC.arc(sx + 7.2, cy, 6.0, -0.82, 0.82);
        mainC.stroke();
      } else {
        mainC.strokeStyle = '#94a3b8';
        mainC.lineWidth = 1.3;
        mainC.lineCap = 'round';
        mainC.globalAlpha = 0.55;
        mainC.beginPath();
        mainC.arc(sx + 7.2, cy, 3.1, -0.78, 0.78);
        mainC.stroke();
      }
      mainC.restore();

      if (!isAct && rec?.connected) {
        const inTerm = typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI._coopSessions?.has(s.id);
        const inGen = !inTerm && typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.isBlockingFor(s.id);
        const inSpec = !!specTargetId;
        if (inTerm || inGen || inSpec) {
          const pill = inTerm
            ? 'IN TERMINAL · click to switch'
            : (inGen ? 'IN GENERATOR · click to switch' : `SPECTATING ${specRec?.name || ''} · click to switch`);
          mainC.font = '600 10px "JetBrains Mono", monospace';
          const pw = mainC.measureText(pill).width + 16;
          const px = s.x + (s.w - pw) * 0.5;
          const py = H - 38;
          mainC.fillStyle = inSpec ? 'rgba(13, 18, 30, 0.90)' : 'rgba(20, 14, 6, 0.88)';
          mainC.beginPath(); mainC.roundRect(px, py, pw, 22, 4); mainC.fill();
          mainC.strokeStyle = inSpec ? '#38bdf8' : '#f59e0b';
          mainC.lineWidth = 1;
          mainC.stroke();
          mainC.fillStyle = inSpec ? '#e0f2fe' : '#fde68a';
          mainC.textAlign = 'center';
          mainC.fillText(pill, px + pw * 0.5, py + 11.5);
        }
      }
    }
    mainC.restore();
  },

  // Отрисовка киношных чёрных полос (letterbox) при активном CameraTrigger
  drawCinematicBars(c, cv) {
    const prog = Math.max(0, Math.min(1, this.camCutscene.barProgress));
    if (prog <= 0.001) return;
    const ease = 1 - Math.pow(1 - prog, 2);
    const maxBarH = Math.round(Math.min(cv.height * 0.14, Math.max(46, cv.height * 0.115)));
    const h = Math.round(maxBarH * ease);
    if (h <= 0) return;

    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#000000';
    c.fillRect(0, 0, cv.width, h);
    c.fillRect(0, cv.height - h, cv.width, h);
    c.fillStyle = 'rgba(255, 255, 255, 0.07)';
    c.fillRect(0, h - 1, cv.width, 1);
    c.fillRect(0, cv.height - h, cv.width, 1);
    c.restore();
  },

  // Отрисовка кругового затемнения (Iris Wipe)
  drawIrisWipe(c, cv) {
    const rawR = Math.max(0, this.transition.radius);
    const rawMax = Number(this.transition.maxRadius) || 0;
    const localMax = Math.hypot(cv.width, cv.height) * 0.56;
    const r = (rawMax > 0) ? Math.max(0, Math.min(1, rawR / rawMax)) * localMax : Math.min(rawR, localMax);
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = this.transition.color || '#000000';

    c.beginPath();
    c.rect(0, 0, cv.width, cv.height);
    if (r > 0.5) {
      c.arc(cv.width / 2, cv.height / 2, r, 0, Math.PI * 2, true);
    }
    c.fill('evenodd');
    c.restore();
  },

  // Отрисовка кинематографичного вступительного баннера
  drawLevelBanner(c, cv) {
    const t = this.banner.timer, dur = this.banner.duration;
    let alpha = 1;
    if (t < 0.6) alpha = t / 0.6;
    else if (t > dur - 0.8) alpha = (dur - t) / 0.8;

    const cx = cv.width / 2, topY = 56;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = Math.max(0, Math.min(1, alpha));

    // Верхний заголовок: строгий, объёмный
    const easeHeader = Math.min(1, t / 0.6);
    const scale = 0.88 + 0.12 * Math.sin(easeHeader * Math.PI * 0.5);
    c.save();
    c.translate(cx, topY);
    c.scale(scale, scale);
    c.font = 'bold 22px "Montserrat", "Inter", sans-serif';
    c.letterSpacing = '3px';
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    c.fillStyle = 'rgba(0, 0, 0, 0.85)';
    c.fillText(this.banner.header, 2, 2);
    c.fillStyle = '#ffffff';
    c.fillText(this.banner.header, 0, 0);
    c.restore();

    // Разделительная линия: плавно раскрывается из центра
    const lineProgress = Math.max(0, Math.min(1, (t - 0.3) / 0.6));
    const maxLineW = 320;
    const curW = maxLineW * (1 - Math.pow(1 - lineProgress, 3));
    c.fillStyle = 'rgba(255, 255, 255, 0.9)';
    c.fillRect(cx - curW / 2, topY + 18, curW, 2);

    // Нижний текст: курсивный Garamond / Georgia
    const tSub = Math.max(0, Math.min(1, (t - 0.6) / 0.6));
    const offY = (1 - tSub) * 8;
    c.save();
    c.translate(cx, topY + 36 + offY);
    c.globalAlpha = Math.max(0, Math.min(1, alpha * tSub));
    c.font = 'italic 16px "EB Garamond", Georgia, "Times New Roman", serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    c.fillStyle = 'rgba(0, 0, 0, 0.8)';
    c.fillText(this.banner.subtext, 1.5, 1.5);
    c.fillStyle = '#cbd5e1';
    c.fillText(this.banner.subtext, 0, 0);
    c.restore();

    c.restore();
  },

  drawEngineUiPreview(c, cv) {
    const kind = this._engineUiPreview;
    if (!kind) return;
    if (kind === 'pipes' && typeof PipesMinigameHUD !== 'undefined') {
      PipesMinigameHUD.draw(c, cv, {
        active: true,
        slide: 1,
        duration: 59,
        remaining: 42,
        totalPipes: 3,
        activated: [true, false, false],
        pipeAnim: [1, 0, 0],
        result: null
      }, performance.now() / 1000, false);
      return;
    }
    if (kind === 'battery' && typeof BatteryHUD !== 'undefined') {
      BatteryHUD.draw(c, cv, { alpha: 1, shown: 0.75, on: true }, performance.now() / 1000);
      return;
    }
    if (kind === 'thought') {
      const fs = Math.max(16, Math.min(26, Math.round(cv.height * 0.024)));
      const sample = 'Something feels wrong down here...';
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.font = `italic 600 ${fs}px "EB Garamond", Georgia, serif`;
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      c.lineJoin = 'round';
      c.lineWidth = Math.max(3, fs * 0.2);
      c.strokeStyle = 'rgba(0,0,0,0.9)';
      const py = cv.height - 32;
      c.strokeText(sample, cv.width / 2, py);
      c.fillStyle = '#fff8e8';
      c.fillText(sample, cv.width / 2, py);
      c.restore();
      return;
    }
    if (kind === 'prompt') {
      const sx = cv.width / 2;
      const sy = cv.height / 2 + 24;
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.shadowColor = 'rgba(0, 0, 0, 0.6)';
      c.shadowBlur = 8;
      c.shadowOffsetY = 2;
      c.beginPath();
      c.arc(sx, sy, 15, 0, Math.PI * 2);
      c.fillStyle = 'rgba(17, 20, 28, 0.92)';
      c.fill();
      c.strokeStyle = '#353b4d';
      c.lineWidth = 2;
      c.stroke();
      c.shadowColor = 'transparent';
      c.fillStyle = '#ffffff';
      c.font = 'bold 11px Inter, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('E', sx, sy);

      const mainText = 'Действие';
      const subText = ' · Дверь';
      c.font = '600 11px Inter, sans-serif';
      const w1 = c.measureText(mainText).width;
      c.font = '400 11px Inter, sans-serif';
      const w2 = c.measureText(subText).width;
      const totalW = w1 + w2 + 16;
      const pillY = sy + 28;
      c.fillStyle = 'rgba(17, 20, 28, 0.92)';
      c.beginPath();
      c.roundRect(sx - totalW / 2, pillY - 9, totalW, 18, 5);
      c.fill();
      c.strokeStyle = '#2f3546';
      c.lineWidth = 1;
      c.stroke();
      c.font = '600 11px Inter, sans-serif';
      c.fillStyle = '#f8fafc';
      c.textAlign = 'left';
      c.fillText(mainText, sx - totalW / 2 + 8, pillY);
      c.font = '400 11px Inter, sans-serif';
      c.fillStyle = '#94a3b8';
      c.fillText(subText, sx - totalW / 2 + 8 + w1, pillY);
      c.restore();
    }
  },

  drawPlaytestUI(c, cv, zoom, cx, cy) {
    const p = this.play;

    if (ScriptEngine.progressBar.visible) {
      const pb = ScriptEngine.progressBar;
      let targetX = p.x, targetY = p.y, targetH = 24;
      if (pb.targetId) {
        const tObj = Level.getObject(pb.targetId);
        if (tObj) { targetX = tObj.x; targetY = tObj.y; targetH = tObj.h || 24; }
      }
      const screenX = (targetX - cx) * zoom + cv.width / 2;
      const screenY = (targetY - cy) * zoom + cv.height / 2 + (targetH / 2 + 10) * zoom;
      const barW = 46, barH = 7, gap = 3, segW = (barW - gap * (pb.segments - 1)) / pb.segments;

      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = 'rgba(15, 17, 24, 0.9)'; c.strokeStyle = '#2d3345'; c.lineWidth = 1.5;
      c.fillRect(screenX - barW / 2 - 3, screenY - 2, barW + 6, barH + 4);
      c.strokeRect(screenX - barW / 2 - 3, screenY - 2, barW + 6, barH + 4);
      for (let i = 0; i < pb.segments; i++) {
        c.fillStyle = i < pb.current ? '#4ade80' : 'rgba(255, 255, 255, 0.12)';
        c.fillRect(screenX - barW / 2 + i * (segW + gap), screenY, segW, barH);
      }
      c.restore();
    }

    const getPromptScreenPos = (uiPrompt, isCustomPrompt) => {
      const pr = isCustomPrompt ? uiPrompt : uiPrompt.prompt;
      let targetX = uiPrompt.x, targetY = uiPrompt.y;
      if (!isCustomPrompt && uiPrompt.type === 'prompt' && uiPrompt.parent) {
        const pParent = Level.getObject(uiPrompt.parent);
        if (pParent && pParent.type !== 'folder' && pParent.type !== 'tweakGroup' && pParent.type !== 'teleportTrigger') {
          targetX = pParent.x + (pr.offsetX ?? 0);
          targetY = pParent.y + (pr.offsetY ?? -30);
        }
      }
      const screenX = (targetX - cx) * zoom + cv.width / 2;
      let screenY = (targetY - cy) * zoom + cv.height / 2;
      if (isCustomPrompt && pr.screenOffsetY === 'abovePlayer') {
        screenY -= Math.round(12 * zoom + 40);
      }
      return { screenX, screenY, pr };
    };

    const isTouchUi = this._isTouchDevice();

    const drawSinglePrompt = (uiPrompt, isLadPrompt, isSofaPrompt) => {
      const isCustomPrompt = isLadPrompt || isSofaPrompt;
      const { screenX, screenY, pr } = getPromptScreenPos(uiPrompt, isCustomPrompt);
      const holdDuration = (!isLadPrompt && pr.holdDuration) ? pr.holdDuration : 0;
      const progress = holdDuration > 0 ? Math.min(1, p.promptHoldTimer / holdDuration) : 0;
      const keyText = (pr.keyCode || 'E').toUpperCase();
      const isWideKey = keyText.length > 1;
      const borderCol = isLadPrompt ? '#eab308' : '#353b4d';

      const isLockedByOther = !isCustomPrompt && typeof Coop !== 'undefined' && Coop.active && Coop.isPromptLockedByOther(uiPrompt.id, this._splitViewingPlayerId || Coop.activePlayerId);
      const mainText = isLockedByOther ? `Занято (${Coop.getPromptLockOwnerName(uiPrompt.id)})` : (pr.actionText || 'Действие');
      const subText = pr.objectText ? ` · ${pr.objectText}` : '';

      const slotOffsetX = (this._inSplitRender && this._splitSlotX) ? this._splitSlotX : 0;
      const ownerPid = this._splitViewingPlayerId || (typeof Coop !== 'undefined' && Coop.active ? Coop.activePlayerId : 'host');

      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.shadowColor = 'rgba(0, 0, 0, 0.6)'; c.shadowBlur = 8; c.shadowOffsetY = 2;

      if (isTouchUi) {
        // Touch devices: ignore keyboard keycap completely, render a clean tappable pill button
        c.font = '600 13px Inter, sans-serif'; const w1 = c.measureText(mainText).width;
        c.font = '400 12px Inter, sans-serif'; const w2 = c.measureText(subText).width;
        const padX = 16;
        const pillW = Math.min(Math.max(84, w1 + w2 + padX * 2), Math.max(120, cv.width - 24));
        const pillH = 34;
        const clampedX = Math.max(pillW * 0.5 + 8, Math.min(cv.width - pillW * 0.5 - 8, screenX));
        const clampedY = Math.max(pillH * 0.5 + 8, Math.min(cv.height - pillH * 0.5 - 8, screenY));
        const bx = clampedX - pillW * 0.5;
        const by = clampedY - pillH * 0.5;

        c.beginPath();
        c.roundRect(bx, by, pillW, pillH, 9);
        c.fillStyle = isLockedByOther ? 'rgba(30, 34, 44, 0.85)' : 'rgba(17, 22, 34, 0.94)';
        c.fill();
        c.shadowColor = 'transparent';

        if (progress > 0) {
          c.save();
          c.beginPath();
          c.roundRect(bx, by, pillW, pillH, 9);
          c.clip();
          c.fillStyle = 'rgba(56, 189, 248, 0.35)';
          c.fillRect(bx, by, pillW * progress, pillH);
          c.restore();
        }

        c.beginPath();
        c.roundRect(bx, by, pillW, pillH, 9);
        c.strokeStyle = isLockedByOther ? '#475569' : (isLadPrompt ? '#eab308' : '#38bdf8');
        c.lineWidth = 2;
        c.stroke();

        const tx = clampedX - (w1 + w2) * 0.5;
        c.font = '600 13px Inter, sans-serif';
        c.fillStyle = isLockedByOther ? '#94a3b8' : '#f8fafc';
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.fillText(mainText, Math.max(bx + 10, tx), clampedY + 0.5, pillW - 20);
        if (subText && w1 + w2 <= pillW - 16) {
          c.font = '400 12px Inter, sans-serif';
          c.fillStyle = '#94a3b8';
          c.fillText(subText, Math.max(bx + 10, tx) + w1, clampedY + 0.5);
        }

        if (!this._splitSpectatorId && Array.isArray(this._drawnPromptHits)) {
          this._drawnPromptHits.push({
            x: bx + slotOffsetX - 6,
            y: by - 6,
            w: pillW + 12,
            h: pillH + 12,
            kind: isLadPrompt ? 'ladder' : (isSofaPrompt ? 'sofa' : 'prompt'),
            obj: uiPrompt,
            holdDuration,
            locked: isLockedByOther,
            playerId: ownerPid
          });
        }
        c.restore();
        return;
      }

      let keyHalfH = 15;
      if (isWideKey) {
        c.font = 'bold 10px Inter, sans-serif';
        const kw = c.measureText(keyText).width;
        const capW = Math.max(42, Math.ceil(kw) + 18);
        const capH = 26;
        const capR = 7;
        keyHalfH = capH * 0.5;
        const capX = screenX - capW * 0.5, capY = screenY - keyHalfH;
        c.beginPath();
        c.roundRect(capX, capY, capW, capH, capR);
        c.fillStyle = 'rgba(17, 20, 28, 0.92)';
        c.fill();
        c.strokeStyle = borderCol;
        c.lineWidth = 2;
        c.stroke();
        c.shadowColor = 'transparent';

        if (progress > 0) {
          const straightW = Math.max(0, capW - capR * 2);
          const straightH = Math.max(0, capH - capR * 2);
          const perim = straightW * 2 + straightH * 2 + Math.PI * 2 * capR;
          c.save();
          c.beginPath();
          c.roundRect(capX, capY, capW, capH, capR);
          c.strokeStyle = '#38bdf8';
          c.lineCap = 'round';
          c.lineWidth = 3.5;
          c.setLineDash([perim * progress, perim]);
          c.stroke();
          c.restore();
        }

        c.fillStyle = '#ffffff';
        c.font = 'bold 10px Inter, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(keyText, screenX, screenY + 0.5);
      } else {
        c.beginPath(); c.arc(screenX, screenY, 15, 0, Math.PI * 2);
        c.fillStyle = 'rgba(17, 20, 28, 0.92)'; c.fill();
        c.strokeStyle = borderCol; c.lineWidth = 2; c.stroke();
        c.shadowColor = 'transparent';

        if (progress > 0) {
          c.beginPath();
          c.arc(screenX, screenY, 15, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
          c.strokeStyle = '#38bdf8'; c.lineCap = 'round'; c.lineWidth = 3.5; c.stroke();
        }

        c.fillStyle = '#ffffff'; c.font = 'bold 11px Inter, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(keyText, screenX, screenY);
      }

      let totalW = 40;
      let pillY = screenY + keyHalfH + 13;
      if (pr.actionText || pr.objectText) {
        c.font = '600 11px Inter, sans-serif'; const w1 = c.measureText(mainText).width;
        c.font = '400 11px Inter, sans-serif'; const w2 = c.measureText(subText).width;
        totalW = w1 + w2 + 16;

        c.fillStyle = 'rgba(17, 20, 28, 0.92)'; c.beginPath(); c.roundRect(screenX - totalW / 2, pillY - 9, totalW, 18, 5); c.fill();
        c.strokeStyle = '#2f3546'; c.lineWidth = 1; c.stroke();

        c.font = '600 11px Inter, sans-serif'; c.fillStyle = '#f8fafc'; c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText(mainText, screenX - totalW / 2 + 8, pillY);
        if (subText) {
          c.font = '400 11px Inter, sans-serif'; c.fillStyle = '#94a3b8';
          c.fillText(subText, screenX - totalW / 2 + 8 + w1, pillY);
        }
      }
      if (!this._splitSpectatorId && Array.isArray(this._drawnPromptHits)) {
        const hitW = Math.max(44, totalW);
        const hitY = screenY - keyHalfH - 4;
        const hitH = (pillY + 12) - hitY;
        this._drawnPromptHits.push({
          x: screenX - hitW * 0.5 + slotOffsetX,
          y: hitY,
          w: hitW,
          h: hitH,
          kind: isLadPrompt ? 'ladder' : (isSofaPrompt ? 'sofa' : 'prompt'),
          obj: uiPrompt,
          holdDuration,
          locked: isLockedByOther,
          playerId: ownerPid
        });
      }
      c.restore();
    };

    const isCoopUi = typeof Coop !== 'undefined' && Coop.active;
    const isSpectatingView = !!(isCoopUi && this._splitSpectatorId);
    const viewerId = this._splitViewingPlayerId || (isCoopUi ? Coop.getContextPlayerId() : 'host');
    if (!this._inSplitRender || this._splitSlotX === 0) {
      this._drawnPromptHits = [];
    }
    const widgetBlocking = isSpectatingView || (isCoopUi
      ? ((typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.isBlockingFor(viewerId))
        || (typeof RetroMinigameUI !== 'undefined' && !!(RetroMinigameUI._coopSessions?.has(viewerId)
          || RetroMinigameUI._confirmByPlayer?.has(viewerId)
          || (RetroMinigameUI.active && RetroMinigameUI._ownerPlayerId === viewerId)))
        || (typeof GameUI !== 'undefined' && !!(GameUI._windowsByPlayer && GameUI._windowsByPlayer[viewerId]))
        || !!Coop.isConfirmBlockingFor?.(viewerId))
      : ((typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.isBlocking())
        || (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.isBlocking())
        || (typeof GameUI !== 'undefined' && GameUI.blocking())));
    const hideForTrainCrash = !!(this.trainCrash.active && this.trainCrash.phase !== 'iris_open');

    if (!this.transition.active && !this.trainCrash.active && !widgetBlocking) {
      if (p.activePromptObj && p.sofaId && p.sofaPromptInfo) {
        const aPos = getPromptScreenPos(p.activePromptObj, false);
        const sPos = getPromptScreenPos(p.sofaPromptInfo, true);
        if (Math.hypot(aPos.screenX - sPos.screenX, aPos.screenY - sPos.screenY) > 54) {
          drawSinglePrompt(p.sofaPromptInfo, false, true);
        }
        drawSinglePrompt(p.activePromptObj, false, false);
      } else if (p.activePromptObj) {
        drawSinglePrompt(p.activePromptObj, false, false);
      } else if (p.ladderPromptInfo) {
        drawSinglePrompt(p.ladderPromptInfo, true, false);
      } else if (p.sofaPromptInfo) {
        drawSinglePrompt(p.sofaPromptInfo, false, true);
      }
    }
    if (typeof Coop !== 'undefined' && Coop.active && !this.transition.active && !this.trainCrash.active && !widgetBlocking) {
      Coop.drawGroupTeleportOverlay(c, cv, zoom, cx, cy);
    }

    const invLayout = this._getInventoryLayout(cv.width, cv.height, ScriptEngine.inventory.length);
    if (ScriptEngine.inventory.length > 0 && !widgetBlocking && !hideForTrainCrash) {
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      const items = ScriptEngine.inventory;
      const { slotW, gap, startX, startY } = invLayout;

      items.forEach((item, idx) => {
        const sx = startX + idx * (slotW + gap), sy = startY, isSelected = (idx === ScriptEngine.activeSlotIdx);
        c.save();
        c.shadowColor = isSelected ? 'rgba(56, 189, 248, 0.45)' : 'rgba(0, 0, 0, 0.6)';
        c.shadowBlur = isSelected ? 12 : 6; c.shadowOffsetY = 2;
        c.fillStyle = isSelected ? 'rgba(23, 31, 46, 0.96)' : 'rgba(17, 19, 26, 0.92)';
        c.beginPath(); c.roundRect(sx, sy, slotW, slotW, 7); c.fill();
        c.restore();

        c.strokeStyle = isSelected ? '#38bdf8' : '#333745'; c.lineWidth = isSelected ? 2.5 : 1.5;
        c.beginPath(); c.roundRect(sx, sy, slotW, slotW, 7); c.stroke();

        c.fillStyle = isSelected ? '#38bdf8' : '#64748b'; c.font = 'bold 9.5px "JetBrains Mono", monospace';
        c.textAlign = 'right'; c.textBaseline = 'top';
        c.fillText(String(idx + 1), sx + slotW - 5, sy + 5);

        const idef = item.itemId ? Level.data.items?.[item.itemId] : null;
        const iconSprite = item.inventoryIcon ? Level.data.sprites[item.inventoryIcon] : null;
        const iconSize = Math.round(slotW * 0.66);
        if (idef && (idef.iconImageId || idef.imageId)) {
          c.save(); c.translate(sx + slotW / 2, sy + slotW / 2 + 2);
          ItemRender.drawIcon(c, idef, iconSize);
          c.restore();
          if (item.on) { c.fillStyle = '#fde047'; c.beginPath(); c.arc(sx + 8, sy + 8, 3, 0, 7); c.fill(); }
        } else if (iconSprite) {
          c.fillStyle = isSelected ? '#f8fafc' : '#cbd5e1';
          c.textAlign = 'center'; c.textBaseline = 'middle';
          let label = item.name || 'Item';
          if (c.measureText(label).width > slotW - 8) {
            while (label.length > 1 && c.measureText(label + '..').width > slotW - 8) label = label.slice(0, -1);
            label += '..';
          }
          c.fillText(label, sx + slotW / 2, sy + slotW / 2 + 2);
        }
      });

      // Clean plain item name with shadow close above active slot (no box/background/triangle)
      const sel = items[ScriptEngine.activeSlotIdx];
      if (!sel) this._lbl = null;
      else {
        const sdef = sel.itemId ? Level.data.items?.[sel.itemId] : null;
        const text = (sdef ? ItemDefs.label(sdef) : (sel.displayName || sel.name)) || '';
        if (text) {
          const key = ScriptEngine.activeSlotIdx + '|' + text, now = performance.now();
          if (!this._lbl || this._lbl.key !== key) this._lbl = { key, t0: now };
          const pr = Math.min(1, (now - this._lbl.t0) / 160), ease = 1 - Math.pow(1 - pr, 3);
          const lx = startX + ScriptEngine.activeSlotIdx * (slotW + gap) + slotW / 2;
          c.save();
          c.globalAlpha = ease;
          const fs = slotW < 46 ? 11 : 12;
          c.font = `600 ${fs}px Inter, "Segoe UI", sans-serif`;
          const maxTw = Math.max(60, cv.width - 16);
          const tw = Math.min(maxTw, c.measureText(text).width);
          const drawX = Math.max(tw * 0.5 + 8, Math.min(cv.width - tw * 0.5 - 8, lx));
          const drawY = startY - 6 + (1 - ease) * 4;
          c.textAlign = 'center';
          c.textBaseline = 'bottom';
          c.shadowColor = 'rgba(0, 0, 0, 0.92)';
          c.shadowBlur = 4;
          c.shadowOffsetX = 0;
          c.shadowOffsetY = 1;
          c.fillStyle = '#f8fafc';
          c.fillText(text, drawX, drawY, maxTw);
          c.restore();
        }
      }
      c.restore();
    }

    const hasInventory = ScriptEngine.inventory.length > 0;
    const hasSelectedItem = hasInventory && !!ScriptEngine.inventory[ScriptEngine.activeSlotIdx];
    const pipesMetrics = (!hideForTrainCrash && !widgetBlocking && typeof PipesMinigameHUD !== 'undefined' && ScriptEngine.pipesMinigame && PipesMinigameHUD.getMetrics)
      ? PipesMinigameHUD.getMetrics(cv, ScriptEngine.pipesMinigame, hasInventory, hasSelectedItem)
      : null;

    if (!this._inSplitRender || this._splitViewingPlayerId === (typeof Coop !== 'undefined' && Coop.active ? Coop.activePlayerId : 'host')) {
      this.syncTouchControls(widgetBlocking || hideForTrainCrash);
    }

    const ts = this.thoughtState;
    if (!hideForTrainCrash && !widgetBlocking && ts.alpha > 0.01 && ts.text) {
      const invH = hasInventory ? invLayout.slotW + invLayout.bottomMargin + (hasSelectedItem ? 22 : 0) : 0;
      const fs = Math.max(15, Math.min(26, Math.round(cv.height * 0.024)));
      const maxW = Math.min(cv.width - 60, Math.round(fs * 32));
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = ts.alpha;
      c.font = `italic 600 ${fs}px "EB Garamond", Georgia, serif`;
      c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      const lines = [];
      let cur = '';
      ts.text.split(/\s+/).filter(Boolean).forEach(wd => {
        const t = cur ? cur + ' ' + wd : wd;
        if (c.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = wd; }
      });
      if (cur) lines.push(cur);
      const lh = fs * 1.35;
      const barOffset = this.camCutscene.barProgress > 0.001
        ? Math.round(Math.min(cv.height * 0.14, Math.max(46, cv.height * 0.115)) * this.camCutscene.barProgress) + 18
        : 0;
      const pipesOffset = (pipesMetrics && pipesMetrics.active) ? (pipesMetrics.topFromBottom + 24) : 0;
      const bottomPad = Math.max(invH + 28, barOffset, pipesOffset);
      const minTopY = (pipesMetrics && pipesMetrics.active) ? 74 : 34;
      let y = Math.max(minTopY, cv.height - bottomPad - (lines.length - 1) * lh);
      c.lineJoin = 'round'; c.lineWidth = Math.max(3, fs * 0.2); c.strokeStyle = 'rgba(0,0,0,0.9)';
      lines.forEach(ln => {
        c.strokeText(ln, cv.width / 2, y);
        c.fillStyle = '#fff8e8'; c.fillText(ln, cv.width / 2, y);
        y += lh;
      });
      c.restore();
    }
    if (!hideForTrainCrash && !isSpectatingView && this.battery.alpha > 0.01) BatteryHUD.draw(c, cv, this.battery, performance.now() / 1000);
    if (!hideForTrainCrash && !widgetBlocking && typeof PipesMinigameHUD !== 'undefined' && ScriptEngine.pipesMinigame) {
      PipesMinigameHUD.draw(c, cv, ScriptEngine.pipesMinigame, performance.now() / 1000, hasInventory, hasSelectedItem);
    }

    // Brief bottom-left "Сейчас играет" banner for audio marked isSoundtrack
    const np = this.nowPlaying;
    if (!hideForTrainCrash && !isSpectatingView && np && np.active && np.title) {
      const t = np.timer;
      const dur = np.duration || 4.4;
      const inDur = 0.32;
      const outDur = 0.65;
      let alpha = 1;
      let slideX = 0;
      if (t < inDur) {
        const k = Math.max(0, Math.min(1, t / inDur));
        const ease = 1 - Math.pow(1 - k, 3);
        alpha = ease;
        slideX = (1 - ease) * -14;
      } else if (t > dur - outDur) {
        const k = Math.max(0, Math.min(1, (dur - t) / outDur));
        alpha = k * k;
        slideX = (1 - k) * -8;
      }
      if (alpha > 0.01) {
        const barLift = this.camCutscene.barProgress > 0.001
          ? Math.round(Math.min(cv.height * 0.14, Math.max(46, cv.height * 0.115)) * this.camCutscene.barProgress) + 12
          : 0;
        const maxCardW = Math.max(180, Math.min(340, cv.width * 0.42));
        const cardH = 44;
        const padX = 12;
        const iconW = 24;
        const leftGap = 20;

        c.save();
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalAlpha = alpha;

        c.font = '600 10.5px Inter, "Segoe UI", sans-serif';
        const labelTxt = 'Сейчас играет:';
        const labelW = c.measureText(labelTxt).width;

        c.font = '600 13px Inter, "Segoe UI", sans-serif';
        let titleTxt = np.title;
        const availTitleW = maxCardW - padX * 2 - iconW - 8;
        if (c.measureText(titleTxt).width > availTitleW) {
          while (titleTxt.length > 1 && c.measureText(titleTxt + '…').width > availTitleW) {
            titleTxt = titleTxt.slice(0, -1);
          }
          titleTxt += '…';
        }
        const titleW = c.measureText(titleTxt).width;
        const cardW = Math.min(maxCardW, Math.max(168, Math.ceil(Math.max(labelW, titleW) + padX * 2 + iconW + 8)));
        const cardX = leftGap + slideX;
        const cardY = cv.height - 20 - barLift - cardH;

        c.shadowColor = 'rgba(0, 0, 0, 0.48)';
        c.shadowBlur = 14;
        c.shadowOffsetY = 4;
        c.fillStyle = 'rgba(13, 16, 24, 0.90)';
        c.beginPath();
        c.roundRect(cardX, cardY, cardW, cardH, 8);
        c.fill();

        c.shadowColor = 'transparent';
        c.shadowBlur = 0;
        c.shadowOffsetY = 0;
        c.strokeStyle = 'rgba(148, 163, 184, 0.24)';
        c.lineWidth = 1;
        c.stroke();

        // Crisp left accent stripe
        c.save();
        c.beginPath();
        c.roundRect(cardX, cardY, cardW, cardH, 8);
        c.clip();
        c.fillStyle = '#f59e0b';
        c.fillRect(cardX, cardY, 3, cardH);
        c.restore();

        // Minimal audio waveform bars glyph
        const gx = cardX + padX + 2;
        const gy = cardY + cardH / 2;
        c.fillStyle = '#fbbf24';
        c.fillRect(gx, gy - 3, 2.5, 6);
        c.fillRect(gx + 5, gy - 7, 2.5, 14);
        c.fillRect(gx + 10, gy - 5, 2.5, 10);
        c.fillRect(gx + 15, gy - 2, 2.5, 4);

        const textX = gx + iconW;
        c.textAlign = 'left';
        c.textBaseline = 'top';
        c.font = '600 10.5px Inter, "Segoe UI", sans-serif';
        c.fillStyle = '#94a3b8';
        c.fillText(labelTxt, textX, cardY + 7);

        c.font = '600 13px Inter, "Segoe UI", sans-serif';
        c.fillStyle = '#f8fafc';
        c.fillText(titleTxt, textX, cardY + 21);

        c.restore();
      }
    }
  },

  drawRubberBand(c, zoom) {
    const b = this.boxSelect, x0 = Math.min(b.start.x, b.current.x), y0 = Math.min(b.start.y, b.current.y);
    const w = Math.abs(b.start.x - b.current.x), h = Math.abs(b.start.y - b.current.y);
    c.save();
    c.fillStyle = 'rgba(79, 128, 255, 0.15)'; c.strokeStyle = '#4f80ff'; c.lineWidth = 1 / zoom;
    c.setLineDash([4 / zoom, 4 / zoom]);
    c.fillRect(x0, y0, w, h); c.strokeRect(x0, y0, w, h);
    c.restore();
  },

  _isColorLight(hex) {
    if (typeof hex !== 'string') return false;
    const h = hex.trim().replace('#', '');
    if (h.length < 6) return false;
    const n = parseInt(h.slice(0, 6), 16);
    if (isNaN(n)) return false;
    const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    return lum > 0.55;
  },

  drawEditorGrid(c, zoom, cx, cy, bgCol = '#15171c') {
    let step = 32;
    while (step * zoom < 14 && step < 1024) step *= 2;
    const w = this.cv.width / zoom, h = this.cv.height / zoom;
    const x0 = Math.floor((cx - w / 2) / step) * step, x1 = cx + w / 2;
    const y0 = Math.floor((cy - h / 2) / step) * step, y1 = cy + h / 2;
    const lightBg = this._isColorLight(bgCol);
    c.lineWidth = 1 / zoom;
    c.strokeStyle = lightBg ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.05)';
    c.beginPath();
    for (let x = x0; x <= x1; x += step) {
      if (x !== 0) { c.moveTo(x, y0); c.lineTo(x, y1); }
    }
    for (let y = y0; y <= y1; y += step) {
      if (y !== 0) { c.moveTo(x0, y); c.lineTo(x1, y); }
    }
    c.stroke();

    if (x0 <= 0 && 0 <= x1) {
      c.strokeStyle = 'rgba(255,80,80,0.5)';
      c.beginPath(); c.moveTo(0, y0); c.lineTo(0, y1); c.stroke();
    }
    if (y0 <= 0 && 0 <= y1) {
      c.strokeStyle = 'rgba(80,255,80,0.5)';
      c.beginPath(); c.moveTo(x0, 0); c.lineTo(x1, 0); c.stroke();
    }
  },

  drawSpriteObject(c, o, camZoom = 0, skipOverlay = false) {
    const s = Level.data.sprites[o.spriteId];
    c.save();
    c.translate(o.x, o.y);
    c.rotate((o.rotation || 0) * Math.PI / 180);

    const scaleX = o.flipX ? -1 : 1;
    const scaleY = o.flipY ? -1 : 1;
    c.scale(scaleX, scaleY);

    const prevAlpha = c.globalAlpha;
    const itemOpacity = o.opacity !== undefined ? o.opacity : 1.0;
    const editHideFactor = (this.mode === 'edit' && o.visible === false) ? 0.25 : 1.0;
    c.globalAlpha = prevAlpha * itemOpacity * editHideFactor;

    if (o.type === 'image') {
      const img = ImageStore.get(o.imageId);
      if (img) {
        c.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in c) c.imageSmoothingQuality = (camZoom > 0 && camZoom < 0.75) ? 'medium' : 'high';
        c.drawImage(img, -o.w / 2, -o.h / 2, o.w, o.h);
      } else if (!Level.data.images?.[o.imageId]) { c.fillStyle = '#ff00ff'; c.fillRect(-o.w / 2, -o.h / 2, o.w, o.h); }
    } else if (s) drawSpriteContent(c, s, o.w, o.h, camZoom);
    else { c.fillStyle = '#ff00ff'; c.fillRect(-o.w / 2, -o.h / 2, o.w, o.h); }

    c.globalAlpha = prevAlpha;
    c.restore();

    if (!skipOverlay && this.mode === 'edit') {
      const z = 1 / this.cam.zoom;
      const cm = Level.getCollisionMode(o);
      if (cm !== 'none' || o.locked) {
        c.save();
        c.translate(o.x, o.y);
        if (o.rotation) c.rotate((o.rotation || 0) * Math.PI / 180);
        if (o.locked) { c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(-o.w / 2, -o.h / 2, o.w, o.h); }
        if (cm === 'complex') {
          c.strokeStyle = 'rgba(251,146,60,0.92)'; c.lineWidth = 1.5 * z; c.setLineDash([4 * z, 2.5 * z]);
          this._strokeComplexOverlay(c, o);
        } else if (cm === 'simple') {
          c.strokeStyle = 'rgba(255,90,90,0.85)'; c.lineWidth = 1.5 * z; c.setLineDash([4 * z, 3 * z]);
          c.strokeRect(-o.w / 2, -o.h / 2, o.w, o.h);
        }
        c.restore();
      }
    }
  },

  // Предрасчёт чанков для структуры (пол и стены с рёбрами рендерятся в ленивые offscreen-чанки без потери чёткости)
  _drawList(prep, isSideView = (typeof Level !== 'undefined' && Level.isSideView?.())) {
    if (prep._dl && prep._dl.isSideView === isSideView) return prep._dl;
    if (prep._dl && prep._dl.dispose) prep._dl.dispose();
    const CHUNK = 512;
    const isMobileMem = !!(this._isTouchDevice && this._isTouchDevice());
    const SCALE = isMobileMem ? 1 : 2; // 1x on mobile cuts canvas RAM 4x (prevents Safari null getContext)
    const MAX_DL_CHUNKS = isMobileMem ? 40 : 160;
    const PAD = 1;   // 1 world-unit перехлёст между чанками убирает чёрные полосы/щели на швах при дробном зуме

    const floors = prep.floors.map(f => {
      const alt = (Math.round(f.x / f.s) + Math.round(f.y / f.s)) & 1;
      const isIce = !!(prep.iceSet && prep.iceSet.has(`${f.x},${f.y}`));
      const c = isSideView ? (alt ? shadeHex(f.c, -0.10) : shadeHex(f.c, 0.04)) : (alt ? shadeHex(f.c, -0.08) : f.c);
      return { x: f.x, y: f.y, s: f.s, baseC: f.c, c, isIce, alt: !!alt };
    });

    const floorEdges = [];
    if (isSideView && prep.floors.length) {
      const hasSolidOrFloor = (x, y) => prep.floorSet.has(`${x},${y}`) || prep.wallSet.has(`${x},${y}`);
      prep.floors.forEach(f => {
        const s = f.s, e = Math.max(1, Math.min(3, s / 8));
        if (!hasSolidOrFloor(f.x, f.y - s)) floorEdges.push({ x: f.x, y: f.y, w: s, h: e, c: shadeHex(f.c, 0.30) });
        if (!hasSolidOrFloor(f.x, f.y + s)) floorEdges.push({ x: f.x, y: f.y + s - e, w: s, h: e, c: shadeHex(f.c, -0.32) });
        if (!hasSolidOrFloor(f.x - s, f.y)) floorEdges.push({ x: f.x, y: f.y, w: e, h: s, c: shadeHex(f.c, -0.18) });
        if (!hasSolidOrFloor(f.x + s, f.y)) floorEdges.push({ x: f.x + s - e, y: f.y, w: e, h: s, c: shadeHex(f.c, -0.18) });
      });
    }

    const walls = isSideView
      ? prep.walls.map(w => {
          const alt = (Math.round(w.x / w.s) + Math.round(w.y / w.s)) & 1;
          return { x: w.x, y: w.y, s: w.s, c: alt ? shadeHex(w.c, -0.09) : w.c };
        })
      : prep.walls;

    const edges = [];
    prep.walls.forEach(w => {
      const s = w.s, e = Math.max(1, Math.min(3, s / 8));
      const has = (dx, dy) => prep.wallSet.has(`${w.x + dx * s},${w.y + dy * s}`);
      if (!has(0, -1)) edges.push({ x: w.x, y: w.y, w: s, h: e, c: shadeHex(w.c, 0.35) });
      if (!has(0, 1))  edges.push({ x: w.x, y: w.y + s - e, w: s, h: e, c: shadeHex(w.c, -0.35) });
      if (!has(-1, 0)) edges.push({ x: w.x, y: w.y, w: e, h: s, c: shadeHex(w.c, -0.2) });
      if (!has(1, 0))  edges.push({ x: w.x + s - e, y: w.y, w: e, h: s, c: shadeHex(w.c, -0.2) });
    });

    const floorBuckets = new Map();
    const wallBuckets = new Map();
    const waterBuckets = new Map();
    const addCellToBuckets = (buckets, x0, y0, w, h, item, kind) => {
      const cGx0 = Math.floor(x0 / CHUNK), cGx1 = Math.floor((x0 + w - 0.001) / CHUNK);
      const cGy0 = Math.floor(y0 / CHUNK), cGy1 = Math.floor((y0 + h - 0.001) / CHUNK);
      const gx0 = Math.floor((x0 - PAD) / CHUNK), gx1 = Math.floor((x0 + w + PAD - 0.001) / CHUNK);
      const gy0 = Math.floor((y0 - PAD) / CHUNK), gy1 = Math.floor((y0 + h + PAD - 0.001) / CHUNK);
      for (let gy = gy0; gy <= gy1; gy++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          const key = `${gx},${gy}`;
          let b = buckets.get(key);
          if (!b) { b = { gx, gy, hasCore: false, minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, items: [], extra: [] }; buckets.set(key, b); }
          if (gx >= cGx0 && gx <= cGx1 && gy >= cGy0 && gy <= cGy1) b.hasCore = true;
          if (x0 < b.minX) b.minX = x0;
          if (y0 < b.minY) b.minY = y0;
          if (x0 + w > b.maxX) b.maxX = x0 + w;
          if (y0 + h > b.maxY) b.maxY = y0 + h;
          if (kind === 'extra') b.extra.push(item); else b.items.push(item);
        }
      }
    };

    for (const f of floors) addCellToBuckets(floorBuckets, f.x, f.y, f.s, f.s, f, 'main');
    for (const e of floorEdges) addCellToBuckets(floorBuckets, e.x, e.y, e.w, e.h, e, 'extra');
    for (const w of walls) addCellToBuckets(wallBuckets, w.x, w.y, w.s, w.s, w, 'main');
    for (const e of edges) addCellToBuckets(wallBuckets, e.x, e.y, e.w, e.h, e, 'extra');
    if (prep.waters && prep.waters.length) {
      for (const wa of prep.waters) addCellToBuckets(waterBuckets, wa.x, wa.y, wa.s, wa.s, wa, 'main');
    }

    const floorChunks = new Map();
    const wallChunks = new Map();
    const waterChunks = new Map();
    let cachedWaterCol = '';

    const getChunkCanvas = (buckets, cacheMap, key, drawFn) => {
      let cached = cacheMap.get(key);
      if (cached !== undefined) {
        if (cached) { cacheMap.delete(key); cacheMap.set(key, cached); }
        return cached;
      }
      const b = buckets.get(key);
      if (!b || !b.hasCore) { cacheMap.set(key, null); return null; }
      const x0 = Math.max(b.gx * CHUNK - PAD, Math.floor(b.minX));
      const y0 = Math.max(b.gy * CHUNK - PAD, Math.floor(b.minY));
      const x1 = Math.min((b.gx + 1) * CHUNK + PAD, Math.ceil(b.maxX));
      const y1 = Math.min((b.gy + 1) * CHUNK + PAD, Math.ceil(b.maxY));
      const bw = Math.max(1, x1 - x0), bh = Math.max(1, y1 - y0);
      while (cacheMap.size >= MAX_DL_CHUNKS) {
        const oldestKey = cacheMap.keys().next().value;
        const oldest = cacheMap.get(oldestKey);
        if (oldest && oldest.cv) { oldest.cv.width = 0; oldest.cv.height = 0; }
        cacheMap.delete(oldestKey);
      }
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(bw * SCALE));
      cv.height = Math.max(1, Math.round(bh * SCALE));
      const cx = cv.getContext('2d');
      if (!cx) {
        cv.width = 0; cv.height = 0;
        cacheMap.set(key, null);
        return null;
      }
      cx.scale(SCALE, SCALE);
      cx.translate(-x0, -y0);
      drawFn(cx, b);
      cached = { cv, x: x0, y: y0, w: bw, h: bh };
      cacheMap.set(key, cached);
      return cached;
    };

    return prep._dl = {
      isSideView, floors, edges, CHUNK,
      getFloorChunk: (key) => getChunkCanvas(floorBuckets, floorChunks, key, (cx, b) => {
        for (const f of b.items) {
          if (f.isIce && typeof drawIceCell === 'function') {
            drawIceCell(cx, f.x, f.y, f.s, f.baseC, f.alt, isSideView);
          } else {
            cx.fillStyle = f.c;
            cx.fillRect(f.x, f.y, f.s + 0.08, f.s + 0.08);
          }
        }
        for (const e of b.extra) { cx.fillStyle = e.c; cx.fillRect(e.x, e.y, e.w, e.h); }
      }),
      getWallChunk: (key) => getChunkCanvas(wallBuckets, wallChunks, key, (cx, b) => {
        for (const w of b.items) { cx.fillStyle = w.c; cx.fillRect(w.x, w.y, w.s + 0.08, w.s + 0.08); }
        for (const e of b.extra) { cx.fillStyle = e.c; cx.fillRect(e.x, e.y, e.w, e.h); }
      }),
      getWaterStaticChunk: (key, waterCol) => {
        if (cachedWaterCol !== waterCol) {
          for (const ch of waterChunks.values()) { if (ch && ch.cv) { ch.cv.width = 0; ch.cv.height = 0; } }
          waterChunks.clear();
          cachedWaterCol = waterCol;
        }
        return getChunkCanvas(waterBuckets, waterChunks, key, (cx, b) => {
          cx.fillStyle = waterCol;
          for (const w of b.items) cx.fillRect(w.x, w.y, w.s + 0.08, w.s + 0.08);
          cx.fillStyle = 'rgba(0, 0, 0, 0.18)';
          for (const w of b.items) {
            if (((Math.round(w.x / w.s) + Math.round(w.y / w.s)) & 1) === 0) cx.fillRect(w.x, w.y, w.s + 0.08, w.s + 0.08);
          }
          cx.fillStyle = 'rgba(255, 255, 255, 0.11)';
          for (const w of b.items) {
            if (((Math.round(w.x / w.s) + Math.round(w.y / w.s)) & 1) !== 0) cx.fillRect(w.x, w.y, w.s + 0.08, w.s + 0.08);
          }
        });
      },
      dispose: () => {
        for (const ch of floorChunks.values()) { if (ch && ch.cv) { ch.cv.width = 0; ch.cv.height = 0; } }
        for (const ch of wallChunks.values()) { if (ch && ch.cv) { ch.cv.width = 0; ch.cv.height = 0; } }
        for (const ch of waterChunks.values()) { if (ch && ch.cv) { ch.cv.width = 0; ch.cv.height = 0; } }
        floorChunks.clear();
        wallChunks.clear();
        waterChunks.clear();
      }
    };
  },

  _localViewBox(o, viewBounds) {
    if (!viewBounds) return null;
    if (!o.rotation) {
      return {
        minX: viewBounds.minX - o.x, maxX: viewBounds.maxX - o.x,
        minY: viewBounds.minY - o.y, maxY: viewBounds.maxY - o.y
      };
    }
    const pts = [
      this.toLocal(o, viewBounds.minX, viewBounds.minY),
      this.toLocal(o, viewBounds.maxX, viewBounds.minY),
      this.toLocal(o, viewBounds.maxX, viewBounds.maxY),
      this.toLocal(o, viewBounds.minX, viewBounds.maxY)
    ];
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, maxX, minY, maxY };
  },

  drawBuildObject(c, o, fx, zoom, fxLights, viewBounds = null) {
    const isSide = typeof Level !== 'undefined' && Level.isSideView?.();
    const prep = getPrep(o), dl = this._drawList(prep, isSide);
    const localBox = this._localViewBox(o, viewBounds);
    const CHUNK = dl.CHUNK;
    const gx0 = localBox ? Math.floor(localBox.minX / CHUNK) : Math.floor(-o.w / 2 / CHUNK) - 1;
    const gx1 = localBox ? Math.floor(localBox.maxX / CHUNK) : Math.floor(o.w / 2 / CHUNK) + 1;
    const gy0 = localBox ? Math.floor(localBox.minY / CHUNK) : Math.floor(-o.h / 2 / CHUNK) - 1;
    const gy1 = localBox ? Math.floor(localBox.maxY / CHUNK) : Math.floor(o.h / 2 / CHUNK) + 1;

    c.save();
    if (o.opacity !== undefined && o.opacity < 1) {
      c.globalAlpha *= Math.max(0, o.opacity);
    }
    c.translate(o.x, o.y); c.rotate((o.rotation || 0) * Math.PI / 180);
    c.shadowColor = 'transparent';

    if (fx && typeof FX !== 'undefined' && Level.data.visual.shadows > 0) {
      const shadowSolids = isSide ? prep.sideSolids : prep.walls;
      if (isSide && shadowSolids.length > 0) {
        FX.drawWallShadow(c, o, shadowSolids, zoom, fxLights, prep, viewBounds);
      }
    }

    c.save();
    c.beginPath();
    c.rect(-o.w / 2, -o.h / 2, o.w, o.h);
    c.clip();

    const prevSmooth = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = false;
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const ch = dl.getFloorChunk(`${gx},${gy}`);
        if (ch) c.drawImage(ch.cv, ch.x, ch.y, ch.w, ch.h);
      }
    }
    c.imageSmoothingEnabled = prevSmooth;

    if (!isSide && fx && typeof FX !== 'undefined' && Level.data.visual.shadows > 0 && prep.walls.length > 0) {
      FX.drawWallShadow(c, o, prep.walls, zoom, fxLights, prep, viewBounds);
    }

    if (prep.waters && prep.waters.length) {
      const s = prep.waters[0].s || 16;
      const waterCol = Level.getCurrentLevel().waterColor || '#0284c7';
      const animateWater = this.mode === 'play' ? (s * zoom >= 8) : (zoom >= 0.95 && s * zoom >= 16);

      if (!animateWater) {
        c.imageSmoothingEnabled = false;
        for (let gy = gy0; gy <= gy1; gy++) {
          for (let gx = gx0; gx <= gx1; gx++) {
            const ch = dl.getWaterStaticChunk(`${gx},${gy}`, waterCol);
            if (ch) c.drawImage(ch.cv, ch.x, ch.y, ch.w, ch.h);
          }
        }
        c.imageSmoothingEnabled = prevSmooth;
      } else {
        const t = performance.now() / 1000;
        if (!prep._waterClip) {
          const clip = new Path2D();
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          for (let idx = 0; idx < prep.waters.length; idx++) {
            const w = prep.waters[idx];
            clip.rect(w.x, w.y, w.s, w.s);
            if (w.x < minX) minX = w.x;
            if (w.x + w.s > maxX) maxX = w.x + w.s;
            if (w.y < minY) minY = w.y;
            if (w.y + w.s > maxY) maxY = w.y + w.s;
          }
          const gIx0 = Math.floor((minX - 3) / s) - 3, gIx1 = Math.ceil((maxX + 3) / s);
          const gIy0 = Math.floor((minY - 3) / s) - 1, gIy1 = Math.ceil((maxY + 3) / s) + 1;
          const gW = gIx1 - gIx0 + 1, gH = gIy1 - gIy0 + 1;
          const mask = new Uint8Array(gW * gH);
          for (let idx = 0; idx < prep.waters.length; idx++) {
            const w = prep.waters[idx];
            const ix0 = Math.floor((w.x - 3) / s) - 3, ix1 = Math.ceil((w.x + w.s + 3) / s);
            const iy0 = Math.floor((w.y - 3) / s) - 1, iy1 = Math.ceil((w.y + w.s + 3) / s) + 1;
            for (let jj = iy0; jj <= iy1; jj++) {
              const rowOff = (jj - gIy0) * gW;
              for (let ii = ix0; ii <= ix1; ii++) mask[rowOff + (ii - gIx0)] = 1;
            }
          }
          prep._waterClip = clip;
          prep._waterMask = mask;
          prep._waterGridMeta = { gIx0, gIx1, gIy0, gIy1, gW };
          prep._waterBounds = { minX, maxX, minY, maxY };
        }

        const wb = prep._waterBounds;
        const vMinX = localBox ? Math.max(wb.minX, localBox.minX - 8) : wb.minX;
        const vMaxX = localBox ? Math.min(wb.maxX, localBox.maxX + 8) : wb.maxX;
        const vMinY = localBox ? Math.max(wb.minY, localBox.minY - 8) : wb.minY;
        const vMaxY = localBox ? Math.min(wb.maxY, localBox.maxY + 8) : wb.maxY;

        if (vMinX < vMaxX && vMinY < vMaxY) {
          c.save();
          c.clip(prep._waterClip);
          c.fillStyle = waterCol;
          c.fillRect(vMinX, vMinY, vMaxX - vMinX, vMaxY - vMinY);

          // Течение вправо. Период шахматки = 2*s, поэтому модуль даёт бесшовный цикл
          const off = (t * 14) % (2 * s);
          const A = 2.2, F = 0.05;
          const t1 = t * 1.8, t2 = t * 2.4;
          const sub = 4, k = s / sub;
          const dark = new Path2D(), light = new Path2D();

          const gm = prep._waterGridMeta, mask = prep._waterMask;
          const i0 = Math.max(gm.gIx0, Math.floor((vMinX - off) / s) - 1);
          const i1 = Math.min(gm.gIx1, Math.ceil((vMaxX - off) / s) + 1);
          const j0 = Math.max(gm.gIy0, Math.floor(vMinY / s) - 1);
          const j1 = Math.min(gm.gIy1, Math.ceil(vMaxY / s) + 1);

          if (i0 <= i1 && j0 <= j1) {
            const cols = (i1 - i0 + 1) * sub + 1;
            const rows = (j1 - j0 + 1) * sub + 1;
            if (!this._wColX || this._wColX.length < cols) {
              this._wColX = new Float64Array(cols + 32);
              this._wColDy = new Float64Array(cols + 32);
            }
            if (!this._wRowY || this._wRowY.length < rows) {
              this._wRowY = new Float64Array(rows + 32);
              this._wRowDx = new Float64Array(rows + 32);
            }
            const colX = this._wColX, colDy = this._wColDy, rowY = this._wRowY, rowDx = this._wRowDx;
            const baseX = i0 * s + off, baseY = j0 * s;
            for (let ci = 0; ci < cols; ci++) {
              const x = baseX + ci * k;
              colX[ci] = x;
              colDy[ci] = Math.sin(x * F - t2) * A;
            }
            for (let ri = 0; ri < rows; ri++) {
              const y = baseY + ri * k;
              rowY[ri] = y;
              rowDx[ri] = Math.sin(y * F + t1) * A;
            }

            for (let j = j0; j <= j1; j++) {
              const rowOff = (j - gm.gIy0) * gm.gW;
              const rBase = (j - j0) * sub;
              const rEnd = rBase + sub;
              const y0 = rowY[rBase], dxTop = rowDx[rBase];
              const y1 = rowY[rEnd], dxBot = rowDx[rEnd];
              for (let i = i0; i <= i1; i++) {
                if (!mask[rowOff + (i - gm.gIx0)]) continue;
                const cBase = (i - i0) * sub;
                const cEnd = cBase + sub;
                const x0 = colX[cBase], dyLeft = colDy[cBase];
                const x1 = colX[cEnd], dyRight = colDy[cEnd];
                const p = ((i + j) & 1) ? light : dark;
                p.moveTo(x0 + dxTop, y0 + dyLeft);
                for (let n = 1; n <= sub; n++) p.lineTo(colX[cBase + n] + dxTop, y0 + colDy[cBase + n]);
                for (let n = 1; n <= sub; n++) p.lineTo(x1 + rowDx[rBase + n], rowY[rBase + n] + dyRight);
                for (let n = 1; n <= sub; n++) p.lineTo(colX[cEnd - n] + dxBot, y1 + colDy[cEnd - n]);
                for (let n = 1; n < sub; n++) p.lineTo(x0 + rowDx[rEnd - n], rowY[rEnd - n] + dyLeft);
                p.closePath();
              }
            }

            c.fillStyle = 'rgba(0, 0, 0, 0.18)';
            c.fill(dark);
            c.fillStyle = 'rgba(255, 255, 255, 0.11)';
            c.fill(light);
          }
          c.restore();
        }
      }
    }

    c.imageSmoothingEnabled = false;
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const ch = dl.getWallChunk(`${gx},${gy}`);
        if (ch) c.drawImage(ch.cv, ch.x, ch.y, ch.w, ch.h);
      }
    }
    c.imageSmoothingEnabled = prevSmooth;
    c.restore();

    if (this.mode === 'edit' && o.locked) {
      c.fillStyle = 'rgba(0,0,0,0.28)';
      c.fillRect(-o.w / 2, -o.h / 2, o.w, o.h);
    }
    c.restore();
  },

  drawMarker(c, o, skipLightRing = false) {
    if (!o || o.type === 'script' || o.type === 'teleportTrigger' || o.type === 'tweakGroup') return;
    if (this.mode === 'play' && o.type === 'devText') return;
    const activeZoom = this.mode === 'play' ? this.play.zoom : this.cam.zoom;
    const z = 1 / Math.max(0.05, activeZoom);
    let mx = o.x, my = o.y;
    if (o.type === 'prompt' && o.parent) {
      const par = Level.getObject(o.parent);
      if (par && par.type !== 'folder' && par.type !== 'tweakGroup' && par.type !== 'teleportTrigger' && o.prompt) {
        mx = par.x + (o.prompt.offsetX ?? 0);
        my = par.y + (o.prompt.offsetY ?? -30);
        o.x = mx; o.y = my;
      }
    }
    c.save();
    c.translate(mx, my);
    if (o.type === 'playerSpawn') {
      c.strokeStyle = '#4ade80'; c.fillStyle = 'rgba(74,222,128,0.2)'; c.lineWidth = 2 * z;
      c.beginPath(); c.arc(0, 0, 12, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(-6, 0); c.lineTo(6, 0); c.moveTo(0, -6); c.lineTo(0, 6); c.stroke();
    } else if (o.type === 'pointLight') {
      const L = o.light;
      if (!skipLightRing) {
        c.strokeStyle = 'rgba(255,220,120,0.35)'; c.lineWidth = z; c.setLineDash([4 * z, 4 * z]);
        c.beginPath(); c.arc(0, 0, L.radius, 0, Math.PI * 2); c.stroke();
        c.setLineDash([]);
      }
      c.fillStyle = L.color; c.strokeStyle = '#000'; c.lineWidth = 1.5 * z;
      c.beginPath(); c.arc(0, 0, 7, 0, Math.PI * 2); c.fill(); c.stroke();
    } else if (o.type === 'prompt') {
      const sofaOnly = !!o.prompt?.allowSofas;
      c.strokeStyle = sofaOnly ? '#38bdf8' : '#eab308';
      c.fillStyle = sofaOnly ? 'rgba(56, 189, 248, 0.22)' : 'rgba(234, 179, 8, 0.25)';
      c.lineWidth = 2 * z;
      c.beginPath(); c.arc(0, 0, 13, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = '#ffffff'; c.font = 'bold 9px Inter, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText((o.prompt && o.prompt.keyCode) || 'E', 0, 0);
      if (sofaOnly) {
        c.fillStyle = '#38bdf8'; c.font = 'bold 6.5px Inter, sans-serif';
        c.fillText('SOFA', 0, 19);
      }
    } else if (o.type === 'explosion') {
      const R = (o.fx && o.fx.radius) || 46;
      c.strokeStyle = 'rgba(251,146,60,0.4)'; c.lineWidth = z; c.setLineDash([4 * z, 4 * z]);
      c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
      c.fillStyle = 'rgba(30,20,12,0.85)'; c.strokeStyle = '#fb923c'; c.lineWidth = 2 * z;
      c.beginPath(); c.arc(0, 0, 13, 0, Math.PI * 2); c.fill(); c.stroke();
      [[0, 0, '#fff4c2'], [1, 0, '#fb923c'], [-1, 0, '#fb923c'], [0, 1, '#fb923c'], [0, -1, '#fb923c'],
       [2, 2, '#ef4444'], [-2, 2, '#ef4444'], [2, -2, '#ef4444'], [-2, -2, '#ef4444']].forEach(([gx, gy, col]) => {
        c.fillStyle = col; c.fillRect(gx * 4 - 2, gy * 4 - 2, 4, 4);
      });
    } else if (o.type === 'fire') {
      const fx = o.fx || {};
      const fw = Math.max(8, +fx.width || 24);
      const fh = Math.max(12, +fx.height || 44);
      const on = fx.enabled !== false && o.visible !== false;
      c.strokeStyle = on ? 'rgba(251,146,60,0.48)' : 'rgba(148,163,184,0.35)';
      c.lineWidth = z;
      c.setLineDash([4 * z, 3 * z]);
      c.strokeRect(-fw / 2, -fh, fw, fh);
      c.setLineDash([]);
      c.fillStyle = on ? 'rgba(251,146,60,0.9)' : '#64748b';
      c.strokeStyle = '#090b10';
      c.lineWidth = 1.5 * z;
      c.beginPath();
      c.arc(0, 0, 4.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    } else if (o.type === 'notes') {
      const fx = o.fx || {};
      const nw = Math.max(8, +fx.width || 28);
      const nh = Math.max(12, +fx.height || 44);
      const on = fx.enabled !== false && o.visible !== false;
      c.strokeStyle = on ? 'rgba(167,139,250,0.52)' : 'rgba(148,163,184,0.35)';
      c.lineWidth = z;
      c.setLineDash([4 * z, 3 * z]);
      c.strokeRect(-nw / 2, -nh, nw, nh);
      c.setLineDash([]);
      c.fillStyle = on ? '#a78bfa' : '#64748b';
      c.strokeStyle = '#090b10';
      c.lineWidth = 1.5 * z;
      c.beginPath();
      c.arc(0, 0, 4.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    } else if (o.type === 'spatialAudio') {
      const sa = o.spatialAudio || {};
      const R = Math.max(20, Number(sa.radius) || 260);
      const innerR = Math.max(0, Math.min(R, Number(sa.innerRadius) || 0));
      const isSel = this.selectedIds.has(o.id);
      const hasSound = !!sa.soundId;
      const active = sa.autoPlay !== false && hasSound;

      if (!skipLightRing || isSel) {
        if (isSel) {
          c.fillStyle = 'rgba(56, 189, 248, 0.05)';
          c.beginPath();
          c.arc(0, 0, R, 0, Math.PI * 2);
          c.fill();
        }
        c.strokeStyle = isSel ? 'rgba(56, 189, 248, 0.58)' : 'rgba(56, 189, 248, 0.28)';
        c.lineWidth = (isSel ? 1.5 : 1) * z;
        c.setLineDash([5 * z, 4 * z]);
        c.beginPath();
        c.arc(0, 0, R, 0, Math.PI * 2);
        c.stroke();
        c.setLineDash([]);

        if (innerR > 4) {
          c.strokeStyle = isSel ? 'rgba(56, 189, 248, 0.42)' : 'rgba(56, 189, 248, 0.16)';
          c.lineWidth = z;
          c.beginPath();
          c.arc(0, 0, innerR, 0, Math.PI * 2);
          c.stroke();
        }
      }

      if (!active && !isSel) c.globalAlpha = 0.65;
      c.fillStyle = 'rgba(11, 20, 34, 0.9)';
      c.strokeStyle = hasSound ? '#38bdf8' : '#64748b';
      c.lineWidth = 2 * z;
      c.beginPath();
      c.arc(0, 0, 12.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      c.strokeStyle = hasSound ? '#7dd3fc' : '#94a3b8';
      c.lineWidth = 1.6 * z;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(0, 0, 4.2, -Math.PI * 0.72, Math.PI * 0.72);
      c.stroke();
      c.beginPath();
      c.arc(0, 0, 7.6, -Math.PI * 0.62, Math.PI * 0.62);
      c.stroke();
      c.fillStyle = hasSound ? '#38bdf8' : '#94a3b8';
      c.beginPath();
      c.arc(0, 0, 2.2, 0, Math.PI * 2);
      c.fill();
    } else if (o.type === 'teleportPoint') {
      const isA = o.pointType === 'A';
      const col = isA ? '#38bdf8' : '#f59e0b';
      const bg = isA ? 'rgba(56, 189, 248, 0.25)' : 'rgba(245, 158, 11, 0.25)';
      if (o.prompt?.enabled === false) c.globalAlpha = 0.5;

      c.strokeStyle = col;
      c.fillStyle = bg;
      c.lineWidth = 2 * z;
      c.beginPath();
      c.arc(0, 0, 12, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      // Засечки снаружи круга вместо перекрещивающей букву крестовины
      c.beginPath();
      c.moveTo(-12, 0); c.lineTo(-8, 0);
      c.moveTo(8, 0);   c.lineTo(12, 0);
      c.moveTo(0, -12); c.lineTo(0, -8);
      c.moveTo(0, 8);   c.lineTo(0, 12);
      c.stroke();

      // Буква строго по центру (в мировых единицах, как и сам круг)
      c.fillStyle = '#ffffff';
      c.font = 'bold 11px monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(o.pointType || 'A', 0, 1);
    } else if (o.type === 'cameraTrigger') {
      c.lineCap = 'butt';
      c.lineJoin = 'miter';
      c.strokeStyle = '#38bdf8';
      c.fillStyle = 'rgba(56, 189, 248, 0.22)';
      c.lineWidth = Math.max(1.6, 1.8 * z);
      c.beginPath();
      c.arc(0, 0, 12, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      // Засечки по краям круга
      c.beginPath();
      c.moveTo(-12, 0); c.lineTo(-8.5, 0);
      c.moveTo(8.5, 0); c.lineTo(12, 0);
      c.moveTo(0, -12); c.lineTo(0, -8.5);
      c.moveTo(0, 8.5); c.lineTo(0, 12);
      c.stroke();

      // Векторная рамка видоискателя и центр объектива (строго прямые острые углы)
      c.strokeStyle = '#ffffff';
      c.lineWidth = Math.max(1.2, 1.4 * z);
      c.beginPath();
      c.moveTo(-5, -2.5); c.lineTo(-5, -5); c.lineTo(-2.5, -5);
      c.moveTo(2.5, -5);  c.lineTo(5, -5);  c.lineTo(5, -2.5);
      c.moveTo(5, 2.5);   c.lineTo(5, 5);   c.lineTo(2.5, 5);
      c.moveTo(-2.5, 5);  c.lineTo(-5, 5);  c.lineTo(-5, 2.5);
      c.stroke();

      c.beginPath();
      c.arc(0, 0, 2.2, 0, Math.PI * 2);
      c.stroke();
    } else if (o.type === 'ladder') {
      const hw = Math.max(4, (o.w || 28) * 0.5);
      const hh = Math.max(8, (o.h || 96) * 0.5);
      c.fillStyle = 'rgba(234, 179, 8, 0.11)';
      c.fillRect(-hw, -hh, hw * 2, hh * 2);

      // Dashed bounding box
      c.strokeStyle = 'rgba(234, 179, 8, 0.85)';
      c.lineWidth = 1.5 * z;
      c.setLineDash([4 * z, 3 * z]);
      c.strokeRect(-hw, -hh, hw * 2, hh * 2);
      c.setLineDash([]);

      // Rails & evenly spaced rungs inside the rectangle
      const railX = Math.max(2, hw - Math.min(5, hw * 0.28));
      c.strokeStyle = 'rgba(250, 204, 21, 0.8)';
      c.lineWidth = Math.max(1.2, 1.8 * z);
      c.beginPath();
      c.moveTo(-railX, -hh + 2); c.lineTo(-railX, hh - 2);
      c.moveTo(railX, -hh + 2);  c.lineTo(railX, hh - 2);
      const step = 12;
      for (let ry = -hh + 8; ry <= hh - 7; ry += step) {
        c.moveTo(-railX, ry); c.lineTo(railX, ry);
      }
      c.stroke();

      // Top & Bottom entry indicators
      c.lineWidth = Math.max(2, 2.4 * z);
      c.strokeStyle = '#38bdf8';
      c.beginPath(); c.moveTo(-hw, -hh); c.lineTo(hw, -hh); c.stroke();
      c.strokeStyle = '#4ade80';
      c.beginPath(); c.moveTo(-hw, hh); c.lineTo(hw, hh); c.stroke();

      c.font = `bold ${Math.max(5, Math.round(7 * Math.min(1.5, z)))}px "JetBrains Mono", monospace`;
      c.textAlign = 'center';
      c.fillStyle = '#38bdf8';
      c.textBaseline = 'bottom';
      c.fillText('TOP', 0, -hh - 2 * z);
      c.fillStyle = '#4ade80';
      c.textBaseline = 'top';
      c.fillText('BTM', 0, hh + 2 * z);
    } else if (o.type === 'devText') {
      if (this.mode === 'play') { c.restore(); return; }
      const w = Math.max(24, Math.abs(o.w || 160));
      const h = Math.max(18, Math.abs(o.h || 52));
      if (o.rotation) c.rotate(o.rotation * Math.PI / 180);
      c.fillStyle = 'rgba(15, 23, 42, 0.36)';
      c.fillRect(-w * 0.5, -h * 0.5, w, h);
      if (o.locked) {
        c.fillStyle = 'rgba(0, 0, 0, 0.22)';
        c.fillRect(-w * 0.5, -h * 0.5, w, h);
      }
      c.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      c.lineWidth = Math.max(0.8, 1.1 * z);
      c.setLineDash([4 * z, 3 * z]);
      c.strokeRect(-w * 0.5, -h * 0.5, w, h);
      c.setLineDash([]);

      const text = String(o.text ?? '');
      if (text) {
        const fs = Math.max(6, Math.min(72, Number(o.fontSize) || 13));
        const padX = 6, padY = 4;
        const maxW = Math.max(8, w - padX * 2);
        c.save();
        c.beginPath();
        c.rect(-w * 0.5 + 2, -h * 0.5 + 2, Math.max(1, w - 4), Math.max(1, h - 4));
        c.clip();
        c.font = `500 ${fs}px Inter, system-ui, -apple-system, sans-serif`;
        c.fillStyle = o.textColor || '#e2e8f0';
        c.textAlign = 'left';
        c.textBaseline = 'top';
        const lh = fs * 1.28;
        const lines = [];
        text.split('\n').forEach(par => {
          const words = par.split(/\s+/).filter(Boolean);
          if (!words.length) { lines.push(''); return; }
          let cur = '';
          for (let wi = 0; wi < words.length; wi++) {
            const word = words[wi];
            const test = cur ? cur + ' ' + word : word;
            if (c.measureText(test).width <= maxW || !cur) {
              cur = test;
            } else {
              lines.push(cur);
              cur = word;
            }
          }
          if (cur) lines.push(cur);
        });
        let ty = -h * 0.5 + padY;
        const tx = -w * 0.5 + padX;
        for (let li = 0; li < lines.length; li++) {
          if (ty > h * 0.5) break;
          c.fillText(lines[li], tx, ty);
          ty += lh;
        }
        c.restore();
      }
    }
    c.restore();
  },

  drawSofaObject(c, o, camZoom = 0, skipOverlay = false) {
    const w = Math.max(12, Math.abs(o.w || 34));
    const h = Math.max(18, Math.abs(o.h || 76));
    c.save();
    c.translate(o.x, o.y);
    if (o.rotation) c.rotate(o.rotation * Math.PI / 180);
    c.scale(o.flipX ? -1 : 1, o.flipY ? -1 : 1);

    const prevAlpha = c.globalAlpha;
    const itemOpacity = o.opacity !== undefined ? o.opacity : 1.0;
    const editHideFactor = (this.mode === 'edit' && o.visible === false) ? 0.25 : 1.0;
    c.globalAlpha = prevAlpha * itemOpacity * editHideFactor;

    c.fillStyle = o.color || '#2552e0';
    c.fillRect(-w * 0.5, -h * 0.5, w, h);

    const backW = Math.max(4, w * (10 / 34));
    const armH = Math.max(3, h * (8 / 76));
    c.fillStyle = 'rgba(0, 0, 0, 0.42)';
    c.fillRect(-w * 0.5, -h * 0.5, backW, h);
    c.fillRect(-w * 0.5, -h * 0.5, w, armH);
    c.fillRect(-w * 0.5, h * 0.5 - armH, w, armH);

    const seamY = h * (12 / 76);
    c.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-w * 0.5 + backW, -seamY);
    c.lineTo(w * 0.5 - 2, -seamY);
    c.moveTo(-w * 0.5 + backW, seamY);
    c.lineTo(w * 0.5 - 2, seamY);
    c.stroke();

    c.globalAlpha = prevAlpha;
    c.restore();

    if (!skipOverlay && this.mode === 'edit') {
      const z = 1 / this.cam.zoom;
      const cm = Level.getCollisionMode(o);
      if (cm !== 'none' || o.locked) {
        c.save();
        c.translate(o.x, o.y);
        if (o.rotation) c.rotate(o.rotation * Math.PI / 180);
        if (o.locked) { c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(-w * 0.5, -h * 0.5, w, h); }
        if (cm === 'simple') {
          c.strokeStyle = 'rgba(255,90,90,0.85)'; c.lineWidth = 1.5 * z; c.setLineDash([4 * z, 3 * z]);
          c.strokeRect(-w * 0.5, -h * 0.5, w, h);
        }
        c.restore();
      }
    }
  },

  drawFragilePlankObject(c, o, camZoom = 0, skipOverlay = false) {
    const w = Math.max(16, Math.abs(o.w || 64));
    const h = Math.max(6, Math.abs(o.h || 14));
    const baseCol = o.color || '#a16207';
    const prog = Math.max(0, Math.min(1, Number(o._breakProgress || 0)));
    const shakeX = (!o._broken && prog > 0.05) ? (Math.sin(performance.now() * 0.09) * 1.4 * prog) : 0;
    const shakeY = (!o._broken && prog > 0.05) ? (Math.cos(performance.now() * 0.12) * 0.7 * prog) : 0;

    c.save();
    c.translate(o.x + shakeX, o.y + shakeY);
    if (o.rotation) c.rotate(o.rotation * Math.PI / 180);

    const prevAlpha = c.globalAlpha;
    const itemOpacity = o.opacity !== undefined ? o.opacity : 1.0;
    const editHideFactor = (this.mode === 'edit' && o.visible === false) ? 0.25 : 1.0;
    c.globalAlpha = prevAlpha * itemOpacity * editHideFactor;

    if (o._broken) {
      const stubW = Math.max(6, Math.min(16, w * 0.18));
      c.globalAlpha *= 0.65;
      // Left snapped stub (solid fill)
      c.save();
      c.translate(-w * 0.5, 0);
      c.rotate(0.32);
      c.fillStyle = baseCol;
      c.fillRect(0, -h * 0.5, stubW, h);
      c.restore();
      // Right snapped stub (solid fill)
      c.save();
      c.translate(w * 0.5, 0);
      c.rotate(-0.32);
      c.fillStyle = baseCol;
      c.fillRect(-stubW, -h * 0.5, stubW, h);
      c.restore();
    } else {
      // Pure solid color fill
      c.fillStyle = baseCol;
      c.fillRect(-w * 0.5, -h * 0.5, w, h);

      // Progressive crack animation when strained
      if (prog > 0.01) {
        const traceCracks = (dx, dy) => {
          c.beginPath();
          c.moveTo(-w * 0.06 + dx, -h * 0.5 + dy);
          c.lineTo(w * 0.03 + dx, -h * (0.5 - 0.45 * prog) + dy);
          if (prog > 0.3) {
            c.lineTo(-w * 0.04 + dx, h * (prog * 0.45 - 0.1) + dy);
            c.moveTo(w * 0.03 + dx, -h * 0.05 + dy);
            c.lineTo(w * (0.08 + 0.09 * prog) + dx, h * 0.22 * prog + dy);
          }
          if (prog > 0.65) {
            c.moveTo(-w * 0.15 + dx, h * 0.5 + dy);
            c.lineTo(-w * 0.04 + dx, h * (0.5 - 0.45 * prog) + dy);
          }
          c.stroke();
        };
        if (prog > 0.45) {
          c.strokeStyle = 'rgba(255, 244, 229, 0.48)';
          c.lineWidth = 1.0 + prog * 0.8;
          traceCracks(0.7, 0.5);
        }
        c.strokeStyle = 'rgba(15, 10, 4, 0.86)';
        c.lineWidth = 1.25 + prog * 1.15;
        traceCracks(0, 0);
      }
    }

    c.globalAlpha = prevAlpha;
    c.restore();

    if (!skipOverlay && this.mode === 'edit') {
      const z = 1 / this.cam.zoom;
      const cm = Level.getCollisionMode(o);
      if (cm !== 'none' || o.locked) {
        c.save();
        c.translate(o.x, o.y);
        if (o.rotation) c.rotate(o.rotation * Math.PI / 180);
        if (o.locked) { c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(-w * 0.5, -h * 0.5, w, h); }
        if (cm === 'simple') {
          c.strokeStyle = 'rgba(255,90,90,0.85)'; c.lineWidth = 1.5 * z; c.setLineDash([4 * z, 3 * z]);
          c.strokeRect(-w * 0.5, -h * 0.5, w, h);
        }
        c.restore();
      }
    }
  },

  _resetPhysicsAndPlanks(markPlayDynamics = false) {
    const objs = (typeof Level !== 'undefined' && Level.data?.objects) ? Level.data.objects : [];
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      if (!o) continue;
      delete o._physVx;
      delete o._physVy;
      delete o._physAngVel;
      delete o._physGrounded;
      delete o._physSupportId;
      delete o._physOnPlank;
      delete o._physImpactCooldown;
      delete o._physSleeping;
      delete o._physSleepTimer;
      delete o._physForceWake;
      delete o._physSupportState;
      delete o._physLastX;
      delete o._physLastY;
      delete o._physLastRot;
      delete o._physLastIdxX;
      delete o._physLastIdxY;
      delete o._physFromBrokenPlank;
      delete o._autoNoCollide;
      delete o._autoNoCollideTimer;
      delete o._physPlayerPushCd;
      delete o._broken;
      delete o._breakTimer;
      delete o._breakProgress;
      if (markPlayDynamics && ((o.type === 'sprite' && o.physics) || o.type === 'fragilePlank')) {
        this.markDynamic(o.id);
      }
    }
  },

  playWoodBreakSound() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = (typeof Howler !== 'undefined' && Howler.ctx) ? Howler.ctx : (this._sfxCtx || (this._sfxCtx = new AC()));
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      const now = ctx.currentTime;

      // Crisp wood snap noise burst
      const len = Math.floor(ctx.sampleRate * 0.16);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.04));
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(950, now);
      filt.Q.setValueAtTime(1.4, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      src.connect(filt);
      filt.connect(g);
      g.connect(ctx.destination);
      src.start(now);

      // Low wood crack body thump
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.11);
      og.gain.setValueAtTime(0.24, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(og);
      og.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.125);
    } catch (_) {}
  },

  breakFragilePlank(plank) {
    if (!plank || plank.type !== 'fragilePlank' || plank._broken) return false;
    plank._broken = true;
    plank._breakProgress = 1;
    plank._breakTimer = Math.max(0.05, Number(plank.breakDelay ?? 1.0));
    const sc = this.scene();
    if (sc.physicsSprites) {
      for (let i = 0; i < sc.physicsSprites.length; i++) {
        const s = sc.physicsSprites[i];
        if (s._physSupportId === plank.id || s._physOnPlank || this._isSpriteSupportedByPlank(s, plank, sc)) {
          s._physSleeping = false;
          s._physSleepTimer = 0;
          s._physForceWake = true;
          s._physSupportState = null;
          s._physGrounded = false;
          s._physSupportId = null;
          s._physOnPlank = false;
          s._physVy = Math.max(s._physVy || 0, 28);
          s._physFromBrokenPlank = true;
          s._autoNoCollideTimer = 0;
          const dir = (s.x - plank.x) >= 0 ? 1 : -1;
          s._physAngVel = (s._physAngVel || 0) + dir * 32;
          s._physVx = (s._physVx || 0) + dir * 10;
        }
      }
    }
    const releasePlayers = [];
    if (typeof Coop !== 'undefined' && Coop.active && Coop.players) {
      const curLvlId = (typeof Level !== 'undefined' && Level.data) ? Level.data.currentLevelId : null;
      const actId = Coop.activePlayerId;
      if (this.play && !this.play.ladderId && !this.play.sofaId) releasePlayers.push(this.play);
      Coop.players.forEach((rec, id) => {
        if (!rec.connected || id === actId || !rec.play) return;
        if (curLvlId && rec.levelId && rec.levelId !== curLvlId) return;
        if (!rec.play.ladderId && !rec.play.sofaId) releasePlayers.push(rec.play);
      });
    } else if (this.play && !this.play.ladderId && !this.play.sofaId) {
      releasePlayers.push(this.play);
    }
    for (let pi = 0; pi < releasePlayers.length; pi++) {
      const rp = releasePlayers[pi];
      if (rp.grounded && this._isPlayerStandingAboveBrokenPlank?.(rp, plank, sc)) {
        rp.grounded = false;
        rp.vy = Math.max(rp.vy || 0, 28);
      }
    }
    this.markDynamic(plank.id);
    this.invalidateScene();
    this.playWoodBreakSound();
    if (typeof VFX !== 'undefined' && VFX.emitWoodBreak) {
      VFX.emitWoodBreak(plank.x, plank.y, plank.w, plank.h, plank.color);
    }
    if (typeof plank._onBroken === 'function') {
      try {
        plank._onBroken();
      } catch (e) {
        if (typeof ScriptEngine !== 'undefined' && ScriptEngine.log) {
          ScriptEngine.log(`FragilePlank onBroken error: ${e.message}`, 'error', 'FragilePlank');
        }
      }
    }
    return true;
  },

  resetFragilePlank(plank) {
    if (!plank || plank.type !== 'fragilePlank') return;
    delete plank._broken;
    delete plank._breakTimer;
    delete plank._breakProgress;
    this.markDynamic(plank.id);
    this.invalidateScene();
  },

  _objWorldAABB(o) {
    const ohw = Math.abs(o.w || 0) * 0.5;
    const ohh = Math.abs(o.h || 0) * 0.5;
    const rot = o.rotation || 0;
    if (!rot) {
      return { hw: ohw, hh: ohh, left: o.x - ohw, right: o.x + ohw, top: o.y - ohh, bottom: o.y + ohh };
    }
    const rad = rot * (Math.PI / 180);
    const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
    const hw = ohw * cos + ohh * sin;
    const hh = ohw * sin + ohh * cos;
    return { hw, hh, left: o.x - hw, right: o.x + hw, top: o.y - hh, bottom: o.y + hh };
  },

  _findPhysicsSpriteSupport(spr, prevY, nextY, sprHw, sprHh) {
    const sc = this.scene();
    const minY = Math.min(prevY, nextY);
    const maxY = Math.max(prevY, nextY);
    const hits = this._queryBounds(sc, spr.x - sprHw - 4, minY - sprHh - 4, spr.x + sprHw + 4, maxY + sprHh + 4, this._auxScratch, false);
    if (!hits.length) return null;
    const prevBottom = prevY + sprHh;
    const newBottom = nextY + sprHh;

    for (let i = 0; i < hits.length; i++) {
      const o = hits[i].o;
      if (!o || o.id === spr.id || o.visible === false) continue;
      const t = o.type;
      if (t === 'fragilePlank' && o._broken) continue;
      if (t !== 'build' && t !== 'fragilePlank' && t !== 'sprite' && t !== 'image' && t !== 'sign' && t !== 'sofa') continue;
      const cm = Level.getCollisionMode(o);
      if (cm === 'none' || cm === 'waterIgnore') continue;

      if (cm === 'oneWay') {
        let matchedTop = null;
        if (t === 'build' && (o.rotation || 0) && o.cells && o.cells.length) {
          const top = this._getRotatedBuildSurfaceY(o, spr.x);
          if (top !== null && prevBottom <= top + 4.5 && newBottom >= top - 0.5) matchedTop = top;
        } else if (t === 'build' && !(o.rotation || 0) && o.cells && o.cells.length) {
          const prep = getPrep(o);
          const rects = prep.opaqueSolidRects;
          if (rects && rects.length) {
            for (let j = 0; j < rects.length; j++) {
              const q = rects[j];
              const qx0 = Math.max(-o.w / 2, q.x), qx1 = Math.min(o.w / 2, q.x + q.w);
              const qy0 = Math.max(-o.h / 2, q.y);
              if (qx1 <= qx0) continue;
              const left = o.x + qx0, right = o.x + qx1, top = o.y + qy0;
              if (spr.x + sprHw <= left + 0.5 || spr.x - sprHw >= right - 0.5) continue;
              if (prevBottom <= top + 4.5 && newBottom >= top - 0.5 && (matchedTop === null || top < matchedTop)) matchedTop = top;
            }
          } else {
            const solids = prep.sideSolids;
            for (let j = 0; j < solids.length; j++) {
              const q = solids[j];
              const qx0 = Math.max(-o.w / 2, q.x), qx1 = Math.min(o.w / 2, q.x + q.s);
              const qy0 = Math.max(-o.h / 2, q.y);
              if (qx1 <= qx0) continue;
              const left = o.x + qx0, right = o.x + qx1, top = o.y + qy0;
              if (spr.x + sprHw <= left + 0.5 || spr.x - sprHw >= right - 0.5) continue;
              if (prevBottom <= top + 4.5 && newBottom >= top - 0.5 && (matchedTop === null || top < matchedTop)) matchedTop = top;
            }
          }
        } else {
          const span = this._getOneWayTopSpan(o);
          if (span && spr.x + sprHw > span.left + 0.5 && spr.x - sprHw < span.right - 0.5) {
            if (prevBottom <= span.top + 4.5 && newBottom >= span.top - 0.5) matchedTop = span.top;
          }
        }
        if (matchedTop !== null) return { obj: o, isOneWay: true, top: matchedTop };
        continue;
      }

      if (t === 'build') {
        if (this._testSolidBuildBox(o, spr.x, nextY, sprHw, sprHh)) return { obj: o, isOneWay: false };
      } else {
        if (this._testSolidObjectBox(o, spr.x, nextY, sprHw, sprHh, null)) return { obj: o, isOneWay: false };
      }
    }
    return null;
  },

  _isSpriteSupportedByPlank(spr, plank, sc, depth = 0) {
    if (!spr || !plank || depth > 6) return false;
    if (spr.type !== 'sprite' || !spr.physics || spr.visible === false || (spr.opacity !== undefined && spr.opacity <= 0.004)) return false;
    if (spr._physSupportId === plank.id && spr._physGrounded !== false) return true;
    if (spr._physSupportId && spr._physSupportId !== plank.id) {
      const parentSup = sc.byId.get(spr._physSupportId);
      if (parentSup && parentSup.type === 'sprite' && parentSup.physics) {
        return this._isSpriteSupportedByPlank(parentSup, plank, sc, depth + 1);
      }
    }
    if (depth === 0 && spr._physGrounded !== false && spr.y < plank.y) {
      const sb = this._objWorldAABB(spr);
      const pb = this._objWorldAABB(plank);
      const overlapX = Math.min(sb.right, pb.right) - Math.max(sb.left, pb.left);
      if (overlapX >= 1.5 && Math.abs(sb.bottom - pb.top) <= 5.0) return true;
    }
    return false;
  },

  _isPlayerOnTopOfPhysicsSprite(p, s) {
    if (!p || !s || p.ladderId || p.sofaId) return false;
    if (!(p.grounded || p._prevGrounded) || (p.vy ?? 0) < -25) return false;
    const cm = Level.getCollisionMode(s);
    if (cm === 'none' || cm === 'waterIgnore') return false;
    const sb = this._objWorldAABB(s);
    if (!(sb.hw > 0 && sb.hh > 0)) return false;
    const footHw = this._sideFootHalfW(p.r);
    const pBottom = p.y + p.r;
    const minOverlap = Math.min(2.0, footHw, sb.hw);
    const horizOverlap = Math.min(p.x + footHw, sb.right) - Math.max(p.x - footHw, sb.left);
    if (horizOverlap < minOverlap) return false;
    if (p.x < sb.left - footHw * 0.75 || p.x > sb.right + footHw * 0.75) return false;

    if (cm === 'complex') {
      const footOn = this._testSolidObjectBox(s, p.x, p.y + 2.4, footHw, p.r, null);
      if (!footOn) return false;
      return pBottom <= sb.bottom - 2.0 && pBottom >= sb.top - 5.0 && p.y < sb.bottom - 2.0;
    }
    const maxTopBand = Math.max(5.0, sb.hh * 0.42);
    const rotBoxHit = Math.abs(s.rotation || 0) > 0.5 && this._testSolidObjectBox(s, p.x, p.y + 3.0, footHw, p.r, null);
    if (rotBoxHit) {
      return p.y < s.y && pBottom <= sb.top + maxTopBand;
    }
    return Math.abs(pBottom - sb.top) <= 4.8 && p.y < sb.top + 2.5;
  },

  _isPlayerStandingAboveBrokenPlank(p, plank, sc) {
    if (!p || !plank) return false;
    const pb = this._objWorldAABB(plank);
    const footHw = this._sideFootHalfW(p.r);
    if (Math.min(p.x + footHw, pb.right) - Math.max(p.x - footHw, pb.left) >= 1.0 && Math.abs((p.y + p.r) - pb.top) <= 5.0) {
      return true;
    }
    const physList = sc.physicsSprites || [];
    for (let i = 0; i < physList.length; i++) {
      const s = physList[i];
      if (!s._physGrounded && !s._physSupportId && this._isPlayerOnTopOfPhysicsSprite(p, s)) {
        const sb = this._objWorldAABB(s);
        if (Math.min(sb.right, pb.right) - Math.max(sb.left, pb.left) >= 1.5) return true;
      }
    }
    return false;
  },

  _getPhysicsPerimeterPoints(w, h) {
    const hw = w * 0.5, hh = h * 0.5;
    const nx = Math.max(3, Math.min(7, Math.ceil(w / 11) + 1));
    const ny = Math.max(3, Math.min(7, Math.ceil(h / 11) + 1));
    const pts = [];
    // Include perimeter + sparse interior grid so thin 14-16px floors/walls cannot pass between outer edges
    const stepX = nx > 4 ? 2 : 1;
    const stepY = ny > 4 ? 2 : 1;
    for (let j = 0; j < ny; j++) {
      const isEdgeY = j === 0 || j === ny - 1;
      if (!isEdgeY && (j % stepY !== 0)) continue;
      const ly = -hh + (h * j) / (ny - 1);
      for (let i = 0; i < nx; i++) {
        const isEdgeX = i === 0 || i === nx - 1;
        if (!isEdgeY && !isEdgeX && (i % stepX !== 0)) continue;
        const lx = -hw + (w * i) / (nx - 1);
        pts.push({ lx, ly });
      }
    }
    if (nx % 2 === 0 || ny % 2 === 0) pts.push({ lx: 0, ly: 0 });
    return pts;
  },

  _sampleOneWayPushAtPoint(o, wx, wy, prevWy) {
    const t = o.type;
    if (t === 'build' && (o.rotation || 0) && o.cells && o.cells.length) {
      const top = this._getRotatedBuildSurfaceY(o, wx);
      if (top === null) return null;
      if (prevWy <= top + 7.5 && wy >= top - 0.5 && wy <= top + 11.0) {
        const rad = (o.rotation || 0) * (Math.PI / 180);
        const nx = Math.sin(rad), ny = -Math.cos(rad);
        const upDot = -ny;
        if (upDot < 0.1) return null;
        const dist = (wy - top) * upDot;
        if (dist > -0.4) return { x: nx * Math.max(0.1, dist), y: ny * Math.max(0.1, dist), nx, ny };
      }
      return null;
    }
    if (t === 'build' && !(o.rotation || 0) && o.cells && o.cells.length) {
      const prep = getPrep(o);
      const rects = prep.opaqueSolidRects;
      let matchedTop = null;
      if (rects && rects.length) {
        for (let j = 0; j < rects.length; j++) {
          const q = rects[j];
          const left = o.x + Math.max(-o.w / 2, q.x);
          const right = o.x + Math.min(o.w / 2, q.x + q.w);
          const top = o.y + Math.max(-o.h / 2, q.y);
          if (wx < left - 0.5 || wx > right + 0.5) continue;
          if (prevWy <= top + 7.5 && wy >= top - 0.5 && wy <= top + 11.0) {
            if (matchedTop === null || top < matchedTop) matchedTop = top;
          }
        }
      } else {
        const solids = prep.sideSolids;
        for (let j = 0; j < solids.length; j++) {
          const q = solids[j];
          const left = o.x + Math.max(-o.w / 2, q.x);
          const right = o.x + Math.min(o.w / 2, q.x + q.s);
          const top = o.y + Math.max(-o.h / 2, q.y);
          if (wx < left - 0.5 || wx > right + 0.5) continue;
          if (prevWy <= top + 7.5 && wy >= top - 0.5 && wy <= top + 11.0) {
            if (matchedTop === null || top < matchedTop) matchedTop = top;
          }
        }
      }
      if (matchedTop !== null) {
        const pen = Math.max(0.1, wy - matchedTop);
        return { x: 0, y: -pen, nx: 0, ny: -1 };
      }
      return null;
    }
    const span = this._getOneWayTopSpan(o);
    if (span && wx >= span.left - 0.5 && wx <= span.right + 0.5) {
      if (prevWy <= span.top + 7.5 && wy >= span.top - 0.5 && wy <= span.top + 11.0) {
        const pen = Math.max(0.1, wy - span.top);
        return { x: 0, y: -pen, nx: 0, ny: -1 };
      }
    }
    return null;
  },

  _collectPhysicsPointContacts(spr, pts, prevPtsX, prevPtsY, candidates, allowOneWay, stepVy = 0) {
    const rad = (spr.rotation || 0) * (Math.PI / 180);
    const cs = Math.cos(rad), sn = Math.sin(rad);
    const tmpPush = { x: 0, y: 0 };
    const contacts = [];
    for (let pi = 0; pi < pts.length; pi++) {
      const pt = pts[pi];
      const rx = pt.lx * cs - pt.ly * sn;
      const ry = pt.lx * sn + pt.ly * cs;
      const wx = spr.x + rx;
      const wy = spr.y + ry;
      const prevWx = prevPtsX ? prevPtsX[pi] : wx;
      const prevWy = prevPtsY ? prevPtsY[pi] : wy;
      const dwy = wy - prevWy;
      let bestPen = 0, bestPx = 0, bestPy = 0, bestObj = null, bestOneWay = false;

      for (let ci = 0; ci < candidates.length; ci++) {
        const cand = candidates[ci];
        const o = cand.obj;
        if (cand.isOneWay) {
          if (!allowOneWay) continue;
          const ow = this._sampleOneWayPushAtPoint(o, wx, wy, prevWy);
          if (ow) {
            const pen = Math.hypot(ow.x, ow.y);
            if (pen > bestPen) {
              bestPen = pen; bestPx = ow.x; bestPy = ow.y; bestObj = o; bestOneWay = true;
            }
          }
          continue;
        }
        tmpPush.x = 0; tmpPush.y = 0;
        const hit = cand.isBuild
          ? this._testSolidBuildBox(o, wx, wy, 0.25, 0.25, tmpPush)
          : this._testSolidObjectBox(o, wx, wy, 0.25, 0.25, tmpPush);
        if (hit) {
          let px = tmpPush.x, py = tmpPush.y;
          let pen = Math.hypot(px, py);
          if (pen > 1e-4 && Math.abs(px) < 0.1 && Math.abs(py) > 1e-4) {
            // Prevent vertical wall seams / stacked wall T-junctions across objects or tile grids from generating vertical ratcheting
            const checkOff = py < 0 ? -Math.max(2.5, Math.abs(py) + 1.5) : Math.max(2.5, Math.abs(py) + 1.5);
            let seamBlocked = false;
            for (let si = 0; si < candidates.length; si++) {
              const sc2 = candidates[si];
              if (sc2.isOneWay) continue;
              const hitSeam = sc2.isBuild
                ? this._testSolidBuildBox(sc2.obj, wx, wy + checkOff, 0.2, 0.2, null)
                : this._testSolidObjectBox(sc2.obj, wx, wy + checkOff, 0.2, 0.2, null);
              if (hitSeam) { seamBlocked = true; break; }
            }
            if (seamBlocked) {
              const dirPref = spr.x < wx ? -1 : (spr.x > wx ? 1 : (wx > prevWx ? -1 : 1));
              let resolvedX = 0;
              for (let sd = 1; sd <= 10; sd += 1.5) {
                const hitPref = cand.isBuild
                  ? this._testSolidBuildBox(o, wx + dirPref * sd, wy, 0.2, 0.2, null)
                  : this._testSolidObjectBox(o, wx + dirPref * sd, wy, 0.2, 0.2, null);
                if (!hitPref) { resolvedX = dirPref * sd; break; }
                const hitOpp = cand.isBuild
                  ? this._testSolidBuildBox(o, wx - dirPref * sd, wy, 0.2, 0.2, null)
                  : this._testSolidObjectBox(o, wx - dirPref * sd, wy, 0.2, 0.2, null);
                if (!hitOpp) { resolvedX = -dirPref * sd; break; }
              }
              px = resolvedX !== 0 ? resolvedX : (dirPref * 1.0);
              py = 0;
              pen = Math.abs(px);
            } else if (stepVy > 35 && py > 0 && dwy > 0.15) {
              // Only flip downward midpoint overshoot on genuinely paper-thin floors when previous position was strictly outside
              const hitPrev = cand.isBuild
                ? (this._testSolidBuildBox(o, prevWx, prevWy, 0.25, 0.25, null) || this._testSolidBuildBox(o, wx, prevWy, 0.25, 0.25, null))
                : (this._testSolidObjectBox(o, prevWx, prevWy, 0.25, 0.25, null) || this._testSolidObjectBox(o, wx, prevWy, 0.25, 0.25, null));
              if (!hitPrev) {
                px = 0;
                py = -Math.max(0.6, dwy + 0.35);
                pen = Math.abs(py);
              }
            }
          }
          if (pen > bestPen) {
            bestPen = pen; bestPx = px; bestPy = py; bestObj = o; bestOneWay = false;
          }
        }
      }
      if (bestObj && bestPen > 1e-4) {
        contacts.push({
          rx, ry,
          px: bestPx, py: bestPy,
          nx: bestPx / bestPen, ny: bestPy / bestPen,
          pen: bestPen,
          obj: bestObj,
          isOneWay: bestOneWay
        });
      }
    }
    return contacts;
  },

  _stepPhysicsAndPlanks(physDt) {
    if (typeof Level === 'undefined' || !Level.isSideView?.() || !(physDt > 0)) return;
    const sc = this.scene();
    const planks = sc.fragilePlanks;
    const physList = sc.physicsSprites;
    const p = this.play;

    // 1. Evaluate Fragile Planks BEFORE physics stepping so broken planks immediately release sprites
    if (planks && planks.length) {
      for (let i = 0; i < planks.length; i++) {
        const plank = planks[i];
        if (!plank || plank._broken || plank.visible === false) continue;
        if (Level.getCollisionMode(plank) === 'none') continue;
        let loadCount = 0;
        if (physList && physList.length) {
          const curLvlId = (typeof Level !== 'undefined' && Level.data) ? Level.data.currentLevelId : null;
          const coopActive = typeof Coop !== 'undefined' && Coop.active;
          const playersToCheck = [];
          if (coopActive) {
            const actId = Coop.activePlayerId;
            if (p && !p.ladderId && !p.sofaId) playersToCheck.push(p);
            Coop.players.forEach((rec, id) => {
              if (!rec.connected || id === actId || !rec.play) return;
              if (curLvlId && rec.levelId && rec.levelId !== curLvlId) return;
              if (!rec.play.ladderId && !rec.play.sofaId) playersToCheck.push(rec.play);
            });
          } else if (p && !p.ladderId && !p.sofaId) {
            playersToCheck.push(p);
          }
          const loadedPlayers = new Set();
          for (let j = 0; j < physList.length; j++) {
            const s = physList[j];
            if (!this._isSpriteSupportedByPlank(s, plank, sc)) continue;
            for (let pi = 0; pi < playersToCheck.length; pi++) {
              const cp = playersToCheck[pi];
              if (loadedPlayers.has(cp)) continue;
              if (this._isPlayerOnTopOfPhysicsSprite(cp, s)) {
                loadedPlayers.add(cp);
              }
            }
          }
          loadCount = loadedPlayers.size;
        }
        const delay = Math.max(0.05, Number(plank.breakDelay ?? 1.0));
        if (loadCount > 0) {
          // Each additional player standing on the prop/plank multiplies the crack speed
          plank._breakTimer = (plank._breakTimer || 0) + physDt * loadCount;
          plank._breakProgress = Math.min(1, plank._breakTimer / delay);
          if (plank._breakTimer >= delay) {
            this.breakFragilePlank(plank);
          }
        } else if ((plank._breakTimer || 0) > 0) {
          plank._breakTimer = Math.max(0, plank._breakTimer - physDt * 2.5);
          plank._breakProgress = Math.min(1, plank._breakTimer / delay);
        } else {
          plank._breakProgress = 0;
        }
      }
    }

    // 2. Step Physics-enabled sprites with 2D Rigid-Body / Ragdoll dynamics (lower objects first for clean stacking)
    if (physList && physList.length) {
      const grav = (typeof Level !== 'undefined' && Level.data?.player?.gravity !== undefined) ? Level.data.player.gravity : 980;
      const ordered = physList.length > 1 ? physList.slice().sort((a, b) => b.y - a.y) : physList;
      const DEG2RAD = Math.PI / 180;
      const RAD2DEG = 180 / Math.PI;
      let shouldInvalidateAfterSleep = false;

      for (let i = 0; i < ordered.length; i++) {
        const spr = ordered[i];
        if (!spr || spr.type !== 'sprite' || !spr.physics || spr.visible === false) continue;

        // Fast O(1) sleep check: wake only if disturbed, teleported by script, or support disappeared/moved/broke
        if (spr._physSleeping) {
          if (spr._physFromBrokenPlank && !spr._autoNoCollide) {
            spr._autoNoCollideTimer = (spr._autoNoCollideTimer || 0) + physDt;
            if (spr._autoNoCollideTimer >= 0.7) {
              spr._autoNoCollide = true;
              shouldInvalidateAfterSleep = true;
            }
          }
          let wake = !!spr._physForceWake;
          if (!wake) {
            if (spr.x !== spr._physLastX || spr.y !== spr._physLastY || (spr.rotation || 0) !== spr._physLastRot) {
              wake = true;
            } else {
              const ss = spr._physSupportState;
              const sup = ss?.id ? sc.byId.get(ss.id) : null;
              if (!sup || sup.visible === false || sup._broken || Level.getCollisionMode(sup) === 'none' || Level.getCollisionMode(sup) === 'waterIgnore'
                || sup.x !== ss.x || sup.y !== ss.y || (sup.rotation || 0) !== ss.rot || sup.w !== ss.w || sup.h !== ss.h) {
                wake = true;
              }
            }
          }
          if (!wake) continue;
          spr._physSleeping = false;
          spr._physSleepTimer = 0;
          spr._physForceWake = false;
          spr._physSupportState = null;
        }
        spr._physForceWake = false;

        const w = Math.max(4, Math.abs(spr.w || 16));
        const h = Math.max(4, Math.abs(spr.h || 16));
        this.markDynamic(spr.id);

        const prevX = spr.x, prevY = spr.y, prevRot = spr.rotation || 0;
        const wasGrounded = !!spr._physGrounded;
        let vx = Number(spr._physVx || 0);
        let vy = Number(spr._physVy || 0);
        let angVel = Number(spr._physAngVel || 0); // deg/s
        const pts = this._getPhysicsPerimeterPoints(w, h);
        const radius = Math.hypot(w * 0.5, h * 0.5);
        const invMass = 1;
        const inertia = Math.max(120, (w * w + h * h) / 6);
        const invI = 1 / inertia;

        const sweepPad = radius + Math.max(Math.abs(vx), Math.abs(vy)) * physDt + 28;
        const rawHits = this._queryBounds(sc, spr.x - sweepPad, spr.y - sweepPad, spr.x + sweepPad, spr.y + sweepPad, this._auxScratch, false);
        const candidates = [];
        for (let hi = 0; hi < rawHits.length; hi++) {
          const o = rawHits[hi].o;
          if (!o || o.id === spr.id || o.visible === false) continue;
          const t = o.type;
          if (t === 'fragilePlank' && o._broken) continue;
          if (t !== 'build' && t !== 'fragilePlank' && t !== 'sprite' && t !== 'image' && t !== 'sign' && t !== 'sofa') continue;
          const cm = Level.getCollisionMode(o);
          if (cm === 'none' || cm === 'waterIgnore') continue;
          candidates.push({ obj: o, isBuild: t === 'build', isOneWay: cm === 'oneWay' });
        }

        const maxLinearStep = Math.max(Math.abs(vx) * physDt, Math.abs(vy) * physDt);
        const maxRotStep = Math.abs(angVel) * DEG2RAD * radius * physDt;
        const substeps = Math.max(1, Math.min(26, Math.ceil(Math.max(maxLinearStep, maxRotStep, 1) / 1.8)));
        const subDt = physDt / substeps;
        const prevPtsX = new Float64Array(pts.length);
        const prevPtsY = new Float64Array(pts.length);

        let anyGroundContact = false;
        let stepSupportObj = null;
        let stepSupportOnPlank = false;
        let avgNx = 0, avgNy = 0, groundCount = 0;
        let minSupRx = Infinity, maxSupRx = -Infinity;
        let strongestImpactVy = 0;
        const coreHw = Math.min(6, w * 0.25);
        const coreHh = Math.min(6, h * 0.25);
        const corePush = { x: 0, y: 0 };

        for (let st = 0; st < substeps; st++) {
          const prevSubX = spr.x, prevSubY = spr.y;
          const preRad = (spr.rotation || 0) * DEG2RAD;
          const pCs = Math.cos(preRad), pSn = Math.sin(preRad);
          for (let pi = 0; pi < pts.length; pi++) {
            prevPtsX[pi] = spr.x + pts[pi].lx * pCs - pts[pi].ly * pSn;
            prevPtsY[pi] = spr.y + pts[pi].lx * pSn + pts[pi].ly * pCs;
          }

          const preSubVy = vy;
          vy = Math.min(950, vy + grav * subDt);
          const airLinDamp = Math.exp(-0.22 * subDt);
          const airAngDamp = Math.exp(-0.85 * subDt);
          vx *= airLinDamp;
          angVel *= airAngDamp;

          spr.x += vx * subDt;
          spr.y += vy * subDt;
          spr.rotation = (spr.rotation || 0) + angVel * subDt;

          const contacts = this._collectPhysicsPointContacts(spr, pts, prevPtsX, prevPtsY, candidates, vy >= -25, preSubVy);

          if (contacts.length) {
            let negPx = 0, posPx = 0, negPy = 0, posPy = 0;
            for (let ci = 0; ci < contacts.length; ci++) {
              const c = contacts[ci];
              if (c.px < negPx) negPx = c.px;
              if (c.px > posPx) posPx = c.px;
              if (c.py < negPy) negPy = c.py;
              if (c.py > posPy) posPy = c.py;
            }
            spr.x += negPx + posPx;
            spr.y += negPy + posPy;
          }

          // Anti-tunneling core guard: keep center core outside solids without freezing downward wall slides
          for (let ci = 0; ci < candidates.length; ci++) {
            const cand = candidates[ci];
            if (cand.isOneWay) continue;
            corePush.x = 0; corePush.y = 0;
            const cHit = cand.isBuild
              ? this._testSolidBuildBox(cand.obj, spr.x, spr.y, coreHw, coreHh, corePush)
              : this._testSolidObjectBox(cand.obj, spr.x, spr.y, coreHw, coreHh, corePush);
            if (cHit) {
              if (Math.abs(corePush.x) < 0.1 && Math.abs(corePush.y) > 1e-4) {
                const cOff = corePush.y < 0 ? -Math.max(3.0, coreHh + 2.0) : Math.max(3.0, coreHh + 2.0);
                const seamBlocked = cand.isBuild
                  ? this._testSolidBuildBox(cand.obj, spr.x, spr.y + cOff, coreHw * 0.8, 0.5, null)
                  : this._testSolidObjectBox(cand.obj, spr.x, spr.y + cOff, coreHw * 0.8, 0.5, null);
                if (seamBlocked) {
                  corePush.x = (prevSubX <= spr.x ? -1 : 1) * Math.min(2.5, Math.abs(corePush.y));
                  corePush.y = 0;
                }
              }
              spr.x += corePush.x;
              spr.y += corePush.y;
              if (corePush.y < -0.5 && vy > 0) vy = 0;
              else if (corePush.y > 0.5 && vy < 0) vy = 0;
              if (corePush.x < -0.5 && vx > 0) vx = 0;
              else if (corePush.x > 0.5 && vx < 0) vx = 0;
            }
          }

          if (!contacts.length) continue;

          let omega = angVel * DEG2RAD;
          let stepSloped = false;
          let stepGroundCount = 0;
          let stepNxSum = 0, stepNySum = 0;

          for (let ci = 0; ci < contacts.length; ci++) {
            const c = contacts[ci];
            c.accumJn = 0;
            if (c.ny < -0.45) {
              anyGroundContact = true;
              stepGroundCount++;
              stepNxSum += c.nx;
              stepNySum += c.ny;
              if (c.rx < minSupRx) minSupRx = c.rx;
              if (c.rx > maxSupRx) maxSupRx = c.rx;
              if (Math.abs(c.nx) > 0.085) stepSloped = true;
              if (c.obj.type === 'fragilePlank') {
                stepSupportObj = c.obj;
                stepSupportOnPlank = true;
              } else if (!stepSupportOnPlank) {
                stepSupportObj = c.obj;
              }
            }
          }

          if (stepGroundCount > 0) {
            avgNx += stepNxSum;
            avgNy += stepNySum;
            groundCount += stepGroundCount;
          }

          if (!wasGrounded && preSubVy > strongestImpactVy) {
            strongestImpactVy = preSubVy;
          }

          // Sequential Impulse (2 passes) for natural 2D rigid-body bounce, torque & smooth wall/slope slide
          const passes = contacts.length > 1 ? 2 : 1;
          for (let pass = 0; pass < passes; pass++) {
            for (let ci = 0; ci < contacts.length; ci++) {
              const c = contacts[ci];
              const rx = c.rx, ry = c.ry;
              const nx = c.nx, ny = c.ny;
              const vcx = vx - omega * ry;
              const vcy = vy + omega * rx;
              const vn = vcx * nx + vcy * ny;

              const rn = rx * ny - ry * nx;
              const kN = invMass + rn * rn * invI;
              const rest = (!c.isOneWay && -vn > 175) ? (ny < -0.45 ? 0.12 : 0.04) : 0.0;
              // Gentle wall-only Baumgarte bias frees slightly tilted props pinched between narrow passage walls without bouncing on floors
              const wallBias = (pass === 0 && Math.abs(ny) < 0.25 && c.pen > 0.08) ? Math.min(55, (c.pen - 0.08) * 18) : 0;
              let dJn = (-(1 + rest) * vn + wallBias) / kN;
              const prevJn = c.accumJn;
              c.accumJn = Math.max(0, prevJn + dJn);
              dJn = c.accumJn - prevJn;

              if (dJn > 0) {
                vx += dJn * nx * invMass;
                vy += dJn * ny * invMass;
                omega += rn * dJn * invI;
              }

              // Tangential friction: low wall friction so objects slide cleanly into shafts/holes, higher on flat floors
              const tx = -ny, ty = nx;
              const vcx2 = vx - omega * ry;
              const vcy2 = vy + omega * rx;
              const vt = vcx2 * tx + vcy2 * ty;
              const rt = rx * ty - ry * tx;
              const kT = invMass + rt * rt * invI;
              const isWall = Math.abs(ny) < 0.25;
              const isSlope = !isWall && Math.abs(nx) > 0.085;
              const mu = isWall ? 0.08 : (isSlope ? 0.14 : 0.68);
              const maxJt = mu * c.accumJn;
              let jt = -vt / kT;
              if (jt > maxJt) jt = maxJt;
              else if (jt < -maxJt) jt = -maxJt;

              vx += jt * tx * invMass;
              vy += jt * ty * invMass;
              omega += rt * jt * invI;
            }
          }

          // Subtle ragdoll landing kick only on high flat-ground drops
          if (!wasGrounded && !spr._physImpactCooldown && strongestImpactVy > 220 && !stepSloped && stepGroundCount > 0 && Math.abs(omega) < 0.25) {
            const kickDir = ((Math.round(spr.x) + Math.round(spr.y)) & 1) ? 1 : -1;
            const plankScale = stepSupportOnPlank ? 0.4 : 1.0;
            omega += kickDir * Math.min(0.55, (strongestImpactVy - 220) / 400) * plankScale;
            spr._physImpactCooldown = 0.28;
          }

          if (stepGroundCount > 0) {
            omega *= Math.exp(-3.4 * subDt);
          } else if (contacts.length > 0) {
            // Dampen lateral wall spin while sliding in shafts
            omega *= Math.exp(-2.2 * subDt);
          }

          // Rotational tumble only on steep slopes
          if (stepGroundCount > 0 && stepSloped) {
            const sNx = stepNxSum / stepGroundCount;
            if (Math.abs(sNx) > 0.18) {
              const downDir = sNx >= 0 ? 1 : -1;
              omega += downDir * Math.min(2.4, Math.abs(sNx) * 3.8) * subDt;
            }
          }

          angVel = Math.max(-340, Math.min(340, omega * RAD2DEG));
        }

        if (spr._physImpactCooldown > 0) {
          spr._physImpactCooldown = Math.max(0, spr._physImpactCooldown - physDt);
        }

        // Static resting check if no velocity penetration occurred this frame
        if (!anyGroundContact && Math.abs(vy) < 40) {
          spr.y += 1.2;
          const restContacts = this._collectPhysicsPointContacts(spr, pts, null, null, candidates, true, 0);
          spr.y -= 1.2;
          for (let ci = 0; ci < restContacts.length; ci++) {
            const c = restContacts[ci];
            if (c.ny < -0.5) {
              anyGroundContact = true;
              groundCount++;
              avgNx += c.nx;
              avgNy += c.ny;
              if (c.rx < minSupRx) minSupRx = c.rx;
              if (c.rx > maxSupRx) maxSupRx = c.rx;
              if (c.obj.type === 'fragilePlank') {
                stepSupportObj = c.obj;
                stepSupportOnPlank = true;
              } else if (!stepSupportOnPlank) {
                stepSupportObj = c.obj;
              }
            }
          }
        }

        const meanNx = groundCount > 0 ? avgNx / groundCount : 0;
        const meanNy = groundCount > 0 ? avgNy / groundCount : -1;
        const supportSpan = groundCount >= 2 ? (maxSupRx - minSupRx) : 0;
        const bracketedCenter = groundCount >= 2 && supportSpan >= 2.0 && minSupRx <= 0.5 && maxSupRx >= -0.5;
        const onFlatGround = anyGroundContact && Math.abs(meanNx) <= 0.08 && meanNy < -0.85;
        const stablySupported = (onFlatGround && bracketedCenter)
          || (anyGroundContact && meanNy < -0.78 && minSupRx <= -1.0 && maxSupRx >= 1.0 && groundCount >= 2);

        if (anyGroundContact) {
          if (onFlatGround && bracketedCenter) {
            const damp = Math.exp(-10 * physDt);
            vx *= damp;
            angVel *= damp;
            const nearest90 = Math.round((spr.rotation || 0) / 90) * 90;
            const diffFlat = nearest90 - (spr.rotation || 0);
            if (Math.abs(diffFlat) < 3.5 && Math.abs(angVel) < 28 && Math.abs(vx) < 18) {
              spr.rotation = Math.abs(diffFlat) < 0.25 ? nearest90 : (spr.rotation + diffFlat * Math.min(1, physDt * 14));
              angVel = 0;
              if (Math.abs(vx) < 10) vx = 0;
              if (vy > 0 && vy < 28) vy = 0;
            }
          } else if (stablySupported && Math.abs(vx) < 35 && Math.abs(angVel) < 42) {
            // Only dampen settled multi-point cradle/valley rest; never damp unbracketed edges or narrow passage pinches
            const pocketDamp = Math.exp(-11 * physDt);
            vx *= pocketDamp;
            angVel *= pocketDamp;
          } else if (!stablySupported && groundCount === 1 && Math.abs(meanNx) <= 0.08 && Math.abs((spr.rotation || 0) % 90) > 6 && Math.abs(angVel) < 5 && Math.abs(vx) < 5) {
            // Break needle-point balance on a single corner so tilted props tip onto a face or slide off ledges
            const leanSin = Math.sin((spr.rotation || 0) * DEG2RAD);
            angVel += (leanSin >= 0 ? 1 : -1) * 24 * physDt * 60 * 0.2;
          }
        }

        // Clamp velocities and normalize rotation cleanly into (-180, 180]
        vx = Math.max(-950, Math.min(950, vx));
        vy = Math.max(-950, Math.min(950, vy));
        angVel = Math.max(-340, Math.min(340, angVel));
        let normRot = (((spr.rotation || 0) + 180) % 360 + 360) % 360 - 180;
        if (Math.abs(normRot) < 1e-4) normRot = 0;
        spr.rotation = normRot;

        const frameMove = Math.hypot(spr.x - prevX, spr.y - prevY);
        const frameRot = Math.abs(spr.rotation - prevRot);
        const lowVel = Math.abs(vx) < 14 && Math.abs(vy) < 20 && Math.abs(angVel) < 16;

        if (stablySupported && stepSupportObj && frameMove < 0.08 && frameRot < 0.18 && lowVel) {
          spr._physSleepTimer = (spr._physSleepTimer || 0) + physDt;
          if (spr._physSleepTimer >= 0.22) {
            vx = 0; vy = 0; angVel = 0;
            spr._physSleeping = true;
            spr._physLastX = spr.x;
            spr._physLastY = spr.y;
            spr._physLastRot = spr.rotation;
            spr._physSupportState = {
              id: stepSupportObj.id,
              x: stepSupportObj.x,
              y: stepSupportObj.y,
              rot: stepSupportObj.rotation || 0,
              w: stepSupportObj.w,
              h: stepSupportObj.h
            };
            shouldInvalidateAfterSleep = true;
          }
        } else {
          spr._physSleepTimer = 0;
        }

        spr._physVx = vx;
        spr._physVy = vy;
        spr._physAngVel = angVel;
        spr._physGrounded = anyGroundContact;
        spr._physSupportId = anyGroundContact && stepSupportObj ? stepSupportObj.id : null;
        spr._physOnPlank = !!(anyGroundContact && stepSupportOnPlank);

        if (spr._physFromBrokenPlank && !spr._autoNoCollide) {
          if (spr._physSleeping || (anyGroundContact && Math.hypot(vx, vy) < 16 && Math.abs(angVel) < 18)) {
            spr._autoNoCollideTimer = (spr._autoNoCollideTimer || 0) + physDt;
            if (spr._autoNoCollideTimer >= 0.7) {
              spr._autoNoCollide = true;
              shouldInvalidateAfterSleep = true;
            }
          } else {
            spr._autoNoCollideTimer = 0;
          }
        }

        if (!wasGrounded && anyGroundContact && strongestImpactVy > 180 && typeof VFX !== 'undefined' && VFX.emitLand) {
          const sb = this._objWorldAABB(spr);
          VFX.emitLand(spr.x, spr.y + sb.hh * 0.85, strongestImpactVy * 0.8);
        }

        if (spr.x !== prevX || spr.y !== prevY || spr.rotation !== prevRot) {
          this.syncChildPromptPositions?.(spr.id);
          if ((spr.blockLight || spr.blockLighting) && typeof FX !== 'undefined' && FX.onObjectGeometryChanged) {
            FX.onObjectGeometryChanged(spr, prevX, prevY, true);
          }
          if (spr._physLastIdxX === undefined || Math.hypot(spr.x - spr._physLastIdxX, spr.y - spr._physLastIdxY) > 64) {
            spr._physLastIdxX = spr.x;
            spr._physLastIdxY = spr.y;
            shouldInvalidateAfterSleep = true;
          }
        }
      }

      if (shouldInvalidateAfterSleep) {
        this.invalidateScene();
      }
    }
  },

  drawTextBlockObject(c, o, camZoom = 0, skipOverlay = false) {
    if (!o) return;
    const playing = this.mode === 'play';
    if (playing && o.visible === false) return;
    const w = Math.max(24, Math.abs(o.w || 180));
    const h = Math.max(16, Math.abs(o.h || 36));
    const z = 1 / Math.max(0.05, camZoom || this.cam?.zoom || 1);
    c.save();
    c.translate(o.x, o.y);
    if (o.rotation) c.rotate(o.rotation * Math.PI / 180);

    const prevAlpha = c.globalAlpha;
    const itemOpacity = o.opacity !== undefined ? Math.max(0, Math.min(1, Number(o.opacity))) : 1.0;
    const editHideFactor = (!playing && o.visible === false) ? 0.3 : 1.0;
    c.globalAlpha = prevAlpha * itemOpacity * editHideFactor;

    if (!playing && !skipOverlay) {
      c.save();
      c.globalAlpha = prevAlpha * 0.55;
      c.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      c.lineWidth = Math.max(0.75, 1.0 * z);
      c.setLineDash([4 * z, 3 * z]);
      c.strokeRect(-w * 0.5, -h * 0.5, w, h);
      c.setLineDash([]);
      c.restore();
    }

    const text = String(o.text ?? '');
    if (text) {
      const fs = Math.max(6, Math.min(120, Number(o.fontSize) || 16));
      const align = (o.align === 'left' || o.align === 'right' || o.align === 'center') ? o.align : 'center';
      const weight = o.bold ? '700' : '400';
      c.font = `${weight} ${fs}px Arial, sans-serif`;
      c.fillStyle = o.textColor || '#ffffff';
      c.textAlign = align;
      c.textBaseline = 'middle';

      const maxW = Math.max(8, w - 4);
      const lines = [];
      text.split('\n').forEach(par => {
        const words = par.split(/\s+/).filter(Boolean);
        if (!words.length) { lines.push(''); return; }
        let cur = '';
        for (let wi = 0; wi < words.length; wi++) {
          const word = words[wi];
          const test = cur ? cur + ' ' + word : word;
          if (c.measureText(test).width <= maxW || !cur) {
            cur = test;
          } else {
            lines.push(cur);
            cur = word;
          }
        }
        if (cur) lines.push(cur);
      });

      const lh = fs * 1.24;
      const totalH = lines.length * lh;
      let ty = -totalH * 0.5 + lh * 0.5;
      const tx = align === 'left' ? -w * 0.5 + 2 : (align === 'right' ? w * 0.5 - 2 : 0);
      for (let li = 0; li < lines.length; li++) {
        c.fillText(lines[li], tx, ty);
        ty += lh;
      }
    }
    c.restore();
  },

  _drawWorldObject(c, o, zoom = 0, skipOverlay = false) {
    if (!o) return;
    if (o.type === 'sofa') this.drawSofaObject(c, o, zoom, skipOverlay);
    else if (o.type === 'fragilePlank') this.drawFragilePlankObject(c, o, zoom, skipOverlay);
    else if (o.type === 'textBlock') this.drawTextBlockObject(c, o, zoom, skipOverlay);
    else this.drawSpriteObject(c, o, zoom, skipOverlay);
  },

  drawSelection(c, o, isSoleSelected) {
    if (!o || o.type === 'script' || o.type === 'teleportTrigger' || o.type === 'tweakGroup') return;
    const z = 1 / this.cam.zoom;
    c.save();
    c.translate(o.x, o.y); c.rotate((o.rotation || 0) * Math.PI / 180);
    c.strokeStyle = '#4f80ff'; c.lineWidth = 2 * z;
    c.strokeRect(-o.w / 2, -o.h / 2, o.w, o.h);

    if (!o.locked && isSoleSelected) {
      if (this.tool === 'resize') {
        c.fillStyle = '#fff'; c.strokeStyle = '#2251c5'; c.lineWidth = 1.5 * z;
        const s = 7 * z;
        this.handlesOf(o).forEach(h => { c.fillRect(h.x - s / 2, h.y - s / 2, s, s); c.strokeRect(h.x - s / 2, h.y - s / 2, s, s); });
      }
      if (this.tool === 'rotate') {
        const p = this.rotateHandlePos(o);
        c.strokeStyle = '#4f80ff'; c.lineWidth = 1.5 * z;
        c.beginPath(); c.moveTo(0, -o.h / 2); c.lineTo(p.x, p.y); c.stroke();
        c.fillStyle = '#f59e0b';
        c.beginPath(); c.arc(p.x, p.y, 5 * z, 0, Math.PI * 2); c.fill(); c.stroke();
      }
      if (this.tool === 'move') this.drawMoveGizmo(c, z);
    }
    c.restore();
  },

  drawMoveGizmo(c, z) {
    const len = this.GIZMO_LEN * z, head = 9 * z;
    const arrow = (dx, dy, color) => {
      c.save();
      c.strokeStyle = color; c.fillStyle = color; c.lineWidth = 2.5 * z; c.lineCap = 'round';
      c.beginPath(); c.moveTo(0, 0); c.lineTo(dx * len, dy * len); c.stroke();
      c.translate(dx * len, dy * len); c.rotate(Math.atan2(dy, dx));
      c.beginPath(); c.moveTo(0, 0); c.lineTo(-head, head * 0.55); c.lineTo(-head, -head * 0.55); c.closePath(); c.fill();
      c.restore();
    };
    arrow(1, 0, '#ef4444');
    arrow(0, 1, '#4ade80');
    const box = 7 * z;
    c.fillStyle = 'rgba(245,158,11,0.9)'; c.strokeStyle = '#78350f'; c.lineWidth = z;
    c.fillRect(-box / 2, -box / 2, box, box); c.strokeRect(-box / 2, -box / 2, box, box);
  },

  // Слой 999 в lit-режиме: поверх ламп, но с ambient-затемнением (без вырезов под лампы)
  drawLayer999Lit(c, zoom, cx, cy, shadowColor, darkness) {
    const l999 = this.scene().layer999Sprites;
    if (!l999 || !l999.length) return;
    const cv = this.cv, playing = this.mode === 'play';
    const isStandalone = document.body.classList.contains('standalone-game-mode');
    const es = (typeof EngineSettings !== 'undefined') ? EngineSettings.get() : null;
    const showDev = playing && !isStandalone && !!es?.showDevObjectsPlaytest;
    const halfW = (cv.width / zoom) / 2 + 64, halfH = (cv.height / zoom) / 2 + 64;
    const vb = { minX: cx - halfW, maxX: cx + halfW, minY: cy - halfH, maxY: cy + halfH };
    const editTargetObjId = (!playing && typeof SpriteEditor !== 'undefined' && SpriteEditor.active && SpriteEditor.staged && !SpriteEditor.staged.isNew) ? SpriteEditor.staged.targetObjId : null;

    const vis999 = this._l999Scratch || (this._l999Scratch = []);
    vis999.length = 0;
    for (let i = 0; i < l999.length; i++) {
      const o = l999[i];
      if (o.ignoreLighting || (editTargetObjId && o.id === editTargetObjId)) continue;
      if (playing && !showDev && o.visible === false) continue;
      if (o.opacity !== undefined && o.opacity <= 0.004) continue;
      const rot = o.rotation || 0;
      const bw = rot ? (Math.abs(o.w) + Math.abs(o.h)) * 0.5 : o.w * 0.5;
      const bh = rot ? bw : o.h * 0.5;
      if (o.x + bw < vb.minX || o.x - bw > vb.maxX || o.y + bh < vb.minY || o.y - bh > vb.maxY) continue;
      vis999.push(o);
    }
    if (!vis999.length) return;

    const needDark = darkness > 0.004;
    let tc = null, tx = c;
    if (needDark) {
      tc = this._l999Canvas || (this._l999Canvas = document.createElement('canvas'));
      if (tc.width !== cv.width || tc.height !== cv.height) {
        tc.width = cv.width; tc.height = cv.height; this._l999Ctx = null;
      }
      tx = this._l999Ctx || (this._l999Ctx = tc.getContext('2d'));
      tx.setTransform(1, 0, 0, 1, 0, 0);
      tx.globalCompositeOperation = 'source-over';
      tx.globalAlpha = 1;
      tx.clearRect(0, 0, tc.width, tc.height);
    }

    tx.save();
    tx.setTransform(1, 0, 0, 1, 0, 0);
    tx.translate(cv.width / 2, cv.height / 2); tx.scale(zoom, zoom); tx.translate(-cx, -cy);
    for (let i = 0; i < vis999.length; i++) {
      tx.save();
      this._drawWorldObject(tx, vis999[i], zoom, !playing);
      tx.restore();
    }
    tx.restore();

    if (needDark) {
      tx.save();
      tx.setTransform(1, 0, 0, 1, 0, 0);
      tx.globalCompositeOperation = 'source-atop';
      tx.fillStyle = hexToRgba(shadowColor, darkness);
      tx.fillRect(0, 0, tc.width, tc.height);
      tx.restore();
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
      c.drawImage(tc, 0, 0);
      c.restore();
    }
  },

  drawLighting(c, zoom, cx, cy) {
    if (typeof FX !== 'undefined' && FX.drawLighting) {
      FX.drawLighting.call(this, c, zoom, cx, cy);
    }
  },

  drawSignObject(c, o, camZoom = 0, skipOverlay = false) {
    const w = o.w, h = o.h;
    const scribble = !!o.scribble;
    const zoom = camZoom > 0 ? camZoom : (this.mode === 'play' ? this.play.zoom : this.cam.zoom);
    const useCache = zoom < 0.75 && !scribble;
    let entry = null;
    if (useCache) {
      const tier = 1;
      const PAD = 6;
      const signKey = `${o.text || 'SIGN'}|${w}|${h}|${o.arrow || ''}|${scribble ? 1 : 0}|${tier}`;
      entry = this._signBitmapCache.get(o);
      if (!entry || entry.key !== signKey) {
        const bw = Math.ceil(w + PAD * 2), bh = Math.ceil(h + PAD * 2);
        const pw = Math.max(1, bw * tier), ph = Math.max(1, bh * tier);
        if (pw * ph <= 4e6) {
          const cv = entry?.cv || document.createElement('canvas');
          if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
          const scx = cv.getContext('2d');
          if (scx) {
            scx.setTransform(1, 0, 0, 1, 0, 0);
            scx.clearRect(0, 0, pw, ph);
            scx.save();
            scx.scale(tier, tier);
            scx.translate(bw * 0.5, bh * 0.5);
            this._renderSignDirect(scx, o);
            scx.restore();
            entry = { key: signKey, cv, bw, bh };
            this._signBitmapCache.set(o, entry);
          } else {
            cv.width = 0; cv.height = 0;
            entry = null;
          }
        } else {
          entry = null;
        }
      }
    }

    c.save();
    c.translate(o.x, o.y);
    c.rotate((o.rotation || 0) * Math.PI / 180);
    const prevAlpha = c.globalAlpha;
    const itemOpacity = o.opacity !== undefined ? o.opacity : 1.0;
    const editHideFactor = (this.mode === 'edit' && o.visible === false) ? 0.25 : 1.0;
    c.globalAlpha = prevAlpha * itemOpacity * editHideFactor;
    if (entry) {
      const prevSm = c.imageSmoothingEnabled;
      const prevQual = 'imageSmoothingQuality' in c ? c.imageSmoothingQuality : undefined;
      c.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in c) c.imageSmoothingQuality = zoom < 0.75 ? 'medium' : 'high';
      c.drawImage(entry.cv, -entry.bw * 0.5, -entry.bh * 0.5, entry.bw, entry.bh);
      c.imageSmoothingEnabled = prevSm;
      if (prevQual !== undefined) c.imageSmoothingQuality = prevQual;
    } else {
      this._renderSignDirect(c, o);
    }
    c.globalAlpha = prevAlpha;
    if (!skipOverlay && this.mode === 'edit') {
      if (o.locked) {
        c.fillStyle = 'rgba(0,0,0,0.28)';
        c.fillRect(-w * 0.5, -h * 0.5, w, h);
      }
      if (Level.getCollisionMode(o) === 'complex') {
        const z = 1 / this.cam.zoom;
        c.strokeStyle = 'rgba(251,146,60,0.92)';
        c.lineWidth = 1.5 * z;
        c.setLineDash([4 * z, 2.5 * z]);
        this._strokeComplexOverlay(c, o);
      }
    }
    c.restore();
  },

  _renderSignDirect(c, o) {
  const w = o.w, h = o.h;
  const scribble = !!o.scribble;
  const hasTip = o.arrow === 'left' || o.arrow === 'right';
  const dir = o.arrow === 'left' ? -1 : 1;
  const tip = hasTip ? Math.min(h * 0.6, w * 0.3) : 0;
  const bodyL = -w / 2, bodyR = w / 2 - tip;

  const outline = () => {
    c.beginPath();
    if (hasTip) {
      c.moveTo(bodyL + 3, -h / 2);
      c.lineTo(bodyR, -h / 2);
      c.lineTo(w / 2, 0);
      c.lineTo(bodyR, h / 2);
      c.lineTo(bodyL + 3, h / 2);
      c.quadraticCurveTo(bodyL, h / 2, bodyL, h / 2 - 3);
      c.lineTo(bodyL, -h / 2 + 3);
      c.quadraticCurveTo(bodyL, -h / 2, bodyL + 3, -h / 2);
    } else {
      c.roundRect(bodyL, -h / 2, w, h, 3);
    }
    c.closePath();
  };

  c.save();
  c.scale(dir, 1);
  c.lineJoin = 'round';

  // Тень
  c.save();
  c.translate(1.5, 2.5);
  c.fillStyle = 'rgba(0,0,0,0.35)';
  outline(); c.fill();
  c.restore();

  // Доска
  const g = c.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, '#c98c4b');
  g.addColorStop(1, '#8f5a2a');
  c.fillStyle = g;
  outline(); c.fill();

  // Прожилки и блик (обрезаны по форме)
  c.save();
  outline(); c.clip();
  c.strokeStyle = 'rgba(60,30,8,0.22)';
  c.lineWidth = 0.8;
  for (let i = 1; i <= 3; i++) {
    const y = -h / 2 + (h * i) / 4;
    c.beginPath();
    c.moveTo(bodyL, y);
    c.bezierCurveTo(bodyL + w * 0.3, y - 1.2, bodyL + w * 0.6, y + 1.2, w / 2, y);
    c.stroke();
  }
  c.fillStyle = 'rgba(255,240,200,0.16)';
  c.fillRect(bodyL, -h / 2, w, Math.max(1.5, h * 0.14));
  c.restore();

  // Контур и внутренняя кайма
  c.strokeStyle = '#3a2208';
  c.lineWidth = 1.5;
  outline(); c.stroke();
  c.save();
  outline(); c.clip();
  c.strokeStyle = 'rgba(255,230,170,0.28)';
  c.lineWidth = 1;
  c.translate(0, 1);
  outline(); c.stroke();
  c.restore();

  // Гвозди: в верхнем и нижнем левом углу, вне линии текста
  c.fillStyle = '#2a1a0a';
  const nail = (x, y) => { c.beginPath(); c.arc(x, y, Math.max(0.8, h * 0.045), 0, Math.PI * 2); c.fill(); };
  const ny = h / 2 - Math.max(3, h * 0.17);
  nail(bodyL + 4, -ny);
  nail(bodyL + 4, ny);
  c.restore();

  // Текст: перенос по словам, шрифт подбирается под доступную область (результат кэшируется в WeakMap)
  const text = o.text || 'SIGN';
  const textL = bodyL + 10, textR = hasTip ? bodyR + tip * 0.2 : w / 2 - 6;
  const fontOf = s => `italic 600 ${s}px "EB Garamond", Georgia, serif`;
  const layoutKey = `${text}|${w}|${h}|${o.arrow || ''}`;
  let layout = this._signLayoutCache.get(o);
  if (!layout || layout.key !== layoutKey) {
    const maxW = Math.max(4, textR - textL), maxH = h - 6;
    const wrap = () => {
      const lines = [];
      String(text).split('\n').forEach(par => {
        let cur = '';
        par.split(/\s+/).filter(Boolean).forEach(word => {
          const test = cur ? cur + ' ' + word : word;
          if (c.measureText(test).width <= maxW || !cur) cur = test;
          else { lines.push(cur); cur = word; }
        });
        lines.push(cur);
      });
      return lines;
    };
    let fs = Math.min(h * 0.5, 14), lines;
    for (;;) {
      c.font = fontOf(fs);
      lines = wrap();
      const lhTest = fs * 1.15;
      const widest = Math.max(...lines.map(l => c.measureText(l).width));
      if ((lines.length * lhTest <= maxH && widest <= maxW) || fs <= 4) break;
      fs -= 0.5;
    }
    const lh = fs * 1.15, tx = dir * (textL + textR) / 2;
    const y0 = -((lines.length - 1) * lh) / 2;
    layout = { key: layoutKey, fs, lines, lh, tx, y0 };
    this._signLayoutCache.set(o, layout);
  } else {
    c.font = fontOf(layout.fs);
  }
  const { fs, lines, lh, tx, y0 } = layout;
  c.textAlign = 'center'; c.textBaseline = 'middle';
    // Детерминированный шум: стабилен между кадрами
  const rnd = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const JUNK = ['#', '%', '▒', '≈', '×', '¤', '§', '░', '/', '~'];

  lines.forEach((ln, i) => {
    const ly = y0 + i * lh;
    if (!scribble) {
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillText(ln, tx + 0.7, ly + 0.9);
      c.fillStyle = '#fff3d6';
      c.fillText(ln, tx, ly);
      return;
    }

    c.textAlign = 'left';
    const chars = [...ln];
    const widths = chars.map(ch => c.measureText(ch).width);
    let x = tx - widths.reduce((a, b) => a + b, 0) / 2;

    chars.forEach((ch, j) => {
      const w0 = widths[j];
      if (ch === ' ') { x += w0; return; }

      const seed = ch.charCodeAt(0) * 7 + j * 13 + i * 101;
      const r = rnd(seed + 3);
      const cx = x + w0 / 2;
      const cy = ly + (rnd(seed) - 0.5) * lh * 0.3;

      // Часть букв заменена мусорными символами
      let glyph = ch;
      if (r > 0.62) glyph = JUNK[Math.floor(rnd(seed + 4) * JUNK.length)];

      c.save();
      c.translate(cx, cy);
      c.rotate((rnd(seed + 1) - 0.5) * 0.9);
      const sc = 0.8 + rnd(seed + 2) * 0.5;
      c.scale(sc, sc * (r > 0.8 ? 0.6 : 1));
      c.textAlign = 'center';
      c.globalAlpha = r < 0.15 ? 0.45 : 1;
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillText(glyph, 0.7, 0.9);
      c.fillStyle = '#fff3d6';
      c.fillText(glyph, 0, 0);
      c.restore();

      // Тёмная клякса поверх буквы
      if (r > 0.3 && r < 0.5) {
        c.save();
        c.fillStyle = 'rgba(40,20,6,0.9)';
        c.beginPath();
        c.ellipse(cx + (rnd(seed + 5) - 0.5) * 2, cy, w0 * 0.55, fs * 0.42, rnd(seed + 6) * 3, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }

      // Зачёркивание: неровная линия через букву
      if (r >= 0.5 && r < 0.62) {
        c.save();
        c.strokeStyle = 'rgba(40,20,6,0.95)';
        c.lineWidth = Math.max(1, fs * 0.13);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(x - 1, cy + (rnd(seed + 7) - 0.5) * fs * 0.6);
        c.lineTo(x + w0 + 1, cy + (rnd(seed + 8) - 0.5) * fs * 0.6);
        c.stroke();
        c.restore();
      }

      x += w0;
    });

    // Несколько длинных царапин через всю строку
    const total = widths.reduce((a, b) => a + b, 0);
    c.save();
    c.strokeStyle = 'rgba(40,20,6,0.85)';
    c.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      const s2 = i * 31 + k * 17 + chars.length;
      c.lineWidth = Math.max(0.8, fs * (0.08 + rnd(s2) * 0.1));
      c.beginPath();
      c.moveTo(tx - total / 2 + rnd(s2 + 1) * total * 0.3, ly + (rnd(s2 + 2) - 0.5) * lh * 0.9);
      c.lineTo(tx + total / 2 - rnd(s2 + 3) * total * 0.3, ly + (rnd(s2 + 4) - 0.5) * lh * 0.9);
      c.stroke();
    }
    c.restore();
    c.textAlign = 'center';
  });
},

  drawTeleportPointMarker(c, o) {
    // Ограничиваем масштабирование, чтобы при сильном отдалении маркеры не закрывали экран
    const z = Math.min(2.5, 1 / this.cam.zoom);
    const isA = o.pointType === 'A';
    const col = isA ? '#38bdf8' : '#f59e0b';
    c.save();
    c.translate(o.x, o.y);
    c.strokeStyle = col;
    c.fillStyle = hexToRgba(col, 0.25);
    c.lineWidth = Math.max(1, 1.5 * z);
    c.beginPath();
    c.arc(0, 0, 10 * z, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(-6 * z, 0); c.lineTo(6 * z, 0);
    c.moveTo(0, -6 * z); c.lineTo(0, 6 * z);
    c.stroke();
    c.fillStyle = '#ffffff';
    c.font = `bold ${Math.round(8 * z)}px monospace`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(o.pointType || 'P', 0, 0);
    c.restore();
  },

  drawColorGrade(c, fxOverride = null) {
    const v = Level.data.visual;
    const graded = fxOverride !== null ? fxOverride : (this.mode === 'play' || this.shading === 'lit');
    if (graded && v.tintAlpha > 0) {
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = hexToRgba(v.tint, v.tintAlpha);
      c.fillRect(0, 0, this.cv.width, this.cv.height);
      c.restore();
    }
    const filterStr = graded ? `brightness(${v.brightness}%) contrast(${v.contrast}%) saturate(${v.saturation}%)` : 'none';
    if (this._cachedFilter !== filterStr) {
      this._cachedFilter = filterStr;
      this.cv.style.filter = filterStr;
    }
  }
};