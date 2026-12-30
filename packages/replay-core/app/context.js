(function (global) {
  'use strict';

  var A = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});

  var PLAYER_COLORS = ['#38bdf8', '#22c55e', '#f59e0b', '#a78bfa', '#2dd4bf', '#fb7185'];
  var LANG_KEY = 'apsil_viewer_lang';
  var EXPERT_KEY = 'apsil_viewer_expert';

  function normalizeTeam(t) {
    return (t === 'ally' || t === 'enemy' || t === 'neutral') ? t : 'neutral';
  }

  function sanitizeBookmark(bm) {
    if (!bm || typeof bm !== 'object') return null;
    var fi = Number(bm.frameIndex);
    var safeFi = (isFinite(fi) && fi >= 0) ? Math.floor(fi) : 0;
    var rt = Number(bm.relTimeSec);
    var safeRt = (isFinite(rt) && rt >= 0) ? rt : 0;
    var rawId = (bm.id !== undefined && bm.id !== null) ? String(bm.id) : ('bm_' + safeFi);
    var safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || ('bm_' + safeFi);
    var safeLabel = (bm.label !== undefined && bm.label !== null) ? String(bm.label).slice(0, 120) : 'Bookmark';
    var safeNote = (typeof bm.note === 'string' && bm.note.trim()) ? bm.note.trim().slice(0, 300) : null;
    var efi = (bm.endFrameIndex !== undefined && bm.endFrameIndex !== null) ? Number(bm.endFrameIndex) : null;
    var safeEndFi = (efi !== null && isFinite(efi) && efi > safeFi) ? Math.floor(efi) : null;
    var rawTEnd = (bm.tEndSec !== undefined && bm.tEndSec !== null) ? Number(bm.tEndSec) : ((bm.t_end !== undefined && bm.t_end !== null) ? Number(bm.t_end) : null);
    var safeTEnd = (rawTEnd !== null && isFinite(rawTEnd) && rawTEnd > safeRt) ? rawTEnd : null;
    var safePov = (typeof bm.povPlayerId === 'string' && bm.povPlayerId.trim())
      ? bm.povPlayerId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)
      : null;
    var anns = [];
    if (Array.isArray(bm.annotations_2d)) {
      var sanAnn = A.sanitizeAnnotation2d;
      for (var ai = 0; ai < bm.annotations_2d.length; ai++) {
        var rawA = bm.annotations_2d[ai];
        var cleanA = typeof sanAnn === 'function' ? sanAnn(rawA) : null;
        if (!cleanA && rawA && typeof rawA === 'object' && (rawA.type === 'arrow' || rawA.type === 'circle' || rawA.type === 'note') && isFinite(Number(rawA.x)) && isFinite(Number(rawA.y))) {
          var cUp = String(rawA.color || '').toUpperCase();
          var safeCol = (cUp === '#56B4E9' || cUp === '#D55E00') ? cUp : '#F59E0B';
          cleanA = {
            id: String(rawA.id || ('an_' + ai)).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || ('an_' + ai),
            type: rawA.type,
            color: safeCol,
            x: Number(rawA.x),
            y: Number(rawA.y),
            frameName: (typeof rawA.frameName === 'string' && rawA.frameName.trim()) ? rawA.frameName.trim().slice(0, 32) : null
          };
          if (rawA.type === 'arrow' && isFinite(Number(rawA.x2)) && isFinite(Number(rawA.y2))) {
            cleanA.x2 = Number(rawA.x2);
            cleanA.y2 = Number(rawA.y2);
          } else if (rawA.type === 'circle' && isFinite(Number(rawA.r)) && Number(rawA.r) > 0) {
            cleanA.r = Number(rawA.r);
          } else if (rawA.type === 'note' && typeof rawA.text === 'string' && rawA.text.trim()) {
            cleanA.text = rawA.text.trim().slice(0, 120);
          } else {
            cleanA = null;
          }
        }
        if (cleanA) anns.push(cleanA);
      }
    }
    var out = {
      id: safeId,
      frameIndex: safeFi,
      relTimeSec: safeRt,
      label: safeLabel
    };
    if (safeEndFi !== null) out.endFrameIndex = safeEndFi;
    if (safeTEnd !== null) {
      out.tEndSec = safeTEnd;
      out.t_end = safeTEnd;
    }
    if (safeNote) out.note = safeNote;
    if (safePov) out.povPlayerId = safePov;
    if (anns.length) out.annotations_2d = anns;
    return out;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtNum(v, dec) {
    if (typeof v !== 'number' || !isFinite(v)) return '--';
    return v.toFixed(dec !== undefined ? dec : 1);
  }

  function fmtVec(v, dec) {
    if (!v) return '--';
    var d = dec !== undefined ? dec : 1;
    return fmtNum(v.x, d) + ', ' + fmtNum(v.y, d) + ', ' + fmtNum(v.z, d);
  }

  function fmtClock(sec) {
    if (typeof sec !== 'number' || !isFinite(sec) || sec < 0) sec = 0;
    var m = Math.floor(sec / 60);
    var s = sec - m * 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }

  function clampPctInt(pct) {
    var v = (typeof pct === 'number' && isFinite(pct)) ? Math.round(pct) : 0;
    if (v < 0) return 0;
    if (v > 100) return 100;
    return v;
  }

  function setPctClass(el, prefix, pct) {
    if (!el || !el.classList) return;
    var prev = el.getAttribute('data-' + prefix + '-cls');
    if (prev) el.classList.remove(prev);
    var next = prefix + clampPctInt(pct);
    el.classList.add(next);
    el.setAttribute('data-' + prefix + '-cls', next);
  }

  function tickToneClass(hex) {
    var h = String(hex || '').toLowerCase();
    if (h === '#ef4444' || h === '#f43f5e' || h === '#dc2626' || h === '#be123c') return 'tick-tone--critical';
    if (h === '#fb7185') return 'tick-tone--missile';
    if (h === '#f59e0b' || h === '#fbbf24' || h === '#fde68a' || h === '#fde047' || h === '#f2a93b' || h === '#2dd4bf') return 'tick-tone--warn';
    if (h === '#22c55e' || h === '#34d399' || h === '#4ade80') return 'tick-tone--ok';
    if (h === '#a78bfa' || h === '#b794f4' || h === '#c084fc') return 'tick-tone--purple';
    if (h === '#e87a24' || h === '#f97316' || h === '#fb923c') return 'tick-tone--accent';
    if (h === '#7cc4fa') return 'tick-tone--shield';
    if (h === '#94a3b8') return 'tick-tone--stale';
    return 'tick-tone--info';
  }

  function isSupportedSessionSchema(s) {
    return s === 'apsil_session/1';
  }

  function isSupportedShipModelsJson(txt) {
    return txt.indexOf('apsil_shipmodels') >= 0;
  }

  function isSupportedShipDbJson(txt) {
    return txt.indexOf('apsil_shipdb') >= 0;
  }

  function isSupportedUnifiedPackJson(txt) {
    return txt.indexOf('apsil_unified_pack/1') >= 0;
  }

  function isGzipBuffer(buf) {
    if (!buf) return false;
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    return u8.length >= 2 && u8[0] === 0x1F && u8[1] === 0x8B;
  }

  function decodeMaybeGzipText(buf, maxBytes) {
    var limit = (typeof maxBytes === 'number' && maxBytes > 0) ? maxBytes : (64 * 1024 * 1024);
    var u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (!isGzipBuffer(u8)) {
      return Promise.resolve(new TextDecoder('utf-8').decode(u8));
    }
    if (typeof DecompressionStream !== 'function') {
      return Promise.reject(new Error('Gzip decompression is not supported in this browser.'));
    }
    var reader;
    if (typeof Blob === 'function' && Blob.prototype && typeof Blob.prototype.stream === 'function') {
      reader = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    } else {
      var ds = new DecompressionStream('gzip');
      var writer = ds.writable.getWriter();
      writer.write(u8).catch(function () {});
      writer.close().catch(function () {});
      reader = ds.readable.getReader();
    }
    var chunks = [];
    var total = 0;
    function pump() {
      return reader.read().then(function (res) {
        if (res.done) {
          var merged = new Uint8Array(total);
          var offset = 0;
          for (var i = 0; i < chunks.length; i++) {
            merged.set(chunks[i], offset);
            offset += chunks[i].length;
          }
          return new TextDecoder('utf-8').decode(merged);
        }
        var part = res.value;
        total += part.length;
        if (total > limit) {
          try { reader.cancel(); } catch (e) {}
          throw new Error('Decompressed Data Pack exceeds 64 MiB safety limit.');
        }
        chunks.push(part);
        return pump();
      });
    }
    return pump();
  }

  function decodeBase64ToUint8(b64) {
    var clean = String(b64 || '').replace(/\s+/g, '');
    if (!clean.length || (clean.length % 4) !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) {
      throw new Error('Invalid base64 encoding or length.');
    }
    var bin = window.atob(clean);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i) & 0xFF;
    }
    return out;
  }

  function decodeGzipBase64Json(b64) {
    if (!b64 || typeof b64 !== 'string') {
      return Promise.reject(new Error('Empty base64 Data Pack payload.'));
    }
    var bytes;
    try {
      bytes = decodeBase64ToUint8(b64);
    } catch (err) {
      return Promise.reject(new Error('Invalid base64 Data Pack payload.'));
    }
    return decodeMaybeGzipText(bytes).then(function (txt) {
      var clean = txt && txt.charCodeAt(0) === 0xFEFF ? txt.slice(1) : txt;
      return JSON.parse(clean);
    });
  }

  function isReplayBinFilename(name) {
    return /\.apreplay$/i.test(name || '');
  }

  function fmtCompactHp(v) {
    if (typeof v !== 'number' || !isFinite(v)) return '--';
    if (Math.abs(v) >= 1000) return (v / 1000).toFixed(1) + 'k';
    return Math.round(v).toString();
  }

  function findPlayerName(ds) {
    if (ds && ds.frames) {
      for (var i = 0; i < ds.frames.length; i++) {
        var idn = ds.frames[i].identity;
        if (idn && idn.player_name) return String(idn.player_name);
      }
    }
    return (ds && ds.filename) ? ds.filename.replace(/\.(jsonl|apreplay|txt)$/i, '') : 'Player';
  }

  function detectDefaultLanguage() {
    try {
      var saved = window.localStorage.getItem(LANG_KEY);
      if (saved === 'fr' || saved === 'en') return saved;
    } catch (e) {}
    var navLang = String(
      navigator.language ||
      (Array.isArray(navigator.languages) && navigator.languages.length ? navigator.languages[0] : '') ||
      navigator.userLanguage ||
      'en'
    ).toLowerCase();
    return navLang.indexOf('fr') === 0 ? 'fr' : 'en';
  }

  function formatShardShort(shardId) {
    if (!shardId) return '';
    var s = String(shardId);
    var m = s.match(/(?:pub_)?([a-z]{2,4}\d[a-z]?)_.*_(\d{2,4})$/i);
    if (m) return m[1].toUpperCase() + ' #' + m[2];
    return s.length > 22 ? (s.slice(0, 18) + '…') : s;
  }

  function findNearestFrameIndexForMasterTime(track, masterMs) {
    var ds = track && track.dataset;
    if (!ds || !ds.frames || !ds.frames.length) return 0;
    var frames = ds.frames;
    var off = (track && isFinite(track.timeOffsetMs)) ? track.timeOffsetMs : 0;
    var clk = (track && isFinite(track.clockShiftMs)) ? track.clockShiftMs : 0;
    var localMs = masterMs - (off + clk);
    var lo = 0, hi = frames.length - 1;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (frames[mid].syncTimeMs < localMs) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(frames[lo - 1].syncTimeMs - localMs) <= Math.abs(frames[lo].syncTimeMs - localMs)) {
      return lo - 1;
    }
    return lo;
  }

  var runtimeErrors = [];
  window.addEventListener('error', function (e) {
    runtimeErrors.push(e && e.message ? e.message : 'Unknown window error');
  });
  window.addEventListener('unhandledrejection', function (e) {
    runtimeErrors.push(e && e.reason ? String(e.reason) : 'Unhandled promise rejection');
  });

  function collectElements() {
    return {
      appShell: document.getElementById('appShell'),
      hudInspector: document.getElementById('hudInspector'),
      btnLeftWidthCycle: document.getElementById('btnLeftWidthCycle'),
      btnCollapseLeftInspector: document.getElementById('btnCollapseLeftInspector'),
      leftExpandRail: document.getElementById('leftExpandRail'),
      btnExpandLeftInspector: document.getElementById('btnExpandLeftInspector'),
      btnRightWidthCycle: document.getElementById('btnRightWidthCycle'),
      btnRightCollapse: document.getElementById('btnRightCollapse'),
      rightExpandRail: document.getElementById('rightExpandRail'),
      btnExpandRightSidebar: document.getElementById('btnExpandRightSidebar'),
      dockTierGroup: document.getElementById('dockTierGroup'),
      deckSlicerWidget: document.getElementById('deckSlicerWidget'),
      deckSlicerCount: document.getElementById('deckSlicerCount'),
      btnDeckAll: document.getElementById('btnDeckAll'),
      deckSlicerLevels: document.getElementById('deckSlicerLevels'),
      btnDeckZRange: document.getElementById('btnDeckZRange'),
      btnDeckShellToggle: document.getElementById('btnDeckShellToggle'),
      viewportScaleBar: document.getElementById('viewportScaleBar'),
      viewportScaleCanvas: document.getElementById('viewportScaleCanvas'),
      viewportScaleLabel: document.getElementById('viewportScaleLabel'),
      btnViewportFramePill: document.getElementById('btnViewportFramePill'),
      transitRoute: document.getElementById('transitRoute'),
      transitDuration: document.getElementById('transitDuration'),
      btnCmdPalette: document.getElementById('btnCmdPalette'),
      commandPalette: document.getElementById('commandPalette'),
      cmdPaletteInput: document.getElementById('cmdPaletteInput'),
      cmdPaletteList: document.getElementById('cmdPaletteList'),
      cmdPaletteEmpty: document.getElementById('cmdPaletteEmpty'),
      crumbSession: document.getElementById('crumbSession'),
      crumbSepChapter: document.getElementById('crumbSepChapter'),
      crumbChapter: document.getElementById('crumbChapter'),
      crumbSepLife: document.getElementById('crumbSepLife'),
      crumbLife: document.getElementById('crumbLife'),
      crumbFrame: document.getElementById('crumbFrame'),
      sessionSwitcherPopover: document.getElementById('sessionSwitcherPopover'),
      sessionSwitcherTitle: document.getElementById('sessionSwitcherTitle'),
      sessionSwitcherCount: document.getElementById('sessionSwitcherCount'),
      sessionSwitcherDedup: document.getElementById('sessionSwitcherDedup'),
      sessionSwitcherList: document.getElementById('sessionSwitcherList'),
      btnSwitcherOpenModal: document.getElementById('btnSwitcherOpenModal'),
      btnSwitcherImport: document.getElementById('btnSwitcherImport'),
      btnSwitcherOpenFolder: document.getElementById('btnSwitcherOpenFolder'),
      btnSwitcherAddPlayer: document.getElementById('btnSwitcherAddPlayer'),
      folderInput: document.getElementById('folderInput'),
      videoFileInput: document.getElementById('videoFileInput'),
      viewportContainer: document.getElementById('viewportContainer'),
      viewportStage: document.getElementById('viewportStage'),
      spatialViewportPane: document.getElementById('spatialViewportPane'),
      videoPane: document.getElementById('videoPane'),
      localVideoPlayer: document.getElementById('localVideoPlayer'),
      videoLocalBadge: document.getElementById('videoLocalBadge'),
      videoTrackSelect: document.getElementById('videoTrackSelect'),
      videoClipSelect: document.getElementById('videoClipSelect'),
      btnVideoAddClip: document.getElementById('btnVideoAddClip'),
      btnVideoPin: document.getElementById('btnVideoPin'),
      videoPipControls: document.getElementById('videoPipControls'),
      btnVideoCrop: document.getElementById('btnVideoCrop'),
      btnVideoHudToggle: document.getElementById('btnVideoHudToggle'),
      btnVideoEco: document.getElementById('btnVideoEco'),
      btnVideoMute: document.getElementById('btnVideoMute'),
      btnVideoSyncToggle: document.getElementById('btnVideoSyncToggle'),
      vidEcoPill: document.getElementById('vidEcoPill'),
      btnVideoOptionsMenu: document.getElementById('btnVideoOptionsMenu'),
      videoOptionsPopover: document.getElementById('videoOptionsPopover'),
      videoSplitRatioGroup: document.getElementById('videoSplitRatioGroup'),
      btnVideoDetach: document.getElementById('btnVideoDetach'),
      videoHudOverlay: document.getElementById('videoHudOverlay'),
      videoStatusOverlay: document.getElementById('videoStatusOverlay'),
      videoSyncLoadingOverlay: document.getElementById('videoSyncLoadingOverlay'),
      videoSyncLoadingTitle: document.getElementById('videoSyncLoadingTitle'),
      videoSyncLoadingSub: document.getElementById('videoSyncLoadingSub'),
      videoSyncLoadingProgress: document.getElementById('videoSyncLoadingProgress'),
      btnVideoSyncLoadingSkip: document.getElementById('btnVideoSyncLoadingSkip'),
      videoSyncBar: document.getElementById('videoSyncBar'),
      videoSyncBadge: document.getElementById('videoSyncBadge'),
      videoSyncEventBtns: document.getElementById('videoSyncEventBtns'),
      videoSyncScrub: document.getElementById('videoSyncScrub'),
      videoSyncClockReadout: document.getElementById('videoSyncClockReadout'),
      btnVideoAlignHere: document.getElementById('btnVideoAlignHere'),
      videoOffsetMsInput: document.getElementById('videoOffsetMsInput'),
      videoOffsetReadout: document.getElementById('videoOffsetReadout'),
      videoDiagReadout: document.getElementById('videoDiagReadout'),
      btnVideoSyncDone: document.getElementById('btnVideoSyncDone'),
      btnVideoSaveSync: document.getElementById('btnVideoSaveSync'),
      autoSyncProbeVideo: document.getElementById('autoSyncProbeVideo'),
      btnVideoAutoSync: document.getElementById('btnVideoAutoSync'),
      btnVideoAutoSyncExpand: document.getElementById('btnVideoAutoSyncExpand'),
      btnVideoAutoSyncCancel: document.getElementById('btnVideoAutoSyncCancel'),
      videoAutoSyncStatus: document.getElementById('videoAutoSyncStatus'),
      btnDropOpenFolder: document.getElementById('btnDropOpenFolder'),
      btnDropDemo1v1: document.getElementById('btnDropDemo1v1'),
      btnDropDemo3v2: document.getElementById('btnDropDemo3v2'),
      videoPopoutPill: document.getElementById('videoPopoutPill'),
      btnVideoReturnPopout: document.getElementById('btnVideoReturnPopout'),
      missingVideoBanner: document.getElementById('missingVideoBanner'),
      btnAttachVideoQuick: document.getElementById('btnAttachVideoQuick'),
      btnTelestratorToggle: document.getElementById('btnTelestratorToggle'),
      telestratorCanvas: document.getElementById('telestratorCanvas'),
      telestratorBar: document.getElementById('telestratorBar'),
      btnTeleDrawOn: document.getElementById('btnTeleDrawOn'),
      telestratorNoteInput: document.getElementById('telestratorNoteInput'),
      btnTeleUndo: document.getElementById('btnTeleUndo'),
      btnTeleClear: document.getElementById('btnTeleClear'),
      btnRosterFilterVideo: document.getElementById('btnRosterFilterVideo'),
      btnClearLoop: document.getElementById('btnClearLoop'),
      lensBar: document.getElementById('lensBar'),
      btnLensAuto: document.getElementById('btnLensAuto'),
      lensTransitionPill: document.getElementById('lensTransitionPill'),
      btnDataPackPill: document.getElementById('btnDataPackPill'),
      dataPackPillLabel: document.getElementById('dataPackPillLabel'),
      dataPackPopover: document.getElementById('dataPackPopover'),
      dpDiagStatus: document.getElementById('dpDiagStatus'),
      dpDiagModelSrc: document.getElementById('dpDiagModelSrc'),
      dpDiagPhysics: document.getElementById('dpDiagPhysics'),
      dpDiagCounts: document.getElementById('dpDiagCounts'),
      dpDiagSignature: document.getElementById('dpDiagSignature'),
      topClockReadout: document.getElementById('topClockReadout'),
      topRatePill: document.getElementById('topRatePill'),
      camPillBar: document.getElementById('camPillBar'),
      planePillBar: document.getElementById('planePillBar'),
      puSidebarSection: document.getElementById('puSidebarSection'),
      puSidebarCountBadge: document.getElementById('puSidebarCountBadge'),
      puSidebarList: document.getElementById('puSidebarList'),
      eventSidebar: document.getElementById('eventSidebar'),
      chartsContainer: document.getElementById('chartsContainer'),
      chartsTrackBar: document.getElementById('chartsTrackBar'),
      btnChartTracksAuto: document.getElementById('btnChartTracksAuto'),
      btnChartLoopZoom: document.getElementById('btnChartLoopZoom'),
      chartZoomBadge: document.getElementById('chartZoomBadge'),
      chartsStack: document.getElementById('chartsStack'),
      fileInput: document.getElementById('fileInput'),
      addPlayerInput: document.getElementById('addPlayerInput'),
      btnExportSession: document.getElementById('btnExportSession'),
      sessionSelect: document.getElementById('sessionSelect'),
      btnOpenSessionModal: document.getElementById('btnOpenSessionModal'),
      btnFollowQuick: document.getElementById('btnFollowQuick'),
      btnRecenterQuick: document.getElementById('btnRecenterQuick'),
      unifiedPackInput: document.getElementById('unifiedPackInput'),
      chkPackMergeMode: document.getElementById('chkPackMergeMode'),
      btnClearPack: document.getElementById('btnClearPack'),
      map25dSelect: document.getElementById('map25dSelect'),
      track3dSelect: document.getElementById('track3dSelect'),
      btnOpenPackChoice: document.getElementById('btnOpenPackChoice'),
      btnLoadOptinPackPopover: document.getElementById('btnLoadOptinPackPopover'),
      linkDownloadPackPopover: document.getElementById('linkDownloadPackPopover'),
      packChoiceModal: document.getElementById('packChoiceModal'),
      btnPackChoiceClose: document.getElementById('btnPackChoiceClose'),
      btnPackChoosePublic: document.getElementById('btnPackChoosePublic'),
      btnPackChooseOptin: document.getElementById('btnPackChooseOptin'),
      linkPackDownloadOffline: document.getElementById('linkPackDownloadOffline'),
      packChoiceOptinStatus: document.getElementById('packChoiceOptinStatus'),
      btnPackChooseLocal: document.getElementById('btnPackChooseLocal'),
      linkPackFormatDocs: document.getElementById('linkPackFormatDocs'),
      packLoadBanner: document.getElementById('packLoadBanner'),
      packLoadLabel: document.getElementById('packLoadLabel'),
      packLoadPct: document.getElementById('packLoadPct'),
      packLoadProgress: document.getElementById('packLoadProgress'),
      packLoadFill: document.getElementById('packLoadFill'),
      shipDbBadge: document.getElementById('shipDbBadge'),
      floorplanInput: document.getElementById('floorplanInput'),
      btnClearFloorplan: document.getElementById('btnClearFloorplan'),
      floorplanBadge: document.getElementById('floorplanBadge'),
      shipModelsModeSelect: document.getElementById('shipModelsModeSelect'),
      shipStylePresetSelect: document.getElementById('shipStylePresetSelect'),
      shipSignatureFinishSelect: document.getElementById('shipSignatureFinishSelect'),
      shipFinishRow: document.getElementById('shipFinishRow'),
      shipModelsBadge: document.getElementById('shipModelsBadge'),
      fileMetaBadge: document.getElementById('fileMetaBadge'),
      btnView3d: document.getElementById('btnView3d'),
      btnView2d: document.getElementById('btnView2d'),
      btnFilterFiltered: document.getElementById('btnFilterFiltered'),
      btnFilterRaw: document.getElementById('btnFilterRaw'),
      filterStatsBadge: document.getElementById('filterStatsBadge'),
      planeWrap: document.getElementById('planeWrap'),
      planeSelect: document.getElementById('planeSelect'),
      frameSelect: document.getElementById('frameSelect'),
      autoFramePill: document.getElementById('autoFramePill'),
      zFilterGroup: document.getElementById('zFilterGroup'),
      zMinInput: document.getElementById('zMinInput'),
      zMaxInput: document.getElementById('zMaxInput'),
      zMinRange: document.getElementById('zMinRange'),
      zMaxRange: document.getElementById('zMaxRange'),
      zFilterReset: document.getElementById('zFilterReset'),
      colorModeSelect: document.getElementById('colorModeSelect'),
      camConvSelect: document.getElementById('camConvSelect'),
      camModeSelect: document.getElementById('camModeSelect'),
      presetSelect: document.getElementById('presetSelect'),
      btnDisplayMenu: document.getElementById('btnDisplayMenu'),
      displayPopover: document.getElementById('displayPopover'),
      btnHudMenu: document.getElementById('btnHudMenu'),
      hudPopover: document.getElementById('hudPopover'),
      perfGuardPill: document.getElementById('perfGuardPill'),
      btnCinemaMode: document.getElementById('btnCinemaMode'),
      btnToggleTheme: document.getElementById('btnToggleTheme'),
      btnToggleDebugMode: document.getElementById('btnToggleDebugMode'),
      chkFovCone: document.getElementById('chkFovCone'),
      fovScopeSelect: document.getElementById('fovScopeSelect'),
      ghostIntervalSelect: document.getElementById('ghostIntervalSelect'),
      trailScopeSelect: document.getElementById('trailScopeSelect'),
      chkGVision: document.getElementById('chkGVision'),
      chkLabels3d: document.getElementById('chkLabels3d'),
      chkEventLabels: document.getElementById('chkEventLabels'),
      chkEnvironmentFx: document.getElementById('chkEnvironmentFx'),
      trailStyleSelect: document.getElementById('trailStyleSelect'),
      chkShipInteriorShell: document.getElementById('chkShipInteriorShell'),
      chkBestLapGhost: document.getElementById('chkBestLapGhost'),
      chkHudVisible: document.getElementById('chkHudVisible'),
      chkHudFlight: document.getElementById('chkHudFlight'),
      chkHudAnalytics: document.getElementById('chkHudAnalytics'),
      chkHudVehicle: document.getElementById('chkHudVehicle'),
      chkHudCombat: document.getElementById('chkHudCombat'),
      chkHudEngagement: document.getElementById('chkHudEngagement'),
      chkHudEnv: document.getElementById('chkHudEnv'),
      chkHudPosition: document.getElementById('chkHudPosition'),
      chkPanelSidebar: document.getElementById('chkPanelSidebar'),
      chkPanelCharts: document.getElementById('chkPanelCharts'),
      btnResetUiPrefs: document.getElementById('btnResetUiPrefs'),
      trailWindowSelect: document.getElementById('trailWindowSelect'),
      shipScaleSelect: document.getElementById('shipScaleSelect'),
      chkVelVector: document.getElementById('chkVelVector'),
      chkCombatFx: document.getElementById('chkCombatFx'),
      chkWeaponArcs: document.getElementById('chkWeaponArcs'),
      btnToggleGLoadMode: document.getElementById('btnToggleGLoadMode'),
      gloadChartLegend: document.getElementById('gloadChartLegend'),
      btnToggleAglMode: document.getElementById('btnToggleAglMode'),
      aglChartLegend: document.getElementById('aglChartLegend'),
      btnToggleVehicleMode: document.getElementById('btnToggleVehicleMode'),
      vehicleChartLegend: document.getElementById('vehicleChartLegend'),
      chkFollowTarget: document.getElementById('chkFollowTarget'),
      btnFitCamera: document.getElementById('btnFitCamera'),
      btnResetViewQuick: document.getElementById('btnResetViewQuick'),
      experienceBar: document.getElementById('experienceBar'),
      watchMiniHud: document.getElementById('watchMiniHud'),
      watchStoryboardBar: document.getElementById('watchStoryboardBar'),
      watchActiveEventPill: document.getElementById('watchActiveEventPill'),
      watchStoryboardChips: document.getElementById('watchStoryboardChips'),
      btnWatchOpenDebrief: document.getElementById('btnWatchOpenDebrief'),
      killSplashOverlay: document.getElementById('killSplashOverlay'),
      killSplashTag: document.getElementById('killSplashTag'),
      killSplashDetail: document.getElementById('killSplashDetail'),
      btnLensMenu: document.getElementById('btnLensMenu'),
      lensMenuLabel: document.getElementById('lensMenuLabel'),
      lensPopover: document.getElementById('lensPopover'),
      btnFitAll: document.getElementById('btnFitAll'),
      canvas3d: document.getElementById('canvas3d'),
      canvas3dLabels: document.getElementById('canvas3dLabels'),
      canvas2d: document.getElementById('canvas2d'),
      spatialStatusBadge: document.getElementById('spatialStatusBadge'),
      noticeToast: document.getElementById('noticeToast'),
      clockSourceBanner: document.getElementById('clockSourceBanner'),
      clockSourceBannerText: document.getElementById('clockSourceBannerText'),
      btnDismissClockBanner: document.getElementById('btnDismissClockBanner'),
      phaseBanner: document.getElementById('phaseBanner'),
      transitOverlay: document.getElementById('transitOverlay'),
      transitTitle: document.getElementById('transitTitle'),
      transitSubtitle: document.getElementById('transitSubtitle'),
      btnTransitSkip: document.getElementById('btnTransitSkip'),
      bookmarkRailCanvas: document.getElementById('bookmarkRailCanvas'),
      bookmarkClusterMenu: document.getElementById('bookmarkClusterMenu'),
      timelineBookmarkGroup: document.getElementById('timelineBookmarkGroup'),
      btnTlPrevBookmark: document.getElementById('btnTlPrevBookmark'),
      btnTlNextBookmark: document.getElementById('btnTlNextBookmark'),
      btnTlBookmarkList: document.getElementById('btnTlBookmarkList'),
      tlBookmarkCount: document.getElementById('tlBookmarkCount'),
      tlBookmarkPopover: document.getElementById('tlBookmarkPopover'),
      btnTlAddBookmark: document.getElementById('btnTlAddBookmark'),
      phaseRibbonCanvas: document.getElementById('phaseRibbonCanvas'),
      phaseLifeTicks: document.getElementById('phaseLifeTicks'),
      timelinePhaseCanvas: document.getElementById('timelinePhaseCanvas'),
      puChaptersBar: document.getElementById('puChaptersBar'),
      btnChapterAll: document.getElementById('btnChapterAll'),
      puChaptersList: document.getElementById('puChaptersList'),
      puChaptersTip: document.getElementById('puChaptersTip'),
      hudContent: document.getElementById('hudContent'),
      trailLegend: document.getElementById('trailLegend'),
      dropOverlay: document.getElementById('dropOverlay'),
      dropZoneReplace: document.getElementById('dropZoneReplace'),
      dropZoneAppend: document.getElementById('dropZoneAppend'),
      dropTitleReplace: document.getElementById('dropTitleReplace'),
      dropSubReplace: document.getElementById('dropSubReplace'),
      dropTitleAppend: document.getElementById('dropTitleAppend'),
      dropSubAppend: document.getElementById('dropSubAppend'),
      btnExpertMode: document.getElementById('btnExpertMode'),
      btnLangToggle: document.getElementById('btnLangToggle'),
      btnHelpModal: document.getElementById('btnHelpModal'),
      helpModal: document.getElementById('helpModal'),
      btnHelpClose: document.getElementById('btnHelpClose'),
      btnToggleChartsDrawer: document.getElementById('btnToggleChartsDrawer'),
      tabBattlelog: document.getElementById('tabBattlelog'),
      tabShipCic: document.getElementById('tabShipCic'),
      tabDebrief: document.getElementById('tabDebrief'),
      shipTabDot: document.getElementById('shipTabDot'),
      debriefTabDot: document.getElementById('debriefTabDot'),
      playerRosterSection: document.getElementById('playerRosterSection'),
      playerRosterList: document.getElementById('playerRosterList'),
      playerCountBadge: document.getElementById('playerCountBadge'),
      btnRosterCompact: document.getElementById('btnRosterCompact'),
      rosterActionsBar: document.getElementById('rosterActionsBar'),
      btnAutoSyncCrew: document.getElementById('btnAutoSyncCrew'),
      btnSuggestCombatOffset: document.getElementById('btnSuggestCombatOffset'),
      rosterMultiTag: document.getElementById('rosterMultiTag'),
      lifeSelectorSection: document.getElementById('lifeSelectorSection'),
      lifeSelectorList: document.getElementById('lifeSelectorList'),
      lifeCountBadge: document.getElementById('lifeCountBadge'),
      btnLifeAll: document.getElementById('btnLifeAll'),
      battlelogPanel: document.getElementById('battlelogPanel'),
      shipCicPanel: document.getElementById('shipCicPanel'),
      shipCicContent: document.getElementById('shipCicContent'),
      debriefPanel: document.getElementById('debriefPanel'),
      debriefContent: document.getElementById('debriefContent'),
      eventCountBadge: document.getElementById('eventCountBadge'),
      battlelogSummary: document.getElementById('battlelogSummary'),
      eventFilterBar: document.getElementById('eventFilterBar'),
      battlelogScopeBar: document.getElementById('battlelogScopeBar'),
      eventList: document.getElementById('eventList'),
      btnBlGroup: document.getElementById('btnBlGroup'),
      btnBlHideProx: document.getElementById('btnBlHideProx'),
      btnBlFollow: document.getElementById('btnBlFollow'),
      btnPrevHighlight: document.getElementById('btnPrevHighlight'),
      btnStepBack: document.getElementById('btnStepBack'),
      btnPlayPause: document.getElementById('btnPlayPause'),
      btnStepFwd: document.getElementById('btnStepFwd'),
      btnNextHighlight: document.getElementById('btnNextHighlight'),
      btnSetLoopA: document.getElementById('btnSetLoopA'),
      btnSetLoopB: document.getElementById('btnSetLoopB'),
      btnToggleLoop: document.getElementById('btnToggleLoop'),
      loopRangeBar: document.getElementById('loopRangeBar'),
      timelineTooltip: document.getElementById('timelineTooltip'),
      timelineLegendBar: document.getElementById('timelineLegendBar'),
      timelineLegendMulti: document.getElementById('timelineLegendMulti'),
      btnTimelineLegendHelp: document.getElementById('btnTimelineLegendHelp'),
      eventTicksBar: document.getElementById('eventTicksBar'),
      scrubSlider: document.getElementById('scrubSlider'),
      timeReadout: document.getElementById('timeReadout'),
      speedRateSelect: document.getElementById('speedRateSelect'),
      sessionModal: document.getElementById('sessionModal'),
      sessionModalSummary: document.getElementById('sessionModalSummary'),
      btnSessionClose: document.getElementById('btnSessionClose'),
      sessionDedupNotice: document.getElementById('sessionDedupNotice'),
      sessionModalList: document.getElementById('sessionModalList'),
      sessionNameInput: document.getElementById('sessionNameInput'),
      sessionGantt: document.getElementById('sessionGantt'),
      sessionPlayerTableWrap: document.getElementById('sessionPlayerTableWrap'),
      btnSessionAutoSync: document.getElementById('btnSessionAutoSync'),
      btnSessionExport: document.getElementById('btnSessionExport'),
      btnSessionApply: document.getElementById('btnSessionApply')
    };
  }

  function createInitialState() {
    return {
      dataset: null,
      model: null,
      viewMode: '3d',
      filterMode: 'filtered',
      plane2d: 'xy',
      frameSelectionMode: 'AUTO',
      frameName: 'PLANET_FIXED',
      zMin: -10,
      zMax: 10,
      colorMode: 'speed',
      camConvention: 'ang3',
      cameraMode: 'orbit',
      trailWindowSec: 0,
      shipScaleMode: 'auto',
      userTouchedShipScale: false,
      sidebarTab: 'battlelog',
      showVelocityVector: true,
      showCombatFx: true,
      showWeaponArcs: false,
      showFovCone: true,
      fovScope: 'all',
      fovStyle: 'auto',
      trailScope: 'all',
      ghostIntervalSec: 0,
      showGVision: true,
      showLabels3d: true,
      showEventLabels: true,
      showEnvironmentFx: true,
      trailStyle: 'ribbon',
      userTouchedTrailWindow: false,
      userTouchedTrailStyle: false,
      userTouchedFovScope: false,
      userTouchedCameraMode: false,
      userTouchedColorMode: false,
      showShipModels: true,
      shipStylePreset: 'apsil_signature',
      shipSignatureFinish: 'apsil_blackbox_amber',
      defaultPackReady: false,
      customSlotLoaded: false,
      packChoiceSessionDismissed: false,
      activePackTrust: { status: 'builtin', verified: false, code: 'BUILTIN', kid: null, signedUtc: null },
      showShipInteriorShell: true,
      shipShellMode: 'cutaway',
      showBestLapGhost: true,
      showFpsHeatmap: false,
      fpsHeatmap: null,
      floorplan: null,
      manualMap25dKey: 'auto',
      manualTrack3dKey: 'auto',
      activeMap25d: null,
      activeTrack3d: null,
      replayPreScan: null,
      rosterCompact: false,
      collapsedTeamGroups: Object.create(null),
      uiMode: 'user',
      expertMode: false,
      language: 'en',
      preferredMultiCam: null,
      theme: 'default',
      cinemaMode: false,
      preCinemaSnapshot: null,
      activePreset: 'auto',
      lensMode: 'auto',
      activeLens: 'dogfight',
      experienceMode: 'watch',
      activePhaseScope: null,
      killEvents: [],
      activeKillSplash: null,
      leftInspectorCollapsed: true,
      leftWidthTier: 'collapsed',
      rightWidthTier: 'collapsed',
      dockHeightTier: 'collapsed',
      hoverIndex: null,
      deckClusters: [],
      manualSidebarTab: false,
      hudVisible: true,
      hudFields: {
        flight: true,
        analytics: true,
        vehicle: true,
        combat: true,
        engagement: true,
        env: true,
        position: false
      },
      showSidebar: false,
      showCharts: false,
      manualChartTracks: false,
      chartZoomEnabled: false,
      highlights: [],
      activeAnalytics: null,
      raceTelemetry: null,
      customRaceGates: { startFinishIndex: -1, sectorIndices: [] },
      bookmarks: [],
      activeBookmarkId: null,
      loopA: null,
      loopB: null,
      loopEnabled: false,
      videoLayout: 'split',
      videoSplitRatio: '55-45',
      videoPipCorner: 'br',
      videoPipSize: 'sm',
      videoCropMode: 'fit',
      videoMuted: false,
      videoEcoMode: false,
      videoHudOverlay: false,
      videoSyncBarOpen: false,
      videoPinnedPlayerId: null,
      rosterVideoOnly: false,
      missingVideoNotices: [],
      telestratorActive: false,
      telestratorMode: 'v1',
      telestratorTool: 'free',
      telestratorColor: '#F59E0B',
      gloadPanelMode: 'gload',
      aglPanelMode: 'agl',
      vehiclePanelMode: 'vehicle',
      physicsValidation: null,
      duelDebrief: null,
      multiModeOverride: null,
      resolvedMultiMode: 'duel',
      multiModeInfo: null,
      squadAnalytics: null,
      pendingSessionManifest: null,
      sessionName: '',
      sessions: [],
      activeSessionId: null,
      dedupedCount: 0,
      captureEntries: [],
      eventFilter: 'all',
      battlelogGroupSpam: true,
      battlelogHideProx: false,
      battlelogSubFilter: null,
      battlelogFollow: true,
      followTarget: true,
      playing: false,
      playbackRate: 1,
      currentIndex: 0,
      activeShipEntry: null,
      activeShipDetail: null,
      activeShipMetrics: null,
      activeShipMatchMethod: null,
      activeShipLookupKey: null,
      manualShipOverrideId: null,
      players: [],
      activePlayerId: null,
      targetPlayerId: null,
      activeLifeIndex: null,
      activeChapterIndex: null,
      transitSkipTargetChapter: null,
      outOfTimeJumpMs: null,
      lastPovInTimeRange: true,
      battlelogScope: 'all',
      masterTimeMs: null,
      masterStartMs: 0,
      masterEndMs: 0,
      preserveMasterOnSync: false,
      lastEngagement: null
    };
  }

  function createI18n(state) {
    return function i18n(key) {
      var fr = state.language === 'fr';
      var map = {
        no_data_banner: fr
          ? 'ABSENCE DE DONNÉES — Ce joueur n\'a pas d\'enregistrement à cet instant'
          : 'NO TELEMETRY DATA — Selected player has no recording at this timestamp',
        jump_to_data: fr ? 'Aller aux données →' : 'Jump to player data →',
        target_badge: fr ? 'CIBLE' : 'TARGET',
        drop_replace_title: fr ? 'Remplacer la session' : 'Replace current session',
        drop_replace_sub: fr ? 'Déposez ici pour ouvrir un nouveau replay' : 'Drop here to replace with a new replay',
        drop_append_title: fr ? '+ Ajouter un joueur' : '+ Add player',
        drop_append_sub: fr ? 'Conserver la session et ajouter au multi-replay' : 'Keep current replay and append to multi-replay',
        drop_empty_title: fr ? 'Déposez un replay, une session ou un Data Pack' : 'Drop replay, session or Data Pack',
        drop_empty_sub: fr ? '100 % hors-ligne · .jsonl, .apreplay, .apsil-session.json ou Data Pack (.json/.json.gz) · ou cliquez sur « Import »' : '100% offline · .jsonl, .apreplay, .apsil-session.json or Data Pack (.json/.json.gz) · or click "Import"',
        drop_pack_ready: fr ? 'Data Pack prêt' : 'Data Pack ready',
        roster_auto_sync_crew: fr ? 'Auto-Sync Équipage' : 'Auto-Sync Crew',
        roster_suggest_combat_offset: fr ? 'Suggest Offset Combat' : 'Suggest Combat Offset',
        roster_lock_target: fr ? 'Verrouiller comme cible (T)' : 'Lock as Target (T)',
        roster_vis_show: fr ? 'Afficher la piste' : 'Show track',
        roster_vis_hide: fr ? 'Masquer la piste' : 'Hide track',
        roster_remove_player: fr ? 'Retirer ce joueur' : 'Remove player',
        roster_cycle_team: fr ? 'Changer d\'équipe (ALLY/ENM/NEU)' : 'Cycle team / color (ALLY/ENM/NEU)',
        roster_offset_title: fr ? 'Décalage temporel en millisecondes (-60000 à +60000)' : 'Time offset in milliseconds (-60000 to +60000)',
        sess_switcher_title: fr ? 'Sessions' : 'Sessions',
        sess_switcher_manage: fr ? 'Gérer / Gantt' : 'Manage / Gantt',
        sess_switcher_import: fr ? 'Importer…' : 'Import…',
        sess_switcher_add_player: fr ? '+ Ajouter' : '+ Add Player',
        sess_switcher_empty: fr ? 'Déposez plusieurs captures pour regrouper en sessions.' : 'Drop multiple captures to auto-cluster sessions.',
        sess_switcher_active: fr ? 'Active' : 'Active',
        sess_dedup_short: fr ? 'dédoublonné(s)' : 'deduped',
        sess_sync_no_target: fr ? 'Combat Auto-Sync : verrouillez d\'abord une cible (T).' : 'Combat Auto-Sync: lock a target (T) first.',
        sess_sync_no_hits: fr ? 'Combat Auto-Sync : pas assez de hits croisés pour estimer un offset.' : 'Combat Auto-Sync: insufficient overlapping hit samples to estimate offset.',
        charts_open: fr ? 'Graphiques ▾' : 'Charts ▾',
        charts_closed: fr ? 'Graphiques ▸' : 'Charts ▸',
        mode_standard: 'Standard',
        mode_expert: 'Expert',
        close_range: fr ? 'Rapproché (<300m)' : 'Close (<300m)',
        lead_pip: fr ? 'Lead PIP (<8°)' : 'Lead PIP (<8°)',
        skip_transit: fr ? 'Passer le transit' : 'Skip Transit',
        deck_hull_2a: fr ? 'Coque (2A)' : 'Hull (2A)',
        deck_grid_2b: fr ? 'Grille (2B)' : 'Grid (2B)',
        cmd_empty: fr ? 'Aucune commande correspondante.' : 'No matching command.',
        clock_local_utc_banner: fr
          ? 'Horloge locale (local_utc) — non synchronisée /time. Pour affiner le multi-joueurs : activez l’opt-in /time dans l’Agent ou ajustez l’offset (ms).'
          : 'Local clock (local_utc) — not /time-synced. To improve multi-player sync: enable Agent /time opt-in or adjust the manual ms offset.',
        clock_banner_dismiss: fr ? 'Masquer l’avis horloge' : 'Dismiss clock notice'
      };
      return map[key] || key;
    };
  }

  function createContext(opts) {
    var els = collectElements();
    var state = createInitialState();
    var i18n = createI18n(state);
    var playerSeqCounter = 0;

    function getCaptureShipCandidates(frame) {
      var vehClass = (frame && frame.vehicle && frame.vehicle.class_name) ? frame.vehicle.class_name : null;
      var shipZone = (frame && frame.location && frame.location.ship_zone) ? frame.location.ship_zone : null;
      var vehName = (frame && frame.vehicle && frame.vehicle.name) ? frame.vehicle.name : null;
      // Preserve current ship_zone when vehicle.class_name is temporarily null (e.g. FPS inside ship or turret entry)
      if (!vehClass && shipZone) {
        return { vehClass: null, shipZone: shipZone, vehName: vehName };
      }
      if (!vehClass && state.dataset && state.dataset.frames && state.dataset.frames.length) {
        var frames = state.dataset.frames;
        var startIdx = (frame && typeof frame.index === 'number') ? frame.index : state.currentIndex;
        // Scan backward first to keep the most recent ship rather than reverting to frames[0]
        for (var bi = startIdx - 1; bi >= 0; bi--) {
          var fb = frames[bi];
          if (fb && fb.vehicle && fb.vehicle.class_name) {
            vehClass = fb.vehicle.class_name;
            if (!vehName && fb.vehicle.name) vehName = fb.vehicle.name;
            break;
          }
          if (fb && fb.location && fb.location.ship_zone) {
            shipZone = fb.location.ship_zone;
            break;
          }
        }
        if (!vehClass && !shipZone) {
          for (var fi = startIdx + 1; fi < frames.length; fi++) {
            var ff = frames[fi];
            if (ff && ff.vehicle && ff.vehicle.class_name) {
              vehClass = ff.vehicle.class_name;
              if (!vehName && ff.vehicle.name) vehName = ff.vehicle.name;
              break;
            }
          }
        }
      }
      return { vehClass: vehClass, shipZone: shipZone, vehName: vehName };
    }

    function getActivePlayerTrack() {
      for (var i = 0; i < state.players.length; i++) {
        if (state.players[i].id === state.activePlayerId) return state.players[i];
      }
      return state.players.length ? state.players[0] : null;
    }

    function createPlayerTrack(ds, options) {
      var opts = options || {};
      var pName = opts.name || findPlayerName(ds);
      var baseId = opts.id || (pName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'player');
      playerSeqCounter++;
      var uid = baseId;
      var exists = false;
      for (var i = 0; i < state.players.length; i++) {
        if (state.players[i].id === uid) { exists = true; break; }
      }
      if (exists) uid = baseId + '_' + playerSeqCounter;
      var defaultTeam = state.players.length === 1 ? 'enemy' : 'ally';
      var team = (opts.team === 'ally' || opts.team === 'enemy' || opts.team === 'neutral') ? opts.team : defaultTeam;
      var color = opts.color || PLAYER_COLORS[(state.players.length) % PLAYER_COLORS.length];
      return {
        id: uid,
        name: pName,
        color: color,
        team: team,
        teamUserSet: Boolean(opts.team === 'ally' || opts.team === 'enemy' || opts.team === 'neutral'),
        visible: opts.visible !== false,
        timeOffsetMs: (typeof opts.timeOffsetMs === 'number' && isFinite(opts.timeOffsetMs)) ? opts.timeOffsetMs : 0,
        clockShiftMs: 0,
        clockAlignTier: null,
        headTrackerActive: Boolean(opts.headTrackerActive),
        headTrackerAutoDetected: false,
        headTrackerComp: null,
        filename: ds ? ds.filename : '',
        sourceFormat: (opts.sourceFormat || (ds && ds.sourceFormat) || 'jsonl'),
        rawText: (typeof opts.rawText === 'string') ? opts.rawText : ((ds && typeof ds.__rawText === 'string') ? ds.__rawText : null),
        rawBuffer: opts.rawBuffer || ((ds && ds.__rawBuffer) ? ds.__rawBuffer : null),
        dataset: ds,
        lives: (ds && Array.isArray(ds.lives)) ? ds.lives : [],
        activeLifeIndex: null,
        model: null,
        shipEntry: null,
        shipDetail: null,
        shipMetrics: null,
        shipMatchMethod: null,
        shipLookupKey: null,
        videoClips: [],
        pendingVideoClips: []
      };
    }

    function getTrackById(id) {
      for (var i = 0; i < state.players.length; i++) {
        if (state.players[i].id === id) return state.players[i];
      }
      return null;
    }

    var utils = {
      PLAYER_COLORS: PLAYER_COLORS,
      LANG_KEY: LANG_KEY,
      EXPERT_KEY: EXPERT_KEY,
      escapeHtml: escapeHtml,
      normalizeTeam: normalizeTeam,
      sanitizeBookmark: sanitizeBookmark,
      fmtNum: fmtNum,
      fmtVec: fmtVec,
      fmtClock: fmtClock,
      clampPctInt: clampPctInt,
      setPctClass: setPctClass,
      tickToneClass: tickToneClass,
      isSupportedSessionSchema: isSupportedSessionSchema,
      isSupportedShipModelsJson: isSupportedShipModelsJson,
      isSupportedShipDbJson: isSupportedShipDbJson,
      isSupportedUnifiedPackJson: isSupportedUnifiedPackJson,
      isGzipBuffer: isGzipBuffer,
      decodeMaybeGzipText: decodeMaybeGzipText,
      decodeBase64ToUint8: decodeBase64ToUint8,
      decodeGzipBase64Json: decodeGzipBase64Json,
      isReplayBinFilename: isReplayBinFilename,
      fmtCompactHp: fmtCompactHp,
      findPlayerName: findPlayerName,
      detectDefaultLanguage: detectDefaultLanguage,
      formatShardShort: formatShardShort,
      findNearestFrameIndexForMasterTime: findNearestFrameIndexForMasterTime,
      runtimeErrors: runtimeErrors,
      getCaptureShipCandidates: getCaptureShipCandidates,
      getActivePlayerTrack: getActivePlayerTrack,
      createPlayerTrack: createPlayerTrack,
      getTrackById: getTrackById
    };

    return {
      els: els,
      state: state,
      utils: utils,
      i18n: i18n,
      actions: {},
      runtime: {
        rafId: null,
        lastRafTs: null,
        simElapsedSec: 0,
        eventItemCache: [],
        rosterUnitCache: Object.create(null),
        lifePillCache: [],
        chapterPillCache: [],
        puSidebarCache: [],
        watchStoryboardMoments: [],
        _lastActiveSbIdx: -1,
        _lastWatchHudHtml: '',
        _lastKillSplashId: null,
        lensToastTimer: null,
        _applyingAutoLayout: false,
        resizeRafId: null,
        shipResolveSeq: 0,
        dragCounter: 0,
        packVerifySeq: 0,
        packLoadSeq: 0
      },
      renderers: (opts && opts.renderers) ? opts.renderers : {
        shipDb: null,
        renderer3d: null,
        renderer2d: null,
        charts: null
      }
    };
  }

  A.utils = {
    PLAYER_COLORS: PLAYER_COLORS,
    LANG_KEY: LANG_KEY,
    EXPERT_KEY: EXPERT_KEY,
    escapeHtml: escapeHtml,
    fmtNum: fmtNum,
    fmtVec: fmtVec,
    fmtClock: fmtClock,
    clampPctInt: clampPctInt,
    setPctClass: setPctClass,
    tickToneClass: tickToneClass,
    isSupportedSessionSchema: isSupportedSessionSchema,
    isSupportedShipModelsJson: isSupportedShipModelsJson,
    isSupportedShipDbJson: isSupportedShipDbJson,
    isSupportedUnifiedPackJson: isSupportedUnifiedPackJson,
    isGzipBuffer: isGzipBuffer,
    decodeMaybeGzipText: decodeMaybeGzipText,
    isReplayBinFilename: isReplayBinFilename,
    fmtCompactHp: fmtCompactHp,
    findPlayerName: findPlayerName,
    detectDefaultLanguage: detectDefaultLanguage,
    formatShardShort: formatShardShort,
    findNearestFrameIndexForMasterTime: findNearestFrameIndexForMasterTime,
    runtimeErrors: runtimeErrors
  };
  A.runtimeErrors = runtimeErrors;
  A.collectElements = collectElements;
  A.createInitialState = createInitialState;
  A.createI18n = createI18n;
  A.detectDefaultLanguage = detectDefaultLanguage;
  A.createContext = createContext;
})(window);
