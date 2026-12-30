(function (global) {
  'use strict';

  var A = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});

  function attachTimeline(ctx) {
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

    var escapeHtml = U.escapeHtml;
    var fmtClock = U.fmtClock;
    var clampPctInt = U.clampPctInt;
    var setPctClass = U.setPctClass;
    var tickToneClass = U.tickToneClass;
    var findNearestFrameIndexForMasterTime = U.findNearestFrameIndexForMasterTime;
    var getActivePlayerTrack = U.getActivePlayerTrack;
    var getTrackById = U.getTrackById;
    function getVisibleTracks() {
      var out = [];
      for (var i = 0; i < state.players.length; i++) {
        if (state.players[i].visible !== false) out.push(state.players[i]);
      }
      return out;
    }

    function resolveTrackShipMetrics(track, frame) {
      if (!track || !shipDb || !shipDb.loaded) {
        if (track) { track.shipEntry = null; track.shipDetail = null; track.shipMetrics = null; track.shipMatchMethod = null; track.shipLookupKey = null; }
        return;
      }
      var vc = (frame && frame.vehicle && frame.vehicle.class_name) ? frame.vehicle.class_name : null;
      var sz = (frame && frame.location && frame.location.ship_zone) ? frame.location.ship_zone : null;
      var vn = (frame && frame.vehicle && frame.vehicle.name) ? frame.vehicle.name : null;
      if (!vc && !sz && track.dataset && track.dataset.frames) {
        var frs = track.dataset.frames;
        for (var k = 0; k < frs.length; k++) {
          if (frs[k].vehicle && frs[k].vehicle.class_name) {
            vc = frs[k].vehicle.class_name;
            vn = frs[k].vehicle.name || vn;
            break;
          }
          if (!sz && frs[k].location && frs[k].location.ship_zone) sz = frs[k].location.ship_zone;
        }
      }
      var lk = (vc || '') + '|' + (sz || '') + '|' + (vn || '');
      if (lk === track.shipLookupKey) return;
      track.shipLookupKey = lk;
      var res = shipDb.resolveEntry(vc, sz, vn);
      if (!res) {
        track.shipEntry = null; track.shipDetail = null; track.shipMetrics = null; track.shipMatchMethod = null;
        return;
      }
      track.shipEntry = res.entry;
      track.shipMatchMethod = res.matchMethod;
      var cached = shipDb.shipCache[res.entry.id] || null;
      track.shipDetail = cached;
      track.shipMetrics = (global.ScReplayShipDb && global.ScReplayShipDb.extractShipMetrics)
        ? global.ScReplayShipDb.extractShipMetrics(cached, res.entry)
        : null;
      if (!cached) {
        shipDb.getShipDetail(res.entry).then(function (det) {
          if (det && track.shipEntry && track.shipEntry.id === res.entry.id) {
            track.shipDetail = det;
            track.shipMetrics = global.ScReplayShipDb.extractShipMetrics(det, res.entry);
            reapplyTrackRtsIfPhysicsChanged(track);
            syncMultiTrackRenderState(false);
          }
        });
      } else {
        reapplyTrackRtsIfPhysicsChanged(track);
      }
    }

    function reapplyTrackRtsIfPhysicsChanged(track) {
      if (!track || !track.dataset || !global.ScReplayParser || !global.ScReplayParser.applyPhysicsRtsSmoothing) return;
      var fpsPhys = (shipDb && shipDb.fpsPhysics) ? shipDb.fpsPhysics : null;
      var nextKey = ((track.shipMetrics && track.shipMetrics.name) ? ('shipdb:' + track.shipMetrics.name) : 'generic') + (fpsPhys ? '|fps' : '');
      if (track._rtsPhysicsKey === nextKey) return;
      track._rtsPhysicsKey = nextKey;
      global.ScReplayParser.applyPhysicsRtsSmoothing(track.dataset, track.shipMetrics || null, fpsPhys);
      if (global.ScReplayParser.computePlanetToSolarYawOffset) {
        track.dataset.planetCamYawFit = global.ScReplayParser.computePlanetToSolarYawOffset(track.dataset.frames);
      }
      if (global.ScReplayParser.computeGVisionTrack) {
        track.dataset.gVision = global.ScReplayParser.computeGVisionTrack(track.dataset.frames, state.camConvention || 'ang3', track.dataset.planetCamYawFit);
      }
      if (track.id === state.activePlayerId && state.dataset === track.dataset) {
        actions.rebuildModel(false);
      }
    }

    function ensureTargetPlayerValid() {
      if (state.players.length < 2) {
        state.targetPlayerId = null;
        return;
      }
      var cur = state.targetPlayerId ? getTrackById(state.targetPlayerId) : null;
      if (cur && cur.id !== state.activePlayerId && cur.visible !== false) {
        if (state.resolvedMultiMode === 'squad' && cur.team !== 'enemy' && !cur._manualTarget) {
          state.targetPlayerId = null;
        } else {
          return;
        }
      }
      var pick = null;
      for (var i = 0; i < state.players.length; i++) {
        var tr = state.players[i];
        if (tr.id !== state.activePlayerId && tr.visible !== false && tr.team === 'enemy') { pick = tr; break; }
      }
      if (!pick && state.resolvedMultiMode !== 'squad') {
        for (var j = 0; j < state.players.length; j++) {
          var tr2 = state.players[j];
          if (tr2.id !== state.activePlayerId && tr2.visible !== false) { pick = tr2; break; }
        }
      }
      state.targetPlayerId = pick ? pick.id : null;
    }

    function hasSharedShipCrew() {
      if (state.players.length < 2 || !global.ScReplayParser.extractShipZoneEntityKey) return false;
      var seen = Object.create(null);
      for (var i = 0; i < state.players.length; i++) {
        var frs = state.players[i].dataset && state.players[i].dataset.frames ? state.players[i].dataset.frames : [];
        var trackKeys = Object.create(null);
        for (var j = 0; j < frs.length; j++) {
          var ek = global.ScReplayParser.extractShipZoneEntityKey(frs[j].location && frs[j].location.ship_zone);
          if (ek) trackKeys[ek] = true;
        }
        for (var k in trackKeys) {
          if (seen[k]) return true;
          seen[k] = true;
        }
      }
      return false;
    }

    function computeCombinedBounds(visibleTracks) {
      var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
      var totalValid = 0;
      for (var i = 0; i < visibleTracks.length; i++) {
        var m = visibleTracks[i].model;
        if (!m) continue;
        var b = (m.flightBounds && m.flightBounds.hasPreSpawnJump) ? m.flightBounds : m.bounds;
        if (!b || b.validPointCount === 0) continue;
        if (b.minX < minX) minX = b.minX;
        if (b.maxX > maxX) maxX = b.maxX;
        if (b.minY < minY) minY = b.minY;
        if (b.maxY > maxY) maxY = b.maxY;
        if (b.minZ < minZ) minZ = b.minZ;
        if (b.maxZ > maxZ) maxZ = b.maxZ;
        totalValid += b.validPointCount;
      }
      if (totalValid === 0 || !isFinite(minX)) return null;
      var sx = maxX - minX, sy = maxY - minY, sz = maxZ - minZ;
      var diag = Math.sqrt(sx * sx + sy * sy + sz * sz);
      return {
        minX: minX, maxX: maxX, minY: minY, maxY: maxY, minZ: minZ, maxZ: maxZ,
        centerX: (minX + maxX) * 0.5, centerY: (minY + maxY) * 0.5, centerZ: (minZ + maxZ) * 0.5,
        spanX: Math.max(1, sx), spanY: Math.max(1, sy), spanZ: Math.max(1, sz),
        radius: Math.max(10, diag * 0.5),
        isDefaultBounds: diag < 0.01,
        validPointCount: totalValid
      };
    }

    function syncLifeScopeIfCrossed(frameIdx, targetMasterMs) {
      if (rt._syncingLifeOnSeek || state.activeLifeIndex === null || !state.dataset || !Array.isArray(state.dataset.lives)) {
        return false;
      }
      var curLife = state.dataset.lives[state.activeLifeIndex];
      if (curLife && frameIdx >= curLife.startIndex && frameIdx <= curLife.endIndex) {
        return false;
      }
      var nextLife = actions.findLifeIndexAtFrame ? actions.findLifeIndexAtFrame(state.dataset, frameIdx) : null;
      if (nextLife === state.activeLifeIndex) return false;
      rt._syncingLifeOnSeek = true;
      try {
        state.activeLifeIndex = nextLife;
        var activeTrL = getActivePlayerTrack();
        if (activeTrL) activeTrL.activeLifeIndex = nextLife;
        var syncMs = (typeof targetMasterMs === 'number' && isFinite(targetMasterMs)) ? targetMasterMs : state.masterTimeMs;
        if (actions.syncAllPlayersActiveLifeAtMasterTime && typeof syncMs === 'number' && isFinite(syncMs)) {
          actions.syncAllPlayersActiveLifeAtMasterTime(syncMs, nextLife !== null);
          if (activeTrL) activeTrL.activeLifeIndex = nextLife;
        }
        actions.rebuildModel(false);
        actions.buildEventUI();
        actions.updateLifeSelectorHighlight();
        if (actions.updateBreadcrumbUI) actions.updateBreadcrumbUI();
        return true;
      } finally {
        rt._syncingLifeOnSeek = false;
      }
    }

    function seekMasterTime(masterMs) {
      if (!isFinite(masterMs)) return;
      var minM = isFinite(state.masterStartMs) && state.masterEndMs > state.masterStartMs ? state.masterStartMs : null;
      var maxM = isFinite(state.masterEndMs) && state.masterEndMs > state.masterStartMs ? state.masterEndMs : null;
      var clampedMs = masterMs;
      if (minM !== null && maxM !== null) {
        clampedMs = Math.max(minM, Math.min(maxM, masterMs));
      }
      state.masterTimeMs = clampedMs;
      rt.subFrameActive = false;
      var activeTr = getActivePlayerTrack();
      if (activeTr && state.dataset && state.dataset.frames && state.dataset.frames.length) {
        var idx = findNearestFrameIndexForMasterTime(activeTr, clampedMs);
        state.currentIndex = idx;
        rt.simElapsedSec = state.dataset.frames[idx].relTimeSec;
        syncLifeScopeIfCrossed(idx, clampedMs);
        actions.syncAutoFrameForCurrentIndex();
        actions.resolveActiveShipForFrame(state.dataset.frames[idx], false);
        charts.setFrameIndex(idx);
      }
      state.preserveMasterOnSync = true;
      syncMultiTrackRenderState(false, true);
      state.preserveMasterOnSync = false;
      rt._lastPlaybackDomMs = 0;
      rt._lastPlaybackChartMs = 0;
      actions.renderActiveViewport();
      actions.updateTimelineUI();
      actions.updateHud();
      actions.updatePlayerRosterValues();
      actions.updateLifeSelectorHighlight();
      updatePuChaptersHighlight();
      updatePhaseBanner();
      renderPhaseRibbon();
      if (state.sidebarTab === 'ship') {
        actions.renderShipCicPanel();
      }
      if (actions.syncVideoPlayback) actions.syncVideoPlayback(true);
    }

    function updateKillSplashUI(bannerKill) {
      if (!els.killSplashOverlay) return;
      if (!bannerKill || state.cinemaMode) {
        if (rt._lastKillSplashId !== null) {
          rt._lastKillSplashId = null;
          state.activeKillSplash = null;
          els.killSplashOverlay.classList.add('hidden');
          els.killSplashOverlay.classList.remove('tone-kill', 'tone-death', 'tone-ally', 'is-visible');
        }
        return;
      }
      state.activeKillSplash = {
        id: bannerKill.id,
        kind: bannerKill.kind,
        victimName: bannerKill.victimName,
        shooterName: bannerKill.shooterName || null
      };
      if (rt._lastKillSplashId === bannerKill.id) return;
      rt._lastKillSplashId = bannerKill.id;
      var fr = state.language === 'fr';
      if (els.killSplashTag) {
        els.killSplashTag.textContent = bannerKill.kind === 'kill'
          ? (fr ? '\u2726 \u00c9LIMINATION' : '\u2726 TARGET DESTROYED')
          : (bannerKill.kind === 'death'
            ? (fr ? '\u2715 \u00c9LIMIN\u00c9' : '\u2715 ELIMINATED')
            : (fr ? '\u26a0 ALLI\u00c9 ABATTU' : '\u26a0 ALLY DOWN'));
      }
      if (els.killSplashDetail) {
        els.killSplashDetail.textContent = bannerKill.shooterName
          ? (bannerKill.shooterName + ' \u2192 ' + bannerKill.victimName)
          : String(bannerKill.victimName || '');
      }
      els.killSplashOverlay.classList.remove('hidden', 'tone-kill', 'tone-death', 'tone-ally', 'is-visible');
      els.killSplashOverlay.classList.add(bannerKill.kind === 'kill' ? 'tone-kill' : (bannerKill.kind === 'death' ? 'tone-death' : 'tone-ally'));
      els.killSplashOverlay.classList.add('is-visible');
    }

    function resolveKillAnchorPos(lpsArr, frsArr, fiIdx) {
      if (!Array.isArray(lpsArr) || !lpsArr.length || !isFinite(fiIdx)) return null;
      var pDirect = lpsArr[fiIdx];
      if (pDirect && isFinite(pDirect.x) && isFinite(pDirect.y)) {
        return { x: pDirect.x, y: pDirect.y, z: isFinite(pDirect.z) ? pDirect.z : 0 };
      }
      var baseMs = (frsArr && frsArr[fiIdx] && isFinite(frsArr[fiIdx].syncTimeMs)) ? frsArr[fiIdx].syncTimeMs : null;
      for (var bo = 1; bo <= 60; bo++) {
        var bi = fiIdx - bo;
        if (bi < 0) break;
        if (baseMs !== null && frsArr[bi] && isFinite(frsArr[bi].syncTimeMs) && (baseMs - frsArr[bi].syncTimeMs) > 6000) break;
        var pb = lpsArr[bi];
        if (pb && isFinite(pb.x) && isFinite(pb.y)) {
          return { x: pb.x, y: pb.y, z: isFinite(pb.z) ? pb.z : 0 };
        }
      }
      for (var fo = 1; fo <= 10; fo++) {
        var fxi = fiIdx + fo;
        if (fxi >= lpsArr.length) break;
        var fxf = frsArr ? frsArr[fxi] : null;
        if (baseMs !== null && fxf && isFinite(fxf.syncTimeMs) && (fxf.syncTimeMs - baseMs) > 3000) break;
        if (fxf && Array.isArray(fxf.events)) {
          var hasResp = false;
          for (var rei = 0; rei < fxf.events.length; rei++) {
            if (String((fxf.events[rei] && fxf.events[rei].shortType) || '').toUpperCase().indexOf('RESPAWN') >= 0) { hasResp = true; break; }
          }
          if (hasResp) break;
        }
        var pf = lpsArr[fxi];
        if (pf && isFinite(pf.x) && isFinite(pf.y)) {
          return { x: pf.x, y: pf.y, z: isFinite(pf.z) ? pf.z : 0 };
        }
      }
      return null;
    }

    function computeActiveKillSplashesAt(masterMs) {
      var list = state.killEvents;
      if (!Array.isArray(list) || !list.length || masterMs === null || !isFinite(masterMs)) {
        return { fx: null, banner: null };
      }
      var fx = [];
      var banner = null;
      for (var i = 0; i < list.length; i++) {
        var ev = list[i];
        var dtMs = masterMs - ev.masterTimeMs;
        if (dtMs >= 0 && dtMs <= 1600) {
          var kPos = null;
          var vTr = ev.victimId ? getTrackById(ev.victimId) : null;
          if (vTr) {
            if (global.ScReplayParser.sampleTrackAtMasterTime) {
              var sV = global.ScReplayParser.sampleTrackAtMasterTime(vTr, ev.masterTimeMs, state.camConvention);
              if (sV && sV.pos && isFinite(sV.pos.x) && isFinite(sV.pos.y)) {
                kPos = { x: sV.pos.x, y: sV.pos.y, z: isFinite(sV.pos.z) ? sV.pos.z : 0 };
              }
            }
            if (!kPos && vTr.model && Array.isArray(vTr.model.localPositions) && isFinite(ev.frameIndex)) {
              kPos = resolveKillAnchorPos(vTr.model.localPositions, (vTr.dataset && vTr.dataset.frames) || null, ev.frameIndex);
            }
          }
          if (!kPos && ev.pos && isFinite(ev.pos.x) && isFinite(ev.pos.y)) {
            kPos = ev.pos;
          }
          fx.push({
            id: ev.id,
            kind: ev.kind,
            pos: kPos,
            dtSec: dtMs / 1000.0,
            isInterior: ev.isInterior,
            shipLenM: ev.shipLenM
          });
        }
        if (dtMs >= 0 && dtMs <= 2200) {
          banner = ev;
        }
      }
      return { fx: fx.length ? fx : null, banner: banner };
    }

    function syncMultiTrackRenderState(reuploadStatic, skipRender) {
      var activeTr = getActivePlayerTrack();
      if (!state.preserveMasterOnSync && activeTr && state.dataset && state.dataset.frames && state.dataset.frames[state.currentIndex]) {
        var af = state.dataset.frames[state.currentIndex];
        var aOffSync = global.ScReplayParser.getEffectiveTrackOffsetMs ? global.ScReplayParser.getEffectiveTrackOffsetMs(activeTr) : (activeTr.timeOffsetMs || 0);
        state.masterTimeMs = af.syncTimeMs + aOffSync;
      }
      var skip3d = Boolean(skipRender) || state.viewMode !== '3d';
      var skip2d = Boolean(skipRender) || state.viewMode !== '2d';
      if (state.players.length < 2) {
        state.lastEngagement = null;
        state.lastPovInTimeRange = true;
        var soloSample = (activeTr && state.masterTimeMs !== null && isFinite(state.masterTimeMs) && global.ScReplayParser.sampleTrackAtMasterTime)
          ? global.ScReplayParser.sampleTrackAtMasterTime(activeTr, state.masterTimeMs, state.camConvention)
          : null;
        if (renderer3d && renderer3d.setPrimarySample) renderer3d.setPrimarySample(soloSample);
        if (renderer2d && renderer2d.setPrimarySample) renderer2d.setPrimarySample(soloSample);
        if (activeTr) {
          renderer3d.setHeadTrackerState(Boolean(activeTr.headTrackerActive), activeTr.headTrackerComp, true);
          renderer2d.setHeadTrackerState(Boolean(activeTr.headTrackerActive), activeTr.headTrackerComp, true);
        }
        renderer3d.setMultiTrackState(null, Boolean(reuploadStatic), skip3d);
        renderer2d.setMultiTrackState(null, skip2d);
        if (els.btnAutoSyncCrew) els.btnAutoSyncCrew.classList.add('hidden');
        if (els.btnExportSession) {
          if (state.players.length >= 1) els.btnExportSession.classList.remove('hidden');
          else els.btnExportSession.classList.add('hidden');
        }
        if (els.battlelogScopeBar) els.battlelogScopeBar.classList.add('hidden');
        if (reuploadStatic) actions.recomputeDuelDebrief();
        var ksSolo = computeActiveKillSplashesAt(state.masterTimeMs);
        if (renderer3d && renderer3d.setActiveKillSplashes) renderer3d.setActiveKillSplashes(ksSolo.fx, skip3d);
        if (renderer2d && renderer2d.setActiveKillSplashes) renderer2d.setActiveKillSplashes(ksSolo.fx, skip2d);
        updateKillSplashUI(ksSolo.banner);
        return;
      }

      if (els.btnAutoSyncCrew) {
        els.btnAutoSyncCrew.classList.remove('hidden');
      }
      if (els.btnExportSession) {
        els.btnExportSession.classList.remove('hidden');
      }
      if (els.battlelogScopeBar) {
        els.battlelogScopeBar.classList.remove('hidden');
      }

      var alignSig = String(state.activePlayerId || '') + '|';
      for (var asi = 0; asi < state.players.length; asi++) {
        var ast = state.players[asi];
        alignSig += ast.id + ':' + (ast.timeOffsetMs || 0) + ':' + (ast.visible !== false ? '1' : '0') + ';';
      }
      if (global.ScReplayParser.alignTracksToReferenceClock && (reuploadStatic || rt._clockAlignedSig !== alignSig)) {
        global.ScReplayParser.alignTracksToReferenceClock(state.players, state.activePlayerId);
        rt._clockAlignedSig = alignSig;
      }
      if (reuploadStatic) {
        actions.recomputeDuelDebrief();
      }
      ensureTargetPlayerValid();
      var visible = getVisibleTracks();
      var trackDescs = [];
      var povSample = null;
      var tgtSample = null;
      var povZoneKey = null;
      var minStart = Infinity, maxEnd = -Infinity;
      var externalThreats = [];

      for (var i = 0; i < visible.length; i++) {
        var tr = visible[i];
        if (!tr.dataset || !tr.dataset.frames || !tr.dataset.frames.length) continue;
        var tOff = tr.timeOffsetMs || 0;
        var effOff = global.ScReplayParser.getEffectiveTrackOffsetMs ? global.ScReplayParser.getEffectiveTrackOffsetMs(tr) : tOff;
        var tStart = tr.dataset.frames[0].syncTimeMs + effOff;
        var tEnd = tr.dataset.frames[tr.dataset.frames.length - 1].syncTimeMs + effOff;
        if (tStart < minStart) minStart = tStart;
        if (tEnd > maxEnd) maxEnd = tEnd;

        var samp = global.ScReplayParser.sampleTrackAtMasterTime(tr, state.masterTimeMs, state.camConvention);
        if (tr.id === state.activePlayerId) {
          tr.shipEntry = state.activeShipEntry || tr.shipEntry;
          tr.shipDetail = state.activeShipDetail || tr.shipDetail;
          tr.shipMetrics = state.activeShipMetrics || tr.shipMetrics;
          povSample = samp;
          povZoneKey = global.ScReplayParser.extractShipZoneEntityKey(samp.frame && samp.frame.location && samp.frame.location.ship_zone);
        } else {
          resolveTrackShipMetrics(tr, samp.frame);
        }
        if (tr.id === state.targetPlayerId) tgtSample = samp;

        var tc = global.ScReplayParser.getTeamColor(tr.team);
        var oZoneKey = global.ScReplayParser.extractShipZoneEntityKey(samp.frame && samp.frame.location && samp.frame.location.ship_zone);
        var trNoPos = Boolean(global.ScReplayParser.isTrackNoPosOnly && global.ScReplayParser.isTrackNoPosOnly(tr));
        trackDescs.push({
          id: tr.id,
          name: tr.name,
          team: tr.team,
          teamShort: tc.shortLabel,
          teamHex: tc.hex,
          teamRgba: tc.rgba,
          isPov: tr.id === state.activePlayerId,
          isTarget: tr.id === state.targetPlayerId,
          shareShipWithPov: false,
          noPosOnly: trNoPos,
          shipZoneKey: oZoneKey,
          boundPos: null,
          crewTally: '',
          timeOffsetMs: tOff,
          clockShiftMs: tr.clockShiftMs || 0,
          effectiveOffsetMs: effOff,
          headTrackerActive: Boolean(tr.headTrackerActive),
          headTrackerComp: tr.headTrackerComp || null,
          dataset: tr.dataset,
          model: tr.model,
          shipMetrics: tr.shipMetrics,
          sample: samp
        });
      }

      if (state.frameName === 'SHIP_LOCAL' && !povZoneKey && povSample && povSample.frame && povSample.frame.location && povSample.frame.location.ship_local_pos_m) {
        povZoneKey = (activeTr && activeTr.model && activeTr.model.shipLocalCamBasis) ? activeTr.model.shipLocalCamBasis.shipKey : null;
      }
      for (var ssi = 0; ssi < trackDescs.length; ssi++) {
        var sdTr = trackDescs[ssi];
        if (!sdTr.isPov && povZoneKey && sdTr.shipZoneKey) {
          sdTr.shareShipWithPov = Boolean(global.ScReplayParser.areSameShipZone
            ? global.ScReplayParser.areSameShipZone(povZoneKey, sdTr.shipZoneKey)
            : (povZoneKey === sdTr.shipZoneKey));
        }
      }

      if (isFinite(minStart) && isFinite(maxEnd)) {
        state.masterStartMs = minStart;
        state.masterEndMs = maxEnd;
      }
      state.lastPovInTimeRange = povSample ? Boolean(povSample.inTimeRange) : true;
      if (renderer3d && renderer3d.setPrimarySample) renderer3d.setPrimarySample(povSample);
      if (renderer2d && renderer2d.setPrimarySample) renderer2d.setPrimarySample(povSample);

      // W2.4 (v0.8.2): Active context segment + carrier crew binding in PLANET_FIXED
      var activeCtxSeg = (global.ScReplayParser.getContextSegmentAtMs && Array.isArray(state.contextSegments))
        ? global.ScReplayParser.getContextSegmentAtMs(state.contextSegments, state.masterTimeMs)
        : null;
      var activeContextKind = activeCtxSeg ? activeCtxSeg.kind : null;
      var tgtDesc = null;
      for (var tdi = 0; tdi < trackDescs.length; tdi++) {
        if (trackDescs[tdi].isTarget) { tgtDesc = trackDescs[tdi]; break; }
      }
      var suppressEng = Boolean(
        tgtDesc && (
          tgtDesc.shareShipWithPov ||
          tgtDesc.noPosOnly ||
          ((activeContextKind === 'multicrew' || activeContextKind === 'interior_fps') && tgtDesc.team !== 'enemy')
        )
      );
      if (state.frameName === 'PLANET_FIXED') {
        var carriers = [];
        for (var ciB = 0; ciB < trackDescs.length; ciB++) {
          var cd = trackDescs[ciB];
          if (cd.shipZoneKey && cd.sample && cd.sample.inTimeRange && cd.sample.pos && cd.sample.actorMode === 'PILOT' && !cd.noPosOnly) {
            carriers.push({ desc: cd, pCnt: 1, tCnt: 0, fCnt: 0 });
          }
        }
        for (var miB = 0; miB < trackDescs.length; miB++) {
          var md = trackDescs[miB];
          if (!md.shipZoneKey || md.isPov || !md.sample || !md.sample.inTimeRange || md.sample.actorMode === 'PILOT') continue;
          for (var c2B = 0; c2B < carriers.length; c2B++) {
            var car = carriers[c2B];
            if (car.desc.id === md.id || car.desc.team === 'enemy' && md.team === 'ally') continue;
            var sameCar = global.ScReplayParser.areSameShipZone ? global.ScReplayParser.areSameShipZone(md.shipZoneKey, car.desc.shipZoneKey) : (md.shipZoneKey === car.desc.shipZoneKey);
            if (!sameCar) continue;
            var mSub = (md.sample.frame && md.sample.frame.actorContext) ? md.sample.frame.actorContext.subMode : '';
            if (md.sample.actorMode === 'TURRET') car.tCnt++;
            else car.fCnt++;
            if (mSub === 'FPS_IN_SHIP' || md.noPosOnly || !md.sample.pos || Math.hypot(md.sample.pos.x - car.desc.sample.pos.x, md.sample.pos.y - car.desc.sample.pos.y, md.sample.pos.z - car.desc.sample.pos.z) > 30.0) {
              md.boundPos = car.desc.sample.pos;
            }
            break;
          }
        }
        for (var ctI = 0; ctI < carriers.length; ctI++) {
          var cObj = carriers[ctI];
          if (cObj.tCnt > 0 || cObj.fCnt > 0) {
            cObj.desc.crewTally = ' [' + cObj.pCnt + 'P\u00b7' + cObj.tCnt + 'T\u00b7' + cObj.fCnt + 'F]';
          }
        }
      }

      state.lastEngagement = (!suppressEng && povSample && povSample.inTimeRange && tgtSample && tgtSample.inTimeRange)
        ? global.ScReplayParser.computeRelativeEngagement(povSample, tgtSample, state.camConvention)
        : null;

      var squadOv = ((state.resolvedMultiMode === 'squad' || activeContextKind === 'fps_squad' || activeContextKind === 'interior_fps') && global.ScReplayParser.computeSquadFrameOverlay)
        ? global.ScReplayParser.computeSquadFrameOverlay(trackDescs, state.squadAnalytics, state.masterTimeMs, activeContextKind)
        : null;
      var boundsTracks = visible;
      if (state.frameName === 'SHIP_LOCAL') {
        var shipLocalIds = Object.create(null);
        var shipLocalSigParts = [];
        for (var sls = 0; sls < trackDescs.length; sls++) {
          var sdSl = trackDescs[sls];
          var keepSl = Boolean(sdSl.isPov || sdSl.shareShipWithPov);
          if (keepSl) shipLocalIds[sdSl.id] = true;
          shipLocalSigParts.push(sdSl.id + ':' + (keepSl ? '1' : '0'));
        }
        var shipLocalSig = (povZoneKey || '') + '|' + shipLocalSigParts.join(',');
        if (rt._lastShipLocalSig !== shipLocalSig) {
          reuploadStatic = true;
          rt._lastShipLocalSig = shipLocalSig;
        }
        boundsTracks = visible.filter(function (vt) { return Boolean(shipLocalIds[vt.id]); });
        if (!boundsTracks.length) boundsTracks = visible;
        var povWPos = null, worldKey = null;
        if (povSample && povSample.frame && povSample.frame.location) {
          if (povSample.frame.location.world_pos_m) { povWPos = povSample.frame.location.world_pos_m; worldKey = 'world_pos_m'; }
          else if (povSample.frame.location.solar_pos_m) { povWPos = povSample.frame.location.solar_pos_m; worldKey = 'solar_pos_m'; }
        }
        var slBasisExt = (activeTr && activeTr.model && activeTr.model.shipLocalCamBasis && povSample && global.ScReplayParser.evalShipLocalCamBasis)
          ? global.ScReplayParser.evalShipLocalCamBasis(activeTr.model, povSample.relTimeSec || 0)
          : null;
        if (povWPos && worldKey) {
          for (var eti = 0; eti < trackDescs.length; eti++) {
            var eTr = trackDescs[eti];
            if (!eTr || eTr.isPov || eTr.shareShipWithPov || eTr.noPosOnly || !eTr.sample || !eTr.sample.inTimeRange || eTr.sample.actorMode === 'DEAD') continue;
            var eLoc = eTr.sample.frame && eTr.sample.frame.location ? eTr.sample.frame.location : null;
            var ePos = eLoc ? (eLoc[worldKey] || eLoc.world_pos_m || eLoc.solar_pos_m) : null;
            if (!ePos || !isFinite(ePos.x) || !isFinite(ePos.y) || !isFinite(ePos.z)) continue;
            var edxT = ePos.x - povWPos.x, edyT = ePos.y - povWPos.y, edzT = ePos.z - povWPos.z;
            var eRng = Math.sqrt(edxT * edxT + edyT * edyT + edzT * edzT);
            if (eRng < 5.0 || eRng > 50000.0) continue;
            var dirW = { x: edxT / eRng, y: edyT / eRng, z: edzT / eRng };
            var bearingLocal = (slBasisExt && global.ScReplayParser.worldVecToShipLocal)
              ? global.ScReplayParser.worldVecToShipLocal(dirW, slBasisExt)
              : dirW;
            if (!bearingLocal) bearingLocal = dirW;
            externalThreats.push({
              id: eTr.id,
              name: eTr.name,
              team: eTr.team,
              teamHex: eTr.teamHex,
              rangeM: eRng,
              bearingLocal: bearingLocal,
              actorMode: eTr.sample.actorMode,
              isTarget: eTr.isTarget
            });
          }
          externalThreats.sort(function (a, b) { return a.rangeM - b.rangeM; });
          if (externalThreats.length > 8) externalThreats = externalThreats.slice(0, 8);
        }
      } else {
        rt._lastShipLocalSig = null;
      }
      var boundsSig = (state.frameName === 'SHIP_LOCAL' ? 'SL:' : '') + '';
      for (var bsi = 0; bsi < boundsTracks.length; bsi++) {
        var bv = boundsTracks[bsi];
        boundsSig += bv.id + ':' + (bv.model && bv.model.bounds ? bv.model.bounds.validPointCount : 0) + ':' + (bv.model ? bv.model.frameName : '') + ';';
      }
      if (reuploadStatic || !rt._cachedCombinedBounds || rt._boundsSig !== boundsSig) {
        rt._cachedCombinedBounds = computeCombinedBounds(boundsTracks);
        rt._boundsSig = boundsSig;
      }
      var cpaPos = null;
      var cpaRangeM = null;
      if (!suppressEng && state.duelDebrief && isFinite(state.duelDebrief.cpaRangeM) && isFinite(state.duelDebrief.cpaMasterTimeMs) && tgtDesc && activeTr) {
        var cpaSig = state.duelDebrief.cpaMasterTimeMs + '|' + state.activePlayerId + '|' + state.targetPlayerId + '|' + state.frameName;
        if (rt._cpaPosSig === cpaSig) {
          cpaPos = rt._cpaPosVal;
          cpaRangeM = state.duelDebrief.cpaRangeM;
        } else {
          var tgtTrackObj = getTrackById(state.targetPlayerId);
          if (tgtTrackObj && global.ScReplayParser.sampleTrackAtMasterTime) {
            var sPovC = global.ScReplayParser.sampleTrackAtMasterTime(activeTr, state.duelDebrief.cpaMasterTimeMs, state.camConvention);
            var sTgtC = global.ScReplayParser.sampleTrackAtMasterTime(tgtTrackObj, state.duelDebrief.cpaMasterTimeMs, state.camConvention);
            if (sPovC && sPovC.pos && sTgtC && sTgtC.pos) {
              cpaPos = {
                x: (sPovC.pos.x + sTgtC.pos.x) * 0.5,
                y: (sPovC.pos.y + sTgtC.pos.y) * 0.5,
                z: (sPovC.pos.z + sTgtC.pos.z) * 0.5
              };
            } else if (activeTr.model && activeTr.model.localPositions && isFinite(state.duelDebrief.cpaPovFrameIndex)) {
              var fpC = activeTr.model.localPositions[state.duelDebrief.cpaPovFrameIndex];
              if (fpC) cpaPos = { x: fpC.x, y: fpC.y, z: fpC.z };
            }
          }
          rt._cpaPosSig = cpaSig;
          rt._cpaPosVal = cpaPos;
          cpaRangeM = state.duelDebrief.cpaRangeM;
        }
      }
      var caOv = (state.squadAnalytics && state.squadAnalytics.combinedArms &&
        ((state.squadAnalytics.combinedArms.lzEvents && state.squadAnalytics.combinedArms.lzEvents.length > 0) ||
         (state.squadAnalytics.combinedArms.medevacTrajectories && state.squadAnalytics.combinedArms.medevacTrajectories.length > 0)))
        ? {
            lzEvents: state.squadAnalytics.combinedArms.lzEvents || [],
            medevacTrajectories: state.squadAnalytics.combinedArms.medevacTrajectories || []
          }
        : null;
      var ksMulti = computeActiveKillSplashesAt(state.masterTimeMs);
      var mState = {
        tracks: trackDescs,
        povShipZoneKey: povZoneKey || null,
        masterTimeMs: state.masterTimeMs,
        engagement: state.lastEngagement,
        cpaPos: cpaPos,
        cpaRangeM: cpaRangeM,
        multiMode: state.resolvedMultiMode || 'duel',
        activeContextKind: activeContextKind,
        squadOverlay: squadOv,
        combinedArmsOverlay: caOv,
        externalThreats: externalThreats,
        activeKillSplashes: ksMulti.fx,
        combinedBounds: rt._cachedCombinedBounds
      };
      if (activeTr) {
        renderer3d.setHeadTrackerState(Boolean(activeTr.headTrackerActive), activeTr.headTrackerComp, true);
        renderer2d.setHeadTrackerState(Boolean(activeTr.headTrackerActive), activeTr.headTrackerComp, true);
      }
      if (renderer3d && renderer3d.setActiveKillSplashes) renderer3d.setActiveKillSplashes(ksMulti.fx, true);
      if (renderer2d && renderer2d.setActiveKillSplashes) renderer2d.setActiveKillSplashes(ksMulti.fx, true);
      updateKillSplashUI(ksMulti.banner);
      renderer3d.setMultiTrackState(mState, Boolean(reuploadStatic), skip3d);
      renderer2d.setMultiTrackState(mState, skip2d);
    }

    function samplePlayerFrameAtTime(track, refUtcMs, refRelSec) {
      var ds = track && track.dataset;
      if (!ds || !ds.frames || !ds.frames.length) return null;
      if (track.id === state.activePlayerId) {
        return ds.frames[Math.max(0, Math.min(ds.frames.length - 1, state.currentIndex))];
      }
      if (state.masterTimeMs !== null && isFinite(state.masterTimeMs) && global.ScReplayParser.sampleTrackAtMasterTime) {
        var s = global.ScReplayParser.sampleTrackAtMasterTime(track, state.masterTimeMs, state.camConvention);
        return s.inTimeRange ? s.frame : null;
      }
      var frames = ds.frames;
      var targetRel = refRelSec;
      if (refUtcMs !== null && isFinite(refUtcMs) && frames[0].timestamp_utc) {
        var t0Ms = Date.parse(frames[0].timestamp_utc);
        if (isFinite(t0Ms)) targetRel = (refUtcMs - t0Ms) / 1000.0;
      }
      var lo = 0, hi = frames.length - 1;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (frames[mid].relTimeSec < targetRel) lo = mid + 1;
        else hi = mid;
      }
      return frames[lo];
    }

    function getActiveLifeRange() {
      if (state.activeLifeIndex === null || !state.dataset || !Array.isArray(state.dataset.lives)) return null;
      var life = state.dataset.lives[state.activeLifeIndex];
      if (!life) return null;
      return { startIndex: life.startIndex, endIndex: life.endIndex };
    }


    function getActiveChapterRange() {
      if (state.activeChapterIndex === null || !state.dataset || !Array.isArray(state.dataset.puChapters)) return null;
      var ch = state.dataset.puChapters[state.activeChapterIndex];
      if (!ch) return null;
      return { startIndex: ch.startIndex, endIndex: ch.endIndex };
    }

    function getActiveScopeRange() {
      var chRange = getActiveChapterRange();
      if (chRange) return chRange;
      return getActiveLifeRange();
    }

    function formatSolarDistanceKm(km) {
      if (!isFinite(km) || km <= 0) return '';
      if (km >= 1e6) return (km / 1e6).toFixed(2) + ' M km';
      if (km >= 1000) return (km / 1000).toFixed(1) + 'k km';
      return Math.round(km) + ' km';
    }

    function buildPuChaptersUI() {
      if (!els.puChaptersBar || !els.puChaptersList) return;
      rt.chapterPillCache = [];
      var chapters = (state.dataset && Array.isArray(state.dataset.puChapters)) ? state.dataset.puChapters : [];
      if (chapters.length < 2) {
        els.puChaptersBar.classList.add('hidden');
        els.puChaptersList.innerHTML = '';
        return;
      }
      els.puChaptersBar.classList.remove('hidden');
      if (els.puChaptersTip) {
        els.puChaptersTip.textContent = state.language === 'fr' ? 'Isoler un chapitre pour 60 FPS' : 'Scope a chapter for max FPS';
      }
      var html = '';
      for (var i = 0; i < chapters.length; i++) {
        var ch = chapters[i];
        var distTip = ch.distanceKm >= 1 ? (' \u00b7 ' + formatSolarDistanceKm(ch.distanceKm)) : '';
        var durTxt = fmtClock(ch.durationSec);
        html +=
          '<button type="button" class="chapter-pill kind-' + escapeHtml(ch.kind) + '" data-chapter-index="' + ch.chapterIndex + '" title="' + escapeHtml(ch.label + ' (' + durTxt + distTip + ')') + '">' +
            '<span>' + ch.chapterNumber + '. ' + escapeHtml(ch.shortLabel) + '</span>' +
            '<span class="chapter-pill-dur">' + escapeHtml(durTxt) + '</span>' +
          '</button>';
      }
      els.puChaptersList.innerHTML = html;
      var btns = els.puChaptersList.querySelectorAll('.chapter-pill');
      for (var j = 0; j < btns.length; j++) {
        var btn = btns[j];
        var cIdx = parseInt(btn.getAttribute('data-chapter-index'), 10);
        rt.chapterPillCache.push({ el: btn, chapterIndex: cIdx });
        btn.addEventListener('click', function () {
          var clicked = parseInt(this.getAttribute('data-chapter-index'), 10);
          if (isFinite(clicked)) selectPuChapter(clicked);
        });
      }
      updatePuChaptersHighlight();
    }

    function updatePuChaptersHighlight() {
      if (!els.puChaptersBar) return;
      if (els.btnChapterAll) {
        if (state.activeChapterIndex === null) els.btnChapterAll.classList.add('active');
        else els.btnChapterAll.classList.remove('active');
      }
      var chapters = (state.dataset && Array.isArray(state.dataset.puChapters)) ? state.dataset.puChapters : [];
      var curChIdx = null;
      for (var i = 0; i < chapters.length; i++) {
        if (state.currentIndex >= chapters[i].startIndex && state.currentIndex <= chapters[i].endIndex) {
          curChIdx = chapters[i].chapterIndex;
          break;
        }
      }
      for (var j = 0; j < rt.chapterPillCache.length; j++) {
        var entry = rt.chapterPillCache[j];
        if (state.activeChapterIndex === entry.chapterIndex) entry.el.classList.add('active');
        else entry.el.classList.remove('active');
        if (curChIdx === entry.chapterIndex) entry.el.classList.add('current-chapter');
        else entry.el.classList.remove('current-chapter');
      }
    }

    function setTooltipAnchored(tip, pctFloat, html) {
      if (!tip) return;
      var pct = Math.max(0, Math.min(100, (typeof pctFloat === 'number' && isFinite(pctFloat)) ? pctFloat : 50));
      var pctInt = clampPctInt(pct);
      tip.innerHTML = html;
      setPctClass(tip, 'u-l-', pctInt);
      tip.setAttribute('data-tip-align', pct <= 12 ? 'left' : (pct >= 88 ? 'right' : 'center'));
      tip.classList.remove('hidden');
    }

    function getBookmarkPalette() {
      var cb = document.documentElement && document.documentElement.getAttribute('data-theme') === 'colorblind';
      if (cb) {
        return {
          fill: '#F8FAFC',
          core: '#FFFFFF',
          border: '#F0E442',
          halo: '#080B10',
          bridge: '#F0E442',
          spanFill: 'rgba(240, 228, 66, 0.14)',
          activeFill: '#FFFFFF',
          activeGlow: 'rgba(240, 228, 66, 0.45)',
          grpcBorder: '#F0E442',
          v2Dot: '#56B4E9',
          playhead: '#F8FAFC',
          kill: '#E69F00',
          death: '#D55E00',
          cpa: '#CC79A7',
          merge: '#56B4E9',
          bestLap: '#CC79A7',
          hitHull: '#D55E00',
          hitShield: '#CC79A7'
        };
      }
      return {
        fill: '#FDE047',
        core: '#FFFBEB',
        border: '#F59E0B',
        halo: '#080B10',
        bridge: '#FBBF24',
        spanFill: 'rgba(251, 191, 36, 0.12)',
        activeFill: '#FFFFFF',
        activeGlow: 'rgba(251, 191, 36, 0.42)',
        grpcBorder: '#FBBF24',
        v2Dot: '#38BDF8',
        playhead: '#F8FAFC',
        kill: '#F59E0B',
        death: '#EF4444',
        cpa: '#FB923C',
        merge: '#38BDF8',
        bestLap: '#C084FC',
        hitHull: '#EF4444',
        hitShield: '#FB7185'
      };
    }

    function computeBookmarkLayout(w, dpr) {
      var ds = state.dataset;
      var maxIdx = (ds && Array.isArray(ds.frames) && ds.frames.length > 1) ? (ds.frames.length - 1) : 0;
      var rawBms = (Array.isArray(state.bookmarks) && maxIdx > 0) ? state.bookmarks.slice() : [];
      rawBms.sort(function (a, b) { return (a.frameIndex || 0) - (b.frameIndex || 0); });
      var is4k = (w / dpr) >= 2000;
      var clusterDist = (is4k ? 20 : 16) * dpr;
      var items = [];
      for (var i = 0; i < rawBms.length; i++) {
        var bm = rawBms[i];
        if (!bm) continue;
        var fi = Math.max(0, Math.min(maxIdx, bm.frameIndex || 0));
        var x = Math.round((fi / maxIdx) * w) + 0.5;
        var hasEnd = (typeof bm.endFrameIndex === 'number' && isFinite(bm.endFrameIndex) && bm.endFrameIndex > fi);
        var xEnd = hasEnd ? (Math.round((Math.min(maxIdx, bm.endFrameIndex) / maxIdx) * w) + 0.5) : x;
        items.push({ bm: bm, fi: fi, x: x, hasEnd: hasEnd, xEnd: xEnd });
      }
      var clusters = [];
      var ci = 0;
      while (ci < items.length) {
        var cur = items[ci];
        if (cur.hasEnd) {
          clusters.push({ kind: 'interval', x: cur.x, xEnd: cur.xEnd, members: [cur] });
          ci++;
          continue;
        }
        var grp = [cur];
        var j = ci + 1;
        while (j < items.length && !items[j].hasEnd && Math.abs(items[j].x - cur.x) <= clusterDist) {
          grp.push(items[j]);
          j++;
        }
        if (grp.length >= 2) {
          var avgX = 0;
          for (var g = 0; g < grp.length; g++) avgX += grp[g].x;
          clusters.push({ kind: 'cluster', x: avgX / grp.length, members: grp });
        } else {
          clusters.push({ kind: 'single', x: cur.x, members: grp });
        }
        ci = j;
      }
      return { items: items, clusters: clusters, maxIdx: maxIdx, is4k: is4k };
    }

    function drawBookmarkFlagShape(ctx, cx, topY, fw, fh, dpr, opts) {
      var o = opts || {};
      var hw = fw * 0.5;
      var notchY = topY + fh * 0.72;
      var bottomY = topY + fh;
      ctx.save();
      if (o.glow) {
        ctx.shadowColor = o.glow;
        ctx.shadowBlur = 7 * dpr;
      }
      ctx.beginPath();
      ctx.moveTo(cx - hw, topY);
      ctx.lineTo(cx + hw, topY);
      ctx.lineTo(cx + hw, bottomY);
      ctx.lineTo(cx, notchY);
      ctx.lineTo(cx - hw, bottomY);
      ctx.closePath();

      if (o.halo) {
        ctx.strokeStyle = o.halo;
        ctx.lineWidth = Math.max(2, 3.6 * dpr);
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
      ctx.fillStyle = o.fill || '#FDE047';
      ctx.fill();
      ctx.strokeStyle = o.border || '#F59E0B';
      ctx.lineWidth = Math.max(1, (o.active ? 2.0 : 1.4) * dpr);
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      if (o.hasV2 && o.v2Dot) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx + hw + 1 * dpr, topY + 2 * dpr, Math.max(2, 2.5 * dpr), 0, Math.PI * 2);
        ctx.fillStyle = o.halo || '#080B10';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx + hw + 1 * dpr, topY + 2 * dpr, Math.max(1.4, 1.8 * dpr), 0, Math.PI * 2);
        ctx.fillStyle = o.v2Dot;
        ctx.fill();
        ctx.restore();
      }
    }

    function drawBookmarkStemsAndPlayhead(ctx, w, h, dpr) {
      var ds = state.dataset;
      if (!ds || !Array.isArray(ds.frames) || ds.frames.length < 2) return;
      var maxIdx = ds.frames.length - 1;
      var pal = getBookmarkPalette();
      var bms = Array.isArray(state.bookmarks) ? state.bookmarks : [];
      var activeId = state.activeBookmarkId || null;
      var hoverId = rt._hoveredBookmarkId || null;
      var stemW = ((w / dpr) >= 2000 ? 2.0 : 1.5) * dpr;

      for (var i = 0; i < bms.length; i++) {
        var bm = bms[i];
        if (!bm) continue;
        var fi = Math.max(0, Math.min(maxIdx, bm.frameIndex || 0));
        var x = Math.round((fi / maxIdx) * w) + 0.5;
        var isHi = (bm.id === activeId || bm.id === hoverId);
        if (typeof bm.endFrameIndex === 'number' && isFinite(bm.endFrameIndex) && bm.endFrameIndex > fi) {
          var xe = Math.round((Math.min(maxIdx, bm.endFrameIndex) / maxIdx) * w) + 0.5;
          ctx.fillStyle = pal.spanFill;
          ctx.fillRect(x, 0, Math.max(2, xe - x), h);
        }
        ctx.save();
        ctx.strokeStyle = pal.halo;
        ctx.lineWidth = stemW + 2.0 * dpr;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();

        ctx.strokeStyle = isHi ? pal.core : pal.fill;
        ctx.globalAlpha = isHi ? 1.0 : 0.72;
        ctx.lineWidth = stemW;
        if (!isHi) ctx.setLineDash([3 * dpr, 2 * dpr]);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
        ctx.restore();
      }

      var px = Math.round((Math.max(0, Math.min(maxIdx, state.currentIndex || 0)) / maxIdx) * w) + 0.5;
      ctx.fillStyle = pal.halo;
      ctx.fillRect(px - 1.75 * dpr, 0, 3.5 * dpr, h);
      ctx.fillStyle = pal.playhead;
      ctx.fillRect(px - 0.75 * dpr, 0, 1.5 * dpr, h);
    }

    function renderBookmarkRail() {
      var canvas = els.bookmarkRailCanvas;
      if (!canvas) return;
      if (!rt._bmRailRoBound && typeof ResizeObserver === 'function') {
        rt._bmRailRoBound = true;
        try {
          rt._bmRailRo = new ResizeObserver(function (entries) {
            if (entries && entries[0] && entries[0].contentRect) {
              var cr = entries[0].contentRect;
              if (cr.width > 0) rt._bmRailCssW = cr.width;
              if (cr.height > 0) rt._bmRailCssH = cr.height;
              if (!rt._bmRailRoRaf) {
                rt._bmRailRoRaf = window.requestAnimationFrame(function () {
                  rt._bmRailRoRaf = null;
                  renderBookmarkRail();
                });
              }
            }
          });
          rt._bmRailRo.observe(canvas);
        } catch (e) {}
      }
      if (!(rt._bmRailCssW > 0)) {
        var rInit = canvas.getBoundingClientRect();
        rt._bmRailCssW = rInit.width || 300;
        rt._bmRailCssH = rInit.height || 20;
      }
      var dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      var w = Math.max(100, Math.floor((rt._bmRailCssW || 300) * dpr));
      var h = Math.max(14, Math.floor((rt._bmRailCssH || 20) * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      var ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#090D14';
      ctx.fillRect(0, 0, w, h);

      rt.timelineBmHitRegions = [];
      rt._bmClusterCount = 0;

      var ds = state.dataset;
      if (!ds || !Array.isArray(ds.frames) || ds.frames.length < 2) return;

      var pal = getBookmarkPalette();
      var layout = computeBookmarkLayout(w, dpr);
      var fw = (layout.is4k ? 15 : 12) * dpr;
      var fh = Math.min(h - 3 * dpr, (layout.is4k ? 17 : 14) * dpr);
      var topY = Math.max(1.5 * dpr, Math.round((h - fh) * 0.5));
      var hitHalf = 12 * dpr;

      if (layout.items.length === 0) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.font = Math.round((layout.is4k ? 10 : 8.5) * dpr) + 'px Consolas, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(state.language === 'fr' ? 'Double-clic ou B : ajouter un signet' : 'Double-click or B: add bookmark', 8 * dpr, h * 0.5);
      }

      var evs = Array.isArray(ds.eventsIndex) ? ds.eventsIndex : [];
      for (var ei = 0; ei < evs.length; ei++) {
        var ev = evs[ei];
        if (!ev || String(ev.shortType || '').toUpperCase().indexOf('BOOKMARK') < 0) continue;
        var gx = Math.round((Math.max(0, Math.min(layout.maxIdx, ev.frameIndex || 0)) / layout.maxIdx) * w) + 0.5;
        drawBookmarkFlagShape(ctx, gx, topY + 1 * dpr, Math.round(fw * 0.82), Math.round(fh * 0.82), dpr, {
          fill: '#0E121A',
          border: pal.grpcBorder,
          halo: pal.halo,
          active: false
        });
        rt.timelineBmHitRegions.push({ kind: 'grpc', x: gx, halfW: 9 * dpr, frameIndex: ev.frameIndex, label: ev.rawType || 'gRPC Bookmark', relTimeSec: ev.relTimeSec || 0 });
      }

      for (var si = 0; si < layout.clusters.length; si++) {
        var clSpan = layout.clusters[si];
        if (clSpan.kind !== 'interval') continue;
        var bmS = clSpan.members[0].bm;
        ctx.fillStyle = pal.spanFill;
        ctx.fillRect(clSpan.x, 0, Math.max(2, clSpan.xEnd - clSpan.x), h);
        ctx.fillStyle = pal.halo;
        ctx.fillRect(clSpan.x, topY + fh * 0.35 - 1 * dpr, Math.max(2, clSpan.xEnd - clSpan.x), 5 * dpr);
        ctx.fillStyle = pal.bridge;
        ctx.fillRect(clSpan.x, topY + fh * 0.35, Math.max(2, clSpan.xEnd - clSpan.x), 3 * dpr);
        if ((clSpan.xEnd - clSpan.x) >= 64 * dpr) {
          ctx.save();
          ctx.font = 'bold ' + Math.round((layout.is4k ? 10 : 8.5) * dpr) + 'px Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          var midS = (clSpan.x + clSpan.xEnd) * 0.5;
          var spanLbl = String(bmS.label || 'A-B').slice(0, 14);
          var twS = ctx.measureText(spanLbl).width + 6 * dpr;
          ctx.fillStyle = 'rgba(14, 18, 26, 0.92)';
          ctx.fillRect(midS - twS * 0.5, topY, twS, fh * 0.85);
          ctx.fillStyle = pal.fill;
          ctx.fillText(spanLbl, midS, topY + fh * 0.44);
          ctx.restore();
        }
      }

      var showInlineLabels = layout.items.length > 0 && layout.items.length <= 5;
      for (var ci = 0; ci < layout.clusters.length; ci++) {
        var cl = layout.clusters[ci];
        if (cl.kind === 'cluster') {
          rt._bmClusterCount++;
          var isClAct = false;
          for (var cm = 0; cm < cl.members.length; cm++) {
            if (cl.members[cm].bm.id === state.activeBookmarkId || cl.members[cm].bm.id === rt._hoveredBookmarkId) { isClAct = true; break; }
          }
          drawBookmarkFlagShape(ctx, cl.x + 3 * dpr, Math.max(1, topY - 1 * dpr), fw, fh, dpr, {
            fill: '#1C2331',
            border: pal.border,
            halo: pal.halo
          });
          drawBookmarkFlagShape(ctx, cl.x, topY, fw, fh, dpr, {
            fill: isClAct ? pal.activeFill : pal.fill,
            border: pal.border,
            halo: pal.halo,
            active: isClAct,
            glow: isClAct ? pal.activeGlow : null
          });
          var badgeTxt = String(cl.members.length);
          ctx.save();
          var bx = cl.x + fw * 0.52;
          var by = topY + 2 * dpr;
          ctx.beginPath();
          ctx.arc(bx, by, 5.2 * dpr, 0, Math.PI * 2);
          ctx.fillStyle = pal.halo;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(bx, by, 4.4 * dpr, 0, Math.PI * 2);
          ctx.fillStyle = pal.border;
          ctx.fill();
          ctx.fillStyle = '#080B10';
          ctx.font = 'bold ' + Math.round(7.5 * dpr) + 'px Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeTxt, bx, by + 0.5 * dpr);
          ctx.restore();
          rt.timelineBmHitRegions.push({ kind: 'cluster', x: cl.x, halfW: hitHalf + 2 * dpr, members: cl.members });
        } else {
          var mem = cl.members[0];
          var bm = mem.bm;
          var isAct = bm.id === state.activeBookmarkId;
          var isHov = bm.id === rt._hoveredBookmarkId;
          var hasV2 = Array.isArray(bm.annotations_2d) && bm.annotations_2d.length > 0;
          var bump = isHov ? 1.5 * dpr : 0;
          if (cl.kind === 'interval') {
            drawBookmarkFlagShape(ctx, cl.x, topY - bump * 0.5, fw * 0.9 + bump, fh + bump, dpr, {
              fill: (isAct || isHov) ? pal.activeFill : pal.fill,
              border: pal.border,
              halo: pal.halo,
              active: isAct || isHov,
              glow: (isAct || isHov) ? pal.activeGlow : null,
              hasV2: hasV2,
              v2Dot: pal.v2Dot
            });
            drawBookmarkFlagShape(ctx, cl.xEnd, topY, fw * 0.8, fh, dpr, {
              fill: isAct ? pal.activeFill : pal.fill,
              border: pal.border,
              halo: pal.halo,
              active: isAct
            });
            rt.timelineBmHitRegions.push({ kind: 'bm', x: cl.x, halfW: hitHalf, bm: bm, frameIndex: mem.fi });
            rt.timelineBmHitRegions.push({ kind: 'bm', x: cl.xEnd, halfW: hitHalf, bm: bm, frameIndex: bm.endFrameIndex });
          } else {
            drawBookmarkFlagShape(ctx, cl.x, topY - bump * 0.5, fw + bump, fh + bump, dpr, {
              fill: (isAct || isHov) ? pal.activeFill : pal.fill,
              border: pal.border,
              halo: pal.halo,
              active: isAct || isHov,
              glow: (isAct || isHov) ? pal.activeGlow : null,
              hasV2: hasV2,
              v2Dot: pal.v2Dot
            });
            rt.timelineBmHitRegions.push({ kind: 'bm', x: cl.x, halfW: hitHalf, bm: bm, frameIndex: mem.fi });
          }
          if (showInlineLabels && cl.kind === 'single') {
            var nextX = (ci + 1 < layout.clusters.length) ? layout.clusters[ci + 1].x : w;
            if ((nextX - cl.x) >= 76 * dpr) {
              var lblTxt = String(bm.label || '').slice(0, 12);
              if (lblTxt) {
                ctx.save();
                ctx.font = 'bold ' + Math.round((layout.is4k ? 10 : 8.5) * dpr) + 'px Consolas, monospace';
                var lTw = ctx.measureText(lblTxt).width + 6 * dpr;
                var lx = cl.x + fw * 0.6 + 3 * dpr;
                if (lx + lTw < w - 4 * dpr) {
                  ctx.fillStyle = 'rgba(14, 18, 26, 0.90)';
                  ctx.fillRect(lx, topY + 1 * dpr, lTw, fh - 2 * dpr);
                  ctx.fillStyle = isAct ? '#FFFFFF' : pal.fill;
                  ctx.textAlign = 'left';
                  ctx.textBaseline = 'middle';
                  ctx.fillText(lblTxt, lx + 3 * dpr, topY + fh * 0.52);
                }
                ctx.restore();
              }
            }
          }
        }
      }

      var pxR = Math.round((Math.max(0, Math.min(layout.maxIdx, state.currentIndex || 0)) / layout.maxIdx) * w) + 0.5;
      ctx.fillStyle = pal.halo;
      ctx.fillRect(pxR - 1.75 * dpr, 0, 3.5 * dpr, h);
      ctx.fillStyle = pal.playhead;
      ctx.fillRect(pxR - 0.75 * dpr, 0, 1.5 * dpr, h);
    }

    function openBookmarkContextMenu(anchorPct, members, allowEdit) {
      var menu = els.bookmarkClusterMenu;
      if (!menu || !Array.isArray(members) || !members.length) return;
      var fr = state.language === 'fr';
      var html = '<div class="popover-title">' + (members.length > 1 ? (fr ? (members.length + ' signets ici') : (members.length + ' bookmarks here')) : (fr ? 'Signet' : 'Bookmark')) + '</div>';
      for (var i = 0; i < members.length; i++) {
        var bm = members[i].bm || members[i];
        if (!bm) continue;
        var spanTxt = (typeof bm.endFrameIndex === 'number' && bm.endFrameIndex > bm.frameIndex) ? ' [A\u2013B]' : '';
        var v2Txt = (Array.isArray(bm.annotations_2d) && bm.annotations_2d.length) ? (' \u00b7 2D:' + bm.annotations_2d.length) : '';
        html += '<div class="tl-bm-row' + (bm.id === state.activeBookmarkId ? ' is-active' : '') + '">' +
          '<button type="button" class="tl-bm-jump" data-cm-jump="' + escapeHtml(bm.id) + '">' + escapeHtml(fmtClock(bm.relTimeSec || 0) + ' \u00b7 ' + (bm.label || 'Bookmark') + spanTxt + v2Txt) + '</button>' +
          '<button type="button" class="mini-btn" data-cm-del="' + escapeHtml(bm.id) + '" title="' + (fr ? 'Supprimer' : 'Delete') + '">&times;</button>' +
        '</div>';
      }
      if (allowEdit && members.length === 1) {
        var singleBm = members[0].bm || members[0];
        var canLoop = (state.loopA !== null && state.loopB !== null && state.loopB > state.loopA);
        html += '<input type="text" class="tl-bm-rename-input" data-cm-rename-input="' + escapeHtml(singleBm.id) + '" value="' + escapeHtml(singleBm.label || '') + '" maxlength="64" aria-label="' + (fr ? 'Renommer le signet' : 'Rename bookmark') + '">' +
          '<div class="tl-bm-action-row">' +
            (canLoop ? ('<button type="button" class="mini-btn" data-cm-loop="' + escapeHtml(singleBm.id) + '">' + (fr ? '\u00c9tendre [A\u2013B]' : 'Set [A\u2013B]') + '</button>') : '') +
            '<button type="button" class="mini-btn" data-cm-save="' + escapeHtml(singleBm.id) + '">' + (fr ? 'Renommer' : 'Save') + '</button>' +
          '</div>';
      }
      menu.innerHTML = html;
      setPctClass(menu, 'u-l-', clampPctInt(anchorPct));
      menu.setAttribute('data-tip-align', anchorPct <= 18 ? 'left' : (anchorPct >= 82 ? 'right' : 'center'));
      menu.classList.remove('hidden');

      var jBtns = menu.querySelectorAll('[data-cm-jump]');
      for (var ji = 0; ji < jBtns.length; ji++) {
        jBtns[ji].addEventListener('click', function () {
          var id = this.getAttribute('data-cm-jump');
          menu.classList.add('hidden');
          if (actions.activateBookmark) actions.activateBookmark(id);
        });
      }
      var dBtns = menu.querySelectorAll('[data-cm-del]');
      for (var di = 0; di < dBtns.length; di++) {
        dBtns[di].addEventListener('click', function () {
          var id = this.getAttribute('data-cm-del');
          menu.classList.add('hidden');
          if (actions.removeBookmark) actions.removeBookmark(id);
        });
      }
      var sBtns = menu.querySelectorAll('[data-cm-save]');
      for (var si = 0; si < sBtns.length; si++) {
        sBtns[si].addEventListener('click', function () {
          var id = this.getAttribute('data-cm-save');
          var inp = menu.querySelector('[data-cm-rename-input]');
          if (inp && actions.renameBookmark) actions.renameBookmark(id, inp.value);
          menu.classList.add('hidden');
        });
      }
      var lBtns = menu.querySelectorAll('[data-cm-loop]');
      for (var li = 0; li < lBtns.length; li++) {
        lBtns[li].addEventListener('click', function () {
          var id = this.getAttribute('data-cm-loop');
          if (actions.convertBookmarkToLoop) actions.convertBookmarkToLoop(id);
          menu.classList.add('hidden');
        });
      }
      var rInp = menu.querySelector('[data-cm-rename-input]');
      if (rInp) {
        rInp.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            var id = this.getAttribute('data-cm-rename-input');
            if (actions.renameBookmark) actions.renameBookmark(id, this.value);
            menu.classList.add('hidden');
          } else if (ev.key === 'Escape') {
            menu.classList.add('hidden');
          }
        });
      }
    }

    function bindBookmarkRailEvents() {
      var canvas = els.bookmarkRailCanvas;
      if (!canvas || canvas.getAttribute('data-bound') === '1') return;
      canvas.setAttribute('data-bound', '1');

      function findHit(e) {
        var rect = canvas.getBoundingClientRect();
        if (rect.width <= 0) return null;
        var dpr = canvas.width / rect.width;
        var mx = (e.clientX - rect.left) * dpr;
        var regs = Array.isArray(rt.timelineBmHitRegions) ? rt.timelineBmHitRegions : [];
        var best = null;
        var bestDist = Infinity;
        for (var i = 0; i < regs.length; i++) {
          var rg = regs[i];
          var d = Math.abs(mx - rg.x);
          if (d <= rg.halfW && d < bestDist) {
            best = rg;
            bestDist = d;
          }
        }
        return { hit: best, pct: Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)), t: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) };
      }

      canvas.addEventListener('mousemove', function (e) {
        var info = findHit(e);
        if (!info) return;
        var h = info.hit;
        var nextId = (h && h.kind === 'bm' && h.bm) ? h.bm.id : null;
        if (nextId !== rt._hoveredBookmarkId) {
          rt._hoveredBookmarkId = nextId;
          renderBookmarkRail();
          updatePhaseRibbonPlayhead();
        }
        canvas.classList.toggle('is-hover-marker', Boolean(h));
        if (!h) {
          if (els.timelineTooltip) els.timelineTooltip.classList.add('hidden');
          return;
        }
        var fr = state.language === 'fr';
        if (h.kind === 'cluster') {
          setTooltipAnchored(els.timelineTooltip, info.pct,
            '<strong>' + h.members.length + (fr ? ' signets group\u00e9s' : ' clustered bookmarks') + '</strong> <span>' + (fr ? 'Clic pour choisir' : 'Click to pick') + '</span>');
        } else if (h.kind === 'grpc') {
          setTooltipAnchored(els.timelineTooltip, info.pct,
            '<strong>' + escapeHtml(h.label) + '</strong> <span>' + escapeHtml(fmtClock(h.relTimeSec || 0)) + ' (gRPC)</span>');
        } else if (h.bm) {
          var bm = h.bm;
          var span = (typeof bm.endFrameIndex === 'number' && bm.endFrameIndex > bm.frameIndex && isFinite(bm.tEndSec))
            ? (' [A\u2013B \u00b7 ' + fmtClock(bm.tEndSec) + ']') : '';
          var v2 = (Array.isArray(bm.annotations_2d) && bm.annotations_2d.length) ? (' \u00b7 2D:' + bm.annotations_2d.length) : '';
          var note = bm.note ? (' \u00b7 ' + String(bm.note).slice(0, 42)) : '';
          var hint = fr ? 'Clic: activer \u00b7 Clic droit: \u00e9diter' : 'Click: jump \u00b7 Right-click: edit';
          setTooltipAnchored(els.timelineTooltip, info.pct,
            '<strong>&#128278; ' + escapeHtml(bm.label || 'Bookmark') + '</strong> <span>' + escapeHtml(fmtClock(bm.relTimeSec || 0) + span + v2 + note + ' \u00b7 ' + hint) + '</span>');
        }
      });

      canvas.addEventListener('mouseleave', function () {
        if (rt._hoveredBookmarkId) {
          rt._hoveredBookmarkId = null;
          renderBookmarkRail();
          updatePhaseRibbonPlayhead();
        }
        canvas.classList.remove('is-hover-marker');
        if (els.timelineTooltip) els.timelineTooltip.classList.add('hidden');
      });

      canvas.addEventListener('click', function (e) {
        var info = findHit(e);
        if (!info) return;
        if (info.hit) {
          e.stopPropagation();
          if (info.hit.kind === 'cluster') {
            openBookmarkContextMenu(info.pct, info.hit.members, false);
          } else if (info.hit.kind === 'bm' && info.hit.bm) {
            if (els.bookmarkClusterMenu) els.bookmarkClusterMenu.classList.add('hidden');
            if (actions.activateBookmark) actions.activateBookmark(info.hit.bm.id);
          } else if (info.hit.kind === 'grpc') {
            actions.pause();
            seek(info.hit.frameIndex);
          }
          return;
        }
        if (els.bookmarkClusterMenu) els.bookmarkClusterMenu.classList.add('hidden');
        var ds = state.dataset;
        if (ds && Array.isArray(ds.frames) && ds.frames.length > 1) {
          actions.pause();
          seek(Math.round(info.t * (ds.frames.length - 1)));
        }
      });

      canvas.addEventListener('dblclick', function (e) {
        var info = findHit(e);
        if (!info || info.hit) return;
        var ds = state.dataset;
        if (!ds || !Array.isArray(ds.frames) || ds.frames.length < 2 || !actions.addBookmark) return;
        var fi = Math.round(info.t * (ds.frames.length - 1));
        actions.addBookmark(undefined, fi);
      });

      canvas.addEventListener('contextmenu', function (e) {
        var info = findHit(e);
        if (!info || !info.hit || info.hit.kind === 'grpc') return;
        e.preventDefault();
        e.stopPropagation();
        if (info.hit.kind === 'cluster') {
          openBookmarkContextMenu(info.pct, info.hit.members, false);
        } else if (info.hit.kind === 'bm' && info.hit.bm) {
          openBookmarkContextMenu(info.pct, [{ bm: info.hit.bm }], true);
        }
      });
    }

    function bindTimelinePhaseEvents() {
      var canvas = els.timelinePhaseCanvas;
      if (!canvas || canvas.getAttribute('data-bound') === '1') return;
      canvas.setAttribute('data-bound', '1');

      function findPhaseHit(e) {
        var rect = canvas.getBoundingClientRect();
        if (rect.width <= 0) return null;
        var dpr = canvas.width / rect.width;
        var mx = (e.clientX - rect.left) * dpr;
        var regs = Array.isArray(rt.timelinePhaseHitRegions) ? rt.timelinePhaseHitRegions : [];
        var best = null;
        var bestScore = Infinity;
        for (var i = 0; i < regs.length; i++) {
          var rg = regs[i];
          var d = Math.abs(mx - rg.x);
          if (d <= rg.halfW) {
            var score = (rg.level || 3) * 100 + d;
            if (score < bestScore) { bestScore = score; best = rg; }
          }
        }
        return { hit: best, pct: Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)), t: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) };
      }

      canvas.addEventListener('mousemove', function (e) {
        var info = findPhaseHit(e);
        if (!info) return;
        canvas.classList.toggle('is-hover-marker', Boolean(info.hit));
        if (!info.hit) {
          if (els.timelineTooltip) els.timelineTooltip.classList.add('hidden');
          return;
        }
        var h = info.hit;
        setTooltipAnchored(els.timelineTooltip, info.pct,
          '<strong>' + escapeHtml(h.label) + '</strong> <span>' + escapeHtml(fmtClock(h.relTimeSec || 0) + (h.sub ? (' \u00b7 ' + h.sub) : '')) + '</span>');
      });

      canvas.addEventListener('mouseleave', function () {
        canvas.classList.remove('is-hover-marker');
        if (els.timelineTooltip) els.timelineTooltip.classList.add('hidden');
      });

      canvas.addEventListener('click', function (e) {
        var info = findPhaseHit(e);
        if (!info) return;
        actions.pause();
        if (info.hit && isFinite(info.hit.frameIndex)) {
          seek(info.hit.frameIndex);
          return;
        }
        var ds = state.dataset;
        if (ds && Array.isArray(ds.frames) && ds.frames.length > 1) {
          seek(Math.round(info.t * (ds.frames.length - 1)));
        }
      });
    }

    function jumpBookmark(dir) {
      var bms = Array.isArray(state.bookmarks) ? state.bookmarks.slice() : [];
      if (!bms.length) return null;
      bms.sort(function (a, b) { return (a.frameIndex || 0) - (b.frameIndex || 0); });
      var cur = state.currentIndex || 0;
      var pick = null;
      if (dir < 0) {
        for (var i = bms.length - 1; i >= 0; i--) {
          if ((bms[i].frameIndex || 0) < cur) { pick = bms[i]; break; }
        }
        if (!pick) pick = bms[bms.length - 1];
      } else {
        for (var j = 0; j < bms.length; j++) {
          if ((bms[j].frameIndex || 0) > cur) { pick = bms[j]; break; }
        }
        if (!pick) pick = bms[0];
      }
      if (pick && actions.activateBookmark) return actions.activateBookmark(pick.id);
      return null;
    }

    function syncTimelineBookmarkControls() {
      var bms = Array.isArray(state.bookmarks) ? state.bookmarks : [];
      var hasBm = bms.length > 0;
      if (els.btnTlPrevBookmark) els.btnTlPrevBookmark.classList.toggle('hidden', !hasBm);
      if (els.btnTlNextBookmark) els.btnTlNextBookmark.classList.toggle('hidden', !hasBm);
      if (els.btnTlBookmarkList) els.btnTlBookmarkList.classList.toggle('hidden', !hasBm);
      if (els.tlBookmarkCount) els.tlBookmarkCount.textContent = String(bms.length);
      if (els.tlBookmarkPopover && !els.tlBookmarkPopover.classList.contains('hidden')) {
        renderTimelineBookmarkPopover();
      }
    }

    function renderTimelineBookmarkPopover() {
      var pop = els.tlBookmarkPopover;
      if (!pop) return;
      var fr = state.language === 'fr';
      var bms = Array.isArray(state.bookmarks) ? state.bookmarks.slice() : [];
      bms.sort(function (a, b) { return (a.frameIndex || 0) - (b.frameIndex || 0); });
      if (!bms.length) {
        pop.innerHTML = '<div class="popover-title">' + (fr ? 'Aucun signet' : 'No bookmarks') + '</div>';
        return;
      }
      var html = '<div class="popover-title">' + (fr ? ('Signets (' + bms.length + ')') : ('Bookmarks (' + bms.length + ')')) + '</div>';
      for (var i = 0; i < bms.length; i++) {
        var bm = bms[i];
        var spanTxt = (typeof bm.endFrameIndex === 'number' && bm.endFrameIndex > bm.frameIndex) ? ' [A\u2013B]' : '';
        html += '<div class="tl-bm-row' + (bm.id === state.activeBookmarkId ? ' is-active' : '') + '">' +
          '<button type="button" class="tl-bm-jump" data-pop-jump="' + escapeHtml(bm.id) + '">' + escapeHtml(fmtClock(bm.relTimeSec || 0) + ' \u00b7 ' + (bm.label || 'Bookmark') + spanTxt) + '</button>' +
          '<button type="button" class="mini-btn" data-pop-del="' + escapeHtml(bm.id) + '" title="' + (fr ? 'Supprimer' : 'Delete') + '">&times;</button>' +
        '</div>';
      }
      pop.innerHTML = html;
      var jBtns = pop.querySelectorAll('[data-pop-jump]');
      for (var ji = 0; ji < jBtns.length; ji++) {
        jBtns[ji].addEventListener('click', function () {
          var id = this.getAttribute('data-pop-jump');
          pop.classList.add('hidden');
          if (els.btnTlBookmarkList) els.btnTlBookmarkList.setAttribute('aria-expanded', 'false');
          if (actions.activateBookmark) actions.activateBookmark(id);
        });
      }
      var dBtns = pop.querySelectorAll('[data-pop-del]');
      for (var di = 0; di < dBtns.length; di++) {
        dBtns[di].addEventListener('click', function () {
          var id = this.getAttribute('data-pop-del');
          if (actions.removeBookmark) actions.removeBookmark(id);
        });
      }
    }

    function bindTimelineBookmarkControls() {
      if (els.btnTlAddBookmark && els.btnTlAddBookmark.getAttribute('data-bound') !== '1') {
        els.btnTlAddBookmark.setAttribute('data-bound', '1');
        els.btnTlAddBookmark.addEventListener('click', function () {
          if (actions.addBookmark) actions.addBookmark();
        });
      }
      if (els.btnTlPrevBookmark && els.btnTlPrevBookmark.getAttribute('data-bound') !== '1') {
        els.btnTlPrevBookmark.setAttribute('data-bound', '1');
        els.btnTlPrevBookmark.addEventListener('click', function () { jumpBookmark(-1); });
      }
      if (els.btnTlNextBookmark && els.btnTlNextBookmark.getAttribute('data-bound') !== '1') {
        els.btnTlNextBookmark.setAttribute('data-bound', '1');
        els.btnTlNextBookmark.addEventListener('click', function () { jumpBookmark(1); });
      }
      if (els.btnTlBookmarkList && els.tlBookmarkPopover && els.btnTlBookmarkList.getAttribute('data-bound') !== '1') {
        els.btnTlBookmarkList.setAttribute('data-bound', '1');
        els.btnTlBookmarkList.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var wasHidden = els.tlBookmarkPopover.classList.contains('hidden');
          if (actions.closeAllPopovers) actions.closeAllPopovers();
          if (wasHidden) {
            renderTimelineBookmarkPopover();
            els.tlBookmarkPopover.classList.remove('hidden');
            els.btnTlBookmarkList.setAttribute('aria-expanded', 'true');
          }
        });
        els.tlBookmarkPopover.addEventListener('click', function (ev) { ev.stopPropagation(); });
      }
    }

    function getTimelineBookmarkDiagnostics() {
      var regs = Array.isArray(rt.timelineBmHitRegions) ? rt.timelineBmHitRegions : [];
      return {
        count: Array.isArray(state.bookmarks) ? state.bookmarks.length : 0,
        clusters: rt._bmClusterCount || 0,
        hitRegions: regs.length
      };
    }

    function renderTimelinePhaseCanvas() {
      if (els.timelineLegendMulti) {
        if (state.players && state.players.length >= 2) els.timelineLegendMulti.classList.remove('hidden');
        else els.timelineLegendMulti.classList.add('hidden');
      }
      var canvas = els.timelinePhaseCanvas;
      if (!canvas) return;
      var ctx = canvas.getContext('2d');
      if (!ctx) return;
      var rect = canvas.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.max(100, Math.floor((rect.width || 300) * dpr));
      var h = Math.max(18, Math.floor((rect.height || 22) * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        rt._tlPhaseBgKey = null;
      }

      var ds = state.dataset;
      if (!ds || !Array.isArray(ds.frames) || ds.frames.length < 2) {
        ctx.clearRect(0, 0, w, h);
        rt.timelinePhaseHitRegions = [];
        renderBookmarkRail();
        renderPhaseRibbon();
        return;
      }

      var maxIdx = ds.frames.length - 1;
      var isMulti = Boolean(state.players && state.players.length >= 2 && state.masterEndMs > state.masterStartMs);
      var pal = getBookmarkPalette();
      var cEvsLen = (ds.combatEventsIndex && ds.combatEventsIndex.length) || 0;
      var hlLen = (state.highlights && state.highlights.length) || 0;
      var bgKey = [
        w, h, ds.frames.length, state.theme || 'default',
        isMulti ? state.players.length : 0,
        cEvsLen, hlLen,
        state.activeChapterIndex === null ? 'n' : state.activeChapterIndex,
        state.loopA === null ? 'n' : state.loopA,
        state.loopB === null ? 'n' : state.loopB,
        state.loopEnabled ? 1 : 0,
        state.duelDebrief && typeof state.duelDebrief.cpaPovFrameIndex === 'number' ? state.duelDebrief.cpaPovFrameIndex : 'n'
      ].join('|');

      function idxToX(idx) {
        return Math.max(0, Math.min(w, (idx / maxIdx) * w));
      }

      if (!rt._tlPhaseBgCanvas) rt._tlPhaseBgCanvas = document.createElement('canvas');
      var bgC = rt._tlPhaseBgCanvas;
      if (rt._tlPhaseBgDs !== ds || rt._tlPhaseBgKey !== bgKey || bgC.width !== w || bgC.height !== h) {
        bgC.width = w;
        bgC.height = h;
        var bCtx = bgC.getContext('2d');
        rt.timelinePhaseHitRegions = [];
        if (bCtx) {
          bCtx.clearRect(0, 0, w, h);
          bCtx.fillStyle = '#0A0E15';
          bCtx.fillRect(0, 0, w, h);

          var multiAreaH = isMulti ? Math.min(Math.round(h * 0.36), state.players.length * Math.max(3, Math.round(4 * dpr))) : 0;
          var mainH = h - multiAreaH;
          var glyphY = Math.round(mainH * 0.42);
          var hitBarBaseY = mainH - 1 * dpr;
          var glyphSize = ((w / dpr) >= 2000 ? 11 : 9) * dpr;

          var chapters = Array.isArray(ds.puChapters) ? ds.puChapters : [];
          for (var ci = 0; ci < chapters.length; ci++) {
            var ch = chapters[ci];
            if (ch.kind !== 'qt' && ch.kind !== 'jump_point') continue;
            var cx0 = idxToX(ch.startIndex);
            var cx1 = idxToX(ch.endIndex);
            bCtx.fillStyle = ch.kind === 'qt' ? 'rgba(148, 163, 184, 0.14)' : 'rgba(167, 139, 250, 0.16)';
            bCtx.fillRect(cx0, 0, Math.max(2, cx1 - cx0), mainH);
          }

          var cEvs = Array.isArray(ds.combatEventsIndex) ? ds.combatEventsIndex : [];
          var binCount = Math.max(24, Math.min(480, Math.floor(w / (4 * dpr))));
          var hullBins = new Float32Array(binCount);
          var shieldBins = new Float32Array(binCount);
          var hullSampleFi = new Int32Array(binCount);
          var shieldSampleFi = new Int32Array(binCount);
          for (var cei = 0; cei < cEvs.length; cei++) {
            var cev = cEvs[cei];
            var bIdx = Math.max(0, Math.min(binCount - 1, Math.floor((cev.frameIndex / maxIdx) * binCount)));
            if (cev.category === 'hit-hull') {
              hullBins[bIdx] += 1;
              hullSampleFi[bIdx] = cev.frameIndex;
            } else if (cev.category === 'hit-shield' || cev.category === 'missile-incoming') {
              shieldBins[bIdx] += 1;
              shieldSampleFi[bIdx] = cev.frameIndex;
            }
          }
          var bw = w / binCount;
          for (var bi = 0; bi < binCount; bi++) {
            var bx = bi * bw + bw * 0.5;
            if (shieldBins[bi] > 0) {
              var shH = Math.min(Math.round(mainH * 0.42), (3 + Math.min(3, shieldBins[bi]) * 1.5) * dpr);
              bCtx.fillStyle = pal.hitShield;
              bCtx.globalAlpha = 0.72;
              bCtx.fillRect(bx - 1 * dpr, hitBarBaseY - shH, Math.max(2, 2 * dpr), shH);
              bCtx.globalAlpha = 1.0;
            }
            if (hullBins[bi] > 0) {
              var hhH = Math.min(Math.round(mainH * 0.62), (4.5 + Math.min(4, hullBins[bi]) * 1.8) * dpr);
              bCtx.fillStyle = pal.halo;
              bCtx.fillRect(bx - 2 * dpr, hitBarBaseY - hhH - 0.5 * dpr, 4 * dpr, hhH + 1 * dpr);
              bCtx.fillStyle = pal.hitHull;
              bCtx.globalAlpha = 0.90;
              bCtx.fillRect(bx - 1.25 * dpr, hitBarBaseY - hhH, Math.max(2.5, 2.5 * dpr), hhH);
              bCtx.globalAlpha = 1.0;
              var sampleF = ds.frames[hullSampleFi[bi]];
              rt.timelinePhaseHitRegions.push({
                kind: 'hit',
                level: 3,
                x: bx,
                halfW: 6 * dpr,
                frameIndex: hullSampleFi[bi],
                relTimeSec: sampleF ? sampleF.relTimeSec : 0,
                label: state.activeLens === 'fps' ? (state.language === 'fr' ? 'Touch\u00e9' : 'Hit') : (state.language === 'fr' ? 'Impact coque' : 'Hull Hit'),
                sub: hullBins[bi] > 1 ? ('x' + hullBins[bi]) : ''
              });
            }
          }

          function drawKeyGlyph(type, gx, label, fi, sec) {
            var r = glyphSize * 0.5;
            bCtx.save();
            bCtx.lineJoin = 'round';
            bCtx.lineCap = 'round';
            if (type === 'kill') {
              bCtx.beginPath();
              bCtx.moveTo(gx, glyphY - r);
              bCtx.lineTo(gx + r * 0.95, glyphY + r * 0.78);
              bCtx.lineTo(gx - r * 0.95, glyphY + r * 0.78);
              bCtx.closePath();
              bCtx.strokeStyle = pal.halo;
              bCtx.lineWidth = 3 * dpr;
              bCtx.stroke();
              bCtx.fillStyle = pal.kill;
              bCtx.fill();
            } else if (type === 'death') {
              bCtx.beginPath();
              bCtx.moveTo(gx - r * 0.78, glyphY - r * 0.78);
              bCtx.lineTo(gx + r * 0.78, glyphY + r * 0.78);
              bCtx.moveTo(gx + r * 0.78, glyphY - r * 0.78);
              bCtx.lineTo(gx - r * 0.78, glyphY + r * 0.78);
              bCtx.strokeStyle = pal.halo;
              bCtx.lineWidth = 4.2 * dpr;
              bCtx.stroke();
              bCtx.strokeStyle = pal.death;
              bCtx.lineWidth = 2.0 * dpr;
              bCtx.stroke();
            } else if (type === 'cpa') {
              bCtx.beginPath();
              bCtx.moveTo(gx, glyphY - r);
              bCtx.lineTo(gx + r, glyphY);
              bCtx.lineTo(gx, glyphY + r);
              bCtx.lineTo(gx - r, glyphY);
              bCtx.closePath();
              bCtx.strokeStyle = pal.halo;
              bCtx.lineWidth = 3 * dpr;
              bCtx.stroke();
              bCtx.fillStyle = pal.cpa;
              bCtx.fill();
              bCtx.fillStyle = '#FFF7ED';
              bCtx.beginPath();
              bCtx.arc(gx, glyphY, Math.max(1.2, r * 0.3), 0, Math.PI * 2);
              bCtx.fill();
            } else {
              bCtx.beginPath();
              bCtx.moveTo(gx, glyphY - r * 0.9);
              bCtx.lineTo(gx + r * 0.9, glyphY);
              bCtx.lineTo(gx, glyphY + r * 0.9);
              bCtx.lineTo(gx - r * 0.9, glyphY);
              bCtx.closePath();
              bCtx.strokeStyle = pal.halo;
              bCtx.lineWidth = 2.8 * dpr;
              bCtx.stroke();
              bCtx.fillStyle = type === 'best_lap' ? pal.bestLap : pal.merge;
              bCtx.fill();
            }
            bCtx.restore();
            rt.timelinePhaseHitRegions.push({
              kind: type,
              level: 2,
              x: gx,
              halfW: 9 * dpr,
              frameIndex: fi,
              relTimeSec: sec,
              label: label,
              sub: 'F' + (fi + 1)
            });
          }

          if (state.duelDebrief && typeof state.duelDebrief.cpaPovFrameIndex === 'number') {
            var cpaFi = state.duelDebrief.cpaPovFrameIndex;
            var cpaF = ds.frames[cpaFi];
            drawKeyGlyph('cpa', idxToX(cpaFi), 'CPA ' + Math.round(state.duelDebrief.cpaRangeM || 0) + 'm', cpaFi, cpaF ? cpaF.relTimeSec : 0);
          }
          if (Array.isArray(state.killEvents)) {
            for (var ki = 0; ki < state.killEvents.length; ki++) {
              var ke = state.killEvents[ki];
              if (!ke || ke.povFrameIndex === null || ke.povFrameIndex === undefined) continue;
              var keFi = Math.max(0, Math.min(maxIdx, ke.povFrameIndex));
              if (ke.kind === 'kill') drawKeyGlyph('kill', idxToX(keFi), 'Kill ' + (ke.victimName || ''), keFi, ke.relTimeSec || 0);
              else if (ke.kind === 'death') drawKeyGlyph('death', idxToX(keFi), state.language === 'fr' ? 'Mort' : 'Death', keFi, ke.relTimeSec || 0);
            }
          }
          var evIdx = Array.isArray(ds.eventsIndex) ? ds.eventsIndex : [];
          for (var ei = 0; ei < evIdx.length; ei++) {
            var ev = evIdx[ei];
            var stUp = String(ev.shortType || '').toUpperCase();
            if (stUp.indexOf('ACTOR_DEAD') >= 0 || stUp.indexOf('DOWNED') >= 0) {
              drawKeyGlyph('death', idxToX(ev.frameIndex), stUp.indexOf('DEAD') >= 0 ? (state.language === 'fr' ? 'Mort' : 'Death') : 'Downed', ev.frameIndex, ev.relTimeSec || 0);
            }
          }
          if (state.duelDebrief && Array.isArray(state.duelDebrief.merges)) {
            for (var mi = 0; mi < Math.min(4, state.duelDebrief.merges.length); mi++) {
              var mg = state.duelDebrief.merges[mi];
              var mgFi = Math.max(0, Math.min(maxIdx, mg.frameIndex || 0));
              var mgF = ds.frames[mgFi];
              drawKeyGlyph('merge', idxToX(mgFi), 'Merge ' + Math.round(mg.rangeM || 0) + 'm', mgFi, mgF ? mgF.relTimeSec : 0);
            }
          }
          if (state.raceTelemetry && state.raceTelemetry.bestLapIndex >= 0 && Array.isArray(state.raceTelemetry.laps)) {
            var bl = state.raceTelemetry.laps[state.raceTelemetry.bestLapIndex];
            if (bl) {
              var blFi = Math.max(0, Math.min(maxIdx, bl.startIndex || 0));
              var blF = ds.frames[blFi];
              drawKeyGlyph('best_lap', idxToX(blFi), state.language === 'fr' ? 'Meilleur tour' : 'Best Lap', blFi, blF ? blF.relTimeSec : 0);
            }
          }

          if (isMulti && multiAreaH > 0) {
            var spanMs = state.masterEndMs - state.masterStartMs;
            var bandH = Math.max(2, Math.floor(multiAreaH / state.players.length));
            var bandY0 = h - multiAreaH;
            var bins = Math.min(120, Math.max(40, Math.floor(w / (3 * dpr))));
            bCtx.fillStyle = 'rgba(148, 163, 184, 0.14)';
            bCtx.fillRect(0, bandY0 - 1, w, 1);
            for (var pi = 0; pi < state.players.length; pi++) {
              var ptr = state.players[pi];
              if (!ptr || !ptr.dataset || !ptr.dataset.frames || !ptr.dataset.frames.length || ptr.visible === false) continue;
              var pFrs = ptr.dataset.frames;
              var pOff = global.ScReplayParser.getEffectiveTrackOffsetMs ? global.ScReplayParser.getEffectiveTrackOffsetMs(ptr) : (ptr.timeOffsetMs || 0);
              var px0 = Math.max(0, Math.min(w, ((pFrs[0].syncTimeMs + pOff - state.masterStartMs) / spanMs) * w));
              var px1 = Math.max(px0 + 2, Math.min(w, ((pFrs[pFrs.length - 1].syncTimeMs + pOff - state.masterStartMs) / spanMs) * w));
              var tcP = global.ScReplayParser.getTeamColor(ptr.team);
              var baseColP = ptr.id === state.activePlayerId ? 'rgba(62, 200, 214, 0.88)' : (tcP ? tcP.hex : 'rgba(148, 163, 184, 0.65)');
              var yStrip = bandY0 + pi * bandH;
              var hStrip = Math.max(1.5, bandH - 1);
              bCtx.fillStyle = baseColP;
              bCtx.fillRect(px0, yStrip, px1 - px0, hStrip);
              var pCbt = ptr.dataset.combatEventsIndex || [];
              var binW = w / bins;
              for (var hc = 0; hc < pCbt.length; hc++) {
                var ce = pCbt[hc];
                if (ce.category !== 'hit-shield' && ce.category !== 'hit-hull') continue;
                var cf = pFrs[ce.frameIndex];
                if (!cf) continue;
                var bI = Math.floor(((cf.syncTimeMs + pOff - state.masterStartMs) / spanMs) * bins);
                if (bI >= 0 && bI < bins) {
                  bCtx.fillStyle = pal.hitHull;
                  bCtx.fillRect(bI * binW, yStrip, Math.max(1.5, binW), hStrip);
                }
              }
            }
          }
        }
        rt._tlPhaseBgDs = ds;
        rt._tlPhaseBgKey = bgKey;
      }

      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(bgC, 0, 0);
      drawBookmarkStemsAndPlayhead(ctx, w, h, dpr);
      renderBookmarkRail();
      renderPhaseRibbon();
    }

    function getPhaseRibbonPalette() {
      var cb = document.documentElement && document.documentElement.getAttribute('data-theme') === 'colorblind';
      if (cb) {
        return {
          flight: '#E69F00',
          qt: '#CC79A7',
          qtHatch: '#F5D0E6',
          fps: '#56B4E9',
          ship: '#009E73',
          gap: '#64748B',
          gapHatch: '#E2E8F0',
          loop: '#F0E442',
          playhead: '#F8FAFC'
        };
      }
      return {
        flight: '#D97706',
        qt: '#8B5CF6',
        qtHatch: '#DDD6FE',
        fps: '#3EC8D6',
        ship: '#34D399',
        gap: '#475569',
        gapHatch: '#94A3B8',
        loop: '#F59E0B',
        playhead: '#F8FAFC'
      };
    }

    function buildPhaseRibbonSegments(ds) {
      if (!ds || !Array.isArray(ds.frames) || ds.frames.length < 2) {
        rt.phaseRibbonSegments = [];
        return rt.phaseRibbonSegments;
      }
      var frames = ds.frames;
      var n = frames.length;
      var chapters = Array.isArray(ds.puChapters) ? ds.puChapters : [];
      var gaps = Array.isArray(ds.timelineGaps) ? ds.timelineGaps : [];

      var chapterAt = new Array(n);
      for (var ci = 0; ci < chapters.length; ci++) {
        var ch = chapters[ci];
        var cs = Math.max(0, ch.startIndex);
        var ce = Math.min(n - 1, ch.endIndex);
        for (var cf = cs; cf <= ce; cf++) chapterAt[cf] = ch;
      }

      var gapAt = new Array(n);
      for (var gi = 0; gi < gaps.length; gi++) {
        var gp = gaps[gi];
        if (gp.kind !== 'no_pos') continue;
        var gs = Math.max(0, gp.startIndex);
        var ge = Math.min(n - 1, gp.endIndex);
        for (var gf = gs; gf <= ge; gf++) gapAt[gf] = gp;
      }

      var segs = [];
      var cur = null;
      for (var i = 0; i < n; i++) {
        var f = frames[i];
        var chCur = chapterAt[i] || null;
        var gpCur = gapAt[i] || null;
        var act = (f && f.actorContext) ? f.actorContext : {};
        var sub = act.subMode || act.mode || '';
        var kind = 'flight';
        var label = 'FLIGHT';
        var chIdx = chCur ? chCur.chapterIndex : -1;

        if (gpCur) {
          kind = 'gap';
          label = 'GAP';
        } else if (chCur && (chCur.kind === 'qt' || chCur.kind === 'jump_point')) {
          kind = 'qt';
          label = chCur.kind === 'jump_point' ? 'JUMP' : 'QT';
        } else if (sub === 'FPS_IN_SHIP' || f.frame_name === 'SHIP_LOCAL') {
          kind = 'ship';
          label = 'SHIP';
        } else if (
          act.isOnFoot || act.isEva ||
          sub === 'FPS_STATION' || sub === 'FPS_SURFACE' || sub === 'FPS_OUTPOST' ||
          sub === 'EVA_ZERO_G' || sub === 'FPS' || sub === 'EVA'
        ) {
          kind = 'fps';
          label = act.isEva ? 'EVA' : 'FPS';
        } else {
          kind = 'flight';
          label = 'FLIGHT';
        }

        if (!cur || cur.kind !== kind || cur.chapterIndex !== chIdx) {
          if (cur) segs.push(cur);
          var detail = chCur ? (chCur.shortLabel || chCur.label || '') : '';
          cur = {
            kind: kind,
            label: label,
            detail: detail,
            chapterIndex: chIdx,
            startIndex: i,
            endIndex: i,
            startSec: f.relTimeSec || 0,
            endSec: f.relTimeSec || 0
          };
        } else {
          cur.endIndex = i;
          cur.endSec = f.relTimeSec || cur.endSec;
        }
      }
      if (cur) segs.push(cur);
      rt.phaseRibbonSegments = segs;
      return segs;
    }

    function renderPhaseLifeTicks(ds) {
      var host = els.phaseLifeTicks;
      if (!host) return;
      var lives = (ds && Array.isArray(ds.lives)) ? ds.lives : [];
      var maxIdx = (ds && Array.isArray(ds.frames) && ds.frames.length > 1) ? (ds.frames.length - 1) : 0;
      if (lives.length < 2 || maxIdx <= 0) {
        host.classList.add('hidden');
        if (rt._phaseLifeCount !== 0) {
          host.innerHTML = '';
          rt._phaseLifeCount = 0;
          rt._phaseLifeBtns = [];
        }
        return;
      }
      host.classList.remove('hidden');
      if (rt._phaseLifeCount !== lives.length || rt._phaseLifeDs !== ds) {
        var html = '';
        for (var i = 0; i < lives.length; i++) {
          var lp = lives[i];
          var pct = clampPctInt((lp.startIndex / maxIdx) * 100);
          var lPrefix = (state.language === 'fr') ? 'V' : 'S';
          html += '<button type="button" class="phase-life-tag u-l-' + pct + '" data-life-index="' + lp.lifeIndex + '" title="' + (state.language === 'fr' ? 'Vie ' : 'Sortie ') + lp.lifeNumber + ' (' + escapeHtml(fmtClock(lp.durationSec)) + ')">' + lPrefix + lp.lifeNumber + '</button>';
        }
        host.innerHTML = html;
        rt._phaseLifeCount = lives.length;
        rt._phaseLifeDs = ds;
        rt._phaseLifeBtns = [];
        var btns = host.querySelectorAll('.phase-life-tag');
        for (var j = 0; j < btns.length; j++) {
          var b = btns[j];
          var lIdx = parseInt(b.getAttribute('data-life-index'), 10);
          rt._phaseLifeBtns.push({ el: b, lifeIndex: lIdx });
          b.addEventListener('click', function (ev) {
            ev.stopPropagation();
            var picked = parseInt(this.getAttribute('data-life-index'), 10);
            if (isFinite(picked) && actions.selectLife) {
              actions.selectLife(state.activeLifeIndex === picked ? null : picked);
            }
          });
        }
      }
      var curLifeIdx = state.activeLifeIndex;
      if (curLifeIdx === null) {
        for (var k = 0; k < lives.length; k++) {
          if (state.currentIndex >= lives[k].startIndex && state.currentIndex <= lives[k].endIndex) {
            curLifeIdx = lives[k].lifeIndex;
            break;
          }
        }
      }
      if (Array.isArray(rt._phaseLifeBtns)) {
        for (var m = 0; m < rt._phaseLifeBtns.length; m++) {
          var item = rt._phaseLifeBtns[m];
          if (item.lifeIndex === curLifeIdx) item.el.classList.add('active');
          else item.el.classList.remove('active');
        }
      }
    }

    function renderPhaseRibbon() {
      var canvas = els.phaseRibbonCanvas;
      var ds = state.dataset;
      renderPhaseLifeTicks(ds);
      if (!canvas) return;
      var ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (!rt._phaseRibbonRoBound && typeof ResizeObserver === 'function') {
        rt._phaseRibbonRoBound = true;
        try {
          rt._phaseRibbonRo = new ResizeObserver(function (entries) {
            if (entries && entries[0] && entries[0].contentRect) {
              var cr = entries[0].contentRect;
              if (cr.width > 0) rt._phaseRibbonCssW = cr.width;
              if (cr.height > 0) rt._phaseRibbonCssH = cr.height;
              rt._phaseRibbonBgKey = null;
              if (!rt._phaseRibbonRoRaf) {
                rt._phaseRibbonRoRaf = window.requestAnimationFrame(function () {
                  rt._phaseRibbonRoRaf = null;
                  renderPhaseRibbon();
                });
              }
            }
          });
          rt._phaseRibbonRo.observe(canvas);
        } catch (e) {}
      }
      if (!(rt._phaseRibbonCssW > 0)) {
        var rectInit = canvas.getBoundingClientRect();
        rt._phaseRibbonCssW = rectInit.width || 300;
        rt._phaseRibbonCssH = rectInit.height || 8;
      }
      var dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      var w = Math.max(100, Math.floor((rt._phaseRibbonCssW || 300) * dpr));
      var h = Math.max(6, Math.floor((rt._phaseRibbonCssH || 8) * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        rt._phaseRibbonBgKey = null;
      }
      ctx.clearRect(0, 0, w, h);

      if (!ds || !Array.isArray(ds.frames) || ds.frames.length < 2) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.fillRect(0, 0, w, h);
        return;
      }

      var maxIdx = ds.frames.length - 1;
      var pal = getPhaseRibbonPalette();
      function idxToX(idx) {
        return Math.max(0, Math.min(w, (idx / maxIdx) * w));
      }

      var heatInfo = buildCombatHeatmapData(ds);
      var chapters = Array.isArray(ds.puChapters) ? ds.puChapters : [];
      var lives = Array.isArray(ds.lives) ? ds.lives : [];
      var bgKey = [
        w, h, ds.frames.length, state.theme || 'default',
        state.activeChapterIndex === null ? 'n' : state.activeChapterIndex,
        state.loopA === null ? 'n' : state.loopA,
        state.loopB === null ? 'n' : state.loopB,
        state.loopEnabled ? 1 : 0,
        state.chartZoomEnabled ? 1 : 0,
        lives.length,
        heatInfo && heatInfo.sig ? heatInfo.sig : ''
      ].join('|');

      if (!rt._phaseRibbonBgCanvas) {
        rt._phaseRibbonBgCanvas = document.createElement('canvas');
      }
      var bgCanvas = rt._phaseRibbonBgCanvas;
      if (rt._phaseRibbonBgDs !== ds || rt._phaseRibbonBgKey !== bgKey || bgCanvas.width !== w || bgCanvas.height !== h) {
        bgCanvas.width = w;
        bgCanvas.height = h;
        var bCtx = bgCanvas.getContext('2d');
        if (bCtx) {
          bCtx.clearRect(0, 0, w, h);
          var segs = (rt._phaseRibbonDs === ds && rt._phaseRibbonLen === ds.frames.length && Array.isArray(rt.phaseRibbonSegments))
            ? rt.phaseRibbonSegments
            : buildPhaseRibbonSegments(ds);
          rt._phaseRibbonDs = ds;
          rt._phaseRibbonLen = ds.frames.length;

          for (var si = 0; si < segs.length; si++) {
            var seg = segs[si];
            var x0 = idxToX(seg.startIndex);
            var x1 = seg.endIndex >= maxIdx ? w : idxToX(seg.endIndex + 1);
            var sw = Math.max(1.5 * dpr, x1 - x0);
            var baseCol = pal[seg.kind] || pal.flight;
            bCtx.fillStyle = '#0B0F17';
            bCtx.fillRect(x0, 0, sw, h);
            bCtx.save();
            bCtx.globalAlpha = 0.72;
            bCtx.fillStyle = baseCol;
            bCtx.fillRect(x0, 0, sw, h);
            bCtx.restore();

            if (seg.kind === 'qt' || seg.kind === 'gap') {
              bCtx.save();
              bCtx.beginPath();
              bCtx.rect(x0, 0, sw, h);
              bCtx.clip();
              bCtx.strokeStyle = seg.kind === 'qt' ? pal.qtHatch : pal.gapHatch;
              bCtx.lineWidth = Math.max(1, 1.1 * dpr);
              var step = 5 * dpr;
              for (var hx = x0 - h; hx < x0 + sw + h; hx += step) {
                bCtx.beginPath();
                bCtx.moveTo(hx, h);
                bCtx.lineTo(hx + h, 0);
                bCtx.stroke();
              }
              bCtx.restore();
            }

            if (si > 0) {
              bCtx.fillStyle = 'rgba(8, 11, 16, 0.85)';
              bCtx.fillRect(Math.round(x0), 0, Math.max(1, dpr), h);
            }
          }

          if (heatInfo && heatInfo.buckets && heatInfo.buckets.length > 0 && heatInfo.maxVal > 0) {
            var bCount = heatInfo.buckets.length;
            var bW = w / bCount;
            for (var hi = 0; hi < bCount; hi++) {
              var hv = heatInfo.buckets[hi];
              if (hv <= 0) continue;
              var norm = Math.min(1.0, hv / heatInfo.maxVal);
              var alphaH = 0.22 + norm * 0.68;
              bCtx.fillStyle = norm >= 0.65
                ? ('rgba(239, 68, 68, ' + alphaH.toFixed(2) + ')')
                : (norm >= 0.30 ? ('rgba(249, 115, 22, ' + alphaH.toFixed(2) + ')') : ('rgba(245, 158, 11, ' + alphaH.toFixed(2) + ')'));
              bCtx.fillRect(hi * bW, 0, Math.max(1.5, bW), h);
            }
          }
          if (heatInfo && Array.isArray(heatInfo.engagements) && heatInfo.engagements.length > 0) {
            bCtx.save();
            bCtx.font = 'bold ' + Math.round(7.5 * dpr) + 'px Consolas, monospace';
            bCtx.textAlign = 'center';
            bCtx.textBaseline = 'middle';
            for (var egi = 0; egi < heatInfo.engagements.length; egi++) {
              var eg = heatInfo.engagements[egi];
              var ex0 = idxToX(eg.povStartIdx);
              var ex1 = idxToX(eg.povEndIdx);
              var ew = Math.max(3 * dpr, ex1 - ex0);
              bCtx.strokeStyle = eg.shared ? 'rgba(253, 224, 71, 0.92)' : 'rgba(251, 146, 60, 0.65)';
              bCtx.lineWidth = (eg.shared ? 1.4 : 1.0) * dpr;
              bCtx.strokeRect(ex0 + 0.5, 0.5, Math.max(1, ew - 1), Math.max(1, h - 1));
              if (ew >= 18 * dpr) {
                bCtx.fillStyle = 'rgba(255, 251, 235, 0.96)';
                bCtx.fillText(eg.id, ex0 + ew * 0.5, h * 0.5);
              }
            }
            bCtx.restore();
          }

          if (state.activeChapterIndex !== null && chapters[state.activeChapterIndex]) {
            var ach = chapters[state.activeChapterIndex];
            var ax0 = idxToX(ach.startIndex);
            var ax1 = idxToX(ach.endIndex);
            bCtx.fillStyle = 'rgba(8, 11, 16, 0.62)';
            if (ax0 > 0) bCtx.fillRect(0, 0, ax0, h);
            if (ax1 < w) bCtx.fillRect(ax1, 0, w - ax1, h);
          }

          if (lives.length >= 2) {
            var lPrefixR = state.language === 'fr' ? 'V' : 'S';
            bCtx.save();
            bCtx.font = 'bold ' + Math.round(8.5 * dpr) + 'px Consolas, monospace';
            bCtx.textAlign = 'left';
            bCtx.textBaseline = 'middle';
            for (var li = 0; li < lives.length; li++) {
              var lx = idxToX(lives[li].startIndex);
              if (li > 0) {
                bCtx.fillStyle = 'rgba(248, 250, 252, 0.92)';
                bCtx.fillRect(lx - 0.75 * dpr, 0, Math.max(1.5, 1.5 * dpr), h);
              }
              var lTag = lPrefixR + lives[li].lifeNumber;
              var lNextX = (li + 1 < lives.length) ? idxToX(lives[li + 1].startIndex) : w;
              if ((lNextX - lx) >= 24 * dpr) {
                var ltW = bCtx.measureText(lTag).width + 4 * dpr;
                bCtx.fillStyle = 'rgba(8, 11, 16, 0.80)';
                bCtx.fillRect(lx + 2 * dpr, 1 * dpr, ltW, h - 2 * dpr);
                bCtx.fillStyle = '#F8FAFC';
                bCtx.fillText(lTag, lx + 4 * dpr, h * 0.52);
              }
            }
            bCtx.restore();
          }

          if (state.loopA !== null && state.loopB !== null && state.loopB > state.loopA && (state.loopEnabled || state.chartZoomEnabled)) {
            var bx0 = idxToX(state.loopA);
            var bx1 = idxToX(state.loopB);
            var bw = Math.max(3 * dpr, bx1 - bx0);
            bCtx.strokeStyle = pal.playhead;
            bCtx.lineWidth = Math.max(1.5, 1.5 * dpr);
            bCtx.strokeRect(bx0 + 0.5, 0.5, Math.max(1, bw - 1), Math.max(1, h - 1));
          }
        }
        rt._phaseRibbonBgDs = ds;
        rt._phaseRibbonBgKey = bgKey;
      }

      ctx.drawImage(bgCanvas, 0, 0);
      drawBookmarkStemsAndPlayhead(ctx, w, h, dpr);
    }

    function updatePhaseRibbonPlayhead() {
      var canvas = els.phaseRibbonCanvas;
      var ds = state.dataset;
      var bgCanvas = rt._phaseRibbonBgCanvas;
      if (!canvas || !ds || !Array.isArray(ds.frames) || ds.frames.length < 2 || !bgCanvas || rt._phaseRibbonBgDs !== ds || canvas.width !== bgCanvas.width || canvas.height !== bgCanvas.height) {
        renderPhaseRibbon();
        return;
      }
      var dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      var ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bgCanvas, 0, 0);
        drawBookmarkStemsAndPlayhead(ctx, canvas.width, canvas.height, dpr);
      }
      if (els.timelinePhaseCanvas && rt._tlPhaseBgCanvas && rt._tlPhaseBgDs === ds && els.timelinePhaseCanvas.width === rt._tlPhaseBgCanvas.width && els.timelinePhaseCanvas.height === rt._tlPhaseBgCanvas.height) {
        var pCtx = els.timelinePhaseCanvas.getContext('2d');
        if (pCtx) {
          pCtx.clearRect(0, 0, els.timelinePhaseCanvas.width, els.timelinePhaseCanvas.height);
          pCtx.drawImage(rt._tlPhaseBgCanvas, 0, 0);
          drawBookmarkStemsAndPlayhead(pCtx, els.timelinePhaseCanvas.width, els.timelinePhaseCanvas.height, dpr);
        }
      }
      renderBookmarkRail();
    }

    function buildCombatHeatmapData(ds) {
      if (!ds || !Array.isArray(ds.frames) || ds.frames.length < 2) return null;
      var frames = ds.frames;
      var n = frames.length;
      var sources = (state.players && state.players.length >= 2) ? getVisibleTracks() : (getActivePlayerTrack() ? [getActivePlayerTrack()] : []);
      var engs = (state.squadAnalytics && Array.isArray(state.squadAnalytics.engagements))
        ? state.squadAnalytics.engagements
        : [];
      var hmSig = n + '|' + sources.length + '|' + engs.length + '|';
      for (var hsi = 0; hsi < sources.length; hsi++) {
        var hst = sources[hsi];
        hmSig += (hst ? (hst.id + ':' + (hst.timeOffsetMs || 0) + ':' + ((hst.dataset && hst.dataset.combatEventsIndex) ? hst.dataset.combatEventsIndex.length : 0)) : '') + ';';
      }
      if (rt._heatmapCacheDs === ds && rt._heatmapCacheSig === hmSig && rt._heatmapCacheResult) {
        return rt._heatmapCacheResult;
      }
      var dur = Math.max(1, (frames[n - 1].relTimeSec || 0) - (frames[0].relTimeSec || 0));
      var bCount = Math.max(20, Math.min(200, Math.ceil(dur / 4.0)));
      var buckets = new Float32Array(bCount);
      var maxVal = 0;
      var activeTr = getActivePlayerTrack();
      var aOff = (activeTr && global.ScReplayParser.getEffectiveTrackOffsetMs) ? global.ScReplayParser.getEffectiveTrackOffsetMs(activeTr) : ((activeTr && activeTr.timeOffsetMs) || 0);
      var t0 = frames[0].syncTimeMs + aOff;
      var tSpan = Math.max(1, (frames[n - 1].syncTimeMs + aOff) - t0);
      for (var si = 0; si < sources.length; si++) {
        var tr = sources[si];
        if (!tr || !tr.dataset || !tr.dataset.frames || !tr.dataset.frames.length) continue;
        var tFr = tr.dataset.frames;
        var tOff = global.ScReplayParser.getEffectiveTrackOffsetMs ? global.ScReplayParser.getEffectiveTrackOffsetMs(tr) : (tr.timeOffsetMs || 0);
        var cEvs = tr.dataset.combatEventsIndex || [];
        for (var ci = 0; ci < cEvs.length; ci++) {
          var ce = cEvs[ci];
          var wt = (ce.category === 'hit-hull') ? 3.0 : ((ce.category === 'hit-shield') ? 1.5 : ((ce.category === 'decoy' || ce.category === 'noise' || ce.category === 'missile-incoming') ? 0.8 : 0));
          if (wt <= 0) continue;
          var cf = tFr[ce.frameIndex];
          if (!cf) continue;
          var ms = cf.syncTimeMs + tOff;
          var bI = Math.floor(((ms - t0) / tSpan) * bCount);
          if (bI >= 0 && bI < bCount) {
            buckets[bI] += wt;
            if (buckets[bI] > maxVal) maxVal = buckets[bI];
          }
        }
        var aEvs = tr.dataset.eventsIndex || [];
        for (var ai = 0; ai < aEvs.length; ai++) {
          if (String(aEvs[ai].shortType || '').toUpperCase().indexOf('ACTOR_DEAD') < 0) continue;
          var af = tFr[aEvs[ai].frameIndex];
          if (!af) continue;
          var dI = Math.floor(((af.syncTimeMs + tOff - t0) / tSpan) * bCount);
          if (dI >= 0 && dI < bCount) {
            buckets[dI] += 5.0;
            if (buckets[dI] > maxVal) maxVal = buckets[dI];
          }
        }
      }
      rt._cachedCombatEngagements = engs;
      var hmRes = { buckets: buckets, maxVal: maxVal, engagements: engs, sig: hmSig };
      rt._heatmapCacheDs = ds;
      rt._heatmapCacheSig = hmSig;
      rt._heatmapCacheResult = hmRes;
      return hmRes;
    }

    function findEngagementAtIndex(idx) {
      var engs = Array.isArray(rt._cachedCombatEngagements) ? rt._cachedCombatEngagements : [];
      for (var i = 0; i < engs.length; i++) {
        if (idx >= engs[i].povStartIdx && idx <= engs[i].povEndIdx) return engs[i];
      }
      return null;
    }

    function findPhaseSegmentAtIndex(idx) {
      var segs = Array.isArray(rt.phaseRibbonSegments) ? rt.phaseRibbonSegments : [];
      for (var i = 0; i < segs.length; i++) {
        if (idx >= segs[i].startIndex && idx <= segs[i].endIndex) return segs[i];
      }
      return null;
    }

    function bindPhaseRibbonEvents() {
      var canvas = els.phaseRibbonCanvas;
      if (!canvas || canvas.getAttribute('data-bound') === '1') return;
      canvas.setAttribute('data-bound', '1');

      function idxFromEvent(e) {
        var ds = state.dataset;
        if (!ds || !Array.isArray(ds.frames) || ds.frames.length < 2) return null;
        var rect = canvas.getBoundingClientRect();
        if (rect.width <= 0) return null;
        var t = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        return { idx: Math.round(t * (ds.frames.length - 1)), t: t };
      }

      canvas.addEventListener('mousemove', function (e) {
        var tip = els.timelineTooltip;
        var info = idxFromEvent(e);
        if (!tip || !info) return;
        var engH = findEngagementAtIndex(info.idx);
        var seg = findPhaseSegmentAtIndex(info.idx);
        if (engH) {
          var eHead = engH.id + ' \u00b7 ' + (engH.shared ? 'Escadrille' : 'Solo') + ' \u00b7 ' + engH.totalHits + ' hits' + (engH.totalDeaths > 0 ? (' \u00b7 ' + engH.totalDeaths + ' morts') : '');
          var eHint = state.language === 'fr' ? 'Clic: seek \u00b7 Dbl-clic: Boucle A-B + Zoom' : 'Click: seek \u00b7 Dbl-click: Loop A-B + Zoom';
          setTooltipAnchored(tip, info.t * 100, '<strong>' + escapeHtml(eHead) + '</strong> <span>' + escapeHtml(fmtClock(engH.durationSec) + ' \u00b7 ' + eHint) + '</span>');
          return;
        }
        if (!seg) { tip.classList.add('hidden'); return; }
        var durTxt = fmtClock(Math.max(0, seg.endSec - seg.startSec));
        var segLbl = seg.label;
        if (state.language === 'fr') {
          if (seg.kind === 'flight') segLbl = 'Vol';
          else if (seg.kind === 'fps') segLbl = seg.label === 'EVA' ? 'EVA' : 'FPS';
          else if (seg.kind === 'ship') segLbl = 'Int\u00e9rieur vaisseau';
          else if (seg.kind === 'qt') segLbl = seg.label === 'JUMP' ? 'Jump Point' : 'Quantum Travel';
          else if (seg.kind === 'gap') segLbl = 'Trou de position';
        }
        var head = segLbl + (seg.detail ? (' \u00b7 ' + seg.detail) : '');
        var lifePart = '';
        var lives = (state.dataset && Array.isArray(state.dataset.lives)) ? state.dataset.lives : [];
        if (lives.length >= 2) {
          for (var li = 0; li < lives.length; li++) {
            if (info.idx >= lives[li].startIndex && info.idx <= lives[li].endIndex) {
              lifePart = ' \u00b7 L' + lives[li].lifeNumber;
              break;
            }
          }
        }
        var hint = state.language === 'fr' ? 'Clic: seek \u00b7 Dbl-clic: Boucle A-B + Zoom' : 'Click: seek \u00b7 Dbl-click: Loop A-B + Zoom';
        setTooltipAnchored(tip, info.t * 100, '<strong>' + escapeHtml(head) + '</strong> <span>' + escapeHtml(durTxt + lifePart + ' \u00b7 ' + hint) + '</span>');
      });

      canvas.addEventListener('mouseleave', function () {
        if (els.timelineTooltip) els.timelineTooltip.classList.add('hidden');
      });

      canvas.addEventListener('click', function (e) {
        var info = idxFromEvent(e);
        if (!info) return;
        actions.pause();
        seek(info.idx);
      });

      canvas.addEventListener('dblclick', function (e) {
        var info = idxFromEvent(e);
        if (!info) return;
        var engDbl = findEngagementAtIndex(info.idx);
        if (engDbl && engDbl.povEndIdx > engDbl.povStartIdx) {
          actions.pause();
          setLoopRange(engDbl.povStartIdx, engDbl.povEndIdx, true);
          toggleChartLoopZoom(true);
          if (!state.showCharts && actions.setChartsVisible) actions.setChartsVisible(true);
          seek(engDbl.povStartIdx);
          return;
        }
        var seg = findPhaseSegmentAtIndex(info.idx);
        if (!seg || seg.endIndex <= seg.startIndex) return;
        actions.pause();
        setLoopRange(seg.startIndex, seg.endIndex, true);
        toggleChartLoopZoom(true);
        if (!state.showCharts && actions.setChartsVisible) {
          actions.setChartsVisible(true);
        }
        seek(seg.startIndex);
      });
    }

    function updatePhaseBanner() {
      if (!els.phaseBanner && !els.transitOverlay) return;
      state.transitSkipTargetChapter = null;
      state.outOfTimeJumpMs = null;

      function hideTransit() {
        if (els.transitOverlay) {
          els.transitOverlay.classList.add('hidden');
          els.transitOverlay.classList.remove('transit-qt');
          els.transitOverlay.classList.remove('transit-jump');
        }
        if (els.btnTransitSkip) els.btnTransitSkip.classList.add('hidden');
      }
      function hideBanner() {
        if (els.phaseBanner) {
          els.phaseBanner.classList.add('hidden');
          els.phaseBanner.classList.remove('phase-qt');
          els.phaseBanner.classList.remove('phase-jump');
          els.phaseBanner.classList.remove('phase-gap');
        }
      }

      if (!state.dataset || !Array.isArray(state.dataset.frames) || !state.dataset.frames.length) {
        hideTransit();
        hideBanner();
        return;
      }

      // Case 0: Multi-track active POV player has no telemetry at current masterTimeMs
      if (state.players.length >= 2 && state.lastPovInTimeRange === false && state.masterTimeMs !== null && isFinite(state.masterTimeMs)) {
        hideTransit();
        var activeOutTr = getActivePlayerTrack();
        if (activeOutTr && activeOutTr.dataset && activeOutTr.dataset.frames && activeOutTr.dataset.frames.length) {
          var oFrames = activeOutTr.dataset.frames;
          var oOff = global.ScReplayParser.getEffectiveTrackOffsetMs ? global.ScReplayParser.getEffectiveTrackOffsetMs(activeOutTr) : (activeOutTr.timeOffsetMs || 0);
          var oStart = oFrames[0].syncTimeMs + oOff;
          var oEnd = oFrames[oFrames.length - 1].syncTimeMs + oOff;
          state.outOfTimeJumpMs = (Math.abs(state.masterTimeMs - oStart) <= Math.abs(state.masterTimeMs - oEnd)) ? oStart : oEnd;
        }
        if (els.phaseBanner) {
          els.phaseBanner.textContent = i18n('no_data_banner');
          els.phaseBanner.classList.remove('phase-qt');
          els.phaseBanner.classList.remove('phase-jump');
          els.phaseBanner.classList.add('phase-gap');
          els.phaseBanner.classList.remove('hidden');
        }
        if (els.btnTransitSkip && state.outOfTimeJumpMs !== null) {
          els.btnTransitSkip.textContent = i18n('jump_to_data');
          els.btnTransitSkip.classList.remove('hidden');
        }
        return;
      }

      var f = state.dataset.frames[state.currentIndex];
      var chapters = Array.isArray(state.dataset.puChapters) ? state.dataset.puChapters : [];
      var gaps = Array.isArray(state.dataset.timelineGaps) ? state.dataset.timelineGaps : [];
      var activeCh = null;
      for (var i = 0; i < chapters.length; i++) {
        if (state.currentIndex >= chapters[i].startIndex && state.currentIndex <= chapters[i].endIndex) {
          activeCh = chapters[i];
          break;
        }
      }

      function showSkipToNextLocal(afterIdx) {
        if (!els.btnTransitSkip) return;
        for (var ni = afterIdx + 1; ni < chapters.length; ni++) {
          if (chapters[ni].kind === 'local') {
            state.transitSkipTargetChapter = chapters[ni].chapterIndex;
            els.btnTransitSkip.textContent = 'Skip \u2192 ' + chapters[ni].shortLabel;
            els.btnTransitSkip.classList.remove('hidden');
            return;
          }
        }
        els.btnTransitSkip.classList.add('hidden');
      }

      // Case 1: Jump Point wormhole transit (jump_point / jp_transit)
      if (activeCh && (activeCh.kind === 'jump_point' || activeCh.kind === 'jp_transit')) {
        hideBanner();
        var jpOrig = activeCh.fromSystem || '?';
        var jpDest = activeCh.toSystem || '?';
        var jpDur = (typeof activeCh.durationSec === 'number' && isFinite(activeCh.durationSec)) ? U.fmtClock(activeCh.durationSec) : '--:--';
        if (els.transitOverlay) {
          if (els.transitTitle) els.transitTitle.textContent = 'JUMP POINT';
          if (els.transitRoute) els.transitRoute.textContent = jpOrig + ' \u2192 ' + jpDest;
          if (els.transitDuration) els.transitDuration.textContent = jpDur;
          if (els.transitSubtitle) els.transitSubtitle.textContent = (state.language === 'fr' ? 'Transit inter-syst\u00e8mes' : 'Wormhole transit');
          els.transitOverlay.classList.remove('transit-qt');
          els.transitOverlay.classList.add('transit-jump');
          els.transitOverlay.classList.remove('hidden');
        }
        showSkipToNextLocal(activeCh.chapterIndex);
        if (els.btnTransitSkip && !els.btnTransitSkip.classList.contains('hidden')) {
          els.btnTransitSkip.title = els.btnTransitSkip.textContent;
          els.btnTransitSkip.textContent = i18n('skip_transit');
        }
        return;
      }

      // Case 2: Quantum Travel transit
      var isQt = Boolean((activeCh && activeCh.kind === 'qt') || (f && f.actorContext && f.actorContext.isQt));
      if (isQt) {
        hideBanner();
        var sys = (activeCh && activeCh.systemName) ? activeCh.systemName : 'Space';
        var spd = (f && isFinite(f.speedMps)) ? Math.round(f.speedMps) : 0;
        var distPart = (activeCh && activeCh.distanceKm >= 1) ? (' \u00b7 ' + formatSolarDistanceKm(activeCh.distanceKm)) : '';
        var prevLoc = null;
        var nextLoc = null;
        if (activeCh) {
          for (var pLi = activeCh.chapterIndex - 1; pLi >= 0; pLi--) {
            if (chapters[pLi].kind === 'local') { prevLoc = chapters[pLi]; break; }
          }
          for (var nLi = activeCh.chapterIndex + 1; nLi < chapters.length; nLi++) {
            if (chapters[nLi].kind === 'local') { nextLoc = chapters[nLi]; break; }
          }
        }
        var qtOrig = (prevLoc && prevLoc.shortLabel) ? prevLoc.shortLabel : (activeCh && activeCh.fromSystem ? activeCh.fromSystem : sys);
        var qtDest = (nextLoc && nextLoc.shortLabel) ? nextLoc.shortLabel : (activeCh && activeCh.toSystem ? activeCh.toSystem : sys);
        var qtDur = (activeCh && typeof activeCh.durationSec === 'number' && isFinite(activeCh.durationSec)) ? U.fmtClock(activeCh.durationSec) : '--:--';
        if (els.transitOverlay) {
          if (els.transitTitle) els.transitTitle.textContent = 'QUANTUM TRAVEL';
          if (els.transitRoute) els.transitRoute.textContent = qtOrig + ' \u2192 ' + qtDest;
          if (els.transitDuration) els.transitDuration.textContent = qtDur;
          if (els.transitSubtitle) els.transitSubtitle.textContent = sys + ' \u00b7 ' + spd + ' m/s' + distPart;
          els.transitOverlay.classList.remove('transit-jump');
          els.transitOverlay.classList.add('transit-qt');
          els.transitOverlay.classList.remove('hidden');
        }
        showSkipToNextLocal(activeCh ? activeCh.chapterIndex : -1);
        if (els.btnTransitSkip && !els.btnTransitSkip.classList.contains('hidden')) {
          els.btnTransitSkip.title = els.btnTransitSkip.textContent;
          els.btnTransitSkip.textContent = i18n('skip_transit');
        }
        return;
      }

      hideTransit();

      // Case 3: Recording gap (clip boundary) or hollow no_pos zone
      var nearClipGap = null;
      var activeNoPos = null;
      for (var gi = 0; gi < gaps.length; gi++) {
        var gp = gaps[gi];
        if (gp.kind === 'clip_gap' && Math.abs(state.currentIndex - gp.startIndex) <= 2) {
          nearClipGap = gp;
          break;
        }
        if (gp.kind === 'no_pos' && state.currentIndex >= gp.startIndex && state.currentIndex <= gp.endIndex) {
          activeNoPos = gp;
        }
      }
      if (nearClipGap && els.phaseBanner) {
        els.phaseBanner.textContent = 'RECORDING GAP \u00b7 ' + nearClipGap.gapSec.toFixed(1) + 's missing between clips';
        els.phaseBanner.classList.remove('phase-qt');
        els.phaseBanner.classList.remove('phase-jump');
        els.phaseBanner.classList.add('phase-gap');
        els.phaseBanner.classList.remove('hidden');
        return;
      }
      if (activeNoPos && els.phaseBanner) {
        els.phaseBanner.textContent = 'NO POSITION DATA \u00b7 OCR / r_DisplayInfo gap (' + Math.round(activeNoPos.gapSec) + 's)';
        els.phaseBanner.classList.remove('phase-qt');
        els.phaseBanner.classList.remove('phase-jump');
        els.phaseBanner.classList.add('phase-gap');
        els.phaseBanner.classList.remove('hidden');
        return;
      }

      hideBanner();
    }

    function selectPuChapter(chapterIndex) {
      var chapters = (state.dataset && Array.isArray(state.dataset.puChapters)) ? state.dataset.puChapters : [];
      if (chapterIndex === null || chapterIndex === undefined || !chapters.length) {
        state.activeChapterIndex = null;
      } else {
        var idx = Math.max(0, Math.min(chapters.length - 1, Math.floor(Number(chapterIndex))));
        state.activeChapterIndex = idx;
        state.activeLifeIndex = null;
        var activeTr = getActivePlayerTrack();
        if (activeTr) activeTr.activeLifeIndex = null;
      }

      var targetCh = (state.activeChapterIndex !== null && chapters[state.activeChapterIndex]) ? chapters[state.activeChapterIndex] : null;
      if (targetCh) {
        state.currentIndex = targetCh.startIndex;
        rt.simElapsedSec = state.dataset.frames[state.currentIndex].relTimeSec;
        if (state.frameSelectionMode === 'AUTO' && targetCh.kind === 'local') {
          state.frameName = targetCh.recommendedFrame || 'PLANET_FIXED';
          actions.updateAutoFramePill();
        }
      } else if (state.frameSelectionMode === 'AUTO' && state.dataset) {
        state.frameName = actions.resolveAutoFrame(state.currentIndex);
        actions.updateAutoFramePill();
      }
      actions.rebuildModel(true);
      if (targetCh && targetCh.kind === 'local') {
        actions.recenterActivePlayer();
      }
      updatePuChaptersHighlight();
      updatePhaseBanner();
      renderTimelinePhaseCanvas();
      seek(state.currentIndex);
      return state.activeChapterIndex;
    }

    function bindTimelineTickTooltips(nodeList) {
      var tip = els.timelineTooltip;
      if (!tip || !nodeList || !nodeList.length) return;
      for (var i = 0; i < nodeList.length; i++) {
        nodeList[i].addEventListener('mouseenter', function () {
          var lbl = this.getAttribute('data-tip-label') || this.title || '';
          var sub = this.getAttribute('data-tip-sub') || '';
          tip.innerHTML = '<strong>' + escapeHtml(lbl) + '</strong>' + (sub ? (' <span>' + escapeHtml(sub) + '</span>') : '');
          var tipPct = parseInt(this.getAttribute('data-tip-pct') || '50', 10);
          setPctClass(tip, 'u-l-', isFinite(tipPct) ? tipPct : 50);
          tip.classList.remove('hidden');
        });
        nodeList[i].addEventListener('mouseleave', function () {
          tip.classList.add('hidden');
        });
      }
    }

    function renderTimelineHighlightsAndLoop() {
      if (els.eventTicksBar) {
        var oldHls = els.eventTicksBar.querySelectorAll('.hl-tick');
        for (var oh = 0; oh < oldHls.length; oh++) {
          oldHls[oh].parentNode.removeChild(oldHls[oh]);
        }
        var n = state.dataset ? state.dataset.frames.length : 0;
        var addedHls = [];
        if (n > 1 && state.highlights && state.highlights.length) {
          var sortedHls = state.highlights.slice().sort(function (a, b) {
            var prio = function (h) {
              var lbl = String(h.label || '').toUpperCase();
              if (lbl.indexOf('CPA') >= 0) return 0;
              if (lbl.indexOf('DEAD') >= 0 || lbl.indexOf('DOWNED') >= 0) return 1;
              if (lbl.indexOf('SHIELD') >= 0) return 2;
              return 3;
            };
            var pa = prio(a), pb = prio(b);
            return pa !== pb ? (pa - pb) : (a.frameIndex - b.frameIndex);
          });
          var placedPcts = [];
          var maxHl = 14;
          for (var i = 0; i < sortedHls.length && addedHls.length < maxHl; i++) {
            var hl = sortedHls[i];
            var pct = (hl.frameIndex / (n - 1)) * 100;
            var pctIntH = clampPctInt(pct);
            var tooClose = false;
            for (var pp = 0; pp < placedPcts.length; pp++) {
              if (Math.abs(placedPcts[pp] - pctIntH) < 3) { tooClose = true; break; }
            }
            if (tooClose) continue;
            placedPcts.push(pctIntH);
            var dot = document.createElement('div');
            dot.className = 'hl-tick u-l-' + pctIntH + ' ' + tickToneClass(hl.color || '#fbbf24');
            dot.setAttribute('data-tip-pct', String(pctIntH));
            dot.title = hl.label + ' @ F' + (hl.frameIndex + 1);
            dot.setAttribute('data-tip-label', hl.label);
            dot.setAttribute('data-tip-sub', 'F' + (hl.frameIndex + 1) + ' · ' + fmtClock(hl.relTimeSec));
            dot.setAttribute('data-frame-index', String(hl.frameIndex));
            dot.addEventListener('click', function (ev) {
              ev.stopPropagation();
              actions.pause();
              seek(parseInt(this.getAttribute('data-frame-index'), 10));
            });
            els.eventTicksBar.appendChild(dot);
            addedHls.push(dot);
          }
          bindTimelineTickTooltips(addedHls);
        }
      }
      if (els.loopRangeBar) {
        var total = state.dataset ? state.dataset.frames.length : 0;
        if (state.loopEnabled && total > 1 && state.loopA !== null && state.loopB !== null && state.loopB > state.loopA) {
          var lPct = (state.loopA / (total - 1)) * 100;
          var rPct = (state.loopB / (total - 1)) * 100;
          setPctClass(els.loopRangeBar, 'u-l-', lPct);
          setPctClass(els.loopRangeBar, 'u-w-', Math.max(1, rPct - lPct));
          els.loopRangeBar.classList.remove('hidden');
        } else {
          els.loopRangeBar.classList.add('hidden');
        }
      }
      if (els.btnToggleLoop) {
        if (state.loopEnabled) els.btnToggleLoop.classList.add('active');
        else els.btnToggleLoop.classList.remove('active');
      }
      if (els.btnSetLoopA) {
        if (state.loopA !== null) els.btnSetLoopA.classList.add('active');
        else els.btnSetLoopA.classList.remove('active');
      }
      if (els.btnSetLoopB) {
        if (state.loopB !== null) els.btnSetLoopB.classList.add('active');
        else els.btnSetLoopB.classList.remove('active');
      }
      if (els.btnClearLoop) {
        if (state.loopA !== null || state.loopB !== null || state.loopEnabled) els.btnClearLoop.classList.remove('hidden');
        else els.btnClearLoop.classList.add('hidden');
      }
    }

    function setLoopRange(a, b, enabled) {
      var n = state.dataset ? state.dataset.frames.length : 0;
      if (a !== undefined) state.loopA = (a === null || !isFinite(a)) ? null : Math.max(0, Math.min(Math.max(0, n - 1), Math.round(a)));
      if (b !== undefined) state.loopB = (b === null || !isFinite(b)) ? null : Math.max(0, Math.min(Math.max(0, n - 1), Math.round(b)));
      if (state.loopA !== null && state.loopB !== null && state.loopB < state.loopA) {
        var tmp = state.loopA; state.loopA = state.loopB; state.loopB = tmp;
      }
      if (enabled !== undefined) state.loopEnabled = Boolean(enabled);
      if (charts && typeof charts.setLoopWindow === 'function') {
        charts.setLoopWindow(state.loopA, state.loopB, state.loopEnabled);
        state.chartZoomEnabled = Boolean(charts.loopZoomEnabled);
      }
      renderTimelineHighlightsAndLoop();
      renderPhaseRibbon();
    }

    function toggleChartLoopZoom(force) {
      if (!charts || typeof charts.toggleChartLoopZoom !== 'function') return false;
      charts.setLoopWindow(state.loopA, state.loopB, state.loopEnabled);
      var next = charts.toggleChartLoopZoom(force);
      state.chartZoomEnabled = Boolean(next);
      renderPhaseRibbon();
      if (actions.syncChartTrackUI) actions.syncChartTrackUI();
      return next;
    }

    function jumpHighlight(dir) {
      if (!state.highlights || !state.highlights.length) return false;
      var cur = state.currentIndex;
      var target = null;
      if (dir >= 0) {
        for (var i = 0; i < state.highlights.length; i++) {
          if (state.highlights[i].frameIndex > cur) { target = state.highlights[i].frameIndex; break; }
        }
        if (target === null) target = state.highlights[0].frameIndex;
      } else {
        for (var j = state.highlights.length - 1; j >= 0; j--) {
          if (state.highlights[j].frameIndex < cur) { target = state.highlights[j].frameIndex; break; }
        }
        if (target === null) target = state.highlights[state.highlights.length - 1].frameIndex;
      }
      actions.pause();
      seek(target);
      return true;
    }

    function seek(index, opts) {
      if (!state.dataset || !state.dataset.frames.length) {
        state.currentIndex = 0;
        actions.updateTimelineUI();
        actions.updateHud();
        return;
      }
      var maxIdx = state.dataset.frames.length - 1;
      var clamped = Math.max(0, Math.min(maxIdx, Math.round(Number(index) || 0)));
      state.currentIndex = clamped;
      rt.simElapsedSec = state.dataset.frames[clamped].relTimeSec;
      rt.subFrameActive = false;

      var switched = actions.syncAutoFrameForCurrentIndex();
      var activeTrSeek = getActivePlayerTrack();
      var seekEffOff = (activeTrSeek && global.ScReplayParser && global.ScReplayParser.getEffectiveTrackOffsetMs)
        ? global.ScReplayParser.getEffectiveTrackOffsetMs(activeTrSeek)
        : ((activeTrSeek && activeTrSeek.timeOffsetMs) || 0);
      var seekMasterMs = state.dataset.frames[clamped].syncTimeMs + seekEffOff;
      var lifeSwitched = syncLifeScopeIfCrossed(clamped, seekMasterMs);
      actions.resolveActiveShipForFrame(state.dataset.frames[clamped], false);
      syncMultiTrackRenderState(false, true);
      if (!switched && !lifeSwitched) {
        actions.renderActiveViewport();
      }
      rt._lastPlaybackDomMs = 0;
      rt._lastPlaybackChartMs = 0;
      charts.setFrameIndex(clamped);
      renderPhaseRibbon();
      var isInteractive = Boolean(opts && opts.interactive);
      if (actions.syncVideoPlayback) {
        actions.syncVideoPlayback(!isInteractive, { interactive: isInteractive });
      }
      if (isInteractive) {
        if (els.scrubSlider) els.scrubSlider.value = String(clamped);
        if (els.timeReadout) {
          els.timeReadout.textContent = (clamped + 1) + ' / ' + state.dataset.frames.length + ' \u00b7 ' + fmtClock(rt.simElapsedSec);
        }
        if (els.topClockReadout) {
          var totSecInt = (state.dataset && Array.isArray(state.dataset.frames) && state.dataset.frames.length)
            ? (state.dataset.frames[state.dataset.frames.length - 1].relTimeSec || 0)
            : 0;
          els.topClockReadout.textContent = fmtClock(rt.simElapsedSec) + ' / ' + fmtClock(totSecInt);
        }
        var nowInt = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if ((nowInt - (rt._lastInteractiveDomMs || 0)) < 66) {
          return;
        }
        rt._lastInteractiveDomMs = nowInt;
      }
      actions.updateTimelineUI();
      actions.updateHud();
      actions.updatePlayerRosterValues();
      actions.updateLifeSelectorHighlight();
      updatePuChaptersHighlight();
      if (actions.syncPuSidebarUI) actions.syncPuSidebarUI();
      updatePhaseBanner();
      if (actions.syncWatchStoryboardActive) actions.syncWatchStoryboardActive();
      if (actions.syncActiveLens) actions.syncActiveLens(true);
      if (state.sidebarTab === 'ship') {
        actions.renderShipCicPanel();
      }
      if (actions.syncVideoPlayback) actions.syncVideoPlayback(true);
    }

    function setPlaybackRate(rate) {
      var r = Number(rate);
      if (!isFinite(r) || r <= 0) return;
      state.playbackRate = r;
      els.speedRateSelect.value = String(r);
      if (els.topRatePill) els.topRatePill.textContent = r + 'x';
      if (actions.syncVideoPlayback) actions.syncVideoPlayback(false);
    }

    function stepPlaybackMs(dtMs) {
      if (!state.dataset || !state.dataset.frames.length) return;
      var dtScaledMs = Math.max(0, dtMs) * state.playbackRate;

      // Multi-track continuous masterTimeMs clock (60-144 FPS sub-frame Hermite interpolation)
      if (state.players.length >= 2 && state.masterEndMs > state.masterStartMs) {
        if (state.masterTimeMs === null || !isFinite(state.masterTimeMs)) {
          var aTr = getActivePlayerTrack();
          var aOffPlay = (aTr && global.ScReplayParser.getEffectiveTrackOffsetMs) ? global.ScReplayParser.getEffectiveTrackOffsetMs(aTr) : ((aTr && aTr.timeOffsetMs) || 0);
          state.masterTimeMs = state.dataset.frames[state.currentIndex].syncTimeMs + aOffPlay;
        }
        state.masterTimeMs += dtScaledMs;
        rt.subFrameActive = true;
        if (state.masterTimeMs >= state.masterEndMs) {
          if (state.loopEnabled && state.loopA !== null && state.loopB !== null && state.loopB > state.loopA) {
            seek(state.loopA);
            return;
          }
          state.masterTimeMs = state.masterEndMs;
          seekMasterTime(state.masterTimeMs);
          actions.pause();
          return;
        }
        var activeTrM = getActivePlayerTrack();
        var nextIdxM = activeTrM ? findNearestFrameIndexForMasterTime(activeTrM, state.masterTimeMs) : state.currentIndex;
        var frameChangedM = (nextIdxM !== state.currentIndex);
        if (frameChangedM && state.loopEnabled && state.loopA !== null && state.loopB !== null && state.loopB > state.loopA && nextIdxM > state.loopB) {
          seek(state.loopA);
          return;
        }
        state.currentIndex = nextIdxM;
        rt.simElapsedSec = state.dataset.frames[nextIdxM].relTimeSec;
        var nowPerfM = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        var chartDueM = frameChangedM && (nowPerfM - (rt._lastPlaybackChartMs || 0) >= 33);
        var domDueM = frameChangedM && (nowPerfM - (rt._lastPlaybackDomMs || 0) >= 80);
        if (frameChangedM) {
          actions.syncAutoFrameForCurrentIndex();
          actions.resolveActiveShipForFrame(state.dataset.frames[nextIdxM], false);
        }
        state.preserveMasterOnSync = true;
        syncMultiTrackRenderState(false, true);
        state.preserveMasterOnSync = false;
        actions.renderActiveViewport();
        if (actions.syncVideoPlayback) actions.syncVideoPlayback(false);
        if (frameChangedM) {
          updatePhaseRibbonPlayhead();
          if (chartDueM) {
            rt._lastPlaybackChartMs = nowPerfM;
            charts.setFrameIndex(nextIdxM);
          }
          if (domDueM) {
            rt._lastPlaybackDomMs = nowPerfM;
            actions.updateTimelineUI();
            actions.updateHud();
            actions.updatePlayerRosterValues();
            actions.updateLifeSelectorHighlight();
            updatePuChaptersHighlight();
            if (actions.syncPuSidebarUI) actions.syncPuSidebarUI();
            updatePhaseBanner();
            if (actions.syncWatchStoryboardActive) actions.syncWatchStoryboardActive();
            if (actions.syncActiveLens) actions.syncActiveLens(false);
            if (state.sidebarTab === 'ship') actions.renderShipCicPanel();
          } else {
            if (els.scrubSlider) els.scrubSlider.value = String(nextIdxM);
          }
        }
        return;
      }

      var frames = state.dataset.frames;
      var n = frames.length;
      if (state.currentIndex >= n - 1) {
        actions.pause();
        return;
      }
      var dtSec = (Math.max(0, dtMs) / 1000.0) * state.playbackRate;
      var totalDur = frames[n - 1].relTimeSec;
      if (totalDur <= 1e-4) {
        seek(state.currentIndex + 1);
        if (state.currentIndex >= n - 1) actions.pause();
        return;
      }

      rt.simElapsedSec += dtSec;
      var activeTrSolo = getActivePlayerTrack();
      var soloOffMs = (activeTrSolo && isFinite(activeTrSolo.timeOffsetMs)) ? activeTrSolo.timeOffsetMs : 0;
      var t0RelSec = frames[0].relTimeSec || 0;
      state.masterTimeMs = frames[0].syncTimeMs + soloOffMs + (rt.simElapsedSec - t0RelSec) * 1000.0;
      rt.subFrameActive = true;
      var nextIdx = state.currentIndex;
      while (nextIdx < n - 1 && frames[nextIdx + 1].relTimeSec <= rt.simElapsedSec) {
        nextIdx++;
      }
      if (nextIdx === state.currentIndex && rt.simElapsedSec > frames[n - 1].relTimeSec) {
        nextIdx = n - 1;
      }
      if (nextIdx !== state.currentIndex && state.loopEnabled && state.loopA !== null && state.loopB !== null && state.loopB > state.loopA && nextIdx > state.loopB) {
        seek(state.loopA);
        return;
      }
      var frameChanged = (nextIdx !== state.currentIndex);
      state.currentIndex = nextIdx;
      var switched = frameChanged ? actions.syncAutoFrameForCurrentIndex() : false;
      if (frameChanged) {
        actions.resolveActiveShipForFrame(frames[nextIdx], false);
      }
      state.preserveMasterOnSync = true;
      syncMultiTrackRenderState(false, true);
      state.preserveMasterOnSync = false;
      if (!switched) {
        actions.renderActiveViewport();
      }
      if (actions.syncVideoPlayback) actions.syncVideoPlayback(false);
      if (frameChanged) {
        updatePhaseRibbonPlayhead();
        var nowPerfS = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if (nowPerfS - (rt._lastPlaybackChartMs || 0) >= 33) {
          rt._lastPlaybackChartMs = nowPerfS;
          charts.setFrameIndex(nextIdx);
        }
        if (nowPerfS - (rt._lastPlaybackDomMs || 0) >= 80) {
          rt._lastPlaybackDomMs = nowPerfS;
          actions.updateTimelineUI();
          actions.updateHud();
          actions.updatePlayerRosterValues();
          actions.updateLifeSelectorHighlight();
          updatePuChaptersHighlight();
          if (actions.syncPuSidebarUI) actions.syncPuSidebarUI();
          updatePhaseBanner();
          if (actions.syncWatchStoryboardActive) actions.syncWatchStoryboardActive();
          if (actions.syncActiveLens) actions.syncActiveLens(false);
          if (state.sidebarTab === 'ship') {
            actions.renderShipCicPanel();
          }
        } else if (els.scrubSlider) {
          els.scrubSlider.value = String(nextIdx);
        }
      }
      if (state.currentIndex >= n - 1) {
        if (state.loopEnabled && state.loopA !== null && state.loopB !== null && state.loopB > state.loopA) {
          seek(state.loopA);
        } else {
          actions.pause();
        }
      }
    }

    actions.getVisibleTracks = getVisibleTracks;
    actions.resolveTrackShipMetrics = resolveTrackShipMetrics;
    actions.reapplyTrackRtsIfPhysicsChanged = reapplyTrackRtsIfPhysicsChanged;
    actions.ensureTargetPlayerValid = ensureTargetPlayerValid;
    actions.hasSharedShipCrew = hasSharedShipCrew;
    actions.computeCombinedBounds = computeCombinedBounds;
    actions.seekMasterTime = seekMasterTime;
    actions.syncMultiTrackRenderState = syncMultiTrackRenderState;
    actions.samplePlayerFrameAtTime = samplePlayerFrameAtTime;
    actions.getActiveLifeRange = getActiveLifeRange;
    actions.getActiveChapterRange = getActiveChapterRange;
    actions.getActiveScopeRange = getActiveScopeRange;
    actions.formatSolarDistanceKm = formatSolarDistanceKm;
    actions.buildPuChaptersUI = buildPuChaptersUI;
    actions.updatePuChaptersHighlight = updatePuChaptersHighlight;
    actions.renderTimelinePhaseCanvas = renderTimelinePhaseCanvas;
    actions.renderBookmarkRail = renderBookmarkRail;
    actions.bindBookmarkRailEvents = bindBookmarkRailEvents;
    actions.bindTimelinePhaseEvents = bindTimelinePhaseEvents;
    actions.syncTimelineBookmarkControls = syncTimelineBookmarkControls;
    actions.bindTimelineBookmarkControls = bindTimelineBookmarkControls;
    actions.jumpBookmark = jumpBookmark;
    actions.getTimelineBookmarkDiagnostics = getTimelineBookmarkDiagnostics;
    actions.renderPhaseRibbon = renderPhaseRibbon;
    actions.updatePhaseRibbonPlayhead = updatePhaseRibbonPlayhead;
    actions.bindPhaseRibbonEvents = bindPhaseRibbonEvents;
    actions.updatePhaseBanner = updatePhaseBanner;
    actions.selectPuChapter = selectPuChapter;
    actions.bindTimelineTickTooltips = bindTimelineTickTooltips;
    actions.renderTimelineHighlightsAndLoop = renderTimelineHighlightsAndLoop;
    actions.setLoopRange = setLoopRange;
    actions.toggleChartLoopZoom = toggleChartLoopZoom;
    actions.jumpHighlight = jumpHighlight;
    actions.seek = seek;
    actions.setPlaybackRate = setPlaybackRate;
    actions.stepPlaybackMs = stepPlaybackMs;
  }

  A.attachTimeline = attachTimeline;
})(window);
