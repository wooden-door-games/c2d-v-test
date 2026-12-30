// items.js — изображения, предметы, отрисовка в руке, конус, батарейка
const HAND = { x: 14, y: 4 };            // точка кисти в системе персонажа
const rad = d => d * Math.PI / 180;

// Короткий одноразовый звук из Audio по id (громкость и скорость берутся из ассета)
const SFX = {
  play(id, vol = 1) {
    if (!id || typeof Howl === 'undefined') return;
    const a = (Level.data.audio || []).find(s => s.id === id);
    if (!a?.dataUrl) return;
    const h = new Howl({ src: [a.dataUrl], volume: Math.max(0, Math.min(1, (a.volume ?? 1) * vol)), rate: a.playbackRate || 1 });
    h.once('end', () => h.unload());
    h.play();
  }
};

const ImageStore = {
  cache: new Map(),
  get(id) {
    const rec = Level.data.images?.[id]; if (!rec) return null;
    let e = this.cache.get(id);
    if (!e || e.src !== rec.dataUrl) {
      const img = new Image();
      img.onload = () => {
        if (typeof Viewport !== 'undefined') Viewport.invalidateScene();
        if (typeof Explorer !== 'undefined') Explorer.renderProps();
      };
      img.src = rec.dataUrl;
      e = { img, src: rec.dataUrl }; this.cache.set(id, e);
    }
    return e.img.complete && e.img.naturalWidth ? e.img : null;
  },
  prune(validImages) {
    if (!validImages) { this.cache.clear(); return; }
    for (const id of this.cache.keys()) {
      if (!validImages[id]) this.cache.delete(id);
    }
  },
  // Читает файл, уменьшает до maxSide, сохраняет как PNG (с прозрачностью)
  fromFile(file, maxSide = 512, parent = null) {
    return new Promise((resolve, reject) => {
      const rd = new FileReader();
      rd.onerror = reject;
      rd.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const k = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
          const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
          const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
          const cx = cv.getContext('2d');
          cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
          cx.drawImage(img, 0, 0, w, h);
          resolve({ id: Level.newId('img'), name: file.name.replace(/\.[^/.]+$/, ''), dataUrl: cv.toDataURL('image/png'), w, h, parent: parent || null });
        };
        img.src = rd.result;
      };
      rd.readAsDataURL(file);
    });
  }
};

const ItemDefs = {
  create(kind = 'item') {
    const n = Object.keys(Level.data.items).length + 1;
    const d = {
      id: Level.newId('itm'), name: (kind === 'flashlight' ? 'Flashlight' : 'Item') + n, kind,
      displayName: '', imageId: null, iconImageId: null, size: 28,
      grip: { x: 0.5, y: 0.5 }, holdRot: 0, flipX: false, flipY: false,
      cone: { x: 0.92, y: 0.5, angle: 0, length: 240, spread: 55, intensity: 0.85, color: '#fff1c2' },
      sideView: {
        imageId: null, size: 28,
        grip: { x: 0.5, y: 0.5 }, holdRot: 0, flipX: false, flipY: false,
        cone: { x: 0.92, y: 0.5, angle: 0 }
      },
      battery: { enabled: true, duration: 120 },
      sounds: { on: null, off: null, volume: 1 }
    };
    Level.data.items[d.id] = d; return d;
  },
  ensureViews(d) {
    if (!d || typeof d !== 'object') return d;
    d.displayName ??= '';
    d.size = Number.isFinite(Number(d.size)) ? Number(d.size) : 28;
    d.grip ||= { x: 0.5, y: 0.5 };
    d.holdRot = Number.isFinite(Number(d.holdRot)) ? Number(d.holdRot) : 0;
    d.flipX = !!d.flipX;
    d.flipY = !!d.flipY;
    d.cone = { x: 0.92, y: 0.5, angle: 0, length: 240, spread: 55, intensity: 0.85, color: '#fff1c2', ...(d.cone || {}) };
    if (!d.sideView || typeof d.sideView !== 'object') {
      d.sideView = {
        imageId: d.imageId ?? null,
        size: d.size,
        grip: { x: d.grip.x ?? 0.5, y: d.grip.y ?? 0.5 },
        holdRot: d.holdRot,
        flipX: d.flipX,
        flipY: d.flipY,
        cone: { x: d.cone.x ?? 0.92, y: d.cone.y ?? 0.5, angle: d.cone.angle ?? 0 }
      };
    } else {
      const sv = d.sideView;
      if (sv.imageId === undefined) sv.imageId = d.imageId ?? null;
      sv.size = Number.isFinite(Number(sv.size)) ? Number(sv.size) : d.size;
      sv.grip = { x: sv.grip?.x ?? d.grip.x ?? 0.5, y: sv.grip?.y ?? d.grip.y ?? 0.5 };
      sv.holdRot = Number.isFinite(Number(sv.holdRot)) ? Number(sv.holdRot) : d.holdRot;
      sv.flipX = !!sv.flipX;
      sv.flipY = !!sv.flipY;
      sv.cone = {
        x: sv.cone?.x ?? d.cone.x ?? 0.92,
        y: sv.cone?.y ?? d.cone.y ?? 0.5,
        angle: sv.cone?.angle ?? d.cone.angle ?? 0
      };
    }
    return d;
  },
  label(def) { return (def && ((def.displayName || '').trim() || def.name)) || ''; },
  find(key) {
    const all = Level.data.items || {};
    return all[key] || Object.values(all).find(i => i.name === key) || null;
  }
};

const ItemRender = {
  viewCfg(def, isSide = false) {
    if (!def) return null;
    if (isSide && def.sideView) {
      const sv = def.sideView;
      return {
        imageId: sv.imageId !== undefined ? sv.imageId : def.imageId,
        size: Number.isFinite(Number(sv.size)) ? Number(sv.size) : def.size,
        grip: sv.grip || def.grip || { x: 0.5, y: 0.5 },
        holdRot: Number.isFinite(Number(sv.holdRot)) ? Number(sv.holdRot) : (def.holdRot || 0),
        flipX: !!sv.flipX,
        flipY: !!sv.flipY,
        cone: {
          ...(def.cone || {}),
          x: sv.cone?.x ?? def.cone?.x ?? 0.92,
          y: sv.cone?.y ?? def.cone?.y ?? 0.5,
          angle: sv.cone?.angle ?? def.cone?.angle ?? 0
        }
      };
    }
    return def;
  },
  dims(v, img) { const W = v.size; return { W, H: img ? W * img.naturalHeight / img.naturalWidth : W }; },

  // c уже в точке кисти и повёрнут по взгляду персонажа
  drawHeld(c, def, handColor, isSide = false) {
    const v = this.viewCfg(def, isSide);
    const img = v ? ImageStore.get(v.imageId) : null;
    if (!img) return false;
    const { W, H } = this.dims(v, img);
    c.save(); c.rotate(rad(v.holdRot));
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    const sx = v.flipX ? -1 : 1, sy = v.flipY ? -1 : 1;
    if (sx !== 1 || sy !== 1) c.scale(sx, sy);
    const gx = v.flipX ? (1 - v.grip.x) : v.grip.x;
    const gy = v.flipY ? (1 - v.grip.y) : v.grip.y;
    c.drawImage(img, -gx * W, -gy * H, W, H); c.restore();          // предмет
    return true;
  },

  // Иконка в слот инвентаря (вписывается в box x box)
  drawIcon(c, def, box) {
    const fallbackId = def.iconImageId || def.imageId || def.sideView?.imageId;
    const img = ImageStore.get(fallbackId); if (!img) return false;
    const s = Math.min(box / img.naturalWidth, box / img.naturalHeight);
    c.save(); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(img, -img.naturalWidth * s / 2, -img.naturalHeight * s / 2, img.naturalWidth * s, img.naturalHeight * s);
    c.restore(); return true;
  },

  coneOrigin(def, px, py, pAngle, isSide = false, facing = 1) {
    const v = this.viewCfg(def, isSide);
    const img = ImageStore.get(v.imageId), { W, H } = this.dims(v, img);
    if (isSide) {
      const f = facing < 0 ? -1 : 1;
      const r = rad(v.holdRot);
      const cos = Math.cos(r), sin = Math.sin(r);
      const lx = (v.cone.x - v.grip.x) * W, ly = (v.cone.y - v.grip.y) * H;
      const dx = HAND.x + lx * cos - ly * sin;
      const dy = HAND.y + lx * sin + ly * cos;
      const dirBase = r + rad(v.cone.angle);
      return {
        x: px + f * dx,
        y: py + dy,
        dir: f >= 0 ? dirBase : (Math.PI - dirBase)
      };
    }
    const hx = px + Math.cos(pAngle) * HAND.x - Math.sin(pAngle) * HAND.y;
    const hy = py + Math.sin(pAngle) * HAND.x + Math.cos(pAngle) * HAND.y;
    const a = pAngle + rad(v.holdRot);
    const lx = (v.cone.x - v.grip.x) * W, ly = (v.cone.y - v.grip.y) * H;
    return { x: hx + Math.cos(a) * lx - Math.sin(a) * ly, y: hy + Math.sin(a) * lx + Math.cos(a) * ly, dir: a + rad(v.cone.angle) };
  },

  // ---- Луч фонарика: запечённая текстура (радиальный спад × угловой мягкий край) ----
  _beamTex: new Map(),
  _mix(hex, t) {
    const n = parseInt((hex || '#ffffff').replace('#', '').padEnd(6, 'f').slice(0, 6), 16);
    const f = x => Math.round(x + (255 - x) * t);
    return `${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)}`;
  },
  beamTex(def) {
    const L = Math.max(20, def.cone.length), spread = def.cone.spread, col = def.cone.color;
    const key = [L, spread, col].join('|');
    let e = this._beamTex.get(def.id);
    if (e && e.key === key) return e;
    const S = Math.min(1, 1024 / (L * 2)), size = Math.max(8, Math.ceil(L * 2 * S)), R = size / 2, half = rad(spread) / 2;
    const make = stops => {
      const cv = document.createElement('canvas'); cv.width = cv.height = size;
      const g = cv.getContext('2d');
      const rg = g.createRadialGradient(R, R, 0, R, R, R);
      stops.forEach(([p, col2]) => rg.addColorStop(p, col2));
      g.fillStyle = rg; g.fillRect(0, 0, size, size);
      if (g.createConicGradient) {              // мягкие боковые края конуса
        const w = (half * 2) / (Math.PI * 2);
        const cg = g.createConicGradient(((-half) + Math.PI * 2) % (Math.PI * 2), R, R);
        const N = 28;
        for (let i = 0; i <= N; i++) { const u = i / N; cg.addColorStop(u * w, `rgba(0,0,0,${Math.pow(Math.sin(Math.PI * u), 0.55)})`); }
        cg.addColorStop(Math.min(1, w + 0.0005), 'rgba(0,0,0,0)'); cg.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalCompositeOperation = 'destination-in'; g.fillStyle = cg; g.fillRect(0, 0, size, size);
      } else {                                    // запасной вариант: жёсткий клин
        g.globalCompositeOperation = 'destination-in'; g.fillStyle = '#000';
        g.beginPath(); g.moveTo(R, R); g.arc(R, R, R, -half, half); g.closePath(); g.fill();
      }
      return cv;
    };
    const warm = this._mix(col, 0.55), tint = this._mix(col, 0);
    const mask = make([[0, 'rgba(0,0,0,1)'], [0.12, 'rgba(0,0,0,0.98)'], [0.35, 'rgba(0,0,0,0.85)'], [0.6, 'rgba(0,0,0,0.55)'], [0.8, 'rgba(0,0,0,0.25)'], [0.93, 'rgba(0,0,0,0.08)'], [1, 'rgba(0,0,0,0)']]);
    const color = make([[0, `rgba(${warm},0.55)`], [0.12, `rgba(${warm},0.40)`], [0.4, `rgba(${tint},0.20)`], [0.7, `rgba(${tint},0.08)`], [1, `rgba(${tint},0)`]]);
    e = { key, mask, color };
    this._beamTex.set(def.id, e);
    return e;
  },

  // Луч в игре: poly — видимая область [x0,y0,...] (с учётом стен) или null.
  // cut = true: вырезает темноту (destination-out), иначе добавляет цветной свет (screen).
  drawBeam(c, def, o, alpha, poly, cut, k = 1) {
    const t = this.beamTex(def), L = Math.max(20, def.cone.length) * k, col = def.cone.color;
    c.save();
    c.globalCompositeOperation = cut ? 'destination-out' : 'screen';
    // Ореол у линзы (без отсечения — он маленький)
    const hr = Math.min(L * 0.26, 52 * k), hg = c.createRadialGradient(o.x, o.y, 0, o.x, o.y, hr);
    if (cut) { hg.addColorStop(0, `rgba(0,0,0,${0.55 * alpha})`); hg.addColorStop(1, 'rgba(0,0,0,0)'); }
    else { hg.addColorStop(0, hexToRgba(col, 0.28 * alpha)); hg.addColorStop(1, hexToRgba(col, 0)); }
    c.fillStyle = hg; c.beginPath(); c.arc(o.x, o.y, hr, 0, Math.PI * 2); c.fill();
    // Сам луч
    if (poly && poly.length >= 6) {
      c.beginPath(); c.moveTo(poly[0], poly[1]);
      for (let i = 2; i < poly.length; i += 2) c.lineTo(poly[i], poly[i + 1]);
      c.closePath(); c.clip();
    }
    c.globalAlpha = Math.max(0, Math.min(1, alpha));
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.translate(o.x, o.y); c.rotate(o.dir);
    c.drawImage(cut ? t.mask : t.color, -L, -L, L * 2, L * 2);
    c.restore();
  },

  drawCone(c, def, o, alpha, k = 1) { this.drawBeam(c, def, o, alpha, null, false, k); }
};

const BatteryHUD = {
  draw(c, cv, b, t) {
    const w = 66, h = 28, x = cv.width - w - 36, y = cv.height - h - 40;
    const ch = Math.max(0, Math.min(1, b.shown));
    const col = ch > 0.5 ? '#4ade80' : ch > 0.2 ? '#facc15' : '#f87171';
    const pulse = ch <= 0.2 && b.on ? 0.55 + 0.45 * Math.sin(t * 7) : 1;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
    c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    c.globalAlpha = b.alpha;
    c.font = 'bold 16px "JetBrains Mono", monospace';
    const pct = Math.round(ch * 100) + '%';
    c.fillStyle = 'rgba(0,0,0,.7)'; c.fillText(pct, x + w / 2 + 1, y - 8);
    c.globalAlpha = b.alpha * pulse; c.fillStyle = col; c.fillText(pct, x + w / 2, y - 9);
    c.globalAlpha = b.alpha;
    c.fillStyle = col; c.beginPath(); c.roundRect(x - 6, y + h / 2 - 6, 6, 12, 2); c.fill();   // контакт слева
    c.fillStyle = 'rgba(15,17,24,.92)'; c.strokeStyle = col; c.lineWidth = 2;
    c.beginPath(); c.roundRect(x, y, w, h, 6); c.fill(); c.stroke();
    const n = 4, gap = 3, ix = x + 5, iy = y + 5, ih = h - 10, cw = (w - 10 - gap * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      c.fillStyle = 'rgba(255,255,255,.07)'; c.beginPath(); c.roundRect(ix + i * (cw + gap), iy, cw, ih, 2); c.fill();
    }
    c.shadowColor = col; c.shadowBlur = b.on ? 8 : 0; c.fillStyle = col; c.globalAlpha = b.alpha * pulse;
    for (let i = 0; i < n; i++) {
      const f = Math.max(0, Math.min(1, ch * n - i));
      if (f > 0) { c.beginPath(); c.roundRect(ix + i * (cw + gap), iy, cw * f, ih, 2); c.fill(); }
    }
    c.shadowBlur = 0; c.globalAlpha = b.alpha;
    c.font = '600 10px Inter, sans-serif'; c.fillStyle = b.on ? '#fde68a' : '#94a3b8';
    c.fillText('F · ' + (b.on ? 'ВКЛ' : 'ВЫКЛ'), x + w / 2, y + h + 16);
    c.restore();
  }
};

const PipesMinigameHUD = {
  _lerp(a, b, t) { return a + (b - a) * t; },
  _mixHex(c1, c2, t) {
    const k = Math.max(0, Math.min(1, t));
    const r = Math.round(this._lerp(c1[0], c2[0], k));
    const g = Math.round(this._lerp(c1[1], c2[1], k));
    const b = Math.round(this._lerp(c1[2], c2[2], k));
    return `rgb(${r},${g},${b})`;
  },
  getMetrics(cv, pm, hasInventory = false, hasSelectedItem = false) {
    if (!pm || (!pm.active && pm.slide <= 0.002)) {
      return { active: false, ease: 0, bottomSafe: 0, pipeW: 38, pipeH: 56, gap: 18, topFromBottom: 0 };
    }
    const s = Math.max(0, Math.min(1, pm.slide));
    const ease = 1 - Math.pow(1 - s, 3);
    const total = Math.max(1, pm.totalPipes | 0);
    const maxAvailW = Math.max(200, (cv?.width || 800) - 48);
    let pipeW = 38, pipeH = 56, gap = 18;
    const rawW = total * pipeW + (total - 1) * gap;
    if (rawW > maxAvailW) {
      const k = maxAvailW / rawW;
      pipeW = Math.max(24, Math.floor(pipeW * k));
      pipeH = Math.max(40, Math.floor(pipeH * (0.5 + 0.5 * k)));
      gap = Math.max(8, Math.floor(gap * k));
    }
    const bottomSafe = hasInventory ? (hasSelectedItem ? 122 : 92) : 26;
    const topFromBottom = (bottomSafe + pipeH) * ease;
    return { active: true, ease, bottomSafe, pipeW, pipeH, gap, topFromBottom };
  },
  draw(c, cv, pm, tNow, hasInventory = false, hasSelectedItem = false) {
    if (!pm || (!pm.active && pm.slide <= 0.002)) return;
    const metrics = this.getMetrics(cv, pm, hasInventory, hasSelectedItem);
    const ease = metrics.ease;
    const total = Math.max(1, pm.totalPipes | 0);
    const rem = Math.max(0, pm.remaining || 0);
    const dur = Math.max(0.001, pm.duration || 1);
    const frac = Math.max(0, Math.min(1, rem / dur));

    const isWin = pm.result === 'completed';
    const isFail = pm.result === 'failed';
    const urgent = !isWin && (isFail || rem <= 10 || frac <= 0.2);
    const pulse = urgent && !isFail ? (0.58 + 0.42 * Math.sin(tNow * 8)) : 1;

    const timerCol = isWin ? '#4ade80' : (urgent ? '#f87171' : '#f8fafc');

    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);

    // ---------------------------------------------------------
    // 1. TOP-CENTER MINIMAL TIMER (0:59) — no card or container
    // ---------------------------------------------------------
    const dispSec = isFail ? 0 : Math.ceil(rem);
    const mins = Math.floor(dispSec / 60);
    const secs = dispSec % 60;
    const timeStr = `${mins}:${String(secs).padStart(2, '0')}`;

    const timerTargetY = 30;
    const timerStartY = -36;
    const timerY = timerStartY + (timerTargetY - timerStartY) * ease;
    const timerX = cv.width / 2;

    c.save();
    c.globalAlpha = ease * (urgent && !isFail ? pulse : 1);
    c.font = 'bold 28px "JetBrains Mono", monospace';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = 5;
    c.strokeStyle = 'rgba(10, 12, 18, 0.88)';
    c.strokeText(timeStr, timerX, timerY);
    c.shadowColor = isWin ? 'rgba(74, 222, 128, 0.45)' : (urgent ? 'rgba(248, 113, 113, 0.45)' : 'rgba(0, 0, 0, 0.4)');
    c.shadowBlur = 10;
    c.fillStyle = timerCol;
    c.fillText(timeStr, timerX, timerY);
    c.restore();

    // ---------------------------------------------------------
    // 2. BOTTOM-CENTER VERTICAL FLANGED PIPES (1, 2, 3...) — no tray box
    // ---------------------------------------------------------
    const { pipeW, pipeH, gap, bottomSafe } = metrics;

    const totalW = total * pipeW + (total - 1) * gap;
    const startX = (cv.width - totalW) / 2;
    const targetY = cv.height - pipeH - bottomSafe;
    const startY = cv.height + 24;
    const baseY = startY + (targetY - startY) * ease;

    const RED_RGB = [248, 113, 113];
    const GRN_RGB = [74, 222, 128];

    const capW = pipeW;
    const capH = Math.max(5, Math.round(pipeH * 0.13));
    const colW = Math.round(pipeW * 0.72);
    const colH = Math.max(3, Math.round(pipeH * 0.08));
    const bodyW = Math.round(pipeW * 0.54);
    const bodyH = pipeH - (capH + colH) * 2;
    const lw = pipeW >= 32 ? 2.2 : 1.8;

    for (let i = 0; i < total; i++) {
      const px = startX + i * (pipeW + gap);
      const midX = px + pipeW / 2;
      const py = baseY;
      const anim = Math.max(0, Math.min(1, pm.pipeAnim?.[i] ?? (pm.activated?.[i] ? 1 : 0)));
      const pipeCol = this._mixHex(RED_RGB, GRN_RGB, anim);

      const yTopCap = py;
      const yTopCol = yTopCap + capH;
      const yBody = yTopCol + colH;
      const yBotCol = yBody + bodyH;
      const yBotCap = yBotCol + colH;

      c.save();
      c.globalAlpha = ease;
      c.lineJoin = 'round';
      c.lineWidth = lw;
      c.strokeStyle = pipeCol;
      c.shadowColor = pipeCol;
      c.shadowBlur = anim > 0.5 ? 10 : 6;

      // Dark translucent silhouette fill (consistent with BatteryHUD)
      c.fillStyle = 'rgba(15, 17, 24, 0.9)';

      // 1. Vertical pipe shaft
      c.beginPath();
      c.rect(midX - bodyW / 2, yBody - 1, bodyW, bodyH + 2);
      c.fill();
      c.stroke();

      // 2. Top & bottom inner collars
      c.beginPath();
      c.roundRect(midX - colW / 2, yTopCol, colW, colH + 1, 1.5);
      c.fill();
      c.stroke();

      c.beginPath();
      c.roundRect(midX - colW / 2, yBotCol - 1, colW, colH + 1, 1.5);
      c.fill();
      c.stroke();

      // 3. Top & bottom wide pipe flanges
      c.beginPath();
      c.roundRect(midX - capW / 2, yTopCap, capW, capH, 2.5);
      c.fill();
      c.stroke();

      c.beginPath();
      c.roundRect(midX - capW / 2, yBotCap, capW, capH, 2.5);
      c.fill();
      c.stroke();

      // 4. Number inside the pipe barrel
      c.shadowBlur = 0;
      const fs = Math.max(11, Math.round(bodyW * 0.72));
      c.font = `bold ${fs}px "JetBrains Mono", monospace`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = 'rgba(0, 0, 0, 0.75)';
      c.fillText(String(i + 1), midX + 0.8, yBody + bodyH / 2 + 1);
      c.fillStyle = pipeCol;
      c.fillText(String(i + 1), midX, yBody + bodyH / 2);

      c.restore();
    }

    c.restore();
  }
};