// runtime-render.js
// Pure runtime rendering & cache helpers shared between Editor and Standalone Web Export:
// - Structure cell prep, ice tile renderer, color shading & horizontal run merging
// - Sprite pixel/vector bitmap caches and drawSpriteContent / drawSmoothVector

const _shadeMemo = new Map();
function shadeHex(hex, amt) {
  const key = hex + '|' + amt;
  let v = _shadeMemo.get(key);
  if (v) return v;
  const n = parseInt(hex.slice(1), 16);
  const f = (x) => Math.max(0, Math.min(255, Math.round(amt < 0 ? x * (1 + amt) : x + (255 - x) * amt)));
  v = `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
  _shadeMemo.set(key, v);
  return v;
}

function _mergeHorizontalRuns(list) {
  const rects = [];
  if (!list.length) return rects;
  const sorted = list.slice().sort((a, b) => (a.y - b.y) || (a.x - b.x));
  let rx = sorted[0].x, ry = sorted[0].y, rw = sorted[0].s, rh = sorted[0].s;
  for (let i = 1; i < sorted.length; i++) {
    const w = sorted[i];
    if (w.y === ry && w.s === rh && Math.abs(rx + rw - w.x) < 0.01) {
      rw += w.s;
    } else {
      rects.push({ x: rx, y: ry, w: rw, h: rh });
      rx = w.x; ry = w.y; rw = w.s; rh = w.s;
    }
  }
  rects.push({ x: rx, y: ry, w: rw, h: rh });
  return rects;
}

function drawIceCell(c, x, y, s, baseHex, alt, isSide) {
  const hex = (typeof baseHex === 'string' && /^#[0-9a-f]{6}$/i.test(baseHex)) ? baseHex : '#7dd3fc';
  const pad = 0.08;
  const g = c.createLinearGradient(x, y, x + s, y + s);
  g.addColorStop(0, shadeHex(hex, alt ? 0.50 : 0.62));
  g.addColorStop(0.52, shadeHex(hex, alt ? -0.02 : 0.12));
  g.addColorStop(1, shadeHex(hex, alt ? -0.24 : -0.14));
  c.fillStyle = g;
  c.fillRect(x, y, s + pad, s + pad);

  // Subtle deterministic hash per cell for frost cracks & crystal glints
  const ix = Math.round(x / Math.max(1, s));
  const iy = Math.round(y / Math.max(1, s));
  const h = Math.abs(Math.imul(ix * 374761393 + iy * 668265263, 1274126177)) >>> 0;

  c.save();
  c.beginPath();
  c.rect(x, y, s, s);
  c.clip();

  // Diagonal glossy sheen streaks
  c.fillStyle = 'rgba(255, 255, 255, 0.28)';
  c.beginPath();
  c.moveTo(x + s * 0.10, y);
  c.lineTo(x + s * 0.34, y);
  c.lineTo(x, y + s * 0.34);
  c.lineTo(x, y + s * 0.10);
  c.closePath();
  c.fill();

  c.fillStyle = 'rgba(255, 255, 255, 0.18)';
  c.beginPath();
  c.moveTo(x + s * 0.58, y);
  c.lineTo(x + s * 0.72, y);
  c.lineTo(x, y + s * 0.72);
  c.lineTo(x, y + s * 0.58);
  c.closePath();
  c.fill();

  // Subtle internal frost cracks
  c.strokeStyle = 'rgba(224, 242, 254, 0.58)';
  c.lineWidth = Math.max(0.6, s * 0.045);
  c.lineCap = 'round';
  const variant = h & 3;
  c.beginPath();
  if (variant === 0) {
    c.moveTo(x + s * 0.20, y + s * 0.28);
    c.lineTo(x + s * 0.44, y + s * 0.42);
    c.lineTo(x + s * 0.38, y + s * 0.66);
    c.moveTo(x + s * 0.44, y + s * 0.42);
    c.lineTo(x + s * 0.68, y + s * 0.36);
  } else if (variant === 1) {
    c.moveTo(x + s * 0.76, y + s * 0.22);
    c.lineTo(x + s * 0.56, y + s * 0.50);
    c.lineTo(x + s * 0.72, y + s * 0.76);
    c.moveTo(x + s * 0.56, y + s * 0.50);
    c.lineTo(x + s * 0.30, y + s * 0.56);
  } else if (variant === 2) {
    c.moveTo(x + s * 0.26, y + s * 0.74);
    c.lineTo(x + s * 0.50, y + s * 0.52);
    c.lineTo(x + s * 0.76, y + s * 0.62);
  } else {
    c.moveTo(x + s * 0.22, y + s * 0.20);
    c.lineTo(x + s * 0.46, y + s * 0.34);
    c.moveTo(x + s * 0.58, y + s * 0.72);
    c.lineTo(x + s * 0.80, y + s * 0.56);
  }
  c.stroke();

  // Deep shadow hairline fracture for frozen depth
  c.strokeStyle = 'rgba(3, 105, 161, 0.24)';
  c.lineWidth = Math.max(0.5, s * 0.032);
  c.beginPath();
  c.moveTo(x + s * 0.68, y + s * 0.78);
  c.lineTo(x + s * 0.84, y + s * 0.64);
  c.stroke();

  // Crisp frost crystal sparkle dot
  if ((h & 7) < 5) {
    const sx = x + s * (0.22 + ((h >>> 4) & 7) * 0.075);
    const sy = y + s * (0.20 + ((h >>> 8) & 7) * 0.075);
    const sr = Math.max(0.8, s * 0.08);
    c.fillStyle = 'rgba(255, 255, 255, 0.82)';
    c.fillRect(sx - sr * 0.35, sy - sr, sr * 0.7, sr * 2);
    c.fillRect(sx - sr, sy - sr * 0.35, sr * 2, sr * 0.7);
  }

  // Crisp frosty inner rim
  const rim = Math.max(0.8, Math.min(2.2, s * 0.09));
  c.fillStyle = isSide ? 'rgba(240, 249, 255, 0.82)' : 'rgba(240, 249, 255, 0.55)';
  c.fillRect(x, y, s, rim);
  c.fillStyle = 'rgba(224, 242, 254, 0.36)';
  c.fillRect(x, y, rim, s);
  c.fillStyle = 'rgba(2, 132, 199, 0.34)';
  c.fillRect(x, y + s - rim, s, rim);
  c.fillRect(x + s - rim, y, rim, s);
  c.restore();
}

function prepBuild(cells) {
  const floors = [], ices = [], walls = [], waters = [];
  const wallSet = new Set(), floorSet = new Set(), iceSet = new Set(), solidSet = new Set();
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const key = c.x + ',' + c.y;
    if (c.k === 'wall') {
      walls.push(c);
      wallSet.add(key);
      solidSet.add(key);
    } else if (c.k === 'water') {
      waters.push(c);
      solidSet.add(key);
    } else if (c.k === 'ice') {
      ices.push(c);
      floors.push(c);
      iceSet.add(key);
      floorSet.add(key);
    } else {
      floors.push(c);
      floorSet.add(key);
    }
  }
  const sideSolids = walls.concat(floors);
  const opaqueWallRects = _mergeHorizontalRuns(walls);
  const opaqueSolidRects = _mergeHorizontalRuns(sideSolids);
  return { floors, ices, walls, waters, wallSet, floorSet, iceSet, solidSet, sideSolids, opaqueWallRects, opaqueSolidRects };
}

const _prepCache = new WeakMap();
function disposePrep(cells) {
  if (!cells) return;
  const p = _prepCache.get(cells);
  if (p && p._dl && p._dl.dispose) p._dl.dispose();
  _prepCache.delete(cells);
}
function getPrep(o) {
  let p = _prepCache.get(o.cells);
  if (!p) { p = prepBuild(o.cells); _prepCache.set(o.cells, p); }
  return p;
}

const spriteCache = new Map();
const vectorSpriteCache = new Map();
const _spritePixMeta = new WeakMap();
const MAX_VECTOR_SPRITE_CACHE = 160;

function clearSpriteCaches() {
  for (const cv of spriteCache.values()) {
    if (cv) { cv.width = 0; cv.height = 0; }
  }
  spriteCache.clear();
  for (const entry of vectorSpriteCache.values()) {
    if (entry && entry.cv) { entry.cv.width = 0; entry.cv.height = 0; }
  }
  vectorSpriteCache.clear();
}

function invalidateSprite(id) {
  const sc = spriteCache.get(id);
  if (sc) { sc.width = 0; sc.height = 0; }
  spriteCache.delete(id);
  const sp = typeof Level !== 'undefined' ? Level.data?.sprites?.[id] : null;
  if (sp) sp._ver = (sp._ver || 0) + 1;
  const prefix = id + '|';
  for (const [key, entry] of vectorSpriteCache.entries()) {
    if (key.startsWith(prefix)) {
      if (entry && entry.cv) { entry.cv.width = 0; entry.cv.height = 0; }
      vectorSpriteCache.delete(key);
    }
  }
  if (typeof FX !== 'undefined') FX.clearCaches();
}

function getSpriteBitmap(sprite) {
  let cv = spriteCache.get(sprite.id);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(sprite.w));
  cv.height = Math.max(1, Math.round(sprite.h));
  const cx = cv.getContext('2d');
  if (!cx) { cv.width = 0; cv.height = 0; return null; }
  cx.imageSmoothingEnabled = false;

  let allOpaque = !!(sprite.pixels && sprite.pixels.length >= sprite.w * sprite.h);
  if (sprite.pixels) {
    for (let y = 0; y < sprite.h; y++) {
      for (let x = 0; x < sprite.w; x++) {
        const col = sprite.pixels[y * sprite.w + x];
        if (col) {
          cx.fillStyle = col; cx.fillRect(x, y, 1, 1);
          if (allOpaque && !(typeof col === 'string' && col.charCodeAt(0) === 35 && col.length <= 7)) {
            allOpaque = false;
          }
        } else {
          allOpaque = false;
        }
      }
    }
  }
  cv._isOpaqueRect = allOpaque && (!sprite.vectors || sprite.vectors.length === 0);

  spriteCache.set(sprite.id, cv);
  return cv;
}

function getVectorSpriteBitmap(sprite, tierScale) {
  const key = `${sprite.id}|${tierScale}`;
  let entry = vectorSpriteCache.get(key);
  if (entry) {
    vectorSpriteCache.delete(key);
    vectorSpriteCache.set(key, entry);
    return entry;
  }

  let minX = 0, minY = 0, maxX = Math.max(1, sprite.w), maxY = Math.max(1, sprite.h);
  for (const v of sprite.vectors) {
    const r = Math.hypot(v.w || 0, v.h || 0) * 0.5 + 3;
    if (v.x - r < minX) minX = v.x - r;
    if (v.y - r < minY) minY = v.y - r;
    if (v.x + r > maxX) maxX = v.x + r;
    if (v.y + r > maxY) maxY = v.y + r;
  }
  minX = Math.floor(minX); minY = Math.floor(minY);
  maxX = Math.ceil(maxX); maxY = Math.ceil(maxY);
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  const maxPixScale = Math.sqrt(8388608 / (bw * bh));
  const fitScale = Math.min(tierScale, 4096 / bw, 4096 / bh, maxPixScale);
  const pw = Math.max(1, Math.ceil(bw * fitScale));
  const ph = Math.max(1, Math.ceil(bh * fitScale));

  const cv = document.createElement('canvas');
  cv.width = pw;
  cv.height = ph;
  const cx = cv.getContext('2d');
  if (!cx) { cv.width = 0; cv.height = 0; return null; }
  cx.scale(pw / bw, ph / bh);
  cx.translate(-minX, -minY);
  sprite.vectors.forEach((v) => drawSmoothVector(cx, v));

  entry = { cv, minX, minY, bw, bh, fitScale };
  if (vectorSpriteCache.size >= MAX_VECTOR_SPRITE_CACHE) {
    const oldestKey = vectorSpriteCache.keys().next().value;
    const oldest = vectorSpriteCache.get(oldestKey);
    if (oldest && oldest.cv) { oldest.cv.width = 0; oldest.cv.height = 0; }
    vectorSpriteCache.delete(oldestKey);
  }
  vectorSpriteCache.set(key, entry);
  return entry;
}

function drawSmoothVector(ctx, v) {
  ctx.save();
  ctx.translate(v.x, v.y);
  if (v.rotation) ctx.rotate((v.rotation || 0) * Math.PI / 180);

  ctx.globalAlpha = (ctx.globalAlpha || 1) * (v.opacity !== undefined ? v.opacity : 1.0);

  ctx.fillStyle = v.color;
  ctx.strokeStyle = v.color;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const hw = Math.max(0.1, v.w / 2);
  const hh = Math.max(0.1, v.h / 2);

  if (v.type === 'circle') {
    ctx.beginPath();
    ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2);
    if (v.fill) ctx.fill(); else ctx.stroke();
  } else if (v.type === 'rect') {
    if (v.fill) ctx.fillRect(-hw, -hh, v.w, v.h);
    else ctx.strokeRect(-hw, -hh, v.w, v.h);
  } else if (v.type === 'triangle') {
    ctx.beginPath();
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw, hh);
    ctx.lineTo(-hw, hh);
    ctx.closePath();
    if (v.fill) ctx.fill(); else ctx.stroke();
  }
  ctx.restore();
}

function drawSpriteContent(c, sprite, w, h, camZoom = 0) {
  c.save();
  if (sprite.vectors && sprite.vectors.length) {
    const sw = Math.max(1, sprite.w);
    const sh = Math.max(1, sprite.h);
    const sx = w / sw;
    const sy = h / sh;
    const isEditingThis = typeof SpriteEditor !== 'undefined' && SpriteEditor.active && SpriteEditor.staged && sprite.id === SpriteEditor.staged.id;

    let cached = null;
    let pxPerSpriteUnit = 1;
    if (!isEditingThis && sprite.id) {
      if (camZoom > 0) {
        const maxS = Math.abs(sx) > Math.abs(sy) ? Math.abs(sx) : Math.abs(sy);
        pxPerSpriteUnit = camZoom * maxS;
        if (pxPerSpriteUnit < 1) pxPerSpriteUnit = 1;
      } else if (typeof c.getTransform === 'function') {
        const m = c.getTransform();
        pxPerSpriteUnit = Math.max(Math.hypot(m.a, m.b) * sx, Math.hypot(m.c, m.d) * sy, 1);
      } else {
        pxPerSpriteUnit = Math.max(Math.abs(sx), Math.abs(sy), 1);
      }
      const tier = pxPerSpriteUnit <= 1 ? 1 : pxPerSpriteUnit <= 2 ? 2 : pxPerSpriteUnit <= 4 ? 4 : pxPerSpriteUnit <= 8 ? 8 : pxPerSpriteUnit <= 16 ? 16 : 32;
      cached = getVectorSpriteBitmap(sprite, tier);
      if (cached && cached.fitScale < pxPerSpriteUnit * 0.55 && sprite.vectors.length <= 48) {
        cached = null;
      }
    }

    if (cached) {
      c.save();
      c.translate(-w / 2, -h / 2);
      c.scale(sx, sy);
      c.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in c) c.imageSmoothingQuality = (camZoom > 0 && camZoom < 0.75) ? 'medium' : 'high';
      c.drawImage(cached.cv, cached.minX, cached.minY, cached.bw, cached.bh);
      c.restore();
    } else {
      c.save();
      c.translate(-w / 2, -h / 2);
      c.scale(sx, sy);
      sprite.vectors.forEach((v) => drawSmoothVector(c, v));
      c.restore();
    }
  }

  let meta = _spritePixMeta.get(sprite);
  if (!meta || meta.pixRef !== sprite.pixels) {
    meta = {
      pixRef: sprite.pixels,
      hasPixels: !!(Array.isArray(sprite.pixels) && sprite.pixels.some(Boolean))
    };
    _spritePixMeta.set(sprite, meta);
  }
  if (meta.hasPixels) {
    c.imageSmoothingEnabled = false;
    const bmp = getSpriteBitmap(sprite);
    if (bmp) c.drawImage(bmp, -w / 2, -h / 2, w, h);
  }
  c.restore();
}
