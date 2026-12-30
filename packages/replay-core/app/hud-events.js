(function (global) {
  'use strict';

  var A = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});

  function attachHudEvents(ctx) {
    var els = ctx.els;
    var state = ctx.state;
    var U = ctx.utils;
    var i18n = ctx.i18n;
    var actions = ctx.actions;
    var rt = ctx.runtime;
    var renderer3d = ctx.renderers.renderer3d;
    var renderer2d = ctx.renderers.renderer2d;
    var charts = ctx.renderers.charts;

    var escapeHtml = U.escapeHtml;
    var fmtNum = U.fmtNum;
    var fmtVec = U.fmtVec;
    var fmtClock = U.fmtClock;
    var clampPctInt = U.clampPctInt;
    var tickToneClass = U.tickToneClass;
    var fmtCompactHp = U.fmtCompactHp;
    var getActivePlayerTrack = U.getActivePlayerTrack;
    var createPlayerTrack = U.createPlayerTrack;
    var getTrackById = U.getTrackById;
    var runtimeErrors = U.runtimeErrors;

    function syncFollowButtonsUI() {
      if (els.chkFollowTarget) els.chkFollowTarget.checked = state.followTarget;
      if (els.btnFollowQuick) {
        if (state.followTarget) els.btnFollowQuick.classList.add('active');
        else els.btnFollowQuick.classList.remove('active');
      }
    }

    function updateLegend() {
      if (state.colorMode === 'team') {
        els.trailLegend.innerHTML =
          '<span class="legend-chip"><i class="legend-dot legend-dot--ally"></i>ALLY (BLU)</span>' +
          '<span class="legend-chip"><i class="legend-dot legend-dot--enemy"></i>ENEMY (RED)</span>' +
          '<span class="legend-chip"><i class="legend-dot legend-dot--neutral"></i>NEU</span>';
      } else if (state.colorMode === 'master_mode') {
        els.trailLegend.innerHTML =
          '<span class="legend-chip"><i class="legend-dot legend-dot--scm"></i>SCM</span>' +
          '<span class="legend-chip"><i class="legend-dot legend-dot--nav"></i>NAV</span>' +
          '<span class="legend-chip"><i class="legend-dot legend-dot--stealth"></i>STEALTH</span>' +
          '<span class="legend-chip"><i class="legend-dot legend-dot--none"></i>NONE / On-Foot</span>';
      } else if (state.colorMode === 'sector') {
        els.trailLegend.innerHTML =
          '<span class="legend-chip"><i class="legend-dot legend-dot--sec-purple"></i>PB Sector</span>' +
          '<span class="legend-chip"><i class="legend-dot legend-dot--sec-green"></i>&lt;0.35s</span>' +
          '<span class="legend-chip"><i class="legend-dot legend-dot--sec-amber"></i>Slower</span>';
      } else if (state.colorMode === 'delta') {
        els.trailLegend.innerHTML =
          '<span>-1.5s</span><span class="legend-grad legend-grad--delta"></span><span>+1.5s</span>';
      } else if (state.colorMode === 'accel') {
        els.trailLegend.innerHTML =
          '<span>Brake</span><span class="legend-grad legend-grad--accel"></span><span>Boost</span>';
      } else if (state.colorMode === 'gload') {
        els.trailLegend.innerHTML =
          '<span>0 G</span><span class="legend-grad legend-grad--gload"></span><span>12 G</span>';
      } else {
        var maxSpd = state.dataset ? state.dataset.maxSpeedMps : 100;
        els.trailLegend.innerHTML =
          '<span>0 m/s</span><span class="legend-grad"></span><span>' + fmtNum(maxSpd, 0) + ' m/s</span>';
      }
    }

    function getActiveShipZBounds() {
      if (!state.dataset) return { hasValues: false, min: -10, max: 10 };
      if (state.filterMode === 'raw' && state.dataset.rawShipZBounds) {
        return state.dataset.rawShipZBounds;
      }
      return state.dataset.shipZBounds || { hasValues: false, min: -10, max: 10 };
    }

    function updateFilterStatsBadge() {
      if (!els.filterStatsBadge) return;
      var fs = state.model && state.model.filterStats ? state.model.filterStats : {
        filterMode: state.filterMode,
        repairedCount: 0,
        predictedCount: 0,
        rejectedCount: 0
      };
      var fr = state.language === 'fr';
      els.filterStatsBadge.classList.remove('raw-mode', 'quality-excellent', 'quality-good', 'quality-partial');
      if (state.filterMode === 'raw') {
        els.filterStatsBadge.textContent = 'RAW · Repaired: 0 · Pred: 0 · Rej: 0';
        els.filterStatsBadge.title = fr ? 'Données brutes non filtrées' : 'Unfiltered raw telemetry coordinates';
        els.filterStatsBadge.classList.add('raw-mode');
      } else {
        var rts = (state.dataset && state.dataset.rtsStats) ? state.dataset.rtsStats : null;
        if (rts) {
          var tierLabel = rts.qualityTier === 'excellent'
            ? (fr ? 'Excellente' : 'Excellent')
            : (rts.qualityTier === 'good' ? (fr ? 'Bonne' : 'Good') : (fr ? 'Partielle' : 'Partial'));
          var srcShort = (rts.physicsSource && rts.physicsSource.indexOf('shipdb:') === 0)
            ? rts.physicsSource.slice(7)
            : (fr ? 'Générique' : 'Generic');
          var rawPct = Math.round(rts.rawMeasuredPct);
          els.filterStatsBadge.textContent = (fr ? 'Qualité: ' : 'Quality: ') + tierLabel +
            ' (' + rawPct + (fr ? '% brut) · RTS [' : '% raw) · RTS [') + srcShort + ']';
          els.filterStatsBadge.title = (fr ? 'Brut: ' : 'Raw: ') + rts.rawMeasuredPct + '% · ' +
            (fr ? 'Réparés: ' : 'Repaired: ') + fs.repairedCount + ' · ' +
            (fr ? 'Prédits: ' : 'Pred: ') + fs.predictedCount + ' · ' +
            (fr ? 'Rejetés: ' : 'Rej: ') + fs.rejectedCount + ' · ' +
            (fr ? 'RTS gatés: ' : 'RTS gated: ') + rts.rtsGatedCount + ' · ' +
            (fr ? 'Calcul: ' : 'Time: ') + rts.elapsedMs + ' ms';
          els.filterStatsBadge.classList.add('quality-' + rts.qualityTier);
        } else {
          els.filterStatsBadge.textContent =
            'Repaired: ' + fs.repairedCount + ' · Pred: ' + fs.predictedCount + ' · Rej: ' + fs.rejectedCount;
          els.filterStatsBadge.title = '';
        }
      }
    }

    function updateStatusBadge() {
      var msgs = [];
      if (renderer3d.isFallback2D && state.viewMode === '3d') {
        msgs.push('WebGL unavailable: using 2D Canvas projection fallback');
      }
      if (state.model) {
        var vc = state.model.bounds.validPointCount;
        if (vc === 0) {
          msgs.push('No spatial points in current filter/frame (' + state.frameName + ') — 10 m default bounds');
        } else if (vc === 1) {
          msgs.push('Single spatial point in ' + state.frameName + ' — 10 m default bounds');
        }
      }
      if (msgs.length > 0) {
        els.spatialStatusBadge.textContent = msgs.join(' | ');
        els.spatialStatusBadge.classList.remove('hidden');
      } else {
        els.spatialStatusBadge.classList.add('hidden');
      }
      updateClockSourceBanner();
    }

    function rebuildModel(refitCamera) {
      if (!state.dataset) {
        state.model = null;
        renderer3d.setModel(null, null, true);
        renderer2d.setModel(null, null, true, null);
        updateFilterStatsBadge();
        updateStatusBadge();
        return;
      }

      var zFilter = state.frameName === 'SHIP_LOCAL' ? { zMin: state.zMin, zMax: state.zMax } : null;
      var skipQt = Boolean(state.frameSelectionMode === 'AUTO' && state.dataset && Array.isArray(state.dataset.puChapters) && state.dataset.puChapters.length > 0);
      var activeTr = getActivePlayerTrack();
      var sharedOrigin = null;
      if (state.players.length >= 2) {
        var refPrefix = String(state.activePlayerId || '') + '|';
        if (global.ScReplayParser.alignTracksToReferenceClock && (!rt._clockAlignedSig || rt._clockAlignedSig.indexOf(refPrefix) !== 0)) {
          global.ScReplayParser.alignTracksToReferenceClock(state.players, state.activePlayerId);
          rt._clockAlignedSig = null;
        }
        var visTracks = actions.getVisibleTracks();
        var ordered = activeTr ? [activeTr].concat(visTracks.filter(function (t) { return t.id !== activeTr.id; })) : visTracks;
        var povScope = actions.getActiveScopeRange ? actions.getActiveScopeRange() : null;
        sharedOrigin = global.ScReplayParser.computeSharedOrigin(ordered, state.frameName, state.filterMode, {
          lifeRange: povScope,
          skipQtPoints: skipQt
        });
        var povScopeStartMs = null, povScopeEndMs = null;
        if (povScope && activeTr && activeTr.dataset && activeTr.dataset.frames && activeTr.dataset.frames.length) {
          var pfArr = activeTr.dataset.frames;
          var pEffS = global.ScReplayParser.getEffectiveTrackOffsetMs ? global.ScReplayParser.getEffectiveTrackOffsetMs(activeTr) : (activeTr.timeOffsetMs || 0);
          var psIdx = Math.max(0, Math.min(pfArr.length - 1, povScope.startIndex));
          var peIdx = Math.max(psIdx, Math.min(pfArr.length - 1, povScope.endIndex));
          povScopeStartMs = pfArr[psIdx].syncTimeMs + pEffS;
          povScopeEndMs = pfArr[peIdx].syncTimeMs + pEffS;
        }
        var primaryTr = activeTr || state.players[0];
        var primaryTc = global.ScReplayParser.getTeamColor(primaryTr.team);
        primaryTr.model = global.ScReplayParser.buildSpatialModel(primaryTr.dataset, state.frameName, {
          filterMode: state.filterMode,
          zMin: state.zMin,
          zMax: state.zMax,
          lifeRange: (activeTr && primaryTr.id === activeTr.id) ? povScope : null,
          skipQtPoints: skipQt,
          colorMode: state.colorMode,
          teamColor: primaryTc.rgba,
          sharedOrigin: sharedOrigin,
          camConv: state.camConvention,
          raceTelemetry: primaryTr.raceTelemetry || state.raceTelemetry || null,
          bookmarks: (activeTr && primaryTr.id === activeTr.id) ? state.bookmarks : []
        });
        if (state.frameName === 'SHIP_LOCAL' && global.ScReplayParser.computeShipLocalCamTransform) {
          primaryTr.model.shipLocalCamBasis = global.ScReplayParser.computeShipLocalCamTransform(primaryTr, state.players, state.camConvention);
        }
        var activeModelOrigin = primaryTr.model.origin || sharedOrigin;
        var activeModelBasis = primaryTr.model.enuBasis || null;
        for (var ti = 0; ti < state.players.length; ti++) {
          var tr = state.players[ti];
          if (tr.id === primaryTr.id) continue;
          var tc = global.ScReplayParser.getTeamColor(tr.team);
          var trScope = null;
          if (povScopeStartMs !== null && tr.dataset && tr.dataset.frames && tr.dataset.frames.length) {
            var tfArr = tr.dataset.frames;
            var tEffS = global.ScReplayParser.getEffectiveTrackOffsetMs ? global.ScReplayParser.getEffectiveTrackOffsetMs(tr) : (tr.timeOffsetMs || 0);
            var loM = 0, hiM = tfArr.length - 1;
            while (loM < hiM) { var midM = (loM + hiM) >> 1; if (tfArr[midM].syncTimeMs + tEffS < povScopeStartMs) loM = midM + 1; else hiM = midM; }
            var loE = loM, hiE = tfArr.length - 1;
            while (loE < hiE) { var midE = (loE + hiE + 1) >> 1; if (tfArr[midE].syncTimeMs + tEffS <= povScopeEndMs) loE = midE; else hiE = midE - 1; }
            trScope = { startIndex: loM, endIndex: Math.max(loM, loE) };
          }
          tr.model = global.ScReplayParser.buildSpatialModel(tr.dataset, state.frameName, {
            filterMode: state.filterMode,
            zMin: state.zMin,
            zMax: state.zMax,
            lifeRange: trScope,
            skipQtPoints: skipQt,
            colorMode: state.colorMode,
            teamColor: tc.rgba,
            sharedOrigin: activeModelOrigin,
            useSharedEnuBasis: true,
            sharedEnuBasis: activeModelBasis,
            camConv: state.camConvention,
            raceTelemetry: tr.raceTelemetry || state.raceTelemetry || null,
            bookmarks: []
          });
          if (state.frameName === 'SHIP_LOCAL' && global.ScReplayParser.computeShipLocalCamTransform) {
            tr.model.shipLocalCamBasis = global.ScReplayParser.computeShipLocalCamTransform(tr, state.players, state.camConvention);
          }
        }
        state.model = primaryTr.model;
      } else {
        state.model = global.ScReplayParser.buildSpatialModel(state.dataset, state.frameName, {
          filterMode: state.filterMode,
          zMin: state.zMin,
          zMax: state.zMax,
          lifeRange: actions.getActiveScopeRange(),
          skipQtPoints: skipQt,
          colorMode: state.colorMode,
          camConv: state.camConvention,
          raceTelemetry: state.raceTelemetry || null,
          bookmarks: state.bookmarks
        });
        if (state.frameName === 'SHIP_LOCAL' && global.ScReplayParser.computeShipLocalCamTransform) {
          state.model.shipLocalCamBasis = global.ScReplayParser.computeShipLocalCamTransform(activeTr || state.dataset, state.players, state.camConvention);
        }
        if (activeTr) activeTr.model = state.model;
      }

      // W2.3 (v0.8.2): Propagate seated teammate ship HIT_SHIELD / HIT_HULL events onto POV SHIP_LOCAL model
      if (state.frameName === 'SHIP_LOCAL' && state.players.length >= 2 && activeTr && state.model && Array.isArray(state.model.derivedMarkers) && state.dataset && Array.isArray(state.dataset.frames) && state.dataset.frames.length) {
        var pFramesSh = state.dataset.frames;
        var pOffSh = global.ScReplayParser.getEffectiveTrackOffsetMs ? global.ScReplayParser.getEffectiveTrackOffsetMs(activeTr) : (activeTr.timeOffsetMs || 0);
        var lastPropShield = -1e9, lastPropHull = -1e9;
        for (var spI = 0; spI < state.players.length; spI++) {
          var mate = state.players[spI];
          if (!mate || mate.id === activeTr.id || mate.visible === false || !mate.dataset) continue;
          var mFrs = mate.dataset.frames || [];
          var mCbt = mate.dataset.combatEventsIndex || [];
          if (!mCbt.length || !mFrs.length) continue;
          var mOffSh = global.ScReplayParser.getEffectiveTrackOffsetMs ? global.ScReplayParser.getEffectiveTrackOffsetMs(mate) : (mate.timeOffsetMs || 0);
          for (var mci = 0; mci < mCbt.length; mci++) {
            var evSh = mCbt[mci];
            if (evSh.category !== 'hit-shield' && evSh.category !== 'hit-hull') continue;
            var mf = mFrs[evSh.frameIndex];
            if (!mf || !mf.actorContext || (mf.actorContext.mode !== 'PILOT' && mf.actorContext.mode !== 'TURRET')) continue;
            var mSz = mf.location && mf.location.ship_zone;
            if (!mSz || !isFinite(mf.syncTimeMs)) continue;
            var mMaster = mf.syncTimeMs + mOffSh;
            var locTarget = mMaster - pOffSh;
            var loP = 0, hiP = pFramesSh.length - 1;
            while (loP < hiP) { var midP = (loP + hiP) >> 1; if (pFramesSh[midP].syncTimeMs < locTarget) loP = midP + 1; else hiP = midP; }
            var pfM = pFramesSh[loP];
            if (!pfM || Math.abs(pfM.syncTimeMs - locTarget) > 500) continue;
            var pSz = pfM.location && pfM.location.ship_zone;
            if (!pSz) continue;
            var sameSh = global.ScReplayParser.areSameShipZone ? global.ScReplayParser.areSameShipZone(pSz, mSz) : (pSz === mSz);
            if (!sameSh) continue;
            var pPosM = state.model.localPositions && state.model.localPositions[loP];
            if (!pPosM) continue;
            if (evSh.category === 'hit-shield' && mMaster - lastPropShield >= 400) {
              lastPropShield = mMaster;
              state.model.derivedMarkers.push({ kind: 'ship-hit-shield', tier: 1, frameIndex: loP, relTimeSec: pfM.relTimeSec, label: 'SHIP SHLD', color: [0.38, 0.74, 0.98, 1.0], hex: '#38bdf8', pos: pPosM, anchored: true });
            } else if (evSh.category === 'hit-hull' && mMaster - lastPropHull >= 400) {
              lastPropHull = mMaster;
              state.model.derivedMarkers.push({ kind: 'ship-hit-hull', tier: 1, frameIndex: loP, relTimeSec: pfM.relTimeSec, label: 'SHIP HULL', color: [0.94, 0.27, 0.27, 1.0], hex: '#ef4444', pos: pPosM, anchored: true });
            }
          }
        }
      }

      renderer3d.setCamConvention(state.camConvention);
      renderer2d.setCamConvention(state.camConvention);
      if (global.ScReplayParser.computeHeadTrackCompensation) {
        for (var hi = 0; hi < state.players.length; hi++) {
          var htr = state.players[hi];
          if (htr.dataset && htr.model) {
            htr.headTrackerComp = global.ScReplayParser.computeHeadTrackCompensation(htr.dataset, htr.model, state.camConvention, htr.shipMetrics);
            htr.headTrackerAutoDetected = Boolean(htr.headTrackerComp && htr.headTrackerComp.autoDetected);
          }
        }
      }
      actions.buildPlayerRosterUI();
      renderer3d.setModel(state.dataset, state.model, Boolean(refitCamera));
      renderer2d.setModel(state.dataset, state.model, Boolean(refitCamera), zFilter);
      if (actions.resolveActiveMapAndTrack) {
        actions.resolveActiveMapAndTrack({ skipRender: true });
      }
      actions.syncMultiTrackRenderState(true, true);
      if (refitCamera && state.players.length >= 2) {
        renderer3d.fitCamera('flight');
        renderer2d.fitCamera('flight');
        renderer2d.render();
      }

      updateFilterStatsBadge();
      updateStatusBadge();
      actions.updatePuChaptersHighlight();
      if (actions.syncPuSidebarUI) actions.syncPuSidebarUI();
      if (actions.syncActiveLens) actions.syncActiveLens(false);
      actions.updatePhaseBanner();
      actions.renderTimelinePhaseCanvas();
      updateLegend();
      if (els.btnFitAll && els.btnFitCamera) {
        var hasPre = Boolean(state.model.flightBounds && state.model.flightBounds.hasPreSpawnJump);
        if (hasPre) {
          els.btnFitAll.classList.remove('hidden');
          els.btnFitCamera.title = state.language === 'fr' ? 'Cadrer la trajectoire de vol (exclut le saut pr\u00e9-spawn)' : 'Fit flight trajectory (excludes pre-spawn jump)';
        } else {
          els.btnFitAll.classList.add('hidden');
          els.btnFitCamera.title = state.language === 'fr' ? 'Cadrer la trajectoire dans la vue' : 'Fit trajectory in view';
        }
      }
      renderActiveViewport();
    }

    function updatePerfGuardPill() {
      var pill = els.perfGuardPill;
      if (!pill) return;
      var active = false;
      var parts = [];
      var fr = state.language === 'fr';
      if (state.viewMode === '3d' && renderer3d && renderer3d.getDiagnostics) {
        var pg = renderer3d.getDiagnostics().perfGuard;
        if (pg && pg.active) {
          active = true;
          if (pg.lodShips > 0) parts.push((fr ? 'Vaisseaux LOD : ' : 'LOD ships: ') + pg.lodShips);
          if (pg.trailStride > 1) parts.push((fr ? 'Tra\u00een\u00e9e \u00d71/' : 'Trail stride 1/') + pg.trailStride);
          if (pg.staticDecimated) parts.push(fr ? 'Trac\u00e9 statique d\u00e9cim\u00e9' : 'Static trail decimated');
          if (pg.cappedLabels > 0) parts.push((fr ? 'Labels masqu\u00e9s : ' : 'Labels capped: ') + pg.cappedLabels);
          if (pg.ribbonSkippedLargeZone) parts.push(fr ? 'Ruban 3D d\u00e9sactiv\u00e9 (grande zone >50 km)' : '3D ribbon skipped (>50 km zone)');
        }
      } else if (state.viewMode === '2d' && renderer2d && renderer2d._lastTrailStride2D > 1) {
        active = true;
        parts.push((fr ? 'Tra\u00een\u00e9e 2D \u00d71/' : '2D trail stride 1/') + renderer2d._lastTrailStride2D);
      }
      var sig = (active ? '1' : '0') + '|' + (fr ? 'fr' : 'en') + '|' + parts.join(',');
      if (rt._lastPerfGuardSig === sig) return;
      rt._lastPerfGuardSig = sig;
      if (!active) {
        pill.classList.add('hidden');
        pill.title = '';
        return;
      }
      pill.classList.remove('hidden');
      pill.textContent = 'Auto-LOD';
      pill.title = (fr ? 'Garde-fous performances actifs : ' : 'Active performance guardrails: ') + parts.join(' \u00b7 ');
    }

    function renderActiveViewport() {
      if (state.viewMode === '3d') {
        renderer3d.setFrameIndex(state.currentIndex);
      } else {
        renderer2d.setFrameIndex(state.currentIndex);
      }
      updatePerfGuardPill();
    }

    function buildSegmentedGaugeHtml(label, ratio01, toneCls, rightText) {
      var valid = (typeof ratio01 === 'number' && isFinite(ratio01));
      var filled = valid ? Math.max(0, Math.min(12, Math.round(ratio01 * 12))) : 0;
      var cells = '';
      for (var s = 0; s < 12; s++) {
        if (!valid) cells += '<span class="seg-cell seg-na"></span>';
        else if (s < filled) cells += '<span class="seg-cell seg-on ' + toneCls + '"></span>';
        else cells += '<span class="seg-cell seg-off"></span>';
      }
      return '<div class="seg-gauge seg-' + filled + '">' +
        '<span class="seg-gauge-lbl">' + escapeHtml(label) + '</span>' +
        '<span class="seg-gauge-bar" aria-hidden="true">' + cells + '</span>' +
        '<span class="seg-gauge-val">' + escapeHtml(rightText) + '</span>' +
      '</div>';
    }

    function buildHudKpiStripHtml(lens, f, eng, anHud, activePos) {
      var mov = f.movement || {};
      var loc = f.location || {};
      var act = f.actor || {};
      var actCtx = f.actorContext || {};
      var spdRaw = mov.grpc_speed_mps !== null ? mov.grpc_speed_mps : mov.ocr_speed_mps;
      var spdVal = spdRaw !== null ? fmtNum(spdRaw, lens === 'fps' ? 1 : 0) : '--';
      var gVal = mov.g_current !== null ? fmtNum(mov.g_current, 1) : '--';
      var aglVal = loc.agl_m !== null ? fmtNum(loc.agl_m, 1) : '--';
      var altVal = (loc.altitude_m !== null && typeof loc.altitude_m === 'number' && isFinite(loc.altitude_m)) ? fmtNum(loc.altitude_m, 0) : '--';
      var hpVal = act.health !== null ? fmtNum(act.health, 0) : '--';
      var bpmVal = act.heart_rate !== null ? fmtNum(act.heart_rate, 0) : '--';
      var kpis;
      if (lens === 'race') {
        var rLbl = 'AGL', rVal = aglVal, rUnit = 'm', rTone = '';
        var rtK = state.raceTelemetry;
        var dtCur = (rtK && Array.isArray(rtK.deltaToBestSec) && typeof rtK.deltaToBestSec[state.currentIndex] === 'number' && isFinite(rtK.deltaToBestSec[state.currentIndex]))
          ? rtK.deltaToBestSec[state.currentIndex] : null;
        if (dtCur !== null) {
          rLbl = '\u0394 BEST';
          rVal = (dtCur >= 0 ? '+' : '') + dtCur.toFixed(2);
          rUnit = 's';
          rTone = dtCur <= 0 ? 'kpi-delta-good' : 'kpi-delta-bad';
        } else if (loc.agl_m === null && altVal !== '--') {
          rLbl = 'ALT';
          rVal = altVal;
          rUnit = 'm';
        }
        kpis = [
          { lbl: 'SPEED', val: spdVal, unit: 'm/s', tone: 'kpi-amber' },
          { lbl: 'ACCEL', val: gVal, unit: 'G', tone: '' },
          { lbl: rLbl, val: rVal, unit: rUnit, tone: rTone }
        ];
      } else if (lens === 'fps') {
        kpis = [
          { lbl: 'HEALTH', val: hpVal, unit: 'HP', tone: actCtx.isDead ? 'kpi-crit' : 'kpi-ok' },
          { lbl: 'HEART RATE', val: bpmVal, unit: 'BPM', tone: '' },
          { lbl: 'SPEED', val: spdVal, unit: 'm/s', tone: '' }
        ];
      } else if (lens === 'ship_interior') {
        var lz = (activePos && typeof activePos.z === 'number' && isFinite(activePos.z))
          ? ((activePos.z >= 0 ? '+' : '') + activePos.z.toFixed(1))
          : '--';
        kpis = [
          { lbl: 'HEALTH', val: hpVal, unit: 'HP', tone: actCtx.isDead ? 'kpi-crit' : 'kpi-ok' },
          { lbl: 'HEART RATE', val: bpmVal, unit: 'BPM', tone: '' },
          { lbl: 'LOCAL Z', val: lz, unit: 'm', tone: 'kpi-amber' }
        ];
      } else if (lens === 'pu_hybrid' && (actCtx.mode === 'FPS' || actCtx.mode === 'EVA')) {
        kpis = [
          { lbl: 'HEALTH', val: hpVal, unit: 'HP', tone: actCtx.isDead ? 'kpi-crit' : 'kpi-ok' },
          { lbl: 'HEART RATE', val: bpmVal, unit: 'BPM', tone: '' },
          { lbl: 'SPEED', val: spdVal, unit: 'm/s', tone: '' }
        ];
      } else if (lens === 'pu_hybrid') {
        var pLbl = 'AGL', pVal = aglVal;
        if (loc.agl_m === null && altVal !== '--') { pLbl = 'ALT'; pVal = altVal; }
        kpis = [
          { lbl: 'SPEED', val: spdVal, unit: 'm/s', tone: 'kpi-amber' },
          { lbl: 'ACCEL', val: gVal, unit: 'G', tone: '' },
          { lbl: pLbl, val: pVal, unit: 'm', tone: '' }
        ];
      } else {
        var thirdLbl = 'AGL';
        var thirdVal = aglVal;
        var thirdUnit = 'm';
        if (eng && typeof eng.rangeM === 'number' && isFinite(eng.rangeM)) {
          thirdLbl = 'RANGE';
          if (eng.rangeM >= 1000) { thirdVal = (eng.rangeM / 1000).toFixed(2); thirdUnit = 'km'; }
          else { thirdVal = String(Math.round(eng.rangeM)); thirdUnit = 'm'; }
        } else if (anHud && anHud.turnRateDegS && anHud.turnRateDegS[state.currentIndex] !== null) {
          thirdLbl = 'TURN';
          thirdVal = fmtNum(anHud.turnRateDegS[state.currentIndex], 0);
          thirdUnit = '\u00B0/s';
        } else if (loc.agl_m === null && altVal !== '--') {
          thirdLbl = 'ALT';
          thirdVal = altVal;
          thirdUnit = 'm';
        }
        kpis = [
          { lbl: 'SPEED', val: spdVal, unit: 'm/s', tone: 'kpi-amber' },
          { lbl: 'ACCEL', val: gVal, unit: 'G', tone: '' },
          { lbl: thirdLbl, val: thirdVal, unit: thirdUnit, tone: '' }
        ];
      }
      var kHtml = '<div class="hud-kpi-strip" data-kpi-lens="' + escapeHtml(lens) + '">';
      for (var i = 0; i < kpis.length; i++) {
        var k = kpis[i];
        kHtml += '<div class="hud-kpi-card">' +
          '<div class="hud-kpi-val ' + k.tone + '">' + escapeHtml(k.val) + '<span class="hud-kpi-unit">' + escapeHtml(k.unit) + '</span></div>' +
          '<div class="hud-kpi-lbl">' + escapeHtml(k.lbl) + '</div>' +
        '</div>';
      }
      kHtml += '</div>';
      return kHtml;
    }

    function updateWatchMiniHud(f, activeLens) {
      if (!els.watchMiniHud || (state.experienceMode || 'watch') !== 'watch' || state.cinemaMode) return;
      var loc = f.location;
      var mov = f.movement;
      var veh = f.vehicle;
      var act = f.actor;
      var activeTrW = getActivePlayerTrack();
      var pNameW = activeTrW ? activeTrW.name : (f.identity && f.identity.player_name ? f.identity.player_name : 'Player');
      var acW = f.actorContext || {};
      var modeW = acW.mode || (veh && veh.name ? 'PILOT' : 'FPS');
      var roleTagW = (modeW === 'PILOT' && veh && veh.name)
        ? String(veh.name).replace(/^(Anvil|Aegis|Drake|RSI|Origin|Crusader|MISC|Argo|Esperia|Mirai)\s+/i, '').slice(0, 14)
        : modeW;
      var spdW = (mov && typeof mov.grpc_speed_mps === 'number' && isFinite(mov.grpc_speed_mps))
        ? mov.grpc_speed_mps
        : ((typeof f.speedMps === 'number' && isFinite(f.speedMps)) ? f.speedMps : null);
      var gW = (mov && typeof mov.g_current === 'number' && isFinite(mov.g_current)) ? mov.g_current : null;
      var shdW = (veh && typeof veh.shield_level === 'number' && isFinite(veh.shield_level)) ? Math.round(veh.shield_level * 100) : null;
      var hulW = (veh && typeof veh.health === 'number' && isFinite(veh.health)) ? Math.round(veh.health * 100) : null;
      var tilesW = '';
      if (activeLens === 'fps' || activeLens === 'ship_interior' || (modeW !== 'PILOT' && modeW !== 'TURRET')) {
        var hpW = (act && typeof act.health === 'number' && isFinite(act.health)) ? Math.round(act.health) : null;
        var bpmW = (act && typeof act.heart_rate === 'number' && isFinite(act.heart_rate)) ? Math.round(act.heart_rate) : null;
        var o2W = (act && typeof act.oxygen === 'number' && isFinite(act.oxygen)) ? Math.round(act.oxygen <= 1.0 ? act.oxygen * 100 : act.oxygen) : null;
        var gravW = (act && typeof act.gravity === 'number' && isFinite(act.gravity)) ? act.gravity : null;
        tilesW =
          '<div class="wmh-cell"><span class="wmh-k">HP</span><span class="wmh-v is-hull">' + (hpW !== null ? hpW + '%' : '--') + '</span></div>' +
          '<div class="wmh-cell"><span class="wmh-k">BPM</span><span class="wmh-v">' + (bpmW !== null ? bpmW : '--') + '</span></div>' +
          '<div class="wmh-cell"><span class="wmh-k">O2</span><span class="wmh-v is-shield">' + (o2W !== null ? o2W + '%' : '--') + '</span></div>' +
          '<div class="wmh-cell"><span class="wmh-k">GRAV</span><span class="wmh-v">' + (gravW !== null ? gravW.toFixed(1) + 'g' : '--') + '</span></div>';
      } else if (activeLens === 'race' && state.raceTelemetry) {
        var rtW = state.raceTelemetry;
        var curLapW = '--';
        if (Array.isArray(rtW.laps)) {
          var compCntW = rtW.completedLapCount || rtW.laps.length;
          for (var lwi = 0; lwi < rtW.laps.length; lwi++) {
            if (state.currentIndex >= rtW.laps[lwi].startIndex && state.currentIndex <= rtW.laps[lwi].endIndex) {
              var lwObj = rtW.laps[lwi];
              curLapW = 'L' + lwObj.lapNumber + '/' + compCntW + (lwObj.isAborted ? '!' : (lwObj.isInvalid ? '*' : ''));
              break;
            }
          }
        }
        var dltArrW = Array.isArray(rtW.deltaToBestSec) ? rtW.deltaToBestSec : null;
        var dltValW = (dltArrW && typeof dltArrW[state.currentIndex] === 'number' && isFinite(dltArrW[state.currentIndex])) ? dltArrW[state.currentIndex] : null;
        var dltW = dltValW !== null ? ((dltValW >= 0 ? '+' : '') + dltValW.toFixed(2) + 's') : '--';
        var dltClsW = dltValW === null ? '' : (dltValW <= -0.05 ? ' is-green' : (dltValW >= 0.05 ? ' is-amber' : ''));
        var secIdxW = (rtW.sectorIndex && typeof rtW.sectorIndex[state.currentIndex] === 'number') ? rtW.sectorIndex[state.currentIndex] : -1;
        var secPerfW = (rtW.sectorPerf && typeof rtW.sectorPerf[state.currentIndex] === 'number') ? rtW.sectorPerf[state.currentIndex] : 0;
        var secTxtW = secIdxW >= 0 ? ('S' + (secIdxW + 1)) : '--';
        var secClsW = secPerfW === 1 ? ' is-purple' : (secPerfW === 2 ? ' is-green' : (secPerfW === 3 ? ' is-amber' : ''));
        var dvValW = (Array.isArray(rtW.speedDeltaMps) && typeof rtW.speedDeltaMps[state.currentIndex] === 'number' && isFinite(rtW.speedDeltaMps[state.currentIndex])) ? rtW.speedDeltaMps[state.currentIndex] : null;
        var dvTxtW = dvValW !== null ? ((dvValW >= 0 ? '+' : '') + Math.round(dvValW)) : '--';
        var dvClsW = dvValW === null ? '' : (dvValW >= 2 ? ' is-green' : (dvValW <= -2 ? ' is-amber' : ''));
        tilesW =
          '<div class="wmh-cell"><span class="wmh-k">SPD</span><span class="wmh-v">' + (spdW !== null ? Math.round(spdW) + 'm/s' : '--') + '</span></div>' +
          '<div class="wmh-cell"><span class="wmh-k">LAP</span><span class="wmh-v is-accent">' + curLapW + '</span></div>' +
          '<div class="wmh-cell"><span class="wmh-k">SEC</span><span class="wmh-v' + secClsW + '">' + secTxtW + '</span></div>' +
          '<div class="wmh-cell"><span class="wmh-k">&Delta;t</span><span class="wmh-v' + dltClsW + '">' + dltW + '</span></div>' +
          '<div class="wmh-cell"><span class="wmh-k">&Delta;V</span><span class="wmh-v' + dvClsW + '">' + dvTxtW + '</span></div>' +
          '<div class="wmh-cell"><span class="wmh-k">G</span><span class="wmh-v">' + (gW !== null ? (gW >= 0 ? '+' : '') + gW.toFixed(1) : '--') + '</span></div>';
      } else {
        var engW = state.lastEngagement;
        var extraTile = (engW && typeof engW.rangeM === 'number' && isFinite(engW.rangeM))
          ? ('<div class="wmh-cell"><span class="wmh-k">TGT</span><span class="wmh-v is-accent">' + (engW.rangeM >= 1000 ? (engW.rangeM / 1000).toFixed(1) + 'km' : Math.round(engW.rangeM) + 'm') + '</span></div>')
          : ('<div class="wmh-cell"><span class="wmh-k">AGL</span><span class="wmh-v">' + ((loc && typeof loc.agl_m === 'number' && isFinite(loc.agl_m)) ? Math.round(loc.agl_m) + 'm' : '--') + '</span></div>');
        tilesW =
          '<div class="wmh-cell"><span class="wmh-k">SPD</span><span class="wmh-v">' + (spdW !== null ? Math.round(spdW) + 'm/s' : '--') + '</span></div>' +
          '<div class="wmh-cell"><span class="wmh-k">G</span><span class="wmh-v' + (gW !== null && Math.abs(gW) >= 5 ? ' is-crit' : '') + '">' + (gW !== null ? (gW >= 0 ? '+' : '') + gW.toFixed(1) : '--') + '</span></div>' +
          '<div class="wmh-cell"><span class="wmh-k">SHD</span><span class="wmh-v is-shield">' + (shdW !== null ? shdW + '%' : '--') + '</span></div>' +
          '<div class="wmh-cell"><span class="wmh-k">HUL</span><span class="wmh-v' + (hulW !== null && hulW < 35 ? ' is-crit' : ' is-hull') + '">' + (hulW !== null ? hulW + '%' : '--') + '</span></div>' +
          extraTile;
      }
      var wHtml = '<div class="wmh-head"><span class="wmh-name">' + escapeHtml(String(pNameW).slice(0, 14)) + '</span><span class="wmh-role">' + escapeHtml(roleTagW) + '</span></div>' +
        '<div class="wmh-grid">' + tilesW + '</div>';
      if (rt._lastWatchHudHtml !== wHtml) {
        rt._lastWatchHudHtml = wHtml;
        els.watchMiniHud.innerHTML = wHtml;
      }
    }

    function updateHud() {
      if (!state.dataset || !state.dataset.frames.length) {
        els.hudContent.innerHTML = '<div class="hud-empty">' + (state.language === 'fr' ? 'Chargez une capture (.jsonl / .apreplay) pour inspecter les frames.' : 'Load a capture (.jsonl / .apreplay) to inspect frames.') + '</div>';
        return;
      }
      var f = state.dataset.frames[state.currentIndex];
      var activeLens = actions.resolveActiveLens ? actions.resolveActiveLens(state, f) : (state.activeLens || 'dogfight');
      if (actions.syncDeckSlicerUI) actions.syncDeckSlicerUI();
      updateWatchMiniHud(f, activeLens);
      if (!state.hudVisible || state.leftInspectorCollapsed || !els.hudInspector ||
          els.hudInspector.classList.contains('panel-hidden') ||
          els.hudInspector.classList.contains('is-collapsed') ||
          (els.appShell && els.appShell.getAttribute('data-left-w') === 'collapsed')) {
        return;
      }
      var loc = f.location;
      var mov = f.movement;
      var veh = f.vehicle;
      var act = f.actor;
      var src = f.source_status;
      var isOcrHybridOnly = Boolean(!src.grpc_connected);
      var activePos = state.filterMode === 'raw'
        ? (f.rawPos ? f.rawPos[state.frameName] : f.pos[state.frameName])
        : (f.cleanPos ? f.cleanPos[state.frameName] : f.pos[state.frameName]);
      var ptStatus = state.filterMode === 'raw'
        ? (activePos ? 'raw' : 'none')
        : (f.pointStatus ? f.pointStatus[state.frameName] : 'none');
      var ptStatusTag = '';
      var ptStatusClass = '';
      if (ptStatus === 'repaired') {
        ptStatusTag = ' [REPAIRED]';
        ptStatusClass = 'repaired';
      } else if (ptStatus === 'predicted') {
        ptStatusTag = ' [PREDICTED]';
        ptStatusClass = 'predicted';
      } else if (ptStatus === 'rejected') {
        ptStatusTag = ' [REJECTED]';
        ptStatusClass = 'warn';
      }
      var fs = state.model && state.model.filterStats ? state.model.filterStats : { repairedCount: 0, predictedCount: 0, rejectedCount: 0 };
      var filterSummaryText = state.filterMode === 'raw'
        ? 'RAW (uncleaned)'
        : ('FILTERED · Rep:' + fs.repairedCount + ' Pred:' + fs.predictedCount + ' Rej:' + fs.rejectedCount);
      var activeLook = (state.filterMode === 'raw') ? f.look : (f.cleanLook || f.look);
      var camVec = global.ScReplayParser.computeCamDirVector(activeLook.cam_dir, state.camConvention);
      var camStatusTag = '';
      if (state.filterMode !== 'raw' && activeLook && activeLook.status === 'interpolated') camStatusTag = ' [INTERP]';
      else if (state.filterMode !== 'raw' && activeLook && activeLook.status === 'held') camStatusTag = ' [HELD]';
      var camLabel = state.filterMode === 'raw' ? 'CamDir raw' : 'CamDir';
      var fovDisp = activeLook.fov_deg !== null ? fmtNum(activeLook.fov_deg, 1) + ' deg' : '70.0 deg (default)';

      var ocrClass = src.ocr_outlier_rejected ? 'warn' : (src.ocr_ok ? 'ok' : 'warn');
      var grpcClass = src.grpc_connected ? 'ok' : 'crit';
      var smHud = state.activeShipMetrics;
      var hullStr = veh.health !== null ? fmtNum(veh.health * 100, 1) + '%' : '--';
      if (veh.health !== null && smHud && smHud.hull && smHud.hull.health > 0) {
        hullStr += ' (' + fmtCompactHp(veh.health * smHud.hull.health) + '/' + fmtCompactHp(smHud.hull.health) + ')';
      }
      var shldStr = veh.shield_level !== null ? fmtNum(veh.shield_level * 100, 1) + '%' : '--';
      if (veh.shield_level !== null && smHud && smHud.shield && smHud.shield.hpTotal > 0) {
        var fTag = smHud.shield.faces ? (' · ' + smHud.shield.faces + 'F') : '';
        shldStr += ' (' + fmtCompactHp(veh.shield_level * smHud.shield.hpTotal) + '/' + fmtCompactHp(smHud.shield.hpTotal) + fTag + ')';
      }

      var html = '';
      html += buildHudKpiStripHtml(activeLens, f, state.lastEngagement, state.activeAnalytics, activePos);

      var actCtxId = f.actorContext || {};
      var idPlayer = (f.identity && f.identity.player_name) ? f.identity.player_name : '--';
      var idRole = actCtxId.isDead ? 'DEAD' : (actCtxId.isTurret ? 'TURRET' : ((actCtxId.inShip || actCtxId.mode === 'PILOT') ? 'PILOT' : (actCtxId.mode || 'ACTOR')));
      var idVeh = veh.name || veh.class_name || '--';
      var rawLoc = loc.current_location || loc.planet || loc.ship_zone || '';
      var isBogusLoc = !rawLoc || /inval[1il]d\s*location|unknown/i.test(String(rawLoc));
      var gmHudId = f.game && f.game.game_mode && global.ScReplayParser && global.ScReplayParser.formatGameModeInfo
        ? global.ScReplayParser.formatGameModeInfo(f.game.game_mode)
        : null;
      var idLoc = (state.uiMode === 'debug' || !isBogusLoc)
        ? (rawLoc || '--')
        : ((gmHudId && gmHudId.label) ? gmHudId.label : '--');
      html += '<div class="hud-identity-block">' +
        '<div class="hud-id-title">' + escapeHtml(idPlayer) + ' <span class="hud-id-badge">[' + escapeHtml(idRole) + ']</span></div>' +
        '<div class="hud-id-sub">' + escapeHtml(idVeh) + '</div>' +
        '<div class="hud-id-loc">' + escapeHtml(idLoc) + '</div>' +
        (isOcrHybridOnly ? '<div class="hud-ocr-pill">OCR Hybrid &middot; gRPC OFF</div>' : '') +
      '</div>';

      if (state.uiMode === 'debug') {
        var dbgRows = [
          ['Frame / Seq', (f.index + 1) + ' / ' + state.dataset.frames.length + ' (#' + f.frame_seq + ')', ''],
          ['Time UTC', f.timestamp_utc || '--', ''],
          ['Trajectory', filterSummaryText, state.filterMode === 'raw' ? 'warn' : 'ok'],
          ['OCR / gRPC', (src.ocr_ok ? 'OK' : 'MISS') + (src.ocr_outlier_rejected ? ' [OUTLIER]' : '') + ' | ' + (src.grpc_connected ? 'gRPC OK' : 'gRPC OFF'), ocrClass],
          ['Player / Shard', (f.identity.player_name || '--') + ' / ' + (f.identity.shard_id || '--'), grpcClass]
        ];
        for (var i = 0; i < dbgRows.length; i++) {
          html += '<div class="hud-row"><span class="hud-k">' + dbgRows[i][0] + '</span><span class="hud-v ' + dbgRows[i][2] + '">' + escapeHtml(dbgRows[i][1]) + '</span></div>';
        }
      }

      if (state.hudFields.position || state.uiMode === 'debug') {
        if (html) html += '<div class="hud-divider"></div>';
        var locRows = [];
        if (state.uiMode === 'debug') {
          locRows.push(['Location', loc.current_location || loc.planet || '--', '']);
          locRows.push(['Alt / AGL (m)', fmtNum(loc.altitude_m, 1) + ' / ' + fmtNum(loc.agl_m, 1), '']);
          locRows.push(['Frame Mode', state.frameSelectionMode === 'AUTO' ? ('AUTO -> ' + state.frameName) : ('MANUAL (' + state.frameName + ')'), state.frameSelectionMode === 'AUTO' ? 'ok' : '']);
          locRows.push(['WorldFrame', (loc.world_frame || 'NONE') + (loc.armistice_zone ? ' [ARMISTICE]' : ''), '']);
          locRows.push(['Ship Zone', loc.ship_zone || '--', '']);
          locRows.push([state.frameName + ' (m)', fmtVec(activePos, 2) + ptStatusTag, ptStatusClass]);
          if (loc.world_pos_raw_m) {
            locRows.push(['Raw OCR (rej)', fmtVec(loc.world_pos_raw_m, 2), 'warn']);
          }
        } else {
          locRows.push(['Alt / AGL (m)', fmtNum(loc.altitude_m, 1) + ' / ' + fmtNum(loc.agl_m, 1), '']);
        }
        for (var j = 0; j < locRows.length; j++) {
          html += '<div class="hud-row"><span class="hud-k">' + locRows[j][0] + '</span><span class="hud-v ' + locRows[j][2] + '">' + escapeHtml(locRows[j][1]) + '</span></div>';
        }
      }

      // Live Race Timing card when Race lens active
      if (activeLens === 'race' && state.raceTelemetry && state.raceTelemetry.laps && state.raceTelemetry.laps.length > 0 && state.uiMode !== 'debug') {
        var rtLive = state.raceTelemetry;
        var curLapObj = null;
        for (var rl = 0; rl < rtLive.laps.length; rl++) {
          if (state.currentIndex >= rtLive.laps[rl].startIndex && state.currentIndex <= rtLive.laps[rl].endIndex) {
            curLapObj = rtLive.laps[rl];
            break;
          }
        }
        if (curLapObj) {
          var sNormCur = (Array.isArray(rtLive.sNorm) && typeof rtLive.sNorm[state.currentIndex] === 'number') ? rtLive.sNorm[state.currentIndex] : null;
          var secF = Array.isArray(rtLive.sectorFracs) ? rtLive.sectorFracs : [1 / 3, 2 / 3];
          var secLbl = sNormCur === null ? '--' : (sNormCur < secF[0] ? 'S1' : (sNormCur < (secF[1] || 0.67) ? 'S2' : 'S3'));
          var rCur = (Array.isArray(rtLive.rollDeg) && typeof rtLive.rollDeg[state.currentIndex] === 'number') ? Math.round(rtLive.rollDeg[state.currentIndex]) + '\u00b0' : '--';
          var dtLive = (Array.isArray(rtLive.deltaToBestSec) && typeof rtLive.deltaToBestSec[state.currentIndex] === 'number')
            ? ((rtLive.deltaToBestSec[state.currentIndex] >= 0 ? '+' : '') + rtLive.deltaToBestSec[state.currentIndex].toFixed(2) + 's')
            : '--';
          html += '<div class="hud-race-live-box">' +
            '<div class="hud-subhead">Live Timing</div>' +
            '<div class="hud-row"><span class="hud-k">Lap / Sector</span><span class="hud-v">' + escapeHtml((curLapObj.isPartial ? 'Run ' : 'Lap ') + curLapObj.lapNumber + ' \u00B7 ' + secLbl) + '</span></div>' +
            '<div class="hud-row"><span class="hud-k">\u0394 Best / Bank</span><span class="hud-v">' + escapeHtml(dtLive + ' | ' + rCur) + '</span></div>' +
            '<div class="hud-row"><span class="hud-k">Boost</span><span class="hud-v">' + escapeHtml(mov.boost_engaged ? ('ON' + (mov.boost_reserves !== null ? ' (' + Math.round(mov.boost_reserves * 100) + '%)' : '')) : (mov.boost_reserves !== null ? Math.round(mov.boost_reserves * 100) + '%' : 'OFF')) + '</span></div>' +
          '</div>';
        }
      }

      var pvHud = state.physicsValidation;
      var activeTrHud = getActivePlayerTrack();
      if (state.hudFields.flight || state.uiMode === 'debug') {
        if (html) html += '<div class="hud-divider"></div>';
        var overSpdTag = (pvHud && pvHud.overspeedFlags && pvHud.overspeedFlags[state.currentIndex]) ? ' [>MAX]' : '';
        var gvHud = (state.dataset.gVision && state.dataset.gVision[state.currentIndex]) ? state.dataset.gVision[state.currentIndex] : null;
        var gvPill = '';
        if (state.showGVision && gvHud && gvHud.state !== 'nominal') {
          gvPill = '<span class="hud-pill ' + gvHud.state + '">' + gvHud.state.toUpperCase() + '</span>';
        }
        var htPill = (activeTrHud && activeTrHud.headTrackerActive) ? '<span class="hud-pill ht">HT</span>' : '';
        var spdDisp = state.uiMode === 'debug'
          ? (fmtNum(mov.grpc_speed_mps, 1) + ' / ' + fmtNum(mov.ocr_speed_mps, 1) + ' m/s' + overSpdTag)
          : (fmtNum(mov.grpc_speed_mps !== null ? mov.grpc_speed_mps : mov.ocr_speed_mps, 0) + ' m/s' + overSpdTag);
        html += '<div class="hud-row"><span class="hud-k">' + (state.uiMode === 'debug' ? 'Speed gRPC / OCR' : 'Speed') + '</span><span class="hud-v ' + (overSpdTag ? 'warn' : '') + '">' + escapeHtml(spdDisp) + '</span></div>';
        html += '<div class="hud-row"><span class="hud-k">G-Load / Flight</span><span class="hud-v">' + escapeHtml(fmtNum(mov.g_current, 2) + ' G | ' + (mov.is_landed ? 'LANDED' : (mov.ifcs_coupled === false ? 'DECOUPLED' : 'FLIGHT')) + (mov.boost_engaged ? ' +BOOST' : '')) + gvPill + htPill + '</span></div>';
        var movRows = [];
        if (state.uiMode === 'debug') {
          movRows.push(['VSpeed / Hdg', fmtNum(mov.vertical_speed_mps, 1) + ' m/s | ' + fmtNum(mov.heading_deg, 1) + ' deg']);
          movRows.push([camLabel, fmtVec(activeLook.cam_dir, 1) + (camVec ? ' [' + camVec.mode + ']' : '') + camStatusTag]);
          movRows.push(['FOV', fovDisp]);
        }
        if (pvHud && pvHud.pitchRatePct && (pvHud.pitchRatePct[state.currentIndex] !== null || pvHud.yawRatePct[state.currentIndex] !== null || pvHud.rollRatePct[state.currentIndex] !== null)) {
          movRows.push(['Turn % (P/Y/R)',
            fmtNum(pvHud.pitchRatePct[state.currentIndex], 0) + '% / ' +
            fmtNum(pvHud.yawRatePct[state.currentIndex], 0) + '% / ' +
            fmtNum(pvHud.rollRatePct[state.currentIndex], 0) + '%']);
        }
        var attHud = (global.ScReplayParser && global.ScReplayParser.computeAttitudeBasis)
          ? global.ScReplayParser.computeAttitudeBasis(activeLook.cam_dir, state.camConvention)
          : null;
        if (attHud && state.uiMode === 'debug') {
          movRows.push(['Attitude (P/R/Y)', fmtNum(attHud.pitchDeg, 1) + ' / ' + fmtNum(attHud.rollDeg, 1) + ' / ' + fmtNum(attHud.yawDeg, 1) + ' deg']);
        }
        var velVecHud = (f.actorContext && f.actorContext.inShip && state.model && state.model.frameName !== 'SHIP_LOCAL' && state.model.velocityVectors)
          ? state.model.velocityVectors[state.currentIndex]
          : null;
        if (velVecHud) {
          var driftStr = '';
          if (camVec) {
            var camModelVec = camVec;
            if (global.ScReplayParser && state.model) {
              var yawHud = global.ScReplayParser.evalPlanetCamYawDeg
                ? global.ScReplayParser.evalPlanetCamYawDeg(state.model, f.relTimeSec)
                : 0.0;
              if (global.ScReplayParser.rotateVecYawDeg) {
                camModelVec = global.ScReplayParser.rotateVecYawDeg(camModelVec, yawHud);
              }
              if (state.model.enuBasis && global.ScReplayParser.rotateVecToEnu) {
                camModelVec = global.ScReplayParser.rotateVecToEnu(camModelVec, state.model.enuBasis);
              }
            }
            var dotDrift = camModelVec.x * velVecHud.x + camModelVec.y * velVecHud.y + camModelVec.z * velVecHud.z;
            if (dotDrift > 1) dotDrift = 1;
            if (dotDrift < -1) dotDrift = -1;
            var driftDeg = Math.acos(dotDrift) * (180.0 / Math.PI);
            driftStr = ' | drift ' + fmtNum(driftDeg, 0) + ' deg';
          }
          movRows.push(['Vel 3D (Ship)', fmtNum(velVecHud.displaySpeedMps, 1) + ' m/s' + driftStr]);
        }
        for (var k = 0; k < movRows.length; k++) {
          var mvClass = (movRows[k][0] === 'Vel 3D (Ship)' && movRows[k][1].indexOf('drift') >= 0) ? 'warn' : '';
          html += '<div class="hud-row"><span class="hud-k">' + movRows[k][0] + '</span><span class="hud-v ' + mvClass + '">' + escapeHtml(movRows[k][1]) + '</span></div>';
        }
      }

      if (state.hudFields.vehicle || state.uiMode === 'debug') {
        if (html) html += '<div class="hud-divider"></div>';
        var actCtxHud = f.actorContext || {};
        var modeHud = actCtxHud.mode || 'FPS';
        var subModeHud = actCtxHud.subMode || modeHud;
        var modeHudLabel = modeHud;
        var modeHudClass = 'ok';
        if (modeHud === 'DEAD') { modeHudLabel = 'DEAD · AWAITING RESPAWN'; modeHudClass = 'crit'; }
        else if (modeHud === 'TURRET') { modeHudLabel = 'TURRET (GUNNER)'; modeHudClass = 'warn'; }
        else if (subModeHud === 'FPS_IN_SHIP') { modeHudLabel = 'FPS · IN SHIP'; modeHudClass = 'ok'; }
        else if (subModeHud === 'FPS_STATION') { modeHudLabel = 'FPS · STATION / HANGAR'; modeHudClass = 'ok'; }
        else if (subModeHud === 'EVA_ZERO_G') { modeHudLabel = 'EVA (ZERO-G)'; modeHudClass = 'repaired'; }
        else if (modeHud === 'FPS') { modeHudLabel = 'FPS (ON FOOT)'; modeHudClass = 'ok'; }
        else if (modeHud === 'EVA') { modeHudLabel = 'EVA'; modeHudClass = 'repaired'; }
        else if (modeHud === 'SEAT') { modeHudLabel = 'SEAT TRANSITION'; modeHudClass = 'warn'; }
        else if (modeHud === 'PILOT') { modeHudLabel = 'PILOT'; modeHudClass = 'predicted'; }

        html += '<div class="hud-subhead">System Status</div>';
        if (activeLens === 'fps' || activeLens === 'ship_interior' || state.uiMode === 'debug') {
          var hpRatio = (act.health !== null && act.health_max !== null && act.health_max > 0) ? (act.health / act.health_max) : (act.health !== null ? act.health / 100 : null);
          html += buildSegmentedGaugeHtml('HP', hpRatio, 'seg-hp', act.health !== null ? (fmtNum(act.health, 0) + (act.health_max !== null ? '/' + fmtNum(act.health_max, 0) : '')) : '--');
        }
        if (activeLens !== 'fps' || state.uiMode === 'debug') {
          var hullGaugeTxt = veh.health !== null ? (fmtNum(veh.health * 100, 0) + '%' + (smHud && smHud.hull && smHud.hull.health > 0 ? (' \u00B7 ' + fmtCompactHp(veh.health * smHud.hull.health) + '/' + fmtCompactHp(smHud.hull.health)) : '')) : '--';
          var shldGaugeTxt = veh.shield_level !== null ? (fmtNum(veh.shield_level * 100, 0) + '%' + (smHud && smHud.shield && smHud.shield.hpTotal > 0 ? (' \u00B7 ' + fmtCompactHp(veh.shield_level * smHud.shield.hpTotal) + '/' + fmtCompactHp(smHud.shield.hpTotal)) : '')) : '--';
          html += buildSegmentedGaugeHtml('HULL', veh.health, 'seg-hull', hullGaugeTxt);
          html += buildSegmentedGaugeHtml('SHLD', veh.shield_level, 'seg-shield', shldGaugeTxt);
        }

        var vehRows = [];
        if (state.uiMode === 'debug') {
          vehRows = [
            ['Context / Mode', modeHudLabel, modeHudClass],
            ['Vehicle', veh.name || veh.class_name || '--', ''],
            ['Mode / QT', f.masterModeKey + ' | ' + (veh.qt_state ? veh.qt_state.replace('QUANTUM_TRAVEL_STATE_', '') : '--'), ''],
            ['Hull / Shield', hullStr + ' / ' + shldStr, ''],
            ['Actor / Role', (act.locomotion ? act.locomotion.replace('ACTOR_LOCOMOTION_STATE_', '') : '--') + ' | ' + (act.crew_role ? act.crew_role.replace('ACTOR_CREW_ROLE_', '') : '--'), ''],
            ['HP / Heart Rate', fmtNum(act.health, 0) + ' | ' + fmtNum(act.heart_rate, 0) + ' bpm', actCtxHud.isDead ? 'crit' : '']
          ];
        } else if (activeLens === 'fps') {
          if (act.locomotion) vehRows.push(['Posture', String(act.locomotion).replace('ACTOR_LOCOMOTION_STATE_', ''), '']);
        }
        if (actCtxHud.isTurret && act.seat_name) {
          vehRows.push(['Turret Seat', String(act.seat_name).replace(/_\d+$/, ''), 'warn']);
        }
        for (var m = 0; m < vehRows.length; m++) {
          html += '<div class="hud-row"><span class="hud-k">' + vehRows[m][0] + '</span><span class="hud-v ' + vehRows[m][2] + '">' + escapeHtml(vehRows[m][1]) + '</span></div>';
        }
      }

      var gmHud = f.game || null;
      var envCtxHud = f.actorContext || {};
      var hasFrameEnv = Boolean(
        (gmHud && gmHud.game_mode) ||
        loc.jurisdiction ||
        loc.local_container_zone ||
        act.gravity !== null ||
        act.pressure !== null ||
        act.oxygen !== null ||
        act.health_max !== null ||
        veh.doors_open ||
        veh.gravity_generators !== null ||
        veh.life_support !== null
      );
      var sensorsHtml = '';
      var showEnvBlock = (state.hudFields.env || state.uiMode === 'debug') && hasFrameEnv && (state.uiMode === 'debug' || activeLens !== 'race');
      if (showEnvBlock) {
        if (sensorsHtml) sensorsHtml += '<div class="hud-divider"></div>';
        var gmInfoHud = (gmHud && gmHud.game_mode && global.ScReplayParser && global.ScReplayParser.formatGameModeInfo)
          ? global.ScReplayParser.formatGameModeInfo(gmHud.game_mode)
          : null;
        if (gmInfoHud && gmInfoHud.raw) {
          sensorsHtml += '<div class="hud-row"><span class="hud-k">Game Mode</span><span class="hud-v">' + escapeHtml(gmInfoHud.label) + '</span></div>';
        }
        if (loc.jurisdiction || loc.local_container_zone) {
          var jurContStr = (loc.jurisdiction || '--') + (loc.local_container_zone ? (' · ' + loc.local_container_zone) : '');
          sensorsHtml += '<div class="hud-row"><span class="hud-k">Jurisdiction</span><span class="hud-v">' + escapeHtml(jurContStr) + '</span></div>';
        }
        if (act.gravity !== null || act.pressure !== null || act.oxygen !== null) {
          var o2PctHud = act.oxygen !== null
            ? ((window.ScReplayParser && ScReplayParser.normalizeOxygenPct) ? ScReplayParser.normalizeOxygenPct(act.oxygen) : ((act.oxygen >= 0 && act.oxygen <= 1.01) ? act.oxygen * 100 : act.oxygen))
            : null;
          var envStr = (act.gravity !== null ? fmtNum(act.gravity, 2) + 'g' : '--') +
            ' · ' + (act.pressure !== null ? fmtNum(act.pressure, 2) + ' atm' : '--') +
            (o2PctHud !== null ? (' · O2 ' + fmtNum(o2PctHud, 0) + '%') : '');
          var envPills = '';
          if (envCtxHud.isZeroG) envPills += '<span class="hud-pill zerog">ZERO-G</span>';
          if (envCtxHud.isVacuum) envPills += '<span class="hud-pill vacuum">VACUUM</span>';
          if (envCtxHud.isLowO2) envPills += '<span class="hud-pill lowo2">LOW O2</span>';
          sensorsHtml += '<div class="hud-row"><span class="hud-k">Gravity / Atmo</span><span class="hud-v">' + escapeHtml(envStr) + envPills + '</span></div>';
        }
        if (act.health !== null || act.health_max !== null || act.heart_rate !== null) {
          var hpStr = act.health !== null
            ? (fmtNum(act.health, 0) + (act.health_max !== null ? '/' + fmtNum(act.health_max, 0) : ''))
            : '--';
          sensorsHtml += '<div class="hud-row"><span class="hud-k">Actor HP / BPM</span><span class="hud-v' + (envCtxHud.isDead ? ' crit' : '') + '">' + escapeHtml(hpStr + ' | ' + fmtNum(act.heart_rate, 0) + ' bpm') + '</span></div>';
        }
        if (veh.doors_open || veh.gravity_generators !== null || veh.life_support !== null) {
          var shipSysStr = (veh.doors_open ? veh.doors_open.replace('DOOR_OPEN_STATE_', '') : '--') +
            ' | GG:' + (veh.gravity_generators === null ? '--' : (veh.gravity_generators ? 'ON' : 'OFF')) +
            ' | LS:' + (veh.life_support === null ? '--' : (veh.life_support ? 'ON' : 'OFF'));
          sensorsHtml += '<div class="hud-row"><span class="hud-k">Ship Systems</span><span class="hud-v">' + escapeHtml(shipSysStr) + '</span></div>';
        }
      }

      var cbt = f.combat || null;
      var hasActiveRaceWarn = Boolean(cbt && ((cbt.ann_hit && cbt.ann_hit !== 'NOM') || (cbt.ann_misl && cbt.ann_misl !== 'NOM')));
      var showCombatBlock = (state.hudFields.combat || state.uiMode === 'debug') && (cbt || mov.boost_engaged === true) && (state.uiMode === 'debug' || (activeLens !== 'race' && activeLens !== 'fps') || hasActiveRaceWarn);
      if (showCombatBlock) {
        if (sensorsHtml) sensorsHtml += '<div class="hud-divider"></div>';
        if (cbt) {
          var flCapHud = (smHud && smHud.countermeasures && smHud.countermeasures.flareCapacity > 0) ? smHud.countermeasures.flareCapacity : null;
          var nsCapHud = (smHud && smHud.countermeasures && smHud.countermeasures.noiseCapacity > 0) ? smHud.countermeasures.noiseCapacity : null;
          var flPart = cbt.decoy_count !== null ? String(cbt.decoy_count) : '--';
          if (cbt.decoy_count !== null && flCapHud) {
            flPart += '/' + flCapHud + ' (' + Math.round((cbt.decoy_count / flCapHud) * 100) + '%)';
            if (smHud.countermeasures.flareLaunchers) flPart += ' [' + smHud.countermeasures.flareLaunchers + 'L]';
          }
          var nsPart = cbt.noise_count !== null ? String(cbt.noise_count) : '--';
          if (cbt.noise_count !== null && nsCapHud) {
            nsPart += '/' + nsCapHud + ' (' + Math.round((cbt.noise_count / nsCapHud) * 100) + '%)';
            if (smHud.countermeasures.noiseLaunchers) nsPart += ' [' + smHud.countermeasures.noiseLaunchers + 'L]';
          }
          var cmStr = flPart + ' / ' + nsPart;
          var wpnStr = (cbt.weapons_total !== null) ? ((cbt.weapons_ready !== null ? cbt.weapons_ready : 0) + '/' + cbt.weapons_total) : '--';
          var boostStr = mov.boost_engaged ? ('ON (' + (mov.boost_reserves !== null ? fmtNum(mov.boost_reserves * 100, 0) + '%' : '--') + ')') : (mov.boost_reserves !== null ? fmtNum(mov.boost_reserves * 100, 0) + '%' : '--');
          sensorsHtml += '<div class="hud-row"><span class="hud-k">Decoy / Noise</span><span class="hud-v">' + escapeHtml(cmStr) + '</span></div>';
          sensorsHtml += '<div class="hud-row"><span class="hud-k">Weapons / Boost</span><span class="hud-v">' + escapeHtml(wpnStr + ' | ' + boostStr) + '</span></div>';
          var annPairs = [
            ['HIT', cbt.ann_hit],
            ['MISL', cbt.ann_misl],
            ['RADR', cbt.ann_radr],
            ['PROX', cbt.ann_prox],
            ['SHLD', cbt.ann_shld],
            ['WPN', cbt.ann_wpn],
            ['THR', cbt.ann_thr]
          ];
          var pillHtml = '';
          for (var ap = 0; ap < annPairs.length; ap++) {
            var lbl = annPairs[ap][0];
            var st = annPairs[ap][1];
            var cls = '';
            if (st === 'MAJ_F' || (lbl === 'HIT' && (st === 'MAJ' || st === 'MIN_F' || st === 'MIN'))) cls = 'crit';
            else if (st === 'MAJ' || st === 'MIN_F' || st === 'MIN') cls = 'warn';
            else if (st === 'NOM') cls = 'ok';
            pillHtml += '<span class="ann-pill ' + cls + '" title="' + escapeHtml(lbl + ': ' + (st || '--')) + '">' + lbl + '</span>';
          }
          sensorsHtml += '<div class="hud-ann-row">' + pillHtml + '</div>';
        } else if (mov.boost_engaged === true) {
          sensorsHtml += '<div class="hud-row"><span class="hud-k">Boost</span><span class="hud-v warn">ACTIVE</span></div>';
        }
      }
      if (sensorsHtml) {
        if (isOcrHybridOnly && state.uiMode !== 'debug') {
          html += '<details class="hud-collapsible"><summary class="hud-collapsible-sum">Sensors &amp; Avionics (N/A in OCR Hybrid)</summary><div class="hud-collapsible-body">' + sensorsHtml + '</div></details>';
        } else {
          if (html) html += '<div class="hud-divider"></div>';
          html += sensorsHtml;
        }
      } else if (isOcrHybridOnly && state.uiMode !== 'debug') {
        html += '<details class="hud-collapsible"><summary class="hud-collapsible-sum">Sensors &amp; Avionics (N/A in OCR Hybrid)</summary><div class="hud-collapsible-body"><div class="hud-row"><span class="hud-k">gRPC Sensors</span><span class="hud-v">--</span></div></div></details>';
      }

      if ((state.hudFields.analytics || state.uiMode === 'debug') && state.activeAnalytics) {
        var anHud = state.activeAnalytics;
        var trVal = anHud.turnRateDegS ? anHud.turnRateDegS[state.currentIndex] : null;
        var radVal = anHud.turnRadiusM ? anHud.turnRadiusM[state.currentIndex] : null;
        var drVal = anHud.aoaDriftDeg ? anHud.aoaDriftDeg[state.currentIndex] : null;
        if (trVal !== null || drVal !== null) {
          if (html) html += '<div class="hud-divider"></div>';
          var trDisp = (trVal !== null ? fmtNum(trVal, 1) + ' \u00b0/s' : '--') + ' | ' + (radVal !== null ? fmtNum(radVal, 0) + ' m' : '--');
          html += '<div class="hud-row"><span class="hud-k">Turn Rate / Rad</span><span class="hud-v">' + escapeHtml(trDisp) + '</span></div>';
          if (drVal !== null) {
            html += '<div class="hud-row"><span class="hud-k">AoA / Drift</span><span class="hud-v">' + escapeHtml(fmtNum(drVal, 1) + ' deg') + '</span></div>';
          }
        }
      }

      if ((state.hudFields.engagement || state.uiMode === 'debug') && state.lastEngagement && state.players.length >= 2) {
        var eng = state.lastEngagement;
        var tgtTr = state.targetPlayerId ? getTrackById(state.targetPlayerId) : null;
        var engTitle = 'Engagement vs ' + (tgtTr ? tgtTr.name : 'Target');
        var rngStr = eng.rangeM >= 1000 ? ((eng.rangeM / 1000).toFixed(2) + ' km') : (Math.round(eng.rangeM) + ' m');
        var cloStr = (typeof eng.closureMps === 'number' && isFinite(eng.closureMps))
          ? ((eng.closureMps >= 0 ? '+' : '') + eng.closureMps.toFixed(1) + ' m/s')
          : '--';
        var pOffStr = (typeof eng.povOffBoresightDeg === 'number' && isFinite(eng.povOffBoresightDeg)) ? (eng.povOffBoresightDeg.toFixed(1) + ' deg') : '--';
        var tOffStr = (typeof eng.targetOffBoresightDeg === 'number' && isFinite(eng.targetOffBoresightDeg)) ? (eng.targetOffBoresightDeg.toFixed(1) + ' deg') : '--';
        var aspStr = (typeof eng.aspectDeg === 'number' && isFinite(eng.aspectDeg)) ? (eng.aspectDeg.toFixed(0) + '\u00b0') : '--';
        var tacState = eng.tacticalState || 'NEUTRAL';
        var tacCls = tacState === 'OFFENSIVE' ? 'ok' : (tacState === 'DEFENSIVE' ? 'crit' : '');
        var tgtFrameHud = (tgtTr && tgtTr.dataset && tgtTr.dataset.frames && tgtTr.dataset.frames.length)
          ? tgtTr.dataset.frames[Math.min(tgtTr.dataset.frames.length - 1, Math.max(0, state.currentIndex))]
          : null;
        var tgtVehHud = (tgtFrameHud && tgtFrameHud.vehicle) ? tgtFrameHud.vehicle : null;
        var duelCompareHtml =
          '<div class="duel-compare-grid">' +
            '<div class="duel-compare-col">' +
              '<div class="duel-compare-name pov">' + escapeHtml(idPlayer) + '</div>' +
              buildSegmentedGaugeHtml('H', veh.health, 'seg-pov', veh.health !== null ? fmtNum(veh.health * 100, 0) + '%' : '--') +
              buildSegmentedGaugeHtml('S', veh.shield_level, 'seg-shield', veh.shield_level !== null ? fmtNum(veh.shield_level * 100, 0) + '%' : '--') +
            '</div>' +
            '<div class="duel-compare-col">' +
              '<div class="duel-compare-name tgt">' + escapeHtml(tgtTr ? tgtTr.name : 'Target') + '</div>' +
              buildSegmentedGaugeHtml('H', tgtVehHud ? tgtVehHud.health : null, 'seg-target', (tgtVehHud && tgtVehHud.health !== null) ? fmtNum(tgtVehHud.health * 100, 0) + '%' : '--') +
              buildSegmentedGaugeHtml('S', tgtVehHud ? tgtVehHud.shield_level : null, 'seg-shield', (tgtVehHud && tgtVehHud.shield_level !== null) ? fmtNum(tgtVehHud.shield_level * 100, 0) + '%' : '--') +
            '</div>' +
          '</div>';
        html += '<div class="hud-engagement-box">' +
          '<div class="hud-engagement-title">' + escapeHtml(engTitle) + '</div>' +
          duelCompareHtml +
          '<div class="hud-row"><span class="hud-k">Range / Closure</span><span class="hud-v warn">' + escapeHtml(rngStr + ' | ' + cloStr) + '</span></div>' +
          '<div class="hud-row"><span class="hud-k">Off-Bore / Aspect</span><span class="hud-v">' + escapeHtml(pOffStr + ' / ' + tOffStr + ' · ' + aspStr) + '</span></div>' +
          '<div class="hud-row"><span class="hud-k">Tactical</span><span class="hud-v ' + tacCls + '">' + escapeHtml(tacState) + '</span></div>' +
          '<div class="hud-row"><span class="hud-k">&Delta;V / &Delta;Alt</span><span class="hud-v">' + escapeHtml(fmtNum(eng.deltaSpeedMps, 1) + ' m/s | ' + fmtNum(eng.deltaAltM, 1) + ' m') + '</span></div>' +
        '</div>';
      }

      els.hudContent.innerHTML = html || '<div class="hud-empty">All HUD sections hidden (open HUD menu to enable).</div>';
    }

    function updateTimelineUI() {
      var n = state.dataset ? state.dataset.frames.length : 0;
      els.scrubSlider.max = n > 0 ? String(n - 1) : '0';
      els.scrubSlider.value = String(state.currentIndex);

      if (n === 0) {
        els.timeReadout.textContent = '0 / 0 · 00:00.0';
        if (els.topClockReadout) els.topClockReadout.textContent = '00:00.0';
        return;
      }
      var curF = state.dataset.frames[state.currentIndex];
      var totalSec = state.dataset.frames[n - 1].relTimeSec;
      els.timeReadout.textContent =
        (state.currentIndex + 1) + ' / ' + n + ' · ' +
        fmtClock(curF.relTimeSec) + ' / ' + fmtClock(totalSec);
      if (els.topClockReadout) {
        els.topClockReadout.textContent = fmtClock(curF.relTimeSec) + ' / ' + fmtClock(totalSec);
      }
      if (actions.updatePhaseRibbonPlayhead) actions.updatePhaseRibbonPlayhead();

      // Highlight matching event items in sidebar in O(1) (+ gentle auto-scroll when enabled)
      var prevActive = Array.isArray(rt.activeEventItems) ? rt.activeEventItems : [];
      for (var pi = 0; pi < prevActive.length; pi++) {
        if (prevActive[pi] && prevActive[pi].classList) prevActive[pi].classList.remove('active');
      }
      var nextActive = (rt.eventItemsByFrame && rt.eventItemsByFrame[state.currentIndex]) ? rt.eventItemsByFrame[state.currentIndex] : [];
      var firstActiveEl = null;
      for (var i = 0; i < nextActive.length; i++) {
        nextActive[i].classList.add('active');
        if (!firstActiveEl) firstActiveEl = nextActive[i];
      }
      rt.activeEventItems = nextActive;
      if (firstActiveEl && state.battlelogFollow && state.playing && typeof firstActiveEl.scrollIntoView === 'function') {
        try { firstActiveEl.scrollIntoView({ block: 'nearest' }); } catch (e) {}
      }
    }

    function formatHumanEventLabel(ev) {
      var fr = state.language === 'fr';
      if (ev.source === 'combat') return ev.shortType;
      var s = String(ev.shortType || '').toUpperCase();
      if (s.indexOf('ACTOR_DEAD') >= 0) return fr ? 'Mort' : 'Dead';
      if (s.indexOf('ACTOR_DOWNED') >= 0) return fr ? '\u00c0 terre' : 'Downed';
      if (s.indexOf('ACTOR_LEAVE_SEAT') >= 0) return fr ? 'Sortie si\u00e8ge' : 'Leave Seat';
      if (s.indexOf('ACTOR_ENTER_SEAT') >= 0) return fr ? 'Entr\u00e9e si\u00e8ge' : 'Enter Seat';
      if (s.indexOf('ACTOR_RESPAWN') >= 0) return 'Respawn';
      if (s.indexOf('BOOKMARK') >= 0) return fr ? 'Signet' : 'Bookmark';
      return ev.shortType;
    }

    function getTickSeverityClass(ev) {
      var cat = ev.category || '';
      if (cat === 'dead' || cat === 'hit-hull' || cat === 'missile-incoming') return 'tick-crit';
      if (cat === 'prox' || cat === 'radar-lock' || cat === 'op-mode') return 'tick-low';
      return 'tick-med';
    }

    function buildEventUI() {
      var actorEvents = state.dataset ? (state.dataset.eventsIndex || []) : [];
      var combatEvents = state.dataset ? (state.dataset.combatEventsIndex || []) : [];
      var lifeScopeRange = (state.activeLifeIndex !== null && state.dataset && Array.isArray(state.dataset.lives) && state.dataset.lives[state.activeLifeIndex])
        ? state.dataset.lives[state.activeLifeIndex]
        : null;
      var cStats = state.dataset && state.dataset.combatStats ? state.dataset.combatStats : null;
      if (lifeScopeRange && cStats) {
        cStats = { decoys: 0, noise: 0, hitsShield: 0, hitsHull: 0, missileLocks: 0, missileIncoming: 0, radarLocks: 0, proximityAlerts: 0, opModeChanges: 0, total: 0 };
        for (var lci = 0; lci < combatEvents.length; lci++) {
          var lce = combatEvents[lci];
          if (lce.frameIndex < lifeScopeRange.startIndex || lce.frameIndex > lifeScopeRange.endIndex) continue;
          cStats.total++;
          if (lce.category === 'decoy') cStats.decoys++;
          else if (lce.category === 'noise') cStats.noise++;
          else if (lce.category === 'hit-shield') cStats.hitsShield++;
          else if (lce.category === 'hit-hull') cStats.hitsHull++;
          else if (lce.category === 'missile-lock') cStats.missileLocks++;
          else if (lce.category === 'missile-incoming') cStats.missileIncoming++;
          else if (lce.category === 'radar-lock') cStats.radarLocks++;
          else if (lce.category === 'prox') cStats.proximityAlerts++;
          else if (lce.category === 'op-mode') cStats.opModeChanges++;
        }
      }

      if (els.battlelogSummary) {
        if (cStats && cStats.total > 0) {
          var isQuietSolo = (state.players.length <= 1 && (state.activeLens === 'race' || state.activeLens === 'fps'));
          var flCapBl = (state.activeShipMetrics && state.activeShipMetrics.countermeasures && state.activeShipMetrics.countermeasures.flareCapacity > 0)
            ? ('/' + state.activeShipMetrics.countermeasures.flareCapacity) : '';
          var nsCapBl = (state.activeShipMetrics && state.activeShipMetrics.countermeasures && state.activeShipMetrics.countermeasures.noiseCapacity > 0)
            ? ('/' + state.activeShipMetrics.countermeasures.noiseCapacity) : '';
          var hitTot = cStats.hitsShield + cStats.hitsHull;
          var mislTot = cStats.missileLocks + cStats.missileIncoming;
          var chips = [
            { key: 'decoy', label: 'DECOY', val: cStats.decoys, text: cStats.decoys + flCapBl },
            { key: 'noise', label: 'NOISE', val: cStats.noise, text: cStats.noise + nsCapBl },
            { key: 'hit', label: 'HITS', val: hitTot, text: String(hitTot) },
            { key: 'misl', label: 'MISL', val: mislTot, text: String(mislTot) }
          ];
          var chipHtml = '';
          for (var chI = 0; chI < chips.length; chI++) {
            var ch = chips[chI];
            if (isQuietSolo && ch.val === 0) continue;
            var actCls = (state.battlelogSubFilter === ch.key) ? ' is-active' : '';
            chipHtml += '<button type="button" class="bl-chip ' + ch.key + actCls + '" data-bl-sub="' + ch.key + '" title="Filter by ' + ch.label + '"><span>' + ch.label + '</span><strong>' + ch.text + '</strong></button>';
          }
          if (chipHtml) {
            els.battlelogSummary.classList.remove('hidden');
            els.battlelogSummary.innerHTML = chipHtml;
            var cBtns = els.battlelogSummary.querySelectorAll('.bl-chip[data-bl-sub]');
            for (var cbi = 0; cbi < cBtns.length; cbi++) {
              cBtns[cbi].addEventListener('click', function () {
                var sk = this.getAttribute('data-bl-sub');
                state.battlelogSubFilter = (state.battlelogSubFilter === sk) ? null : sk;
                buildEventUI();
              });
            }
          } else {
            els.battlelogSummary.classList.add('hidden');
            els.battlelogSummary.innerHTML = '';
          }
        } else {
          els.battlelogSummary.classList.add('hidden');
          els.battlelogSummary.innerHTML = '';
        }
      }

      var isMultiBl = state.players.length >= 2;
      var combined = [];
      function passesSubFilter(ev) {
        var sf = state.battlelogSubFilter;
        if (!sf) return true;
        if (sf === 'decoy') return ev.category === 'decoy';
        if (sf === 'noise') return ev.category === 'noise';
        if (sf === 'hit') return ev.category === 'hit-shield' || ev.category === 'hit-hull';
        if (sf === 'misl') return ev.category === 'missile-lock' || ev.category === 'missile-incoming';
        return true;
      }
      if (isMultiBl && global.ScReplayParser.mergeMultiPlayerEvents) {
        var merged = global.ScReplayParser.mergeMultiPlayerEvents(state.players, state.battlelogScope, state.activePlayerId);
        for (var mi = 0; mi < merged.length; mi++) {
          var mev = merged[mi];
          if (lifeScopeRange && mev.playerId === state.activePlayerId && (mev.frameIndex < lifeScopeRange.startIndex || mev.frameIndex > lifeScopeRange.endIndex)) continue;
          if (state.eventFilter === 'actor' && mev.source !== 'actor') continue;
          if (state.eventFilter === 'combat' && mev.source !== 'combat') continue;
          if (state.battlelogHideProx && mev.category === 'prox') continue;
          if (!passesSubFilter(mev)) continue;
          combined.push(mev);
        }
      } else {
        if (state.eventFilter === 'all' || state.eventFilter === 'actor') {
          for (var ai = 0; ai < actorEvents.length; ai++) {
            if (lifeScopeRange && (actorEvents[ai].frameIndex < lifeScopeRange.startIndex || actorEvents[ai].frameIndex > lifeScopeRange.endIndex)) continue;
            if (!passesSubFilter(actorEvents[ai])) continue;
            combined.push(actorEvents[ai]);
          }
        }
        if (state.eventFilter === 'all' || state.eventFilter === 'combat') {
          for (var ci = 0; ci < combatEvents.length; ci++) {
            if (lifeScopeRange && (combatEvents[ci].frameIndex < lifeScopeRange.startIndex || combatEvents[ci].frameIndex > lifeScopeRange.endIndex)) continue;
            if (state.battlelogHideProx && combatEvents[ci].category === 'prox') continue;
            if (!passesSubFilter(combatEvents[ci])) continue;
            combined.push(combatEvents[ci]);
          }
        }
        combined.sort(function (a, b) {
          if (a.frameIndex !== b.frameIndex) return a.frameIndex - b.frameIndex;
          return a.source === b.source ? (a.eventIndex - b.eventIndex) : (a.source === 'actor' ? -1 : 1);
        });
      }

      // Inject user bookmarks into Battlelog + timeline ticks
      if (state.eventFilter === 'all' && Array.isArray(state.bookmarks) && state.bookmarks.length) {
        for (var bmi = 0; bmi < state.bookmarks.length; bmi++) {
          var bmk = state.bookmarks[bmi];
          if (!bmk || typeof bmk.frameIndex !== 'number') continue;
          if (lifeScopeRange && (bmk.frameIndex < lifeScopeRange.startIndex || bmk.frameIndex > lifeScopeRange.endIndex)) continue;
          combined.push({
            eventIndex: -1 - bmi,
            frameIndex: bmk.frameIndex,
            relTimeSec: bmk.relTimeSec || 0,
            shortType: 'BOOKMARK',
            rawType: bmk.label || 'Bookmark',
            category: 'bookmark',
            source: 'bookmark',
            label: bmk.label || ('Bookmark ' + (bmi + 1))
          });
        }
        combined.sort(function (a, b) { return a.frameIndex - b.frameIndex; });
      }

      els.eventCountBadge.textContent = String(combined.length);
      els.eventTicksBar.innerHTML = '';
      rt.eventItemCache = [];
      rt.activeEventItems = [];
      rt.eventItemsByFrame = Object.create(null);

      if (!combined.length) {
        els.eventList.innerHTML = '<div class="event-empty">' +
          (state.eventFilter === 'combat' ? 'No combat events in capture.' : 'No events in capture.') +
          '</div>';
        return;
      }

      var n = state.dataset.frames.length;
      var tFirstMs = n > 0 ? state.dataset.frames[0].syncTimeMs : 0;
      var tSpanMs = n > 1 ? Math.max(1, state.dataset.frames[n - 1].syncTimeMs - tFirstMs) : 1;
      var activeTrOff = (getActivePlayerTrack() && global.ScReplayParser.getEffectiveTrackOffsetMs)
        ? global.ScReplayParser.getEffectiveTrackOffsetMs(getActivePlayerTrack())
        : ((getActivePlayerTrack() && getActivePlayerTrack().timeOffsetMs) ? getActivePlayerTrack().timeOffsetMs : 0);
      var ticksHtml = '';
      // Bookmarks & key markers are now rendered crisply on #bookmarkRailCanvas and #timelinePhaseCanvas (always visible regardless of Battlelog filter).
      if (actions.renderBookmarkRail) actions.renderBookmarkRail();
      if (actions.renderTimelinePhaseCanvas) actions.renderTimelinePhaseCanvas();
      if (actions.syncTimelineBookmarkControls) actions.syncTimelineBookmarkControls();

      // Group consecutive >=3 minor spam alerts (prox / radar-lock / op-mode) within 15s
      var displayEntries = [];
      var minorCats = { 'prox': 1, 'radar-lock': 1, 'op-mode': 1 };
      if (state.battlelogGroupSpam && state.uiMode !== 'debug') {
        var idxG = 0;
        while (idxG < combined.length) {
          var firstEv = combined[idxG];
          if (minorCats[firstEv.category] && (!isMultiBl || !firstEv.playerId)) {
            var endG = idxG;
            while (endG + 1 < combined.length) {
              var nextEv = combined[endG + 1];
              if (nextEv.category === firstEv.category && (nextEv.relTimeSec - combined[endG].relTimeSec) <= 15.0) {
                endG++;
              } else break;
            }
            var runLen = endG - idxG + 1;
            if (runLen >= 3) {
              displayEntries.push({
                kind: 'group',
                ev: firstEv,
                endEv: combined[endG],
                count: runLen,
                items: combined.slice(idxG, endG + 1)
              });
              idxG = endG + 1;
              continue;
            }
          }
          displayEntries.push({ kind: 'single', ev: firstEv });
          idxG++;
        }
      } else {
        for (var uiIdx = 0; uiIdx < combined.length; uiIdx++) {
          displayEntries.push({ kind: 'single', ev: combined[uiIdx] });
        }
      }

      var livesArrBl = (!lifeScopeRange && state.dataset && Array.isArray(state.dataset.lives) && state.dataset.lives.length >= 2) ? state.dataset.lives : null;
      var lastLifeIdxBl = -1;
      var listHtml = '';
      for (var i = 0; i < displayEntries.length; i++) {
        var de = displayEntries[i];
        var ev = de.ev;
        if (livesArrBl && (!isMultiBl || ev.playerId === state.activePlayerId)) {
          var evLifeIdx = -1;
          for (var lv = 0; lv < livesArrBl.length; lv++) {
            if (ev.frameIndex >= livesArrBl[lv].startIndex && ev.frameIndex <= livesArrBl[lv].endIndex) { evLifeIdx = lv; break; }
          }
          if (evLifeIdx >= 0 && evLifeIdx !== lastLifeIdxBl) {
            lastLifeIdxBl = evLifeIdx;
            var lfBl = livesArrBl[evLifeIdx];
            var lTitleBl = (state.language === 'fr' ? 'Vie ' : 'Sortie ') + lfBl.lifeNumber + ' \u00B7 ' + (lfBl.primaryVehicleName || 'On Foot');
            listHtml += '<div class="bl-life-sep">' + escapeHtml(lTitleBl) + '</div>';
          }
        }
        var evTrack = (isMultiBl && ev.playerId) ? getTrackById(ev.playerId) : null;
        var evDs = (evTrack && evTrack.dataset && evTrack.dataset.frames) ? evTrack.dataset : state.dataset;
        var frameEv = evDs.frames[ev.frameIndex];
        var hasAnyPos = frameEv ? (state.filterMode === 'raw'
          ? Boolean(frameEv.rawPos ? frameEv.rawPos[state.frameName] : (frameEv.pos && frameEv.pos[state.frameName]))
          : Boolean(frameEv.cleanPos ? frameEv.cleanPos[state.frameName] : (frameEv.pos && frameEv.pos[state.frameName]))) : false;
        var evShipMetrics = (evTrack && evTrack.shipMetrics) ? evTrack.shipMetrics : state.activeShipMetrics;
        var dmgPill = '';
        if (de.kind === 'group') {
          dmgPill = '<span class="ev-count-pill">\u00d7' + de.count + '</span>';
        } else if (ev.source === 'combat') {
          if (ev.category === 'hit-hull' && ev.hullDeltaPct > 0.001) {
            var hullPctLbl = '-' + (ev.hullDeltaPct * 100).toFixed(1) + '%';
            if (evShipMetrics && evShipMetrics.hull && evShipMetrics.hull.health > 0) {
              hullPctLbl += ' (~' + Math.round(ev.hullDeltaPct * evShipMetrics.hull.health) + ' HP)';
            }
            dmgPill = '<span class="dmg-pill">' + escapeHtml(hullPctLbl) + '</span>';
          } else if (ev.category === 'hit-shield' && ev.shieldDeltaPct > 0.001) {
            var shPctLbl = '-' + (ev.shieldDeltaPct * 100).toFixed(1) + '%';
            if (evShipMetrics && evShipMetrics.shield && evShipMetrics.shield.hpTotal > 0) {
              shPctLbl += ' (~' + Math.round(ev.shieldDeltaPct * evShipMetrics.shield.hpTotal) + ' HP)';
            }
            dmgPill = '<span class="dmg-pill">' + escapeHtml(shPctLbl) + '</span>';
          }
        }
        var playerPill = '';
        if (isMultiBl && ev.playerName) {
          var teamTone = ev.team === 'enemy' ? 'bl-player-pill--enemy' : (ev.team === 'ally' ? 'bl-player-pill--ally' : 'bl-player-pill--neutral');
          playerPill = '<span class="bl-player-pill ' + teamTone + '">' + escapeHtml((ev.teamShort ? ev.teamShort + ' ' : '') + ev.playerName) + '</span>';
        }
        var labelTxt = ev.source === 'bookmark' ? ('\u2605 ' + (ev.label || 'Bookmark')) : formatHumanEventLabel(ev);
        var tipStr = (de.kind === 'group')
          ? (labelTxt + ' \u00d7' + de.count + ' (' + fmtClock(ev.relTimeSec) + ' \u2192 ' + fmtClock(de.endEv.relTimeSec) + ')')
          : (ev.shortType + ' @ F' + (ev.frameIndex + 1) + ' (#' + ev.frameSeq + ') · ' + fmtClock(ev.relTimeSec) + (!hasAnyPos && !isMultiBl ? ' [no-pos]' : ''));
        var evMsAttr = (typeof ev.masterTimeMs === 'number' && isFinite(ev.masterTimeMs)) ? (' data-master-ms="' + ev.masterTimeMs.toFixed(1) + '"') : '';
        var dbgSuffix = (state.uiMode === 'debug' && de.kind === 'single')
          ? ('<span class="nopos-pill">F' + (ev.frameIndex + 1) + '</span>' + (!hasAnyPos && !isMultiBl ? '<span class="nopos-pill">no-pos</span>' : ''))
          : '';
        listHtml +=
          '<div class="event-item' + (de.kind === 'group' ? ' is-grouped' : '') + '" data-frame-index="' + ev.frameIndex + '"' + evMsAttr + ' title="' + escapeHtml(tipStr) + '">' +
            '<span class="ev-time-col">' + fmtClock(ev.relTimeSec) + '</span>' +
            '<span class="ev-main-col">' +
              '<span class="ev-dot ' + ev.category + '" aria-hidden="true"></span>' +
              '<span class="event-tag ' + ev.category + '">' + escapeHtml(labelTxt) + '</span>' +
              playerPill +
            '</span>' +
            '<span class="ev-right-col">' + dmgPill + dbgSuffix + '</span>' +
          '</div>';
      }

      els.eventTicksBar.innerHTML = ticksHtml;
      actions.bindTimelineTickTooltips(els.eventTicksBar.querySelectorAll('.event-tick'));
      actions.renderTimelineHighlightsAndLoop();
      els.eventList.innerHTML = listHtml;

      var items = els.eventList.querySelectorAll('.event-item');
      for (var j = 0; j < items.length; j++) {
        var itemEl = items[j];
        var itemFi = parseInt(itemEl.getAttribute('data-frame-index'), 10);
        rt.eventItemCache.push({ el: itemEl, frameIndex: itemFi });
        if (isFinite(itemFi)) {
          if (!rt.eventItemsByFrame[itemFi]) rt.eventItemsByFrame[itemFi] = [];
          rt.eventItemsByFrame[itemFi].push(itemEl);
        }
        itemEl.addEventListener('click', function () {
          actions.pause();
          var msAttr = this.getAttribute('data-master-ms');
          if (isMultiBl && msAttr !== null && state.dataset && state.dataset.frames.length) {
            var targetMs = Number(msAttr);
            var activeTr2 = getActivePlayerTrack();
            var off2 = (activeTr2 && global.ScReplayParser.getEffectiveTrackOffsetMs)
              ? global.ScReplayParser.getEffectiveTrackOffsetMs(activeTr2)
              : ((activeTr2 && activeTr2.timeOffsetMs) ? activeTr2.timeOffsetMs : 0);
            var localTarget = targetMs - off2;
            var frs = state.dataset.frames;
            var lo = 0, hi = frs.length - 1;
            while (lo < hi) {
              var mid = (lo + hi) >> 1;
              if (frs[mid].syncTimeMs < localTarget) lo = mid + 1;
              else hi = mid;
            }
            actions.seek(lo);
            return;
          }
          var fi = parseInt(this.getAttribute('data-frame-index'), 10);
          if (isFinite(fi)) {
            actions.seek(fi);
          }
        });
      }
    }

    function syncShipZControls() {
      var zb = getActiveShipZBounds();
      var lo = Math.floor((zb.min - 0.5) * 10) / 10;
      var hi = Math.ceil((zb.max + 0.5) * 10) / 10;
      if (hi <= lo) hi = lo + 1;

      els.zMinRange.min = String(lo);
      els.zMinRange.max = String(hi);
      els.zMaxRange.min = String(lo);
      els.zMaxRange.max = String(hi);

      state.zMin = zb.min;
      state.zMax = zb.max;

      els.zMinRange.value = String(state.zMin);
      els.zMaxRange.value = String(state.zMax);
      els.zMinInput.value = state.zMin.toFixed(2);
      els.zMaxInput.value = state.zMax.toFixed(2);

      if (state.frameName === 'SHIP_LOCAL') {
        els.zFilterGroup.classList.remove('hidden');
        if (els.zFilterGroup.parentElement) els.zFilterGroup.parentElement.classList.add('has-z-filter');
      } else {
        els.zFilterGroup.classList.add('hidden');
        if (els.zFilterGroup.parentElement) els.zFilterGroup.parentElement.classList.remove('has-z-filter');
      }
      if (actions.syncDeckSlicerUI) actions.syncDeckSlicerUI();
    }

    function getActiveAutoTrack() {
      if (!state.dataset || !state.dataset.autoFrameTracks) return null;
      return state.autoTrackForMode(state.filterMode);
    }

    state.autoTrackForMode = function (mode) {
      if (!state.dataset || !state.dataset.autoFrameTracks) return null;
      return mode === 'raw' ? state.dataset.autoFrameTracks.raw : state.dataset.autoFrameTracks.filtered;
    };

    function resolveAutoFrame(index) {
      if (state.dataset && Array.isArray(state.dataset.puChapters) && state.dataset.puChapters.length > 0) {
        var chs = state.dataset.puChapters;
        for (var ci = 0; ci < chs.length; ci++) {
          var ch = chs[ci];
          if (index >= ch.startIndex && index <= ch.endIndex && (ch.kind === 'qt' || ch.kind === 'jump_point')) {
            return 'PLANET_FIXED';
          }
        }
      }
      var track = getActiveAutoTrack();
      if (track && track.frames && index >= 0 && index < track.frames.length && track.frames[index]) {
        return track.frames[index];
      }
      return state.dataset ? state.dataset.defaultFrame : 'PLANET_FIXED';
    }

    function updateAutoFramePill() {
      if (!els.autoFramePill) return;
      if (state.frameSelectionMode !== 'AUTO' || !state.dataset) {
        els.autoFramePill.classList.add('hidden');
        return;
      }
      els.autoFramePill.textContent = '\u2192 ' + state.frameName;
      els.autoFramePill.classList.remove('hidden', 'frame-planet', 'frame-solar', 'frame-ship');
      if (state.frameName === 'SOLAR_SYSTEM') els.autoFramePill.classList.add('frame-solar');
      else if (state.frameName === 'SHIP_LOCAL') els.autoFramePill.classList.add('frame-ship');
      else els.autoFramePill.classList.add('frame-planet');
    }

    function syncAutoFrameForCurrentIndex() {
      if (!state.dataset || state.frameSelectionMode !== 'AUTO') {
        updateAutoFramePill();
        return false;
      }
      var target = resolveAutoFrame(state.currentIndex);
      var changed = (target !== state.frameName);
      if (changed) {
        state.frameName = target;
        if (target === 'SHIP_LOCAL') {
          els.zFilterGroup.classList.remove('hidden');
          if (els.zFilterGroup.parentElement) els.zFilterGroup.parentElement.classList.add('has-z-filter');
        } else {
          els.zFilterGroup.classList.add('hidden');
          if (els.zFilterGroup.parentElement) els.zFilterGroup.parentElement.classList.remove('has-z-filter');
        }
        rebuildModel(true);
        buildEventUI();
        if (state.lensMode === 'auto' && actions.showLensTransitionToast) {
          actions.showLensTransitionToast(target === 'SHIP_LOCAL' ? 'ship_interior' : (target === 'SOLAR_SYSTEM' ? 'pu_hybrid' : (state.activeLens || 'dogfight')));
        }
      }
      updateAutoFramePill();
      if (actions.updateBreadcrumbUI) actions.updateBreadcrumbUI();
      if (actions.syncActiveLens) actions.syncActiveLens(false);
      if (actions.syncDeckSlicerUI) actions.syncDeckSlicerUI();
      return changed;
    }

    function applyLoadedDataset(ds) {
      if (actions.detachAllVideos) actions.detachAllVideos();
      if (!state.pendingSessionManifest) {
        state.bookmarks = [];
        state.activeBookmarkId = null;
      }
      if (actions.syncAnnotations2dToRenderer) actions.syncAnnotations2dToRenderer();
      state.players = [];
      state.activePlayerId = null;
      state.targetPlayerId = null;
      state.activeLifeIndex = null;
      state.activePhaseScope = null;
      state.battlelogSubFilter = null;
      state.manualSidebarTab = false;
      state.manualChartTracks = false;
      state.chartZoomEnabled = false;
      if (state.activePreset === 'auto') {
        state.userTouchedCameraMode = false;
        state.userTouchedTrailWindow = false;
        state.userTouchedFovScope = false;
        state.userTouchedColorMode = false;
      }
      if (charts && typeof charts.setLoopWindow === 'function') {
        charts.setLoopWindow(null, null, false);
        charts.toggleChartLoopZoom(false);
      }
      state.lastEngagement = null;
      state.duelDebrief = null;
      state.customRaceGates = { startFinishIndex: -1, sectorIndices: [] };
      state.currentIndex = 0;
      rt.subFrameActive = false;
      if (state.colorMode === 'team') {
        state.colorMode = 'speed';
        if (els.colorModeSelect) els.colorModeSelect.value = 'speed';
      }
      if (state.aglPanelMode === 'range') {
        actions.setAglPanelMode('agl');
      }
      state.sessions = [];
      state.activeSessionId = null;
      state.dedupedCount = 0;
      state.captureEntries = [{
        dataset: ds,
        rawText: ds.__rawText || null,
        rawBuffer: ds.__rawBuffer || null,
        sourceFormat: ds.sourceFormat || 'jsonl',
        filename: ds.filename || ''
      }];
      var track = createPlayerTrack(ds);
      state.players.push(track);
      actions.activatePlayerTrack(track);
      if (actions.closePackChoiceModal) actions.closePackChoiceModal();
      if (actions.updateSessionTopbarControls) actions.updateSessionTopbarControls();
      updateClockSourceBanner();
      notifySkippedChunks(ds);
    }

    function notifySkippedChunks(ds) {
      if (!ds || !(ds.skippedChunks > 0)) return;
      var fr = state.language === 'fr';
      var cnt = ds.skippedChunks;
      var msg = fr
        ? (cnt + ' bloc(s) corrompu(s) ignoré(s) dans ' + (ds.filename || 'la capture') + ' (lecture partielle).')
        : (cnt + ' corrupt chunk(s) skipped in ' + (ds.filename || 'capture') + ' (partial playback).');
      showNoticeToast(msg, 'warn', { durationMs: 8000 });
    }

    function hasLocalUtcClockSource() {
      if (state.dataset && state.dataset.timeBounds && state.dataset.timeBounds.clockSource === 'local_utc') {
        return true;
      }
      if (Array.isArray(state.players)) {
        for (var i = 0; i < state.players.length; i++) {
          var tr = state.players[i];
          if (tr && tr.dataset && tr.dataset.timeBounds && tr.dataset.timeBounds.clockSource === 'local_utc') {
            return true;
          }
        }
      }
      return false;
    }

    function getClockBannerSig() {
      var fn = (state.dataset && state.dataset.filename) ? state.dataset.filename : '';
      var n = (state.dataset && Array.isArray(state.dataset.frames)) ? state.dataset.frames.length : 0;
      return fn + '|' + n + '|' + (Array.isArray(state.players) ? state.players.length : 0);
    }

    function updateClockSourceBanner() {
      if (!els.clockSourceBanner) return;
      var show = Boolean(state.dataset && hasLocalUtcClockSource() && rt._dismissedClockBannerSig !== getClockBannerSig());
      if (!show) {
        els.clockSourceBanner.classList.add('hidden');
        return;
      }
      if (els.clockSourceBannerText) els.clockSourceBannerText.textContent = i18n('clock_local_utc_banner');
      if (els.btnDismissClockBanner) {
        var dl = i18n('clock_banner_dismiss');
        els.btnDismissClockBanner.setAttribute('aria-label', dl);
        els.btnDismissClockBanner.setAttribute('title', dl);
      }
      els.clockSourceBanner.classList.remove('hidden');
    }

    function dismissClockSourceBanner() {
      rt._dismissedClockBannerSig = getClockBannerSig();
      if (els.clockSourceBanner) els.clockSourceBanner.classList.add('hidden');
    }

    function showNoticeToast(msg, tone, opts) {
      var el = els.noticeToast;
      if (!el || !msg) return;
      var t = (tone === 'error' || tone === 'warn' || tone === 'info' || tone === 'ok') ? tone : 'info';
      var dur = (opts && typeof opts.durationMs === 'number' && opts.durationMs > 0) ? opts.durationMs : 6000;
      el.textContent = String(msg);
      el.setAttribute('data-tone', t);
      el.classList.remove('hidden');
      if (rt._noticeToastTimer !== null && rt._noticeToastTimer !== undefined) {
        window.clearTimeout(rt._noticeToastTimer);
      }
      rt._noticeToastTimer = window.setTimeout(function () {
        el.classList.add('hidden');
        rt._noticeToastTimer = null;
      }, dur);
    }

    function loadJsonlText(text, filename) {
      actions.pause();
      var ds = global.ScReplayParser.parseJsonl(text, filename || 'capture.jsonl');
      ds.__rawText = text;
      applyLoadedDataset(ds);
    }

    function showFileLoadError(msg) {
      if (els.fileMetaBadge) {
        els.fileMetaBadge.textContent = msg;
      }
      if (els.spatialStatusBadge) {
        els.spatialStatusBadge.textContent = msg;
        els.spatialStatusBadge.classList.remove('hidden');
      }
      showNoticeToast(msg, 'error', { durationMs: 7000 });
    }

    function loadScreplayBuffer(arrayBuffer, filename) {
      actions.pause();
      return global.ScReplayParser.parseScreplayBuffer(arrayBuffer, filename || 'capture.apreplay').then(function (ds) {
        ds.__rawBuffer = arrayBuffer;
        applyLoadedDataset(ds);
        return ds;
      }).catch(function (err) {
        var msg = (state.language === 'fr' ? 'Échec de décodage .apreplay : ' : 'Failed to decode .apreplay: ') + (err && err.message ? err.message : String(err));
        runtimeErrors.push(msg);
        showFileLoadError(msg);
        throw err;
      });
    }

    actions.syncFollowButtonsUI = syncFollowButtonsUI;
    actions.updateLegend = updateLegend;
    actions.getActiveShipZBounds = getActiveShipZBounds;
    actions.updateFilterStatsBadge = updateFilterStatsBadge;
    actions.updateStatusBadge = updateStatusBadge;
    actions.rebuildModel = rebuildModel;
    actions.renderActiveViewport = renderActiveViewport;
    actions.updateHud = updateHud;
    actions.updateTimelineUI = updateTimelineUI;
    actions.buildEventUI = buildEventUI;
    actions.syncShipZControls = syncShipZControls;
    actions.getActiveAutoTrack = getActiveAutoTrack;
    actions.resolveAutoFrame = resolveAutoFrame;
    actions.updateAutoFramePill = updateAutoFramePill;
    actions.syncAutoFrameForCurrentIndex = syncAutoFrameForCurrentIndex;
    actions.applyLoadedDataset = applyLoadedDataset;
    actions.loadJsonlText = loadJsonlText;
    actions.showFileLoadError = showFileLoadError;
    actions.showNoticeToast = showNoticeToast;
    actions.notifySkippedChunks = notifySkippedChunks;
    actions.updateClockSourceBanner = updateClockSourceBanner;
    actions.dismissClockSourceBanner = dismissClockSourceBanner;
    actions.loadScreplayBuffer = loadScreplayBuffer;
  }

  A.attachHudEvents = attachHudEvents;
})(window);
