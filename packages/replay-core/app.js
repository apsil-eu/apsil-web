(function (global) {
  'use strict';

  var A = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});
  var runtimeErrors = A.runtimeErrors;

  function initApp() {
    var ctx = A.createContext();
    var els = ctx.els;
    var state = ctx.state;
    var i18n = ctx.i18n;
    var actions = ctx.actions;
    var CU = ctx.utils;
    var rt = ctx.runtime;

    var shipDb = global.ScReplayShipDb ? new global.ScReplayShipDb() : null;
    var renderer3d = new global.ScReplayRenderer3D(els.canvas3d, els.canvas3dLabels);
    var renderer2d = new global.ScReplayRenderer2D(els.canvas2d);
    var charts = new global.ScReplayCharts({
      speed: 'chartSpeed',
      agl: 'chartAgl',
      gload: 'chartGLoad',
      vehicle: 'chartVehicle',
      actor: 'chartActor'
    }, function (idx) {
      actions.pause();
      actions.seek(idx);
    });
    ctx.renderers.shipDb = shipDb;
    ctx.renderers.renderer3d = renderer3d;
    ctx.renderers.renderer2d = renderer2d;
    ctx.renderers.charts = charts;

    A.attachDebriefPack(ctx);
    A.attachDebriefShare(ctx);
    A.attachRoster(ctx);
    A.attachShipPanel(ctx);
    A.attachHudEvents(ctx);
    A.attachTimeline(ctx);
    A.attachControls(ctx);
    if (A.attachVideoSync) A.attachVideoSync(ctx);
    if (A.attachTelestrator) A.attachTelestrator(ctx);
    A.attachIoSessions(ctx);

    var EXPERT_KEY = CU.EXPERT_KEY;
    var getActivePlayerTrack = CU.getActivePlayerTrack;
    var detectDefaultLanguage = CU.detectDefaultLanguage;

    var jumpToCpa = actions.jumpToCpa;
    var setAglPanelMode = actions.setAglPanelMode;
    var setSessionName = actions.setSessionName;
    var buildExportFilename = actions.buildExportFilename;
    var exportSessionPack = actions.exportSessionPack;
    var exportSessionUnified = actions.exportSessionUnified || function (mode, opts) {
      var o = opts || {};
      return exportSessionPack({ embedData: mode !== 'manifest', download: o.download !== false, sessionName: o.sessionName });
    };
    var importSessionPackJson = actions.importSessionPackJson;
    var getActiveActorMode = actions.getActiveActorMode;
    var selectLife = actions.selectLife;
    var addPlayerDataset = actions.addPlayerDataset;
    var removePlayer = actions.removePlayer;
    var setPlayerTeam = actions.setPlayerTeam;
    var setPlayerVisible = actions.setPlayerVisible;
    var setPlayerTimeOffset = actions.setPlayerTimeOffset;
    var setTargetPlayer = actions.setTargetPlayer;
    var setBattlelogScope = actions.setBattlelogScope;
    var autoSyncCombatHits = actions.autoSyncCombatHits;
    var autoSyncSameShipCrew = actions.autoSyncSameShipCrew;
    var selectPlayer = actions.selectPlayer;
    var getPlayers = actions.getPlayers;
    var getLives = actions.getLives;
    var updateShipDbBadge = actions.updateShipDbBadge;
    var resolveActiveShipForFrame = actions.resolveActiveShipForFrame;
    var selectShipById = actions.selectShipById;
    var clearShipDb = actions.clearShipDb;
    var updateShipModelsBadge = actions.updateShipModelsBadge;
    var setShowShipModels = actions.setShowShipModels;
    var refreshAfterShipModelsChange = actions.refreshAfterShipModelsChange;
    var loadShipModelsObjects = actions.loadShipModelsObjects;
    var clearShipModels = actions.clearShipModels;
    var loadShipDbObjects = actions.loadShipDbObjects;
    var loadUnifiedPackObject = actions.loadUnifiedPackObject;
    var loadUnifiedPackObjectAsync = actions.loadUnifiedPackObjectAsync;
    var mergeUnifiedPackObjectAsync = actions.mergeUnifiedPackObjectAsync;
    var selectMap25d = actions.selectMap25d;
    var selectTrack3d = actions.selectTrack3d;
    var getPackLoadProgress = actions.getPackLoadProgress;
    var clearUnifiedPack = actions.clearUnifiedPack;
    var loadPackFile = actions.loadPackFile;
    var openPackChoiceModal = actions.openPackChoiceModal;
    var closePackChoiceModal = actions.closePackChoiceModal;
    var loadHostedOptinPack = actions.loadHostedOptinPack;
    var loadCustomPackFromBase64 = actions.loadCustomPackFromBase64;
    var initDefaultAndCustomPacks = actions.initDefaultAndCustomPacks;
    var setShipStylePreset = actions.setShipStylePreset;
    var setShipSignatureFinish = actions.setShipSignatureFinish;
    var buildShipDbDiag = actions.buildShipDbDiag;
    var buildShipModelsDiag = actions.buildShipModelsDiag;
    var syncFollowButtonsUI = actions.syncFollowButtonsUI;
    var updateLegend = actions.updateLegend;
    var getActiveShipZBounds = actions.getActiveShipZBounds;
    var updateFilterStatsBadge = actions.updateFilterStatsBadge;
    var renderActiveViewport = actions.renderActiveViewport;
    var getActiveAutoTrack = actions.getActiveAutoTrack;
    var loadJsonlText = actions.loadJsonlText;
    var showFileLoadError = actions.showFileLoadError;
    var loadScreplayBuffer = actions.loadScreplayBuffer;
    var seekMasterTime = actions.seekMasterTime;
    var renderTimelinePhaseCanvas = actions.renderTimelinePhaseCanvas;
    var renderPhaseRibbon = actions.renderPhaseRibbon;
    var bindPhaseRibbonEvents = actions.bindPhaseRibbonEvents;
    var selectPuChapter = actions.selectPuChapter;
    var setLoopRange = actions.setLoopRange;
    var toggleChartLoopZoom = actions.toggleChartLoopZoom;
    var jumpHighlight = actions.jumpHighlight;
    var seek = actions.seek;
    var setPlaybackRate = actions.setPlaybackRate;
    var stepPlaybackMs = actions.stepPlaybackMs;
    var setLanguage = actions.setLanguage;
    var setExpertMode = actions.setExpertMode;
    var setChartsVisible = actions.setChartsVisible;
    var updateDropOverlayLabels = actions.updateDropOverlayLabels;
    var openHelpModal = actions.openHelpModal;
    var closeHelpModal = actions.closeHelpModal;
    var setViewMode = actions.setViewMode;
    var setFilterMode = actions.setFilterMode;
    var setPlane2D = actions.setPlane2D;
    var setFrame = actions.setFrame;
    var setShipZFilter = actions.setShipZFilter;
    var resetShipZFilter = actions.resetShipZFilter;
    var setColorMode = actions.setColorMode;
    var setCamConvention = actions.setCamConvention;
    var setShowVelocityVector = actions.setShowVelocityVector;
    var setShowCombatFx = actions.setShowCombatFx;
    var setShowWeaponArcs = actions.setShowWeaponArcs;
    var setShowFovCone = actions.setShowFovCone;
    var setFovScope = actions.setFovScope;
    var setTrailScope = actions.setTrailScope;
    var setGhostIntervalSec = actions.setGhostIntervalSec;
    var setRosterCompact = actions.setRosterCompact;
    var cycleTargetPlayer = actions.cycleTargetPlayer;
    var setShowGVision = actions.setShowGVision;
    var setShowLabels3d = actions.setShowLabels3d;
    var addBookmark = actions.addBookmark;
    var removeBookmark = actions.removeBookmark;
    var getBookmarks = actions.getBookmarks;
    var buildDebriefMarkdown = actions.buildDebriefMarkdown;
    var buildDebriefCsv = actions.buildDebriefCsv;
    var exportSnapshotPng = actions.exportSnapshotPng;
    var setShowEventLabels = actions.setShowEventLabels;
    var setTrailStyle = actions.setTrailStyle;
    var setShowShipInteriorShell = actions.setShowShipInteriorShell;
    var setShowBestLapGhost = actions.setShowBestLapGhost;
    var setCustomStartGate = actions.setCustomStartGate;
    var addCustomSectorGate = actions.addCustomSectorGate;
    var clearCustomRaceGates = actions.clearCustomRaceGates;
    var getCustomRaceGates = actions.getCustomRaceGates;
    var setTheme = actions.setTheme;
    var loadPrefs = actions.loadPrefs;
    var resetUiPrefs = actions.resetUiPrefs;
    var applyUiShellClasses = actions.applyUiShellClasses;
    var setUiMode = actions.setUiMode;
    var toggleCinemaMode = actions.toggleCinemaMode;
    var setHudFieldVisibility = actions.setHudFieldVisibility;
    var setPanelVisibility = actions.setPanelVisibility;
    var setPreset = actions.setPreset;
    var setPlayerHeadTracker = actions.setPlayerHeadTracker;
    var setVehiclePanelMode = actions.setVehiclePanelMode;
    var setGLoadPanelMode = actions.setGLoadPanelMode;
    var setEventFilter = actions.setEventFilter;
    var recenterActivePlayer = actions.recenterActivePlayer;
    var setFollowTarget = actions.setFollowTarget;
    var setCameraMode = actions.setCameraMode;
    var setTrailWindowSec = actions.setTrailWindowSec;
    var setShipScaleMode = actions.setShipScaleMode;
    var setSidebarTab = actions.setSidebarTab;
    var resolveActiveLens = actions.resolveActiveLens;
    var syncChartTrackUI = actions.syncChartTrackUI;
    var setActiveChartTracks = actions.setActiveChartTracks;
    var toggleChartTrackChip = actions.toggleChartTrackChip;
    var setLensMode = actions.setLensMode;
    var syncActiveLens = actions.syncActiveLens;
    var syncCameraPillsUI = actions.syncCameraPillsUI;
    var setLeftInspectorCollapsed = actions.setLeftInspectorCollapsed;
    var setLeftWidthTier = actions.setLeftWidthTier;
    var cycleLeftWidthTier = actions.cycleLeftWidthTier;
    var setRightWidthTier = actions.setRightWidthTier;
    var cycleRightWidthTier = actions.cycleRightWidthTier;
    var setDockHeightTier = actions.setDockHeightTier;
    var renderViewportScaleBar = actions.renderViewportScaleBar;
    var smartJumpChapterLapLife = actions.smartJumpChapterLapLife;
    var syncDeckSlicerUI = actions.syncDeckSlicerUI;
    var updateBreadcrumbUI = actions.updateBreadcrumbUI;
    var updateDataPackPill = actions.updateDataPackPill;
    var fitCamera = actions.fitCamera;
    var closeAllPopovers = actions.closeAllPopovers;
    var play = actions.play;
    var pause = actions.pause;
    var togglePlay = actions.togglePlay;
    var getSessionById = actions.getSessionById;
    var renderSessionSwitcher = actions.renderSessionSwitcher;
    var openSessionModal = actions.openSessionModal;
    var closeSessionModal = actions.closeSessionModal;
    var applySessionObj = actions.applySessionObj;
    var selectSession = actions.selectSession;
    var loadBatchDatasets = actions.loadBatchDatasets;
    var appendBatchDatasets = actions.appendBatchDatasets;
    var loadMultipleFiles = actions.loadMultipleFiles;
    var setDragZoneHighlight = actions.setDragZoneHighlight;



    renderer3d.onFollowChanged = function (f) {
      state.followTarget = f;
      syncFollowButtonsUI();
    };
    renderer2d.onFollowChanged = function (f) {
      state.followTarget = f;
      syncFollowButtonsUI();
    };
    renderer3d.onLabelClicked = function (pid) {
      if (pid && pid !== state.activePlayerId) {
        setTargetPlayer(pid);
      }
    };
    renderer3d.onMarkerClicked = function (fi) {
      if (typeof fi === 'number' && isFinite(fi)) {
        pause();
        seek(Math.floor(fi));
      }
    };
    renderer3d.onTrailHover = function (hi) {
      state.hoverIndex = (typeof hi === 'number' && isFinite(hi) && hi >= 0) ? Math.floor(hi) : null;
      if (charts && typeof charts.setHoverIndex === 'function') charts.setHoverIndex(state.hoverIndex);
      if (renderer2d) renderer2d.hoverIndex = state.hoverIndex;
    };
    renderer3d.onTrailClick = function (fi) {
      if (typeof fi === 'number' && isFinite(fi)) {
        pause();
        seek(Math.floor(fi));
      }
    };
    renderer3d.onCameraOrbit = function () {
      if (actions.onCamera3dOrbited) actions.onCamera3dOrbited();
    };
    renderer2d.onTrailHover = function (hi) {
      state.hoverIndex = (typeof hi === 'number' && isFinite(hi) && hi >= 0) ? Math.floor(hi) : null;
      if (charts && typeof charts.setHoverIndex === 'function') charts.setHoverIndex(state.hoverIndex);
      if (renderer3d) renderer3d.hoverIndex = state.hoverIndex;
    };
    renderer2d.onTrailClick = function (fi) {
      if (typeof fi === 'number' && isFinite(fi)) {
        pause();
        seek(Math.floor(fi));
      }
    };

    // Wire DOM events
    els.fileInput.addEventListener('change', function (e) {
      var files = e.target.files;
      if (files && files.length > 0) {
        loadMultipleFiles(files, false);
      }
      e.target.value = '';
    });
    if (els.addPlayerInput) {
      els.addPlayerInput.addEventListener('change', function (e) {
        var files = e.target.files;
        if (files && files.length > 0) {
          loadMultipleFiles(files, true);
        }
        e.target.value = '';
      });
    }
    if (els.folderInput) {
      els.folderInput.addEventListener('change', function (e) {
        var files = e.target.files;
        if (files && files.length > 0) {
          loadMultipleFiles(files, false);
        }
        e.target.value = '';
      });
    }
    if (els.btnRosterFilterVideo) {
      els.btnRosterFilterVideo.addEventListener('click', function () {
        state.rosterVideoOnly = !state.rosterVideoOnly;
        actions.buildPlayerRosterUI();
      });
    }
    if (els.btnRosterCompact) {
      els.btnRosterCompact.addEventListener('click', function () {
        setRosterCompact(!state.rosterCompact);
      });
    }
    if (els.btnFollowQuick) {
      els.btnFollowQuick.addEventListener('click', function () {
        setFollowTarget(!state.followTarget);
      });
    }
    if (els.btnRecenterQuick) {
      els.btnRecenterQuick.addEventListener('click', function () {
        recenterActivePlayer();
      });
    }
    if (els.sessionSelect) {
      els.sessionSelect.addEventListener('change', function () {
        selectSession(this.value);
      });
    }
    if (els.btnOpenSessionModal) {
      els.btnOpenSessionModal.addEventListener('click', function () { openSessionModal(); });
    }
    if (els.btnSessionClose) {
      els.btnSessionClose.addEventListener('click', function () { closeSessionModal(); });
    }
    if (els.sessionModal) {
      els.sessionModal.addEventListener('click', function (ev) {
        if (ev.target === els.sessionModal) closeSessionModal();
      });
    }
    if (els.sessionNameInput) {
      els.sessionNameInput.addEventListener('input', function () {
        var cur = getSessionById(state.activeSessionId);
        if (cur) cur.customName = this.value;
        setSessionName(this.value);
      });
    }
    if (els.btnSessionAutoSync) {
      els.btnSessionAutoSync.addEventListener('click', function () {
        var cur = getSessionById(state.activeSessionId);
        if (cur) applySessionObj(cur, { autoSync: true });
        closeSessionModal();
      });
    }
    if (els.btnSessionApply) {
      els.btnSessionApply.addEventListener('click', function () {
        var cur = getSessionById(state.activeSessionId);
        if (cur) applySessionObj(cur, {});
        closeSessionModal();
      });
    }
    if (els.btnSessionExport) {
      els.btnSessionExport.addEventListener('click', function (ev) {
        exportSessionUnified(ev.shiftKey ? 'manifest' : 'standalone');
      });
    }
    if (els.btnAutoSyncCrew) {
      els.btnAutoSyncCrew.addEventListener('click', function () {
        autoSyncSameShipCrew();
      });
    }
    if (els.btnSuggestCombatOffset) {
      els.btnSuggestCombatOffset.addEventListener('click', function () {
        autoSyncCombatHits();
      });
    }
    if (els.battlelogScopeBar) {
      var scBtns = els.battlelogScopeBar.querySelectorAll('.ev-scope-btn');
      for (var sb = 0; sb < scBtns.length; sb++) {
        scBtns[sb].addEventListener('click', function () {
          setBattlelogScope(this.getAttribute('data-ev-scope'));
        });
      }
    }
    if (els.unifiedPackInput) {
      els.unifiedPackInput.addEventListener('change', function (e) {
        var files = e.target.files;
        if (!files || !files.length) return;
        var chosenFile = files[0];
        var inputEl = e.target;
        loadPackFile(chosenFile).then(function () {
          inputEl.value = '';
        }).catch(function (err) {
          inputEl.value = '';
          var msg = 'Failed to load Data Pack: ' + (err && err.message ? err.message : String(err));
          runtimeErrors.push(msg);
          showFileLoadError(msg);
        });
      });
    }
    if (els.btnClearPack) {
      els.btnClearPack.addEventListener('click', function () {
        clearUnifiedPack();
      });
    }
    if (els.floorplanInput) {
      els.floorplanInput.addEventListener('change', function (e) {
        var f = e.target.files && e.target.files[0];
        if (!f) return;
        actions.readLocalFile(f);
        e.target.value = '';
      });
    }
    if (els.btnClearFloorplan) {
      els.btnClearFloorplan.addEventListener('click', function () {
        actions.clearFloorplan();
      });
    }
    if (els.shipModelsModeSelect) {
      els.shipModelsModeSelect.addEventListener('change', function () {
        setShowShipModels(this.value === 'on');
      });
    }
    if (els.map25dSelect) {
      els.map25dSelect.addEventListener('change', function () {
        if (selectMap25d) selectMap25d(this.value);
      });
    }
    if (els.track3dSelect) {
      els.track3dSelect.addEventListener('change', function () {
        if (selectTrack3d) selectTrack3d(this.value);
      });
    }

    document.addEventListener('dragenter', function (e) {
      e.preventDefault();
      rt.dragCounter++;
      updateDropOverlayLabels();
      els.dropOverlay.classList.remove('hidden');
      els.dropOverlay.classList.add('drag-active');
      setDragZoneHighlight(e.target);
    });
    document.addEventListener('dragover', function (e) {
      e.preventDefault();
      setDragZoneHighlight(e.target);
    });
    document.addEventListener('dragleave', function (e) {
      e.preventDefault();
      rt.dragCounter = Math.max(0, rt.dragCounter - 1);
      if (rt.dragCounter === 0) {
        els.dropOverlay.classList.remove('drag-active');
        if (els.dropZoneReplace) els.dropZoneReplace.classList.remove('is-dragover');
        if (els.dropZoneAppend) els.dropZoneAppend.classList.remove('is-dragover');
        if (state.dataset) els.dropOverlay.classList.add('hidden');
      }
    });
    document.addEventListener('drop', function (e) {
      e.preventDefault();
      rt.dragCounter = 0;
      var droppedOnAppend = Boolean(state.dataset && els.dropZoneAppend && (e.target === els.dropZoneAppend || els.dropZoneAppend.contains(e.target)));
      els.dropOverlay.classList.remove('drag-active');
      if (els.dropZoneReplace) els.dropZoneReplace.classList.remove('is-dragover');
      if (els.dropZoneAppend) els.dropZoneAppend.classList.remove('is-dragover');
      if (e.dataTransfer) {
        var appendDrop = Boolean(droppedOnAppend || e.shiftKey);
        if (actions.extractFilesFromDataTransfer) {
          actions.extractFilesFromDataTransfer(e.dataTransfer).then(function (extracted) {
            if (extracted && extracted.length > 0) {
              loadMultipleFiles(extracted, appendDrop);
            } else if (rt.lastDropDirectoryBlocked && actions.showNoticeToast) {
              var frDir = state.language === 'fr';
              actions.showNoticeToast(
                frDir
                  ? 'En mode fichier local (file://), le navigateur bloque le glisser-d\u00e9poser d\u2019un dossier : cliquez sur « Ouvrir un dossier session » (ou s\u00e9lectionnez les fichiers \u00e0 l\u2019int\u00e9rieur).'
                  : 'In local file:// mode, browsers block folder drag-and-drop: click "Open Session Folder" (or drag the files inside the folder).',
                'warn',
                { durationMs: 7000 }
              );
            }
          });
        } else if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          loadMultipleFiles(e.dataTransfer.files, appendDrop);
        }
      }
      if (state.dataset) {
        els.dropOverlay.classList.add('hidden');
      }
    });

    els.btnView3d.addEventListener('click', function () { setViewMode('3d'); });
    els.btnView2d.addEventListener('click', function () { setViewMode('2d'); });
    if (els.btnFilterFiltered) {
      els.btnFilterFiltered.addEventListener('click', function () { setFilterMode('filtered'); });
    }
    if (els.btnFilterRaw) {
      els.btnFilterRaw.addEventListener('click', function () { setFilterMode('raw'); });
    }
    if (els.planeSelect) els.planeSelect.addEventListener('change', function () { setPlane2D(this.value); });
    if (els.planePillBar) {
      var planePillBtns = els.planePillBar.querySelectorAll('[data-plane]');
      for (var ppb = 0; ppb < planePillBtns.length; ppb++) {
        planePillBtns[ppb].addEventListener('click', function () {
          setPlane2D(this.getAttribute('data-plane'));
        });
      }
    }
    els.frameSelect.addEventListener('change', function () { setFrame(this.value); });

    els.zMinRange.addEventListener('input', function () { setShipZFilter(this.value, state.zMax); });
    els.zMaxRange.addEventListener('input', function () { setShipZFilter(state.zMin, this.value); });
    els.zMinInput.addEventListener('change', function () { setShipZFilter(this.value, state.zMax); });
    els.zMaxInput.addEventListener('change', function () { setShipZFilter(state.zMin, this.value); });
    els.zFilterReset.addEventListener('click', resetShipZFilter);

    els.colorModeSelect.addEventListener('change', function () { setColorMode(this.value); });
    els.camConvSelect.addEventListener('change', function () { setCamConvention(this.value); });
    if (els.camModeSelect) {
      els.camModeSelect.addEventListener('change', function () { setCameraMode(this.value); });
    }
    if (els.trailWindowSelect) {
      els.trailWindowSelect.addEventListener('change', function () { setTrailWindowSec(this.value); });
    }
    if (els.shipScaleSelect) {
      els.shipScaleSelect.addEventListener('change', function () { setShipScaleMode(this.value); });
    }
    if (els.tabBattlelog) {
      els.tabBattlelog.addEventListener('click', function () { setSidebarTab('battlelog', true); });
    }
    if (els.tabShipCic) {
      els.tabShipCic.addEventListener('click', function () { setSidebarTab('ship', true); });
    }
    if (els.tabDebrief) {
      els.tabDebrief.addEventListener('click', function () { setSidebarTab('debrief', true); });
    }
    if (els.btnLensMenu && els.lensPopover) {
      els.btnLensMenu.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var open = els.lensPopover.classList.contains('hidden');
        closeAllPopovers();
        if (open) {
          els.lensPopover.classList.remove('hidden');
          els.btnLensMenu.setAttribute('aria-expanded', 'true');
        }
      });
      els.lensPopover.addEventListener('click', function (ev) { ev.stopPropagation(); });
    }
    if (els.lensBar) {
      var lensBtns = els.lensBar.querySelectorAll('.lens-btn');
      for (var lb = 0; lb < lensBtns.length; lb++) {
        lensBtns[lb].addEventListener('click', function () {
          setLensMode(this.getAttribute('data-lens'));
          closeAllPopovers();
        });
      }
    }
    if (els.camPillBar) {
      var camBtns = els.camPillBar.querySelectorAll('.cam-pill-btn');
      for (var cb = 0; cb < camBtns.length; cb++) {
        camBtns[cb].addEventListener('click', function () {
          setCameraMode(this.getAttribute('data-cam'));
        });
      }
    }
    if (els.btnCollapseLeftInspector) {
      els.btnCollapseLeftInspector.addEventListener('click', function () { setLeftInspectorCollapsed(true); });
    }
    if (els.btnLeftWidthCycle) {
      els.btnLeftWidthCycle.addEventListener('click', function () { cycleLeftWidthTier(); });
    }
    if (els.btnExpandLeftInspector) {
      els.btnExpandLeftInspector.addEventListener('click', function () { setLeftInspectorCollapsed(false); });
    }
    if (els.btnRightWidthCycle) {
      els.btnRightWidthCycle.addEventListener('click', function () { cycleRightWidthTier(); });
    }
    if (els.btnRightCollapse) {
      els.btnRightCollapse.addEventListener('click', function () { setRightWidthTier('collapsed'); });
    }
    if (els.btnExpandRightSidebar) {
      els.btnExpandRightSidebar.addEventListener('click', function () { setRightWidthTier('default'); });
    }
    if (els.dockTierGroup) {
      var dockBtns = els.dockTierGroup.querySelectorAll('.dock-tier-btn');
      for (var dbi = 0; dbi < dockBtns.length; dbi++) {
        dockBtns[dbi].addEventListener('click', function () {
          setDockHeightTier(this.getAttribute('data-dock-tier'));
        });
      }
    }
    function cycleCoordinateFrame() {
      var order = ['AUTO', 'PLANET_FIXED', 'SOLAR_SYSTEM', 'SHIP_LOCAL'];
      var idxF = order.indexOf(state.frameSelectionMode);
      setFrame(order[(idxF + 1) % order.length]);
    }
    if (els.btnViewportFramePill) {
      els.btnViewportFramePill.addEventListener('click', cycleCoordinateFrame);
    }
    if (els.btnDeckAll) {
      els.btnDeckAll.addEventListener('click', resetShipZFilter);
    }
    if (els.btnDeckShellToggle) {
      els.btnDeckShellToggle.addEventListener('click', function () {
        setShowShipInteriorShell(!state.showShipInteriorShell);
      });
    }
    if (els.btnDeckZRange) {
      els.btnDeckZRange.addEventListener('click', function () {
        if (els.zFilterGroup) {
          els.zFilterGroup.classList.remove('hidden');
          if (els.zFilterGroup.parentElement) els.zFilterGroup.parentElement.classList.add('has-z-filter');
        }
        if (state.uiMode !== 'debug') setUiMode('debug');
        if (els.zMinInput && typeof els.zMinInput.focus === 'function') els.zMinInput.focus();
      });
    }
    if (els.topRatePill) {
      els.topRatePill.addEventListener('click', function () {
        var rates = [0.25, 0.5, 1, 2, 5, 10];
        var curIdx = rates.indexOf(state.playbackRate);
        var nextRate = rates[(curIdx + 1) % rates.length];
        setPlaybackRate(nextRate);
      });
    }
    if (els.crumbFrame) {
      els.crumbFrame.addEventListener('click', function () {
        var order = ['AUTO', 'PLANET_FIXED', 'SOLAR_SYSTEM', 'SHIP_LOCAL'];
        var idxF = order.indexOf(state.frameSelectionMode);
        setFrame(order[(idxF + 1) % order.length]);
      });
    }
    if (els.crumbSession) {
      els.crumbSession.addEventListener('click', function (ev) {
        if ((state.sessions && state.sessions.length > 0) || state.dataset) {
          ev.stopPropagation();
          if (els.sessionSwitcherPopover) {
            var open = els.sessionSwitcherPopover.classList.contains('hidden');
            closeAllPopovers();
            if (open) {
              if (renderSessionSwitcher) renderSessionSwitcher();
              els.sessionSwitcherPopover.classList.remove('hidden');
              els.crumbSession.setAttribute('aria-expanded', 'true');
            }
          } else if (state.sessions && state.sessions.length >= 2) {
            openSessionModal();
          }
        } else if (els.fileInput) {
          els.fileInput.click();
        }
      });
    }
    if (els.sessionSwitcherPopover) {
      els.sessionSwitcherPopover.addEventListener('click', function (ev) { ev.stopPropagation(); });
    }
    if (els.btnSwitcherOpenModal) {
      els.btnSwitcherOpenModal.addEventListener('click', function () {
        closeAllPopovers();
        openSessionModal();
      });
    }
    if (els.btnSwitcherImport) {
      els.btnSwitcherImport.addEventListener('click', function () {
        closeAllPopovers();
        if (els.fileInput) els.fileInput.click();
      });
    }
    if (els.btnSwitcherOpenFolder) {
      els.btnSwitcherOpenFolder.addEventListener('click', function () {
        closeAllPopovers();
        if (els.folderInput) els.folderInput.click();
      });
    }
    if (els.btnDropOpenFolder) {
      els.btnDropOpenFolder.addEventListener('click', function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        if (els.folderInput) els.folderInput.click();
      });
    }
    if (els.btnDropDemo1v1) {
      els.btnDropDemo1v1.addEventListener('click', function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        if (actions.loadDemoScenario) actions.loadDemoScenario('knife_1v1');
      });
    }
    if (els.btnDropDemo3v2) {
      els.btnDropDemo3v2.addEventListener('click', function (ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        if (actions.loadDemoScenario) actions.loadDemoScenario('squad_3v2');
      });
    }
    if (els.btnSwitcherAddPlayer) {
      els.btnSwitcherAddPlayer.addEventListener('click', function () {
        closeAllPopovers();
        if (els.addPlayerInput) els.addPlayerInput.click();
      });
    }
    if (els.crumbChapter) {
      els.crumbChapter.addEventListener('click', function () {
        if (els.puSidebarSection && !els.puSidebarSection.classList.contains('hidden')) {
          els.puSidebarSection.scrollIntoView({ block: 'nearest' });
        } else if (els.puChaptersBar && !els.puChaptersBar.classList.contains('hidden')) {
          els.puChaptersBar.scrollIntoView({ block: 'nearest' });
        }
      });
    }
    if (els.crumbLife) {
      els.crumbLife.addEventListener('click', function () {
        var lives = (state.dataset && Array.isArray(state.dataset.lives)) ? state.dataset.lives : [];
        if (lives.length < 2) return;
        if (state.activeLifeIndex === null) selectLife(0);
        else if (state.activeLifeIndex + 1 < lives.length) selectLife(state.activeLifeIndex + 1);
        else selectLife(null);
      });
    }
    if (els.btnExportSession) {
      els.btnExportSession.addEventListener('click', function (ev) {
        exportSessionUnified(ev.shiftKey ? 'manifest' : 'standalone');
      });
    }
    if (els.btnToggleAglMode) {
      els.btnToggleAglMode.addEventListener('click', function () {
        setAglPanelMode(state.aglPanelMode === 'agl' ? 'range' : 'agl');
      });
    }
    if (els.btnLifeAll) {
      els.btnLifeAll.addEventListener('click', function () { selectLife(null); });
    }
    if (els.btnChapterAll) {
      els.btnChapterAll.addEventListener('click', function () { selectPuChapter(null); });
    }
    if (els.btnTransitSkip) {
      els.btnTransitSkip.addEventListener('click', function () {
        if (state.outOfTimeJumpMs !== null && isFinite(state.outOfTimeJumpMs)) {
          seekMasterTime(state.outOfTimeJumpMs);
          return;
        }
        var targetChIdx = state.transitSkipTargetChapter;
        if (targetChIdx === null || !state.dataset || !Array.isArray(state.dataset.puChapters)) return;
        var targetCh = state.dataset.puChapters[targetChIdx];
        if (!targetCh) return;
        if (state.activeChapterIndex !== null) {
          selectPuChapter(targetCh.chapterIndex);
        } else {
          seek(targetCh.startIndex);
          recenterActivePlayer();
        }
      });
    }
    if (els.chkVelVector) {
      els.chkVelVector.addEventListener('change', function () { setShowVelocityVector(this.checked); });
    }
    if (els.chkCombatFx) {
      els.chkCombatFx.addEventListener('change', function () { setShowCombatFx(this.checked); });
    }
    if (els.chkWeaponArcs) {
      els.chkWeaponArcs.addEventListener('change', function () { setShowWeaponArcs(this.checked); });
    }
    if (els.chkFovCone) {
      els.chkFovCone.addEventListener('change', function () { setShowFovCone(this.checked); });
    }
    if (els.fovScopeSelect) {
      els.fovScopeSelect.addEventListener('change', function () { setFovScope(this.value); });
    }
    if (els.trailScopeSelect) {
      els.trailScopeSelect.addEventListener('change', function () { setTrailScope(this.value); });
    }
    if (els.ghostIntervalSelect) {
      els.ghostIntervalSelect.addEventListener('change', function () { setGhostIntervalSec(this.value); });
    }
    if (els.btnResetUiPrefs) {
      els.btnResetUiPrefs.addEventListener('click', function () { resetUiPrefs({ preserveMode: true }); closeAllPopovers(); });
    }
    if (els.chkGVision) {
      els.chkGVision.addEventListener('change', function () { setShowGVision(this.checked); });
    }
    if (els.chkLabels3d) {
      els.chkLabels3d.addEventListener('change', function () { setShowLabels3d(this.checked); });
    }
    if (els.chkEventLabels) {
      els.chkEventLabels.addEventListener('change', function () { setShowEventLabels(this.checked); });
    }
    if (els.chkEnvironmentFx) {
      els.chkEnvironmentFx.addEventListener('change', function () { actions.setShowEnvironmentFx(this.checked); });
    }
    if (els.trailStyleSelect) {
      els.trailStyleSelect.addEventListener('change', function () { setTrailStyle(this.value); });
    }
    if (els.chkShipInteriorShell) {
      els.chkShipInteriorShell.addEventListener('change', function () { setShowShipInteriorShell(this.checked); });
    }
    if (els.chkBestLapGhost) {
      els.chkBestLapGhost.addEventListener('change', function () { setShowBestLapGhost(this.checked); });
    }
    if (els.presetSelect) {
      els.presetSelect.addEventListener('change', function () { setPreset(this.value); });
    }
    if (els.btnToggleDebugMode) {
      els.btnToggleDebugMode.addEventListener('click', function () { setUiMode(state.uiMode === 'debug' ? 'user' : 'debug'); });
    }
    if (els.btnCinemaMode) {
      els.btnCinemaMode.addEventListener('click', function () { toggleCinemaMode(); closeAllPopovers(); });
    }
    if (els.chkHudVisible) els.chkHudVisible.addEventListener('change', function () { setHudFieldVisibility('hud', this.checked); });
    if (els.chkHudFlight) els.chkHudFlight.addEventListener('change', function () { setHudFieldVisibility('flight', this.checked); });
    if (els.chkHudAnalytics) els.chkHudAnalytics.addEventListener('change', function () { setHudFieldVisibility('analytics', this.checked); });
    if (els.chkHudVehicle) els.chkHudVehicle.addEventListener('change', function () { setHudFieldVisibility('vehicle', this.checked); });
    if (els.chkHudCombat) els.chkHudCombat.addEventListener('change', function () { setHudFieldVisibility('combat', this.checked); });
    if (els.chkHudEngagement) els.chkHudEngagement.addEventListener('change', function () { setHudFieldVisibility('engagement', this.checked); });
    if (els.chkHudEnv) els.chkHudEnv.addEventListener('change', function () { setHudFieldVisibility('env', this.checked); });
    if (els.chkHudPosition) els.chkHudPosition.addEventListener('change', function () { setHudFieldVisibility('position', this.checked); });
    if (els.chkPanelSidebar) els.chkPanelSidebar.addEventListener('change', function () { setPanelVisibility('sidebar', this.checked); });
    if (els.chkPanelCharts) els.chkPanelCharts.addEventListener('change', function () { setPanelVisibility('charts', this.checked); });

    if (els.btnDisplayMenu && els.displayPopover) {
      els.btnDisplayMenu.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var open = els.displayPopover.classList.contains('hidden');
        closeAllPopovers();
        if (open) {
          els.displayPopover.classList.remove('hidden');
          els.btnDisplayMenu.setAttribute('aria-expanded', 'true');
          if (els.viewportStage) els.viewportStage.classList.add('has-open-popover');
        }
      });
      els.displayPopover.addEventListener('click', function (ev) { ev.stopPropagation(); });
    }
    if (els.btnHudMenu && els.hudPopover) {
      els.btnHudMenu.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var open = els.hudPopover.classList.contains('hidden');
        closeAllPopovers();
        if (open) {
          els.hudPopover.classList.remove('hidden');
          els.btnHudMenu.setAttribute('aria-expanded', 'true');
          if (els.viewportStage) els.viewportStage.classList.add('has-open-popover');
        }
      });
      els.hudPopover.addEventListener('click', function (ev) { ev.stopPropagation(); });
    }
    if (els.btnDataPackPill && els.dataPackPopover) {
      els.btnDataPackPill.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var open = els.dataPackPopover.classList.contains('hidden');
        closeAllPopovers();
        if (open) {
          if (updateDataPackPill) updateDataPackPill();
          els.dataPackPopover.classList.remove('hidden');
          els.btnDataPackPill.setAttribute('aria-expanded', 'true');
        }
      });
      els.dataPackPopover.addEventListener('click', function (ev) { ev.stopPropagation(); });
    }
    document.addEventListener('click', function () { closeAllPopovers(); });

    if (els.btnPrevHighlight) els.btnPrevHighlight.addEventListener('click', function () { jumpHighlight(-1); });
    if (els.btnNextHighlight) els.btnNextHighlight.addEventListener('click', function () { jumpHighlight(1); });
    if (els.btnSetLoopA) els.btnSetLoopA.addEventListener('click', function () { setLoopRange(state.currentIndex, state.loopB, state.loopEnabled); });
    if (els.btnSetLoopB) els.btnSetLoopB.addEventListener('click', function () { setLoopRange(state.loopA, state.currentIndex, state.loopEnabled); });
    if (els.btnToggleLoop) els.btnToggleLoop.addEventListener('click', function () {
      if (!state.loopEnabled && (state.loopA === null || state.loopB === null || state.loopB <= state.loopA) && state.dataset && state.dataset.frames.length > 1) {
        var maxL = state.dataset.frames.length - 1;
        var aDef = Math.max(0, state.currentIndex - 30);
        var bDef = Math.min(maxL, Math.max(aDef + 1, state.currentIndex + 30));
        setLoopRange(aDef, bDef, true);
      } else {
        setLoopRange(state.loopA, state.loopB, !state.loopEnabled);
      }
    });
    if (els.btnClearLoop) els.btnClearLoop.addEventListener('click', function () { setLoopRange(null, null, false); });
    if (els.btnChartLoopZoom) els.btnChartLoopZoom.addEventListener('click', function () { toggleChartLoopZoom(); });
    if (els.chartsTrackBar) {
      var trackChips = els.chartsTrackBar.querySelectorAll('.chart-track-chip');
      for (var tc = 0; tc < trackChips.length; tc++) {
        trackChips[tc].addEventListener('click', function () {
          toggleChartTrackChip(this.getAttribute('data-track'));
        });
      }
    }
    if (els.btnToggleVehicleMode) {
      els.btnToggleVehicleMode.addEventListener('click', function () {
        setVehiclePanelMode(state.vehiclePanelMode === 'vehicle' ? 'env' : 'vehicle');
      });
    }
    if (els.btnToggleGLoadMode) {
      els.btnToggleGLoadMode.addEventListener('click', function () {
        var nextG = state.gloadPanelMode === 'gload' ? 'turnrate' : (state.gloadPanelMode === 'turnrate' ? 'roll' : (state.gloadPanelMode === 'roll' ? 'delta' : 'gload'));
        setGLoadPanelMode(nextG);
      });
    }
    if (els.eventFilterBar) {
      var evBtns = els.eventFilterBar.querySelectorAll('.ev-filter-btn');
      for (var eb = 0; eb < evBtns.length; eb++) {
        evBtns[eb].addEventListener('click', function () {
          setEventFilter(this.getAttribute('data-ev-filter'));
        });
      }
    }
    if (els.btnBlGroup) {
      els.btnBlGroup.addEventListener('click', function () {
        state.battlelogGroupSpam = !state.battlelogGroupSpam;
        this.classList.toggle('active', state.battlelogGroupSpam);
        this.setAttribute('aria-pressed', state.battlelogGroupSpam ? 'true' : 'false');
        actions.buildEventUI();
      });
    }
    if (els.btnBlHideProx) {
      els.btnBlHideProx.addEventListener('click', function () {
        state.battlelogHideProx = !state.battlelogHideProx;
        this.classList.toggle('active', state.battlelogHideProx);
        this.setAttribute('aria-pressed', state.battlelogHideProx ? 'true' : 'false');
        actions.buildEventUI();
      });
    }
    if (els.btnBlFollow) {
      els.btnBlFollow.addEventListener('click', function () {
        state.battlelogFollow = !state.battlelogFollow;
        this.classList.toggle('active', state.battlelogFollow);
        this.setAttribute('aria-pressed', state.battlelogFollow ? 'true' : 'false');
      });
    }
    els.chkFollowTarget.addEventListener('change', function () { setFollowTarget(this.checked); });
    if (els.btnFitCamera) els.btnFitCamera.addEventListener('click', function () { fitCamera('flight'); });
    if (els.btnResetViewQuick) els.btnResetViewQuick.addEventListener('click', function () { actions.resetCameraView(); });
    if (els.experienceBar) {
      var expBtnsTop = els.experienceBar.querySelectorAll('.exp-btn');
      for (var exb = 0; exb < expBtnsTop.length; exb++) {
        expBtnsTop[exb].addEventListener('click', function () {
          actions.setExperienceMode(this.getAttribute('data-exp'));
        });
      }
    }
    if (els.btnWatchOpenDebrief) {
      els.btnWatchOpenDebrief.addEventListener('click', function () {
        actions.setExperienceMode('debrief');
      });
    }
    if (els.btnFitAll) {
      els.btnFitAll.addEventListener('click', function () { fitCamera('all'); });
    }

    els.btnPlayPause.addEventListener('click', togglePlay);
    els.btnStepBack.addEventListener('click', function () { pause(); seek(state.currentIndex - 1); });
    els.btnStepFwd.addEventListener('click', function () { pause(); seek(state.currentIndex + 1); });
    var scrubRafId = null;
    var pendingScrubIdx = 0;
    els.scrubSlider.addEventListener('input', function () {
      pendingScrubIdx = parseInt(this.value, 10);
      if (scrubRafId !== null) return;
      scrubRafId = window.requestAnimationFrame(function () {
        scrubRafId = null;
        pause();
        seek(pendingScrubIdx, { interactive: true });
      });
    });
    els.scrubSlider.addEventListener('change', function () {
      if (scrubRafId !== null) {
        window.cancelAnimationFrame(scrubRafId);
        scrubRafId = null;
      }
      pause();
      seek(parseInt(this.value, 10));
    });
    els.speedRateSelect.addEventListener('change', function () { setPlaybackRate(this.value); });

    // --- Command Palette (<dialog> Ctrl+K) ---
    var cmdSelectedIdx = 0;
    var cmdFiltered = [];
    function getCommandCatalog() {
      var fr = state.language === 'fr';
      return [
        { id: 'play_pause', label: fr ? 'Lecture / Pause' : 'Play / Pause', kbd: 'Space', group: 'Transport', run: togglePlay },
        { id: 'lens_auto', label: fr ? 'Lentille : Auto' : 'Lens: Auto', kbd: '0', group: 'Lens', run: function () { setLensMode('auto'); } },
        { id: 'lens_dogfight', label: fr ? 'Lentille : Dogfight' : 'Lens: Dogfight', kbd: '1', group: 'Lens', run: function () { setLensMode('dogfight'); } },
        { id: 'lens_race', label: fr ? 'Lentille : Race / MoTeC' : 'Lens: Race / MoTeC', kbd: '2', group: 'Lens', run: function () { setLensMode('race'); } },
        { id: 'lens_fps', label: fr ? 'Lentille : FPS Tactique' : 'Lens: FPS Tactical', kbd: '3', group: 'Lens', run: function () { setLensMode('fps'); } },
        { id: 'lens_ship', label: fr ? 'Lentille : Intérieur Vaisseau' : 'Lens: Ship Interior', kbd: '4', group: 'Lens', run: function () { setLensMode('ship_interior'); } },
        { id: 'exp_watch', label: fr ? 'Expérience : Watch (Cinéma + Storyboard)' : 'Experience: Watch (Cinema + Storyboard)', kbd: '', group: 'Mode', run: function () { actions.setExperienceMode('watch'); } },
        { id: 'exp_debrief', label: fr ? 'Expérience : Debrief (1 panneau + coaching)' : 'Experience: Debrief (1 panel + coaching)', kbd: '', group: 'Mode', run: function () { actions.setExperienceMode('debrief'); } },
        { id: 'exp_lab', label: fr ? 'Expérience : Lab (Analyste complet)' : 'Experience: Lab (Full analyst)', kbd: '', group: 'Mode', run: function () { actions.setExperienceMode('lab'); } },
        { id: 'lens_pu', label: fr ? 'Lentille : PU Hybride' : 'Lens: PU Hybrid', kbd: '5', group: 'Lens', run: function () { setLensMode('pu_hybrid'); } },
        { id: 'toggle_view', label: fr ? 'Basculer vue 3D / 2D' : 'Toggle 3D / 2D View', kbd: 'V', group: 'Viewport', run: function () { setViewMode(state.viewMode === '3d' ? '2d' : '3d'); } },
        { id: 'cycle_cam', label: fr ? 'Changer de caméra' : 'Cycle Camera Mode', kbd: 'C', group: 'Viewport', run: function () { var cs = ['orbit', 'iso', 'chase', 'duel', 'padlock', 'top']; setCameraMode(cs[(cs.indexOf(state.cameraMode) + 1) % cs.length]); } },
        { id: 'reset_view', label: fr ? 'Réinitialiser la vue (Reset)' : 'Reset Camera View', kbd: 'R', group: 'Viewport', run: function () { actions.resetCameraView(); } },
        { id: 'cam_iso', label: fr ? 'Caméra 2.5D Isométrique' : '2.5D Isometric Camera', kbd: '6', group: 'Viewport', run: function () { setCameraMode('iso'); } },
        { id: 'fov_style_auto', label: fr ? 'Style FOV : Auto (Tapis FPS / Cône Vol)' : 'FOV Style: Auto (Carpet FPS / Cone Flight)', kbd: '', group: 'Display', run: function () { actions.setFovStyle('auto'); } },
        { id: 'fov_style_carpet', label: fr ? 'Style FOV : Tapis Sol + Rayon Pitch' : 'FOV Style: Floor Carpet + Pitch Ray', kbd: '', group: 'Display', run: function () { actions.setFovStyle('carpet'); } },
        { id: 'fov_style_cone', label: fr ? 'Style FOV : Cône Fresnel 3D' : 'FOV Style: 3D Fresnel Cone', kbd: '', group: 'Display', run: function () { actions.setFovStyle('cone'); } },
        { id: 'ship_shell_cutaway', label: fr ? 'Intérieur : Coupe Holo-Shell (Cutaway)' : 'SHIP_LOCAL: Cutaway Holo-Shell', kbd: '', group: 'SHIP_LOCAL', run: function () { actions.setShipShellMode('cutaway'); } },
        { id: 'ship_shell_cage', label: fr ? 'Intérieur : Cage Filaire complète' : 'SHIP_LOCAL: Full Wireframe Cage', kbd: '', group: 'SHIP_LOCAL', run: function () { actions.setShipShellMode('cage'); } },
        { id: 'toggle_follow', label: fr ? 'Basculer Suivi Caméra (Follow)' : 'Toggle Follow Camera', kbd: 'F', group: 'Viewport', run: function () { setFollowTarget(!state.followTarget); } },
        { id: 'recenter', label: fr ? 'Recentrer sur le joueur actif' : 'Recenter on Active Player', kbd: '', group: 'Viewport', run: recenterActivePlayer },
        { id: 'fit_cam', label: fr ? 'Ajuster la caméra à la trajectoire' : 'Fit Trajectory in View', kbd: '', group: 'Viewport', run: function () { fitCamera('flight'); } },
        { id: 'cycle_frame', label: fr ? 'Changer le repère (Frame)' : 'Cycle Coordinate Frame', kbd: '', group: 'Viewport', run: cycleCoordinateFrame },
        { id: 'toggle_hull_2a2b', label: fr ? 'Intérieur : Coque filaire (2A) ↔ Grille pure (2B)' : 'SHIP_LOCAL: Wireframe Hull (2A) ↔ Grid Only (2B)', kbd: '', group: 'SHIP_LOCAL', run: function () { setShowShipInteriorShell(!state.showShipInteriorShell); } },
        { id: 'toggle_best_ghost', label: fr ? 'Course : Fantôme Best Lap' : 'Race: Toggle Best Lap Ghost', kbd: '', group: 'Race', run: function () { setShowBestLapGhost(!state.showBestLapGhost); } },
        { id: 'add_bookmark', label: fr ? 'Ajouter un signet (Bookmark)' : 'Add Bookmark at Current Frame', kbd: 'B', group: 'Review', run: function () { if (addBookmark) addBookmark(); } },
        { id: 'toggle_loop_ab', label: fr ? 'Boucle [A–B] ON / OFF' : 'Toggle [A–B] Loop ON / OFF', kbd: 'L', group: 'Review', run: function () { if (els.btnToggleLoop) els.btnToggleLoop.click(); } },
        { id: 'toggle_telestrator', label: fr ? 'Telestrator : Craie Live (V1)' : 'Telestrator: Toggle Live Chalk (V1)', kbd: 'D', group: 'Review', run: function () { if (actions.toggleTelestrator) actions.toggleTelestrator(); } },
        { id: 'telestrator_v2', label: fr ? 'Telestrator V2 : Annotations 2D XY' : 'Telestrator V2: Anchored 2D XY Annotations', kbd: '', group: 'Review', run: function () { if (actions.setTelestratorMode) actions.setTelestratorMode('v2'); if (actions.setTelestratorActive) actions.setTelestratorActive(true); } },
        { id: 'attach_video', label: fr ? 'Attacher une vidéo locale (.mp4 / .webm)' : 'Attach Local Video (.mp4 / .webm)', kbd: '', group: 'Video', run: function () { if (actions.openVideoPickerForPlayer) actions.openVideoPickerForPlayer(state.activePlayerId); } },
        { id: 'auto_sync_video', label: fr ? 'Vidéo : Auto-Sync visuel (±30 s)' : 'Video: Visual Auto-Sync (±30s)', kbd: '', group: 'Video', run: function () { if (actions.autoSyncVideo) actions.autoSyncVideo(30); } },
        { id: 'toggle_video_eco', label: fr ? 'Vidéo : Mode Éco (60 FPS · DPR 1.0)' : 'Video: Toggle Eco Mode (60 FPS · DPR 1.0)', kbd: '', group: 'Video', run: function () { if (actions.setVideoEcoMode) actions.setVideoEcoMode(!state.videoEcoMode); } },
        { id: 'open_folder', label: fr ? 'Ouvrir un dossier session (1 geste)' : 'Open Session Folder (1-gesture)', kbd: '', group: 'Sessions', run: function () { if (els.folderInput) els.folderInput.click(); } },
        { id: 'demo_knife_1v1', label: fr ? 'Démo MIT : 1v1 Knife Fight (32 s)' : 'MIT Demo: 1v1 Knife Fight (32s)', kbd: '', group: 'Sessions', run: function () { if (actions.loadDemoScenario) actions.loadDemoScenario('knife_1v1'); } },
        { id: 'demo_squad_3v2', label: fr ? 'Démo MIT : Escadrille 3v2 Asymétrique (35 s)' : 'MIT Demo: 3v2 Asymmetric Squad (35s)', kbd: '', group: 'Sessions', run: function () { if (actions.loadDemoScenario) actions.loadDemoScenario('squad_3v2'); } },
        { id: 'export_folder_project', label: fr ? 'Exporter Projet Dossier (Léger .apsil-session.json)' : 'Export Folder Project (Lightweight .apsil-session.json)', kbd: '', group: 'Export', run: function () { exportSessionUnified('manifest'); } },
        { id: 'toggle_fps_heatmap', label: fr ? 'Heatmap FPS & Kill Zones' : 'Toggle FPS Heatmap & Kill Zones', kbd: '', group: 'Display', run: function () { actions.setShowFpsHeatmap(!state.showFpsHeatmap); } },
        { id: 'export_loop_webm', label: fr ? 'Exporter clip vidéo .webm [A–B]' : 'Export Offline .webm Clip [A–B]', kbd: '', group: 'Export', run: function () {
          var isFr = state.language === 'fr';
          actions.exportLoopWebm({ download: true }).then(function (res) {
            if (!res || !res.ok) {
              var pngOk = exportSnapshotPng ? exportSnapshotPng() : false;
              var wMsg = isFr
                ? 'Export WebM indisponible (' + ((res && res.reason) || 'error') + ')' + (pngOk ? ' — capture PNG de secours exportée.' : ' — utilisez PNG.')
                : 'WebM export unavailable (' + ((res && res.reason) || 'error') + ')' + (pngOk ? ' — fallback PNG snapshot exported.' : ' — use PNG.');
              if (actions.showNoticeToast) actions.showNoticeToast(wMsg, pngOk ? 'warn' : 'error');
            }
          }).catch(function (err) {
            var pngOkC = exportSnapshotPng ? exportSnapshotPng() : false;
            var eMsg = isFr
              ? 'Échec export WebM (' + (err && err.message ? err.message : 'erreur') + ')' + (pngOkC ? ' — capture PNG de secours exportée.' : ' — utilisez PNG.')
              : 'WebM export failed (' + (err && err.message ? err.message : 'error') + ')' + (pngOkC ? ' — fallback PNG snapshot exported.' : ' — use PNG.');
            if (actions.showNoticeToast) actions.showNoticeToast(eMsg, pngOkC ? 'warn' : 'error');
          });
        } },
        { id: 'export_snap_png', label: fr ? 'Exporter capture PNG' : 'Export Snapshot PNG', kbd: '', group: 'Export', run: function () { if (exportSnapshotPng) exportSnapshotPng(); } },
        { id: 'toggle_charts', label: fr ? 'Afficher / Masquer le dock graphiques' : 'Toggle Telemetry Charts Dock', kbd: 'G', group: 'Layout', run: function () { setChartsVisible(!state.showCharts); } },
        { id: 'dock_sm', label: fr ? 'Dock graphiques : Compact (SM)' : 'Charts Dock: Compact (SM)', kbd: '', group: 'Layout', run: function () { setDockHeightTier('sm'); } },
        { id: 'dock_md', label: fr ? 'Dock graphiques : Moyen (MD)' : 'Charts Dock: Default (MD)', kbd: '', group: 'Layout', run: function () { setDockHeightTier('md'); } },
        { id: 'dock_lg', label: fr ? 'Dock graphiques : Grand (LG)' : 'Charts Dock: Tall (LG)', kbd: '', group: 'Layout', run: function () { setDockHeightTier('lg'); } },
        { id: 'left_compact', label: fr ? 'Inspecteur gauche : Compact' : 'Left Inspector: Compact', kbd: '', group: 'Layout', run: function () { setLeftWidthTier('compact'); } },
        { id: 'left_default', label: fr ? 'Inspecteur gauche : Standard' : 'Left Inspector: Default', kbd: '', group: 'Layout', run: function () { setLeftWidthTier('default'); } },
        { id: 'right_wide', label: fr ? 'Sidebar droite : Large' : 'Right Sidebar: Wide', kbd: '', group: 'Layout', run: function () { setRightWidthTier('wide'); } },
        { id: 'right_default', label: fr ? 'Sidebar droite : Standard' : 'Right Sidebar: Default', kbd: '', group: 'Layout', run: function () { setRightWidthTier('default'); } },
        { id: 'toggle_zoom_ab', label: fr ? 'Graphiques : Zoom Boucle [A–B]' : 'Charts: Toggle Loop Zoom [A–B]', kbd: '', group: 'Charts', run: function () { toggleChartLoopZoom(); } },
        { id: 'toggle_env_fx', label: fr ? 'Ambiance & Repères 3D (PU / Profondeur)' : '3D Environment & Depth Cues', kbd: '', group: 'Display', run: function () { actions.setShowEnvironmentFx(!state.showEnvironmentFx); } },
        { id: 'toggle_theme', label: fr ? 'Thème daltonien Okabe-Ito' : 'Toggle Okabe-Ito Colorblind Theme', kbd: '', group: 'Display', run: function () { setTheme(state.theme === 'colorblind' ? 'default' : 'colorblind'); } },
        { id: 'toggle_lang', label: fr ? 'Langue : Français / English' : 'Toggle Language (FR / EN)', kbd: '', group: 'Display', run: function () { setLanguage(state.language === 'fr' ? 'en' : 'fr'); } },
        { id: 'open_sessions', label: fr ? 'Gestionnaire de Sessions / Gantt' : 'Open Sessions / Gantt Modal', kbd: '', group: 'Sessions', run: openSessionModal },
        { id: 'open_import', label: fr ? 'Importer un fichier local' : 'Import Local File', kbd: '', group: 'Sessions', run: function () { if (els.fileInput) els.fileInput.click(); } },
        { id: 'open_help', label: fr ? 'Raccourcis & Mentions légales' : 'Shortcuts & Legal Notice', kbd: '?', group: 'Help', run: openHelpModal }
      ];
    }
    function isCommandPaletteOpen() {
      if (!els.commandPalette) return false;
      return Boolean(els.commandPalette.open || els.commandPalette.hasAttribute('open'));
    }
    function renderCommandPaletteList(query) {
      if (!els.cmdPaletteList) return;
      var q = String(query || '').trim().toLowerCase();
      var catalog = getCommandCatalog();
      cmdFiltered = [];
      for (var i = 0; i < catalog.length; i++) {
        var c = catalog[i];
        var hay = (c.label + ' ' + c.group + ' ' + c.id + ' ' + (c.kbd || '')).toLowerCase();
        if (!q || hay.indexOf(q) >= 0) cmdFiltered.push(c);
      }
      if (cmdSelectedIdx >= cmdFiltered.length) cmdSelectedIdx = Math.max(0, cmdFiltered.length - 1);
      if (cmdFiltered.length === 0) {
        els.cmdPaletteList.innerHTML = '';
        if (els.cmdPaletteEmpty) {
          els.cmdPaletteEmpty.textContent = i18n('cmd_empty');
          els.cmdPaletteEmpty.classList.remove('hidden');
        }
        return;
      }
      if (els.cmdPaletteEmpty) els.cmdPaletteEmpty.classList.add('hidden');
      var html = '';
      for (var j = 0; j < cmdFiltered.length; j++) {
        var it = cmdFiltered[j];
        html += '<button type="button" class="cmd-palette-item' + (j === cmdSelectedIdx ? ' is-selected' : '') + '" role="option" aria-selected="' + (j === cmdSelectedIdx ? 'true' : 'false') + '" data-cmd-idx="' + j + '">' +
          '<span class="cmd-item-main"><span class="cmd-item-group">' + CU.escapeHtml(it.group) + '</span>' + CU.escapeHtml(it.label) + '</span>' +
          (it.kbd ? ('<kbd class="cmd-item-kbd">' + CU.escapeHtml(it.kbd) + '</kbd>') : '') +
        '</button>';
      }
      els.cmdPaletteList.innerHTML = html;
      var nodes = els.cmdPaletteList.querySelectorAll('.cmd-palette-item');
      for (var k = 0; k < nodes.length; k++) {
        nodes[k].addEventListener('click', function () {
          var ci = parseInt(this.getAttribute('data-cmd-idx'), 10);
          var picked = cmdFiltered[ci];
          closeCommandPalette();
          if (picked && typeof picked.run === 'function') picked.run();
        });
      }
    }
    function openCommandPalette() {
      if (!els.commandPalette) return false;
      closeAllPopovers();
      cmdSelectedIdx = 0;
      if (els.cmdPaletteInput) els.cmdPaletteInput.value = '';
      renderCommandPaletteList('');
      if (!isCommandPaletteOpen()) {
        if (typeof els.commandPalette.showModal === 'function') {
          try { els.commandPalette.showModal(); } catch (err) { els.commandPalette.setAttribute('open', ''); }
        } else {
          els.commandPalette.setAttribute('open', '');
        }
      }
      if (els.cmdPaletteInput && typeof els.cmdPaletteInput.focus === 'function') {
        els.cmdPaletteInput.focus();
      }
      return true;
    }
    function closeCommandPalette() {
      if (!els.commandPalette || !isCommandPaletteOpen()) return false;
      if (typeof els.commandPalette.close === 'function') {
        try { els.commandPalette.close(); } catch (err) { els.commandPalette.removeAttribute('open'); }
      } else {
        els.commandPalette.removeAttribute('open');
      }
      return true;
    }
    function toggleCommandPalette() {
      if (isCommandPaletteOpen()) return closeCommandPalette();
      return openCommandPalette();
    }
    function executeCommandById(cmdId) {
      var catalog = getCommandCatalog();
      for (var i = 0; i < catalog.length; i++) {
        if (catalog[i].id === cmdId) {
          closeCommandPalette();
          catalog[i].run();
          return true;
        }
      }
      return false;
    }
    if (els.btnCmdPalette) {
      els.btnCmdPalette.addEventListener('click', toggleCommandPalette);
    }
    if (els.cmdPaletteInput) {
      els.cmdPaletteInput.addEventListener('input', function () {
        cmdSelectedIdx = 0;
        renderCommandPaletteList(this.value);
      });
      els.cmdPaletteInput.addEventListener('keydown', function (ev) {
        if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          if (cmdFiltered.length) {
            cmdSelectedIdx = (cmdSelectedIdx + 1) % cmdFiltered.length;
            renderCommandPaletteList(this.value);
          }
        } else if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          if (cmdFiltered.length) {
            cmdSelectedIdx = (cmdSelectedIdx - 1 + cmdFiltered.length) % cmdFiltered.length;
            renderCommandPaletteList(this.value);
          }
        } else if (ev.key === 'Enter') {
          ev.preventDefault();
          var picked = cmdFiltered[cmdSelectedIdx];
          if (picked && typeof picked.run === 'function') {
            closeCommandPalette();
            picked.run();
          }
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          closeCommandPalette();
        }
      });
    }
    if (els.commandPalette) {
      els.commandPalette.addEventListener('click', function (ev) {
        if (ev.target === els.commandPalette) closeCommandPalette();
      });
    }

    window.addEventListener('keydown', function (e) {
      if (e.ctrlKey && e.shiftKey && (e.code === 'KeyD' || e.key === 'D' || e.key === 'd')) {
        e.preventDefault();
        setUiMode(state.uiMode === 'debug' ? 'user' : 'debug');
        return;
      }
      if (e.code === 'Escape') {
        var teleSt = actions.getTelestratorState ? actions.getTelestratorState() : null;
        if (teleSt && (teleSt.active || teleSt.v1Count > 0)) {
          if (teleSt.v1Count > 0 && actions.clearTelestrator) actions.clearTelestrator({ mode: 'v1' });
          else if (actions.setTelestratorActive) actions.setTelestratorActive(false);
          return;
        }
        closeCommandPalette();
        closeAllPopovers();
        closeSessionModal();
        if (els.packChoiceModal && !els.packChoiceModal.classList.contains('hidden')) closePackChoiceModal();
        if (els.helpModal && !els.helpModal.classList.contains('hidden')) closeHelpModal();
        return;
      }
      var tTag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
      if (tTag === 'INPUT' || tTag === 'SELECT' || tTag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.code === 'KeyZ' || e.key === 'z' || e.key === 'Z')) {
        if (state.telestratorActive && actions.undoTelestrator) {
          e.preventDefault();
          actions.undoTelestrator();
          return;
        }
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.code === 'KeyK' || e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        toggleCommandPalette();
        return;
      }
      if (isCommandPaletteOpen()) return;
      if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code === 'KeyD') {
        e.preventDefault();
        if (actions.toggleTelestrator) actions.toggleTelestrator();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        pause();
        seek(state.currentIndex - 1);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        pause();
        seek(state.currentIndex + 1);
      } else if (e.code === 'KeyJ') {
        e.preventDefault();
        pause();
        seek(state.currentIndex - (e.shiftKey ? 10 : 1));
      } else if (e.code === 'KeyK') {
        e.preventDefault();
        if (state.playing) pause();
        else togglePlay();
      } else if (e.code === 'KeyL') {
        e.preventDefault();
        if (e.shiftKey) {
          if (!state.playing) {
            play();
          } else {
            var rateSeq = [1, 2, 5, 10];
            var ri = rateSeq.indexOf(state.playbackRate);
            setPlaybackRate(rateSeq[ri >= 0 ? Math.min(rateSeq.length - 1, ri + 1) : 0]);
          }
        } else {
          if (!state.loopEnabled && (state.loopA === null || state.loopB === null || state.loopB <= state.loopA) && state.dataset && state.dataset.frames.length > 1) {
            var maxLk = state.dataset.frames.length - 1;
            var aDefK = Math.max(0, state.currentIndex - 30);
            var bDefK = Math.min(maxLk, Math.max(aDefK + 1, state.currentIndex + 30));
            setLoopRange(aDefK, bDefK, true);
          } else {
            setLoopRange(state.loopA, state.loopB, !state.loopEnabled);
          }
        }
      } else if (e.code === 'KeyF') {
        e.preventDefault();
        setFollowTarget(!state.followTarget);
      } else if (e.code === 'KeyC') {
        e.preventDefault();
        var camOrder = ['orbit', 'iso', 'chase', 'duel', 'padlock', 'top'];
        setCameraMode(camOrder[(camOrder.indexOf(state.cameraMode) + 1) % camOrder.length]);
      } else if (e.code === 'KeyQ') {
        e.preventDefault();
        actions.rotateCameraYawStep(-45);
      } else if (e.code === 'KeyE') {
        e.preventDefault();
        actions.rotateCameraYawStep(45);
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        actions.resetCameraView();
      } else if (e.key === '6') {
        setCameraMode('iso');
      } else if (e.code === 'KeyG') {
        e.preventDefault();
        setChartsVisible(!state.showCharts);
      } else if (e.code === 'KeyV') {
        e.preventDefault();
        setViewMode(state.viewMode === '3d' ? '2d' : '3d');
      } else if (e.code === 'Tab' && state.players.length >= 2) {
        e.preventDefault();
        cycleTargetPlayer();
      } else if (e.key === '0') {
        setLensMode('auto');
      } else if (e.key === '1') {
        setLensMode('dogfight');
      } else if (e.key === '2') {
        setLensMode('race');
      } else if (e.key === '3') {
        setLensMode('fps');
      } else if (e.key === '4') {
        setLensMode('ship_interior');
      } else if (e.key === '5') {
        setLensMode('pu_hybrid');
      } else if (e.code === 'KeyB') {
        e.preventDefault();
        if (addBookmark) addBookmark();
      } else if (e.code === 'KeyH') {
        e.preventDefault();
        toggleCinemaMode();
      } else if (e.key === '[' && e.altKey) {
        e.preventDefault();
        if (actions.jumpBookmark) actions.jumpBookmark(-1);
      } else if (e.key === ']' && e.altKey) {
        e.preventDefault();
        if (actions.jumpBookmark) actions.jumpBookmark(1);
      } else if (e.key === '[') {
        e.preventDefault();
        smartJumpChapterLapLife(-1);
      } else if (e.key === ']') {
        e.preventDefault();
        smartJumpChapterLapLife(1);
      } else if (e.key === '?') {
        e.preventDefault();
        openHelpModal();
      }
    });

    window.addEventListener('resize', function () {
      if (renderer3d && renderer3d.markResizeDirty) renderer3d.markResizeDirty();
      if (renderer2d && renderer2d.markResizeDirty) renderer2d.markResizeDirty();
      if (rt.resizeRafId !== null) return;
      rt.resizeRafId = window.requestAnimationFrame(function () {
        rt.resizeRafId = null;
        if (actions.renderBookmarkRail) actions.renderBookmarkRail();
        renderTimelinePhaseCanvas();
        renderActiveViewport();
        if (renderViewportScaleBar) renderViewportScaleBar();
        if (actions.resizeTelestratorCanvas) actions.resizeTelestratorCanvas();
        if (actions.applyVideoShellAttributes) actions.applyVideoShellAttributes();
        charts.render();
      });
    });

    // Initial empty render
    loadPrefs();
    state.language = detectDefaultLanguage();
    try {
      var savedExp = window.localStorage.getItem(EXPERT_KEY);
      if (savedExp === '1' && state.experienceMode !== 'watch') state.expertMode = true;
    } catch (e) {}
    if (els.btnLangToggle) {
      els.btnLangToggle.textContent = state.language.toUpperCase();
      els.btnLangToggle.addEventListener('click', function () {
        setLanguage(state.language === 'fr' ? 'en' : 'fr');
      });
    }
    if (els.btnExpertMode) {
      els.btnExpertMode.addEventListener('click', function () {
        setExpertMode(!state.expertMode);
      });
    }
    if (els.btnToggleChartsDrawer) {
      els.btnToggleChartsDrawer.addEventListener('click', function () {
        setChartsVisible(!state.showCharts);
      });
    }
    if (els.btnHelpModal) els.btnHelpModal.addEventListener('click', openHelpModal);
    if (els.btnTimelineLegendHelp) els.btnTimelineLegendHelp.addEventListener('click', openHelpModal);
    if (els.btnHelpClose) els.btnHelpClose.addEventListener('click', closeHelpModal);
    if (els.btnDismissClockBanner) {
      els.btnDismissClockBanner.addEventListener('click', function () {
        if (actions.dismissClockSourceBanner) actions.dismissClockSourceBanner();
      });
    }
    if (els.helpModal) {
      els.helpModal.addEventListener('click', function (ev) {
        if (ev.target === els.helpModal) closeHelpModal();
      });
    }
    if (els.btnOpenPackChoice) els.btnOpenPackChoice.addEventListener('click', openPackChoiceModal);
    if (els.btnPackChoiceClose) els.btnPackChoiceClose.addEventListener('click', closePackChoiceModal);
    if (els.btnPackChoosePublic) els.btnPackChoosePublic.addEventListener('click', closePackChoiceModal);
    if (els.btnPackChooseOptin) {
      els.btnPackChooseOptin.addEventListener('click', function () {
        loadHostedOptinPack().catch(function () {});
      });
    }
    if (els.btnLoadOptinPackPopover) {
      els.btnLoadOptinPackPopover.addEventListener('click', function () {
        openPackChoiceModal();
        loadHostedOptinPack().catch(function () {});
      });
    }
    if (els.btnPackChooseLocal) {
      els.btnPackChooseLocal.addEventListener('click', function () {
        if (els.unifiedPackInput) els.unifiedPackInput.click();
      });
    }
    if (els.packChoiceModal) {
      els.packChoiceModal.addEventListener('click', function (ev) {
        if (ev.target === els.packChoiceModal) closePackChoiceModal();
      });
    }
    if (els.shipStylePresetSelect) {
      els.shipStylePresetSelect.addEventListener('change', function () {
        setShipStylePreset(this.value);
      });
    }
    if (els.shipSignatureFinishSelect) {
      els.shipSignatureFinishSelect.addEventListener('change', function () {
        setShipSignatureFinish(this.value);
      });
    }
    updateDropOverlayLabels();
    if (actions.syncLocalizedNodes) actions.syncLocalizedNodes();
    if (els.btnToggleTheme) {
      els.btnToggleTheme.addEventListener('click', function () {
        setTheme(state.theme === 'colorblind' ? 'default' : 'colorblind');
      });
    }
    setTheme(state.theme || 'default');
    applyUiShellClasses();
    renderer3d.setShowFovCone(state.showFovCone);
    if (renderer3d.setFovScope) renderer3d.setFovScope(state.fovScope);
    if (renderer3d.setFovStyle) renderer3d.setFovStyle(state.fovStyle || 'auto');
    if (renderer3d.setTrailScope) renderer3d.setTrailScope(state.trailScope);
    if (renderer3d.setGhostIntervalSec) renderer3d.setGhostIntervalSec(state.ghostIntervalSec);
    renderer3d.setShowGVision(state.showGVision);
    renderer3d.setShowLabels3d(state.showLabels3d);
    if (els.chkEventLabels) els.chkEventLabels.checked = state.showEventLabels;
    if (els.chkEnvironmentFx) els.chkEnvironmentFx.checked = state.showEnvironmentFx;
    if (els.trailStyleSelect) els.trailStyleSelect.value = state.trailStyle;
    if (renderer3d.setShowEventLabels) renderer3d.setShowEventLabels(state.showEventLabels);
    if (renderer3d.setShowEnvironmentFx) renderer3d.setShowEnvironmentFx(state.showEnvironmentFx);
    if (renderer3d.setTrailStyle) renderer3d.setTrailStyle(state.trailStyle);
    if (renderer3d.setActiveLens) renderer3d.setActiveLens(state.activeLens || 'dogfight');
    if (renderer3d.setShowShipModels) renderer3d.setShowShipModels(state.showShipModels);
    if (renderer3d.setShowShipInteriorShell) renderer3d.setShowShipInteriorShell(state.showShipInteriorShell);
    if (renderer3d.setShipShellMode) renderer3d.setShipShellMode(state.shipShellMode || 'cutaway');
    if (renderer3d.setShowBestLapGhost) renderer3d.setShowBestLapGhost(state.showBestLapGhost);
    renderer3d.setShowVelocityVector(state.showVelocityVector);
    renderer3d.setShowCombatFx(state.showCombatFx);
    renderer3d.setShowWeaponArcs(state.showWeaponArcs);
    renderer2d.setShowFovCone(state.showFovCone);
    renderer2d.setShowGVision(state.showGVision);
    renderer2d.setShowCombatFx(state.showCombatFx);
    renderer2d.setShowWeaponArcs(state.showWeaponArcs);
    setViewMode('3d');
    updateFilterStatsBadge();
    updateShipDbBadge();
    updateShipModelsBadge();
    if (updateDataPackPill) updateDataPackPill();
    if (syncCameraPillsUI) syncCameraPillsUI();
    if (charts) {
      charts.onTrackChange = function (snap) {
        if (syncChartTrackUI) syncChartTrackUI(snap);
      };
      charts.onSelectLoopRange = function (aIdx, bIdx) {
        setLoopRange(aIdx, bIdx, true);
        toggleChartLoopZoom(true);
      };
      charts.onHover = function (hoverIdx) {
        var next = (typeof hoverIdx === 'number' && isFinite(hoverIdx) && hoverIdx >= 0) ? Math.floor(hoverIdx) : null;
        state.hoverIndex = next;
        if (state.viewMode === '2d') {
          if (renderer3d) renderer3d.hoverIndex = next;
          if (renderer2d && renderer2d.setHoverIndex) renderer2d.setHoverIndex(next);
        } else {
          if (renderer2d) renderer2d.hoverIndex = next;
          if (renderer3d && renderer3d.setHoverIndex) renderer3d.setHoverIndex(next);
        }
      };
    }
    if (renderer3d) {
      renderer3d.onScaleChanged = function (info) {
        if (renderViewportScaleBar && state.viewMode === '3d') renderViewportScaleBar(info);
      };
    }
    if (renderer2d) {
      renderer2d.onScaleChanged = function (info) {
        if (renderViewportScaleBar && state.viewMode === '2d') renderViewportScaleBar(info);
      };
    }
    if (bindPhaseRibbonEvents) bindPhaseRibbonEvents();
    if (actions.bindBookmarkRailEvents) actions.bindBookmarkRailEvents();
    if (actions.bindTimelinePhaseEvents) actions.bindTimelinePhaseEvents();
    if (actions.bindTimelineBookmarkControls) actions.bindTimelineBookmarkControls();
    if (actions.syncTimelineBookmarkControls) actions.syncTimelineBookmarkControls();
    if (syncActiveLens) syncActiveLens(false);
    if (syncChartTrackUI) syncChartTrackUI();
    if (syncDeckSlicerUI) syncDeckSlicerUI();
    if (updateBreadcrumbUI) updateBreadcrumbUI();
    if (renderPhaseRibbon) renderPhaseRibbon();
    if (renderViewportScaleBar) renderViewportScaleBar();
    updateLegend();
    charts.render();
    if (initDefaultAndCustomPacks) {
      initDefaultAndCustomPacks();
    }

    global.ScReplayViewer = {
      loadJsonlText: loadJsonlText,
      loadScreplayBuffer: loadScreplayBuffer,
      loadShipDbObjects: loadShipDbObjects,
      clearShipDb: clearShipDb,
      loadShipModelsObjects: loadShipModelsObjects,
      clearShipModels: clearShipModels,
      loadUnifiedPackObject: loadUnifiedPackObject,
      loadUnifiedPackObjectAsync: loadUnifiedPackObjectAsync,
      mergeUnifiedPackObjectAsync: mergeUnifiedPackObjectAsync,
      selectMap25d: selectMap25d,
      selectTrack3d: selectTrack3d,
      setInteriorVramBudget: function (n) {
        return (renderer3d && typeof renderer3d.setInteriorVramBudget === 'function')
          ? renderer3d.setInteriorVramBudget(n)
          : 4;
      },
      getReplayPreScan: function () { return state.replayPreScan || null; },
      getPackLoadProgress: getPackLoadProgress,
      clearUnifiedPack: clearUnifiedPack,
      openPackChoiceModal: openPackChoiceModal,
      closePackChoiceModal: closePackChoiceModal,
      loadHostedOptinPack: loadHostedOptinPack,
      loadCustomPackFromBase64: loadCustomPackFromBase64,
      setShipStylePreset: setShipStylePreset,
      setShipSignatureFinish: setShipSignatureFinish,
      setShowShipModels: setShowShipModels,
      addBookmark: addBookmark,
      activateBookmark: function (id) { return actions.activateBookmark ? actions.activateBookmark(id) : null; },
      renameBookmark: function (id, lbl) { return actions.renameBookmark ? actions.renameBookmark(id, lbl) : false; },
      convertBookmarkToLoop: function (id) { return actions.convertBookmarkToLoop ? actions.convertBookmarkToLoop(id) : false; },
      removeBookmark: removeBookmark,
      getBookmarks: getBookmarks,
      attachVideoFileToTrack: function (file, pid, opts) { return actions.attachVideoFileToTrack ? actions.attachVideoFileToTrack(file, pid, opts) : null; },
      detachVideoFromTrack: function (pid) { return actions.detachVideoFromTrack ? actions.detachVideoFromTrack(pid) : false; },
      detachAllVideos: function () { return actions.detachAllVideos ? actions.detachAllVideos() : 0; },
      setVideoLayout: function (l) { return actions.setVideoLayout ? actions.setVideoLayout(l) : null; },
      setVideoSplitRatio: function (r) { return actions.setVideoSplitRatio ? actions.setVideoSplitRatio(r) : null; },
      setVideoSyncBarOpen: function (open) { return actions.setVideoSyncBarOpen ? actions.setVideoSyncBarOpen(open) : false; },
      setVideoPipCorner: function (c) { return actions.setVideoPipCorner ? actions.setVideoPipCorner(c) : null; },
      setVideoPipSize: function (s) { return actions.setVideoPipSize ? actions.setVideoPipSize(s) : null; },
      setVideoCropMode: function (m) { return actions.setVideoCropMode ? actions.setVideoCropMode(m) : null; },
      setVideoMuted: function (m) { return actions.setVideoMuted ? actions.setVideoMuted(m) : false; },
      setVideoHudOverlay: function (v) { return actions.setVideoHudOverlay ? actions.setVideoHudOverlay(v) : false; },
      setVideoEcoMode: function (e) { return actions.setVideoEcoMode ? actions.setVideoEcoMode(e) : false; },
      setVideoOffsetMs: function (ms, opts) { return actions.setVideoOffsetMs ? actions.setVideoOffsetMs(ms, opts) : null; },
      alignVideoHere: function () { return actions.alignVideoHere ? actions.alignVideoHere() : null; },
      toggleVideoPin: function (pid) { return actions.toggleVideoPin ? actions.toggleVideoPin(pid) : null; },
      autoSyncVideo: function (opts) {
        if (!actions.autoSyncVideo) return Promise.resolve({ status: 'error', reason: 'unavailable' });
        var rad = (typeof opts === 'number') ? opts : (opts && typeof opts.radiusSec === 'number' ? opts.radiusSec : 30);
        return actions.autoSyncVideo(rad, (opts && typeof opts === 'object') ? opts : {});
      },
      cancelVideoAutoSync: function () { return actions.cancelVideoAutoSync ? actions.cancelVideoAutoSync() : false; },
      getAutoSyncState: function () { return actions.getAutoSyncState ? actions.getAutoSyncState() : null; },
      getVideoDiagnostics: function () { return actions.getVideoDiagnostics ? actions.getVideoDiagnostics() : null; },
      setTelestratorActive: function (a) { return actions.setTelestratorActive ? actions.setTelestratorActive(a) : false; },
      toggleTelestrator: function () { return actions.toggleTelestrator ? actions.toggleTelestrator() : false; },
      setTelestratorMode: function (m) { return actions.setTelestratorMode ? actions.setTelestratorMode(m) : null; },
      setTelestratorTool: function (t) { return actions.setTelestratorTool ? actions.setTelestratorTool(t) : null; },
      setTelestratorColor: function (c) { return actions.setTelestratorColor ? actions.setTelestratorColor(c) : null; },
      addStrokeV1: function (st) { return actions.addStrokeV1 ? actions.addStrokeV1(st) : null; },
      addAnnotation2d: function (an, bmId) { return actions.addAnnotation2d ? actions.addAnnotation2d(an, bmId) : null; },
      undoTelestrator: function () { return actions.undoTelestrator ? actions.undoTelestrator() : false; },
      clearTelestrator: function (opts) { return actions.clearTelestrator ? actions.clearTelestrator(opts) : false; },
      getTelestratorState: function () { return actions.getTelestratorState ? actions.getTelestratorState() : null; },
      loadMultipleFiles: loadMultipleFiles,
      buildDebriefMarkdown: buildDebriefMarkdown,
      buildDebriefCsv: buildDebriefCsv,
      exportSnapshotPng: exportSnapshotPng,
      exportLoopWebm: function (opts) { return actions.exportLoopWebm(opts); },
      setShowFpsHeatmap: function (show) { return actions.setShowFpsHeatmap(show); },
      loadFloorplanObject: function (obj, name) { return actions.loadFloorplanObject(obj, name); },
      loadFloorplanSvgText: function (svg, name, bounds) { return actions.loadFloorplanSvgText(svg, name, bounds); },
      clearFloorplan: function () { return actions.clearFloorplan(); },
      getFloorplanStatus: function () { return actions.getFloorplanStatus(); },
      setShowEventLabels: setShowEventLabels,
      setShowEnvironmentFx: function (show) { return actions.setShowEnvironmentFx(show); },
      setTrailStyle: setTrailStyle,
      setShowShipInteriorShell: setShowShipInteriorShell,
      setShipShellMode: function (mode) { return actions.setShipShellMode(mode); },
      setFovStyle: function (style) { return actions.setFovStyle(style); },
      rotateCameraYawStep: function (deg) { return actions.rotateCameraYawStep(deg); },
      resetCameraView: function () { return actions.resetCameraView(); },
      setShowBestLapGhost: setShowBestLapGhost,
      setCustomStartGate: setCustomStartGate,
      addCustomSectorGate: addCustomSectorGate,
      clearCustomRaceGates: clearCustomRaceGates,
      getCustomRaceGates: getCustomRaceGates,
      getRaceTelemetry: function () { return state.raceTelemetry; },
      selectShipById: selectShipById,
      addPlayerDataset: addPlayerDataset,
      removePlayer: removePlayer,
      selectPlayer: selectPlayer,
      getPlayers: getPlayers,
      setPlayerTeam: setPlayerTeam,
      setPlayerVisible: setPlayerVisible,
      setTheme: setTheme,
      setPlayerTimeOffset: setPlayerTimeOffset,
      setTargetPlayer: setTargetPlayer,
      cycleTargetPlayer: cycleTargetPlayer,
      setFovScope: setFovScope,
      setTrailScope: setTrailScope,
      setGhostIntervalSec: setGhostIntervalSec,
      setRosterCompact: setRosterCompact,
      setLanguage: setLanguage,
      setExperienceMode: function (mode, opts) { return actions.setExperienceMode(mode, opts); },
      getExperienceMode: function () { return state.experienceMode || 'watch'; },
      scopePhaseSegment: function (idx) { return actions.scopePhaseSegment ? actions.scopePhaseSegment(idx) : null; },
      clearPhaseScope: function () { return actions.clearPhaseScope ? actions.clearPhaseScope() : false; },
      setExpertMode: setExpertMode,
      setChartsVisible: setChartsVisible,
      getMasterTimeMs: function () { return state.masterTimeMs; },
      seekMasterTime: seekMasterTime,
      resetUiPrefs: resetUiPrefs,
      setSessionName: setSessionName,
      buildExportFilename: buildExportFilename,
      loadBatchDatasets: loadBatchDatasets,
      appendBatchDatasets: appendBatchDatasets,
      listDemoScenarios: actions.listDemoScenarios,
      loadDemoScenario: actions.loadDemoScenario,
      openSessionModal: openSessionModal,
      closeSessionModal: closeSessionModal,
      selectSession: selectSession,
      getSessions: function () { return (state.sessions || []).slice(); },
      getAnalytics: function () { return state.activeAnalytics; },
      autoSyncSameShipCrew: autoSyncSameShipCrew,
      autoSyncCombatHits: autoSyncCombatHits,
      getDebrief: function () { return state.duelDebrief; },
      jumpToCpa: jumpToCpa,
      setAglPanelMode: setAglPanelMode,
      setMultiMode: actions.setMultiMode,
      getSquadAnalytics: function () { return state.squadAnalytics; },
      exportSessionPack: exportSessionPack,
      exportSessionUnified: exportSessionUnified,
      importSessionPackJson: importSessionPackJson,
      verifyDebriefPackage: actions.verifyDebriefPackage,
      importDebriefPackageJson: actions.importDebriefPackageJson,
      evaluateDebriefCopresence: actions.evaluateDebriefCopresence,
      verifyPackSignature: function (packObj, opts) {
        return (global.ApsilPackSignature && typeof global.ApsilPackSignature.verifyPackSignature === 'function')
          ? global.ApsilPackSignature.verifyPackSignature(packObj, opts)
          : Promise.resolve({ status: 'unverified_no_crypto', verified: false, code: 'NO_VERIFIER', kid: null, signedUtc: null });
      },
      getPackTrustState: function () { return state.activePackTrust; },
      getEngagement: function () { return state.lastEngagement; },
      setBattlelogScope: setBattlelogScope,
      selectLife: selectLife,
      getLives: getLives,
      getState: function () {
        var fs = state.model && state.model.filterStats ? state.model.filterStats : {
          repairedCount: 0, predictedCount: 0, rejectedCount: 0
        };
        var activeTrack = getActiveAutoTrack();
        return {
          loaded: Boolean(state.dataset),
          filename: state.dataset ? state.dataset.filename : null,
          sourceFormat: state.dataset ? state.dataset.sourceFormat : null,
          frameCount: state.dataset ? state.dataset.frames.length : 0,
          viewMode: state.viewMode,
          filterMode: state.filterMode,
          plane2d: state.plane2d,
          frameSelectionMode: state.frameSelectionMode,
          frameName: state.frameName,
          autoFrameTransitionCount: (activeTrack && activeTrack.transitions) ? activeTrack.transitions.length : 0,
          zMin: state.zMin,
          zMax: state.zMax,
          shipZBounds: getActiveShipZBounds(),
          colorMode: state.colorMode,
          camConvention: state.camConvention,
          cameraMode: state.cameraMode,
          trailWindowSec: state.trailWindowSec,
          shipScaleMode: state.shipScaleMode,
          sidebarTab: state.sidebarTab,
          hasPreSpawnJump: Boolean(state.model && state.model.flightBounds && state.model.flightBounds.hasPreSpawnJump),
          showVelocityVector: state.showVelocityVector,
          showCombatFx: state.showCombatFx,
          showWeaponArcs: state.showWeaponArcs,
          showFovCone: state.showFovCone,
          fovScope: state.fovScope,
          fovStyle: state.fovStyle || 'auto',
          trailScope: state.trailScope,
          ghostIntervalSec: state.ghostIntervalSec,
          rosterCompact: state.rosterCompact,
          sessionName: state.sessionName,
          sessionCount: state.sessions ? state.sessions.length : 0,
          showGVision: state.showGVision,
          showLabels3d: state.showLabels3d,
          showEventLabels: state.showEventLabels,
          showEnvironmentFx: state.showEnvironmentFx,
          trailStyle: state.trailStyle,
          showShipModels: state.showShipModels,
          showShipInteriorShell: state.showShipInteriorShell,
          shipShellMode: state.shipShellMode || 'cutaway',
          showBestLapGhost: state.showBestLapGhost,
          showFpsHeatmap: Boolean(state.showFpsHeatmap),
          floorplanLoaded: Boolean(state.floorplan),
          activeMap25dKey: state.activeMap25d ? state.activeMap25d.key : null,
          activeTrack3dKey: state.activeTrack3d ? state.activeTrack3d.key : null,
          replayPreScan: state.replayPreScan || null,
          uiMode: state.uiMode,
          cinemaMode: state.cinemaMode,
          activePreset: state.activePreset,
          lensMode: state.lensMode,
          activeLens: state.activeLens,
          leftInspectorCollapsed: Boolean(state.leftInspectorCollapsed),
          leftWidthTier: state.leftWidthTier || 'default',
          rightWidthTier: state.rightWidthTier || 'default',
          dockHeightTier: state.dockHeightTier || 'collapsed',
          hoverIndex: state.hoverIndex,
          deckSlicerVisible: Boolean(els.deckSlicerWidget && !els.deckSlicerWidget.classList.contains('hidden')),
          deckClusterCount: Array.isArray(state.deckClusters) ? state.deckClusters.length : 0,
          commandPaletteOpen: isCommandPaletteOpen(),
          viewportFramePillText: els.btnViewportFramePill ? els.btnViewportFramePill.textContent : '',
          scaleBarLabel: els.viewportScaleLabel ? els.viewportScaleLabel.textContent : '',
          hudVisible: state.hudVisible,
          theme: state.theme || 'default',
          hudFields: state.hudFields,
          showSidebar: state.showSidebar,
          showCharts: state.showCharts,
          language: state.language,
          expertMode: state.expertMode,
          experienceMode: state.experienceMode || 'watch',
          activePhaseScope: state.activePhaseScope || null,
          activeKillSplash: state.activeKillSplash || null,
          masterTimeMs: state.masterTimeMs,
          povInTimeRange: state.lastPovInTimeRange,
          highlightsCount: state.highlights.length,
          loopA: state.loopA,
          loopB: state.loopB,
          loopEnabled: state.loopEnabled,
          chartZoomEnabled: Boolean(charts && charts.loopZoomEnabled),
          activeChartTracks: (charts && Array.isArray(charts.activeTracks)) ? charts.activeTracks.slice() : [],
          headTrackerAutoDetected: Boolean(getActivePlayerTrack() && getActivePlayerTrack().headTrackerAutoDetected),
          headTrackerActive: Boolean(getActivePlayerTrack() && getActivePlayerTrack().headTrackerActive),
          aglPanelMode: state.aglPanelMode,
          hasDebrief: Boolean(state.duelDebrief),
          gloadPanelMode: state.gloadPanelMode,
          vehiclePanelMode: state.vehiclePanelMode,
          gameMode: (state.dataset && state.dataset.gameModeInfo) ? state.dataset.gameModeInfo : null,
          envSummary: (state.dataset && state.dataset.envSummary) ? state.dataset.envSummary : null,
          activeSubMode: (state.dataset && state.dataset.frames[state.currentIndex] && state.dataset.frames[state.currentIndex].actorContext) ? state.dataset.frames[state.currentIndex].actorContext.subMode : null,
          activeFloorSource: (renderer3d && renderer3d.getDiagnostics) ? renderer3d.getDiagnostics().lastFloorSource : null,
          eventFilter: state.eventFilter,
          followTarget: state.followTarget,
          playing: state.playing,
          playbackRate: state.playbackRate,
          currentIndex: state.currentIndex,
          repairedPointCount: fs.repairedCount,
          predictedPointCount: fs.predictedCount,
          rejectedPointCount: fs.rejectedCount,
          activePlayerId: state.activePlayerId,
          targetPlayerId: state.targetPlayerId,
          multiMode: state.resolvedMultiMode || 'duel',
          squadFocusCount: state.squadAnalytics ? state.squadAnalytics.focusEpisodeCount : 0,
          playerCount: state.players.length,
          battlelogScope: state.battlelogScope,
          clockSyncSource: (state.dataset && state.dataset.timeBounds) ? state.dataset.timeBounds.clockSource : null,
          activeLifeIndex: state.activeLifeIndex,
          lifeCount: (state.dataset && Array.isArray(state.dataset.lives)) ? state.dataset.lives.length : 0,
          activeActorMode: getActiveActorMode(),
          shipDb: buildShipDbDiag(),
          shipModels: buildShipModelsDiag()
        };
      },
      setViewMode: setViewMode,
      setFilterMode: setFilterMode,
      setPlane2D: setPlane2D,
      setFrame: setFrame,
      setShipZFilter: setShipZFilter,
      resetShipZFilter: resetShipZFilter,
      setColorMode: setColorMode,
      setCamConvention: setCamConvention,
      setCameraMode: setCameraMode,
      setTrailWindowSec: setTrailWindowSec,
      setShipScaleMode: setShipScaleMode,
      setSidebarTab: setSidebarTab,
      resolveActiveLens: resolveActiveLens,
      setLensMode: setLensMode,
      setLeftInspectorCollapsed: setLeftInspectorCollapsed,
      setLeftWidthTier: setLeftWidthTier,
      setRightWidthTier: setRightWidthTier,
      setDockHeightTier: setDockHeightTier,
      smartJumpChapterLapLife: smartJumpChapterLapLife,
      setHoverIndex: function (idx) {
        var next = (typeof idx === 'number' && isFinite(idx) && idx >= 0) ? Math.floor(idx) : null;
        state.hoverIndex = next;
        if (charts && charts.setHoverIndex) charts.setHoverIndex(next, false);
        if (state.viewMode === '2d') {
          if (renderer3d) renderer3d.hoverIndex = next;
          if (renderer2d && renderer2d.setHoverIndex) renderer2d.setHoverIndex(next);
        } else {
          if (renderer2d) renderer2d.hoverIndex = next;
          if (renderer3d && renderer3d.setHoverIndex) renderer3d.setHoverIndex(next);
        }
      },
      openCommandPalette: openCommandPalette,
      closeCommandPalette: closeCommandPalette,
      toggleCommandPalette: toggleCommandPalette,
      executeCommandById: executeCommandById,
      getCommandPaletteIds: function () { return getCommandCatalog().map(function (c) { return c.id; }); },
      setShowVelocityVector: setShowVelocityVector,
      setShowCombatFx: setShowCombatFx,
      setShowWeaponArcs: setShowWeaponArcs,
      setShowFovCone: setShowFovCone,
      setFovScope: setFovScope,
      setShowGVision: setShowGVision,
      setShowLabels3d: setShowLabels3d,
      setUiMode: setUiMode,
      toggleCinemaMode: toggleCinemaMode,
      setPreset: setPreset,
      setHudFieldVisibility: setHudFieldVisibility,
      setPanelVisibility: setPanelVisibility,
      setPlayerHeadTracker: setPlayerHeadTracker,
      setLoopRange: setLoopRange,
      toggleChartLoopZoom: toggleChartLoopZoom,
      setActiveChartTracks: setActiveChartTracks,
      jumpHighlight: jumpHighlight,
      getHighlights: function () { return state.highlights.slice(); },
      setGLoadPanelMode: setGLoadPanelMode,
      setVehiclePanelMode: setVehiclePanelMode,
      setEventFilter: setEventFilter,
      setFollowTarget: setFollowTarget,
      fitCamera: fitCamera,
      setPlaybackRate: setPlaybackRate,
      setPlaybackSpeed: setPlaybackRate,
      play: play,
      pause: pause,
      togglePlay: togglePlay,
      seek: seek,
      stepPlaybackMs: stepPlaybackMs,
      getDiagnostics: function () {
        var evNoPos = 0;
        if (state.dataset && state.model) {
          for (var i = 0; i < state.model.eventMarkers.length; i++) {
            if (!state.model.eventMarkers[i].exact) evNoPos++;
          }
        }
        var fs = state.model && state.model.filterStats ? state.model.filterStats : {
          repairedCount: 0, predictedCount: 0, rejectedCount: 0
        };
        var activeTrack = getActiveAutoTrack();
        return {
          loaded: Boolean(state.dataset),
          filename: state.dataset ? state.dataset.filename : null,
          sourceFormat: state.dataset ? state.dataset.sourceFormat : null,
          frameCount: state.dataset ? state.dataset.frames.length : 0,
          parseErrors: state.dataset ? state.dataset.parseErrors.length : 0,
          frameCounts: state.dataset ? state.dataset.frameCounts : { PLANET_FIXED: 0, SOLAR_SYSTEM: 0, SHIP_LOCAL: 0 },
          cleanFrameCounts: state.dataset && state.dataset.cleanFrameCounts ? state.dataset.cleanFrameCounts : { PLANET_FIXED: 0, SOLAR_SYSTEM: 0, SHIP_LOCAL: 0 },
          frameSelectionMode: state.frameSelectionMode,
          activeFrame: state.frameName,
          hasShipLocalCamBasis: Boolean(state.model && state.model.shipLocalCamBasis),
          autoFrameTransitions: (activeTrack && activeTrack.transitions) ? activeTrack.transitions.slice() : [],
          viewMode: state.viewMode,
          filterMode: state.filterMode,
          plane2d: state.plane2d,
          colorMode: state.colorMode,
          camConvention: state.camConvention,
          cameraMode: state.cameraMode,
          trailWindowSec: state.trailWindowSec,
          shipScaleMode: state.shipScaleMode,
          sidebarTab: state.sidebarTab,
          hasPreSpawnJump: Boolean(state.model && state.model.flightBounds && state.model.flightBounds.hasPreSpawnJump),
          flightBounds: state.model ? state.model.flightBounds : null,
          playbackRate: state.playbackRate,
          playing: state.playing,
          currentIndex: state.currentIndex,
          validPointCount: state.model ? state.model.bounds.validPointCount : 0,
          repairedPointCount: fs.repairedCount,
          predictedPointCount: fs.predictedCount,
          rejectedPointCount: fs.rejectedCount,
          lookSummary: state.dataset && state.dataset.lookSummary ? state.dataset.lookSummary : null,
          bounds: state.model ? state.model.bounds : null,
          shipZBounds: getActiveShipZBounds(),
          rawShipZBounds: state.dataset && state.dataset.rawShipZBounds ? state.dataset.rawShipZBounds : null,
          segmentCount: state.model ? state.model.segmentCount : 0,
          edgeCount: state.model ? state.model.edgeCount : 0,
          isDefaultBounds: state.model ? state.model.bounds.isDefaultBounds : true,
          eventCount: state.dataset ? state.dataset.eventsIndex.length : 0,
          combatEventCount: state.dataset && state.dataset.combatEventsIndex ? state.dataset.combatEventsIndex.length : 0,
          combatStats: state.dataset && state.dataset.combatStats ? state.dataset.combatStats : null,
          eventsWithoutExactPosCount: evNoPos,
          activePlayerId: state.activePlayerId,
          targetPlayerId: state.targetPlayerId,
          multiMode: state.resolvedMultiMode || 'duel',
          squadFocusCount: state.squadAnalytics ? state.squadAnalytics.focusEpisodeCount : 0,
          playerCount: state.players.length,
          battlelogScope: state.battlelogScope,
          clockSyncSource: (state.dataset && state.dataset.timeBounds) ? state.dataset.timeBounds.clockSource : null,
          engagement: state.lastEngagement,
          activeLifeIndex: state.activeLifeIndex,
          lifeCount: (state.dataset && Array.isArray(state.dataset.lives)) ? state.dataset.lives.length : 0,
          activeActorMode: getActiveActorMode(),
          defaultPackReady: Boolean(state.defaultPackReady),
          customSlotLoaded: Boolean(state.customSlotLoaded),
          packChoiceModalOpen: Boolean(els.packChoiceModal && !els.packChoiceModal.classList.contains('hidden')),
          shipDb: buildShipDbDiag(),
          shipModels: buildShipModelsDiag(),
          physicsValidation: state.physicsValidation ? {
            overspeedCount: state.physicsValidation.overspeedCount,
            overaccelCount: state.physicsValidation.overaccelCount,
            overrateCount: state.physicsValidation.overrateCount,
            peakPitchPct: state.physicsValidation.peakPitchPct,
            peakYawPct: state.physicsValidation.peakYawPct,
            peakRollPct: state.physicsValidation.peakRollPct
          } : null,
          raceTelemetry: state.raceTelemetry ? {
            isRaceMode: state.raceTelemetry.isRaceMode,
            hasCircuitLaps: state.raceTelemetry.hasCircuitLaps,
            completedLapCount: state.raceTelemetry.completedLapCount,
            bestLapIndex: state.raceTelemetry.bestLapIndex,
            totalDistM: state.raceTelemetry.totalDistM,
            customGatesActive: Boolean(state.raceTelemetry.customGatesActive),
            track3dActive: Boolean(state.raceTelemetry.track3dActive),
            track3dKey: state.raceTelemetry.track3dKey || null,
            track3dName: state.raceTelemetry.track3dName || null,
            totalGateCuts: state.raceTelemetry.totalGateCuts || 0,
            gateCount: Array.isArray(state.raceTelemetry.gates) ? state.raceTelemetry.gates.length : 0,
            lapProfileCount: Array.isArray(state.raceTelemetry.lapProfiles) ? state.raceTelemetry.lapProfiles.length : 0,
            sectorFracs: Array.isArray(state.raceTelemetry.sectorFracs) ? state.raceTelemetry.sectorFracs.slice() : []
          } : null,
          customRaceGates: getCustomRaceGates ? getCustomRaceGates() : null,
          showWeaponArcs: state.showWeaponArcs,
          showFovCone: state.showFovCone,
          fovScope: state.fovScope,
          fovStyle: state.fovStyle || 'auto',
          trailScope: state.trailScope,
          ghostIntervalSec: state.ghostIntervalSec,
          rosterCompact: state.rosterCompact,
          sessionName: state.sessionName,
          sessionCount: state.sessions ? state.sessions.length : 0,
          showGVision: state.showGVision,
          showLabels3d: state.showLabels3d,
          showEventLabels: state.showEventLabels,
          showEnvironmentFx: state.showEnvironmentFx,
          trailStyle: state.trailStyle,
          showShipModels: state.showShipModels,
          showShipInteriorShell: state.showShipInteriorShell,
          shipShellMode: state.shipShellMode || 'cutaway',
          showBestLapGhost: state.showBestLapGhost,
          showFpsHeatmap: Boolean(state.showFpsHeatmap),
          floorplanLoaded: Boolean(state.floorplan),
          activeMap25dKey: state.activeMap25d ? state.activeMap25d.key : null,
          activeTrack3dKey: state.activeTrack3d ? state.activeTrack3d.key : null,
          replayPreScan: state.replayPreScan || null,
          uiMode: state.uiMode,
          cinemaMode: state.cinemaMode,
          activePreset: state.activePreset,
          lensMode: state.lensMode,
          activeLens: state.activeLens,
          leftInspectorCollapsed: Boolean(state.leftInspectorCollapsed),
          leftWidthTier: state.leftWidthTier || 'default',
          rightWidthTier: state.rightWidthTier || 'default',
          dockHeightTier: state.dockHeightTier || 'collapsed',
          hoverIndex: state.hoverIndex,
          deckSlicerVisible: Boolean(els.deckSlicerWidget && !els.deckSlicerWidget.classList.contains('hidden')),
          deckClusterCount: Array.isArray(state.deckClusters) ? state.deckClusters.length : 0,
          commandPaletteOpen: isCommandPaletteOpen(),
          viewportFramePillText: els.btnViewportFramePill ? els.btnViewportFramePill.textContent : '',
          scaleBarLabel: els.viewportScaleLabel ? els.viewportScaleLabel.textContent : '',
          hudVisible: state.hudVisible,
          theme: state.theme || 'default',
          hudFields: state.hudFields,
          showSidebar: state.showSidebar,
          showCharts: state.showCharts,
          language: state.language,
          expertMode: state.expertMode,
          experienceMode: state.experienceMode || 'watch',
          activePhaseScope: state.activePhaseScope || null,
          activeKillSplash: state.activeKillSplash || null,
          masterTimeMs: state.masterTimeMs,
          povInTimeRange: state.lastPovInTimeRange,
          highlightsCount: state.highlights.length,
          loopA: state.loopA,
          loopB: state.loopB,
          loopEnabled: state.loopEnabled,
          chartZoomEnabled: Boolean(charts && charts.loopZoomEnabled),
          activeChartTracks: (charts && Array.isArray(charts.activeTracks)) ? charts.activeTracks.slice() : [],
          headTrackerAutoDetected: Boolean(getActivePlayerTrack() && getActivePlayerTrack().headTrackerAutoDetected),
          headTrackerActive: Boolean(getActivePlayerTrack() && getActivePlayerTrack().headTrackerActive),
          aglPanelMode: state.aglPanelMode,
          hasDebrief: Boolean(state.duelDebrief),
          gloadPanelMode: state.gloadPanelMode,
          vehiclePanelMode: state.vehiclePanelMode,
          gameMode: (state.dataset && state.dataset.gameModeInfo) ? state.dataset.gameModeInfo : null,
          envSummary: (state.dataset && state.dataset.envSummary) ? state.dataset.envSummary : null,
          activeSubMode: (state.dataset && state.dataset.frames[state.currentIndex] && state.dataset.frames[state.currentIndex].actorContext) ? state.dataset.frames[state.currentIndex].actorContext.subMode : null,
          activeFloorSource: (renderer3d && renderer3d.getDiagnostics) ? renderer3d.getDiagnostics().lastFloorSource : null,
          timelineBookmarks: actions.getTimelineBookmarkDiagnostics ? actions.getTimelineBookmarkDiagnostics() : { count: (Array.isArray(state.bookmarks) ? state.bookmarks.length : 0), clusters: 0, hitRegions: 0 },
          webgl3d: renderer3d.getDiagnostics(),
          renderer2d: renderer2d.getDiagnostics(),
          charts: charts.getDiagnostics(),
          video: actions.getVideoDiagnostics ? actions.getVideoDiagnostics() : null,
          telestrator: actions.getTelestratorState ? actions.getTelestratorState() : null,
          hudPopulated: Boolean(els.hudContent && els.hudContent.textContent.trim().length > 0),
          errors: runtimeErrors.slice()
        };
      }
    };
    global.ApsilReplayViewer = global.ScReplayViewer;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
})(window);
