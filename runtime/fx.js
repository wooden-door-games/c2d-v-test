// fx.js
// Честный запечённый свет (Baking): пересчёт лениво, после паузы в правках, либо принудительно

const FX = {
  noisePattern: null,
  bloomCanvas: null,
  bloomCtx: null,
  vignetteCanvas: null,
  vignetteKey: '',

  // Кэш запечённых текстур света
  bakedLights: new Map(),

  // Состояние инвалидации
  _dirty: true,
  _dirtyAt: 0,
  _dirtyLights: new Set(),
  _dirtyLightsImmediate: false,
  _buildLocalSegCache: new WeakMap(),
  _dynamicOccIds: new Set(),
  _staticOccBakedIds: new Set(),
  _staticSegs: null,
  _staticSegGrid: null,
  _staticSegsVer: 0,
  _segGridSH: 256,
  _segMark: new Uint32Array(256),
  _segStamp: 0,
  _lastPartialBakeAt: 0,
  _lightPosVer: 0,
  _lightsVer: 0,

  // Кэши теней (битмапы)
  _wallShadowCache: new WeakMap(),
  _spriteShadowCache: new WeakMap(),

  // Состояние зума: во время зума берём старые битмапы теней (масштабируем), пересборка после паузы
  _zoomSeen: null, _zoomChangedAt: 0, _budget: 0,
  _shadowDeferredThisFrame: 0, _shadowRebuiltThisFrame: 0, _shadowTotalJob: 0, _shadowDoneJob: 0,
  beginFrame(zoom) {
    if (this._shadowDeferredThisFrame > 0 || this._shadowRebuiltThisFrame > 0) {
      this._shadowDoneJob += this._shadowRebuiltThisFrame;
      this._shadowTotalJob = Math.max(this._shadowTotalJob, this._shadowDoneJob + this._shadowDeferredThisFrame);
      if (this._shadowDeferredThisFrame > 0 && typeof EngineTasks !== 'undefined') {
        const tot = Math.max(1, this._shadowTotalJob);
        const done = Math.min(tot, this._shadowDoneJob);
        EngineTasks.update('fx-shadows', `Preparing shadow cache (${done}/${tot})...`, (done / tot) * 100);
      } else if (this._shadowDeferredThisFrame === 0 && this._shadowTotalJob > 0) {
        if (typeof EngineTasks !== 'undefined') {
          EngineTasks.finish('fx-shadows', 'Shadow cache ready', 450);
        }
        this._shadowTotalJob = 0;
        this._shadowDoneJob = 0;
      }
    }
    this._shadowDeferredThisFrame = 0;
    this._shadowRebuiltThisFrame = 0;
    if (this._zoomSeen !== null && Math.abs(zoom - this._zoomSeen) > 1e-6) this._zoomChangedAt = performance.now();
    this._zoomSeen = zoom;
    this._budget = this.isZooming() ? 6 : 40;
  },
  isZooming() { return performance.now() - this._zoomChangedAt < 140; },

  lights() {
    return Viewport.scene().lights;
  },

  invalidateBuildSegs() {
    this._staticSegs = null;
    this._staticSegGrid = null;
    this._staticSegsVer++;
  },

  clearDynamicOccluders() {
    if (this._dynamicOccIds.size === 0) return;
    this._dynamicOccIds.clear();
    this._staticSegs = null;
    this._staticSegGrid = null;
    this._staticSegsVer++;
  },

  _clearStaticLightNear(obj) {
    if (!obj || this._dirty) return;
    const pad = Math.hypot(obj.w || 0, obj.h || 0) * 0.5 + 32;
    const lights = this.lights();
    for (let i = 0; i < lights.length; i++) {
      const L = lights[i];
      if (!L?.light || L.light.radius <= 0) continue;
      const r = L.light.radius + pad;
      const dx = L.x - obj.x, dy = L.y - obj.y;
      if (dx * dx + dy * dy <= r * r) {
        const b = this.bakedLights.get(L.id);
        if (b) b.staticLKey = '';
        this._dirtyLights.add(L.id);
        this._dirtyLightsImmediate = true;
      }
    }
  },

  onObjectDynamic(obj) {
    if (!obj || !obj.id) return;
    if (obj.type !== 'build' && !obj.blockLight && !obj.blockLighting) return;
    if (this._dynamicOccIds.has(obj.id)) return;
    this._dynamicOccIds.add(obj.id);
    if (this._staticOccBakedIds.has(obj.id)) {
      this._staticOccBakedIds.delete(obj.id);
      this._staticSegs = null;
      this._staticSegGrid = null;
      this._clearStaticLightNear(obj);
    }
  },

  prewarmDynamicObjects(ids) {
    if (!ids || !ids.length) return;
    let removedStatic = false;
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      if (!id || this._dynamicOccIds.has(id)) continue;
      const obj = typeof Level !== 'undefined' ? Level.getObject(id) : null;
      if (!obj || (obj.type !== 'build' && !obj.blockLight && !obj.blockLighting)) continue;
      this._dynamicOccIds.add(id);
      if (this._staticOccBakedIds.has(id)) {
        this._staticOccBakedIds.delete(id);
        removedStatic = true;
        this._clearStaticLightNear(obj);
      }
    }
    if (removedStatic) {
      this._staticSegs = null;
      this._staticSegGrid = null;
    }
  },

  // immediate = true → пересчитать сразу, без ожидания паузы
  invalidateBake(immediate) {
    this._dirty = true;
    this._dirtyAt = immediate ? -Infinity : performance.now();
    this._staticSegs = null;
    this._staticSegGrid = null;
    this._staticSegsVer++;
    this._staticOccBakedIds.clear();
    this._dirtyLights.clear();
    this._dirtyLightsImmediate = !!immediate;
    this._lightPosVer++;
  },

  // Локальная инвалидация конкретной лампы
  invalidateLight(lightId, immediate = true) {
    if (!lightId || this._dirty) return;
    this._dirtyLights.add(lightId);
    this._lightPosVer++;
    if (immediate === true || (immediate === 'tween' && !this.bakedLights.has(lightId))) {
      this._dirtyLightsImmediate = true;
    }
  },

  // Локальная инвалидация только тех ламп, радиус которых пересекает область (x, y, pad)
  invalidateLightsNear(x, y, pad = 24, immediate = true) {
    if (this._dirty) return;
    const lights = this.lights();
    for (let i = 0; i < lights.length; i++) {
      const L = lights[i];
      if (!L?.light || L.light.radius <= 0) continue;
      const r = L.light.radius + pad;
      const dx = L.x - x, dy = L.y - y;
      if (dx * dx + dy * dy <= r * r) {
        this._dirtyLights.add(L.id);
        if (!this.bakedLights.has(L.id)) this._dirtyLightsImmediate = true;
      }
    }
    if (immediate === true && this._dirtyLights.size > 0) {
      this._dirtyLightsImmediate = true;
    }
  },

  // Реакция на движение/поворот/видимость объекта без пересчёта всей карты
  onObjectGeometryChanged(obj, oldX, oldY, immediate = true) {
    if (!obj) return;
    if (immediate === 'tween') {
      const lx = obj._fxLastX, ly = obj._fxLastY, lr = obj._fxLastRot;
      const rot = obj.rotation || 0;
      if (lx !== undefined && ly !== undefined &&
          Math.abs(obj.x - lx) < 0.3 && Math.abs(obj.y - ly) < 0.3 &&
          Math.abs(rot - (lr || 0)) < 0.35) {
        return;
      }
    }
    obj._fxLastX = obj.x;
    obj._fxLastY = obj.y;
    obj._fxLastRot = obj.rotation || 0;

    if (obj.type === 'pointLight') {
      this.invalidateLight(obj.id, immediate);
      return;
    }
    if (obj.type === 'build') {
      if (!this._dynamicOccIds.has(obj.id)) {
        this._staticSegs = null;
        this._staticSegGrid = null;
        this._staticSegsVer++;
      }
      const pad = Math.hypot(obj.w || 0, obj.h || 0) * 0.5 + 32;
      if (oldX !== undefined && oldY !== undefined) this.invalidateLightsNear(oldX, oldY, pad, immediate);
      this.invalidateLightsNear(obj.x, obj.y, pad, immediate);
      return;
    }
    if ((obj.type === 'sprite' || obj.type === 'image' || obj.type === 'sofa' || obj.type === 'fragilePlank') && (obj.blockLight || obj.blockLighting) && !obj.ignoreLighting) {
      if (!this._dynamicOccIds.has(obj.id)) {
        this._staticSegs = null;
        this._staticSegGrid = null;
        this._staticSegsVer++;
      }
      const pad = Math.hypot(obj.w || 0, obj.h || 0) * 0.5 + 24;
      if (oldX !== undefined && oldY !== undefined) this.invalidateLightsNear(oldX, oldY, pad, immediate);
      this.invalidateLightsNear(obj.x, obj.y, pad, immediate);
    }
  },

  ensureBaked() {
    if (this._dirty) {
      // Пока пользователь тащит/правит, не пересчитываем каждый кадр: ждём паузу 150 мс
      if (this.bakedLights.size > 0 && !this._dirtyLightsImmediate && performance.now() - this._dirtyAt < 150) return;
      this.rebuildLighting();
      return;
    }
    if (this._dirtyLights && this._dirtyLights.size > 0) {
      this.rebuildDirtyLights();
    }
  },

  _levelBakeCache: new Map(),
  _activeFxLevelId: null,
  _inFxLevelContext: false,

  _saveFxLevelState(levelId) {
    if (!levelId) return;
    this._levelBakeCache.set(levelId, {
      bakedLights: this.bakedLights,
      _dirty: this._dirty,
      _dirtyAt: this._dirtyAt,
      _dirtyLights: this._dirtyLights,
      _dirtyLightsImmediate: this._dirtyLightsImmediate,
      _dynamicOccIds: this._dynamicOccIds,
      _staticOccBakedIds: this._staticOccBakedIds,
      _staticSegs: this._staticSegs,
      _staticSegGrid: this._staticSegGrid,
      _staticSegsVer: this._staticSegsVer
    });
  },

  _loadFxLevelState(levelId) {
    const st = this._levelBakeCache.get(levelId);
    if (st) {
      this.bakedLights = st.bakedLights;
      this._dirty = st._dirty;
      this._dirtyAt = st._dirtyAt;
      this._dirtyLights = st._dirtyLights;
      this._dirtyLightsImmediate = st._dirtyLightsImmediate;
      this._dynamicOccIds = st._dynamicOccIds;
      this._staticOccBakedIds = st._staticOccBakedIds;
      this._staticSegs = st._staticSegs;
      this._staticSegGrid = st._staticSegGrid;
      this._staticSegsVer = st._staticSegsVer;
    } else {
      this.bakedLights = new Map();
      this._dirty = true;
      this._dirtyAt = -Infinity;
      this._dirtyLights = new Set();
      this._dirtyLightsImmediate = true;
      this._dynamicOccIds = new Set();
      this._staticOccBakedIds = new Set();
      this._staticSegs = null;
      this._staticSegGrid = null;
      this._staticSegsVer++;
    }
    this._activeFxLevelId = levelId;
  },

  withLevelContext(levelId, fn) {
    if (!levelId) return fn();
    const prevId = this._activeFxLevelId || (typeof Level !== 'undefined' && Level.data?.currentLevelId) || '__default__';
    if (prevId === levelId) return fn();
    this._saveFxLevelState(prevId);
    this._loadFxLevelState(levelId);
    this._inFxLevelContext = true;
    try {
      return fn();
    } finally {
      this._inFxLevelContext = false;
      this._saveFxLevelState(levelId);
      this._loadFxLevelState(prevId);
    }
  },

  clearCaches() {
    this._wallShadowCache = new WeakMap();
    this._spriteShadowCache = new WeakMap();
    if (!this._inFxLevelContext && this._levelBakeCache) {
      this._levelBakeCache.clear();
      this._activeFxLevelId = (typeof Level !== 'undefined' && Level.data?.currentLevelId) || null;
    }
  },

  applyShadow(c, o, zoom, lights) {
    const v = Level.data.visual;
    if (!(v.shadows > 0) || o.castShadow === false || o.ignoreLighting) return;
    if (o.opacity !== undefined && o.opacity <= 0.04) return;

    let dx = 0.55, dy = 0.83, k = 1;
    let best = null, bdSq = Infinity;
    for (let i = 0; i < lights.length; i++) {
      const L = lights[i];
      if (L.visible === false || L.light?.enabled === false || (L.light?.intensity ?? 1) <= 0.004 || (L.light?.radius ?? 0) <= 0) continue;
      const rLim = L.light.radius * 1.4;
      const dxL = o.x - L.x, dyL = o.y - L.y;
      if (dxL > rLim || dxL < -rLim || dyL > rLim || dyL < -rLim) continue;
      const dSq = dxL * dxL + dyL * dyL;
      if (dSq < bdSq && dSq < rLim * rLim) {
        bdSq = dSq;
        best = L;
      }
    }
    if (best) {
      const bd = Math.sqrt(bdSq), R = best.light.radius;
      dx = (o.x - best.x) / (bd || 1);
      dy = (o.y - best.y) / (bd || 1);
      k = 0.6 + 0.8 * Math.min(1, bd / R);
    }
    const dist = v.shadowDist * zoom * k;
    c.shadowColor = `rgba(0,0,0,${Math.min(0.68, v.shadows * 0.72)})`;
    c.shadowBlur = Math.max(1.5, v.shadowBlur) * zoom;
    c.shadowOffsetX = dx * dist;
    c.shadowOffsetY = dy * dist;
  },

  // Тень спрайта через кэш-битмап. Возвращает true, если нарисовала спрайт сама.
  drawShadowedSprite(c, o, zoom, lights, vp) {
    const v = Level.data.visual;
    if (!(v.shadows > 0)) return false;
    if (o.opacity !== undefined && o.opacity <= 0.04) return false;
    if (vp?._scriptDynamicIds?.has(o.id)) return false;

    let dx = 0.55, dy = 0.83, k = 1, best = null, bdSq = Infinity;
    for (let i = 0; i < lights.length; i++) {
      const L = lights[i];
      if (L.visible === false || L.light?.enabled === false || (L.light?.intensity ?? 1) <= 0.004 || (L.light?.radius ?? 0) <= 0) continue;
      const rLim = L.light.radius * 1.4;
      const dxL = o.x - L.x, dyL = o.y - L.y;
      if (dxL > rLim || dxL < -rLim || dyL > rLim || dyL < -rLim) continue;
      const dSq = dxL * dxL + dyL * dyL;
      if (dSq < bdSq && dSq < rLim * rLim) { bdSq = dSq; best = L; }
    }
    if (best) {
      const bd = Math.sqrt(bdSq);
      dx = (o.x - best.x) / (bd || 1);
      dy = (o.y - best.y) / (bd || 1);
      k = 0.6 + 0.8 * Math.min(1, bd / best.light.radius);
    }
    const dist = v.shadowDist * zoom * k, blur = Math.max(1.5, v.shadowBlur) * zoom;
    const alpha = Math.min(0.68, v.shadows * 0.72);
    const offX = dx * dist, offY = dy * dist;
    const rot = o.rotation || 0, rad = rot * Math.PI / 180;
    const fxFlag = o.flipX ? 1 : 0, fyFlag = o.flipY ? 1 : 0;
    const cm = (typeof Level !== 'undefined' && Level.getCollisionMode) ? Level.getCollisionMode(o) : (o.solid ? 'simple' : 'none');
    const sFlag = cm === 'complex' ? 2 : (cm === 'simple' ? 1 : 0), lFlag = o.locked ? 1 : 0;
    const op = o.opacity;

    const cs = Math.abs(Math.cos(rad)), sn = Math.abs(Math.sin(rad));
    const ex = (o.w / 2) * cs + (o.h / 2) * sn, ey = (o.w / 2) * sn + (o.h / 2) * cs;
    const rawPad = Math.ceil(blur * 2 + Math.max(Math.abs(offX), Math.abs(offY))) + 4;
    const rawW = ex * 2 * zoom + rawPad * 2, rawH = ey * 2 * zoom + rawPad * 2;
    const maxPix = 6400000, maxDim = 4096;
    const areaScale = (rawW > 0 && rawH > 0)
      ? Math.min(1, Math.sqrt(maxPix / (rawW * rawH)), maxDim / rawW, maxDim / rawH)
      : 1;
    if (areaScale < 0.9) return false;
    const bmpZoom = Math.max(0.05, zoom * areaScale);

    let e = this._spriteShadowCache.get(o);
    if (!e) {
      e = { cv: null, W: 0, H: 0, zoom: 1, spriteId: null, imageId: null, w: -1, h: -1, rot: 0, fxFlag: -1, fyFlag: -1, op: -1, sFlag: -1, lFlag: -1, mode: '', blur: -1, alpha: -1, offX: 0, offY: 0, stableCount: 0 };
      this._spriteShadowCache.set(o, e);
    }

    const baseMatch = e.cv !== null &&
      e.spriteId === o.spriteId && e.imageId === o.imageId &&
      e.w === o.w && e.h === o.h && e.rot === rot &&
      e.fxFlag === fxFlag && e.fyFlag === fyFlag && e.op === op &&
      e.sFlag === sFlag && e.lFlag === lFlag && e.mode === vp.mode;

    const fresh = baseMatch &&
      Math.abs(e.zoom - bmpZoom) <= bmpZoom * 0.18 + 0.01 &&
      Math.abs(e.blur - blur) <= Math.max(0.4, blur * 0.25) &&
      Math.abs(e.alpha - alpha) < 0.01 &&
      Math.abs(e.offX - offX) < 0.75 &&
      Math.abs(e.offY - offY) < 0.75;

    const busy = this.isZooming() || !!vp.drag || this._budget <= 0;
    const stale = !fresh && baseMatch && busy;
    if (stale && this._budget <= 0) this._shadowDeferredThisFrame++;

    if (!fresh && !stale) {
      // Wait 1 stable frame only if object metrics/drag are actively changing without an existing bitmap
      const geomMatch = e.lastW === o.w && e.lastH === o.h && e.lastRot === rot;
      const sameLast = geomMatch && e.lastOffX === offX && e.lastOffY === offY && e.lastZoom === zoom;
      e.lastOffX = offX; e.lastOffY = offY; e.lastZoom = zoom; e.lastW = o.w; e.lastH = o.h; e.lastRot = rot;
      if (!baseMatch && !sameLast && (vp.drag || !geomMatch)) return false;

      const pad = Math.ceil((blur * 2 + Math.max(Math.abs(offX), Math.abs(offY))) * areaScale) + 4;
      const W = Math.max(1, Math.ceil(ex * 2 * bmpZoom + pad * 2));
      const H = Math.max(1, Math.ceil(ey * 2 * bmpZoom + pad * 2));

      let cv = e.cv;
      if (!cv) cv = document.createElement('canvas');
      if (cv.width !== W || cv.height !== H) {
        cv.width = W; cv.height = H;
      } else {
        const prevCtx = e._bc || cv.getContext('2d');
        prevCtx.setTransform(1, 0, 0, 1, 0, 0);
        prevCtx.clearRect(0, 0, W, H);
      }
      const bc = e._bc || (e._bc = cv.getContext('2d'));
      bc.save();
      bc.imageSmoothingEnabled = false;
      bc.translate(W / 2 - o.x * bmpZoom, H / 2 - o.y * bmpZoom); bc.scale(bmpZoom, bmpZoom);
      bc.shadowColor = `rgba(0,0,0,${alpha})`; bc.shadowBlur = blur * areaScale;
      bc.shadowOffsetX = offX * areaScale; bc.shadowOffsetY = offY * areaScale;
      vp.drawSpriteObject(bc, o, bmpZoom, true);
      bc.restore();

      e.cv = cv; e.W = W; e.H = H; e.zoom = bmpZoom;
      e.spriteId = o.spriteId; e.imageId = o.imageId; e.w = o.w; e.h = o.h; e.rot = rot;
      e.fxFlag = fxFlag; e.fyFlag = fyFlag; e.op = op; e.sFlag = sFlag; e.lFlag = lFlag; e.mode = vp.mode;
      e.blur = blur; e.alpha = alpha; e.offX = offX; e.offY = offY;
      this._budget--;
      this._shadowRebuiltThisFrame++;
    }
    const isSmoothAsset = o.type === 'image' || (o.type === 'sprite' && (Level.data?.sprites?.[o.spriteId]?.vectors?.length || 0) > 0);
    const prevSmooth = c.imageSmoothingEnabled;
    const prevQual = 'imageSmoothingQuality' in c ? c.imageSmoothingQuality : undefined;
    c.imageSmoothingEnabled = isSmoothAsset;
    if (isSmoothAsset && 'imageSmoothingQuality' in c) c.imageSmoothingQuality = zoom < 0.75 ? 'medium' : 'high';
    c.drawImage(e.cv, o.x - e.W / 2 / e.zoom, o.y - e.H / 2 / e.zoom, e.W / e.zoom, e.H / e.zoom);
    c.imageSmoothingEnabled = prevSmooth;
    if (prevQual !== undefined) c.imageSmoothingQuality = prevQual;
    return true;
  },

  // Чанковая зум-независимая мягкая тень стен в 2x (без жёстких чёрных полос под стенами)
  drawWallShadow(c, o, walls, zoom, lights, prep = null, viewBounds = null) {
    const v = Level.data.visual;
    if (!(v.shadows > 0) || !walls.length) return;

    const isCompact = Math.max(o.w || 0, o.h || 0) <= 320;
    let dx = 0.25, dy = 0.72, k = 1;
    let dist = Math.min(5, (v.shadowDist || 5) * 0.62);

    if (isCompact) {
      let best = null, bdSq = Infinity;
      for (let i = 0; i < lights.length; i++) {
        const L = lights[i];
        if (L.visible === false || L.light?.enabled === false || (L.light?.intensity ?? 1) <= 0.004 || (L.light?.radius ?? 0) <= 0) continue;
        const rLim = L.light.radius * 1.5 + Math.hypot(o.w || 0, o.h || 0) * 0.5;
        const dxL = o.x - L.x, dyL = o.y - L.y;
        if (dxL > rLim || dxL < -rLim || dyL > rLim || dyL < -rLim) continue;
        const dSq = dxL * dxL + dyL * dyL;
        if (dSq < bdSq && dSq < rLim * rLim) { bdSq = dSq; best = L; }
      }
      if (best) {
        const bd = Math.sqrt(bdSq);
        dx = (o.x - best.x) / (bd || 1);
        dy = (o.y - best.y) / (bd || 1);
        k = 0.6 + 0.7 * Math.min(1, bd / Math.max(1, best.light.radius));
      }
      dist = Math.min(7.5, (v.shadowDist || 5) * k);
    }

    const blur = Math.max(4, Math.min(14, (v.shadowBlur || 7) * 0.95));
    const blurQ = Math.round(blur * 2) / 2;
    const alpha = Math.min(0.46, v.shadows * 0.56);
    const offX = dx * dist, offY = dy * dist;
    const rad = (o.rotation || 0) * Math.PI / 180;
    const cos = Math.cos(-rad), sin = Math.sin(-rad);
    const ldx = offX * cos - offY * sin;
    const ldy = offX * sin + offY * cos;

    let cache = this._wallShadowCache.get(walls);
    if (!cache || Math.abs(cache.blurQ - blurQ) > 0.5) {
      const CHUNK = 512;
      const SCALE = 2;
      const PAD = Math.ceil(blurQ * 2) + 8;
      const buckets = new Map();
      for (let i = 0; i < walls.length; i++) {
        const w = walls[i];
        const gx0 = Math.floor((w.x - PAD) / CHUNK), gx1 = Math.floor((w.x + w.s + PAD) / CHUNK);
        const gy0 = Math.floor((w.y - PAD) / CHUNK), gy1 = Math.floor((w.y + w.s + PAD) / CHUNK);
        for (let gy = gy0; gy <= gy1; gy++) {
          for (let gx = gx0; gx <= gx1; gx++) {
            const key = `${gx},${gy}`;
            let list = buckets.get(key);
            if (!list) { list = []; buckets.set(key, list); }
            list.push(w);
          }
        }
      }
      cache = { CHUNK, SCALE, PAD, blurQ, buckets, chunks: new Map() };
      this._wallShadowCache.set(walls, cache);
    }

    let minX = -o.w * 0.5, maxX = o.w * 0.5, minY = -o.h * 0.5, maxY = o.h * 0.5;
    if (viewBounds) {
      if (!rad) {
        minX = viewBounds.minX - o.x; maxX = viewBounds.maxX - o.x;
        minY = viewBounds.minY - o.y; maxY = viewBounds.maxY - o.y;
      } else {
        const bx = [viewBounds.minX - o.x, viewBounds.maxX - o.x];
        const by = [viewBounds.minY - o.y, viewBounds.maxY - o.y];
        minX = Infinity; maxX = -Infinity; minY = Infinity; maxY = -Infinity;
        for (let ix = 0; ix < 2; ix++) {
          for (let iy = 0; iy < 2; iy++) {
            const lx = bx[ix] * cos - by[iy] * sin;
            const ly = bx[ix] * sin + by[iy] * cos;
            if (lx < minX) minX = lx;
            if (lx > maxX) maxX = lx;
            if (ly < minY) minY = ly;
            if (ly > maxY) maxY = ly;
          }
        }
      }
    }

    const CHUNK = cache.CHUNK, SCALE = cache.SCALE, PAD = cache.PAD;
    const margin = PAD + Math.max(Math.abs(ldx), Math.abs(ldy)) + 8;
    const gx0 = Math.floor((minX - margin) / CHUNK);
    const gx1 = Math.floor((maxX + margin) / CHUNK);
    const gy0 = Math.floor((minY - margin) / CHUNK);
    const gy1 = Math.floor((maxY + margin) / CHUNK);

    c.save();
    c.globalAlpha *= alpha;
    const prevSmooth = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = true;
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const key = `${gx},${gy}`;
        let ch = cache.chunks.get(key);
        if (ch === undefined) {
          const list = cache.buckets.get(key);
          if (!list || !list.length) { cache.chunks.set(key, null); continue; }
          const cv = document.createElement('canvas');
          cv.width = CHUNK * SCALE; cv.height = CHUNK * SCALE;
          const bc = cv.getContext('2d');
          if (!bc) { cv.width = 0; cv.height = 0; cache.chunks.set(key, null); continue; }
          const ox = gx * CHUNK, oy = gy * CHUNK;
          const supportsFilter = 'filter' in bc;

          if (supportsFilter) {
            const fullW = CHUNK + PAD * 2;
            const fullPx = fullW * SCALE;
            let scratch = this._wallShadowScratch;
            if (!scratch) scratch = this._wallShadowScratch = document.createElement('canvas');
            if (scratch.width !== fullPx || scratch.height !== fullPx) {
              scratch.width = fullPx; scratch.height = fullPx;
            }
            const scx = scratch.getContext('2d');
            if (!scx) { cv.width = 0; cv.height = 0; cache.chunks.set(key, null); continue; }
            scx.setTransform(1, 0, 0, 1, 0, 0);
            scx.clearRect(0, 0, fullPx, fullPx);
            scx.save();
            scx.scale(SCALE, SCALE);
            scx.translate(PAD - ox, PAD - oy);
            scx.fillStyle = '#000000';
            if (typeof Path2D !== 'undefined') {
              const p = new Path2D();
              for (let i = 0; i < list.length; i++) {
                const w = list[i];
                p.rect(w.x, w.y, w.s, w.s);
              }
              scx.fill(p);
            } else {
              for (let i = 0; i < list.length; i++) {
                const w = list[i];
                scx.fillRect(w.x, w.y, w.s, w.s);
              }
            }
            scx.restore();

            bc.save();
            bc.filter = `blur(${(blurQ * 0.55 * SCALE).toFixed(2)}px)`;
            bc.drawImage(scratch, -PAD * SCALE, -PAD * SCALE, fullPx, fullPx);
            bc.restore();
          } else {
            bc.save();
            bc.scale(SCALE, SCALE);
            bc.translate(-ox, -oy);
            bc.shadowColor = '#000000';
            bc.shadowBlur = blurQ * SCALE;
            bc.fillStyle = 'rgba(0,0,0,0.45)';
            if (typeof Path2D !== 'undefined') {
              const p = new Path2D();
              for (let i = 0; i < list.length; i++) {
                const w = list[i];
                p.rect(w.x, w.y, w.s, w.s);
              }
              bc.fill(p);
            } else {
              for (let i = 0; i < list.length; i++) {
                const w = list[i];
                bc.fillRect(w.x, w.y, w.s, w.s);
              }
            }
            bc.restore();
          }
          ch = { cv, x: ox, y: oy };
          cache.chunks.set(key, ch);
        }
        if (ch) c.drawImage(ch.cv, ch.x + ldx, ch.y + ldy, CHUNK, CHUNK);
      }
    }
    c.imageSmoothingEnabled = prevSmooth;
    c.restore();
  },

  // Кэшируем контур стен конкретной Structure в её локальных координатах один раз на весь её cells (раздельно для topdown и side)
  _getBuildLocalSegs(bo, isSide = (typeof Level !== 'undefined' && Level.isSideView?.())) {
    if (!bo?.cells) return [];
    let entry = this._buildLocalSegCache.get(bo.cells);
    const modeKey = isSide ? 'side' : 'topdown';
    if (entry && entry[modeKey]) return entry[modeKey];
    if (!entry) {
      entry = { topdown: null, side: null };
      this._buildLocalSegCache.set(bo.cells, entry);
    }

    const prep = getPrep(bo);
    const solids = isSide ? prep?.sideSolids : prep?.walls;
    if (!solids || !solids.length) {
      entry[modeKey] = [];
      return entry[modeKey];
    }

    const hGroups = new Map();
    const vGroups = new Map();
    const hCounts = new Map();
    const vCounts = new Map();
    const q = (v) => Math.round(v * 10);

    const addH = (y, x1, x2) => {
      const py = q(y), a = q(x1), b = q(x2);
      const lo = a < b ? a : b, hi = a < b ? b : a;
      let sub = hCounts.get(py);
      if (!sub) { sub = new Map(); hCounts.set(py, sub); }
      const k = `${lo}|${hi}`;
      sub.set(k, (sub.get(k) || 0) + 1);
    };
    const addV = (x, y1, y2) => {
      const px = q(x), a = q(y1), b = q(y2);
      const lo = a < b ? a : b, hi = a < b ? b : a;
      let sub = vCounts.get(px);
      if (!sub) { sub = new Map(); vCounts.set(px, sub); }
      const k = `${lo}|${hi}`;
      sub.set(k, (sub.get(k) || 0) + 1);
    };

    const ws0 = bo.cells[0] ? bo.cells[0].s : 16;
    const wset = prep.wallSet;
    const fset = isSide ? prep.floorSet : null;
    const hasSolid = (key) => (wset && wset.has(key)) || (fset && fset.has(key));
    for (let j = 0; j < solids.length; j++) {
      const w = solids[j];
      const s = w.s || ws0;
      const hasTop = hasSolid(`${w.x},${w.y - s}`);
      const hasBot = hasSolid(`${w.x},${w.y + s}`);
      const hasL = hasSolid(`${w.x - s},${w.y}`);
      const hasR = hasSolid(`${w.x + s},${w.y}`);
      const x = w.x, y = w.y;
      if (!hasTop) addH(y, x, x + s);
      if (!hasBot) addH(y + s, x, x + s);
      if (!hasL) addV(x, y, y + s);
      if (!hasR) addV(x + s, y, y + s);
    }

    hCounts.forEach((sub, py) => {
      sub.forEach((cnt, key) => {
        if (cnt > 1) return;
        const bar = key.indexOf('|');
        const a = parseInt(key.slice(0, bar), 10) / 10;
        const b = parseInt(key.slice(bar + 1), 10) / 10;
        const pos = py / 10;
        let list = hGroups.get(pos);
        if (!list) { list = []; hGroups.set(pos, list); }
        list.push([a, b]);
      });
    });
    vCounts.forEach((sub, px) => {
      sub.forEach((cnt, key) => {
        if (cnt > 1) return;
        const bar = key.indexOf('|');
        const a = parseInt(key.slice(0, bar), 10) / 10;
        const b = parseInt(key.slice(bar + 1), 10) / 10;
        const pos = px / 10;
        let list = vGroups.get(pos);
        if (!list) { list = []; vGroups.set(pos, list); }
        list.push([a, b]);
      });
    });

    const out = [];
    const merge = (groups, horizontal) => {
      groups.forEach((list, pos) => {
        list.sort((m, n) => m[0] - n[0]);
        let a = list[0][0], b = list[0][1];
        for (let i = 1; i < list.length; i++) {
          if (list[i][0] <= b + 0.05) {
            if (list[i][1] > b) b = list[i][1];
          } else {
            out.push(horizontal ? { x1: a, y1: pos, x2: b, y2: pos } : { x1: pos, y1: a, x2: pos, y2: b });
            a = list[i][0]; b = list[i][1];
          }
        }
        out.push(horizontal ? { x1: a, y1: pos, x2: b, y2: pos } : { x1: pos, y1: a, x2: pos, y2: b });
      });
    };
    merge(hGroups, true);
    merge(vGroups, false);
    entry[modeKey] = out;
    return out;
  },

  _appendObjectWorldSegs(o, out) {
    if (!o || o.visible === false || o.ignoreLighting) return;
    if (o.type === 'build') {
      if (!o.cells) return;
      const local = this._getBuildLocalSegs(o);
      if (!local.length) return;
      const bx = o.x, by = o.y;
      const rot = o.rotation || 0;
      if (!rot) {
        for (let i = 0; i < local.length; i++) {
          const s = local[i];
          out.push({ x1: bx + s.x1, y1: by + s.y1, x2: bx + s.x2, y2: by + s.y2 });
        }
      } else {
        const rad = rot * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
        for (let i = 0; i < local.length; i++) {
          const s = local[i];
          out.push({
            x1: bx + s.x1 * cos - s.y1 * sin,
            y1: by + s.x1 * sin + s.y1 * cos,
            x2: bx + s.x2 * cos - s.y2 * sin,
            y2: by + s.x2 * sin + s.y2 * cos
          });
        }
      }
      return;
    }
    if ((o.type === 'sprite' || o.type === 'image' || o.type === 'sofa' || (o.type === 'fragilePlank' && !o._broken)) && (o.blockLight || o.blockLighting)) {
      const hw = (o.w || 0) * 0.5, hh = (o.h || 0) * 0.5;
      if (hw <= 0 || hh <= 0) return;
      const rad = (o.rotation || 0) * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
      const x1 = o.x + (-hw * cos + hh * sin), y1 = o.y + (-hw * sin - hh * cos);
      const x2 = o.x + (hw * cos + hh * sin), y2 = o.y + (hw * sin - hh * cos);
      const x3 = o.x + (hw * cos - hh * sin), y3 = o.y + (hw * sin + hh * cos);
      const x4 = o.x + (-hw * cos - hh * sin), y4 = o.y + (-hw * sin + hh * cos);
      out.push(
        { x1, y1, x2, y2 },
        { x1: x2, y1: y2, x2: x3, y2: y3 },
        { x1: x3, y1: y3, x2: x4, y2: y4 },
        { x1: x4, y1: y4, x2: x1, y2: y1 }
      );
    }
  },

  buildStaticWallSegments() {
    const out = [];
    const objs = Level.data.objects;
    for (let i = 0; i < objs.length; i++) {
      const bo = objs[i];
      if (bo.type !== 'build' || !bo.cells) continue;
      if (this._dynamicOccIds.has(bo.id)) continue;
      this._staticOccBakedIds.add(bo.id);
      this._appendObjectWorldSegs(bo, out);
    }
    return out;
  },

  buildAllStaticSegments() {
    this._staticOccBakedIds.clear();
    const out = this.buildStaticWallSegments();
    const objs = Level.data.objects;
    for (let i = 0; i < objs.length; i++) {
      const sp = objs[i];
      if ((sp.type !== 'sprite' && sp.type !== 'image' && sp.type !== 'sofa' && sp.type !== 'fragilePlank') || (sp.type === 'fragilePlank' && sp._broken) || sp.visible === false || (!sp.blockLight && !sp.blockLighting) || sp.ignoreLighting) continue;
      if (this._dynamicOccIds.has(sp.id)) continue;
      this._staticOccBakedIds.add(sp.id);
      this._appendObjectWorldSegs(sp, out);
    }
    return out;
  },

  buildAllWallSegments() {
    const out = this.getStaticSegs().slice();
    if (this._dynamicOccIds.size > 0) {
      for (const id of this._dynamicOccIds) {
        const o = Level.getObject(id);
        if (o) this._appendObjectWorldSegs(o, out);
      }
    }
    return out;
  },

  _buildSegGrid(segs) {
    const SH = this._segGridSH || 256;
    const grid = new Map();
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const minX = s.x1 < s.x2 ? s.x1 : s.x2, maxX = s.x1 > s.x2 ? s.x1 : s.x2;
      const minY = s.y1 < s.y2 ? s.y1 : s.y2, maxY = s.y1 > s.y2 ? s.y1 : s.y2;
      const gx0 = Math.floor(minX / SH), gx1 = Math.floor(maxX / SH);
      const gy0 = Math.floor(minY / SH), gy1 = Math.floor(maxY / SH);
      for (let gy = gy0; gy <= gy1; gy++) {
        const row = (gy + 1048576) * 2097152;
        for (let gx = gx0; gx <= gx1; gx++) {
          const k = row + (gx + 1048576);
          let cell = grid.get(k);
          if (!cell) { cell = []; grid.set(k, cell); }
          cell.push(i);
        }
      }
    }
    if (this._segMark.length < segs.length) {
      this._segMark = new Uint32Array(segs.length + 256);
    }
    this._staticSegGrid = grid;
    return grid;
  },

  getStaticSegs() {
    if (!this._staticSegs) {
      this._staticSegs = this.buildAllStaticSegments();
      this._staticSegGrid = null;
      this._staticSegsVer++;
    }
    return this._staticSegs;
  },

  getSegs() {
    return this.getStaticSegs();
  },

  _queryStaticNearSegs(cx, cy, R, out) {
    out.length = 0;
    const segs = this.getStaticSegs();
    if (!segs || !segs.length) return out;
    const grid = this._staticSegGrid || this._buildSegGrid(segs);
    const SH = this._segGridSH || 256;
    let stamp = ++this._segStamp;
    if (stamp === 0xffffffff) { this._segMark.fill(0); stamp = this._segStamp = 1; }
    const mark = this._segMark;

    const minX = cx - R, maxX = cx + R, minY = cy - R, maxY = cy + R;
    const rSq = (R + 2) * (R + 2);
    const gx0 = Math.floor(minX / SH), gx1 = Math.floor(maxX / SH);
    const gy0 = Math.floor(minY / SH), gy1 = Math.floor(maxY / SH);

    for (let gy = gy0; gy <= gy1; gy++) {
      const row = (gy + 1048576) * 2097152;
      for (let gx = gx0; gx <= gx1; gx++) {
        const cell = grid.get(row + (gx + 1048576));
        if (!cell) continue;
        for (let k = 0; k < cell.length; k++) {
          const idx = cell[k];
          if (mark[idx] === stamp) continue;
          mark[idx] = stamp;
          const s = segs[idx];
          if (Math.max(s.x1, s.x2) < minX || Math.min(s.x1, s.x2) > maxX ||
              Math.max(s.y1, s.y2) < minY || Math.min(s.y1, s.y2) > maxY) continue;
          const vx = s.x2 - s.x1, vy = s.y2 - s.y1;
          const lenSq = vx * vx + vy * vy;
          let t = lenSq > 1e-9 ? ((cx - s.x1) * vx + (cy - s.y1) * vy) / lenSq : 0;
          if (t < 0) t = 0; else if (t > 1) t = 1;
          const px = s.x1 + vx * t - cx, py = s.y1 + vy * t - cy;
          if (px * px + py * py <= rSq) out.push(s);
        }
      }
    }
    return out;
  },

  _getDynamicSegsInBounds(cx, cy, R, out) {
    out.length = 0;
    if (this._dynamicOccIds.size === 0) return out;
    const rSq = (R + 2) * (R + 2);
    const tmp = this._dynRawScratch || (this._dynRawScratch = []);
    const byId = typeof Viewport !== 'undefined' ? Viewport._scene?.byId : null;
    for (const id of this._dynamicOccIds) {
      const o = (byId && byId.get(id)) || Level.getObject(id);
      if (!o || o.visible === false || o.ignoreLighting) continue;
      if (o.type !== 'build' && !o.blockLight && !o.blockLighting) continue;
      if (o.type !== 'build' && o.opacity !== undefined && o.opacity <= 0.004) continue;
      const pad = Math.hypot(o.w || 0, o.h || 0) * 0.5 + 8;
      if (Math.abs(o.x - cx) > R + pad || Math.abs(o.y - cy) > R + pad) continue;
      tmp.length = 0;
      this._appendObjectWorldSegs(o, tmp);
      for (let i = 0; i < tmp.length; i++) {
        const s = tmp[i];
        const vx = s.x2 - s.x1, vy = s.y2 - s.y1;
        const lenSq = vx * vx + vy * vy;
        let t = lenSq > 1e-9 ? ((cx - s.x1) * vx + (cy - s.y1) * vy) / lenSq : 0;
        if (t < 0) t = 0; else if (t > 1) t = 1;
        const px = s.x1 + vx * t - cx, py = s.y1 + vy * t - cy;
        if (px * px + py * py <= rSq) out.push(s);
      }
    }
    return out;
  },

  _isPointInDynamicOcc(px, py) {
    if (this._dynamicOccIds.size === 0) return false;
    const byId = typeof Viewport !== 'undefined' ? Viewport._scene?.byId : null;
    const DEG2RAD = Math.PI / 180;
    for (const id of this._dynamicOccIds) {
      const o = (byId && byId.get(id)) || Level.getObject(id);
      if (!o || o.visible === false || o.ignoreLighting) continue;
      if (o.type !== 'build' && !o.blockLight && !o.blockLighting) continue;
      if (o.type !== 'build' && o.opacity !== undefined && o.opacity <= 0.004) continue;
      const dx = px - o.x, dy = py - o.y;
      const rot = o.rotation || 0;
      let lx = dx, ly = dy;
      if (rot) {
        const a = -rot * DEG2RAD, cs = Math.cos(a), sn = Math.sin(a);
        lx = dx * cs - dy * sn;
        ly = dx * sn + dy * cs;
      }
      if (o.type === 'build') {
        if (Math.abs(lx) > (o.w || 0) * 0.5 || Math.abs(ly) > (o.h || 0) * 0.5) continue;
        const prep = getPrep(o);
        const isSide = typeof Level !== 'undefined' && Level.isSideView?.();
        const walls = isSide ? prep?.sideSolids : prep?.walls;
        if (!walls) continue;
        for (let i = 0; i < walls.length; i++) {
          const w = walls[i];
          if (lx > w.x + 0.5 && lx < w.x + w.s - 0.5 && ly > w.y + 0.5 && ly < w.y + w.s - 0.5) return true;
        }
      } else {
        if (Math.abs(lx) < (o.w || 0) * 0.5 - 0.5 && Math.abs(ly) < (o.h || 0) * 0.5 - 0.5) return true;
      }
    }
    return false;
  },

  _queryNearSegs(cx, cy, R, allSegs, out) {
    this._queryStaticNearSegs(cx, cy, R, out);
    if (this._dynamicOccIds.size > 0) {
      const dyn = this._dynQueryScratch || (this._dynQueryScratch = []);
      this._getDynamicSegsInBounds(cx, cy, R, dyn);
      for (let i = 0; i < dyn.length; i++) out.push(dyn[i]);
    }
    return out;
  },

  // Видимая область конуса фонарика: [x0,y0,x1,y1,...] в мировых координатах. Лучи только внутри угла конуса.
  beamPolygon(o, L, half, px, py) {
    const near = this._beamNearScratch || (this._beamNearScratch = []);
    this._queryNearSegs(o.x, o.y, L + 16, null, near);
    const hit = (ox, oy, dx, dy, max) => {
      let best = max;
      for (let j = 0; j < near.length; j++) {
        const s = near[j], sdx = s.x2 - s.x1, sdy = s.y2 - s.y1, den = dx * sdy - dy * sdx;
        if (Math.abs(den) < 1e-9) continue;
        const qx = s.x1 - ox, qy = s.y1 - oy;
        const t = (qx * sdy - qy * sdx) / den, u = (qx * dy - qy * dx) / den;
        if (t > 0.001 && t < best && u >= -0.0002 && u <= 1.0002) best = t;
      }
      return best;
    };
    let ox = o.x, oy = o.y;
    if (px !== undefined) {
      const vx = o.x - px, vy = o.y - py, d = Math.hypot(vx, vy);
      if (d > 0.01) { const t = hit(px, py, vx / d, vy / d, d); if (t < d) { ox = px + vx / d * Math.max(0, t - 0.6); oy = py + vy / d * Math.max(0, t - 0.6); } }
    }
    const a0 = o.dir - half, a1 = o.dir + half, TWO = Math.PI * 2;
    const angles = [];
    const n = Math.max(20, Math.min(72, Math.ceil((half * 2 * 180 / Math.PI) / 2.5)));
    for (let i = 0; i <= n; i++) angles.push(a0 + (a1 - a0) * i / n);
    const eps = 0.0004;
    for (let i = 0; i < near.length; i++) {
      const s = near[i];
      [Math.atan2(s.y1 - oy, s.x1 - ox), Math.atan2(s.y2 - oy, s.x2 - ox)].forEach((a) => {
        let da = ((a - o.dir) % TWO + TWO + Math.PI) % TWO - Math.PI;
        if (Math.abs(da) > half + eps) return;
        const c = o.dir + da;
        angles.push(Math.max(a0, Math.min(a1, c - eps)), Math.max(a0, Math.min(a1, c)), Math.max(a0, Math.min(a1, c + eps)));
      });
    }
    angles.sort((p, q) => p - q);
    const pts = [ox, oy];
    for (let i = 0; i < angles.length; i++) {
      const a = angles[i], dx = Math.cos(a), dy = Math.sin(a), t = hit(ox, oy, dx, dy, L);
      pts.push(ox + dx * t, oy + dy * t);
    }
    return pts;
  },

  _computeVisibilityForSegs(L, segs) {
    if (!segs || segs.length === 0) return null;
    const R = L.light.radius;
    const TWO_PI = Math.PI * 2;
    const norm = (a) => (a % TWO_PI + TWO_PI) % TWO_PI;

    const angles = [];
    const steps = 64;
    for (let i = 0; i < steps; i++) angles.push((i * TWO_PI) / steps);

    const eps = 0.00008;
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      const a1 = Math.atan2(s.y1 - L.y, s.x1 - L.x);
      const a2 = Math.atan2(s.y2 - L.y, s.x2 - L.x);
      angles.push(a1 - eps, a1, a1 + eps, a2 - eps, a2, a2 + eps);
    }

    const sorted = angles.map(norm).sort((p, q) => p - q);
    const pts = [];
    let prev = -1;

    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      if (a - prev < 1e-9) continue;
      prev = a;

      const rdx = Math.cos(a), rdy = Math.sin(a);
      let closest = R;

      for (let j = 0; j < segs.length; j++) {
        const s = segs[j];
        const sdx = s.x2 - s.x1, sdy = s.y2 - s.y1;
        const denom = rdx * sdy - rdy * sdx;
        if (Math.abs(denom) < 1e-9) continue;

        const qpx = s.x1 - L.x, qpy = s.y1 - L.y;
        const t = (qpx * sdy - qpy * sdx) / denom;
        const u = (qpx * rdy - qpy * rdx) / denom;

        if (t > 0.001 && t < closest && u >= -0.0002 && u <= 1.0002) {
          closest = t;
        }
      }

      pts.push(R + rdx * closest, R + rdy * closest);
    }
    return pts;
  },

  computeLocalVisibilityStatic(L) {
    const segs = this._visSegScratch || (this._visSegScratch = []);
    this._queryStaticNearSegs(L.x, L.y, L.light.radius, segs);
    return this._computeVisibilityForSegs(L, segs);
  },

  computeLocalVisibility(L, allSegs) {
    const segs = this._visSegScratch || (this._visSegScratch = []);
    this._queryNearSegs(L.x, L.y, L.light.radius, allSegs, segs);
    return this._computeVisibilityForSegs(L, segs);
  },

  _ensureBaseLightCanvases(reuse, R, size, color, glowK) {
    const maskKey = String(R);
    let baseMaskCv = reuse?.baseMaskCv || null;
    if (!baseMaskCv || reuse.baseMaskKey !== maskKey || baseMaskCv.width !== size || baseMaskCv.height !== size) {
      if (!baseMaskCv) baseMaskCv = document.createElement('canvas');
      baseMaskCv.width = size;
      baseMaskCv.height = size;
      const mc = baseMaskCv.getContext('2d');
      const gMask = mc.createRadialGradient(R, R, 0, R, R, R);
      gMask.addColorStop(0, 'rgba(0,0,0,1.0)');
      gMask.addColorStop(0.25, 'rgba(0,0,0,0.98)');
      gMask.addColorStop(0.55, 'rgba(0,0,0,0.82)');
      gMask.addColorStop(0.78, 'rgba(0,0,0,0.42)');
      gMask.addColorStop(0.92, 'rgba(0,0,0,0.15)');
      gMask.addColorStop(1, 'rgba(0,0,0,0)');
      mc.fillStyle = gMask;
      mc.fillRect(0, 0, size, size);
    }

    const colorKey = `${R}|${color}|${glowK}`;
    let baseColorCv = reuse?.baseColorCv || null;
    if (!baseColorCv || reuse.baseColorKey !== colorKey || baseColorCv.width !== size || baseColorCv.height !== size) {
      if (!baseColorCv) baseColorCv = document.createElement('canvas');
      baseColorCv.width = size;
      baseColorCv.height = size;
      const cc = baseColorCv.getContext('2d');
      const glow = cc.createRadialGradient(R, R, 0, R, R, R * 0.85);
      glow.addColorStop(0, hexToRgba(color, Math.min(1, 0.32 * glowK)));
      glow.addColorStop(0.25, hexToRgba(color, Math.min(1, 0.18 * glowK)));
      glow.addColorStop(0.6, hexToRgba(color, Math.min(1, 0.06 * glowK)));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      cc.fillStyle = glow;
      cc.fillRect(0, 0, size, size);
    }

    return { baseMaskCv, baseColorCv, maskKey, colorKey };
  },

  _applyVisibilityMask(ctx, size, baseCv, pts) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    if (pts && pts.length >= 6) {
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
      ctx.closePath();

      ctx.fillStyle = '#000000';
      ctx.globalAlpha = 1;
      ctx.fill();

      ctx.strokeStyle = '#000000';
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.lineWidth = 9;
      ctx.globalAlpha = 0.20;
      ctx.stroke();

      ctx.lineWidth = 4.5;
      ctx.globalAlpha = 0.38;
      ctx.stroke();

      ctx.globalCompositeOperation = 'source-in';
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(baseCv, 0, 0);
    ctx.restore();
  },

  bakeSingleLight(L, allSegs, reuse) {
    const R = Math.ceil(L.light.radius);
    const size = Math.max(2, R * 2);
    const v = Level.data.visual;
    const glowK = v.lightGlow === undefined ? 1 : v.lightGlow;
    const color = L.light.color || '#ffffff';

    const { baseMaskCv, baseColorCv, maskKey, colorKey } = this._ensureBaseLightCanvases(reuse, R, size, color, glowK);
    const staticLKey = `${L.x},${L.y},${R},${L.light.castShadows ? 1 : 0}`;
    const staticSegsVer = this._staticSegsVer;

    let staticMaskCv = reuse?.staticMaskCv || null;
    let staticColorCv = reuse?.staticColorCv || null;
    const staticValid = !!(
      staticMaskCv && staticColorCv &&
      staticMaskCv.width === size && staticColorCv.width === size &&
      reuse.staticLKey === staticLKey &&
      reuse.staticSegsVer === staticSegsVer &&
      reuse.baseMaskKey === maskKey &&
      reuse.baseColorKey === colorKey
    );

    if (!staticValid) {
      const pts = L.light.castShadows ? this.computeLocalVisibilityStatic(L) : null;
      if (!staticMaskCv) staticMaskCv = document.createElement('canvas');
      if (staticMaskCv.width !== size || staticMaskCv.height !== size) { staticMaskCv.width = size; staticMaskCv.height = size; }
      this._applyVisibilityMask(staticMaskCv.getContext('2d'), size, baseMaskCv, pts);

      if (!staticColorCv) staticColorCv = document.createElement('canvas');
      if (staticColorCv.width !== size || staticColorCv.height !== size) { staticColorCv.width = size; staticColorCv.height = size; }
      this._applyVisibilityMask(staticColorCv.getContext('2d'), size, baseColorCv, pts);
    }

    const maskCv = (reuse && reuse.maskCv) ? reuse.maskCv : document.createElement('canvas');
    if (maskCv.width !== size || maskCv.height !== size) { maskCv.width = size; maskCv.height = size; }
    const mc = maskCv.getContext('2d');

    const colorCv = (reuse && reuse.colorCv) ? reuse.colorCv : document.createElement('canvas');
    if (colorCv.width !== size || colorCv.height !== size) { colorCv.width = size; colorCv.height = size; }
    const cc = colorCv.getContext('2d');

    const dynSegs = L.light.castShadows ? this._getDynamicSegsInBounds(L.x, L.y, R, this._dynVisScratch || (this._dynVisScratch = [])) : null;

    if (dynSegs && dynSegs.length > 0) {
      const combined = this._dynCombScratch || (this._dynCombScratch = []);
      this._queryStaticNearSegs(L.x, L.y, R, combined);
      for (let i = 0; i < dynSegs.length; i++) combined.push(dynSegs[i]);
      const dynPts = this._computeVisibilityForSegs(L, combined);
      this._applyVisibilityMask(mc, size, baseMaskCv, dynPts);
      this._applyVisibilityMask(cc, size, baseColorCv, dynPts);
    } else {
      mc.save();
      mc.setTransform(1, 0, 0, 1, 0, 0);
      mc.clearRect(0, 0, size, size);
      mc.drawImage(staticMaskCv, 0, 0);
      mc.restore();

      cc.save();
      cc.setTransform(1, 0, 0, 1, 0, 0);
      cc.clearRect(0, 0, size, size);
      cc.drawImage(staticColorCv, 0, 0);
      cc.restore();
    }

    return {
      maskCv,
      colorCv,
      baseMaskCv,
      baseColorCv,
      staticMaskCv,
      staticColorCv,
      baseMaskKey: maskKey,
      baseColorKey: colorKey,
      staticLKey,
      staticSegsVer,
      R,
      worldX: L.x,
      worldY: L.y
    };
  },

  // Локальный пересчёт только задетых ламп (быстрый композитинг динамических теней поверх предрендеренного staticMaskCv)
  rebuildDirtyLights() {
    if (!this._dirtyLights || this._dirtyLights.size === 0) return;
    const now = performance.now();
    if (!this._dirtyLightsImmediate && this._dirtyLights.size > 4 && now - this._lastPartialBakeAt < 6) return;

    this.getStaticSegs();
    const lights = this.lights();
    const startMs = performance.now();
    const budgetMs = 9.5;
    let updated = 0;

    for (let i = 0; i < lights.length; i++) {
      const L = lights[i];
      if (!this._dirtyLights.has(L.id)) continue;
      const reuse = this.bakedLights.get(L.id);
      if (updated > 0 && reuse && (performance.now() - startMs) >= budgetMs) break;
      const baked = this.bakeSingleLight(L, null, reuse);
      this.bakedLights.set(L.id, baked);
      this._dirtyLights.delete(L.id);
      updated++;
    }
    if (this._dirtyLights.size === 0) {
      this._dirtyLightsImmediate = false;
      this._lastPartialBakeAt = performance.now();
    }
    if (updated > 0) this._lightsVer++;
  },

  // Пересчёт света: предрендеривает базовые градиенты, статические тени и переиспользует холсты
  rebuildLighting() {
    this._dirty = false;
    this._dirtyLights.clear();
    this._dirtyLightsImmediate = false;
    if (!this._inFxLevelContext && typeof Level !== 'undefined' && Level.data?.currentLevelId) {
      this._activeFxLevelId = Level.data.currentLevelId;
    }
    const prevBaked = this.bakedLights;
    const nextBaked = new Map();
    this._staticSegs = this.buildAllStaticSegments();
    this._staticSegGrid = null;
    this._staticSegsVer++;
    const lights = this.lights();

    for (let i = 0; i < lights.length; i++) {
      if (typeof EngineTasks !== 'undefined') {
        EngineTasks.update('fx-bake', `Baking scene lighting (${i + 1}/${lights.length})...`, ((i + 1) / lights.length) * 100);
      }
      const L = lights[i];
      const reuse = prevBaked.get(L.id);
      if (reuse) prevBaked.delete(L.id);
      const baked = this.bakeSingleLight(L, null, reuse);
      nextBaked.set(L.id, baked);
    }
    for (const stale of prevBaked.values()) {
      if (stale.maskCv) { stale.maskCv.width = 0; stale.maskCv.height = 0; }
      if (stale.colorCv) { stale.colorCv.width = 0; stale.colorCv.height = 0; }
      if (stale.baseMaskCv) { stale.baseMaskCv.width = 0; stale.baseMaskCv.height = 0; }
      if (stale.baseColorCv) { stale.baseColorCv.width = 0; stale.baseColorCv.height = 0; }
      if (stale.staticMaskCv) { stale.staticMaskCv.width = 0; stale.staticMaskCv.height = 0; }
      if (stale.staticColorCv) { stale.staticColorCv.width = 0; stale.staticColorCv.height = 0; }
    }
    prevBaked.clear();
    this.bakedLights = nextBaked;
    this._lightsVer++;
    this._lightPosVer++;
    if (lights.length > 0 && typeof EngineTasks !== 'undefined') {
      EngineTasks.finish('fx-bake', `Scene lighting bake complete (${lights.length})`, 450);
    }
  },

  bloom(c, cv, amount) {
    if (amount <= 0.02) return;
    const w = Math.max(16, cv.width >> 3);
    const h = Math.max(16, cv.height >> 3);

    if (!this.bloomCanvas) {
      this.bloomCanvas = document.createElement('canvas');
      this.bloomCtx = this.bloomCanvas.getContext('2d', { alpha: false });
    }
    const b = this.bloomCanvas;
    if (b.width !== w || b.height !== h) { b.width = w; b.height = h; }

    const bc = this.bloomCtx;
    bc.setTransform(1, 0, 0, 1, 0, 0);
    bc.globalCompositeOperation = 'copy';
    bc.imageSmoothingEnabled = true;
    bc.filter = 'brightness(0.92) contrast(1.65) blur(1.5px)';
    bc.drawImage(cv, 0, 0, w, h);
    bc.filter = 'none';

    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = true;
    c.globalCompositeOperation = 'screen';
    c.globalAlpha = Math.min(1, amount * 1.15);
    c.drawImage(b, 0, 0, cv.width, cv.height);
    c.restore();
  },

  vignette(c, cv, amount) {
    if (amount <= 0.02) return;
    const w = cv.width, h = cv.height;
    const clampedAlpha = Math.min(0.95, amount);
    const key = `${w}|${h}|${clampedAlpha.toFixed(3)}`;
    if (!this.vignetteCanvas) {
      this.vignetteCanvas = document.createElement('canvas');
    }
    const vc = this.vignetteCanvas;
    if (this.vignetteKey !== key || vc.width !== w || vc.height !== h) {
      vc.width = w;
      vc.height = h;
      const vx = vc.getContext('2d');
      const r = Math.hypot(w, h) / 2;
      const g = vx.createRadialGradient(w / 2, h / 2, r * 0.35, w / 2, h / 2, r);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${clampedAlpha})`);
      vx.clearRect(0, 0, w, h);
      vx.fillStyle = g;
      vx.fillRect(0, 0, w, h);
      this.vignetteKey = key;
    }
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.drawImage(vc, 0, 0);
    c.restore();
  },

  grain(c, cv, amount) {
    if (amount <= 0.01) return;
    if (!this.noisePattern) {
      const n = document.createElement('canvas');
      n.width = n.height = 128;
      const x = n.getContext('2d');
      const id = x.createImageData(128, 128);
      for (let i = 0; i < id.data.length; i += 4) {
        const val = Math.random() * 255;
        id.data[i] = id.data[i + 1] = id.data[i + 2] = val;
        id.data[i + 3] = 255;
      }
      x.putImageData(id, 0, 0);
      this.noisePattern = c.createPattern(n, 'repeat');
    }
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'overlay';
    c.globalAlpha = Math.min(0.35, amount);
    c.translate((Math.random() * 128) | 0, (Math.random() * 128) | 0);
    c.fillStyle = this.noisePattern;
    c.fillRect(-128, -128, cv.width + 128, cv.height + 128);
    c.restore();
  }
};

// В кадровом рендере только быстрое наложение уже запечённых картинок (с отсечением ламп вне экрана)
Viewport.drawLighting = function (c, zoom, cx, cy) {
  const cv = this.cv, v = Level.data.visual;
  const fl = v.flicker || 0;
  const t = fl > 0 ? performance.now() / 1000 : 0;

  FX.ensureBaked();

  const darkness = Math.max(0, Math.min(0.98, 0.98 - v.ambient * 0.98));

  // Собираем только видимые лампы в пул (0 аллокаций объектов на кадр)
  const lights = this.scene().lights;
  const vis = this._visLights || (this._visLights = []);
  let visLen = 0;
  const halfCW = cv.width * 0.5, halfCH = cv.height * 0.5;
  for (let i = 0; i < lights.length; i++) {
    const L = lights[i], lCfg = L.light;
    if (L.visible === false || !lCfg || lCfg.enabled === false || lCfg.intensity <= 0.004 || lCfg.radius <= 0) continue;
    let b = FX.bakedLights.get(L.id);
    if (!b) {
      b = FX.bakeSingleLight(L, FX.getSegs(), null);
      FX.bakedLights.set(L.id, b);
    }
    const sx = (b.worldX - cx) * zoom + halfCW;
    const sy = (b.worldY - cy) * zoom + halfCH;
    const sr = b.R * zoom;
    if (sx + sr < 0 || sx - sr > cv.width || sy + sr < 0 || sy - sr > cv.height) continue;
    const wob = fl > 0 ? (1 - fl * (0.08 + 0.08 * Math.sin(t * 9 + i * 4.7) * Math.sin(t * 5.3 + i * 1.9))) : 1;
    let slot = vis[visLen];
    if (!slot) slot = vis[visLen] = { b: null, sx: 0, sy: 0, sr: 0, a: 0 };
    slot.b = b; slot.sx = sx; slot.sy = sy; slot.sr = sr;
    slot.a = Math.min(1, lCfg.intensity) * wob;
    visLen++;
  }

  const beams = (this.allFlashlightBeams && this.allFlashlightBeams()) || (this.flashlightBeam && this.flashlightBeam() ? [this.flashlightBeam()] : []);
  if (darkness > 0.004 || beams.length > 0) {
    if (!this.fogCanvas) this.fogCanvas = document.createElement('canvas');
    const f = this.fogCanvas;
    if (f.width !== cv.width || f.height !== cv.height) { f.width = cv.width; f.height = cv.height; this._fogCtx = null; }
    const fc = this._fogCtx || (this._fogCtx = f.getContext('2d'));
    fc.setTransform(1, 0, 0, 1, 0, 0);
    fc.globalAlpha = 1;
    // 'copy' перезаписывает весь буфер за 1 проход без отдельного clearRect на GPU
    fc.globalCompositeOperation = 'copy';
    fc.fillStyle = hexToRgba(v.shadowColor || '#0a0d1c', darkness);
    fc.fillRect(0, 0, f.width, f.height);

    // 2. Вырезание запечённых масок
    if (visLen > 0) {
      fc.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < visLen; i++) {
        const l = vis[i];
        fc.globalAlpha = l.a;
        fc.drawImage(l.b.maskCv, l.sx - l.sr, l.sy - l.sr, l.sr * 2, l.sr * 2);
      }
      fc.globalAlpha = 1;
    }

    // 2b. Лучи фонариков (обоих игроков в Co-op) пробивают темноту
    if (beams.length > 0) {
      fc.globalCompositeOperation = 'source-over';
      fc.save();
      fc.setTransform(zoom, 0, 0, zoom, halfCW - cx * zoom, halfCH - cy * zoom);
      for (let bi = 0; bi < beams.length; bi++) {
        const bm = beams[bi];
        ItemRender.drawBeam(fc, bm.def, bm.o, bm.a, bm.poly, true);
      }
      fc.restore();
    }

    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(f, 0, 0);
  }

  // 3. Цветное свечение ламп (Screen pass)
  if (visLen > 0) {
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'screen';
    for (let i = 0; i < visLen; i++) {
      const l = vis[i];
      c.globalAlpha = l.a;
      c.drawImage(l.b.colorCv, l.sx - l.sr, l.sy - l.sr, l.sr * 2, l.sr * 2);
    }
    c.restore();
  }

  // Слой 999: поверх ламп, но под bloom/vignette/grain и с ambient-затемнением
  this.drawLayer999Lit(c, zoom, cx, cy, v.shadowColor || '#0a0d1c', darkness);

  FX.bloom(c, cv, v.bloom || 0);
  FX.vignette(c, cv, v.vignette || 0);
  FX.grain(c, cv, v.grain || 0);
};