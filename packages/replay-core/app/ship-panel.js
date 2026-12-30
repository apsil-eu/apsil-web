(function (global) {
  'use strict';

  var A = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});

  function attachShipPanel(ctx) {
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
    var fmtNum = U.fmtNum;
    var setPctClass = U.setPctClass;
    var isSupportedShipModelsJson = U.isSupportedShipModelsJson;
    var isSupportedShipDbJson = U.isSupportedShipDbJson;
    var isSupportedUnifiedPackJson = U.isSupportedUnifiedPackJson;
    var decodeMaybeGzipText = U.decodeMaybeGzipText;
    var decodeGzipBase64Json = U.decodeGzipBase64Json;
    var fmtCompactHp = U.fmtCompactHp;
    var getCaptureShipCandidates = U.getCaptureShipCandidates;
    var getActivePlayerTrack = U.getActivePlayerTrack;

    var packLoadUiState = {
      active: false,
      phase: 'idle',
      label: '',
      loaded: 0,
      total: 0,
      percent: 0,
      sliceCount: 0,
      lastLoadMs: 0
    };

    function updatePackLoadProgressUI(snap) {
      var active = Boolean(snap && snap.active);
      var pct = Math.max(0, Math.min(100, Math.round(Number(snap && snap.percent) || 0)));
      var lbl = (snap && typeof snap.label === 'string' && snap.label) ? snap.label : packLoadUiState.label;
      packLoadUiState = {
        active: active,
        phase: (snap && snap.phase) ? String(snap.phase) : (active ? 'loading' : 'idle'),
        label: lbl || '',
        loaded: (snap && typeof snap.loaded === 'number') ? snap.loaded : 0,
        total: (snap && typeof snap.total === 'number') ? snap.total : 0,
        percent: pct,
        sliceCount: (snap && typeof snap.sliceCount === 'number') ? snap.sliceCount : 0,
        lastLoadMs: (snap && typeof snap.lastLoadMs === 'number') ? snap.lastLoadMs : packLoadUiState.lastLoadMs
      };
      if (els.packLoadLabel) {
        var prefix = state.language === 'fr' ? 'Chargement pack : ' : 'Loading pack: ';
        els.packLoadLabel.textContent = prefix + (packLoadUiState.label || 'Data Pack');
      }
      if (els.packLoadPct) {
        els.packLoadPct.textContent = pct + '%';
      }
      if (els.packLoadProgress) {
        els.packLoadProgress.setAttribute('aria-valuenow', String(pct));
      }
      if (els.packLoadFill && typeof setPctClass === 'function') {
        setPctClass(els.packLoadFill, 'u-w-', pct);
      }
      if (els.packLoadBanner) {
        if (active) els.packLoadBanner.classList.remove('hidden');
        else els.packLoadBanner.classList.add('hidden');
      }
    }

    function getPackLoadProgress() {
      return {
        active: packLoadUiState.active,
        phase: packLoadUiState.phase,
        label: packLoadUiState.label,
        loaded: packLoadUiState.loaded,
        total: packLoadUiState.total,
        percent: packLoadUiState.percent,
        sliceCount: packLoadUiState.sliceCount,
        lastLoadMs: packLoadUiState.lastLoadMs,
        bannerVisible: Boolean(els.packLoadBanner && !els.packLoadBanner.classList.contains('hidden'))
      };
    }

    if (global.ScReplayShipModels && typeof global.ScReplayShipModels.setProgressHandler === 'function') {
      global.ScReplayShipModels.setProgressHandler(updatePackLoadProgressUI);
    }

    function propagateShipMetrics() {
      var metrics = state.activeShipMetrics || null;
      var activeTr = getActivePlayerTrack();
      if (activeTr && activeTr.dataset) {
        activeTr.shipMetrics = metrics;
        actions.reapplyTrackRtsIfPhysicsChanged(activeTr);
      }
      state.physicsValidation = (global.ScReplayParser && global.ScReplayParser.computePhysicsValidation)
        ? global.ScReplayParser.computePhysicsValidation(state.dataset, metrics, state.camConvention)
        : null;
      renderer3d.setShipMetrics(metrics);
      renderer3d.setPhysicsValidation(state.physicsValidation);
      renderer2d.setShipMetrics(metrics);
      charts.setShipMetrics(metrics);
      charts.setPhysicsValidation(state.physicsValidation);
      if (global.ScReplayShipModels && typeof global.ScReplayShipModels.setActiveContext === 'function') {
        var activeF = (state.dataset && Array.isArray(state.dataset.frames) && state.dataset.frames[state.currentIndex])
          ? state.dataset.frames[state.currentIndex]
          : null;
        var resolvedKey = (global.__ApsilR3DMath && typeof global.__ApsilR3DMath.resolveModelKeyForFrame === 'function' && activeF)
          ? global.__ApsilR3DMath.resolveModelKeyForFrame(activeF, metrics, state.dataset)
          : null;
        if (!resolvedKey && state.viewMode === '3d' && renderer3d && typeof renderer3d.getDiagnostics === 'function') {
          var rDiagP = renderer3d.getDiagnostics();
          resolvedKey = rDiagP ? rDiagP.lastShipModelKey : null;
        }
        global.ScReplayShipModels.setActiveContext(resolvedKey, metrics);
      }
    }

    function isHostedHttpOrigin() {
      var proto = (typeof window !== 'undefined' && window.location && window.location.protocol) ? String(window.location.protocol) : '';
      return proto === 'http:' || proto === 'https:';
    }

    function syncPackOriginActions() {
      var hosted = isHostedHttpOrigin();
      if (els.btnPackChooseOptin) {
        if (hosted) els.btnPackChooseOptin.classList.remove('hidden');
        else els.btnPackChooseOptin.classList.add('hidden');
      }
      if (els.btnLoadOptinPackPopover) {
        if (hosted) els.btnLoadOptinPackPopover.classList.remove('hidden');
        else els.btnLoadOptinPackPopover.classList.add('hidden');
      }
      if (els.linkPackDownloadOffline) {
        if (!hosted) els.linkPackDownloadOffline.classList.remove('hidden');
        else els.linkPackDownloadOffline.classList.add('hidden');
      }
      if (els.linkDownloadPackPopover) {
        if (!hosted) els.linkDownloadPackPopover.classList.remove('hidden');
        else els.linkDownloadPackPopover.classList.add('hidden');
      }
    }

    function syncShipStyleControls() {
      if (els.shipStylePresetSelect) els.shipStylePresetSelect.value = state.shipStylePreset || 'apsil_signature';
      if (els.shipSignatureFinishSelect) {
        els.shipSignatureFinishSelect.value = state.shipSignatureFinish || 'apsil_blackbox_amber';
        var isSig = (state.shipStylePreset || 'apsil_signature') === 'apsil_signature';
        els.shipSignatureFinishSelect.disabled = !isSig;
        if (els.shipFinishRow) {
          if (isSig) els.shipFinishRow.classList.remove('ship-finish-disabled');
          else els.shipFinishRow.classList.add('ship-finish-disabled');
        }
      }
    }

    function setShipStylePreset(styleId) {
      if (styleId !== 'apsil_signature' && styleId !== 'tactical_iff' && styleId !== 'fleet_livery') return false;
      state.shipStylePreset = styleId;
      syncShipStyleControls();
      if (renderer3d && typeof renderer3d.setShipStylePreset === 'function') {
        renderer3d.setShipStylePreset(styleId);
      }
      return true;
    }

    function setShipSignatureFinish(finishId) {
      var Skins = global.ScReplayShipSkins;
      if (!Skins || !Skins.SIGNATURE_FINISHES || !Skins.SIGNATURE_FINISHES[finishId]) return false;
      state.shipSignatureFinish = finishId;
      syncShipStyleControls();
      if (renderer3d && typeof renderer3d.setShipSignatureFinish === 'function') {
        renderer3d.setShipSignatureFinish(finishId);
      }
      return true;
    }

    function setPackChoiceStatus(msg) {
      if (els.packChoiceOptinStatus) els.packChoiceOptinStatus.textContent = msg || '';
    }

    function openPackChoiceModal() {
      syncPackOriginActions();
      setPackChoiceStatus('');
      if (actions.closeAllPopovers) actions.closeAllPopovers();
      if (els.packChoiceModal) els.packChoiceModal.classList.remove('hidden');
      return true;
    }

    function closePackChoiceModal() {
      state.packChoiceSessionDismissed = true;
      if (els.packChoiceModal) els.packChoiceModal.classList.add('hidden');
      return true;
    }

    function formatPackTrustLabel(trust, fr) {
      var st = trust && trust.status ? trust.status : 'builtin';
      if (st === 'verified') return fr ? 'Officiel Apsil \u2713' : 'Official Apsil \u2713';
      if (st === 'unsigned') return fr ? 'Pack communautaire' : 'Community Pack';
      if (st === 'invalid') return fr ? 'Signature invalide' : 'Invalid signature';
      if (st === 'unverified_no_crypto') return fr ? 'Non v\u00E9rifi\u00E9 (WebCrypto)' : 'Unverified (WebCrypto)';
      return fr ? 'MIT int\u00E9gr\u00E9' : 'MIT Built-in';
    }

    function updateDataPackPill() {
      var fr = state.language === 'fr';
      var trust = state.activePackTrust || { status: 'builtin', verified: false, code: 'BUILTIN', kid: null, signedUtc: null };
      var smSum = (global.ScReplayShipModels && typeof global.ScReplayShipModels.getSummary === 'function')
        ? global.ScReplayShipModels.getSummary()
        : { loaded: false, sourceLabel: 'built-in', defaultPackProfile: 'bootstrap-fallback', packProfile: 'bootstrap-fallback', builtinArchetypeCount: 18, archetypeCount: 18, shipCount: 0, interiorCount: 0, activeModelSource: 'builtin-fallback', physicsStatus: 'generic' };
      var dbLoaded = Boolean(shipDb && shipDb.loaded);
      var anyLoaded = Boolean(dbLoaded || smSum.loaded);
      var shipCount = dbLoaded && Array.isArray(shipDb.entries) ? shipDb.entries.length : (smSum.shipCount || 0);
      var archCount = smSum.archetypeCount || smSum.builtinArchetypeCount || 0;
      var activeProfile = (shipDb && shipDb.packMeta && shipDb.packMeta.profile) || smSum.packProfile || '';
      if (els.btnDataPackPill) {
        els.btnDataPackPill.classList.toggle('is-loaded', anyLoaded);
        els.btnDataPackPill.classList.toggle('is-verified', anyLoaded && trust.status === 'verified');
        els.btnDataPackPill.classList.toggle('is-sig-invalid', trust.status === 'invalid');
      }
      if (els.dataPackPillLabel) {
        if (trust.status === 'invalid') els.dataPackPillLabel.textContent = fr ? 'Pack: Sig. invalide' : 'Pack: Invalid Sig';
        else if (!anyLoaded) els.dataPackPillLabel.textContent = fr ? 'Pack: G\u00E9n\u00E9rique' : 'Pack: Generic';
        else if (trust.status === 'verified') els.dataPackPillLabel.textContent = fr ? 'Pack: Apsil \u2713' : 'Pack: Apsil \u2713';
        else if (activeProfile === 'apsil-fanmade') els.dataPackPillLabel.textContent = 'Pack: Apsil Fan-Made';
        else els.dataPackPillLabel.textContent = fr ? 'Pack: Chargé · Comm.' : 'Pack: Loaded · Comm.';
      }
      if (els.dpDiagStatus) {
        els.dpDiagStatus.textContent = anyLoaded
          ? ('Loaded (' + (dbLoaded ? (shipDb.sourceLabel || 'local') : (smSum.sourceLabel || 'local')) + ')')
          : 'Generic (MIT ' + (smSum.builtinArchetypeCount || archCount) + ' arch)';
      }
      if (els.dpDiagSignature) {
        els.dpDiagSignature.textContent = formatPackTrustLabel(trust, fr);
        els.dpDiagSignature.className = 'dp-sig-badge' +
          (trust.status === 'verified' ? ' dp-sig-badge--verified' :
          (trust.status === 'unsigned' ? ' dp-sig-badge--community' :
          (trust.status === 'invalid' ? ' dp-sig-badge--invalid' : '')));
      }
      if (els.dpDiagModelSrc) {
        els.dpDiagModelSrc.textContent = smSum.activeModelSource || 'builtin-fallback';
      }
      if (els.dpDiagPhysics) {
        els.dpDiagPhysics.textContent = smSum.physicsStatus || 'generic';
      }
      if (els.dpDiagCounts) {
        var intTxt = smSum.interiorCount > 0 ? (' \u00B7 ' + smSum.interiorCount + ' int') : '';
        var mapTxt = smSum.mapCount > 0 ? (' \u00B7 ' + smSum.mapCount + ' maps') : '';
        var trkTxt = smSum.trackCount > 0 ? (' \u00B7 ' + smSum.trackCount + ' tracks') : '';
        els.dpDiagCounts.textContent = shipCount + ' ships \u00B7 ' + archCount + ' arch' + intTxt + mapTxt + trkTxt;
      }
    }

    function syncMapAndTrackSelectors() {
      var sm = global.ScReplayShipModels;
      var maps = (sm && typeof sm.listMaps25d === 'function') ? sm.listMaps25d() : [];
      var tracks = (sm && typeof sm.listTracks3d === 'function') ? sm.listTracks3d() : [];
      if (els.map25dSelect) {
        var curMapVal = state.manualMap25dKey || 'auto';
        var autoMapLbl = (state.activeMap25d && state.manualMap25dKey === 'auto')
          ? ('Auto (' + (state.activeMap25d.name || state.activeMap25d.key) + ')')
          : 'Auto';
        var mHtml = '<option value="auto">' + escapeHtml(autoMapLbl) + '</option>';
        for (var mi = 0; mi < maps.length; mi++) {
          mHtml += '<option value="' + escapeHtml(maps[mi].key) + '">' + escapeHtml(maps[mi].name || maps[mi].key) + '</option>';
        }
        mHtml += '<option value="off">Off</option>';
        els.map25dSelect.innerHTML = mHtml;
        var hasCurM = (curMapVal === 'auto' || curMapVal === 'off');
        if (!hasCurM) {
          for (var mc = 0; mc < maps.length; mc++) { if (maps[mc].key === curMapVal) { hasCurM = true; break; } }
        }
        if (!hasCurM) { state.manualMap25dKey = 'auto'; curMapVal = 'auto'; }
        els.map25dSelect.value = curMapVal;
      }
      if (els.track3dSelect) {
        var curTrkVal = state.manualTrack3dKey || 'auto';
        var autoTrkLbl = (state.activeTrack3d && state.manualTrack3dKey === 'auto')
          ? ('Auto (' + (state.activeTrack3d.name || state.activeTrack3d.key) + ')')
          : 'Auto';
        var tHtml = '<option value="auto">' + escapeHtml(autoTrkLbl) + '</option>';
        for (var ti = 0; ti < tracks.length; ti++) {
          tHtml += '<option value="' + escapeHtml(tracks[ti].key) + '">' + escapeHtml(tracks[ti].name || tracks[ti].key) + '</option>';
        }
        tHtml += '<option value="off">Off</option>';
        els.track3dSelect.innerHTML = tHtml;
        var hasCurT = (curTrkVal === 'auto' || curTrkVal === 'off');
        if (!hasCurT) {
          for (var tc = 0; tc < tracks.length; tc++) { if (tracks[tc].key === curTrkVal) { hasCurT = true; break; } }
        }
        if (!hasCurT) { state.manualTrack3dKey = 'auto'; curTrkVal = 'auto'; }
        els.track3dSelect.value = curTrkVal;
      }
    }

    function preScanReplayAssets(dataset, players) {
      var ds = dataset || state.dataset;
      if (!ds || !Array.isArray(ds.frames)) {
        state.replayPreScan = null;
        return null;
      }
      var shipClasses = Object.create(null);
      var shipZones = Object.create(null);
      var hasShipLocal = false;
      var scanList = (Array.isArray(players) && players.length > 0) ? players : [{ dataset: ds }];
      for (var pi = 0; pi < scanList.length; pi++) {
        var pds = scanList[pi] && scanList[pi].dataset;
        if (!pds || !Array.isArray(pds.frames)) continue;
        var frs = pds.frames;
        var stride = Math.max(1, Math.floor(frs.length / 400));
        for (var fi = 0; fi < frs.length; fi += stride) {
          var f = frs[fi];
          if (!f) continue;
          if (f.vehicle && f.vehicle.class_name) shipClasses[String(f.vehicle.class_name)] = true;
          if (f.location && f.location.ship_zone) shipZones[String(f.location.ship_zone)] = true;
          if (f.pos && f.pos.SHIP_LOCAL) hasShipLocal = true;
        }
      }
      var sm = global.ScReplayShipModels;
      var autoMap = (sm && typeof sm.resolveMap25dForDataset === 'function') ? sm.resolveMap25dForDataset(ds) : null;
      var autoTrk = (sm && typeof sm.resolveTrack3dForDataset === 'function') ? sm.resolveTrack3dForDataset(ds) : null;
      var picked = pickExclusiveAutoDomain(ds, autoMap, autoTrk);
      autoMap = picked.map;
      autoTrk = picked.track;
      state.replayPreScan = {
        shipClasses: Object.keys(shipClasses),
        shipZones: Object.keys(shipZones),
        hasShipLocal: hasShipLocal,
        gameMode: (ds.gameModeInfo && ds.gameModeInfo.raw) ? ds.gameModeInfo.raw : null,
        planet: ds.dominantPlanet || null,
        location: ds.dominantLocation || null,
        detectedMap25dKey: autoMap ? autoMap.key : null,
        detectedTrack3dKey: autoTrk ? autoTrk.key : null
      };
      return state.replayPreScan;
    }

    function pickExclusiveAutoDomain(ds, autoMap, autoTrk) {
      if (autoMap && autoTrk) {
        var isFps = Boolean((ds && ds.envSummary && ds.envSummary.isFpsDominant) ||
          (ds && ds.gameModeInfo && ds.gameModeInfo.category === 'fps'));
        if (isFps) return { map: autoMap, track: null };
        return { map: null, track: autoTrk };
      }
      return { map: autoMap || null, track: autoTrk || null };
    }

    function resolveActiveMapAndTrack(opts) {
      var o = opts || {};
      var sm = global.ScReplayShipModels;
      var prevMapKey = state.activeMap25d ? state.activeMap25d.key : null;
      var prevTrkKey = state.activeTrack3d ? state.activeTrack3d.key : null;

      var nextMap = null;
      var mapMode = state.manualMap25dKey || 'auto';
      if (sm) {
        if (mapMode === 'off') nextMap = null;
        else if (mapMode !== 'auto' && typeof sm.getMap25d === 'function') nextMap = sm.getMap25d(mapMode);
        else if (state.dataset && typeof sm.resolveMap25dForDataset === 'function') nextMap = sm.resolveMap25dForDataset(state.dataset);
      }

      var nextTrk = null;
      var trkMode = state.manualTrack3dKey || 'auto';
      if (sm) {
        if (trkMode === 'off') nextTrk = null;
        else if (trkMode !== 'auto' && typeof sm.getTrack3d === 'function') nextTrk = sm.getTrack3d(trkMode);
        else if (state.dataset && typeof sm.resolveTrack3dForDataset === 'function') nextTrk = sm.resolveTrack3dForDataset(state.dataset);
      }

      if (mapMode !== 'auto' && mapMode !== 'off' && nextMap && trkMode === 'auto') {
        nextTrk = null;
      } else if (trkMode !== 'auto' && trkMode !== 'off' && nextTrk && mapMode === 'auto') {
        nextMap = null;
      } else if (mapMode === 'auto' && trkMode === 'auto' && nextMap && nextTrk) {
        var excl = pickExclusiveAutoDomain(state.dataset, nextMap, nextTrk);
        nextMap = excl.map;
        nextTrk = excl.track;
      }

      state.activeMap25d = nextMap || null;
      state.activeTrack3d = nextTrk || null;
      if (renderer3d && typeof renderer3d.setActiveMap25d === 'function') {
        renderer3d.setActiveMap25d(state.activeMap25d, true);
      }
      if (renderer3d && typeof renderer3d.setActiveTrack3d === 'function') {
        renderer3d.setActiveTrack3d(state.activeTrack3d, true);
      }
      if (renderer2d && typeof renderer2d.setActiveMap25d === 'function') {
        renderer2d.setActiveMap25d(state.activeMap25d, true);
      }
      if (renderer2d && typeof renderer2d.setActiveTrack3d === 'function') {
        renderer2d.setActiveTrack3d(state.activeTrack3d, true);
      }
      syncMapAndTrackSelectors();

      var nextMapKey = state.activeMap25d ? state.activeMap25d.key : null;
      var nextTrkKey = state.activeTrack3d ? state.activeTrack3d.key : null;
      if (o.recomputeRace && nextTrkKey !== prevTrkKey && state.dataset && actions.recomputeDuelDebrief) {
        actions.recomputeDuelDebrief();
      }
      if (!o.skipRender && (nextMapKey !== prevMapKey || nextTrkKey !== prevTrkKey || o.forceRender)) {
        if (actions.renderActiveViewport) actions.renderActiveViewport();
      }
      return {
        map25dKey: nextMapKey,
        track3dKey: nextTrkKey
      };
    }

    function selectMap25d(keyOrMode) {
      var val = (typeof keyOrMode === 'string' && keyOrMode.trim()) ? keyOrMode.trim() : 'auto';
      state.manualMap25dKey = val;
      if (val !== 'auto' && val !== 'off' && state.manualTrack3dKey && state.manualTrack3dKey !== 'auto' && state.manualTrack3dKey !== 'off') {
        state.manualTrack3dKey = 'auto';
      }
      return resolveActiveMapAndTrack({ recomputeRace: true, forceRender: true });
    }

    function selectTrack3d(keyOrMode) {
      var val = (typeof keyOrMode === 'string' && keyOrMode.trim()) ? keyOrMode.trim() : 'auto';
      state.manualTrack3dKey = val;
      if (val !== 'auto' && val !== 'off' && state.manualMap25dKey && state.manualMap25dKey !== 'auto' && state.manualMap25dKey !== 'off') {
        state.manualMap25dKey = 'auto';
      }
      return resolveActiveMapAndTrack({ recomputeRace: true, forceRender: true });
    }

    function syncClearPackButton() {
      if (!els.btnClearPack) return;
      var smLoaded = Boolean(global.ScReplayShipModels && typeof global.ScReplayShipModels.getSummary === 'function' && global.ScReplayShipModels.getSummary().loaded);
      var anyLoaded = Boolean((shipDb && shipDb.loaded) || smLoaded);
      if (anyLoaded) els.btnClearPack.classList.remove('hidden');
      else els.btnClearPack.classList.add('hidden');
      updateDataPackPill();
    }

    function updateShipDbBadge() {
      if (!els.shipDbBadge) return;
      els.shipDbBadge.classList.remove('loaded', 'matched', 'unmatched');
      syncClearPackButton();
      if (!shipDb || !shipDb.loaded) {
        els.shipDbBadge.textContent = 'ShipDB: Off';
        els.shipDbBadge.title = 'Optional local ShipDB not loaded';
        if (els.shipTabDot) els.shipTabDot.classList.add('hidden');
        return;
      }
      if (state.activeShipMetrics && state.activeShipMetrics.name) {
        els.shipDbBadge.textContent = 'Ship: ' + state.activeShipMetrics.name;
        els.shipDbBadge.title = 'Matched via ' + (state.activeShipMatchMethod || 'manual') + ' (' + shipDb.entries.length + ' ships in DB)';
        els.shipDbBadge.classList.add('matched');
        if (els.shipTabDot) els.shipTabDot.classList.remove('hidden');
      } else {
        var cands = state.dataset && state.dataset.frames.length ? getCaptureShipCandidates(state.dataset.frames[state.currentIndex]) : { vehClass: null, shipZone: null };
        if (cands.vehClass || cands.shipZone) {
          els.shipDbBadge.textContent = 'ShipDB: Unmatched';
          els.shipDbBadge.title = 'Loaded ' + shipDb.entries.length + ' ships, no match for ' + (cands.vehClass || cands.shipZone);
          els.shipDbBadge.classList.add('unmatched');
        } else {
          els.shipDbBadge.textContent = 'ShipDB: ' + shipDb.entries.length;
          els.shipDbBadge.title = 'Loaded ' + shipDb.entries.length + ' ships from ' + shipDb.sourceLabel;
          els.shipDbBadge.classList.add('loaded');
        }
        if (els.shipTabDot) els.shipTabDot.classList.add('hidden');
      }
    }

    function applyResolvedShip(entry, detail, matchMethod) {
      state.activeShipEntry = entry || null;
      state.activeShipDetail = detail || null;
      state.activeShipMatchMethod = matchMethod || null;
      state.activeShipMetrics = (entry && global.ScReplayShipDb && global.ScReplayShipDb.extractShipMetrics)
        ? global.ScReplayShipDb.extractShipMetrics(detail, entry)
        : null;
      propagateShipMetrics();
      updateShipDbBadge();
      updateShipModelsBadge();
      actions.updateHud();
      actions.updatePlayerRosterValues();
      actions.buildEventUI();
      renderShipCicPanel();
    }

    function resolveActiveShipForFrame(frame, force) {
      if (!shipDb || !shipDb.loaded) {
        if (state.activeShipMetrics || state.activeShipEntry) {
          state.activeShipLookupKey = null;
          state._noPackShipSig = null;
          applyResolvedShip(null, null, null);
        } else {
          var noPackCands = frame ? getCaptureShipCandidates(frame) : { vehClass: null, shipZone: null };
          var noPackSig = (noPackCands.vehClass || '') + '|' + (noPackCands.shipZone || '');
          if (!force && state._noPackShipSig === noPackSig) {
            return;
          }
          state._noPackShipSig = noPackSig;
          updateShipDbBadge();
          if (state.sidebarTab === 'ship' || force) renderShipCicPanel();
        }
        return;
      }
      state._noPackShipSig = null;

      if (state.manualShipOverrideId && !force) {
        return;
      }

      var cands = getCaptureShipCandidates(frame);
      var lookupKey = (cands.vehClass || '') + '|' + (cands.shipZone || '') + '|' + (cands.vehName || '');
      if (!force && lookupKey === state.activeShipLookupKey) {
        return;
      }
      state.activeShipLookupKey = lookupKey;

      var resolved = shipDb.resolveEntry(cands.vehClass, cands.shipZone, cands.vehName);
      if (!resolved) {
        applyResolvedShip(null, null, null);
        return;
      }

      var mySeq = ++rt.shipResolveSeq;
      var cached = shipDb.shipCache[resolved.entry.id] || null;
      if (cached) {
        applyResolvedShip(resolved.entry, cached, resolved.matchMethod);
      } else {
        // Apply index-level metrics right away, then upgrade when full JSON finishes loading
        applyResolvedShip(resolved.entry, null, resolved.matchMethod);
        shipDb.getShipDetail(resolved.entry).then(function (detail) {
          if (mySeq !== rt.shipResolveSeq) return;
          if (detail) {
            applyResolvedShip(resolved.entry, detail, resolved.matchMethod);
          }
        });
      }
    }

    function selectShipById(id) {
      if (!shipDb || !shipDb.loaded) return false;
      if (!id) {
        state.manualShipOverrideId = null;
        state.activeShipLookupKey = null;
        var curF = (state.dataset && state.dataset.frames[state.currentIndex]) ? state.dataset.frames[state.currentIndex] : null;
        resolveActiveShipForFrame(curF, true);
        return true;
      }
      var entry = shipDb.getEntryById(id);
      if (!entry) return false;
      state.manualShipOverrideId = entry.id;
      var mySeq = ++rt.shipResolveSeq;
      var cached = shipDb.shipCache[entry.id] || null;
      applyResolvedShip(entry, cached, 'manual');
      if (!cached) {
        shipDb.getShipDetail(entry).then(function (detail) {
          if (mySeq !== rt.shipResolveSeq) return;
          if (detail) applyResolvedShip(entry, detail, 'manual');
        });
      }
      return true;
    }

    function clearShipDb() {
      if (shipDb) shipDb.clear();
      rt.shipResolveSeq++;
      state.manualShipOverrideId = null;
      state.activeShipLookupKey = null;
      applyResolvedShip(null, null, null);
    }

    function updateShipModelsBadge() {
      if (!els.shipModelsBadge) return;
      els.shipModelsBadge.classList.remove('loaded', 'matched', 'unmatched');
      syncClearPackButton();
      var sum = (global.ScReplayShipModels && typeof global.ScReplayShipModels.getSummary === 'function')
        ? global.ScReplayShipModels.getSummary()
        : { loaded: false, sourceLabel: 'built-in', archetypeCount: 0, shipCount: 0 };
      if (!state.showShipModels) {
        els.shipModelsBadge.textContent = 'Models: Off (Delta)';
        els.shipModelsBadge.title = '3D ship models disabled — rendering default 3D delta arrow';
        return;
      }
      var activeKey = null;
      if (renderer3d && typeof renderer3d.getDiagnostics === 'function') {
        var rDiag = renderer3d.getDiagnostics();
        if (rDiag && rDiag.lastShipModelKey) activeKey = rDiag.lastShipModelKey;
      }
      if (global.ScReplayShipModels && typeof global.ScReplayShipModels.setActiveContext === 'function') {
        global.ScReplayShipModels.setActiveContext(activeKey, state.activeShipMetrics || null);
        sum = global.ScReplayShipModels.getSummary();
      }
      var activeDef = (activeKey && global.ScReplayShipModels && typeof global.ScReplayShipModels.getModel === 'function')
        ? global.ScReplayShipModels.getModel(activeKey)
        : null;
      var srcMeta = 'source=' + (sum.activeModelSource || 'builtin-fallback') + ' · physics=' + (sum.physicsStatus || 'generic');
      var baseText = sum.loaded
        ? ('Models: ' + sum.archetypeCount + ' arch / ' + sum.shipCount)
        : ('Models: ' + sum.archetypeCount + ' arch');
      if (activeKey && (activeKey.indexOf('ship:') === 0 || activeKey.indexOf('arch:') === 0 || activeKey.indexOf('custom:') === 0) && activeDef) {
        var archName = activeDef.archetype || activeDef.key || activeKey;
        els.shipModelsBadge.textContent = baseText + ' \u00B7 ' + archName;
        els.shipModelsBadge.title = 'Active: ' + (activeDef.name || activeDef.label || archName) + ' [' + archName + '] ' + srcMeta + ' · scaleX=' +
          (activeDef.scaleX || 1) + ' scaleZ=' + (activeDef.scaleZ || 1) +
          (sum.loaded ? (' (' + sum.archetypeCount + ' archetypes / ' + sum.shipCount + ' ships from ' + sum.sourceLabel + ')') : ' (built-in generic archetypes)');
        els.shipModelsBadge.classList.add('matched');
      } else {
        els.shipModelsBadge.textContent = baseText;
        els.shipModelsBadge.title = (sum.loaded
          ? ('Loaded ' + sum.archetypeCount + ' archetypes & ' + sum.shipCount + ' ship mappings from ' + sum.sourceLabel)
          : ('Using ' + sum.archetypeCount + ' built-in generic 3D archetypes (optional external pack not loaded)')) + ' · ' + srcMeta;
        if (sum.loaded) els.shipModelsBadge.classList.add('loaded');
      }
      updateDataPackPill();
    }

    function setShowShipModels(show) {
      var enabled = (typeof show === 'string') ? (show.toLowerCase() !== 'off' && show !== 'false' && show !== '0') : Boolean(show);
      state.showShipModels = enabled;
      if (els.shipModelsModeSelect) els.shipModelsModeSelect.value = enabled ? 'on' : 'off';
      if (renderer3d && typeof renderer3d.setShowShipModels === 'function') {
        renderer3d.setShowShipModels(enabled);
      }
      updateShipModelsBadge();
      actions.savePrefs();
    }

    function refreshAfterShipModelsChange() {
      if (state.model) {
        actions.syncMultiTrackRenderState(true);
      } else {
        renderer3d.render();
      }
      updateShipModelsBadge();
    }

    function loadShipModelsObjects(indexOrPackObj, archetypesMap, label) {
      if (!global.ScReplayShipModels || typeof global.ScReplayShipModels.loadFromObjects !== 'function') {
        throw new Error('ScReplayShipModels loader is not available.');
      }
      var res = global.ScReplayShipModels.loadFromObjects(indexOrPackObj, archetypesMap, label);
      refreshAfterShipModelsChange();
      return res;
    }

    function clearShipModels() {
      if (global.ScReplayShipModels && typeof global.ScReplayShipModels.clearExternal === 'function') {
        global.ScReplayShipModels.clearExternal();
      }
      refreshAfterShipModelsChange();
    }

    function loadShipDbObjects(indexObj, shipsMap, label) {
      if (!shipDb) throw new Error('ScReplayShipDb is not loaded.');
      var res = shipDb.loadFromObjects(indexObj, shipsMap, label);
      state.manualShipOverrideId = null;
      state.activeShipLookupKey = null;
      if (!state.userTouchedShipScale && actions.setShipScaleMode) {
        actions.setShipScaleMode('true', true);
      }
      var curF = (state.dataset && state.dataset.frames[state.currentIndex]) ? state.dataset.frames[state.currentIndex] : null;
      resolveActiveShipForFrame(curF, true);
      return res;
    }

    function verifyUnifiedPackTrust(packObj) {
      if (global.ApsilPackSignature && typeof global.ApsilPackSignature.verifyPackSignature === 'function') {
        return global.ApsilPackSignature.verifyPackSignature(packObj);
      }
      var hasSig = Boolean(packObj && packObj.meta && packObj.meta.signature);
      return Promise.resolve(hasSig
        ? { status: 'unverified_no_crypto', verified: false, code: 'NO_VERIFIER', kid: null, signedUtc: null }
        : { status: 'unsigned', verified: false, code: 'UNSIGNED', kid: null, signedUtc: null });
    }

    function reportInvalidPackSignature(trust) {
      var fr = state.language === 'fr';
      var code = (trust && trust.code) ? trust.code : 'SIG_INVALID';
      var msg = fr
        ? ('Signature ES256 invalide (pack alt\u00E9r\u00E9) [' + code + ']')
        : ('Invalid ES256 signature (tampered pack) [' + code + ']');
      state.activePackTrust = trust || { status: 'invalid', verified: false, code: code, kid: null, signedUtc: null };
      updateDataPackPill();
      setPackChoiceStatus(msg);
      if (actions.showFileLoadError) actions.showFileLoadError(msg);
      return new Error(msg);
    }

    function shouldMergeIncomingPack(packObj, explicitMerge) {
      if (explicitMerge === true) return true;
      if (explicitMerge === false) return false;
      var smLoaded = Boolean(global.ScReplayShipModels && typeof global.ScReplayShipModels.getSummary === 'function' && global.ScReplayShipModels.getSummary().loaded);
      var anyLoaded = Boolean((shipDb && shipDb.loaded) || smLoaded);
      if (!anyLoaded) return false;
      if (els.chkPackMergeMode && els.chkPackMergeMode.checked) return true;
      var hasShips = Array.isArray(packObj && packObj.ships) && packObj.ships.length > 0;
      var hasModels = Boolean(packObj && packObj.models_3d && Object.keys(packObj.models_3d).length > 0);
      return (!hasShips && !hasModels);
    }

    function computeEffectivePackTrust(prevTrust, nextTrust, wasMerged) {
      if (!wasMerged) return nextTrust;
      if (nextTrust && nextTrust.status === 'invalid') return nextTrust;
      if (prevTrust && prevTrust.status === 'verified' && nextTrust && nextTrust.status === 'verified') {
        return nextTrust;
      }
      if (prevTrust && prevTrust.status === 'verified' && (!nextTrust || nextTrust.status !== 'verified')) {
        return { status: 'unsigned', verified: false, code: 'MERGED_COMMUNITY', kid: null, signedUtc: null };
      }
      if (nextTrust && nextTrust.status === 'verified' && prevTrust && prevTrust.status === 'unsigned') {
        return { status: 'unsigned', verified: false, code: 'MERGED_COMMUNITY', kid: null, signedUtc: null };
      }
      return nextTrust || { status: 'unsigned', verified: false, code: 'UNSIGNED', kid: null, signedUtc: null };
    }

    function finalizeUnifiedPackLoad(packObj, packLabel, preVerifiedTrust, dbRes, mdlRes, wasMerged, prevTrust) {
      rt.packVerifySeq = (rt.packVerifySeq || 0) + 1;
      var myVerifySeq = rt.packVerifySeq;
      if (preVerifiedTrust && typeof preVerifiedTrust === 'object') {
        state.activePackTrust = computeEffectivePackTrust(prevTrust, preVerifiedTrust, wasMerged);
      } else {
        var hasSig = Boolean(packObj.meta.signature);
        var pendingT = hasSig
          ? { status: 'unverified_no_crypto', verified: false, code: 'CHECKING', kid: null, signedUtc: null }
          : { status: 'unsigned', verified: false, code: 'UNSIGNED', kid: null, signedUtc: null };
        state.activePackTrust = computeEffectivePackTrust(prevTrust, pendingT, wasMerged);
      }

      state.manualShipOverrideId = null;
      state.activeShipLookupKey = null;
      var curF = (state.dataset && state.dataset.frames[state.currentIndex]) ? state.dataset.frames[state.currentIndex] : null;
      var smSummaryNow = (global.ScReplayShipModels && typeof global.ScReplayShipModels.getSummary === 'function')
        ? global.ScReplayShipModels.getSummary()
        : { shipCount: 0, modelCount: 0, mapCount: 0, trackCount: 0 };
      var shipCount = (shipDb && shipDb.loaded && Array.isArray(shipDb.entries)) ? shipDb.entries.length : (dbRes ? dbRes.shipCount : (mdlRes ? mdlRes.shipCount : 0));
      var modelCount = smSummaryNow.modelCount || ((packObj.models_3d && typeof packObj.models_3d === 'object') ? Object.keys(packObj.models_3d).length : 0);

      if (!state.userTouchedShipScale && shipCount > 0 && actions.setShipScaleMode) {
        actions.setShipScaleMode('true', true);
      }
      resolveActiveShipForFrame(curF, true);
      if (state.dataset) preScanReplayAssets(state.dataset, state.players);
      resolveActiveMapAndTrack({ recomputeRace: true, skipRender: true });
      refreshAfterShipModelsChange();
      syncClearPackButton();
      closePackChoiceModal();
      updateDataPackPill();
      if (!preVerifiedTrust) {
        verifyUnifiedPackTrust(packObj).then(function (trust) {
          if (rt.packVerifySeq !== myVerifySeq) return;
          state.activePackTrust = computeEffectivePackTrust(prevTrust, trust, wasMerged);
          updateDataPackPill();
        }).catch(function () {});
      }
      if (state.dataset) {
        if (els.dropOverlay) els.dropOverlay.classList.add('hidden');
        renderShipCicPanel();
      } else {
        if (els.fileMetaBadge) {
          var extras = '';
          if (smSummaryNow.mapCount > 0) extras += ' \u00B7 ' + smSummaryNow.mapCount + ' maps';
          if (smSummaryNow.trackCount > 0) extras += ' \u00B7 ' + smSummaryNow.trackCount + ' tracks';
          els.fileMetaBadge.textContent = 'Pack loaded: ' + packLabel + ' (' + shipCount + ' ships \u00B7 ' + modelCount + ' models' + extras + ') \u2014 Drop a replay to view';
        }
        actions.updateDropOverlayLabels();
        actions.setSidebarTab('ship');
      }
      return {
        loaded: true,
        merged: Boolean(wasMerged),
        sourceLabel: packLabel,
        shipCount: shipCount,
        modelCount: modelCount,
        mapCount: smSummaryNow.mapCount || 0,
        trackCount: smSummaryNow.trackCount || 0,
        hasFpsPhysics: Boolean(dbRes && dbRes.hasFpsPhysics),
        signatureStatus: state.activePackTrust.status
      };
    }

    function loadUnifiedPackObject(packObj, label, preVerifiedTrust, options) {
      if (!packObj || typeof packObj !== 'object' || !packObj.meta || packObj.meta.schema !== 'apsil_unified_pack/1') {
        throw new Error('Unsupported Data Pack schema (expected apsil_unified_pack/1).');
      }
      rt.packLoadSeq = (rt.packLoadSeq || 0) + 1;
      var opts = options || {};
      var doMerge = shouldMergeIncomingPack(packObj, opts.merge);
      var prevTrust = state.activePackTrust ? Object.assign({}, state.activePackTrust) : null;
      var packLabel = label || 'unified-pack';
      var dbRes = null;
      var mdlRes = null;
      if (shipDb && typeof shipDb.loadFromUnifiedPack === 'function') {
        dbRes = shipDb.loadFromUnifiedPack(packObj, packLabel, { merge: doMerge });
      }
      if (global.ScReplayShipModels && typeof global.ScReplayShipModels.loadFromUnifiedPack === 'function') {
        mdlRes = global.ScReplayShipModels.loadFromUnifiedPack(packObj, packLabel, { merge: doMerge });
      }
      updatePackLoadProgressUI({ active: false, phase: 'done', label: packLabel, loaded: 1, total: 1, percent: 100, sliceCount: 1 });
      return finalizeUnifiedPackLoad(packObj, packLabel, preVerifiedTrust, dbRes, mdlRes, doMerge, prevTrust);
    }

    function loadUnifiedPackObjectAsync(packObj, label, preVerifiedTrust, options) {
      if (!packObj || typeof packObj !== 'object' || !packObj.meta || !packObj.meta.schema || packObj.meta.schema !== 'apsil_unified_pack/1') {
        return Promise.reject(new Error('Unsupported Data Pack schema (expected apsil_unified_pack/1).'));
      }
      var myLoadSeq = (rt.packLoadSeq = (rt.packLoadSeq || 0) + 1);
      var opts = options || {};
      var doMerge = shouldMergeIncomingPack(packObj, opts.merge);
      var prevTrust = state.activePackTrust ? Object.assign({}, state.activePackTrust) : null;
      var packLabel = label || 'unified-pack';
      var asyncOpts = Object.assign({}, opts, { merge: doMerge });
      var asyncLoader = (global.ScReplayShipModels && typeof global.ScReplayShipModels.loadFromUnifiedPackAsync === 'function')
        ? global.ScReplayShipModels.loadFromUnifiedPackAsync(packObj, packLabel, asyncOpts)
        : Promise.resolve(global.ScReplayShipModels && typeof global.ScReplayShipModels.loadFromUnifiedPack === 'function'
            ? global.ScReplayShipModels.loadFromUnifiedPack(packObj, packLabel, { merge: doMerge })
            : null);

      return asyncLoader.then(function (mdlRes) {
        if (myLoadSeq !== rt.packLoadSeq) {
          var abortErr = new Error('Data Pack load superseded by a newer operation.');
          abortErr.code = 'PACK_LOAD_ABORTED';
          throw abortErr;
        }
        var dbRes = null;
        if (shipDb && typeof shipDb.loadFromUnifiedPack === 'function') {
          dbRes = shipDb.loadFromUnifiedPack(packObj, packLabel, { merge: doMerge });
        }
        return finalizeUnifiedPackLoad(packObj, packLabel, preVerifiedTrust, dbRes, mdlRes, doMerge, prevTrust);
      }).catch(function (err) {
        if (myLoadSeq === rt.packLoadSeq && !(err && err.code === 'PACK_LOAD_ABORTED')) {
          updatePackLoadProgressUI({ active: false, phase: 'error', label: packLabel, loaded: 0, total: 0, percent: 0, sliceCount: 0 });
        }
        throw err;
      });
    }

    function mergeUnifiedPackObjectAsync(packObj, label, preVerifiedTrust, options) {
      var opts = Object.assign({}, options || {}, { merge: true });
      return loadUnifiedPackObjectAsync(packObj, label, preVerifiedTrust, opts);
    }

    function loadCustomPackFromBase64(b64, label) {
      return decodeGzipBase64Json(b64).then(function (obj) {
        return verifyUnifiedPackTrust(obj).then(function (trust) {
          if (trust.status === 'invalid') {
            throw reportInvalidPackSignature(trust);
          }
          return loadUnifiedPackObjectAsync(obj, label || 'custom-pack/pack.js', trust).then(function (res) {
            state.customSlotLoaded = true;
            return res;
          });
        });
      });
    }

    // Session-only opt-in loader for hosted /packs/apsil-base-pack.js (ZERO cookie, ZERO localStorage, ZERO fetch())
    function loadHostedOptinPack() {
      if (!isHostedHttpOrigin()) {
        setPackChoiceStatus(state.language === 'fr' ? 'Utilisez le lien apsil.eu/packs.html hors-ligne.' : 'Use apsil.eu/packs.html when running offline.');
        return Promise.reject(new Error('Hosted opt-in pack is only available over http(s).'));
      }
      setPackChoiceStatus(state.language === 'fr' ? 'Chargement du pack fan-made…' : 'Loading fan-made pack…');
      if (els.btnPackChooseOptin) els.btnPackChooseOptin.disabled = true;
      window.__APSIL_OPTIN_PACK_GZ_B64__ = null;

      return new Promise(function (resolve, reject) {
        var sc = document.createElement('script');
        sc.src = '/packs/apsil-base-pack.js';
        sc.async = true;
        function cleanup() {
          if (els.btnPackChooseOptin) els.btnPackChooseOptin.disabled = false;
          if (sc && sc.parentNode) sc.parentNode.removeChild(sc);
        }
        sc.onload = function () {
          var b64 = window.__APSIL_OPTIN_PACK_GZ_B64__;
          cleanup();
          if (!b64 || typeof b64 !== 'string') {
            var emptyErr = new Error('Opt-in pack payload was empty.');
            setPackChoiceStatus(emptyErr.message);
            reject(emptyErr);
            return;
          }
          decodeGzipBase64Json(b64).then(function (obj) {
            return verifyUnifiedPackTrust(obj).then(function (trust) {
              if (trust.status === 'invalid') {
                throw reportInvalidPackSignature(trust);
              }
              return loadUnifiedPackObjectAsync(obj, 'Apsil Fan-Made (session)', trust).then(function (res) {
                setPackChoiceStatus('');
                resolve(res);
              });
            });
          }).catch(function (err) {
            if (err && err.code === 'PACK_LOAD_ABORTED') return;
            setPackChoiceStatus(String(err && err.message ? err.message : err));
            reject(err);
          });
        };
        sc.onerror = function () {
          cleanup();
          var netErr = new Error(state.language === 'fr' ? 'Pack /packs/apsil-base-pack.js indisponible sur ce serveur.' : 'Pack /packs/apsil-base-pack.js unavailable on this host.');
          setPackChoiceStatus(netErr.message);
          reject(netErr);
        };
        document.head.appendChild(sc);
      });
    }

    function initDefaultAndCustomPacks() {
      syncPackOriginActions();
      syncShipStyleControls();
      var pubB64 = (typeof window.__APSIL_PUBLIC_ARCHETYPES_GZ_B64__ === 'string' && window.__APSIL_PUBLIC_ARCHETYPES_GZ_B64__.length > 0)
        ? window.__APSIL_PUBLIC_ARCHETYPES_GZ_B64__
        : null;
      var customB64 = (typeof window.__APSIL_CUSTOM_PACK_GZ_B64__ === 'string' && window.__APSIL_CUSTOM_PACK_GZ_B64__.length > 0)
        ? window.__APSIL_CUSTOM_PACK_GZ_B64__
        : ((typeof window.__APSIL_DEFAULT_PACK_GZ_B64__ === 'string' && window.__APSIL_DEFAULT_PACK_GZ_B64__.length > 0 && window.__APSIL_DEFAULT_PACK_GZ_B64__ !== pubB64)
            ? window.__APSIL_DEFAULT_PACK_GZ_B64__
            : null);

      var chain = Promise.resolve();
      if (pubB64) {
        chain = chain.then(function () {
          return decodeGzipBase64Json(pubB64).then(function (pubObj) {
            if (global.ScReplayShipModels && typeof global.ScReplayShipModels.loadBuiltinArchetypePack === 'function') {
              global.ScReplayShipModels.loadBuiltinArchetypePack(pubObj);
            }
            if (shipDb && typeof shipDb.loadBuiltinBaseline === 'function') {
              shipDb.loadBuiltinBaseline(pubObj);
            }
          }).catch(function () {});
        });
      }
      if (customB64) {
        chain = chain.then(function () {
          return loadCustomPackFromBase64(customB64, 'custom-pack/pack.js').catch(function () {});
        });
      }
      return chain.then(function () {
        state.defaultPackReady = true;
        refreshAfterShipModelsChange();
        updateShipDbBadge();
        updateShipModelsBadge();
        updateDataPackPill();
        if (isHostedHttpOrigin() && !state.customSlotLoaded && !state.dataset && !state.packChoiceSessionDismissed) {
          openPackChoiceModal();
        }
        return true;
      });
    }

    function clearUnifiedPack() {
      rt.packVerifySeq = (rt.packVerifySeq || 0) + 1;
      rt.packLoadSeq = (rt.packLoadSeq || 0) + 1;
      state.activePackTrust = { status: 'builtin', verified: false, code: 'BUILTIN', kid: null, signedUtc: null };
      state.manualMap25dKey = 'auto';
      state.manualTrack3dKey = 'auto';
      state.activeMap25d = null;
      state.activeTrack3d = null;
      clearShipDb();
      clearShipModels();
      resolveActiveMapAndTrack({ recomputeRace: true, skipRender: true });
      updatePackLoadProgressUI({ active: false, phase: 'idle', label: '', loaded: 0, total: 0, percent: 0, sliceCount: 0 });
      if (!state.userTouchedShipScale && actions.setShipScaleMode) {
        actions.setShipScaleMode('auto', true);
      }
      syncClearPackButton();
      updateDataPackPill();
      if (actions.renderActiveViewport) actions.renderActiveViewport();
      if (!state.dataset) {
        if (els.fileMetaBadge) {
          els.fileMetaBadge.textContent = state.language === 'fr'
            ? 'Hors-ligne \u00B7 D\u00E9posez .jsonl / .apreplay ou choisissez un fichier'
            : 'Offline \u00B7 Drop .jsonl / .apreplay or choose file';
        }
        actions.updateDropOverlayLabels();
      }
    }

    function loadPackFile(file) {
      if (!file) return Promise.resolve(null);
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function (ev) {
          var buf = ev && ev.target ? ev.target.result : null;
          if (!buf) { reject(new Error('Empty file')); return; }
          decodeMaybeGzipText(buf).then(function (jsonText) {
            var clean = jsonText.charCodeAt(0) === 0xFEFF ? jsonText.slice(1) : jsonText;
            if (isSupportedUnifiedPackJson(clean)) {
              var obj = JSON.parse(clean);
              resolve(verifyUnifiedPackTrust(obj).then(function (trust) {
                if (trust.status === 'invalid') {
                  throw reportInvalidPackSignature(trust);
                }
                return loadUnifiedPackObjectAsync(obj, file.name || 'unified-pack', trust).then(function (loadedRes) {
                  if (state.dataset) actions.setSidebarTab('ship');
                  return loadedRes;
                });
              }));
            } else if (isSupportedShipModelsJson(clean) && global.ScReplayShipModels && typeof global.ScReplayShipModels.loadFromFileList === 'function') {
              resolve(global.ScReplayShipModels.loadFromFileList([{ name: file.name || 'shipmodels.json', data: JSON.parse(clean) }]).then(function (r) {
                refreshAfterShipModelsChange();
                return r;
              }));
            } else if (isSupportedShipDbJson(clean) && shipDb) {
              resolve(shipDb.loadFromFileList([{ name: file.name || 'shipdb.json', data: JSON.parse(clean) }]).then(function (r) {
                state.manualShipOverrideId = null;
                state.activeShipLookupKey = null;
                var curF = (state.dataset && state.dataset.frames[state.currentIndex]) ? state.dataset.frames[state.currentIndex] : null;
                resolveActiveShipForFrame(curF, true);
                actions.setSidebarTab('ship');
                return r;
              }));
            } else {
              throw new Error('Unsupported Data Pack JSON (expected apsil_unified_pack/1, ShipDB, or ShipModels JSON).');
            }
          }).catch(reject);
        };
        reader.onerror = function () { reject(new Error('Failed to read file: ' + (file.name || 'unknown'))); };
        reader.readAsArrayBuffer(file);
      });
    }

    function buildInteriorEnvCardHtml(curFrame) {
      if (!curFrame) return '';
      var locC = curFrame.location || {};
      var actC = curFrame.actor || {};
      var vehC = curFrame.vehicle || {};
      var gmC = curFrame.game || null;
      var hasAny = Boolean(
        (gmC && gmC.game_mode) ||
        locC.jurisdiction ||
        locC.local_container_zone ||
        actC.gravity !== null ||
        actC.pressure !== null ||
        actC.oxygen !== null ||
        vehC.doors_open ||
        vehC.gravity_generators !== null ||
        vehC.life_support !== null
      );
      if (!hasAny) return '';
      var gmInfoC = (gmC && gmC.game_mode && global.ScReplayParser && global.ScReplayParser.formatGameModeInfo)
        ? global.ScReplayParser.formatGameModeInfo(gmC.game_mode)
        : null;
      var isInShipOrStation = Boolean(
        (curFrame.actorContext && (curFrame.actorContext.inShip || curFrame.actorContext.insideShipZone || curFrame.actorContext.insideStationContainer)) ||
        locC.ship_zone ||
        locC.local_container_zone ||
        vehC.class_name ||
        vehC.name
      );
      var o2PctSp = actC.oxygen !== null
        ? ((window.ScReplayParser && ScReplayParser.normalizeOxygenPct) ? ScReplayParser.normalizeOxygenPct(actC.oxygen) : ((actC.oxygen >= 0 && actC.oxygen <= 1.01) ? actC.oxygen * 100 : actC.oxygen))
        : null;
      var envLine = (actC.gravity !== null ? fmtNum(actC.gravity, 2) + 'g' : '--') +
        ' · ' + (actC.pressure !== null ? fmtNum(actC.pressure, 2) + ' atm' : '--') +
        (o2PctSp !== null ? (' · O2 ' + fmtNum(o2PctSp, 0) + '%') : '');
      var sysLine = (vehC.doors_open ? vehC.doors_open.replace('DOOR_OPEN_STATE_', '') : '--') +
        ' · GravGen:' + (vehC.gravity_generators === null ? '--' : (vehC.gravity_generators ? 'ON' : 'OFF')) +
        ' · LifeSup:' + (vehC.life_support === null ? '--' : (vehC.life_support ? 'ON' : 'OFF'));
      return '<div class="cic-card">' +
        '<div class="cic-card-title">' + (isInShipOrStation ? 'Interior &amp; Environment Status' : 'Surface &amp; Environment') + '</div>' +
        '<div class="cic-kv"><span class="cic-k">Game Mode</span><span class="cic-v">' + escapeHtml(gmInfoC ? gmInfoC.label : '--') + '</span></div>' +
        '<div class="cic-kv"><span class="cic-k">Jurisdiction</span><span class="cic-v">' + escapeHtml(locC.jurisdiction || '--') + '</span></div>' +
        (locC.local_container_zone ? ('<div class="cic-kv"><span class="cic-k">Container</span><span class="cic-v">' + escapeHtml(locC.local_container_zone) + '</span></div>') : '') +
        '<div class="cic-kv"><span class="cic-k">Env (g / atm / O2)</span><span class="cic-v">' + escapeHtml(envLine) + '</span></div>' +
        (isFinite(actC.external_temp_c) && actC.external_temp_c !== null ? ('<div class="cic-kv"><span class="cic-k">Temp</span><span class="cic-v">' + escapeHtml(fmtNum(actC.external_temp_c, 0) + ' °C') + '</span></div>') : '') +
        (isInShipOrStation ? ('<div class="cic-kv"><span class="cic-k">Doors / Sys</span><span class="cic-v">' + escapeHtml(sysLine) + '</span></div>') : '') +
      '</div>';
    }

    function renderShipCicPanel() {
      if (!els.shipCicContent) return;
      var curFrame = (state.dataset && state.dataset.frames[state.currentIndex]) ? state.dataset.frames[state.currentIndex] : null;
      var cands = curFrame ? getCaptureShipCandidates(curFrame) : { vehClass: null, shipZone: null, vehName: null };
      var envCardHtml = buildInteriorEnvCardHtml(curFrame);
      var seatNameSig = (curFrame && curFrame.actor && curFrame.actor.seat_name) ? String(curFrame.actor.seat_name) : '';
      var roleSig = (curFrame && curFrame.actor && curFrame.actor.crew_role) ? String(curFrame.actor.crew_role) : '';
      var pvSig = state.physicsValidation ? (state.physicsValidation.overspeedCount + ':' + state.physicsValidation.overrateCount) : '';
      var cicSig = (shipDb && shipDb.loaded ? ('1:' + shipDb.entries.length) : '0') + '|' +
        (state.activeShipEntry ? state.activeShipEntry.id : '') + '|' +
        (state.activeShipDetail ? 'det' : 'idx') + '|' +
        (state.activeShipMatchMethod || '') + '|' +
        (state.manualShipOverrideId || '') + '|' +
        (cands.vehClass || '') + '|' + (cands.shipZone || '') + '|' +
        seatNameSig + '|' + roleSig + '|' + pvSig + '|' +
        (state.dataset ? 'ds' : 'empty') + '|' + envCardHtml.length + '|' + envCardHtml;
      if (els.shipCicContent.childNodes.length > 0 && rt._lastShipCicSig === cicSig) {
        return;
      }
      rt._lastShipCicSig = cicSig;

      if (!shipDb || !shipDb.loaded) {
        els.shipCicContent.innerHTML = envCardHtml +
          '<div class="cic-card">' +
            '<div class="cic-card-title">ShipDB Not Loaded</div>' +
            '<div class="cic-ship-sub">100% offline optional lookup. Click <strong>Load Pack</strong> in the top bar (or drop a <code>.json</code> / <code>.json.gz</code> Data Pack).</div>' +
            '<div class="cic-kv"><span class="cic-k">Detected Class</span><span class="cic-v">' + escapeHtml(cands.vehClass || '--') + '</span></div>' +
            '<div class="cic-kv"><span class="cic-k">OCR Ship Zone</span><span class="cic-v">' + escapeHtml(cands.shipZone || '--') + '</span></div>' +
          '</div>';
        return;
      }

      var optionsHtml = '<option value="">-- Auto-resolve --</option>';
      for (var oi = 0; oi < shipDb.entries.length; oi++) {
        var oe = shipDb.entries[oi];
        var selAttr = (state.activeShipEntry && state.activeShipEntry.id === oe.id) ? ' selected' : '';
        optionsHtml += '<option value="' + escapeHtml(oe.id) + '"' + selAttr + '>' + escapeHtml(oe.name || oe.class_name || oe.id) + '</option>';
      }

      var m = state.activeShipMetrics;
      if (!m) {
        var unm = shipDb.unmatchedKeys.length ? shipDb.unmatchedKeys.join(', ') : '--';
        if (!state.dataset) {
          var smSumCard = (global.ScReplayShipModels && typeof global.ScReplayShipModels.getSummary === 'function')
            ? global.ScReplayShipModels.getSummary()
            : { archetypeCount: 0, shipCount: 0 };
          var fpsTxt = shipDb.fpsPhysics ? 'Included' : 'None';
          els.shipCicContent.innerHTML = envCardHtml +
            '<div class="cic-card">' +
              '<div class="cic-card-title">Data Pack Loaded</div>' +
              '<div class="cic-ship-sub">' + escapeHtml(shipDb.sourceLabel || 'unified-pack') + ' — drop a replay to inspect a ship automatically, or browse below.</div>' +
              '<div class="cic-kv"><span class="cic-k">Ships</span><span class="cic-v">' + shipDb.entries.length + '</span></div>' +
              '<div class="cic-kv"><span class="cic-k">3D Models</span><span class="cic-v">' + smSumCard.archetypeCount + '</span></div>' +
              '<div class="cic-kv"><span class="cic-k">FPS Physics</span><span class="cic-v">' + fpsTxt + '</span></div>' +
              '<select id="cicManualShipSelect" class="cic-select">' + optionsHtml + '</select>' +
            '</div>';
        } else {
          els.shipCicContent.innerHTML = envCardHtml +
            '<div class="cic-card">' +
              '<div class="cic-card-title">No Matching Ship</div>' +
              '<div class="cic-ship-sub">Loaded ' + shipDb.entries.length + ' ships from ' + escapeHtml(shipDb.sourceLabel) + '.</div>' +
              '<div class="cic-kv"><span class="cic-k">Class</span><span class="cic-v">' + escapeHtml(cands.vehClass || '--') + '</span></div>' +
              '<div class="cic-kv"><span class="cic-k">Ship Zone</span><span class="cic-v">' + escapeHtml(cands.shipZone || '--') + '</span></div>' +
              '<div class="cic-kv"><span class="cic-k">Unmatched</span><span class="cic-v">' + escapeHtml(unm) + '</span></div>' +
              '<select id="cicManualShipSelect" class="cic-select">' + optionsHtml + '</select>' +
            '</div>';
        }
        var manSelEmpty = document.getElementById('cicManualShipSelect');
        if (manSelEmpty) {
          manSelEmpty.addEventListener('change', function () { selectShipById(this.value); });
        }
        return;
      }

      var szStr = (m.size.lengthM !== null)
        ? (fmtNum(m.size.lengthM, 0) + ' x ' + fmtNum(m.size.widthM, 0) + ' x ' + fmtNum(m.size.heightM, 0) + ' m')
        : '--';
      var massStr = m.massTotalKg !== null ? (fmtNum(m.massTotalKg / 1000, 1) + ' t') : '--';
      var crewStr = (m.crew.minCrew !== null ? m.crew.minCrew : '--') + ' / ' + (m.crew.crewStations !== null ? m.crew.crewStations : '--');

      var html = envCardHtml;
      var smCicSum = (global.ScReplayShipModels && typeof global.ScReplayShipModels.getSummary === 'function')
        ? global.ScReplayShipModels.getSummary()
        : { activeModelSource: 'builtin-fallback', physicsStatus: 'generic' };
      html += '<div class="cic-card">' +
        '<div class="cic-card-title">Identity &amp; Size</div>' +
        '<div class="cic-ship-name">' + escapeHtml(m.name || m.className || m.id) + '</div>' +
        '<div class="cic-ship-sub">' + escapeHtml((m.manufacturer || '--') + ' · ' + (m.role || m.career || '--')) + '</div>' +
        '<div class="cic-kv"><span class="cic-k">Class</span><span class="cic-v">' + escapeHtml(m.className || '--') + ' (' + escapeHtml(state.activeShipMatchMethod || 'auto') + ')</span></div>' +
        '<div class="cic-kv"><span class="cic-k">Model / Physics</span><span class="cic-v">' + escapeHtml((smCicSum.activeModelSource || 'builtin-fallback') + ' · ' + (smCicSum.physicsStatus || 'generic')) + '</span></div>' +
        '<div class="cic-kv"><span class="cic-k">Size (L/W/H)</span><span class="cic-v">' + escapeHtml(szStr) + '</span></div>' +
        '<div class="cic-kv"><span class="cic-k">Mass / Crew</span><span class="cic-v">' + escapeHtml(massStr + ' · ' + crewStr) + '</span></div>' +
        '<select id="cicManualShipSelect" class="cic-select" title="Override matched ship">' + optionsHtml + '</select>' +
      '</div>';

      var shFaceLabel = m.shield.faceType ? (m.shield.faceType + ' (' + (m.shield.faces || '?') + 'F)') : (m.shield.faces ? m.shield.faces + 'F' : '--');
      var flMeta = (m.countermeasures.flareCapacity !== null ? m.countermeasures.flareCapacity : '--') +
        (m.countermeasures.flareLaunchers !== null ? ' [' + m.countermeasures.flareLaunchers + 'L]' : '');
      var nsMeta = (m.countermeasures.noiseCapacity !== null ? m.countermeasures.noiseCapacity : '--') +
        (m.countermeasures.noiseLaunchers !== null ? ' [' + m.countermeasures.noiseLaunchers + 'L]' : '') +
        (m.countermeasures.noiseRangeM !== null ? ' · R' + Math.round(m.countermeasures.noiseRangeM) + 'm' : '');
      html += '<div class="cic-card">' +
        '<div class="cic-card-title">Defense &amp; Countermeasures</div>' +
        '<div class="cic-kv"><span class="cic-k">Shield</span><span class="cic-v">' + escapeHtml(shFaceLabel) + '</span></div>' +
        '<div class="cic-kv"><span class="cic-k">Shield HP / Regen</span><span class="cic-v">' + escapeHtml(fmtCompactHp(m.shield.hpTotal) + ' / ' + fmtCompactHp(m.shield.regenPerS) + '/s') + '</span></div>' +
        '<div class="cic-kv"><span class="cic-k">Hull / Armor</span><span class="cic-v">' + escapeHtml(fmtCompactHp(m.hull.health) + ' / ' + fmtCompactHp(m.hull.armorHealth)) + '</span></div>' +
        '<div class="cic-kv"><span class="cic-k">Decoy (Flare)</span><span class="cic-v">' + escapeHtml(flMeta) + '</span></div>' +
        '<div class="cic-kv"><span class="cic-k">Noise (Chaff)</span><span class="cic-v">' + escapeHtml(nsMeta) + '</span></div>' +
      '</div>';

      html += '<div class="cic-card">' +
        '<div class="cic-card-title">Flight Envelope</div>' +
        '<div class="cic-kv"><span class="cic-k">SCM / Boost / Max</span><span class="cic-v">' + escapeHtml(fmtNum(m.flight.scmMps, 0) + ' / ' + fmtNum(m.flight.boostForwardMps, 0) + ' / ' + fmtNum(m.flight.maxMps, 0) + ' m/s') + '</span></div>' +
        '<div class="cic-kv"><span class="cic-k">P / Y / R max</span><span class="cic-v">' + escapeHtml(fmtNum(m.flight.pitchDps, 0) + ' / ' + fmtNum(m.flight.yawDps, 0) + ' / ' + fmtNum(m.flight.rollDps, 0) + ' dps') + '</span></div>' +
      '</div>';

      if (state.physicsValidation) {
        var pv = state.physicsValidation;
        var peakTurnStr = fmtNum(pv.peakPitchPct, 0) + '% / ' + fmtNum(pv.peakYawPct, 0) + '% / ' + fmtNum(pv.peakRollPct, 0) + '%';
        var gRow = pv.maxG !== null
          ? ('<div class="cic-kv"><span class="cic-k">Peak G / Max G</span><span class="cic-v' + (pv.overaccelCount > 0 ? ' cic-warn' : '') + '">' + escapeHtml(fmtNum(pv.peakG, 1) + ' / ' + fmtNum(pv.maxG, 1) + ' G') + '</span></div>')
          : '';
        html += '<div class="cic-card">' +
          '<div class="cic-card-title">Physics Validation</div>' +
          '<div class="cic-kv"><span class="cic-k">Overspeed (&gt;max)</span><span class="cic-v' + (pv.overspeedCount > 0 ? ' cic-warn' : '') + '">' + pv.overspeedCount + ' frames</span></div>' +
          '<div class="cic-kv"><span class="cic-k">Angular Spikes</span><span class="cic-v' + (pv.overrateCount > 0 ? ' cic-warn' : '') + '">' + pv.overrateCount + ' frames</span></div>' +
          '<div class="cic-kv"><span class="cic-k">Peak Turn (P/Y/R)</span><span class="cic-v">' + escapeHtml(peakTurnStr) + '</span></div>' +
          gRow +
        '</div>';
      }

      var mountsHtml = '';
      mountsHtml += '<div class="cic-kv"><span class="cic-k">Pilot DPS / Alpha</span><span class="cic-v">' + escapeHtml(fmtNum(m.weaponry.pilotDps, 0) + ' / ' + fmtNum(m.weaponry.pilotAlpha, 0)) + '</span></div>';
      if (m.weaponry.turretDps !== null) {
        mountsHtml += '<div class="cic-kv"><span class="cic-k">Turret DPS</span><span class="cic-v">' + escapeHtml(fmtNum(m.weaponry.turretDps, 0)) + '</span></div>';
      }
      if (m.missiles.missileCount !== null && m.missiles.missileCount > 0) {
        mountsHtml += '<div class="cic-kv"><span class="cic-k">Missiles</span><span class="cic-v">' + escapeHtml(m.missiles.missileCount + ' (' + (m.missiles.rackCount || 0) + ' racks)') + '</span></div>';
      }
      var wmList = m.weaponMounts.list || [];
      for (var wi = 0; wi < wmList.length; wi++) {
        var mt = wmList[wi];
        var cat = String(mt.category || 'mount');
        var badgeCls = cat.indexOf('pdc') >= 0 ? 'pdc' : (cat.indexOf('turret') >= 0 ? 'turret' : '');
        var catLabel = cat.replace('_turret', '').replace('pilot_', 'pilot ');
        var wpns = Array.isArray(mt.weapons) ? mt.weapons : [];
        var wSummary = wpns.length > 0
          ? wpns.map(function (w) { return 'S' + (w.size || '?') + ' ' + (w.name || w.class_name || ''); }).join(', ')
          : ('S' + (mt.size_max || mt.size_min || '?') + ' empty');
        var hintParts = [];
        if (mt.location_hint) {
          if (mt.location_hint.longitudinal) hintParts.push(mt.location_hint.longitudinal);
          if (mt.location_hint.vertical) hintParts.push(mt.location_hint.vertical);
          if (mt.location_hint.lateral) hintParts.push(mt.location_hint.lateral);
        }
        mountsHtml += '<div class="cic-mount-row">' +
          '<div class="cic-mount-head"><span>' + escapeHtml(hintParts.length ? hintParts.join(' · ') : (mt.hardpoint || 'mount')) + '</span><span class="cic-badge ' + badgeCls + '">' + escapeHtml(catLabel) + '</span></div>' +
          '<div class="cic-ship-sub">' + escapeHtml(wSummary) + '</div>' +
        '</div>';
      }
      html += '<div class="cic-card"><div class="cic-card-title">Armament &amp; Turrets</div>' + mountsHtml + '</div>';

      var seats = m.crew.seats || [];
      if (seats.length > 0) {
        var curSeatName = (curFrame && curFrame.actor && curFrame.actor.seat_name) ? curFrame.actor.seat_name.toLowerCase() : '';
        var curRole = (curFrame && curFrame.actor && curFrame.actor.crew_role) ? curFrame.actor.crew_role.toLowerCase() : '';
        var seatsHtml = '';
        for (var si = 0; si < seats.length; si++) {
          var st = seats[si];
          var roleLow = String(st.role || '').toLowerCase();
          var hpLow = String(st.hardpoint || '').toLowerCase();
          var isAct = Boolean(
            (curSeatName && (hpLow.indexOf(curSeatName) >= 0 || curSeatName.indexOf('pilot') >= 0 && roleLow.indexOf('helm') >= 0)) ||
            (curRole.indexOf('pilot') >= 0 && roleLow === 'helmsman') ||
            (curRole.indexOf('turret') >= 0 && roleLow.indexOf('turret') >= 0)
          );
          seatsHtml += '<div class="cic-seat-row' + (isAct ? ' active-seat' : '') + '"><span>' + escapeHtml(st.role || 'Crew') + '</span><span>' + escapeHtml(String(st.hardpoint || '').replace(/^hardpoint_/, '')) + '</span></div>';
        }
        html += '<div class="cic-card"><div class="cic-card-title">Crew Seats (' + seats.length + ')</div>' + seatsHtml + '</div>';
      }

      els.shipCicContent.innerHTML = html;
      var manSel = document.getElementById('cicManualShipSelect');
      if (manSel) {
        manSel.addEventListener('change', function () { selectShipById(this.value); });
      }
    }

    function buildShipDbDiag() {
      var sum = shipDb ? shipDb.getSummary() : { loaded: false, sourceLabel: '', shipCount: 0, unmatchedKeys: [] };
      return {
        loaded: sum.loaded,
        sourceLabel: sum.sourceLabel,
        shipCount: sum.shipCount,
        matched: Boolean(state.activeShipEntry),
        shipId: state.activeShipEntry ? state.activeShipEntry.id : null,
        shipName: state.activeShipMetrics ? state.activeShipMetrics.name : null,
        matchMethod: state.activeShipMatchMethod,
        unmatchedKeys: sum.unmatchedKeys
      };
    }

    function buildShipModelsDiag() {
      var sum = (global.ScReplayShipModels && typeof global.ScReplayShipModels.getSummary === 'function')
        ? global.ScReplayShipModels.getSummary()
        : { loaded: false, sourceLabel: '', archetypeCount: 0, shipCount: 0, unmatchedKeys: [] };
      return {
        enabled: state.showShipModels,
        loaded: sum.loaded,
        sourceLabel: sum.sourceLabel,
        builtinArchetypeCount: sum.builtinArchetypeCount || 0,
        archetypeCount: sum.archetypeCount,
        modelCount: sum.modelCount || 0,
        derivedComputedCount: sum.derivedComputedCount || 0,
        builtinDerivedComputedCount: sum.builtinDerivedComputedCount || 0,
        shipCount: sum.shipCount,
        interiorCount: sum.interiorCount || 0,
        mapCount: sum.mapCount || 0,
        trackCount: sum.trackCount || 0,
        loadedSources: Array.isArray(sum.loadedSources) ? sum.loadedSources.slice() : [],
        activeModelKey: sum.activeModelKey || null,
        activeModelSource: sum.activeModelSource || 'builtin-fallback',
        physicsStatus: sum.physicsStatus || 'generic',
        loadProgress: getPackLoadProgress(),
        unmatchedKeys: sum.unmatchedKeys
      };
    }

    function computeDeckClusters(dataset) {
      if (!dataset || !Array.isArray(dataset.frames) || !dataset.frames.length) return [];
      var frames = dataset.frames;
      if (rt._deckClustersDs === dataset && rt._deckClustersLen === frames.length && Array.isArray(rt._deckClusters)) {
        return rt._deckClusters;
      }
      var zs = [];
      for (var i = 0; i < frames.length; i++) {
        var fr = frames[i];
        var pt = (fr && fr.cleanPos && fr.cleanPos.SHIP_LOCAL) ? fr.cleanPos.SHIP_LOCAL
          : ((fr && fr.pos && fr.pos.SHIP_LOCAL) ? fr.pos.SHIP_LOCAL : null);
        if (pt && typeof pt.z === 'number' && isFinite(pt.z)) zs.push(pt.z);
      }
      if (!zs.length) return [];
      zs.sort(function (a, b) { return a - b; });
      // Deduplicate/cluster via simple 1D gap threshold (1.8 m deck separation)
      var raw = [{ sum: zs[0], count: 1, min: zs[0], max: zs[0], last: zs[0] }];
      var gapM = 1.8;
      for (var j = 1; j < zs.length; j++) {
        var val = zs[j];
        var cur = raw[raw.length - 1];
        if ((val - cur.last) <= gapM) {
          cur.sum += val;
          cur.count += 1;
          cur.max = val;
          cur.last = val;
        } else {
          raw.push({ sum: val, count: 1, min: val, max: val, last: val });
        }
      }
      // Keep strongest clusters if > 5 (merge smallest adjacent pairs)
      while (raw.length > 5) {
        var bestMerge = 0;
        var bestGap = Infinity;
        for (var m = 0; m < raw.length - 1; m++) {
          var g = raw[m + 1].min - raw[m].max;
          if (g < bestGap) { bestGap = g; bestMerge = m; }
        }
        var a = raw[bestMerge];
        var b = raw[bestMerge + 1];
        raw[bestMerge] = {
          sum: a.sum + b.sum,
          count: a.count + b.count,
          min: a.min,
          max: b.max,
          last: b.max
        };
        raw.splice(bestMerge + 1, 1);
      }
      // Sort top-to-bottom (highest deck first: Deck N .. Deck 1)
      var out = [];
      for (var k = raw.length - 1; k >= 0; k--) {
        var cl = raw[k];
        var pad = 0.9;
        out.push({
          deckNumber: k + 1,
          label: 'Deck ' + (k + 1),
          centerZ: cl.sum / Math.max(1, cl.count),
          zMin: Math.round((cl.min - pad) * 10) / 10,
          zMax: Math.round((cl.max + pad) * 10) / 10,
          count: cl.count
        });
      }
      rt._deckClustersDs = dataset;
      rt._deckClustersLen = frames.length;
      rt._deckClusters = out;
      return out;
    }

    function syncDeckSlicerUI() {
      if (!els.deckSlicerWidget) return;
      var curFrame = (state.dataset && Array.isArray(state.dataset.frames) && state.dataset.frames[state.currentIndex])
        ? state.dataset.frames[state.currentIndex]
        : null;
      var subMode = (curFrame && curFrame.actorContext && curFrame.actorContext.subMode) ? curFrame.actorContext.subMode : '';
      var shouldShow = Boolean(state.dataset && (state.frameName === 'SHIP_LOCAL' || subMode === 'FPS_IN_SHIP'));
      if (!shouldShow) {
        els.deckSlicerWidget.classList.add('hidden');
        return;
      }
      els.deckSlicerWidget.classList.remove('hidden');

      var clusters = computeDeckClusters(state.dataset);
      state.deckClusters = clusters;
      if (els.deckSlicerCount) els.deckSlicerCount.textContent = String(clusters.length);

      var zb = actions.getActiveShipZBounds ? actions.getActiveShipZBounds() : { min: -10, max: 10 };
      var isFull = Math.abs(state.zMin - zb.min) < 0.08 && Math.abs(state.zMax - zb.max) < 0.08;
      if (els.btnDeckAll) {
        if (isFull) els.btnDeckAll.classList.add('active');
        else els.btnDeckAll.classList.remove('active');
      }

      if (els.deckSlicerLevels) {
        var levelsSig = '';
        for (var s = 0; s < clusters.length; s++) {
          levelsSig += clusters[s].label + ':' + clusters[s].zMin + ':' + clusters[s].zMax + ':' + clusters[s].count + '|';
        }
        if (rt._deckLevelsSig !== levelsSig) {
          var html = '';
          for (var i = 0; i < clusters.length; i++) {
            var c = clusters[i];
            html += '<button type="button" class="deck-btn" data-deck-min="' + c.zMin + '" data-deck-max="' + c.zMax + '" title="' + c.zMin.toFixed(1) + 'm \u2192 ' + c.zMax.toFixed(1) + 'm (' + c.count + ' pts)">' + c.label + '</button>';
          }
          els.deckSlicerLevels.innerHTML = html;
          var btns = els.deckSlicerLevels.querySelectorAll('.deck-btn');
          for (var b = 0; b < btns.length; b++) {
            btns[b].addEventListener('click', function () {
              var lo = parseFloat(this.getAttribute('data-deck-min'));
              var hi = parseFloat(this.getAttribute('data-deck-max'));
              if (isFinite(lo) && isFinite(hi) && actions.setShipZFilter) {
                actions.setShipZFilter(lo, hi);
              }
            });
          }
          rt._deckLevelsSig = levelsSig;
        }
        var cachedBtns = els.deckSlicerLevels.querySelectorAll('.deck-btn');
        for (var cb = 0; cb < cachedBtns.length; cb++) {
          var cLo = parseFloat(cachedBtns[cb].getAttribute('data-deck-min'));
          var cHi = parseFloat(cachedBtns[cb].getAttribute('data-deck-max'));
          var isSel = !isFull && Math.abs(state.zMin - cLo) < 0.35 && Math.abs(state.zMax - cHi) < 0.35;
          if (isSel) cachedBtns[cb].classList.add('active');
          else cachedBtns[cb].classList.remove('active');
        }
      }

      if (els.btnDeckZRange) {
        els.btnDeckZRange.textContent = (state.zMin >= 0 ? '+' : '') + state.zMin.toFixed(1) + 'm \u2192 ' + (state.zMax >= 0 ? '+' : '') + state.zMax.toFixed(1) + 'm';
      }
      if (els.btnDeckShellToggle) {
        var shellOn = Boolean(state.showShipInteriorShell);
        els.btnDeckShellToggle.textContent = shellOn ? i18n('deck_hull_2a') : i18n('deck_grid_2b');
        els.btnDeckShellToggle.setAttribute('aria-pressed', shellOn ? 'true' : 'false');
        if (shellOn) els.btnDeckShellToggle.classList.add('active');
        else els.btnDeckShellToggle.classList.remove('active');
      }
    }

    actions.propagateShipMetrics = propagateShipMetrics;
    actions.computeDeckClusters = computeDeckClusters;
    actions.syncDeckSlicerUI = syncDeckSlicerUI;
    actions.updateDataPackPill = updateDataPackPill;
    actions.syncClearPackButton = syncClearPackButton;
    actions.syncPackOriginActions = syncPackOriginActions;
    actions.syncShipStyleControls = syncShipStyleControls;
    actions.setShipStylePreset = setShipStylePreset;
    actions.setShipSignatureFinish = setShipSignatureFinish;
    actions.openPackChoiceModal = openPackChoiceModal;
    actions.closePackChoiceModal = closePackChoiceModal;
    actions.loadHostedOptinPack = loadHostedOptinPack;
    actions.loadCustomPackFromBase64 = loadCustomPackFromBase64;
    actions.initDefaultAndCustomPacks = initDefaultAndCustomPacks;
    actions.updateShipDbBadge = updateShipDbBadge;
    actions.applyResolvedShip = applyResolvedShip;
    actions.resolveActiveShipForFrame = resolveActiveShipForFrame;
    actions.selectShipById = selectShipById;
    actions.clearShipDb = clearShipDb;
    actions.updateShipModelsBadge = updateShipModelsBadge;
    actions.setShowShipModels = setShowShipModels;
    actions.refreshAfterShipModelsChange = refreshAfterShipModelsChange;
    actions.loadShipModelsObjects = loadShipModelsObjects;
    actions.clearShipModels = clearShipModels;
    actions.loadShipDbObjects = loadShipDbObjects;
    actions.loadUnifiedPackObject = loadUnifiedPackObject;
    actions.loadUnifiedPackObjectAsync = loadUnifiedPackObjectAsync;
    actions.mergeUnifiedPackObjectAsync = mergeUnifiedPackObjectAsync;
    actions.verifyUnifiedPackTrust = verifyUnifiedPackTrust;
    actions.reportInvalidPackSignature = reportInvalidPackSignature;
    actions.preScanReplayAssets = preScanReplayAssets;
    actions.resolveActiveMapAndTrack = resolveActiveMapAndTrack;
    actions.selectMap25d = selectMap25d;
    actions.selectTrack3d = selectTrack3d;
    actions.syncMapAndTrackSelectors = syncMapAndTrackSelectors;
    actions.getPackLoadProgress = getPackLoadProgress;
    actions.clearUnifiedPack = clearUnifiedPack;
    actions.loadPackFile = loadPackFile;
    actions.buildInteriorEnvCardHtml = buildInteriorEnvCardHtml;
    actions.renderShipCicPanel = renderShipCicPanel;
    actions.buildShipDbDiag = buildShipDbDiag;
    actions.buildShipModelsDiag = buildShipModelsDiag;
  }

  A.attachShipPanel = attachShipPanel;
})(window);
