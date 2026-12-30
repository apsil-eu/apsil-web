(function (global) {
  'use strict';

  var A = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});

  var LENS_LABELS = {
    dogfight: 'Dogfight',
    race: 'Race',
    fps: 'FPS',
    ship_interior: 'Ship Interior',
    pu_hybrid: 'PU'
  };

  var LENS_SHORT_LABELS = {
    dogfight: 'Dogfight',
    race: 'Race',
    fps: 'FPS',
    ship_interior: 'Ship',
    pu_hybrid: 'PU'
  };

  function resolveActiveLens(st, frame) {
    var s = st || {};
    var mode = s.lensMode || 'auto';
    if (mode === 'dogfight' || mode === 'race' || mode === 'fps' || mode === 'ship_interior' || mode === 'pu_hybrid') {
      return mode;
    }
    var ds = s.dataset || null;
    var f = frame || (ds && Array.isArray(ds.frames) && ds.frames[s.currentIndex] ? ds.frames[s.currentIndex] : null);
    var actCtx = (f && f.actorContext) ? f.actorContext : {};
    var subMode = actCtx.subMode || actCtx.mode || '';
    var raceTel = s.raceTelemetry || (ds && ds.raceTelemetry) || null;
    var chapters = (ds && Array.isArray(ds.puChapters)) ? ds.puChapters : [];
    var lives = (ds && Array.isArray(ds.lives)) ? ds.lives : [];
    var playerCount = Array.isArray(s.players) ? s.players.length : 0;
    var frameName = s.frameName || '';

    if (raceTel && raceTel.isRaceMode) {
      return 'race';
    }
    if (frameName === 'SHIP_LOCAL' || subMode === 'FPS_IN_SHIP') {
      return 'ship_interior';
    }
    if (chapters.length >= 2) {
      var hasMixedOrTransit = false;
      var firstKind = chapters[0] ? chapters[0].kind : null;
      for (var i = 0; i < chapters.length; i++) {
        var ck = chapters[i] ? chapters[i].kind : null;
        if (ck === 'qt' || ck === 'jump_point' || ck !== firstKind) {
          hasMixedOrTransit = true;
          break;
        }
      }
      if (hasMixedOrTransit) return 'pu_hybrid';
    }
    if (
      subMode === 'FPS_STATION' ||
      subMode === 'FPS_SURFACE' ||
      subMode === 'FPS_OUTPOST' ||
      subMode === 'EVA_ZERO_G' ||
      subMode === 'FPS' ||
      subMode === 'EVA' ||
      (ds && ds.envSummary && ds.envSummary.isFpsDominant) ||
      (lives.length >= 2 && !actCtx.inShip && actCtx.mode !== 'PILOT')
    ) {
      return 'fps';
    }
    if (playerCount >= 2 || actCtx.inShip || actCtx.mode === 'PILOT' || actCtx.isTurret || s.duelDebrief || s.lastEngagement) {
      return 'dogfight';
    }
    return chapters.length >= 2 ? 'pu_hybrid' : 'dogfight';
  }

  A.resolveActiveLens = resolveActiveLens;

  function attachControls(ctx) {
    var els = ctx.els;
    var state = ctx.state;
    var U = ctx.utils;
    var i18n = ctx.i18n;
    var actions = ctx.actions;
    var rt = ctx.runtime;
    var shipDb = ctx.renderers.shipDb;
    var renderer3d = ctx.renderers.renderer3d;
    var renderer2d = ctx.renderers.renderer2d;
    var charts = ctx.renderers.charts;

    var LANG_KEY = U.LANG_KEY;
    var EXPERT_KEY = U.EXPERT_KEY;
    var getTrackById = U.getTrackById;
    function syncLocalizedNodes() {
      var fr = state.language === 'fr';
      document.documentElement.lang = fr ? 'fr' : 'en';
      var attr = fr ? 'data-i18n-fr' : 'data-i18n-en';
      var titleAttr = fr ? 'data-i18n-title-fr' : 'data-i18n-title-en';
      var ariaAttr = fr ? 'data-i18n-aria-fr' : 'data-i18n-aria-en';
      var phAttr = fr ? 'data-i18n-placeholder-fr' : 'data-i18n-placeholder-en';

      var textNodes = document.querySelectorAll('[data-i18n-fr][data-i18n-en]');
      for (var i = 0; i < textNodes.length; i++) {
        var val = textNodes[i].getAttribute(attr);
        if (val !== null) textNodes[i].textContent = val;
      }
      var titleNodes = document.querySelectorAll('[data-i18n-title-fr][data-i18n-title-en]');
      for (var ti = 0; ti < titleNodes.length; ti++) {
        var tv = titleNodes[ti].getAttribute(titleAttr);
        if (tv !== null) titleNodes[ti].setAttribute('title', tv);
      }
      var ariaNodes = document.querySelectorAll('[data-i18n-aria-fr][data-i18n-aria-en]');
      for (var ai = 0; ai < ariaNodes.length; ai++) {
        var av = ariaNodes[ai].getAttribute(ariaAttr);
        if (av !== null) ariaNodes[ai].setAttribute('aria-label', av);
      }
      var phNodes = document.querySelectorAll('[data-i18n-placeholder-fr][data-i18n-placeholder-en]');
      for (var pi = 0; pi < phNodes.length; pi++) {
        var pv = phNodes[pi].getAttribute(phAttr);
        if (pv !== null) phNodes[pi].setAttribute('placeholder', pv);
      }
      if (els.puChaptersTip) {
        els.puChaptersTip.textContent = fr ? 'Isoler un chapitre pour 60 FPS' : 'Scope a chapter for max FPS';
      }
    }

    function setLanguage(lang) {
      state.language = (lang === 'fr') ? 'fr' : 'en';
      try { window.localStorage.setItem(LANG_KEY, state.language); } catch (e) {}
      if (els.btnLangToggle) els.btnLangToggle.textContent = state.language.toUpperCase();
      actions.updateFilterStatsBadge();
      updateDropOverlayLabels();
      updateChartsDrawerButton();
      actions.buildPlayerRosterUI();
      if (actions.renderSessionSwitcher) actions.renderSessionSwitcher();
      actions.renderDebriefPanel();
      if (actions.renderWatchStoryboard) actions.renderWatchStoryboard();
      if (actions.syncChartTrackUI) actions.syncChartTrackUI();
      if (actions.syncDeckSlicerUI) actions.syncDeckSlicerUI();
      actions.updatePhaseBanner();
      if (actions.updateClockSourceBanner) actions.updateClockSourceBanner();
      if (actions.updateStatusBadge) actions.updateStatusBadge();
      if (actions.updateDataPackPill) actions.updateDataPackPill();
      if (actions.applyVideoShellAttributes) actions.applyVideoShellAttributes();
      syncLocalizedNodes();
      actions.updateHud();
    }

    function setExperienceMode(mode, opts) {
      if (mode !== 'watch' && mode !== 'debrief' && mode !== 'lab') return state.experienceMode;
      var o = opts || {};
      state.experienceMode = mode;
      state.cinemaMode = false;
      state.preCinemaSnapshot = null;
      if (mode === 'watch') {
        state.leftInspectorCollapsed = true;
        state.leftWidthTier = 'collapsed';
        state.showSidebar = false;
        state.rightWidthTier = 'collapsed';
        state.showCharts = false;
        state.dockHeightTier = 'collapsed';
        state.expertMode = false;
      } else if (mode === 'debrief') {
        state.leftInspectorCollapsed = true;
        state.leftWidthTier = 'collapsed';
        state.showSidebar = true;
        state.rightWidthTier = (state.rightWidthTier === 'wide') ? 'wide' : 'default';
        state.showCharts = false;
        state.dockHeightTier = 'collapsed';
        state.expertMode = false;
        if (actions.setSidebarTab) actions.setSidebarTab('debrief', false);
      } else if (mode === 'lab') {
        state.leftInspectorCollapsed = false;
        state.leftWidthTier = (state.leftWidthTier === 'compact') ? 'compact' : 'default';
        state.showSidebar = true;
        state.rightWidthTier = (state.rightWidthTier === 'wide') ? 'wide' : 'default';
        state.expertMode = true;
        if (!o.keepCharts && state.dockHeightTier === 'collapsed') {
          state.showCharts = true;
          state.dockHeightTier = 'md';
        }
      }
      applyUiShellClasses();
      if (mode === 'lab' && actions.updateHud) actions.updateHud();
      if (actions.onExperienceModeChanged) actions.onExperienceModeChanged(mode);
      if (actions.syncTelestratorUI) actions.syncTelestratorUI();
      actions.renderActiveViewport();
      charts.render();
      if (actions.renderWatchStoryboard) actions.renderWatchStoryboard();
      if (!o.skipSave) savePrefs();
      return state.experienceMode;
    }

    function setExpertMode(enabled) {
      state.expertMode = Boolean(enabled);
      try { window.localStorage.setItem(EXPERT_KEY, state.expertMode ? '1' : '0'); } catch (e) {}
      applyUiShellClasses();
      actions.renderDebriefPanel();
    }

    function setChartsVisible(visible) {
      var show = Boolean(visible);
      state.showCharts = show;
      if (show && state.dockHeightTier === 'collapsed') {
        state.dockHeightTier = 'md';
      } else if (!show) {
        state.dockHeightTier = 'collapsed';
      }
      applyUiShellClasses();
      updateChartsDrawerButton();
      charts.render();
      actions.renderActiveViewport();
      savePrefs();
    }

    function setLeftWidthTier(tier) {
      if (tier !== 'collapsed' && tier !== 'compact' && tier !== 'default') return state.leftWidthTier;
      state.leftWidthTier = tier;
      state.leftInspectorCollapsed = (tier === 'collapsed');
      if (tier !== 'collapsed' && state.experienceMode !== 'lab') {
        state.experienceMode = 'lab';
      }
      applyUiShellClasses();
      if (tier !== 'collapsed' && actions.updateHud) actions.updateHud();
      actions.renderActiveViewport();
      charts.render();
      savePrefs();
      return state.leftWidthTier;
    }

    function cycleLeftWidthTier() {
      var next = state.leftWidthTier === 'compact' ? 'default' : 'compact';
      return setLeftWidthTier(next);
    }

    function setRightWidthTier(tier) {
      if (tier !== 'collapsed' && tier !== 'default' && tier !== 'wide') return state.rightWidthTier;
      state.rightWidthTier = tier;
      state.showSidebar = (tier !== 'collapsed');
      if (tier !== 'collapsed' && state.experienceMode === 'watch') {
        state.experienceMode = 'debrief';
      }
      applyUiShellClasses();
      actions.renderActiveViewport();
      charts.render();
      savePrefs();
      return state.rightWidthTier;
    }

    function cycleRightWidthTier() {
      var next = state.rightWidthTier === 'wide' ? 'default' : 'wide';
      return setRightWidthTier(next);
    }

    function setDockHeightTier(tier) {
      if (tier !== 'collapsed' && tier !== 'sm' && tier !== 'md' && tier !== 'lg') return state.dockHeightTier;
      state.dockHeightTier = tier;
      state.showCharts = (tier !== 'collapsed');
      applyUiShellClasses();
      updateChartsDrawerButton();
      actions.renderActiveViewport();
      charts.render();
      savePrefs();
      return state.dockHeightTier;
    }

    function renderViewportScaleBar(info) {
      if (!els.viewportScaleCanvas || !els.viewportScaleLabel) return;
      var sc = info || (state.viewMode === '2d'
        ? (renderer2d && renderer2d.getViewportScaleInfo ? renderer2d.getViewportScaleInfo() : null)
        : (renderer3d && renderer3d.getViewportScaleInfo ? renderer3d.getViewportScaleInfo() : null));
      if (!sc) return;
      var canvas = els.viewportScaleCanvas;
      var rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
      var cssW = (rect && rect.width > 1) ? Math.round(rect.width) : 140;
      var cssH = (rect && rect.height > 1) ? Math.round(rect.height) : 14;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var targetW = Math.max(1, Math.round(cssW * dpr));
      var targetH = Math.max(1, Math.round(cssH * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      var ctx = canvas.getContext('2d');
      if (ctx) {
        if (typeof ctx.setTransform === 'function') ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cssW, cssH);
        var px = Math.max(20, Math.min(cssW - 8, sc.barCssPx || 80));
        var x0 = 2;
        var x1 = x0 + px;
        var yBase = cssH - 3;
        ctx.strokeStyle = 'rgba(230, 237, 243, 0.88)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x0, yBase - 5);
        ctx.lineTo(x0, yBase);
        ctx.lineTo(x1, yBase);
        ctx.lineTo(x1, yBase - 5);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
        ctx.beginPath();
        ctx.moveTo((x0 + x1) * 0.5, yBase - 3);
        ctx.lineTo((x0 + x1) * 0.5, yBase);
        ctx.stroke();
      }
      els.viewportScaleLabel.textContent = sc.label || '--';
    }

    function smartJumpChapterLapLife(dir) {
      var step = dir < 0 ? -1 : 1;
      if (!state.dataset || !Array.isArray(state.dataset.frames) || !state.dataset.frames.length) return null;
      var chapters = Array.isArray(state.dataset.puChapters) ? state.dataset.puChapters : [];
      if (chapters.length >= 2 && actions.selectPuChapter) {
        var curChIdx = 0;
        for (var ci = 0; ci < chapters.length; ci++) {
          if (state.currentIndex >= chapters[ci].startIndex && state.currentIndex <= chapters[ci].endIndex) {
            curChIdx = ci;
            break;
          }
        }
        var nextCh = Math.max(0, Math.min(chapters.length - 1, curChIdx + step));
        if (nextCh !== curChIdx || state.activeChapterIndex === null) {
          actions.pause();
          actions.seek(chapters[nextCh].startIndex);
          return { kind: 'chapter', index: nextCh };
        }
      }
      var rtObj = state.raceTelemetry;
      if (rtObj && rtObj.hasCircuitLaps && Array.isArray(rtObj.laps) && rtObj.laps.length >= 2) {
        var curLap = 0;
        for (var li = 0; li < rtObj.laps.length; li++) {
          if (state.currentIndex >= rtObj.laps[li].startIndex && state.currentIndex <= rtObj.laps[li].endIndex) {
            curLap = li;
            break;
          }
        }
        var nextLap = Math.max(0, Math.min(rtObj.laps.length - 1, curLap + step));
        actions.pause();
        actions.seek(rtObj.laps[nextLap].startIndex);
        return { kind: 'lap', index: nextLap };
      }
      var lives = Array.isArray(state.dataset.lives) ? state.dataset.lives : [];
      if (lives.length >= 2 && actions.selectLife) {
        var curLife = 0;
        for (var lf = 0; lf < lives.length; lf++) {
          if (state.currentIndex >= lives[lf].startIndex && state.currentIndex <= lives[lf].endIndex) {
            curLife = lf;
            break;
          }
        }
        var nextLife = Math.max(0, Math.min(lives.length - 1, curLife + step));
        actions.selectLife(nextLife);
        return { kind: 'life', index: nextLife };
      }
      if (actions.jumpHighlight) {
        actions.jumpHighlight(step);
        return { kind: 'highlight', index: state.currentIndex };
      }
      return null;
    }

    function updateChartsDrawerButton() {
      if (!els.btnToggleChartsDrawer) return;
      els.btnToggleChartsDrawer.textContent = state.showCharts ? i18n('charts_open') : i18n('charts_closed');
      els.btnToggleChartsDrawer.setAttribute('aria-expanded', state.showCharts ? 'true' : 'false');
      if (state.showCharts) els.btnToggleChartsDrawer.classList.add('active');
      else els.btnToggleChartsDrawer.classList.remove('active');
    }

    function updateDropOverlayLabels() {
      if (!els.dropOverlay) return;
      if (state.dataset) {
        els.dropOverlay.classList.remove('is-empty');
        if (els.dropTitleReplace) els.dropTitleReplace.textContent = i18n('drop_replace_title');
        if (els.dropSubReplace) els.dropSubReplace.textContent = i18n('drop_replace_sub');
        if (els.dropTitleAppend) els.dropTitleAppend.textContent = i18n('drop_append_title');
        if (els.dropSubAppend) els.dropSubAppend.textContent = i18n('drop_append_sub');
      } else {
        els.dropOverlay.classList.add('is-empty');
        if (els.dropTitleReplace) els.dropTitleReplace.textContent = i18n('drop_empty_title');
        if (els.dropSubReplace) {
          if (shipDb && shipDb.loaded && shipDb.indexMeta && shipDb.indexMeta.schema === 'apsil_unified_pack/1') {
            var smSumOv = (global.ScReplayShipModels && typeof global.ScReplayShipModels.getSummary === 'function')
              ? global.ScReplayShipModels.getSummary()
              : { archetypeCount: 0 };
            els.dropSubReplace.textContent = i18n('drop_pack_ready') + ' (' + shipDb.entries.length + ' ships · ' + smSumOv.archetypeCount + ' models) · Drop capture or click "Import"';
          } else {
            els.dropSubReplace.textContent = i18n('drop_empty_sub');
          }
        }
      }
    }

    function openHelpModal() {
      if (els.helpModal) els.helpModal.classList.remove('hidden');
    }

    function closeHelpModal() {
      if (els.helpModal) els.helpModal.classList.add('hidden');
    }

    function setViewMode(mode) {
      if (mode !== '3d' && mode !== '2d') return;
      state.viewMode = mode;
      if (mode === '3d') {
        els.btnView3d.classList.add('active');
        els.btnView2d.classList.remove('active');
        els.canvas3d.classList.remove('hidden');
        if (els.canvas3dLabels) els.canvas3dLabels.classList.remove('hidden');
        els.canvas2d.classList.add('hidden');
        els.planeWrap.classList.add('is-dimmed');
        if (renderer3d && renderer3d.markResizeDirty) renderer3d.markResizeDirty();
        renderer3d.currentIndex = state.currentIndex;
        renderer3d.render();
      } else {
        els.btnView2d.classList.add('active');
        els.btnView3d.classList.remove('active');
        els.canvas2d.classList.remove('hidden');
        els.canvas3d.classList.add('hidden');
        if (els.canvas3dLabels) els.canvas3dLabels.classList.add('hidden');
        if (renderer3d && renderer3d.labelCtx && renderer3d.labelCanvas) {
          renderer3d.labelCtx.clearRect(0, 0, renderer3d.labelCanvas.width, renderer3d.labelCanvas.height);
        }
        els.planeWrap.classList.remove('is-dimmed');
        if (renderer2d && renderer2d.markResizeDirty) renderer2d.markResizeDirty();
        renderer2d.currentIndex = state.currentIndex;
        renderer2d.fitCamera();
        renderer2d.render();
      }
      actions.updateStatusBadge();
      renderViewportScaleBar();
      if (actions.syncAnnotations2dToRenderer) actions.syncAnnotations2dToRenderer();
      if (actions.resizeTelestratorCanvas) actions.resizeTelestratorCanvas();
    }

    function setFilterMode(mode) {
      if (mode !== 'filtered' && mode !== 'raw') return;
      state.filterMode = mode;
      if (els.btnFilterFiltered && els.btnFilterRaw) {
        if (mode === 'filtered') {
          els.btnFilterFiltered.classList.add('active');
          els.btnFilterRaw.classList.remove('active');
        } else {
          els.btnFilterRaw.classList.add('active');
          els.btnFilterFiltered.classList.remove('active');
        }
      }
      if (state.frameSelectionMode === 'AUTO' && state.dataset) {
        state.frameName = actions.resolveAutoFrame(state.currentIndex);
      }
      actions.syncShipZControls();
      actions.updateAutoFramePill();
      actions.rebuildModel(true);
      actions.buildEventUI();
      actions.updateHud();
    }

    function markPresetCustomIfManual() {
      if (rt._applyingAutoLayout || state.activePreset === 'custom') return;
      state.activePreset = 'custom';
      if (els.presetSelect) els.presetSelect.value = 'custom';
    }

    function setPlane2D(plane) {
      if (plane !== 'xy' && plane !== 'xz' && plane !== 'yz') return;
      state.plane2d = plane;
      if (els.planeSelect) els.planeSelect.value = plane;
      if (els.planePillBar) {
        var pBtns = els.planePillBar.querySelectorAll('[data-plane]');
        for (var pi = 0; pi < pBtns.length; pi++) {
          var isPAct = pBtns[pi].getAttribute('data-plane') === plane;
          pBtns[pi].classList.toggle('active', isPAct);
          pBtns[pi].setAttribute('aria-pressed', isPAct ? 'true' : 'false');
        }
      }
      renderer2d.setPlane(plane);
      if (actions.syncAnnotations2dToRenderer) actions.syncAnnotations2dToRenderer();
    }

    function setFrame(frameName) {
      if (frameName === 'AUTO') {
        state.frameSelectionMode = 'AUTO';
        els.frameSelect.value = 'AUTO';
        if (state.dataset) {
          state.frameName = actions.resolveAutoFrame(state.currentIndex);
        }
        if (state.frameName === 'SHIP_LOCAL') {
          els.zFilterGroup.classList.remove('hidden');
          if (els.zFilterGroup.parentElement) els.zFilterGroup.parentElement.classList.add('has-z-filter');
        } else {
          els.zFilterGroup.classList.add('hidden');
          if (els.zFilterGroup.parentElement) els.zFilterGroup.parentElement.classList.remove('has-z-filter');
        }
        actions.updateAutoFramePill();
        actions.rebuildModel(true);
        actions.buildEventUI();
        actions.updateHud();
        if (actions.syncActiveLens) actions.syncActiveLens(true);
        if (actions.updateBreadcrumbUI) actions.updateBreadcrumbUI();
        if (actions.syncDeckSlicerUI) actions.syncDeckSlicerUI();
        return;
      }
      if (frameName !== 'PLANET_FIXED' && frameName !== 'SOLAR_SYSTEM' && frameName !== 'SHIP_LOCAL') return;
      state.frameSelectionMode = frameName;
      state.frameName = frameName;
      els.frameSelect.value = frameName;
      if (frameName === 'SHIP_LOCAL') {
        els.zFilterGroup.classList.remove('hidden');
        if (els.zFilterGroup.parentElement) els.zFilterGroup.parentElement.classList.add('has-z-filter');
      } else {
        els.zFilterGroup.classList.add('hidden');
        if (els.zFilterGroup.parentElement) els.zFilterGroup.parentElement.classList.remove('has-z-filter');
      }
      actions.updateAutoFramePill();
      actions.rebuildModel(true);
      actions.buildEventUI();
      actions.updateHud();
      if (actions.syncActiveLens) actions.syncActiveLens(true);
      if (actions.updateBreadcrumbUI) actions.updateBreadcrumbUI();
      if (actions.syncDeckSlicerUI) actions.syncDeckSlicerUI();
    }

    function setShipZFilter(minVal, maxVal) {
      var lo = (minVal === null || minVal === undefined || (typeof minVal === 'string' && minVal.trim() === '')) ? NaN : Number(minVal);
      var hi = (maxVal === null || maxVal === undefined || (typeof maxVal === 'string' && maxVal.trim() === '')) ? NaN : Number(maxVal);
      if (!isFinite(lo)) lo = state.zMin;
      if (!isFinite(hi)) hi = state.zMax;
      if (lo > hi) {
        var tmp = lo; lo = hi; hi = tmp;
      }
      state.zMin = lo;
      state.zMax = hi;
      els.zMinRange.value = String(lo);
      els.zMaxRange.value = String(hi);
      els.zMinInput.value = lo.toFixed(2);
      els.zMaxInput.value = hi.toFixed(2);
      if (renderer3d && typeof renderer3d.setShipZFilter === 'function') {
        renderer3d.setShipZFilter({ zMin: lo, zMax: hi });
      }
      actions.rebuildModel(false);
      if (actions.syncDeckSlicerUI) actions.syncDeckSlicerUI();
    }

    function resetShipZFilter() {
      if (!state.dataset) return;
      var zb = actions.getActiveShipZBounds();
      setShipZFilter(zb.min, zb.max);
    }

    function setColorMode(mode, isAuto) {
      if (mode !== 'speed' && mode !== 'master_mode' && mode !== 'team' && mode !== 'delta' && mode !== 'sector' && mode !== 'accel' && mode !== 'gload') return;
      if (!isAuto) {
        state.userTouchedColorMode = true;
        markPresetCustomIfManual();
      }
      state.colorMode = mode;
      els.colorModeSelect.value = mode;
      actions.rebuildModel(false);
    }

    function setCamConvention(conv) {
      if (conv !== 'ang3' && conv !== 'ypr' && conv !== 'raw') return;
      state.camConvention = conv;
      els.camConvSelect.value = conv;
      renderer3d.setCamConvention(conv);
      renderer2d.setCamConvention(conv);
      if (state.activeShipMetrics) {
        actions.propagateShipMetrics();
      }
      actions.updateHud();
    }

    function setShowVelocityVector(show) {
      state.showVelocityVector = Boolean(show);
      if (els.chkVelVector) els.chkVelVector.checked = state.showVelocityVector;
      renderer3d.setShowVelocityVector(state.showVelocityVector);
    }

    function setShowCombatFx(show) {
      state.showCombatFx = Boolean(show);
      if (els.chkCombatFx) els.chkCombatFx.checked = state.showCombatFx;
      renderer3d.setShowCombatFx(state.showCombatFx);
      renderer2d.setShowCombatFx(state.showCombatFx);
    }

    function setShowWeaponArcs(show) {
      state.showWeaponArcs = Boolean(show);
      if (els.chkWeaponArcs) els.chkWeaponArcs.checked = state.showWeaponArcs;
      renderer3d.setShowWeaponArcs(state.showWeaponArcs);
      renderer2d.setShowWeaponArcs(state.showWeaponArcs);
      savePrefs();
    }

    function setShowFovCone(show) {
      state.showFovCone = Boolean(show);
      if (!state.showFovCone && state.fovScope !== 'off') {
        state.fovScope = 'off';
      } else if (state.showFovCone && state.fovScope === 'off') {
        state.fovScope = 'all';
      }
      if (els.chkFovCone) els.chkFovCone.checked = state.showFovCone;
      if (els.fovScopeSelect) els.fovScopeSelect.value = state.fovScope;
      renderer3d.setShowFovCone(state.showFovCone);
      if (renderer3d.setFovScope) renderer3d.setFovScope(state.fovScope);
      if (renderer2d.setFovScope) renderer2d.setFovScope(state.fovScope);
      else renderer2d.setShowFovCone(state.showFovCone);
      savePrefs();
    }

    function setFovScope(scope, isAuto) {
      if (scope !== 'all' && scope !== 'pov_target' && scope !== 'pov' && scope !== 'off') return;
      if (!isAuto) {
        state.userTouchedFovScope = true;
        markPresetCustomIfManual();
      }
      state.fovScope = scope;
      state.showFovCone = (scope !== 'off');
      if (els.fovScopeSelect) els.fovScopeSelect.value = scope;
      if (els.chkFovCone) els.chkFovCone.checked = state.showFovCone;
      if (renderer3d.setFovScope) renderer3d.setFovScope(scope);
      else renderer3d.setShowFovCone(state.showFovCone);
      if (renderer2d.setFovScope) renderer2d.setFovScope(scope);
      else renderer2d.setShowFovCone(state.showFovCone);
      if (!isAuto) savePrefs();
    }

    function setTrailScope(scope) {
      if (scope !== 'all' && scope !== 'pov_target') return;
      state.trailScope = scope;
      if (els.trailScopeSelect) els.trailScopeSelect.value = scope;
      if (renderer3d.setTrailScope) renderer3d.setTrailScope(scope);
      savePrefs();
    }

    function setGhostIntervalSec(sec) {
      var v = Number(sec);
      if (v !== 0 && v !== 2 && v !== 5 && v !== 10) {
        v = (isFinite(v) && v > 0) ? Math.round(v) : 0;
      }
      state.ghostIntervalSec = v;
      if (els.ghostIntervalSelect) els.ghostIntervalSelect.value = String(v);
      if (renderer3d.setGhostIntervalSec) renderer3d.setGhostIntervalSec(v);
      savePrefs();
    }

    function setRosterCompact(compact) {
      state.rosterCompact = Boolean(compact);
      actions.buildPlayerRosterUI();
      savePrefs();
    }

    function cycleTargetPlayer() {
      if (state.players.length < 2) return null;
      var cands = [];
      for (var i = 0; i < state.players.length; i++) {
        var tr = state.players[i];
        if (tr.id !== state.activePlayerId && tr.visible !== false) cands.push(tr);
      }
      if (!cands.length) return null;
      var idx = -1;
      for (var j = 0; j < cands.length; j++) {
        if (cands[j].id === state.targetPlayerId) { idx = j; break; }
      }
      var next = cands[(idx + 1) % cands.length];
      actions.setTargetPlayer(next.id);
      return next.id;
    }

    function setShowGVision(show) {
      state.showGVision = Boolean(show);
      if (els.chkGVision) els.chkGVision.checked = state.showGVision;
      renderer3d.setShowGVision(state.showGVision);
      renderer2d.setShowGVision(state.showGVision);
      actions.updateHud();
      savePrefs();
    }

    function setShowLabels3d(show) {
      state.showLabels3d = Boolean(show);
      if (els.chkLabels3d) els.chkLabels3d.checked = state.showLabels3d;
      if (els.chkEnvironmentFx) els.chkEnvironmentFx.checked = state.showEnvironmentFx;
      if (els.chkShipInteriorShell) els.chkShipInteriorShell.checked = state.showShipInteriorShell;
      if (els.chkBestLapGhost) els.chkBestLapGhost.checked = state.showBestLapGhost;
      if (els.shipModelsModeSelect) els.shipModelsModeSelect.value = state.showShipModels ? 'on' : 'off';
      renderer3d.setShowLabels3d(state.showLabels3d);
    if (renderer3d.setShowShipModels) renderer3d.setShowShipModels(state.showShipModels);
      savePrefs();
    }

    function setShowEventLabels(show) {
      state.showEventLabels = Boolean(show);
      if (els.chkEventLabels) els.chkEventLabels.checked = state.showEventLabels;
      if (renderer3d && typeof renderer3d.setShowEventLabels === 'function') {
        renderer3d.setShowEventLabels(state.showEventLabels);
      }
      savePrefs();
    }

    function setShowEnvironmentFx(show) {
      state.showEnvironmentFx = Boolean(show);
      if (els.chkEnvironmentFx) els.chkEnvironmentFx.checked = state.showEnvironmentFx;
      if (renderer3d && typeof renderer3d.setShowEnvironmentFx === 'function') {
        renderer3d.setShowEnvironmentFx(state.showEnvironmentFx);
      }
      savePrefs();
    }

    function setTrailStyle(style, isAuto) {
      if (style !== 'ribbon' && style !== 'line' && style !== 'curtain') return;
      if (!isAuto) {
        state.userTouchedTrailStyle = true;
        markPresetCustomIfManual();
      }
      state.trailStyle = style;
      if (els.trailStyleSelect) els.trailStyleSelect.value = style;
      if (renderer3d && typeof renderer3d.setTrailStyle === 'function') {
        renderer3d.setTrailStyle(style);
      }
      if (!isAuto) savePrefs();
    }

    function setFovStyle(style) {
      if (style !== 'auto' && style !== 'carpet' && style !== 'cone') return;
      state.fovStyle = style;
      if (renderer3d && typeof renderer3d.setFovStyle === 'function') {
        renderer3d.setFovStyle(style);
      }
      savePrefs();
    }

    function setShipShellMode(mode) {
      if (mode !== 'cutaway' && mode !== 'cage' && mode !== 'grid') return;
      state.shipShellMode = mode;
      state.showShipInteriorShell = (mode !== 'grid');
      if (els.chkShipInteriorShell) els.chkShipInteriorShell.checked = state.showShipInteriorShell;
      if (renderer3d && typeof renderer3d.setShipShellMode === 'function') {
        renderer3d.setShipShellMode(mode);
      }
      if (renderer2d && typeof renderer2d.setShowShipInteriorShell === 'function') {
        renderer2d.setShowShipInteriorShell(state.showShipInteriorShell);
      }
      if (actions.syncDeckSlicerUI) actions.syncDeckSlicerUI();
      actions.updateShipModelsBadge();
      savePrefs();
    }

    function setShowShipInteriorShell(show) {
      var mode = show ? (state.shipShellMode === 'cage' ? 'cage' : 'cutaway') : 'grid';
      setShipShellMode(mode);
    }

    function setShowBestLapGhost(show) {
      state.showBestLapGhost = Boolean(show);
      if (els.chkBestLapGhost) els.chkBestLapGhost.checked = state.showBestLapGhost;
      if (renderer3d && typeof renderer3d.setShowBestLapGhost === 'function') {
        renderer3d.setShowBestLapGhost(state.showBestLapGhost);
      }
      savePrefs();
    }

    function setShowFpsHeatmap(show) {
      state.showFpsHeatmap = Boolean(show);
      if (renderer3d && typeof renderer3d.setFpsHeatmap === 'function') {
        renderer3d.setFpsHeatmap(state.fpsHeatmap, state.showFpsHeatmap);
      }
      if (renderer2d && typeof renderer2d.setFpsHeatmap === 'function') {
        renderer2d.setFpsHeatmap(state.fpsHeatmap, state.showFpsHeatmap);
      }
      actions.renderDebriefPanel();
      actions.renderActiveViewport();
      return state.showFpsHeatmap;
    }

    var PREFS_KEY = 'apsil_viewer_prefs_v1';

    function setTheme(themeName) {
      var next = themeName === 'colorblind' ? 'colorblind' : 'default';
      state.theme = next;
      if (next === 'colorblind') {
        document.documentElement.setAttribute('data-theme', 'colorblind');
      } else {
        document.documentElement.removeAttribute('data-theme');
      }
      if (els.btnToggleTheme) {
        if (next === 'colorblind') els.btnToggleTheme.classList.add('is-active');
        else els.btnToggleTheme.classList.remove('is-active');
        els.btnToggleTheme.setAttribute('aria-pressed', next === 'colorblind' ? 'true' : 'false');
      }
      if (charts && typeof charts.refreshTheme === 'function') charts.refreshTheme();
      if (actions.renderPhaseRibbon) actions.renderPhaseRibbon();
      actions.renderActiveViewport();
      savePrefs();
    }

    function savePrefs() {
      try {
        var payload = {
          showFovCone: state.showFovCone,
          fovScope: state.fovScope,
          fovStyle: state.fovStyle || 'auto',
          trailScope: state.trailScope,
          ghostIntervalSec: state.ghostIntervalSec,
          showGVision: state.showGVision,
          showLabels3d: state.showLabels3d,
          showEventLabels: state.showEventLabels,
          showEnvironmentFx: state.showEnvironmentFx,
          trailStyle: state.trailStyle,
          showShipModels: state.showShipModels,
          showShipInteriorShell: state.showShipInteriorShell,
          shipShellMode: state.shipShellMode || 'cutaway',
          showBestLapGhost: state.showBestLapGhost,
          rosterCompact: state.rosterCompact,
          showVelocityVector: state.showVelocityVector,
          showCombatFx: state.showCombatFx,
          showWeaponArcs: state.showWeaponArcs,
          hudVisible: state.hudVisible,
          theme: state.theme || 'default',
          hudFields: state.hudFields,
          showSidebar: state.showSidebar,
          showCharts: state.showCharts,
          leftInspectorCollapsed: Boolean(state.leftInspectorCollapsed),
          leftWidthTier: state.leftWidthTier || 'default',
          rightWidthTier: state.rightWidthTier || 'default',
          dockHeightTier: state.dockHeightTier || (state.showCharts ? 'md' : 'collapsed'),
          language: state.language,
          expertMode: state.expertMode,
          experienceMode: state.experienceMode || 'watch',
          masterTimeMs: state.masterTimeMs,
          povInTimeRange: state.lastPovInTimeRange
        };
        window.localStorage.setItem(PREFS_KEY, JSON.stringify(payload));
      } catch (e) {}
    }

    function loadPrefs() {
      try {
        var raw = window.localStorage.getItem(PREFS_KEY);
        if (!raw) return;
        var p = JSON.parse(raw);
        if (!p || typeof p !== 'object') return;
        if (p.theme === 'colorblind' || p.theme === 'default') state.theme = p.theme;
        if (typeof p.showFovCone === 'boolean') state.showFovCone = p.showFovCone;
        if (p.fovScope === 'all' || p.fovScope === 'pov_target' || p.fovScope === 'pov' || p.fovScope === 'off') state.fovScope = p.fovScope;
        if (p.fovStyle === 'auto' || p.fovStyle === 'carpet' || p.fovStyle === 'cone') state.fovStyle = p.fovStyle;
        if (p.trailScope === 'all' || p.trailScope === 'pov_target') state.trailScope = p.trailScope;
        if (typeof p.ghostIntervalSec === 'number' && isFinite(p.ghostIntervalSec)) state.ghostIntervalSec = p.ghostIntervalSec;
        if (typeof p.showGVision === 'boolean') state.showGVision = p.showGVision;
        if (typeof p.showLabels3d === 'boolean') state.showLabels3d = p.showLabels3d;
        if (typeof p.showEventLabels === 'boolean') state.showEventLabels = p.showEventLabels;
        if (typeof p.showEnvironmentFx === 'boolean') state.showEnvironmentFx = p.showEnvironmentFx;
        if (p.trailStyle === 'ribbon' || p.trailStyle === 'line' || p.trailStyle === 'curtain') state.trailStyle = p.trailStyle;
        if (typeof p.showShipModels === 'boolean') state.showShipModels = p.showShipModels;
        if (typeof p.showShipInteriorShell === 'boolean') state.showShipInteriorShell = p.showShipInteriorShell;
        if (p.shipShellMode === 'cutaway' || p.shipShellMode === 'cage' || p.shipShellMode === 'grid') {
          state.shipShellMode = p.shipShellMode;
          state.showShipInteriorShell = (p.shipShellMode !== 'grid');
        }
        if (typeof p.showBestLapGhost === 'boolean') state.showBestLapGhost = p.showBestLapGhost;
        if (typeof p.rosterCompact === 'boolean') state.rosterCompact = p.rosterCompact;
        if (typeof p.showVelocityVector === 'boolean') state.showVelocityVector = p.showVelocityVector;
        if (typeof p.showCombatFx === 'boolean') state.showCombatFx = p.showCombatFx;
        if (typeof p.showWeaponArcs === 'boolean') state.showWeaponArcs = p.showWeaponArcs;
        if (typeof p.hudVisible === 'boolean') state.hudVisible = p.hudVisible;
        if (p.hudFields && typeof p.hudFields === 'object') {
          var fk = ['flight', 'analytics', 'vehicle', 'combat', 'engagement', 'env', 'position'];
          for (var i = 0; i < fk.length; i++) {
            if (typeof p.hudFields[fk[i]] === 'boolean') state.hudFields[fk[i]] = p.hudFields[fk[i]];
          }
        }
        if (p.experienceMode === 'watch' || p.experienceMode === 'debrief' || p.experienceMode === 'lab') {
          state.experienceMode = p.experienceMode;
        } else {
          state.experienceMode = 'watch';
        }
        if (typeof p.showSidebar === 'boolean') state.showSidebar = p.showSidebar;
        if (typeof p.showCharts === 'boolean') state.showCharts = p.showCharts;
        if (typeof p.leftInspectorCollapsed === 'boolean') state.leftInspectorCollapsed = p.leftInspectorCollapsed;
        if (p.leftWidthTier === 'collapsed' || p.leftWidthTier === 'compact' || p.leftWidthTier === 'default') {
          state.leftWidthTier = p.leftWidthTier;
          state.leftInspectorCollapsed = (p.leftWidthTier === 'collapsed');
        } else {
          state.leftWidthTier = state.leftInspectorCollapsed ? 'collapsed' : 'default';
        }
        if (p.rightWidthTier === 'collapsed' || p.rightWidthTier === 'default' || p.rightWidthTier === 'wide') {
          state.rightWidthTier = p.rightWidthTier;
          state.showSidebar = (p.rightWidthTier !== 'collapsed');
        } else {
          state.rightWidthTier = state.showSidebar ? 'default' : 'collapsed';
        }
        if (p.dockHeightTier === 'collapsed' || p.dockHeightTier === 'sm' || p.dockHeightTier === 'md' || p.dockHeightTier === 'lg') {
          state.dockHeightTier = p.dockHeightTier;
          state.showCharts = (p.dockHeightTier !== 'collapsed');
        } else {
          state.dockHeightTier = state.showCharts ? 'md' : 'collapsed';
        }
      } catch (e) {}
    }

    function resetUiPrefs(opts) {
      try { window.localStorage.removeItem(PREFS_KEY); } catch (e) {}
      var preserveMode = Boolean(opts && opts.preserveMode);
      // When triggered by user Reset button, preserve active workspace mode (Watch / Debrief / Lab) and Cinema mode
      var preservedExp = preserveMode ? (state.experienceMode || 'watch') : 'watch';
      var preservedCinema = preserveMode ? Boolean(state.cinemaMode) : false;
      var preservedCinemaSnap = preserveMode ? state.preCinemaSnapshot : null;

      state.activePreset = 'auto';
      if (els.presetSelect) els.presetSelect.value = 'auto';
      state.lensMode = 'auto';
      state.manualSidebarTab = false;
      state.multiModeOverride = null;
      state.manualMap25dKey = 'auto';
      state.manualTrack3dKey = 'auto';
      state.showFovCone = true;
      state.fovScope = 'all';
      state.fovStyle = 'auto';
      state.trailScope = 'all';
      state.trailWindowSec = 0;
      state.userTouchedTrailWindow = false;
      state.userTouchedTrailStyle = false;
      state.userTouchedFovScope = false;
      state.userTouchedCameraMode = false;
      state.userTouchedColorMode = false;
      state.userTouchedShipScale = false;
      var hasExtPack = Boolean((shipDb && shipDb.loaded) || (global.ScReplayShipModels && global.ScReplayShipModels.getSummary && global.ScReplayShipModels.getSummary().loaded));
      setShipScaleMode(hasExtPack ? 'true' : 'auto', true);
      if (els.fovScopeSelect) els.fovScopeSelect.value = 'all';
      if (els.trailWindowSelect) els.trailWindowSelect.value = '0';
      if (renderer3d.setTrailWindowSec) renderer3d.setTrailWindowSec(0);
      if (renderer2d.setTrailWindowSec) renderer2d.setTrailWindowSec(0);
      state.ghostIntervalSec = 0;
      state.showGVision = true;
      state.showLabels3d = true;
      state.showShipModels = true;
      state.showShipInteriorShell = true;
      state.shipShellMode = 'cutaway';
      state.showBestLapGhost = true;
      state.showFpsHeatmap = false;
      if (renderer3d && typeof renderer3d.setFpsHeatmap === 'function') renderer3d.setFpsHeatmap(state.fpsHeatmap, false);
      if (renderer2d && typeof renderer2d.setFpsHeatmap === 'function') renderer2d.setFpsHeatmap(state.fpsHeatmap, false);
      state.rosterCompact = state.players.length >= 3;
      state.showVelocityVector = true;
      state.showCombatFx = true;
      state.showWeaponArcs = false;
      state.hudVisible = true;
      state.hudFields.flight = true;
      state.hudFields.analytics = true;
      state.hudFields.vehicle = true;
      state.hudFields.combat = true;
      state.hudFields.engagement = true;
      state.hudFields.env = true;
      state.hudFields.position = false;
      state.activePhaseScope = null;
      state.manualChartTracks = false;
      state.chartZoomEnabled = false;
      if (charts && typeof charts.toggleChartLoopZoom === 'function') charts.toggleChartLoopZoom(false);
      renderer3d.setShowFovCone(true);
      if (renderer3d.setFovScope) renderer3d.setFovScope('all');
      if (renderer3d.setFovStyle) renderer3d.setFovStyle('auto');
      if (renderer3d.setTrailScope) renderer3d.setTrailScope('all');
      if (renderer3d.setGhostIntervalSec) renderer3d.setGhostIntervalSec(0);
      renderer3d.setShowGVision(true);
      renderer3d.setShowLabels3d(true);
      state.showEventLabels = true;
      state.showEnvironmentFx = true;
      state.trailStyle = 'ribbon';
      if (els.chkEventLabels) els.chkEventLabels.checked = true;
      if (els.chkEnvironmentFx) els.chkEnvironmentFx.checked = true;
      if (els.trailStyleSelect) els.trailStyleSelect.value = 'ribbon';
      if (renderer3d.setShowEventLabels) renderer3d.setShowEventLabels(true);
      if (renderer3d.setShowEnvironmentFx) renderer3d.setShowEnvironmentFx(true);
      if (renderer3d.setTrailStyle) renderer3d.setTrailStyle('ribbon');
      if (renderer3d.setShowShipModels) renderer3d.setShowShipModels(true);
      if (renderer3d.setShowShipInteriorShell) renderer3d.setShowShipInteriorShell(true);
      if (renderer3d.setShipShellMode) renderer3d.setShipShellMode('cutaway');
      if (renderer3d.setShipZFilter) renderer3d.setShipZFilter(null);
      if (renderer2d.setShowShipInteriorShell) renderer2d.setShowShipInteriorShell(true);
      if (renderer3d.setShowBestLapGhost) renderer3d.setShowBestLapGhost(true);
      actions.updateShipModelsBadge();
      renderer3d.setShowVelocityVector(true);
      renderer3d.setShowCombatFx(true);
      renderer3d.setShowWeaponArcs(false);
      if (renderer2d.setFovScope) renderer2d.setFovScope('all');
      else renderer2d.setShowFovCone(true);
      renderer2d.setShowGVision(true);
      renderer2d.setShowCombatFx(true);
      renderer2d.setShowWeaponArcs(false);

      // Re-apply AUTO frame, AUTO map/track, AUTO multi-mode, and AUTO lens
      if (state.frameSelectionMode !== 'AUTO' && typeof setFrame === 'function') {
        setFrame('AUTO');
      } else {
        state.frameSelectionMode = 'AUTO';
        if (els.frameSelect) els.frameSelect.value = 'AUTO';
      }
      if (actions.selectMap25d && state.manualMap25dKey !== 'auto') actions.selectMap25d('auto');
      if (actions.selectTrack3d && state.manualTrack3dKey !== 'auto') actions.selectTrack3d('auto');
      if (actions.setMultiMode && state.multiModeOverride !== null) actions.setMultiMode('auto');
      if (typeof setLensMode === 'function') {
        setLensMode('auto');
      } else if (typeof applyAutoLayoutForContext === 'function') {
        applyAutoLayoutForContext(state.activeLens || 'dogfight');
      }

      // Restore the active workspace mode (Watch / Debrief / Lab) and Cinema mode cleanly
      if (preservedCinema) {
        state.experienceMode = preservedExp;
        state.cinemaMode = true;
        state.preCinemaSnapshot = preservedCinemaSnap;
        applyUiShellClasses();
      } else {
        state.cinemaMode = false;
        state.preCinemaSnapshot = null;
        if (typeof setExperienceMode === 'function') {
          setExperienceMode(preservedExp, { silent: true, force: true });
        } else {
          state.experienceMode = preservedExp;
          applyUiShellClasses();
        }
      }

      if (preserveMode && actions.resetCamera) actions.resetCamera();
      actions.buildPlayerRosterUI();
      actions.updateHud();
      actions.renderActiveViewport();
      charts.render();
    }

    function applyUiShellClasses() {
      if (renderer3d && renderer3d.markResizeDirty) renderer3d.markResizeDirty();
      if (renderer2d && renderer2d.markResizeDirty) renderer2d.markResizeDirty();
      if (els.appShell) {
        if (state.uiMode === 'debug') {
          els.appShell.classList.remove('mode-user');
          els.appShell.classList.add('mode-debug');
        } else {
          els.appShell.classList.remove('mode-debug');
          els.appShell.classList.add('mode-user');
        }
        if (state.expertMode) {
          els.appShell.classList.remove('mode-standard');
          els.appShell.classList.add('mode-expert');
        } else {
          els.appShell.classList.remove('mode-expert');
          els.appShell.classList.add('mode-standard');
        }
        if (state.cinemaMode) els.appShell.classList.add('cinema-mode');
        else els.appShell.classList.remove('cinema-mode');
      }
      if (els.btnExpertMode) {
        els.btnExpertMode.textContent = state.expertMode ? i18n('mode_expert') : i18n('mode_standard');
        els.btnExpertMode.setAttribute('aria-pressed', state.expertMode ? 'true' : 'false');
        if (state.expertMode) els.btnExpertMode.classList.add('active');
        else els.btnExpertMode.classList.remove('active');
      }
      updateChartsDrawerButton();
      if (els.btnToggleDebugMode) {
        if (state.uiMode === 'debug') {
          els.btnToggleDebugMode.classList.add('active');
          els.btnToggleDebugMode.textContent = 'DEBUG';
        } else {
          els.btnToggleDebugMode.classList.remove('active');
          els.btnToggleDebugMode.textContent = 'Debug';
        }
      }
      if (els.hudInspector) {
        if (!state.hudVisible) els.hudInspector.classList.add('panel-hidden');
        else els.hudInspector.classList.remove('panel-hidden');
        if (state.leftInspectorCollapsed) els.hudInspector.classList.add('is-collapsed');
        else els.hudInspector.classList.remove('is-collapsed');
      }
      var showLeftExpand = (state.leftInspectorCollapsed || state.leftWidthTier === 'collapsed') && state.hudVisible && !state.cinemaMode;
      if (els.btnExpandLeftInspector) {
        els.btnExpandLeftInspector.classList.toggle('hidden', !showLeftExpand);
      }
      if (els.leftExpandRail) {
        els.leftExpandRail.classList.toggle('hidden', !showLeftExpand);
      }
      var showRightExpand = (!state.showSidebar || state.rightWidthTier === 'collapsed') && !state.cinemaMode;
      if (els.btnExpandRightSidebar) {
        els.btnExpandRightSidebar.classList.toggle('hidden', !showRightExpand);
      }
      if (els.rightExpandRail) {
        els.rightExpandRail.classList.toggle('hidden', !showRightExpand);
      }
      if (els.appShell) {
        var expMode = state.experienceMode || 'watch';
        els.appShell.setAttribute('data-experience', expMode);
        els.appShell.setAttribute('data-lens', state.activeLens || 'dogfight');
        els.appShell.setAttribute('data-view', state.viewMode || '3d');
        els.appShell.setAttribute('data-multi', (state.players && state.players.length >= 2) ? '1' : '0');
        els.appShell.setAttribute('data-ship-local', state.frameName === 'SHIP_LOCAL' ? '1' : '0');
        els.appShell.setAttribute('data-tele-active', (state.telestratorActive || state.telestratorMode === 'v2') ? '1' : '0');
        els.appShell.setAttribute('data-frame-auto', state.frameSelectionMode === 'AUTO' ? '1' : '0');
        els.appShell.setAttribute('data-left-w', state.leftInspectorCollapsed ? 'collapsed' : (state.leftWidthTier || 'default'));
        els.appShell.setAttribute('data-right-w', !state.showSidebar ? 'collapsed' : (state.rightWidthTier || 'default'));
        els.appShell.setAttribute('data-dock-h', !state.showCharts ? 'collapsed' : (state.dockHeightTier === 'collapsed' ? 'md' : (state.dockHeightTier || 'md')));
      }
      if (els.experienceBar) {
        var curExp = state.experienceMode || 'watch';
        var expBtns = els.experienceBar.querySelectorAll('.exp-btn');
        for (var exi = 0; exi < expBtns.length; exi++) {
          var isExpAct = expBtns[exi].getAttribute('data-exp') === curExp;
          if (isExpAct) expBtns[exi].classList.add('active');
          else expBtns[exi].classList.remove('active');
          expBtns[exi].setAttribute('aria-pressed', isExpAct ? 'true' : 'false');
        }
      }
      if (els.watchStoryboardBar) {
        var hasDataSb = Boolean(state.dataset && state.dataset.frames && state.dataset.frames.length > 0);
        if ((state.experienceMode || 'watch') === 'watch' && !state.cinemaMode && hasDataSb) {
          els.watchStoryboardBar.classList.remove('hidden');
        } else {
          els.watchStoryboardBar.classList.add('hidden');
        }
      }
      if (els.watchMiniHud) {
        var hasDataHud = Boolean(state.dataset && state.dataset.frames && state.dataset.frames.length > 0);
        if ((state.experienceMode || 'watch') === 'watch' && !state.cinemaMode && hasDataHud) {
          els.watchMiniHud.classList.remove('hidden');
        } else {
          els.watchMiniHud.classList.add('hidden');
        }
      }
      if (els.dockTierGroup) {
        var curDock = !state.showCharts ? 'collapsed' : (state.dockHeightTier === 'collapsed' ? 'md' : (state.dockHeightTier || 'md'));
        var dBtns = els.dockTierGroup.querySelectorAll('.dock-tier-btn');
        for (var dtIdx = 0; dtIdx < dBtns.length; dtIdx++) {
          var isDtAct = dBtns[dtIdx].getAttribute('data-dock-tier') === curDock;
          if (isDtAct) dBtns[dtIdx].classList.add('active');
          else dBtns[dtIdx].classList.remove('active');
          dBtns[dtIdx].setAttribute('aria-pressed', isDtAct ? 'true' : 'false');
        }
      }
      if (els.eventSidebar) {
        if (!state.showSidebar) els.eventSidebar.classList.add('panel-hidden');
        else els.eventSidebar.classList.remove('panel-hidden');
      }
      if (els.chartsContainer) {
        if (!state.showCharts) els.chartsContainer.classList.add('panel-hidden');
        else els.chartsContainer.classList.remove('panel-hidden');
      }
      if (els.chkHudVisible) els.chkHudVisible.checked = state.hudVisible;
      if (els.chkHudFlight) els.chkHudFlight.checked = state.hudFields.flight;
      if (els.chkHudAnalytics) els.chkHudAnalytics.checked = state.hudFields.analytics;
      if (els.chkHudVehicle) els.chkHudVehicle.checked = state.hudFields.vehicle;
      if (els.chkHudCombat) els.chkHudCombat.checked = state.hudFields.combat;
      if (els.chkHudEngagement) els.chkHudEngagement.checked = state.hudFields.engagement;
      if (els.chkHudEnv) els.chkHudEnv.checked = state.hudFields.env;
      if (els.chkHudPosition) els.chkHudPosition.checked = state.hudFields.position;
      if (els.chkPanelSidebar) els.chkPanelSidebar.checked = state.showSidebar;
      if (els.chkPanelCharts) els.chkPanelCharts.checked = state.showCharts;
      if (els.chkFovCone) els.chkFovCone.checked = state.showFovCone;
      if (els.fovScopeSelect) els.fovScopeSelect.value = state.fovScope;
      if (els.trailScopeSelect) els.trailScopeSelect.value = state.trailScope;
      if (els.ghostIntervalSelect) els.ghostIntervalSelect.value = String(state.ghostIntervalSec);
      if (els.chkGVision) els.chkGVision.checked = state.showGVision;
      if (els.chkLabels3d) els.chkLabels3d.checked = state.showLabels3d;
      if (els.chkEnvironmentFx) els.chkEnvironmentFx.checked = state.showEnvironmentFx;
      if (els.chkShipInteriorShell) els.chkShipInteriorShell.checked = state.showShipInteriorShell;
      if (els.chkBestLapGhost) els.chkBestLapGhost.checked = state.showBestLapGhost;
      if (els.shipModelsModeSelect) els.shipModelsModeSelect.value = state.showShipModels ? 'on' : 'off';
      if (els.chkVelVector) els.chkVelVector.checked = state.showVelocityVector;
      if (els.chkCombatFx) els.chkCombatFx.checked = state.showCombatFx;
      if (els.chkWeaponArcs) els.chkWeaponArcs.checked = state.showWeaponArcs;
      actions.syncFollowButtonsUI();
      if (actions.syncTelestratorUI) actions.syncTelestratorUI();
      if (actions.applyVideoShellAttributes) actions.applyVideoShellAttributes();
    }

    function setUiMode(mode) {
      if (mode !== 'user' && mode !== 'debug') return;
      state.uiMode = mode;
      if (mode === 'debug' && state.experienceMode === 'watch') {
        state.experienceMode = 'lab';
      }
      applyUiShellClasses();
      if (charts && typeof charts.setDebugMode === 'function') {
        charts.setDebugMode(mode === 'debug');
      }
      actions.renderDebriefPanel();
      actions.updateHud();
      actions.renderActiveViewport();
      charts.render();
    }

    function captureCinemaSnapshot() {
      return {
        showFovCone: state.showFovCone,
        fovScope: state.fovScope,
        showLabels3d: state.showLabels3d,
        trailWindowSec: state.trailWindowSec,
        ghostIntervalSec: state.ghostIntervalSec,
        hudVisible: state.hudVisible,
        showSidebar: state.showSidebar,
        showCharts: state.showCharts
      };
    }

    function restoreCinemaSnapshot() {
      var snap = state.preCinemaSnapshot;
      state.preCinemaSnapshot = null;
      if (!snap) return;
      setFovScope(snap.fovScope || (snap.showFovCone ? 'all' : 'off'));
      setShowLabels3d(snap.showLabels3d);
      setTrailWindowSec(snap.trailWindowSec);
      if (typeof snap.ghostIntervalSec === 'number') setGhostIntervalSec(snap.ghostIntervalSec);
      state.hudVisible = snap.hudVisible;
      state.showSidebar = snap.showSidebar;
      state.showCharts = snap.showCharts;
    }

    function toggleCinemaMode(force) {
      var next = (typeof force === 'boolean') ? force : !state.cinemaMode;
      if (next && !state.cinemaMode) {
        state.preCinemaSnapshot = captureCinemaSnapshot();
      } else if (!next && state.cinemaMode) {
        restoreCinemaSnapshot();
      }
      state.cinemaMode = next;
      applyUiShellClasses();
      if (!next && actions.updateHud) actions.updateHud();
      actions.renderActiveViewport();
      charts.render();
    }

    function setHudFieldVisibility(field, visible) {
      if (field === 'hud') {
        state.hudVisible = Boolean(visible);
      } else if (state.hudFields.hasOwnProperty(field)) {
        state.hudFields[field] = Boolean(visible);
      }
      applyUiShellClasses();
      actions.updateHud();
      savePrefs();
    }

    function setPanelVisibility(panel, visible) {
      if (panel === 'sidebar') {
        state.showSidebar = Boolean(visible);
        state.rightWidthTier = state.showSidebar ? (state.rightWidthTier === 'collapsed' ? 'default' : state.rightWidthTier) : 'collapsed';
      } else if (panel === 'charts') {
        state.showCharts = Boolean(visible);
        state.dockHeightTier = state.showCharts ? (state.dockHeightTier === 'collapsed' ? 'md' : state.dockHeightTier) : 'collapsed';
      }
      applyUiShellClasses();
      actions.renderActiveViewport();
      charts.render();
      savePrefs();
    }

    function applyAutoLayoutForContext(resolvedLens) {
      if (state.activePreset !== 'auto' || !state.dataset || rt._applyingAutoLayout) return;
      rt._applyingAutoLayout = true;
      try {
        var frsA = (state.dataset && Array.isArray(state.dataset.frames)) ? state.dataset.frames : [];
        var durSec = (frsA.length > 0 && isFinite(frsA[frsA.length - 1].relTimeSec))
          ? frsA[frsA.length - 1].relTimeSec
          : ((state.dataset && state.dataset.summary && isFinite(state.dataset.summary.durationSec)) ? state.dataset.summary.durationSec : 0);
        var pCount = (state.players && state.players.length) ? state.players.length : 1;
        var isLong = durSec > 25;
        if (!state.userTouchedCameraMode) {
          var targetCam = 'orbit';
          if (resolvedLens === 'fps' || resolvedLens === 'ship_interior') targetCam = 'iso';
          else if (resolvedLens === 'race') targetCam = 'orbit';
          else if (resolvedLens === 'dogfight') targetCam = (pCount === 2 && isLong) ? 'duel' : 'orbit';
          else if (resolvedLens === 'pu_hybrid') targetCam = 'orbit';
          if (state.cameraMode !== targetCam) setCameraMode(targetCam, true);
        }
        if (!state.userTouchedTrailWindow) {
          var targetWin = 0;
          if (resolvedLens === 'race') targetWin = 0;
          else if (resolvedLens === 'fps' || resolvedLens === 'ship_interior') targetWin = isLong ? 15 : 0;
          else if (resolvedLens === 'pu_hybrid') targetWin = isLong ? 20 : 0;
          else targetWin = pCount >= 12 ? 8 : (pCount >= 6 ? 12 : (isLong ? (pCount >= 3 ? 15 : 20) : 0));
          if (state.trailWindowSec !== targetWin) setTrailWindowSec(targetWin, true);
        }
        if (!state.userTouchedFovScope) {
          var targetFov = null;
          if (pCount >= 6) targetFov = 'pov_target';
          else if (resolvedLens === 'race') targetFov = isLong ? 'pov' : state.fovScope;
          else if (resolvedLens === 'dogfight') targetFov = (pCount >= 2 && isLong) ? 'pov_target' : (pCount < 2 ? 'all' : state.fovScope);
          else if (resolvedLens === 'fps' || resolvedLens === 'ship_interior') targetFov = 'all';
          if (targetFov && state.fovScope !== targetFov) setFovScope(targetFov, true);
        }
        var wantVel = (resolvedLens !== 'fps' && resolvedLens !== 'ship_interior');
        if (state.showVelocityVector !== wantVel) setShowVelocityVector(wantVel);
        if (!state.userTouchedColorMode) {
          var targetCol = 'speed';
          if (resolvedLens === 'race') {
            targetCol = (state.raceTelemetry && state.raceTelemetry.completedLapCount >= 2) ? 'delta' : 'speed';
          } else if (pCount >= 2) {
            targetCol = 'team';
          }
          if (state.colorMode !== targetCol) setColorMode(targetCol, true);
        }
      } finally {
        rt._applyingAutoLayout = false;
      }
    }

    function setPreset(name) {
      if (name !== 'auto' && name !== 'custom' && name !== 'dogfight' && name !== 'race' && name !== 'squad' && name !== 'pro' && name !== 'fps' && name !== 'cinema') return;
      var wasCinema = state.cinemaMode;
      if (wasCinema && name !== 'cinema') {
        state.cinemaMode = false;
        restoreCinemaSnapshot();
      }
      state.activePreset = name;
      if (els.presetSelect) els.presetSelect.value = name;
      if (name === 'auto') {
        state.userTouchedCameraMode = false;
        state.userTouchedTrailWindow = false;
        state.userTouchedFovScope = false;
        state.userTouchedColorMode = false;
        state.userTouchedTrailStyle = false;
        if (state.showWeaponArcs) setShowWeaponArcs(false);
        syncActiveLens(false);
        applyAutoLayoutForContext(state.activeLens);
      } else if (name === 'dogfight') {
        state.lensMode = 'dogfight';
        state.preferredMultiCam = 'duel';
        setCameraMode(state.players.length >= 2 ? 'duel' : 'chase', true);
        setFollowTarget(true);
        setTrailWindowSec(15, true);
        setFovScope('pov_target', true);
        setTrailScope('all');
        setShowGVision(true);
        setGhostIntervalSec(0);
        setShowCombatFx(true);
        setShowVelocityVector(true);
        setShowLabels3d(true);
        state.hudVisible = true;
        state.hudFields.flight = true;
        state.hudFields.analytics = true;
        state.hudFields.engagement = true;
        state.hudFields.combat = true;
        state.hudFields.vehicle = true;
        state.hudFields.position = false;
        state.showSidebar = true;
        state.rightWidthTier = (state.rightWidthTier === 'collapsed') ? 'default' : state.rightWidthTier;
        state.showCharts = false;
        state.dockHeightTier = 'collapsed';
        if (state.experienceMode === 'watch') state.experienceMode = 'debrief';
        setSidebarTab('debrief');
      } else if (name === 'race') {
        state.lensMode = 'race';
        setCameraMode('chase', true);
        setFollowTarget(true);
        setColorMode('speed', true);
        setTrailWindowSec(0, true);
        setFovScope('pov', true);
        setShowGVision(false);
        setShowVelocityVector(true);
        setShowLabels3d(false);
        setShowBestLapGhost(true);
        state.showSidebar = true;
        state.rightWidthTier = (state.rightWidthTier === 'collapsed') ? 'default' : state.rightWidthTier;
        state.showCharts = true;
        state.dockHeightTier = (state.dockHeightTier === 'collapsed') ? 'md' : state.dockHeightTier;
        if (state.experienceMode === 'watch') state.experienceMode = 'debrief';
        setGLoadPanelMode('roll');
        setSidebarTab('debrief');
      } else if (name === 'squad') {
        setCameraMode('orbit', true);
        setFollowTarget(false);
        setTrailWindowSec(20, true);
        setFovScope('pov', true);
        setTrailScope('all');
        setShowGVision(false);
        setGhostIntervalSec(0);
        setShowCombatFx(true);
        setShowWeaponArcs(false);
        setShowLabels3d(true);
        setRosterCompact(true);
        state.hudVisible = true;
        state.hudFields.position = true;
        state.showSidebar = true;
        state.rightWidthTier = (state.rightWidthTier === 'collapsed') ? 'default' : state.rightWidthTier;
        state.showCharts = true;
        state.dockHeightTier = (state.dockHeightTier === 'collapsed') ? 'md' : state.dockHeightTier;
        if (state.experienceMode === 'watch') state.experienceMode = 'debrief';
        setSidebarTab('battlelog');
      } else if (name === 'pro') {
        setCameraMode('orbit', true);
        setTrailWindowSec(30, true);
        setFovScope('pov_target', true);
        setGhostIntervalSec(5);
        setShowVelocityVector(true);
        setShowGVision(true);
        setShowCombatFx(true);
        setShowLabels3d(true);
        state.hudVisible = true;
        state.leftInspectorCollapsed = false;
        state.leftWidthTier = 'default';
        state.hudFields.flight = true;
        state.hudFields.analytics = true;
        state.hudFields.engagement = true;
        state.hudFields.combat = true;
        state.showSidebar = true;
        state.rightWidthTier = (state.rightWidthTier === 'collapsed') ? 'default' : state.rightWidthTier;
        state.showCharts = true;
        state.dockHeightTier = (state.dockHeightTier === 'collapsed') ? 'md' : state.dockHeightTier;
        state.experienceMode = 'lab';
        setSidebarTab('debrief');
      } else if (name === 'fps') {
        state.lensMode = 'fps';
        setCameraMode('iso', true);
        setFollowTarget(true);
        setTrailWindowSec(30, true);
        setShowFovCone(true);
        setShowGVision(false);
        setShowVelocityVector(false);
        setShowCombatFx(true);
        state.hudVisible = true;
        state.hudFields.env = true;
        state.hudFields.position = true;
        state.hudFields.flight = false;
        state.hudFields.analytics = false;
        state.hudFields.vehicle = true;
        if (state.dataset && state.dataset.envSummary && state.dataset.envSummary.hasEnvData) {
          setVehiclePanelMode('env');
        }
        state.showSidebar = true;
        state.rightWidthTier = (state.rightWidthTier === 'collapsed') ? 'default' : state.rightWidthTier;
        state.showCharts = true;
        state.dockHeightTier = (state.dockHeightTier === 'collapsed') ? 'md' : state.dockHeightTier;
        if (state.experienceMode === 'watch') state.experienceMode = 'debrief';
        setSidebarTab('battlelog');
      } else if (name === 'cinema') {
        if (!wasCinema) state.preCinemaSnapshot = captureCinemaSnapshot();
        state.cinemaMode = true;
        state.experienceMode = 'watch';
        setFovScope('off');
        setShowLabels3d(false);
        setTrailWindowSec(30);
      }
      applyUiShellClasses();
      if (actions.renderWatchStoryboard) actions.renderWatchStoryboard();
      actions.updateHud();
      actions.renderActiveViewport();
      charts.render();
    }

    function setPlayerHeadTracker(playerId, enabled) {
      var tr = getTrackById(playerId);
      if (!tr) return false;
      tr.headTrackerActive = Boolean(enabled);
      if (tr.dataset && tr.model && global.ScReplayParser.computeHeadTrackCompensation) {
        tr.headTrackerComp = global.ScReplayParser.computeHeadTrackCompensation(tr.dataset, tr.model, state.camConvention, tr.shipMetrics);
        tr.headTrackerAutoDetected = Boolean(tr.headTrackerComp && tr.headTrackerComp.autoDetected);
      }
      actions.buildPlayerRosterUI();
      actions.syncMultiTrackRenderState(false);
      actions.recomputeDuelDebrief();
      actions.updateHud();
      actions.renderActiveViewport();
      return true;
    }

    function setVehiclePanelMode(mode) {
      if (mode !== 'vehicle' && mode !== 'env') return;
      state.vehiclePanelMode = mode;
      if (els.btnToggleVehicleMode) {
        els.btnToggleVehicleMode.textContent = mode === 'env' ? 'Env (g/atm)' : 'Vehicle';
      }
      if (els.vehicleChartLegend) {
        els.vehicleChartLegend.innerHTML = mode === 'env'
          ? '<i class="dot grav"></i>g <i class="dot pres"></i>atm'
          : '<i class="dot shield"></i>Shield <i class="dot hull"></i>Hull';
      }
      charts.setVehiclePanelMode(mode);
    }

    function setGLoadPanelMode(mode) {
      if (mode !== 'gload' && mode !== 'turnrate' && mode !== 'roll' && mode !== 'delta') return;
      state.gloadPanelMode = mode;
      if (els.btnToggleGLoadMode) {
        els.btnToggleGLoadMode.textContent = mode === 'turnrate' ? 'Turn %' : (mode === 'roll' ? 'Roll (\u00b0)' : (mode === 'delta' ? '\u0394t (s)' : 'G-Load'));
      }
      if (els.gloadChartLegend) {
        els.gloadChartLegend.innerHTML = mode === 'turnrate'
          ? '<i class="dot pitch"></i>P <i class="dot yaw"></i>Y <i class="dot roll"></i>R'
          : (mode === 'roll'
            ? '<i class="dot bank"></i>Roll <i class="dot pitch-deg"></i>Pitch'
            : (mode === 'delta'
              ? (state.language === 'fr'
                ? '<i class="dot delta-ahead"></i>Avance <i class="dot delta-behind"></i>Retard'
                : '<i class="dot delta-ahead"></i>Ahead <i class="dot delta-behind"></i>Behind')
              : '<i class="dot gload"></i>g_current'));
      }
      charts.setGLoadPanelMode(mode);
    }

    function setEventFilter(filter) {
      if (filter !== 'all' && filter !== 'combat' && filter !== 'actor') return;
      state.eventFilter = filter;
      if (els.eventFilterBar) {
        var btns = els.eventFilterBar.querySelectorAll('.ev-filter-btn');
        for (var i = 0; i < btns.length; i++) {
          if (btns[i].getAttribute('data-ev-filter') === filter) btns[i].classList.add('active');
          else btns[i].classList.remove('active');
        }
      }
      actions.buildEventUI();
      actions.updateTimelineUI();
    }

    function recenterActivePlayer() {
      state.followTarget = true;
      actions.syncFollowButtonsUI();
      if (typeof renderer3d.recenterOnPlayer === 'function') renderer3d.recenterOnPlayer();
      if (typeof renderer2d.recenterOnPlayer === 'function') renderer2d.recenterOnPlayer();
    }

    function setFollowTarget(follow) {
      state.followTarget = Boolean(follow);
      actions.syncFollowButtonsUI();
      renderer3d.setFollowTarget(state.followTarget);
      renderer2d.setFollowTarget(state.followTarget);
      if (state.followTarget) {
        if (typeof renderer3d.recenterOnPlayer === 'function') renderer3d.recenterOnPlayer();
        if (typeof renderer2d.recenterOnPlayer === 'function') renderer2d.recenterOnPlayer();
      }
    }

    function syncCameraPillsUI() {
      if (!els.camPillBar) return;
      var btns = els.camPillBar.querySelectorAll('.cam-pill-btn');
      for (var i = 0; i < btns.length; i++) {
        var b = btns[i];
        var isAct = b.getAttribute('data-cam') === state.cameraMode;
        if (isAct) b.classList.add('active');
        else b.classList.remove('active');
      }
    }

    function setLeftInspectorCollapsed(collapsed) {
      state.leftInspectorCollapsed = Boolean(collapsed);
      state.leftWidthTier = state.leftInspectorCollapsed ? 'collapsed' : (state.leftWidthTier === 'collapsed' ? 'default' : state.leftWidthTier);
      applyUiShellClasses();
      if (!state.leftInspectorCollapsed && actions.updateHud) actions.updateHud();
      savePrefs();
      actions.renderActiveViewport();
      charts.render();
    }

    function showLensTransitionToast(lens) {
      if (!els.lensTransitionPill) return;
      var label = LENS_LABELS[lens] || lens;
      var fr = state.language === 'fr';
      els.lensTransitionPill.textContent = (fr ? 'Lentille Auto : ' : 'Auto Lens: ') + label + ' \u00B7 Frame ' + state.frameName;
      els.lensTransitionPill.classList.remove('hidden');
      els.lensTransitionPill.classList.add('is-visible');
      if (rt.lensToastTimer) {
        window.clearTimeout(rt.lensToastTimer);
      }
      rt.lensToastTimer = window.setTimeout(function () {
        if (els.lensTransitionPill) {
          els.lensTransitionPill.classList.remove('is-visible');
          els.lensTransitionPill.classList.add('hidden');
        }
        rt.lensToastTimer = null;
      }, 3200);
    }

    function updateBreadcrumbUI() {
      if (els.crumbSession) {
        var sLabel = state.language === 'fr' ? 'Sessions / Importer' : 'Sessions / Import';
        if (state.sessionName) sLabel = state.sessionName;
        else if (state.dataset && state.dataset.filename) sLabel = state.dataset.filename;
        else if (state.players.length > 0) sLabel = state.players[0].name;
        if (state.uiMode !== 'debug' && /inval[1il]d\s*location/i.test(String(sLabel))) {
          var gmFallback = (state.dataset && state.dataset.gameModeInfo && state.dataset.gameModeInfo.label)
            ? state.dataset.gameModeInfo.label
            : ((state.dataset && state.dataset.filename) ? state.dataset.filename : (state.language === 'fr' ? 'Sessions / Importer' : 'Sessions / Import'));
          sLabel = /inval[1il]d\s*location/i.test(String(gmFallback))
            ? (state.language === 'fr' ? 'Sessions / Importer' : 'Sessions / Import')
            : gmFallback;
        }
        els.crumbSession.textContent = sLabel;
        els.crumbSession.title = sLabel;
        els.crumbSession.classList.add('has-sessions');
      }
      var chapters = (state.dataset && Array.isArray(state.dataset.puChapters)) ? state.dataset.puChapters : [];
      if (els.crumbChapter && els.crumbSepChapter) {
        if (chapters.length >= 2) {
          var curCh = null;
          for (var ci = 0; ci < chapters.length; ci++) {
            if (state.currentIndex >= chapters[ci].startIndex && state.currentIndex <= chapters[ci].endIndex) {
              curCh = chapters[ci];
              break;
            }
          }
          if (!curCh) curCh = chapters[0];
          els.crumbChapter.textContent = 'Ch.' + curCh.chapterNumber + ' ' + curCh.shortLabel;
          els.crumbChapter.classList.remove('hidden');
          els.crumbSepChapter.classList.remove('hidden');
        } else {
          els.crumbChapter.classList.add('hidden');
          els.crumbSepChapter.classList.add('hidden');
        }
      }
      var lives = (state.dataset && Array.isArray(state.dataset.lives)) ? state.dataset.lives : [];
      if (els.crumbLife && els.crumbSepLife) {
        if (lives.length >= 2) {
          var lWord = state.language === 'fr' ? 'Vie ' : 'Sortie ';
          var lifeLbl = state.language === 'fr' ? 'Toutes vies' : 'All Sorties';
          if (state.activeLifeIndex !== null && lives[state.activeLifeIndex]) {
            lifeLbl = lWord + (state.activeLifeIndex + 1);
          } else {
            for (var li = 0; li < lives.length; li++) {
              if (state.currentIndex >= lives[li].startIndex && state.currentIndex <= lives[li].endIndex) {
                lifeLbl = lWord + (li + 1) + ' (All)';
                break;
              }
            }
          }
          els.crumbLife.textContent = lifeLbl;
          els.crumbLife.classList.remove('hidden');
          els.crumbSepLife.classList.remove('hidden');
        } else {
          els.crumbLife.classList.add('hidden');
          els.crumbSepLife.classList.add('hidden');
        }
      }
      if (els.crumbFrame) {
        els.crumbFrame.textContent = state.frameSelectionMode === 'AUTO'
          ? ('AUTO: ' + state.frameName)
          : state.frameName;
      }
      if (els.appShell) {
        els.appShell.setAttribute('data-frame-auto', state.frameSelectionMode === 'AUTO' ? '1' : '0');
      }
      if (els.btnViewportFramePill) {
        els.btnViewportFramePill.textContent = state.frameSelectionMode === 'AUTO'
          ? ('Frame: AUTO \u2192 ' + state.frameName)
          : ('Frame: ' + state.frameName);
      }
    }

    function syncPuSidebarUI() {
      if (!els.puSidebarSection || !els.puSidebarList) return;
      var chapters = (state.dataset && Array.isArray(state.dataset.puChapters)) ? state.dataset.puChapters : [];
      if (chapters.length < 2) {
        els.puSidebarSection.classList.add('hidden');
        if (els.puSidebarList.innerHTML !== '') els.puSidebarList.innerHTML = '';
        rt.puSidebarCache = [];
        return;
      }
      els.puSidebarSection.classList.remove('hidden');
      if (els.puSidebarCountBadge) els.puSidebarCountBadge.textContent = String(chapters.length);
      if (rt.puSidebarCache.length !== chapters.length) {
        var html = '';
        for (var i = 0; i < chapters.length; i++) {
          var ch = chapters[i];
          html +=
            '<button type="button" class="pu-sidebar-item kind-' + U.escapeHtml(ch.kind) + '" data-chapter-index="' + ch.chapterIndex + '">' +
              '<span class="pu-sidebar-name">' + ch.chapterNumber + '. ' + U.escapeHtml(ch.shortLabel) + '</span>' +
              '<span class="pu-sidebar-dur">' + U.escapeHtml(U.fmtClock(ch.durationSec)) + '</span>' +
            '</button>';
        }
        els.puSidebarList.innerHTML = html;
        rt.puSidebarCache = [];
        var btns = els.puSidebarList.querySelectorAll('.pu-sidebar-item');
        for (var j = 0; j < btns.length; j++) {
          var b = btns[j];
          var idxAttr = parseInt(b.getAttribute('data-chapter-index'), 10);
          rt.puSidebarCache.push({ el: b, chapterIndex: idxAttr });
          b.addEventListener('click', function () {
            var ci = parseInt(this.getAttribute('data-chapter-index'), 10);
            if (isFinite(ci) && actions.selectPuChapter) actions.selectPuChapter(ci);
          });
        }
      }
      var curChIdx = null;
      for (var k = 0; k < chapters.length; k++) {
        if (state.currentIndex >= chapters[k].startIndex && state.currentIndex <= chapters[k].endIndex) {
          curChIdx = chapters[k].chapterIndex;
          break;
        }
      }
      for (var m = 0; m < rt.puSidebarCache.length; m++) {
        var item = rt.puSidebarCache[m];
        if (state.activeChapterIndex === item.chapterIndex || curChIdx === item.chapterIndex) {
          item.el.classList.add('active');
        } else {
          item.el.classList.remove('active');
        }
      }
    }

    function syncLensButtonsUI() {
      if (!els.lensBar) return;
      var btns = els.lensBar.querySelectorAll('.lens-btn');
      for (var i = 0; i < btns.length; i++) {
        var btn = btns[i];
        var m = btn.getAttribute('data-lens');
        var isAct = (m === state.lensMode);
        if (isAct) btn.classList.add('active');
        else btn.classList.remove('active');
        btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      }
      if (els.btnLensAuto) {
        var autoLblEl = els.btnLensAuto.querySelector('.lens-btn-lbl');
        var autoTxt = (state.lensMode === 'auto' && state.dataset)
          ? ('Auto \u00B7 ' + (LENS_SHORT_LABELS[state.activeLens] || state.activeLens))
          : 'Auto';
        if (autoLblEl) autoLblEl.textContent = autoTxt;
        else els.btnLensAuto.textContent = autoTxt;
      }
      if (els.lensMenuLabel) {
        var curShort = LENS_SHORT_LABELS[state.activeLens] || state.activeLens || 'Dogfight';
        els.lensMenuLabel.textContent = (state.lensMode === 'auto')
          ? (state.dataset ? ('Auto \u00B7 ' + curShort) : 'Auto')
          : curShort;
      }
    }

    function resolveTracksForLens(lens, st, frame) {
      var s = st || state;
      var ds = s.dataset || null;
      var f = frame || (ds && Array.isArray(ds.frames) && ds.frames[s.currentIndex] ? ds.frames[s.currentIndex] : null);
      if (lens === 'race') {
        return { tracks: ['speed', 'gload', 'roll'], speedScaleMode: 'ship' };
      }
      if (lens === 'fps') {
        return { tracks: ['actor', 'env', 'speed'], speedScaleMode: 'fps' };
      }
      if (lens === 'ship_interior') {
        return { tracks: ['actor', 'env', 'vehicle'], speedScaleMode: 'ship' };
      }
      if (lens === 'pu_hybrid') {
        var act = (f && f.actorContext) ? f.actorContext : {};
        var sub = act.subMode || act.mode || '';
        if (sub === 'FPS_IN_SHIP' || s.frameName === 'SHIP_LOCAL') {
          return { tracks: ['actor', 'env', 'vehicle'], speedScaleMode: 'ship' };
        }
        if (
          act.isOnFoot || act.isEva ||
          sub === 'FPS_STATION' || sub === 'FPS_SURFACE' || sub === 'FPS_OUTPOST' ||
          sub === 'EVA_ZERO_G' || sub === 'FPS' || sub === 'EVA'
        ) {
          return { tracks: ['actor', 'env', 'speed'], speedScaleMode: 'fps' };
        }
        if (ds && ds.envSummary && ds.envSummary.hasEnvData) {
          return { tracks: ['speed', 'agl', 'env'], speedScaleMode: 'ship' };
        }
        return { tracks: ['speed', 'agl', 'gload'], speedScaleMode: 'ship' };
      }
      return { tracks: ['speed', 'range', 'gload'], speedScaleMode: 'ship' };
    }

    function getTrackLegendHtml(role) {
      var fr = state.language === 'fr';
      if (role === 'speed') return '<i class="dot grpc"></i>gRPC <i class="dot ocr"></i>OCR';
      if (role === 'agl') return '<i class="dot agl"></i>agl_m';
      if (role === 'range') return '<i class="dot grpc"></i>range <i class="dot ocr"></i>CPA';
      if (role === 'gload') return '<i class="dot gload"></i>g_current';
      if (role === 'turnrate') return '<i class="dot pitch"></i>P <i class="dot yaw"></i>Y <i class="dot roll"></i>R';
      if (role === 'roll') return '<i class="dot bank"></i>Roll <i class="dot pitch-deg"></i>Pitch';
      if (role === 'delta') {
        return fr
          ? '<i class="dot delta-ahead"></i>Avance <i class="dot delta-behind"></i>Retard'
          : '<i class="dot delta-ahead"></i>Ahead <i class="dot delta-behind"></i>Behind';
      }
      if (role === 'env') return '<i class="dot grav"></i>g <i class="dot pres"></i>atm';
      if (role === 'vehicle') return '<i class="dot hull"></i>Hull <i class="dot shield"></i>Shield';
      return '<i class="dot health"></i>Health <i class="dot hr"></i>BPM';
    }

    function getTrackTitleText(role, speedScaleMode) {
      if (role === 'speed') return speedScaleMode === 'fps' ? 'Foot Speed (0\u201312 m/s)' : 'Speed (m/s)';
      if (role === 'agl') return 'AGL (m)';
      if (role === 'range') return 'Range (m)';
      if (role === 'gload') return 'G-Load';
      if (role === 'turnrate') return 'Turn %';
      if (role === 'roll') return 'Roll (\u00b0)';
      if (role === 'delta') return '\u0394t (s)';
      if (role === 'env') return 'Env (g/atm)';
      if (role === 'vehicle') return 'Vehicle';
      return 'Actor';
    }

    function syncChartTrackUI(snap) {
      if (!charts || typeof charts.getTrackLayoutSnapshot !== 'function') return;
      var info = snap || charts.getTrackLayoutSnapshot();
      var active = info.activeTracks || [];
      var activeMap = Object.create(null);
      for (var ai = 0; ai < active.length; ai++) activeMap[active[ai]] = true;

      if (info.aglPanelMode && state.aglPanelMode !== info.aglPanelMode) state.aglPanelMode = info.aglPanelMode;
      if (info.gloadPanelMode && state.gloadPanelMode !== info.gloadPanelMode) state.gloadPanelMode = info.gloadPanelMode;
      if (info.vehiclePanelMode && state.vehiclePanelMode !== info.vehiclePanelMode) state.vehiclePanelMode = info.vehiclePanelMode;
      state.chartZoomEnabled = Boolean(info.loopZoomEnabled);

      if (els.btnToggleAglMode) els.btnToggleAglMode.textContent = getTrackTitleText(info.aglPanelMode, info.speedScaleMode);
      if (els.aglChartLegend) els.aglChartLegend.innerHTML = getTrackLegendHtml(info.aglPanelMode);
      if (els.btnToggleGLoadMode) els.btnToggleGLoadMode.textContent = getTrackTitleText(info.gloadPanelMode, info.speedScaleMode);
      if (els.gloadChartLegend) els.gloadChartLegend.innerHTML = getTrackLegendHtml(info.gloadPanelMode);
      if (els.btnToggleVehicleMode) els.btnToggleVehicleMode.textContent = getTrackTitleText(info.vehiclePanelMode, info.speedScaleMode);
      if (els.vehicleChartLegend) els.vehicleChartLegend.innerHTML = getTrackLegendHtml(info.vehiclePanelMode);

      if (els.chartsStack && Array.isArray(info.panels)) {
        for (var pi = 0; pi < info.panels.length; pi++) {
          var pInfo = info.panels[pi];
          var card = els.chartsStack.querySelector('.chart-card[data-panel-key="' + pInfo.key + '"]');
          if (!card) continue;
          var primaryTitle = card.querySelector('.chart-title-primary, .chart-mode-btn');
          var overrideTitle = card.querySelector('.chart-override-title');
          var primaryLeg = card.querySelector('.chart-legend-primary');
          var overrideLeg = card.querySelector('.chart-override-legend');
          if (pInfo.overrideRole) {
            if (primaryTitle) primaryTitle.classList.add('hidden');
            if (primaryLeg) primaryLeg.classList.add('hidden');
            if (overrideTitle) {
              overrideTitle.textContent = getTrackTitleText(pInfo.overrideRole, info.speedScaleMode);
              overrideTitle.classList.remove('hidden');
            }
            if (overrideLeg) {
              overrideLeg.innerHTML = getTrackLegendHtml(pInfo.overrideRole);
              overrideLeg.classList.remove('hidden');
            }
          } else {
            if (primaryTitle) primaryTitle.classList.remove('hidden');
            if (primaryLeg) primaryLeg.classList.remove('hidden');
            if (overrideTitle) overrideTitle.classList.add('hidden');
            if (overrideLeg) overrideLeg.classList.add('hidden');
            if (pInfo.key === 'speed' && primaryTitle) {
              primaryTitle.textContent = getTrackTitleText('speed', info.speedScaleMode);
            }
          }
        }
      }

      if (els.chartsTrackBar) {
        var chips = els.chartsTrackBar.querySelectorAll('.chart-track-chip');
        for (var ci = 0; ci < chips.length; ci++) {
          var chip = chips[ci];
          var tk = chip.getAttribute('data-track');
          var isAct = tk === 'auto' ? !state.manualChartTracks : Boolean(activeMap[tk]);
          if (isAct) chip.classList.add('active');
          else chip.classList.remove('active');
          chip.setAttribute('aria-pressed', isAct ? 'true' : 'false');
        }
      }

      var hasLoopRange = (state.loopA !== null && state.loopB !== null && state.loopB > state.loopA);
      if (els.btnChartLoopZoom) {
        els.btnChartLoopZoom.disabled = !hasLoopRange && !info.loopZoomEnabled;
        els.btnChartLoopZoom.setAttribute('aria-pressed', info.loopZoomEnabled ? 'true' : 'false');
        if (info.loopZoomEnabled) els.btnChartLoopZoom.classList.add('active');
        else els.btnChartLoopZoom.classList.remove('active');
      }
      if (els.chartZoomBadge) {
        if (info.loopZoomEnabled && hasLoopRange && state.dataset && Array.isArray(state.dataset.frames)) {
          var fa = state.dataset.frames[Math.max(0, Math.min(state.dataset.frames.length - 1, state.loopA))];
          var fb = state.dataset.frames[Math.max(0, Math.min(state.dataset.frames.length - 1, state.loopB))];
          els.chartZoomBadge.textContent = 'A\u2013B ' + U.fmtClock(fa.relTimeSec) + '\u2013' + U.fmtClock(fb.relTimeSec);
          els.chartZoomBadge.classList.remove('hidden');
        } else {
          els.chartZoomBadge.classList.add('hidden');
        }
      }
    }

    function syncChartTracksForLens(lens, frame) {
      if (!charts || typeof charts.setActiveTracks !== 'function' || state.manualChartTracks) return;
      var target = resolveTracksForLens(lens, state, frame);
      var curTracks = Array.isArray(charts.activeTracks) ? charts.activeTracks : [];
      var same = (curTracks.length === target.tracks.length);
      if (same) {
        for (var i = 0; i < curTracks.length; i++) {
          if (curTracks[i] !== target.tracks[i]) { same = false; break; }
        }
      }
      var scaleChanged = (charts.speedScaleMode !== target.speedScaleMode);
      if (scaleChanged && typeof charts.setSpeedScaleMode === 'function') {
        charts.setSpeedScaleMode(target.speedScaleMode);
      }
      if (!same) {
        charts.setActiveTracks(target.tracks);
      } else if (scaleChanged) {
        syncChartTrackUI();
      }
    }

    function setActiveChartTracks(keys) {
      if (!charts || typeof charts.setActiveTracks !== 'function') return [];
      if (keys === 'auto' || keys === null || keys === undefined) {
        state.manualChartTracks = false;
        syncChartTracksForLens(state.activeLens || 'dogfight', null);
        syncChartTrackUI();
        return charts.activeTracks.slice();
      }
      if (!Array.isArray(keys)) return charts.activeTracks.slice();
      state.manualChartTracks = true;
      var out = charts.setActiveTracks(keys);
      syncChartTrackUI();
      return out;
    }

    function toggleChartTrackChip(trackKey) {
      if (!charts || typeof charts.setActiveTracks !== 'function') return;
      if (trackKey === 'auto') {
        setActiveChartTracks('auto');
        return;
      }
      var cur = Array.isArray(charts.activeTracks) ? charts.activeTracks.slice() : ['speed', 'range', 'gload'];
      var idx = cur.indexOf(trackKey);
      if (idx >= 0) {
        if (cur.length <= 2) return;
        cur.splice(idx, 1);
      } else {
        if (cur.length >= 4) cur[cur.length - 1] = trackKey;
        else cur.push(trackKey);
      }
      setActiveChartTracks(cur);
    }

    function syncActiveLens(allowAutoSideEffects) {
      var curFrame = (state.dataset && Array.isArray(state.dataset.frames) && state.dataset.frames[state.currentIndex])
        ? state.dataset.frames[state.currentIndex]
        : null;
      var prevLens = state.activeLens;
      var nextLens = resolveActiveLens(state, curFrame);
      state.activeLens = nextLens;
      if (els.appShell) {
        els.appShell.setAttribute('data-lens', nextLens);
      }
      if (renderer3d && typeof renderer3d.setActiveLens === 'function') {
        renderer3d.setActiveLens(nextLens);
      }
      if (els.playerRosterSection) {
        if (nextLens === 'race' && state.players.length <= 1) {
          els.playerRosterSection.classList.add('solo-hidden');
        } else {
          els.playerRosterSection.classList.remove('solo-hidden');
        }
      }
      syncChartTracksForLens(nextLens, curFrame);
      syncLensButtonsUI();
      updateBreadcrumbUI();
      syncPuSidebarUI();
      applyAutoLayoutForContext(nextLens);
      if (allowAutoSideEffects && state.dataset && nextLens !== prevLens) {
        if (state.lensMode === 'auto') {
          showLensTransitionToast(nextLens);
          if (!state.manualSidebarTab) {
            if (nextLens === 'race') setSidebarTab('debrief', false);
            else if (nextLens === 'ship_interior') setSidebarTab('ship', false);
            else if (nextLens === 'fps') setSidebarTab('battlelog', false);
          }
        }
      }
      return nextLens;
    }

    function setLensMode(mode) {
      if (mode !== 'auto' && mode !== 'dogfight' && mode !== 'race' && mode !== 'fps' && mode !== 'ship_interior' && mode !== 'pu_hybrid') {
        return state.activeLens;
      }
      state.lensMode = mode;
      state.manualChartTracks = false;
      var resolved = syncActiveLens(false);
      if (mode === 'race') {
        setSidebarTab('debrief', false);
      } else if (mode === 'ship_interior') {
        setSidebarTab('ship', false);
      }
      actions.updateHud();
      actions.renderDebriefPanel();
      actions.renderActiveViewport();
      return resolved;
    }

    function setCameraMode(mode, isAuto) {
      if (mode !== 'orbit' && mode !== 'iso' && mode !== 'chase' && mode !== 'top' && mode !== 'duel' && mode !== 'padlock') return;
      if (!isAuto) {
        state.userTouchedCameraMode = true;
        markPresetCustomIfManual();
      }
      state.cameraMode = mode;
      if (els.camModeSelect) els.camModeSelect.value = mode;
      syncCameraPillsUI();
      renderer3d.setCameraMode(mode);
    }

    function rotateCameraYawStep(deg) {
      if (renderer3d && typeof renderer3d.rotateCameraYawStep === 'function') {
        renderer3d.rotateCameraYawStep(deg);
      }
    }

    function resetCameraView() {
      state.followTarget = true;
      if (state.frameName === 'SHIP_LOCAL' && state.dataset && state.dataset.frames && state.dataset.frames[state.currentIndex]) {
        var curF = state.dataset.frames[state.currentIndex];
        var slp = curF.location && curF.location.ship_local_pos_m;
        if (slp && isFinite(slp.z) && (slp.z < state.zMin || slp.z > state.zMax)) {
          resetShipZFilter();
        }
      }
      if (renderer3d && typeof renderer3d.resetCameraView === 'function') {
        renderer3d.resetCameraView();
      }
      actions.syncFollowButtonsUI();
      if (actions.syncTelestratorUI) actions.syncTelestratorUI();
      if (actions.applyVideoShellAttributes) actions.applyVideoShellAttributes();
    }

    function setTrailWindowSec(sec, isAuto) {
      var v = Number(sec);
      if (!isAuto) {
        state.userTouchedTrailWindow = true;
        markPresetCustomIfManual();
      }
      state.trailWindowSec = (isFinite(v) && v > 0) ? v : 0;
      if (els.trailWindowSelect) els.trailWindowSelect.value = String(state.trailWindowSec);
      renderer3d.setTrailWindowSec(state.trailWindowSec);
      renderer2d.setTrailWindowSec(state.trailWindowSec);
    }

    function setShipScaleMode(mode, isAuto) {
      if (mode !== 'auto' && mode !== 'true') return;
      if (!isAuto) state.userTouchedShipScale = true;
      state.shipScaleMode = mode;
      if (els.shipScaleSelect) els.shipScaleSelect.value = mode;
      renderer3d.setShipScaleMode(mode);
      renderer2d.setShipScaleMode(mode);
    }

    function setSidebarTab(tab, isUserClick) {
      if (tab !== 'battlelog' && tab !== 'ship' && tab !== 'debrief') return;
      if (isUserClick === true) {
        state.manualSidebarTab = true;
        if (state.experienceMode === 'watch' && state.showSidebar) state.experienceMode = 'debrief';
      }
      state.sidebarTab = tab;
      var tabs = [
        { key: 'battlelog', btn: els.tabBattlelog, pane: els.battlelogPanel },
        { key: 'ship', btn: els.tabShipCic, pane: els.shipCicPanel },
        { key: 'debrief', btn: els.tabDebrief, pane: els.debriefPanel }
      ];
      for (var i = 0; i < tabs.length; i++) {
        var t = tabs[i];
        var isAct = t.key === tab;
        if (t.btn) {
          if (isAct) t.btn.classList.add('active');
          else t.btn.classList.remove('active');
          t.btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
        }
        if (t.pane) {
          if (isAct) t.pane.classList.remove('hidden');
          else t.pane.classList.add('hidden');
        }
      }
      if (tab === 'ship') {
        actions.renderShipCicPanel();
      } else if (tab === 'debrief') {
        actions.renderDebriefPanel();
      }
    }

    function fitCamera(mode) {
      var fitMode = (mode === 'all') ? 'all' : 'flight';
      renderer3d.fitCamera(fitMode);
      renderer2d.fitCamera(fitMode);
      renderer2d.render();
    }

    function closeAllPopovers() {
      if (els.displayPopover) els.displayPopover.classList.add('hidden');
      if (els.hudPopover) els.hudPopover.classList.add('hidden');
      if (els.dataPackPopover) els.dataPackPopover.classList.add('hidden');
      if (els.lensPopover) els.lensPopover.classList.add('hidden');
      if (els.sessionSwitcherPopover) els.sessionSwitcherPopover.classList.add('hidden');
      if (els.videoOptionsPopover) els.videoOptionsPopover.classList.add('hidden');
      if (els.tlBookmarkPopover) els.tlBookmarkPopover.classList.add('hidden');
      if (els.bookmarkClusterMenu) els.bookmarkClusterMenu.classList.add('hidden');
      if (els.btnDisplayMenu) els.btnDisplayMenu.setAttribute('aria-expanded', 'false');
      if (els.btnHudMenu) els.btnHudMenu.setAttribute('aria-expanded', 'false');
      if (els.btnDataPackPill) els.btnDataPackPill.setAttribute('aria-expanded', 'false');
      if (els.btnLensMenu) els.btnLensMenu.setAttribute('aria-expanded', 'false');
      if (els.crumbSession) els.crumbSession.setAttribute('aria-expanded', 'false');
      if (els.btnVideoOptionsMenu) els.btnVideoOptionsMenu.setAttribute('aria-expanded', 'false');
      if (els.btnTlBookmarkList) els.btnTlBookmarkList.setAttribute('aria-expanded', 'false');
      if (els.viewportStage) els.viewportStage.classList.remove('has-open-popover');
    }

    actions.setLanguage = setLanguage;
    actions.syncLocalizedNodes = syncLocalizedNodes;
    actions.setLeftWidthTier = setLeftWidthTier;
    actions.cycleLeftWidthTier = cycleLeftWidthTier;
    actions.setRightWidthTier = setRightWidthTier;
    actions.cycleRightWidthTier = cycleRightWidthTier;
    actions.setDockHeightTier = setDockHeightTier;
    actions.renderViewportScaleBar = renderViewportScaleBar;
    actions.smartJumpChapterLapLife = smartJumpChapterLapLife;
    actions.setExperienceMode = setExperienceMode;
    actions.setExpertMode = setExpertMode;
    actions.setChartsVisible = setChartsVisible;
    actions.updateChartsDrawerButton = updateChartsDrawerButton;
    actions.updateDropOverlayLabels = updateDropOverlayLabels;
    actions.openHelpModal = openHelpModal;
    actions.closeHelpModal = closeHelpModal;
    actions.setViewMode = setViewMode;
    actions.setFilterMode = setFilterMode;
    actions.setPlane2D = setPlane2D;
    actions.setFrame = setFrame;
    actions.setShipZFilter = setShipZFilter;
    actions.resetShipZFilter = resetShipZFilter;
    actions.setColorMode = setColorMode;
    actions.setCamConvention = setCamConvention;
    actions.setShowVelocityVector = setShowVelocityVector;
    actions.setShowCombatFx = setShowCombatFx;
    actions.setShowWeaponArcs = setShowWeaponArcs;
    actions.setShowFovCone = setShowFovCone;
    actions.setFovScope = setFovScope;
    actions.setTrailScope = setTrailScope;
    actions.setGhostIntervalSec = setGhostIntervalSec;
    actions.setRosterCompact = setRosterCompact;
    actions.cycleTargetPlayer = cycleTargetPlayer;
    actions.setShowGVision = setShowGVision;
    actions.setShowLabels3d = setShowLabels3d;
    actions.setShowEventLabels = setShowEventLabels;
    actions.setShowEnvironmentFx = setShowEnvironmentFx;
    actions.setTrailStyle = setTrailStyle;
    actions.setShowShipInteriorShell = setShowShipInteriorShell;
    actions.setShipShellMode = setShipShellMode;
    actions.setFovStyle = setFovStyle;
    actions.rotateCameraYawStep = rotateCameraYawStep;
    actions.resetCameraView = resetCameraView;
    actions.setShowBestLapGhost = setShowBestLapGhost;
    actions.setShowFpsHeatmap = setShowFpsHeatmap;
    actions.setTheme = setTheme;
    actions.savePrefs = savePrefs;
    actions.loadPrefs = loadPrefs;
    actions.resetUiPrefs = resetUiPrefs;
    actions.applyUiShellClasses = applyUiShellClasses;
    actions.setUiMode = setUiMode;
    actions.captureCinemaSnapshot = captureCinemaSnapshot;
    actions.restoreCinemaSnapshot = restoreCinemaSnapshot;
    actions.toggleCinemaMode = toggleCinemaMode;
    actions.setHudFieldVisibility = setHudFieldVisibility;
    actions.setPanelVisibility = setPanelVisibility;
    actions.setPreset = setPreset;
    actions.setPlayerHeadTracker = setPlayerHeadTracker;
    actions.setVehiclePanelMode = setVehiclePanelMode;
    actions.setGLoadPanelMode = setGLoadPanelMode;
    actions.setEventFilter = setEventFilter;
    actions.recenterActivePlayer = recenterActivePlayer;
    actions.setFollowTarget = setFollowTarget;
    actions.resolveActiveLens = resolveActiveLens;
    actions.resolveTracksForLens = resolveTracksForLens;
    actions.syncChartTrackUI = syncChartTrackUI;
    actions.syncChartTracksForLens = syncChartTracksForLens;
    actions.setActiveChartTracks = setActiveChartTracks;
    actions.toggleChartTrackChip = toggleChartTrackChip;
    actions.setLensMode = setLensMode;
    actions.syncActiveLens = syncActiveLens;
    actions.syncLensButtonsUI = syncLensButtonsUI;
    actions.syncCameraPillsUI = syncCameraPillsUI;
    actions.setLeftInspectorCollapsed = setLeftInspectorCollapsed;
    actions.updateBreadcrumbUI = updateBreadcrumbUI;
    actions.syncPuSidebarUI = syncPuSidebarUI;
    actions.setCameraMode = setCameraMode;
    actions.setTrailWindowSec = setTrailWindowSec;
    actions.setShipScaleMode = setShipScaleMode;
    actions.setSidebarTab = setSidebarTab;
    actions.fitCamera = fitCamera;
    actions.closeAllPopovers = closeAllPopovers;
  }

  A.attachControls = attachControls;
})(window);
