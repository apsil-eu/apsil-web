(function (global) {
  'use strict';

  function project2D(p, plane) {
    if (!p) return null;
    if (plane === 'xz') return { u: p.x, v: p.z };
    if (plane === 'yz') return { u: p.y, v: p.z };
    return { u: p.x, v: p.y };
  }

  function planeLabels(plane) {
    if (plane === 'xz') return { u: 'X (m)', v: 'Z (m)' };
    if (plane === 'yz') return { u: 'Y (m)', v: 'Z (m)' };
    return { u: 'X (m)', v: 'Y (m)' };
  }

  function formatMeters(m) {
    var abs = Math.abs(m);
    if (abs >= 1e9) return (m / 1e9).toFixed(2) + ' M km';
    if (abs >= 1e6) return (m / 1e6).toFixed(abs >= 1e7 ? 1 : 2) + 'k km';
    if (abs >= 1000) return (m / 1000).toFixed(abs >= 10000 ? 1 : 2) + ' km';
    if (abs >= 10) return m.toFixed(0) + ' m';
    return m.toFixed(1) + ' m';
  }

  function rgbaStr(arr, alphaOverride) {
    var a = alphaOverride !== undefined ? alphaOverride : arr[3];
    return 'rgba(' +
      Math.round(arr[0] * 255) + ',' +
      Math.round(arr[1] * 255) + ',' +
      Math.round(arr[2] * 255) + ',' +
      a.toFixed(2) + ')';
  }

  function Renderer2D(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dataset = null;
    this.model = null;
    this.plane = 'xy';
    this.currentIndex = 0;
    this.followTarget = true;
    this.autoFollowZoom = true;
    this.trailWindowSec = 0;
    this.shipScaleMode = 'auto';
    this.shipMetrics = null;
    this.camConvention = 'ang3';
    this.showCombatFx = true;
    this.showWeaponArcs = false;
    this.showFovCone = true;
    this.fovScope = 'all';
    this.showShipInteriorShell = true;
    this.showGVision = true;
    this.headTrackerActive = false;
    this.headTrackerComp = null;
    this.shipZFilter = null;
    this.renderCount = 0;
    this.hoverIndex = null;
    this.onScaleChanged = null;
    this.onTrailHover = null;
    this.onTrailClick = null;
    this._lastHoverGhostDrawn = false;
    this._lastShipInteriorShell2DDrawn = false;
    this._lastShipInteriorShell2DKey = null;
    this._lastBlueprint2dSliceSegCount = 0;
    this._lastInterior25d2DDrawn = false;
    this._lastObstacle2DCount = 0;
    this._shipStationsCache2d = null;
    this._needsResize = true;
    this._lastMouseHoverMs = 0;
    this._lastScaleBarMeters = 0;
    this._lastScaleBarCssPx = 0;
    this._lastScaleBarLabel = '';
    this._lastGVisionState = 'nominal';
    this._lastActiveNoiseBubbleCount = 0;
    this._lastWeaponArcCount = 0;
    this._lastActorMode = 'NONE';
    this._lastSubMode = 'NONE';
    this.multiState = null;
    this.primarySample = null;
    this._lastRenderedTrackCount = 0;
    this.fpsHeatmap = null;
    this.showFpsHeatmap = false;
    this.floorplan = null;
    this.activeMap25d = null;
    this.activeTrack3d = null;
    this._lastHeatmapCellCount = 0;
    this._lastKillZoneCount = 0;
    this._lastLzRingCount = 0;
    this._lastMedevacCount = 0;
    this._lastFloorplanDrawn = false;
    this._lastFloorplanDeck = null;
    this._lastMap25dDrawn = false;
    this._lastMap25dKey = null;
    this._lastInterior25d2DDrawn = false;
    this._lastTrack3d2DDrawn = false;
    this._lastTrack3dKey = null;
    this._lastObstacle2DCount = 0;
    this.activeKillSplashes = null;
    this._lastKillSplashCount = 0;
    this.raceTelemetry = null;
    this.dprCap = 2;
    this.annotations2d = [];
    this.suppressAnnotations2d = false;
    this._lastAnnotations2dCount = 0;

    this.view = {
      centerU: 0,
      centerV: 0,
      pixelsPerMeter: 5
    };

    this._bindInteractions();
    var selfRo2 = this;
    if (typeof ResizeObserver === 'function' && this.canvas) {
      try {
        this._resizeObserver = new ResizeObserver(function () { selfRo2._needsResize = true; });
        this._resizeObserver.observe(this.canvas);
      } catch (e) {}
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', function () { selfRo2._needsResize = true; });
    }
  }

  Renderer2D.prototype._pickNearestTrailIndex2D = function (cssX, cssY, radiusPx) {
    if (!this.model || !this.model.localPositions || !this.dataset || !this.dataset.frames.length) return null;
    var w = this.canvas.width;
    var h = this.canvas.height;
    if (w < 2 || h < 2) return null;
    var dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 2);
    var tx = cssX * dpr;
    var ty = cssY * dpr;
    var ppm = Math.max(1e-7, this.view.pixelsPerMeter);
    var cu = this.view.centerU;
    var cv = this.view.centerV;
    var maxD2 = (radiusPx * dpr) * (radiusPx * dpr);
    var pos = this.model.localPositions;
    var frames = this.dataset.frames;
    var n = pos.length;
    var curT = frames[Math.max(0, Math.min(n - 1, this.currentIndex))].relTimeSec;
    var minT = this.trailWindowSec > 0 ? (curT - this.trailWindowSec) : -Infinity;
    var bestIdx = null;
    var bestD2 = maxD2;
    var step = Math.max(1, Math.floor(n / 700));
    for (var i = 0; i < n; i += step) {
      var p = pos[i];
      if (!p) continue;
      var t = frames[i].relTimeSec;
      if (this.trailWindowSec > 0 && (t < minT || t > curT)) continue;
      var uv = this._project3Dto2D(p);
      var sx = w * 0.5 + (uv[0] - cu) * ppm;
      var sy = h * 0.5 - (uv[1] - cv) * ppm;
      var dx = sx - tx;
      var dy = sy - ty;
      var d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  Renderer2D.prototype._bindInteractions = function () {
    var self = this;
    var dragging = false;
    var downX = 0;
    var downY = 0;
    var lastX = 0;
    var lastY = 0;

    this.canvas.addEventListener('mousedown', function (e) {
      dragging = true;
      downX = e.clientX;
      downY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
    });

    this.canvas.addEventListener('mousemove', function (e) {
      if (dragging) return;
      var rect = self.canvas.getBoundingClientRect();
      var hitIdx = self._pickNearestTrailIndex2D(e.clientX - rect.left, e.clientY - rect.top, 14);
      if (hitIdx !== self.hoverIndex) {
        if (typeof self.setHoverIndex === 'function') self.setHoverIndex(hitIdx);
        else self.hoverIndex = hitIdx;
        if (typeof self.onTrailHover === 'function') self.onTrailHover(hitIdx);
      }
    });

    this.canvas.addEventListener('mouseleave', function () {
      if (self.hoverIndex !== null) {
        if (typeof self.setHoverIndex === 'function') self.setHoverIndex(null);
        else self.hoverIndex = null;
        if (typeof self.onTrailHover === 'function') self.onTrailHover(null);
      }
    });

    window.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - lastX;
      var dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      var dpr = Math.min(window.devicePixelRatio || 1, self.dprCap || 2);
      var ppm = Math.max(1e-6, self.view.pixelsPerMeter);
      self.view.centerU -= (dx * dpr) / ppm;
      self.view.centerV += (dy * dpr) / ppm;
      self.followTarget = false;
      if (self.onFollowChanged) self.onFollowChanged(false);
      self.render();
    });

    window.addEventListener('mouseup', function (e) {
      if (dragging && e && typeof self.onTrailClick === 'function') {
        var moved = Math.hypot(e.clientX - downX, e.clientY - downY);
        if (moved < 4.5) {
          var rect = self.canvas.getBoundingClientRect();
          var hitIdx = self._pickNearestTrailIndex2D(e.clientX - rect.left, e.clientY - rect.top, 14);
          if (hitIdx !== null) self.onTrailClick(hitIdx);
        }
      }
      dragging = false;
    });

    this.canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      self.autoFollowZoom = false;
      var factor = Math.exp(-e.deltaY * 0.0012);
      self.view.pixelsPerMeter = Math.max(1e-5, Math.min(2000, self.view.pixelsPerMeter * factor));
      self.render();
    }, { passive: false });
  };

  Renderer2D.prototype.markResizeDirty = function () {
    this._needsResize = true;
  };

  Renderer2D.prototype.resize = function () {
    if (this.canvas.classList && this.canvas.classList.contains('hidden')) {
      return false;
    }
    if (!this._needsResize && this.canvas.width >= 2 && this.canvas.height >= 2) {
      return true;
    }
    var rect = this.canvas.getBoundingClientRect();
    if (!rect || rect.width < 2 || rect.height < 2) {
      return false;
    }
    var dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 2);
    var w = Math.max(1, Math.floor(rect.width * dpr));
    var h = Math.max(1, Math.floor(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this._needsResize = false;
    return true;
  };

  Renderer2D.prototype.setHoverIndex = function (idx) {
    var next = (typeof idx === 'number' && isFinite(idx) && idx >= 0) ? Math.floor(idx) : null;
    if (this.hoverIndex === next) return;
    this.hoverIndex = next;
    this.render();
  };

  Renderer2D.prototype.setDprCap = function (cap) {
    var next = (typeof cap === 'number' && isFinite(cap) && cap >= 0.5) ? Math.min(2, cap) : 2;
    if (this.dprCap === next) return;
    this.dprCap = next;
    this._needsResize = true;
    this.render();
  };

  Renderer2D.prototype.setAnnotations2d = function (list, skipRender) {
    this.annotations2d = Array.isArray(list) ? list : [];
    if (!skipRender) this.render();
  };

  Renderer2D.prototype.setSuppressAnnotations2d = function (flag) {
    this.suppressAnnotations2d = Boolean(flag);
  };

  Renderer2D.prototype.screenCssToWorldXY = function (cssX, cssY) {
    if (!this.canvas || this.canvas.width < 2 || this.canvas.height < 2) return null;
    var dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 2);
    var w = this.canvas.width;
    var h = this.canvas.height;
    var ppm = Math.max(1e-7, this.view ? this.view.pixelsPerMeter : 5);
    var u = (this.view ? this.view.centerU : 0) + (cssX * dpr - w * 0.5) / ppm;
    var v = (this.view ? this.view.centerV : 0) - (cssY * dpr - h * 0.5) / ppm;
    var orig = (this.model && this.model.origin) ? this.model.origin : { x: 0, y: 0, z: 0 };
    return { x: u + (orig.x || 0), y: v + (orig.y || 0) };
  };

  Renderer2D.prototype.worldXYToScreenCss = function (wx, wy) {
    if (!this.canvas || this.canvas.width < 2 || this.canvas.height < 2) return null;
    var dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 2);
    var w = this.canvas.width;
    var h = this.canvas.height;
    var ppm = Math.max(1e-7, this.view ? this.view.pixelsPerMeter : 5);
    var orig = (this.model && this.model.origin) ? this.model.origin : { x: 0, y: 0, z: 0 };
    var u = wx - (orig.x || 0);
    var v = wy - (orig.y || 0);
    var sx = w * 0.5 + (u - (this.view ? this.view.centerU : 0)) * ppm;
    var sy = h * 0.5 - (v - (this.view ? this.view.centerV : 0)) * ppm;
    return { x: sx / dpr, y: sy / dpr };
  };

  Renderer2D.prototype.getViewportScaleInfo = function () {
    var dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 2);
    var cssPpm = Math.max(1e-7, (this.view ? this.view.pixelsPerMeter : 5) / dpr);
    var steps = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000, 500000, 1000000, 5000000, 10000000];
    var bestM = steps[0];
    var bestErr = Infinity;
    for (var i = 0; i < steps.length; i++) {
      var px = steps[i] * cssPpm;
      if (px >= 42 && px <= 132) {
        var err = Math.abs(px - 88);
        if (err < bestErr) { bestErr = err; bestM = steps[i]; }
      }
    }
    if (!isFinite(bestErr)) {
      bestM = steps[steps.length - 1];
      for (var j = 0; j < steps.length; j++) {
        if (steps[j] * cssPpm >= 42) { bestM = steps[j]; break; }
      }
    }
    return {
      barMeters: bestM,
      barCssPx: Math.max(24, Math.min(132, Math.round(bestM * cssPpm))),
      label: formatMeters(bestM).replace(/\.0 m$/, ' m'),
      cssPpm: cssPpm,
      mode: '2d'
    };
  };

  Renderer2D.prototype.setModel = function (dataset, model, refit, shipZFilter) {
    this.dataset = dataset;
    this.model = model;
    this.shipZFilter = shipZFilter || null;
    if (refit) {
      this.fitCamera();
      if (this.followTarget && model && model.bounds && model.bounds.radius > 25000) {
        this.recenterOnPlayer();
        return;
      }
    }
    this.render();
  };

  Renderer2D.prototype.setPlane = function (plane) {
    if (plane === 'xy' || plane === 'xz' || plane === 'yz') {
      this.plane = plane;
      this.fitCamera();
      this.render();
    }
  };

  Renderer2D.prototype.setRaceTelemetry = function (rt) {
    this.raceTelemetry = rt || null;
    this.render();
  };

  Renderer2D.prototype.setFrameIndex = function (idx) {
    this.currentIndex = idx;
    this.render();
  };

  Renderer2D.prototype.setFollowTarget = function (follow) {
    this.followTarget = Boolean(follow);
    if (this.followTarget) this.autoFollowZoom = true;
    this.render();
  };

  Renderer2D.prototype.setCamConvention = function (conv) {
    this.camConvention = conv || 'ang3';
    this.render();
  };

  Renderer2D.prototype.setMultiTrackState = function (multiState, skipRender) {
    this.multiState = multiState || null;
    if (!skipRender) this.render();
  };

  Renderer2D.prototype._getPreferredBounds = function (mode) {
    if (this.multiState && this.multiState.tracks && this.multiState.tracks.length > 1 && this.multiState.combinedBounds) {
      return this.multiState.combinedBounds;
    }
    if (!this.model) return null;
    if (mode === 'all') return this.model.bounds;
    if (this.model.flightBounds && this.model.flightBounds.hasPreSpawnJump) {
      return this.model.flightBounds;
    }
    return this.model.bounds;
  };

  Renderer2D.prototype.setTrailWindowSec = function (sec) {
    var v = Number(sec);
    this.trailWindowSec = (isFinite(v) && v > 0) ? v : 0;
    this.render();
  };

  Renderer2D.prototype.setPrimarySample = function (sample) {
    this.primarySample = sample || null;
  };

  Renderer2D.prototype.setShipScaleMode = function (mode) {
    if (mode !== 'auto' && mode !== 'true') return;
    this.shipScaleMode = mode;
    this.render();
  };

  Renderer2D.prototype.setShipMetrics = function (metrics) {
    this.shipMetrics = metrics || null;
    this.render();
  };

  Renderer2D.prototype.computeContextTargetSpan = function (frameIdx) {
    if (!this.model || !this.dataset || !this.dataset.frames || !this.dataset.frames.length) {
      return 450;
    }
    var frames = this.dataset.frames;
    var idx = Math.max(0, Math.min(frames.length - 1, frameIdx || 0));
    var fCur = frames[idx];
    var ctx = (fCur && fCur.actorContext) ? fCur.actorContext : null;
    var locoCur = (fCur && fCur.actor && fCur.actor.locomotion) ? String(fCur.actor.locomotion).toUpperCase() : '';
    if (this.model.frameName === 'SHIP_LOCAL') {
      return 22;
    }
    if (locoCur.indexOf('ON_FOOT') >= 0 || (this.dataset.envSummary && this.dataset.envSummary.isFpsDominant)) {
      return 70;
    }
    if (locoCur.indexOf('EVA') >= 0) {
      return 120;
    }
    var isQt = Boolean(ctx && ctx.isQt);
    var tCur = fCur ? (fCur.relTimeSec || 0) : 0;
    var winSec = isQt ? 10.0 : 5.0;
    var lpCenter = this.model.localPositions[idx];
    var maxR = 0;
    if (lpCenter) {
      var pCenter = project2D(lpCenter, this.plane);
      for (var i = idx; i >= 0; i--) {
        if ((tCur - (frames[i].relTimeSec || 0)) > winSec) break;
        var lpa = this.model.localPositions[i];
        if (!lpa) continue;
        var pa = project2D(lpa, this.plane);
        var da = Math.hypot(pa.u - pCenter.u, pa.v - pCenter.v);
        if (da > maxR && (isQt || da < 5000)) maxR = da;
      }
      for (var j = idx + 1; j < frames.length; j++) {
        if (((frames[j].relTimeSec || 0) - tCur) > winSec) break;
        var lpb = this.model.localPositions[j];
        if (!lpb) continue;
        var pb = project2D(lpb, this.plane);
        var db = Math.hypot(pb.u - pCenter.u, pb.v - pCenter.v);
        if (db > maxR && (isQt || db < 5000)) maxR = db;
      }
    }
    if (isQt || (this.model.frameName === 'SOLAR_SYSTEM' && maxR > 5000)) {
      return Math.max(1000, Math.min(80000000, maxR > 0 ? maxR * 2.6 : 100000));
    }
    return Math.max(200, Math.min(2500, maxR > 0 ? maxR * 2.6 : 450));
  };

  Renderer2D.prototype.recenterOnPlayer = function () {
    this.resize();
    var w = Math.max(200, this.canvas.width);
    var h = Math.max(200, this.canvas.height);
    if (!this.model || !this.model.localPositions || !this.model.localPositions.length) {
      this.fitCamera('flight');
      return;
    }
    var lps = this.model.localPositions;
    var idx = Math.max(0, Math.min(lps.length - 1, this.currentIndex || 0));
    var hit = lps[idx];
    if (!hit) {
      for (var step = 1; step < lps.length; step++) {
        if (idx - step >= 0 && lps[idx - step]) { idx = idx - step; hit = lps[idx]; break; }
        if (idx + step < lps.length && lps[idx + step]) { idx = idx + step; hit = lps[idx]; break; }
      }
    }
    if (!hit) {
      this.fitCamera('flight');
      return;
    }
    var proj = project2D(hit, this.plane);
    this.view.centerU = proj.u;
    this.view.centerV = proj.v;
    var span = this.computeContextTargetSpan(idx);
    this.view.pixelsPerMeter = Math.max(1e-7, Math.min(2000, Math.min(w, h) * 0.85 / Math.max(1, span)));
    this.followTarget = true;
    this.autoFollowZoom = true;
    if (typeof this.onFollowChanged === 'function') this.onFollowChanged(true);
    this.render();
  };

  Renderer2D.prototype.fitCamera = function (mode) {
    this.resize();
    var w = Math.max(200, this.canvas.width);
    var h = Math.max(200, this.canvas.height);
    var b = this._getPreferredBounds(mode || 'flight');
    if (!b) {
      this.view.centerU = 0;
      this.view.centerV = 0;
      this.view.pixelsPerMeter = Math.min(w, h) / 25;
      return;
    }

    var minU, maxU, minV, maxV;
    if (this.plane === 'xz') {
      minU = b.minX; maxU = b.maxX;
      minV = b.minZ; maxV = b.maxZ;
    } else if (this.plane === 'yz') {
      minU = b.minY; maxU = b.maxY;
      minV = b.minZ; maxV = b.maxZ;
    } else {
      minU = b.minX; maxU = b.maxX;
      minV = b.minY; maxV = b.maxY;
    }

    var minSpan2d = (this.model && this.model.frameName === 'SHIP_LOCAL') ? 8 : 20;
    var spanU = Math.max(minSpan2d, maxU - minU);
    var spanV = Math.max(minSpan2d, maxV - minV);
    var isFps2d = Boolean(this.dataset && this.dataset.envSummary && this.dataset.envSummary.isFpsDominant);
    if (isFps2d && this.model && this.model.frameName !== 'SHIP_LOCAL') {
      spanU = Math.min(spanU, 220);
      spanV = Math.min(spanV, 220);
    }
    this.view.centerU = (minU + maxU) * 0.5;
    this.view.centerV = (minV + maxV) * 0.5;
    var margin = 0.78;
    this.view.pixelsPerMeter = Math.max(1e-5, Math.min((w * margin) / spanU, (h * margin) / spanV));
    this.autoFollowZoom = true;
  };

  function isColorblindTheme() {
    return typeof document !== 'undefined' && document.documentElement && document.documentElement.getAttribute('data-theme') === 'colorblind';
  }

  var _cachedThemeKey2D = null;
  var _cachedTokens2D = Object.create(null);

  function readCssToken2D(name, fallback) {
    try {
      if (typeof document !== 'undefined' && document.documentElement) {
        var tk = document.documentElement.getAttribute('data-theme') || 'default';
        if (tk !== _cachedThemeKey2D) {
          _cachedThemeKey2D = tk;
          _cachedTokens2D = Object.create(null);
        }
        if (_cachedTokens2D[name] !== undefined) return _cachedTokens2D[name];
        if (typeof getComputedStyle === 'function') {
          var v = getComputedStyle(document.documentElement).getPropertyValue(name);
          if (v && v.trim()) {
            _cachedTokens2D[name] = v.trim();
            return _cachedTokens2D[name];
          }
        }
      }
    } catch (e) {}
    return fallback;
  }

  Renderer2D.prototype.render = function () {
    if (!this.resize()) return;
    var ctx = this.ctx;
    if (!ctx) return;

    var w = this.canvas.width;
    var h = this.canvas.height;
    var dpr = Math.min(window.devicePixelRatio || 1, this.dprCap || 2);
    this._lastHoverGhostDrawn = false;
    this._lastAnnotations2dCount = 0;
    this._lastShipInteriorShell2DDrawn = false;
    this._lastShipInteriorShell2DKey = null;
    this._lastBlueprint2dSliceSegCount = 0;
    this._lastInterior25d2DDrawn = false;
    this._lastObstacle2DCount = 0;

    if (this.followTarget && this.model && this.dataset && this.dataset.frames.length) {
      var lpCur = this.model.localPositions[this.currentIndex];
      if (lpCur) {
        var projCur = project2D(lpCur, this.plane);
        this.view.centerU = projCur.u;
        this.view.centerV = projCur.v;
      }
      if (this.autoFollowZoom) {
        var spanTarget = this.computeContextTargetSpan(this.currentIndex);
        var targetPpm = Math.max(1e-7, Math.min(2000, Math.min(w, h) * 0.85 / Math.max(1, spanTarget)));
        var curPpm = Math.max(1e-7, this.view.pixelsPerMeter);
        this.view.pixelsPerMeter = Math.exp(Math.log(curPpm) + (Math.log(targetPpm) - Math.log(curPpm)) * 0.12);
      }
    }

    var ppm = Math.max(1e-7, this.view.pixelsPerMeter);
    var cu = this.view.centerU;
    var cv = this.view.centerV;

    function toScreen(u, v) {
      return [
        w * 0.5 + (u - cu) * ppm,
        h * 0.5 - (v - cv) * ppm
      ];
    }

    ctx.fillStyle = readCssToken2D('--bg-viewer', '#060708');
    ctx.fillRect(0, 0, w, h);

    // Metric grid
    var minU = cu - (w * 0.5) / ppm;
    var maxU = cu + (w * 0.5) / ppm;
    var minV = cv - (h * 0.5) / ppm;
    var maxV = cv + (h * 0.5) / ppm;

    var targetPx = 80 * dpr;
    var rawStep = targetPx / ppm;
    var mag = Math.pow(10, Math.floor(Math.log10(Math.max(0.01, rawStep))));
    var step = mag;
    if (rawStep / mag > 5) step = mag * 5;
    else if (rawStep / mag > 2) step = mag * 2;
    step = Math.max(0.5, step);

    ctx.lineWidth = 1;
    var startU = Math.floor(minU / step) * step;
    for (var u = startU; u <= maxU; u += step) {
      var sx = toScreen(u, 0)[0];
      var isMajorU = Math.abs(Math.round(u / step) % 5) === 0;
      ctx.strokeStyle = isMajorU ? 'rgba(56, 102, 152, 0.34)' : 'rgba(35, 62, 95, 0.22)';
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
    }

    var startV = Math.floor(minV / step) * step;
    for (var v = startV; v <= maxV; v += step) {
      var sy = toScreen(0, v)[1];
      var isMajorV = Math.abs(Math.round(v / step) % 5) === 0;
      ctx.strokeStyle = isMajorV ? 'rgba(56, 102, 152, 0.34)' : 'rgba(35, 62, 95, 0.22)';
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
    }

    // Origin crosshairs (rebased 0,0)
    var orgPt = toScreen(0, 0);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(orgPt[0], 0); ctx.lineTo(orgPt[0], h);
    ctx.moveTo(0, orgPt[1]); ctx.lineTo(w, orgPt[1]);
    ctx.stroke();

    // SHIP_LOCAL Z-slice lines on XZ / YZ planes
    if (this.model && this.model.frameName === 'SHIP_LOCAL' && this.shipZFilter && (this.plane === 'xz' || this.plane === 'yz')) {
      var zMinLocal = this.shipZFilter.zMin - this.model.origin.z;
      var zMaxLocal = this.shipZFilter.zMax - this.model.origin.z;
      var yMinLine = toScreen(0, zMinLocal)[1];
      var yMaxLine = toScreen(0, zMaxLocal)[1];
      ctx.save();
      ctx.setLineDash([6 * dpr, 4 * dpr]);
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.7)';
      ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath();
      ctx.moveTo(0, yMinLine); ctx.lineTo(w, yMinLine);
      ctx.moveTo(0, yMaxLine); ctx.lineTo(w, yMaxLine);
      ctx.stroke();
      ctx.restore();
    }

    // W1.2 (v0.8.2a): 2D Ship Interior wireframe exterior hull placeholder + active Z-slice highlight
    if (this.model && this.model.frameName === 'SHIP_LOCAL' && this.showShipInteriorShell && global.ScReplayShipModels && typeof global.ScReplayShipModels.getModel === 'function') {
      var smSh2 = this.shipMetrics || null;
      var shFrames2 = (this.dataset && Array.isArray(this.dataset.frames)) ? this.dataset.frames : [];
      var curShF2 = (shFrames2.length && shFrames2[this.currentIndex]) ? shFrames2[this.currentIndex] : null;
      var selfR2 = this;
      function resolveKey2(fr) {
        if (!fr) return null;
        if (global.__ApsilR3DMath && typeof global.__ApsilR3DMath.resolveModelKeyForFrame === 'function') {
          return global.__ApsilR3DMath.resolveModelKeyForFrame(fr, smSh2, selfR2.dataset);
        }
        if (typeof global.ScReplayShipModels.resolveModelKey !== 'function') return null;
        var v2 = fr.vehicle || {}, l2 = fr.location || {}, sz2 = (smSh2 && smSh2.size) ? smSh2.size : {};
        var vp2 = (global.ScReplayParser && typeof global.ScReplayParser.resolveVehicleProfileForFrame === 'function')
          ? global.ScReplayParser.resolveVehicleProfileForFrame(selfR2.dataset, fr)
          : null;
        return global.ScReplayShipModels.resolveModelKey({
          className: smSh2 ? smSh2.className : null,
          id: smSh2 ? smSh2.id : null,
          name: smSh2 ? smSh2.name : null,
          vehClass: v2.class_name || null,
          vehName: v2.name || null,
          shipZone: l2.ship_zone || null,
          vehType: v2.type || null,
          shieldFaces: Array.isArray(v2.shield_faces) ? v2.shield_faces : null,
          gravityGenerators: typeof v2.gravity_generators === 'boolean' ? v2.gravity_generators : null,
          lifeSupport: typeof v2.life_support === 'boolean' ? v2.life_support : null,
          vehicleProfile: vp2,
          career: smSh2 ? smSh2.career : null,
          role: smSh2 ? smSh2.role : null,
          sizeClass: (sz2.class !== undefined) ? sz2.class : null,
          lengthM: (sz2.lengthM !== undefined) ? sz2.lengthM : null,
          flags: smSh2 ? smSh2.flags : null
        });
      }
      var shKey2 = resolveKey2(curShF2);
      if (!shKey2) {
        for (var sfk2 = 0; sfk2 < shFrames2.length; sfk2++) {
          shKey2 = resolveKey2(shFrames2[sfk2]);
          if (shKey2) break;
        }
      }
      if (!shKey2) shKey2 = 'arch:gunship_dropship';
      var shDef2 = global.ScReplayShipModels.getModel(shKey2);
      if (shDef2 && shDef2.verts) {
        var bSh2 = this.model.bounds || { radius: 20, centerX: 0, centerY: 0, centerZ: 0, validPointCount: 0 };
        var shLen2 = (smSh2 && smSh2.size && smSh2.size.lengthM > 0)
          ? smSh2.size.lengthM
          : Math.max(shDef2.defaultLengthM || 20, bSh2.validPointCount > 0 ? bSh2.radius * 2.2 : 0);
        var shOrigW2 = this.model.origin || { x: 0, y: 0, z: 0 };
        var trueO2 = [-shOrigW2.x, -shOrigW2.y, -shOrigW2.z];
        var dO2 = Math.hypot(trueO2[0] - bSh2.centerX, trueO2[1] - bSh2.centerY, trueO2[2] - bSh2.centerZ);
        var sOrig2 = (dO2 <= Math.max(shLen2, bSh2.radius * 2.5, 25)) ? trueO2 : [bSh2.centerX, bSh2.centerY, bSh2.centerZ];
        var sx2 = (shDef2.isCustom && typeof shDef2.scaleX === 'number' && shDef2.scaleX > 0) ? Math.max(0.25, Math.min(4, shDef2.scaleX))
          : ((smSh2 && smSh2.size && smSh2.size.widthM > 0 && shDef2.widthRatio > 0.01) ? Math.max(0.25, Math.min(4, (smSh2.size.widthM / shLen2) / shDef2.widthRatio)) : 1);
        var sz2S = (shDef2.isCustom && typeof shDef2.scaleZ === 'number' && shDef2.scaleZ > 0) ? Math.max(0.25, Math.min(4, shDef2.scaleZ))
          : ((smSh2 && smSh2.size && smSh2.size.heightM > 0 && shDef2.heightRatio > 0.01) ? Math.max(0.25, Math.min(4, (smSh2.size.heightM / shLen2) / shDef2.heightRatio)) : 1);
        var shW2 = (smSh2 && smSh2.size && smSh2.size.widthM > 0) ? smSh2.size.widthM : (shLen2 * (shDef2.widthRatio || 0.5) * sx2);
        var shH2 = (smSh2 && smSh2.size && smSh2.size.heightM > 0) ? smSh2.size.heightM : (shLen2 * (shDef2.heightRatio || 0.28) * sz2S);

        var eArr2 = (shDef2.creaseEdges && shDef2.creaseEdges.length >= 2) ? shDef2.creaseEdges : (shDef2.edges || []);
        var ePairs2 = Math.floor(eArr2.length / 2);
        var eStride2 = ePairs2 > 1800 ? Math.ceil(ePairs2 / 1800) : 1;
        var vArr2 = shDef2.verts;
        var lpSh2 = this.model.localPositions && this.model.localPositions[this.currentIndex];
        var sliceLo2 = this.shipZFilter ? (this.shipZFilter.zMin - shOrigW2.z) : (lpSh2 ? lpSh2.z - 2.5 : -2.5);
        var sliceHi2 = this.shipZFilter ? (this.shipZFilter.zMax - shOrigW2.z) : (lpSh2 ? lpSh2.z + 2.5 : 2.5);
        var minBu2 = Infinity, maxBu2 = -Infinity, minBv2 = Infinity, maxBv2 = -Infinity;
        var bpSliceSegs = 0;

        ctx.save();
        var math2d = global.__ApsilR3DMath;
        var canSlice2d = Boolean(math2d && typeof math2d.sliceMeshAtPlane === 'function');
        var cutAxis2 = (this.plane === 'xy') ? 'z' : ((this.plane === 'xz') ? 'y' : 'x');
        var cutVal2 = (this.plane === 'xy') ? ((sliceLo2 + sliceHi2) * 0.5) : ((this.plane === 'xz') ? sOrig2[1] : sOrig2[0]);
        var sliceSegs2 = canSlice2d ? math2d.sliceMeshAtPlane(shDef2, { sx: sx2, sz: sz2S, len: shLen2 }, sOrig2, cutAxis2, cutVal2) : [];

        // Faint dashed full silhouette edges
        ctx.lineWidth = 0.9 * dpr;
        ctx.strokeStyle = 'rgba(110, 160, 210, 0.22)';
        ctx.setLineDash([3 * dpr, 3 * dpr]);
        ctx.beginPath();
        for (var ei2 = 0; ei2 < ePairs2; ei2 += eStride2) {
          var ea2 = eArr2[ei2 * 2] * 3, eb2 = eArr2[ei2 * 2 + 1] * 3;
          var pA2 = { x: sOrig2[0] + vArr2[ea2] * shLen2 * sx2, y: sOrig2[1] + vArr2[ea2 + 1] * shLen2, z: sOrig2[2] + vArr2[ea2 + 2] * shLen2 * sz2S };
          var pB2 = { x: sOrig2[0] + vArr2[eb2] * shLen2 * sx2, y: sOrig2[1] + vArr2[eb2 + 1] * shLen2, z: sOrig2[2] + vArr2[eb2 + 2] * shLen2 * sz2S };
          var qA2 = project2D(pA2, this.plane), qB2 = project2D(pB2, this.plane);
          if (qA2.u < minBu2) minBu2 = qA2.u; if (qA2.u > maxBu2) maxBu2 = qA2.u;
          if (qA2.v < minBv2) minBv2 = qA2.v; if (qA2.v > maxBv2) maxBv2 = qA2.v;
          if (qB2.u < minBu2) minBu2 = qB2.u; if (qB2.u > maxBu2) maxBu2 = qB2.u;
          if (qB2.v < minBv2) minBv2 = qB2.v; if (qB2.v > maxBv2) maxBv2 = qB2.v;
          var saE2 = toScreen(qA2.u, qA2.v), sbE2 = toScreen(qB2.u, qB2.v);
          ctx.moveTo(saE2[0], saE2[1]);
          ctx.lineTo(sbE2[0], sbE2[1]);
        }
        ctx.stroke();
        ctx.setLineDash([]);

        // Active deck Z-band shaded overlay in XZ / YZ side-blueprint views
        if ((this.plane === 'xz' || this.plane === 'yz') && isFinite(minBu2) && isFinite(maxBu2)) {
          var dbTL = toScreen(minBu2, sliceHi2);
          var dbBR = toScreen(maxBu2, sliceLo2);
          ctx.fillStyle = 'rgba(0, 158, 115, 0.10)';
          ctx.fillRect(dbTL[0], dbTL[1], dbBR[0] - dbTL[0], dbBR[1] - dbTL[1]);
        }

        // Real Blueprint Naval cross-section slice (solid crisp teal/emerald)
        if (sliceSegs2 && sliceSegs2.length > 0) {
          bpSliceSegs = sliceSegs2.length;
          ctx.lineWidth = 1.9 * dpr;
          ctx.strokeStyle = 'rgba(0, 158, 115, 0.88)';
          ctx.beginPath();
          for (var slI = 0; slI < sliceSegs2.length; slI++) {
            var sg = sliceSegs2[slI];
            var sq0 = project2D({ x: sg[0], y: sg[1], z: sg[2] }, this.plane);
            var sq1 = project2D({ x: sg[3], y: sg[4], z: sg[5] }, this.plane);
            var ss0 = toScreen(sq0.u, sq0.v), ss1 = toScreen(sq1.u, sq1.v);
            ctx.moveTo(ss0[0], ss0[1]);
            ctx.lineTo(ss1[0], ss1[1]);
          }
          ctx.stroke();
        } else {
          // Fallback active Z-slice edge pass when cut produces no segments
          ctx.lineWidth = 1.4 * dpr;
          ctx.strokeStyle = 'rgba(45, 212, 191, 0.55)';
          ctx.beginPath();
          for (var hi2 = 0; hi2 < ePairs2; hi2 += eStride2) {
            var ha2 = eArr2[hi2 * 2] * 3, hb2 = eArr2[hi2 * 2 + 1] * 3;
            var za2 = sOrig2[2] + vArr2[ha2 + 2] * shLen2 * sz2S;
            var zb2 = sOrig2[2] + vArr2[hb2 + 2] * shLen2 * sz2S;
            var zMid2 = (za2 + zb2) * 0.5;
            if (zMid2 < sliceLo2 || zMid2 > sliceHi2) continue;
            var hPA2 = { x: sOrig2[0] + vArr2[ha2] * shLen2 * sx2, y: sOrig2[1] + vArr2[ha2 + 1] * shLen2, z: za2 };
            var hPB2 = { x: sOrig2[0] + vArr2[hb2] * shLen2 * sx2, y: sOrig2[1] + vArr2[hb2 + 1] * shLen2, z: zb2 };
            var hQA2 = project2D(hPA2, this.plane), hQB2 = project2D(hPB2, this.plane);
            var hsa2 = toScreen(hQA2.u, hQA2.v), hsb2 = toScreen(hQB2.u, hQB2.v);
            ctx.moveTo(hsa2[0], hsa2[1]);
            ctx.lineTo(hsb2[0], hsb2[1]);
          }
          ctx.stroke();
        }

        // Precompute & draw shipStations rings in XY blueprint (matching 3D SHIP_LOCAL cutaway)
        if (this.plane === 'xy') {
          if (!this._shipStationsCache2d || this._shipStationsCache2d.model !== this.model) {
            var stGroups2 = { PILOT: [], TURRET: [], SEAT: [] };
            var stPos2 = this.model.localPositions || [];
            for (var sti2 = 0; sti2 < shFrames2.length; sti2++) {
              var stM2 = (shFrames2[sti2].actorContext && shFrames2[sti2].actorContext.mode) || '';
              if (stGroups2[stM2] && stPos2[sti2]) stGroups2[stM2].push(stPos2[sti2]);
            }
            var stations2 = [];
            var keysSt2 = ['PILOT', 'TURRET', 'SEAT'];
            for (var ki2 = 0; ki2 < keysSt2.length; ki2++) {
              var arr2 = stGroups2[keysSt2[ki2]];
              if (arr2.length < 3) continue;
              var xs2 = arr2.map(function (p) { return p.x; }).sort(function (a, b) { return a - b; });
              var ys2 = arr2.map(function (p) { return p.y; }).sort(function (a, b) { return a - b; });
              var mid2 = Math.floor(arr2.length * 0.5);
              stations2.push({ role: keysSt2[ki2], x: xs2[mid2], y: ys2[mid2] });
            }
            this._shipStationsCache2d = { model: this.model, stations: stations2 };
          }
          var stList2 = this._shipStationsCache2d.stations || [];
          ctx.lineWidth = 1.4 * dpr;
          for (var sli2 = 0; sli2 < stList2.length; sli2++) {
            var stO2 = stList2[sli2];
            var stS2 = toScreen(stO2.x, stO2.y);
            ctx.strokeStyle = stO2.role === 'PILOT' ? 'rgba(62, 200, 214, 0.82)' : (stO2.role === 'TURRET' ? 'rgba(245, 158, 11, 0.82)' : 'rgba(234, 179, 8, 0.72)');
            ctx.beginPath();
            ctx.arc(stS2[0], stS2[1], 4.5 * dpr, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        if (isFinite(minBu2) && isFinite(maxBu2) && isFinite(minBv2) && isFinite(maxBv2)) {
          var bbTL2 = toScreen(minBu2, maxBv2), bbBR2 = toScreen(maxBu2, minBv2);
          ctx.setLineDash([4 * dpr, 4 * dpr]);
          ctx.strokeStyle = 'rgba(110, 160, 210, 0.28)';
          ctx.lineWidth = 1.0 * dpr;
          ctx.strokeRect(bbTL2[0], bbTL2[1], bbBR2[0] - bbTL2[0], bbBR2[1] - bbTL2[1]);
          ctx.setLineDash([]);
          ctx.font = 'bold ' + Math.round(11 * dpr) + 'px Consolas, monospace';
          ctx.fillStyle = 'rgba(148, 210, 224, 0.86)';
          ctx.textAlign = 'center';
          if (this.plane === 'xy' || this.plane === 'yz') {
            ctx.fillText('FORE \u25B2', (bbTL2[0] + bbBR2[0]) * 0.5, bbTL2[1] - 7 * dpr);
          }
          var dimTxt2 = (this.plane === 'xy' ? (Math.round(shLen2) + '\u00d7' + Math.round(shW2) + ' m') : (Math.round(shLen2) + '\u00d7' + Math.round(shH2) + ' m'));
          var shName2 = (smSh2 && smSh2.name) ? smSh2.name : shKey2.replace(/^[^:]+:/, '');
          ctx.textAlign = 'left';
          ctx.fillText(shName2 + ' \u00b7 ' + dimTxt2, bbTL2[0] + 4 * dpr, bbBR2[1] + 13 * dpr);
        }
        ctx.restore();
        this._lastShipInteriorShell2DDrawn = true;
        this._lastShipInteriorShell2DKey = shKey2;
        this._lastBlueprint2dSliceSegCount = bpSliceSegs;

        // Wave 4: Vector 2.5D interior overlay (floors, typed walls, obstacles, portals, objectives, callouts)
        if (this.plane === 'xy' && global.ScReplayShipModels && typeof global.ScReplayShipModels.getInteriorForShip === 'function') {
          var intDef2 = global.ScReplayShipModels.getInteriorForShip({ modelKey: shKey2, frame: curShF2, shipMetrics: smSh2 });
          if (intDef2 && Array.isArray(intDef2.decks) && intDef2.decks.length > 0) {
            var iScale2 = (typeof intDef2.scale_m === 'number' && isFinite(intDef2.scale_m) && intDef2.scale_m > 0) ? intDef2.scale_m : shLen2;
            var iOff2 = Array.isArray(intDef2.origin_offset_m) ? intDef2.origin_offset_m : [0, 0, 0];
            var iOrig2 = [sOrig2[0] + (iOff2[0] || 0), sOrig2[1] + (iOff2[1] || 0), sOrig2[2] + (iOff2[2] || 0)];
            var iDrawn = this._drawDecks25dXY(ctx, intDef2.decks, iScale2, iOrig2, false, sliceLo2, sliceHi2, toScreen, dpr, ppm);
            if (iDrawn) this._lastInterior25d2DDrawn = true;
          }
        }
      }
    }

    // Trail segments (broken cleanly across NONE gaps, optional sliding time window)
    var frames2 = (this.dataset && this.dataset.frames) ? this.dataset.frames : [];
    var curRelT2 = (this.primarySample && this.primarySample.inTimeRange && isFinite(this.primarySample.relTimeSec))
      ? this.primarySample.relTimeSec
      : ((frames2.length > 0 && frames2[this.currentIndex]) ? frames2[this.currentIndex].relTimeSec : 0);
    var trailMinT2 = this.trailWindowSec > 0 ? (curRelT2 - this.trailWindowSec) : -Infinity;
    this._lastActiveNoiseBubbleCount = 0;
    this._lastWeaponArcCount = 0;
    this._lastActorMode = 'NONE';
    this._lastSubMode = 'NONE';
    this._lastRenderedTrackCount = 0;
    this._lastHeatmapCellCount = 0;
    this._lastKillZoneCount = 0;
    this._lastLzRingCount = 0;
    this._lastMedevacCount = 0;
    this._lastFloorplanDrawn = false;
    this._lastFloorplanDeck = null;
    this._lastMap25dDrawn = false;
    this._lastMap25dKey = null;
    this._lastTrack3d2DDrawn = false;
    this._lastTrack3dKey = null;
    this._lastKillSplashCount = 0;

    // Wave 4: World 2.5D tactical map overlay (Star Marine / Outpost / Station)
    if (this.model && this.model.frameName !== 'SHIP_LOCAL' && this.activeMap25d && Array.isArray(this.activeMap25d.decks) && this.activeMap25d.decks.length > 0) {
      var mScale2 = (this.activeMap25d.coord_unit === 'normalized' && typeof this.activeMap25d.scale_m === 'number' && this.activeMap25d.scale_m > 0)
        ? this.activeMap25d.scale_m : 1.0;
      var mBaseO = Array.isArray(this.activeMap25d.origin_m) ? this.activeMap25d.origin_m : [0, 0, 0];
      var mOff = Array.isArray(this.activeMap25d.offset_m) ? this.activeMap25d.offset_m : [0, 0, 0];
      var mWorldBase = [(mBaseO[0] || 0) + (mOff[0] || 0), (mBaseO[1] || 0) + (mOff[1] || 0), (mBaseO[2] || 0) + (mOff[2] || 0)];
      var curPosMap = (this.primarySample && this.primarySample.pos) ? this.primarySample.pos : (this.model.localPositions ? this.model.localPositions[this.currentIndex] : null);
      var mapZLo = curPosMap && isFinite(curPosMap.z) ? (curPosMap.z - 2.2) : -Infinity;
      var mapZHi = curPosMap && isFinite(curPosMap.z) ? (curPosMap.z + 2.2) : Infinity;
      var mDrawn = this._drawDecks25dXY(ctx, this.activeMap25d.decks, mScale2, mWorldBase, true, mapZLo, mapZHi, toScreen, dpr, ppm);
      if (mDrawn) {
        this._lastMap25dDrawn = true;
        this._lastMap25dKey = this.activeMap25d.key || this.activeMap25d.id || 'map25d';
      }
    }

    // Wave 4: Racing 3D track overlay (centerline, checkpoints, obstacles)
    if (this.model && this.model.frameName !== 'SHIP_LOCAL' && this.activeTrack3d) {
      var trk = this.activeTrack3d;
      var tOff = Array.isArray(trk.offset_m) ? trk.offset_m : [0, 0, 0];
      var toLocalT = function (pt) {
        if (!Array.isArray(pt) || pt.length < 3) return null;
        return this._worldPtToModel2D((pt[0] || 0) + (tOff[0] || 0), (pt[1] || 0) + (tOff[1] || 0), (pt[2] || 0) + (tOff[2] || 0));
      }.bind(this);
      var drewTrk = false;
      var cl = Array.isArray(trk.centerline) ? trk.centerline : [];
      if (cl.length >= 2) {
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
        ctx.lineWidth = 2.0 * dpr;
        ctx.setLineDash([6 * dpr, 4 * dpr]);
        ctx.beginPath();
        var startedCl = false;
        for (var cli = 0; cli < cl.length; cli++) {
          var lpCl = toLocalT(cl[cli]);
          if (!lpCl) continue;
          var qCl = project2D(lpCl, this.plane);
          var sCl = toScreen(qCl.u, qCl.v);
          if (!startedCl) { ctx.moveTo(sCl[0], sCl[1]); startedCl = true; }
          else ctx.lineTo(sCl[0], sCl[1]);
        }
        if (trk.closed !== false && startedCl) ctx.closePath();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        drewTrk = true;
      }
      var cps = Array.isArray(trk.checkpoints) ? trk.checkpoints : [];
      if (cps.length > 0) {
        ctx.save();
        ctx.font = 'bold ' + Math.round(9 * dpr) + 'px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        for (var cpi = 0; cpi < cps.length; cpi++) {
          var cp = cps[cpi];
          if (!cp || cp.hidden || !Array.isArray(cp.pos_m)) continue;
          var lpCp = toLocalT(cp.pos_m);
          if (!lpCp) continue;
          var qCp = project2D(lpCp, this.plane);
          var sCp = toScreen(qCp.u, qCp.v);
          var rCp = Math.max(5 * dpr, Math.min(28 * dpr, (cp.radius_m || 25) * ppm));
          var kCp = cp.kind || 'gate';
          ctx.strokeStyle = kCp === 'start' || kCp === 'finish' ? '#10b981' : (kCp === 'sector' ? '#38bdf8' : '#f59e0b');
          ctx.lineWidth = (kCp === 'start' ? 2.4 : 1.6) * dpr;
          ctx.beginPath();
          ctx.arc(sCp[0], sCp[1], rCp, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = ctx.strokeStyle;
          ctx.fillText(String(cp.label || cp.id || ('G' + (cpi + 1))), sCp[0], sCp[1] - rCp - 3 * dpr);
          drewTrk = true;
        }
        ctx.restore();
      }
      var tObs = Array.isArray(trk.obstacles) ? trk.obstacles : [];
      if (tObs.length > 0) {
        ctx.save();
        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
        ctx.lineWidth = 1.4 * dpr;
        for (var toi = 0; toi < tObs.length; toi++) {
          var tob = tObs[toi];
          if (!tob || !Array.isArray(tob.pos_m)) continue;
          var lpOb = toLocalT(tob.pos_m);
          if (!lpOb) continue;
          var qOb = project2D(lpOb, this.plane);
          var sOb = toScreen(qOb.u, qOb.v);
          var rOb = Math.max(4 * dpr, (tob.radius_m || (Array.isArray(tob.size_m) ? Math.max(tob.size_m[0] || 6, tob.size_m[1] || 6) * 0.5 : 8)) * ppm);
          ctx.beginPath();
          ctx.arc(sOb[0], sOb[1], rOb, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          this._lastObstacle2DCount++;
          drewTrk = true;
        }
        ctx.restore();
      }
      if (drewTrk) {
        this._lastTrack3d2DDrawn = true;
        this._lastTrack3dKey = trk.key || trk.id || 'track3d';
      }
    }

    // v0.8.5 Option B: Local calibrated 2D floorplan overlay (XY only, under heatmap & trails)
    if (this.plane === 'xy' && this.floorplan && Array.isArray(this.floorplan.decks) && this.floorplan.decks.length > 0) {
      var fpOrig = (this.model && this.model.origin) ? this.model.origin : { x: 0, y: 0, z: 0 };
      var fpCurZ = 0;
      if (this.shipZFilter && isFinite(this.shipZFilter.zMin) && isFinite(this.shipZFilter.zMax)) {
        fpCurZ = (this.shipZFilter.zMin + this.shipZFilter.zMax) * 0.5;
      } else if (this.model && this.model.localPositions && this.model.localPositions[this.currentIndex]) {
        fpCurZ = this.model.localPositions[this.currentIndex].z + fpOrig.z;
      }
      var activeDeck = this.floorplan.decks[0];
      for (var dki = 0; dki < this.floorplan.decks.length; dki++) {
        var dk = this.floorplan.decks[dki];
        if (isFinite(dk.zMin) && isFinite(dk.zMax) && fpCurZ >= dk.zMin && fpCurZ <= dk.zMax) {
          activeDeck = dk;
          break;
        }
      }
      if (activeDeck) {
        var drewFp = false;
        if (activeDeck._img && activeDeck._img.complete && activeDeck._img.naturalWidth > 0) {
          var calPts = (this.floorplan.calibration && Array.isArray(this.floorplan.calibration.points)) ? this.floorplan.calibration.points : null;
          ctx.save();
          ctx.globalAlpha = 0.45;
          if (calPts && calPts.length >= 2 && calPts[0].world && calPts[1].world && calPts[0].img && calPts[1].img) {
            var w0 = calPts[0].world, w1 = calPts[1].world, i0 = calPts[0].img, i1 = calPts[1].img;
            var s0 = toScreen(w0[0] - fpOrig.x, w0[1] - fpOrig.y);
            var s1 = toScreen(w1[0] - fpOrig.x, w1[1] - fpOrig.y);
            var dwx = s1[0] - s0[0], dwy = s1[1] - s0[1];
            var dix = i1[0] - i0[0], diy = i1[1] - i0[1];
            var iLen2 = dix * dix + diy * diy;
            if (iLen2 > 1e-4) {
              var aT = (dwx * dix + dwy * diy) / iLen2;
              var bT = (dwy * dix - dwx * diy) / iLen2;
              var eT = s0[0] - (aT * i0[0] - bT * i0[1]);
              var fT = s0[1] - (bT * i0[0] + aT * i0[1]);
              ctx.transform(aT, bT, -bT, aT, eT, fT);
              ctx.drawImage(activeDeck._img, 0, 0);
              drewFp = true;
            }
          } else {
            var fb = activeDeck.bounds || { minX: -40, maxX: 40, minY: -40, maxY: 40 };
            var pTL = toScreen(fb.minX - fpOrig.x, fb.maxY - fpOrig.y);
            var pBR = toScreen(fb.maxX - fpOrig.x, fb.minY - fpOrig.y);
            ctx.drawImage(activeDeck._img, pTL[0], pTL[1], Math.max(1, pBR[0] - pTL[0]), Math.max(1, pBR[1] - pTL[1]));
            drewFp = true;
          }
          ctx.restore();
        }
        if (Array.isArray(activeDeck.rooms) && activeDeck.rooms.length > 0) {
          ctx.save();
          ctx.font = Math.round(9 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (var rmi = 0; rmi < activeDeck.rooms.length; rmi++) {
            var rm = activeDeck.rooms[rmi];
            if (!rm) continue;
            if (Array.isArray(rm.polygon) && rm.polygon.length >= 3) {
              ctx.fillStyle = 'rgba(30, 41, 59, 0.28)';
              ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
              ctx.lineWidth = 1.0 * dpr;
              ctx.beginPath();
              var rp0 = toScreen(rm.polygon[0][0] - fpOrig.x, rm.polygon[0][1] - fpOrig.y);
              ctx.moveTo(rp0[0], rp0[1]);
              for (var rpk = 1; rpk < rm.polygon.length; rpk++) {
                var rpn = toScreen(rm.polygon[rpk][0] - fpOrig.x, rm.polygon[rpk][1] - fpOrig.y);
                ctx.lineTo(rpn[0], rpn[1]);
              }
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
              drewFp = true;
            }
            if (rm.label && isFinite(rm.x) && isFinite(rm.y)) {
              var rlS = toScreen(rm.x - fpOrig.x, rm.y - fpOrig.y);
              ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
              ctx.fillText(String(rm.label), rlS[0], rlS[1]);
            }
          }
          ctx.restore();
        }
        if (Array.isArray(activeDeck.walls) && activeDeck.walls.length > 0) {
          ctx.save();
          ctx.strokeStyle = '#64748B';
          ctx.lineWidth = 1.5 * dpr;
          ctx.beginPath();
          for (var wli = 0; wli < activeDeck.walls.length; wli++) {
            var wl = activeDeck.walls[wli];
            if (!Array.isArray(wl) || wl.length < 2) continue;
            var ws0 = toScreen(wl[0][0] - fpOrig.x, wl[0][1] - fpOrig.y);
            var ws1 = toScreen(wl[1][0] - fpOrig.x, wl[1][1] - fpOrig.y);
            ctx.moveTo(ws0[0], ws0[1]);
            ctx.lineTo(ws1[0], ws1[1]);
          }
          ctx.stroke();
          ctx.restore();
          drewFp = true;
        }
        if (drewFp) {
          this._lastFloorplanDrawn = true;
          this._lastFloorplanDeck = activeDeck.label || 'Deck';
        }
      }
    }

    // v0.8.5: FPS Occupancy Heatmap & Kill Zones (under trajectories)
    if (this.showFpsHeatmap && this.fpsHeatmap && this.plane === 'xy') {
      var hm2 = this.fpsHeatmap;
      var hCell2 = (hm2.cellSizeM || 4.0) * 0.5;
      var cells2 = Array.isArray(hm2.cells) ? hm2.cells : [];
      for (var hci = 0; hci < cells2.length; hci++) {
        var c2 = cells2[hci];
        var paH = toScreen(c2.x - hCell2, c2.y + hCell2);
        var pbH = toScreen(c2.x + hCell2, c2.y - hCell2);
        var it2 = Math.max(0.08, Math.min(1.0, c2.intensity || 0.2));
        ctx.fillStyle = it2 >= 0.65
          ? ('rgba(239, 68, 68, ' + (0.14 + 0.28 * it2).toFixed(2) + ')')
          : ('rgba(245, 158, 11, ' + (0.08 + 0.26 * it2).toFixed(2) + ')');
        ctx.fillRect(paH[0], paH[1], Math.max(2, pbH[0] - paH[0]), Math.max(2, pbH[1] - paH[1]));
        this._lastHeatmapCellCount++;
      }
      var kzs2 = Array.isArray(hm2.killZones) ? hm2.killZones : [];
      for (var kzi = 0; kzi < kzs2.length; kzi++) {
        var kz2 = kzs2[kzi];
        var ks2 = toScreen(kz2.x, kz2.y);
        var kr2 = Math.max(10 * dpr, (kz2.radiusM || 6.0) * ppm);
        ctx.save();
        ctx.setLineDash([4 * dpr, 3 * dpr]);
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
        ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
        ctx.lineWidth = 1.5 * dpr;
        ctx.beginPath(); ctx.arc(ks2[0], ks2[1], kr2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = 'bold ' + Math.round(9 * dpr) + 'px Consolas, monospace';
        ctx.fillStyle = '#fca5a5';
        ctx.textAlign = 'center';
        ctx.fillText('KZ \u00d7' + kz2.count, ks2[0], ks2[1] - kr2 - 4 * dpr);
        ctx.restore();
        this._lastKillZoneCount++;
      }
    }

    // v0.8.5: Combined Arms LZ rings & Medevac trajectories
    if (this.multiState && this.multiState.combinedArmsOverlay) {
      var caOv2 = this.multiState.combinedArmsOverlay;
      var lzs2 = Array.isArray(caOv2.lzEvents) ? caOv2.lzEvents : [];
      for (var lzi2 = 0; lzi2 < lzs2.length; lzi2++) {
        var lz2 = lzs2[lzi2];
        if (!lz2 || !lz2.pos) continue;
        var lp2p = project2D(lz2.pos, this.plane);
        var ls2 = toScreen(lp2p.u, lp2p.v);
        var lr2 = Math.max(14 * dpr, Math.max(18.0, lz2.dispersionRadiusM || 0) * ppm);
        ctx.save();
        ctx.setLineDash([5 * dpr, 3 * dpr]);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.82)';
        ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
        ctx.lineWidth = 1.4 * dpr;
        ctx.beginPath(); ctx.arc(ls2[0], ls2[1], lr2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = 'bold ' + Math.round(8.5 * dpr) + 'px Consolas, monospace';
        ctx.fillStyle = '#fde68a';
        ctx.textAlign = 'center';
        ctx.fillText('LZ ' + Math.round(lz2.dwellSec || 0) + 's', ls2[0], ls2[1] - lr2 - 3 * dpr);
        ctx.restore();
        this._lastLzRingCount++;
      }
      var mvs2 = Array.isArray(caOv2.medevacTrajectories) ? caOv2.medevacTrajectories : [];
      for (var mvi2 = 0; mvi2 < mvs2.length; mvi2++) {
        var mv2 = mvs2[mvi2];
        if (!mv2 || !mv2.fromPos || !mv2.toPos) continue;
        var mf2 = project2D(mv2.fromPos, this.plane), mt2p = project2D(mv2.toPos, this.plane);
        var msF = toScreen(mf2.u, mf2.v), msT = toScreen(mt2p.u, mt2p.v);
        ctx.save();
        ctx.setLineDash([4 * dpr, 3 * dpr]);
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.88)';
        ctx.lineWidth = 1.6 * dpr;
        ctx.beginPath(); ctx.moveTo(msF[0], msF[1]); ctx.lineTo(msT[0], msT[1]); ctx.stroke();
        ctx.restore();
        this._lastMedevacCount++;
      }
    }

    var isShipLocal2 = Boolean(this.model && this.model.frameName === 'SHIP_LOCAL');
    var povZone2 = (isShipLocal2 && this.multiState) ? (this.multiState.povShipZoneKey || null) : null;
    var sameZoneFn2 = (global.ScReplayParser && global.ScReplayParser.areSameShipZone) ? global.ScReplayParser.areSameShipZone : null;

    this._lastTrailStride2D = 1;
    if (this.model && this.model.segments) {
      var estSegs2d = 0;
      for (var sc2d = 0; sc2d < this.model.segments.length; sc2d++) {
        var cSeg = this.model.segments[sc2d];
        if (cSeg.points.length >= 2) estSegs2d += (cSeg.points.length - 1);
      }
      var stride2d = estSegs2d > 8000 ? Math.ceil(estSegs2d / 8000) : 1;
      this._lastTrailStride2D = stride2d;
      ctx.lineWidth = 2.2 * dpr;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (var s = 0; s < this.model.segments.length; s++) {
        var seg = this.model.segments[s];
        var fIdxArr2 = seg.frameIndices || [];
        if (seg.points.length === 1) {
          if (this.trailWindowSec > 0 && fIdxArr2.length > 0) {
            var tOne = frames2[fIdxArr2[0]] ? frames2[fIdxArr2[0]].relTimeSec : curRelT2;
            if (tOne < trailMinT2 || tOne > curRelT2) continue;
          }
          if (isShipLocal2 && povZone2 && sameZoneFn2 && fIdxArr2.length > 0 && frames2[fIdxArr2[0]]) {
            var zOne = frames2[fIdxArr2[0]].location && frames2[fIdxArr2[0]].location.ship_zone;
            if (zOne && !sameZoneFn2(zOne, povZone2)) continue;
          }
          var pOne = project2D(seg.points[0], this.plane);
          var spOne = toScreen(pOne.u, pOne.v);
          ctx.fillStyle = rgbaStr(seg.colors[0], 1);
          ctx.beginPath();
          ctx.arc(spOne[0], spOne[1], 3.5 * dpr, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        var lastPtIdx = seg.points.length - 1;
        for (var m = 0; m < lastPtIdx; m += stride2d) {
          var mNext2 = Math.min(lastPtIdx, m + stride2d);
          var alphaSeg = 0.95;
          if (this.trailWindowSec > 0 && fIdxArr2.length > mNext2) {
            var tA2 = frames2[fIdxArr2[m]] ? frames2[fIdxArr2[m]].relTimeSec : curRelT2;
            var tB2 = frames2[fIdxArr2[mNext2]] ? frames2[fIdxArr2[mNext2]].relTimeSec : curRelT2;
            if (tB2 < trailMinT2 || tA2 > curRelT2) continue;
            alphaSeg = 0.15 + 0.80 * Math.max(0, Math.min(1, (tB2 - trailMinT2) / this.trailWindowSec));
          }
          if (isShipLocal2 && povZone2 && sameZoneFn2 && fIdxArr2.length > m && frames2[fIdxArr2[m]]) {
            var zSeg2 = frames2[fIdxArr2[m]].location && frames2[fIdxArr2[m]].location.ship_zone;
            if (zSeg2 && !sameZoneFn2(zSeg2, povZone2)) continue;
          }
          var pa = project2D(seg.points[m], this.plane);
          var pb = project2D(seg.points[mNext2], this.plane);
          var sa = toScreen(pa.u, pa.v);
          var sb = toScreen(pb.u, pb.v);
          ctx.strokeStyle = rgbaStr(seg.colors[m], alphaSeg);
          ctx.beginPath();
          ctx.moveTo(sa[0], sa[1]);
          ctx.lineTo(sb[0], sb[1]);
          ctx.stroke();
        }
      }
    }

    // Event markers (strictly within [trailMinT2, curRelT2]; bookmarks always visible)
    if (this.model && this.model.eventMarkers) {
      for (var ei = 0; ei < this.model.eventMarkers.length; ei++) {
        var ev = this.model.eventMarkers[ei];
        if (!ev.pos) continue;
        var isBmEv2 = String(ev.shortType || ev.type || '').toUpperCase().indexOf('BOOKMARK') >= 0;
        if (!isBmEv2 && typeof ev.relTimeSec === 'number' && isFinite(ev.relTimeSec)) {
          if (ev.relTimeSec > curRelT2 + 0.05) continue;
          if (this.trailWindowSec > 0 && ev.relTimeSec < trailMinT2) continue;
        }
        var pe = project2D(ev.pos, this.plane);
        var se = toScreen(pe.u, pe.v);
        var r = 5.5 * dpr;
        ctx.save();
        if (!isBmEv2 && this.trailWindowSec > 0 && typeof ev.relTimeSec === 'number' && isFinite(ev.relTimeSec)) {
          ctx.globalAlpha = 0.28 + 0.72 * Math.max(0, Math.min(1, (ev.relTimeSec - trailMinT2) / this.trailWindowSec));
        }
        ctx.strokeStyle = ev.hex;
        ctx.fillStyle = ev.anchored ? 'rgba(15, 23, 42, 0.8)' : ev.hex;
        if (ev.anchored) ctx.setLineDash([2 * dpr, 2 * dpr]);
        ctx.lineWidth = 1.6 * dpr;
        ctx.beginPath();
        ctx.moveTo(se[0], se[1] - r);
        ctx.lineTo(se[0] + r, se[1]);
        ctx.lineTo(se[0], se[1] + r);
        ctx.lineTo(se[0] - r, se[1]);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Combat action markers (Decoy, Noise, Hit, Missile, etc.) + real Noise range bubble
    if (this.showCombatFx && this.model && this.model.combatMarkers) {
      var curRelT = curRelT2;
      var sm2 = this.shipMetrics;
      var noiseRangeM2 = (sm2 && sm2.countermeasures && sm2.countermeasures.noiseRangeM > 1) ? sm2.countermeasures.noiseRangeM : 0;
      for (var cmi = 0; cmi < this.model.combatMarkers.length; cmi++) {
        var cm = this.model.combatMarkers[cmi];
        if (!cm.pos) continue;
        if (typeof cm.relTimeSec === 'number' && isFinite(cm.relTimeSec)) {
          if (cm.relTimeSec > curRelT + 0.05) continue;
          if (this.trailWindowSec > 0 && cm.relTimeSec < trailMinT2) continue;
        }
        var pCm = project2D(cm.pos, this.plane);
        var sCm = toScreen(pCm.u, pCm.v);
        var pulse = Math.abs(cm.relTimeSec - curRelT) <= 0.65 ? 1.5 : 1.0;
        var rc = 5.0 * dpr * pulse;
        ctx.save();
        if (this.trailWindowSec > 0 && typeof cm.relTimeSec === 'number' && isFinite(cm.relTimeSec)) {
          ctx.globalAlpha = 0.28 + 0.72 * Math.max(0, Math.min(1, (cm.relTimeSec - trailMinT2) / this.trailWindowSec));
        }
        ctx.strokeStyle = cm.hex;
        ctx.fillStyle = cm.hex;
        ctx.lineWidth = 1.6 * dpr;
        if (cm.category === 'decoy') {
          ctx.beginPath();
          ctx.moveTo(sCm[0] - rc, sCm[1]); ctx.lineTo(sCm[0] + rc, sCm[1]);
          ctx.moveTo(sCm[0], sCm[1] - rc); ctx.lineTo(sCm[0], sCm[1] + rc);
          ctx.moveTo(sCm[0] - rc * 0.7, sCm[1] - rc * 0.7); ctx.lineTo(sCm[0] + rc * 0.7, sCm[1] + rc * 0.7);
          ctx.moveTo(sCm[0] - rc * 0.7, sCm[1] + rc * 0.7); ctx.lineTo(sCm[0] + rc * 0.7, sCm[1] - rc * 0.7);
          ctx.stroke();
        } else if (cm.category === 'noise') {
          var dtN2 = curRelT - cm.relTimeSec;
          if (noiseRangeM2 > 1 && dtN2 >= 0 && dtN2 <= 15.0) {
            this._lastActiveNoiseBubbleCount++;
            var grow2 = Math.min(1.0, 0.25 + (dtN2 / 0.8) * 0.75);
            var rPx = Math.max(4 * dpr, noiseRangeM2 * grow2 * ppm);
            var nOp = 0.28 - (dtN2 / 15.0) * 0.22;
            ctx.save();
            ctx.globalAlpha = 1.0;
            ctx.fillStyle = 'rgba(34, 211, 238, ' + (nOp * 0.5).toFixed(3) + ')';
            ctx.strokeStyle = 'rgba(34, 211, 238, ' + Math.min(0.85, nOp * 2.2).toFixed(3) + ')';
            ctx.setLineDash([4 * dpr, 3 * dpr]);
            ctx.lineWidth = 1.4 * dpr;
            ctx.beginPath();
            ctx.arc(sCm[0], sCm[1], rPx, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
          ctx.setLineDash([2 * dpr, 2 * dpr]);
          ctx.beginPath();
          ctx.arc(sCm[0], sCm[1], rc * 1.15, 0, Math.PI * 2);
          ctx.stroke();
        } else if (cm.category === 'hit-shield' || cm.category === 'hit-hull') {
          var sev2 = 1.0;
          if (cm.category === 'hit-hull') {
            var hd2 = (typeof cm.hullDeltaPct === 'number' && isFinite(cm.hullDeltaPct) && cm.hullDeltaPct > 0) ? cm.hullDeltaPct : 0;
            sev2 = hd2 > 0 ? Math.min(2.2, 1.05 + hd2 * 4.5) : 1.3;
          }
          var rh2 = rc * sev2;
          ctx.lineWidth = 2.1 * dpr;
          ctx.beginPath();
          ctx.moveTo(sCm[0] - rh2, sCm[1] - rh2); ctx.lineTo(sCm[0] + rh2, sCm[1] + rh2);
          ctx.moveTo(sCm[0] - rh2, sCm[1] + rh2); ctx.lineTo(sCm[0] + rh2, sCm[1] - rh2);
          ctx.stroke();
          if (cm.category === 'hit-hull') {
            var dtH2 = curRelT - cm.relTimeSec;
            if (dtH2 >= 0 && dtH2 <= 1.2) {
              var swR2 = rh2 * (1.2 + (dtH2 / 1.2) * 2.1);
              ctx.save();
              ctx.globalAlpha = (1.0 - dtH2 / 1.2) * 0.85;
              ctx.strokeStyle = '#ef4444';
              ctx.lineWidth = 1.6 * dpr;
              ctx.beginPath();
              ctx.arc(sCm[0], sCm[1], swR2, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }
          }
        } else if (cm.category === 'missile-lock' || cm.category === 'missile-incoming') {
          ctx.beginPath();
          ctx.moveTo(sCm[0], sCm[1] - rc * 1.2);
          ctx.lineTo(sCm[0] + rc, sCm[1] + rc * 0.9);
          ctx.lineTo(sCm[0] - rc, sCm[1] + rc * 0.9);
          ctx.closePath();
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(sCm[0], sCm[1], rc * 0.65, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Current position + CamDir + FOV wedge
    if (this.model && this.dataset && this.dataset.frames.length) {
      var idx = Math.max(0, Math.min(this.dataset.frames.length - 1, this.currentIndex));
      var frame = this.dataset.frames[idx];
      var lp = this.model.localPositions[idx];
      if (this.primarySample) {
        if (!this.primarySample.inTimeRange || !this.primarySample.pos) {
          lp = null;
        } else {
          lp = this.primarySample.pos;
          if (this.primarySample.frame) frame = this.primarySample.frame;
        }
      }
      if (frame && frame.actorContext && frame.actorContext.mode) {
        this._lastActorMode = frame.actorContext.mode;
      }
      if (lp) {
        var pCur = project2D(lp, this.plane);
        var sc = toScreen(pCur.u, pCur.v);

        var actorCtx2 = frame.actorContext || null;
        var actorMode2 = (actorCtx2 && actorCtx2.mode) ? actorCtx2.mode : 'FPS';
        var actorSubMode2 = (actorCtx2 && actorCtx2.subMode) ? actorCtx2.subMode : actorMode2;
        this._lastActorMode = actorMode2;
        this._lastSubMode = actorSubMode2;
        var isDead2 = (actorMode2 === 'DEAD');
        var isTurret2 = (actorMode2 === 'TURRET');

        var activeLook = (this.model.filterMode === 'raw') ? frame.look : (frame.cleanLook || frame.look);
        if (this.primarySample && this.primarySample.inTimeRange && this.primarySample.camDir) {
          activeLook = {
            cam_dir: this.primarySample.camDir,
            fov_deg: isFinite(this.primarySample.fovDeg) ? this.primarySample.fovDeg : activeLook.fov_deg,
            status: activeLook.status
          };
        }
        var camVec = global.ScReplayParser.computeCamDirVector(activeLook.cam_dir, this.camConvention);
        var primaryRelT2 = (this.primarySample && this.primarySample.inTimeRange && isFinite(this.primarySample.relTimeSec))
          ? this.primarySample.relTimeSec
          : frame.relTimeSec;
        if (camVec && this.model && this.model.frameName === 'SHIP_LOCAL' && this.model.shipLocalCamBasis &&
            global.ScReplayParser.evalShipLocalCamBasis && global.ScReplayParser.worldVecToShipLocal) {
          var slB2 = global.ScReplayParser.evalShipLocalCamBasis(this.model, primaryRelT2);
          if (slB2) camVec = global.ScReplayParser.worldVecToShipLocal(camVec, slB2);
        }
        var yaw2d = (global.ScReplayParser && global.ScReplayParser.evalPlanetCamYawDeg)
          ? global.ScReplayParser.evalPlanetCamYawDeg(this.model, primaryRelT2)
          : (this.model && this.model.planetCamYawDeg ? this.model.planetCamYawDeg : 0);
        if (camVec && yaw2d && global.ScReplayParser.rotateVecYawDeg) {
          camVec = global.ScReplayParser.rotateVecYawDeg(camVec, yaw2d);
        }
        if (camVec && this.model && this.model.enuBasis && global.ScReplayParser.rotateVecToEnu) {
          camVec = global.ScReplayParser.rotateVecToEnu(camVec, this.model.enuBasis);
        }
        var shipVec = camVec;
        if (this.headTrackerActive && this.headTrackerComp && this.headTrackerComp.shipAttitudes && this.headTrackerComp.shipAttitudes[idx]) {
          var sa = this.headTrackerComp.shipAttitudes[idx].forward;
          shipVec = { x: sa[0], y: sa[1], z: sa[2] };
        }
        var headingScreenRad = -Math.PI * 0.5;
        var hasHeading2d = false;
        this._lastGVisionState = 'nominal';
        if (shipVec && !isDead2) {
          var ps2 = project2D(shipVec, this.plane);
          var ls2 = Math.sqrt(ps2.u * ps2.u + ps2.v * ps2.v);
          if (ls2 > 0.05) {
            headingScreenRad = Math.atan2(-ps2.v / ls2, ps2.u / ls2);
            hasHeading2d = true;
          }
        }
        if (this.showFovCone && camVec && !isDead2) {
          var isDerivedLook = (this.model.filterMode !== 'raw' && activeLook && (activeLook.status === 'interpolated' || activeLook.status === 'held'));
          var projDir = project2D(camVec, this.plane);
          var len2d = Math.sqrt(projDir.u * projDir.u + projDir.v * projDir.v);
          if (len2d > 0.05) {
            var du = projDir.u / len2d;
            var dv = projDir.v / len2d;
            var angleScreen = Math.atan2(-dv, du);
            if (!hasHeading2d) {
              headingScreenRad = angleScreen;
              hasHeading2d = true;
            }
            var rawFov = activeLook.fov_deg !== null ? activeLook.fov_deg : 70;
            var clampedFov2 = Math.max(8, Math.min(145, rawFov));
            var gv2 = (this.showGVision && this.dataset.gVision && this.dataset.gVision[idx]) ? this.dataset.gVision[idx] : null;
            var gvOn2 = Boolean(gv2 && gv2.severity >= 0.12);
            var effFov2 = gvOn2 ? Math.max(10, clampedFov2 * gv2.fovScale) : clampedFov2;
            this._lastGVisionState = gvOn2 ? gv2.state : 'nominal';
            var halfRad = (effFov2 * 0.5) * (Math.PI / 180);
            var nomHalfRad = (clampedFov2 * 0.5) * (Math.PI / 180);
            var wedgePx = Math.max(36 * dpr, Math.min(110 * dpr, this.model.bounds.radius * 0.3 * ppm));
            var effWedgePx = gvOn2 ? (wedgePx * gv2.lenScale) : wedgePx;

            ctx.save();
            if (gvOn2 && effFov2 < clampedFov2 - 2) {
              ctx.setLineDash([4 * dpr, 3 * dpr]);
              ctx.strokeStyle = gv2.state === 'redout' ? 'rgba(239, 68, 68, 0.36)' : 'rgba(148, 163, 184, 0.36)';
              ctx.lineWidth = 1.1 * dpr;
              ctx.beginPath();
              ctx.moveTo(sc[0], sc[1]);
              ctx.arc(sc[0], sc[1], wedgePx, angleScreen - nomHalfRad, angleScreen + nomHalfRad);
              ctx.closePath();
              ctx.stroke();
              ctx.setLineDash([]);
            }
            var fCol2 = isTurret2 ? 'rgba(245, 158, 11, 0.18)' : (isDerivedLook ? 'rgba(129, 140, 248, 0.14)' : 'rgba(56, 189, 248, 0.16)');
            var sCol2 = isTurret2 ? 'rgba(245, 158, 11, 0.90)' : (isDerivedLook ? 'rgba(129, 140, 248, 0.85)' : 'rgba(45, 212, 191, 0.85)');
            var rCol2 = isTurret2 ? '#f59e0b' : (isDerivedLook ? '#818cf8' : '#2dd4bf');
            if (gvOn2) {
              if (gv2.state === 'redout') {
                fCol2 = 'rgba(220, 38, 38, 0.28)';
                sCol2 = 'rgba(239, 68, 68, 0.92)';
                rCol2 = '#ef4444';
              } else {
                fCol2 = 'rgba(15, 23, 42, 0.56)';
                sCol2 = 'rgba(148, 163, 184, 0.85)';
                rCol2 = '#94a3b8';
              }
            }
            ctx.fillStyle = fCol2;
            ctx.strokeStyle = sCol2;
            ctx.lineWidth = 1.4 * dpr;
            ctx.beginPath();
            ctx.moveTo(sc[0], sc[1]);
            ctx.arc(sc[0], sc[1], effWedgePx, angleScreen - halfRad, angleScreen + halfRad);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            // Center ray
            ctx.strokeStyle = rCol2;
            ctx.lineWidth = 1.8 * dpr;
            ctx.beginPath();
            ctx.moveTo(sc[0], sc[1]);
            ctx.lineTo(sc[0] + Math.cos(angleScreen) * effWedgePx * 1.15, sc[1] + Math.sin(angleScreen) * effWedgePx * 1.15);
            ctx.stroke();
            ctx.restore();
          }
        }

        // Current ship/player marker (with 1/4-face shield ring & scaled 2D silhouette)
        var ptStatus = (this.model.pointStatuses && this.model.pointStatuses[idx]) || 'valid';
        var markerStroke = '#38bdf8';
        if (ptStatus === 'repaired') markerStroke = '#2dd4bf';
        else if (ptStatus === 'predicted') markerStroke = '#a78bfa';

        var smCur = this.shipMetrics;
        var inShip2 = Boolean(actorCtx2 && actorCtx2.inShip && actorMode2 === 'PILOT' && this.model.frameName !== 'SHIP_LOCAL');
        var shipLenPx = (inShip2 && smCur && smCur.size && smCur.size.lengthM > 0) ? (smCur.size.lengthM * ppm) : 0;
        var shieldRadiusPx = Math.max(10.5 * dpr, shipLenPx * 0.72);

        if (this.showCombatFx && frame.actorContext && frame.actorContext.inShip) {
          var veh2 = frame.vehicle || {};
          var cbt2 = frame.combat || null;
          var hit2 = Boolean(cbt2 && (cbt2.ann_hit === 'MIN' || cbt2.ann_hit === 'MIN_F' || cbt2.ann_hit === 'MAJ' || cbt2.ann_hit === 'MAJ_F'));
          var faces2 = Array.isArray(veh2.shield_faces) ? veh2.shield_faces : [];
          var dbFaces2 = (smCur && smCur.shield && (smCur.shield.faces === 1 || smCur.shield.faces === 4)) ? smCur.shield.faces : 0;
          var effFaces2 = dbFaces2 > 0 ? dbFaces2 : (faces2.length >= 4 ? 4 : 1);
          var hasSh2 = faces2.length > 0 || (veh2.shield_level !== null && veh2.shield_level !== undefined) || dbFaces2 > 0;
          if (hasSh2) {
            ctx.save();
            ctx.lineWidth = 1.9 * dpr;
            function shHex2(lvl) {
              if (hit2) return '#ef4444';
              if (lvl === null || lvl === undefined || !isFinite(lvl)) return '#38bdf8';
              return lvl >= 0.7 ? '#22d3ee' : (lvl >= 0.3 ? '#f59e0b' : '#ef4444');
            }
            if (effFaces2 === 4) {
              var gap2 = 0.14;
              var baseA = hasHeading2d ? headingScreenRad : -Math.PI * 0.5;
              var qAngles = [
                [baseA - Math.PI * 0.25 + gap2, baseA + Math.PI * 0.25 - gap2, faces2[0] !== undefined ? faces2[0] : veh2.shield_level],
                [baseA + Math.PI * 0.25 + gap2, baseA + Math.PI * 0.75 - gap2, faces2[1] !== undefined ? faces2[1] : veh2.shield_level],
                [baseA + Math.PI * 0.75 + gap2, baseA + Math.PI * 1.25 - gap2, faces2[2] !== undefined ? faces2[2] : veh2.shield_level],
                [baseA - Math.PI * 0.75 + gap2, baseA - Math.PI * 0.25 - gap2, faces2[3] !== undefined ? faces2[3] : veh2.shield_level]
              ];
              for (var qi = 0; qi < 4; qi++) {
                ctx.strokeStyle = shHex2(qAngles[qi][2]);
                ctx.beginPath();
                ctx.arc(sc[0], sc[1], shieldRadiusPx, qAngles[qi][0], qAngles[qi][1]);
                ctx.stroke();
              }
            } else {
              ctx.strokeStyle = shHex2(faces2.length >= 1 ? faces2[0] : veh2.shield_level);
              ctx.beginPath();
              ctx.arc(sc[0], sc[1], shieldRadiusPx, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.restore();
          }
          if (cbt2 && (cbt2.ann_misl === 'MIN' || cbt2.ann_misl === 'MIN_F' || cbt2.ann_misl === 'MAJ' || cbt2.ann_misl === 'MAJ_F')) {
            ctx.save();
            ctx.strokeStyle = cbt2.ann_misl === 'MAJ_F' ? '#dc2626' : '#f59e0b';
            ctx.lineWidth = 1.8 * dpr;
            var wr2 = Math.max(14.5 * dpr, shieldRadiusPx + 4.5 * dpr);
            ctx.beginPath();
            ctx.moveTo(sc[0], sc[1] - wr2);
            ctx.lineTo(sc[0] + wr2, sc[1]);
            ctx.lineTo(sc[0], sc[1] + wr2);
            ctx.lineTo(sc[0] - wr2, sc[1]);
            ctx.closePath();
            ctx.stroke();
            ctx.restore();
          }
        }

        // V0.2.5b: 2D Weapon firing arcs (projected yaw on XY, pitch on XZ/YZ)
        if (this.showWeaponArcs && inShip2 && smCur && smCur.weaponMounts && Array.isArray(smCur.weaponMounts.list)) {
          var arcPx = Math.max(42 * dpr, Math.min(130 * dpr, Math.max(shieldRadiusPx * 2.2, (smCur.size && smCur.size.lengthM ? smCur.size.lengthM * 1.4 : 30) * ppm)));
          var baseRad = hasHeading2d ? headingScreenRad : -Math.PI * 0.5;
          var deg2rad2 = Math.PI / 180;
          var wm2 = smCur.weaponMounts.list;
          for (var w2 = 0; w2 < wm2.length; w2++) {
            var mt2 = wm2[w2];
            if (!mt2 || !mt2.angle_limits || typeof mt2.angle_limits !== 'object') continue;
            var al2 = mt2.angle_limits;
            var hasY2 = Array.isArray(al2.yaw) && al2.yaw.length >= 2 && isFinite(al2.yaw[0]) && isFinite(al2.yaw[1]);
            var hasP2 = Array.isArray(al2.pitch) && al2.pitch.length >= 2 && isFinite(al2.pitch[0]) && isFinite(al2.pitch[1]);
            if (!hasY2 && !hasP2) continue;

            var aMin = this.plane === 'xy' ? (hasY2 ? al2.yaw[0] : -10) : (hasP2 ? al2.pitch[0] : -30);
            var aMax = this.plane === 'xy' ? (hasY2 ? al2.yaw[1] : 10) : (hasP2 ? al2.pitch[1] : 30);
            var cat2 = String(mt2.category || '');
            var fillW = cat2.indexOf('pdc') >= 0
              ? 'rgba(199, 122, 255, 0.11)'
              : (cat2.indexOf('turret') >= 0 ? 'rgba(255, 133, 51, 0.11)' : 'rgba(82, 240, 140, 0.10)');
            var strokeW = cat2.indexOf('pdc') >= 0
              ? 'rgba(199, 122, 255, 0.62)'
              : (cat2.indexOf('turret') >= 0 ? 'rgba(255, 133, 51, 0.62)' : 'rgba(82, 240, 140, 0.60)');

            ctx.save();
            ctx.fillStyle = fillW;
            ctx.strokeStyle = strokeW;
            ctx.lineWidth = 1.2 * dpr;
            ctx.beginPath();
            ctx.moveTo(sc[0], sc[1]);
            ctx.arc(sc[0], sc[1], arcPx, baseRad + aMin * deg2rad2, baseRad + aMax * deg2rad2);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
            this._lastWeaponArcCount++;
          }
        }

        if (isDead2) {
          var dr2 = 8.5 * dpr;
          ctx.save();
          ctx.strokeStyle = '#f43f5e';
          ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
          ctx.lineWidth = 2.0 * dpr;
          ctx.beginPath();
          ctx.arc(sc[0], sc[1], dr2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(sc[0] - dr2 * 0.65, sc[1] - dr2 * 0.65); ctx.lineTo(sc[0] + dr2 * 0.65, sc[1] + dr2 * 0.65);
          ctx.moveTo(sc[0] - dr2 * 0.65, sc[1] + dr2 * 0.65); ctx.lineTo(sc[0] + dr2 * 0.65, sc[1] - dr2 * 0.65);
          ctx.stroke();
          ctx.font = 'bold ' + (9.5 * dpr) + 'px Consolas, monospace';
          ctx.fillStyle = '#fda4af';
          ctx.textAlign = 'center';
          ctx.fillText('DEAD', sc[0], sc[1] - dr2 - 4 * dpr);
          ctx.restore();
        } else if (isTurret2 && this.model.frameName !== 'SHIP_LOCAL') {
          var tr2 = 8.5 * dpr;
          var cosT = Math.cos(headingScreenRad);
          var sinT = Math.sin(headingScreenRad);
          var pxT = -sinT;
          var pyT = cosT;
          ctx.save();
          ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.9 * dpr;
          ctx.beginPath();
          ctx.arc(sc[0], sc[1], tr2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          // Twin parallel gun barrels
          ctx.lineWidth = 2.1 * dpr;
          ctx.strokeStyle = '#fbbf24';
          var bo2 = 2.8 * dpr;
          var bl2 = 16.5 * dpr;
          ctx.beginPath();
          ctx.moveTo(sc[0] + cosT * tr2 * 0.4 + pxT * bo2, sc[1] + sinT * tr2 * 0.4 + pyT * bo2);
          ctx.lineTo(sc[0] + cosT * bl2 + pxT * bo2, sc[1] + sinT * bl2 + pyT * bo2);
          ctx.moveTo(sc[0] + cosT * tr2 * 0.4 - pxT * bo2, sc[1] + sinT * tr2 * 0.4 - pyT * bo2);
          ctx.lineTo(sc[0] + cosT * bl2 - pxT * bo2, sc[1] + sinT * bl2 - pyT * bo2);
          ctx.stroke();
          ctx.restore();
        } else if (inShip2 && shipLenPx >= 8 * dpr) {
          var halfL = shipLenPx * 0.52;
          var spanM = this.plane === 'xy' ? (smCur.size.widthM || smCur.size.lengthM * 0.85) : (smCur.size.heightM || smCur.size.lengthM * 0.35);
          var halfW = Math.max(4 * dpr, spanM * ppm * 0.5);
          var cosH = Math.cos(headingScreenRad);
          var sinH = Math.sin(headingScreenRad);
          var pxH = -sinH;
          var pyH = cosH;
          ctx.save();
          ctx.fillStyle = 'rgba(226, 232, 240, 0.32)';
          ctx.strokeStyle = markerStroke;
          ctx.lineWidth = 1.6 * dpr;
          ctx.beginPath();
          ctx.moveTo(sc[0] + cosH * halfL, sc[1] + sinH * halfL);
          ctx.lineTo(sc[0] - cosH * halfL * 0.72 + pxH * halfW, sc[1] - sinH * halfL * 0.72 + pyH * halfW);
          ctx.lineTo(sc[0] - cosH * halfL * 0.50, sc[1] - sinH * halfL * 0.50);
          ctx.lineTo(sc[0] - cosH * halfL * 0.72 - pxH * halfW, sc[1] - sinH * halfL * 0.72 - pyH * halfW);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else {
          var dotCol2 = '#22c55e'; // FPS_SURFACE emerald
          if (actorSubMode2 === 'EVA_ZERO_G' || actorMode2 === 'EVA') dotCol2 = '#22d3ee';
          else if (actorSubMode2 === 'FPS_IN_SHIP') dotCol2 = '#2dd4bf';
          else if (actorSubMode2 === 'FPS_STATION') dotCol2 = '#34d399';
          else if (actorMode2 === 'SEAT' || actorMode2 === 'GROUND') dotCol2 = '#eab308';
          else if (actorMode2 === 'TURRET') dotCol2 = '#f59e0b';
          else if (actorMode2 === 'PILOT') dotCol2 = markerStroke;
          // Tactical armored operator marker (backing disc, directional chevron, core dot)
          if (actorSubMode2 === 'EVA_ZERO_G' || actorMode2 === 'EVA') {
            ctx.save();
            ctx.setLineDash([3 * dpr, 3 * dpr]);
            ctx.strokeStyle = 'rgba(34, 211, 238, 0.78)';
            ctx.lineWidth = 1.5 * dpr;
            ctx.beginPath();
            ctx.arc(sc[0], sc[1], 11.5 * dpr, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
          ctx.fillStyle = 'rgba(8, 12, 18, 0.86)';
          ctx.strokeStyle = dotCol2;
          ctx.lineWidth = 2.0 * dpr;
          ctx.beginPath();
          ctx.arc(sc[0], sc[1], 7.0 * dpr, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          if (hasHeading2d) {
            var chx = Math.cos(headingScreenRad);
            var chy = Math.sin(headingScreenRad);
            var cpx = -chy;
            var cpy = chx;
            ctx.fillStyle = dotCol2;
            ctx.beginPath();
            ctx.moveTo(sc[0] + chx * 13.0 * dpr, sc[1] + chy * 13.0 * dpr);
            ctx.lineTo(sc[0] + chx * 4.2 * dpr + cpx * 5.0 * dpr, sc[1] + chy * 4.2 * dpr + cpy * 5.0 * dpr);
            ctx.lineTo(sc[0] + chx * 6.5 * dpr, sc[1] + chy * 6.5 * dpr);
            ctx.lineTo(sc[0] + chx * 4.2 * dpr - cpx * 5.0 * dpr, sc[1] + chy * 4.2 * dpr - cpy * 5.0 * dpr);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = ptStatus === 'predicted' ? '#cbd5e1' : '#f8fafc';
          ctx.beginPath();
          ctx.arc(sc[0], sc[1], 2.8 * dpr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // V0.3.0: Multi-player secondary tracks, engagement line & labels
    var mTracks2 = (this.multiState && Array.isArray(this.multiState.tracks) && this.multiState.tracks.length > 1) ? this.multiState.tracks : null;
    this._lastRenderedTrackCount = (this.model && this.dataset) ? 1 : 0;
    this._lastExternalThreatCount = 0;
    if (mTracks2) {
      var mNow2 = typeof this.multiState.masterTimeMs === 'number' ? this.multiState.masterTimeMs : 0;
      var mMin2 = this.trailWindowSec > 0 ? (mNow2 - this.trailWindowSec * 1000.0) : -Infinity;
      var povPos2 = null, tgtPos2 = null, tgtHex2 = '#f59e0b', tgtShareShip2 = false, activeCnt2 = 0;
      var placedLabels2D = [];
      var groundPts2 = [];
      for (var mt2 = 0; mt2 < mTracks2.length; mt2++) {
        var tr2 = mTracks2[mt2];
        if (!tr2 || !tr2.model || !tr2.dataset) continue;
        if (isShipLocal2 && !tr2.isPov && !tr2.shareShipWithPov) continue;
        activeCnt2++;
        var s2 = tr2.sample;
        if (tr2.isPov) {
          if (s2 && s2.pos) povPos2 = s2.pos;
          continue;
        }
        if (tr2.isTarget && s2 && s2.pos) {
          tgtPos2 = tr2.boundPos || s2.pos;
          tgtHex2 = tr2.team === 'ally' ? '#38bdf8' : '#f59e0b';
          tgtShareShip2 = Boolean(tr2.shareShipWithPov);
        }
        var tFr2 = tr2.dataset.frames || [];
        var tOff2 = (tr2.effectiveOffsetMs !== undefined && isFinite(tr2.effectiveOffsetMs)) ? tr2.effectiveOffsetMs : (tr2.timeOffsetMs || 0);
        var tSegs2 = tr2.model.segments || [];
        ctx.lineWidth = 2.0 * dpr;
        for (var ts2 = 0; ts2 < tSegs2.length; ts2++) {
          var sg2 = tSegs2[ts2];
          var fIdx2 = sg2.frameIndices || [];
          for (var m2 = 0; m2 < sg2.points.length - 1; m2++) {
            var a2 = 0.90;
            if (this.trailWindowSec > 0 && fIdx2.length > m2 + 1) {
              var taM = tFr2[fIdx2[m2]].syncTimeMs + tOff2;
              var tbM = tFr2[fIdx2[m2 + 1]].syncTimeMs + tOff2;
              if (tbM < mMin2 || taM > mNow2) continue;
              a2 = 0.15 + 0.78 * Math.max(0, Math.min(1, (tbM - mMin2) / (this.trailWindowSec * 1000.0)));
            }
            if (isShipLocal2 && povZone2 && sameZoneFn2 && fIdx2.length > m2 && tFr2[fIdx2[m2]]) {
              var zSec2 = tFr2[fIdx2[m2]].location && tFr2[fIdx2[m2]].location.ship_zone;
              if (zSec2 && !sameZoneFn2(zSec2, povZone2)) continue;
            }
            var pa2 = project2D(sg2.points[m2], this.plane);
            var pb2 = project2D(sg2.points[m2 + 1], this.plane);
            var sa2 = toScreen(pa2.u, pa2.v);
            var sb2 = toScreen(pb2.u, pb2.v);
            ctx.save();
            if (isColorblindTheme() && tr2.team === 'enemy') {
              ctx.setLineDash([6 * dpr, 4 * dpr]);
            }
            ctx.strokeStyle = rgbaStr(sg2.colors[m2], a2);
            ctx.beginPath(); ctx.moveTo(sa2[0], sa2[1]); ctx.lineTo(sb2[0], sb2[1]); ctx.stroke();
            ctx.restore();
          }
        }
        var s2PosDraw = tr2.boundPos || (s2 && s2.pos);
        if (s2 && s2.inTimeRange && s2PosDraw) {
          var pS2 = project2D(s2PosDraw, this.plane);
          var sc2 = toScreen(pS2.u, pS2.v);
          if (s2.actorMode === 'FPS' || s2.actorMode === 'EVA' || s2.actorMode === 'DOWNED') {
            if (!tr2.boundPos) groundPts2.push({ pos: s2PosDraw, mode: s2.actorMode });
          }
          // Combined Arms 2D: off-screen rim arrow when zoomed in (< 600 m span)
          var rimPad = 18 * dpr;
          if (ppm > 1.0 && (sc2[0] < rimPad || sc2[0] > w - rimPad || sc2[1] < rimPad || sc2[1] > h - rimPad)) {
            var rDx = sc2[0] - w * 0.5, rDy = sc2[1] - h * 0.5;
            var rAng = Math.atan2(rDy, rDx);
            var rT = Math.min(
              Math.abs(rDx) > 1e-3 ? ((w * 0.5 - rimPad) / Math.abs(rDx)) : 1e9,
              Math.abs(rDy) > 1e-3 ? ((h * 0.5 - rimPad) / Math.abs(rDy)) : 1e9
            );
            var ax = w * 0.5 + rDx * rT, ay = h * 0.5 + rDy * rT;
            var rCol2 = tr2.team === 'enemy' ? '#ef4444' : (tr2.team === 'ally' ? '#34d399' : '#f59e0b');
            var rDist = povPos2 ? Math.hypot(s2PosDraw.x - povPos2.x, s2PosDraw.y - povPos2.y, s2PosDraw.z - povPos2.z) : 0;
            ctx.save();
            ctx.fillStyle = rCol2;
            ctx.beginPath();
            ctx.moveTo(ax + Math.cos(rAng) * 7 * dpr, ay + Math.sin(rAng) * 7 * dpr);
            ctx.lineTo(ax - Math.cos(rAng - 0.65) * 6 * dpr, ay - Math.sin(rAng - 0.65) * 6 * dpr);
            ctx.lineTo(ax - Math.cos(rAng + 0.65) * 6 * dpr, ay - Math.sin(rAng + 0.65) * 6 * dpr);
            ctx.closePath();
            ctx.fill();
            ctx.font = 'bold ' + Math.round(8.5 * dpr) + 'px Consolas, monospace';
            ctx.textAlign = 'center';
            ctx.fillText(tr2.name.slice(0, 8) + (rDist > 0 ? (' ' + formatMeters(rDist)) : ''), Math.max(36 * dpr, Math.min(w - 36 * dpr, ax - Math.cos(rAng) * 18 * dpr)), Math.max(12 * dpr, Math.min(h - 10 * dpr, ay - Math.sin(rAng) * 14 * dpr)));
            ctx.restore();
          }
          ctx.save();
          var palTarget2 = readCssToken2D('--tac-target', '#EF4444');
          var palAlly2 = readCssToken2D('--tac-ally', '#34D399');
          var palWarn2 = readCssToken2D('--status-warn', '#F2A93B');
          var palOverlay2 = readCssToken2D('--text-overlay', '#F9F8F5');
          var trCol2 = tr2.team === 'enemy' ? palTarget2 : (tr2.team === 'ally' ? palAlly2 : (tr2.teamHex || palWarn2));
          var isDowned2 = (s2.actorMode === 'DOWNED');
          var dzCue2 = (povPos2 && this.plane === 'xy' && (this.model.frameName === 'SHIP_LOCAL' || s2.actorMode !== 'PILOT'))
            ? (s2.pos.z - povPos2.z)
            : 0;
          var hasDzCue2 = Math.abs(dzCue2) >= 2.2;
          if (hasDzCue2) ctx.globalAlpha = 0.62;

          var s2Ang = -Math.PI * 0.5;
          var hasS2Ang = false;
          if (s2.actorMode !== 'DEAD' && s2.camDir && global.ScReplayParser && global.ScReplayParser.computeCamDirVector) {
            var s2Vec = global.ScReplayParser.computeCamDirVector(s2.camDir, this.camConvention);
            var s2RelT = (typeof s2.relTimeSec === 'number' && isFinite(s2.relTimeSec))
              ? s2.relTimeSec
              : (s2.frame ? s2.frame.relTimeSec : 0);
            if (s2Vec && tr2.model && tr2.model.frameName === 'SHIP_LOCAL' && tr2.model.shipLocalCamBasis &&
                global.ScReplayParser.evalShipLocalCamBasis && global.ScReplayParser.worldVecToShipLocal) {
              var s2SlB = global.ScReplayParser.evalShipLocalCamBasis(tr2.model, s2RelT);
              if (s2SlB) s2Vec = global.ScReplayParser.worldVecToShipLocal(s2Vec, s2SlB);
            }
            var s2Yaw = global.ScReplayParser.evalPlanetCamYawDeg
              ? global.ScReplayParser.evalPlanetCamYawDeg(tr2.model, s2RelT)
              : (tr2.model && tr2.model.planetCamYawDeg ? tr2.model.planetCamYawDeg : 0);
            if (s2Vec && s2Yaw && global.ScReplayParser.rotateVecYawDeg) {
              s2Vec = global.ScReplayParser.rotateVecYawDeg(s2Vec, s2Yaw);
            }
            if (s2Vec && tr2.model && tr2.model.enuBasis && global.ScReplayParser.rotateVecToEnu) {
              s2Vec = global.ScReplayParser.rotateVecToEnu(s2Vec, tr2.model.enuBasis);
            }
            if (s2Vec) {
              var s2Proj = project2D(s2Vec, this.plane);
              var s2Len = Math.sqrt(s2Proj.u * s2Proj.u + s2Proj.v * s2Proj.v);
              if (s2Len > 0.05) {
                s2Ang = Math.atan2(-s2Proj.v / s2Len, s2Proj.u / s2Len);
                hasS2Ang = true;
              }
            }
          }

          // W1.3 (v0.8.2a): Filled translucent multi-FOV cones respecting fovScope
          var allowSecCone2 = this.showFovCone && (this.fovScope === 'all' || (this.fovScope === 'pov_target' && tr2.isTarget));
          if (allowSecCone2 && s2.actorMode !== 'DEAD' && hasS2Ang) {
            var s2Fov = Math.max(12, Math.min(140, isFinite(s2.fovDeg) ? s2.fovDeg : 70));
            var s2Half = (s2Fov * 0.5) * (Math.PI / 180);
            var s2ConeLen = Math.max(26 * dpr, Math.min(72 * dpr, (this.model && this.model.bounds ? this.model.bounds.radius * 0.24 : 30) * ppm));
            ctx.save();
            ctx.setLineDash([]);
            if (s2.actorMode === 'TURRET') {
              ctx.fillStyle = 'rgba(245, 158, 11, 0.18)';
              ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
            } else if (tr2.team === 'enemy') {
              ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
              ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
            } else if (tr2.team === 'ally') {
              ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
              ctx.strokeStyle = 'rgba(52, 211, 153, 0.72)';
            } else {
              ctx.fillStyle = 'rgba(242, 169, 59, 0.16)';
              ctx.strokeStyle = 'rgba(242, 169, 59, 0.72)';
            }
            ctx.lineWidth = 1.1 * dpr;
            ctx.beginPath();
            ctx.moveTo(sc2[0], sc2[1]);
            ctx.arc(sc2[0], sc2[1], s2ConeLen, s2Ang - s2Half, s2Ang + s2Half);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(sc2[0], sc2[1]);
            ctx.lineTo(sc2[0] + Math.cos(s2Ang) * s2ConeLen * 1.1, sc2[1] + Math.sin(s2Ang) * s2ConeLen * 1.1);
            ctx.stroke();
            ctx.restore();
          }

          ctx.fillStyle = trCol2;
          ctx.strokeStyle = tr2.isTarget ? palWarn2 : palOverlay2;
          ctx.lineWidth = (tr2.isTarget ? 2.2 : 1.4) * dpr;
          if ((isColorblindTheme() && tr2.team === 'enemy') || hasDzCue2) {
            ctx.setLineDash([3 * dpr, 2 * dpr]);
          }

          var cCos2 = Math.cos(s2Ang), cSin2 = Math.sin(s2Ang), pX2 = -cSin2, pY2 = cCos2;
          if (s2.actorMode === 'DEAD') {
            var drs = 7 * dpr;
            ctx.strokeStyle = palTarget2;
            ctx.beginPath();
            ctx.moveTo(sc2[0] - drs, sc2[1] - drs); ctx.lineTo(sc2[0] + drs, sc2[1] + drs);
            ctx.moveTo(sc2[0] - drs, sc2[1] + drs); ctx.lineTo(sc2[0] + drs, sc2[1] - drs);
            ctx.stroke();
          } else if (isDowned2) {
            var mr2 = 7.5 * dpr;
            ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
            ctx.strokeStyle = palTarget2;
            ctx.beginPath(); ctx.arc(sc2[0], sc2[1], mr2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.setLineDash([]);
            ctx.lineWidth = 2.0 * dpr;
            ctx.beginPath();
            ctx.moveTo(sc2[0] - mr2 * 0.55, sc2[1]); ctx.lineTo(sc2[0] + mr2 * 0.55, sc2[1]);
            ctx.moveTo(sc2[0], sc2[1] - mr2 * 0.55); ctx.lineTo(sc2[0], sc2[1] + mr2 * 0.55);
            ctx.stroke();
          } else if (s2.actorMode === 'TURRET') {
            var tR2 = 6.5 * dpr;
            ctx.fillStyle = 'rgba(245, 158, 11, 0.30)';
            ctx.strokeStyle = '#f59e0b';
            ctx.beginPath(); ctx.arc(sc2[0], sc2[1], tR2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.setLineDash([]);
            ctx.strokeStyle = '#fbbf24';
            ctx.lineWidth = 1.6 * dpr;
            ctx.beginPath();
            ctx.moveTo(sc2[0] + cCos2 * 2 * dpr + pX2 * 2 * dpr, sc2[1] + cSin2 * 2 * dpr + pY2 * 2 * dpr);
            ctx.lineTo(sc2[0] + cCos2 * 13 * dpr + pX2 * 2 * dpr, sc2[1] + cSin2 * 13 * dpr + pY2 * 2 * dpr);
            ctx.moveTo(sc2[0] + cCos2 * 2 * dpr - pX2 * 2 * dpr, sc2[1] + cSin2 * 2 * dpr - pY2 * 2 * dpr);
            ctx.lineTo(sc2[0] + cCos2 * 13 * dpr - pX2 * 2 * dpr, sc2[1] + cSin2 * 13 * dpr - pY2 * 2 * dpr);
            ctx.stroke();
          } else if (s2.actorMode === 'PILOT' && this.model.frameName !== 'SHIP_LOCAL') {
            var plL2 = 11.0 * dpr, plW2 = 6.5 * dpr;
            ctx.beginPath();
            ctx.moveTo(sc2[0] + cCos2 * plL2, sc2[1] + cSin2 * plL2);
            ctx.lineTo(sc2[0] - cCos2 * plL2 * 0.65 + pX2 * plW2, sc2[1] - cSin2 * plL2 * 0.65 + pY2 * plW2);
            ctx.lineTo(sc2[0] - cCos2 * plL2 * 0.35, sc2[1] - cSin2 * plL2 * 0.35);
            ctx.lineTo(sc2[0] - cCos2 * plL2 * 0.65 - pX2 * plW2, sc2[1] - cSin2 * plL2 * 0.65 - pY2 * plW2);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else if (s2.actorMode === 'EVA') {
            var evR2 = 6.8 * dpr;
            ctx.save();
            ctx.setLineDash([2.5 * dpr, 2.5 * dpr]);
            ctx.strokeStyle = 'rgba(34, 211, 238, 0.78)';
            ctx.beginPath(); ctx.arc(sc2[0], sc2[1], evR2 + 3.5 * dpr, 0, Math.PI * 2); ctx.stroke();
            ctx.restore();
            ctx.beginPath();
            ctx.moveTo(sc2[0] + cCos2 * evR2, sc2[1] + cSin2 * evR2);
            ctx.lineTo(sc2[0] + pX2 * evR2 * 0.85, sc2[1] + pY2 * evR2 * 0.85);
            ctx.lineTo(sc2[0] - cCos2 * evR2, sc2[1] - cSin2 * evR2);
            ctx.lineTo(sc2[0] - pX2 * evR2 * 0.85, sc2[1] - pY2 * evR2 * 0.85);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          } else {
            // Aligned 2D operator marker: carbon disk, team ring (dashed if hostile Okabe-Ito), directional beak
            ctx.fillStyle = '#0E121A';
            ctx.strokeStyle = trCol2;
            ctx.lineWidth = 2.0 * dpr;
            ctx.beginPath(); ctx.arc(sc2[0], sc2[1], 6.4 * dpr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            if (hasS2Ang) {
              ctx.setLineDash([]);
              ctx.fillStyle = trCol2;
              ctx.beginPath();
              ctx.moveTo(sc2[0] + cCos2 * 13.0 * dpr, sc2[1] + cSin2 * 13.0 * dpr);
              ctx.lineTo(sc2[0] + cCos2 * 4.4 * dpr + pX2 * 4.8 * dpr, sc2[1] + cSin2 * 4.4 * dpr + pY2 * 4.8 * dpr);
              ctx.lineTo(sc2[0] + cCos2 * 6.4 * dpr, sc2[1] + cSin2 * 6.4 * dpr);
              ctx.lineTo(sc2[0] + cCos2 * 4.4 * dpr - pX2 * 4.8 * dpr, sc2[1] + cSin2 * 4.4 * dpr - pY2 * 4.8 * dpr);
              ctx.closePath();
              ctx.fill();
            }
          }

          ctx.globalAlpha = 1.0;
          ctx.setLineDash([]);
          ctx.font = 'bold ' + Math.round(9.5 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
          var dzSuffix2 = hasDzCue2 ? (' ' + (dzCue2 > 0 ? '\u25B2+' : '\u25BC') + Math.round(dzCue2) + 'm') : '';
          var lblTxt2 = (tr2.teamShort ? '[' + tr2.teamShort + '] ' : '') + tr2.name + (tr2.crewTally || '') + dzSuffix2;
          var lw2 = ctx.measureText(lblTxt2).width;
          var lbW2 = lw2 + 8 * dpr, lbH2 = 13 * dpr;
          var lx2 = sc2[0];
          var ly2 = sc2[1] - 26 * dpr;
          for (var nud = 0; nud < 4; nud++) {
            var hit2 = false;
            var bxN = lx2 - lbW2 * 0.5, byN = ly2 - lbH2 * 0.5;
            for (var plI = 0; plI < placedLabels2D.length; plI++) {
              var ob2 = placedLabels2D[plI];
              if (bxN < ob2.x2 + 2 && bxN + lbW2 > ob2.x1 - 2 && byN < ob2.y2 + 2 && byN + lbH2 > ob2.y1 - 2) {
                hit2 = true; break;
              }
            }
            if (!hit2) break;
            lx2 += (nud % 2 === 0 ? 1 : -1) * 20 * dpr;
            ly2 -= 14 * dpr;
          }
          var lbx2 = lx2 - lbW2 * 0.5, lby2 = ly2 - lbH2 * 0.5;
          placedLabels2D.push({ x1: lbx2, y1: lby2, x2: lbx2 + lbW2, y2: lby2 + lbH2 });
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
          ctx.lineWidth = 0.9 * dpr;
          ctx.beginPath();
          ctx.moveTo(sc2[0], sc2[1] - 7 * dpr);
          ctx.lineTo(lx2, lby2 + lbH2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(10, 14, 22, 0.78)';
          ctx.strokeStyle = trCol2;
          ctx.lineWidth = 0.9 * dpr;
          ctx.fillRect(lbx2, lby2, lbW2, lbH2);
          ctx.strokeRect(lbx2, lby2, lbW2, lbH2);
          ctx.fillStyle = palOverlay2;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(lblTxt2, lx2, ly2);
          ctx.restore();
        }
      }
      // Combined Arms 2D: zoomed-out GROUND / LZ cluster pill
      if (ppm < 0.15 && groundPts2.length > 0) {
        var gVis = new Array(groundPts2.length);
        for (var gi = 0; gi < groundPts2.length; gi++) {
          if (gVis[gi]) continue;
          gVis[gi] = true;
          var gcx = groundPts2[gi].pos.x, gcy = groundPts2[gi].pos.y, gcnt = 1;
          for (var gj = gi + 1; gj < groundPts2.length; gj++) {
            if (gVis[gj]) continue;
            if (Math.hypot(groundPts2[gj].pos.x - groundPts2[gi].pos.x, groundPts2[gj].pos.y - groundPts2[gi].pos.y) <= 120.0) {
              gVis[gj] = true; gcx += groundPts2[gj].pos.x; gcy += groundPts2[gj].pos.y; gcnt++;
            }
          }
          var gpP = project2D({ x: gcx / gcnt, y: gcy / gcnt, z: 0 }, this.plane);
          var gpS = toScreen(gpP.u, gpP.v);
          var gTxt = 'GROUND (' + gcnt + ')';
          ctx.save();
          ctx.font = 'bold ' + Math.round(9 * dpr) + 'px Consolas, monospace';
          var gw = ctx.measureText(gTxt).width + 10 * dpr;
          ctx.fillStyle = 'rgba(20, 24, 34, 0.88)';
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.2 * dpr;
          ctx.fillRect(gpS[0] - gw * 0.5, gpS[1] - 8 * dpr, gw, 16 * dpr);
          ctx.strokeRect(gpS[0] - gw * 0.5, gpS[1] - 8 * dpr, gw, 16 * dpr);
          ctx.fillStyle = '#fcd34d';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(gTxt, gpS[0], gpS[1]);
          ctx.restore();
        }
      }
      var ctxKind2 = this.multiState ? this.multiState.activeContextKind : null;
      var suppressAllyDuelLine2 = Boolean(this.multiState && (
        tgtShareShip2 ||
        ((ctxKind2 === 'multicrew' || ctxKind2 === 'interior_fps' || this.multiState.multiMode === 'squad') && tgtHex2 === '#38bdf8')
      ));
      if (povPos2 && tgtPos2 && !suppressAllyDuelLine2) {
        var pp2 = project2D(povPos2, this.plane), tp2 = project2D(tgtPos2, this.plane);
        var sP2 = toScreen(pp2.u, pp2.v), sT2 = toScreen(tp2.u, tp2.v);
        ctx.save();
        ctx.setLineDash([6 * dpr, 4 * dpr]);
        ctx.strokeStyle = tgtHex2;
        ctx.lineWidth = 1.6 * dpr;
        ctx.beginPath(); ctx.moveTo(sP2[0], sP2[1]); ctx.lineTo(sT2[0], sT2[1]); ctx.stroke();
        ctx.restore();
        if (this.multiState.engagement) {
          var er = this.multiState.engagement.rangeM;
          var eLbl = er >= 1000 ? ((er / 1000).toFixed(2) + ' km') : (Math.round(er) + ' m');
          ctx.save();
          ctx.font = 'bold ' + Math.round(9.5 * dpr) + 'px Consolas, monospace';
          ctx.fillStyle = '#fde68a';
          ctx.textAlign = 'center';
          ctx.fillText(eLbl, (sP2[0] + sT2[0]) * 0.5, (sP2[1] + sT2[1]) * 0.5 - 6 * dpr);
          ctx.restore();
        }
      }
      // Lot B (v0.8.0g): 2D Squad Tactical Zones & Focus Fire Reticles
      var sqOv2 = (this.multiState && this.multiState.multiMode === 'squad' && this.multiState.squadOverlay) ? this.multiState.squadOverlay : null;
      if (sqOv2 && Array.isArray(sqOv2.zones)) {
        for (var zi2 = 0; zi2 < sqOv2.zones.length; zi2++) {
          var zn2 = sqOv2.zones[zi2];
          if (!zn2 || !zn2.centroid) continue;
          var zP2 = project2D(zn2.centroid, this.plane);
          var zS2 = toScreen(zP2.u, zP2.v);
          var zR2 = Math.max(14 * dpr, zn2.radiusM * ppm);
          ctx.save();
          ctx.setLineDash([6 * dpr, 4 * dpr]);
          ctx.strokeStyle = zn2.pilotCount >= 2 ? 'rgba(52, 211, 153, 0.55)' : 'rgba(245, 158, 11, 0.45)';
          ctx.fillStyle = zn2.pilotCount >= 2 ? 'rgba(52, 211, 153, 0.06)' : 'rgba(245, 158, 11, 0.04)';
          ctx.lineWidth = 1.4 * dpr;
          ctx.beginPath();
          ctx.arc(zS2[0], zS2[1], zR2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = 'bold ' + Math.round(9 * dpr) + 'px Consolas, monospace';
          ctx.fillStyle = zn2.pilotCount >= 2 ? '#6ee7b7' : '#fde68a';
          ctx.textAlign = 'center';
          ctx.fillText(zn2.label + ' (' + zn2.pilotCount + ')', zS2[0], zS2[1] - zR2 - 5 * dpr);
          ctx.restore();
        }
      }
      if (sqOv2 && Array.isArray(sqOv2.focusTargets) && sqOv2.focusTargets.length > 0) {
        var posById2 = Object.create(null);
        for (var pi2 = 0; pi2 < mTracks2.length; pi2++) {
          var trP2 = mTracks2[pi2];
          if (trP2 && trP2.sample && trP2.sample.inTimeRange && trP2.sample.pos) posById2[trP2.id] = trP2.sample.pos;
        }
        for (var fti2 = 0; fti2 < sqOv2.focusTargets.length; fti2++) {
          var ft2 = sqOv2.focusTargets[fti2];
          if (!ft2 || !ft2.pos) continue;
          var fp2 = project2D(ft2.pos, this.plane);
          var fs2 = toScreen(fp2.u, fp2.v);
          var fCol2 = ft2.isCrossfire ? '#f87171' : '#fbbf24';
          var fRad2 = 8 * dpr;
          ctx.save();
          ctx.setLineDash([4 * dpr, 4 * dpr]);
          ctx.strokeStyle = ft2.isCrossfire ? 'rgba(248, 113, 113, 0.50)' : 'rgba(251, 191, 36, 0.50)';
          ctx.lineWidth = 1.2 * dpr;
          for (var fk2 = 0; fk2 < (ft2.pilotIds || []).length; fk2++) {
            var aP2 = posById2[ft2.pilotIds[fk2]];
            if (!aP2) continue;
            var ap2p = project2D(aP2, this.plane);
            var as2 = toScreen(ap2p.u, ap2p.v);
            ctx.beginPath(); ctx.moveTo(as2[0], as2[1]); ctx.lineTo(fs2[0], fs2[1]); ctx.stroke();
          }
          ctx.setLineDash([]);
          ctx.strokeStyle = fCol2;
          ctx.lineWidth = 1.8 * dpr;
          ctx.beginPath();
          ctx.moveTo(fs2[0], fs2[1] - fRad2);
          ctx.lineTo(fs2[0] + fRad2, fs2[1]);
          ctx.lineTo(fs2[0], fs2[1] + fRad2);
          ctx.lineTo(fs2[0] - fRad2, fs2[1]);
          ctx.closePath();
          ctx.stroke();
          ctx.font = 'bold ' + Math.round(9 * dpr) + 'px Consolas, monospace';
          ctx.fillStyle = fCol2;
          ctx.textAlign = 'center';
          ctx.fillText((ft2.isCrossfire ? 'CROSSFIRE \u00d7' : 'FOCUS \u00d7') + ft2.pilotCount, fs2[0], fs2[1] - fRad2 - 4 * dpr);
          ctx.restore();
        }
      }
      this._lastRenderedTrackCount = activeCnt2;
    }

    // v0.8.4: SHIP_LOCAL external threat bearing arrows (perimeter only — zero leak inside hull)
    if (isShipLocal2 && this.multiState && Array.isArray(this.multiState.externalThreats) && this.multiState.externalThreats.length > 0) {
      var extList2 = this.multiState.externalThreats;
      var pad2 = 22 * dpr;
      var palTgtExt = readCssToken2D('--tac-target', '#EF4444');
      var palAllyExt = readCssToken2D('--tac-ally', '#34D399');
      var palWarnExt = readCssToken2D('--status-warn', '#F59E0B');
      for (var eti2 = 0; eti2 < extList2.length; eti2++) {
        var eth2 = extList2[eti2];
        if (!eth2 || !eth2.bearingLocal) continue;
        var bp2 = project2D(eth2.bearingLocal, this.plane);
        var bLen2 = Math.hypot(bp2.u, bp2.v);
        if (bLen2 < 1e-4) continue;
        var ux2 = bp2.u / bLen2, uy2 = -bp2.v / bLen2;
        var ang2 = Math.atan2(uy2, ux2);
        var tEdge2 = Math.min(
          Math.abs(ux2) > 1e-3 ? ((w * 0.5 - pad2) / Math.abs(ux2)) : 1e9,
          Math.abs(uy2) > 1e-3 ? ((h * 0.5 - pad2) / Math.abs(uy2)) : 1e9
        );
        var ax2 = w * 0.5 + ux2 * tEdge2;
        var ay2 = h * 0.5 + uy2 * tEdge2;
        var eCol2 = eth2.team === 'enemy' ? palTgtExt : (eth2.team === 'ally' ? palAllyExt : palWarnExt);
        ctx.save();
        ctx.fillStyle = eCol2;
        ctx.strokeStyle = 'rgba(8, 11, 16, 0.90)';
        ctx.lineWidth = 1.2 * dpr;
        ctx.beginPath();
        ctx.moveTo(ax2 + Math.cos(ang2) * 8 * dpr, ay2 + Math.sin(ang2) * 8 * dpr);
        ctx.lineTo(ax2 - Math.cos(ang2 - 0.6) * 7 * dpr, ay2 - Math.sin(ang2 - 0.6) * 7 * dpr);
        ctx.lineTo(ax2 - Math.cos(ang2 + 0.6) * 7 * dpr, ay2 - Math.sin(ang2 + 0.6) * 7 * dpr);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        var eTxt2 = eth2.name.slice(0, 10) + ' \u00b7 ' + formatMeters(eth2.rangeM);
        ctx.font = 'bold ' + Math.round(9 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
        var etw2 = ctx.measureText(eTxt2).width + 8 * dpr;
        var elx2 = Math.max(etw2 * 0.5 + 8 * dpr, Math.min(w - etw2 * 0.5 - 8 * dpr, ax2 - Math.cos(ang2) * 28 * dpr));
        var ely2 = Math.max(12 * dpr, Math.min(h - 12 * dpr, ay2 - Math.sin(ang2) * 18 * dpr));
        ctx.fillStyle = 'rgba(10, 14, 22, 0.86)';
        ctx.strokeStyle = eCol2;
        ctx.lineWidth = 1.0 * dpr;
        ctx.fillRect(elx2 - etw2 * 0.5, ely2 - 7 * dpr, etw2, 14 * dpr);
        ctx.strokeRect(elx2 - etw2 * 0.5, ely2 - 7 * dpr, etw2, 14 * dpr);
        ctx.fillStyle = eCol2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(eTxt2, elx2, ely2);
        ctx.restore();
        this._lastExternalThreatCount++;
      }
    }

    // v0.8.6: Expanding 2D Kill Splash shockwaves (solo & multi)
    var splashList2 = (this.activeKillSplashes && this.activeKillSplashes.length)
      ? this.activeKillSplashes
      : ((this.multiState && Array.isArray(this.multiState.activeKillSplashes)) ? this.multiState.activeKillSplashes : null);
    if (splashList2 && splashList2.length > 0) {
      for (var ksi2 = 0; ksi2 < splashList2.length; ksi2++) {
        var ks2 = splashList2[ksi2];
        if (!ks2 || !ks2.pos || ks2.dtSec < 0 || ks2.dtSec > 1.6) continue;
        var tK2 = ks2.dtSec / 1.6;
        var easeK2 = 1.0 - Math.pow(1.0 - tK2, 3);
        var fadeK2 = Math.max(0.0, 1.0 - tK2);
        var pK2 = project2D(ks2.pos, this.plane);
        var sK2 = toScreen(pK2.u, pK2.v);
        var basePx2 = Math.max(18 * dpr, (ks2.isInterior ? 2.0 : Math.max(10.0, (ks2.shipLenM || 20.0) * 0.6)) * ppm);
        var outPx2 = basePx2 * (0.5 + 2.8 * easeK2);
        var inPx2 = basePx2 * (0.25 + 1.6 * easeK2);
        var rgb2 = ks2.kind === 'death' ? '255,61,87' : (ks2.kind === 'ally_down' ? '250,122,51' : '255,199,46');
        ctx.save();
        ctx.strokeStyle = 'rgba(' + rgb2 + ',' + (0.92 * fadeK2).toFixed(2) + ')';
        ctx.lineWidth = 2.4 * dpr;
        ctx.beginPath(); ctx.arc(sK2[0], sK2[1], outPx2, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(255,245,200,' + (0.78 * fadeK2).toFixed(2) + ')';
        ctx.lineWidth = 1.4 * dpr;
        ctx.beginPath(); ctx.arc(sK2[0], sK2[1], inPx2, 0, Math.PI * 2); ctx.stroke();
        for (var rk2 = 0; rk2 < 8; rk2++) {
          var aK2 = (rk2 / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(sK2[0] + Math.cos(aK2) * inPx2 * 0.7, sK2[1] + Math.sin(aK2) * inPx2 * 0.7);
          ctx.lineTo(sK2[0] + Math.cos(aK2) * outPx2 * 1.15, sK2[1] + Math.sin(aK2) * outPx2 * 1.15);
          ctx.stroke();
        }
        ctx.restore();
        this._lastKillSplashCount++;
      }
    }

    // Race S/F, S1, S2 gate bars & badges in 2D
    var allGates2 = [];
    if (this.raceTelemetry && Array.isArray(this.raceTelemetry.gates)) allGates2 = allGates2.concat(this.raceTelemetry.gates);
    if (this.raceTelemetry && Array.isArray(this.raceTelemetry.autoSectorGates)) allGates2 = allGates2.concat(this.raceTelemetry.autoSectorGates);
    if (allGates2.length > 0 &&
        (this.raceTelemetry.isRaceMode || this.raceTelemetry.customGatesActive) && this.model && this.model.frameName !== 'SHIP_LOCAL') {
      var bRad2 = (this.model.bounds && typeof this.model.bounds.radius === 'number' && isFinite(this.model.bounds.radius)) ? this.model.bounds.radius : 0;
      var hw2 = (this.raceTelemetry.isRaceMode || bRad2 >= 600.0) ? Math.max(45.0, Math.min(110.0, bRad2 * 0.045)) : 28.0;
      ctx.save();
      ctx.font = 'bold ' + Math.round(9.5 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var rg2 = 0; rg2 < allGates2.length; rg2++) {
        var g2 = allGates2[rg2];
        if (!g2 || !g2.pos || !g2.dir) continue;
        var d2Len = Math.hypot(g2.dir.x, g2.dir.y) || 1;
        var nx2 = -g2.dir.y / d2Len, ny2 = g2.dir.x / d2Len;
        var pA2g = project2D({ x: g2.pos.x - nx2 * hw2, y: g2.pos.y - ny2 * hw2, z: g2.pos.z }, this.plane);
        var pB2g = project2D({ x: g2.pos.x + nx2 * hw2, y: g2.pos.y + ny2 * hw2, z: g2.pos.z }, this.plane);
        var pC2g = project2D(g2.pos, this.plane);
        var sA2g = toScreen(pA2g.u, pA2g.v), sB2g = toScreen(pB2g.u, pB2g.v), sC2g = toScreen(pC2g.u, pC2g.v);
        var lbl2 = g2.label || (g2.kind === 'start' ? 'S/F' : ('S' + rg2));
        var col2 = g2.kind === 'start' ? (g2.isCustom ? '#f59e0b' : '#f8fafc') : (lbl2 === 'S2' ? '#a78bfa' : '#22d3ee');
        ctx.strokeStyle = col2;
        ctx.lineWidth = 2.2 * dpr;
        ctx.beginPath();
        ctx.moveTo(sA2g[0], sA2g[1]);
        ctx.lineTo(sB2g[0], sB2g[1]);
        ctx.stroke();
        var tw2 = ctx.measureText(lbl2).width + 8 * dpr;
        ctx.fillStyle = 'rgba(8, 12, 18, 0.90)';
        ctx.lineWidth = 1.0 * dpr;
        ctx.fillRect(sC2g[0] - tw2 * 0.5, sC2g[1] - 18 * dpr, tw2, 14 * dpr);
        ctx.strokeRect(sC2g[0] - tw2 * 0.5, sC2g[1] - 18 * dpr, tw2, 14 * dpr);
        ctx.fillStyle = col2;
        ctx.fillText(lbl2, sC2g[0], sC2g[1] - 11 * dpr);
      }
      ctx.restore();
    }

    // Plane & scale bar overlay in bottom-right corner
    if (this.hoverIndex !== null && this.model && this.dataset && Array.isArray(this.dataset.frames) && this.hoverIndex >= 0 && this.hoverIndex < this.dataset.frames.length) {
      var hPt = this.model.localPositions ? this.model.localPositions[this.hoverIndex] : null;
      if (hPt) {
        var hp2 = project2D(hPt, this.plane);
        var hsc = toScreen(hp2.u, hp2.v);
        var hf2 = this.dataset.frames[this.hoverIndex];
        var hSec = (hf2 && typeof hf2.relTimeSec === 'number' && isFinite(hf2.relTimeSec)) ? hf2.relTimeSec : 0;
        var hmm = Math.floor(Math.max(0, hSec) / 60);
        var hss = Math.max(0, hSec) - hmm * 60;
        var htStr = (hmm < 10 ? '0' : '') + hmm + ':' + (hss < 10 ? '0' : '') + hss.toFixed(1);
        var hSpd = (hf2 && typeof hf2.speedMps === 'number' && isFinite(hf2.speedMps)) ? (Math.round(hf2.speedMps) + ' m/s') : '--';
        var hTag = 'F' + (this.hoverIndex + 1) + ' \u00B7 ' + htStr + ' \u00B7 ' + hSpd;
        ctx.save();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.92)';
        ctx.lineWidth = 1.6 * dpr;
        ctx.setLineDash([3 * dpr, 2 * dpr]);
        ctx.beginPath();
        ctx.arc(hsc[0], hsc[1], 8 * dpr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(hsc[0], hsc[1], 2.5 * dpr, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = 'bold ' + Math.round(9.5 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
        var hTw = ctx.measureText(hTag).width + 8 * dpr;
        var hBx = Math.min(w - hTw - 6 * dpr, Math.max(6 * dpr, hsc[0] + 10 * dpr));
        var hBy = Math.max(6 * dpr, hsc[1] - 18 * dpr);
        ctx.fillStyle = 'rgba(8, 11, 16, 0.90)';
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
        ctx.lineWidth = Math.max(1, 0.9 * dpr);
        ctx.fillRect(hBx, hBy, hTw, 14 * dpr);
        ctx.strokeRect(hBx, hBy, hTw, 14 * dpr);
        ctx.fillStyle = '#FDE68A';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(hTag, hBx + 4 * dpr, hBy + 7 * dpr);
        ctx.restore();
        this._lastHoverGhostDrawn = true;
      }
    }

    // Telestrator V2: World-anchored 2D XY annotations (excluded from PNG/WebM exports when suppressAnnotations2d=true)
    if (this.plane === 'xy' && !this.suppressAnnotations2d && Array.isArray(this.annotations2d) && this.annotations2d.length > 0) {
      var origA = (this.model && this.model.origin) ? this.model.origin : { x: 0, y: 0, z: 0 };
      var activeFrameA = (this.model && this.model.frameName) ? this.model.frameName : null;
      var cuA = this.view.centerU;
      var cvA = this.view.centerV;
      ctx.save();
      for (var ai = 0; ai < this.annotations2d.length; ai++) {
        var an = this.annotations2d[ai];
        if (!an || typeof an.x !== 'number' || typeof an.y !== 'number' || !isFinite(an.x) || !isFinite(an.y)) continue;
        if (an.frameName && activeFrameA && an.frameName !== activeFrameA) continue;
        var col = (an.color === '#56B4E9' || an.color === '#D55E00') ? an.color : '#F59E0B';
        var ax = w * 0.5 + ((an.x - (origA.x || 0)) - cuA) * ppm;
        var ay = h * 0.5 - ((an.y - (origA.y || 0)) - cvA) * ppm;
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = Math.max(1.5, 2.2 * dpr);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (an.type === 'arrow' && typeof an.x2 === 'number' && typeof an.y2 === 'number' && isFinite(an.x2) && isFinite(an.y2)) {
          var bx = w * 0.5 + ((an.x2 - (origA.x || 0)) - cuA) * ppm;
          var by = h * 0.5 - ((an.y2 - (origA.y || 0)) - cvA) * ppm;
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(bx, by);
          ctx.stroke();
          var ang = Math.atan2(by - ay, bx - ax);
          var head = Math.max(7 * dpr, Math.min(14 * dpr, Math.hypot(bx - ax, by - ay) * 0.28));
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx - head * Math.cos(ang - 0.45), by - head * Math.sin(ang - 0.45));
          ctx.lineTo(bx - head * Math.cos(ang + 0.45), by - head * Math.sin(ang + 0.45));
          ctx.closePath();
          ctx.fill();
          this._lastAnnotations2dCount++;
        } else if (an.type === 'circle' && typeof an.r === 'number' && isFinite(an.r) && an.r > 0) {
          var radPx = Math.max(3 * dpr, an.r * ppm);
          ctx.beginPath();
          ctx.arc(ax, ay, radPx, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 0.14;
          ctx.fill();
          ctx.globalAlpha = 1.0;
          this._lastAnnotations2dCount++;
        } else if (an.type === 'note' && an.text) {
          var nTxt = String(an.text).slice(0, 120);
          ctx.font = '600 ' + Math.round(11 * dpr) + 'px "IBM Plex Sans", "Segoe UI", sans-serif';
          var tw = ctx.measureText(nTxt).width + 12 * dpr;
          var th = 18 * dpr;
          ctx.beginPath();
          ctx.arc(ax, ay, 3.5 * dpr, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(8, 11, 16, 0.90)';
          ctx.strokeStyle = col;
          ctx.lineWidth = Math.max(1, 1.2 * dpr);
          ctx.fillRect(ax + 7 * dpr, ay - th * 0.5, tw, th);
          ctx.strokeRect(ax + 7 * dpr, ay - th * 0.5, tw, th);
          ctx.fillStyle = '#F8FAFC';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(nTxt, ax + 13 * dpr, ay);
          this._lastAnnotations2dCount++;
        }
      }
      ctx.restore();
    }

    var scale2d = this.getViewportScaleInfo();
    if (scale2d.barMeters !== this._lastScaleBarMeters || scale2d.barCssPx !== this._lastScaleBarCssPx) {
      this._lastScaleBarMeters = scale2d.barMeters;
      this._lastScaleBarCssPx = scale2d.barCssPx;
      this._lastScaleBarLabel = scale2d.label;
      if (typeof this.onScaleChanged === 'function') this.onScaleChanged(scale2d);
    }

    var labels = planeLabels(this.plane);
    var barMeters = step;
    var barPx = barMeters * ppm;
    var pad = 14 * dpr;
    var bx2 = w - pad;
    var bx1 = bx2 - barPx;
    var by = h - pad;

    ctx.save();
    ctx.font = (11 * dpr) + 'px Consolas, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    var modeTag = (this.model && this.model.filterMode === 'raw') ? ' [RAW]' : ' [FILTERED]';
    var solarTag = (this.model && this.model.frameName === 'SOLAR_SYSTEM' && step >= 100000) ? ' [SOLAR]' : '';
    ctx.fillText('Plane: ' + this.plane.toUpperCase() + ' [' + labels.u + ' / ' + labels.v + ']  Grid: ' + formatMeters(step) + modeTag + solarTag, bx2, by - 36 * dpr);

    if (this.model && this.model.frameName === 'SHIP_LOCAL' && this.shipZFilter) {
      ctx.fillStyle = '#2dd4bf';
      ctx.fillText('Z-Slice: ' + this.shipZFilter.zMin.toFixed(1) + 'm .. ' + this.shipZFilter.zMax.toFixed(1) + 'm', bx2, by - 52 * dpr);
    }

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2 * dpr;
    ctx.beginPath();
    ctx.moveTo(bx1, by - 4 * dpr);
    ctx.lineTo(bx1, by);
    ctx.lineTo(bx2, by);
    ctx.lineTo(bx2, by - 4 * dpr);
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(formatMeters(barMeters), bx2, by - 2 * dpr);
    ctx.restore();

    this.renderCount++;
  };

  Renderer2D.prototype.setShowCombatFx = function (show) {
    this.showCombatFx = Boolean(show);
    this.render();
  };

  Renderer2D.prototype.setShowWeaponArcs = function (show) {
    this.showWeaponArcs = Boolean(show);
    this.render();
  };

  Renderer2D.prototype.setShowFovCone = function (show) {
    this.showFovCone = Boolean(show);
    this.fovScope = this.showFovCone ? (this.fovScope === 'off' ? 'all' : this.fovScope) : 'off';
    this.render();
  };

  Renderer2D.prototype.setFovScope = function (scope) {
    if (scope !== 'all' && scope !== 'pov_target' && scope !== 'pov' && scope !== 'off') return;
    this.fovScope = scope;
    this.showFovCone = (scope !== 'off');
    this.render();
  };

  Renderer2D.prototype.setShowShipInteriorShell = function (show) {
    this.showShipInteriorShell = Boolean(show);
    this.render();
  };

  Renderer2D.prototype.setFpsHeatmap = function (heatmap, enabled) {
    this.fpsHeatmap = heatmap || null;
    if (typeof enabled === 'boolean') this.showFpsHeatmap = enabled;
    this.render();
  };

  Renderer2D.prototype.setFloorplan = function (fp) {
    this.floorplan = fp || null;
    this.render();
  };

  Renderer2D.prototype.setActiveMap25d = function (mapDef, skipRender) {
    this.activeMap25d = (mapDef && typeof mapDef === 'object') ? mapDef : null;
    if (!skipRender) this.render();
  };

  Renderer2D.prototype.setActiveTrack3d = function (trackDef, skipRender) {
    this.activeTrack3d = (trackDef && typeof trackDef === 'object') ? trackDef : null;
    if (!skipRender) this.render();
  };

  Renderer2D.prototype._worldPtToModel2D = function (wx, wy, wz) {
    var mOrig = (this.model && this.model.origin) ? this.model.origin : { x: 0, y: 0, z: 0 };
    var dx = wx - (mOrig.x || 0), dy = wy - (mOrig.y || 0), dz = wz - (mOrig.z || 0);
    var enu = this.model ? this.model.enuBasis : null;
    if (enu && global.ScReplayParser && typeof global.ScReplayParser.rotateVecToEnu === 'function') {
      return global.ScReplayParser.rotateVecToEnu({ x: dx, y: dy, z: dz }, enu);
    }
    return { x: dx, y: dy, z: dz };
  };

  Renderer2D.prototype._drawDecks25dXY = function (ctx, decks, scaleM, baseOrigin, isWorldCoords, zLo, zHi, toScreen, dpr, ppm) {
    if (!Array.isArray(decks) || !decks.length) return false;
    var self = this;
    var plane = this.plane;
    function mapPt(px, py, pz) {
      var gx = baseOrigin[0] + px * scaleM;
      var gy = baseOrigin[1] + py * scaleM;
      var gz = baseOrigin[2] + pz;
      var loc = isWorldCoords ? self._worldPtToModel2D(gx, gy, gz) : { x: gx, y: gy, z: gz };
      var q = project2D(loc, plane);
      return toScreen(q.u, q.v);
    }
    var drawnAny = false;
    ctx.save();
    for (var d = 0; d < decks.length; d++) {
      var dk = decks[d];
      if (!dk) continue;
      var z0 = (typeof dk.z_m === 'number' && isFinite(dk.z_m))
        ? dk.z_m
        : (((typeof dk.z_norm === 'number' && isFinite(dk.z_norm)) ? dk.z_norm : 0) * scaleM);
      var wallH = (typeof dk.wall_h_m === 'number' && isFinite(dk.wall_h_m) && dk.wall_h_m > 0) ? dk.wall_h_m : 3.0;
      var deckLocZ = isWorldCoords ? self._worldPtToModel2D(baseOrigin[0], baseOrigin[1], baseOrigin[2] + z0).z : (baseOrigin[2] + z0);
      var isActDeck = (decks.length === 1) || (!isFinite(zLo) && !isFinite(zHi)) || (deckLocZ + wallH >= zLo - 1.2 && deckLocZ <= zHi + 1.2);
      var alphaMul = isActDeck ? 1.0 : 0.26;
      ctx.globalAlpha = alphaMul;

      var floors = Array.isArray(dk.floors) ? dk.floors : [];
      for (var fi = 0; fi < floors.length; fi++) {
        var poly = floors[fi];
        if (!Array.isArray(poly) || poly.length < 3) continue;
        ctx.fillStyle = 'rgba(30, 58, 78, 0.24)';
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
        ctx.lineWidth = 1.0 * dpr;
        ctx.beginPath();
        var fp0 = mapPt(poly[0][0], poly[0][1], z0);
        ctx.moveTo(fp0[0], fp0[1]);
        for (var pk = 1; pk < poly.length; pk++) {
          var fpn = mapPt(poly[pk][0], poly[pk][1], z0);
          ctx.lineTo(fpn[0], fpn[1]);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        drawnAny = true;
      }

      var walls = Array.isArray(dk.walls) ? dk.walls : [];
      for (var wi = 0; wi < walls.length; wi++) {
        var wl = walls[wi];
        var wPts = Array.isArray(wl) ? wl : (wl && Array.isArray(wl.points) ? wl.points : null);
        var wKind = (!Array.isArray(wl) && wl && wl.kind) ? wl.kind : 'solid';
        if (!wPts || wPts.length < 2) continue;
        if (wKind === 'window') {
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.88)';
          ctx.lineWidth = 1.8 * dpr;
          ctx.setLineDash([4 * dpr, 2 * dpr]);
        } else if (wKind === 'railing') {
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
          ctx.lineWidth = 1.2 * dpr;
          ctx.setLineDash([2 * dpr, 2 * dpr]);
        } else {
          ctx.strokeStyle = 'rgba(148, 210, 224, 0.86)';
          ctx.lineWidth = 1.8 * dpr;
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        var ws0 = mapPt(wPts[0][0], wPts[0][1], z0);
        ctx.moveTo(ws0[0], ws0[1]);
        for (var wk = 1; wk < wPts.length; wk++) {
          var wsn = mapPt(wPts[wk][0], wPts[wk][1], z0);
          ctx.lineTo(wsn[0], wsn[1]);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        drawnAny = true;
      }

      var obs = Array.isArray(dk.obstacles) ? dk.obstacles : [];
      for (var oi = 0; oi < obs.length; oi++) {
        var ob = obs[oi];
        if (!ob) continue;
        var oKind = ob.kind || 'low_cover';
        ctx.fillStyle = oKind === 'high_cover' ? 'rgba(51, 65, 85, 0.56)'
          : (oKind === 'pillar' ? 'rgba(100, 116, 139, 0.65)' : 'rgba(245, 158, 11, 0.34)');
        ctx.strokeStyle = oKind === 'high_cover' ? 'rgba(148, 163, 184, 0.90)' : 'rgba(251, 191, 36, 0.88)';
        ctx.lineWidth = 1.2 * dpr;
        var obPoly2 = Array.isArray(ob.polygon) ? ob.polygon : (Array.isArray(ob.footprint) ? ob.footprint : null);
        if (obPoly2 && obPoly2.length >= 3) {
          ctx.beginPath();
          var op0 = mapPt(obPoly2[0][0], obPoly2[0][1], z0);
          ctx.moveTo(op0[0], op0[1]);
          for (var ok = 1; ok < obPoly2.length; ok++) {
            var opn = mapPt(obPoly2[ok][0], obPoly2[ok][1], z0);
            ctx.lineTo(opn[0], opn[1]);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          this._lastObstacle2DCount++;
          drawnAny = true;
        } else if (isFinite(ob.x) && isFinite(ob.y)) {
          var oc = mapPt(ob.x, ob.y, z0);
          var orPx = Math.max(3 * dpr, ((ob.r || ob.w || 0.9) * scaleM * 0.5) * ppm);
          ctx.beginPath();
          if (oKind === 'pillar') ctx.arc(oc[0], oc[1], orPx, 0, Math.PI * 2);
          else ctx.rect(oc[0] - orPx, oc[1] - orPx, orPx * 2, orPx * 2);
          ctx.fill();
          ctx.stroke();
          this._lastObstacle2DCount++;
          drawnAny = true;
        }
      }

      var portals = Array.isArray(dk.portals) ? dk.portals : [];
      for (var pti = 0; pti < portals.length; pti++) {
        var pt = portals[pti];
        if (!pt) continue;
        var ptType = pt.type || 'door';
        if (Array.isArray(pt.polygon) && pt.polygon.length >= 3) {
          var pPoly = pt.polygon;
          ctx.beginPath();
          var pp0 = mapPt(pPoly[0][0], pPoly[0][1], z0);
          ctx.moveTo(pp0[0], pp0[1]);
          for (var ppk = 1; ppk < pPoly.length; ppk++) {
            var ppn = mapPt(pPoly[ppk][0], pPoly[ppk][1], z0);
            ctx.lineTo(ppn[0], ppn[1]);
          }
          ctx.closePath();
          ctx.fillStyle = 'rgba(34, 197, 94, 0.24)';
          ctx.fill();
          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = 1.6 * dpr;
          ctx.stroke();
          var sFrom = null, sTo = null;
          if (Array.isArray(pt.slope_from) && pt.slope_from.length >= 2 && Array.isArray(pt.slope_to) && pt.slope_to.length >= 2) {
            sFrom = mapPt(pt.slope_from[0], pt.slope_from[1], z0);
            sTo = mapPt(pt.slope_to[0], pt.slope_to[1], z0);
          } else if (Array.isArray(pt.vertex_z_m) && pt.vertex_z_m.length === pPoly.length) {
            var loI = 0, hiI = 0;
            for (var vzi = 1; vzi < pPoly.length; vzi++) {
              if (pt.vertex_z_m[vzi] < pt.vertex_z_m[loI]) loI = vzi;
              if (pt.vertex_z_m[vzi] > pt.vertex_z_m[hiI]) hiI = vzi;
            }
            sFrom = mapPt(pPoly[loI][0], pPoly[loI][1], z0);
            sTo = mapPt(pPoly[hiI][0], pPoly[hiI][1], z0);
          } else {
            var oppI = Math.floor(pPoly.length * 0.5);
            sFrom = mapPt(pPoly[0][0], pPoly[0][1], z0);
            sTo = mapPt(pPoly[oppI][0], pPoly[oppI][1], z0);
          }
          if (sFrom && sTo && Math.hypot(sTo[0] - sFrom[0], sTo[1] - sFrom[1]) > 2) {
            var sAng = Math.atan2(sTo[1] - sFrom[1], sTo[0] - sFrom[0]);
            var ah = 5.5 * dpr;
            ctx.beginPath();
            ctx.moveTo(sFrom[0], sFrom[1]);
            ctx.lineTo(sTo[0], sTo[1]);
            ctx.moveTo(sTo[0] - Math.cos(sAng - 0.5) * ah, sTo[1] - Math.sin(sAng - 0.5) * ah);
            ctx.lineTo(sTo[0], sTo[1]);
            ctx.lineTo(sTo[0] - Math.cos(sAng + 0.5) * ah, sTo[1] - Math.sin(sAng + 0.5) * ah);
            ctx.strokeStyle = '#86efac';
            ctx.lineWidth = 1.4 * dpr;
            ctx.stroke();
          }
          drawnAny = true;
          continue;
        }
        if (!isFinite(pt.x) || !isFinite(pt.y)) continue;
        var ps = mapPt(pt.x, pt.y, z0);
        ctx.strokeStyle = ptType === 'airlock' ? '#ef4444'
          : (ptType === 'elevator' ? '#a855f7'
            : (ptType === 'stairs' || ptType === 'ladder' || ptType === 'ramp' ? '#22c55e' : '#38bdf8'));
        ctx.lineWidth = 1.6 * dpr;
        var pr = 4.2 * dpr;
        ctx.beginPath();
        if (ptType === 'stairs' || ptType === 'ladder' || ptType === 'ramp') {
          ctx.moveTo(ps[0] - pr, ps[1] + pr);
          ctx.lineTo(ps[0], ps[1] - pr);
          ctx.lineTo(ps[0] + pr, ps[1] + pr);
          ctx.closePath();
        } else {
          ctx.rect(ps[0] - pr, ps[1] - pr, pr * 2, pr * 2);
        }
        ctx.stroke();
        drawnAny = true;
      }

      var objs = Array.isArray(dk.objectives) ? dk.objectives : [];
      for (var bi = 0; bi < objs.length; bi++) {
        var obj = objs[bi];
        if (!obj || !isFinite(obj.x) || !isFinite(obj.y)) continue;
        var bs = mapPt(obj.x, obj.y, z0);
        ctx.strokeStyle = '#38bdf8';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
        ctx.lineWidth = 1.6 * dpr;
        var br = 5.0 * dpr;
        ctx.beginPath();
        ctx.moveTo(bs[0], bs[1] - br);
        ctx.lineTo(bs[0] + br, bs[1]);
        ctx.lineTo(bs[0], bs[1] + br);
        ctx.lineTo(bs[0] - br, bs[1]);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        if (obj.label && isActDeck) {
          ctx.font = 'bold ' + Math.round(8.5 * dpr) + 'px Consolas, monospace';
          ctx.fillStyle = '#bae6fd';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(String(obj.label), bs[0], bs[1] - br - 2 * dpr);
        }
        drawnAny = true;
      }

      if (isActDeck) {
        var calls = Array.isArray(dk.callouts) ? dk.callouts : [];
        if (calls.length > 0) {
          ctx.font = Math.round(9 * dpr) + 'px "IBM Plex Mono", Consolas, monospace';
          ctx.fillStyle = 'rgba(203, 213, 225, 0.78)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (var ci = 0; ci < calls.length; ci++) {
            var cal = calls[ci];
            if (!cal || !cal.label || !isFinite(cal.x) || !isFinite(cal.y)) continue;
            var cs = mapPt(cal.x, cal.y, z0);
            ctx.fillText(String(cal.label), cs[0], cs[1]);
          }
        }
      }
    }
    ctx.restore();
    return drawnAny;
  };

  Renderer2D.prototype.setActiveKillSplashes = function (list, skipRender) {
    this.activeKillSplashes = (Array.isArray(list) && list.length > 0) ? list : null;
    if (!skipRender) this.render();
  };

  Renderer2D.prototype.setShowGVision = function (show) {
    this.showGVision = Boolean(show);
    this.render();
  };

  Renderer2D.prototype.setHeadTrackerState = function (active, comp, skipRender) {
    this.headTrackerActive = Boolean(active);
    this.headTrackerComp = comp || null;
    if (!skipRender) this.render();
  };

  Renderer2D.prototype.getDiagnostics = function () {
    return {
      plane: this.plane,
      width: this.canvas.width,
      height: this.canvas.height,
      showCombatFx: this.showCombatFx,
      showWeaponArcs: this.showWeaponArcs,
      showFovCone: this.showFovCone,
      fovScope: this.fovScope,
      showShipInteriorShell: this.showShipInteriorShell,
      lastShipInteriorShell2DDrawn: this._lastShipInteriorShell2DDrawn,
      lastShipInteriorShell2DKey: this._lastShipInteriorShell2DKey,
      lastBlueprint2dSliceSegCount: this._lastBlueprint2dSliceSegCount,
      showGVision: this.showGVision,
      lastGVisionState: this._lastGVisionState,
      lastWeaponArcCount: this._lastWeaponArcCount,
      lastActorMode: this._lastActorMode,
      lastSubMode: this._lastSubMode,
      trailWindowSec: this.trailWindowSec,
      shipScaleMode: this.shipScaleMode,
      lastActiveNoiseBubbleCount: this._lastActiveNoiseBubbleCount,
      renderedTrackCount: this._lastRenderedTrackCount,
      lastExternalThreatCount: this._lastExternalThreatCount || 0,
      lastHeatmapCellCount: this._lastHeatmapCellCount || 0,
      lastKillZoneCount: this._lastKillZoneCount || 0,
      lastLzRingCount: this._lastLzRingCount || 0,
      lastMedevacCount: this._lastMedevacCount || 0,
      lastFloorplanDrawn: Boolean(this._lastFloorplanDrawn),
      lastFloorplanDeck: this._lastFloorplanDeck || null,
      lastMap25dDrawn: Boolean(this._lastMap25dDrawn),
      lastMap25dKey: this._lastMap25dKey || null,
      lastInterior25d2DDrawn: Boolean(this._lastInterior25d2DDrawn),
      lastTrack3d2DDrawn: Boolean(this._lastTrack3d2DDrawn),
      lastTrack3dKey: this._lastTrack3dKey || null,
      lastObstacle2DCount: this._lastObstacle2DCount || 0,
      lastKillSplashCount: this._lastKillSplashCount || 0,
      renderCount: this.renderCount,
      hoverIndex: this.hoverIndex,
      lastHoverGhostDrawn: this._lastHoverGhostDrawn,
      scaleBarMeters: this._lastScaleBarMeters,
      scaleBarCssPx: this._lastScaleBarCssPx,
      scaleBarLabel: this._lastScaleBarLabel,
      pixelsPerMeter: this.view.pixelsPerMeter,
      trailStride2D: this._lastTrailStride2D || 1,
      dprCap: this.dprCap || 2,
      lastAnnotations2dCount: this._lastAnnotations2dCount || 0
    };
  };

  global.ScReplayRenderer2D = Renderer2D;
  global.ApsilReplayRenderer2D = Renderer2D;
})(window);
