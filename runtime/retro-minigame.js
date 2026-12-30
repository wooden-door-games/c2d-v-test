// retro-minigame.js
// Pre-2000s Bare Convex CRT Terminal Platformer (Manual Level Runtime)
// All random/procedural seed generation has been removed — levels are authored manually in CRT Level Editor.

(function () {
  const VIEW_W = 640;
  const VIEW_H = 480;
  const TILE = 32;

  // Crisp cube physics
  const PLAYER_W = 16;
  const PLAYER_H = 16;
  const RUN_SPEED = 188;
  const GRAVITY = 980;
  const JUMP_VY = -406; // Apex ~84px (~2.62 tiles)
  const MAX_FALL_VY = 560;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const uid = (p = 'crt') => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const SOUND_SLOTS = [
    { key: 'boot', label: 'Boot / Start' },
    { key: 'bootTick', label: 'Boot Reveal Tick' },
    { key: 'jump', label: 'Jump' },
    { key: 'land', label: 'Land' },
    { key: 'jumpPad', label: 'Jump Pad Bounce' },
    { key: 'crumble', label: 'Crumble Shake' },
    { key: 'crumbleBreak', label: 'Crumble Break' },
    { key: 'fanBoost', label: 'Fan Boost' },
    { key: 'swap', label: 'Phase Swap (A/B)' },
    { key: 'teleport', label: 'Teleporter Warp' },
    { key: 'checkpoint', label: 'Checkpoint' },
    { key: 'openSwitch', label: 'Door Switch' },
    { key: 'pizza', label: 'Pizza Pickup' },
    { key: 'alertCharge', label: 'Turret Charge' },
    { key: 'shoot', label: 'Turret Shot' },
    { key: 'hurt', label: 'Hurt / Damage' },
    { key: 'crusherWarn', label: 'Crusher Warning' },
    { key: 'crusherSlam', label: 'Crusher Slam' },
    { key: 'voidLose', label: 'Disk Overflow' },
    { key: 'win', label: 'Stage Clear / Win' },
    { key: 'click', label: 'UI Click / Exit' }
  ];

  function createEmptySoundMap() {
    const out = {};
    SOUND_SLOTS.forEach(s => { out[s.key] = null; });
    return out;
  }

  function createStarterLevel() {
    const lid = 'crt_lvl_stage1';
    return {
      id: lid,
      name: 'Stage 1',
      cols: 46,
      rows: 18,
      memoryMax: 16000,
      pizzaBuffPct: 20,
      damagePenaltyPct: 14,
      voidPenaltyPct: 12,
      moveCost: 0.85,
      jumpCost: 155,
      music: createDefaultLevelMusic(),
      objects: [
        // Main floor & platforms
        { id: 'obj_blk_start', type: 'block', tx: 1, ty: 13, tw: 10, th: 2 },
        { id: 'obj_sp_1', type: 'spawn', tx: 2, ty: 12 },
        { id: 'obj_blk_mid1', type: 'block', tx: 14, ty: 12, tw: 7, th: 2 },
        { id: 'obj_cr_1', type: 'crumble', tx: 11, ty: 13, tw: 3, th: 1, shakeSec: 0.56, respawnSec: 2.4 },
        { id: 'obj_jp_1', type: 'jumpPad', tx: 19, ty: 11, tw: 1, power: 560 },
        { id: 'obj_thin_1', type: 'thin', tx: 21, ty: 7, tw: 4, th: 1 },
        { id: 'obj_pz_1', type: 'pizza', tx: 22, ty: 6, restorePct: null },
        { id: 'obj_sw_1', type: 'gateSwitch', tx: 24, ty: 6, linkedGateIds: ['obj_gate_1'], label: 'OPEN' },
        { id: 'obj_cp_1', type: 'checkpoint', tx: 15, ty: 11 },
        // Lift crossing gap
        {
          id: 'obj_el_1', type: 'elevator', tw: 2, h: 12, speed: 80, loop: false, waitSec: 0.15,
          points: [{ x: 22 * TILE, y: 12 * TILE }, { x: 28 * TILE, y: 11 * TILE }]
        },
        // Hazard zone + patrol
        { id: 'obj_blk_pat', type: 'block', tx: 30, ty: 12, tw: 9, th: 2 },
        { id: 'obj_pat_1', type: 'patrol', x: 33 * TILE, y: 12 * TILE - 18, minX: 30 * TILE + 2, maxX: 38 * TILE - 18, speed: 80 },
        { id: 'obj_spk_1', type: 'spike', tx: 34, ty: 11, tw: 1, th: 1, orientation: 'up' },
        // Sealed exit chamber + linked door
        { id: 'obj_blk_topwall', type: 'block', tx: 39, ty: 0, tw: 1, th: 9 },
        { id: 'obj_gate_1', type: 'gate', tx: 39, ty: 9, tw: 1, th: 3, label: 'Vault Door' },
        { id: 'obj_blk_exit', type: 'block', tx: 39, ty: 12, tw: 6, th: 6 },
        { id: 'obj_blk_roof', type: 'block', tx: 39, ty: 8, tw: 6, th: 1 },
        { id: 'obj_blk_right', type: 'block', tx: 44, ty: 8, tw: 1, th: 5 },
        { id: 'obj_exit_1', type: 'exit', tx: 42, ty: 9, tw: 1, th: 3 }
      ]
    };
  }

  function createEmptyRetroLevel(name = 'New Stage') {
    const id = uid('crt_lvl');
    return {
      id,
      name,
      cols: 40,
      rows: 18,
      memoryMax: 16000,
      pizzaBuffPct: 20,
      damagePenaltyPct: 14,
      voidPenaltyPct: 12,
      moveCost: 0.85,
      jumpCost: 155,
      music: createDefaultLevelMusic(),
      objects: [
        { id: uid('obj'), type: 'block', tx: 2, ty: 12, tw: 8, th: 2 },
        { id: uid('obj'), type: 'spawn', tx: 3, ty: 11 },
        { id: uid('obj'), type: 'block', tx: 14, ty: 12, tw: 6, th: 2 },
        { id: uid('obj'), type: 'exit', tx: 18, ty: 9, tw: 1, th: 3 }
      ]
    };
  }

  function createDefaultRetroData() {
    const first = createStarterLevel();
    return {
      activeLevelId: first.id,
      sounds: createEmptySoundMap(),
      levels: [first]
    };
  }

  function ensureRetroData() {
    if (typeof Level === 'undefined' || !Level.data) return createDefaultRetroData();
    Level.data.minigame ||= { tickSoundId: null, tickVolume: 0.7, tickPitch: 1.0, trainCrash: { impactSoundId: null, ambientSoundId: null, derailSoundId: null } };
    const r = Level.data.minigame.retro;
    if (!r || typeof r !== 'object') {
      Level.data.minigame.retro = createDefaultRetroData();
      return Level.data.minigame.retro;
    }
    r.sounds = { ...createEmptySoundMap(), ...(r.sounds || {}) };
    if (!Array.isArray(r.levels) || r.levels.length === 0) {
      const def = createStarterLevel();
      r.levels = [def];
      r.activeLevelId = def.id;
    }
    r.levels.forEach((lvl, idx) => {
      if (!lvl.id) lvl.id = uid('crt_lvl');
      if (!lvl.name) lvl.name = `Stage ${idx + 1}`;
      lvl.cols = clamp(Math.round(Number(lvl.cols) || 40), 20, 220);
      lvl.rows = clamp(Math.round(Number(lvl.rows) || 18), 12, 60);
      lvl.memoryMax = Math.max(1000, Math.round(Number(lvl.memoryMax) || 16000));
      lvl.pizzaBuffPct = clamp(Number(lvl.pizzaBuffPct ?? 20), 1, 100);
      lvl.damagePenaltyPct = clamp(Number(lvl.damagePenaltyPct ?? 14), 0, 100);
      lvl.voidPenaltyPct = clamp(Number(lvl.voidPenaltyPct ?? 12), 0, 100);
      lvl.moveCost = Math.max(0, Number(lvl.moveCost ?? 0.85));
      lvl.jumpCost = Math.max(0, Number(lvl.jumpCost ?? 155));
      if (!lvl.music || typeof lvl.music !== 'object') {
        lvl.music = createDefaultLevelMusic();
      } else {
        Object.assign(lvl.music, normalizeLevelMusic(lvl.music));
      }
      if (!Array.isArray(lvl.objects)) lvl.objects = [];
    });
    if (!r.activeLevelId || !r.levels.some(l => l.id === r.activeLevelId)) {
      r.activeLevelId = r.levels[0].id;
    }
    return r;
  }

  function createDefaultLevelMusic() {
    return {
      trackId: '',
      volume: 0.7,
      loop: true,
      speakerFilter: true,
      lowCutHz: 260,
      muffleHz: 3200,
      drive: 0.25
    };
  }

  function normalizeLevelMusic(raw) {
    const def = createDefaultLevelMusic();
    if (!raw || typeof raw !== 'object') return def;
    return {
      trackId: typeof raw.trackId === 'string' ? raw.trackId : '',
      volume: Number.isFinite(Number(raw.volume)) ? clamp(Number(raw.volume), 0, 1) : def.volume,
      loop: raw.loop !== undefined ? Boolean(raw.loop) : def.loop,
      speakerFilter: raw.speakerFilter !== undefined ? Boolean(raw.speakerFilter) : def.speakerFilter,
      lowCutHz: Number.isFinite(Number(raw.lowCutHz)) ? clamp(Math.round(Number(raw.lowCutHz)), 20, 1200) : def.lowCutHz,
      muffleHz: Number.isFinite(Number(raw.muffleHz)) ? clamp(Math.round(Number(raw.muffleHz)), 800, 16000) : def.muffleHz,
      drive: Number.isFinite(Number(raw.drive)) ? clamp(Number(raw.drive), 0, 1) : def.drive
    };
  }

  function makeDriveCurve(amount) {
    const samples = 256;
    const curve = new Float32Array(samples);
    const k = Math.max(0, Math.min(1, Number(amount) || 0));
    if (k <= 0.001) {
      for (let i = 0; i < samples; i++) curve[i] = (i * 2) / (samples - 1) - 1;
      return curve;
    }
    const drive = 1 + k * 5.2;
    const norm = Math.tanh(drive);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(x * drive) / norm;
    }
    return curve;
  }

  const StageMusic = {
    _el: null,
    _src: null,
    _hp: null,
    _peak: null,
    _lp: null,
    _shaper: null,
    _gain: null,
    _ctx: null,
    _activeTrackId: '',
    _activeUrl: '',
    _activeCfg: null,
    _isPreview: false,
    _stopTimer: null,
    _playToken: 0,

    _ensureGraph() {
      try {
        if (!this._ctx) {
          SFX.getBus?.();
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return false;
          this._ctx = (SFX.ctx && SFX.ctx.state !== 'closed') ? SFX.ctx : new AC();
        }
        if (this._ctx.state === 'suspended') {
          this._ctx.resume().catch(() => {});
        }
        if (!this._el) {
          const el = new Audio();
          el.crossOrigin = 'anonymous';
          el.preload = 'auto';
          el.loop = true;
          const src = this._ctx.createMediaElementSource(el);
          const hp = this._ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 260;
          hp.Q.value = 0.7;

          const peak = this._ctx.createBiquadFilter();
          peak.type = 'peaking';
          peak.frequency.value = 1100;
          peak.Q.value = 1.2;
          peak.gain.value = 4.0;

          const lp = this._ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 3200;
          lp.Q.value = 0.9;

          const shaper = this._ctx.createWaveShaper();
          shaper.oversample = '2x';
          shaper.curve = makeDriveCurve(0.25);

          const gain = this._ctx.createGain();
          gain.gain.value = 0.0;

          src.connect(hp);
          hp.connect(peak);
          peak.connect(lp);
          lp.connect(shaper);
          shaper.connect(gain);
          gain.connect(this._ctx.destination);

          this._el = el;
          this._src = src;
          this._hp = hp;
          this._peak = peak;
          this._lp = lp;
          this._shaper = shaper;
          this._gain = gain;
        }
        return true;
      } catch (_) {
        return false;
      }
    },

    findTrack(trackId) {
      const needle = String(trackId || '').trim();
      if (!needle || typeof Level === 'undefined') return null;
      const list = Array.isArray(Level.data?.soundtracksSettings?.tracks) ? Level.data.soundtracksSettings.tracks : [];
      return list.find(t => t && (t.id === needle || t.name === needle || t.fileName === needle)) || null;
    },

    async resolveUrl(track) {
      if (!track || !track.fileName) return '';
      const enc = encodeURIComponent(track.fileName);
      if (typeof ScriptEngine !== 'undefined' && typeof ScriptEngine.warmSoundtracksUrl === 'function') {
        const base = await ScriptEngine.warmSoundtracksUrl();
        if (base) return `${base}/${enc}`;
      }
      if (typeof window !== 'undefined' && window.electronAPI && typeof window.electronAPI.getSoundtracksUrl === 'function') {
        const dir = (typeof Level !== 'undefined' && typeof Level.data?.soundtracksSettings?.folderPath === 'string')
          ? Level.data.soundtracksSettings.folderPath.trim()
          : '';
        try {
          const res = await window.electronAPI.getSoundtracksUrl(dir || '');
          if (res?.success && res.baseUrl) return `${res.baseUrl}/${enc}`;
        } catch (_) {}
      }
      return `./soundtracks/${enc}`;
    },

    _musicMultiplier() {
      if (this._isPreview) return 1.0;
      if (typeof GameMenu !== 'undefined' && typeof GameMenu.getVolumes === 'function') {
        return GameMenu.getVolumes().music;
      }
      return 1.0;
    },

    applySettings(musicCfg) {
      const cfg = normalizeLevelMusic(musicCfg || this._activeCfg);
      this._activeCfg = cfg;
      if (!this._el || !this._hp || !this._peak || !this._lp || !this._shaper || !this._gain || !this._ctx) return;
      const now = this._ctx.currentTime;
      const fx = Boolean(cfg.speakerFilter);
      try {
        this._el.loop = Boolean(cfg.loop);
        this._hp.frequency.setTargetAtTime(fx ? cfg.lowCutHz : 20, now, 0.03);
        this._peak.gain.setTargetAtTime(fx ? 4.0 : 0.0, now, 0.03);
        this._lp.frequency.setTargetAtTime(fx ? cfg.muffleHz : 20000, now, 0.03);
        this._shaper.curve = makeDriveCurve(fx ? cfg.drive : 0);
        const targetGain = Math.max(0, Math.min(1, cfg.volume * this._musicMultiplier()));
        this._gain.gain.setTargetAtTime(targetGain, now, 0.04);
      } catch (_) {}
    },

    applyLiveVolume() {
      if (!this._activeCfg || !this._gain || !this._ctx) return;
      try {
        const targetGain = Math.max(0, Math.min(1, this._activeCfg.volume * this._musicMultiplier()));
        this._gain.gain.setTargetAtTime(targetGain, this._ctx.currentTime, 0.04);
      } catch (_) {}
    },

    isPlaying(trackId = null) {
      if (!this._el || this._el.paused) return false;
      if (trackId && this._activeTrackId !== trackId) return false;
      return true;
    },

    async play(musicCfg, isPreview = false) {
      const cfg = normalizeLevelMusic(musicCfg);
      if (this._stopTimer) {
        clearTimeout(this._stopTimer);
        this._stopTimer = null;
      }
      if (!cfg.trackId) {
        this.stop(120);
        return false;
      }
      const track = this.findTrack(cfg.trackId);
      if (!track) {
        this.stop(120);
        return false;
      }
      const tok = ++this._playToken;
      this._isPreview = Boolean(isPreview);
      if (!this._ensureGraph()) return false;

      // Already playing this exact track? Just smoothly apply updated sliders
      if (this._activeTrackId === track.id && !this._el.paused && this._activeUrl) {
        this.applySettings(cfg);
        return true;
      }

      const url = await this.resolveUrl(track);
      if (tok !== this._playToken || !url) return false;

      this._activeTrackId = track.id;
      this._activeUrl = url;
      this._activeCfg = cfg;
      try {
        this._el.src = url;
        this._el.currentTime = 0;
        this._el.loop = Boolean(cfg.loop);
        this.applySettings(cfg);
        await this._el.play();
        return true;
      } catch (_) {
        return false;
      }
    },

    stop(fadeMs = 180) {
      this._playToken++;
      if (this._stopTimer) {
        clearTimeout(this._stopTimer);
        this._stopTimer = null;
      }
      if (!this._el) {
        this._activeTrackId = '';
        this._activeUrl = '';
        return;
      }
      const finalize = () => {
        try {
          this._el.pause();
          this._el.currentTime = 0;
        } catch (_) {}
        this._activeTrackId = '';
        this._activeUrl = '';
      };
      if (fadeMs <= 0 || !this._gain || !this._ctx || this._el.paused) {
        try { if (this._gain && this._ctx) this._gain.gain.setValueAtTime(0, this._ctx.currentTime); } catch (_) {}
        finalize();
        return;
      }
      try {
        const now = this._ctx.currentTime;
        this._gain.gain.setTargetAtTime(0, now, Math.max(0.02, fadeMs / 3500));
      } catch (_) {}
      this._stopTimer = setTimeout(() => {
        this._stopTimer = null;
        finalize();
      }, fadeMs);
    }
  };

  // Aged Pre-2000s Lo-Fi Distorted Speaker Audio Chain + Custom Audio Overrides
  const SFX = {
    ctx: null,
    bus: null,
    unlock() {
      this.getBus();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    },
    getBus() {
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          this.ctx = new AC();

          const preGain = this.ctx.createGain();
          preGain.gain.value = 3.2;

          const shaper = this.ctx.createWaveShaper();
          const curve = new Float32Array(256);
          for (let i = 0; i < 256; i++) {
            const x = (i * 2) / 256 - 1;
            curve[i] = Math.tanh(x * 2.6) * 0.85 + Math.sin(x * 9) * 0.04;
          }
          shaper.curve = curve;

          const hp = this.ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.value = 280;

          const nasal = this.ctx.createBiquadFilter();
          nasal.type = 'peaking';
          nasal.frequency.value = 1150;
          nasal.Q.value = 1.6;
          nasal.gain.value = 5.5;

          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.value = 2800;
          lp.Q.value = 1.1;

          const master = this.ctx.createGain();
          master.gain.value = 0.34;

          preGain.connect(shaper);
          shaper.connect(hp);
          hp.connect(nasal);
          nasal.connect(lp);
          lp.connect(master);
          master.connect(this.ctx.destination);
          this.bus = preGain;
        }
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return this.bus;
      } catch (_) {
        return null;
      }
    },
    _howlCache: new Map(),
    _playCustomById(audioId) {
      if (!audioId || typeof Howl === 'undefined' || typeof Level === 'undefined') return false;
      const asset = (Level.data?.audio || []).find(a => a.id === audioId);
      if (!asset?.dataUrl) return false;
      try {
        let entry = this._howlCache.get(audioId);
        if (!entry || entry.src !== asset.dataUrl) {
          if (entry?.howl) { try { entry.howl.unload(); } catch (_) {} }
          const sfxMul = (typeof GameMenu !== 'undefined' && GameMenu.getAudioVolumeMultiplier)
            ? GameMenu.getAudioVolumeMultiplier('__builtin_sfx__') : 1;
          const howl = new Howl({
            src: [asset.dataUrl],
            volume: Math.max(0, Math.min(1, (asset.volume ?? 1) * sfxMul)),
            rate: Math.max(0.25, Math.min(2.5, asset.playbackRate || 1))
          });
          entry = { src: asset.dataUrl, howl };
          this._howlCache.set(audioId, entry);
        } else {
          const sfxMul = (typeof GameMenu !== 'undefined' && GameMenu.getAudioVolumeMultiplier)
            ? GameMenu.getAudioVolumeMultiplier('__builtin_sfx__') : 1;
          entry.howl.volume(Math.max(0, Math.min(1, (asset.volume ?? 1) * sfxMul)));
          entry.howl.rate(Math.max(0.25, Math.min(2.5, asset.playbackRate || 1)));
        }
        entry.howl.play();
        return true;
      } catch (_) {
        return false;
      }
    },
    _tryCustom(slotKey) {
      const id = Level.data?.minigame?.retro?.sounds?.[slotKey];
      if (!id) return false;
      return this._playCustomById(id);
    },
    clearCache() {
      this._howlCache.forEach(e => { try { e.howl.unload(); } catch (_) {} });
      this._howlCache.clear();
    },
    tone(freq, dur, type = 'square', vol = 0.14, slideTo = null) {
      try {
        const bus = this.getBus();
        const ctx = this.ctx;
        if (!bus || !ctx) return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const drift = 1 + (Math.random() - 0.5) * 0.02;
        osc.type = type;
        osc.frequency.setValueAtTime(freq * drift, now);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(35, slideTo * drift), now + dur);
        const sfxMul = (typeof GameMenu !== 'undefined' && GameMenu.getAudioVolumeMultiplier)
          ? GameMenu.getAudioVolumeMultiplier('__builtin_sfx__') : 1;
        const effVol = Math.max(0.0001, vol * sfxMul);
        gain.gain.setValueAtTime(effVol, now);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + dur);
        osc.connect(gain);
        gain.connect(bus);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      } catch (_) {}
    },
    noise(dur = 0.08, vol = 0.12, center = 1350) {
      try {
        const bus = this.getBus();
        const ctx = this.ctx;
        if (!bus || !ctx) return;
        const len = Math.max(64, Math.floor(ctx.sampleRate * dur));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let hold = 0;
        for (let i = 0; i < len; i++) {
          if (i % 5 === 0) hold = Math.random() * 2 - 1;
          data[i] = hold;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = center;
        bp.Q.value = 1.4;
        const gain = ctx.createGain();
        const now = ctx.currentTime;
        const sfxMul = (typeof GameMenu !== 'undefined' && GameMenu.getAudioVolumeMultiplier)
          ? GameMenu.getAudioVolumeMultiplier('__builtin_sfx__') : 1;
        const effVol = Math.max(0.0001, vol * sfxMul);
        gain.gain.setValueAtTime(effVol, now);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + dur);
        src.connect(bp);
        bp.connect(gain);
        gain.connect(bus);
        src.start(now);
      } catch (_) {}
    },
    _playSynth(slotKey, arg) {
      switch (slotKey) {
        case 'boot':
          this.tone(92, 0.22, 'sawtooth', 0.18, 210);
          this.noise(0.16, 0.14, 980);
          setTimeout(() => this.tone(440, 0.07, 'square', 0.14, 660), 140);
          break;
        case 'bootTick':
          this.tone(arg || 680, 0.028, 'square', 0.09);
          this.noise(0.024, 0.07, 1950);
          break;
        case 'jump':
          this.tone(220, 0.09, 'square', 0.15, 470);
          break;
        case 'land':
          this.tone(110, 0.045, 'triangle', 0.12, 60);
          this.noise(0.03, 0.07, 650);
          break;
        case 'jumpPad':
          this.tone(180, 0.16, 'triangle', 0.18, 720);
          setTimeout(() => this.tone(540, 0.09, 'square', 0.13, 880), 45);
          break;
        case 'crumble':
          this.tone(145, 0.08, 'sawtooth', 0.15, 78);
          this.noise(0.06, 0.11, 820);
          break;
        case 'crumbleBreak':
          this.noise(0.11, 0.16, 620);
          this.tone(95, 0.09, 'square', 0.14, 48);
          break;
        case 'fanBoost':
          this.noise(0.08, 0.08, 920);
          this.tone(185, 0.08, 'triangle', 0.07, 250);
          break;
        case 'swap':
          this.tone(380, 0.05, 'square', 0.16);
          setTimeout(() => this.tone(570, 0.06, 'square', 0.16), 45);
          break;
        case 'teleport':
          this.tone(860, 0.08, 'sawtooth', 0.15, 220);
          setTimeout(() => this.tone(310, 0.10, 'square', 0.15, 920), 65);
          break;
        case 'checkpoint':
          this.tone(520, 0.05, 'square', 0.12);
          setTimeout(() => this.tone(780, 0.07, 'square', 0.12), 50);
          break;
        case 'openSwitch':
          this.tone(310, 0.06, 'square', 0.18);
          setTimeout(() => this.tone(495, 0.08, 'square', 0.18), 58);
          setTimeout(() => this.tone(740, 0.12, 'sawtooth', 0.17), 120);
          break;
        case 'pizza':
          this.tone(540, 0.065, 'square', 0.17);
          setTimeout(() => this.tone(820, 0.12, 'square', 0.17), 65);
          break;
        case 'alertCharge':
          this.tone(660, 0.08, 'sawtooth', 0.14, 990);
          break;
        case 'shoot':
          this.tone(470, 0.08, 'sawtooth', 0.15, 140);
          this.noise(0.045, 0.11, 1850);
          break;
        case 'hurt':
          this.tone(150, 0.15, 'sawtooth', 0.24, 52);
          this.noise(0.13, 0.18, 860);
          setTimeout(() => this.tone(92, 0.16, 'square', 0.20, 42), 70);
          break;
        case 'crusherWarn': {
          const k = clamp(Number(arg ?? 0.8), 0.05, 1);
          this.tone(108, 0.22, 'sawtooth', 0.12 * k, 72);
          this.noise(0.18, 0.09 * k, 460);
          break;
        }
        case 'crusherSlam': {
          const k = clamp(Number(arg ?? 1), 0.05, 1);
          this.tone(98, 0.34, 'sawtooth', 0.36 * k, 24);
          this.tone(62, 0.42, 'triangle', 0.42 * k, 22);
          this.noise(0.28, 0.36 * k, 420);
          this.noise(0.14, 0.28 * k, 1650);
          setTimeout(() => {
            this.tone(54, 0.22, 'square', 0.18 * k, 24);
            this.noise(0.16, 0.16 * k, 280);
          }, 55);
          break;
        }
        case 'voidLose':
          this.tone(165, 0.34, 'sawtooth', 0.24, 40);
          this.noise(0.28, 0.19, 640);
          break;
        case 'win':
          [523, 659, 784, 1046].forEach((f, idx) => {
            setTimeout(() => this.tone(f, idx === 3 ? 0.22 : 0.08, 'square', 0.18), idx * 75);
          });
          break;
        case 'click':
          this.tone(490, 0.035, 'square', 0.14);
          break;
      }
    },
    play(slotKey, arg) {
      if (this._tryCustom(slotKey)) return;
      this._playSynth(slotKey, arg);
    },
    preview(slotKey, customAudioId = null) {
      this.unlock();
      if (customAudioId && this._playCustomById(customAudioId)) return;
      if (!customAudioId) {
        const cur = Level.data?.minigame?.retro?.sounds?.[slotKey];
        if (cur && this._playCustomById(cur)) return;
      }
      this._playSynth(slotKey);
    },
    boot() { this.play('boot'); },
    bootTick(pitch = 680) { this.play('bootTick', pitch); },
    jump() { this.play('jump'); },
    land() { this.play('land'); },
    jumpPad() { this.play('jumpPad'); },
    crumble() { this.play('crumble'); },
    crumbleBreak() { this.play('crumbleBreak'); },
    fanBoost() { this.play('fanBoost'); },
    swap() { this.play('swap'); },
    teleport() { this.play('teleport'); },
    checkpoint() { this.play('checkpoint'); },
    openSwitch() { this.play('openSwitch'); },
    pizza() { this.play('pizza'); },
    alertCharge() { this.play('alertCharge'); },
    shoot() { this.play('shoot'); },
    hurt() { this.play('hurt'); },
    crusherWarn(intensity = 1) { if (intensity > 0.04) this.play('crusherWarn', intensity); },
    crusherSlam(intensity = 1) { if (intensity > 0.04) this.play('crusherSlam', intensity); },
    voidLose() { this.play('voidLose'); },
    win() { this.play('win'); },
    click() { this.play('click'); }
  };

  // Compile an editor level object into the runtime simulation struct
  function compileLevel(def) {
    const src = def || createStarterLevel();
    const cols = clamp(Math.round(Number(src.cols) || 40), 20, 220);
    const rows = clamp(Math.round(Number(src.rows) || 18), 12, 60);
    const grid = Array.from({ length: rows }, () => new Uint8Array(cols));
    const crumbleMeta = new Map();
    const conveyorMeta = new Map();
    const spikeMeta = new Map();
    const elevators = [];
    const movingSpikes = [];
    const fans = [];
    const gates = [];
    const switches = [];
    const patrols = [];
    const sentinels = [];
    const pizzas = [];
    const checkpoints = [];
    const jumpPads = [];
    const teleporters = [];
    const lasers = [];
    const sawBlades = [];
    const boostOrbs = [];
    const gravPads = [];
    const crushers = [];
    const keycards = [];
    const robotHives = [];
    let spawn = { tx: 2, ty: Math.max(1, rows - 5) };
    let exit = { tx: Math.max(4, cols - 4), topRow: Math.max(1, rows - 7), botRow: Math.max(3, rows - 5) };

    const objs = Array.isArray(src.objects) ? src.objects : [];
    const setTile = (c, r, t) => {
      if (r >= 0 && r < rows && c >= 0 && c < cols) grid[r][c] = t;
    };

    for (const o of objs) {
      if (!o || !o.type) continue;
      const tx = Math.round(Number(o.tx) || 0);
      const ty = Math.round(Number(o.ty) || 0);
      const tw = Math.max(1, Math.round(Number(o.tw) || 1));
      const th = Math.max(1, Math.round(Number(o.th) || 1));

      if (o.type === 'block') {
        for (let r = ty; r < ty + th; r++) for (let c = tx; c < tx + tw; c++) setTile(c, r, 1);
      } else if (o.type === 'iceBlock') {
        for (let r = ty; r < ty + th; r++) for (let c = tx; c < tx + tw; c++) setTile(c, r, 10);
      } else if (o.type === 'thin') {
        for (let c = tx; c < tx + tw; c++) setTile(c, ty, 2);
      } else if (o.type === 'crumble') {
        const shakeSec = Math.max(0.1, Number(o.shakeSec ?? 0.56));
        const respawnSec = Math.max(0.3, Number(o.respawnSec ?? 2.4));
        for (let c = tx; c < tx + tw; c++) {
          setTile(c, ty, 3);
          crumbleMeta.set(`${c},${ty}`, { shakeSec, respawnSec });
        }
      } else if (o.type === 'conveyor') {
        const dir = Number(o.dir) < 0 ? -1 : 1;
        const speed = Math.max(10, Number(o.speed ?? 94));
        for (let c = tx; c < tx + tw; c++) {
          setTile(c, ty, dir > 0 ? 8 : 9);
          conveyorMeta.set(`${c},${ty}`, dir * speed);
        }
      } else if (o.type === 'spike') {
        const t = o.orientation === 'down' ? 7 : 4;
        const instantKill = !!o.instantKill;
        for (let c = tx; c < tx + tw; c++) {
          setTile(c, ty, t);
          if (instantKill) spikeMeta.set(`${c},${ty}`, { instantKill: true });
        }
      } else if (o.type === 'phaseBlock') {
        const t = Number(o.phase) === 1 ? 6 : 5;
        for (let r = ty; r < ty + th; r++) for (let c = tx; c < tx + tw; c++) setTile(c, r, t);
      } else if (o.type === 'fan') {
        fans.push({
          id: o.id,
          tx, ty,
          dir: ['up', 'down', 'left', 'right'].includes(o.dir) ? o.dir : 'up',
          range: Math.max(1, Number(o.range ?? 6)),
          power: Math.max(30, Number(o.power ?? 265))
        });
      } else if (o.type === 'elevator') {
        const pts = (Array.isArray(o.points) && o.points.length >= 2)
          ? o.points.map(p => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
          : [{ x: Number(o.ax ?? o.x ?? 0), y: Number(o.ay ?? o.y ?? 0) }, { x: Number(o.bx ?? (Number(o.ax ?? 0) + 128)), y: Number(o.by ?? o.ay ?? 0) }];
        elevators.push({
          id: o.id || uid('el'),
          x: pts[0].x,
          y: pts[0].y,
          w: Math.max(24, Math.round(Number(o.w ?? (tw * TILE)))),
          h: Math.max(8, Math.round(Number(o.h ?? 12))),
          points: pts,
          segIdx: 0,
          segDir: 1,
          segProgress: 0,
          loop: !!o.loop,
          waitSec: Math.max(0, Number(o.waitSec ?? 0.15)),
          waitTimer: 0,
          speed: Math.max(10, Number(o.speed ?? 84)),
          dx: 0, dy: 0
        });
      } else if (o.type === 'movingSpike') {
        const pts = (Array.isArray(o.points) && o.points.length >= 2)
          ? o.points.map(p => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }))
          : [{ x: Number(o.ax ?? o.x ?? 0), y: Number(o.ay ?? o.y ?? 0) }, { x: Number(o.bx ?? (Number(o.ax ?? 0) + 96)), y: Number(o.by ?? o.ay ?? 0) }];
        movingSpikes.push({
          id: o.id || uid('ms'),
          x: pts[0].x,
          y: pts[0].y,
          w: Math.max(16, Math.round(Number(o.w ?? 24))),
          h: Math.max(12, Math.round(Number(o.h ?? 16))),
          points: pts,
          segIdx: 0,
          segDir: 1,
          segProgress: 0,
          loop: !!o.loop,
          waitSec: Math.max(0, Number(o.waitSec ?? 0)),
          waitTimer: 0,
          speed: Math.max(10, Number(o.speed ?? 74)),
          instantKill: !!o.instantKill
        });
      } else if (o.type === 'gate') {
        gates.push({
          id: o.id,
          label: o.label || 'Door',
          col: tx,
          widthTiles: tw,
          topRow: ty,
          botRow: ty + th - 1,
          reqIds: [], // populated from gateSwitches below
          open: false,
          anim: 0
        });
      } else if (o.type === 'gateSwitch') {
        switches.push({
          id: o.id,
          kind: 'gate',
          tx, ty,
          linkedGateIds: Array.isArray(o.linkedGateIds) ? o.linkedGateIds.slice() : [],
          activated: false,
          label: o.label || 'OPEN'
        });
      } else if (o.type === 'swapSwitch') {
        switches.push({
          id: o.id,
          kind: 'swap',
          tx, ty,
          cooldown: 0,
          inside: false,
          label: 'A/B'
        });
      } else if (o.type === 'patrol') {
        const px = Number(o.x ?? (tx * TILE));
        const py = Number(o.y ?? (ty * TILE + TILE - 18));
        const minX = Number(o.minX ?? (px - 64));
        const maxX = Number(o.maxX ?? (px + 64));
        patrols.push({
          id: o.id,
          x: clamp(px, Math.min(minX, maxX), Math.max(minX, maxX)),
          y: py,
          w: 18, h: 18,
          minX: Math.min(minX, maxX),
          maxX: Math.max(minX, maxX),
          vx: Math.max(15, Number(o.speed ?? 82))
        });
      } else if (o.type === 'sentinel') {
        const rawDir = Number(o.dir);
        sentinels.push({
          id: o.id,
          x: tx * TILE + 5,
          y: ty * TILE + (TILE - 22),
          w: 22, h: 22,
          dir: (rawDir === -1 || rawDir === 1 || rawDir === 0) ? rawDir : -1,
          cooldown: Math.max(0.3, Number(o.cooldown ?? 1.35)),
          baseCooldown: Math.max(0.3, Number(o.cooldown ?? 1.35)),
          charge: 0,
          range: Math.max(64, Number(o.range ?? 290)),
          burst: clamp(Math.round(Number(o.burst ?? 1)), 1, 5)
        });
      } else if (o.type === 'pizza') {
        pizzas.push({
          id: o.id,
          tx, ty,
          restorePct: (o.restorePct !== null && o.restorePct !== undefined && o.restorePct !== '') ? clamp(Number(o.restorePct), 1, 100) : null,
          collected: false,
          bob: Math.random() * Math.PI * 2
        });
      } else if (o.type === 'checkpoint') {
        checkpoints.push({ id: o.id, tx, ty, activated: false });
      } else if (o.type === 'jumpPad') {
        jumpPads.push({
          id: o.id,
          tx, ty, tw,
          power: Math.max(200, Number(o.power ?? 560)),
          bounceAnim: 0
        });
      } else if (o.type === 'teleporter') {
        teleporters.push({
          id: o.id,
          tx, ty,
          targetId: o.targetId || null,
          color: o.color || '#38bdf8',
          cooldown: 0
        });
      } else if (o.type === 'laserGate') {
        lasers.push({
          id: o.id,
          tx, ty,
          orientation: o.orientation === 'h' ? 'h' : 'v',
          length: Math.max(1, Math.round(Number(o.length ?? th ?? 3))),
          onSec: Math.max(0.2, Number(o.onSec ?? 1.6)),
          offSec: Math.max(0.2, Number(o.offSec ?? 1.4)),
          phaseOffset: Number(o.phaseOffset ?? 0),
          active: true
        });
      } else if (o.type === 'sawBlade') {
        const radius = clamp(Number(o.radius ?? 14), 10, 28);
        const pts = (Array.isArray(o.points) && o.points.length >= 1)
          ? o.points.map(pt => ({ x: Number(pt.x) || 0, y: Number(pt.y) || 0 }))
          : [{ x: tx * TILE + (TILE * 0.5 - radius), y: ty * TILE + (TILE * 0.5 - radius) }];
        sawBlades.push({
          id: o.id,
          points: pts,
          x: pts[0].x,
          y: pts[0].y,
          w: radius * 2,
          h: radius * 2,
          radius,
          speed: Math.max(10, Number(o.speed ?? 88)),
          spinSpeed: Number(o.spinSpeed ?? 7),
          loop: !!o.loop,
          waitSec: Math.max(0, Number(o.waitSec ?? 0)),
          segIdx: 0,
          segDir: 1,
          segProgress: 0,
          waitTimer: 0,
          angle: 0
        });
      } else if (o.type === 'boostOrb') {
        boostOrbs.push({
          id: o.id,
          tx, ty,
          power: Math.max(200, Number(o.power ?? 460)),
          trigger: o.trigger === 'jump' ? 'jump' : 'auto',
          respawnSec: Math.max(0.2, Number(o.respawnSec ?? 1.1)),
          cooldown: 0,
          pulse: Math.random() * Math.PI * 2
        });
      } else if (o.type === 'gravPad') {
        gravPads.push({
          id: o.id,
          tx, ty,
          mode: (o.mode === 'up' || o.mode === 'down') ? o.mode : 'toggle',
          duration: Math.max(0, Number(o.duration ?? 0)),
          cooldown: 0
        });
      } else if (o.type === 'crusher') {
        const dropTiles = Math.max(1, Math.round(Number(o.dropTiles ?? 4)));
        crushers.push({
          id: o.id,
          tx, ty, tw, th,
          startY: ty * TILE,
          y: ty * TILE,
          maxY: (ty + dropTiles) * TILE,
          w: tw * TILE,
          h: th * TILE,
          downSpeed: Math.max(80, Number(o.downSpeed ?? 360)),
          upSpeed: Math.max(30, Number(o.upSpeed ?? 90)),
          delaySec: Math.max(0.2, Number(o.delaySec ?? 1.1)),
          phaseOffset: Math.max(0, Number(o.phaseOffset ?? 0)),
          state: 'wait', // 'wait' | 'telegraph' | 'slam' | 'hold' | 'retract'
          timer: Math.max(0.2, Number(o.delaySec ?? 1.1)) + Math.max(0, Number(o.phaseOffset ?? 0)),
          shakeX: 0,
          impactFlash: 0,
          _near: 0
        });
      } else if (o.type === 'keycard') {
        keycards.push({
          id: o.id,
          tx, ty,
          color: o.color || '#facc15',
          label: o.label || 'KEY',
          linkedGateIds: Array.isArray(o.linkedGateIds) ? [...o.linkedGateIds] : [],
          collected: false,
          bob: Math.random() * Math.PI * 2
        });
      } else if (o.type === 'robotHive') {
        robotHives.push({
          id: o.id,
          tx, ty,
          radius: Math.max(80, Number(o.radius ?? 260)),
          maxDrones: clamp(Math.round(Number(o.maxDrones ?? 3)), 1, 8),
          spawnInterval: Math.max(0.4, Number(o.spawnInterval ?? 1.6)),
          slowSpeed: Math.max(15, Number(o.slowSpeed ?? 52)),
          fastSpeed: Math.max(40, Number(o.fastSpeed ?? 160)),
          droneLife: Math.max(0, Number(o.droneLife ?? 8)),
          spawnTimer: 0.35,
          openAnim: 0,
          alert: false
        });
      } else if (o.type === 'spawn') {
        spawn = { tx: clamp(tx, 0, cols - 1), ty: clamp(ty, 0, Math.max(0, rows - 2)) };
      } else if (o.type === 'exit') {
        const safeTop = clamp(ty, 0, Math.max(0, rows - th));
        exit = { tx: clamp(tx, 0, cols - 1), topRow: safeTop, botRow: clamp(safeTop + th - 1, safeTop, rows - 1) };
      }
    }

    // Wire door switches & keycards -> gates (any switch/key linking to a gate adds itself to gate.reqIds)
    for (const sw of switches) {
      if (sw.kind !== 'gate') continue;
      for (const gid of (sw.linkedGateIds || [])) {
        const g = gates.find(gt => gt.id === gid);
        if (g && !g.reqIds.includes(sw.id)) g.reqIds.push(sw.id);
      }
    }
    for (const kc of keycards) {
      for (const gid of (kc.linkedGateIds || [])) {
        const g = gates.find(gt => gt.id === gid);
        if (g && !g.reqIds.includes(kc.id)) g.reqIds.push(kc.id);
      }
    }

    return {
      id: src.id,
      name: src.name || 'Stage',
      cols,
      rows,
      grid,
      crumbleMeta,
      conveyorMeta,
      spikeMeta,
      crumbleState: new Map(),
      elevators,
      movingSpikes,
      fans,
      gates,
      switches,
      patrols,
      sentinels,
      pizzas,
      checkpoints,
      jumpPads,
      teleporters,
      lasers,
      sawBlades,
      boostOrbs,
      gravPads,
      crushers,
      keycards,
      robotHives,
      drones: [],
      particles: [],
      projectiles: [],
      spawn,
      exit,
      memoryMax: Math.max(1000, Math.round(Number(src.memoryMax) || 16000)),
      pizzaBuffPct: clamp(Number(src.pizzaBuffPct ?? 20), 1, 100),
      damagePenaltyPct: clamp(Number(src.damagePenaltyPct ?? 14), 0, 100),
      voidPenaltyPct: clamp(Number(src.voidPenaltyPct ?? 12), 0, 100),
      moveCost: Math.max(0, Number(src.moveCost ?? 0.85)),
      jumpCost: Math.max(0, Number(src.jumpCost ?? 155))
    };
  }

  function stepWaypointEntity(ent, dt) {
    const pts = ent.points;
    if (!pts || pts.length < 2) return;
    if (ent.waitTimer > 0) {
      ent.waitTimer = Math.max(0, ent.waitTimer - dt);
      return;
    }
    const i0 = ent.segIdx;
    let i1 = i0 + ent.segDir;
    if (ent.loop) {
      i1 = (i0 + 1) % pts.length;
    } else if (i1 >= pts.length || i1 < 0) {
      ent.segDir *= -1;
      i1 = i0 + ent.segDir;
    }
    const a = pts[i0];
    const b = pts[i1];
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    if (dist < 0.5) {
      ent.segIdx = i1;
      ent.segProgress = 0;
      return;
    }
    ent.segProgress += (ent.speed * dt) / dist;
    if (ent.segProgress >= 1) {
      ent.segProgress = 0;
      ent.x = b.x;
      ent.y = b.y;
      ent.segIdx = i1;
      if (!ent.loop && (i1 === pts.length - 1 || i1 === 0)) {
        ent.segDir = i1 === pts.length - 1 ? -1 : 1;
      }
      if (ent.waitSec > 0) ent.waitTimer = ent.waitSec;
    } else {
      ent.x = a.x + (b.x - a.x) * ent.segProgress;
      ent.y = a.y + (b.y - a.y) * ent.segProgress;
    }
  }

  // WebGL Pre-2000s Convex CRT Tube Shader
  class CrtGlRenderer {
    constructor(canvas, srcCanvas) {
      this.canvas = canvas;
      this.srcCanvas = srcCanvas;
      this.gl = null;
      this.ok = false;
      this._initGL();
    }

    _initGL() {
      try {
        const gl = this.canvas.getContext('webgl', { alpha: false, antialias: false })
          || this.canvas.getContext('experimental-webgl', { alpha: false, antialias: false });
        if (!gl) return;

        const vsSrc = `
          attribute vec2 a_pos;
          varying vec2 v_uv;
          void main() {
            v_uv = a_pos * 0.5 + 0.5;
            gl_Position = vec4(a_pos, 0.0, 1.0);
          }
        `;
        const fsSrc = `
          precision mediump float;
          uniform sampler2D u_tex;
          uniform float u_time;
          uniform float u_glitch;
          varying vec2 v_uv;

          vec2 warpUv(vec2 uv) {
            vec2 c = uv * 2.0 - 1.0;
            float r2 = dot(c, c);
            c *= 0.84 * (1.0 + 0.22 * r2 + 0.04 * r2 * r2);
            return c * 0.5 + 0.5;
          }

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }

          void main() {
            vec2 uv = warpUv(v_uv);

            if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
              gl_FragColor = vec4(0.005, 0.006, 0.006, 1.0);
              return;
            }

            vec2 center = uv - 0.5;
            float rad2 = dot(center, center);

            float jitter = (hash(vec2(floor(uv.y * 120.0), floor(u_time * 24.0))) - 0.5) * u_glitch * 0.018;
            vec2 caShift = center * (0.003 + rad2 * 0.024) + vec2(jitter, 0.0);

            float r = texture2D(u_tex, clamp(uv + caShift, 0.0, 1.0)).r;
            float g = texture2D(u_tex, clamp(uv, 0.0, 1.0)).g;
            float b = texture2D(u_tex, clamp(uv - caShift, 0.0, 1.0)).b;
            vec3 col = vec3(r, g, b);

            col = col * 0.90 + vec3(0.013, 0.016, 0.014);

            float scan = sin(uv.y * 480.0 * 3.14159) * 0.5 + 0.5;
            col *= 0.84 + 0.16 * scan;

            float bandPos = fract(u_time * 0.14);
            float bandDist = abs(uv.y - bandPos);
            float humBand = exp(-bandDist * bandDist * 140.0);
            col += vec3(0.038, 0.052, 0.042) * humBand;

            float noise = (hash(uv * 512.0 + u_time * 17.0) - 0.5) * 0.035;
            col += noise;

            float vig = smoothstep(0.72, 0.22, rad2);
            float cornerShadow = smoothstep(0.0, 0.035, uv.x) * smoothstep(0.0, 0.035, 1.0 - uv.x)
                               * smoothstep(0.0, 0.035, uv.y) * smoothstep(0.0, 0.035, 1.0 - uv.y);
            col *= (0.36 + 0.64 * vig) * (0.48 + 0.52 * cornerShadow);

            float glare = exp(-dot(uv - vec2(0.24, 0.18), uv - vec2(0.24, 0.18)) * 7.5);
            col += vec3(0.028, 0.034, 0.032) * glare;

            gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
          }
        `;

        const compile = (type, src) => {
          const s = gl.createShader(type);
          gl.shaderSource(s, src);
          gl.compileShader(s);
          if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
          return s;
        };

        const vs = compile(gl.VERTEX_SHADER, vsSrc);
        const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
        if (!vs || !fs) return;

        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

        gl.useProgram(prog);

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        const loc = gl.getAttribLocation(prog, 'a_pos');
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        this.gl = gl;
        this.prog = prog;
        this.tex = tex;
        this.uTime = gl.getUniformLocation(prog, 'u_time');
        this.uGlitch = gl.getUniformLocation(prog, 'u_glitch');
        this.ok = true;
      } catch (_) {
        this.ok = false;
      }
    }

    present(timeSec, glitchAmount) {
      if (!this.ok || !this.gl) {
        const ctx2 = this.canvas.getContext('2d');
        if (ctx2) ctx2.drawImage(this.srcCanvas, 0, 0);
        return;
      }
      const gl = this.gl;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.srcCanvas);
      gl.uniform1f(this.uTime, timeSec);
      gl.uniform1f(this.uGlitch, glitchAmount);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  const RetroMinigameUI = {
    TILE,
    SOUND_SLOTS,
    SFX,
    StageMusic,
    createDefaultLevelMusic,
    normalizeLevelMusic,
    createEmptySoundMap,
    createStarterLevel,
    createEmptyRetroLevel,
    createDefaultRetroData,
    ensureRetroData,
    compileLevel,

    overlay: null,
    glCanvas: null,
    srcCanvas: null,
    ctx: null,
    crtRenderer: null,

    active: false,
    phase: 'idle',
    phaseTimer: 0,
    _resolver: null,
    _pendingOutcome: false,
    _session: 0,
    _raf: 0,
    _lastTs: 0,

    keys: { left: false, right: false, interact: false },
    _jumpQueued: 0,
    _interactPressed: false,

    lvl: null,
    _forcedLevelId: null,
    _singleLevelOnly: false,
    _playQueue: [],
    _playIndex: 0,
    player: null,
    safeSpawn: null,
    cameraX: 0,
    cameraY: 0,
    activePhase: 0,
    memoryUsed: 0,
    memoryMax: 16000,
    writingPulse: 0,
    glitchTimer: 0,
    screenShake: 0,
    invulnTimer: 0,
    bootLoadElapsed: 0,
    _lastBootTick: 0,
    _inFanSoundCooldown: 0,
    _runElapsed: 0,
    trailPoints: [],
    _trailDistAcc: 0,
    popups: [],
    _activeStageIndex: 1,

    // Co-op isolated per-player terminal sessions
    _terminalId: '__default__',
    _ownerPlayerId: null,
    _coopSessions: new Map(),
    _pendingOutros: new Set(),
    _confirmByPlayer: new Map(),
    _confirmEl: null,

    previewSound(slotKey, customAudioId = null) {
      SFX.preview(slotKey, customAudioId);
    },

    ensureDom() {
      if (this.overlay) return;
      const root = document.getElementById('viewport-wrap') || document.body;
      const ov = document.createElement('div');
      ov.id = 'retro-crt-overlay';
      ov.className = 'rcrt-overlay hidden';
      ov.innerHTML = `
        <div class="rcrt-stage">
          <canvas class="rcrt-canvas" width="${VIEW_W}" height="${VIEW_H}"></canvas>
          <div class="rcrt-corner-btns">
            <button type="button" class="rcrt-px-btn" id="rcrt-btn-restart" title="Restart [R]" aria-label="Restart">
              <svg viewBox="0 0 16 16" shape-rendering="crispEdges">
                <path fill="currentColor" d="M4 3h6v2H4zM3 5h2v5H3zM4 10h7v2H4zM10 8h2v2h-2zM9 1h2v5H9zM11 2h2v2h-2zM11 4h2v2h-2z"/>
              </svg>
            </button>
            <button type="button" class="rcrt-px-btn rcrt-px-exit" id="rcrt-btn-exit" title="Exit [ESC]" aria-label="Exit">
              <svg viewBox="0 0 16 16" shape-rendering="crispEdges">
                <path fill="currentColor" d="M3 3h2v2H3zM11 3h2v2h-2zM5 5h2v2H5zM9 5h2v2H9zM7 7h2v2H7zM5 9h2v2H5zM9 9h2v2H9zM3 11h2v2H3zM11 11h2v2h-2z"/>
              </svg>
            </button>
          </div>
          <div class="rcrt-shutter-top"></div>
          <div class="rcrt-shutter-bottom"></div>
          <div class="rcrt-split-bar-top"></div>
          <div class="rcrt-split-bar-bottom"></div>
          <div class="rcrt-touch-controls hidden" aria-label="Сенсорное управление">
            <div class="rcrt-tc-left">
              <button type="button" class="rcrt-tc-btn" data-rcrt-key="left" aria-label="Влево">◀</button>
              <button type="button" class="rcrt-tc-btn" data-rcrt-key="right" aria-label="Вправо">▶</button>
            </div>
            <div class="rcrt-tc-right">
              <button type="button" class="rcrt-tc-btn rcrt-tc-jump" data-rcrt-key="jump" aria-label="Прыжок">▲</button>
            </div>
          </div>
        </div>
      `;
      root.appendChild(ov);

      this.overlay = ov;
      this.glCanvas = ov.querySelector('.rcrt-canvas');

      this.srcCanvas = document.createElement('canvas');
      this.srcCanvas.width = VIEW_W;
      this.srcCanvas.height = VIEW_H;
      this.ctx = this.srcCanvas.getContext('2d');
      this.ctx.imageSmoothingEnabled = false;

      this.crtRenderer = new CrtGlRenderer(this.glCanvas, this.srcCanvas);

      ov.querySelector('#rcrt-btn-restart').onclick = () => { SFX.unlock(); this.restartRun(); };
      ov.querySelector('#rcrt-btn-exit').onclick = () => { SFX.unlock(); this.exitWithFailure(); };

      const tcWrap = ov.querySelector('.rcrt-touch-controls');
      const isTouch = (typeof Viewport !== 'undefined' && Viewport._isTouchDevice?.())
        || (typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || 'ontouchstart' in window));
      if (tcWrap && isTouch) {
        tcWrap.classList.remove('hidden');
      }
      if (tcWrap) {
        tcWrap.querySelectorAll('[data-rcrt-key]').forEach(btn => {
          const action = btn.dataset.rcrtKey;
          let activePid = null;
          const setDown = (down) => {
            if (!this.active || this.phase !== 'playing') return;
            if (action === 'left') this.keys.left = down;
            else if (action === 'right') this.keys.right = down;
            else if (action === 'interact') {
              this.keys.interact = down;
              if (down) this._interactPressed = true;
            } else if (action === 'jump' && down) {
              this._jumpQueued = 0.12;
            }
          };
          btn.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            SFX.unlock();
            if (activePid !== null) return;
            activePid = e.pointerId;
            try { btn.setPointerCapture(e.pointerId); } catch (_) {}
            btn.classList.add('is-pressed');
            setDown(true);
          });
          const end = (e) => {
            if (activePid !== null && e.pointerId !== activePid) return;
            activePid = null;
            btn.classList.remove('is-pressed');
            if (action !== 'jump') setDown(false);
          };
          btn.addEventListener('pointerup', end);
          btn.addEventListener('pointercancel', end);
          btn.addEventListener('lostpointercapture', end);
        });
      }

      this._bindKeyListeners();
    },

    _bindKeyListeners() {
      if (this._keysBound) return;
      this._keysBound = true;

      const ruMap = { ц: 'w', ф: 'a', в: 'd', у: 'e', к: 'r' };
      const mapKey = (e) => {
        if (e.code === 'ArrowLeft' || e.code === 'KeyA') return 'left';
        if (e.code === 'ArrowRight' || e.code === 'KeyD') return 'right';
        if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') return 'jump';
        if (e.code === 'KeyE') return 'interact';
        if (e.code === 'KeyR') return 'restart';
        const k = ruMap[(e.key || '').toLowerCase()];
        if (k === 'a') return 'left';
        if (k === 'd') return 'right';
        if (k === 'w') return 'jump';
        if (k === 'e') return 'interact';
        if (k === 'r') return 'restart';
        return null;
      };

      window.addEventListener('keydown', (e) => {
        if (!this.active) {
          if (e.key === 'Escape' && this._getActiveConfirm()) {
            e.preventDefault();
            e.stopPropagation();
            this._resolveConfirmFor(this._currentPlayerId(), false);
          }
          return;
        }
        SFX.unlock();

        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (this.phase !== 'outro') this.exitWithFailure();
          return;
        }

        const mapped = mapKey(e);
        if (!mapped) return;
        e.preventDefault();
        e.stopPropagation();

        if (mapped === 'restart') {
          if (!e.repeat && (this.phase === 'playing' || this.phase === 'voidlose')) {
            this.restartRun();
          }
          return;
        }
        if (this.phase !== 'playing') return;

        if (mapped === 'left') this.keys.left = true;
        else if (mapped === 'right') this.keys.right = true;
        else if (mapped === 'jump') {
          if (!e.repeat) this._jumpQueued = 0.12;
        } else if (mapped === 'interact') {
          this.keys.interact = true;
          this._interactPressed = true;
        }
      }, true);

      window.addEventListener('keyup', (e) => {
        if (!this.active) return;
        const mapped = mapKey(e);
        if (!mapped) return;
        if (mapped === 'left') this.keys.left = false;
        else if (mapped === 'right') this.keys.right = false;
        else if (mapped === 'interact') this.keys.interact = false;
      }, true);
    },

    _currentPlayerId() {
      return (typeof Coop !== 'undefined' && Coop.active) ? Coop.activePlayerId : 'host';
    },

    _getActiveConfirm() {
      return this._confirmByPlayer.get(this._currentPlayerId()) || null;
    },

    _playerDisplayName(pid) {
      if (typeof Coop !== 'undefined' && Coop.active) {
        const rec = Coop.players.get(pid);
        if (rec && rec.name) return rec.name;
      }
      return pid === 'peer1' ? 'Friend' : 'Host';
    },

    _escHtml(s) {
      return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    },

    _pluralRu(n, one, few, many) {
      const m10 = n % 10, m100 = n % 100;
      if (m10 === 1 && m100 !== 11) return one;
      if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
      return many;
    },

    _ensureConfirmDom() {
      if (this._confirmEl) return this._confirmEl;
      const root = document.getElementById('viewport-wrap') || document.body;
      const el = document.createElement('div');
      el.className = 'rcrt-confirm-overlay hidden';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      root.appendChild(el);
      this._confirmEl = el;
      return el;
    },

    _syncOverlayHalf() {
      const isCoop = typeof Coop !== 'undefined' && Coop.active;
      const pid = isCoop ? Coop.activePlayerId : 'host';
      const isFull = !!(this.overlay && this.overlay.classList.contains('rcrt-fullscreen'));
      const left = isCoop && !isFull && pid === 'host';
      const right = isCoop && !isFull && pid === 'peer1';
      if (this.overlay) {
        this.overlay.classList.toggle('coop-half-left', left);
        this.overlay.classList.toggle('coop-half-right', right);
      }
      if (this._confirmEl) {
        this._confirmEl.classList.toggle('coop-half-left', left);
        this._confirmEl.classList.toggle('coop-half-right', right);
      }
    },

    _renderConfirmForActive() {
      const entry = this._getActiveConfirm();
      if (!entry) {
        if (this._confirmEl) {
          this._confirmEl.classList.add('hidden');
          this._confirmEl.classList.remove('coop-half-left', 'coop-half-right');
          this._confirmEl.innerHTML = '';
        }
        return;
      }
      const el = this._ensureConfirmDom();
      this._syncOverlayHalf();
      const others = entry.others || [];
      const count = others.length;
      const names = others.map(o => this._escHtml(o.name)).join(', ');
      let subHtml;
      if (count === 1) {
        subHtml = `Сейчас в мини-игре уже находится <b>${names}</b>. Вы можете подключиться в отдельной изолированной сессии — друг друга вы не увидите.<br><br>Тот, кто завершит взлом первым, откроет терминал для всех и автоматически закроет сессию другого игрока. Продолжить?`;
      } else {
        const word = this._pluralRu(count, 'игрок', 'игрока', 'игроков');
        subHtml = `Сейчас в мини-игре уже играют <b>${count}</b> ${word} (${names}). Вы можете подключиться в отдельной изолированной сессии — друг друга вы не увидите.<br><br>Тот, кто первым завершит взлом, засчитает прохождение терминала для всех, а сессии остальных участников будут закрыты. Продолжить?`;
      }
      el.innerHTML = `
        <div class="rcrt-confirm-card">
          <div class="rcrt-confirm-head">ПОДКЛЮЧЕНИЕ К ТЕРМИНАЛУ</div>
          <div class="rcrt-confirm-body">
            <div class="rcrt-confirm-title">Терминал уже используется</div>
            <div class="rcrt-confirm-sub">${subHtml}</div>
          </div>
          <div class="rcrt-confirm-foot">
            <button type="button" class="rcrt-confirm-btn rcrt-confirm-cancel">Отмена</button>
            <button type="button" class="rcrt-confirm-btn rcrt-confirm-ok">Подключиться</button>
          </div>
        </div>
      `;
      el.classList.remove('hidden');
      const pid = entry.playerId;
      el.querySelector('.rcrt-confirm-cancel').onclick = () => this._resolveConfirmFor(pid, false);
      el.querySelector('.rcrt-confirm-ok').onclick = () => this._resolveConfirmFor(pid, true);
    },

    _resolveConfirmFor(pid, accepted) {
      const entry = this._confirmByPlayer.get(pid);
      if (!entry) return;
      this._confirmByPlayer.delete(pid);
      if (pid === this._currentPlayerId()) this._renderConfirmForActive();
      entry.resolve(!!accepted);
    },

    showJoinConfirm(others, terminalId = '__default__', playerId = null) {
      const pid = playerId || ((typeof Coop !== 'undefined' && Coop.active) ? Coop.getContextPlayerId() : 'host');
      if (this._confirmByPlayer.has(pid)) this._resolveConfirmFor(pid, false);
      return new Promise(resolve => {
        this._confirmByPlayer.set(pid, {
          playerId: pid,
          terminalId: String(terminalId || '__default__'),
          others: Array.isArray(others) ? others.slice() : [],
          resolve
        });
        if (pid === this._currentPlayerId()) this._renderConfirmForActive();
      });
    },

    _captureSession() {
      return {
        active: this.active,
        phase: this.phase,
        phaseTimer: this.phaseTimer,
        _resolver: this._resolver,
        _pendingOutcome: this._pendingOutcome,
        _session: this._session,
        _terminalId: this._terminalId,
        _ownerPlayerId: this._ownerPlayerId,
        keys: { ...this.keys },
        _jumpQueued: this._jumpQueued,
        _interactPressed: this._interactPressed,
        lvl: this.lvl,
        _forcedLevelId: this._forcedLevelId,
        _singleLevelOnly: this._singleLevelOnly,
        _playQueue: this._playQueue,
        _playIndex: this._playIndex,
        _customSpawn: this._customSpawn,
        player: this.player,
        safeSpawn: this.safeSpawn,
        cameraX: this.cameraX,
        cameraY: this.cameraY,
        activePhase: this.activePhase,
        memoryUsed: this.memoryUsed,
        memoryMax: this.memoryMax,
        writingPulse: this.writingPulse,
        glitchTimer: this.glitchTimer,
        screenShake: this.screenShake,
        invulnTimer: this.invulnTimer,
        bootLoadElapsed: this.bootLoadElapsed,
        _lastBootTick: this._lastBootTick,
        _inFanSoundCooldown: this._inFanSoundCooldown,
        _runElapsed: this._runElapsed,
        trailPoints: this.trailPoints,
        _trailDistAcc: this._trailDistAcc,
        popups: this.popups,
        _activeStageIndex: this._activeStageIndex,
        gravDir: this.gravDir,
        safeGravDir: this.safeGravDir,
        gravTimer: this.gravTimer,
        gravTimerMax: this.gravTimerMax,
        gravRevertDir: this.gravRevertDir,
        _moveHistory: this._moveHistory,
        _dronePanic: this._dronePanic,
        _iceSlideVx: this._iceSlideVx,
        _balanceRecCfg: this._balanceRecCfg,
        _balanceRec: this._balanceRec
      };
    },

    _restoreSession(snap) {
      if (!snap) return;
      Object.assign(this, snap);
      this.keys = { left: false, right: false, interact: false };
      this._jumpQueued = 0;
      this._interactPressed = false;
    },

    _clearLiveSession() {
      if (this._raf) {
        cancelAnimationFrame(this._raf);
        this._raf = 0;
      }
      this.active = false;
      this.phase = 'idle';
      this.phaseTimer = 0;
      this._resolver = null;
      this._pendingOutcome = false;
      this._terminalId = '__default__';
      this._ownerPlayerId = null;
      this.keys = { left: false, right: false, interact: false };
      this._jumpQueued = 0;
      this._interactPressed = false;
      this._balanceRecCfg = null;
      this._balanceRec = null;
    },

    getActivePlayersForTerminal(terminalId = '__default__', excludePlayerId = null) {
      const key = String(terminalId || '__default__');
      const out = [];
      const seen = new Set();
      const pushIf = (pid, tid, active, phase) => {
        if (!pid || seen.has(pid) || pid === excludePlayerId) return;
        if (!active || phase === 'outro' || String(tid || '__default__') !== key) return;
        if (typeof Coop !== 'undefined' && Coop.active) {
          const rec = Coop.players.get(pid);
          if (!rec || !rec.connected) return;
        }
        seen.add(pid);
        out.push({ id: pid, name: this._playerDisplayName(pid) });
      };
      if (this.active && this._ownerPlayerId) {
        pushIf(this._ownerPlayerId, this._terminalId, this.active, this.phase);
      }
      this._coopSessions.forEach((snap, pid) => {
        pushIf(pid, snap._terminalId, snap.active, snap.phase);
      });
      return out;
    },

    syncActivePlayer(playerId) {
      if (!playerId) return;
      this._renderConfirmForActive();
      if (this._ownerPlayerId === playerId && this.active) {
        if (this.overlay) {
          this.overlay.classList.remove('hidden', 'phase-intro', 'phase-playing', 'phase-outro');
          if (this.phase === 'intro') this.overlay.classList.add('phase-intro');
          else if (this.phase === 'outro') this.overlay.classList.add('phase-outro');
          else this.overlay.classList.add('phase-playing');
        }
        this._syncOverlayHalf();
        if (!this._raf) this._startLoop();
        return;
      }

      // Save outgoing active session if running (do not stash dying outro sessions; their pending timer settles them)
      if (this.active && this._ownerPlayerId && this.phase !== 'outro') {
        const snap = this._captureSession();
        snap.keys = { left: false, right: false, interact: false };
        this._coopSessions.set(this._ownerPlayerId, snap);
      }
      if (this._raf) {
        cancelAnimationFrame(this._raf);
        this._raf = 0;
      }

      const incoming = this._coopSessions.get(playerId);
      if (incoming && incoming.active) {
        this._coopSessions.delete(playerId);
        this._restoreSession(incoming);
        this._ownerPlayerId = playerId;
        this.ensureDom();
        if (this.overlay) {
          this.overlay.classList.remove('hidden', 'phase-intro', 'phase-playing', 'phase-outro');
          if (this.phase === 'intro') this.overlay.classList.add('phase-intro');
          else if (this.phase === 'outro') this.overlay.classList.add('phase-outro');
          else this.overlay.classList.add('phase-playing');
        }
        this._syncOverlayHalf();
        this._startLoop();
        const incomingDef = this._pickCurrentLevelDef?.();
        if (this.phase === 'voidlose' || this.phase === 'outro') StageMusic.stop(160);
        else StageMusic.play(incomingDef?.music, false);
      } else {
        this._clearLiveSession();
        this._ownerPlayerId = playerId;
        StageMusic.stop(160);
        if (this.overlay) {
          this.overlay.classList.add('hidden');
          this.overlay.classList.remove('phase-intro', 'phase-playing', 'phase-outro', 'rcrt-fullscreen', 'coop-half-left', 'coop-half-right');
        }
      }
    },

    closeForPlayer(playerId) {
      if (!playerId) return;
      if (this._confirmByPlayer.has(playerId)) {
        this._resolveConfirmFor(playerId, false);
      }
      for (const entry of Array.from(this._pendingOutros)) {
        if (entry.ownerId === playerId && !entry.settled) {
          entry.settled = true;
          clearTimeout(entry.timer);
          this._pendingOutros.delete(entry);
          if (entry.recCb) entry.recCb(null);
          if (entry.resolver) entry.resolver(false);
        }
      }
      if (this._ownerPlayerId === playerId && this.active) {
        const res = this._resolver;
        const cb = this._balanceRecCfg?.onComplete;
        this._session++;
        this._clearLiveSession();
        StageMusic.stop(160);
        if (this.overlay) {
          this.overlay.classList.add('hidden');
          this.overlay.classList.remove('phase-intro', 'phase-playing', 'phase-outro', 'rcrt-fullscreen', 'coop-half-left', 'coop-half-right');
        }
        if (cb) cb(null);
        if (res) res(false);
        return;
      }
      const snap = this._coopSessions.get(playerId);
      if (snap) {
        this._coopSessions.delete(playerId);
        const cb = snap._balanceRecCfg?.onComplete;
        if (cb) cb(null);
        if (snap._resolver) snap._resolver(false);
      }
    },

    _kickOtherTerminalSessions(terminalId, winnerId) {
      const key = String(terminalId || '__default__');
      const winnerName = this._playerDisplayName(winnerId);
      const msg = `${winnerName} завершил терминал раньше!`;

      // Close any pending join confirmation modals for this same terminal
      for (const [pid, entry] of Array.from(this._confirmByPlayer.entries())) {
        if (pid !== winnerId && entry.terminalId === key) {
          this._resolveConfirmFor(pid, false);
          if (typeof Coop !== 'undefined' && Coop.active) Coop.showThoughtFor(pid, msg, 3.2);
        }
      }
      // Close all other active isolated sessions for this same terminal
      for (const [pid, snap] of Array.from(this._coopSessions.entries())) {
        if (pid !== winnerId && String(snap._terminalId || '__default__') === key) {
          this._coopSessions.delete(pid);
          const cb = snap._balanceRecCfg?.onComplete;
          if (cb) cb(null);
          if (snap._resolver) snap._resolver(false);
          if (typeof Coop !== 'undefined' && Coop.active) Coop.showThoughtFor(pid, msg, 3.2);
        }
      }
    },

    resetCoopSessions() {
      for (const [pid] of Array.from(this._confirmByPlayer.entries())) {
        this._resolveConfirmFor(pid, false);
      }
      for (const [pid, snap] of Array.from(this._coopSessions.entries())) {
        this._coopSessions.delete(pid);
        const cb = snap._balanceRecCfg?.onComplete;
        if (cb) cb(null);
        if (snap._resolver) snap._resolver(false);
      }
      for (const entry of Array.from(this._pendingOutros)) {
        if (!entry.settled) {
          entry.settled = true;
          clearTimeout(entry.timer);
          this._pendingOutros.delete(entry);
          if (entry.recCb) entry.recCb(null);
          if (entry.resolver) entry.resolver(false);
        }
      }
      this._ownerPlayerId = null;
      this._renderConfirmForActive();
    },

    isBlocking() {
      return this.active || !!this._getActiveConfirm();
    },

    _pickCurrentLevelDef() {
      const data = ensureRetroData();
      if (this._forcedLevelId) {
        const hit = data.levels.find(l => l.id === this._forcedLevelId);
        if (hit) return hit;
      }
      if (this._playQueue.length > 0) {
        const idx = clamp(this._playIndex, 0, this._playQueue.length - 1);
        const id = this._playQueue[idx];
        const hit = data.levels.find(l => l.id === id);
        if (hit) return hit;
      }
      return data.levels[0];
    },

    _setupNewRun() {
      const def = this._pickCurrentLevelDef();
      this.lvl = compileLevel(def);
      this.memoryMax = this.lvl.memoryMax;
      this.memoryUsed = 0;
      this.activePhase = 0;
      this.writingPulse = 0;
      this.glitchTimer = 0.25;
      this.screenShake = 0;
      this.invulnTimer = 0;
      this.bootLoadElapsed = 0;
      this._lastBootTick = 0;
      this._inFanSoundCooldown = 0;
      this._runElapsed = 0;
      this.trailPoints = [];
      this._trailDistAcc = 0;
      this.popups = [];
      this.keys = { left: false, right: false, interact: false };
      this._jumpQueued = 0;
      this._interactPressed = false;

      this.gravDir = 1;
      this.safeGravDir = 1;
      this.gravTimer = 0;
      this.gravTimerMax = 0;
      this.gravRevertDir = 1;
      this._moveHistory = [];
      this._dronePanic = 0;
      this._iceSlideVx = 0;
      if (this._balanceRecCfg && this._balanceRecCfg.active) {
        this._balanceRec = {
          active: true,
          points: [],
          lastX: null,
          lastY: null,
          dist: 0,
          jumps: 0,
          hits: 0,
          falls: 0,
          pizzas: 0,
          switches: 0,
          keys: 0,
          swaps: 0,
          gravFlips: 0,
          leg: 0,
          steps: ['Start'],
          milestones: []
        };
      } else {
        this._balanceRec = null;
      }

      if (this._customSpawn && Number.isFinite(this._customSpawn.x) && Number.isFinite(this._customSpawn.y)) {
        this.safeSpawn = {
          x: clamp(this._customSpawn.x - PLAYER_W * 0.5, 0, Math.max(0, this.lvl.cols * TILE - PLAYER_W)),
          y: clamp(this._customSpawn.y - PLAYER_H * 0.5, 0, Math.max(0, this.lvl.rows * TILE - PLAYER_H))
        };
      } else {
        this.safeSpawn = {
          x: this.lvl.spawn.tx * TILE + (TILE - PLAYER_W) * 0.5,
          y: this.lvl.spawn.ty * TILE + (TILE - PLAYER_H)
        };
      }

      this.player = {
        x: this.safeSpawn.x,
        y: this.safeSpawn.y,
        vx: 0,
        vy: 0,
        w: PLAYER_W,
        h: PLAYER_H,
        grounded: false,
        coyote: 0,
        ridingLift: null
      };
      this.cameraX = Math.max(0, Math.min(Math.max(0, this.lvl.cols * TILE - VIEW_W), this.player.x - VIEW_W * 0.44));
      this.cameraY = Math.max(0, Math.min(Math.max(0, this.lvl.rows * TILE - VIEW_H), this.player.y - VIEW_H * 0.54));
    },

    start(opts = {}) {
      this.ensureDom();
      const tcWrap = this.overlay?.querySelector('.rcrt-touch-controls');
      if (tcWrap) {
        const isTouchNow = (typeof Viewport !== 'undefined' && Viewport._isTouchDevice?.())
          || (typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0 || 'ontouchstart' in window));
        tcWrap.classList.toggle('hidden', !isTouchNow);
      }
      SFX.unlock();
      const ownerId = opts?.playerId || ((typeof Coop !== 'undefined' && Coop.active) ? Coop.getContextPlayerId() : 'host');
      const termId = String(opts?.terminalId || '__default__');

      // If another player's session is currently loaded in live fields, stash it cleanly first
      if (this.active && this._ownerPlayerId && this._ownerPlayerId !== ownerId) {
        const snap = this._captureSession();
        snap.keys = { left: false, right: false, interact: false };
        this._coopSessions.set(this._ownerPlayerId, snap);
        if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
        this._clearLiveSession();
      } else if (this._resolver) {
        const old = this._resolver;
        this._resolver = null;
        old(false);
      }
      // Clear any previous stashed session for this same player
      if (this._coopSessions.has(ownerId)) {
        const oldSnap = this._coopSessions.get(ownerId);
        this._coopSessions.delete(ownerId);
        if (oldSnap?._resolver) oldSnap._resolver(false);
      }

      const data = ensureRetroData();
      let targetIdx = -1;
      if (opts?.levelId) {
        targetIdx = data.levels.findIndex(l => l.id === opts.levelId);
      } else if (opts?.level !== undefined && opts?.level !== null && opts?.level !== '') {
        if (typeof opts.level === 'number' || /^\d+$/.test(String(opts.level).trim())) {
          const n = Math.max(1, Math.floor(Number(opts.level) || 1));
          targetIdx = Math.min(data.levels.length - 1, n - 1);
        } else {
          const want = String(opts.level).trim().toLowerCase();
          targetIdx = data.levels.findIndex(l => l.id === opts.level || (l.name || '').trim().toLowerCase() === want);
        }
      }
      if (targetIdx < 0) {
        targetIdx = Math.max(0, data.levels.findIndex(l => l.id === data.activeLevelId));
      }
      const chosen = data.levels[targetIdx] || data.levels[0];
      this._forcedLevelId = chosen.id;
      this._customSpawn = (opts?.spawnPos && Number.isFinite(opts.spawnPos.x) && Number.isFinite(opts.spawnPos.y))
        ? { x: Number(opts.spawnPos.x), y: Number(opts.spawnPos.y) }
        : null;
      this._playQueue = [chosen.id];
      this._playIndex = 0;
      this._activeStageIndex = targetIdx + 1;
      this._terminalId = termId;
      this._ownerPlayerId = ownerId;

      // Mount overlay inside viewport-wrap or body depending on whether CRT Editor window is active
      const useFullscreen = (typeof CRTEditor !== 'undefined' && CRTEditor.active) || document.body.classList.contains('crt-editor-mode');
      const desiredParent = useFullscreen ? document.body : (document.getElementById('viewport-wrap') || document.body);
      if (this.overlay.parentElement !== desiredParent) {
        desiredParent.appendChild(this.overlay);
      }
      this.overlay.classList.toggle('rcrt-fullscreen', desiredParent === document.body);

      this._balanceRecCfg = opts?.recordBalance
        ? { active: true, onComplete: typeof opts.onRecordComplete === 'function' ? opts.onRecordComplete : null }
        : null;
      this._session++;
      this.active = true;
      this.phase = 'intro';
      this.phaseTimer = 0;
      this._setupNewRun();

      const isViewedPlayer = (typeof Coop === 'undefined' || !Coop.active || ownerId === Coop.activePlayerId);
      if (isViewedPlayer) {
        this.overlay.classList.remove('hidden', 'phase-playing', 'phase-outro');
        this.overlay.classList.add('phase-intro');
        this._syncOverlayHalf();
        SFX.boot();
        StageMusic.play(chosen.music, false);
        this._startLoop();
      } else {
        const snap = this._captureSession();
        this._coopSessions.set(ownerId, snap);
        this._clearLiveSession();
        this._ownerPlayerId = Coop.activePlayerId;
        this.overlay.classList.add('hidden');
        this.overlay.classList.remove('phase-intro', 'phase-playing', 'phase-outro', 'coop-half-left', 'coop-half-right');
      }

      return new Promise(resolve => {
        if (isViewedPlayer) this._resolver = resolve;
        else {
          const stashed = this._coopSessions.get(ownerId);
          if (stashed) stashed._resolver = resolve;
          else resolve(false);
        }
      });
    },

    restartRun() {
      if (!this.active || this.phase === 'outro') return;
      SFX.boot();
      this.phase = 'playing';
      this.phaseTimer = 0;
      this.overlay?.classList.remove('phase-intro', 'phase-outro');
      this.overlay?.classList.add('phase-playing');
      this._setupNewRun();
      const def = this._pickCurrentLevelDef?.();
      if (def?.music?.trackId) StageMusic.play(def.music, false);
    },

    forceStop() {
      this.resetCoopSessions();
      this._ownerPlayerId = null;
      StageMusic.stop(0);
      if (!this.active && !this._resolver) return;
      this._session++;
      this.active = false;
      this.phase = 'idle';
      if (this._raf) {
        cancelAnimationFrame(this._raf);
        this._raf = 0;
      }
      if (this.overlay) {
        this.overlay.classList.add('hidden');
        this.overlay.classList.remove('phase-intro', 'phase-playing', 'phase-outro', 'rcrt-fullscreen', 'coop-half-left', 'coop-half-right');
      }
      if (this._balanceRecCfg) {
        const cb = this._balanceRecCfg.onComplete;
        this._balanceRecCfg = null;
        this._balanceRec = null;
        if (cb) cb(null);
      }
      if (this._resolver) {
        const res = this._resolver;
        this._resolver = null;
        res(false);
      }
    },

    exitWithFailure() {
      if (!this.active || this.phase === 'outro') return;
      SFX.click();
      this._finishRun(false);
    },

    _finishRun(passed) {
      if (!this.active || this.phase === 'outro') return;
      this._pendingOutcome = !!passed;
      this.phase = 'outro';
      this.phaseTimer = 0;
      StageMusic.stop(220);
      this.overlay?.classList.remove('phase-intro', 'phase-playing');
      this.overlay?.classList.add('phase-outro');

      // First player to win completes the terminal and closes all other isolated sessions for it
      if (passed && typeof Coop !== 'undefined' && Coop.active) {
        this._kickOtherTerminalSessions(this._terminalId, this._ownerPlayerId);
      }

      if (!this._singleLevelOnly && typeof ScriptEngine !== 'undefined' && ScriptEngine.running) {
        if (passed) ScriptEngine._fireRetroEvent?.('completed');
        else ScriptEngine._fireRetroEvent?.('failed');
      }

      let recordedRun = null;
      if (this._balanceRecCfg) {
        if (passed && this._balanceRec && this._balanceRec.active) {
          const br = this._balanceRec;
          const last = br.points[br.points.length - 1];
          const px = Math.round(this.player.x + this.player.w * 0.5);
          const py = Math.round(this.player.y + this.player.h * 0.5);
          if (!last || Math.hypot(px - last.x, py - last.y) > 8) {
            br.points.push({ x: px, y: py, leg: br.leg, phase: this.activePhase });
          }
          const compactSteps = [];
          br.steps.push('Exit');
          for (const s of br.steps) {
            if (compactSteps[compactSteps.length - 1] !== s) compactSteps.push(s);
          }
          recordedRun = {
            points: br.points.slice(-240),
            dist: Math.round(br.dist),
            jumps: br.jumps,
            hits: br.hits,
            falls: br.falls,
            pizzas: br.pizzas,
            switches: br.switches,
            keys: br.keys,
            swaps: br.swaps,
            gravFlips: br.gravFlips,
            clearTimeSec: Number(Math.max(0.5, this._runElapsed || 0).toFixed(2)),
            steps: compactSteps,
            milestones: br.milestones,
            recordedAt: Date.now()
          };
        }
      }
      const recCb = this._balanceRecCfg ? this._balanceRecCfg.onComplete : null;
      this._balanceRecCfg = null;
      this._balanceRec = null;

      const doneSess = this._session;
      const doneOwner = this._ownerPlayerId;
      const doneOutcome = !!passed;
      const doneResolver = this._resolver;
      this._resolver = null;
      const outro = {
        sess: doneSess,
        ownerId: doneOwner,
        resolver: doneResolver,
        outcome: doneOutcome,
        recCb,
        settled: false,
        timer: null
      };
      this._pendingOutros.add(outro);
      outro.timer = setTimeout(() => {
        if (outro.settled) return;
        outro.settled = true;
        this._pendingOutros.delete(outro);
        const isCurrent = (doneSess === this._session && (!doneOwner || doneOwner === this._ownerPlayerId));
        if (isCurrent) {
          this.active = false;
          this.phase = 'idle';
          if (this._raf) {
            cancelAnimationFrame(this._raf);
            this._raf = 0;
          }
          this.overlay?.classList.add('hidden');
          this.overlay?.classList.remove('phase-intro', 'phase-playing', 'phase-outro', 'rcrt-fullscreen', 'coop-half-left', 'coop-half-right');
        } else if (doneOwner) {
          const stashed = this._coopSessions.get(doneOwner);
          if (stashed && stashed._session === doneSess) {
            this._coopSessions.delete(doneOwner);
          }
        }
        if (recCb) recCb(recordedRun);
        if (doneResolver) doneResolver(doneOutcome);
      }, 330);
    },

    _startLoop() {
      if (this._raf) cancelAnimationFrame(this._raf);
      this._lastTs = performance.now();
      const step = (now) => {
        if (!this.active) return;
        const dt = Math.min(0.04, Math.max(0.001, (now - this._lastTs) / 1000));
        this._lastTs = now;
        this.update(dt, now / 1000);
        this.render(now / 1000);
        this._raf = requestAnimationFrame(step);
      };
      this._raf = requestAnimationFrame(step);
    },

    _isCrumbleGone(c, r) {
      const st = this.lvl.crumbleState.get(`${c},${r}`);
      return st && st.state === 'gone';
    },

    _tileAt(c, r) {
      if (c < 0 || c >= this.lvl.cols || r < 0) return 1;
      if (r >= this.lvl.rows) return 0;
      for (const g of this.lvl.gates) {
        if (!g.open && c >= g.col && c < g.col + (g.widthTiles || 1) && r >= g.topRow && r <= g.botRow) return 1;
      }
      const t = this.lvl.grid[r][c];
      if (t === 3 && this._isCrumbleGone(c, r)) return 0;
      if (t === 5) return this.activePhase === 0 ? 1 : 0;
      if (t === 6) return this.activePhase === 1 ? 1 : 0;
      if (t === 8 || t === 9 || t === 10) return 1;
      return t;
    },

    _touchCrumbleAt(c, r) {
      if (c < 0 || c >= this.lvl.cols || r < 0 || r >= this.lvl.rows) return;
      if (this.lvl.grid[r][c] !== 3) return;
      const key = `${c},${r}`;
      if (!this.lvl.crumbleState.has(key)) {
        const meta = this.lvl.crumbleMeta.get(key) || { shakeSec: 0.56, respawnSec: 2.4 };
        this.lvl.crumbleState.set(key, { state: 'shaking', timer: meta.shakeSec, respawnSec: meta.respawnSec });
        SFX.crumble();
      }
    },

    _rectSolidHits(x, y, w, h, allowOneWay = false, prevBottom = 0, touchCrumbles = false) {
      const c0 = Math.floor(x / TILE);
      const c1 = Math.floor((x + w - 0.01) / TILE);
      const r0 = Math.floor(y / TILE);
      const r1 = Math.floor((y + h - 0.01) / TILE);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const t = this._tileAt(c, r);
          if (t === 1) return true;
          if (allowOneWay && (t === 2 || t === 3) && prevBottom <= r * TILE + 3) {
            if (touchCrumbles && t === 3) this._touchCrumbleAt(c, r);
            return true;
          }
        }
      }
      return false;
    },

    _rectSpikeHits(x, y, w, h) {
      const c0 = Math.floor(x / TILE);
      const c1 = Math.floor((x + w - 0.01) / TILE);
      const r0 = Math.floor(y / TILE);
      const r1 = Math.floor((y + h - 0.01) / TILE);
      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          if (c < 0 || c >= this.lvl.cols || r < 0 || r >= this.lvl.rows) continue;
          const t = this.lvl.grid[r][c];
          if (t === 4) {
            const sy0 = r * TILE + 16;
            const sy1 = (r + 1) * TILE;
            if (x + w > c * TILE + 3 && x < (c + 1) * TILE - 3 && y + h > sy0 && y < sy1) return { r, c, type: 4 };
          } else if (t === 7) {
            const sy0 = r * TILE;
            const sy1 = r * TILE + 16;
            if (x + w > c * TILE + 3 && x < (c + 1) * TILE - 3 && y + h > sy0 && y < sy1) return { r, c, type: 7 };
          }
        }
      }
      return null;
    },

    _addMemory(amount, label = null, color = '#f87171') {
      if (this.phase !== 'playing' || amount <= 0) return;
      this.memoryUsed = Math.min(this.memoryMax, this.memoryUsed + amount);
      this.writingPulse = 0.24;
      if (label) {
        this.popups.push({
          x: this.player.x + this.player.w * 0.5,
          y: this.player.y - 8,
          text: label,
          life: 1.05,
          color
        });
      }
      if (this.memoryUsed >= this.memoryMax) {
        this._triggerEndlessVoidLoss();
      }
    },

    _triggerEndlessVoidLoss() {
      this.phase = 'voidlose';
      this.phaseTimer = 0;
      this.glitchTimer = 0.65;
      this.keys = { left: false, right: false, interact: false };
      this.lvl.particles = [];
      this.lvl.projectiles = [];
      this.trailPoints = [];
      this.popups = [];
      this.player._fallScreenX = clamp(this.player.x - this.cameraX, 40, VIEW_W - 56);
      this.player._fallScreenY = clamp(this.player.y - this.cameraY, 20, VIEW_H - 40);
      this.player.vx = 0;
      this.player.vy = 140;
      SFX.voidLose();
      StageMusic.stop(180);
    },

    _recoverToCheckpoint(reasonLabel = 'VOID RECOVERY') {
      const p = this.player;
      SFX.hurt();
      this.glitchTimer = 0.45;
      p.x = this.safeSpawn.x; p.y = this.safeSpawn.y;
      p.vx = 0; p.vy = 0; p.ridingLift = null;
      this.gravDir = this.safeGravDir || 1;
      this.gravTimer = 0;
      this.gravTimerMax = 0;
      this.gravRevertDir = 1;
      this._moveHistory = [];
      this._dronePanic = 0;
      this.lvl.drones = [];
      for (const hv of this.lvl.robotHives) hv.spawnTimer = 0.35;
      this._iceSlideVx = 0;
      const vp = this.lvl.voidPenaltyPct;
      if (this._balanceRec?.active) {
        this._balanceRec.falls++;
        this._balanceRec.lastX = null;
        this._balanceRec.lastY = null;
      }
      this._addMemory(this.memoryMax * (vp / 100), vp > 0 ? `${reasonLabel} +${vp}%` : null);
    },

    _spawnParticles(x, y, count, color, spdScale = 1) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = (40 + Math.random() * 110) * spdScale;
        this.lvl.particles.push({
          x, y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 30,
          life: 0.32 + Math.random() * 0.4,
          maxLife: 0.72,
          size: 2 + Math.floor(Math.random() * 3),
          color
        });
      }
    },

    update(dt) {
      this.writingPulse = Math.max(0, this.writingPulse - dt);
      this.glitchTimer = Math.max(0, this.glitchTimer - dt);
      this.screenShake = Math.max(0, (this.screenShake || 0) - dt * 26);
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
      this._inFanSoundCooldown = Math.max(0, this._inFanSoundCooldown - dt);

      if (this.phase === 'intro') {
        this.phaseTimer += dt;
        this.bootLoadElapsed += dt * 0.45;
        if (this.phaseTimer >= 0.62) {
          this.phase = 'playing';
          this.phaseTimer = 0;
          this.overlay?.classList.remove('phase-intro');
          this.overlay?.classList.add('phase-playing');
        }
        return;
      }

      if (this.phase === 'voidlose') {
        this.phaseTimer += dt;
        const p = this.player;
        p.vy = Math.min(340, p.vy + 220 * dt);
        p._fallScreenY += p.vy * dt;
        if (p._fallScreenY > VIEW_H + 16) p._fallScreenY = -PLAYER_H;
        return;
      }

      if (this.phase !== 'playing') return;

      this._runElapsed += dt;

      if (this.bootLoadElapsed < 1.15) {
        this.bootLoadElapsed += dt;
        if (this.bootLoadElapsed < 0.85 && this.bootLoadElapsed - this._lastBootTick > 0.13) {
          this._lastBootTick = this.bootLoadElapsed;
          SFX.bootTick(560 + Math.random() * 340);
        }
      }

      const p = this.player;
      if (this._jumpQueued > 0) this._jumpQueued = Math.max(0, this._jumpQueued - dt);

      for (const g of this.lvl.gates) {
        if (g.open && g.anim < 1) g.anim = Math.min(1, g.anim + dt * 3.0);
      }

      for (const jp of this.lvl.jumpPads) {
        if (jp.bounceAnim > 0) jp.bounceAnim = Math.max(0, jp.bounceAnim - dt * 4);
      }

      for (const tp of this.lvl.teleporters) {
        if (tp.cooldown > 0) tp.cooldown = Math.max(0, tp.cooldown - dt);
      }

      for (const ls of this.lvl.lasers) {
        const period = ls.onSec + ls.offSec;
        const t = ((this._runElapsed + ls.phaseOffset) % period + period) % period;
        ls.active = t < ls.onSec;
      }

      this.lvl.crumbleState.forEach((st, key) => {
        st.timer -= dt;
        if (st.state === 'shaking' && st.timer <= 0) {
          st.state = 'gone';
          st.timer = st.respawnSec || 2.4;
          SFX.crumbleBreak();
          const [cc, rr] = key.split(',').map(Number);
          this._spawnParticles(cc * TILE + TILE * 0.5, rr * TILE + 8, 8, '#e5e7eb');
        } else if (st.state === 'gone' && st.timer <= 0) {
          this.lvl.crumbleState.delete(key);
        }
      });

      for (const el of this.lvl.elevators) {
        const ox = el.x, oy = el.y;
        stepWaypointEntity(el, dt);
        el.dx = el.x - ox;
        el.dy = el.y - oy;
      }

      for (const ms of this.lvl.movingSpikes) {
        stepWaypointEntity(ms, dt);
      }

      for (const sw of this.lvl.sawBlades) {
        if (sw.points.length >= 2) stepWaypointEntity(sw, dt);
        sw.angle += dt * sw.spinSpeed;
      }

      for (const bo of this.lvl.boostOrbs) {
        if (bo.cooldown > 0) bo.cooldown = Math.max(0, bo.cooldown - dt);
      }

      for (const gp of this.lvl.gravPads) {
        if (gp.cooldown > 0) gp.cooldown = Math.max(0, gp.cooldown - dt);
      }

      if (this.gravTimer > 0) {
        this.gravTimer = Math.max(0, this.gravTimer - dt);
        if (this.gravTimer <= 0) {
          const revertDir = this.gravRevertDir || 1;
          if (this.gravDir !== revertDir) {
            this.gravDir = revertDir;
            p.vy = revertDir * 70;
            p.grounded = false;
            p.ridingLift = null;
            SFX.swap();
            this.glitchTimer = Math.max(this.glitchTimer, 0.1);
            this._spawnParticles(p.x + p.w * 0.5, p.y + p.h * 0.5, 9, '#c084fc', 0.8);
            this.popups.push({
              x: p.x + p.w * 0.5,
              y: p.y - 10,
              text: revertDir < 0 ? 'GRAV UP' : 'GRAV NORMAL',
              life: 0.7,
              color: '#d8b4fe'
            });
          }
          this.gravTimerMax = 0;
        }
      }

      const crPMidX = p.x + p.w * 0.5;
      const crPMidY = p.y + p.h * 0.5;
      for (const cr of this.lvl.crushers) {
        cr.shakeX = 0;
        if (cr.impactFlash > 0) cr.impactFlash = Math.max(0, cr.impactFlash - dt * 3.4);
        const cx = cr.tx * TILE;
        const nearX = clamp(crPMidX, cx, cx + cr.w);
        const nearY = clamp(crPMidY, cr.startY, cr.maxY + cr.h);
        const dist = Math.hypot(crPMidX - nearX, crPMidY - nearY);
        // Only become intimidating when the player is very close (0 beyond 170px)
        const near = dist < 170 ? Math.pow(1 - dist / 170, 1.35) : 0;
        cr._near = near;

        if (cr.state === 'wait') {
          cr.timer -= dt;
          if (cr.timer <= 0) {
            cr.state = 'telegraph';
            cr.timer = 0.36;
            if (near > 0.22) SFX.crusherWarn(near);
          }
        } else if (cr.state === 'telegraph') {
          cr.timer -= dt;
          cr.shakeX = (Math.random() - 0.5) * (3 + near * 6.5);
          if (near > 0.45) this.screenShake = Math.max(this.screenShake || 0, near * 1.1);
          if (cr.timer <= 0) { cr.state = 'slam'; }
        } else if (cr.state === 'slam') {
          cr.y += cr.downSpeed * dt;
          if (near > 0.3) this.screenShake = Math.max(this.screenShake || 0, near * 1.6);
          if (cr.y >= cr.maxY) {
            cr.y = cr.maxY;
            cr.state = 'hold';
            cr.timer = 0.48;
            if (near > 0.04) {
              SFX.crusherSlam(near);
              this.screenShake = Math.max(this.screenShake || 0, 2.2 + near * 8.8);
              this.glitchTimer = Math.max(this.glitchTimer, 0.08 + near * 0.28);
              cr.impactFlash = Math.min(1, 0.35 + near * 0.65);
              this._spawnParticles(cx + cr.w * 0.5, cr.y + cr.h, Math.round(8 + near * 18), '#f8fafc', 0.8 + near * 0.9);
              this._spawnParticles(cx + cr.w * 0.2, cr.y + cr.h, Math.round(3 + near * 6), '#fb923c', 0.9 + near * 0.7);
              this._spawnParticles(cx + cr.w * 0.8, cr.y + cr.h, Math.round(3 + near * 6), '#fb923c', 0.9 + near * 0.7);
            } else {
              this._spawnParticles(cx + cr.w * 0.5, cr.y + cr.h, 5, '#94a3b8', 0.55);
            }
          }
        } else if (cr.state === 'hold') {
          cr.timer -= dt;
          if (cr.timer <= 0) cr.state = 'retract';
        } else if (cr.state === 'retract') {
          cr.y -= cr.upSpeed * dt;
          if (cr.y <= cr.startY) {
            cr.y = cr.startY;
            cr.state = 'wait';
            cr.timer = cr.delaySec;
          }
        }
      }

      if (p.ridingLift) {
        p.x += p.ridingLift.dx;
        p.y += p.ridingLift.dy;
      }

      for (const pt of this.lvl.patrols) {
        if (pt.maxX <= pt.minX + 1) continue;
        pt.x += pt.vx * dt;
        if (pt.x <= pt.minX) { pt.x = pt.minX; pt.vx = Math.abs(pt.vx); }
        else if (pt.x >= pt.maxX) { pt.x = pt.maxX; pt.vx = -Math.abs(pt.vx); }
      }

      const pCx = p.x + p.w * 0.5;
      const pCy = p.y + p.h * 0.5;
      for (const sn of this.lvl.sentinels) {
        const sCx = sn.x + sn.w * 0.5;
        const sCy = sn.y + sn.h * 0.5;
        const aimDir = sn.dir === 0 ? (pCx < sCx ? -1 : 1) : sn.dir;
        sn._activeDir = aimDir;
        const inFront = (sn.dir === 0 || (sn.dir < 0 ? pCx < sCx : pCx > sCx))
          && Math.abs(pCx - sCx) <= sn.range
          && Math.abs(pCy - sCy) <= 115;

        if (sn.charge > 0) {
          sn.charge -= dt;
          if (sn.charge <= 0) {
            const fireDart = () => {
              SFX.shoot();
              this.lvl.projectiles.push({
                x: sCx + aimDir * 12,
                y: sCy - 2,
                vx: aimDir * 305,
                vy: 0,
                w: 8, h: 4,
                life: 1.65
              });
            };
            fireDart();
            for (let bi = 1; bi < sn.burst; bi++) {
              const sess = this._session;
              setTimeout(() => {
                if (sess === this._session && this.phase === 'playing') fireDart();
              }, bi * 160);
            }
            sn.cooldown = sn.baseCooldown;
          }
        } else {
          sn.cooldown = Math.max(0, sn.cooldown - dt);
          if (sn.cooldown <= 0 && inFront) {
            sn.charge = 0.38;
            SFX.alertCharge();
          }
        }
      }

      for (let i = this.lvl.projectiles.length - 1; i >= 0; i--) {
        const pr = this.lvl.projectiles[i];
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.life -= dt;
        const pc = Math.floor(pr.x / TILE);
        const pRow = Math.floor(pr.y / TILE);
        if (pr.life <= 0 || this._tileAt(pc, pRow) === 1) {
          this._spawnParticles(pr.x, pr.y, 4, '#f87171', 0.6);
          this.lvl.projectiles.splice(i, 1);
          continue;
        }
        if (this.invulnTimer <= 0 && pr.x + pr.w > p.x && pr.x < p.x + p.w && pr.y + pr.h > p.y && pr.y < p.y + p.h) {
          this.lvl.projectiles.splice(i, 1);
          this._damagePlayer(pr.vx >= 0 ? 1 : -1, `PULSE HIT +${this.lvl.damagePenaltyPct}%`);
          if (this.phase !== 'playing') return;
        }
      }

      const grav = this.gravDir || 1;
      let convVx = 0;
      let onIce = false;
      if (p.grounded) {
        const footC = Math.floor((p.x + p.w * 0.5) / TILE);
        const footR = Math.floor((grav > 0 ? (p.y + p.h + 2) : (p.y - 2)) / TILE);
        if (footC >= 0 && footC < this.lvl.cols && footR >= 0 && footR < this.lvl.rows) {
          const ft = this.lvl.grid[footR][footC];
          if (ft === 8 || ft === 9) {
            convVx = this.lvl.conveyorMeta.get(`${footC},${footR}`) ?? (ft === 8 ? 94 : -94);
          } else if (ft === 10) {
            onIce = true;
          }
        }
      }

      let windVx = 0;
      let inFanVert = false;
      let fanTargetVy = 0;
      for (const fn of this.lvl.fans) {
        if (fn.dir === 'up') {
          const fx0 = fn.tx * TILE - 4;
          const fx1 = (fn.tx + 1) * TILE + 4;
          const fyTop = (fn.ty - fn.range) * TILE;
          const fyBot = fn.ty * TILE + 12;
          if (p.x + p.w > fx0 && p.x < fx1 && p.y + p.h > fyTop && p.y < fyBot) {
            inFanVert = true;
            fanTargetVy = -fn.power;
          }
        } else if (fn.dir === 'down') {
          const fx0 = fn.tx * TILE - 4;
          const fx1 = (fn.tx + 1) * TILE + 4;
          const fyTop = fn.ty * TILE;
          const fyBot = (fn.ty + fn.range + 1) * TILE;
          if (p.x + p.w > fx0 && p.x < fx1 && p.y + p.h > fyTop && p.y < fyBot) {
            inFanVert = true;
            fanTargetVy = fn.power;
          }
        } else if (fn.dir === 'right') {
          const fx0 = fn.tx * TILE;
          const fx1 = (fn.tx + fn.range + 1) * TILE;
          const fy0 = fn.ty * TILE - 4;
          const fy1 = (fn.ty + 1) * TILE + 4;
          if (p.x + p.w > fx0 && p.x < fx1 && p.y + p.h > fy0 && p.y < fy1) windVx += fn.power;
        } else if (fn.dir === 'left') {
          const fx0 = (fn.tx - fn.range) * TILE;
          const fx1 = (fn.tx + 1) * TILE;
          const fy0 = fn.ty * TILE - 4;
          const fy1 = (fn.ty + 1) * TILE + 4;
          if (p.x + p.w > fx0 && p.x < fx1 && p.y + p.h > fy0 && p.y < fy1) windVx -= fn.power;
        }
      }

      if (inFanVert && this._inFanSoundCooldown <= 0) {
        this._inFanSoundCooldown = 0.25;
        SFX.fanBoost();
      }

      const moveDir = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);

      if (this._jumpQueued > 0 && (p.grounded || p.coyote > 0)) {
        p.vy = JUMP_VY * grav;
        p.grounded = false;
        p.coyote = 0;
        p.ridingLift = null;
        this._jumpQueued = 0;
        SFX.jump();
        this._spawnParticles(p.x + p.w * 0.5, grav > 0 ? p.y + p.h : p.y, 5, '#e5e7eb', 0.65);
        if (this._balanceRec?.active) this._balanceRec.jumps++;
        this._addMemory(this.lvl.jumpCost);
        if (this.phase !== 'playing') return;
      }

      const targetBaseVx = moveDir * RUN_SPEED;
      if (onIce) {
        const accel = moveDir !== 0 ? 4.2 : 1.15;
        this._iceSlideVx = (this._iceSlideVx || 0) + (targetBaseVx - (this._iceSlideVx || 0)) * Math.min(1, dt * accel);
        p.vx = this._iceSlideVx + convVx + windVx;
      } else {
        this._iceSlideVx = p.grounded ? targetBaseVx : ((this._iceSlideVx || 0) * 0.85 + targetBaseVx * 0.15);
        p.vx = targetBaseVx + convVx + windVx;
      }

      if (inFanVert) {
        p.vy += (fanTargetVy - p.vy) * Math.min(1, dt * 8.5);
      } else if (grav > 0) {
        p.vy = Math.min(MAX_FALL_VY, p.vy + GRAVITY * dt);
      } else {
        p.vy = Math.max(-MAX_FALL_VY, p.vy - GRAVITY * dt);
      }

      const prevX = p.x;
      const prevY = p.y;
      const dx = p.vx * dt;
      if (dx !== 0) {
        p.x += dx;
        if (this._rectSolidHits(p.x, p.y, p.w, p.h, false, p.y + p.h, false)) {
          const sign = dx > 0 ? 1 : -1;
          while (this._rectSolidHits(p.x, p.y, p.w, p.h, false, p.y + p.h, false)) {
            p.x -= sign * 0.5;
          }
          p.vx = 0;
          this._iceSlideVx = 0;
        }
      }

      const wasGrounded = p.grounded;
      const prevBottom = p.y + p.h;
      const dy = p.vy * dt;
      p.grounded = false;
      p.ridingLift = null;

      if (dy !== 0) {
        p.y += dy;
        const movingWithGrav = grav > 0 ? dy > 0 : dy < 0;
        const allowOneWay = grav > 0 && dy > 0;
        if (this._rectSolidHits(p.x, p.y, p.w, p.h, allowOneWay, prevBottom, allowOneWay)) {
          const sign = dy > 0 ? 1 : -1;
          while (this._rectSolidHits(p.x, p.y, p.w, p.h, allowOneWay, prevBottom, false)) {
            p.y -= sign * 0.5;
          }
          if (movingWithGrav) {
            p.grounded = true;
            if (!wasGrounded && Math.abs(p.vy) > 190) SFX.land();
          }
          p.vy = 0;
        }
      } else {
        if (this._rectSolidHits(p.x, p.y + grav, p.w, p.h, grav > 0, prevBottom, grav > 0)) {
          p.grounded = true;
        }
      }

      if (p.vy >= 0) {
        for (const el of this.lvl.elevators) {
          if (p.x + p.w > el.x + 2 && p.x < el.x + el.w - 2) {
            if (prevBottom <= el.y + 8 && p.y + p.h >= el.y - 2 && p.y + p.h <= el.y + el.h + 12) {
              if (!wasGrounded && p.vy > 190) SFX.land();
              p.y = el.y - p.h;
              p.vy = 0;
              p.grounded = true;
              p.ridingLift = el;
              break;
            }
          }
        }
      }

      if (p.grounded) p.coyote = 0.1;
      else p.coyote = Math.max(0, p.coyote - dt);

      // Jump pads bounce
      for (const jp of this.lvl.jumpPads) {
        const jx = jp.tx * TILE + 2;
        const jw = jp.tw * TILE - 4;
        const jy = (jp.ty + 1) * TILE - 10;
        if (p.vy >= -40 && p.x + p.w > jx && p.x < jx + jw && p.y + p.h > jy && p.y < jy + 14) {
          p.vy = -jp.power;
          p.grounded = false;
          p.coyote = 0;
          p.ridingLift = null;
          jp.bounceAnim = 1;
          SFX.jumpPad();
          this._spawnParticles(p.x + p.w * 0.5, jy + 2, 10, '#34d399', 0.9);
          break;
        }
      }

      // Teleporters
      const pMidX = p.x + p.w * 0.5;
      const pMidY = p.y + p.h * 0.5;
      for (const tp of this.lvl.teleporters) {
        if (tp.cooldown > 0 || !tp.targetId) continue;
        const tx = tp.tx * TILE + TILE * 0.5;
        const ty = tp.ty * TILE + TILE * 0.5;
        if (Math.hypot(pMidX - tx, pMidY - ty) < 20) {
          const dest = this.lvl.teleporters.find(t => t.id === tp.targetId);
          if (dest) {
            tp.cooldown = 0.7;
            dest.cooldown = 0.7;
            this._spawnParticles(tx, ty, 12, tp.color || '#38bdf8', 0.9);
            p.x = dest.tx * TILE + (TILE - p.w) * 0.5;
            p.y = dest.ty * TILE + (TILE - p.h) * 0.5;
            p.ridingLift = null;
            this.glitchTimer = 0.22;
            SFX.teleport();
            this._spawnParticles(p.x + p.w * 0.5, p.y + p.h * 0.5, 12, dest.color || '#38bdf8', 0.9);
            break;
          }
        }
      }

      // White data-write ribbon trail
      const movedDist = Math.hypot(p.x - prevX, p.y - prevY);
      if (movedDist > 0.35 && !p.ridingLift) {
        this._trailDistAcc += movedDist;
        if (this._trailDistAcc >= 4) {
          this._trailDistAcc = 0;
          this.trailPoints.push({ x: p.x + p.w * 0.5, y: p.y + p.h * 0.5, life: 0.62, maxLife: 0.62 });
          if (this.trailPoints.length > 72) this.trailPoints.shift();
        }
      }
      for (let i = this.trailPoints.length - 1; i >= 0; i--) {
        this.trailPoints[i].life -= dt;
        if (this.trailPoints[i].life <= 0) this.trailPoints.splice(i, 1);
      }

      const manualDist = p.ridingLift ? 0 : Math.abs(moveDir * RUN_SPEED * dt);
      if (manualDist > 0.05) {
        this._addMemory(manualDist * this.lvl.moveCost);
        if (this.phase !== 'playing') return;
      }

      // Spikes hazard
      if (this.invulnTimer <= 0) {
        const spHit = this._rectSpikeHits(p.x, p.y, p.w, p.h);
        if (spHit) {
          const spInfo = this.lvl.spikeMeta?.get(`${spHit.c},${spHit.r}`);
          if (spInfo?.instantKill) {
            this._spawnParticles(p.x + 8, p.y + 8, 14, '#ef4444', 1.2);
            this._recoverToCheckpoint('SPIKE KILL');
            if (this.phase !== 'playing') return;
          } else {
            SFX.hurt();
            this.invulnTimer = 0.9;
            this.glitchTimer = 0.45;
            this._spawnParticles(p.x + 8, p.y + 8, 10, '#f87171');
            const inPit = spHit.type === 4 && this._tileAt(spHit.c - 1, spHit.r) === 4 && this._tileAt(spHit.c + 1, spHit.r) === 4;
            if (inPit) {
              p.x = this.safeSpawn.x; p.y = this.safeSpawn.y;
              p.vx = 0; p.vy = 0; p.ridingLift = null;
            } else {
              p.vy = spHit.type === 7 ? 120 : -230;
            }
            const penPct = this.lvl.damagePenaltyPct;
            this._addMemory(this.memoryMax * (penPct / 100), penPct > 0 ? `SPIKE +${penPct}%` : null, '#fca5a5');
            if (this.phase !== 'playing') return;
          }
        }
      }

      // Moving Spikes hazard
      if (this.invulnTimer <= 0) {
        for (const ms of this.lvl.movingSpikes) {
          if (p.x + p.w > ms.x + 2 && p.x < ms.x + ms.w - 2 && p.y + p.h > ms.y + 2 && p.y < ms.y + ms.h - 2) {
            if (ms.instantKill) {
              this._spawnParticles(p.x + 8, p.y + 8, 14, '#ef4444', 1.2);
              this._recoverToCheckpoint('SPIKE KILL');
              if (this.phase !== 'playing') return;
            } else {
              this._damagePlayer(p.x + p.w * 0.5 < ms.x + ms.w * 0.5 ? -1 : 1, `SPIKE HIT +${this.lvl.damagePenaltyPct}%`);
              if (this.phase !== 'playing') return;
            }
            break;
          }
        }
      }

      // Pulsing Laser beams hazard
      if (this.invulnTimer <= 0) {
        for (const ls of this.lvl.lasers) {
          if (!ls.active) continue;
          const lx = ls.orientation === 'h' ? ls.tx * TILE : ls.tx * TILE + 12;
          const ly = ls.orientation === 'h' ? ls.ty * TILE + 12 : ls.ty * TILE;
          const lw = ls.orientation === 'h' ? ls.length * TILE : 8;
          const lh = ls.orientation === 'h' ? 8 : ls.length * TILE;
          if (p.x + p.w > lx && p.x < lx + lw && p.y + p.h > ly && p.y < ly + lh) {
            this._damagePlayer(p.x < lx + lw * 0.5 ? -1 : 1, `LASER +${this.lvl.damagePenaltyPct}%`);
            if (this.phase !== 'playing') return;
            break;
          }
        }
      }

      // Patrols hazard
      if (this.invulnTimer <= 0) {
        for (const pt of this.lvl.patrols) {
          if (p.x + p.w > pt.x + 2 && p.x < pt.x + pt.w - 2 && p.y + p.h > pt.y + 2 && p.y < pt.y + pt.h - 2) {
            this._damagePlayer(p.x + p.w * 0.5 < pt.x + pt.w * 0.5 ? -1 : 1, `SECTOR DAMAGE +${this.lvl.damagePenaltyPct}%`);
            if (this.phase !== 'playing') return;
            break;
          }
        }
      }

      // Saw Blades hazard
      if (this.invulnTimer <= 0) {
        for (const sw of this.lvl.sawBlades) {
          const cx = sw.x + sw.radius;
          const cy = sw.y + sw.radius;
          const dist = Math.hypot(pMidX - cx, pMidY - cy);
          if (dist < sw.radius + 7) {
            this._damagePlayer(pMidX < cx ? -1 : 1, `SAW HIT +${this.lvl.damagePenaltyPct}%`);
            if (this.phase !== 'playing') return;
            break;
          }
        }
      }

      // Crusher piston hazard
      for (const cr of this.lvl.crushers) {
        const cx = cr.tx * TILE;
        if (p.x + p.w > cx + 2 && p.x < cx + cr.w - 2 && p.y + p.h > cr.y + 2 && p.y < cr.y + cr.h - 1) {
          if (this.invulnTimer <= 0) {
            this._damagePlayer(pMidX < cx + cr.w * 0.5 ? -1 : 1, `CRUSHED +${this.lvl.damagePenaltyPct}%`);
            if (this.phase !== 'playing') return;
          }
          break;
        }
      }

      // Boost Orbs (air jump / auto bounce)
      for (const bo of this.lvl.boostOrbs) {
        if (bo.cooldown > 0) continue;
        const bx = bo.tx * TILE + TILE * 0.5;
        const by = bo.ty * TILE + TILE * 0.5;
        if (Math.hypot(pMidX - bx, pMidY - by) < 22) {
          if (bo.trigger === 'auto' || this._jumpQueued > 0) {
            p.vy = -bo.power * grav;
            p.grounded = false;
            p.coyote = 0;
            p.ridingLift = null;
            this._jumpQueued = 0;
            bo.cooldown = bo.respawnSec;
            SFX.jumpPad();
            this._spawnParticles(bx, by, 10, '#38bdf8', 0.9);
            this.popups.push({ x: bx, y: by - 10, text: 'BOOST', life: 0.55, color: '#7dd3fc' });
          }
        }
      }

      // Gravity Inverter Pads
      for (const gp of this.lvl.gravPads) {
        if (gp.cooldown > 0) continue;
        const gx = gp.tx * TILE + TILE * 0.5;
        const gy = gp.ty * TILE + TILE * 0.5;
        if (Math.hypot(pMidX - gx, pMidY - gy) < 20) {
          const next = gp.mode === 'up' ? -1 : (gp.mode === 'down' ? 1 : -grav);
          const dur = Math.max(0, Number(gp.duration ?? 0));
          if (next !== grav) {
            this.gravDir = next;
            p.vy = next * 85;
            p.grounded = false;
            p.ridingLift = null;
            gp.cooldown = 0.45;
            if (dur > 0) {
              this.gravTimer = dur;
              this.gravTimerMax = dur;
              this.gravRevertDir = (gp.mode === 'up' || next === -1) ? 1 : grav;
            } else {
              this.gravTimer = 0;
              this.gravTimerMax = 0;
              this.gravRevertDir = 1;
            }
            SFX.swap();
            if (this._balanceRec?.active) {
              this._balanceRec.gravFlips++;
              this._balanceRec.steps.push('Ceil/Grav');
            }
            this.glitchTimer = 0.14;
            this._spawnParticles(gx, gy, 10, '#c084fc', 0.85);
            const durTxt = dur > 0 ? ` ${dur % 1 === 0 ? dur.toFixed(0) : dur.toFixed(1)}s` : '';
            this.popups.push({ x: gx, y: gy - 10, text: (next < 0 ? 'GRAV UP' : 'GRAV DOWN') + durTxt, life: 0.8, color: '#d8b4fe' });
          } else if (dur > 0 && this.gravTimer > 0) {
            // Refresh countdown if stepping back onto the pad
            this.gravTimer = Math.max(this.gravTimer, dur);
            this.gravTimerMax = Math.max(this.gravTimerMax, dur);
            gp.cooldown = 0.45;
          }
        }
      }

      // Robot Hives & motion-reactive flying mini-drones
      if (this.lvl.robotHives.length > 0 || this.lvl.drones.length > 0) {
        const hist = this._moveHistory || (this._moveHistory = []);
        hist.push({ x: pMidX, y: pMidY, t: this._runElapsed });
        while (hist.length > 2 && this._runElapsed - hist[0].t > 0.55) hist.shift();
        const oldest = hist[0];
        const netDist = oldest ? Math.hypot(pMidX - oldest.x, pMidY - oldest.y) : 0;
        // High net displacement -> active moving (drones slow down).
        // Low net displacement -> standing still or panicking in place (drones speed up).
        const targetPanic = netDist >= 56 ? 0 : (netDist <= 18 ? 1 : 1 - (netDist - 18) / 38);
        const lerpRate = targetPanic < this._dronePanic ? 5.2 : 2.8;
        this._dronePanic += (targetPanic - this._dronePanic) * Math.min(1, dt * lerpRate);

        for (const hv of this.lvl.robotHives) {
          const hx = hv.tx * TILE + TILE * 0.5;
          const hy = hv.ty * TILE + TILE * 0.5;
          const distToPlayer = Math.hypot(pMidX - hx, pMidY - hy);
          hv.alert = distToPlayer <= hv.radius;
          if (hv.openAnim > 0) hv.openAnim = Math.max(0, hv.openAnim - dt * 2.8);
          if (!hv.alert) {
            hv.spawnTimer = Math.min(hv.spawnTimer, 0.4);
            continue;
          }
          let activeCount = 0;
          for (const d of this.lvl.drones) if (d.hiveId === hv.id) activeCount++;
          if (activeCount < hv.maxDrones) {
            hv.spawnTimer -= dt;
            if (hv.spawnTimer <= 0) {
              hv.spawnTimer = hv.spawnInterval;
              hv.openAnim = 1;
              const ang = Math.atan2(pMidY - hy, pMidX - hx);
              this.lvl.drones.push({
                hiveId: hv.id,
                x: hx,
                y: hy,
                vx: Math.cos(ang) * 95 + (Math.random() - 0.5) * 40,
                vy: Math.sin(ang) * 70 - 55,
                slowSpeed: hv.slowSpeed,
                fastSpeed: hv.fastSpeed,
                life: hv.droneLife,
                maxLife: hv.droneLife,
                leashRadius: hv.radius * 1.4,
                hiveX: hx,
                hiveY: hy,
                outTimer: 0,
                phase: Math.random() * Math.PI * 2,
                anim: Math.random() * 10
              });
              SFX.alertCharge();
              this._spawnParticles(hx, hy, 6, '#fb923c', 0.7);
            }
          }
        }

        const panic = this._dronePanic;
        for (let i = this.lvl.drones.length - 1; i >= 0; i--) {
          const dr = this.lvl.drones[i];
          if (dr.maxLife > 0) {
            dr.life -= dt;
            if (dr.life <= 0) {
              this._spawnParticles(dr.x, dr.y, 5, '#fb923c', 0.65);
              this.lvl.drones.splice(i, 1);
              continue;
            }
          }
          const dPlayer = Math.hypot(pMidX - dr.x, pMidY - dr.y);
          const dHive = Math.hypot(pMidX - dr.hiveX, pMidY - dr.hiveY);
          if (dHive > dr.leashRadius) {
            dr.outTimer += dt;
            if (dr.outTimer > 1.8) {
              this._spawnParticles(dr.x, dr.y, 5, '#94a3b8', 0.55);
              this.lvl.drones.splice(i, 1);
              continue;
            }
          } else {
            dr.outTimer = Math.max(0, dr.outTimer - dt * 2);
          }

          const speed = dr.slowSpeed + (dr.fastSpeed - dr.slowSpeed) * panic;
          const ox = Math.cos(this._runElapsed * 3.1 + dr.phase) * (8 * (1 - panic * 0.65));
          const oy = Math.sin(this._runElapsed * 4.2 + dr.phase) * (8 * (1 - panic * 0.65));
          let tx = pMidX + ox - dr.x;
          let ty = pMidY + oy - dr.y;
          const mag = Math.hypot(tx, ty) || 1;
          tx = (tx / mag) * speed;
          ty = (ty / mag) * speed;

          // Soft separation so drones swarm instead of collapsing to one pixel
          for (let j = 0; j < this.lvl.drones.length; j++) {
            if (i === j) continue;
            const o = this.lvl.drones[j];
            const sx = dr.x - o.x;
            const sy = dr.y - o.y;
            const sd = Math.hypot(sx, sy);
            if (sd > 0.1 && sd < 22) {
              const push = ((22 - sd) / 22) * 85;
              tx += (sx / sd) * push;
              ty += (sy / sd) * push;
            }
          }

          const steer = Math.min(1, dt * (3.8 + panic * 4.5));
          dr.vx += (tx - dr.vx) * steer;
          dr.vy += (ty - dr.vy) * steer;
          dr.x += dr.vx * dt;
          dr.y += dr.vy * dt;
          dr.anim += dt * (8 + panic * 18);

          if (this.invulnTimer <= 0 && dPlayer < 13) {
            this._spawnParticles(dr.x, dr.y, 9, '#ef4444', 0.85);
            this.lvl.drones.splice(i, 1);
            this._damagePlayer(pMidX < dr.x ? -1 : 1, `DRONE HIT +${this.lvl.damagePenaltyPct}%`);
            if (this.phase !== 'playing') return;
          }
        }
      }

      // Keycards pickup (unlocks linked gates)
      for (const kc of this.lvl.keycards) {
        if (kc.collected) continue;
        const kx = kc.tx * TILE + TILE * 0.5;
        const ky = kc.ty * TILE + TILE * 0.5;
        if (Math.hypot(pMidX - kx, pMidY - ky) < 22) {
          kc.collected = true;
          if (this._balanceRec?.active) {
            this._balanceRec.keys++;
            this._balanceRec.leg++;
            this._balanceRec.steps.push(`KEY (${kc.label || 'KEY'})`);
            this._balanceRec.milestones.push({ x: Math.round(kx), y: Math.round(ky), label: 'KEY', kind: 'key', leg: this._balanceRec.leg });
          }
          SFX.openSwitch();
          this._spawnParticles(kx, ky, 14, kc.color || '#facc15', 0.95);
          let openedAny = false;
          for (const g of this.lvl.gates) {
            if (g.open) continue;
            if (g.reqIds.includes(kc.id)) {
              const allDone = g.reqIds.every(id => {
                const s = this.lvl.switches.find(it => it.id === id);
                if (s) return !!s.activated;
                const k = this.lvl.keycards.find(it => it.id === id);
                if (k) return !!k.collected;
                return false;
              });
              if (allDone) { g.open = true; openedAny = true; }
            }
          }
          this.popups.push({
            x: kx, y: ky - 12,
            text: openedAny ? 'KEY · DOOR OPEN' : `${kc.label || 'KEY'} COLLECTED`,
            life: 1.1,
            color: openedAny ? '#86efac' : (kc.color || '#fde047')
          });
        }
      }

      // Void fall / ceiling escape recovery
      if (p.y > this.lvl.rows * TILE - 8 || p.y < -PLAYER_H - 12) {
        this._recoverToCheckpoint('VOID RECOVERY');
        if (this.phase !== 'playing') return;
      }

      // Checkpoints
      for (const cp of this.lvl.checkpoints) {
        if (cp.activated) continue;
        const cx = cp.tx * TILE + TILE * 0.5;
        const cy = cp.ty * TILE + TILE * 0.5;
        if (Math.hypot(pMidX - cx, pMidY - cy) < 28) {
          cp.activated = true;
          SFX.checkpoint();
          this.safeGravDir = this.gravTimer > 0 ? (this.gravRevertDir || 1) : (this.gravDir || 1);
          this.safeSpawn = {
            x: cp.tx * TILE + (TILE - PLAYER_W) * 0.5,
            y: cp.ty * TILE + (TILE - PLAYER_H)
          };
          this.popups.push({ x: cx, y: cy - 12, text: 'CHECKPOINT', life: 0.9, color: '#86efac' });
        }
      }

      // Switches
      for (const sw of this.lvl.switches) {
        const sx = sw.tx * TILE + TILE * 0.5;
        const sy = sw.ty * TILE + TILE * 0.5;
        const dist = Math.hypot(pMidX - sx, pMidY - sy);

        if (sw.kind === 'swap') {
          sw.cooldown = Math.max(0, (sw.cooldown || 0) - dt);
          const nowInside = dist < 24;
          if (((nowInside && !sw.inside) || (this._interactPressed && dist < 42)) && sw.cooldown <= 0) {
            this.activePhase ^= 1;
            if (this._balanceRec?.active) {
              this._balanceRec.swaps++;
              this._balanceRec.leg++;
              this._balanceRec.steps.push(this.activePhase === 0 ? 'A/B→A' : 'A/B→B');
              this._balanceRec.milestones.push({ x: Math.round(sx), y: Math.round(sy), label: this.activePhase === 0 ? 'A' : 'B', kind: 'swap', leg: this._balanceRec.leg });
            }
            sw.cooldown = 0.4;
            SFX.swap();
            this.glitchTimer = 0.14;
            this._spawnParticles(sx, sy, 10, this.activePhase === 0 ? '#e5e7eb' : '#60a5fa');
            this.popups.push({ x: sx, y: sy - 10, text: this.activePhase === 0 ? 'PHASE [A]' : 'PHASE [B]', life: 0.9, color: '#93c5fd' });
          }
          sw.inside = nowInside;
        } else if (!sw.activated && (dist < 26 || (this._interactPressed && dist < 42))) {
          sw.activated = true;
          if (this._balanceRec?.active) {
            this._balanceRec.switches++;
            this._balanceRec.leg++;
            this._balanceRec.steps.push(`SW (${sw.label || 'SW'})`);
            this._balanceRec.milestones.push({ x: Math.round(sx), y: Math.round(sy), label: 'SW', kind: 'switch', leg: this._balanceRec.leg });
          }
          SFX.openSwitch();
          this.glitchTimer = 0.16;
          this._spawnParticles(sx, sy, 12, '#60a5fa');

          let openedAny = false;
          for (const g of this.lvl.gates) {
            if (g.open) continue;
            if (g.reqIds.includes(sw.id)) {
              const allDone = g.reqIds.every(id => {
                const s = this.lvl.switches.find(it => it.id === id);
                if (s) return !!s.activated;
                const k = this.lvl.keycards.find(it => it.id === id);
                if (k) return !!k.collected;
                return false;
              });
              if (allDone) {
                g.open = true;
                openedAny = true;
              }
            }
          }
          this.popups.push({
            x: sx, y: sy - 10,
            text: openedAny ? 'DOOR OPEN' : (sw.linkedGateIds.length ? 'LOCK ARMED' : 'SWITCH ON'),
            life: 1.1,
            color: openedAny ? '#86efac' : '#93c5fd'
          });
        }
      }
      this._interactPressed = false;

      // Pizza slices (per-level buff or per-pizza override)
      for (const pz of this.lvl.pizzas) {
        if (pz.collected) continue;
        const px = pz.tx * TILE + TILE * 0.5;
        const py = pz.ty * TILE + TILE * 0.5;
        if (Math.hypot(pMidX - px, pMidY - py) < 24) {
          pz.collected = true;
          if (this._balanceRec?.active) this._balanceRec.pizzas++;
          const pct = pz.restorePct !== null ? pz.restorePct : this.lvl.pizzaBuffPct;
          const restoreAmt = this.memoryMax * (pct / 100);
          this.memoryUsed = Math.max(0, this.memoryUsed - restoreAmt);
          SFX.pizza();
          this._spawnParticles(px, py, 14, '#facc15');
          this.popups.push({ x: px, y: py - 10, text: `MEMORY FREED -${pct}%`, life: 1.2, color: '#fde047' });
          if (typeof ScriptEngine !== 'undefined' && typeof ScriptEngine.notifyRetroPizzaCollected === 'function') {
            try {
              ScriptEngine.notifyRetroPizzaCollected(this._ownerPlayerId || null, this.lvl?.id || null, (this._playIndex || 0) + 1, this.lvl?.name || '');
            } catch (_) {}
          }
        }
      }

      // Green Exit Stripe
      const exX = this.lvl.exit.tx * TILE;
      const exTop = this.lvl.exit.topRow * TILE;
      const exBot = (this.lvl.exit.botRow + 1) * TILE;
      if (p.x + p.w > exX + 6 && p.x < exX + TILE - 6 && p.y + p.h > exTop && p.y < exBot) {
        SFX.win();
        if (typeof ScriptEngine !== 'undefined' && typeof ScriptEngine.notifyRetroLevelComplete === 'function') {
          try {
            ScriptEngine.notifyRetroLevelComplete(this._ownerPlayerId || null, this.lvl?.id || null, (this._playIndex || 0) + 1, this.lvl?.name || '');
          } catch (_) {}
        }
        this._finishRun(true);
        return;
      }

      // Record real human movement trajectory for Prove Wrong calibration
      if (this._balanceRec?.active) {
        const br = this._balanceRec;
        const rx = Math.round(pMidX), ry = Math.round(pMidY);
        if (br.lastX !== null && br.lastY !== null) {
          const stepD = Math.hypot(rx - br.lastX, ry - br.lastY);
          if (stepD < 160) br.dist += stepD;
          if (stepD >= 26) {
            br.points.push({ x: rx, y: ry, leg: br.leg, phase: this.activePhase });
            if (br.points.length > 260) {
              br.points = br.points.filter((_, idx) => idx === 0 || idx === br.points.length - 1 || idx % 2 === 0);
            }
            br.lastX = rx;
            br.lastY = ry;
          }
        } else {
          br.points.push({ x: rx, y: ry, leg: br.leg, phase: this.activePhase });
          br.lastX = rx;
          br.lastY = ry;
        }
      }

      const maxCamX = Math.max(0, this.lvl.cols * TILE - VIEW_W);
      const maxCamY = Math.max(0, this.lvl.rows * TILE - VIEW_H);
      const targetCamX = Math.max(0, Math.min(maxCamX, pMidX - VIEW_W * 0.44));
      const targetCamY = Math.max(0, Math.min(maxCamY, pMidY - VIEW_H * 0.52));
      this.cameraX += (targetCamX - this.cameraX) * Math.min(1, dt * 8.0);
      this.cameraY += (targetCamY - this.cameraY) * Math.min(1, dt * 7.5);

      for (let i = this.lvl.particles.length - 1; i >= 0; i--) {
        const pt = this.lvl.particles[i];
        pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 260 * dt; pt.life -= dt;
        if (pt.life <= 0) this.lvl.particles.splice(i, 1);
      }
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pp = this.popups[i];
        pp.y -= 24 * dt; pp.life -= dt;
        if (pp.life <= 0) this.popups.splice(i, 1);
      }
    },

    _damagePlayer(knockDir, msg) {
      SFX.hurt();
      this.invulnTimer = 0.85;
      this.glitchTimer = 0.42;
      this.player.vy = -210;
      this.player.vx = knockDir * 140;
      this._spawnParticles(this.player.x + 8, this.player.y + 8, 10, '#ef4444');
      const pen = this.lvl.damagePenaltyPct;
      if (this._balanceRec?.active) this._balanceRec.hits++;
      this._addMemory(this.memoryMax * (pen / 100), pen > 0 ? msg : null, '#fca5a5');
    },

    _revealState(col, row) {
      if (this.bootLoadElapsed >= 1.05) return 2;
      const dist = Math.hypot(col - this.lvl.spawn.tx, row - this.lvl.spawn.ty);
      if (dist <= 4.2) return 2;
      const hash = Math.abs(Math.sin(col * 12.9898 + row * 78.233) * 43758.5453) % 1;
      const tAt = Math.min(0.88, 0.08 + dist * 0.025 + hash * 0.24);
      if (this.bootLoadElapsed < tAt) return 0;
      if (this.bootLoadElapsed < tAt + 0.075) return 1;
      return 2;
    },

    render(timeSec) {
      const c = this.ctx;
      c.fillStyle = '#000000';
      c.fillRect(0, 0, VIEW_W, VIEW_H);

      if (this.phase === 'voidlose') {
        this._drawRedCube(c, this.player._fallScreenX, this.player._fallScreenY, PLAYER_W, PLAYER_H, timeSec);
        this.crtRenderer.present(timeSec, Math.min(1, 0.16 + this.glitchTimer));
        return;
      }

      c.save();
      const shakeAmt = this.screenShake || 0;
      const shX = shakeAmt > 0.05 ? (Math.random() - 0.5) * 2 * shakeAmt : 0;
      const shY = shakeAmt > 0.05 ? (Math.random() - 0.5) * 2 * shakeAmt : 0;
      c.translate(Math.round(-this.cameraX + shX), Math.round(-this.cameraY + shY));

      const cStart = Math.max(0, Math.floor(this.cameraX / TILE) - 1);
      const cEnd = Math.min(this.lvl.cols - 1, Math.ceil((this.cameraX + VIEW_W) / TILE) + 1);
      const rStart = Math.max(0, Math.floor(this.cameraY / TILE) - 1);
      const rEnd = Math.min(this.lvl.rows - 1, Math.ceil((this.cameraY + VIEW_H) / TILE) + 1);

      // Tiles
      for (let r = rStart; r <= rEnd; r++) {
        for (let col = cStart; col <= cEnd; col++) {
          const rawT = this.lvl.grid[r][col];
          if (rawT === 0) continue;
          const rev = this._revealState(col, r);
          if (rev === 0) continue;
          const x = col * TILE, y = r * TILE;

          if (rev === 1) {
            c.strokeStyle = '#ffffff'; c.lineWidth = 1;
            c.strokeRect(x + 1, y + 1, TILE - 2, rawT === 2 || rawT === 3 ? 10 : TILE - 2);
            continue;
          }

          if (rawT === 1) {
            c.fillStyle = '#ebebeb'; c.fillRect(x, y, TILE, TILE);
          } else if (rawT === 2) {
            c.fillStyle = '#dcdcdc'; c.fillRect(x, y, TILE, 10);
          } else if (rawT === 3) {
            const st = this.lvl.crumbleState.get(`${col},${r}`);
            if (st && st.state === 'gone') {
              c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 1;
              c.strokeRect(x + 2, y + 2, TILE - 4, 8);
              continue;
            }
            const jx = st && st.state === 'shaking' ? (Math.random() - 0.5) * 4 : 0;
            const jy = st && st.state === 'shaking' ? (Math.random() - 0.5) * 3 : 0;
            c.fillStyle = st && st.state === 'shaking' ? '#cbd5e1' : '#e5e7eb';
            c.fillRect(x + jx, y + jy, TILE, 12);
            c.fillStyle = '#000000';
            c.fillRect(x + 8 + jx, y + 3 + jy, 2, 6);
            c.fillRect(x + 20 + jx, y + 2 + jy, 2, 7);
          } else if (rawT === 4) {
            c.fillStyle = '#f3f4f6';
            for (let k = 0; k < 3; k++) {
              const sx = x + k * 10 + 1;
              c.beginPath(); c.moveTo(sx, y + TILE); c.lineTo(sx + 5, y + 16); c.lineTo(sx + 10, y + TILE); c.closePath(); c.fill();
            }
          } else if (rawT === 7) {
            c.fillStyle = '#f3f4f6';
            for (let k = 0; k < 3; k++) {
              const sx = x + k * 10 + 1;
              c.beginPath(); c.moveTo(sx, y); c.lineTo(sx + 5, y + 16); c.lineTo(sx + 10, y); c.closePath(); c.fill();
            }
          } else if (rawT === 5 || rawT === 6) {
            const isSolidNow = (rawT === 5 && this.activePhase === 0) || (rawT === 6 && this.activePhase === 1);
            if (isSolidNow) {
              c.fillStyle = rawT === 5 ? '#e5e7eb' : '#93c5fd';
              c.fillRect(x, y, TILE, TILE);
              c.fillStyle = '#09090b';
              c.fillRect(x + 5, y + 5, TILE - 10, TILE - 10);
              c.fillStyle = rawT === 5 ? '#e5e7eb' : '#93c5fd';
              c.fillRect(x + 12, y + 12, 8, 8);
            } else {
              c.strokeStyle = rawT === 5 ? 'rgba(229,231,235,0.28)' : 'rgba(147,197,253,0.32)';
              c.lineWidth = 1; c.setLineDash([4, 4]);
              c.strokeRect(x + 2, y + 2, TILE - 4, TILE - 4);
              c.setLineDash([]);
            }
          } else if (rawT === 8 || rawT === 9) {
            const dir = rawT === 8 ? 1 : -1;
            c.fillStyle = '#475569'; c.fillRect(x, y, TILE, TILE);
            c.fillStyle = '#e5e7eb'; c.fillRect(x, y, TILE, 4); c.fillRect(x, y + TILE - 3, TILE, 3);
            const scroll = ((timeSec * 44 * dir) % 16 + 16) % 16;
            c.fillStyle = '#93c5fd';
            for (let offset = -16; offset < TILE + 16; offset += 16) {
              const cx = x + offset + scroll;
              if (cx >= x + 2 && cx <= x + TILE - 6) {
                if (dir > 0) {
                  c.fillRect(Math.round(cx), y + 10, 3, 2);
                  c.fillRect(Math.round(cx + 2), y + 12, 3, 4);
                  c.fillRect(Math.round(cx), y + 16, 3, 2);
                } else {
                  c.fillRect(Math.round(cx + 2), y + 10, 3, 2);
                  c.fillRect(Math.round(cx), y + 12, 3, 4);
                  c.fillRect(Math.round(cx + 2), y + 16, 3, 2);
                }
              }
            }
          } else if (rawT === 10) {
            // Cryo / Ice Block (frosted cyan terminal surface)
            c.fillStyle = '#083344';
            c.fillRect(x, y, TILE, TILE);
            c.fillStyle = '#22d3ee';
            c.fillRect(x, y, TILE, 5);
            c.fillStyle = '#cffafe';
            c.fillRect(x + 2, y + 1, TILE - 4, 2);
            c.fillStyle = '#06b6d4';
            c.fillRect(x, y + 5, TILE, TILE - 7);
            c.fillStyle = '#155e75';
            c.fillRect(x + 2, y + 7, TILE - 4, TILE - 10);
            // Crisp diagonal sheen stripes
            c.fillStyle = 'rgba(207, 250, 254, 0.55)';
            c.fillRect(x + 5, y + 9, 4, 2);
            c.fillRect(x + 9, y + 13, 6, 2);
            c.fillRect(x + 17, y + 19, 5, 2);
            c.fillRect(x + 22, y + 11, 3, 2);
          }
        }
      }

      // Wind Fans (riveted duct housing + 3-frame animated rotor + tapered airflow)
      for (const fn of this.lvl.fans) {
        if (this._revealState(fn.tx, fn.ty) === 0) continue;
        const fx = fn.tx * TILE, fy = fn.ty * TILE;
        const frame = Math.floor(timeSec * 14) % 3;
        const bladeCol = frame === 0 ? '#7dd3fc' : frame === 1 ? '#38bdf8' : '#e0f2fe';
        if (fn.dir === 'up' || fn.dir === 'down') {
          const isUp = fn.dir === 'up';
          const streamH = fn.range * TILE;
          for (let i = 0; i < 10; i++) {
            const pOff = ((timeSec * 165 + i * (streamH / 10)) % streamH);
            const prog = pOff / streamH;
            const py = isUp ? fy - pOff : fy + TILE + pOff;
            const px = fx + 5 + ((i * 7) % 22);
            c.fillStyle = `rgba(186,230,253,${(0.36 * (1 - prog * 0.72)).toFixed(2)})`;
            c.fillRect(Math.round(px), Math.round(py), i % 3 === 0 ? 2 : 1, Math.round(8 - prog * 4));
          }
          const hy = isUp ? fy - 9 : fy + TILE - 9;
          // Recessed housing & mounting flanges
          c.fillStyle = '#1e293b';
          c.fillRect(fx + 1, hy, TILE - 2, 9);
          c.fillStyle = '#94a3b8';
          c.fillRect(fx, hy + 1, 3, 7);
          c.fillRect(fx + TILE - 3, hy + 1, 3, 7);
          c.fillStyle = '#cbd5e1';
          c.fillRect(fx + 2, isUp ? hy + 7 : hy, TILE - 4, 2);
          // Corner rivets
          c.fillStyle = '#0f172a';
          c.fillRect(fx + 1, hy + 2, 1, 1);
          c.fillRect(fx + TILE - 2, hy + 2, 1, 1);
          // Spinning pixel rotor blades inside vent slot
          c.fillStyle = '#09090b';
          c.fillRect(fx + 4, hy + 2, TILE - 8, 5);
          c.fillStyle = bladeCol;
          const bOff = frame * 3;
          for (let bx = 0; bx < 3; bx++) {
            const rx = fx + 5 + ((bx * 8 + bOff) % 20);
            c.fillRect(rx, hy + 3, 4, 3);
          }
        } else {
          const dir = fn.dir === 'right' ? 1 : -1;
          const streamW = fn.range * TILE;
          for (let i = 0; i < 9; i++) {
            const pOff = ((timeSec * 180 + i * (streamW / 9)) % streamW);
            const prog = pOff / streamW;
            const px = dir > 0 ? fx + TILE + pOff : fx - pOff;
            const py = fy + 5 + ((i * 9) % 22);
            c.fillStyle = `rgba(186,230,253,${(0.34 * (1 - prog * 0.72)).toFixed(2)})`;
            c.fillRect(Math.round(px), Math.round(py), Math.round(8 - prog * 4), i % 3 === 0 ? 2 : 1);
          }
          const hx = dir > 0 ? fx + TILE - 9 : fx;
          c.fillStyle = '#1e293b';
          c.fillRect(hx, fy + 1, 9, TILE - 2);
          c.fillStyle = '#94a3b8';
          c.fillRect(hx + 1, fy, 7, 3);
          c.fillRect(hx + 1, fy + TILE - 3, 7, 3);
          c.fillStyle = '#cbd5e1';
          c.fillRect(dir > 0 ? hx : hx + 7, fy + 2, 2, TILE - 4);
          c.fillStyle = '#0f172a';
          c.fillRect(hx + 2, fy + 1, 1, 1);
          c.fillRect(hx + 2, fy + TILE - 2, 1, 1);
          c.fillStyle = '#09090b';
          c.fillRect(hx + 2, fy + 4, 5, TILE - 8);
          c.fillStyle = bladeCol;
          const bOff = frame * 3;
          for (let by = 0; by < 3; by++) {
            const ry = fy + 5 + ((by * 8 + bOff) % 20);
            c.fillRect(hx + 3, ry, 3, 4);
          }
        }
      }

      // Jump Pads (bolted steel base + flexing spring coils + glowing phosphor cap)
      for (const jp of this.lvl.jumpPads) {
        if (this._revealState(jp.tx, jp.ty) === 0) continue;
        const jx = jp.tx * TILE + 2;
        const jw = jp.tw * TILE - 4;
        const lift = Math.round(jp.bounceAnim * 6);
        const jy = (jp.ty + 1) * TILE;
        const capY = jy - 11 - lift;
        // Flexing spring struts
        const strutLeft = jx + 5;
        const strutRight = jx + jw - 8;
        c.fillStyle = '#64748b';
        c.fillRect(strutLeft, capY + 4, 3, jy - 4 - (capY + 4));
        c.fillRect(strutRight, capY + 4, 3, jy - 4 - (capY + 4));
        c.fillStyle = '#cbd5e1';
        const midY = Math.round((capY + 4 + jy - 4) * 0.5);
        c.fillRect(strutLeft - 1, midY - 1, 5, 2);
        c.fillRect(strutRight - 1, midY - 1, 5, 2);
        // Heavy bolted base plate
        c.fillStyle = '#334155';
        c.fillRect(jx, jy - 4, jw, 4);
        c.fillStyle = '#94a3b8';
        c.fillRect(jx + 1, jy - 4, 2, 2);
        c.fillRect(jx + jw - 3, jy - 4, 2, 2);
        // Phosphor emerald launch cap (notched corners)
        c.save();
        if (jp.bounceAnim > 0.05) {
          c.shadowColor = '#34d399';
          c.shadowBlur = 10;
        }
        c.fillStyle = '#065f46';
        c.fillRect(jx + 1, capY + 3, jw - 2, 2);
        c.fillStyle = '#34d399';
        c.fillRect(jx + 1, capY, jw - 2, 3);
        c.fillStyle = '#a7f3d0';
        c.fillRect(jx + 3, capY, jw - 6, 1);
        // Center upward pixel chevron
        const midX = Math.round(jx + jw * 0.5);
        c.fillStyle = '#ecfdf5';
        c.fillRect(midX - 1, capY - 1, 2, 1);
        c.fillRect(midX - 2, capY, 4, 1);
        c.restore();
      }

      // Teleporters (corner-bracketed CRT aperture + scanline core + diamond glyph)
      for (const tp of this.lvl.teleporters) {
        if (this._revealState(tp.tx, tp.ty) === 0) continue;
        const cx = Math.round(tp.tx * TILE + TILE * 0.5);
        const cy = Math.round(tp.ty * TILE + TILE * 0.5);
        const col = tp.color || '#38bdf8';
        const r = Math.round(10 + Math.sin(timeSec * 5.2) * 1.4);
        c.save();
        // Inner scanline glow field
        c.fillStyle = col;
        for (let sy = -7; sy <= 7; sy += 3) {
          const drift = Math.sin(timeSec * 9 + sy * 0.7) * 1.5;
          const sw = Math.round(12 - Math.abs(sy) * 0.7);
          c.globalAlpha = 0.22 + 0.16 * Math.sin(timeSec * 7 + sy);
          c.fillRect(Math.round(cx - sw * 0.5 + drift), cy + sy, sw, 2);
        }
        c.globalAlpha = 1;
        // Crisp corner brackets (no generic closed box)
        c.fillStyle = col;
        const b = 4;
        // TL
        c.fillRect(cx - r, cy - r, b, 2); c.fillRect(cx - r, cy - r, 2, b);
        // TR
        c.fillRect(cx + r - b, cy - r, b, 2); c.fillRect(cx + r - 2, cy - r, 2, b);
        // BL
        c.fillRect(cx - r, cy + r - 2, b, 2); c.fillRect(cx - r, cy + r - b, 2, b);
        // BR
        c.fillRect(cx + r - b, cy + r - 2, b, 2); c.fillRect(cx + r - 2, cy + r - b, 2, b);
        // Center pulsing pixel diamond iris
        const pulse = Math.sin(timeSec * 6) > 0 ? 1 : 0;
        c.fillStyle = '#e0f2fe';
        c.fillRect(cx - 1, cy - 3 - pulse, 2, 2);
        c.fillRect(cx - 3 - pulse, cy - 1, 2, 2);
        c.fillRect(cx + 1 + pulse, cy - 1, 2, 2);
        c.fillRect(cx - 1, cy + 1 + pulse, 2, 2);
        c.fillStyle = '#ffffff';
        c.fillRect(cx - 1, cy - 1, 2, 2);
        c.restore();
      }

      // Pulsing Laser Beams
      for (const ls of this.lvl.lasers) {
        const horiz = ls.orientation === 'h';
        const x0 = ls.tx * TILE, y0 = ls.ty * TILE;
        const lenPx = ls.length * TILE;
        // Emitter caps
        c.fillStyle = '#cbd5e1';
        if (horiz) {
          c.fillRect(x0, y0 + 8, 6, 16);
          c.fillRect(x0 + lenPx - 6, y0 + 8, 6, 16);
        } else {
          c.fillRect(x0 + 8, y0, 16, 6);
          c.fillRect(x0 + 8, y0 + lenPx - 6, 16, 6);
        }
        if (ls.active) {
          c.save();
          c.shadowColor = '#ef4444';
          c.shadowBlur = 10;
          c.fillStyle = '#ef4444';
          if (horiz) c.fillRect(x0 + 6, y0 + 13, lenPx - 12, 6);
          else c.fillRect(x0 + 13, y0 + 6, 6, lenPx - 12);
          c.fillStyle = '#fecaca';
          if (horiz) c.fillRect(x0 + 6, y0 + 15, lenPx - 12, 2);
          else c.fillRect(x0 + 15, y0 + 6, 2, lenPx - 12);
          c.restore();
        } else {
          c.strokeStyle = 'rgba(248,113,113,0.22)';
          c.setLineDash([4, 4]);
          c.beginPath();
          if (horiz) { c.moveTo(x0 + 6, y0 + 16); c.lineTo(x0 + lenPx - 6, y0 + 16); }
          else { c.moveTo(x0 + 16, y0 + 6); c.lineTo(x0 + 16, y0 + lenPx - 6); }
          c.stroke();
          c.setLineDash([]);
        }
      }

      // Checkpoints (retro pixel flag on pole)
      for (const cp of this.lvl.checkpoints) {
        if (this._revealState(cp.tx, cp.ty) === 0) continue;
        const cx = Math.round(cp.tx * TILE + TILE * 0.5);
        const by = (cp.ty + 1) * TILE;
        const isCur = Math.abs(this.safeSpawn.x - (cp.tx * TILE + 8)) < 12 && Math.abs(this.safeSpawn.y - cp.ty * TILE) < 20;
        const poleX = cx - 5;
        const poleTop = by - 26;

        c.save();
        // Weighted pedestal base
        c.fillStyle = isCur ? '#4ade80' : '#64748b';
        c.fillRect(poleX - 4, by - 3, 10, 3);
        c.fillStyle = isCur ? '#86efac' : '#94a3b8';
        c.fillRect(poleX - 2, by - 5, 6, 2);

        // Pole shaft + finial cap
        c.fillStyle = isCur ? '#e2e8f0' : '#94a3b8';
        c.fillRect(poleX, poleTop, 2, 22);
        c.fillStyle = isCur ? '#bbf7d0' : '#cbd5e1';
        c.fillRect(poleX - 1, poleTop - 2, 4, 2);

        // Pennant flag (waves smoothly when activated)
        const wave = isCur ? Math.round(Math.sin(timeSec * 6.5 + cp.tx) * 1.6) : 0;
        if (isCur) {
          c.shadowColor = '#4ade80';
          c.shadowBlur = 9;
        }
        c.fillStyle = isCur ? '#4ade80' : '#64748b';
        c.fillRect(poleX + 2, poleTop + 1, 5, 9);
        c.fillRect(poleX + 7, poleTop + 2 + (wave > 0 ? 1 : 0), 5, 7);
        c.fillRect(poleX + 12, poleTop + 3 + wave, 4, 5);
        c.fillRect(poleX + 16, poleTop + 4 + wave, 2, 3);

        // Crisp highlight stripe inside flag
        c.shadowBlur = 0;
        c.fillStyle = isCur ? '#dcfce7' : '#94a3b8';
        c.fillRect(poleX + 3, poleTop + 2, 4, 2);
        c.fillRect(poleX + 7, poleTop + 3 + (wave > 0 ? 1 : 0), 4, 2);
        c.restore();
      }

      // Elevators (waypoints hidden in playtest! Only the clean moving platform is visible)
      for (const el of this.lvl.elevators) {
        const ec = Math.floor(el.x / TILE), er = Math.floor(el.y / TILE);
        if (this._revealState(ec, er) === 0) continue;
        c.fillStyle = '#f1f5f9';
        c.fillRect(Math.round(el.x), Math.round(el.y), el.w, el.h);
        c.fillStyle = '#475569';
        c.fillRect(Math.round(el.x) + 4, Math.round(el.y) + 4, el.w - 8, 3);
      }

      // Moving Track Spikes (track dots kept subtle or clean moving spikes)
      for (const ms of this.lvl.movingSpikes) {
        if (this._revealState(Math.floor(ms.x / TILE), Math.floor(ms.y / TILE)) === 0) continue;
        const mx = Math.round(ms.x), my = Math.round(ms.y);
        c.fillStyle = '#cbd5e1';
        c.fillRect(mx, my + ms.h - 4, ms.w, 4);
        c.fillStyle = '#f8fafc';
        const teeth = Math.max(2, Math.round(ms.w / 8));
        const tw = ms.w / teeth;
        for (let k = 0; k < teeth; k++) {
          const sx = mx + k * tw;
          c.beginPath();
          c.moveTo(sx, my + ms.h - 4);
          c.lineTo(sx + tw * 0.5, my);
          c.lineTo(sx + tw, my + ms.h - 4);
          c.closePath();
          c.fill();
        }
      }

      // Barrier Gates / Doors (industrial bulkhead with recessed ribs & LED sockets)
      for (const g of this.lvl.gates) {
        if (this._revealState(g.col, g.topRow) === 0) continue;
        const closed = 1 - g.anim;
        if (closed <= 0.02) continue;
        const fullH = (g.botRow - g.topRow + 1) * TILE;
        const h = Math.round(fullH * closed);
        const gx = g.col * TILE + 6;
        const gy = g.topRow * TILE;
        const gw = Math.max(12, (g.widthTiles || 1) * TILE - 12);
        // Steel body & recessed side guide rails
        c.fillStyle = '#cbd5e1';
        c.fillRect(gx, gy, gw, h);
        c.fillStyle = '#475569';
        c.fillRect(gx, gy, 2, h);
        c.fillRect(gx + gw - 2, gy, 2, h);
        c.fillStyle = '#f1f5f9';
        c.fillRect(gx + 2, gy, 2, h);
        // Subtle horizontal bulkhead seams
        c.fillStyle = '#94a3b8';
        for (let sy = gy + 12; sy < gy + h - 8; sy += 16) {
          c.fillRect(gx + 3, sy, gw - 6, 2);
        }
        // Bottom locking lip with terminal stripe
        if (h >= 10) {
          c.fillStyle = '#1e293b';
          c.fillRect(gx + 1, gy + h - 5, gw - 2, 5);
          c.fillStyle = '#64748b';
          for (let sx = gx + 3; sx < gx + gw - 4; sx += 6) {
            c.fillRect(sx, gy + h - 4, 3, 3);
          }
        }
        // Linked switch / keycard LED sockets
        const n = g.reqIds.length;
        for (let i = 0; i < n; i++) {
          const rid = g.reqIds[i];
          const sw = this.lvl.switches.find(s => s.id === rid);
          const kc = !sw ? this.lvl.keycards.find(k => k.id === rid) : null;
          const unlocked = sw ? !!sw.activated : (kc ? !!kc.collected : false);
          const py = Math.round(gy + h * 0.5 - (n * 7) + i * 14);
          if (py < gy + 3 || py + 9 > gy + h - 6) continue;
          const slotX = gx + 4;
          const slotW = Math.max(6, gw - 8);
          c.fillStyle = '#09090b';
          c.fillRect(slotX, py, slotW, 9);
          c.fillStyle = unlocked ? '#4ade80' : (kc ? (kc.color || '#facc15') : '#3b82f6');
          c.fillRect(slotX + 2, py + 2, Math.max(2, slotW - 4), 5);
          c.fillStyle = unlocked ? '#dcfce7' : (kc ? '#fef9c3' : '#bfdbfe');
          c.fillRect(slotX + 2, py + 2, Math.max(2, slotW - 4), 2);
        }
      }

      // Switches
      for (const sw of this.lvl.switches) {
        if (this._revealState(sw.tx, sw.ty) === 0) continue;
        const sx = sw.tx * TILE;
        const sy = sw.ty * TILE + TILE - 15;
        if (sw.kind === 'swap') {
          c.fillStyle = this.activePhase === 0 ? '#334155' : '#0284c7';
          c.fillRect(sx - 6, sy, TILE + 12, 15);
          c.strokeStyle = '#93c5fd'; c.lineWidth = 1;
          c.strokeRect(sx - 6, sy, TILE + 12, 15);
          c.fillStyle = '#ffffff';
          c.font = 'bold 9px "JetBrains Mono", monospace';
          c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText(this.activePhase === 0 ? 'SWAP A' : 'SWAP B', sx + TILE * 0.5, sy + 8);
        } else {
          c.fillStyle = sw.activated ? '#1e3a8a' : '#2563eb';
          c.fillRect(sx - 6, sy, TILE + 12, 15);
          c.fillStyle = sw.activated ? '#93c5fd' : '#ffffff';
          c.font = 'bold 9px "JetBrains Mono", monospace';
          c.textAlign = 'center'; c.textBaseline = 'middle';
          c.fillText(sw.activated ? 'OPENED' : (sw.label || 'OPEN'), sx + TILE * 0.5, sy + 8);
        }
      }

      // Green Exit Doorway (CRT uplink portal with rising scan-bars & frame pillars)
      if (this._revealState(this.lvl.exit.tx, this.lvl.exit.topRow) > 0) {
        const exX = this.lvl.exit.tx * TILE + 5;
        const exY = this.lvl.exit.topRow * TILE;
        const exW = TILE - 10;
        const exH = (this.lvl.exit.botRow - this.lvl.exit.topRow + 1) * TILE;
        c.save();
        c.shadowColor = '#22c55e';
        c.shadowBlur = 12;
        // Outer glow pillars
        c.fillStyle = '#16a34a';
        c.fillRect(exX, exY, exW, exH);
        c.fillStyle = '#4ade80';
        c.fillRect(exX, exY, 3, exH);
        c.fillRect(exX + exW - 3, exY, 3, exH);
        c.fillRect(exX, exY, exW, 3);
        c.fillRect(exX, exY + exH - 3, exW, 3);
        c.shadowBlur = 0;
        // Dark terminal core with rising phosphor scan-bars
        c.fillStyle = '#052e16';
        c.fillRect(exX + 3, exY + 3, exW - 6, exH - 6);
        const innerH = exH - 6;
        const shift = (timeSec * 36) % 10;
        for (let sy = innerH - shift; sy >= 0; sy -= 10) {
          const barY = Math.round(exY + 3 + sy);
          if (barY + 3 <= exY + exH - 3) {
            c.fillStyle = '#4ade80';
            c.fillRect(exX + 5, barY, exW - 10, 3);
            c.fillStyle = '#dcfce7';
            c.fillRect(exX + 7, barY, Math.max(2, exW - 14), 1);
          }
        }
        c.restore();
      }

      // [X] Patrols (chamfered glitch-drone chassis + animated X visor)
      for (const pt of this.lvl.patrols) {
        if (this._revealState(Math.floor(pt.x / TILE), Math.floor(pt.y / TILE)) === 0) continue;
        const px = Math.round(pt.x), py = Math.round(pt.y);
        const pw = pt.w, ph = pt.h;
        const blink = Math.sin(timeSec * 9 + px * 0.1) > 0.25;
        // Beveled pixel hull
        c.fillStyle = '#e5e7eb';
        c.fillRect(px + 2, py, pw - 4, ph);
        c.fillRect(px, py + 2, pw, ph - 4);
        // Dark recessed CRT visor
        c.fillStyle = '#09090b';
        c.fillRect(px + 3, py + 3, pw - 6, ph - 6);
        // Top antenna nubs / corner rivets
        c.fillStyle = '#94a3b8';
        c.fillRect(px + 3, py + 1, 2, 1);
        c.fillRect(px + pw - 5, py + 1, 2, 1);
        // Glowing X glitch core
        c.save();
        c.strokeStyle = blink ? '#f87171' : '#ef4444';
        c.lineWidth = 2;
        const pad = 6;
        c.beginPath();
        c.moveTo(px + pad, py + pad); c.lineTo(px + pw - pad, py + ph - pad);
        c.moveTo(px + pw - pad, py + pad); c.lineTo(px + pad, py + ph - pad);
        c.stroke();
        c.fillStyle = '#fecaca';
        c.fillRect(Math.round(px + pw * 0.5) - 1, Math.round(py + ph * 0.5) - 1, 2, 2);
        c.restore();
      }

      // [!] Sentinels (chamfered turret chassis + side emitter fins + charge-reactive lens)
      for (const sn of this.lvl.sentinels) {
        if (this._revealState(Math.floor(sn.x / TILE), Math.floor(sn.y / TILE)) === 0) continue;
        const sx = Math.round(sn.x), sy = Math.round(sn.y);
        const sw = sn.w, sh = sn.h;
        const charging = sn.charge > 0;
        const aim = sn._activeDir || (sn.dir === 0 ? -1 : sn.dir);
        if (charging) {
          c.strokeStyle = 'rgba(239, 68, 68, 0.35)'; c.lineWidth = 1; c.setLineDash([4, 4]);
          c.beginPath();
          c.moveTo(sx + sw * 0.5, sy + sh * 0.5);
          c.lineTo(sx + sw * 0.5 + aim * Math.min(220, sn.range), sy + sh * 0.5);
          c.stroke();
          c.setLineDash([]);
        }
        // Side emitter barrel nub
        c.fillStyle = charging ? '#ef4444' : '#94a3b8';
        c.fillRect(aim > 0 ? sx + sw : sx - 3, Math.round(sy + sh * 0.5) - 3, 3, 6);
        // Chamfered hull
        c.fillStyle = charging ? '#ef4444' : '#e5e7eb';
        c.fillRect(sx + 2, sy, sw - 4, sh);
        c.fillRect(sx, sy + 2, sw, sh - 4);
        // Recessed dark core
        c.fillStyle = '#09090b';
        c.fillRect(sx + 3, sy + 3, sw - 6, sh - 6);
        // Corner indicator pixels
        c.fillStyle = charging ? '#fef08a' : '#64748b';
        c.fillRect(sx + 2, sy + 2, 1, 1);
        c.fillRect(sx + sw - 3, sy + 2, 1, 1);
        // Exclamation eye glyph
        c.fillStyle = charging ? '#fef08a' : '#f87171';
        c.fillRect(Math.round(sx + sw * 0.5) - 2, sy + 5, 4, 7);
        c.fillRect(Math.round(sx + sw * 0.5) - 2, sy + 14, 4, 3);
      }

      // Pulse darts
      c.fillStyle = '#f87171';
      for (const pr of this.lvl.projectiles) c.fillRect(Math.round(pr.x), Math.round(pr.y), pr.w, pr.h);

      // Pizza slices
      for (const pz of this.lvl.pizzas) {
        if (pz.collected) continue;
        if (this._revealState(pz.tx, pz.ty) === 0) continue;
        const px = pz.tx * TILE + TILE * 0.5;
        const py = pz.ty * TILE + TILE * 0.5 + Math.sin(timeSec * 3.8 + pz.bob) * 3;
        this._drawPixelPizza(c, px, py);
      }

      // Saw Blades (spinning toothed CRT glitch saw)
      for (const sw of this.lvl.sawBlades) {
        const cx = sw.x + sw.radius;
        const cy = sw.y + sw.radius;
        if (this._revealState(Math.floor(cx / TILE), Math.floor(cy / TILE)) === 0) continue;
        c.save();
        c.translate(Math.round(cx), Math.round(cy));
        c.rotate(sw.angle);
        const r = sw.radius;
        const teeth = 8;
        c.fillStyle = '#e5e7eb';
        c.beginPath();
        for (let i = 0; i < teeth * 2; i++) {
          const ang = (i / (teeth * 2)) * Math.PI * 2;
          const rad = i % 2 === 0 ? r + 2 : r - 3.5;
          if (i === 0) c.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
          else c.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
        }
        c.closePath();
        c.fill();
        c.fillStyle = '#09090b';
        c.beginPath(); c.arc(0, 0, Math.max(4, r * 0.48), 0, Math.PI * 2); c.fill();
        c.fillStyle = '#ef4444';
        c.beginPath(); c.arc(0, 0, Math.max(2.5, r * 0.24), 0, Math.PI * 2); c.fill();
        c.restore();
      }

      // Boost Orbs (floating recharge ring-orb)
      for (const bo of this.lvl.boostOrbs) {
        if (this._revealState(bo.tx, bo.ty) === 0) continue;
        const bx = bo.tx * TILE + TILE * 0.5;
        const by = bo.ty * TILE + TILE * 0.5 + Math.sin(timeSec * 4.5 + bo.pulse) * 2;
        c.save();
        if (bo.cooldown > 0) {
          c.strokeStyle = 'rgba(56, 189, 248, 0.3)';
          c.lineWidth = 1.5;
          c.setLineDash([3, 3]);
          c.beginPath(); c.arc(bx, by, 9, 0, Math.PI * 2); c.stroke();
          c.setLineDash([]);
        } else {
          c.shadowColor = '#38bdf8';
          c.shadowBlur = 10;
          c.strokeStyle = '#7dd3fc';
          c.lineWidth = 2;
          c.beginPath(); c.arc(bx, by, 10 + Math.sin(timeSec * 7 + bo.pulse) * 1.2, 0, Math.PI * 2); c.stroke();
          c.fillStyle = '#0ea5e9';
          c.beginPath(); c.arc(bx, by, 5.5, 0, Math.PI * 2); c.fill();
          c.fillStyle = '#e0f2fe';
          c.fillRect(Math.round(bx - 1), Math.round(by - 2), 2, 2);
          c.fillRect(Math.round(bx - 3), Math.round(by), 6, 1);
        }
        c.restore();
      }

      // Gravity Inverter Pads
      for (const gp of this.lvl.gravPads) {
        if (this._revealState(gp.tx, gp.ty) === 0) continue;
        const gx = gp.tx * TILE + TILE * 0.5;
        const gy = gp.ty * TILE + TILE * 0.5;
        const pulse = Math.sin(timeSec * 6) * 2;
        c.save();
        c.shadowColor = '#c084fc';
        c.shadowBlur = 8;
        c.fillStyle = '#3b0764';
        c.fillRect(gx - 10, gy - 10, 20, 20);
        c.strokeStyle = '#c084fc';
        c.lineWidth = 2;
        c.strokeRect(gx - 10, gy - 10, 20, 20);
        c.shadowBlur = 0;
        c.fillStyle = '#f3e8ff';
        const showUp = gp.mode === 'up' || (gp.mode === 'toggle' && (this.gravDir || 1) > 0);
        if (showUp) {
          c.fillRect(gx - 1, gy - 5 + pulse * 0.3, 2, 10);
          c.fillRect(gx - 4, gy - 3 + pulse * 0.3, 8, 2);
          c.fillRect(gx - 2, gy - 5 + pulse * 0.3, 4, 2);
        } else {
          c.fillRect(gx - 1, gy - 5 - pulse * 0.3, 2, 10);
          c.fillRect(gx - 4, gy + 1 - pulse * 0.3, 8, 2);
          c.fillRect(gx - 2, gy + 3 - pulse * 0.3, 4, 2);
        }
        if (gp.duration > 0) {
          c.fillStyle = '#e9d5ff';
          c.font = 'bold 8px "JetBrains Mono", monospace';
          c.textAlign = 'center';
          c.textBaseline = 'top';
          c.fillText(`${gp.duration % 1 === 0 ? gp.duration.toFixed(0) : gp.duration.toFixed(1)}s`, gx, gy + 12);
        }
        c.restore();
      }

      // Robot Hives
      for (const hv of this.lvl.robotHives) {
        if (this._revealState(hv.tx, hv.ty) === 0) continue;
        const hx = hv.tx * TILE;
        const hy = hv.ty * TILE;
        const hcx = hx + TILE * 0.5;
        const hcy = hy + TILE * 0.5;
        let activeCount = 0;
        for (const d of this.lvl.drones) if (d.hiveId === hv.id) activeCount++;
        c.save();
        if (hv.alert) {
          c.strokeStyle = `rgba(251, 146, 60, ${(0.12 + Math.sin(timeSec * 4) * 0.04).toFixed(2)})`;
          c.lineWidth = 1;
          c.setLineDash([5, 5]);
          c.beginPath(); c.arc(hcx, hcy, hv.radius, 0, Math.PI * 2); c.stroke();
          c.setLineDash([]);
        }
        // Outer industrial pod housing
        c.fillStyle = '#292524';
        c.fillRect(hx + 2, hy + 2, TILE - 4, TILE - 4);
        c.strokeStyle = hv.alert ? '#fb923c' : '#78716c';
        c.lineWidth = 2;
        c.strokeRect(hx + 3, hy + 3, TILE - 6, TILE - 6);
        // Warning diagonal stripe header
        c.fillStyle = '#f59e0b';
        c.fillRect(hx + 4, hy + 4, TILE - 8, 4);
        c.fillStyle = '#1c1917';
        for (let sx = hx + 6; sx < hx + TILE - 6; sx += 6) c.fillRect(sx, hy + 4, 3, 4);
        // Drone launch bay aperture
        const openGap = Math.round(4 + hv.openAnim * 4);
        c.fillStyle = '#09090b';
        c.fillRect(hx + 7, hcy - openGap * 0.5 + 1, TILE - 14, openGap);
        c.fillStyle = hv.alert ? '#ef4444' : '#7c2d12';
        if (hv.openAnim > 0.1 || hv.alert) {
          c.shadowColor = '#fb923c';
          c.shadowBlur = hv.openAnim > 0.1 ? 8 : 4;
          c.fillRect(hcx - 4, hcy - 1 + 1, 8, 2);
          c.shadowBlur = 0;
        }
        // Active drone LED pips along bottom
        const pips = Math.min(5, hv.maxDrones);
        const startX = hcx - (pips * 5 - 1) * 0.5;
        for (let i = 0; i < pips; i++) {
          c.fillStyle = i < activeCount ? '#ef4444' : '#44403c';
          c.fillRect(Math.round(startX + i * 5), hy + TILE - 7, 3, 2);
        }
        c.restore();
      }

      // Crusher Pistons (heavy industrial slammer — menacing glow & shockwave when close)
      for (const cr of this.lvl.crushers) {
        const cx = Math.round(cr.tx * TILE + cr.shakeX);
        const cy = Math.round(cr.y);
        const near = cr._near || 0;
        if (this._revealState(cr.tx, Math.floor(cr.y / TILE)) === 0) continue;

        // Threat drop-zone strip when player is close and piston is about to slam
        if (near > 0.12 && (cr.state === 'telegraph' || cr.state === 'slam')) {
          const zoneAlpha = (cr.state === 'slam' ? 0.24 : 0.12 + 0.08 * Math.sin(timeSec * 36)) * near;
          c.save();
          c.fillStyle = `rgba(239, 68, 68, ${zoneAlpha.toFixed(3)})`;
          c.fillRect(cr.tx * TILE + 1, cy + cr.h, cr.w - 2, Math.max(0, (cr.maxY + cr.h) - (cy + cr.h)));
          c.restore();
        }

        // Retract piston rod
        c.fillStyle = '#475569';
        c.fillRect(cx + cr.w * 0.5 - 4, cr.startY - 6, 8, Math.max(0, cy - cr.startY + 6));
        c.fillStyle = '#94a3b8';
        c.fillRect(cx + cr.w * 0.5 - 2, cr.startY - 6, 2, Math.max(0, cy - cr.startY + 6));

        // Heavy head block
        c.save();
        if (near > 0.15 && (cr.state === 'telegraph' || cr.state === 'slam')) {
          c.shadowColor = '#ef4444';
          c.shadowBlur = 8 + near * 14;
        }
        c.fillStyle = cr.state === 'telegraph' ? '#fca5a5' : (cr.state === 'slam' && near > 0.2 ? '#f8fafc' : '#cbd5e1');
        c.fillRect(cx, cy, cr.w, cr.h);
        c.shadowBlur = 0;
        c.fillStyle = '#1e293b';
        c.fillRect(cx + 3, cy + 3, cr.w - 6, Math.max(2, cr.h - 10));
        // Warning eye / core slit inside heavy block
        if (near > 0.1 && (cr.state === 'telegraph' || cr.state === 'slam' || cr.state === 'hold')) {
          c.fillStyle = `rgba(239, 68, 68, ${(0.35 + near * 0.65).toFixed(2)})`;
          c.fillRect(cx + 8, cy + Math.floor(cr.h * 0.38), Math.max(4, cr.w - 16), 4);
        }
        // Bottom warning teeth / hazard lip
        c.fillStyle = cr.state === 'telegraph' || cr.state === 'slam' ? '#ef4444' : '#f59e0b';
        for (let sx = cx + 2; sx < cx + cr.w - 4; sx += 8) {
          c.fillRect(sx, cy + cr.h - 5, 4, 5);
        }
        c.restore();

        // Impact shockwave flare along floor when slamming nearby
        if (cr.impactFlash > 0.02) {
          const fl = cr.impactFlash;
          const spread = (1 - fl) * 42 * (0.4 + near);
          c.save();
          c.fillStyle = `rgba(254, 226, 226, ${(fl * 0.85).toFixed(2)})`;
          c.fillRect(cr.tx * TILE - spread, cr.maxY + cr.h - 3, cr.w + spread * 2, 4);
          c.restore();
        }
      }

      // Keycards (floating CRT access key)
      for (const kc of this.lvl.keycards) {
        if (kc.collected) continue;
        if (this._revealState(kc.tx, kc.ty) === 0) continue;
        const kx = Math.round(kc.tx * TILE + TILE * 0.5);
        const ky = Math.round(kc.ty * TILE + TILE * 0.5 + Math.sin(timeSec * 4.2 + kc.bob) * 3);
        const col = kc.color || '#facc15';
        c.save();
        c.shadowColor = col;
        c.shadowBlur = 9;
        // Keycard body
        c.fillStyle = '#09090b';
        c.fillRect(kx - 9, ky - 6, 18, 12);
        c.strokeStyle = col;
        c.lineWidth = 2;
        c.strokeRect(kx - 9, ky - 6, 18, 12);
        c.shadowBlur = 0;
        // Magnetic stripe & chip contact
        c.fillStyle = col;
        c.fillRect(kx - 7, ky - 4, 14, 3);
        c.fillStyle = '#fef9c3';
        c.fillRect(kx - 6, ky + 1, 4, 3);
        c.fillStyle = col;
        c.fillRect(kx, ky + 1, 6, 2);
        c.restore();
      }

      // White data-write trail
      if (this.trailPoints.length > 1) {
        c.save();
        for (let i = 1; i < this.trailPoints.length; i++) {
          const a = this.trailPoints[i - 1], b = this.trailPoints[i];
          if (Math.hypot(b.x - a.x, b.y - a.y) > 28) continue;
          const alpha = Math.max(0, Math.min(0.75, (b.life / b.maxLife) * 0.72));
          c.strokeStyle = `rgba(248,250,252,${alpha.toFixed(2)})`;
          c.lineWidth = Math.max(1, (b.life / b.maxLife) * 2.2);
          c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        }
        c.restore();
      }

      // Flying Mini-Drones (slow/lime-amber when moving, fast/crimson when idle or panicking)
      if (this.lvl.drones.length > 0) {
        const panic = this._dronePanic || 0;
        const eyeCol = panic > 0.55 ? '#ef4444' : (panic > 0.25 ? '#fb923c' : '#a3e635');
        for (const dr of this.lvl.drones) {
          const dx = Math.round(dr.x);
          const dy = Math.round(dr.y);
          const flap = Math.sin(dr.anim) * 3;
          c.save();
          if (panic > 0.45) {
            c.strokeStyle = `rgba(239, 68, 68, ${(panic * 0.45).toFixed(2)})`;
            c.lineWidth = 1.5;
            c.beginPath();
            c.moveTo(dx, dy);
            c.lineTo(dx - dr.vx * 0.06, dy - dr.vy * 0.06);
            c.stroke();
          }
          // Wing rotors
          c.fillStyle = panic > 0.55 ? '#fca5a5' : '#cbd5e1';
          c.fillRect(dx - 10, Math.round(dy - 2 + flap), 5, 2);
          c.fillRect(dx + 5, Math.round(dy - 2 - flap), 5, 2);
          // Mini-drone chassis
          c.fillStyle = '#1f2937';
          c.fillRect(dx - 5, dy - 4, 10, 8);
          c.strokeStyle = panic > 0.55 ? '#f87171' : '#9ca3af';
          c.lineWidth = 1;
          c.strokeRect(dx - 5.5, dy - 4.5, 11, 9);
          // Glowing eye visor
          c.shadowColor = eyeCol;
          c.shadowBlur = panic > 0.55 ? 8 : 4;
          c.fillStyle = eyeCol;
          c.fillRect(dx - 3, dy - 1, 6, 2);
          c.restore();
        }
      }

      // Player cube
      if (this.invulnTimer <= 0 || Math.floor(timeSec * 16) % 2 === 0) {
        this._drawRedCube(c, this.player.x, this.player.y, this.player.w, this.player.h, timeSec);
      }

      // Timed Gravity Flip countdown bar near player
      if (this.gravTimer > 0 && this.gravTimerMax > 0) {
        const frac = clamp(this.gravTimer / this.gravTimerMax, 0, 1);
        const bw = 24;
        const bx = Math.round(this.player.x + this.player.w * 0.5 - bw * 0.5);
        const by = this.gravDir < 0 ? Math.round(this.player.y + this.player.h + 5) : Math.round(this.player.y - 8);
        const blink = this.gravTimer < 1.0 && Math.floor(timeSec * 12) % 2 === 0;
        c.fillStyle = 'rgba(15, 23, 42, 0.85)';
        c.fillRect(bx - 1, by - 1, bw + 2, 5);
        c.fillStyle = blink ? '#f0abfc' : '#c084fc';
        c.fillRect(bx, by, Math.round(bw * frac), 3);
      }

      // Particles & popups
      for (const pt of this.lvl.particles) {
        c.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        c.fillStyle = pt.color;
        c.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
      }
      c.globalAlpha = 1;

      c.font = 'bold 10px "JetBrains Mono", monospace';
      c.textAlign = 'center';
      for (const pp of this.popups) {
        c.globalAlpha = Math.min(1, pp.life);
        c.fillStyle = pp.color;
        c.fillText(pp.text, Math.round(pp.x), Math.round(pp.y));
      }
      c.globalAlpha = 1;
      c.restore();

      this._drawFloppyCorner(c, timeSec);

      this.crtRenderer.present(timeSec, this.glitchTimer);
    },

    _drawRedCube(c, x, y, w, h, timeSec) {
      c.save();
      c.shadowColor = '#ef4444';
      c.shadowBlur = 11 + Math.sin(timeSec * 4) * 2;
      c.fillStyle = '#e11d1d';
      c.fillRect(Math.round(x), Math.round(y), w, h);
      c.restore();
    },

    _drawPixelPizza(c, cx, cy) {
      c.save();
      c.translate(Math.round(cx), Math.round(cy));
      c.shadowColor = 'rgba(250, 204, 21, 0.55)';
      c.shadowBlur = 7;
      // Golden crust rim with top highlight
      c.fillStyle = '#b45309'; c.fillRect(-7, -7, 14, 4);
      c.fillStyle = '#f59e0b'; c.fillRect(-6, -8, 12, 3);
      c.fillStyle = '#fde68a'; c.fillRect(-4, -8, 8, 1);
      c.shadowBlur = 0;
      // Melted cheese wedge
      c.fillStyle = '#eab308';
      c.fillRect(-6, -4, 12, 3);
      c.fillStyle = '#facc15';
      c.fillRect(-5, -4, 10, 3); c.fillRect(-4, -1, 8, 3); c.fillRect(-2, 2, 4, 3); c.fillRect(-1, 5, 2, 2);
      // Cheese highlight & drips
      c.fillStyle = '#fef08a';
      c.fillRect(-3, -3, 2, 1); c.fillRect(1, 0, 2, 1);
      // Pepperoni slices with darker edge
      c.fillStyle = '#b91c1c';
      c.fillRect(-4, -3, 3, 2); c.fillRect(1, -2, 3, 2); c.fillRect(-1, 1, 2, 2);
      c.fillStyle = '#ef4444';
      c.fillRect(-3, -3, 2, 1); c.fillRect(2, -2, 2, 1); c.fillRect(-1, 1, 1, 1);
      c.restore();
    },

    _drawFloppyCorner(c, timeSec) {
      const pct = Math.min(1, Math.max(0, this.memoryUsed / Math.max(1, this.memoryMax)));
      const danger = pct >= 0.8;
      const writing = this.writingPulse > 0.02;
      const x = 26, y = 22;
      c.save();
      c.fillStyle = danger ? '#991b1b' : '#334155'; c.fillRect(x, y, 22, 24);
      c.fillStyle = '#000000'; c.fillRect(x + 18, y, 4, 4);
      c.fillStyle = '#cbd5e1'; c.fillRect(x + 5, y + 1, 11, 7);
      c.fillStyle = '#e2e8f0'; c.fillRect(x + 3, y + 12, 16, 10);
      c.fillStyle = danger ? '#ef4444' : '#4ade80'; c.fillRect(x + 5, y + 15, Math.round(12 * pct), 3);
      if (writing && Math.floor(timeSec * 14) % 2 === 0) {
        c.fillStyle = '#facc15'; c.fillRect(x + 1, y + 20, 3, 3);
      }
      c.fillStyle = danger ? '#fca5a5' : '#d1d5db';
      c.font = 'bold 10px "JetBrains Mono", monospace';
      c.textAlign = 'left'; c.textBaseline = 'top';
      c.fillText(`${Math.round(pct * 100)}%`, x + 28, y + 1);
      c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(x + 28, y + 14, 72, 6);
      c.fillStyle = danger ? '#ef4444' : '#d1d5db'; c.fillRect(x + 28, y + 14, Math.round(72 * pct), 6);
      if (typeof Coop !== 'undefined' && Coop.active) {
        const others = this.getActivePlayersForTerminal(this._terminalId, this._ownerPlayerId);
        if (others.length > 0) {
          const total = others.length + 1;
          const label = others.length === 1
            ? `ПАРАЛЛЕЛЬНО: ${others[0].name.toUpperCase()}`
            : `ПАРАЛЛЕЛЬНО: ${total} ИГР.`;
          c.font = 'bold 9.5px "JetBrains Mono", monospace';
          const tw = c.measureText(label).width;
          const bx = 138, by = 22, bw = Math.ceil(tw) + 26, bh = 22;
          const blink = Math.floor(timeSec * 3.5) % 2 === 0;
          c.fillStyle = 'rgba(20, 14, 6, 0.86)';
          c.fillRect(bx, by, bw, bh);
          c.strokeStyle = '#f59e0b';
          c.lineWidth = 1;
          c.strokeRect(bx, by, bw, bh);
          c.fillStyle = blink ? '#fbbf24' : '#78350f';
          c.fillRect(bx + 8, by + 7, 7, 7);
          c.fillStyle = '#fde68a';
          c.textAlign = 'left'; c.textBaseline = 'middle';
          c.fillText(label, bx + 20, by + 11.5);
        }
      }
      if (this._balanceRec?.active) {
        const blink = Math.floor(timeSec * 4) % 2 === 0;
        c.fillStyle = 'rgba(11, 16, 25, 0.86)';
        c.fillRect(VIEW_W - 188, 18, 164, 22);
        c.strokeStyle = '#34d399';
        c.lineWidth = 1;
        c.strokeRect(VIEW_W - 188, 18, 164, 22);
        c.fillStyle = blink ? '#34d399' : '#065f46';
        c.fillRect(VIEW_W - 180, 25, 7, 7);
        c.fillStyle = '#d1fae5';
        c.font = 'bold 9.5px "JetBrains Mono", monospace';
        c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillText('REC · REACH EXIT TO PROVE', VIEW_W - 168, 29);
      }
      c.restore();
    }
  };

  window.RetroMinigameUI = RetroMinigameUI;
})();
