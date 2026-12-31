// script-engine.js
// Исполнитель скриптов: транслятор Lua, прокси объектов, триггер onTouched, смена уровней
const ScriptEngine = {
  running: false,
    session: 0,
  activeContexts: [],
  outputLines: [],
  inventory: [],
  activeSlotIdx: -1,
  progressBar: { visible: false, targetId: null, segments: 3, current: 0 },
  progressBarTimeout: null,
  shakingObjects: new Map(),
  _tweakStateFlags: new Map(),
  _activeScriptSounds: new Set(),
  _levelAudioStates: new Map(),
  _spatialEmitters: new Map(),
  _levelSpatialStates: new Map(),
  _visitedLevels: new Set(),
  _inLevelResumePass: false,
  _playtestEnv: Object.create(null),
  _scriptLocals: new Map(),
  _fnCache: new Map(),
  _outputRaf: 0,
  _updateListeners: [],
  _playerJumpedListeners: [],
  _playerLandedListeners: [],
  _keyPressedListeners: [],
  _keyReleasedListeners: [],
  _nextFrameResolvers: [],
  _startedLevelsInSession: new Set(),
  _playerApi: null,
  pipesMinigame: {
    active: false,
    phase: 'idle',
    slide: 0,
    result: null,
    holdTimer: 0,
    totalPipes: 3,
    duration: 60,
    remaining: 60,
    lastWholeSec: 60,
    activated: [],
    pipeAnim: [],
    onCompleted: [],
    onFailed: []
  },
  retroMinigame: {
    onCompleted: [],
    onFailed: [],
    onPizzaCollected: [],
    onLevelComplete: [],
    terminals: new Map()
  },
  generatorMinigame: {
    onCompleted: [],
    onFailed: [],
    generators: new Map()
  },
  coalEndings: {
    onRelease: [],
    onTrue: []
  },

  runStats: { startedAt: 0, interactions: 0 },

  addItem(idOrOpts, name, invIcon, handIcon) {
    const resolveSpr = ref => Level.data.sprites[ref]?.id || Object.values(Level.data.sprites).find(s => s.name === ref)?.id || null;
    const rawFirst = (idOrOpts && idOrOpts.__isLuaTable) ? (idOrOpts.__map || {}) : idOrOpts;
    const rawSecond = (name && name.__isLuaTable) ? (name.__map || {}) : name;
    const isObj = rawFirst && typeof rawFirst === 'object';
    const rawOpts = (isObj ? rawFirst : (rawSecond && typeof rawSecond === 'object' ? rawSecond : null));
    const key = isObj ? (rawFirst.item || rawFirst.id) : rawFirst;
    const def = (typeof ItemDefs !== 'undefined' && ItemDefs.find) ? ItemDefs.find(key) : null;
    const maybeRegisterKey = (itemId) => {
      if (rawOpts && (rawOpts.unique || rawOpts.returnPrompt || rawOpts.transferOnDisconnect) && typeof Coop !== 'undefined') {
        Coop.registerKeyItem(itemId, rawOpts.returnPrompt || null, {
          transferOnDisconnect: !!rawOpts.transferOnDisconnect,
          transferMessage: rawOpts.transferMessage || rawOpts.onDisconnectMessage || null
        });
      }
    };
    if (def) {
      const chArg = isObj ? rawFirst.charge : (rawSecond && typeof rawSecond === 'object' ? rawSecond.charge : rawSecond);
      const n = typeof chArg === 'number' ? chArg : (typeof chArg === 'string' && chArg.trim() !== '' ? Number(chArg) : NaN);
      const hasCharge = def.kind === 'flashlight' && Number.isFinite(n);
      const charge = hasCharge ? Math.max(0, Math.min(100, n)) / 100 : 1;
      this.inventory.push({ id: String(key), name: def.name, itemId: def.id, on: false, charge });
      maybeRegisterKey(String(key));
      this.log(`Added [${def.name}]${hasCharge ? ` (${Math.round(charge * 100)}%)` : ''}`, 'info', 'Inventory');
      return true;
    }
    const it = isObj ? rawFirst : { id: rawFirst, name: (typeof rawSecond === 'object' ? undefined : rawSecond), inventoryIcon: invIcon, inHandsIcon: handIcon };
    const finalId = it.id || 'item';
    this.inventory.push({ id: finalId, name: it.name || finalId, displayName: it.displayName || '', inventoryIcon: resolveSpr(it.inventoryIcon || it.icon), inHandsIcon: resolveSpr(it.inHandsIcon || it.handIcon) });
    maybeRegisterKey(finalId);
    this.log(`Added [${it.name || finalId}]`, 'info', 'Inventory');
    return true;
  },

  resetPlaytestState() {
    this._playtestEnv = Object.create(null);
    this._scriptLocals.clear();
    this._visitedLevels.clear();
    this.stopScriptSounds();
    this.stopSpatialAudio(true);
  },

  _getScriptLocals(scriptId) {
    const key = String(scriptId || '__anon');
    let bag = this._scriptLocals.get(key);
    if (!bag) {
      bag = Object.create(null);
      this._scriptLocals.set(key, bag);
    }
    return bag;
  },

  _rewriteTopLevelLocals(js) {
    if (!js || js.indexOf('let ') === -1) return js;
    const len = js.length;
    let out = '';
    let i = 0;
    let brace = 0, paren = 0, bracket = 0;
    let inStr = null, esc = false;
    let atStmtBoundary = true;
    const isIdStart = ch => (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$';
    const isIdChar = ch => isIdStart(ch) || (ch >= '0' && ch <= '9');

    while (i < len) {
      const ch = js[i];
      if (inStr) {
        out += ch;
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === inStr) inStr = null;
        i++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inStr = ch;
        out += ch;
        atStmtBoundary = false;
        i++;
        continue;
      }
      if (ch === '/' && js[i + 1] === '/') {
        const nl = js.indexOf('\n', i);
        const stop = nl === -1 ? len : nl;
        out += js.slice(i, stop);
        i = stop;
        continue;
      }
      if (ch === '/' && js[i + 1] === '*') {
        const end = js.indexOf('*/', i + 2);
        const stop = end === -1 ? len : end + 2;
        out += js.slice(i, stop);
        i = stop;
        continue;
      }
      if (ch === '{') brace++;
      else if (ch === '}' && brace > 0) brace--;
      else if (ch === '(') paren++;
      else if (ch === ')' && paren > 0) paren--;
      else if (ch === '[') bracket++;
      else if (ch === ']' && bracket > 0) bracket--;

      if (brace === 0 && paren === 0 && bracket === 0 && atStmtBoundary &&
          js.startsWith('let', i) && (i + 3 >= len || !isIdChar(js[i + 3])) && (i === 0 || !isIdChar(js[i - 1]))) {
        let p = i + 3;
        let sawSpace = false;
        while (p < len && (js[p] === ' ' || js[p] === '\t')) { sawSpace = true; p++; }
        if (sawSpace && p < len && isIdStart(js[p])) {
          const idStart = p;
          while (p < len && isIdChar(js[p])) p++;
          const varName = js.slice(idStart, p);
          let q = p;
          while (q < len && (js[q] === ' ' || js[q] === '\t')) q++;
          if (q < len && js[q] === '=' && js[q + 1] !== '=') {
            q++;
            while (q < len && (js[q] === ' ' || js[q] === '\t')) q++;
            const rhsStart = q;
            let rb = 0, rp = 0, rbr = 0, rStr = null, rEsc = false;
            let hasAwait = false;
            while (q < len) {
              const rc = js[q];
              if (rStr) {
                if (rEsc) rEsc = false;
                else if (rc === '\\') rEsc = true;
                else if (rc === rStr) rStr = null;
                q++;
                continue;
              }
              if (rc === '"' || rc === "'") { rStr = rc; q++; continue; }
              if (rc === '{') rb++;
              else if (rc === '}' && rb > 0) rb--;
              else if (rc === '(') rp++;
              else if (rc === ')' && rp > 0) rp--;
              else if (rc === '[') rbr++;
              else if (rc === ']' && rbr > 0) rbr--;
              if (rb === 0 && rp === 0 && rbr === 0) {
                if (rc === ';') break;
                if (rc === '\n') {
                  let back = q - 1;
                  while (back >= rhsStart && (js[back] === ' ' || js[back] === '\t')) back--;
                  const lastC = back >= rhsStart ? js[back] : '';
                  let fwd = q + 1;
                  while (fwd < len && (js[fwd] === ' ' || js[fwd] === '\t')) fwd++;
                  const nextC = fwd < len ? js[fwd] : '';
                  const prevCont = lastC === '+' || lastC === '-' || lastC === '*' || lastC === '/' || lastC === ',' || lastC === '=' || lastC === '(' || lastC === '[' || lastC === '.' || (lastC === '&' && js[back - 1] === '&') || (lastC === '|' && js[back - 1] === '|');
                  const nextCont = nextC === '.' || nextC === '+' || nextC === '*' || nextC === '/' || nextC === '?' || nextC === ':' || js.startsWith('&&', fwd) || js.startsWith('||', fwd);
                  if (!prevCont && !nextCont) break;
                }
                if (js.startsWith('await', q) && (q === 0 || !isIdChar(js[q - 1])) && (q + 5 >= len || !isIdChar(js[q + 5]))) {
                  hasAwait = true;
                }
              }
              q++;
            }
            const rhs = js.slice(rhsStart, q).trim();
            if (rhs.length > 0) {
              if (hasAwait) {
                out += `await __initLocalAsync(${JSON.stringify(varName)}, async () => (${rhs}))`;
              } else {
                out += `__initLocal(${JSON.stringify(varName)}, () => (${rhs}))`;
              }
              if (q < len && js[q] === ';') {
                out += ';';
                i = q + 1;
              } else {
                i = q;
              }
              atStmtBoundary = true;
              continue;
            }
          } else if (q >= len || js[q] === '\n' || js[q] === ';') {
            out += `__initLocal(${JSON.stringify(varName)}, null, false)`;
            if (q < len && js[q] === ';') {
              out += ';';
              i = q + 1;
            } else {
              i = q;
            }
            atStmtBoundary = true;
            continue;
          }
        }
      }

      out += ch;
      if (ch === '\n' || ch === ';' || ch === '}') atStmtBoundary = true;
      else if (ch !== ' ' && ch !== '\t' && ch !== '\r') atStmtBoundary = false;
      i++;
    }
    return out;
  },

  outputOpts: {
    level: 'all',
    source: 'all',
    search: '',
    autoScroll: true,
    showTime: true,
    showSource: true,
    collapse: false,
    wrap: true
  },

  init() {
    try {
      const saved = JSON.parse(localStorage.getItem('coal2d_output_prefs') || '{}');
      ['autoScroll', 'showTime', 'showSource', 'collapse', 'wrap'].forEach(k => {
        if (typeof saved[k] === 'boolean') this.outputOpts[k] = saved[k];
      });
    } catch (e) {}

    const savePrefs = () => {
      try {
        const { autoScroll, showTime, showSource, collapse, wrap } = this.outputOpts;
        localStorage.setItem('coal2d_output_prefs', JSON.stringify({ autoScroll, showTime, showSource, collapse, wrap }));
      } catch (e) {}
    };

    const btnClear = document.getElementById('btn-clear-output');
    if (btnClear) btnClear.onclick = () => this.clearOutput();

    const searchInp = document.getElementById('output-search-input');
    const searchClr = document.getElementById('output-search-clear');
    if (searchInp) {
      searchInp.oninput = () => {
        this.outputOpts.search = searchInp.value.trim().toLowerCase();
        searchClr?.classList.toggle('hidden', !this.outputOpts.search);
        this.renderOutput();
      };
    }
    if (searchClr) {
      searchClr.onclick = () => {
        this.outputOpts.search = '';
        if (searchInp) searchInp.value = '';
        searchClr.classList.add('hidden');
        this.renderOutput();
      };
    }

    document.querySelectorAll('#output-level-filters .out-filter-btn').forEach(btn => {
      btn.onclick = () => {
        this.outputOpts.level = btn.dataset.level || 'all';
        document.querySelectorAll('#output-level-filters .out-filter-btn').forEach(b => b.classList.toggle('active', b === btn));
        this.renderOutput();
      };
    });

    const srcSel = document.getElementById('output-source-filter');
    if (srcSel) {
      srcSel.onchange = () => {
        this.outputOpts.source = srcSel.value || 'all';
        this.renderOutput();
      };
    }

    const optBtn = document.getElementById('btn-output-options');
    const optMenu = document.getElementById('output-options-menu');
    if (optBtn && optMenu) {
      optBtn.onclick = e => {
        e.stopPropagation();
        optMenu.classList.toggle('hidden');
      };
      document.addEventListener('click', e => {
        if (!e.target.closest('#output-options-wrap')) optMenu.classList.add('hidden');
      });
    }

    const bindOpt = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.checked = !!this.outputOpts[key];
      el.onchange = () => {
        this.outputOpts[key] = el.checked;
        savePrefs();
        this.renderOutput();
      };
    };
    bindOpt('opt-out-autoscroll', 'autoScroll');
    bindOpt('opt-out-timestamps', 'showTime');
    bindOpt('opt-out-source', 'showSource');
    bindOpt('opt-out-collapse', 'collapse');
    bindOpt('opt-out-wrap', 'wrap');

    const copyBtn = document.getElementById('btn-copy-output');
    if (copyBtn) {
      copyBtn.onclick = async () => {
        const lines = this.getFilteredOutput().map(e => this.formatLogEntry(e)).join('\n');
        if (await this.copyToClipboard(lines)) {
          const prev = copyBtn.innerHTML;
          copyBtn.innerHTML = '<span class="mi">check</span>Copied!';
          setTimeout(() => { copyBtn.innerHTML = prev; }, 1200);
        }
      };
    }

    const consoleEl = document.getElementById('output-console');
    if (consoleEl) {
      consoleEl.addEventListener('contextmenu', e => {
        if (typeof ContextMenu === 'undefined') return;
        e.preventDefault();
        e.stopPropagation();

        const rowEl = e.target.closest?.('.output-line');
        const idx = rowEl ? parseInt(rowEl.dataset.outIdx, 10) : -1;
        const rows = this._lastRenderedRows || this.getFilteredOutput();
        const entry = (idx >= 0 && idx < rows.length) ? rows[idx] : null;

        const sel = window.getSelection?.();
        const selText = (sel && sel.anchorNode && consoleEl.contains(sel.anchorNode)) ? sel.toString() : '';

        const items = [];
        if (selText) {
          items.push({
            label: 'Copy Selection',
            icon: 'copy',
            shortcut: 'Ctrl+C',
            action: () => this.copyToClipboard(selText)
          });
        }
        if (entry) {
          items.push(
            { label: 'Copy Message', icon: 'copy', action: () => this.copyToClipboard(String(entry.msg ?? '')) },
            { label: 'Copy Full Log Line', icon: 'copy', action: () => this.copyToClipboard(this.formatLogEntry(entry)) }
          );
        }
        if (items.length) items.push({ separator: true });
        items.push(
          {
            label: 'Copy All Visible Logs',
            icon: 'selectAll',
            disabled: rows.length === 0,
            action: () => {
              const all = rows.map(r => this.formatLogEntry(r)).join('\n');
              this.copyToClipboard(all);
            }
          },
          {
            label: 'Clear Output',
            icon: 'trash',
            danger: true,
            disabled: this.outputLines.length === 0,
            action: () => this.clearOutput()
          }
        );

        ContextMenu.open(e.clientX, e.clientY, items, { allowDuringPlay: true });
      });
    }

    this.renderOutput();
  },

  formatLogEntry(e) {
    const cnt = e._count > 1 ? ` (x${e._count})` : '';
    return `[${e.time}] [${String(e.type || 'info').toUpperCase()}] [${e.source}] ${e.msg}${cnt}`;
  },

  async copyToClipboard(text) {
    const str = String(text ?? '');
    if (!str) return false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(str);
        return true;
      }
    } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (e) {
      return false;
    }
  },

  escapeHtml(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },

  getFilteredOutput() {
    const { level, source, search, collapse } = this.outputOpts;
    const filtered = this.outputLines.filter(e => {
      if (level !== 'all' && e.type !== level) return false;
      if (source !== 'all' && e.source !== source) return false;
      if (search) {
        const hay = `${e.msg} ${e.source} ${e.type} ${e.time}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });
    if (!collapse) return filtered.map(e => ({ ...e, _count: 1 }));
    const out = [];
    for (const e of filtered) {
      const prev = out[out.length - 1];
      if (prev && prev.type === e.type && prev.source === e.source && prev.msg === e.msg) {
        prev._count++;
        prev.time = e.time;
      } else {
        out.push({ ...e, _count: 1 });
      }
    }
    return out;
  },

  syncOutputHeaderMeta(visibleCount) {
    const counts = { info: 0, warn: 0, error: 0 };
    const sources = new Set();
    for (const e of this.outputLines) {
      if (counts[e.type] !== undefined) counts[e.type]++;
      if (e.source) sources.add(e.source);
    }
    document.querySelectorAll('#output-level-filters .out-cnt').forEach(el => {
      const k = el.dataset.cnt;
      if (k && counts[k] !== undefined) el.textContent = String(counts[k]);
    });
    const badge = document.getElementById('output-count-badge');
    if (badge) {
      badge.textContent = visibleCount === this.outputLines.length
        ? String(this.outputLines.length)
        : `${visibleCount}/${this.outputLines.length}`;
    }
    const sel = document.getElementById('output-source-filter');
    if (sel) {
      const cur = this.outputOpts.source;
      const sorted = Array.from(sources).sort((a, b) => a.localeCompare(b));
      const existing = Array.from(sel.options).map(o => o.value);
      const next = ['all', ...sorted];
      if (existing.length !== next.length || existing.some((v, i) => v !== next[i])) {
        sel.innerHTML = '<option value="all">All Sources</option>' +
          sorted.map(s => `<option value="${this.escapeHtml(s)}">${this.escapeHtml(s)}</option>`).join('');
      }
      if (cur !== 'all' && !sources.has(cur)) {
        this.outputOpts.source = 'all';
        sel.value = 'all';
      } else {
        sel.value = cur;
      }
    }
  },

  renderOutput() {
    const con = document.getElementById('output-console');
    if (!con) return;
    con.classList.toggle('nowrap', !this.outputOpts.wrap);
    const rows = this.getFilteredOutput();
    this._lastRenderedRows = rows;
    this.syncOutputHeaderMeta(rows.length);

    if (!rows.length) {
      const hasAny = this.outputLines.length > 0;
      con.innerHTML = `<div class="output-empty"><span class="mi">${hasAny ? 'filter_alt_off' : 'terminal'}</span><span>${hasAny ? 'No logs match current search or filter' : 'Output console ready'}</span></div>`;
      return;
    }

    const { showTime, showSource } = this.outputOpts;
    const html = rows.map((e, idx) => {
      const lbl = e.type === 'error' ? 'ERR' : (e.type === 'warn' ? 'WARN' : 'INFO');
      const timeHtml = showTime ? `<span class="out-time">${this.escapeHtml(e.time)}</span>` : '';
      const srcHtml = showSource ? `<span class="out-source" data-src="${this.escapeHtml(e.source)}" title="Click to filter by ${this.escapeHtml(e.source)}">${this.escapeHtml(e.source)}</span>` : '';
      const dupHtml = e._count > 1 ? `<span class="out-dup-badge">&times;${e._count}</span>` : '';
      const copyHtml = `<button type="button" class="out-line-copy" data-copy-idx="${idx}" title="Copy log message"><span class="mi">content_copy</span></button>`;
      return `<div class="output-line ${e.type}" data-out-idx="${idx}">${timeHtml}<span class="out-lvl-tag">${lbl}</span>${srcHtml}<span class="out-msg">${this.escapeHtml(e.msg)}</span>${dupHtml}${copyHtml}</div>`;
    }).join('');
    con.innerHTML = html;

    con.querySelectorAll('.out-source').forEach(pill => {
      pill.onclick = () => {
        const s = pill.dataset.src;
        this.outputOpts.source = (this.outputOpts.source === s) ? 'all' : s;
        this.renderOutput();
      };
    });

    con.querySelectorAll('.out-line-copy').forEach(btn => {
      btn.onclick = async ev => {
        ev.stopPropagation();
        const i = parseInt(btn.dataset.copyIdx, 10);
        const entry = rows[i];
        if (!entry) return;
        const ok = await this.copyToClipboard(ev.shiftKey ? this.formatLogEntry(entry) : String(entry.msg ?? ''));
        if (ok) {
          const ico = btn.querySelector('.mi');
          if (ico) ico.textContent = 'check';
          btn.classList.add('copied');
          setTimeout(() => {
            if (ico) ico.textContent = 'content_copy';
            btn.classList.remove('copied');
          }, 1100);
        }
      };
    });

    if (this.outputOpts.autoScroll) con.scrollTop = con.scrollHeight;
  },

  scheduleRenderOutput() {
    if (this._outputRaf) return;
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn => setTimeout(fn, 0));
    this._outputRaf = raf(() => {
      this._outputRaf = 0;
      this.renderOutput();
    });
  },

  log(msg, type = 'info', source = 'Engine') {
    const rawType = String(type || 'info').toLowerCase();
    const normType = (rawType === 'error' || rawType === 'err') ? 'error' : (rawType === 'warn' || rawType === 'warning' ? 'warn' : 'info');
    const normSrc = String(source || 'Engine').trim() || 'Engine';
    const entry = { time: new Date().toLocaleTimeString(), msg: String(msg ?? ''), type: normType, source: normSrc };
    this.outputLines.push(entry);
    if (this.outputLines.length > 800) this.outputLines.shift();
    this.scheduleRenderOutput();
  },

  clearOutput() {
    this.outputLines = [];
    this.renderOutput();
  },

  _splitTopLevelCommas(str) {
    const out = [];
    let cur = '', p = 0, b = 0, c = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '(') p++;
      else if (ch === ')' && p > 0) p--;
      else if (ch === '[') b++;
      else if (ch === ']' && b > 0) b--;
      else if (ch === '{') c++;
      else if (ch === '}' && c > 0) c--;
      if ((ch === ',' || ch === ';') && p === 0 && b === 0 && c === 0) {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim() !== '') out.push(cur);
    return out;
  },

  createLuaTable(entries = []) {
    const seq = [];
    const map = Object.create(null);
    const toIntKey = prop => {
      if (typeof prop === 'symbol') return null;
      if (typeof prop === 'number') return (Number.isSafeInteger(prop) && prop >= 1) ? prop : null;
      if (typeof prop === 'string' && /^[1-9]\d*$/.test(prop)) {
        const n = Number(prop);
        return Number.isSafeInteger(n) ? n : null;
      }
      return null;
    };
    const setInt = (idx, val) => {
      if (idx >= 1 && idx <= seq.length) {
        if (val === undefined || val === null) {
          if (idx === seq.length) {
            seq.pop();
            while (seq.length > 0 && (seq[seq.length - 1] === undefined || seq[seq.length - 1] === null)) seq.pop();
          } else {
            seq[idx - 1] = val;
          }
        } else {
          seq[idx - 1] = val;
        }
      } else if (idx === seq.length + 1) {
        if (val !== undefined && val !== null) {
          seq.push(val);
          while (Object.prototype.hasOwnProperty.call(map, String(seq.length + 1))) {
            const k = String(seq.length + 1);
            const nv = map[k];
            delete map[k];
            if (nv === undefined || nv === null) break;
            seq.push(nv);
          }
        }
      } else {
        if (val === undefined || val === null) delete map[String(idx)];
        else map[String(idx)] = val;
      }
    };

    for (let i = 0; i < entries.length; i++) {
      const [k, v] = entries[i];
      if (k === null || k === undefined) {
        seq.push(v);
      } else {
        const ik = toIntKey(k);
        if (ik !== null) setInt(ik, v);
        else map[String(k)] = v;
      }
    }

    const proxy = new Proxy({}, {
      get(target, prop) {
        if (prop === '__isLuaTable') return true;
        if (prop === '__seq') return seq;
        if (prop === '__map') return map;
        if (prop === '__seqLen') return () => seq.length;
        if (prop === 'toJSON') {
          return () => {
            if (Object.keys(map).length === 0) return seq.slice();
            const o = {};
            for (let i = 0; i < seq.length; i++) o[i + 1] = seq[i];
            Object.assign(o, map);
            return o;
          };
        }
        const ik = toIntKey(prop);
        if (ik !== null) {
          if (ik <= seq.length) return seq[ik - 1];
          const ks = String(ik);
          return Object.prototype.hasOwnProperty.call(map, ks) ? map[ks] : undefined;
        }
        if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(map, prop)) {
          return map[prop];
        }
        return undefined;
      },
      set(target, prop, val) {
        const ik = toIntKey(prop);
        if (ik !== null) {
          setInt(ik, val);
          return true;
        }
        if (typeof prop === 'string') {
          if (val === undefined) delete map[prop];
          else map[prop] = val;
        }
        return true;
      },
      has(target, prop) {
        const ik = toIntKey(prop);
        if (ik !== null) return ik <= seq.length || Object.prototype.hasOwnProperty.call(map, String(ik));
        return typeof prop === 'string' && Object.prototype.hasOwnProperty.call(map, prop);
      },
      ownKeys() {
        const keys = [];
        for (let i = 0; i < seq.length; i++) keys.push(String(i + 1));
        for (const k of Object.keys(map)) keys.push(k);
        return keys;
      },
      getOwnPropertyDescriptor(target, prop) {
        const ik = toIntKey(prop);
        if (ik !== null) {
          if (ik <= seq.length) return { enumerable: true, configurable: true, writable: true, value: seq[ik - 1] };
          const ks = String(ik);
          if (Object.prototype.hasOwnProperty.call(map, ks)) return { enumerable: true, configurable: true, writable: true, value: map[ks] };
          return undefined;
        }
        if (typeof prop === 'string' && Object.prototype.hasOwnProperty.call(map, prop)) {
          return { enumerable: true, configurable: true, writable: true, value: map[prop] };
        }
        return undefined;
      }
    });
    return proxy;
  },

  luaLen(val) {
    if (val === null || val === undefined) return 0;
    if (val.__isLuaTable) return val.__seqLen();
    if (typeof val === 'string' || Array.isArray(val)) return val.length;
    if (typeof val === 'object') return Object.keys(val).length;
    return 0;
  },

  luaIpairs(tbl) {
    const out = [];
    if (!tbl) return out;
    if (tbl.__isLuaTable) {
      const seq = tbl.__seq;
      for (let i = 0; i < seq.length; i++) {
        if (seq[i] === null || seq[i] === undefined) break;
        out.push([i + 1, seq[i]]);
      }
      return out;
    }
    if (Array.isArray(tbl)) {
      for (let i = 0; i < tbl.length; i++) out.push([i + 1, tbl[i]]);
      return out;
    }
    return out;
  },

  luaPairs(tbl) {
    const out = [];
    if (!tbl) return out;
    if (tbl.__isLuaTable) {
      const seq = tbl.__seq, map = tbl.__map;
      for (let i = 0; i < seq.length; i++) out.push([i + 1, seq[i]]);
      for (const k of Object.keys(map)) out.push([k, map[k]]);
      return out;
    }
    if (Array.isArray(tbl)) {
      for (let i = 0; i < tbl.length; i++) out.push([i + 1, tbl[i]]);
      return out;
    }
    if (typeof tbl === 'object') {
      for (const k of Object.keys(tbl)) out.push([k, tbl[k]]);
    }
    return out;
  },

  transpile(lua) {
    const src = String(lua || '').replace(/\r\n?/g, '\n');
    const strings = [];
    let masked = '';
    let i = 0;
    const n = src.length;

    // 1. Маскируем строки и удаляем комментарии, сохраняя переводы строк
    while (i < n) {
      const ch = src[i];
      if (ch === '-' && src[i + 1] === '-') {
        if (src.startsWith('[[', i + 2)) {
          const end = src.indexOf(']]', i + 4);
          const stop = end === -1 ? n : end + 2;
          const chunk = src.slice(i, stop);
          masked += chunk.replace(/[^\n]/g, '');
          i = stop;
        } else {
          const nl = src.indexOf('\n', i + 2);
          i = nl === -1 ? n : nl;
        }
        continue;
      }
      if (ch === '[' && src[i + 1] === '[') {
        const end = src.indexOf(']]', i + 2);
        const stop = end === -1 ? n : end + 2;
        const inner = src.slice(i + 2, end === -1 ? n : end);
        const nlCount = (inner.match(/\n/g) || []).length;
        const idx = strings.push(JSON.stringify(inner)) - 1;
        masked += `\uE000STR_${idx}\uE001${'\n'.repeat(nlCount)}`;
        i = stop;
        continue;
      }
      if (ch === '"' || ch === "'") {
        const q = ch;
        let j = i + 1;
        let val = '';
        while (j < n && src[j] !== q && src[j] !== '\n') {
          if (src[j] === '\\' && j + 1 < n) {
            const esc = src[j + 1];
            if (esc === 'n') val += '\n';
            else if (esc === 't') val += '\t';
            else if (esc === 'r') val += '\r';
            else val += esc;
            j += 2;
          } else {
            val += src[j++];
          }
        }
        if (j < n && src[j] === q) j++;
        const idx = strings.push(JSON.stringify(val)) - 1;
        masked += `\uE000STR_${idx}\uE001`;
        i = j;
        continue;
      }
      masked += ch;
      i++;
    }

    // 2. Преобразуем Lua-таблицы { ... } изнутри наружу до замены блоков на JS { }
    const buildLuaTableCall = inner => {
      const trimmed = inner.trim();
      if (!trimmed) return '__luaTable([])';
      const items = this._splitTopLevelCommas(inner);
      const args = [];
      for (const rawItem of items) {
        const it = rawItem.trim();
        if (!it) continue;
        const dynMatch = /^\[([\s\S]+)\]\s*=([^=][\s\S]*)$/.exec(it);
        if (dynMatch) {
          args.push(`[${dynMatch[1].trim()}, ${dynMatch[2].trim()}]`);
          continue;
        }
        const keyMatch = /^([A-Za-z_]\w*)\s*=([^=][\s\S]*)$/.exec(it);
        if (keyMatch) {
          args.push(`[${JSON.stringify(keyMatch[1])}, ${keyMatch[2].trim()}]`);
          continue;
        }
        args.push(`[null, ${it}]`);
      }
      return `__luaTable([${args.join(', ')}])`;
    };

    let work = masked;
    for (let guard = 0; guard < 128; guard++) {
      let replaced = false;
      work = work.replace(/\{([^{}]*)\}/g, (_, body) => {
        replaced = true;
        return buildLuaTableCall(body);
      });
      if (!replaced) break;
    }

    // 3. Оператор длины #expr -> __luaLen(expr)
    work = work.replace(/#(\((?:[^()]+|\([^()]*\))*\)|[A-Za-z_]\w*(?:\s*[.:]\s*[A-Za-z_]\w*|\s*\([^()\n]*\)|\s*\[[^\]\n]*\])*)/g, '__luaLen($1)');

    // 4. Вызовы методов obj:method(...) -> obj.method(...)
    for (let guard = 0; guard < 16; guard++) {
      const next = work.replace(/([A-Za-z0-9_\)\]])\s*:\s*([A-Za-z_]\w*)\s*\(/g, '$1.$2(');
      if (next === work) break;
      work = next;
    }

    // 5. Циклы for (ipairs / pairs / числовой с запятыми)
    let loopCounter = 0;
    work = work.replace(/\bfor\s+([A-Za-z_]\w*)\s*,\s*([A-Za-z_]\w*)\s+in\s+ipairs\s*\(([^\n]+?)\)\s+do\b/g, 'for (const [$1, $2] of __ipairs($3)) {');
    work = work.replace(/\bfor\s+([A-Za-z_]\w*)\s*,\s*([A-Za-z_]\w*)\s+in\s+pairs\s*\(([^\n]+?)\)\s+do\b/g, 'for (const [$1, $2] of __pairs($3)) {');
    work = work.replace(/\bfor\s+([A-Za-z_]\w*)\s*=\s*([^\n]+?)\s+do\b/g, (full, v, rhs) => {
      const parts = this._splitTopLevelCommas(rhs);
      if (parts.length < 2) return full;
      const startExpr = parts[0].trim();
      const limExpr = parts[1].trim();
      const stepExpr = parts[2] !== undefined ? parts[2].trim() : null;
      const id = ++loopCounter;
      if (stepExpr !== null) {
        return `for (let ${v} = (${startExpr}), __lim_${id} = (${limExpr}), __step_${id} = (${stepExpr}); __step_${id} >= 0 ? ${v} <= __lim_${id} : ${v} >= __lim_${id}; ${v} += __step_${id}) {`;
      }
      return `for (let ${v} = (${startExpr}), __lim_${id} = (${limExpr}); ${v} <= __lim_${id}; ${v}++) {`;
    });

    // 6. Остальные конструкции Lua -> JS (else строго ДО elseif, чтобы не ломать "} else if")
    const noDot = (fn) => (m, offset, full) => {
      const prev = offset > 0 ? full[offset - 1] : '';
      return (prev === '.' || prev === ':') ? m : fn(m);
    };
    const rules = [
      [/\bwhile(?=\s|\()([^\n]*?[^A-Za-z0-9_.:\n])do\b/g, (m, cond, offset, full) => {
        const prev = offset > 0 ? full[offset - 1] : '';
        return (prev === '.' || prev === ':') ? m : `while (${cond.trim()}) {`;
      }],
      [/\brepeat\b/g, noDot(() => 'do {')],
      [/\buntil\s+([^\n]+)/g, '} while (!($1));'],
      [/\belse\b(?![ \t]+if\b)/g, noDot(() => '} else {')],
      [/\belseif(?=\s|\()([^\n]*?[^A-Za-z0-9_.:\n])then\b/g, (m, cond, offset, full) => {
        const prev = offset > 0 ? full[offset - 1] : '';
        return (prev === '.' || prev === ':') ? m : `} else if (${cond.trim()}) {`;
      }],
      [/\bif(?=\s|\()([^\n]*?[^A-Za-z0-9_.:\n])then\b/g, (m, cond, offset, full) => {
        const prev = offset > 0 ? full[offset - 1] : '';
        return (prev === '.' || prev === ':') ? m : `if (${cond.trim()}) {`;
      }],
      [/\bend\b/g, noDot(() => '}')],
      [/\b(?:local\s+)?function\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/g, (m, name, params, offset, full) => {
        const prev = offset > 0 ? full[offset - 1] : '';
        return (prev === '.' || prev === ':') ? m : `async function ${name}(${params}) {`;
      }],
      [/\bfunction\s*\(([^)]*)\)/g, (m, params, offset, full) => {
        const prev = offset > 0 ? full[offset - 1] : '';
        return (prev === '.' || prev === ':') ? m : `async (${params}) => {`;
      }],
      [/\blocal\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)+)\s*=\s*([^\n;]+)/g, (m, varsStr, rhsStr) => {
        const vars = varsStr.split(',').map(v => v.trim()).filter(Boolean);
        const vals = this._splitTopLevelCommas(rhsStr).map(v => v.trim());
        return vars.map((v, idx) => `let ${v} = ${vals[idx] !== undefined ? vals[idx] : 'null'}`).join('; ') + ';';
      }],
      [/\blocal\s+([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)+)(?=\s*(?:\n|$|;))/g, (m, varsStr) => {
        return varsStr.split(',').map(v => `let ${v.trim()}`).join('; ') + ';';
      }],
      [/\blocal\s+([A-Za-z_]\w*)\s*=/g, 'let $1 ='],
      [/\blocal\s+([A-Za-z_]\w*)(?=\s*(?:\n|$|;))/g, 'let $1'],
      [/~=/g, '!='],
      [/\band\b/g, noDot(() => '&&')],
      [/\bor\b/g, noDot(() => '||')],
      [/\bnot(?=\s|\()/g, noDot(() => '!')],
      [/\bnil\b/g, noDot(() => 'null')],
      [/(^|[^.])\.\.(?!\.)/g, '$1 +'],
      [/\bprint\s*\(/g, noDot(() => '_print(')],
      [/\bwarn\s*\(/g, noDot(() => '_warn(')]
    ];
    for (let r = 0; r < rules.length; r++) {
      work = work.replace(rules[r][0], rules[r][1]);
    }

    // Балансированная замена wait(...) даже для вложенных скобок (напр. wait(math.random(1, 3)))
    work = work.replace(/\bwait\s*\(/g, (m, offset, full) => {
      const prev = offset > 0 ? full[offset - 1] : '';
      if (prev === '.' || prev === ':') return m;
      return 'await ScriptEngine.wait(';
    });

    // Авто-ожидание для CRT мини-игры и виджета починки генератора: возвращает true / false
    work = work.replace(/\b((?:RetroMinigame|TerminalMinigame)\s*\.\s*(?:start|open|play)|startRetroMinigame|startTerminalMinigame|(?:GeneratorMinigame|GeneratorWidget)\s*\.\s*(?:start|open)|startGeneratorMinigame|openGeneratorWidget)\s*\(/g, (m, callee, offset, full) => {
      const prev = offset > 0 ? full[offset - 1] : '';
      if (prev === '.' || prev === ':') return m;
      return `await ${callee}(`;
    });

    // Авто-ожидание для последовательных шагов погони за живым углём, дверей и вспышек
    work = work.replace(/\b([A-Za-z_]\w*\s*\.\s*(?:flyWaypoints|rideElevator)|(?:CoalEvent|Cinematic)\s*\.\s*(?:flash|waitForDoor))\s*\(/g, (m, callee, offset, full) => {
      const before = full.slice(Math.max(0, offset - 8), offset);
      if (/\bawait\s+$/.test(before)) return m;
      const prev = offset > 0 ? full[offset - 1] : '';
      if (prev === '.' || prev === ':') return m;
      return `await ${callee}(`;
    });

    // 7. Возвращаем строковые литералы обратно
    return work.replace(/\uE000STR_(\d+)\uE001/g, (_, idx) => strings[Number(idx)] ?? '""');
  },

  _resolveWithCoopContext(resolve, value, ctxPid) {
    if (ctxPid && typeof Coop !== 'undefined' && Coop.active && Coop.runAsyncResolution) {
      Coop.runAsyncResolution(ctxPid, () => resolve(value));
    } else {
      resolve(value);
    }
  },

  _wrapPromiseWithCoopContext(promise, ctxPid) {
    if (!ctxPid || !promise || typeof promise.then !== 'function' || typeof Coop === 'undefined' || !Coop.active) {
      return promise;
    }
    return new Promise((resolve, reject) => {
      promise.then(
        val => this._resolveWithCoopContext(resolve, val, ctxPid),
        err => {
          if (ctxPid && typeof Coop !== 'undefined' && Coop.active && Coop.runAsyncResolution) {
            Coop.runAsyncResolution(ctxPid, () => reject(err));
          } else {
            reject(err);
          }
        }
      );
    });
  },

  wait(sec) {
    const s = this.session;
    const ctxPid = (typeof Coop !== 'undefined' && Coop.active) ? (Coop.getContextPlayerId ? Coop.getContextPlayerId() : (Coop._contextPlayerId || Coop.activePlayerId || null)) : null;
    const n = parseFloat(sec);
    if (sec === undefined || sec === null || !Number.isFinite(n) || n <= 0) {
      return new Promise(r => {
        const fire = () => {
          if (s === this.session && this.running) this._resolveWithCoopContext(r, undefined, ctxPid);
        };
        if (typeof Viewport !== 'undefined' && Viewport.mode === 'play') {
          this._nextFrameResolvers.push(fire);
        } else {
          setTimeout(fire, 16);
        }
      });
    }
    return new Promise(r => setTimeout(() => {
      if (s === this.session && this.running) this._resolveWithCoopContext(r, undefined, ctxPid);
    }, Math.max(1, n * 1000)));
  },

  updateFrame(dt) {
    if (!this.running) return;
    if (this._nextFrameResolvers && this._nextFrameResolvers.length > 0) {
      const pending = this._nextFrameResolvers.splice(0, this._nextFrameResolvers.length);
      for (let i = 0; i < pending.length; i++) {
        try { pending[i](); } catch (_) {}
      }
    }
    if (this._updateListeners && this._updateListeners.length > 0) {
      const list = this._updateListeners.slice();
      const sess = this.session;
      const isCoop = typeof Coop !== 'undefined' && Coop.active;
      for (let i = 0; i < list.length; i++) {
        if (!this.running || sess !== this.session) break;
        const entry = list[i];
        const fn = typeof entry === 'function' ? entry : entry?.fn;
        if (typeof fn !== 'function') continue;
        const eLvl = (entry && typeof entry === 'object') ? entry.levelId : null;
        try {
          let res;
          if (isCoop && eLvl) {
            const ctxId = Coop.getContextPlayerId();
            const ctxRec = Coop.players.get(ctxId);
            let targetPid = (ctxRec && ctxRec.connected && (!ctxRec.levelId || ctxRec.levelId === eLvl)) ? ctxId : null;
            if (!targetPid) {
              for (const [id, r] of Coop.players.entries()) {
                if (r && r.connected && r.levelId === eLvl) { targetPid = id; break; }
              }
            }
            if (!targetPid) continue;
            res = Coop.withContextPlayer(targetPid, () => fn(dt));
          } else {
            res = fn(dt);
          }
          if (res && typeof res.catch === 'function') {
            res.catch(err => this.log(`RunService.onUpdate: ${err?.message || err}`, 'error', 'RunService'));
          }
        } catch (err) {
          this.log(`RunService.onUpdate: ${err?.message || err}`, 'error', 'RunService');
        }
      }
    }
  },

  firePlayerJumped() {
    if (!this.running || !this._playerJumpedListeners?.length) return;
    const list = this._playerJumpedListeners.slice();
    const sess = this.session;
    const isCoop = typeof Coop !== 'undefined' && Coop.active;
    const curLvlId = isCoop ? (Coop.getPlayer?.()?.levelId || Level.data?.currentLevelId || null) : (Level.data?.currentLevelId || null);
    for (let i = 0; i < list.length; i++) {
      if (!this.running || sess !== this.session) break;
      const entry = list[i];
      const fn = typeof entry === 'function' ? entry : entry?.fn;
      if (typeof fn !== 'function') continue;
      const eLvl = (entry && typeof entry === 'object') ? entry.levelId : null;
      if (isCoop && eLvl && curLvlId && eLvl !== curLvlId) continue;
      try {
        const res = fn(this._playerApi);
        if (res && typeof res.catch === 'function') {
          res.catch(err => this.log(`Player.onJumped: ${err?.message || err}`, 'error', 'Player'));
        }
      } catch (err) {
        this.log(`Player.onJumped: ${err?.message || err}`, 'error', 'Player');
      }
    }
  },

  firePlayerLanded(obj, impactVy = 0) {
    if (!this.running || !this._playerLandedListeners?.length) return;
    const list = this._playerLandedListeners.slice();
    const sess = this.session;
    const isCoop = typeof Coop !== 'undefined' && Coop.active;
    const curLvlId = isCoop ? (Coop.getPlayer?.()?.levelId || Level.data?.currentLevelId || null) : (Level.data?.currentLevelId || null);
    const proxy = obj ? this.createObjectProxy(obj, curLvlId) : null;
    for (let i = 0; i < list.length; i++) {
      if (!this.running || sess !== this.session) break;
      const entry = list[i];
      const fn = typeof entry === 'function' ? entry : entry?.fn;
      if (typeof fn !== 'function') continue;
      const eLvl = (entry && typeof entry === 'object') ? entry.levelId : null;
      if (isCoop && eLvl && curLvlId && eLvl !== curLvlId) continue;
      try {
        const res = fn(proxy, impactVy);
        if (res && typeof res.catch === 'function') {
          res.catch(err => this.log(`Player.onLanded: ${err?.message || err}`, 'error', 'Player'));
        }
      } catch (err) {
        this.log(`Player.onLanded: ${err?.message || err}`, 'error', 'Player');
      }
    }
  },

  fireKeyEvent(kind, keyName) {
    if (!this.running || !keyName) return;
    const list = kind === 'pressed' ? this._keyPressedListeners : this._keyReleasedListeners;
    if (!list || !list.length) return;
    const copy = list.slice();
    const sess = this.session;
    const isCoop = typeof Coop !== 'undefined' && Coop.active;
    const curLvlId = isCoop ? (Coop.getPlayer?.()?.levelId || Level.data?.currentLevelId || null) : (Level.data?.currentLevelId || null);
    for (let i = 0; i < copy.length; i++) {
      if (!this.running || sess !== this.session) break;
      const entry = copy[i];
      const fn = typeof entry === 'function' ? entry : entry?.fn;
      if (typeof fn !== 'function') continue;
      const eLvl = (entry && typeof entry === 'object') ? entry.levelId : null;
      if (isCoop && eLvl && curLvlId && eLvl !== curLvlId) continue;
      try {
        const res = fn(keyName);
        if (res && typeof res.catch === 'function') {
          res.catch(err => this.log(`Input.${kind}: ${err?.message || err}`, 'error', 'Input'));
        }
      } catch (err) {
        this.log(`Input.${kind}: ${err?.message || err}`, 'error', 'Input');
      }
    }
  },

  _activeTweens: [],

  tween(duration, onStep, easing = 'cubic', isCancelled = null) {
    const s = this.session;
    const ctxPid = (typeof Coop !== 'undefined' && Coop.active) ? (Coop.getContextPlayerId ? Coop.getContextPlayerId() : (Coop._contextPlayerId || Coop.activePlayerId || null)) : null;
    return new Promise(resolve => {
      const tw = {
        session: s,
        ctxPid,
        start: performance.now(),
        ms: Math.max(16, duration * 1000),
        easing: easing === 'linear' ? 'linear' : 'cubic',
        isCancelled,
        onStep,
        resolve
      };
      this._activeTweens.push(tw);
    });
  },

  updateTweens() {
    const list = this._activeTweens;
    if (!list || list.length === 0) return;
    const now = performance.now();
    for (let i = list.length - 1; i >= 0; i--) {
      const tw = list[i];
      if (!this.running || tw.session !== this.session || (typeof tw.isCancelled === 'function' && tw.isCancelled())) {
        list.splice(i, 1);
        this._resolveWithCoopContext(tw.resolve, false, tw.ctxPid);
        continue;
      }
      const p = Math.min(1, (now - tw.start) / tw.ms);
      const ease = tw.easing === 'linear' ? p : (1 - Math.pow(1 - p, 3));
      tw.onStep(ease, p);
      if (p >= 1) {
        list.splice(i, 1);
        this._resolveWithCoopContext(tw.resolve, true, tw.ctxPid);
      }
    }
  },

  // Мысль, вызванная скриптом. sec = 0 -> висит, пока не вызовут hideThought()
  showThought(text, sec = 3, opts = null) {
    if (typeof Coop !== 'undefined' && Coop.active) {
      Coop.showThoughtFor(opts?.player || null, text, sec, opts);
      return;
    }
    const ts = Viewport.thoughtState;
    const s = parseFloat(sec);
    ts.forceText = String(text ?? '');
    ts.forceUntil = s === 0 ? Infinity : performance.now() + (isNaN(s) ? 3 : s) * 1000;
  },
  hideThought() { Viewport.thoughtState.forceUntil = 0; },

  resetPipesMinigame(clearListeners = false) {
    const pm = this.pipesMinigame;
    pm.active = false;
    pm.phase = 'idle';
    pm.slide = 0;
    pm.result = null;
    pm.holdTimer = 0;
    pm.totalPipes = 3;
    pm.duration = 60;
    pm.remaining = 60;
    pm.lastWholeSec = 60;
    pm.activated = [];
    pm.pipeAnim = [];
    if (clearListeners) {
      pm.onCompleted = [];
      pm.onFailed = [];
    }
  },

  _firePipesEvent(list, evName) {
    if (!Array.isArray(list) || !list.length) return;
    const sess = this.session;
    const snap = list.slice();
    const ctxPid = (typeof Coop !== 'undefined' && Coop.active) ? (Coop.getContextPlayerId ? Coop.getContextPlayerId() : (Coop._contextPlayerId || Coop.activePlayerId || null)) : null;
    for (let i = 0; i < snap.length; i++) {
      const fn = snap[i];
      if (typeof fn !== 'function') continue;
      Promise.resolve().then(() => {
        if (!this.running || this.session !== sess) return;
        if (ctxPid && typeof Coop !== 'undefined' && Coop.active) {
          return Coop.withContextPlayer(ctxPid, () => fn());
        }
        return fn();
      }).catch(err => {
        this.log(`${evName}: ${err?.message || err}`, 'error', evName);
      });
    }
  },

  playMinigameTick() {
    if (!this.running || typeof Howl === 'undefined') return;
    const cfg = typeof Level !== 'undefined' ? Level.data?.minigame : null;
    if (!cfg?.tickSoundId) return;
    const a = (Level.data?.audio || []).find(s => s.id === cfg.tickSoundId);
    if (!a?.dataUrl) return;
    const h = new Howl({
      src: [a.dataUrl],
      volume: Math.max(0, Math.min(1, (a.volume ?? 1) * (cfg.tickVolume ?? 0.7))),
      rate: Math.max(0.25, Math.min(2.5, (a.playbackRate || 1) * (cfg.tickPitch ?? 1.0)))
    });
    h.once('end', () => h.unload());
    h.play();
    if (typeof Coop !== 'undefined' && Coop.active && Coop.notifySoundPlay) {
      Coop.notifySoundPlay(h, 'global', null, 450);
    }
  },

  startPipesMinigame(pipeCount = 3, seconds = 60) {
    if (!this.running) return false;
    const total = Math.max(1, Math.min(12, Math.round(Number(pipeCount) || 3)));
    const dur = Math.max(1, Number(seconds) || 60);
    const pm = this.pipesMinigame;
    pm.active = true;
    pm.phase = 'in';
    pm.slide = 0;
    pm.result = null;
    pm.holdTimer = 0;
    pm.totalPipes = total;
    pm.duration = dur;
    pm.remaining = dur;
    pm.lastWholeSec = Math.ceil(dur);
    pm.activated = new Array(total).fill(false);
    pm.pipeAnim = new Array(total).fill(0);
    return true;
  },

  stopPipesMinigame() {
    const pm = this.pipesMinigame;
    if (!pm.active && pm.phase === 'idle') return;
    pm.result = null;
    pm.phase = 'out';
  },

  isPipesMinigameActive() {
    const pm = this.pipesMinigame;
    return !!(this.running && pm.active && pm.result === null);
  },

  activateValve(pipeNum) {
    const pm = this.pipesMinigame;
    if (!this.running || !pm.active || pm.result !== null) return false;
    const n = Math.round(Number(pipeNum));
    if (!Number.isFinite(n) || n < 1 || n > pm.totalPipes) {
      this.log(`activateValve(${pipeNum}): pipe index out of range (1..${pm.totalPipes})`, 'warn', 'PipesMinigame');
      return false;
    }
    const idx = n - 1;
    if (pm.activated[idx]) return false;
    pm.activated[idx] = true;
    if (pm.activated.every(Boolean)) {
      pm.result = 'completed';
      pm.phase = 'hold';
      pm.holdTimer = 0.4;
      this._firePipesEvent(pm.onCompleted, 'PipesMinigameCompleted');
    }
    return true;
  },

  updatePipesMinigame(dt) {
    if (!this.running) return;
    const pm = this.pipesMinigame;
    if (!pm.active && pm.slide <= 0) return;

    const animStep = Math.min(1, dt * 14);
    for (let i = 0; i < pm.pipeAnim.length; i++) {
      const target = pm.activated[i] ? 1 : 0;
      pm.pipeAnim[i] += (target - pm.pipeAnim[i]) * animStep;
    }

    if (pm.phase === 'in') {
      pm.slide = Math.min(1, pm.slide + dt / 0.36);
      if (pm.slide >= 1) pm.phase = 'active';
    } else if (pm.phase === 'hold') {
      pm.holdTimer -= dt;
      if (pm.holdTimer <= 0) pm.phase = 'out';
    } else if (pm.phase === 'out') {
      pm.slide = Math.max(0, pm.slide - dt / 0.42);
      if (pm.slide <= 0) {
        pm.active = false;
        pm.phase = 'idle';
      }
    }

    if (pm.result === null && (pm.phase === 'in' || pm.phase === 'active')) {
      pm.remaining = Math.max(0, pm.remaining - dt);
      const wholeSec = Math.ceil(pm.remaining);
      if (wholeSec !== pm.lastWholeSec) {
        pm.lastWholeSec = wholeSec;
        if (wholeSec > 0) this.playMinigameTick();
      }
      if (pm.remaining <= 0) {
        pm.result = 'failed';
        pm.phase = 'hold';
        pm.holdTimer = 0.4;
        this._firePipesEvent(pm.onFailed, 'PipesMinigameFailed');
      }
    }
  },

  resetRetroMinigame(clearListeners = false) {
    if (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.forceStop) {
      RetroMinigameUI.forceStop();
    }
    if (clearListeners && this.retroMinigame) {
      this.retroMinigame.onCompleted = [];
      this.retroMinigame.onFailed = [];
      this.retroMinigame.onPizzaCollected = [];
      this.retroMinigame.onLevelComplete = [];
    }
  },

  _makePlayerArg(playerId) {
    const pid = playerId || ((typeof Coop !== 'undefined' && Coop.active) ? (Coop.getContextPlayerId?.() || Coop.activePlayerId || 'host') : 'solo');
    return {
      id: pid,
      playerId: pid,
      name: (typeof Coop !== 'undefined' && Coop.active && Coop.players?.get(pid)?.name) || pid
    };
  },

  notifyRetroPizzaCollected(playerId, levelId, stageIdx, levelName) {
    if (!this.running || !this.retroMinigame) return;
    const list = this.retroMinigame.onPizzaCollected;
    if (!Array.isArray(list) || !list.length) return;
    const pArg = this._makePlayerArg(playerId);
    const run = () => {
      list.slice().forEach(fn => {
        try { fn(pArg, stageIdx || 1, levelId || '', levelName || ''); }
        catch (err) { this.log(`RetroPizzaCollected error: ${err?.message || err}`, 'error', 'RetroMinigame'); }
      });
    };
    if (typeof Coop !== 'undefined' && Coop.active && playerId && typeof Coop.withContextPlayer === 'function') {
      Coop.withContextPlayer(playerId, run);
    } else {
      run();
    }
  },

  notifyRetroLevelComplete(playerId, levelId, stageIdx, levelName) {
    if (!this.running || !this.retroMinigame) return;
    const list = this.retroMinigame.onLevelComplete;
    if (!Array.isArray(list) || !list.length) return;
    const pArg = this._makePlayerArg(playerId);
    const run = () => {
      list.slice().forEach(fn => {
        try { fn(pArg, stageIdx || 1, levelId || '', levelName || ''); }
        catch (err) { this.log(`RetroLevelComplete error: ${err?.message || err}`, 'error', 'RetroMinigame'); }
      });
    };
    if (typeof Coop !== 'undefined' && Coop.active && playerId && typeof Coop.withContextPlayer === 'function') {
      Coop.withContextPlayer(playerId, run);
    } else {
      run();
    }
  },

  resetRetroMinigameProgress() {
    if (this.retroMinigame?.terminals) {
      this.retroMinigame.terminals.clear();
    }
  },

  resetCoalEndings() {
    if (this.coalEndings) {
      this.coalEndings.onRelease = [];
      this.coalEndings.onTrue = [];
    }
  },

  notifyCoalEnding(kind) {
    if (!this.running || !this.coalEndings) return;
    const key = (kind === 'true') ? 'onTrue' : (kind === 'release' ? 'onRelease' : null);
    if (!key) return;
    const list = this.coalEndings[key];
    if (!Array.isArray(list) || !list.length) return;
    const runFor = (pid) => {
      const pArg = this._makePlayerArg(pid);
      const fire = () => {
        list.slice().forEach(fn => {
          try { fn(pArg, kind); }
          catch (err) { this.log(`CoalEnding(${kind}) error: ${err?.message || err}`, 'error', 'Achievements'); }
        });
      };
      if (typeof Coop !== 'undefined' && Coop.active && pid && typeof Coop.withContextPlayer === 'function') {
        Coop.withContextPlayer(pid, fire);
      } else {
        fire();
      }
    };
    if (typeof Coop !== 'undefined' && Coop.active && Coop.players && Coop.players.size > 0) {
      const activeIds = [];
      Coop.players.forEach((rec, pid) => {
        if (rec && rec.connected !== false) activeIds.push(pid);
      });
      if (activeIds.length) {
        activeIds.forEach(pid => runFor(pid));
        return;
      }
    }
    runFor('solo');
  },

  _resolveRetroTerminalKey(targetOrId, fallbackKey = '__default__') {
    if (targetOrId === null || targetOrId === undefined) return fallbackKey;
    if (typeof targetOrId === 'object') {
      if (targetOrId.id) return String(targetOrId.id);
      if (targetOrId.name) targetOrId = targetOrId.name;
      else return fallbackKey;
    }
    const raw = String(targetOrId).trim();
    if (!raw) return fallbackKey;
    if (typeof Level !== 'undefined' && Array.isArray(Level.data?.objects)) {
      const match = Level.data.objects.find(o => o && o.type !== 'script' && (o.id === raw || o.name === raw));
      if (match) return match.id;
    }
    return raw;
  },

  _getRetroTerminalState(terminalKey) {
    if (!this.retroMinigame.terminals) this.retroMinigame.terminals = new Map();
    const key = String(terminalKey || '__default__');
    let st = this.retroMinigame.terminals.get(key);
    if (!st) {
      st = { level: 1, levelId: null, completed: false };
      this.retroMinigame.terminals.set(key, st);
    }
    return st;
  },

  _extractRetroLevelSpec(val) {
    if (typeof val === 'number') {
      return Number.isFinite(val) ? { level: Math.max(1, Math.floor(val) || 1), levelId: null } : null;
    }
    if (typeof val === 'string' && val.trim() !== '') {
      const s = val.trim();
      if (/^\d+$/.test(s)) return { level: Math.max(1, Math.floor(Number(s)) || 1), levelId: null };
      return { level: null, levelId: s };
    }
    if (val && typeof val === 'object') {
      const rawId = val.levelId ?? val.id;
      if (rawId !== undefined && rawId !== null && String(rawId).trim() !== '') {
        return { level: null, levelId: String(rawId).trim() };
      }
      const rawLvl = val.level ?? val.stage ?? val.index;
      if (rawLvl !== undefined && rawLvl !== null && String(rawLvl).trim() !== '') {
        if (typeof rawLvl === 'number' && Number.isFinite(rawLvl)) {
          return { level: Math.max(1, Math.floor(rawLvl) || 1), levelId: null };
        }
        const s = String(rawLvl).trim();
        if (/^\d+$/.test(s)) return { level: Math.max(1, Math.floor(Number(s)) || 1), levelId: null };
        return { level: null, levelId: s };
      }
    }
    return null;
  },

  _isRetroLevelOpts(v) {
    return !!(v && typeof v === 'object' && !v.id && (
      v.level !== undefined || v.levelId !== undefined || v.stage !== undefined ||
      v.index !== undefined || v.terminal !== undefined || v.target !== undefined
    ));
  },

  setRetroMinigameLevel(targetOrOpts, maybeOpts, fallbackKey = '__default__') {
    let key = fallbackKey;
    let opts = targetOrOpts;
    if (maybeOpts !== undefined) {
      key = this._resolveRetroTerminalKey(targetOrOpts, fallbackKey);
      opts = maybeOpts;
    } else if (this._isRetroLevelOpts(targetOrOpts) && (targetOrOpts.terminal !== undefined || targetOrOpts.target !== undefined)) {
      key = this._resolveRetroTerminalKey(targetOrOpts.terminal ?? targetOrOpts.target, fallbackKey);
    }
    const st = this._getRetroTerminalState(key);
    const spec = this._extractRetroLevelSpec(opts);
    if (spec) {
      st.level = spec.level ?? st.level ?? 1;
      st.levelId = spec.levelId ?? null;
      st.completed = false;
    }
    return {
      terminalId: key,
      level: st.level,
      levelId: st.levelId,
      completed: !!st.completed
    };
  },

  getRetroMinigameLevel(targetOrId = null, fallbackKey = '__default__') {
    const key = this._resolveRetroTerminalKey(targetOrId, fallbackKey);
    const st = this._getRetroTerminalState(key);
    return {
      terminalId: key,
      level: st.level,
      levelId: st.levelId,
      isCompleted: !!st.completed
    };
  },

  resetRetroTerminalProgress(targetOrId = null, fallbackKey = '__default__') {
    const key = this._resolveRetroTerminalKey(targetOrId, fallbackKey);
    const st = this._getRetroTerminalState(key);
    st.completed = false;
  },

  _fireRetroEvent(type) {
    const rm = this.retroMinigame;
    if (!rm) return;
    if (type === 'completed') this._firePipesEvent(rm.onCompleted, 'RetroMinigameCompleted');
    else this._firePipesEvent(rm.onFailed, 'RetroMinigameFailed');
  },

  async startRetroMinigame(targetOrOpts, maybeOpts, fallbackKey = '__default__') {
    if (!this.running || typeof RetroMinigameUI === 'undefined') return false;
    let key = fallbackKey;
    let inlineOpts;

    if (maybeOpts !== undefined) {
      key = this._resolveRetroTerminalKey(targetOrOpts, fallbackKey);
      inlineOpts = maybeOpts;
    } else if (typeof targetOrOpts === 'number') {
      inlineOpts = targetOrOpts;
    } else if (this._isRetroLevelOpts(targetOrOpts)) {
      if (targetOrOpts.terminal !== undefined || targetOrOpts.target !== undefined) {
        key = this._resolveRetroTerminalKey(targetOrOpts.terminal ?? targetOrOpts.target, fallbackKey);
      }
      inlineOpts = targetOrOpts;
    } else if (targetOrOpts !== undefined && targetOrOpts !== null) {
      key = this._resolveRetroTerminalKey(targetOrOpts, fallbackKey);
    }

    const st = this._getRetroTerminalState(key);
    if (inlineOpts !== undefined) {
      const spec = this._extractRetroLevelSpec(inlineOpts);
      if (spec) {
        st.level = spec.level ?? st.level ?? 1;
        st.levelId = spec.levelId ?? null;
      }
    }

    const instantPass = typeof EngineSettings !== 'undefined'
      && typeof EngineSettings.get === 'function'
      && Boolean(EngineSettings.get().instantRetroMinigamePass);
    if (instantPass) {
      st.completed = true;
      this._fireRetroEvent('completed');
      return true;
    }

    const isCoop = typeof Coop !== 'undefined' && Coop.active;
    const callerPlayerId = isCoop ? Coop.getContextPlayerId() : 'host';
    if (isCoop && st.completed) {
      return false;
    }

    const sess = this.session;
    if (isCoop && typeof RetroMinigameUI.getActivePlayersForTerminal === 'function') {
      const others = RetroMinigameUI.getActivePlayersForTerminal(key, callerPlayerId);
      if (others.length > 0 && typeof RetroMinigameUI.showJoinConfirm === 'function') {
        const confirmed = await RetroMinigameUI.showJoinConfirm(others, key, callerPlayerId);
        if (!confirmed || !this.running || sess !== this.session || st.completed) return false;
      }
    }

    const passed = await RetroMinigameUI.start({
      terminalId: key,
      playerId: callerPlayerId,
      level: st.levelId ? undefined : (st.level || 1),
      levelId: st.levelId || undefined
    });
    if (!this.running || sess !== this.session) return false;
    if (passed && !st.completed) {
      st.completed = true;
      if (isCoop) {
        Coop.withContextPlayer(callerPlayerId, () => this._fireRetroEvent('completed'));
      } else {
        this._fireRetroEvent('completed');
      }
      return true;
    }
    if (isCoop) {
      Coop.withContextPlayer(callerPlayerId, () => this._fireRetroEvent('failed'));
    } else {
      this._fireRetroEvent('failed');
    }
    return false;
  },

  stopRetroMinigame() {
    if (typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.active) {
      RetroMinigameUI.exitWithFailure();
    }
  },

  isRetroMinigameActive() {
    return !!(this.running && typeof RetroMinigameUI !== 'undefined' && RetroMinigameUI.isBlocking());
  },

  resetGeneratorMinigame(clearListeners = false) {
    if (typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.forceStop) {
      GeneratorMinigameUI.forceStop();
    }
    if (clearListeners && this.generatorMinigame) {
      this.generatorMinigame.onCompleted = [];
      this.generatorMinigame.onFailed = [];
    }
  },

  resetGeneratorMinigameProgress() {
    if (this.generatorMinigame?.generators) {
      this.generatorMinigame.generators.clear();
    }
  },

  _getGeneratorState(genKey) {
    if (!this.generatorMinigame) {
      this.generatorMinigame = { onCompleted: [], onFailed: [], generators: new Map() };
    }
    if (!this.generatorMinigame.generators) this.generatorMinigame.generators = new Map();
    const key = String(genKey || '__default__');
    let st = this.generatorMinigame.generators.get(key);
    if (!st) {
      st = {
        requiredItems: ['Деталь 1', 'Деталь 2', 'Деталь 3'],
        slotLocks: [null, null, null],
        savedSlots: [null, null, null],
        title: 'Починка генератора',
        doneText: 'Готово',
        cancelText: 'Отмена'
      };
      this.generatorMinigame.generators.set(key, st);
    }
    if (!Array.isArray(st.slotLocks) || st.slotLocks.length !== 3) {
      st.slotLocks = [null, null, null];
    }
    return st;
  },

  _parseGeneratorItemsAndLocks(val) {
    if (!val) return null;
    const rawSeq = val.__isLuaTable && Array.isArray(val.__seq)
      ? val.__seq
      : (Array.isArray(val) ? val : null);
    if (!rawSeq || rawSeq.length === 0) return null;

    const items = [];
    const inlineLocks = {};
    for (let i = 0; i < rawSeq.length && items.length < 3; i++) {
      const entry = rawSeq[i];
      if (entry === undefined || entry === null) continue;
      if (typeof entry === 'object') {
        const rawName = entry.name ?? entry.item ?? entry.id ?? entry.part ?? (entry.__seq ? entry.__seq[0] : '');
        const nm = String(rawName ?? '').trim();
        if (!nm) continue;
        const slotIdx = items.length;
        items.push(nm);
        const req = entry.requires ?? entry.require ?? entry.lockedBy ?? entry.after ?? entry.unlockAfter ?? entry.lock;
        if (req !== undefined && req !== null && req !== false && req !== '') {
          inlineLocks[slotIdx] = req;
        }
      } else {
        const nm = String(entry).trim();
        if (nm) items.push(nm);
      }
    }
    return items.length ? { items, inlineLocks, isLua: !!val.__isLuaTable } : null;
  },

  _resolveGeneratorSlotLocks(reqItems, locksSpec, sequentialFlag = false, inlineLocks = null, inlineIsLua = false) {
    const out = [null, null, null];
    if (sequentialFlag) {
      out[1] = 0;
      out[2] = 1;
    }

    const norm = (s) => String(s ?? '').trim().toLowerCase();
    const resolveRef = (ref, isLua, asTargetSlot = false) => {
      if (ref === undefined || ref === null || ref === false || ref === '') return null;
      if (typeof ref === 'number' && Number.isFinite(ref)) {
        const n = Math.trunc(ref);
        if (isLua) return (n >= 1 && n <= 3) ? (n - 1) : null;
        return (n >= 0 && n <= 2) ? n : null;
      }
      const str = String(ref).trim();
      if (!str) return null;
      const low = norm(str);
      for (let i = 0; i < reqItems.length && i < 3; i++) {
        if (norm(reqItems[i]) === low) return i;
      }
      if (/^\d+$/.test(str)) {
        const n = parseInt(str, 10);
        if (isLua) return (n >= 1 && n <= 3) ? (n - 1) : null;
        return (n >= 0 && n <= 2) ? n : null;
      }
      if (asTargetSlot) {
        const slotNum = /^slot\s*(\d+)$/i.exec(str) || /^слот\s*(\d+)$/i.exec(str);
        if (slotNum) {
          const n = parseInt(slotNum[1], 10);
          return (n >= 1 && n <= 3) ? (n - 1) : null;
        }
      }
      return null;
    };

    const applySeqLocks = (seq, isLua) => {
      if (!Array.isArray(seq) || seq.length === 0) return;
      const isFalsy = (v) => v === undefined || v === null || v === false || v === '';
      // Если в начале/среди элементов есть пустые/false заглушки (напр. {nil, "Скрепка"} или [null, 0, null]),
      // то это позиционная карта зависимостей: seq[i] — требуемый слот для слота i.
      const hasPlaceholder = seq.some(isFalsy);
      if (hasPlaceholder) {
        for (let i = 0; i < seq.length && i < 3; i++) {
          const v = seq[i];
          if (isFalsy(v)) continue;
          const dep = resolveRef(v, isLua, false);
          if (dep !== null && dep !== i) out[i] = dep;
        }
        return;
      }
      // Иначе это список заблокированных слотов (напр. {"Провод"} или {"Провод", "Мотор"}):
      // каждый указанный слот закрыт замочком до задействования предыдущего слота (targetIdx - 1).
      for (let i = 0; i < seq.length; i++) {
        const targetIdx = resolveRef(seq[i], isLua, true);
        if (targetIdx !== null && targetIdx > 0 && targetIdx <= 2) {
          out[targetIdx] = targetIdx - 1;
        }
      }
    };

    if (inlineLocks && typeof inlineLocks === 'object') {
      for (const [idxStr, reqVal] of Object.entries(inlineLocks)) {
        const slotIdx = parseInt(idxStr, 10);
        if (slotIdx >= 0 && slotIdx <= 2) {
          const dep = resolveRef(reqVal, inlineIsLua, false);
          if (dep !== null && dep !== slotIdx) out[slotIdx] = dep;
        }
      }
    }

    if (locksSpec && typeof locksSpec === 'object') {
      if (locksSpec.__isLuaTable) {
        applySeqLocks(locksSpec.__seq, true);
        const map = locksSpec.__map || {};
        for (const [k, v] of Object.entries(map)) {
          const slotIdx = resolveRef(k, true, true);
          if (slotIdx === null || slotIdx < 0 || slotIdx > 2) continue;
          if (v === false || v === null || v === undefined || v === '') {
            out[slotIdx] = null;
          } else if (v === true) {
            if (slotIdx > 0) out[slotIdx] = slotIdx - 1;
          } else {
            const dep = resolveRef(v, true, false);
            if (dep !== null && dep !== slotIdx) out[slotIdx] = dep;
          }
        }
      } else if (Array.isArray(locksSpec)) {
        applySeqLocks(locksSpec, false);
      } else {
        for (const [k, v] of Object.entries(locksSpec)) {
          const slotIdx = resolveRef(k, false, true);
          if (slotIdx === null || slotIdx < 0 || slotIdx > 2) continue;
          if (v === false || v === null || v === undefined || v === '') {
            out[slotIdx] = null;
          } else if (v === true) {
            if (slotIdx > 0) out[slotIdx] = slotIdx - 1;
          } else {
            const dep = resolveRef(v, false, false);
            if (dep !== null && dep !== slotIdx) out[slotIdx] = dep;
          }
        }
      }
    }

    // Разрываем самоблокировки и циклы
    for (let i = 0; i < 3; i++) {
      if (out[i] === i) out[i] = null;
    }
    for (let i = 0; i < 3; i++) {
      const seen = new Set([i]);
      let cur = out[i];
      let prev = i;
      while (cur !== null && cur !== undefined) {
        if (seen.has(cur)) {
          out[prev] = null;
          break;
        }
        seen.add(cur);
        prev = cur;
        cur = out[cur];
      }
    }

    return out;
  },

  _extractGeneratorCall(arg1, arg2, arg3, fallbackKey = '__default__') {
    let key = fallbackKey;
    let itemsList = null;
    let inlineLocks = null;
    let inlineIsLua = false;
    let locksSpec = undefined;
    let sequentialFlag = undefined;
    let title = null;
    let doneText = null;
    let cancelText = null;

    const readOptsObj = (obj) => {
      if (!obj || typeof obj !== 'object') return;
      if (obj.target !== undefined || obj.generator !== undefined) {
        key = this._resolveRetroTerminalKey(obj.target ?? obj.generator, fallbackKey);
      }
      const rawList = obj.items ?? obj.required ?? obj.requiredItems ?? obj.parts ?? obj.slots;
      const parsed = this._parseGeneratorItemsAndLocks(rawList);
      if (parsed) {
        itemsList = parsed.items;
        inlineLocks = parsed.inlineLocks;
        inlineIsLua = parsed.isLua;
      } else if (obj.__isLuaTable && Array.isArray(obj.__seq) && obj.__seq.length > 0) {
        const seqParsed = this._parseGeneratorItemsAndLocks(obj);
        if (seqParsed) {
          itemsList = seqParsed.items;
          inlineLocks = seqParsed.inlineLocks;
          inlineIsLua = seqParsed.isLua;
        }
      }
      const rawLocks = obj.locks ?? obj.requires ?? obj.dependencies ?? obj.lockedBy ?? obj.after ?? obj.slotLocks;
      if (rawLocks !== undefined) locksSpec = rawLocks;
      const seqOpt = obj.sequential ?? obj.ordered ?? obj.inOrder ?? obj.sequence;
      if (seqOpt !== undefined) sequentialFlag = !!seqOpt;
      if (obj.title !== undefined && obj.title !== null) title = String(obj.title);
      if (obj.doneText !== undefined && obj.doneText !== null) doneText = String(obj.doneText);
      if (obj.cancelText !== undefined && obj.cancelText !== null) cancelText = String(obj.cancelText);
    };

    const isObjProxy = (v) => !!(v && typeof v === 'object' && !v.__isLuaTable && !Array.isArray(v) && (v.id !== undefined || typeof v.getPrompt === 'function'));

    // Pattern A: start("Скрепка", "Провод", "Мотор") -> 3 item name strings
    if (typeof arg1 === 'string' && typeof arg2 === 'string' && (typeof arg3 === 'string' || arg3 === undefined)) {
      if (typeof arg3 === 'string') {
        itemsList = [arg1.trim(), arg2.trim(), arg3.trim()].filter(Boolean);
      } else {
        key = this._resolveRetroTerminalKey(arg1, fallbackKey);
        itemsList = [arg2.trim()].filter(Boolean);
      }
    } else if (arg2 !== undefined && (isObjProxy(arg1) || typeof arg1 === 'string')) {
      // Pattern B: start(target, itemsOrOpts, extraOpts)
      key = this._resolveRetroTerminalKey(arg1, fallbackKey);
      const parsed2 = this._parseGeneratorItemsAndLocks(arg2);
      if (parsed2 && !arg2.items && !arg2.required && !arg2.requiredItems && !arg2.parts && !arg2.slots && !arg2.locks && !arg2.requires) {
        itemsList = parsed2.items;
        inlineLocks = parsed2.inlineLocks;
        inlineIsLua = parsed2.isLua;
        if (arg3 && typeof arg3 === 'object') readOptsObj(arg3);
      } else if (arg2 && typeof arg2 === 'object') {
        readOptsObj(arg2);
        if (arg3 && typeof arg3 === 'object') readOptsObj(arg3);
      }
    } else if (arg1 !== undefined && arg1 !== null) {
      const parsed1 = this._parseGeneratorItemsAndLocks(arg1);
      const hasConfigKeys = !!(arg1.items || arg1.required || arg1.requiredItems || arg1.parts || arg1.slots || arg1.title || arg1.locks || arg1.requires || arg1.dependencies || arg1.lockedBy || arg1.after || arg1.slotLocks || arg1.sequential !== undefined || arg1.ordered !== undefined);
      if (parsed1 && !hasConfigKeys) {
        itemsList = parsed1.items;
        inlineLocks = parsed1.inlineLocks;
        inlineIsLua = parsed1.isLua;
        if (arg2 && typeof arg2 === 'object') readOptsObj(arg2);
      } else if (isObjProxy(arg1) || typeof arg1 === 'string') {
        key = this._resolveRetroTerminalKey(arg1, fallbackKey);
      } else if (typeof arg1 === 'object') {
        readOptsObj(arg1);
      }
    }

    return { key, itemsList, inlineLocks, inlineIsLua, locksSpec, sequentialFlag, title, doneText, cancelText };
  },

  _applyGeneratorConfig(st, cfg) {
    let itemsChanged = false;
    if (cfg.itemsList && cfg.itemsList.length > 0) {
      const nextReq = [0, 1, 2].map(i => cfg.itemsList[i] || cfg.itemsList[cfg.itemsList.length - 1] || `Деталь ${i + 1}`);
      for (let i = 0; i < 3; i++) {
        if (st.requiredItems[i] !== nextReq[i]) {
          st.requiredItems[i] = nextReq[i];
          itemsChanged = true;
        }
      }
    }
    const hasLockUpdate = cfg.locksSpec !== undefined
      || cfg.sequentialFlag !== undefined
      || (cfg.inlineLocks && Object.keys(cfg.inlineLocks).length > 0);
    if (hasLockUpdate) {
      st.slotLocks = this._resolveGeneratorSlotLocks(
        st.requiredItems,
        cfg.locksSpec,
        !!cfg.sequentialFlag,
        cfg.inlineLocks,
        cfg.inlineIsLua
      );
    } else if (itemsChanged) {
      st.slotLocks = [null, null, null];
    }
    if (cfg.title !== null) st.title = cfg.title;
    if (cfg.doneText !== null) st.doneText = cfg.doneText;
    if (cfg.cancelText !== null) st.cancelText = cfg.cancelText;
  },

  setGeneratorRequirements(arg1, arg2, arg3, fallbackKey = '__default__') {
    const cfg = this._extractGeneratorCall(arg1, arg2, arg3, fallbackKey);
    const st = this._getGeneratorState(cfg.key);
    this._applyGeneratorConfig(st, cfg);
    return this.getGeneratorProgress(cfg.key, fallbackKey);
  },

  getGeneratorProgress(targetOrId = null, fallbackKey = '__default__') {
    const key = this._resolveRetroTerminalKey(targetOrId, fallbackKey);
    const st = this._getGeneratorState(key);
    const installedCount = st.savedSlots.filter(Boolean).length;
    return {
      generatorId: key,
      installed: installedCount,
      installedCount,
      required: 3,
      remaining: Math.max(0, 3 - installedCount),
      isCompleted: installedCount >= 3,
      requiredItems: st.requiredItems.slice(),
      slotLocks: st.slotLocks.slice()
    };
  },

  resetGeneratorProgress(targetOrId = null, fallbackKey = '__default__') {
    const key = this._resolveRetroTerminalKey(targetOrId, fallbackKey);
    const st = this._getGeneratorState(key);
    st.savedSlots = [null, null, null];
  },

  _fireGeneratorEvent(type) {
    const gm = this.generatorMinigame;
    if (!gm) return;
    if (type === 'completed') this._firePipesEvent(gm.onCompleted, 'GeneratorMinigameCompleted');
    else this._firePipesEvent(gm.onFailed, 'GeneratorMinigameFailed');
  },

  async startGeneratorMinigame(arg1, arg2, arg3, fallbackKey = '__default__') {
    if (!this.running || typeof GeneratorMinigameUI === 'undefined') return false;
    const cfg = this._extractGeneratorCall(arg1, arg2, arg3, fallbackKey);
    const st = this._getGeneratorState(cfg.key);
    this._applyGeneratorConfig(st, cfg);

    const isCoop = typeof Coop !== 'undefined' && Coop.active;
    const callerPlayerId = isCoop ? Coop.getContextPlayerId() : 'host';
    if (isCoop && typeof GeneratorMinigameUI.getActivePlayersForGenerator === 'function') {
      const others = GeneratorMinigameUI.getActivePlayersForGenerator(cfg.key, callerPlayerId);
      if (others.length > 0) {
        Coop.showThoughtFor?.(callerPlayerId, `Занято (${others[0].name})`, 2.0);
        return false;
      }
    }

    const sess = this.session;
    const passed = await GeneratorMinigameUI.open({
      generatorId: cfg.key,
      playerId: callerPlayerId,
      title: st.title,
      doneText: st.doneText,
      cancelText: st.cancelText,
      requiredItems: st.requiredItems.slice(),
      slotLocks: st.slotLocks.slice(),
      savedSlots: st.savedSlots.slice(),
      inventory: this.inventory.slice(),
      onCommit: ({ savedSlots, remainingInventory }) => {
        if (!this.running || sess !== this.session) return;
        st.savedSlots = savedSlots;
        const prevInv = Array.isArray(this.inventory) ? this.inventory : [];
        const keptIndices = new Set(remainingInventory.map(entry => entry.origIdx));
        if (isCoop && typeof Coop.onKeyItemRemoved === 'function') {
          for (let i = 0; i < prevInv.length; i++) {
            if (!keptIndices.has(i)) {
              const rem = prevInv[i];
              if (rem && (rem.id || rem.itemId)) {
                Coop.onKeyItemRemoved(rem.id || rem.itemId, callerPlayerId);
              }
            }
          }
        }
        const equippedOrigIdx = this.activeSlotIdx;
        const nextInv = remainingInventory.map(entry => entry.clean);
        const newActive = equippedOrigIdx >= 0
          ? remainingInventory.findIndex(entry => entry.origIdx === equippedOrigIdx)
          : -1;
        this.inventory = nextInv;
        this.activeSlotIdx = newActive;
      }
    });

    if (!this.running || sess !== this.session) return false;
    if (isCoop) {
      Coop.withContextPlayer(callerPlayerId, () => this._fireGeneratorEvent(passed ? 'completed' : 'failed'));
    } else {
      this._fireGeneratorEvent(passed ? 'completed' : 'failed');
    }
    return !!passed;
  },

  stopGeneratorMinigame() {
    if (typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.active) {
      GeneratorMinigameUI.cancel();
    }
  },

  isGeneratorMinigameActive() {
    return !!(this.running && typeof GeneratorMinigameUI !== 'undefined' && GeneratorMinigameUI.isBlocking());
  },

  resetTweakGroupFlags() {
    this._tweakStateFlags.clear();
  },

  _resolveTargetLevel(levelNameOrId) {
    if (typeof Level === 'undefined' || !Level.data?.levels) return null;
    if (!levelNameOrId) return Level.getCurrentLevel?.() || null;
    const key = String(levelNameOrId);
    if (Level.data.levels[key]) return Level.data.levels[key];
    const all = Object.values(Level.data.levels);
    const exact = all.find(l => l.name === key);
    if (exact) return exact;
    const low = key.toLowerCase();
    return all.find(l => String(l.name || '').toLowerCase() === low) || null;
  },

  _findTweakGroupInLevel(lvl, groupNameOrId) {
    if (!lvl || !Array.isArray(lvl.objects) || !groupNameOrId) return null;
    const key = String(groupNameOrId);
    const groups = lvl.objects.filter(o => o && o.type === 'tweakGroup');
    return groups.find(g => g.id === key)
      || groups.find(g => g.name === key)
      || groups.find(g => String(g.name || '').toLowerCase() === key.toLowerCase())
      || null;
  },

  _applyTweakEffectsToScene(affected) {
    if (!Array.isArray(affected)) return;
    for (let i = 0; i < affected.length; i++) {
      const { obj, oldX, oldY, changed } = affected[i];
      if (!obj) continue;
      if (typeof Viewport !== 'undefined') {
        Viewport.syncChildPromptPositions?.(obj.id);
        Viewport.markDynamic?.(obj.id);
      }
      if (obj.type === 'pointLight') {
        if (typeof FX !== 'undefined') FX.invalidateLight?.(obj.id, true);
      } else if (changed && typeof FX !== 'undefined' && FX.onObjectGeometryChanged) {
        FX.onObjectGeometryChanged(obj, oldX, oldY, true);
      }
    }
    if (typeof FX !== 'undefined') FX._segs = null;
    if (typeof Viewport !== 'undefined') Viewport.invalidateScene?.();
  },

  setTweakGroupState(groupNameOrId, state, levelNameOrId = null) {
    const targetLvl = this._resolveTargetLevel(levelNameOrId);
    if (!targetLvl) {
      this.log(`TweakGroups: level '${levelNameOrId}' not found`, 'warn', 'TweakGroups');
      return false;
    }
    const tg = this._findTweakGroupInLevel(targetLvl, groupNameOrId);
    if (!tg) {
      this.log(`TweakGroups: group '${groupNameOrId}' not found on level '${targetLvl.name}'`, 'warn', 'TweakGroups');
      return false;
    }
    const next = Level.normalizeTweakState(state);
    let lvlFlags = this._tweakStateFlags.get(targetLvl.id);
    if (!lvlFlags) {
      lvlFlags = new Map();
      this._tweakStateFlags.set(targetLvl.id, lvlFlags);
    }
    lvlFlags.set(tg.id, next);

    if (targetLvl.id === Level.data?.currentLevelId) {
      const res = Level.setTweakGroupState(tg, next, Level.data.objects, {
        foldersList: Level.data.folders,
        captureCurrent: true
      });
      this._applyTweakEffectsToScene(res.affected);
    } else {
      const res = Level.setTweakGroupState(tg, next, targetLvl.objects, {
        foldersList: targetLvl.folders,
        captureCurrent: true
      });
      if (typeof Viewport !== 'undefined') {
        res.affected.forEach(({ obj }) => Viewport.syncChildPromptPositions?.(obj.id, null, targetLvl.id));
        Viewport.invalidateLevelScene?.(targetLvl.id);
      }
    }
    return next;
  },

  toggleTweakGroupState(groupNameOrId, levelNameOrId = null) {
    const targetLvl = this._resolveTargetLevel(levelNameOrId);
    if (!targetLvl) {
      this.log(`TweakGroups: level '${levelNameOrId}' not found`, 'warn', 'TweakGroups');
      return false;
    }
    const tg = this._findTweakGroupInLevel(targetLvl, groupNameOrId);
    if (!tg) {
      this.log(`TweakGroups: group '${groupNameOrId}' not found on level '${targetLvl.name}'`, 'warn', 'TweakGroups');
      return false;
    }
    const lvlFlags = this._tweakStateFlags.get(targetLvl.id);
    const cur = (lvlFlags && lvlFlags.has(tg.id)) ? lvlFlags.get(tg.id) : !!tg.tweakState;
    return this.setTweakGroupState(tg.id, !cur, targetLvl.id);
  },

  getTweakGroupState(groupNameOrId, levelNameOrId = null) {
    const targetLvl = this._resolveTargetLevel(levelNameOrId);
    if (!targetLvl) return false;
    const tg = this._findTweakGroupInLevel(targetLvl, groupNameOrId);
    if (!tg) return false;
    const lvlFlags = this._tweakStateFlags.get(targetLvl.id);
    if (lvlFlags && lvlFlags.has(tg.id)) return !!lvlFlags.get(tg.id);
    return !!tg.tweakState;
  },

  applyTweakGroupFlagsForCurrentLevel() {
    if (typeof Level === 'undefined' || !Level.data?.levels) return;
    const curLvl = Level.getCurrentLevel?.();
    if (!curLvl) return;
    const lvlFlags = this._tweakStateFlags.get(curLvl.id);
    if (!lvlFlags || !lvlFlags.size) return;
    lvlFlags.forEach((nextState, tgId) => {
      const tg = (curLvl.objects || []).find(o => o && o.id === tgId && o.type === 'tweakGroup');
      if (!tg) return;
      const res = Level.setTweakGroupState(tg, nextState, curLvl.objects, {
        foldersList: curLvl.folders,
        captureCurrent: true
      });
      if (typeof Viewport !== 'undefined') {
        res.affected.forEach(({ obj }) => Viewport.syncChildPromptPositions?.(obj.id));
      }
    });
  },

  start(opts = {}) {
    this.session++;
    this.running = true;
    this.activeContexts = [];
    if (Array.isArray(opts?.preservedInventory)) {
      this.inventory = opts.preservedInventory;
      this.activeSlotIdx = (Number.isInteger(opts.preservedActiveSlotIdx) && opts.preservedActiveSlotIdx >= 0 && opts.preservedActiveSlotIdx < this.inventory.length)
        ? opts.preservedActiveSlotIdx
        : -1;
    } else {
      this.inventory = [];
      this.activeSlotIdx = -1;
    }
    this.progressBar.visible = false;
    clearTimeout(this.progressBarTimeout);
    this.shakingObjects.clear();
    this._updateListeners = [];
    this._playerJumpedListeners = [];
    this._playerLandedListeners = [];
    this._keyPressedListeners = [];
    this._keyReleasedListeners = [];
    this._nextFrameResolvers = [];
    this.resetPipesMinigame(true);
    this.resetRetroMinigame(true);
    this.resetGeneratorMinigame(true);
    this.resetCoalEndings();
    this.hideThought();
    if (typeof Level !== 'undefined' && Array.isArray(Level.data?.objects)) {
      for (let i = 0; i < Level.data.objects.length; i++) {
        const o = Level.data.objects[i];
        o._onTrigger = null;
        o._onTriggers = null;
        o._onTouched = null;
        o._onTouchBegin = null;
        o._onTouchEnd = null;
        o._onLanded = null;
      }
    }
    VFX.clear(); GameUI.reset();
    const curLvl = typeof Level !== 'undefined' ? Level.getCurrentLevel?.() : null;
    const curLvlId = curLvl?.id || (typeof Level !== 'undefined' ? Level.data?.currentLevelId : null) || '__default';
    const curLvlName = curLvl?.name || 'Level';
    const isRevisit = this._visitedLevels.has(curLvlId);
    this._visitedLevels.add(curLvlId);
    this._startedLevelsInSession = new Set([curLvlId]);

    const audioFadeInSec = opts?.audioFadeInSec !== undefined ? Number(opts.audioFadeInSec) : (isRevisit ? 0.45 : 0);
    this.restoreLevelSounds(curLvlId, audioFadeInSec);
    this.initLevelSpatialAudio(curLvlId, audioFadeInSec);
    this.warmSoundtracksUrl?.();

    this.log(`Playtest started (${curLvlName})`, 'info', 'Playtest');
    const scripts = [];
    const objs = Level.data.objects;
    for (let i = 0; i < objs.length; i++) {
      if (objs[i].type === 'script') scripts.push(objs[i]);
    }
    this._premarkAnimatedObjects(scripts, objs);
    if (scripts.length > 0 && typeof EngineTasks !== 'undefined') {
      EngineTasks.pulse('playtest-scripts', `Compiling level scripts (${scripts.length})...`, 360, 72);
    }
    this._inLevelResumePass = isRevisit;
    try {
      for (let i = 0; i < scripts.length; i++) {
        this.executeScript(scripts[i]);
      }
    } finally {
      this._inLevelResumePass = false;
      if (typeof EngineTasks !== 'undefined') {
        EngineTasks.finish('playtest', 'Level scripts ready', 320);
      }
    }
  },

  // Boot a level's scripts once during Co-op parallel multi-level play without resetting other levels
  ensureLevelScriptsRunning(levelId) {
    if (!this.running || !levelId || typeof Level === 'undefined') return false;
    if (this._startedLevelsInSession.has(levelId)) return false;
    const lvl = Level.data?.levels?.[levelId];
    if (!lvl) return false;
    this._startedLevelsInSession.add(levelId);
    const prevLvlId = Level.data.currentLevelId;
    const isRevisit = this._visitedLevels.has(levelId);
    this._visitedLevels.add(levelId);
    Level.data.currentLevelId = levelId;
    Level._objMapSrc = null; Level._objMap = null; Level._objMapLen = -1;
    try {
      this.applyTweakGroupFlagsForCurrentLevel();
      const objs = lvl.objects || [];
      for (let i = 0; i < objs.length; i++) {
        const o = objs[i];
        o._onTrigger = null;
        o._onTriggers = null;
        o._onTouched = null;
        o._onTouchBegin = null;
        o._onTouchEnd = null;
        o._onLanded = null;
      }
      const scripts = objs.filter(o => o && o.type === 'script');
      this._premarkAnimatedObjects(scripts, objs);
      this._inLevelResumePass = isRevisit;
      for (let i = 0; i < scripts.length; i++) {
        this.executeScript(scripts[i]);
      }
    } finally {
      this._inLevelResumePass = false;
      Level.data.currentLevelId = prevLvlId;
      Level._objMapSrc = null; Level._objMap = null; Level._objMapLen = -1;
    }
    return true;
  },

  _premarkAnimatedObjects(scripts, objs) {
    if (!scripts?.length || !objs?.length) return;
    const mutateRe = /\b(moveTo|slide|rotateTo|rotate|rotateBy|setPosition|destroy|show|hide|setVisible)\b|\.\s*(x|y|rotation|visible)\s*=/;
    const findRe = /(?:Workspace\s*[:.]\s*(?:find|Find|FindFirstChild)|findObject)\s*\(\s*(["'])([^"'\n]+)\1\s*\)/g;
    const tweakRe = /\b(?:TweakGroups?|setState|toggle)\s*[:.(]\s*["']([^"'\n]+)["']/g;
    const byName = new Map();
    for (let i = 0; i < objs.length; i++) {
      const o = objs[i];
      if (o.type !== 'script' && !byName.has(o.name)) byName.set(o.name, o);
    }
    const dynIds = [];
    const addTargetIfDyn = (target) => {
      if (!target) return;
      if (target.type === 'tweakGroup' && typeof Level.getTweakGroupDescendants === 'function') {
        const desc = Level.getTweakGroupDescendants(target.id, objs, Level.data?.folders);
        for (let k = 0; k < desc.length; k++) addTargetIfDyn(desc[k]);
        return;
      }
      if (target.type === 'build' || target.blockLight || target.blockLighting) {
        dynIds.push(target.id);
      }
    };
    for (let i = 0; i < scripts.length; i++) {
      const s = scripts[i];
      const src = s.source || '';
      if (/\bTweakGroups?\b/.test(src)) {
        tweakRe.lastIndex = 0;
        let tm;
        while ((tm = tweakRe.exec(src)) !== null) {
          addTargetIfDyn(byName.get(tm[1]));
        }
      }
      if (!mutateRe.test(src)) continue;
      if (s.parent) {
        addTargetIfDyn(objs.find(o => o.id === s.parent));
      }
      findRe.lastIndex = 0;
      let m;
      while ((m = findRe.exec(src)) !== null) {
        addTargetIfDyn(byName.get(m[2]));
      }
    }
    if (dynIds.length > 0) {
      if (typeof FX !== 'undefined' && FX.prewarmDynamicObjects) FX.prewarmDynamicObjects(dynIds);
      if (typeof Viewport !== 'undefined' && Viewport.markDynamic) {
        for (let i = 0; i < dynIds.length; i++) Viewport.markDynamic(dynIds[i]);
      }
    }
  },

  stop() {
    const wasRunning = this.running;
    this.session++;
    this.running = false;
    if (wasRunning) this.log('Playtest stopped', 'info', 'Playtest');
    this.activeContexts = [];
    this._activeTweens.length = 0;
    this._updateListeners = [];
    this._playerJumpedListeners = [];
    this._playerLandedListeners = [];
    this._keyPressedListeners = [];
    this._keyReleasedListeners = [];
    this._nextFrameResolvers = [];
    this._playerApi = null;
    this.inventory = [];
    this.shakingObjects.clear();
    this.resetPlaytestState();
    this.resetTweakGroupFlags();
    this.resetPipesMinigame(true);
    this.resetRetroMinigame(true);
    this.resetRetroMinigameProgress();
    this.resetGeneratorMinigame(true);
    this.resetGeneratorMinigameProgress();
    this.resetCoalEndings();
    this.progressBar.visible = false;
    clearTimeout(this.progressBarTimeout);
    this.hideThought();
    if (typeof Level !== 'undefined' && Array.isArray(Level.data?.objects)) {
      for (let i = 0; i < Level.data.objects.length; i++) {
        const o = Level.data.objects[i];
        o._onTrigger = null;
        o._onTriggers = null;
        o._onTouched = null;
        o._onTouchBegin = null;
        o._onTouchEnd = null;
        o._onLanded = null;
      }
    }
    VFX.clear(); GameUI.reset();
  },

  suspendLevelSounds(levelId, fadeSec = 0) {
    if (!levelId || !this._activeScriptSounds) return;
    const savedList = this._levelAudioStates.get(levelId) || [];
    const safeFade = Math.max(0, Number(fadeSec) || 0);
    for (const entry of Array.from(this._activeScriptSounds)) {
      if (entry.levelId !== levelId) continue;
      this._activeScriptSounds.delete(entry);
      entry._fadeToken = (entry._fadeToken || 0) + 1;
      const tok = entry._fadeToken;
      let curSeek = 0;
      let wasPlaying = false;
      try {
        wasPlaying = !!entry.howl.playing();
        const s = entry.howl.seek();
        if (typeof s === 'number' && Number.isFinite(s)) curSeek = s;
      } catch (_) {}

      const saved = {
        id: entry.id,
        name: entry.name,
        levelId,
        loop: !!entry.loop,
        baseVol: entry.baseVol ?? 1,
        seek: curSeek,
        wasPlaying,
        entry
      };
      savedList.push(saved);

      if (wasPlaying) {
        if (safeFade > 0) {
          try {
            const curVol = Number(entry.howl.volume?.() ?? saved.baseVol);
            entry.howl.fade(curVol, 0, Math.round(safeFade * 1000));
          } catch (_) {}
          setTimeout(() => {
            if (entry._fadeToken !== tok) return;
            try {
              const s = entry.howl.seek();
              if (typeof s === 'number' && Number.isFinite(s)) saved.seek = s;
            } catch (_) {}
            try { entry.howl.pause(); } catch (_) {}
          }, Math.round(safeFade * 1000) + 25);
        } else {
          try { entry.howl.pause(); } catch (_) {}
        }
      }
    }
    if (savedList.length > 0) {
      this._levelAudioStates.set(levelId, savedList);
    }
    this.suspendLevelSpatialAudio(levelId, safeFade);
  },

  restoreLevelSounds(levelId, fadeInSec = 0) {
    if (!levelId || !this._levelAudioStates) return 0;
    const list = this._levelAudioStates.get(levelId);
    if (!list || !list.length) return 0;
    this._levelAudioStates.delete(levelId);
    const safeFade = Math.max(0, Number(fadeInSec) || 0);
    let restored = 0;

    for (let i = 0; i < list.length; i++) {
      const saved = list[i];
      const entry = saved.entry;
      if (!entry || !entry.howl) continue;
      entry._fadeToken = (entry._fadeToken || 0) + 1;
      this._activeScriptSounds.add(entry);
      const catMul = (typeof GameMenu !== 'undefined' && GameMenu.getAudioVolumeMultiplier)
        ? GameMenu.getAudioVolumeMultiplier(entry.id) : 1;
      const targetVol = Math.max(0, Math.min(1, (saved.baseVol ?? 1) * catMul));
      if (saved.wasPlaying) {
        restored++;
        try {
          const stillPlaying = !!entry.howl.playing();
          if (!stillPlaying) {
            entry.howl.volume(safeFade > 0 ? 0 : targetVol);
            entry.howl.play();
            if (saved.seek > 0) entry.howl.seek(saved.seek);
          }
          if (safeFade > 0) {
            const fromVol = Number(entry.howl.volume?.() ?? 0);
            entry.howl.fade(fromVol, targetVol, Math.round(safeFade * 1000));
          } else {
            entry.howl.volume(targetVol);
          }
        } catch (_) {}
      }
    }
    return restored;
  },

  _parseAudioFadeOpts(arg) {
    const out = { fade: 0, fadeIn: 0, fadeOut: 0, volume: null, loop: null, rate: null };
    if (typeof arg === 'number') {
      const f = Math.max(0, Number(arg) || 0);
      out.fade = f;
      out.fadeIn = f;
      out.fadeOut = f;
      return out;
    }
    if (arg && typeof arg === 'object') {
      const src = arg.__isLuaTable ? (arg.__map || {}) : arg;
      const rawFade = src.fade ?? src.duration ?? src.sec ?? src.time ?? 0;
      const f = Math.max(0, Number(rawFade) || 0);
      out.fade = f;
      out.fadeIn = Math.max(0, Number(src.fadeIn ?? f) || 0);
      out.fadeOut = Math.max(0, Number(src.fadeOut ?? f) || 0);
      if (src.volume !== undefined && Number.isFinite(Number(src.volume))) {
        out.volume = Math.max(0, Math.min(1, Number(src.volume)));
      }
      if (src.loop !== undefined) out.loop = !!src.loop;
      const rawRate = src.rate ?? src.pitch;
      if (rawRate !== undefined && Number.isFinite(Number(rawRate))) {
        out.rate = Math.max(0.25, Math.min(3, Number(rawRate)));
      }
    }
    return out;
  },

  _ostBaseUrl: '',
  _ostUrlPromise: null,
  _ostUrlDir: null,

  getEffectiveSoundtracksFolder() {
    const configured = (typeof Level !== 'undefined' && typeof Level.data?.soundtracksSettings?.folderPath === 'string')
      ? Level.data.soundtracksSettings.folderPath.trim()
      : '';
    return configured || '';
  },

  warmSoundtracksUrl(overrideDir = null) {
    if (typeof window === 'undefined' || !window.electronAPI || typeof window.electronAPI.getSoundtracksUrl !== 'function') {
      return Promise.resolve('');
    }
    const dir = (overrideDir !== null && overrideDir !== undefined) ? String(overrideDir).trim() : this.getEffectiveSoundtracksFolder();
    if (this._ostBaseUrl && this._ostUrlDir === dir) return Promise.resolve(this._ostBaseUrl);
    if (this._ostUrlPromise && this._ostUrlDir === dir) return this._ostUrlPromise;
    this._ostUrlDir = dir;
    this._ostUrlPromise = window.electronAPI.getSoundtracksUrl(dir || '').then(res => {
      if (res && res.success && res.baseUrl) {
        this._ostBaseUrl = res.baseUrl;
        return res.baseUrl;
      }
      return '';
    }).catch(() => '').finally(() => {
      this._ostUrlPromise = null;
    });
    return this._ostUrlPromise;
  },

  getSoundtrackUrl(track) {
    if (!track || !track.fileName) return '';
    const enc = encodeURIComponent(track.fileName);
    if (typeof window !== 'undefined' && window.electronAPI && this._ostBaseUrl) {
      return `${this._ostBaseUrl}/${enc}`;
    }
    if (typeof window !== 'undefined' && window.electronAPI && typeof window.electronAPI.getSoundtracksUrl === 'function') {
      // Trigger warm-up for next calls; caller can await warmSoundtracksUrl() if empty
      return '';
    }
    return `./soundtracks/${enc}`;
  },

  _toSoundtrackAsset(track) {
    if (!track || typeof track !== 'object') return null;
    return {
      id: track.id,
      name: track.name || track.fileName,
      fileName: track.fileName,
      volume: Number.isFinite(Number(track.volume)) ? Number(track.volume) : 1,
      playbackRate: Number.isFinite(Number(track.playbackRate)) ? Number(track.playbackRate) : 1,
      loop: track.loop !== undefined ? Boolean(track.loop) : true,
      isSoundtrack: true,
      isSoundtrackService: true,
      soundtrackTitle: (track.trackTitle || '').trim() || track.name || track.fileName.replace(/\.[^.]+$/, '')
    };
  },

  findSoundtrackTrack(idOrName) {
    const needle = String(idOrName ?? '').trim();
    if (!needle || typeof Level === 'undefined') return null;
    const tracks = Array.isArray(Level.data?.soundtracksSettings?.tracks) ? Level.data.soundtracksSettings.tracks : [];
    const exact = tracks.find(t => t && (t.id === needle || t.name === needle || t.fileName === needle));
    if (exact) return this._toSoundtrackAsset(exact);
    const lower = needle.toLowerCase();
    const ci = tracks.find(t => t && (
      String(t.id || '').toLowerCase() === lower ||
      String(t.name || '').toLowerCase() === lower ||
      String(t.fileName || '').toLowerCase() === lower ||
      String(t.trackTitle || '').toLowerCase() === lower
    ));
    return ci ? this._toSoundtrackAsset(ci) : null;
  },

  _stopAudioEntry(entry, fadeSec = 0) {
    if (!entry || !entry.howl) return;
    if (typeof Viewport !== 'undefined' && Viewport.hideNowPlayingIfMatch) {
      Viewport.hideNowPlayingIfMatch(entry.id);
    }
    const tok = entry._fadeToken = (entry._fadeToken || 0) + 1;
    const safeFade = Math.max(0, Number(fadeSec) || 0);
    if (safeFade <= 0) {
      entry._fadingOut = false;
      try { entry.howl.stop(); } catch (_) {}
      try { entry.howl.unload(); } catch (_) {}
      this._activeScriptSounds?.delete(entry);
      return;
    }
    entry._fadingOut = true;
    try {
      const curVol = Number(entry.howl.volume?.() ?? entry.baseVol ?? 1);
      if (entry.howl.playing()) {
        entry.howl.fade(curVol, 0, Math.round(safeFade * 1000));
      }
    } catch (_) {}
    setTimeout(() => {
      if (entry._fadeToken !== tok) return;
      entry._fadingOut = false;
      try { entry.howl.stop(); } catch (_) {}
      try { entry.howl.unload(); } catch (_) {}
      this._activeScriptSounds?.delete(entry);
    }, Math.round(safeFade * 1000) + 25);
  },

  stopScriptSounds(idOrName = null, fadeOrOpts = 0) {
    let target = idOrName;
    let fadeSec = 0;
    if (typeof idOrName === 'number' || (idOrName && typeof idOrName === 'object')) {
      fadeSec = this._parseAudioFadeOpts(idOrName).fadeOut;
      target = null;
    } else if (fadeOrOpts !== undefined && fadeOrOpts !== null) {
      fadeSec = this._parseAudioFadeOpts(fadeOrOpts).fadeOut;
    }

    if (this._activeScriptSounds) {
      for (const entry of Array.from(this._activeScriptSounds)) {
        if (target !== null && target !== undefined) {
          if (entry.id !== target && entry.name !== target) continue;
        }
        this._stopAudioEntry(entry, fadeSec);
      }
    }
    if (this._levelAudioStates) {
      if (target === null || target === undefined) {
        this._levelAudioStates.forEach(list => {
          for (let i = 0; i < list.length; i++) {
            const entry = list[i]?.entry;
            if (!entry) continue;
            entry._fadeToken = (entry._fadeToken || 0) + 1;
            try { entry.howl?.stop(); } catch (_) {}
            try { entry.howl?.unload(); } catch (_) {}
          }
        });
        this._levelAudioStates.clear();
      } else {
        this._levelAudioStates.forEach((list, lvlId) => {
          const kept = [];
          for (let i = 0; i < list.length; i++) {
            const saved = list[i];
            if (saved.id === target || saved.name === target) {
              if (saved.entry) {
                saved.entry._fadeToken = (saved.entry._fadeToken || 0) + 1;
                try { saved.entry.howl?.stop(); } catch (_) {}
                try { saved.entry.howl?.unload(); } catch (_) {}
              }
            } else {
              kept.push(saved);
            }
          }
          if (kept.length) this._levelAudioStates.set(lvlId, kept);
          else this._levelAudioStates.delete(lvlId);
        });
      }
    }
    if (target === null || target === undefined) {
      if (fadeSec > 0 && this._spatialEmitters) {
        for (const objId of Array.from(this._spatialEmitters.keys())) {
          this.stopSpatialAudioById(objId, true, fadeSec);
        }
        if (this._levelSpatialStates) {
          for (const map of this._levelSpatialStates.values()) {
            for (const rec of map.values()) this._unloadSpatialEntry(rec?.entry);
          }
          this._levelSpatialStates.clear();
        }
      } else {
        this.stopSpatialAudio(true);
      }
    }
  },

  stopPlayerLocalSounds(playerId, levelId = null, fadeSec = 0.25) {
    if (!playerId) return;
    const dur = Math.max(0, Number(fadeSec) || 0);
    if (this._activeScriptSounds) {
      for (const entry of Array.from(this._activeScriptSounds)) {
        if (entry.scope === 'local' && entry.playerId === playerId && (!levelId || entry.levelId === levelId)) {
          this._stopAudioEntry(entry, dur);
        }
      }
    }
    if (this._levelAudioStates) {
      this._levelAudioStates.forEach((list, lvlKey) => {
        if (levelId && lvlKey !== levelId) return;
        const kept = [];
        for (let i = 0; i < list.length; i++) {
          const saved = list[i];
          const entry = saved?.entry;
          if (entry && entry.scope === 'local' && entry.playerId === playerId) {
            this._stopAudioEntry(entry, dur);
          } else {
            kept.push(saved);
          }
        }
        if (kept.length) this._levelAudioStates.set(lvlKey, kept);
        else this._levelAudioStates.delete(lvlKey);
      });
    }
  },

  _resolveAudioAsset(ref) {
    if (!ref || typeof Level === 'undefined' || !Level.data?.audio) return null;
    const dict = Level.data.audio;
    if (dict[ref]) return dict[ref];
    const list = Object.values(dict);
    const exact = list.find(a => a && (a.id === ref || a.name === ref));
    if (exact) return exact;
    const lower = String(ref).toLowerCase();
    return list.find(a => a && a.name && a.name.toLowerCase() === lower) || null;
  },

  computeSpatialAudioParams(obj, listenerX, listenerY, assetVol = 1) {
    const sa = obj?.spatialAudio || {};
    const R = Math.max(20, Number(sa.radius) || 260);
    const innerR = Math.max(0, Math.min(R, Number(sa.innerRadius) || 0));
    const dx = (Number(obj?.x) || 0) - (Number(listenerX) || 0);
    const dy = (Number(obj?.y) || 0) - (Number(listenerY) || 0);
    const dist = Math.hypot(dx, dy);
    let gainFactor = 0;
    if (dist <= innerR) {
      gainFactor = 1;
    } else if (dist < R) {
      const t = (dist - innerR) / Math.max(1e-5, R - innerR);
      gainFactor = sa.rolloff === 'linear' ? (1 - t) : Math.pow(1 - t, 1.85);
    }
    const baseVol = sa.volume !== undefined ? Math.max(0, Math.min(1, Number(sa.volume))) : 1;
    const aVol = Math.max(0, Math.min(1, Number(assetVol) || 1));
    const volume = Math.max(0, Math.min(1, aVol * baseVol * gainFactor));
    const pan = sa.panning === false ? 0 : Math.max(-0.88, Math.min(0.88, dx / R));
    return { dist, radius: R, innerRadius: innerR, gainFactor, volume, pan };
  },

  _applyHowlStereo(howl, pan) {
    if (!howl) return;
    const clamped = Math.max(-0.95, Math.min(0.95, Number(pan) || 0));
    try {
      if (typeof howl.stereo === 'function') {
        howl.stereo(clamped);
        return;
      }
      const snd = howl._sounds?.[0];
      const node = snd?._node;
      const ctx = typeof Howler !== 'undefined' ? Howler.ctx : null;
      if (!node || !ctx || typeof ctx.createStereoPanner !== 'function') return;
      if (!snd._coalPanner) {
        const panner = ctx.createStereoPanner();
        try {
          node.disconnect();
          node.connect(panner);
          if (Howler.masterGain) panner.connect(Howler.masterGain);
          else panner.connect(ctx.destination);
          snd._coalPanner = panner;
        } catch (_) {
          try { node.connect(Howler.masterGain || ctx.destination); } catch (__) {}
        }
      }
      if (snd._coalPanner?.pan) {
        snd._coalPanner.pan.value = clamped;
      }
    } catch (_) {}
  },

  _createSpatialHowl(obj, asset, loop, rate) {
    if (typeof Howl !== 'function' || !asset?.dataUrl) return null;
    const entryRef = { howl: null };
    const howl = new Howl({
      src: [asset.dataUrl],
      loop: !!loop,
      rate: Math.max(0.25, Math.min(3, Number(rate) || 1)),
      volume: 0,
      onend: () => {
        if (!loop && entryRef.owner) {
          entryRef.owner.active = false;
        }
      }
    });
    entryRef.howl = howl;
    return entryRef;
  },

  _unloadSpatialEntry(entry) {
    if (!entry) return;
    entry._fadeToken = (entry._fadeToken || 0) + 1;
    try { entry.howl?.stop(); } catch (_) {}
    try { entry.howl?.unload(); } catch (_) {}
    entry.howl = null;
    entry.active = false;
  },

  initLevelSpatialAudio(levelId, fadeInSec = 0) {
    if (typeof Level === 'undefined' || !Array.isArray(Level.data?.objects)) return;
    const curLevelId = levelId || Level.data?.currentLevelId || '__default';
    // Clear any stale active emitters from a different level that weren't suspended
    for (const [id, existing] of Array.from(this._spatialEmitters.entries())) {
      if (existing.levelId !== curLevelId) {
        this._unloadSpatialEntry(existing);
        this._spatialEmitters.delete(id);
      }
    }

    const savedMap = this._levelSpatialStates.get(curLevelId) || null;
    if (savedMap) this._levelSpatialStates.delete(curLevelId);

    const lx = typeof Viewport !== 'undefined' && Viewport.player ? Viewport.player.x : 0;
    const ly = typeof Viewport !== 'undefined' && Viewport.player ? Viewport.player.y : 0;
    const safeFade = Math.max(0, Number(fadeInSec) || 0);

    const objs = Level.data.objects;
    for (let i = 0; i < objs.length; i++) {
      const obj = objs[i];
      if (!obj || obj.type !== 'spatialAudio') continue;
      const sa = obj.spatialAudio || {};
      const saved = savedMap ? savedMap.get(obj.id) : null;
      const targetSoundId = (saved && saved.soundId !== undefined) ? saved.soundId : sa.soundId;
      const asset = this._resolveAudioAsset(targetSoundId);
      const shouldPlay = saved ? !!saved.active : (sa.autoPlay !== false);
      const loop = sa.loop !== false;
      const rate = Math.max(0.25, Math.min(3, Number(sa.playbackRate) || 1));

      if (saved?.entry?.howl && asset && saved.entry.soundId === asset.id) {
        const entry = saved.entry;
        entry._fadeToken = (entry._fadeToken || 0) + 1;
        entry.obj = obj;
        entry.levelId = curLevelId;
        entry.assetVol = asset.volume !== undefined ? asset.volume : 1;
        entry.active = shouldPlay;
        entry.fadeInDur = safeFade;
        entry.fadeInTimer = 0;
        entry.fadeInFactor = safeFade > 0 ? 0 : 1;
        this._spatialEmitters.set(obj.id, entry);
        if (shouldPlay) {
          try {
            const p = this.computeSpatialAudioParams(obj, lx, ly, entry.assetVol);
            if (!entry.howl.playing()) {
              entry.howl.volume(p.volume * entry.fadeInFactor);
              entry.howl.play();
              if (saved.seek > 0) entry.howl.seek(saved.seek);
            } else {
              entry.howl.volume(p.volume * entry.fadeInFactor);
            }
            this._applyHowlStereo(entry.howl, p.pan);
          } catch (_) {}
        }
        continue;
      }

      if (!asset?.dataUrl) {
        if (saved?.entry) this._unloadSpatialEntry(saved.entry);
        continue;
      }

      const ref = this._createSpatialHowl(obj, asset, loop, rate);
      if (!ref?.howl) continue;
      const entry = {
        objId: obj.id,
        levelId: curLevelId,
        obj,
        soundId: asset.id,
        assetVol: asset.volume !== undefined ? asset.volume : 1,
        howl: ref.howl,
        active: shouldPlay,
        fadeInDur: safeFade,
        fadeInTimer: 0,
        fadeInFactor: safeFade > 0 ? 0 : 1,
        _fadeToken: 0
      };
      ref.owner = entry;
      this._spatialEmitters.set(obj.id, entry);

      if (shouldPlay) {
        try {
          const p = this.computeSpatialAudioParams(obj, lx, ly, entry.assetVol);
          entry.howl.volume(p.volume * entry.fadeInFactor);
          entry.howl.play();
          this._applyHowlStereo(entry.howl, p.pan);
        } catch (_) {}
      }
    }
  },

  updateSpatialAudio(dt, listenerX, listenerY, muted = false) {
    if (!this.running || !this._spatialEmitters || this._spatialEmitters.size === 0) return;
    const stepDt = Math.max(0, Math.min(0.1, Number(dt) || 0.016));
    for (const [objId, entry] of Array.from(this._spatialEmitters.entries())) {
      const obj = entry.obj;
      if (!obj || !entry.howl) continue;
      if (!entry.active) {
        try {
          if (entry.howl.playing()) entry.howl.pause();
        } catch (_) {}
        continue;
      }

      let fadeMul = 1;
      if (entry.fadingOut) {
        if (entry.fadeOutDur > 0) {
          entry.fadeOutTimer += stepDt;
          const t = Math.min(1, entry.fadeOutTimer / entry.fadeOutDur);
          fadeMul = Math.max(0, (entry.fadeOutStart ?? 1) * (1 - t));
          entry.fadeInFactor = fadeMul;
          if (t >= 1) {
            entry.fadingOut = false;
            entry.active = false;
            if (entry.fadeOutUnload) {
              this._unloadSpatialEntry(entry);
              this._spatialEmitters.delete(objId);
            } else {
              try { entry.howl?.stop(); } catch (_) {}
            }
            continue;
          }
        } else {
          entry.fadingOut = false;
          entry.active = false;
          if (entry.fadeOutUnload) {
            this._unloadSpatialEntry(entry);
            this._spatialEmitters.delete(objId);
          } else {
            try { entry.howl?.stop(); } catch (_) {}
          }
          continue;
        }
      } else if (entry.fadeInFactor < 1 && entry.fadeInDur > 0) {
        entry.fadeInTimer += stepDt;
        entry.fadeInFactor = Math.min(1, entry.fadeInTimer / entry.fadeInDur);
        fadeMul = entry.fadeInFactor;
      } else {
        entry.fadeInFactor = 1;
        fadeMul = 1;
      }

      const sa = obj.spatialAudio || {};
      const desiredLoop = sa.loop !== false;
      const desiredRate = Math.max(0.25, Math.min(3, Number(sa.playbackRate) || 1));
      try {
        if (entry.howl.loop?.() !== desiredLoop) entry.howl.loop(desiredLoop);
        if (Math.abs((entry.howl.rate?.() || 1) - desiredRate) > 0.01) entry.howl.rate(desiredRate);
      } catch (_) {}

      const p = this.computeSpatialAudioParams(obj, listenerX, listenerY, entry.assetVol);
      const saSoundId = obj.spatialAudio?.soundId || entry.soundId || null;
      const catMul = (typeof GameMenu !== 'undefined' && GameMenu.getAudioVolumeMultiplier)
        ? GameMenu.getAudioVolumeMultiplier(saSoundId) : 1;
      const targetVol = muted ? 0 : (p.volume * fadeMul * catMul);
      try {
        entry.howl.volume(targetVol);
        this._applyHowlStereo(entry.howl, p.pan);
      } catch (_) {}
    }
  },

  playSpatialAudio(obj, fadeOrOpts = 0) {
    if (!obj || obj.type !== 'spatialAudio') return false;
    const sa = obj.spatialAudio || {};
    const parsed = this._parseAudioFadeOpts(fadeOrOpts);
    const fadeSec = parsed.fadeIn;
    const curLevelId = (typeof Level !== 'undefined' ? Level.data?.currentLevelId : null) || '__default';
    let entry = this._spatialEmitters.get(obj.id);
    const asset = this._resolveAudioAsset(sa.soundId);

    if (entry && asset && entry.soundId !== asset.id) {
      this._unloadSpatialEntry(entry);
      this._spatialEmitters.delete(obj.id);
      entry = null;
    }
    if (!entry) {
      if (!asset?.dataUrl) return false;
      const ref = this._createSpatialHowl(obj, asset, sa.loop !== false, sa.playbackRate || 1);
      if (!ref?.howl) return false;
      entry = {
        objId: obj.id,
        levelId: curLevelId,
        obj,
        soundId: asset.id,
        assetVol: asset.volume !== undefined ? asset.volume : 1,
        howl: ref.howl,
        active: true,
        fadeInDur: 0,
        fadeInTimer: 0,
        fadeInFactor: 1,
        fadingOut: false,
        fadeOutDur: 0,
        fadeOutTimer: 0,
        fadeOutStart: 1,
        fadeOutUnload: false,
        _fadeToken: 0
      };
      ref.owner = entry;
      this._spatialEmitters.set(obj.id, entry);
    }

    const wasPlaying = (() => { try { return !!entry.howl.playing(); } catch (_) { return false; } })();
    const startFactor = (fadeSec > 0) ? (wasPlaying ? Math.max(0, Math.min(1, entry.fadeInFactor ?? 0)) : 0) : 1;
    entry.active = true;
    entry.fadingOut = false;
    entry.fadeInFactor = startFactor;
    entry.fadeInDur = fadeSec;
    entry.fadeInTimer = fadeSec > 0 ? startFactor * fadeSec : 0;
    entry._fadeToken = (entry._fadeToken || 0) + 1;

    const lx = typeof Viewport !== 'undefined' && Viewport.player ? Viewport.player.x : obj.x;
    const ly = typeof Viewport !== 'undefined' && Viewport.player ? Viewport.player.y : obj.y;
    const p = this.computeSpatialAudioParams(obj, lx, ly, entry.assetVol);
    try {
      entry.howl.loop(sa.loop !== false);
      entry.howl.rate(Math.max(0.25, Math.min(3, Number(sa.playbackRate) || 1)));
      entry.howl.volume(p.volume * startFactor);
      if (!wasPlaying) entry.howl.play();
      this._applyHowlStereo(entry.howl, p.pan);
    } catch (_) {}
    return true;
  },

  stopSpatialAudioById(objId, unload = false, fadeOrOpts = 0) {
    const entry = this._spatialEmitters.get(objId);
    if (!entry) return false;
    const fadeSec = this._parseAudioFadeOpts(fadeOrOpts).fadeOut;
    entry._fadeToken = (entry._fadeToken || 0) + 1;
    const isCurrentlyPlaying = (() => { try { return !!entry.howl?.playing(); } catch (_) { return false; } })();
    if (fadeSec > 0 && entry.active && isCurrentlyPlaying) {
      entry.fadingOut = true;
      entry.fadeOutDur = fadeSec;
      entry.fadeOutTimer = 0;
      entry.fadeOutStart = Math.max(0, Math.min(1, entry.fadeInFactor ?? 1));
      entry.fadeOutUnload = !!unload;
      return true;
    }
    entry.fadingOut = false;
    entry.active = false;
    if (unload) {
      this._unloadSpatialEntry(entry);
      this._spatialEmitters.delete(objId);
    } else {
      try { entry.howl?.stop(); } catch (_) {}
    }
    return true;
  },

  setSpatialAudioEnabled(obj, enabled, fadeOrOpts = 0) {
    if (!obj || obj.type !== 'spatialAudio') return false;
    const nv = !!enabled;
    if (nv) return this.playSpatialAudio(obj, fadeOrOpts);
    this.stopSpatialAudioById(obj.id, false, fadeOrOpts);
    return false;
  },

  isSpatialAudioEnabled(obj) {
    if (!obj || obj.type !== 'spatialAudio') return false;
    const entry = this._spatialEmitters.get(obj.id);
    if (entry) return !!entry.active;
    return obj.spatialAudio?.autoPlay !== false && !!obj.spatialAudio?.soundId;
  },

  isSpatialAudioPlaying(objId) {
    const entry = this._spatialEmitters.get(objId);
    if (!entry || !entry.active || !entry.howl) return false;
    try { return !!entry.howl.playing(); } catch (_) { return !!entry.active; }
  },

  setSpatialAudioAsset(obj, assetOrRef) {
    if (!obj || obj.type !== 'spatialAudio') return false;
    obj.spatialAudio ||= { ...(typeof Level !== 'undefined' && Level.SPATIAL_AUDIO_DEFAULTS ? Level.SPATIAL_AUDIO_DEFAULTS : {}) };
    const asset = typeof assetOrRef === 'object' && assetOrRef?.id ? assetOrRef : this._resolveAudioAsset(assetOrRef);
    const wasActive = this.isSpatialAudioPlaying(obj.id);
    this.stopSpatialAudioById(obj.id, true);
    obj.spatialAudio.soundId = asset ? asset.id : '';
    if (wasActive && asset) this.playSpatialAudio(obj);
    return !!asset;
  },

  suspendLevelSpatialAudio(levelId, fadeSec = 0) {
    if (!levelId || !this._spatialEmitters) return;
    let map = this._levelSpatialStates.get(levelId);
    if (!map) {
      map = new Map();
    }
    const safeFade = Math.max(0, Number(fadeSec) || 0);
    for (const [objId, entry] of Array.from(this._spatialEmitters.entries())) {
      if (entry.levelId !== levelId) continue;
      this._spatialEmitters.delete(objId);
      entry._fadeToken = (entry._fadeToken || 0) + 1;
      const tok = entry._fadeToken;
      let curSeek = 0;
      try {
        const s = entry.howl?.seek?.();
        if (typeof s === 'number' && Number.isFinite(s)) curSeek = s;
      } catch (_) {}
      const stateRec = {
        objId,
        soundId: entry.soundId,
        active: !!entry.active,
        seek: curSeek,
        entry
      };
      map.set(objId, stateRec);

      if (entry.howl && entry.active) {
        if (safeFade > 0) {
          try {
            const curVol = Number(entry.howl.volume?.() ?? 0);
            entry.howl.fade(curVol, 0, Math.round(safeFade * 1000));
          } catch (_) {}
          setTimeout(() => {
            if (entry._fadeToken !== tok) return;
            try {
              const s = entry.howl?.seek?.();
              if (typeof s === 'number' && Number.isFinite(s)) stateRec.seek = s;
            } catch (_) {}
            try { entry.howl?.pause(); } catch (_) {}
          }, Math.round(safeFade * 1000) + 25);
        } else {
          try { entry.howl.pause(); } catch (_) {}
        }
      }
    }
    if (map.size > 0) this._levelSpatialStates.set(levelId, map);
  },

  stopSpatialAudio(clearSaved = true) {
    if (this._spatialEmitters) {
      for (const entry of this._spatialEmitters.values()) {
        this._unloadSpatialEntry(entry);
      }
      this._spatialEmitters.clear();
    }
    if (clearSaved && this._levelSpatialStates) {
      for (const map of this._levelSpatialStates.values()) {
        for (const rec of map.values()) {
          this._unloadSpatialEntry(rec?.entry);
        }
      }
      this._levelSpatialStates.clear();
    }
  },

  resolveSprite(ref) {
    if (!ref || typeof Level === 'undefined' || !Level.data?.sprites) return null;
    if (Level.data.sprites[ref]) return Level.data.sprites[ref];
    return Object.values(Level.data.sprites).find(s => s.id === ref || s.name === ref) || null;
  },

  createNullProxy(name = 'Unknown') {
    const noopEv = {
      connect: () => ScriptEngine.log(`getPrompt: target '${name}' not found`, 'warn', 'ScriptEngine'),
      Connect: () => ScriptEngine.log(`getPrompt: target '${name}' not found`, 'warn', 'ScriptEngine')
    };
    const stubPrompt = {
      enabled: false,
      allowSofas: false,
      setActionText: () => {},
      setObjectText: () => {},
      setHoldDuration: () => {},
      setEnabled: () => {},
      enable: () => {},
      disable: () => {},
      isEnabled: () => false,
      setAllowSofas: () => {},
      onTriggered: noopEv,
      triggered: noopEv,
      Triggered: noopEv
    };
    const handler = {
      get: (target, prop) => {
        if (prop === 'id') return null;
        if (prop === 'name') return name;
        if (prop === 'getPrompt' || prop === 'GetPrompt') return () => stubPrompt;
        if (prop === 'getChildren' || prop === 'GetChildren' || prop === 'getObjects') return () => ScriptEngine.createLuaTable([]);
        if (prop === 'onTouched' || prop === 'onTouchBegin' || prop === 'onTouchEnd' || prop === 'onLanded') return noopEv;
        if (['moveTo', 'rotateTo', 'rotate', 'rotateBy', 'slide', 'fadeTo', 'fadeIn', 'fadeOut'].includes(prop)) return () => Promise.resolve(false);
        if (['stopMove', 'setSprite', 'SetSprite', 'turnOn', 'turnOff', 'toggle', 'setEnabled', 'setIntensity', 'setBrightness', 'setRadius', 'setColor', 'setState', 'getState', 'setCollision', 'setCollisionMode'].includes(prop)) {
          return () => false;
        }
        return (...args) => ScriptEngine.log(`Referenced object '${name}' does not exist`, 'warn', 'ScriptEngine');
      }
    };
    return new Proxy({}, handler);
  },

  createFolderProxy(folder, levelIdOverride = null) {
    if (!folder) return this.createNullProxy('Folder');
    const self = this;
    const lvlId = levelIdOverride || (typeof Level !== 'undefined' ? Level.data?.currentLevelId : null);
    const collectObjects = (recursive = true, filterType = null) => {
      const lvlData = (lvlId && typeof Level !== 'undefined') ? Level.data?.levels?.[lvlId] : null;
      const objs = lvlData ? (lvlData.objects || []) : (typeof Level !== 'undefined' ? (Level.data?.objects || []) : []);
      const folders = lvlData ? (lvlData.folders || []) : (typeof Level !== 'undefined' ? (Level.data?.folders || []) : []);
      const folderIds = new Set([folder.id]);
      if (recursive) {
        let added = true;
        while (added) {
          added = false;
          for (let i = 0; i < folders.length; i++) {
            const fl = folders[i];
            if (!folderIds.has(fl.id) && fl.parent && folderIds.has(fl.parent)) {
              folderIds.add(fl.id);
              added = true;
            }
          }
        }
      }
      const fType = typeof filterType === 'string' ? filterType.trim().toLowerCase() : '';
      const out = [];
      for (let i = 0; i < objs.length; i++) {
        const o = objs[i];
        if (!o || o.type === 'script' || !folderIds.has(o.parent)) continue;
        if (fType && String(o.type || '').toLowerCase() !== fType) continue;
        out.push(self.createObjectProxy(o, lvlId));
      }
      return out;
    };
    const api = {
      get id() { return folder.id; },
      get name() { return folder.name; },
      get type() { return 'folder'; },
      getChildren: (recursive = false) => self.createLuaTable(collectObjects(!!recursive).map(p => [null, p])),
      GetChildren: (recursive = false) => api.getChildren(recursive),
      getObjects: (filterOrRec = true) => {
        const rec = typeof filterOrRec === 'boolean' ? filterOrRec : true;
        const fType = typeof filterOrRec === 'string' ? filterOrRec : null;
        return self.createLuaTable(collectObjects(rec, fType).map(p => [null, p]));
      },
      setCollision: (mode, recursive = true) => {
        const list = collectObjects(recursive);
        for (let i = 0; i < list.length; i++) list[i].setCollision(mode);
      },
      setCollisionMode: (mode, recursive = true) => api.setCollision(mode, recursive),
      setVisible: (v, recursive = true) => {
        const list = collectObjects(recursive);
        for (let i = 0; i < list.length; i++) list[i].visible = !!v;
      },
      show: (recursive = true) => api.setVisible(true, recursive),
      hide: (recursive = true) => api.setVisible(false, recursive),
      find: name => {
        const list = collectObjects(true);
        return list.find(p => p.name === name) || self.createNullProxy(String(name));
      },
      Find(name) { return this.find(name); },
      FindFirstChild(name) { return this.find(name); }
    };
    return new Proxy(api, {
      get(target, prop, receiver) {
        if (typeof prop === 'symbol' || prop === 'then') return Reflect.get(target, prop, receiver);
        if (prop in target) return Reflect.get(target, prop, receiver);
        return api.find(String(prop));
      }
    });
  },

  createObjectProxy(obj, levelIdOverride = null) {
    if (!obj) return this.createNullProxy();
    const self = this;
    const sess = self.session, live = () => self.running && self.session === sess;
    const lvlId = levelIdOverride || (typeof Level !== 'undefined' ? Level.data?.currentLevelId : null);
    const getLevelData = () => (lvlId && typeof Level !== 'undefined' && Level.data?.levels?.[lvlId]) ? Level.data.levels[lvlId] : null;
    const getLevelObjs = () => {
      const ld = getLevelData();
      return ld ? (ld.objects || []) : (typeof Level !== 'undefined' ? (Level.data?.objects || []) : []);
    };
    const findObjById = (id) => {
      if (!id) return null;
      const list = getLevelObjs();
      return list.find(o => o && o.id === id) || (typeof Level !== 'undefined' ? Level.getObject?.(id) : null) || null;
    };
    const isCurLvl = () => !lvlId || (typeof Level !== 'undefined' && Level.data?.currentLevelId === lvlId);
    const markDyn = () => {
      if (typeof Viewport === 'undefined') return;
      if (isCurLvl()) Viewport.markDynamic?.(obj.id);
      else Viewport.invalidateLevelScene?.(lvlId);
    };
    const invalidateLvl = () => {
      if (typeof Viewport === 'undefined') return;
      if (isCurLvl()) Viewport.invalidateScene?.();
      else Viewport.invalidateLevelScene?.(lvlId);
    };
    const notifyGeo = (oldX, oldY, immediate = true) => {
      if (typeof FX !== 'undefined' && FX.onObjectGeometryChanged) {
        if (!isCurLvl() && typeof FX.withLevelContext === 'function') {
          FX.withLevelContext(lvlId, () => FX.onObjectGeometryChanged(obj, oldX, oldY, immediate));
        } else {
          FX.onObjectGeometryChanged(obj, oldX, oldY, immediate);
        }
      }
    };
    const resolveLightObj = () => {
      if (obj.type === 'pointLight' && obj.light) return obj;
      const objs = getLevelObjs();
      return objs.find(c => c.parent === obj.id && c.type === 'pointLight' && c.light) || null;
    };
    const findChildObj = (name) => {
      const objs = getLevelObjs();
      let match = objs.find(c => c.parent === obj.id && c.name === name && c.type !== 'script')
        || objs.find(c => c.parent === obj.id && c.name === name);
      if (match) return match;
      const queue = [obj.id];
      const seen = new Set(queue);
      while (queue.length > 0) {
        const pid = queue.shift();
        for (let i = 0; i < objs.length; i++) {
          const c = objs[i];
          if (c.parent !== pid || seen.has(c.id)) continue;
          if (c.name === name && c.type !== 'script') return c;
          seen.add(c.id);
          queue.push(c.id);
        }
      }
      return null;
    };
    const api = {
      get _rawObj() { return obj; },
      get id() { return obj.id; },
      get name() { return obj.name; },
      get type() { return obj.type; },
      get x() { return obj.x; },
      set x(v) {
        const ox = obj.x;
        obj.x = v;
        markDyn();
        notifyGeo(ox, obj.y);
      },
      get y() { return obj.y; },
      set y(v) {
        const oy = obj.y;
        obj.y = v;
        markDyn();
        notifyGeo(obj.x, oy);
      },
      get rotation() { return obj.rotation || 0; },
      set rotation(v) {
        obj._rotToken = (obj._rotToken || 0) + 1;
        obj.rotation = +v || 0;
        markDyn();
        notifyGeo(obj.x, obj.y);
      },
      get w() { return obj.w || 0; },
      set w(v) {
        const nw = Math.max(1, Number(v) || 1);
        if (nw === obj.w) return;
        obj.w = nw;
        markDyn();
        invalidateLvl();
        notifyGeo(obj.x, obj.y);
      },
      get width() { return this.w; },
      set width(v) { this.w = v; },
      get h() { return obj.h || 0; },
      set h(v) {
        const nh = Math.max(1, Number(v) || 1);
        if (nh === obj.h) return;
        obj.h = nh;
        markDyn();
        invalidateLvl();
        notifyGeo(obj.x, obj.y);
      },
      get height() { return this.h; },
      set height(v) { this.h = v; },
      get flipX() { return !!obj.flipX; },
      set flipX(v) { obj.flipX = !!v; },
      get flipY() { return !!obj.flipY; },
      set flipY(v) { obj.flipY = !!v; },
      get layer() { return obj.layer || 0; },
      set layer(v) {
        obj.layer = Math.round(Number(v) || 0);
        invalidateLvl();
      },
      get spriteId() { return obj.spriteId || null; },
      get parent() { return obj.parent ? self.createObjectProxy(findObjById(obj.parent), lvlId) : null; },
      get Parent() { return this.parent; },

      // Смена спрайта у объекта: obj:SetSprite("SprName") / obj:setSprite("SprName")
      setSprite(ref) {
        const sp = self.resolveSprite(ref);
        if (!sp) {
          self.log(`SetSprite: sprite '${ref}' not found`, 'warn', obj.name);
          return false;
        }
        obj.spriteId = sp.id;
        if (typeof FX !== 'undefined' && FX._spriteShadowCache) FX._spriteShadowCache.delete(obj);
        markDyn();
        invalidateLvl();
        return true;
      },
      SetSprite(ref) { return this.setSprite(ref); },

      // Коллизия (кэш твёрдых спрайтов сбрасываем сразу)
      get solid() { const m = Level.getCollisionMode(obj); return m === 'simple' || m === 'complex'; },
      set solid(v) { Level.setCollisionMode(obj, typeof v === 'string' ? v : (v ? (obj.collisionMode === 'complex' ? 'complex' : 'simple') : 'none')); invalidateLvl(); },
      setSolid(b) { Level.setCollisionMode(obj, typeof b === 'string' ? b : (b ? (obj.collisionMode === 'complex' ? 'complex' : 'simple') : 'none')); invalidateLvl(); },
      get collision() { return Level.getCollisionMode(obj) !== 'none'; },
      set collision(v) { Level.setCollisionMode(obj, typeof v === 'string' ? v : (v ? (obj.collisionMode === 'complex' ? 'complex' : 'simple') : 'none')); invalidateLvl(); },
      setCollision(v) { Level.setCollisionMode(obj, typeof v === 'string' ? v : (v ? (obj.collisionMode === 'complex' ? 'complex' : 'simple') : 'none')); invalidateLvl(); },
      getCollision() { return Level.getCollisionMode(obj); },
      get collisionMode() { return Level.getCollisionMode(obj); },
      set collisionMode(m) { Level.setCollisionMode(obj, m); invalidateLvl(); },
      setCollisionMode(m) { Level.setCollisionMode(obj, m); invalidateLvl(); },
      getCollisionMode() { return Level.getCollisionMode(obj); },

      // Физика спрайта (Side-View гравитация) и параметры хрупкой дощечки
      get physics() { return !!obj.physics; },
      set physics(v) {
        obj.physics = !!v;
        if (!obj.physics) {
          obj._physVx = 0; obj._physVy = 0; obj._physAngVel = 0;
          obj._physGrounded = false; obj._physSupportId = null; obj._physOnPlank = false;
        }
        if (obj.physics) markDyn();
        invalidateLvl();
      },
      setPhysics(v) { this.physics = v; },
      get breakDelay() { return obj.breakDelay !== undefined ? Number(obj.breakDelay) : 1.0; },
      set breakDelay(v) { obj.breakDelay = Math.max(0, Number(v) || 0); },
      get broken() { return !!obj._broken; },
      set broken(v) {
        if (obj.type !== 'fragilePlank') return;
        if (v) Viewport.breakFragilePlank?.(obj);
        else Viewport.resetFragilePlank?.(obj);
      },
      isBroken() { return !!obj._broken; },
      break() {
        if (obj.type === 'fragilePlank') return !!Viewport.breakFragilePlank?.(obj);
        return false;
      },

      // Видимость объекта в сцене (полезно для Workspace Image/Sprite/PointLight)
      get visible() { return obj.visible !== false; },
      set visible(v) {
        const nv = !!v;
        if ((obj.visible !== false) === nv) return;
        obj.visible = nv;
        if (obj.type === 'pointLight') {
          if (nv && obj.light && obj.light.enabled === false) obj.light.enabled = true;
          if (nv && typeof FX !== 'undefined' && !FX.bakedLights.has(obj.id)) {
            if (!isCurLvl() && typeof FX.withLevelContext === 'function') FX.withLevelContext(lvlId, () => FX.invalidateLight(obj.id, true));
            else FX.invalidateLight(obj.id, true);
          }
          invalidateLvl();
          return;
        }
        invalidateLvl();
        if (obj.type === 'build' || obj.blockLight || obj.blockLighting) {
          notifyGeo(obj.x, obj.y);
        }
      },
      setVisible(b) { this.visible = b; },
      show() { this.visible = true; },
      hide() { this.visible = false; },

      // Управление светом PointLight (и дочерним PointLight у спрайта-лампы), TweakGroup, Fire (VFX) или SpatialAudio
      get enabled() {
        if (obj.type === 'tweakGroup') return !!obj.tweakState;
        if (obj.type === 'spatialAudio') return self.isSpatialAudioEnabled(obj);
        if (obj.type === 'fire') {
          obj.fx ||= { ...FIRE_DEFAULTS };
          return obj.visible !== false && obj.fx.enabled !== false;
        }
        if (obj.type === 'notes') {
          obj.fx ||= { ...NOTES_DEFAULTS };
          return obj.visible !== false && obj.fx.enabled !== false;
        }
        const lo = resolveLightObj();
        if (lo) return lo.visible !== false && lo.light.enabled !== false;
        return obj.visible !== false;
      },
      set enabled(v) {
        if (obj.type === 'tweakGroup') {
          self.setTweakGroupState(obj.id, v);
          return;
        }
        const nv = !!v;
        if (obj.type === 'spatialAudio') {
          self.setSpatialAudioEnabled(obj, nv);
          return;
        }
        if (obj.type === 'fire') {
          obj.fx ||= { ...FIRE_DEFAULTS };
          obj.fx.enabled = nv;
          obj.visible = nv;
          if (!nv) VFX.stop(obj);
          else VFX.play(obj);
          return;
        }
        if (obj.type === 'notes') {
          obj.fx ||= { ...NOTES_DEFAULTS };
          obj.fx.enabled = nv;
          obj.visible = nv;
          if (!nv) VFX.stop(obj);
          else VFX.play(obj);
          return;
        }
        const lo = resolveLightObj();
        if (lo) {
          lo.light.enabled = nv;
          lo.visible = nv;
          if (nv && typeof FX !== 'undefined' && !FX.bakedLights.has(lo.id)) FX.invalidateLight(lo.id, true);
          Viewport.invalidateScene?.();
          return;
        }
        this.visible = nv;
      },
      setEnabled(b) { this.enabled = b; },
      turnOn() { this.enabled = true; },
      turnOff() { this.enabled = false; },
      toggle() {
        if (obj.type === 'tweakGroup') return self.toggleTweakGroupState(obj.id);
        this.enabled = !this.enabled;
      },
      get state() { return obj.type === 'tweakGroup' ? !!obj.tweakState : this.enabled; },
      set state(v) {
        if (obj.type === 'tweakGroup') self.setTweakGroupState(obj.id, v);
        else this.enabled = v;
      },
      getState() { return obj.type === 'tweakGroup' ? !!obj.tweakState : this.enabled; },
      setState(v) {
        if (obj.type === 'tweakGroup') return self.setTweakGroupState(obj.id, v);
        this.enabled = v;
        return this.enabled;
      },

      get playing() {
        if (obj.type === 'spatialAudio') return self.isSpatialAudioPlaying(obj.id);
        return false;
      },
      get soundId() {
        return obj.type === 'spatialAudio' ? (obj.spatialAudio?.soundId || '') : '';
      },
      set soundId(v) {
        if (obj.type === 'spatialAudio') self.setSpatialAudioAsset(obj, v);
      },
      setSound(ref) {
        if (obj.type === 'spatialAudio') return self.setSpatialAudioAsset(obj, ref);
        return false;
      },
      get volume() {
        if (obj.type === 'spatialAudio') return obj.spatialAudio?.volume ?? 1;
        return 1;
      },
      set volume(v) {
        if (obj.type === 'spatialAudio') {
          obj.spatialAudio ||= { radius: 260, innerRadius: 28, volume: 1 };
          obj.spatialAudio.volume = Math.max(0, Math.min(1, Number(v) || 0));
        }
      },
      setVolume(v) { this.volume = v; },

      get intensity() {
        const lo = resolveLightObj();
        return lo ? (lo.light.intensity ?? 1) : (obj.opacity ?? 1);
      },
      set intensity(v) {
        const lo = resolveLightObj();
        if (lo) lo.light.intensity = Math.max(0, Math.min(2, Number(v) || 0));
        else this.opacity = v;
      },
      setIntensity(v) { this.intensity = v; },
      get brightness() { return this.intensity; },
      set brightness(v) { this.intensity = v; },
      setBrightness(v) { this.intensity = v; },

      get radius() {
        if (obj.type === 'spatialAudio') return obj.spatialAudio?.radius || 260;
        const lo = resolveLightObj();
        return lo ? (lo.light.radius || 0) : 0;
      },
      set radius(v) {
        if (obj.type === 'spatialAudio') {
          obj.spatialAudio ||= { radius: 260, innerRadius: 28 };
          const nr = Math.max(20, Number(v) || 20);
          obj.spatialAudio.radius = nr;
          obj.spatialAudio.innerRadius = Math.max(0, Math.min(nr, Number(obj.spatialAudio.innerRadius) || 0));
          Viewport.invalidateScene?.();
          return;
        }
        const lo = resolveLightObj();
        if (lo) {
          lo.light.radius = Math.max(0, Number(v) || 0);
          if (typeof FX !== 'undefined') FX.invalidateLight(lo.id, true);
        }
      },
      setRadius(v) { this.radius = v; },
      get innerRadius() {
        return obj.type === 'spatialAudio' ? (obj.spatialAudio?.innerRadius || 0) : 0;
      },
      set innerRadius(v) {
        if (obj.type === 'spatialAudio') {
          obj.spatialAudio ||= { radius: 260, innerRadius: 28 };
          const maxR = Math.max(20, Number(obj.spatialAudio.radius) || 260);
          obj.spatialAudio.innerRadius = Math.max(0, Math.min(maxR, Number(v) || 0));
          Viewport.invalidateScene?.();
        }
      },
      setInnerRadius(v) { this.innerRadius = v; },

      get color() {
        if (obj.type === 'sofa') return obj.color || '#2552e0';
        if (obj.type === 'fragilePlank') return obj.color || '#a16207';
        const lo = resolveLightObj();
        return lo ? (lo.light.color || '#ffffff') : '#ffffff';
      },
      set color(v) {
        if (obj.type === 'sofa' || obj.type === 'fragilePlank') {
          obj.color = String(v);
          return;
        }
        const lo = resolveLightObj();
        if (lo) {
          lo.light.color = String(v);
          if (typeof FX !== 'undefined') FX.invalidateLight(lo.id, true);
        }
      },
      setColor(v) { this.color = v; },

      // Прозрачность и плавное появление/исчезновение
      get opacity() { return obj.opacity ?? 1; },
      set opacity(v) { obj._fadeToken = (obj._fadeToken || 0) + 1; obj.opacity = Math.max(0, Math.min(1, +v || 0)); markDyn(); },
      setOpacity(v) { this.opacity = v; },
      fadeTo(target, d = 1) {
        markDyn();
        const token = obj._fadeToken = (obj._fadeToken || 0) + 1;
        const rawFrom = obj.opacity !== undefined ? Number(obj.opacity) : 1;
        const from = Number.isFinite(rawFrom) ? rawFrom : 1;
        const to = Math.max(0, Math.min(1, +target || 0));
        const sec = Number(d);
        if (Number.isFinite(sec) && sec <= 0) {
          obj.opacity = to;
          return Promise.resolve();
        }
        const dur = Number.isFinite(sec) ? sec : 1;
        return self.tween(dur, (ease, p) => {
          if (obj._fadeToken !== token) return; // запущено новое затухание — это отменяем
          obj.opacity = p < 1 ? from + (to - from) * ease : to;
        });
      },
      // disableCollision = true: убирает коллизию в начале исчезновения
      fadeOut(d = 1, disableCollision = false) {
        if (obj.type === 'spatialAudio') return self.stopSpatialAudioById(obj.id, false, d);
        if (disableCollision) { Level.setCollisionMode(obj, 'none'); invalidateLvl(); }
        return this.fadeTo(0, d);
      },
      fadeIn(d = 1) {
        if (obj.type === 'spatialAudio') return self.playSpatialAudio(obj, d);
        return this.fadeTo(1, d);
      },

      // Внутренние мысли спрайта
      get thought() { return !!obj.thought; }, set thought(v) { obj.thought = !!v; },
      get thoughtText() { return obj.thoughtText || ''; }, set thoughtText(v) { obj.thoughtText = String(v); },
      setThought(text) { obj.thoughtText = String(text); obj.thought = true; },
      showThought(text, sec = 3) { self.showThought(text, sec); },

      // Триггер касания игроком с защитой от спама
      onTouched: (() => {
        const bindTouch = fn => {
          if (typeof fn !== 'function') return;
          obj._onTouched = async (player) => {
            const isCoop = typeof Coop !== 'undefined' && Coop.active;
            const pid = isCoop ? Coop.getContextPlayerId() : 'local';
            if (isCoop && lvlId) {
              const pRec = Coop.players.get(pid);
              if (pRec && pRec.levelId && pRec.levelId !== lvlId) return;
            }
            const now = performance.now();
            if (!obj._touchDebounceByPlayer) obj._touchDebounceByPlayer = Object.create(null);
            const last = obj._touchDebounceByPlayer[pid] || 0;
            if (now < last) return;
            obj._touchDebounceByPlayer[pid] = now + 1200; // 1.2 сек задержка повтора на игрока
            try {
              await fn(player);
            } catch (e) {
              self.log(`onTouched [${obj.name}]: ${e.message}`, 'error', obj.name);
            }
          };
        };
        return { connect: bindTouch, Connect: bindTouch };
      })(),
      onTouchBegin: (() => {
        const bindBegin = fn => {
          if (typeof fn !== 'function') return;
          obj._onTouchBegin = async (player) => {
            if (typeof Coop !== 'undefined' && Coop.active && lvlId) {
              const pRec = Coop.getPlayer?.();
              if (pRec && pRec.levelId && pRec.levelId !== lvlId) return;
            }
            try {
              await fn(player);
            } catch (e) {
              self.log(`onTouchBegin [${obj.name}]: ${e.message}`, 'error', obj.name);
            }
          };
        };
        return { connect: bindBegin, Connect: bindBegin };
      })(),
      onTouchEnd: (() => {
        const bindEnd = fn => {
          if (typeof fn !== 'function') return;
          obj._onTouchEnd = async (player) => {
            if (typeof Coop !== 'undefined' && Coop.active && lvlId) {
              const pRec = Coop.getPlayer?.();
              if (pRec && pRec.levelId && pRec.levelId !== lvlId) return;
            }
            try {
              await fn(player);
            } catch (e) {
              self.log(`onTouchEnd [${obj.name}]: ${e.message}`, 'error', obj.name);
            }
          };
        };
        return { connect: bindEnd, Connect: bindEnd };
      })(),
      onLanded: (() => {
        const bindLand = fn => {
          if (typeof fn !== 'function') return;
          obj._onLanded = async (player, impactVy) => {
            if (typeof Coop !== 'undefined' && Coop.active && lvlId) {
              const pRec = Coop.getPlayer?.();
              if (pRec && pRec.levelId && pRec.levelId !== lvlId) return;
            }
            try {
              await fn(player, impactVy);
            } catch (e) {
              self.log(`onLanded [${obj.name}]: ${e.message}`, 'error', obj.name);
            }
          };
        };
        return { connect: bindLand, Connect: bindLand };
      })(),
      onBroken: (() => {
        const bindBrk = fn => {
          if (typeof fn !== 'function') return;
          obj._onBroken = async () => {
            try {
              await fn(self.createObjectProxy(obj, lvlId));
            } catch (e) {
              self.log(`onBroken [${obj.name}]: ${e.message}`, 'error', obj.name);
            }
          };
        };
        return { connect: bindBrk, Connect: bindBrk };
      })(),
      isTouchingPlayer() {
        if (typeof Viewport === 'undefined' || !Viewport.play) return false;
        if (typeof Coop !== 'undefined' && Coop.active && lvlId) {
          const pRec = Coop.getPlayer?.();
          if (pRec && pRec.levelId && pRec.levelId !== lvlId) return false;
        }
        const p = Viewport.play;
        const rot = obj.rotation || 0, dx = p.x - obj.x, dy = p.y - obj.y;
        let lx, ly;
        if (rot === 0) { lx = dx; ly = dy; }
        else {
          const a = -rot * (Math.PI / 180), cs = Math.cos(a), sn = Math.sin(a);
          lx = dx * cs - dy * sn; ly = dx * sn + dy * cs;
        }
        return Math.abs(lx) <= Math.abs(obj.w || 0) * 0.5 + (p.r || 9)
          && Math.abs(ly) <= Math.abs(obj.h || 0) * 0.5 + (p.r || 9);
      },
      overlapsPlayer() { return this.isTouchingPlayer(); },
      clone(nx, ny) {
        if (!live() || typeof Level === 'undefined') return self.createNullProxy();
        const targetObjs = getLevelObjs();
        const ld = getLevelData();
        const copy = JSON.parse(JSON.stringify(obj));
        copy.id = typeof uid === 'function' ? uid() : ('obj_' + Math.random().toString(36).slice(2, 10));
        delete copy._onTouched; delete copy._onTouchBegin; delete copy._onTouchEnd; delete copy._onLanded;
        delete copy._onTrigger; delete copy._onTriggers; delete copy._fadeToken; delete copy._rotToken;
        delete copy._onBroken; delete copy._broken; delete copy._breakTimer; delete copy._breakProgress;
        delete copy._physVx; delete copy._physVy; delete copy._physAngVel; delete copy._physGrounded; delete copy._physSupportId; delete copy._physOnPlank; delete copy._physImpactCooldown;
        if (nx !== undefined && nx !== null && Number.isFinite(Number(nx))) copy.x = Number(nx);
        if (ny !== undefined && ny !== null && Number.isFinite(Number(ny))) copy.y = Number(ny);
        if (copy.light && copy.light.id) copy.light.id = copy.id;
        if (ld && Array.isArray(ld.objects)) ld.objects.push(copy);
        else if (Array.isArray(targetObjs)) targetObjs.push(copy);
        if (typeof Viewport !== 'undefined') {
          if (isCurLvl()) {
            Viewport.markDynamic?.(copy.id);
            Viewport.invalidateScene?.();
          } else {
            Viewport.invalidateLevelScene?.(lvlId);
          }
        }
        return self.createObjectProxy(copy, lvlId);
      },
      Clone(nx, ny) { return this.clone(nx, ny); },

      showProgressBar(seg = 3, cur = 0, sec = 2) {
        Object.assign(self.progressBar, { visible: true, targetId: obj.id, segments: Math.max(1, parseInt(seg)), current: Math.max(0, parseInt(cur)) });
        clearTimeout(self.progressBarTimeout);
        self.progressBarTimeout = setTimeout(() => { self.progressBar.visible = false; }, Math.max(0.5, sec) * 1000);
      },
      hideProgressBar() { clearTimeout(self.progressBarTimeout); self.progressBar.visible = false; },

      getPrompt() {
        const isPromptType = o => o && (o.type === 'prompt' || o.type === 'teleportPoint' || o.type === 'sofa') && !!o.prompt;
        let pr = isPromptType(obj) ? obj : null;
        if (!pr) {
          const allObjs = getLevelObjs();
          pr = allObjs.find(c => c.parent === obj.id && isPromptType(c)) || null;
          if (!pr) {
            // Ищем вложенный ProximityPrompt (напр. через Folder внутри объекта)
            const queue = [obj.id];
            const seen = new Set(queue);
            while (queue.length > 0 && !pr) {
              const pid = queue.shift();
              for (let i = 0; i < allObjs.length; i++) {
                const c = allObjs[i];
                if (c.parent !== pid || seen.has(c.id)) continue;
                if (isPromptType(c)) { pr = c; break; }
                seen.add(c.id);
                queue.push(c.id);
              }
            }
          }
        }
        if (!pr?.prompt) {
          const missingEv = {
            connect: () => self.log(`getPrompt(): '${obj.name}' has no ProximityPrompt`, 'warn', obj.name),
            Connect: () => self.log(`getPrompt(): '${obj.name}' has no ProximityPrompt`, 'warn', obj.name)
          };
          return {
            enabled: false,
            allowSofas: false,
            setActionText: () => {},
            setObjectText: () => {},
            setHoldDuration: () => {},
            setEnabled: () => {},
            enable: () => {},
            disable: () => {},
            isEnabled: () => false,
            setAllowSofas: () => {},
            lockFor: () => {},
            unlockFor: () => {},
            isLocked: () => false,
            setPerPlayer: () => {},
            isPerPlayer: () => false,
            onTriggered: missingEv,
            triggered: missingEv,
            Triggered: missingEv
          };
        }
        const addTrigger = fn => {
          if (typeof fn !== 'function') return;
          if (!Array.isArray(pr._onTriggers)) pr._onTriggers = [];
          pr._onTriggers.push(fn);
          if (!pr._onTrigger) {
            pr._onTrigger = async (playerArg) => {
              const list = pr._onTriggers ? pr._onTriggers.slice() : [];
              for (let i = 0; i < list.length; i++) {
                try {
                  await list[i](playerArg);
                } catch (e) {
                  self.log(`Prompt [${obj.name}]: ${e.message}`, 'error', obj.name);
                }
              }
            };
          }
        };
        const trigSignal = { connect: addTrigger, Connect: addTrigger };
        const setPromptEnabled = (b, targetPlayer = null) => {
          const val = !!b;
          if (typeof Coop !== 'undefined' && Coop.active && (targetPlayer || Coop.isPromptPerPlayer(pr.id))) {
            Coop.setPromptDisabledForPlayer(pr.id, targetPlayer || Coop.getContextPlayerId(), !val);
            return;
          }
          pr.prompt.enabled = val;
        };
        const isPromptEnabled = (targetPlayer = null) => {
          if (pr.prompt.enabled === false) return false;
          if (typeof Coop !== 'undefined' && Coop.active && (targetPlayer || Coop.isPromptPerPlayer(pr.id))) {
            return !Coop.isPromptDisabledForPlayer(pr.id, targetPlayer || Coop.getContextPlayerId());
          }
          return true;
        };
        return {
          _rawObj: pr,
          id: pr.id,
          get enabled() { return isPromptEnabled(); }, set enabled(v) { setPromptEnabled(v); },
          get allowSofas() { return !!pr.prompt.allowSofas; }, set allowSofas(v) { pr.prompt.allowSofas = !!v; },
          get actionText() { return pr.prompt.actionText || ''; }, set actionText(v) { pr.prompt.actionText = v; },
          get objectText() { return pr.prompt.objectText || ''; }, set objectText(v) { pr.prompt.objectText = v; },
          setActionText(s) { pr.prompt.actionText = String(s); },
          setObjectText(s) { pr.prompt.objectText = String(s); },
          setHoldDuration(sec) { pr.prompt.holdDuration = Math.max(0, parseFloat(sec) || 0); },
          setEnabled(b, targetPlayer) { setPromptEnabled(b, targetPlayer); },
          enable(targetPlayer) { setPromptEnabled(true, targetPlayer); },
          disable(targetPlayer) { setPromptEnabled(false, targetPlayer); },
          isEnabled(targetPlayer) { return isPromptEnabled(targetPlayer); },
          setAllowSofas(b) { pr.prompt.allowSofas = !!b; },
          lockFor(player) { if (typeof Coop !== 'undefined') Coop.lockPrompt(pr.id, player); },
          unlockFor(player) { if (typeof Coop !== 'undefined') Coop.unlockPrompt(pr.id, player); },
          isLocked() { return typeof Coop !== 'undefined' && Coop.active && Coop.promptLocks.has(pr.id); },
          setPerPlayer(b = true) { if (typeof Coop !== 'undefined') Coop.setPromptPerPlayer(pr.id, !!b); },
          isPerPlayer() { return typeof Coop !== 'undefined' && Coop.isPromptPerPlayer(pr.id); },
          onTriggered: trigSignal,
          triggered: trigSignal,
          Triggered: trigSignal
        };
      },
      GetPrompt() { return this.getPrompt(); },

      // Для объектов Explosion/Fire/Notes/CameraTrigger/SpatialAudio: Workspace:find("Emitter"):play(fadeOrOpts)
      play(x, y) {
        if (!live()) return;
        if (obj.type === 'explosion' || obj.type === 'fire' || obj.type === 'notes') VFX.play(obj, x, y);
        else if (obj.type === 'cameraTrigger') Viewport.startCameraTrigger(obj, typeof x === 'object' ? x : undefined);
        else if (obj.type === 'spatialAudio') self.playSpatialAudio(obj, x);
        else self.log(`play(): '${obj.name}' is not an effect`, 'warn', obj.name);
      },

      // Для объектов CameraTrigger, Fire, Notes и SpatialAudio: :start() / :stop()
      start(opts) {
        if (!live()) return;
        if (obj.type === 'fire' || obj.type === 'notes') VFX.play(obj);
        else if (obj.type === 'cameraTrigger') Viewport.startCameraTrigger(obj, opts);
        else if (obj.type === 'spatialAudio') self.playSpatialAudio(obj, opts);
        else self.log(`start(): '${obj.name}' is not a CameraTrigger, Fire, Notes, or SpatialAudio`, 'warn', obj.name);
      },
      activate(opts) { return this.start(opts); },
      trigger(opts) { return this.start(opts); },
      stop(opts) {
        if (!live()) return;
        if (obj.type === 'fire' || obj.type === 'notes') VFX.stop(obj);
        else if (obj.type === 'cameraTrigger') Viewport.stopCameraTrigger(opts);
        else if (obj.type === 'spatialAudio') self.stopSpatialAudioById(obj.id, false, opts);
        else self.log(`stop(): '${obj.name}' is not a CameraTrigger, Fire, Notes, or SpatialAudio`, 'warn', obj.name);
      },
      deactivate(opts) { return this.stop(opts); },
      reset(opts) {
        if (!live()) return;
        if (obj.type === 'fragilePlank') return Viewport.resetFragilePlank?.(obj);
        return this.stop(opts);
      },

      destroy() {
        if (!live()) return;
        const oldX = obj.x, oldY = obj.y;
        const list = getLevelObjs();
        const ids = new Set([obj.id]);
        list.filter(c => c.parent === obj.id).forEach(c => ids.add(c.id));
        ids.forEach(id => self.stopSpatialAudioById(id, true));
        const ld = getLevelData();
        const filtered = list.filter(o => !ids.has(o.id));
        if (ld && Array.isArray(ld.objects)) {
          ld.objects = filtered;
          if (isCurLvl()) Level.data.objects = filtered;
        } else {
          Level.data.objects = filtered;
        }
        ids.forEach(id => Viewport.selectedIds.delete(id));
        invalidateLvl();
        notifyGeo(oldX, oldY);
      },

      shake(intensity = 6, duration = 0.3) {
        self.shakingObjects.set(obj.id, { intensity: +intensity || 6, until: performance.now() + (+duration || 0.3) * 1000 });
      },

      setPosition(nx, ny) {
        const ox = obj.x, oy = obj.y;
        obj.x = nx; obj.y = ny;
        Viewport.syncChildPromptPositions?.(obj.id, null, lvlId);
        markDyn();
        notifyGeo(ox, oy);
      },
      moveTo(tx, ty, d = 0.4, easing = 'cubic') {
        markDyn();
        const token = obj._moveToken = (obj._moveToken || 0) + 1;
        const sx = obj.x, sy = obj.y;
        const sec = Number(d);
        if (Number.isFinite(sec) && sec <= 0) {
          obj.x = tx; obj.y = ty;
          Viewport.syncChildPromptPositions?.(obj.id, null, lvlId);
          markDyn();
          notifyGeo(sx, sy);
          return Promise.resolve(true);
        }
        return self.tween(Number.isFinite(sec) ? sec : 0.4, (ease, p) => {
          if (obj._moveToken !== token) return;
          const px = obj.x, py = obj.y;
          obj.x = sx + (tx - sx) * ease;
          obj.y = sy + (ty - sy) * ease;
          Viewport.syncChildPromptPositions?.(obj.id, null, lvlId);
          if (!isCurLvl()) markDyn();
          notifyGeo(px, py, p < 1 ? 'tween' : true);
        }, easing, () => obj._moveToken !== token);
      },
      stopMove() {
        obj._moveToken = (obj._moveToken || 0) + 1;
      },
      rotateTo(targetDeg, d = 0.4, shortest = true) {
        markDyn();
        const token = obj._rotToken = (obj._rotToken || 0) + 1;
        const start = obj.rotation || 0;
        const target = Number(targetDeg) || 0;
        const sec = Number(d);
        if (Number.isFinite(sec) && sec <= 0) {
          obj.rotation = ((target % 360) + 360) % 360;
          markDyn();
          notifyGeo(obj.x, obj.y);
          return Promise.resolve();
        }
        const dur = Number.isFinite(sec) ? sec : 0.4;
        const diff = shortest ? (((target - start) % 360 + 540) % 360 - 180) : (target - start);
        return self.tween(dur, (ease, p) => {
          if (obj._rotToken !== token) return;
          obj.rotation = p < 1 ? start + diff * ease : ((target % 360) + 360) % 360;
          if (!isCurLvl()) markDyn();
          notifyGeo(obj.x, obj.y, p < 1 ? 'tween' : true);
        });
      },
      rotate(deg, d = 0.4) {
        markDyn();
        const token = obj._rotToken = (obj._rotToken || 0) + 1;
        const start = obj.rotation || 0;
        const delta = Number(deg) || 0;
        const sec = Number(d);
        if (Number.isFinite(sec) && sec <= 0) {
          obj.rotation = ((start + delta) % 360 + 360) % 360;
          markDyn();
          notifyGeo(obj.x, obj.y);
          return Promise.resolve();
        }
        const dur = Number.isFinite(sec) ? sec : 0.4;
        return self.tween(dur, (ease, p) => {
          if (obj._rotToken !== token) return;
          obj.rotation = p < 1 ? start + delta * ease : ((start + delta) % 360 + 360) % 360;
          if (!isCurLvl()) markDyn();
          notifyGeo(obj.x, obj.y, p < 1 ? 'tween' : true);
        });
      },
      rotateBy(deg, d = 0.4) { return this.rotate(deg, d); },
      slide(dx, dy, d = 0.4, easing = 'cubic') { return this.moveTo(obj.x + dx, obj.y + dy, d, easing); },
      find(name) {
        const m = findChildObj(name);
        return m ? self.createObjectProxy(m, lvlId) : self.createNullProxy(String(name));
      },
      Find(name) { return this.find(name); },
      FindFirstChild(name) { return this.find(name); },
      WaitForChild(name) { return this.find(name); },
      getChildren() {
        const objs = getLevelObjs();
        return self.createLuaTable(objs.filter(c => c.parent === obj.id && c.type !== 'script').map(c => [null, self.createObjectProxy(c, lvlId)]));
      },
      GetChildren() { return this.getChildren(); }
    };
    return new Proxy(api, {
      get(target, prop, receiver) {
        if (typeof prop === 'symbol' || prop === 'then') return Reflect.get(target, prop, receiver);
        if (prop in target) return Reflect.get(target, prop, receiver);
        const child = findChildObj(prop);
        if (child) return self.createObjectProxy(child, lvlId);
        return self.createNullProxy(String(prop));
      },
      set(target, prop, value, receiver) {
        return Reflect.set(target, prop, value, receiver);
      }
    });
  },

  executeScript(scriptObj) {
    const scriptLevelId = (typeof Level !== 'undefined') ? Level.data?.currentLevelId : null;
    const parentObj = scriptObj.parent ? Level.getObject(scriptObj.parent) : null;
    const rawSource = scriptObj.source || '';
    const scriptParentProxy = parentObj ? this.createObjectProxy(parentObj, scriptLevelId) : this.createNullProxy('Workspace');
    const scriptProxy = { parent: scriptParentProxy, Parent: scriptParentProxy, name: scriptObj.name };

    const srcName = scriptObj.name || 'Script';
    const fmtArgs = a => a.map(v => (v && typeof v === 'object') ? JSON.stringify(v) : String(v)).join(' ');
    const _print = (...a) => this.log(fmtArgs(a), 'info', srcName);
    const _warn = (...a) => this.log(fmtArgs(a), 'warn', srcName);

    const resolveSpr = ref => Level.data.sprites[ref]?.id || Object.values(Level.data.sprites).find(s => s.name === ref)?.id || null;
    const Inventory = {
      addItem: (idOrOpts, name, invIcon, handIcon) => this.addItem(idOrOpts, name, invIcon, handIcon),
      hasItem: id => this.inventory.some(i => i.id === id),
      removeItem: id => {
        const idx = this.inventory.findIndex(i => i.id === id);
        if (idx === -1) return false;
        this.inventory.splice(idx, 1);
        if (idx === this.activeSlotIdx) this.activeSlotIdx = -1;      // убрали предмет из рук
        else if (idx < this.activeSlotIdx) this.activeSlotIdx--;
        if (typeof Coop !== 'undefined') Coop.onKeyItemRemoved(id, Coop.getContextPlayerId());
        return true;
      },
      getEquipped: () => this.inventory[this.activeSlotIdx] || null,
      // Взять предмет в руки: по id/имени или по номеру слота (с 1)
      equip: ref => {
        const idx = typeof ref === 'number' ? ref - 1 : this.inventory.findIndex(i => i.id === ref || i.name === ref);
        if (idx < 0 || idx >= this.inventory.length) { this.log(`equip: item '${ref}' not found`, 'warn', srcName); return false; }
        this.activeSlotIdx = idx; return true;
      },
      unequip: () => { this.activeSlotIdx = -1; },
      isEquipped: id => { const it = this.inventory[this.activeSlotIdx]; return !!it && (id === undefined || it.id === id || it.name === id); }
    };

    const UI = {
      showProgressBar: (t, seg, cur, s) => (typeof t === 'object' && t?.showProgressBar ? t.showProgressBar(seg, cur, s) : scriptProxy.parent.showProgressBar(t, seg, cur)),
      hideProgressBar: () => this.createObjectProxy(parentObj).hideProgressBar(),
      // Окна-ассеты из Explorer -> UI:  UI:open("Name")  или  local w = UI:window("Name") ... w:show()
      window: name => GameUI.create(name),
      open: (name, targetPlayer) => GameUI.create(name).show(targetPlayer),
      closeWindow: (silentOrPlayer) => {
        if (silentOrPlayer && (typeof silentOrPlayer === 'string' || typeof silentOrPlayer === 'object')) {
          const pid = GameUI._resolvePlayerId?.(silentOrPlayer);
          if (pid && typeof Coop !== 'undefined' && Coop.active) { GameUI.closeForPlayer(pid, false); return; }
        }
        GameUI.close(silentOrPlayer);
      },
      setTheme: (key, value) => GameUI.setTheme(key, value),
      setThemePreset: name => GameUI.preset(name)
    };

    const VFXAPI = {
      playEffect: (ref, x, y) => VFX.playEffect(ref, x, y),
      stopEffect: (ref) => VFX.stopEffect(ref),
      emitNotes: (x, y, count, opts) => VFX.emitNotes(x, y, count, opts),
      woodBreak: (targetOrOpts, opts) => VFX.woodBreak(targetOrOpts, opts),
      emitWoodBreak: (x, y, w, h, color, opts) => {
        if (typeof x === 'string' || (x && typeof x === 'object')) return VFX.woodBreak(x, y);
        return VFX.emitWoodBreak(x, y, w, h, color, opts);
      },
      shakeCamera: (fadeIn, intensity, hold, fadeOut) => VFX.shakeCamera(fadeIn, intensity, hold, fadeOut),
      stopShake: (fadeOut = 0) => VFX.stopShake(fadeOut)
    };

    const _sess = this.session;
    const live = () => this.running && this.session === _sess;
    const makeSignal = list => {
      const reg = fn => {
        if (typeof fn === 'function') list.push({ fn, levelId: scriptLevelId || null, srcName });
      };
      return { connect: reg, Connect: reg };
    };
    const spawn = fn => {
      if (typeof fn !== 'function') return;
      const s = this.session;
      const ctxPid = (typeof Coop !== 'undefined' && Coop.active) ? (Coop.getContextPlayerId ? Coop.getContextPlayerId() : (Coop._contextPlayerId || Coop.activePlayerId || null)) : null;
      Promise.resolve().then(async () => {
        if (!this.running || s !== this.session) return;
        let p;
        const execFn = () => {
          try { p = fn(); }
          catch (err) { this.log(`spawn: ${err?.message || err}`, 'error', srcName); }
        };
        if (ctxPid && typeof Coop !== 'undefined' && Coop.active && Coop.withContextPlayer) {
          Coop.withContextPlayer(ctxPid, execFn);
        } else {
          execFn();
        }
        try { await p; }
        catch (err) { this.log(`spawn: ${err?.message || err}`, 'error', srcName); }
      });
    };
    const delay = (sec, fn) => {
      if (typeof fn !== 'function') return;
      const s = this.session;
      const ctxPid = (typeof Coop !== 'undefined' && Coop.active) ? (Coop.getContextPlayerId ? Coop.getContextPlayerId() : (Coop._contextPlayerId || Coop.activePlayerId || null)) : null;
      setTimeout(async () => {
        if (!this.running || s !== this.session) return;
        let p;
        const execFn = () => {
          try { p = fn(); }
          catch (err) { this.log(`delay: ${err?.message || err}`, 'error', srcName); }
        };
        if (ctxPid && typeof Coop !== 'undefined' && Coop.active && Coop.withContextPlayer) {
          Coop.withContextPlayer(ctxPid, execFn);
        } else {
          execFn();
        }
        try { await p; }
        catch (err) { this.log(`delay: ${err?.message || err}`, 'error', srcName); }
      }, Math.max(1, (parseFloat(sec) || 0) * 1000));
    };

    const _getPlay = () => {
      if (typeof Viewport === 'undefined' || !Viewport.play) return null;
      if (typeof Coop !== 'undefined' && Coop.active && scriptLevelId) {
        const rec = Coop.getPlayer?.();
        if (rec && rec.levelId && rec.levelId !== scriptLevelId) return null;
      }
      return Viewport.play;
    };
    const Player = {
      get x() { return _getPlay()?.x ?? 0; },
      set x(v) { const p = _getPlay(); if (p) p.x = +v || 0; },
      get y() { return _getPlay()?.y ?? 0; },
      set y(v) {
        const p = _getPlay();
        if (p) {
          p.y = +v || 0;
          if (p.y < (p.highestY ?? Infinity)) p.highestY = p.y;
        }
      },
      get vx() { return _getPlay()?.vx ?? 0; },
      set vx(v) { const p = _getPlay(); if (p) p.vx = +v || 0; },
      get vy() { return _getPlay()?.vy ?? 0; },
      set vy(v) {
        const p = _getPlay();
        if (p) {
          p.vy = +v || 0;
          if (p.vy < 0) { p.grounded = false; p._scriptBouncePreserve = true; }
        }
      },
      get grounded() { return !!_getPlay()?.grounded; },
      get facing() { return _getPlay()?.facing ?? 1; },
      set facing(v) {
        const p = _getPlay();
        if (p) {
          p.facing = (+v || 1) >= 0 ? 1 : -1;
          p.angle = p.facing >= 0 ? 0 : Math.PI;
        }
      },
      get speed() { return _getPlay()?.speed ?? 185; },
      set speed(v) { const p = _getPlay(); if (p) p.speed = Math.max(0, +v || 0); },
      get walkSpeed() { return this.speed; },
      set walkSpeed(v) { this.speed = v; },
      get jumpForce() {
        const p = _getPlay();
        if (p && p.jumpForce !== null && p.jumpForce !== undefined) return p.jumpForce;
        return Level.data?.player?.jumpForce ?? 370;
      },
      set jumpForce(v) {
        const p = _getPlay();
        if (p) p.jumpForce = (v === null || v === undefined) ? null : Math.max(0, +v || 0);
      },
      get gravity() {
        const p = _getPlay();
        if (p && p.gravity !== null && p.gravity !== undefined) return p.gravity;
        return Level.data?.player?.gravity ?? 980;
      },
      set gravity(v) {
        const p = _getPlay();
        if (p) p.gravity = (v === null || v === undefined) ? null : (+v || 0);
      },
      get radius() { return _getPlay()?.r ?? 9; },
      set radius(v) { const p = _getPlay(); if (p) p.r = Math.max(2, +v || 9); },
      get r() { return this.radius; },
      set r(v) { this.radius = v; },
      get controlsEnabled() { return _getPlay()?.controlsEnabled !== false; },
      set controlsEnabled(v) { const p = _getPlay(); if (p) p.controlsEnabled = !!v; },
      get visible() { return _getPlay()?.visible !== false; },
      set visible(v) { const p = _getPlay(); if (p) p.visible = !!v; },
      get highestY() { return _getPlay()?.highestY ?? 0; },
      getPosition: () => { const p = _getPlay(); return { x: p?.x ?? 0, y: p?.y ?? 0 }; },
      setPosition: (x, y, resetVel = false) => {
        const p = _getPlay();
        if (!p) return;
        p.x = +x || 0;
        p.y = +y || 0;
        if (resetVel) { p.vx = 0; p.vy = 0; }
        if (p.y < (p.highestY ?? Infinity)) p.highestY = p.y;
      },
      teleport: (x, y) => {
        const p = _getPlay();
        if (!p) return;
        p.x = +x || 0;
        p.y = +y || 0;
        p.vx = 0; p.vy = 0;
        if (p.y < (p.highestY ?? Infinity)) p.highestY = p.y;
      },
      setVelocity: (vx, vy) => {
        const p = _getPlay();
        if (!p) return;
        p.vx = +vx || 0;
        if (vy !== undefined && vy !== null) {
          p.vy = +vy || 0;
          if (p.vy < 0) { p.grounded = false; p._scriptBouncePreserve = true; }
        }
      },
      setVelocityX: vx => {
        const p = _getPlay();
        if (!p) return;
        p.vx = +vx || 0;
      },
      setVelocityY: vy => {
        const p = _getPlay();
        if (!p) return;
        p.vy = +vy || 0;
        if (p.vy < 0) { p.grounded = false; p._scriptBouncePreserve = true; }
      },
      setSpeed: v => { Player.speed = v; },
      getSpeed: () => Player.speed,
      setJumpForce: v => { Player.jumpForce = v; },
      getJumpForce: () => Player.jumpForce,
      get jumpMultiplier() { return _getPlay()?.jumpMultiplier ?? 1; },
      set jumpMultiplier(v) { const p = _getPlay(); if (p) p.jumpMultiplier = Math.max(0.1, Number(v) || 1); },
      setJumpMultiplier: v => { Player.jumpMultiplier = v; },
      getJumpMultiplier: () => Player.jumpMultiplier,
      setGravity: v => { Player.gravity = v; },
      getGravity: () => Player.gravity,
      setControlsEnabled: v => { Player.controlsEnabled = !!v; },
      setVisible: v => { Player.visible = !!v; },
      isSideView: () => {
        if (typeof Level === 'undefined') return false;
        const pLvlId = (typeof Coop !== 'undefined' && Coop.active) ? Coop.getPlayer?.()?.levelId : null;
        if (pLvlId && Level.data?.levels?.[pLvlId]) return Level.data.levels[pLvlId].viewMode === 'side';
        return !!Level.isSideView?.();
      },
      stickTo: (target, opts = null) => {
        const p = _getPlay();
        if (!p) return false;
        const pLvlId = ((typeof Coop !== 'undefined' && Coop.active) ? Coop.getPlayer?.()?.levelId : null)
          || scriptLevelId
          || (typeof Level !== 'undefined' ? Level.data?.currentLevelId : null);
        if (scriptLevelId && pLvlId && pLvlId !== scriptLevelId) return false;
        const lvlObjs = (pLvlId && typeof Level !== 'undefined' && Level.data?.levels?.[pLvlId]?.objects)
          ? Level.data.levels[pLvlId].objects
          : (typeof Level !== 'undefined' ? (Level.data?.objects || []) : []);
        let obj = null;
        if (typeof target === 'string') {
          obj = lvlObjs.find(o => o.name === target && o.type !== 'script') || lvlObjs.find(o => o.id === target);
        } else if (target && target._rawObj) {
          const rawId = target._rawObj.id;
          obj = lvlObjs.find(o => o && o.id === rawId) || null;
        } else if (target && target.id) {
          obj = lvlObjs.find(o => o && o.id === target.id) || null;
        }
        if (!obj) return false;
        p.stuckToId = obj.id;
        p.stuckLockControls = opts && opts.lockControls !== undefined ? !!opts.lockControls : true;
        p.stuckOffsetX = (opts && typeof opts.offsetX === 'number') ? opts.offsetX : (p.x - obj.x);
        p.stuckOffsetY = (opts && typeof opts.offsetY === 'number') ? opts.offsetY : (p.y - obj.y);
        p.vx = 0;
        p.vy = 0;
        p.grounded = true;
        p._prevGrounded = true;
        return true;
      },
      attachTo: (target, opts = null) => Player.stickTo(target, opts),
      unstick: () => {
        const p = _getPlay();
        if (!p) return;
        p.stuckToId = null;
        p.stuckLockControls = false;
      },
      detach: () => Player.unstick(),
      isStuck: () => !!_getPlay()?.stuckToId,
      addVelocity: (dvx, dvy = 0) => {
        const p = _getPlay();
        if (!p) return;
        p.vx = (p.vx || 0) + (+dvx || 0);
        p.vy = (p.vy || 0) + (+dvy || 0);
        if (p.vy < 0) { p.grounded = false; p._scriptBouncePreserve = true; }
      },
      jump: (force = null) => {
        const p = _getPlay();
        if (!p) return false;
        const baseF = (force !== null && force !== undefined) ? Math.abs(+force || 0) : ((p.jumpForce !== null && p.jumpForce !== undefined) ? p.jumpForce : (Level.data?.player?.jumpForce ?? 370));
        const f = (force !== null && force !== undefined) ? baseF : baseF * (p.jumpMultiplier ?? 1);
        p.vy = -f;
        p.grounded = false;
        p.coyoteTimer = 0;
        p.jumpBufferTimer = 0;
        p._scriptBouncePreserve = true;
        p._squashX = 0.88; p._squashY = 1.13;
        return true;
      },
      bounce: (force = null, onlyWhenFalling = false) => {
        const p = _getPlay();
        if (!p) return false;
        if (onlyWhenFalling && !(p.vy > 0 || p._justLanded)) return false;
        const baseF = (force !== null && force !== undefined) ? Math.abs(+force || 0) : ((p.jumpForce !== null && p.jumpForce !== undefined) ? p.jumpForce : (Level.data?.player?.jumpForce ?? 370));
        const f = (force !== null && force !== undefined) ? baseF : baseF * (p.jumpMultiplier ?? 1);
        p.vy = -f;
        p.grounded = false;
        p.coyoteTimer = 0;
        p.jumpBufferTimer = 0;
        p._scriptBouncePreserve = true;
        p._squashX = 0.85; p._squashY = 1.16;
        if (typeof VFX !== 'undefined' && VFX.emitJump) {
          VFX.emitJump(p.x, p.y + (p.r || 9) * 0.85, p.vx || 0);
        }
        return true;
      },
      wrapX: (minX, maxX) => {
        const p = _getPlay();
        if (!p) return;
        const a = +minX || 0, b = +maxX || 0;
        p.wrapBounds = { minX: Math.min(a, b), maxX: Math.max(a, b) };
      },
      clearWrap: () => { const p = _getPlay(); if (p) p.wrapBounds = null; },
      respawn: () => {
        const p = _getPlay();
        if (!p) return;
        p.stuckToId = null;
        p.stuckLockControls = false;
        const pLvlId = ((typeof Coop !== 'undefined' && Coop.active) ? Coop.getPlayer?.()?.levelId : null)
          || scriptLevelId
          || (typeof Level !== 'undefined' ? Level.data?.currentLevelId : null);
        const lvlObjs = (pLvlId && typeof Level !== 'undefined' && Level.data?.levels?.[pLvlId]?.objects)
          ? Level.data.levels[pLvlId].objects
          : (typeof Level !== 'undefined' ? (Level.data?.objects || []) : []);
        const sp = lvlObjs.find(o => o.type === 'playerSpawn') || null;
        p.x = sp?.x || 0; p.y = sp?.y || 0;
        p.vx = 0; p.vy = 0;
        p.grounded = false;
        p.highestY = p.y;
        if (p.camFollow !== false && p.camMode !== 'manual') {
          p.camX = (p.camLockX !== null && p.camLockX !== undefined) ? p.camLockX : p.x;
          p.camY = (p.camLockY !== null && p.camLockY !== undefined) ? p.camLockY : p.y;
        }
      },
      isFalling: () => { const p = _getPlay(); return !!(p && (p.vy > 0 || (p._justLanded && (p._preImpactVy || 0) > 0))); },
      isRising: () => { const p = _getPlay(); return !!(p && p.vy < 0); },
      isGrounded: () => !!_getPlay()?.grounded,
      getHighestY: () => _getPlay()?.highestY ?? 0,
      resetHighestY: () => { const p = _getPlay(); if (!p) return 0; p.highestY = p.y; return p.highestY; },
      onJumped: makeSignal(this._playerJumpedListeners),
      onLanded: makeSignal(this._playerLandedListeners)
    };
    this._playerApi = Player;

    const Camera = {
      get x() { return _getPlay()?.camX ?? 0; },
      set x(v) { const p = _getPlay(); if (p) p.camX = +v || 0; },
      get y() { return _getPlay()?.camY ?? 0; },
      set y(v) { const p = _getPlay(); if (p) p.camY = +v || 0; },
      get zoom() { return _getPlay()?.zoom ?? 1.6; },
      set zoom(v) { const p = _getPlay(); if (p) p.zoom = Math.max(0.2, Math.min(16, +v || 1.6)); },
      setPosition: (x, y) => {
        const p = _getPlay();
        if (!p) return;
        p.camX = +x || 0;
        p.camY = +y || 0;
      },
      getPosition: () => {
        const p = _getPlay();
        return { x: p?.camX ?? 0, y: p?.camY ?? 0, zoom: p?.zoom ?? 1.6 };
      },
      setZoom: z => { const p = _getPlay(); if (p) p.zoom = Math.max(0.2, Math.min(16, +z || 1.6)); },
      getZoom: () => _getPlay()?.zoom ?? 1.6,
      followPlayer: (enabled = true) => { const p = _getPlay(); if (p) p.camFollow = enabled !== false; },
      setFollowMode: (mode = 'normal') => {
        const p = _getPlay();
        if (!p) return;
        const m = String(mode || 'normal').trim().toLowerCase();
        if (m === 'upwardonly' || m === 'upward' || m === 'uponly') p.camMode = 'upwardOnly';
        else if (m === 'verticalonly' || m === 'vertical') p.camMode = 'verticalOnly';
        else if (m === 'horizontalonly' || m === 'horizontal') p.camMode = 'horizontalOnly';
        else if (m === 'manual' || m === 'fixed' || m === 'none') p.camMode = 'manual';
        else p.camMode = 'normal';
      },
      lockX: valOrNull => {
        const p = _getPlay();
        if (!p) return;
        if (valOrNull === null || valOrNull === undefined || valOrNull === false) p.camLockX = null;
        else { p.camLockX = +valOrNull || 0; p.camX = p.camLockX + (p.camOffsetX || 0); }
      },
      lockY: valOrNull => {
        const p = _getPlay();
        if (!p) return;
        if (valOrNull === null || valOrNull === undefined || valOrNull === false) p.camLockY = null;
        else { p.camLockY = +valOrNull || 0; p.camY = p.camLockY + (p.camOffsetY || 0); }
      },
      setOffset: (ox = 0, oy = 0) => {
        const p = _getPlay();
        if (!p) return;
        p.camOffsetX = +ox || 0;
        p.camOffsetY = +oy || 0;
      },
      setBounds: (optsOrMinX, maxX, minY, maxY) => {
        const p = _getPlay();
        if (!p) return;
        if (optsOrMinX && typeof optsOrMinX === 'object') {
          p.camBounds = {
            minX: typeof optsOrMinX.minX === 'number' ? optsOrMinX.minX : (typeof optsOrMinX.left === 'number' ? optsOrMinX.left : null),
            maxX: typeof optsOrMinX.maxX === 'number' ? optsOrMinX.maxX : (typeof optsOrMinX.right === 'number' ? optsOrMinX.right : null),
            minY: typeof optsOrMinX.minY === 'number' ? optsOrMinX.minY : (typeof optsOrMinX.top === 'number' ? optsOrMinX.top : null),
            maxY: typeof optsOrMinX.maxY === 'number' ? optsOrMinX.maxY : (typeof optsOrMinX.bottom === 'number' ? optsOrMinX.bottom : null)
          };
        } else {
          p.camBounds = {
            minX: typeof optsOrMinX === 'number' ? optsOrMinX : null,
            maxX: typeof maxX === 'number' ? maxX : null,
            minY: typeof minY === 'number' ? minY : null,
            maxY: typeof maxY === 'number' ? maxY : null
          };
        }
      },
      clearBounds: () => { const p = _getPlay(); if (p) p.camBounds = null; },
      reset: () => {
        const p = _getPlay();
        if (!p) return;
        p.camFollow = true;
        p.camMode = 'normal';
        p.camLockX = null;
        p.camLockY = null;
        p.camOffsetX = 0;
        p.camOffsetY = 0;
        p.camBounds = null;
      },
      getViewBounds: () => {
        const p = _getPlay();
        const zoom = Math.max(0.05, p?.zoom ?? 1.6);
        const cx = p?.camX ?? 0;
        const cy = p?.camY ?? 0;
        const cvW = (typeof Viewport !== 'undefined' && Viewport.cv?.width) ? Viewport.cv.width : 1280;
        const cvH = (typeof Viewport !== 'undefined' && Viewport.cv?.height) ? Viewport.cv.height : 720;
        const hw = (cvW * 0.5) / zoom;
        const hh = (cvH * 0.5) / zoom;
        return {
          left: cx - hw,
          right: cx + hw,
          top: cy - hh,
          bottom: cy + hh,
          width: hw * 2,
          height: hh * 2,
          centerX: cx,
          centerY: cy,
          zoom
        };
      },
      shake: (fadeIn, intensity, hold, fadeOut) => VFX.shakeCamera(fadeIn, intensity, hold, fadeOut),
      stopShake: (fadeOut = 0) => VFX.stopShake(fadeOut)
    };
    const shakeCamera = (fadeIn, intensity, hold, fadeOut) => VFX.shakeCamera(fadeIn, intensity, hold, fadeOut);
    const stopCameraShake = (fadeOut = 0) => VFX.stopShake(fadeOut);

    const frameSignal = makeSignal(this._updateListeners);
    const RunService = {
      onUpdate: frameSignal,
      onFrame: frameSignal,
      RenderStepped: frameSignal,
      Heartbeat: frameSignal,
      bindToFrame: fn => frameSignal.connect(fn)
    };

    const normalizeKeyName = raw => {
      const k = String(raw ?? '').trim().toLowerCase();
      if (k === 'left' || k === 'arrowleft') return 'arrowleft';
      if (k === 'right' || k === 'arrowright') return 'arrowright';
      if (k === 'up' || k === 'arrowup') return 'arrowup';
      if (k === 'down' || k === 'arrowdown') return 'arrowdown';
      if (k === 'space' || k === 'spacebar' || k === ' ') return 'space';
      return k;
    };
    const Input = {
      isKeyDown: key => {
        const keys = _getPlay()?.keys;
        if (!keys) return false;
        const nk = normalizeKeyName(key);
        return !!keys[nk];
      },
      getHorizontal: () => {
        const keys = _getPlay()?.keys || {};
        return ((keys.d || keys.arrowright) ? 1 : 0) - ((keys.a || keys.arrowleft) ? 1 : 0);
      },
      getVertical: () => {
        const keys = _getPlay()?.keys || {};
        return ((keys.s || keys.arrowdown) ? 1 : 0) - ((keys.w || keys.arrowup) ? 1 : 0);
      },
      isJumpDown: () => {
        const keys = _getPlay()?.keys || {};
        return !!(keys.w || keys.space || keys.arrowup);
      },
      onKeyPressed: makeSignal(this._keyPressedListeners),
      onKeyReleased: makeSignal(this._keyReleasedListeners)
    };

    const TweakGroups = {
      setState: (groupName, state, levelName = null) => this.setTweakGroupState(groupName, state, levelName),
      toggle: (groupName, levelName = null) => this.toggleTweakGroupState(groupName, levelName),
      getState: (groupName, levelName = null) => this.getTweakGroupState(groupName, levelName)
    };
    const TweakGroup = TweakGroups;

    const Thought = {
      show: (text, sec = 3, opts = null) => this.showThought(text, sec, opts),
      showFor: (player, text, sec = 3) => this.showThought(text, sec, { player, scope: 'local' }),
      hide: () => this.hideThought()
    };

    const wrapScriptAudioHandle = (entryRef, assetItem) => {
      let curEntry = entryRef;
      const resolveLiveEntry = () => {
        if (curEntry && this._activeScriptSounds.has(curEntry)) return curEntry;
        for (const a of this._activeScriptSounds) {
          if (a.id === assetItem.id && !a._fadingOut) {
            curEntry = a;
            return a;
          }
        }
        return curEntry;
      };
      const notifyNowPlaying = (scope = 'all', ownerPid = null) => {
        if (!assetItem.isSoundtrack && !assetItem.isSoundtrackService) return;
        if (String(scope || 'all').toLowerCase() === 'local' && typeof Coop !== 'undefined' && Coop.active) {
          const localId = Coop.getLocalPlayerId ? Coop.getLocalPlayerId() : null;
          if (ownerPid && localId && ownerPid !== localId) return;
        }
        const trackTitle = (assetItem.soundtrackTitle || '').trim() || assetItem.name;
        if (trackTitle && typeof Viewport !== 'undefined' && Viewport.showNowPlaying) {
          Viewport.showNowPlaying(trackTitle, assetItem.id);
        }
      };
      const startFresh = (fadeOrOpts = 0, playScope = null, ownerPid = null) => {
        const parsed = this._parseAudioFadeOpts(fadeOrOpts);
        const curLvlId = scriptLevelId || ((typeof Level !== 'undefined' && Level.data?.currentLevelId) ? Level.data.currentLevelId : '__default');
        const isLoop = parsed.loop !== null ? parsed.loop : !!assetItem.loop;
        const baseVol = parsed.volume !== null ? parsed.volume : (assetItem.volume ?? 1);
        const rate = parsed.rate !== null ? parsed.rate : (assetItem.playbackRate || 1);
        const fadeSec = parsed.fadeIn;
        const rawFadeObj = (fadeOrOpts && typeof fadeOrOpts === 'object') ? (fadeOrOpts.__isLuaTable ? fadeOrOpts.__map : fadeOrOpts) : null;
        const normScope = String(playScope || rawFadeObj?.scope || 'all').toLowerCase();
        const resolvedPid = normScope === 'local'
          ? (ownerPid || ((typeof Coop !== 'undefined' && Coop.active) ? Coop.getContextPlayerId() : null))
          : null;

        const catMul = (typeof GameMenu !== 'undefined' && GameMenu.getAudioVolumeMultiplier)
          ? GameMenu.getAudioVolumeMultiplier(assetItem) : 1;
        const effectiveVol = Math.max(0, Math.min(1, baseVol * catMul));
        const existing = resolveLiveEntry();
        if (existing && existing.howl && existing._fadingOut && this._activeScriptSounds.has(existing)) {
          existing._fadeToken = (existing._fadeToken || 0) + 1;
          existing._fadingOut = false;
          existing.baseVol = baseVol;
          existing.loop = isLoop;
          existing.scope = normScope;
          existing.playerId = resolvedPid;
          existing.levelId = curLvlId;
          try {
            existing.howl.loop(isLoop);
            existing.howl.rate(rate);
            const curVol = Number(existing.howl.volume?.() ?? 0);
            if (!existing.howl.playing()) existing.howl.play();
            if (fadeSec > 0) existing.howl.fade(curVol, effectiveVol, Math.round(fadeSec * 1000));
            else existing.howl.volume(effectiveVol);
          } catch (_) {}
          notifyNowPlaying(normScope, resolvedPid);
          return handle;
        }

        const isOst = Boolean(assetItem.isSoundtrackService);
        const isIOS = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
        const startVol = fadeSec > 0 ? 0 : effectiveVol;
        const mountAndPlay = (srcUrl) => {
          if (!srcUrl || typeof Howl === 'undefined') return;
          let entry = null;
          const h = new Howl({
            src: [srcUrl],
            html5: isOst && !isIOS,
            volume: startVol,
            rate,
            loop: isLoop,
            onplayerror: () => {
              try {
                h.once('unlock', () => {
                  try {
                    if (entry && this._activeScriptSounds?.has(entry) && !entry._fadingOut) h.play();
                  } catch (_) {}
                });
              } catch (_) {}
            }
          });
          entry = {
            howl: h,
            id: assetItem.id,
            name: assetItem.name,
            levelId: curLvlId,
            scope: normScope,
            playerId: resolvedPid,
            loop: isLoop,
            baseVol,
            isSoundtrackService: isOst,
            _fadeToken: 0,
            _fadingOut: false
          };
          curEntry = entry;
          this._activeScriptSounds.add(entry);
          if (!isLoop) {
            h.once('end', () => {
              this._activeScriptSounds.delete(entry);
              try { h.unload(); } catch (_) {}
            });
          }
          h.play();
          if (fadeSec > 0 && effectiveVol > 0) {
            try { h.fade(0, effectiveVol, Math.round(fadeSec * 1000)); } catch (_) {}
          }
          notifyNowPlaying(normScope, resolvedPid);
        };

        if (isOst) {
          const directUrl = this.getSoundtrackUrl(assetItem);
          if (directUrl) {
            mountAndPlay(directUrl);
          } else {
            this.warmSoundtracksUrl().then((base) => {
              if (!this.running) return;
              if (base) mountAndPlay(`${base}/${encodeURIComponent(assetItem.fileName)}`);
              else ScriptEngine.log(`Soundtrack '${assetItem.name}' streaming server unavailable`, 'warn', srcName);
            });
          }
        } else {
          mountAndPlay(assetItem.dataUrl);
        }
        return handle;
      };

      const handle = {
        get id() { return assetItem.id; },
        get name() { return assetItem.name; },
        get howl() { return resolveLiveEntry()?.howl || null; },
        get playing() { return this.isPlaying(); },
        isPlaying() {
          const e = resolveLiveEntry();
          try { return !!(e?.howl?.playing?.()); } catch (_) { return false; }
        },
        play(fadeOrOpts = 0) {
          const rawFadeObj = (fadeOrOpts && typeof fadeOrOpts === 'object') ? (fadeOrOpts.__isLuaTable ? fadeOrOpts.__map : fadeOrOpts) : null;
          const normScope = rawFadeObj?.scope ? String(rawFadeObj.scope).toLowerCase() : null;
          const ctxPid = (normScope === 'local' && typeof Coop !== 'undefined' && Coop.active) ? Coop.getContextPlayerId() : null;
          const e = resolveLiveEntry();
          if (e && e.howl && this._activeScriptSounds?.has(e) && e.howl.playing?.() && !e._fadingOut) {
            const parsed = this._parseAudioFadeOpts(fadeOrOpts);
            const targetVol = parsed.volume !== null ? parsed.volume : e.baseVol;
            e.baseVol = targetVol;
            if (normScope) {
              e.scope = normScope;
              e.playerId = normScope === 'local' ? ctxPid : null;
            }
            if (parsed.loop !== null) { e.loop = parsed.loop; try { e.howl.loop(parsed.loop); } catch (_) {} }
            if (parsed.rate !== null) { try { e.howl.rate(parsed.rate); } catch (_) {} }
            const catMul = (typeof GameMenu !== 'undefined' && GameMenu.getAudioVolumeMultiplier)
              ? GameMenu.getAudioVolumeMultiplier(assetItem) : 1;
            const effVol = Math.max(0, Math.min(1, targetVol * catMul));
            if (parsed.fadeIn > 0) {
              try { e.howl.fade(Number(e.howl.volume?.() ?? 0), effVol, Math.round(parsed.fadeIn * 1000)); } catch (_) {}
            } else {
              try { e.howl.volume(effVol); } catch (_) {}
            }
            return handle;
          }
          return startFresh(fadeOrOpts, normScope, ctxPid);
        },
        stop(fadeOrOpts = 0) {
          const e = resolveLiveEntry();
          const fadeSec = this._parseAudioFadeOpts(fadeOrOpts).fadeOut;
          if (e && this._activeScriptSounds.has(e)) {
            this._stopAudioEntry(e, fadeSec);
          } else {
            this.stopScriptSounds(assetItem.id, fadeSec);
          }
          return handle;
        },
        fadeIn(sec = 1.0, extraOpts = null) {
          const base = extraOpts && typeof extraOpts === 'object' ? { ...(extraOpts.__isLuaTable ? extraOpts.__map : extraOpts) } : {};
          base.fadeIn = Math.max(0, Number(sec) || 0);
          base.fade = base.fadeIn;
          return handle.play(base);
        },
        fadeOut(sec = 1.0) {
          return handle.stop(Math.max(0, Number(sec) || 0));
        },
        pause() {
          const e = resolveLiveEntry();
          try { e?.howl?.pause(); } catch (_) {}
          return handle;
        },
        resume() {
          const e = resolveLiveEntry();
          try { if (e?.howl && !e.howl.playing()) e.howl.play(); } catch (_) {}
          return handle;
        },
        setVolume(v, fadeSec = 0) {
          const e = resolveLiveEntry();
          const tv = Math.max(0, Math.min(1, Number(v) || 0));
          if (e) e.baseVol = tv;
          const catMul = (typeof GameMenu !== 'undefined' && GameMenu.getAudioVolumeMultiplier)
            ? GameMenu.getAudioVolumeMultiplier(assetItem) : 1;
          const effVol = Math.max(0, Math.min(1, tv * catMul));
          const f = Math.max(0, Number(fadeSec) || 0);
          try {
            if (e?.howl) {
              if (f > 0) e.howl.fade(Number(e.howl.volume?.() ?? effVol), effVol, Math.round(f * 1000));
              else e.howl.volume(effVol);
            }
          } catch (_) {}
          return handle;
        },
        volume(v) {
          const e = resolveLiveEntry();
          if (v === undefined) return e?.howl?.volume?.() ?? (assetItem.volume ?? 1);
          handle.setVolume(v, 0);
          return handle;
        },
        loop(v) {
          const e = resolveLiveEntry();
          if (v === undefined) return !!(e ? e.loop : assetItem.loop);
          if (e) e.loop = !!v;
          try { e?.howl?.loop(!!v); } catch (_) {}
          return handle;
        },
        rate(v) {
          const e = resolveLiveEntry();
          if (v === undefined) return e?.howl?.rate?.() ?? (assetItem.playbackRate || 1);
          try { e?.howl?.rate(Math.max(0.25, Math.min(3, Number(v) || 1))); } catch (_) {}
          return handle;
        },
        fade(from, to, ms) {
          const e = resolveLiveEntry();
          try { e?.howl?.fade(Number(from) || 0, Number(to) || 0, Math.max(0, Number(ms) || 0)); } catch (_) {}
          return handle;
        }
      };
      return handle;
    };

    const findAudioOrSoundtrack = (idOrName) => {
      const regular = (Level.data?.audio || []).find(a => a.id === idOrName || a.name === idOrName);
      if (regular && regular.dataUrl) return regular;
      return this.findSoundtrackTrack(idOrName);
    };

    const AudioAPI = {
      play: (idOrName, fadeOrOpts = 0) => {
        const rawOpts = (fadeOrOpts && typeof fadeOrOpts === 'object') ? (fadeOrOpts.__isLuaTable ? fadeOrOpts.__map : fadeOrOpts) : null;
        const scope = rawOpts?.scope ? String(rawOpts.scope).toLowerCase() : 'all';
        const item = findAudioOrSoundtrack(idOrName);
        if (item && (item.dataUrl || item.isSoundtrackService) && typeof Howl !== 'undefined') {
          const curLvlId = scriptLevelId || ((typeof Level !== 'undefined' && Level.data?.currentLevelId) ? Level.data.currentLevelId : '__default');
          if (this._inLevelResumePass) {
            for (const active of this._activeScriptSounds) {
              if (active.levelId === curLvlId && active.id === item.id) {
                return wrapScriptAudioHandle(active, item);
              }
            }
          }
          const h = wrapScriptAudioHandle(null, item);
          const res = h.play(fadeOrOpts);
          // In 2-screen Co-op emulator, pan local sounds slightly toward the triggering player's side (host=left, peer1=right)
          if (typeof Coop !== 'undefined' && Coop.active) {
            const pid = Coop.getContextPlayerId();
            if (scope === 'local') {
              try { res?.howl?.stereo?.(pid === 'peer1' ? 0.65 : -0.65); } catch (_) {}
            } else {
              try { res?.howl?.stereo?.(0); } catch (_) {}
            }
            Coop.notifySoundPlay?.(res?.howl || null, scope, scope === 'local' ? pid : null, 850, curLvlId);
          }
          return res;
        }
        ScriptEngine.log(`Audio '${idOrName}' not found`, 'warn', srcName);
        return null;
      },
      playGlobal: (idOrName, fadeOrOpts = 0) => {
        const base = (fadeOrOpts && typeof fadeOrOpts === 'object') ? { ...(fadeOrOpts.__isLuaTable ? fadeOrOpts.__map : fadeOrOpts) } : (typeof fadeOrOpts === 'number' ? { fadeIn: fadeOrOpts } : {});
        base.scope = 'all';
        return AudioAPI.play(idOrName, base);
      },
      playLevel: (idOrName, fadeOrOpts = 0) => {
        const base = (fadeOrOpts && typeof fadeOrOpts === 'object') ? { ...(fadeOrOpts.__isLuaTable ? fadeOrOpts.__map : fadeOrOpts) } : (typeof fadeOrOpts === 'number' ? { fadeIn: fadeOrOpts } : {});
        base.scope = 'level';
        return AudioAPI.play(idOrName, base);
      },
      playLocal: (idOrName, fadeOrOpts = 0) => {
        const base = (fadeOrOpts && typeof fadeOrOpts === 'object') ? { ...(fadeOrOpts.__isLuaTable ? fadeOrOpts.__map : fadeOrOpts) } : (typeof fadeOrOpts === 'number' ? { fadeIn: fadeOrOpts } : {});
        base.scope = 'local';
        return AudioAPI.play(idOrName, base);
      },
      fadeIn: (idOrName, sec = 1.0, extraOpts = null) => {
        const item = findAudioOrSoundtrack(idOrName);
        if (!item || (!item.dataUrl && !item.isSoundtrackService) || typeof Howl === 'undefined') {
          ScriptEngine.log(`Audio '${idOrName}' not found`, 'warn', srcName);
          return null;
        }
        const curLvlId = scriptLevelId || ((typeof Level !== 'undefined' && Level.data?.currentLevelId) ? Level.data.currentLevelId : '__default');
        const rawOpts = (extraOpts && typeof extraOpts === 'object') ? (extraOpts.__isLuaTable ? extraOpts.__map : extraOpts) : null;
        const scope = rawOpts?.scope ? String(rawOpts.scope).toLowerCase() : 'all';
        const res = wrapScriptAudioHandle(null, item).fadeIn(sec, extraOpts);
        if (typeof Coop !== 'undefined' && Coop.active) {
          const pid = Coop.getContextPlayerId();
          if (scope === 'local') {
            try { res?.howl?.stereo?.(pid === 'peer1' ? 0.65 : -0.65); } catch (_) {}
          } else {
            try { res?.howl?.stereo?.(0); } catch (_) {}
          }
          Coop.notifySoundPlay?.(res?.howl || null, scope, scope === 'local' ? pid : null, 850, curLvlId);
        }
        return res;
      },
      stop: (idOrName = null, fadeOrOpts = 0) => this.stopScriptSounds(idOrName, fadeOrOpts),
      fadeOut: (idOrName, sec = 1.0) => {
        if (typeof idOrName === 'number') {
          return this.stopScriptSounds(null, idOrName);
        }
        return this.stopScriptSounds(idOrName, Math.max(0, Number(sec) || 1.0));
      },
      find: (idOrName) => {
        const item = findAudioOrSoundtrack(idOrName);
        if (!item || (!item.dataUrl && !item.isSoundtrackService) || typeof Howl === 'undefined') return null;
        let existing = null;
        for (const active of this._activeScriptSounds) {
          if (active.id === item.id) { existing = active; break; }
        }
        return wrapScriptAudioHandle(existing, item);
      },
      get: (idOrName) => AudioAPI.find(idOrName)
    };

    const SoundtracksAPI = {
      play: (idOrName, fadeOrOpts = 0) => {
        const item = this.findSoundtrackTrack(idOrName);
        if (!item || typeof Howl === 'undefined') {
          ScriptEngine.log(`Soundtrack '${idOrName}' not found`, 'warn', srcName);
          return null;
        }
        const curLvlId = scriptLevelId || ((typeof Level !== 'undefined' && Level.data?.currentLevelId) ? Level.data.currentLevelId : '__default');
        if (this._inLevelResumePass) {
          for (const active of this._activeScriptSounds) {
            if (active.levelId === curLvlId && active.id === item.id) {
              return wrapScriptAudioHandle(active, item);
            }
          }
        }
        return wrapScriptAudioHandle(null, item).play(fadeOrOpts);
      },
      fadeIn: (idOrName, sec = 1.0, extraOpts = null) => {
        const item = this.findSoundtrackTrack(idOrName);
        if (!item || typeof Howl === 'undefined') {
          ScriptEngine.log(`Soundtrack '${idOrName}' not found`, 'warn', srcName);
          return null;
        }
        return wrapScriptAudioHandle(null, item).fadeIn(sec, extraOpts);
      },
      stop: (idOrName = null, fadeOrOpts = 0) => {
        if (idOrName === null || idOrName === undefined || typeof idOrName === 'number') {
          const fadeSec = typeof idOrName === 'number' ? Math.max(0, idOrName) : this._parseAudioFadeOpts(fadeOrOpts).fadeOut;
          return SoundtracksAPI.stopAll(fadeSec);
        }
        const item = this.findSoundtrackTrack(idOrName);
        const fadeSec = this._parseAudioFadeOpts(fadeOrOpts).fadeOut;
        return this.stopScriptSounds(item ? item.id : idOrName, fadeSec);
      },
      fadeOut: (idOrName, sec = 1.0) => {
        if (typeof idOrName === 'number') return SoundtracksAPI.stopAll(Math.max(0, idOrName));
        const item = this.findSoundtrackTrack(idOrName);
        return this.stopScriptSounds(item ? item.id : idOrName, Math.max(0, Number(sec) || 1.0));
      },
      stopAll: (fadeSec = 0) => {
        const safeFade = Math.max(0, Number(fadeSec) || 0);
        if (this._activeScriptSounds) {
          for (const entry of Array.from(this._activeScriptSounds)) {
            if (entry.isSoundtrackService) this._stopAudioEntry(entry, safeFade);
          }
        }
      },
      pause: (idOrName = null) => {
        const target = idOrName ? this.findSoundtrackTrack(idOrName) : null;
        if (!this._activeScriptSounds) return;
        for (const entry of this._activeScriptSounds) {
          if (!entry.isSoundtrackService) continue;
          if (!idOrName || entry.id === (target?.id || idOrName) || entry.name === idOrName) {
            try { entry.howl?.pause?.(); } catch (_) {}
          }
        }
      },
      resume: (idOrName = null) => {
        const target = idOrName ? this.findSoundtrackTrack(idOrName) : null;
        if (!this._activeScriptSounds) return;
        for (const entry of this._activeScriptSounds) {
          if (!entry.isSoundtrackService) continue;
          if (!idOrName || entry.id === (target?.id || idOrName) || entry.name === idOrName) {
            try { if (entry.howl && !entry.howl.playing()) entry.howl.play(); } catch (_) {}
          }
        }
      },
      isPlaying: (idOrName = null) => {
        if (!this._activeScriptSounds) return false;
        const target = idOrName ? this.findSoundtrackTrack(idOrName) : null;
        for (const entry of this._activeScriptSounds) {
          if (!entry.isSoundtrackService) continue;
          if (!idOrName || entry.id === (target?.id || idOrName) || entry.name === idOrName) {
            try { if (entry.howl?.playing?.()) return true; } catch (_) {}
          }
        }
        return false;
      },
      find: (idOrName) => {
        const item = this.findSoundtrackTrack(idOrName);
        if (!item || typeof Howl === 'undefined') return null;
        let existing = null;
        for (const active of this._activeScriptSounds) {
          if (active.id === item.id) { existing = active; break; }
        }
        return wrapScriptAudioHandle(existing, item);
      },
      get: (idOrName) => SoundtracksAPI.find(idOrName),
      getAll: () => {
        const tracks = Array.isArray(Level.data?.soundtracksSettings?.tracks) ? Level.data.soundtracksSettings.tracks : [];
        return tracks.map(t => ({
          id: t.id,
          name: t.name,
          fileName: t.fileName,
          title: t.trackTitle || t.name,
          size: t.size || 0,
          volume: t.volume ?? 1,
          loop: Boolean(t.loop)
        }));
      },
      getFolder: () => this.getEffectiveSoundtracksFolder()
    };

    const _wsLvl = () => (scriptLevelId && Level.data?.levels?.[scriptLevelId]) ? Level.data.levels[scriptLevelId] : null;
    const workspaceBase = {
      find: name => {
        const lvlData = _wsLvl();
        const objs = lvlData ? (lvlData.objects || []) : (Level.data.objects || []);
        const match = objs.find(x => x.name === name && x.type !== 'script') || objs.find(x => x.name === name);
        if (match) return this.createObjectProxy(match, scriptLevelId);
        const folders = lvlData ? (lvlData.folders || []) : (Level.data.folders || []);
        const fld = folders.find(f => f.space === 'workspace' && (f.name === name || f.id === name)) || folders.find(f => f.name === name || f.id === name);
        if (fld) return this.createFolderProxy(fld, scriptLevelId);
        return this.createNullProxy(String(name));
      },
      Find(name) { return this.find(name); },
      FindFirstChild(name) { return this.find(name); },
      WaitForChild(name) { return this.find(name); },
      getFolder: name => {
        const lvlData = _wsLvl();
        const folders = lvlData ? (lvlData.folders || []) : ((typeof Level !== 'undefined' && Level.data?.folders) ? Level.data.folders : []);
        const fld = folders.find(f => f.space === 'workspace' && (f.name === name || f.id === name)) || folders.find(f => f.name === name || f.id === name);
        return fld ? this.createFolderProxy(fld, scriptLevelId) : this.createNullProxy(String(name));
      },
      findFolder: name => workspaceBase.getFolder(name),
      getObjectsInFolder: (name, recursive = true) => workspaceBase.getFolder(name).getObjects(!!recursive),
      isSideView: () => {
        const lvlData = _wsLvl();
        if (lvlData) return lvlData.viewMode === 'side';
        return !!(typeof Level !== 'undefined' && Level.isSideView?.());
      },
      clone: (ref, x, y) => {
        if (!live()) return this.createNullProxy();
        let targetObj = null;
        if (typeof ref === 'string') {
          const lvlData = _wsLvl();
          const objs = lvlData ? (lvlData.objects || []) : (Level.data?.objects || []);
          targetObj = objs.find(o => o.name === ref && o.type !== 'script') || objs.find(o => o.name === ref || o.id === ref);
        } else if (ref && ref._rawObj) {
          targetObj = ref._rawObj;
        } else if (ref && typeof ref === 'object' && ref.id) {
          targetObj = Level.getObject?.(ref.id) || null;
        }
        if (!targetObj) {
          this.log(`Workspace:clone: target '${typeof ref === 'string' ? ref : (ref?.name || '?')}' not found`, 'warn', srcName);
          return this.createNullProxy();
        }
        return this.createObjectProxy(targetObj, scriptLevelId).clone(x, y);
      },
      getObjects: (filter = null) => {
        const lvlData = _wsLvl();
        const objs = lvlData ? (lvlData.objects || []) : ((typeof Level !== 'undefined' && Level.data?.objects) ? Level.data.objects : []);
        const f = typeof filter === 'string' ? filter.trim().toLowerCase() : '';
        const entries = [];
        for (let i = 0; i < objs.length; i++) {
          const o = objs[i];
          if (!o || o.type === 'script') continue;
          if (f && String(o.type || '').toLowerCase() !== f && !String(o.name || '').toLowerCase().startsWith(f)) continue;
          entries.push([null, this.createObjectProxy(o, scriptLevelId)]);
        }
        return this.createLuaTable(entries);
      },
      findByPrefix: (prefix = '') => {
        const lvlData = _wsLvl();
        const objs = lvlData ? (lvlData.objects || []) : ((typeof Level !== 'undefined' && Level.data?.objects) ? Level.data.objects : []);
        const pfx = String(prefix ?? '');
        const entries = [];
        for (let i = 0; i < objs.length; i++) {
          const o = objs[i];
          if (!o || o.type === 'script') continue;
          if (!pfx || String(o.name || '').startsWith(pfx)) {
            entries.push([null, this.createObjectProxy(o, scriptLevelId)]);
          }
        }
        return this.createLuaTable(entries);
      },
      createSprite: (spriteRef, x = 0, y = 0, opts = null) => {
        if (!live() || typeof Level === 'undefined') return this.createNullProxy();
        const sp = this.resolveSprite(spriteRef);
        if (!sp) {
          this.log(`Workspace:createSprite: sprite '${spriteRef}' not found`, 'warn', srcName);
          return this.createNullProxy(String(spriteRef || 'sprite'));
        }
        const lvlData = _wsLvl();
        const isCur = !scriptLevelId || Level.data?.currentLevelId === scriptLevelId;
        const obj = isCur ? Level.addSpriteObject(sp.id, Number(x) || 0, Number(y) || 0, null) : (() => {
          const o = Level.addSpriteObject(sp.id, Number(x) || 0, Number(y) || 0, null);
          if (o && lvlData && Array.isArray(lvlData.objects)) {
            Level.data.objects = Level.data.objects.filter(it => it.id !== o.id);
            lvlData.objects.push(o);
          }
          return o;
        })();
        if (!obj) return this.createNullProxy();
        if (opts && typeof opts === 'object') {
          if (opts.name !== undefined && opts.name !== null) obj.name = String(opts.name);
          if (opts.w !== undefined && Number.isFinite(Number(opts.w))) obj.w = Math.max(1, Number(opts.w));
          if (opts.width !== undefined && Number.isFinite(Number(opts.width))) obj.w = Math.max(1, Number(opts.width));
          if (opts.h !== undefined && Number.isFinite(Number(opts.h))) obj.h = Math.max(1, Number(opts.h));
          if (opts.height !== undefined && Number.isFinite(Number(opts.height))) obj.h = Math.max(1, Number(opts.height));
          if (opts.rotation !== undefined && Number.isFinite(Number(opts.rotation))) obj.rotation = Number(opts.rotation);
          if (opts.layer !== undefined && Number.isFinite(Number(opts.layer))) obj.layer = Math.round(Number(opts.layer));
          if (opts.visible !== undefined) obj.visible = !!opts.visible;
          if (opts.opacity !== undefined && Number.isFinite(Number(opts.opacity))) obj.opacity = Math.max(0, Math.min(1, Number(opts.opacity)));
          if (opts.flipX !== undefined) obj.flipX = !!opts.flipX;
          if (opts.flipY !== undefined) obj.flipY = !!opts.flipY;
          if (opts.ignoreLighting !== undefined) obj.ignoreLighting = !!opts.ignoreLighting;
          if (opts.collisionMode !== undefined) Level.setCollisionMode(obj, opts.collisionMode);
          else if (opts.solid !== undefined) Level.setCollisionMode(obj, opts.solid ? 'simple' : 'none');
        }
        if (typeof Viewport !== 'undefined') {
          if (isCur) {
            Viewport.markDynamic?.(obj.id);
            Viewport.invalidateScene?.();
          } else {
            Viewport.invalidateLevelScene?.(scriptLevelId);
          }
        }
        return this.createObjectProxy(obj, scriptLevelId);
      },
      changeLevel: (lvlName, optsOrReturn = false, maybeOpts = null) => _doLevelTeleport(lvlName, optsOrReturn, maybeOpts),
      teleportToLevel: (lvlName, optsOrReturn = false, maybeOpts = null) => _doLevelTeleport(lvlName, optsOrReturn, maybeOpts)
    };
    const Workspace = new Proxy(workspaceBase, {
      get(target, prop, receiver) {
        if (typeof prop === 'symbol' || prop === 'then') return Reflect.get(target, prop, receiver);
        if (prop in target) return Reflect.get(target, prop, receiver);
        return target.find(String(prop));
      }
    });

    const _doLevelTeleport = (lvlName, optsOrReturn = false, maybeOpts = null) => {
      const optsRaw = (maybeOpts && typeof maybeOpts === 'object')
        ? (maybeOpts.__isLuaTable ? maybeOpts.__map : maybeOpts)
        : ((optsOrReturn && typeof optsOrReturn === 'object') ? (optsOrReturn.__isLuaTable ? optsOrReturn.__map : optsOrReturn) : null);
      const retLast = (typeof optsOrReturn === 'boolean')
        ? optsOrReturn
        : !!optsRaw?.returnToLastPos;
      if (optsRaw && (optsRaw.soloChallenge || optsRaw.soloConfirm || (optsRaw.solo && optsRaw.prompt && optsRaw.confirm !== false))) {
        if (typeof Coop !== 'undefined' && typeof Coop.requestSoloLevel === 'function') {
          return Coop.requestSoloLevel(lvlName, optsRaw.prompt || null, optsRaw);
        }
      }
      const isParallel = !!(optsRaw && (
        optsRaw.queue === false ||
        optsRaw.group === false ||
        optsRaw.independent === true ||
        optsRaw.parallel === true ||
        optsRaw.solo === true
      ));
      if (typeof Coop !== 'undefined' && Coop.active) {
        const ctxPid = Coop.getContextPlayerId();
        if ((isParallel || Coop.isSoloTrialRunner?.(ctxPid) || Coop.arePlayersOnDifferentLevels?.()) && typeof Coop.teleportPlayerToLevel === 'function') {
          return Coop.teleportPlayerToLevel(ctxPid, lvlName, retLast);
        }
        if (optsRaw && (optsRaw.group || optsRaw.prompt || optsRaw.queue === true)) {
          return Coop.requestLevelTeleport(lvlName, optsRaw.prompt || null, { ...optsRaw, returnToLastPos: retLast });
        }
      }
      return Viewport.startLevelTransition(lvlName, retLast);
    };
    const teleportToLevel = _doLevelTeleport;
    const changeLevel = _doLevelTeleport;

    const CoopAPI = {
      isActive: () => typeof Coop !== 'undefined' && Coop.isActive(),
      isHost: () => typeof Coop === 'undefined' || Coop.isHost(),
      getPlayerCount: () => typeof Coop !== 'undefined' ? Coop.getPlayerCount() : 1,
      getLocalPlayerId: () => typeof Coop !== 'undefined' ? Coop.getLocalPlayerId() : 'host',
      onPlayerLeave: (fn) => { if (typeof Coop !== 'undefined') Coop.onPlayerLeave(fn); },
      onPlayerJoin: (fn) => { if (typeof Coop !== 'undefined') Coop.onPlayerJoin(fn); },
      registerKeyItem: (itemId, promptOrOpts, playerOrOpts) => { if (typeof Coop !== 'undefined') Coop.registerKeyItem(itemId, promptOrOpts, playerOrOpts); },
      consumeKeyItem: (itemId) => { if (typeof Coop !== 'undefined') Coop.consumeKeyItem(itemId); },
      lockPrompt: (promptOrObj, player) => {
        if (typeof Coop !== 'undefined') Coop.lockPrompt(Coop._promptIdOf(promptOrObj), player);
      },
      unlockPrompt: (promptOrObj, player) => {
        if (typeof Coop !== 'undefined') Coop.unlockPrompt(Coop._promptIdOf(promptOrObj), player);
      },
      requestSoloLevel: (lvlName, promptOrObj = null, opts = null) => {
        const rawOpts = (opts && opts.__isLuaTable) ? opts.__map : opts;
        if (typeof Coop !== 'undefined' && typeof Coop.requestSoloLevel === 'function') {
          return Coop.requestSoloLevel(lvlName, promptOrObj, rawOpts || {});
        }
        return Viewport.startLevelTransition(lvlName, !!rawOpts?.returnToLastPos);
      },
      requestSoloChallenge: (lvlName, promptOrObj = null, opts = null) => CoopAPI.requestSoloLevel(lvlName, promptOrObj, opts),
      stopSpectating: (player = null) => (typeof Coop !== 'undefined' && Coop.stopSpectating) ? Coop.stopSpectating(player) : false,
      isSpectating: (player = null) => (typeof Coop !== 'undefined' && Coop.isSpectating) ? Coop.isSpectating(player) : false,
      requestLevelTeleport: (lvlName, promptOrObj, opts) => {
        const rawOpts = (opts && opts.__isLuaTable) ? opts.__map : opts;
        const o = (rawOpts && typeof rawOpts === 'object') ? { ...rawOpts } : {};
        if (o.prompts && o.prompts.__isLuaTable) {
          o.prompts = o.prompts.__seq?.length ? o.prompts.__seq : Object.values(o.prompts.__map || {});
        }
        const promptsArg = (promptOrObj && promptOrObj.__isLuaTable)
          ? (promptOrObj.__seq?.length ? promptOrObj.__seq : Object.values(promptOrObj.__map || {}))
          : promptOrObj;
        if (typeof Coop !== 'undefined') return Coop.requestLevelTeleport(lvlName, promptsArg, o);
        if (o.trainCrash || o.mode === 'trainCrash') return Viewport.startTrainCrash({ targetedLevel: lvlName });
        return Viewport.startLevelTransition(lvlName, !!o.returnToLastPos);
      }
    };
    const NetAPI = CoopAPI;

    const startPipesMinigame = (count = 3, sec = 60) => this.startPipesMinigame(count, sec);
    const activateValve = pipeNum => this.activateValve(pipeNum);
    const stopPipesMinigame = () => this.stopPipesMinigame();
    const isPipesMinigameActive = () => this.isPipesMinigameActive();
    const PipesMinigameCompleted = makeSignal(this.pipesMinigame.onCompleted);
    const PipesMinigameFailed = makeSignal(this.pipesMinigame.onFailed);
    const PipesMinigame = {
      start: startPipesMinigame,
      activateValve,
      stop: stopPipesMinigame,
      isActive: isPipesMinigameActive,
      completed: PipesMinigameCompleted,
      failed: PipesMinigameFailed
    };

    const defaultTerminalKey = (() => {
      if (parentObj) {
        if ((parentObj.type === 'prompt' || parentObj.type === 'teleportPoint') && parentObj.parent && typeof Level !== 'undefined') {
          const grand = Level.getObject(parentObj.parent);
          if (grand && grand.type !== 'folder') return grand.id;
        }
        return parentObj.id;
      }
      return scriptObj.id;
    })();
    const startRetroMinigame = (targetOrOpts, maybeOpts) => {
      const ctxPid = (typeof Coop !== 'undefined' && Coop.active) ? (Coop.getContextPlayerId ? Coop.getContextPlayerId() : (Coop._contextPlayerId || Coop.activePlayerId || null)) : null;
      return this._wrapPromiseWithCoopContext(this.startRetroMinigame(targetOrOpts, maybeOpts, defaultTerminalKey), ctxPid);
    };
    const startTerminalMinigame = startRetroMinigame;
    const stopRetroMinigame = () => this.stopRetroMinigame();
    const isRetroMinigameActive = () => this.isRetroMinigameActive();
    const setRetroMinigameLevel = (targetOrOpts, maybeOpts) => this.setRetroMinigameLevel(targetOrOpts, maybeOpts, defaultTerminalKey);
    const RetroMinigameCompleted = makeSignal(this.retroMinigame.onCompleted);
    const RetroMinigameFailed = makeSignal(this.retroMinigame.onFailed);
    const addRetroPizzaCb = (cb) => {
      if (typeof cb !== 'function') return () => {};
      if (!Array.isArray(this.retroMinigame.onPizzaCollected)) this.retroMinigame.onPizzaCollected = [];
      this.retroMinigame.onPizzaCollected.push(cb);
      return () => {
        const arr = this.retroMinigame.onPizzaCollected;
        const idx = arr.indexOf(cb);
        if (idx >= 0) arr.splice(idx, 1);
      };
    };
    const addRetroLevelWinCb = (cb) => {
      if (typeof cb !== 'function') return () => {};
      if (!Array.isArray(this.retroMinigame.onLevelComplete)) this.retroMinigame.onLevelComplete = [];
      this.retroMinigame.onLevelComplete.push(cb);
      return () => {
        const arr = this.retroMinigame.onLevelComplete;
        const idx = arr.indexOf(cb);
        if (idx >= 0) arr.splice(idx, 1);
      };
    };
    const addCoalEndingCb = (kind, cb) => {
      if (typeof cb !== 'function') return () => {};
      if (!this.coalEndings) this.coalEndings = { onRelease: [], onTrue: [] };
      const key = (kind === 'true') ? 'onTrue' : 'onRelease';
      if (!Array.isArray(this.coalEndings[key])) this.coalEndings[key] = [];
      this.coalEndings[key].push(cb);
      return () => {
        const arr = this.coalEndings[key];
        const idx = arr.indexOf(cb);
        if (idx >= 0) arr.splice(idx, 1);
      };
    };
    const RetroMinigame = {
      start: startRetroMinigame,
      open: startRetroMinigame,
      play: startRetroMinigame,
      stop: stopRetroMinigame,
      isActive: isRetroMinigameActive,
      setLevel: setRetroMinigameLevel,
      getLevel: target => this.getRetroMinigameLevel(target, defaultTerminalKey),
      isCompleted: target => this.getRetroMinigameLevel(target, defaultTerminalKey).isCompleted,
      reset: target => this.resetRetroTerminalProgress(target, defaultTerminalKey),
      completed: RetroMinigameCompleted,
      failed: RetroMinigameFailed,
      onPizzaCollected: addRetroPizzaCb,
      onLevelComplete: addRetroLevelWinCb
    };
    const TerminalMinigame = RetroMinigame;

    const startGeneratorMinigame = (a1, a2, a3) => {
      const ctxPid = (typeof Coop !== 'undefined' && Coop.active) ? (Coop.getContextPlayerId ? Coop.getContextPlayerId() : (Coop._contextPlayerId || Coop.activePlayerId || null)) : null;
      return this._wrapPromiseWithCoopContext(this.startGeneratorMinigame(a1, a2, a3, defaultTerminalKey), ctxPid);
    };
    const openGeneratorWidget = startGeneratorMinigame;
    const stopGeneratorMinigame = () => this.stopGeneratorMinigame();
    const isGeneratorMinigameActive = () => this.isGeneratorMinigameActive();
    const setGeneratorRequirements = (a1, a2, a3) => this.setGeneratorRequirements(a1, a2, a3, defaultTerminalKey);
    const GeneratorMinigameCompleted = makeSignal(this.generatorMinigame.onCompleted);
    const GeneratorMinigameFailed = makeSignal(this.generatorMinigame.onFailed);
    const GeneratorMinigame = {
      start: startGeneratorMinigame,
      open: startGeneratorMinigame,
      stop: stopGeneratorMinigame,
      isActive: isGeneratorMinigameActive,
      setRequirements: setGeneratorRequirements,
      setRequirement: setGeneratorRequirements,
      configure: setGeneratorRequirements,
      getRequirements: target => {
        const p = this.getGeneratorProgress(target, defaultTerminalKey);
        return { items: p.requiredItems, requiredItems: p.requiredItems };
      },
      getProgress: target => this.getGeneratorProgress(target, defaultTerminalKey),
      getInstalledCount: target => this.getGeneratorProgress(target, defaultTerminalKey).installedCount,
      isCompleted: target => this.getGeneratorProgress(target, defaultTerminalKey).isCompleted,
      resetProgress: target => this.resetGeneratorProgress(target, defaultTerminalKey),
      completed: GeneratorMinigameCompleted,
      failed: GeneratorMinigameFailed
    };
    const GeneratorWidget = GeneratorMinigame;

    const LuaTableLib = {
      insert: (t, posOrVal, maybeVal) => {
        if (!t) return;
        const hasPos = maybeVal !== undefined;
        const val = hasPos ? maybeVal : posOrVal;
        if (t.__isLuaTable) {
          const seq = t.__seq;
          if (hasPos) {
            const idx = Math.max(0, Math.min(seq.length, (parseInt(posOrVal, 10) || 1) - 1));
            seq.splice(idx, 0, val);
          } else {
            seq.push(val);
          }
          return;
        }
        if (Array.isArray(t)) {
          if (hasPos) t.splice(Math.max(0, (parseInt(posOrVal, 10) || 1) - 1), 0, val);
          else t.push(val);
        }
      },
      remove: (t, pos) => {
        if (!t) return null;
        if (t.__isLuaTable) {
          const seq = t.__seq;
          if (!seq.length) return null;
          if (pos === undefined) return seq.pop();
          const idx = (parseInt(pos, 10) || 1) - 1;
          if (idx < 0 || idx >= seq.length) return null;
          return seq.splice(idx, 1)[0];
        }
        if (Array.isArray(t)) {
          if (pos === undefined) return t.pop();
          const idx = (parseInt(pos, 10) || 1) - 1;
          return (idx >= 0 && idx < t.length) ? t.splice(idx, 1)[0] : null;
        }
        return null;
      },
      concat: (t, sep = '', i = 1, j) => {
        const arr = t?.__isLuaTable ? t.__seq : (Array.isArray(t) ? t : []);
        const sIdx = Math.max(0, (parseInt(i, 10) || 1) - 1);
        const eIdx = j !== undefined ? Math.min(arr.length - 1, (parseInt(j, 10) || arr.length) - 1) : arr.length - 1;
        const out = [];
        for (let k = sIdx; k <= eIdx; k++) out.push(String(arr[k] ?? ''));
        return out.join(String(sep ?? ''));
      },
      sort: (t, cmp) => {
        const arr = t?.__isLuaTable ? t.__seq : (Array.isArray(t) ? t : null);
        if (!arr) return;
        if (typeof cmp === 'function') arr.sort((a, b) => (cmp(a, b) ? -1 : 1));
        else arr.sort((a, b) => (a < b ? -1 : (a > b ? 1 : 0)));
      },
      find: (t, val, init = 1) => {
        const arr = t?.__isLuaTable ? t.__seq : (Array.isArray(t) ? t : []);
        const start = Math.max(0, (parseInt(init, 10) || 1) - 1);
        for (let k = start; k < arr.length; k++) {
          if (arr[k] === val) return k + 1;
        }
        return null;
      },
      clear: t => {
        if (!t) return;
        if (t.__isLuaTable) {
          t.__seq.length = 0;
          for (const k of Object.keys(t.__map)) delete t.__map[k];
        } else if (Array.isArray(t)) {
          t.length = 0;
        }
      }
    };

    const LuaMathLib = {
      pi: Math.PI,
      huge: Infinity,
      abs: Math.abs,
      floor: Math.floor,
      ceil: Math.ceil,
      round: Math.round,
      min: Math.min,
      max: Math.max,
      sqrt: Math.sqrt,
      pow: Math.pow,
      sin: Math.sin,
      cos: Math.cos,
      tan: Math.tan,
      asin: Math.asin,
      acos: Math.acos,
      atan: Math.atan,
      atan2: Math.atan2,
      exp: Math.exp,
      log: Math.log,
      clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
      random: (m, n) => {
        if (m === undefined) return Math.random();
        if (n === undefined) {
          const hi = Math.floor(Number(m));
          return hi >= 1 ? Math.floor(Math.random() * hi) + 1 : 1;
        }
        const lo = Math.floor(Number(m)), hi = Math.floor(Number(n));
        if (hi < lo) return lo;
        return Math.floor(Math.random() * (hi - lo + 1)) + lo;
      }
    };

    const tonumber = v => { const x = Number(v); return Number.isFinite(x) ? x : null; };
    const tostring = v => String(v ?? 'nil');
    const luaType = v => {
      if (v === null || v === undefined) return 'nil';
      if (typeof v === 'boolean') return 'boolean';
      if (typeof v === 'number') return 'number';
      if (typeof v === 'string') return 'string';
      if (typeof v === 'function') return 'function';
      return 'table';
    };

    const startTrainCrash = (optsOrLvl) => {
      const unwrapped = (optsOrLvl && optsOrLvl.__isLuaTable) ? optsOrLvl.__map : optsOrLvl;
      const ctxPid = (typeof Coop !== 'undefined' && Coop.active) ? (Coop.getContextPlayerId ? Coop.getContextPlayerId() : (Coop._contextPlayerId || Coop.activePlayerId || null)) : null;
      if (unwrapped && typeof unwrapped === 'object' && (unwrapped.prompts || unwrapped.prompt) && typeof Coop !== 'undefined') {
        const targetLvl = unwrapped.targetedLevel || unwrapped.targetLevel || unwrapped.level || unwrapped.target || null;
        if (targetLvl) {
          const queueOpts = { ...unwrapped, trainCrash: true, timeout: unwrapped.timeout ?? 120 };
          return Coop.requestLevelTeleport(targetLvl, unwrapped.prompts || unwrapped.prompt, queueOpts);
        }
      }
      if (typeof Viewport !== 'undefined' && typeof Viewport.startTrainCrash === 'function') {
        return this._wrapPromiseWithCoopContext(Viewport.startTrainCrash(unwrapped), ctxPid);
      }
      return false;
    };
    const startTrainCrashEvent = startTrainCrash;
    const stopTrainCrash = () => {
      if (typeof Viewport !== 'undefined' && typeof Viewport.stopTrainCrash === 'function') {
        Viewport.stopTrainCrash();
      }
    };
    const isTrainCrashActive = () => (typeof Viewport !== 'undefined' && !!Viewport.trainCrash?.active);
    const TrainCrash = {
      start: startTrainCrash,
      stop: stopTrainCrash,
      isActive: isTrainCrashActive
    };
    const Events = {
      startTrainCrash,
      trainCrash: startTrainCrash,
      stopTrainCrash,
      isTrainCrashActive,
      pipes: PipesMinigame,
      terminal: RetroMinigame,
      generator: GeneratorMinigame
    };

    const stateBase = {
      get: (key, defVal = null) => {
        const k = String(key);
        return Object.prototype.hasOwnProperty.call(this._playtestEnv, k) ? this._playtestEnv[k] : defVal;
      },
      set: (key, val) => { this._playtestEnv[String(key)] = val; return val; },
      has: key => Object.prototype.hasOwnProperty.call(this._playtestEnv, String(key)),
      delete: key => { delete this._playtestEnv[String(key)]; },
      toggle: key => {
        const k = String(key);
        this._playtestEnv[k] = !this._playtestEnv[k];
        return this._playtestEnv[k];
      },
      inc: (key, delta = 1) => {
        const k = String(key);
        const next = (Number(this._playtestEnv[k]) || 0) + (Number(delta) || 0);
        this._playtestEnv[k] = next;
        return next;
      },
      clear: () => { this._playtestEnv = Object.create(null); }
    };
    const State = new Proxy(stateBase, {
      get: (target, prop, receiver) => {
        if (typeof prop === 'symbol' || prop in target) return Reflect.get(target, prop, receiver);
        const k = String(prop);
        return Object.prototype.hasOwnProperty.call(this._playtestEnv, k) ? this._playtestEnv[k] : null;
      },
      set: (_target, prop, value) => {
        if (typeof prop === 'symbol') return false;
        this._playtestEnv[String(prop)] = value;
        return true;
      }
    });
    const Globals = State;
    const LevelState = State;

    const CoalEvent = {
      startAwakening: (opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.startAwakening(opts) : false),
      createChase: (coalRef, opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.createChase(coalRef, opts) : null),
      startBossFight: (opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.startBossFight(opts) : false),
      showChoice: (opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.showChoice(opts) : false),
      showEnding: (opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.showEnding(opts) : false),
      startTrueEnding: (opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.startTrueEnding(opts) : false),
      playEndingSequence: (opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.playEndingSequence(opts) : false),
      openDoor: (ref, opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.openDoor(ref, opts) : false),
      closeDoor: (ref, opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.closeDoor(ref, opts) : false),
      setDoorSound: (opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.setDoorSound(opts) : false),
      onDoorOpen: (fn, filter) => (typeof CoalEvents !== 'undefined' ? CoalEvents.onDoorOpen(fn, filter) : (() => {})),
      onDoorClose: (fn, filter) => (typeof CoalEvents !== 'undefined' ? CoalEvents.onDoorClose(fn, filter) : (() => {})),
      isDoorOpen: (ref) => (typeof CoalEvents !== 'undefined' ? CoalEvents.isDoorOpen(ref) : false),
      waitForDoor: (ref, open) => (typeof CoalEvents !== 'undefined' ? CoalEvents.waitForDoor(ref, open) : Promise.resolve(null)),
      watchDoor: (ref, opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.watchDoor(ref, opts) : false),
      tremble: (ref, opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.tremble(ref, opts) : null),
      flash: (color, fromA, toA, dur, ease) => (typeof CoalEvents !== 'undefined' ? CoalEvents.flash(color, fromA, toA, dur, ease) : Promise.resolve()),
      setBars: (enabled, dur) => (typeof CoalEvents !== 'undefined' ? CoalEvents.setBars(enabled, dur) : undefined),
      emitSoot: (a, b, c, d) => (typeof CoalEvents !== 'undefined' ? CoalEvents.emitSoot(a, b, c, d) : undefined),
      onReleaseEnding: (cb) => addCoalEndingCb('release', cb),
      onTrueEnding: (cb) => addCoalEndingCb('true', cb),
      reset: () => (typeof CoalEvents !== 'undefined' ? CoalEvents.reset() : undefined)
    };
    const Bubble = {
      show: (target, text, opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.showBubble(target, text, opts) : false),
      showRandom: (target, phrases, opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.showRandomBubble(target, phrases, opts) : ''),
      hide: (target) => (typeof CoalEvents !== 'undefined' ? CoalEvents.hideBubble(target) : false),
      clear: () => (typeof CoalEvents !== 'undefined' ? CoalEvents.clearBubbles() : undefined)
    };
    const Cinematic = {
      setBars: (enabled, dur) => (typeof CoalEvents !== 'undefined' ? CoalEvents.setBars(enabled, dur) : undefined),
      flash: (color, fromA, toA, dur, ease) => (typeof CoalEvents !== 'undefined' ? CoalEvents.flash(color, fromA, toA, dur, ease) : Promise.resolve()),
      tremble: (ref, opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.tremble(ref, opts) : null),
      openDoor: (ref, opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.openDoor(ref, opts) : false),
      closeDoor: (ref, opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.closeDoor(ref, opts) : false),
      setDoorSound: (opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.setDoorSound(opts) : false),
      onDoorOpen: (fn, filter) => (typeof CoalEvents !== 'undefined' ? CoalEvents.onDoorOpen(fn, filter) : (() => {})),
      onDoorClose: (fn, filter) => (typeof CoalEvents !== 'undefined' ? CoalEvents.onDoorClose(fn, filter) : (() => {})),
      waitForDoor: (ref, open) => (typeof CoalEvents !== 'undefined' ? CoalEvents.waitForDoor(ref, open) : Promise.resolve(null)),
      watchDoor: (ref, opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.watchDoor(ref, opts) : false),
      startTrueEnding: (opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.startTrueEnding(opts) : false),
      playEndingSequence: (opts) => (typeof CoalEvents !== 'undefined' ? CoalEvents.playEndingSequence(opts) : false),
      emitSoot: (a, b, c, d) => (typeof CoalEvents !== 'undefined' ? CoalEvents.emitSoot(a, b, c, d) : undefined)
    };
    const Stats = {
      getTime: () => Math.max(0, (Date.now() - ((this.runStats && this.runStats.startedAt) || Date.now())) / 1000),
      getTimeFormatted: () => {
        const total = Math.max(0, Math.floor((Date.now() - ((this.runStats && this.runStats.startedAt) || Date.now())) / 1000));
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        const s = total % 60;
        const mm = String(m).padStart(2, '0');
        const ss = String(s).padStart(2, '0');
        return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
      },
      getInteractions: () => (this.runStats ? Math.round(this.runStats.interactions || 0) : 0),
      addInteraction: (delta = 1) => {
        if (!this.runStats) this.runStats = { startedAt: Date.now(), interactions: 0 };
        this.runStats.interactions = Math.max(0, (this.runStats.interactions || 0) + (Number(delta) || 1));
        return this.runStats.interactions;
      }
    };

    const AchievementsAPI = {
      award: (id, playerRef) => (typeof GameAchievements !== 'undefined' ? GameAchievements.award(id, playerRef) : false),
      grant: (id, playerRef) => (typeof GameAchievements !== 'undefined' ? GameAchievements.award(id, playerRef) : false),
      awardAll: (id) => (typeof GameAchievements !== 'undefined' ? GameAchievements.awardAll(id) : false),
      grantAll: (id) => (typeof GameAchievements !== 'undefined' ? GameAchievements.awardAll(id) : false),
      has: (id, playerRef) => (typeof GameAchievements !== 'undefined' ? GameAchievements.has(id, playerRef) : false),
      reset: (playerRef) => (typeof GameAchievements !== 'undefined' ? GameAchievements.reset(playerRef) : false),
      getAll: () => (typeof GameAchievements !== 'undefined' ? this.createLuaTable(GameAchievements.getAll().map((a, i) => [i + 1, this.createLuaTable(Object.entries(a))])) : this.createLuaTable([])),
      onPizzaCollected: (cb) => addRetroPizzaCb(cb),
      onMinigameLevelComplete: (levelOrCb, maybeCb) => {
        if (typeof levelOrCb === 'function') return addRetroLevelWinCb(levelOrCb);
        if (typeof maybeCb !== 'function') return () => {};
        const wanted = String(levelOrCb ?? '').trim().toLowerCase();
        const wantedNum = Number(levelOrCb);
        return addRetroLevelWinCb((playerArg, stageIdx, levelId, levelName) => {
          const matchNum = Number.isFinite(wantedNum) && wantedNum > 0 && Number(stageIdx) === wantedNum;
          const matchId = wanted && String(levelId || '').trim().toLowerCase() === wanted;
          const matchName = wanted && String(levelName || '').trim().toLowerCase() === wanted;
          if (matchNum || matchId || matchName) maybeCb(playerArg, stageIdx, levelId, levelName);
        });
      },
      onReleaseEnding: (cb) => addCoalEndingCb('release', cb),
      onTrueEnding: (cb) => addCoalEndingCb('true', cb)
    };

    const __luaTable = entries => this.createLuaTable(entries);
    const __luaLen = val => this.luaLen(val);
    const __ipairs = tbl => this.luaIpairs(tbl);
    const __pairs = tbl => this.luaPairs(tbl);

    const __lv = this._getScriptLocals(scriptObj.id);
    const __isRuntimeRef = v => {
      if (typeof v === 'function') return true;
      if (v && typeof v === 'object') {
        if (v.__isLuaTable || Array.isArray(v)) return false;
        return true;
      }
      return false;
    };
    const __initLocal = (name, initFn, hasInit = true) => {
      if (!Object.prototype.hasOwnProperty.call(__lv, name)) {
        const val = hasInit && typeof initFn === 'function' ? initFn() : undefined;
        __lv[name] = val;
        return val;
      }
      if (!hasInit || typeof initFn !== 'function') return __lv[name];
      if (__isRuntimeRef(__lv[name])) {
        const fresh = initFn();
        __lv[name] = fresh;
        return fresh;
      }
      return __lv[name];
    };
    const __initLocalAsync = async (name, initFn) => {
      if (!Object.prototype.hasOwnProperty.call(__lv, name) || __isRuntimeRef(__lv[name])) {
        const val = typeof initFn === 'function' ? await initFn() : undefined;
        __lv[name] = val;
        return val;
      }
      return __lv[name];
    };
    const __lvProxy = new Proxy(__lv, {
      has: (t, p) => typeof p !== 'symbol' && Object.prototype.hasOwnProperty.call(t, p),
      get: (t, p) => t[p],
      set: (t, p, v) => { t[p] = v; return true; }
    });
    const RESERVED_SCOPE = this._reservedScriptNames || (this._reservedScriptNames = new Set([
      '__envProxy', '__lvProxy', '__initLocal', '__initLocalAsync',
      'script', 'UI', 'Inventory', 'Audio', 'Workspace', 'ScriptEngine', 'Thought',
      'Player', 'RunService', 'Input', 'spawn', 'delay',
      '_print', '_warn', 'State', 'Globals', 'LevelState',
      'Events', 'TrainCrash', 'startTrainCrash', 'startTrainCrashEvent',
      'showProgressBar', 'hideProgressBar', 'addItem', 'hasItem', 'removeItem', 'playSound', 'findObject',
      'teleportToLevel', 'changeLevel', 'showThought', 'hideThought', 'equip', 'unequip', 'VFX',
      'Camera', 'shakeCamera', 'stopCameraShake', 'TweakGroups', 'TweakGroup',
      'startPipesMinigame', 'activateValve', 'stopPipesMinigame', 'isPipesMinigameActive',
      'PipesMinigameCompleted', 'PipesMinigameFailed', 'PipesMinigame',
      'startRetroMinigame', 'startTerminalMinigame', 'stopRetroMinigame', 'isRetroMinigameActive',
      'setRetroMinigameLevel', 'RetroMinigameCompleted', 'RetroMinigameFailed', 'RetroMinigame', 'TerminalMinigame',
      'startGeneratorMinigame', 'openGeneratorWidget', 'stopGeneratorMinigame', 'isGeneratorMinigameActive',
      'setGeneratorRequirements', 'GeneratorMinigameCompleted', 'GeneratorMinigameFailed', 'GeneratorMinigame', 'GeneratorWidget',
      'CoalEvent', 'CoalEvents', 'Stats', 'Cinematic', 'Bubble', 'Coop', 'Net', 'Achievements', 'Soundtracks',
      '__luaTable', '__luaLen', '__ipairs', '__pairs', 'ipairs', 'pairs',
      'table', 'math', 'tonumber', 'tostring', 'type',
      'arguments', 'this', 'eval', 'undefined', 'NaN', 'Infinity', 'isNaN', 'isFinite', 'parseInt', 'parseFloat',
      'Math', 'Number', 'String', 'Boolean', 'Array', 'Object', 'JSON', 'Promise', 'Error', 'RegExp', 'Date', 'Map', 'Set',
      'WeakMap', 'WeakSet', 'Symbol', 'Reflect', 'Proxy', 'console', 'setTimeout', 'clearTimeout', 'performance',
      'Level', 'Viewport', 'FX', 'GameUI', 'ItemDefs', 'PipesMinigameHUD', 'RetroMinigameUI', 'GeneratorMinigameUI'
    ]));
    const envTarget = this._playtestEnv;
    const __envProxy = new Proxy(envTarget, {
      has: (t, p) => {
        if (typeof p === 'symbol' || RESERVED_SCOPE.has(p)) return false;
        if (Object.prototype.hasOwnProperty.call(t, p)) return true;
        if (typeof globalThis[p] !== 'undefined') return false;
        return true;
      },
      get: (t, p) => (Object.prototype.hasOwnProperty.call(t, p) ? t[p] : undefined),
      set: (t, p, v) => { t[p] = v; return true; }
    });

    try {
      let runner = this._fnCache.get(rawSource);
      if (!runner) {
        const js = this._rewriteTopLevelLocals(this.transpile(rawSource));
        runner = new Function(
          '__envProxy', '__lvProxy', '__initLocal', '__initLocalAsync',
          'script', 'UI', 'Inventory', 'Audio', 'Workspace', 'ScriptEngine', 'Thought',
          'Player', 'RunService', 'Input', 'spawn', 'delay',
          '_print', '_warn', 'State', 'Globals', 'LevelState',
          'Events', 'TrainCrash', 'startTrainCrash', 'startTrainCrashEvent',
          'showProgressBar', 'hideProgressBar', 'addItem', 'hasItem', 'removeItem', 'playSound', 'findObject',
          'teleportToLevel', 'changeLevel', 'showThought', 'hideThought', 'equip', 'unequip', 'VFX',
          'Camera', 'shakeCamera', 'stopCameraShake', 'TweakGroups', 'TweakGroup',
          'startPipesMinigame', 'activateValve', 'stopPipesMinigame', 'isPipesMinigameActive',
          'PipesMinigameCompleted', 'PipesMinigameFailed', 'PipesMinigame',
          'startRetroMinigame', 'startTerminalMinigame', 'stopRetroMinigame', 'isRetroMinigameActive',
          'setRetroMinigameLevel', 'RetroMinigameCompleted', 'RetroMinigameFailed', 'RetroMinigame', 'TerminalMinigame',
          'startGeneratorMinigame', 'openGeneratorWidget', 'stopGeneratorMinigame', 'isGeneratorMinigameActive',
          'setGeneratorRequirements', 'GeneratorMinigameCompleted', 'GeneratorMinigameFailed', 'GeneratorMinigame', 'GeneratorWidget',
          'CoalEvent', 'Stats', 'Cinematic', 'Bubble', 'Coop', 'Net', 'Achievements', 'Soundtracks',
          '__luaTable', '__luaLen', '__ipairs', '__pairs', 'ipairs', 'pairs',
          'table', 'math', 'tonumber', 'tostring', 'type',
          `return (async () => { try { with (__envProxy) { with (__lvProxy) {\n${js}\n} } } catch(err) { ScriptEngine.log(err.message, "error", script.name); } })();`
        );
        if (this._fnCache.size >= 200) this._fnCache.clear();
        this._fnCache.set(rawSource, runner);
      }
      runner(
        __envProxy, __lvProxy, __initLocal, __initLocalAsync,
        scriptProxy, UI, Inventory, AudioAPI, Workspace, this, Thought,
        Player, RunService, Input, spawn, delay,
        _print, _warn, State, Globals, LevelState,
        Events, TrainCrash, startTrainCrash, startTrainCrashEvent,
        UI.showProgressBar, UI.hideProgressBar, Inventory.addItem, Inventory.hasItem, Inventory.removeItem, AudioAPI.play, Workspace.find,
        teleportToLevel, changeLevel, Thought.show, Thought.hide, Inventory.equip, Inventory.unequip, VFXAPI,
        Camera, shakeCamera, stopCameraShake, TweakGroups, TweakGroup,
        startPipesMinigame, activateValve, stopPipesMinigame, isPipesMinigameActive,
        PipesMinigameCompleted, PipesMinigameFailed, PipesMinigame,
        startRetroMinigame, startTerminalMinigame, stopRetroMinigame, isRetroMinigameActive,
        setRetroMinigameLevel, RetroMinigameCompleted, RetroMinigameFailed, RetroMinigame, TerminalMinigame,
        startGeneratorMinigame, openGeneratorWidget, stopGeneratorMinigame, isGeneratorMinigameActive,
        setGeneratorRequirements, GeneratorMinigameCompleted, GeneratorMinigameFailed, GeneratorMinigame, GeneratorWidget,
        CoalEvent, Stats, Cinematic, Bubble, CoopAPI, NetAPI, AchievementsAPI, SoundtracksAPI,
        __luaTable, __luaLen, __ipairs, __pairs, __ipairs, __pairs,
        LuaTableLib, LuaMathLib, tonumber, tostring, luaType
      );
    } catch (err) {
      this.log(`Syntax Error: ${err.message}`, 'error', srcName);
    }
  },

  updateShakes() {
    if (this.shakingObjects.size === 0) return;
    const now = performance.now();
    this.shakingObjects.forEach((val, id) => { if (now > val.until) this.shakingObjects.delete(id); });
  },

  getShakeOffset(id) {
    if (this.shakingObjects.size === 0) return { x: 0, y: 0 };
    const s = this.shakingObjects.get(id);
    return s ? { x: (Math.random() - 0.5) * 2 * s.intensity, y: (Math.random() - 0.5) * 2 * s.intensity } : { x: 0, y: 0 };
  }
};