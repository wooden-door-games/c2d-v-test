// vfx.js
// Пиксельные эффекты: Explosion (взрыв) и Fire (непрерывный настраиваемый огонь)
// Из скрипта:  VFX:playEffect("Explosion") / VFX:playEffect("Fire") / VFX:stopEffect("Fire")
// Из редактора: выбрать объект -> настроить в Properties
const EXPLOSION_DEFAULTS = {
  opacity: 1,            // общая прозрачность эффекта (0..1)
  radius: 46,            // на какое расстояние разлетается
  pixel: 2,              // размер «пикселя» эффекта в мировых единицах
  count: 26,             // число частиц огня
  duration: 0.7,         // общая длительность, сек
  colorCore: '#fff4c2',  // вспышка / искры
  colorMid: '#fb923c',   // огонь
  colorEdge: '#dc2626',  // остывающий огонь
  debris: 10,            // число обломков
  debrisColor: '#8b6b4a',
  smoke: true,           // пара тёмных облачков в конце
  flash: 0.8,            // яркость вспышки и кольца, 0 = выкл
  shake: 4,              // тряска камеры (px), 0 = выкл
  soundId: null,         // звук из Audio
  soundVolume: 1
};

const FIRE_DEFAULTS = {
  enabled: true,         // активно ли горение
  opacity: 0.9,          // прозрачность эффекта (0..1) — можно сделать еле заметным
  width: 24,             // ширина основания пламени
  height: 44,            // высота подъёма пламени
  pixel: 2,              // размер «пикселя» эффекта в мировых единицах
  intensity: 1.0,        // плотность пламени (0.2..2.5)
  speed: 1.0,            // скорость подъёма и мерцания (0.2..2.5)
  wind: 0,               // боковой снос (-45..45)
  glow: 0.45,            // мягкое свечение у основания (0..1)
  smoke: true,           // лёгкий дым сверху
  smokeOpacity: 0.4,     // прозрачность дыма (0..1)
  embers: true,          // искры, улетающие вверх
  colorCore: '#fff7c2',  // яркое ядро
  colorMid: '#fb923c',   // основное пламя
  colorEdge: '#dc2626'   // кончики пламени
};

const NOTES_DEFAULTS = {
  enabled: true,
  opacity: 0.92,
  width: 28,
  height: 44,
  size: 1.0,
  rate: 2.8,
  speed: 1.0,
  sway: 10,
  wind: 0,
  tilt: 14,
  outline: true,
  doubleNotes: true,
  colorPrimary: '#f8fafc',
  colorSecondary: '#a78bfa',
  colorAccent: '#38bdf8'
};

const VFX = {
  active: [],
  particles: [],
  _shakes: [],
  _fireEmitters: new Map(),
  _noteEmitters: new Map(),
  _burstNotes: [],
  _maxParticles: 420,

  clear() {
    this.active.length = 0;
    this.particles.length = 0;
    this._shakes.length = 0;
    this._fireEmitters.clear();
    this._noteEmitters.clear();
    this._burstNotes.length = 0;
  },

  _spawnParticle(p) {
    if (this.particles.length >= this._maxParticles) this.particles.shift();
    this.particles.push(p);
  },

  emitFootstep(x, y, dirX = 1, isSide = true) {
    const count = isSide ? (2 + (Math.random() < 0.45 ? 1 : 0)) : 2;
    const d = dirX >= 0 ? 1 : -1;
    for (let i = 0; i < count; i++) {
      const sp = 14 + Math.random() * 28;
      this._spawnParticle({
        x: x + (Math.random() - 0.5) * 4,
        y: y + (Math.random() - 0.5) * 2,
        vx: isSide ? (-d * sp + (Math.random() - 0.5) * 14) : ((Math.random() - 0.5) * 26),
        vy: isSide ? -(10 + Math.random() * 24) : ((Math.random() - 0.5) * 26),
        drag: isSide ? 4.5 : 5.5,
        gravity: isSide ? 45 : 0,
        size: isSide ? (1.8 + Math.random() * 1.4) : (1.5 + Math.random() * 1.1),
        grow: 0.45,
        alpha: isSide ? 0.52 : 0.36,
        color: i === 0 ? '#e2e8f0' : '#cbd5e1',
        age: 0,
        life: 0.22 + Math.random() * 0.16
      });
    }
  },

  emitJump(x, y, vxMove = 0) {
    const count = 7;
    for (let i = 0; i < count; i++) {
      const side = (i % 2 === 0 ? 1 : -1);
      const spread = (i / (count - 1) - 0.5) * 12;
      this._spawnParticle({
        x: x + spread,
        y: y + (Math.random() - 0.5) * 2,
        vx: side * (18 + Math.random() * 44) + vxMove * 0.12,
        vy: -(8 + Math.random() * 32),
        drag: 5.0,
        gravity: 35,
        size: 2.0 + Math.random() * 1.6,
        grow: 0.6,
        alpha: 0.62,
        color: i % 3 === 0 ? '#f1f5f9' : '#cbd5e1',
        age: 0,
        life: 0.26 + Math.random() * 0.18
      });
    }
  },

  emitLand(x, y, impactVy = 240) {
    const k = Math.max(0.2, Math.min(1, (impactVy - 90) / 480));
    const count = Math.round(5 + k * 6);
    for (let i = 0; i < count; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      const spd = (22 + Math.random() * 58) * (0.65 + k * 0.65);
      this._spawnParticle({
        x: x + dir * (2 + Math.random() * 5),
        y: y + (Math.random() - 0.5) * 2,
        vx: dir * spd,
        vy: -(6 + Math.random() * (22 + k * 18)),
        drag: 5.5,
        gravity: 55,
        size: 2.0 + Math.random() * (1.2 + k * 1.1),
        grow: 0.65,
        alpha: 0.48 + k * 0.22,
        color: i % 3 === 0 ? '#f8fafc' : '#cbd5e1',
        age: 0,
        life: 0.25 + Math.random() * (0.18 + k * 0.12)
      });
    }
  },

  emitWoodBreak(x, y, w = 64, h = 14, baseColor = '#a16207', opts = null) {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const absW = Math.max(8, Math.abs(Number(w) || 64));
    const absH = Math.max(4, Math.abs(Number(h) || 14));
    const rotRad = (Number(o.rotation) || 0) * Math.PI / 180;
    const cosR = Math.cos(rotRad), sinR = Math.sin(rotRad);
    const pxScale = Math.max(0.5, Math.min(3.0, Number(o.pixel) || 1));
    const speedMul = Math.max(0.2, Math.min(3.0, Number(o.speed) || 1));
    const gravBase = Number.isFinite(Number(o.gravity)) ? Number(o.gravity) : 340;
    const lifeMul = Math.max(0.3, Math.min(3.0, Number(o.life) || 1));
    const spreadWave = Math.max(0, Number(o.wave) || 0);
    const includeDust = o.dust !== false;
    const includeSplinters = o.splinters !== false;

    const autoCount = Math.round(Math.max(18, Math.min(130, (absW * 0.34) + (absH * 0.16) + 12)));
    const count = Math.max(4, Math.min(180, Math.round(Number(o.count) || autoCount)));

    const paletteCrumbs = ['#e7c89b', '#d9a96c', '#c68b4a', '#b0743b'];
    const paletteChips = [baseColor || '#9a6332', '#7c471b', '#6b3a17', '#b7793c', '#8c5326'];
    const paletteDark = ['#4f2c14', '#5c3417', '#3f220e'];

    const sampleLocal = () => {
      const lx = (Math.random() - 0.5) * absW;
      const ly = (Math.random() - 0.5) * absH;
      return {
        x: x + lx * cosR - ly * sinR,
        y: y + lx * sinR + ly * cosR,
        u: (lx / absW) + 0.5
      };
    };

    for (let i = 0; i < count; i++) {
      const pt = sampleLocal();
      const roll = Math.random();
      const delay = spreadWave > 0 ? Math.abs(pt.u - 0.5) * 2 * spreadWave + Math.random() * 0.04 : 0;

      if (includeSplinters && roll < 0.36) {
        // Rotating pixel wood splinter / shard
        const sw = Math.max(2, Math.round((4 + Math.random() * 5) * pxScale));
        const sh = Math.max(1, Math.round((1.5 + Math.random() * 1.5) * pxScale));
        const col = paletteChips[(Math.random() * paletteChips.length) | 0];
        this._spawnParticle({
          shape: 'splinter',
          x: pt.x,
          y: pt.y,
          vx: (Math.random() - 0.5) * 110 * speedMul,
          vy: -(35 + Math.random() * 95) * speedMul,
          drag: 1.5,
          gravity: gravBase * (0.95 + Math.random() * 0.25),
          w: sw,
          h: sh,
          size: Math.max(sw, sh),
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 11),
          alpha: 0.96,
          color: col,
          delay,
          age: 0,
          life: (0.58 + Math.random() * 0.42) * lifeMul
        });
      } else if (roll < 0.56) {
        // Blocky dark plank/bark chunk
        const sz = Math.max(2, Math.round((2 + Math.random() * 2.5) * pxScale));
        const col = Math.random() < 0.45
          ? paletteDark[(Math.random() * paletteDark.length) | 0]
          : paletteChips[(Math.random() * paletteChips.length) | 0];
        this._spawnParticle({
          shape: 'pixel',
          x: pt.x,
          y: pt.y,
          vx: (Math.random() - 0.5) * 90 * speedMul,
          vy: -(18 + Math.random() * 70) * speedMul,
          drag: 1.7,
          gravity: gravBase * (1.05 + Math.random() * 0.2),
          w: sz,
          h: Math.max(2, Math.round(sz * (0.65 + Math.random() * 0.6))),
          size: sz,
          rot: (Math.random() - 0.5) * 0.8,
          vrot: (Math.random() - 0.5) * 8,
          alpha: 0.95,
          color: col,
          delay,
          age: 0,
          life: (0.52 + Math.random() * 0.36) * lifeMul
        });
      } else {
        // Fine pixel sawdust crumb
        const sz = Math.max(1, Math.round((1 + Math.random() * 1.8) * pxScale));
        const col = paletteCrumbs[(Math.random() * paletteCrumbs.length) | 0];
        this._spawnParticle({
          shape: 'pixel',
          x: pt.x,
          y: pt.y,
          vx: (Math.random() - 0.5) * 72 * speedMul,
          vy: -(8 + Math.random() * 48) * speedMul,
          drag: 2.6,
          gravity: gravBase * (0.45 + Math.random() * 0.35),
          w: sz,
          h: sz,
          size: sz,
          alpha: 0.88,
          color: col,
          delay,
          age: 0,
          life: (0.45 + Math.random() * 0.55) * lifeMul
        });
      }
    }

    if (includeDust) {
      const dustCount = Math.max(4, Math.min(20, Math.round(absW / 28)));
      for (let i = 0; i < dustCount; i++) {
        const pt = sampleLocal();
        const sz = Math.max(2, Math.round((3 + Math.random() * 3) * pxScale));
        this._spawnParticle({
          shape: 'pixel',
          x: pt.x,
          y: pt.y,
          vx: (Math.random() - 0.5) * 34 * speedMul,
          vy: -(8 + Math.random() * 24) * speedMul,
          drag: 3.4,
          gravity: 16,
          w: sz,
          h: sz,
          size: sz,
          grow: 0.35,
          alpha: 0.34,
          color: i % 2 === 0 ? '#d8c3a5' : '#b89f82',
          delay: spreadWave > 0 ? Math.abs(pt.u - 0.5) * 2 * spreadWave : 0,
          age: 0,
          life: (0.45 + Math.random() * 0.4) * lifeMul
        });
      }
    }

    if (o.shake && Number(o.shake) > 0) {
      this.shakeCamera(0.02, Number(o.shake), 0.08, 0.22);
    }
    if (o.sound && typeof SFX !== 'undefined' && typeof SFX.play === 'function') {
      let sid = o.sound;
      if (typeof Level !== 'undefined' && Level.data?.audio) {
        const list = Object.values(Level.data.audio);
        const found = list.find(a => a && (a.id === sid || a.name === sid || String(a.name).toLowerCase() === String(sid).toLowerCase()));
        if (found) sid = found.id;
      }
      SFX.play(sid, Number.isFinite(Number(o.soundVolume)) ? Number(o.soundVolume) : 1);
    }
  },

  woodBreak(targetOrOpts, maybeOpts) {
    const unwrap = (v) => {
      if (!v || typeof v !== 'object') return {};
      if (v.__isLuaTable) {
        const out = {};
        if (v.__map) Object.assign(out, v.__map);
        return out;
      }
      return v;
    };
    const resolveTarget = (ref) => {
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
    };

    const rawT = (targetOrOpts && typeof targetOrOpts === 'object' && targetOrOpts.__isLuaTable)
      ? unwrap(targetOrOpts)
      : targetOrOpts;
    const opts = maybeOpts ? unwrap(maybeOpts) : (rawT && typeof rawT === 'object' && !rawT.id ? rawT : {});

    // Case 1: target object (proxy / raw / string name / area table)
    if (typeof rawT === 'string' || (rawT && typeof rawT === 'object' && (rawT.id || (typeof rawT.x === 'number' && typeof rawT.y === 'number')))) {
      const obj = resolveTarget(rawT);
      if (!obj) {
        if (typeof ScriptEngine !== 'undefined') ScriptEngine.log(`VFX.woodBreak: target '${(rawT && rawT.name) || rawT}' not found`, 'warn', 'VFX');
        return false;
      }
      const w = Number(opts.w ?? opts.width ?? obj.w ?? 64);
      const h = Number(opts.h ?? opts.height ?? obj.h ?? 16);
      const rot = Number(opts.rotation ?? obj.rotation ?? 0);
      const color = opts.color || opts.baseColor || '#9a6332';
      this.emitWoodBreak(obj.x, obj.y, w, h, color, { ...opts, rotation: rot });
      return true;
    }
    return false;
  },

  emitNotes(x, y, count = 4, opts = null) {
    const o = (opts && typeof opts === 'object') ? opts : {};
    const n = Math.max(1, Math.min(20, Math.round(Number(count) || 4)));
    const colors = [
      o.colorPrimary || NOTES_DEFAULTS.colorPrimary,
      o.colorSecondary || NOTES_DEFAULTS.colorSecondary,
      o.colorAccent || NOTES_DEFAULTS.colorAccent
    ];
    const baseScale = Math.max(0.4, Math.min(2.5, Number(o.size) || 1.0));
    const doubleOk = o.doubleNotes !== false;
    for (let i = 0; i < n; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.15;
      const spd = 28 + Math.random() * 26;
      this._burstNotes.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 6,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        sway: Number.isFinite(Number(o.sway)) ? Number(o.sway) : 10,
        tilt: Number.isFinite(Number(o.tilt)) ? Number(o.tilt) : 14,
        scale: baseScale * (0.85 + Math.random() * 0.35),
        kind: doubleOk ? (i % 3) : (i % 2),
        color: colors[i % colors.length],
        outline: o.outline !== false,
        opacity: Math.max(0, Math.min(1, Number(o.opacity ?? 0.92))),
        age: 0,
        life: 0.9 + Math.random() * 0.55,
        seed: Math.random() * Math.PI * 2
      });
    }
    if (this._burstNotes.length > 90) {
      this._burstNotes.splice(0, this._burstNotes.length - 90);
    }
  },

  find(ref) {
    if (ref && typeof ref === 'object') ref = ref.id || ref.name;
    const list = (Level.data?.objects || []).filter(o => o.type === 'explosion' || o.type === 'fire' || o.type === 'notes');
    return list.find(o => o.id === ref) || list.find(o => o.name === ref) || null;
  },

  // Configurable camera shake:
  // shakeCamera(fadeIn, intensity, hold, fadeOut) or shakeCamera({ fadeIn, intensity, hold, fadeOut })
  shakeCamera(fadeIn = 0.2, intensity = 6, hold = 0.5, fadeOut = 0.4) {
    let fi = fadeIn, amp = intensity, hd = hold, fo = fadeOut;
    if (fadeIn && typeof fadeIn === 'object') {
      const src = fadeIn.__isLuaTable ? (fadeIn.__map || {}) : fadeIn;
      fi = src.fadeIn ?? src.rise ?? src.attack ?? src.in ?? 0.2;
      amp = src.intensity ?? src.amp ?? src.strength ?? src.power ?? 6;
      hd = src.hold ?? src.active ?? src.duration ?? src.sustain ?? 0.5;
      fo = src.fadeOut ?? src.decay ?? src.out ?? src.fade ?? 0.4;
    }
    const fIn = Math.max(0, Number(fi) || 0);
    const inten = Math.max(0, Number(amp) || 0);
    const hDur = Math.max(0, Number(hd) || 0);
    const fOut = Math.max(0, Number(fo) || 0);
    const total = fIn + hDur + fOut;
    if (inten <= 0 || total <= 0) return false;
    this._shakes.push({
      fadeIn: fIn,
      intensity: inten,
      hold: hDur,
      fadeOut: fOut,
      total,
      elapsed: 0,
      fx: 46 + Math.random() * 24,
      fy: 49 + Math.random() * 24,
      px: Math.random() * Math.PI * 2,
      py: Math.random() * Math.PI * 2
    });
    return true;
  },

  stopShake(fadeOut = 0) {
    const fo = Math.max(0, Number(fadeOut) || 0);
    if (fo <= 0) {
      this._shakes.length = 0;
      return;
    }
    for (let i = this._shakes.length - 1; i >= 0; i--) {
      const s = this._shakes[i];
      const curAmp = s.intensity * this._shakeEnvelope(s);
      if (curAmp <= 0.001) {
        this._shakes.splice(i, 1);
      } else {
        s.fadeIn = 0;
        s.hold = 0;
        s.fadeOut = fo;
        s.total = fo;
        s.intensity = curAmp;
        s.elapsed = 0;
      }
    }
  },

  _shakeEnvelope(s) {
    const t = s.elapsed;
    if (t < 0 || t >= s.total) return 0;
    if (s.fadeIn > 0 && t < s.fadeIn) {
      const u = t / s.fadeIn;
      return u * u * (3 - 2 * u);
    }
    if (t < s.fadeIn + s.hold) return 1;
    if (s.fadeOut > 0) {
      const u = Math.max(0, Math.min(1, (t - s.fadeIn - s.hold) / s.fadeOut));
      return (1 - u) * (1 - u);
    }
    return 0;
  },

  // Вызов из скрипта: имя объекта Explosion/Fire (или сам объект), необязательно x, y
  playEffect(ref, x, y) {
    const o = this.find(ref);
    if (!o) {
      if (typeof ScriptEngine !== 'undefined') ScriptEngine.log(`Effect '${(ref && ref.name) || ref}' not found`, 'warn', 'VFX');
      return;
    }
    this.play(o, x, y);
  },

  stopEffect(ref) {
    const o = this.find(ref);
    if (!o) {
      if (typeof ScriptEngine !== 'undefined') ScriptEngine.log(`Effect '${(ref && ref.name) || ref}' not found`, 'warn', 'VFX');
      return;
    }
    this.stop(o);
  },

  stop(o) {
    if (!o) return;
    if (o.type === 'fire') {
      o.fx = { ...FIRE_DEFAULTS, ...(o.fx || {}), enabled: false };
    } else if (o.type === 'notes') {
      o.fx = { ...NOTES_DEFAULTS, ...(o.fx || {}), enabled: false };
    } else if (o.type === 'explosion') {
      for (let i = this.active.length - 1; i >= 0; i--) {
        if (this.active[i].objId === o.id) this.active.splice(i, 1);
      }
    }
  },

  play(o, x, y) {
    if (!o) return;
    if (o.type === 'fire') {
      o.fx = { ...FIRE_DEFAULTS, ...(o.fx || {}), enabled: true };
      if (typeof x === 'number' && Number.isFinite(x)) o.x = x;
      if (typeof y === 'number' && Number.isFinite(y)) o.y = y;
      let em = this._fireEmitters.get(o.id);
      if (!em) {
        em = { parts: [], acc: 0, emberAcc: 0, smokeAcc: 0, phase: Math.random() * 100 };
        this._fireEmitters.set(o.id, em);
      }
      if (em.parts.length === 0) {
        const cfg = o.fx;
        for (let k = 0; k < 12; k++) this._stepFireEmitter(em, cfg, 0.04, true);
      }
      return;
    }
    if (o.type === 'notes') {
      o.fx = { ...NOTES_DEFAULTS, ...(o.fx || {}), enabled: true };
      if (typeof x === 'number' && Number.isFinite(x)) o.x = x;
      if (typeof y === 'number' && Number.isFinite(y)) o.y = y;
      let em = this._noteEmitters.get(o.id);
      if (!em) {
        em = { parts: [], acc: 0, phase: Math.random() * 100, idx: 0 };
        this._noteEmitters.set(o.id, em);
      }
      if (em.parts.length === 0) {
        const cfg = o.fx;
        for (let k = 0; k < 10; k++) this._stepNoteEmitter(em, cfg, 0.08, true);
      }
      return;
    }

    const cfg = { ...EXPLOSION_DEFAULTS, ...(o.fx || {}) };
    const px = Math.max(1, +cfg.pixel || 2), R = Math.max(8, +cfg.radius || 46), dur = Math.max(0.2, +cfg.duration || 0.7);
    const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);
    const parts = [];
    const burst = (kind, n, o2) => {
      for (let i = 0; i < n; i++) {
        const a = rnd(0, TAU), dist = R * rnd(o2.d[0], o2.d[1]), sp = dist * o2.drag;
        parts.push({
          kind, x: o2.spread ? rnd(-o2.spread, o2.spread) : 0, y: o2.spread ? rnd(-o2.spread, o2.spread) : 0,
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, drag: o2.drag,
          life: dur * rnd(o2.life[0], o2.life[1]), delay: o2.delay ? dur * rnd(o2.delay[0], o2.delay[1]) : 0,
          size: o2.size(), age: 0
        });
      }
    };
    if (cfg.smoke) burst('smoke', 5, { d: [0.1, 0.45], drag: 2, life: [0.6, 0.9], delay: [0.1, 0.3], size: () => 3 + (Math.random() < 0.5 ? 1 : 0) });
    burst('debris', Math.max(0, cfg.debris | 0), { d: [0.7, 1.3], drag: 2.6, life: [0.7, 1], size: () => 1 + (Math.random() < 0.4 ? 1 : 0) });
    burst('fire', Math.max(0, cfg.count | 0), { d: [0.25, 0.95], drag: 3.2, life: [0.45, 0.95], spread: 3, size: () => { const r = Math.random(); return r < 0.3 ? 3 : r < 0.65 ? 2 : 1; } });
    burst('spark', Math.round(cfg.count * 0.4), { d: [0.8, 1.4], drag: 2.2, life: [0.3, 0.6], size: () => 1 });

    const total = parts.reduce((m, p) => Math.max(m, p.delay + p.life), 0.35);
    this.active.push({
      objId: o.id,
      opacity: Math.max(0, Math.min(1, (o.opacity !== undefined ? o.opacity : 1) * (cfg.opacity !== undefined ? cfg.opacity : 1))),
      x: x ?? o.x, y: y ?? o.y, cfg, px, R, t: 0, total, parts,
      stops: [this._rgb(cfg.colorCore), this._rgb(cfg.colorMid), this._rgb(cfg.colorEdge), [43, 43, 51]]
    });

    if (cfg.shake > 0) this.shakeCamera(0, cfg.shake, 0, 0.35);
    if (cfg.soundId) SFX.play(cfg.soundId, cfg.soundVolume ?? 1);
  },

  _stepFireEmitter(em, cfg, dt, spawnActive) {
    const W = Math.max(4, +cfg.width || 24);
    const H = Math.max(8, +cfg.height || 44);
    const inten = Math.max(0.15, Math.min(3, +cfg.intensity || 1));
    const spd = Math.max(0.15, Math.min(3, +cfg.speed || 1));
    const wind = Number(cfg.wind) || 0;

    em.phase += dt * 3.0 * spd;

    const parts = em.parts;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) {
        parts.splice(i, 1);
        continue;
      }
      const u = p.age / p.life;
      if (p.kind === 'flame') {
        const converge = -p.x * (1.5 * spd) * dt;
        const flicker = Math.sin(em.phase * 2.1 + p.seed) * 10 * spd * dt;
        p.x += (p.vx + wind * (0.4 + u * 0.9)) * dt + converge + flicker;
        p.y += p.vy * dt;
      } else if (p.kind === 'ember') {
        p.vx += (Math.sin(em.phase * 3.4 + p.seed) * 26) * dt;
        p.x += (p.vx + wind * 1.15) * dt;
        p.y += p.vy * dt;
      } else {
        p.x += (p.vx + wind * 1.35) * dt;
        p.y += p.vy * dt;
      }
    }

    if (!spawnActive) return;

    // 1. Языки пламени
    const flameRate = Math.max(8, Math.min(110, 34 * inten * Math.max(0.65, W / 24) * (0.75 + 0.25 * spd)));
    em.acc += flameRate * dt;
    while (em.acc >= 1) {
      em.acc -= 1;
      if (parts.length >= 110) break;
      const spread = (Math.random() - 0.5) * W * 0.72;
      const centerBias = 1 - Math.min(1, Math.abs(spread) / (W * 0.5 + 0.01)) * 0.35;
      const life = ((0.36 + Math.random() * 0.26) / spd) * (0.85 + 0.3 * centerBias);
      const rise = (H * (0.75 + Math.random() * 0.5) * centerBias) / Math.max(0.12, life);
      const sz = Math.random() < 0.28 ? 3 : (Math.random() < 0.68 ? 2 : 1);
      parts.push({
        kind: 'flame',
        x: spread,
        y: (Math.random() - 0.5) * Math.min(6, H * 0.12),
        vx: (Math.random() - 0.5) * 12,
        vy: -rise,
        age: 0,
        life,
        size: sz,
        seed: Math.random() * Math.PI * 2
      });
    }

    // 2. Искры
    if (cfg.embers) {
      const emberRate = Math.max(1.5, 6 * inten * spd);
      em.emberAcc += emberRate * dt;
      while (em.emberAcc >= 1) {
        em.emberAcc -= 1;
        if (parts.length >= 120) break;
        const life = (0.45 + Math.random() * 0.45) / Math.max(0.35, spd * 0.8);
        parts.push({
          kind: 'ember',
          x: (Math.random() - 0.5) * W * 0.55,
          y: -H * (0.2 + Math.random() * 0.35),
          vx: (Math.random() - 0.5) * 24,
          vy: -(H * (1.05 + Math.random() * 0.55)) / Math.max(0.2, life),
          age: 0,
          life,
          size: 1,
          seed: Math.random() * Math.PI * 2
        });
      }
    }

    // 3. Лёгкий дым сверху
    if (cfg.smoke && (cfg.smokeOpacity === undefined || cfg.smokeOpacity > 0.01)) {
      const smokeRate = Math.max(1.5, 5.5 * inten);
      em.smokeAcc += smokeRate * dt;
      while (em.smokeAcc >= 1) {
        em.smokeAcc -= 1;
        if (parts.length >= 130) break;
        const life = 0.65 + Math.random() * 0.5;
        parts.push({
          kind: 'smoke',
          x: (Math.random() - 0.5) * W * 0.45 + wind * 0.18,
          y: -H * (0.68 + Math.random() * 0.25),
          vx: (Math.random() - 0.5) * 12,
          vy: -(H * (0.45 + Math.random() * 0.28)),
          age: 0,
          life,
          size: 2 + (Math.random() < 0.5 ? 1 : 0),
          seed: Math.random() * Math.PI * 2
        });
      }
    }
  },

  _updateFires(dt) {
    if (typeof Level === 'undefined' || !Level.data?.objects) {
      this._fireEmitters.clear();
      return;
    }
    const objs = Level.data.objects;
    const seen = new Set();
    const stepDt = Math.min(dt, 0.05);

    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      if (!o || o.type !== 'fire') continue;
      seen.add(o.id);
      const cfg = o.fx ? { ...FIRE_DEFAULTS, ...o.fx } : FIRE_DEFAULTS;
      const effOpacity = Math.max(0, Math.min(1, (o.opacity !== undefined ? o.opacity : 1) * (cfg.opacity !== undefined ? cfg.opacity : 0.9)));
      const active = (cfg.enabled !== false) && (o.visible !== false) && effOpacity > 0.004;

      let em = this._fireEmitters.get(o.id);
      if (!em) {
        if (!active) continue;
        em = { parts: [], acc: 0, emberAcc: 0, smokeAcc: 0, phase: Math.random() * 100 };
        this._fireEmitters.set(o.id, em);
        for (let k = 0; k < 14; k++) this._stepFireEmitter(em, cfg, 0.04, true);
      }

      this._stepFireEmitter(em, cfg, stepDt, active);
      if (!active && em.parts.length === 0) {
        this._fireEmitters.delete(o.id);
      }
    }

    for (const id of this._fireEmitters.keys()) {
      if (!seen.has(id)) this._fireEmitters.delete(id);
    }
  },

  _stepNoteEmitter(em, cfg, dt, spawnActive) {
    const W = Math.max(6, +cfg.width || 28);
    const H = Math.max(12, +cfg.height || 44);
    const spd = Math.max(0.15, Math.min(3, +cfg.speed || 1));
    const rate = Math.max(0.3, Math.min(18, +cfg.rate || 2.8));
    const sway = Number(cfg.sway ?? 10) || 0;
    const wind = Number(cfg.wind ?? 0) || 0;
    const baseScale = Math.max(0.4, Math.min(2.5, +cfg.size || 1));

    em.phase += dt * 2.8 * spd;
    const parts = em.parts;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) {
        parts.splice(i, 1);
        continue;
      }
      const u = p.age / p.life;
      p.x += (p.vx + wind * (0.35 + u * 0.7) + Math.cos(p.age * 3.8 + p.seed) * sway * 1.45) * dt;
      p.y += p.vy * dt;
      p.vy *= Math.exp(-0.45 * dt);
    }

    if (!spawnActive) return;

    em.acc += rate * dt;
    while (em.acc >= 1) {
      em.acc -= 1;
      if (parts.length >= 48) break;
      const idx = em.idx++;
      const life = (1.1 + Math.random() * 0.55) / spd;
      const rise = (H * (0.85 + Math.random() * 0.35)) / Math.max(0.25, life);
      const kind = cfg.doubleNotes !== false ? (idx % 3) : (idx % 2);
      parts.push({
        x: (Math.random() - 0.5) * W * 0.8,
        y: -Math.random() * Math.min(8, H * 0.16),
        vx: (Math.random() - 0.5) * 6,
        vy: -rise,
        age: 0,
        life,
        scale: baseScale * (0.84 + Math.random() * 0.34),
        kind,
        colorSlot: idx % 3,
        seed: Math.random() * Math.PI * 2
      });
    }
  },

  _updateNotes(dt) {
    if (typeof Level === 'undefined' || !Level.data?.objects) {
      this._noteEmitters.clear();
      return;
    }
    const objs = Level.data.objects;
    const seen = new Set();
    const stepDt = Math.min(dt, 0.05);

    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      if (!o || o.type !== 'notes') continue;
      seen.add(o.id);
      const cfg = o.fx ? { ...NOTES_DEFAULTS, ...o.fx } : NOTES_DEFAULTS;
      const effOpacity = Math.max(0, Math.min(1, (o.opacity !== undefined ? o.opacity : 1) * (cfg.opacity !== undefined ? cfg.opacity : 0.92)));
      const active = (cfg.enabled !== false) && (o.visible !== false) && effOpacity > 0.004;

      let em = this._noteEmitters.get(o.id);
      if (!em) {
        if (!active) continue;
        em = { parts: [], acc: 0.4, phase: Math.random() * 100, idx: 0 };
        this._noteEmitters.set(o.id, em);
        for (let k = 0; k < 8; k++) this._stepNoteEmitter(em, cfg, 0.09, true);
      }

      this._stepNoteEmitter(em, cfg, stepDt, active);
      if (!active && em.parts.length === 0) {
        this._noteEmitters.delete(o.id);
      }
    }

    for (const id of this._noteEmitters.keys()) {
      if (!seen.has(id)) this._noteEmitters.delete(id);
    }

    const B = this._burstNotes;
    for (let i = B.length - 1; i >= 0; i--) {
      const p = B[i];
      p.age += dt;
      if (p.age >= p.life) {
        B.splice(i, 1);
        continue;
      }
      const drag = Math.exp(-1.2 * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.x += (p.vx + Math.cos(p.age * 4.2 + p.seed) * (p.sway || 10) * 1.4) * dt;
      p.y += p.vy * dt;
    }
  },

  update(dt) {
    const A = this.active;
    for (let i = A.length - 1; i >= 0; i--) {
      const e = A[i]; e.t += dt;
      for (const p of e.parts) {
        if (e.t < p.delay) continue;
        p.age += dt;
        const k = Math.exp(-p.drag * dt);
        p.vx *= k; p.vy *= k; p.x += p.vx * dt; p.y += p.vy * dt;
      }
      if (e.t >= e.total + 0.05) A.splice(i, 1);
    }
    this._updateFires(dt);
    this._updateNotes(dt);
    const P = this.particles;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      if (p.delay && p.delay > 0) {
        p.delay -= dt;
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        P.splice(i, 1);
        continue;
      }
      const k = Math.exp(-p.drag * dt);
      p.vx *= k;
      p.vy = p.vy * k + (p.gravity || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.vrot) p.rot = (p.rot || 0) + p.vrot * dt;
    }
    const S = this._shakes;
    for (let i = S.length - 1; i >= 0; i--) {
      S[i].elapsed += dt;
      if (S[i].elapsed >= S[i].total) S.splice(i, 1);
    }
  },

  // Смещение камеры (в мировых единицах) от тряски
  _shakeOut: { x: 0, y: 0 },
  shakeOffset(zoom) {
    const out = this._shakeOut;
    const S = this._shakes;
    if (!S.length) { out.x = 0; out.y = 0; return out; }
    let sx = 0, sy = 0;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      const env = this._shakeEnvelope(s);
      if (env <= 0 || s.intensity <= 0) continue;
      const amp = s.intensity * env;
      const t = s.elapsed;
      sx += (Math.sin(t * s.fx + s.px) * 0.65 + (Math.random() * 2 - 1) * 0.35) * amp;
      sy += (Math.cos(t * s.fy + s.py) * 0.65 + (Math.random() * 2 - 1) * 0.35) * amp;
    }
    const invZ = 1 / (zoom || 1);
    out.x = sx * invZ;
    out.y = sy * invZ;
    return out;
  },

  _rgb(hex) {
    const n = parseInt(String(hex || '#fff').replace('#', '').padEnd(6, 'f').slice(0, 6), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  },
  _fireColor(stops, u) {
    const at = [0, 0.3, 0.65, 1];
    let i = 0; while (i < 2 && u > at[i + 1]) i++;
    const t = Math.max(0, Math.min(1, (u - at[i]) / (at[i + 1] - at[i]))), a = stops[i], b = stops[i + 1];
    return `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;
  },

  drawParticles(c) {
    const P = this.particles;
    if (!P.length) return;
    c.save();
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      if (p.delay && p.delay > 0) continue;
      const u = p.age / p.life;
      if (u >= 1) continue;
      const fade = p.shape === 'pixel' || p.shape === 'splinter'
        ? (u < 0.08 ? (u / 0.08) : (u < 0.72 ? 1 : (1 - (u - 0.72) / 0.28)))
        : (u < 0.2 ? (u / 0.2) : (1 - (u - 0.2) / 0.8));
      const scale = 1 + u * (p.grow || 0);
      c.globalAlpha = Math.max(0, Math.min(1, p.alpha * fade));
      c.fillStyle = p.color || '#cbd5e1';
      if (p.shape === 'splinter' || p.shape === 'pixel') {
        const w = Math.max(1, (p.w || p.size || 2) * scale);
        const h = Math.max(1, (p.h || p.size || 2) * scale);
        if (p.rot) {
          c.save();
          c.translate(p.x, p.y);
          c.rotate(p.rot);
          c.fillRect(-w * 0.5, -h * 0.5, w, h);
          c.restore();
        } else {
          c.fillRect(Math.round(p.x - w * 0.5), Math.round(p.y - h * 0.5), Math.round(w), Math.round(h));
        }
      } else {
        const sz = p.size * scale;
        c.beginPath();
        c.arc(p.x, p.y, sz * 0.5, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  },

  drawFires(c, fires, viewBounds = null) {
    if (!fires || !fires.length || this._fireEmitters.size === 0) return;
    c.save();
    c.imageSmoothingEnabled = false;
    for (let i = 0; i < fires.length; i++) {
      const o = fires[i];
      if (!o || o.type !== 'fire') continue;
      const em = this._fireEmitters.get(o.id);
      if (!em || (!em.parts.length && (!o.fx || o.fx.enabled === false))) continue;

      const cfg = o.fx ? { ...FIRE_DEFAULTS, ...o.fx } : FIRE_DEFAULTS;
      const effOpacity = Math.max(0, Math.min(1, (o.opacity !== undefined ? o.opacity : 1) * (cfg.opacity !== undefined ? cfg.opacity : 0.9)));
      if (effOpacity <= 0.004) continue;

      const W = Math.max(4, +cfg.width || 24);
      const H = Math.max(8, +cfg.height || 44);
      const pad = Math.max(W, H) + Math.abs(cfg.wind || 0) + 48;
      if (viewBounds && (o.x + pad < viewBounds.minX || o.x - pad > viewBounds.maxX || o.y + pad < viewBounds.minY || o.y - pad > viewBounds.maxY)) {
        continue;
      }

      const px = Math.max(1, +cfg.pixel || 2);
      const snap = v => Math.floor(v / px) * px;
      const stops = [this._rgb(cfg.colorCore), this._rgb(cfg.colorMid), this._rgb(cfg.colorEdge), this._rgb(cfg.colorEdge)];

      c.save();
      c.translate(o.x, o.y);
      if (o.rotation) c.rotate(o.rotation * Math.PI / 180);

      // Мягкое свечение у основания
      const glowAmt = Math.max(0, Math.min(1, cfg.glow ?? 0.45));
      if (glowAmt > 0.01 && cfg.enabled !== false && em.parts.length > 0) {
        const gr = Math.max(W * 0.9, H * 0.55);
        const pulse = 0.92 + 0.08 * Math.sin(em.phase * 1.7);
        const ga = effOpacity * glowAmt * 0.48 * pulse;
        if (ga > 0.004) {
          c.save();
          c.globalCompositeOperation = 'lighter';
          const grad = c.createRadialGradient(0, -H * 0.22, 0, 0, -H * 0.22, gr);
          grad.addColorStop(0, `rgba(${stops[1][0]},${stops[1][1]},${stops[1][2]},${ga.toFixed(3)})`);
          grad.addColorStop(0.55, `rgba(${stops[2][0]},${stops[2][1]},${stops[2][2]},${(ga * 0.45).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = grad;
          c.beginPath();
          c.arc(0, -H * 0.22, gr, 0, Math.PI * 2);
          c.fill();
          c.restore();
        }
      }

      // 1. Дым
      c.globalCompositeOperation = 'source-over';
      const smokeMul = Math.max(0, Math.min(1, cfg.smokeOpacity ?? 0.4));
      for (let j = 0; j < em.parts.length; j++) {
        const p = em.parts[j];
        if (p.kind !== 'smoke') continue;
        const u = p.age / p.life;
        const fade = Math.min(1, u * 4) * (1 - u);
        const a = effOpacity * smokeMul * fade;
        if (a <= 0.004) continue;
        const sz = Math.max(1, Math.round(p.size * (0.9 + u * 0.9))) * px;
        c.globalAlpha = Math.max(0, Math.min(1, a));
        c.fillStyle = '#4b5563';
        c.fillRect(snap(p.x - sz * 0.5), snap(p.y - sz * 0.5), sz, sz);
      }

      // 2. Языки пламени
      for (let j = 0; j < em.parts.length; j++) {
        const p = em.parts[j];
        if (p.kind !== 'flame') continue;
        const u = p.age / p.life;
        const fade = (u < 0.14 ? u / 0.14 : (u > 0.65 ? (1 - u) / 0.35 : 1));
        const a = effOpacity * fade;
        if (a <= 0.004) continue;
        const s = Math.max(1, Math.round(p.size * (1 - u * 0.55))) * px;
        c.globalAlpha = Math.max(0, Math.min(1, a));
        c.fillStyle = this._fireColor(stops, Math.min(0.99, u * 0.92));
        c.fillRect(snap(p.x - s * 0.5), snap(p.y - s * 0.5), s, s);
      }

      // 3. Искры
      for (let j = 0; j < em.parts.length; j++) {
        const p = em.parts[j];
        if (p.kind !== 'ember') continue;
        const u = p.age / p.life;
        const a = effOpacity * (1 - u);
        if (a <= 0.004) continue;
        c.globalAlpha = Math.max(0, Math.min(1, a));
        c.fillStyle = cfg.colorCore || '#fff7c2';
        c.fillRect(snap(p.x - px * 0.5), snap(p.y - px * 0.5), px, px);
      }

      c.restore();
    }
    c.restore();
  },

  _drawNoteGlyph(c, kind, fillCol, outline) {
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const drawShape = (strokePass) => {
      if (kind === 2) {
        // Beamed pair (♫)
        if (strokePass) {
          c.strokeStyle = 'rgba(9, 11, 16, 0.85)';
          c.lineWidth = 2.6;
          c.beginPath();
          c.moveTo(-1.0, 0.8); c.lineTo(-1.0, -7.2); c.lineTo(5.6, -8.8); c.lineTo(5.6, -1.0);
          c.stroke();
          c.beginPath();
          c.ellipse(-3.2, 1.2, 2.5, 1.8, -0.35, 0, Math.PI * 2);
          c.ellipse(3.4, -0.4, 2.5, 1.8, -0.35, 0, Math.PI * 2);
          c.stroke();
        }
        c.fillStyle = fillCol;
        c.strokeStyle = fillCol;
        c.lineWidth = 1.45;
        c.beginPath();
        c.moveTo(-1.0, 0.8); c.lineTo(-1.0, -7.2); c.lineTo(5.6, -8.8); c.lineTo(5.6, -1.0);
        c.stroke();
        c.lineWidth = 2.2;
        c.beginPath();
        c.moveTo(-1.2, -7.0); c.lineTo(5.8, -8.6);
        c.stroke();
        c.beginPath();
        c.ellipse(-3.2, 1.2, 2.5, 1.8, -0.35, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.ellipse(3.4, -0.4, 2.5, 1.8, -0.35, 0, Math.PI * 2);
        c.fill();
      } else {
        // Single note (♩ or ♪)
        if (strokePass) {
          c.strokeStyle = 'rgba(9, 11, 16, 0.85)';
          c.lineWidth = 2.7;
          c.beginPath();
          c.moveTo(2.1, 0);
          c.lineTo(2.1, -8.8);
          if (kind === 1) c.quadraticCurveTo(6.2, -6.5, 4.8, -3.2);
          c.stroke();
          c.beginPath();
          c.ellipse(-0.5, 0.8, 2.9, 2.0, -0.4, 0, Math.PI * 2);
          c.stroke();
        }
        c.fillStyle = fillCol;
        c.strokeStyle = fillCol;
        c.lineWidth = 1.65;
        c.beginPath();
        c.moveTo(2.1, 0);
        c.lineTo(2.1, -8.8);
        if (kind === 1) c.quadraticCurveTo(6.2, -6.5, 4.8, -3.2);
        c.stroke();
        c.beginPath();
        c.ellipse(-0.5, 0.8, 2.9, 2.0, -0.4, 0, Math.PI * 2);
        c.fill();
      }
    };
    drawShape(!!outline);
  },

  drawNotes(c, notesObjs, viewBounds = null) {
    if (!notesObjs || !notesObjs.length || this._noteEmitters.size === 0) return;
    c.save();
    c.imageSmoothingEnabled = true;
    for (let i = 0; i < notesObjs.length; i++) {
      const o = notesObjs[i];
      if (!o || o.type !== 'notes') continue;
      const em = this._noteEmitters.get(o.id);
      if (!em || (!em.parts.length && (!o.fx || o.fx.enabled === false))) continue;

      const cfg = o.fx ? { ...NOTES_DEFAULTS, ...o.fx } : NOTES_DEFAULTS;
      const effOpacity = Math.max(0, Math.min(1, (o.opacity !== undefined ? o.opacity : 1) * (cfg.opacity !== undefined ? cfg.opacity : 0.92)));
      if (effOpacity <= 0.004) continue;

      const W = Math.max(6, +cfg.width || 28);
      const H = Math.max(12, +cfg.height || 44);
      const pad = Math.max(W, H) + Math.abs(cfg.wind || 0) + Math.abs(cfg.sway || 10) + 48;
      if (viewBounds && (o.x + pad < viewBounds.minX || o.x - pad > viewBounds.maxX || o.y + pad < viewBounds.minY || o.y - pad > viewBounds.maxY)) {
        continue;
      }

      const palette = [
        cfg.colorPrimary || NOTES_DEFAULTS.colorPrimary,
        cfg.colorSecondary || NOTES_DEFAULTS.colorSecondary,
        cfg.colorAccent || NOTES_DEFAULTS.colorAccent
      ];
      const tiltRad = (Number(cfg.tilt ?? 14) || 0) * Math.PI / 180;

      c.save();
      c.translate(o.x, o.y);
      if (o.rotation) c.rotate(o.rotation * Math.PI / 180);

      for (let j = 0; j < em.parts.length; j++) {
        const p = em.parts[j];
        const u = p.age / p.life;
        const fadeIn = u < 0.18 ? (u / 0.18) : 1;
        const fadeOut = u > 0.65 ? ((1 - u) / 0.35) : 1;
        const a = effOpacity * Math.max(0, Math.min(1, fadeIn * fadeOut));
        if (a <= 0.004) continue;

        const pop = u < 0.16 ? (0.45 + 0.55 * (u / 0.16)) : (1 + u * 0.12);
        const sc = p.scale * pop;
        const wob = Math.sin(p.age * 3.1 + p.seed) * tiltRad;
        c.save();
        c.globalAlpha = a;
        c.translate(p.x, p.y);
        if (wob) c.rotate(wob);
        c.scale(sc, sc);
        this._drawNoteGlyph(c, p.kind, palette[p.colorSlot % 3], cfg.outline !== false);
        c.restore();
      }
      c.restore();
    }
    c.restore();
  },

  // Рисуется в мировых координатах (камера уже применена)
  draw(c) {
    if (this._burstNotes.length) {
      c.save();
      c.imageSmoothingEnabled = true;
      for (let i = 0; i < this._burstNotes.length; i++) {
        const p = this._burstNotes[i];
        const u = p.age / p.life;
        if (u >= 1) continue;
        const fadeIn = u < 0.16 ? (u / 0.16) : 1;
        const fadeOut = u > 0.62 ? ((1 - u) / 0.38) : 1;
        const a = p.opacity * fadeIn * fadeOut;
        if (a <= 0.004) continue;
        const sc = p.scale * (u < 0.15 ? (0.5 + 0.5 * (u / 0.15)) : 1);
        const wob = Math.sin(p.age * 3.4 + p.seed) * ((p.tilt || 14) * Math.PI / 180);
        c.save();
        c.globalAlpha = a;
        c.translate(p.x, p.y);
        if (wob) c.rotate(wob);
        c.scale(sc, sc);
        this._drawNoteGlyph(c, p.kind, p.color, p.outline);
        c.restore();
      }
      c.restore();
    }
    if (!this.active.length) return;
    c.save();
    c.imageSmoothingEnabled = false;
    this.active.forEach(e => this._drawOne(c, e));
    c.restore();
  },

  _drawOne(c, e) {
    const { cfg, px, R } = e, snap = v => Math.floor(v / px) * px;
    const baseOp = e.opacity !== undefined ? e.opacity : (cfg.opacity !== undefined ? cfg.opacity : 1);
    if (baseOp <= 0.004) return;
    const cell = (x, y, s) => c.fillRect(snap(x), snap(y), s, s);

    // 1. Вспышка (пиксельный диск) + ударное кольцо
    if (cfg.flash > 0) {
      c.globalCompositeOperation = 'lighter';
      const F = 0.14;
      if (e.t < F) {
        const k = e.t / F, r = R * 0.5 * (0.55 + 0.45 * k), a = (1 - k) * cfg.flash * baseOp;
        for (let gy = -r; gy <= r; gy += px) for (let gx = -r; gx <= r; gx += px) {
          const d = Math.hypot(gx + px / 2, gy + px / 2); if (d > r) continue;
          const edge = d > r * 0.7;
          c.globalAlpha = Math.min(1, a * (edge ? 0.6 : 1));
          c.fillStyle = edge ? cfg.colorMid : cfg.colorCore;
          cell(e.x + gx, e.y + gy, px);
        }
      }
      const kr = e.t / 0.32;
      if (kr < 1) {
        const r = R * 1.05 * (1 - (1 - kr) * (1 - kr)), n = Math.ceil(Math.PI * 2 * r / px);
        c.globalAlpha = Math.min(1, (1 - kr) * 0.7 * cfg.flash * baseOp); c.fillStyle = cfg.colorCore;
        for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; cell(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, px); }
      }
    }

    // 2. Частицы: дым -> обломки -> огонь -> искры
    c.globalCompositeOperation = 'source-over';
    for (const kind of ['smoke', 'debris', 'fire', 'spark']) {
      for (const p of e.parts) {
        if (p.kind !== kind || e.t < p.delay || p.age >= p.life) continue;
        const u = p.age / p.life;
        let col, a = 1, s = p.size;
        if (kind === 'fire') { col = this._fireColor(e.stops, u); s = p.size * (1 - u * 0.55); a = u > 0.7 ? (1 - u) / 0.3 : 1; }
        else if (kind === 'spark') { col = cfg.colorCore; a = 1 - u; }
        else if (kind === 'debris') { col = cfg.debrisColor; a = u > 0.8 ? (1 - u) / 0.2 : 1; }
        else { col = '#4b5563'; s = p.size * (0.8 + u * 0.8); a = 0.5 * (1 - u) * Math.min(1, u * 6); }
        const sz = Math.max(1, Math.round(s)) * px;
        c.globalAlpha = Math.max(0, Math.min(1, a * baseOp)); c.fillStyle = col;
        cell(e.x + p.x - sz / 2, e.y + p.y - sz / 2, sz);
      }
    }
  }
};