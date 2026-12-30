// game-ui.js
// UIWindow — готовое игровое окно как компонент. Окна создаются в Explorer -> UI -> New Window,
// а в скрипте открываются по имени:   UI:open("Computer")
// Общий стиль (UI -> Default Style) действует на все окна; у окна можно включить свой стиль (Custom Style).
//
// Разметка текста:  **жирный**  *курсив*  __подчёркнутый__  ~~зачёркнутый~~
//                   {#f87171|цветной}  {red|цветной}  {красный|цветной}  - пункт списка
const UI_THEME_DEFAULTS = {
  width: 460, fontSize: 14, headingSize: 30, radius: 6, opacity: 0.97,
  font: 'sans',                                   // sans | mono | serif
  bg: '#14161c', border: '#3a3f4f',
  titleBg: '#1d2029', titleColor: '#cbd2e0',
  textColor: '#cfd5e3', accent: '#60a5fa'
};

const UI_THEME_PRESETS = {
  dark: { ...UI_THEME_DEFAULTS },
  terminal: { font: 'mono', bg: '#04100a', border: '#1f8f4a', titleBg: '#0a2314', titleColor: '#4ade80', textColor: '#a7f3c0', accent: '#86efac', radius: 2 },
  amber: { font: 'serif', bg: '#1a1208', border: '#8a5a1c', titleBg: '#2a1c0a', titleColor: '#fbbf24', textColor: '#f3dfb5', accent: '#fcd34d', radius: 4 }
};

// Поля ассета-окна (name и id добавляет Level.addWindow)
const UI_WINDOW_DEFAULTS = {
  title: 'WINDOW', heading: 'HEADING', headingColor: '#ef4444',
  text: 'Your text here.\n**Bold**, *italic*, {yellow|colored}.',
  customStyle: false, style: {}
};

const GameUI = {
  layer: null, win: null, current: null,
  FONTS: { sans: 'Inter, "Segoe UI", sans-serif', mono: '"JetBrains Mono", monospace', serif: '"EB Garamond", Georgia, serif' },
  COLORS: {
    red: '#ef4444', green: '#4ade80', yellow: '#facc15', blue: '#60a5fa', orange: '#fb923c', gray: '#94a3b8',
    white: '#ffffff', cyan: '#22d3ee', purple: '#c084fc', pink: '#f472b6',
    красный: '#ef4444', зелёный: '#4ade80', зеленый: '#4ade80', жёлтый: '#facc15', желтый: '#facc15', синий: '#60a5fa',
    оранжевый: '#fb923c', серый: '#94a3b8', белый: '#ffffff'
  },

  init() {
    const l = this.layer = document.createElement('div');
    l.id = 'gui-layer'; l.className = 'hidden';
    l.innerHTML = `<div class="gui-window" role="dialog">
      <div class="gui-titlebar"><span class="gui-title"></span><button class="gui-x" title="Close">✕</button></div>
      <div class="gui-body"><div class="gui-heading"></div><div class="gui-text"></div></div></div>`;
    (document.getElementById('viewport-wrap') || document.body).appendChild(l);
    this.win = l.querySelector('.gui-window');
    l.querySelector('.gui-x').onclick = () => this.close();
  },

  // ---------- Состояние ----------
  _windowsByPlayer: {},
  _resolvePlayerId(playerRef) {
    if (!playerRef) return null;
    if (typeof playerRef === 'string') return playerRef;
    if (typeof playerRef === 'object' && playerRef.id) return String(playerRef.id);
    return null;
  },
  _ownerOf(h, explicitPlayer = null) {
    const exp = this._resolvePlayerId(explicitPlayer);
    if (exp) return exp;
    const isCoop = typeof Coop !== 'undefined' && Coop.active;
    if (isCoop && Coop._contextPlayerId) return Coop._contextPlayerId;
    if (h && h._lastShownPlayerId) return h._lastShownPlayerId;
    if (h && h._boundPlayerId) return h._boundPlayerId;
    return isCoop ? Coop.getContextPlayerId() : 'host';
  },
  isOpen() { return !!this.current; },
  blocking() { return !!this.current && Viewport.mode === 'play'; },   // в игре открытое окно замораживает ввод

  _syncHalfScreen() {
    if (!this.layer) return;
    const isCoop = typeof Coop !== 'undefined' && Coop.active && (typeof Viewport === 'undefined' || Viewport.mode === 'play');
    const pid = isCoop ? Coop.activePlayerId : 'host';
    this.layer.classList.toggle('coop-half-left', isCoop && pid === 'host');
    this.layer.classList.toggle('coop-half-right', isCoop && pid === 'peer1');
  },

  syncActivePlayer(playerId, domSync = true) {
    if (typeof Coop === 'undefined' || !Coop.active) return;
    const h = this._windowsByPlayer[playerId] || null;
    this.current = h;
    if (!domSync || !this.layer) return;
    if (h) {
      this._syncHalfScreen();
      this.layer.classList.remove('hidden');
      this.refresh();
    } else {
      this.layer.classList.add('hidden');
      this.layer.classList.remove('coop-half-left', 'coop-half-right');
    }
  },

  closeForPlayer(playerId, silent = false) {
    const h = this._windowsByPlayer[playerId];
    if (!h) return;
    delete this._windowsByPlayer[playerId];
    if (this.current === h) {
      this.current = null;
      this.layer?.classList.add('hidden');
      this.layer?.classList.remove('coop-half-left', 'coop-half-right');
    }
    if (silent) return;
    const fireCloseCbs = () => {
      h.closeCbs.forEach(fn => {
        try { const r = fn(); if (r && r.catch) r.catch(e => ScriptEngine.log(`onClose: ${e.message}`, 'error', 'UI')); }
        catch (e) { ScriptEngine.log(`onClose: ${e.message}`, 'error', 'UI'); }
      });
    };
    if (typeof Coop !== 'undefined' && Coop.active && playerId && Coop.withContextPlayer) {
      Coop.withContextPlayer(playerId, fireCloseCbs);
    } else {
      fireCloseCbs();
    }
  },

  // ---------- Стиль по умолчанию (UI -> Default Style) ----------
  theme() {
    const d = Level.data; d.ui ||= {}; d.ui.theme ||= { ...UI_THEME_DEFAULTS };
    return d.ui.theme;
  },
  setTheme(key, value) {
    if (!(key in UI_THEME_DEFAULTS)) { ScriptEngine.log(`Theme: unknown key '${key}'`, 'warn', 'UI'); return; }
    this.theme()[key] = typeof UI_THEME_DEFAULTS[key] === 'number' ? (parseFloat(value) || 0) : value;
    this.refresh();
  },
  preset(name) {
    const p = UI_THEME_PRESETS[name];
    if (!p) { ScriptEngine.log(`Theme preset '${name}' not found (dark, terminal, amber)`, 'warn', 'UI'); return; }
    Object.assign(this.theme(), { ...UI_THEME_DEFAULTS, ...p });
    this.refresh();
  },

  // ---------- Окна-ассеты ----------
  find(ref) {
    const all = Object.values(Level.data.windows || {});
    return (Level.data.windows || {})[ref] || all.find(w => w.name === ref) || null;
  },

  // Создаёт «ручку» окна из ассета (копия полей: правки из скрипта не трогают сам ассет)
  create(ref) {
    const a = (ref && typeof ref === 'object') ? ref : this.find(ref);
    if (!a) ScriptEngine.log(`Window '${ref}' not found (create it in Explorer -> UI)`, 'warn', 'UI');
    return this._make(a ? { title: a.title, heading: a.heading, headingColor: a.headingColor, text: a.text } : {}, a);
  },

  _make(cfg, asset) {
    const self = this;
    const boundPlayerId = (typeof Coop !== 'undefined' && Coop.active && Coop._contextPlayerId) ? Coop._contextPlayerId : null;
    const h = {
      cfg, asset: asset || null, style: {}, closeCbs: [], _boundPlayerId: boundPlayerId, _lastShownPlayerId: null,
      setTitle(t) { cfg.title = String(t ?? ''); self._touch(h); return h; },
      setHeading(t, color) { cfg.heading = String(t ?? ''); if (color) cfg.headingColor = color; self._touch(h); return h; },
      setText(t) { cfg.text = String(t ?? ''); self._touch(h); return h; },
      addLine(t) { cfg.text = (cfg.text ? cfg.text + '\n' : '') + String(t ?? ''); self._touch(h); return h; },
      setStyle(k, v) { if (k in UI_THEME_DEFAULTS) h.style[k] = typeof UI_THEME_DEFAULTS[k] === 'number' ? parseFloat(v) : v; self._touch(h); return h; },
      onClose(fn) { if (typeof fn === 'function') h.closeCbs.push(fn); return h; },
      show(targetPlayer) { self.show(h, targetPlayer); return h; },
      close(targetPlayer) {
        const pid = self._ownerOf(h, targetPlayer);
        if (typeof Coop !== 'undefined' && Coop.active) {
          if (self._windowsByPlayer[pid] === h) self.closeForPlayer(pid, false);
        } else if (self.current === h) {
          self.close();
        }
      }
    };
    return h;
  },
  _touch(h) { if (this.current === h) this.refresh(); },

  // Редактор поменял ассет: обновить открытое превью
  sync(asset) {
    const h = this.current;
    if (h && h.asset === asset) Object.assign(h.cfg, { title: asset.title, heading: asset.heading, headingColor: asset.headingColor, text: asset.text });
    this.refresh();
  },

  show(h, targetPlayer = null) {
    if (!this.layer) this.init();
    const isCoop = typeof Coop !== 'undefined' && Coop.active;
    if (isCoop) {
      const pid = this._ownerOf(h, targetPlayer);
      if (h) h._lastShownPlayerId = pid;
      if (this._windowsByPlayer[pid] && this._windowsByPlayer[pid] !== h) {
        this.closeForPlayer(pid, true);
      }
      this._windowsByPlayer[pid] = h;
      if (pid === Coop.activePlayerId) {
        this.current = h;
        this._syncHalfScreen();
        this.layer.classList.remove('hidden');
        this.win.style.animation = 'none'; void this.win.offsetWidth; this.win.style.animation = '';
        this.refresh();
      }
      return;
    }
    if (this.current && this.current !== h) this.close(true);
    this.current = h;
    this._syncHalfScreen();
    this.layer.classList.remove('hidden');
    this.win.style.animation = 'none'; void this.win.offsetWidth; this.win.style.animation = '';
    this.refresh();
  },

  // silent = true: без вызова onClose (сброс при Stop / смене уровня)
  close(silent) {
    const isCoop = typeof Coop !== 'undefined' && Coop.active;
    if (isCoop) {
      const pid = Coop.getContextPlayerId();
      if (this._windowsByPlayer[pid]) {
        this.closeForPlayer(pid, silent);
        return;
      }
    }
    const h = this.current; if (!h) return;
    this.current = null;
    if (h._lastShownPlayerId && this._windowsByPlayer[h._lastShownPlayerId] === h) {
      delete this._windowsByPlayer[h._lastShownPlayerId];
    }
    this.layer?.classList.add('hidden');
    this.layer?.classList.remove('coop-half-left', 'coop-half-right');
    if (silent) return;
    h.closeCbs.forEach(fn => {
      try { const r = fn(); if (r && r.catch) r.catch(e => ScriptEngine.log(`onClose: ${e.message}`, 'error', 'UI')); }
      catch (e) { ScriptEngine.log(`onClose: ${e.message}`, 'error', 'UI'); }
    });
  },
  reset() {
    this._windowsByPlayer = {};
    this.current = null;
    this.layer?.classList.add('hidden');
    this.layer?.classList.remove('coop-half-left', 'coop-half-right');
  },

  refresh() {
    const h = this.current; if (!h) return;
    const own = h.asset && h.asset.customStyle ? h.asset.style : null;
    const t = { ...UI_THEME_DEFAULTS, ...this.theme(), ...(own || {}), ...h.style }, s = this.layer.style, cfg = h.cfg;
    s.setProperty('--gw-width', t.width + 'px');
    s.setProperty('--gw-font', this.FONTS[t.font] || this.FONTS.sans);
    s.setProperty('--gw-fs', t.fontSize + 'px');
    s.setProperty('--gw-hs', t.headingSize + 'px');
    s.setProperty('--gw-radius', t.radius + 'px');
    s.setProperty('--gw-opacity', t.opacity);
    s.setProperty('--gw-bg', t.bg); s.setProperty('--gw-border', t.border);
    s.setProperty('--gw-title-bg', t.titleBg); s.setProperty('--gw-title', t.titleColor);
    s.setProperty('--gw-text', t.textColor); s.setProperty('--gw-accent', t.accent);
    this.win.querySelector('.gui-title').innerHTML = this.inline(cfg.title || '');
    const hd = this.win.querySelector('.gui-heading');
    hd.innerHTML = this.inline(cfg.heading || ''); hd.style.color = this.color(cfg.headingColor) || '#ef4444';
    hd.style.display = cfg.heading ? '' : 'none';
    this.win.querySelector('.gui-text').innerHTML = this.md(cfg.text || '');
  },

  // Пример для редактора стиля (Default Style)
  previewSample() {
    this.show(this._make({
      title: 'TERMINAL', heading: 'DAILY BRIEFING', headingColor: '#ef4444',
      text: 'Mine **collapse** reported on {#facc15|Sector 3}.\n*Do not enter* without a helmet.\n\n- Shift starts at {green|06:00}\n- Key held by {red|Supervisor}'
    }, null));
  },

  // ---------- Мини-markdown ----------
  esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); },
  color(c) {
    if (!c) return null; c = String(c).trim();
    if (c === 'accent') return this.theme().accent;
    if (/^#[0-9a-f]{3,8}$/i.test(c)) return c;
    return this.COLORS[c.toLowerCase()] || null;
  },
  inline(src) {
    let s = this.esc(src), prev;
    do {   // {цвет|текст}: сначала самые вложенные
      prev = s;
      s = s.replace(/\{([^|{}]+)\|([^{}]*)\}/g, (m, c, t) => { const col = this.color(c); return col ? `<span style="color:${col}">${t}</span>` : m; });
    } while (s !== prev);
    return s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/__(.+?)__/g, '<u>$1</u>')
            .replace(/~~(.+?)~~/g, '<s>$1</s>').replace(/\*(.+?)\*/g, '<i>$1</i>');
  },
  md(src) {
    return String(src ?? '').replace(/\r/g, '').split('\n').map(l => {
      if (!l.trim()) return '<div class="gui-gap"></div>';
      const b = /^\s*[-•]\s+/.test(l);
      return `<div class="gui-line${b ? ' gui-bullet' : ''}">${this.inline(b ? l.replace(/^\s*[-•]\s+/, '') : l)}</div>`;
    }).join('');
  }
};