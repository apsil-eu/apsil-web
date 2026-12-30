(function (global) {
  'use strict';

  var A = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});

  var ALLOWED_COLORS = ['#F59E0B', '#56B4E9', '#D55E00'];

  function normalizeColor(c) {
    var up = String(c || '').toUpperCase();
    for (var i = 0; i < ALLOWED_COLORS.length; i++) {
      if (ALLOWED_COLORS[i] === up) return ALLOWED_COLORS[i];
    }
    return ALLOWED_COLORS[0];
  }

  function sanitizeAnnotation2d(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var type = raw.type;
    if (type !== 'arrow' && type !== 'circle' && type !== 'note') return null;
    var x = Number(raw.x);
    var y = Number(raw.y);
    if (!isFinite(x) || !isFinite(y)) return null;
    var rawId = (raw.id !== undefined && raw.id !== null) ? String(raw.id) : '';
    var safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || ('an_' + Date.now());
    var out = {
      id: safeId,
      type: type,
      color: normalizeColor(raw.color),
      x: Math.round(x * 1000) / 1000,
      y: Math.round(y * 1000) / 1000,
      frameName: (typeof raw.frameName === 'string' && raw.frameName.trim()) ? raw.frameName.trim().slice(0, 32) : null
    };
    if (type === 'arrow') {
      var x2 = Number(raw.x2);
      var y2 = Number(raw.y2);
      if (!isFinite(x2) || !isFinite(y2)) return null;
      out.x2 = Math.round(x2 * 1000) / 1000;
      out.y2 = Math.round(y2 * 1000) / 1000;
    } else if (type === 'circle') {
      var r = Number(raw.r);
      if (!isFinite(r) || r <= 0) return null;
      out.r = Math.round(r * 1000) / 1000;
    } else if (type === 'note') {
      var txt = String(raw.text || '').trim().slice(0, 120);
      if (!txt) return null;
      out.text = txt;
    }
    return out;
  }

  A.sanitizeAnnotation2d = sanitizeAnnotation2d;

  function attachTelestrator(ctx) {
    var els = ctx.els;
    var state = ctx.state;
    var actions = ctx.actions;
    var renderer2d = ctx.renderers.renderer2d;

    var strokesV1 = [];
    var draftV1 = null;
    var draftV2 = null;
    var drawing = false;
    var annSeq = 0;

    if (typeof state.telestratorActive !== 'boolean') state.telestratorActive = false;
    if (!state.telestratorMode) state.telestratorMode = 'v1'; // 'v1' (Live Chalk) | 'v2' (2D XY Anchored)
    if (!state.telestratorTool) state.telestratorTool = 'free'; // 'free' | 'arrow' | 'circle' | 'note'
    if (!state.telestratorColor) state.telestratorColor = ALLOWED_COLORS[0];

    function getActiveBookmark() {
      if (!Array.isArray(state.bookmarks) || !state.bookmarks.length) return null;
      if (state.activeBookmarkId) {
        for (var i = 0; i < state.bookmarks.length; i++) {
          if (state.bookmarks[i] && state.bookmarks[i].id === state.activeBookmarkId) return state.bookmarks[i];
        }
      }
      return state.bookmarks[state.bookmarks.length - 1] || null;
    }

    function ensureActiveBookmarkForV2() {
      var bm = getActiveBookmark();
      if (bm) {
        state.activeBookmarkId = bm.id;
        if (!Array.isArray(bm.annotations_2d)) bm.annotations_2d = [];
        return bm;
      }
      if (!actions.addBookmark) return null;
      var fr = state.language === 'fr';
      var created = actions.addBookmark(fr ? 'Note 2D' : '2D Note', state.currentIndex);
      if (created) {
        state.activeBookmarkId = created.id;
        if (!Array.isArray(created.annotations_2d)) created.annotations_2d = [];
      }
      return created;
    }

    function syncAnnotations2dToRenderer() {
      if (!renderer2d || typeof renderer2d.setAnnotations2d !== 'function') return;
      var bm = getActiveBookmark();
      var list = (bm && Array.isArray(bm.annotations_2d)) ? bm.annotations_2d : [];
      renderer2d.setAnnotations2d(list);
    }

    function resizeTelestratorCanvas() {
      var canvas = els.telestratorCanvas;
      var host = els.viewportStage || els.viewportContainer;
      if (!canvas || !host) return false;
      var rect = host.getBoundingClientRect ? host.getBoundingClientRect() : null;
      if (!rect || rect.width < 2 || rect.height < 2) return false;
      var dpr = Math.min(window.devicePixelRatio || 1, state.videoEcoMode ? 1 : 2);
      var w = Math.max(1, Math.floor(rect.width * dpr));
      var h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      renderChalkV1();
      return true;
    }

    function drawArrow2d(c, x1, y1, x2, y2, dpr) {
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
      var ang = Math.atan2(y2 - y1, x2 - x1);
      var head = Math.max(8 * dpr, Math.min(16 * dpr, Math.hypot(x2 - x1, y2 - y1) * 0.25));
      c.beginPath();
      c.moveTo(x2, y2);
      c.lineTo(x2 - head * Math.cos(ang - 0.45), y2 - head * Math.sin(ang - 0.45));
      c.lineTo(x2 - head * Math.cos(ang + 0.45), y2 - head * Math.sin(ang + 0.45));
      c.closePath();
      c.fill();
    }

    function drawStrokeV1(c, st, w, h, dpr) {
      if (!st) return;
      c.strokeStyle = normalizeColor(st.color);
      c.fillStyle = normalizeColor(st.color);
      c.lineWidth = Math.max(2, 2.6 * dpr);
      c.lineCap = 'round';
      c.lineJoin = 'round';
      if (st.tool === 'free' && Array.isArray(st.pts) && st.pts.length >= 2) {
        c.beginPath();
        c.moveTo(st.pts[0][0] * w, st.pts[0][1] * h);
        for (var i = 1; i < st.pts.length; i++) {
          c.lineTo(st.pts[i][0] * w, st.pts[i][1] * h);
        }
        c.stroke();
      } else if (st.tool === 'arrow') {
        drawArrow2d(c, st.x1 * w, st.y1 * h, st.x2 * w, st.y2 * h, dpr);
      } else if (st.tool === 'circle') {
        var cx = st.x1 * w;
        var cy = st.y1 * h;
        var rx = (st.x2 - st.x1) * w;
        var ry = (st.y2 - st.y1) * h;
        var r = Math.hypot(rx, ry);
        if (r > 1) {
          c.beginPath();
          c.arc(cx, cy, r, 0, Math.PI * 2);
          c.stroke();
          c.globalAlpha = 0.12;
          c.fill();
          c.globalAlpha = 1.0;
        }
      }
    }

    function renderChalkV1() {
      var canvas = els.telestratorCanvas;
      if (!canvas) return;
      var c = canvas.getContext('2d');
      if (!c) return;
      var w = canvas.width;
      var h = canvas.height;
      c.clearRect(0, 0, w, h);
      var dpr = Math.min(window.devicePixelRatio || 1, state.videoEcoMode ? 1 : 2);
      c.save();
      for (var i = 0; i < strokesV1.length; i++) {
        drawStrokeV1(c, strokesV1[i], w, h, dpr);
      }
      if (draftV1) {
        drawStrokeV1(c, draftV1, w, h, dpr);
      }
      // Live preview for V2 drag on overlay canvas before committing to Renderer2D
      if (draftV2 && els.canvas2d) {
        var stageRect = canvas.getBoundingClientRect();
        var c2Rect = els.canvas2d.getBoundingClientRect();
        var offX = (c2Rect.left - stageRect.left) * dpr;
        var offY = (c2Rect.top - stageRect.top) * dpr;
        c.strokeStyle = normalizeColor(draftV2.color);
        c.fillStyle = normalizeColor(draftV2.color);
        c.lineWidth = Math.max(2, 2.4 * dpr);
        c.setLineDash([5 * dpr, 4 * dpr]);
        if (draftV2.type === 'arrow') {
          drawArrow2d(c, offX + draftV2.sx1 * dpr, offY + draftV2.sy1 * dpr, offX + draftV2.sx2 * dpr, offY + draftV2.sy2 * dpr, dpr);
        } else if (draftV2.type === 'circle') {
          var rad = Math.hypot((draftV2.sx2 - draftV2.sx1) * dpr, (draftV2.sy2 - draftV2.sy1) * dpr);
          c.beginPath();
          c.arc(offX + draftV2.sx1 * dpr, offY + draftV2.sy1 * dpr, Math.max(2, rad), 0, Math.PI * 2);
          c.stroke();
        }
        c.setLineDash([]);
      }
      c.restore();
    }

    function syncTelestratorUI() {
      var active = Boolean(state.telestratorActive);
      var isV2 = state.telestratorMode === 'v2';
      var showBar = active || isV2;
      var willHide = !showBar || Boolean(state.cinemaMode);
      var wasHidden = els.telestratorBar ? els.telestratorBar.classList.contains('hidden') : true;
      if (els.appShell) {
        els.appShell.setAttribute('data-tele-active', showBar ? '1' : '0');
      }
      if (els.viewportStage) {
        els.viewportStage.setAttribute('data-tele-active', showBar ? '1' : '0');
      }
      if (els.telestratorCanvas) {
        els.telestratorCanvas.classList.toggle('is-drawing', active);
      }
      if (els.telestratorBar) {
        els.telestratorBar.classList.toggle('hidden', willHide);
        els.telestratorBar.classList.toggle('is-active', active);
        els.telestratorBar.setAttribute('data-tele-mode', state.telestratorMode);
      }
      if (wasHidden !== willHide) {
        if (ctx.renderers.renderer3d && ctx.renderers.renderer3d.markResizeDirty) ctx.renderers.renderer3d.markResizeDirty();
        if (renderer2d && renderer2d.markResizeDirty) renderer2d.markResizeDirty();
        resizeTelestratorCanvas();
      }
      if (els.btnTelestratorToggle) {
        els.btnTelestratorToggle.classList.toggle('active', active);
        els.btnTelestratorToggle.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
      if (els.btnTeleDrawOn) {
        els.btnTeleDrawOn.classList.toggle('active', active);
        els.btnTeleDrawOn.setAttribute('aria-pressed', active ? 'true' : 'false');
      }
      var modeBtns = els.telestratorBar ? els.telestratorBar.querySelectorAll('[data-tele-mode-btn]') : [];
      for (var mi = 0; mi < modeBtns.length; mi++) {
        var mAct = modeBtns[mi].getAttribute('data-tele-mode-btn') === state.telestratorMode;
        modeBtns[mi].classList.toggle('active', mAct);
        modeBtns[mi].setAttribute('aria-pressed', mAct ? 'true' : 'false');
      }
      var toolBtns = els.telestratorBar ? els.telestratorBar.querySelectorAll('[data-tele-tool]') : [];
      for (var ti = 0; ti < toolBtns.length; ti++) {
        var tName = toolBtns[ti].getAttribute('data-tele-tool');
        var hideTool = (isV2 && tName === 'free') || (!isV2 && tName === 'note');
        toolBtns[ti].classList.toggle('hidden', hideTool);
        toolBtns[ti].classList.toggle('active', tName === state.telestratorTool);
        toolBtns[ti].setAttribute('aria-pressed', tName === state.telestratorTool ? 'true' : 'false');
      }
      if (els.telestratorNoteInput) {
        els.telestratorNoteInput.classList.toggle('hidden', !(isV2 && state.telestratorTool === 'note'));
      }
      var colBtns = els.telestratorBar ? els.telestratorBar.querySelectorAll('[data-tele-color]') : [];
      for (var ci = 0; ci < colBtns.length; ci++) {
        var cAct = normalizeColor(colBtns[ci].getAttribute('data-tele-color')) === state.telestratorColor;
        colBtns[ci].classList.toggle('active', cAct);
        colBtns[ci].setAttribute('aria-pressed', cAct ? 'true' : 'false');
      }
      syncAnnotations2dToRenderer();
    }

    function setTelestratorActive(active) {
      state.telestratorActive = Boolean(active);
      if (state.telestratorActive) {
        resizeTelestratorCanvas();
      }
      syncTelestratorUI();
      return state.telestratorActive;
    }

    function toggleTelestrator() {
      return setTelestratorActive(!state.telestratorActive);
    }

    function setTelestratorMode(mode) {
      if (mode !== 'v1' && mode !== 'v2') return state.telestratorMode;
      state.telestratorMode = mode;
      if (mode === 'v2') {
        if (state.viewMode !== '2d' && actions.setViewMode) actions.setViewMode('2d');
        if (state.plane2d !== 'xy' && actions.setPlane2D) actions.setPlane2D('xy');
        if (state.telestratorTool === 'free') state.telestratorTool = 'arrow';
        ensureActiveBookmarkForV2();
      } else {
        if (state.telestratorTool === 'note') state.telestratorTool = 'free';
      }
      syncTelestratorUI();
      return state.telestratorMode;
    }

    function setTelestratorTool(tool) {
      if (tool !== 'free' && tool !== 'arrow' && tool !== 'circle' && tool !== 'note') return state.telestratorTool;
      state.telestratorTool = tool;
      if (tool === 'note' && state.telestratorMode !== 'v2') {
        setTelestratorMode('v2');
      }
      syncTelestratorUI();
      return state.telestratorTool;
    }

    function setTelestratorColor(color) {
      state.telestratorColor = normalizeColor(color);
      syncTelestratorUI();
      return state.telestratorColor;
    }

    function addStrokeV1(stroke) {
      if (!stroke || typeof stroke !== 'object') return null;
      var s = {
        tool: (stroke.tool === 'arrow' || stroke.tool === 'circle') ? stroke.tool : 'free',
        color: normalizeColor(stroke.color || state.telestratorColor),
        pts: Array.isArray(stroke.pts) ? stroke.pts : null,
        x1: Number(stroke.x1) || 0,
        y1: Number(stroke.y1) || 0,
        x2: Number(stroke.x2) || 0,
        y2: Number(stroke.y2) || 0
      };
      strokesV1.push(s);
      resizeTelestratorCanvas();
      renderChalkV1();
      return s;
    }

    function addAnnotation2d(annRaw, bookmarkId) {
      var bm = null;
      if (bookmarkId && Array.isArray(state.bookmarks)) {
        for (var i = 0; i < state.bookmarks.length; i++) {
          if (state.bookmarks[i] && state.bookmarks[i].id === bookmarkId) { bm = state.bookmarks[i]; break; }
        }
      }
      if (!bm) bm = ensureActiveBookmarkForV2();
      if (!bm) return null;
      annSeq++;
      var copy = Object.assign({}, annRaw || {});
      if (!copy.id) copy.id = 'an_' + Date.now() + '_' + annSeq;
      if (!copy.color) copy.color = state.telestratorColor;
      if (!copy.frameName && state.model && state.model.frameName) copy.frameName = state.model.frameName;
      var clean = sanitizeAnnotation2d(copy);
      if (!clean) return null;
      if (!Array.isArray(bm.annotations_2d)) bm.annotations_2d = [];
      bm.annotations_2d.push(clean);
      syncAnnotations2dToRenderer();
      if (actions.renderDebriefPanel) actions.renderDebriefPanel();
      return clean;
    }

    function undoTelestrator() {
      if (state.telestratorMode === 'v2') {
        var bm = getActiveBookmark();
        if (bm && Array.isArray(bm.annotations_2d) && bm.annotations_2d.length > 0) {
          bm.annotations_2d.pop();
          syncAnnotations2dToRenderer();
          if (actions.renderDebriefPanel) actions.renderDebriefPanel();
          return true;
        }
        return false;
      }
      if (strokesV1.length > 0) {
        strokesV1.pop();
        renderChalkV1();
        return true;
      }
      return false;
    }

    function clearTelestrator(opts) {
      var o = opts || {};
      if (o.mode === 'v2' || (!o.mode && state.telestratorMode === 'v2')) {
        var bm = getActiveBookmark();
        if (bm && Array.isArray(bm.annotations_2d) && bm.annotations_2d.length > 0) {
          bm.annotations_2d = [];
          syncAnnotations2dToRenderer();
          if (actions.renderDebriefPanel) actions.renderDebriefPanel();
          return true;
        }
        return false;
      }
      if (!strokesV1.length && !draftV1) return false;
      strokesV1 = [];
      draftV1 = null;
      renderChalkV1();
      if (o.reason === 'camera_orbit' && actions.showNoticeToast) {
        actions.showNoticeToast(
          state.language === 'fr'
            ? 'Craie effac\u00e9e (rotation cam\u00e9ra 3D).'
            : 'Live chalk cleared (3D camera orbited).',
          'info',
          { durationMs: 2500 }
        );
      }
      return true;
    }

    function onCamera3dOrbited() {
      if (strokesV1.length > 0) {
        clearTelestrator({ mode: 'v1', reason: 'camera_orbit' });
      }
    }

    function getTelestratorState() {
      var bm = getActiveBookmark();
      return {
        active: Boolean(state.telestratorActive),
        mode: state.telestratorMode,
        tool: state.telestratorTool,
        color: state.telestratorColor,
        v1Count: strokesV1.length,
        activeBookmarkId: bm ? bm.id : null,
        v2Count: (bm && Array.isArray(bm.annotations_2d)) ? bm.annotations_2d.length : 0
      };
    }

    // Bind canvas pointer events
    if (els.telestratorCanvas) {
      els.telestratorCanvas.addEventListener('mousedown', function (e) {
        if (!state.telestratorActive || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        resizeTelestratorCanvas();
        var rect = els.telestratorCanvas.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return;

        if (state.telestratorMode === 'v2') {
          if (state.viewMode !== '2d' || state.plane2d !== 'xy' || !renderer2d || !els.canvas2d) return;
          var c2Rect = els.canvas2d.getBoundingClientRect();
          var cx = e.clientX - c2Rect.left;
          var cy = e.clientY - c2Rect.top;
          if (cx < 0 || cy < 0 || cx > c2Rect.width || cy > c2Rect.height) return;
          var wPt = renderer2d.screenCssToWorldXY(cx, cy);
          if (!wPt) return;
          if (state.telestratorTool === 'note') {
            var rawNote = (els.telestratorNoteInput && els.telestratorNoteInput.value) ? els.telestratorNoteInput.value.trim() : '';
            var noteText = rawNote || (state.language === 'fr' ? 'Note' : 'Note');
            addAnnotation2d({ type: 'note', x: wPt.x, y: wPt.y, text: noteText, color: state.telestratorColor });
            if (els.telestratorNoteInput) els.telestratorNoteInput.value = '';
            return;
          }
          drawing = true;
          draftV2 = {
            type: state.telestratorTool === 'circle' ? 'circle' : 'arrow',
            color: state.telestratorColor,
            wx1: wPt.x,
            wy1: wPt.y,
            sx1: cx,
            sy1: cy,
            sx2: cx,
            sy2: cy
          };
          renderChalkV1();
          return;
        }

        var nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        var ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
        var effTool = state.telestratorTool;
        if (effTool === 'free') {
          if (e.shiftKey) effTool = 'arrow';
          else if (e.altKey) effTool = 'circle';
        }
        drawing = true;
        if (effTool === 'free') {
          draftV1 = { tool: 'free', color: state.telestratorColor, pts: [[nx, ny]] };
        } else {
          draftV1 = { tool: effTool, color: state.telestratorColor, x1: nx, y1: ny, x2: nx, y2: ny };
        }
        renderChalkV1();
      });

      window.addEventListener('mousemove', function (e) {
        if (!drawing) return;
        if (draftV2 && els.canvas2d) {
          var c2Rect = els.canvas2d.getBoundingClientRect();
          draftV2.sx2 = e.clientX - c2Rect.left;
          draftV2.sy2 = e.clientY - c2Rect.top;
          renderChalkV1();
          return;
        }
        if (draftV1 && els.telestratorCanvas) {
          var rect = els.telestratorCanvas.getBoundingClientRect();
          if (rect.width < 2 || rect.height < 2) return;
          var nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          var ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
          if (draftV1.tool === 'free') {
            var last = draftV1.pts[draftV1.pts.length - 1];
            if (!last || Math.hypot(nx - last[0], ny - last[1]) >= 0.002) {
              draftV1.pts.push([nx, ny]);
            }
          } else {
            draftV1.x2 = nx;
            draftV1.y2 = ny;
          }
          renderChalkV1();
        }
      });

      window.addEventListener('mouseup', function () {
        if (!drawing) return;
        drawing = false;
        if (draftV2 && renderer2d) {
          var wEnd = renderer2d.screenCssToWorldXY(draftV2.sx2, draftV2.sy2);
          if (wEnd) {
            if (draftV2.type === 'arrow' && Math.hypot(wEnd.x - draftV2.wx1, wEnd.y - draftV2.wy1) > 0.05) {
              addAnnotation2d({ type: 'arrow', color: draftV2.color, x: draftV2.wx1, y: draftV2.wy1, x2: wEnd.x, y2: wEnd.y });
            } else if (draftV2.type === 'circle') {
              var rad = Math.hypot(wEnd.x - draftV2.wx1, wEnd.y - draftV2.wy1);
              if (rad > 0.05) {
                addAnnotation2d({ type: 'circle', color: draftV2.color, x: draftV2.wx1, y: draftV2.wy1, r: rad });
              }
            }
          }
          draftV2 = null;
          renderChalkV1();
          return;
        }
        if (draftV1) {
          if (draftV1.tool === 'free') {
            if (draftV1.pts && draftV1.pts.length >= 2) strokesV1.push(draftV1);
          } else if (Math.hypot(draftV1.x2 - draftV1.x1, draftV1.y2 - draftV1.y1) > 0.005) {
            strokesV1.push(draftV1);
          }
          draftV1 = null;
          renderChalkV1();
        }
      });
    }

    // Wire toolbar controls
    if (els.btnTelestratorToggle) {
      els.btnTelestratorToggle.addEventListener('click', function () { toggleTelestrator(); });
    }
    if (els.btnTeleDrawOn) {
      els.btnTeleDrawOn.addEventListener('click', function () {
        if (state.telestratorActive || state.telestratorMode === 'v2') {
          state.telestratorMode = 'v1';
          if (state.telestratorTool === 'note') state.telestratorTool = 'free';
          setTelestratorActive(false);
        } else {
          setTelestratorActive(true);
        }
      });
    }
    if (els.btnTeleUndo) {
      els.btnTeleUndo.addEventListener('click', function () { undoTelestrator(); });
    }
    if (els.btnTeleClear) {
      els.btnTeleClear.addEventListener('click', function () { clearTelestrator(); });
    }
    if (els.telestratorBar) {
      var mBtns = els.telestratorBar.querySelectorAll('[data-tele-mode-btn]');
      for (var mi = 0; mi < mBtns.length; mi++) {
        mBtns[mi].addEventListener('click', function () {
          setTelestratorMode(this.getAttribute('data-tele-mode-btn'));
          setTelestratorActive(true);
        });
      }
      var tBtns = els.telestratorBar.querySelectorAll('[data-tele-tool]');
      for (var ti = 0; ti < tBtns.length; ti++) {
        tBtns[ti].addEventListener('click', function () {
          setTelestratorTool(this.getAttribute('data-tele-tool'));
          setTelestratorActive(true);
        });
      }
      var cBtns = els.telestratorBar.querySelectorAll('[data-tele-color]');
      for (var ci = 0; ci < cBtns.length; ci++) {
        cBtns[ci].addEventListener('click', function () {
          setTelestratorColor(this.getAttribute('data-tele-color'));
        });
      }
    }

    actions.resizeTelestratorCanvas = resizeTelestratorCanvas;
    actions.renderChalkV1 = renderChalkV1;
    actions.syncTelestratorUI = syncTelestratorUI;
    actions.syncAnnotations2dToRenderer = syncAnnotations2dToRenderer;
    actions.setTelestratorActive = setTelestratorActive;
    actions.toggleTelestrator = toggleTelestrator;
    actions.setTelestratorMode = setTelestratorMode;
    actions.setTelestratorTool = setTelestratorTool;
    actions.setTelestratorColor = setTelestratorColor;
    actions.addStrokeV1 = addStrokeV1;
    actions.addAnnotation2d = addAnnotation2d;
    actions.undoTelestrator = undoTelestrator;
    actions.clearTelestrator = clearTelestrator;
    actions.onCamera3dOrbited = onCamera3dOrbited;
    actions.getTelestratorState = getTelestratorState;
  }

  A.attachTelestrator = attachTelestrator;
})(window);
