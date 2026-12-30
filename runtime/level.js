// level.js
// Мультиуровневая модель данных, управление уровнями, объектами, спрайтами и сериализация
const LEVEL_VERSION = 4;
const LEVEL_STORAGE_KEY = 'coal2d_studio_level';

const VISUAL_DEFAULTS = {
  brightness: 100, contrast: 108, saturation: 120, tint: '#000000', tintAlpha: 0,
  ambient: 0.08, background: '#030305', shadowColor: '#0a0d1c', shadows: 0.55,
  shadowDist: 5, shadowBlur: 7, bloom: 0.45, vignette: 0.5, grain: 0.05, lightGlow: 1, flicker: 0.5
};

const PLAYER_DEFAULTS = {
  walkSpeed: 185,
  gravity: 980,
  jumpForce: 370,
  walkSoundId: null,
  walkSoundVolume: 0.8,
  walkSoundPitch: 1.0,
  jumpSoundId: null,
  jumpSoundVolume: 0.85,
  jumpSoundPitch: 1.0,
  landSoundId: null,
  landSoundVolume: 0.8,
  landSoundPitch: 1.0,
  controlMode: 'user',
  walkAlgorithm: 'user'
};
const TRAINCRASH_DEFAULTS = { impactSoundId: null, ambientSoundId: null, derailSoundId: null };
const MINIGAME_DEFAULTS = { tickSoundId: null, tickVolume: 0.7, tickPitch: 1.0, trainCrash: { ...TRAINCRASH_DEFAULTS }, retro: null };
const CAMERA_TRIGGER_DEFAULTS = { zoom: 2.8, duration: 0.9, cinematicBars: true };
const SPATIAL_AUDIO_DEFAULTS = {
  soundId: null,
  radius: 260,
  innerRadius: 36,
  volume: 1.0,
  playbackRate: 1.0,
  loop: true,
  autoPlay: true,
  panning: true,
  rolloff: 'smooth'
};
const SOFA_PALETTE = ['#8b8e96', '#2552e0', '#c42020', '#289e3a', '#7a22a3', '#d48b19'];

const Level = {
  data: null,
  _idCounter: 1,
  newId(p) { return `${p}_${Date.now().toString(36)}_${this._idCounter++}`; },

  createEmptyLevel(name = 'Main Level', header = 'OFFICE', subtext = 'BLACKSTONE INDUSTRIES', viewMode = 'topdown') {
    return {
      id: this.newId('lvl'),
      name,
      header,
      subtext,
      viewMode: viewMode === 'side' ? 'side' : 'topdown',
      instantTransition: false,
      editorCam: null,
      waterColor: '#0284c7',
      itemPersistence: 'clear',
      visual: { ...VISUAL_DEFAULTS },
      objects: [],
      folders: []
    };
  },

  createEmpty() {
    const mainLvl = this.createEmptyLevel('Main Level', 'OFFICE', 'BLACKSTONE INDUSTRIES');
    this.data = {
      version: LEVEL_VERSION,
      name: 'Episode1',
      currentLevelId: mainLvl.id,
      startLevelId: mainLvl.id,
      levels: { [mainLvl.id]: mainLvl },
      sprites: {},
      audio: [],
      images: {}, items: {},
      sharedFolders: [],
      camera: { zoom: 1.6, allowZoom: true, minZoom: 0.8, maxZoom: 3 },
      player: { ...PLAYER_DEFAULTS },
      minigame: {
        ...MINIGAME_DEFAULTS,
        trainCrash: { ...TRAINCRASH_DEFAULTS },
        retro: (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.createDefaultRetroData)
          ? RetroMinigameUI.createDefaultRetroData()
          : null
      },
      ui: { theme: { ...UI_THEME_DEFAULTS } },
      windows: {},
      achievements: [],
      achievementsSettings: { toastSoundId: null, toastSoundVolume: 0.9 },
      soundtracksSettings: { folderPath: '', tracks: [] }
    };
    this._bindLevelAccessors();
    return this.data;
  },

  _bindLevelAccessors() {
    const d = this.data;
    if (!d) return;
    Object.defineProperty(d, 'objects', {
      get() { return d.levels[d.currentLevelId]?.objects || []; },
      set(v) { if (d.levels[d.currentLevelId]) d.levels[d.currentLevelId].objects = v; },
      configurable: true
    });
    Object.defineProperty(d, 'folders', {
      get() { return d.levels[d.currentLevelId]?.folders || []; },
      set(v) { if (d.levels[d.currentLevelId]) d.levels[d.currentLevelId].folders = v; },
      configurable: true
    });
    Object.defineProperty(d, 'visual', {
      get() { return d.levels[d.currentLevelId]?.visual || VISUAL_DEFAULTS; },
      set(v) { if (d.levels[d.currentLevelId]) d.levels[d.currentLevelId].visual = v; },
      configurable: true
    });
  },

  getCurrentLevel() {
    return this.data?.levels?.[this.data.currentLevelId] || (this.data?.levels ? Object.values(this.data.levels)[0] : null);
  },

  isSideView() {
    return this.getCurrentLevel()?.viewMode === 'side';
  },

  addLevel(name = 'New Level', header = 'MINE', subtext = 'Coal Extraction Sector', viewMode = 'topdown') {
    const lvl = this.createEmptyLevel(name, header, subtext, viewMode);
    this.data.levels[lvl.id] = lvl;
    return lvl;
  },

  addAchievement(opts = {}) {
    if (!this.data) return null;
    if (!Array.isArray(this.data.achievements)) this.data.achievements = [];
    const n = this.data.achievements.length + 1;
    const rawId = typeof opts.id === 'string' && opts.id.trim() ? opts.id.trim() : `ach_${n}_${Math.random().toString(36).slice(2, 6)}`;
    const ach = {
      id: rawId,
      name: typeof opts.name === 'string' && opts.name.trim() ? opts.name.trim() : `Achievement ${n}`,
      description: typeof opts.description === 'string' ? opts.description : '',
      iconDataUrl: typeof opts.iconDataUrl === 'string' ? opts.iconDataUrl : ''
    };
    this.data.achievements.push(ach);
    return ach;
  },

  deleteAchievement(id) {
    if (!this.data || !Array.isArray(this.data.achievements)) return;
    this.data.achievements = this.data.achievements.filter(a => a && a.id !== id);
  },

  switchLevel(levelIdOrName, opts = {}) {
    const target = this.data.levels[levelIdOrName] || Object.values(this.data.levels).find(l => l.name.toLowerCase() === String(levelIdOrName).toLowerCase());
    if (target) {
      const inEdit = typeof Viewport !== 'undefined' && Viewport.mode !== 'play';
      if (inEdit && opts?.savePrev !== false && this.data.currentLevelId && this.data.currentLevelId !== target.id) {
        Viewport.saveCurrentLevelCam?.();
      }
      this.data.currentLevelId = target.id;
      this._objMapSrc = null;
      this._objMap = null;
      this._objMapLen = -1;
      if (inEdit && opts?.restoreCam !== false) {
        Viewport.restoreLevelCam?.(target);
      }
      return target;
    }
    return null;
  },

  deleteLevel(levelId) {
    if (Object.keys(this.data.levels).length <= 1) return false;
    delete this.data.levels[levelId];
    const remainingId = Object.keys(this.data.levels)[0];
    if (this.data.currentLevelId === levelId) {
      this.data.currentLevelId = remainingId;
    }
    if (this.data.startLevelId === levelId) {
      this.data.startLevelId = remainingId;
    }
    return true;
  },

  createSprite(name = 'Sprite', w = 16, h = 16, parent = null) {
    const s = { id: this.newId('spr'), name, w, h, vectors: [], parent };
    this.data.sprites[s.id] = s;
    return s;
  },

  duplicateSprite(id, baseName = null) {
    const s = this.data.sprites[id];
    if (!s) return null;
    const rawName = (baseName || s.name || 'Sprite').replace(/\s+(?:Copy|\d+)$/i, '').trim() || 'Sprite';
    const existingNames = new Set(Object.values(this.data.sprites || {}).map(sp => (sp.name || '').toLowerCase()));
    let n = 2;
    let candidate = `${s.name} Copy`;
    if (/\sCopy(?:\s+\d+)?$/i.test(s.name || '') || existingNames.has(candidate.toLowerCase())) {
      while (existingNames.has(`${rawName} ${n}`.toLowerCase())) n++;
      candidate = `${rawName} ${n}`;
    }
    const copy = {
      ...JSON.parse(JSON.stringify(s)),
      id: this.newId('spr'),
      name: candidate,
      _ver: 1
    };
    this.data.sprites[copy.id] = copy;
    return copy;
  },

  getSpriteUsageCount(spriteId) {
    if (!spriteId || !this.data?.levels) return 0;
    let count = 0;
    const levels = Object.values(this.data.levels);
    for (let i = 0; i < levels.length; i++) {
      const objs = levels[i]?.objects;
      if (!Array.isArray(objs)) continue;
      for (let j = 0; j < objs.length; j++) {
        if (objs[j]?.type === 'sprite' && objs[j].spriteId === spriteId) count++;
      }
    }
    return count;
  },

  deleteSprite(id) {
    delete this.data.sprites[id];
    Object.values(this.data.levels).forEach(lvl => {
      this.removeCascade(lvl, lvl.objects.filter(o => o.spriteId === id).map(o => o.id));
    });
  },

  // Удаляет объекты вместе со всеми потомками (промпты, скрипты внутри), чтобы не оставалось «сирот»
  removeCascade(lvl, ids) {
    const kill = new Set(ids);
    let grew = true;
    while (grew) {
      grew = false;
      for (const o of lvl.objects) if (!kill.has(o.id) && o.parent && kill.has(o.parent)) { kill.add(o.id); grew = true; }
    }
    if (kill.size) {
      lvl.objects = lvl.objects.filter(o => !kill.has(o.id));
      if (this._objMapSrc) { this._objMapSrc = null; this._objMap = null; this._objMapLen = -1; }
    }
    return kill;
  },

  // Спасает объекты и папки, чей родитель удалён/вне Workspace/образует цикл: возвращает их в корень Workspace.
  healOrphans(lvl) {
    if (!lvl) return { rescued: 0, removed: 0 };
    lvl.objects ||= [];
    lvl.folders ||= [];
    let rescued = 0;

    const objById = new Map();
    for (let i = 0; i < lvl.objects.length; i++) {
      const o = lvl.objects[i];
      if (!o) continue;
      if (!o.id || objById.has(o.id)) o.id = this.newId('obj');
      if (!o.parent) o.parent = null;
      objById.set(o.id, o);
    }

    const wsFldById = new Map();
    for (let i = 0; i < lvl.folders.length; i++) {
      const f = lvl.folders[i];
      if (!f || f.space !== 'workspace') continue;
      if (!f.id || wsFldById.has(f.id)) f.id = this.newId('fld');
      if (!f.parent) f.parent = null;
      wsFldById.set(f.id, f);
    }

    const fixChain = (item) => {
      const seen = new Set([item.id]);
      let cur = item;
      while (cur && cur.parent) {
        if (cur.parent === cur.id || seen.has(cur.parent)) {
          cur.parent = null;
          rescued++;
          return;
        }
        const next = objById.get(cur.parent) || wsFldById.get(cur.parent);
        if (!next) {
          cur.parent = null;
          rescued++;
          return;
        }
        seen.add(cur.parent);
        cur = next;
      }
    };

    wsFldById.forEach(fixChain);
    for (let i = 0; i < lvl.objects.length; i++) {
      if (lvl.objects[i]) fixChain(lvl.objects[i]);
    }

    const shared = this.data?.sharedFolders || [];
    const shById = new Map();
    for (let i = 0; i < shared.length; i++) {
      const f = shared[i];
      if (!f) continue;
      if (!f.parent) f.parent = null;
      shById.set(f.id, f);
    }
    shared.forEach((f) => {
      if (!f || !f.parent) return;
      const seen = new Set([f.id]);
      let cur = f;
      while (cur && cur.parent) {
        const next = shById.get(cur.parent);
        if (!next || next.space !== f.space || seen.has(cur.parent)) {
          cur.parent = null;
          rescued++;
          break;
        }
        seen.add(cur.parent);
        cur = next;
      }
    });

    if (rescued > 0 && this._objMapSrc === lvl.objects) {
      this._objMapSrc = null;
    }
    return { rescued, removed: 0 };
  },

  _base(type, name, x, y, w, h, layer, parent = null) {
    return {
      id: this.newId('obj'),
      type,
      name,
      parent,
      x, y, w, h,
      rotation: 0,
      flipX: false,
      flipY: false,
      opacity: 1.0,
      visible: true,
      solid: type === 'build',
      collisionMode: type === 'build' ? 'simple' : 'none',
      blockLight: false,
      castShadow: true,
      ignoreLighting: false,
      thought: false,
      thoughtText: '',
      spriteId: null,
      physics: false,
      layer,
      locked: false,
      light: null,
      prompt: null
    };
  },

  getCollisionMode(o) {
    if (!o) return 'none';
    if (o._autoNoCollide) return 'none';
    if (o.type === 'build' && !o.buildCollisionInitialized) {
      const raw0 = typeof o.collisionMode === 'string' ? o.collisionMode.toLowerCase() : '';
      if (!raw0 || (raw0 === 'none' && !o.solid)) return 'simple';
    }
    const raw = typeof o.collisionMode === 'string' ? o.collisionMode : '';
    const low = raw.toLowerCase();
    if (low === 'none' || low === 'simple' || low === 'complex') return low;
    if (low === 'waterignore') return 'waterIgnore';
    if (low === 'oneway' || low === 'one-way') return 'oneWay';
    if (o.type === 'build' && !raw) return 'simple';
    return o.solid ? 'simple' : 'none';
  },

  setCollisionMode(o, mode) {
    if (!o) return 'none';
    const low = typeof mode === 'string' ? mode.toLowerCase() : '';
    const next = low === 'waterignore'
      ? 'waterIgnore'
      : ((low === 'oneway' || low === 'one-way')
        ? 'oneWay'
        : ((low === 'simple' || low === 'complex') ? low : 'none'));
    o.collisionMode = next;
    o.solid = (next === 'simple' || next === 'complex');
    if (o.type === 'build') o.buildCollisionInitialized = true;
    return next;
  },

  addSpriteObject(spriteId, x = 0, y = 0, parent = null) {
    const s = this.data.sprites[spriteId];
    if (!s) return null;
    const o = Object.assign(this._base('sprite', s.name, x, y, s.w, s.h, 0, parent), { spriteId });
    this.data.objects.push(o);
    return o;
  },

  // Изображение из Images в мире: рисуется со сглаживанием (без пикселизации)
  addImageObject(imageId, x = 0, y = 0, parent = null) {
    const im = this.data.images[imageId];
    if (!im) return null;
    const k = Math.min(1, 128 / Math.max(im.w || 1, im.h || 1));
    const o = Object.assign(this._base('image', im.name, x, y, Math.max(1, Math.round((im.w || 64) * k)), Math.max(1, Math.round((im.h || 64) * k)), 0, parent), { imageId });
    this.data.objects.push(o);
    return o;
  },

  // Ищет объект на любом уровне (нужно скриптам, открытым с другого уровня)
  findObjectAnywhere(id) {
    for (const lvl of Object.values(this.data.levels)) {
      const obj = lvl.objects.find(o => o.id === id);
      if (obj) return { obj, level: lvl };
    }
    return null;
  },

  addPlayerSpawn(x = 0, y = 0, parent = null) {
    let sp = this.data.objects.find(o => o.type === 'playerSpawn');
    if (sp) { sp.x = x; sp.y = y; return sp; }
    sp = this._base('playerSpawn', 'PlayerSpawn', x, y, 24, 24, 999, parent);
    this.data.objects.push(sp);
    return sp;
  },

  addPointLight(x = 0, y = 0, parent = null) {
    const o = Object.assign(this._base('pointLight', 'PointLight', x, y, 20, 20, 998, parent), {
      light: { radius: 180, intensity: 1.0, color: '#ffe9b0', castShadows: false }
    });
    this.data.objects.push(o);
    return o;
  },

  addScript(name = 'Script', parent = null) {
    const o = Object.assign(this._base('script', name, 0, 0, 0, 0, 0, parent), {
      source: `local parent = script.parent\n\n-- Write logic here\n`
    });
    this.data.objects.push(o);
    return o;
  },

  // Деревянная табличка: стрелка (none/left/right) + независимая галочка scribble
  addSign(x = 0, y = 0, parent = null) {
    const o = Object.assign(this._base('sign', 'Sign', x, y, 96, 40, 5, parent), {
      solid: true,
      collisionMode: 'simple',
      text: 'TO THE MINE',
      arrow: 'right',
      scribble: false
    });
    this.data.objects.push(o);
    return o;
  },

  // Эффект-взрыв: запускается только из скрипта (VFX:playEffect), превью — в редакторе
  addExplosion(x = 0, y = 0, parent = null) {
    const n = this.data.objects.filter(o => o.type === 'explosion').length + 1;
    const o = Object.assign(this._base('explosion', n === 1 ? 'Explosion' : `Explosion${n}`, x, y, 28, 28, 997, parent), {
      castShadow: false, ignoreLighting: true, fx: { ...EXPLOSION_DEFAULTS }
    });
    this.data.objects.push(o);
    return o;
  },

  // Эффект-огонь: непрерывное настраиваемое пиксельное пламя (Properties + VFX API)
  addFire(x = 0, y = 0, parent = null) {
    const n = this.data.objects.filter(o => o.type === 'fire').length + 1;
    const defs = (typeof FIRE_DEFAULTS !== 'undefined') ? FIRE_DEFAULTS : {
      enabled: true, opacity: 0.9, width: 24, height: 44, pixel: 2,
      intensity: 1.0, speed: 1.0, wind: 0, glow: 0.45,
      smoke: true, smokeOpacity: 0.4, embers: true,
      colorCore: '#fff7c2', colorMid: '#fb923c', colorEdge: '#dc2626'
    };
    const o = Object.assign(this._base('fire', n === 1 ? 'Fire' : `Fire${n}`, x, y, 28, 44, 997, parent), {
      solid: false, collisionMode: 'none', castShadow: false, ignoreLighting: true,
      fx: { ...defs }
    });
    this.data.objects.push(o);
    return o;
  },

  // Эффект-ноты: плавающие музыкальные ноты в воздухе (звук/мелодия в мире)
  addNotes(x = 0, y = 0, parent = null) {
    const n = this.data.objects.filter(o => o.type === 'notes').length + 1;
    const defs = (typeof NOTES_DEFAULTS !== 'undefined') ? NOTES_DEFAULTS : {
      enabled: true, opacity: 0.92, width: 28, height: 44, size: 1.0,
      rate: 2.8, speed: 1.0, sway: 10, wind: 0, tilt: 14,
      outline: true, doubleNotes: true,
      colorPrimary: '#f8fafc', colorSecondary: '#a78bfa', colorAccent: '#38bdf8'
    };
    const o = Object.assign(this._base('notes', n === 1 ? 'Notes' : `Notes${n}`, x, y, 28, 44, 997, parent), {
      solid: false, collisionMode: 'none', castShadow: false, ignoreLighting: true,
      fx: { ...defs }
    });
    this.data.objects.push(o);
    return o;
  },

  // Триггер камеры: фокус и зум камеры на точку + киношные рамки и блокировка ввода
  addCameraTrigger(x = 0, y = 0, parent = null) {
    const n = this.data.objects.filter(o => o.type === 'cameraTrigger').length + 1;
    const o = Object.assign(this._base('cameraTrigger', n === 1 ? 'CameraTrigger' : `CameraTrigger${n}`, x, y, 28, 28, 997, parent), {
      solid: false, castShadow: false, ignoreLighting: true, camera: { ...CAMERA_TRIGGER_DEFAULTS }
    });
    this.data.objects.push(o);
    return o;
  },

  addLadder(x = 0, y = 0, parent = null) {
    const n = this.data.objects.filter(o => o.type === 'ladder').length + 1;
    const o = Object.assign(this._base('ladder', n === 1 ? 'Ladder' : `Ladder${n}`, x, y, 28, 96, 995, parent), {
      solid: false,
      collisionMode: 'none',
      castShadow: false,
      ignoreLighting: true,
      climbSpeed: 135,
      actionText: 'Climb',
      exitText: 'Exit'
    });
    this.data.objects.push(o);
    return o;
  },

  addSofa(x = 0, y = 0, parent = null) {
    const n = this.data.objects.filter(o => o.type === 'sofa').length + 1;
    const o = Object.assign(this._base('sofa', n === 1 ? 'Sofa' : `Sofa${n}`, x, y, 34, 76, 1, parent), {
      solid: true,
      collisionMode: 'simple',
      castShadow: true,
      ignoreLighting: false,
      color: '#2552e0',
      progressionBased: false,
      prompt: {
        enabled: true,
        actionText: 'Sit',
        standText: 'Stand up',
        objectText: '',
        keyCode: 'E',
        holdDuration: 0.15,
        maxDistance: 52,
        offsetX: 0,
        offsetY: 0
      }
    });
    this.data.objects.push(o);
    return o;
  },

  addFragilePlank(x = 0, y = 0, parent = null) {
    const n = this.data.objects.filter(o => o.type === 'fragilePlank').length + 1;
    const o = Object.assign(this._base('fragilePlank', n === 1 ? 'FragilePlank' : `FragilePlank${n}`, x, y, 64, 14, 1, parent), {
      solid: true,
      collisionMode: 'simple',
      castShadow: true,
      ignoreLighting: false,
      breakDelay: 1.0,
      color: '#a16207'
    });
    this.data.objects.push(o);
    return o;
  },

  addDevText(x = 0, y = 0, parent = null) {
    const n = this.data.objects.filter(o => o.type === 'devText').length + 1;
    const o = Object.assign(this._base('devText', n === 1 ? 'DevText' : `DevText${n}`, x, y, 160, 52, 996, parent), {
      solid: false,
      collisionMode: 'none',
      castShadow: false,
      ignoreLighting: true,
      text: 'Developer note...',
      fontSize: 13,
      textColor: '#e2e8f0'
    });
    this.data.objects.push(o);
    return o;
  },

  addTextBlock(x = 0, y = 0, parent = null) {
    const n = this.data.objects.filter(o => o.type === 'textBlock').length + 1;
    const o = Object.assign(this._base('textBlock', n === 1 ? 'TextBlock' : `TextBlock${n}`, x, y, 180, 36, 995, parent), {
      solid: false,
      collisionMode: 'none',
      castShadow: false,
      ignoreLighting: true,
      text: 'Text',
      fontSize: 16,
      textColor: '#ffffff',
      align: 'center',
      bold: false,
      opacity: 1
    });
    this.data.objects.push(o);
    return o;
  },

  addSpatialAudio(x = 0, y = 0, parent = null) {
    const n = this.data.objects.filter(o => o.type === 'spatialAudio').length + 1;
    const o = Object.assign(this._base('spatialAudio', n === 1 ? 'SpatialAudio' : `SpatialAudio${n}`, x, y, 28, 28, 997, parent), {
      solid: false,
      collisionMode: 'none',
      castShadow: false,
      ignoreLighting: true,
      spatialAudio: { ...SPATIAL_AUDIO_DEFAULTS }
    });
    this.data.objects.push(o);
    return o;
  },

  _nextTweakGroupName(objectsList = null) {
    const used = new Set((objectsList || this.data?.objects || []).map(o => String(o.name || '').toLowerCase()));
    let idx = 1;
    while (true) {
      const name = idx === 1 ? 'TweakGroup' : `TweakGroup${idx}`;
      if (!used.has(name.toLowerCase())) return name;
      idx++;
    }
  },

  addTweakGroup(x = 0, y = 0, parent = null) {
    const o = Object.assign(this._base('tweakGroup', this._nextTweakGroupName(), 0, 0, 0, 0, 0, parent || null), {
      solid: false,
      collisionMode: 'none',
      castShadow: false,
      ignoreLighting: true,
      tweakState: false,
      tweakSnapshots: { false: {}, true: {} }
    });
    this.data.objects.push(o);
    return o;
  },

  normalizeTweakState(val) {
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val !== 0;
    if (typeof val === 'string') {
      const s = val.trim().toLowerCase();
      if (s === 'false' || s === '0' || s === 'off' || s === 'no' || s === 'a' || s === 'inactive' || s === '') return false;
      if (s === 'true' || s === '1' || s === 'on' || s === 'yes' || s === 'b' || s === 'active') return true;
    }
    return !!val;
  },

  getTweakGroupDescendants(groupId, objectsList = null, foldersList = null) {
    const objs = objectsList || this.data?.objects || [];
    const flds = foldersList || this.data?.folders || [];
    const allowedContainers = new Set([groupId]);
    const queue = [groupId];
    while (queue.length) {
      const pid = queue.shift();
      for (let i = 0; i < flds.length; i++) {
        const f = flds[i];
        if (f && f.space === 'workspace' && f.parent === pid && !allowedContainers.has(f.id)) {
          allowedContainers.add(f.id);
          queue.push(f.id);
        }
      }
      for (let i = 0; i < objs.length; i++) {
        const o = objs[i];
        if (o && o.parent === pid && !allowedContainers.has(o.id) && o.type !== 'script') {
          allowedContainers.add(o.id);
          queue.push(o.id);
        }
      }
    }
    const out = [];
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      if (!o || o.id === groupId || o.type === 'script' || o.type === 'tweakGroup') continue;
      if (o.parent && allowedContainers.has(o.parent)) out.push(o);
    }
    return out;
  },

  _captureObjectTweakSnapshot(o) {
    if (!o) return null;
    const snap = {
      x: Number(o.x) || 0,
      y: Number(o.y) || 0,
      w: Number(o.w) || 0,
      h: Number(o.h) || 0,
      rotation: Number(o.rotation) || 0,
      flipX: !!o.flipX,
      flipY: !!o.flipY,
      visible: o.visible !== false,
      opacity: o.opacity !== undefined ? Number(o.opacity) : 1,
      solid: !!o.solid,
      collisionMode: this.getCollisionMode(o),
      blockLight: !!o.blockLight,
      castShadow: o.castShadow !== false,
      ignoreLighting: !!o.ignoreLighting,
      layer: Number(o.layer) || 0,
      spriteId: o.spriteId ?? null,
      imageId: o.imageId ?? null
    };
    if (o.light && typeof o.light === 'object') {
      snap.light = {
        enabled: o.light.enabled !== false,
        radius: Number(o.light.radius) || 180,
        intensity: o.light.intensity !== undefined ? Number(o.light.intensity) : 1,
        color: o.light.color || '#ffe9b0',
        castShadows: !!o.light.castShadows
      };
    }
    if (o.prompt && typeof o.prompt === 'object') {
      snap.prompt = {
        enabled: o.prompt.enabled !== false,
        actionText: o.prompt.actionText ?? 'Interact',
        objectText: o.prompt.objectText ?? '',
        keyCode: o.prompt.keyCode ?? 'E',
        holdDuration: Number(o.prompt.holdDuration) || 0,
        maxDistance: Number(o.prompt.maxDistance) || 75,
        offsetX: o.prompt.offsetX,
        offsetY: o.prompt.offsetY,
        allowSofas: !!o.prompt.allowSofas
      };
    }
    if (o.type === 'sign') {
      snap.text = o.text ?? 'SIGN';
      snap.arrow = o.arrow ?? 'right';
      snap.scribble = !!o.scribble;
    }
    if (o.type === 'sofa') {
      snap.color = o.color || '#2552e0';
      snap.progressionBased = !!o.progressionBased;
    }
    if (o.type === 'fragilePlank') {
      snap.color = o.color || '#a16207';
      snap.breakDelay = Math.max(0.05, Number(o.breakDelay ?? 1.0));
    }
    if (o.type === 'sprite') {
      snap.physics = !!o.physics;
    }
    if (o.type === 'devText') {
      snap.text = o.text ?? '';
      snap.fontSize = Number(o.fontSize) || 13;
      snap.textColor = o.textColor || '#e2e8f0';
    }
    if (o.type === 'textBlock') {
      snap.text = o.text ?? '';
      snap.fontSize = Number(o.fontSize) || 16;
      snap.textColor = o.textColor || '#ffffff';
      snap.align = o.align || 'center';
      snap.bold = !!o.bold;
    }
    if (o.type === 'spatialAudio' && o.spatialAudio) {
      snap.spatialAudio = { ...SPATIAL_AUDIO_DEFAULTS, ...o.spatialAudio };
    }
    return snap;
  },

  _applyObjectTweakSnapshot(o, snap) {
    if (!o || !snap) return false;
    let changed = false;
    const oldX = o.x, oldY = o.y;
    const numKeys = ['x', 'y', 'w', 'h', 'rotation', 'opacity', 'layer'];
    for (let i = 0; i < numKeys.length; i++) {
      const k = numKeys[i];
      if (snap[k] !== undefined && o[k] !== snap[k]) {
        o[k] = snap[k];
        changed = true;
      }
    }
    const boolKeys = ['flipX', 'flipY', 'visible', 'blockLight', 'castShadow', 'ignoreLighting'];
    for (let i = 0; i < boolKeys.length; i++) {
      const k = boolKeys[i];
      if (snap[k] !== undefined && o[k] !== snap[k]) {
        o[k] = snap[k];
        changed = true;
      }
    }
    if (snap.spriteId !== undefined && o.spriteId !== snap.spriteId) {
      o.spriteId = snap.spriteId;
      if (typeof FX !== 'undefined' && FX._spriteShadowCache) FX._spriteShadowCache.delete(o);
      changed = true;
    }
    if (snap.imageId !== undefined && o.imageId !== snap.imageId) {
      o.imageId = snap.imageId;
      changed = true;
    }
    if (snap.collisionMode !== undefined) {
      const prevCol = this.getCollisionMode(o);
      if (prevCol !== snap.collisionMode) changed = true;
      this.setCollisionMode(o, snap.collisionMode);
    }
    if (snap.light && o.light) {
      for (const lk of ['enabled', 'radius', 'intensity', 'color', 'castShadows']) {
        if (snap.light[lk] !== undefined && o.light[lk] !== snap.light[lk]) {
          o.light[lk] = snap.light[lk];
          changed = true;
        }
      }
    }
    if (snap.prompt && o.prompt) {
      for (const pk of ['enabled', 'actionText', 'standText', 'objectText', 'keyCode', 'holdDuration', 'maxDistance', 'offsetX', 'offsetY', 'allowSofas']) {
        if (snap.prompt[pk] !== undefined && o.prompt[pk] !== snap.prompt[pk]) {
          o.prompt[pk] = snap.prompt[pk];
          changed = true;
        }
      }
    }
    if (o.type === 'sign') {
      if (snap.text !== undefined && o.text !== snap.text) { o.text = snap.text; changed = true; }
      if (snap.arrow !== undefined && o.arrow !== snap.arrow) { o.arrow = snap.arrow; changed = true; }
      if (snap.scribble !== undefined && o.scribble !== snap.scribble) { o.scribble = snap.scribble; changed = true; }
    }
    if (o.type === 'sofa') {
      if (snap.color !== undefined && o.color !== snap.color) { o.color = snap.color; changed = true; }
      if (snap.progressionBased !== undefined && !!o.progressionBased !== !!snap.progressionBased) {
        o.progressionBased = !!snap.progressionBased; changed = true;
      }
    }
    if (o.type === 'fragilePlank') {
      if (snap.color !== undefined && o.color !== snap.color) { o.color = snap.color; changed = true; }
      if (snap.breakDelay !== undefined && o.breakDelay !== snap.breakDelay) { o.breakDelay = snap.breakDelay; changed = true; }
    }
    if (o.type === 'sprite') {
      if (snap.physics !== undefined && !!o.physics !== !!snap.physics) {
        o.physics = !!snap.physics; changed = true;
      }
    }
    if (o.type === 'devText') {
      if (snap.text !== undefined && o.text !== snap.text) { o.text = snap.text; changed = true; }
      if (snap.fontSize !== undefined && o.fontSize !== snap.fontSize) { o.fontSize = snap.fontSize; changed = true; }
      if (snap.textColor !== undefined && o.textColor !== snap.textColor) { o.textColor = snap.textColor; changed = true; }
    }
    if (o.type === 'textBlock') {
      if (snap.text !== undefined && o.text !== snap.text) { o.text = snap.text; changed = true; }
      if (snap.fontSize !== undefined && o.fontSize !== snap.fontSize) { o.fontSize = snap.fontSize; changed = true; }
      if (snap.textColor !== undefined && o.textColor !== snap.textColor) { o.textColor = snap.textColor; changed = true; }
      if (snap.align !== undefined && o.align !== snap.align) { o.align = snap.align; changed = true; }
      if (snap.bold !== undefined && !!o.bold !== !!snap.bold) { o.bold = !!snap.bold; changed = true; }
    }
    if (o.type === 'spatialAudio' && snap.spatialAudio) {
      o.spatialAudio = { ...SPATIAL_AUDIO_DEFAULTS, ...(o.spatialAudio || {}), ...snap.spatialAudio };
      changed = true;
    }
    return { changed, oldX, oldY };
  },

  captureTweakGroupState(tg, stateKey = null, objectsList = null, foldersList = null) {
    if (!tg || tg.type !== 'tweakGroup') return;
    tg.tweakSnapshots ||= { false: {}, true: {} };
    const key = String(stateKey !== null ? !!stateKey : !!tg.tweakState);
    const descendants = this.getTweakGroupDescendants(tg.id, objectsList, foldersList);
    const liveIds = new Set(descendants.map(d => d.id));
    const bucket = tg.tweakSnapshots[key] || (tg.tweakSnapshots[key] = {});
    for (const existingId of Object.keys(bucket)) {
      if (!liveIds.has(existingId)) delete bucket[existingId];
    }
    const otherKey = key === 'true' ? 'false' : 'true';
    const otherBucket = tg.tweakSnapshots[otherKey] || (tg.tweakSnapshots[otherKey] = {});
    for (const existingId of Object.keys(otherBucket)) {
      if (!liveIds.has(existingId)) delete otherBucket[existingId];
    }
    for (let i = 0; i < descendants.length; i++) {
      const ch = descendants[i];
      const snap = this._captureObjectTweakSnapshot(ch);
      bucket[ch.id] = snap;
      if (!otherBucket[ch.id]) {
        otherBucket[ch.id] = JSON.parse(JSON.stringify(snap));
      }
    }
  },

  setTweakGroupState(tg, targetState, objectsList = null, opts = {}) {
    if (!tg || tg.type !== 'tweakGroup') return { state: false, affected: [] };
    const next = this.normalizeTweakState(targetState);
    const prev = !!tg.tweakState;
    const captureCurrent = opts.captureCurrent !== false;
    const objs = objectsList || this.data?.objects || [];
    const flds = opts.foldersList || this.data?.folders || [];
    tg.tweakSnapshots ||= { false: {}, true: {} };
    tg.tweakSnapshots.false ||= {};
    tg.tweakSnapshots.true ||= {};

    const descendants = this.getTweakGroupDescendants(tg.id, objs, flds);
    if (captureCurrent && prev !== next) {
      this.captureTweakGroupState(tg, prev, objs, flds);
    }

    const nextKey = String(next);
    const nextBucket = tg.tweakSnapshots[nextKey];
    const affected = [];
    for (let i = 0; i < descendants.length; i++) {
      const ch = descendants[i];
      const snap = nextBucket[ch.id];
      if (snap) {
        const res = this._applyObjectTweakSnapshot(ch, snap);
        affected.push({ obj: ch, oldX: res.oldX, oldY: res.oldY, changed: res.changed });
      } else {
        const base = this._captureObjectTweakSnapshot(ch);
        nextBucket[ch.id] = base;
        if (!tg.tweakSnapshots[String(prev)][ch.id]) {
          tg.tweakSnapshots[String(prev)][ch.id] = JSON.parse(JSON.stringify(base));
        }
        affected.push({ obj: ch, oldX: ch.x, oldY: ch.y, changed: false });
      }
    }
    tg.tweakState = next;
    return { state: next, changed: prev !== next, affected };
  },

  // UIWindow: окно-ассет (сервис UI). Открывается из скрипта: UI:open("Name")
  addWindow() {
    const d = this.data, names = new Set(Object.values(d.windows).map(w => w.name));
    let n = 1, name = 'Window'; while (names.has(name)) name = 'Window' + (++n);
    const w = { id: this.newId('win'), name, ...UI_WINDOW_DEFAULTS, style: {} };
    d.windows[w.id] = w;
    return w;
  },

  _nextTeleportContainerName(extraUsed = null) {
    const used = new Set((this.data?.objects || []).map(o => String(o.name || '').toLowerCase()));
    if (extraUsed) extraUsed.forEach(n => used.add(String(n).toLowerCase()));
    let idx = 1;
    while (true) {
      const name = idx === 1 ? 'Teleport' : `Teleport${idx}`;
      if (!used.has(name.toLowerCase())) return name;
      idx++;
    }
  },

  _nextTeleportPairNames(extraUsed = null) {
    const used = new Set((this.data?.objects || []).map(o => String(o.name || '').toLowerCase()));
    if (extraUsed) extraUsed.forEach(n => used.add(String(n).toLowerCase()));
    let idx = 1;
    while (true) {
      const suf = idx === 1 ? '' : String(idx);
      const a = `PointA${suf}`, b = `PointB${suf}`;
      if (!used.has(a.toLowerCase()) && !used.has(b.toLowerCase())) return { nameA: a, nameB: b };
      idx++;
    }
  },

  // Контейнер телепорта (блокированная папка без пространственного влияния) + пара точек A <-> B
  addTeleportTrigger(x = 0, y = 0, parent = null) {
    const pairId = this.newId('tp');
    const containerName = this._nextTeleportContainerName();
    const { nameA, nameB } = this._nextTeleportPairNames();
    const container = Object.assign(this._base('teleportTrigger', containerName, x, y, 0, 0, 999, parent || null), {
      solid: false,
      collisionMode: 'none',
      castShadow: false,
      ignoreLighting: true
    });
    const ptA = Object.assign(this._base('teleportPoint', nameA, x - 40, y, 26, 26, 999, container.id), {
      solid: false,
      castShadow: false,
      ignoreLighting: true,
      pointType: 'A',
      teleportPairId: pairId,
      prompt: { enabled: true, actionText: 'Teleport', objectText: 'to Point B', keyCode: 'E', holdDuration: 0.3, maxDistance: 65 }
    });
    const ptB = Object.assign(this._base('teleportPoint', nameB, x + 40, y, 26, 26, 999, container.id), {
      solid: false,
      castShadow: false,
      ignoreLighting: true,
      pointType: 'B',
      teleportPairId: pairId,
      prompt: { enabled: true, actionText: 'Teleport', objectText: 'to Point A', keyCode: 'E', holdDuration: 0.3, maxDistance: 65 }
    });
    this.data.objects.push(container, ptA, ptB);
    return { container, ptA, ptB, pairId };
  },

  addTeleportPair(x = 0, y = 0, parent = null) {
    return this.addTeleportTrigger(x, y, parent);
  },

  getTeleportPartner(obj) {
    if (!obj || obj.type !== 'teleportPoint') return null;
    const objs = this.data?.objects || [];
    if (obj.teleportPairId) {
      const byPair = objs.find(o => o.id !== obj.id && o.type === 'teleportPoint' && o.teleportPairId === obj.teleportPairId);
      if (byPair) return byPair;
    }
    if (obj.parent) {
      const targetType = obj.pointType === 'A' ? 'B' : 'A';
      return objs.find(o => o.id !== obj.id && o.parent === obj.parent && o.type === 'teleportPoint' && o.pointType === targetType)
        || objs.find(o => o.id !== obj.id && o.parent === obj.parent && o.type === 'teleportPoint')
        || null;
    }
    return null;
  },

  addPairedTeleportPartner(srcObj) {
    if (!srcObj || srcObj.type !== 'teleportPoint') return null;
    const existing = this.getTeleportPartner(srcObj);
    if (existing) return existing;
    if (!srcObj.teleportPairId) srcObj.teleportPairId = this.newId('tp');
    const nextType = srcObj.pointType === 'A' ? 'B' : 'A';
    const baseName = nextType === 'A' ? 'PointA' : 'PointB';
    const used = new Set((this.data?.objects || []).map(o => String(o.name || '').toLowerCase()));
    let name = baseName, n = 2;
    while (used.has(name.toLowerCase())) name = `${baseName}${n++}`;
    const dx = nextType === 'B' ? 80 : -80;
    const partner = Object.assign(this._base('teleportPoint', name, srcObj.x + dx, srcObj.y, 26, 26, 999, srcObj.parent || null), {
      solid: false,
      castShadow: false,
      ignoreLighting: true,
      pointType: nextType,
      teleportPairId: srcObj.teleportPairId,
      prompt: {
        enabled: true,
        actionText: srcObj.prompt?.actionText || 'Teleport',
        objectText: `to Point ${srcObj.pointType === 'A' ? 'B' : 'A'}`,
        keyCode: srcObj.prompt?.keyCode || 'E',
        holdDuration: srcObj.prompt?.holdDuration ?? 0.3,
        maxDistance: srcObj.prompt?.maxDistance ?? 65
      }
    });
    this.data.objects.push(partner);
    return partner;
  },

  addPrompt(parent = null, opts = {}) {
    const pObj = parent ? this.getObject(parent) : null;
    const o = Object.assign(this._base('prompt', 'ProximityPrompt', pObj ? pObj.x : 0, pObj ? pObj.y - 30 : 0, 24, 24, 999, parent), {
      prompt: { enabled: true, actionText: 'Interact', objectText: pObj?.name || '', keyCode: 'E', holdDuration: 0, maxDistance: 75, offsetX: 0, offsetY: -30, allowSofas: false, ...opts }
    });
    this.data.objects.push(o);
    return o;
  },

  addBuild(staged, cs, parent = null) {
    if (!staged.length) return null;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    staged.forEach(c => {
      minX = Math.min(minX, c.gx); maxX = Math.max(maxX, c.gx);
      minY = Math.min(minY, c.gy); maxY = Math.max(maxY, c.gy);
    });
    const cx = (minX + maxX + 1) * cs / 2, cy = (minY + maxY + 1) * cs / 2;
    const n = this.data.objects.filter(o => o.type === 'build').length + 1;
    const o = Object.assign(this._base('build', `Structure${n}`, cx, cy, (maxX - minX + 1) * cs, (maxY - minY + 1) * cs, -10, parent), {
      solid: true,
      collisionMode: 'simple',
      buildCollisionInitialized: true,
      cells: staged.map(c => ({ x: c.gx * cs - cx, y: c.gy * cs - cy, s: cs, k: c.k, c: c.c }))
    });
    this.data.objects.push(o);
    return o;
  },

  mergeStructures(ids) {
    const builds = this.data.objects.filter(o => ids.includes(o.id) && o.type === 'build' && !o.locked);
    if (builds.length < 2) return null;

    const all = [];
    builds.forEach(b => b.cells.forEach(c => all.push({ wx: b.x + c.x, wy: b.y + c.y, s: c.s, k: c.k, c: c.c })));
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    all.forEach(c => { minX = Math.min(minX, c.wx); maxX = Math.max(maxX, c.wx + c.s); minY = Math.min(minY, c.wy); maxY = Math.max(maxY, c.wy + c.s); });

    const [cx, cy, prim] = [(minX + maxX) / 2, (minY + maxY) / 2, builds[0]];
    const prevCells = prim.cells;
    Object.assign(prim, { x: cx, y: cy, w: maxX - minX, h: maxY - minY, cells: all.map(c => ({ x: c.wx - cx, y: c.wy - cy, s: c.s, k: c.k, c: c.c })) });
    for (let i = 1; i < builds.length; i++) this.deleteObject(builds[i].id);
    if (typeof disposePrep === 'function') disposePrep(prevCells);
    else _prepCache.delete(prevCells);
    return prim;
  },

  _objMapSrc: null,
  _objMapLen: -1,
  _objMap: null,
  getObject(id) {
    if (!id) return null;
    const objs = this.data?.objects;
    if (!objs) return null;
    if (this._objMapSrc !== objs || this._objMapLen !== objs.length) {
      const map = new Map();
      for (let i = 0; i < objs.length; i++) map.set(objs[i].id, objs[i]);
      this._objMap = map;
      this._objMapSrc = objs;
      this._objMapLen = objs.length;
    }
    const hit = this._objMap.get(id);
    if (hit) return hit;
    const found = objs.find(o => o.id === id) || null;
    if (found) this._objMap.set(id, found);
    return found;
  },

  deleteObject(id) {
    this.removeCascade(this.getCurrentLevel(), [id]);
  },

  duplicateObject(id, pairRemap = null, outCreated = null) {
    const o = this.getObject(id);
    if (!o || o.type === 'playerSpawn') return null;

    if (o.type === 'tweakGroup') {
      this.captureTweakGroupState(o, !!o.tweakState);
      const copy = { ...JSON.parse(JSON.stringify(o)), id: this.newId('obj'), name: this._nextTweakGroupName() };
      this.data.objects.push(copy);
      if (outCreated) outCreated.push(copy);

      const idMap = new Map([[o.id, copy.id]]);
      const subFolders = [];
      const subObjs = [];
      const collectQueue = [o.id];
      const seenContainers = new Set([o.id]);
      while (collectQueue.length) {
        const pid = collectQueue.shift();
        const fChildren = (this.data.folders || []).filter(f => f.space === 'workspace' && f.parent === pid);
        for (let i = 0; i < fChildren.length; i++) {
          const fc = fChildren[i];
          subFolders.push(fc);
          idMap.set(fc.id, this.newId('fld'));
          if (!seenContainers.has(fc.id)) { seenContainers.add(fc.id); collectQueue.push(fc.id); }
        }
        const oChildren = this.data.objects.filter(c => c.parent === pid);
        for (let i = 0; i < oChildren.length; i++) {
          const oc = oChildren[i];
          subObjs.push(oc);
          idMap.set(oc.id, this.newId('obj'));
          if (!seenContainers.has(oc.id)) { seenContainers.add(oc.id); collectQueue.push(oc.id); }
        }
      }

      for (let i = 0; i < subFolders.length; i++) {
        const fc = subFolders[i];
        const fcCopy = { ...JSON.parse(JSON.stringify(fc)), id: idMap.get(fc.id), parent: idMap.get(fc.parent) || copy.id };
        this.data.folders.push(fcCopy);
      }
      for (let i = 0; i < subObjs.length; i++) {
        const oc = subObjs[i];
        const ocCopy = { ...JSON.parse(JSON.stringify(oc)), id: idMap.get(oc.id), parent: idMap.get(oc.parent) || copy.id };
        this.data.objects.push(ocCopy);
        if (outCreated) outCreated.push(ocCopy);
      }
      if (copy.tweakSnapshots && typeof copy.tweakSnapshots === 'object') {
        for (const stateKey of ['false', 'true']) {
          const bucket = copy.tweakSnapshots[stateKey];
          if (!bucket || typeof bucket !== 'object') continue;
          const remapped = {};
          for (const [oldId, snap] of Object.entries(bucket)) {
            const newChildId = idMap.get(oldId);
            if (newChildId) remapped[newChildId] = snap;
          }
          copy.tweakSnapshots[stateKey] = remapped;
        }
      }
      return copy;
    }

    if (o.type === 'teleportTrigger') {
      const copy = { ...JSON.parse(JSON.stringify(o)), id: this.newId('obj') };
      this.data.objects.push(copy);
      if (outCreated) outCreated.push(copy);
      const children = this.data.objects.filter(c => c.parent === o.id);
      const newPairId = this.newId('tp');
      for (let i = 0; i < children.length; i++) {
        const ch = children[i];
        const chCopy = { ...JSON.parse(JSON.stringify(ch)), id: this.newId('obj'), parent: copy.id };
        if (chCopy.type === 'teleportPoint') {
          chCopy.teleportPairId = newPairId;
          chCopy.x += 16;
          chCopy.y += 16;
        }
        this.data.objects.push(chCopy);
        if (outCreated) outCreated.push(chCopy);
      }
      return copy;
    }

    const parentObj = o.parent ? this.getObject(o.parent) : null;
    if (o.type === 'teleportPoint' && parentObj?.type === 'teleportTrigger') {
      // Points inside a Teleport container cannot be duplicated loose or add a 3rd point
      return null;
    }

    const copy = { ...JSON.parse(JSON.stringify(o)), id: this.newId('obj') };
    if (copy.type === 'teleportPoint') {
      if (pairRemap && o.teleportPairId && pairRemap.has(o.teleportPairId)) {
        copy.teleportPairId = pairRemap.get(o.teleportPairId);
      } else {
        copy.teleportPairId = null;
      }
    }
    if (o.type !== 'script') { copy.x += 16; copy.y += 16; }
    this.data.objects.push(copy);
    if (outCreated) outCreated.push(copy);
    return copy;
  },

  duplicateObjects(ids) {
    const idSet = new Set(ids);
    const skipChildIds = new Set();
    for (let i = 0; i < ids.length; i++) {
      const o = this.getObject(ids[i]);
      if (o && o.type === 'teleportTrigger') {
        const children = this.data.objects.filter(c => c.parent === o.id);
        for (let j = 0; j < children.length; j++) skipChildIds.add(children[j].id);
      } else if (o && o.type === 'tweakGroup') {
        const children = this.getTweakGroupDescendants(o.id);
        for (let j = 0; j < children.length; j++) skipChildIds.add(children[j].id);
      }
    }

    const pairCounts = new Map();
    for (let i = 0; i < ids.length; i++) {
      if (skipChildIds.has(ids[i])) continue;
      const o = this.getObject(ids[i]);
      if (o && o.type === 'teleportPoint' && o.teleportPairId) {
        pairCounts.set(o.teleportPairId, (pairCounts.get(o.teleportPairId) || 0) + 1);
      }
    }
    const pairRemap = new Map();
    pairCounts.forEach((cnt, pid) => {
      if (cnt >= 2) pairRemap.set(pid, this.newId('tp'));
    });

    const created = [];
    for (let i = 0; i < ids.length; i++) {
      if (skipChildIds.has(ids[i])) continue;
      this.duplicateObject(ids[i], pairRemap, created);
    }
    return created;
  },

  allFolders() { return [...this.data.sharedFolders, ...this.data.folders]; },

  addFolder(space, name = 'Folder', parent = null) {
    const f = { id: this.newId('fld'), name, space, parent, open: true };
    (space === 'workspace' ? this.data.folders : this.data.sharedFolders).push(f);
    return f;
  },
  getFolder(id) { return this.allFolders().find(f => f.id === id) || null; },

  canMove(kind, id, parent) {
    if (!id) return false;
    const targetParent = parent || null;
    if (id === targetParent) return false;

    const wsFolder = (fid) => (this.data?.folders || []).find(f => f.id === fid && f.space === 'workspace') || null;

    if (kind === 'object') {
      const obj = this.getObject(id);
      if (!obj) return false;
      const curParent = obj.parent ? this.getObject(obj.parent) : null;
      // Strict lock: items inside a Teleport container (e.g., PointA / PointB) cannot leave it
      if (curParent && curParent.type === 'teleportTrigger') return false;

      if (!targetParent) return true;
      const tpObj = this.getObject(targetParent);
      // Strict lock: nothing can be dropped/moved INTO a Teleport container
      if (tpObj && tpObj.type === 'teleportTrigger') return false;
      if (!tpObj && !wsFolder(targetParent)) return false;

      const visited = new Set([id]);
      let curId = targetParent;
      while (curId) {
        if (visited.has(curId)) return false;
        visited.add(curId);
        const node = this.getObject(curId) || wsFolder(curId);
        curId = node ? (node.parent || null) : null;
      }
      return true;
    }

    if (kind === 'folder') {
      const fld = this.getFolder(id);
      if (!fld) return false;
      if (!targetParent) return true;
      if (fld.space === 'workspace') {
        const tpObj = this.getObject(targetParent);
        if (tpObj && tpObj.type === 'teleportTrigger') return false;
        if (!wsFolder(targetParent) && !tpObj) return false;
        const visited = new Set([id]);
        let curId = targetParent;
        while (curId) {
          if (visited.has(curId)) return false;
          visited.add(curId);
          const node = wsFolder(curId) || this.getObject(curId);
          curId = node ? (node.parent || null) : null;
        }
        return true;
      }
      const targetFld = this.getFolder(targetParent);
      if (!targetFld || targetFld.space !== fld.space) return false;
      const visited = new Set([id]);
      let curId = targetParent;
      while (curId) {
        if (visited.has(curId)) return false;
        visited.add(curId);
        const f = this.getFolder(curId);
        curId = f ? (f.parent || null) : null;
      }
      return true;
    }

    if (kind === 'sprite' || kind === 'image' || kind === 'audio') {
      if (!targetParent) return true;
      const expectedSpace = kind === 'sprite' ? 'storage' : (kind === 'image' ? 'images' : 'audio');
      const tf = this.getFolder(targetParent);
      return !!(tf && tf.space === expectedSpace);
    }

    return true;
  },

  moveItem(kind, id, parent) {
    if (!this.canMove(kind, id, parent)) return false;
    const item = kind === 'object' ? this.getObject(id)
      : (kind === 'sprite' ? this.data.sprites[id]
      : (kind === 'image' ? this.data.images?.[id]
      : (kind === 'audio' ? this.data.audio.find(a => a.id === id)
      : this.getFolder(id))));
    if (item) {
      item.parent = parent || null;
      if (kind === 'object' || kind === 'folder') {
        const objs = this.data?.objects || [];
        for (let i = 0; i < objs.length; i++) {
          if (objs[i]?.type === 'tweakGroup') {
            this.captureTweakGroupState(objs[i], !!objs[i].tweakState, objs, this.data?.folders);
          }
        }
      }
    }
    return true;
  },

  folderHasContent(id) {
    const d = this.data;
    return this.allFolders().some(f => f.parent === id) || d.objects.some(o => o.parent === id) ||
      d.audio.some(a => a.parent === id) || Object.values(d.sprites).some(s => s.parent === id) ||
      Object.values(d.images || {}).some(im => im.parent === id);
  },

  deleteFolder(id, keep = false) {
    const f = this.getFolder(id); if (!f) return;
    const d = this.data;
    if (keep) {
      [...this.allFolders(), ...d.objects, ...d.audio].forEach(x => { if (x.parent === id) x.parent = f.parent; });
      Object.values(d.sprites || {}).forEach(s => { if (s.parent === id) s.parent = f.parent; });
      Object.values(d.images || {}).forEach(im => { if (im.parent === id) im.parent = f.parent; });
      d.folders = d.folders.filter(x => x.id !== id);
      d.sharedFolders = d.sharedFolders.filter(x => x.id !== id);
      return;
    }
    const killFolders = new Set([id]);
    const allF = this.allFolders();
    let grew = true;
    while (grew) {
      grew = false;
      for (const fl of allF) {
        if (!killFolders.has(fl.id) && fl.parent && killFolders.has(fl.parent)) {
          killFolders.add(fl.id);
          grew = true;
        }
      }
    }
    this.removeCascade(this.getCurrentLevel(), d.objects.filter(o => killFolders.has(o.parent)).map(o => o.id));
    d.audio = d.audio.filter(a => !killFolders.has(a.parent));
    Object.values(d.sprites || {}).forEach(s => {
      if (killFolders.has(s.parent)) {
        if (typeof invalidateSprite === 'function') invalidateSprite(s.id);
        this.deleteSprite(s.id);
      }
    });
    const killedImgIds = [];
    Object.values(d.images || {}).forEach(im => {
      if (killFolders.has(im.parent)) {
        killedImgIds.push(im.id);
        delete d.images[im.id];
        if (typeof ImageStore !== 'undefined' && ImageStore.cache) ImageStore.cache.delete(im.id);
      }
    });
    if (killedImgIds.length) {
      const deadSet = new Set(killedImgIds);
      Object.values(d.levels || {}).forEach(lvl => {
        this.removeCascade(lvl, lvl.objects.filter(o => o.type === 'image' && deadSet.has(o.imageId)).map(o => o.id));
      });
      Object.values(d.items || {}).forEach(it => {
        if (deadSet.has(it.imageId)) it.imageId = null;
        if (deadSet.has(it.iconImageId)) it.iconImageId = null;
      });
    }
    d.folders = d.folders.filter(x => !killFolders.has(x.id));
    d.sharedFolders = d.sharedFolders.filter(x => !killFolders.has(x.id));
  },

  compressPixels(pixels) {
    if (!Array.isArray(pixels) || pixels.length === 0) return null;
    let hasColor = false;
    for (let i = 0; i < pixels.length; i++) {
      if (pixels[i]) { hasColor = true; break; }
    }
    if (!hasColor) return null;
    const p = [];
    const idxMap = new Map();
    const r = [];
    let curVal = pixels[0] || null;
    let curIdx = -1;
    if (curVal) {
      curIdx = 0;
      p.push(curVal);
      idxMap.set(curVal, 0);
    }
    let count = 1;
    for (let i = 1; i < pixels.length; i++) {
      const v = pixels[i] || null;
      if (v === curVal) {
        count++;
      } else {
        r.push(count, curIdx);
        curVal = v;
        if (v) {
          let pi = idxMap.get(v);
          if (pi === undefined) {
            pi = p.length;
            p.push(v);
            idxMap.set(v, pi);
          }
          curIdx = pi;
        } else {
          curIdx = -1;
        }
        count = 1;
      }
    }
    r.push(count, curIdx);
    return { p, r };
  },

  decompressPixels(packed, expectedLen = 0) {
    if (!packed || !Array.isArray(packed.p) || !Array.isArray(packed.r)) return null;
    const { p, r } = packed;
    let total = 0;
    for (let i = 0; i < r.length; i += 2) total += (r[i] | 0);
    const len = Math.max(expectedLen | 0, total);
    if (len <= 0) return null;
    const out = new Array(len).fill(null);
    let pos = 0;
    let hasColor = false;
    for (let i = 0; i < r.length; i += 2) {
      const cnt = r[i] | 0;
      const idx = r[i + 1];
      const col = (idx >= 0 && idx < p.length) ? p[idx] : null;
      if (col) hasColor = true;
      const end = Math.min(len, pos + cnt);
      for (; pos < end; pos++) out[pos] = col;
    }
    return hasColor ? out : null;
  },

  getPackedSpriteObject(s) {
    if (!s || typeof s !== 'object') return s;
    const out = {};
    const keys = Object.keys(s);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (k === '_pixRef' || k === '_hasPixels' || k === 'pixels' || k === 'pixelsRle') continue;
      out[k] = s[k];
    }
    if (s.pixelsRle && Array.isArray(s.pixelsRle.r)) {
      out.pixelsRle = s.pixelsRle;
    } else if (Array.isArray(s.pixels) && s.pixels.length > 0) {
      const rle = this.compressPixels(s.pixels);
      if (rle) out.pixelsRle = rle;
    }
    return out;
  },

  _withPackedSprites(data, fn) {
    if (!data || typeof data !== 'object' || !data.sprites || typeof data.sprites !== 'object') {
      return fn(data);
    }
    const origSprites = data.sprites;
    const packedSprites = {};
    const keys = Object.keys(origSprites);
    for (let i = 0; i < keys.length; i++) {
      const id = keys[i];
      packedSprites[id] = this.getPackedSpriteObject(origSprites[id]);
    }
    data.sprites = packedSprites;
    try {
      return fn(data);
    } finally {
      data.sprites = origSprites;
    }
  },

  serializeProject(data) {
    return this._withPackedSprites(data, (d) => JSON.stringify(d));
  },

  _assetSizeCache: new WeakMap(),
  _textEncoder: typeof TextEncoder !== 'undefined' ? new TextEncoder() : null,
  utf8ByteLength(str) {
    if (!str) return 0;
    if (this._textEncoder) return this._textEncoder.encode(str).length;
    if (typeof Blob !== 'undefined') return new Blob([str]).size;
    return str.length;
  },

  getAssetByteSize(kind, asset) {
    if (!asset || typeof asset !== 'object') return 0;
    let sig = '';
    if (kind === 'sprite') {
      const vecLen = Array.isArray(asset.vectors) ? asset.vectors.length : 0;
      const pixLen = Array.isArray(asset.pixels) ? asset.pixels.length : 0;
      const rleLen = asset.pixelsRle?.r ? asset.pixelsRle.r.length : 0;
      const vecJson = vecLen ? JSON.stringify(asset.vectors) : '';
      sig = `${asset.name || ''}|${asset.w}|${asset.h}|${vecJson}|${pixLen}|${rleLen}`;
    } else {
      const dl = typeof asset.dataUrl === 'string' ? asset.dataUrl : '';
      sig = `${asset.name || ''}|${asset.w || ''}|${asset.h || ''}|${asset.volume ?? ''}|${asset.playbackRate ?? ''}|${asset.reverse ? 1 : 0}|${asset.loop ? 1 : 0}|${asset.isSoundtrack ? 1 : 0}|${asset.soundtrackTitle || ''}|${dl.length}|${dl.slice(0, 32)}|${dl.slice(-16)}`;
    }
    const cached = this._assetSizeCache.get(asset);
    if (cached && cached.sig === sig) return cached.bytes;

    const payload = kind === 'sprite' ? this.getPackedSpriteObject(asset) : asset;
    const bytes = this.utf8ByteLength(JSON.stringify(payload));
    this._assetSizeCache.set(asset, { sig, bytes });
    return bytes;
  },

  formatBytes(bytes) {
    const b = Math.max(0, Number(bytes) || 0);
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) {
      const kb = b / 1024;
      return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
    }
    return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  },

  getSoundtracksTotalBytes() {
    const tracks = Array.isArray(this.data?.soundtracksSettings?.tracks) ? this.data.soundtracksSettings.tracks : [];
    let total = 0;
    for (let i = 0; i < tracks.length; i++) {
      const sz = Number(tracks[i]?.size);
      if (Number.isFinite(sz) && sz > 0) total += sz;
    }
    return total;
  },

  snapshot() { return this.serializeProject(this.data); },

  undoSnapshot() {
    const audioUrls = {};
    const imageUrls = {};
    const swappedAudio = [];
    const swappedImgs = [];
    const d = this.data;
    try {
      if (d && Array.isArray(d.audio)) {
        for (let i = 0; i < d.audio.length; i++) {
          const a = d.audio[i];
          if (a && a.id && typeof a.dataUrl === 'string' && a.dataUrl.length > 256) {
            audioUrls[a.id] = a.dataUrl;
            swappedAudio.push(a, a.dataUrl);
            a.dataUrl = `__REF__:${a.id}`;
          }
        }
      }
      if (d && d.images && typeof d.images === 'object') {
        const vals = Object.values(d.images);
        for (let i = 0; i < vals.length; i++) {
          const im = vals[i];
          if (im && im.id && typeof im.dataUrl === 'string' && im.dataUrl.length > 256) {
            imageUrls[im.id] = im.dataUrl;
            swappedImgs.push(im, im.dataUrl);
            im.dataUrl = `__REF__:${im.id}`;
          }
        }
      }
      const json = this.serializeProject(d);
      return { __undoSnap: true, json, audioUrls, imageUrls };
    } finally {
      for (let i = 0; i < swappedAudio.length; i += 2) swappedAudio[i].dataUrl = swappedAudio[i + 1];
      for (let i = 0; i < swappedImgs.length; i += 2) swappedImgs[i].dataUrl = swappedImgs[i + 1];
    }
  },

  undoEqual(a, b) {
    if (!a || !b) return false;
    if (a.__undoSnap && b.__undoSnap) return a.json === b.json;
    return a === b;
  },

  restore(snap) {
    if (snap && snap.__undoSnap) {
      const d = JSON.parse(snap.json);
      if (Array.isArray(d.audio)) {
        d.audio.forEach(a => {
          if (a && typeof a.dataUrl === 'string' && a.dataUrl.startsWith('__REF__:')) {
            const id = a.dataUrl.slice(8);
            if (snap.audioUrls[id]) a.dataUrl = snap.audioUrls[id];
          }
        });
      }
      if (d.images && typeof d.images === 'object') {
        Object.values(d.images).forEach(im => {
          if (im && typeof im.dataUrl === 'string' && im.dataUrl.startsWith('__REF__:')) {
            const id = im.dataUrl.slice(8);
            if (snap.imageUrls[id]) im.dataUrl = snap.imageUrls[id];
          }
        });
      }
      this.data = d;
    } else {
      this.data = JSON.parse(snap);
    }
    this._objMapSrc = null;
    this._objMap = null;
    this._objMapLen = -1;
    this.migrate();
    this._bindLevelAccessors();
  },

  migrate() {
    const d = this.data;
    d.version = LEVEL_VERSION;
    d.sprites ||= {}; d.audio ||= [];
    d.audio.forEach(a => {
      if (a && typeof a === 'object') {
        a.loop = Boolean(a.loop);
        a.isSoundtrack = Boolean(a.isSoundtrack);
        a.soundtrackTitle = typeof a.soundtrackTitle === 'string' ? a.soundtrackTitle : '';
      }
    });
    d.sharedFolders ||= [];
    d.images ||= {}; d.items ||= {};
    if (!Array.isArray(d.achievements)) d.achievements = [];
    d.achievements = d.achievements.filter(a => a && typeof a === 'object').map((a, idx) => ({
      id: (typeof a.id === 'string' && a.id.trim()) ? a.id.trim() : `ach_${idx + 1}`,
      name: (typeof a.name === 'string' && a.name.trim()) ? a.name.trim() : `Achievement ${idx + 1}`,
      description: typeof a.description === 'string' ? a.description : '',
      iconDataUrl: typeof a.iconDataUrl === 'string' ? a.iconDataUrl : ''
    }));
    if (!d.achievementsSettings || typeof d.achievementsSettings !== 'object') {
      d.achievementsSettings = { toastSoundId: null, toastSoundVolume: 0.9 };
    } else {
      const vol = Number(d.achievementsSettings.toastSoundVolume);
      d.achievementsSettings.toastSoundId = (typeof d.achievementsSettings.toastSoundId === 'string') ? d.achievementsSettings.toastSoundId : null;
      d.achievementsSettings.toastSoundVolume = Number.isFinite(vol) ? Math.max(0, Math.min(1, vol)) : 0.9;
    }
    if (!d.soundtracksSettings || typeof d.soundtracksSettings !== 'object') {
      d.soundtracksSettings = { folderPath: '', tracks: [] };
    } else {
      d.soundtracksSettings.folderPath = typeof d.soundtracksSettings.folderPath === 'string' ? d.soundtracksSettings.folderPath : '';
      d.soundtracksSettings.tracks = Array.isArray(d.soundtracksSettings.tracks)
        ? d.soundtracksSettings.tracks.filter(t => t && typeof t === 'object' && typeof t.fileName === 'string' && t.fileName.trim()).map((t, idx) => ({
            id: (typeof t.id === 'string' && t.id.trim()) ? t.id.trim() : `ost_${idx + 1}`,
            name: (typeof t.name === 'string' && t.name.trim()) ? t.name.trim() : t.fileName.replace(/\.[^.]+$/, ''),
            fileName: t.fileName.trim(),
            size: Number.isFinite(Number(t.size)) ? Math.max(0, Number(t.size)) : 0,
            volume: Number.isFinite(Number(t.volume)) ? Math.max(0, Math.min(1, Number(t.volume))) : 1,
            playbackRate: Number.isFinite(Number(t.playbackRate)) ? Math.max(0.25, Math.min(2, Number(t.playbackRate))) : 1,
            loop: t.loop !== undefined ? Boolean(t.loop) : true,
            trackTitle: typeof t.trackTitle === 'string' ? t.trackTitle : ''
          }))
        : [];
    }
    Object.values(d.items).forEach(it => {
      if (!it || typeof it !== 'object') return;
      if (typeof ItemDefs !== 'undefined' && ItemDefs.ensureViews) {
        ItemDefs.ensureViews(it);
      } else {
        it.displayName ??= '';
        it.size = Number.isFinite(Number(it.size)) ? Number(it.size) : 28;
        it.grip ||= { x: 0.5, y: 0.5 };
        it.holdRot = Number.isFinite(Number(it.holdRot)) ? Number(it.holdRot) : 0;
        it.flipX = !!it.flipX;
        it.flipY = !!it.flipY;
        it.cone = { x: 0.92, y: 0.5, angle: 0, length: 240, spread: 55, intensity: 0.85, color: '#fff1c2', ...(it.cone || {}) };
        if (!it.sideView || typeof it.sideView !== 'object') {
          it.sideView = {
            imageId: it.imageId ?? null,
            size: it.size,
            grip: { x: it.grip.x ?? 0.5, y: it.grip.y ?? 0.5 },
            holdRot: it.holdRot,
            flipX: it.flipX,
            flipY: it.flipY,
            cone: { x: it.cone.x ?? 0.92, y: it.cone.y ?? 0.5, angle: it.cone.angle ?? 0 }
          };
        } else {
          const sv = it.sideView;
          if (sv.imageId === undefined) sv.imageId = it.imageId ?? null;
          sv.size = Number.isFinite(Number(sv.size)) ? Number(sv.size) : it.size;
          sv.grip = { x: sv.grip?.x ?? it.grip.x ?? 0.5, y: sv.grip?.y ?? it.grip.y ?? 0.5 };
          sv.holdRot = Number.isFinite(Number(sv.holdRot)) ? Number(sv.holdRot) : it.holdRot;
          sv.flipX = !!sv.flipX;
          sv.flipY = !!sv.flipY;
          sv.cone = {
            x: sv.cone?.x ?? it.cone.x ?? 0.92,
            y: sv.cone?.y ?? it.cone.y ?? 0.5,
            angle: sv.cone?.angle ?? it.cone.angle ?? 0
          };
        }
      }
    });

    d.camera = { zoom: 1.6, allowZoom: true, minZoom: 0.8, maxZoom: 3, ...(d.camera || {}) };
    d.player = { ...PLAYER_DEFAULTS, ...(d.player || {}) };
    d.minigame = {
      ...MINIGAME_DEFAULTS,
      ...(d.minigame || {}),
      trainCrash: { ...TRAINCRASH_DEFAULTS, ...(d.minigame?.trainCrash || {}) },
      retro: (d.minigame?.retro && typeof d.minigame.retro === 'object')
        ? d.minigame.retro
        : ((typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.createDefaultRetroData)
          ? RetroMinigameUI.createDefaultRetroData()
          : null)
    };
    d.ui ||= {}; d.ui.theme = { ...UI_THEME_DEFAULTS, ...(d.ui.theme || {}) };
    d.windows ||= {};
    Object.values(d.windows).forEach(w => { Object.keys(UI_WINDOW_DEFAULTS).forEach(k => { w[k] ??= UI_WINDOW_DEFAULTS[k]; }); w.style ||= {}; });

    // Если открыт уровень из старой версии, бережно упаковываем его в levels
    if (!d.levels) {
      const mainLvl = {
        id: this.newId('lvl'),
        name: d.name || 'Main Level',
        header: 'OFFICE',
        subtext: 'BLACKSTONE INDUSTRIES',
        visual: { ...VISUAL_DEFAULTS, ...(d.visual || {}) },
        objects: d.objects || [],
        folders: d.folders || []
      };
      d.levels = { [mainLvl.id]: mainLvl };
      d.currentLevelId = mainLvl.id;
    }

    const levelIds = Object.keys(d.levels);
    if (!d.currentLevelId || !d.levels[d.currentLevelId]) d.currentLevelId = levelIds[0];
    if (!d.startLevelId || !d.levels[d.startLevelId]) d.startLevelId = d.currentLevelId || levelIds[0];

    Object.values(d.levels).forEach(lvl => {
      lvl.header ||= 'OFFICE';
      lvl.subtext ||= 'BLACKSTONE INDUSTRIES';
      lvl.viewMode = lvl.viewMode === 'side' ? 'side' : 'topdown';
      lvl.instantTransition = !!lvl.instantTransition;
      if (!lvl.editorCam || !Number.isFinite(lvl.editorCam.x) || !Number.isFinite(lvl.editorCam.y) || !Number.isFinite(lvl.editorCam.zoom)) {
        lvl.editorCam = null;
      }
      lvl.visual = { ...VISUAL_DEFAULTS, ...(lvl.visual || {}) };
      lvl.objects ||= [];
      lvl.waterColor ||= '#0284c7';
      if (!['clear', 'keepAll', 'keepExceptFlashlight', 'keepOnlyFlashlight'].includes(lvl.itemPersistence)) {
        lvl.itemPersistence = 'clear';
      }
      lvl.folders ||= [];

      // Normalize Teleport containers & ensure all TeleportPoints live inside a Teleport container
      const byId = new Map();
      lvl.objects.forEach(o => { if (o && o.id) byId.set(o.id, o); });

      const containerPairIds = new Map();
      lvl.objects.forEach(o => {
        if (o && o.type === 'teleportTrigger') {
          o.w = 0; o.h = 0;
          o.solid = false; o.collisionMode = 'none'; o.castShadow = false; o.ignoreLighting = true;
          const childPts = lvl.objects.filter(c => c.parent === o.id && c.type === 'teleportPoint');
          let pid = childPts.find(c => c.teleportPairId)?.teleportPairId;
          if (!pid) pid = this.newId('tp');
          containerPairIds.set(o.id, pid);
          childPts.forEach(c => { if (!c.teleportPairId) c.teleportPairId = pid; });
        }
      });

      const orphanTPs = lvl.objects.filter(o => {
        if (!o || o.type !== 'teleportPoint') return false;
        const p = o.parent ? byId.get(o.parent) : null;
        return !p || p.type !== 'teleportTrigger';
      });
      if (orphanTPs.length) {
        const usedNames = new Set(lvl.objects.map(o => String(o?.name || '').toLowerCase()));
        const nextTpName = () => {
          let idx = 1;
          while (true) {
            const nm = idx === 1 ? 'Teleport' : `Teleport${idx}`;
            if (!usedNames.has(nm.toLowerCase())) { usedNames.add(nm.toLowerCase()); return nm; }
            idx++;
          }
        };
        const groups = new Map();
        orphanTPs.forEach(pt => {
          const key = pt.teleportPairId || `__single_${pt.id}`;
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(pt);
        });
        groups.forEach(pts => {
          const first = pts[0];
          const pairId = first.teleportPairId || this.newId('tp');
          const cx = pts.reduce((s, p) => s + (p.x || 0), 0) / pts.length;
          const cy = pts.reduce((s, p) => s + (p.y || 0), 0) / pts.length;
          const container = Object.assign(this._base('teleportTrigger', nextTpName(), cx, cy, 0, 0, 999, first.parent || null), {
            solid: false, collisionMode: 'none', castShadow: false, ignoreLighting: true
          });
          lvl.objects.push(container);
          byId.set(container.id, container);
          pts.forEach(p => {
            p.parent = container.id;
            p.teleportPairId = pairId;
          });
        });
      }

      lvl.objects.forEach(o => {
        o.locked ??= false; o.parent ??= null; o.blockLight ??= false; o.castShadow ??= true; o.ignoreLighting ??= false;
        o.flipX ??= false; o.flipY ??= false; o.opacity ??= 1.0; o.visible ??= true;
        o.thought ??= false; o.thoughtText ??= '';
        if (o.type === 'sign') {
          o.text ??= 'SIGN';
          if (o.arrow === 'scribble') { o.scribble = true; o.arrow = 'none'; }
          o.arrow ??= 'right';
          o.scribble ??= false;
          if (o.collisionMode === undefined && o.solid === undefined) o.solid = true;
        }
        if (o.type === 'build' && !o.buildCollisionInitialized) {
          const curRaw = typeof o.collisionMode === 'string' ? o.collisionMode.toLowerCase() : '';
          if (!curRaw || (curRaw === 'none' && !o.solid)) {
            this.setCollisionMode(o, 'simple');
          }
          o.buildCollisionInitialized = true;
        }
        this.setCollisionMode(o, this.getCollisionMode(o));
        if (o.type === 'pointLight' && o.light) o.light.castShadows ??= false;
        if (o.type === 'explosion') o.fx = { ...EXPLOSION_DEFAULTS, ...(o.fx || {}) };
        if (o.type === 'fire') {
          const defs = (typeof FIRE_DEFAULTS !== 'undefined') ? FIRE_DEFAULTS : {
            enabled: true, opacity: 0.9, width: 24, height: 44, pixel: 2,
            intensity: 1.0, speed: 1.0, wind: 0, glow: 0.45,
            smoke: true, smokeOpacity: 0.4, embers: true,
            colorCore: '#fff7c2', colorMid: '#fb923c', colorEdge: '#dc2626'
          };
          o.solid = false; o.collisionMode = 'none'; o.castShadow = false; o.ignoreLighting = true;
          o.fx = { ...defs, ...(o.fx || {}) };
        }
        if (o.type === 'notes') {
          const defs = (typeof NOTES_DEFAULTS !== 'undefined') ? NOTES_DEFAULTS : {
            enabled: true, opacity: 0.92, width: 28, height: 44, size: 1.0,
            rate: 2.8, speed: 1.0, sway: 10, wind: 0, tilt: 14,
            outline: true, doubleNotes: true,
            colorPrimary: '#f8fafc', colorSecondary: '#a78bfa', colorAccent: '#38bdf8'
          };
          o.solid = false; o.collisionMode = 'none'; o.castShadow = false; o.ignoreLighting = true;
          o.fx = { ...defs, ...(o.fx || {}) };
        }
        if (o.type === 'cameraTrigger') o.camera = { ...CAMERA_TRIGGER_DEFAULTS, ...(o.camera || {}) };
        if (o.type === 'teleportTrigger') {
          o.solid = false;
          o.collisionMode = 'none';
          o.castShadow = false;
          o.ignoreLighting = true;
          o.w = 0; o.h = 0;
        }
        if (o.type === 'tweakGroup') {
          o.solid = false;
          o.collisionMode = 'none';
          o.castShadow = false;
          o.ignoreLighting = true;
          o.w = 0; o.h = 0;
          o.tweakState = !!o.tweakState;
          o.tweakSnapshots ||= { false: {}, true: {} };
          o.tweakSnapshots.false ||= {};
          o.tweakSnapshots.true ||= {};
        }
        if (o.type === 'prompt') {
          o.prompt = {
            enabled: true,
            actionText: 'Interact',
            objectText: '',
            keyCode: 'E',
            holdDuration: 0,
            maxDistance: 75,
            offsetX: 0,
            offsetY: -30,
            allowSofas: false,
            ...(o.prompt || {})
          };
          o.prompt.allowSofas = !!o.prompt.allowSofas;
        }
        if (o.type === 'teleportPoint') {
          o.solid = false;
          o.collisionMode = 'none';
          o.castShadow = false;
          o.ignoreLighting = true;
          o.pointType = o.pointType === 'B' ? 'B' : 'A';
          o.prompt = { enabled: true, actionText: 'Teleport', objectText: `to Point ${o.pointType === 'A' ? 'B' : 'A'}`, keyCode: 'E', holdDuration: 0.3, maxDistance: 65, allowSofas: false, ...(o.prompt || {}) };
        }
        if (o.type === 'ladder') {
          o.solid = false;
          o.collisionMode = 'none';
          o.castShadow = false;
          o.ignoreLighting = true;
          o.rotation = Number.isFinite(o.rotation) ? ((o.rotation % 360) + 360) % 360 : 0;
          o.w = Math.max(8, o.w || 28);
          o.h = Math.max(16, o.h || 96);
          o.climbSpeed = Math.max(20, Number(o.climbSpeed) || 135);
          o.actionText ??= 'Climb';
          o.exitText ??= 'Exit';
        }
        if (o.type === 'sprite') {
          o.physics = !!o.physics;
        }
        if (o.type === 'fragilePlank') {
          o.color ||= '#a16207';
          o.w = Math.max(16, o.w || 64);
          o.h = Math.max(6, o.h || 14);
          o.breakDelay = Math.max(0.05, Number(o.breakDelay ?? 1.0));
          if (o.collisionMode === undefined && o.solid === undefined) this.setCollisionMode(o, 'simple');
        }
        if (o.type === 'sofa') {
          o.color ||= '#2552e0';
          o.progressionBased = !!o.progressionBased;
          o.w = Math.max(16, o.w || 34);
          o.h = Math.max(24, o.h || 76);
          if (o.collisionMode === undefined && o.solid === undefined) this.setCollisionMode(o, 'simple');
          o.prompt = {
            enabled: true,
            actionText: 'Sit',
            standText: 'Stand up',
            objectText: '',
            keyCode: 'E',
            holdDuration: 0.15,
            maxDistance: 52,
            offsetX: 0,
            offsetY: 0,
            ...(o.prompt || {})
          };
        }
        if (o.type === 'devText') {
          o.solid = false;
          o.collisionMode = 'none';
          o.castShadow = false;
          o.ignoreLighting = true;
          o.w = Math.max(24, o.w || 160);
          o.h = Math.max(18, o.h || 52);
          o.text ??= 'Developer note...';
          o.fontSize = Math.max(8, Math.min(72, Number(o.fontSize) || 13));
          o.textColor ||= '#e2e8f0';
        }
        if (o.type === 'textBlock') {
          o.solid = false;
          o.collisionMode = 'none';
          o.castShadow = false;
          o.ignoreLighting = true;
          o.w = Math.max(24, o.w || 180);
          o.h = Math.max(16, o.h || 36);
          o.text ??= 'Text';
          o.fontSize = Math.max(8, Math.min(120, Number(o.fontSize) || 16));
          o.textColor ||= '#ffffff';
          o.align = (o.align === 'left' || o.align === 'right' || o.align === 'center') ? o.align : 'center';
          o.bold = !!o.bold;
          if (o.opacity === undefined || o.opacity === null || Number.isNaN(Number(o.opacity))) o.opacity = 1;
        }
        if (o.type === 'spatialAudio') {
          o.solid = false;
          o.collisionMode = 'none';
          o.castShadow = false;
          o.ignoreLighting = true;
          o.w = Math.max(16, o.w || 28);
          o.h = Math.max(16, o.h || 28);
          o.spatialAudio = { ...SPATIAL_AUDIO_DEFAULTS, ...(o.spatialAudio || {}) };
          o.spatialAudio.radius = Math.max(20, Number(o.spatialAudio.radius) || 260);
          o.spatialAudio.innerRadius = Math.max(0, Math.min(o.spatialAudio.radius, Number(o.spatialAudio.innerRadius) || 0));
          o.spatialAudio.volume = Math.max(0, Math.min(1, Number(o.spatialAudio.volume ?? 1)));
          o.spatialAudio.playbackRate = Math.max(0.25, Math.min(2, Number(o.spatialAudio.playbackRate ?? 1)));
          o.spatialAudio.loop = o.spatialAudio.loop !== false;
          o.spatialAudio.autoPlay = o.spatialAudio.autoPlay !== false;
          o.spatialAudio.panning = o.spatialAudio.panning !== false;
          o.spatialAudio.rolloff = o.spatialAudio.rolloff === 'linear' ? 'linear' : 'smooth';
        }
      });
    });

    // Спасаем «осиротевшие» объекты (например, промпты, оставшиеся после удаления родителя)
    let rescuedTotal = 0;
    Object.values(d.levels).forEach(lvl => {
      // sharedFolders ещё могут лежать в уровнях старого формата — учтём их ниже повторным проходом
      rescuedTotal += this.healOrphans(lvl).rescued;
    });
    if (rescuedTotal > 0) {
      try { ScriptEngine.log(`Recovered ${rescuedTotal} orphaned object(s) and moved them to the Workspace root`, 'warn', 'Level'); } catch (e) {}
    }

    // Перенос папок storage/audio из всех уровней в общий список
    Object.values(d.levels).forEach(lvl => {
      lvl.folders = (lvl.folders || []).filter(f => {
        if (f.space === 'workspace') return true;
        if (!d.sharedFolders.some(s => s.id === f.id)) d.sharedFolders.push(f);
        return false;
      });
    });

    // Звуки и спрайты с несуществующей папкой возвращаем в корень; распаковка/очистка спрайтов
    const folderIds = new Set([
      ...d.sharedFolders.map(f => f.id),
      ...Object.values(d.levels).flatMap(l => l.folders.map(f => f.id))
    ]);
    d.audio.forEach(a => { if (a.parent && !folderIds.has(a.parent)) a.parent = null; });
    Object.values(d.images || {}).forEach(im => {
      if (im.parent === undefined || (im.parent && !folderIds.has(im.parent))) im.parent = null;
    });
    Object.values(d.sprites).forEach(s => {
      if (s.parent && !folderIds.has(s.parent)) s.parent = null;
      delete s._pixRef;
      delete s._hasPixels;
      if (s.pixelsRle) {
        const unpacked = this.decompressPixels(s.pixelsRle, (s.w || 16) * (s.h || 16));
        delete s.pixelsRle;
        if (unpacked) s.pixels = unpacked;
        else delete s.pixels;
      } else if (Array.isArray(s.pixels)) {
        if (!s.pixels.some(Boolean)) delete s.pixels;
      } else if (s.pixels === null) {
        delete s.pixels;
      }
    });

    this._bindLevelAccessors();
  },

  saveLocal() { try { localStorage.setItem(LEVEL_STORAGE_KEY, this.snapshot()); } catch (e) {} },
  loadLocal() {
    try {
      const raw = localStorage.getItem(LEVEL_STORAGE_KEY);
      if (raw) { this.restore(raw); return true; }
    } catch (e) {}
    return false;
  },

  downloadJSON() {
    if (typeof EngineTasks !== 'undefined') {
      EngineTasks.pulse('export-level', 'Exporting level package (.level.json)...', 480);
    }
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(new Blob([this.snapshot()], { type: 'application/json' })),
      download: `${this.data.name || 'level'}.level.json`
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
};