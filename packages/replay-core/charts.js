(function (global) {
  'use strict';

  var TRACK_DEFS = {
    speed:    { key: 'speed',    canonical: 'speed',   mode: null,       label: 'Speed (m/s)',                 fpsLabel: 'Foot Speed (0\u201312 m/s)' },
    agl:      { key: 'agl',      canonical: 'agl',     mode: 'agl',      label: 'AGL Altitude (m)' },
    range:    { key: 'range',    canonical: 'agl',     mode: 'range',    label: 'Range / Closure (m)' },
    gload:    { key: 'gload',    canonical: 'gload',   mode: 'gload',    label: 'G-Load (G)' },
    turnrate: { key: 'turnrate', canonical: 'gload',   mode: 'turnrate', label: 'Turn Rate (% max)' },
    roll:     { key: 'roll',     canonical: 'gload',   mode: 'roll',     label: 'Roll / Attitude (\u00b0)' },
    delta:    { key: 'delta',    canonical: 'gload',   mode: 'delta',    label: '\u0394t vs Best Lap (s)' },
    vehicle:  { key: 'vehicle',  canonical: 'vehicle', mode: 'vehicle',  label: 'Host Ship (Hull / Shield %)' },
    env:      { key: 'env',      canonical: 'vehicle', mode: 'env',      label: 'Environment (G / atm)' },
    actor:    { key: 'actor',    canonical: 'actor',   mode: null,       label: 'Actor (HP / BPM)' }
  };

  var SPARE_PANEL_PRIORITY = ['agl', 'vehicle', 'actor', 'gload', 'speed'];

  function computeMinMax(seriesList, fixedMin, fixedMax, startIdx, endIdx, clampOutlierAbove, opts) {
    var options = opts || {};
    var minV = Infinity;
    var maxV = -Infinity;
    var rawMaxV = -Infinity;
    var count = 0;
    var valsForPct = options.robustP99 ? [] : null;
    for (var s = 0; s < seriesList.length; s++) {
      if (seriesList[s].excludeFromScale) continue;
      var arr = seriesList[s].values;
      if (!arr || !arr.length) continue;
      var i0 = (typeof startIdx === 'number') ? Math.max(0, startIdx) : 0;
      var i1 = (typeof endIdx === 'number') ? Math.min(arr.length - 1, endIdx) : (arr.length - 1);
      for (var i = i0; i <= i1; i++) {
        var v = arr[i];
        if (typeof v === 'number' && isFinite(v)) {
          if (typeof clampOutlierAbove === 'number' && v > clampOutlierAbove) continue;
          if (v < minV) minV = v;
          if (v > rawMaxV) rawMaxV = v;
          if (valsForPct) valsForPct.push(v);
          else if (v > maxV) maxV = v;
          count++;
        }
      }
    }
    if (count === 0) {
      return { valid: false, min: 0, max: 1, rawMax: 1, clippedMaxCount: 0, robustClipped: false };
    }
    var robustClipped = false;
    var clippedMaxCount = 0;
    if (valsForPct) {
      maxV = rawMaxV;
      if (valsForPct.length >= 40) {
        valsForPct.sort(function (a, b) { return a - b; });
        var p99 = valsForPct[Math.min(valsForPct.length - 1, Math.floor(valsForPct.length * 0.99))];
        var floorRef = (typeof options.refMaxFloor === 'number' && isFinite(options.refMaxFloor) && options.refMaxFloor > 0) ? options.refMaxFloor : 0;
        var capCandidate = Math.max(p99 * 1.18, floorRef * 1.05);
        if (capCandidate > 1e-4 && rawMaxV > Math.max(p99 * 1.8, capCandidate * 1.12)) {
          maxV = capCandidate;
          robustClipped = true;
          for (var ci = 0; ci < valsForPct.length; ci++) {
            if (valsForPct[ci] > maxV) clippedMaxCount++;
          }
        }
      }
    }
    if (options.exactFixedBounds) {
      var eMin = typeof fixedMin === 'number' ? fixedMin : minV;
      var eMax = typeof fixedMax === 'number' ? fixedMax : maxV;
      if (Math.abs(eMax - eMin) < 1e-4) { eMin -= 1; eMax += 1; }
      return { valid: true, min: eMin, max: eMax, rawMax: rawMaxV, clippedMaxCount: 0, robustClipped: false };
    }
    if (typeof fixedMin === 'number') minV = Math.min(minV, fixedMin);
    if (typeof fixedMax === 'number') maxV = Math.max(maxV, fixedMax);
    if (Math.abs(maxV - minV) < 1e-4) {
      minV -= 1;
      maxV += 1;
    } else {
      var pad = (maxV - minV) * 0.08;
      minV = (typeof fixedMin === 'number' && minV === fixedMin) ? minV : minV - pad;
      maxV = (typeof fixedMax === 'number' && maxV === fixedMax) ? maxV : (robustClipped ? maxV : maxV + pad);
    }
    return { valid: true, min: minV, max: maxV, rawMax: rawMaxV, clippedMaxCount: clippedMaxCount, robustClipped: robustClipped };
  }

  function formatCompact(v) {
    var abs = Math.abs(v);
    if (abs >= 10000) return (v / 1000).toFixed(0) + 'k';
    if (abs >= 1000) return (v / 1000).toFixed(1) + 'k';
    if (abs >= 100) return v.toFixed(0);
    if (abs >= 10) return v.toFixed(1);
    return v.toFixed(2);
  }

  function formatClockAxis(sec) {
    if (typeof sec !== 'number' || !isFinite(sec) || sec < 0) return '00:00';
    var total = Math.floor(sec);
    var hh = Math.floor(total / 3600);
    var mm = Math.floor((total % 3600) / 60);
    var ss = total % 60;
    var mmS = mm < 10 ? ('0' + mm) : String(mm);
    var ssS = ss < 10 ? ('0' + ss) : String(ss);
    return hh > 0 ? (hh + ':' + mmS + ':' + ssS) : (mmS + ':' + ssS);
  }

  function hexToRgba(hex, alpha) {
    if (typeof hex !== 'string') return 'rgba(245, 158, 11, ' + alpha + ')';
    var h = hex.trim();
    if (h.charAt(0) === '#') h = h.slice(1);
    if (h.length === 3) {
      h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    }
    if (h.length !== 6) return 'rgba(245, 158, 11, ' + alpha + ')';
    var r = parseInt(h.slice(0, 2), 16);
    var g = parseInt(h.slice(2, 4), 16);
    var b = parseInt(h.slice(4, 6), 16);
    if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return 'rgba(245, 158, 11, ' + alpha + ')';
    return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')';
  }

  function readCssToken(name, fallback) {
    try {
      if (typeof document !== 'undefined' && document.documentElement && typeof getComputedStyle === 'function') {
        var v = getComputedStyle(document.documentElement).getPropertyValue(name);
        if (v && v.trim()) return v.trim();
      }
    } catch (e) {}
    return fallback;
  }

  function isColorblindTheme() {
    try {
      return typeof document !== 'undefined' &&
        document.documentElement &&
        document.documentElement.getAttribute('data-theme') === 'colorblind';
    } catch (e) {
      return false;
    }
  }

  var _cachedPalThemeKey = null;
  var _cachedPalObj = null;

  function getChartPalette() {
    var docEl = (typeof document !== 'undefined' && document.documentElement) ? document.documentElement : null;
    var themeKey = docEl ? (docEl.getAttribute('data-theme') || 'default') : 'default';
    if (_cachedPalThemeKey === themeKey && _cachedPalObj) {
      return _cachedPalObj;
    }
    var cb = themeKey === 'colorblind';
    _cachedPalThemeKey = themeKey;
    _cachedPalObj = {
      isColorblind: cb,
      bg: readCssToken('--bg-viewer', '#080B10'),
      panelBg: readCssToken('--bg-detached', '#0E121A'),
      grid: readCssToken('--tac-grid', 'rgba(232, 230, 225, 0.09)'),
      textMuted: readCssToken('--text-muted', '#8B949E'),
      pov: readCssToken('--tac-pov', '#3EC8D6'),
      accent: readCssToken('--accent-primary', '#F59E0B'),
      playhead: readCssToken('--accent-primary', '#F59E0B'),
      ally: readCssToken('--tac-ally', '#34D399'),
      allyAlt: readCssToken('--tac-ally-alt', '#2DD4BF'),
      shield: readCssToken('--tac-shield', '#7CC4FA'),
      hull: readCssToken('--tac-hull', '#4ADE80'),
      hp: readCssToken('--tac-hp', '#22C55E'),
      target: readCssToken('--tac-target', '#EF4444'),
      missile: readCssToken('--tac-missile', '#FB7185'),
      gvision: readCssToken('--tac-gvision-stroke', '#B794F4'),
      warn: readCssToken('--status-warn', '#F2A93B'),
      overlayText: readCssToken('--text-overlay', '#F9F8F5')
    };
    return _cachedPalObj;
  }

  function getClampedDpr() {
    var dpr = (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1;
    return Math.max(1, Math.min(2, dpr));
  }

  function ChartsManager(canvasIds, onSeek) {
    this.onSeek = onSeek;
    this.onHover = null;
    this.onSelectLoopRange = null;
    this.hoverIndex = null;
    this._lastHoverIndex = null;
    this.debugMode = false;
    this._dragLoop = null;
    this.onTrackChange = null;
    this.dataset = null;
    this.shipMetrics = null;
    this.physicsValidation = null;
    this.raceTelemetry = null;
    this.gloadPanelMode = 'gload';
    this.aglPanelMode = 'agl';
    this.vehiclePanelMode = 'vehicle';
    this.speedScaleMode = 'ship';
    this.activeTracks = ['speed', 'range', 'gload'];
    this.loopA = null;
    this.loopB = null;
    this.loopEnabled = false;
    this.loopZoomEnabled = false;
    this.duelDebrief = null;
    this._lastSpeedRefLinesCount = 0;
    this._lastDeltaLapCount = 0;
    this._lastDeltaActiveLapIdx = -1;
    this._lastDeltaAheadColor = '';
    this._lastDeltaBehindColor = '';
    this.currentIndex = 0;
    this.renderCount = 0;
    this.panels = [
      { id: canvasIds.speed,   key: 'speed',   fixedMin: 0 },
      { id: canvasIds.agl,     key: 'agl' },
      { id: canvasIds.gload,   key: 'gload' },
      { id: canvasIds.vehicle, key: 'vehicle', fixedMin: 0, fixedMax: 100 },
      { id: canvasIds.actor,   key: 'actor',   fixedMin: 0 }
    ];
    this.panelByKey = Object.create(null);

    this.cachedData = {
      grpcSpeed: [],
      ocrSpeed: [],
      agl: [],
      gload: [],
      shieldPct: [],
      hullPct: [],
      actorGravity: [],
      actorPressure: [],
      actorHealth: [],
      actorHr: [],
      boostEngaged: [],
      grpcSpeedCoverage: 0
    };

    for (var i = 0; i < this.panels.length; i++) {
      var p = this.panels[i];
      p.canvas = document.getElementById(p.id);
      p.card = (p.canvas && typeof p.canvas.closest === 'function') ? p.canvas.closest('.chart-card') : null;
      p.ctx = p.canvas ? p.canvas.getContext('2d') : null;
      p.bgCanvas = p.canvas ? document.createElement('canvas') : null;
      p.bgCtx = p.bgCanvas ? p.bgCanvas.getContext('2d') : null;
      p.bgDirty = true;
      p.bgWidth = 0;
      p.bgHeight = 0;
      p.bgDpr = 0;
      p.padL = 0;
      p.padR = 0;
      p.padT = 0;
      p.padB = 0;
      p.plotW = 0;
      p.plotH = 0;
      p.series = [];
      p.overrideRole = null;
      p.effectiveRole = p.key;
      p.isVisibleTrack = true;
      p.isBottomTrack = (i === this.panels.length - 1);
      p.trackOrder = i;
      p.renderMeta = null;
      this.panelByKey[p.key] = p;
      this._bindScrub(p);
    }

    this._applyTrackLayout(this.activeTracks, true);
  }

  ChartsManager.prototype._getVisibleIndexRange = function (n) {
    if (!n || n <= 1) return { start: 0, end: 0, zoomed: false };
    if (this.loopZoomEnabled && this.loopA !== null && this.loopB !== null && this.loopB > this.loopA) {
      var a = Math.max(0, Math.min(n - 1, Math.round(this.loopA)));
      var b = Math.max(0, Math.min(n - 1, Math.round(this.loopB)));
      if (b > a) {
        return { start: a, end: b, zoomed: true };
      }
    }
    return { start: 0, end: n - 1, zoomed: false };
  };

  ChartsManager.prototype._resolveEffectiveRole = function (panel) {
    if (panel.overrideRole && TRACK_DEFS[panel.overrideRole]) {
      return panel.overrideRole;
    }
    if (panel.key === 'agl') return this.aglPanelMode;
    if (panel.key === 'gload') return this.gloadPanelMode;
    if (panel.key === 'vehicle') return this.vehiclePanelMode;
    return panel.key;
  };

  ChartsManager.prototype._bindScrub = function (panel) {
    if (!panel.canvas) return;
    var self = this;
    var scrubbing = false;
    var dragLoopStartIdx = null;
    var dragLoopCurIdx = null;
    var dragLoopPanel = null;

    function idxFromEvent(e) {
      if (!self.dataset || !self.dataset.frames.length) return null;
      var rect = panel.canvas.getBoundingClientRect();
      if (rect.width <= 0) return null;
      var dpr = getClampedDpr();
      var padLCss = panel.padL / dpr;
      var plotWCss = panel.plotW > 0 ? (panel.plotW / dpr) : rect.width;
      var t = Math.max(0, Math.min(1, (e.clientX - rect.left - padLCss) / Math.max(1, plotWCss)));
      var role = self._resolveEffectiveRole(panel);
      if (role === 'delta' &&
          self.raceTelemetry && self.raceTelemetry.hasCircuitLaps &&
          Array.isArray(self.raceTelemetry.laps) && self.raceTelemetry.laps.length > 0 &&
          Array.isArray(self.raceTelemetry.sNorm)) {
        var targetLap = self._findLapIndexForFrame(self.currentIndex);
        if (targetLap < 0) targetLap = 0;
        var lp = self.raceTelemetry.laps[targetLap];
        var bestIdx = lp.startIndex;
        var bestErr = Infinity;
        for (var fi = lp.startIndex; fi <= lp.endIndex; fi++) {
          var sv = self.raceTelemetry.sNorm[fi];
          if (typeof sv !== 'number' || !isFinite(sv)) continue;
          var err = Math.abs(sv - t);
          if (err < bestErr) { bestErr = err; bestIdx = fi; }
        }
        return bestIdx;
      }
      var n = self.dataset.frames.length;
      var vr = self._getVisibleIndexRange(n);
      return Math.round(vr.start + t * Math.max(0, vr.end - vr.start));
    }

    function seekFromEvent(e) {
      if (!self.onSeek) return;
      var idx = idxFromEvent(e);
      if (idx !== null) self.onSeek(idx);
    }

    panel.canvas.addEventListener('mousedown', function (e) {
      if (e.shiftKey && self.onSelectLoopRange) {
        var sIdx = idxFromEvent(e);
        if (sIdx !== null) {
          dragLoopStartIdx = sIdx;
          dragLoopCurIdx = sIdx;
          dragLoopPanel = panel;
          self._dragLoop = { startIdx: sIdx, endIdx: sIdx };
          e.preventDefault();
          return;
        }
      }
      scrubbing = true;
      seekFromEvent(e);
    });
    panel.canvas.addEventListener('mousemove', function (e) {
      if (dragLoopStartIdx !== null || scrubbing) return;
      var hIdx = idxFromEvent(e);
      if (hIdx !== null) self.setHoverIndex(hIdx, true);
    });
    panel.canvas.addEventListener('mouseleave', function () {
      if (!scrubbing && dragLoopStartIdx === null && self.hoverIndex !== null) {
        self.setHoverIndex(null, true);
      }
    });
    window.addEventListener('mousemove', function (e) {
      if (dragLoopStartIdx !== null && dragLoopPanel === panel) {
        var cIdx = idxFromEvent(e);
        if (cIdx !== null) {
          dragLoopCurIdx = cIdx;
          self._dragLoop = { startIdx: Math.min(dragLoopStartIdx, cIdx), endIdx: Math.max(dragLoopStartIdx, cIdx) };
          self._blitAllPanels();
        }
        return;
      }
      if (scrubbing) seekFromEvent(e);
    });
    window.addEventListener('mouseup', function () {
      if (dragLoopStartIdx !== null && dragLoopPanel === panel) {
        var aIdx = Math.min(dragLoopStartIdx, dragLoopCurIdx !== null ? dragLoopCurIdx : dragLoopStartIdx);
        var bIdx = Math.max(dragLoopStartIdx, dragLoopCurIdx !== null ? dragLoopCurIdx : dragLoopStartIdx);
        dragLoopStartIdx = null;
        dragLoopCurIdx = null;
        dragLoopPanel = null;
        self._dragLoop = null;
        if (bIdx - aIdx >= 2 && self.onSelectLoopRange) {
          self.onSelectLoopRange(aIdx, bIdx);
        } else {
          self._blitAllPanels();
        }
        return;
      }
      scrubbing = false;
    });
  };

  ChartsManager.prototype._blitAllPanels = function () {
    var dpr = getClampedDpr();
    var n = this.dataset ? this.dataset.frames.length : 0;
    for (var i = 0; i < this.panels.length; i++) {
      var p = this.panels[i];
      if (!p.canvas || !p.ctx || !p.bgCanvas || p.bgDirty) continue;
      this._blitPanelWithPlayhead(p, p.bgWidth, p.bgHeight, dpr, n);
    }
  };

  ChartsManager.prototype.setDebugMode = function (isDebug) {
    var next = Boolean(isDebug);
    if (this.debugMode === next) return;
    this.debugMode = next;
    for (var i = 0; i < this.panels.length; i++) {
      if (this._resolveEffectiveRole(this.panels[i]) === 'speed') this.panels[i].bgDirty = true;
    }
    this.render();
  };

  ChartsManager.prototype.setHoverIndex = function (idx, notify) {
    var next = (typeof idx === 'number' && isFinite(idx) && idx >= 0) ? Math.floor(idx) : null;
    if (this.hoverIndex === next) return;
    this.hoverIndex = next;
    if (next !== null) this._lastHoverIndex = next;
    var dpr = getClampedDpr();
    var n = this.dataset ? this.dataset.frames.length : 0;
    for (var i = 0; i < this.panels.length; i++) {
      var p = this.panels[i];
      if (!p.canvas || !p.ctx || !p.bgCanvas || p.bgDirty) continue;
      this._blitPanelWithPlayhead(p, p.bgWidth, p.bgHeight, dpr, n);
    }
    if (notify && typeof this.onHover === 'function') {
      this.onHover(next);
    }
  };

  ChartsManager.prototype._applyTrackLayout = function (keys, skipNotify) {
    var clean = [];
    var seen = Object.create(null);
    if (Array.isArray(keys)) {
      for (var i = 0; i < keys.length; i++) {
        var k = String(keys[i] || '').toLowerCase();
        if (!TRACK_DEFS[k] || seen[k]) continue;
        seen[k] = true;
        clean.push(k);
        if (clean.length >= 4) break;
      }
    }
    if (clean.length === 0) clean = ['speed', 'agl', 'gload'];

    var prevRoles = {};
    var prevBottom = {};
    for (var pi = 0; pi < this.panels.length; pi++) {
      var pp = this.panels[pi];
      prevRoles[pp.key] = pp.effectiveRole;
      prevBottom[pp.key] = pp.isBottomTrack;
      pp.overrideRole = null;
      pp.isVisibleTrack = false;
      pp.isBottomTrack = false;
      pp.trackOrder = 4;
    }

    var claimed = Object.create(null);
    var assigned = Object.create(null);

    // Prioritize 'env' on canonical 'vehicle' panel (Gate G8) and 'gload' on canonical 'gload' panel
    var passOrder = clean.slice();
    passOrder.sort(function (a, b) {
      function prio(t) {
        if (t === 'env') return 0;
        if (t === 'gload') return 1;
        if (t === 'range') return 2;
        return 3;
      }
      return prio(a) - prio(b);
    });

    for (var p1 = 0; p1 < passOrder.length; p1++) {
      var tk1 = passOrder[p1];
      var def1 = TRACK_DEFS[tk1];
      if (!claimed[def1.canonical] && this.panelByKey[def1.canonical]) {
        var pan1 = this.panelByKey[def1.canonical];
        claimed[def1.canonical] = true;
        assigned[tk1] = pan1;
        pan1.isVisibleTrack = true;
        pan1.overrideRole = null;
        if (def1.canonical === 'agl' && def1.mode) this.aglPanelMode = def1.mode;
        if (def1.canonical === 'gload' && def1.mode) this.gloadPanelMode = def1.mode;
        if (def1.canonical === 'vehicle' && def1.mode) this.vehiclePanelMode = def1.mode;
      }
    }

    for (var p2 = 0; p2 < clean.length; p2++) {
      var tk2 = clean[p2];
      if (assigned[tk2]) continue;
      for (var sp = 0; sp < SPARE_PANEL_PRIORITY.length; sp++) {
        var candKey = SPARE_PANEL_PRIORITY[sp];
        if (claimed[candKey] || !this.panelByKey[candKey]) continue;
        var pan2 = this.panelByKey[candKey];
        claimed[candKey] = true;
        assigned[tk2] = pan2;
        pan2.isVisibleTrack = true;
        pan2.overrideRole = tk2;
        break;
      }
    }

    var lastVisiblePanel = null;
    for (var ord = 0; ord < clean.length; ord++) {
      var tkOrd = clean[ord];
      var panOrd = assigned[tkOrd];
      if (!panOrd) continue;
      panOrd.trackOrder = ord;
      lastVisiblePanel = panOrd;
    }
    if (lastVisiblePanel) lastVisiblePanel.isBottomTrack = true;

    this.activeTracks = clean;

    for (var ci = 0; ci < this.panels.length; ci++) {
      var pDom = this.panels[ci];
      pDom.effectiveRole = this._resolveEffectiveRole(pDom);
      if (pDom.effectiveRole !== prevRoles[pDom.key] || pDom.isBottomTrack !== prevBottom[pDom.key]) {
        pDom.bgDirty = true;
      }
      if (pDom.card) {
        if (pDom.isVisibleTrack) pDom.card.classList.remove('hidden');
        else pDom.card.classList.add('hidden');
        if (pDom.isBottomTrack) pDom.card.classList.add('is-bottom-track');
        else pDom.card.classList.remove('is-bottom-track');
        for (var oc = 0; oc <= 4; oc++) {
          var cls = 'track-order-' + oc;
          if (oc === pDom.trackOrder) pDom.card.classList.add(cls);
          else pDom.card.classList.remove(cls);
        }
        pDom.card.setAttribute('data-active-track', pDom.effectiveRole);
        pDom.card.setAttribute('data-overridden', pDom.overrideRole ? '1' : '0');
      }
    }

    if (!skipNotify && typeof this.onTrackChange === 'function') {
      this.onTrackChange(this.getTrackLayoutSnapshot());
    }
  };

  ChartsManager.prototype.getTrackLayoutSnapshot = function () {
    var panelsOut = [];
    for (var i = 0; i < this.panels.length; i++) {
      var p = this.panels[i];
      panelsOut.push({
        key: p.key,
        effectiveRole: p.effectiveRole,
        overrideRole: p.overrideRole,
        isVisible: p.isVisibleTrack,
        isBottom: p.isBottomTrack,
        order: p.trackOrder
      });
    }
    return {
      activeTracks: this.activeTracks.slice(),
      aglPanelMode: this.aglPanelMode,
      gloadPanelMode: this.gloadPanelMode,
      vehiclePanelMode: this.vehiclePanelMode,
      speedScaleMode: this.speedScaleMode,
      loopZoomEnabled: Boolean(this.loopZoomEnabled),
      loopA: this.loopA,
      loopB: this.loopB,
      panels: panelsOut
    };
  };

  ChartsManager.prototype.setActiveTracks = function (keys) {
    this._applyTrackLayout(keys, false);
    this.render();
    return this.activeTracks.slice();
  };

  ChartsManager.prototype.setSpeedScaleMode = function (mode) {
    var next = mode === 'fps' ? 'fps' : 'ship';
    if (this.speedScaleMode === next) return;
    this.speedScaleMode = next;
    for (var i = 0; i < this.panels.length; i++) {
      if (this.panels[i].effectiveRole === 'speed') this.panels[i].bgDirty = true;
    }
    if (typeof this.onTrackChange === 'function') {
      this.onTrackChange(this.getTrackLayoutSnapshot());
    }
    this.render();
  };

  ChartsManager.prototype.setLoopWindow = function (loopA, loopB, loopEnabled) {
    var nextA = (loopA === null || loopA === undefined || !isFinite(loopA)) ? null : Math.round(loopA);
    var nextB = (loopB === null || loopB === undefined || !isFinite(loopB)) ? null : Math.round(loopB);
    var nextEn = Boolean(loopEnabled);
    var changed = (nextA !== this.loopA || nextB !== this.loopB || nextEn !== this.loopEnabled);
    this.loopA = nextA;
    this.loopB = nextB;
    this.loopEnabled = nextEn;
    if (this.loopZoomEnabled && (this.loopA === null || this.loopB === null || this.loopB <= this.loopA)) {
      this.loopZoomEnabled = false;
      changed = true;
    }
    if (changed) {
      for (var i = 0; i < this.panels.length; i++) {
        this.panels[i].bgDirty = true;
      }
      if (typeof this.onTrackChange === 'function') {
        this.onTrackChange(this.getTrackLayoutSnapshot());
      }
      this.render();
    }
  };

  ChartsManager.prototype.toggleChartLoopZoom = function (force) {
    var canZoom = (this.loopA !== null && this.loopB !== null && this.loopB > this.loopA);
    var next = (typeof force === 'boolean') ? force : !this.loopZoomEnabled;
    if (next && !canZoom) {
      this.loopZoomEnabled = false;
      if (typeof this.onTrackChange === 'function') {
        this.onTrackChange(this.getTrackLayoutSnapshot());
      }
      return false;
    }
    if (this.loopZoomEnabled === next) return this.loopZoomEnabled;
    this.loopZoomEnabled = next;
    for (var i = 0; i < this.panels.length; i++) {
      this.panels[i].bgDirty = true;
    }
    if (typeof this.onTrackChange === 'function') {
      this.onTrackChange(this.getTrackLayoutSnapshot());
    }
    this.render();
    return this.loopZoomEnabled;
  };

  ChartsManager.prototype.setShipMetrics = function (metrics) {
    this.shipMetrics = metrics || null;
    for (var i = 0; i < this.panels.length; i++) {
      var r = this.panels[i].effectiveRole;
      if (r === 'speed' || r === 'gload') this.panels[i].bgDirty = true;
    }
    this.render();
  };

  ChartsManager.prototype.setPhysicsValidation = function (val) {
    this.physicsValidation = val || null;
    for (var i = 0; i < this.panels.length; i++) {
      var r = this.panels[i].effectiveRole;
      if (r === 'speed' || r === 'turnrate' || r === 'gload') this.panels[i].bgDirty = true;
    }
    this.render();
  };

  ChartsManager.prototype.setRaceTelemetry = function (rt) {
    this.raceTelemetry = rt || null;
    for (var i = 0; i < this.panels.length; i++) {
      var r = this.panels[i].effectiveRole;
      if (r === 'speed' || r === 'gload' || r === 'roll' || r === 'delta') this.panels[i].bgDirty = true;
    }
    this.render();
  };

  ChartsManager.prototype._findLapIndexForFrame = function (frameIdx) {
    if (!this.raceTelemetry || !this.raceTelemetry.hasCircuitLaps || !Array.isArray(this.raceTelemetry.laps)) return -1;
    var laps = this.raceTelemetry.laps;
    var found = -1;
    for (var i = 0; i < laps.length; i++) {
      var lp = laps[i];
      if (!lp || lp.isPartial) continue;
      if (frameIdx >= lp.startIndex && frameIdx <= lp.endIndex) found = i;
    }
    return found;
  };

  ChartsManager.prototype.setGLoadPanelMode = function (mode) {
    if (mode !== 'gload' && mode !== 'turnrate' && mode !== 'roll' && mode !== 'delta') return;
    this.gloadPanelMode = mode;
    var p = this.panelByKey.gload;
    if (p) {
      p.overrideRole = null;
      p.effectiveRole = mode;
      p.bgDirty = true;
      if (p.card) p.card.setAttribute('data-active-track', mode);
    }
    if (typeof this.onTrackChange === 'function') {
      this.onTrackChange(this.getTrackLayoutSnapshot());
    }
    this.render();
  };

  ChartsManager.prototype.setDuelDebrief = function (debrief) {
    this.duelDebrief = debrief || null;
    for (var i = 0; i < this.panels.length; i++) {
      if (this.panels[i].effectiveRole === 'range') this.panels[i].bgDirty = true;
    }
    this.render();
  };

  ChartsManager.prototype.setAglPanelMode = function (mode) {
    if (mode !== 'agl' && mode !== 'range') return;
    this.aglPanelMode = mode;
    var p = this.panelByKey.agl;
    if (p) {
      p.overrideRole = null;
      p.effectiveRole = mode;
      p.bgDirty = true;
      if (p.card) p.card.setAttribute('data-active-track', mode);
    }
    if (typeof this.onTrackChange === 'function') {
      this.onTrackChange(this.getTrackLayoutSnapshot());
    }
    this.render();
  };

  ChartsManager.prototype.setVehiclePanelMode = function (mode) {
    if (mode !== 'vehicle' && mode !== 'env') return;
    this.vehiclePanelMode = mode;
    var p = this.panelByKey.vehicle;
    if (p) {
      p.overrideRole = null;
      p.effectiveRole = mode;
      p.bgDirty = true;
      if (p.card) p.card.setAttribute('data-active-track', mode);
    }
    if (typeof this.onTrackChange === 'function') {
      this.onTrackChange(this.getTrackLayoutSnapshot());
    }
    this.render();
  };

  ChartsManager.prototype.refreshTheme = function () {
    if (this.panels) {
      for (var i = 0; i < this.panels.length; i++) {
        this.panels[i].bgDirty = true;
      }
    }
    this.render();
  };

  ChartsManager.prototype.setDataset = function (dataset) {
    this.dataset = dataset;
    var frames = dataset ? dataset.frames : [];
    var n = frames.length;

    var grpcSpeed = new Array(n);
    var ocrSpeed = new Array(n);
    var agl = new Array(n);
    var gload = new Array(n);
    var shieldPct = new Array(n);
    var hullPct = new Array(n);
    var actorGravity = new Array(n);
    var actorPressure = new Array(n);
    var actorHealth = new Array(n);
    var actorHr = new Array(n);
    var boostEngaged = new Array(n);
    var sanitizeG = (global.ScReplayParser && typeof global.ScReplayParser.sanitizeGCurrent === 'function')
      ? global.ScReplayParser.sanitizeGCurrent
      : function (v) { return (typeof v === 'number' && isFinite(v) && Math.abs(v) <= 35.0) ? v : null; };
    var grpcValidCnt = 0;

    for (var i = 0; i < n; i++) {
      var f = frames[i];
      grpcSpeed[i] = f.movement.grpc_speed_mps;
      if (typeof grpcSpeed[i] === 'number' && isFinite(grpcSpeed[i])) grpcValidCnt++;
      ocrSpeed[i] = f.movement.ocr_speed_mps;
      agl[i] = f.location.agl_m;
      gload[i] = sanitizeG(f.movement.g_current);
      shieldPct[i] = f.vehicle.shield_level !== null ? f.vehicle.shield_level * 100.0 : null;
      hullPct[i] = f.vehicle.health !== null ? f.vehicle.health * 100.0 : null;
      actorGravity[i] = (typeof f.actor.gravity === 'number' && isFinite(f.actor.gravity)) ? f.actor.gravity : null;
      actorPressure[i] = (typeof f.actor.pressure === 'number' && isFinite(f.actor.pressure)) ? f.actor.pressure : null;
      actorHealth[i] = f.actor.health;
      actorHr[i] = f.actor.heart_rate;
      boostEngaged[i] = Boolean(f.movement && f.movement.boost_engaged === true);
    }

    this.cachedData = {
      grpcSpeed: grpcSpeed,
      ocrSpeed: ocrSpeed,
      agl: agl,
      gload: gload,
      shieldPct: shieldPct,
      hullPct: hullPct,
      actorGravity: actorGravity,
      actorPressure: actorPressure,
      actorHealth: actorHealth,
      actorHr: actorHr,
      boostEngaged: boostEngaged,
      grpcSpeedCoverage: n > 0 ? (grpcValidCnt / n) : 0
    };

    for (var pi = 0; pi < this.panels.length; pi++) {
      this.panels[pi].bgDirty = true;
    }

    this.render();
  };

  ChartsManager.prototype._resolveRoleConfig = function (role, pal) {
    var d = this.cachedData;
    var cb = pal.isColorblind;
    if (role === 'speed') {
      var isFpsSpd = (this.speedScaleMode === 'fps');
      var hideOcrNoise = Boolean(!this.debugMode && !isFpsSpd && d.grpcSpeedCoverage >= 0.80);
      var spdSeries = hideOcrNoise
        ? [{ values: d.grpcSpeed, color: pal.accent, dashed: false, label: 'gRPC' }]
        : [
            { values: d.grpcSpeed, color: pal.accent, dashed: false, label: 'gRPC' },
            { values: d.ocrSpeed, color: pal.pov, dashed: true, label: 'OCR', excludeFromScale: d.grpcSpeedCoverage >= 0.50 }
          ];
      return {
        role: 'speed',
        series: spdSeries,
        fixedMin: 0,
        fixedMax: isFpsSpd ? 12 : undefined,
        isFpsSpeed: isFpsSpd,
        robustP99: !isFpsSpd,
        emptyMsg: 'No speed telemetry'
      };
    }
    if (role === 'agl') {
      return {
        role: 'agl',
        series: [
          { values: d.agl, color: cb ? pal.pov : '#E2E8F0', dashed: false, label: 'AGL' }
        ],
        fixedMin: undefined,
        fixedMax: undefined,
        emptyMsg: 'No AGL telemetry'
      };
    }
    if (role === 'range') {
      if (!this.duelDebrief || !this.duelDebrief.rangeSeries) {
        return { role: 'range', series: [], emptyMsg: 'Load 2+ players for Range' };
      }
      return {
        role: 'range',
        series: [
          { values: this.duelDebrief.rangeSeries, color: pal.accent, dashed: false, label: 'Range' }
        ],
        fixedMin: 0,
        fixedMax: undefined,
        cpaMarkerIdx: (typeof this.duelDebrief.cpaPovFrameIndex === 'number') ? this.duelDebrief.cpaPovFrameIndex : null,
        cpaMarkerRangeM: (typeof this.duelDebrief.cpaRangeM === 'number') ? this.duelDebrief.cpaRangeM : null,
        emptyMsg: 'No range telemetry'
      };
    }
    if (role === 'gload') {
      return {
        role: 'gload',
        series: [
          { values: d.gload, color: pal.pov, dashed: false, label: 'G' }
        ],
        fixedMin: 0,
        fixedMax: undefined,
        robustP99: true,
        emptyMsg: 'No G-load telemetry'
      };
    }
    if (role === 'turnrate') {
      if (!this.physicsValidation) {
        return { role: 'turnrate', series: [], emptyMsg: 'Load ShipDB for Turn %' };
      }
      return {
        role: 'turnrate',
        series: [
          { values: this.physicsValidation.pitchRatePct, color: pal.pov, dashed: false, label: 'P' },
          { values: this.physicsValidation.yawRatePct, color: pal.accent, dashed: cb, label: 'Y' },
          { values: this.physicsValidation.rollRatePct, color: pal.gvision, dashed: true, label: 'R' }
        ],
        fixedMin: 0,
        fixedMax: 110,
        emptyMsg: 'No turn-rate telemetry'
      };
    }
    if (role === 'roll') {
      if (!this.raceTelemetry || !this.raceTelemetry.rollDeg || !this.raceTelemetry.rollDeg.length) {
        return { role: 'roll', series: [], emptyMsg: 'No attitude telemetry' };
      }
      return {
        role: 'roll',
        series: [
          { values: this.raceTelemetry.rollDeg, color: pal.missile, dashed: false, label: 'Roll', wrapBreakDeg: 150 },
          { values: this.raceTelemetry.pitchDeg, color: pal.pov, dashed: cb, label: 'Pitch' }
        ],
        fixedMin: -180,
        fixedMax: 180,
        exactFixedBounds: true,
        emptyMsg: 'No attitude telemetry'
      };
    }
    if (role === 'delta') {
      return { role: 'delta', isDelta: true, series: [] };
    }
    if (role === 'env') {
      var envSer = [
        { values: d.actorGravity, color: pal.allyAlt, dashed: false, label: 'G' },
        { values: d.actorPressure, color: pal.accent, dashed: cb, label: 'atm' }
      ];
      var hasAnyEnv = false;
      for (var es = 0; es < envSer.length && !hasAnyEnv; es++) {
        var evArr = envSer[es].values;
        for (var ei = 0; ei < evArr.length; ei++) {
          if (typeof evArr[ei] === 'number' && isFinite(evArr[ei])) { hasAnyEnv = true; break; }
        }
      }
      if (!hasAnyEnv) {
        return { role: 'env', series: [], emptyMsg: 'No Env (g/atm) in legacy capture' };
      }
      return {
        role: 'env',
        series: envSer,
        fixedMin: 0,
        fixedMax: 1.25,
        emptyMsg: 'No Env (g/atm)'
      };
    }
    if (role === 'vehicle') {
      return {
        role: 'vehicle',
        series: [
          { values: d.hullPct, color: pal.hull, dashed: false, label: 'Hull' },
          { values: d.shieldPct, color: pal.shield, dashed: cb, label: 'Shld' }
        ],
        fixedMin: 0,
        fixedMax: 100,
        emptyMsg: 'No vehicle telemetry'
      };
    }
    return {
      role: 'actor',
      series: [
        { values: d.actorHealth, color: pal.hp, dashed: false, label: 'HP' },
        { values: d.actorHr, color: pal.target, dashed: cb, label: 'BPM' }
      ],
      fixedMin: 0,
      fixedMax: undefined,
      emptyMsg: 'No actor telemetry'
    };
  };

  ChartsManager.prototype._drawXAxisTicks = function (ctx, padL, plotW, plotH, padT, h, dpr, n, visStart, visEnd, isDelta, pal) {
    ctx.save();
    ctx.fillStyle = pal.textMuted;
    ctx.font = Math.round(8.5 * dpr) + 'px Consolas, monospace';
    ctx.textBaseline = 'bottom';
    var yTxt = h - 2 * dpr;
    var tickCount = plotW >= 520 * dpr ? 7 : (plotW >= 300 * dpr ? 5 : 3);
    var frames = this.dataset ? this.dataset.frames : [];
    for (var ti = 0; ti < tickCount; ti++) {
      var u = tickCount > 1 ? (ti / (tickCount - 1)) : 0;
      var x = padL + u * plotW;
      ctx.textAlign = ti === 0 ? 'left' : (ti === tickCount - 1 ? 'right' : 'center');
      var lbl = '';
      if (isDelta) {
        lbl = Math.round(u * 100) + '%';
      } else if (n > 0 && frames.length) {
        var fi = Math.max(0, Math.min(n - 1, Math.round(visStart + u * Math.max(0, visEnd - visStart))));
        lbl = formatClockAxis(frames[fi].relTimeSec);
      }
      ctx.fillText(lbl, x, yTxt);
    }
    ctx.restore();
  };

  ChartsManager.prototype._renderPanelBackground = function (panel, w, h, dpr, n, events) {
    var bgCanvas = panel.bgCanvas;
    var ctx = panel.bgCtx;
    if (!bgCanvas || !ctx) return;

    if (bgCanvas.width !== w || bgCanvas.height !== h) {
      bgCanvas.width = w;
      bgCanvas.height = h;
    }

    var palBg = getChartPalette();
    ctx.fillStyle = palBg.bg;
    ctx.fillRect(0, 0, w, h);

    var padL = 46 * dpr;
    var padR = 10 * dpr;
    var padT = h >= 58 * dpr ? (16 * dpr) : (10 * dpr);
    var padB = panel.isBottomTrack ? (15 * dpr) : (4 * dpr);
    var plotW = Math.max(10, w - padL - padR);
    var plotH = Math.max(10, h - padT - padB);

    panel.padL = padL;
    panel.padR = padR;
    panel.padT = padT;
    panel.padB = padB;
    panel.plotW = plotW;
    panel.plotH = plotH;
    panel.bgWidth = w;
    panel.bgHeight = h;
    panel.bgDpr = dpr;
    panel.bgDirty = false;
    panel.renderMeta = null;

    var role = this._resolveEffectiveRole(panel);
    panel.effectiveRole = role;

    var vr = this._getVisibleIndexRange(n);
    var visStart = vr.start;
    var visEnd = vr.end;
    var visSpan = Math.max(1, visEnd - visStart);

    // Subtle horizontal grid lines (top, mid, bottom)
    ctx.strokeStyle = palBg.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL + plotW, padT);
    ctx.moveTo(padL, padT + plotH * 0.5);
    ctx.lineTo(padL + plotW, padT + plotH * 0.5);
    ctx.moveTo(padL, padT + plotH);
    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.stroke();

    // Left axis separator hairline
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.beginPath();
    ctx.moveTo(padL, padT);
    ctx.lineTo(padL, padT + plotH);
    ctx.stroke();

    if (n === 0) {
      ctx.fillStyle = palBg.textMuted;
      ctx.font = Math.round(9.5 * dpr) + 'px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('No capture', padL + 8 * dpr, padT + plotH * 0.5);
      return;
    }

    // Draw A-B loop highlight region when not zoomed
    if (!vr.zoomed && role !== 'delta' && this.loopEnabled && this.loopA !== null && this.loopB !== null && this.loopB > this.loopA && n > 1) {
      var laX = padL + (Math.max(0, Math.min(n - 1, this.loopA)) / (n - 1)) * plotW;
      var lbX = padL + (Math.max(0, Math.min(n - 1, this.loopB)) / (n - 1)) * plotW;
      ctx.fillStyle = hexToRgba(palBg.playhead, 0.08);
      ctx.fillRect(laX, padT, Math.max(2, lbX - laX), plotH);
      ctx.strokeStyle = hexToRgba(palBg.playhead, 0.45);
      ctx.lineWidth = Math.max(1, dpr);
      ctx.beginPath();
      ctx.moveTo(laX, padT);
      ctx.lineTo(laX, padT + plotH);
      ctx.moveTo(lbX, padT);
      ctx.lineTo(lbX, padT + plotH);
      ctx.stroke();
    }

    var cfg = this._resolveRoleConfig(role, palBg);

    if (cfg.isDelta) {
      this._lastDeltaLapCount = 0;
      var aheadCol = palBg.hull;
      var behindCol = palBg.target;
      this._lastDeltaAheadColor = aheadCol;
      this._lastDeltaBehindColor = behindCol;
      var rtD = this.raceTelemetry;
      if (!rtD || !rtD.hasCircuitLaps || rtD.completedLapCount < 2 || !Array.isArray(rtD.lapProfiles) || rtD.lapProfiles.length < 2) {
        ctx.fillStyle = palBg.textMuted;
        ctx.font = Math.round(9.5 * dpr) + 'px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('Need 2+ laps for \u0394t(s)', padL + 8 * dpr, padT + plotH * 0.5);
        if (panel.isBottomTrack) {
          this._drawXAxisTicks(ctx, padL, plotW, plotH, padT, h, dpr, n, visStart, visEnd, true, palBg);
        }
        return;
      }
      var maxAbsD = 0.0;
      for (var dl = 0; dl < rtD.lapProfiles.length; dl++) {
        var prof = rtD.lapProfiles[dl];
        if (!prof || prof.isPartial || !Array.isArray(prof.deltaToBestSec)) continue;
        for (var dk = 0; dk < prof.deltaToBestSec.length; dk++) {
          var dv = prof.deltaToBestSec[dk];
          if (typeof dv === 'number' && isFinite(dv) && Math.abs(dv) > maxAbsD) maxAbsD = Math.abs(dv);
        }
      }
      var spanHalf = Math.max(0.25, maxAbsD * 1.15);
      var midY = padT + plotH * 0.5;
      var activeLapIdx = this._findLapIndexForFrame(this.currentIndex);
      this._lastDeltaActiveLapIdx = activeLapIdx;

      var secFracs = Array.isArray(rtD.sectorFracs) ? rtD.sectorFracs : [1.0 / 3.0, 2.0 / 3.0];
      ctx.save();
      ctx.setLineDash([2 * dpr, 3 * dpr]);
      ctx.strokeStyle = palBg.grid;
      ctx.lineWidth = 1.0 * dpr;
      ctx.fillStyle = palBg.textMuted;
      ctx.font = Math.round(8 * dpr) + 'px Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      for (var sfIdx = 0; sfIdx < secFracs.length; sfIdx++) {
        var sf = secFracs[sfIdx];
        if (typeof sf !== 'number' || sf <= 0.01 || sf >= 0.99) continue;
        var sfx = padL + sf * plotW;
        ctx.beginPath();
        ctx.moveTo(sfx, padT);
        ctx.lineTo(sfx, padT + plotH);
        ctx.stroke();
        ctx.fillText('S' + (sfIdx + 1), sfx + 2 * dpr, padT + 2 * dpr);
      }

      ctx.setLineDash([4 * dpr, 3 * dpr]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.lineWidth = 1.1 * dpr;
      ctx.beginPath();
      ctx.moveTo(padL, midY);
      ctx.lineTo(padL + plotW, midY);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.font = Math.round(8.5 * dpr) + 'px Consolas, monospace';
      ctx.fillStyle = behindCol;
      ctx.fillText('+' + spanHalf.toFixed(1) + 's', padL - 5 * dpr, padT + 5 * dpr);
      ctx.fillStyle = palBg.textMuted;
      ctx.fillText('0.0s', padL - 5 * dpr, midY);
      ctx.fillStyle = aheadCol;
      ctx.fillText('-' + spanHalf.toFixed(1) + 's', padL - 5 * dpr, padT + plotH - 5 * dpr);

      var drawnLaps = 0;
      for (var dl2 = 0; dl2 < rtD.lapProfiles.length; dl2++) {
        var lpProf = rtD.lapProfiles[dl2];
        if (!lpProf || lpProf.isPartial || !Array.isArray(lpProf.s) || !Array.isArray(lpProf.deltaToBestSec)) continue;
        drawnLaps++;
        if (lpProf.isBest) continue;
        var isActiveLap = (activeLapIdx < 0) || (dl2 === activeLapIdx);
        ctx.lineWidth = (isActiveLap ? 1.9 : 1.15) * dpr;
        ctx.globalAlpha = isActiveLap ? 0.96 : 0.42;
        var sArrD = lpProf.s;
        var dArrD = lpProf.deltaToBestSec;
        for (var di = 1; di < sArrD.length; di++) {
          var v0d = dArrD[di - 1], v1d = dArrD[di];
          if (typeof v0d !== 'number' || !isFinite(v0d) || typeof v1d !== 'number' || !isFinite(v1d)) continue;
          var x0d = padL + sArrD[di - 1] * plotW;
          var x1d = padL + sArrD[di] * plotW;
          var y0d = midY - (v0d / spanHalf) * (plotH * 0.5);
          var y1d = midY - (v1d / spanHalf) * (plotH * 0.5);
          if ((v0d <= 0 && v1d > 0) || (v0d > 0 && v1d <= 0)) {
            var uCross = (0 - v0d) / (v1d - v0d);
            var xm = x0d + (x1d - x0d) * uCross;
            ctx.strokeStyle = v0d <= 0 ? aheadCol : behindCol;
            ctx.beginPath();
            ctx.moveTo(x0d, y0d);
            ctx.lineTo(xm, midY);
            ctx.stroke();
            ctx.strokeStyle = v1d <= 0 ? aheadCol : behindCol;
            ctx.beginPath();
            ctx.moveTo(xm, midY);
            ctx.lineTo(x1d, y1d);
            ctx.stroke();
          } else {
            ctx.strokeStyle = (v0d <= 0 && v1d <= 0) ? aheadCol : behindCol;
            ctx.beginPath();
            ctx.moveTo(x0d, y0d);
            ctx.lineTo(x1d, y1d);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
      this._lastDeltaLapCount = drawnLaps;
      panel.renderMeta = { isDelta: true, spanHalf: spanHalf, midY: midY, activeLapIdx: activeLapIdx, aheadCol: aheadCol, behindCol: behindCol };
      if (panel.isBottomTrack) {
        this._drawXAxisTicks(ctx, padL, plotW, plotH, padT, h, dpr, n, visStart, visEnd, true, palBg);
      }
      return;
    }

    var activeSeries = cfg.series;
    var activeFixedMin = cfg.fixedMin;
    var activeFixedMax = cfg.fixedMax;
    var refLines = [];
    if (role === 'gload' && this.shipMetrics && this.shipMetrics.physics && this.shipMetrics.physics.maxG > 0) {
      refLines.push({ label: 'MAX G', val: this.shipMetrics.physics.maxG, color: hexToRgba(palBg.target, 0.65) });
    } else if (role === 'turnrate') {
      refLines.push({ label: '100%', val: 100, color: hexToRgba(palBg.target, 0.65) });
    } else if (role === 'roll') {
      refLines.push({ label: '0\u00b0', val: 0, color: 'rgba(148, 163, 184, 0.50)' });
      refLines.push({ label: '+90\u00b0', val: 90, color: hexToRgba(palBg.target, 0.42) });
      refLines.push({ label: '-90\u00b0', val: -90, color: hexToRgba(palBg.target, 0.42) });
    } else if (role === 'env') {
      refLines.push({ label: '1.0', val: 1.0, color: 'rgba(148, 163, 184, 0.50)' });
    }

    if (!activeSeries.length) {
      ctx.fillStyle = palBg.textMuted;
      ctx.font = Math.round(9.5 * dpr) + 'px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(cfg.emptyMsg || 'No telemetry', padL + 8 * dpr, padT + plotH * 0.5);
      if (panel.isBottomTrack) {
        this._drawXAxisTicks(ctx, padL, plotW, plotH, padT, h, dpr, n, visStart, visEnd, false, palBg);
      }
      return;
    }

    var refMaxFloor = 0;
    if (role === 'speed' && !cfg.isFpsSpeed && this.shipMetrics && this.shipMetrics.flight && typeof this.shipMetrics.flight.scmMps === 'number') {
      refMaxFloor = this.shipMetrics.flight.scmMps;
    } else if (role === 'gload' && this.shipMetrics && this.shipMetrics.physics && typeof this.shipMetrics.physics.maxG === 'number') {
      refMaxFloor = Math.min(35, this.shipMetrics.physics.maxG);
    }
    var range = computeMinMax(activeSeries, activeFixedMin, activeFixedMax, visStart, visEnd, (role === 'speed' && cfg.isFpsSpeed) ? 25 : undefined, {
      robustP99: Boolean(cfg.robustP99),
      refMaxFloor: refMaxFloor,
      exactFixedBounds: Boolean(cfg.exactFixedBounds)
    });
    if (role === 'speed') {
      this._lastSpeedRefLinesCount = 0;
    }
    if (role === 'speed' && !cfg.isFpsSpeed && this.shipMetrics && this.shipMetrics.flight) {
      var flt = this.shipMetrics.flight;
      if (typeof flt.scmMps === 'number' && isFinite(flt.scmMps) && flt.scmMps > 0) {
        refLines.push({ label: 'SCM', val: flt.scmMps, color: hexToRgba(palBg.hull, 0.78) });
      }
      if (typeof flt.boostForwardMps === 'number' && isFinite(flt.boostForwardMps) && flt.boostForwardMps > 0) {
        refLines.push({ label: 'BST', val: flt.boostForwardMps, color: hexToRgba(palBg.accent, 0.78) });
      }
      if (typeof flt.maxMps === 'number' && isFinite(flt.maxMps) && flt.maxMps > 0) {
        refLines.push({ label: 'MAX', val: flt.maxMps, color: hexToRgba(palBg.target, 0.70) });
      }
      if (range.valid && refLines.length > 0) {
        var origMax = range.max;
        if (typeof flt.scmMps === 'number' && flt.scmMps > range.max && flt.scmMps <= Math.max(origMax * 2.5, 400)) {
          range.max = flt.scmMps * 1.08;
        }
        if (typeof flt.boostForwardMps === 'number' && flt.boostForwardMps > range.max && flt.boostForwardMps <= origMax * 1.6) {
          range.max = flt.boostForwardMps * 1.08;
        }
      }
    }

    if (!range.valid) {
      ctx.fillStyle = palBg.textMuted;
      ctx.font = Math.round(9.5 * dpr) + 'px monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(cfg.emptyMsg || 'No telemetry', padL + 8 * dpr, padT + plotH * 0.5);
    } else {
      var span = Math.max(1e-6, range.max - range.min);

      if (role === 'speed' && !cfg.isFpsSpeed && this.physicsValidation && this.physicsValidation.overspeedFlags) {
        var osFlags = this.physicsValidation.overspeedFlags;
        ctx.fillStyle = hexToRgba(palBg.target, 0.75);
        for (var osi = visStart; osi <= Math.min(visEnd, osFlags.length - 1); osi++) {
          if (!osFlags[osi]) continue;
          var osx = n > 1 ? padL + ((osi - visStart) / visSpan) * plotW : padL + plotW * 0.5;
          ctx.fillRect(osx - 1 * dpr, padT, Math.max(2 * dpr, plotW / Math.max(1, visSpan)), 3.5 * dpr);
        }
      }

      if (refLines.length > 0) {
        ctx.save();
        ctx.setLineDash([4 * dpr, 3 * dpr]);
        ctx.lineWidth = 1.0 * dpr;
        ctx.font = Math.round(8 * dpr) + 'px Consolas, monospace';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        var drawnRef = 0;
        for (var rf = 0; rf < refLines.length; rf++) {
          var rl = refLines[rf];
          if (rl.val < range.min || rl.val > range.max) continue;
          var ry = padT + plotH - ((rl.val - range.min) / span) * plotH;
          ctx.strokeStyle = rl.color;
          ctx.beginPath();
          ctx.moveTo(padL, ry);
          ctx.lineTo(padL + plotW, ry);
          ctx.stroke();
          ctx.fillStyle = rl.color;
          var labelY = Math.max(padT + 9 * dpr, ry - 1.5 * dpr);
          var lblTxt = rl.label === '100%' ? '100%' : (rl.label + ' ' + Math.round(rl.val));
          ctx.fillText(lblTxt, padL + plotW - 3 * dpr, labelY);
          drawnRef++;
        }
        ctx.restore();
        if (role === 'speed') {
          this._lastSpeedRefLinesCount = drawnRef;
        }
      }

      // Subtle background highlight bands: Boost active (speed) & >5G load (gload)
      if (role === 'speed' && !cfg.isFpsSpeed && this.cachedData.boostEngaged && this.cachedData.boostEngaged.length) {
        var bFlags = this.cachedData.boostEngaged;
        ctx.fillStyle = hexToRgba(palBg.playhead, 0.09);
        var bStart = -1;
        for (var bi = visStart; bi <= visEnd + 1; bi++) {
          var isOn = (bi <= visEnd && bi < bFlags.length && bFlags[bi]);
          if (isOn && bStart < 0) bStart = bi;
          else if (!isOn && bStart >= 0) {
            var bx0 = padL + ((bStart - visStart) / visSpan) * plotW;
            var bx1 = padL + ((bi - visStart) / visSpan) * plotW;
            ctx.fillRect(bx0, padT, Math.max(1.5 * dpr, bx1 - bx0), plotH);
            bStart = -1;
          }
        }
      } else if (role === 'gload' && this.cachedData.gload && this.cachedData.gload.length) {
        var gFlags = this.cachedData.gload;
        ctx.fillStyle = hexToRgba(palBg.target, 0.08);
        var gStart = -1;
        for (var gi = visStart; gi <= visEnd + 1; gi++) {
          var gHi = (gi <= visEnd && gi < gFlags.length && typeof gFlags[gi] === 'number' && Math.abs(gFlags[gi]) > 5.0);
          if (gHi && gStart < 0) gStart = gi;
          else if (!gHi && gStart >= 0) {
            var gx0 = padL + ((gStart - visStart) / visSpan) * plotW;
            var gx1 = padL + ((gi - visStart) / visSpan) * plotW;
            ctx.fillRect(gx0, padT, Math.max(1.5 * dpr, gx1 - gx0), plotH);
            gStart = -1;
          }
        }
      }

      // Draw series curves inside visible window (with translucent area fill on primary + Roll wrap break)
      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, padT - 1, plotW, plotH + 2);
      ctx.clip();
      var baseZeroY = Math.max(padT, Math.min(padT + plotH, padT + plotH - ((0 - range.min) / span) * plotH));
      for (var s = 0; s < activeSeries.length; s++) {
        var ser = activeSeries[s];
        var wrapBreak = typeof ser.wrapBreakDeg === 'number' ? ser.wrapBreakDeg : 0;
        if (s === 0 && !ser.dashed && wrapBreak <= 0) {
          ctx.fillStyle = hexToRgba(ser.color, 0.10);
          ctx.beginPath();
          var fillOpen = false;
          var firstFx = padL, lastFx = padL;
          for (var fiFill = visStart; fiFill <= visEnd; fiFill++) {
            var fv = ser.values[fiFill];
            if (typeof fv !== 'number' || !isFinite(fv)) {
              if (fillOpen) {
                ctx.lineTo(lastFx, baseZeroY);
                ctx.lineTo(firstFx, baseZeroY);
                ctx.closePath();
                ctx.fill();
                ctx.beginPath();
                fillOpen = false;
              }
              continue;
            }
            var fx = visEnd > visStart ? padL + ((fiFill - visStart) / visSpan) * plotW : padL + plotW * 0.5;
            var fy = padT + plotH - ((fv - range.min) / span) * plotH;
            if (!fillOpen) {
              firstFx = fx;
              ctx.moveTo(fx, baseZeroY);
              ctx.lineTo(fx, fy);
              fillOpen = true;
            } else {
              ctx.lineTo(fx, fy);
            }
            lastFx = fx;
          }
          if (fillOpen) {
            ctx.lineTo(lastFx, baseZeroY);
            ctx.lineTo(firstFx, baseZeroY);
            ctx.closePath();
            ctx.fill();
          }
        }

        ctx.strokeStyle = ser.color;
        ctx.lineWidth = (s === 0 ? 1.65 : 1.25) * dpr;
        if (ser.dashed) ctx.setLineDash([4 * dpr, 3 * dpr]);
        else ctx.setLineDash([]);
        ctx.beginPath();
        var penDown = false;
        var prevValidVal = null;
        for (var i = visStart; i <= visEnd; i++) {
          var val = ser.values[i];
          if (typeof val !== 'number' || !isFinite(val)) {
            penDown = false;
            prevValidVal = null;
            continue;
          }
          if (wrapBreak > 0 && prevValidVal !== null && Math.abs(val - prevValidVal) > wrapBreak) {
            penDown = false;
          }
          var x = visEnd > visStart ? padL + ((i - visStart) / visSpan) * plotW : padL + plotW * 0.5;
          var y = padT + plotH - ((val - range.min) / span) * plotH;
          if (!penDown) {
            ctx.moveTo(x, y);
            penDown = true;
          } else {
            ctx.lineTo(x, y);
          }
          prevValidVal = val;
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();

      // Indicator badge when robust P99 auto-scale clipped extreme spike(s)
      if (range.robustClipped && range.clippedMaxCount > 0) {
        ctx.save();
        ctx.fillStyle = hexToRgba(palBg.warn, 0.90);
        ctx.font = 'bold ' + Math.round(7.8 * dpr) + 'px Consolas, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText('\u2191 ' + formatCompact(range.rawMax) + ' (' + range.clippedMaxCount + ' pk)', padL + 5 * dpr, padT + 2 * dpr);
        ctx.restore();
      }

      // Left axis tabular scale labels (max / mid / min)
      var midVal = role === 'roll' ? 0 : (range.max + range.min) * 0.5;
      ctx.fillStyle = palBg.textMuted;
      ctx.font = Math.round(8.5 * dpr) + 'px Consolas, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(role === 'roll' ? '+180\u00b0' : formatCompact(range.max), padL - 5 * dpr, padT + 5 * dpr);
      if (plotH >= 36 * dpr) {
        ctx.fillText(role === 'roll' ? '0\u00b0' : formatCompact(midVal), padL - 5 * dpr, padT + plotH * 0.5);
      }
      ctx.fillText(role === 'roll' ? '-180\u00b0' : formatCompact(range.min), padL - 5 * dpr, padT + plotH - 4 * dpr);

      if (typeof cfg.cpaMarkerIdx === 'number' && n > 1 && cfg.cpaMarkerIdx >= visStart && cfg.cpaMarkerIdx <= visEnd) {
        var cpaX = padL + ((cfg.cpaMarkerIdx - visStart) / visSpan) * plotW;
        ctx.save();
        ctx.setLineDash([3 * dpr, 2 * dpr]);
        ctx.strokeStyle = hexToRgba(palBg.playhead, 0.9);
        ctx.lineWidth = 1.2 * dpr;
        ctx.beginPath();
        ctx.moveTo(cpaX, padT);
        ctx.lineTo(cpaX, padT + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = palBg.overlayText;
        ctx.font = Math.round(8.5 * dpr) + 'px Consolas, monospace';
        ctx.textAlign = cpaX > padL + plotW * 0.72 ? 'right' : 'left';
        ctx.textBaseline = 'top';
        var cpaLblX = cpaX > padL + plotW * 0.72 ? (cpaX - 4 * dpr) : (cpaX + 4 * dpr);
        ctx.fillText('CPA ' + Math.round(cfg.cpaMarkerRangeM) + 'm', cpaLblX, padT + 3 * dpr);
        ctx.restore();
      }

      if ((role === 'speed' || role === 'gload' || role === 'roll') &&
          this.raceTelemetry && this.raceTelemetry.hasCircuitLaps &&
          Array.isArray(this.raceTelemetry.laps) && n > 1) {
        ctx.save();
        ctx.font = Math.round(7.8 * dpr) + 'px Consolas, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        var secFracsBg = Array.isArray(this.raceTelemetry.sectorFracs) ? this.raceTelemetry.sectorFracs : [1 / 3, 2 / 3];
        for (var lmi = 0; lmi < this.raceTelemetry.laps.length; lmi++) {
          var lapM = this.raceTelemetry.laps[lmi];
          if (!lapM || lapM.isPartial) continue;
          if (lapM.startIndex >= visStart && lapM.startIndex <= visEnd) {
            var lxM = padL + ((lapM.startIndex - visStart) / visSpan) * plotW;
            ctx.setLineDash([2 * dpr, 2 * dpr]);
            ctx.strokeStyle = lapM.isBest ? hexToRgba(palBg.hull, 0.72) : hexToRgba(palBg.pov, 0.48);
            ctx.lineWidth = 1.0 * dpr;
            ctx.beginPath();
            ctx.moveTo(lxM, padT);
            ctx.lineTo(lxM, padT + plotH);
            ctx.stroke();
            ctx.fillStyle = lapM.isBest ? hexToRgba(palBg.hull, 0.92) : hexToRgba(palBg.pov, 0.85);
            ctx.fillText('Lap ' + lapM.lapNumber, lxM + 2 * dpr, padT + 2 * dpr);
          }
          // Subtle sector S1 / S2 vertical dividers inside each lap
          var lSpan = lapM.endIndex - lapM.startIndex;
          if (lSpan >= 12) {
            ctx.setLineDash([1.5 * dpr, 4 * dpr]);
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
            ctx.lineWidth = 0.8 * dpr;
            for (var sfi = 0; sfi < secFracsBg.length; sfi++) {
              var sIdxEst = Math.round(lapM.startIndex + lSpan * secFracsBg[sfi]);
              if (sIdxEst <= visStart || sIdxEst >= visEnd) continue;
              var sxEst = padL + ((sIdxEst - visStart) / visSpan) * plotW;
              ctx.beginPath();
              ctx.moveTo(sxEst, padT);
              ctx.lineTo(sxEst, padT + plotH);
              ctx.stroke();
            }
          }
        }
        ctx.restore();
      }

      panel.renderMeta = {
        role: role,
        series: activeSeries,
        range: range,
        isFpsSpeed: Boolean(cfg.isFpsSpeed),
        visStart: visStart,
        visEnd: visEnd,
        visSpan: visSpan
      };
    }

    // Event ticks inside visible range
    for (var ei = 0; ei < events.length; ei++) {
      var ev = events[ei];
      if (ev.frameIndex < visStart || ev.frameIndex > visEnd) continue;
      var ex = visEnd > visStart ? padL + ((ev.frameIndex - visStart) / visSpan) * plotW : padL + plotW * 0.5;
      ctx.strokeStyle = global.ScReplayParser.getEventHex(ev.shortType);
      ctx.lineWidth = 1.4 * dpr;
      ctx.beginPath();
      ctx.moveTo(ex, padT);
      ctx.lineTo(ex, padT + 4 * dpr);
      ctx.stroke();
    }

    var combatEvents = (this.dataset && this.dataset.combatEventsIndex) ? this.dataset.combatEventsIndex : [];
    for (var ci = 0; ci < combatEvents.length; ci++) {
      var cev = combatEvents[ci];
      if (cev.frameIndex < visStart || cev.frameIndex > visEnd) continue;
      var cx2 = visEnd > visStart ? padL + ((cev.frameIndex - visStart) / visSpan) * plotW : padL + plotW * 0.5;
      ctx.strokeStyle = global.ScReplayParser.getCombatEventHex(cev.rawType);
      ctx.lineWidth = 1.3 * dpr;
      ctx.beginPath();
      ctx.moveTo(cx2, padT + plotH - 4 * dpr);
      ctx.lineTo(cx2, padT + plotH);
      ctx.stroke();
    }

    if (panel.isBottomTrack) {
      this._drawXAxisTicks(ctx, padL, plotW, plotH, padT, h, dpr, n, visStart, visEnd, false, palBg);
    }
  };

  ChartsManager.prototype._formatLiveBadge = function (meta, idx) {
    if (!meta) return null;
    if (meta.isDelta) {
      var rtD = this.raceTelemetry;
      if (!rtD || !Array.isArray(rtD.lapProfiles) || !Array.isArray(rtD.sNorm)) return null;
      var li = meta.activeLapIdx;
      if (li < 0 || !rtD.lapProfiles[li]) return null;
      var lp = rtD.lapProfiles[li];
      var sCur = rtD.sNorm[idx];
      if (typeof sCur !== 'number' || !isFinite(sCur) || !Array.isArray(lp.deltaToBestSec) || !lp.deltaToBestSec.length) return null;
      var di = Math.max(0, Math.min(lp.deltaToBestSec.length - 1, Math.round(sCur * (lp.deltaToBestSec.length - 1))));
      var dv = lp.deltaToBestSec[di];
      if (typeof dv !== 'number' || !isFinite(dv)) return null;
      return {
        text: (dv >= 0 ? '+' : '') + dv.toFixed(2) + ' s',
        valColor: dv <= 0 ? meta.aheadCol : meta.behindCol,
        yNorm: 0.5 - Math.max(-0.95, Math.min(0.95, dv / Math.max(0.25, meta.spanHalf))) * 0.5
      };
    }

    var ser = meta.series || [];
    var r = meta.role;
    function readAt(si) {
      if (!ser[si] || !ser[si].values) return null;
      var v = ser[si].values[idx];
      return (typeof v === 'number' && isFinite(v)) ? v : null;
    }

    var v0 = readAt(0);
    var v1 = readAt(1);
    var primary = v0 !== null ? v0 : v1;
    var text = '';
    if (r === 'speed') {
      if (primary === null) return null;
      text = meta.isFpsSpeed
        ? (primary.toFixed(1) + ' m/s' + (primary >= 4.2 ? ' (SPRINT)' : ''))
        : (Math.round(primary) + ' m/s');
    } else if (r === 'agl') {
      if (v0 === null) return null;
      text = Math.round(v0) + ' m';
    } else if (r === 'range') {
      if (v0 === null) return null;
      var cl = '';
      if (idx > 0 && ser[0].values[idx - 1] !== null && isFinite(ser[0].values[idx - 1]) &&
          this.dataset && this.dataset.frames[idx] && this.dataset.frames[idx - 1]) {
        var dt = this.dataset.frames[idx].relTimeSec - this.dataset.frames[idx - 1].relTimeSec;
        if (dt > 1e-3 && dt < 2.0) {
          var rate = (v0 - ser[0].values[idx - 1]) / dt;
          if (isFinite(rate)) cl = ' \u00b7 ' + (rate >= 0 ? '+' : '') + Math.round(rate) + ' m/s';
        }
      }
      text = Math.round(v0) + ' m' + cl;
    } else if (r === 'gload') {
      if (v0 === null) return null;
      text = v0.toFixed(1) + ' G';
    } else if (r === 'turnrate') {
      var pTxt = v0 !== null ? ('P ' + Math.round(v0) + '%') : 'P --';
      var yTxt = v1 !== null ? ('Y ' + Math.round(v1) + '%') : 'Y --';
      text = pTxt + ' \u00b7 ' + yTxt;
    } else if (r === 'roll') {
      if (v0 === null && v1 === null) return null;
      text = (v0 !== null ? (Math.round(v0) + '\u00b0') : '--') + (v1 !== null ? (' / ' + Math.round(v1) + '\u00b0') : '');
    } else if (r === 'env') {
      if (v0 === null && v1 === null) return null;
      text = (v0 !== null ? v0.toFixed(2) + ' G' : '--') + ' \u00b7 ' + (v1 !== null ? v1.toFixed(2) + ' atm' : '--');
    } else if (r === 'vehicle') {
      if (v0 === null && v1 === null) return null;
      text = 'H ' + (v0 !== null ? Math.round(v0) + '%' : '--') + ' \u00b7 S ' + (v1 !== null ? Math.round(v1) + '%' : '--');
    } else if (r === 'actor') {
      if (v0 === null && v1 === null) return null;
      text = (v0 !== null ? Math.round(v0) + ' HP' : '--') + ' \u00b7 ' + (v1 !== null ? Math.round(v1) + ' BPM' : '--');
    }
    if (!text) return null;
    var span = Math.max(1e-6, meta.range.max - meta.range.min);
    var yNorm = primary !== null ? (1 - Math.max(0, Math.min(1, (primary - meta.range.min) / span))) : 0.5;
    return { text: text, valColor: null, yNorm: yNorm };
  };

  ChartsManager.prototype._blitPanelWithPlayhead = function (panel, w, h, dpr, n) {
    var ctx = panel.ctx;
    ctx.drawImage(panel.bgCanvas, 0, 0);
    if (n === 0) return;

    var pal = getChartPalette();
    var padL = panel.padL;
    var padT = panel.padT;
    var plotW = panel.plotW;
    var plotH = panel.plotH;
    var meta = panel.renderMeta;
    var role = this._resolveEffectiveRole(panel);
    var cx = null;

    if (role === 'delta') {
      if (this.raceTelemetry && Array.isArray(this.raceTelemetry.sNorm)) {
        var sCur = this.raceTelemetry.sNorm[this.currentIndex];
        if (typeof sCur === 'number' && isFinite(sCur)) {
          cx = padL + Math.max(0, Math.min(1, sCur)) * plotW;
        }
      }
      if (cx === null) return;
    } else {
      var vr = this._getVisibleIndexRange(n);
      if (vr.zoomed && (this.currentIndex < vr.start || this.currentIndex > vr.end)) {
        return;
      }
      var visSpan = Math.max(1, vr.end - vr.start);
      cx = vr.end > vr.start ? padL + ((this.currentIndex - vr.start) / visSpan) * plotW : padL + plotW * 0.5;
    }

    // Shared amber #F59E0B playhead with soft halo
    ctx.save();
    ctx.strokeStyle = hexToRgba(pal.playhead, 0.24);
    ctx.lineWidth = 4 * dpr;
    ctx.beginPath();
    ctx.moveTo(cx, padT);
    ctx.lineTo(cx, padT + plotH);
    ctx.stroke();

    ctx.strokeStyle = pal.playhead;
    ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, padT + plotH);
    ctx.stroke();

    // Active sample dots on series curves
    if (meta && !meta.isDelta && meta.series && meta.range) {
      var span = Math.max(1e-6, meta.range.max - meta.range.min);
      for (var si = 0; si < meta.series.length; si++) {
        var sObj = meta.series[si];
        var sv = sObj.values ? sObj.values[this.currentIndex] : null;
        if (typeof sv !== 'number' || !isFinite(sv)) continue;
        var sy = padT + plotH - ((sv - meta.range.min) / span) * plotH;
        ctx.fillStyle = pal.bg;
        ctx.beginPath();
        ctx.arc(cx, sy, 3.6 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = sObj.color;
        ctx.beginPath();
        ctx.arc(cx, sy, 2.3 * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Live value pill badge drawn to the right of cursor (auto-flips left near right edge)
    var badge = this._formatLiveBadge(meta, this.currentIndex);
    if (badge && badge.text && plotH >= 24 * dpr) {
      ctx.font = 'bold ' + Math.round(9 * dpr) + 'px Consolas, monospace';
      var textW = ctx.measureText(badge.text).width;
      var padX = 5 * dpr;
      var badgeW = textW + padX * 2;
      var badgeH = 14 * dpr;
      var bx = cx + 7 * dpr;
      if (bx + badgeW > w - 3 * dpr) {
        bx = cx - 7 * dpr - badgeW;
      }
      bx = Math.max(padL + 2 * dpr, bx);
      var by = padT + badge.yNorm * plotH - badgeH * 0.5;
      by = Math.max(padT + 1 * dpr, Math.min(padT + plotH - badgeH - 1 * dpr, by));
      var rPx = 3 * dpr;

      ctx.fillStyle = 'rgba(14, 18, 26, 0.92)';
      ctx.strokeStyle = hexToRgba(pal.playhead, 0.72);
      ctx.lineWidth = Math.max(1, 0.9 * dpr);
      ctx.beginPath();
      ctx.moveTo(bx + rPx, by);
      ctx.lineTo(bx + badgeW - rPx, by);
      ctx.quadraticCurveTo(bx + badgeW, by, bx + badgeW, by + rPx);
      ctx.lineTo(bx + badgeW, by + badgeH - rPx);
      ctx.quadraticCurveTo(bx + badgeW, by + badgeH, bx + badgeW - rPx, by + badgeH);
      ctx.lineTo(bx + rPx, by + badgeH);
      ctx.quadraticCurveTo(bx, by + badgeH, bx, by + badgeH - rPx);
      ctx.lineTo(bx, by + rPx);
      ctx.quadraticCurveTo(bx, by, bx + rPx, by);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = badge.valColor || pal.overlayText;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge.text, bx + padX, by + badgeH * 0.5 + 0.5 * dpr);
    }

    // Subtle bidirectional scrub-hover hairline + synced value readout (does NOT move playhead)
    if (this.hoverIndex !== null && this.hoverIndex !== this.currentIndex && this.hoverIndex >= 0 && this.hoverIndex < n) {
      var hx = null;
      if (role === 'delta') {
        if (this.raceTelemetry && Array.isArray(this.raceTelemetry.sNorm)) {
          var sHov = this.raceTelemetry.sNorm[this.hoverIndex];
          if (typeof sHov === 'number' && isFinite(sHov)) {
            hx = padL + Math.max(0, Math.min(1, sHov)) * plotW;
          }
        }
      } else {
        var vrH = this._getVisibleIndexRange(n);
        if (this.hoverIndex >= vrH.start && this.hoverIndex <= vrH.end) {
          var visSpanH = Math.max(1, vrH.end - vrH.start);
          hx = vrH.end > vrH.start ? padL + ((this.hoverIndex - vrH.start) / visSpanH) * plotW : padL + plotW * 0.5;
        }
      }
      if (hx !== null) {
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.52)';
        ctx.lineWidth = Math.max(1, 1.0 * dpr);
        ctx.setLineDash([3 * dpr, 3 * dpr]);
        ctx.beginPath();
        ctx.moveTo(hx, padT);
        ctx.lineTo(hx, padT + plotH);
        ctx.stroke();
        ctx.setLineDash([]);

        var hBadge = this._formatLiveBadge(meta, this.hoverIndex);
        if (hBadge && hBadge.text && plotH >= 24 * dpr) {
          var deltaSuffix = '';
          if (meta && !meta.isDelta && meta.series && meta.series[0] && meta.series[0].values) {
            var hv0 = meta.series[0].values[this.hoverIndex];
            var cv0 = meta.series[0].values[this.currentIndex];
            if (typeof hv0 === 'number' && isFinite(hv0) && typeof cv0 === 'number' && isFinite(cv0)) {
              var dfv = hv0 - cv0;
              if (Math.abs(dfv) >= 0.05) {
                deltaSuffix = ' (' + (dfv >= 0 ? '+' : '') + formatCompact(dfv) + ')';
              }
            }
          }
          var hText = hBadge.text + deltaSuffix;
          ctx.font = Math.round(8.2 * dpr) + 'px Consolas, monospace';
          var hw = ctx.measureText(hText).width + 8 * dpr;
          var hh = 13 * dpr;
          var hbx = hx + 6 * dpr;
          if (hbx + hw > w - 3 * dpr) hbx = hx - 6 * dpr - hw;
          hbx = Math.max(padL + 2 * dpr, hbx);
          var hby = Math.max(padT + 1 * dpr, padT + 2 * dpr);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
          ctx.lineWidth = Math.max(1, 0.8 * dpr);
          ctx.fillRect(hbx, hby, hw, hh);
          ctx.strokeRect(hbx, hby, hw, hh);
          ctx.fillStyle = hBadge.valColor || '#E2E8F0';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(hText, hbx + 4 * dpr, hby + hh * 0.5 + 0.3 * dpr);
        }
      }
    }

    // Shift+drag A-B loop selection preview
    if (this._dragLoop && role !== 'delta' && n > 1) {
      var vrD = this._getVisibleIndexRange(n);
      var visSpanD = Math.max(1, vrD.end - vrD.start);
      var ds = Math.max(vrD.start, Math.min(vrD.end, this._dragLoop.startIdx));
      var de = Math.max(vrD.start, Math.min(vrD.end, this._dragLoop.endIdx));
      var dx0 = padL + ((ds - vrD.start) / visSpanD) * plotW;
      var dx1 = padL + ((de - vrD.start) / visSpanD) * plotW;
      ctx.fillStyle = hexToRgba(pal.playhead, 0.16);
      ctx.fillRect(dx0, padT, Math.max(2, dx1 - dx0), plotH);
      ctx.strokeStyle = pal.playhead;
      ctx.lineWidth = Math.max(1, 1.2 * dpr);
      ctx.beginPath();
      ctx.moveTo(dx0, padT);
      ctx.lineTo(dx0, padT + plotH);
      ctx.moveTo(dx1, padT);
      ctx.lineTo(dx1, padT + plotH);
      ctx.stroke();
    }
    ctx.restore();
  };

  ChartsManager.prototype._isDockCollapsed = function () {
    if (typeof document === 'undefined') return false;
    var dock = document.getElementById('chartsContainer');
    if (dock && dock.classList.contains('hidden')) return true;
    var shell = document.getElementById('appShell');
    if (shell && shell.getAttribute('data-dock-h') === 'collapsed') return true;
    return false;
  };

  ChartsManager.prototype.setFrameIndex = function (idx) {
    this.currentIndex = idx;
    if (this._isDockCollapsed()) return;
    var dpr = getClampedDpr();
    var n = this.dataset ? this.dataset.frames.length : 0;

    if (this.panels) {
      var curLapIdx = this._findLapIndexForFrame(idx);
      for (var dIdx = 0; dIdx < this.panels.length; dIdx++) {
        var dp = this.panels[dIdx];
        if (dp.isVisibleTrack === false || (dp.card && dp.card.classList.contains('hidden'))) continue;
        if (dp.effectiveRole === 'delta' && curLapIdx !== this._lastDeltaActiveLapIdx) {
          dp.bgDirty = true;
        }
      }
    }

    for (var pIdx = 0; pIdx < this.panels.length; pIdx++) {
      var panel = this.panels[pIdx];
      if (panel.isVisibleTrack === false || (panel.card && panel.card.classList.contains('hidden'))) continue;
      var canvas = panel.canvas;
      if (!canvas || !panel.ctx) continue;
      if (!panel.bgCanvas || !panel.bgCtx || panel.bgDirty ||
          panel.bgDpr !== dpr || panel.bgWidth !== canvas.width || panel.bgHeight !== canvas.height) {
        this.render();
        return;
      }
    }

    for (var i = 0; i < this.panels.length; i++) {
      var p = this.panels[i];
      if (p.isVisibleTrack === false || (p.card && p.card.classList.contains('hidden'))) continue;
      if (!p.canvas || !p.ctx) continue;
      this._blitPanelWithPlayhead(p, p.bgWidth, p.bgHeight, dpr, n);
    }

    this.renderCount++;
  };

  ChartsManager.prototype.render = function () {
    var dpr = getClampedDpr();
    var n = this.dataset ? this.dataset.frames.length : 0;
    var events = this.dataset ? this.dataset.eventsIndex : [];

    for (var pIdx = 0; pIdx < this.panels.length; pIdx++) {
      var panel = this.panels[pIdx];
      if (panel.isVisibleTrack === false || (panel.card && panel.card.classList.contains('hidden'))) continue;
      var canvas = panel.canvas;
      var ctx = panel.ctx;
      if (!canvas || !ctx) continue;

      var rect = canvas.getBoundingClientRect();
      var w = rect.width >= 10 ? Math.floor(rect.width * dpr) : Math.max(240, Math.floor(240 * dpr));
      var h = rect.height >= 10 ? Math.floor(rect.height * dpr) : Math.max(64, Math.floor(64 * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      if (panel.bgCanvas && panel.bgCtx) {
        if (panel.bgDirty || panel.bgWidth !== w || panel.bgHeight !== h || panel.bgDpr !== dpr) {
          this._renderPanelBackground(panel, w, h, dpr, n, events);
        }
        this._blitPanelWithPlayhead(panel, w, h, dpr, n);
      }
    }

    this.renderCount++;
  };

  ChartsManager.prototype.getDiagnostics = function () {
    var nonEmpty = 0;
    for (var i = 0; i < this.panels.length; i++) {
      var c = this.panels[i].canvas;
      if (c && c.width > 10 && c.height > 10) nonEmpty++;
    }
    var n = this.dataset ? this.dataset.frames.length : 0;
    var vr = this._getVisibleIndexRange(n);
    return {
      panelCount: this.panels.length,
      nonEmptyCanvases: nonEmpty,
      activeTracks: this.activeTracks.slice(),
      speedScaleMode: this.speedScaleMode,
      loopZoomEnabled: Boolean(this.loopZoomEnabled),
      visibleStartIndex: vr.start,
      visibleEndIndex: vr.end,
      speedRefLinesCount: this._lastSpeedRefLinesCount,
      aglPanelMode: this.aglPanelMode,
      gloadPanelMode: this.gloadPanelMode,
      vehiclePanelMode: this.vehiclePanelMode,
      deltaLapCount: this._lastDeltaLapCount,
      deltaAheadColor: this._lastDeltaAheadColor,
      deltaBehindColor: this._lastDeltaBehindColor,
      hoverIndex: this.hoverIndex,
      lastHoverIndex: this._lastHoverIndex,
      renderCount: this.renderCount
    };
  };

  ChartsManager.TRACK_DEFS = TRACK_DEFS;
  global.ScReplayCharts = ChartsManager;
  global.ApsilReplayCharts = ChartsManager;
})(window);
