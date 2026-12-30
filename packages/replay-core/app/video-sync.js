(function (global) {
  'use strict';

  var A = (global.__ApsilAppInternal = global.__ApsilAppInternal || {});
  var CHANNEL_NAME = 'apsil_replay_video_sync_v1';
  var VFR_DEADBAND_SEC = 0.120;
  var VIDEO_EXT_RE = /\.(mp4|webm|mov|mkv|m4v)$/i;

  function isVideoFilename(name) {
    return VIDEO_EXT_RE.test(String(name || '').trim());
  }

  function sanitizeBasename(raw) {
    var s = String(raw || '').trim();
    var parts = s.split(/[\\/]/);
    var base = parts[parts.length - 1] || '';
    base = base.replace(/[:*?"<>|]/g, '').replace(/\.\./g, '').trim();
    return base.slice(0, 255);
  }

  function parseObsTimestampMs(filename) {
    if (A.videoAutoSync && typeof A.videoAutoSync.parseVideoFilenameTimestamp === 'function') {
      var parsed = A.videoAutoSync.parseVideoFilenameTimestamp(filename);
      return parsed ? parsed.stampMs : null;
    }
    var m = /(\d{4})-(\d{2})-(\d{2})[\s_T](\d{2})[-:](\d{2})[-:](\d{2})/.exec(String(filename || ''));
    if (!m) return null;
    var y = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10);
    var d = parseInt(m[3], 10);
    var hh = parseInt(m[4], 10);
    var mm = parseInt(m[5], 10);
    var ss = parseInt(m[6], 10);
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || hh > 23 || mm > 59 || ss > 59) return null;
    var dt = new Date(y, mo - 1, d, hh, mm, ss, 0);
    var ms = dt.getTime();
    return isFinite(ms) ? ms : null;
  }

  function sanitizeSyncStatus(raw) {
    var s = String(raw || '').toLowerCase().trim();
    if (s === 'synced' || s === 'presynced' || s === 'manual') return s;
    return null;
  }

  function sanitizeMatchSource(raw) {
    if (typeof raw !== 'string') return null;
    var s = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
    return s || null;
  }

  function inferAspectRatioLabel(w, h) {
    if (!isFinite(w) || !isFinite(h) || w <= 0 || h <= 0) return null;
    var r = w / h;
    if (r >= 3.2) return '32:9';
    if (r >= 2.15) return '21:9';
    if (r >= 1.68) return '16:9';
    if (r >= 1.52) return '16:10';
    return Math.round(r * 9) + ':9';
  }

  function sanitizeVideoClipMeta(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var fn = sanitizeBasename(raw.filename);
    if (!fn) return null;
    var off = Number(raw.offsetMs);
    var safeOff = isFinite(off) ? Math.round(off) : 0;
    var sz = (raw.sizeBytes !== null && raw.sizeBytes !== undefined) ? Number(raw.sizeBytes) : null;
    var safeSz = (sz !== null && isFinite(sz) && sz >= 0) ? Math.floor(sz) : null;
    var dur = (raw.durationSec !== null && raw.durationSec !== undefined) ? Number(raw.durationSec) : null;
    var safeDur = (dur !== null && isFinite(dur) && dur >= 0) ? Math.round(dur * 1000) / 1000 : null;
    var crop = (raw.cropMode === 'focus169') ? 'focus169' : 'fit';
    var ratio = (typeof raw.sourceRatio === 'string' && raw.sourceRatio.trim()) ? raw.sourceRatio.trim().slice(0, 16) : null;
    var rawId = (raw.id !== undefined && raw.id !== null) ? String(raw.id) : '';
    var safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || ('vc_' + Date.now());
    var out = {
      id: safeId,
      filename: fn,
      sizeBytes: safeSz,
      durationSec: safeDur,
      offsetMs: safeOff,
      sourceRatio: ratio,
      cropMode: crop
    };
    var safeStatus = sanitizeSyncStatus(raw.syncStatus);
    if (safeStatus) out.syncStatus = safeStatus;
    var safeMatch = sanitizeMatchSource(raw.matchSource);
    if (safeMatch) out.matchSource = safeMatch;
    return out;
  }

  A.isVideoFilename = isVideoFilename;
  A.sanitizeVideoBasename = sanitizeBasename;
  A.sanitizeVideoClipMeta = sanitizeVideoClipMeta;

  function attachVideoSync(ctx) {
    var els = ctx.els;
    var state = ctx.state;
    var U = ctx.utils;
    var actions = ctx.actions;
    var rt = ctx.runtime;
    var renderer3d = ctx.renderers.renderer3d;
    var renderer2d = ctx.renderers.renderer2d;

    var escapeHtml = U.escapeHtml;
    var fmtClock = U.fmtClock;
    var fmtNum = U.fmtNum;
    var getTrackById = U.getTrackById;
    var getActivePlayerTrack = U.getActivePlayerTrack;

    var channel = null;
    var popoutWindow = null;
    var pendingAttachTargetTrackId = null;
    var pendingAttachAppendClip = false;
    var manualSelectedClipId = null;
    var clipSeq = 0;

    var autoSyncAbort = null;
    var autoSyncSession = null;
    var autoSyncBusy = false;
    var autoSyncNextRadius = null;
    var autoSyncLastResult = null;
    var videoOnlyScrubbed = false;

    function ensureVideoStateDefaults() {
      if (!state.videoLayout) state.videoLayout = 'split';
      if (!state.videoPipCorner) state.videoPipCorner = 'br';
      if (!state.videoPipSize) state.videoPipSize = 'sm';
      if (!state.videoCropMode) state.videoCropMode = 'fit';
      if (typeof state.videoMuted !== 'boolean') state.videoMuted = false;
      if (typeof state.videoEcoMode !== 'boolean') state.videoEcoMode = false;
      if (typeof state.videoHudOverlay !== 'boolean') state.videoHudOverlay = false;
      if (typeof state.videoSyncBarOpen !== 'boolean') state.videoSyncBarOpen = false;
      if (state.videoPinnedPlayerId === undefined) state.videoPinnedPlayerId = null;
      if (typeof state.rosterVideoOnly !== 'boolean') state.rosterVideoOnly = false;
      if (!Array.isArray(state.missingVideoNotices)) state.missingVideoNotices = [];
      if (typeof rt.revokedObjectUrlsCount !== 'number') rt.revokedObjectUrlsCount = 0;
      if (typeof rt.videoLastDriftMs !== 'number') rt.videoLastDriftMs = 0;
      if (typeof rt.videoLastScrubSeekMs !== 'number') rt.videoLastScrubSeekMs = 0;
      if (typeof rt.videoLastVfrCorrectMs !== 'number') rt.videoLastVfrCorrectMs = 0;
      if (!rt.activeVideoSlotKey) rt.activeVideoSlotKey = null;
    }

    ensureVideoStateDefaults();

    function getTrackStartSyncMs(track) {
      if (!track || !track.dataset || !Array.isArray(track.dataset.frames) || !track.dataset.frames.length) return null;
      var f0 = track.dataset.frames[0];
      return (f0 && typeof f0.syncTimeMs === 'number' && isFinite(f0.syncTimeMs)) ? f0.syncTimeMs : null;
    }

    function getTrackLocalStartUtcMs(track) {
      if (!track || !track.dataset) return null;
      var tb = track.dataset.timeBounds;
      if (tb && tb.clockEpochs && typeof tb.clockEpochs.local_utc === 'number' && isFinite(tb.clockEpochs.local_utc) && tb.clockEpochs.local_utc > 0) {
        return tb.clockEpochs.local_utc;
      }
      var frames = Array.isArray(track.dataset.frames) ? track.dataset.frames : [];
      if (frames.length && typeof frames[0].timestamp_utc_ms === 'number' && isFinite(frames[0].timestamp_utc_ms) && frames[0].timestamp_utc_ms > 0) {
        return frames[0].timestamp_utc_ms;
      }
      return getTrackStartSyncMs(track);
    }

    function getTrackEffectiveOffsetMs(track) {
      if (!track) return 0;
      if (global.ScReplayParser && typeof global.ScReplayParser.getEffectiveTrackOffsetMs === 'function') {
        return global.ScReplayParser.getEffectiveTrackOffsetMs(track);
      }
      var off = (typeof track.timeOffsetMs === 'number' && isFinite(track.timeOffsetMs)) ? track.timeOffsetMs : 0;
      var clk = (typeof track.clockShiftMs === 'number' && isFinite(track.clockShiftMs)) ? track.clockShiftMs : 0;
      return off + clk;
    }

    function getTrackRelativeSecAtMaster(track, masterMs) {
      if (!track || !track.dataset || !Array.isArray(track.dataset.frames) || !track.dataset.frames.length) return 0;
      var startMs = getTrackStartSyncMs(track);
      if (startMs === null || masterMs === null || !isFinite(masterMs)) {
        var idx = Math.max(0, Math.min(track.dataset.frames.length - 1, state.currentIndex || 0));
        return (track.dataset.frames[idx] && isFinite(track.dataset.frames[idx].relTimeSec)) ? track.dataset.frames[idx].relTimeSec : 0;
      }
      var localMs = masterMs - getTrackEffectiveOffsetMs(track);
      return (localMs - startMs) / 1000.0;
    }

    function getTrackLoadedClips(track) {
      if (!track || !Array.isArray(track.videoClips)) return [];
      var out = [];
      for (var i = 0; i < track.videoClips.length; i++) {
        if (track.videoClips[i] && track.videoClips[i].objectUrl) out.push(track.videoClips[i]);
      }
      return out;
    }

    function hasAnyLoadedVideo() {
      for (var i = 0; i < state.players.length; i++) {
        if (getTrackLoadedClips(state.players[i]).length > 0) return true;
      }
      return false;
    }

    function getDisplayedVideoTrack() {
      if (state.videoPinnedPlayerId) {
        var pinned = getTrackById(state.videoPinnedPlayerId);
        if (pinned && getTrackLoadedClips(pinned).length > 0) return pinned;
        state.videoPinnedPlayerId = null;
      }
      var active = getActivePlayerTrack();
      if (active && getTrackLoadedClips(active).length > 0) return active;
      return null;
    }

    function selectActiveClipForTrack(track, trackRelSec) {
      var loaded = getTrackLoadedClips(track);
      if (!loaded.length) return null;
      if (loaded.length === 1) return loaded[0];
      if (!state.playing && manualSelectedClipId) {
        for (var m = 0; m < loaded.length; m++) {
          if (loaded[m].id === manualSelectedClipId) return loaded[m];
        }
      }
      // Multi-clips: pick clip covering trackRelSec, else nearest clip
      var best = loaded[0];
      var bestDist = Infinity;
      for (var i = 0; i < loaded.length; i++) {
        var c = loaded[i];
        var vSec = trackRelSec + ((c.offsetMs || 0) / 1000.0);
        var dur = (typeof c.durationSec === 'number' && isFinite(c.durationSec) && c.durationSec > 0) ? c.durationSec : Infinity;
        if (vSec >= -0.05 && vSec <= dur + 0.05) return c;
        var dist = vSec < 0 ? -vSec : (vSec - dur);
        if (dist < bestDist) {
          bestDist = dist;
          best = c;
        }
      }
      return best;
    }

    function revokeClipUrl(clip) {
      if (clip && clip.objectUrl) {
        try { URL.revokeObjectURL(clip.objectUrl); } catch (_e) {}
        clip.objectUrl = null;
        rt.revokedObjectUrlsCount = (rt.revokedObjectUrlsCount || 0) + 1;
      }
    }

    function ensureBroadcastChannel() {
      if (channel || typeof BroadcastChannel !== 'function') return channel;
      try {
        channel = new BroadcastChannel(CHANNEL_NAME);
        channel.onmessage = function (ev) {
          var msg = ev && ev.data;
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'popout_ready') {
            postActiveClipToPopout();
            syncVideoPlayback(true);
          } else if (msg.type === 'popout_crop' && typeof msg.cropMode === 'string') {
            setVideoCropMode(msg.cropMode);
          } else if (msg.type === 'popout_mute' && typeof msg.muted === 'boolean') {
            setVideoMuted(msg.muted);
          } else if (msg.type === 'popout_dock' || msg.type === 'popout_closed') {
            popoutWindow = null;
            if (state.videoLayout === 'popout') setVideoLayout('split');
          }
        };
      } catch (_e) {
        channel = null;
      }
      return channel;
    }

    function postToPopout(msg) {
      if (!channel) return;
      try { channel.postMessage(msg); } catch (_e) {}
    }

    function postActiveClipToPopout() {
      var tr = getDisplayedVideoTrack();
      if (!tr) {
        postToPopout({ type: 'video_detach' });
        return;
      }
      var relSec = getTrackRelativeSecAtMaster(tr, state.masterTimeMs);
      var clip = selectActiveClipForTrack(tr, relSec);
      if (!clip || !clip.file) {
        postToPopout({ type: 'video_detach' });
        return;
      }
      postToPopout({
        type: 'video_attach',
        file: clip.file,
        label: tr.name + ' · ' + clip.filename,
        cropMode: clip.cropMode || state.videoCropMode || 'fit',
        muted: Boolean(state.videoMuted)
      });
    }

    function applyVideoShellAttributes() {
      var tr = getDisplayedVideoTrack();
      var hasVid = Boolean(tr);
      var layout = state.videoLayout || 'split';
      var isPopout = hasVid && layout === 'popout';
      var showPane = hasVid && !isPopout;

      var popoutOk = (typeof window !== 'undefined' && window.location && window.location.protocol !== 'file:');
      var splitRatio = (state.videoSplitRatio === '50-50' || state.videoSplitRatio === '40-60') ? state.videoSplitRatio : '55-45';
      state.videoSplitRatio = splitRatio;

      if (els.viewportStage) {
        els.viewportStage.setAttribute('data-video-active', showPane ? '1' : '0');
        els.viewportStage.setAttribute('data-video-layout', layout);
        els.viewportStage.setAttribute('data-video-split-ratio', splitRatio);
        els.viewportStage.setAttribute('data-video-popout-ok', popoutOk ? '1' : '0');
        els.viewportStage.setAttribute('data-video-pip-corner', state.videoPipCorner || 'br');
        els.viewportStage.setAttribute('data-video-pip-size', state.videoPipSize || 'sm');
        els.viewportStage.setAttribute('data-video-crop', state.videoCropMode || 'fit');
        els.viewportStage.setAttribute('data-video-hud', state.videoHudOverlay ? '1' : '0');
        els.viewportStage.setAttribute('data-video-eco', state.videoEcoMode ? '1' : '0');
        els.viewportStage.setAttribute('data-video-sync-open', state.videoSyncBarOpen ? '1' : '0');
      }
      if (els.appShell) {
        els.appShell.setAttribute('data-video-active', showPane ? '1' : '0');
        els.appShell.setAttribute('data-video-layout', layout);
        els.appShell.setAttribute('data-video-eco', state.videoEcoMode ? '1' : '0');
      }
      if (els.videoPane) {
        els.videoPane.classList.toggle('hidden', !showPane);
      }
      if (els.videoPopoutPill) {
        els.videoPopoutPill.classList.toggle('hidden', !isPopout);
      }
      if (els.videoHudOverlay) {
        els.videoHudOverlay.classList.toggle('hidden', !(showPane && state.videoHudOverlay));
      }
      if (els.videoSyncBar) {
        els.videoSyncBar.classList.toggle('hidden', !(showPane && state.videoSyncBarOpen));
      }

      // Responsive Split + compact screens: keep left/right sidebars within budget
      if (showPane && layout === 'split') {
        var vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1920;
        if (state.experienceMode === 'lab' && !state.leftInspectorCollapsed && state.leftWidthTier === 'default' && vw < 2200) {
          state.leftWidthTier = 'compact';
          if (els.appShell) els.appShell.setAttribute('data-left-w', 'compact');
        }
        if (vw <= 1600 && state.rightWidthTier === 'wide') {
          state.rightWidthTier = 'default';
          if (els.appShell) els.appShell.setAttribute('data-right-w', 'default');
        }
      }

      syncVideoToolbarButtons(tr);
      if (renderer3d && renderer3d.markResizeDirty) renderer3d.markResizeDirty();
      if (renderer2d && renderer2d.markResizeDirty) renderer2d.markResizeDirty();
      if (actions.resizeTelestratorCanvas) actions.resizeTelestratorCanvas();
    }

    function setVideoSplitRatio(ratio) {
      if (ratio !== '55-45' && ratio !== '50-50' && ratio !== '40-60') return state.videoSplitRatio;
      state.videoSplitRatio = ratio;
      applyVideoShellAttributes();
      if (actions.renderActiveViewport) actions.renderActiveViewport();
      if (actions.renderViewportScaleBar) actions.renderViewportScaleBar();
      return state.videoSplitRatio;
    }

    function syncVideoToolbarButtons(displayedTrack) {
      var fr = state.language === 'fr';
      if (els.videoLocalBadge) {
        var shortSp = els.videoLocalBadge.querySelector('.vid-local-short');
        var detailSp = els.videoLocalBadge.querySelector('.vid-local-detail');
        if (shortSp && detailSp) {
          shortSp.textContent = 'Local';
          detailSp.textContent = fr ? ' \u00b7 0 octet r\u00e9seau' : ' \u00b7 0 bytes net';
        } else {
          els.videoLocalBadge.textContent = fr ? 'Local \u00b7 0 octet r\u00e9seau' : 'Local \u00b7 0 bytes net';
        }
      }
      if (els.btnVideoMute) {
        els.btnVideoMute.classList.toggle('active', Boolean(state.videoMuted));
        els.btnVideoMute.setAttribute('aria-pressed', state.videoMuted ? 'true' : 'false');
        els.btnVideoMute.textContent = state.videoMuted ? (fr ? 'Muet' : 'Muted') : (fr ? 'Son' : 'Audio');
      }
      if (els.btnVideoCrop) {
        var is169 = state.videoCropMode === 'focus169';
        els.btnVideoCrop.classList.toggle('active', is169);
        els.btnVideoCrop.setAttribute('aria-pressed', is169 ? 'true' : 'false');
        els.btnVideoCrop.textContent = is169
          ? (fr ? 'Cadrage : 16:9 Centre' : 'Crop: 16:9 Focus')
          : (fr ? 'Cadrage : Complet' : 'Crop: Full');
      }
      if (els.btnVideoHudToggle) {
        els.btnVideoHudToggle.classList.toggle('active', Boolean(state.videoHudOverlay));
        els.btnVideoHudToggle.setAttribute('aria-pressed', state.videoHudOverlay ? 'true' : 'false');
      }
      if (els.btnVideoEco) {
        els.btnVideoEco.classList.toggle('active', Boolean(state.videoEcoMode));
        els.btnVideoEco.setAttribute('aria-pressed', state.videoEcoMode ? 'true' : 'false');
        els.btnVideoEco.textContent = fr ? 'Mode \u00c9co (60 FPS)' : 'Eco Mode (60 FPS)';
      }
      if (els.vidEcoPill) {
        els.vidEcoPill.classList.toggle('hidden', !state.videoEcoMode);
      }
      if (els.btnVideoSyncToggle) {
        els.btnVideoSyncToggle.classList.toggle('active', Boolean(state.videoSyncBarOpen));
        els.btnVideoSyncToggle.setAttribute('aria-pressed', state.videoSyncBarOpen ? 'true' : 'false');
        var dispClip = displayedTrack ? selectActiveClipForTrack(displayedTrack, getTrackRelativeSecAtMaster(displayedTrack, state.masterTimeMs)) : null;
        var sDot = 'none';
        if (dispClip) {
          sDot = dispClip.syncStatus === 'synced' ? 'synced' : (dispClip.syncStatus === 'presynced' ? 'approx' : 'none');
        }
        els.btnVideoSyncToggle.setAttribute('data-sync-dot', sDot);
      }
      if (els.videoSplitRatioGroup) {
        var rBtns = els.videoSplitRatioGroup.querySelectorAll('[data-split-ratio]');
        for (var ri = 0; ri < rBtns.length; ri++) {
          var rAct = rBtns[ri].getAttribute('data-split-ratio') === (state.videoSplitRatio || '55-45');
          rBtns[ri].classList.toggle('active', rAct);
          rBtns[ri].setAttribute('aria-pressed', rAct ? 'true' : 'false');
        }
      }
      if (els.btnVideoPin) {
        var isPinned = Boolean(displayedTrack && state.videoPinnedPlayerId === displayedTrack.id);
        els.btnVideoPin.classList.toggle('active', isPinned);
        els.btnVideoPin.setAttribute('aria-pressed', isPinned ? 'true' : 'false');
      }
      var layoutBtns = els.videoPane ? els.videoPane.querySelectorAll('.vid-layout-btn[data-vid-layout]') : [];
      for (var i = 0; i < layoutBtns.length; i++) {
        var actL = layoutBtns[i].getAttribute('data-vid-layout') === state.videoLayout;
        layoutBtns[i].classList.toggle('active', actL);
        layoutBtns[i].setAttribute('aria-pressed', actL ? 'true' : 'false');
      }
      if (els.videoPipControls) {
        els.videoPipControls.classList.toggle('hidden', state.videoLayout !== 'pip');
      }
      var cornerBtns = els.videoPipControls ? els.videoPipControls.querySelectorAll('[data-pip-corner]') : [];
      for (var ci = 0; ci < cornerBtns.length; ci++) {
        cornerBtns[ci].classList.toggle('active', cornerBtns[ci].getAttribute('data-pip-corner') === state.videoPipCorner);
      }
      var sizeBtns = els.videoPipControls ? els.videoPipControls.querySelectorAll('[data-pip-size]') : [];
      for (var si = 0; si < sizeBtns.length; si++) {
        sizeBtns[si].classList.toggle('active', sizeBtns[si].getAttribute('data-pip-size') === state.videoPipSize);
      }
      if (els.videoTrackSelect) {
        var optHtml = '';
        for (var pi = 0; pi < state.players.length; pi++) {
          var pl = state.players[pi];
          var hasV = getTrackLoadedClips(pl).length > 0;
          var sel = (displayedTrack && pl.id === displayedTrack.id) ? ' selected' : '';
          optHtml += '<option value="' + escapeHtml(pl.id) + '"' + sel + '>' + escapeHtml(pl.name) + (hasV ? ' \uD83C\uDFAC' : '') + '</option>';
        }
        els.videoTrackSelect.innerHTML = optHtml;
      }
      if (els.videoClipSelect) {
        var clips = displayedTrack ? getTrackLoadedClips(displayedTrack) : [];
        if (clips.length >= 2) {
          var activeC = selectActiveClipForTrack(displayedTrack, getTrackRelativeSecAtMaster(displayedTrack, state.masterTimeMs));
          var cHtml = '';
          for (var cli = 0; cli < clips.length; cli++) {
            var cl = clips[cli];
            var selC = (activeC && cl.id === activeC.id) ? ' selected' : '';
            var shortFn = cl.filename.length > 18 ? (cl.filename.slice(0, 15) + '\u2026') : cl.filename;
            cHtml += '<option value="' + escapeHtml(cl.id) + '"' + selC + '>#' + (cli + 1) + ' ' + escapeHtml(shortFn) + '</option>';
          }
          els.videoClipSelect.innerHTML = cHtml;
          els.videoClipSelect.classList.remove('hidden');
        } else {
          els.videoClipSelect.classList.add('hidden');
        }
      }
      updateSyncBarUi(displayedTrack);
    }

    function collectSyncEventsForTrack(track) {
      var fr = state.language === 'fr';
      var out = [];
      if (!track || !track.dataset || !Array.isArray(track.dataset.frames) || !track.dataset.frames.length) return out;
      var ds = track.dataset;
      var frames = ds.frames;

      // 1. First Weapon / Shield / Hull Hit
      var cEvs = Array.isArray(ds.combatEventsIndex) ? ds.combatEventsIndex : [];
      for (var ci = 0; ci < cEvs.length; ci++) {
        var ce = cEvs[ci];
        if (!ce) continue;
        if (ce.category === 'hit-shield' || ce.category === 'hit-hull') {
          out.push({ key: 'hit', label: fr ? '1er Hit' : '1st Hit', frameIndex: ce.frameIndex, relTimeSec: ce.relTimeSec });
          break;
        }
      }

      // 2. First Enter Seat / Takeoff / Shot
      var evs = Array.isArray(ds.eventsIndex) ? ds.eventsIndex : [];
      for (var ei = 0; ei < evs.length; ei++) {
        var ev = evs[ei];
        if (!ev) continue;
        var st = String(ev.shortType || '').toUpperCase();
        if (st.indexOf('SEAT') >= 0 || st.indexOf('PILOT') >= 0) {
          out.push({ key: 'seat', label: 'Enter Seat', frameIndex: ev.frameIndex, relTimeSec: ev.relTimeSec });
          break;
        }
      }
      for (var fi = 0; fi < frames.length; fi++) {
        var cbt = frames[fi] && frames[fi].combat;
        if (cbt && (cbt.weapons_firing || cbt.firing)) {
          out.push({ key: 'fire', label: fr ? '1er tir' : '1st Shot', frameIndex: fi, relTimeSec: frames[fi].relTimeSec || 0 });
          break;
        }
      }

      // 3. Race Start/Finish gate
      var rtObj = (track.id === state.activePlayerId) ? state.raceTelemetry : track.raceTelemetry;
      if (rtObj && Array.isArray(rtObj.laps) && rtObj.laps.length > 0) {
        var lp0 = rtObj.laps[0];
        if (lp0 && typeof lp0.startIndex === 'number') {
          var lFr = frames[Math.max(0, Math.min(frames.length - 1, lp0.startIndex))];
          out.push({ key: 'sf', label: fr ? 'Passage S/F' : 'S/F Gate', frameIndex: lp0.startIndex, relTimeSec: lFr ? lFr.relTimeSec : 0 });
        }
      }

      // Deduplicate & cap at 3
      var seen = Object.create(null);
      var clean = [];
      for (var k = 0; k < out.length && clean.length < 3; k++) {
        if (!seen[out[k].key]) {
          seen[out[k].key] = true;
          clean.push(out[k]);
        }
      }
      return clean;
    }

    function updateSyncBarUi(track) {
      var fr = state.language === 'fr';
      var relSec = track ? getTrackRelativeSecAtMaster(track, state.masterTimeMs) : 0;
      var clip = track ? selectActiveClipForTrack(track, relSec) : null;
      if (els.videoSyncBadge) {
        if (!clip) {
          els.videoSyncBadge.textContent = '--';
          els.videoSyncBadge.setAttribute('data-sync-status', 'none');
        } else if (clip.syncStatus === 'synced') {
          els.videoSyncBadge.textContent = fr ? 'Sync' : 'Synced';
          els.videoSyncBadge.setAttribute('data-sync-status', 'synced');
        } else if (clip.syncStatus === 'presynced') {
          els.videoSyncBadge.textContent = fr ? 'Pr\u00e9-sync \u00b7 v\u00e9rifier' : 'Pre-synced \u00b7 check';
          els.videoSyncBadge.setAttribute('data-sync-status', 'presynced');
        } else {
          els.videoSyncBadge.textContent = fr ? '\u00c0 sync' : 'Unsynced';
          els.videoSyncBadge.setAttribute('data-sync-status', 'manual');
        }
      }
      if (els.videoOffsetReadout) {
        var offVal = clip ? Math.round(clip.offsetMs || 0) : 0;
        var sign = offVal >= 0 ? '+' : '';
        els.videoOffsetReadout.textContent = sign + offVal + ' ms';
      }
      if (els.videoOffsetMsInput && document.activeElement !== els.videoOffsetMsInput) {
        els.videoOffsetMsInput.value = String(clip ? Math.round(clip.offsetMs || 0) : 0);
      }
      if (els.btnVideoSyncToggle) {
        var dotState = 'none';
        if (clip) {
          dotState = clip.syncStatus === 'synced' ? 'synced' : (clip.syncStatus === 'presynced' ? 'approx' : 'none');
        }
        els.btnVideoSyncToggle.setAttribute('data-sync-dot', dotState);
      }
      updateVideoSyncClockAndScrub(track, clip);
      if (els.videoDiagReadout) {
        var driftTxt = Math.round(rt.videoLastDriftMs || 0) + ' ms';
        var ratioTxt = (clip && clip.sourceRatio) ? clip.sourceRatio : '--';
        els.videoDiagReadout.textContent = 'VFR ' + driftTxt + ' \u00b7 ' + ratioTxt;
      }
      if (els.videoSyncEventBtns && track) {
        var evs = collectSyncEventsForTrack(track);
        var html = '';
        for (var i = 0; i < evs.length; i++) {
          html += '<button type="button" class="mini-btn vid-ev-btn" data-vid-ev-fi="' + evs[i].frameIndex + '" title="' + fmtClock(evs[i].relTimeSec) + '">' + escapeHtml(evs[i].label) + '</button>';
        }
        els.videoSyncEventBtns.innerHTML = html;
        var btns = els.videoSyncEventBtns.querySelectorAll('.vid-ev-btn[data-vid-ev-fi]');
        for (var b = 0; b < btns.length; b++) {
          btns[b].addEventListener('click', function () {
            var fi = parseInt(this.getAttribute('data-vid-ev-fi'), 10);
            if (isFinite(fi)) {
              if (track.id !== state.activePlayerId && actions.selectPlayer) {
                actions.selectPlayer(track.id);
              }
              actions.pause();
              actions.seek(fi);
            }
          });
        }
      }
    }

    function renderVideoHudText() {
      if (!state.dataset || !Array.isArray(state.dataset.frames) || !state.dataset.frames.length) return '';
      var f = state.dataset.frames[Math.max(0, Math.min(state.dataset.frames.length - 1, state.currentIndex || 0))];
      if (!f) return '';
      var parts = [];
      var spd = (typeof f.speedMps === 'number' && isFinite(f.speedMps)) ? Math.round(f.speedMps) : null;
      if (spd !== null) parts.push(spd + ' m/s');
      var gCur = (f.movement && typeof f.movement.g_current === 'number' && isFinite(f.movement.g_current)) ? f.movement.g_current : null;
      if (gCur !== null) parts.push(gCur.toFixed(1) + ' G');
      var veh = f.vehicle || {};
      var act = f.actor || {};
      if (typeof veh.shield_level === 'number' && isFinite(veh.shield_level)) {
        parts.push('SH ' + Math.round(veh.shield_level * 100) + '%');
      }
      if (typeof veh.health === 'number' && isFinite(veh.health)) {
        parts.push('HL ' + Math.round(veh.health * 100) + '%');
      } else if (typeof act.health === 'number' && isFinite(act.health)) {
        parts.push('HP ' + Math.round(act.health) + '%');
        if (typeof act.heart_rate === 'number' && isFinite(act.heart_rate)) parts.push(Math.round(act.heart_rate) + ' BPM');
      }
      if (state.raceTelemetry && Array.isArray(state.raceTelemetry.deltaSeries) && typeof state.raceTelemetry.deltaSeries[state.currentIndex] === 'number' && isFinite(state.raceTelemetry.deltaSeries[state.currentIndex])) {
        var dtS = state.raceTelemetry.deltaSeries[state.currentIndex];
        parts.push('\u0394t ' + (dtS >= 0 ? '+' : '') + dtS.toFixed(2) + 's');
      }
      return parts.join(' \u00b7 ');
    }

    function updateVideoHudOverlay() {
      if (!els.videoHudOverlay) return;
      if (!state.videoHudOverlay || !getDisplayedVideoTrack()) {
        els.videoHudOverlay.classList.add('hidden');
        return;
      }
      var txt = renderVideoHudText();
      els.videoHudOverlay.textContent = txt || '--';
      els.videoHudOverlay.classList.remove('hidden');
    }

    function showVideoStatusMessage(msg, isError) {
      if (!els.videoStatusOverlay) return;
      if (!msg) {
        els.videoStatusOverlay.classList.add('hidden');
        els.videoStatusOverlay.textContent = '';
        els.videoStatusOverlay.removeAttribute('data-tone');
        return;
      }
      els.videoStatusOverlay.textContent = msg;
      els.videoStatusOverlay.setAttribute('data-tone', isError ? 'error' : 'info');
      els.videoStatusOverlay.classList.remove('hidden');
    }

    function bindVideoElementSource(track, clip) {
      var v = els.localVideoPlayer;
      if (!v) return;
      var slotKey = (track && clip && clip.objectUrl) ? (track.id + '|' + clip.id + '|' + clip.objectUrl) : null;
      if (rt.activeVideoSlotKey === slotKey) return;
      rt.activeVideoSlotKey = slotKey;
      showVideoStatusMessage('', false);
      if (!slotKey) {
        if (!v.paused) { try { v.pause(); } catch (_e) {} }
        v.removeAttribute('src');
        try { v.load(); } catch (_e) {}
        return;
      }
      if (!v.paused) { try { v.pause(); } catch (_e) {} }
      v.src = clip.objectUrl;
      v.muted = Boolean(state.videoMuted);
      try { v.load(); } catch (_e) {}
      if (clip.cropMode && clip.cropMode !== state.videoCropMode) {
        state.videoCropMode = clip.cropMode;
      }
      if (state.videoLayout === 'popout') {
        postActiveClipToPopout();
      }
    }

    function updateVideoSyncClockAndScrub(track, clip) {
      var v = els.localVideoPlayer;
      var curV = (v && isFinite(v.currentTime)) ? Math.max(0, v.currentTime) : 0;
      var durV = (clip && typeof clip.durationSec === 'number' && isFinite(clip.durationSec) && clip.durationSec > 0)
        ? clip.durationSec
        : ((v && isFinite(v.duration) && v.duration > 0) ? v.duration : 0);
      var relM = track ? Math.max(0, getTrackRelativeSecAtMaster(track, state.masterTimeMs)) : 0;
      if (els.videoSyncScrub) {
        var maxS = durV > 0 ? durV : 100;
        if (Math.abs(Number(els.videoSyncScrub.max) - maxS) > 0.2) {
          els.videoSyncScrub.max = String(Math.round(maxS * 100) / 100);
        }
        if (document.activeElement !== els.videoSyncScrub) {
          els.videoSyncScrub.value = String(Math.round(Math.min(maxS, curV) * 100) / 100);
        }
      }
      if (els.videoSyncClockReadout) {
        els.videoSyncClockReadout.textContent = 'V ' + fmtClock(curV) + ' \u00b7 M ' + fmtClock(relM);
      }
    }

    function syncVideoPlayback(forceSeek, opts) {
      var o = opts || {};
      var v = els.localVideoPlayer;
      var tr = getDisplayedVideoTrack();
      if (!tr) {
        rt.videoOutOfRange = false;
        // Single Video Slot: pause immediately when switching to a track without video
        if (v && !v.paused) { try { v.pause(); } catch (_e) {} }
        bindVideoElementSource(null, null);
        applyVideoShellAttributes();
        if (state.videoLayout === 'popout') postToPopout({ type: 'video_detach' });
        return;
      }

      var relSec = getTrackRelativeSecAtMaster(tr, state.masterTimeMs);
      var clip = selectActiveClipForTrack(tr, relSec);
      if (!clip || !clip.objectUrl) {
        rt.videoOutOfRange = false;
        if (v && !v.paused) { try { v.pause(); } catch (_e) {} }
        applyVideoShellAttributes();
        return;
      }

      bindVideoElementSource(tr, clip);
      videoOnlyScrubbed = false;
      var targetSec = relSec + ((clip.offsetMs || 0) / 1000.0);
      var dur = (typeof clip.durationSec === 'number' && isFinite(clip.durationSec) && clip.durationSec > 0)
        ? clip.durationSec
        : ((v && isFinite(v.duration) && v.duration > 0) ? v.duration : null);
      var outOfRange = (targetSec < -0.05) || (dur !== null && targetSec > dur + 0.05);
      var clampedSec = Math.max(0, dur !== null ? Math.min(dur, targetSec) : targetSec);
      rt.videoOutOfRange = outOfRange;

      var hudTxt = state.videoHudOverlay ? renderVideoHudText() : '';
      if (state.videoLayout === 'popout') {
        if (v && !v.paused) { try { v.pause(); } catch (_e) {} }
        postToPopout({
          type: 'video_sync',
          targetSec: clampedSec,
          outOfRange: outOfRange,
          playing: Boolean(state.playing),
          playbackRate: state.playbackRate || 1,
          forceSeek: Boolean(forceSeek),
          cropMode: state.videoCropMode,
          muted: Boolean(state.videoMuted),
          hudVisible: Boolean(state.videoHudOverlay),
          hudText: hudTxt
        });
        return;
      }

      if (!v) return;
      if (outOfRange) {
        if (!v.paused) { try { v.pause(); } catch (_e) {} }
        if (forceSeek && Math.abs((isFinite(v.currentTime) ? v.currentTime : 0) - clampedSec) > 0.04) {
          try { v.currentTime = clampedSec; } catch (_e) {}
        }
        var frMsg = targetSec < 0
          ? ('Hors couverture vid\u00e9o (' + targetSec.toFixed(1) + ' s avant d\u00e9but vid\u00e9o)')
          : ('Hors couverture vid\u00e9o (apr\u00e8s fin vid\u00e9o)');
        var enMsg = targetSec < 0
          ? ('Outside video coverage (' + targetSec.toFixed(1) + ' s before video start)')
          : ('Outside video coverage (past video end)');
        showVideoStatusMessage(state.language === 'fr' ? frMsg : enMsg, false);
        updateVideoSyncClockAndScrub(tr, clip);
        updateVideoHudOverlay();
        return;
      }
      if (els.videoStatusOverlay && els.videoStatusOverlay.getAttribute('data-tone') !== 'error') {
        showVideoStatusMessage('', false);
      }

      // Mode Eco Scrub Snap: skip interactive video seeks until slider release
      if (o.interactive) {
        if (state.videoEcoMode) {
          updateVideoHudOverlay();
          return;
        }
        var nowSc = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        if ((nowSc - (rt.videoLastScrubSeekMs || 0)) < 180) {
          updateVideoHudOverlay();
          return;
        }
        rt.videoLastScrubSeekMs = nowSc;
      }

      var curRate = Math.max(0.25, Math.min(4.0, Number(state.playbackRate) || 1));
      if (Math.abs((v.playbackRate || 1) - curRate) > 0.01) {
        try { v.playbackRate = curRate; } catch (_e) {}
      }

      var curT = isFinite(v.currentTime) ? v.currentTime : 0;
      var driftSec = clampedSec - curT;
      rt.videoLastDriftMs = driftSec * 1000.0;

      if (state.playing) {
        var nowV = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        // Avoid redundant seek on Play/Resume when already within 45 ms so browser does not drop readyState and stall
        var needSeek = (forceSeek && Math.abs(driftSec) > 0.045) ||
          (Math.abs(driftSec) > VFR_DEADBAND_SEC && (nowV - (rt.videoLastVfrCorrectMs || 0)) >= 400);
        if (needSeek) {
          rt.videoLastVfrCorrectMs = nowV;
          try { v.currentTime = clampedSec; } catch (_e) {}
        }
        if (v.paused) {
          var playRes = v.play();
          if (playRes && typeof playRes.catch === 'function') playRes.catch(function () {});
        }
      } else {
        if (!v.paused) { try { v.pause(); } catch (_e) {} }
        if (forceSeek || Math.abs(driftSec) > 0.015) {
          try { v.currentTime = clampedSec; } catch (_e) {}
        }
      }

      if (els.videoDiagReadout && state.experienceMode === 'lab') {
        var rTxt = (clip && clip.sourceRatio) ? clip.sourceRatio : '--';
        els.videoDiagReadout.textContent = 'VFR ' + Math.round(rt.videoLastDriftMs) + ' ms \u00b7 ' + rTxt;
      }
      updateVideoSyncClockAndScrub(tr, clip);
      updateVideoHudOverlay();
    }

    function matchManifestClipForFile(track, file) {
      if (!track || !Array.isArray(track.pendingVideoClips) || !track.pendingVideoClips.length || !file) return null;
      var fnLow = sanitizeBasename(file.name).toLowerCase();
      for (var i = 0; i < track.pendingVideoClips.length; i++) {
        var pc = track.pendingVideoClips[i];
        if (!pc) continue;
        var nameOk = pc.filename && pc.filename.toLowerCase() === fnLow;
        var sizeOk = (pc.sizeBytes === null || pc.sizeBytes === undefined || !isFinite(file.size) || Math.abs(pc.sizeBytes - file.size) <= 4096);
        if (nameOk && sizeOk) {
          track.pendingVideoClips.splice(i, 1);
          return pc;
        }
      }
      return null;
    }

    function computeAutoOffsetForFile(track, file, durationSec, containerMeta) {
      var startMs = getTrackLocalStartUtcMs(track);
      if (startMs === null) {
        return { offsetMs: 0, syncLevel: 3, syncStatus: 'manual', matchSource: null, needsDurationRefine: false };
      }
      var durSec = (typeof durationSec === 'number' && isFinite(durationSec) && durationSec > 0)
        ? durationSec
        : ((containerMeta && typeof containerMeta.durationSec === 'number' && isFinite(containerMeta.durationSec) && containerMeta.durationSec > 0)
          ? containerMeta.durationSec
          : null);
      var maxWinMs = 6 * 3600 * 1000;
      var fnTs = (A.videoAutoSync && typeof A.videoAutoSync.parseVideoFilenameTimestamp === 'function')
        ? A.videoAutoSync.parseVideoFilenameTimestamp(file && file.name)
        : null;
      var hasLastMod = Boolean(file && typeof file.lastModified === 'number' && isFinite(file.lastModified) && file.lastModified > 0);

      if (fnTs) {
        if (fnTs.isEndTime) {
          if (durSec !== null) {
            var estEndStart = fnTs.stampMs - (durSec * 1000.0);
            var diffEnd = startMs - estEndStart;
            if (Math.abs(diffEnd) <= maxWinMs) {
              return { offsetMs: Math.round(diffEnd), syncLevel: 2, syncStatus: 'presynced', matchSource: fnTs.kind, needsDurationRefine: false };
            }
          } else {
            return { offsetMs: 0, syncLevel: 2, syncStatus: 'presynced', matchSource: fnTs.kind, needsDurationRefine: true };
          }
        } else if (fnTs.ambiguousEnd) {
          if (durSec !== null && hasLastMod) {
            var errStartNamed = Math.abs(file.lastModified - (fnTs.stampMs + durSec * 1000.0));
            var errEndNamed = Math.abs(file.lastModified - fnTs.stampMs);
            var chosenStart = (errEndNamed + 3000 < errStartNamed) ? (fnTs.stampMs - durSec * 1000.0) : fnTs.stampMs;
            var diffAmb = startMs - chosenStart;
            if (Math.abs(diffAmb) <= maxWinMs) {
              return { offsetMs: Math.round(diffAmb), syncLevel: 2, syncStatus: 'presynced', matchSource: fnTs.kind, needsDurationRefine: false };
            }
          } else if (Math.abs(startMs - fnTs.stampMs) <= maxWinMs) {
            return { offsetMs: Math.round(startMs - fnTs.stampMs), syncLevel: 2, syncStatus: 'presynced', matchSource: fnTs.kind, needsDurationRefine: durSec === null };
          }
        } else {
          var estObsStart = fnTs.stampMs;
          if (durSec !== null && hasLastMod) {
            var endBasedStart = file.lastModified - (durSec * 1000.0);
            if (endBasedStart >= fnTs.stampMs - 2000 && endBasedStart <= fnTs.stampMs + 15000) {
              estObsStart = endBasedStart;
            }
          }
          var diffObs = startMs - estObsStart;
          if (Math.abs(diffObs) <= maxWinMs) {
            return { offsetMs: Math.round(diffObs), syncLevel: 2, syncStatus: 'presynced', matchSource: fnTs.kind, needsDurationRefine: durSec === null };
          }
        }
      }

      if (containerMeta && typeof containerMeta.creationTimeUtcMs === 'number' && isFinite(containerMeta.creationTimeUtcMs)) {
        var cMs = containerMeta.creationTimeUtcMs;
        if (Math.abs(startMs - cMs) <= maxWinMs) {
          return { offsetMs: Math.round(startMs - cMs), syncLevel: 2, syncStatus: 'presynced', matchSource: 'container_meta', needsDurationRefine: false };
        }
        if (durSec !== null && Math.abs(startMs - (cMs - durSec * 1000.0)) <= maxWinMs) {
          return { offsetMs: Math.round(startMs - (cMs - durSec * 1000.0)), syncLevel: 2, syncStatus: 'presynced', matchSource: 'container_meta_end', needsDurationRefine: false };
        }
      }

      if (hasLastMod) {
        if (durSec !== null) {
          var estModStart = file.lastModified - (durSec * 1000.0);
          var diffMod = startMs - estModStart;
          if (Math.abs(diffMod) <= maxWinMs) {
            return { offsetMs: Math.round(diffMod), syncLevel: 2, syncStatus: 'presynced', matchSource: 'mtime', needsDurationRefine: false };
          }
        } else if (Math.abs(startMs - file.lastModified) <= maxWinMs) {
          return { offsetMs: 0, syncLevel: 2, syncStatus: 'presynced', matchSource: 'mtime', needsDurationRefine: true };
        }
      }

      return { offsetMs: 0, syncLevel: 3, syncStatus: 'manual', matchSource: null, needsDurationRefine: false };
    }

    function setSyncLoadingOverlay(visible, titleText, subText, pct) {
      if (!els.videoSyncLoadingOverlay) return;
      els.videoSyncLoadingOverlay.classList.toggle('hidden', !visible);
      if (els.videoSyncLoadingTitle && titleText) {
        els.videoSyncLoadingTitle.textContent = titleText;
      }
      if (els.videoSyncLoadingSub && typeof subText === 'string') {
        els.videoSyncLoadingSub.textContent = subText;
      }
      if (els.videoSyncLoadingProgress && typeof pct === 'number' && isFinite(pct)) {
        els.videoSyncLoadingProgress.value = Math.max(0, Math.min(100, Math.round(pct)));
      }
    }

    function setAutoSyncUi(statusText, tone, nextRadiusSec, busy) {
      var fr = state.language === 'fr';
      autoSyncBusy = Boolean(busy);
      autoSyncNextRadius = (typeof nextRadiusSec === 'number' && isFinite(nextRadiusSec)) ? nextRadiusSec : null;
      if (!autoSyncBusy) {
        setSyncLoadingOverlay(false);
      }
      if (els.btnVideoAutoSync) {
        els.btnVideoAutoSync.disabled = autoSyncBusy;
      }
      if (els.btnVideoAutoSyncCancel) {
        els.btnVideoAutoSyncCancel.classList.toggle('hidden', !autoSyncBusy);
      }
      if (els.btnVideoAutoSyncExpand) {
        if (!autoSyncBusy && autoSyncNextRadius !== null) {
          var expLabel = autoSyncNextRadius >= 300
            ? (fr ? '\u00c9largir \u00b15 min' : 'Expand \u00b15 min')
            : (autoSyncNextRadius >= 120
              ? (fr ? '\u00c9largir \u00b12 min' : 'Expand \u00b12 min')
              : (fr ? '\u00c9largir \u00b130 s' : 'Expand \u00b130s'));
          els.btnVideoAutoSyncExpand.textContent = expLabel;
          els.btnVideoAutoSyncExpand.setAttribute('data-next-radius', String(autoSyncNextRadius));
          els.btnVideoAutoSyncExpand.classList.remove('hidden');
        } else {
          els.btnVideoAutoSyncExpand.classList.add('hidden');
          els.btnVideoAutoSyncExpand.removeAttribute('data-next-radius');
        }
      }
      if (els.videoAutoSyncStatus) {
        if (statusText) {
          els.videoAutoSyncStatus.textContent = statusText;
          if (tone) els.videoAutoSyncStatus.setAttribute('data-tone', tone);
          else els.videoAutoSyncStatus.removeAttribute('data-tone');
          els.videoAutoSyncStatus.classList.remove('hidden');
        } else {
          els.videoAutoSyncStatus.textContent = '';
          els.videoAutoSyncStatus.removeAttribute('data-tone');
          els.videoAutoSyncStatus.classList.add('hidden');
        }
      }
    }

    function cancelVideoAutoSync(silent) {
      var wasBusy = autoSyncBusy;
      if (autoSyncAbort) {
        try { autoSyncAbort.abort(); } catch (_e) {}
        autoSyncAbort = null;
      }
      if (els.autoSyncProbeVideo) {
        try { els.autoSyncProbeVideo.pause(); } catch (_e) {}
      }
      setSyncLoadingOverlay(false);
      if (wasBusy) {
        var fr = state.language === 'fr';
        setAutoSyncUi(silent ? '' : (fr ? 'Auto-Sync annul\u00e9.' : 'Auto-Sync cancelled.'), silent ? '' : 'warn', null, false);
      }
      return wasBusy;
    }

    function resetAutoSyncSession(clearUi) {
      if (autoSyncBusy) cancelVideoAutoSync(true);
      autoSyncSession = null;
      autoSyncNextRadius = null;
      if (clearUi) setAutoSyncUi('', '', null, false);
    }

    function formatRadiusLabel(radiusSec) {
      return radiusSec >= 60 ? ('\u00b1' + Math.round(radiusSec / 60) + ' min') : ('\u00b1' + radiusSec + ' s');
    }

    async function runAutoSync(radiusSecOverride, opts) {
      var o = opts || {};
      var fr = state.language === 'fr';
      var tr = getDisplayedVideoTrack();
      if (!tr || !tr.dataset || !Array.isArray(tr.dataset.frames) || tr.dataset.frames.length < 2) {
        return { status: 'error', reason: 'no_track' };
      }
      var relSec = getTrackRelativeSecAtMaster(tr, state.masterTimeMs);
      var clip = selectActiveClipForTrack(tr, relSec);
      if (!clip || !clip.objectUrl) return { status: 'error', reason: 'no_clip' };
      if (!A.videoAutoSync || !els.autoSyncProbeVideo) {
        return { status: 'error', reason: 'autosync_unavailable' };
      }

      if (autoSyncBusy) cancelVideoAutoSync(true);
      if (state.playing && actions.pause) actions.pause();

      var radiusSec = (typeof radiusSecOverride === 'number' && isFinite(radiusSecOverride) && radiusSecOverride > 0)
        ? Math.min(300, Math.round(radiusSecOverride))
        : 30;
      var sessKey = tr.id + '|' + clip.id + '|' + clip.objectUrl;
      var isExpand = Boolean(autoSyncSession && autoSyncSession.key === sessKey && radiusSec > (autoSyncSession.lastRadiusSec || 0));

      if (!isExpand) {
        var telSeries = A.videoAutoSync.extractTelemetryAngularSeries(tr.dataset.frames, state.camConvention);
        var prefRel = o.isImportAuto ? null : relSec;
        var anchors = A.videoAutoSync.selectAnchorWindows(telSeries, prefRel, { windowSec: 12.0 });
        if (!anchors.primary) {
          var noMotMsg = fr
            ? 'Pas assez de mouvement cam\u00e9ra dans le replay pour l\u2019Auto-Sync.'
            : 'Not enough camera motion in replay for Auto-Sync.';
          setAutoSyncUi(noMotMsg, 'warn', null, false);
          autoSyncLastResult = { status: 'no_motion', radiusSec: radiusSec, nextRadiusSec: null };
          return autoSyncLastResult;
        }
        var baseOffSec = (clip.offsetMs || 0) / 1000.0;
        if (videoOnlyScrubbed && !rt.videoOutOfRange && els.localVideoPlayer && els.localVideoPlayer.readyState >= 2 && isFinite(els.localVideoPlayer.currentTime)) {
          var vCur = els.localVideoPlayer.currentTime;
          var expectedVid = relSec + baseOffSec;
          if (Math.abs(vCur - expectedVid) > 0.5) {
            baseOffSec = vCur - relSec;
          }
        }
        autoSyncSession = {
          key: sessKey,
          telSeries: telSeries,
          anchorWin: anchors.primary,
          fallbackAnchorWin: anchors.fallback || null,
          baseOffsetSec: baseOffSec,
          cachedVidSamples: [],
          scannedIntervals: [],
          lastRadiusSec: 0
        };
      }

      var fileDur = (typeof clip.durationSec === 'number' && isFinite(clip.durationSec) && clip.durationSec > 0)
        ? clip.durationSec
        : ((els.localVideoPlayer && isFinite(els.localVideoPlayer.duration) && els.localVideoPlayer.duration > 0) ? els.localVideoPlayer.duration : null);

      var ctrl = new AbortController();
      autoSyncAbort = ctrl;
      var loadTitle = o.isImportAuto
        ? (fr ? 'Synchronisation vid\u00e9o automatique\u2026' : 'Auto-syncing video\u2026')
        : (fr ? 'Auto-Sync vid\u00e9o en cours\u2026' : 'Running video Auto-Sync\u2026');

      async function runStage(stageRad) {
        var rLbl = formatRadiusLabel(stageRad);
        setAutoSyncUi((fr ? 'Analyse ' : 'Scanning ') + rLbl + ' (0%)\u2026', 'busy', null, true);
        setSyncLoadingOverlay(true, loadTitle, (fr ? 'Analyse ' : 'Scanning ') + rLbl + ' \u00b7 0%', 0);
        return await A.videoAutoSync.runProgressiveAutoSyncStage({
          probeVideo: els.autoSyncProbeVideo,
          objectUrl: clip.objectUrl,
          fileDurationSec: fileDur,
          telSeries: autoSyncSession.telSeries,
          anchorWin: autoSyncSession.anchorWin,
          fallbackAnchorWin: autoSyncSession.fallbackAnchorWin || null,
          baseOffsetSec: autoSyncSession.baseOffsetSec,
          radiusSec: stageRad,
          sessionState: autoSyncSession,
          signal: ctrl.signal,
          forceSeekFallback: Boolean(o.forceSeekFallback),
          onProgress: function (pct, phase) {
            if (ctrl.signal.aborted) return;
            var pLbl = phase === 'fine'
              ? (fr ? 'Raffinement ' : 'Refining ')
              : ((fr ? 'Analyse ' : 'Scanning ') + rLbl + ' ');
            setAutoSyncUi(pLbl + '(' + pct + '%)\u2026', 'busy', null, true);
            setSyncLoadingOverlay(true, loadTitle, pLbl.trim() + ' \u00b7 ' + pct + '%', pct);
          }
        });
      }

      var res;
      if (!isExpand && !o.isImportAuto && radiusSec === 30) {
        res = await runStage(6);
        if (res.status === 'not_found' && !ctrl.signal.aborted) {
          res = await runStage(30);
        }
      } else {
        res = await runStage(radiusSec);
      }

      var finalRadLbl = formatRadiusLabel(res.radiusSec || radiusSec);
      if (autoSyncAbort === ctrl) autoSyncAbort = null;
      autoSyncLastResult = res;
      setSyncLoadingOverlay(false);

      if (res.status === 'found') {
        setVideoOffsetMs(res.offsetMs, { markSynced: true, fromAutoSync: true });
        var sign = res.offsetMs >= 0 ? '+' : '';
        var okMsg = 'Auto-Sync \u2713 (' + sign + res.offsetMs + ' ms \u00b7 ' + res.confidencePct + '%)';
        setAutoSyncUi(okMsg, 'ok', null, false);
        autoSyncSession = null;
        state.videoSyncBarOpen = false;
        applyVideoShellAttributes();
        if (actions.showNoticeToast) {
          actions.showNoticeToast(okMsg, 'info', { durationMs: 4200 });
        }
        return res;
      }

      if (res.status === 'not_found') {
        if (o.isImportAuto) {
          state.videoSyncBarOpen = true;
          applyVideoShellAttributes();
        }
        if (res.nextRadiusSec !== null) {
          var nextLbl = formatRadiusLabel(res.nextRadiusSec);
          var nfMsg = fr
            ? ('Non trouv\u00e9 dans ' + finalRadLbl + '. \u00c9largir \u00e0 ' + nextLbl + ' ?')
            : ('Not found within ' + finalRadLbl + '. Expand to ' + nextLbl + '?');
          setAutoSyncUi(nfMsg, 'warn', res.nextRadiusSec, false);
        } else {
          var endMsg = fr
            ? 'Introuvable (\u00b15 min). Rapprochez \u00ab Vid\u00e9o seule \u00bb ou cliquez \u00ab Aligner ici \u00bb.'
            : 'Not found (\u00b15 min). Nudge \u201cVideo only\u201d slider or click \u201cAlign Here\u201d.';
          setAutoSyncUi(endMsg, 'warn', null, false);
        }
        return res;
      }

      if (res.status === 'cancelled') {
        if (o.isImportAuto) {
          state.videoSyncBarOpen = true;
          applyVideoShellAttributes();
        }
        setAutoSyncUi(fr ? 'Auto-Sync annul\u00e9.' : 'Auto-Sync cancelled.', 'warn', null, false);
        return res;
      }

      if (res.status === 'no_motion') {
        setAutoSyncUi(fr ? 'Pas assez de mouvement cam\u00e9ra.' : 'Not enough camera motion.', 'warn', null, false);
        return res;
      }

      setAutoSyncUi(fr ? ('Erreur Auto-Sync : ' + (res.reason || 'inconnue')) : ('Auto-Sync error: ' + (res.reason || 'unknown')), 'err', null, false);
      return res;
    }

    function maybeTriggerImportAutoSync(track, clip) {
      if (!track || !clip || !clip.objectUrl || clip._importAutoSyncStarted) return;
      if (clip.syncLevel === 1 || clip.userEditedOffset || clip._autoSyncOnImport === false) return;
      if (!A.videoAutoSync || !els.autoSyncProbeVideo) return;
      var disp = getDisplayedVideoTrack();
      if (!disp || disp.id !== track.id) return;
      var dur = (typeof clip.durationSec === 'number' && isFinite(clip.durationSec) && clip.durationSec > 0)
        ? clip.durationSec
        : ((els.localVideoPlayer && isFinite(els.localVideoPlayer.duration) && els.localVideoPlayer.duration > 0) ? els.localVideoPlayer.duration : null);
      if (dur === null || dur < 3.0) return;
      if (!track.dataset || !Array.isArray(track.dataset.frames) || track.dataset.frames.length < 4) return;
      var telSeries = A.videoAutoSync.extractTelemetryAngularSeries(track.dataset.frames, state.camConvention);
      var anchors = A.videoAutoSync.selectAnchorWindows(telSeries, null, { windowSec: 12.0 });
      if (!anchors.primary) return;
      clip._importAutoSyncStarted = true;
      var startRad = (clip.syncLevel === 2) ? 6 : 15;
      runAutoSync(startRad, { isImportAuto: true }).catch(function () {
        setSyncLoadingOverlay(false);
      });
    }

    function getAutoSyncState() {
      return {
        busy: Boolean(autoSyncBusy),
        nextRadiusSec: autoSyncNextRadius,
        lastResult: autoSyncLastResult,
        scannedIntervals: autoSyncSession && Array.isArray(autoSyncSession.scannedIntervals)
          ? autoSyncSession.scannedIntervals.map(function (iv) { return [iv[0], iv[1]]; })
          : []
      };
    }

    function suggestEcoModeIfHeavy() {
      if (state.videoEcoMode) return;
      var totalFrames = 0;
      for (var i = 0; i < state.players.length; i++) {
        var f = state.players[i] && state.players[i].dataset && state.players[i].dataset.frames;
        if (f) totalFrames += f.length;
      }
      if (state.players.length >= 6 || totalFrames >= 10000) {
        if (actions.showNoticeToast) {
          actions.showNoticeToast(
            state.language === 'fr'
              ? 'Session lourde avec vid\u00e9o : activez le Mode \u00c9co (60 FPS \u00b7 DPR 1.0 \u00b7 Scrub Snap) pour une fluidit\u00e9 optimale.'
              : 'Heavy session with video: enable Eco Mode (60 FPS \u00b7 DPR 1.0 \u00b7 Scrub Snap) for best smoothness.',
            'info',
            { durationMs: 6000 }
          );
        }
      }
    }

    function removeMissingNoticeFor(trackId, filename) {
      if (!Array.isArray(state.missingVideoNotices) || !state.missingVideoNotices.length) return;
      var fnLow = String(filename || '').toLowerCase();
      state.missingVideoNotices = state.missingVideoNotices.filter(function (n) {
        return !(n.trackId === trackId && (!fnLow || String(n.filename || '').toLowerCase() === fnLow));
      });
      renderMissingVideoBanner();
    }

    function attachVideoFileToTrack(file, targetPlayerId, opts) {
      var o = opts || {};
      if (!file) return null;
      var track = (targetPlayerId && getTrackById(targetPlayerId)) || getActivePlayerTrack();
      if (!track) return null;
      if (!Array.isArray(track.videoClips)) track.videoClips = [];

      var cleanName = sanitizeBasename(file.name || 'local_video.mp4') || 'local_video.mp4';
      var manifestHit = o.manifestClip || matchManifestClipForFile(track, file);

      // Replace existing loaded clip unless explicitly appending multi-clip
      if (!o.appendClip) {
        for (var i = 0; i < track.videoClips.length; i++) {
          revokeClipUrl(track.videoClips[i]);
        }
        track.videoClips = [];
      }

      var objUrl = URL.createObjectURL(file);
      clipSeq++;
      var autoInfo;
      if (manifestHit) {
        var isLegacyAgentPresync = (!manifestHit.syncStatus && manifestHit.durationSec === null && !manifestHit.sourceRatio);
        if (manifestHit.syncStatus === 'presynced' || isLegacyAgentPresync) {
          autoInfo = {
            offsetMs: manifestHit.offsetMs || 0,
            syncLevel: 2,
            syncStatus: 'presynced',
            matchSource: manifestHit.matchSource || null,
            needsDurationRefine: !(typeof manifestHit.durationSec === 'number' && manifestHit.durationSec > 0)
          };
        } else if (manifestHit.syncStatus === 'manual') {
          autoInfo = {
            offsetMs: manifestHit.offsetMs || 0,
            syncLevel: 3,
            syncStatus: 'manual',
            matchSource: manifestHit.matchSource || null,
            needsDurationRefine: false
          };
        } else {
          autoInfo = {
            offsetMs: manifestHit.offsetMs || 0,
            syncLevel: 1,
            syncStatus: 'synced',
            matchSource: manifestHit.matchSource || null,
            needsDurationRefine: false
          };
        }
      } else {
        autoInfo = computeAutoOffsetForFile(track, file, o.durationSec || null, null);
      }

      var clip = {
        id: (manifestHit && manifestHit.id) ? manifestHit.id : ('vc_' + Date.now() + '_' + clipSeq),
        filename: cleanName,
        sizeBytes: (typeof file.size === 'number' && isFinite(file.size)) ? file.size : (manifestHit ? manifestHit.sizeBytes : null),
        durationSec: (manifestHit && typeof manifestHit.durationSec === 'number') ? manifestHit.durationSec : (typeof o.durationSec === 'number' ? o.durationSec : null),
        offsetMs: (typeof o.offsetMs === 'number' && isFinite(o.offsetMs)) ? Math.round(o.offsetMs) : autoInfo.offsetMs,
        sourceRatio: (manifestHit && manifestHit.sourceRatio) ? manifestHit.sourceRatio : null,
        cropMode: (manifestHit && manifestHit.cropMode === 'focus169') ? 'focus169' : (state.videoCropMode || 'fit'),
        syncLevel: autoInfo.syncLevel,
        syncStatus: autoInfo.syncStatus,
        matchSource: autoInfo.matchSource || null,
        needsDurationRefine: Boolean(autoInfo.needsDurationRefine),
        userEditedOffset: typeof o.offsetMs === 'number' && isFinite(o.offsetMs),
        _autoSyncOnImport: (o.autoSyncOnImport !== false),
        _importAutoSyncStarted: false,
        containerMeta: null,
        objectUrl: objUrl,
        file: file
      };
      track.videoClips.push(clip);
      removeMissingNoticeFor(track.id, cleanName);
      videoOnlyScrubbed = false;
      resetAutoSyncSession(true);

      // Sync bar state: collapsed for Level 1 manifest match, open for Level 2/3
      state.videoSyncBarOpen = (clip.syncLevel !== 1);
      if (clip.cropMode) state.videoCropMode = clip.cropMode;

      // Default HUD overlay follows current experience mode (§9.7)
      if (!o.keepHudPref) {
        state.videoHudOverlay = (state.experienceMode === 'debrief');
      }

      if (track.id === state.activePlayerId || state.videoPinnedPlayerId === track.id) {
        bindVideoElementSource(track, clip);
      }
      applyVideoShellAttributes();
      syncVideoPlayback(true);
      if (actions.buildPlayerRosterUI) actions.buildPlayerRosterUI();
      if (actions.renderActiveViewport) actions.renderActiveViewport();
      suggestEcoModeIfHeavy();

      if (A.videoAutoSync && typeof A.videoAutoSync.readVideoContainerMeta === 'function' && (clip.syncLevel !== 1 || clip.matchSource === 'mtime')) {
        A.videoAutoSync.readVideoContainerMeta(file).then(function (meta) {
          if (!meta || !clip.objectUrl) return;
          clip.containerMeta = meta;
          if (!clip.durationSec && typeof meta.durationSec === 'number' && isFinite(meta.durationSec) && meta.durationSec > 0) {
            clip.durationSec = meta.durationSec;
          }
          if (!clip.userEditedOffset && (clip.syncLevel === 2 || clip.syncLevel === 3)) {
            var ref = computeAutoOffsetForFile(track, file, clip.durationSec, meta);
            var changed = (ref.offsetMs !== clip.offsetMs) || (ref.syncLevel < clip.syncLevel) || (Boolean(ref.needsDurationRefine) !== clip.needsDurationRefine);
            if (changed && (ref.syncLevel <= clip.syncLevel)) {
              clip.offsetMs = ref.offsetMs;
              clip.syncLevel = ref.syncLevel;
              clip.syncStatus = ref.syncStatus;
              clip.matchSource = ref.matchSource || clip.matchSource;
              clip.needsDurationRefine = Boolean(ref.needsDurationRefine);
              if (getDisplayedVideoTrack() && getDisplayedVideoTrack().id === track.id) {
                updateSyncBarUi(track);
                syncVideoPlayback(true);
              }
            }
          }
          maybeTriggerImportAutoSync(track, clip);
        }).catch(function () {
          maybeTriggerImportAutoSync(track, clip);
        });
      }

      if (!o.silent && actions.showNoticeToast) {
        var fr = state.language === 'fr';
        var msg = fr
          ? ('Vid\u00e9o li\u00e9e \u00e0 ' + track.name + ' (' + cleanName + ')')
          : ('Video attached to ' + track.name + ' (' + cleanName + ')');
        actions.showNoticeToast(msg, 'info', { durationMs: 4500 });
      }
      return clip;
    }

    function releaseProbeVideo() {
      var pv = els.autoSyncProbeVideo;
      if (!pv) return;
      var hadSrc = Boolean((pv.hasAttribute && pv.hasAttribute('src')) || pv.src || (pv.hasAttribute && pv.hasAttribute('data-apsil-src')));
      try { pv.pause(); } catch (_e) {}
      try {
        if (pv.hasAttribute && pv.hasAttribute('src')) pv.removeAttribute('src');
        if (pv.hasAttribute && pv.hasAttribute('data-apsil-src')) pv.removeAttribute('data-apsil-src');
      } catch (_e2) {}
      if (hadSrc) {
        try { if (typeof pv.load === 'function') pv.load(); } catch (_e3) {}
      }
    }

    function detachVideoFromTrack(playerId) {
      videoOnlyScrubbed = false;
      resetAutoSyncSession(true);
      releaseProbeVideo();
      var track = (playerId && getTrackById(playerId)) || getDisplayedVideoTrack() || getActivePlayerTrack();
      if (!track) return false;
      var removed = 0;
      if (Array.isArray(track.videoClips)) {
        for (var i = 0; i < track.videoClips.length; i++) {
          if (track.videoClips[i] && track.videoClips[i].objectUrl) removed++;
          revokeClipUrl(track.videoClips[i]);
        }
        track.videoClips = [];
      }
      if (state.videoPinnedPlayerId === track.id) {
        state.videoPinnedPlayerId = null;
      }
      rt.activeVideoSlotKey = null;
      syncVideoPlayback(true);
      if (actions.buildPlayerRosterUI) actions.buildPlayerRosterUI();
      if (actions.renderActiveViewport) actions.renderActiveViewport();
      return removed > 0;
    }

    function detachAllVideos() {
      resetAutoSyncSession(true);
      releaseProbeVideo();
      var total = 0;
      for (var i = 0; i < state.players.length; i++) {
        var tr = state.players[i];
        if (!tr || !Array.isArray(tr.videoClips)) continue;
        for (var j = 0; j < tr.videoClips.length; j++) {
          if (tr.videoClips[j] && tr.videoClips[j].objectUrl) total++;
          revokeClipUrl(tr.videoClips[j]);
        }
        tr.videoClips = [];
      }
      state.videoPinnedPlayerId = null;
      state.missingVideoNotices = [];
      rt.activeVideoSlotKey = null;
      renderMissingVideoBanner();
      syncVideoPlayback(true);
      return total;
    }

    function reassignDisplayedVideoToPlayer(newPlayerId) {
      resetAutoSyncSession(true);
      var src = getDisplayedVideoTrack();
      var dst = getTrackById(newPlayerId);
      if (!src || !dst || src.id === dst.id) return false;
      if (!Array.isArray(src.videoClips) || !src.videoClips.length) return false;
      if (!Array.isArray(dst.videoClips)) dst.videoClips = [];
      for (var i = 0; i < dst.videoClips.length; i++) revokeClipUrl(dst.videoClips[i]);
      dst.videoClips = src.videoClips.slice();
      src.videoClips = [];
      if (state.videoPinnedPlayerId === src.id) state.videoPinnedPlayerId = dst.id;
      rt.activeVideoSlotKey = null;
      if (dst.id !== state.activePlayerId && !state.videoPinnedPlayerId) {
        state.videoPinnedPlayerId = dst.id;
      }
      applyVideoShellAttributes();
      syncVideoPlayback(true);
      if (actions.buildPlayerRosterUI) actions.buildPlayerRosterUI();
      return true;
    }

    function setVideoOffsetMs(offsetMs, opts) {
      var o = opts || {};
      var tr = (o.playerId && getTrackById(o.playerId)) || getDisplayedVideoTrack();
      if (!tr) return null;
      var relSec = getTrackRelativeSecAtMaster(tr, state.masterTimeMs);
      var clip = selectActiveClipForTrack(tr, relSec);
      if (!clip) return null;
      var v = Number(offsetMs);
      if (!isFinite(v)) return clip.offsetMs;
      clip.offsetMs = Math.max(-21600000, Math.min(21600000, Math.round(v)));
      if (!o.autoRefine) clip.userEditedOffset = true;
      videoOnlyScrubbed = false;
      if (!o.fromAutoSync) resetAutoSyncSession(true);
      if (o.markSynced) {
        clip.syncStatus = 'synced';
        clip.syncLevel = 1;
        clip.needsDurationRefine = false;
      }
      if (!o.keepInputRaw && els.videoOffsetMsInput) {
        els.videoOffsetMsInput.value = String(clip.offsetMs);
      }
      updateSyncBarUi(tr);
      syncVideoPlayback(true);
      return clip.offsetMs;
    }

    function nudgeVideoOffsetMs(deltaMs) {
      var tr = getDisplayedVideoTrack();
      if (!tr) return null;
      var relSec = getTrackRelativeSecAtMaster(tr, state.masterTimeMs);
      var clip = selectActiveClipForTrack(tr, relSec);
      if (!clip) return null;
      return setVideoOffsetMs((clip.offsetMs || 0) + (Number(deltaMs) || 0), { markSynced: true });
    }

    function commitVideoOnlyOffset(tr, videoSec) {
      if (!tr) return;
      var relSec = getTrackRelativeSecAtMaster(tr, state.masterTimeMs);
      var clip = selectActiveClipForTrack(tr, relSec);
      if (!clip) return;
      var newOff = Math.round((videoSec - relSec) * 1000.0);
      clip.offsetMs = Math.max(-21600000, Math.min(21600000, newOff));
      clip.userEditedOffset = true;
      clip.needsDurationRefine = false;
      if (els.videoOffsetReadout) {
        els.videoOffsetReadout.textContent = (clip.offsetMs >= 0 ? '+' : '') + clip.offsetMs + ' ms';
      }
      if (els.videoOffsetMsInput) {
        els.videoOffsetMsInput.value = String(clip.offsetMs);
      }
      updateVideoSyncClockAndScrub(tr, clip);
    }

    function nudgeVideoFrameSec(deltaSec) {
      var v = els.localVideoPlayer;
      var tr = getDisplayedVideoTrack();
      if (!v) return;
      if (state.playing && actions.pause) actions.pause();
      if (!v.paused) { try { v.pause(); } catch (_e) {} }
      var next = Math.max(0, (v.currentTime || 0) + (Number(deltaSec) || 0));
      if (isFinite(v.duration) && v.duration > 0) next = Math.min(v.duration, next);
      try { v.currentTime = next; } catch (_e) {}
      videoOnlyScrubbed = true;
      resetAutoSyncSession(false);
      commitVideoOnlyOffset(tr, next);
    }

    function seekVideoOnlyToSec(sec) {
      var v = els.localVideoPlayer;
      var tr = getDisplayedVideoTrack();
      if (!v) return;
      if (state.playing && actions.pause) actions.pause();
      if (!v.paused) { try { v.pause(); } catch (_e) {} }
      var target = Math.max(0, Number(sec) || 0);
      if (isFinite(v.duration) && v.duration > 0) target = Math.min(v.duration, target);
      try { v.currentTime = target; } catch (_e) {}
      videoOnlyScrubbed = true;
      resetAutoSyncSession(false);
      commitVideoOnlyOffset(tr, target);
    }

    function alignVideoHere() {
      var v = els.localVideoPlayer;
      var tr = getDisplayedVideoTrack();
      if (!v || !tr) return null;
      videoOnlyScrubbed = false;
      resetAutoSyncSession(true);
      var relSec = getTrackRelativeSecAtMaster(tr, state.masterTimeMs);
      var curVidSec = isFinite(v.currentTime) ? v.currentTime : 0;
      var newOff = Math.round((curVidSec - relSec) * 1000.0);
      var res = setVideoOffsetMs(newOff, { markSynced: true });
      state.videoSyncBarOpen = false;
      applyVideoShellAttributes();
      if (actions.showNoticeToast) {
        actions.showNoticeToast(
          state.language === 'fr'
            ? ('Vid\u00e9o synchronis\u00e9e sur la frame courante (' + (newOff >= 0 ? '+' : '') + newOff + ' ms).')
            : ('Video aligned to current frame (' + (newOff >= 0 ? '+' : '') + newOff + ' ms).'),
          'info',
          { durationMs: 3500 }
        );
      }
      return res;
    }

    function setVideoLayout(layout) {
      if (layout !== 'split' && layout !== 'pip' && layout !== 'popout') return state.videoLayout;
      if (layout === 'popout') {
        var proto = (typeof window !== 'undefined' && window.location) ? window.location.protocol : '';
        if (proto === 'file:' || typeof BroadcastChannel !== 'function') {
          if (actions.showNoticeToast) {
            actions.showNoticeToast(
              state.language === 'fr'
                ? 'Pop-out 2e \u00e9cran n\u00e9cessite un contexte HTTPS (ou localhost). Utilisez Split ou PiP en mode fichier local.'
                : 'Pop-out second screen requires an HTTPS (or localhost) origin. Use Split or PiP in local file mode.',
              'warn',
              { durationMs: 5500 }
            );
          }
          state.videoLayout = 'pip';
          applyVideoShellAttributes();
          syncVideoPlayback(true);
          return state.videoLayout;
        }
        ensureBroadcastChannel();
        if (!popoutWindow || popoutWindow.closed) {
          popoutWindow = window.open('video-popout.html', 'apsil_video_popout', 'width=960,height=560,resizable=yes');
        }
        if (!popoutWindow) {
          if (actions.showNoticeToast) {
            actions.showNoticeToast(
              state.language === 'fr' ? 'Popup bloqu\u00e9e par le navigateur.' : 'Pop-out blocked by browser popup blocker.',
              'warn'
            );
          }
          return state.videoLayout;
        }
        state.videoLayout = 'popout';
        applyVideoShellAttributes();
        postActiveClipToPopout();
        syncVideoPlayback(true);
        return state.videoLayout;
      }

      if (state.videoLayout === 'popout' && popoutWindow && !popoutWindow.closed) {
        try { popoutWindow.close(); } catch (_e) {}
        popoutWindow = null;
      }
      state.videoLayout = layout;
      applyVideoShellAttributes();
      syncVideoPlayback(true);
      if (actions.renderActiveViewport) actions.renderActiveViewport();
      return state.videoLayout;
    }

    function setVideoPipCorner(corner) {
      if (corner !== 'tl' && corner !== 'tr' && corner !== 'bl' && corner !== 'br') return state.videoPipCorner;
      state.videoPipCorner = corner;
      applyVideoShellAttributes();
      return state.videoPipCorner;
    }

    function setVideoPipSize(size) {
      if (size !== 'sm' && size !== 'md') return state.videoPipSize;
      state.videoPipSize = size;
      applyVideoShellAttributes();
      return state.videoPipSize;
    }

    function setVideoCropMode(mode) {
      if (mode !== 'fit' && mode !== 'focus169') return state.videoCropMode;
      state.videoCropMode = mode;
      var tr = getDisplayedVideoTrack();
      if (tr) {
        var clip = selectActiveClipForTrack(tr, getTrackRelativeSecAtMaster(tr, state.masterTimeMs));
        if (clip) clip.cropMode = mode;
      }
      applyVideoShellAttributes();
      if (state.videoLayout === 'popout') syncVideoPlayback(false);
      return state.videoCropMode;
    }

    function setVideoMuted(muted) {
      state.videoMuted = Boolean(muted);
      if (els.localVideoPlayer) els.localVideoPlayer.muted = state.videoMuted;
      applyVideoShellAttributes();
      if (state.videoLayout === 'popout') syncVideoPlayback(false);
      return state.videoMuted;
    }

    function setVideoHudOverlay(visible) {
      state.videoHudOverlay = Boolean(visible);
      applyVideoShellAttributes();
      updateVideoHudOverlay();
      return state.videoHudOverlay;
    }

    function setVideoEcoMode(enabled) {
      state.videoEcoMode = Boolean(enabled);
      var cap = state.videoEcoMode ? 1.0 : 2.0;
      if (renderer3d && typeof renderer3d.setDprCap === 'function') renderer3d.setDprCap(cap);
      if (renderer2d && typeof renderer2d.setDprCap === 'function') renderer2d.setDprCap(cap);
      applyVideoShellAttributes();
      if (actions.renderActiveViewport) actions.renderActiveViewport();
      return state.videoEcoMode;
    }

    function toggleVideoPin(playerId) {
      var target = playerId || (getDisplayedVideoTrack() && getDisplayedVideoTrack().id) || state.activePlayerId;
      if (!target) return null;
      if (state.videoPinnedPlayerId === target) {
        state.videoPinnedPlayerId = null;
      } else {
        var tr = getTrackById(target);
        if (!tr || !getTrackLoadedClips(tr).length) return state.videoPinnedPlayerId;
        state.videoPinnedPlayerId = target;
      }
      applyVideoShellAttributes();
      syncVideoPlayback(true);
      return state.videoPinnedPlayerId;
    }

    function setVideoSyncBarOpen(open) {
      state.videoSyncBarOpen = Boolean(open);
      applyVideoShellAttributes();
      return state.videoSyncBarOpen;
    }

    function openVideoPickerForPlayer(playerId, opts) {
      pendingAttachTargetTrackId = playerId || state.activePlayerId || null;
      pendingAttachAppendClip = Boolean(opts && opts.appendClip);
      if (els.videoFileInput) els.videoFileInput.click();
    }

    function serializeTrackVideoClips(track) {
      if (!track) return undefined;
      var out = [];
      var srcList = Array.isArray(track.videoClips) ? track.videoClips : [];
      for (var i = 0; i < srcList.length; i++) {
        var c = srcList[i];
        if (!c || !c.filename) continue;
        var clean = sanitizeVideoClipMeta(c);
        if (clean) out.push(clean);
      }
      var pendList = Array.isArray(track.pendingVideoClips) ? track.pendingVideoClips : [];
      for (var p = 0; p < pendList.length; p++) {
        var cp = sanitizeVideoClipMeta(pendList[p]);
        if (cp) out.push(cp);
      }
      return out.length ? out : undefined;
    }

    function renderMissingVideoBanner() {
      if (!els.missingVideoBanner) return;
      var list = Array.isArray(state.missingVideoNotices) ? state.missingVideoNotices : [];
      if (!list.length) {
        els.missingVideoBanner.classList.add('hidden');
        els.missingVideoBanner.innerHTML = '';
        return;
      }
      var fr = state.language === 'fr';
      var first = list[0];
      var more = list.length > 1 ? (' (+' + (list.length - 1) + ')') : '';
      var msg = fr
        ? ('Vid\u00e9o absente pour ' + first.playerName + ' (' + first.filename + ')' + more)
        : ('Missing video for ' + first.playerName + ' (' + first.filename + ')' + more);
      els.missingVideoBanner.innerHTML =
        '<span class="missing-video-text">' + escapeHtml(msg) + '</span>' +
        '<span class="missing-video-actions">' +
          '<button type="button" id="btnRelinkMissingVideo" class="mini-btn">' + (fr ? 'Relier' : 'Relink') + '</button>' +
          '<button type="button" id="btnDismissMissingVideo" class="mini-btn">' + (fr ? 'Ignorer' : 'Ignore') + '</button>' +
        '</span>';
      els.missingVideoBanner.classList.remove('hidden');
      var bRelink = document.getElementById('btnRelinkMissingVideo');
      if (bRelink) {
        bRelink.addEventListener('click', function () {
          openVideoPickerForPlayer(first.trackId);
        });
      }
      var bDismiss = document.getElementById('btnDismissMissingVideo');
      if (bDismiss) {
        bDismiss.addEventListener('click', function () {
          state.missingVideoNotices = [];
          renderMissingVideoBanner();
        });
      }
    }

    function registerPendingManifestVideos(track, clipsArr) {
      if (!track || !Array.isArray(clipsArr) || !clipsArr.length) return;
      track.pendingVideoClips = [];
      for (var i = 0; i < clipsArr.length; i++) {
        var clean = sanitizeVideoClipMeta(clipsArr[i]);
        if (!clean) continue;
        track.pendingVideoClips.push(clean);
      }
    }

    function refreshMissingVideoNotices() {
      var list = [];
      for (var i = 0; i < state.players.length; i++) {
        var tr = state.players[i];
        if (!tr || !Array.isArray(tr.pendingVideoClips) || !tr.pendingVideoClips.length) continue;
        for (var j = 0; j < tr.pendingVideoClips.length; j++) {
          list.push({
            trackId: tr.id,
            playerName: tr.name,
            filename: tr.pendingVideoClips[j].filename
          });
        }
      }
      state.missingVideoNotices = list;
      renderMissingVideoBanner();
    }

    function attachDroppedVideoFiles(videoFiles, explicitTargetId) {
      if (!Array.isArray(videoFiles) || !videoFiles.length || !state.players.length) return 0;
      var attached = 0;
      var seenTrackIds = Object.create(null);
      for (var i = 0; i < videoFiles.length; i++) {
        var vf = videoFiles[i];
        if (!vf) continue;
        var matchedTrack = null;
        var matchedManifestClip = null;
        // Pass 1: exact manifest pending match
        for (var p1 = 0; p1 < state.players.length; p1++) {
          var hit = matchManifestClipForFile(state.players[p1], vf);
          if (hit) {
            matchedTrack = state.players[p1];
            matchedManifestClip = hit;
            break;
          }
        }
        // Pass 2: player name heuristic in filename
        if (!matchedTrack && !explicitTargetId && state.players.length >= 2) {
          var lowFn = sanitizeBasename(vf.name).toLowerCase();
          for (var p2 = 0; p2 < state.players.length; p2++) {
            var pNameLow = String(state.players[p2].name || '').toLowerCase();
            if (pNameLow.length >= 2 && lowFn.indexOf(pNameLow) >= 0) {
              matchedTrack = state.players[p2];
              break;
            }
          }
        }
        if (!matchedTrack) {
          matchedTrack = (explicitTargetId && getTrackById(explicitTargetId)) || getActivePlayerTrack();
        }
        if (matchedTrack) {
          var shouldAppend = Boolean(seenTrackIds[matchedTrack.id]);
          var res = attachVideoFileToTrack(vf, matchedTrack.id, {
            manifestClip: matchedManifestClip,
            appendClip: shouldAppend,
            silent: videoFiles.length > 1
          });
          if (res) {
            seenTrackIds[matchedTrack.id] = true;
            attached++;
          }
        }
      }
      refreshMissingVideoNotices();
      return attached;
    }

    function onExperienceModeChanged(mode) {
      if (mode === 'watch') {
        state.videoHudOverlay = false;
      } else if (mode === 'debrief') {
        state.videoHudOverlay = true;
      } else if (mode === 'lab') {
        state.videoHudOverlay = false;
      }
      applyVideoShellAttributes();
      updateVideoHudOverlay();
    }

    function getVideoDiagnostics() {
      var tr = getDisplayedVideoTrack();
      var relSec = tr ? getTrackRelativeSecAtMaster(tr, state.masterTimeMs) : 0;
      var clip = tr ? selectActiveClipForTrack(tr, relSec) : null;
      var loadedTracks = [];
      for (var i = 0; i < state.players.length; i++) {
        var lc = getTrackLoadedClips(state.players[i]);
        if (lc.length > 0) {
          loadedTracks.push({
            playerId: state.players[i].id,
            clipCount: lc.length,
            filename: lc[0].filename,
            offsetMs: lc[0].offsetMs,
            syncLevel: lc[0].syncLevel,
            syncStatus: lc[0].syncStatus,
            cropMode: lc[0].cropMode
          });
        }
      }
      return {
        active: Boolean(tr),
        displayedPlayerId: tr ? tr.id : null,
        pinnedPlayerId: state.videoPinnedPlayerId,
        layout: state.videoLayout,
        pipCorner: state.videoPipCorner,
        pipSize: state.videoPipSize,
        cropMode: state.videoCropMode,
        muted: Boolean(state.videoMuted),
        ecoMode: Boolean(state.videoEcoMode),
        hudOverlay: Boolean(state.videoHudOverlay),
        syncBarOpen: Boolean(state.videoSyncBarOpen),
        lastDriftMs: Math.round(rt.videoLastDriftMs || 0),
        revokedObjectUrlsCount: rt.revokedObjectUrlsCount || 0,
        missingCount: Array.isArray(state.missingVideoNotices) ? state.missingVideoNotices.length : 0,
        activeClip: clip ? {
          id: clip.id,
          filename: clip.filename,
          offsetMs: clip.offsetMs,
          durationSec: clip.durationSec,
          sourceRatio: clip.sourceRatio,
          cropMode: clip.cropMode,
          syncLevel: clip.syncLevel,
          syncStatus: clip.syncStatus
        } : null,
        loadedTracks: loadedTracks,
        videoPaused: els.localVideoPlayer ? Boolean(els.localVideoPlayer.paused) : true,
        videoCurrentTime: els.localVideoPlayer && isFinite(els.localVideoPlayer.currentTime) ? els.localVideoPlayer.currentTime : 0
      };
    }

    // Wire video element events
    if (els.localVideoPlayer) {
      els.localVideoPlayer.addEventListener('loadedmetadata', function () {
        var tr = getDisplayedVideoTrack();
        if (!tr) return;
        var clip = selectActiveClipForTrack(tr, getTrackRelativeSecAtMaster(tr, state.masterTimeMs));
        if (!clip) return;
        var dur = els.localVideoPlayer.duration;
        if (isFinite(dur) && dur > 0) {
          var prevDur = clip.durationSec;
          clip.durationSec = Math.round(dur * 1000) / 1000;
          // Refine Level 2 offset once duration is known (OBS Replay Buffer, ShadowPlay DVR, mtime)
          if (!clip.userEditedOffset && clip.syncLevel === 2 && (clip.needsDurationRefine || !prevDur) && clip.file) {
            var refAuto = computeAutoOffsetForFile(tr, clip.file, clip.durationSec, clip.containerMeta || null);
            if (refAuto.syncLevel === 2) {
              clip.offsetMs = refAuto.offsetMs;
              clip.matchSource = refAuto.matchSource || clip.matchSource;
              clip.needsDurationRefine = Boolean(refAuto.needsDurationRefine);
            }
          }
        }
        var ratio = inferAspectRatioLabel(els.localVideoPlayer.videoWidth, els.localVideoPlayer.videoHeight);
        if (ratio) {
          clip.sourceRatio = ratio;
          if ((ratio === '21:9' || ratio === '32:9') && clip.syncLevel !== 1 && state.videoCropMode === 'fit') {
            clip.cropMode = 'focus169';
            state.videoCropMode = 'focus169';
          }
        }
        applyVideoShellAttributes();
        syncVideoPlayback(true);
        maybeTriggerImportAutoSync(tr, clip);
      });

      els.localVideoPlayer.addEventListener('seeked', function () {
        var tr = getDisplayedVideoTrack();
        if (tr) {
          var clip = selectActiveClipForTrack(tr, getTrackRelativeSecAtMaster(tr, state.masterTimeMs));
          updateVideoSyncClockAndScrub(tr, clip);
        }
        if (state.playing && !rt.videoOutOfRange && els.localVideoPlayer.paused) {
          var pr = els.localVideoPlayer.play();
          if (pr && typeof pr.catch === 'function') pr.catch(function () {});
        }
      });

      els.localVideoPlayer.addEventListener('canplay', function () {
        if (state.playing && !rt.videoOutOfRange && els.localVideoPlayer.paused) {
          var pr = els.localVideoPlayer.play();
          if (pr && typeof pr.catch === 'function') pr.catch(function () {});
        }
      });

      els.localVideoPlayer.addEventListener('error', function () {
        var fr = state.language === 'fr';
        var msg = fr
          ? 'Codec vid\u00e9o non support\u00e9 (.mkv / HEVC). Dans OBS : Fichier \u2192 Remuxer les enregistrements (MP4 H.264).'
          : 'Unsupported video codec (.mkv / HEVC). In OBS: File \u2192 Remux Recordings (MP4 H.264).';
        showVideoStatusMessage(msg, true);
      });
    }

    // Wire UI controls
    if (els.videoFileInput) {
      els.videoFileInput.addEventListener('change', function (e) {
        var files = e.target.files;
        if (files && files.length > 0) {
          var tgt = pendingAttachTargetTrackId || state.activePlayerId;
          var doAppend = pendingAttachAppendClip;
          for (var fi = 0; fi < files.length; fi++) {
            attachVideoFileToTrack(files[fi], tgt, { appendClip: doAppend || fi > 0 });
          }
        }
        pendingAttachTargetTrackId = null;
        pendingAttachAppendClip = false;
        e.target.value = '';
      });
    }
    if (els.btnVideoAddClip) {
      els.btnVideoAddClip.addEventListener('click', function () {
        var tr = getDisplayedVideoTrack() || getActivePlayerTrack();
        openVideoPickerForPlayer(tr ? tr.id : state.activePlayerId, { appendClip: true });
      });
    }
    if (els.btnVideoAutoSync) {
      els.btnVideoAutoSync.addEventListener('click', function () {
        runAutoSync(30);
      });
    }
    if (els.btnVideoAutoSyncExpand) {
      els.btnVideoAutoSyncExpand.addEventListener('click', function () {
        var nr = parseInt(this.getAttribute('data-next-radius') || '', 10);
        if (isFinite(nr) && nr > 0) runAutoSync(nr);
      });
    }
    if (els.btnVideoAutoSyncCancel) {
      els.btnVideoAutoSyncCancel.addEventListener('click', function () {
        cancelVideoAutoSync(false);
      });
    }
    if (els.btnVideoSyncLoadingSkip) {
      els.btnVideoSyncLoadingSkip.addEventListener('click', function () {
        cancelVideoAutoSync(false);
        setVideoSyncBarOpen(true);
      });
    }
    if (els.videoClipSelect) {
      els.videoClipSelect.addEventListener('change', function () {
        manualSelectedClipId = this.value || null;
        resetAutoSyncSession(true);
        var tr = getDisplayedVideoTrack();
        if (tr) {
          updateSyncBarUi(tr);
          syncVideoPlayback(true);
        }
      });
    }
    if (els.videoSyncScrub) {
      els.videoSyncScrub.addEventListener('input', function () {
        seekVideoOnlyToSec(parseFloat(this.value));
      });
    }
    if (els.videoOffsetMsInput) {
      var applyExactOffset = function (keepRaw) {
        var txt = String(els.videoOffsetMsInput.value || '').trim();
        if (!/^-?\d+$/.test(txt)) return;
        var raw = parseInt(txt, 10);
        if (isFinite(raw) && raw >= -21600000 && raw <= 21600000) {
          setVideoOffsetMs(raw, { markSynced: true, keepInputRaw: Boolean(keepRaw) });
        }
      };
      els.videoOffsetMsInput.addEventListener('input', function () { applyExactOffset(true); });
      els.videoOffsetMsInput.addEventListener('change', function () { applyExactOffset(false); });
      els.videoOffsetMsInput.addEventListener('blur', function () { applyExactOffset(false); });
      els.videoOffsetMsInput.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          applyExactOffset(false);
          els.videoOffsetMsInput.blur();
        }
      });
    }
    if (els.btnAttachVideoQuick) {
      els.btnAttachVideoQuick.addEventListener('click', function () {
        openVideoPickerForPlayer(state.activePlayerId);
      });
    }
    if (els.btnVideoMute) {
      els.btnVideoMute.addEventListener('click', function () { setVideoMuted(!state.videoMuted); });
    }
    if (els.btnVideoCrop) {
      els.btnVideoCrop.addEventListener('click', function () {
        setVideoCropMode(state.videoCropMode === 'focus169' ? 'fit' : 'focus169');
      });
    }
    if (els.btnVideoHudToggle) {
      els.btnVideoHudToggle.addEventListener('click', function () { setVideoHudOverlay(!state.videoHudOverlay); });
    }
    if (els.btnVideoEco) {
      els.btnVideoEco.addEventListener('click', function () { setVideoEcoMode(!state.videoEcoMode); });
    }
    if (els.btnVideoSyncToggle) {
      els.btnVideoSyncToggle.addEventListener('click', function () { setVideoSyncBarOpen(!state.videoSyncBarOpen); });
    }
    if (els.btnVideoOptionsMenu && els.videoOptionsPopover) {
      els.btnVideoOptionsMenu.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var wasHidden = els.videoOptionsPopover.classList.contains('hidden');
        if (actions.closeAllPopovers) actions.closeAllPopovers();
        if (wasHidden) {
          els.videoOptionsPopover.classList.remove('hidden');
          els.btnVideoOptionsMenu.setAttribute('aria-expanded', 'true');
        }
      });
      els.videoOptionsPopover.addEventListener('click', function (ev) {
        ev.stopPropagation();
      });
    }
    if (els.videoSplitRatioGroup) {
      var srBtns = els.videoSplitRatioGroup.querySelectorAll('[data-split-ratio]');
      for (var sri = 0; sri < srBtns.length; sri++) {
        srBtns[sri].addEventListener('click', function () {
          setVideoSplitRatio(this.getAttribute('data-split-ratio'));
        });
      }
    }
    if (els.btnVideoPin) {
      els.btnVideoPin.addEventListener('click', function () { toggleVideoPin(); });
    }
    if (els.btnVideoDetach) {
      els.btnVideoDetach.addEventListener('click', function () { detachVideoFromTrack(); });
    }
    if (els.btnVideoReturnPopout) {
      els.btnVideoReturnPopout.addEventListener('click', function () { setVideoLayout('split'); });
    }
    if (els.videoTrackSelect) {
      els.videoTrackSelect.addEventListener('change', function () {
        reassignDisplayedVideoToPlayer(this.value);
      });
    }
    if (els.videoPane) {
      var lBtns = els.videoPane.querySelectorAll('.vid-layout-btn[data-vid-layout]');
      for (var li = 0; li < lBtns.length; li++) {
        lBtns[li].addEventListener('click', function () { setVideoLayout(this.getAttribute('data-vid-layout')); });
      }
    }
    if (els.videoPipControls) {
      var cBtns = els.videoPipControls.querySelectorAll('[data-pip-corner]');
      for (var ci = 0; ci < cBtns.length; ci++) {
        cBtns[ci].addEventListener('click', function () { setVideoPipCorner(this.getAttribute('data-pip-corner')); });
      }
      var sBtns = els.videoPipControls.querySelectorAll('[data-pip-size]');
      for (var si = 0; si < sBtns.length; si++) {
        sBtns[si].addEventListener('click', function () { setVideoPipSize(this.getAttribute('data-pip-size')); });
      }
    }
    if (els.btnVideoAlignHere) {
      els.btnVideoAlignHere.addEventListener('click', function () { alignVideoHere(); });
    }
    if (els.btnVideoSaveSync) {
      els.btnVideoSaveSync.addEventListener('click', function () {
        var tr = getDisplayedVideoTrack();
        if (tr) {
          var v = els.localVideoPlayer;
          if (videoOnlyScrubbed && v && isFinite(v.currentTime)) {
            commitVideoOnlyOffset(tr, v.currentTime);
            videoOnlyScrubbed = false;
          }
          var clip = selectActiveClipForTrack(tr, getTrackRelativeSecAtMaster(tr, state.masterTimeMs));
          if (clip) { clip.syncStatus = 'synced'; clip.syncLevel = 1; clip.needsDurationRefine = false; }
          updateSyncBarUi(tr);
        }
        if (actions.exportSessionUnified) actions.exportSessionUnified('manifest');
        else if (actions.exportSessionPack) actions.exportSessionPack({ embedData: false, download: true });
      });
    }
    if (els.btnVideoSyncDone) {
      els.btnVideoSyncDone.addEventListener('click', function () {
        var tr = getDisplayedVideoTrack();
        if (tr) {
          var v = els.localVideoPlayer;
          if (videoOnlyScrubbed && v && isFinite(v.currentTime)) {
            commitVideoOnlyOffset(tr, v.currentTime);
            videoOnlyScrubbed = false;
          }
          var clip = selectActiveClipForTrack(tr, getTrackRelativeSecAtMaster(tr, state.masterTimeMs));
          if (clip) { clip.syncStatus = 'synced'; clip.syncLevel = 1; clip.needsDurationRefine = false; }
          updateSyncBarUi(tr);
        }
        setVideoSyncBarOpen(false);
      });
    }
    if (els.videoSyncBar) {
      var nudgeBtns = els.videoSyncBar.querySelectorAll('[data-vid-nudge-ms]');
      for (var ni = 0; ni < nudgeBtns.length; ni++) {
        nudgeBtns[ni].addEventListener('click', function () {
          nudgeVideoOffsetMs(parseInt(this.getAttribute('data-vid-nudge-ms'), 10));
        });
      }
      var seekBtns = els.videoSyncBar.querySelectorAll('[data-vid-seek-sec]');
      for (var ski = 0; ski < seekBtns.length; ski++) {
        seekBtns[ski].addEventListener('click', function () {
          nudgeVideoFrameSec(parseFloat(this.getAttribute('data-vid-seek-sec')));
        });
      }
    }

    global.addEventListener('beforeunload', function () {
      cancelVideoAutoSync(true);
      detachAllVideos();
      if (channel) {
        try { channel.close(); } catch (_e) {}
        channel = null;
      }
    });

    actions.attachVideoFileToTrack = attachVideoFileToTrack;
    actions.detachVideoFromTrack = detachVideoFromTrack;
    actions.detachAllVideos = detachAllVideos;
    actions.attachDroppedVideoFiles = attachDroppedVideoFiles;
    actions.openVideoPickerForPlayer = openVideoPickerForPlayer;
    actions.reassignDisplayedVideoToPlayer = reassignDisplayedVideoToPlayer;
    actions.setVideoLayout = setVideoLayout;
    actions.setVideoSplitRatio = setVideoSplitRatio;
    actions.setVideoPipCorner = setVideoPipCorner;
    actions.setVideoPipSize = setVideoPipSize;
    actions.setVideoCropMode = setVideoCropMode;
    actions.setVideoMuted = setVideoMuted;
    actions.setVideoHudOverlay = setVideoHudOverlay;
    actions.setVideoEcoMode = setVideoEcoMode;
    actions.setVideoSyncBarOpen = setVideoSyncBarOpen;
    actions.setVideoOffsetMs = setVideoOffsetMs;
    actions.nudgeVideoOffsetMs = nudgeVideoOffsetMs;
    actions.alignVideoHere = alignVideoHere;
    actions.autoSyncVideo = runAutoSync;
    actions.cancelVideoAutoSync = cancelVideoAutoSync;
    actions.getAutoSyncState = getAutoSyncState;
    actions.toggleVideoPin = toggleVideoPin;
    actions.syncVideoPlayback = syncVideoPlayback;
    actions.applyVideoShellAttributes = applyVideoShellAttributes;
    actions.updateVideoHudOverlay = updateVideoHudOverlay;
    actions.onExperienceModeChanged = onExperienceModeChanged;
    actions.serializeTrackVideoClips = serializeTrackVideoClips;
    actions.registerPendingManifestVideos = registerPendingManifestVideos;
    actions.refreshMissingVideoNotices = refreshMissingVideoNotices;
    actions.hasAnyLoadedVideo = hasAnyLoadedVideo;
    actions.getTrackLoadedClips = getTrackLoadedClips;
    actions.getVideoDiagnostics = getVideoDiagnostics;
  }

  A.attachVideoSync = attachVideoSync;
})(window);
