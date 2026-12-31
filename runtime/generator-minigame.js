// generator-minigame.js
// Виджет починки генератора (3 слота, зависимые замочки, подтверждение «Готово» / откат «Отмена»)

(function () {
  const normName = (v) => String(v ?? '').trim().toLowerCase();

  // Компактные SVG-иконки вместо эмодзи
  const SVG_LOCK_CLOSED = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" stroke-width="1.4"/><path d="M5.2 7V5.1a2.8 2.8 0 0 1 5.6 0V7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="8" cy="10.4" r="1" fill="currentColor"/></svg>`;
  const SVG_LOCK_SM = `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" stroke="currentColor" stroke-width="1.5"/><path d="M5.2 7V5.1a2.8 2.8 0 0 1 5.6 0V7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;
  const SVG_CHECK = `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.2 8.4L6.4 11.6L12.8 4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

  const GenSFX = {
    ctx: null,
    _getCtx() {
      try {
        if (!this.ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) this.ctx = new AC();
        }
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return this.ctx;
      } catch (_) {
        return null;
      }
    },
    tone(freq, dur, type = 'triangle', vol = 0.08, slideTo = null) {
      const ctx = this._getCtx();
      if (!ctx) return;
      try {
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + dur);
        g.gain.setValueAtTime(vol, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      } catch (_) {}
    },
    pickup() { this.tone(360, 0.045, 'triangle', 0.06, 480); },
    place() {
      this.tone(240, 0.06, 'square', 0.055, 420);
      setTimeout(() => this.tone(540, 0.07, 'triangle', 0.065), 35);
    },
    unlock() {
      setTimeout(() => {
        this.tone(480, 0.045, 'triangle', 0.05, 680);
        setTimeout(() => this.tone(740, 0.06, 'triangle', 0.05), 45);
      }, 70);
    },
    reject() {
      this.tone(175, 0.09, 'sawtooth', 0.065, 115);
      setTimeout(() => this.tone(125, 0.1, 'sawtooth', 0.055, 90), 55);
    },
    remove() { this.tone(340, 0.055, 'triangle', 0.055, 220); },
    cancel() { this.tone(260, 0.07, 'triangle', 0.06, 170); },
    done(complete) {
      if (complete) {
        [440, 554, 659, 880].forEach((f, i) => setTimeout(() => this.tone(f, i === 3 ? 0.16 : 0.07, 'triangle', 0.075), i * 55));
      } else {
        this.tone(420, 0.06, 'triangle', 0.06, 560);
      }
    }
  };

  function getItemDef(item) {
    if (!item || !item.itemId || typeof Level === 'undefined') return null;
    return Level.data?.items?.[item.itemId] || null;
  }

  function findItemDefByKey(reqName) {
    const key = String(reqName ?? '').trim();
    if (!key || typeof Level === 'undefined' || !Level.data?.items) return null;
    const all = Level.data.items;
    if (all[key]) return all[key];
    const low = key.toLowerCase();
    return Object.values(all).find(d => d && (
      normName(d.id) === low ||
      normName(d.name) === low ||
      normName(d.displayName) === low
    )) || null;
  }

  function getItemDisplayLabel(item) {
    if (!item) return '';
    const def = getItemDef(item);
    if (def) {
      const disp = String(def.displayName || '').trim();
      if (disp) return disp;
      if (def.name) return def.name;
    }
    const own = String(item.displayName || '').trim();
    if (own) return own;
    return String(item.name || item.id || 'Предмет');
  }

  function getRequiredDisplayLabel(reqName) {
    const raw = String(reqName ?? '').trim() || 'Деталь';
    const def = findItemDefByKey(raw);
    if (def) {
      const disp = String(def.displayName || '').trim();
      if (disp) return disp;
      if (def.name) return def.name;
    }
    return raw;
  }

  function itemMatchesRequirement(item, reqName) {
    const target = normName(reqName);
    if (!item || !target) return false;
    const def = getItemDef(item);
    const reqDef = findItemDefByKey(reqName);
    const candidates = [
      item.id,
      item.name,
      item.displayName,
      item.itemId,
      def?.id,
      def?.name,
      def?.displayName
    ];
    for (let i = 0; i < candidates.length; i++) {
      if (normName(candidates[i]) === target) return true;
    }
    if (reqDef && item.itemId && reqDef.id === item.itemId) return true;
    if (reqDef && def && reqDef.id === def.id) return true;
    return false;
  }

  function createItemVisualEl(item, size = 38) {
    const def = getItemDef(item);
    if (def && (def.iconImageId || def.imageId) && typeof Level !== 'undefined') {
      const imgRec = Level.data?.images?.[def.iconImageId || def.imageId];
      if (imgRec?.dataUrl) {
        const img = document.createElement('img');
        img.className = 'gen-item-img';
        img.src = imgRec.dataUrl;
        img.alt = getItemDisplayLabel(item);
        img.draggable = false;
        return img;
      }
    }
    if (item?.inventoryIcon && typeof Level !== 'undefined' && typeof drawSpriteContent === 'function') {
      const sp = Level.data?.sprites?.[item.inventoryIcon];
      if (sp) {
        const cv = document.createElement('canvas');
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        cv.width = Math.round(size * dpr);
        cv.height = Math.round(size * dpr);
        cv.className = 'gen-item-canvas';
        const cx = cv.getContext('2d');
        if (cx) {
          cx.scale(dpr, dpr);
          cx.translate(size / 2, size / 2);
          const s = Math.min((size - 4) / Math.max(1, sp.w || 32), (size - 4) / Math.max(1, sp.h || 32));
          drawSpriteContent(cx, sp, (sp.w || 32) * s, (sp.h || 32) * s, 1);
          return cv;
        }
      }
    }
    const badge = document.createElement('div');
    badge.className = 'gen-item-fallback';
    const label = getItemDisplayLabel(item).trim();
    const chars = label.slice(0, 2).toUpperCase() || '?';
    badge.textContent = chars;
    return badge;
  }

  const GeneratorMinigameUI = {
    active: false,
    _resolve: null,
    _opts: null,
    _dom: null,
    _generatorId: '__default__',
    _ownerPlayerId: null,
    _coopSessions: new Map(),
    _required: ['Деталь 1', 'Деталь 2', 'Деталь 3'],
    _slotLocks: [null, null, null],
    _savedMask: [false, false, false],
    _slots: [null, null, null],
    _selectedInvIdx: -1,
    _stagedInv: [],
    _justUnlockedSet: new Set(),
    _drag: null,
    _keyBound: false,

    _currentPlayerId() {
      return (typeof Coop !== 'undefined' && Coop.active) ? Coop.activePlayerId : 'host';
    },

    _playerDisplayName(playerId) {
      if (typeof Coop !== 'undefined' && Coop.active) {
        const rec = Coop.players.get(playerId);
        if (rec && rec.name) return rec.name;
      }
      return playerId === 'peer1' ? 'Friend' : 'Host';
    },

    _syncOverlayHalf() {
      if (!this._dom?.overlay) return;
      const isCoop = typeof Coop !== 'undefined' && Coop.active;
      const pid = isCoop ? Coop.activePlayerId : 'host';
      this._dom.overlay.classList.toggle('coop-half-left', isCoop && pid === 'host');
      this._dom.overlay.classList.toggle('coop-half-right', isCoop && pid === 'peer1');
    },

    isBlocking() {
      if (typeof Coop !== 'undefined' && Coop.active) {
        return this.isBlockingFor(Coop.activePlayerId);
      }
      return !!this.active;
    },

    isBlockingFor(playerId = null) {
      if (typeof Coop === 'undefined' || !Coop.active) {
        return !!this.active;
      }
      const pid = playerId || Coop.getContextPlayerId();
      if (this.active && this._ownerPlayerId === pid) return true;
      const snap = this._coopSessions.get(pid);
      return !!(snap && snap.active);
    },

    getActivePlayersForGenerator(generatorId = '__default__', excludePlayerId = null) {
      const key = String(generatorId || '__default__');
      const out = [];
      const seen = new Set();
      const pushIf = (pid, gid, active) => {
        if (!pid || seen.has(pid) || pid === excludePlayerId) return;
        if (!active || String(gid || '__default__') !== key) return;
        if (typeof Coop !== 'undefined' && Coop.active) {
          const rec = Coop.players.get(pid);
          if (!rec || !rec.connected) return;
        }
        seen.add(pid);
        out.push({ id: pid, name: this._playerDisplayName(pid) });
      };
      if (this.active && this._ownerPlayerId) {
        pushIf(this._ownerPlayerId, this._generatorId, this.active);
      }
      this._coopSessions.forEach((snap, pid) => {
        pushIf(pid, snap._generatorId, snap.active);
      });
      return out;
    },

    _captureSession() {
      return {
        active: this.active,
        _resolve: this._resolve,
        _opts: this._opts,
        _generatorId: this._generatorId,
        _ownerPlayerId: this._ownerPlayerId,
        _required: this._required.slice(),
        _slotLocks: this._slotLocks.slice(),
        _savedMask: this._savedMask.slice(),
        _slots: this._slots.slice(),
        _selectedInvIdx: this._selectedInvIdx,
        _stagedInv: this._stagedInv.slice(),
        _justUnlockedSet: new Set(this._justUnlockedSet)
      };
    },

    _restoreSession(snap) {
      if (!snap) return;
      this.active = !!snap.active;
      this._resolve = snap._resolve || null;
      this._opts = snap._opts || null;
      this._generatorId = snap._generatorId || '__default__';
      this._ownerPlayerId = snap._ownerPlayerId || null;
      this._required = Array.isArray(snap._required) ? snap._required : ['Деталь 1', 'Деталь 2', 'Деталь 3'];
      this._slotLocks = Array.isArray(snap._slotLocks) ? snap._slotLocks : [null, null, null];
      this._savedMask = Array.isArray(snap._savedMask) ? snap._savedMask : [false, false, false];
      this._slots = Array.isArray(snap._slots) ? snap._slots : [null, null, null];
      this._selectedInvIdx = Number.isInteger(snap._selectedInvIdx) ? snap._selectedInvIdx : -1;
      this._stagedInv = Array.isArray(snap._stagedInv) ? snap._stagedInv : [];
      this._justUnlockedSet = snap._justUnlockedSet instanceof Set ? snap._justUnlockedSet : new Set();
      this._drag = null;
    },

    _clearLiveSession() {
      this.active = false;
      this._resolve = null;
      this._opts = null;
      this._generatorId = '__default__';
      this._ownerPlayerId = null;
      this._selectedInvIdx = -1;
      this._drag = null;
      this._justUnlockedSet = new Set();
      this._stagedInv = [];
      this._slots = [null, null, null];
      this._savedMask = [false, false, false];
      this._slotLocks = [null, null, null];
      this._required = ['Деталь 1', 'Деталь 2', 'Деталь 3'];
    },

    syncActivePlayer(playerId) {
      if (!playerId) return;
      if (this._ownerPlayerId === playerId && this.active) {
        const dom = this._ensureDOM();
        dom.ghost.classList.add('hidden');
        dom.overlay.classList.remove('hidden');
        this._syncOverlayHalf();
        this._render();
        return;
      }

      if (this.active && this._ownerPlayerId) {
        this._drag = null;
        if (this._dom) {
          this._dom.ghost.classList.add('hidden');
          this._clearHoverHighlights();
        }
        this._coopSessions.set(this._ownerPlayerId, this._captureSession());
      }

      const incoming = this._coopSessions.get(playerId);
      if (incoming && incoming.active) {
        this._coopSessions.delete(playerId);
        this._restoreSession(incoming);
        this._ownerPlayerId = playerId;
        const dom = this._ensureDOM();
        dom.titleEl.textContent = String(this._opts?.title || 'Починка генератора');
        dom.doneBtn.textContent = String(this._opts?.doneText || 'Готово');
        dom.cancelBtn.textContent = String(this._opts?.cancelText || 'Отмена');
        dom.ghost.classList.add('hidden');
        dom.overlay.classList.remove('hidden');
        this._syncOverlayHalf();
        this._render();
      } else {
        this._clearLiveSession();
        this._ownerPlayerId = playerId;
        if (this._dom) {
          this._dom.ghost.classList.add('hidden');
          this._dom.overlay.classList.add('hidden');
          this._dom.overlay.classList.remove('coop-half-left', 'coop-half-right');
        }
      }
    },

    closeForPlayer(playerId) {
      if (!playerId) return;
      if (this._ownerPlayerId === playerId && this.active) {
        this.cancel();
        return;
      }
      const snap = this._coopSessions.get(playerId);
      if (snap) {
        this._coopSessions.delete(playerId);
        const onCancel = snap._opts?.onCancel;
        const res = snap._resolve;
        if (typeof onCancel === 'function') {
          try {
            if (typeof Coop !== 'undefined' && Coop.active && Coop.withContextPlayer) {
              Coop.withContextPlayer(playerId, () => onCancel());
            } else {
              onCancel();
            }
          } catch (_) {}
        }
        if (res) res(false);
      }
    },

    resetCoopSessions() {
      for (const [pid, snap] of Array.from(this._coopSessions.entries())) {
        this._coopSessions.delete(pid);
        if (snap && typeof snap._resolve === 'function') {
          try { snap._resolve(false); } catch (_) {}
        }
      }
    },

    _isSlotPrereqMet(slotIdx) {
      const dep = this._slotLocks?.[slotIdx];
      if (dep === null || dep === undefined || dep < 0 || dep > 2 || dep === slotIdx) return true;
      return !!this._slots[dep];
    },

    _getSlotPrereqLabel(slotIdx) {
      const dep = this._slotLocks?.[slotIdx];
      if (dep === null || dep === undefined || dep < 0 || dep > 2 || dep === slotIdx) return '';
      return getRequiredDisplayLabel(this._required[dep]);
    },

    _getSlotHintText(slotIdx) {
      if (this._slots[slotIdx]) return '';
      if (!this._isSlotPrereqMet(slotIdx)) {
        return `Требуется: «${this._getSlotPrereqLabel(slotIdx)}»`;
      }
      return 'Перетащите деталь';
    },

    _ensureDOM() {
      if (this._dom) return this._dom;
      const mount = document.getElementById('viewport-wrap') || document.body;

      const overlay = document.createElement('div');
      overlay.id = 'generator-repair-overlay';
      overlay.className = 'gen-overlay hidden';
      overlay.innerHTML = `
        <div class="gen-panel" role="dialog" aria-modal="true" aria-labelledby="gen-title-el">
          <div class="gen-header">
            <span class="gen-title" id="gen-title-el">Починка генератора</span>
            <button type="button" class="gen-close-btn" id="gen-close-btn" title="Закрыть (Esc)">✕</button>
          </div>
          <div class="gen-body">
            <div class="gen-slots-grid" id="gen-slots-grid"></div>
            <div class="gen-inv-section">
              <div class="gen-inv-head">
                <span class="gen-inv-title">Инвентарь</span>
                <span class="gen-inv-hint">Перетащите нужные детали в слоты</span>
              </div>
              <div class="gen-inv-grid" id="gen-inv-grid"></div>
            </div>
          </div>
          <div class="gen-footer">
            <span class="gen-progress-count" id="gen-progress-el">Установлено: 0 / 3</span>
            <div class="gen-footer-actions">
              <button type="button" class="gen-btn gen-btn-cancel" id="gen-cancel-btn">Отмена</button>
              <button type="button" class="gen-btn gen-btn-done" id="gen-done-btn">Готово</button>
            </div>
          </div>
        </div>
      `;
      mount.appendChild(overlay);

      let ghost = document.getElementById('gen-drag-ghost');
      if (!ghost) {
        ghost = document.createElement('div');
        ghost.className = 'gen-drag-ghost hidden';
        ghost.id = 'gen-drag-ghost';
        document.body.appendChild(ghost);
      } else if (ghost.parentNode !== document.body) {
        document.body.appendChild(ghost);
      }

      this._dom = {
        overlay,
        titleEl: overlay.querySelector('#gen-title-el'),
        progressEl: overlay.querySelector('#gen-progress-el'),
        closeBtn: overlay.querySelector('#gen-close-btn'),
        slotsGrid: overlay.querySelector('#gen-slots-grid'),
        invGrid: overlay.querySelector('#gen-inv-grid'),
        cancelBtn: overlay.querySelector('#gen-cancel-btn'),
        doneBtn: overlay.querySelector('#gen-done-btn'),
        ghost
      };

      this._dom.closeBtn.addEventListener('click', () => this.cancel());
      this._dom.cancelBtn.addEventListener('click', () => this.cancel());
      this._dom.doneBtn.addEventListener('click', () => this.confirmDone());

      if (!this._keyBound) {
        this._keyBound = true;
        window.addEventListener('keydown', (e) => {
          if (!this.active) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            this.cancel();
          }
        }, true);

        window.addEventListener('pointermove', (e) => this._onPointerMove(e));
        window.addEventListener('pointerup', (e) => this._onPointerUp(e));
        window.addEventListener('pointercancel', (e) => this._onPointerCancel(e));
      }

      return this._dom;
    },

    open(opts = {}) {
      const isCoop = typeof Coop !== 'undefined' && Coop.active;
      const targetPid = opts.playerId || (isCoop ? Coop.getContextPlayerId() : 'host');

      if (this.active) {
        if (!isCoop || this._ownerPlayerId === targetPid) {
          this.closeForPlayer(targetPid);
        } else if (this._ownerPlayerId) {
          this._drag = null;
          if (this._dom) {
            this._dom.ghost.classList.add('hidden');
            this._clearHoverHighlights();
          }
          this._coopSessions.set(this._ownerPlayerId, this._captureSession());
          this._clearLiveSession();
        }
      }
      if (isCoop && this._coopSessions.has(targetPid)) {
        this.closeForPlayer(targetPid);
      }

      const dom = this._ensureDOM();
      this.active = true;
      this._opts = opts || {};
      this._generatorId = String(opts.generatorId || '__default__');
      this._ownerPlayerId = targetPid;
      this._selectedInvIdx = -1;
      this._drag = null;
      this._justUnlockedSet = new Set();

      const reqRaw = Array.isArray(opts.requiredItems) ? opts.requiredItems : ['Деталь 1', 'Деталь 2', 'Деталь 3'];
      this._required = [0, 1, 2].map(i => String(reqRaw[i] ?? `Деталь ${i + 1}`).trim() || `Деталь ${i + 1}`);

      const rawLocks = Array.isArray(opts.slotLocks) ? opts.slotLocks : [null, null, null];
      this._slotLocks = [0, 1, 2].map(i => {
        const v = rawLocks[i];
        return (typeof v === 'number' && v >= 0 && v <= 2 && v !== i) ? v : null;
      });

      const saved = Array.isArray(opts.savedSlots) ? opts.savedSlots : [null, null, null];
      this._savedMask = [0, 1, 2].map(i => !!saved[i]);
      this._slots = [0, 1, 2].map(i => (saved[i] ? { ...saved[i], _locked: true } : null));

      const invSrc = Array.isArray(opts.inventory) ? opts.inventory : [];
      this._stagedInv = invSrc.map((item, idx) => ({ ...item, _origIndex: idx }));

      dom.titleEl.textContent = String(opts.title || 'Починка генератора');
      dom.doneBtn.textContent = String(opts.doneText || 'Готово');
      dom.cancelBtn.textContent = String(opts.cancelText || 'Отмена');

      const clearPlayerInputs = () => {
        if (typeof Viewport !== 'undefined' && Viewport.play?.keys) {
          Viewport.play.keys.e = false;
        }
        if (typeof Viewport !== 'undefined' && Viewport.play) {
          Viewport.play.promptHoldTimer = 0;
          Viewport.play.promptHoldTarget = null;
        }
      };
      if (isCoop && targetPid !== Coop.activePlayerId && Coop.withContextPlayer) {
        Coop.withContextPlayer(targetPid, clearPlayerInputs);
      } else {
        clearPlayerInputs();
      }

      const showInDom = !isCoop || targetPid === Coop.activePlayerId;

      return new Promise((resolve) => {
        this._resolve = resolve;
        if (showInDom) {
          dom.ghost.classList.add('hidden');
          dom.overlay.classList.remove('hidden');
          this._syncOverlayHalf();
          this._render();
        } else {
          // Stash background player's session so it never appears on the active player's screen
          this._coopSessions.set(targetPid, this._captureSession());
          this._clearLiveSession();
          this._ownerPlayerId = Coop.activePlayerId;
          dom.ghost.classList.add('hidden');
          dom.overlay.classList.add('hidden');
          dom.overlay.classList.remove('coop-half-left', 'coop-half-right');
        }
      });
    },

    forceStop() {
      this.resetCoopSessions();
      const wasActive = this.active;
      const res = this._resolve;
      this._clearLiveSession();
      if (this._dom) {
        this._dom.ghost.classList.add('hidden');
        this._dom.overlay.classList.add('hidden');
        this._dom.overlay.classList.remove('coop-half-left', 'coop-half-right');
      }
      if (wasActive && res) {
        res(false);
      }
    },

    cancel() {
      if (!this.active) return;
      GenSFX.cancel();
      const ownerPid = this._ownerPlayerId;
      const onCancel = this._opts?.onCancel;
      const res = this._resolve;
      this._clearLiveSession();
      if (typeof Coop !== 'undefined' && Coop.active) {
        this._ownerPlayerId = Coop.activePlayerId;
      }
      if (this._dom) {
        this._dom.ghost.classList.add('hidden');
        this._dom.overlay.classList.add('hidden');
        this._dom.overlay.classList.remove('coop-half-left', 'coop-half-right');
      }
      if (typeof onCancel === 'function') {
        try {
          if (typeof Coop !== 'undefined' && Coop.active && ownerPid && Coop.withContextPlayer) {
            Coop.withContextPlayer(ownerPid, () => onCancel());
          } else {
            onCancel();
          }
        } catch (_) {}
      }
      if (res) res(false);
    },

    confirmDone() {
      if (!this.active) return;
      const ownerPid = this._ownerPlayerId;
      const onCommit = this._opts?.onCommit;
      const committedSlots = [0, 1, 2].map(i => {
        const sl = this._slots[i];
        if (!sl) return null;
        const copy = { ...sl };
        delete copy._origIndex;
        copy._locked = true;
        return copy;
      });
      const installedCount = committedSlots.filter(Boolean).length;
      const allComplete = installedCount === 3;
      GenSFX.done(allComplete);

      const remainingInventory = this._stagedInv.map(it => {
        const clean = { ...it };
        const origIdx = clean._origIndex;
        delete clean._origIndex;
        return { clean, origIdx };
      });

      const res = this._resolve;
      this._clearLiveSession();
      if (typeof Coop !== 'undefined' && Coop.active) {
        this._ownerPlayerId = Coop.activePlayerId;
      }
      if (this._dom) {
        this._dom.ghost.classList.add('hidden');
        this._dom.overlay.classList.add('hidden');
        this._dom.overlay.classList.remove('coop-half-left', 'coop-half-right');
      }

      if (typeof onCommit === 'function') {
        const payload = {
          savedSlots: committedSlots,
          remainingInventory,
          installedCount,
          completed: allComplete
        };
        try {
          if (typeof Coop !== 'undefined' && Coop.active && ownerPid && Coop.withContextPlayer) {
            Coop.withContextPlayer(ownerPid, () => onCommit(payload));
          } else {
            onCommit(payload);
          }
        } catch (_) {}
      }

      if (res) res(allComplete);
    },

    _render() {
      if (!this._dom) return;
      this._renderHeader();
      this._renderSlots();
      this._renderInventory();
    },

    _renderHeader() {
      const filled = this._slots.filter(Boolean).length;
      const saved = this._savedMask.filter(Boolean).length;
      this._dom.progressEl.textContent = `Установлено: ${filled} / 3`;
      this._dom.progressEl.classList.toggle('is-complete', filled === 3);
      this._dom.doneBtn.classList.toggle('is-ready', filled === 3);
      this._dom.progressEl.title = `Сохранено: ${saved}, не сохранено: ${filled - saved}`;
    },

    _renderSlots() {
      const grid = this._dom.slotsGrid;
      grid.innerHTML = '';

      const selItem = (this._selectedInvIdx >= 0 && this._selectedInvIdx < this._stagedInv.length)
        ? this._stagedInv[this._selectedInvIdx]
        : null;

      for (let i = 0; i < 3; i++) {
        const req = this._required[i];
        const reqLabel = getRequiredDisplayLabel(req);
        const placed = this._slots[i];
        const isSaved = !!(placed && this._savedMask[i]);
        const isStaged = !!(placed && !this._savedMask[i]);
        const isPrereqLocked = !placed && !this._isSlotPrereqMet(i);

        const card = document.createElement('div');
        card.className = 'gen-slot-card';
        card.dataset.slotIdx = String(i);
        if (isSaved) card.classList.add('is-locked');
        else if (isStaged) card.classList.add('is-staged');
        else if (isPrereqLocked) card.classList.add('is-empty', 'is-prereq-locked');
        else card.classList.add('is-empty');

        if (this._justUnlockedSet.has(i)) {
          card.classList.add('is-just-unlocked');
        }

        if (!placed && !isPrereqLocked && selItem) {
          if (itemMatchesRequirement(selItem, req)) card.classList.add('is-click-hint');
        }

        const topRow = document.createElement('div');
        topRow.className = 'gen-slot-top';
        const idxTag = document.createElement('span');
        idxTag.className = 'gen-slot-num';
        idxTag.textContent = `0${i + 1}`;
        topRow.appendChild(idxTag);

        if (isSaved) {
          const lockTag = document.createElement('span');
          lockTag.className = 'gen-slot-state is-saved';
          lockTag.innerHTML = `${SVG_CHECK}<span>Установлено</span>`;
          topRow.appendChild(lockTag);
        } else if (isStaged) {
          const stTag = document.createElement('span');
          stTag.className = 'gen-slot-state is-staged';
          stTag.textContent = 'В слоте';
          const rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'gen-slot-remove';
          rmBtn.title = 'Вернуть в инвентарь';
          rmBtn.textContent = '×';
          rmBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
          rmBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this._returnStagedSlot(i);
          });
          topRow.appendChild(stTag);
          topRow.appendChild(rmBtn);
        } else if (isPrereqLocked) {
          const lockTag = document.createElement('span');
          lockTag.className = 'gen-slot-state is-prereq';
          lockTag.innerHTML = `${SVG_LOCK_SM}<span>Закрыто</span>`;
          topRow.appendChild(lockTag);
        }
        card.appendChild(topRow);

        const body = document.createElement('div');
        body.className = 'gen-slot-body';
        if (placed) {
          const iconWrap = document.createElement('div');
          iconWrap.className = 'gen-slot-item-icon';
          iconWrap.appendChild(createItemVisualEl(placed, 42));
          body.appendChild(iconWrap);

          const itemLbl = document.createElement('div');
          itemLbl.className = 'gen-slot-name placed';
          itemLbl.textContent = getItemDisplayLabel(placed);
          body.appendChild(itemLbl);
        } else if (isPrereqLocked) {
          const lockEmblem = document.createElement('div');
          lockEmblem.className = 'gen-slot-padlock';
          lockEmblem.innerHTML = SVG_LOCK_CLOSED;
          body.appendChild(lockEmblem);

          const reqBox = document.createElement('div');
          reqBox.className = 'gen-slot-name prereq-locked';
          reqBox.textContent = reqLabel;
          body.appendChild(reqBox);

          const statusEl = document.createElement('div');
          statusEl.className = 'gen-slot-status';
          statusEl.textContent = this._getSlotHintText(i);
          body.appendChild(statusEl);
        } else {
          const reqBox = document.createElement('div');
          reqBox.className = 'gen-slot-name';
          reqBox.textContent = reqLabel;
          body.appendChild(reqBox);

          const statusEl = document.createElement('div');
          statusEl.className = 'gen-slot-status';
          statusEl.textContent = this._getSlotHintText(i);
          body.appendChild(statusEl);
        }
        card.appendChild(body);

        card.addEventListener('click', () => {
          if (this._drag?.started) return;
          if (this._selectedInvIdx < 0 || this._selectedInvIdx >= this._stagedInv.length) return;
          this._tryPlaceItemInSlot(this._selectedInvIdx, i, card);
        });

        if (isStaged) {
          card.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || e.target.closest('.gen-slot-remove')) return;
            this._startDragFromSlot(e, i);
          });
        }

        grid.appendChild(card);
      }

      this._justUnlockedSet.clear();
    },

    _renderInventory() {
      const grid = this._dom.invGrid;
      grid.innerHTML = '';

      if (!this._stagedInv.length) {
        const empty = document.createElement('div');
        empty.className = 'gen-inv-empty';
        empty.textContent = 'В инвентаре нет предметов';
        grid.appendChild(empty);
        return;
      }

      this._stagedInv.forEach((item, idx) => {
        const label = getItemDisplayLabel(item);
        const tile = document.createElement('div');
        tile.className = 'gen-inv-item';
        tile.dataset.invIdx = String(idx);
        tile.title = label;
        if (idx === this._selectedInvIdx) tile.classList.add('is-selected');
        if (this._drag?.started && this._drag.source === 'inv' && this._drag.index === idx) {
          tile.classList.add('is-dragging-src');
        }

        const iconBox = document.createElement('div');
        iconBox.className = 'gen-inv-item-icon';
        iconBox.appendChild(createItemVisualEl(item, 36));

        const nameEl = document.createElement('div');
        nameEl.className = 'gen-inv-item-name';
        nameEl.textContent = label;

        tile.append(iconBox, nameEl);

        tile.addEventListener('pointerdown', (e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          this._startDragFromInv(e, idx);
        });

        grid.appendChild(tile);
      });
    },

    _cascadeReturnDependents() {
      // Если снят несохранённый слот-требование, вернуть все несохранённые зависимые слоты
      let changed = true;
      while (changed) {
        changed = false;
        for (let i = 0; i < 3; i++) {
          if (this._slots[i] && !this._savedMask[i] && !this._isSlotPrereqMet(i)) {
            const depItem = this._slots[i];
            this._slots[i] = null;
            this._stagedInv.push(depItem);
            changed = true;
          }
        }
      }
    },

    _captureUnlockedState() {
      return [0, 1, 2].map(i => this._isSlotPrereqMet(i));
    },

    _trackNewlyUnlocked(prevUnlocked) {
      let anyUnlocked = false;
      for (let i = 0; i < 3; i++) {
        if (!prevUnlocked[i] && this._isSlotPrereqMet(i) && !this._slots[i]) {
          this._justUnlockedSet.add(i);
          anyUnlocked = true;
        }
      }
      if (anyUnlocked) GenSFX.unlock();
    },

    _returnStagedSlot(slotIdx) {
      const item = this._slots[slotIdx];
      if (!item || this._savedMask[slotIdx]) return;
      this._slots[slotIdx] = null;
      this._stagedInv.push(item);
      this._cascadeReturnDependents();
      this._selectedInvIdx = -1;
      GenSFX.remove();
      this._render();
    },

    _tryPlaceItemInSlot(invIdx, slotIdx, cardEl = null) {
      const item = this._stagedInv[invIdx];
      if (!item) return false;
      const req = this._required[slotIdx];
      const occupied = !!this._slots[slotIdx];
      const prereqOk = this._isSlotPrereqMet(slotIdx);
      const matches = !occupied && prereqOk && itemMatchesRequirement(item, req);

      if (!matches) {
        GenSFX.reject();
        const target = cardEl || this._dom?.slotsGrid?.querySelector(`[data-slot-idx="${slotIdx}"]`);
        if (target) {
          target.classList.remove('is-shake');
          void target.offsetWidth;
          target.classList.add('is-shake', 'is-invalid-flash');
          setTimeout(() => target.classList.remove('is-shake', 'is-invalid-flash'), 340);
        }
        return false;
      }

      const prevUnlocked = this._captureUnlockedState();
      this._stagedInv.splice(invIdx, 1);
      this._slots[slotIdx] = item;
      this._selectedInvIdx = -1;
      GenSFX.place();
      this._trackNewlyUnlocked(prevUnlocked);
      this._render();
      return true;
    },

    _startDragFromInv(e, idx) {
      const item = this._stagedInv[idx];
      if (!item) return;
      this._drag = {
        source: 'inv',
        index: idx,
        item,
        startX: e.clientX,
        startY: e.clientY,
        started: false,
        hoveredSlot: -1
      };
    },

    _startDragFromSlot(e, slotIdx) {
      const item = this._slots[slotIdx];
      if (!item || this._savedMask[slotIdx]) return;
      e.preventDefault();
      this._drag = {
        source: 'slot',
        index: slotIdx,
        item,
        startX: e.clientX,
        startY: e.clientY,
        started: false,
        hoveredSlot: -1
      };
    },

    _showGhost(item, x, y) {
      const ghost = this._dom.ghost;
      ghost.innerHTML = '';
      const iconBox = document.createElement('div');
      iconBox.className = 'gen-ghost-icon';
      iconBox.appendChild(createItemVisualEl(item, 36));
      const lbl = document.createElement('div');
      lbl.className = 'gen-ghost-name';
      lbl.textContent = getItemDisplayLabel(item);
      ghost.append(iconBox, lbl);
      ghost.classList.remove('hidden');
      this._moveGhost(x, y);
    },

    _moveGhost(x, y) {
      const ghost = this._dom.ghost;
      ghost.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(1.05)`;
    },

    _clearHoverHighlights() {
      if (!this._dom?.slotsGrid) return;
      this._dom.slotsGrid.querySelectorAll('.gen-slot-card').forEach((card, idx) => {
        card.classList.remove('is-valid', 'is-invalid');
        const st = card.querySelector('.gen-slot-status');
        if (st && !this._slots[idx]) st.textContent = this._getSlotHintText(idx);
      });
    },

    _hitTestSlot(clientX, clientY) {
      const cached = this._drag?.slotRects;
      if (cached && cached.length) {
        for (let i = 0; i < cached.length; i++) {
          const r = cached[i];
          if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
            return i;
          }
        }
        return -1;
      }
      if (!this._dom?.slotsGrid) return -1;
      const cards = this._dom.slotsGrid.querySelectorAll('.gen-slot-card');
      for (let i = 0; i < cards.length; i++) {
        const r = cards[i].getBoundingClientRect();
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          return i;
        }
      }
      return -1;
    },

    _hitTestInvDock(clientX, clientY) {
      if (!this._dom?.invGrid) return false;
      const r = this._dom.invGrid.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
    },

    _onPointerMove(e) {
      if (!this.active || !this._drag) return;
      const d = this._drag;
      if (!d.started) {
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 5) return;
        d.started = true;
        this._selectedInvIdx = -1;
        GenSFX.pickup();
        this._showGhost(d.item, e.clientX, e.clientY);
        if (d.source === 'inv') {
          const srcEl = this._dom.invGrid.querySelector(`[data-inv-idx="${d.index}"]`);
          if (srcEl) srcEl.classList.add('is-dragging-src');
        }
        const slotCards = Array.from(this._dom.slotsGrid.querySelectorAll('.gen-slot-card'));
        d.slotCards = slotCards;
        d.slotRects = slotCards.map(c => c.getBoundingClientRect());
        d.slotStatusEls = slotCards.map(c => c.querySelector('.gen-slot-status'));
        d.hoveredSlot = -2;
      }
      this._moveGhost(e.clientX, e.clientY);

      const hitIdx = this._hitTestSlot(e.clientX, e.clientY);
      if (hitIdx === d.hoveredSlot) return;
      d.hoveredSlot = hitIdx;

      const cards = d.slotCards || this._dom.slotsGrid.querySelectorAll('.gen-slot-card');
      const statusEls = d.slotStatusEls || [];
      for (let idx = 0; idx < cards.length; idx++) {
        const card = cards[idx];
        card.classList.remove('is-valid', 'is-invalid');
        const st = statusEls[idx] || card.querySelector('.gen-slot-status');
        if (idx !== hitIdx) {
          if (st && !this._slots[idx]) st.textContent = this._getSlotHintText(idx);
          continue;
        }
        if (d.source === 'slot' && d.index === idx) continue;

        const occupied = !!this._slots[idx];
        const prereqOk = this._isSlotPrereqMet(idx);
        const valid = !occupied && prereqOk && itemMatchesRequirement(d.item, this._required[idx]);
        card.classList.add(valid ? 'is-valid' : 'is-invalid');
        if (st && !occupied) {
          if (!prereqOk) {
            st.textContent = `Сначала: «${this._getSlotPrereqLabel(idx)}»`;
          } else {
            st.textContent = valid ? 'Подходит — отпустите' : 'Не та деталь';
          }
        }
      }
    },

    _onPointerUp(e) {
      if (!this.active || !this._drag) return;
      const d = this._drag;
      this._drag = null;
      this._dom.ghost.classList.add('hidden');
      this._clearHoverHighlights();

      if (!d.started) {
        if (d.source === 'inv') {
          this._selectedInvIdx = (this._selectedInvIdx === d.index) ? -1 : d.index;
          this._render();
        }
        return;
      }

      const hitIdx = this._hitTestSlot(e.clientX, e.clientY);

      if (d.source === 'inv') {
        if (hitIdx >= 0) {
          const ok = this._tryPlaceItemInSlot(d.index, hitIdx);
          if (!ok) this._renderInventory();
        } else {
          this._render();
        }
        return;
      }

      if (d.source === 'slot') {
        if (hitIdx >= 0 && hitIdx !== d.index) {
          const targetOccupied = !!this._slots[hitIdx];
          const prereqOk = this._isSlotPrereqMet(hitIdx);
          if (!targetOccupied && prereqOk && itemMatchesRequirement(d.item, this._required[hitIdx])) {
            const prevUnlocked = this._captureUnlockedState();
            this._slots[d.index] = null;
            this._slots[hitIdx] = d.item;
            this._cascadeReturnDependents();
            this._trackNewlyUnlocked(prevUnlocked);
            GenSFX.place();
            this._render();
          } else {
            GenSFX.reject();
            const card = this._dom.slotsGrid.querySelector(`[data-slot-idx="${hitIdx}"]`);
            if (card) {
              card.classList.remove('is-shake');
              void card.offsetWidth;
              card.classList.add('is-shake', 'is-invalid-flash');
              setTimeout(() => card.classList.remove('is-shake', 'is-invalid-flash'), 340);
            }
          }
        } else if (hitIdx === -1 && this._hitTestInvDock(e.clientX, e.clientY)) {
          this._returnStagedSlot(d.index);
        } else {
          this._render();
        }
      }
    },

    _onPointerCancel() {
      if (!this._drag) return;
      this._drag = null;
      if (this._dom) this._dom.ghost.classList.add('hidden');
      this._clearHoverHighlights();
      this._render();
    },

    _helpers: {
      itemMatchesRequirement,
      getRequiredDisplayLabel,
      getItemDisplayLabel
    }
  };

  window.GeneratorMinigameUI = GeneratorMinigameUI;
})();
